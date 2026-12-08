import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { Buffer } from 'node:buffer';
import worker from '../cloudflare/worker.js';

test('saved directory records reject legacy writes and require a verified admin for deletion', async t => {
  const project = 'directory-test';
  const email = 'admin@example.com';
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const token = (address, verified) => {
    const header = encode({ alg: 'RS256', kid: 'directory-test' });
    const claims = encode({
      aud: project, iss: 'https://securetoken.google.com/' + project,
      sub: 'user', iat: now, exp: now + 60, email: address, email_verified: verified,
    });
    const signed = header + '.' + claims;
    return signed + '.' + sign('sha256', Buffer.from(signed), privateKey).toString('base64url');
  };
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'directory-test' }],
  }));
  let writes = 0;
  const env = {
    FIREBASE_PROJECT_ID: project,
    ADMIN_EMAIL: email,
    DB: {
      prepare: sql => ({ bind: (...args) => ({ sql, args }) }),
      batch: async () => { writes++; },
    },
  };
  const request = (path, method, jwt, configuration = env) => worker.fetch(new Request('https://worker.test' + path, {
    method,
    headers: {
      Origin: 'https://crickauction.in',
      'X-CrickAuction-Client': 'crickauction-web',
      ...(jwt ? { Authorization: 'Bearer ' + jwt } : {}),
    },
  }), configuration);

  for (const [path, method] of [
    ['/api/auctions', 'POST'],
    ['/api/auctions/ABC123', 'PATCH'],
    ['/api/teams', 'POST'],
    ['/api/teams/batch', 'POST'],
  ]) assert.equal((await request(path, method)).status, 404);
  const path = '/api/auctions/ABC123';
  assert.equal((await request(path, 'DELETE')).status, 401);
  assert.equal((await request(path, 'DELETE', token(email, false))).status, 403);
  assert.equal((await request(path, 'DELETE', token('guest@example.com', true))).status, 403);
  assert.equal((await request(path, 'DELETE', token(email, true), { ...env, ADMIN_EMAIL: undefined })).status, 403);
  assert.equal((await request('/api/admin/auctions', 'GET')).status, 401);
  assert.equal((await request('/api/admin/reconcile-stats', 'POST')).status, 401);
  assert.equal(writes, 0);
  assert.equal((await request(path, 'DELETE', token(email, true))).status, 200);
  assert.equal(writes, 1);
});
