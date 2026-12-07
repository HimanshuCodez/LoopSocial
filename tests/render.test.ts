import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouter } from '../backend/router';

test('Render routes only known endpoints, preserving authorization and request bodies', async () => {
  let calls = 0;
  const router = createRouter({
    media: async (request) => {
      calls++;
      assert.equal(request.headers.get('authorization'), 'Bearer test-token');
      assert.deepEqual(await request.json(), { action: 'sign', id: 'media-id' });
      return Response.json({ url: 'signed-url' }, { status: 201 });
    },
  });
  const health = await router(new Request('https://api.example/health'));
  assert.equal(health.status, 200);
  assert.equal((await health.json()).service, 'LoopSocial');
  const response = await router(
    new Request('https://api.example/functions/v1/media', {
      method: 'POST',
      headers: { authorization: 'Bearer test-token' },
      body: JSON.stringify({ action: 'sign', id: 'media-id' }),
    }),
  );
  assert.equal(response.status, 201);
  assert.equal(calls, 1);
  assert.equal(
    (await router(new Request('https://api.example/functions/v1/not-real'))).status,
    404,
  );
  assert.equal(
    (await router(new Request('https://api.example/downloads/LoopSocial.apk'))).status,
    404,
  );
});

test('APK download rejects arbitrary upstream hosts and returns a branded filename', async () => {
  const request = new Request('https://api.example/downloads/LoopSocial.apk');
  assert.equal((await createRouter({}, 'http://127.0.0.1/private')(request)).status, 503);
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response('APK content');
  try {
    const response = await createRouter({}, 'https://expo.dev/artifacts/eas/test.apk')(request);
    assert.equal(
      response.headers.get('content-disposition'),
      'attachment; filename="LoopSocial.apk"',
    );
    assert.equal(response.headers.get('content-type'), 'application/vnd.android.package-archive');
    assert.equal(await response.text(), 'APK content');
  } finally {
    globalThis.fetch = original;
  }
});
