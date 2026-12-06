import React, { useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserCheck,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { createSaltedPinHash, SaltedPinHash } from '../lib/pinHash';
import {
  changeCurrentUserPassword,
  getCurrentAuthSessionInfo,
  mapAuthErrorMessage,
  reloadCurrentUser,
} from '../services/authService';
import { UserProfile } from '../types/pharmacy';

export interface SecurityAuditEntry {
  id: string;
  label: string;
  detail: string;
  timestamp: string;
}

interface SellerSecurityViewProps {
  seller: UserProfile;
  autoLockMinutes: 0 | 2 | 5 | 10;
  onChangeAutoLockMinutes: (mins: 0 | 2 | 5 | 10) => void;
  shiftPinRecord: SaltedPinHash | null;
  onUpdateShiftPin: (record: SaltedPinHash | null) => void;
  maskShiftRevenue: boolean;
  onToggleMaskShiftRevenue: (next: boolean) => void;
  securityEvents: SecurityAuditEntry[];
  onRecordSecurityEvent: (label: string, detail: string) => void;
  onLockScreenNow: () => void;
  onSendResetEmail: () => Promise<void>;
  resetSending: boolean;
  onSignOut: () => Promise<void>;
  onToast: (msg: string) => void;
}

function formatTimestamp(raw: string | null): string {
  if (!raw) return 'Active session';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const SellerSecurityView: React.FC<SellerSecurityViewProps> = ({
  seller,
  autoLockMinutes,
  onChangeAutoLockMinutes,
  shiftPinRecord,
  onUpdateShiftPin,
  maskShiftRevenue,
  onToggleMaskShiftRevenue,
  securityEvents,
  onRecordSecurityEvent,
  onLockScreenNow,
  onSendResetEmail,
  resetSending,
  onSignOut,
  onToast,
}) => {
  const [sessionRefreshTick, setSessionRefreshTick] = useState(0);
  const [refreshingToken, setRefreshingToken] = useState(false);

  // Change Password State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [pwSubmitting, setPwSubmitting] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  // Quick-Lock PIN State
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinSaving, setPinSaving] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const sessionInfo = useMemo(() => {
    void sessionRefreshTick;
    return getCurrentAuthSessionInfo();
  }, [sessionRefreshTick]);

  const passwordRules = useMemo(() => {
    return {
      minLength: newPassword.length >= 8,
      hasLetter: /[a-zA-Z]/.test(newPassword),
      hasNumber: /[0-9]/.test(newPassword),
      hasSpecial: /[^a-zA-Z0-9]/.test(newPassword),
    };
  }, [newPassword]);

  const handleRefreshSession = async () => {
    if (!auth.currentUser) return;
    setRefreshingToken(true);
    try {
      await reloadCurrentUser(auth.currentUser);
      setSessionRefreshTick((prev) => prev + 1);
      onRecordSecurityEvent('Session Token Refreshed', 'Verified active account token with server.');
      onToast('Session token and verification status refreshed.');
    } catch (err) {
      const mapped = mapAuthErrorMessage(err);
      onToast(mapped.message);
    } finally {
      setRefreshingToken(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);

    if (!currentPassword) {
      setPwError('Enter your current password to verify your identity.');
      return;
    }
    if (!passwordRules.minLength || !passwordRules.hasLetter || !passwordRules.hasNumber) {
      setPwError('New password must be at least 8 characters and include letters and numbers.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New password and confirmation do not match.');
      return;
    }

    setPwSubmitting(true);
    try {
      await changeCurrentUserPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwSuccess('Your password has been updated and your session token refreshed.');
      onRecordSecurityEvent('Account Password Updated', 'Re-authenticated and changed account password.');
      onToast('Account password updated successfully.');
    } catch (err) {
      const mapped = mapAuthErrorMessage(err);
      setPwError(mapped.message);
    } finally {
      setPwSubmitting(false);
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);

    if (!/^\d{4,6}$/.test(pinInput.trim())) {
      setPinError('Enter a 4 to 6 digit numeric PIN.');
      return;
    }
    if (pinInput.trim() !== pinConfirm.trim()) {
      setPinError('PIN confirmation does not match.');
      return;
    }

    setPinSaving(true);
    try {
      const salted = await createSaltedPinHash(pinInput.trim());
      onUpdateShiftPin(salted);
      setPinInput('');
      setPinConfirm('');
      onRecordSecurityEvent('Quick-Lock PIN Configured', 'Enabled 4-6 digit salted session lock PIN.');
      onToast('Shift Quick-Lock PIN enabled for this POS session.');
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Could not set Quick-Lock PIN.');
    } finally {
      setPinSaving(false);
    }
  };

  const handleClearPin = () => {
    onUpdateShiftPin(null);
    setPinInput('');
    setPinConfirm('');
    setPinError(null);
    onRecordSecurityEvent('Quick-Lock PIN Cleared', 'Counter unlock now requires account password.');
    onToast('Shift Quick-Lock PIN removed.');
  };

  return (
    <div className="max-w-6xl space-y-5">
      {/* Page Title & Quick Lock Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">
            Profile &amp; Counter Security
          </h1>
          <p className="text-xs text-slate-600">
            Manage account credentials, counter auto-lock, shift Quick-Lock PIN, and active session security.
          </p>
        </div>

        <button
          type="button"
          onClick={onLockScreenNow}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Lock className="w-3.5 h-3.5" />
          Lock Counter Screen Now
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Identity + Terminal Guard */}
        <div className="lg:col-span-5 space-y-5">
          {/* Staff Identity & Session Verification */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 truncate">
                  {seller.displayName}
                </h2>
                <p className="text-xs text-slate-500 truncate">
                  Seller · {seller.licenseNumber || 'Counter POS Staff'}
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-200 border-y border-slate-200 text-xs">
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-500 shrink-0">Registered Email</span>
                <span className="font-mono text-slate-900 truncate">{seller.email}</span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-500">Access Status</span>
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {sessionInfo?.emailVerified ? 'Active & Email Verified' : 'Active'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-500">Assigned Counter ID</span>
                <span className="font-mono text-slate-900">
                  {seller.licenseNumber || 'POS-Counter'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-500">Auth Method</span>
                <span className="text-slate-900 font-medium">
                  Email &amp; Password
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-500">Last Sign-In</span>
                <span className="text-slate-700 tabular-nums text-right">
                  {formatTimestamp(sessionInfo?.lastSignInTime || null)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-500">Staff ID</span>
                <span className="font-mono text-[11px] text-slate-600 truncate max-w-[170px]">
                  {seller.uid}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={refreshingToken}
                onClick={() => void handleRefreshSession()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingToken ? 'animate-spin' : ''}`} />
                {refreshingToken ? 'Refreshing...' : 'Verify Session'}
              </button>

              <button
                type="button"
                onClick={() => void onSignOut()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>

          {/* Counter Screen Lock & Privacy Guard */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">POS Counter Protection</h3>
                <p className="text-[11px] text-slate-500">
                  Safeguard unattended iPad or counter stations.
                </p>
              </div>
            </div>

            {/* Inactivity Auto-Lock */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  Inactivity Auto-Lock
                </span>
                <span className="text-[11px] text-slate-500">
                  {autoLockMinutes === 0 ? 'Disabled' : `After ${autoLockMinutes} min idle`}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {([0, 2, 5, 10] as const).map((mins) => {
                  const selected = autoLockMinutes === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => {
                        onChangeAutoLockMinutes(mins);
                        onRecordSecurityEvent(
                          'Auto-Lock Timer Updated',
                          mins === 0 ? 'Disabled idle auto-lock.' : `Set idle auto-lock to ${mins} minute(s).`
                        );
                      }}
                      className={`py-1.5 px-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        selected
                          ? 'bg-emerald-50 border-emerald-600 text-emerald-800'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {mins === 0 ? 'Off' : `${mins} min`}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Privacy Mode Toggle */}
            <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200">
              <div>
                <div className="text-xs font-semibold text-slate-800">
                  Counter Revenue Privacy Mask
                </div>
                <div className="text-[11px] text-slate-500">
                  Hide shift peso totals on My Shift Sales screens.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={maskShiftRevenue}
                onClick={() => {
                  const next = !maskShiftRevenue;
                  onToggleMaskShiftRevenue(next);
                  onRecordSecurityEvent(
                    'Revenue Privacy Mask',
                    next ? 'Masked shift peso totals.' : 'Revealed shift peso totals.'
                  );
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  maskShiftRevenue ? 'bg-emerald-700' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    maskShiftRevenue ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Shift Quick-Lock PIN */}
            <div className="pt-3 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-800">
                    Shift Quick-Lock PIN (4–6 Digits)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {shiftPinRecord
                      ? 'Active for this shift (salted hash in session memory).'
                      : 'Optional fast unlock for your locked POS counter.'}
                  </div>
                </div>
                {shiftPinRecord && (
                  <button
                    type="button"
                    onClick={handleClearPin}
                    className="text-xs font-medium text-rose-700 hover:text-rose-900 hover:underline whitespace-nowrap"
                  >
                    Clear PIN
                  </button>
                )}
              </div>

              <form onSubmit={handleSavePin} className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder={shiftPinRecord ? 'New PIN (4-6)' : 'Enter 4-6 digits'}
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinConfirm}
                    onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Confirm PIN"
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                {pinError && <div className="text-[11px] text-rose-700">{pinError}</div>}
                <button
                  type="submit"
                  disabled={pinSaving}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-50 rounded-lg transition-colors"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  {pinSaving
                    ? 'Securing PIN...'
                    : shiftPinRecord
                    ? 'Update Quick-Lock PIN'
                    : 'Set Shift Quick-Lock PIN'}
                </button>
              </form>
            </div>
          </div>
        </div>

        {/* Right Column: Password Security + Safeguards & Audit Log */}
        <div className="lg:col-span-7 space-y-5">
          {/* Update Account Password Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Change Account Password
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Requires re-verifying your current password before updating credentials.
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handlePasswordChange} className="space-y-3.5">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-800">
                  Current Password
                </label>
                <div className="relative">
                  <input
                    type={showCurrentPw ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    className="w-full pl-3 pr-9 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPw((p) => !p)}
                    aria-label={showCurrentPw ? 'Hide current password' : 'Show current password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-800">
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPw ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      className="w-full pl-3 pr-9 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPw((p) => !p)}
                      aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-800">
                    Confirm New Password
                  </label>
                  <input
                    type={showNewPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              {/* Password Strength Checklist */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-[11px]">
                <div className={passwordRules.minLength ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                  {passwordRules.minLength ? '✓' : '○'} 8+ characters
                </div>
                <div className={passwordRules.hasLetter ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                  {passwordRules.hasLetter ? '✓' : '○'} Letters (A–Z)
                </div>
                <div className={passwordRules.hasNumber ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                  {passwordRules.hasNumber ? '✓' : '○'} Number (0–9)
                </div>
                <div className={passwordRules.hasSpecial ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                  {passwordRules.hasSpecial ? '✓' : '○'} Symbol (!@#)
                </div>
              </div>

              {pwError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{pwError}</span>
                </div>
              )}

              {pwSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>{pwSuccess}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={resetSending}
                  onClick={() => void onSendResetEmail()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg transition-colors"
                >
                  <Mail className="w-3.5 h-3.5" />
                  {resetSending ? 'Sending...' : 'Send Password Reset Email Instead'}
                </button>

                <button
                  type="submit"
                  disabled={pwSubmitting}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {pwSubmitting ? 'Updating Password...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>

          {/* Active Safeguards & Shift Security Log */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <Activity className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Active Safeguards &amp; Shift Activity Log
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Real-time protection posture and security events for this counter session.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <span className="text-slate-600">Verified Email Enforcement</span>
                <span className="font-semibold text-emerald-700 whitespace-nowrap">Enabled</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <span className="text-slate-600">Role-Scoped Permissions</span>
                <span className="font-semibold text-emerald-700 whitespace-nowrap">Seller POS Only</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <span className="text-slate-600">Idle Auto-Lock Guard</span>
                <span className="font-semibold text-slate-800 whitespace-nowrap">
                  {autoLockMinutes === 0 ? 'Manual Only' : `${autoLockMinutes} min`}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <span className="text-slate-600">Counter Quick-Lock PIN</span>
                <span className="font-semibold text-slate-800 whitespace-nowrap">
                  {shiftPinRecord ? 'Salted Hash Active' : 'Account Password'}
                </span>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-2">
              <div className="text-xs font-semibold text-slate-800">
                Current Shift Security Events
              </div>
              <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
                {securityEvents.map((ev) => (
                  <div key={ev.id} className="py-2 flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900">{ev.label}</div>
                      <div className="text-[11px] text-slate-500">{ev.detail}</div>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap shrink-0">
                      {ev.timestamp}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
