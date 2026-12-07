import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { db, writeAuditLog } from './db.ts';

function getGeminiClient(): { client: GoogleGenAI | null; configured: boolean; reason?: string } {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return {
      client: null,
      configured: false,
      reason: 'GEMINI_API_KEY is NOT CONFIGURED in server environment secrets.',
    };
  }
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return { client, configured: true };
}

export function getOrchestratorStatus() {
  const { configured, reason } = getGeminiClient();
  const teamSummaries = db.prepare(`
    SELECT team_number, team_name,
           COUNT(*) AS total_roles,
           SUM(CASE WHEN runtime_status = 'active' THEN 1 ELSE 0 END) AS active_roles,
           SUM(CASE WHEN runtime_status = 'registered_idle' THEN 1 ELSE 0 END) AS idle_roles
    FROM agent_registry
    GROUP BY team_number, team_name
    ORDER BY team_number ASC
  `).all() as Array<{
    team_number: number;
    team_name: string;
    total_roles: number;
    active_roles: number;
    idle_roles: number;
  }>;

  const recentLogs = db.prepare(`
    SELECT id, supervisor, summary, model_used, status, created_at
    FROM agent_execution_logs
    ORDER BY created_at DESC
    LIMIT 20
  `).all();

  const openErrors = (db.prepare('SELECT COUNT(*) as cnt FROM system_errors WHERE resolved = 0').get() as { cnt: number }).cnt;
  const queuedTasks = (db.prepare("SELECT COUNT(*) as cnt FROM agent_tasks WHERE status IN ('queued', 'running')").get() as { cnt: number }).cnt;

  return {
    ceoSupervisor: {
      configured,
      status: configured ? 'READY' : 'NOT_CONFIGURED',
      model: 'gemini-4-hydrogen',
      thinkingLevel: 'HIGH',
      paidCarbonModelStatus: 'NOT_CONFIGURED (Paid API key declined)',
      reason: reason ?? null,
      guardrails: [
        'Cannot independently modify user balances',
        'Cannot approve or execute financial transfers',
        'Cannot modify security permissions or database rules',
        'Cannot deploy untested code',
      ],
    },
    totalRegisteredRoles: 100,
    teamCount: teamSummaries.length,
    teams: teamSummaries,
    openSystemErrors: openErrors,
    queuedTasks,
    recentLogs,
  };
}

export function queueAgentTask(params: {
  agentCode: string;
  taskType: string;
  payload?: Record<string, unknown>;
  requestedBy: string;
}) {
  const agent = db.prepare('SELECT id, agent_code, team_name, role_name FROM agent_registry WHERE agent_code = ?').get(params.agentCode) as
    | { id: string; agent_code: string; team_name: string; role_name: string }
    | undefined;

  if (!agent) {
    throw new Error(`Unknown agent code: ${params.agentCode}`);
  }

  const now = new Date().toISOString();
  const taskId = crypto.randomUUID();

  db.transaction(() => {
    db.prepare(`
      INSERT INTO agent_tasks (id, agent_id, task_type, payload_json, status, requested_by, created_at)
      VALUES (?, ?, ?, ?, 'queued', ?, ?)
    `).run(taskId, agent.id, params.taskType, params.payload ? JSON.stringify(params.payload) : null, params.requestedBy, now);

    db.prepare('UPDATE agent_registry SET last_run_at = ? WHERE id = ?').run(now, agent.id);

    db.prepare(`
      INSERT INTO agent_execution_logs (id, task_id, agent_id, supervisor, summary, model_used, status, created_at)
      VALUES (?, ?, ?, 'TEAM_AGENT', ?, NULL, 'queued', ?)
    `).run(
      crypto.randomUUID(),
      taskId,
      agent.id,
      `Queued ${params.taskType} for ${agent.agent_code} (${agent.role_name} - ${agent.team_name})`,
      now
    );
  })();

  return { taskId, agentCode: agent.agent_code, status: 'queued', createdAt: now };
}

