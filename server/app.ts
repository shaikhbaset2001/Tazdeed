import crypto from 'node:crypto';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type {
  AuthSession,
  Course,
  OnboardingFlowType,
  OnboardingRequest,
  PortalRole,
  SiteSettings,
  Student,
  Teacher,
  TuitionPackage,
  UserRole,
} from '../src/types/tazdeed.js';
import { repo, type AcademyUploadFolder } from './repo.js';
import {
  checkAuthLockout,
  clearAuthFailures,
  getConfiguredAdminEmail,
  isAdminEnvConfigured,
  recordAuthFailure,
  sanitizeExternalUrl,
  signSessionToken,
  verifyAdminEnvCredentials,
  verifySessionToken,
} from './store.js';

interface AuthedRequest extends Request {
  session?: Omit<AuthSession, 'token'>;
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  if (Array.isArray(fwd) && fwd[0]) {
    return fwd[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

const VALID_FLOWS: OnboardingFlowType[] = [
  'trial_then_subscribe',
  'direct_checkout',
  'inquiry_consultation',
  'assessment_then_trial',
  'free_scholarship',
];

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

function asyncHandler(fn: (req: AuthedRequest, res: Response) => Promise<void>) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
}

function requireAuth(allowedRoles?: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const session = verifySessionToken(authHeader.slice(7));
    if (!session) {
      res.status(401).json({ error: 'Invalid or expired session token' });
      return;
    }
    if (allowedRoles && !allowedRoles.includes(session.role)) {
      res.status(403).json({ error: 'Insufficient role permissions' });
      return;
    }
    req.session = session;
    next();
  };
}

export function createApiApp(): Express {
  const app = express();
  const defaultJsonParser = express.json({ limit: '2mb' });
  const uploadJsonParser = express.json({ limit: '12mb' });
  app.use((req, res, next) => {
    if (req.path === '/api/files/upload') {
      uploadJsonParser(req, res, next);
      return;
    }
    defaultJsonParser(req, res, next);
  });

  // ── Public Academy Endpoints ────────────────────────────────────────────────
  app.get(
    '/api/bootstrap',
    asyncHandler(async (_req, res) => {
      res.json(await repo.getBootstrap());
    })
  );

  app.get(
    '/api/slots',
    asyncHandler(async (req, res) => {
      const teacherId = typeof req.query.teacherId === 'string' ? req.query.teacherId : undefined;
      const daysRaw = typeof req.query.days === 'string' ? Number(req.query.days) : 7;
      const days = Number.isFinite(daysRaw) ? Math.min(Math.max(daysRaw, 1), 14) : 7;
      const slots = await repo.computeAvailableSlots(teacherId, days);
      res.json({ slots });
    })
  );

  app.post(
    '/api/auth/login',
    asyncHandler(async (req, res) => {
      const role = req.body?.role as UserRole;
      if (!['admin', 'teacher', 'student', 'guardian'].includes(role)) {
        res.status(400).json({ error: 'Invalid role selected.' });
        return;
      }

      const ip = getClientIp(req);

      if (role === 'admin') {
        const lockKey = `admin:${ip}`;
        const lockState = checkAuthLockout(lockKey);
        if (lockState.locked) {
          res.status(429).json({
            error: `Admin sign-in is temporarily locked after repeated failed attempts. Try again in ${Math.ceil(lockState.retryAfterSeconds / 60)} minute(s).`,
            retryAfterSeconds: lockState.retryAfterSeconds,
          });
          return;
        }

        if (!isAdminEnvConfigured()) {
          res.status(503).json({
            error:
              'Admin credentials are not configured on the server yet. Add TAZDEED_ADMIN_EMAIL and TAZDEED_ADMIN_PASSWORD in Vercel Environment Variables and redeploy.',
          });
          return;
        }

        const adminEmail =
          typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
        const adminPassword =
          typeof req.body?.password === 'string' ? req.body.password : '';

        if (!adminEmail || !adminEmail.includes('@') || !adminPassword.trim()) {
          res.status(400).json({ error: 'Admin email and password are required.' });
          return;
        }

        const validAdmin = verifyAdminEnvCredentials(adminEmail, adminPassword);
        if (!validAdmin) {
          const failState = recordAuthFailure(lockKey);
          if (failState.locked) {
            res.status(429).json({
              error: `Too many failed sign-in attempts. Admin access is locked for ${Math.ceil(failState.retryAfterSeconds / 60)} minutes.`,
              retryAfterSeconds: failState.retryAfterSeconds,
            });
            return;
          }
          res.status(401).json({
            error: `Invalid admin email or password. ${failState.remainingAttempts} attempt(s) remaining before temporary lockout.`,
            remainingAttempts: failState.remainingAttempts,
          });
          return;
        }

        clearAuthFailures(lockKey);
        const session = signSessionToken({
          role: 'admin',
          actorId: 'admin_founder',
          displayName: 'Academy Admin',
          email: getConfiguredAdminEmail(),
        });
        res.json({ session });
        return;
      }

      const portalRole = role as PortalRole;
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!email || !email.includes('@') || !password.trim()) {
        res.status(400).json({ error: 'Valid email address and password are required.' });
        return;
      }

      const lockKey = `portal:${ip}:${portalRole}:${email}`;
      const lockState = checkAuthLockout(lockKey);
      if (lockState.locked) {
        res.status(429).json({
          error: `Too many failed sign-in attempts. Please wait ${Math.ceil(lockState.retryAfterSeconds / 60)} minute(s) before trying again.`,
          retryAfterSeconds: lockState.retryAfterSeconds,
        });
        return;
      }

      const verified = await repo.verifyUserPassword(portalRole, email, password);
      const snap = await repo.getSnapshot();

      let actor: { id: string; displayName: string; email: string } | null = null;
      if (verified.ok) {
        if (portalRole === 'teacher') {
          const t = snap.teachers.find(
            (x) => (verified.actorId && x.id === verified.actorId) || x.email.toLowerCase() === email
          );
          if (t) actor = { id: t.id, displayName: t.name, email: t.email };
        } else if (portalRole === 'guardian') {
          const g = snap.guardians.find(
            (x) => (verified.actorId && x.id === verified.actorId) || x.email.toLowerCase() === email
          );
          if (g) actor = { id: g.id, displayName: g.fullName, email: g.email };
        } else {
          const s = snap.students.find(
            (x) => (verified.actorId && x.id === verified.actorId) || x.email.toLowerCase() === email
          );
          if (s) actor = { id: s.id, displayName: s.fullName, email: s.email };
        }
      }

      if (!verified.ok || !actor) {
        const failState = recordAuthFailure(lockKey);
        if (failState.locked) {
          res.status(429).json({
            error: `Too many failed sign-in attempts. Please wait ${Math.ceil(failState.retryAfterSeconds / 60)} minutes before trying again.`,
            retryAfterSeconds: failState.retryAfterSeconds,
          });
          return;
        }
        // Uniform generic error prevents email/account enumeration
        res.status(401).json({
          error: 'Invalid email or password.',
          remainingAttempts: failState.remainingAttempts,
        });
        return;
      }

      clearAuthFailures(lockKey);
      res.json({
        session: signSessionToken({
          role: portalRole,
          actorId: actor.id,
          displayName: actor.displayName,
          email: actor.email,
        }),
      });
    })
  );

