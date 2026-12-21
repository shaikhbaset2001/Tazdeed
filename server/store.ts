import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AcademyBootstrapPayload,
  AuthSession,
  ClassSession,
  Course,
  Guardian,
  GuardianStudentLink,
  HomeworkTask,
  OnboardingRequest,
  PaymentRecord,
  PortalStatePayload,
  ProgressReport,
  Student,
  SyncLog,
  Teacher,
  TuitionPackage,
  UserRole,
} from '../src/types/tazdeed.js';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

let claimedAdminSalt: string | null = null;
let claimedAdminHash: string | null = null;

function hashPasscode(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 64).toString('hex');
}

export function hasAdminPasscodeEnv(): boolean {
  return Boolean(process.env.TAZDEED_ADMIN_PASSCODE && process.env.TAZDEED_ADMIN_PASSCODE.trim().length > 0);
}

export function isAdminClaimed(): boolean {
  return hasAdminPasscodeEnv() || Boolean(claimedAdminHash);
}

export function claimAdminPasscode(passcode: string): boolean {
  if (isAdminClaimed()) return false;
  if (!passcode || passcode.trim().length < 6) return false;
  claimedAdminSalt = crypto.randomBytes(16).toString('hex');
  claimedAdminHash = hashPasscode(passcode.trim(), claimedAdminSalt);
  return true;
}

export function verifyAdminPasscode(passcode: string): boolean {
  const clean = passcode.trim();
  if (!clean) return false;
  const envPass = process.env.TAZDEED_ADMIN_PASSCODE?.trim();
  if (envPass) {
    const a = Buffer.from(clean);
    const b = Buffer.from(envPass);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
  if (!claimedAdminSalt || !claimedAdminHash) return false;
  const candidate = Buffer.from(hashPasscode(clean, claimedAdminSalt), 'hex');
  const stored = Buffer.from(claimedAdminHash, 'hex');
  if (candidate.length !== stored.length) return false;
  return crypto.timingSafeEqual(candidate, stored);
}

export function signSessionToken(payload: Omit<AuthSession, 'token'>): AuthSession {
  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      exp: Date.now() + 1000 * 60 * 60 * 12,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return { ...payload, token: `${body}.${sig}` };
}

export function verifySessionToken(token: string): Omit<AuthSession, 'token'> | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
      role: UserRole;
      actorId: string;
      displayName: string;
      email: string;
      exp: number;
    };
    if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return null;
    return {
      role: parsed.role,
      actorId: parsed.actorId,
      displayName: parsed.displayName,
      email: parsed.email,
    };
  } catch {
    return null;
  }
}

