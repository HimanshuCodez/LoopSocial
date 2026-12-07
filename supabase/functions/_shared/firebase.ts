const project = 'chat-app-8df8a';
const apiKey = 'AIzaSyCe2LWZOPj8XM2gx-1NySzHULjBLYN6HCw';
export async function firebaseAccount(idToken: unknown, requireRecentLogin = false) {
  if (typeof idToken !== 'string' || idToken.length > 8000) throw new Error('Unauthorized');
  // Use Google's authenticated account lookup; never trust locally decoded claims alone.
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    },
  );
  if (!response.ok) throw new Error('Unauthorized');
  const result = await response.json();
  const account = result.users?.[0];
  const payload = idToken.split('.')[1];
  if (!payload) throw new Error('Unauthorized');
  const claims = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
  if (
    claims.aud !== project ||
    claims.iss !== `https://securetoken.google.com/${project}` ||
    !account?.localId ||
    claims.sub !== account.localId ||
    !account.emailVerified ||
    account.disabled
  ) {
    throw new Error('Unauthorized');
  }
  if (
    requireRecentLogin &&
    (typeof claims.auth_time !== 'number' || claims.auth_time < Date.now() / 1000 - 240)
  ) {
    throw new Error('Please sign out and sign in again before deleting your Firebase account.');
  }
  return { uid: account.localId as string, email: account.email as string };
}
export async function firebaseShadowEmail(uid: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${project}:${uid}`));
  return `${Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')}@firebase.loopsocial.invalid`;
}
export async function deleteFirebaseAccount(idToken: string) {
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    },
  );
  if (!response.ok)
    throw new Error('Could not delete Firebase account. Please sign in again and retry.');
}
