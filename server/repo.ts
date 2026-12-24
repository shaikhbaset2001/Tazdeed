import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AcademyBootstrapPayload,
  AuthSession,
  ClassSession,
  Course,
  CredentialStatusItem,
  Guardian,
  GuardianStudentLink,
  HomeworkTask,
  OnboardingRequest,
  PaymentRecord,
  PortalRole,
  PortalStatePayload,
  ProgressReport,
  SiteSettings,
  Student,
  SyncLog,
  Teacher,
  TuitionPackage,
} from '../src/types/tazdeed.js';
import { appsScriptClient, type AppsScriptSnapshotRaw } from './appsScriptClient.js';
import {
  db,
  defaultSiteSettings,
  deleteLocalUserCredential,
  getLocalUserCredentialByActor,
  getLocalUserCredentialByEmail,
  getSupabaseClient,
  hashSecret,
  isAdminEnvConfigured,
  listLocalUserCredentials,
  localSiteSettings,
  setLocalSiteSettings,
  setLocalUserCredential,
  verifySecret,
  type AcademyDatabase,
  type UserCredentialRecord,
} from './store.js';

/**
 * =============================================================================
 * Tazdeed Dual-Tier Repository Architecture (v2.0.0)
 *
 *  1. MAIN BACKEND (100% Source of Truth) = Google Sheet + Google Drive
 *     via Apps Script Web App (`appsScriptClient`).
 *     Holds ALL 14 tabs (4 Public Master + 10 Private Operational) & ALL files.
 *
 *  2. FAST PUBLIC CACHE = Supabase (Optional Global Read & CDN Layer).
 *     Holds ONLY 4 public tables (`courses`, `packages`, `teachers`,
 *     `public_site_settings`) + 1 public media bucket (`tazdeed-media`).
 *     ZERO private student, guardian, payment, homework, report, or password
 *     records ever touch Supabase!
 * =============================================================================
 */

const PUBLIC_MEDIA_BUCKET = 'tazdeed-media';

export type AcademyUploadFolder =
  | 'courses'
  | 'teachers'
  | 'branding'
  | 'homework'
  | 'reports'
  | 'materials';

const PUBLIC_UPLOAD_FOLDERS = new Set<AcademyUploadFolder>(['courses', 'teachers', 'branding']);

let supabaseCacheClient: SupabaseClient | null | undefined = undefined;
let googlePublicCatalogCooldownUntil = 0;

function getSupabasePublicCache(): SupabaseClient | null {
  if (supabaseCacheClient === undefined) {
    supabaseCacheClient = getSupabaseClient();
  }
  return supabaseCacheClient;
}

// ── Row Mappers (Google Sheet & Supabase snake_case <-> App camelCase) ────────
const toCourseRow = (c: Course) => ({
  id: c.id,
  slug: c.slug,
  sort_order: c.order,
  image_url: c.imageUrl ?? null,
  focus_areas: c.focusAreas,
  onboarding_flow: c.onboardingFlow,
  flow_config: c.flowConfig,
  is_published: c.isPublished,
  translations: c.translations,
  updated_at: c.updatedAt,
});

const fromCourseRow = (r: Record<string, unknown>): Course => ({
  id: String(r.id),
  slug: String(r.slug),
  order: Number(r.sort_order ?? 0),
  imageUrl: r.image_url ? String(r.image_url) : undefined,
  focusAreas: (r.focus_areas as string[]) || [],
  onboardingFlow: r.onboarding_flow as Course['onboardingFlow'],
  flowConfig: (r.flow_config as Course['flowConfig']) || {},
  isPublished: Boolean(r.is_published),
  translations: r.translations as Course['translations'],
  updatedAt: String(r.updated_at || new Date().toISOString()),
});

const toPackageRow = (p: TuitionPackage) => ({
  id: p.id,
  slug: p.slug,
  monthly_fee_usd: p.monthlyFeeUsd,
  sessions_per_week: p.sessionsPerWeek,
  minutes_per_session: p.minutesPerSession,
  featured: p.featured,
  onboarding_flow: p.onboardingFlow,
  flow_config: p.flowConfig,
  is_published: p.isPublished,
  translations: p.translations,
  updated_at: p.updatedAt,
});

const fromPackageRow = (r: Record<string, unknown>): TuitionPackage => ({
  id: String(r.id),
  slug: String(r.slug),
  monthlyFeeUsd: Number(r.monthly_fee_usd ?? 0),
  sessionsPerWeek: Number(r.sessions_per_week ?? 2),
  minutesPerSession: Number(r.minutes_per_session ?? 30),
  featured: Boolean(r.featured),
  onboardingFlow: r.onboarding_flow as TuitionPackage['onboardingFlow'],
  flowConfig: (r.flow_config as TuitionPackage['flowConfig']) || {},
  isPublished: Boolean(r.is_published),
  translations: r.translations as TuitionPackage['translations'],
  updatedAt: String(r.updated_at || new Date().toISOString()),
});

const toTeacherRow = (t: Teacher) => ({
  id: t.id,
  name: t.name,
  email: t.email,
  avatar_url: t.avatarUrl ?? null,
  is_hafiz: t.isHafiz,
  languages: t.languages,
  timezone: t.timezone,
  specialties: t.specialties,
  weekly_availability: t.weeklyAvailability,
  translations: t.translations,
  updated_at: t.updatedAt,
});

const fromTeacherRow = (r: Record<string, unknown>): Teacher => ({
  id: String(r.id),
  name: String(r.name),
  email: String(r.email),
  avatarUrl: r.avatar_url ? String(r.avatar_url) : undefined,
  isHafiz: Boolean(r.is_hafiz),
  languages: (r.languages as string[]) || [],
  timezone: String(r.timezone || 'UTC'),
  specialties: (r.specialties as string[]) || [],
  weeklyAvailability: (r.weekly_availability as Teacher['weeklyAvailability']) || [],
  translations: r.translations as Teacher['translations'],
  updatedAt: String(r.updated_at || new Date().toISOString()),
});

const toStudentRow = (s: Student) => ({
  id: s.id,
  full_name: s.fullName,
  email: s.email,
  whatsapp: s.whatsapp,
  age: s.age,
  timezone: s.timezone,
  preferred_language: s.preferredLanguage,
  course_id: s.courseId,
  teacher_id: s.teacherId,
  package_id: s.packageId,
  monthly_fee_usd: s.monthlyFeeUsd,
  status: s.status,
  quran_progress: s.quranProgress,
  updated_at: s.updatedAt,
});

