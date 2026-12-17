import type { LanguageCode, LanguageMeta, OnboardingFlowType, TranslationMap } from '../types/tazdeed';

export const LANGUAGES: LanguageMeta[] = [
  { code: 'en', name: 'English', nativeName: 'English', dir: 'ltr' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', dir: 'ltr' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', dir: 'rtl' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', dir: 'rtl' },
  { code: 'fa', name: 'Persian', nativeName: 'فارسی', dir: 'rtl' },
  { code: 'ps', name: 'Pashto', nativeName: 'پښتو', dir: 'rtl' },
  { code: 'prs', name: 'Dari', nativeName: 'دری', dir: 'rtl' },
  { code: 'zh', name: 'Chinese', nativeName: '中文', dir: 'ltr' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', dir: 'ltr' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', dir: 'ltr' },
  { code: 'fr', name: 'French', nativeName: 'Français', dir: 'ltr' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', dir: 'ltr' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia', dir: 'ltr' },
  { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu', dir: 'ltr' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', dir: 'ltr' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский', dir: 'ltr' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', dir: 'ltr' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', dir: 'ltr' },
  { code: 'uz', name: 'Uzbek', nativeName: 'Oʻzbekcha', dir: 'ltr' },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili', dir: 'ltr' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt', dir: 'ltr' },
];

export const LANGUAGE_MAP: Record<LanguageCode, LanguageMeta> = LANGUAGES.reduce(
  (acc, item) => {
    acc[item.code] = item;
    return acc;
  },
  {} as Record<LanguageCode, LanguageMeta>
);

export function getLanguageMeta(code: LanguageCode): LanguageMeta {
  return LANGUAGE_MAP[code] ?? LANGUAGE_MAP.en;
}

/**
 * Resolves any entity's translation fields for the active language,
 * automatically falling back field-by-field to English ('en') when
 * a translation has not yet been published in the dashboard.
 */
export function resolveTranslation<T extends object>(
  translations: TranslationMap<T>,
  lang: LanguageCode
): { value: T; isFallback: boolean } {
  const base = translations.en;
  if (lang === 'en') {
    return { value: base, isFallback: false };
  }
  const override = translations[lang];
  if (!override) {
    return { value: base, isFallback: true };
  }
  const merged = { ...base };
  let hasAnyOverride = false;
  for (const key of Object.keys(override) as Array<keyof T>) {
    const candidate = override[key];
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      merged[key] = candidate;
      hasAnyOverride = true;
    }
  }
  return { value: merged, isFallback: !hasAnyOverride };
}

export interface UiDictionary {
  navPrograms: string;
  navInstructors: string;
  navTuition: string;
  navPortals: string;
  headerCta: string;
  heroKicker: string;
  heroTitle: string;
  heroSubtitle: string;
  heroPrimaryCta: string;
  heroSecondaryCta: string;
  visionTitle: string;
  visionSubtitle: string;
  programsTitle: string;
  programsSubtitle: string;
  instructorsTitle: string;
  instructorsSubtitle: string;
  tuitionTitle: string;
  tuitionSubtitle: string;
  perMonth: string;
  sessionsWeek: string;
  minutesEach: string;
  portalBannerTitle: string;
  portalBannerDesc: string;
  openPortalBtn: string;
  footerTagline: string;
  fallbackNotice: string;
  flowLabels: Record<OnboardingFlowType, string>;
  flowCtas: Record<OnboardingFlowType, string>;
}

