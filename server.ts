import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  computePresenceStatus,
  db,
  getAdSettings,
  getEffectiveSmtpSettings,
  getUserFinancialSummary,
  initDatabase,
  isAdminEmail,
  saveAdSettings,
  saveSmtpSettings,
  touchUserLastActive,
  verifyAdminSecret,
  writeAuditLog,
  writeUserActivity,
} from './server/db.ts';
import {
  createRateLimiter,
  generatePublicUserId,
  generateSecureToken,
  hashPassword,
  hashToken,
  isStrongPassword,
  isValidEmail,
  isValidPakistaniMobile,
  normalizeEmail,
  normalizePakistaniMobile,
  sanitizeString,
  verifyPassword,
  verifyPasswordWithUpgrade,
} from './server/security.ts';
import {
  getOrchestratorStatus,
  handleSupportQuery,
  queueAgentTask,
  runCeoAiHealthReview,
} from './server/ai-orchestrator.ts';

initDatabase();

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'avatars');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '3mb' }));

// Global error-capture helper into system_errors
function logSystemError(severity: 'low' | 'medium' | 'high' | 'critical', source: string, message: string, err?: unknown) {
  try {
    db.prepare(`
      INSERT INTO system_errors (id, severity, source, message, stack_summary, resolved, created_at)
      VALUES (?, ?, ?, ?, ?, 0, ?)
    `).run(
      crypto.randomUUID(),
      severity,
      source,
      message.slice(0, 500),
      err instanceof Error ? (err.stack ?? err.message).slice(0, 1500) : null,
      new Date().toISOString()
    );
  } catch {
    // Do not crash on error logging
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

function setSessionCookie(req: Request, res: Response, rawToken: string) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `earnly_session=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${7 * 24 * 60 * 60}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = ['earnly_session=', 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

interface AuthenticatedRequest extends Request {
  authUser?: {
    id: string;
    publicId: string;
    email: string;
    role: 'user' | 'admin';
    emailVerified: boolean;
    sessionId: string;
  };
}

function verifyCsrfIfCookieAuth(req: Request, usedBearer: boolean): boolean {
  if (usedBearer) return true;
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  let rawToken: string | null = null;
  let usedBearer = false;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice(7).trim();
    usedBearer = true;
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies.earnly_session) {
      rawToken = cookies.earnly_session;
    }
  }

  if (!rawToken) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  if (!verifyCsrfIfCookieAuth(req, usedBearer)) {
    res.status(403).json({ error: 'Cross-site request blocked.' });
    return;
  }

  const tokenHash = hashToken(rawToken);
  const row = db.prepare(`
    SELECT s.id AS session_id, s.expires_at, s.revoked_at,
           u.id AS user_id, u.public_id, u.email, u.role, u.email_verified, u.deleted_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(tokenHash) as
    | {
        session_id: string;
        expires_at: string;
        revoked_at: string | null;
        user_id: string;
        public_id: string;
        email: string;
        role: 'user' | 'admin';
        email_verified: number;
        deleted_at: string | null;
      }
    | undefined;

  if (!row || row.revoked_at || row.deleted_at || new Date(row.expires_at).getTime() <= Date.now()) {
    res.status(401).json({ error: 'Session is invalid or expired.' });
    return;
  }

  const resolvedRole: 'user' | 'admin' = isAdminEmail(row.email) ? 'admin' : row.role;
  if (resolvedRole !== row.role) {
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(resolvedRole, row.user_id);
  }
  touchUserLastActive(row.user_id);

  req.authUser = {
    id: row.user_id,
    publicId: row.public_id,
    email: row.email,
    role: resolvedRole,
    emailVerified: row.email_verified === 1,
    sessionId: row.session_id,
  };
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Administrator authorization required.' });
    return;
  }
  next();
}

const authRateLimiter = createRateLimiter({ windowMs: 60_000, max: 20, prefix: 'auth' });
const mutationRateLimiter = createRateLimiter({ windowMs: 60_000, max: 40, prefix: 'mutation' });

function isSmtpConfigured(): boolean {
  return getEffectiveSmtpSettings().configured;
}

function isAllowedAdminOrigin(originHeader: string | undefined): string | null {
  if (!originHeader) return null;
  let parsed: URL;
  try {
    parsed = new URL(originHeader);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }
  const configuredOrigins = (process.env.ADMIN_CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (configuredOrigins.length > 0) {
    return configuredOrigins.includes(parsed.origin) ? parsed.origin : null;
  }
  return parsed.origin;
}

function adminCorsMiddleware(req: Request, res: Response, next: NextFunction) {
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const allowedOrigin = isAllowedAdminOrigin(originHeader);
  if (originHeader && !allowedOrigin) {
    res.status(403).json({ error: 'Origin not allowed by admin CORS policy.' });
    return;
  }
  if (allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-admin-secret');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

function requireAdminAccess(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const headerVal = req.headers['x-admin-secret'];
  const providedSecret = Array.isArray(headerVal) ? headerVal[0] ?? '' : headerVal ?? '';

  if (providedSecret) {
    const secretCheck = verifyAdminSecret(providedSecret);
    if (!secretCheck.configured) {
      res.status(503).json({
        error: 'ADMIN_SECRET is not configured in server environment or system_config.',
      });
      return;
    }
    if (!secretCheck.valid) {
      writeAuditLog({
        actorUserId: null,
        actorType: 'system',
        action: 'ADMIN_SECRET_AUTH_FAILED',
        targetEntity: 'admin_api',
        ipAddress: req.ip ?? null,
      });
      res.status(401).json({ error: 'Invalid x-admin-secret header.' });
      return;
    }
    next();
    return;
  }

  // Otherwise check authenticated user session (must match configured ADMIN_EMAIL / role === 'admin')
  requireAuth(req, res, () => {
    if (!req.authUser || req.authUser.role !== 'admin') {
      res.status(403).json({ error: 'Administrator authorization required.' });
      return;
    }
    next();
  });
}

// 1. Health & Integration Readiness
app.get('/api/health', (_req, res) => {
  const geminiConfigured = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY'
  );
  const adSettings = getAdSettings();
  res.json({
    status: 'ok',
    phase: 1,
    integrations: {
      database: { configured: true, engine: 'SQLite (WAL)' },
      authentication: { configured: true, provider: 'Server scrypt + Session Tokens' },
      advertising: {
        configured: adSettings.adsEnabled,
        unlimited: true,
        status: adSettings.adsEnabled ? 'ACTIVE_UNLIMITED' : 'PAUSED_BY_ADMIN',
      },
      payouts: {
        configured: false,
        status: 'NOT_CONFIGURED',
        providers: {
          Easypaisa: 'REQUEST_WORKFLOW_ONLY (Live disbursement Phase 3)',
          JazzCash: 'REQUEST_WORKFLOW_ONLY (Live disbursement Phase 3)',
        },
      },
      emailDelivery: {
        configured: isSmtpConfigured(),
        status: isSmtpConfigured() ? 'CONFIGURED' : 'NOT_CONFIGURED',
      },
      aiOrchestration: {
        configured: geminiConfigured,
        model: 'gemini-4-hydrogen',
        thinkingLevel: 'HIGH',
        paidCarbonModel: 'NOT_CONFIGURED',
      },
    },
  });
});

// 2. Authentication Routes
app.post('/api/auth/signup', authRateLimiter, (req, res) => {
  try {
    const fullName = sanitizeString(req.body?.fullName, 80);
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';
    const ageConfirmed = Boolean(req.body?.ageConfirmed);
    const guardianConsent = Boolean(req.body?.guardianConsent);
    const guardianEmail = normalizeEmail(req.body?.guardianEmail);

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Full Name must be at least 2 characters.' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const pwCheck = isStrongPassword(password);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.reason });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Password and Confirm Password do not match.' });
      return;
    }
    if (!ageConfirmed && !guardianConsent) {
      res.status(400).json({
        error: 'Age eligibility (18+) or verifiable guardian consent is required.',
      });
      return;
    }
    if (!ageConfirmed && guardianConsent && !isValidEmail(guardianEmail)) {
      res.status(400).json({
        error: 'A valid parent or guardian email address is required when under 18.',
      });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE LOWER(TRIM(email)) = ?').get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email address already exists.' });
      return;
    }

    const userId = crypto.randomUUID();
    let publicId = generatePublicUserId();
    while (db.prepare('SELECT id FROM users WHERE public_id = ?').get(publicId)) {
      publicId = generatePublicUserId();
    }

    const now = new Date().toISOString();
    const passwordHash = hashPassword(password);
    const rawVerifyToken = generateSecureToken(24);
    const verifyTokenHash = hashToken(rawVerifyToken);
    const verifyExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    const rawSessionToken = generateSecureToken(32);
    const sessionTokenHash = hashToken(rawSessionToken);
    const sessionId = crypto.randomUUID();
    const sessionExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const assignedRole: 'user' | 'admin' = isAdminEmail(email) ? 'admin' : 'user';

    db.transaction(() => {
      db.prepare(`
        INSERT INTO users (
          id, public_id, email, password_hash, role, email_verified,
          verification_token_hash, verification_expires_at,
          age_verified, guardian_consent, guardian_email, last_active_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        userId,
        publicId,
        email,
        passwordHash,
        assignedRole,
        verifyTokenHash,
        verifyExpiresAt,
        ageConfirmed ? 1 : 0,
        guardianConsent ? 1 : 0,
        !ageConfirmed && guardianConsent ? guardianEmail : null,
        now,
        now,
        now
      );

      db.prepare(`
        INSERT INTO user_profiles (user_id, full_name, avatar_url, avatar_type, tier_label, daily_ad_limit, updated_at)
        VALUES (?, ?, NULL, 'none', 'Email Unverified', 0, ?)
      `).run(userId, fullName, now);

      db.prepare(`
        INSERT INTO sessions (id, user_id, token_hash, user_agent, ip_address, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        sessionId,
        userId,
        sessionTokenHash,
        sanitizeString(req.headers['user-agent'], 200),
        req.ip ?? null,
        sessionExpiresAt,
        now
      );

      db.prepare(`
        INSERT INTO user_memory (id, user_id, category, memory_key, memory_value, created_at, updated_at)
        VALUES (?, ?, 'privacy_setting', 'analytics_minimal_mode', 'true', ?, ?)
      `).run(crypto.randomUUID(), userId, now, now);

      db.prepare(`
        INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
        VALUES (?, ?, ?, ?, 'security', 0, ?)
      `).run(
        crypto.randomUUID(),
        userId,
        'Welcome to EARNLY',
        'Your account is ready. Unlimited ad watching is active; verify your email anytime in Profile > Account Details.',
        now
      );
    })();

    writeUserActivity({
      userId,
      activityType: 'registration',
      description: 'Account registered and session created.',
      ipAddress: req.ip ?? null,
    });
    writeAuditLog({
      actorUserId: userId,
      actorType: 'user',
      action: 'USER_SIGNUP',
      targetEntity: 'users',
      targetId: userId,
      ipAddress: req.ip ?? null,
    });

    setSessionCookie(req, res, rawSessionToken);
    const smtpReady = isSmtpConfigured();

    res.status(201).json({
      token: rawSessionToken,
      user: {
        id: userId,
        publicId,
        email,
        fullName,
        emailVerified: false,
        role: assignedRole,
      },
      emailVerification: {
        smtpConfigured: smtpReady,
        status: smtpReady ? 'EMAIL_SENT' : 'SMTP_NOT_CONFIGURED_LOCAL_TOKEN',
        localVerificationToken: smtpReady ? undefined : rawVerifyToken,
      },
    });
  } catch (err) {
    console.error('[auth/signup] Database/server error:', err);
    logSystemError('high', 'POST /api/auth/signup', 'Signup failed', err);
    res.status(500).json({ error: 'Server error while creating account. Please try again.' });
  }
});

