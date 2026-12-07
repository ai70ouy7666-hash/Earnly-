export type MainTab = 'home' | 'watching' | 'profile';

export type SubView =
  | null
  | 'withdraw'
  | 'earnings_history'
  | 'account_details'
  | 'security_settings'
  | 'privacy_memory'
  | 'notifications'
  | 'events';

export interface EarnlyUser {
  id: string;
  publicId: string;
  email: string;
  role: 'user' | 'admin';
  emailVerified: boolean;
  ageVerified: boolean;
  guardianConsent: boolean;
  lastActiveAt?: string | null;
  createdAt: string;
  fullName: string;
  avatarUrl: string | null;
  avatarType: 'none' | 'uploaded' | 'ai_svg';
  aiAvatarSeed: string | null;
  tierLabel: string;
}

export interface FinancialSummary {
  totalEarningsCents: number;
  todayEarningsCents: number;
  weeklyEarningsCents: number;
  lockedOrWithdrawnCents: number;
  availableBalanceCents: number;
  weeklyGrowthPercent: number;
  minimumWithdrawalCents: number;
}

export interface WatchingSummary {
  watchedToday: number;
  completedTotal: number;
  unlimited: boolean;
  adsEnabled: boolean;
  providerStatus: string;
}

export interface MePayload {
  user: EarnlyUser;
  financial: FinancialSummary;
  watching: WatchingSummary;
  unreadNotifications: number;
}

export interface PromotionalEvent {
  id: string;
  event_type: string;
  title: string;
  description: string;
  budget_cents: number;
  budget_verified: number;
  status: string;
  starts_at: string | null;
  ends_at: string | null;
}

export interface AdRecord {
  id: string;
  provider_name: string;
  title: string;
  duration_seconds: number;
  reward_cents: number;
  provider_verified: number;
  status: string;
  thumbnail_url: string | null;
}

export interface WithdrawalRequestItem {
  id: string;
  provider: 'Easypaisa' | 'JazzCash';
  amount_cents: number;
  account_holder_name: string;
  mobile_account_number: string;
  status: 'Pending' | 'Processing' | 'Completed' | 'Failed';
  provider_reference: string | null;
  failure_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface TransactionItem {
  id: string;
  tx_type: 'ad_reward' | 'event_bonus' | 'promotional_reward' | 'withdrawal';
  title: string;
  amount_cents: number;
  status: 'Verified' | 'Pending' | 'Processing' | 'Completed' | 'Failed';
  reference_id: string | null;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  category: string;
  is_read: number;
  created_at: string;
}

export interface ActivityItem {
  id: string;
  activity_type: string;
  description: string;
  created_at: string;
}

export interface MemoryItem {
  id: string;
  category: string;
  memory_key: string;
  memory_value: string;
  updated_at: string;
}

export interface SessionItem {
  id: string;
  user_agent: string | null;
  created_at: string;
  expires_at: string;
}

export interface AdminUserRecord {
  id: string;
  publicId: string;
  email: string;
  fullName: string;
  role: 'user' | 'admin';
  emailVerified: boolean;
  createdAt: string;
  lastActiveAt: string;
  presenceStatus: 'online' | 'offline' | 'inactive';
  adsWatchedCount: number;
  totalEarningsCents: number;
  availableBalanceCents: number;
}

export interface AdminUserSummary {
  totalUsers: number;
  onlineUsers: number;
  offlineUsers: number;
  inactiveUsers: number;
}

export interface AdminActivityItem {
  id: string;
  user_id: string;
  activity_type: string;
  description: string;
  created_at: string;
  email: string;
  public_id: string;
  full_name: string | null;
}

export interface AdminSmtpSettings {
  smtpHost: string;
  smtpPort: string;
  smtpUser: string;
  smtpFrom: string;
  smtpPassConfigured: boolean;
  smtpPassMasked: string;
  configured: boolean;
  source: 'database' | 'env' | 'not_configured';
  updatedAt: string;
}

export interface AdsterraPlacementsConfig {
  bannerKey: string;
  bannerInvokeSrc: string;
  bannerWidth: number;
  bannerHeight: number;
  nativeContainerId: string;
  nativeScriptSrc: string;
  socialBarScriptSrc: string;
}

export interface AdminAdSettings {
  adsEnabled: boolean;
  defaultRewardCents: number;
  defaultDurationSeconds: number;
  unlimited: boolean;
  adsterra: AdsterraPlacementsConfig;
  updatedAt: string;
}
