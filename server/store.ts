import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AuthSession,
  ClassSession,
  Course,
  Guardian,
  GuardianStudentLink,
  HomeworkTask,
  OnboardingRequest,
  PaymentRecord,
  PortalRole,
  ProgressReport,
  SiteSettings,
  Student,
  SyncLog,
  Teacher,
  TuitionPackage,
  UserRole,
} from '../src/types/tazdeed.js';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// ── Password & Passcode Hashing (scrypt + per-user random salt) ───────────────
export function hashSecret(secret: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(secret, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifySecret(secret: string, salt: string, hash: string): boolean {
  if (!secret || !salt || !hash) return false;
  try {
    const candidate = Buffer.from(crypto.scryptSync(secret, salt, 64).toString('hex'), 'hex');
    const stored = Buffer.from(hash, 'hex');
    if (candidate.length !== stored.length) return false;
    return crypto.timingSafeEqual(candidate, stored);
  } catch {
    return false;
  }
}

// ── Admin Passcode Local State ────────────────────────────────────────────────
let claimedAdminSalt: string | null = null;
let claimedAdminHash: string | null = null;

export function getFounderAdminEmail(): string {
  return process.env.TAZDEED_ADMIN_EMAIL?.trim().toLowerCase() || 'contact.knltc@gmail.com';
}

export function hasAdminPasscodeEnv(): boolean {
  return Boolean(process.env.TAZDEED_ADMIN_PASSCODE && process.env.TAZDEED_ADMIN_PASSCODE.trim().length > 0);
}

export function isAdminClaimed(): boolean {
  return hasAdminPasscodeEnv() || Boolean(claimedAdminHash);
}

export function claimAdminPasscode(passcode: string): boolean {
  if (isAdminClaimed()) return false;
  const clean = passcode.trim();
  if (clean.length < 8) return false;
  const { salt, hash } = hashSecret(clean);
  claimedAdminSalt = salt;
  claimedAdminHash = hash;
  return true;
}

export function setLocalAdminPasscode(passcode: string): boolean {
  const clean = passcode.trim();
  if (clean.length < 8) return false;
  const { salt, hash } = hashSecret(clean);
  claimedAdminSalt = salt;
  claimedAdminHash = hash;
  return true;
}

export function verifyAdminPasscode(passcode: string): boolean {
  const clean = passcode.trim();
  if (!clean) return false;
  // Rotated / claimed hash takes precedence if set
  if (claimedAdminSalt && claimedAdminHash) {
    return verifySecret(clean, claimedAdminSalt, claimedAdminHash);
  }
  const envPass = process.env.TAZDEED_ADMIN_PASSCODE?.trim();
  if (envPass) {
    const a = Buffer.from(clean);
    const b = Buffer.from(envPass);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
  return false;
}

// ── Local User Credentials Store (Student / Guardian / Teacher) ───────────────
export interface UserCredentialRecord {
  id: string;
  role: PortalRole;
  actorId: string;
  email: string;
  salt: string;
  hash: string;
  mustChangePassword?: boolean;
  updatedAt: string;
}

const localUserCredentials = new Map<string, UserCredentialRecord>();

function credKey(role: PortalRole, actorId: string): string {
  return `${role}:${actorId}`;
}

export function setLocalUserCredential(record: UserCredentialRecord): void {
  localUserCredentials.set(credKey(record.role, record.actorId), {
    ...record,
    email: record.email.trim().toLowerCase(),
  });
}

export function getLocalUserCredentialByActor(
  role: PortalRole,
  actorId: string
): UserCredentialRecord | undefined {
  return localUserCredentials.get(credKey(role, actorId));
}

export function getLocalUserCredentialByEmail(
  role: PortalRole,
  email: string
): UserCredentialRecord | undefined {
  const norm = email.trim().toLowerCase();
  for (const rec of localUserCredentials.values()) {
    if (rec.role === role && rec.email === norm) {
      return rec;
    }
  }
  return undefined;
}

export function deleteLocalUserCredential(role: PortalRole, actorId: string): void {
  localUserCredentials.delete(credKey(role, actorId));
}

export function listLocalUserCredentials(): UserCredentialRecord[] {
  return Array.from(localUserCredentials.values());
}

// ── Server-Side Brute-Force Rate Limiter & Auto-Lockout ───────────────────────
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const FAILURE_WINDOW_MS = 15 * 60 * 1000;

interface AuthAttemptBucket {
  count: number;
  firstFailedAt: number;
  lockedUntil: number;
}

const authAttemptBuckets = new Map<string, AuthAttemptBucket>();

function pruneExpiredAuthBuckets(now: number): void {
  if (authAttemptBuckets.size < 200) return;
  for (const [key, bucket] of authAttemptBuckets.entries()) {
    const expiredLock = bucket.lockedUntil > 0 && now >= bucket.lockedUntil;
    const expiredWindow = bucket.lockedUntil === 0 && now - bucket.firstFailedAt > FAILURE_WINDOW_MS;
    if (expiredLock || expiredWindow) {
      authAttemptBuckets.delete(key);
    }
  }
}

export function checkAuthLockout(key: string): {
  locked: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
} {
  const now = Date.now();
  const bucket = authAttemptBuckets.get(key);
  if (!bucket) {
    return { locked: false, retryAfterSeconds: 0, remainingAttempts: MAX_FAILED_ATTEMPTS };
  }
  if (bucket.lockedUntil > now) {
    return {
      locked: true,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.lockedUntil - now) / 1000)),
      remainingAttempts: 0,
    };
  }
  if (bucket.lockedUntil > 0 || now - bucket.firstFailedAt > FAILURE_WINDOW_MS) {
    authAttemptBuckets.delete(key);
    return { locked: false, retryAfterSeconds: 0, remainingAttempts: MAX_FAILED_ATTEMPTS };
  }
  return {
    locked: false,
    retryAfterSeconds: 0,
    remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - bucket.count),
  };
}

