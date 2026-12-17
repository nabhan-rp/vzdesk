import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request as ExpressRequest } from 'express';
import { detectInAppBrowser } from './browserCompat';
import {
  clearAuth0VerifyCaches,
  verifyAuth0Token,
  type Auth0Jwk,
} from './auth0JwtVerify';
import {
  authenticateWorkerRequest,
  buildWorkerUnauthorizedResponse,
} from './workerAuthMiddleware';
import { resolveExpressAuth } from './expressAuthMiddleware';
import {
  applyVaultPinAttemptResult,
  createVaultPinVerifier,
  DEFAULT_VAULT_PIN_CONFIG,
  PIN_VAULT_ITERATIONS,
  verifyVaultPin,
  type VaultPinConfig,
} from './vaultCrypto';

function toBase64Url(input: string | Uint8Array): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : Buffer.from(input);
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function generateTestRsaJwks(kid = 'vz-test-key-1') {
  const keyPair = await globalThis.crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify']
  );

  const exportedPub = (await globalThis.crypto.subtle.exportKey('jwk', keyPair.publicKey)) as Auth0Jwk;
  const jwk: Auth0Jwk = {
    kty: 'RSA',
    use: 'sig',
    alg: 'RS256',
    kid,
    n: exportedPub.n,
    e: exportedPub.e,
  };

  async function signJwt(
    payload: Record<string, unknown>,
    headerOverrides: Record<string, unknown> = {}
  ): Promise<string> {
    const header = { alg: 'RS256', typ: 'JWT', kid, ...headerOverrides };
    const encodedHeader = toBase64Url(JSON.stringify(header));
    const encodedPayload = toBase64Url(JSON.stringify(payload));
    const signingInput = `${encodedHeader}.${encodedPayload}`;
    const sigBuf = await globalThis.crypto.subtle.sign(
      { name: 'RSASSA-PKCS1-v1_5' },
      keyPair.privateKey,
      new TextEncoder().encode(signingInput)
    );
    return `${signingInput}.${toBase64Url(new Uint8Array(sigBuf))}`;
  }

  return { jwks: { keys: [jwk] }, signJwt };
}

// ============================================================================
// 1. Cross-User-Agent In-App Browser Detection
// ============================================================================

