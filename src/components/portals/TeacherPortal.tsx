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
        packageId: convertPkgById[reqId] || packages[1]?.id,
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
      <div className="bg-white border border-[#E5E1D6] rounded-lg p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-[#52635C]">
            Teacher Portal · {teacher?.timezone || 'Asia/Dhaka'} · {state.students.length} assigned students
          </p>
          <h2 className="font-display text-2xl font-semibold text-[#15221D] mt-0.5">
            {teacher?.name}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab('log')}
          className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer whitespace-nowrap"
        >
          Log Class Session
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F2EFE7] rounded-lg w-fit">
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

      {activeTab === 'schedule' && (
        <div className="bg-white border border-[#E5E1D6] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-[#FAF8F3] border-b border-[#E5E1D6] text-[#52635C]">
                <tr>
                  <th className="px-6 py-3 text-start font-medium">Student &amp; Track</th>
                  <th className="px-4 py-3 text-start font-medium">Your Time ({teacher?.timezone})</th>
                  <th className="px-4 py-3 text-start font-medium">Student Local Time</th>
                  <th className="px-4 py-3 text-start font-medium">Status</th>
                  <th className="px-6 py-3 text-end font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EFE7]">
                {state.sessions.map((ses) => {
                  const stu = state.students.find((s) => s.id === ses.studentId);
                  const crs = courses.find((c) => c.id === ses.courseId);
                  return (
                    <tr key={ses.id} className="hover:bg-[#FAF8F3]/60">
                      <td className="px-6 py-3.5">
                        <p className="font-semibold text-[#15221D]">{stu?.fullName || ses.studentId}</p>
                        <p className="text-[#52635C]">
                          {crs ? resolveTranslation(crs.translations, lang).value.title : ses.courseId}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-mono tabular-nums text-[#15221D]">
                        {formatTz(ses.scheduledStartUtc, teacher?.timezone || 'UTC')}
                      </td>
                      <td className="px-4 py-3.5 font-mono tabular-nums text-[#52635C]">
                        {formatTz(ses.scheduledStartUtc, stu?.timezone || 'UTC')} ({stu?.timezone || 'UTC'})
                      </td>
                      <td className="px-4 py-3.5 capitalize font-semibold">
                        <span
                          className={
                            ses.status === 'completed' ? 'text-[#15803D]' : 'text-[#0F4C3A]'
                          }
                        >
                          {ses.status}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-end">
                        <div className="inline-flex items-center gap-2">
                          <a
                            href={ses.meetLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded whitespace-nowrap"
                          >
                            <Video className="w-3.5 h-3.5" />
                            <span>Meet</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              setLogStudentId(ses.studentId);
                              setLogSessionId(ses.id);
                              setActiveTab('log');
                            }}
                            className="px-3 py-1.5 font-medium text-[#15221D] border border-[#E5E1D6] hover:border-[#0F4C3A] rounded cursor-pointer whitespace-nowrap"
                          >
                            Log Report
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {state.sessions.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-[#52635C]">
                      No sessions scheduled yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'log' && (
        <form
          onSubmit={handleLogSession}
          className="bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-5"
        >
          <div className="border-b border-[#F2EFE7] pb-3">
            <h3 className="font-display text-lg font-semibold text-[#15221D]">
              2-Minute Class Session Report &amp; Next Homework
            </h3>
            <p className="text-xs text-[#52635C]">
              Updates the learner’s Quran Progress Tracker and notifies both Student &amp; Guardian portals
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#15221D] mb-1">Student</label>
              <select
                value={logStudentId}
                onChange={(e) => setLogStudentId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5E1D6] rounded-md"
              >
                {state.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} (Age {s.age})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#15221D] mb-1">
                Surah / Ayah or Lesson Covered
              </label>
              <input
                type="text"
                required
                value={surahAyah}
                onChange={(e) => setSurahAyah(e.target.value)}
                placeholder="e.g., Surah Al-Mulk 19–24"
                className="w-full px-3 py-2 text-sm bg-white border border-[#E5E1D6] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#15221D] mb-1">
                Sabak / Memorization Note
              </label>
              <input
                type="text"
                value={sabakNote}
                onChange={(e) => setSabakNote(e.target.value)}
                placeholder="e.g., Clean Madd & Ghunnah; ready for Ayah 25"
                className="w-full px-3 py-2 text-sm bg-white border border-[#E5E1D6] rounded-md"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs text-[#52635C] mb-1">Tajweed (1–5)</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={tajweedScore}
                  onChange={(e) => setTajweedScore(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-sm font-mono bg-white border border-[#E5E1D6] rounded-md tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs text-[#52635C] mb-1">Fluency (1–5)</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={fluencyScore}
                  onChange={(e) => setFluencyScore(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-sm font-mono bg-white border border-[#E5E1D6] rounded-md tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs text-[#52635C] mb-1">Adab (1–5)</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={adabScore}
                  onChange={(e) => setAdabScore(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-sm font-mono bg-white border border-[#E5E1D6] rounded-md tabular-nums"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#15221D] mb-1">
              Mentor Feedback Summary
            </label>
            <textarea
              rows={2}
              value={teacherSummary}
              onChange={(e) => setTeacherSummary(e.target.value)}
              placeholder="Warm, constructive observations for the student and parent..."
              className="w-full px-3 py-2 text-sm bg-white border border-[#E5E1D6] rounded-md"
            />
          </div>

          <div className="pt-4 border-t border-[#F2EFE7] grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#15221D] mb-1">
                Assign Next Homework Title (optional)
              </label>
              <input
                type="text"
                value={nextHwTitle}
                onChange={(e) => setNextHwTitle(e.target.value)}
                placeholder="e.g., Recite Surah Al-Mulk 19–24 daily after Fajr"
                className="w-full px-3 py-2 text-sm bg-white border border-[#E5E1D6] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#15221D] mb-1">
                Homework Instructions
              </label>
              <input
                type="text"
                value={nextHwInstructions}
                onChange={(e) => setNextHwInstructions(e.target.value)}
                placeholder="Focus on stopping signs and Qalqalah letters"
                className="w-full px-3 py-2 text-sm bg-white border border-[#E5E1D6] rounded-md"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{busy ? 'Saving...' : 'Save Session & Publish to Portals'}</span>
            </button>
          </div>
        </form>
      )}

      {activeTab === 'trials' && (
        <div className="space-y-4">
          {openRequests.map((req) => {
            const crs = courses.find((c) => c.id === req.courseId);
            return (
              <div
                key={req.id}
                className="bg-white border border-[#E5E1D6] rounded-lg p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 text-xs">
                  <p className="text-[#52635C]">
                    <span className="font-semibold text-[#B08D57]">{ui.flowLabels[req.flowType]}</span>
                    <span aria-hidden="true" className="mx-1.5">·</span>
                    <span className="capitalize">{req.applicantRole}</span>
                    <span aria-hidden="true" className="mx-1.5">·</span>
                    <span className="font-mono">{req.timezone}</span>
                  </p>
                  <h4 className="font-display text-lg font-semibold text-[#15221D]">
                    {req.studentName} (Age {req.studentAge})
                    {req.guardianName ? ` · Guardian: ${req.guardianName}` : ''}
                  </h4>
                  <p className="text-[#52635C]">
                    Track: {crs ? resolveTranslation(crs.translations, lang).value.title : req.courseId} ·{' '}
                    WhatsApp: <span className="font-mono">{req.whatsapp}</span>
                  </p>
                  {req.requestedSlotUtc && (
                    <p className="text-[#0F4C3A] font-mono tabular-nums flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Slot: {formatTz(req.requestedSlotUtc, teacher?.timezone || 'UTC')}</span>
                    </p>
                  )}
                  {req.notes && <p className="text-[#15221D] italic">“{req.notes}”</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    value={convertPkgById[req.id] || req.packageId || packages[1]?.id || ''}
                    onChange={(e) =>
                      setConvertPkgById((p) => ({ ...p, [req.id]: e.target.value }))
                    }
                    className="px-3 py-2 text-xs bg-[#FAF8F3] border border-[#E5E1D6] rounded-md"
                  >
                    {packages.map((p) => (
                      <option key={p.id} value={p.id}>
                        {resolveTranslation(p.translations, 'en').value.name} (${p.monthlyFeeUsd}/mo)
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleConvertRequest(req.id)}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    Convert to Enrolled Student
                  </button>
                </div>
              </div>
            );
          })}
          {openRequests.length === 0 && (
            <div className="bg-white border border-[#E5E1D6] rounded-lg p-8 text-center text-sm text-[#52635C]">
              All trial and onboarding requests have been processed.
            </div>
          )}
        </div>
      )}

      {activeTab === 'availability' && (
        <div className="bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-5">
          <div className="border-b border-[#F2EFE7] pb-3">
            <h3 className="font-display text-lg font-semibold text-[#15221D]">
              Weekly Teaching Availability (UTC Windows)
            </h3>
            <p className="text-xs text-[#52635C]">
              International students automatically see these windows converted to their local country timezone.
            </p>
          </div>

          <div className="space-y-2">
            {availability.map((slot, idx) => (
              <div
                key={`${slot.dayOfWeek}-${slot.startHourUtc}-${idx}`}
                className="flex items-center justify-between px-4 py-2.5 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md text-xs"
              >
                <span className="font-medium text-[#15221D] flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-[#0F4C3A]" />
                  <span>{DAY_NAMES[slot.dayOfWeek]}</span>
                  <span className="font-mono tabular-nums text-[#52635C]">
                    {String(slot.startHourUtc).padStart(2, '0')}:00 –{' '}
                    {String(slot.endHourUtc).padStart(2, '0')}:00 UTC
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setAvailability((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-[#B91C1C] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end pt-3 border-t border-[#F2EFE7]">
            <div>
              <label className="block text-xs text-[#52635C] mb-1">Day</label>
              <select
                value={newDay}
                onChange={(e) => setNewDay(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs bg-white border border-[#E5E1D6] rounded-md"
              >
                {DAY_NAMES.map((name, i) => (
                  <option key={name} value={i}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#52635C] mb-1">Start Hour (UTC)</label>
              <input
                type="number"
                min={0}
                max={22}
                value={newStartUtc}
                onChange={(e) => setNewStartUtc(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#E5E1D6] rounded-md tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-[#52635C] mb-1">End Hour (UTC)</label>
              <input
                type="number"
                min={1}
                max={24}
                value={newEndUtc}
                onChange={(e) => setNewEndUtc(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#E5E1D6] rounded-md tabular-nums"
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
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#15221D] border border-[#E5E1D6] bg-[#FAF8F3] hover:border-[#0F4C3A] rounded-md cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Window</span>
            </button>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleSaveAvailability}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Saving...' : 'Save Weekly Schedule'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
