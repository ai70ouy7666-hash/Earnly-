import {
  Bell,
  BarChart3,
  Calendar,
  ChevronRight,
  Megaphone,
  Play,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { formatCurrency } from '../lib/api';
import type { EarnlyUser, FinancialSummary, PromotionalEvent } from '../types';
import { EarnlyLogo, GiftBoxIllustration } from './BrandMark';

interface HomeScreenProps {
  user: EarnlyUser;
  financial: FinancialSummary;
  availableAdsCount: number;
  unreadNotifications: number;
  events: PromotionalEvent[];
  onStartWatching: () => void;
  onOpenWithdraw: () => void;
  onOpenNotifications: () => void;
  onOpenEvents: () => void;
}

export function HomeScreen({
  user,
  financial,
  availableAdsCount,
  unreadNotifications,
  events,
  onStartWatching,
  onOpenWithdraw,
  onOpenNotifications,
  onOpenEvents,
}: HomeScreenProps) {
  const featuredEvent = events[0];

  return (
    <div className="px-4 pt-3 pb-6 space-y-4">
      {/* Top Header matching reference: Logo left, Notification bell right */}
      <header className="flex items-center justify-between min-h-[48px]">
        <div className="flex items-center gap-3 min-w-0">
          <EarnlyLogo size="md" />
        </div>
        <button
          type="button"
          onClick={onOpenNotifications}
          aria-label="Open notifications"
          className="relative min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[#1A181B] hover:bg-[#FDF0F2] transition-colors"
        >
          <Bell className="w-6 h-6 stroke-[1.9]" />
          {unreadNotifications > 0 && (
            <span className="absolute top-2.5 right-2.5 w-2.5 h-2.5 rounded-full bg-[#DC1D2D] ring-2 ring-white" />
          )}
        </button>
      </header>

      {/* Subtle User Welcome Row */}
      <div className="flex items-center justify-between px-0.5 text-xs text-[#6B6469]">
        <span className="truncate font-medium text-[#2D272B]">
          Welcome, {user.fullName}
        </span>
        <span className="tabular-nums shrink-0">
          Balance: <strong className="text-[#1A181B]">{formatCurrency(financial.availableBalanceCents)}</strong>
        </span>
      </div>

      {/* Total Earnings Hero Card matching reference */}
      <section
        aria-label="Earnings Dashboard"
        className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-white via-[#FFF9FA] to-[#FDE8EC] border border-[#F3E2E5] shadow-sm p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#2D272B]">
              <span className="w-6 h-6 rounded-lg bg-[#FDF0F2] flex items-center justify-center text-[#DC1D2D]">
                <TrendingUp className="w-3.5 h-3.5" />
              </span>
              <span>Total Earnings</span>
            </div>

            <div className="mt-2.5 flex items-center gap-2.5 flex-wrap">
              <span className="font-display font-extrabold text-[36px] leading-none tracking-tight text-[#1A181B] tabular-nums">
                {formatCurrency(financial.totalEarningsCents)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FDE4E8] px-2.5 py-1 text-xs font-semibold text-[#DC1D2D] tabular-nums">
                ↑ +{financial.weeklyGrowthPercent}%
              </span>
            </div>

            <div className="mt-2.5 w-11 h-1 rounded-full bg-[#DC1D2D]" />
          </div>

          <div className="pt-1">
            <GiftBoxIllustration />
          </div>
        </div>

        <div className="mt-4 pt-3.5 border-t border-[#EFE1E4] grid grid-cols-2 gap-3 text-[13px]">
          <div className="flex items-center gap-2 min-w-0">
            <Calendar className="w-4 h-4 text-[#DC1D2D] shrink-0" />
            <span className="text-[#5E575C] truncate">
              Today: <strong className="text-[#1A181B] font-bold tabular-nums">{formatCurrency(financial.todayEarningsCents)}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2 min-w-0 border-l border-[#EFE1E4] pl-3">
            <BarChart3 className="w-4 h-4 text-[#DC1D2D] shrink-0" />
            <span className="text-[#5E575C] truncate">
              Week: <strong className="text-[#1A181B] font-bold tabular-nums">{formatCurrency(financial.weeklyEarningsCents)}</strong>
            </span>
          </div>
        </div>
      </section>

      {/* Two Main Action Cards: Watch Ads & Withdraw */}
      <section className="grid grid-cols-2 gap-3.5" aria-label="Quick Actions">
        <button
          type="button"
          onClick={onStartWatching}
          className="bg-white rounded-[22px] border border-[#EFE4E6] shadow-sm px-4 py-5 flex flex-col items-center justify-center text-center hover:border-[#F5BCC3] active:scale-[0.98] transition-all min-h-[136px]"
        >
          <span className="w-12 h-12 rounded-full bg-[#DC1D2D] text-white flex items-center justify-center shadow-sm shadow-[#DC1D2D]/25 mb-3">
            <Play className="w-5 h-5 fill-white ml-0.5" />
          </span>
          <span className="font-display font-bold text-[15px] text-[#1A181B]">Watch Ads</span>
          <span className="mt-1 text-xs text-[#6B6469] tabular-nums">
            Available: {availableAdsCount}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenWithdraw}
          className="bg-white rounded-[22px] border border-[#EFE4E6] shadow-sm px-4 py-5 flex flex-col items-center justify-center text-center hover:border-[#F5BCC3] active:scale-[0.98] transition-all min-h-[136px]"
        >
          <span className="w-12 h-12 rounded-2xl bg-[#FDF0F2] text-[#DC1D2D] flex items-center justify-center mb-3">
            <Wallet className="w-6 h-6" />
          </span>
          <span className="font-display font-bold text-[15px] text-[#1A181B]">Withdraw</span>
          <span className="mt-1 text-xs text-[#6B6469] tabular-nums">
            Min: {formatCurrency(financial.minimumWithdrawalCents)}
          </span>
        </button>
      </section>

      {/* Primary CTA Button: Start Watching */}
      <button
        type="button"
        onClick={onStartWatching}
        className="w-full min-h-[54px] rounded-[20px] bg-[#DC1D2D] hover:bg-[#C21625] active:scale-[0.99] text-white font-display font-bold text-[17px] shadow-md shadow-[#DC1D2D]/20 flex items-center justify-center gap-2.5 transition-all"
      >
        <Play className="w-5 h-5 fill-white" />
        <span>Start Watching</span>
      </button>

      {/* Events & Offers Banner matching reference */}
      <button
        type="button"
        onClick={onOpenEvents}
        className="w-full rounded-[20px] bg-[#FDF0F2] border border-[#F8D5DA] px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-[#FCE6EA] transition-colors min-h-[68px]"
      >
        <span className="w-10 h-10 rounded-full bg-white text-[#DC1D2D] flex items-center justify-center shrink-0 shadow-xs">
          <Megaphone className="w-5 h-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-display font-bold text-[15px] text-[#1A181B] truncate">
            {featuredEvent ? featuredEvent.title : 'Events & Offers'}
          </div>
          <div className="text-xs text-[#6B6469] truncate">
            {featuredEvent
              ? featuredEvent.description
              : 'View Weekly Events, Challenges & Promotions'}
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-[#DC1D2D] shrink-0" />
      </button>
    </div>
  );
}