app.post('/api/auth/login', authRateLimiter, (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const user = db.prepare(`
      SELECT u.id, u.public_id, u.email, u.password_hash, u.role, u.email_verified, u.deleted_at,
             p.full_name
      FROM users u
      LEFT JOIN user_profiles p ON p.user_id = u.id
      WHERE LOWER(TRIM(u.email)) = ?
      ORDER BY (u.deleted_at IS NOT NULL) ASC, u.created_at DESC
      LIMIT 1
    `).get(email) as
      | {
          id: string;
          public_id: string;
          email: string;
          password_hash: string;
          role: 'user' | 'admin';
          email_verified: number;
          deleted_at: string | null;
          full_name: string | null;
        }
      | undefined;

    if (!user) {
      writeAuditLog({
        actorUserId: null,
        actorType: 'system',
        action: 'LOGIN_FAILED',
        targetEntity: 'users',
        details: { email, reason: 'account_not_found' },
        ipAddress: req.ip ?? null,
      });
      res.status(401).json({
        error: 'No account found for this email. Please tap Create Account to register.',
        code: 'ACCOUNT_NOT_FOUND',
      });
      return;
    }

    if (user.deleted_at) {
      res.status(403).json({ error: 'This account has been deleted.' });
      return;
    }

    const pwCheck = verifyPasswordWithUpgrade(password, user.password_hash);
    if (!pwCheck.valid) {
      writeAuditLog({
        actorUserId: user.id,
        actorType: 'system',
        action: 'LOGIN_FAILED',
        targetEntity: 'users',
        details: { email, reason: pwCheck.reason ?? 'mismatch' },
        ipAddress: req.ip ?? null,
      });
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const rawSessionToken = generateSecureToken(32);
    const sessionTokenHash = hashToken(rawSessionToken);
    const sessionId = crypto.randomUUID();
    const now = new Date().toISOString();
    const sessionExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const resolvedRole: 'user' | 'admin' = isAdminEmail(email) ? 'admin' : user.role;
    const displayName = user.full_name || (resolvedRole === 'admin' ? 'EARNLY Admin' : 'EARNLY Member');

    db.transaction(() => {
      const nextHash = pwCheck.needsUpgrade ? hashPassword(password) : user.password_hash;
      db.prepare(`
        UPDATE users
        SET email = ?, password_hash = ?, role = ?, last_active_at = ?, updated_at = ?
        WHERE id = ?
      `).run(email, nextHash, resolvedRole, now, now, user.id);

      if (!user.full_name) {
        db.prepare(`
          INSERT OR IGNORE INTO user_profiles (user_id, full_name, avatar_url, avatar_type, tier_label, daily_ad_limit, updated_at)
          VALUES (?, ?, NULL, 'none', ?, 0, ?)
        `).run(user.id, displayName, user.email_verified === 1 ? 'Verified' : 'Email Unverified', now);
      }

      db.prepare(`
        INSERT INTO sessions (id, user_id, token_hash, user_agent, ip_address, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        sessionId,
        user.id,
        sessionTokenHash,
        sanitizeString(req.headers['user-agent'], 200),
        req.ip ?? null,
        sessionExpiresAt,
        now
      );
    })();

    writeUserActivity({
      userId: user.id,
      activityType: 'login',
      description: 'Signed in successfully.',
      ipAddress: req.ip ?? null,
    });
    writeAuditLog({
      actorUserId: user.id,
      actorType: 'user',
      action: 'USER_LOGIN',
      targetEntity: 'sessions',
      targetId: sessionId,
      ipAddress: req.ip ?? null,
    });

    setSessionCookie(req, res, rawSessionToken);
    res.json({
      token: rawSessionToken,
      user: {
        id: user.id,
        publicId: user.public_id,
        email,
        fullName: displayName,
        emailVerified: user.email_verified === 1,
        role: resolvedRole,
      },
    });
  } catch (err) {
    console.error('[auth/login] Unexpected server/database error:', err);
    logSystemError('high', 'POST /api/auth/login', 'Login error', err);
    res.status(500).json({ error: 'Server error while signing in. Please try again.' });
  }
});

app.post('/api/auth/verify-email', authRateLimiter, (req, res) => {
  const token = sanitizeString(req.body?.token, 128);
  if (!token) {
    res.status(400).json({ error: 'Verification token is required.' });
    return;
  }

  const tokenHash = hashToken(token);
  const user = db.prepare(`
    SELECT id, email, verification_expires_at, email_verified
    FROM users
    WHERE verification_token_hash = ? AND deleted_at IS NULL
  `).get(tokenHash) as
    | { id: string; email: string; verification_expires_at: string | null; email_verified: number }
    | undefined;

  if (!user) {
    res.status(400).json({ error: 'Invalid verification token.' });
    return;
  }
  if (user.verification_expires_at && new Date(user.verification_expires_at).getTime() <= Date.now()) {
    res.status(400).json({ error: 'Verification token has expired. Please request a new one.' });
    return;
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`
      UPDATE users
      SET email_verified = 1, verification_token_hash = NULL, verification_expires_at = NULL, updated_at = ?
      WHERE id = ?
    `).run(now, user.id);

    db.prepare(`
      UPDATE user_profiles
      SET tier_label = 'Verified', updated_at = ?
      WHERE user_id = ?
    `).run(now, user.id);
  })();

  writeUserActivity({
    userId: user.id,
    activityType: 'email_verified',
    description: 'Email address verified.',
    ipAddress: req.ip ?? null,
  });
  writeAuditLog({
    actorUserId: user.id,
    actorType: 'user',
    action: 'EMAIL_VERIFIED',
    targetEntity: 'users',
    targetId: user.id,
    ipAddress: req.ip ?? null,
  });

  res.json({ verified: true, message: 'Email verified successfully.' });
});

app.post('/api/auth/resend-verification', requireAuth, authRateLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  if (user.emailVerified) {
    res.json({ alreadyVerified: true, message: 'Email is already verified.' });
    return;
  }
  const rawToken = generateSecureToken(24);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  db.prepare(`
    UPDATE users
    SET verification_token_hash = ?, verification_expires_at = ?, updated_at = ?
    WHERE id = ?
  `).run(tokenHash, expiresAt, new Date().toISOString(), user.id);

  const smtpReady = isSmtpConfigured();
  res.json({
    smtpConfigured: smtpReady,
    status: smtpReady ? 'EMAIL_SENT' : 'SMTP_NOT_CONFIGURED_LOCAL_TOKEN',
    localVerificationToken: smtpReady ? undefined : rawToken,
  });
});

app.post('/api/auth/forgot-password', authRateLimiter, (req, res) => {
  const email = normalizeEmail(req.body?.email);
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  const user = db.prepare('SELECT id FROM users WHERE LOWER(TRIM(email)) = ? AND deleted_at IS NULL').get(email) as
    | { id: string }
    | undefined;

  const smtpReady = isSmtpConfigured();
  if (!user) {
    res.json({
      smtpConfigured: smtpReady,
      message: 'If an account matches that email, password reset instructions have been prepared.',
    });
    return;
  }

  const rawToken = generateSecureToken(24);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  db.prepare(`
    UPDATE users
    SET reset_token_hash = ?, reset_expires_at = ?, updated_at = ?
    WHERE id = ?
  `).run(tokenHash, expiresAt, new Date().toISOString(), user.id);

  writeAuditLog({
    actorUserId: user.id,
    actorType: 'user',
    action: 'PASSWORD_RESET_REQUESTED',
    targetEntity: 'users',
    targetId: user.id,
    ipAddress: req.ip ?? null,
  });

  res.json({
    smtpConfigured: smtpReady,
    status: smtpReady ? 'EMAIL_SENT' : 'SMTP_NOT_CONFIGURED_LOCAL_TOKEN',
    message: smtpReady
      ? 'Password reset instructions sent to your email.'
      : 'SMTP email delivery is NOT CONFIGURED. Use the local reset token below to reset your password.',
    localResetToken: smtpReady ? undefined : rawToken,
  });
});

app.post('/api/auth/reset-password', authRateLimiter, (req, res) => {
  const token = sanitizeString(req.body?.token, 128);
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

  if (!token) {
    res.status(400).json({ error: 'Reset token is required.' });
    return;
  }
  const pwCheck = isStrongPassword(newPassword);
  if (!pwCheck.valid) {
    res.status(400).json({ error: pwCheck.reason });
    return;
  }
  if (newPassword !== confirmPassword) {
    res.status(400).json({ error: 'Passwords do not match.' });
    return;
  }

  const tokenHash = hashToken(token);
  const user = db.prepare(`
    SELECT id, reset_expires_at
    FROM users
    WHERE reset_token_hash = ? AND deleted_at IS NULL
  `).get(tokenHash) as { id: string; reset_expires_at: string | null } | undefined;

  if (!user || !user.reset_expires_at || new Date(user.reset_expires_at).getTime() <= Date.now()) {
    res.status(400).json({ error: 'Invalid or expired password reset token.' });
    return;
  }

  const now = new Date().toISOString();
  const passwordHash = hashPassword(newPassword);

  db.transaction(() => {
    db.prepare(`
      UPDATE users
      SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL, updated_at = ?
      WHERE id = ?
    `).run(passwordHash, now, user.id);

    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, user.id);
  })();

  writeUserActivity({
    userId: user.id,
    activityType: 'password_reset',
    description: 'Password was reset and active sessions were revoked.',
    ipAddress: req.ip ?? null,
  });
  writeAuditLog({
    actorUserId: user.id,
    actorType: 'user',
    action: 'PASSWORD_RESET_COMPLETED',
    targetEntity: 'users',
    targetId: user.id,
    ipAddress: req.ip ?? null,
  });

  res.json({ reset: true, message: 'Password updated successfully. Please sign in.' });
});

app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  const now = new Date().toISOString();
  db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?').run(now, req.authUser!.sessionId);
  writeUserActivity({
    userId: req.authUser!.id,
    activityType: 'logout',
    description: 'Signed out cleanly.',
    ipAddress: req.ip ?? null,
  });
  writeAuditLog({
    actorUserId: req.authUser!.id,
    actorType: 'user',
    action: 'USER_LOGOUT',
    targetEntity: 'sessions',
    targetId: req.authUser!.sessionId,
    ipAddress: req.ip ?? null,
  });
  clearSessionCookie(req, res);
  res.json({ loggedOut: true });
});

app.post('/api/auth/logout-all', requireAuth, (req: AuthenticatedRequest, res) => {
  const now = new Date().toISOString();
  db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, req.authUser!.id);
  writeUserActivity({
    userId: req.authUser!.id,
    activityType: 'logout',
    description: 'Revoked all active sessions.',
    ipAddress: req.ip ?? null,
  });
  writeAuditLog({
    actorUserId: req.authUser!.id,
    actorType: 'user',
    action: 'USER_LOGOUT_ALL',
    targetEntity: 'sessions',
    targetId: req.authUser!.id,
    ipAddress: req.ip ?? null,
  });
  clearSessionCookie(req, res);
  res.json({ loggedOutAll: true });
});

app.post('/api/auth/change-password', requireAuth, mutationRateLimiter, (req: AuthenticatedRequest, res) => {
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

  const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.authUser!.id) as
    | { password_hash: string }
    | undefined;
  if (!user || !verifyPassword(currentPassword, user.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }
  const pwCheck = isStrongPassword(newPassword);
  if (!pwCheck.valid) {
    res.status(400).json({ error: pwCheck.reason });
    return;
  }
  if (newPassword !== confirmPassword) {
    res.status(400).json({ error: 'New passwords do not match.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    hashPassword(newPassword),
    now,
    req.authUser!.id
  );
  writeUserActivity({
    userId: req.authUser!.id,
    activityType: 'password_reset',
    description: 'Updated account password from Security Settings.',
    ipAddress: req.ip ?? null,
  });
  writeAuditLog({
    actorUserId: req.authUser!.id,
    actorType: 'user',
    action: 'PASSWORD_CHANGED',
    targetEntity: 'users',
    targetId: req.authUser!.id,
    ipAddress: req.ip ?? null,
  });
  res.json({ changed: true });
});

// 3. Authenticated User Profile, Heartbeat & Dashboard
app.post('/api/activity/heartbeat', requireAuth, (req: AuthenticatedRequest, res) => {
  const lastActiveAt = touchUserLastActive(req.authUser!.id);
  res.json({ ok: true, lastActiveAt });
});

app.get('/api/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  const userRow = db.prepare(`
    SELECT u.id, u.public_id, u.email, u.role, u.email_verified, u.age_verified, u.guardian_consent, u.last_active_at, u.created_at,
           p.full_name, p.avatar_url, p.avatar_type, p.ai_avatar_seed, p.tier_label
    FROM users u
    LEFT JOIN user_profiles p ON p.user_id = u.id
    WHERE u.id = ?
  `).get(userId) as {
    id: string;
    public_id: string;
    email: string;
    role: 'user' | 'admin';
    email_verified: number;
    age_verified: number;
    guardian_consent: number;
    last_active_at: string | null;
    created_at: string;
    full_name: string | null;
    avatar_url: string | null;
    avatar_type: 'none' | 'uploaded' | 'ai_svg' | null;
    ai_avatar_seed: string | null;
    tier_label: string | null;
  } | undefined;

  if (!userRow) {
    res.status(404).json({ error: 'Authenticated user account no longer exists.' });
    return;
  }

  const financial = getUserFinancialSummary(userId);
  const adSettings = getAdSettings();
  const watchedToday = (db.prepare(`
    SELECT COUNT(*) AS cnt FROM ad_views
    WHERE user_id = ? AND verification_status = 'verified' AND date(viewed_at) = date('now')
  `).get(userId) as { cnt: number }).cnt;

  const completedTotal = (db.prepare(`
    SELECT COUNT(*) AS cnt FROM ad_views
    WHERE user_id = ? AND verification_status = 'verified'
  `).get(userId) as { cnt: number }).cnt;

  const unreadNotifications = (db.prepare(`
    SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0
  `).get(userId) as { cnt: number }).cnt;

  res.json({
    user: {
      id: userRow.id,
      publicId: userRow.public_id,
      email: userRow.email,
      role: req.authUser!.role,
      emailVerified: userRow.email_verified === 1,
      ageVerified: userRow.age_verified === 1,
      guardianConsent: userRow.guardian_consent === 1,
      lastActiveAt: userRow.last_active_at,
      createdAt: userRow.created_at,
      fullName: userRow.full_name ?? (req.authUser!.role === 'admin' ? 'EARNLY Admin' : 'EARNLY Member'),
      avatarUrl: userRow.avatar_url ?? null,
      avatarType: userRow.avatar_type ?? 'none',
      aiAvatarSeed: userRow.ai_avatar_seed ?? null,
      tierLabel: userRow.email_verified === 1 ? 'Verified' : 'Email Unverified',
    },
    financial,
    watching: {
      watchedToday,
      completedTotal,
      unlimited: true,
      adsEnabled: adSettings.adsEnabled,
      providerStatus: adSettings.adsEnabled ? 'Active (Unlimited)' : 'Paused by Admin',
    },
    unreadNotifications,
  });
});

app.patch('/api/profile', requireAuth, mutationRateLimiter, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  const fullName = req.body?.fullName !== undefined ? sanitizeString(req.body.fullName, 80) : undefined;
  const avatarType = req.body?.avatarType as string | undefined;
  const aiAvatarSeed = req.body?.aiAvatarSeed !== undefined ? sanitizeString(req.body.aiAvatarSeed, 64) : undefined;

  if (fullName !== undefined && fullName.length < 2) {
    res.status(400).json({ error: 'Full Name must be at least 2 characters.' });
    return;
  }

  const now = new Date().toISOString();
  if (fullName !== undefined) {
    db.prepare('UPDATE user_profiles SET full_name = ?, updated_at = ? WHERE user_id = ?').run(fullName, now, userId);
  }
  if (avatarType === 'none') {
    db.prepare("UPDATE user_profiles SET avatar_type = 'none', avatar_url = NULL, ai_avatar_seed = NULL, updated_at = ? WHERE user_id = ?").run(
      now,
      userId
    );
  } else if (avatarType === 'ai_svg') {
    const seed = aiAvatarSeed || req.authUser!.publicId;
    db.prepare("UPDATE user_profiles SET avatar_type = 'ai_svg', ai_avatar_seed = ?, updated_at = ? WHERE user_id = ?").run(
      seed,
      now,
      userId
    );
  }

  writeUserActivity({
    userId,
    activityType: 'profile_update',
    description: 'Updated profile details.',
    metadata: { fullNameChanged: fullName !== undefined, avatarType },
    ipAddress: req.ip ?? null,
  });
  writeAuditLog({
    actorUserId: userId,
    actorType: 'user',
    action: 'PROFILE_UPDATED',
    targetEntity: 'user_profiles',
    targetId: userId,
    ipAddress: req.ip ?? null,
  });

  const updated = db.prepare('SELECT full_name, avatar_url, avatar_type, ai_avatar_seed FROM user_profiles WHERE user_id = ?').get(userId);
  res.json({ profile: updated });
});

app.post('/api/profile/avatar', requireAuth, mutationRateLimiter, (req: AuthenticatedRequest, res) => {
  const dataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl : '';
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: 'Please upload a valid PNG, JPEG, or WebP image.' });
    return;
  }

  const mime = match[1];
  const base64Body = match[2];
  const buffer = Buffer.from(base64Body, 'base64');

  if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
    res.status(400).json({ error: 'Image file must be under 2 MB.' });
    return;
  }

  // Verify magic bytes
  const isPng = mime === 'image/png' && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  const isJpeg = mime === 'image/jpeg' && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isWebp =
    mime === 'image/webp' &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (!isPng && !isJpeg && !isWebp) {
    res.status(400).json({ error: 'Uploaded file contents do not match a valid image format.' });
    return;
  }

  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const filename = `${crypto.randomUUID()}.${ext}`;
  const resolvedDest = path.resolve(UPLOAD_DIR, filename);

  if (!resolvedDest.startsWith(UPLOAD_DIR + path.sep)) {
    res.status(400).json({ error: 'Invalid file destination.' });
    return;
  }

  fs.writeFileSync(resolvedDest, buffer);
  const avatarUrl = `/api/uploads/avatars/${filename}`;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE user_profiles
    SET avatar_url = ?, avatar_type = 'uploaded', updated_at = ?
    WHERE user_id = ?
  `).run(avatarUrl, now, req.authUser!.id);

  writeUserActivity({
    userId: req.authUser!.id,
    activityType: 'profile_update',
    description: 'Uploaded a new profile picture.',
    ipAddress: req.ip ?? null,
  });
  writeAuditLog({
    actorUserId: req.authUser!.id,
    actorType: 'user',
    action: 'AVATAR_UPLOADED',
    targetEntity: 'user_profiles',
    targetId: req.authUser!.id,
    ipAddress: req.ip ?? null,
  });

  res.json({ avatarUrl, avatarType: 'uploaded' });
});

app.get('/api/uploads/avatars/:filename', (req, res) => {
  const filename = req.params.filename;
  if (!/^[a-f0-9-]+\.(png|jpg|webp)$/.test(filename)) {
    res.status(400).json({ error: 'Invalid avatar identifier.' });
    return;
  }
  const resolved = path.resolve(UPLOAD_DIR, filename);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Avatar not found.' });
    return;
  }
  res.sendFile(resolved);
});

app.get('/api/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  const financial = getUserFinancialSummary(userId);
  const adSettings = getAdSettings();
  const activeAds = db
    .prepare("SELECT COUNT(*) AS cnt FROM advertisement_records WHERE provider_verified = 1 AND status = 'active'")
    .get() as { cnt: number };
  const events = db.prepare(`
    SELECT id, event_type, title, description, budget_cents, budget_verified, status, starts_at, ends_at
    FROM promotional_events
    ORDER BY created_at ASC
  `).all();

  res.json({
    financial,
    availableAdsCount: adSettings.adsEnabled ? activeAds.cnt : 0,
    adsEnabled: adSettings.adsEnabled,
    unlimited: true,
    events,
  });
});

// 4. Unlimited Advertisement Watching & Server-Verified Completion Flow (Zero 30/38-Ad Cap)
app.get('/api/ads/available', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  const adSettings = getAdSettings();
  const watchedToday = (db.prepare(`
    SELECT COUNT(*) AS cnt FROM ad_views
    WHERE user_id = ? AND verification_status = 'verified' AND date(viewed_at) = date('now')
  `).get(userId) as { cnt: number }).cnt;
  const completedCount = (db.prepare(`
    SELECT COUNT(*) AS cnt FROM ad_views
    WHERE user_id = ? AND verification_status = 'verified'
  `).get(userId) as { cnt: number }).cnt;

  const ads = adSettings.adsEnabled
    ? db
        .prepare(`
          SELECT id, provider_name, title, duration_seconds, reward_cents, provider_verified, status, thumbnail_url
          FROM advertisement_records
          WHERE provider_verified = 1 AND status = 'active'
          ORDER BY created_at ASC
        `)
        .all()
    : [];

  res.json({
    adsEnabled: adSettings.adsEnabled,
    unlimited: true,
    watchedToday,
    completedCount,
    rewardVerificationStatus: adSettings.adsEnabled ? 'Verified Ad Engine Ready' : 'Paused by Admin',
    adsterra: adSettings.adsEnabled
      ? adSettings.adsterra
      : {
          bannerKey: '',
          bannerInvokeSrc: '',
          bannerWidth: 320,
          bannerHeight: 50,
          nativeContainerId: '',
          nativeScriptSrc: '',
          socialBarScriptSrc: '',
        },
    ads,
  });
});

