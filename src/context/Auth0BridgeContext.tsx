import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Auth0PublicConfig } from '../types/desk';
import {
  sanitizeSessionAccessToken,
  VZ_ACCOUNTS_ISSUER,
  VZ_DESK_CANONICAL_CALLBACK_URL,
  VZ_DESK_OIDC_CLIENT_ID,
  VZ_MYACCOUNT_URL,
} from '../utils/vzOidcAuth';

export interface Auth0BridgeUser {
  sub?: string;
  legacyAuth0Sub?: string;
  name?: string;
  nickname?: string;
  username?: string;
  email?: string;
  vzMail?: string;
  email_verified?: boolean;
  picture?: string;
}

export interface Auth0BridgeState {
  configured: boolean;
  isLoading: boolean;
  isAuthenticated: boolean;
  user: Auth0BridgeUser | null;
  error: string | null;
  config: Auth0PublicConfig;
  loginWithAuth0: () => Promise<void>;
  signupWithAuth0: () => Promise<void>;
  logoutAuth0: () => void;
  getAccessToken: () => Promise<string | null>;
}

interface SessionApiPayload {
  authenticated?: boolean;
  user?: {
    sub?: string;
    legacyAuth0Sub?: string;
    name?: string;
    username?: string;
    email?: string;
    vzMail?: string;
    emailVerified?: boolean;
    picture?: string;
  } | null;
  accessToken?: string | null;
}

const DEFAULT_PUBLIC_CONFIG: Auth0PublicConfig = {
  configured: true,
  issuer: VZ_ACCOUNTS_ISSUER,
  domain: 'accounts.vz.gay',
  clientId: VZ_DESK_OIDC_CLIENT_ID,
  audience: '',
  callbackUrl: VZ_DESK_CANONICAL_CALLBACK_URL,
  appUrl: typeof window !== 'undefined' ? window.location.origin : 'https://desk.vz.gay',
  myAccountUrl: VZ_MYACCOUNT_URL,
  ugcCanonicalHost: 'view.vz.gay',
  ugcAliasHost: 'pub.vz.gay',
  accountPortalStatus: 'external',
};

const DEFAULT_BRIDGE_STATE: Auth0BridgeState = {
  configured: true,
  isLoading: true,
  isAuthenticated: false,
  user: null,
  error: null,
  config: DEFAULT_PUBLIC_CONFIG,
  loginWithAuth0: async () => {},
  signupWithAuth0: async () => {},
  logoutAuth0: () => {},
  getAccessToken: async () => null,
};

const Auth0BridgeContext = createContext<Auth0BridgeState>(DEFAULT_BRIDGE_STATE);

function consumeCallbackAuthErrorFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    const err = url.searchParams.get('auth_error');
    if (!err) return null;
    url.searchParams.delete('auth_error');
    const clean = `${url.pathname}${url.search}${url.hash}` || '/';
    window.history.replaceState({}, document.title, clean);
    return err.slice(0, 200);
  } catch {
    return null;
  }
}