test('detectInAppBrowser identifies major social, messenger, commerce, and WebView UAs', () => {
  const cases: Array<[string, string]> = [
    ['WhatsApp', 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36 WhatsApp/2.24.20'],
    ['Instagram', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 320.0.0'],
    ['Threads', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Barcelona 325.0'],
    ['TikTok', 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 BytedanceWebview/d8a21c6 Musical_ly'],
    ['Discord', 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Discord/220.0'],
    ['LINE', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Line/14.2.0'],
    ['Telegram', 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Telegram-Android/10.9'],
    ['Shopee', 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 ShopeeID/3.22'],
    ['Gojek', 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Gojek/4.82'],
    ['Grab', 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Grab/5.300'],
    ['Facebook / Messenger', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 [FBAN/FBIOS;FBAV/450.0]'],
    ['Android WebView', 'Mozilla/5.0 (Linux; Android 14; SM-S918B; wv) AppleWebKit/537.36 Version/4.0 Chrome/124.0.0.0 Mobile Safari/537.36'],
    ['iOS WebView', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'],
  ];

  for (const [expectedApp, ua] of cases) {
    const info = detectInAppBrowser(ua);
    assert.equal(info.isInApp, true, `Expected isInApp=true for ${expectedApp}`);
    assert.equal(info.appName, expectedApp, `Expected appName=${expectedApp}, got ${info.appName}`);
  }
});

test('detectInAppBrowser returns isInApp=false for standard Chrome, Safari, Firefox, Edge browsers', () => {
  const standardUas = [
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0',
  ];

  for (const ua of standardUas) {
    const info = detectInAppBrowser(ua);
    assert.equal(info.isInApp, false, `Expected standard browser UA to not trigger in-app: ${ua}`);
  }
});

// ============================================================================
// 2. Centralized Auth0 RS256 JWT Verification (Worker & Express Middleware)
// ============================================================================

test('Auth0 JWT verification validates RS256 signatures and enforces iss/aud/exp/nbf', async () => {
  clearAuth0VerifyCaches();
  const { jwks, signJwt } = await generateTestRsaJwks();
  const nowSec = Math.floor(Date.now() / 1000);

  const validToken = await signJwt({
    iss: 'https://accounts.vz.gay/',
    sub: 'auth0|user-42',
    aud: 'https://desk.vz.gay/api',
    email: 'mahasiswa@vz.gay',
    email_verified: true,
    name: 'Mahasiswa VZ',
    exp: nowSec + 3600,
    nbf: nowSec - 10,
  });

  const okRes = await verifyAuth0Token(validToken, {
    domain: 'accounts.vz.gay',
    audience: 'https://desk.vz.gay/api',
    jwksOverride: jwks,
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.user?.sub, 'auth0|user-42');
  assert.equal(okRes.user?.email, 'mahasiswa@vz.gay');
  assert.equal(okRes.user?.authMethod, 'jwt-jwks');

  // Tampered payload must be strictly rejected
  const [h, , s] = validToken.split('.');
  const forgedPayload = toBase64Url(
    JSON.stringify({
      iss: 'https://accounts.vz.gay/',
      sub: 'auth0|admin-root',
      aud: 'https://desk.vz.gay/api',
      exp: nowSec + 3600,
    })
  );
  const forgedRes = await verifyAuth0Token(`${h}.${forgedPayload}.${s}`, {
    domain: 'accounts.vz.gay',
    audience: 'https://desk.vz.gay/api',
    jwksOverride: jwks,
  });
  assert.equal(forgedRes.ok, false);

  // alg=none must be rejected
  const noneToken = `${toBase64Url(JSON.stringify({ alg: 'none', typ: 'JWT' }))}.${forgedPayload}.`;
  const noneRes = await verifyAuth0Token(noneToken, {
    domain: 'accounts.vz.gay',
    jwksOverride: jwks,
  });
  assert.equal(noneRes.ok, false);

  // Expired token must be rejected
  const expiredToken = await signJwt({
    iss: 'https://accounts.vz.gay/',
    sub: 'auth0|user-42',
    aud: 'https://desk.vz.gay/api',
    exp: nowSec - 600,
  });
  const expiredRes = await verifyAuth0Token(expiredToken, {
    domain: 'accounts.vz.gay',
    audience: 'https://desk.vz.gay/api',
    jwksOverride: jwks,
  });
  assert.equal(expiredRes.ok, false);
  assert.equal(expiredRes.errorCode, 'expired_token');
});

async function generateTestEcP256Jwks(kid = 'vzaccounts-es256-1') {
  const keyPair = await globalThis.crypto.subtle.generateKey(
    {
      name: 'ECDSA',
      namedCurve: 'P-256',
    },
    true,
    ['sign', 'verify']
  );

  const exportedPub = (await globalThis.crypto.subtle.exportKey('jwk', keyPair.publicKey)) as Auth0Jwk;
  const jwk: Auth0Jwk = {
    kty: 'EC',
    crv: 'P-256',
    use: 'sig',
    alg: 'ES256',
    kid,
    x: exportedPub.x,
    y: exportedPub.y,
  };

  async function signEs256Jwt(payload: Record<string, unknown>): Promise<string> {
    const header = { alg: 'ES256', typ: 'JWT', kid };
    const encodedHeader = toBase64Url(JSON.stringify(header));
    const encodedPayload = toBase64Url(JSON.stringify(payload));
    const signingInput = `${encodedHeader}.${encodedPayload}`;
    const sigBuf = await globalThis.crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      keyPair.privateKey,
      new TextEncoder().encode(signingInput)
    );
    return `${signingInput}.${toBase64Url(new Uint8Array(sigBuf))}`;
  }

  return { jwks: { keys: [jwk] }, signEs256Jwt };
}

test('VZ Account ES256 (P-256) JWT verification via VZACCOUNTS Service Binding extracts dual-identity claims and enforces CSRF on cookie mutations', async () => {
  clearAuth0VerifyCaches();
  const { jwks, signEs256Jwt } = await generateTestEcP256Jwks();
  const nowSec = Math.floor(Date.now() / 1000);

  let jwksFetchedViaBinding = false;
  const mockBinding = {
    fetch: async (input: RequestInfo | URL) => {
      const targetUrl = typeof input === 'string' ? input : input.toString();
      if (targetUrl === 'https://vzaccounts.internal/.well-known/jwks.json') {
        jwksFetchedViaBinding = true;
        return new Response(JSON.stringify(jwks), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Not Found', { status: 404 });
    },
  };

  const es256Token = await signEs256Jwt({
    iss: 'https://accounts.vz.gay',
    sub: 'vz_usr_9988',
    legacy_auth0_sub: 'auth0|legacy-9988',
    aud: 'vzdesk',
    email: 'Nabhan@Example.COM',
    vz_mail: 'nabhan@imy.li',
    preferred_username: 'nabhan',
    name: 'Nabhan VZ',
    email_verified: true,
    exp: nowSec + 3600,
  });

  const verified = await verifyAuth0Token(es256Token, {
    domain: 'accounts.vz.gay',
    audience: 'vzdesk',
    accountsBinding: mockBinding,
  });

  assert.equal(verified.ok, true);
  assert.equal(jwksFetchedViaBinding, true);
  assert.equal(verified.user?.provider, 'vzaccounts');
  assert.equal(verified.user?.sub, 'vz_usr_9988');
  assert.equal(verified.user?.legacyAuth0Sub, 'auth0|legacy-9988');
  assert.equal(verified.user?.email, 'nabhan@example.com');
  assert.equal(verified.user?.vzMail, 'nabhan@imy.li');
  assert.equal(verified.user?.username, 'nabhan');

  // Cookie session on cross-subdomain request works on GET & trusted-origin POST, blocked on evil-origin POST
  const cookieResolver = async (token: string) =>
    token === 'valid-sess-cookie'
      ? {
          user: verified.user!,
          accessToken: es256Token,
        }
      : null;

  const evilPost = new Request('https://sheets.vz.gay/api/documents', {
    method: 'POST',
    headers: {
      Cookie: 'vzdesk_session=valid-sess-cookie',
      Origin: 'https://evil.example.com',
    },
  });
  const blockedCsrf = await authenticateWorkerRequest(
    evilPost,
    { OIDC_ISSUER: 'https://accounts.vz.gay' },
    { resolveSessionCookie: cookieResolver }
  );
  assert.equal(blockedCsrf.authenticated, false);

  const trustedPost = new Request('https://sheets.vz.gay/api/documents', {
    method: 'POST',
    headers: {
      Cookie: 'vzdesk_session=valid-sess-cookie',
      Origin: 'https://sheets.vz.gay',
    },
  });
  const allowedCsrf = await authenticateWorkerRequest(
    trustedPost,
    { OIDC_ISSUER: 'https://accounts.vz.gay' },
    { resolveSessionCookie: cookieResolver }
  );
  assert.equal(allowedCsrf.authenticated, true);
  assert.equal(allowedCsrf.user?.authMethod, 'session-cookie');
  assert.equal(allowedCsrf.user?.vzMail, 'nabhan@imy.li');
});

test('Worker auth middleware is strict in production (ignores spoofed X-Forwarded-Host) and falls back only on localhost', async () => {
  clearAuth0VerifyCaches();
  const { jwks, signJwt } = await generateTestRsaJwks();
  const nowSec = Math.floor(Date.now() / 1000);

  // 1. Production host without Bearer token (even with spoofed X-Forwarded-Host: localhost) -> 401 + WWW-Authenticate
  const prodUnauthReq = new Request('https://desk.vz.gay/api/documents', {
    headers: { 'X-Forwarded-Host': 'localhost:3000' },
  });
  const prodUnauth = await authenticateWorkerRequest(
    prodUnauthReq,
    { AUTH0_DOMAIN: 'accounts.vz.gay' },
    { jwksOverride: jwks }
  );
  assert.equal(prodUnauth.authenticated, false);
  const unauthResp = buildWorkerUnauthorizedResponse(prodUnauth);
  assert.equal(unauthResp.status, 401);
  assert.match(unauthResp.headers.get('WWW-Authenticate') || '', /^Bearer realm="desk\.vz\.gay"/);

  // 2. Production host with valid RS256 JWT -> authenticated
  const jwt = await signJwt({
    iss: 'https://accounts.vz.gay/',
    sub: 'auth0|prod-user',
    email: 'owner@vz.gay',
    exp: nowSec + 3600,
  });
  const prodValidReq = new Request('https://desk.vz.gay/api/documents', {
    headers: { Authorization: `Bearer ${jwt}` },
  });
  const prodValid = await authenticateWorkerRequest(
    prodValidReq,
    { AUTH0_DOMAIN: 'accounts.vz.gay' },
    { jwksOverride: jwks }
  );
  assert.equal(prodValid.authenticated, true);
  assert.equal(prodValid.user?.sub, 'auth0|prod-user');

  // 3. Localhost without Bearer token -> automatic dev fallback
  const localReq = new Request('http://localhost:3000/api/documents');
  const localAuth = await authenticateWorkerRequest(
    localReq,
    { AUTH0_DOMAIN: 'accounts.vz.gay' },
    { jwksOverride: jwks }
  );
  assert.equal(localAuth.authenticated, true);
  assert.equal(localAuth.user?.authMethod, 'local-dev-fallback');

  // 4. Localhost with an INVALID Bearer token -> strictly rejected (no fallback when token is explicitly bad)
  const localBadReq = new Request('http://localhost:3000/api/documents', {
    headers: { Authorization: 'Bearer invalid.jwt.token' },
  });
  const localBad = await authenticateWorkerRequest(
    localBadReq,
    { AUTH0_DOMAIN: 'accounts.vz.gay' },
    { jwksOverride: jwks }
  );
  assert.equal(localBad.authenticated, false);
});

test('Express auth middleware enforces strict production checks and localhost-only dev fallback', async () => {
  clearAuth0VerifyCaches();
  const { jwks, signJwt } = await generateTestRsaJwks();
  const nowSec = Math.floor(Date.now() / 1000);

  const mockReq = (
    host: string,
    remoteAddress: string,
    authorization?: string,
    extraHeaders: Record<string, string> = {}
  ): ExpressRequest =>
    ({
      headers: {
        host,
        ...(authorization ? { authorization } : {}),
        ...extraHeaders,
      },
      hostname: host.split(':')[0],
      socket: { remoteAddress },
    }) as unknown as ExpressRequest;

  // Production mode on localhost must STILL reject unauthenticated requests
  const prodLocal = await resolveExpressAuth(mockReq('localhost:3000', '127.0.0.1'), {
    isProduction: true,
    domain: 'accounts.vz.gay',
    jwksOverride: jwks,
  });
  assert.equal(prodLocal.authenticated, false);

  // Non-localhost host in dev mode must reject unauthenticated requests even with spoofed X-Forwarded-Host
  const remoteDev = await resolveExpressAuth(
    mockReq('desk.vz.gay', '203.0.113.10', undefined, { 'x-forwarded-host': 'localhost:3000' }),
    {
      isProduction: false,
      domain: 'accounts.vz.gay',
      jwksOverride: jwks,
    }
  );
  assert.equal(remoteDev.authenticated, false);

  // Genuine localhost in non-production -> dev fallback
  const genuineLocal = await resolveExpressAuth(mockReq('localhost:3000', '127.0.0.1'), {
    isProduction: false,
    domain: 'accounts.vz.gay',
    jwksOverride: jwks,
  });
  assert.equal(genuineLocal.authenticated, true);
  assert.equal(genuineLocal.user?.authMethod, 'local-dev-fallback');

  // Production mode with valid RS256 Bearer token -> authenticated
  const token = await signJwt({
    iss: 'https://accounts.vz.gay/',
    sub: 'auth0|express-user',
    email: 'express@vz.gay',
    exp: nowSec + 1800,
  });
  const prodAuthed = await resolveExpressAuth(
    mockReq('desk.vz.gay', '203.0.113.10', `Bearer ${token}`),
    {
      isProduction: true,
      domain: 'accounts.vz.gay',
      jwksOverride: jwks,
    }
  );
  assert.equal(prodAuthed.authenticated, true);
  assert.equal(prodAuthed.user?.sub, 'auth0|express-user');
});

test('Expired Bearer JWT falls back cleanly to valid HttpOnly session cookie (with CSRF check on mutations) in Worker and Express', async () => {
  clearAuth0VerifyCaches();
  const { jwks, signJwt } = await generateTestRsaJwks();
  const nowSec = Math.floor(Date.now() / 1000);

  const expiredJwt = await signJwt({
    iss: 'https://accounts.vz.gay/',
    sub: 'vz_usr_nabhan',
    email: 'nabhan@vz.gay',
    exp: nowSec - 86400 * 5, // expired 5 days ago while 14-day cookie session is still active
  });

  const sessionUser = {
    sub: 'vz_usr_nabhan',
    legacyAuth0Sub: 'auth0|legacy-nabhan',
    email: 'nabhan@vz.gay',
    vzMail: 'nabhan@imy.li',
    emailVerified: true,
    name: 'Nabhan Rafli Pratama',
    provider: 'vzaccounts' as const,
    authMethod: 'session-cookie' as const,
  };

  const sessionResolver = async (token: string) =>
    token === 'active-14d-session'
      ? { user: sessionUser, accessToken: expiredJwt }
      : null;

  // 1. Worker GET with expired Bearer + active HttpOnly session cookie -> authenticated via cookie, expired rawToken stripped
  const workerGet = await authenticateWorkerRequest(
    new Request('https://desk.vz.gay/api/documents?includeTrash=true&summary=1', {
      headers: {
        Authorization: `Bearer ${expiredJwt}`,
        Cookie: 'vzdesk_session=active-14d-session',
      },
    }),
    { OIDC_ISSUER: 'https://accounts.vz.gay' },
    { jwksOverride: jwks, resolveSessionCookie: sessionResolver }
  );
  assert.equal(workerGet.authenticated, true);
  assert.equal(workerGet.user?.sub, 'vz_usr_nabhan');
  assert.equal(workerGet.user?.authMethod, 'session-cookie');
  assert.equal(workerGet.rawToken, null);

  // 2. Worker POST with expired Bearer + active cookie from EVIL origin -> CSRF blocked (401)
  const workerEvilPost = await authenticateWorkerRequest(
    new Request('https://desk.vz.gay/api/documents', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${expiredJwt}`,
        Cookie: 'vzdesk_session=active-14d-session',
        Origin: 'https://evil.example.com',
      },
    }),
    { OIDC_ISSUER: 'https://accounts.vz.gay' },
    { jwksOverride: jwks, resolveSessionCookie: sessionResolver }
  );
  assert.equal(workerEvilPost.authenticated, false);

  // 3. Worker POST with expired Bearer + active cookie from TRUSTED origin -> allowed
  const workerTrustedPost = await authenticateWorkerRequest(
    new Request('https://docs.vz.gay/api/documents', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${expiredJwt}`,
        Cookie: 'vzdesk_session=active-14d-session',
        Origin: 'https://docs.vz.gay',
      },
    }),
    { OIDC_ISSUER: 'https://accounts.vz.gay' },
    { jwksOverride: jwks, resolveSessionCookie: sessionResolver }
  );
  assert.equal(workerTrustedPost.authenticated, true);
  assert.equal(workerTrustedPost.user?.authMethod, 'session-cookie');

  // 4. Worker GET with expired Bearer + INVALID/missing cookie -> rejected (401)
  const workerBadCookie = await authenticateWorkerRequest(
    new Request('https://desk.vz.gay/api/documents', {
      headers: {
        Authorization: `Bearer ${expiredJwt}`,
        Cookie: 'vzdesk_session=expired-or-bogus',
      },
    }),
    { OIDC_ISSUER: 'https://accounts.vz.gay' },
    { jwksOverride: jwks, resolveSessionCookie: sessionResolver }
  );
  assert.equal(workerBadCookie.authenticated, false);

  // 5. Express GET with expired Bearer + active cookie -> authenticated via cookie, expired rawToken stripped
  const expressGet = await resolveExpressAuth(
    {
      method: 'GET',
      headers: {
        host: 'desk.vz.gay',
        authorization: `Bearer ${expiredJwt}`,
        cookie: 'vzdesk_session=active-14d-session',
      },
      hostname: 'desk.vz.gay',
      socket: { remoteAddress: '203.0.113.10' },
    } as unknown as ExpressRequest,
    {
      isProduction: true,
      domain: 'accounts.vz.gay',
      jwksOverride: jwks,
      resolveSessionCookie: sessionResolver,
    }
  );
  assert.equal(expressGet.authenticated, true);
  assert.equal(expressGet.user?.sub, 'vz_usr_nabhan');
  assert.equal(expressGet.user?.authMethod, 'session-cookie');
  assert.equal(expressGet.rawToken, null);

  // 6. Express POST with expired Bearer + active cookie from EVIL origin -> CSRF blocked
  const expressEvilPost = await resolveExpressAuth(
    {
      method: 'POST',
      headers: {
        host: 'desk.vz.gay',
        authorization: `Bearer ${expiredJwt}`,
        cookie: 'vzdesk_session=active-14d-session',
        origin: 'https://evil.example.com',
      },
      hostname: 'desk.vz.gay',
      socket: { remoteAddress: '203.0.113.10' },
    } as unknown as ExpressRequest,
    {
      isProduction: true,
      domain: 'accounts.vz.gay',
      jwksOverride: jwks,
      resolveSessionCookie: sessionResolver,
    }
  );
  assert.equal(expressEvilPost.authenticated, false);
});

// ============================================================================
// 3. VZ Vault PIN PBKDF2-SHA256 Verifier & 5-Attempt Auto-Reset Policy
// ============================================================================

test('createVaultPinVerifier & verifyVaultPin use salted PBKDF2-SHA256 (150k) with zero plaintext PIN', async () => {
  const verifier = await createVaultPinVerifier('482916');
  assert.equal(verifier.algorithm, 'PBKDF2-SHA256');
  assert.equal(verifier.iterations, PIN_VAULT_ITERATIONS);
  assert.equal(verifier.iterations, 150_000);
  const serialized = JSON.stringify(verifier);
  assert.equal(serialized.includes('482916'), false, 'Plaintext PIN must never appear in verifier');

  assert.equal(await verifyVaultPin('482916', verifier), true);
  assert.equal(await verifyVaultPin('482917', verifier), false);
  assert.equal(await verifyVaultPin('0000', verifier), false);
  assert.equal(await verifyVaultPin('abcd', verifier), false);

  await assert.rejects(() => createVaultPinVerifier('12'), /4 hingga 6 angka/);
});

test('applyVaultPinAttemptResult counts failures and triggers auto-reset on 5th consecutive wrong PIN', async () => {
  const verifier = await createVaultPinVerifier('135790');
  let config: VaultPinConfig = {
    ...DEFAULT_VAULT_PIN_CONFIG,
    enabled: true,
    mode: 'full_lock',
    verifier,
    firstRunGuideDismissed: true,
  };

  // Attempts 1..4 fail without wiping
  for (let i = 1; i <= 4; i++) {
    const res = applyVaultPinAttemptResult(config, false, '2026-11-27T00:00:00Z');
    assert.equal(res.autoResetTriggered, false);
    assert.equal(res.nextConfig.failedAttempts, i);
    assert.equal(res.remainingAttempts, 5 - i);
    assert.equal(res.nextConfig.enabled, true);
    config = res.nextConfig;
  }

  // Successful attempt resets failedAttempts back to 0
  const recovered = applyVaultPinAttemptResult(config, true, '2026-11-27T00:01:00Z');
  assert.equal(recovered.autoResetTriggered, false);
  assert.equal(recovered.nextConfig.failedAttempts, 0);
  assert.equal(recovered.remainingAttempts, 5);
  config = recovered.nextConfig;

  // 5 consecutive failures trigger automatic security reset
  let finalOutcome = applyVaultPinAttemptResult(config, false);
  for (let i = 2; i <= 5; i++) {
    finalOutcome = applyVaultPinAttemptResult(finalOutcome.nextConfig, false, '2026-11-27T00:05:00Z');
  }
  assert.equal(finalOutcome.autoResetTriggered, true);
  assert.equal(finalOutcome.remainingAttempts, 0);
  assert.equal(finalOutcome.nextConfig.enabled, false);
  assert.equal(finalOutcome.nextConfig.verifier, null);
  assert.equal(finalOutcome.nextConfig.failedAttempts, 0);
  assert.equal(finalOutcome.nextConfig.lastAutoResetAt, '2026-11-27T00:05:00Z');
});
