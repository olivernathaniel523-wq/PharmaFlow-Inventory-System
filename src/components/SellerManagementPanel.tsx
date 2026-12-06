import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import { firebaseConfig } from '../lib/firebase';
import {
  mapAuthErrorMessage,
  registerSellerByAdmin,
  removeSellerProfile,
  sendPasswordRecoveryEmail,
  subscribeToRegisteredSellers,
  updateSellerAccountStatus,
} from '../services/authService';
import { UserProfile } from '../types/pharmacy';

interface SellerManagementPanelProps {
  adminProfile: UserProfile;
  onNotify: (message: string) => void;
}

export const SellerManagementPanel: React.FC<SellerManagementPanelProps> = ({
  adminProfile,
  onNotify,
}) => {
  const [sellers, setSellers] = useState<UserProfile[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [badgeId, setBadgeId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [providerDisabled, setProviderDisabled] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setLoadingList(true);
    const unsub = subscribeToRegisteredSellers(
      (list) => {
        setSellers(list);
        setLoadingList(false);
      },
      (err) => {
        setErrorMsg(err.message);
        setLoadingList(false);
      }
    );
    return unsub;
  }, []);

  const handleCreateSeller = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setProviderDisabled(false);

    if (fullName.trim().length < 2) {
      setErrorMsg('Enter the seller’s full name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Enter a valid email address for the seller.');
      return;
    }
    if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
      setErrorMsg('Seller password must be at least 8 characters and include letters and numbers.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await registerSellerByAdmin({
        fullName,
        email,
        password,
        badgeId,
        adminUid: adminProfile.uid,
      });
      const msg = `Seller "${created.displayName}" (${created.email}) registered! A verification email was sent to their inbox so they can sign in on the Seller Portal.`;
      setSuccessMsg(msg);
      onNotify(`Registered seller account: ${created.email}`);
      setFullName('');
      setEmail('');
      setBadgeId('');
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      const mapped = mapAuthErrorMessage(err);
      setErrorMsg(mapped.message);
      setProviderDisabled(Boolean(mapped.isProviderDisabled));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (seller: UserProfile) => {
    const nextStatus = seller.status === 'disabled' ? 'active' : 'disabled';
    try {
      await updateSellerAccountStatus(seller.uid, nextStatus);
      onNotify(
        `Seller ${seller.displayName} is now ${nextStatus === 'active' ? 'Active' : 'Disabled'}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update seller status.');
    }
  };

  const handleSendReset = async (seller: UserProfile) => {
    try {
      await sendPasswordRecoveryEmail(seller.email);
      onNotify(`Password reset email sent to ${seller.email}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send reset email.');
    }
  };

  const handleRemove = async (seller: UserProfile) => {
    try {
      await removeSellerProfile(seller.uid);
      onNotify(`Removed seller access for ${seller.displayName}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to remove seller.');
    }
  };

  const firebaseProvidersUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Register Seller Email & Password Form */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900">
            Register Seller Account
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Pre-register a Seller&apos;s email and password here before they sign in to the Seller Panel. Your Admin session stays logged in.
          </p>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            {providerDisabled && (
              <a
                href={firebaseProvidersUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-block pl-6 underline font-medium text-red-900"
              >
                Enable Email/Password in Firebase Console
              </a>
            )}
          </div>
        )}

        {successMsg && (
          <div className="flex items-start gap-2 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleCreateSeller} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Seller Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Marco Santos"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Counter / Badge ID
              </label>
              <input
                type="text"
                value={badgeId}
                onChange={(e) => setBadgeId(e.target.value)}
                placeholder="POS-02"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Seller Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seller1@pharmacy.org"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Initial Password (min. 8 chars, letters &amp; numbers)
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create seller password"
                className="w-full px-3 py-2 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((p) => !p)}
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
              placeholder="Re-enter seller password"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="flex items-start gap-2 text-xs text-slate-500 pt-0.5">
            <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
            <span>
              A confirmation email is sent automatically to the seller so they can verify and access the Seller Panel.
            </span>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            {submitting ? 'Registering Seller...' : 'Register Seller Account'}
          </button>
        </form>
      </div>

      {/* Right: Registered Sellers Directory */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Authorized Seller Accounts
            </h3>
            <p className="text-xs text-slate-500">
              Only active accounts listed here can sign in via the Seller Portal.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-600 tabular-nums">
            {sellers.length} sellers
          </span>
        </div>

        {loadingList ? (
          <div className="p-6 text-xs text-slate-500">Loading seller directory...</div>
        ) : sellers.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <UserCheck className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-medium text-slate-900">No sellers registered yet</div>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Use the form on the left to register a Seller&apos;s email and password before they log into the Seller POS panel.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4">Seller &amp; Badge</th>
                  <th className="py-3 px-4">Registered Email</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {sellers.map((seller) => {
                  const isDisabled = seller.status === 'disabled';
                  return (
                    <tr key={seller.uid} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{seller.displayName}</div>
                        <div className="font-mono text-slate-500">
                          {seller.licenseNumber || 'Counter Staff'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700">{seller.email}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={
                            isDisabled
                              ? 'text-red-700 font-medium'
                              : 'text-emerald-700 font-medium'
                          }
                        >
                          {isDisabled ? 'Disabled' : 'Active'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleSendReset(seller)}
                            title="Send password reset email"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                          >
                            <KeyRound className="w-3 h-3" />
                            Reset PW
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleStatus(seller)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded ${
                              isDisabled
                                ? 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200'
                                : 'text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200'
                            }`}
                          >
                            <UserX className="w-3 h-3" />
                            {isDisabled ? 'Enable' : 'Disable'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRemove(seller)}
                            title="Revoke seller access"
                            aria-label={`Remove ${seller.displayName}`}
                            className="p-1 text-slate-400 hover:text-red-700 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
