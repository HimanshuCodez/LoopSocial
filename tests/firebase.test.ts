import test from 'node:test';
import assert from 'node:assert/strict';
import { firebaseAccount, firebaseShadowEmail } from '../supabase/functions/_shared/firebase';

test('Firebase bridge accepts only Google-validated, verified identities from the configured project', async () => {
  const original = globalThis.fetch;
  const project = 'chat-app-8df8a';
  const token = (claims: object) =>
    `header.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`;
  const claims = {
    aud: project,
    iss: `https://securetoken.google.com/${project}`,
    sub: 'firebase-user',
  };
  let account = {
    localId: 'firebase-user',
    email: 'person@example.com',
    emailVerified: true,
    disabled: false,
  };
  let status = 200;
  globalThis.fetch = async (url, init) => {
    assert.match(
      String(url),
      /^https:\/\/identitytoolkit.googleapis.com\/v1\/accounts:lookup\?key=/,
    );
    assert.ok(JSON.parse(String(init?.body)).idToken);
    return Response.json({ users: [account] }, { status });
  };
  try {
    assert.deepEqual(await firebaseAccount(token(claims)), {
      uid: 'firebase-user',
      email: 'person@example.com',
    });
    await assert.rejects(
      firebaseAccount(token({ ...claims, auth_time: 1 }), true),
      /sign out and sign in/,
    );
    await firebaseAccount(token({ ...claims, auth_time: Math.floor(Date.now() / 1000) }), true);
    account = { ...account, emailVerified: false };
    await assert.rejects(firebaseAccount(token(claims)), /Unauthorized/);
    account = { ...account, emailVerified: true, disabled: true };
    await assert.rejects(firebaseAccount(token(claims)), /Unauthorized/);
    account = { ...account, disabled: false };
    await assert.rejects(
      firebaseAccount(token({ ...claims, aud: 'another-project' })),
      /Unauthorized/,
    );
    await assert.rejects(
      firebaseAccount(token({ ...claims, iss: 'https://attacker.invalid' })),
      /Unauthorized/,
    );
    await assert.rejects(
      firebaseAccount(token({ ...claims, sub: 'another-user' })),
      /Unauthorized/,
    );
    status = 400;
    await assert.rejects(firebaseAccount(token(claims)), /Unauthorized/);
    await assert.rejects(firebaseAccount(null), /Unauthorized/);
  } finally {
    globalThis.fetch = original;
  }
});

test('Firebase identities use stable, distinct internal addresses rather than linking by email', async () => {
  const first = await firebaseShadowEmail('user-one');
  assert.equal(first, await firebaseShadowEmail('user-one'));
  assert.notEqual(first, await firebaseShadowEmail('user-two'));
  assert.match(first, /^[a-f0-9]{64}@firebase\.loopsocial\.invalid$/);
});
