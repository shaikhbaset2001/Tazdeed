import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  RefreshCw,
  Server,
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
  adminEmail: string;
  teachers: Teacher[];
  students: Student[];
  guardians: Guardian[];
}

function generateStrongPassword(length = 12): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const arr = new Uint32Array(length);
  window.crypto.getRandomValues(arr);
  return Array.from(arr, (x) => chars[x % chars.length]).join('');
}

export function AdminSecurityTab({
  token,
  adminEmail,
  teachers,
  students,
  guardians,
}: AdminSecurityTabProps) {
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

  const copyText = async (key: string, value: string) => {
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
      {/* Left: Vercel Environment-Variable Admin Access Reference */}
      <div className="lg:col-span-5 bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-5">
        <div className="border-b border-[#F3F1EC] pb-4 space-y-1">
          <h3 className="font-display text-lg font-bold text-[#1E1B4B] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#F59E0B]" />
            <span>Vercel-Managed Admin Access</span>
          </h3>
          <p className="text-xs text-[#475569] leading-relaxed">
            Access to <span className="font-mono text-[#1E1B4B]">/admin</span> is controlled strictly by server-side Vercel Environment Variables with constant-time verification and automatic 15-minute lockout after 5 failed attempts.
          </p>
        </div>

        <div className="space-y-4 text-xs">
          <div className="p-3.5 bg-[#FAF9F6] border border-[#E6E2D8] rounded-md space-y-1">
            <p className="text-[11px] text-[#5C4033] font-medium">Active Admin Account</p>
            <p className="font-mono text-sm font-semibold text-[#1E1B4B] break-all">
              {adminEmail || 'Configured via Vercel Env'}
            </p>
          </div>

          <div className="space-y-2">
            <p className="font-semibold text-[#1E1B4B] flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-[#F59E0B]" />
              <span>Required Vercel Environment Variables</span>
            </p>
            <div className="divide-y divide-[#F3F1EC] border border-[#E6E2D8] rounded-md bg-[#FAF9F6]">
              {[
                { key: 'TAZDEED_ADMIN_EMAIL', desc: 'Administrator sign-in email' },
                { key: 'TAZDEED_ADMIN_PASSWORD', desc: 'Administrator sign-in password' },
                { key: 'SESSION_SECRET', desc: '32+ char random token signing secret' },
              ].map((item) => (
                <div key={item.key} className="px-3 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-[#1E1B4B] truncate">{item.key}</p>
                    <p className="text-[11px] text-[#475569]">{item.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(`env:${item.key}`, item.key)}
                    aria-label={`Copy ${item.key}`}
                    className="inline-flex items-center justify-center min-h-9 w-9 text-[#1E1B4B] bg-white border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer shrink-0"
                  >
                    {copiedKey === `env:${item.key}` ? (
                      <Check className="w-3.5 h-3.5 text-[#15803D]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#F3F1EC]">
            <p className="font-semibold text-[#1E1B4B]">How to Rotate Admin Email or Password</p>
            <ol className="list-decimal ps-4 space-y-1 text-[#475569] leading-relaxed">
              <li>Open your Tazdeed project in the Vercel Dashboard.</li>
              <li>Go to Settings → Environment Variables and update <span className="font-mono text-[#1E1B4B]">TAZDEED_ADMIN_EMAIL</span> or <span className="font-mono text-[#1E1B4B]">TAZDEED_ADMIN_PASSWORD</span>.</li>
              <li>Trigger a Redeploy from Deployments — new credentials activate immediately.</li>
            </ol>
          </div>
        </div>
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
            className="inline-flex items-center gap-1.5 min-h-9 px-3 py-1.5 text-xs font-medium text-[#1E1B4B] border border-[#E6E2D8] rounded-md hover:border-[#1E1B4B] cursor-pointer whitespace-nowrap shrink-0"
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
                          onClick={() => void copyText(key, draft)}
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
