import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  LogOut,
  Mail,
  PlaySquare,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { apiFetch, formatCurrency } from '../lib/api';
import { DEFAULT_ADSTERRA_CONFIG, parseAdsterraSnippet } from '../config/adsterra';
import type {
  AdRecord,
  AdminActivityItem,
  AdminAdSettings,
  AdminSmtpSettings,
  AdminUserRecord,
  AdminUserSummary,
  EarnlyUser,
} from '../types';
import { EarnlyLogo } from './BrandMark';

interface AdminPanelProps {
  adminUser: EarnlyUser;
  onSignedOut: () => void;
}

type AdminSection = 'users' | 'smtp' | 'ads';

export function AdminPanel({ adminUser, onSignedOut }: AdminPanelProps) {
  const [section, setSection] = useState<AdminSection>('users');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Users & Activity state
  const [userFilter, setUserFilter] = useState<'all' | 'online' | 'offline' | 'inactive'>('all');
  const [userSummary, setUserSummary] = useState<AdminUserSummary>({
    totalUsers: 0,
    onlineUsers: 0,
    offlineUsers: 0,
    inactiveUsers: 0,
  });
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [activities, setActivities] = useState<AdminActivityItem[]>([]);
  const [platformMetrics, setPlatformMetrics] = useState({
    totalAdsWatched: 0,
    totalVerifiedEarningsCents: 0,
  });

  // SMTP state
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('');
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [smtpFrom, setSmtpFrom] = useState('');
  const [smtpStatus, setSmtpStatus] = useState<AdminSmtpSettings | null>(null);

  // Ad & Reward settings state
  const [adSettings, setAdSettings] = useState<AdminAdSettings>({
    adsEnabled: true,
    defaultRewardCents: 1,
    defaultDurationSeconds: 10,
    unlimited: true,
    adsterra: DEFAULT_ADSTERRA_CONFIG,
    updatedAt: '',
  });
  const [bannerSnippetPaste, setBannerSnippetPaste] = useState('');
  const [nativeSnippetPaste, setNativeSnippetPaste] = useState('');
  const [socialSnippetPaste, setSocialSnippetPaste] = useState('');
  const [adsList, setAdsList] = useState<AdRecord[]>([]);
  const [newAdTitle, setNewAdTitle] = useState('');
  const [newAdDuration, setNewAdDuration] = useState('10');
  const [newAdRewardCents, setNewAdRewardCents] = useState('1');

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, activityRes, smtpRes, adsRes] = await Promise.all([
        apiFetch<{ summary: AdminUserSummary; users: AdminUserRecord[] }>('/api/admin/users'),
        apiFetch<{
          metrics: { totalAdsWatched: number; totalVerifiedEarningsCents: number };
          activities: AdminActivityItem[];
        }>('/api/admin/activity'),
        apiFetch<AdminSmtpSettings>('/api/admin/smtp-settings'),
        apiFetch<{ settings: AdminAdSettings; ads: AdRecord[] }>('/api/admin/ad-settings'),
      ]);

      setUserSummary(usersRes.summary);
      setUsers(usersRes.users);
      setActivities(activityRes.activities);
      setPlatformMetrics(activityRes.metrics);

      setSmtpStatus(smtpRes);
      setSmtpHost(smtpRes.smtpHost);
      setSmtpPort(smtpRes.smtpPort);
      setSmtpUser(smtpRes.smtpUser);
      setSmtpFrom(smtpRes.smtpFrom);
      setSmtpPass('');

      setAdSettings(adsRes.settings);
      setAdsList(adsRes.ads);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load admin data.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  async function handleSaveSmtp(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        smtpHost,
        smtpPort,
        smtpUser,
        smtpFrom,
      };
      if (smtpPass.trim() !== '') {
        payload.smtpPass = smtpPass;
      }
      const updated = await apiFetch<AdminSmtpSettings>('/api/admin/smtp-settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setSmtpStatus(updated);
      setSmtpPass('');
      setFeedback({ type: 'ok', text: 'SMTP settings saved to database.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save SMTP settings.',
      });
    }
  }

  async function handleSaveAdSettings(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      const updated = await apiFetch<{ settings: AdminAdSettings; ads: AdRecord[] }>(
        '/api/admin/ad-settings',
        {
          method: 'PUT',
          body: JSON.stringify({
            adsEnabled: adSettings.adsEnabled,
            defaultRewardCents: Number(adSettings.defaultRewardCents),
            defaultDurationSeconds: Number(adSettings.defaultDurationSeconds),
            adsterra: adSettings.adsterra,
          }),
        }
      );
      setAdSettings(updated.settings);
      setAdsList(updated.ads);
      setFeedback({ type: 'ok', text: 'Adsterra & reward settings updated.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to update ad settings.',
      });
    }
  }

  async function handleCreateAd(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      const updated = await apiFetch<{ settings: AdminAdSettings; ads: AdRecord[] }>(
        '/api/admin/ad-settings',
        {
          method: 'PUT',
          body: JSON.stringify({
            action: 'create_ad',
            title: newAdTitle,
            durationSeconds: Number(newAdDuration),
            rewardCents: Number(newAdRewardCents),
          }),
        }
      );
      setAdsList(updated.ads);
      setNewAdTitle('');
      setFeedback({ type: 'ok', text: 'New advertisement slot added.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to create advertisement.',
      });
    }
  }

  async function handleToggleAd(adId: string) {
    setFeedback(null);
    try {
      const updated = await apiFetch<{ settings: AdminAdSettings; ads: AdRecord[] }>(
        '/api/admin/ad-settings',
        {
          method: 'PUT',
          body: JSON.stringify({ action: 'toggle_ad', adId }),
        }
      );
      setAdsList(updated.ads);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to toggle advertisement.',
      });
    }
  }

  async function handleSignOut() {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    onSignedOut();
  }

  const filteredUsers =
    userFilter === 'all' ? users : users.filter((u) => u.presenceStatus === userFilter);

  function presenceColor(status: AdminUserRecord['presenceStatus']) {
    if (status === 'online') return 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]';
    if (status === 'inactive') return 'bg-[#FFF1F2] text-[#9F1239] border-[#FECDD3]';
    return 'bg-[#F3F4F6] text-[#4B5563] border-[#E5E7EB]';
  }

  return (
    <div className="min-h-screen bg-[#F8F6F7] text-[#1A181B]">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#EFE3E6]">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <EarnlyLogo size="md" />
            <div className="hidden sm:block border-l border-[#EFE3E6] pl-3">
              <div className="font-display font-bold text-sm text-[#1A181B]">Admin Control Panel</div>
              <div className="text-[11px] text-[#6B6469] truncate">{adminUser.email}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadAdminData}
              disabled={loading}
              className="min-h-[40px] px-3 rounded-xl border border-[#E7DDE0] bg-white text-xs font-semibold text-[#1A181B] inline-flex items-center gap-1.5 hover:bg-[#FDF0F2]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[40px] px-3 rounded-xl bg-[#DC1D2D] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#C21625]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        <div className="max-w-5xl mx-auto px-4 pb-3 flex items-center gap-2 overflow-x-auto">
          {(
            [
              { id: 'users', label: 'Users & Activity', Icon: Users },
              { id: 'smtp', label: 'SMTP Database Settings', Icon: Mail },
              { id: 'ads', label: 'Ad & Reward Settings', Icon: PlaySquare },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#DC1D2D] text-white shadow-xs'
                    : 'bg-[#FDF0F2] text-[#4A4448] hover:text-[#1A181B]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        {feedback && (
          <div
            className={`rounded-2xl px-4 py-3 text-xs font-medium ${
              feedback.type === 'ok'
                ? 'bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534]'
                : 'bg-[#FFF1F2] border border-[#FECDD3] text-[#9F1239]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {section === 'users' && (
          <div className="space-y-6">
            {/* KPI Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: 'Registered Users', val: userSummary.totalUsers },
                { label: 'Online Now', val: userSummary.onlineUsers },
                { label: 'Offline', val: userSummary.offlineUsers },
                { label: 'Inactive (7d+)', val: userSummary.inactiveUsers },
                { label: 'Total Ads Watched', val: platformMetrics.totalAdsWatched },
                {
                  label: 'Verified Earnings',
                  val: formatCurrency(platformMetrics.totalVerifiedEarningsCents),
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="bg-white rounded-[20px] border border-[#EFE4E6] p-4 shadow-xs"
                >
                  <div className="text-[11px] font-medium text-[#6B6469]">{card.label}</div>
                  <div className="mt-1 font-display font-extrabold text-xl text-[#1A181B] tabular-nums">
                    {card.val}
                  </div>
                </div>
              ))}
            </div>

            {/* Registered / Online / Offline / Inactive User Directory */}
            <section className="bg-white rounded-[24px] border border-[#EFE4E6] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display font-bold text-base text-[#1A181B]">
                  User Presence &amp; Ledger
                </h2>
                <div className="flex items-center gap-1.5">
                  {(['all', 'online', 'offline', 'inactive'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setUserFilter(f)}
                      className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold capitalize ${
                        userFilter === f
                          ? 'bg-[#DC1D2D] text-white'
                          : 'bg-[#F8F6F7] text-[#4A4448]'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {filteredUsers.length === 0 ? (
                <div className="text-xs text-[#6B6469] py-4 text-center">
                  No users match this filter.
                </div>
              ) : (
                <div className="divide-y divide-[#F3EAEC]">
                  {filteredUsers.map((u) => (
                    <div
                      key={u.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-display font-bold text-sm text-[#1A181B]">
                            {u.fullName}
                          </span>
                          <span className="text-xs text-[#6B6469] font-mono">{u.publicId}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold uppercase ${presenceColor(u.presenceStatus)}`}
                          >
                            {u.presenceStatus}
                          </span>
                          {u.role === 'admin' && (
                            <span className="text-[10px] font-bold text-[#DC1D2D]">ADMIN</span>
                          )}
                        </div>
                        <div className="text-xs text-[#5E575C] truncate mt-0.5">{u.email}</div>
                        <div className="text-[11px] text-[#736B70] mt-0.5">
                          Registered: {new Date(u.createdAt).toLocaleString()} · Last Active:{' '}
                          {new Date(u.lastActiveAt).toLocaleString()}
                        </div>
                      </div>

                      <div className="flex sm:flex-col items-end justify-between gap-1 shrink-0 text-right tabular-nums">
                        <div className="text-xs font-bold text-[#1A181B]">
                          Ads Watched: {u.adsWatchedCount}
                        </div>
                        <div className="text-xs font-semibold text-[#15803D]">
                          Earned: {formatCurrency(u.totalEarningsCents)} · Bal:{' '}
                          {formatCurrency(u.availableBalanceCents)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Recent Activity Log */}
            <section className="bg-white rounded-[24px] border border-[#EFE4E6] p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#DC1D2D]" />
                <h2 className="font-display font-bold text-base text-[#1A181B]">
                  Recent Platform Activity
                </h2>
              </div>
              <div className="divide-y divide-[#F3EAEC] max-h-[340px] overflow-y-auto">
                {activities.map((a) => (
                  <div key={a.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <span className="font-semibold text-[#1A181B]">
                        {a.full_name || a.email}
                      </span>{' '}
                      <span className="text-[#4A4448]">— {a.description}</span>
                    </div>
                    <span className="text-[11px] text-[#6B6469] shrink-0">
                      {new Date(a.created_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {section === 'smtp' && (
          <section className="bg-white rounded-[24px] border border-[#EFE4E6] p-6 max-w-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-lg text-[#1A181B]">
                  Database SMTP Configuration
                </h2>
                <p className="text-xs text-[#6B6469]">
                  Stored in SQLite (falls back to environment variables only when empty).
                </p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-semibold ${
                  smtpStatus?.configured
                    ? 'bg-[#F0FDF4] text-[#166534]'
                    : 'bg-[#FFFBEB] text-[#92400E]'
                }`}
              >
                {smtpStatus?.configured ? `Configured (${smtpStatus.source})` : 'Not Configured'}
              </span>
            </div>

            <form onSubmit={handleSaveSmtp} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#4A4448] mb-1">
                    SMTP Host
                  </label>
                  <input
                    type="text"
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    placeholder="smtp.gmail.com"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E7DDE0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4A4448] mb-1">
                    SMTP Port
                  </label>
                  <input
                    type="text"
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(e.target.value)}
                    placeholder="587"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E7DDE0] text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4A4448] mb-1">SMTP User</label>
                <input
                  type="text"
                  value={smtpUser}
                  onChange={(e) => setSmtpUser(e.target.value)}
                  placeholder="notifications@yourdomain.com"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E7DDE0] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4A4448] mb-1">
                  SMTP Password{' '}
                  {smtpStatus?.smtpPassConfigured && (
                    <span className="text-[#166534] font-normal">(Saved — leave blank to keep)</span>
                  )}
                </label>
                <input
                  type="password"
                  value={smtpPass}
                  onChange={(e) => setSmtpPass(e.target.value)}
                  placeholder={smtpStatus?.smtpPassConfigured ? '••••••••' : 'Enter SMTP password'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E7DDE0] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4A4448] mb-1">
                  SMTP From Email
                </label>
                <input
                  type="email"
                  value={smtpFrom}
                  onChange={(e) => setSmtpFrom(e.target.value)}
                  placeholder="noreply@yourdomain.com"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E7DDE0] text-sm"
                />
              </div>

              <button
                type="submit"
                className="min-h-[46px] px-6 rounded-xl bg-[#DC1D2D] hover:bg-[#C21625] text-white text-sm font-semibold"
              >
                Save SMTP Settings
              </button>
            </form>
          </section>
        )}

        {section === 'ads' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white rounded-[24px] border border-[#EFE4E6] p-6 space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#DC1D2D]" />
                <h2 className="font-display font-bold text-lg text-[#1A181B]">
                  Global Ad &amp; Reward Settings
                </h2>
              </div>
              <p className="text-xs text-[#6B6469]">
                Unlimited ad watching is active with zero daily caps. Configure global playback and
                default reward rates below.
              </p>

              <form onSubmit={handleSaveAdSettings} className="space-y-4">
                <label className="flex items-center gap-2.5 text-sm font-medium text-[#1A181B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adSettings.adsEnabled}
                    onChange={(e) =>
                      setAdSettings((prev) => ({ ...prev, adsEnabled: e.target.checked }))
                    }
                    className="w-4 h-4 accent-[#DC1D2D]"
                  />
                  <span>Enable Unlimited Ad Watching for Users</span>
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#4A4448] mb-1">
                      Default Reward (Cents)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={adSettings.defaultRewardCents}
                      onChange={(e) =>
                        setAdSettings((prev) => ({
                          ...prev,
                          defaultRewardCents: Number(e.target.value),
                        }))
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#E7DDE0] text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#4A4448] mb-1">
                      Default Duration (Sec)
                    </label>
                    <input
                      type="number"
                      min={3}
                      max={180}
                      value={adSettings.defaultDurationSeconds}
                      onChange={(e) =>
                        setAdSettings((prev) => ({
                          ...prev,
                          defaultDurationSeconds: Number(e.target.value),
                        }))
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#E7DDE0] text-sm font-mono"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-[#F3EAEC] space-y-3">
                  <div>
                    <h3 className="font-display font-bold text-sm text-[#1A181B]">
                      Adsterra Live Script Placements
                    </h3>
                    <p className="text-[11px] text-[#6B6469]">
                      Paste your Adsterra snippet to extract fields automatically, or enter HTTPS script URLs and unit IDs directly.
                    </p>
                  </div>

                  {/* Banner Unit */}
                  <div className="rounded-2xl bg-[#FCFAFB] border border-[#EFE4E6] p-3.5 space-y-2.5">
                    <div className="text-xs font-bold text-[#1A181B]">1. Banner Placement (e.g. 320×50)</div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={bannerSnippetPaste}
                        onChange={(e) => setBannerSnippetPaste(e.target.value)}
                        placeholder="Optional: paste Banner HTML snippet to auto-fill"
                        className="flex-1 min-h-[38px] px-3 rounded-xl border border-[#E7DDE0] bg-white text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const parsed = parseAdsterraSnippet(bannerSnippetPaste, 'banner');
                          setAdSettings((prev) => ({
                            ...prev,
                            adsterra: {
                              ...prev.adsterra,
                              bannerKey: parsed.bannerKey ?? prev.adsterra.bannerKey,
                              bannerInvokeSrc: parsed.scriptSrc ?? prev.adsterra.bannerInvokeSrc,
                              bannerWidth: parsed.bannerWidth ?? prev.adsterra.bannerWidth,
                              bannerHeight: parsed.bannerHeight ?? prev.adsterra.bannerHeight,
                            },
                          }));
                        }}
                        className="min-h-[38px] px-3 rounded-xl bg-[#FDF0F2] border border-[#F8D5DA] text-xs font-semibold text-[#DC1D2D]"
                      >
                        Extract
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={adSettings.adsterra.bannerKey}
                        onChange={(e) =>
                          setAdSettings((prev) => ({
                            ...prev,
                            adsterra: { ...prev.adsterra, bannerKey: e.target.value },
                          }))
                        }
                        placeholder="Banner placement key"
                        className="w-full min-h-[40px] px-3 rounded-xl border border-[#E7DDE0] bg-white text-xs font-mono"
                      />
                      <input
                        type="url"
                        value={adSettings.adsterra.bannerInvokeSrc}
                        onChange={(e) =>
                          setAdSettings((prev) => ({
                            ...prev,
                            adsterra: { ...prev.adsterra, bannerInvokeSrc: e.target.value },
                          }))
                        }
                        placeholder="https://.../invoke.js"
                        className="w-full min-h-[40px] px-3 rounded-xl border border-[#E7DDE0] bg-white text-xs font-mono"
                      />
                    </div>
                  </div>

                  {/* Native Banner Unit */}
                  <div className="rounded-2xl bg-[#FCFAFB] border border-[#EFE4E6] p-3.5 space-y-2.5">
                    <div className="text-xs font-bold text-[#1A181B]">2. Native Banner Placement</div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={nativeSnippetPaste}
                        onChange={(e) => setNativeSnippetPaste(e.target.value)}
                        placeholder="Optional: paste Native Banner HTML snippet to auto-fill"
                        className="flex-1 min-h-[38px] px-3 rounded-xl border border-[#E7DDE0] bg-white text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const parsed = parseAdsterraSnippet(nativeSnippetPaste, 'native');
                          setAdSettings((prev) => ({
                            ...prev,
                            adsterra: {
                              ...prev.adsterra,
                              nativeContainerId: parsed.nativeContainerId ?? prev.adsterra.nativeContainerId,
                              nativeScriptSrc: parsed.scriptSrc ?? prev.adsterra.nativeScriptSrc,
                            },
                          }));
                        }}
                        className="min-h-[38px] px-3 rounded-xl bg-[#FDF0F2] border border-[#F8D5DA] text-xs font-semibold text-[#DC1D2D]"
                      >
                        Extract
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={adSettings.adsterra.nativeContainerId}
                        onChange={(e) =>
                          setAdSettings((prev) => ({
                            ...prev,
                            adsterra: { ...prev.adsterra, nativeContainerId: e.target.value },
                          }))
                        }
                        placeholder="container-xxxxxxxxxxxxxxxx"
                        className="w-full min-h-[40px] px-3 rounded-xl border border-[#E7DDE0] bg-white text-xs font-mono"
                      />
                      <input
                        type="url"
                        value={adSettings.adsterra.nativeScriptSrc}
                        onChange={(e) =>
                          setAdSettings((prev) => ({
                            ...prev,
                            adsterra: { ...prev.adsterra, nativeScriptSrc: e.target.value },
                          }))
                        }
                        placeholder="https://.../invoke.js"
                        className="w-full min-h-[40px] px-3 rounded-xl border border-[#E7DDE0] bg-white text-xs font-mono"
                      />
                    </div>
                  </div>

                  {/* Social Bar Unit */}
                  <div className="rounded-2xl bg-[#FCFAFB] border border-[#EFE4E6] p-3.5 space-y-2.5">
                    <div className="text-xs font-bold text-[#1A181B]">3. Social Bar Placement</div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={socialSnippetPaste}
                        onChange={(e) => setSocialSnippetPaste(e.target.value)}
                        placeholder="Optional: paste Social Bar <script> snippet to auto-fill"
                        className="flex-1 min-h-[38px] px-3 rounded-xl border border-[#E7DDE0] bg-white text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const parsed = parseAdsterraSnippet(socialSnippetPaste, 'social');
                          setAdSettings((prev) => ({
                            ...prev,
                            adsterra: {
                              ...prev.adsterra,
                              socialBarScriptSrc: parsed.scriptSrc ?? prev.adsterra.socialBarScriptSrc,
                            },
                          }));
                        }}
                        className="min-h-[38px] px-3 rounded-xl bg-[#FDF0F2] border border-[#F8D5DA] text-xs font-semibold text-[#DC1D2D]"
                      >
                        Extract
                      </button>
                    </div>
                    <input
                      type="url"
                      value={adSettings.adsterra.socialBarScriptSrc}
                      onChange={(e) =>
                        setAdSettings((prev) => ({
                          ...prev,
                          adsterra: { ...prev.adsterra, socialBarScriptSrc: e.target.value },
                        }))
                      }
                      placeholder="https://... (Social Bar HTTPS script URL)"
                      className="w-full min-h-[40px] px-3 rounded-xl border border-[#E7DDE0] bg-white text-xs font-mono"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[46px] rounded-xl bg-[#DC1D2D] hover:bg-[#C21625] text-white text-sm font-semibold"
                >
                  Save Ad &amp; Adsterra Settings
                </button>
              </form>

              <div className="pt-4 border-t border-[#F3EAEC]">
                <h3 className="font-display font-bold text-sm text-[#1A181B] mb-3">
                  Add Advertisement Slot
                </h3>
                <form onSubmit={handleCreateAd} className="space-y-3">
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={newAdTitle}
                    onChange={(e) => setNewAdTitle(e.target.value)}
                    placeholder="Advertisement title"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E7DDE0] text-sm"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="number"
                      min={3}
                      max={180}
                      required
                      value={newAdDuration}
                      onChange={(e) => setNewAdDuration(e.target.value)}
                      placeholder="Duration (sec)"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E7DDE0] text-sm font-mono"
                    />
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      required
                      value={newAdRewardCents}
                      onChange={(e) => setNewAdRewardCents(e.target.value)}
                      placeholder="Reward (cents)"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E7DDE0] text-sm font-mono"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[44px] rounded-xl bg-[#FDF0F2] border border-[#F8D5DA] text-xs font-bold text-[#DC1D2D] inline-flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Advertisement</span>
                  </button>
                </form>
              </div>
            </section>

            <section className="bg-white rounded-[24px] border border-[#EFE4E6] p-6 space-y-3">
              <h2 className="font-display font-bold text-lg text-[#1A181B]">
                Active &amp; Paused Advertisements ({adsList.length})
              </h2>
              <div className="divide-y divide-[#F3EAEC]">
                {adsList.map((ad) => (
                  <div key={ad.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm text-[#1A181B] truncate">
                        {ad.title}
                      </div>
                      <div className="text-xs text-[#6B6469] tabular-nums">
                        {ad.duration_seconds}s · {formatCurrency(ad.reward_cents)} ·{' '}
                        {ad.provider_name}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleAd(ad.id)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold shrink-0 ${
                        ad.status === 'active'
                          ? 'bg-[#F0FDF4] text-[#166534] border border-[#BBF7D0]'
                          : 'bg-[#FFF1F2] text-[#9F1239] border border-[#FECDD3]'
                      }`}
                    >
                      {ad.status === 'active' ? 'Active' : 'Paused'}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
