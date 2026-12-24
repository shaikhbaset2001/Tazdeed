import type { PortalRole, SiteSettings } from '../src/types/tazdeed.js';

const ALLOWED_APPS_SCRIPT_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

function readEnv(name: string): string {
  return (process.env[name] || '').trim().replace(/^['"]|['"]$/g, '');
}

export type AppsScriptErrorCode =
  | 'NOT_CONFIGURED'
  | 'INVALID_URL_FORMAT'
  | 'TEST_DEV_URL'
  | 'AUTH_REQUIRED_ACCESS_NOT_ANYONE'
  | 'MISSING_DOPOST_OLD_DEPLOYMENT'
  | 'DEPLOYMENT_NOT_FOUND'
  | 'SECRET_MISMATCH'
  | 'NON_JSON_RESPONSE'
  | 'HTTP_ERROR'
  | 'TIMEOUT'
  | 'NETWORK_ERROR';

export class AppsScriptRpcError extends Error {
  code: AppsScriptErrorCode;

  constructor(code: AppsScriptErrorCode, message: string) {
    super(message);
    this.name = 'AppsScriptRpcError';
    this.code = code;
  }
}

function parseRawWebAppUrl(): { url: string | null; issueCode?: AppsScriptErrorCode; issueMessage?: string } {
  const raw = readEnv('APPS_SCRIPT_WEBAPP_URL');
  if (!raw) return { url: null, issueCode: 'NOT_CONFIGURED' };

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') {
      return {
        url: null,
        issueCode: 'INVALID_URL_FORMAT',
        issueMessage: 'APPS_SCRIPT_WEBAPP_URL must start with https://',
      };
    }
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_APPS_SCRIPT_HOSTS.has(host)) {
      return {
        url: null,
        issueCode: 'INVALID_URL_FORMAT',
        issueMessage:
          'APPS_SCRIPT_WEBAPP_URL must be a Google Apps Script Web App URL (https://script.google.com/macros/s/.../exec).',
      };
    }
    if (/\/dev\/?$/i.test(parsed.pathname)) {
      return {
        url: null,
        issueCode: 'TEST_DEV_URL',
        issueMessage:
          'APPS_SCRIPT_WEBAPP_URL ends with /dev (test URL). Deploy a production Web App URL ending with /exec instead.',
      };
    }
    if (!/\/macros\/s\/[^/]+\/exec\/?$/i.test(parsed.pathname) && !/\/a\/macros\/[^/]+\/s\/[^/]+\/exec\/?$/i.test(parsed.pathname)) {
      return {
        url: null,
        issueCode: 'INVALID_URL_FORMAT',
        issueMessage:
          'APPS_SCRIPT_WEBAPP_URL must be the deployed Web App URL ending in /exec (not the Apps Script editor /edit link).',
      };
    }
    return { url: parsed.toString() };
  } catch {
    return {
      url: null,
      issueCode: 'INVALID_URL_FORMAT',
      issueMessage: 'APPS_SCRIPT_WEBAPP_URL is not a valid URL.',
    };
  }
}

