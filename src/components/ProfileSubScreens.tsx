import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  Download,
  LogOut,
  MailCheck,
  MessageSquare,
  Shield,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  ActivityItem,
  EarnlyUser,
  MemoryItem,
  NotificationItem,
  PromotionalEvent,
  SessionItem,
} from '../types';

export function AccountDetailsView({
  user,
  initialVerifyToken,
  onBack,
  onUserUpdated,
}: {
  user: EarnlyUser;
  initialVerifyToken?: string;
  onBack: () => void;
  onUserUpdated: () => Promise<void>;
}) {
  const [tokenInput, setTokenInput] = useState(initialVerifyToken || '');
  const [localTokenHint, setLocalTokenHint] = useState<string | null>(initialVerifyToken || null);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    apiFetch<{ activity: ActivityItem[] }>('/api/memory')
      .then((res) => setActivity(res.activity))
      .catch(() => {});
  }, []);

  async function handleRequestVerification() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await apiFetch<{
        smtpConfigured: boolean;
        localVerificationToken?: string;
      }>('/api/auth/resend-verification', { method: 'POST' });
      if (res.localVerificationToken) {
        setLocalTokenHint(res.localVerificationToken);
        setTokenInput(res.localVerificationToken);
        setMsg({
          type: 'ok',
          text: 'SMTP is NOT CONFIGURED. Local verification token generated and prefilled below.',
        });
      } else {
        setMsg({ type: 'ok', text: 'Verification email sent.' });
      }
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to send token.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyEmail(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await apiFetch('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token: tokenInput }),
      });
      await onUserUpdated();
      setLocalTokenHint(null);
      setMsg({ type: 'ok', text: 'Email verified successfully.' });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Verification failed.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="px-4 pt-3 pb-8 space-y-4">
      <header className="flex items-center justify-between min-h-[48px]">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Profile"
          className="min-w-[44px] min-h-[44px] -ml-2 rounded-full flex items-center justify-center text-[#1A181B] hover:bg-[#FDF0F2]"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="font-display font-bold text-[19px] text-[#1A181B]">Account Details</h1>
        <div className="w-10" />
      </header>

      {msg && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs ${
            msg.type === 'ok'
              ? 'bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534]'
              : 'bg-[#FFF1F2] border border-[#FECDD3] text-[#9F1239]'
          }`}
        >
          {msg.text}
        </div>
      )}

      <section className="bg-white rounded-[22px] border border-[#EFE4E6] p-4 space-y-3 text-sm">
        <div className="flex justify-between gap-2">
          <span className="text-[#6B6469]">Full Name</span>
          <span className="font-semibold text-[#1A181B]">{user.fullName}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#6B6469]">Account ID</span>
          <span className="font-mono text-[#1A181B]">{user.publicId}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#6B6469]">Email</span>
          <span className="font-medium text-[#1A181B] truncate">{user.email}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#6B6469]">Eligibility</span>
          <span className="font-medium text-[#1A181B]">
            {user.ageVerified ? '18+ Verified' : user.guardianConsent ? 'Guardian Consent' : 'Unconfirmed'}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#6B6469]">Email Status</span>
          <span className={`font-semibold ${user.emailVerified ? 'text-[#166534]' : 'text-[#DC1D2D]'}`}>
            {user.emailVerified ? 'Verified' : 'Unverified'}
          </span>
        </div>
      </section>

      {!user.emailVerified && (
        <section className="bg-[#FDF0F2] rounded-[22px] border border-[#F8D5DA] p-4 space-y-3">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-[#1A181B]">
            <MailCheck className="w-4 h-4 text-[#DC1D2D]" />
            <span>Verify Your Email Address</span>
          </div>
          {localTokenHint && (
            <div className="rounded-xl bg-white p-2.5 text-[11px] font-mono break-all text-[#4A4448]">
              Local Token (SMTP NOT CONFIGURED): {localTokenHint}
            </div>
          )}
          <form onSubmit={handleVerifyEmail} className="space-y-2.5">
            <input
              type="text"
              required
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Paste verification token"
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#E7DDE0] bg-white text-xs font-mono"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-h-[44px] rounded-xl bg-[#DC1D2D] text-white text-xs font-semibold"
              >
                Verify Email
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleRequestVerification}
                className="min-h-[44px] px-3.5 rounded-xl bg-white border border-[#E7DDE0] text-xs font-semibold text-[#1A181B]"
              >
                New Token
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="font-display font-bold text-[15px] text-[#1A181B]">Recent Account Activity</h2>
        <div className="bg-white rounded-[22px] border border-[#EFE4E6] divide-y divide-[#F3EAEC] overflow-hidden">
          {activity.length === 0 ? (
            <div className="p-4 text-xs text-[#6B6469]">No activity recorded yet.</div>
          ) : (
            activity.slice(0, 12).map((act) => (
              <div key={act.id} className="px-4 py-3">
                <div className="text-xs font-semibold text-[#1A181B]">{act.description}</div>
                <div className="text-[11px] text-[#6B6469]">
                  {act.activity_type} · {new Date(act.created_at).toLocaleString()}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

export function SecuritySettingsView({
  onBack,
  onSignedOut,
}: {
  onBack: () => void;
  onSignedOut: () => void;
}) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiFetch<{ activeSessions: SessionItem[] }>('/api/memory')
      .then((res) => setSessions(res.activeSessions))
      .catch(() => {});
  }, []);

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMsg({ type: 'ok', text: 'Password updated successfully.' });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to change password.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    onSignedOut();
  }

  async function handleLogoutAll() {
    await apiFetch('/api/auth/logout-all', { method: 'POST' }).catch(() => {});
    onSignedOut();
  }

  return (
    <div className="px-4 pt-3 pb-8 space-y-4">
      <header className="flex items-center justify-between min-h-[48px]">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Profile"
          className="min-w-[44px] min-h-[44px] -ml-2 rounded-full flex items-center justify-center text-[#1A181B] hover:bg-[#FDF0F2]"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="font-display font-bold text-[19px] text-[#1A181B]">Security Settings</h1>
        <div className="w-10" />
      </header>

      {msg && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs ${
            msg.type === 'ok'
              ? 'bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534]'
              : 'bg-[#FFF1F2] border border-[#FECDD3] text-[#9F1239]'
          }`}
        >
          {msg.text}
        </div>
      )}

      <form
        onSubmit={handleChangePassword}
        className="bg-white rounded-[22px] border border-[#EFE4E6] p-4 space-y-3"
      >
        <div className="flex items-center gap-2 font-display font-bold text-sm text-[#1A181B]">
          <Shield className="w-4 h-4 text-[#DC1D2D]" />
          <span>Change Password</span>
        </div>
        <input
          type="password"
          required
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          placeholder="Current password"
          className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E7DDE0] text-sm"
        />
        <input
          type="password"
          required
          minLength={8}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="New password (min 8 chars, letters + numbers)"
          className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E7DDE0] text-sm"
        />
        <input
          type="password"
          required
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Confirm new password"
          className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E7DDE0] text-sm"
        />
        <button
          type="submit"
          disabled={busy}
          className="w-full min-h-[46px] rounded-xl bg-[#DC1D2D] text-white text-sm font-semibold"
        >
          Update Password
        </button>
      </form>

      <section className="bg-white rounded-[22px] border border-[#EFE4E6] p-4 space-y-3">
        <div className="font-display font-bold text-sm text-[#1A181B]">
          Active Sessions ({sessions.length})
        </div>
        <div className="space-y-2">
          {sessions.map((s) => (
            <div key={s.id} className="text-xs border-b border-[#F3EAEC] pb-2 last:border-0">
              <div className="font-medium text-[#1A181B] truncate">
                {s.user_agent || 'Web / Mobile Session'}
              </div>
              <div className="text-[11px] text-[#6B6469]">
                Started {new Date(s.created_at).toLocaleString()}
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleLogout}
            className="min-h-[44px] rounded-xl border border-[#E7DDE0] text-xs font-semibold text-[#1A181B] flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-4 h-4 text-[#DC1D2D]" />
            <span>Sign Out</span>
          </button>
          <button
            type="button"
            onClick={handleLogoutAll}
            className="min-h-[44px] rounded-xl bg-[#FDF0F2] text-xs font-semibold text-[#DC1D2D]"
          >
            Sign Out All Devices
          </button>
        </div>
      </section>
    </div>
  );
}