  app.post(
    '/api/auth/register-guardian',
    asyncHandler(async (req, res) => {
      const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const whatsapp = typeof req.body?.whatsapp === 'string' ? req.body.whatsapp.trim() : '';
      const timezone = typeof req.body?.timezone === 'string' ? req.body.timezone.trim() : 'UTC';
      const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

      if (!fullName || !email || !email.includes('@')) {
        res.status(400).json({ error: 'Valid full name and email are required.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }

      const snap = await repo.getSnapshot();
      const existing = snap.guardians.find((g) => g.email.toLowerCase() === email);
      if (existing) {
        res.status(409).json({
          error: 'A Guardian account with this email already exists. Please sign in instead.',
        });
        return;
      }

      const guardian = {
        id: makeId('grd'),
        fullName,
        email,
        whatsapp: whatsapp || 'Not provided',
        timezone,
        preferredLanguage: 'en' as const,
        billingEmail: email,
        updatedAt: new Date().toISOString(),
      };
      await repo.upsertGuardian(guardian);
      await repo.setUserPassword({
        role: 'guardian',
        actorId: guardian.id,
        email: guardian.email,
        password,
      });

      const session = signSessionToken({
        role: 'guardian',
        actorId: guardian.id,
        displayName: guardian.fullName,
        email: guardian.email,
      });
      res.status(201).json({ session, guardian });
    })
  );

  app.post(
    '/api/auth/change-password',
    requireAuth(['student', 'guardian', 'teacher']),
    asyncHandler(async (req, res) => {
      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword.trim() : '';
      const newPassword =
        typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';

      if (!currentPassword) {
        res.status(400).json({ error: 'Current password is required.' });
        return;
      }
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters.' });
        return;
      }

      const portalRole = req.session!.role as PortalRole;
      const valid = await repo.verifyUserPasswordByActor(
        portalRole,
        req.session!.actorId,
        currentPassword
      );
      if (!valid) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }

      await repo.setUserPassword({
        role: portalRole,
        actorId: req.session!.actorId,
        email: req.session!.email,
        password: newPassword,
        mustChangePassword: false,
      });
      res.json({ updated: true });
    })
  );

  app.get(
    '/api/admin/credentials-status',
    requireAuth(['admin']),
    asyncHandler(async (_req, res) => {
      const statuses = await repo.listCredentialStatus();
      res.json({ statuses });
    })
  );

  app.post(
    '/api/admin/set-user-password',
    requireAuth(['admin']),
    asyncHandler(async (req, res) => {
      const role = req.body?.role as PortalRole;
      const actorId = typeof req.body?.actorId === 'string' ? req.body.actorId.trim() : '';
      const newPassword =
        typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';

      if (!['student', 'guardian', 'teacher'].includes(role) || !actorId) {
        res.status(400).json({ error: 'Valid role and user ID are required.' });
        return;
      }
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }

      const snap = await repo.getSnapshot();
      let email = '';
      if (role === 'teacher') {
        email = snap.teachers.find((t) => t.id === actorId)?.email || '';
      } else if (role === 'guardian') {
        email = snap.guardians.find((g) => g.id === actorId)?.email || '';
      } else {
        email = snap.students.find((s) => s.id === actorId)?.email || '';
      }

      if (!email) {
        res.status(404).json({ error: 'Target user account not found.' });
        return;
      }

      await repo.setUserPassword({
        role,
        actorId,
        email,
        password: newPassword,
        mustChangePassword: true,
      });
      res.json({ updated: true, email });
    })
  );