const EN_UI: UiDictionary = {
  navPrograms: 'Programs',
  navInstructors: 'Instructors',
  navTuition: 'Tuition',
  navPortals: 'LMS Portals',
  headerCta: 'Start Learning',
  heroKicker: 'Private 1-on-1 Online Islamic Academy · All Ages Worldwide',
  heroTitle: 'Rooted Quranic mastery and living character, taught one student at a time.',
  heroSubtitle:
    'Tazdeed pairs learners of every age with fluent English-speaking Hafiz and scholarly mentors for flexible 1-on-1 Quran, Tajweed, Hifz, and thoughtful Islamic education.',
  heroPrimaryCta: 'Book a Free Trial',
  heroSecondaryCta: 'Explore LMS Portals',
  visionTitle: 'Built for generational renewal, step by deliberate step.',
  visionSubtitle:
    'Tazdeed begins with intimate 1-on-1 excellence today while laying the foundation for a lasting educational institution.',
  programsTitle: 'Private 1-on-1 Curriculum Tracks',
  programsSubtitle:
    'Every track adapts to the learner’s pace, schedule, and age—with onboarding flows configurable from the academy dashboard.',
  instructorsTitle: 'Founding Mentors',
  instructorsSubtitle:
    'Begin directly with our founding brothers—combining classical Quranic preservation with warm conversational English mentorship.',
  tuitionTitle: 'Transparent Monthly Tuition',
  tuitionSubtitle:
    'Simple 1-on-1 monthly plans from $60 to $195 with flexible timezone scheduling and Stripe billing.',
  perMonth: '/ month',
  sessionsWeek: 'sessions / week',
  minutesEach: 'min each',
  portalBannerTitle: 'Four dedicated portals for every role in the learning journey.',
  portalBannerDesc:
    'Sign in as Student, Guardian (multi-child family hub), Teacher, or Admin to manage live Google Meet sessions, Quran progress, homework, Stripe billing, and Supabase ↔ Google Sheets sync.',
  openPortalBtn: 'Open LMS Portal',
  footerTagline: 'Tazdeed.com · Private 1-on-1 Quran & Islamic Education Worldwide',
  fallbackNotice: 'English default',
  flowLabels: {
    trial_then_subscribe: 'Free Trial → Monthly Plan',
    direct_checkout: 'Direct Stripe Checkout',
    inquiry_consultation: 'Consultation & Custom Quote',
    assessment_then_trial: 'Level Assessment → Free Trial',
    free_scholarship: 'Free / Scholarship Track',
  },
  flowCtas: {
    trial_then_subscribe: 'Book Free Trial',
    direct_checkout: 'Enroll & Pay Now',
    inquiry_consultation: 'Request Consultation',
    assessment_then_trial: 'Start Assessment',
    free_scholarship: 'Apply for Scholarship',
  },
};

