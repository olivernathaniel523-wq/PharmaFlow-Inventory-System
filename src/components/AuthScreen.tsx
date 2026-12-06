import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  BarChart3,
  Box,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
  UserPlus,
} from 'lucide-react';
import { firebaseConfig } from '../lib/firebase';
import {
  getRememberedAccountHints,
  loginAccountWithEmail,
  logoutAccount,
  mapAuthErrorMessage,
  registerAdminAccountWithEmail,
  reloadCurrentUser,
  RememberedAccountHint,
  resendVerificationEmail,
  sendPasswordRecoveryEmail,
} from '../services/authService';

type AuthMode = 'signin' | 'register' | 'forgot-password' | 'forgot-email';

interface AuthScreenProps {
  pendingVerificationUser: User | null;
  onVerificationConfirmed: () => Promise<void>;
  externalError?: string | null;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  pendingVerificationUser,
  onVerificationConfirmed,
  externalError,
}) => {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(externalError || null);
  const [providerDisabled, setProviderDisabled] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [resendCooldown, setResendCooldown] = useState(0);
  const [rememberedHints, setRememberedHints] = useState<RememberedAccountHint[]>([]);
  const [emailLookupName, setEmailLookupName] = useState('');
  const [emailLookupResult, setEmailLookupResult] = useState<RememberedAccountHint[] | null>(null);

  useEffect(() => {
    if (externalError) {
      setErrorMsg(externalError);
    }
  }, [externalError]);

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
      await loginAccountWithEmail(email, password);
    } catch (err) {
      const mapped = mapAuthErrorMessage(err);
      setErrorMsg(mapped.message);
      setProviderDisabled(Boolean(mapped.isProviderDisabled));
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterAdmin = async (e: React.FormEvent) => {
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
      await registerAdminAccountWithEmail({
        fullName,
        email,
        password,
        licenseNumber,
      });
      setSuccessMsg(
        `Admin account created! A confirmation link has been sent to ${email.trim().toLowerCase()}.`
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
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/70 to-teal-50/40 flex items-center justify-center p-4 sm:p-8">
        <div className="max-w-md w-full bg-white border border-slate-200/90 shadow-xl shadow-blue-950/10 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2.5">
            <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700">
              <Mail className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">Confirm your email address</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              We sent a verification link to{' '}
              <span className="font-semibold text-slate-900">{pendingVerificationUser.email}</span>.
              Email confirmation is required before accessing pharmacy inventory records.
            </p>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              disabled={loading}
              onClick={handleCheckVerification}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-blue-700 to-indigo-600 hover:from-blue-800 hover:to-indigo-700 disabled:opacity-60 rounded-xl shadow-md shadow-blue-700/20 transition-all duration-150"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              I&apos;ve Confirmed My Email — Continue
            </button>

            <button
              type="button"
              disabled={loading || resendCooldown > 0}
              onClick={handleResendVerification}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-xl transition-colors duration-150"
            >
              <Mail className="w-4 h-4" />
              {resendCooldown > 0
                ? `Resend Confirmation (${resendCooldown}s)`
                : 'Resend Confirmation Email'}
            </button>

            <button
              type="button"
              onClick={() => void logoutAccount()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors duration-150"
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
    <div className="min-h-screen relative flex flex-col lg:flex-row bg-[#081a42] overflow-hidden">
      {/* Left Brand & Clinical Pharmacy Showcase */}
      <div className="lg:w-[54%] relative flex flex-col justify-between p-8 sm:p-10 lg:p-14 text-white overflow-hidden">
        <img
          src="/src/assets/images/pharmacy_clean_dispensary_1796551726675.jpg"
          alt="Clinical hospital pharmacy dispensary shelving"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35 scale-105"
        />
        {/* Deep clinical cobalt-to-teal scrim ensuring crisp contrast */}
        <div className="absolute inset-0 bg-gradient-to-br from-[#061436]/95 via-[#0a235c]/85 to-[#0d3b66]/80" />
        <div
          aria-hidden="true"
          className="absolute -bottom-24 -left-24 w-96 h-96 rounded-full bg-teal-400/15 blur-3xl pointer-events-none"
        />

        {/* Brand Lockup */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-400 to-blue-600 p-0.5 shadow-lg shadow-teal-500/20 flex items-center justify-center shrink-0">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="w-6 h-6 text-white"
              aria-hidden="true"
            >
              <path
                d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6V4z"
                fill="currentColor"
                fillOpacity="0.95"
              />
            </svg>
          </div>
          <span className="text-2xl font-bold tracking-tight whitespace-nowrap">
            MedShelf <span className="text-teal-300">Rx</span>
          </span>
        </div>

        {/* Hero Typography & 3 Feature Cards */}
        <div className="relative z-10 max-w-xl space-y-6 my-10 lg:my-0">
          <div className="space-y-4">
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-white leading-[1.12] [text-wrap:balance]">
              Pharmacy Inventory &amp;{' '}
              <span className="text-teal-300">Point-of-Sale</span> Control.
            </h1>
            <p className="text-sm sm:text-base text-slate-200/95 leading-relaxed max-w-lg">
              Sign in with your Admin or Seller email. Admins manage 800 pre-registered items, monitor stock, and register Seller credentials. Sellers open directly into the counter POS.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2">
            <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-xl p-4 space-y-2">
              <div className="w-8 h-8 rounded-lg bg-teal-400/15 border border-teal-300/25 flex items-center justify-center text-teal-300">
                <Box className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xl font-bold tabular-nums text-white">800+</div>
                <div className="text-xs text-slate-300">Pre-Registered SKUs</div>
              </div>
            </div>

            <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-xl p-4 space-y-2">
              <div className="w-8 h-8 rounded-lg bg-teal-400/15 border border-teal-300/25 flex items-center justify-center text-teal-300">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xl font-bold text-white">Role-Based</div>
                <div className="text-xs text-slate-300">Admin &amp; Seller Views</div>
              </div>
            </div>

            <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-xl p-4 space-y-2">
              <div className="w-8 h-8 rounded-lg bg-teal-400/15 border border-teal-300/25 flex items-center justify-center text-teal-300">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xl font-bold text-white">Live</div>
                <div className="text-xs text-slate-300">Barcode &amp; Alerts</div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Tagline */}
        <div className="relative z-10 space-y-2">
          <div className="text-sm font-medium italic text-slate-200 tracking-wide">
            Smarter Pharmacy. Better Service.
          </div>
          <div className="h-0.5 w-36 rounded-full bg-gradient-to-r from-teal-400 via-cyan-400 to-transparent" />
        </div>
      </div>

      {/* Right Light Curved Surface & Elevated Sign-In Card */}
      <div className="lg:w-[46%] relative flex items-center justify-center p-6 sm:p-10 lg:p-12 bg-gradient-to-br from-[#eef6ff] via-[#f7fbff] to-[#e6f7f5]">
        {/* Organic wave divider connecting dark left hero to light right form surface */}
        <svg
          aria-hidden="true"
          viewBox="0 0 120 800"
          preserveAspectRatio="none"
          className="hidden lg:block absolute inset-y-0 -left-16 w-24 h-full text-[#eef6ff] pointer-events-none"
        >
          <path
            d="M80,0 C10,190 110,410 30,620 C5,690 35,760 85,800 L120,800 L120,0 Z"
            fill="currentColor"
          />
        </svg>

        {/* Subtle geometric medical cross watermark accent in corner */}
        <svg
          aria-hidden="true"
          viewBox="0 0 120 120"
          className="hidden sm:block absolute top-6 right-6 w-28 h-28 text-blue-600/[0.07] pointer-events-none select-none"
        >
          <path d="M46 14h28v32h32v28H74v32H46V74H14V46h32V14z" fill="currentColor" />
        </svg>

        {/* Bottom-right soft teal wave accent */}
        <div
          aria-hidden="true"
          className="absolute bottom-0 right-0 w-72 h-40 bg-gradient-to-tl from-teal-400/20 via-blue-500/10 to-transparent rounded-tl-[100%] pointer-events-none"
        />

        <div className="relative z-10 w-full max-w-[440px] bg-white border border-slate-200/80 shadow-xl shadow-blue-950/10 rounded-2xl p-6 sm:p-8 space-y-5">
          {/* Segmented Tabs (Sign In vs Create Admin Account) */}
          {(mode === 'signin' || mode === 'register') && (
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-full">
              <button
                type="button"
                onClick={() => handleModeSwitch('signin')}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-full transition-all duration-150 whitespace-nowrap ${
                  mode === 'signin'
                    ? 'bg-gradient-to-r from-blue-700 to-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserIcon className="w-3.5 h-3.5 shrink-0" />
                Sign In
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('register')}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-full transition-all duration-150 whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-gradient-to-r from-blue-700 to-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                Create Admin Account
              </button>
            </div>
          )}

          {/* Header */}
          <div className="space-y-1.5">
            {mode === 'signin' && (
              <>
                <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                  Sign In to <span className="text-blue-700">MedShelf Rx</span>
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Enter your Admin or Seller email and password—your workspace opens based on your account email.
                </p>
              </>
            )}
            {mode === 'register' && (
              <>
                <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                  Create <span className="text-blue-700">Admin Account</span>
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Register an administrator account with email confirmation and password login.
                </p>
              </>
            )}
            {mode === 'forgot-password' && (
              <>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('signin')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-800 mb-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Sign In
                </button>
                <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                  Reset your password
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Enter your registered email and we will send a secure one-click password reset link.
                </p>
              </>
            )}
            {mode === 'forgot-email' && (
              <>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('signin')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-800 mb-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Sign In
                </button>
                <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                  Find your account email
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Recover your registered login email without complications.
                </p>
              </>
            )}
          </div>

          {/* Seller Account Notice */}
          {mode === 'signin' && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-blue-50/80 border border-blue-100 text-xs text-slate-700 leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
              <span>
                Seller accounts must be registered first by an Admin inside the{' '}
                <span className="font-semibold text-slate-900">Admin Panel → Sellers</span> tab before signing in.
              </span>
            </div>
          )}

          {/* Alerts */}
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-2">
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
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* SIGN IN FORM (Admin or Seller by Email) */}
          {mode === 'signin' && (
            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="staff@pharmacy.org"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-slate-50/70 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-800">Password</label>
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('forgot-password')}
                    className="text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline whitespace-nowrap"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-10 pr-10 py-2.5 text-sm bg-slate-50/70 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-gradient-to-r from-blue-700 to-indigo-600 hover:from-blue-800 hover:to-indigo-700 disabled:opacity-60 rounded-xl shadow-md shadow-blue-700/25 transition-all duration-150"
              >
                <LogIn className="w-4 h-4" />
                {loading ? 'Signing in...' : 'Sign In'}
              </button>

              <div className="flex items-center justify-between text-xs pt-1 gap-2">
                <button
                  type="button"
                  onClick={() => handleModeSwitch('forgot-email')}
                  className="text-slate-600 hover:text-slate-900 underline whitespace-nowrap"
                >
                  Forgot which email you used?
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('register')}
                  className="font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
                >
                  Create Admin Account
                </button>
              </div>
            </form>
          )}

          {/* CREATE ADMIN ACCOUNT FORM */}
          {mode === 'register' && (
            <form onSubmit={handleRegisterAdmin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Dr. Elena Navarro"
                    className="w-full pl-10 pr-3.5 py-2 text-sm bg-slate-50/70 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Admin Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@pharmacy.org"
                      className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50/70 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    License / ID (Optional)
                  </label>
                  <div className="relative">
                    <BadgeCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={licenseNumber}
                      onChange={(e) => setLicenseNumber(e.target.value)}
                      placeholder="RPH-40921"
                      className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50/70 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Password (min. 8 characters, letters &amp; numbers)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create strong password"
                    className="w-full pl-10 pr-10 py-2 text-sm bg-slate-50/70 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full pl-10 pr-3.5 py-2 text-sm bg-slate-50/70 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="text-xs text-slate-600 flex items-center gap-2 pt-0.5">
                <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0" />
                <span>A confirmation email will be sent to verify your Admin account.</span>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-gradient-to-r from-blue-700 to-indigo-600 hover:from-blue-800 hover:to-indigo-700 disabled:opacity-60 rounded-xl shadow-md shadow-blue-700/25 transition-all duration-150"
              >
                <UserPlus className="w-4 h-4" />
                {loading ? 'Creating Admin Account...' : 'Create Admin & Send Confirmation'}
              </button>
            </form>
          )}

          {/* FORGOT PASSWORD FORM */}
          {mode === 'forgot-password' && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Registered Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="staff@pharmacy.org"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-slate-50/70 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-gradient-to-r from-blue-700 to-indigo-600 hover:from-blue-800 hover:to-indigo-700 disabled:opacity-60 rounded-xl shadow-md shadow-blue-700/25 transition-all duration-150"
              >
                <KeyRound className="w-4 h-4" />
                {loading ? 'Sending Reset Link...' : 'Send Password Reset Email'}
              </button>

              <div className="text-xs text-slate-600 pt-1">
                Not sure which email you used?{' '}
                <button
                  type="button"
                  onClick={() => handleModeSwitch('forgot-email')}
                  className="font-semibold text-blue-700 hover:text-blue-800 underline"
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
                  <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                    Search Remembered Accounts by Name
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={emailLookupName}
                      onChange={(e) => setEmailLookupName(e.target.value)}
                      placeholder="Enter your name or leave blank"
                      className="flex-1 px-3.5 py-2 text-sm bg-slate-50/70 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl whitespace-nowrap"
                    >
                      Check Hints
                    </button>
                  </div>
                </div>
              </form>

              {emailLookupResult !== null && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                  {emailLookupResult.length === 0 ? (
                    <p className="text-xs text-slate-600">
                      No saved email hints found on this browser. Admins can check Seller emails in the Admin Panel directory.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-slate-700">
                        Previously used accounts on this workstation:
                      </p>
                      {emailLookupResult.map((hint, idx) => (
                        <div
                          key={`${hint.maskedEmail}-${idx}`}
                          className="flex items-center justify-between text-xs bg-white border border-slate-200 rounded-lg px-3 py-2"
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

              <div className="bg-blue-50/80 border border-blue-100 rounded-xl p-3.5 space-y-1.5 text-xs text-slate-600">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                  <HelpCircle className="w-3.5 h-3.5 text-blue-700" />
                  Account Recovery Options
                </div>
                <p>
                  Sellers can ask an Admin to check their registered email in the Admin Panel&apos;s Sellers directory, or reset their password via{' '}
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('forgot-password')}
                    className="font-semibold text-blue-700 underline"
                  >
                    Reset Password
                  </button>
                  .
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
