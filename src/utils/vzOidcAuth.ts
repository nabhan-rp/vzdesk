/**
 * VZ Accounts OIDC PKCE (S256), Dual-Identity Ownership, Read-Only SQL Guard,
 * Constant-Time Secret Verification, and Standardized User-Summary Engine.
 *
 * Works identically in Cloudflare Workers, Node.js (Express), and Browser runtimes
 * using standard Web Crypto APIs (zero external crypto dependencies).
 */

export const VZ_ACCOUNTS_ISSUER = 'https://accounts.vz.gay';
export const VZ_MYACCOUNT_URL = 'https://myaccount.vz.gay';
export const VZ_DESK_OIDC_CLIENT_ID = 'vzdesk';
export const VZ_DESK_CANONICAL_CALLBACK_URL = 'https://desk.vz.gay/auth/callback';
export const VZ_DESK_SESSION_COOKIE = 'vzdesk_session';

/**
 * Explicit allowlist of VZ Desk hostnames (Hub + 17 App Subdomains + Data/Cite/ANF/View/Pub).
 * Used to prevent open redirects during cross-subdomain OIDC login callbacks.
 */
export const VZ_DESK_ALLOWED_HOSTS: ReadonlySet<string> = new Set([
  'desk.vz.gay',
  'docs.vz.gay',
  'sheets.vz.gay',
  'presentations.vz.gay',
  'forms.vz.gay',
  'diary.vz.gay',
  'press.vz.gay',
  'flowcharts.vz.gay',
  'draw.vz.gay',
  'craft.vz.gay',
  'design.vz.gay',
  'motion.vz.gay',
  'math.vz.gay',
  'ekonometrics.vz.gay',
  'metrics.vz.gay',
  'chat.vz.gay',
  'groups.vz.gay',
  'contacts.vz.gay',
  'data.vz.gay',
  'cite.vz.gay',
  'anf.vz.gay',
  'view.vz.gay',
  'pub.vz.gay',
]);

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function generateRandomOidcToken(byteLength = 32): string {
  const bytes = new Uint8Array(Math.max(16, byteLength));
  globalThis.crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export function generatePkceCodeVerifier(): string {
  return generateRandomOidcToken(48);
}

export async function computePkceChallengeS256(codeVerifier: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(codeVerifier)
  );
  return bytesToBase64Url(new Uint8Array(digest));
}

export function normalizeIssuerUrl(rawIssuer?: string | null): string {
  const trimmed = (rawIssuer || VZ_ACCOUNTS_ISSUER).trim().replace(/\/+$/, '');
  if (!trimmed) return VZ_ACCOUNTS_ISSUER;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

/**
 * Resolves the OIDC redirect_uri:
 * - On any production `*.vz.gay` VZ Desk subdomain, always returns `https://desk.vz.gay/auth/callback`
 *   so `accounts.vz.gay` accepts login initiated from ANY of the 23 VZ Desk subdomains while
 *   setting a shared `.vz.gay` HttpOnly session cookie and redirecting back to the originating subdomain.
 * - On localhost / workers.dev preview hosts, uses `${origin}/auth/callback` unless explicitly overridden.
 */
export function resolveVzOidcRedirectUri(
  requestUrl: string | URL,
  configuredRedirectUri?: string | null
): string {
  const explicit = (configuredRedirectUri || '').trim();
  if (explicit) {
    try {
      const parsedExplicit = new URL(explicit);
      if (parsedExplicit.protocol === 'https:' || parsedExplicit.hostname === 'localhost') {
        return parsedExplicit.toString();
      }
    } catch {
      // fall through
    }
  }
  const url = typeof requestUrl === 'string' ? new URL(requestUrl) : requestUrl;
  const host = url.hostname.toLowerCase();
  if (VZ_DESK_ALLOWED_HOSTS.has(host) || host.endsWith('.vz.gay')) {
    return VZ_DESK_CANONICAL_CALLBACK_URL;
  }
  return `${url.origin}/auth/callback`;
}

export function isAllowedVzDeskHost(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase();
  return VZ_DESK_ALLOWED_HOSTS.has(clean);
}

/**
 * Strictly validates a post-login `returnTo` URL to block open redirects.
 * Accepts:
 * - Relative paths starting with `/` (not `//`)
 * - Full HTTPS URLs whose hostname is in `VZ_DESK_ALLOWED_HOSTS`
 * - Full URLs matching `fallbackOrigin` (for localhost / workers.dev preview)
 */
export function sanitizeVzDeskReturnTo(
  rawReturnTo: string | null | undefined,
  fallbackOrigin: string
): string {
  const safeFallback = `${fallbackOrigin.replace(/\/+$/, '')}/`;
  const trimmed = (rawReturnTo || '').trim();
  if (!trimmed) return safeFallback;

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return `${fallbackOrigin.replace(/\/+$/, '')}${trimmed}`;
  }

  try {
    const parsed = new URL(trimmed);
    const fallbackUrl = new URL(safeFallback);

    // Strip any auth callback loops
    if (parsed.pathname === '/auth/callback') {
      parsed.pathname = '/';
      parsed.search = '';
    }

    if (parsed.origin === fallbackUrl.origin) {
      return parsed.toString();
    }

    if (parsed.protocol === 'https:' && isAllowedVzDeskHost(parsed.hostname)) {
      return parsed.toString();
    }
  } catch {
    // invalid URL -> fall back safely
  }

  return safeFallback;
}