app.post('/api/ads/:adId/start', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  const adSettings = getAdSettings();
  if (!adSettings.adsEnabled) {
    res.status(403).json({ error: 'Advertisement watching is currently paused by the administrator.' });
    return;
  }

  const ad = db
    .prepare(`
      SELECT id, title, duration_seconds, reward_cents, status, provider_verified
      FROM advertisement_records
      WHERE id = ?
    `)
    .get(req.params.adId) as
    | {
        id: string;
        title: string;
        duration_seconds: number;
        reward_cents: number;
        status: string;
        provider_verified: number;
      }
    | undefined;

  if (!ad || ad.status !== 'active' || ad.provider_verified !== 1) {
    res.status(404).json({ error: 'Advertisement is not active.' });
    return;
  }

  const watchSessionId = crypto.randomUUID();
  const now = new Date().toISOString();
  const durationSeconds = Math.max(3, ad.duration_seconds || adSettings.defaultDurationSeconds);
  const rewardCents = Math.max(1, ad.reward_cents || adSettings.defaultRewardCents);

  db.prepare(`
    INSERT INTO ad_watch_sessions (id, user_id, ad_id, required_duration_seconds, reward_cents, started_at, completed)
    VALUES (?, ?, ?, ?, ?, ?, 0)
  `).run(watchSessionId, userId, ad.id, durationSeconds, rewardCents, now);

  touchUserLastActive(userId);
  res.status(201).json({
    watchSessionId,
    adId: ad.id,
    title: ad.title,
    durationSeconds,
    rewardCents,
    startedAt: now,
  });
});

