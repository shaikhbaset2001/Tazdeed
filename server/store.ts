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
  ProgressReport,
  SiteSettings,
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
