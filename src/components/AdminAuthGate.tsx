import { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldAlert } from 'lucide-react';
import { ApiError, tazdeedApi } from '../services/api';
import type { AcademyBootstrapPayload, AuthSession, LanguageCode } from '../types/tazdeed';
import { LanguageSwitcher } from './LanguageSwitcher';
import { TazdeedLogo } from './TazdeedLogo';

interface AdminAuthGateProps {
  lang: LanguageCode;
  onChangeLang: (lang: LanguageCode) => void;
  bootstrap: AcademyBootstrapPayload;
  onSessionChange: (session: AuthSession) => void;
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
  onBackHome,
}: AdminAuthGateProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

  const brandName = bootstrap.siteSettings?.brandName?.trim() || 'Tazdeed';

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

    if (!email.trim() || !password.trim()) {
      setAuthError('Enter your admin email and password.');
      return;
    }

    setLoading(true);
    try {
      const res = await tazdeedApi.login({
        role: 'admin',
        email: email.trim(),
        password,
      });
      onSessionChange(res.session);
      setPassword('');
    } catch (err) {
      if (err instanceof ApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        setLockoutSeconds(err.retryAfterSeconds);
      }
      setAuthError(err instanceof Error ? err.message : 'Admin authentication failed.');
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
          className="inline-flex items-center gap-2 min-h-11 text-xs font-medium text-[#475569] hover:text-[#1E1B4B] cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Back to {brandName}</span>
        </button>
        <LanguageSwitcher value={lang} onChange={onChangeLang} align="end" />
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-[#E6E2D8] rounded-lg overflow-hidden">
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
                Admin Sign In
              </h1>
              <p className="text-xs text-[#475569] leading-relaxed">
                Sign in with your administrator email and password configured in Vercel environment variables.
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
                <label
                  htmlFor="admin-email"
                  className="block text-xs font-medium text-[#1E1B4B] mb-1.5"
                >
                  Admin Email
                </label>
                <input
                  id="admin-email"
                  type="email"
                  required
                  disabled={lockoutSeconds > 0 || loading}
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@tazdeed.com"
                  className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B] disabled:bg-[#FAF9F6]"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-xs font-medium text-[#1E1B4B] mb-1.5"
                >
                  Admin Password
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    disabled={lockoutSeconds > 0 || loading}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter admin password"
                    className="w-full min-h-11 ps-3 pe-10 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B] disabled:bg-[#FAF9F6]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 end-0 px-3 text-[#475569] hover:text-[#1E1B4B] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || lockoutSeconds > 0}
                className="w-full min-h-11 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md transition-colors cursor-pointer disabled:opacity-50"
              >
                {loading
                  ? 'Verifying...'
                  : lockoutSeconds > 0
                    ? `Locked (${formatCountdown(lockoutSeconds)})`
                    : 'Sign in to Admin Hub'}
              </button>

              {authError && lockoutSeconds === 0 && (
                <p className="text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2 leading-relaxed">
                  {authError}
                </p>
              )}
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
