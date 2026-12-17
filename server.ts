import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  claimAdminPasscode,
  computeAvailableSlots,
  db,
  getBootstrapPayload,
  getPortalStateForSession,
  mirrorToSupabaseIfConfigured,
  sanitizeExternalUrl,
  signSessionToken,
  verifyAdminPasscode,
  verifySessionToken,
} from './server/store.ts';
import type {
  AuthSession,
  Course,
  OnboardingFlowType,
  TuitionPackage,
  UserRole,
} from './src/types/tazdeed.ts';

interface AuthedRequest extends Request {
  session?: Omit<AuthSession, 'token'>;
}

const VALID_FLOWS: OnboardingFlowType[] = [
  'trial_then_subscribe',
  'direct_checkout',
  'inquiry_consultation',
  'assessment_then_trial',
  'free_scholarship',
];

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

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // ── Public Academy Endpoints ────────────────────────────────────────────────
  app.get('/api/bootstrap', (_req, res) => {
    res.json(getBootstrapPayload());
  });

  app.get('/api/slots', (req, res) => {
    const teacherId = typeof req.query.teacherId === 'string' ? req.query.teacherId : undefined;
    const daysRaw = typeof req.query.days === 'string' ? Number(req.query.days) : 7;
    const days = Number.isFinite(daysRaw) ? Math.min(Math.max(daysRaw, 1), 14) : 7;
    res.json({ slots: computeAvailableSlots(teacherId, days) });
  });

  // Public preview directory for portal login selector (non-sensitive display labels only)
  app.get('/api/auth/personas', (_req, res) => {
    res.json({
      teachers: db.teachers.map((t) => ({ id: t.id, name: t.name, email: t.email })),
      students: db.students.map((s) => ({ id: s.id, name: s.fullName, email: s.email })),
      guardians: db.guardians.map((g) => ({ id: g.id, name: g.fullName, email: g.email })),
    });
  });

  app.post('/api/auth/admin-claim', (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    if (passcode.trim().length < 6) {
      res.status(400).json({ error: 'Admin passcode must be at least 6 characters.' });
      return;
    }
    const ok = claimAdminPasscode(passcode);
    if (!ok) {
      res.status(409).json({ error: 'Admin passcode is already configured.' });
      return;
    }
    const session = signSessionToken({
      role: 'admin',
      actorId: 'admin_founder',
      displayName: 'Academy Admin',
      email: 'contact.knltc@gmail.com',
    });
    res.status(201).json({ session });
  });

  app.post('/api/auth/login', async (req, res) => {
    const role = req.body?.role as UserRole;
    if (!['admin', 'teacher', 'student', 'guardian'].includes(role)) {
      res.status(400).json({ error: 'Invalid role selected.' });
      return;
    }

    if (role === 'admin') {
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
      const googleAccessToken =
        typeof req.body?.googleAccessToken === 'string' ? req.body.googleAccessToken.trim() : '';
      const validPass = verifyAdminPasscode(passcode);

      let validFounderGoogle = false;
      if (!validPass && googleAccessToken) {
        try {
          const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${googleAccessToken}` },
          });
          if (userInfoRes.ok) {
            const info = (await userInfoRes.json()) as { email?: string; email_verified?: boolean };
            if (info.email_verified && info.email?.toLowerCase() === 'contact.knltc@gmail.com') {
              validFounderGoogle = true;
            }
          }
        } catch {
          validFounderGoogle = false;
        }
      }

      if (!validPass && !validFounderGoogle) {
        res.status(401).json({ error: 'Invalid admin credentials.' });
        return;
      }
      const session = signSessionToken({
        role: 'admin',
        actorId: 'admin_founder',
        displayName: 'Academy Admin',
        email: 'contact.knltc@gmail.com',
      });
      res.json({ session });
      return;
    }

    const actorId = typeof req.body?.actorId === 'string' ? req.body.actorId : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    if (role === 'teacher') {
      const teacher = db.teachers.find((t) => t.id === actorId || t.email.toLowerCase() === email);
      if (!teacher) {
        res.status(404).json({ error: 'Teacher account not found.' });
        return;
      }
      res.json({
        session: signSessionToken({
          role: 'teacher',
          actorId: teacher.id,
          displayName: teacher.name,
          email: teacher.email,
        }),
      });
      return;
    }

    if (role === 'guardian') {
      const guardian = db.guardians.find((g) => g.id === actorId || g.email.toLowerCase() === email);
      if (!guardian) {
        res.status(404).json({ error: 'Guardian account not found.' });
        return;
      }
      res.json({
        session: signSessionToken({
          role: 'guardian',
          actorId: guardian.id,
          displayName: guardian.fullName,
          email: guardian.email,
        }),
      });
      return;
    }

    const student = db.students.find((s) => s.id === actorId || s.email.toLowerCase() === email);
    if (!student) {
      res.status(404).json({ error: 'Student account not found.' });
      return;
    }
    res.json({
      session: signSessionToken({
        role: 'student',
        actorId: student.id,
        displayName: student.fullName,
        email: student.email,
      }),
    });
  });

  app.post('/api/auth/register-guardian', (req, res) => {
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const whatsapp = typeof req.body?.whatsapp === 'string' ? req.body.whatsapp.trim() : '';
    const timezone = typeof req.body?.timezone === 'string' ? req.body.timezone.trim() : 'UTC';
    if (!fullName || !email || !email.includes('@')) {
      res.status(400).json({ error: 'Valid full name and email are required.' });
      return;
    }
    let guardian = db.guardians.find((g) => g.email.toLowerCase() === email);
    if (!guardian) {
      guardian = {
        id: makeId('grd'),
        fullName,
        email,
        whatsapp: whatsapp || 'Not provided',
        timezone,
        preferredLanguage: 'en',
        billingEmail: email,
        updatedAt: new Date().toISOString(),
      };
      db.guardians.push(guardian);
      void mirrorToSupabaseIfConfigured('guardians', {
        id: guardian.id,
        full_name: guardian.fullName,
        email: guardian.email,
        whatsapp: guardian.whatsapp,
        timezone: guardian.timezone,
        preferred_language: guardian.preferredLanguage,
        billing_email: guardian.billingEmail,
        updated_at: guardian.updatedAt,
      });
    }
    const session = signSessionToken({
      role: 'guardian',
      actorId: guardian.id,
      displayName: guardian.fullName,
      email: guardian.email,
    });
    res.status(201).json({ session, guardian });
  });

  // ── Adaptive Public Onboarding Submission (5 Admin-Configured Flows) ────────
  app.post('/api/onboarding', (req, res) => {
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

    const pkg = packageId ? db.packages.find((p) => p.id === packageId) : undefined;
    const course = db.courses.find((c) => c.id === courseId) ?? db.courses[0];

    const now = new Date().toISOString();
    const record = {
      id: makeId('req'),
      flowType,
      courseId: course.id,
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
      status: (requestedSlotUtc ? 'trial_booked' : 'new') as OnboardingRequest['status'],
      googleEventId,
      meetLink: meetLink ?? (requestedSlotUtc ? `https://meet.google.com/tzd-${crypto.randomBytes(3).toString('hex')}` : undefined),
      createdAt: now,
      updatedAt: now,
    };

    db.onboardingRequests.unshift(record);
    void mirrorToSupabaseIfConfigured('onboarding_requests', {
      id: record.id,
      flow_type: record.flowType,
      course_id: record.courseId,
      package_id: record.packageId,
      applicant_role: record.applicantRole,
      student_name: record.studentName,
      student_age: record.studentAge,
      guardian_name: record.guardianName,
      email: record.email,
      whatsapp: record.whatsapp,
      timezone: record.timezone,
      preferred_language: record.preferredLanguage,
      requested_slot_utc: record.requestedSlotUtc,
      assessment_answers: record.assessmentAnswers,
      notes: record.notes,
      status: record.status,
      google_event_id: record.googleEventId,
      meet_link: record.meetLink,
      created_at: record.createdAt,
      updated_at: record.updatedAt,
    });

    const stripeUrl = sanitizeExternalUrl(pkg?.flowConfig.stripePaymentLink ?? course.flowConfig.stripePaymentLink);

    res.status(201).json({
      request: record,
      stripePaymentLink: flowType === 'direct_checkout' ? stripeUrl : undefined,
    });
  });

  // ── Protected Portal State ──────────────────────────────────────────────────
  app.get('/api/portal/state', requireAuth(), (req: AuthedRequest, res) => {
    res.json(getPortalStateForSession(req.session!));
  });

  // ── Guardian Endpoints (Multi-Child Management & Booking) ───────────────────
  app.post('/api/guardian/children', requireAuth(['guardian', 'admin']), (req: AuthedRequest, res) => {
    const guardianId =
      req.session!.role === 'guardian'
        ? req.session!.actorId
        : String(req.body?.guardianId || '');
    const guardian = db.guardians.find((g) => g.id === guardianId);
    if (!guardian) {
      res.status(404).json({ error: 'Guardian account not found.' });
      return;
    }

    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const age = Number(req.body?.age);
    const courseId = typeof req.body?.courseId === 'string' ? req.body.courseId : db.courses[0].id;
    const packageId = typeof req.body?.packageId === 'string' ? req.body.packageId : db.packages[0].id;
    const teacherId = typeof req.body?.teacherId === 'string' ? req.body.teacherId : db.teachers[0].id;

    if (!fullName || !Number.isFinite(age) || age < 3 || age > 100) {
      res.status(400).json({ error: 'Valid child full name and age are required.' });
      return;
    }
    const pkg = db.packages.find((p) => p.id === packageId) ?? db.packages[0];
    const now = new Date().toISOString();
    const studentId = makeId('stu');

    const newStudent = {
      id: studentId,
      fullName,
      email: `${fullName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}.${studentId.slice(-4)}@student.tazdeed.com`,
      whatsapp: guardian.whatsapp,
      age,
      timezone: guardian.timezone,
      preferredLanguage: guardian.preferredLanguage,
      courseId,
      teacherId,
      packageId: pkg.id,
      monthlyFeeUsd: pkg.monthlyFeeUsd,
      status: 'trial' as const,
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

    db.students.push(newStudent);
    db.links.push(newLink);

    res.status(201).json({ student: newStudent, link: newLink });
  });

  app.post('/api/guardian/book-session', requireAuth(['guardian', 'admin']), (req: AuthedRequest, res) => {
    const studentId = typeof req.body?.studentId === 'string' ? req.body.studentId : '';
    const scheduledStartUtc = typeof req.body?.scheduledStartUtc === 'string' ? req.body.scheduledStartUtc : '';
    const meetLink = sanitizeExternalUrl(req.body?.meetLink);
    const googleEventId = typeof req.body?.googleEventId === 'string' ? req.body.googleEventId : undefined;

    if (req.session!.role === 'guardian') {
      const ownsChild = db.links.some(
        (l) => l.guardianId === req.session!.actorId && l.studentId === studentId
      );
      if (!ownsChild) {
        res.status(403).json({ error: 'You can only book sessions for your linked children.' });
        return;
      }
    }

    const student = db.students.find((s) => s.id === studentId);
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
      meetLink: meetLink ?? `https://meet.google.com/tzd-${crypto.randomBytes(3).toString('hex')}`,
      updatedAt: new Date().toISOString(),
    };
    db.sessions.unshift(session);
    res.status(201).json({ session });
  });

  // ── Student Homework Submission ─────────────────────────────────────────────
  app.post('/api/student/homework/:id/submit', requireAuth(['student', 'guardian']), (req: AuthedRequest, res) => {
    const hw = db.homework.find((h) => h.id === req.params.id);
    if (!hw) {
      res.status(404).json({ error: 'Homework task not found.' });
      return;
    }

    if (req.session!.role === 'student' && hw.studentId !== req.session!.actorId) {
      res.status(403).json({ error: 'Cannot submit homework for another student.' });
      return;
    }
    if (req.session!.role === 'guardian') {
      const owns = db.links.some((l) => l.guardianId === req.session!.actorId && l.studentId === hw.studentId);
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

    hw.studentSubmissionNote = note;
    hw.studentRecordingUrl = recordingUrl;
    hw.status = 'submitted';
    hw.updatedAt = new Date().toISOString();
    res.json({ homework: hw });
  });

  // ── Teacher Endpoints (Session Logging, Availability, Conversion) ───────────
  app.post('/api/teacher/sessions/log', requireAuth(['teacher', 'admin']), (req: AuthedRequest, res) => {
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

    const student = db.students.find((s) => s.id === studentId);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (req.session!.role === 'teacher' && student.teacherId !== req.session!.actorId) {
      res.status(403).json({ error: 'You can only log sessions for your assigned students.' });
      return;
    }

    const now = new Date().toISOString();
    let targetSession = sessionId ? db.sessions.find((s) => s.id === sessionId) : undefined;
    if (targetSession) {
      targetSession.status = 'completed';
      targetSession.surahAyahCovered = surahAyahCovered;
      targetSession.sabakNote = sabakNote;
      targetSession.tajweedScore = tajweedScore;
      targetSession.fluencyScore = fluencyScore;
      targetSession.adabScore = adabScore;
      targetSession.teacherSummary = teacherSummary;
      targetSession.updatedAt = now;
    } else {
      targetSession = {
        id: makeId('ses'),
        studentId: student.id,
        teacherId: student.teacherId,
        courseId: student.courseId,
        scheduledStartUtc: now,
        durationMins: 45,
        status: 'completed',
        meetLink: `https://meet.google.com/tzd-${student.id.slice(-4)}`,
        surahAyahCovered,
        sabakNote,
        tajweedScore,
        fluencyScore,
        adabScore,
        teacherSummary,
        updatedAt: now,
      };
      db.sessions.unshift(targetSession);
    }

    if (surahAyahCovered) {
      student.quranProgress.currentSurah = surahAyahCovered;
    }
    if (sabakNote) {
      student.quranProgress.hifzSabak = sabakNote;
    }
    student.quranProgress.tajweedLevel = Math.min(100, Math.round(tajweedScore * 19 + 5));
    student.updatedAt = now;

    let createdHomework = undefined;
    if (nextHomeworkTitle) {
      createdHomework = {
        id: makeId('hw'),
        studentId: student.id,
        teacherId: student.teacherId,
        sessionId: targetSession.id,
        title: nextHomeworkTitle,
        instructions: nextHomeworkInstructions || 'Review today’s lesson aloud before our next 1-on-1 session.',
        dueDate: nextHomeworkDue || new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10),
        status: 'assigned' as const,
        updatedAt: now,
      };
      db.homework.unshift(createdHomework);
    }

    res.status(201).json({ session: targetSession, homework: createdHomework, student });
  });

  app.put('/api/teacher/availability', requireAuth(['teacher', 'admin']), (req: AuthedRequest, res) => {
    const teacherId =
      req.session!.role === 'teacher' ? req.session!.actorId : String(req.body?.teacherId || '');
    const teacher = db.teachers.find((t) => t.id === teacherId);
    if (!teacher) {
      res.status(404).json({ error: 'Teacher not found.' });
      return;
    }
    const slots = Array.isArray(req.body?.weeklyAvailability) ? req.body.weeklyAvailability : null;
    if (!slots) {
      res.status(400).json({ error: 'weeklyAvailability array is required.' });
      return;
    }
    teacher.weeklyAvailability = slots
      .filter(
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
    teacher.updatedAt = new Date().toISOString();
    res.json({ teacher });
  });

  app.post('/api/teacher/onboarding/:id/convert', requireAuth(['teacher', 'admin']), (req: AuthedRequest, res) => {
    const request = db.onboardingRequests.find((r) => r.id === req.params.id);
    if (!request) {
      res.status(404).json({ error: 'Onboarding request not found.' });
      return;
    }

    const teacherId =
      typeof req.body?.teacherId === 'string' && req.body.teacherId
        ? req.body.teacherId
        : req.session!.role === 'teacher'
          ? req.session!.actorId
          : db.teachers[0].id;
    const packageId =
      typeof req.body?.packageId === 'string' && req.body.packageId
        ? req.body.packageId
        : request.packageId ?? db.packages[1].id;
    const pkg = db.packages.find((p) => p.id === packageId) ?? db.packages[1];
    const isScholarship = request.flowType === 'free_scholarship';
    const now = new Date().toISOString();

    const studentId = makeId('stu');
    const newStudent = {
      id: studentId,
      fullName: request.studentName,
      email: request.email,
      whatsapp: request.whatsapp,
      age: request.studentAge,
      timezone: request.timezone,
      preferredLanguage: request.preferredLanguage,
      courseId: request.courseId,
      teacherId,
      packageId: pkg.id,
      monthlyFeeUsd: isScholarship ? 0 : pkg.monthlyFeeUsd,
      status: isScholarship ? ('scholarship' as const) : ('active' as const),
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
    db.students.unshift(newStudent);

    let linkedGuardianId: string | undefined;
    if (request.applicantRole === 'guardian') {
      let guardian = db.guardians.find((g) => g.email.toLowerCase() === request.email.toLowerCase());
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
        db.guardians.push(guardian);
      }
      linkedGuardianId = guardian.id;
      db.links.push({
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
      packageId: pkg.id,
      monthKey: now.slice(0, 7),
      amountUsd: isScholarship ? 0 : pkg.monthlyFeeUsd,
      status: isScholarship ? ('scholarship' as const) : ('due' as const),
      stripePaymentLink: sanitizeExternalUrl(pkg.flowConfig.stripePaymentLink),
      updatedAt: now,
    };
    db.payments.unshift(payment);

    request.status = 'enrolled';
    request.updatedAt = now;

    res.status(201).json({ student: newStudent, payment, request });
  });

  // ── Admin Endpoints (Course/Package Studio, 21-Lang CMS, Roles, Sync) ───────
  app.put('/api/admin/courses/:id', requireAuth(['admin']), (req, res) => {
    const course = db.courses.find((c) => c.id === req.params.id);
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    const payload = req.body as Partial<Course>;
    if (payload.onboardingFlow && VALID_FLOWS.includes(payload.onboardingFlow)) {
      course.onboardingFlow = payload.onboardingFlow;
    }
    if (typeof payload.isPublished === 'boolean') {
      course.isPublished = payload.isPublished;
    }
    if (payload.flowConfig && typeof payload.flowConfig === 'object') {
      course.flowConfig = {
        ...course.flowConfig,
        ...payload.flowConfig,
        stripePaymentLink: sanitizeExternalUrl(payload.flowConfig.stripePaymentLink) ?? course.flowConfig.stripePaymentLink,
      };
    }
    if (payload.translations && payload.translations.en) {
      course.translations = payload.translations;
    }
    course.updatedAt = new Date().toISOString();
    void mirrorToSupabaseIfConfigured('courses', {
      id: course.id,
      slug: course.slug,
      sort_order: course.order,
      image_url: course.imageUrl,
      focus_areas: course.focusAreas,
      onboarding_flow: course.onboardingFlow,
      flow_config: course.flowConfig,
      is_published: course.isPublished,
      translations: course.translations,
      updated_at: course.updatedAt,
    });
    res.json({ course });
  });

  app.put('/api/admin/packages/:id', requireAuth(['admin']), (req, res) => {
    const pkg = db.packages.find((p) => p.id === req.params.id);
    if (!pkg) {
      res.status(404).json({ error: 'Package not found.' });
      return;
    }
    const payload = req.body as Partial<TuitionPackage>;
    if (typeof payload.monthlyFeeUsd === 'number' && payload.monthlyFeeUsd >= 0 && payload.monthlyFeeUsd <= 5000) {
      pkg.monthlyFeeUsd = payload.monthlyFeeUsd;
    }
    if (typeof payload.sessionsPerWeek === 'number' && payload.sessionsPerWeek >= 1 && payload.sessionsPerWeek <= 7) {
      pkg.sessionsPerWeek = payload.sessionsPerWeek;
    }
    if (payload.onboardingFlow && VALID_FLOWS.includes(payload.onboardingFlow)) {
      pkg.onboardingFlow = payload.onboardingFlow;
    }
    if (typeof payload.isPublished === 'boolean') {
      pkg.isPublished = payload.isPublished;
    }
    if (payload.flowConfig && typeof payload.flowConfig === 'object') {
      pkg.flowConfig = {
        ...pkg.flowConfig,
        ...payload.flowConfig,
        stripePaymentLink: sanitizeExternalUrl(payload.flowConfig.stripePaymentLink),
      };
    }
    if (payload.translations && payload.translations.en) {
      pkg.translations = payload.translations;
    }
    pkg.updatedAt = new Date().toISOString();
    res.json({ pkg });
  });

  app.post('/api/admin/teachers', requireAuth(['admin']), (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const roleTitle = typeof req.body?.roleTitle === 'string' ? req.body.roleTitle.trim() : 'Quran & Islamic Instructor';
    const bio = typeof req.body?.bio === 'string' ? req.body.bio.trim() : '';
    const isHafiz = Boolean(req.body?.isHafiz);
    const languages = Array.isArray(req.body?.languages) ? req.body.languages : ['English'];

    if (!name || !email || !email.includes('@')) {
      res.status(400).json({ error: 'Teacher name and valid email are required.' });
      return;
    }
    const teacher = {
      id: makeId('tch'),
      name,
      email,
      avatarUrl: '/src/assets/images/instructor_portrait_hafiz_1797441251227.jpg',
      isHafiz,
      languages,
      timezone: 'Asia/Dhaka',
      specialties: ['Quran Reading & Tajweed'],
      weeklyAvailability: [
        { dayOfWeek: 1, startHourUtc: 13, endHourUtc: 17 },
        { dayOfWeek: 3, startHourUtc: 13, endHourUtc: 17 },
        { dayOfWeek: 5, startHourUtc: 13, endHourUtc: 17 },
      ],
      translations: {
        en: { roleTitle, bio: bio || 'Dedicated 1-on-1 Quran and Islamic Studies mentor.' },
      },
      updatedAt: new Date().toISOString(),
    };
    db.teachers.push(teacher);
    res.status(201).json({ teacher });
  });

  app.post('/api/admin/links', requireAuth(['admin']), (req, res) => {
    const guardianId = typeof req.body?.guardianId === 'string' ? req.body.guardianId : '';
    const studentId = typeof req.body?.studentId === 'string' ? req.body.studentId : '';
    if (!db.guardians.some((g) => g.id === guardianId) || !db.students.some((s) => s.id === studentId)) {
      res.status(404).json({ error: 'Guardian or Student not found.' });
      return;
    }
    const exists = db.links.some((l) => l.guardianId === guardianId && l.studentId === studentId);
    if (exists) {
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
    db.links.push(link);
    res.status(201).json({ link });
  });

  app.delete('/api/admin/links/:id', requireAuth(['admin']), (req, res) => {
    const idx = db.links.findIndex((l) => l.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Link not found.' });
      return;
    }
    db.links.splice(idx, 1);
    res.json({ deleted: true });
  });

  app.post('/api/payments/:id/mark-paid', requireAuth(['admin', 'guardian']), (req: AuthedRequest, res) => {
    const payment = db.payments.find((p) => p.id === req.params.id);
    if (!payment) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }
    if (req.session!.role === 'guardian') {
      const owns =
        payment.guardianId === req.session!.actorId ||
        db.links.some((l) => l.guardianId === req.session!.actorId && l.studentId === payment.studentId);
      if (!owns) {
        res.status(403).json({ error: 'Cannot update payment for an unlinked student.' });
        return;
      }
    }
    payment.status = 'paid';
    payment.paidAt = new Date().toISOString();
    payment.updatedAt = payment.paidAt;
    res.json({ payment });
  });

  // ── Two-Way Dual-Database Sync Endpoints (Supabase <-> Google Sheets) ───────
  app.get('/api/admin/sync/snapshot', requireAuth(['admin']), (_req, res) => {
    res.json({
      courses: db.courses,
      packages: db.packages,
      teachers: db.teachers,
      students: db.students,
      guardians: db.guardians,
      links: db.links,
      sessions: db.sessions,
      homework: db.homework,
      reports: db.reports,
      payments: db.payments,
      onboardingRequests: db.onboardingRequests,
    });
  });

  app.post('/api/admin/sync/merge-from-sheets', requireAuth(['admin']), (req, res) => {
    const incoming = req.body as Partial<{
      courses: Array<{ id: string; onboardingFlow?: OnboardingFlowType; isPublished?: boolean; titleEn?: string; updatedAt?: string }>;
      packages: Array<{ id: string; monthlyFeeUsd?: number; onboardingFlow?: OnboardingFlowType; stripePaymentLink?: string; updatedAt?: string }>;
      students: Array<{ id: string; fullName?: string; status?: Student['status']; monthlyFeeUsd?: number; updatedAt?: string }>;
    }>;

    let mergedCount = 0;

    if (Array.isArray(incoming.courses)) {
      for (const row of incoming.courses) {
        const existing = db.courses.find((c) => c.id === row.id);
        if (existing) {
          if (row.onboardingFlow && VALID_FLOWS.includes(row.onboardingFlow)) {
            existing.onboardingFlow = row.onboardingFlow;
          }
          if (typeof row.isPublished === 'boolean') {
            existing.isPublished = row.isPublished;
          }
          if (row.titleEn && row.titleEn.trim()) {
            existing.translations.en.title = row.titleEn.trim();
          }
          existing.updatedAt = new Date().toISOString();
          mergedCount++;
        }
      }
    }

    if (Array.isArray(incoming.packages)) {
      for (const row of incoming.packages) {
        const existing = db.packages.find((p) => p.id === row.id);
        if (existing) {
          if (typeof row.monthlyFeeUsd === 'number' && Number.isFinite(row.monthlyFeeUsd) && row.monthlyFeeUsd >= 0) {
            existing.monthlyFeeUsd = row.monthlyFeeUsd;
          }
          if (row.onboardingFlow && VALID_FLOWS.includes(row.onboardingFlow)) {
            existing.onboardingFlow = row.onboardingFlow;
          }
          if (row.stripePaymentLink) {
            const safe = sanitizeExternalUrl(row.stripePaymentLink);
            if (safe) existing.flowConfig.stripePaymentLink = safe;
          }
          existing.updatedAt = new Date().toISOString();
          mergedCount++;
        }
      }
    }

    if (Array.isArray(incoming.students)) {
      for (const row of incoming.students) {
        const existing = db.students.find((s) => s.id === row.id);
        if (existing) {
          if (row.fullName && row.fullName.trim()) existing.fullName = row.fullName.trim();
          if (row.status && ['trial', 'active', 'scholarship', 'paused'].includes(row.status)) {
            existing.status = row.status;
          }
          if (typeof row.monthlyFeeUsd === 'number' && Number.isFinite(row.monthlyFeeUsd) && row.monthlyFeeUsd >= 0) {
            existing.monthlyFeeUsd = row.monthlyFeeUsd;
          }
          existing.updatedAt = new Date().toISOString();
          mergedCount++;
        }
      }
    }

    const log = {
      id: makeId('sync'),
      direction: 'pull_from_sheets' as const,
      summary: `Pulled & merged ${mergedCount} record(s) from Google Sheets into primary store`,
      recordsAffected: mergedCount,
      status: 'success' as const,
      spreadsheetId: typeof req.body?.spreadsheetId === 'string' ? req.body.spreadsheetId : undefined,
      timestamp: new Date().toISOString(),
    };
    db.syncLogs.unshift(log);

    res.json({ mergedCount, log });
  });

  app.post('/api/admin/sync/log', requireAuth(['admin']), (req, res) => {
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
    db.syncLogs.unshift(log);
    res.status(201).json({ log });
  });

  // ── Vite Dev Middleware / Production Static Serving ─────────────────────────
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Tazdeed server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Tazdeed server:', err);
  process.exit(1);
});