const fromStudentRow = (r: Record<string, unknown>): Student => ({
  id: String(r.id),
  fullName: String(r.full_name),
  email: String(r.email),
  whatsapp: String(r.whatsapp || ''),
  age: Number(r.age ?? 10),
  timezone: String(r.timezone || 'UTC'),
  preferredLanguage: (r.preferred_language as Student['preferredLanguage']) || 'en',
  courseId: String(r.course_id || ''),
  teacherId: String(r.teacher_id || ''),
  packageId: String(r.package_id || ''),
  monthlyFeeUsd: Number(r.monthly_fee_usd ?? 0),
  status: (r.status as Student['status']) || 'trial',
  quranProgress: (r.quran_progress as Student['quranProgress']) || {
    currentSurah: 'Surah Al-Fatihah (1)',
    currentAyah: 1,
    juzCompleted: 0,
    hifzSabak: 'Starting',
    hifzSabki: 'Not started',
    hifzManzil: 'Not started',
    tajweedLevel: 25,
  },
  updatedAt: String(r.updated_at || new Date().toISOString()),
});

const toGuardianRow = (g: Guardian) => ({
  id: g.id,
  full_name: g.fullName,
  email: g.email,
  whatsapp: g.whatsapp,
  timezone: g.timezone,
  preferred_language: g.preferredLanguage,
  billing_email: g.billingEmail,
  updated_at: g.updatedAt,
});

const fromGuardianRow = (r: Record<string, unknown>): Guardian => ({
  id: String(r.id),
  fullName: String(r.full_name),
  email: String(r.email),
  whatsapp: String(r.whatsapp || ''),
  timezone: String(r.timezone || 'UTC'),
  preferredLanguage: (r.preferred_language as Guardian['preferredLanguage']) || 'en',
  billingEmail: String(r.billing_email || r.email || ''),
  updatedAt: String(r.updated_at || new Date().toISOString()),
});

const toLinkRow = (l: GuardianStudentLink) => ({
  id: l.id,
  guardian_id: l.guardianId,
  student_id: l.studentId,
  relationship: l.relationship,
  linked_by: l.linkedBy,
  created_at: l.createdAt,
  updated_at: l.createdAt,
});

const fromLinkRow = (r: Record<string, unknown>): GuardianStudentLink => ({
  id: String(r.id),
  guardianId: String(r.guardian_id),
  studentId: String(r.student_id),
  relationship: (r.relationship as GuardianStudentLink['relationship']) || 'parent',
  linkedBy: (r.linked_by as GuardianStudentLink['linkedBy']) || 'admin',
  createdAt: String(r.created_at || new Date().toISOString()),
});

const toOnboardingRow = (o: OnboardingRequest) => ({
  id: o.id,
  flow_type: o.flowType,
  course_id: o.courseId,
  package_id: o.packageId ?? null,
  applicant_role: o.applicantRole,
  student_name: o.studentName,
  student_age: o.studentAge,
  guardian_name: o.guardianName ?? null,
  email: o.email,
  whatsapp: o.whatsapp,
  timezone: o.timezone,
  preferred_language: o.preferredLanguage,
  requested_slot_utc: o.requestedSlotUtc ?? null,
  assessment_answers: o.assessmentAnswers ?? null,
  notes: o.notes ?? null,
  status: o.status,
  google_event_id: o.googleEventId ?? null,
  meet_link: o.meetLink ?? null,
  created_at: o.createdAt,
  updated_at: o.updatedAt,
});

const fromOnboardingRow = (r: Record<string, unknown>): OnboardingRequest => ({
  id: String(r.id),
  flowType: r.flow_type as OnboardingRequest['flowType'],
  courseId: String(r.course_id || ''),
  packageId: r.package_id ? String(r.package_id) : undefined,
  applicantRole: r.applicant_role === 'guardian' ? 'guardian' : 'student',
  studentName: String(r.student_name),
  studentAge: Number(r.student_age ?? 10),
  guardianName: r.guardian_name ? String(r.guardian_name) : undefined,
  email: String(r.email),
  whatsapp: String(r.whatsapp || ''),
  timezone: String(r.timezone || 'UTC'),
  preferredLanguage: (r.preferred_language as OnboardingRequest['preferredLanguage']) || 'en',
  requestedSlotUtc: r.requested_slot_utc ? String(r.requested_slot_utc) : undefined,
  assessmentAnswers: (r.assessment_answers as Record<string, string>) || undefined,
  notes: r.notes ? String(r.notes) : undefined,
  status: (r.status as OnboardingRequest['status']) || 'new',
  googleEventId: r.google_event_id ? String(r.google_event_id) : undefined,
  meetLink: r.meet_link ? String(r.meet_link) : undefined,
  createdAt: String(r.created_at || new Date().toISOString()),
  updatedAt: String(r.updated_at || new Date().toISOString()),
});

const toSessionRow = (s: ClassSession) => ({
  id: s.id,
  student_id: s.studentId,
  teacher_id: s.teacherId,
  course_id: s.courseId,
  scheduled_start_utc: s.scheduledStartUtc,
  duration_mins: s.durationMins,
  status: s.status,
  google_event_id: s.googleEventId ?? null,
  meet_link: s.meetLink,
  surah_ayah_covered: s.surahAyahCovered ?? null,
  sabak_note: s.sabakNote ?? null,
  tajweed_score: s.tajweedScore ?? null,
  fluency_score: s.fluencyScore ?? null,
  adab_score: s.adabScore ?? null,
  teacher_summary: s.teacherSummary ?? null,
  updated_at: s.updatedAt,
});

const fromSessionRow = (r: Record<string, unknown>): ClassSession => ({
  id: String(r.id),
  studentId: String(r.student_id),
  teacherId: String(r.teacher_id),
  courseId: String(r.course_id),
  scheduledStartUtc: String(r.scheduled_start_utc),
  durationMins: Number(r.duration_mins ?? 45),
  status: (r.status as ClassSession['status']) || 'scheduled',
  googleEventId: r.google_event_id ? String(r.google_event_id) : undefined,
  meetLink: String(r.meet_link || ''),
  surahAyahCovered: r.surah_ayah_covered ? String(r.surah_ayah_covered) : undefined,
  sabakNote: r.sabak_note ? String(r.sabak_note) : undefined,
  tajweedScore: r.tajweed_score != null ? Number(r.tajweed_score) : undefined,
  fluencyScore: r.fluency_score != null ? Number(r.fluency_score) : undefined,
  adabScore: r.adab_score != null ? Number(r.adab_score) : undefined,
  teacherSummary: r.teacher_summary ? String(r.teacher_summary) : undefined,
  updatedAt: String(r.updated_at || new Date().toISOString()),
});

