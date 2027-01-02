const decode = value => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
let cachedKeys;
let expires = 0;

const LOCAL_EMULATOR_RE = /^(?:127\.0\.0\.1|localhost):(\d{1,5})$/;
function isValidEmulatorHost(host) {
  const m = LOCAL_EMULATOR_RE.exec(String(host));
  const port = m ? Number(m[1]) : 0;
  return port >= 1 && port <= 65535;
}

export async function verifyFirebaseClaims(token, project, emulatorHost) {
  if (!token || token.length > 8192) throw new Error('Invalid token');
  const [header, payload, signature, extra] = token.split('.');
  const parse = value => JSON.parse(new TextDecoder().decode(decode(value)));
  const { kid, alg } = parse(header);
  const claims = parse(payload);
  const now = Date.now() / 1000;
  if (extra !== undefined || !project || claims.aud !== project ||
      claims.iss !== 'https://securetoken.google.com/' + project || !(claims.exp > now) ||
      !(claims.iat <= now + 30) || typeof claims.sub !== 'string' || !claims.sub ||
      claims.sub.length > 128 || claims.sub.startsWith('bot_')) throw new Error('Invalid token');

  // Strict fail-closed local-only Firebase Auth Emulator path (never active in production).
  if (emulatorHost) {
    if (!isValidEmulatorHost(emulatorHost) || !String(project).startsWith('demo-')) {
      throw new Error('Invalid emulator configuration');
    }
    if (alg !== 'none' || signature !== '') throw new Error('Invalid emulator token');
    return claims;
  }

  if (alg !== 'RS256' || !kid) throw new Error('Invalid token');
  if (!cachedKeys || now >= expires) {
    const res = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
    if (!res.ok) throw new Error('Identity service unavailable');
    cachedKeys = (await res.json()).keys;
    expires = now + Number(res.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1] || 300);
  }
  const jwk = cachedKeys.find(k => k.kid === kid);
  if (!jwk) throw new Error('Unknown signing key');
  const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('jwk', jwk, algorithm, false, ['verify']);
  if (!await crypto.subtle.verify(algorithm, key, decode(signature), new TextEncoder().encode(header + '.' + payload))) throw new Error('Invalid signature');
  return claims;
}

export async function verifyRoomToken(token, project, emulatorHost) {
  return (await verifyFirebaseClaims(token, project, emulatorHost)).sub;
}

