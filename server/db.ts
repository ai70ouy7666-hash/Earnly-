import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import {
  generatePublicUserId,
  hashPassword,
  isValidPasswordHash,
  normalizeEmail,
} from './security.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'earnly.db');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export const AGENT_TEAMS: Array<{
  teamNumber: number;
  teamName: string;
  roles: Array<{ roleName: string; responsibility: string }>;
}> = [
  {
    teamNumber: 1,
    teamName: 'Error Detection',
    roles: [
      { roleName: 'HTTP 5xx Anomaly Watcher', responsibility: 'Detects unhandled server exceptions and 5xx response spikes.' },
      { roleName: 'Client Render Crash Collector', responsibility: 'Captures React boundary errors and runtime UI crashes.' },
      { roleName: 'API Timeout Sentinel', responsibility: 'Flags slow or timed-out upstream and database operations.' },
      { roleName: 'Auth Failure Pattern Monitor', responsibility: 'Monitors repeated login failures and token validation errors.' },
      { roleName: 'SQLite Constraint Auditor', responsibility: 'Detects foreign key, check, and unique constraint violations.' },
      { roleName: 'Payload Schema Validator', responsibility: 'Catches malformed JSON payloads and missing required fields.' },
      { roleName: 'Asset Integrity Checker', responsibility: 'Verifies uploaded avatar files and static asset availability.' },
      { roleName: 'Session Expiry Guard', responsibility: 'Detects stale session states and token mismatch incidents.' },
      { roleName: 'Webhook Signature Watcher', responsibility: 'Monitors future Phase 2/3 ad and payout webhook integrity.' },
      { roleName: 'Deadlock & Contention Probe', responsibility: 'Tracks SQLite busy lock events during concurrent writes.' },
    ],
  },
  {
    teamNumber: 2,
    teamName: 'Error Analysis',
    roles: [
      { roleName: 'Stack Trace Classifier', responsibility: 'Groups recurring errors by stack signature and module.' },
      { roleName: 'Root Cause Correlator', responsibility: 'Correlates failures with recent deployments or traffic shifts.' },
      { roleName: 'Blast Radius Estimator', responsibility: 'Calculates affected user count and impacted endpoints.' },
      { roleName: 'Financial Impact Assessor', responsibility: 'Determines whether an error touches balance or withdrawal flows.' },
      { roleName: 'Regression Timeline Analyst', responsibility: 'Identifies when an error pattern first appeared in logs.' },
      { roleName: 'Dependency Fault Isolator', responsibility: 'Distinguishes third-party API errors from local server defects.' },
      { roleName: 'Concurrency Race Analyzer', responsibility: 'Inspects duplicate request collisions and timing windows.' },
      { roleName: 'Input Edge-Case Profiler', responsibility: 'Extracts sanitized input shapes that trigger validation failures.' },
      { roleName: 'Severity Prioritizer', responsibility: 'Assigns low/medium/high/critical severity labels for triage.' },
      { roleName: 'CEO Briefing Synthesizer', responsibility: 'Packages analyzed error clusters into structured CEO AI briefs.' },
    ],
  },
  {
    teamNumber: 3,
    teamName: 'Error Resolution',
    roles: [
      { roleName: 'Retry Policy Advisor', responsibility: 'Recommends safe exponential backoff for transient errors.' },
      { roleName: 'Idempotency Recovery Planner', responsibility: 'Proposes safe replay or rollback steps for stalled requests.' },
      { roleName: 'Schema Migration Drafter', responsibility: 'Prepares non-destructive database fix proposals for review.' },
      { roleName: 'Validation Rule Hardener', responsibility: 'Suggests stricter input bounds for recurring bad payloads.' },
      { roleName: 'Graceful Degradation Strategist', responsibility: 'Ensures unconfigured external services fail closed cleanly.' },
      { roleName: 'Session Cleanup Coordinator', responsibility: 'Purges expired tokens and orphaned session rows.' },
      { roleName: 'Alert Escalation Router', responsibility: 'Routes critical findings to authorized human operators.' },
      { roleName: 'Fix Verification Planner', responsibility: 'Defines post-fix test assertions before any release.' },
      { roleName: 'Incident Postmortem Writer', responsibility: 'Drafts factual incident summaries stored in audit logs.' },
      { roleName: 'Rollback Readiness Auditor', responsibility: 'Verifies safe recovery paths without data loss.' },
    ],
  },
  {
    teamNumber: 4,
    teamName: 'UI/UX Monitoring',
    roles: [
      { roleName: 'Mobile Viewport Inspector', responsibility: 'Tracks layout responsiveness across Android screen widths.' },
      { roleName: 'Touch Target Ergonomics Auditor', responsibility: 'Checks interactive control sizes for thumb accessibility.' },
      { roleName: 'Navigation Consistency Guard', responsibility: 'Verifies exactly 3 primary tabs (Home, Watching, Profile).' },
      { roleName: 'Empty State Clarity Reviewer', responsibility: 'Ensures unconfigured Phase 1 states are clearly communicated.' },
      { roleName: 'Form Friction Analyst', responsibility: 'Tracks validation clarity on Signup, Login, and Withdraw forms.' },
      { roleName: 'Contrast & Legibility Checker', responsibility: 'Evaluates text contrast across light pink and white cards.' },
      { roleName: 'Feedback Latency Monitor', responsibility: 'Tracks loading state visibility during async API requests.' },
      { roleName: 'History Path Compliance Guard', responsibility: 'Ensures Earnings History stays strictly inside Profile -> Withdraw.' },
      { roleName: 'Avatar Fallback Verifier', responsibility: 'Confirms smooth rendering when users skip photo upload.' },
      { roleName: 'Accessibility Label Auditor', responsibility: 'Checks semantic headings, labels, and keyboard navigation.' },
    ],
  },
  {
    teamNumber: 5,
    teamName: 'Database Monitoring',
    roles: [
      { roleName: 'WAL Checkpoint Monitor', responsibility: 'Monitors SQLite WAL growth and checkpoint health.' },
      { roleName: 'Query Latency Profiler', responsibility: 'Tracks query execution times on user and transaction tables.' },
      { roleName: 'Index Coverage Auditor', responsibility: 'Verifies indexes on user_id, created_at, and token hashes.' },
      { roleName: 'Foreign Key Integrity Guard', responsibility: 'Runs periodic relational integrity checks across all 16+ tables.' },
      { roleName: 'Storage Growth Forecaster', responsibility: 'Monitors database file size and retention thresholds.' },
      { roleName: 'Backup Readiness Verifier', responsibility: 'Validates consistent snapshot capability for earnly.db.' },
      { roleName: 'Orphan Record Detector', responsibility: 'Finds unreferenced sessions or stale verification tokens.' },
      { roleName: 'Transaction Atomicity Guard', responsibility: 'Audits financial writes to verify BEGIN IMMEDIATE usage.' },
      { roleName: 'User Memory Pruning Advisor', responsibility: 'Monitors user_memory growth without deleting active history.' },
      { roleName: 'Schema Drift Checker', responsibility: 'Ensures runtime tables match the documented database schema.' },
    ],
  },
  {
    teamNumber: 6,
    teamName: 'Security Monitoring',
    roles: [
      { roleName: 'Brute-Force Rate Limiter', responsibility: 'Monitors IP and email rate-limit triggers on auth routes.' },
      { roleName: 'Cross-User Isolation Auditor', responsibility: 'Verifies strict ownership filtering on every user query.' },
      { roleName: 'Session Hijack Detector', responsibility: 'Flags sudden user-agent or token anomalies.' },
      { roleName: 'Password Hash Policy Guard', responsibility: 'Verifies scrypt hashing and password strength enforcement.' },
      { roleName: 'Secret Boundary Inspector', responsibility: 'Confirms API keys remain strictly server-side.' },
      { roleName: 'Upload MIME & Size Sentinel', responsibility: 'Blocks oversized or invalid avatar file uploads.' },
      { roleName: 'Audit Log Completeness Checker', responsibility: 'Verifies sensitive actions write immutable audit records.' },
      { roleName: 'CSRF & Origin Guard', responsibility: 'Checks request origin and authorization headers on mutations.' },
      { roleName: 'Privilege Escalation Watchdog', responsibility: 'Detects unauthorized attempts to access admin/AI endpoints.' },
      { roleName: 'Privacy & Export Compliance Agent', responsibility: 'Audits user data export and account deletion workflows.' },
    ],
  },
  {
    teamNumber: 7,
    teamName: 'Earnings Verification',
    roles: [
      { roleName: 'Ledger Balance Reconciler', responsibility: 'Reconciles earnings minus withdrawals against available balance.' },
      { roleName: 'Provider Proof Validator', responsibility: 'Ensures ad rewards require verified_by_provider = 1.' },
      { roleName: 'Duplicate Withdrawal Blocker', responsibility: 'Prevents concurrent or duplicate pending withdrawal requests.' },
      { roleName: 'Minimum Threshold Enforcer', responsibility: 'Validates $1.00 minimum withdrawal rule on every request.' },
      { roleName: 'Mobile Account Format Auditor', responsibility: 'Validates Easypaisa and JazzCash account number formats.' },
      { roleName: 'Daily Limit Compliance Guard', responsibility: 'Enforces daily ad watching caps before reward credit.' },
      { roleName: 'Negative Balance Preventer', responsibility: 'Blocks any mutation that would yield a negative balance.' },
      { roleName: 'Event Budget Verifier', responsibility: 'Ensures promotional payouts never exceed verified campaign budget.' },
      { roleName: 'Payout State Machine Guard', responsibility: 'Prevents Pending withdrawals from jumping to Completed unverified.' },
      { roleName: 'Financial Anomaly Flagger', responsibility: 'Flags unusual earning velocity or repeated failed withdrawals.' },
    ],
  },
  {
    teamNumber: 8,
    teamName: 'Advertisement Monitoring',
    roles: [
      { roleName: 'Phase 1 Ad Kill-Switch Guard', responsibility: 'Ensures unconfigured ad feeds stay disabled in Phase 1.' },
      { roleName: 'Provider Credential Verifier', responsibility: 'Checks whether authorized ad SDK keys are configured.' },
      { roleName: 'Rewarded Policy Compliance Agent', responsibility: 'Verifies provider policies allow rewarded cash incentives.' },
      { roleName: 'View Duration Integrity Checker', responsibility: 'Validates minimum watch duration before completion events.' },
      { roleName: 'Fake Inventory Blocker', responsibility: 'Prevents unverified or placeholder ads from entering production.' },
      { roleName: 'Country Eligibility Checker', responsibility: 'Tracks regional provider availability (e.g., Pakistan payouts).' },
      { roleName: 'Daily Quota Tracker', responsibility: 'Computes real ads watched today and lifetime counts without caps.' },
      { roleName: 'Callback Replay Preventer', responsibility: 'Ensures provider reward callbacks cannot be replayed twice.' },
      { roleName: 'Fill-Rate Health Monitor', responsibility: 'Measures real ad fill rates once Phase 3 providers connect.' },
      { roleName: 'Creative Safety Screener', responsibility: 'Flags blocked or policy-violating ad categories.' },
    ],
  },
  {
    teamNumber: 9,
    teamName: 'Performance Optimization',
    roles: [
      { roleName: 'API Endpoint Latency Tracker', responsibility: 'Monitors p95 latency across /api/* routes.' },
      { roleName: 'Bundle Size Auditor', responsibility: 'Keeps frontend assets lean for mobile Android networks.' },
      { roleName: 'Memory Footprint Watcher', responsibility: 'Monitors Node.js heap usage and connection pooling.' },
      { roleName: 'Query Plan Efficiency Advisor', responsibility: 'Identifies full-table scans needing composite indexes.' },
      { roleName: 'Avatar Payload Optimizer', responsibility: 'Ensures avatars stay lightweight for mobile rendering.' },
      { roleName: 'Cache Header Strategist', responsibility: 'Tunes static asset caching without caching private API data.' },
      { roleName: 'AI Token Budget Optimizer', responsibility: 'Keeps CEO AI prompts concise while preserving high reasoning.' },
      { roleName: 'Rate Limit Overhead Monitor', responsibility: 'Cleans expired in-memory rate-limit buckets periodically.' },
      { roleName: 'Cold Start Profiler', responsibility: 'Tracks server startup and database initialization timing.' },
      { roleName: 'Pagination & Limit Enforcer', responsibility: 'Ensures history and log endpoints always apply row limits.' },
    ],
  },
  {
    teamNumber: 10,
    teamName: 'Quality Assurance',
    roles: [
      { roleName: 'Auth Flow Regression Tester', responsibility: 'Validates signup, login, verification, and password reset.' },
      { roleName: 'Withdrawal Validation Tester', responsibility: 'Verifies rejection of invalid amounts and duplicate requests.' },
      { roleName: 'Cross-Tenant Security Tester', responsibility: 'Confirms users cannot read or mutate other users’ records.' },
      { roleName: 'Phase Boundary Compliance Guard', responsibility: 'Verifies Phase 1 keeps real ads and live payouts disabled.' },
      { roleName: 'No-Mock Integrity Auditor', responsibility: 'Audits responses to guarantee zero fabricated financial values.' },
      { roleName: 'Memory Persistence Verifier', responsibility: 'Checks activity and memory persistence across login sessions.' },
      { roleName: '3-Tab Navigation Verifier', responsibility: 'Confirms no extra main tabs or hidden AI tabs exist in UI.' },
      { roleName: 'Mobile Layout Smoke Tester', responsibility: 'Verifies 360px–430px Android viewport ergonomics.' },
      { roleName: 'Audit Trail Completeness Tester', responsibility: 'Confirms critical actions emit valid audit_logs entries.' },
      { roleName: 'Release Readiness Sign-Off Agent', responsibility: 'Compiles QA readiness checklist for CEO AI weekly report.' },
    ],
  },
];

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      public_id TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      email_verified INTEGER NOT NULL DEFAULT 0,
      verification_token_hash TEXT,
      verification_expires_at TEXT,
      reset_token_hash TEXT,
      reset_expires_at TEXT,
      age_verified INTEGER NOT NULL DEFAULT 0,
      guardian_consent INTEGER NOT NULL DEFAULT 0,
      guardian_email TEXT,
      deleted_at TEXT,
      last_active_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      user_agent TEXT,
      ip_address TEXT,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      avatar_url TEXT,
      avatar_type TEXT NOT NULL DEFAULT 'none' CHECK (avatar_type IN ('none', 'uploaded', 'ai_svg')),
      ai_avatar_seed TEXT,
      tier_label TEXT NOT NULL DEFAULT 'Standard',
      daily_ad_limit INTEGER NOT NULL DEFAULT 30,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_activity (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      activity_type TEXT NOT NULL,
      description TEXT NOT NULL,
      metadata_json TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_memory (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL CHECK (category IN ('preference', 'support_conversation', 'milestone', 'privacy_setting')),
      memory_key TEXT NOT NULL,
      memory_value TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS advertisement_records (
      id TEXT PRIMARY KEY,
      provider_name TEXT NOT NULL,
      provider_ad_id TEXT,
      title TEXT NOT NULL,
      duration_seconds INTEGER NOT NULL,
      reward_cents INTEGER NOT NULL CHECK (reward_cents >= 0),
      provider_verified INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'disabled_phase_1',
      thumbnail_url TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ad_views (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      ad_id TEXT NOT NULL REFERENCES advertisement_records(id),
      verification_status TEXT NOT NULL,
      reward_cents INTEGER NOT NULL DEFAULT 0,
      viewed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS earnings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source_type TEXT NOT NULL CHECK (source_type IN ('ad_reward', 'event_bonus', 'promotional_reward')),
      reference_id TEXT,
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      verified_by_provider INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'verified' CHECK (status IN ('pending', 'verified', 'reversed')),
      earned_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      tx_type TEXT NOT NULL CHECK (tx_type IN ('ad_reward', 'event_bonus', 'promotional_reward', 'withdrawal')),
      title TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Verified', 'Pending', 'Processing', 'Completed', 'Failed')),
      reference_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS withdrawal_requests (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      idempotency_key TEXT UNIQUE NOT NULL,
      provider TEXT NOT NULL CHECK (provider IN ('Easypaisa', 'JazzCash')),
      amount_cents INTEGER NOT NULL CHECK (amount_cents >= 100),
      account_holder_name TEXT NOT NULL,
      mobile_account_number TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Processing', 'Completed', 'Failed')),
      provider_reference TEXT,
      failure_reason TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_methods (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider TEXT NOT NULL CHECK (provider IN ('Easypaisa', 'JazzCash')),
      account_holder_name TEXT NOT NULL,
      mobile_account_number TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      category TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS promotional_events (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL CHECK (event_type IN ('Weekly Event', 'Daily Challenge', 'Special Promotion', 'Limited-Time Offer', 'Extra Reward Campaign')),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      budget_cents INTEGER NOT NULL DEFAULT 0,
      budget_verified INTEGER NOT NULL DEFAULT 0,
      approved_by TEXT,
      status TEXT NOT NULL DEFAULT 'proposed_phase_2' CHECK (status IN ('proposed_phase_2', 'approved', 'paused', 'completed')),
      starts_at TEXT,
      ends_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agent_registry (
      id TEXT PRIMARY KEY,
      agent_code TEXT UNIQUE NOT NULL,
      team_number INTEGER NOT NULL,
      team_name TEXT NOT NULL,
      role_name TEXT NOT NULL,
      responsibility TEXT NOT NULL,
      runtime_status TEXT NOT NULL DEFAULT 'registered_idle',
      last_run_at TEXT
    );

    CREATE TABLE IF NOT EXISTS agent_tasks (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL REFERENCES agent_registry(id),
      task_type TEXT NOT NULL,
      payload_json TEXT,
      status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
      requested_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS agent_execution_logs (
      id TEXT PRIMARY KEY,
      task_id TEXT REFERENCES agent_tasks(id),
      agent_id TEXT REFERENCES agent_registry(id),
      supervisor TEXT NOT NULL,
      summary TEXT NOT NULL,
      model_used TEXT,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_errors (
      id TEXT PRIMARY KEY,
      severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
      source TEXT NOT NULL,
      message TEXT NOT NULL,
      stack_summary TEXT,
      resolved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT,
      actor_type TEXT NOT NULL,
      action TEXT NOT NULL,
      target_entity TEXT NOT NULL,
      target_id TEXT,
      details_json TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS smtp_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      smtp_host TEXT NOT NULL DEFAULT '',
      smtp_port TEXT NOT NULL DEFAULT '',
      smtp_user TEXT NOT NULL DEFAULT '',
      smtp_pass TEXT NOT NULL DEFAULT '',
      smtp_from TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_config (
      config_key TEXT PRIMARY KEY,
      config_value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ad_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      ads_enabled INTEGER NOT NULL DEFAULT 1,
      default_reward_cents INTEGER NOT NULL DEFAULT 1 CHECK (default_reward_cents >= 1),
      default_duration_seconds INTEGER NOT NULL DEFAULT 10 CHECK (default_duration_seconds >= 3),
      adsterra_banner_key TEXT NOT NULL DEFAULT '',
      adsterra_banner_src TEXT NOT NULL DEFAULT '',
      adsterra_banner_width INTEGER NOT NULL DEFAULT 320,
      adsterra_banner_height INTEGER NOT NULL DEFAULT 50,
      adsterra_native_container_id TEXT NOT NULL DEFAULT '',
      adsterra_native_src TEXT NOT NULL DEFAULT '',
      adsterra_social_src TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ad_watch_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      ad_id TEXT NOT NULL REFERENCES advertisement_records(id) ON DELETE CASCADE,
      required_duration_seconds INTEGER NOT NULL,
      reward_cents INTEGER NOT NULL,
      started_at TEXT NOT NULL,
      completed_at TEXT,
      completed INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_activity_user_created ON user_activity(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_memory_user_cat ON user_memory(user_id, category);
    CREATE INDEX IF NOT EXISTS idx_earnings_user_earned ON earnings(user_id, earned_at DESC);
    CREATE INDEX IF NOT EXISTS idx_tx_user_created ON transactions(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_withdraw_user_status ON withdrawal_requests(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_notif_user_read ON notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_audit_actor_created ON audit_logs(actor_user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ad_watch_user ON ad_watch_sessions(user_id, completed);
  `);

  // Safe migration for existing databases missing users.last_active_at
  const userColumns = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userColumns.some((c) => c.name === 'last_active_at')) {
    db.exec('ALTER TABLE users ADD COLUMN last_active_at TEXT');
    db.exec('UPDATE users SET last_active_at = created_at WHERE last_active_at IS NULL');
  }

  // Safe migration for existing databases missing Adsterra columns on ad_settings
  const adCols = db.prepare('PRAGMA table_info(ad_settings)').all() as Array<{ name: string }>;
  const adMigrations: Array<[string, string]> = [
    ['adsterra_banner_key', "ALTER TABLE ad_settings ADD COLUMN adsterra_banner_key TEXT NOT NULL DEFAULT ''"],
    ['adsterra_banner_src', "ALTER TABLE ad_settings ADD COLUMN adsterra_banner_src TEXT NOT NULL DEFAULT ''"],
    ['adsterra_banner_width', 'ALTER TABLE ad_settings ADD COLUMN adsterra_banner_width INTEGER NOT NULL DEFAULT 320'],
    ['adsterra_banner_height', 'ALTER TABLE ad_settings ADD COLUMN adsterra_banner_height INTEGER NOT NULL DEFAULT 50'],
    ['adsterra_native_container_id', "ALTER TABLE ad_settings ADD COLUMN adsterra_native_container_id TEXT NOT NULL DEFAULT ''"],
    ['adsterra_native_src', "ALTER TABLE ad_settings ADD COLUMN adsterra_native_src TEXT NOT NULL DEFAULT ''"],
    ['adsterra_social_src', "ALTER TABLE ad_settings ADD COLUMN adsterra_social_src TEXT NOT NULL DEFAULT ''"],
  ];
  for (const [col, sql] of adMigrations) {
    if (!adCols.some((c) => c.name === col)) {
      db.exec(sql);
    }
  }

  // Ensure single-row smtp_settings exists without blocking on missing env vars
  const existingSmtp = db.prepare('SELECT id FROM smtp_settings WHERE id = 1').get();
  if (!existingSmtp) {
    db.prepare(`
      INSERT INTO smtp_settings (id, smtp_host, smtp_port, smtp_user, smtp_pass, smtp_from, updated_at)
      VALUES (1, '', '', '', '', '', ?)
    `).run(new Date().toISOString());
  }

  // Ensure single-row ad_settings exists with unlimited ad watching enabled by default
  const existingAdSettings = db.prepare('SELECT id FROM ad_settings WHERE id = 1').get();
  if (!existingAdSettings) {
    db.prepare(`
      INSERT INTO ad_settings (id, ads_enabled, default_reward_cents, default_duration_seconds, updated_at)
      VALUES (1, 1, 1, 10, ?)
    `).run(new Date().toISOString());
  }

  // Seed default ADMIN_SECRET hash ("EarnlyAdmin#2026") if not already configured in env or DB
  const defaultAdminSecret = process.env.ADMIN_SECRET?.trim() || 'EarnlyAdmin#2026';
  const existingAdminSecret = db
    .prepare("SELECT config_value FROM system_config WHERE config_key = 'admin_secret_hash'")
    .get();
  if (!existingAdminSecret) {
    const initialHash = crypto.createHash('sha256').update(defaultAdminSecret).digest('hex');
    db.prepare(`
      INSERT INTO system_config (config_key, config_value, updated_at)
      VALUES ('admin_secret_hash', ?, ?)
    `).run(initialHash, new Date().toISOString());
  }

  // Normalize any legacy mixed-case or whitespace-padded emails safely
  const nonNormalizedUsers = db
    .prepare("SELECT id, email FROM users WHERE email != LOWER(TRIM(email))")
    .all() as Array<{ id: string; email: string }>;
  for (const row of nonNormalizedUsers) {
    const normalized = normalizeEmail(row.email);
    if (!normalized) continue;
    const collision = db
      .prepare('SELECT id FROM users WHERE LOWER(TRIM(email)) = ? AND id != ?')
      .get(normalized, row.id);
    if (!collision) {
      db.prepare('UPDATE users SET email = ? WHERE id = ?').run(normalized, row.id);
    }
  }

  // Ensure admin account ("profucalaoffcial@gmail.com") exists with role 'admin' and valid scrypt password hash
  const adminEmail = getAdminEmail();
  const existingAdmin = db
    .prepare('SELECT id, email, password_hash, role, deleted_at FROM users WHERE LOWER(TRIM(email)) = ?')
    .get(adminEmail) as
    | { id: string; email: string; password_hash: string | null; role: string; deleted_at: string | null }
    | undefined;

  const startupNow = new Date().toISOString();
  if (!existingAdmin) {
    const adminId = crypto.randomUUID();
    let adminPublicId = generatePublicUserId();
    while (db.prepare('SELECT id FROM users WHERE public_id = ?').get(adminPublicId)) {
      adminPublicId = generatePublicUserId();
    }
    const adminPasswordHash = hashPassword(defaultAdminSecret);

    db.transaction(() => {
      db.prepare(`
        INSERT INTO users (
          id, public_id, email, password_hash, role, email_verified,
          age_verified, guardian_consent, last_active_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'admin', 1, 1, 0, ?, ?, ?)
      `).run(adminId, adminPublicId, adminEmail, adminPasswordHash, startupNow, startupNow, startupNow);

      db.prepare(`
        INSERT INTO user_profiles (user_id, full_name, avatar_url, avatar_type, tier_label, daily_ad_limit, updated_at)
        VALUES (?, 'EARNLY Admin', NULL, 'none', 'Verified', 0, ?)
      `).run(adminId, startupNow);
    })();
  } else {
    const repairedHash = isValidPasswordHash(existingAdmin.password_hash)
      ? existingAdmin.password_hash!
      : hashPassword(defaultAdminSecret);

    db.prepare(`
      UPDATE users
      SET email = ?, password_hash = ?, role = 'admin', email_verified = 1, deleted_at = NULL, updated_at = ?
      WHERE id = ?
    `).run(adminEmail, repairedHash, startupNow, existingAdmin.id);

    const hasProfile = db.prepare('SELECT user_id FROM user_profiles WHERE user_id = ?').get(existingAdmin.id);
    if (!hasProfile) {
      db.prepare(`
        INSERT INTO user_profiles (user_id, full_name, avatar_url, avatar_type, tier_label, daily_ad_limit, updated_at)
        VALUES (?, 'EARNLY Admin', NULL, 'none', 'Verified', 0, ?)
      `).run(existingAdmin.id, startupNow);
    }
  }

  // Seed self-contained active advertisements if none exist so ad watching works out of the box
  const existingAdsCount = (db.prepare('SELECT COUNT(*) as cnt FROM advertisement_records').get() as { cnt: number }).cnt;
  if (existingAdsCount === 0) {
    const now = new Date().toISOString();
    const insertAd = db.prepare(`
      INSERT INTO advertisement_records (id, provider_name, provider_ad_id, title, duration_seconds, reward_cents, provider_verified, status, thumbnail_url, created_at)
      VALUES (?, 'Earnly Ad Engine', ?, ?, ?, ?, 1, 'active', NULL, ?)
    `);
    insertAd.run(crypto.randomUUID(), 'ad-spot-1', 'Earnly Daily Spotlight', 10, 1, now);
    insertAd.run(crypto.randomUUID(), 'ad-spot-2', 'Featured Brand Showcase', 15, 2, now);
    insertAd.run(crypto.randomUUID(), 'ad-spot-3', 'Partner Product Preview', 12, 1, now);
  }

  // Seed the 100 specialized logical agent roles if registry is empty
  const existingCount = (db.prepare('SELECT COUNT(*) as cnt FROM agent_registry').get() as { cnt: number }).cnt;
  if (existingCount === 0) {
    const insertAgent = db.prepare(`
      INSERT INTO agent_registry (id, agent_code, team_number, team_name, role_name, responsibility, runtime_status)
      VALUES (?, ?, ?, ?, ?, ?, 'registered_idle')
    `);
    const seedAgents = db.transaction(() => {
      for (const team of AGENT_TEAMS) {
        team.roles.forEach((role, idx) => {
          const code = `T${String(team.teamNumber).padStart(2, '0')}-A${String(idx + 1).padStart(2, '0')}`;
          insertAgent.run(
            crypto.randomUUID(),
            code,
            team.teamNumber,
            team.teamName,
            role.roleName,
            role.responsibility
          );
        });
      }
    });
    seedAgents();
  }

  // Seed Phase 2 proposed promotional campaign templates (with verified_budget = 0, disabled until Phase 2 approval)
  const existingEvents = (db.prepare('SELECT COUNT(*) as cnt FROM promotional_events').get() as { cnt: number }).cnt;
  if (existingEvents === 0) {
    const now = new Date().toISOString();
    const insertEvent = db.prepare(`
      INSERT INTO promotional_events (id, event_type, title, description, budget_cents, budget_verified, approved_by, status, created_at)
      VALUES (?, ?, ?, ?, 0, 0, NULL, 'proposed_phase_2', ?)
    `);
    insertEvent.run(
      crypto.randomUUID(),
      'Weekly Event',
      'Weekly Milestone Event (Phase 2)',
      'Requires verified campaign budget and authorized ad provider integration before activation.',
      now
    );
    insertEvent.run(
      crypto.randomUUID(),
      'Daily Challenge',
      'Daily Consistency Challenge (Phase 2)',
      'Unlocks once verified rewarded advertisements are connected in Phase 3.',
      now
    );
    insertEvent.run(
      crypto.randomUUID(),
      'Special Promotion',
      'Verified Launch Bonus (Phase 2)',
      'Pending budget verification and compliance sign-off.',
      now
    );
  }
}

export function getUserFinancialSummary(userId: string) {
  const totalRow = db.prepare(`
    SELECT COALESCE(SUM(amount_cents), 0) AS total_cents
    FROM earnings
    WHERE user_id = ? AND status = 'verified' AND verified_by_provider = 1
  `).get(userId) as { total_cents: number };

  const todayRow = db.prepare(`
    SELECT COALESCE(SUM(amount_cents), 0) AS today_cents
    FROM earnings
    WHERE user_id = ? AND status = 'verified' AND verified_by_provider = 1
      AND date(earned_at) = date('now')
  `).get(userId) as { today_cents: number };

  const weekRow = db.prepare(`
    SELECT COALESCE(SUM(amount_cents), 0) AS week_cents
    FROM earnings
    WHERE user_id = ? AND status = 'verified' AND verified_by_provider = 1
      AND earned_at >= datetime('now', '-7 days')
  `).get(userId) as { week_cents: number };

  const withdrawnRow = db.prepare(`
    SELECT COALESCE(SUM(amount_cents), 0) AS locked_cents
    FROM withdrawal_requests
    WHERE user_id = ? AND status IN ('Pending', 'Processing', 'Completed')
  `).get(userId) as { locked_cents: number };

  const availableBalanceCents = Math.max(0, totalRow.total_cents - withdrawnRow.locked_cents);
  const weeklyGrowthPercent =
    totalRow.total_cents > 0 ? Math.round((weekRow.week_cents / totalRow.total_cents) * 100) : 0;

  return {
    totalEarningsCents: totalRow.total_cents,
    todayEarningsCents: todayRow.today_cents,
    weeklyEarningsCents: weekRow.week_cents,
    lockedOrWithdrawnCents: withdrawnRow.locked_cents,
    availableBalanceCents,
    weeklyGrowthPercent,
    minimumWithdrawalCents: 100,
  };
}

export function writeAuditLog(params: {
  actorUserId?: string | null;
  actorType: 'user' | 'system' | 'ceo_ai';
  action: string;
  targetEntity: string;
  targetId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}) {
  db.prepare(`
    INSERT INTO audit_logs (id, actor_user_id, actor_type, action, target_entity, target_id, details_json, ip_address, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    params.actorUserId ?? null,
    params.actorType,
    params.action,
    params.targetEntity,
    params.targetId ?? null,
    params.details ? JSON.stringify(params.details) : null,
    params.ipAddress ?? null,
    new Date().toISOString()
  );
}

export function writeUserActivity(params: {
  userId: string;
  activityType: string;
  description: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}) {
  db.prepare(`
    INSERT INTO user_activity (id, user_id, activity_type, description, metadata_json, ip_address, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    params.userId,
    params.activityType,
    params.description,
    params.metadata ? JSON.stringify(params.metadata) : null,
    params.ipAddress ?? null,
    new Date().toISOString()
  );
}

export interface EffectiveSmtpSettings {
  smtpHost: string;
  smtpPort: string;
  smtpUser: string;
  smtpPass: string;
  smtpFrom: string;
  configured: boolean;
  source: 'database' | 'env' | 'not_configured';
  updatedAt: string;
}

export function getEffectiveSmtpSettings(): EffectiveSmtpSettings {
  const row = db
    .prepare(
      'SELECT smtp_host, smtp_port, smtp_user, smtp_pass, smtp_from, updated_at FROM smtp_settings WHERE id = 1'
    )
    .get() as
    | {
        smtp_host: string;
        smtp_port: string;
        smtp_user: string;
        smtp_pass: string;
        smtp_from: string;
        updated_at: string;
      }
    | undefined;

  const dbHost = row?.smtp_host?.trim() ?? '';
  const dbPort = row?.smtp_port?.trim() ?? '';
  const dbUser = row?.smtp_user?.trim() ?? '';
  const dbPass = row?.smtp_pass ?? '';
  const dbFrom = row?.smtp_from?.trim() ?? '';

  const envHost = process.env.SMTP_HOST?.trim() ?? '';
  const envPort = process.env.SMTP_PORT?.trim() ?? '';
  const envUser = process.env.SMTP_USER?.trim() ?? '';
  const envPass = process.env.SMTP_PASS ?? '';
  const envFrom = process.env.SMTP_FROM?.trim() ?? '';

  const smtpHost = dbHost || envHost;
  const smtpPort = dbPort || envPort;
  const smtpUser = dbUser || envUser;
  const smtpPass = dbPass || envPass;
  const smtpFrom = dbFrom || envFrom;

  const hasDbValues = Boolean(dbHost || dbPort || dbUser || dbPass || dbFrom);
  const configured = Boolean(smtpHost && smtpUser && smtpPass);

  let source: 'database' | 'env' | 'not_configured' = 'not_configured';
  if (hasDbValues && configured) {
    source = 'database';
  } else if (configured) {
    source = 'env';
  } else if (hasDbValues) {
    source = 'database';
  }

  return {
    smtpHost,
    smtpPort,
    smtpUser,
    smtpPass,
    smtpFrom,
    configured,
    source,
    updatedAt: row?.updated_at ?? '',
  };
}

export function saveSmtpSettings(input: {
  smtpHost?: string;
  smtpPort?: string;
  smtpUser?: string;
  smtpPass?: string;
  smtpFrom?: string;
  clearPass?: boolean;
}): EffectiveSmtpSettings {
  const current = db
    .prepare('SELECT smtp_host, smtp_port, smtp_user, smtp_pass, smtp_from FROM smtp_settings WHERE id = 1')
    .get() as
    | {
        smtp_host: string;
        smtp_port: string;
        smtp_user: string;
        smtp_pass: string;
        smtp_from: string;
      }
    | undefined;

  const nextHost = input.smtpHost !== undefined ? input.smtpHost : (current?.smtp_host ?? '');
  const nextPort = input.smtpPort !== undefined ? input.smtpPort : (current?.smtp_port ?? '');
  const nextUser = input.smtpUser !== undefined ? input.smtpUser : (current?.smtp_user ?? '');
  const nextPass = input.clearPass
    ? ''
    : input.smtpPass !== undefined
      ? input.smtpPass
      : (current?.smtp_pass ?? '');
  const nextFrom = input.smtpFrom !== undefined ? input.smtpFrom : (current?.smtp_from ?? '');
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO smtp_settings (id, smtp_host, smtp_port, smtp_user, smtp_pass, smtp_from, updated_at)
    VALUES (1, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      smtp_host = excluded.smtp_host,
      smtp_port = excluded.smtp_port,
      smtp_user = excluded.smtp_user,
      smtp_pass = excluded.smtp_pass,
      smtp_from = excluded.smtp_from,
      updated_at = excluded.updated_at
  `).run(nextHost, nextPort, nextUser, nextPass, nextFrom, now);

  return getEffectiveSmtpSettings();
}

export function verifyAdminSecret(providedSecret: string): { configured: boolean; valid: boolean } {
  const envSecret = process.env.ADMIN_SECRET?.trim();
  const providedDigest = crypto.createHash('sha256').update(providedSecret).digest();

  if (envSecret) {
    const expectedDigest = crypto.createHash('sha256').update(envSecret).digest();
    return {
      configured: true,
      valid: providedSecret.length > 0 && crypto.timingSafeEqual(providedDigest, expectedDigest),
    };
  }

  const hashRow = db
    .prepare("SELECT config_value FROM system_config WHERE config_key = 'admin_secret_hash'")
    .get() as { config_value: string } | undefined;

  if (hashRow?.config_value) {
    try {
      const expectedDigest = Buffer.from(hashRow.config_value.trim(), 'hex');
      if (expectedDigest.length === providedDigest.length) {
        return {
          configured: true,
          valid: providedSecret.length > 0 && crypto.timingSafeEqual(providedDigest, expectedDigest),
        };
      }
    } catch {
      return { configured: false, valid: false };
    }
  }

  const plainRow = db
    .prepare("SELECT config_value FROM system_config WHERE config_key = 'admin_secret'")
    .get() as { config_value: string } | undefined;

  if (plainRow?.config_value?.trim()) {
    const expectedDigest = crypto.createHash('sha256').update(plainRow.config_value.trim()).digest();
    return {
      configured: true,
      valid: providedSecret.length > 0 && crypto.timingSafeEqual(providedDigest, expectedDigest),
    };
  }

  return { configured: false, valid: false };
}

export function getAdminEmail(): string {
  return normalizeEmail(process.env.ADMIN_EMAIL) || 'profucalaoffcial@gmail.com';
}

export function isAdminEmail(email: string): boolean {
  return normalizeEmail(email) === getAdminEmail();
}

export function touchUserLastActive(userId: string) {
  const now = new Date().toISOString();
  db.prepare('UPDATE users SET last_active_at = ? WHERE id = ?').run(now, userId);
  return now;
}

export function computePresenceStatus(
  lastActiveAt: string | null,
  hasActiveSession: boolean
): 'online' | 'offline' | 'inactive' {
  if (!lastActiveAt) return 'inactive';
  const lastMs = new Date(lastActiveAt).getTime();
  if (!Number.isFinite(lastMs)) return 'inactive';
  const diffMs = Date.now() - lastMs;
  if (hasActiveSession && diffMs <= 2 * 60 * 1000) {
    return 'online';
  }
  if (diffMs > 7 * 24 * 60 * 60 * 1000) {
    return 'inactive';
  }
  return 'offline';
}

export interface AdsterraConfigRecord {
  bannerKey: string;
  bannerInvokeSrc: string;
  bannerWidth: number;
  bannerHeight: number;
  nativeContainerId: string;
  nativeScriptSrc: string;
  socialBarScriptSrc: string;
}

export interface AdSettingsRecord {
  adsEnabled: boolean;
  defaultRewardCents: number;
  defaultDurationSeconds: number;
  unlimited: boolean;
  adsterra: AdsterraConfigRecord;
  updatedAt: string;
}

export function getAdSettings(): AdSettingsRecord {
  const row = db
    .prepare(
      `SELECT ads_enabled, default_reward_cents, default_duration_seconds,
              adsterra_banner_key, adsterra_banner_src, adsterra_banner_width, adsterra_banner_height,
              adsterra_native_container_id, adsterra_native_src, adsterra_social_src, updated_at
       FROM ad_settings WHERE id = 1`
    )
    .get() as
    | {
        ads_enabled: number;
        default_reward_cents: number;
        default_duration_seconds: number;
        adsterra_banner_key: string;
        adsterra_banner_src: string;
        adsterra_banner_width: number;
        adsterra_banner_height: number;
        adsterra_native_container_id: string;
        adsterra_native_src: string;
        adsterra_social_src: string;
        updated_at: string;
      }
    | undefined;

  return {
    adsEnabled: (row?.ads_enabled ?? 1) === 1,
    defaultRewardCents: row?.default_reward_cents ?? 1,
    defaultDurationSeconds: row?.default_duration_seconds ?? 10,
    unlimited: true,
    adsterra: {
      bannerKey: row?.adsterra_banner_key ?? '',
      bannerInvokeSrc: row?.adsterra_banner_src ?? '',
      bannerWidth: row?.adsterra_banner_width ?? 320,
      bannerHeight: row?.adsterra_banner_height ?? 50,
      nativeContainerId: row?.adsterra_native_container_id ?? '',
      nativeScriptSrc: row?.adsterra_native_src ?? '',
      socialBarScriptSrc: row?.adsterra_social_src ?? '',
    },
    updatedAt: row?.updated_at ?? new Date().toISOString(),
  };
}

export function saveAdSettings(input: {
  adsEnabled?: boolean;
  defaultRewardCents?: number;
  defaultDurationSeconds?: number;
  adsterra?: Partial<AdsterraConfigRecord>;
}): AdSettingsRecord {
  const current = getAdSettings();
  const nextEnabled = input.adsEnabled !== undefined ? (input.adsEnabled ? 1 : 0) : current.adsEnabled ? 1 : 0;
  const nextReward =
    input.defaultRewardCents !== undefined ? input.defaultRewardCents : current.defaultRewardCents;
  const nextDuration =
    input.defaultDurationSeconds !== undefined
      ? input.defaultDurationSeconds
      : current.defaultDurationSeconds;

  const nextAdsterra: AdsterraConfigRecord = {
    bannerKey: input.adsterra?.bannerKey !== undefined ? input.adsterra.bannerKey : current.adsterra.bannerKey,
    bannerInvokeSrc:
      input.adsterra?.bannerInvokeSrc !== undefined
        ? input.adsterra.bannerInvokeSrc
        : current.adsterra.bannerInvokeSrc,
    bannerWidth:
      input.adsterra?.bannerWidth !== undefined ? input.adsterra.bannerWidth : current.adsterra.bannerWidth,
    bannerHeight:
      input.adsterra?.bannerHeight !== undefined ? input.adsterra.bannerHeight : current.adsterra.bannerHeight,
    nativeContainerId:
      input.adsterra?.nativeContainerId !== undefined
        ? input.adsterra.nativeContainerId
        : current.adsterra.nativeContainerId,
    nativeScriptSrc:
      input.adsterra?.nativeScriptSrc !== undefined
        ? input.adsterra.nativeScriptSrc
        : current.adsterra.nativeScriptSrc,
    socialBarScriptSrc:
      input.adsterra?.socialBarScriptSrc !== undefined
        ? input.adsterra.socialBarScriptSrc
        : current.adsterra.socialBarScriptSrc,
  };
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO ad_settings (
      id, ads_enabled, default_reward_cents, default_duration_seconds,
      adsterra_banner_key, adsterra_banner_src, adsterra_banner_width, adsterra_banner_height,
      adsterra_native_container_id, adsterra_native_src, adsterra_social_src, updated_at
    )
    VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      ads_enabled = excluded.ads_enabled,
      default_reward_cents = excluded.default_reward_cents,
      default_duration_seconds = excluded.default_duration_seconds,
      adsterra_banner_key = excluded.adsterra_banner_key,
      adsterra_banner_src = excluded.adsterra_banner_src,
      adsterra_banner_width = excluded.adsterra_banner_width,
      adsterra_banner_height = excluded.adsterra_banner_height,
      adsterra_native_container_id = excluded.adsterra_native_container_id,
      adsterra_native_src = excluded.adsterra_native_src,
      adsterra_social_src = excluded.adsterra_social_src,
      updated_at = excluded.updated_at
  `).run(
    nextEnabled,
    nextReward,
    nextDuration,
    nextAdsterra.bannerKey,
    nextAdsterra.bannerInvokeSrc,
    nextAdsterra.bannerWidth,
    nextAdsterra.bannerHeight,
    nextAdsterra.nativeContainerId,
    nextAdsterra.nativeScriptSrc,
    nextAdsterra.socialBarScriptSrc,
    now
  );

  return getAdSettings();
}