export async function buildVzAuthorizeUrl(params: {
  issuer?: string;
  clientId?: string;
  redirectUri: string;
  scope?: string;
  state: string;
  nonce: string;
  codeVerifier: string;
  screenHint?: 'login' | 'signup';
}): Promise<string> {
  const issuer = normalizeIssuerUrl(params.issuer);
  const codeChallenge = await computePkceChallengeS256(params.codeVerifier);
  const authUrl = new URL(`${issuer}/oauth/authorize`);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', (params.clientId || VZ_DESK_OIDC_CLIENT_ID).trim());
  authUrl.searchParams.set('redirect_uri', params.redirectUri);
  authUrl.searchParams.set('scope', (params.scope || 'openid profile email').trim());
  authUrl.searchParams.set('state', params.state);
  authUrl.searchParams.set('nonce', params.nonce);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  if (params.screenHint === 'signup') {
    authUrl.searchParams.set('screen_hint', 'signup');
  }
  return authUrl.toString();
}

/**
 * Constant-time UTF-8 string comparison to prevent timing side-channel leaks
 * when verifying `X-VZ-Internal-Secret` against `env.INTERNAL_RPC_SECRET`.
 */
export function constantTimeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length === 0 || b.length === 0) return false;
  const enc = new TextEncoder();
  const bufA = enc.encode(a);
  const bufB = enc.encode(b);
  const maxLen = Math.max(bufA.length, bufB.length);
  let diff = bufA.length ^ bufB.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (bufA[i] ?? 0) ^ (bufB[i] ?? 0);
  }
  return diff === 0;
}

// ============================================================================
// Dual-Identity Ownership Compatibility (`vzSub` + `legacyAuth0Sub` & `primaryEmail` + `vzMail`)
// ============================================================================

export interface DualIdentityInput {
  sub?: string | null;
  legacyAuth0Sub?: string | null;
  email?: string | null;
  vzMail?: string | null;
}

export interface DualIdentityCandidates {
  subs: string[];
  emails: string[];
}

export function normalizeIdentityEmail(raw?: string | null): string {
  return String(raw || '').trim().toLowerCase();
}

export function buildDualIdentityCandidates(identity: DualIdentityInput | null | undefined): DualIdentityCandidates {
  if (!identity) return { subs: [], emails: [] };

  const subSet = new Set<string>();
  const primarySub = String(identity.sub || '').trim();
  const legacySub = String(identity.legacyAuth0Sub || '').trim();
  if (primarySub) subSet.add(primarySub);
  if (legacySub) subSet.add(legacySub);

  const emailSet = new Set<string>();
  const primaryEmail = normalizeIdentityEmail(identity.email);
  const vzMail = normalizeIdentityEmail(identity.vzMail);
  if (primaryEmail) emailSet.add(primaryEmail);
  if (vzMail) emailSet.add(vzMail);

  return {
    subs: Array.from(subSet),
    emails: Array.from(emailSet),
  };
}

