import { useCallback, useEffect, useState } from 'react';
import { OnboardingWizard } from './components/OnboardingWizard';
import { PortalShell } from './components/PortalShell';
import { PublicAcademy } from './components/PublicAcademy';
import { getLanguageMeta } from './i18n/languages';
import { tazdeedApi } from './services/api';
import {
  initGoogleWorkspaceAuth,
  signInWithGoogleWorkspace,
  signOutGoogleWorkspace,
} from './services/googleWorkspace';
import type {
  AcademyBootstrapPayload,
  AuthSession,
  Course,
  LanguageCode,
  TuitionPackage,
  UserRole,
} from './types/tazdeed';

export default function App() {
  const [lang, setLang] = useState<LanguageCode>('en');
  const [view, setView] = useState<'public' | 'portal'>('public');
  const [portalDefaultRole, setPortalDefaultRole] = useState<UserRole>('guardian');
  const [bootstrap, setBootstrap] = useState<AcademyBootstrapPayload | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  // Strict in-memory auth & Google Workspace token state (never stored in localStorage)
  const [session, setSession] = useState<AuthSession | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [googleEmail, setGoogleEmail] = useState<string | null>(null);

  // Onboarding wizard modal state
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardCourse, setWizardCourse] = useState<Course | undefined>(undefined);
  const [wizardPkg, setWizardPkg] = useState<TuitionPackage | undefined>(undefined);

  // Sync document direction & lang attribute across all 21 languages (including 5 RTL scripts)
  useEffect(() => {
    const meta = getLanguageMeta(lang);
    document.documentElement.lang = meta.code;
    document.documentElement.dir = meta.dir;
  }, [lang]);

  // Listen to Firebase Auth for Google Workspace state
  useEffect(() => {
    const unsub = initGoogleWorkspaceAuth(
      (user, accessToken) => {
        setGoogleToken(accessToken);
        setGoogleEmail(user.email || user.displayName || 'Google User');
      },
      () => {
        setGoogleToken(null);
        setGoogleEmail(null);
      }
    );
    return unsub;
  }, []);

  const loadBootstrap = useCallback(async () => {
    try {
      const data = await tazdeedApi.getBootstrap();
      setBootstrap(data);
      setBootError(null);
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to load Tazdeed academy data.');
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  const handleGoogleSignIn = async () => {
    const result = await signInWithGoogleWorkspace();
    setGoogleToken(result.accessToken);
    setGoogleEmail(result.user.email || result.user.displayName || 'Google User');
    return { email: result.user.email || '', token: result.accessToken };
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogleWorkspace();
    setGoogleToken(null);
    setGoogleEmail(null);
  };

  if (bootError) {
    return (
      <div className="min-h-screen bg-[#FAF8F3] flex items-center justify-center p-6">
        <div className="max-w-md bg-white border border-[#E5E1D6] rounded-lg p-6 text-center space-y-3">
          <h1 className="font-display text-xl font-semibold text-[#15221D]">Tazdeed Academy</h1>
          <p className="text-sm text-[#B91C1C]">{bootError}</p>
          <button
            type="button"
            onClick={() => void loadBootstrap()}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] rounded-md cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!bootstrap) {
    return (
      <div className="min-h-screen bg-[#FAF8F3] flex items-center justify-center p-6">
        <div className="w-full max-w-4xl space-y-6">
          <div className="h-10 w-40 bg-[#F2EFE7] rounded animate-pulse" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="h-64 bg-[#F2EFE7] rounded-lg animate-pulse" />
            <div className="h-64 bg-[#F2EFE7] rounded-lg animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (view === 'portal') {
    return (
      <PortalShell
        lang={lang}
        onChangeLang={setLang}
        bootstrap={bootstrap}
        initialRole={portalDefaultRole}
        session={session}
        googleToken={googleToken}
        googleEmail={googleEmail}
        onSessionChange={setSession}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleSignOut={handleGoogleSignOut}
        onRefreshBootstrap={loadBootstrap}
        onBackHome={() => setView('public')}
      />
    );
  }

  return (
    <>
      <PublicAcademy
        lang={lang}
        onChangeLang={setLang}
        courses={bootstrap.courses}
        packages={bootstrap.packages}
        teachers={bootstrap.teachers}
        onStartOnboarding={({ course, pkg }) => {
          setWizardCourse(course);
          setWizardPkg(pkg);
          setWizardOpen(true);
        }}
        onOpenPortal={(role) => {
          if (role) setPortalDefaultRole(role);
          setView('portal');
        }}
      />

      <OnboardingWizard
        open={wizardOpen}
        lang={lang}
        courses={bootstrap.courses}
        packages={bootstrap.packages}
        initialCourse={wizardCourse}
        initialPackage={wizardPkg}
        onClose={() => setWizardOpen(false)}
      />
    </>
  );
}
