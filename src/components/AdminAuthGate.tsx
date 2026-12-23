import { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { ApiError, tazdeedApi } from '../services/api';
import type { AcademyBootstrapPayload, AuthSession, LanguageCode } from '../types/tazdeed';
import { GoogleSignInButton } from './GoogleSignInButton';
import { LanguageSwitcher } from './LanguageSwitcher';
import { TazdeedLogo } from './TazdeedLogo';

interface AdminAuthGateProps {
  lang: LanguageCode;
  onChangeLang: (lang: LanguageCode) => void;
  bootstrap: AcademyBootstrapPayload;
  onSessionChange: (session: AuthSession) => void;
  onGoogleSignIn: () => Promise<{ email: string; token: string } | null>;
  onRefreshBootstrap: () => Promise<void>;
  onBackHome: () => void;
}

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function AdminAuthGate({
  lang,
  onChangeLang,
  bootstrap,
  onSessionChange,
  onGoogleSignIn,
  onRefreshBootstrap,
  onBackHome,
}: AdminAuthGateProps) {
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

  const brandName = bootstrap.siteSettings?.brandName?.trim() || 'Tazdeed';
  const isClaimMode = !bootstrap.isAdminClaimed;

  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setLockoutSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutSeconds]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutSeconds > 0) return;
    setAuthError(null);

    if (isClaimMode) {
      if (passcode.trim().length < 8) {
        setAuthError('Admin passcode must be at least 8 characters.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setAuthError('Passcode and confirmation do not match.');
        return;
      }
    }

    setLoading(true);
    try {
      if (isClaimMode) {
        const res = await tazdeedApi.claimAdmin(passcode);
        await onRefreshBootstrap();
        onSessionChange(res.session);
        setPasscode('');
        setConfirmPasscode('');
        return;
      }

      const res = await tazdeedApi.login({
        role: 'admin',
        passcode,
      });
      onSessionChange(res.session);
      setPasscode('');
    } catch (err) {
      if (err instanceof ApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        setLockoutSeconds(err.retryAfterSeconds);
      }
      setAuthError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAdminSignIn = async () => {
    if (lockoutSeconds > 0) return;
    setAuthError(null);
    setLoading(true);
    try {
      const gRes = await onGoogleSignIn();
      if (gRes?.token) {
        const res = await tazdeedApi.login({
          role: 'admin',
          googleAccessToken: gRes.token,
        });
        onSessionChange(res.session);
      }
    } catch (err) {
      if (err instanceof ApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        setLockoutSeconds(err.retryAfterSeconds);
      }
      setAuthError(err instanceof Error ? err.message : 'Founder Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1E293B] flex flex-col">
      <header className="bg-white border-b border-[#E6E2D8] px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 min-h-11 text-xs font-medium text-[#475569] hover:text-[#1E1B4B] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Back to {brandName}</span>
        </button>
        <LanguageSwitcher value={lang} onChange={onChangeLang} align="end" />
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-[#E6E2D8] rounded-lg overflow-hidden shadow-xs">
          <div className="h-1.5 w-full bg-[#1E1B4B] flex">
            <div className="w-1/4 h-full bg-[#F59E0B]" />
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <TazdeedLogo size="sm" wordmark={brandName} />
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[#1E1B4B]">
                  <Lock className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <span>/admin</span>
                </span>
              </div>
              <h1 className="font-display text-2xl font-bold text-[#1E1B4B] pt-1">
                {isClaimMode ? 'Initial Admin Setup' : 'Admin Command Access'}
              </h1>
              <p className="text-xs text-[#475569] leading-relaxed">
                {isClaimMode
                  ? 'Set your private Admin passcode (min 8 characters) to claim this workspace, or authenticate with your Founder Google account.'
                  : 'Restricted administrative console. Sign in with your Admin passcode or Founder Google account.'}
              </p>
            </div>

            {lockoutSeconds > 0 && (
              <div className="p-3.5 bg-[#FEF2F2] border border-[#FECACA] rounded-md text-xs text-[#991B1B] flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#B91C1C]" />
                <div className="space-y-0.5">
                  <p className="font-semibold">Temporary Security Lockout Active</p>
                  <p>
                    Repeated failed attempts detected. Try again in{' '}
                    <span className="font-mono font-bold tabular-nums">
                      {formatCountdown(lockoutSeconds)}
                    </span>
                    .
                  </p>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#1E1B4B] mb-1.5">
                  {isClaimMode ? 'Create Admin Passcode (min 8 chars)' : 'Admin Passcode'}
                </label>
                <div className="relative">
                  <input
                    type={showPasscode ? 'text' : 'password'}
                    required
                    minLength={isClaimMode ? 8 : 1}
                    disabled={lockoutSeconds > 0 || loading}
                    autoComplete={isClaimMode ? 'new-password' : 'current-password'}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder={isClaimMode ? 'Choose a strong passcode (8+ chars)' : 'Enter admin passcode'}
                    className="w-full min-h-11 ps-3 pe-10 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B] disabled:bg-[#FAF9F6]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasscode((v) => !v)}
                    aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                    className="absolute inset-y-0 end-0 px-3 text-[#475569] hover:text-[#1E1B4B] cursor-pointer"
                  >
                    {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {isClaimMode && (
                <div>
                  <label className="block text-xs font-medium text-[#1E1B4B] mb-1.5">
                    Confirm Admin Passcode
                  </label>
                  <input
                    type={showPasscode ? 'text' : 'password'}
                    required
                    minLength={8}
                    disabled={lockoutSeconds > 0 || loading}
                    autoComplete="new-password"
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    placeholder="Re-enter passcode"
                    className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading || lockoutSeconds > 0}
                className="w-full min-h-11 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md transition-colors cursor-pointer disabled:opacity-50"
              >
                {loading
                  ? 'Verifying...'
                  : lockoutSeconds > 0
                    ? `Locked (${formatCountdown(lockoutSeconds)})`
                    : isClaimMode
                      ? 'Claim & Enter Admin Hub'
                      : 'Sign in to Admin Hub'}
              </button>

              {authError && lockoutSeconds === 0 && (
                <p className="text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
                  {authError}
                </p>
              )}

              <div className="pt-4 border-t border-[#F3F1EC] flex flex-col items-center gap-2.5">
                <p className="text-[11px] text-[#475569] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <span>Or sign in with Founder Google account</span>
                </p>
                <GoogleSignInButton
                  onClick={handleGoogleAdminSignIn}
                  loading={loading || lockoutSeconds > 0}
                  label="Sign in with Founder Google"
                />
              </div>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
