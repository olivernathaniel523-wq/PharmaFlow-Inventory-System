import React, { useState } from 'react';
import { Lock, LogOut, ShieldAlert, Unlock } from 'lucide-react';
import { SaltedPinHash, verifySaltedPin } from '../lib/pinHash';
import { mapAuthErrorMessage, verifyCurrentUserPassword } from '../services/authService';
import { UserProfile } from '../types/pharmacy';

interface PosLockOverlayProps {
  seller: UserProfile;
  shiftPinRecord: SaltedPinHash | null;
  onPinExhausted: () => void;
  onUnlocked: (method: 'PIN' | 'Password') => void;
  onSignOut: () => Promise<void>;
}

export const PosLockOverlay: React.FC<PosLockOverlayProps> = ({
  seller,
  shiftPinRecord,
  onPinExhausted,
  onUnlocked,
  onSignOut,
}) => {
  const [mode, setMode] = useState<'pin' | 'password'>(shiftPinRecord ? 'pin' : 'password');
  const [pinAttempt, setPinAttempt] = useState('');
  const [passwordAttempt, setPasswordAttempt] = useState('');
  const [failedPinCount, setFailedPinCount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeMode = shiftPinRecord ? mode : 'password';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      if (activeMode === 'pin' && shiftPinRecord) {
        const matched = await verifySaltedPin(pinAttempt, shiftPinRecord);
        if (!matched) {
          const nextFails = failedPinCount + 1;
          setFailedPinCount(nextFails);
          setPinAttempt('');
          if (nextFails >= 5) {
            onPinExhausted();
            setMode('password');
            setErrorMsg(
              'Too many incorrect PIN attempts. Quick-Lock PIN cleared; verify with your account password.'
            );
          } else {
            setErrorMsg(`Incorrect Quick-Lock PIN (${5 - nextFails} attempt(s) left).`);
          }
          return;
        }
        setPinAttempt('');
        onUnlocked('PIN');
        return;
      }

      if (!passwordAttempt) {
        setErrorMsg('Enter your account password to unlock this POS counter.');
        return;
      }
      await verifyCurrentUserPassword(passwordAttempt);
      setPasswordAttempt('');
      onUnlocked('Password');
    } catch (err) {
      const mapped = mapAuthErrorMessage(err);
      setErrorMsg(mapped.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="POS Counter Locked"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-5 shadow-2xl">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">POS Counter Locked</h2>
            <p className="text-xs text-slate-500 truncate">
              {seller.displayName} · {seller.email}
            </p>
          </div>
        </div>

        {shiftPinRecord && (
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 border border-slate-200 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setMode('pin');
                setErrorMsg(null);
              }}
              className={`py-1.5 px-3 text-xs font-medium rounded-lg transition-colors ${
                activeMode === 'pin'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Quick-Lock PIN
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('password');
                setErrorMsg(null);
              }}
              className={`py-1.5 px-3 text-xs font-medium rounded-lg transition-colors ${
                activeMode === 'password'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Account Password
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {activeMode === 'pin' && shiftPinRecord ? (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-800">
                Enter Shift Quick-Lock PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                autoFocus
                value={pinAttempt}
                onChange={(e) => setPinAttempt(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                className="w-full px-4 py-2.5 text-center text-lg tracking-[0.4em] font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-800">
                Account Password
              </label>
              <input
                type="password"
                autoComplete="current-password"
                autoFocus
                value={passwordAttempt}
                onChange={(e) => setPasswordAttempt(e.target.value)}
                placeholder="Enter your password to resume shift"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl transition-colors"
            >
              <Unlock className="w-4 h-4" />
              {submitting ? 'Verifying...' : 'Unlock POS Counter'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
