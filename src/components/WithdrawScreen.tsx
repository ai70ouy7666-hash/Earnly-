import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { apiFetch, formatCurrency } from '../lib/api';
import type { WithdrawalRequestItem } from '../types';

interface WithdrawScreenProps {
  availableBalanceCents: number;
  minimumWithdrawalCents: number;
  showEarningsHistoryLink: boolean;
  onBack: () => void;
  onOpenEarningsHistory: () => void;
  onWithdrawalCreated: () => Promise<void>;
}

export function WithdrawScreen({
  availableBalanceCents,
  minimumWithdrawalCents,
  showEarningsHistoryLink,
  onBack,
  onOpenEarningsHistory,
  onWithdrawalCreated,
}: WithdrawScreenProps) {
  const [provider, setProvider] = useState<'JazzCash' | 'Easypaisa'>('JazzCash');
  const [amountStr, setAmountStr] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [mobileAccountNumber, setMobileAccountNumber] = useState('');
  const [requests, setRequests] = useState<WithdrawalRequestItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedModal, setSubmittedModal] = useState<{
    amountCents: number;
    provider: string;
  } | null>(null);

  async function loadWithdrawals() {
    setLoadingList(true);
    try {
      const data = await apiFetch<{
        requests: WithdrawalRequestItem[];
        savedMethods: Array<{
          provider: 'Easypaisa' | 'JazzCash';
          account_holder_name: string;
          mobile_account_number: string;
        }>;
      }>('/api/withdrawals');
      setRequests(data.requests);
      if (data.savedMethods.length > 0 && !accountHolderName && !mobileAccountNumber) {
        setProvider(data.savedMethods[0].provider);
        setAccountHolderName(data.savedMethods[0].account_holder_name);
        setMobileAccountNumber(data.savedMethods[0].mobile_account_number);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load withdrawal records.');
    } finally {
      setLoadingList(false);
    }
  }

  useEffect(() => {
    loadWithdrawals();
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsedAmount = Number(amountStr);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter a valid withdrawal amount.');
      return;
    }
    const amountCents = Math.round(parsedAmount * 100);
    if (amountCents < minimumWithdrawalCents) {
      setError(`Minimum withdrawal requirement is ${formatCurrency(minimumWithdrawalCents)}.`);
      return;
    }
    if (amountCents > availableBalanceCents) {
      setError(
        `Withdrawal amount exceeds your verified available balance (${formatCurrency(availableBalanceCents)}).`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ withdrawal: WithdrawalRequestItem }>('/api/withdrawals', {
        method: 'POST',
        body: JSON.stringify({
          provider,
          amountDollars: parsedAmount,
          accountHolderName,
          mobileAccountNumber,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      setAmountStr('');
      await Promise.all([loadWithdrawals(), onWithdrawalCreated()]);
      setSubmittedModal({
        amountCents: res.withdrawal.amount_cents,
        provider: res.withdrawal.provider,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Withdrawal request rejected.');
    } finally {
      setSubmitting(false);
    }
  }

  function statusBadgeClass(status: WithdrawalRequestItem['status']) {
    if (status === 'Completed') return 'text-[#166534] bg-[#F0FDF4]';
    if (status === 'Failed') return 'text-[#9F1239] bg-[#FFF1F2]';
    if (status === 'Processing') return 'text-[#1D4ED8] bg-[#EFF6FF]';
    return 'text-[#92400E] bg-[#FFFBEB]';
  }

  return (
    <div className="px-4 pt-3 pb-8 space-y-4">
      {/* Top Bar matching bottom-left reference */}
      <header className="flex items-center justify-between min-h-[48px]">
        <button
          type="button"
          onClick={onBack}
          aria-label="Go back"
          className="min-w-[44px] min-h-[44px] -ml-2 rounded-full flex items-center justify-center text-[#1A181B] hover:bg-[#FDF0F2]"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="font-display font-bold text-[19px] text-[#1A181B]">Withdraw</h1>
        <div className="w-10" />
      </header>

      {/* Balance Card matching reference */}
      <section className="rounded-[22px] bg-[#FDF0F2] border border-[#F8D5DA] p-4 flex items-center gap-4">
        <span className="w-12 h-12 rounded-2xl bg-white text-[#DC1D2D] flex items-center justify-center shadow-xs shrink-0">
          <Wallet className="w-6 h-6" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium text-[#6B6469]">Your Balance</div>
          <div className="font-display font-extrabold text-[28px] leading-tight text-[#1A181B] tabular-nums">
            {formatCurrency(availableBalanceCents)}
          </div>
          <div className="text-[11px] text-[#6B6469] tabular-nums mt-0.5">
            Minimum Withdrawal: {formatCurrency(minimumWithdrawalCents)}
          </div>
        </div>
      </section>

      {/* Withdraw Options matching reference */}
      <section className="space-y-2.5">
        <h2 className="font-display font-bold text-[15px] text-[#1A181B]">Withdraw Options</h2>
        <div className="grid grid-cols-2 gap-3">
          {(['JazzCash', 'Easypaisa'] as const).map((option) => {
            const active = provider === option;
            return (
              <button
                key={option}
                type="button"
                onClick={() => setProvider(option)}
                className={`min-h-[60px] rounded-[18px] border px-3.5 py-3 flex items-center gap-2.5 text-left transition-all ${
                  active
                    ? 'bg-[#FDF0F2] border-[#DC1D2D] shadow-xs'
                    : 'bg-white border-[#EAE0E2] hover:border-[#F5BCC3]'
                }`}
              >
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    option === 'JazzCash'
                      ? 'bg-[#FEF3C7] text-[#B45309]'
                      : 'bg-[#DCFCE7] text-[#15803D]'
                  }`}
                >
                  <Smartphone className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm text-[#1A181B]">{option}</div>
                  <div className="text-[10px] text-[#6B6469]">Mobile Wallet</div>
                </div>
              </button>
            );
          })}
        </div>
        <div className="text-[11px] text-[#6B6469] px-1">
          Phase 1 records verified requests as <strong>Pending</strong>. Live disbursement activates
          after Phase 3 Easypaisa/JazzCash business integration.
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-[#FFF1F2] border border-[#FECDD3] px-4 py-3 text-xs text-[#9F1239]"
        >
          {error}
        </div>
      )}

      {/* Withdrawal Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-[22px] border border-[#EFE4E6] shadow-sm p-4 space-y-3.5"
      >
        <div>
          <label htmlFor="withdraw-amount" className="block text-xs font-semibold text-[#4A4448] mb-1">
            Withdrawal Amount (USD)
          </label>
          <input
            id="withdraw-amount"
            type="number"
            step="0.01"
            min="1.00"
            required
            value={amountStr}
            onChange={(e) => setAmountStr(e.target.value)}
            placeholder="1.00"
            className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#E7DDE0] bg-[#FCFAFB] text-sm font-mono tabular-nums text-[#1A181B] focus:outline-none focus:border-[#DC1D2D]"
          />
        </div>

        <div>
          <label htmlFor="withdraw-holder" className="block text-xs font-semibold text-[#4A4448] mb-1">
            Account Holder Name
          </label>
          <input
            id="withdraw-holder"
            type="text"
            required
            minLength={2}
            maxLength={80}
            value={accountHolderName}
            onChange={(e) => setAccountHolderName(e.target.value)}
            placeholder="Full legal name on mobile account"
            className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#E7DDE0] bg-[#FCFAFB] text-sm text-[#1A181B] focus:outline-none focus:border-[#DC1D2D]"
          />
        </div>

        <div>
          <label htmlFor="withdraw-mobile" className="block text-xs font-semibold text-[#4A4448] mb-1">
            {provider} Mobile Account Number
          </label>
          <input
            id="withdraw-mobile"
            type="tel"
            required
            value={mobileAccountNumber}
            onChange={(e) => setMobileAccountNumber(e.target.value)}
            placeholder="03001234567"
            className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#E7DDE0] bg-[#FCFAFB] text-sm font-mono text-[#1A181B] focus:outline-none focus:border-[#DC1D2D]"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[50px] rounded-2xl bg-[#DC1D2D] hover:bg-[#C21625] active:scale-[0.99] text-white font-display font-bold text-sm shadow-sm transition-all disabled:opacity-60"
        >
          {submitting ? 'Submitting Request...' : 'Confirm Withdrawal'}
        </button>
      </form>

      {/* Earnings History entry STRICTLY inside Profile -> Withdraw -> Earnings History */}
      {showEarningsHistoryLink && (
        <button
          type="button"
          onClick={onOpenEarningsHistory}
          className="w-full bg-white rounded-[20px] border border-[#EFE4E6] shadow-xs px-4 py-3.5 flex items-center gap-3 text-left hover:border-[#F5BCC3] min-h-[58px]"
        >
          <span className="w-9 h-9 rounded-xl bg-[#FDF0F2] text-[#DC1D2D] flex items-center justify-center shrink-0">
            <History className="w-5 h-5" />
          </span>
          <div className="flex-1 min-w-0">
            <div className="font-display font-bold text-sm text-[#1A181B]">Earnings History</div>
            <div className="text-[11px] text-[#6B6469]">
              View verified earnings, bonuses, and withdrawal records
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[#8C8389]" />
        </button>
      )}

      {/* Withdrawal Requests Status List */}
      <section className="space-y-2.5 pt-1">
        <h2 className="font-display font-bold text-[15px] text-[#1A181B]">Withdrawal Requests</h2>
        {loadingList ? (
          <div className="text-xs text-[#6B6469] py-3">Loading withdrawal records...</div>
        ) : requests.length === 0 ? (
          <div className="bg-white rounded-[20px] border border-[#EFE4E6] p-4 text-xs text-[#6B6469] text-center">
            No withdrawal requests recorded yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {requests.map((item) => (
              <div
                key={item.id}
                className="bg-white rounded-[18px] border border-[#EFE4E6] px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm text-[#1A181B]">
                    {item.provider} · {item.mobile_account_number}
                  </div>
                  <div className="text-[11px] text-[#6B6469] truncate">
                    {item.account_holder_name} · {new Date(item.created_at).toLocaleString()}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-display font-bold text-sm text-[#1A181B] tabular-nums">
                    {formatCurrency(item.amount_cents)}
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${statusBadgeClass(item.status)}`}
                  >
                    <Clock className="w-2.5 h-2.5" />
                    {item.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Confirmation Modal matching bottom-right reference */}
      {submittedModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-5"
        >
          <div className="w-full max-w-[340px] bg-white rounded-[28px] p-6 text-center shadow-xl space-y-4">
            <div className="w-16 h-16 rounded-full bg-[#16A34A] text-white flex items-center justify-center mx-auto shadow-md shadow-[#16A34A]/25">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <h3 className="font-display font-bold text-xl text-[#1A181B]">
              Withdrawal Request Submitted
            </h3>
            <p className="text-xs leading-relaxed text-[#5E575C]">
              Your withdrawal request of{' '}
              <strong className="text-[#1A181B] tabular-nums">
                {formatCurrency(submittedModal.amountCents)}
              </strong>{' '}
              via <strong className="text-[#1A181B]">{submittedModal.provider}</strong> is stored
              with status <strong>Pending</strong>. Actual money transfer requires Phase 2/3 payment
              provider activation.
            </p>
            <button
              type="button"
              onClick={() => setSubmittedModal(null)}
              className="w-full min-h-[48px] rounded-2xl bg-[#DC1D2D] hover:bg-[#C21625] text-white font-display font-bold text-sm"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