const toHomeworkRow = (h: HomeworkTask) => ({
  id: h.id,
  student_id: h.studentId,
  teacher_id: h.teacherId,
  session_id: h.sessionId ?? null,
  title: h.title,
  instructions: h.instructions,
  due_date: h.dueDate,
  resource_drive_url: h.resourceDriveUrl ?? null,
  student_submission_note: h.studentSubmissionNote ?? null,
  student_recording_url: h.studentRecordingUrl ?? null,
  status: h.status,
  teacher_feedback: h.teacherFeedback ?? null,
  updated_at: h.updatedAt,
});

const fromHomeworkRow = (r: Record<string, unknown>): HomeworkTask => ({
  id: String(r.id),
  studentId: String(r.student_id),
  teacherId: String(r.teacher_id),
  sessionId: r.session_id ? String(r.session_id) : undefined,
  title: String(r.title),
  instructions: String(r.instructions),
  dueDate: String(r.due_date),
  resourceDriveUrl: r.resource_drive_url ? String(r.resource_drive_url) : undefined,
  studentSubmissionNote: r.student_submission_note ? String(r.student_submission_note) : undefined,
  studentRecordingUrl: r.student_recording_url ? String(r.student_recording_url) : undefined,
  status: (r.status as HomeworkTask['status']) || 'assigned',
  teacherFeedback: r.teacher_feedback ? String(r.teacher_feedback) : undefined,
  updatedAt: String(r.updated_at || new Date().toISOString()),
});

const fromReportRow = (r: Record<string, unknown>): ProgressReport => ({
  id: String(r.id),
  studentId: String(r.student_id),
  teacherId: String(r.teacher_id),
  monthKey: String(r.month_key),
  attendanceRate: Number(r.attendance_rate ?? 100),
  sessionsCompleted: Number(r.sessions_completed ?? 0),
  quranMilestone: String(r.quran_milestone || ''),
  tajweedRating: Number(r.tajweed_rating ?? 4),
  memorizationRating: Number(r.memorization_rating ?? 4),
  characterReflection: String(r.character_reflection || ''),
  driveBackupUrl: r.drive_backup_url ? String(r.drive_backup_url) : undefined,
  publishedAt: String(r.published_at || new Date().toISOString()),
});

const toPaymentRow = (p: PaymentRecord) => ({
  id: p.id,
  student_id: p.studentId,
  guardian_id: p.guardianId ?? null,
  package_id: p.packageId,
  month_key: p.monthKey,
  amount_usd: p.amountUsd,
  status: p.status,
  stripe_payment_link: p.stripePaymentLink ?? null,
  paid_at: p.paidAt ?? null,
  updated_at: p.updatedAt,
});

const fromPaymentRow = (r: Record<string, unknown>): PaymentRecord => ({
  id: String(r.id),
  studentId: String(r.student_id),
  guardianId: r.guardian_id ? String(r.guardian_id) : undefined,
  packageId: String(r.package_id || ''),
  monthKey: String(r.month_key),
  amountUsd: Number(r.amount_usd ?? 0),
  status: (r.status as PaymentRecord['status']) || 'due',
  stripePaymentLink: r.stripe_payment_link ? String(r.stripe_payment_link) : undefined,
  paidAt: r.paid_at ? String(r.paid_at) : undefined,
  updatedAt: String(r.updated_at || new Date().toISOString()),
});

const toSyncLogRow = (l: SyncLog) => ({
  id: l.id,
  direction: l.direction,
  summary: l.summary,
  records_affected: l.recordsAffected,
  status: l.status,
  spreadsheet_id: l.spreadsheetId ?? null,
  timestamp: l.timestamp,
  updated_at: l.timestamp,
});

const fromSyncLogRow = (r: Record<string, unknown>): SyncLog => ({
  id: String(r.id),
  direction: r.direction as SyncLog['direction'],
  summary: String(r.summary),
  recordsAffected: Number(r.records_affected ?? 0),
  status: r.status === 'error' ? 'error' : 'success',
  spreadsheetId: r.spreadsheet_id ? String(r.spreadsheet_id) : undefined,
  timestamp: String(r.timestamp || new Date().toISOString()),
});

// ── Snapshot & Public Cache Helpers ───────────────────────────────────────────
function mapAppsScriptSnapshot(raw: AppsScriptSnapshotRaw): AcademyDatabase {
  return {
    courses: (raw.courses || []).map(fromCourseRow).sort((a, b) => a.order - b.order),
    packages: (raw.packages || [])
      .map(fromPackageRow)
      .sort((a, b) => a.monthlyFeeUsd - b.monthlyFeeUsd),
    teachers: (raw.teachers || []).map(fromTeacherRow),
    students: (raw.students || []).map(fromStudentRow),
    guardians: (raw.guardians || []).map(fromGuardianRow),
    links: (raw.links || []).map(fromLinkRow),
    onboardingRequests: (raw.onboardingRequests || []).map(fromOnboardingRow),
    sessions: (raw.sessions || []).map(fromSessionRow),
    homework: (raw.homework || []).map(fromHomeworkRow),
    reports: (raw.reports || []).map(fromReportRow),
    payments: (raw.payments || []).map(fromPaymentRow),
    syncLogs: (raw.syncLogs || []).map(fromSyncLogRow).slice(0, 50),
  };
}

interface PublicCatalogBundle {
  courses: Course[];
  packages: TuitionPackage[];
  teachers: Teacher[];
  siteSettings: SiteSettings;
  hasAnyData: boolean;
}

/**
 * Reads ONLY the 4 slim public cache tables from Supabase (never any private data).
 */
