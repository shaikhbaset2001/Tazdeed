import { useCallback, useEffect, useState } from 'react';
import { OnboardingWizard } from './components/OnboardingWizard';
import { PortalShell } from './components/PortalShell';
import { PublicAcademy } from './components/PublicAcademy';
import { TazdeedLogo } from './components/TazdeedLogo';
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
      setBootError(err instanceof Error ? err.message : 'Unable to load Tazdeed data.');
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
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-[#E6E2D8] rounded-lg p-6 text-center space-y-4">
          <div className="flex justify-center">
            <TazdeedLogo size="md" />
          </div>
          <p className="text-sm text-[#B91C1C]">{bootError}</p>
          <button
            type="button"
            onClick={() => void loadBootstrap()}
            className="min-h-11 px-5 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!bootstrap) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
        <div className="w-full max-w-4xl space-y-6">
          <div className="h-10 w-40 bg-[#F3F1EC] rounded animate-pulse" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="h-64 bg-[#F3F1EC] rounded-lg animate-pulse" />
            <div className="h-64 bg-[#F3F1EC] rounded-lg animate-pulse" />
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
        siteSettings={bootstrap.siteSettings}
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
