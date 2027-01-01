import test from 'node:test';
import assert from 'node:assert/strict';
import { revokeUpstreamOAuthToken, deleteCloudinaryAssetIfUnreferenced } from '../dist/services/compliance-cleanup.service.js';

test('revokeUpstreamOAuthToken revokes YouTube token via Google OAuth endpoint', async () => {
  const originalFetch = globalThis.fetch;
  let calledUrl = '';
  globalThis.fetch = async (url) => {
    calledUrl = String(url);
    return new Response(null, { status: 200 });
  };
  try {
    const ok = await revokeUpstreamOAuthToken('YOUTUBE', 'yt-test-token');
    assert.equal(ok, true);
    assert.match(calledUrl, /^https:\/\/oauth2\.googleapis\.com\/revoke\?token=yt-test-token$/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('revokeUpstreamOAuthToken revokes Facebook/Instagram token via Meta Graph endpoint', async () => {
  const originalFetch = globalThis.fetch;
  let calledUrl = '';
  let calledMethod = '';
  globalThis.fetch = async (url, init) => {
    calledUrl = String(url);
    calledMethod = init?.method || 'GET';
    return new Response(JSON.stringify({ success: true }), { status: 200 });
  };
  try {
    const ok = await revokeUpstreamOAuthToken('INSTAGRAM', 'ig-test-token');
    assert.equal(ok, true);
    assert.equal(calledMethod, 'DELETE');
    assert.match(calledUrl, /graph\.facebook\.com\/v\d+\.\d+\/me\/permissions\?access_token=ig-test-token/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('revokeUpstreamOAuthToken retries once on transient network error and succeeds', async () => {
  const originalFetch = globalThis.fetch;
  let attempts = 0;
  globalThis.fetch = async () => {
    attempts += 1;
    if (attempts === 1) throw new Error('Simulated network timeout');
    return new Response(null, { status: 200 });
  };
  try {
    const ok = await revokeUpstreamOAuthToken('YOUTUBE', 'retry-token');
    assert.equal(ok, true);
    assert.equal(attempts, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('revokeUpstreamOAuthToken returns false for empty token without calling fetch', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return new Response(null, { status: 200 });
  };
  try {
    const ok = await revokeUpstreamOAuthToken('YOUTUBE', '   ');
    assert.equal(ok, false);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('deleteCloudinaryAssetIfUnreferenced ignores non-Cloudinary URLs', async () => {
  const ok = await deleteCloudinaryAssetIfUnreferenced('https://example.com/image.png');
  assert.equal(ok, false);
});