async function readPublicCatalogFromSupabaseCache(
  sb: SupabaseClient
): Promise<PublicCatalogBundle | null> {
  try {
    const [coursesRes, packagesRes, teachersRes, settingsRes] = await Promise.all([
      sb.from('courses').select('*').order('sort_order', { ascending: true }),
      sb.from('packages').select('*').order('monthly_fee_usd', { ascending: true }),
      sb.from('teachers').select('*'),
      sb.from('public_site_settings').select('value_json').eq('key', 'site_settings').maybeSingle(),
    ]);

    if (coursesRes.error || packagesRes.error || teachersRes.error) {
      console.warn(
        '[Supabase Public Cache read warning]:',
        coursesRes.error?.message || packagesRes.error?.message || teachersRes.error?.message
      );
      return null;
    }

    const courses = (coursesRes.data || []).map((r) => fromCourseRow(r as Record<string, unknown>));
    const packages = (packagesRes.data || []).map((r) =>
      fromPackageRow(r as Record<string, unknown>)
    );
    const teachers = (teachersRes.data || []).map((r) =>
      fromTeacherRow(r as Record<string, unknown>)
    );
    const rawSettings =
      !settingsRes.error && settingsRes.data?.value_json
        ? (settingsRes.data.value_json as Partial<SiteSettings>)
        : null;
    const siteSettings: SiteSettings = {
      ...defaultSiteSettings(),
      ...(rawSettings || {}),
    };

    const hasAnyData =
      courses.length > 0 || packages.length > 0 || teachers.length > 0 || Boolean(rawSettings);

    return { courses, packages, teachers, siteSettings, hasAnyData };
  } catch (err) {
    console.warn('[Supabase Public Cache exception]:', err);
    return null;
  }
}

/**
 * Mirrors authoritative public catalog from Google Sheet (or local store) into
 * the 4-table Supabase Fast Public Cache (upserts current + prunes deleted IDs).
 */
async function mirrorPublicCatalogToSupabaseCache(
  sb: SupabaseClient,
  catalog: {
    courses: Course[];
    packages: TuitionPackage[];
    teachers: Teacher[];
    siteSettings?: SiteSettings | null;
  }
): Promise<{ courses: number; packages: number; teachers: number; siteSettingsSynced: boolean }> {
  const syncListTable = async <T extends { id: string }>(
    table: 'courses' | 'packages' | 'teachers',
    items: T[],
    mapper: (item: T) => Record<string, unknown>
  ) => {
    if (items.length > 0) {
      const { error } = await sb.from(table).upsert(items.map(mapper));
      if (error) throw new Error(`Supabase cache ${table} upsert: ${error.message}`);
    }
    const { data: existingIds, error: idErr } = await sb.from(table).select('id');
    if (!idErr && Array.isArray(existingIds)) {
      const activeSet = new Set(items.map((x) => x.id));
      const staleIds = existingIds
        .map((r) => String(r.id))
        .filter((id) => !activeSet.has(id));
      if (staleIds.length > 0) {
        await sb.from(table).delete().in('id', staleIds);
      }
    }
    return items.length;
  };

  const coursesCount = await syncListTable('courses', catalog.courses, toCourseRow);
  const packagesCount = await syncListTable('packages', catalog.packages, toPackageRow);
  const teachersCount = await syncListTable('teachers', catalog.teachers, toTeacherRow);

  let siteSettingsSynced = false;
  if (catalog.siteSettings) {
    const { error } = await sb.from('public_site_settings').upsert({
      key: 'site_settings',
      value_json: catalog.siteSettings,
      updated_at: catalog.siteSettings.updatedAt || new Date().toISOString(),
    });
    if (error) throw new Error(`Supabase cache public_site_settings upsert: ${error.message}`);
    siteSettingsSynced = true;
  }

  return {
    courses: coursesCount,
    packages: packagesCount,
    teachers: teachersCount,
    siteSettingsSynced,
  };
}

/**
 * Fetches full operational snapshot from the Main Backend (Google Sheet via Apps Script).
 * When Google Sheet is not configured yet (local preview), merges Supabase public cache
 * (if present) with the in-memory private store `db`.
 */
async function fetchSnapshot(): Promise<AcademyDatabase> {
  if (appsScriptClient.isConfigured()) {
    try {
      const raw = await appsScriptClient.getSnapshot();
      googlePublicCatalogCooldownUntil = 0;
      return mapAppsScriptSnapshot(raw);
    } catch {
      // Gracefully fall back to Supabase Public Cache + local preview store if Apps Script is temporarily unreachable
    }
  }

  const sb = getSupabasePublicCache();
  if (sb) {
    const pub = await readPublicCatalogFromSupabaseCache(sb);
    if (pub && pub.hasAnyData) {
      return {
        ...db,
        courses: pub.courses,
        packages: pub.packages,
        teachers: pub.teachers,
      };
    }
  }
  return db;
}