export function getAppsScriptWebAppUrl(): string | null {
  return parseRawWebAppUrl().url;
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

function classifyHtmlFailure(rawText: string): AppsScriptRpcError {
  const lower = rawText.toLowerCase();
  if (lower.includes('script function not found: dopost') || lower.includes('function not found')) {
    return new AppsScriptRpcError(
      'MISSING_DOPOST_OLD_DEPLOYMENT',
      'Your deployed Apps Script Web App is running an older version without doPost(). Paste v2.0.0 code, save, then click Deploy → Manage deployments → Edit → New version → Deploy.'
    );
  }
  if (
    lower.includes('accounts.google.com') ||
    lower.includes('servicelogin') ||
    lower.includes('sign in - google accounts') ||
    lower.includes('authorization is required')
  ) {
    return new AppsScriptRpcError(
      'AUTH_REQUIRED_ACCESS_NOT_ANYONE',
      'Google Apps Script Web App requires Google login. In Apps Script click Deploy → Manage deployments → Edit and set "Execute as: Me" and "Who has access: Anyone".'
    );
  }
  if (
    lower.includes('unable to open the file') ||
    lower.includes('page not found') ||
    lower.includes('404')
  ) {
    return new AppsScriptRpcError(
      'DEPLOYMENT_NOT_FOUND',
      'Google Apps Script Web App deployment URL was not found. Re-copy the active /exec URL from Deploy → Manage deployments.'
    );
  }
  return new AppsScriptRpcError(
    'NON_JSON_RESPONSE',
    'Google Apps Script returned HTML instead of JSON. Ensure v2.0.0 is deployed as a New Version with "Execute as: Me" and "Who has access: Anyone".'
  );
}

/**
 * Executes a JSON RPC request against the Google Apps Script Web App.
 * Explicitly manages Google's 302 POST -> GET /macros/echo redirect while
 * enforcing strict host allowlisting (prevents SSRF open redirects).
 */
async function appsScriptRpc<T>(
  action: string,
  payload: Record<string, unknown> = {},
  timeoutMs = 25000
): Promise<T> {
  const urlCheck = parseRawWebAppUrl();
  const secret = getAppsScriptSecret();
  if (!urlCheck.url) {
    throw new AppsScriptRpcError(
      urlCheck.issueCode || 'NOT_CONFIGURED',
      urlCheck.issueMessage ||
        'Google Sheet Main Backend is not configured. Set APPS_SCRIPT_WEBAPP_URL and APPS_SCRIPT_SECRET.'
    );
  }
  if (!secret) {
    throw new AppsScriptRpcError(
      'NOT_CONFIGURED',
      'APPS_SCRIPT_SECRET is not set on the server.'
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const requestBody = JSON.stringify({ secret, action, payload });
    let currentUrl = urlCheck.url;
    let currentMethod: 'POST' | 'GET' = 'POST';
    let res: Response | null = null;

    for (let hop = 0; hop < 5; hop++) {
      res = await fetch(currentUrl, {
        method: currentMethod,
        headers:
          currentMethod === 'POST'
            ? {
                'Content-Type': 'text/plain;charset=utf-8',
                Accept: 'application/json',
              }
            : { Accept: 'application/json' },
        redirect: 'manual',
        body: currentMethod === 'POST' ? requestBody : undefined,
        signal: controller.signal,
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) break;
        const nextParsed = new URL(loc, currentUrl);
        const nextHost = nextParsed.hostname.toLowerCase();

        if (nextHost === 'accounts.google.com') {
          throw new AppsScriptRpcError(
            'AUTH_REQUIRED_ACCESS_NOT_ANYONE',
            'Google Apps Script Web App redirected to Google Sign-In. Set "Who has access: Anyone" under Deploy → Manage deployments.'
          );
        }
        if (nextParsed.protocol !== 'https:' || !ALLOWED_APPS_SCRIPT_HOSTS.has(nextHost)) {
          throw new AppsScriptRpcError(
            'NON_JSON_RESPONSE',
            'Apps Script Web App redirected to an unexpected host. Verify the /exec deployment URL.'
          );
        }

        currentUrl = nextParsed.toString();
        // Google Apps Script responds to POST with 302 -> GET /macros/echo
        currentMethod = res.status === 307 || res.status === 308 ? currentMethod : 'GET';
        continue;
      }

      break;
    }

    if (!res) {
      throw new AppsScriptRpcError('NETWORK_ERROR', 'No response received from Google Apps Script.');
    }

    const rawText = await res.text();
    const trimmed = rawText.trim();

    if (!res.ok) {
      if (trimmed.startsWith('<')) {
        throw classifyHtmlFailure(trimmed);
      }
      throw new AppsScriptRpcError('HTTP_ERROR', `Google Sheet backend HTTP ${res.status}`);
    }

    let parsed: { ok?: boolean; data?: T; error?: string };
    try {
      parsed = JSON.parse(trimmed) as { ok?: boolean; data?: T; error?: string };
    } catch {
      throw classifyHtmlFailure(trimmed);
    }

    if (!parsed.ok) {
      const msg = parsed.error || `Google Sheet backend action "${action}" failed.`;
      if (/unauthorized|secret/i.test(msg)) {
        throw new AppsScriptRpcError('SECRET_MISMATCH', msg);
      }
      throw new AppsScriptRpcError('HTTP_ERROR', msg);
    }

    return parsed.data as T;
  } catch (err) {
    if (err instanceof AppsScriptRpcError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AppsScriptRpcError('TIMEOUT', `Google Sheet backend request timed out (${action}).`);
    }
    throw new AppsScriptRpcError(
      'NETWORK_ERROR',
      err instanceof Error ? err.message : 'Unable to reach Google Apps Script Web App.'
    );
  } finally {
    clearTimeout(timer);
  }
}

export const appsScriptClient = {
  isConfigured: isAppsScriptConfigured,
  getWebAppUrl: getAppsScriptWebAppUrl,

  async diagnoseConnection(): Promise<{
    ok: boolean;
    code: 'OK' | AppsScriptErrorCode;
    message: string;
    version?: string;
    spreadsheetId?: string;
    hasSupabaseCache?: boolean;
  }> {
    const urlCheck = parseRawWebAppUrl();
    if (!urlCheck.url) {
      return {
        ok: false,
        code: urlCheck.issueCode || 'NOT_CONFIGURED',
        message:
          urlCheck.issueMessage ||
          'APPS_SCRIPT_WEBAPP_URL is not configured on the server yet.',
      };
    }
    if (!getAppsScriptSecret()) {
      return {
        ok: false,
        code: 'NOT_CONFIGURED',
        message: 'APPS_SCRIPT_SECRET is not configured on the server yet.',
      };
    }

    try {
      const info = await appsScriptRpc<{
        version: string;
        spreadsheetId: string;
        hasSupabaseCache: boolean;
        driveRootFolderId: string;
      }>('ping', {}, 15000);
      return {
        ok: true,
        code: 'OK',
        message: `Connected to Tazdeed Google Sheet Main Backend (v${info.version || '2.0.0'}).`,
        version: info.version,
        spreadsheetId: info.spreadsheetId,
        hasSupabaseCache: info.hasSupabaseCache,
      };
    } catch (err) {
      if (err instanceof AppsScriptRpcError) {
        return { ok: false, code: err.code, message: err.message };
      }
      return {
        ok: false,
        code: 'NETWORK_ERROR',
        message: err instanceof Error ? err.message : 'Connection test failed.',
      };
    }
  },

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
