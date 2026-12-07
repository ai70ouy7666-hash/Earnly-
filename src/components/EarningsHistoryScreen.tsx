import { useEffect, useState } from 'react';
import { ArrowLeftRight, ChevronLeft, Gift, Play, Sparkles } from 'lucide-react';
import { apiFetch, formatSignedCurrency } from '../lib/api';
import type { TransactionItem } from '../types';

type HistoryFilter = 'all' | 'daily' | 'weekly' | 'transactions';

interface EarningsHistoryScreenProps {
  onBack: () => void;
}

export function EarningsHistoryScreen({ onBack }: EarningsHistoryScreenProps) {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [items, setItems] = useState<TransactionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch<{ items: TransactionItem[] }>(`/api/earnings/history?filter=${filter}`)
      .then((res) => {
        if (active) setItems(res.items);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load history.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter]);

  function renderIcon(txType: TransactionItem['tx_type']) {
    if (txType === 'withdrawal') {
      return (
        <span className="w-10 h-10 rounded-full bg-[#DCFCE7] text-[#15803D] flex items-center justify-center shrink-0">
          <ArrowLeftRight className="w-5 h-5" />
        </span>
      );
    }
    if (txType === 'event_bonus') {
      return (
        <span className="w-10 h-10 rounded-full bg-[#FDF0F2] text-[#DC1D2D] flex items-center justify-center shrink-0">
          <Gift className="w-5 h-5" />
        </span>
      );
    }
    if (txType === 'promotional_reward') {
      return (
        <span className="w-10 h-10 rounded-full bg-[#FDF0F2] text-[#DC1D2D] flex items-center justify-center shrink-0">
          <Sparkles className="w-5 h-5" />
        </span>
      );
    }
    return (
      <span className="w-10 h-10 rounded-full bg-[#DC1D2D] text-white flex items-center justify-center shrink-0">
        <Play className="w-4 h-4 fill-white ml-0.5" />
      </span>
    );
  }

  return (
    <div className="px-4 pt-3 pb-8 space-y-4">
      <header className="flex items-center justify-between min-h-[48px]">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Withdraw"
          className="min-w-[44px] min-h-[44px] -ml-2 rounded-full flex items-center justify-center text-[#1A181B] hover:bg-[#FDF0F2]"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="font-display font-bold text-[19px] text-[#1A181B]">Earnings History</h1>
        <div className="w-10" />
      </header>

      {/* Interactive Segmented Filter Tabs matching bottom-middle reference */}
      <div className="grid grid-cols-4 gap-1.5" role="tablist" aria-label="Filter earnings history">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'daily', label: 'Daily' },
            { id: 'weekly', label: 'Weekly' },
            { id: 'transactions', label: 'Transactions' },
          ] as const
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(tab.id)}
              className={`min-h-[40px] px-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                active
                  ? 'bg-[#DC1D2D] text-white shadow-xs'
                  : 'bg-[#F3ECEE] text-[#4A4448] hover:bg-[#EAE0E2]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-2xl bg-[#FFF1F2] border border-[#FECDD3] px-4 py-3 text-xs text-[#9F1239]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-[22px] border border-[#EFE4E6] p-6 text-center text-xs text-[#6B6469]">
          Loading database records...
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-[22px] border border-[#EFE4E6] p-6 text-center space-y-1.5">
          <div className="font-display font-bold text-sm text-[#1A181B]">No Transactions Yet</div>
          <p className="text-xs text-[#6B6469]">
            Verified advertisement rewards, promotional bonuses, and withdrawal requests from your
            account will appear here.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-[22px] border border-[#EFE4E6] divide-y divide-[#F3EAEC] overflow-hidden">
          {items.map((item) => {
            const isNegative = item.amount_cents < 0;
            return (
              <div key={item.id} className="px-4 py-3.5 flex items-center gap-3">
                {renderIcon(item.tx_type)}
                <div className="min-w-0 flex-1">
                  <div className="font-display font-bold text-sm text-[#1A181B] truncate">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-[#6B6469] truncate">
                    {new Date(item.created_at).toLocaleString()} · {item.status}
                  </div>
                </div>
                <div
                  className={`font-display font-bold text-sm tabular-nums shrink-0 ${
                    isNegative ? 'text-[#DC1D2D]' : 'text-[#15803D]'
                  }`}
                >
                  {formatSignedCurrency(item.amount_cents)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
