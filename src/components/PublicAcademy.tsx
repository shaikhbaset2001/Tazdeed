import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  ExternalLink,
  GraduationCap,
  Layers,
  Mail,
  Menu,
  MessageSquare,
  Users,
  X,
} from 'lucide-react';
import { getUiText, resolveTranslation } from '../i18n/languages';
import type {
  Course,
  LanguageCode,
  SiteSettings,
  Teacher,
  TuitionPackage,
  UserRole,
} from '../types/tazdeed';
import { LanguageSwitcher } from './LanguageSwitcher';
import { OFFICIAL_LOGO_URL, TazdeedLogo } from './TazdeedLogo';

interface PublicAcademyProps {
  lang: LanguageCode;
  onChangeLang: (lang: LanguageCode) => void;
  courses: Course[];
  packages: TuitionPackage[];
  teachers: Teacher[];
  siteSettings: SiteSettings;
  onStartOnboarding: (opts: { course?: Course; pkg?: TuitionPackage }) => void;
  onOpenPortal: (defaultRole?: UserRole) => void;
}

function isSafeImageUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/')
  );
}

function DynamicMedia({
  src,
  alt,
  className,
}: {
  src?: string;
  alt: string;
  className: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!isSafeImageUrl(src) || failed) {
    return null;
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TZ';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function PublicAcademy({
  lang,
  onChangeLang,
  courses,
  packages,
  teachers,
  siteSettings,
  onStartOnboarding,
  onOpenPortal,
}: PublicAcademyProps) {
  const ui = getUiText(lang);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const publishedCourses = courses.filter((c) => c.isPublished);
  const publishedPackages = packages.filter((p) => p.isPublished);
  const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const brandName = siteSettings.brandName?.trim() || 'Tazdeed';
  const heroKicker = siteSettings.heroKicker?.trim() || ui.heroKicker;
  const heroTitle = siteSettings.heroTitle?.trim() || ui.heroTitle;
  const heroSubtitle = siteSettings.heroSubtitle?.trim() || ui.heroSubtitle;
  const visionTitle = siteSettings.visionTitle?.trim() || ui.visionTitle;
  const visionSubtitle = siteSettings.visionSubtitle?.trim() || ui.visionSubtitle;
  const footerTagline = siteSettings.footerTagline?.trim() || ui.footerTagline;

  const pillars =
    siteSettings.heroPillars && siteSettings.heroPillars.length > 0
      ? siteSettings.heroPillars
      : [
          { value: String(publishedCourses.length), label: ui.navPrograms },
          { value: String(teachers.length), label: ui.navInstructors },
          { value: '21', label: 'Languages & RTL' },
        ];

  const roadmapSteps = siteSettings.roadmapSteps ?? [];

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1E293B]">
      {/* Strict 3-Zone Desktop Top Bar + Compact Mobile Bar */}
      <header className="sticky top-0 z-30 bg-[#FAF9F6]/95 backdrop-blur-xs border-b border-[#E6E2D8]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 lg:gap-8">
          <a href="#top" className="shrink-0 focus:outline-none">
            <TazdeedLogo size="sm" wordmark={brandName} />
          </a>

          <nav
            aria-label="Primary"
            className="hidden lg:flex items-center gap-7 text-sm font-medium text-[#475569]"
          >
            <a
              href="#programs"
              className="hover:text-[#1E1B4B] transition-colors whitespace-nowrap shrink-0"
            >
              {ui.navPrograms}
            </a>
            <a
              href="#instructors"
              className="hover:text-[#1E1B4B] transition-colors whitespace-nowrap shrink-0"
            >
              {ui.navInstructors}
            </a>
            <a
              href="#tuition"
              className="hover:text-[#1E1B4B] transition-colors whitespace-nowrap shrink-0"
            >
              {ui.navTuition}
            </a>
            <button
              type="button"
              onClick={() => onOpenPortal()}
              className="hover:text-[#1E1B4B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {ui.navPortals}
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onStartOnboarding({ course: publishedCourses[0] })}
              className="min-h-10 sm:min-h-11 px-3.5 sm:px-4 py-2 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {ui.headerCta}
            </button>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-md border border-[#E6E2D8] bg-white text-[#1E1B4B] hover:border-[#1E1B4B] transition-colors cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile / Tablet Slide-Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Mobile menu">
          <button
            type="button"
            aria-label="Close menu backdrop"
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-[#1E1B4B]/45 cursor-pointer"
          />
          <aside className="fixed inset-y-0 end-0 w-80 max-w-[88vw] bg-[#FAF9F6] border-s border-[#E6E2D8] shadow-2xl flex flex-col justify-between overflow-y-auto">
            <div>
              <div className="px-5 h-16 border-b border-[#E6E2D8] bg-white flex items-center justify-between gap-3">
                <TazdeedLogo size="sm" wordmark={brandName} />
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="inline-flex items-center justify-center w-11 h-11 rounded-md text-[#475569] hover:text-[#1E1B4B] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="p-4 space-y-1">
                <a
                  href="#programs"
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center justify-between min-h-11 px-3 rounded-md text-sm font-medium text-[#1E293B] hover:bg-white hover:text-[#1E1B4B]"
                >
                  <span>{ui.navPrograms}</span>
                  <span className="font-mono text-xs text-[#5C4033] tabular-nums">
                    {publishedCourses.length}
                  </span>
                </a>
                <a
                  href="#instructors"
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center justify-between min-h-11 px-3 rounded-md text-sm font-medium text-[#1E293B] hover:bg-white hover:text-[#1E1B4B]"
                >
                  <span>{ui.navInstructors}</span>
                  <span className="font-mono text-xs text-[#5C4033] tabular-nums">
                    {teachers.length}
                  </span>
                </a>
                <a
                  href="#tuition"
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center justify-between min-h-11 px-3 rounded-md text-sm font-medium text-[#1E293B] hover:bg-white hover:text-[#1E1B4B]"
                >
                  <span>{ui.navTuition}</span>
                  <span className="font-mono text-xs text-[#5C4033] tabular-nums">
                    {publishedPackages.length}
                  </span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenPortal();
                  }}
                  className="w-full flex items-center justify-between min-h-11 px-3 rounded-md text-sm font-medium text-[#1E1B4B] bg-white border border-[#E6E2D8] cursor-pointer"
                >
                  <span>{ui.navPortals}</span>
                  <ExternalLink className="w-4 h-4 text-[#F59E0B]" />
                </button>
              </nav>

              <div className="px-4 py-3 border-t border-[#E6E2D8] space-y-2">
                <p className="text-xs font-medium text-[#5C4033]">Language / ভাষা / اللغة</p>
                <LanguageSwitcher value={lang} onChange={onChangeLang} align="start" fullWidth />
              </div>
            </div>

            <div className="p-4 border-t border-[#E6E2D8] bg-white space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onStartOnboarding({ course: publishedCourses[0] });
                }}
                className="w-full min-h-11 px-4 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md transition-colors cursor-pointer"
              >
                {ui.heroPrimaryCta}
              </button>
              <p className="text-[11px] font-mono text-[#475569] text-center tabular-nums">
                {detectedTz}
              </p>
            </div>
          </aside>
        </div>
      )}

      <main id="top">
        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-16 sm:pt-8 sm:pb-20 lg:pt-12 lg:pb-24">
          {/* Quiet utility row for timezone & 21-language selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-6 mb-8 sm:pb-8 sm:mb-10 border-b border-[#E6E2D8]">
            <p className="text-xs text-[#5C4033] leading-relaxed">
              <span className="font-medium">{heroKicker}</span>
              <span aria-hidden="true" className="mx-2 text-[#F59E0B]">
                ·
              </span>
              <span className="font-mono text-[#475569] tabular-nums">{detectedTz}</span>
            </p>
            <LanguageSwitcher value={lang} onChange={onChangeLang} align="end" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-between space-y-8">
              <div className="space-y-5">
                <h1 className="font-display text-[clamp(2rem,4.4vw,3.5rem)] font-bold tracking-tight leading-[1.12] text-[#1E1B4B] text-balance">
                  {heroTitle}
                </h1>
                <p className="text-base leading-relaxed text-[#475569] max-w-xl">
                  {heroSubtitle}
                </p>
              </div>

              <div className="space-y-8">
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 sm:gap-4">
                  <button
                    type="button"
                    onClick={() => onStartOnboarding({ course: publishedCourses[0] })}
                    className="inline-flex items-center justify-center gap-2 min-h-12 px-6 py-3 text-sm font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{ui.heroPrimaryCta}</span>
                    <ArrowRight className="w-4 h-4 text-[#F59E0B]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPortal()}
                    className="inline-flex items-center justify-center min-h-12 px-5 py-3 text-sm font-medium text-[#1E1B4B] border border-[#E6E2D8] bg-white hover:border-[#1E1B4B] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {ui.heroSecondaryCta}
                  </button>
                </div>

                {/* Grounded academy pillars — unboxed typographic strip */}
                <div className="grid grid-cols-3 gap-4 sm:gap-6 pt-6 border-t border-[#E6E2D8]">
                  {pillars.slice(0, 3).map((pillar, idx) => (
                    <div key={`${pillar.label}-${idx}`}>
                      <p className="font-mono text-lg sm:text-xl font-semibold text-[#1E1B4B] tabular-nums">
                        {pillar.value}
                      </p>
                      <p className="text-xs text-[#5C4033] mt-1">{pillar.label}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Official Architectural Brand Focal Frame (Zero Hardcoded Stock Images) */}
            <div className="lg:col-span-5">
              <div className="h-full rounded-lg border border-[#E6E2D8] bg-white p-6 sm:p-8 flex flex-col justify-between gap-6">
                <div className="flex items-center justify-between gap-3 border-b border-[#F3F1EC] pb-4">
                  <span className="font-mono text-xs font-medium text-[#5C4033]">
                    {brandName} · tazdeed.com
                  </span>
                  <span className="h-2 w-10 rounded-xs bg-[#F59E0B]" aria-hidden="true" />
                </div>

                <div className="flex flex-col items-center justify-center py-6 sm:py-8 text-center space-y-4">
                  <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-lg bg-[#FAF9F6] border border-[#E6E2D8] p-3 flex items-center justify-center">
                    <img
                      src={OFFICIAL_LOGO_URL}
                      alt={`${brandName} official arch-gateway symbol`}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="space-y-1">
                    <p className="font-display text-2xl font-bold tracking-tight text-[#1E1B4B]">
                      {brandName}
                    </p>
                    <p className="text-xs text-[#475569] max-w-xs">
                      {ui.portalBannerTitle}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-4 border-t border-[#F3F1EC]">
                  <button
                    type="button"
                    onClick={() => onOpenPortal('student')}
                    className="min-h-11 px-3 py-2 text-xs font-medium text-[#1E1B4B] bg-[#FAF9F6] border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md transition-colors cursor-pointer"
                  >
                    Student Portal
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPortal('guardian')}
                    className="min-h-11 px-3 py-2 text-xs font-medium text-[#1E1B4B] bg-[#FAF9F6] border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md transition-colors cursor-pointer"
                  >
                    Guardian Portal
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPortal('teacher')}
                    className="min-h-11 px-3 py-2 text-xs font-medium text-[#1E1B4B] bg-[#FAF9F6] border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md transition-colors cursor-pointer"
                  >
                    Teacher Portal
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPortal('admin')}
                    className="min-h-11 px-3 py-2 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md transition-colors cursor-pointer"
                  >
                    Admin Hub
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Dynamic Institutional Roadmap (Admin-managed, zero hardcoded steps) */}
        <section className="bg-white border-y border-[#E6E2D8]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20">
            <div className="max-w-2xl mb-10 sm:mb-12 space-y-3">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1E1B4B] text-balance">
                {visionTitle}
              </h2>
              <p className="text-sm leading-relaxed text-[#475569]">{visionSubtitle}</p>
            </div>

            {roadmapSteps.length === 0 ? (
              <div className="p-6 sm:p-8 rounded-lg border border-dashed border-[#E6E2D8] bg-[#FAF9F6] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#1E1B4B]">
                    Institutional Roadmap Not Published Yet
                  </p>
                  <p className="text-xs text-[#475569]">
                    Configure roadmap milestones anytime from the Admin Portal → Site Settings &amp; Roadmap.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenPortal('admin')}
                  className="min-h-11 px-4 py-2 text-xs font-semibold text-[#1E1B4B] bg-white border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Configure in Admin
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
                {roadmapSteps.map((step, idx) => (
                  <div
                    key={step.id || `${step.numberLabel}-${idx}`}
                    className="pt-5 border-t border-[#E6E2D8] space-y-2.5"
                  >
                    <p className="font-mono text-xs font-semibold text-[#D97706] tabular-nums">
                      {step.numberLabel}
                    </p>
                    <h3 className="font-display text-lg font-semibold text-[#1E1B4B]">
                      {step.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-[#475569]">{step.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Curriculum Tracks (100% Dynamic from DB) */}
        <section id="programs" className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20 lg:py-24">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10 sm:mb-12">
            <div className="max-w-2xl space-y-3">
              <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#1E1B4B] text-balance">
                {ui.programsTitle}
              </h2>
              <p className="text-sm leading-relaxed text-[#475569]">{ui.programsSubtitle}</p>
            </div>
            <p className="font-mono text-xs text-[#5C4033] tabular-nums">
              {publishedCourses.length} published {publishedCourses.length === 1 ? 'track' : 'tracks'}
            </p>
          </div>

          {publishedCourses.length === 0 ? (
            <div className="bg-white border border-[#E6E2D8] rounded-lg p-8 sm:p-10 text-center space-y-4">
              <div className="w-12 h-12 rounded-lg bg-[#FAF9F6] border border-[#E6E2D8] mx-auto flex items-center justify-center">
                <BookOpen className="w-6 h-6 text-[#1E1B4B]" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="font-display text-xl font-semibold text-[#1E1B4B]">
                  Curriculum Tracks Coming Online
                </h3>
                <p className="text-sm text-[#475569]">
                  No courses have been published yet. Add your curriculum tracks in the Admin Portal, or send a direct trial and consultation request now.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onStartOnboarding({})}
                  className="min-h-11 px-5 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer"
                >
                  {ui.heroPrimaryCta}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPortal('admin')}
                  className="min-h-11 px-5 py-2.5 text-xs font-medium text-[#1E1B4B] bg-[#FAF9F6] border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer"
                >
                  Add Courses in Admin Portal
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {publishedCourses.map((course, idx) => {
                const { value: tr, isFallback } = resolveTranslation(course.translations, lang);
                const isLead = idx === 0;
                const hasImage = isSafeImageUrl(course.imageUrl);
                const ctaText = tr.ctaLabel || ui.flowCtas[course.onboardingFlow];

                return (
                  <article
                    key={course.id}
                    className={`${
                      isLead && hasImage
                        ? 'lg:col-span-12 grid grid-cols-1 lg:grid-cols-12'
                        : isLead
                          ? 'lg:col-span-12 flex flex-col justify-between'
                          : 'lg:col-span-6 flex flex-col justify-between'
                    } bg-white border border-[#E6E2D8] rounded-lg overflow-hidden`}
                  >
                    {isLead && hasImage && (
                      <div className="lg:col-span-5 min-h-[240px] bg-[#F3F1EC]">
                        <DynamicMedia
                          src={course.imageUrl}
                          alt={tr.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}

                    {!isLead && hasImage && (
                      <div className="h-48 bg-[#F3F1EC] border-b border-[#E6E2D8]">
                        <DynamicMedia
                          src={course.imageUrl}
                          alt={tr.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}

                    <div
                      className={`${
                        isLead && hasImage ? 'lg:col-span-7 p-6 sm:p-8 lg:p-10' : 'p-6 sm:p-7'
                      } flex flex-col justify-between space-y-6 flex-1`}
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569]">
                          <span className="font-mono font-semibold text-[#D97706] tabular-nums">
                            {String(idx + 1).padStart(2, '0')}.
                          </span>
                          <span>{tr.ageGroup}</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#5C4033]">{ui.flowLabels[course.onboardingFlow]}</span>
                          {isFallback && lang !== 'en' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="italic">{ui.fallbackNotice}</span>
                            </>
                          )}
                        </div>

                        <h3 className="font-display text-xl sm:text-2xl font-bold text-[#1E1B4B]">
                          {tr.title}
                        </h3>
                        {tr.subtitle && (
                          <p className="text-xs font-medium text-[#5C4033]">{tr.subtitle}</p>
                        )}
                        <p className="text-sm leading-relaxed text-[#475569]">{tr.description}</p>

                        {course.focusAreas.length > 0 && (
                          <ul className="pt-2 space-y-1.5 text-xs text-[#1E293B]">
                            {course.focusAreas.map((area) => (
                              <li key={area} className="flex items-start gap-2">
                                <Check className="w-3.5 h-3.5 text-[#F59E0B] shrink-0 mt-0.5" />
                                <span>{area}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="pt-4 border-t border-[#F3F1EC] flex flex-wrap items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => onStartOnboarding({ course })}
                          className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <span>{ctaText}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-[#F59E0B]" />
                        </button>
                        <span className="text-xs text-[#475569]">1-on-1 Flexible Schedule</span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Instructors (100% Dynamic from DB) */}
        <section id="instructors" className="bg-white border-y border-[#E6E2D8]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20 lg:py-24">
            <div className="max-w-2xl mb-10 sm:mb-12 space-y-3">
              <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#1E1B4B] text-balance">
                {ui.instructorsTitle}
              </h2>
              <p className="text-sm leading-relaxed text-[#475569]">{ui.instructorsSubtitle}</p>
            </div>

            {teachers.length === 0 ? (
              <div className="bg-[#FAF9F6] border border-[#E6E2D8] rounded-lg p-8 text-center space-y-4">
                <div className="w-12 h-12 rounded-lg bg-white border border-[#E6E2D8] mx-auto flex items-center justify-center">
                  <GraduationCap className="w-6 h-6 text-[#1E1B4B]" />
                </div>
                <div className="space-y-1 max-w-md mx-auto">
                  <h3 className="font-display text-xl font-semibold text-[#1E1B4B]">
                    Faculty Directory Ready
                  </h3>
                  <p className="text-sm text-[#475569]">
                    No instructors have been added yet. Profiles created in the Admin Portal will be listed here automatically.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenPortal('admin')}
                    className="min-h-11 px-5 py-2.5 text-xs font-semibold text-[#1E1B4B] bg-white border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer"
                  >
                    Add Instructors in Admin
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
                {teachers.map((teacher) => {
                  const { value: tr } = resolveTranslation(teacher.translations, lang);
                  const hasAvatar = isSafeImageUrl(teacher.avatarUrl);
                  return (
                    <article
                      key={teacher.id}
                      className="grid grid-cols-1 sm:grid-cols-12 border border-[#E6E2D8] rounded-lg overflow-hidden bg-[#FAF9F6]"
                    >
                      <div className="sm:col-span-4 min-h-[200px] sm:min-h-[240px] bg-[#1E1B4B] flex items-center justify-center">
                        {hasAvatar ? (
                          <DynamicMedia
                            src={teacher.avatarUrl}
                            alt={teacher.name}
                            className="w-full h-full object-cover object-top"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center p-6 text-center space-y-2">
                            <span className="font-display text-3xl font-bold text-[#F59E0B] tracking-tight">
                              {getInitials(teacher.name)}
                            </span>
                            <span className="font-mono text-[11px] text-[#FAF9F6]/75">
                              {teacher.isHafiz ? 'Hafiz' : 'Mentor'}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="sm:col-span-8 p-5 sm:p-6 flex flex-col justify-between space-y-4">
                        <div className="space-y-2">
                          <p className="text-xs text-[#5C4033]">
                            {teacher.isHafiz ? 'Hafiz of the Quran' : 'Islamic Educator'}
                            {teacher.languages.length > 0 && (
                              <>
                                <span aria-hidden="true" className="mx-1.5 text-[#F59E0B]">
                                  ·
                                </span>
                                <span>{teacher.languages.join(', ')}</span>
                              </>
                            )}
                          </p>
                          <h3 className="font-display text-xl font-bold text-[#1E1B4B]">
                            {teacher.name}
                          </h3>
                          {tr.roleTitle && (
                            <p className="text-xs font-medium text-[#5C4033]">{tr.roleTitle}</p>
                          )}
                          <p className="text-sm leading-relaxed text-[#475569]">{tr.bio}</p>
                        </div>
                        {teacher.specialties.length > 0 && (
                          <div className="pt-3 border-t border-[#E6E2D8] text-xs text-[#475569]">
                            {teacher.specialties.slice(0, 3).join(' · ')}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Transparent Monthly Tuition (100% Dynamic from DB) */}
        <section id="tuition" className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20 lg:py-24">
          <div className="max-w-2xl mb-10 sm:mb-12 space-y-3">
            <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#1E1B4B] text-balance">
              {ui.tuitionTitle}
            </h2>
            <p className="text-sm leading-relaxed text-[#475569]">{ui.tuitionSubtitle}</p>
          </div>

          {publishedPackages.length === 0 ? (
            <div className="bg-white border border-[#E6E2D8] rounded-lg p-8 sm:p-10 text-center space-y-4">
              <div className="w-12 h-12 rounded-lg bg-[#FAF9F6] border border-[#E6E2D8] mx-auto flex items-center justify-center">
                <Layers className="w-6 h-6 text-[#1E1B4B]" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="font-display text-xl font-semibold text-[#1E1B4B]">
                  Tuition Packages Not Published Yet
                </h3>
                <p className="text-sm text-[#475569]">
                  Configure monthly plans and Stripe payment links in the Admin Portal, or request a tailored 1-on-1 tuition quote now.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onStartOnboarding({ course: publishedCourses[0] })}
                  className="min-h-11 px-5 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer"
                >
                  {ui.flowCtas.inquiry_consultation}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPortal('admin')}
                  className="min-h-11 px-5 py-2.5 text-xs font-medium text-[#1E1B4B] bg-[#FAF9F6] border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer"
                >
                  Add Packages in Admin Portal
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {publishedPackages.map((pkg) => {
                const { value: tr } = resolveTranslation(pkg.translations, lang);
                const ctaText = tr.ctaLabel || ui.flowCtas[pkg.onboardingFlow];
                return (
                  <article
                    key={pkg.id}
                    className={`flex flex-col justify-between p-6 rounded-lg bg-white border ${
                      pkg.featured ? 'border-[#1E1B4B] ring-1 ring-[#1E1B4B]' : 'border-[#E6E2D8]'
                    }`}
                  >
                    <div className="space-y-4">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs text-[#5C4033]">{tr.audience}</p>
                          {pkg.featured && (
                            <span className="font-mono text-[11px] font-semibold text-[#D97706]">
                              Featured
                            </span>
                          )}
                        </div>
                        <h3 className="font-display text-xl font-bold text-[#1E1B4B]">
                          {tr.name}
                        </h3>
                      </div>

                      <div className="pt-2 pb-4 border-b border-[#F3F1EC]">
                        <span className="font-mono text-3xl font-semibold text-[#1E1B4B] tabular-nums">
                          ${pkg.monthlyFeeUsd}
                        </span>
                        <span className="text-xs text-[#475569] ms-1.5">{ui.perMonth}</span>
                        <p className="text-xs text-[#5C4033] mt-2 font-mono tabular-nums">
                          {pkg.sessionsPerWeek} {ui.sessionsWeek} · {pkg.minutesPerSession}{' '}
                          {ui.minutesEach}
                        </p>
                      </div>

                      <p className="text-sm leading-relaxed text-[#475569]">{tr.summary}</p>
                      <p className="text-xs text-[#475569]">
                        Flow:{' '}
                        <span className="text-[#1E1B4B] font-medium">
                          {ui.flowLabels[pkg.onboardingFlow]}
                        </span>
                      </p>
                    </div>

                    <div className="pt-6">
                      <button
                        type="button"
                        onClick={() => onStartOnboarding({ pkg, course: publishedCourses[0] })}
                        className={`w-full min-h-11 px-4 py-2.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          pkg.featured
                            ? 'bg-[#1E1B4B] text-[#FAF9F6] hover:bg-[#151238]'
                            : 'bg-[#FAF9F6] text-[#1E1B4B] border border-[#E6E2D8] hover:border-[#1E1B4B]'
                        }`}
                      >
                        {ctaText}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* 4-Role LMS Portals Banner — Signature Persian Indigo */}
        <section className="bg-[#1E1B4B] text-[#FAF9F6]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
              <div className="lg:col-span-5 space-y-4">
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#FAF9F6] text-balance">
                  {ui.portalBannerTitle}
                </h2>
                <p className="text-sm leading-relaxed text-[#FAF9F6]/80">{ui.portalBannerDesc}</p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => onOpenPortal()}
                    className="inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 text-xs font-semibold text-[#1E1B4B] bg-[#F59E0B] hover:bg-[#D97706] hover:text-[#FAF9F6] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{ui.openPortalBtn}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(
                  [
                    {
                      role: 'student' as UserRole,
                      title: 'Student Portal',
                      desc: 'Join Google Meet classes, track Surah & Hifz progress, and submit homework.',
                    },
                    {
                      role: 'guardian' as UserRole,
                      title: 'Guardian Portal',
                      desc: 'Manage multiple children under one account, book classes, pay Stripe tuition, and view reports.',
                    },
                    {
                      role: 'teacher' as UserRole,
                      title: 'Teacher Portal',
                      desc: 'Log 1-on-1 sessions, assign homework, grade Tajweed rubrics, and manage weekly availability.',
                    },
                    {
                      role: 'admin' as UserRole,
                      title: 'Admin Command Hub',
                      desc: 'Create courses, packages, teachers, edit homepage settings, and run Supabase ↔ Sheets sync.',
                    },
                  ]
                ).map((item) => (
                  <button
                    key={item.role}
                    type="button"
                    onClick={() => onOpenPortal(item.role)}
                    className="text-start p-5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 transition-colors space-y-1.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-base font-semibold text-[#FAF9F6]">
                        {item.title}
                      </span>
                      <ArrowRight className="w-4 h-4 text-[#F59E0B] shrink-0" />
                    </div>
                    <p className="text-xs leading-relaxed text-[#FAF9F6]/75">{item.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[#FAF9F6] border-t border-[#E6E2D8]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2">
            <TazdeedLogo size="sm" wordmark={brandName} />
            <p className="text-xs text-[#475569]">{footerTagline}</p>
            {(siteSettings.contactEmail || siteSettings.contactWhatsapp) && (
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#5C4033] pt-1">
                {siteSettings.contactEmail && (
                  <a
                    href={`mailto:${siteSettings.contactEmail}`}
                    className="inline-flex items-center gap-1.5 hover:text-[#1E1B4B]"
                  >
                    <Mail className="w-3.5 h-3.5 text-[#F59E0B]" />
                    <span>{siteSettings.contactEmail}</span>
                  </a>
                )}
                {siteSettings.contactWhatsapp && (
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                    <MessageSquare className="w-3.5 h-3.5 text-[#F59E0B]" />
                    <span>{siteSettings.contactWhatsapp}</span>
                  </span>
                )}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs text-[#475569]">
            <button
              type="button"
              onClick={() => onOpenPortal('guardian')}
              className="inline-flex items-center gap-1.5 min-h-11 px-2 hover:text-[#1E1B4B] cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-[#1E1B4B]" />
              <span>Family Portal</span>
            </button>
            <button
              type="button"
              onClick={() => onStartOnboarding({ course: publishedCourses[0] })}
              className="inline-flex items-center gap-1.5 min-h-11 px-2 hover:text-[#1E1B4B] cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 text-[#1E1B4B]" />
              <span>Book Trial</span>
            </button>
            <LanguageSwitcher value={lang} onChange={onChangeLang} align="end" />
          </div>
        </div>
      </footer>
    </div>
  );
}
