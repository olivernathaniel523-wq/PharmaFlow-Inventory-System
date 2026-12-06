import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import {
  getRememberedAccountHints,
  loginWithEmail,
  loginWithGoogle,
  logoutAccount,
  mapAuthErrorMessage,
  registerAccountWithEmail,
  RememberedAccountHint,
  reloadCurrentUser,
  resendVerificationEmail,
  sendPasswordRecoveryEmail,
} from '../services/authService';
import { firebaseConfig } from '../lib/firebase';

type AuthMode = 'signin' | 'register' | 'forgot-password' | 'forgot-email';

interface AuthScreenProps {
  pendingVerificationUser: User | null;
  onVerificationConfirmed: () => Promise<void>;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  pendingVerificationUser,
  onVerificationConfirmed,
}) => {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [providerDisabled, setProviderDisabled] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [resendCooldown, setResendCooldown] = useState(0);
  const [rememberedHints, setRememberedHints] = useState<RememberedAccountHint[]>([]);
  const [emailLookupName, setEmailLookupName] = useState('');
  const [emailLookupResult, setEmailLookupResult] = useState<RememberedAccountHint[] | null>(null);

  useEffect(() => {
    setRememberedHints(getRememberedAccountHints());
  }, [mode]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const clearFeedback = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setProviderDisabled(false);
  };

  const handleModeSwitch = (next: AuthMode) => {
    clearFeedback();
    setMode(next);
  };

  const validateEmailFormat = (val: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    if (!validateEmailFormat(email)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      await loginWithEmail(email, password);
    } catch (err) {
      const mapped = mapAuthErrorMessage(err);
      setErrorMsg(mapped.message);
      setProviderDisabled(Boolean(mapped.isProviderDisabled));
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    if (fullName.trim().length < 2) {
      setErrorMsg('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!validateEmailFormat(email)) {
      setErrorMsg('Please enter a valid email address for confirmation.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }
    if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
      setErrorMsg('Password must include both letters and numbers for security.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match. Please re-type your password.');
      return;
    }

    setLoading(true);
    try {
      await registerAccountWithEmail({
        fullName,
        email,
        password,
        licenseNumber,
      });
      setSuccessMsg(
        `Account created! A confirmation link has been sent to ${email.trim().toLowerCase()}.`
      );
      setResendCooldown(30);
    } catch (err) {
      const mapped = mapAuthErrorMessage(err);
      setErrorMsg(mapped.message);
      setProviderDisabled(Boolean(mapped.isProviderDisabled));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    if (!validateEmailFormat(email)) {
      setErrorMsg('Enter the email address associated with your account.');
      return;
    }

    setLoading(true);
    try {
      await sendPasswordRecoveryEmail(email);
      setSuccessMsg(
        `Password reset instructions sent to ${email.trim().toLowerCase()}. Check your inbox and spam folder, then sign in with your new password.`
      );
    } catch (err) {
      const mapped = mapAuthErrorMessage(err);
      setErrorMsg(mapped.message);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotEmailLookup = (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const query = emailLookupName.trim().toLowerCase();
    if (!query) {
      setEmailLookupResult(rememberedHints);
      return;
    }
    const matches = rememberedHints.filter((h) =>
      h.displayName.toLowerCase().includes(query)
    );
    setEmailLookupResult(matches);
  };

  const handleGoogleSignIn = async () => {
    clearFeedback();
    setLoading(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      const mapped = mapAuthErrorMessage(err);
      setErrorMsg(mapped.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCheckVerification = async () => {
    if (!pendingVerificationUser) return;
    clearFeedback();
    setLoading(true);
    try {
      const refreshed = await reloadCurrentUser(pendingVerificationUser);
      if (refreshed.emailVerified) {
        await onVerificationConfirmed();
      } else {
        setErrorMsg(
          'Your email is not confirmed yet. Please click the verification link sent to your inbox, then press Check Status again.'
        );
      }
    } catch (err) {
      const mapped = mapAuthErrorMessage(err);
      setErrorMsg(mapped.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingVerificationUser || resendCooldown > 0) return;
    clearFeedback();
    setLoading(true);
    try {
      await resendVerificationEmail(pendingVerificationUser);
      setResendCooldown(45);
      setSuccessMsg(`A fresh confirmation email was sent to ${pendingVerificationUser.email}.`);
    } catch (err) {
      const mapped = mapAuthErrorMessage(err);
      setErrorMsg(mapped.message);
    } finally {
      setLoading(false);
    }
  };

  const firebaseProvidersUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

  if (pendingVerificationUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-8">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="w-11 h-11 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700">
              <Mail className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">Confirm your email address</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              We sent a verification link to{' '}
              <span className="font-medium text-slate-900">{pendingVerificationUser.email}</span>.
              Email confirmation is required before accessing pharmacy inventory records.
            </p>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              disabled={loading}
              onClick={handleCheckVerification}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              I&apos;ve Confirmed My Email — Continue
            </button>

            <button
              type="button"
              disabled={loading || resendCooldown > 0}
              onClick={handleResendVerification}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg transition-colors"
            >
              <Mail className="w-4 h-4" />
              {resendCooldown > 0
                ? `Resend Confirmation (${resendCooldown}s)`
                : 'Resend Confirmation Email'}
            </button>

            <button
              type="button"
              onClick={() => void logoutAccount()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out and use another account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Brand & Dispensary Visual Panel */}
      <div className="lg:w-1/2 relative bg-slate-900 text-white flex flex-col justify-between p-8 lg:p-12 min-h-[280px] lg:min-h-screen overflow-hidden">
        <img
          src="/src/assets/images/pharmacy_clean_dispensary_1796551726675.jpg"
          alt="Clinical hospital pharmacy dispensary shelving"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-900/70 to-slate-900/50" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-teal-600 flex items-center justify-center font-bold text-white text-sm">
            Rx
          </div>
          <span className="text-xl font-bold tracking-tight">MedShelf Rx</span>
        </div>

        <div className="relative z-10 max-w-lg space-y-4 my-8 lg:my-0">
          <h1 className="text-3xl lg:text-4xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
            Real-time pharmacy stock control from dock to counter.
          </h1>
          <p className="text-sm lg:text-base text-slate-200 leading-relaxed">
            Pre-loaded with 800 standardized pharmacy items. Scan barcodes with your camera or handheld reader to receive imports, assign shelf bins, dispense sales, and catch low-stock alerts immediately.
          </p>
          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/15">
            <div>
              <div className="text-xl font-semibold tabular-nums text-white">800</div>
              <div className="text-xs text-slate-300">Pre-Registered SKUs</div>
            </div>
            <div>
              <div className="text-xl font-semibold tabular-nums text-white">3-Stage</div>
              <div className="text-xs text-slate-300">Import · Shelf · Sell</div>
            </div>
            <div>
              <div className="text-xl font-semibold tabular-nums text-white">Live</div>
              <div className="text-xs text-slate-300">Barcode & Alerts</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-300">
          Verified pharmacist access · Encrypted cloud synchronization
        </div>
      </div>

      {/* Right Authentication & Recovery Panel */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          {/* Segmented Mode Tabs */}
          {(mode === 'signin' || mode === 'register') && (
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => handleModeSwitch('signin')}
                className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'signin'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Staff Sign In
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('register')}
                className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {/* Header */}
          <div className="space-y-1">
            {mode === 'signin' && (
              <>
                <h2 className="text-xl font-bold text-slate-900">Sign in to MedShelf Rx</h2>
                <p className="text-sm text-slate-600">
                  Access real-time shelf tracking, barcode POS, and alerts.
                </p>
              </>
            )}
            {mode === 'register' && (
              <>
                <h2 className="text-xl font-bold text-slate-900">Create pharmacist account</h2>
                <p className="text-sm text-slate-600">
                  Register with email confirmation and secure password login.
                </p>
              </>
            )}
            {mode === 'forgot-password' && (
              <>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('signin')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-800 mb-2"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Sign In
                </button>
                <h2 className="text-xl font-bold text-slate-900">Reset your password</h2>
                <p className="text-sm text-slate-600">
                  Enter your account email and we will send a secure one-click password reset link.
                </p>
              </>
            )}
            {mode === 'forgot-email' && (
              <>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('signin')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-800 mb-2"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Sign In
                </button>
                <h2 className="text-xl font-bold text-slate-900">Find your account email</h2>
                <p className="text-sm text-slate-600">
                  Recover your registered login email without complications.
                </p>
              </>
            )}
          </div>

          {/* Alerts */}
          {errorMsg && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{errorMsg}</span>
              </div>
              {providerDisabled && (
                <div className="pl-6 space-y-1.5 text-red-900">
                  <p className="font-medium">Quick 1-minute setup:</p>
                  <ol className="list-decimal list-inside space-y-0.5">
                    <li>Open Firebase Console Authentication Providers</li>
                    <li>Enable &ldquo;Email/Password&rdquo; and click Save</li>
                  </ol>
                  <a
                    href={firebaseProvidersUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block underline font-medium text-red-900 hover:text-red-700"
                  >
                    Open Firebase Authentication Providers
                  </a>
                </div>
              )}
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* SIGN IN FORM */}
          {mode === 'signin' && (
            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="pharmacist@clinic.org"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-700">Password</label>
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('forgot-password')}
                    className="text-xs font-medium text-teal-700 hover:text-teal-800"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors"
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </button>

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={() => handleModeSwitch('forgot-email')}
                  className="text-slate-600 hover:text-slate-900 underline"
                >
                  Forgot which email you used?
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('register')}
                  className="font-medium text-teal-700 hover:text-teal-800"
                >
                  New staff? Create account
                </button>
              </div>
            </form>
          )}

          {/* CREATE ACCOUNT FORM */}
          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Dr. Elena Navarro"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Work Email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@pharmacy.org"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    License / Staff ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={licenseNumber}
                    onChange={(e) => setLicenseNumber(e.target.value)}
                    placeholder="RPH-40921"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Password (min. 8 characters, letters & numbers)
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create strong password"
                    className="w-full px-3.5 py-2 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Confirm Password
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                />
              </div>

              <div className="text-xs text-slate-500 flex items-center gap-2 pt-0.5">
                <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
                <span>A confirmation email will be sent to verify your account.</span>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors"
              >
                <UserPlus className="w-4 h-4" />
                {loading ? 'Creating Account...' : 'Create Account & Send Confirmation'}
              </button>
            </form>
          )}

          {/* FORGOT PASSWORD FORM */}
          {mode === 'forgot-password' && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Registered Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@pharmacy.org"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors"
              >
                <KeyRound className="w-4 h-4" />
                {loading ? 'Sending Reset Link...' : 'Send Password Reset Email'}
              </button>

              <div className="text-xs text-slate-600 pt-1">
                Not sure which email you used?{' '}
                <button
                  type="button"
                  onClick={() => handleModeSwitch('forgot-email')}
                  className="font-medium text-teal-700 hover:text-teal-800 underline"
                >
                  Look up account email
                </button>
              </div>
            </form>
          )}

          {/* FORGOT EMAIL RECOVERY */}
          {mode === 'forgot-email' && (
            <div className="space-y-4">
              <form onSubmit={handleForgotEmailLookup} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Search Remembered Accounts by Name
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={emailLookupName}
                      onChange={(e) => setEmailLookupName(e.target.value)}
                      placeholder="Enter your name or leave blank"
                      className="flex-1 px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                    >
                      Check Hints
                    </button>
                  </div>
                </div>
              </form>

              {emailLookupResult !== null && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2">
                  {emailLookupResult.length === 0 ? (
                    <p className="text-xs text-slate-600">
                      No saved email hints found on this browser. Use &ldquo;Continue with Google&rdquo; below to locate your account automatically, or contact your lead pharmacy administrator.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-slate-700">
                        Previously used accounts on this workstation:
                      </p>
                      {emailLookupResult.map((hint, idx) => (
                        <div
                          key={`${hint.maskedEmail}-${idx}`}
                          className="flex items-center justify-between text-xs bg-white border border-slate-200 rounded-md px-3 py-2"
                        >
                          <div>
                            <div className="font-medium text-slate-900">{hint.displayName}</div>
                            <div className="font-mono text-slate-600">{hint.maskedEmail}</div>
                          </div>
                          <span className="text-slate-400 tabular-nums">{hint.lastSeenAt}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1.5 text-xs text-slate-600">
                <div className="flex items-center gap-1.5 font-medium text-slate-800">
                  <HelpCircle className="w-3.5 h-3.5 text-teal-700" />
                  Instant Account Recovery Options
                </div>
                <p>
                  1. Sign in directly with your Google Workspace / Gmail account below—no password needed.
                </p>
                <p>
                  2. Once you recall your email, switch to{' '}
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('forgot-password')}
                    className="font-medium text-teal-700 underline"
                  >
                    Reset Password
                  </button>{' '}
                  to regain access immediately.
                </p>
              </div>
            </div>
          )}

          {/* Divider + Google OAuth Quick Access */}
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white px-2.5 text-slate-500">or continue with</span>
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={handleGoogleSignIn}
            className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            Continue with Google
          </button>
        </div>
      </div>
    </div>
  );
};
