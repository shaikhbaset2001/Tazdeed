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
import {
  claimAdminPasscode as claimLocalAdminPasscode,
  db,
  defaultSiteSettings,
  deleteLocalUserCredential,
  getLocalUserCredentialByActor,
  getLocalUserCredentialByEmail,
  getSupabaseClient,
  hasAdminPasscodeEnv,
  hashSecret,
  isAdminClaimed as isLocalAdminClaimed,
  listLocalUserCredentials,
  localSiteSettings,
  setLocalAdminPasscode,
  setLocalSiteSettings,
  setLocalUserCredential,
  verifyAdminPasscode as verifyLocalAdminPasscode,
  verifySecret,
  type AcademyDatabase,
  type UserCredentialRecord,
} from './store.js';

let supabaseClientCache: SupabaseClient | null | undefined = undefined;

function getClient(): SupabaseClient | null {
  if (supabaseClientCache === undefined) {
    supabaseClientCache = getSupabaseClient();
  }
  return supabaseClientCache;
}

async function readFallbackCredMap(sb: SupabaseClient): Promise<Record<string, UserCredentialRecord>> {
  try {
    const { data, error } = await sb
      .from('app_settings')
      .select('value_json')
      .eq('key', 'user_credentials_fallback')
      .maybeSingle();
    if (error || !data?.value_json || typeof data.value_json !== 'object') return {};
    return data.value_json as Record<string, UserCredentialRecord>;
  } catch {
    return {};
  }
}

async function writeFallbackCredMap(
  sb: SupabaseClient,
  map: Record<string, UserCredentialRecord>
): Promise<void> {
  await sb.from('app_settings').upsert({
    key: 'user_credentials_fallback',
    value_json: map,
    updated_at: new Date().toISOString(),
  });
}

// ── Row Mappers (Supabase snake_case <-> App camelCase) ───────────────────────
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

async function fetchSnapshot(): Promise<AcademyDatabase> {
  const sb = getClient();
  if (!sb) return db;
  try {

    const [
      coursesRes,
      packagesRes,
      teachersRes,
      studentsRes,
      guardiansRes,
      linksRes,
      requestsRes,
      sessionsRes,
      homeworkRes,
      reportsRes,
      paymentsRes,
      syncLogsRes,
    ] = await Promise.all([
      sb.from('courses').select('*').order('sort_order', { ascending: true }),
      sb.from('packages').select('*').order('monthly_fee_usd', { ascending: true }),
      sb.from('teachers').select('*'),
      sb.from('students').select('*').order('updated_at', { ascending: false }),
      sb.from('guardians').select('*').order('updated_at', { ascending: false }),
      sb.from('guardian_student_links').select('*'),
      sb.from('onboarding_requests').select('*').order('created_at', { ascending: false }),
      sb.from('class_sessions').select('*').order('scheduled_start_utc', { ascending: true }),
      sb.from('homework_tasks').select('*').order('updated_at', { ascending: false }),
      sb.from('progress_reports').select('*').order('published_at', { ascending: false }),
      sb.from('payments').select('*').order('updated_at', { ascending: false }),
      sb.from('sync_logs').select('*').order('timestamp', { ascending: false }).limit(50),
    ]);

    if (coursesRes.error || packagesRes.error || teachersRes.error) {
      console.warn(
        '[Supabase read fallback to local preview]:',
        coursesRes.error?.message || packagesRes.error?.message || teachersRes.error?.message
      );
      return db;
    }

    return {
      courses: (coursesRes.data || []).map((r) => fromCourseRow(r as Record<string, unknown>)),
      packages: (packagesRes.data || []).map((r) => fromPackageRow(r as Record<string, unknown>)),
      teachers: (teachersRes.data || []).map((r) => fromTeacherRow(r as Record<string, unknown>)),
      students: (studentsRes.data || []).map((r) => fromStudentRow(r as Record<string, unknown>)),
      guardians: (guardiansRes.data || []).map((r) => fromGuardianRow(r as Record<string, unknown>)),
      links: (linksRes.data || []).map((r) => fromLinkRow(r as Record<string, unknown>)),
      onboardingRequests: (requestsRes.data || []).map((r) =>
        fromOnboardingRow(r as Record<string, unknown>)
      ),
      sessions: (sessionsRes.data || []).map((r) => fromSessionRow(r as Record<string, unknown>)),
      homework: (homeworkRes.data || []).map((r) => fromHomeworkRow(r as Record<string, unknown>)),
      reports: (reportsRes.data || []).map((r) => fromReportRow(r as Record<string, unknown>)),
      payments: (paymentsRes.data || []).map((r) => fromPaymentRow(r as Record<string, unknown>)),
      syncLogs: (syncLogsRes.data || []).map((r) => fromSyncLogRow(r as Record<string, unknown>)),
    };
  } catch (err) {
    console.warn('[Supabase fetchSnapshot exception, falling back to local preview]:', err);
    return db;
  }
}

