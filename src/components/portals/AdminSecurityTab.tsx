import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { tazdeedApi } from '../../services/api';
import type {
  CredentialStatusItem,
  Guardian,
  PortalRole,
  Student,
  Teacher,
} from '../../types/tazdeed';

interface AdminSecurityTabProps {
  token: string;
  isAdminClaimed: boolean;
  googleToken: string | null;
  googleEmail: string | null;
  teachers: Teacher[];
  students: Student[];
  guardians: Guardian[];
  onRefreshBootstrap: () => Promise<void>;
}

function generateStrongPassword(length = 12): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const arr = new Uint32Array(length);
  window.crypto.getRandomValues(arr);
  return Array.from(arr, (x) => chars[x % chars.length]).join('');
}

export function AdminSecurityTab({
  token,
  isAdminClaimed,
  googleToken,
  googleEmail,
  teachers,
  students,
  guardians,
  onRefreshBootstrap,
}: AdminSecurityTabProps) {
  // Admin Passcode Rotation state
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [useFounderGoogle, setUseFounderGoogle] = useState(false);
  const [showPasscodes, setShowPasscodes] = useState(false);
  const [passcodeBusy, setPasscodeBusy] = useState(false);
  const [passcodeMsg, setPasscodeMsg] = useState<string | null>(null);
  const [passcodeErr, setPasscodeErr] = useState<string | null>(null);

  // User Password Provisioning / Reset state
  const [roleFilter, setRoleFilter] = useState<PortalRole>('teacher');
  const [statuses, setStatuses] = useState<CredentialStatusItem[]>([]);
  const [loadingStatuses, setLoadingStatuses] = useState(false);
  const [draftPasswordByKey, setDraftPasswordByKey] = useState<Record<string, string>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [userMsg, setUserMsg] = useState<string | null>(null);
  const [userErr, setUserErr] = useState<string | null>(null);

  const loadStatuses = useCallback(async () => {
    setLoadingStatuses(true);
    try {
      const res = await tazdeedApi.getCredentialStatuses(token);
      setStatuses(res.statuses);
    } catch {
      // Non-fatal
    } finally {
      setLoadingStatuses(false);
    }
  }, [token]);

  useEffect(() => {
    void loadStatuses();
  }, [loadStatuses]);

  const handleChangePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasscodeMsg(null);
    setPasscodeErr(null);

    if (newPasscode.trim().length < 8) {
      setPasscodeErr('New admin passcode must be at least 8 characters.');
      return;
    }
    if (newPasscode !== confirmPasscode) {
      setPasscodeErr('New passcode and confirmation do not match.');
      return;
    }
    if (isAdminClaimed && !useFounderGoogle && !currentPasscode.trim()) {
      setPasscodeErr('Enter your current admin passcode or verify with Founder Google.');
      return;
    }

    setPasscodeBusy(true);
    try {
      await tazdeedApi.changeAdminPasscode(token, {
        currentPasscode: useFounderGoogle ? undefined : currentPasscode,
        newPasscode,
        googleAccessToken: useFounderGoogle && googleToken ? googleToken : undefined,
      });
      await onRefreshBootstrap();
      setCurrentPasscode('');
      setNewPasscode('');
      setConfirmPasscode('');
      setPasscodeMsg('Admin passcode updated securely. Use the new passcode on your next /admin sign-in.');
    } catch (err) {
      setPasscodeErr(err instanceof Error ? err.message : 'Unable to update admin passcode.');
    } finally {
      setPasscodeBusy(false);
    }
  };

  const handleSetUserPassword = async (role: PortalRole, actorId: string, label: string) => {
    const key = `${role}:${actorId}`;
    const nextPassword = (draftPasswordByKey[key] || '').trim();
    setUserMsg(null);
    setUserErr(null);

    if (nextPassword.length < 8) {
      setUserErr(`Password for ${label} must be at least 8 characters.`);
      return;
    }

    setSavingKey(key);
    try {
      const res = await tazdeedApi.adminSetUserPassword(token, {
        role,
        actorId,
        newPassword: nextPassword,
      });
      await loadStatuses();
      setUserMsg(
        `Password saved for ${label} (${res.email}). Share it privately—they can change it anytime inside their portal.`
      );
    } catch (err) {
      setUserErr(err instanceof Error ? err.message : 'Unable to set user password.');
    } finally {
      setSavingKey(null);
    }
  };

  const copyPassword = async (key: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const statusSet = new Set(statuses.map((s) => `${s.role}:${s.actorId}`));

  const activeUsers: Array<{ id: string; name: string; email: string; role: PortalRole }> =
    roleFilter === 'teacher'
      ? teachers.map((t) => ({ id: t.id, name: t.name, email: t.email, role: 'teacher' }))
      : roleFilter === 'student'
        ? students.map((s) => ({ id: s.id, name: s.fullName, email: s.email, role: 'student' }))
        : guardians.map((g) => ({ id: g.id, name: g.fullName, email: g.email, role: 'guardian' }));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Admin Passcode Rotation */}
      <div className="lg:col-span-5 bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-5">
        <div className="border-b border-[#F3F1EC] pb-4 space-y-1">
          <h3 className="font-display text-lg font-bold text-[#1E1B4B] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#F59E0B]" />
            <span>Admin Passcode Security</span>
          </h3>
          <p className="text-xs text-[#475569] leading-relaxed">
            Rotate your private <span className="font-mono text-[#1E1B4B]">/admin</span> passcode anytime. Passcodes are hashed with per-secret salted scrypt and protected by automatic 15-minute brute-force lockout after 5 failed attempts.
          </p>
        </div>

        <form onSubmit={handleChangePasscode} className="space-y-4 text-xs">
          {isAdminClaimed && googleToken && (
            <label className="flex items-center gap-2 p-3 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md cursor-pointer">
              <input
                type="checkbox"
                checked={useFounderGoogle}
                onChange={(e) => setUseFounderGoogle(e.target.checked)}
                className="accent-[#1E1B4B]"
              />
              <span className="text-[#1E1B4B] font-medium">
                Authorize rotation using connected Founder Google ({googleEmail})
              </span>
            </label>
          )}

          {isAdminClaimed && !useFounderGoogle && (
            <div>
              <label className="block font-medium text-[#1E1B4B] mb-1">
                Current Admin Passcode
              </label>
              <div className="relative">
                <input
                  type={showPasscodes ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={currentPasscode}
                  onChange={(e) => setCurrentPasscode(e.target.value)}
                  placeholder="Enter current passcode"
                  className="w-full min-h-11 ps-3 pe-10 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscodes((v) => !v)}
                  aria-label={showPasscodes ? 'Hide passcodes' : 'Show passcodes'}
                  className="absolute inset-y-0 end-0 px-3 text-[#475569] hover:text-[#1E1B4B] cursor-pointer"
                >
                  {showPasscodes ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block font-medium text-[#1E1B4B] mb-1">
              New Admin Passcode (min 8 characters)
            </label>
            <input
              type={showPasscodes ? 'text' : 'password'}
              required
              minLength={8}
              autoComplete="new-password"
              value={newPasscode}
              onChange={(e) => setNewPasscode(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
            />
          </div>

          <div>
            <label className="block font-medium text-[#1E1B4B] mb-1">
              Confirm New Passcode
            </label>
            <input
              type={showPasscodes ? 'text' : 'password'}
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPasscode}
              onChange={(e) => setConfirmPasscode(e.target.value)}
              placeholder="Re-enter new passcode"
              className="w-full min-h-11 px-3 py-2 text-sm bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
            />
          </div>

          {passcodeErr && (
            <p className="font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
              {passcodeErr}
            </p>
          )}
          {passcodeMsg && (
            <p className="font-medium text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-md px-3 py-2">
              {passcodeMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={passcodeBusy}
            className="w-full min-h-11 py-2.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50"
          >
            {passcodeBusy ? 'Updating Passcode...' : 'Update Admin Passcode'}
          </button>
        </form>
      </div>

      {/* Right: Portal User Password Provisioning & Reset */}
      <div className="lg:col-span-7 bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#F3F1EC] pb-4">
          <div className="space-y-1">
            <h3 className="font-display text-lg font-bold text-[#1E1B4B] flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#F59E0B]" />
              <span>Portal Login Passwords (Teachers · Students · Guardians)</span>
            </h3>
            <p className="text-xs text-[#475569]">
              Set initial passwords or reset forgotten passwords for any academy account. Users sign in at{' '}
              <span className="font-mono text-[#1E1B4B]">/portal</span> with their email and password.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadStatuses()}
            disabled={loadingStatuses}
            className="inline-flex items-center gap-1.5 min-h-9 px-3 py-1.5 text-xs font-medium text-[#1E1B4B] border border-[#E6E2D8] rounded-md hover:border-[#1E1B4B] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStatuses ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Role Filter */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-[#F3F1EC] rounded-md">
          {(
            [
              { role: 'teacher' as PortalRole, label: `Teachers (${teachers.length})` },
              { role: 'student' as PortalRole, label: `Students (${students.length})` },
              { role: 'guardian' as PortalRole, label: `Guardians (${guardians.length})` },
            ]
          ).map((item) => (
            <button
              key={item.role}
              type="button"
              onClick={() => {
                setRoleFilter(item.role);
                setUserMsg(null);
                setUserErr(null);
              }}
              className={`min-h-10 py-2 text-xs font-medium rounded transition-colors cursor-pointer ${
                roleFilter === item.role
                  ? 'bg-white text-[#1E1B4B] font-semibold shadow-xs'
                  : 'text-[#475569] hover:text-[#1E1B4B]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {userErr && (
          <p className="text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
            {userErr}
          </p>
        )}
        {userMsg && (
          <p className="text-xs font-medium text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-md px-3 py-2">
            {userMsg}
          </p>
        )}

        {activeUsers.length === 0 ? (
          <div className="p-6 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md text-center text-xs text-[#475569]">
            No {roleFilter} accounts found yet.
          </div>
        ) : (
          <div className="space-y-3">
            {activeUsers.map((user) => {
              const key = `${user.role}:${user.id}`;
              const hasPw = statusSet.has(key);
              const draft = draftPasswordByKey[key] || '';
              return (
                <div
                  key={key}
                  className="p-4 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#1E1B4B] truncate">{user.name}</p>
                      <p className="text-[#475569] font-mono text-[11px] truncate">{user.email}</p>
                    </div>
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        hasPw ? 'text-[#15803D]' : 'text-[#D97706]'
                      }`}
                    >
                      {hasPw ? 'Password Active' : 'Password Not Set'}
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={draft}
                      onChange={(e) =>
                        setDraftPasswordByKey((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                      placeholder="Enter new password (8+ chars)"
                      className="flex-1 min-h-10 px-3 py-2 font-mono text-xs bg-white text-[#1E293B] border border-[#E6E2D8] rounded-md focus:outline-none focus:border-[#1E1B4B]"
                    />
                    <div className="flex gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setDraftPasswordByKey((prev) => ({
                            ...prev,
                            [key]: generateStrongPassword(12),
                          }))
                        }
                        title="Generate strong password"
                        className="inline-flex items-center gap-1 min-h-10 px-2.5 py-1.5 font-medium text-[#1E1B4B] bg-white border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#F59E0B]" />
                        <span>Generate</span>
                      </button>
                      {draft && (
                        <button
                          type="button"
                          onClick={() => void copyPassword(key, draft)}
                          aria-label="Copy password"
                          className="inline-flex items-center justify-center min-h-10 w-10 text-[#1E1B4B] bg-white border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer"
                        >
                          {copiedKey === key ? (
                            <Check className="w-3.5 h-3.5 text-[#15803D]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={savingKey === key || draft.trim().length < 8}
                        onClick={() => void handleSetUserPassword(user.role, user.id, user.name)}
                        className="min-h-10 px-3.5 py-1.5 font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        {savingKey === key ? 'Saving...' : hasPw ? 'Reset' : 'Set'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
