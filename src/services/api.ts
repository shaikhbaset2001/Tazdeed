import type {
  AcademyBootstrapPayload,
  AuthSession,
  Course,
  CredentialStatusItem,
  OnboardingFlowType,
  OnboardingRequest,
  PortalRole,
  PortalStatePayload,
  SiteSettings,
  Teacher,
  TuitionPackage,
  UserRole,
  WeeklySlot,
} from '../types/tazdeed';

export class ApiError extends Error {
  status: number;
  retryAfterSeconds?: number;
  remainingAttempts?: number;

  constructor(
    message: string,
    status: number,
    meta?: { retryAfterSeconds?: number; remainingAttempts?: number }
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfterSeconds = meta?.retryAfterSeconds;
    this.remainingAttempts = meta?.remainingAttempts;
  }
}

async function apiJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    retryAfterSeconds?: number;
    remainingAttempts?: number;
  };
  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status, {
      retryAfterSeconds: data.retryAfterSeconds,
      remainingAttempts: data.remainingAttempts,
    });
  }
  return data as T;
}

export const tazdeedApi = {
  getBootstrap: () => apiJson<AcademyBootstrapPayload>('/api/bootstrap'),

  getAvailableSlots: (teacherId?: string, days = 7) => {
    const params = new URLSearchParams({ days: String(days) });
    if (teacherId) params.set('teacherId', teacherId);
    return apiJson<{ slots: Array<{ utcIso: string; teacherId: string; teacherName: string }> }>(
      `/api/slots?${params.toString()}`
    );
  },

  login: (payload: { role: UserRole; email: string; password: string }) =>
    apiJson<{ session: AuthSession }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  registerGuardian: (payload: {
    fullName: string;
    email: string;
    whatsapp: string;
    timezone: string;
    password: string;
  }) =>
    apiJson<{ session: AuthSession }>('/api/auth/register-guardian', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  changePassword: (token: string, payload: { currentPassword: string; newPassword: string }) =>
    apiJson<{ updated: boolean }>(
      '/api/auth/change-password',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  getCredentialStatuses: (token: string) =>
    apiJson<{ statuses: CredentialStatusItem[] }>('/api/admin/credentials-status', {}, token),

  adminSetUserPassword: (
    token: string,
    payload: { role: PortalRole; actorId: string; newPassword: string }
  ) =>
    apiJson<{ updated: boolean; email: string }>(
      '/api/admin/set-user-password',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  submitOnboarding: (payload: {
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
    preferredLanguage: string;
    requestedSlotUtc?: string;
    assessmentAnswers?: Record<string, string>;
    notes?: string;
    meetLink?: string;
    googleEventId?: string;
  }) =>
    apiJson<{ request: OnboardingRequest; stripePaymentLink?: string }>('/api/onboarding', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPortalState: (token: string) => apiJson<PortalStatePayload>('/api/portal/state', {}, token),

  addGuardianChild: (
    token: string,
    payload: {
      fullName: string;
      age: number;
      courseId: string;
      packageId: string;
      teacherId: string;
      email?: string;
      password?: string;
    }
  ) =>
    apiJson<{ student: { id: string; email: string; fullName: string } }>(
      '/api/guardian/children',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  bookGuardianSession: (
    token: string,
    payload: { studentId: string; scheduledStartUtc: string; meetLink?: string; googleEventId?: string }
  ) =>
    apiJson('/api/guardian/book-session', { method: 'POST', body: JSON.stringify(payload) }, token),

  submitHomework: (
    token: string,
    homeworkId: string,
    payload: { note: string; recordingUrl?: string }
  ) =>
    apiJson(
      `/api/student/homework/${encodeURIComponent(homeworkId)}/submit`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  logTeacherSession: (
    token: string,
    payload: {
      studentId: string;
      sessionId?: string;
      surahAyahCovered: string;
      sabakNote: string;
      tajweedScore: number;
      fluencyScore: number;
      adabScore: number;
      teacherSummary: string;
      nextHomeworkTitle?: string;
      nextHomeworkInstructions?: string;
      nextHomeworkDue?: string;
    }
  ) =>
    apiJson('/api/teacher/sessions/log', { method: 'POST', body: JSON.stringify(payload) }, token),

  updateTeacherAvailability: (token: string, weeklyAvailability: WeeklySlot[], teacherId?: string) =>
    apiJson(
      '/api/teacher/availability',
      { method: 'PUT', body: JSON.stringify({ weeklyAvailability, teacherId }) },
      token
    ),

  convertOnboardingRequest: (
    token: string,
    requestId: string,
    payload: { teacherId?: string; packageId?: string }
  ) =>
    apiJson(
      `/api/teacher/onboarding/${encodeURIComponent(requestId)}/convert`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  createCourse: (
    token: string,
    payload: {
      title: string;
      subtitle: string;
      description: string;
      ageGroup: string;
      onboardingFlow: OnboardingFlowType;
      focusAreas: string[];
      imageUrl?: string;
      stripePaymentLink?: string;
      isPublished?: boolean;
    }
  ) => apiJson<{ course: Course }>('/api/admin/courses', { method: 'POST', body: JSON.stringify(payload) }, token),

  updateCourse: (token: string, courseId: string, payload: Partial<Course>) =>
    apiJson<{ course: Course }>(
      `/api/admin/courses/${encodeURIComponent(courseId)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    ),

  deleteCourse: (token: string, courseId: string) =>
    apiJson<{ deleted: boolean }>(
      `/api/admin/courses/${encodeURIComponent(courseId)}`,
      { method: 'DELETE' },
      token
    ),

  createPackage: (
    token: string,
    payload: {
      name: string;
      audience: string;
      summary: string;
      monthlyFeeUsd: number;
      sessionsPerWeek: number;
      minutesPerSession: number;
      featured?: boolean;
      onboardingFlow: OnboardingFlowType;
      stripePaymentLink?: string;
      isPublished?: boolean;
    }
  ) => apiJson<{ pkg: TuitionPackage }>('/api/admin/packages', { method: 'POST', body: JSON.stringify(payload) }, token),

  updatePackage: (token: string, packageId: string, payload: Partial<TuitionPackage>) =>
    apiJson<{ pkg: TuitionPackage }>(
      `/api/admin/packages/${encodeURIComponent(packageId)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    ),

  deletePackage: (token: string, packageId: string) =>
    apiJson<{ deleted: boolean }>(
      `/api/admin/packages/${encodeURIComponent(packageId)}`,
      { method: 'DELETE' },
      token
    ),

  createTeacher: (
    token: string,
    payload: {
      name: string;
      email: string;
      roleTitle: string;
      bio: string;
      isHafiz: boolean;
      languages: string[];
      specialties?: string[];
      timezone?: string;
      avatarUrl?: string;
      initialPassword?: string;
    }
  ) => apiJson<{ teacher: Teacher }>('/api/admin/teachers', { method: 'POST', body: JSON.stringify(payload) }, token),

  updateTeacher: (
    token: string,
    teacherId: string,
    payload: Partial<Teacher> & { roleTitle?: string; bio?: string }
  ) =>
    apiJson<{ teacher: Teacher }>(
      `/api/admin/teachers/${encodeURIComponent(teacherId)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    ),

  deleteTeacher: (token: string, teacherId: string) =>
    apiJson<{ deleted: boolean }>(
      `/api/admin/teachers/${encodeURIComponent(teacherId)}`,
      { method: 'DELETE' },
      token
    ),

  updateSiteSettings: (token: string, payload: Partial<SiteSettings>) =>
    apiJson<{ siteSettings: SiteSettings }>(
      '/api/admin/site-settings',
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    ),

  linkGuardianStudent: (token: string, guardianId: string, studentId: string) =>
    apiJson(
      '/api/admin/links',
      { method: 'POST', body: JSON.stringify({ guardianId, studentId }) },
      token
    ),

  unlinkGuardianStudent: (token: string, linkId: string) =>
    apiJson(`/api/admin/links/${encodeURIComponent(linkId)}`, { method: 'DELETE' }, token),

  markPaymentPaid: (token: string, paymentId: string) =>
    apiJson(`/api/payments/${encodeURIComponent(paymentId)}/mark-paid`, { method: 'POST' }, token),

  getSyncSnapshot: (token: string) =>
    apiJson<{
      courses: Course[];
      packages: TuitionPackage[];
      teachers: Array<{ id: string; name: string; email: string; isHafiz: boolean; timezone: string; updatedAt: string }>;
      students: Array<{ id: string; fullName: string; email: string; age: number; status: string; monthlyFeeUsd: number; updatedAt: string }>;
      guardians: Array<{ id: string; fullName: string; email: string; whatsapp: string; updatedAt: string }>;
      sessions: Array<{ id: string; studentId: string; teacherId: string; scheduledStartUtc: string; status: string; meetLink: string; updatedAt: string }>;
      reports: Array<{ id: string; studentId: string; monthKey: string; attendanceRate: number; quranMilestone: string; publishedAt: string }>;
    }>('/api/admin/sync/snapshot', {}, token),

  mergeFromSheets: (token: string, payload: Record<string, unknown>) =>
    apiJson<{ mergedCount: number }>(
      '/api/admin/sync/merge-from-sheets',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  recordSyncLog: (
    token: string,
    payload: {
      direction: 'push_to_sheets' | 'pull_from_sheets' | 'drive_backup' | 'calendar_event';
      summary: string;
      recordsAffected: number;
      status: 'success' | 'error';
      spreadsheetId?: string;
    }
  ) => apiJson('/api/admin/sync/log', { method: 'POST', body: JSON.stringify(payload) }, token),

  getBackendHealth: (token: string) =>
    apiJson<{
      googleBackend: {
        ok: boolean;
        code: string;
        message: string;
        version?: string;
        spreadsheetId?: string;
        hasSupabaseCache?: boolean;
      };
      hasSupabaseCache: boolean;
    }>('/api/admin/backend-health', {}, token),

  publishPublicCache: (token: string) =>
    apiJson<{
      published: {
        courses: number;
        packages: number;
        teachers: number;
        siteSettingsSynced: boolean;
        via: 'google-sheet-to-supabase' | 'local-to-supabase';
      };
    }>('/api/admin/publish-public-cache', { method: 'POST' }, token),

  uploadFile: (
    token: string,
    payload: {
      folderKey: 'courses' | 'teachers' | 'branding' | 'homework' | 'reports' | 'materials';
      fileName: string;
      mimeType: string;
      base64Data: string;
    }
  ) =>
    apiJson<{
      url: string;
      driveUrl?: string;
      supabasePublicUrl?: string;
      storage: 'drive-and-supabase' | 'drive-only' | 'supabase-only';
      fileName: string;
      folderKey: string;
    }>('/api/files/upload', { method: 'POST', body: JSON.stringify(payload) }, token),
};