/**
 * Checks whether a document's `ownerSub` or `ownerEmail` belongs to ANY of the user's
 * dual-identity keys:
 *   owner_sub IN (vzSub, legacyAuth0Sub)
 *   OR lower(owner_email) IN (primaryEmail, vzMail)
 */
export function matchesDualIdentityOwner(
  record: { ownerSub?: string | null; ownerEmail?: string | null },
  identity: DualIdentityInput | null | undefined
): boolean {
  const { subs, emails } = buildDualIdentityCandidates(identity);
  const docSub = String(record.ownerSub || '').trim();
  const docEmail = normalizeIdentityEmail(record.ownerEmail);

  if (docSub && subs.includes(docSub)) return true;
  if (docEmail && emails.includes(docEmail)) return true;
  return false;
}

/**
 * Checks whether an ACL / share email entry matches ANY of the user's verified emails
 * (`primaryEmail` or `vzMail`).
 */
export function matchesDualIdentityEmail(
  targetEmail: string | null | undefined,
  identity: DualIdentityInput | null | undefined
): boolean {
  const cleanTarget = normalizeIdentityEmail(targetEmail);
  if (!cleanTarget) return false;
  const { emails } = buildDualIdentityCandidates(identity);
  return emails.includes(cleanTarget);
}

// ============================================================================
// Strictly Read-Only SQL Guard & Standardized Internal User-Summary Builder
// ============================================================================

const FORBIDDEN_WRITE_SQL_RE =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|TRUNCATE|ATTACH|DETACH|PRAGMA|VACUUM|REINDEX|EXEC|EXECUTE)\b/i;

export function assertStrictlyReadOnlySelectSql(sql: string): { safe: boolean; reason?: string } {
  const clean = (sql || '').trim();
  if (!clean) return { safe: false, reason: 'EMPTY_SQL' };
  if (clean.includes(';')) return { safe: false, reason: 'MULTI_STATEMENT_BLOCKED' };
  if (!/^SELECT\b/i.test(clean)) return { safe: false, reason: 'NON_SELECT_BLOCKED' };
  if (FORBIDDEN_WRITE_SQL_RE.test(clean)) return { safe: false, reason: 'WRITE_KEYWORD_BLOCKED' };
  if (!/\bWHERE\b/i.test(clean)) return { safe: false, reason: 'MISSING_WHERE_SCOPE' };
  if (!clean.includes('?')) return { safe: false, reason: 'MISSING_PARAMETER_BINDING' };
  return { safe: true };
}

export interface VzDeskUserSummaryHighlight {
  label: string;
  labelId: string;
  labelEn: string;
  value: string;
}

export interface VzDeskUserSummaryPayload {
  ok: true;
  serviceId: 'vzdesk';
  status: 'active';
  hasActivity: boolean;
  headline: string;
  summaryId: string;
  summaryEn: string;
  itemCount: number;
  lastActivityAt: string | null;
  highlights: VzDeskUserSummaryHighlight[];
}

export function buildUserSummaryResponse(stats: {
  documentCount: number;
  sharedCount: number;
  publishedCount: number;
  lastActivityAt: string | null;
}): VzDeskUserSummaryPayload {
  const docs = Math.max(0, Math.floor(stats.documentCount || 0));
  const shared = Math.max(0, Math.floor(stats.sharedCount || 0));
  const published = Math.max(0, Math.floor(stats.publishedCount || 0));
  const hasActivity = docs > 0 || shared > 0 || published > 0;

  const headlineId =
    docs > 0 || published > 0
      ? `${docs} dokumen & ${published} publikasi aktif`
      : shared > 0
      ? `${shared} dokumen dibagikan ke Anda`
      : 'Belum ada dokumen tersimpan';

  const summaryEn =
    docs > 0 || published > 0
      ? `${docs} documents & ${published} active publications`
      : shared > 0
      ? `${shared} documents shared with you`
      : 'No saved documents yet';

  return {
    ok: true,
    serviceId: 'vzdesk',
    status: 'active',
    hasActivity,
    headline: headlineId,
    summaryId: headlineId,
    summaryEn,
    itemCount: docs,
    lastActivityAt: stats.lastActivityAt || null,
    highlights: [
      {
        label: 'Dokumen saya',
        labelId: 'Dokumen saya',
        labelEn: 'My documents',
        value: String(docs),
      },
      {
        label: 'Dibagikan ke saya',
        labelId: 'Dibagikan ke saya',
        labelEn: 'Shared with me',
        value: String(shared),
      },
      {
        label: 'Dipublikasikan',
        labelId: 'Dipublikasikan',
        labelEn: 'Published',
        value: String(published),
      },
    ],
  };
}

