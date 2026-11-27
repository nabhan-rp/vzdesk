import { Auth0Provider, useAuth0 } from '@auth0/auth0-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Auth0PublicConfig } from '../types/desk';

export interface Auth0BridgeUser {
  sub?: string;
  name?: string;
  nickname?: string;
  email?: string;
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

const DEFAULT_PUBLIC_CONFIG: Auth0PublicConfig = {
  configured: false,
  domain: 'accounts.vz.gay',
  clientId: '',
  audience: '',
  callbackUrl: typeof window !== 'undefined' ? window.location.origin : 'https://desk.vz.gay',
  appUrl: typeof window !== 'undefined' ? window.location.origin : 'https://desk.vz.gay',
  ugcCanonicalHost: 'view.vz.gay',
  ugcAliasHost: 'pub.vz.gay',
  accountPortalStatus: 'local-panel',
};

const DEFAULT_BRIDGE_STATE: Auth0BridgeState = {
  configured: false,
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

function ActiveAuth0Bridge({
  config,
  children,
}: {
  config: Auth0PublicConfig;
  children: ReactNode;
}) {
  const {
    isLoading,
    isAuthenticated,
    user,
    error,
    loginWithRedirect,
    logout,
    getAccessTokenSilently,
  } = useAuth0();

  const [loadingTimedOut, setLoadingTimedOut] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      setLoadingTimedOut(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setLoadingTimedOut(true);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [isLoading]);

  const effectiveLoading = isLoading && !loadingTimedOut;
  const audience = config.audience.trim();

  const loginWithAuth0 = useCallback(async () => {
    await loginWithRedirect({
      appState: {
        returnTo: `${window.location.pathname}${window.location.search}`,
      },
      authorizationParams: {
        redirect_uri: window.location.origin,
        scope: 'openid profile email',
        ...(audience ? { audience } : {}),
      },
    });
  }, [audience, loginWithRedirect]);

  const signupWithAuth0 = useCallback(async () => {
    await loginWithRedirect({
      appState: {
        returnTo: `${window.location.pathname}${window.location.search}`,
      },
      authorizationParams: {
        redirect_uri: window.location.origin,
        scope: 'openid profile email',
        screen_hint: 'signup',
        ...(audience ? { audience } : {}),
      },
    });
  }, [audience, loginWithRedirect]);

  const logoutAuth0 = useCallback(() => {
    logout({
      logoutParams: {
        returnTo: window.location.origin,
      },
    });
  }, [logout]);

  const getAccessToken = useCallback(async (): Promise<string | null> => {
    if (!isAuthenticated) return null;
    try {
      const token = await getAccessTokenSilently({
        authorizationParams: {
          scope: 'openid profile email',
          ...(audience ? { audience } : {}),
        },
      });
      return token ?? null;
    } catch {
      return null;
    }
  }, [audience, getAccessTokenSilently, isAuthenticated]);

  const value = useMemo<Auth0BridgeState>(
    () => ({
      configured: true,
      isLoading: effectiveLoading,
      isAuthenticated,
      user: user
        ? {
            sub: user.sub,
            name: user.name,
            nickname: user.nickname,
            email: user.email,
            email_verified: user.email_verified,
            picture: user.picture,
          }
        : null,
      error: error ? error.message : null,
      config,
      loginWithAuth0,
      signupWithAuth0,
      logoutAuth0,
      getAccessToken,
    }),
    [
      config,
      effectiveLoading,
      error,
      getAccessToken,
      isAuthenticated,
      loginWithAuth0,
      logoutAuth0,
      signupWithAuth0,
      user,
    ]
  );

  return <Auth0BridgeContext.Provider value={value}>{children}</Auth0BridgeContext.Provider>;
}

function getBuildTimeConfig(): Auth0PublicConfig | null {
  const domain = (import.meta.env.VITE_AUTH0_DOMAIN || 'accounts.vz.gay').trim();
  const clientId = (import.meta.env.VITE_AUTH0_CLIENT_ID || '').trim();
  const audience = (import.meta.env.VITE_AUTH0_AUDIENCE || '').trim();
  if (!domain || !clientId) return null;
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://desk.vz.gay';
  return {
    configured: true,
    domain,
    clientId,
    audience,
    callbackUrl: origin,
    appUrl: origin,
    ugcCanonicalHost: 'view.vz.gay',
    ugcAliasHost: 'pub.vz.gay',
    accountPortalStatus: 'local-panel',
  };
}

export function Auth0BridgeProvider({ children }: { children: ReactNode }) {
  const buildConfig = useMemo(() => getBuildTimeConfig(), []);
  const [runtimeConfig, setRuntimeConfig] = useState<Auth0PublicConfig | null>(buildConfig);
  const [bootstrapping, setBootstrapping] = useState<boolean>(!buildConfig);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);

  useEffect(() => {
    if (buildConfig) {
      setBootstrapping(false);
      return;
    }
    let active = true;
    fetch('/api/auth/config', { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<Auth0PublicConfig>) : null))
      .then((data) => {
        if (!active) return;
        if (data && data.domain && data.clientId) {
          setRuntimeConfig({
            ...DEFAULT_PUBLIC_CONFIG,
            ...data,
            domain: data.domain.trim(),
            clientId: data.clientId.trim(),
            audience: (data.audience || '').trim(),
            configured: true,
          });
        } else {
          setRuntimeConfig(data ? { ...DEFAULT_PUBLIC_CONFIG, ...data, configured: false } : null);
        }
      })
      .catch(() => {
        if (active) {
          setBootstrapError('Tidak dapat memuat konfigurasi Auth0 SSO dari server.');
        }
      })
      .finally(() => {
        if (active) setBootstrapping(false);
      });

    return () => {
      active = false;
    };
  }, [buildConfig]);

  const fallbackState = useMemo<Auth0BridgeState>(
    () => ({
      ...DEFAULT_BRIDGE_STATE,
      configured: false,
      isLoading: bootstrapping,
      error: bootstrapError,
      config: runtimeConfig ?? DEFAULT_PUBLIC_CONFIG,
    }),
    [bootstrapError, bootstrapping, runtimeConfig]
  );

  if (bootstrapping || !runtimeConfig || !runtimeConfig.configured || !runtimeConfig.clientId) {
    return (
      <Auth0BridgeContext.Provider value={fallbackState}>
        {children}
      </Auth0BridgeContext.Provider>
    );
  }

  const audience = runtimeConfig.audience.trim();

  return (
    <Auth0Provider
      domain={runtimeConfig.domain}
      clientId={runtimeConfig.clientId}
      authorizationParams={{
        redirect_uri: window.location.origin,
        scope: 'openid profile email',
        ...(audience ? { audience } : {}),
      }}
      cacheLocation="memory"
      useRefreshTokens
      useRefreshTokensFallback
      authorizeTimeoutInSeconds={15}
      onRedirectCallback={(appState) => {
        const target =
          typeof appState?.returnTo === 'string' &&
          appState.returnTo.startsWith('/') &&
          !appState.returnTo.startsWith('//')
            ? appState.returnTo
            : window.location.pathname || '/';
        window.history.replaceState({}, document.title, target);
      }}
    >
      <ActiveAuth0Bridge config={runtimeConfig}>{children}</ActiveAuth0Bridge>
    </Auth0Provider>
  );
}

export function useAuth0Bridge(): Auth0BridgeState {
  return useContext(Auth0BridgeContext);
}
