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
  PortalRole,
  TuitionPackage,
} from './types/tazdeed';

type AppRoute =
  | { zone: 'public' }
  | { zone: 'portal'; role: PortalRole }
  | { zone: 'admin' };

function parseAppRoute(pathname: string): { route: AppRoute; needsNormalize: boolean } {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/admin' || clean.startsWith('/admin/')) {
    return { route: { zone: 'admin' }, needsNormalize: clean !== '/admin' };
  }
  if (clean === '/portal/student') {
    return { route: { zone: 'portal', role: 'student' }, needsNormalize: false };
  }
  if (clean === '/portal/guardian') {
    return { route: { zone: 'portal', role: 'guardian' }, needsNormalize: false };
  }
  if (clean === '/portal/teacher') {
    return { route: { zone: 'portal', role: 'teacher' }, needsNormalize: false };
  }
  if (clean === '/portal' || clean === '/login') {
    return { route: { zone: 'portal', role: 'guardian' }, needsNormalize: clean === '/login' };
  }
  if (clean === '/') {
    return { route: { zone: 'public' }, needsNormalize: false };
  }
  return { route: { zone: 'public' }, needsNormalize: true };
}

export default function App() {
  const [lang, setLang] = useState<LanguageCode>('en');
  const [route, setRoute] = useState<AppRoute>(() => parseAppRoute(window.location.pathname).route);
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

  const navigate = useCallback((path: string, replace = false) => {
    const parsed = parseAppRoute(path);
    const targetPath =
      parsed.route.zone === 'admin'
        ? '/admin'
        : parsed.route.zone === 'portal'
          ? `/portal/${parsed.route.role}`
          : '/';
    if (window.location.pathname !== targetPath) {
      if (replace) {
        window.history.replaceState(null, '', targetPath);
      } else {
        window.history.pushState(null, '', targetPath);
      }
    }
    setRoute(parsed.route);
  }, []);

  // Normalize unknown/alias routes on initial mount and sync browser Back/Forward
  useEffect(() => {
    const initial = parseAppRoute(window.location.pathname);
    if (initial.needsNormalize) {
      const normalized =
        initial.route.zone === 'admin'
          ? '/admin'
          : initial.route.zone === 'portal'
            ? `/portal/${initial.route.role}`
            : '/';
      window.history.replaceState(null, '', normalized);
    }

    const onPopState = () => {
      setRoute(parseAppRoute(window.location.pathname).route);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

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

  const handleSessionChange = useCallback(
    (next: AuthSession | null) => {
      setSession(next);
      if (next && next.role !== 'admin') {
        navigate(`/portal/${next.role}`, true);
      }
    },
    [navigate]
  );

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

  if (route.zone === 'admin' || route.zone === 'portal') {
    return (
      <PortalShell
        mode={route.zone}
        lang={lang}
        onChangeLang={setLang}
        bootstrap={bootstrap}
        initialRole={route.zone === 'portal' ? route.role : 'guardian'}
        session={session}
        googleToken={googleToken}
        googleEmail={googleEmail}
        onSessionChange={handleSessionChange}
        onSelectRoleRoute={(role) => navigate(`/portal/${role}`, true)}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleSignOut={handleGoogleSignOut}
        onRefreshBootstrap={loadBootstrap}
        onBackHome={() => navigate('/')}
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
        onOpenPortal={(role) => navigate(role ? `/portal/${role}` : '/portal/guardian')}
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
