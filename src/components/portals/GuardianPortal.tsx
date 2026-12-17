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

  const activeChild = children.find((c) => c.id === selectedChildId) || children[0];

  useEffect(() => {
    if (activeTab !== 'schedule' || !activeChild) return;
    tazdeedApi
      .getAvailableSlots(activeChild.teacherId, 7)
      .then((res) => {
        setSlots(res.slots);
        if (res.slots[0]) setSelectedSlotUtc(res.slots[0].utcIso);
      })
      .catch(() => setSlots([]));
  }, [activeTab, activeChild]);

  const formatLocal = (iso: string) =>
    new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: guardian?.timezone || 'UTC',
    }).format(new Date(iso));

  const handleAddChild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!childName.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      await tazdeedApi.addGuardianChild(token, {
        fullName: childName.trim(),
        age: Number(childAge) || 8,
        courseId: childCourseId,
        packageId: childPackageId,
        teacherId: childTeacherId,
      });
      await onRefresh();
      setChildName('');
      setShowAddChild(false);
      setNotice('Child profile created and linked to your family account.');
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
      <div className="bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs text-[#52635C]">
              Guardian Family Hub · {children.length} linked learner(s) ·{' '}
              <span className="font-mono tabular-nums">${totalMonthlyUsd}/mo total</span>
            </p>
            <h2 className="font-display text-2xl font-semibold text-[#15221D] mt-0.5">
              {guardian?.fullName || 'Guardian Account'}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setShowAddChild((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Child Profile</span>
          </button>
        </div>

        {/* Child Switcher Buttons */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#F2EFE7]">
          <span className="text-xs text-[#52635C] me-2 inline-flex items-center gap-1.5">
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
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#0F4C3A] text-white border-[#0F4C3A]'
                    : 'bg-[#FAF8F3] text-[#15221D] border-[#E5E1D6] hover:border-[#0F4C3A]'
                }`}
              >
                {child.fullName} (Age {child.age})
              </button>
            );
          })}
          {children.length === 0 && (
            <span className="text-xs text-[#52635C]">
              No children linked yet—click “Add Child Profile” to enroll your first child.
            </span>
          )}
        </div>

        {/* Inline Add Child Form */}
        {showAddChild && (
          <form
            onSubmit={handleAddChild}
            className="p-4 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-xs text-[#15221D] mb-1">Child Full Name</label>
              <input
                type="text"
                required
                value={childName}
                onChange={(e) => setChildName(e.target.value)}
                placeholder="e.g., Hamza Siddiqui"
                className="w-full px-3 py-2 text-xs bg-white border border-[#E5E1D6] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs text-[#15221D] mb-1">Age</label>
              <input
                type="number"
                min={3}
                max={25}
                required
                value={childAge}
                onChange={(e) => setChildAge(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#E5E1D6] rounded-md tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-[#15221D] mb-1">Track</label>
              <select
                value={childCourseId}
                onChange={(e) => setChildCourseId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#E5E1D6] rounded-md"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {resolveTranslation(c.translations, lang).value.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#15221D] mb-1">Monthly Plan</label>
              <select
                value={childPackageId}
                onChange={(e) => setChildPackageId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#E5E1D6] rounded-md"
              >
                {packages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {resolveTranslation(p.translations, lang).value.name} (${p.monthlyFeeUsd}/mo)
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 px-3 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer disabled:opacity-50"
              >
                Create &amp; Link
              </button>
              <button
                type="button"
                onClick={() => setShowAddChild(false)}
                className="px-3 py-2 text-xs text-[#52635C] border border-[#E5E1D6] bg-white rounded-md cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Portal Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#F2EFE7] rounded-lg w-fit no-print">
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

      {activeTab === 'child' && activeChild && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[#F2EFE7] pb-3">
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#15221D]">
                    {activeChild.fullName} — Quran &amp; Attendance Summary
                  </h3>
                  <p className="text-xs text-[#52635C]">
                    Mentor: {teachers.find((t) => t.id === activeChild.teacherId)?.name || 'Assigned'} ·{' '}
                    Status: <span className="capitalize font-medium text-[#0F4C3A]">{activeChild.status}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#E5E1D6] rounded-md hover:border-[#0F4C3A] cursor-pointer no-print"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-4 text-xs">
                <div className="p-3 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md">
                  <p className="text-[#52635C]">Current Surah</p>
                  <p className="font-semibold text-[#15221D] mt-1">
                    {activeChild.quranProgress.currentSurah}
                  </p>
                </div>
                <div className="p-3 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md">
                  <p className="text-[#52635C]">Sabak</p>
                  <p className="font-semibold text-[#15221D] mt-1">
                    {activeChild.quranProgress.hifzSabak}
                  </p>
                </div>
                <div className="p-3 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md">
                  <p className="text-[#52635C]">Tajweed Level</p>
                  <p className="font-mono font-semibold text-[#0F4C3A] mt-1 tabular-nums">
                    {activeChild.quranProgress.tajweedLevel}%
                  </p>
                </div>
              </div>

              {/* Monthly Reports for this Child */}
              <div className="pt-2 space-y-3">
                <p className="text-xs font-semibold text-[#15221D]">Published Monthly Reports</p>
                {childReports.map((rep) => (
                  <div
                    key={rep.id}
                    className="p-4 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className="font-semibold text-[#B08D57]">{rep.monthKey}</span>
                      <span className="text-[#0F4C3A]">
                        Attendance {rep.attendanceRate}% · Tajweed {rep.tajweedRating}/5 · Hifz{' '}
                        {rep.memorizationRating}/5
                      </span>
                    </div>
                    <p className="font-semibold text-[#15221D]">{rep.quranMilestone}</p>
                    <p className="text-[#52635C] leading-relaxed">{rep.characterReflection}</p>
                  </div>
                ))}
                {childReports.length === 0 && (
                  <p className="text-xs text-[#52635C]">No monthly report published yet for this child.</p>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-3">
              <h3 className="font-display text-lg font-semibold text-[#15221D] border-b border-[#F2EFE7] pb-2">
                Upcoming 1-on-1 Classes
              </h3>
              <div className="divide-y divide-[#F2EFE7]">
                {childSessions.map((ses) => (
                  <div key={ses.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-mono font-medium text-[#15221D] tabular-nums">
                        {formatLocal(ses.scheduledStartUtc)}
                      </p>
                      <p className="text-[#52635C] capitalize">{ses.status}</p>
                    </div>
                    {ses.status === 'scheduled' && (
                      <a
                        href={ses.meetLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#0F4C3A] font-semibold hover:underline"
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>Meet</span>
                      </a>
                    )}
                  </div>
                ))}
                {childSessions.length === 0 && (
                  <p className="py-4 text-xs text-[#52635C]">No classes scheduled yet.</p>
                )}
              </div>
            </div>

            <div className="bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-3">
              <h3 className="font-display text-lg font-semibold text-[#15221D] border-b border-[#F2EFE7] pb-2">
                Homework Status
              </h3>
              <div className="divide-y divide-[#F2EFE7] text-xs">
                {childHomework.map((hw) => (
                  <div key={hw.id} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#15221D]">{hw.title}</span>
                      <span
                        className={`capitalize font-semibold ${
                          hw.status === 'submitted' || hw.status === 'reviewed'
                            ? 'text-[#15803D]'
                            : 'text-[#B45309]'
                        }`}
                      >
                        {hw.status}
                      </span>
                    </div>
                    <p className="text-[#52635C] font-mono tabular-nums">Due {hw.dueDate}</p>
                  </div>
                ))}
                {childHomework.length === 0 && (
                  <p className="py-4 text-[#52635C]">No homework tasks assigned.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'schedule' && activeChild && (
        <div className="bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-5">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#15221D]">
              Book 1-on-1 Session for {activeChild.fullName}
            </h3>
            <p className="text-xs text-[#52635C]">
              Times shown in your family timezone ({guardian?.timezone || 'UTC'})
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {slots.slice(0, 12).map((slot) => {
              const active = slot.utcIso === selectedSlotUtc;
              return (
                <button
                  key={`${slot.teacherId}-${slot.utcIso}`}
                  type="button"
                  onClick={() => setSelectedSlotUtc(slot.utcIso)}
                  className={`p-3 text-start rounded-md border text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0F4C3A] text-white border-[#0F4C3A]'
                      : 'bg-[#FAF8F3] text-[#15221D] border-[#E5E1D6] hover:border-[#0F4C3A]'
                  }`}
                >
                  <p className="font-mono font-medium tabular-nums">{formatLocal(slot.utcIso)}</p>
                  <p className={active ? 'text-white/80' : 'text-[#52635C]'}>{slot.teacherName}</p>
                </button>
              );
            })}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={!selectedSlotUtc || busy}
              onClick={handleBookChildSession}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer disabled:opacity-50"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>{busy ? 'Scheduling...' : 'Confirm Session & Meet Link'}</span>
            </button>
          </div>
        </div>
      )}

      {activeTab === 'billing' && (
        <div className="bg-white border border-[#E5E1D6] rounded-lg overflow-hidden">
          <div className="p-6 border-b border-[#E5E1D6] flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#15221D]">
                Unified Family Tuition Ledger
              </h3>
              <p className="text-xs text-[#52635C]">
                All linked children’s monthly invoices and Stripe payment links in one place
              </p>
            </div>
            <p className="font-mono text-sm font-semibold text-[#15221D] tabular-nums">
              Active Monthly Total: ${totalMonthlyUsd}/mo
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-[#FAF8F3] border-b border-[#E5E1D6] text-[#52635C]">
                <tr>
                  <th className="px-6 py-3 text-start font-medium">Child</th>
                  <th className="px-4 py-3 text-start font-medium">Month</th>
                  <th className="px-4 py-3 text-end font-medium">Amount</th>
                  <th className="px-4 py-3 text-start font-medium">Status</th>
                  <th className="px-6 py-3 text-end font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EFE7]">
                {state.payments.map((pay) => {
                  const child = children.find((c) => c.id === pay.studentId);
                  return (
                    <tr key={pay.id} className="hover:bg-[#FAF8F3]/60">
                      <td className="px-6 py-3.5 font-medium text-[#15221D]">
                        {child?.fullName || pay.studentId}
                      </td>
                      <td className="px-4 py-3.5 font-mono tabular-nums text-[#52635C]">
                        {pay.monthKey}
                      </td>
                      <td className="px-4 py-3.5 text-end font-mono font-semibold text-[#15221D] tabular-nums">
                        ${pay.amountUsd}
                      </td>
                      <td className="px-4 py-3.5 capitalize font-semibold">
                        <span
                          className={
                            pay.status === 'paid'
                              ? 'text-[#15803D]'
                              : pay.status === 'scholarship'
                                ? 'text-[#0F4C3A]'
                                : 'text-[#B45309]'
                          }
                        >
                          {pay.status}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-end">
                        {pay.status === 'due' ? (
                          <div className="inline-flex items-center gap-2">
                            {pay.stripePaymentLink && (
                              <a
                                href={pay.stripePaymentLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded whitespace-nowrap"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                <span>Pay Stripe</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleMarkPaid(pay.id)}
                              className="px-2.5 py-1.5 font-medium text-[#15221D] border border-[#E5E1D6] hover:border-[#0F4C3A] rounded cursor-pointer whitespace-nowrap"
                            >
                              Confirm Paid
                            </button>
                          </div>
                        ) : (
                          <span className="text-[#52635C] font-mono tabular-nums">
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
        </div>
      )}
    </div>
  );
}
