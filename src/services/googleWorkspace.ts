import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
] as const;

let app: FirebaseApp;
if (getApps().length === 0) {
  app = initializeApp(firebaseConfig);
} else {
  app = getApps()[0];
}

const auth = getAuth(app);
const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}

// Strict in-memory token cache (never stored in localStorage or sessionStorage)
let cachedAccessToken: string | null = null;
let isSigningIn = false;

export function initGoogleWorkspaceAuth(
  onSignedIn: (user: User, token: string) => void,
  onSignedOut: () => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      onSignedIn(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onSignedOut();
    }
  });
}

export async function signInWithGoogleWorkspace(): Promise<{ user: User; accessToken: string }> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Workspace access token. Please try again.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleWorkspaceToken(): string | null {
  return cachedAccessToken;
}

export async function signOutGoogleWorkspace(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

async function googleFetch<T>(url: string, accessToken: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Workspace session expired (401). Please sign in with Google again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data as { error?: { message?: string } }).error?.message || `Google API error (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

/**
 * Creates a Google Calendar event with an auto-generated Google Meet conference link.
 */
export async function createCalendarMeetEvent(
  accessToken: string,
  params: {
    summary: string;
    description: string;
    startUtcIso: string;
    durationMins: number;
    attendeeEmails: string[];
  }
): Promise<{ eventId: string; meetLink: string; htmlLink: string }> {
  const start = new Date(params.startUtcIso);
  const end = new Date(start.getTime() + params.durationMins * 60000);
  const requestId = `tzd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const data = await googleFetch<{
    id: string;
    hangoutLink?: string;
    htmlLink?: string;
    conferenceData?: { entryPoints?: Array<{ entryPointType: string; uri: string }> };
  }>(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        summary: params.summary,
        description: params.description,
        start: { dateTime: start.toISOString(), timeZone: 'UTC' },
        end: { dateTime: end.toISOString(), timeZone: 'UTC' },
        attendees: params.attendeeEmails.filter(Boolean).map((email) => ({ email })),
        conferenceData: {
          createRequest: {
            requestId,
            conferenceSolutionKey: { type: 'hangoutsMeet' },
          },
        },
      }),
    }
  );

  const videoEntry = data.conferenceData?.entryPoints?.find((e) => e.entryPointType === 'video')?.uri;
  return {
    eventId: data.id,
    meetLink: videoEntry || data.hangoutLink || '',
    htmlLink: data.htmlLink || '',
  };
}

const SHEET_TABS = ['Courses', 'Packages', 'Teachers', 'Students', 'Guardians', 'Sessions'];

/**
 * Creates a brand-new Tazdeed Master Workbook in the user's Google Sheets.
 */
export async function createTazdeedMasterSpreadsheet(
  accessToken: string
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const data = await googleFetch<{ spreadsheetId: string; spreadsheetUrl: string }>(
    'https://sheets.googleapis.com/v4/spreadsheets',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        properties: { title: `Tazdeed Academy Master Database (${new Date().toISOString().slice(0, 10)})` },
        sheets: SHEET_TABS.map((title) => ({ properties: { title } })),
      }),
    }
  );
  return data;
}

/**
 * Push snapshot from primary store (Supabase/App) -> Google Sheets (batchUpdate).
 */