const BN_UI: Partial<UiDictionary> = {
  navPrograms: 'কোর্সসমূহ',
  navInstructors: 'শিক্ষকবৃন্দ',
  navTuition: 'টিউশন ফি',
  navPortals: 'LMS পোর্টাল',
  headerCta: 'শেখা শুরু করুন',
  heroKicker: '১-অন-১ প্রাইভেট অনলাইন ইসলামিক একাডেমি · বিশ্বের যেকোনো প্রান্ত থেকে',
  heroTitle: 'শুদ্ধ কুরআন শিক্ষা ও সুস্থ সংস্কৃতির সমন্বয়ে প্রজন্ম গড়ার ১-অন-১ পাঠশালা।',
  heroSubtitle:
    'শিশু থেকে প্রবীণ—সব বয়সের শিক্ষার্থীর জন্য ইংরেজিতে সাবলীল হাফেজ ও আলেম মেন্টরদের তত্ত্বাবধানে ফ্লেক্সিবল ১-অন-১ কুরআন, তাজবীদ, হিফজ ও দ্বীনি শিক্ষা।',
  heroPrimaryCta: 'ফ্রি ট্রায়াল বুক করুন',
  heroSecondaryCta: 'LMS পোর্টাল দেখুন',
  visionTitle: 'ধাপে ধাপে শিক্ষা ও সংস্কৃতিতে একটি দীর্ঘমেয়াদী পরিবর্তন।',
  visionSubtitle:
    'ছোট কিন্তু কার্যকর ১-অন-১ পদক্ষেপ দিয়ে শুরু করে নিজস্ব কারিকুলাম, এডটেক প্ল্যাটফর্ম এবং অফলাইন শিক্ষাপ্রতিষ্ঠান গড়ে তোলার পথে Tazdeed।',
  programsTitle: '১-অন-১ প্রাইভেট কারিকুলাম ট্র্যাক',
  programsSubtitle:
    'শিক্ষার্থীর বয়স, সময় ও চাহিদা অনুযায়ী প্রতিটি কোর্স সাজানো—এবং ড্যাশবোর্ড থেকে প্রতিটি কোর্সের ভর্তি প্রক্রিয়া নিয়ন্ত্রণযোগ্য।',
  instructorsTitle: 'প্রতিষ্ঠাতা শিক্ষকবৃন্দ',
  instructorsSubtitle:
    'শুরুতেই আমাদের প্রতিষ্ঠাতা দুই ভাইয়ের সরাসরি তত্ত্বাবধানে কুরআন ও আধুনিক চিন্তার সমন্বিত মেন্টরশিপ।',
  tuitionTitle: 'স্বচ্ছ মাসিক টিউশন প্যাকেজ',
  tuitionSubtitle:
    'মাসে $৬০ থেকে $১৯৫-এর মধ্যে ফ্লেক্সিবল টাইমজোন ও Stripe পেমেন্টসহ ১-অন-১ প্রাইভেট টিউশন।',
  perMonth: '/ মাস',
  sessionsWeek: 'সেশন / সপ্তাহ',
  minutesEach: 'মিনিট করে',
  portalBannerTitle: 'শিক্ষার্থী, অভিভাবক, শিক্ষক ও অ্যাডমিন—সবার জন্য ৪টি আলাদা পোর্টাল।',
  portalBannerDesc:
    'লাইভ Google Meet ক্লাস, কুরআন প্রগ্রেস, হোমওয়ার্ক, একাধিক সন্তানের ফ্যামিলি ড্যাশবোর্ড, Stripe পেমেন্ট এবং Supabase ↔ Google Sheets টু-ওয়ে সিঙ্ক পরিচালনা করুন।',
  openPortalBtn: 'LMS পোর্টালে প্রবেশ করুন',
  footerTagline: 'Tazdeed.com · বিশ্বব্যাপী ১-অন-১ কুরআন ও ইসলামিক শিক্ষা',
  fallbackNotice: 'ডিফল্ট ইংরেজি',
  flowLabels: {
    trial_then_subscribe: 'ফ্রি ট্রায়াল → মাসিক প্ল্যান',
    direct_checkout: 'সরাসরি Stripe পেমেন্ট',
    inquiry_consultation: 'কনসালটেশন ও কাস্টম কোট',
    assessment_then_trial: 'লেভেল অ্যাসেসমেন্ট → ট্রায়াল',
    free_scholarship: 'ফ্রি / স্কলারশিপ ভর্তি',
  },
  flowCtas: {
    trial_then_subscribe: 'ফ্রি ট্রায়াল বুক করুন',
    direct_checkout: 'এখনই ভর্তি ও পেমেন্ট করুন',
    inquiry_consultation: 'পরামর্শের জন্য লিখুন',
    assessment_then_trial: 'অ্যাসেসমেন্ট শুরু করুন',
    free_scholarship: 'স্কলারশিপ আবেদন করুন',
  },
};

