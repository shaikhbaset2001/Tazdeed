import { useEffect, useState } from 'react';
import { ArrowLeft, LogOut, Menu, ShieldCheck, UserPlus, X } from 'lucide-react';
import { tazdeedApi } from '../services/api';
import type {
  AcademyBootstrapPayload,
  AuthSession,
  LanguageCode,
  PortalStatePayload,
  UserRole,
} from '../types/tazdeed';
import { GoogleSignInButton } from './GoogleSignInButton';
import { LanguageSwitcher } from './LanguageSwitcher';
import { TazdeedLogo } from './TazdeedLogo';
import { AdminPortal } from './portals/AdminPortal';
import { GuardianPortal } from './portals/GuardianPortal';
import { StudentPortal } from './portals/StudentPortal';
import { TeacherPortal } from './portals/TeacherPortal';

interface PortalShellProps {
  lang: LanguageCode;
  onChangeLang: (lang: LanguageCode) => void;
  bootstrap: AcademyBootstrapPayload;
  initialRole?: UserRole;
  session: AuthSession | null;
  googleToken: string | null;
  googleEmail: string | null;
  onSessionChange: (session: AuthSession | null) => void;
  onGoogleSignIn: () => Promise<{ email: string; token: string } | null>;
  onGoogleSignOut: () => Promise<void>;
  onRefreshBootstrap: () => Promise<void>;
  onBackHome: () => void;
}