app.post('/api/ads/:adId/complete', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  const watchSessionId = sanitizeString(req.body?.watchSessionId, 80);
  if (!watchSessionId) {
    res.status(400).json({ error: 'watchSessionId is required to verify ad completion.' });
    return;
  }

  const result = db.transaction(() => {
    const session = db
      .prepare(`
        SELECT ws.id, ws.user_id, ws.ad_id, ws.required_duration_seconds, ws.reward_cents, ws.started_at, ws.completed,
               a.title AS ad_title
        FROM ad_watch_sessions ws
        JOIN advertisement_records a ON a.id = ws.ad_id
        WHERE ws.id = ? AND ws.user_id = ? AND ws.ad_id = ?
      `)
      .get(watchSessionId, userId, req.params.adId) as
      | {
          id: string;
          user_id: string;
          ad_id: string;
          required_duration_seconds: number;
          reward_cents: number;
          started_at: string;
          completed: number;
          ad_title: string;
        }
      | undefined;

    if (!session) {
      return { kind: 'not_found' as const };
    }
    if (session.completed === 1) {
      return { kind: 'already_completed' as const };
    }

    const elapsedSeconds = (Date.now() - new Date(session.started_at).getTime()) / 1000;
    if (elapsedSeconds + 1 < session.required_duration_seconds) {
      return {
        kind: 'too_early' as const,
        remainingSeconds: Math.ceil(session.required_duration_seconds - elapsedSeconds),
      };
    }

    const now = new Date().toISOString();
    const viewId = crypto.randomUUID();
    const earningId = crypto.randomUUID();
    const txId = crypto.randomUUID();

    db.prepare('UPDATE ad_watch_sessions SET completed = 1, completed_at = ? WHERE id = ?').run(
      now,
      session.id
    );

    db.prepare(`
      INSERT INTO ad_views (id, user_id, ad_id, verification_status, reward_cents, viewed_at)
      VALUES (?, ?, ?, 'verified', ?, ?)
    `).run(viewId, userId, session.ad_id, session.reward_cents, now);

    db.prepare(`
      INSERT INTO earnings (id, user_id, source_type, reference_id, amount_cents, verified_by_provider, status, earned_at)
      VALUES (?, ?, 'ad_reward', ?, ?, 1, 'verified', ?)
    `).run(earningId, userId, viewId, session.reward_cents, now);

    db.prepare(`
      INSERT INTO transactions (id, user_id, tx_type, title, amount_cents, status, reference_id, created_at)
      VALUES (?, ?, 'ad_reward', ?, ?, 'Verified', ?, ?)
    `).run(txId, userId, `Ad Watch Reward · ${session.ad_title}`, session.reward_cents, viewId, now);

    db.prepare('UPDATE users SET last_active_at = ? WHERE id = ?').run(now, userId);

    return {
      kind: 'ok' as const,
      rewardCents: session.reward_cents,
      adTitle: session.ad_title,
      viewId,
    };
  })();

  if (result.kind === 'not_found') {
    res.status(404).json({ error: 'Watch session not found.' });
    return;
  }
  if (result.kind === 'already_completed') {
    res.status(409).json({ error: 'This advertisement watch session was already credited.' });
    return;
  }
  if (result.kind === 'too_early') {
    res.status(400).json({
      error: `Please finish watching the full advertisement (${result.remainingSeconds}s remaining).`,
    });
    return;
  }

  writeUserActivity({
    userId,
    activityType: 'ad_view',
    description: `Completed advertisement "${result.adTitle}" (+$${(result.rewardCents / 100).toFixed(2)}).`,
    metadata: { adId: req.params.adId, viewId: result.viewId, rewardCents: result.rewardCents },
    ipAddress: req.ip ?? null,
  });
  writeAuditLog({
    actorUserId: userId,
    actorType: 'user',
    action: 'AD_WATCH_COMPLETED',
    targetEntity: 'ad_views',
    targetId: result.viewId,
    details: { adId: req.params.adId, rewardCents: result.rewardCents },
    ipAddress: req.ip ?? null,
  });

  const watchedToday = (db.prepare(`
    SELECT COUNT(*) AS cnt FROM ad_views
    WHERE user_id = ? AND verification_status = 'verified' AND date(viewed_at) = date('now')
  `).get(userId) as { cnt: number }).cnt;
  const completedTotal = (db.prepare(`
    SELECT COUNT(*) AS cnt FROM ad_views
    WHERE user_id = ? AND verification_status = 'verified'
  `).get(userId) as { cnt: number }).cnt;
  const financial = getUserFinancialSummary(userId);

  res.json({
    verified: true,
    rewardCents: result.rewardCents,
    watchedToday,
    completedTotal,
    financial,
  });
});

