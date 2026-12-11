/**
 * Centralized VZ Account (ES256) & Legacy RS256 JWKS JWT / Opaque Access Token Verifier.
 * Works identically in Cloudflare Workers (including VZACCOUNTS Service Binding) and Node.js (Express)
 * using standard Web Crypto API.
 */
import { normalizeSsoEmail } from './hybridRouter';

export interface VerifiedDeskUser {
  sub: string;
  legacyAuth0Sub?: string;
  email?: string;
  vzMail?: string;
  emailVerified?: boolean;
  name?: string;
  username?: string;
  picture?: string;
  provider: 'vzaccounts' | 'auth0';
  authMethod: 'jwt-jwks' | 'userinfo' | 'session-cookie' | 'local-dev-fallback';
}

export interface AccountsServiceBindingLike {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface Auth0VerifyConfig {
  domain: string;
  audience?: string;
  clockSkewSec?: number;
  fetchFn?: typeof fetch;
  accountsBinding?: AccountsServiceBindingLike;
  jwksOverride?: { keys: Auth0Jwk[] };
}

export interface Auth0Jwk {
  kty: string;
  kid?: string;
  use?: string;
  alg?: string;
  // RSA fields
  n?: string;
  e?: string;
  // EC (ES256 P-256) fields
  crv?: string;
  x?: string;
  y?: string;
}

export type VzAccountJwk = Auth0Jwk;

export interface Auth0VerifyResult {
  ok: boolean;
  user: VerifiedDeskUser | null;
  errorCode?: 'missing_token' | 'malformed_token' | 'invalid_token' | 'expired_token' | 'jwks_unavailable';
  errorDescription?: string;
}

interface CachedJwks {
  keys: Auth0Jwk[];
  expiresAt: number;
}

interface CachedUserInfo {
  user: VerifiedDeskUser;
  expiresAt: number;
}

const JWKS_CACHE = new Map<string, CachedJwks>();
const USERINFO_CACHE = new Map<string, CachedUserInfo>();
const JWKS_TTL_MS = 10 * 60 * 1000;
const USERINFO_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;

export function clearAuth0VerifyCaches(): void {
  JWKS_CACHE.clear();
  USERINFO_CACHE.clear();
}

export function isLocalDevHostname(hostname: string | undefined | null): boolean {
  if (!hostname) return false;
  const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').split(':')[0];
  return clean === 'localhost' || clean === '127.0.0.1' || clean === '::1';
}

export function createLocalDevFallbackUser(): VerifiedDeskUser {
  return {
    sub: 'vz_local_dev_preview',
    legacyAuth0Sub: 'auth0|local-dev-preview',
    email: 'dev@localhost.vz.gay',
    vzMail: 'dev@imy.li',
    emailVerified: true,
    name: 'Local Dev Preview',
    username: 'localdev',
    provider: 'vzaccounts',
    authMethod: 'local-dev-fallback',
  };
}

export function buildWwwAuthenticateHeader(
  realm = 'desk.vz.gay',
  error: 'invalid_token' | 'invalid_request' = 'invalid_token',
  description = 'Valid VZ Account token is required'
): string {
  const safeRealm = realm.replace(/[^a-zA-Z0-9._-]/g, '');
  const safeDesc = description.replace(/["\\\r\n]/g, ' ').trim().slice(0, 140);
  return `Bearer realm="${safeRealm || 'desk.vz.gay'}", error="${error}", error_description="${safeDesc}"`;
}

export function extractBearerToken(authHeader: string | null | undefined): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

function base64UrlToUint8Array(b64url: string): Uint8Array {
  const normalized = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(padded, 'base64'));
  }
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function extractClaimString(payload: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const val = payload[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return undefined;
}

function buildAbortTimeout(ms: number): AbortSignal | undefined {
  return typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
    ? AbortSignal.timeout(ms)
    : undefined;
}

async function fetchFromAccounts(
  domain: string,
  path: string,
  init: RequestInit,
  fetchFn: typeof fetch,
  accountsBinding?: AccountsServiceBindingLike
): Promise<Response> {
  if (accountsBinding) {
    return accountsBinding.fetch(`https://vzaccounts.internal${path}`, init);
  }
  return fetchFn(`https://${domain}${path}`, init);
}

async function fetchJwksForDomain(
  domain: string,
  fetchFn: typeof fetch,
  forceRefresh = false,
  accountsBinding?: AccountsServiceBindingLike
): Promise<Auth0Jwk[] | null> {
  const key = `${accountsBinding ? 'binding:' : ''}${domain.toLowerCase()}`;
  const cached = JWKS_CACHE.get(key);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.keys;
  }
  try {
    const res = await fetchFromAccounts(
      domain,
      '/.well-known/jwks.json',
      {
        headers: { Accept: 'application/json' },
        signal: buildAbortTimeout(4000),
      },
      fetchFn,
      accountsBinding
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { keys?: Auth0Jwk[] };
    if (!Array.isArray(data.keys) || data.keys.length === 0) return null;
    JWKS_CACHE.set(key, { keys: data.keys, expiresAt: Date.now() + JWKS_TTL_MS });
    return data.keys;
  } catch {
    return null;
  }
}

export async function fetchVzAccountUserInfo(
  domain: string,
  token: string,
  fetchFn: typeof fetch = globalThis.fetch,
  accountsBinding?: AccountsServiceBindingLike
): Promise<VerifiedDeskUser | null> {
  const cacheKey = await sha256Hex(`${accountsBinding ? 'binding:' : ''}${domain}:${token}`);
  const cached = USERINFO_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.user;
  }
  try {
    const init: RequestInit = {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: buildAbortTimeout(4000),
    };
    let res = await fetchFromAccounts(domain, '/oauth/userinfo', init, fetchFn, accountsBinding);
    if (res.status === 404 && !accountsBinding) {
      res = await fetchFromAccounts(domain, '/userinfo', init, fetchFn, undefined);
    }
    if (!res.ok) return null;
    const info = (await res.json()) as Record<string, unknown>;
    const sub = extractClaimString(info, ['sub']);
    if (!sub) return null;

    const rawEmail = extractClaimString(info, ['email', 'https://vz.gay/email']);
    const rawVzMail = extractClaimString(info, ['vz_mail', 'vzMail', 'https://vz.gay/vz_mail']);
    const legacySub = extractClaimString(info, [
      'legacy_auth0_sub',
      'legacy_sub',
      'https://vz.gay/legacy_auth0_sub',
    ]);
    const name = extractClaimString(info, ['name', 'preferred_username', 'https://vz.gay/name']);
    const username = extractClaimString(info, ['preferred_username', 'username']);
    const picture = extractClaimString(info, ['picture']);

    const user: VerifiedDeskUser = {
      sub,
      legacyAuth0Sub: legacySub,
      email: rawEmail ? normalizeSsoEmail(rawEmail) : undefined,
      vzMail: rawVzMail ? normalizeSsoEmail(rawVzMail) : undefined,
      emailVerified: typeof info.email_verified === 'boolean' ? info.email_verified : undefined,
      name,
      username,
      picture,
      provider: 'vzaccounts',
      authMethod: 'userinfo',
    };

    if (USERINFO_CACHE.size >= CACHE_MAX_ENTRIES) {
      const oldest = USERINFO_CACHE.keys().next().value;
      if (oldest) USERINFO_CACHE.delete(oldest);
    }
    USERINFO_CACHE.set(cacheKey, { user, expiresAt: Date.now() + USERINFO_TTL_MS });
    return user;
  } catch {
    return null;
  }
}

/**
 * Verifies a VZ Account (ES256) or legacy RS256 Bearer/ID JWT:
 * 1. If 3-segment JWT: performs strict ES256 (ECDSA P-256 SHA-256) or RS256 JWKS verification,
 *    issuer, audience, exp/nbf checks. Never falls back on forged/expired/invalid JWTs.
 * 2. If opaque access token (non-JWT): verifies via /oauth/userinfo (or /userinfo) with short TTL cache.
 */
export async function verifyAuth0Token(
  token: string,
  config: Auth0VerifyConfig
): Promise<Auth0VerifyResult> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    return { ok: false, user: null, errorCode: 'missing_token', errorDescription: 'Missing Bearer token' };
  }