  // ── Adaptive Public Onboarding Submission (5 Admin-Configured Flows) ────────
  app.post(
    '/api/onboarding',
    asyncHandler(async (req, res) => {
      const flowType = req.body?.flowType as OnboardingFlowType;
      const courseId = typeof req.body?.courseId === 'string' ? req.body.courseId : '';
      const packageId = typeof req.body?.packageId === 'string' ? req.body.packageId : undefined;
      const applicantRole = req.body?.applicantRole === 'guardian' ? 'guardian' : 'student';
      const studentName = typeof req.body?.studentName === 'string' ? req.body.studentName.trim() : '';
      const studentAge = Number(req.body?.studentAge);
      const guardianName = typeof req.body?.guardianName === 'string' ? req.body.guardianName.trim() : undefined;
      const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
      const whatsapp = typeof req.body?.whatsapp === 'string' ? req.body.whatsapp.trim() : '';
      const timezone = typeof req.body?.timezone === 'string' ? req.body.timezone.trim() : 'UTC';
      const preferredLanguage = typeof req.body?.preferredLanguage === 'string' ? req.body.preferredLanguage : 'en';
      const requestedSlotUtc = typeof req.body?.requestedSlotUtc === 'string' ? req.body.requestedSlotUtc : undefined;
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 1200) : undefined;
      const assessmentAnswers =
        req.body?.assessmentAnswers && typeof req.body.assessmentAnswers === 'object'
          ? (req.body.assessmentAnswers as Record<string, string>)
          : undefined;
      const meetLink = sanitizeExternalUrl(req.body?.meetLink);
      const googleEventId = typeof req.body?.googleEventId === 'string' ? req.body.googleEventId : undefined;

      if (!VALID_FLOWS.includes(flowType)) {
        res.status(400).json({ error: 'Invalid onboarding flow type.' });
        return;
      }
      if (!studentName || !email || !email.includes('@') || !whatsapp) {
        res.status(400).json({ error: 'Student name, valid email, and WhatsApp number are required.' });
        return;
      }
      if (!Number.isFinite(studentAge) || studentAge < 3 || studentAge > 105) {
        res.status(400).json({ error: 'Please provide a valid learner age between 3 and 105.' });
        return;
      }

      const snap = await repo.getSnapshot();
      const pkg = packageId ? snap.packages.find((p) => p.id === packageId) : undefined;
      const course = snap.courses.find((c) => c.id === courseId) ?? snap.courses[0];

      const now = new Date().toISOString();
      const record: OnboardingRequest = {
        id: makeId('req'),
        flowType,
        courseId: course?.id || courseId || '',
        packageId: pkg?.id,
        applicantRole,
        studentName,
        studentAge,
        guardianName: applicantRole === 'guardian' ? guardianName || studentName : undefined,
        email,
        whatsapp,
        timezone,
        preferredLanguage: preferredLanguage as OnboardingRequest['preferredLanguage'],
        requestedSlotUtc,
        assessmentAnswers,
        notes,
        status: requestedSlotUtc ? 'trial_booked' : 'new',
        googleEventId,
        meetLink,
        createdAt: now,
        updatedAt: now,
      };

      await repo.upsertOnboardingRequest(record);
      const stripeUrl = sanitizeExternalUrl(
        pkg?.flowConfig.stripePaymentLink ?? course?.flowConfig.stripePaymentLink
      );

      res.status(201).json({
        request: record,
        stripePaymentLink: flowType === 'direct_checkout' ? stripeUrl : undefined,
      });
    })
  );

  // ── Protected Portal State ──────────────────────────────────────────────────
  app.get(
    '/api/portal/state',
    requireAuth(),
    asyncHandler(async (req, res) => {
      res.json(await repo.getPortalState(req.session!));
    })
  );

  // ── Guardian Endpoints (Multi-Child Management & Booking) ───────────────────
  app.post(
    '/api/guardian/children',
    requireAuth(['guardian', 'admin']),
    asyncHandler(async (req, res) => {
      const snap = await repo.getSnapshot();
      const guardianId =
        req.session!.role === 'guardian'
          ? req.session!.actorId
          : String(req.body?.guardianId || '');
      const guardian = snap.guardians.find((g) => g.id === guardianId);
      if (!guardian) {
        res.status(404).json({ error: 'Guardian account not found.' });
        return;
      }

      const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
      const age = Number(req.body?.age);
      const courseId = typeof req.body?.courseId === 'string' ? req.body.courseId : snap.courses[0]?.id || '';
      const packageId = typeof req.body?.packageId === 'string' ? req.body.packageId : snap.packages[0]?.id || '';
      const teacherId = typeof req.body?.teacherId === 'string' ? req.body.teacherId : snap.teachers[0]?.id || '';
      const customEmail =
        typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const studentPassword =
        typeof req.body?.password === 'string' ? req.body.password.trim() : '';

      if (!fullName || !Number.isFinite(age) || age < 3 || age > 100) {
        res.status(400).json({ error: 'Valid child full name and age are required.' });
        return;
      }
      if (studentPassword && studentPassword.length < 8) {
        res.status(400).json({ error: 'Student login password must be at least 8 characters.' });
        return;
      }
      const pkg = snap.packages.find((p) => p.id === packageId) ?? snap.packages[0];
      const now = new Date().toISOString();
      const studentId = makeId('stu');
      const generatedEmail = `${fullName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}.${studentId.slice(-4)}@student.tazdeed.com`;
      const studentEmail = customEmail && customEmail.includes('@') ? customEmail : generatedEmail;

      const newStudent: Student = {
        id: studentId,
        fullName,
        email: studentEmail,
        whatsapp: guardian.whatsapp,
        age,
        timezone: guardian.timezone,
        preferredLanguage: guardian.preferredLanguage,
        courseId,
        teacherId,
        packageId: pkg?.id || '',
        monthlyFeeUsd: pkg?.monthlyFeeUsd ?? 0,
        status: 'trial',
        quranProgress: {
          currentSurah: 'Surah Al-Fatihah (1)',
          currentAyah: 1,
          juzCompleted: 0,
          hifzSabak: 'Initial placement',
          hifzSabki: 'Not started',
          hifzManzil: 'Not started',
          tajweedLevel: 20,
        },
        updatedAt: now,
      };

      const newLink = {
        id: makeId('lnk'),
        guardianId: guardian.id,
        studentId,
        relationship: 'parent' as const,
        linkedBy: req.session!.role === 'guardian' ? ('guardian_signup' as const) : ('admin' as const),
        createdAt: now,
      };

      await repo.upsertStudent(newStudent);
      await repo.insertLink(newLink);
      if (studentPassword) {
        await repo.setUserPassword({
          role: 'student',
          actorId: studentId,
          email: studentEmail,
          password: studentPassword,
        });
      }

      res.status(201).json({ student: newStudent, link: newLink });
    })
  );

  app.post(
    '/api/guardian/book-session',
    requireAuth(['guardian', 'admin']),
    asyncHandler(async (req, res) => {
      const snap = await repo.getSnapshot();
      const studentId = typeof req.body?.studentId === 'string' ? req.body.studentId : '';
      const scheduledStartUtc = typeof req.body?.scheduledStartUtc === 'string' ? req.body.scheduledStartUtc : '';
      const meetLink = sanitizeExternalUrl(req.body?.meetLink);
      const googleEventId = typeof req.body?.googleEventId === 'string' ? req.body.googleEventId : undefined;

      if (req.session!.role === 'guardian') {
        const ownsChild = snap.links.some(
          (l) => l.guardianId === req.session!.actorId && l.studentId === studentId
        );
        if (!ownsChild) {
          res.status(403).json({ error: 'You can only book sessions for your linked children.' });
          return;
        }
      }

      const student = snap.students.find((s) => s.id === studentId);
      if (!student || !scheduledStartUtc) {
        res.status(400).json({ error: 'Valid student and time slot are required.' });
        return;
      }

      const session = {
        id: makeId('ses'),
        studentId: student.id,
        teacherId: student.teacherId,
        courseId: student.courseId,
        scheduledStartUtc,
        durationMins: 45,
        status: 'scheduled' as const,
        googleEventId,
        meetLink: meetLink ?? '',
        updatedAt: new Date().toISOString(),
      };
      await repo.upsertSession(session);
      res.status(201).json({ session });
    })
  );

  // ── Student Homework Submission ─────────────────────────────────────────────
  app.post(
    '/api/student/homework/:id/submit',
    requireAuth(['student', 'guardian']),
    asyncHandler(async (req, res) => {
      const snap = await repo.getSnapshot();
      const hw = snap.homework.find((h) => h.id === req.params.id);
      if (!hw) {
        res.status(404).json({ error: 'Homework task not found.' });
        return;
      }

      if (req.session!.role === 'student' && hw.studentId !== req.session!.actorId) {
        res.status(403).json({ error: 'Cannot submit homework for another student.' });
        return;
      }
      if (req.session!.role === 'guardian') {
        const owns = snap.links.some(
          (l) => l.guardianId === req.session!.actorId && l.studentId === hw.studentId
        );
        if (!owns) {
          res.status(403).json({ error: 'Cannot submit homework for an unlinked student.' });
          return;
        }
      }

      const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 1000) : '';
      const recordingUrl = sanitizeExternalUrl(req.body?.recordingUrl);
      if (!note && !recordingUrl) {
        res.status(400).json({ error: 'Please include practice notes or a valid https recording link.' });
        return;
      }

      const updated = {
        ...hw,
        studentSubmissionNote: note,
        studentRecordingUrl: recordingUrl,
        status: 'submitted' as const,
        updatedAt: new Date().toISOString(),
      };
      await repo.upsertHomework(updated);
      res.json({ homework: updated });
    })
  );

  // ── Teacher Endpoints ───────────────────────────────────────────────────────
  app.post(
    '/api/teacher/sessions/log',
    requireAuth(['teacher', 'admin']),
    asyncHandler(async (req, res) => {
      const snap = await repo.getSnapshot();
      const studentId = typeof req.body?.studentId === 'string' ? req.body.studentId : '';
      const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : undefined;
      const surahAyahCovered = typeof req.body?.surahAyahCovered === 'string' ? req.body.surahAyahCovered.trim() : '';
      const sabakNote = typeof req.body?.sabakNote === 'string' ? req.body.sabakNote.trim() : '';
      const teacherSummary = typeof req.body?.teacherSummary === 'string' ? req.body.teacherSummary.trim() : '';
      const tajweedScore = Math.min(5, Math.max(1, Number(req.body?.tajweedScore) || 4));
      const fluencyScore = Math.min(5, Math.max(1, Number(req.body?.fluencyScore) || 4));
      const adabScore = Math.min(5, Math.max(1, Number(req.body?.adabScore) || 5));
      const nextHomeworkTitle = typeof req.body?.nextHomeworkTitle === 'string' ? req.body.nextHomeworkTitle.trim() : '';
      const nextHomeworkInstructions =
        typeof req.body?.nextHomeworkInstructions === 'string' ? req.body.nextHomeworkInstructions.trim() : '';
      const nextHomeworkDue = typeof req.body?.nextHomeworkDue === 'string' ? req.body.nextHomeworkDue : '';

      const student = snap.students.find((s) => s.id === studentId);
      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }
      if (req.session!.role === 'teacher' && student.teacherId !== req.session!.actorId) {
        res.status(403).json({ error: 'You can only log sessions for your assigned students.' });
        return;
      }

      const now = new Date().toISOString();
      const existingSession = sessionId ? snap.sessions.find((s) => s.id === sessionId) : undefined;
      const savedSession = existingSession
        ? {
            ...existingSession,
            status: 'completed' as const,
            surahAyahCovered,
            sabakNote,
            tajweedScore,
            fluencyScore,
            adabScore,
            teacherSummary,
            updatedAt: now,
          }
        : {
            id: makeId('ses'),
            studentId: student.id,
            teacherId: student.teacherId,
            courseId: student.courseId,
            scheduledStartUtc: now,
            durationMins: 45,
            status: 'completed' as const,
            meetLink: '',
            surahAyahCovered,
            sabakNote,
            tajweedScore,
            fluencyScore,
            adabScore,
            teacherSummary,
            updatedAt: now,
          };

      await repo.upsertSession(savedSession);

      const updatedStudent: Student = {
        ...student,
        quranProgress: {
          ...student.quranProgress,
          currentSurah: surahAyahCovered || student.quranProgress.currentSurah,
          hifzSabak: sabakNote || student.quranProgress.hifzSabak,
          tajweedLevel: Math.min(100, Math.round(tajweedScore * 19 + 5)),
        },
        updatedAt: now,
      };
      await repo.upsertStudent(updatedStudent);

      let createdHomework = undefined;
      if (nextHomeworkTitle) {
        createdHomework = {
          id: makeId('hw'),
          studentId: student.id,
          teacherId: student.teacherId,
          sessionId: savedSession.id,
          title: nextHomeworkTitle,
          instructions: nextHomeworkInstructions || 'Review today’s lesson aloud before our next 1-on-1 session.',
          dueDate: nextHomeworkDue || new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10),
          status: 'assigned' as const,
          updatedAt: now,
        };
        await repo.upsertHomework(createdHomework);
      }

      res.status(201).json({ session: savedSession, homework: createdHomework, student: updatedStudent });
    })
  );

  app.put(
    '/api/teacher/availability',
    requireAuth(['teacher', 'admin']),
    asyncHandler(async (req, res) => {
      const snap = await repo.getSnapshot();
      const teacherId =
        req.session!.role === 'teacher' ? req.session!.actorId : String(req.body?.teacherId || '');
      const teacher = snap.teachers.find((t) => t.id === teacherId);
      if (!teacher) {
        res.status(404).json({ error: 'Teacher not found.' });
        return;
      }
      const slots = Array.isArray(req.body?.weeklyAvailability) ? req.body.weeklyAvailability : null;
      if (!slots) {
        res.status(400).json({ error: 'weeklyAvailability array is required.' });
        return;
      }
      const cleaned = slots.filter(
        (s: { dayOfWeek: number; startHourUtc: number; endHourUtc: number }) =>
          Number.isInteger(s.dayOfWeek) &&
          s.dayOfWeek >= 0 &&
          s.dayOfWeek <= 6 &&
          Number.isInteger(s.startHourUtc) &&
          Number.isInteger(s.endHourUtc) &&
          s.startHourUtc >= 0 &&
          s.endHourUtc <= 24 &&
          s.endHourUtc > s.startHourUtc
      );
      const updated = {
        ...teacher,
        weeklyAvailability: cleaned,
        updatedAt: new Date().toISOString(),
      };
      await repo.upsertTeacher(updated);
      res.json({ teacher: updated });
    })
  );

  app.post(
    '/api/teacher/onboarding/:id/convert',
    requireAuth(['teacher', 'admin']),
    asyncHandler(async (req, res) => {
      const snap = await repo.getSnapshot();
      const request = snap.onboardingRequests.find((r) => r.id === req.params.id);
      if (!request) {
        res.status(404).json({ error: 'Onboarding request not found.' });
        return;
      }

      const teacherId =
        typeof req.body?.teacherId === 'string' && req.body.teacherId
          ? req.body.teacherId
          : req.session!.role === 'teacher'
            ? req.session!.actorId
            : snap.teachers[0]?.id || '';
      const packageId =
        typeof req.body?.packageId === 'string' && req.body.packageId
          ? req.body.packageId
          : request.packageId ?? snap.packages[0]?.id ?? '';
      const pkg = snap.packages.find((p) => p.id === packageId) ?? snap.packages[0];
      const isScholarship = request.flowType === 'free_scholarship';
      const now = new Date().toISOString();

      const studentId = makeId('stu');
      const newStudent: Student = {
        id: studentId,
        fullName: request.studentName,
        email: request.email,
        whatsapp: request.whatsapp,
        age: request.studentAge,
        timezone: request.timezone,
        preferredLanguage: request.preferredLanguage,
        courseId: request.courseId,
        teacherId,
        packageId: pkg?.id || '',
        monthlyFeeUsd: isScholarship ? 0 : pkg?.monthlyFeeUsd ?? 0,
        status: isScholarship ? 'scholarship' : 'active',
        quranProgress: {
          currentSurah: 'Surah Al-Fatihah (1)',
          currentAyah: 1,
          juzCompleted: 0,
          hifzSabak: 'Onboarding complete',
          hifzSabki: 'Starting baseline',
          hifzManzil: 'Starting baseline',
          tajweedLevel: 35,
        },
        updatedAt: now,
      };
      await repo.upsertStudent(newStudent);

      let linkedGuardianId: string | undefined;
      if (request.applicantRole === 'guardian') {
        let guardian = snap.guardians.find((g) => g.email.toLowerCase() === request.email.toLowerCase());
        if (!guardian) {
          guardian = {
            id: makeId('grd'),
            fullName: request.guardianName || `${request.studentName} Guardian`,
            email: request.email,
            whatsapp: request.whatsapp,
            timezone: request.timezone,
            preferredLanguage: request.preferredLanguage,
            billingEmail: request.email,
            updatedAt: now,
          };
          await repo.upsertGuardian(guardian);
        }
        linkedGuardianId = guardian.id;
        await repo.insertLink({
          id: makeId('lnk'),
          guardianId: guardian.id,
          studentId,
          relationship: 'parent',
          linkedBy: 'admin',
          createdAt: now,
        });
      }

      const payment = {
        id: makeId('pay'),
        studentId,
        guardianId: linkedGuardianId,
        packageId: pkg?.id || '',
        monthKey: now.slice(0, 7),
        amountUsd: isScholarship ? 0 : pkg?.monthlyFeeUsd ?? 0,
        status: isScholarship ? ('scholarship' as const) : ('due' as const),
        stripePaymentLink: sanitizeExternalUrl(pkg?.flowConfig.stripePaymentLink),
        updatedAt: now,
      };
      await repo.upsertPayment(payment);

      const updatedRequest = { ...request, status: 'enrolled' as const, updatedAt: now };
      await repo.upsertOnboardingRequest(updatedRequest);

      res.status(201).json({ student: newStudent, payment, request: updatedRequest });
    })
  );

  // ── Admin Endpoints (Full CRUD for Courses, Packages, Teachers & Site Settings) ──
  app.post(
    '/api/admin/courses',
    requireAuth(['admin']),
    asyncHandler(async (req, res) => {
      const snap = await repo.getSnapshot();
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const subtitle = typeof req.body?.subtitle === 'string' ? req.body.subtitle.trim() : '';
      const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const ageGroup = typeof req.body?.ageGroup === 'string' ? req.body.ageGroup.trim() : 'All Ages';
      const onboardingFlow = VALID_FLOWS.includes(req.body?.onboardingFlow)
        ? (req.body.onboardingFlow as OnboardingFlowType)
        : 'trial_then_subscribe';
      const focusAreas = Array.isArray(req.body?.focusAreas)
        ? (req.body.focusAreas as unknown[]).map((x) => String(x).trim()).filter(Boolean)
        : [];
      const imageUrl = sanitizeExternalUrl(req.body?.imageUrl);
      const stripePaymentLink = sanitizeExternalUrl(req.body?.stripePaymentLink);

      if (!title) {
        res.status(400).json({ error: 'Course title is required.' });
        return;
      }

      const id = makeId('crs');
      const slugBase = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'track';
      const course: Course = {
        id,
        slug: `${slugBase}-${id.slice(-4)}`,
        order: snap.courses.length + 1,
        imageUrl,
        focusAreas,
        onboardingFlow,
        flowConfig: stripePaymentLink ? { stripePaymentLink } : {},
        isPublished: req.body?.isPublished !== false,
        translations: {
          en: {
            title,
            subtitle,
            description,
            ageGroup,
            ctaLabel: typeof req.body?.ctaLabel === 'string' ? req.body.ctaLabel.trim() || undefined : undefined,
          },
        },
        updatedAt: new Date().toISOString(),
      };
      await repo.upsertCourse(course);
      res.status(201).json({ course });
    })
  );

  app.put(
    '/api/admin/courses/:id',
    requireAuth(['admin']),
    asyncHandler(async (req, res) => {
      const snap = await repo.getSnapshot();
      const course = snap.courses.find((c) => c.id === req.params.id);
      if (!course) {
        res.status(404).json({ error: 'Course not found.' });
        return;
      }
      const payload = req.body as Partial<Course>;
      const updated: Course = {
        ...course,
        imageUrl:
          payload.imageUrl !== undefined
            ? sanitizeExternalUrl(payload.imageUrl)
            : course.imageUrl,
        focusAreas: Array.isArray(payload.focusAreas)
          ? payload.focusAreas.map((x) => String(x).trim()).filter(Boolean)
          : course.focusAreas,
        onboardingFlow:
          payload.onboardingFlow && VALID_FLOWS.includes(payload.onboardingFlow)
            ? payload.onboardingFlow
            : course.onboardingFlow,
        isPublished: typeof payload.isPublished === 'boolean' ? payload.isPublished : course.isPublished,
        flowConfig:
          payload.flowConfig && typeof payload.flowConfig === 'object'
            ? {
                ...course.flowConfig,
                ...payload.flowConfig,
                stripePaymentLink:
                  payload.flowConfig.stripePaymentLink !== undefined
                    ? sanitizeExternalUrl(payload.flowConfig.stripePaymentLink)
                    : course.flowConfig.stripePaymentLink,
              }
            : course.flowConfig,
        translations: payload.translations?.en ? payload.translations : course.translations,
        updatedAt: new Date().toISOString(),
      };
      await repo.upsertCourse(updated);
      res.json({ course: updated });
    })
  );

  app.delete(
    '/api/admin/courses/:id',
    requireAuth(['admin']),
    asyncHandler(async (req, res) => {
      const ok = await repo.deleteCourse(String(req.params.id));
      if (!ok) {
        res.status(404).json({ error: 'Course not found.' });
        return;
      }
      res.json({ deleted: true });
    })
  );

  app.post(
    '/api/admin/packages',
    requireAuth(['admin']),
    asyncHandler(async (req, res) => {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const audience = typeof req.body?.audience === 'string' ? req.body.audience.trim() : '';
      const summary = typeof req.body?.summary === 'string' ? req.body.summary.trim() : '';
      const monthlyFeeUsd = Number(req.body?.monthlyFeeUsd);
      const sessionsPerWeek = Number(req.body?.sessionsPerWeek) || 2;
      const minutesPerSession = Number(req.body?.minutesPerSession) || 30;
      const onboardingFlow = VALID_FLOWS.includes(req.body?.onboardingFlow)
        ? (req.body.onboardingFlow as OnboardingFlowType)
        : 'trial_then_subscribe';
      const stripePaymentLink = sanitizeExternalUrl(req.body?.stripePaymentLink);

      if (!name || !Number.isFinite(monthlyFeeUsd) || monthlyFeeUsd < 0 || monthlyFeeUsd > 5000) {
        res.status(400).json({ error: 'Valid package name and monthly fee (0–5000) are required.' });
        return;
      }

      const id = makeId('pkg');
      const slugBase = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'plan';
      const pkg: TuitionPackage = {
        id,
        slug: `${slugBase}-${id.slice(-4)}`,
        monthlyFeeUsd,
        sessionsPerWeek: Math.min(7, Math.max(1, sessionsPerWeek)),
        minutesPerSession: Math.min(180, Math.max(15, minutesPerSession)),
        featured: Boolean(req.body?.featured),
        onboardingFlow,
        flowConfig: stripePaymentLink ? { stripePaymentLink } : {},
        isPublished: req.body?.isPublished !== false,
        translations: {
          en: { name, audience, summary },
        },
        updatedAt: new Date().toISOString(),
      };
      await repo.upsertPackage(pkg);
      res.status(201).json({ pkg });
    })
  );

  app.put(
    '/api/admin/packages/:id',
    requireAuth(['admin']),
    asyncHandler(async (req, res) => {
      const snap = await repo.getSnapshot();
      const pkg = snap.packages.find((p) => p.id === req.params.id);
      if (!pkg) {
        res.status(404).json({ error: 'Package not found.' });
        return;
      }
      const payload = req.body as Partial<TuitionPackage>;
      const updated: TuitionPackage = {
        ...pkg,
        monthlyFeeUsd:
          typeof payload.monthlyFeeUsd === 'number' &&
          payload.monthlyFeeUsd >= 0 &&
          payload.monthlyFeeUsd <= 5000
            ? payload.monthlyFeeUsd
            : pkg.monthlyFeeUsd,
        sessionsPerWeek:
          typeof payload.sessionsPerWeek === 'number' &&
          payload.sessionsPerWeek >= 1 &&
          payload.sessionsPerWeek <= 7
            ? payload.sessionsPerWeek
            : pkg.sessionsPerWeek,
        minutesPerSession:
          typeof payload.minutesPerSession === 'number' &&
          payload.minutesPerSession >= 15 &&
          payload.minutesPerSession <= 180
            ? payload.minutesPerSession
            : pkg.minutesPerSession,
        featured: typeof payload.featured === 'boolean' ? payload.featured : pkg.featured,
        onboardingFlow:
          payload.onboardingFlow && VALID_FLOWS.includes(payload.onboardingFlow)
            ? payload.onboardingFlow
            : pkg.onboardingFlow,
        isPublished: typeof payload.isPublished === 'boolean' ? payload.isPublished : pkg.isPublished,
        flowConfig:
          payload.flowConfig && typeof payload.flowConfig === 'object'
            ? {
                ...pkg.flowConfig,
                ...payload.flowConfig,
                stripePaymentLink: sanitizeExternalUrl(payload.flowConfig.stripePaymentLink),
              }
            : pkg.flowConfig,
        translations: payload.translations?.en ? payload.translations : pkg.translations,
        updatedAt: new Date().toISOString(),
      };
      await repo.upsertPackage(updated);
      res.json({ pkg: updated });
    })
  );

  app.delete(
    '/api/admin/packages/:id',
    requireAuth(['admin']),
    asyncHandler(async (req, res) => {
      const ok = await repo.deletePackage(String(req.params.id));
      if (!ok) {
        res.status(404).json({ error: 'Package not found.' });
        return;
      }
      res.json({ deleted: true });
    })
  );

  app.post(
    '/api/admin/teachers',
    requireAuth(['admin']),
    asyncHandler(async (req, res) => {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const roleTitle = typeof req.body?.roleTitle === 'string' ? req.body.roleTitle.trim() : '';
      const bio = typeof req.body?.bio === 'string' ? req.body.bio.trim() : '';
      const isHafiz = Boolean(req.body?.isHafiz);
      const avatarUrl = sanitizeExternalUrl(req.body?.avatarUrl);
      const timezone = typeof req.body?.timezone === 'string' && req.body.timezone.trim() ? req.body.timezone.trim() : 'UTC';
      const initialPassword =
        typeof req.body?.initialPassword === 'string' ? req.body.initialPassword.trim() : '';
      const languages = Array.isArray(req.body?.languages)
        ? (req.body.languages as unknown[]).map((x) => String(x).trim()).filter(Boolean)
        : ['English'];
      const specialties = Array.isArray(req.body?.specialties)
        ? (req.body.specialties as unknown[]).map((x) => String(x).trim()).filter(Boolean)
        : [];

      if (!name || !email || !email.includes('@')) {
        res.status(400).json({ error: 'Teacher name and valid email are required.' });
        return;
      }
      if (initialPassword && initialPassword.length < 8) {
        res.status(400).json({ error: 'Teacher initial password must be at least 8 characters.' });
        return;
      }
      const teacher: Teacher = {
        id: makeId('tch'),
        name,
        email,
        avatarUrl,
        isHafiz,
        languages: languages.length ? languages : ['English'],
        timezone,
        specialties,
        weeklyAvailability: [
          { dayOfWeek: 1, startHourUtc: 13, endHourUtc: 17 },
          { dayOfWeek: 3, startHourUtc: 13, endHourUtc: 17 },
          { dayOfWeek: 5, startHourUtc: 13, endHourUtc: 17 },
        ],
        translations: {
          en: { roleTitle: roleTitle || 'Instructor', bio },
        },
        updatedAt: new Date().toISOString(),
      };
      await repo.upsertTeacher(teacher);
      if (initialPassword) {
        await repo.setUserPassword({
          role: 'teacher',
          actorId: teacher.id,
          email: teacher.email,
          password: initialPassword,
          mustChangePassword: true,
        });
      }
      res.status(201).json({ teacher });
    })
  );

  app.put(
    '/api/admin/teachers/:id',
    requireAuth(['admin']),
    asyncHandler(async (req, res) => {
      const snap = await repo.getSnapshot();
      const existing = snap.teachers.find((t) => t.id === req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Teacher not found.' });
        return;
      }
      const payload = req.body as Partial<Teacher> & { roleTitle?: string; bio?: string };
      const updated: Teacher = {
        ...existing,
        name: typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : existing.name,
        email: typeof payload.email === 'string' && payload.email.includes('@') ? payload.email.trim().toLowerCase() : existing.email,
        avatarUrl: payload.avatarUrl !== undefined ? sanitizeExternalUrl(payload.avatarUrl) : existing.avatarUrl,
        isHafiz: typeof payload.isHafiz === 'boolean' ? payload.isHafiz : existing.isHafiz,
        timezone: typeof payload.timezone === 'string' && payload.timezone.trim() ? payload.timezone.trim() : existing.timezone,
        languages: Array.isArray(payload.languages) ? payload.languages : existing.languages,
        specialties: Array.isArray(payload.specialties) ? payload.specialties : existing.specialties,
        translations: {
          ...existing.translations,
          en: {
            roleTitle: typeof payload.roleTitle === 'string' ? payload.roleTitle.trim() : existing.translations.en.roleTitle,
            bio: typeof payload.bio === 'string' ? payload.bio.trim() : existing.translations.en.bio,
          },
        },
        updatedAt: new Date().toISOString(),
      };
      await repo.upsertTeacher(updated);
      if (updated.email !== existing.email) {
        await repo.syncUserCredentialEmail('teacher', updated.id, updated.email);
      }
      res.json({ teacher: updated });
    })
  );

  app.delete(
    '/api/admin/teachers/:id',
    requireAuth(['admin']),
    asyncHandler(async (req, res) => {
      const teacherId = String(req.params.id);
      const ok = await repo.deleteTeacher(teacherId);
      if (!ok) {
        res.status(404).json({ error: 'Teacher not found.' });
        return;
      }
      await repo.deleteUserCredential('teacher', teacherId);
      res.json({ deleted: true });
    })
  );

  app.put(
    '/api/admin/site-settings',
    requireAuth(['admin']),
    asyncHandler(async (req, res) => {
      const body = (req.body || {}) as Partial<SiteSettings>;
      const pillars = Array.isArray(body.heroPillars)
        ? body.heroPillars
            .filter((p) => p && typeof p.value === 'string' && typeof p.label === 'string')
            .map((p) => ({ value: p.value.trim().slice(0, 60), label: p.label.trim().slice(0, 120) }))
            .filter((p) => p.value || p.label)
            .slice(0, 6)
        : [];
      const roadmapSteps = Array.isArray(body.roadmapSteps)
        ? body.roadmapSteps
            .filter((s) => s && typeof s.title === 'string')
            .map((s, idx) => ({
              id: typeof s.id === 'string' && s.id.trim() ? s.id.trim() : makeId('rm'),
              numberLabel:
                typeof s.numberLabel === 'string' && s.numberLabel.trim()
                  ? s.numberLabel.trim().slice(0, 12)
                  : `0${idx + 1}.`,
              title: s.title.trim().slice(0, 120),
              description: typeof s.description === 'string' ? s.description.trim().slice(0, 500) : '',
            }))
            .filter((s) => s.title)
            .slice(0, 8)
        : [];

      const saved = await repo.saveSiteSettings({
        brandName: typeof body.brandName === 'string' ? body.brandName.trim().slice(0, 80) : 'Tazdeed',
        heroKicker: typeof body.heroKicker === 'string' ? body.heroKicker.trim().slice(0, 160) : '',
        heroTitle: typeof body.heroTitle === 'string' ? body.heroTitle.trim().slice(0, 220) : '',
        heroSubtitle: typeof body.heroSubtitle === 'string' ? body.heroSubtitle.trim().slice(0, 600) : '',
        heroPillars: pillars,
        visionTitle: typeof body.visionTitle === 'string' ? body.visionTitle.trim().slice(0, 200) : '',
        visionSubtitle: typeof body.visionSubtitle === 'string' ? body.visionSubtitle.trim().slice(0, 500) : '',
        roadmapSteps,
        footerTagline: typeof body.footerTagline === 'string' ? body.footerTagline.trim().slice(0, 240) : '',
        contactEmail: typeof body.contactEmail === 'string' ? body.contactEmail.trim().slice(0, 140) : '',
        contactWhatsapp: typeof body.contactWhatsapp === 'string' ? body.contactWhatsapp.trim().slice(0, 40) : '',
        updatedAt: new Date().toISOString(),
      });
      res.json({ siteSettings: saved });
    })
  );

  app.post(
    '/api/admin/links',
    requireAuth(['admin']),
    asyncHandler(async (req, res) => {
      const snap = await repo.getSnapshot();
      const guardianId = typeof req.body?.guardianId === 'string' ? req.body.guardianId : '';
      const studentId = typeof req.body?.studentId === 'string' ? req.body.studentId : '';
      if (!snap.guardians.some((g) => g.id === guardianId) || !snap.students.some((s) => s.id === studentId)) {
        res.status(404).json({ error: 'Guardian or Student not found.' });
        return;
      }
      if (snap.links.some((l) => l.guardianId === guardianId && l.studentId === studentId)) {
        res.status(409).json({ error: 'This student is already linked to this guardian.' });
        return;
      }
      const link = {
        id: makeId('lnk'),
        guardianId,
        studentId,
        relationship: 'parent' as const,
        linkedBy: 'admin' as const,
        createdAt: new Date().toISOString(),
      };
      await repo.insertLink(link);
      res.status(201).json({ link });
    })
  );

  app.delete(
    '/api/admin/links/:id',
    requireAuth(['admin']),
    asyncHandler(async (req, res) => {
      const deleted = await repo.deleteLink(String(req.params.id));
      if (!deleted) {
        res.status(404).json({ error: 'Link not found.' });
        return;
      }
      res.json({ deleted: true });
    })
  );

  app.post(
    '/api/payments/:id/mark-paid',
    requireAuth(['admin', 'guardian']),
    asyncHandler(async (req, res) => {
      const snap = await repo.getSnapshot();
      const payment = snap.payments.find((p) => p.id === req.params.id);
      if (!payment) {
        res.status(404).json({ error: 'Payment record not found.' });
        return;
      }
      if (req.session!.role === 'guardian') {
        const owns =
          payment.guardianId === req.session!.actorId ||
          snap.links.some(
            (l) => l.guardianId === req.session!.actorId && l.studentId === payment.studentId
          );
        if (!owns) {
          res.status(403).json({ error: 'Cannot update payment for an unlinked student.' });
          return;
        }
      }
      const now = new Date().toISOString();
      const updated = { ...payment, status: 'paid' as const, paidAt: now, updatedAt: now };
      await repo.upsertPayment(updated);
      res.json({ payment: updated });
    })
  );

  // ── Two-Way Dual-Database Sync Endpoints (Supabase <-> Google Sheets) ───────
  app.get(
    '/api/admin/sync/snapshot',
    requireAuth(['admin']),
    asyncHandler(async (_req, res) => {
      const snap = await repo.getSnapshot();
      res.json(snap);
    })
  );

  app.post(
    '/api/admin/sync/merge-from-sheets',
    requireAuth(['admin']),
    asyncHandler(async (req, res) => {
      const snap = await repo.getSnapshot();
      const incoming = req.body as Partial<{
        courses: Array<{ id: string; onboardingFlow?: OnboardingFlowType; isPublished?: boolean; titleEn?: string }>;
        packages: Array<{ id: string; monthlyFeeUsd?: number; onboardingFlow?: OnboardingFlowType; stripePaymentLink?: string }>;
        students: Array<{ id: string; fullName?: string; status?: Student['status']; monthlyFeeUsd?: number }>;
      }>;

      let mergedCount = 0;

      if (Array.isArray(incoming.courses)) {
        for (const row of incoming.courses) {
          const existing = snap.courses.find((c) => c.id === row.id);
          if (existing) {
            const updated: Course = {
              ...existing,
              onboardingFlow:
                row.onboardingFlow && VALID_FLOWS.includes(row.onboardingFlow)
                  ? row.onboardingFlow
                  : existing.onboardingFlow,
              isPublished: typeof row.isPublished === 'boolean' ? row.isPublished : existing.isPublished,
              translations: row.titleEn?.trim()
                ? { ...existing.translations, en: { ...existing.translations.en, title: row.titleEn.trim() } }
                : existing.translations,
              updatedAt: new Date().toISOString(),
            };
            await repo.upsertCourse(updated);
            mergedCount++;
          }
        }
      }

      if (Array.isArray(incoming.packages)) {
        for (const row of incoming.packages) {
          const existing = snap.packages.find((p) => p.id === row.id);
          if (existing) {
            const safeStripe = row.stripePaymentLink ? sanitizeExternalUrl(row.stripePaymentLink) : undefined;
            const updated: TuitionPackage = {
              ...existing,
              monthlyFeeUsd:
                typeof row.monthlyFeeUsd === 'number' && Number.isFinite(row.monthlyFeeUsd) && row.monthlyFeeUsd >= 0
                  ? row.monthlyFeeUsd
                  : existing.monthlyFeeUsd,
              onboardingFlow:
                row.onboardingFlow && VALID_FLOWS.includes(row.onboardingFlow)
                  ? row.onboardingFlow
                  : existing.onboardingFlow,
              flowConfig: safeStripe
                ? { ...existing.flowConfig, stripePaymentLink: safeStripe }
                : existing.flowConfig,
              updatedAt: new Date().toISOString(),
            };
            await repo.upsertPackage(updated);
            mergedCount++;
          }
        }
      }

      if (Array.isArray(incoming.students)) {
        for (const row of incoming.students) {
          const existing = snap.students.find((s) => s.id === row.id);
          if (existing) {
            const updated: Student = {
              ...existing,
              fullName: row.fullName?.trim() || existing.fullName,
              status:
                row.status && ['trial', 'active', 'scholarship', 'paused'].includes(row.status)
                  ? row.status
                  : existing.status,
              monthlyFeeUsd:
                typeof row.monthlyFeeUsd === 'number' && Number.isFinite(row.monthlyFeeUsd) && row.monthlyFeeUsd >= 0
                  ? row.monthlyFeeUsd
                  : existing.monthlyFeeUsd,
              updatedAt: new Date().toISOString(),
            };
            await repo.upsertStudent(updated);
            mergedCount++;
          }
        }
      }

      const log = {
        id: makeId('sync'),
        direction: 'pull_from_sheets' as const,
        summary: `Pulled & merged ${mergedCount} record(s) from Google Sheets into ${
          repo.isSupabaseLive() ? 'Supabase' : 'local store'
        }`,
        recordsAffected: mergedCount,
        status: 'success' as const,
        spreadsheetId: typeof req.body?.spreadsheetId === 'string' ? req.body.spreadsheetId : undefined,
        timestamp: new Date().toISOString(),
      };
      await repo.insertSyncLog(log);

      res.json({ mergedCount, log });
    })
  );

  app.post(
    '/api/admin/sync/log',
    requireAuth(['admin']),
    asyncHandler(async (req, res) => {
      const direction = req.body?.direction;
      if (!['push_to_sheets', 'pull_from_sheets', 'drive_backup', 'calendar_event'].includes(direction)) {
        res.status(400).json({ error: 'Invalid sync direction.' });
        return;
      }
      const log = {
        id: makeId('sync'),
        direction,
        summary: typeof req.body?.summary === 'string' ? req.body.summary.slice(0, 300) : 'Sync completed',
        recordsAffected: Number(req.body?.recordsAffected) || 0,
        status: req.body?.status === 'error' ? ('error' as const) : ('success' as const),
        spreadsheetId: typeof req.body?.spreadsheetId === 'string' ? req.body.spreadsheetId : undefined,
        timestamp: new Date().toISOString(),
      };
      await repo.insertSyncLog(log);
      res.status(201).json({ log });
    })
  );

  app.get(
    '/api/admin/backend-health',
    requireAuth(['admin']),
    asyncHandler(async (_req, res) => {
      const health = await repo.checkGoogleBackendHealth();
      res.json({
        googleBackend: health,
        hasSupabaseCache: repo.isSupabaseLive(),
      });
    })
  );

  app.post(
    '/api/admin/publish-public-cache',
    requireAuth(['admin']),
    asyncHandler(async (_req, res) => {
      if (!repo.isSupabaseLive()) {
        res.status(400).json({
          error:
            'Supabase Public Cache is not configured yet. Add SUPABASE_URL and SUPABASE_SECRET_KEY in Vercel Environment Variables first.',
        });
        return;
      }
      const published = await repo.syncPublicCatalogToSupabase();
      res.json({ published });
    })
  );

  app.post(
    '/api/files/upload',
    requireAuth(['admin', 'teacher', 'student', 'guardian']),
    asyncHandler(async (req, res) => {
      const folderKey = String(req.body?.folderKey || '').trim() as AcademyUploadFolder;
      const validFolders: AcademyUploadFolder[] = [
        'courses',
        'teachers',
        'branding',
        'homework',
        'reports',
        'materials',
      ];
      if (!validFolders.includes(folderKey)) {
        res.status(400).json({ error: 'Invalid target folder selected.' });
        return;
      }

      const role = req.session!.role;
      const isPublicFolder =
        folderKey === 'courses' || folderKey === 'teachers' || folderKey === 'branding';
      if (isPublicFolder && role !== 'admin') {
        res.status(403).json({ error: 'Only admins can upload public media assets.' });
        return;
      }
      if ((folderKey === 'reports' || folderKey === 'materials') && role !== 'admin' && role !== 'teacher') {
        res.status(403).json({ error: 'Only teachers and admins can upload reports or class materials.' });
        return;
      }

      const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : '';
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().toLowerCase() : '';
      const rawBase64 = typeof req.body?.base64Data === 'string' ? req.body.base64Data.trim() : '';

      const publicAllowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
      const privateAllowedMimes = new Set([
        'image/jpeg',
        'image/png',
        'image/webp',
        'application/pdf',
        'text/plain',
        'audio/mpeg',
        'audio/mp4',
        'audio/wav',
        'audio/webm',
        'audio/ogg',
      ]);

      const allowedSet = isPublicFolder ? publicAllowedMimes : privateAllowedMimes;
      if (!fileName || !allowedSet.has(mimeType)) {
        res.status(400).json({
          error: isPublicFolder
            ? 'Public media must be a JPEG, PNG, WebP, or GIF image.'
            : 'Unsupported file type. Allowed: PDF, image, text, or audio recording.',
        });
        return;
      }

      // Strip optional data URI prefix if caller passed one
      const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/, '');
      if (!cleanBase64 || !/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
        res.status(400).json({ error: 'Invalid base64 file content.' });
        return;
      }
      const byteLength = Buffer.byteLength(cleanBase64, 'base64');
      if (byteLength === 0 || byteLength > 8 * 1024 * 1024) {
        res.status(400).json({ error: 'File size must be between 1 byte and 8 MB.' });
        return;
      }

      try {
        const result = await repo.uploadAcademyFile({
          folderKey,
          fileName,
          mimeType,
          base64Data: cleanBase64,
        });
        res.status(201).json(result);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'File upload failed.',
        });
      }
    })
  );

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Tazdeed API error]', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
