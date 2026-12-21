import type {
  AcademyBootstrapPayload,
  AuthSession,
  Course,
  OnboardingFlowType,
  OnboardingRequest,
  PortalStatePayload,
  TuitionPackage,
  UserRole,
  WeeklySlot,
} from '../types/tazdeed';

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
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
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

  getPersonas: () =>
    apiJson<{
      teachers: Array<{ id: string; name: string; email: string }>;
      students: Array<{ id: string; name: string; email: string }>;
      guardians: Array<{ id: string; name: string; email: string }>;
    }>('/api/auth/personas'),

  claimAdmin: (passcode: string) =>
    apiJson<{ session: AuthSession }>('/api/auth/admin-claim', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  login: (payload: {
    role: UserRole;
    actorId?: string;
    email?: string;
    passcode?: string;
    googleAccessToken?: string;
  }) =>
    apiJson<{ session: AuthSession }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  registerGuardian: (payload: {
    fullName: string;
    email: string;
    whatsapp: string;
    timezone: string;
  }) =>
    apiJson<{ session: AuthSession }>('/api/auth/register-guardian', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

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
    payload: { fullName: string; age: number; courseId: string; packageId: string; teacherId: string }
  ) =>
    apiJson('/api/guardian/children', { method: 'POST', body: JSON.stringify(payload) }, token),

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

  updateCourse: (token: string, courseId: string, payload: Partial<Course>) =>
    apiJson<{ course: Course }>(
      `/api/admin/courses/${encodeURIComponent(courseId)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    ),

  updatePackage: (token: string, packageId: string, payload: Partial<TuitionPackage>) =>
    apiJson<{ pkg: TuitionPackage }>(
      `/api/admin/packages/${encodeURIComponent(packageId)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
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
    }
  ) => apiJson('/api/admin/teachers', { method: 'POST', body: JSON.stringify(payload) }, token),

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

  seedStarterCatalog: (token: string) =>
    apiJson<{ seeded: boolean; courses: number; packages: number; teachers: number }>(
      '/api/admin/seed-catalog',
      { method: 'POST' },
      token
    ),
};