export async function pushSnapshotToGoogleSheets(
  accessToken: string,
  spreadsheetId: string,
  snapshot: {
    courses: Array<{ id: string; slug: string; onboardingFlow: string; isPublished: boolean; translations: { en: { title: string } }; updatedAt: string }>;
    packages: Array<{ id: string; slug: string; monthlyFeeUsd: number; sessionsPerWeek: number; onboardingFlow: string; flowConfig: { stripePaymentLink?: string }; updatedAt: string }>;
    teachers: Array<{ id: string; name: string; email: string; isHafiz: boolean; timezone: string; updatedAt: string }>;
    students: Array<{ id: string; fullName: string; email: string; age: number; status: string; monthlyFeeUsd: number; updatedAt: string }>;
    guardians: Array<{ id: string; fullName: string; email: string; whatsapp: string; updatedAt: string }>;
    sessions: Array<{ id: string; studentId: string; teacherId: string; scheduledStartUtc: string; status: string; meetLink: string; updatedAt: string }>;
  }
): Promise<{ totalUpdatedRows: number }> {
  const valueRanges = [
    {
      range: 'Courses!A1',
      values: [
        ['id', 'slug', 'title_en', 'onboarding_flow', 'is_published', 'updated_at'],
        ...snapshot.courses.map((c) => [
          c.id,
          c.slug,
          c.translations.en.title,
          c.onboardingFlow,
          String(c.isPublished),
          c.updatedAt,
        ]),
      ],
    },
    {
      range: 'Packages!A1',
      values: [
        ['id', 'slug', 'monthly_fee_usd', 'sessions_per_week', 'onboarding_flow', 'stripe_payment_link', 'updated_at'],
        ...snapshot.packages.map((p) => [
          p.id,
          p.slug,
          String(p.monthlyFeeUsd),
          String(p.sessionsPerWeek),
          p.onboardingFlow,
          p.flowConfig.stripePaymentLink || '',
          p.updatedAt,
        ]),
      ],
    },
    {
      range: 'Teachers!A1',
      values: [
        ['id', 'name', 'email', 'is_hafiz', 'timezone', 'updated_at'],
        ...snapshot.teachers.map((t) => [t.id, t.name, t.email, String(t.isHafiz), t.timezone, t.updatedAt]),
      ],
    },
    {
      range: 'Students!A1',
      values: [
        ['id', 'full_name', 'email', 'age', 'status', 'monthly_fee_usd', 'updated_at'],
        ...snapshot.students.map((s) => [
          s.id,
          s.fullName,
          s.email,
          String(s.age),
          s.status,
          String(s.monthlyFeeUsd),
          s.updatedAt,
        ]),
      ],
    },
    {
      range: 'Guardians!A1',
      values: [
        ['id', 'full_name', 'email', 'whatsapp', 'updated_at'],
        ...snapshot.guardians.map((g) => [g.id, g.fullName, g.email, g.whatsapp, g.updatedAt]),
      ],
    },
    {
      range: 'Sessions!A1',
      values: [
        ['id', 'student_id', 'teacher_id', 'scheduled_start_utc', 'status', 'meet_link', 'updated_at'],
        ...snapshot.sessions.map((s) => [
          s.id,
          s.studentId,
          s.teacherId,
          s.scheduledStartUtc,
          s.status,
          s.meetLink,
          s.updatedAt,
        ]),
      ],
    },
  ];

  const data = await googleFetch<{ totalUpdatedRows?: number }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: valueRanges,
      }),
    }
  );

  return { totalUpdatedRows: data.totalUpdatedRows ?? 0 };
}

/**
 * Pull tabs from Google Sheets -> structured payload for conflict-safe merge into primary store.
 */
export async function pullSnapshotFromGoogleSheets(accessToken: string, spreadsheetId: string) {
  const ranges = ['Courses!A2:F200', 'Packages!A2:G200', 'Students!A2:G500']
    .map((r) => `ranges=${encodeURIComponent(r)}`)
    .join('&');

  const data = await googleFetch<{ valueRanges?: Array<{ values?: string[][] }> }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${ranges}`,
    accessToken
  );

  const [courseRows = [], packageRows = [], studentRows = []] = (data.valueRanges || []).map(
    (vr) => vr.values || []
  );

  return {
    courses: courseRows
      .filter((r) => r[0])
      .map((r) => ({
        id: r[0],
        titleEn: r[2],
        onboardingFlow: r[3],
        isPublished: r[4] !== 'false',
        updatedAt: r[5],
      })),
    packages: packageRows
      .filter((r) => r[0])
      .map((r) => ({
        id: r[0],
        monthlyFeeUsd: Number(r[2]),
        onboardingFlow: r[4],
        stripePaymentLink: r[5],
        updatedAt: r[6],
      })),
    students: studentRows
      .filter((r) => r[0])
      .map((r) => ({
        id: r[0],
        fullName: r[1],
        status: r[4],
        monthlyFeeUsd: Number(r[5]),
        updatedAt: r[6],
      })),
  };
}

/**
 * Backs up Monthly Progress Reports JSON archive to Google Drive (least-privilege drive.file scope).
 */
export async function backupReportsToGoogleDrive(
  accessToken: string,
  reportsPayload: unknown
): Promise<{ fileId: string; fileName: string; webViewLink: string }> {
  const fileName = `Tazdeed-Progress-Reports-Backup-${new Date().toISOString().slice(0, 10)}.json`;
  const metadata = {
    name: fileName,
    mimeType: 'application/json',
  };
  const boundary = '-------tazdeedDriveBackupBoundary';
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${JSON.stringify(reportsPayload, null, 2)}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Workspace session expired (401). Please sign in again.');
  }
  const data = (await res.json()) as { id?: string; name?: string; webViewLink?: string; error?: { message?: string } };
  if (!res.ok || !data.id) {
    throw new Error(data.error?.message || 'Failed to upload backup to Google Drive');
  }
  return {
    fileId: data.id,
    fileName: data.name || fileName,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}
