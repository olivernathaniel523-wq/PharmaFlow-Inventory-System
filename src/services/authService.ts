import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  firebaseConfig,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { UserProfile } from '../types/pharmacy';

const REMEMBERED_ACCOUNTS_KEY = 'medshelf_remembered_accounts_v1';
const SECONDARY_APP_NAME = 'seller-provisioning';
export const DESIGNATED_SELLER_EMAIL = 'oliveriinathanieltolentino@gmail.com';

export function isDesignatedSellerEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === DESIGNATED_SELLER_EMAIL;
}

export interface RememberedAccountHint {
  maskedEmail: string;
  displayName: string;
  lastSeenAt: string;
}

function getSecondaryAuth() {
  const existing = getApps().find((a) => a.name === SECONDARY_APP_NAME);
  const secondaryApp = existing || initializeApp(firebaseConfig, SECONDARY_APP_NAME);
  return getAuth(secondaryApp);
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
      (item) =>
        item.maskedEmail !== maskedEmail &&
        item.displayName.toLowerCase() !== displayName.toLowerCase()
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

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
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
  const cleanName = (preferredName || user.displayName || cleanEmail.split('@')[0] || 'Admin')
    .trim()
    .slice(0, 100);
  const isBootstrappedAdmin =
    cleanEmail.toLowerCase() === 'olivernathaniel523@gmail.com' && user.emailVerified;

  try {
    const existingSnap = await getDoc(userRef);
    if (existingSnap.exists()) {
      return existingSnap.data() as UserProfile;
    }

    const payload: Record<string, unknown> = {
      uid: user.uid,
      email: cleanEmail,
      displayName: cleanName,
      role: isBootstrappedAdmin ? 'admin' : 'pharmacist',
      status: 'active',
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
      status: 'active',
      licenseNumber: trimmedLicense,
      workspaceId: 'main-pharmacy',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function registerAdminAccountWithEmail(params: {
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

export async function registerSellerByAdmin(params: {
  fullName: string;
  email: string;
  password: string;
  badgeId?: string;
  adminUid: string;
}): Promise<UserProfile> {
  const email = params.email.trim().toLowerCase();
  const fullName = params.fullName.trim().slice(0, 100);
  const badge = params.badgeId?.trim().slice(0, 64);
  const secondaryAuth = getSecondaryAuth();

  let sellerUid = '';
  let alreadyExistedInAuth = false;

  try {
    const credential = await createUserWithEmailAndPassword(secondaryAuth, email, params.password);
    const sellerUser = credential.user;
    sellerUid = sellerUser.uid;
    await updateProfile(sellerUser, { displayName: fullName });
    await sendEmailVerification(sellerUser);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : '';
    if (code !== 'auth/email-already-in-use') {
      await signOut(secondaryAuth).catch(() => {});
      throw err;
    }

    alreadyExistedInAuth = true;
    // Try signing into secondaryAuth if password matches to obtain UID
    try {
      const existingCred = await signInWithEmailAndPassword(secondaryAuth, email, params.password);
      sellerUid = existingCred.user.uid;
    } catch {
      // Ignore password mismatch; look up existing profile in Firestore below
    }
  } finally {
    await signOut(secondaryAuth).catch(() => {});
  }

  // Ensure primary app remains untouched
  void getApp();

  if (alreadyExistedInAuth && !sellerUid) {
    const usersSnap = await getDocs(
      query(collection(db, 'users'), where('workspaceId', '==', 'main-pharmacy'), limit(150))
    );
    usersSnap.forEach((docSnap) => {
      const data = docSnap.data() as UserProfile;
      if (data.email?.trim().toLowerCase() === email) {
        sellerUid = data.uid;
      }
    });
  }

  if (!sellerUid) {
    throw new Error(
      'This email already exists in Firebase Authentication. Ask the user to sign in once or reset their password so their profile can be linked as a Seller.'
    );
  }

  const path = `users/${sellerUid}`;
  const sellerRef = doc(db, 'users', sellerUid);

  try {
    const existingDoc = await getDoc(sellerRef);
    if (existingDoc.exists()) {
      const updatePayload: Record<string, unknown> = {
        displayName: fullName,
        role: 'seller',
        status: 'active',
        updatedAt: serverTimestamp(),
      };
      if (badge) {
        updatePayload.licenseNumber = badge;
      }
      await updateDoc(sellerRef, updatePayload);
    } else {
      const createPayload: Record<string, unknown> = {
        uid: sellerUid,
        email,
        displayName: fullName,
        role: 'seller',
        status: 'active',
        registeredByUid: params.adminUid,
        workspaceId: 'main-pharmacy',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (badge) {
        createPayload.licenseNumber = badge;
      }
      await setDoc(sellerRef, createPayload);
    }

    return {
      uid: sellerUid,
      email,
      displayName: fullName,
      role: 'seller',
      status: 'active',
      registeredByUid: params.adminUid,
      licenseNumber: badge,
      workspaceId: 'main-pharmacy',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeToRegisteredSellers(
  onData: (sellers: UserProfile[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'users';
  const q = query(
    collection(db, path),
    where('workspaceId', '==', 'main-pharmacy'),
    limit(150)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const sellers: UserProfile[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as UserProfile;
        if (data.role === 'seller' || isDesignatedSellerEmail(data.email)) {
          sellers.push(data);
        }
      });
      sellers.sort((a, b) => a.displayName.localeCompare(b.displayName));
      onData(sellers);
    },
    (error) => {
      if (onError && error instanceof Error) {
        onError(error);
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function updateSellerAccountStatus(
  sellerUid: string,
  status: 'active' | 'disabled'
): Promise<void> {
  const path = `users/${sellerUid}`;
  try {
    await updateDoc(doc(db, 'users', sellerUid), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeSellerProfile(sellerUid: string): Promise<void> {
  const path = `users/${sellerUid}`;
  try {
    await deleteDoc(doc(db, 'users', sellerUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loginAccountWithEmail(email: string, password: string): Promise<User> {
  const cleanEmail = email.trim().toLowerCase();
  const credential = await signInWithEmailAndPassword(auth, cleanEmail, password);
  const user = credential.user;

  let profile = await fetchUserProfile(user.uid);
  if (!profile) {
    if (isDesignatedSellerEmail(cleanEmail)) {
      profile = await ensureUserProfile(user);
    } else {
      await signOut(auth);
      throw new Error(
        'No active staff profile found for this email. Ask an Admin to register your account first.'
      );
    }
  }
  if (profile.status === 'disabled') {
    await signOut(auth);
    throw new Error(
      'This account is currently disabled. Contact your Admin to re-enable access.'
    );
  }

  saveRememberedAccountHint(cleanEmail, profile.displayName || cleanEmail.split('@')[0] || 'Staff');
  return user;
}

export async function loginWithGoogleForAdmin(): Promise<User> {
  const credential = await signInWithPopup(auth, googleAuthProvider);
  const user = credential.user;
  const existingProfile = await fetchUserProfile(user.uid);
  if (existingProfile && existingProfile.status === 'disabled') {
    await signOut(auth);
    throw new Error(
      'This account is currently disabled. Contact your Admin to re-enable access.'
    );
  }
  if (user.email) {
    saveRememberedAccountHint(user.email, user.displayName || 'Admin');
  }
  if (!existingProfile) {
    await ensureUserProfile(user);
  }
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

export async function verifyCurrentUserPassword(password: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No active authenticated session found. Please sign in again.');
  }
  const credential = EmailAuthProvider.credential(user.email, password);
  await reauthenticateWithCredential(user, credential);
}

export async function changeCurrentUserPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No active authenticated session found. Please sign in again.');
  }
  if (newPassword.length < 8 || !/[a-zA-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
    throw new Error('New password must be at least 8 characters and include letters and numbers.');
  }
  if (currentPassword === newPassword) {
    throw new Error('New password must be different from your current password.');
  }
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
  await user.getIdToken(true);
}

export interface AuthSessionDetails {
  uid: string;
  emailVerified: boolean;
  creationTime: string | null;
  lastSignInTime: string | null;
  providers: string[];
}

export function getCurrentAuthSessionInfo(): AuthSessionDetails | null {
  const user = auth.currentUser;
  if (!user) return null;
  return {
    uid: user.uid,
    emailVerified: user.emailVerified,
    creationTime: user.metadata.creationTime || null,
    lastSignInTime: user.metadata.lastSignInTime || null,
    providers: user.providerData.map((p) => p.providerId),
  };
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
        message: 'Incorrect email or password. Use "Forgot password?" below if you need to recover access.',
      };
    case 'auth/requires-recent-login':
      return {
        message: 'For your security, please verify your current password before updating credentials.',
      };
    case 'auth/user-not-found':
      return { message: 'No account found with that email address.' };
    case 'auth/too-many-requests':
      return { message: 'Too many attempts. Please wait a minute before trying again.' };
    case 'auth/popup-closed-by-user':
      return { message: 'Google sign-in popup was closed before finishing. Please try again.' };
    case 'auth/operation-not-allowed':
      return {
        message:
          'Email/Password sign-in is not enabled yet in Firebase Authentication. Enable Email/Password in Firebase Console to use email & password registration and login.',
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
