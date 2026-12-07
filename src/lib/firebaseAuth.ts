import { firebaseConfig } from '../config/firebase';
import { sessionStorage, supabase } from './supabase';
import { invokeBackend } from './backend';

type FirebaseLogin = { idToken: string; refreshToken: string; localId: string };
const credentialKey = 'loopsocial.firebase.refresh';
const verificationKey = 'loopsocial.firebase.verification';
const messages: Record<string, string> = {
  EMAIL_EXISTS: 'This email already has an account. Sign in or reset your password.',
  INVALID_LOGIN_CREDENTIALS: 'Check your email and password and try again.',
  INVALID_PASSWORD: 'Check your email and password and try again.',
  EMAIL_NOT_FOUND: 'Check your email and password and try again.',
  OPERATION_NOT_ALLOWED: 'Enable Email/Password in Firebase Authentication for this project.',
  CONFIGURATION_NOT_FOUND: 'Enable Firebase Authentication and its Email/Password provider.',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'Too many attempts. Please wait before trying again.',
  USER_DISABLED: 'This account has been disabled.',
};
async function firebaseRequest<T>(method: string, input: Record<string, unknown>): Promise<T> {
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:${method}?key=${firebaseConfig.apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
  const result = await response.json();
  if (!response.ok) {
    const code = String(result.error?.message || '').split(' : ')[0]!;
    throw new Error(messages[code] || 'Firebase could not finish this request. Please try again.');
  }
  return result as T;
}
async function credentials(email: string, password: string) {
  return firebaseRequest<FirebaseLogin>('signInWithPassword', {
    email: email.trim(),
    password,
    returnSecureToken: true,
  });
}
export async function firebaseSignUp(email: string, password: string) {
  const login = await firebaseRequest<FirebaseLogin>('signUp', {
    email: email.trim(),
    password,
    returnSecureToken: true,
  });
  await sessionStorage.setItem(
    verificationKey,
    JSON.stringify({ email: email.trim(), refreshToken: login.refreshToken }),
  );
  await firebaseRequest('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken: login.idToken });
}
export async function firebaseResend(email: string, password: string) {
  const login = await credentials(email, password);
  await sessionStorage.setItem(
    verificationKey,
    JSON.stringify({ email: email.trim(), refreshToken: login.refreshToken }),
  );
  await firebaseRequest('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken: login.idToken });
}
export async function checkPendingVerification() {
  const saved = await sessionStorage.getItem(verificationKey);
  if (!saved) return null;
  const pending = JSON.parse(saved) as { email: string; refreshToken: string };
  const response = await fetch(
    `https://securetoken.googleapis.com/v1/token?key=${firebaseConfig.apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: pending.refreshToken,
      }).toString(),
    },
  );
  const token = await response.json();
  if (!response.ok) throw new Error('Please sign in again to check your verification.');
  await sessionStorage.setItem(
    verificationKey,
    JSON.stringify({ ...pending, refreshToken: token.refresh_token }),
  );
  const result = await firebaseRequest<{ users: { emailVerified?: boolean }[] }>('lookup', {
    idToken: token.id_token,
  });
  const verified = result.users[0]?.emailVerified === true;
  return { email: pending.email, verified };
}
export async function firebaseReset(email: string) {
  // Keep reset responses neutral to avoid exposing which addresses have accounts.
  await firebaseRequest('sendOobCode', { requestType: 'PASSWORD_RESET', email: email.trim() });
}
export async function firebaseSignIn(email: string, password: string): Promise<boolean> {
  const login = await credentials(email, password);
  const account = await firebaseRequest<{ users: { emailVerified?: boolean }[] }>('lookup', {
    idToken: login.idToken,
  });
  if (!account.users[0]?.emailVerified) {
    await sessionStorage.setItem(
      verificationKey,
      JSON.stringify({ email: email.trim(), refreshToken: login.refreshToken }),
    );
    return false;
  }
  const data = await invokeBackend<{ session: { access_token: string; refresh_token: string } }>(
    'firebase-session',
    { idToken: login.idToken },
  );
  if (!data?.session)
    throw new Error(
      'Could not connect your verified account to LoopSocial. Check that the backend is running.',
    );
  // Save the Firebase credential before publishing the app session; remove it on failure.
  await sessionStorage.setItem(credentialKey, login.refreshToken);
  const result = await supabase.auth.setSession(data.session);
  if (result.error) {
    await clearFirebaseCredential();
    throw result.error;
  }
  await sessionStorage.removeItem(verificationKey);
  return true;
}
export const clearFirebaseCredential = () => sessionStorage.removeItem(credentialKey);
export async function firebaseDeletionToken(): Promise<string | undefined> {
  const { data } = await supabase.auth.getUser();
  if (!data.user?.app_metadata.firebase_uid || data.user.app_metadata.firebase_deleted) return;
  const refresh = await sessionStorage.getItem(credentialKey);
  if (!refresh) throw new Error('Sign in again before deleting your Firebase account.');
  const response = await fetch(
    `https://securetoken.googleapis.com/v1/token?key=${firebaseConfig.apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh }).toString(),
    },
  );
  const result = await response.json();
  if (!response.ok || !result.id_token)
    throw new Error('Sign in again before deleting your Firebase account.');
  await sessionStorage.setItem(credentialKey, result.refresh_token);
  return result.id_token as string;
}