export function Auth0BridgeProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<Auth0PublicConfig>(DEFAULT_PUBLIC_CONFIG);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [user, setUser] = useState<Auth0BridgeUser | null>(null);
  const [error, setError] = useState<string | null>(() => consumeCallbackAuthErrorFromUrl());

  // Access token kept strictly in React memory (never localStorage/sessionStorage)
  const accessTokenRef = useRef<string | null>(null);
  const lastHydrateAtRef = useRef<number>(0);

  const hydrateSession = useCallback(async (): Promise<string | null> => {
    try {
      const res = await fetch('/api/auth/session', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      lastHydrateAtRef.current = Date.now();
      if (!res.ok) {
        accessTokenRef.current = null;
        setIsAuthenticated(false);
        setUser(null);
        return null;
      }
      const data = (await res.json()) as SessionApiPayload;
      if (data.authenticated && data.user && data.user.sub) {
        const mapped: Auth0BridgeUser = {
          sub: data.user.sub,
          legacyAuth0Sub: data.user.legacyAuth0Sub,
          name: data.user.name || data.user.username || data.user.email,
          nickname: data.user.username,
          username: data.user.username,
          email: data.user.email,
          vzMail: data.user.vzMail,
          email_verified: data.user.emailVerified,
          picture: data.user.picture,
        };
        const token = sanitizeSessionAccessToken(data.accessToken);
        accessTokenRef.current = token;
        setUser(mapped);
        setIsAuthenticated(true);
        return token;
      }
      accessTokenRef.current = null;
      setIsAuthenticated(false);
      setUser(null);
      return null;
    } catch {
      return sanitizeSessionAccessToken(accessTokenRef.current);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      // One-shot recovery if an older cached Service Worker intercepted /auth/callback
      // and served index.html instead of forwarding the OIDC callback to the server.
      if (typeof window !== 'undefined' && window.location.pathname === '/auth/callback') {
        const params = new URLSearchParams(window.location.search);
        const hasOidcCallbackParams =
          params.has('code') || params.has('state') || params.has('error');
        if (hasOidcCallbackParams) {
          const marker = `${params.get('state') || ''}:${params.get('code') || params.get('error') || ''}`;
          let alreadyAttempted = false;
          try {
            alreadyAttempted = window.sessionStorage.getItem('vz_sw_callback_recovery') === marker;
            if (!alreadyAttempted) {
              window.sessionStorage.setItem('vz_sw_callback_recovery', marker);
            }
          } catch {
            // Ignore restricted storage environments
          }
          if (!alreadyAttempted) {
            try {
              if ('serviceWorker' in window.navigator) {
                const regs = await window.navigator.serviceWorker.getRegistrations();
                await Promise.all(regs.map((reg) => reg.unregister().catch(() => false)));
              }
            } catch {
              // Ignore SW unregister errors
            }
            window.location.replace(window.location.href);
            return;
          }
        }
      }

      try {
        const [configRes] = await Promise.all([
          fetch('/api/auth/config', { cache: 'no-store', credentials: 'include' }).catch(() => null),
          hydrateSession(),
        ]);

        if (!active) return;

        if (configRes && configRes.ok) {
          const data = (await configRes.json()) as Partial<Auth0PublicConfig>;
          const domain = (data.domain || 'accounts.vz.gay')
            .trim()
            .replace(/^https?:\/\//i, '')
            .replace(/\/+$/, '');
          setConfig({
            ...DEFAULT_PUBLIC_CONFIG,
            ...data,
            issuer: (data.issuer || `https://${domain}`).trim(),
            domain,
            clientId: (data.clientId || VZ_DESK_OIDC_CLIENT_ID).trim(),
            audience: (data.audience || '').trim(),
            myAccountUrl: (data.myAccountUrl || VZ_MYACCOUNT_URL).trim(),
            configured: data.configured !== false,
            accountPortalStatus: 'external',
          });
        }
      } catch {
        if (active) {
          setError('Tidak dapat memuat pengaturan Akun VZ. Silakan coba lagi.');
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void bootstrap();
    return () => {
      active = false;
    };
  }, [hydrateSession]);

  const startOidcFlow = useCallback(async (screenHint?: 'login' | 'signup') => {
    setError(null);
    try {
      const returnTo = typeof window !== 'undefined' ? window.location.href : 'https://desk.vz.gay/';
      const res = await fetch('/api/auth/oidc/start', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ returnTo, screenHint }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        authorizeUrl?: string;
        error?: string;
      };

      if (!res.ok || !payload.authorizeUrl) {
        setError(payload.error || 'Tidak dapat memulai proses masuk Akun VZ.');
        return;
      }

      window.location.assign(payload.authorizeUrl);
    } catch {
      setError('Gagal terhubung ke layanan Akun VZ. Periksa koneksi Anda.');
    }
  }, []);

  const loginWithAuth0 = useCallback(async () => {
    await startOidcFlow('login');
  }, [startOidcFlow]);

  const signupWithAuth0 = useCallback(async () => {
    await startOidcFlow('signup');
  }, [startOidcFlow]);

  const logoutAuth0 = useCallback(() => {
    accessTokenRef.current = null;
    setIsAuthenticated(false);
    setUser(null);

    const returnTo = typeof window !== 'undefined' ? window.location.origin : 'https://desk.vz.gay';
    void fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ returnTo }),
    })
      .then((res) => (res.ok ? (res.json() as Promise<{ logoutUrl?: string }>) : null))
      .then((data) => {
        if (data?.logoutUrl && typeof window !== 'undefined') {
          window.location.assign(data.logoutUrl);
        }
      })
      .catch(() => {
        // Local session already cleared
      });
  }, []);

  const getAccessToken = useCallback(async (): Promise<string | null> => {
    if (!isAuthenticated) return null;
    const validCached = sanitizeSessionAccessToken(accessTokenRef.current);
    if (validCached) return validCached;
    accessTokenRef.current = null;
    // Avoid spamming /api/auth/session when authenticated via HttpOnly session cookie (accessToken: null)
    if (lastHydrateAtRef.current > 0 && Date.now() - lastHydrateAtRef.current < 15_000) {
      return null;
    }
    return hydrateSession();
  }, [hydrateSession, isAuthenticated]);

  const value = useMemo<Auth0BridgeState>(
    () => ({
      configured: config.configured,
      isLoading,
      isAuthenticated,
      user,
      error,
      config,
      loginWithAuth0,
      signupWithAuth0,
      logoutAuth0,
      getAccessToken,
    }),
    [
      config,
      error,
      getAccessToken,
      isAuthenticated,
      isLoading,
      loginWithAuth0,
      logoutAuth0,
      signupWithAuth0,
      user,
    ]
  );

  return <Auth0BridgeContext.Provider value={value}>{children}</Auth0BridgeContext.Provider>;
}

export function useAuth0Bridge(): Auth0BridgeState {
  return useContext(Auth0BridgeContext);
}