app.post('/api/ads/:adId/watch', requireAuth, (req: AuthenticatedRequest, res) => {
  res.status(400).json({
    error: 'Use POST /api/ads/:adId/start followed by POST /api/ads/:adId/complete after watching.',
  });
});

// 5. Withdrawals & Earnings History
app.get('/api/withdrawals', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  const financial = getUserFinancialSummary(userId);
  const requests = db.prepare(`
    SELECT id, provider, amount_cents, account_holder_name, mobile_account_number, status, provider_reference, failure_reason, created_at, updated_at
    FROM withdrawal_requests
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT 50
  `).all(userId);

  const savedMethods = db.prepare(`
    SELECT id, provider, account_holder_name, mobile_account_number, is_default
    FROM payment_methods
    WHERE user_id = ?
    ORDER BY created_at DESC
  `).all(userId);

  res.json({
    availableBalanceCents: financial.availableBalanceCents,
    minimumWithdrawalCents: financial.minimumWithdrawalCents,
    livePayoutConfigured: false,
    livePayoutNotice: 'Phase 1 stores verified withdrawal requests in Pending status. Actual disbursement requires Phase 3 Easypaisa/JazzCash business API integration.',
    requests,
    savedMethods,
  });
});

app.post('/api/withdrawals', requireAuth, mutationRateLimiter, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  const provider = sanitizeString(req.body?.provider, 32);
  const accountHolderName = sanitizeString(req.body?.accountHolderName, 80);
  const rawMobile = sanitizeString(req.body?.mobileAccountNumber, 24);
  const amountDollars = Number(req.body?.amountDollars);
  const idempotencyKey = sanitizeString(req.body?.idempotencyKey, 80) || crypto.randomUUID();

  if (provider !== 'Easypaisa' && provider !== 'JazzCash') {
    res.status(400).json({ error: 'Select a valid withdrawal method: Easypaisa or JazzCash.' });
    return;
  }
  if (!Number.isFinite(amountDollars) || amountDollars <= 0) {
    res.status(400).json({ error: 'Enter a valid withdrawal amount.' });
    return;
  }
  const amountCents = Math.round(amountDollars * 100);
  if (amountCents < 100) {
    res.status(400).json({ error: 'Minimum withdrawal requirement is $1.00.' });
    return;
  }
  if (accountHolderName.length < 2) {
    res.status(400).json({ error: 'Enter the full account holder name.' });
    return;
  }
  if (!isValidPakistaniMobile(rawMobile)) {
    res.status(400).json({
      error: 'Enter a valid Pakistani mobile account number (e.g. 03001234567 or +923001234567).',
    });
    return;
  }

  const normalizedMobile = normalizePakistaniMobile(rawMobile);

  try {
    const result = db.transaction(() => {
      // Check idempotency key
      const dupKey = db.prepare('SELECT id, status FROM withdrawal_requests WHERE idempotency_key = ?').get(idempotencyKey) as
        | { id: string; status: string }
        | undefined;
      if (dupKey) {
        return { kind: 'duplicate' as const, existingId: dupKey.id };
      }

      // Prevent duplicate pending withdrawal requests
      const existingPending = db.prepare(`
        SELECT id FROM withdrawal_requests
        WHERE user_id = ? AND status IN ('Pending', 'Processing')
      `).get(userId) as { id: string } | undefined;
      if (existingPending) {
        return { kind: 'pendingConflict' as const };
      }

      const financial = getUserFinancialSummary(userId);
      if (amountCents > financial.availableBalanceCents) {
        return { kind: 'insufficientBalance' as const, availableCents: financial.availableBalanceCents };
      }

      const withdrawalId = crypto.randomUUID();
      const txId = crypto.randomUUID();
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO withdrawal_requests (
          id, user_id, idempotency_key, provider, amount_cents,
          account_holder_name, mobile_account_number, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)
      `).run(withdrawalId, userId, idempotencyKey, provider, amountCents, accountHolderName, normalizedMobile, now, now);

      db.prepare(`
        INSERT INTO transactions (id, user_id, tx_type, title, amount_cents, status, reference_id, created_at)
        VALUES (?, ?, 'withdrawal', ?, ?, 'Pending', ?, ?)
      `).run(txId, userId, `Withdrawal Request (${provider})`, -amountCents, withdrawalId, now);

      db.prepare(`
        INSERT INTO payment_methods (id, user_id, provider, account_holder_name, mobile_account_number, is_default, created_at)
        VALUES (?, ?, ?, ?, ?, 1, ?)
      `).run(crypto.randomUUID(), userId, provider, accountHolderName, normalizedMobile, now);

      db.prepare(`
        INSERT INTO notifications (id, user_id, title, body, category, is_read, created_at)
        VALUES (?, ?, ?, ?, 'withdrawal', 0, ?)
      `).run(
        crypto.randomUUID(),
        userId,
        'Withdrawal Request Recorded',
        `Your $${(amountCents / 100).toFixed(2)} request via ${provider} is Pending Phase 2/3 payment provider processing.`,
        now
      );

      return {
        kind: 'ok' as const,
        withdrawal: {
          id: withdrawalId,
          provider,
          amount_cents: amountCents,
          account_holder_name: accountHolderName,
          mobile_account_number: normalizedMobile,
          status: 'Pending' as const,
          provider_reference: null,
          failure_reason: null,
          created_at: now,
          updated_at: now,
        },
      };
    })();

    if (result.kind === 'duplicate') {
      res.status(409).json({ error: 'Duplicate withdrawal request detected.' });
      return;
    }
    if (result.kind === 'pendingConflict') {
      res.status(409).json({
        error: 'You already have a Pending withdrawal request. Wait for it to resolve before submitting another.',
      });
      return;
    }
    if (result.kind === 'insufficientBalance') {
      res.status(400).json({
        error: `Insufficient verified available balance ($${(result.availableCents / 100).toFixed(2)}).`,
      });
      return;
    }

    writeUserActivity({
      userId,
      activityType: 'withdrawal_request',
      description: `Submitted $${(amountCents / 100).toFixed(2)} withdrawal request via ${provider} (Pending).`,
      metadata: { withdrawalId: result.withdrawal.id, provider, amountCents },
      ipAddress: req.ip ?? null,
    });
    writeAuditLog({
      actorUserId: userId,
      actorType: 'user',
      action: 'WITHDRAWAL_REQUEST_CREATED',
      targetEntity: 'withdrawal_requests',
      targetId: result.withdrawal.id,
      details: { provider, amountCents },
      ipAddress: req.ip ?? null,
    });

    res.status(201).json({
      withdrawal: result.withdrawal,
      notice: 'Request recorded as Pending. Actual money transfer requires Phase 2/3 payment provider activation.',
    });
  } catch (err) {
    logSystemError('high', 'POST /api/withdrawals', 'Withdrawal submission failed', err);
    res.status(500).json({ error: 'Unable to submit withdrawal request.' });
  }
});

app.get('/api/earnings/history', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  const filter = sanitizeString(req.query.filter, 24).toLowerCase() || 'all';

  let sql = `
    SELECT id, tx_type, title, amount_cents, status, reference_id, created_at
    FROM transactions
    WHERE user_id = ?
  `;
  if (filter === 'daily') {
    sql += ` AND date(created_at) = date('now')`;
  } else if (filter === 'weekly') {
    sql += ` AND created_at >= datetime('now', '-7 days')`;
  } else if (filter === 'transactions') {
    sql += ` AND tx_type = 'withdrawal'`;
  }
  sql += ` ORDER BY created_at DESC LIMIT 100`;

  const items = db.prepare(sql).all(userId);
  res.json({ filter, items });
});

// 6. Notifications
app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const items = db.prepare(`
    SELECT id, title, body, category, is_read, created_at
    FROM notifications
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT 40
  `).all(req.authUser!.id);
  res.json({ notifications: items });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.authUser!.id);
  res.json({ updated: true });
});

// 7. Permanent User Memory, Activity, Privacy, Data Export & Account Deletion
app.get('/api/memory', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  const activity = db.prepare(`
    SELECT id, activity_type, description, created_at
    FROM user_activity
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT 40
  `).all(userId);

  const memoryItems = db.prepare(`
    SELECT id, category, memory_key, memory_value, updated_at
    FROM user_memory
    WHERE user_id = ?
    ORDER BY updated_at DESC
    LIMIT 50
  `).all(userId);

  const activeSessions = db.prepare(`
    SELECT id, user_agent, created_at, expires_at
    FROM sessions
    WHERE user_id = ? AND revoked_at IS NULL AND expires_at > datetime('now')
    ORDER BY created_at DESC
  `).all(userId);

  const auditEntries = db.prepare(`
    SELECT id, action, target_entity, created_at
    FROM audit_logs
    WHERE actor_user_id = ?
    ORDER BY created_at DESC
    LIMIT 30
  `).all(userId);

  res.json({ activity, memoryItems, activeSessions, auditEntries });
});

app.patch('/api/memory/preferences', requireAuth, mutationRateLimiter, (req: AuthenticatedRequest, res) => {
  const key = sanitizeString(req.body?.key, 64);
  const value = sanitizeString(req.body?.value, 256);
  const allowedKeys = new Set(['analytics_minimal_mode', 'email_campaign_alerts', 'security_login_alerts']);
  if (!allowedKeys.has(key)) {
    res.status(400).json({ error: 'Unsupported preference key.' });
    return;
  }

  const now = new Date().toISOString();
  const existing = db.prepare(`
    SELECT id FROM user_memory WHERE user_id = ? AND category = 'privacy_setting' AND memory_key = ?
  `).get(req.authUser!.id, key) as { id: string } | undefined;

  if (existing) {
    db.prepare('UPDATE user_memory SET memory_value = ?, updated_at = ? WHERE id = ?').run(value, now, existing.id);
  } else {
    db.prepare(`
      INSERT INTO user_memory (id, user_id, category, memory_key, memory_value, created_at, updated_at)
      VALUES (?, ?, 'privacy_setting', ?, ?, ?, ?)
    `).run(crypto.randomUUID(), req.authUser!.id, key, value, now, now);
  }

  writeAuditLog({
    actorUserId: req.authUser!.id,
    actorType: 'user',
    action: 'PRIVACY_PREFERENCE_UPDATED',
    targetEntity: 'user_memory',
    details: { key, value },
    ipAddress: req.ip ?? null,
  });
  res.json({ saved: true, key, value });
});

app.get('/api/memory/export', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  const user = db.prepare('SELECT id, public_id, email, email_verified, age_verified, guardian_consent, created_at FROM users WHERE id = ?').get(userId);
  const profile = db.prepare('SELECT full_name, avatar_type, tier_label, daily_ad_limit, updated_at FROM user_profiles WHERE user_id = ?').get(userId);
  const activity = db.prepare('SELECT activity_type, description, created_at FROM user_activity WHERE user_id = ? ORDER BY created_at DESC').all(userId);
  const memory = db.prepare('SELECT category, memory_key, memory_value, created_at, updated_at FROM user_memory WHERE user_id = ?').all(userId);
  const earnings = db.prepare('SELECT source_type, amount_cents, verified_by_provider, status, earned_at FROM earnings WHERE user_id = ?').all(userId);
  const transactions = db.prepare('SELECT tx_type, title, amount_cents, status, created_at FROM transactions WHERE user_id = ?').all(userId);
  const withdrawals = db.prepare('SELECT provider, amount_cents, status, created_at, updated_at FROM withdrawal_requests WHERE user_id = ?').all(userId);

  writeUserActivity({
    userId,
    activityType: 'data_export',
    description: 'Exported personal account data archive.',
    ipAddress: req.ip ?? null,
  });
  writeAuditLog({
    actorUserId: userId,
    actorType: 'user',
    action: 'USER_DATA_EXPORTED',
    targetEntity: 'users',
    targetId: userId,
    ipAddress: req.ip ?? null,
  });

  res.json({
    exportedAt: new Date().toISOString(),
    user,
    profile,
    activity,
    memory,
    earnings,
    transactions,
    withdrawals,
  });
});

app.delete('/api/account', requireAuth, mutationRateLimiter, (req: AuthenticatedRequest, res) => {
  const userId = req.authUser!.id;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as { password_hash: string } | undefined;
  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(400).json({ error: 'Password confirmation is required to delete your account.' });
    return;
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`
      UPDATE users
      SET email = ?, deleted_at = ?, updated_at = ?
      WHERE id = ?
    `).run(`deleted_${userId}@deleted.local`, now, now, userId);

    db.prepare(`
      UPDATE user_profiles
      SET full_name = 'Deleted User', avatar_url = NULL, avatar_type = 'none', ai_avatar_seed = NULL, updated_at = ?
      WHERE user_id = ?
    `).run(now, userId);

    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, userId);
  })();

  writeAuditLog({
    actorUserId: userId,
    actorType: 'user',
    action: 'ACCOUNT_DELETED',
    targetEntity: 'users',
    targetId: userId,
    ipAddress: req.ip ?? null,
  });
  clearSessionCookie(req, res);
  res.json({ deleted: true });
});

// 8. Support Assistant (stored in user_memory; uses server-side Gemini ThinkingLevel.HIGH)
app.post('/api/support/ask', requireAuth, mutationRateLimiter, async (req: AuthenticatedRequest, res) => {
  const question = sanitizeString(req.body?.question, 800);
  if (question.length < 3) {
    res.status(400).json({ error: 'Please enter a question (at least 3 characters).' });
    return;
  }
  try {
    const reply = await handleSupportQuery({ userId: req.authUser!.id, question });
    if (!reply.configured) {
      res.status(503).json(reply);
      return;
    }
    writeUserActivity({
      userId: req.authUser!.id,
      activityType: 'support_query',
      description: 'Submitted a support inquiry.',
      ipAddress: req.ip ?? null,
    });
    res.json(reply);
  } catch (err) {
    logSystemError('medium', 'POST /api/support/ask', 'Support query failed', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to reach AI support service.',
    });
  }
});

// 9. Backend-Only AI Orchestration & CEO AI Supervisor Endpoints (Admin-only, zero user UI tab)
app.get('/api/internal/ai/status', requireAuth, requireAdmin, (_req, res) => {
  res.json(getOrchestratorStatus());
});

app.get('/api/internal/ai/agents', requireAuth, requireAdmin, (_req, res) => {
  const agents = db.prepare(`
    SELECT agent_code, team_number, team_name, role_name, responsibility, runtime_status, last_run_at
    FROM agent_registry
    ORDER BY team_number ASC, agent_code ASC
  `).all();
  res.json({ total: agents.length, agents });
});

app.post('/api/internal/ai/queue-task', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  try {
    const agentCode = sanitizeString(req.body?.agentCode, 20);
    const taskType = sanitizeString(req.body?.taskType, 80);
    if (!agentCode || !taskType) {
      res.status(400).json({ error: 'agentCode and taskType are required.' });
      return;
    }
    const task = queueAgentTask({
      agentCode,
      taskType,
      payload: typeof req.body?.payload === 'object' ? req.body.payload : undefined,
      requestedBy: req.authUser!.id,
    });
    res.status(201).json(task);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid task request.' });
  }
});

app.post('/api/internal/ai/ceo-review', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
  const result = await runCeoAiHealthReview(req.authUser!.id);
  if (!result.configured) {
    res.status(503).json(result);
    return;
  }
  res.json(result);
});

// 10. Admin Panel & External Admin API (ProFucalaoffcial@gmail.com session OR x-admin-secret + CORS)
app.use('/api/admin', adminCorsMiddleware);

function formatPublicSmtpResponse() {
  const s = getEffectiveSmtpSettings();
  return {
    smtpHost: s.smtpHost,
    smtpPort: s.smtpPort,
    smtpUser: s.smtpUser,
    smtpFrom: s.smtpFrom,
    smtpPassConfigured: Boolean(s.smtpPass),
    smtpPassMasked: s.smtpPass ? '••••••••' : '',
    configured: s.configured,
    source: s.source,
    updatedAt: s.updatedAt,
  };
}

app.get('/api/admin/smtp-settings', authRateLimiter, requireAdminAccess, (_req, res) => {
  res.json(formatPublicSmtpResponse());
});

app.put('/api/admin/smtp-settings', mutationRateLimiter, requireAdminAccess, (req: AuthenticatedRequest, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const rawHost = body.smtpHost ?? body.SMTP_HOST;
  const rawPort = body.smtpPort ?? body.SMTP_PORT;
  const rawUser = body.smtpUser ?? body.SMTP_USER;
  const rawPass = body.smtpPass ?? body.SMTP_PASS;
  const rawFrom = body.smtpFrom ?? body.SMTP_FROM;
  const clearPass = body.clearPass === true;

  const smtpHost = rawHost !== undefined ? sanitizeString(String(rawHost), 255) : undefined;
  const smtpPort = rawPort !== undefined ? sanitizeString(String(rawPort), 10) : undefined;
  const smtpUser = rawUser !== undefined ? sanitizeString(String(rawUser), 255) : undefined;
  const smtpPass =
    rawPass !== undefined && typeof rawPass === 'string' && rawPass !== '••••••••'
      ? rawPass.slice(0, 512)
      : undefined;
  const smtpFrom = rawFrom !== undefined ? sanitizeString(String(rawFrom), 255) : undefined;

  if (smtpPort !== undefined && smtpPort !== '') {
    const portNum = Number(smtpPort);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      res.status(400).json({ error: 'smtpPort must be a valid port between 1 and 65535.' });
      return;
    }
  }

  if (smtpFrom !== undefined && smtpFrom !== '' && !isValidEmail(smtpFrom)) {
    res.status(400).json({ error: 'smtpFrom must be a valid email address.' });
    return;
  }

  saveSmtpSettings({
    smtpHost,
    smtpPort,
    smtpUser,
    smtpPass,
    smtpFrom,
    clearPass,
  });

  writeAuditLog({
    actorUserId: req.authUser?.id ?? null,
    actorType: 'system',
    action: 'ADMIN_SMTP_SETTINGS_UPDATED',
    targetEntity: 'smtp_settings',
    targetId: '1',
    details: {
      smtpHostUpdated: smtpHost !== undefined,
      smtpPortUpdated: smtpPort !== undefined,
      smtpUserUpdated: smtpUser !== undefined,
      smtpPassUpdated: smtpPass !== undefined || clearPass,
      smtpFromUpdated: smtpFrom !== undefined,
    },
    ipAddress: req.ip ?? null,
  });

  res.json(formatPublicSmtpResponse());
});

app.get('/api/admin/users', authRateLimiter, requireAdminAccess, (_req, res) => {
  const rows = db
    .prepare(`
      SELECT u.id, u.public_id, u.email, u.role, u.email_verified, u.created_at, u.last_active_at,
             p.full_name,
             (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > datetime('now')) AS active_sessions,
             (SELECT COUNT(*) FROM ad_views av WHERE av.user_id = u.id AND av.verification_status = 'verified') AS ads_watched_count,
             (SELECT COALESCE(SUM(e.amount_cents), 0) FROM earnings e WHERE e.user_id = u.id AND e.status = 'verified' AND e.verified_by_provider = 1) AS total_earnings_cents
      FROM users u
      LEFT JOIN user_profiles p ON p.user_id = u.id
      WHERE u.deleted_at IS NULL
      ORDER BY u.created_at DESC
      LIMIT 200
    `)
    .all() as Array<{
    id: string;
    public_id: string;
    email: string;
    role: 'user' | 'admin';
    email_verified: number;
    created_at: string;
    last_active_at: string | null;
    full_name: string | null;
    active_sessions: number;
    ads_watched_count: number;
    total_earnings_cents: number;
  }>;

  const users = rows.map((r) => {
    const financial = getUserFinancialSummary(r.id);
    const presenceStatus = computePresenceStatus(r.last_active_at ?? r.created_at, r.active_sessions > 0);
    return {
      id: r.id,
      publicId: r.public_id,
      email: r.email,
      fullName: r.full_name || 'Member',
      role: isAdminEmail(r.email) ? 'admin' : r.role,
      emailVerified: r.email_verified === 1,
      createdAt: r.created_at,
      lastActiveAt: r.last_active_at ?? r.created_at,
      presenceStatus,
      adsWatchedCount: r.ads_watched_count,
      totalEarningsCents: r.total_earnings_cents,
      availableBalanceCents: financial.availableBalanceCents,
    };
  });

  const summary = {
    totalUsers: users.length,
    onlineUsers: users.filter((u) => u.presenceStatus === 'online').length,
    offlineUsers: users.filter((u) => u.presenceStatus === 'offline').length,
    inactiveUsers: users.filter((u) => u.presenceStatus === 'inactive').length,
  };

  res.json({ summary, users });
});

app.get('/api/admin/activity', authRateLimiter, requireAdminAccess, (_req, res) => {
  const activities = db
    .prepare(`
      SELECT a.id, a.user_id, a.activity_type, a.description, a.created_at,
             u.email, u.public_id, u.last_active_at, u.created_at AS user_created_at,
             p.full_name
      FROM user_activity a
      JOIN users u ON u.id = a.user_id
      LEFT JOIN user_profiles p ON p.user_id = u.id
      WHERE u.deleted_at IS NULL
      ORDER BY a.created_at DESC
      LIMIT 100
    `)
    .all();

  const totalAdsWatched = (db
    .prepare("SELECT COUNT(*) AS cnt FROM ad_views WHERE verification_status = 'verified'")
    .get() as { cnt: number }).cnt;
  const totalVerifiedEarningsCents = (db
    .prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM earnings WHERE status = 'verified' AND verified_by_provider = 1")
    .get() as { total: number }).total;

  res.json({
    metrics: {
      totalAdsWatched,
      totalVerifiedEarningsCents,
    },
    activities,
  });
});

app.get('/api/admin/ad-settings', authRateLimiter, requireAdminAccess, (_req, res) => {
  const settings = getAdSettings();
  const ads = db
    .prepare(`
      SELECT id, provider_name, title, duration_seconds, reward_cents, provider_verified, status, created_at
      FROM advertisement_records
      ORDER BY created_at ASC
    `)
    .all();
  res.json({ settings, ads });
});

app.put('/api/admin/ad-settings', mutationRateLimiter, requireAdminAccess, (req: AuthenticatedRequest, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;

  if (body.action === 'create_ad') {
    const title = sanitizeString(body.title, 120);
    const durationSeconds = Number(body.durationSeconds);
    const rewardCents = Number(body.rewardCents);
    if (title.length < 2) {
      res.status(400).json({ error: 'Advertisement title must be at least 2 characters.' });
      return;
    }
    if (!Number.isInteger(durationSeconds) || durationSeconds < 3 || durationSeconds > 180) {
      res.status(400).json({ error: 'durationSeconds must be an integer between 3 and 180.' });
      return;
    }
    if (!Number.isInteger(rewardCents) || rewardCents < 1 || rewardCents > 1000) {
      res.status(400).json({ error: 'rewardCents must be an integer between 1 and 1000.' });
      return;
    }
    const id = crypto.randomUUID();
    db.prepare(`
      INSERT INTO advertisement_records (id, provider_name, provider_ad_id, title, duration_seconds, reward_cents, provider_verified, status, created_at)
      VALUES (?, 'Earnly Ad Engine', ?, ?, ?, ?, 1, 'active', ?)
    `).run(id, `ad-${Date.now()}`, title, durationSeconds, rewardCents, new Date().toISOString());

    writeAuditLog({
      actorUserId: req.authUser?.id ?? null,
      actorType: 'system',
      action: 'ADMIN_AD_CREATED',
      targetEntity: 'advertisement_records',
      targetId: id,
      details: { title, durationSeconds, rewardCents },
      ipAddress: req.ip ?? null,
    });
  } else if (body.action === 'toggle_ad') {
    const adId = sanitizeString(body.adId, 80);
    const ad = db.prepare('SELECT status FROM advertisement_records WHERE id = ?').get(adId) as
      | { status: string }
      | undefined;
    if (!ad) {
      res.status(404).json({ error: 'Advertisement not found.' });
      return;
    }
    const nextStatus = ad.status === 'active' ? 'paused' : 'active';
    db.prepare('UPDATE advertisement_records SET status = ? WHERE id = ?').run(nextStatus, adId);
  } else {
    const adsEnabled = body.adsEnabled !== undefined ? Boolean(body.adsEnabled) : undefined;
    const defaultRewardCents =
      body.defaultRewardCents !== undefined ? Number(body.defaultRewardCents) : undefined;
    const defaultDurationSeconds =
      body.defaultDurationSeconds !== undefined ? Number(body.defaultDurationSeconds) : undefined;

    if (
      defaultRewardCents !== undefined &&
      (!Number.isInteger(defaultRewardCents) || defaultRewardCents < 1 || defaultRewardCents > 1000)
    ) {
      res.status(400).json({ error: 'defaultRewardCents must be an integer between 1 and 1000.' });
      return;
    }
    if (
      defaultDurationSeconds !== undefined &&
      (!Number.isInteger(defaultDurationSeconds) || defaultDurationSeconds < 3 || defaultDurationSeconds > 180)
    ) {
      res.status(400).json({ error: 'defaultDurationSeconds must be an integer between 3 and 180.' });
      return;
    }

    const validateHttpsScriptUrl = (raw: unknown, label: string): string | undefined | { error: string } => {
      if (raw === undefined) return undefined;
      if (typeof raw !== 'string') return { error: `${label} must be a string.` };
      const trimmed = raw.trim();
      if (!trimmed) return '';
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'https:') {
          return { error: `${label} must use https://` };
        }
        const host = parsed.hostname.toLowerCase();
        if (
          host === 'localhost' ||
          host === '127.0.0.1' ||
          host === '0.0.0.0' ||
          host === '169.254.169.254' ||
          host.startsWith('10.') ||
          host.startsWith('192.168.') ||
          /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
        ) {
          return { error: `${label} cannot point to a private or loopback host.` };
        }
        return parsed.toString().slice(0, 500);
      } catch {
        return { error: `${label} must be a valid HTTPS URL.` };
      }
    };

    const validateUnitId = (raw: unknown, label: string): string | undefined | { error: string } => {
      if (raw === undefined) return undefined;
      if (typeof raw !== 'string') return { error: `${label} must be a string.` };
      const trimmed = raw.trim();
      if (!trimmed) return '';
      if (!/^[a-zA-Z0-9_-]{4,96}$/.test(trimmed)) {
        return { error: `${label} must be 4-96 alphanumeric, hyphen, or underscore characters.` };
      }
      return trimmed;
    };

    const rawAdsterra =
      body.adsterra && typeof body.adsterra === 'object'
        ? (body.adsterra as Record<string, unknown>)
        : undefined;

    let adsterraUpdate:
      | {
          bannerKey?: string;
          bannerInvokeSrc?: string;
          bannerWidth?: number;
          bannerHeight?: number;
          nativeContainerId?: string;
          nativeScriptSrc?: string;
          socialBarScriptSrc?: string;
        }
      | undefined;

    if (rawAdsterra) {
      const bKey = validateUnitId(rawAdsterra.bannerKey, 'Banner placement key');
      if (typeof bKey === 'object') {
        res.status(400).json({ error: bKey.error });
        return;
      }
      const bSrc = validateHttpsScriptUrl(rawAdsterra.bannerInvokeSrc, 'Banner script URL');
      if (typeof bSrc === 'object') {
        res.status(400).json({ error: bSrc.error });
        return;
      }
      const nId = validateUnitId(rawAdsterra.nativeContainerId, 'Native Banner container ID');
      if (typeof nId === 'object') {
        res.status(400).json({ error: nId.error });
        return;
      }
      const nSrc = validateHttpsScriptUrl(rawAdsterra.nativeScriptSrc, 'Native Banner script URL');
      if (typeof nSrc === 'object') {
        res.status(400).json({ error: nSrc.error });
        return;
      }
      const sSrc = validateHttpsScriptUrl(rawAdsterra.socialBarScriptSrc, 'Social Bar script URL');
      if (typeof sSrc === 'object') {
        res.status(400).json({ error: sSrc.error });
        return;
      }

      const bWidth =
        rawAdsterra.bannerWidth !== undefined ? Number(rawAdsterra.bannerWidth) : undefined;
      const bHeight =
        rawAdsterra.bannerHeight !== undefined ? Number(rawAdsterra.bannerHeight) : undefined;
      if (bWidth !== undefined && (!Number.isInteger(bWidth) || bWidth < 120 || bWidth > 1200)) {
        res.status(400).json({ error: 'bannerWidth must be an integer between 120 and 1200.' });
        return;
      }
      if (bHeight !== undefined && (!Number.isInteger(bHeight) || bHeight < 30 || bHeight > 800)) {
        res.status(400).json({ error: 'bannerHeight must be an integer between 30 and 800.' });
        return;
      }

      adsterraUpdate = {
        bannerKey: bKey,
        bannerInvokeSrc: bSrc,
        bannerWidth: bWidth,
        bannerHeight: bHeight,
        nativeContainerId: nId,
        nativeScriptSrc: nSrc,
        socialBarScriptSrc: sSrc,
      };
    }

    saveAdSettings({ adsEnabled, defaultRewardCents, defaultDurationSeconds, adsterra: adsterraUpdate });
    writeAuditLog({
      actorUserId: req.authUser?.id ?? null,
      actorType: 'system',
      action: 'ADMIN_AD_SETTINGS_UPDATED',
      targetEntity: 'ad_settings',
      targetId: '1',
      details: {
        adsEnabled,
        defaultRewardCents,
        defaultDurationSeconds,
        adsterraUpdated: Boolean(adsterraUpdate),
      },
      ipAddress: req.ip ?? null,
    });
  }

  const settings = getAdSettings();
  const ads = db
    .prepare(`
      SELECT id, provider_name, title, duration_seconds, reward_cents, provider_verified, status, created_at
      FROM advertisement_records
      ORDER BY created_at ASC
    `)
    .all();
  res.json({ settings, ads });
});

// Unknown /api/* handler
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  const PORT = 3000;
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EARNLY server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
