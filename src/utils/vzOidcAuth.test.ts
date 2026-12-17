import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertStrictlyReadOnlySelectSql,
  buildDeskSessionCookie,
  buildDualIdentityCandidates,
  buildUserSummaryResponse,
  buildVzAuthorizeUrl,
  computePkceChallengeS256,
  constantTimeEqual,
  generatePkceCodeVerifier,
  isJwtTokenExpired,
  matchesDualIdentityEmail,
  matchesDualIdentityOwner,
  parseSessionCookie,
  resolveVzOidcRedirectUri,
  sanitizeSessionAccessToken,
  sanitizeVzDeskReturnTo,
  VZ_DESK_CANONICAL_CALLBACK_URL,
  VZ_DESK_OIDC_CLIENT_ID,
} from './vzOidcAuth';

test('PKCE S256 verifier & challenge generation matches RFC 7636 S256 formula', async () => {
  const verifier = generatePkceCodeVerifier();
  assert.ok(verifier.length >= 43);
  assert.equal(/^[A-Za-z0-9_-]+$/.test(verifier), true);

  // Known RFC 7636 Appendix B test vector
  const rfcVerifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const expectedChallenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
  const actualChallenge = await computePkceChallengeS256(rfcVerifier);
  assert.equal(actualChallenge, expectedChallenge);
});

test('buildVzAuthorizeUrl builds valid OIDC PKCE S256 URL for accounts.vz.gay', async () => {
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const urlStr = await buildVzAuthorizeUrl({
    clientId: VZ_DESK_OIDC_CLIENT_ID,
    redirectUri: VZ_DESK_CANONICAL_CALLBACK_URL,
    state: 'state_123',
    nonce: 'nonce_456',
    codeVerifier: verifier,
    screenHint: 'signup',
  });
  const url = new URL(urlStr);
  assert.equal(url.origin, 'https://accounts.vz.gay');
  assert.equal(url.pathname, '/oauth/authorize');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('client_id'), 'vzdesk');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://desk.vz.gay/auth/callback');
  assert.equal(url.searchParams.get('scope'), 'openid profile email');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('code_challenge'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  assert.equal(url.searchParams.get('state'), 'state_123');
  assert.equal(url.searchParams.get('nonce'), 'nonce_456');
  assert.equal(url.searchParams.get('screen_hint'), 'signup');
});

test('resolveVzOidcRedirectUri and sanitizeVzDeskReturnTo support all VZ Desk subdomains and block open redirects', () => {
  assert.equal(resolveVzOidcRedirectUri('https://desk.vz.gay/'), VZ_DESK_CANONICAL_CALLBACK_URL);
  assert.equal(resolveVzOidcRedirectUri('https://docs.vz.gay/d/123'), VZ_DESK_CANONICAL_CALLBACK_URL);
  assert.equal(resolveVzOidcRedirectUri('https://sheets.vz.gay/'), VZ_DESK_CANONICAL_CALLBACK_URL);
  assert.equal(resolveVzOidcRedirectUri('https://pub.vz.gay/article'), VZ_DESK_CANONICAL_CALLBACK_URL);
  assert.equal(resolveVzOidcRedirectUri('http://localhost:3000/'), 'http://localhost:3000/auth/callback');

  // Allowed subdomain returnTo preserved
  assert.equal(
    sanitizeVzDeskReturnTo('https://sheets.vz.gay/doc/abc?tab=2', 'https://desk.vz.gay'),
    'https://sheets.vz.gay/doc/abc?tab=2'
  );
  assert.equal(
    sanitizeVzDeskReturnTo('https://presentations.vz.gay/', 'https://desk.vz.gay'),
    'https://presentations.vz.gay/'
  );
  // External / attacker origins blocked and reset to fallback origin
  assert.equal(
    sanitizeVzDeskReturnTo('https://evil.example.com/phish', 'https://desk.vz.gay'),
    'https://desk.vz.gay/'
  );
  assert.equal(
    sanitizeVzDeskReturnTo('//evil.example.com/phish', 'https://desk.vz.gay'),
    'https://desk.vz.gay/'
  );
  assert.equal(
    sanitizeVzDeskReturnTo('javascript:alert(1)', 'https://desk.vz.gay'),
    'https://desk.vz.gay/'
  );
});

