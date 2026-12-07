import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

export function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function isValidPasswordHash(storedHash: unknown): boolean {
  if (typeof storedHash !== 'string') return false;
  const trimmed = storedHash.trim();
  const parts = trimmed.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  return /^[0-9a-f]{16,}$/i.test(salt) && /^[0-9a-f]{64,}$/i.test(expectedHex) && expectedHex.length % 2 === 0;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordWithUpgrade(
  password: string,
  storedHash: unknown
): { valid: boolean; needsUpgrade: boolean; reason?: string } {
  if (typeof password !== 'string' || password.length === 0) {
    return { valid: false, needsUpgrade: false, reason: 'empty_password' };
  }
  if (typeof storedHash !== 'string' || storedHash.trim().length === 0) {
    return { valid: false, needsUpgrade: false, reason: 'missing_hash' };
  }

  const trimmed = storedHash.trim();

  try {
    const colonParts = trimmed.split(':');

    // Legacy SHA-256 format: "sha256:<hex>" or bare 64-char hex digest
    const shaHex = trimmed.toLowerCase().startsWith('sha256:') ? trimmed.slice(7) : trimmed;
    if (/^[0-9a-f]{64}$/i.test(shaHex)) {
      const expectedBuf = Buffer.from(shaHex, 'hex');
      const actualBuf = crypto.createHash('sha256').update(password).digest();
      const valid = actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
      return { valid, needsUpgrade: valid, reason: valid ? undefined : 'sha256_mismatch' };
    }

    // Canonical format: "<hexSalt>:<hexScrypt>" (or "scrypt:<salt>:<hex>")
    if (colonParts.length === 2 && colonParts[0].toLowerCase() !== 'sha256') {
      const [salt, expectedHex] = colonParts;
      if (salt && expectedHex && /^[0-9a-f]+$/i.test(expectedHex) && expectedHex.length % 2 === 0) {
        const expectedBuf = Buffer.from(expectedHex, 'hex');
        const derived = crypto.scryptSync(password, salt, expectedBuf.length);
        const valid = derived.length === expectedBuf.length && crypto.timingSafeEqual(derived, expectedBuf);
        return { valid, needsUpgrade: false, reason: valid ? undefined : 'scrypt_mismatch' };
      }
    }

    if (colonParts.length === 3 && colonParts[0] === 'scrypt') {
      const [, salt, expectedHex] = colonParts;
      if (salt && expectedHex && /^[0-9a-f]+$/i.test(expectedHex) && expectedHex.length % 2 === 0) {
        const expectedBuf = Buffer.from(expectedHex, 'hex');
        const derived = crypto.scryptSync(password, salt, expectedBuf.length);
        const valid = derived.length === expectedBuf.length && crypto.timingSafeEqual(derived, expectedBuf);
        return { valid, needsUpgrade: valid, reason: valid ? undefined : 'scrypt_prefixed_mismatch' };
      }
    }

    // Legacy scrypt format: "scrypt$<salt>$<hex>"
    const dollarParts = trimmed.split('$');
    if (dollarParts.length === 3 && dollarParts[0] === 'scrypt') {
      const [, salt, expectedHex] = dollarParts;
      if (salt && expectedHex && /^[0-9a-f]+$/i.test(expectedHex) && expectedHex.length % 2 === 0) {
        const expectedBuf = Buffer.from(expectedHex, 'hex');
        const derived = crypto.scryptSync(password, salt, expectedBuf.length);
        const valid = derived.length === expectedBuf.length && crypto.timingSafeEqual(derived, expectedBuf);
        return { valid, needsUpgrade: valid, reason: valid ? undefined : 'scrypt_dollar_mismatch' };
      }
    }

    // Legacy PBKDF2 format: "pbkdf2:<iterations>:<salt>:<hex>"
    if (colonParts.length === 4 && colonParts[0] === 'pbkdf2') {
      const iterations = Number(colonParts[1]);
      const salt = colonParts[2];
      const expectedHex = colonParts[3];
      if (Number.isInteger(iterations) && iterations >= 1000 && salt && /^[0-9a-f]+$/i.test(expectedHex)) {
        const expectedBuf = Buffer.from(expectedHex, 'hex');
        const derived = crypto.pbkdf2Sync(password, salt, iterations, expectedBuf.length, 'sha512');
        const valid = derived.length === expectedBuf.length && crypto.timingSafeEqual(derived, expectedBuf);
        return { valid, needsUpgrade: valid, reason: valid ? undefined : 'pbkdf2_mismatch' };
      }
    }

    return { valid: false, needsUpgrade: false, reason: 'unrecognized_hash_format' };
  } catch {
    return { valid: false, needsUpgrade: false, reason: 'hash_verify_exception' };
  }
}

export function verifyPassword(password: string, storedHash: unknown): boolean {
  return verifyPasswordWithUpgrade(password, storedHash).valid;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generatePublicUserId(): string {
  const num = crypto.randomInt(10000, 99999);
  return `EW-${num}`;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

export function isStrongPassword(password: string): { valid: boolean; reason?: string } {
  if (typeof password !== 'string' || password.length < 8) {
    return { valid: false, reason: 'Password must be at least 8 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, reason: 'Password must be at most 128 characters long.' };
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return { valid: false, reason: 'Password must include both letters and numbers.' };
  }
  return { valid: true };
}

export function isValidPakistaniMobile(phone: string): boolean {
  const cleaned = phone.replace(/[\s-]/g, '');
  return /^(03\d{9}|\+923\d{9})$/.test(cleaned);
}

export function normalizePakistaniMobile(phone: string): string {
  const cleaned = phone.replace(/[\s-]/g, '');
  if (cleaned.startsWith('+923')) {
    return '0' + cleaned.slice(3);
  }
  return cleaned;
}

// Simple in-memory sliding-window rate limiter with periodic cleanup
interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets.entries()) {
    if (bucket.resetAt <= now) {
      rateBuckets.delete(key);
    }
  }
}, 60_000).unref();

export function createRateLimiter(options: { windowMs: number; max: number; prefix: string }) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.prefix}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }
    if (bucket.count >= options.max) {
      res.status(429).json({
        error: 'Too many requests. Please wait a moment before trying again.',
        retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000),
      });
      return;
    }
    bucket.count += 1;
    next();
  };
}

export function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}