// ============================================================================
// Cross-Subdomain HttpOnly Session Cookie Helpers
// ============================================================================

export function parseSessionCookie(
  cookieHeader: string | null | undefined,
  cookieName = VZ_DESK_SESSION_COOKIE
): string | null {
  if (!cookieHeader || typeof cookieHeader !== 'string') return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    if (name !== cookieName) continue;
    const rawVal = part.slice(eq + 1).trim();
    if (!rawVal) return null;
    try {
      return decodeURIComponent(rawVal);
    } catch {
      return rawVal;
    }
  }
  return null;
}

export function buildDeskSessionCookie(params: {
  token: string;
  hostname: string;
  maxAgeSec?: number;
  clear?: boolean;
  isHttps?: boolean;
}): string {
  const maxAge = params.clear ? 0 : (params.maxAgeSec ?? 60 * 60 * 24 * 14);
  const value = params.clear ? '' : encodeURIComponent(params.token);
  const host = (params.hostname || '').trim().toLowerCase();
  const isVzGay = host === 'vz.gay' || host.endsWith('.vz.gay');
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  const secureFlag = params.isHttps === false && isLocal ? '' : '; Secure; SameSite=None; Partitioned';
  const domainFlag = isVzGay ? '; Domain=.vz.gay' : '';
  return `${VZ_DESK_SESSION_COOKIE}=${value}; Path=/; HttpOnly${secureFlag}${domainFlag}; Max-Age=${maxAge}`;
}

/**
 * Inspects a 3-segment JWT's `exp` claim locally without verifying its signature.
 * - Returns `true` when the token is empty, malformed JWT JSON, or within `skewSec` of/past `exp`.
 * - Returns `false` for non-JWT opaque tokens or JWTs with a future `exp` (server still verifies cryptographically).
 */
export function isJwtTokenExpired(
  token: string | null | undefined,
  skewSec = 30,
  nowMs = Date.now()
): boolean {
  const clean = typeof token === 'string' ? token.trim() : '';
  if (!clean) return true;
  const parts = clean.split('.');
  if (parts.length !== 3) {
    // Opaque token: expiry cannot be determined locally; allow server-side verification
    return false;
  }
  if (!parts[0] || !parts[1] || !parts[2]) return true;
  try {
    const norm = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = norm + '='.repeat((4 - (norm.length % 4)) % 4);
    const jsonStr =
      typeof Buffer !== 'undefined'
        ? Buffer.from(padded, 'base64').toString('utf8')
        : new TextDecoder().decode(
            Uint8Array.from(atob(padded), (ch) => ch.charCodeAt(0))
          );
    const payload = JSON.parse(jsonStr) as { exp?: unknown };
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
      return false;
    }
    const nowSec = Math.floor(nowMs / 1000);
    return nowSec >= payload.exp - Math.max(0, skewSec);
  } catch {
    return true;
  }
}

/**
 * Strips empty or expired JWT access tokens before exposing them in `/api/auth/session`
 * or forwarding them upstream, so long-lived HttpOnly cookie sessions do not keep
 * sending stale Bearer headers after the short-lived OIDC JWT expires.
 */
export function sanitizeSessionAccessToken(
  token: string | null | undefined,
  skewSec = 30,
  nowMs = Date.now()
): string | null {
  const clean = typeof token === 'string' ? token.trim() : '';
  if (!clean) return null;
  if (isJwtTokenExpired(clean, skewSec, nowMs)) return null;
  return clean;
}