test('constantTimeEqual verifies secrets securely without accepting empty or mismatched values', () => {
  assert.equal(constantTimeEqual('super-secret-123', 'super-secret-123'), true);
  assert.equal(constantTimeEqual('super-secret-123', 'super-secret-124'), false);
  assert.equal(constantTimeEqual('short', 'much-longer-secret'), false);
  assert.equal(constantTimeEqual('', ''), false);
  assert.equal(constantTimeEqual(null, 'secret'), false);
});

test('Dual-Identity Ownership matches vzSub, legacyAuth0Sub, primaryEmail, and vzMail seamlessly', () => {
  const migratedUser = {
    sub: 'vz_usr_999',
    legacyAuth0Sub: 'auth0|legacy_123',
    email: 'Nabhan@Gmail.com',
    vzMail: 'nabhan@imy.li',
  };

  const candidates = buildDualIdentityCandidates(migratedUser);
  assert.deepEqual(candidates.subs, ['vz_usr_999', 'auth0|legacy_123']);
  assert.deepEqual(candidates.emails, ['nabhan@gmail.com', 'nabhan@imy.li']);

  // Owned via legacy Auth0 sub -> MATCH
  assert.equal(
    matchesDualIdentityOwner({ ownerSub: 'auth0|legacy_123', ownerEmail: 'old@example.com' }, migratedUser),
    true
  );
  // Owned via new VZ sub -> MATCH
  assert.equal(
    matchesDualIdentityOwner({ ownerSub: 'vz_usr_999', ownerEmail: 'other@example.com' }, migratedUser),
    true
  );
  // Owned via primaryEmail (case-insensitive) -> MATCH
  assert.equal(
    matchesDualIdentityOwner({ ownerSub: 'auth0|other', ownerEmail: 'nabhan@gmail.com' }, migratedUser),
    true
  );
  // Owned via vzMail (@imy.li) -> MATCH
  assert.equal(
    matchesDualIdentityOwner({ ownerSub: 'auth0|other', ownerEmail: 'NABHAN@IMY.LI' }, migratedUser),
    true
  );
  // Completely unrelated user -> NO MATCH
  assert.equal(
    matchesDualIdentityOwner({ ownerSub: 'auth0|stranger', ownerEmail: 'stranger@vz.gay' }, migratedUser),
    false
  );

  // ACL email matching
  assert.equal(matchesDualIdentityEmail('nabhan@imy.li', migratedUser), true);
  assert.equal(matchesDualIdentityEmail('nabhan@gmail.com', migratedUser), true);
  assert.equal(matchesDualIdentityEmail('stranger@vz.gay', migratedUser), false);
});

test('assertStrictlyReadOnlySelectSql allows parameterized SELECT WHERE and blocks mutations', () => {
  assert.equal(
    assertStrictlyReadOnlySelectSql(
      'SELECT COUNT(*) AS total FROM documents WHERE owner_sub IN (?, ?) OR LOWER(owner_email) IN (?, ?)'
    ).safe,
    true
  );
  assert.equal(assertStrictlyReadOnlySelectSql('DELETE FROM documents WHERE id = ?').safe, false);
  assert.equal(assertStrictlyReadOnlySelectSql('UPDATE documents SET title = ? WHERE id = ?').safe, false);
  assert.equal(assertStrictlyReadOnlySelectSql('SELECT COUNT(*) FROM documents').safe, false);
  assert.equal(
    assertStrictlyReadOnlySelectSql('SELECT * FROM documents WHERE id = ?; DROP TABLE documents').safe,
    false
  );
});

