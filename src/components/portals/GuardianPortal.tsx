import { useEffect, useState } from 'react';
import { Calendar, CreditCard, ExternalLink, Plus, Printer, Users, Video } from 'lucide-react';
import { resolveTranslation } from '../../i18n/languages';
import { tazdeedApi } from '../../services/api';
import { createCalendarMeetEvent, getGoogleWorkspaceToken } from '../../services/googleWorkspace';
import type {
  Course,
  LanguageCode,
  PortalStatePayload,
  Teacher,
  TuitionPackage,
} from '../../types/tazdeed';

interface GuardianPortalProps {
  token: string;
  lang: LanguageCode;
  courses: Course[];
  packages: TuitionPackage[];
  teachers: Teacher[];
  state: PortalStatePayload;
  onRefresh: () => Promise<void>;
}

function isSafeExternalUrl(url?: string): boolean {
  if (!url) return false;
  return url.startsWith('https://') || url.startsWith('http://');
}

export function GuardianPortal({
  token,
  lang,
  courses,
  packages,
  teachers,
  state,
  onRefresh,
}: GuardianPortalProps) {
  const guardian = state.guardians[0];
  const children = state.students;
  const [selectedChildId, setSelectedChildId] = useState<string>(children[0]?.id || '');
  const [activeTab, setActiveTab] = useState<'child' | 'billing' | 'schedule'>('child');
  const [showAddChild, setShowAddChild] = useState(false);

  // Add Child form
  const [childName, setChildName] = useState('');
  const [childAge, setChildAge] = useState('8');
  const [childEmail, setChildEmail] = useState('');
  const [childPassword, setChildPassword] = useState('');
  const [childCourseId, setChildCourseId] = useState(courses[0]?.id || '');
  const [childPackageId, setChildPackageId] = useState(packages[0]?.id || '');
  const [childTeacherId, setChildTeacherId] = useState(teachers[0]?.id || '');

  // Schedule slot booking for selected child
  const [slots, setSlots] = useState<Array<{ utcIso: string; teacherId: string; teacherName: string }>>([]);
  const [selectedSlotUtc, setSelectedSlotUtc] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (children.length > 0 && !children.some((c) => c.id === selectedChildId)) {
      setSelectedChildId(children[0].id);
    }
  }, [children, selectedChildId]);

  useEffect(() => {
    if (!childCourseId && courses[0]) setChildCourseId(courses[0].id);
    if (!childPackageId && packages[0]) setChildPackageId(packages[0].id);
    if (!childTeacherId && teachers[0]) setChildTeacherId(teachers[0].id);
  }, [courses, packages, teachers, childCourseId, childPackageId, childTeacherId]);

  const activeChild = children.find((c) => c.id === selectedChildId) || children[0];

  useEffect(() => {
    if (activeTab !== 'schedule' || !activeChild) return;
    tazdeedApi
      .getAvailableSlots(activeChild.teacherId || undefined, 7)
      .then((res) => {
        setSlots(res.slots);
        if (res.slots[0]) setSelectedSlotUtc(res.slots[0].utcIso);
      })
      .catch(() => setSlots([]));
  }, [activeTab, activeChild]);

  const formatLocal = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: guardian?.timezone || 'UTC',
      }).format(new Date(iso));
    } catch {
      return new Date(iso).toUTCString();
    }
  };

  const handleAddChild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!childName.trim()) return;
    if (childPassword.trim() && childPassword.trim().length < 8) {
      setNotice('Student login password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const created = await tazdeedApi.addGuardianChild(token, {
        fullName: childName.trim(),
        age: Number(childAge) || 8,
        courseId: childCourseId,
        packageId: childPackageId,
        teacherId: childTeacherId,
        email: childEmail.trim() || undefined,
        password: childPassword.trim() || undefined,
      });
      await onRefresh();
      setChildName('');
      setChildEmail('');
      setChildPassword('');
      setShowAddChild(false);
      setNotice(
        childPassword.trim()
          ? `Child profile created! Student Portal login email: ${created.student.email}`
          : `Child profile created and linked (${created.student.email}).`
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to add child.');
    } finally {
      setBusy(false);
    }
  };

  const handleBookChildSession = async () => {
    if (!activeChild || !selectedSlotUtc) return;
    setBusy(true);
    setNotice(null);
    try {
      let meetLink: string | undefined;
      let googleEventId: string | undefined;
      const gToken = getGoogleWorkspaceToken();
      if (gToken) {
        try {
          const cal = await createCalendarMeetEvent(gToken, {
            summary: `Tazdeed 1-on-1 Class — ${activeChild.fullName}`,
            description: `Booked by Guardian ${guardian?.fullName || ''}`,
            startUtcIso: selectedSlotUtc,
            durationMins: 45,
            attendeeEmails: [guardian?.email || '', activeChild.email].filter(Boolean),
          });
          meetLink = cal.meetLink;
          googleEventId = cal.eventId;
        } catch {
          // Proceed with academy session creation
        }
      }
      await tazdeedApi.bookGuardianSession(token, {
        studentId: activeChild.id,
        scheduledStartUtc: selectedSlotUtc,
        meetLink,
        googleEventId,
      });
      await onRefresh();
      setNotice(`Booked 1-on-1 session for ${activeChild.fullName}.`);
      setActiveTab('child');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to book session.');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkPaid = async (paymentId: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await tazdeedApi.markPaymentPaid(token, paymentId);
      await onRefresh();
      setNotice('Tuition payment status confirmed as paid.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not update payment.');
    } finally {
      setBusy(false);
    }
  };

  const childSessions = activeChild
    ? state.sessions.filter((s) => s.studentId === activeChild.id)
    : [];
  const childHomework = activeChild
    ? state.homework.filter((h) => h.studentId === activeChild.id)
    : [];
  const childReports = activeChild
    ? state.reports.filter((r) => r.studentId === activeChild.id)
    : [];

  const totalMonthlyUsd = children.reduce((sum, c) => sum + c.monthlyFeeUsd, 0);
  const duePayments = state.payments.filter((p) => p.status === 'due');

  return (
    <div className="space-y-6">
      {/* Multi-Child Family Switcher Header */}
      <div className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs text-[#5C4033]">
              Guardian Family Hub · {children.length} linked learner(s) ·{' '}
              <span className="font-mono text-[#1E1B4B] tabular-nums">${totalMonthlyUsd}/mo total</span>
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1E1B4B] mt-0.5">
              {guardian?.fullName || 'Guardian Account'}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setShowAddChild((v) => !v)}
            className="inline-flex items-center gap-1.5 min-h-11 px-4 py-2 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#F59E0B]" />
            <span>Add Child Profile</span>
          </button>
        </div>

        {/* Child Switcher Buttons */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#F3F1EC]">
          <span className="text-xs text-[#5C4033] me-2 inline-flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            <span>Active Child:</span>
          </span>
          {children.map((child) => {
            const active = child.id === activeChild?.id;
            return (
              <button
                key={child.id}
                type="button"
                onClick={() => setSelectedChildId(child.id)}
                className={`min-h-10 px-3.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#1E1B4B] text-[#FAF9F6] border-[#1E1B4B]'
                    : 'bg-[#FAF9F6] text-[#1E293B] border-[#E6E2D8] hover:border-[#1E1B4B]'
                }`}
              >
                {child.fullName} (Age {child.age})
              </button>
            );
          })}
          {children.length === 0 && (
            <span className="text-xs text-[#475569]">
              No children linked yet—click “Add Child Profile” to enroll your first child.
            </span>
          )}
        </div>

        {/* Inline Add Child Form */}
        {showAddChild && (
          <form
            onSubmit={handleAddChild}
            className="p-4 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#1E1B4B] mb-1">Child Full Name</label>
                <input
                  type="text"
                  required
                  value={childName}
                  onChange={(e) => setChildName(e.target.value)}
                  placeholder="Child's full name"
                  className="w-full min-h-11 px-3 py-2 text-xs bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1E1B4B] mb-1">Age</label>
                <input
                  type="number"
                  min={3}
                  max={25}
                  required
                  value={childAge}
                  onChange={(e) => setChildAge(e.target.value)}
                  className="w-full min-h-11 px-3 py-2 text-xs bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1E1B4B] mb-1">Track</label>
                <select
                  value={childCourseId}
                  onChange={(e) => setChildCourseId(e.target.value)}
                  className="w-full min-h-11 px-3 py-2 text-xs bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md"
                >
                  {courses.length === 0 && <option value="">General 1-on-1 Track</option>}
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {resolveTranslation(c.translations, lang).value.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1E1B4B] mb-1">Monthly Plan</label>
                <select
                  value={childPackageId}
                  onChange={(e) => setChildPackageId(e.target.value)}
                  className="w-full min-h-11 px-3 py-2 text-xs bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md"
                >
                  {packages.length === 0 && <option value="">Assigned by Admin</option>}
                  {packages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {resolveTranslation(p.translations, lang).value.name} (${p.monthlyFeeUsd}/mo)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end pt-2 border-t border-[#E6E2D8]">
              <div>
                <label className="block text-xs font-medium text-[#1E1B4B] mb-1">
                  Student Login Email (optional)
                </label>
                <input
                  type="email"
                  value={childEmail}
                  onChange={(e) => setChildEmail(e.target.value)}
                  placeholder="Auto-generated if left blank"
                  className="w-full min-h-11 px-3 py-2 text-xs bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1E1B4B] mb-1">
                  Student Portal Password (optional, 8+ chars)
                </label>
                <input
                  type="password"
                  minLength={8}
                  value={childPassword}
                  onChange={(e) => setChildPassword(e.target.value)}
                  placeholder="Let your child sign in directly"
                  className="w-full min-h-11 px-3 py-2 text-xs bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 min-h-11 px-3 py-2 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50"
                >
                  Create &amp; Link
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddChild(false)}
                  className="min-h-11 px-3 py-2 text-xs text-[#475569] border border-[#E6E2D8] bg-white rounded-md cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Portal Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F3F1EC] rounded-lg w-full sm:w-fit no-print">
        {(
          [
            { id: 'child', label: 'Child Progress & Reports' },
            { id: 'schedule', label: 'Book / Reschedule Class' },
            {
              id: 'billing',
              label: `Family Tuition & Stripe (${duePayments.length} due)`,
            },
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

      {activeTab === 'child' && !activeChild && (
        <div className="bg-white border border-[#E6E2D8] rounded-lg p-8 text-center text-sm text-[#475569]">
          Add a child profile above to track their live Quran classes, homework, and monthly reports.
        </div>
      )}

      {activeTab === 'child' && activeChild && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F3F1EC] pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#1E1B4B]">
                    {activeChild.fullName} — Quran &amp; Attendance Summary
                  </h3>
                  <p className="text-xs text-[#475569]">
                    Mentor: {teachers.find((t) => t.id === activeChild.teacherId)?.name || 'Assigned'} ·{' '}
                    Status:{' '}
                    <span className="capitalize font-semibold text-[#1E1B4B]">
                      {activeChild.status}
                    </span>{' '}
                    · Login:{' '}
                    <span className="font-mono text-[#1E1B4B]">{activeChild.email}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 text-xs font-medium text-[#1E1B4B] border border-[#E6E2D8] rounded-md hover:border-[#1E1B4B] cursor-pointer no-print"
                >
                  <Printer className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <span>Print</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 text-xs">
                <div className="p-3 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md">
                  <p className="text-[#5C4033]">Current Surah</p>
                  <p className="font-semibold text-[#1E1B4B] mt-1">
                    {activeChild.quranProgress.currentSurah}
                  </p>
                </div>
                <div className="p-3 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md">
                  <p className="text-[#5C4033]">Sabak</p>
                  <p className="font-semibold text-[#1E1B4B] mt-1">
                    {activeChild.quranProgress.hifzSabak}
                  </p>
                </div>
                <div className="p-3 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md">
                  <p className="text-[#5C4033]">Tajweed Level</p>
                  <p className="font-mono font-semibold text-[#D97706] mt-1 tabular-nums">
                    {activeChild.quranProgress.tajweedLevel}%
                  </p>
                </div>
              </div>

              <div className="pt-2 space-y-3">
                <p className="text-xs font-semibold text-[#1E1B4B]">Published Monthly Reports</p>
                {childReports.map((rep) => (
                  <div
                    key={rep.id}
                    className="p-4 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
                      <span className="font-semibold text-[#D97706]">{rep.monthKey}</span>
                      <span className="text-[#1E1B4B]">
                        Attendance {rep.attendanceRate}% · Tajweed {rep.tajweedRating}/5 · Hifz{' '}
                        {rep.memorizationRating}/5
                      </span>
                    </div>
                    <p className="font-semibold text-[#1E1B4B]">{rep.quranMilestone}</p>
                    <p className="text-[#475569] leading-relaxed">{rep.characterReflection}</p>
                  </div>
                ))}
                {childReports.length === 0 && (
                  <p className="text-xs text-[#475569]">No monthly report published yet for this child.</p>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-3">
              <h3 className="font-display text-lg font-bold text-[#1E1B4B] border-b border-[#F3F1EC] pb-2">
                Upcoming 1-on-1 Classes
              </h3>
              <div className="divide-y divide-[#F3F1EC]">
                {childSessions.map((ses) => (
                  <div key={ses.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-mono font-medium text-[#1E1B4B] tabular-nums">
                        {formatLocal(ses.scheduledStartUtc)}
                      </p>
                      <p className="text-[#475569] capitalize">{ses.status}</p>
                    </div>
                    {ses.status === 'scheduled' && isSafeExternalUrl(ses.meetLink) && (
                      <a
                        href={ses.meetLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 min-h-9 px-2.5 text-[#1E1B4B] font-semibold hover:underline"
                      >
                        <Video className="w-3.5 h-3.5 text-[#F59E0B]" />
                        <span>Meet</span>
                      </a>
                    )}
                  </div>
                ))}
                {childSessions.length === 0 && (
                  <p className="py-4 text-xs text-[#475569]">No classes scheduled yet.</p>
                )}
              </div>
            </div>

            <div className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-3">
              <h3 className="font-display text-lg font-bold text-[#1E1B4B] border-b border-[#F3F1EC] pb-2">
                Homework Status
              </h3>
              <div className="divide-y divide-[#F3F1EC] text-xs">
                {childHomework.map((hw) => (
                  <div key={hw.id} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#1E1B4B]">{hw.title}</span>
                      <span
                        className={`capitalize font-semibold ${
                          hw.status === 'submitted' || hw.status === 'reviewed'
                            ? 'text-[#15803D]'
                            : 'text-[#D97706]'
                        }`}
                      >
                        {hw.status}
                      </span>
                    </div>
                    <p className="text-[#475569] font-mono tabular-nums">Due {hw.dueDate}</p>
                  </div>
                ))}
                {childHomework.length === 0 && (
                  <p className="py-4 text-[#475569]">No homework tasks assigned.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'schedule' && (
        <div className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-5">
          {!activeChild ? (
            <p className="text-sm text-[#475569]">Add a child profile first to schedule 1-on-1 classes.</p>
          ) : (
            <>
              <div>
                <h3 className="font-display text-lg font-bold text-[#1E1B4B]">
                  Book 1-on-1 Session for {activeChild.fullName}
                </h3>
                <p className="text-xs text-[#475569]">
                  Times shown in your family timezone ({guardian?.timezone || 'UTC'})
                </p>
              </div>

              {slots.length === 0 ? (
                <p className="text-xs text-[#475569] bg-[#FAF9F6] border border-[#E6E2D8] rounded-md p-4">
                  No open teacher windows are published yet. Your assigned mentor can publish weekly slots from the Teacher Portal.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {slots.slice(0, 12).map((slot) => {
                    const active = slot.utcIso === selectedSlotUtc;
                    return (
                      <button
                        key={`${slot.teacherId}-${slot.utcIso}`}
                        type="button"
                        onClick={() => setSelectedSlotUtc(slot.utcIso)}
                        className={`min-h-12 p-3 text-start rounded-md border text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1E1B4B] text-[#FAF9F6] border-[#1E1B4B]'
                            : 'bg-[#FAF9F6] text-[#1E293B] border-[#E6E2D8] hover:border-[#1E1B4B]'
                        }`}
                      >
                        <p className="font-mono font-medium tabular-nums">{formatLocal(slot.utcIso)}</p>
                        <p className={active ? 'text-[#FAF9F6]/80' : 'text-[#475569]'}>
                          {slot.teacherName}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!selectedSlotUtc || busy}
                  onClick={handleBookChildSession}
                  className="inline-flex items-center gap-2 min-h-11 px-5 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50"
                >
                  <Calendar className="w-4 h-4 text-[#F59E0B]" />
                  <span>{busy ? 'Scheduling...' : 'Confirm Session & Meet Link'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === 'billing' && (
        <div className="bg-white border border-[#E6E2D8] rounded-lg overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-[#E6E2D8] flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-lg font-bold text-[#1E1B4B]">
                Unified Family Tuition Ledger
              </h3>
              <p className="text-xs text-[#475569]">
                All linked children’s monthly invoices and Stripe payment links in one place
              </p>
            </div>
            <p className="font-mono text-sm font-semibold text-[#1E1B4B] tabular-nums">
              Active Monthly Total: ${totalMonthlyUsd}/mo
            </p>
          </div>

          {state.payments.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#475569]">
              No tuition invoices generated yet.
            </div>
          ) : (
            <>
              {/* Mobile Stacked Cards */}
              <div className="md:hidden divide-y divide-[#F3F1EC]">
                {state.payments.map((pay) => {
                  const child = children.find((c) => c.id === pay.studentId);
                  return (
                    <div key={pay.id} className="p-4 space-y-3 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[#1E1B4B]">
                            {child?.fullName || pay.studentId}
                          </p>
                          <p className="font-mono text-[#5C4033] tabular-nums">{pay.monthKey}</p>
                        </div>
                        <div className="text-end">
                          <p className="font-mono text-sm font-semibold text-[#1E1B4B] tabular-nums">
                            ${pay.amountUsd}
                          </p>
                          <p
                            className={`capitalize font-semibold ${
                              pay.status === 'paid'
                                ? 'text-[#15803D]'
                                : pay.status === 'scholarship'
                                  ? 'text-[#1E1B4B]'
                                  : 'text-[#D97706]'
                            }`}
                          >
                            {pay.status}
                          </p>
                        </div>
                      </div>

                      {pay.status === 'due' ? (
                        <div className="flex flex-wrap gap-2">
                          {isSafeExternalUrl(pay.stripePaymentLink) && (
                            <a
                              href={pay.stripePaymentLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 px-3 py-2 font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md whitespace-nowrap"
                            >
                              <CreditCard className="w-3.5 h-3.5 text-[#F59E0B]" />
                              <span>Pay Stripe</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleMarkPaid(pay.id)}
                            className="flex-1 min-h-11 px-3 py-2 font-medium text-[#1E1B4B] border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer whitespace-nowrap"
                          >
                            Confirm Paid
                          </button>
                        </div>
                      ) : (
                        <p className="text-[#475569] font-mono tabular-nums">
                          {pay.paidAt ? `Paid ${pay.paidAt.slice(0, 10)}` : 'Settled'}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="bg-[#FAF9F6] border-b border-[#E6E2D8] text-[#5C4033]">
                    <tr>
                      <th className="px-6 py-3 text-start font-medium">Child</th>
                      <th className="px-4 py-3 text-start font-medium">Month</th>
                      <th className="px-4 py-3 text-end font-medium">Amount</th>
                      <th className="px-4 py-3 text-start font-medium">Status</th>
                      <th className="px-6 py-3 text-end font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F1EC]">
                    {state.payments.map((pay) => {
                      const child = children.find((c) => c.id === pay.studentId);
                      return (
                        <tr key={pay.id} className="hover:bg-[#FAF9F6]/60">
                          <td className="px-6 py-3.5 font-medium text-[#1E1B4B]">
                            {child?.fullName || pay.studentId}
                          </td>
                          <td className="px-4 py-3.5 font-mono tabular-nums text-[#475569]">
                            {pay.monthKey}
                          </td>
                          <td className="px-4 py-3.5 text-end font-mono font-semibold text-[#1E1B4B] tabular-nums">
                            ${pay.amountUsd}
                          </td>
                          <td className="px-4 py-3.5 capitalize font-semibold">
                            <span
                              className={
                                pay.status === 'paid'
                                  ? 'text-[#15803D]'
                                  : pay.status === 'scholarship'
                                    ? 'text-[#1E1B4B]'
                                    : 'text-[#D97706]'
                              }
                            >
                              {pay.status}
                            </span>
                          </td>
                          <td className="px-6 py-3.5 text-end">
                            {pay.status === 'due' ? (
                              <div className="inline-flex items-center gap-2">
                                {isSafeExternalUrl(pay.stripePaymentLink) && (
                                  <a
                                    href={pay.stripePaymentLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded whitespace-nowrap"
                                  >
                                    <CreditCard className="w-3.5 h-3.5 text-[#F59E0B]" />
                                    <span>Pay Stripe</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleMarkPaid(pay.id)}
                                  className="px-2.5 py-1.5 font-medium text-[#1E1B4B] border border-[#E6E2D8] hover:border-[#1E1B4B] rounded cursor-pointer whitespace-nowrap"
                                >
                                  Confirm Paid
                                </button>
                              </div>
                            ) : (
                              <span className="text-[#475569] font-mono tabular-nums">
                                {pay.paidAt ? `Paid ${pay.paidAt.slice(0, 10)}` : 'Settled'}
                              </span>
                            )}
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
    </div>
  );
}
