import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { verifyFirebaseClaims } from '../cloudflare/roomAuth.js';

const b64 = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
const makeUnsigned = (claims, alg = 'none') => `${b64({ alg })}.${b64(claims)}.`;

test('auth security: unsigned emulator tokens fail closed unless strictly local loopback + demo- project', async t => {
  const now = Math.floor(Date.now() / 1000);
  const validClaims = {
    sub: 'user-123',
    aud: 'demo-crickauction-e2e',
    iss: 'https://securetoken.google.com/demo-crickauction-e2e',
    iat: now - 5,
    exp: now + 300,
  };
  const unsigned = makeUnsigned(validClaims);

  // 1. Rejected when emulatorHost is absent.
  await assert.rejects(verifyFirebaseClaims(unsigned, 'demo-crickauction-e2e'), /Invalid token/);

  // 2. Rejected when emulatorHost is not loopback or has an out-of-range port.
  await assert.rejects(verifyFirebaseClaims(unsigned, 'demo-crickauction-e2e', 'evil.example:9099'), /Invalid emulator configuration/);
  await assert.rejects(verifyFirebaseClaims(unsigned, 'demo-crickauction-e2e', '192.168.1.5:9099'), /Invalid emulator configuration/);
  await assert.rejects(verifyFirebaseClaims(unsigned, 'demo-crickauction-e2e', '127.0.0.1:0'), /Invalid emulator configuration/);
  await assert.rejects(verifyFirebaseClaims(unsigned, 'demo-crickauction-e2e', '127.0.0.1:99999'), /Invalid emulator configuration/);

  // 3. Rejected when project ID does not start with demo-.
  const prodUnsigned = makeUnsigned({ ...validClaims, aud: 'ipl-auction-1cdbc', iss: 'https://securetoken.google.com/ipl-auction-1cdbc' });
  await assert.rejects(verifyFirebaseClaims(prodUnsigned, 'ipl-auction-1cdbc', '127.0.0.1:9099'), /Invalid emulator configuration/);

  // 4. Rejected for expired, mismatched aud/iss, empty sub, or bot_ sub.
  await assert.rejects(verifyFirebaseClaims(makeUnsigned({ ...validClaims, exp: now - 10 }), 'demo-crickauction-e2e', '127.0.0.1:9099'), /Invalid token/);
  await assert.rejects(verifyFirebaseClaims(makeUnsigned({ ...validClaims, aud: 'other' }), 'demo-crickauction-e2e', '127.0.0.1:9099'), /Invalid token/);
  await assert.rejects(verifyFirebaseClaims(makeUnsigned({ ...validClaims, iss: 'https://evil.example/demo' }), 'demo-crickauction-e2e', '127.0.0.1:9099'), /Invalid token/);
  await assert.rejects(verifyFirebaseClaims(makeUnsigned({ ...validClaims, sub: 'bot_CSK' }), 'demo-crickauction-e2e', '127.0.0.1:9099'), /Invalid token/);

  // 5. Rejected if alg is not 'none', signature is non-empty, or forged HS256.
  await assert.rejects(verifyFirebaseClaims(makeUnsigned(validClaims, 'HS256'), 'demo-crickauction-e2e', '127.0.0.1:9099'), /Invalid emulator token/);
  await assert.rejects(verifyFirebaseClaims(`${unsigned}forgedsig`, 'demo-crickauction-e2e', '127.0.0.1:9099'), /Invalid emulator token/);

  // 6. Accepted ONLY with loopback host + demo- project + valid claims.
  const ok = await verifyFirebaseClaims(unsigned, 'demo-crickauction-e2e', '127.0.0.1:9099');
  assert.equal(ok.sub, 'user-123');

  // 7. Production RS256 path still verifies signatures strictly.
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'prod-k1' }],
  }));
  const header = b64({ alg: 'RS256', kid: 'prod-k1' });
  const payload = b64({
    sub: 'real-user', aud: 'ipl-auction-1cdbc',
    iss: 'https://securetoken.google.com/ipl-auction-1cdbc',
    iat: now - 5, exp: now + 300,
  });
  const sig = sign('sha256', Buffer.from(`${header}.${payload}`), privateKey).toString('base64url');
  const verified = await verifyFirebaseClaims(`${header}.${payload}.${sig}`, 'ipl-auction-1cdbc');
  assert.equal(verified.sub, 'real-user');
});

