import { useState } from 'react';
import { ArrowRight, BookOpen, Calendar, Check, ExternalLink, Users } from 'lucide-react';
import { getUiText, resolveTranslation } from '../i18n/languages';
import type { Course, LanguageCode, Teacher, TuitionPackage, UserRole } from '../types/tazdeed';
import { LanguageSwitcher } from './LanguageSwitcher';

interface PublicAcademyProps {
  lang: LanguageCode;
  onChangeLang: (lang: LanguageCode) => void;
  courses: Course[];
  packages: TuitionPackage[];
  teachers: Teacher[];
  onStartOnboarding: (opts: { course?: Course; pkg?: TuitionPackage }) => void;
  onOpenPortal: (defaultRole?: UserRole) => void;
}

const ROADMAP_STEPS = [
  {
    num: '01.',
    title: 'Private 1-on-1 Online Academy',
    desc: 'Launch immediately with intimate, flexible 1-on-1 Quran and foundational Islamic mentorship for students worldwide.',
  },
  {
    num: '02.',
    title: 'Proprietary Modern Curriculum',
    desc: 'Refine every lesson from real teaching hours into an original syllabus uniting classical authenticity with modern clarity.',
  },
  {
    num: '03.',
    title: 'Scalable EdTech Platform',
    desc: 'Expand our multilingual LMS, parent-student portals, and dual-database infrastructure to mentor thousands smoothly.',
  },
  {
    num: '04.',
    title: 'Global Offline Campuses',
    desc: 'Carry the proven Tazdeed educational model into physical schools and community institutes locally and internationally.',
  },
];