export function PortalShell({
  lang,
  onChangeLang,
  bootstrap,
  initialRole = 'guardian',
  session,
  googleToken,
  googleEmail,
  onSessionChange,
  onGoogleSignIn,
  onGoogleSignOut,
  onRefreshBootstrap,
  onBackHome,
}: PortalShellProps) {
  const [selectedRole, setSelectedRole] = useState<UserRole>(initialRole);
  const [personas, setPersonas] = useState<{
    teachers: Array<{ id: string; name: string; email: string }>;
    students: Array<{ id: string; name: string; email: string }>;
    guardians: Array<{ id: string; name: string; email: string }>;
  }>({ teachers: [], students: [], guardians: [] });
  const [selectedActorId, setSelectedActorId] = useState('');
  const [fallbackEmail, setFallbackEmail] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [guardianSignupMode, setGuardianSignupMode] = useState(false);
  const [newGuardianName, setNewGuardianName] = useState('');
  const [newGuardianEmail, setNewGuardianEmail] = useState('');
  const [newGuardianWhatsapp, setNewGuardianWhatsapp] = useState('');
  const [portalState, setPortalState] = useState<PortalStatePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const brandName = bootstrap.siteSettings?.brandName?.trim() || 'Tazdeed';

  useEffect(() => {
    setSelectedRole(initialRole);
  }, [initialRole]);

  useEffect(() => {
    tazdeedApi
      .getPersonas()
      .then((p) => {
        setPersonas(p);
      })
      .catch(() => {});
  }, [bootstrap.teachers.length]);

  useEffect(() => {
    if (selectedRole === 'teacher') {
      setSelectedActorId(personas.teachers[0]?.id || '');
    } else if (selectedRole === 'student') {
      setSelectedActorId(personas.students[0]?.id || '');
    } else if (selectedRole === 'guardian') {
      setSelectedActorId(personas.guardians[0]?.id || '');
    }
  }, [selectedRole, personas]);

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
    if (session?.token) {
      void loadPortalState(session.token);
    } else {
      setPortalState(null);
    }
  }, [session?.token]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setLoading(true);
    try {
      if (selectedRole === 'admin' && !bootstrap.isAdminClaimed) {
        const res = await tazdeedApi.claimAdmin(adminPasscode);
        await onRefreshBootstrap();
        onSessionChange(res.session);
        setAdminPasscode('');
        return;
      }

      if (selectedRole === 'guardian' && guardianSignupMode) {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
        const res = await tazdeedApi.registerGuardian({
          fullName: newGuardianName,
          email: newGuardianEmail,
          whatsapp: newGuardianWhatsapp,
          timezone: tz,
        });
        onSessionChange(res.session);
        return;
      }

      const res = await tazdeedApi.login({
        role: selectedRole,
        actorId: selectedRole === 'admin' ? undefined : selectedActorId || undefined,
        email: selectedRole === 'admin' ? undefined : !selectedActorId ? fallbackEmail.trim() : undefined,
        passcode: selectedRole === 'admin' ? adminPasscode : undefined,
      });
      onSessionChange(res.session);
      setAdminPasscode('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAdminSignIn = async () => {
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
      setAuthError(err instanceof Error ? err.message : 'Google Admin sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  // ── Unauthenticated Role Portal Sign-In Gate ────────────────────────────────
  if (!session) {
    const roleAccounts =
      selectedRole === 'teacher'
        ? personas.teachers
        : selectedRole === 'guardian'
          ? personas.guardians
          : personas.students;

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
                Sign in to your Portal
              </h1>
              <p className="text-xs text-[#475569] leading-relaxed">
                Select your role below. Sessions use server-verified Bearer tokens held strictly in memory.
              </p>
            </div>

            {/* 4-Role Selector */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-[#F3F1EC] rounded-md">
              {(['student', 'guardian', 'teacher', 'admin'] as UserRole[]).map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => {
                    setSelectedRole(role);
                    setAuthError(null);
                    setGuardianSignupMode(false);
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

            <form onSubmit={handleLoginSubmit} className="space-y-4">
              {selectedRole === 'admin' ? (
                <div className="space-y-4">
                  <div className="p-3.5 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md text-xs text-[#475569] flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-[#1E1B4B] shrink-0 mt-0.5" />
                    <span>
                      {!bootstrap.isAdminClaimed
                        ? 'First-run Admin setup: Choose an Admin passcode (min 6 characters) to lock and claim your Tazdeed Admin workspace, or sign in with your Founder Google account.'
                        : 'Enter your Admin passcode or sign in with your Founder Google account.'}
                    </span>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1E1B4B] mb-1.5">
                      {!bootstrap.isAdminClaimed ? 'Create Admin Passcode' : 'Admin Passcode'}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={adminPasscode}
                      onChange={(e) => setAdminPasscode(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-11 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {loading
                      ? 'Verifying...'
                      : !bootstrap.isAdminClaimed
                        ? 'Claim & Enter Admin Hub'
                        : 'Sign in as Admin'}
                  </button>

                  <div className="pt-3 border-t border-[#F3F1EC] flex flex-col items-center gap-2">
                    <p className="text-[11px] text-[#475569]">Or connect Founder Google Workspace directly</p>
                    <GoogleSignInButton
                      onClick={handleGoogleAdminSignIn}
                      loading={loading}
                      label="Sign in with Google (Admin + Workspace)"
                    />
                  </div>
                </div>
              ) : selectedRole === 'guardian' && guardianSignupMode ? (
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
                      className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1E1B4B] mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={newGuardianEmail}
                      onChange={(e) => setNewGuardianEmail(e.target.value)}
                      placeholder="parent@example.com"
                      className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md"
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
                      className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-11 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50"
                  >
                    Create Family Account &amp; Add Children
                  </button>
                  <button
                    type="button"
                    onClick={() => setGuardianSignupMode(false)}
                    className="w-full min-h-10 text-xs text-[#475569] hover:text-[#1E1B4B] cursor-pointer"
                  >
                    Back to Guardian sign-in
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {roleAccounts.length > 0 ? (
                    <div>
                      <label className="block text-xs font-medium text-[#1E1B4B] mb-1.5">
                        Select {selectedRole} account
                      </label>
                      <select
                        value={selectedActorId}
                        onChange={(e) => setSelectedActorId(e.target.value)}
                        className="w-full min-h-11 px-3 py-2 text-sm bg-[#FAF9F6] text-[#1E293B] border border-[#E6E2D8] rounded-md"
                      >
                        {roleAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name} ({acc.email})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="p-3.5 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md text-xs text-[#475569] leading-relaxed">
                        No {selectedRole} accounts exist in the database yet.{' '}
                        {selectedRole === 'guardian'
                          ? 'Register a new Guardian family account below to get started immediately.'
                          : selectedRole === 'teacher'
                            ? 'Create Teacher profiles from the Admin Portal first.'
                            : 'Enroll a student via the public Trial form or Admin Portal first.'}
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#1E1B4B] mb-1">
                          Sign in by registered email (optional)
                        </label>
                        <input
                          type="email"
                          value={fallbackEmail}
                          onChange={(e) => setFallbackEmail(e.target.value)}
                          placeholder="name@example.com"
                          className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md"
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading || (!selectedActorId && !fallbackEmail.trim())}
                    className="w-full min-h-11 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50"
                  >
                    {loading ? 'Signing in...' : `Enter ${selectedRole} Portal`}
                  </button>

                  {selectedRole === 'guardian' && (
                    <button
                      type="button"
                      onClick={() => setGuardianSignupMode(true)}
                      className="w-full min-h-11 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-[#1E1B4B] bg-[#FAF9F6] border border-[#E6E2D8] rounded-md hover:border-[#1E1B4B] cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4 text-[#F59E0B]" />
                      <span>New Guardian? Register &amp; Add Children</span>
                    </button>
                  )}
                </div>
              )}

              {authError && (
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
            {session.role}
          </span>
        </div>

        <div className="p-3.5 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md space-y-0.5">
          <p className="text-xs font-semibold text-[#1E1B4B] truncate">{session.displayName}</p>
          <p className="text-[11px] text-[#475569] truncate">{session.email}</p>
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-medium text-[#5C4033]">Interface Language (21)</p>
          <LanguageSwitcher value={lang} onChange={onChangeLang} align="start" fullWidth />
        </div>
      </div>

      <div className="space-y-2 pt-4 border-t border-[#F3F1EC]">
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
          <span>Switch Role / Sign Out</span>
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
              <span className="capitalize font-medium text-[#1E293B]">{session.role} Portal</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] text-[#5C4033] font-mono hidden sm:inline">
              {bootstrap.dataSource === 'supabase' ? 'Supabase Live' : 'Local Store'}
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
              {session.role === 'student' && (
                <StudentPortal
                  token={session.token}
                  lang={lang}
                  courses={bootstrap.courses}
                  teachers={bootstrap.teachers}
                  state={portalState}
                  onRefresh={() => loadPortalState(session.token)}
                />
              )}
              {session.role === 'guardian' && (
                <GuardianPortal
                  token={session.token}
                  lang={lang}
                  courses={bootstrap.courses}
                  packages={bootstrap.packages}
                  teachers={bootstrap.teachers}
                  state={portalState}
                  onRefresh={() => loadPortalState(session.token)}
                />
              )}
              {session.role === 'teacher' && (
                <TeacherPortal
                  token={session.token}
                  teacherId={session.actorId}
                  lang={lang}
                  courses={bootstrap.courses}
                  packages={bootstrap.packages}
                  teachers={bootstrap.teachers}
                  state={portalState}
                  onRefresh={() => loadPortalState(session.token)}
                  onRefreshBootstrap={onRefreshBootstrap}
                />
              )}
              {session.role === 'admin' && (
                <AdminPortal
                  token={session.token}
                  lang={lang}
                  bootstrap={bootstrap}
                  state={portalState}
                  googleToken={googleToken}
                  googleEmail={googleEmail}
                  onGoogleSignIn={async () => {
                    await onGoogleSignIn();
                  }}
                  onGoogleSignOut={onGoogleSignOut}
                  onRefresh={() => loadPortalState(session.token)}
                  onRefreshBootstrap={onRefreshBootstrap}
                />
              )}
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}