export const repo = {
  isGoogleBackendLive(): boolean {
    return appsScriptClient.isConfigured();
  },

  isSupabaseLive(): boolean {
    return Boolean(getSupabasePublicCache());
  },

  async checkGoogleBackendHealth() {
    const result = await appsScriptClient.diagnoseConnection();
    if (result.ok) {
      googlePublicCatalogCooldownUntil = 0;
    }
    return result;
  },

  // ── User Credentials (100% Private in Google Sheet `User_Credentials` Tab) ──
  async setUserPassword(params: {
    role: PortalRole;
    actorId: string;
    email: string;
    password: string;
    mustChangePassword?: boolean;
  }): Promise<void> {
    const cleanPassword = params.password.trim();
    if (cleanPassword.length < 8) {
      throw new Error('Password must be at least 8 characters.');
    }
    const normalizedEmail = params.email.trim().toLowerCase();
    const { salt, hash } = hashSecret(cleanPassword);
    const now = new Date().toISOString();
    const id = `${params.role}:${params.actorId}`;

    if (appsScriptClient.isConfigured()) {
      await appsScriptClient.upsertCredential({
        id,
        role: params.role,
        actor_id: params.actorId,
        email: normalizedEmail,
        password_salt: salt,
        password_hash: hash,
        must_change_password: Boolean(params.mustChangePassword),
        updated_at: now,
      });
      return;
    }

    const record: UserCredentialRecord = {
      id,
      role: params.role,
      actorId: params.actorId,
      email: normalizedEmail,
      salt,
      hash,
      mustChangePassword: Boolean(params.mustChangePassword),
      updatedAt: now,
    };
    setLocalUserCredential(record);
  },

  async verifyUserPassword(
    role: PortalRole,
    email: string,
    password: string
  ): Promise<{ ok: boolean; actorId?: string; mustChangePassword?: boolean }> {
    const normEmail = email.trim().toLowerCase();
    const cleanPass = password.trim();
    if (!normEmail || !cleanPass) return { ok: false };

    if (appsScriptClient.isConfigured()) {
      const row = await appsScriptClient.getCredentialByEmail(role, normEmail);
      if (!row || !row.password_salt || !row.password_hash) return { ok: false };
      if (!verifySecret(cleanPass, String(row.password_salt), String(row.password_hash))) {
        return { ok: false };
      }
      return {
        ok: true,
        actorId: String(row.actor_id),
        mustChangePassword: Boolean(row.must_change_password),
      };
    }

    const rec = getLocalUserCredentialByEmail(role, normEmail);
    if (!rec) return { ok: false };
    if (!verifySecret(cleanPass, rec.salt, rec.hash)) return { ok: false };
    return { ok: true, actorId: rec.actorId, mustChangePassword: rec.mustChangePassword };
  },

  async verifyUserPasswordByActor(
    role: PortalRole,
    actorId: string,
    password: string
  ): Promise<boolean> {
    const cleanPass = password.trim();
    if (!cleanPass) return false;

    if (appsScriptClient.isConfigured()) {
      const row = await appsScriptClient.getCredentialByActor(role, actorId);
      if (!row || !row.password_salt || !row.password_hash) return false;
      return verifySecret(cleanPass, String(row.password_salt), String(row.password_hash));
    }

    const rec = getLocalUserCredentialByActor(role, actorId);
    if (!rec) return false;
    return verifySecret(cleanPass, rec.salt, rec.hash);
  },

  async syncUserCredentialEmail(
    role: PortalRole,
    actorId: string,
    newEmail: string
  ): Promise<void> {
    const normEmail = newEmail.trim().toLowerCase();
    if (appsScriptClient.isConfigured()) {
      try {
        await appsScriptClient.syncCredentialEmail(role, actorId, normEmail);
      } catch {
        // Non-fatal
      }
      return;
    }
    const existing = getLocalUserCredentialByActor(role, actorId);
    if (existing) {
      setLocalUserCredential({
        ...existing,
        email: normEmail,
        updatedAt: new Date().toISOString(),
      });
    }
  },

  async deleteUserCredential(role: PortalRole, actorId: string): Promise<void> {
    if (appsScriptClient.isConfigured()) {
      try {
        await appsScriptClient.deleteCredential(role, actorId);
      } catch {
        // Non-fatal
      }
      return;
    }
    deleteLocalUserCredential(role, actorId);
  },

  async listCredentialStatus(): Promise<CredentialStatusItem[]> {
    if (appsScriptClient.isConfigured()) {
      try {
        const rows = await appsScriptClient.listCredentials();
        return (rows || []).map((r) => ({
          role: r.role,
          actorId: String(r.actorId),
          hasPassword: Boolean(r.hasPassword),
          updatedAt: String(r.updatedAt || new Date().toISOString()),
        }));
      } catch (err) {
        console.warn('[Google Sheet listCredentials warning]:', err);
        return [];
      }
    }
    return listLocalUserCredentials().map((r) => ({
      role: r.role,
      actorId: r.actorId,
      hasPassword: true,
      updatedAt: r.updatedAt,
    }));
  },

  // ── Public Site Settings (Google Sheet Master + Supabase Fast Public Cache) ─
  async getSiteSettings(): Promise<SiteSettings> {
    const sb = getSupabasePublicCache();
    if (sb) {
      try {
        const { data, error } = await sb
          .from('public_site_settings')
          .select('value_json')
          .eq('key', 'site_settings')
          .maybeSingle();
        if (!error && data?.value_json) {
          return {
            ...defaultSiteSettings(),
            ...(data.value_json as Partial<SiteSettings>),
          };
        }
      } catch {
        // Fall through to Main Backend
      }
    }

    if (appsScriptClient.isConfigured()) {
      try {
        const cat = await appsScriptClient.getPublicCatalog();
        if (cat.siteSettings) {
          return { ...defaultSiteSettings(), ...cat.siteSettings };
        }
      } catch {
        // Fall through to default
      }
    }

    return localSiteSettings;
  },

  async saveSiteSettings(next: SiteSettings): Promise<SiteSettings> {
    const saved: SiteSettings = {
      ...defaultSiteSettings(),
      ...next,
      brandName: (next.brandName || 'Tazdeed').trim() || 'Tazdeed',
      updatedAt: new Date().toISOString(),
    };

    // 1. Master Save -> Google Sheet (or local store in preview)
    if (appsScriptClient.isConfigured()) {
      await appsScriptClient.saveSiteSettings(saved);
    } else {
      setLocalSiteSettings(saved);
    }

    // 2. Instant Mirror -> Supabase Fast Public Cache
    const sb = getSupabasePublicCache();
    if (sb) {
      try {
        const { error } = await sb.from('public_site_settings').upsert({
          key: 'site_settings',
          value_json: saved,
          updated_at: saved.updatedAt,
        });
        if (error) console.warn('[Supabase Public Cache site_settings warning]:', error.message);
      } catch (err) {
        console.warn('[Supabase Public Cache site_settings exception]:', err);
      }
    }

    return saved;
  },

  async getSnapshot(): Promise<AcademyDatabase> {
    return fetchSnapshot();
  },

  // ── Public Homepage Bootstrap (Fastest Path: Supabase Cache -> Sheet Master) ─
  async getBootstrap(): Promise<AcademyBootstrapPayload> {
    const adminReady = isAdminEnvConfigured();
    const hasGoogleBackend = appsScriptClient.isConfigured();
    const sb = getSupabasePublicCache();
    const hasSupabase = Boolean(sb);

    const dataSource: AcademyBootstrapPayload['dataSource'] = hasGoogleBackend
      ? 'google-sheet-primary'
      : hasSupabase
        ? 'supabase-cache'
        : 'local-preview';

    // Fast Path 1: Read Public Catalog from Supabase Global Edge Cache
    if (sb) {
      const cached = await readPublicCatalogFromSupabaseCache(sb);
      if (cached && (cached.hasAnyData || !hasGoogleBackend)) {
        return {
          dataSource,
          hasGoogleBackendConfig: hasGoogleBackend,
          hasSupabaseConfig: hasSupabase,
          hasStripeConfig: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
          hasAdminPasscodeEnv: adminReady,
          isAdminClaimed: adminReady,
          defaultSpreadsheetId: '',
          siteSettings: cached.siteSettings,
          courses: [...cached.courses].sort((a, b) => a.order - b.order),
          packages: cached.packages,
          teachers: cached.teachers,
        };
      }
    }

    // Path 2: Read Public Catalog directly from Google Sheet Main Backend (and warm cache)
    if (hasGoogleBackend && Date.now() >= googlePublicCatalogCooldownUntil) {
      try {
        const raw = await appsScriptClient.getPublicCatalog();
        googlePublicCatalogCooldownUntil = 0;
        const courses = (raw.courses || []).map(fromCourseRow).sort((a, b) => a.order - b.order);
        const packages = (raw.packages || [])
          .map(fromPackageRow)
          .sort((a, b) => a.monthlyFeeUsd - b.monthlyFeeUsd);
        const teachers = (raw.teachers || []).map(fromTeacherRow);
        const siteSettings: SiteSettings = {
          ...defaultSiteSettings(),
          ...(raw.siteSettings || {}),
        };

        // Opportunistically warm Supabase Fast Public Cache if configured
        if (sb && (courses.length || packages.length || teachers.length || raw.siteSettings)) {
          mirrorPublicCatalogToSupabaseCache(sb, {
            courses,
            packages,
            teachers,
            siteSettings: raw.siteSettings ? siteSettings : null,
          }).catch(() => {
            // Non-fatal cache warm-up failure
          });
        }

        return {
          dataSource,
          hasGoogleBackendConfig: true,
          hasSupabaseConfig: hasSupabase,
          hasStripeConfig: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
          hasAdminPasscodeEnv: adminReady,
          isAdminClaimed: adminReady,
          defaultSpreadsheetId: '',
          siteSettings,
          courses,
          packages,
          teachers,
        };
      } catch {
        // Brief cooldown prevents repeated slow timeouts on public homepage while Apps Script deployment is being updated
        googlePublicCatalogCooldownUntil = Date.now() + 30000;
      }
    }

    // Path 3: Local Clean-Slate Preview Fallback
    return {
      dataSource,
      hasGoogleBackendConfig: hasGoogleBackend,
      hasSupabaseConfig: hasSupabase,
      hasStripeConfig: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
      hasAdminPasscodeEnv: adminReady,
      isAdminClaimed: adminReady,
      defaultSpreadsheetId: '',
      siteSettings: localSiteSettings,
      courses: [...db.courses].sort((a, b) => a.order - b.order),
      packages: db.packages,
      teachers: db.teachers,
    };
  },

  async getPortalState(session: Omit<AuthSession, 'token'>): Promise<PortalStatePayload> {
    const snap = await fetchSnapshot();
    if (session.role === 'admin') {
      return {
        students: snap.students,
        guardians: snap.guardians,
        links: snap.links,
        onboardingRequests: snap.onboardingRequests,
        sessions: snap.sessions,
        homework: snap.homework,
        reports: snap.reports,
        payments: snap.payments,
        syncLogs: snap.syncLogs,
      };
    }

    if (session.role === 'teacher') {
      const teacherStudents = snap.students.filter((s) => s.teacherId === session.actorId);
      const studentIds = new Set(teacherStudents.map((s) => s.id));
      return {
        students: teacherStudents,
        guardians: snap.guardians.filter((g) =>
          snap.links.some((l) => l.guardianId === g.id && studentIds.has(l.studentId))
        ),
        links: snap.links.filter((l) => studentIds.has(l.studentId)),
        onboardingRequests: snap.onboardingRequests,
        sessions: snap.sessions.filter((s) => s.teacherId === session.actorId),
        homework: snap.homework.filter((h) => h.teacherId === session.actorId),
        reports: snap.reports.filter((r) => r.teacherId === session.actorId),
        payments: [],
        syncLogs: [],
      };
    }

    if (session.role === 'guardian') {
      const myLinks = snap.links.filter((l) => l.guardianId === session.actorId);
      const childIds = new Set(myLinks.map((l) => l.studentId));
      return {
        students: snap.students.filter((s) => childIds.has(s.id)),
        guardians: snap.guardians.filter((g) => g.id === session.actorId),
        links: myLinks,
        onboardingRequests: snap.onboardingRequests.filter(
          (r) => r.email.toLowerCase() === session.email.toLowerCase()
        ),
        sessions: snap.sessions.filter((s) => childIds.has(s.studentId)),
        homework: snap.homework.filter((h) => childIds.has(h.studentId)),
        reports: snap.reports.filter((r) => childIds.has(r.studentId)),
        payments: snap.payments.filter(
          (p) => p.guardianId === session.actorId || childIds.has(p.studentId)
        ),
        syncLogs: [],
      };
    }

    return {
      students: snap.students.filter((s) => s.id === session.actorId),
      guardians: [],
      links: snap.links.filter((l) => l.studentId === session.actorId),
      onboardingRequests: [],
      sessions: snap.sessions.filter((s) => s.studentId === session.actorId),
      homework: snap.homework.filter((h) => h.studentId === session.actorId),
      reports: snap.reports.filter((r) => r.studentId === session.actorId),
      payments: snap.payments.filter((p) => p.studentId === session.actorId && !p.guardianId),
      syncLogs: [],
    };
  },

  async computeAvailableSlots(teacherId?: string, daysAhead = 7) {
    const snap = await fetchSnapshot();
    const targetTeachers = teacherId
      ? snap.teachers.filter((t) => t.id === teacherId)
      : snap.teachers;
    const booked = new Set<string>();
    for (const s of snap.sessions) {
      if (s.status !== 'cancelled') {
        booked.add(`${s.teacherId}|${s.scheduledStartUtc.slice(0, 13)}`);
      }
    }
    for (const r of snap.onboardingRequests) {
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
  },

  // ── Public Catalog CRUD (Google Sheet Master FIRST -> Instant Supabase Cache) ─
  async upsertCourse(course: Course): Promise<void> {
    const row = toCourseRow(course);
    if (appsScriptClient.isConfigured()) {
      await appsScriptClient.upsertRecord('courses', row);
    } else {
      const idx = db.courses.findIndex((c) => c.id === course.id);
      if (idx >= 0) db.courses[idx] = course;
      else db.courses.push(course);
    }

    const sb = getSupabasePublicCache();
    if (sb) {
      try {
        const { error } = await sb.from('courses').upsert(row);
        if (error) console.warn('[Supabase Public Cache upsertCourse warning]:', error.message);
      } catch (err) {
        console.warn('[Supabase Public Cache upsertCourse exception]:', err);
      }
    }
  },

  async deleteCourse(courseId: string): Promise<boolean> {
    let deleted = false;
    if (appsScriptClient.isConfigured()) {
      const res = await appsScriptClient.deleteRecord('courses', courseId);
      deleted = Boolean(res?.deleted);
    } else {
      const idx = db.courses.findIndex((c) => c.id === courseId);
      if (idx >= 0) {
        db.courses.splice(idx, 1);
        deleted = true;
      }
    }

    const sb = getSupabasePublicCache();
    if (sb) {
      try {
        const { error } = await sb.from('courses').delete().eq('id', courseId);
        if (!error && !appsScriptClient.isConfigured()) deleted = true;
      } catch (err) {
        console.warn('[Supabase Public Cache deleteCourse exception]:', err);
      }
    }
    return deleted;
  },

  async upsertPackage(pkg: TuitionPackage): Promise<void> {
    const row = toPackageRow(pkg);
    if (appsScriptClient.isConfigured()) {
      await appsScriptClient.upsertRecord('packages', row);
    } else {
      const idx = db.packages.findIndex((p) => p.id === pkg.id);
      if (idx >= 0) db.packages[idx] = pkg;
      else db.packages.push(pkg);
    }

    const sb = getSupabasePublicCache();
    if (sb) {
      try {
        const { error } = await sb.from('packages').upsert(row);
        if (error) console.warn('[Supabase Public Cache upsertPackage warning]:', error.message);
      } catch (err) {
        console.warn('[Supabase Public Cache upsertPackage exception]:', err);
      }
    }
  },

  async deletePackage(packageId: string): Promise<boolean> {
    let deleted = false;
    if (appsScriptClient.isConfigured()) {
      const res = await appsScriptClient.deleteRecord('packages', packageId);
      deleted = Boolean(res?.deleted);
    } else {
      const idx = db.packages.findIndex((p) => p.id === packageId);
      if (idx >= 0) {
        db.packages.splice(idx, 1);
        deleted = true;
      }
    }

    const sb = getSupabasePublicCache();
    if (sb) {
      try {
        const { error } = await sb.from('packages').delete().eq('id', packageId);
        if (!error && !appsScriptClient.isConfigured()) deleted = true;
      } catch (err) {
        console.warn('[Supabase Public Cache deletePackage exception]:', err);
      }
    }
    return deleted;
  },

  async upsertTeacher(teacher: Teacher): Promise<void> {
    const row = toTeacherRow(teacher);
    if (appsScriptClient.isConfigured()) {
      await appsScriptClient.upsertRecord('teachers', row);
    } else {
      const idx = db.teachers.findIndex((t) => t.id === teacher.id);
      if (idx >= 0) db.teachers[idx] = teacher;
      else db.teachers.push(teacher);
    }

    const sb = getSupabasePublicCache();
    if (sb) {
      try {
        const { error } = await sb.from('teachers').upsert(row);
        if (error) console.warn('[Supabase Public Cache upsertTeacher warning]:', error.message);
      } catch (err) {
        console.warn('[Supabase Public Cache upsertTeacher exception]:', err);
      }
    }
  },

  async deleteTeacher(teacherId: string): Promise<boolean> {
    let deleted = false;
    if (appsScriptClient.isConfigured()) {
      const res = await appsScriptClient.deleteRecord('teachers', teacherId);
      deleted = Boolean(res?.deleted);
    } else {
      const idx = db.teachers.findIndex((t) => t.id === teacherId);
      if (idx >= 0) {
        db.teachers.splice(idx, 1);
        deleted = true;
      }
    }

    const sb = getSupabasePublicCache();
    if (sb) {
      try {
        const { error } = await sb.from('teachers').delete().eq('id', teacherId);
        if (!error && !appsScriptClient.isConfigured()) deleted = true;
      } catch (err) {
        console.warn('[Supabase Public Cache deleteTeacher exception]:', err);
      }
    }
    return deleted;
  },

  // ── Private Operational CRUD (100% Google Sheet ONLY — NEVER Supabase) ──────
  async upsertStudent(student: Student): Promise<void> {
    if (appsScriptClient.isConfigured()) {
      await appsScriptClient.upsertRecord('students', toStudentRow(student));
      return;
    }
    const idx = db.students.findIndex((s) => s.id === student.id);
    if (idx >= 0) db.students[idx] = student;
    else db.students.unshift(student);
  },

  async upsertGuardian(guardian: Guardian): Promise<void> {
    if (appsScriptClient.isConfigured()) {
      await appsScriptClient.upsertRecord('guardians', toGuardianRow(guardian));
      return;
    }
    const idx = db.guardians.findIndex((g) => g.id === guardian.id);
    if (idx >= 0) db.guardians[idx] = guardian;
    else db.guardians.push(guardian);
  },

  async insertLink(link: GuardianStudentLink): Promise<void> {
    if (appsScriptClient.isConfigured()) {
      await appsScriptClient.upsertRecord('guardian_student_links', toLinkRow(link));
      return;
    }
    db.links.push(link);
  },

  async deleteLink(linkId: string): Promise<boolean> {
    if (appsScriptClient.isConfigured()) {
      const res = await appsScriptClient.deleteRecord('guardian_student_links', linkId);
      return Boolean(res?.deleted);
    }
    const idx = db.links.findIndex((l) => l.id === linkId);
    if (idx === -1) return false;
    db.links.splice(idx, 1);
    return true;
  },

  async upsertOnboardingRequest(reqObj: OnboardingRequest): Promise<void> {
    if (appsScriptClient.isConfigured()) {
      await appsScriptClient.upsertRecord('onboarding_requests', toOnboardingRow(reqObj));
      return;
    }
    const idx = db.onboardingRequests.findIndex((r) => r.id === reqObj.id);
    if (idx >= 0) db.onboardingRequests[idx] = reqObj;
    else db.onboardingRequests.unshift(reqObj);
  },

  async upsertSession(session: ClassSession): Promise<void> {
    if (appsScriptClient.isConfigured()) {
      await appsScriptClient.upsertRecord('class_sessions', toSessionRow(session));
      return;
    }
    const idx = db.sessions.findIndex((s) => s.id === session.id);
    if (idx >= 0) db.sessions[idx] = session;
    else db.sessions.unshift(session);
  },

  async upsertHomework(hw: HomeworkTask): Promise<void> {
    if (appsScriptClient.isConfigured()) {
      await appsScriptClient.upsertRecord('homework_tasks', toHomeworkRow(hw));
      return;
    }
    const idx = db.homework.findIndex((h) => h.id === hw.id);
    if (idx >= 0) db.homework[idx] = hw;
    else db.homework.unshift(hw);
  },

  async upsertPayment(payment: PaymentRecord): Promise<void> {
    if (appsScriptClient.isConfigured()) {
      await appsScriptClient.upsertRecord('payments', toPaymentRow(payment));
      return;
    }
    const idx = db.payments.findIndex((p) => p.id === payment.id);
    if (idx >= 0) db.payments[idx] = payment;
    else db.payments.unshift(payment);
  },

  async insertSyncLog(log: SyncLog): Promise<void> {
    if (appsScriptClient.isConfigured()) {
      try {
        await appsScriptClient.upsertRecord('sync_logs', toSyncLogRow(log));
      } catch (err) {
        console.warn('[Google Sheet sync_logs insert warning]:', err);
      }
      return;
    }
    db.syncLogs.unshift(log);
  },

  // ── Manual / On-Demand Public Cache Publish (Google Sheet -> Supabase) ──────
  async syncPublicCatalogToSupabase(): Promise<{
    courses: number;
    packages: number;
    teachers: number;
    siteSettingsSynced: boolean;
    via: 'google-sheet-to-supabase' | 'local-to-supabase';
  }> {
    const sb = getSupabasePublicCache();
    if (!sb) {
      throw new Error(
        'Supabase Public Cache is not configured yet. Set SUPABASE_URL and SUPABASE_SECRET_KEY in Vercel.'
      );
    }

    let courses: Course[] = [];
    let packages: TuitionPackage[] = [];
    let teachers: Teacher[] = [];
    let siteSettings: SiteSettings | null = null;
    let via: 'google-sheet-to-supabase' | 'local-to-supabase' = 'local-to-supabase';

    if (appsScriptClient.isConfigured()) {
      const raw = await appsScriptClient.getPublicCatalog();
      courses = (raw.courses || []).map(fromCourseRow);
      packages = (raw.packages || []).map(fromPackageRow);
      teachers = (raw.teachers || []).map(fromTeacherRow);
      siteSettings = raw.siteSettings ? { ...defaultSiteSettings(), ...raw.siteSettings } : null;
      via = 'google-sheet-to-supabase';
    } else {
      courses = [...db.courses];
      packages = [...db.packages];
      teachers = [...db.teachers];
      siteSettings = localSiteSettings;
    }

    const summary = await mirrorPublicCatalogToSupabaseCache(sb, {
      courses,
      packages,
      teachers,
      siteSettings,
    });

    await this.insertSyncLog({
      id: `sync_${crypto.randomBytes(4).toString('hex')}`,
      direction: 'push_to_sheets',
      summary: `Published public cache to Supabase (${summary.courses} courses, ${summary.packages} packages, ${summary.teachers} teachers)`,
      recordsAffected: summary.courses + summary.packages + summary.teachers + (summary.siteSettingsSynced ? 1 : 0),
      status: 'success',
      timestamp: new Date().toISOString(),
    });

    return { ...summary, via };
  },

  // ── Dual-Storage File Upload (Drive Master + Supabase Public CDN Mirror) ────
  async uploadAcademyFile(params: {
    folderKey: AcademyUploadFolder;
    fileName: string;
    mimeType: string;
    base64Data: string;
  }): Promise<{
    url: string;
    driveUrl?: string;
    supabasePublicUrl?: string;
    storage: 'drive-and-supabase' | 'drive-only' | 'supabase-only';
    fileName: string;
    folderKey: AcademyUploadFolder;
  }> {
    const isPublic = PUBLIC_UPLOAD_FOLDERS.has(params.folderKey);
    const safeName =
      params.fileName
        .trim()
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 120) || 'tazdeed-file';
    const stampedName = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}_${safeName}`;

    let driveUrl: string | undefined;
    let supabasePublicUrl: string | undefined;

    // 1. Always save Master Copy to Google Drive if Apps Script Main Backend is live
    if (appsScriptClient.isConfigured()) {
      const driveRes = await appsScriptClient.uploadDriveFile({
        folderKey: params.folderKey,
        fileName: stampedName,
        mimeType: params.mimeType,
        base64Data: params.base64Data,
        isPublic,
      });
      driveUrl = isPublic ? driveRes.directUrl : driveRes.webViewLink;
    }

    // 2. ONLY public media (`courses`, `teachers`, `branding`) mirrors to Supabase CDN
    if (isPublic) {
      const sb = getSupabasePublicCache();
      if (sb) {
        const buffer = Buffer.from(params.base64Data, 'base64');
        const objectPath = `${params.folderKey}/${stampedName}`;
        const { error } = await sb.storage.from(PUBLIC_MEDIA_BUCKET).upload(objectPath, buffer, {
          contentType: params.mimeType,
          upsert: false,
        });
        if (error) {
          console.warn('[Supabase Public Media upload warning]:', error.message);
        } else {
          const { data } = sb.storage.from(PUBLIC_MEDIA_BUCKET).getPublicUrl(objectPath);
          supabasePublicUrl = data?.publicUrl;
        }
      }
    }

    if (!driveUrl && !supabasePublicUrl) {
      throw new Error(
        isPublic
          ? 'No storage backend is configured yet. Set APPS_SCRIPT_WEBAPP_URL (+ secret) or SUPABASE_URL (+ secret) in Vercel.'
          : 'Private files are stored exclusively in Google Drive. Set APPS_SCRIPT_WEBAPP_URL and APPS_SCRIPT_SECRET in Vercel first.'
      );
    }

    const storage =
      driveUrl && supabasePublicUrl
        ? 'drive-and-supabase'
        : driveUrl
          ? 'drive-only'
          : 'supabase-only';

    return {
      // Public assets serve fastest from Supabase CDN; private files always use Google Drive
      url: (isPublic ? supabasePublicUrl || driveUrl : driveUrl) as string,
      driveUrl,
      supabasePublicUrl,
      storage,
      fileName: stampedName,
      folderKey: params.folderKey,
    };
  },
};
