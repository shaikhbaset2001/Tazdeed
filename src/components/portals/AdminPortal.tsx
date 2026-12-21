import { useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Calendar,
  Database,
  ExternalLink,
  FolderArchive,
  Globe,
  Link2,
  Plus,
  RefreshCw,
  Save,
  Unlink,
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
  TuitionPackage,
} from '../../types/tazdeed';
import { ConfirmDialog } from '../ConfirmDialog';
import { GoogleSignInButton } from '../GoogleSignInButton';
import { AdminSetupHub } from './AdminSetupHub';

interface AdminPortalProps {
  token: string;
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

const FLOW_OPTIONS: Array<{ value: OnboardingFlowType; label: string }> = [
  { value: 'trial_then_subscribe', label: 'Free Trial Booking → Monthly Payment & Enrollment' },
  { value: 'direct_checkout', label: 'Direct Stripe Payment Link / Checkout → Scheduling' },
  { value: 'inquiry_consultation', label: 'Inquiry / Consultation → Custom Quote & Enrollment' },
  { value: 'assessment_then_trial', label: 'Quick Level Assessment → Free Trial → Enrollment' },
  { value: 'free_scholarship', label: 'Free / Scholarship Enrollment (No Payment)' },
];

export function AdminPortal({
  token,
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
  const [activeTab, setActiveTab] = useState<'overview' | 'cms' | 'people' | 'sync' | 'setup'>('overview');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Course & Package 21-Language CMS Editor state
  const [cmsKind, setCmsKind] = useState<'course' | 'package'>('course');
  const [selectedCourseId, setSelectedCourseId] = useState(bootstrap.courses[0]?.id || '');
  const [selectedPkgId, setSelectedPkgId] = useState(bootstrap.packages[0]?.id || '');
  const [editLang, setEditLang] = useState<LanguageCode>('bn');

  const activeCourse =
    bootstrap.courses.find((c) => c.id === selectedCourseId) || bootstrap.courses[0];
  const activePkg =
    bootstrap.packages.find((p) => p.id === selectedPkgId) || bootstrap.packages[0];

  const [courseDraft, setCourseDraft] = useState<Course | null>(null);
  const [pkgDraft, setPkgDraft] = useState<TuitionPackage | null>(null);

  const currentCourse = courseDraft?.id === activeCourse?.id ? courseDraft : activeCourse;
  const currentPkg = pkgDraft?.id === activePkg?.id ? pkgDraft : activePkg;

  // People & Family Linking state
  const [linkGuardianId, setLinkGuardianId] = useState(state.guardians[0]?.id || '');
  const [linkStudentId, setLinkStudentId] = useState(state.students[0]?.id || '');
  const [newTeacherName, setNewTeacherName] = useState('');
  const [newTeacherEmail, setNewTeacherEmail] = useState('');
  const [newTeacherRole, setNewTeacherRole] = useState('Quran & Tajweed Instructor');
  const [newTeacherHafiz, setNewTeacherHafiz] = useState(true);

  // Dual-DB Google Sheets / Drive / Calendar Sync state
  const [spreadsheetId, setSpreadsheetId] = useState(bootstrap.defaultSpreadsheetId || '');
  const [calStudentId, setCalStudentId] = useState(state.students[0]?.id || '');
  const [calStartIso, setCalStartIso] = useState(() => {
    const d = new Date(Date.now() + 86400000);
    d.setMinutes(0, 0, 0);
    return d.toISOString().slice(0, 16);
  });

  // Confirmation modal state (mandatory before any Google Workspace mutation or unlink)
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

  const handleSaveCourse = async () => {
    if (!currentCourse) return;
    clearAlerts();
    setBusy(true);
    try {
      await tazdeedApi.updateCourse(token, currentCourse.id, {
        onboardingFlow: currentCourse.onboardingFlow,
        isPublished: currentCourse.isPublished,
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

  const handleSavePackage = async () => {
    if (!currentPkg) return;
    clearAlerts();
    setBusy(true);
    try {
      await tazdeedApi.updatePackage(token, currentPkg.id, {
        monthlyFeeUsd: currentPkg.monthlyFeeUsd,
        sessionsPerWeek: currentPkg.sessionsPerWeek,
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

  const handleAddTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeacherName.trim() || !newTeacherEmail.trim()) return;
    clearAlerts();
    setBusy(true);
    try {
      await tazdeedApi.createTeacher(token, {
        name: newTeacherName.trim(),
        email: newTeacherEmail.trim(),
        roleTitle: newTeacherRole.trim(),
        bio: 'Dedicated 1-on-1 Quran and Islamic Studies mentor at Tazdeed Academy.',
        isHafiz: newTeacherHafiz,
        languages: ['English', 'Bengali'],
      });
      await onRefreshBootstrap();
      setNewTeacherName('');
      setNewTeacherEmail('');
      setNotice('New teacher onboarded and published to academy directory.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add teacher.');
    } finally {
      setBusy(false);
    }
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
          academy: 'Tazdeed.com',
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

  const requestSeedStarterCatalog = () => {
    setConfirmState({
      open: true,
      title: 'প্রাথমিক ক্যাটালগ Supabase-এ যোগ করবেন?',
      description:
        'এটি আপনার খালি Supabase ডেটাবেজে Tazdeed-এর ৫টি প্রাথমিক কোর্স ট্র্যাক, ৪টি মাসিক টিউশন প্যাকেজ এবং ২ জন প্রতিষ্ঠাতা শিক্ষকের প্রোফাইল যোগ করবে (কোনো ডেমো শিক্ষার্থী বা পেমেন্ট যোগ হবে না)।',
      confirmLabel: 'প্রাথমিক ক্যাটালগ যোগ করুন',
      action: async () => {
        const res = await tazdeedApi.seedStarterCatalog(token);
        await Promise.all([onRefresh(), onRefreshBootstrap()]);
        setNotice(
          `প্রাথমিক ক্যাটালগ সংরক্ষিত হয়েছে (${res.courses} কোর্স · ${res.packages} প্যাকেজ · ${res.teachers} শিক্ষক)।`
        );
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

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5E1D6] rounded-lg p-5">
          <p className="text-xs text-[#52635C]">Active Students</p>
          <p className="font-mono text-2xl font-semibold text-[#15221D] mt-1 tabular-nums">
            {state.students.length}
          </p>
        </div>
        <div className="bg-white border border-[#E5E1D6] rounded-lg p-5">
          <p className="text-xs text-[#52635C]">Pending Intake Requests</p>
          <p className="font-mono text-2xl font-semibold text-[#B08D57] mt-1 tabular-nums">
            {pendingRequests.length}
          </p>
        </div>
        <div className="bg-white border border-[#E5E1D6] rounded-lg p-5">
          <p className="text-xs text-[#52635C]">Monthly Recurring Tuition</p>
          <p className="font-mono text-2xl font-semibold text-[#0F4C3A] mt-1 tabular-nums">
            ${activeMonthlyRevenue}
          </p>
        </div>
        <div className="bg-white border border-[#E5E1D6] rounded-lg p-5">
          <p className="text-xs text-[#52635C]">Primary Data Store</p>
          <p className="text-sm font-semibold text-[#15221D] mt-2">
            {bootstrap.dataSource === 'supabase' ? 'Supabase Connected' : 'Local Preview Store'}
          </p>
        </div>
      </div>

      {/* Admin Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F2EFE7] rounded-lg w-fit">
        {(
          [
            { id: 'overview', label: `Intake & Tuition (${pendingRequests.length})` },
            { id: 'cms', label: 'Course/Package Flows & 21-Lang CMS' },
            { id: 'people', label: 'Teachers & Family Linking' },
            { id: 'sync', label: 'Dual-DB Two-Way Sync & Calendar' },
            { id: 'setup', label: 'One-Click Setup & বাংলা গাইড' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'bg-white text-[#0F4C3A] shadow-xs'
                : 'text-[#52635C] hover:text-[#15221D]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="px-4 py-2.5 text-xs font-medium text-[#0F4C3A] bg-white border border-[#0F4C3A]/30 rounded-md">
          {notice}
        </div>
      )}
      {error && (
        <div className="px-4 py-2.5 text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
          {error}
        </div>
      )}

      {/* TAB 1: Overview & Onboarding Pipeline */}
      {activeTab === 'overview' && (
        <div className="bg-white border border-[#E5E1D6] rounded-lg overflow-hidden">
          <div className="p-6 border-b border-[#E5E1D6]">
            <h3 className="font-display text-lg font-semibold text-[#15221D]">
              Onboarding Pipeline (Trials · Assessments · Consultations · Scholarships)
            </h3>
            <p className="text-xs text-[#52635C]">
              Every public submission from any of the 5 configurable flows lands here
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-[#FAF8F3] border-b border-[#E5E1D6] text-[#52635C]">
                <tr>
                  <th className="px-6 py-3 text-start font-medium">Applicant</th>
                  <th className="px-4 py-3 text-start font-medium">Configured Flow</th>
                  <th className="px-4 py-3 text-start font-medium">Contact &amp; Timezone</th>
                  <th className="px-4 py-3 text-start font-medium">Status</th>
                  <th className="px-6 py-3 text-end font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EFE7]">
                {state.onboardingRequests.map((req) => (
                  <tr key={req.id} className="hover:bg-[#FAF8F3]/60">
                    <td className="px-6 py-3.5">
                      <p className="font-semibold text-[#15221D]">
                        {req.studentName} (Age {req.studentAge})
                      </p>
                      <p className="text-[#52635C] capitalize">
                        {req.applicantRole}
                        {req.guardianName ? ` · ${req.guardianName}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-[#15221D]">{ui.flowLabels[req.flowType]}</td>
                    <td className="px-4 py-3.5 text-[#52635C]">
                      <p>{req.email}</p>
                      <p className="font-mono">
                        {req.whatsapp} · {req.timezone}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 capitalize font-semibold">
                      <span
                        className={
                          req.status === 'enrolled' ? 'text-[#15803D]' : 'text-[#B45309]'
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
                          className="px-3.5 py-1.5 font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded cursor-pointer whitespace-nowrap disabled:opacity-50"
                        >
                          Approve &amp; Enroll
                        </button>
                      ) : (
                        <span className="text-[#52635C]">Enrolled</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Course & Package Studio (5 Onboarding Flows + 21-Language CMS) */}
      {activeTab === 'cms' && (
        <div className="bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#F2EFE7] pb-4">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#15221D]">
                Per-Course &amp; Per-Package Flow Studio + 21-Language CMS
              </h3>
              <p className="text-xs text-[#52635C]">
                Choose the onboarding flow for each course or package and publish translations in any of 21 languages (untranslated languages fall back to English automatically).
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#F2EFE7] rounded-md">
              <button
                type="button"
                onClick={() => setCmsKind('course')}
                className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                  cmsKind === 'course' ? 'bg-white text-[#0F4C3A]' : 'text-[#52635C]'
                }`}
              >
                Courses ({bootstrap.courses.length})
              </button>
              <button
                type="button"
                onClick={() => setCmsKind('package')}
                className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                  cmsKind === 'package' ? 'bg-white text-[#0F4C3A]' : 'text-[#52635C]'
                }`}
              >
                Tuition Packages ({bootstrap.packages.length})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Selector column */}
            <div className="lg:col-span-4 space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#52635C]">
                  Select {cmsKind === 'course' ? 'Course Track' : 'Monthly Package'}
                </label>
                <div className="space-y-1.5">
                  {cmsKind === 'course'
                    ? bootstrap.courses.map((c) => {
                        const translatedCount = Object.keys(c.translations).length;
                        const selected = c.id === currentCourse?.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setSelectedCourseId(c.id);
                              setCourseDraft(null);
                            }}
                            className={`w-full text-start p-3 rounded-md border text-xs transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#FAF8F3] border-[#0F4C3A] text-[#15221D]'
                                : 'bg-white border-[#E5E1D6] text-[#52635C] hover:border-[#0F4C3A]'
                            }`}
                          >
                            <p className="font-semibold text-[#15221D]">{c.translations.en.title}</p>
                            <p className="mt-0.5 text-[11px]">
                              {ui.flowLabels[c.onboardingFlow]} · {translatedCount}/21 languages
                            </p>
                          </button>
                        );
                      })
                    : bootstrap.packages.map((p) => {
                        const translatedCount = Object.keys(p.translations).length;
                        const selected = p.id === currentPkg?.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setSelectedPkgId(p.id);
                              setPkgDraft(null);
                            }}
                            className={`w-full text-start p-3 rounded-md border text-xs transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#FAF8F3] border-[#0F4C3A] text-[#15221D]'
                                : 'bg-white border-[#E5E1D6] text-[#52635C] hover:border-[#0F4C3A]'
                            }`}
                          >
                            <p className="font-semibold text-[#15221D]">
                              {p.translations.en.name} (${p.monthlyFeeUsd}/mo)
                            </p>
                            <p className="mt-0.5 text-[11px]">
                              {ui.flowLabels[p.onboardingFlow]} · {translatedCount}/21 languages
                            </p>
                          </button>
                        );
                      })}
                </div>
              </div>
            </div>

            {/* Flow & 21-Language Editor column */}
            <div className="lg:col-span-8 space-y-5">
              {cmsKind === 'course' && currentCourse && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md">
                    <div>
                      <label className="block text-xs font-semibold text-[#15221D] mb-1">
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
                        className="w-full px-3 py-2 text-xs bg-white border border-[#E5E1D6] rounded-md"
                      >
                        {FLOW_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#15221D] mb-1">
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
                        className="w-full px-3 py-2 text-xs bg-white border border-[#E5E1D6] rounded-md"
                      />
                    </div>
                  </div>

                  {/* 21-Language Version Selector */}
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[#15221D] inline-flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5 text-[#0F4C3A]" />
                        <span>Edit Language Version (blank fields automatically display English)</span>
                      </label>
                      <select
                        value={editLang}
                        onChange={(e) => setEditLang(e.target.value as LanguageCode)}
                        className="px-3 py-1.5 text-xs bg-white border border-[#E5E1D6] rounded-md"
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
                        <label className="block text-[#52635C] mb-1">
                          Title ({editLang.toUpperCase()}) · EN: {currentCourse.translations.en.title}
                        </label>
                        <input
                          type="text"
                          value={currentCourse.translations[editLang]?.title || ''}
                          onChange={(e) => updateCourseTranslationField('title', e.target.value)}
                          placeholder={currentCourse.translations.en.title}
                          className="w-full px-3 py-2 bg-white border border-[#E5E1D6] rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-[#52635C] mb-1">
                          Subtitle ({editLang.toUpperCase()})
                        </label>
                        <input
                          type="text"
                          value={currentCourse.translations[editLang]?.subtitle || ''}
                          onChange={(e) => updateCourseTranslationField('subtitle', e.target.value)}
                          placeholder={currentCourse.translations.en.subtitle}
                          className="w-full px-3 py-2 bg-white border border-[#E5E1D6] rounded-md"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[#52635C] mb-1">
                          Description ({editLang.toUpperCase()})
                        </label>
                        <textarea
                          rows={2}
                          value={currentCourse.translations[editLang]?.description || ''}
                          onChange={(e) => updateCourseTranslationField('description', e.target.value)}
                          placeholder={currentCourse.translations.en.description}
                          className="w-full px-3 py-2 bg-white border border-[#E5E1D6] rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-[#52635C] mb-1">Age Group Label</label>
                        <input
                          type="text"
                          value={currentCourse.translations[editLang]?.ageGroup || ''}
                          onChange={(e) => updateCourseTranslationField('ageGroup', e.target.value)}
                          placeholder={currentCourse.translations.en.ageGroup}
                          className="w-full px-3 py-2 bg-white border border-[#E5E1D6] rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-[#52635C] mb-1">Custom Button Label</label>
                        <input
                          type="text"
                          value={currentCourse.translations[editLang]?.ctaLabel || ''}
                          onChange={(e) => updateCourseTranslationField('ctaLabel', e.target.value)}
                          placeholder={ui.flowCtas[currentCourse.onboardingFlow]}
                          className="w-full px-3 py-2 bg-white border border-[#E5E1D6] rounded-md"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleSaveCourse}
                        className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{busy ? 'Publishing...' : 'Publish Course & Flow'}</span>
                      </button>
                    </div>
                  </div>
                </>
              )}

              {cmsKind === 'package' && currentPkg && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md text-xs">
                    <div>
                      <label className="block font-semibold text-[#15221D] mb-1">Monthly Fee ($)</label>
                      <input
                        type="number"
                        min={0}
                        max={2000}
                        value={currentPkg.monthlyFeeUsd}
                        onChange={(e) =>
                          setPkgDraft({ ...currentPkg, monthlyFeeUsd: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 font-mono bg-white border border-[#E5E1D6] rounded-md tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#15221D] mb-1">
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
                        className="w-full px-3 py-2 bg-white border border-[#E5E1D6] rounded-md"
                      >
                        {FLOW_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-[#15221D] mb-1">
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
                        className="w-full px-3 py-2 bg-white border border-[#E5E1D6] rounded-md"
                      />
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[#15221D]">
                        Package Language Version (blank falls back to English)
                      </label>
                      <select
                        value={editLang}
                        onChange={(e) => setEditLang(e.target.value as LanguageCode)}
                        className="px-3 py-1.5 text-xs bg-white border border-[#E5E1D6] rounded-md"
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
                        <label className="block text-[#52635C] mb-1">Package Name</label>
                        <input
                          type="text"
                          value={currentPkg.translations[editLang]?.name || ''}
                          onChange={(e) => updatePkgTranslationField('name', e.target.value)}
                          placeholder={currentPkg.translations.en.name}
                          className="w-full px-3 py-2 bg-white border border-[#E5E1D6] rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-[#52635C] mb-1">Target Audience</label>
                        <input
                          type="text"
                          value={currentPkg.translations[editLang]?.audience || ''}
                          onChange={(e) => updatePkgTranslationField('audience', e.target.value)}
                          placeholder={currentPkg.translations.en.audience}
                          className="w-full px-3 py-2 bg-white border border-[#E5E1D6] rounded-md"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[#52635C] mb-1">Summary</label>
                        <textarea
                          rows={2}
                          value={currentPkg.translations[editLang]?.summary || ''}
                          onChange={(e) => updatePkgTranslationField('summary', e.target.value)}
                          placeholder={currentPkg.translations.en.summary}
                          className="w-full px-3 py-2 bg-white border border-[#E5E1D6] rounded-md"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleSavePackage}
                        className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{busy ? 'Saving...' : 'Save Package & Flow'}</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Teachers & Guardian-Student Family Linking */}
      {activeTab === 'people' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-5">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#15221D]">
                Guardian ↔ Student Family Links
              </h3>
              <p className="text-xs text-[#52635C]">
                Guardians can add children themselves, and Admins can manually link or unlink any accounts here.
              </p>
            </div>

            <form onSubmit={handleLinkFamily} className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
              <div>
                <label className="block text-xs text-[#52635C] mb-1">Guardian</label>
                <select
                  value={linkGuardianId}
                  onChange={(e) => setLinkGuardianId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-[#FAF8F3] border border-[#E5E1D6] rounded-md"
                >
                  {state.guardians.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#52635C] mb-1">Student</label>
                <select
                  value={linkStudentId}
                  onChange={(e) => setLinkStudentId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-[#FAF8F3] border border-[#E5E1D6] rounded-md"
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
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Link Accounts</span>
              </button>
            </form>

            <div className="divide-y divide-[#F2EFE7] text-xs pt-2">
              {state.links.map((lnk) => {
                const g = state.guardians.find((x) => x.id === lnk.guardianId);
                const s = state.students.find((x) => x.id === lnk.studentId);
                const label = `${g?.fullName || lnk.guardianId} ↔ ${s?.fullName || lnk.studentId}`;
                return (
                  <div key={lnk.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-[#15221D]">{label}</p>
                      <p className="text-[#52635C]">Linked via {lnk.linkedBy.replace('_', ' ')}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => requestUnlink(lnk.id, label)}
                      className="inline-flex items-center gap-1 text-[#B91C1C] hover:underline cursor-pointer"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                      <span>Unlink</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-6 bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-5">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#15221D]">
                Onboard New Teacher
              </h3>
              <p className="text-xs text-[#52635C]">
                Scale beyond the founding brothers smoothly as international enrollment grows.
              </p>
            </div>

            <form onSubmit={handleAddTeacher} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#52635C] mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={newTeacherName}
                    onChange={(e) => setNewTeacherName(e.target.value)}
                    placeholder="e.g., Ustadh Bilal Karim"
                    className="w-full px-3 py-2 bg-white border border-[#E5E1D6] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[#52635C] mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={newTeacherEmail}
                    onChange={(e) => setNewTeacherEmail(e.target.value)}
                    placeholder="bilal@tazdeed.com"
                    className="w-full px-3 py-2 bg-white border border-[#E5E1D6] rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-[#52635C] mb-1">Role Title</label>
                  <input
                    type="text"
                    value={newTeacherRole}
                    onChange={(e) => setNewTeacherRole(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-[#E5E1D6] rounded-md"
                  />
                </div>
                <label className="inline-flex items-center gap-2 pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newTeacherHafiz}
                    onChange={(e) => setNewTeacherHafiz(e.target.checked)}
                    className="accent-[#0F4C3A]"
                  />
                  <span className="text-[#15221D] font-medium">Certified Hafiz of the Quran</span>
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Teacher</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 4: Dual-Database Two-Way Sync (Supabase <-> Google Sheets/Drive/Calendar) */}
      {activeTab === 'sync' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F2EFE7] pb-4">
              <div className="space-y-1">
                <h3 className="font-display text-lg font-semibold text-[#15221D] flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#0F4C3A]" />
                  <span>Google Workspace Connection (Sheets · Calendar · Meet · Drive)</span>
                </h3>
                <p className="text-xs text-[#52635C]">
                  Sign in with your Google account to run real Two-Way Sync with Google Sheets, schedule Google Meet classes, and archive reports in Google Drive.
                </p>
              </div>

              {googleToken ? (
                <div className="flex items-center gap-3 text-xs">
                  <span className="text-[#0F4C3A] font-medium">Connected: {googleEmail}</span>
                  <button
                    type="button"
                    onClick={onGoogleSignOut}
                    className="px-3 py-1.5 border border-[#E5E1D6] rounded-md hover:border-[#B91C1C] text-[#52635C] cursor-pointer"
                  >
                    Disconnect
                  </button>
                </div>
              ) : (
                <GoogleSignInButton onClick={onGoogleSignIn} label="Sign in with Google" />
              )}
            </div>

            {!googleToken ? (
              <div className="p-6 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md text-center space-y-2">
                <p className="text-sm font-medium text-[#15221D]">
                  Connect Google Workspace to unlock live Sheets Two-Way Sync, Calendar + Meet, and Drive Backups
                </p>
                <p className="text-xs text-[#52635C] max-w-xl mx-auto">
                  Your access token stays strictly in browser memory during this session and is never stored in localStorage. Every write operation asks for your confirmation first.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Sheets Two-Way Sync */}
                <div className="lg:col-span-7 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#15221D] mb-1">
                      Master Google Spreadsheet ID
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={spreadsheetId}
                        onChange={(e) => setSpreadsheetId(e.target.value)}
                        placeholder="Paste existing Spreadsheet ID or create a new workbook"
                        className="flex-1 min-w-[220px] px-3 py-2 text-xs font-mono bg-[#FAF8F3] border border-[#E5E1D6] rounded-md"
                      />
                      <button
                        type="button"
                        onClick={requestCreateMasterSheet}
                        className="px-3.5 py-2 text-xs font-medium text-[#15221D] border border-[#E5E1D6] bg-white hover:border-[#0F4C3A] rounded-md cursor-pointer whitespace-nowrap"
                      >
                        Create New Workbook
                      </button>
                    </div>
                    {spreadsheetId && (
                      <a
                        href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/edit`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-[#0F4C3A] hover:underline mt-1.5"
                      >
                        <span>Open in Google Sheets</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={requestPushToSheets}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer"
                    >
                      <ArrowUpFromLine className="w-3.5 h-3.5" />
                      <span>Push to Google Sheets</span>
                    </button>
                    <button
                      type="button"
                      onClick={requestPullFromSheets}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#15221D] bg-[#FAF8F3] border border-[#E5E1D6] hover:border-[#0F4C3A] rounded-md cursor-pointer"
                    >
                      <ArrowDownToLine className="w-3.5 h-3.5" />
                      <span>Pull from Google Sheets</span>
                    </button>
                    <button
                      type="button"
                      onClick={requestDriveBackup}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#15221D] bg-[#FAF8F3] border border-[#E5E1D6] hover:border-[#0F4C3A] rounded-md cursor-pointer"
                    >
                      <FolderArchive className="w-3.5 h-3.5" />
                      <span>Backup Reports to Drive</span>
                    </button>
                  </div>
                </div>

                {/* Live Calendar + Google Meet Event */}
                <div className="lg:col-span-5 p-4 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md space-y-3 text-xs">
                  <p className="font-semibold text-[#15221D] flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#0F4C3A]" />
                    <span>Schedule Live Calendar + Google Meet Class</span>
                  </p>
                  <div>
                    <label className="block text-[#52635C] mb-1">Student</label>
                    <select
                      value={calStudentId}
                      onChange={(e) => setCalStudentId(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-[#E5E1D6] rounded"
                    >
                      {state.students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#52635C] mb-1">Date &amp; Time (UTC)</label>
                    <input
                      type="datetime-local"
                      value={calStartIso}
                      onChange={(e) => setCalStartIso(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono bg-white border border-[#E5E1D6] rounded"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={requestCreateCalendarMeet}
                    className="w-full py-2 font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded cursor-pointer"
                  >
                    Create Calendar Event &amp; Meet Link
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Sync Audit History */}
          <div className="bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-3">
            <h4 className="font-display text-base font-semibold text-[#15221D] flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-[#B08D57]" />
              <span>Dual-Database Sync Audit Log</span>
            </h4>
            {state.syncLogs.length === 0 ? (
              <p className="text-xs text-[#52635C]">
                No sync operations executed in this session yet. Connect Google Workspace above to run your first two-way sync or Drive backup.
              </p>
            ) : (
              <div className="divide-y divide-[#F2EFE7] text-xs">
                {state.syncLogs.map((log) => (
                  <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-[#0F4C3A] font-medium">
                        {log.direction.replace(/_/g, ' ')}
                      </span>
                      <span className="mx-2 text-[#B08D57]">·</span>
                      <span className="text-[#15221D]">{log.summary}</span>
                    </div>
                    <span className="font-mono text-[#52635C] tabular-nums">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: One-Click Supabase SQL, Google Apps Script & Bangla Guide (Single Source of Truth) */}
      {activeTab === 'setup' && (
        <AdminSetupHub
          dataSource={bootstrap.dataSource}
          coursesCount={bootstrap.courses.length}
          busy={busy}
          onRequestSeedStarterCatalog={requestSeedStarterCatalog}
        />
      )}

      {/* Mandatory User Confirmation Dialog for Workspace & Destructive Actions */}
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