const AR_UI: Partial<UiDictionary> = {
  navPrograms: 'البرامج',
  navInstructors: 'المعلمون',
  navTuition: 'الرسوم',
  navPortals: 'بوابة التعليم',
  headerCta: 'ابدأ التعلم',
  heroKicker: 'أكاديمية إسلامية خاصة عبر الإنترنت ١-إلى-١ · لجميع الأعمار حول العالم',
  heroTitle: 'إتقان القرآن الكريم وبناء الشخصية المتوازنة، طالبًا تلو الآخر.',
  heroSubtitle:
    'تجمع تزدِيد المتعلمين من جميع الأعمار مع حفاظ ومعلمين متقنين للغة الإنجليزية في دروس فردية مرنة للقرآن والتجويد والحفظ والتربية الإسلامية المعاصرة.',
  heroPrimaryCta: 'احجز حصة تجريبية مجانية',
  heroSecondaryCta: 'استكشف بوابات النظام',
  visionTitle: 'بناء نهضة تعليمية وثقافية بخطوات ثابتة ومدروسة.',
  visionSubtitle:
    'نبدأ بجودة التعليم الفردي اليوم، لنبني منهجًا متطورًا ومنصة تعليمية ومؤسسات راسخة غدًا.',
  programsTitle: 'مسارات المناهج الفردية',
  programsSubtitle:
    'يتكيّف كل مسار مع عمر الطالب ومستواه وتوقيته، مع مرونة ضبط خطوات التسجيل مباشرة من لوحة التحكم.',
  instructorsTitle: 'المعلمون المؤسسون',
  instructorsSubtitle:
    'تعلّم مباشرة مع فريقنا المؤسس الذي يجمع بين حفظ كتاب الله والتوجيه التربوي الحديث.',
  tuitionTitle: 'باقات شهرية واضحة ومرنة',
  tuitionSubtitle:
    'خطط تعليم فردي من 60 إلى 195 دولارًا شهريًا مع جدولة تلقائية حسب منطقتك الزمنية ودفع آمن عبر Stripe.',
  perMonth: '/ شهريًا',
  sessionsWeek: 'حصص / أسبوع',
  minutesEach: 'دقيقة للحصة',
  portalBannerTitle: 'أربع بوابات متخصصة لكل دور في الرحلة التعليمية.',
  portalBannerDesc:
    'بوابات منفصلة للطالب، وولي الأمر لمتابعة عدة أبناء، والمعلم، والإدارة مع مزامنة ثنائية الاتجاه بين Supabase وGoogle Sheets.',
  openPortalBtn: 'افتح بوابة التعليم',
  footerTagline: 'Tazdeed.com · تعليم القرآن والدراسات الإسلامية الفردية حول العالم',
  fallbackNotice: 'الافتراضي بالإنجليزية',
  flowLabels: {
    trial_then_subscribe: 'حصة تجريبية ← اشتراك شهري',
    direct_checkout: 'دفع مباشر عبر Stripe',
    inquiry_consultation: 'استشارة وعرض مخصص',
    assessment_then_trial: 'تقييم مستوى ← حصة تجريبية',
    free_scholarship: 'منحة دراسية مجانية',
  },
  flowCtas: {
    trial_then_subscribe: 'احجز حصة تجريبية',
    direct_checkout: 'سجّل وادفع الآن',
    inquiry_consultation: 'اطلب استشارة',
    assessment_then_trial: 'ابدأ التقييم',
    free_scholarship: 'تقدّم للمنحة',
  },
};

const UR_UI: Partial<UiDictionary> = {
  navPrograms: 'پروگرامز',
  navInstructors: 'اساتذہ',
  navTuition: 'فیس',
  navPortals: 'ایل ایم ایس پورٹل',
  headerCta: 'سیکھنا شروع کریں',
  heroKicker: 'ون آن ون آن لائن اسلامی اکیڈمی · تمام عمروں کے لیے',
  heroTitle: 'قرآن کی پختہ تعلیم اور بہترین کردار سازی، ہر طالب علم پر انفرادی توجہ۔',
  heroPrimaryCta: 'مفت ٹرائل بُک کریں',
  heroSecondaryCta: 'پورٹلز دیکھیں',
  openPortalBtn: 'پورٹل کھولیں',
};

const UI_DICTIONARIES: Partial<Record<LanguageCode, Partial<UiDictionary>>> = {
  en: EN_UI,
  bn: BN_UI,
  ar: AR_UI,
  ur: UR_UI,
};

export function getUiText(lang: LanguageCode): UiDictionary {
  const partial = UI_DICTIONARIES[lang];
  if (!partial) return EN_UI;
  return {
    ...EN_UI,
    ...partial,
    flowLabels: {
      ...EN_UI.flowLabels,
      ...(partial.flowLabels ?? {}),
    },
    flowCtas: {
      ...EN_UI.flowCtas,
      ...(partial.flowCtas ?? {}),
    },
  };
}