export async function runCeoAiHealthReview(actorUserId: string) {
  const { client, configured, reason } = getGeminiClient();
  const now = new Date().toISOString();

  // Gather real database metrics for CEO AI evaluation
  const userCount = (db.prepare('SELECT COUNT(*) as cnt FROM users WHERE deleted_at IS NULL').get() as { cnt: number }).cnt;
  const verifiedUserCount = (db.prepare('SELECT COUNT(*) as cnt FROM users WHERE email_verified = 1 AND deleted_at IS NULL').get() as { cnt: number }).cnt;
  const pendingWithdrawals = (db.prepare("SELECT COUNT(*) as cnt FROM withdrawal_requests WHERE status = 'Pending'").get() as { cnt: number }).cnt;
  const openErrors = db.prepare('SELECT id, severity, source, message, created_at FROM system_errors WHERE resolved = 0 ORDER BY created_at DESC LIMIT 10').all();
  const adConfigCount = (db.prepare('SELECT COUNT(*) as cnt FROM advertisement_records WHERE provider_verified = 1').get() as { cnt: number }).cnt;
  const campaigns = db.prepare('SELECT id, event_type, title, status, budget_cents, budget_verified FROM promotional_events').all();

  if (!configured || !client) {
    db.prepare(`
      INSERT INTO agent_execution_logs (id, task_id, agent_id, supervisor, summary, model_used, status, created_at)
      VALUES (?, NULL, NULL, 'CEO_AI', ?, 'gemini-4-hydrogen', 'not_configured', ?)
    `).run(crypto.randomUUID(), reason ?? 'GEMINI_API_KEY not configured', now);

    return {
      configured: false,
      status: 'NOT_CONFIGURED',
      error: reason ?? 'GEMINI_API_KEY is not configured.',
    };
  }

  const telemetrySnapshot = {
    users: { total: userCount, emailVerified: verifiedUserCount },
    withdrawals: { pending: pendingWithdrawals, livePayoutProvider: 'NOT_CONFIGURED (Phase 1)' },
    advertising: { verifiedAds: adConfigCount, adProviderStatus: 'DISABLED_PHASE_1' },
    openSystemErrors: openErrors,
    promotionalCampaigns: campaigns,
  };

  try {
    const response = await client.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze this live EARNLY system snapshot and produce an executive operational report covering: (1) System Health & Error Assessment across the 10 agent teams, (2) Security & Financial Guardrail Verification, (3) Weekly Performance & Campaign Sustainability Recommendations (remembering that ads and payouts are Phase 1 disabled and must never be simulated). Snapshot:\n${JSON.stringify(telemetrySnapshot, null, 2)}`,
      config: {
        systemInstruction:
          'You are the central CEO AI Supervisor for EARNLY coordinating 10 operational teams (100 specialized agent roles). You strictly adhere to read-only advisory rules: you NEVER claim to alter user balances, approve payouts, modify security permissions, or deploy untested code. Keep your briefing concise, factual, and grounded strictly in the provided snapshot.',
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.HIGH,
        },
      },
    });

    const reportText = (response.text ?? '').trim();

    db.prepare(`
      INSERT INTO agent_execution_logs (id, task_id, agent_id, supervisor, summary, model_used, status, created_at)
      VALUES (?, NULL, NULL, 'CEO_AI', ?, 'gemini-4-hydrogen (ThinkingLevel.HIGH)', 'completed', ?)
    `).run(crypto.randomUUID(), reportText.slice(0, 2000), now);

    writeAuditLog({
      actorUserId,
      actorType: 'ceo_ai',
      action: 'CEO_AI_HEALTH_REVIEW',
      targetEntity: 'system',
      details: { model: 'gemini-4-hydrogen', thinkingLevel: 'HIGH' },
    });

    return {
      configured: true,
      status: 'COMPLETED',
      model: 'gemini-4-hydrogen',
      thinkingLevel: 'HIGH',
      report: reportText,
      snapshot: telemetrySnapshot,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown Gemini API error';
    db.prepare(`
      INSERT INTO agent_execution_logs (id, task_id, agent_id, supervisor, summary, model_used, status, created_at)
      VALUES (?, NULL, NULL, 'CEO_AI', ?, 'gemini-4-hydrogen', 'failed', ?)
    `).run(crypto.randomUUID(), `CEO AI call failed: ${message}`, now);

    return {
      configured: true,
      status: 'ERROR',
      error: message,
    };
  }
}

export async function handleSupportQuery(params: { userId: string; question: string }) {
  const { client, configured, reason } = getGeminiClient();
  if (!configured || !client) {
    return {
      configured: false,
      error: reason ?? 'Support AI is NOT CONFIGURED (GEMINI_API_KEY missing).',
    };
  }

  const profile = db.prepare('SELECT full_name FROM user_profiles WHERE user_id = ?').get(params.userId) as
    | { full_name: string }
    | undefined;

  const response = await client.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `User (${profile?.full_name ?? 'Member'}) asks: ${params.question}`,
    config: {
      systemInstruction:
        'You are EARNLY Support Assistant. Answer accurately about EARNLY status: Watch & Earn ads are active with unlimited watching (no daily ad cap); rewards are credited upon verified ad watch completion; Easypaisa and JazzCash withdrawal requests (minimum $1.00) can be submitted as Pending requests and balances come strictly from verified records. Never fabricate earnings or promise instant payouts. Keep answers clear, polite, and concise.',
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.HIGH,
      },
    },
  });

  const answer = (response.text ?? '').trim();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO user_memory (id, user_id, category, memory_key, memory_value, created_at, updated_at)
    VALUES (?, ?, 'support_conversation', ?, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    params.userId,
    `support_${Date.now()}`,
    JSON.stringify({ question: params.question, answer, model: 'gemini-4-hydrogen' }),
    now,
    now
  );

  return {
    configured: true,
    answer,
    model: 'gemini-4-hydrogen',
    thinkingLevel: 'HIGH',
  };
}
