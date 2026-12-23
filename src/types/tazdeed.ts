export type LanguageCode =
  | 'en'
  | 'zh'
  | 'hi'
  | 'es'
  | 'ar'
  | 'fr'
  | 'bn'
  | 'pt'
  | 'id'
  | 'ur'
  | 'ru'
  | 'de'
  | 'ja'
  | 'tr'
  | 'fa'
  | 'ps'
  | 'prs'
  | 'ms'
  | 'uz'
  | 'sw'
  | 'vi';

export interface LanguageMeta {
  code: LanguageCode;
  name: string;
  nativeName: string;
  dir: 'ltr' | 'rtl';
}

export type PortalRole = 'student' | 'guardian' | 'teacher';

export type UserRole = 'admin' | PortalRole;

export interface CredentialStatusItem {
  role: PortalRole;
  actorId: string;
  hasPassword: boolean;
  updatedAt: string;
}

export type OnboardingFlowType =
  | 'trial_then_subscribe'
  | 'direct_checkout'
  | 'inquiry_consultation'
  | 'assessment_then_trial'
  | 'free_scholarship';

export interface CourseTranslation {
  title: string;
  subtitle: string;
  description: string;
  ageGroup: string;
  ctaLabel?: string;
}

export interface PackageTranslation {
  name: string;
  audience: string;
  summary: string;
  ctaLabel?: string;
}

export interface TeacherTranslation {
  roleTitle: string;
  bio: string;
}

export type TranslationMap<T> = { en: T } & Partial<Record<LanguageCode, Partial<T>>>;

export interface FlowConfig {
  stripePaymentLink?: string;
  assessmentQuestions?: string[];
  scholarshipNote?: string;
  whatsappNumber?: string;
}

export interface Course {
  id: string;
  slug: string;
  order: number;
  imageUrl?: string;
  focusAreas: string[];
  onboardingFlow: OnboardingFlowType;
  flowConfig: FlowConfig;
  isPublished: boolean;
  translations: TranslationMap<CourseTranslation>;
  updatedAt: string;
}

export interface TuitionPackage {
  id: string;
  slug: string;
  monthlyFeeUsd: number;
  sessionsPerWeek: number;
  minutesPerSession: number;
  featured: boolean;
  onboardingFlow: OnboardingFlowType;
  flowConfig: FlowConfig;
  isPublished: boolean;
  translations: TranslationMap<PackageTranslation>;
  updatedAt: string;
}

export interface WeeklySlot {
  dayOfWeek: number; // 0 = Sun ... 6 = Sat
  startHourUtc: number; // 0..23
  endHourUtc: number; // 1..24
}

export interface Teacher {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  isHafiz: boolean;
  languages: string[];
  timezone: string;
  specialties: string[];
  weeklyAvailability: WeeklySlot[];
  translations: TranslationMap<TeacherTranslation>;
  updatedAt: string;
}

export interface HeroPillar {
  value: string;
  label: string;
}

export interface RoadmapStep {
  id: string;
  numberLabel: string;
  title: string;
  description: string;
}

export interface SiteSettings {
  brandName: string;
  heroKicker: string;
  heroTitle: string;
  heroSubtitle: string;
  heroPillars: HeroPillar[];
  visionTitle: string;
  visionSubtitle: string;
  roadmapSteps: RoadmapStep[];
  footerTagline: string;
  contactEmail: string;
  contactWhatsapp: string;
  updatedAt: string;
}

export interface Student {
  id: string;
  fullName: string;
  email: string;
  whatsapp: string;
  age: number;
  timezone: string;
  preferredLanguage: LanguageCode;
  courseId: string;
  teacherId: string;
  packageId: string;
  monthlyFeeUsd: number;
  status: 'trial' | 'active' | 'scholarship' | 'paused';
  quranProgress: {
    currentSurah: string;
    currentAyah: number;
    juzCompleted: number;
    hifzSabak: string;
    hifzSabki: string;
    hifzManzil: string;
    tajweedLevel: number; // 1-100
  };
  updatedAt: string;
}

export interface Guardian {
  id: string;
  fullName: string;
  email: string;
  whatsapp: string;
  timezone: string;
  preferredLanguage: LanguageCode;
  billingEmail: string;
  updatedAt: string;
}

export interface GuardianStudentLink {
  id: string;
  guardianId: string;
  studentId: string;
  relationship: 'parent' | 'sibling' | 'sponsor';
  linkedBy: 'guardian_signup' | 'admin';
  createdAt: string;
}

export interface OnboardingRequest {
  id: string;
  flowType: OnboardingFlowType;
  courseId: string;
  packageId?: string;
  applicantRole: 'student' | 'guardian';
  studentName: string;
  studentAge: number;
  guardianName?: string;
  email: string;
  whatsapp: string;
  timezone: string;
  preferredLanguage: LanguageCode;
  requestedSlotUtc?: string;
  assessmentAnswers?: Record<string, string>;
  notes?: string;
  status: 'new' | 'trial_booked' | 'quoted' | 'approved' | 'enrolled';
  googleEventId?: string;
  meetLink?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClassSession {
  id: string;
  studentId: string;
  teacherId: string;
  courseId: string;
  scheduledStartUtc: string;
  durationMins: number;
  status: 'scheduled' | 'completed' | 'missed' | 'cancelled';
  googleEventId?: string;
  meetLink: string;
  surahAyahCovered?: string;
  sabakNote?: string;
  tajweedScore?: number; // 1-5
  fluencyScore?: number; // 1-5
  adabScore?: number; // 1-5
  teacherSummary?: string;
  updatedAt: string;
}

export interface HomeworkTask {
  id: string;
  studentId: string;
  teacherId: string;
  sessionId?: string;
  title: string;
  instructions: string;
  dueDate: string;
  resourceDriveUrl?: string;
  studentSubmissionNote?: string;
  studentRecordingUrl?: string;
  status: 'assigned' | 'submitted' | 'reviewed';
  teacherFeedback?: string;
  updatedAt: string;
}

export interface ProgressReport {
  id: string;
  studentId: string;
  teacherId: string;
  monthKey: string; // YYYY-MM
  attendanceRate: number;
  sessionsCompleted: number;
  quranMilestone: string;
  tajweedRating: number; // 1-5
  memorizationRating: number; // 1-5
  characterReflection: string;
  driveBackupUrl?: string;
  publishedAt: string;
}

export interface PaymentRecord {
  id: string;
  studentId: string;
  guardianId?: string;
  packageId: string;
  monthKey: string;
  amountUsd: number;
  status: 'paid' | 'due' | 'scholarship';
  stripePaymentLink?: string;
  paidAt?: string;
  updatedAt: string;
}

export interface SyncLog {
  id: string;
  direction: 'push_to_sheets' | 'pull_from_sheets' | 'drive_backup' | 'calendar_event';
  summary: string;
  recordsAffected: number;
  status: 'success' | 'error';
  spreadsheetId?: string;
  timestamp: string;
}

export interface AuthSession {
  token: string;
  role: UserRole;
  actorId: string;
  displayName: string;
  email: string;
}

export interface AcademyBootstrapPayload {
  dataSource: 'google-sheet-primary' | 'supabase-cache' | 'local-preview';
  hasGoogleBackendConfig: boolean;
  hasSupabaseConfig: boolean;
  hasStripeConfig: boolean;
  hasAdminPasscodeEnv: boolean;
  isAdminClaimed: boolean;
  defaultSpreadsheetId: string;
  siteSettings: SiteSettings;
  courses: Course[];
  packages: TuitionPackage[];
  teachers: Teacher[];
}

export interface PortalStatePayload {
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
