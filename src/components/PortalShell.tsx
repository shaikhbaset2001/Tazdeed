import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Menu,
  ShieldAlert,
  UserPlus,
  X,
} from 'lucide-react';
import { ApiError, tazdeedApi } from '../services/api';
import type {
  AcademyBootstrapPayload,
  AuthSession,
  LanguageCode,
  PortalRole,
  PortalStatePayload,
} from '../types/tazdeed';
import { AdminAuthGate } from './AdminAuthGate';
import { ChangePasswordModal } from './ChangePasswordModal';
import { LanguageSwitcher } from './LanguageSwitcher';
import { TazdeedLogo } from './TazdeedLogo';
import { AdminPortal } from './portals/AdminPortal';
import { GuardianPortal } from './portals/GuardianPortal';
import { StudentPortal } from './portals/StudentPortal';
import { TeacherPortal } from './portals/TeacherPortal';

interface PortalShellProps {
  mode: 'portal' | 'admin';
  lang: LanguageCode;
  onChangeLang: (lang: LanguageCode) => void;
  bootstrap: AcademyBootstrapPayload;
  initialRole?: PortalRole;
  session: AuthSession | null;
  googleToken: string | null;
  googleEmail: string | null;
  onSessionChange: (session: AuthSession | null) => void;
  onSelectRoleRoute?: (role: PortalRole) => void;
  onGoogleSignIn: () => Promise<{ email: string; token: string } | null>;
  onGoogleSignOut: () => Promise<void>;
  onRefreshBootstrap: () => Promise<void>;
  onBackHome: () => void;
}

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function PortalShell({
  mode,
  lang,
  onChangeLang,
  bootstrap,
  initialRole = 'guardian',
  session,
  googleToken,
  googleEmail,
  onSessionChange,
  onSelectRoleRoute,
  onGoogleSignIn,
  onGoogleSignOut,
  onRefreshBootstrap,
  onBackHome,
}: PortalShellProps) {
  const [selectedRole, setSelectedRole] = useState<PortalRole>(initialRole);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Guardian registration fields
  const [guardianSignupMode, setGuardianSignupMode] = useState(false);
  const [newGuardianName, setNewGuardianName] = useState('');
  const [newGuardianEmail, setNewGuardianEmail] = useState('');
  const [newGuardianWhatsapp, setNewGuardianWhatsapp] = useState('');
  const [newGuardianPassword, setNewGuardianPassword] = useState('');
  const [newGuardianConfirm, setNewGuardianConfirm] = useState('');

  const [portalState, setPortalState] = useState<PortalStatePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [changePwOpen, setChangePwOpen] = useState(false);

  const brandName = bootstrap.siteSettings?.brandName?.trim() || 'Tazdeed';

  // Isolate admin and non-admin sessions by route zone
  const activeSession =
    mode === 'admin'
      ? session?.role === 'admin'
        ? session
        : null
      : session && session.role !== 'admin'
        ? session
        : null;

  useEffect(() => {
    setSelectedRole(initialRole);
  }, [initialRole]);

  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setLockoutSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutSeconds]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const loadPortalState = async (activeToken: string) => {
    setLoading(true);
    try {
      const st = await tazdeedApi.getPortalState(activeToken);
      setPortalState(st);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to load portal data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeSession?.token) {
      void loadPortalState(activeSession.token);
    } else {
      setPortalState(null);
    }
  }, [activeSession?.token]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutSeconds > 0) return;
    setAuthError(null);

    if (selectedRole === 'guardian' && guardianSignupMode) {
      if (newGuardianPassword.trim().length < 8) {
        setAuthError('Password must be at least 8 characters.');
        return;
      }
      if (newGuardianPassword !== newGuardianConfirm) {
        setAuthError('Password and confirmation do not match.');
        return;
      }
      setLoading(true);
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
        const res = await tazdeedApi.registerGuardian({
          fullName: newGuardianName,
          email: newGuardianEmail,
          whatsapp: newGuardianWhatsapp,
          timezone: tz,
          password: newGuardianPassword,
        });
        setNewGuardianPassword('');
        setNewGuardianConfirm('');
        onSessionChange(res.session);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to register Guardian account.');
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      const res = await tazdeedApi.login({
        role: selectedRole,
        email: email.trim(),
        password,
      });
      setPassword('');
      onSessionChange(res.session);
    } catch (err) {
      if (err instanceof ApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        setLockoutSeconds(err.retryAfterSeconds);
      }
      setAuthError(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  };

  // ── Dedicated /admin Gate ───────────────────────────────────────────────────
  if (mode === 'admin' && !activeSession) {
    return (
      <AdminAuthGate
        lang={lang}
        onChangeLang={onChangeLang}
        bootstrap={bootstrap}
        onSessionChange={(next) => onSessionChange(next)}
        onBackHome={onBackHome}
      />
    );
  }

  // ── Public 3-Role Portal Sign-In Gate (/portal/*) ───────────────────────────
  if (!activeSession) {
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
          <div className="w-full max-w-lg bg-white border border-[#E6E2D8] rounded-lg p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <TazdeedLogo size="sm" wordmark={brandName} />
              <h1 className="font-display text-2xl font-bold text-[#1E1B4B] pt-1">
                {selectedRole === 'guardian' && guardianSignupMode
                  ? 'Create Family Account'
                  : 'Sign in to your Portal'}
              </h1>
              <p className="text-xs text-[#475569] leading-relaxed">
                {selectedRole === 'guardian' && guardianSignupMode
                  ? 'Register as a parent or guardian with a private password to add children and book 1-on-1 classes.'
                  : 'Choose your academy role and sign in with your registered email and password.'}
              </p>
            </div>

            {/* 3-Role Public Selector (Student | Guardian | Teacher — Admin strictly excluded) */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#F3F1EC] rounded-md">
              {(['student', 'guardian', 'teacher'] as PortalRole[]).map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => {
                    setSelectedRole(role);
                    setAuthError(null);
                    setGuardianSignupMode(false);
                    onSelectRoleRoute?.(role);
                  }}
                  className={`min-h-10 py-2 text-xs font-medium rounded capitalize transition-colors cursor-pointer ${
                    selectedRole === role
                      ? 'bg-white text-[#1E1B4B] font-semibold shadow-xs'
                      : 'text-[#475569] hover:text-[#1E1B4B]'
                  }`}
                >
                  {role}
                </button>
              ))}
            </div>

            {lockoutSeconds > 0 && (
              <div className="p-3.5 bg-[#FEF2F2] border border-[#FECACA] rounded-md text-xs text-[#991B1B] flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#B91C1C]" />
                <div>
                  <p className="font-semibold">Temporary Sign-In Cooldown</p>
                  <p>
                    Too many failed attempts. Please wait{' '}
                    <span className="font-mono font-bold tabular-nums">
                      {formatCountdown(lockoutSeconds)}
                    </span>{' '}
                    before trying again.
                  </p>
                </div>
              </div>
            )}

            <form onSubmit={handleLoginSubmit} className="space-y-4">
              {selectedRole === 'guardian' && guardianSignupMode ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-[#1E1B4B] mb-1">
                      Guardian Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={newGuardianName}
                      onChange={(e) => setNewGuardianName(e.target.value)}
                      placeholder="Parent or guardian name"
                      className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1E1B4B] mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={newGuardianEmail}
                      onChange={(e) => setNewGuardianEmail(e.target.value)}
                      placeholder="parent@example.com"
                      className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1E1B4B] mb-1">
                      WhatsApp Number
                    </label>
                    <input
                      type="tel"
                      value={newGuardianWhatsapp}
                      onChange={(e) => setNewGuardianWhatsapp(e.target.value)}
                      placeholder="+880 / +44 / +1..."
                      className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1E1B4B] mb-1">
                      Create Password (min 8 characters)
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={newGuardianPassword}
                        onChange={(e) => setNewGuardianPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        className="w-full min-h-11 ps-3 pe-10 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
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
                  <div>
                    <label className="block text-xs font-medium text-[#1E1B4B] mb-1">
                      Confirm Password
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={newGuardianConfirm}
                      onChange={(e) => setNewGuardianConfirm(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-11 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50"
                  >
                    {loading ? 'Creating Account...' : 'Create Family Account & Add Children'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGuardianSignupMode(false);
                      setAuthError(null);
                    }}
                    className="w-full min-h-10 text-xs text-[#475569] hover:text-[#1E1B4B] cursor-pointer"
                  >
                    Already registered? Sign in to Guardian Portal
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#1E1B4B] mb-1.5">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      disabled={lockoutSeconds > 0 || loading}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={
                        selectedRole === 'teacher'
                          ? 'instructor@tazdeed.com'
                          : selectedRole === 'student'
                            ? 'student@example.com'
                            : 'parent@example.com'
                      }
                      className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B] disabled:bg-[#FAF9F6]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#1E1B4B] mb-1.5">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        disabled={lockoutSeconds > 0 || loading}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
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

                  <p className="text-[11px] text-[#475569] leading-relaxed">
                    {selectedRole === 'student'
                      ? 'Student credentials are created by your parent/guardian or academy coordinator.'
                      : selectedRole === 'teacher'
                        ? 'Instructor credentials are issued upon faculty onboarding.'
                        : 'Sign in with your family account email and password, or register a new Guardian account below.'}
                  </p>

                  <button
                    type="submit"
                    disabled={loading || lockoutSeconds > 0 || !email.trim() || !password}
                    className="w-full min-h-11 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50 capitalize"
                  >
                    {loading
                      ? 'Signing in...'
                      : lockoutSeconds > 0
                        ? `Locked (${formatCountdown(lockoutSeconds)})`
                        : `Sign in to ${selectedRole} Portal`}
                  </button>

                  {selectedRole === 'guardian' && (
                    <button
                      type="button"
                      onClick={() => {
                        setGuardianSignupMode(true);
                        setAuthError(null);
                      }}
                      className="w-full min-h-11 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-[#1E1B4B] bg-[#FAF9F6] border border-[#E6E2D8] rounded-md hover:border-[#1E1B4B] cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4 text-[#F59E0B]" />
                      <span>New Guardian? Register &amp; Add Children</span>
                    </button>
                  )}
                </div>
              )}

              {authError && lockoutSeconds === 0 && (
                <p className="text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
                  {authError}
                </p>
              )}
            </form>
          </div>
        </main>
      </div>
    );
  }

  const sidebarContent = (
    <>
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              onBackHome();
            }}
            className="cursor-pointer focus:outline-none"
          >
            <TazdeedLogo size="sm" wordmark={brandName} />
          </button>
          <span className="text-[11px] font-mono uppercase font-semibold text-[#D97706]">
            {activeSession.role}
          </span>
        </div>

        <div className="p-3.5 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md space-y-0.5">
          <p className="text-xs font-semibold text-[#1E1B4B] truncate">{activeSession.displayName}</p>
          <p className="text-[11px] text-[#475569] truncate">{activeSession.email}</p>
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-medium text-[#5C4033]">Interface Language (21)</p>
          <LanguageSwitcher value={lang} onChange={onChangeLang} align="start" fullWidth />
        </div>
      </div>

      <div className="space-y-2 pt-4 border-t border-[#F3F1EC]">
        {activeSession.role !== 'admin' && (
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              setChangePwOpen(true);
            }}
            className="w-full min-h-11 flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#1E1B4B] hover:bg-[#FAF9F6] rounded-md cursor-pointer"
          >
            <KeyRound className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <span>Change Password</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setDrawerOpen(false);
            onBackHome();
          }}
          className="w-full min-h-11 flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#475569] hover:text-[#1E1B4B] rounded-md hover:bg-[#FAF9F6] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Public Website</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setDrawerOpen(false);
            onSessionChange(null);
          }}
          className="w-full min-h-11 flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>{activeSession.role === 'admin' ? 'Sign Out Admin' : 'Switch Role / Sign Out'}</span>
        </button>
      </div>
    </>
  );

  // ── Authenticated Role LMS Workspace ────────────────────────────────────────
  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1E293B] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 bg-white border-e border-[#E6E2D8] p-5 flex-col justify-between gap-6 shrink-0 no-print">
        {sidebarContent}
      </aside>

      {/* Mobile / Tablet Slide-Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Portal navigation drawer"
        >
          <button
            type="button"
            aria-label="Close portal drawer backdrop"
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-[#1E1B4B]/45 cursor-pointer"
          />
          <aside className="fixed inset-y-0 start-0 w-72 max-w-[86vw] bg-white border-e border-[#E6E2D8] shadow-2xl p-5 flex flex-col justify-between gap-6 overflow-y-auto">
            <div className="flex items-center justify-end -mb-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close portal menu"
                className="inline-flex items-center justify-center w-11 h-11 rounded-md text-[#475569] hover:text-[#1E1B4B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-[#E6E2D8] px-4 sm:px-6 h-16 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open portal menu"
              className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-md border border-[#E6E2D8] bg-[#FAF9F6] text-[#1E1B4B] shrink-0 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs text-[#475569] truncate">
              <span className="font-semibold text-[#1E1B4B]">{brandName}</span>
              <span className="mx-1.5 text-[#F59E0B]">/</span>
              <span className="capitalize font-medium text-[#1E293B]">
                {activeSession.role === 'admin' ? 'Admin Command Hub' : `${activeSession.role} Portal`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] text-[#5C4033] font-mono hidden sm:inline">
              {bootstrap.dataSource === 'google-sheet-primary'
                ? bootstrap.hasSupabaseConfig
                  ? 'Sheet + Drive · Supabase Cache'
                  : 'Google Sheet + Drive'
                : bootstrap.dataSource === 'supabase-cache'
                  ? 'Supabase Public Cache'
                  : 'Local Preview'}
            </span>
            <button
              type="button"
              onClick={() => onSessionChange(null)}
              className="lg:hidden inline-flex items-center justify-center min-h-10 px-3 text-xs font-medium text-[#B91C1C] border border-[#E6E2D8] rounded-md cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          {loading && !portalState ? (
            <div className="space-y-4">
              <div className="h-24 bg-[#F3F1EC] rounded-lg animate-pulse" />
              <div className="h-64 bg-[#F3F1EC] rounded-lg animate-pulse" />
            </div>
          ) : portalState ? (
            <>
              {activeSession.role === 'student' && (
                <StudentPortal
                  token={activeSession.token}
                  lang={lang}
                  courses={bootstrap.courses}
                  teachers={bootstrap.teachers}
                  state={portalState}
                  onRefresh={() => loadPortalState(activeSession.token)}
                />
              )}
              {activeSession.role === 'guardian' && (
                <GuardianPortal
                  token={activeSession.token}
                  lang={lang}
                  courses={bootstrap.courses}
                  packages={bootstrap.packages}
                  teachers={bootstrap.teachers}
                  state={portalState}
                  onRefresh={() => loadPortalState(activeSession.token)}
                />
              )}
              {activeSession.role === 'teacher' && (
                <TeacherPortal
                  token={activeSession.token}
                  teacherId={activeSession.actorId}
                  lang={lang}
                  courses={bootstrap.courses}
                  packages={bootstrap.packages}
                  teachers={bootstrap.teachers}
                  state={portalState}
                  onRefresh={() => loadPortalState(activeSession.token)}
                  onRefreshBootstrap={onRefreshBootstrap}
                />
              )}
              {activeSession.role === 'admin' && (
                <AdminPortal
                  token={activeSession.token}
                  adminEmail={activeSession.email}
                  lang={lang}
                  bootstrap={bootstrap}
                  state={portalState}
                  googleToken={googleToken}
                  googleEmail={googleEmail}
                  onGoogleSignIn={async () => {
                    await onGoogleSignIn();
                  }}
                  onGoogleSignOut={onGoogleSignOut}
                  onRefresh={() => loadPortalState(activeSession.token)}
                  onRefreshBootstrap={onRefreshBootstrap}
                />
              )}
            </>
          ) : null}
        </main>
      </div>

      {activeSession.role !== 'admin' && (
        <ChangePasswordModal
          open={changePwOpen}
          token={activeSession.token}
          userEmail={activeSession.email}
          onClose={() => setChangePwOpen(false)}
        />
      )}
    </div>
  );
}
