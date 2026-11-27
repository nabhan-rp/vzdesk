/**
 * Centralized Auth0 JWT Verification Middleware for Cloudflare Workers (`worker-desk.ts`).
 * Policy: Strict in production (*.vz.gay / *.workers.dev) with automatic local dev fallback ONLY on localhost/127.0.0.1.
 */
import {
  buildWwwAuthenticateHeader,
  createLocalDevFallbackUser,
  extractBearerToken,
  isLocalDevHostname,
  verifyAuth0Token,
  type Auth0Jwk,
  type VerifiedDeskUser,
} from './auth0JwtVerify';

export interface WorkerAuthEnv {
  AUTH0_DOMAIN?: string;
  AUTH0_AUDIENCE?: string;
  AUTH0_STRICT_LOCAL?: string;
}

export interface WorkerAuthResult {
  authenticated: boolean;
  user: VerifiedDeskUser | null;
  rawToken: string | null;
  wwwAuthenticate?: string;
  errorMessage?: string;
}

export async function authenticateWorkerRequest(
  request: Request,
  env: WorkerAuthEnv,
  options: {
    fetchFn?: typeof fetch;
    jwksOverride?: { keys: Auth0Jwk[] };
  } = {}
): Promise<WorkerAuthResult> {
  const url = new URL(request.url);
  // Strictly evaluate actual URL hostname (never trust spoofable X-Forwarded-Host for auth bypass)
  const isLocalDevHost =
    isLocalDevHostname(url.hostname) && env.AUTH0_STRICT_LOCAL !== 'true';
  const rawToken = extractBearerToken(request.headers.get('authorization'));
  const domain = (env.AUTH0_DOMAIN || 'accounts.vz.gay').trim();
  const audience = (env.AUTH0_AUDIENCE || '').trim() || undefined;

  if (rawToken) {
    const result = await verifyAuth0Token(rawToken, {
      domain,
      audience,
      fetchFn: options.fetchFn,
      jwksOverride: options.jwksOverride,
    });
    if (result.ok && result.user) {
      return {
        authenticated: true,
        user: result.user,
        rawToken,
      };
    }
    return {
      authenticated: false,
      user: null,
      rawToken,
      wwwAuthenticate: buildWwwAuthenticateHeader(
        'desk.vz.gay',
        'invalid_token',
        result.errorDescription || 'Invalid or expired Auth0 token'
      ),
      errorMessage: result.errorDescription || 'Invalid or expired Auth0 Bearer token.',
    };
  }

  // No Bearer token supplied -> allow automatic dev fallback ONLY on localhost/127.0.0.1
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
      'Auth0 Bearer token required'
    ),
    errorMessage: 'Auth0 SSO sign-in required.',
  };
}

export function buildWorkerUnauthorizedResponse(
  auth: WorkerAuthResult,
  message?: string,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(
    JSON.stringify({
      error: message || auth.errorMessage || 'Auth0 SSO sign-in required.',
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
          buildWwwAuthenticateHeader('desk.vz.gay', 'invalid_token', 'Auth0 Bearer token required'),
        ...extraHeaders,
      },
    }
  );
}
