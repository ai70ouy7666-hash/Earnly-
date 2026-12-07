import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { apiFetch, setMemoryAuthToken } from '../lib/api';
import { EarnlyLogo } from './BrandMark';

type AuthView = 'login' | 'signup' | 'forgot' | 'reset';

interface AuthScreenProps {
  onAuthenticated: (verificationNotice?: { token?: string; smtpConfigured: boolean }) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [view, setView] = useState<AuthView>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [ageConfirmed, setAgeConfirmed] = useState(true);
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [guardianEmail, setGuardianEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [localResetTokenBanner, setLocalResetTokenBanner] = useState<string | null>(null);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setErrorCode(null);
    setInfoMessage(null);
    setLoading(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const res = await apiFetch<{ token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: normalizedEmail, password }),
      });
      setMemoryAuthToken(res.token);
      onAuthenticated();
    } catch (err) {
      const apiErr = err as Error & { code?: string };
      setError(apiErr instanceof Error ? apiErr.message : 'Sign in failed.');
      setErrorCode(apiErr.code ?? null);
    } finally {
      setLoading(false);
    }
  }

  async function handleSignup(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLoading(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const res = await apiFetch<{
        token: string;
        emailVerification: { smtpConfigured: boolean; localVerificationToken?: string };
      }>('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: normalizedEmail,
          password,
          confirmPassword,
          ageConfirmed,
          guardianConsent,
          guardianEmail: guardianEmail.trim().toLowerCase(),
        }),
      });
      setMemoryAuthToken(res.token);
      onAuthenticated({
        smtpConfigured: res.emailVerification.smtpConfigured,
        token: res.emailVerification.localVerificationToken,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgot(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLocalResetTokenBanner(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        smtpConfigured: boolean;
        message: string;
        localResetToken?: string;
      }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      setInfoMessage(res.message);
      if (res.localResetToken) {
        setLocalResetTokenBanner(res.localResetToken);
        setResetToken(res.localResetToken);
      }
      setView('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to request reset.');
    } finally {
      setLoading(false);
    }
  }

  async function handleReset(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          token: resetToken,
          newPassword: password,
          confirmPassword,
        }),
      });
      setInfoMessage(res.message);
      setLocalResetTokenBanner(null);
      setPassword('');
      setConfirmPassword('');
      setView('login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8F6F7] flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-[420px] bg-white rounded-[28px] shadow-sm border border-[#F2E5E7] p-6 sm:p-7">
        <div className="flex items-center justify-between mb-6">
          <EarnlyLogo size="lg" />
          <span className="text-xs font-medium text-[#6B6469]">Phase 1 Platform</span>
        </div>

        {/* Mode Switch Tabs */}
        {(view === 'login' || view === 'signup') && (
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#FDF0F2] rounded-2xl mb-6">
            <button
              type="button"
              onClick={() => {
                setView('login');
                setError(null);
                setErrorCode(null);
              }}
              className={`min-h-[44px] rounded-xl text-sm font-semibold transition-colors ${
                view === 'login'
                  ? 'bg-[#DC1D2D] text-white shadow-sm'
                  : 'text-[#6B6469] hover:text-[#1A181B]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setView('signup');
                setError(null);
                setErrorCode(null);
              }}
              className={`min-h-[44px] rounded-xl text-sm font-semibold transition-colors ${
                view === 'signup'
                  ? 'bg-[#DC1D2D] text-white shadow-sm'
                  : 'text-[#6B6469] hover:text-[#1A181B]'
              }`}
            >
              Create Account
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-2xl bg-[#FFF1F2] border border-[#FECDD3] px-4 py-3 text-sm text-[#9F1239] space-y-2"
          >
            <div>{error}</div>
            {errorCode === 'ACCOUNT_NOT_FOUND' && view === 'login' && (
              <button
                type="button"
                onClick={() => {
                  setView('signup');
                  setError(null);
                  setErrorCode(null);
                }}
                className="inline-flex items-center justify-center min-h-[36px] px-3 rounded-xl bg-[#DC1D2D] text-white text-xs font-semibold hover:bg-[#C21625]"
              >
                Create Account with this email
              </button>
            )}
          </div>
        )}

        {infoMessage && (
          <div className="mb-4 rounded-2xl bg-[#F0FDF4] border border-[#BBF7D0] px-4 py-3 text-sm text-[#166534]">
            {infoMessage}
          </div>
        )}

        {localResetTokenBanner && (
          <div className="mb-4 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] px-4 py-3 text-xs text-[#92400E] break-all">
            <div className="font-semibold mb-1">SMTP Email Delivery: NOT CONFIGURED</div>
            <div>Local development reset token (prefilled below):</div>
            <div className="font-mono mt-1 select-all">{localResetTokenBanner}</div>
          </div>
        )}

        {view === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#4A4448] mb-1.5" htmlFor="login-email">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#8C8389] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[46px] pl-10 pr-3.5 rounded-2xl border border-[#E7DDE0] bg-[#FCFAFB] text-sm text-[#1A181B] focus:outline-none focus:border-[#DC1D2D] focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4A4448] mb-1.5" htmlFor="login-password">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#8C8389] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full min-h-[46px] pl-10 pr-11 rounded-2xl border border-[#E7DDE0] bg-[#FCFAFB] text-sm text-[#1A181B] focus:outline-none focus:border-[#DC1D2D] focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-[#8C8389]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setView('forgot');
                  setError(null);
                  setInfoMessage(null);
                }}
                className="text-xs font-semibold text-[#DC1D2D] hover:underline py-1"
              >
                Forgot Password?
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-2xl bg-[#DC1D2D] hover:bg-[#C21625] active:scale-[0.99] text-white font-semibold text-sm transition-all disabled:opacity-60"
            >
              {loading ? 'Signing In...' : 'Sign In'}
            </button>
          </form>
        )}

        {view === 'signup' && (
          <form onSubmit={handleSignup} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#4A4448] mb-1.5" htmlFor="signup-name">
                Full Name
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#8C8389] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="signup-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full min-h-[46px] pl-10 pr-3.5 rounded-2xl border border-[#E7DDE0] bg-[#FCFAFB] text-sm text-[#1A181B] focus:outline-none focus:border-[#DC1D2D] focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4A4448] mb-1.5" htmlFor="signup-email">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#8C8389] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="signup-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[46px] pl-10 pr-3.5 rounded-2xl border border-[#E7DDE0] bg-[#FCFAFB] text-sm text-[#1A181B] focus:outline-none focus:border-[#DC1D2D] focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4A4448] mb-1.5" htmlFor="signup-password">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#8C8389] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="signup-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars, letters + numbers"
                  className="w-full min-h-[46px] pl-10 pr-11 rounded-2xl border border-[#E7DDE0] bg-[#FCFAFB] text-sm text-[#1A181B] focus:outline-none focus:border-[#DC1D2D] focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-[#8C8389]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4A4448] mb-1.5" htmlFor="signup-confirm">
                Confirm Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#8C8389] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="signup-confirm"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="w-full min-h-[46px] pl-10 pr-3.5 rounded-2xl border border-[#E7DDE0] bg-[#FCFAFB] text-sm text-[#1A181B] focus:outline-none focus:border-[#DC1D2D] focus:bg-white"
                />
              </div>
            </div>

            <div className="rounded-2xl bg-[#FDF0F2] border border-[#F8D5DA] p-3.5 space-y-2.5">
              <label className="flex items-start gap-2.5 text-xs text-[#2D272B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={ageConfirmed}
                  onChange={(e) => {
                    setAgeConfirmed(e.target.checked);
                    if (e.target.checked) setGuardianConsent(false);
                  }}
                  className="mt-0.5 accent-[#DC1D2D] w-4 h-4 shrink-0"
                />
                <span>I confirm that I am 18 years of age or older.</span>
              </label>

              {!ageConfirmed && (
                <div className="space-y-2 pt-1 border-t border-[#F8D5DA]">
                  <label className="flex items-start gap-2.5 text-xs text-[#2D272B] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={guardianConsent}
                      onChange={(e) => setGuardianConsent(e.target.checked)}
                      className="mt-0.5 accent-[#DC1D2D] w-4 h-4 shrink-0"
                    />
                    <span>I have verified parent or legal guardian consent to register.</span>
                  </label>
                  {guardianConsent && (
                    <input
                      type="email"
                      required
                      value={guardianEmail}
                      onChange={(e) => setGuardianEmail(e.target.value)}
                      placeholder="Parent / Guardian Email Address"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-[#E7DDE0] bg-white text-xs text-[#1A181B] focus:outline-none focus:border-[#DC1D2D]"
                    />
                  )}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-2xl bg-[#DC1D2D] hover:bg-[#C21625] active:scale-[0.99] text-white font-semibold text-sm transition-all disabled:opacity-60"
            >
              {loading ? 'Creating Account...' : 'Create EARNLY Account'}
            </button>
          </form>
        )}

        {view === 'forgot' && (
          <form onSubmit={handleForgot} className="space-y-4">
            <div className="text-sm text-[#4A4448]">
              Enter your registered email address to request a password reset token.
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#4A4448] mb-1.5" htmlFor="forgot-email">
                Email Address
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[46px] px-3.5 rounded-2xl border border-[#E7DDE0] bg-[#FCFAFB] text-sm text-[#1A181B] focus:outline-none focus:border-[#DC1D2D]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-2xl bg-[#DC1D2D] hover:bg-[#C21625] text-white font-semibold text-sm disabled:opacity-60"
            >
              {loading ? 'Generating Token...' : 'Request Password Reset'}
            </button>
            <button
              type="button"
              onClick={() => setView('login')}
              className="w-full min-h-[44px] rounded-2xl border border-[#E7DDE0] text-sm font-medium text-[#4A4448]"
            >
              Back to Sign In
            </button>
          </form>
        )}

        {view === 'reset' && (
          <form onSubmit={handleReset} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#4A4448] mb-1.5" htmlFor="reset-token">
                Reset Token
              </label>
              <input
                id="reset-token"
                type="text"
                required
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                placeholder="Paste reset token"
                className="w-full min-h-[46px] px-3.5 rounded-2xl border border-[#E7DDE0] bg-[#FCFAFB] text-xs font-mono text-[#1A181B] focus:outline-none focus:border-[#DC1D2D]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#4A4448] mb-1.5" htmlFor="reset-new-pw">
                New Password
              </label>
              <input
                id="reset-new-pw"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 chars, letters + numbers"
                className="w-full min-h-[46px] px-3.5 rounded-2xl border border-[#E7DDE0] bg-[#FCFAFB] text-sm text-[#1A181B] focus:outline-none focus:border-[#DC1D2D]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#4A4448] mb-1.5" htmlFor="reset-confirm-pw">
                Confirm New Password
              </label>
              <input
                id="reset-confirm-pw"
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full min-h-[46px] px-3.5 rounded-2xl border border-[#E7DDE0] bg-[#FCFAFB] text-sm text-[#1A181B] focus:outline-none focus:border-[#DC1D2D]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-2xl bg-[#DC1D2D] hover:bg-[#C21625] text-white font-semibold text-sm disabled:opacity-60"
            >
              {loading ? 'Updating Password...' : 'Reset Password'}
            </button>
            <button
              type="button"
              onClick={() => setView('login')}
              className="w-full min-h-[44px] rounded-2xl border border-[#E7DDE0] text-sm font-medium text-[#4A4448]"
            >
              Cancel
            </button>
          </form>
        )}

        <div className="mt-6 pt-4 border-t border-[#F1E8EA] flex items-center gap-2 text-xs text-[#736B70]">
          <ShieldCheck className="w-4 h-4 text-[#DC1D2D] shrink-0" />
          <span>Encrypted session · Scrypt password security · Persistent user memory</span>
        </div>
      </div>
    </div>
  );
}