export function PrivacyMemoryView({
  onBack,
  onSignedOut,
}: {
  onBack: () => void;
  onSignedOut: () => void;
}) {
  const [memoryItems, setMemoryItems] = useState<MemoryItem[]>([]);
  const [question, setQuestion] = useState('');
  const [supportAnswer, setSupportAnswer] = useState<string | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeleteBox, setShowDeleteBox] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function loadMemory() {
    const res = await apiFetch<{ memoryItems: MemoryItem[] }>('/api/memory');
    setMemoryItems(res.memoryItems);
  }

  useEffect(() => {
    loadMemory().catch(() => {});
  }, []);

  async function handleExport() {
    const data = await apiFetch<Record<string, unknown>>('/api/memory/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `earnly-account-export-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMsg('Account data archive exported.');
  }

  async function handleSupportAsk(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setSupportAnswer(null);
    try {
      const res = await apiFetch<{ answer: string; model: string }>('/api/support/ask', {
        method: 'POST',
        body: JSON.stringify({ question }),
      });
      setSupportAnswer(res.answer);
      setQuestion('');
      await loadMemory();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Support service unavailable.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAccount(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await apiFetch('/api/account', {
        method: 'DELETE',
        body: JSON.stringify({ password: deletePassword }),
      });
      onSignedOut();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to delete account.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="px-4 pt-3 pb-8 space-y-4">
      <header className="flex items-center justify-between min-h-[48px]">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Profile"
          className="min-w-[44px] min-h-[44px] -ml-2 rounded-full flex items-center justify-center text-[#1A181B] hover:bg-[#FDF0F2]"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="font-display font-bold text-[19px] text-[#1A181B]">Privacy &amp; Memory</h1>
        <div className="w-10" />
      </header>

      {msg && (
        <div className="rounded-2xl bg-[#FFF1F2] border border-[#FECDD3] px-4 py-3 text-xs text-[#9F1239]">
          {msg}
        </div>
      )}

      {/* Support Assistant (stored in Permanent User Memory) */}
      <section className="bg-white rounded-[22px] border border-[#EFE4E6] p-4 space-y-3">
        <div className="flex items-center gap-2 font-display font-bold text-sm text-[#1A181B]">
          <MessageSquare className="w-4 h-4 text-[#DC1D2D]" />
          <span>Support &amp; Help</span>
        </div>
        <p className="text-[11px] text-[#6B6469]">
          Ask about account verification, withdrawal thresholds, or ad rewards. Conversations are
          saved to your personal support history.
        </p>
        <form onSubmit={handleSupportAsk} className="space-y-2.5">
          <textarea
            rows={2}
            required
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a question..."
            className="w-full p-3 rounded-xl border border-[#E7DDE0] text-xs focus:outline-none focus:border-[#DC1D2D]"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] rounded-xl bg-[#DC1D2D] text-white text-xs font-semibold disabled:opacity-60"
          >
            {busy ? 'Thinking...' : 'Ask Support'}
          </button>
        </form>
        {supportAnswer && (
          <div className="rounded-xl bg-[#FDF0F2] border border-[#F8D5DA] p-3 text-xs text-[#1A181B] whitespace-pre-wrap">
            {supportAnswer}
          </div>
        )}
      </section>

      {/* Data Export & Privacy Controls */}
      <section className="bg-white rounded-[22px] border border-[#EFE4E6] p-4 space-y-3">
        <div className="font-display font-bold text-sm text-[#1A181B]">
          Permanent User Memory ({memoryItems.length} records)
        </div>
        <p className="text-[11px] text-[#6B6469]">
          EARNLY stores only essential account, activity, financial, and support records. It never
          records audio, screens, or unrelated device activity.
        </p>

        <button
          type="button"
          onClick={handleExport}
          className="w-full min-h-[46px] rounded-xl bg-[#FDF0F2] border border-[#F8D5DA] text-xs font-semibold text-[#1A181B] flex items-center justify-center gap-2"
        >
          <Download className="w-4 h-4 text-[#DC1D2D]" />
          <span>Export My Data (JSON)</span>
        </button>

        <button
          type="button"
          onClick={() => setShowDeleteBox((s) => !s)}
          className="w-full min-h-[44px] rounded-xl border border-[#FECDD3] text-xs font-semibold text-[#9F1239] flex items-center justify-center gap-2"
        >
          <Trash2 className="w-4 h-4" />
          <span>Delete My Account</span>
        </button>

        {showDeleteBox && (
          <form onSubmit={handleDeleteAccount} className="space-y-2 pt-2 border-t border-[#F3EAEC]">
            <input
              type="password"
              required
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder="Enter password to confirm permanent deletion"
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#FECDD3] text-xs"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-xl bg-[#9F1239] text-white text-xs font-semibold"
            >
              Confirm Permanent Account Deletion
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

export function NotificationsView({
  onBack,
  onMarkedRead,
}: {
  onBack: () => void;
  onMarkedRead: () => void;
}) {
  const [items, setItems] = useState<NotificationItem[]>([]);

  useEffect(() => {
    apiFetch<{ notifications: NotificationItem[] }>('/api/notifications')
      .then((res) => setItems(res.notifications))
      .catch(() => {});
  }, []);

  async function handleMarkAll() {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    setItems((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    onMarkedRead();
  }

  return (
    <div className="px-4 pt-3 pb-8 space-y-4">
      <header className="flex items-center justify-between min-h-[48px]">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="min-w-[44px] min-h-[44px] -ml-2 rounded-full flex items-center justify-center text-[#1A181B]"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="font-display font-bold text-[19px] text-[#1A181B]">Notifications</h1>
        <button
          type="button"
          onClick={handleMarkAll}
          className="text-xs font-semibold text-[#DC1D2D] min-h-[44px] px-2"
        >
          Mark Read
        </button>
      </header>

      <div className="space-y-2.5">
        {items.length === 0 ? (
          <div className="bg-white rounded-[20px] border border-[#EFE4E6] p-6 text-center text-xs text-[#6B6469]">
            No notifications yet.
          </div>
        ) : (
          items.map((n) => (
            <div
              key={n.id}
              className={`rounded-[20px] border p-4 ${
                n.is_read === 0
                  ? 'bg-[#FDF0F2] border-[#F8D5DA]'
                  : 'bg-white border-[#EFE4E6]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="font-display font-bold text-sm text-[#1A181B]">{n.title}</div>
                {n.is_read === 1 && <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />}
              </div>
              <p className="mt-1 text-xs text-[#4A4448]">{n.body}</p>
              <div className="mt-1.5 text-[10px] text-[#6B6469]">
                {new Date(n.created_at).toLocaleString()}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function EventsView({
  events,
  onBack,
}: {
  events: PromotionalEvent[];
  onBack: () => void;
}) {
  return (
    <div className="px-4 pt-3 pb-8 space-y-4">
      <header className="flex items-center justify-between min-h-[48px]">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="min-w-[44px] min-h-[44px] -ml-2 rounded-full flex items-center justify-center text-[#1A181B]"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="font-display font-bold text-[19px] text-[#1A181B]">Events &amp; Offers</h1>
        <div className="w-10" />
      </header>

      <div className="space-y-3">
        {events.map((ev) => (
          <div
            key={ev.id}
            className="bg-white rounded-[22px] border border-[#EFE4E6] p-4 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#DC1D2D]">{ev.event_type}</span>
              <span className="text-[11px] font-medium text-[#6B6469]">
                {ev.budget_verified === 1 ? 'Active' : 'Phase 2 Pending Budget'}
              </span>
            </div>
            <div className="font-display font-bold text-base text-[#1A181B]">{ev.title}</div>
            <p className="text-xs text-[#5E575C]">{ev.description}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
