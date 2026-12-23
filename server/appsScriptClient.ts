import type { PortalRole, SiteSettings } from '../src/types/tazdeed.js';

const ALLOWED_APPS_SCRIPT_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

function readEnv(name: string): string {
  return (process.env[name] || '').trim().replace(/^['"]|['"]$/g, '');
}

export function getAppsScriptWebAppUrl(): string | null {
  const raw = readEnv('APPS_SCRIPT_WEBAPP_URL');
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') {
      console.warn('[Apps Script config warning]: APPS_SCRIPT_WEBAPP_URL must use https://');
      return null;
    }
    if (!ALLOWED_APPS_SCRIPT_HOSTS.has(parsed.hostname.toLowerCase())) {
      console.warn(
        '[Apps Script config warning]: APPS_SCRIPT_WEBAPP_URL must point to script.google.com'
      );
      return null;
    }
    return parsed.toString();
  } catch {
    console.warn('[Apps Script config warning]: Invalid APPS_SCRIPT_WEBAPP_URL');
    return null;
  }
}

export function getAppsScriptSecret(): string {
  return readEnv('APPS_SCRIPT_SECRET');
}

export function isAppsScriptConfigured(): boolean {
  return Boolean(getAppsScriptWebAppUrl() && getAppsScriptSecret());
}

export interface AppsScriptSnapshotRaw {
  courses: Record<string, unknown>[];
  packages: Record<string, unknown>[];
  teachers: Record<string, unknown>[];
  students: Record<string, unknown>[];
  guardians: Record<string, unknown>[];
  links: Record<string, unknown>[];
  onboardingRequests: Record<string, unknown>[];
  sessions: Record<string, unknown>[];
  homework: Record<string, unknown>[];
  reports: Record<string, unknown>[];
  payments: Record<string, unknown>[];
  syncLogs: Record<string, unknown>[];
  siteSettings: Partial<SiteSettings> | null;
}

export interface AppsScriptPublicCatalogRaw {
  courses: Record<string, unknown>[];
  packages: Record<string, unknown>[];
  teachers: Record<string, unknown>[];
  siteSettings: Partial<SiteSettings> | null;
}

export interface AppsScriptCredentialRow {
  id: string;
  role: PortalRole;
  actor_id: string;
  email: string;
  password_salt: string;
  password_hash: string;
  must_change_password?: boolean;
  updated_at?: string;
}

export interface AppsScriptDriveUploadResult {
  fileId: string;
  fileName: string;
  folderKey: string;
  webViewLink: string;
  directUrl: string;
}

export interface AppsScriptPublishSummary {
  courses: number;
  packages: number;
  teachers: number;
  siteSettings: boolean;
}

async function appsScriptRpc<T>(
  action: string,
  payload: Record<string, unknown> = {},
  timeoutMs = 25000
): Promise<T> {
  const webAppUrl = getAppsScriptWebAppUrl();
  const secret = getAppsScriptSecret();
  if (!webAppUrl || !secret) {
    throw new Error(
      'Google Sheet Main Backend is not configured. Set APPS_SCRIPT_WEBAPP_URL and APPS_SCRIPT_SECRET.'
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(webAppUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
        Accept: 'application/json',
      },
      // Apps Script Web App returns 302 -> script.googleusercontent.com on POST
      redirect: 'follow',
      body: JSON.stringify({ secret, action, payload }),
      signal: controller.signal,
    });

    const rawText = await res.text();
    if (!res.ok) {
      throw new Error(`Google Sheet backend HTTP ${res.status}`);
    }

    let parsed: { ok?: boolean; data?: T; error?: string };
    try {
      parsed = JSON.parse(rawText) as { ok?: boolean; data?: T; error?: string };
    } catch {
      throw new Error(
        'Google Apps Script did not return valid JSON. Verify the Web App deployment access is set to "Anyone".'
      );
    }

    if (!parsed.ok) {
      throw new Error(parsed.error || `Google Sheet backend action "${action}" failed.`);
    }

    return parsed.data as T;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Google Sheet backend request timed out (${action}).`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export const appsScriptClient = {
  isConfigured: isAppsScriptConfigured,
  getWebAppUrl: getAppsScriptWebAppUrl,

  ping: () =>
    appsScriptRpc<{
      version: string;
      spreadsheetId: string;
      hasSupabaseCache: boolean;
      driveRootFolderId: string;
    }>('ping'),

  getSnapshot: () => appsScriptRpc<AppsScriptSnapshotRaw>('getSnapshot'),

  getPublicCatalog: () => appsScriptRpc<AppsScriptPublicCatalogRaw>('getPublicCatalog'),

  upsertRecord: (table: string, record: Record<string, unknown>) =>
    appsScriptRpc<Record<string, unknown>>('upsertRecord', { table, record }),

  deleteRecord: (table: string, id: string) =>
    appsScriptRpc<{ deleted: boolean }>('deleteRecord', { table, id }),

  saveSiteSettings: (settings: SiteSettings) =>
    appsScriptRpc<SiteSettings>('saveSiteSettings', { settings }),

  getCredentialByEmail: (role: PortalRole, email: string) =>
    appsScriptRpc<AppsScriptCredentialRow | null>('getCredentialByEmail', { role, email }),

  getCredentialByActor: (role: PortalRole, actorId: string) =>
    appsScriptRpc<AppsScriptCredentialRow | null>('getCredentialByActor', { role, actorId }),

  upsertCredential: (record: AppsScriptCredentialRow) =>
    appsScriptRpc<{ saved: boolean }>('upsertCredential', { record }),

  syncCredentialEmail: (role: PortalRole, actorId: string, email: string) =>
    appsScriptRpc<{ updated: boolean }>('syncCredentialEmail', { role, actorId, email }),

  deleteCredential: (role: PortalRole, actorId: string) =>
    appsScriptRpc<{ deleted: boolean }>('deleteCredential', { role, actorId }),

  listCredentials: () =>
    appsScriptRpc<
      Array<{ role: PortalRole; actorId: string; hasPassword: boolean; updatedAt: string }>
    >('listCredentials'),

  uploadDriveFile: (payload: {
    folderKey: string;
    fileName: string;
    mimeType: string;
    base64Data: string;
    isPublic: boolean;
  }) => appsScriptRpc<AppsScriptDriveUploadResult>('uploadDriveFile', payload, 45000),

  publishPublicToSupabase: () =>
    appsScriptRpc<AppsScriptPublishSummary>('publishPublicToSupabase', {}, 35000),
};