export const repo = {
  isSupabaseLive(): boolean {
    return Boolean(getClient());
  },

  async isAdminClaimed(): Promise<boolean> {
    if (hasAdminPasscodeEnv()) return true;
    const sb = getClient();
    if (!sb) return isLocalAdminClaimed();
    try {
      const { data, error } = await sb
        .from('app_settings')
        .select('value_json')
        .eq('key', 'admin_passcode_hash')
        .maybeSingle();
      if (error) return isLocalAdminClaimed();
      return Boolean(data?.value_json && (data.value_json as { hash?: string }).hash);
    } catch {
      return isLocalAdminClaimed();
    }
  },

  async claimAdminPasscode(passcode: string): Promise<boolean> {
    if (await this.isAdminClaimed()) return false;
    const clean = passcode.trim();
    if (clean.length < 8) return false;
    const sb = getClient();
    if (!sb) return claimLocalAdminPasscode(clean);
    try {
      const { salt, hash } = hashSecret(clean);
      const { error } = await sb.from('app_settings').insert({
        key: 'admin_passcode_hash',
        value_json: { salt, hash },
        updated_at: new Date().toISOString(),
      });
      if (error) return claimLocalAdminPasscode(clean);
      return true;
    } catch {
      return claimLocalAdminPasscode(clean);
    }
  },

  async setAdminPasscode(newPasscode: string): Promise<boolean> {
    const clean = newPasscode.trim();
    if (clean.length < 8) return false;
    const sb = getClient();
    if (!sb) return setLocalAdminPasscode(clean);
    try {
      const { salt, hash } = hashSecret(clean);
      const { error } = await sb.from('app_settings').upsert({
        key: 'admin_passcode_hash',
        value_json: { salt, hash },
        updated_at: new Date().toISOString(),
      });
      if (error) return setLocalAdminPasscode(clean);
      return true;
    } catch {
      return setLocalAdminPasscode(clean);
    }
  },

  async verifyAdminPasscode(passcode: string): Promise<boolean> {
    const clean = passcode.trim();
    if (!clean) return false;
    const sb = getClient();
    if (sb) {
      try {
        const { data, error } = await sb
          .from('app_settings')
          .select('value_json')
          .eq('key', 'admin_passcode_hash')
          .maybeSingle();
        if (!error && data?.value_json) {
          const stored = data.value_json as { salt?: string; hash?: string };
          if (stored.salt && stored.hash) {
            return verifySecret(clean, stored.salt, stored.hash);
          }
        }
      } catch {
        // Fall through to env / local verification
      }
    }
    return verifyLocalAdminPasscode(clean);
  },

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

    const sb = getClient();
    if (!sb) {
      setLocalUserCredential(record);
      return;
    }

    try {
      const { error } = await sb.from('user_credentials').upsert(
        {
          id,
          role: params.role,
          actor_id: params.actorId,
          email: normalizedEmail,
          password_salt: salt,
          password_hash: hash,
          must_change_password: Boolean(params.mustChangePassword),
          updated_at: now,
        },
        { onConflict: 'role,actor_id' }
      );
      if (!error) return;
      // Graceful fallback to app_settings if user_credentials table hasn't been created yet
      const map = await readFallbackCredMap(sb);
      map[id] = record;
      await writeFallbackCredMap(sb, map);
    } catch {
      const map = await readFallbackCredMap(sb);
      map[id] = record;
      await writeFallbackCredMap(sb, map);
    }
  },

  async verifyUserPassword(
    role: PortalRole,
    email: string,
    password: string
  ): Promise<{ ok: boolean; actorId?: string; mustChangePassword?: boolean }> {
    const normEmail = email.trim().toLowerCase();
    const cleanPass = password.trim();
    if (!normEmail || !cleanPass) return { ok: false };

    const sb = getClient();
    if (!sb) {
      const rec = getLocalUserCredentialByEmail(role, normEmail);
      if (!rec) return { ok: false };
      if (!verifySecret(cleanPass, rec.salt, rec.hash)) return { ok: false };
      return { ok: true, actorId: rec.actorId, mustChangePassword: rec.mustChangePassword };
    }

    try {
      const { data, error } = await sb
        .from('user_credentials')
        .select('actor_id, password_salt, password_hash, must_change_password')
        .eq('role', role)
        .eq('email', normEmail)
        .maybeSingle();
      if (!error) {
        if (data && data.password_salt && data.password_hash) {
          const ok = verifySecret(cleanPass, String(data.password_salt), String(data.password_hash));
          if (ok) {
            return {
              ok: true,
              actorId: String(data.actor_id),
              mustChangePassword: Boolean(data.must_change_password),
            };
          }
          return { ok: false };
        }
        // Check fallback map in case credentials were stored before running v1.3.0 migration
        const map = await readFallbackCredMap(sb);
        const fb = Object.values(map).find((r) => r.role === role && r.email === normEmail);
        if (fb && verifySecret(cleanPass, fb.salt, fb.hash)) {
          return { ok: true, actorId: fb.actorId, mustChangePassword: fb.mustChangePassword };
        }
        return { ok: false };
      }
      const map = await readFallbackCredMap(sb);
      const fb = Object.values(map).find((r) => r.role === role && r.email === normEmail);
      if (!fb || !verifySecret(cleanPass, fb.salt, fb.hash)) return { ok: false };
      return { ok: true, actorId: fb.actorId, mustChangePassword: fb.mustChangePassword };
    } catch {
      const map = await readFallbackCredMap(sb);
      const fb = Object.values(map).find((r) => r.role === role && r.email === normEmail);
      if (!fb || !verifySecret(cleanPass, fb.salt, fb.hash)) return { ok: false };
      return { ok: true, actorId: fb.actorId, mustChangePassword: fb.mustChangePassword };
    }
  },

  async verifyUserPasswordByActor(
    role: PortalRole,
    actorId: string,
    password: string
  ): Promise<boolean> {
    const cleanPass = password.trim();
    if (!cleanPass) return false;
    const id = `${role}:${actorId}`;

    const sb = getClient();
    if (!sb) {
      const rec = getLocalUserCredentialByActor(role, actorId);
      if (!rec) return false;
      return verifySecret(cleanPass, rec.salt, rec.hash);
    }

    try {
      const { data, error } = await sb
        .from('user_credentials')
        .select('password_salt, password_hash')
        .eq('role', role)
        .eq('actor_id', actorId)
        .maybeSingle();
      if (!error && data?.password_salt && data?.password_hash) {
        return verifySecret(cleanPass, String(data.password_salt), String(data.password_hash));
      }
      const map = await readFallbackCredMap(sb);
      const fb = map[id];
      if (!fb) return false;
      return verifySecret(cleanPass, fb.salt, fb.hash);
    } catch {
      const map = await readFallbackCredMap(sb);
      const fb = map[id];
      if (!fb) return false;
      return verifySecret(cleanPass, fb.salt, fb.hash);
    }
  },

  async syncUserCredentialEmail(role: PortalRole, actorId: string, newEmail: string): Promise<void> {
    const normEmail = newEmail.trim().toLowerCase();
    const id = `${role}:${actorId}`;
    const sb = getClient();
    if (!sb) {
      const existing = getLocalUserCredentialByActor(role, actorId);
      if (existing) {
        setLocalUserCredential({ ...existing, email: normEmail, updatedAt: new Date().toISOString() });
      }
      return;
    }
    try {
      await sb
        .from('user_credentials')
        .update({ email: normEmail, updated_at: new Date().toISOString() })
        .eq('role', role)
        .eq('actor_id', actorId);
      const map = await readFallbackCredMap(sb);
      if (map[id]) {
        map[id] = { ...map[id], email: normEmail, updatedAt: new Date().toISOString() };
        await writeFallbackCredMap(sb, map);
      }
    } catch {
      // Non-fatal
    }
  },

  async deleteUserCredential(role: PortalRole, actorId: string): Promise<void> {
    const id = `${role}:${actorId}`;
    const sb = getClient();
    if (!sb) {
      deleteLocalUserCredential(role, actorId);
      return;
    }
    try {
      await sb.from('user_credentials').delete().eq('role', role).eq('actor_id', actorId);
      const map = await readFallbackCredMap(sb);
      if (map[id]) {
        delete map[id];
        await writeFallbackCredMap(sb, map);
      }
    } catch {
      // Non-fatal
    }
  },

  async listCredentialStatus(): Promise<CredentialStatusItem[]> {
    const sb = getClient();
    if (!sb) {
      return listLocalUserCredentials().map((r) => ({
        role: r.role,
        actorId: r.actorId,
        hasPassword: true,
        updatedAt: r.updatedAt,
      }));
    }
    const merged = new Map<string, CredentialStatusItem>();
    try {
      const { data, error } = await sb
        .from('user_credentials')
        .select('role, actor_id, updated_at');
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          const role = row.role as PortalRole;
          const actorId = String(row.actor_id);
          merged.set(`${role}:${actorId}`, {
            role,
            actorId,
            hasPassword: true,
            updatedAt: String(row.updated_at || new Date().toISOString()),
          });
        }
      }
    } catch {
      // Ignore if table not yet migrated
    }
    try {
      const map = await readFallbackCredMap(sb);
      for (const rec of Object.values(map)) {
        const key = `${rec.role}:${rec.actorId}`;
        if (!merged.has(key)) {
          merged.set(key, {
            role: rec.role,
            actorId: rec.actorId,
            hasPassword: true,
            updatedAt: rec.updatedAt,
          });
        }
      }
    } catch {
      // Ignore
    }
    return Array.from(merged.values());
  },

  async getSiteSettings(): Promise<SiteSettings> {
    const sb = getClient();
    if (!sb) return localSiteSettings;
    try {
      const { data, error } = await sb
        .from('app_settings')
        .select('value_json')
        .eq('key', 'site_settings')
        .maybeSingle();
      if (error || !data?.value_json) return defaultSiteSettings();
      return {
        ...defaultSiteSettings(),
        ...(data.value_json as Partial<SiteSettings>),
      };
    } catch {
      return defaultSiteSettings();
    }
  },

  async saveSiteSettings(next: SiteSettings): Promise<SiteSettings> {
    const saved: SiteSettings = {
      ...defaultSiteSettings(),
      ...next,
      brandName: (next.brandName || 'Tazdeed').trim() || 'Tazdeed',
      updatedAt: new Date().toISOString(),
    };
    const sb = getClient();
    if (sb) {
      const { error } = await sb.from('app_settings').upsert({
        key: 'site_settings',
        value_json: saved,
        updated_at: saved.updatedAt,
      });
      if (error) throw new Error(error.message);
      return saved;
    }
    setLocalSiteSettings(saved);
    return saved;
  },

  async getSnapshot(): Promise<AcademyDatabase> {
    return fetchSnapshot();
  },

  async getBootstrap(): Promise<AcademyBootstrapPayload> {
    const [snap, claimed, siteSettings] = await Promise.all([
      fetchSnapshot(),
      this.isAdminClaimed(),
      this.getSiteSettings(),
    ]);
    return {
      dataSource: getClient() ? 'supabase' : 'local-preview',
      hasSupabaseConfig: Boolean(getClient()),
      hasStripeConfig: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
      hasAdminPasscodeEnv: hasAdminPasscodeEnv(),
      isAdminClaimed: claimed,
      defaultSpreadsheetId: process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() || '',
      siteSettings,
      courses: [...snap.courses].sort((a, b) => a.order - b.order),
      packages: snap.packages,
      teachers: snap.teachers,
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
      if (s.status !== 'cancelled') booked.add(`${s.teacherId}|${s.scheduledStartUtc.slice(0, 13)}`);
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

  async upsertCourse(course: Course): Promise<void> {
    const sb = getClient();
    if (sb) {
      const { error } = await sb.from('courses').upsert(toCourseRow(course));
      if (error) throw new Error(error.message);
      return;
    }
    const idx = db.courses.findIndex((c) => c.id === course.id);
    if (idx >= 0) db.courses[idx] = course;
    else db.courses.push(course);
  },

  async upsertPackage(pkg: TuitionPackage): Promise<void> {
    const sb = getClient();
    if (sb) {
      const { error } = await sb.from('packages').upsert(toPackageRow(pkg));
      if (error) throw new Error(error.message);
      return;
    }
    const idx = db.packages.findIndex((p) => p.id === pkg.id);
    if (idx >= 0) db.packages[idx] = pkg;
    else db.packages.push(pkg);
  },

  async upsertTeacher(teacher: Teacher): Promise<void> {
    const sb = getClient();
    if (sb) {
      const { error } = await sb.from('teachers').upsert(toTeacherRow(teacher));
      if (error) throw new Error(error.message);
      return;
    }
    const idx = db.teachers.findIndex((t) => t.id === teacher.id);
    if (idx >= 0) db.teachers[idx] = teacher;
    else db.teachers.push(teacher);
  },

  async upsertStudent(student: Student): Promise<void> {
    const sb = getClient();
    if (sb) {
      const { error } = await sb.from('students').upsert(toStudentRow(student));
      if (error) throw new Error(error.message);
      return;
    }
    const idx = db.students.findIndex((s) => s.id === student.id);
    if (idx >= 0) db.students[idx] = student;
    else db.students.unshift(student);
  },

  async upsertGuardian(guardian: Guardian): Promise<void> {
    const sb = getClient();
    if (sb) {
      const { error } = await sb.from('guardians').upsert(toGuardianRow(guardian));
      if (error) throw new Error(error.message);
      return;
    }
    const idx = db.guardians.findIndex((g) => g.id === guardian.id);
    if (idx >= 0) db.guardians[idx] = guardian;
    else db.guardians.push(guardian);
  },

  async insertLink(link: GuardianStudentLink): Promise<void> {
    const sb = getClient();
    if (sb) {
      const { error } = await sb.from('guardian_student_links').upsert(toLinkRow(link));
      if (error) throw new Error(error.message);
      return;
    }
    db.links.push(link);
  },

  async deleteLink(linkId: string): Promise<boolean> {
    const sb = getClient();
    if (sb) {
      const { error } = await sb.from('guardian_student_links').delete().eq('id', linkId);
      if (error) throw new Error(error.message);
      return true;
    }
    const idx = db.links.findIndex((l) => l.id === linkId);
    if (idx === -1) return false;
    db.links.splice(idx, 1);
    return true;
  },

  async upsertOnboardingRequest(reqObj: OnboardingRequest): Promise<void> {
    const sb = getClient();
    if (sb) {
      const { error } = await sb.from('onboarding_requests').upsert(toOnboardingRow(reqObj));
      if (error) throw new Error(error.message);
      return;
    }
    const idx = db.onboardingRequests.findIndex((r) => r.id === reqObj.id);
    if (idx >= 0) db.onboardingRequests[idx] = reqObj;
    else db.onboardingRequests.unshift(reqObj);
  },

  async upsertSession(session: ClassSession): Promise<void> {
    const sb = getClient();
    if (sb) {
      const { error } = await sb.from('class_sessions').upsert(toSessionRow(session));
      if (error) throw new Error(error.message);
      return;
    }
    const idx = db.sessions.findIndex((s) => s.id === session.id);
    if (idx >= 0) db.sessions[idx] = session;
    else db.sessions.unshift(session);
  },

  async upsertHomework(hw: HomeworkTask): Promise<void> {
    const sb = getClient();
    if (sb) {
      const { error } = await sb.from('homework_tasks').upsert(toHomeworkRow(hw));
      if (error) throw new Error(error.message);
      return;
    }
    const idx = db.homework.findIndex((h) => h.id === hw.id);
    if (idx >= 0) db.homework[idx] = hw;
    else db.homework.unshift(hw);
  },

  async upsertPayment(payment: PaymentRecord): Promise<void> {
    const sb = getClient();
    if (sb) {
      const { error } = await sb.from('payments').upsert(toPaymentRow(payment));
      if (error) throw new Error(error.message);
      return;
    }
    const idx = db.payments.findIndex((p) => p.id === payment.id);
    if (idx >= 0) db.payments[idx] = payment;
    else db.payments.unshift(payment);
  },

  async deleteCourse(courseId: string): Promise<boolean> {
    const sb = getClient();
    if (sb) {
      const { error } = await sb.from('courses').delete().eq('id', courseId);
      if (error) throw new Error(error.message);
      return true;
    }
    const idx = db.courses.findIndex((c) => c.id === courseId);
    if (idx === -1) return false;
    db.courses.splice(idx, 1);
    return true;
  },

  async deletePackage(packageId: string): Promise<boolean> {
    const sb = getClient();
    if (sb) {
      const { error } = await sb.from('packages').delete().eq('id', packageId);
      if (error) throw new Error(error.message);
      return true;
    }
    const idx = db.packages.findIndex((p) => p.id === packageId);
    if (idx === -1) return false;
    db.packages.splice(idx, 1);
    return true;
  },

  async deleteTeacher(teacherId: string): Promise<boolean> {
    const sb = getClient();
    if (sb) {
      const { error } = await sb.from('teachers').delete().eq('id', teacherId);
      if (error) throw new Error(error.message);
      return true;
    }
    const idx = db.teachers.findIndex((t) => t.id === teacherId);
    if (idx === -1) return false;
    db.teachers.splice(idx, 1);
    return true;
  },

  async insertSyncLog(log: SyncLog): Promise<void> {
    const sb = getClient();
    if (sb) {
      const { error } = await sb.from('sync_logs').insert(toSyncLogRow(log));
      if (error) console.warn('[Supabase sync_logs insert warning]:', error.message);
      return;
    }
    db.syncLogs.unshift(log);
  },
};
