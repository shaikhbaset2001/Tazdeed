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

  const [selectedCourseId, setSelectedCourseId] = useState(initialCourse?.id || courses[0]?.id || '');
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
    setSelectedCourseId(initialCourse?.id || courses[0]?.id || '');
    setSelectedPackageId(initialPackage?.id || '');
    setResult(null);
    setError(null);
    setSelectedSlotUtc('');
    setAssessmentAnswers({});
  }, [open, initialCourse, initialPackage, courses]);

  const activeCourse = courses.find((c) => c.id === selectedCourseId) || courses[0];
  const activePackage = packages.find((p) => p.id === selectedPackageId);

  // Polymorphic onboarding flow: package setting takes precedence if chosen from Tuition card, otherwise course setting
  const activeFlow: OnboardingFlowType =
    activePackage?.onboardingFlow ?? activeCourse?.onboardingFlow ?? 'trial_then_subscribe';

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

  if (!open || !activeCourse) return null;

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
    if (needsSlotPicker && !selectedSlotUtc) {
      setError('Please pick a preferred 1-on-1 time slot in your timezone.');
      return;
    }

    setSubmitting(true);
    try {
      let meetLink: string | undefined;
      let googleEventId: string | undefined;
      let calendarCreated = false;

      // If Google Workspace is signed in and a slot was picked, create a real Google Calendar + Meet event
      const googleToken = getGoogleWorkspaceToken();
      if (googleToken && selectedSlotUtc) {
        try {
          const courseTitle = resolveTranslation(activeCourse.translations, 'en').value.title;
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
          // Gracefully continue with academy booking even if Calendar scope isn't active for public user
        }
      }

      const res = await tazdeedApi.submitOnboarding({
        flowType: activeFlow,
        courseId: activeCourse.id,
        packageId: activePackage?.id,
        applicantRole,
        studentName: studentName.trim(),
        studentAge: Number(studentAge) || 10,
        guardianName: applicantRole === 'guardian' ? guardianName.trim() || studentName.trim() : undefined,
        email: email.trim(),
        whatsapp: whatsapp.trim(),
        timezone,
        preferredLanguage: lang,
        requestedSlotUtc: needsSlotPicker ? selectedSlotUtc : undefined,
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
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="w-full max-w-2xl bg-[#FAF8F3] border border-[#E5E1D6] rounded-lg shadow-2xl overflow-hidden my-8">
        <div className="px-6 py-4 bg-white border-b border-[#E5E1D6] flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-[#B08D57] font-medium">{ui.flowLabels[activeFlow]}</p>
            <h2 id="onboarding-title" className="font-display text-xl font-semibold text-[#15221D]">
              {resolveTranslation(activeCourse.translations, lang).value.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 text-[#52635C] hover:text-[#15221D] rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 max-h-[80vh] overflow-y-auto">
          {result ? (
            <div className="bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-[#0F4C3A] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="font-display text-xl font-semibold text-[#15221D]">
                    {activeFlow === 'direct_checkout'
                      ? 'Enrollment Reserved — Complete Stripe Checkout'
                      : activeFlow === 'free_scholarship'
                        ? 'Scholarship Application Received'
                        : activeFlow === 'inquiry_consultation'
                          ? 'Consultation Request Received'
                          : 'Your 1-on-1 Session Is Confirmed'}
                  </h3>
                  <p className="text-sm text-[#52635C]">
                    Reference ID: <span className="font-mono text-[#15221D]">{result.request.id}</span>
                    {result.calendarCreated ? ' · Synced to Google Calendar' : ''}
                  </p>
                </div>
              </div>

              {result.request.requestedSlotUtc && (
                <div className="p-4 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md space-y-2 text-sm">
                  <p className="font-medium text-[#15221D] flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#0F4C3A]" />
                    <span className="tabular-nums">
                      {formatSlotLocal(result.request.requestedSlotUtc)} ({timezone})
                    </span>
                  </p>
                  {result.request.meetLink && (
                    <a
                      href={result.request.meetLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F4C3A] hover:underline"
                    >
                      <span>Google Meet Link: {result.request.meetLink}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              )}

              {activeFlow === 'direct_checkout' && result.stripePaymentLink && (
                <div className="p-4 bg-[#FAF8F3] border border-[#0F4C3A]/30 rounded-md flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-[#15221D]">
                      Proceed to Stripe Tuition Payment
                    </p>
                    <p className="text-xs text-[#52635C]">
                      Secure checkout configured by academy admin for this package.
                    </p>
                  </div>
                  <a
                    href={result.stripePaymentLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md whitespace-nowrap"
                  >
                    <span>Pay via Stripe</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              {activeFlow === 'free_scholarship' && activeCourse.flowConfig.scholarshipNote && (
                <div className="p-4 bg-white border border-[#E5E1D6] rounded-md text-xs leading-relaxed text-[#52635C]">
                  {activeCourse.flowConfig.scholarshipNote}
                </div>
              )}

              {/* Program & Applicant Role */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#15221D] mb-1.5">
                    Curriculum Track
                  </label>
                  <select
                    value={selectedCourseId}
                    onChange={(e) => setSelectedCourseId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E5E1D6] rounded-md focus:outline-none focus:border-[#0F4C3A]"
                  >
                    {courses
                      .filter((c) => c.isPublished)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {resolveTranslation(c.translations, lang).value.title}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#15221D] mb-1.5">
                    Enrolling As
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2EFE7] rounded-md">
                    <button
                      type="button"
                      onClick={() => setApplicantRole('guardian')}
                      className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                        applicantRole === 'guardian'
                          ? 'bg-white text-[#0F4C3A] shadow-xs'
                          : 'text-[#52635C]'
                      }`}
                    >
                      Guardian / Parent
                    </button>
                    <button
                      type="button"
                      onClick={() => setApplicantRole('student')}
                      className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                        applicantRole === 'student'
                          ? 'bg-white text-[#0F4C3A] shadow-xs'
                          : 'text-[#52635C]'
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
                  <label className="block text-xs font-medium text-[#15221D] mb-1.5">
                    Student Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="e.g., Yusuf Ahmed"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E5E1D6] rounded-md focus:outline-none focus:border-[#0F4C3A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#15221D] mb-1.5">
                    Student Age
                  </label>
                  <input
                    type="number"
                    min={3}
                    max={105}
                    required
                    value={studentAge}
                    onChange={(e) => setStudentAge(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E5E1D6] rounded-md focus:outline-none focus:border-[#0F4C3A] tabular-nums"
                  />
                </div>
                {applicantRole === 'guardian' && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#15221D] mb-1.5">
                      Guardian / Parent Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={guardianName}
                      onChange={(e) => setGuardianName(e.target.value)}
                      placeholder="e.g., Dr. Nadia Siddiqui"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E5E1D6] rounded-md focus:outline-none focus:border-[#0F4C3A]"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-[#15221D] mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E5E1D6] rounded-md focus:outline-none focus:border-[#0F4C3A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#15221D] mb-1.5">
                    WhatsApp Number (with country code)
                  </label>
                  <input
                    type="tel"
                    required
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="+44 7700 900123"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E5E1D6] rounded-md focus:outline-none focus:border-[#0F4C3A]"
                  />
                </div>
              </div>

              {/* Assessment Questions (for assessment_then_trial flow) */}
              {activeFlow === 'assessment_then_trial' && (
                <div className="space-y-3 p-4 bg-white border border-[#E5E1D6] rounded-md">
                  <p className="text-xs font-semibold text-[#0F4C3A]">
                    Quick Placement Assessment
                  </p>
                  {assessmentQuestions.map((q, idx) => (
                    <div key={idx}>
                      <label className="block text-xs text-[#15221D] mb-1">{q}</label>
                      <input
                        type="text"
                        required
                        value={assessmentAnswers[q] || ''}
                        onChange={(e) =>
                          setAssessmentAnswers((prev) => ({ ...prev, [q]: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-xs bg-[#FAF8F3] border border-[#E5E1D6] rounded-md focus:outline-none focus:border-[#0F4C3A]"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Timezone-Aware Slot Picker */}
              {needsSlotPicker && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-medium text-[#15221D] flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#0F4C3A]" />
                      <span>Select 1-on-1 Time Slot (auto-converted to your timezone)</span>
                    </label>
                    <select
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      className="text-xs px-2 py-1 bg-white border border-[#E5E1D6] rounded font-mono"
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
                        <div key={i} className="h-12 bg-[#F2EFE7] rounded animate-pulse" />
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pe-1">
                      {slots.slice(0, 12).map((slot) => {
                        const active = selectedSlotUtc === slot.utcIso;
                        return (
                          <button
                            key={`${slot.teacherId}-${slot.utcIso}`}
                            type="button"
                            onClick={() => setSelectedSlotUtc(slot.utcIso)}
                            className={`p-2.5 text-start rounded-md border text-xs transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#0F4C3A] text-white border-[#0F4C3A]'
                                : 'bg-white text-[#15221D] border-[#E5E1D6] hover:border-[#0F4C3A]'
                            }`}
                          >
                            <p className="font-mono font-medium tabular-nums">
                              {formatSlotLocal(slot.utcIso)}
                            </p>
                            <p className={active ? 'text-[#FAF8F3]/80' : 'text-[#52635C]'}>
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
                <label className="block text-xs font-medium text-[#15221D] mb-1.5">
                  {activeFlow === 'free_scholarship'
                    ? 'Tell us about your motivation & scholarship need'
                    : 'Goals, preferred days, or notes for the teacher (optional)'}
                </label>
                <textarea
                  rows={3}
                  required={activeFlow === 'free_scholarship' || activeFlow === 'inquiry_consultation'}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E5E1D6] rounded-md focus:outline-none focus:border-[#0F4C3A]"
                />
              </div>

              {error && (
                <p className="text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#E5E1D6]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-[#52635C] hover:text-[#15221D] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md transition-colors cursor-pointer disabled:opacity-50"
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
