/**
 * Centralized Auth0 RS256 JWKS JWT & Opaque Access Token Verifier
 * Works identically in Cloudflare Workers and Node.js (Express) using Web Crypto API.
 */
import { normalizeSsoEmail } from './hybridRouter';

export interface VerifiedDeskUser {
  sub: string;
  email?: string;
  emailVerified?: boolean;
  name?: string;
  provider: 'auth0';
  authMethod: 'jwt-jwks' | 'userinfo' | 'local-dev-fallback';
}

export interface Auth0VerifyConfig {
  domain: string;
  audience?: string;
  clockSkewSec?: number;
  fetchFn?: typeof fetch;
  jwksOverride?: { keys: Auth0Jwk[] };
}

export interface Auth0Jwk {
  kty: string;
  kid?: string;
  use?: string;
  alg?: string;
  n?: string;
  e?: string;
}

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
    sub: 'auth0|local-dev-preview',
    email: 'dev@localhost.vz.gay',
    emailVerified: true,
    name: 'Local Dev Preview',
    provider: 'auth0',
    authMethod: 'local-dev-fallback',
  };
}

export function buildWwwAuthenticateHeader(
  realm = 'desk.vz.gay',
  error: 'invalid_token' | 'invalid_request' = 'invalid_token',
  description = 'Valid Auth0 Bearer token is required'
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

async function fetchJwksForDomain(
  domain: string,
  fetchFn: typeof fetch,
  forceRefresh = false
): Promise<Auth0Jwk[] | null> {
  const key = domain.toLowerCase();
  const cached = JWKS_CACHE.get(key);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.keys;
  }
  try {
    const res = await fetchFn(`https://${domain}/.well-known/jwks.json`, {
      headers: { Accept: 'application/json' },
      signal: typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(4000) : undefined,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { keys?: Auth0Jwk[] };
    if (!Array.isArray(data.keys) || data.keys.length === 0) return null;
    JWKS_CACHE.set(key, { keys: data.keys, expiresAt: Date.now() + JWKS_TTL_MS });
    return data.keys;
  } catch {
    return null;
  }
}

async function fetchUserInfo(
  domain: string,
  token: string,
  fetchFn: typeof fetch
): Promise<VerifiedDeskUser | null> {
  const cacheKey = await sha256Hex(`${domain}:${token}`);
  const cached = USERINFO_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.user;
  }
  try {
    const res = await fetchFn(`https://${domain}/userinfo`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(4000) : undefined,
    });
    if (!res.ok) return null;
    const info = (await res.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };
    if (!info.sub || typeof info.sub !== 'string') return null;

    const user: VerifiedDeskUser = {
      sub: info.sub,
      email: typeof info.email === 'string' ? normalizeSsoEmail(info.email) : undefined,
      emailVerified: info.email_verified,
      name: typeof info.name === 'string' ? info.name : undefined,
      provider: 'auth0',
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
 * Verifies an Auth0 Bearer token:
 * 1. If 3-segment JWT: performs strict RS256 JWKS cryptographic verification, issuer, audience, exp/nbf checks.
 *    Never falls back on forged/expired/invalid JWTs.
 * 2. If opaque Auth0 SPA access token (non-JWT): verifies via Auth0 /userinfo with short TTL cache.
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
    return { ok: false, user: null, errorCode: 'invalid_token', errorDescription: 'Auth0 domain not configured' };
  }

  const fetchFn = config.fetchFn ?? globalThis.fetch;
  const parts = cleanToken.split('.');

  // Case 1: Standard 3-segment JWT -> STRICT RS256 JWKS verification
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

    if (header.alg !== 'RS256') {
      return {
        ok: false,
        user: null,
        errorCode: 'invalid_token',
        errorDescription: 'Unsupported JWT algorithm (RS256 required)',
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

    // Locate signing JWK (with 1 cache refresh retry on unknown kid for key rotation)
    let jwks = config.jwksOverride?.keys ?? (await fetchJwksForDomain(domain, fetchFn, false));
    let matchingJwk = jwks?.find(
      (k) => k.kty === 'RSA' && (!header.kid || !k.kid || k.kid === header.kid)
    );
    if (!matchingJwk && !config.jwksOverride) {
      jwks = await fetchJwksForDomain(domain, fetchFn, true);
      matchingJwk = jwks?.find(
        (k) => k.kty === 'RSA' && (!header.kid || !k.kid || k.kid === header.kid)
      );
    }

    if (!matchingJwk) {
      return {
        ok: false,
        user: null,
        errorCode: jwks ? 'invalid_token' : 'jwks_unavailable',
        errorDescription: jwks ? 'No matching signing key (kid) in JWKS' : 'Unable to fetch Auth0 JWKS',
      };
    }

    try {
      const cryptoKey = await globalThis.crypto.subtle.importKey(
        'jwk',
        matchingJwk as JsonWebKey,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      );
      const signingInput = new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`);
      const sigBytes = base64UrlToUint8Array(encodedSignature);
      const valid = await globalThis.crypto.subtle.verify(
        'RSASSA-PKCS1-v1_5',
        cryptoKey,
        toArrayBuffer(sigBytes),
        toArrayBuffer(signingInput)
      );
      if (!valid) {
        return {
          ok: false,
          user: null,
          errorCode: 'invalid_token',
          errorDescription: 'Invalid JWT RS256 signature',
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

    const rawEmail =
      (typeof payload.email === 'string' && payload.email) ||
      (typeof payload['https://vz.gay/email'] === 'string' &&
        (payload['https://vz.gay/email'] as string)) ||
      undefined;
    const rawName =
      (typeof payload.name === 'string' && payload.name) ||
      (typeof payload['https://vz.gay/name'] === 'string' &&
        (payload['https://vz.gay/name'] as string)) ||
      undefined;
    const rawEmailVerified =
      typeof payload.email_verified === 'boolean' ? payload.email_verified : undefined;

    let verifiedUser: VerifiedDeskUser = {
      sub: payload.sub,
      email: rawEmail ? normalizeSsoEmail(rawEmail) : undefined,
      emailVerified: rawEmailVerified,
      name: rawName,
      provider: 'auth0',
      authMethod: 'jwt-jwks',
    };

    // If a valid RS256 access token omits email/name claims, opportunistically enrich via /userinfo
    if (!verifiedUser.email && !config.jwksOverride) {
      const profile = await fetchUserInfo(domain, cleanToken, fetchFn);
      if (profile && profile.sub === verifiedUser.sub) {
        verifiedUser = {
          ...verifiedUser,
          email: profile.email ?? verifiedUser.email,
          emailVerified: profile.emailVerified ?? verifiedUser.emailVerified,
          name: profile.name ?? verifiedUser.name,
        };
      }
    }

    return { ok: true, user: verifiedUser };
  }

  // Case 2: Opaque Auth0 SPA access token -> validate via /userinfo
  const profile = await fetchUserInfo(domain, cleanToken, fetchFn);
  if (!profile) {
    return {
      ok: false,
      user: null,
      errorCode: 'invalid_token',
      errorDescription: 'Auth0 access token could not be verified',
    };
  }
  return { ok: true, user: profile };
}
