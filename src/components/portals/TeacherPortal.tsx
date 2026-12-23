import { useState } from 'react';
import { Calendar, CheckCircle2, Clock, ExternalLink, Plus, Trash2, Video } from 'lucide-react';
import { getUiText, resolveTranslation } from '../../i18n/languages';
import { tazdeedApi } from '../../services/api';
import type {
  Course,
  LanguageCode,
  PortalStatePayload,
  Teacher,
  TuitionPackage,
  WeeklySlot,
} from '../../types/tazdeed';

interface TeacherPortalProps {
  token: string;
  teacherId: string;
  lang: LanguageCode;
  courses: Course[];
  packages: TuitionPackage[];
  teachers: Teacher[];
  state: PortalStatePayload;
  onRefresh: () => Promise<void>;
  onRefreshBootstrap: () => Promise<void>;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function isSafeExternalUrl(url?: string): boolean {
  if (!url) return false;
  return url.startsWith('https://') || url.startsWith('http://');
}

export function TeacherPortal({
  token,
  teacherId,
  lang,
  courses,
  packages,
  teachers,
  state,
  onRefresh,
  onRefreshBootstrap,
}: TeacherPortalProps) {
  const ui = getUiText(lang);
  const teacher = teachers.find((t) => t.id === teacherId) || teachers[0];
  const [activeTab, setActiveTab] = useState<'schedule' | 'log' | 'trials' | 'availability'>('schedule');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Session Logger form
  const [logStudentId, setLogStudentId] = useState(state.students[0]?.id || '');
  const [logSessionId, setLogSessionId] = useState('');
  const [surahAyah, setSurahAyah] = useState('');
  const [sabakNote, setSabakNote] = useState('');
  const [tajweedScore, setTajweedScore] = useState(4);
  const [fluencyScore, setFluencyScore] = useState(4);
  const [adabScore, setAdabScore] = useState(5);
  const [teacherSummary, setTeacherSummary] = useState('');
  const [nextHwTitle, setNextHwTitle] = useState('');
  const [nextHwInstructions, setNextHwInstructions] = useState('');

  // Trial conversion package selector
  const [convertPkgById, setConvertPkgById] = useState<Record<string, string>>({});

  // Availability editor
  const [availability, setAvailability] = useState<WeeklySlot[]>(teacher?.weeklyAvailability || []);
  const [newDay, setNewDay] = useState(1);
  const [newStartUtc, setNewStartUtc] = useState(14);
  const [newEndUtc, setNewEndUtc] = useState(18);

  const formatTz = (iso: string, tz: string) => {
    try {
      return new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: tz,
      }).format(new Date(iso));
    } catch {
      return new Date(iso).toUTCString();
    }
  };

  const handleLogSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!logStudentId || !surahAyah.trim()) {
      setNotice('Please select a student and enter the Surah/Ayah or lesson covered.');
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await tazdeedApi.logTeacherSession(token, {
        studentId: logStudentId,
        sessionId: logSessionId || undefined,
        surahAyahCovered: surahAyah.trim(),
        sabakNote: sabakNote.trim(),
        tajweedScore,
        fluencyScore,
        adabScore,
        teacherSummary: teacherSummary.trim(),
        nextHomeworkTitle: nextHwTitle.trim() || undefined,
        nextHomeworkInstructions: nextHwInstructions.trim() || undefined,
      });
      await onRefresh();
      setSurahAyah('');
      setSabakNote('');
      setTeacherSummary('');
      setNextHwTitle('');
      setNextHwInstructions('');
      setLogSessionId('');
      setNotice('Session report logged and synced to Student & Guardian portals.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to save session log.');
    } finally {
      setBusy(false);
    }
  };

  const handleConvertRequest = async (reqId: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await tazdeedApi.convertOnboardingRequest(token, reqId, {
        teacherId: teacher?.id,
        packageId: convertPkgById[reqId] || packages[0]?.id,
      });
      await onRefresh();
      setNotice('Applicant converted to active 1-on-1 student with monthly billing record.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to convert request.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAvailability = async () => {
    setBusy(true);
    setNotice(null);
    try {
      await tazdeedApi.updateTeacherAvailability(token, availability, teacher?.id);
      await onRefreshBootstrap();
      setNotice('Weekly availability saved—public timezone slot picker updated.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to update availability.');
    } finally {
      setBusy(false);
    }
  };

  const openRequests = state.onboardingRequests.filter((r) => r.status !== 'enrolled');

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <div className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-[#5C4033]">
            Teacher Portal · {teacher?.timezone || 'UTC'} · {state.students.length} assigned students
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1E1B4B] mt-0.5">
            {teacher?.name || 'Teacher Workspace'}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab('log')}
          className="min-h-11 px-4 py-2 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer whitespace-nowrap"
        >
          Log Class Session
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F3F1EC] rounded-lg w-full sm:w-fit">
        {(
          [
            { id: 'schedule', label: `1-on-1 Schedule (${state.sessions.length})` },
            { id: 'log', label: 'Log Session & Homework' },
            { id: 'trials', label: `Trial & Intake Queue (${openRequests.length})` },
            { id: 'availability', label: 'Weekly Availability' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 sm:flex-initial min-h-10 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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

      {activeTab === 'schedule' && (
        <div className="bg-white border border-[#E6E2D8] rounded-lg overflow-hidden">
          {state.sessions.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#475569]">No sessions scheduled yet.</div>
          ) : (
            <>
              {/* Mobile Stacked Cards */}
              <div className="md:hidden divide-y divide-[#F3F1EC]">
                {state.sessions.map((ses) => {
                  const stu = state.students.find((s) => s.id === ses.studentId);
                  const crs = courses.find((c) => c.id === ses.courseId);
                  return (
                    <div key={ses.id} className="p-4 space-y-3 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[#1E1B4B]">
                            {stu?.fullName || ses.studentId}
                          </p>
                          <p className="text-[#475569]">
                            {crs ? resolveTranslation(crs.translations, lang).value.title : ses.courseId}
                          </p>
                        </div>
                        <span
                          className={`capitalize font-semibold ${
                            ses.status === 'completed' ? 'text-[#15803D]' : 'text-[#D97706]'
                          }`}
                        >
                          {ses.status}
                        </span>
                      </div>

                      <div className="space-y-1 font-mono text-[11px] bg-[#FAF9F6] border border-[#E6E2D8] rounded-md p-2.5 tabular-nums">
                        <p className="text-[#1E1B4B]">
                          Your time: {formatTz(ses.scheduledStartUtc, teacher?.timezone || 'UTC')}
                        </p>
                        <p className="text-[#475569]">
                          Student: {formatTz(ses.scheduledStartUtc, stu?.timezone || 'UTC')} (
                          {stu?.timezone || 'UTC'})
                        </p>
                      </div>

                      <div className="flex gap-2">
                        {isSafeExternalUrl(ses.meetLink) && (
                          <a
                            href={ses.meetLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 px-3 py-2 font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md whitespace-nowrap"
                          >
                            <Video className="w-3.5 h-3.5 text-[#F59E0B]" />
                            <span>Meet</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setLogStudentId(ses.studentId);
                            setLogSessionId(ses.id);
                            setActiveTab('log');
                          }}
                          className="flex-1 min-h-11 px-3 py-2 font-medium text-[#1E1B4B] border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer whitespace-nowrap"
                        >
                          Log Report
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="bg-[#FAF9F6] border-b border-[#E6E2D8] text-[#5C4033]">
                    <tr>
                      <th className="px-6 py-3 text-start font-medium">Student &amp; Track</th>
                      <th className="px-4 py-3 text-start font-medium">
                        Your Time ({teacher?.timezone || 'UTC'})
                      </th>
                      <th className="px-4 py-3 text-start font-medium">Student Local Time</th>
                      <th className="px-4 py-3 text-start font-medium">Status</th>
                      <th className="px-6 py-3 text-end font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F1EC]">
                    {state.sessions.map((ses) => {
                      const stu = state.students.find((s) => s.id === ses.studentId);
                      const crs = courses.find((c) => c.id === ses.courseId);
                      return (
                        <tr key={ses.id} className="hover:bg-[#FAF9F6]/60">
                          <td className="px-6 py-3.5">
                            <p className="font-semibold text-[#1E1B4B]">
                              {stu?.fullName || ses.studentId}
                            </p>
                            <p className="text-[#475569]">
                              {crs ? resolveTranslation(crs.translations, lang).value.title : ses.courseId}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 font-mono tabular-nums text-[#1E1B4B]">
                            {formatTz(ses.scheduledStartUtc, teacher?.timezone || 'UTC')}
                          </td>
                          <td className="px-4 py-3.5 font-mono tabular-nums text-[#475569]">
                            {formatTz(ses.scheduledStartUtc, stu?.timezone || 'UTC')} (
                            {stu?.timezone || 'UTC'})
                          </td>
                          <td className="px-4 py-3.5 capitalize font-semibold">
                            <span
                              className={
                                ses.status === 'completed' ? 'text-[#15803D]' : 'text-[#D97706]'
                              }
                            >
                              {ses.status}
                            </span>
                          </td>
                          <td className="px-6 py-3.5 text-end">
                            <div className="inline-flex items-center gap-2">
                              {isSafeExternalUrl(ses.meetLink) && (
                                <a
                                  href={ses.meetLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded whitespace-nowrap"
                                >
                                  <Video className="w-3.5 h-3.5 text-[#F59E0B]" />
                                  <span>Meet</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setLogStudentId(ses.studentId);
                                  setLogSessionId(ses.id);
                                  setActiveTab('log');
                                }}
                                className="px-3 py-1.5 font-medium text-[#1E1B4B] border border-[#E6E2D8] hover:border-[#1E1B4B] rounded cursor-pointer whitespace-nowrap"
                              >
                                Log Report
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === 'log' && (
        <form
          onSubmit={handleLogSession}
          className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-5"
        >
          <div className="border-b border-[#F3F1EC] pb-3">
            <h3 className="font-display text-lg font-bold text-[#1E1B4B]">
              2-Minute Class Session Report &amp; Next Homework
            </h3>
            <p className="text-xs text-[#475569]">
              Updates the learner’s Quran Progress Tracker and notifies both Student &amp; Guardian portals
            </p>
          </div>

          {state.students.length === 0 ? (
            <p className="text-sm text-[#475569]">
              No students are assigned to you yet. Convert an intake request or ask Admin to assign students.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#1E1B4B] mb-1">Student</label>
                  <select
                    value={logStudentId}
                    onChange={(e) => setLogStudentId(e.target.value)}
                    className="w-full min-h-11 px-3 py-2 text-sm bg-[#FAF9F6] text-[#1E293B] border border-[#E6E2D8] rounded-md"
                  >
                    {state.students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} (Age {s.age})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1E1B4B] mb-1">
                    Surah / Ayah or Lesson Covered
                  </label>
                  <input
                    type="text"
                    required
                    value={surahAyah}
                    onChange={(e) => setSurahAyah(e.target.value)}
                    placeholder="e.g., Surah Al-Mulk 19–24"
                    className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1E1B4B] mb-1">
                    Sabak / Memorization Note
                  </label>
                  <input
                    type="text"
                    value={sabakNote}
                    onChange={(e) => setSabakNote(e.target.value)}
                    placeholder="Recitation & Tajweed observations"
                    className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs text-[#5C4033] mb-1">Tajweed (1–5)</label>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={tajweedScore}
                      onChange={(e) => setTajweedScore(Number(e.target.value))}
                      className="w-full min-h-11 px-2.5 py-2 text-sm font-mono bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#5C4033] mb-1">Fluency (1–5)</label>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={fluencyScore}
                      onChange={(e) => setFluencyScore(Number(e.target.value))}
                      className="w-full min-h-11 px-2.5 py-2 text-sm font-mono bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#5C4033] mb-1">Adab (1–5)</label>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={adabScore}
                      onChange={(e) => setAdabScore(Number(e.target.value))}
                      className="w-full min-h-11 px-2.5 py-2 text-sm font-mono bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md tabular-nums"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1E1B4B] mb-1">
                  Mentor Feedback Summary
                </label>
                <textarea
                  rows={2}
                  value={teacherSummary}
                  onChange={(e) => setTeacherSummary(e.target.value)}
                  placeholder="Warm, constructive observations for the student and parent..."
                  className="w-full px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md"
                />
              </div>

              <div className="pt-4 border-t border-[#F3F1EC] grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#1E1B4B] mb-1">
                    Assign Next Homework Title (optional)
                  </label>
                  <input
                    type="text"
                    value={nextHwTitle}
                    onChange={(e) => setNextHwTitle(e.target.value)}
                    placeholder="Daily practice assignment title"
                    className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1E1B4B] mb-1">
                    Homework Instructions
                  </label>
                  <input
                    type="text"
                    value={nextHwInstructions}
                    onChange={(e) => setNextHwInstructions(e.target.value)}
                    placeholder="Specific Tajweed or revision focus"
                    className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 min-h-11 px-5 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#F59E0B]" />
                  <span>{busy ? 'Saving...' : 'Save Session & Publish to Portals'}</span>
                </button>
              </div>
            </>
          )}
        </form>
      )}

      {activeTab === 'trials' && (
        <div className="space-y-4">
          {openRequests.map((req) => {
            const crs = courses.find((c) => c.id === req.courseId);
            return (
              <div
                key={req.id}
                className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 text-xs">
                  <p className="text-[#475569]">
                    <span className="font-semibold text-[#D97706]">{ui.flowLabels[req.flowType]}</span>
                    <span aria-hidden="true" className="mx-1.5">·</span>
                    <span className="capitalize">{req.applicantRole}</span>
                    <span aria-hidden="true" className="mx-1.5">·</span>
                    <span className="font-mono">{req.timezone}</span>
                  </p>
                  <h4 className="font-display text-lg font-bold text-[#1E1B4B]">
                    {req.studentName} (Age {req.studentAge})
                    {req.guardianName ? ` · Guardian: ${req.guardianName}` : ''}
                  </h4>
                  <p className="text-[#475569]">
                    Track: {crs ? resolveTranslation(crs.translations, lang).value.title : req.courseId} ·{' '}
                    WhatsApp: <span className="font-mono">{req.whatsapp}</span>
                  </p>
                  {req.requestedSlotUtc && (
                    <p className="text-[#1E1B4B] font-mono tabular-nums flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#F59E0B]" />
                      <span>Slot: {formatTz(req.requestedSlotUtc, teacher?.timezone || 'UTC')}</span>
                    </p>
                  )}
                  {req.notes && <p className="text-[#1E293B] italic">“{req.notes}”</p>}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
                  {packages.length > 0 && (
                    <select
                      value={convertPkgById[req.id] || req.packageId || packages[0]?.id || ''}
                      onChange={(e) =>
                        setConvertPkgById((p) => ({ ...p, [req.id]: e.target.value }))
                      }
                      className="min-h-11 px-3 py-2 text-xs bg-[#FAF9F6] text-[#1E293B] border border-[#E6E2D8] rounded-md"
                    >
                      {packages.map((p) => (
                        <option key={p.id} value={p.id}>
                          {resolveTranslation(p.translations, 'en').value.name} (${p.monthlyFeeUsd}/mo)
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleConvertRequest(req.id)}
                    className="min-h-11 px-4 py-2 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    Convert to Enrolled Student
                  </button>
                </div>
              </div>
            );
          })}
          {openRequests.length === 0 && (
            <div className="bg-white border border-[#E6E2D8] rounded-lg p-8 text-center text-sm text-[#475569]">
              All trial and onboarding requests have been processed.
            </div>
          )}
        </div>
      )}

      {activeTab === 'availability' && (
        <div className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-5">
          <div className="border-b border-[#F3F1EC] pb-3">
            <h3 className="font-display text-lg font-bold text-[#1E1B4B]">
              Weekly Teaching Availability (UTC Windows)
            </h3>
            <p className="text-xs text-[#475569]">
              International students automatically see these windows converted to their local country timezone.
            </p>
          </div>

          <div className="space-y-2">
            {availability.map((slot, idx) => (
              <div
                key={`${slot.dayOfWeek}-${slot.startHourUtc}-${idx}`}
                className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md text-xs"
              >
                <span className="font-medium text-[#1E1B4B] flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <span>{DAY_NAMES[slot.dayOfWeek]}</span>
                  <span className="font-mono tabular-nums text-[#475569]">
                    {String(slot.startHourUtc).padStart(2, '0')}:00 –{' '}
                    {String(slot.endHourUtc).padStart(2, '0')}:00 UTC
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setAvailability((prev) => prev.filter((_, i) => i !== idx))}
                  className="min-h-9 px-2 text-[#B91C1C] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            ))}
            {availability.length === 0 && (
              <p className="text-xs text-[#475569]">No weekly availability windows added yet.</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end pt-3 border-t border-[#F3F1EC]">
            <div>
              <label className="block text-xs text-[#5C4033] mb-1">Day</label>
              <select
                value={newDay}
                onChange={(e) => setNewDay(Number(e.target.value))}
                className="w-full min-h-11 px-3 py-2 text-xs bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md"
              >
                {DAY_NAMES.map((name, i) => (
                  <option key={name} value={i}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#5C4033] mb-1">Start Hour (UTC)</label>
              <input
                type="number"
                min={0}
                max={22}
                value={newStartUtc}
                onChange={(e) => setNewStartUtc(Number(e.target.value))}
                className="w-full min-h-11 px-3 py-2 text-xs font-mono bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-[#5C4033] mb-1">End Hour (UTC)</label>
              <input
                type="number"
                min={1}
                max={24}
                value={newEndUtc}
                onChange={(e) => setNewEndUtc(Number(e.target.value))}
                className="w-full min-h-11 px-3 py-2 text-xs font-mono bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md tabular-nums"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                if (newEndUtc > newStartUtc) {
                  setAvailability((prev) => [
                    ...prev,
                    { dayOfWeek: newDay, startHourUtc: newStartUtc, endHourUtc: newEndUtc },
                  ]);
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3 py-2 text-xs font-semibold text-[#1E1B4B] border border-[#E6E2D8] bg-[#FAF9F6] hover:border-[#1E1B4B] rounded-md cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#F59E0B]" />
              <span>Add Window</span>
            </button>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleSaveAvailability}
              className="min-h-11 px-5 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Saving...' : 'Save Weekly Schedule'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
