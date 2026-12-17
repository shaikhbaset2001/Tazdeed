import { useEffect, useState } from 'react';
import { ArrowLeft, LogOut, ShieldCheck, UserPlus } from 'lucide-react';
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
  const [adminPasscode, setAdminPasscode] = useState('');
  const [guardianSignupMode, setGuardianSignupMode] = useState(false);
  const [newGuardianName, setNewGuardianName] = useState('');
  const [newGuardianEmail, setNewGuardianEmail] = useState('');
  const [newGuardianWhatsapp, setNewGuardianWhatsapp] = useState('');
  const [portalState, setPortalState] = useState<PortalStatePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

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
  }, []);

  useEffect(() => {
    if (selectedRole === 'teacher' && personas.teachers[0]) setSelectedActorId(personas.teachers[0].id);
    if (selectedRole === 'student' && personas.students[0]) setSelectedActorId(personas.students[0].id);
    if (selectedRole === 'guardian' && personas.guardians[0]) setSelectedActorId(personas.guardians[0].id);
  }, [selectedRole, personas]);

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
        actorId: selectedRole === 'admin' ? undefined : selectedActorId,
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
    return (
      <div className="min-h-screen bg-[#FAF8F3] text-[#15221D] flex flex-col">
        <header className="bg-white border-b border-[#E5E1D6] px-6 py-4 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 text-xs font-medium text-[#52635C] hover:text-[#0F4C3A] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Tazdeed.com</span>
          </button>
          <LanguageSwitcher value={lang} onChange={onChangeLang} align="end" />
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-lg bg-white border border-[#E5E1D6] rounded-lg p-8 space-y-6">
            <div className="space-y-1.5">
              <p className="text-xs text-[#B08D57] font-medium">Tazdeed LMS · 4 Dedicated Roles</p>
              <h1 className="font-display text-2xl font-semibold text-[#15221D]">
                Sign in to your Academy Portal
              </h1>
              <p className="text-xs text-[#52635C]">
                Select your role below. Sessions use server-verified Bearer tokens held strictly in memory.
              </p>
            </div>

            {/* 4-Role Selector */}
            <div className="grid grid-cols-4 gap-1 p-1 bg-[#F2EFE7] rounded-md">
              {(['student', 'guardian', 'teacher', 'admin'] as UserRole[]).map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => {
                    setSelectedRole(role);
                    setAuthError(null);
                    setGuardianSignupMode(false);
                  }}
                  className={`py-2 text-xs font-medium rounded capitalize transition-colors cursor-pointer ${
                    selectedRole === role
                      ? 'bg-white text-[#0F4C3A] shadow-xs'
                      : 'text-[#52635C] hover:text-[#15221D]'
                  }`}
                >
                  {role}
                </button>
              ))}
            </div>

            <form onSubmit={handleLoginSubmit} className="space-y-4">
              {selectedRole === 'admin' ? (
                <div className="space-y-4">
                  <div className="p-3.5 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md text-xs text-[#52635C] flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-[#0F4C3A] shrink-0 mt-0.5" />
                    <span>
                      {!bootstrap.isAdminClaimed
                        ? 'First-run Admin setup: Choose an Admin passcode (min 6 characters) to lock and claim your Tazdeed Admin workspace, or sign in with your Founder Google account.'
                        : 'Enter your Admin passcode or sign in with your Founder Google account.'}
                    </span>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#15221D] mb-1">
                      {!bootstrap.isAdminClaimed ? 'Create Admin Passcode' : 'Admin Passcode'}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={adminPasscode}
                      onChange={(e) => setAdminPasscode(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E5E1D6] rounded-md focus:outline-none focus:border-[#0F4C3A]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer disabled:opacity-50"
                  >
                    {loading
                      ? 'Verifying...'
                      : !bootstrap.isAdminClaimed
                        ? 'Claim & Enter Admin Hub'
                        : 'Sign in as Admin'}
                  </button>

                  <div className="pt-2 border-t border-[#F2EFE7] flex flex-col items-center gap-2">
                    <p className="text-[11px] text-[#52635C]">Or connect Founder Google Workspace directly</p>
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
                    <label className="block text-xs font-medium text-[#15221D] mb-1">
                      Guardian Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={newGuardianName}
                      onChange={(e) => setNewGuardianName(e.target.value)}
                      placeholder="e.g., Sarah Rahman"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E5E1D6] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#15221D] mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={newGuardianEmail}
                      onChange={(e) => setNewGuardianEmail(e.target.value)}
                      placeholder="parent@example.com"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E5E1D6] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#15221D] mb-1">
                      WhatsApp Number
                    </label>
                    <input
                      type="tel"
                      value={newGuardianWhatsapp}
                      onChange={(e) => setNewGuardianWhatsapp(e.target.value)}
                      placeholder="+44 7700 900123"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E5E1D6] rounded-md"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer"
                  >
                    Create Family Account &amp; Add Children
                  </button>
                  <button
                    type="button"
                    onClick={() => setGuardianSignupMode(false)}
                    className="w-full text-xs text-[#52635C] hover:text-[#15221D] cursor-pointer"
                  >
                    Back to existing Guardian sign-in
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#15221D] mb-1">
                      Select {selectedRole} account
                    </label>
                    <select
                      value={selectedActorId}
                      onChange={(e) => setSelectedActorId(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5E1D6] rounded-md"
                    >
                      {(selectedRole === 'teacher'
                        ? personas.teachers
                        : selectedRole === 'guardian'
                          ? personas.guardians
                          : personas.students
                      ).map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({acc.email})
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={loading || !selectedActorId}
                    className="w-full py-2.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer disabled:opacity-50"
                  >
                    {loading ? 'Signing in...' : `Enter ${selectedRole} Portal`}
                  </button>

                  {selectedRole === 'guardian' && (
                    <button
                      type="button"
                      onClick={() => setGuardianSignupMode(true)}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-[#0F4C3A] border border-[#E5E1D6] rounded-md hover:border-[#0F4C3A] cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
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

  // ── Authenticated Role LMS Workspace ────────────────────────────────────────
  return (
    <div className="min-h-screen bg-[#FAF8F3] text-[#15221D] flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="w-full lg:w-64 bg-white border-b lg:border-b-0 lg:border-e border-[#E5E1D6] p-5 flex flex-col justify-between gap-6 shrink-0 no-print">
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onBackHome}
              className="font-display text-2xl font-bold text-[#15221D] cursor-pointer"
            >
              Tazdeed
            </button>
            <span className="text-xs font-mono uppercase text-[#B08D57]">{session.role}</span>
          </div>

          <div className="p-3.5 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md space-y-0.5">
            <p className="text-xs font-semibold text-[#15221D] truncate">{session.displayName}</p>
            <p className="text-[11px] text-[#52635C] truncate">{session.email}</p>
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-medium text-[#52635C]">Interface Language (21)</p>
            <LanguageSwitcher value={lang} onChange={onChangeLang} align="start" />
          </div>
        </div>

        <div className="space-y-2 pt-4 border-t border-[#F2EFE7]">
          <button
            type="button"
            onClick={onBackHome}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#52635C] hover:text-[#15221D] rounded-md hover:bg-[#FAF8F3] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Public Academy Site</span>
          </button>
          <button
            type="button"
            onClick={() => onSessionChange(null)}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Switch Role / Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-[#E5E1D6] px-6 py-4 flex items-center justify-between gap-4 no-print">
          <div className="text-xs text-[#52635C]">
            <span>Tazdeed LMS</span>
            <span className="mx-2">/</span>
            <span className="capitalize font-semibold text-[#15221D]">{session.role} Portal</span>
          </div>
          <p className="text-xs text-[#52635C] font-mono hidden sm:block">
            {bootstrap.dataSource === 'supabase' ? 'Supabase Live' : 'Local Preview'}
          </p>
        </header>

        <main className="flex-1 p-6 max-w-6xl w-full mx-auto">
          {loading && !portalState ? (
            <div className="space-y-4">
              <div className="h-24 bg-[#F2EFE7] rounded-lg animate-pulse" />
              <div className="h-64 bg-[#F2EFE7] rounded-lg animate-pulse" />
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
