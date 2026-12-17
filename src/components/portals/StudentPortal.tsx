import { useState } from 'react';
import { BookOpen, Calendar, CheckCircle2, ExternalLink, Printer, Video } from 'lucide-react';
import { resolveTranslation } from '../../i18n/languages';
import { tazdeedApi } from '../../services/api';
import type {
  Course,
  LanguageCode,
  PortalStatePayload,
  Teacher,
} from '../../types/tazdeed';

interface StudentPortalProps {
  token: string;
  lang: LanguageCode;
  courses: Course[];
  teachers: Teacher[];
  state: PortalStatePayload;
  onRefresh: () => Promise<void>;
}

export function StudentPortal({
  token,
  lang,
  courses,
  teachers,
  state,
  onRefresh,
}: StudentPortalProps) {
  const student = state.students[0];
  const [activeTab, setActiveTab] = useState<'overview' | 'homework' | 'reports'>('overview');
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [urlById, setUrlById] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!student) {
    return (
      <div className="bg-white border border-[#E5E1D6] rounded-lg p-8 text-center space-y-2">
        <p className="font-display text-lg font-semibold text-[#15221D]">No student profile found</p>
        <p className="text-sm text-[#52635C]">Please contact Tazdeed Admin to activate your enrollment.</p>
      </div>
    );
  }

  const course = courses.find((c) => c.id === student.courseId);
  const teacher = teachers.find((t) => t.id === student.teacherId);
  const upcomingSessions = state.sessions
    .filter((s) => s.status === 'scheduled')
    .sort((a, b) => a.scheduledStartUtc.localeCompare(b.scheduledStartUtc));
  const completedSessions = state.sessions.filter((s) => s.status === 'completed');
  const nextSession = upcomingSessions[0];

  const formatLocal = (iso: string) =>
    new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: student.timezone || 'UTC',
    }).format(new Date(iso));

  const handleSubmitHomework = async (hwId: string) => {
    const note = (noteById[hwId] || '').trim();
    const recordingUrl = (urlById[hwId] || '').trim();
    if (!note && !recordingUrl) {
      setFeedback('Add practice notes or an https recording link before submitting.');
      return;
    }
    setSubmittingId(hwId);
    setFeedback(null);
    try {
      await tazdeedApi.submitHomework(token, hwId, { note, recordingUrl: recordingUrl || undefined });
      await onRefresh();
      setFeedback('Homework submitted to your teacher.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to submit homework.');
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Next 1-on-1 Class Banner */}
      <div className="bg-white border border-[#E5E1D6] rounded-lg p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs text-[#52635C]">
            {course ? resolveTranslation(course.translations, lang).value.title : '1-on-1 Program'}
            <span aria-hidden="true" className="mx-1.5">·</span>
            <span>Instructor: {teacher?.name || 'Assigned Mentor'}</span>
            <span aria-hidden="true" className="mx-1.5">·</span>
            <span className="font-mono">{student.timezone}</span>
          </p>
          <h2 className="font-display text-2xl font-semibold text-[#15221D]">
            As-salamu alaykum, {student.fullName}
          </h2>
          {nextSession ? (
            <p className="text-sm text-[#0F4C3A] font-medium flex items-center gap-2">
              <Calendar className="w-4 h-4 shrink-0" />
              <span className="tabular-nums">
                Next 1-on-1 Class: {formatLocal(nextSession.scheduledStartUtc)} ({nextSession.durationMins} min)
              </span>
            </p>
          ) : (
            <p className="text-sm text-[#52635C]">No upcoming class scheduled yet.</p>
          )}
        </div>

        {nextSession && (
          <a
            href={nextSession.meetLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Video className="w-4 h-4" />
            <span>Join Google Meet</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>

      {/* Section Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#F2EFE7] rounded-lg w-fit no-print">
        {(
          [
            { id: 'overview', label: 'Quran Progress & Schedule' },
            { id: 'homework', label: `Homework (${state.homework.length})` },
            { id: 'reports', label: `Monthly Reports (${state.reports.length})` },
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

      {feedback && (
        <div className="px-4 py-2.5 text-xs font-medium text-[#0F4C3A] bg-white border border-[#0F4C3A]/30 rounded-md">
          {feedback}
        </div>
      )}

      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Quran & Hifz Progress */}
          <div className="lg:col-span-7 bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-[#F2EFE7] pb-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#15221D]">
                  Quran &amp; Hifz Mastery
                </h3>
                <p className="text-xs text-[#52635C]">Updated by your teacher after each session</p>
              </div>
              <BookOpen className="w-5 h-5 text-[#B08D57]" />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <div className="p-3.5 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md">
                <p className="text-xs text-[#52635C]">Current Surah</p>
                <p className="text-sm font-semibold text-[#15221D] mt-1">
                  {student.quranProgress.currentSurah}
                </p>
              </div>
              <div className="p-3.5 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md">
                <p className="text-xs text-[#52635C]">Juz Completed</p>
                <p className="font-mono text-lg font-semibold text-[#15221D] mt-1 tabular-nums">
                  {student.quranProgress.juzCompleted} / 30
                </p>
              </div>
              <div className="p-3.5 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md">
                <p className="text-xs text-[#52635C]">Tajweed Fluency</p>
                <p className="font-mono text-lg font-semibold text-[#0F4C3A] mt-1 tabular-nums">
                  {student.quranProgress.tajweedLevel}%
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#52635C]">Tajweed Accuracy Index</span>
                <span className="font-mono font-medium text-[#15221D] tabular-nums">
                  {student.quranProgress.tajweedLevel}% · Proficient Pace
                </span>
              </div>
              <div className="h-2 w-full bg-[#F2EFE7] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#0F4C3A] rounded-full transition-all"
                  style={{ width: `${student.quranProgress.tajweedLevel}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#F2EFE7] text-xs">
              <div>
                <p className="text-[#52635C]">Sabak (New Lesson)</p>
                <p className="font-medium text-[#15221D] mt-1">{student.quranProgress.hifzSabak}</p>
              </div>
              <div>
                <p className="text-[#52635C]">Sabki (Recent Review)</p>
                <p className="font-medium text-[#15221D] mt-1">{student.quranProgress.hifzSabki}</p>
              </div>
              <div>
                <p className="text-[#52635C]">Manzil (Retention)</p>
                <p className="font-medium text-[#15221D] mt-1">{student.quranProgress.hifzManzil}</p>
              </div>
            </div>
          </div>

          {/* Recent & Upcoming Sessions */}
          <div className="lg:col-span-5 bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold text-[#15221D] border-b border-[#F2EFE7] pb-3">
              Class History &amp; Upcoming
            </h3>
            <div className="divide-y divide-[#F2EFE7]">
              {state.sessions.map((ses) => (
                <div key={ses.id} className="py-3 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-medium text-[#15221D] tabular-nums">
                      {formatLocal(ses.scheduledStartUtc)}
                    </span>
                    <span
                      className={`font-medium capitalize ${
                        ses.status === 'completed'
                          ? 'text-[#15803D]'
                          : ses.status === 'scheduled'
                            ? 'text-[#0F4C3A]'
                            : 'text-[#B45309]'
                      }`}
                    >
                      {ses.status}
                    </span>
                  </div>
                  {ses.surahAyahCovered && (
                    <p className="text-[#15221D] font-medium">{ses.surahAyahCovered}</p>
                  )}
                  {ses.teacherSummary && <p className="text-[#52635C]">{ses.teacherSummary}</p>}
                  {ses.status === 'completed' && ses.tajweedScore && (
                    <p className="font-mono text-[#52635C] tabular-nums">
                      Tajweed {ses.tajweedScore}/5 · Fluency {ses.fluencyScore}/5 · Adab {ses.adabScore}/5
                    </p>
                  )}
                </div>
              ))}
              {state.sessions.length === 0 && (
                <p className="py-6 text-xs text-[#52635C] text-center">No sessions recorded yet.</p>
              )}
            </div>
            {completedSessions.length > 0 && (
              <p className="text-xs text-[#52635C] pt-2 border-t border-[#F2EFE7] tabular-nums">
                Completed sessions logged: {completedSessions.length}
              </p>
            )}
          </div>
        </div>
      )}

      {activeTab === 'homework' && (
        <div className="space-y-4">
          {state.homework.map((hw) => (
            <div
              key={hw.id}
              className="bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs text-[#52635C] font-mono tabular-nums">
                    Due {hw.dueDate} · Status:{' '}
                    <span className="capitalize font-semibold text-[#0F4C3A]">{hw.status}</span>
                  </p>
                  <h3 className="font-display text-lg font-semibold text-[#15221D]">{hw.title}</h3>
                  <p className="text-sm text-[#52635C]">{hw.instructions}</p>
                </div>
                {hw.status !== 'assigned' && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Submitted</span>
                  </span>
                )}
              </div>

              {hw.studentSubmissionNote && (
                <div className="p-3 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md text-xs text-[#15221D]">
                  <span className="font-semibold">Your Note:</span> {hw.studentSubmissionNote}
                </div>
              )}

              {hw.status === 'assigned' && (
                <div className="pt-3 border-t border-[#F2EFE7] grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-6">
                    <label className="block text-xs text-[#52635C] mb-1">
                      Practice Notes / Reflection
                    </label>
                    <input
                      type="text"
                      value={noteById[hw.id] || ''}
                      onChange={(e) => setNoteById((p) => ({ ...p, [hw.id]: e.target.value }))}
                      placeholder="e.g., Recited 10x after Maghrib with focus on Ghunnah"
                      className="w-full px-3 py-2 text-xs bg-[#FAF8F3] border border-[#E5E1D6] rounded-md focus:outline-none focus:border-[#0F4C3A]"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label className="block text-xs text-[#52635C] mb-1">
                      Recording / Drive Link (optional)
                    </label>
                    <input
                      type="url"
                      value={urlById[hw.id] || ''}
                      onChange={(e) => setUrlById((p) => ({ ...p, [hw.id]: e.target.value }))}
                      placeholder="https://drive.google.com/..."
                      className="w-full px-3 py-2 text-xs bg-[#FAF8F3] border border-[#E5E1D6] rounded-md focus:outline-none focus:border-[#0F4C3A]"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <button
                      type="button"
                      disabled={submittingId === hw.id}
                      onClick={() => handleSubmitHomework(hw.id)}
                      className="w-full px-3 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer disabled:opacity-50"
                    >
                      {submittingId === hw.id ? 'Sending...' : 'Submit'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
          {state.homework.length === 0 && (
            <div className="bg-white border border-[#E5E1D6] rounded-lg p-8 text-center text-sm text-[#52635C]">
              No homework assigned yet. New tasks from your teacher will appear here.
            </div>
          )}
        </div>
      )}

      {activeTab === 'reports' && (
        <div className="space-y-4">
          <div className="flex justify-end no-print">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#15221D] bg-white border border-[#E5E1D6] hover:border-[#0F4C3A] rounded-md cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>
          </div>
          {state.reports.map((rep) => (
            <article
              key={rep.id}
              className="bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F2EFE7] pb-3">
                <div>
                  <p className="font-mono text-xs text-[#B08D57]">{rep.monthKey}</p>
                  <h3 className="font-display text-xl font-semibold text-[#15221D]">
                    Monthly Progress Report · {student.fullName}
                  </h3>
                </div>
                <p className="font-mono text-xs text-[#0F4C3A] tabular-nums">
                  Attendance: {rep.attendanceRate}% · {rep.sessionsCompleted} sessions
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <p className="text-[#52635C]">Quran Milestone</p>
                  <p className="font-semibold text-[#15221D] mt-1">{rep.quranMilestone}</p>
                </div>
                <div>
                  <p className="text-[#52635C]">Tajweed Rubric</p>
                  <p className="font-mono font-semibold text-[#15221D] mt-1 tabular-nums">
                    {rep.tajweedRating} / 5
                  </p>
                </div>
                <div>
                  <p className="text-[#52635C]">Memorization Consistency</p>
                  <p className="font-mono font-semibold text-[#15221D] mt-1 tabular-nums">
                    {rep.memorizationRating} / 5
                  </p>
                </div>
              </div>
              <p className="text-sm text-[#52635C] leading-relaxed pt-2 border-t border-[#F2EFE7]">
                <span className="font-semibold text-[#15221D]">Character &amp; Mentor Reflection: </span>
                {rep.characterReflection}
              </p>
            </article>
          ))}
          {state.reports.length === 0 && (
            <div className="bg-white border border-[#E5E1D6] rounded-lg p-8 text-center text-sm text-[#52635C]">
              Monthly reports are published at the end of each teaching month.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
