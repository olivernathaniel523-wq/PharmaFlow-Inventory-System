import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  auth,
  db,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { UserProfile } from '../types/pharmacy';

const REMEMBERED_ACCOUNTS_KEY = 'medshelf_remembered_accounts_v1';

export interface RememberedAccountHint {
  maskedEmail: string;
  displayName: string;
  lastSeenAt: string;
}

export function maskEmailAddress(email: string): string {
  const parts = email.trim().split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  if (local.length <= 2) {
    return `${local[0] ?? '*'}*@${domain}`;
  }
  return `${local.slice(0, 2)}${'*'.repeat(Math.min(6, local.length - 2))}${local.slice(-1)}@${domain}`;
}

export function saveRememberedAccountHint(email: string, displayName: string): void {
  try {
    const raw = localStorage.getItem(REMEMBERED_ACCOUNTS_KEY);
    const list: RememberedAccountHint[] = raw ? JSON.parse(raw) : [];
    const maskedEmail = maskEmailAddress(email);
    const filtered = list.filter(
      (item) => item.maskedEmail !== maskedEmail && item.displayName.toLowerCase() !== displayName.toLowerCase()
    );
    filtered.unshift({
      maskedEmail,
      displayName: displayName.trim().slice(0, 80),
      lastSeenAt: new Date().toISOString().slice(0, 10),
    });
    localStorage.setItem(REMEMBERED_ACCOUNTS_KEY, JSON.stringify(filtered.slice(0, 5)));
  } catch {
    // Ignore storage unavailability
  }
}

export function getRememberedAccountHints(): RememberedAccountHint[] {
  try {
    const raw = localStorage.getItem(REMEMBERED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function ensureUserProfile(
  user: User,
  preferredName?: string,
  licenseNumber?: string
): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const cleanEmail = (user.email || '').trim().slice(0, 160);
  const cleanName = (preferredName || user.displayName || cleanEmail.split('@')[0] || 'Pharmacist')
    .trim()
    .slice(0, 100);
  const isBootstrappedAdmin =
    cleanEmail.toLowerCase() === 'olivernathaniel523@gmail.com' && user.emailVerified;

  try {
    const existingSnap = await getDoc(userRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as UserProfile;
      return existingData;
    }

    const payload: Record<string, unknown> = {
      uid: user.uid,
      email: cleanEmail,
      displayName: cleanName,
      role: isBootstrappedAdmin ? 'admin' : 'pharmacist',
      workspaceId: 'main-pharmacy',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const trimmedLicense = licenseNumber?.trim().slice(0, 64);
    if (trimmedLicense) {
      payload.licenseNumber = trimmedLicense;
    }

    await setDoc(userRef, payload);

    saveRememberedAccountHint(cleanEmail, cleanName);

    return {
      uid: user.uid,
      email: cleanEmail,
      displayName: cleanName,
      role: isBootstrappedAdmin ? 'admin' : 'pharmacist',
      licenseNumber: trimmedLicense,
      workspaceId: 'main-pharmacy',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function registerAccountWithEmail(params: {
  fullName: string;
  email: string;
  password: string;
  licenseNumber?: string;
}): Promise<User> {
  const email = params.email.trim().toLowerCase();
  const fullName = params.fullName.trim().slice(0, 100);

  const credential = await createUserWithEmailAndPassword(auth, email, params.password);
  const user = credential.user;

  await updateProfile(user, { displayName: fullName });
  await ensureUserProfile(user, fullName, params.licenseNumber);
  await sendEmailVerification(user);
  saveRememberedAccountHint(email, fullName);

  return user;
}

export async function loginWithEmail(email: string, password: string): Promise<User> {
  const cleanEmail = email.trim().toLowerCase();
  const credential = await signInWithEmailAndPassword(auth, cleanEmail, password);
  const user = credential.user;
  saveRememberedAccountHint(cleanEmail, user.displayName || cleanEmail.split('@')[0] || 'Staff');
  return user;
}

export async function loginWithGoogle(): Promise<User> {
  const credential = await signInWithPopup(auth, googleAuthProvider);
  const user = credential.user;
  if (user.email) {
    saveRememberedAccountHint(user.email, user.displayName || 'Pharmacist');
  }
  await ensureUserProfile(user);
  return user;
}

export async function resendVerificationEmail(user: User): Promise<void> {
  await sendEmailVerification(user);
}

export async function reloadCurrentUser(user: User): Promise<User> {
  await user.reload();
  await user.getIdToken(true);
  return auth.currentUser || user;
}

export async function sendPasswordRecoveryEmail(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  await sendPasswordResetEmail(auth, cleanEmail);
}

export async function logoutAccount(): Promise<void> {
  await signOut(auth);
}

export function mapAuthErrorMessage(error: unknown): {
  message: string;
  isProviderDisabled?: boolean;
} {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  switch (code) {
    case 'auth/email-already-in-use':
      return {
        message: 'An account with this email already exists. Try signing in or resetting your password.',
      };
    case 'auth/invalid-email':
      return { message: 'Please enter a valid email address.' };
    case 'auth/weak-password':
      return { message: 'Password must be at least 8 characters with letters and numbers.' };
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return {
        message: 'Incorrect email or password. Use "Forgot Password" below if you need to recover access.',
      };
    case 'auth/user-not-found':
      return { message: 'No account found with that email address. Check spelling or create a new account.' };
    case 'auth/too-many-requests':
      return { message: 'Too many attempts. Please wait a minute before trying again.' };
    case 'auth/popup-closed-by-user':
      return { message: 'Google sign-in popup was closed before finishing. Please try again.' };
    case 'auth/operation-not-allowed':
      return {
        message:
          'Email/Password sign-in is not enabled yet in your Firebase project settings. Enable Email/Password in Firebase Console or sign in immediately with Google below.',
        isProviderDisabled: true,
      };
    default:
      return {
        message:
          error instanceof Error
            ? error.message.replace(/^Firebase:\s*/i, '')
            : 'Authentication could not be completed. Please try again.',
      };
  }
}
