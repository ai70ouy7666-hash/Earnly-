import { Component, useCallback, useEffect, useState, type ReactNode } from 'react';
import { Home, PlaySquare, ShieldCheck, User as UserIcon } from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { AuthScreen } from './components/AuthScreen';
import { EarningsHistoryScreen } from './components/EarningsHistoryScreen';
import { HomeScreen } from './components/HomeScreen';
import { ProfileScreen } from './components/ProfileScreen';
import {
  AccountDetailsView,
  EventsView,
  NotificationsView,
  PrivacyMemoryView,
  SecuritySettingsView,
} from './components/ProfileSubScreens';
import { WatchingScreen } from './components/WatchingScreen';
import { WithdrawScreen } from './components/WithdrawScreen';
import { apiFetch, formatCurrency, setMemoryAuthToken } from './lib/api';
import { DEFAULT_ADSTERRA_CONFIG } from './config/adsterra';
import type {
  AdRecord,
  AdsterraPlacementsConfig,
  MainTab,
  MePayload,
  PromotionalEvent,
  SubView,
} from './types';

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; message: string }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8F6F7] flex items-center justify-center p-6">
          <div className="max-w-sm w-full bg-white rounded-[24px] border border-[#F8D5DA] p-6 text-center space-y-3">
            <h2 className="font-display font-bold text-lg text-[#1A181B]">Something went wrong</h2>
            <p className="text-xs text-[#6B6469]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[44px] rounded-xl bg-[#DC1D2D] text-white text-sm font-semibold"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function EarnlyApp() {
  const [booting, setBooting] = useState(true);
  const [me, setMe] = useState<MePayload | null>(null);
  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [subView, setSubView] = useState<SubView>(null);
  const [withdrawEntryTab, setWithdrawEntryTab] = useState<MainTab>('home');

  const [events, setEvents] = useState<PromotionalEvent[]>([]);
  const [availableAdsCount, setAvailableAdsCount] = useState(0);
  const [adsState, setAdsState] = useState<{
    watchedToday: number;
    completedCount: number;
    unlimited: boolean;
    adsEnabled: boolean;
    rewardVerificationStatus: string;
    adsterra?: AdsterraPlacementsConfig;
    ads: AdRecord[];
  }>({
    watchedToday: 0,
    completedCount: 0,
    unlimited: true,
    adsEnabled: true,
    rewardVerificationStatus: 'Verified Ad Engine Ready',
    adsterra: DEFAULT_ADSTERRA_CONFIG,
    ads: [],
  });

  const [pendingLocalVerifyToken, setPendingLocalVerifyToken] = useState<string | undefined>(undefined);

  const loadAllUserData = useCallback(async () => {
    const meData = await apiFetch<MePayload>('/api/me');
    setMe(meData);

    // Admin users route directly to the Admin Panel without loading regular consumer feeds
    if (meData.user.role === 'admin') {
      return;
    }

    const [dashData, adsData] = await Promise.all([
      apiFetch<{ availableAdsCount: number; events: PromotionalEvent[] }>('/api/dashboard'),
      apiFetch<{
        watchedToday: number;
        completedCount: number;
        unlimited: boolean;
        adsEnabled: boolean;
        rewardVerificationStatus: string;
        adsterra?: AdsterraPlacementsConfig;
        ads: AdRecord[];
      }>('/api/ads/available'),
    ]);

    setAvailableAdsCount(dashData.availableAdsCount);
    setEvents(dashData.events);
    setAdsState(adsData);
  }, []);

  const refreshAdsOnly = useCallback(async () => {
    const adsData = await apiFetch<{
      watchedToday: number;
      completedCount: number;
      unlimited: boolean;
      adsEnabled: boolean;
      rewardVerificationStatus: string;
      adsterra?: AdsterraPlacementsConfig;
      ads: AdRecord[];
    }>('/api/ads/available');
    setAdsState(adsData);
  }, []);

  useEffect(() => {
    loadAllUserData()
      .catch(() => {
        setMe(null);
      })
      .finally(() => {
        setBooting(false);
      });
  }, [loadAllUserData]);

  // Keep user presence online via 30s heartbeat & visibility focus
  useEffect(() => {
    if (!me) return;
    const sendHeartbeat = () => {
      apiFetch('/api/activity/heartbeat', { method: 'POST' }).catch(() => {});
    };
    const interval = window.setInterval(sendHeartbeat, 30_000);
    const onFocus = () => sendHeartbeat();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [me?.user.id]);

  function handleSignedOut() {
    setMemoryAuthToken(null);
    setMe(null);
    setActiveTab('home');
    setSubView(null);
    setPendingLocalVerifyToken(undefined);
  }

  function handleSelectTab(tab: MainTab) {
    setActiveTab(tab);
    setSubView(null);
  }

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F8F6F7] flex items-center justify-center">
        <div className="text-sm font-medium text-[#6B6469]">Loading EARNLY...</div>
      </div>
    );
  }

  if (!me) {
    return (
      <AuthScreen
        onAuthenticated={(verificationNotice) => {
          if (verificationNotice?.token) {
            setPendingLocalVerifyToken(verificationNotice.token);
          }
          setBooting(true);
          loadAllUserData()
            .catch(() => {
              setMe(null);
            })
            .finally(() => setBooting(false));
        }}
      />
    );
  }

  // Automatic Role Routing: ProFucalaoffcial@gmail.com opens Admin Panel automatically
  if (me.user.role === 'admin') {
    return <AdminPanel adminUser={me.user} onSignedOut={handleSignedOut} />;
  }

  function renderMainContent() {
    if (!me) return null;

    if (subView === 'withdraw') {
      return (
        <WithdrawScreen
          availableBalanceCents={me.financial.availableBalanceCents}
          minimumWithdrawalCents={me.financial.minimumWithdrawalCents}
          showEarningsHistoryLink={withdrawEntryTab === 'profile'}
          onBack={() => setSubView(null)}
          onOpenEarningsHistory={() => setSubView('earnings_history')}
          onWithdrawalCreated={loadAllUserData}
        />
      );
    }

    if (subView === 'earnings_history') {
      return <EarningsHistoryScreen onBack={() => setSubView('withdraw')} />;
    }

    if (subView === 'account_details') {
      return (
        <AccountDetailsView
          user={me.user}
          initialVerifyToken={pendingLocalVerifyToken}
          onBack={() => setSubView(null)}
          onUserUpdated={loadAllUserData}
        />
      );
    }

    if (subView === 'security_settings') {
      return <SecuritySettingsView onBack={() => setSubView(null)} onSignedOut={handleSignedOut} />;
    }

    if (subView === 'privacy_memory') {
      return <PrivacyMemoryView onBack={() => setSubView(null)} onSignedOut={handleSignedOut} />;
    }

    if (subView === 'notifications') {
      return (
        <NotificationsView
          onBack={() => setSubView(null)}
          onMarkedRead={() => {
            setMe((prev) => (prev ? { ...prev, unreadNotifications: 0 } : prev));
          }}
        />
      );
    }

    if (subView === 'events') {
      return <EventsView events={events} onBack={() => setSubView(null)} />;
    }

    if (activeTab === 'watching') {
      return (
        <WatchingScreen
          watchedToday={adsState.watchedToday}
          completedCount={adsState.completedCount}
          adsEnabled={adsState.adsEnabled}
          rewardVerificationStatus={adsState.rewardVerificationStatus}
          adsterraConfig={adsState.adsterra}
          onRefreshAds={refreshAdsOnly}
          onOpenEvents={() => setSubView('events')}
        />
      );
    }

    if (activeTab === 'profile') {
      return (
        <ProfileScreen
          user={me.user}
          onUserUpdated={loadAllUserData}
          onOpenWithdraw={() => {
            setWithdrawEntryTab('profile');
            setSubView('withdraw');
          }}
          onOpenAccountDetails={() => setSubView('account_details')}
          onOpenSecuritySettings={() => setSubView('security_settings')}
          onOpenPrivacyMemory={() => setSubView('privacy_memory')}
        />
      );
    }

    return (
      <HomeScreen
        user={me.user}
        financial={me.financial}
        availableAdsCount={availableAdsCount}
        unreadNotifications={me.unreadNotifications}
        events={events}
        onStartWatching={() => handleSelectTab('watching')}
        onOpenWithdraw={() => {
          setWithdrawEntryTab('home');
          setSubView('withdraw');
        }}
        onOpenNotifications={() => setSubView('notifications')}
        onOpenEvents={() => setSubView('events')}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F6F7] md:py-6 md:px-6 flex justify-center">
      <div className="w-full max-w-[1040px] lg:grid lg:grid-cols-[420px_1fr] lg:gap-8 lg:items-start">
        {/* Primary Android-First Mobile App Frame */}
        <div className="relative w-full md:max-w-[420px] md:mx-auto min-h-screen md:min-h-[760px] md:rounded-[34px] bg-[#FCFAFB] md:bg-white md:border md:border-[#EFE3E6] md:shadow-xl flex flex-col overflow-hidden">
          <main className="flex-1 overflow-y-auto pb-24">{renderMainContent()}</main>

          {/* Persistent Bottom Navigation Bar — EXACTLY 3 TABS: HOME, WATCHING, PROFILE */}
          <nav
            aria-label="Primary Navigation"
            className="fixed md:sticky bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#EFE3E6] pb-safe"
          >
            <div className="grid grid-cols-3 h-[64px]">
              {(
                [
                  { id: 'home', label: 'Home', Icon: Home },
                  { id: 'watching', label: 'Watching', Icon: PlaySquare },
                  { id: 'profile', label: 'Profile', Icon: UserIcon },
                ] as const
              ).map(({ id, label, Icon }) => {
                const isActive = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelectTab(id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`relative flex flex-col items-center justify-center min-h-[48px] transition-colors ${
                      isActive ? 'text-[#DC1D2D]' : 'text-[#6B6469] hover:text-[#1A181B]'
                    }`}
                  >
                    <Icon className={`w-[22px] h-[22px] ${isActive ? 'stroke-[2.3]' : 'stroke-[1.9]'}`} />
                    <span className="mt-1 text-[11px] font-semibold tracking-tight whitespace-nowrap">
                      {label}
                    </span>
                    {isActive && (
                      <span className="absolute bottom-1 w-8 h-[2.5px] rounded-full bg-[#DC1D2D]" />
                    )}
                  </button>
                );
              })}
            </div>
          </nav>
        </div>

        {/* Desktop Companion Context Panel (zero admin UI, zero extra tabs) */}
        <aside className="hidden lg:block bg-white rounded-[28px] border border-[#EFE3E6] shadow-sm p-6 space-y-5 sticky top-6">
          <div className="flex items-center justify-between border-b border-[#F3EAEC] pb-4">
            <div>
              <h2 className="font-display font-bold text-lg text-[#1A181B]">
                EARNLY Account Overview
              </h2>
              <p className="text-xs text-[#6B6469]">
                Verified database ledger and unlimited watching status
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-[#DC1D2D]">
              {me.user.publicId}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-2xl bg-[#FDF0F2] border border-[#F8D5DA] p-4">
              <div className="text-xs font-medium text-[#6B6469]">Available Balance</div>
              <div className="mt-1 font-display font-extrabold text-2xl text-[#1A181B] tabular-nums">
                {formatCurrency(me.financial.availableBalanceCents)}
              </div>
            </div>
            <div className="rounded-2xl bg-[#FCFAFB] border border-[#EFE4E6] p-4">
              <div className="text-xs font-medium text-[#6B6469]">Total Verified Earnings</div>
              <div className="mt-1 font-display font-extrabold text-2xl text-[#1A181B] tabular-nums">
                {formatCurrency(me.financial.totalEarningsCents)}
              </div>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="font-display font-bold text-sm text-[#1A181B]">Account Status</div>
            <div className="flex items-center justify-between py-2 border-b border-[#F3EAEC]">
              <span className="text-[#5E575C]">Persistent Database &amp; Auth</span>
              <span className="font-semibold text-[#166534]">Active (SQLite + Scrypt)</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#F3EAEC]">
              <span className="text-[#5E575C]">Email Verification</span>
              <span
                className={`font-semibold ${
                  me.user.emailVerified ? 'text-[#166534]' : 'text-[#DC1D2D]'
                }`}
              >
                {me.user.emailVerified ? 'Verified' : 'Unverified (Open Profile > Account Details)'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#F3EAEC]">
              <span className="text-[#5E575C]">Ad Watching Mode</span>
              <span className="font-semibold text-[#166534]">
                {adsState.adsEnabled ? 'Active · Unlimited' : 'Paused'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-[#5E575C]">Easypaisa / JazzCash Withdrawals</span>
              <span className="font-semibold text-[#92400E]">Request Workflow Active</span>
            </div>
          </div>

          <div className="rounded-2xl bg-[#FCFAFB] border border-[#EFE4E6] p-4 flex items-start gap-3 text-xs text-[#5E575C]">
            <ShieldCheck className="w-4 h-4 text-[#DC1D2D] shrink-0 mt-0.5" />
            <span>
              All balances, unlimited ad watch counts, withdrawal requests, and earnings history rows
              are queried directly from your authenticated database records.
            </span>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <EarnlyApp />
    </ErrorBoundary>
  );
}
