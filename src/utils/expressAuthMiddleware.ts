/**
 * Centralized Auth0 JWT Verification Middleware for Express (`server.ts`).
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

export interface ExpressAuthOptions {
  domain?: string;
  audience?: string;
  isProduction?: boolean;
  strictLocal?: boolean;
  fetchFn?: typeof fetch;
  jwksOverride?: { keys: Auth0Jwk[] };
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

export async function resolveExpressAuth(
  req: Request,
  options: ExpressAuthOptions = {}
): Promise<ExpressAuthContext> {
  const isProd = options.isProduction ?? process.env.NODE_ENV === 'production';
  const strictLocal = options.strictLocal ?? process.env.AUTH0_STRICT_LOCAL === 'true';
  const domain = (
    options.domain ||
    process.env.AUTH0_DOMAIN ||
    process.env.VITE_AUTH0_DOMAIN ||
    'accounts.vz.gay'
  ).trim();
  const audience =
    (options.audience ?? process.env.AUTH0_AUDIENCE ?? process.env.VITE_AUTH0_AUDIENCE ?? '').trim() ||
    undefined;

  const rawToken = extractBearerToken(
    typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined
  );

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
    return {
      authenticated: false,
      user: null,
      rawToken,
      wwwAuthenticate: buildWwwAuthenticateHeader(
        'desk.vz.gay',
        'invalid_token',
        verified.errorDescription || 'Invalid or expired Auth0 Bearer token'
      ),
      errorMessage: verified.errorDescription || 'Invalid or expired Auth0 Bearer token.',
    };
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
      'Auth0 Bearer token required'
    ),
    errorMessage: 'Auth0 SSO sign-in required.',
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
          buildWwwAuthenticateHeader('desk.vz.gay', 'invalid_token', 'Auth0 Bearer token required')
      );
      res.status(401).json({
        error: options.unauthorizedMessage || auth.errorMessage || 'Auth0 SSO sign-in required.',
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