export function recordAuthFailure(key: string): {
  locked: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
} {
  const now = Date.now();
  pruneExpiredAuthBuckets(now);
  const existing = authAttemptBuckets.get(key);
  let bucket: AuthAttemptBucket;

  if (!existing || now - existing.firstFailedAt > FAILURE_WINDOW_MS || (existing.lockedUntil > 0 && now >= existing.lockedUntil)) {
    bucket = { count: 1, firstFailedAt: now, lockedUntil: 0 };
  } else {
    bucket = { ...existing, count: existing.count + 1 };
  }

  if (bucket.count >= MAX_FAILED_ATTEMPTS) {
    bucket.lockedUntil = now + LOCKOUT_DURATION_MS;
    authAttemptBuckets.set(key, bucket);
    return {
      locked: true,
      retryAfterSeconds: Math.ceil(LOCKOUT_DURATION_MS / 1000),
      remainingAttempts: 0,
    };
  }

  authAttemptBuckets.set(key, bucket);
  return {
    locked: false,
    retryAfterSeconds: 0,
    remainingAttempts: MAX_FAILED_ATTEMPTS - bucket.count,
  };
}

export function clearAuthFailures(key: string): void {
  authAttemptBuckets.delete(key);
}

// ── Session Tokens (HMAC-SHA256, Memory-Only on Client) ───────────────────────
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

export const defaultSiteSettings = (): SiteSettings => ({
  brandName: 'Tazdeed',
  heroKicker: '',
  heroTitle: '',
  heroSubtitle: '',
  heroPillars: [],
  visionTitle: '',
  visionSubtitle: '',
  roadmapSteps: [],
  footerTagline: '',
  contactEmail: '',
  contactWhatsapp: '',
  updatedAt: new Date().toISOString(),
});

/**
 * Clean-slate local fallback store: ZERO hardcoded demo courses, packages,
 * teachers, students, payments, or images. All real content is managed dynamically
 * via Admin CRUD or synced from Supabase / Google Sheets.
 */
export let localSiteSettings: SiteSettings = defaultSiteSettings();

export function setLocalSiteSettings(next: SiteSettings): void {
  localSiteSettings = next;
}

export const db: AcademyDatabase = {
  courses: [],
  packages: [],
  teachers: [],
  students: [],
  guardians: [],
  links: [],
  onboardingRequests: [],
  sessions: [],
  homework: [],
  reports: [],
  payments: [],
  syncLogs: [],
};