export function sanitizeExternalUrl(url?: string): string | undefined {
  if (!url || !url.trim()) return undefined;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function getSupabaseClient(): SupabaseClient | null {
  const rawUrl = process.env.SUPABASE_URL?.trim().replace(/^['"]|['"]$/g, '');
  const rawKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim().replace(/^['"]|['"]$/g, '');
  if (!rawUrl || !rawKey) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      console.warn('[Supabase config warning]: SUPABASE_URL must start with https://');
      return null;
    }
    return createClient(parsed.toString(), rawKey, { auth: { persistSession: false } });
  } catch (err) {
    console.warn('[Supabase config warning]: Invalid SUPABASE_URL, falling back to local preview:', err);
    return null;
  }
}

const nowIso = () => new Date().toISOString();

function offsetDaysIso(daysFromNow: number, hourUtc: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysFromNow);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d.toISOString();
}

export interface AcademyDatabase {
  courses: Course[];
  packages: TuitionPackage[];
  teachers: Teacher[];
  students: Student[];
  guardians: Guardian[];
  links: GuardianStudentLink[];
  onboardingRequests: OnboardingRequest[];
  sessions: ClassSession[];
  homework: HomeworkTask[];
  reports: ProgressReport[];
  payments: PaymentRecord[];
  syncLogs: SyncLog[];
}

export const db: AcademyDatabase = {
  courses: [
    {
      id: 'crs_quran_tajweed',
      slug: 'quran-reading-tajweed',
      order: 1,
      imageUrl: '/images/track_quran_tajweed.jpg',
      focusAreas: ['Makharij & Sifaat', 'Recitation Fluency', 'Daily Tilawah Habit'],
      onboardingFlow: 'trial_then_subscribe',
      flowConfig: {
        stripePaymentLink: 'https://buy.stripe.com/test_tazdeed_tajweed',
      },
      isPublished: true,
      translations: {
        en: {
          title: 'Quran Reading & Tajweed',
          subtitle: 'All ages · Beginner to proficient',
          description:
            'Master accurate pronunciation, articulation points, and rhythmic recitation through patient 1-on-1 listening and correction.',
          ageGroup: 'Ages 6 to Adult',
          ctaLabel: 'Book Free Trial',
        },
        bn: {
          title: 'কুরআন তিলাওয়াত ও তাজবীদ',
          subtitle: 'সব বয়সের জন্য · প্রাথমিক থেকে দক্ষ স্তর',
          description:
            'ধৈর্যশীল ১-অন-১ তত্ত্বাবধানে মাখরাজ, সিফাত ও শুদ্ধ তাজবীদসহ সাবলীল কুরআন তিলাওয়াত অর্জন করুন।',
          ageGroup: '৬ বছর থেকে প্রবীণ',
          ctaLabel: 'ফ্রি ট্রায়াল বুক করুন',
        },
        ar: {
          title: 'تلاوة القرآن والتجويد',
          subtitle: 'لجميع الأعمار · من المبتدئ إلى المتقن',
          description:
            'إتقان مخارج الحروف وصفاتها وتصحيح التلاوة عبر جلسات فردية هادئة ومستمرة.',
          ageGroup: 'من 6 سنوات فما فوق',
          ctaLabel: 'احجز حصة تجريبية',
        },
      },
      updatedAt: nowIso(),
    },
    {
      id: 'crs_hifz',
      slug: 'hifz-memorization',
      order: 2,
      focusAreas: ['Sabak (New Lesson)', 'Sabki (Recent Review)', 'Manzil (Long-Term Retention)'],
      onboardingFlow: 'assessment_then_trial',
      flowConfig: {
        assessmentQuestions: [
          'Can the learner currently read Arabic script fluently from the Mushaf?',
          'How many Juz or Surahs have already been memorized?',
          'How many minutes per day can the learner dedicate to home revision?',
        ],
        stripePaymentLink: 'https://buy.stripe.com/test_tazdeed_hifz',
      },
      isPublished: true,
      translations: {
        en: {
          title: 'Hifz & Structured Memorization',
          subtitle: 'Guided by a fluent English-speaking Hafiz',
          description:
            'Disciplined daily memorization built around Sabak, Sabki, and Manzil cycles tailored to school or work schedules.',
          ageGroup: 'Ages 7 to Adult',
          ctaLabel: 'Start Hifz Assessment',
        },
        bn: {
          title: 'হিফজ ও পরিকল্পিত কুরআন মুখস্থকরণ',
          subtitle: 'ইংরেজিতে সাবলীল হাফেজ শিক্ষকের তত্ত্বাবধানে',
          description:
            'স্কুল বা চাকরির পাশাপাশি সবক, সবকি ও মঞ্জিল পদ্ধতিতে টেকসই কুরআন মুখস্থকরণের সুশৃঙ্খল রোডম্যাপ।',
          ageGroup: '৭ বছর থেকে প্রাপ্তবয়স্ক',
          ctaLabel: 'হিফজ অ্যাসেসমেন্ট শুরু করুন',
        },
        ar: {
          title: 'حفظ القرآن الكريم المنهجي',
          subtitle: 'بإشراف حافظ متقن للغة الإنجليزية',
          description:
            'خطة متوازنة للحفظ والمراجعة اليومية (السبق والسبقي والمنزل) تناسب جدول الدراسة والعمل.',
          ageGroup: 'من 7 سنوات فما فوق',
          ctaLabel: 'ابدأ تقييم الحفظ',
        },
      },
      updatedAt: nowIso(),
    },
    {
      id: 'crs_kids_foundations',
      slug: 'kids-islamic-foundations',
      order: 3,
      focusAreas: ['Daily Duas & Salah', 'Prophetic Character (Adab)', 'Living Islamic Stories'],
      onboardingFlow: 'trial_then_subscribe',
      flowConfig: {
        stripePaymentLink: 'https://buy.stripe.com/test_tazdeed_kids',
      },
      isPublished: true,
      translations: {
        en: {
          title: 'Kids Islamic Foundations & Character',
          subtitle: 'Warm Tarbiyah for growing minds',
          description:
            'Combines gentle Quran recitation with essential beliefs, Salah practice, prophetic manners, and confident Muslim identity.',
          ageGroup: 'Ages 5 to 14',
          ctaLabel: 'Book Child’s Free Trial',
        },
        bn: {
          title: 'শিশুদের দ্বীনি বুনিয়াদ ও চরিত্র গঠন',
          subtitle: 'ভালোবাসা ও আদবের সাথে তারবিয়াহ',
          description:
            'শুদ্ধ কুরআন শিক্ষার পাশাপাশি সালাত, দৈনন্দিন দুআ, নববী আখলাক ও সুস্থ আত্মপরিচয় গড়ে তোলার প্রোগ্রাম।',
          ageGroup: '৫ থেকে ১৪ বছর',
          ctaLabel: 'সন্তানের ফ্রি ট্রায়াল বুক করুন',
        },
        ar: {
          title: 'الأسس الإسلامية وبناء الشخصية للأطفال',
          subtitle: 'تربية دافئة لعقول ناشئة',
          description:
            'يجمع بين التلاوة الميسّرة والعقيدة والصلاة والآداب النبوية وبناء الهوية المسلمة الواثقة.',
          ageGroup: 'من 5 إلى 14 سنة',
          ctaLabel: 'احجز حصة تجريبية لطفلك',
        },
      },
      updatedAt: nowIso(),
    },
    {
      id: 'crs_adult_deen',
      slug: 'adult-deen-reflection',
      order: 4,
      focusAreas: ['Quranic Reflection', 'Modern Thought & Purpose', 'Personal Discipline & Culture'],
      onboardingFlow: 'inquiry_consultation',
      flowConfig: {
        whatsappNumber: '+8801700000000',
      },
      isPublished: true,
      translations: {
        en: {
          title: 'Adult Deen, Reflection & Personal Growth',
          subtitle: 'Faith integrated with modern life',
          description:
            'Thoughtful 1-on-1 study pairing Quranic reflection with essential fiqh, critical thinking, self-development, and purposeful living.',
          ageGroup: 'Ages 16 to Senior',
          ctaLabel: 'Request Consultation',
        },
        bn: {
          title: 'প্রাপ্তবয়স্কদের দ্বীন, চিন্তাশীলতা ও আত্মউন্নয়ন',
          subtitle: 'দ্বীন ও আধুনিক জীবনের ভারসাম্যপূর্ণ সমন্বয়',
          description:
            'কুরআন অনুধাবনের পাশাপাশি মৌলিক দ্বীনি জ্ঞান, আধুনিক চিন্তাধারা, আত্মউন্নয়ন ও সুস্থ সংস্কৃতিচর্চার ১-অন-১ মেন্টরশিপ।',
          ageGroup: '১৬ বছর থেকে প্রবীণ',
          ctaLabel: 'কনসালটেশন রিকোয়েস্ট করুন',
        },
        ar: {
          title: 'الدين والتدبر وتطوير الذات للكبار',
          subtitle: 'تكامل الإيمان مع الحياة المعاصرة',
          description:
            'دراسة فردية تجمع بين تدبر القرآن وفقه الأساسيات والتفكير النقدي وتطوير الذات والثقافة الراقية.',
          ageGroup: 'من 16 سنة فما فوق',
          ctaLabel: 'اطلب استشارة خاصة',
        },
      },
      updatedAt: nowIso(),
    },
    {
      id: 'crs_qaida_arabic',
      slug: 'qaida-arabic-readiness',
      order: 5,
      focusAreas: ['Arabic Alphabet Recognition', 'Joining & Vowels', 'First Mushaf Transition'],
      onboardingFlow: 'free_scholarship',
      flowConfig: {
        scholarshipNote:
          'Need-based free seats are open each quarter for beginners taking their very first step into reading the Quran.',
      },
      isPublished: true,
      translations: {
        en: {
          title: 'Qaida & Arabic Reading Readiness',
          subtitle: 'From the very first letter to reading',
          description:
            'Step-by-step phonetics and Noorani Qaida mastery designed for complete beginners—children and adults starting from scratch.',
          ageGroup: 'All Beginners',
          ctaLabel: 'Apply / Start Track',
        },
        bn: {
          title: 'কায়দা ও আরবি পড়া শেখার প্রাথমিক স্তর',
          subtitle: 'একদম শুরু থেকে কুরআন পড়ার প্রস্তুতি',
          description:
            'নূরানী কায়দা ও হরফ পরিচিতির সহজ ধাপ অনুসরণ করে একদম শূন্য থেকে শুদ্ধভাবে কুরআন পড়ার সক্ষমতা অর্জন।',
          ageGroup: 'সকল নতুন শিক্ষার্থী',
          ctaLabel: 'আবেদন / শুরু করুন',
        },
        ar: {
          title: 'القاعدة النورانية وتأسيس القراءة العربية',
          subtitle: 'من الحرف الأول حتى قراءة المصحف',
          description:
            'برنامج تأسيسي متدرج لتعليم الحروف والحركات والربط الصوتي للمبتدئين من الصفر.',
          ageGroup: 'لجميع المبتدئين',
          ctaLabel: 'قدّم على المسار',
        },
      },
      updatedAt: nowIso(),
    },
  ],
  packages: [
    {
      id: 'pkg_foundation',
      slug: 'foundation-2x',
      monthlyFeeUsd: 60,
      sessionsPerWeek: 2,
      minutesPerSession: 30,
      featured: false,
      onboardingFlow: 'trial_then_subscribe',
      flowConfig: {
        stripePaymentLink: 'https://buy.stripe.com/test_tazdeed_60',
      },
      isPublished: true,
      translations: {
        en: {
          name: 'Foundation Pace',
          audience: 'For young children & busy professionals',
          summary: 'Steady twice-weekly 1-on-1 rhythm with monthly progress report and homework guidance.',
          ctaLabel: 'Start with Free Trial',
        },
        bn: {
          name: 'ফাউন্ডেশন প্ল্যান',
          audience: 'ছোট শিশু ও ব্যস্ত পেশাজীবীদের জন্য',
          summary: 'সপ্তাহে ২ দিন ১-অন-১ ক্লাস, হোমওয়ার্ক গাইড এবং মাসিক প্রগ্রেস রিপোর্ট।',
          ctaLabel: 'ফ্রি ট্রায়াল দিয়ে শুরু করুন',
        },
        ar: {
          name: 'باقة التأسيس',
          audience: 'للأطفال الصغار والمهنيين المشغولين',
          summary: 'حصتان فرديتان أسبوعيًا مع متابعة الواجبات وتقرير تقدم شهري.',
          ctaLabel: 'ابدأ بحصة تجريبية',
        },
      },
      updatedAt: nowIso(),
    },
    {
      id: 'pkg_standard',
      slug: 'standard-3x',
      monthlyFeeUsd: 95,
      sessionsPerWeek: 3,
      minutesPerSession: 45,
      featured: true,
      onboardingFlow: 'trial_then_subscribe',
      flowConfig: {
        stripePaymentLink: 'https://buy.stripe.com/test_tazdeed_95',
      },
      isPublished: true,
      translations: {
        en: {
          name: 'Standard Academy',
          audience: 'Most chosen for Tajweed & Kids Tarbiyah',
          summary: 'Balanced three-day cadence pairing Quran fluency with foundational Deen and character reflection.',
          ctaLabel: 'Book Free Trial',
        },
        bn: {
          name: 'স্ট্যান্ডার্ড একাডেমি',
          audience: 'তাজবীদ ও শিশুদের তারবিয়াহর জন্য জনপ্রিয়',
          summary: 'সপ্তাহে ৩ দিন ৪৫ মিনিটের ১-অন-১ ক্লাস—কুরআন ও দ্বীনি চরিত্র গঠনের ভারসাম্যপূর্ণ রুটিন।',
          ctaLabel: 'ফ্রি ট্রায়াল বুক করুন',
        },
        ar: {
          name: 'الباقة القياسية',
          audience: 'الأكثر اختيارًا للتجويد وتربية الأطفال',
          summary: 'ثلاث حصص أسبوعيًا لمدة 45 دقيقة تجمع بين إتقان التلاوة وبناء الشخصية.',
          ctaLabel: 'احجز حصة تجريبية',
        },
      },
      updatedAt: nowIso(),
    },
    {
      id: 'pkg_dedicated',
      slug: 'dedicated-4x',
      monthlyFeeUsd: 145,
      sessionsPerWeek: 4,
      minutesPerSession: 45,
      featured: false,
      onboardingFlow: 'direct_checkout',
      flowConfig: {
        stripePaymentLink: 'https://buy.stripe.com/test_tazdeed_145',
      },
      isPublished: true,
      translations: {
        en: {
          name: 'Dedicated Mastery',
          audience: 'For accelerated fluency & part-time Hifz',
          summary: 'Four weekly live sessions with structured weekly revision checkpoints and Guardian reports.',
          ctaLabel: 'Enroll Directly via Stripe',
        },
        bn: {
          name: 'ডেডিকেটেড মাস্টারি',
          audience: 'দ্রুত দক্ষতা ও পার্ট-টাইম হিফজের জন্য',
          summary: 'সপ্তাহে ৪ দিন লাইভ সেশন, সাপ্তাহিক রিভিশন চেকপয়েন্ট এবং অভিভাবক রিপোর্ট।',
          ctaLabel: 'সরাসরি Stripe-এ ভর্তি হোন',
        },
        ar: {
          name: 'باقة الإتقان',
          audience: 'للتقدم السريع والحفظ الجزئي',
          summary: 'أربع حصص أسبوعية مباشرة مع مراجعة منظمة وتقارير دورية لولي الأمر.',
          ctaLabel: 'سجّل مباشرة عبر Stripe',
        },
      },
      updatedAt: nowIso(),
    },
    {
      id: 'pkg_intensive',
      slug: 'intensive-hifz-5x',
      monthlyFeeUsd: 195,
      sessionsPerWeek: 5,
      minutesPerSession: 60,
      featured: false,
      onboardingFlow: 'assessment_then_trial',
      flowConfig: {
        stripePaymentLink: 'https://buy.stripe.com/test_tazdeed_195',
        assessmentQuestions: [
          'Target Hifz completion timeframe (e.g., 2 years, 3 years, or Surah-by-Surah)?',
          'Is a parent available 15 minutes daily to hear home revision?',
        ],
      },
      isPublished: true,
      translations: {
        en: {
          name: 'Intensive Hifz Track',
          audience: 'For full-commitment Hifz & mentorship',
          summary: 'Five full 60-minute sessions weekly with daily Sabak, Sabki, and Manzil tracking with our Hafiz.',
          ctaLabel: 'Start Hifz Assessment',
        },
        bn: {
          name: 'ইনটেনসিভ হিফজ ট্র্যাক',
          audience: 'পূর্ণাঙ্গ হিফজ ও নিবিড় মেন্টরশিপের জন্য',
          summary: 'সপ্তাহে ৫ দিন ৬০ মিনিট করে হাফেজ শিক্ষকের সাথে নিয়মিত সবক, সবকি ও মঞ্জিল ট্র্যাকিং।',
          ctaLabel: 'হিফজ অ্যাসেসমেন্ট শুরু করুন',
        },
        ar: {
          name: 'مسار الحفظ المكثف',
          audience: 'للحفظ الكامل والمتابعة اليومية',
          summary: 'خمس حصص أسبوعيًا لمدة 60 دقيقة بمتابعة يومية للسبق والسبقي والمنزل.',
          ctaLabel: 'ابدأ تقييم الحفظ',
        },
      },
      updatedAt: nowIso(),
    },
  ],
  teachers: [
    {
      id: 'tch_hafiz_brother',
      name: 'Hafiz Yusuf Rahman',
      email: 'yusuf@tazdeed.com',
      avatarUrl: '/images/instructor_portrait_hafiz.jpg',
      isHafiz: true,
      languages: ['English', 'Bengali', 'Arabic (Recitation)'],
      timezone: 'Asia/Dhaka',
      specialties: ['Quran Reading & Tajweed', 'Hifz Memorization', 'Noorani Qaida'],
      weeklyAvailability: [
        { dayOfWeek: 1, startHourUtc: 12, endHourUtc: 18 },
        { dayOfWeek: 2, startHourUtc: 12, endHourUtc: 18 },
        { dayOfWeek: 3, startHourUtc: 12, endHourUtc: 18 },
        { dayOfWeek: 4, startHourUtc: 12, endHourUtc: 18 },
        { dayOfWeek: 6, startHourUtc: 10, endHourUtc: 16 },
      ],
      translations: {
        en: {
          roleTitle: 'Lead Quran & Hifz Instructor (Hafiz)',
          bio: 'A certified Hafiz of the Quran known for calm patience, crisp Tajweed correction, and fluent conversational English—helping international children and adults love their daily Mushaf time.',
        },
        bn: {
          roleTitle: 'প্রধান কুরআন ও হিফজ শিক্ষক (হাফেজ)',
          bio: 'ইংরেজিতে সাবলীল কথোপকথনে দক্ষ হাফেজে কুরআন। শিশু থেকে প্রাপ্তবয়স্ক শিক্ষার্থীদের জন্য ধৈর্যশীল তাজবীদ ও হিফজ মেন্টরশিপ পরিচালনা করেন।',
        },
        ar: {
          roleTitle: 'معلم القرآن والحفظ الرئيسي (حافظ)',
          bio: 'حافظ لكتاب الله ومتقن للغة الإنجليزية، يتميز بالصبر والدقة في تصحيح التجويد وبناء علاقة محبة مع القرآن.',
        },
      },
      updatedAt: nowIso(),
    },
    {
      id: 'tch_founder',
      name: 'Ustadh Tariqul Islam',
      email: 'contact.knltc@gmail.com',
      avatarUrl: '/images/instructor_portrait_founder.jpg',
      isHafiz: false,
      languages: ['English', 'Bengali'],
      timezone: 'Asia/Dhaka',
      specialties: ['Kids Islamic Foundations', 'Adult Deen & Reflection', 'Curriculum & Mentorship'],
      weeklyAvailability: [
        { dayOfWeek: 0, startHourUtc: 13, endHourUtc: 18 },
        { dayOfWeek: 2, startHourUtc: 14, endHourUtc: 19 },
        { dayOfWeek: 4, startHourUtc: 14, endHourUtc: 19 },
        { dayOfWeek: 5, startHourUtc: 13, endHourUtc: 17 },
      ],
      translations: {
        en: {
          roleTitle: 'Founder & Lead Islamic Educator',
          bio: 'Dedicated to bridging authentic Islamic grounding with thoughtful modern perspective, character formation, and purposeful self-development for youth and adults.',
        },
        bn: {
          roleTitle: 'প্রতিষ্ঠাতা ও প্রধান ইসলামিক এডুকেটর',
          bio: 'দ্বীনি মৌলিক শিক্ষার সাথে আধুনিক চিন্তাধারা, আত্মউন্নয়ন ও সুস্থ সংস্কৃতিচর্চার সমন্বয়ে নতুন প্রজন্ম গড়ে তোলার লক্ষ্যে Tazdeed প্রতিষ্ঠা করেছেন।',
        },
        ar: {
          roleTitle: 'المؤسس والمعلم التربوي الأول',
          bio: 'يركّز على ربط التربية الإسلامية الأصيلة بالتفكير المعاصر وتطوير الذات وبناء الثقافة الواعية للناشئة والكبار.',
        },
      },
      updatedAt: nowIso(),
    },
  ],
  students: [
    {
      id: 'stu_zayd',
      fullName: 'Zayd Siddiqui',
      email: 'zayd.siddiqui@family.example',
      whatsapp: '+447700900123',
      age: 10,
      timezone: 'Europe/London',
      preferredLanguage: 'en',
      courseId: 'crs_hifz',
      teacherId: 'tch_hafiz_brother',
      packageId: 'pkg_standard',
      monthlyFeeUsd: 95,
      status: 'active',
      quranProgress: {
        currentSurah: 'Surah Al-Mulk (67)',
        currentAyah: 18,
        juzCompleted: 2,
        hifzSabak: 'Al-Mulk 15–18',
        hifzSabki: 'Al-Mulk 1–14',
        hifzManzil: 'Juz 30 (An-Naba to An-Nas)',
        tajweedLevel: 84,
      },
      updatedAt: nowIso(),
    },
    {
      id: 'stu_amina',
      fullName: 'Amina Siddiqui',
      email: 'amina.siddiqui@family.example',
      whatsapp: '+447700900123',
      age: 7,
      timezone: 'Europe/London',
      preferredLanguage: 'en',
      courseId: 'crs_kids_foundations',
      teacherId: 'tch_founder',
      packageId: 'pkg_foundation',
      monthlyFeeUsd: 60,
      status: 'active',
      quranProgress: {
        currentSurah: 'Surah Ad-Duha (93)',
        currentAyah: 11,
        juzCompleted: 0,
        hifzSabak: 'Surah Ash-Sharh 1–4',
        hifzSabki: 'Surah Ad-Duha complete',
        hifzManzil: 'Last 10 Surahs',
        tajweedLevel: 76,
      },
      updatedAt: nowIso(),
    },
    {
      id: 'stu_omar',
      fullName: 'Omar Farooq',
      email: 'omar.farooq@example.com',
      whatsapp: '+14165550199',
      age: 34,
      timezone: 'America/Toronto',
      preferredLanguage: 'en',
      courseId: 'crs_quran_tajweed',
      teacherId: 'tch_hafiz_brother',
      packageId: 'pkg_dedicated',
      monthlyFeeUsd: 145,
      status: 'active',
      quranProgress: {
        currentSurah: 'Surah Al-Kahf (18)',
        currentAyah: 46,
        juzCompleted: 5,
        hifzSabak: 'Tajweed: Idgham & Ikhfa application',
        hifzSabki: 'Al-Kahf 1–31 fluency',
        hifzManzil: 'Juz 1–5 reading review',
        tajweedLevel: 89,
      },
      updatedAt: nowIso(),
    },
  ],
  guardians: [
    {
      id: 'grd_siddiqui',
      fullName: 'Dr. Nadia Siddiqui',
      email: 'nadia.siddiqui@family.example',
      whatsapp: '+447700900123',
      timezone: 'Europe/London',
      preferredLanguage: 'en',
      billingEmail: 'nadia.siddiqui@family.example',
      updatedAt: nowIso(),
    },
  ],
  links: [
    {
      id: 'lnk_1',
      guardianId: 'grd_siddiqui',
      studentId: 'stu_zayd',
      relationship: 'parent',
      linkedBy: 'guardian_signup',
      createdAt: nowIso(),
    },
    {
      id: 'lnk_2',
      guardianId: 'grd_siddiqui',
      studentId: 'stu_amina',
      relationship: 'parent',
      linkedBy: 'guardian_signup',
      createdAt: nowIso(),
    },
  ],
  onboardingRequests: [
    {
      id: 'req_trial_1',
      flowType: 'trial_then_subscribe',
      courseId: 'crs_quran_tajweed',
      packageId: 'pkg_standard',
      applicantRole: 'guardian',
      studentName: 'Ibrahim Hasan',
      studentAge: 12,
      guardianName: 'Kamrul Hasan',
      email: 'kamrul.hasan@example.com',
      whatsapp: '+16475550142',
      timezone: 'America/New_York',
      preferredLanguage: 'en',
      requestedSlotUtc: offsetDaysIso(2, 15),
      notes: 'Reads short surahs; wants to refine Madd and Ghunnah rules.',
      status: 'trial_booked',
      meetLink: 'https://meet.google.com/tzd-trial-demo',
      createdAt: nowIso(),
      updatedAt: nowIso(),
    },
    {
      id: 'req_consult_2',
      flowType: 'inquiry_consultation',
      courseId: 'crs_adult_deen',
      applicantRole: 'student',
      studentName: 'Mariam Al-Mansoor',
      studentAge: 29,
      email: 'mariam.m@example.com',
      whatsapp: '+971505550188',
      timezone: 'Asia/Dubai',
      preferredLanguage: 'ar',
      notes: 'Looking for structured Quran reflection and weekly personal development study.',
      status: 'new',
      createdAt: nowIso(),
      updatedAt: nowIso(),
    },
  ],
  sessions: [
    {
      id: 'ses_1',
      studentId: 'stu_zayd',
      teacherId: 'tch_hafiz_brother',
      courseId: 'crs_hifz',
      scheduledStartUtc: offsetDaysIso(1, 16),
      durationMins: 45,
      status: 'scheduled',
      meetLink: 'https://meet.google.com/tzd-zayd-hifz',
      updatedAt: nowIso(),
    },
    {
      id: 'ses_2',
      studentId: 'stu_amina',
      teacherId: 'tch_founder',
      courseId: 'crs_kids_foundations',
      scheduledStartUtc: offsetDaysIso(1, 17),
      durationMins: 30,
      status: 'scheduled',
      meetLink: 'https://meet.google.com/tzd-amina-kids',
      updatedAt: nowIso(),
    },
    {
      id: 'ses_3',
      studentId: 'stu_omar',
      teacherId: 'tch_hafiz_brother',
      courseId: 'crs_quran_tajweed',
      scheduledStartUtc: offsetDaysIso(2, 14),
      durationMins: 45,
      status: 'scheduled',
      meetLink: 'https://meet.google.com/tzd-omar-tajweed',
      updatedAt: nowIso(),
    },
    {
      id: 'ses_prev_1',
      studentId: 'stu_zayd',
      teacherId: 'tch_hafiz_brother',
      courseId: 'crs_hifz',
      scheduledStartUtc: offsetDaysIso(-2, 16),
      durationMins: 45,
      status: 'completed',
      meetLink: 'https://meet.google.com/tzd-zayd-hifz',
      surahAyahCovered: 'Surah Al-Mulk 11–18',
      sabakNote: 'Clean Qalqalah on verse 14; steady breath control.',
      tajweedScore: 5,
      fluencyScore: 4,
      adabScore: 5,
      teacherSummary: 'Excellent focus today. Ready to proceed to Ayah 19–24 next session.',
      updatedAt: nowIso(),
    },
  ],
  homework: [
    {
      id: 'hw_1',
      studentId: 'stu_zayd',
      teacherId: 'tch_hafiz_brother',
      sessionId: 'ses_prev_1',
      title: 'Memorize Surah Al-Mulk Ayat 19–22 & Review 1–18',
      instructions: 'Recite verses 1–18 aloud once after Maghrib, then repeat verses 19–22 ten times slowly watching Ghunnah.',
      dueDate: offsetDaysIso(1, 16).slice(0, 10),
      status: 'assigned',
      updatedAt: nowIso(),
    },
    {
      id: 'hw_2',
      studentId: 'stu_amina',
      teacherId: 'tch_founder',
      title: 'Practice Dua before Sleeping & Surah Ash-Sharh 1–4',
      instructions: 'Read Surah Ash-Sharh verses 1–4 with your parent and share one act of kindness you practiced this week.',
      dueDate: offsetDaysIso(2, 17).slice(0, 10),
      studentSubmissionNote: 'Practiced with Mum after Isha and helped organize my brother’s books.',
      status: 'submitted',
      updatedAt: nowIso(),
    },
    {
      id: 'hw_3',
      studentId: 'stu_omar',
      teacherId: 'tch_hafiz_brother',
      title: 'Surah Al-Kahf Verses 32–46 Slow Tajweed Recitation',
      instructions: 'Mark every Ikhfa and Madd Munfasil in pencil before reciting aloud.',
      dueDate: offsetDaysIso(2, 14).slice(0, 10),
      status: 'assigned',
      updatedAt: nowIso(),
    },
  ],
  reports: [
    {
      id: 'rep_zayd_1',
      studentId: 'stu_zayd',
      teacherId: 'tch_hafiz_brother',
      monthKey: '2026-11',
      attendanceRate: 100,
      sessionsCompleted: 12,
      quranMilestone: 'Completed Juz 30 review + Surah Al-Mulk 1–18',
      tajweedRating: 5,
      memorizationRating: 4,
      characterReflection: 'Consistent respectful etiquette, punctual in joining sessions, and enthusiastic during Sabki review.',
      publishedAt: offsetDaysIso(-14, 10),
    },
    {
      id: 'rep_amina_1',
      studentId: 'stu_amina',
      teacherId: 'tch_founder',
      monthKey: '2026-11',
      attendanceRate: 92,
      sessionsCompleted: 8,
      quranMilestone: 'Surah Ad-Duha mastered + Wudu & Salah sequence',
      tajweedRating: 4,
      memorizationRating: 5,
      characterReflection: 'Warm curiosity in prophetic stories and growing confidence reciting aloud.',
      publishedAt: offsetDaysIso(-14, 11),
    },
  ],
  payments: [
    {
      id: 'pay_zayd_dec',
      studentId: 'stu_zayd',
      guardianId: 'grd_siddiqui',
      packageId: 'pkg_standard',
      monthKey: '2026-12',
      amountUsd: 95,
      status: 'paid',
      stripePaymentLink: 'https://buy.stripe.com/test_tazdeed_95',
      paidAt: offsetDaysIso(-10, 9),
      updatedAt: nowIso(),
    },
    {
      id: 'pay_amina_dec',
      studentId: 'stu_amina',
      guardianId: 'grd_siddiqui',
      packageId: 'pkg_foundation',
      monthKey: '2026-12',
      amountUsd: 60,
      status: 'due',
      stripePaymentLink: 'https://buy.stripe.com/test_tazdeed_60',
      updatedAt: nowIso(),
    },
    {
      id: 'pay_omar_dec',
      studentId: 'stu_omar',
      packageId: 'pkg_dedicated',
      monthKey: '2026-12',
      amountUsd: 145,
      status: 'paid',
      stripePaymentLink: 'https://buy.stripe.com/test_tazdeed_145',
      paidAt: offsetDaysIso(-8, 12),
      updatedAt: nowIso(),
    },
  ],
  syncLogs: [],
};

export function getBootstrapPayload(): AcademyBootstrapPayload {
  const supabase = getSupabaseClient();
  return {
    dataSource: supabase ? 'supabase' : 'local-preview',
    hasSupabaseConfig: Boolean(supabase),
    hasStripeConfig: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
    hasAdminPasscodeEnv: hasAdminPasscodeEnv(),
    isAdminClaimed: isAdminClaimed(),
    defaultSpreadsheetId: process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() || '',
    courses: [...db.courses].sort((a, b) => a.order - b.order),
    packages: db.packages,
    teachers: db.teachers,
  };
}

export function getPortalStateForSession(session: Omit<AuthSession, 'token'>): PortalStatePayload {
  if (session.role === 'admin') {
    return {
      students: db.students,
      guardians: db.guardians,
      links: db.links,
      onboardingRequests: db.onboardingRequests,
      sessions: db.sessions,
      homework: db.homework,
      reports: db.reports,
      payments: db.payments,
      syncLogs: db.syncLogs,
    };
  }

  if (session.role === 'teacher') {
    const teacherStudents = db.students.filter((s) => s.teacherId === session.actorId);
    const studentIds = new Set(teacherStudents.map((s) => s.id));
    return {
      students: teacherStudents,
      guardians: db.guardians.filter((g) =>
        db.links.some((l) => l.guardianId === g.id && studentIds.has(l.studentId))
      ),
      links: db.links.filter((l) => studentIds.has(l.studentId)),
      onboardingRequests: db.onboardingRequests,
      sessions: db.sessions.filter((s) => s.teacherId === session.actorId),
      homework: db.homework.filter((h) => h.teacherId === session.actorId),
      reports: db.reports.filter((r) => r.teacherId === session.actorId),
      payments: [],
      syncLogs: [],
    };
  }

  if (session.role === 'guardian') {
    const myLinks = db.links.filter((l) => l.guardianId === session.actorId);
    const childIds = new Set(myLinks.map((l) => l.studentId));
    return {
      students: db.students.filter((s) => childIds.has(s.id)),
      guardians: db.guardians.filter((g) => g.id === session.actorId),
      links: myLinks,
      onboardingRequests: db.onboardingRequests.filter(
        (r) => r.email.toLowerCase() === session.email.toLowerCase()
      ),
      sessions: db.sessions.filter((s) => childIds.has(s.studentId)),
      homework: db.homework.filter((h) => childIds.has(h.studentId)),
      reports: db.reports.filter((r) => childIds.has(r.studentId)),
      payments: db.payments.filter(
        (p) => p.guardianId === session.actorId || childIds.has(p.studentId)
      ),
      syncLogs: [],
    };
  }

  // student role
  return {
    students: db.students.filter((s) => s.id === session.actorId),
    guardians: [],
    links: db.links.filter((l) => l.studentId === session.actorId),
    onboardingRequests: [],
    sessions: db.sessions.filter((s) => s.studentId === session.actorId),
    homework: db.homework.filter((h) => h.studentId === session.actorId),
    reports: db.reports.filter((r) => r.studentId === session.actorId),
    payments: db.payments.filter((p) => p.studentId === session.actorId && !p.guardianId),
    syncLogs: [],
  };
}

export function computeAvailableSlots(teacherId?: string, daysAhead = 7): Array<{
  utcIso: string;
  teacherId: string;
  teacherName: string;
}> {
  const targetTeachers = teacherId
    ? db.teachers.filter((t) => t.id === teacherId)
    : db.teachers;
  const booked = new Set<string>();
  for (const s of db.sessions) {
    if (s.status !== 'cancelled') booked.add(`${s.teacherId}|${s.scheduledStartUtc.slice(0, 13)}`);
  }
  for (const r of db.onboardingRequests) {
    if (r.requestedSlotUtc && r.status !== 'enrolled') {
      booked.add(`any|${r.requestedSlotUtc.slice(0, 13)}`);
    }
  }

  const results: Array<{ utcIso: string; teacherId: string; teacherName: string }> = [];
  const base = new Date();
  for (let d = 1; d <= daysAhead; d++) {
    const candidateDay = new Date(base);
    candidateDay.setUTCDate(base.getUTCDate() + d);
    const dow = candidateDay.getUTCDay();
    for (const teacher of targetTeachers) {
      const blocks = teacher.weeklyAvailability.filter((w) => w.dayOfWeek === dow);
      for (const block of blocks) {
        for (let hour = block.startHourUtc; hour < block.endHourUtc; hour++) {
          const slotDate = new Date(candidateDay);
          slotDate.setUTCHours(hour, 0, 0, 0);
          const iso = slotDate.toISOString();
          const key = `${teacher.id}|${iso.slice(0, 13)}`;
          if (!booked.has(key) && !booked.has(`any|${iso.slice(0, 13)}`)) {
            results.push({ utcIso: iso, teacherId: teacher.id, teacherName: teacher.name });
          }
        }
      }
    }
  }
  return results.slice(0, 28);
}

/**
 * Sync helper: syncs changed entities to Supabase if server credentials are configured.
 * Silently skips if running in local-preview mode.
 */
export async function mirrorToSupabaseIfConfigured(table: string, row: Record<string, unknown>) {
  const client = getSupabaseClient();
  if (!client) return;
  try {
    await client.from(table).upsert(row);
  } catch (err) {
    console.warn(`[Supabase sync warning on ${table}]`, err);
  }
}
