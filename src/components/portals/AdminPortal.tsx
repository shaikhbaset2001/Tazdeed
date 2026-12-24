import { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Calendar,
  ChevronDown,
  Database,
  ExternalLink,
  FolderArchive,
  Globe,
  LayoutTemplate,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { getUiText, LANGUAGES } from '../../i18n/languages';
import { tazdeedApi } from '../../services/api';
import {
  backupReportsToGoogleDrive,
  createCalendarMeetEvent,
  createTazdeedMasterSpreadsheet,
  pullSnapshotFromGoogleSheets,
  pushSnapshotToGoogleSheets,
} from '../../services/googleWorkspace';
import type {
  AcademyBootstrapPayload,
  Course,
  LanguageCode,
  OnboardingFlowType,
  PortalStatePayload,
  SiteSettings,
  Teacher,
  TuitionPackage,
} from '../../types/tazdeed';
import { ConfirmDialog } from '../ConfirmDialog';
import { GoogleSignInButton } from '../GoogleSignInButton';
import { AdminSecurityTab } from './AdminSecurityTab';
import { AdminSetupHub } from './AdminSetupHub';

interface AdminPortalProps {
  token: string;
  adminEmail: string;
  lang: LanguageCode;
  bootstrap: AcademyBootstrapPayload;
  state: PortalStatePayload;
  googleToken: string | null;
  googleEmail: string | null;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onRefreshBootstrap: () => Promise<void>;
}

type AdminTab = 'overview' | 'cms' | 'site' | 'people' | 'security' | 'sync' | 'setup';

const FLOW_OPTIONS: Array<{ value: OnboardingFlowType; label: string }> = [
  { value: 'trial_then_subscribe', label: 'Free Trial Booking → Monthly Payment & Enrollment' },
  { value: 'direct_checkout', label: 'Direct Stripe Payment Link / Checkout → Scheduling' },
  { value: 'inquiry_consultation', label: 'Inquiry / Consultation → Custom Quote & Enrollment' },
  { value: 'assessment_then_trial', label: 'Quick Level Assessment → Free Trial → Enrollment' },
  { value: 'free_scholarship', label: 'Free / Scholarship Enrollment (No Payment)' },
];

export function AdminPortal({
  token,
  adminEmail,
  lang,
  bootstrap,
  state,
  googleToken,
  googleEmail,
  onGoogleSignIn,
  onGoogleSignOut,
  onRefresh,
  onRefreshBootstrap,
}: AdminPortalProps) {
  const ui = getUiText(lang);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Course & Package 21-Language CMS Editor state
  const [cmsKind, setCmsKind] = useState<'course' | 'package'>('course');
  const [selectedCourseId, setSelectedCourseId] = useState(bootstrap.courses[0]?.id || '');
  const [selectedPkgId, setSelectedPkgId] = useState(bootstrap.packages[0]?.id || '');
  const [editLang, setEditLang] = useState<LanguageCode>('en');
  const [showCreateCourse, setShowCreateCourse] = useState(false);
  const [showCreatePkg, setShowCreatePkg] = useState(false);

  // Create Course form
  const [newCourseTitle, setNewCourseTitle] = useState('');
  const [newCourseSubtitle, setNewCourseSubtitle] = useState('');
  const [newCourseDesc, setNewCourseDesc] = useState('');
  const [newCourseAge, setNewCourseAge] = useState('All Ages');
  const [newCourseFlow, setNewCourseFlow] = useState<OnboardingFlowType>('trial_then_subscribe');
  const [newCourseFocus, setNewCourseFocus] = useState('');
  const [newCourseImageUrl, setNewCourseImageUrl] = useState('');
  const [newCourseStripe, setNewCourseStripe] = useState('');

  // Create Package form
  const [newPkgName, setNewPkgName] = useState('');
  const [newPkgAudience, setNewPkgAudience] = useState('');
  const [newPkgSummary, setNewPkgSummary] = useState('');
  const [newPkgFee, setNewPkgFee] = useState('80');
  const [newPkgSessions, setNewPkgSessions] = useState('3');
  const [newPkgMinutes, setNewPkgMinutes] = useState('30');
  const [newPkgFlow, setNewPkgFlow] = useState<OnboardingFlowType>('trial_then_subscribe');
  const [newPkgStripe, setNewPkgStripe] = useState('');
  const [newPkgFeatured, setNewPkgFeatured] = useState(false);

  const activeCourse =
    bootstrap.courses.find((c) => c.id === selectedCourseId) || bootstrap.courses[0];
  const activePkg =
    bootstrap.packages.find((p) => p.id === selectedPkgId) || bootstrap.packages[0];

  const [courseDraft, setCourseDraft] = useState<Course | null>(null);
  const [pkgDraft, setPkgDraft] = useState<TuitionPackage | null>(null);

  const currentCourse = courseDraft?.id === activeCourse?.id ? courseDraft : activeCourse;
  const currentPkg = pkgDraft?.id === activePkg?.id ? pkgDraft : activePkg;

  // Site Settings & Roadmap Editor state
  const [siteDraft, setSiteDraft] = useState<SiteSettings>(bootstrap.siteSettings);
  useEffect(() => {
    setSiteDraft(bootstrap.siteSettings);
  }, [bootstrap.siteSettings]);

  // People & Family Linking state
  const [linkGuardianId, setLinkGuardianId] = useState(state.guardians[0]?.id || '');
  const [linkStudentId, setLinkStudentId] = useState(state.students[0]?.id || '');
  const [editingTeacherId, setEditingTeacherId] = useState<string | null>(null);
  const [newTeacherName, setNewTeacherName] = useState('');
  const [newTeacherEmail, setNewTeacherEmail] = useState('');
  const [newTeacherRole, setNewTeacherRole] = useState('Quran & Tajweed Mentor');
  const [newTeacherBio, setNewTeacherBio] = useState('');
  const [newTeacherLanguages, setNewTeacherLanguages] = useState('English, Bengali');
  const [newTeacherSpecialties, setNewTeacherSpecialties] = useState('Tajweed, Hifz');
  const [newTeacherTimezone, setNewTeacherTimezone] = useState('UTC');
  const [newTeacherAvatarUrl, setNewTeacherAvatarUrl] = useState('');
  const [newTeacherHafiz, setNewTeacherHafiz] = useState(true);
  const [newTeacherPassword, setNewTeacherPassword] = useState('');

  useEffect(() => {
    if (!linkGuardianId && state.guardians[0]) setLinkGuardianId(state.guardians[0].id);
    if (!linkStudentId && state.students[0]) setLinkStudentId(state.students[0].id);
  }, [state.guardians, state.students, linkGuardianId, linkStudentId]);

  // Dual-DB Google Sheets / Drive / Calendar Sync state
  const [spreadsheetId, setSpreadsheetId] = useState(bootstrap.defaultSpreadsheetId || '');
  const [calStudentId, setCalStudentId] = useState(state.students[0]?.id || '');
  const [calStartIso, setCalStartIso] = useState(() => {
    const d = new Date(Date.now() + 86400000);
    d.setMinutes(0, 0, 0);
    return d.toISOString().slice(0, 16);
  });

  useEffect(() => {
    if (!calStudentId && state.students[0]) setCalStudentId(state.students[0].id);
  }, [state.students, calStudentId]);

  // Confirmation modal state
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    details?: string[];
    confirmLabel: string;
    destructive?: boolean;
    action: () => Promise<void>;
  } | null>(null);

  const clearAlerts = () => {
    setNotice(null);
    setError(null);
  };

  const [backendHealth, setBackendHealth] = useState<{
    ok: boolean;
    code: string;
    message: string;
  } | null>(null);

  const handleTestGoogleBackend = async () => {
    clearAlerts();
    setBusy(true);
    try {
      const res = await tazdeedApi.getBackendHealth(token);
      setBackendHealth(res.googleBackend);
      if (res.googleBackend.ok) {
        setNotice(res.googleBackend.message);
      } else {
        setError(res.googleBackend.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check Google Sheet backend.');
    } finally {
      setBusy(false);
    }
  };

  const handlePublishPublicCache = async () => {
    clearAlerts();
    setBusy(true);
    try {
      const res = await tazdeedApi.publishPublicCache(token);
      await Promise.all([onRefreshBootstrap(), onRefresh()]);
      setNotice(
        `Public catalog synced to Supabase Cache (${res.published.courses} courses, ${res.published.packages} packages, ${res.published.teachers} teachers). Private data remains 100% in Google Sheet & Drive.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish public cache.');
    } finally {
      setBusy(false);
    }
  };

  // ── Course CRUD ────────────────────────────────────────────────────────────
  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCourseTitle.trim()) return;
    clearAlerts();
    setBusy(true);
    try {
      const created = await tazdeedApi.createCourse(token, {
        title: newCourseTitle.trim(),
        subtitle: newCourseSubtitle.trim(),
        description: newCourseDesc.trim(),
        ageGroup: newCourseAge.trim() || 'All Ages',
        onboardingFlow: newCourseFlow,
        focusAreas: newCourseFocus
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        imageUrl: newCourseImageUrl.trim() || undefined,
        stripePaymentLink: newCourseStripe.trim() || undefined,
        isPublished: true,
      });
      await onRefreshBootstrap();
      setSelectedCourseId(created.course.id);
      setCourseDraft(null);
      setNewCourseTitle('');
      setNewCourseSubtitle('');
      setNewCourseDesc('');
      setNewCourseFocus('');
      setNewCourseImageUrl('');
      setNewCourseStripe('');
      setShowCreateCourse(false);
      setNotice('New course created and published to the public website.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create course.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCourse = async () => {
    if (!currentCourse) return;
    clearAlerts();
    setBusy(true);
    try {
      await tazdeedApi.updateCourse(token, currentCourse.id, {
        onboardingFlow: currentCourse.onboardingFlow,
        isPublished: currentCourse.isPublished,
        imageUrl: currentCourse.imageUrl || undefined,
        focusAreas: currentCourse.focusAreas,
        flowConfig: currentCourse.flowConfig,
        translations: currentCourse.translations,
      });
      await onRefreshBootstrap();
      setCourseDraft(null);
      setNotice('Course settings, onboarding flow, and translations published to live site.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save course.');
    } finally {
      setBusy(false);
    }
  };

  const requestDeleteCourse = (course: Course) => {
    setConfirmState({
      open: true,
      title: `Delete "${course.translations.en.title}"?`,
      description: 'This permanently removes this course track from the public website and database.',
      confirmLabel: 'Delete Course',
      destructive: true,
      action: async () => {
        await tazdeedApi.deleteCourse(token, course.id);
        await onRefreshBootstrap();
        setCourseDraft(null);
        setNotice('Course deleted.');
      },
    });
  };

  // ── Package CRUD ───────────────────────────────────────────────────────────
  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPkgName.trim()) return;
    clearAlerts();
    setBusy(true);
    try {
      const created = await tazdeedApi.createPackage(token, {
        name: newPkgName.trim(),
        audience: newPkgAudience.trim() || '1-on-1 Learners',
        summary: newPkgSummary.trim(),
        monthlyFeeUsd: Number(newPkgFee) || 0,
        sessionsPerWeek: Number(newPkgSessions) || 2,
        minutesPerSession: Number(newPkgMinutes) || 30,
        onboardingFlow: newPkgFlow,
        stripePaymentLink: newPkgStripe.trim() || undefined,
        featured: newPkgFeatured,
        isPublished: true,
      });
      await onRefreshBootstrap();
      setSelectedPkgId(created.pkg.id);
      setPkgDraft(null);
      setNewPkgName('');
      setNewPkgAudience('');
      setNewPkgSummary('');
      setNewPkgStripe('');
      setNewPkgFeatured(false);
      setShowCreatePkg(false);
      setNotice('New tuition package created and published.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create package.');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePackage = async () => {
    if (!currentPkg) return;
    clearAlerts();
    setBusy(true);
    try {
      await tazdeedApi.updatePackage(token, currentPkg.id, {
        monthlyFeeUsd: currentPkg.monthlyFeeUsd,
        sessionsPerWeek: currentPkg.sessionsPerWeek,
        minutesPerSession: currentPkg.minutesPerSession,
        featured: currentPkg.featured,
        onboardingFlow: currentPkg.onboardingFlow,
        isPublished: currentPkg.isPublished,
        flowConfig: currentPkg.flowConfig,
        translations: currentPkg.translations,
      });
      await onRefreshBootstrap();
      setPkgDraft(null);
      setNotice('Tuition package, Stripe link, onboarding flow, and translations saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save package.');
    } finally {
      setBusy(false);
    }
  };

  const requestDeletePackage = (pkg: TuitionPackage) => {
    setConfirmState({
      open: true,
      title: `Delete "${pkg.translations.en.name}"?`,
      description: 'This permanently removes this tuition package from the public site.',
      confirmLabel: 'Delete Package',
      destructive: true,
      action: async () => {
        await tazdeedApi.deletePackage(token, pkg.id);
        await onRefreshBootstrap();
        setPkgDraft(null);
        setNotice('Tuition package deleted.');
      },
    });
  };

  // ── Site Settings Save ─────────────────────────────────────────────────────
  const handleSaveSiteSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    setBusy(true);
    try {
      await tazdeedApi.updateSiteSettings(token, siteDraft);
      await onRefreshBootstrap();
      setNotice('Homepage settings, pillars, roadmap, and contact details published.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save site settings.');
    } finally {
      setBusy(false);
    }
  };

  // ── Intake & Teacher CRUD ──────────────────────────────────────────────────
  const handleEnrollRequest = async (reqId: string) => {
    clearAlerts();
    setBusy(true);
    try {
      await tazdeedApi.convertOnboardingRequest(token, reqId, {});
      await onRefresh();
      setNotice('Applicant enrolled as active student.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to enroll applicant.');
    } finally {
      setBusy(false);
    }
  };

  const resetTeacherForm = () => {
    setEditingTeacherId(null);
    setNewTeacherName('');
    setNewTeacherEmail('');
    setNewTeacherRole('Quran & Tajweed Mentor');
    setNewTeacherBio('');
    setNewTeacherLanguages('English, Bengali');
    setNewTeacherSpecialties('Tajweed, Hifz');
    setNewTeacherTimezone('UTC');
    setNewTeacherAvatarUrl('');
    setNewTeacherHafiz(true);
    setNewTeacherPassword('');
  };

  const startEditTeacher = (t: Teacher) => {
    setEditingTeacherId(t.id);
    setNewTeacherName(t.name);
    setNewTeacherEmail(t.email);
    setNewTeacherRole(t.translations.en.roleTitle || '');
    setNewTeacherBio(t.translations.en.bio || '');
    setNewTeacherLanguages(t.languages.join(', '));
    setNewTeacherSpecialties(t.specialties.join(', '));
    setNewTeacherTimezone(t.timezone || 'UTC');
    setNewTeacherAvatarUrl(t.avatarUrl || '');
    setNewTeacherHafiz(t.isHafiz);
    setNewTeacherPassword('');
  };

  const handleSaveTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeacherName.trim() || !newTeacherEmail.trim()) return;
    clearAlerts();
    setBusy(true);
    const languages = newTeacherLanguages
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const specialties = newTeacherSpecialties
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      if (editingTeacherId) {
        const existing = bootstrap.teachers.find((t) => t.id === editingTeacherId);
        await tazdeedApi.updateTeacher(token, editingTeacherId, {
          name: newTeacherName.trim(),
          email: newTeacherEmail.trim(),
          timezone: newTeacherTimezone.trim() || 'UTC',
          avatarUrl: newTeacherAvatarUrl.trim() || undefined,
          isHafiz: newTeacherHafiz,
          languages,
          specialties,
          translations: {
            ...(existing?.translations || { en: { roleTitle: '', bio: '' } }),
            en: {
              roleTitle: newTeacherRole.trim(),
              bio: newTeacherBio.trim(),
            },
          },
        });
        setNotice('Instructor profile updated.');
      } else {
        if (newTeacherPassword.trim() && newTeacherPassword.trim().length < 8) {
          setError('Initial portal password must be at least 8 characters.');
          setBusy(false);
          return;
        }
        await tazdeedApi.createTeacher(token, {
          name: newTeacherName.trim(),
          email: newTeacherEmail.trim(),
          roleTitle: newTeacherRole.trim(),
          bio: newTeacherBio.trim() || 'Dedicated 1-on-1 Quran and Islamic Studies mentor.',
          isHafiz: newTeacherHafiz,
          languages,
          specialties,
          timezone: newTeacherTimezone.trim() || 'UTC',
          avatarUrl: newTeacherAvatarUrl.trim() || undefined,
          initialPassword: newTeacherPassword.trim() || undefined,
        });
        setNotice(
          newTeacherPassword.trim()
            ? 'New instructor onboarded with Teacher Portal login password.'
            : 'New instructor onboarded. You can set their login password anytime in Security & Passwords.'
        );
      }
      await onRefreshBootstrap();
      resetTeacherForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save instructor.');
    } finally {
      setBusy(false);
    }
  };

  const requestDeleteTeacher = (t: Teacher) => {
    setConfirmState({
      open: true,
      title: `Remove "${t.name}"?`,
      description: 'This removes the instructor from the directory and public website.',
      confirmLabel: 'Remove Instructor',
      destructive: true,
      action: async () => {
        await tazdeedApi.deleteTeacher(token, t.id);
        await onRefreshBootstrap();
        if (editingTeacherId === t.id) resetTeacherForm();
        setNotice('Instructor removed.');
      },
    });
  };

  const handleLinkFamily = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkGuardianId || !linkStudentId) return;
    clearAlerts();
    setBusy(true);
    try {
      await tazdeedApi.linkGuardianStudent(token, linkGuardianId, linkStudentId);
      await onRefresh();
      setNotice('Guardian and Student accounts linked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create family link.');
    } finally {
      setBusy(false);
    }
  };

  const requestUnlink = (linkId: string, label: string) => {
    setConfirmState({
      open: true,
      title: 'Unlink Guardian & Student?',
      description: `Remove the family link for ${label}? The Guardian will no longer see this student in their family switcher.`,
      confirmLabel: 'Unlink',
      destructive: true,
      action: async () => {
        await tazdeedApi.unlinkGuardianStudent(token, linkId);
        await onRefresh();
        setNotice('Family link removed.');
      },
    });
  };

  // ── Google Workspace Mutating Actions (Gated by ConfirmDialog) ──────────────
  const requestCreateMasterSheet = () => {
    if (!googleToken) return;
    setConfirmState({
      open: true,
      title: 'Create New Tazdeed Master Spreadsheet in Google Sheets?',
      description:
        'This will create a new Google Spreadsheet in your Google Drive with 6 structured tabs (Courses, Packages, Teachers, Students, Guardians, Sessions).',
      confirmLabel: 'Create Spreadsheet',
      action: async () => {
        const created = await createTazdeedMasterSpreadsheet(googleToken);
        setSpreadsheetId(created.spreadsheetId);
        await tazdeedApi.recordSyncLog(token, {
          direction: 'push_to_sheets',
          summary: `Created Master Spreadsheet (${created.spreadsheetId})`,
          recordsAffected: 6,
          status: 'success',
          spreadsheetId: created.spreadsheetId,
        });
        await onRefresh();
        setNotice(`Created Master Spreadsheet: ${created.spreadsheetId}`);
      },
    });
  };

  const requestPushToSheets = () => {
    if (!googleToken || !spreadsheetId.trim()) {
      setError('Connect Google Workspace and provide (or create) a Spreadsheet ID first.');
      return;
    }
    const totalRows =
      bootstrap.courses.length +
      bootstrap.packages.length +
      bootstrap.teachers.length +
      state.students.length +
      state.guardians.length +
      state.sessions.length;
    setConfirmState({
      open: true,
      title: 'Push Primary Database to Google Sheets?',
      description: `This will update the 6 tabs in Spreadsheet "${spreadsheetId.trim()}" with the current live records.`,
      details: [
        `Courses: ${bootstrap.courses.length} rows`,
        `Packages: ${bootstrap.packages.length} rows`,
        `Teachers: ${bootstrap.teachers.length} rows`,
        `Students: ${state.students.length} rows · Guardians: ${state.guardians.length} rows · Sessions: ${state.sessions.length} rows`,
      ],
      confirmLabel: `Push ${totalRows} Records`,
      action: async () => {
        const snapshot = await tazdeedApi.getSyncSnapshot(token);
        const res = await pushSnapshotToGoogleSheets(googleToken, spreadsheetId.trim(), snapshot);
        await tazdeedApi.recordSyncLog(token, {
          direction: 'push_to_sheets',
          summary: `Pushed ${totalRows} records (${res.totalUpdatedRows} sheet rows updated)`,
          recordsAffected: totalRows,
          status: 'success',
          spreadsheetId: spreadsheetId.trim(),
        });
        await onRefresh();
        setNotice(`Successfully pushed ${totalRows} records to Google Sheets.`);
      },
    });
  };

  const requestPullFromSheets = () => {
    if (!googleToken || !spreadsheetId.trim()) {
      setError('Connect Google Workspace and enter your Spreadsheet ID first.');
      return;
    }
    setConfirmState({
      open: true,
      title: 'Pull & Merge Changes from Google Sheets?',
      description: `Reads Courses, Packages, and Students tabs from Spreadsheet "${spreadsheetId.trim()}" and merges matching IDs into Tazdeed’s primary store.`,
      details: [
        'Updates course titles, onboarding flows, and publish flags by matching ID',
        'Updates package monthly fees, Stripe payment links, and onboarding flows',
        'Updates student names, status, and monthly tuition rates',
      ],
      confirmLabel: 'Pull & Merge Now',
      action: async () => {
        const pulled = await pullSnapshotFromGoogleSheets(googleToken, spreadsheetId.trim());
        const merged = await tazdeedApi.mergeFromSheets(token, {
          ...pulled,
          spreadsheetId: spreadsheetId.trim(),
        });
        await Promise.all([onRefresh(), onRefreshBootstrap()]);
        setNotice(`Pulled and merged ${merged.mergedCount} record(s) from Google Sheets.`);
      },
    });
  };

  const requestDriveBackup = () => {
    if (!googleToken) {
      setError('Sign in with Google first to back up reports to Google Drive.');
      return;
    }
    setConfirmState({
      open: true,
      title: 'Back Up Monthly Progress Reports to Google Drive?',
      description: `Creates a timestamped JSON archive containing ${state.reports.length} published progress report(s) in your Google Drive.`,
      confirmLabel: 'Upload Backup to Drive',
      action: async () => {
        const snapshot = await tazdeedApi.getSyncSnapshot(token);
        const file = await backupReportsToGoogleDrive(googleToken, {
          exportedAt: new Date().toISOString(),
          academy: 'Tazdeed',
          reports: snapshot.reports,
        });
        await tazdeedApi.recordSyncLog(token, {
          direction: 'drive_backup',
          summary: `Uploaded ${file.fileName} to Google Drive`,
          recordsAffected: snapshot.reports.length,
          status: 'success',
        });
        await onRefresh();
        setNotice(`Backed up to Google Drive: ${file.fileName}`);
      },
    });
  };

  const requestCreateCalendarMeet = () => {
    if (!googleToken) {
      setError('Sign in with Google first to create live Calendar + Meet events.');
      return;
    }
    const stu = state.students.find((s) => s.id === calStudentId);
    if (!stu) return;
    setConfirmState({
      open: true,
      title: 'Create Google Calendar Event & Meet Link?',
      description: `Schedules a 45-minute 1-on-1 class on your primary Google Calendar for ${stu.fullName} with an auto-generated Google Meet link.`,
      details: [`Student: ${stu.fullName} (${stu.email})`, `Start (UTC): ${calStartIso}`],
      confirmLabel: 'Create Calendar Event',
      action: async () => {
        const iso = new Date(calStartIso).toISOString();
        const cal = await createCalendarMeetEvent(googleToken, {
          summary: `Tazdeed 1-on-1 Class — ${stu.fullName}`,
          description: 'Scheduled from Tazdeed Admin Command Hub.',
          startUtcIso: iso,
          durationMins: 45,
          attendeeEmails: [stu.email],
        });
        await tazdeedApi.bookGuardianSession(token, {
          studentId: stu.id,
          scheduledStartUtc: iso,
          meetLink: cal.meetLink,
          googleEventId: cal.eventId,
        });
        await tazdeedApi.recordSyncLog(token, {
          direction: 'calendar_event',
          summary: `Created Google Calendar + Meet session for ${stu.fullName}`,
          recordsAffected: 1,
          status: 'success',
        });
        await onRefresh();
        setNotice(`Calendar event created! Meet link: ${cal.meetLink}`);
      },
    });
  };

  const activeMonthlyRevenue = state.students.reduce((sum, s) => sum + s.monthlyFeeUsd, 0);
  const pendingRequests = state.onboardingRequests.filter((r) => r.status !== 'enrolled');

  const updateCourseTranslationField = (
    field: 'title' | 'subtitle' | 'description' | 'ageGroup' | 'ctaLabel',
    val: string
  ) => {
    if (!currentCourse) return;
    const prevLangObj = currentCourse.translations[editLang] || {};
    setCourseDraft({
      ...currentCourse,
      translations: {
        ...currentCourse.translations,
        [editLang]: { ...prevLangObj, [field]: val },
      },
    });
  };

  const updatePkgTranslationField = (
    field: 'name' | 'audience' | 'summary' | 'ctaLabel',
    val: string
  ) => {
    if (!currentPkg) return;
    const prevLangObj = currentPkg.translations[editLang] || {};
    setPkgDraft({
      ...currentPkg,
      translations: {
        ...currentPkg.translations,
        [editLang]: { ...prevLangObj, [field]: val },
      },
    });
  };

  const adminTabs: Array<{ id: AdminTab; label: string }> = [
    { id: 'overview', label: `Intake & Tuition (${pendingRequests.length})` },
    { id: 'cms', label: `Courses & Packages (${bootstrap.courses.length}/${bootstrap.packages.length})` },
    { id: 'site', label: 'Site Settings & Roadmap' },
    { id: 'people', label: `Teachers (${bootstrap.teachers.length}) & Families` },
    { id: 'security', label: 'Security & Passwords' },
    { id: 'sync', label: 'Dual-DB Sync & Calendar' },
    { id: 'setup', label: 'One-Click Setup & ব্র্যান্ড কিট' },
  ];

  const activeTabLabel = adminTabs.find((t) => t.id === activeTab)?.label || 'Admin';

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#E6E2D8] rounded-lg p-4 sm:p-5">
          <p className="text-xs text-[#5C4033]">Active Students</p>
          <p className="font-mono text-2xl font-semibold text-[#1E1B4B] mt-1 tabular-nums">
            {state.students.length}
          </p>
        </div>
        <div className="bg-white border border-[#E6E2D8] rounded-lg p-4 sm:p-5">
          <p className="text-xs text-[#5C4033]">Pending Intake</p>
          <p className="font-mono text-2xl font-semibold text-[#D97706] mt-1 tabular-nums">
            {pendingRequests.length}
          </p>
        </div>
        <div className="bg-white border border-[#E6E2D8] rounded-lg p-4 sm:p-5">
          <p className="text-xs text-[#5C4033]">Monthly Tuition</p>
          <p className="font-mono text-2xl font-semibold text-[#1E1B4B] mt-1 tabular-nums">
            ${activeMonthlyRevenue}
          </p>
        </div>
        <div className="bg-white border border-[#E6E2D8] rounded-lg p-4 sm:p-5">
          <p className="text-xs text-[#5C4033]">Main Backend</p>
          <p className="text-sm font-semibold text-[#1E1B4B] mt-2">
            {bootstrap.hasGoogleBackendConfig
              ? 'Google Sheet + Drive'
              : bootstrap.hasSupabaseConfig
                ? 'Supabase Cache Only'
                : 'Local Preview'}
          </p>
        </div>
      </div>

      {/* Responsive Admin Section Navigation: Mobile Selector Drawer + Desktop Bar */}
      <div className="md:hidden">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          className="w-full min-h-11 px-4 py-2.5 bg-white border border-[#E6E2D8] rounded-lg flex items-center justify-between text-xs font-semibold text-[#1E1B4B] cursor-pointer"
        >
          <span>Section: {activeTabLabel}</span>
          <ChevronDown className="w-4 h-4 text-[#F59E0B]" />
        </button>

        {mobileNavOpen && (
          <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Admin sections">
            <button
              type="button"
              aria-label="Close section menu"
              onClick={() => setMobileNavOpen(false)}
              className="fixed inset-0 bg-[#1E1B4B]/45 cursor-pointer"
            />
            <div className="fixed inset-x-0 bottom-0 bg-white border-t border-[#E6E2D8] rounded-t-xl p-4 space-y-2 shadow-2xl">
              <div className="flex items-center justify-between pb-2 border-b border-[#F3F1EC]">
                <p className="text-xs font-bold text-[#1E1B4B]">Admin Sections</p>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close"
                  className="inline-flex items-center justify-center w-9 h-9 text-[#475569]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {adminTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full min-h-11 px-3.5 py-2.5 text-start text-xs rounded-md transition-colors cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-[#1E1B4B] text-[#FAF9F6] font-semibold'
                      : 'text-[#1E293B] hover:bg-[#FAF9F6]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="hidden md:flex flex-wrap items-center gap-1 p-1 bg-[#F3F1EC] rounded-lg w-fit">
        {adminTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-10 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'bg-white text-[#1E1B4B] font-semibold shadow-xs'
                : 'text-[#475569] hover:text-[#1E1B4B]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="px-4 py-3 text-xs font-medium text-[#1E1B4B] bg-white border border-[#1E1B4B]/25 rounded-md">
          {notice}
        </div>
      )}
      {error && (
        <div className="px-4 py-3 text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
          {error}
        </div>
      )}

      {/* TAB 1: Overview & Onboarding Pipeline */}
      {activeTab === 'overview' && (
        <div className="bg-white border border-[#E6E2D8] rounded-lg overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-[#E6E2D8]">
            <h3 className="font-display text-lg font-bold text-[#1E1B4B]">
              Onboarding Pipeline (Trials · Assessments · Consultations · Scholarships)
            </h3>
            <p className="text-xs text-[#475569]">
              Every public submission from any of the 5 configurable flows lands here
            </p>
          </div>

          {state.onboardingRequests.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#475569]">
              No trial or consultation requests submitted yet. Submissions from the public website will appear here automatically.
            </div>
          ) : (
            <>
              {/* Mobile Stacked Cards */}
              <div className="md:hidden divide-y divide-[#F3F1EC]">
                {state.onboardingRequests.map((req) => (
                  <div key={req.id} className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#1E1B4B]">
                          {req.studentName} (Age {req.studentAge})
                        </p>
                        <p className="text-[#475569] capitalize">
                          {req.applicantRole}
                          {req.guardianName ? ` · ${req.guardianName}` : ''}
                        </p>
                      </div>
                      <span
                        className={`capitalize font-semibold ${
                          req.status === 'enrolled' ? 'text-[#15803D]' : 'text-[#D97706]'
                        }`}
                      >
                        {req.status.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-[#5C4033] font-medium">{ui.flowLabels[req.flowType]}</p>
                    <p className="text-[#475569] font-mono text-[11px]">
                      {req.email} · {req.whatsapp} · {req.timezone}
                    </p>
                    {req.status !== 'enrolled' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleEnrollRequest(req.id)}
                        className="w-full min-h-11 px-3.5 py-2 font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50"
                      >
                        Approve &amp; Enroll
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="bg-[#FAF9F6] border-b border-[#E6E2D8] text-[#5C4033]">
                    <tr>
                      <th className="px-6 py-3 text-start font-medium">Applicant</th>
                      <th className="px-4 py-3 text-start font-medium">Configured Flow</th>
                      <th className="px-4 py-3 text-start font-medium">Contact &amp; Timezone</th>
                      <th className="px-4 py-3 text-start font-medium">Status</th>
                      <th className="px-6 py-3 text-end font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F1EC]">
                    {state.onboardingRequests.map((req) => (
                      <tr key={req.id} className="hover:bg-[#FAF9F6]/60">
                        <td className="px-6 py-3.5">
                          <p className="font-semibold text-[#1E1B4B]">
                            {req.studentName} (Age {req.studentAge})
                          </p>
                          <p className="text-[#475569] capitalize">
                            {req.applicantRole}
                            {req.guardianName ? ` · ${req.guardianName}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-[#1E293B]">{ui.flowLabels[req.flowType]}</td>
                        <td className="px-4 py-3.5 text-[#475569]">
                          <p>{req.email}</p>
                          <p className="font-mono">
                            {req.whatsapp} · {req.timezone}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 capitalize font-semibold">
                          <span
                            className={
                              req.status === 'enrolled' ? 'text-[#15803D]' : 'text-[#D97706]'
                            }
                          >
                            {req.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-end">
                          {req.status !== 'enrolled' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleEnrollRequest(req.id)}
                              className="px-3.5 py-2 font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded cursor-pointer whitespace-nowrap disabled:opacity-50"
                            >
                              Approve &amp; Enroll
                            </button>
                          ) : (
                            <span className="text-[#475569]">Enrolled</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: Course & Package Full CRUD + 21-Language CMS */}
      {activeTab === 'cms' && (
        <div className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#F3F1EC] pb-4">
            <div>
              <h3 className="font-display text-lg font-bold text-[#1E1B4B]">
                Courses &amp; Tuition Packages Studio (Create · Edit · 21-Lang CMS · Delete)
              </h3>
              <p className="text-xs text-[#475569]">
                Build your entire academy catalog from scratch, attach optional image URLs, configure onboarding flows, and translate into 21 languages.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-[#F3F1EC] rounded-md">
                <button
                  type="button"
                  onClick={() => {
                    setCmsKind('course');
                    setShowCreatePkg(false);
                  }}
                  className={`min-h-9 px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                    cmsKind === 'course' ? 'bg-white text-[#1E1B4B] font-semibold' : 'text-[#475569]'
                  }`}
                >
                  Courses ({bootstrap.courses.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCmsKind('package');
                    setShowCreateCourse(false);
                  }}
                  className={`min-h-9 px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                    cmsKind === 'package' ? 'bg-white text-[#1E1B4B] font-semibold' : 'text-[#475569]'
                  }`}
                >
                  Packages ({bootstrap.packages.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (cmsKind === 'course') {
                    setShowCreateCourse((v) => !v);
                  } else {
                    setShowCreatePkg((v) => !v);
                  }
                }}
                className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>{cmsKind === 'course' ? 'New Course' : 'New Package'}</span>
              </button>
            </div>
          </div>

          {/* Create Course Inline Form */}
          {cmsKind === 'course' && showCreateCourse && (
            <form
              onSubmit={handleCreateCourse}
              className="p-4 sm:p-5 bg-[#FAF9F6] border border-[#E6E2D8] rounded-lg space-y-4 text-xs"
            >
              <p className="font-semibold text-[#1E1B4B]">Create New Curriculum Track (English Base)</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#5C4033] mb-1">Course Title *</label>
                  <input
                    type="text"
                    required
                    value={newCourseTitle}
                    onChange={(e) => setNewCourseTitle(e.target.value)}
                    placeholder="e.g., 1-on-1 Quran & Tajweed Mastery"
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[#5C4033] mb-1">Subtitle</label>
                  <input
                    type="text"
                    value={newCourseSubtitle}
                    onChange={(e) => setNewCourseSubtitle(e.target.value)}
                    placeholder="Short subtitle"
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[#5C4033] mb-1">Description</label>
                  <textarea
                    rows={2}
                    value={newCourseDesc}
                    onChange={(e) => setNewCourseDesc(e.target.value)}
                    placeholder="Describe curriculum outcomes and teaching method..."
                    className="w-full px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[#5C4033] mb-1">Age Group</label>
                  <input
                    type="text"
                    value={newCourseAge}
                    onChange={(e) => setNewCourseAge(e.target.value)}
                    placeholder="e.g., Ages 5–16 & Adults"
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[#5C4033] mb-1">Onboarding Flow</label>
                  <select
                    value={newCourseFlow}
                    onChange={(e) => setNewCourseFlow(e.target.value as OnboardingFlowType)}
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  >
                    {FLOW_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[#5C4033] mb-1">Focus Areas (comma-separated)</label>
                  <input
                    type="text"
                    value={newCourseFocus}
                    onChange={(e) => setNewCourseFocus(e.target.value)}
                    placeholder="Makharij, Tajweed Rules, Fluency"
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[#5C4033] mb-1">Cover Image URL (optional https://)</label>
                  <input
                    type="url"
                    value={newCourseImageUrl}
                    onChange={(e) => setNewCourseImageUrl(e.target.value)}
                    placeholder="Leave blank for clean Brand Kit typographic card"
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[#5C4033] mb-1">Stripe Payment Link (optional)</label>
                  <input
                    type="url"
                    value={newCourseStripe}
                    onChange={(e) => setNewCourseStripe(e.target.value)}
                    placeholder="https://buy.stripe.com/..."
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateCourse(false)}
                  className="min-h-10 px-4 py-2 text-[#475569] border border-[#E6E2D8] bg-white rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-10 px-4 py-2 font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50"
                >
                  Create &amp; Publish Course
                </button>
              </div>
            </form>
          )}

          {/* Create Package Inline Form */}
          {cmsKind === 'package' && showCreatePkg && (
            <form
              onSubmit={handleCreatePackage}
              className="p-4 sm:p-5 bg-[#FAF9F6] border border-[#E6E2D8] rounded-lg space-y-4 text-xs"
            >
              <p className="font-semibold text-[#1E1B4B]">Create New Tuition Package</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[#5C4033] mb-1">Package Name *</label>
                  <input
                    type="text"
                    required
                    value={newPkgName}
                    onChange={(e) => setNewPkgName(e.target.value)}
                    placeholder="e.g., Standard 1-on-1 Plan"
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[#5C4033] mb-1">Target Audience</label>
                  <input
                    type="text"
                    value={newPkgAudience}
                    onChange={(e) => setNewPkgAudience(e.target.value)}
                    placeholder="e.g., Consistent Weekly Learners"
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[#5C4033] mb-1">Monthly Fee ($ USD)</label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    required
                    value={newPkgFee}
                    onChange={(e) => setNewPkgFee(e.target.value)}
                    className="w-full min-h-11 px-3 py-2 font-mono bg-white border border-[#E6E2D8] rounded-md tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[#5C4033] mb-1">Sessions / Week</label>
                  <input
                    type="number"
                    min={1}
                    max={7}
                    value={newPkgSessions}
                    onChange={(e) => setNewPkgSessions(e.target.value)}
                    className="w-full min-h-11 px-3 py-2 font-mono bg-white border border-[#E6E2D8] rounded-md tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[#5C4033] mb-1">Minutes / Session</label>
                  <input
                    type="number"
                    min={15}
                    max={180}
                    value={newPkgMinutes}
                    onChange={(e) => setNewPkgMinutes(e.target.value)}
                    className="w-full min-h-11 px-3 py-2 font-mono bg-white border border-[#E6E2D8] rounded-md tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[#5C4033] mb-1">Onboarding Flow</label>
                  <select
                    value={newPkgFlow}
                    onChange={(e) => setNewPkgFlow(e.target.value as OnboardingFlowType)}
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  >
                    {FLOW_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[#5C4033] mb-1">Summary</label>
                  <input
                    type="text"
                    value={newPkgSummary}
                    onChange={(e) => setNewPkgSummary(e.target.value)}
                    placeholder="What is included in this monthly plan..."
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[#5C4033] mb-1">Stripe Payment Link</label>
                  <input
                    type="url"
                    value={newPkgStripe}
                    onChange={(e) => setNewPkgStripe(e.target.value)}
                    placeholder="https://buy.stripe.com/..."
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newPkgFeatured}
                    onChange={(e) => setNewPkgFeatured(e.target.checked)}
                    className="accent-[#1E1B4B]"
                  />
                  <span className="font-medium text-[#1E1B4B]">Highlight as Featured Plan</span>
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCreatePkg(false)}
                    className="min-h-10 px-4 py-2 text-[#475569] border border-[#E6E2D8] bg-white rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-10 px-4 py-2 font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50"
                  >
                    Create &amp; Publish Package
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Selector Column */}
            <div className="lg:col-span-4 space-y-2">
              <p className="text-xs font-medium text-[#5C4033]">
                {cmsKind === 'course' ? 'Saved Courses' : 'Saved Tuition Packages'}
              </p>

              {cmsKind === 'course' && bootstrap.courses.length === 0 && (
                <p className="p-4 text-xs text-[#475569] bg-[#FAF9F6] border border-[#E6E2D8] rounded-md">
                  No courses created yet. Click “New Course” above to publish your first track.
                </p>
              )}

              {cmsKind === 'package' && bootstrap.packages.length === 0 && (
                <p className="p-4 text-xs text-[#475569] bg-[#FAF9F6] border border-[#E6E2D8] rounded-md">
                  No packages created yet. Click “New Package” above to publish your first tuition plan.
                </p>
              )}

              <div className="space-y-2">
                {cmsKind === 'course'
                  ? bootstrap.courses.map((c) => {
                      const translatedCount = Object.keys(c.translations).length;
                      const selected = c.id === currentCourse?.id;
                      return (
                        <div
                          key={c.id}
                          className={`p-3 rounded-md border text-xs transition-colors flex items-start justify-between gap-2 ${
                            selected
                              ? 'bg-[#FAF9F6] border-[#1E1B4B]'
                              : 'bg-white border-[#E6E2D8] hover:border-[#1E1B4B]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCourseId(c.id);
                              setCourseDraft(null);
                            }}
                            className="flex-1 text-start cursor-pointer"
                          >
                            <p className="font-semibold text-[#1E1B4B]">{c.translations.en.title}</p>
                            <p className="mt-0.5 text-[11px] text-[#475569]">
                              {ui.flowLabels[c.onboardingFlow]} · {translatedCount}/21 langs
                              {!c.isPublished ? ' · Draft' : ''}
                            </p>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${c.translations.en.title}`}
                            onClick={() => requestDeleteCourse(c)}
                            className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })
                  : bootstrap.packages.map((p) => {
                      const translatedCount = Object.keys(p.translations).length;
                      const selected = p.id === currentPkg?.id;
                      return (
                        <div
                          key={p.id}
                          className={`p-3 rounded-md border text-xs transition-colors flex items-start justify-between gap-2 ${
                            selected
                              ? 'bg-[#FAF9F6] border-[#1E1B4B]'
                              : 'bg-white border-[#E6E2D8] hover:border-[#1E1B4B]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPkgId(p.id);
                              setPkgDraft(null);
                            }}
                            className="flex-1 text-start cursor-pointer"
                          >
                            <p className="font-semibold text-[#1E1B4B]">
                              {p.translations.en.name} (${p.monthlyFeeUsd}/mo)
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#475569]">
                              {ui.flowLabels[p.onboardingFlow]} · {translatedCount}/21 langs
                            </p>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${p.translations.en.name}`}
                            onClick={() => requestDeletePackage(p)}
                            className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
              </div>
            </div>

            {/* Flow & 21-Language Editor Column */}
            <div className="lg:col-span-8 space-y-5">
              {cmsKind === 'course' && currentCourse && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md text-xs">
                    <div>
                      <label className="block font-semibold text-[#1E1B4B] mb-1">
                        Onboarding Workflow Mode
                      </label>
                      <select
                        value={currentCourse.onboardingFlow}
                        onChange={(e) =>
                          setCourseDraft({
                            ...currentCourse,
                            onboardingFlow: e.target.value as OnboardingFlowType,
                          })
                        }
                        className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                      >
                        {FLOW_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-[#1E1B4B] mb-1">
                        Stripe Payment Link (optional)
                      </label>
                      <input
                        type="url"
                        value={currentCourse.flowConfig.stripePaymentLink || ''}
                        onChange={(e) =>
                          setCourseDraft({
                            ...currentCourse,
                            flowConfig: {
                              ...currentCourse.flowConfig,
                              stripePaymentLink: e.target.value,
                            },
                          })
                        }
                        placeholder="https://buy.stripe.com/..."
                        className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#1E1B4B] mb-1">
                        Optional Cover Image URL
                      </label>
                      <input
                        type="url"
                        value={currentCourse.imageUrl || ''}
                        onChange={(e) =>
                          setCourseDraft({
                            ...currentCourse,
                            imageUrl: e.target.value,
                          })
                        }
                        placeholder="https://... (leave empty for no photo)"
                        className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                      />
                    </div>
                    <div className="flex items-end pb-2">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={currentCourse.isPublished}
                          onChange={(e) =>
                            setCourseDraft({
                              ...currentCourse,
                              isPublished: e.target.checked,
                            })
                          }
                          className="accent-[#1E1B4B]"
                        />
                        <span className="font-semibold text-[#1E1B4B]">Published on Public Site</span>
                      </label>
                    </div>
                  </div>

                  {/* 21-Language Version Selector */}
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[#1E1B4B] inline-flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5 text-[#F59E0B]" />
                        <span>Language Version (blank fields display English)</span>
                      </label>
                      <select
                        value={editLang}
                        onChange={(e) => setEditLang(e.target.value as LanguageCode)}
                        className="min-h-10 px-3 py-1.5 text-xs bg-white border border-[#E6E2D8] rounded-md"
                      >
                        {LANGUAGES.map((l) => {
                          const hasTrans = Boolean(currentCourse.translations[l.code]?.title);
                          return (
                            <option key={l.code} value={l.code}>
                              {l.nativeName} ({l.name}) {l.dir === 'rtl' ? '[RTL]' : ''} —{' '}
                              {hasTrans ? 'Published' : 'Default English'}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block text-[#5C4033] mb-1">
                          Title ({editLang.toUpperCase()})
                        </label>
                        <input
                          type="text"
                          value={currentCourse.translations[editLang]?.title || ''}
                          onChange={(e) => updateCourseTranslationField('title', e.target.value)}
                          placeholder={currentCourse.translations.en.title}
                          className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-[#5C4033] mb-1">
                          Subtitle ({editLang.toUpperCase()})
                        </label>
                        <input
                          type="text"
                          value={currentCourse.translations[editLang]?.subtitle || ''}
                          onChange={(e) => updateCourseTranslationField('subtitle', e.target.value)}
                          placeholder={currentCourse.translations.en.subtitle}
                          className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[#5C4033] mb-1">
                          Description ({editLang.toUpperCase()})
                        </label>
                        <textarea
                          rows={2}
                          value={currentCourse.translations[editLang]?.description || ''}
                          onChange={(e) => updateCourseTranslationField('description', e.target.value)}
                          placeholder={currentCourse.translations.en.description}
                          className="w-full px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-[#5C4033] mb-1">Age Group Label</label>
                        <input
                          type="text"
                          value={currentCourse.translations[editLang]?.ageGroup || ''}
                          onChange={(e) => updateCourseTranslationField('ageGroup', e.target.value)}
                          placeholder={currentCourse.translations.en.ageGroup}
                          className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-[#5C4033] mb-1">Custom Button Label</label>
                        <input
                          type="text"
                          value={currentCourse.translations[editLang]?.ctaLabel || ''}
                          onChange={(e) => updateCourseTranslationField('ctaLabel', e.target.value)}
                          placeholder={ui.flowCtas[currentCourse.onboardingFlow]}
                          className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleSaveCourse}
                        className="inline-flex items-center gap-2 min-h-11 px-5 py-2 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5 text-[#F59E0B]" />
                        <span>{busy ? 'Publishing...' : 'Save Course Changes'}</span>
                      </button>
                    </div>
                  </div>
                </>
              )}

              {cmsKind === 'package' && currentPkg && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md text-xs">
                    <div>
                      <label className="block font-semibold text-[#1E1B4B] mb-1">Monthly Fee ($)</label>
                      <input
                        type="number"
                        min={0}
                        max={5000}
                        value={currentPkg.monthlyFeeUsd}
                        onChange={(e) =>
                          setPkgDraft({ ...currentPkg, monthlyFeeUsd: Number(e.target.value) })
                        }
                        className="w-full min-h-11 px-3 py-2 font-mono bg-white border border-[#E6E2D8] rounded-md tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#1E1B4B] mb-1">Sessions / Week</label>
                      <input
                        type="number"
                        min={1}
                        max={7}
                        value={currentPkg.sessionsPerWeek}
                        onChange={(e) =>
                          setPkgDraft({ ...currentPkg, sessionsPerWeek: Number(e.target.value) })
                        }
                        className="w-full min-h-11 px-3 py-2 font-mono bg-white border border-[#E6E2D8] rounded-md tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#1E1B4B] mb-1">Minutes / Session</label>
                      <input
                        type="number"
                        min={15}
                        max={180}
                        value={currentPkg.minutesPerSession}
                        onChange={(e) =>
                          setPkgDraft({ ...currentPkg, minutesPerSession: Number(e.target.value) })
                        }
                        className="w-full min-h-11 px-3 py-2 font-mono bg-white border border-[#E6E2D8] rounded-md tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#1E1B4B] mb-1">
                        Onboarding Workflow
                      </label>
                      <select
                        value={currentPkg.onboardingFlow}
                        onChange={(e) =>
                          setPkgDraft({
                            ...currentPkg,
                            onboardingFlow: e.target.value as OnboardingFlowType,
                          })
                        }
                        className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                      >
                        {FLOW_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-[#1E1B4B] mb-1">
                        Stripe Payment Link
                      </label>
                      <input
                        type="url"
                        value={currentPkg.flowConfig.stripePaymentLink || ''}
                        onChange={(e) =>
                          setPkgDraft({
                            ...currentPkg,
                            flowConfig: {
                              ...currentPkg.flowConfig,
                              stripePaymentLink: e.target.value,
                            },
                          })
                        }
                        placeholder="https://buy.stripe.com/..."
                        className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-3 flex flex-wrap gap-6 pt-1">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={currentPkg.featured}
                          onChange={(e) =>
                            setPkgDraft({ ...currentPkg, featured: e.target.checked })
                          }
                          className="accent-[#1E1B4B]"
                        />
                        <span className="font-semibold text-[#1E1B4B]">Featured Plan</span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={currentPkg.isPublished}
                          onChange={(e) =>
                            setPkgDraft({ ...currentPkg, isPublished: e.target.checked })
                          }
                          className="accent-[#1E1B4B]"
                        />
                        <span className="font-semibold text-[#1E1B4B]">Published on Public Site</span>
                      </label>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[#1E1B4B]">
                        Package Language Version (blank falls back to English)
                      </label>
                      <select
                        value={editLang}
                        onChange={(e) => setEditLang(e.target.value as LanguageCode)}
                        className="min-h-10 px-3 py-1.5 text-xs bg-white border border-[#E6E2D8] rounded-md"
                      >
                        {LANGUAGES.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.nativeName} ({l.name})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block text-[#5C4033] mb-1">Package Name</label>
                        <input
                          type="text"
                          value={currentPkg.translations[editLang]?.name || ''}
                          onChange={(e) => updatePkgTranslationField('name', e.target.value)}
                          placeholder={currentPkg.translations.en.name}
                          className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-[#5C4033] mb-1">Target Audience</label>
                        <input
                          type="text"
                          value={currentPkg.translations[editLang]?.audience || ''}
                          onChange={(e) => updatePkgTranslationField('audience', e.target.value)}
                          placeholder={currentPkg.translations.en.audience}
                          className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[#5C4033] mb-1">Summary</label>
                        <textarea
                          rows={2}
                          value={currentPkg.translations[editLang]?.summary || ''}
                          onChange={(e) => updatePkgTranslationField('summary', e.target.value)}
                          placeholder={currentPkg.translations.en.summary}
                          className="w-full px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleSavePackage}
                        className="inline-flex items-center gap-2 min-h-11 px-5 py-2 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5 text-[#F59E0B]" />
                        <span>{busy ? 'Saving...' : 'Save Package Changes'}</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Site Settings & Institutional Roadmap Editor */}
      {activeTab === 'site' && (
        <form
          onSubmit={handleSaveSiteSettings}
          className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-6 text-xs"
        >
          <div className="border-b border-[#F3F1EC] pb-4">
            <h3 className="font-display text-lg font-bold text-[#1E1B4B] flex items-center gap-2">
              <LayoutTemplate className="w-4 h-4 text-[#F59E0B]" />
              <span>Homepage Settings, Pillars &amp; Institutional Roadmap</span>
            </h3>
            <p className="text-xs text-[#475569] mt-1">
              Customize public headlines, key metrics, roadmap milestones, footer tagline, and contact info without touching code. Blank headline fields automatically use translated defaults.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-[#1E1B4B] mb-1">Brand Display Name</label>
              <input
                type="text"
                value={siteDraft.brandName}
                onChange={(e) => setSiteDraft({ ...siteDraft, brandName: e.target.value })}
                placeholder="Tazdeed"
                className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1E1B4B] mb-1">Hero Kicker (optional override)</label>
              <input
                type="text"
                value={siteDraft.heroKicker}
                onChange={(e) => setSiteDraft({ ...siteDraft, heroKicker: e.target.value })}
                placeholder="Leave blank for automatic 21-language translation"
                className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-[#1E1B4B] mb-1">Hero Headline (optional override)</label>
              <input
                type="text"
                value={siteDraft.heroTitle}
                onChange={(e) => setSiteDraft({ ...siteDraft, heroTitle: e.target.value })}
                placeholder="Leave blank for translated default headline"
                className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-[#1E1B4B] mb-1">Hero Subtitle (optional override)</label>
              <textarea
                rows={2}
                value={siteDraft.heroSubtitle}
                onChange={(e) => setSiteDraft({ ...siteDraft, heroSubtitle: e.target.value })}
                placeholder="Leave blank for translated default subtitle"
                className="w-full px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1E1B4B] mb-1">Contact Email (public footer)</label>
              <input
                type="email"
                value={siteDraft.contactEmail || ''}
                onChange={(e) => setSiteDraft({ ...siteDraft, contactEmail: e.target.value })}
                placeholder="contact@tazdeed.com"
                className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1E1B4B] mb-1">Contact WhatsApp (public footer)</label>
              <input
                type="text"
                value={siteDraft.contactWhatsapp || ''}
                onChange={(e) => setSiteDraft({ ...siteDraft, contactWhatsapp: e.target.value })}
                placeholder="+880 / +44 / +1..."
                className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-[#1E1B4B] mb-1">Footer Tagline (optional override)</label>
              <input
                type="text"
                value={siteDraft.footerTagline}
                onChange={(e) => setSiteDraft({ ...siteDraft, footerTagline: e.target.value })}
                placeholder="Tazdeed · Private 1-on-1 Quran & Islamic Education Worldwide"
                className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
              />
            </div>
          </div>

          {/* Hero Pillars Editor */}
          <div className="pt-4 border-t border-[#F3F1EC] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-[#1E1B4B]">Hero Pillars (up to 3 highlights)</p>
                <p className="text-[#475569]">When empty, the hero automatically shows live database counts.</p>
              </div>
              <button
                type="button"
                disabled={siteDraft.heroPillars.length >= 3}
                onClick={() =>
                  setSiteDraft({
                    ...siteDraft,
                    heroPillars: [...siteDraft.heroPillars, { value: '', label: '' }],
                  })
                }
                className="inline-flex items-center gap-1 min-h-9 px-3 py-1.5 font-semibold text-[#1E1B4B] bg-[#FAF9F6] border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>Add Pillar</span>
              </button>
            </div>
            <div className="space-y-2">
              {siteDraft.heroPillars.map((pillar, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={pillar.value}
                    onChange={(e) => {
                      const next = [...siteDraft.heroPillars];
                      next[idx] = { ...next[idx], value: e.target.value };
                      setSiteDraft({ ...siteDraft, heroPillars: next });
                    }}
                    placeholder="Value (e.g., 1-on-1)"
                    className="sm:col-span-4 min-h-10 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md font-mono"
                  />
                  <input
                    type="text"
                    value={pillar.label}
                    onChange={(e) => {
                      const next = [...siteDraft.heroPillars];
                      next[idx] = { ...next[idx], label: e.target.value };
                      setSiteDraft({ ...siteDraft, heroPillars: next });
                    }}
                    placeholder="Label (e.g., Private live classes)"
                    className="sm:col-span-7 min-h-10 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                  <button
                    type="button"
                    aria-label="Remove pillar"
                    onClick={() =>
                      setSiteDraft({
                        ...siteDraft,
                        heroPillars: siteDraft.heroPillars.filter((_, i) => i !== idx),
                      })
                    }
                    className="sm:col-span-1 min-h-10 inline-flex items-center justify-center text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Roadmap Steps Editor */}
          <div className="pt-4 border-t border-[#F3F1EC] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-[#1E1B4B]">Institutional Roadmap Milestones</p>
                <p className="text-[#475569]">Add your academy&apos;s real stages and milestones.</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setSiteDraft({
                    ...siteDraft,
                    roadmapSteps: [
                      ...siteDraft.roadmapSteps,
                      {
                        id: `step-${Date.now()}`,
                        numberLabel: `${String(siteDraft.roadmapSteps.length + 1).padStart(2, '0')}.`,
                        title: '',
                        description: '',
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 min-h-9 px-3 py-1.5 font-semibold text-[#1E1B4B] bg-[#FAF9F6] border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>Add Milestone</span>
              </button>
            </div>
            <div className="space-y-3">
              {siteDraft.roadmapSteps.map((step, idx) => (
                <div
                  key={step.id || idx}
                  className="p-3.5 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start"
                >
                  <input
                    type="text"
                    value={step.numberLabel}
                    onChange={(e) => {
                      const next = [...siteDraft.roadmapSteps];
                      next[idx] = { ...next[idx], numberLabel: e.target.value };
                      setSiteDraft({ ...siteDraft, roadmapSteps: next });
                    }}
                    placeholder="01."
                    className="sm:col-span-2 min-h-10 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md font-mono"
                  />
                  <input
                    type="text"
                    value={step.title}
                    onChange={(e) => {
                      const next = [...siteDraft.roadmapSteps];
                      next[idx] = { ...next[idx], title: e.target.value };
                      setSiteDraft({ ...siteDraft, roadmapSteps: next });
                    }}
                    placeholder="Milestone title"
                    className="sm:col-span-4 min-h-10 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                  <input
                    type="text"
                    value={step.description}
                    onChange={(e) => {
                      const next = [...siteDraft.roadmapSteps];
                      next[idx] = { ...next[idx], description: e.target.value };
                      setSiteDraft({ ...siteDraft, roadmapSteps: next });
                    }}
                    placeholder="Milestone description"
                    className="sm:col-span-5 min-h-10 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                  <button
                    type="button"
                    aria-label="Remove milestone"
                    onClick={() =>
                      setSiteDraft({
                        ...siteDraft,
                        roadmapSteps: siteDraft.roadmapSteps.filter((_, i) => i !== idx),
                      })
                    }
                    className="sm:col-span-1 min-h-10 inline-flex items-center justify-center text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-[#F3F1EC]">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 min-h-11 px-5 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4 text-[#F59E0B]" />
              <span>{busy ? 'Saving...' : 'Save Site Settings & Roadmap'}</span>
            </button>
          </div>
        </form>
      )}

      {/* TAB 4: Teachers Full CRUD & Guardian-Student Family Linking */}
      {activeTab === 'people' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-5">
            <div>
              <h3 className="font-display text-lg font-bold text-[#1E1B4B]">
                Guardian ↔ Student Family Links
              </h3>
              <p className="text-xs text-[#475569]">
                Guardians can add children themselves, and Admins can manually link or unlink any accounts here.
              </p>
            </div>

            {state.guardians.length === 0 || state.students.length === 0 ? (
              <p className="text-xs text-[#475569] bg-[#FAF9F6] border border-[#E6E2D8] rounded-md p-4">
                At least one Guardian and one Student are needed to create a manual family link.
              </p>
            ) : (
              <form onSubmit={handleLinkFamily} className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                <div>
                  <label className="block text-xs text-[#5C4033] mb-1">Guardian</label>
                  <select
                    value={linkGuardianId}
                    onChange={(e) => setLinkGuardianId(e.target.value)}
                    className="w-full min-h-11 px-2.5 py-2 text-xs bg-[#FAF9F6] border border-[#E6E2D8] rounded-md"
                  >
                    {state.guardians.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#5C4033] mb-1">Student</label>
                  <select
                    value={linkStudentId}
                    onChange={(e) => setLinkStudentId(e.target.value)}
                    className="w-full min-h-11 px-2.5 py-2 text-xs bg-[#FAF9F6] border border-[#E6E2D8] rounded-md"
                  >
                    {state.students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3 py-2 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <span>Link</span>
                </button>
              </form>
            )}

            <div className="divide-y divide-[#F3F1EC] text-xs pt-2">
              {state.links.map((lnk) => {
                const g = state.guardians.find((x) => x.id === lnk.guardianId);
                const s = state.students.find((x) => x.id === lnk.studentId);
                const label = `${g?.fullName || lnk.guardianId} ↔ ${s?.fullName || lnk.studentId}`;
                return (
                  <div key={lnk.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-[#1E1B4B]">{label}</p>
                      <p className="text-[#475569]">Linked via {lnk.linkedBy.replace('_', ' ')}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => requestUnlink(lnk.id, label)}
                      className="inline-flex items-center gap-1 min-h-9 px-2 text-[#B91C1C] hover:underline cursor-pointer"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                      <span>Unlink</span>
                    </button>
                  </div>
                );
              })}
              {state.links.length === 0 && (
                <p className="py-3 text-[#475569]">No family links created yet.</p>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-bold text-[#1E1B4B]">
                  {editingTeacherId ? 'Edit Instructor Profile' : 'Add New Instructor'}
                </h3>
                <p className="text-xs text-[#475569]">
                  Manage faculty profiles displayed on the public website and Teacher Portal.
                </p>
              </div>
              {editingTeacherId && (
                <button
                  type="button"
                  onClick={resetTeacherForm}
                  className="text-xs text-[#475569] hover:text-[#1E1B4B] cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <form onSubmit={handleSaveTeacher} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#5C4033] mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={newTeacherName}
                    onChange={(e) => setNewTeacherName(e.target.value)}
                    placeholder="Instructor full name"
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[#5C4033] mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    value={newTeacherEmail}
                    onChange={(e) => setNewTeacherEmail(e.target.value)}
                    placeholder="instructor@tazdeed.com"
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[#5C4033] mb-1">Role Title</label>
                  <input
                    type="text"
                    value={newTeacherRole}
                    onChange={(e) => setNewTeacherRole(e.target.value)}
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[#5C4033] mb-1">Timezone</label>
                  <input
                    type="text"
                    value={newTeacherTimezone}
                    onChange={(e) => setNewTeacherTimezone(e.target.value)}
                    placeholder="Asia/Dhaka or UTC"
                    className="w-full min-h-11 px-3 py-2 font-mono bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[#5C4033] mb-1">Languages (comma-separated)</label>
                  <input
                    type="text"
                    value={newTeacherLanguages}
                    onChange={(e) => setNewTeacherLanguages(e.target.value)}
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[#5C4033] mb-1">Specialties (comma-separated)</label>
                  <input
                    type="text"
                    value={newTeacherSpecialties}
                    onChange={(e) => setNewTeacherSpecialties(e.target.value)}
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[#5C4033] mb-1">Bio</label>
                  <textarea
                    rows={2}
                    value={newTeacherBio}
                    onChange={(e) => setNewTeacherBio(e.target.value)}
                    placeholder="Brief teaching background and methodology..."
                    className="w-full px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[#5C4033] mb-1">
                    Optional Portrait URL (leave blank for monogram crest)
                  </label>
                  <input
                    type="url"
                    value={newTeacherAvatarUrl}
                    onChange={(e) => setNewTeacherAvatarUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-11 px-3 py-2 bg-white border border-[#E6E2D8] rounded-md"
                  />
                </div>
                {!editingTeacherId && (
                  <div className="sm:col-span-2">
                    <label className="block text-[#5C4033] mb-1">
                      Initial Teacher Portal Password (optional, min 8 chars)
                    </label>
                    <input
                      type="text"
                      minLength={8}
                      value={newTeacherPassword}
                      onChange={(e) => setNewTeacherPassword(e.target.value)}
                      placeholder="Set initial login password or leave blank to configure later in Security"
                      className="w-full min-h-11 px-3 py-2 font-mono bg-white border border-[#E6E2D8] rounded-md"
                    />
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newTeacherHafiz}
                    onChange={(e) => setNewTeacherHafiz(e.target.checked)}
                    className="accent-[#1E1B4B]"
                  />
                  <span className="text-[#1E1B4B] font-medium">Certified Hafiz of the Quran</span>
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 min-h-11 px-4 py-2 font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50"
                >
                  {editingTeacherId ? (
                    <Save className="w-3.5 h-3.5 text-[#F59E0B]" />
                  ) : (
                    <Plus className="w-3.5 h-3.5 text-[#F59E0B]" />
                  )}
                  <span>{editingTeacherId ? 'Update Instructor' : 'Add Instructor'}</span>
                </button>
              </div>
            </form>

            {/* Existing Teachers List */}
            <div className="pt-4 border-t border-[#F3F1EC] space-y-2">
              <p className="text-xs font-semibold text-[#1E1B4B]">
                Directory ({bootstrap.teachers.length})
              </p>
              {bootstrap.teachers.length === 0 ? (
                <p className="text-xs text-[#475569]">No instructors added yet.</p>
              ) : (
                <div className="divide-y divide-[#F3F1EC] text-xs">
                  {bootstrap.teachers.map((t) => (
                    <div key={t.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#1E1B4B] truncate">{t.name}</p>
                        <p className="text-[#475569] truncate">
                          {t.email} · {t.translations.en.roleTitle}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditTeacher(t)}
                          aria-label={`Edit ${t.name}`}
                          className="p-2 text-[#1E1B4B] hover:bg-[#FAF9F6] rounded cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => requestDeleteTeacher(t)}
                          aria-label={`Delete ${t.name}`}
                          className="p-2 text-[#B91C1C] hover:bg-[#FEF2F2] rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Main Backend (Google Sheet + Drive) & Supabase Fast Public Cache */}
      {activeTab === 'sync' && (
        <div className="space-y-6">
          {/* Dual-Tier Architecture Status & One-Click Public Cache Publish */}
          <div className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <h3 className="font-display text-lg font-bold text-[#1E1B4B] flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-[#F59E0B]" />
                  <span>Main Backend (Google Sheet + Drive) &amp; Fast Public Cache (Supabase)</span>
                </h3>
                <p className="text-xs text-[#475569] leading-relaxed">
                  All private records (Students, Guardians, Payments, Homework, Reports, Passwords) and master files live exclusively in Google Sheet &amp; Google Drive. Only the 4 public catalog tables (Courses, Packages, Teachers, Site Settings) and public images are cached in Supabase for instant global homepage speed.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleTestGoogleBackend()}
                  className="inline-flex items-center gap-2 min-h-11 px-4 py-2.5 text-xs font-semibold text-[#1E1B4B] bg-[#FAF9F6] border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-[#1E1B4B] ${busy ? 'animate-spin' : ''}`} />
                  <span>Test Google Backend</span>
                </button>
                <button
                  type="button"
                  disabled={busy || !bootstrap.hasSupabaseConfig}
                  onClick={() => void handlePublishPublicCache()}
                  className="inline-flex items-center gap-2 min-h-11 px-4 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-[#F59E0B] ${busy ? 'animate-spin' : ''}`} />
                  <span>Publish Public Cache → Supabase</span>
                </button>
              </div>
            </div>

            {backendHealth && (
              <div
                className={`p-3.5 rounded-md border text-xs ${
                  backendHealth.ok
                    ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
                    : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                }`}
              >
                <span className="font-mono font-semibold me-2">[{backendHealth.code}]</span>
                <span>{backendHealth.message}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md space-y-1">
                <p className="font-semibold text-[#1E1B4B]">
                  1. Main Backend (Google Sheet + Drive via Apps Script)
                </p>
                <p className="font-mono text-[11px] text-[#5C4033]">
                  {bootstrap.hasGoogleBackendConfig
                    ? 'Connected (14 Master Tabs + Drive Folders)'
                    : 'Not Connected Yet — Set APPS_SCRIPT_WEBAPP_URL & APPS_SCRIPT_SECRET in Vercel'}
                </p>
              </div>
              <div className="p-3.5 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md space-y-1">
                <p className="font-semibold text-[#1E1B4B]">
                  2. Fast Public Cache (Supabase 4 Public Tables + CDN)
                </p>
                <p className="font-mono text-[11px] text-[#5C4033]">
                  {bootstrap.hasSupabaseConfig
                    ? 'Connected (Courses · Packages · Teachers · Site Settings · tazdeed-media)'
                    : 'Not Connected Yet — Set SUPABASE_URL & SUPABASE_SECRET_KEY in Vercel'}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F3F1EC] pb-4">
              <div className="space-y-1">
                <h3 className="font-display text-lg font-bold text-[#1E1B4B] flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#F59E0B]" />
                  <span>Google Workspace Connection (Sheets · Calendar · Meet · Drive)</span>
                </h3>
                <p className="text-xs text-[#475569]">
                  Sign in with your Google account to run real Two-Way Sync with Google Sheets, schedule Google Meet classes, and archive reports in Google Drive.
                </p>
              </div>

              {googleToken ? (
                <div className="flex items-center gap-3 text-xs">
                  <span className="text-[#1E1B4B] font-medium">Connected: {googleEmail}</span>
                  <button
                    type="button"
                    onClick={onGoogleSignOut}
                    className="min-h-10 px-3 py-1.5 border border-[#E6E2D8] rounded-md hover:border-[#B91C1C] text-[#475569] cursor-pointer"
                  >
                    Disconnect
                  </button>
                </div>
              ) : (
                <GoogleSignInButton onClick={onGoogleSignIn} label="Sign in with Google" />
              )}
            </div>

            {!googleToken ? (
              <div className="p-6 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md text-center space-y-2">
                <p className="text-sm font-semibold text-[#1E1B4B]">
                  Connect Google Workspace to unlock live Sheets Two-Way Sync, Calendar + Meet, and Drive Backups
                </p>
                <p className="text-xs text-[#475569] max-w-xl mx-auto">
                  Your access token stays strictly in browser memory during this session and is never stored in localStorage. Every write operation asks for your confirmation first.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Sheets Two-Way Sync */}
                <div className="lg:col-span-7 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#1E1B4B] mb-1">
                      Master Google Spreadsheet ID
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={spreadsheetId}
                        onChange={(e) => setSpreadsheetId(e.target.value)}
                        placeholder="Paste existing Spreadsheet ID or create a new workbook"
                        className="flex-1 min-w-[200px] min-h-11 px-3 py-2 text-xs font-mono bg-[#FAF9F6] border border-[#E6E2D8] rounded-md"
                      />
                      <button
                        type="button"
                        onClick={requestCreateMasterSheet}
                        className="min-h-11 px-3.5 py-2 text-xs font-medium text-[#1E1B4B] border border-[#E6E2D8] bg-white hover:border-[#1E1B4B] rounded-md cursor-pointer whitespace-nowrap"
                      >
                        Create New Workbook
                      </button>
                    </div>
                    {spreadsheetId && (
                      <a
                        href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/edit`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-[#1E1B4B] hover:underline mt-1.5"
                      >
                        <span>Open in Google Sheets</span>
                        <ExternalLink className="w-3 h-3 text-[#F59E0B]" />
                      </a>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={requestPushToSheets}
                      className="inline-flex items-center gap-2 min-h-11 px-4 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer"
                    >
                      <ArrowUpFromLine className="w-3.5 h-3.5 text-[#F59E0B]" />
                      <span>Push to Google Sheets</span>
                    </button>
                    <button
                      type="button"
                      onClick={requestPullFromSheets}
                      className="inline-flex items-center gap-2 min-h-11 px-4 py-2.5 text-xs font-semibold text-[#1E1B4B] bg-[#FAF9F6] border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer"
                    >
                      <ArrowDownToLine className="w-3.5 h-3.5 text-[#1E1B4B]" />
                      <span>Pull from Google Sheets</span>
                    </button>
                    <button
                      type="button"
                      onClick={requestDriveBackup}
                      className="inline-flex items-center gap-2 min-h-11 px-4 py-2.5 text-xs font-semibold text-[#1E1B4B] bg-[#FAF9F6] border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer"
                    >
                      <FolderArchive className="w-3.5 h-3.5 text-[#1E1B4B]" />
                      <span>Backup Reports to Drive</span>
                    </button>
                  </div>
                </div>

                {/* Live Calendar + Google Meet Event */}
                <div className="lg:col-span-5 p-4 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md space-y-3 text-xs">
                  <p className="font-semibold text-[#1E1B4B] flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#F59E0B]" />
                    <span>Schedule Live Calendar + Google Meet Class</span>
                  </p>
                  {state.students.length === 0 ? (
                    <p className="text-[#475569]">Enroll a student first to schedule a Google Meet event.</p>
                  ) : (
                    <>
                      <div>
                        <label className="block text-[#5C4033] mb-1">Student</label>
                        <select
                          value={calStudentId}
                          onChange={(e) => setCalStudentId(e.target.value)}
                          className="w-full min-h-10 px-2.5 py-1.5 bg-white border border-[#E6E2D8] rounded"
                        >
                          {state.students.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.fullName}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[#5C4033] mb-1">Date &amp; Time (UTC)</label>
                        <input
                          type="datetime-local"
                          value={calStartIso}
                          onChange={(e) => setCalStartIso(e.target.value)}
                          className="w-full min-h-10 px-2.5 py-1.5 font-mono bg-white border border-[#E6E2D8] rounded"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={requestCreateCalendarMeet}
                        className="w-full min-h-11 py-2 font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded cursor-pointer"
                      >
                        Create Calendar Event &amp; Meet Link
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Sync Audit History */}
          <div className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-3">
            <h4 className="font-display text-base font-bold text-[#1E1B4B] flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-[#F59E0B]" />
              <span>Dual-Database Sync Audit Log</span>
            </h4>
            {state.syncLogs.length === 0 ? (
              <p className="text-xs text-[#475569]">
                No sync operations executed in this session yet. Connect Google Workspace above to run your first two-way sync or Drive backup.
              </p>
            ) : (
              <div className="divide-y divide-[#F3F1EC] text-xs">
                {state.syncLogs.map((log) => (
                  <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-[#1E1B4B] font-semibold">
                        {log.direction.replace(/_/g, ' ')}
                      </span>
                      <span className="mx-2 text-[#F59E0B]">·</span>
                      <span className="text-[#1E293B]">{log.summary}</span>
                    </div>
                    <span className="font-mono text-[#475569] tabular-nums">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: Security & Passwords */}
      {activeTab === 'security' && (
        <AdminSecurityTab
          token={token}
          adminEmail={adminEmail}
          teachers={bootstrap.teachers}
          students={state.students}
          guardians={state.guardians}
        />
      )}

      {/* TAB 6: One-Click Setup & Official Brand Kit */}
      {activeTab === 'setup' && (
        <AdminSetupHub
          dataSource={bootstrap.dataSource}
          hasGoogleBackendConfig={bootstrap.hasGoogleBackendConfig}
          hasSupabaseConfig={bootstrap.hasSupabaseConfig}
        />
      )}

      {/* Mandatory User Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(confirmState?.open)}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        details={confirmState?.details}
        confirmLabel={confirmState?.confirmLabel}
        destructive={confirmState?.destructive}
        busy={busy}
        onCancel={() => setConfirmState(null)}
        onConfirm={async () => {
          if (!confirmState) return;
          clearAlerts();
          setBusy(true);
          try {
            await confirmState.action();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Operation failed.');
          } finally {
            setBusy(false);
            setConfirmState(null);
          }
        }}
      />
    </div>
  );
}
