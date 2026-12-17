/**
 * Centralized VZ Account (OIDC ES256/RS256 JWKS + HttpOnly Session Cookie)
 * Verification Middleware for Express (`server.ts`).
 * Policy: Strict in production (NODE_ENV=production or non-localhost host) with
 * automatic local dev fallback ONLY on localhost/127.0.0.1 in non-production mode.
 */
import type { NextFunction, Request, Response } from 'express';
import {
  buildWwwAuthenticateHeader,
  createLocalDevFallbackUser,
  extractBearerToken,
  isLocalDevHostname,
  verifyAuth0Token,
  type Auth0Jwk,
  type VerifiedDeskUser,
} from './auth0JwtVerify';
import { isAllowedVzDeskHost, parseSessionCookie, sanitizeSessionAccessToken } from './vzOidcAuth';

export interface ExpressAuthOptions {
  domain?: string;
  audience?: string;
  isProduction?: boolean;
  strictLocal?: boolean;
  fetchFn?: typeof fetch;
  jwksOverride?: { keys: Auth0Jwk[] };
  resolveSessionCookie?: (
    rawSessionToken: string
  ) => Promise<{ user: VerifiedDeskUser; accessToken?: string } | null>;
}

export interface ExpressAuthContext {
  authenticated: boolean;
  user: VerifiedDeskUser | null;
  rawToken: string | null;
  wwwAuthenticate?: string;
  errorMessage?: string;
}

export interface AuthenticatedExpressRequest extends Request {
  deskAuth?: ExpressAuthContext;
}

function isStrictLocalhostExpressRequest(req: Request, isProduction: boolean, strictLocal: boolean): boolean {
  if (isProduction || strictLocal) return false;
  // Use direct Host header / socket remote address (never X-Forwarded-Host)
  const rawHost = (req.headers.host || req.hostname || '').trim();
  const remoteAddr = (req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
  const hostIsLocal = isLocalDevHostname(rawHost);
  const socketIsLocal = !remoteAddr || isLocalDevHostname(remoteAddr);
  return hostIsLocal && socketIsLocal;
}

function isMutatingMethod(method: string | undefined): boolean {
  const upper = (method || 'GET').toUpperCase();
  return upper === 'POST' || upper === 'PUT' || upper === 'PATCH' || upper === 'DELETE';
}

function isTrustedExpressCsrfOrigin(req: Request): boolean {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  const referer = typeof req.headers.referer === 'string' ? req.headers.referer : '';
  const candidate = origin || referer;
  if (!candidate) {
    return Boolean(req.headers['x-requested-with']);
  }
  try {
    const parsed = new URL(candidate);
    const reqHost = (req.headers.host || req.hostname || '').toLowerCase();
    if (parsed.host.toLowerCase() === reqHost) return true;
    const host = parsed.hostname.toLowerCase();
    if (isAllowedVzDeskHost(host) || host === 'vz.gay' || host.endsWith('.vz.gay')) {
      return parsed.protocol === 'https:';
    }
    return false;
  } catch {
    return false;
  }
}

export async function resolveExpressAuth(
  req: Request,
  options: ExpressAuthOptions = {}
): Promise<ExpressAuthContext> {
  const isProd = options.isProduction ?? process.env.NODE_ENV === 'production';
  const strictLocal = options.strictLocal ?? process.env.AUTH0_STRICT_LOCAL === 'true';
  const domain = (
    options.domain ||
    process.env.OIDC_ISSUER ||
    process.env.AUTH0_DOMAIN ||
    process.env.VITE_AUTH0_DOMAIN ||
    'accounts.vz.gay'
  )
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  const audience =
    (
      options.audience ??
      process.env.OIDC_AUDIENCE ??
      process.env.AUTH0_AUDIENCE ??
      process.env.VITE_AUTH0_AUDIENCE ??
      ''
    ).trim() || undefined;

  const rawToken = extractBearerToken(
    typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined
  );

  let bearerFailure: ExpressAuthContext | null = null;

  if (rawToken) {
    const verified = await verifyAuth0Token(rawToken, {
      domain,
      audience,
      fetchFn: options.fetchFn,
      jwksOverride: options.jwksOverride,
    });
    if (verified.ok && verified.user) {
      return {
        authenticated: true,
        user: verified.user,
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
        verified.errorDescription || 'Invalid or expired VZ Account Bearer token'
      ),
      errorMessage: verified.errorDescription || 'Sesi Akun VZ tidak valid atau telah kedaluwarsa.',
    };
  }

  // Fallback to HttpOnly session cookie (including when a cached Bearer JWT in an active session has expired)
  const cookieHeader = typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined;
  const sessionToken = parseSessionCookie(cookieHeader);
  if (sessionToken && options.resolveSessionCookie) {
    if (isMutatingMethod(req.method) && !isTrustedExpressCsrfOrigin(req)) {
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

  if (bearerFailure) {
    return bearerFailure;
  }

  if (isStrictLocalhostExpressRequest(req, isProd, strictLocal)) {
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

export function requireDeskAuth(
  options: ExpressAuthOptions & { unauthorizedMessage?: string } = {}
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const auth = await resolveExpressAuth(req, options);
    (req as AuthenticatedExpressRequest).deskAuth = auth;
    if (!auth.authenticated || !auth.user) {
      res.setHeader(
        'WWW-Authenticate',
        auth.wwwAuthenticate ||
          buildWwwAuthenticateHeader('desk.vz.gay', 'invalid_token', 'VZ Account sign-in required')
      );
      res.status(401).json({
        error: options.unauthorizedMessage || auth.errorMessage || 'Masuk dengan Akun VZ diperlukan.',
      });
      return;
    }
    next();
  };
}

export function optionalDeskAuth(options: ExpressAuthOptions = {}) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const auth = await resolveExpressAuth(req, options);
    (req as AuthenticatedExpressRequest).deskAuth = auth;
    next();
  };
}