test('buildUserSummaryResponse emits standardized JSON compatible with both prompt contract and vzdashboard', () => {
  const payload = buildUserSummaryResponse({
    documentCount: 14,
    sharedCount: 5,
    publishedCount: 3,
    lastActivityAt: '2026-12-08T12:00:00.000Z',
  });
  assert.equal(payload.ok, true);
  assert.equal(payload.serviceId, 'vzdesk');
  assert.equal(payload.status, 'active');
  assert.equal(payload.hasActivity, true);
  assert.equal(payload.headline, '14 dokumen & 3 publikasi aktif');
  assert.equal(payload.itemCount, 14);
  assert.equal(payload.lastActivityAt, '2026-12-08T12:00:00.000Z');
  assert.equal(payload.highlights.length, 3);
  assert.equal(payload.highlights[0].label, 'Dokumen saya');
  assert.equal(payload.highlights[0].value, '14');
  assert.equal(payload.highlights[1].label, 'Dibagikan ke saya');
  assert.equal(payload.highlights[1].value, '5');
  assert.equal(payload.highlights[2].label, 'Dipublikasikan');
  assert.equal(payload.highlights[2].value, '3');
});

test('Cross-subdomain session cookie builder scopes .vz.gay cleanly and parses cookie value', () => {
  const cookie = buildDeskSessionCookie({
    token: 'tok_abc123',
    hostname: 'desk.vz.gay',
  });
  assert.ok(cookie.includes('vzdesk_session=tok_abc123'));
  assert.ok(cookie.includes('HttpOnly'));
  assert.ok(cookie.includes('Secure'));
  assert.ok(cookie.includes('SameSite=None'));
  assert.ok(cookie.includes('Partitioned'));
  assert.ok(cookie.includes('Domain=.vz.gay'));

  assert.equal(parseSessionCookie('foo=bar; vzdesk_session=tok_abc123; baz=1'), 'tok_abc123');
  assert.equal(parseSessionCookie('foo=bar'), null);
});

test('isJwtTokenExpired and sanitizeSessionAccessToken strip expired JWTs while preserving fresh or opaque tokens', () => {
  const b64u = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
  const nowMs = 1_797_500_000_000; // fixed timestamp
  const nowSec = Math.floor(nowMs / 1000);

  const freshJwt = `${b64u({ alg: 'ES256', typ: 'JWT' })}.${b64u({ sub: 'vz_1', exp: nowSec + 3600 })}.sig`;
  const expiringSoonJwt = `${b64u({ alg: 'ES256', typ: 'JWT' })}.${b64u({ sub: 'vz_1', exp: nowSec + 10 })}.sig`;
  const expiredJwt = `${b64u({ alg: 'ES256', typ: 'JWT' })}.${b64u({ sub: 'vz_1', exp: nowSec - 86400 })}.sig`;
  const malformedJwt = 'not-base64.!!!invalid!!!.sig';
  const opaqueToken = 'vz_opaque_session_token_abc123';

  assert.equal(isJwtTokenExpired(freshJwt, 30, nowMs), false);
  assert.equal(sanitizeSessionAccessToken(freshJwt, 30, nowMs), freshJwt);

  assert.equal(isJwtTokenExpired(expiringSoonJwt, 30, nowMs), true);
  assert.equal(sanitizeSessionAccessToken(expiringSoonJwt, 30, nowMs), null);

  assert.equal(isJwtTokenExpired(expiredJwt, 30, nowMs), true);
  assert.equal(sanitizeSessionAccessToken(expiredJwt, 30, nowMs), null);

  assert.equal(isJwtTokenExpired(malformedJwt, 30, nowMs), true);
  assert.equal(sanitizeSessionAccessToken(malformedJwt, 30, nowMs), null);

  assert.equal(isJwtTokenExpired(opaqueToken, 30, nowMs), false);
  assert.equal(sanitizeSessionAccessToken(opaqueToken, 30, nowMs), opaqueToken);

  assert.equal(isJwtTokenExpired('', 30, nowMs), true);
  assert.equal(sanitizeSessionAccessToken(null, 30, nowMs), null);
});

