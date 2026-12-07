import { useState } from 'react';
import { Gift, Infinity as InfinityIcon, Play, RefreshCw, Star } from 'lucide-react';
import { resolveAdsterraConfig } from '../config/adsterra';
import type { AdsterraPlacementsConfig } from '../types';
import { AdsterraContainer } from './AdsterraContainer';

interface WatchingScreenProps {
  watchedToday: number;
  completedCount: number;
  adsEnabled: boolean;
  rewardVerificationStatus: string;
  adsterraConfig?: AdsterraPlacementsConfig;
  onRefreshAds: () => Promise<void>;
  onOpenEvents: () => void;
}

export function WatchingScreen({
  watchedToday,
  completedCount,
  adsEnabled,
  rewardVerificationStatus,
  adsterraConfig,
  onRefreshAds,
  onOpenEvents,
}: WatchingScreenProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const resolvedConfig = resolveAdsterraConfig(adsterraConfig);

  async function handleRefresh() {
    setRefreshing(true);
    setErrorMessage(null);
    try {
      await onRefreshAds();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to refresh ad placements.');
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="px-4 pt-3 pb-6 space-y-4">
      {/* Header */}
      <header className="flex items-center justify-between min-h-[48px]">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-[#DC1D2D] flex items-center justify-center shadow-sm shadow-[#DC1D2D]/25">
            <Play className="w-4 h-4 text-white fill-white ml-0.5" />
          </span>
          <h1 className="font-display font-bold text-[22px] text-[#1A181B]">Watching</h1>
        </div>
        <button
          type="button"
          onClick={onOpenEvents}
          aria-label="View promotional events and challenges"
          className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[#DC1D2D] hover:bg-[#FDF0F2] transition-colors"
        >
          <Gift className="w-6 h-6" />
        </button>
      </header>

      {/* Unlimited Progress Card (Zero 30/38-ad cap) */}
      <section
        aria-label="Daily Watching Progress"
        className="rounded-[20px] bg-[#FDF0F2] border border-[#F8D5DA] p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Star className="w-5 h-5 text-[#F59E0B] fill-[#F59E0B]" />
            <span className="font-display font-bold text-[15px] text-[#1A181B]">Daily Progress</span>
          </div>
          <span className="text-sm font-semibold text-[#1A181B] tabular-nums inline-flex items-center gap-1">
            <strong>{watchedToday}</strong> Ads Today · <InfinityIcon className="w-4 h-4 text-[#DC1D2D]" /> Unlimited
          </span>
        </div>

        <div className="mt-3 h-2.5 rounded-full bg-[#F5D0D5] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#DC1D2D] transition-all duration-300"
            style={{ width: watchedToday > 0 ? '100%' : '8%' }}
          />
        </div>

        <div className="mt-2.5 flex items-center justify-between text-xs text-[#6B6469] tabular-nums">
          <span>Completed Total: {completedCount}</span>
          <span>Status: {rewardVerificationStatus}</span>
        </div>
      </section>

      {/* Section Heading */}
      <div className="flex items-center justify-between pt-1">
        <h2 className="font-display font-bold text-[17px] text-[#1A181B]">
          Available Advertisements
        </h2>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#DC1D2D] min-h-[36px] px-2.5 rounded-xl hover:bg-[#FDF0F2]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {errorMessage && (
        <div className="rounded-2xl bg-[#FFF1F2] border border-[#FECDD3] px-4 py-3 text-xs font-medium text-[#9F1239]">
          {errorMessage}
        </div>
      )}

      {/* Real Adsterra Ad Placements (Banner, Native Banner, Social Bar) */}
      <div className="space-y-3.5">
        <AdsterraContainer
          kind="banner"
          title="Adsterra Banner Placement"
          subtitle={`${resolvedConfig.bannerWidth}×${resolvedConfig.bannerHeight} Display Unit`}
          scriptSrc={resolvedConfig.bannerInvokeSrc}
          placementKey={resolvedConfig.bannerKey}
          width={resolvedConfig.bannerWidth}
          height={resolvedConfig.bannerHeight}
          adsEnabled={adsEnabled}
        />

        <AdsterraContainer
          kind="native"
          title="Adsterra Native Banner"
          subtitle="Sponsored Native Content Feed"
          scriptSrc={resolvedConfig.nativeScriptSrc}
          containerId={resolvedConfig.nativeContainerId}
          adsEnabled={adsEnabled}
        />

        <AdsterraContainer
          kind="social"
          title="Adsterra Social Bar"
          subtitle="Interactive Display Unit"
          scriptSrc={resolvedConfig.socialBarScriptSrc}
          adsEnabled={adsEnabled}
        />
      </div>

      {/* Unlimited Info Banner */}
      <div className="rounded-[18px] bg-[#FDF0F2] border border-[#F8D5DA] px-4 py-3 flex items-center gap-3">
        <span className="w-7 h-7 rounded-full bg-[#DC1D2D] text-white flex items-center justify-center shrink-0">
          <InfinityIcon className="w-4 h-4" />
        </span>
        <div className="text-xs text-[#2D272B]">
          <div className="font-semibold">Unlimited ad viewing enabled</div>
          <div className="text-[#6B6469] tabular-nums">
            View real Adsterra placements naturally with zero daily ad caps. Balances reflect verified backend records.
          </div>
        </div>
      </div>
    </div>
  );
}