  const domain = config.domain.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (!domain) {
    return { ok: false, user: null, errorCode: 'invalid_token', errorDescription: 'OIDC issuer domain not configured' };
  }

  const fetchFn = config.fetchFn ?? globalThis.fetch;
  const parts = cleanToken.split('.');

  // Case 1: Standard 3-segment JWT -> STRICT ES256 or RS256 JWKS verification
  if (parts.length === 3) {
    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    if (!encodedHeader || !encodedPayload || !encodedSignature) {
      return { ok: false, user: null, errorCode: 'malformed_token', errorDescription: 'Malformed JWT segments' };
    }

    let header: { alg?: string; kid?: string; typ?: string };
    let payload: Record<string, unknown>;
    try {
      header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(encodedHeader))) as {
        alg?: string;
        kid?: string;
        typ?: string;
      };
      payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(encodedPayload))) as Record<
        string,
        unknown
      >;
    } catch {
      return { ok: false, user: null, errorCode: 'malformed_token', errorDescription: 'Invalid JWT JSON encoding' };
    }

    const alg = header.alg;
    if (alg !== 'ES256' && alg !== 'RS256') {
      return {
        ok: false,
        user: null,
        errorCode: 'invalid_token',
        errorDescription: 'Unsupported JWT algorithm (ES256 or RS256 required)',
      };
    }

    const expectedIssuer = `https://${domain}/`;
    const iss = typeof payload.iss === 'string' ? payload.iss : '';
    if (iss !== expectedIssuer && iss !== `https://${domain}`) {
      return {
        ok: false,
        user: null,
        errorCode: 'invalid_token',
        errorDescription: 'JWT issuer mismatch',
      };
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const skew = config.clockSkewSec ?? 60;
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
      return { ok: false, user: null, errorCode: 'invalid_token', errorDescription: 'JWT missing exp claim' };
    }
    if (nowSec > payload.exp + skew) {
      return { ok: false, user: null, errorCode: 'expired_token', errorDescription: 'JWT token has expired' };
    }
    if (typeof payload.nbf === 'number' && Number.isFinite(payload.nbf) && nowSec + skew < payload.nbf) {
      return { ok: false, user: null, errorCode: 'invalid_token', errorDescription: 'JWT not active yet (nbf)' };
    }

    if (config.audience && config.audience.trim()) {
      const expectedAud = config.audience.trim();
      const aud = payload.aud;
      const audMatch =
        (typeof aud === 'string' && aud === expectedAud) ||
        (Array.isArray(aud) && aud.includes(expectedAud));
      if (!audMatch) {
        return { ok: false, user: null, errorCode: 'invalid_token', errorDescription: 'JWT audience mismatch' };
      }
    }

    if (typeof payload.sub !== 'string' || !payload.sub.trim()) {
      return { ok: false, user: null, errorCode: 'invalid_token', errorDescription: 'JWT missing sub claim' };
    }

    const expectedKty = alg === 'ES256' ? 'EC' : 'RSA';
    const matchKey = (k: Auth0Jwk): boolean => {
      if (k.kty !== expectedKty) return false;
      if (alg === 'ES256' && k.crv && k.crv !== 'P-256') return false;
      if (header.kid && k.kid && k.kid !== header.kid) return false;
      return true;
    };

    // Locate signing JWK (with 1 cache refresh retry on unknown kid for key rotation)
    let jwks =
      config.jwksOverride?.keys ??
      (await fetchJwksForDomain(domain, fetchFn, false, config.accountsBinding));
    let matchingJwk = jwks?.find(matchKey);
    if (!matchingJwk && !config.jwksOverride) {
      jwks = await fetchJwksForDomain(domain, fetchFn, true, config.accountsBinding);
      matchingJwk = jwks?.find(matchKey);
    }

    if (!matchingJwk) {
      return {
        ok: false,
        user: null,
        errorCode: jwks ? 'invalid_token' : 'jwks_unavailable',
        errorDescription: jwks ? 'No matching signing key (kid) in JWKS' : 'Unable to fetch JWKS',
      };
    }

    try {
      const importParams: EcKeyImportParams | RsaHashedImportParams =
        alg === 'ES256'
          ? { name: 'ECDSA', namedCurve: 'P-256' }
          : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
      const verifyParams: EcdsaParams | AlgorithmIdentifier =
        alg === 'ES256' ? { name: 'ECDSA', hash: 'SHA-256' } : 'RSASSA-PKCS1-v1_5';

      const cryptoKey = await globalThis.crypto.subtle.importKey(
        'jwk',
        matchingJwk as JsonWebKey,
        importParams,
        false,
        ['verify']
      );
      const signingInput = new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`);
      const sigBytes = base64UrlToUint8Array(encodedSignature);
      const valid = await globalThis.crypto.subtle.verify(
        verifyParams,
        cryptoKey,
        toArrayBuffer(sigBytes),
        toArrayBuffer(signingInput)
      );
      if (!valid) {
        return {
          ok: false,
          user: null,
          errorCode: 'invalid_token',
          errorDescription: `Invalid JWT ${alg} signature`,
        };
      }
    } catch {
      return {
        ok: false,
        user: null,
        errorCode: 'invalid_token',
        errorDescription: 'JWT signature verification error',
      };
    }

    const rawEmail = extractClaimString(payload, ['email', 'https://vz.gay/email']);
    const rawVzMail = extractClaimString(payload, ['vz_mail', 'vzMail', 'https://vz.gay/vz_mail']);
    const rawLegacySub = extractClaimString(payload, [
      'legacy_auth0_sub',
      'legacy_sub',
      'https://vz.gay/legacy_auth0_sub',
    ]);
    const rawName = extractClaimString(payload, ['name', 'preferred_username', 'https://vz.gay/name']);
    const rawUsername = extractClaimString(payload, ['preferred_username', 'username']);
    const rawPicture = extractClaimString(payload, ['picture']);
    const rawEmailVerified =
      typeof payload.email_verified === 'boolean' ? payload.email_verified : undefined;

    let verifiedUser: VerifiedDeskUser = {
      sub: payload.sub,
      legacyAuth0Sub: rawLegacySub,
      email: rawEmail ? normalizeSsoEmail(rawEmail) : undefined,
      vzMail: rawVzMail ? normalizeSsoEmail(rawVzMail) : undefined,
      emailVerified: rawEmailVerified,
      name: rawName,
      username: rawUsername,
      picture: rawPicture,
      provider: alg === 'ES256' || domain === 'accounts.vz.gay' ? 'vzaccounts' : 'auth0',
      authMethod: 'jwt-jwks',
    };

    // If a valid access token omits email or vzMail, opportunistically enrich via /oauth/userinfo
    if ((!verifiedUser.email || !verifiedUser.vzMail) && !config.jwksOverride) {
      const profile = await fetchVzAccountUserInfo(domain, cleanToken, fetchFn, config.accountsBinding);
      if (profile && profile.sub === verifiedUser.sub) {
        verifiedUser = {
          ...verifiedUser,
          legacyAuth0Sub: profile.legacyAuth0Sub ?? verifiedUser.legacyAuth0Sub,
          email: profile.email ?? verifiedUser.email,
          vzMail: profile.vzMail ?? verifiedUser.vzMail,
          emailVerified: profile.emailVerified ?? verifiedUser.emailVerified,
          name: profile.name ?? verifiedUser.name,
          username: profile.username ?? verifiedUser.username,
          picture: profile.picture ?? verifiedUser.picture,
        };
      }
    }

    return { ok: true, user: verifiedUser };
  }

  // Case 2: Opaque access token -> validate via /oauth/userinfo
  const profile = await fetchVzAccountUserInfo(domain, cleanToken, fetchFn, config.accountsBinding);
  if (!profile) {
    return {
      ok: false,
      user: null,
      errorCode: 'invalid_token',
      errorDescription: 'Access token could not be verified',
    };
  }
  return { ok: true, user: profile };
}

export const verifyVzAccountToken = verifyAuth0Token;

