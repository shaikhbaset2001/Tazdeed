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

function isSafeExternalUrl(url?: string): boolean {
  if (!url) return false;
  return url.startsWith('https://') || url.startsWith('http://');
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
      <div className="bg-white border border-[#E6E2D8] rounded-lg p-8 text-center space-y-2">
        <p className="font-display text-lg font-semibold text-[#1E1B4B]">No student profile found</p>
        <p className="text-sm text-[#475569]">Please contact Tazdeed Admin to activate your enrollment.</p>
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

  const formatLocal = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: student.timezone || 'UTC',
      }).format(new Date(iso));
    } catch {
      return new Date(iso).toUTCString();
    }
  };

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
      await tazdeedApi.submitHomework(token, hwId, {
        note,
        recordingUrl: recordingUrl || undefined,
      });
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
      <div className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs text-[#5C4033] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span>
              {course ? resolveTranslation(course.translations, lang).value.title : '1-on-1 Program'}
            </span>
            <span aria-hidden="true" className="text-[#F59E0B]">·</span>
            <span>Instructor: {teacher?.name || 'Assigned Mentor'}</span>
            <span aria-hidden="true" className="text-[#F59E0B]">·</span>
            <span className="font-mono text-[#475569]">{student.timezone}</span>
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1E1B4B]">
            As-salamu alaykum, {student.fullName}
          </h2>
          {nextSession ? (
            <p className="text-sm text-[#1E1B4B] font-medium flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#F59E0B] shrink-0" />
              <span className="tabular-nums">
                Next 1-on-1 Class: {formatLocal(nextSession.scheduledStartUtc)} ({nextSession.durationMins} min)
              </span>
            </p>
          ) : (
            <p className="text-sm text-[#475569]">No upcoming class scheduled yet.</p>
          )}
        </div>

        {nextSession && isSafeExternalUrl(nextSession.meetLink) && (
          <a
            href={nextSession.meetLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Video className="w-4 h-4 text-[#F59E0B]" />
            <span>Join Google Meet</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F3F1EC] rounded-lg w-full sm:w-fit no-print">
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

      {feedback && (
        <div className="px-4 py-3 text-xs font-medium text-[#1E1B4B] bg-white border border-[#1E1B4B]/25 rounded-md">
          {feedback}
        </div>
      )}

      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Quran & Hifz Progress */}
          <div className="lg:col-span-7 bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-[#F3F1EC] pb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-[#1E1B4B]">
                  Quran &amp; Hifz Mastery
                </h3>
                <p className="text-xs text-[#475569]">Updated by your teacher after each session</p>
              </div>
              <BookOpen className="w-5 h-5 text-[#F59E0B]" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
              <div className="p-3.5 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md">
                <p className="text-xs text-[#5C4033]">Current Surah</p>
                <p className="text-sm font-semibold text-[#1E1B4B] mt-1">
                  {student.quranProgress.currentSurah}
                </p>
              </div>
              <div className="p-3.5 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md">
                <p className="text-xs text-[#5C4033]">Juz Completed</p>
                <p className="font-mono text-lg font-semibold text-[#1E1B4B] mt-1 tabular-nums">
                  {student.quranProgress.juzCompleted} / 30
                </p>
              </div>
              <div className="p-3.5 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md">
                <p className="text-xs text-[#5C4033]">Tajweed Fluency</p>
                <p className="font-mono text-lg font-semibold text-[#D97706] mt-1 tabular-nums">
                  {student.quranProgress.tajweedLevel}%
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#475569]">Tajweed Accuracy Index</span>
                <span className="font-mono font-medium text-[#1E1B4B] tabular-nums">
                  {student.quranProgress.tajweedLevel}%
                </span>
              </div>
              <div className="h-2 w-full bg-[#F3F1EC] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#1E1B4B] rounded-full transition-all"
                  style={{ width: `${Math.min(100, Math.max(0, student.quranProgress.tajweedLevel))}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#F3F1EC] text-xs">
              <div>
                <p className="text-[#5C4033]">Sabak (New Lesson)</p>
                <p className="font-medium text-[#1E1B4B] mt-1">{student.quranProgress.hifzSabak}</p>
              </div>
              <div>
                <p className="text-[#5C4033]">Sabki (Recent Review)</p>
                <p className="font-medium text-[#1E1B4B] mt-1">{student.quranProgress.hifzSabki}</p>
              </div>
              <div>
                <p className="text-[#5C4033]">Manzil (Retention)</p>
                <p className="font-medium text-[#1E1B4B] mt-1">{student.quranProgress.hifzManzil}</p>
              </div>
            </div>
          </div>

          {/* Recent & Upcoming Sessions */}
          <div className="lg:col-span-5 bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-[#1E1B4B] border-b border-[#F3F1EC] pb-3">
              Class History &amp; Upcoming
            </h3>
            <div className="divide-y divide-[#F3F1EC]">
              {state.sessions.map((ses) => (
                <div key={ses.id} className="py-3 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-medium text-[#1E1B4B] tabular-nums">
                      {formatLocal(ses.scheduledStartUtc)}
                    </span>
                    <span
                      className={`font-semibold capitalize ${
                        ses.status === 'completed'
                          ? 'text-[#15803D]'
                          : ses.status === 'scheduled'
                            ? 'text-[#1E1B4B]'
                            : 'text-[#D97706]'
                      }`}
                    >
                      {ses.status}
                    </span>
                  </div>
                  {ses.surahAyahCovered && (
                    <p className="text-[#1E293B] font-medium">{ses.surahAyahCovered}</p>
                  )}
                  {ses.teacherSummary && <p className="text-[#475569]">{ses.teacherSummary}</p>}
                  {ses.status === 'completed' && ses.tajweedScore && (
                    <p className="font-mono text-[#5C4033] tabular-nums">
                      Tajweed {ses.tajweedScore}/5 · Fluency {ses.fluencyScore}/5 · Adab {ses.adabScore}/5
                    </p>
                  )}
                </div>
              ))}
              {state.sessions.length === 0 && (
                <p className="py-6 text-xs text-[#475569] text-center">No sessions recorded yet.</p>
              )}
            </div>
            {completedSessions.length > 0 && (
              <p className="text-xs text-[#475569] pt-2 border-t border-[#F3F1EC] tabular-nums">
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
              className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs text-[#5C4033] font-mono tabular-nums">
                    Due {hw.dueDate} · Status:{' '}
                    <span className="capitalize font-semibold text-[#1E1B4B]">{hw.status}</span>
                  </p>
                  <h3 className="font-display text-lg font-bold text-[#1E1B4B]">{hw.title}</h3>
                  <p className="text-sm text-[#475569]">{hw.instructions}</p>
                </div>
                {hw.status !== 'assigned' && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D]">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Submitted</span>
                  </span>
                )}
              </div>

              {hw.studentSubmissionNote && (
                <div className="p-3 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md text-xs text-[#1E293B]">
                  <span className="font-semibold text-[#1E1B4B]">Your Note:</span>{' '}
                  {hw.studentSubmissionNote}
                </div>
              )}

              {hw.status === 'assigned' && (
                <div className="pt-3 border-t border-[#F3F1EC] grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-6">
                    <label className="block text-xs text-[#475569] mb-1">
                      Practice Notes / Reflection
                    </label>
                    <input
                      type="text"
                      value={noteById[hw.id] || ''}
                      onChange={(e) => setNoteById((p) => ({ ...p, [hw.id]: e.target.value }))}
                      placeholder="Notes on your daily recitation practice"
                      className="w-full min-h-11 px-3 py-2 text-xs bg-[#FAF9F6] text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label className="block text-xs text-[#475569] mb-1">
                      Recording / Drive Link (optional)
                    </label>
                    <input
                      type="url"
                      value={urlById[hw.id] || ''}
                      onChange={(e) => setUrlById((p) => ({ ...p, [hw.id]: e.target.value }))}
                      placeholder="https://drive.google.com/..."
                      className="w-full min-h-11 px-3 py-2 text-xs bg-[#FAF9F6] text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <button
                      type="button"
                      disabled={submittingId === hw.id}
                      onClick={() => handleSubmitHomework(hw.id)}
                      className="w-full min-h-11 px-3 py-2 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50"
                    >
                      {submittingId === hw.id ? 'Sending...' : 'Submit'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
          {state.homework.length === 0 && (
            <div className="bg-white border border-[#E6E2D8] rounded-lg p-8 text-center text-sm text-[#475569]">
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
              className="inline-flex items-center gap-2 min-h-11 px-4 py-2 text-xs font-medium text-[#1E1B4B] bg-white border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer"
            >
              <Printer className="w-4 h-4 text-[#F59E0B]" />
              <span>Print / Save PDF</span>
            </button>
          </div>
          {state.reports.map((rep) => (
            <article
              key={rep.id}
              className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F3F1EC] pb-3">
                <div>
                  <p className="font-mono text-xs font-semibold text-[#D97706]">{rep.monthKey}</p>
                  <h3 className="font-display text-xl font-bold text-[#1E1B4B]">
                    Monthly Progress Report · {student.fullName}
                  </h3>
                </div>
                <p className="font-mono text-xs text-[#1E1B4B] tabular-nums">
                  Attendance: {rep.attendanceRate}% · {rep.sessionsCompleted} sessions
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <p className="text-[#5C4033]">Quran Milestone</p>
                  <p className="font-semibold text-[#1E1B4B] mt-1">{rep.quranMilestone}</p>
                </div>
                <div>
                  <p className="text-[#5C4033]">Tajweed Rubric</p>
                  <p className="font-mono font-semibold text-[#1E1B4B] mt-1 tabular-nums">
                    {rep.tajweedRating} / 5
                  </p>
                </div>
                <div>
                  <p className="text-[#5C4033]">Memorization Consistency</p>
                  <p className="font-mono font-semibold text-[#1E1B4B] mt-1 tabular-nums">
                    {rep.memorizationRating} / 5
                  </p>
                </div>
              </div>
              <p className="text-sm text-[#475569] leading-relaxed pt-2 border-t border-[#F3F1EC]">
                <span className="font-semibold text-[#1E1B4B]">Character &amp; Mentor Reflection: </span>
                {rep.characterReflection}
              </p>
            </article>
          ))}
          {state.reports.length === 0 && (
            <div className="bg-white border border-[#E6E2D8] rounded-lg p-8 text-center text-sm text-[#475569]">
              Monthly reports are published at the end of each teaching month.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