function ResilientImage({
  src,
  alt,
  className,
  fallbackTitle,
}: {
  src?: string;
  alt: string;
  className: string;
  fallbackTitle: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${className} bg-[#F2EFE7] border border-[#E5E1D6] flex flex-col items-center justify-center p-8 text-center`}
      >
        <BookOpen className="w-8 h-8 text-[#0F4C3A] mb-3" />
        <p className="font-display text-lg text-[#15221D]">{fallbackTitle}</p>
      </div>
    );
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

export function PublicAcademy({
  lang,
  onChangeLang,
  courses,
  packages,
  teachers,
  onStartOnboarding,
  onOpenPortal,
}: PublicAcademyProps) {
  const ui = getUiText(lang);
  const publishedCourses = courses.filter((c) => c.isPublished);
  const publishedPackages = packages.filter((p) => p.isPublished);
  const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  return (
    <div className="min-h-screen bg-[#FAF8F3] text-[#15221D]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#FAF8F3]/95 backdrop-blur-xs border-b border-[#E5E1D6]">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-2xl font-bold tracking-tight text-[#15221D] whitespace-nowrap shrink-0"
          >
            Tazdeed
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#52635C]">
            <a
              href="#programs"
              className="hover:text-[#0F4C3A] transition-colors whitespace-nowrap shrink-0"
            >
              {ui.navPrograms}
            </a>
            <a
              href="#instructors"
              className="hover:text-[#0F4C3A] transition-colors whitespace-nowrap shrink-0"
            >
              {ui.navInstructors}
            </a>
            <a
              href="#tuition"
              className="hover:text-[#0F4C3A] transition-colors whitespace-nowrap shrink-0"
            >
              {ui.navTuition}
            </a>
            <button
              type="button"
              onClick={() => onOpenPortal()}
              className="hover:text-[#0F4C3A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {ui.navPortals}
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onStartOnboarding({ course: publishedCourses[0] })}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {ui.headerCta}
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-6 pt-8 pb-20 lg:pt-12 lg:pb-24">
          {/* Quiet utility row for 21-language selector & auto-detected timezone */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-8 mb-10 border-b border-[#E5E1D6]">
            <p className="text-xs text-[#52635C]">
              <span>{ui.heroKicker}</span>
              <span aria-hidden="true" className="mx-2 text-[#B08D57]">
                ·
              </span>
              <span className="font-mono tabular-nums">{detectedTz}</span>
            </p>
            <LanguageSwitcher value={lang} onChange={onChangeLang} align="end" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
              <div className="space-y-6">
                <h1 className="font-display text-[clamp(2.25rem,4vw,3.6rem)] font-semibold tracking-tight leading-[1.12] text-[#15221D] text-balance">
                  {ui.heroTitle}
                </h1>
                <p className="text-base leading-relaxed text-[#52635C] max-w-xl">
                  {ui.heroSubtitle}
                </p>
              </div>

              <div className="space-y-8">
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => onStartOnboarding({ course: publishedCourses[0] })}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{ui.heroPrimaryCta}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPortal()}
                    className="px-5 py-3 text-sm font-medium text-[#15221D] border border-[#E5E1D6] bg-white hover:border-[#0F4C3A] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {ui.heroSecondaryCta}
                  </button>
                </div>

                {/* Grounded academy pillars — unboxed typographic strip */}
                <div className="grid grid-cols-3 gap-6 pt-6 border-t border-[#E5E1D6]">
                  <div>
                    <p className="font-mono text-lg font-semibold text-[#15221D] tabular-nums">
                      1-on-1
                    </p>
                    <p className="text-xs text-[#52635C] mt-1">Private live classes</p>
                  </div>
                  <div>
                    <p className="font-mono text-lg font-semibold text-[#15221D] tabular-nums">
                      $60–$195
                    </p>
                    <p className="text-xs text-[#52635C] mt-1">Monthly tuition range</p>
                  </div>
                  <div>
                    <p className="font-mono text-lg font-semibold text-[#15221D] tabular-nums">
                      21 Languages
                    </p>
                    <p className="text-xs text-[#52635C] mt-1">Global access &amp; RTL</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="w-full h-full min-h-[340px] lg:min-h-[460px] rounded-lg overflow-hidden border border-[#E5E1D6] bg-[#F2EFE7]">
                <ResilientImage
                  src="/src/assets/images/hero_scholarly_study_1797441249642.jpg"
                  alt="Tazdeed serene scholarly Quran study desk bathed in warm morning light"
                  className="w-full h-full object-cover"
                  fallbackTitle="Tazdeed Scholarly Study"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 4-Stage Institutional Roadmap */}
        <section className="bg-white border-y border-[#E5E1D6]">
          <div className="max-w-6xl mx-auto px-6 py-20">
            <div className="max-w-2xl mb-12 space-y-3">
              <h2 className="font-display text-3xl font-semibold tracking-tight text-[#15221D] text-balance">
                {ui.visionTitle}
              </h2>
              <p className="text-sm leading-relaxed text-[#52635C]">{ui.visionSubtitle}</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
              {ROADMAP_STEPS.map((step) => (
                <div key={step.num} className="pt-5 border-t border-[#E5E1D6] space-y-2.5">
                  <p className="font-mono text-xs font-semibold text-[#B08D57]">{step.num}</p>
                  <h3 className="font-display text-lg font-semibold text-[#15221D]">
                    {step.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-[#52635C]">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5 Launch 1-on-1 Curriculum Tracks (Asymmetric Editorial Grid) */}
        <section id="programs" className="max-w-6xl mx-auto px-6 py-20 lg:py-24">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div className="max-w-2xl space-y-3">
              <h2 className="font-display text-3xl lg:text-4xl font-semibold tracking-tight text-[#15221D] text-balance">
                {ui.programsTitle}
              </h2>
              <p className="text-sm leading-relaxed text-[#52635C]">{ui.programsSubtitle}</p>
            </div>
            <p className="text-xs text-[#52635C]">
              5 active 1-on-1 tracks · Adaptive onboarding
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {publishedCourses.map((course, idx) => {
              const { value: tr, isFallback } = resolveTranslation(course.translations, lang);
              const isLead = idx === 0;
              const ctaText = tr.ctaLabel || ui.flowCtas[course.onboardingFlow];
              return (
                <article
                  key={course.id}
                  className={`${
                    isLead ? 'lg:col-span-12 grid grid-cols-1 lg:grid-cols-12' : 'lg:col-span-6 flex flex-col justify-between'
                  } bg-white border border-[#E5E1D6] rounded-lg overflow-hidden`}
                >
                  {isLead && (
                    <div className="lg:col-span-5 min-h-[260px] bg-[#F2EFE7]">
                      <ResilientImage
                        src={course.imageUrl}
                        alt={tr.title}
                        className="w-full h-full object-cover"
                        fallbackTitle={tr.title}
                      />
                    </div>
                  )}

                  <div
                    className={`${
                      isLead ? 'lg:col-span-7 p-8 lg:p-10' : 'p-7'
                    } flex flex-col justify-between space-y-6`}
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#52635C]">
                        <span className="font-mono text-[#B08D57]">
                          0{idx + 1}.
                        </span>
                        <span>{tr.ageGroup}</span>
                        <span aria-hidden="true">·</span>
                        <span>{ui.flowLabels[course.onboardingFlow]}</span>
                        {isFallback && lang !== 'en' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="italic">{ui.fallbackNotice}</span>
                          </>
                        )}
                      </div>

                      <h3 className="font-display text-2xl font-semibold text-[#15221D]">
                        {tr.title}
                      </h3>
                      <p className="text-xs font-medium text-[#0F4C3A]">{tr.subtitle}</p>
                      <p className="text-sm leading-relaxed text-[#52635C]">{tr.description}</p>

                      <ul className="pt-2 space-y-1.5 text-xs text-[#15221D]">
                        {course.focusAreas.map((area) => (
                          <li key={area} className="flex items-center gap-2">
                            <Check className="w-3.5 h-3.5 text-[#0F4C3A] shrink-0" />
                            <span>{area}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="pt-4 border-t border-[#F2EFE7] flex items-center justify-between gap-4">
                      <button
                        type="button"
                        onClick={() => onStartOnboarding({ course })}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>{ctaText}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-xs text-[#52635C]">1-on-1 Flexible Schedule</span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Founding Mentors */}
        <section id="instructors" className="bg-white border-y border-[#E5E1D6]">
          <div className="max-w-6xl mx-auto px-6 py-20 lg:py-24">
            <div className="max-w-2xl mb-12 space-y-3">
              <h2 className="font-display text-3xl lg:text-4xl font-semibold tracking-tight text-[#15221D] text-balance">
                {ui.instructorsTitle}
              </h2>
              <p className="text-sm leading-relaxed text-[#52635C]">{ui.instructorsSubtitle}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {teachers.map((teacher) => {
                const { value: tr } = resolveTranslation(teacher.translations, lang);
                return (
                  <article
                    key={teacher.id}
                    className="grid grid-cols-1 sm:grid-cols-12 border border-[#E5E1D6] rounded-lg overflow-hidden bg-[#FAF8F3]"
                  >
                    <div className="sm:col-span-5 min-h-[260px] bg-[#F2EFE7]">
                      <ResilientImage
                        src={teacher.avatarUrl}
                        alt={teacher.name}
                        className="w-full h-full object-cover object-top"
                        fallbackTitle={teacher.name}
                      />
                    </div>
                    <div className="sm:col-span-7 p-6 flex flex-col justify-between space-y-4">
                      <div className="space-y-2.5">
                        <p className="text-xs text-[#52635C]">
                          {teacher.isHafiz ? 'Hafiz of the Quran' : 'Islamic Educator'}
                          <span aria-hidden="true" className="mx-1.5">
                            ·
                          </span>
                          <span>{teacher.languages.join(', ')}</span>
                        </p>
                        <h3 className="font-display text-xl font-semibold text-[#15221D]">
                          {teacher.name}
                        </h3>
                        <p className="text-xs font-medium text-[#0F4C3A]">{tr.roleTitle}</p>
                        <p className="text-sm leading-relaxed text-[#52635C]">{tr.bio}</p>
                      </div>
                      <div className="pt-3 border-t border-[#E5E1D6] flex items-center justify-between text-xs text-[#52635C]">
                        <span>{teacher.specialties.slice(0, 2).join(' · ')}</span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Transparent Monthly Tuition ($50–$200/mo) */}
        <section id="tuition" className="max-w-6xl mx-auto px-6 py-20 lg:py-24">
          <div className="max-w-2xl mb-12 space-y-3">
            <h2 className="font-display text-3xl lg:text-4xl font-semibold tracking-tight text-[#15221D] text-balance">
              {ui.tuitionTitle}
            </h2>
            <p className="text-sm leading-relaxed text-[#52635C]">{ui.tuitionSubtitle}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {publishedPackages.map((pkg) => {
              const { value: tr } = resolveTranslation(pkg.translations, lang);
              const ctaText = tr.ctaLabel || ui.flowCtas[pkg.onboardingFlow];
              return (
                <article
                  key={pkg.id}
                  className={`flex flex-col justify-between p-6 rounded-lg bg-white border ${
                    pkg.featured ? 'border-[#0F4C3A]' : 'border-[#E5E1D6]'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <p className="text-xs text-[#52635C]">{tr.audience}</p>
                      <h3 className="font-display text-xl font-semibold text-[#15221D]">
                        {tr.name}
                      </h3>
                    </div>

                    <div className="pt-2 pb-4 border-b border-[#F2EFE7]">
                      <span className="font-mono text-3xl font-semibold text-[#15221D] tabular-nums">
                        ${pkg.monthlyFeeUsd}
                      </span>
                      <span className="text-xs text-[#52635C] ms-1.5">{ui.perMonth}</span>
                      <p className="text-xs text-[#0F4C3A] mt-2 font-mono tabular-nums">
                        {pkg.sessionsPerWeek} {ui.sessionsWeek} · {pkg.minutesPerSession}{' '}
                        {ui.minutesEach}
                      </p>
                    </div>

                    <p className="text-sm leading-relaxed text-[#52635C]">{tr.summary}</p>
                    <p className="text-xs text-[#52635C]">
                      Flow: <span className="text-[#15221D] font-medium">{ui.flowLabels[pkg.onboardingFlow]}</span>
                    </p>
                  </div>

                  <div className="pt-6">
                    <button
                      type="button"
                      onClick={() => onStartOnboarding({ pkg, course: publishedCourses[0] })}
                      className={`w-full px-4 py-2.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        pkg.featured
                          ? 'bg-[#0F4C3A] text-white hover:bg-[#0B3A2C]'
                          : 'bg-[#FAF8F3] text-[#15221D] border border-[#E5E1D6] hover:border-[#0F4C3A]'
                      }`}
                    >
                      {ctaText}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* 4-Role LMS Portals Section */}
        <section className="bg-[#15221D] text-[#FAF8F3]">
          <div className="max-w-6xl mx-auto px-6 py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-6 space-y-4">
                <h2 className="font-display text-3xl font-semibold tracking-tight text-white text-balance">
                  {ui.portalBannerTitle}
                </h2>
                <p className="text-sm leading-relaxed text-[#D6D2C7]">{ui.portalBannerDesc}</p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => onOpenPortal()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-[#15221D] bg-[#FAF8F3] hover:bg-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{ui.openPortalBtn}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                      desc: 'Configure 5 onboarding flows, edit 21-language CMS, link families, and run Supabase ↔ Sheets two-way sync.',
                    },
                  ]
                ).map((item) => (
                  <button
                    key={item.role}
                    type="button"
                    onClick={() => onOpenPortal(item.role)}
                    className="text-start p-5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 transition-colors space-y-1.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display text-base font-semibold text-white">
                        {item.title}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#B08D57]" />
                    </div>
                    <p className="text-xs leading-relaxed text-[#D6D2C7]">{item.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[#FAF8F3] border-t border-[#E5E1D6]">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="font-display text-lg font-bold text-[#15221D]">Tazdeed</p>
            <p className="text-xs text-[#52635C]">{ui.footerTagline}</p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#52635C]">
            <button
              type="button"
              onClick={() => onOpenPortal('guardian')}
              className="inline-flex items-center gap-1.5 hover:text-[#0F4C3A] cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Family Portal</span>
            </button>
            <button
              type="button"
              onClick={() => onStartOnboarding({ course: publishedCourses[0] })}
              className="inline-flex items-center gap-1.5 hover:text-[#0F4C3A] cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Book Trial</span>
            </button>
            <LanguageSwitcher value={lang} onChange={onChangeLang} align="end" />
          </div>
        </div>
      </footer>
    </div>
  );
}
