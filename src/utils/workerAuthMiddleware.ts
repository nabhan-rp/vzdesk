/**
 * Centralized VZ Account (OIDC ES256/RS256 JWKS + .vz.gay HttpOnly Session Cookie)
 * Verification Middleware for Cloudflare Workers (`worker-desk.ts`).
 * Policy: Strict in production (*.vz.gay / *.workers.dev) with automatic local dev fallback ONLY on localhost/127.0.0.1.
 */
import {
  buildWwwAuthenticateHeader,
  createLocalDevFallbackUser,
  extractBearerToken,
  isLocalDevHostname,
  verifyAuth0Token,
  type AccountsServiceBindingLike,
  type Auth0Jwk,
  type VerifiedDeskUser,
} from './auth0JwtVerify';
import { isAllowedVzDeskHost, parseSessionCookie, sanitizeSessionAccessToken } from './vzOidcAuth';

export interface WorkerAuthEnv {
  OIDC_ISSUER?: string;
  OIDC_CLIENT_ID?: string;
  OIDC_AUDIENCE?: string;
  AUTH0_DOMAIN?: string;
  AUTH0_AUDIENCE?: string;
  AUTH0_STRICT_LOCAL?: string;
  VZACCOUNTS?: AccountsServiceBindingLike;
}

export interface WorkerAuthResult {
  authenticated: boolean;
  user: VerifiedDeskUser | null;
  rawToken: string | null;
  wwwAuthenticate?: string;
  errorMessage?: string;
}

function isMutatingMethod(method: string): boolean {
  const upper = method.toUpperCase();
  return upper === 'POST' || upper === 'PUT' || upper === 'PATCH' || upper === 'DELETE';
}

function isTrustedCsrfOrigin(request: Request, requestUrl: URL): boolean {
  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');
  const candidate = origin || referer;

  if (!candidate) {
    // Allow explicit same-origin XHR/fetch marker if browser omitted Origin/Referer
    return Boolean(request.headers.get('x-requested-with'));
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.origin === requestUrl.origin) return true;
    const host = parsed.hostname.toLowerCase();
    if (isAllowedVzDeskHost(host) || host === 'vz.gay' || host.endsWith('.vz.gay')) {
      return parsed.protocol === 'https:';
    }
    return false;
  } catch {
    return false;
  }
}

export async function authenticateWorkerRequest(
  request: Request,
  env: WorkerAuthEnv,
  options: {
    fetchFn?: typeof fetch;
    jwksOverride?: { keys: Auth0Jwk[] };
    resolveSessionCookie?: (
      rawSessionToken: string
    ) => Promise<{ user: VerifiedDeskUser; accessToken?: string } | null>;
  } = {}
): Promise<WorkerAuthResult> {
  const url = new URL(request.url);
  // Strictly evaluate actual URL hostname (never trust spoofable X-Forwarded-Host for auth bypass)
  const isLocalDevHost =
    isLocalDevHostname(url.hostname) && env.AUTH0_STRICT_LOCAL !== 'true';
  const rawToken = extractBearerToken(request.headers.get('authorization'));
  const domain = (env.OIDC_ISSUER || env.AUTH0_DOMAIN || 'accounts.vz.gay')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  const audience = (env.OIDC_AUDIENCE || env.AUTH0_AUDIENCE || '').trim() || undefined;

  let bearerFailure: WorkerAuthResult | null = null;

  if (rawToken) {
    const result = await verifyAuth0Token(rawToken, {
      domain,
      audience,
      fetchFn: options.fetchFn,
      accountsBinding: env.VZACCOUNTS,
      jwksOverride: options.jwksOverride,
    });
    if (result.ok && result.user) {
      return {
        authenticated: true,
        user: result.user,
        rawToken,
      };
    }
    bearerFailure = {
      authenticated: false,
      user: null,
      rawToken: null,
      wwwAuthenticate: buildWwwAuthenticateHeader(
        'desk.vz.gay',
        'invalid_token',
        result.errorDescription || 'Invalid or expired VZ Account token'
      ),
      errorMessage: result.errorDescription || 'Sesi Akun VZ tidak valid atau telah kedaluwarsa.',
    };
  }

  // Authenticate via cross-subdomain .vz.gay HttpOnly session cookie (also used when a cached Bearer JWT
  // in an active 14-day cookie session has expired or its signing key rotated; enforces CSRF on mutations)
  const sessionToken = parseSessionCookie(request.headers.get('cookie'));
  if (sessionToken && options.resolveSessionCookie) {
    if (isMutatingMethod(request.method) && !isTrustedCsrfOrigin(request, url)) {
      return {
        authenticated: false,
        user: null,
        rawToken: null,
        wwwAuthenticate: buildWwwAuthenticateHeader(
          'desk.vz.gay',
          'invalid_request',
          'Cross-site request origin blocked'
        ),
        errorMessage: 'Permintaan lintas domain tidak diizinkan.',
      };
    }
    const resolved = await options.resolveSessionCookie(sessionToken);
    if (resolved && resolved.user) {
      return {
        authenticated: true,
        user: {
          ...resolved.user,
          provider: 'vzaccounts',
          authMethod: 'session-cookie',
        },
        rawToken: sanitizeSessionAccessToken(resolved.accessToken),
      };
    }
  }

  // If a Bearer token was explicitly supplied and failed without a valid HttpOnly session cookie,
  // reject immediately (never fall through to localhost dev fallback).
  if (bearerFailure) {
    return bearerFailure;
  }

  // No Bearer token or valid session cookie -> allow automatic dev fallback ONLY on localhost/127.0.0.1
  if (isLocalDevHost) {
    return {
      authenticated: true,
      user: createLocalDevFallbackUser(),
      rawToken: null,
    };
  }

  return {
    authenticated: false,
    user: null,
    rawToken: null,
    wwwAuthenticate: buildWwwAuthenticateHeader(
      'desk.vz.gay',
      'invalid_token',
      'VZ Account sign-in required'
    ),
    errorMessage: 'Masuk dengan Akun VZ diperlukan.',
  };
}

export function buildWorkerUnauthorizedResponse(
  auth: WorkerAuthResult,
  message?: string,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(
    JSON.stringify({
      error: message || auth.errorMessage || 'Masuk dengan Akun VZ diperlukan.',
    }),
    {
      status: 401,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Cache-Control': 'no-store',
        'WWW-Authenticate':
          auth.wwwAuthenticate ||
          buildWwwAuthenticateHeader('desk.vz.gay', 'invalid_token', 'VZ Account sign-in required'),
        ...extraHeaders,
      },
    }
  );
}
