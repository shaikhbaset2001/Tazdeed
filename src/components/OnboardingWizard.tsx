import { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, ExternalLink, X } from 'lucide-react';
import { getUiText, resolveTranslation } from '../i18n/languages';
import { tazdeedApi } from '../services/api';
import { createCalendarMeetEvent, getGoogleWorkspaceToken } from '../services/googleWorkspace';
import type {
  Course,
  LanguageCode,
  OnboardingFlowType,
  OnboardingRequest,
  TuitionPackage,
} from '../types/tazdeed';

interface OnboardingWizardProps {
  open: boolean;
  lang: LanguageCode;
  courses: Course[];
  packages: TuitionPackage[];
  initialCourse?: Course;
  initialPackage?: TuitionPackage;
  onClose: () => void;
  onCompleted?: () => void;
}

function isSafeExternalUrl(url?: string): boolean {
  if (!url) return false;
  return url.startsWith('https://') || url.startsWith('http://');
}

export function OnboardingWizard({
  open,
  lang,
  courses,
  packages,
  initialCourse,
  initialPackage,
  onClose,
  onCompleted,
}: OnboardingWizardProps) {
  const ui = getUiText(lang);
  const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const publishedCourses = courses.filter((c) => c.isPublished);

  const [selectedCourseId, setSelectedCourseId] = useState(
    initialCourse?.id || publishedCourses[0]?.id || ''
  );
  const [selectedPackageId, setSelectedPackageId] = useState(initialPackage?.id || '');
  const [applicantRole, setApplicantRole] = useState<'student' | 'guardian'>('guardian');
  const [studentName, setStudentName] = useState('');
  const [studentAge, setStudentAge] = useState('10');
  const [guardianName, setGuardianName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [timezone, setTimezone] = useState(detectedTz);
  const [notes, setNotes] = useState('');
  const [assessmentAnswers, setAssessmentAnswers] = useState<Record<string, string>>({});
  const [slots, setSlots] = useState<Array<{ utcIso: string; teacherId: string; teacherName: string }>>([]);
  const [selectedSlotUtc, setSelectedSlotUtc] = useState('');
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    request: OnboardingRequest;
    stripePaymentLink?: string;
    calendarCreated?: boolean;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedCourseId(initialCourse?.id || publishedCourses[0]?.id || '');
    setSelectedPackageId(initialPackage?.id || '');
    setResult(null);
    setError(null);
    setSelectedSlotUtc('');
    setAssessmentAnswers({});
  }, [open, initialCourse, initialPackage, courses]);

  const activeCourse =
    publishedCourses.find((c) => c.id === selectedCourseId) || publishedCourses[0];
  const activePackage = packages.find((p) => p.id === selectedPackageId);

  // Polymorphic onboarding flow; gracefully falls back to consultation if catalog is empty
  const activeFlow: OnboardingFlowType =
    activePackage?.onboardingFlow ??
    activeCourse?.onboardingFlow ??
    (publishedCourses.length === 0 ? 'inquiry_consultation' : 'trial_then_subscribe');

  const needsSlotPicker =
    activeFlow === 'trial_then_subscribe' ||
    activeFlow === 'assessment_then_trial' ||
    activeFlow === 'direct_checkout';

  const assessmentQuestions =
    activePackage?.flowConfig.assessmentQuestions ||
    activeCourse?.flowConfig.assessmentQuestions || [
      'Current Quran reading comfort level (Beginner / Reading with help / Fluent)?',
      'Primary goal for the next 6 months?',
    ];

  useEffect(() => {
    if (!open || !needsSlotPicker) return;
    setLoadingSlots(true);
    tazdeedApi
      .getAvailableSlots(undefined, 7)
      .then((res) => {
        setSlots(res.slots);
        if (res.slots[0]) setSelectedSlotUtc(res.slots[0].utcIso);
      })
      .catch(() => setSlots([]))
      .finally(() => setLoadingSlots(false));
  }, [open, needsSlotPicker]);

  if (!open) return null;

  const headingTitle = activeCourse
    ? resolveTranslation(activeCourse.translations, lang).value.title
    : ui.heroPrimaryCta;

  const formatSlotLocal = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: timezone,
      }).format(new Date(iso));
    } catch {
      return new Date(iso).toUTCString();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!studentName.trim() || !email.trim() || !whatsapp.trim()) {
      setError('Please complete learner name, email, and WhatsApp number.');
      return;
    }
    if (needsSlotPicker && slots.length > 0 && !selectedSlotUtc) {
      setError('Please pick a preferred 1-on-1 time slot in your timezone.');
      return;
    }

    setSubmitting(true);
    try {
      let meetLink: string | undefined;
      let googleEventId: string | undefined;
      let calendarCreated = false;

      const googleToken = getGoogleWorkspaceToken();
      if (googleToken && selectedSlotUtc) {
        try {
          const courseTitle = activeCourse
            ? resolveTranslation(activeCourse.translations, 'en').value.title
            : 'General Trial Consultation';
          const cal = await createCalendarMeetEvent(googleToken, {
            summary: `Tazdeed 1-on-1 Session — ${studentName.trim()} (${courseTitle})`,
            description: `Flow: ${ui.flowLabels[activeFlow]}\nStudent: ${studentName.trim()} (Age ${studentAge})\nWhatsApp: ${whatsapp.trim()}\nNotes: ${notes.trim() || 'None'}`,
            startUtcIso: selectedSlotUtc,
            durationMins: 30,
            attendeeEmails: [email.trim()],
          });
          meetLink = cal.meetLink;
          googleEventId = cal.eventId;
          calendarCreated = true;
        } catch {
          // Continue with academy booking if Calendar scope isn't active
        }
      }

      const res = await tazdeedApi.submitOnboarding({
        flowType: activeFlow,
        courseId: activeCourse?.id || 'general-inquiry',
        packageId: activePackage?.id,
        applicantRole,
        studentName: studentName.trim(),
        studentAge: Number(studentAge) || 10,
        guardianName:
          applicantRole === 'guardian' ? guardianName.trim() || studentName.trim() : undefined,
        email: email.trim(),
        whatsapp: whatsapp.trim(),
        timezone,
        preferredLanguage: lang,
        requestedSlotUtc: needsSlotPicker && selectedSlotUtc ? selectedSlotUtc : undefined,
        assessmentAnswers: activeFlow === 'assessment_then_trial' ? assessmentAnswers : undefined,
        notes: notes.trim() || undefined,
        meetLink,
        googleEventId,
      });

      setResult({ ...res, calendarCreated });
      onCompleted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1E1B4B]/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="w-full sm:max-w-2xl bg-[#FAF9F6] border-t sm:border border-[#E6E2D8] rounded-t-xl sm:rounded-lg shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]">
        <div className="px-5 sm:px-6 py-4 bg-white border-b border-[#E6E2D8] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <p className="text-xs text-[#5C4033] font-medium truncate">{ui.flowLabels[activeFlow]}</p>
            <h2
              id="onboarding-title"
              className="font-display text-lg sm:text-xl font-bold text-[#1E1B4B] truncate"
            >
              {headingTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex items-center justify-center w-11 h-11 text-[#475569] hover:text-[#1E1B4B] rounded-md cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto flex-1">
          {result ? (
            <div className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-[#1E1B4B] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="font-display text-xl font-bold text-[#1E1B4B]">
                    {activeFlow === 'direct_checkout'
                      ? 'Enrollment Reserved — Complete Stripe Checkout'
                      : activeFlow === 'free_scholarship'
                        ? 'Scholarship Application Received'
                        : activeFlow === 'inquiry_consultation'
                          ? 'Consultation Request Received'
                          : 'Your 1-on-1 Session Request Is Confirmed'}
                  </h3>
                  <p className="text-sm text-[#475569]">
                    Reference ID:{' '}
                    <span className="font-mono text-[#1E1B4B] tabular-nums">
                      {result.request.id}
                    </span>
                    {result.calendarCreated ? ' · Synced to Google Calendar' : ''}
                  </p>
                </div>
              </div>

              {result.request.requestedSlotUtc && (
                <div className="p-4 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md space-y-2 text-sm">
                  <p className="font-medium text-[#1E1B4B] flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#F59E0B] shrink-0" />
                    <span className="tabular-nums">
                      {formatSlotLocal(result.request.requestedSlotUtc)} ({timezone})
                    </span>
                  </p>
                  {isSafeExternalUrl(result.request.meetLink) && (
                    <a
                      href={result.request.meetLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E1B4B] hover:underline break-all"
                    >
                      <span>Google Meet Link: {result.request.meetLink}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  )}
                </div>
              )}

              {activeFlow === 'direct_checkout' && isSafeExternalUrl(result.stripePaymentLink) && (
                <div className="p-4 bg-[#FAF9F6] border border-[#1E1B4B]/25 rounded-md flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-[#1E1B4B]">
                      Proceed to Stripe Tuition Payment
                    </p>
                    <p className="text-xs text-[#475569]">
                      Secure checkout configured by academy admin for this package.
                    </p>
                  </div>
                  <a
                    href={result.stripePaymentLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 min-h-11 px-4 py-2 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md whitespace-nowrap"
                  >
                    <span>Pay via Stripe</span>
                    <ExternalLink className="w-3.5 h-3.5 text-[#F59E0B]" />
                  </a>
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-11 px-5 py-2 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {activeFlow === 'free_scholarship' && activeCourse?.flowConfig.scholarshipNote && (
                <div className="p-4 bg-white border border-[#E6E2D8] rounded-md text-xs leading-relaxed text-[#475569]">
                  {activeCourse.flowConfig.scholarshipNote}
                </div>
              )}

              {/* Program & Applicant Role */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {publishedCourses.length > 0 ? (
                  <div>
                    <label className="block text-xs font-medium text-[#1E1B4B] mb-1.5">
                      Curriculum Track
                    </label>
                    <select
                      value={selectedCourseId}
                      onChange={(e) => setSelectedCourseId(e.target.value)}
                      className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
                    >
                      {publishedCourses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {resolveTranslation(c.translations, lang).value.title}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="p-3 bg-white border border-[#E6E2D8] rounded-md flex flex-col justify-center">
                    <p className="text-xs font-semibold text-[#1E1B4B]">General Trial / Consultation</p>
                    <p className="text-[11px] text-[#475569] mt-0.5">
                      Share your goals and our academic team will match your program.
                    </p>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#1E1B4B] mb-1.5">
                    Enrolling As
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-[#F3F1EC] rounded-md">
                    <button
                      type="button"
                      onClick={() => setApplicantRole('guardian')}
                      className={`min-h-9 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                        applicantRole === 'guardian'
                          ? 'bg-white text-[#1E1B4B] font-semibold shadow-xs'
                          : 'text-[#475569]'
                      }`}
                    >
                      Guardian / Parent
                    </button>
                    <button
                      type="button"
                      onClick={() => setApplicantRole('student')}
                      className={`min-h-9 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                        applicantRole === 'student'
                          ? 'bg-white text-[#1E1B4B] font-semibold shadow-xs'
                          : 'text-[#475569]'
                      }`}
                    >
                      Adult Student
                    </button>
                  </div>
                </div>
              </div>

              {/* Learner & Contact Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#1E1B4B] mb-1.5">
                    Student Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Full name"
                    className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1E1B4B] mb-1.5">
                    Student Age
                  </label>
                  <input
                    type="number"
                    min={3}
                    max={105}
                    required
                    value={studentAge}
                    onChange={(e) => setStudentAge(e.target.value)}
                    className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B] tabular-nums"
                  />
                </div>
                {applicantRole === 'guardian' && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#1E1B4B] mb-1.5">
                      Guardian / Parent Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={guardianName}
                      onChange={(e) => setGuardianName(e.target.value)}
                      placeholder="Parent or guardian full name"
                      className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-[#1E1B4B] mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1E1B4B] mb-1.5">
                    WhatsApp Number (with country code)
                  </label>
                  <input
                    type="tel"
                    required
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="+880 / +44 / +1..."
                    className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
                  />
                </div>
              </div>

              {/* Assessment Questions */}
              {activeFlow === 'assessment_then_trial' && (
                <div className="space-y-3 p-4 bg-white border border-[#E6E2D8] rounded-md">
                  <p className="text-xs font-semibold text-[#1E1B4B]">Quick Placement Assessment</p>
                  {assessmentQuestions.map((q, idx) => (
                    <div key={idx}>
                      <label className="block text-xs text-[#1E293B] mb-1">{q}</label>
                      <input
                        type="text"
                        required
                        value={assessmentAnswers[q] || ''}
                        onChange={(e) =>
                          setAssessmentAnswers((prev) => ({ ...prev, [q]: e.target.value }))
                        }
                        className="w-full min-h-10 px-3 py-2 text-xs bg-[#FAF9F6] text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Timezone-Aware Slot Picker */}
              {needsSlotPicker && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-medium text-[#1E1B4B] flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#F59E0B]" />
                      <span>Select 1-on-1 Time Slot (auto-converted to your timezone)</span>
                    </label>
                    <select
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      className="min-h-9 text-xs px-2.5 py-1 bg-white text-[#1E293B] border border-[#E6E2D8] rounded font-mono"
                    >
                      {[
                        detectedTz,
                        'Europe/London',
                        'America/New_York',
                        'America/Toronto',
                        'Australia/Sydney',
                        'Asia/Dubai',
                        'Asia/Dhaka',
                      ]
                        .filter((v, i, arr) => arr.indexOf(v) === i)
                        .map((tz) => (
                          <option key={tz} value={tz}>
                            {tz}
                          </option>
                        ))}
                    </select>
                  </div>

                  {loadingSlots ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {Array.from({ length: 6 }).map((_, i) => (
                        <div key={i} className="h-12 bg-[#F3F1EC] rounded animate-pulse" />
                      ))}
                    </div>
                  ) : slots.length === 0 ? (
                    <p className="text-xs text-[#475569] bg-white border border-[#E6E2D8] rounded-md p-3">
                      No fixed teacher slots are published yet — submit your request and our team will coordinate a convenient time in {timezone}.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pe-1">
                      {slots.slice(0, 12).map((slot) => {
                        const active = selectedSlotUtc === slot.utcIso;
                        return (
                          <button
                            key={`${slot.teacherId}-${slot.utcIso}`}
                            type="button"
                            onClick={() => setSelectedSlotUtc(slot.utcIso)}
                            className={`min-h-11 p-2.5 text-start rounded-md border text-xs transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#1E1B4B] text-[#FAF9F6] border-[#1E1B4B]'
                                : 'bg-white text-[#1E293B] border-[#E6E2D8] hover:border-[#1E1B4B]'
                            }`}
                          >
                            <p className="font-mono font-medium tabular-nums">
                              {formatSlotLocal(slot.utcIso)}
                            </p>
                            <p className={active ? 'text-[#FAF9F6]/80' : 'text-[#475569]'}>
                              {slot.teacherName}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#1E1B4B] mb-1.5">
                  {activeFlow === 'free_scholarship'
                    ? 'Tell us about your motivation & scholarship need'
                    : 'Goals, preferred days, or notes for the teacher'}
                </label>
                <textarea
                  rows={3}
                  required={
                    activeFlow === 'free_scholarship' || activeFlow === 'inquiry_consultation'
                  }
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
                />
              </div>

              {error && (
                <p className="text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
                  {error}
                </p>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-3 border-t border-[#E6E2D8]">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-11 px-4 py-2 text-xs font-medium text-[#475569] hover:text-[#1E1B4B] border border-[#E6E2D8] sm:border-0 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-11 px-5 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md transition-colors cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : ui.flowCtas[activeFlow]}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
