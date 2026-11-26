import { Auth0Provider, useAuth0 } from '@auth0/auth0-react';
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';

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
  loginWithAuth0: () => Promise<void>;
  logoutAuth0: () => void;
  getAccessToken: () => Promise<string | null>;
}

const DEFAULT_BRIDGE_STATE: Auth0BridgeState = {
  configured: false,
  isLoading: false,
  isAuthenticated: false,
  user: null,
  error: null,
  loginWithAuth0: async () => {},
  logoutAuth0: () => {},
  getAccessToken: async () => null,
};

const Auth0BridgeContext = createContext<Auth0BridgeState>(DEFAULT_BRIDGE_STATE);

function ActiveAuth0Bridge({
  audience,
  children,
}: {
  audience: string;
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

  const loginWithAuth0 = useCallback(async () => {
    await loginWithRedirect({
      authorizationParams: {
        redirect_uri: `${window.location.origin}/`,
        scope: 'openid profile email',
        ...(audience ? { audience } : {}),
      },
    });
  }, [audience, loginWithRedirect]);

  const logoutAuth0 = useCallback(() => {
    logout({
      logoutParams: {
        returnTo: `${window.location.origin}/`,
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
      isLoading,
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
      loginWithAuth0,
      logoutAuth0,
      getAccessToken,
    }),
    [error, getAccessToken, isAuthenticated, isLoading, loginWithAuth0, logoutAuth0, user]
  );

  return <Auth0BridgeContext.Provider value={value}>{children}</Auth0BridgeContext.Provider>;
}

export function Auth0BridgeProvider({ children }: { children: ReactNode }) {
  const domain = (import.meta.env.VITE_AUTH0_DOMAIN || 'accounts.vz.gay').trim();
  const clientId = (import.meta.env.VITE_AUTH0_CLIENT_ID || '').trim();
  const audience = (import.meta.env.VITE_AUTH0_AUDIENCE || '').trim();

  if (!clientId) {
    return (
      <Auth0BridgeContext.Provider value={DEFAULT_BRIDGE_STATE}>
        {children}
      </Auth0BridgeContext.Provider>
    );
  }

  return (
    <Auth0Provider
      domain={domain}
      clientId={clientId}
      authorizationParams={{
        redirect_uri: `${window.location.origin}/`,
        scope: 'openid profile email',
        ...(audience ? { audience } : {}),
      }}
      cacheLocation="memory"
      useRefreshTokens
    >
      <ActiveAuth0Bridge audience={audience}>{children}</ActiveAuth0Bridge>
    </Auth0Provider>
  );
}

export function useAuth0Bridge(): Auth0BridgeState {
  return useContext(Auth0BridgeContext);
}
