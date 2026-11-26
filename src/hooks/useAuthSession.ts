import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth0Bridge } from '../context/Auth0BridgeContext';
import type { Auth0PublicConfig, AuthUser } from '../types/desk';
import { normalizeSsoEmail } from '../utils/hybridRouter';

const COLLAB_COLORS = ['#2563EB', '#059669', '#D97706', '#7C3AED', '#DC2626', '#0891B2'];

function pickColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % COLLAB_COLORS.length;
  }
  return COLLAB_COLORS[Math.abs(hash) % COLLAB_COLORS.length];
}

const DEFAULT_USER: AuthUser = {
  id: 'usr_workspace',
  name: 'Pengguna VZ Desk',
  email: 'tim@vz.gay',
  provider: 'workspace',
  color: '#2563EB',
};

export function useAuthSession() {
  const auth0 = useAuth0Bridge();

  const [localUser, setLocalUser] = useState<AuthUser>(DEFAULT_USER);
  // Bearer tokens held strictly in memory (never in localStorage/sessionStorage)
  const [localBearerToken, setLocalBearerToken] = useState<string | null>(null);
  const [auth0Token, setAuth0Token] = useState<string | null>(null);
  const [auth0Config, setAuth0Config] = useState<Auth0PublicConfig>({
    configured: false,
    domain: 'accounts.vz.gay',
    clientId: '',
    audience: 'https://desk.vz.gay/api',
    callbackUrl: 'https://desk.vz.gay/',
    appUrl: 'https://desk.vz.gay',
    ugcCanonicalHost: 'view.vz.gay',
    ugcAliasHost: 'pub.vz.gay',
    accountPortalStatus: 'local-panel',
  });

  useEffect(() => {
    let active = true;
    fetch('/api/auth/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: Auth0PublicConfig | null) => {
        if (active && data) setAuth0Config(data);
      })
      .catch(() => {
        // Keep defaults if offline
      });
    return () => {
      active = false;
    };
  }, []);

  // Fetch genuine Auth0 access token in memory whenever Auth0 SSO session is authenticated
  useEffect(() => {
    let active = true;
    if (!auth0.isAuthenticated) {
      setAuth0Token(null);
      return;
    }
    void auth0.getAccessToken().then((token) => {
      if (active) setAuth0Token(token);
    });
    return () => {
      active = false;
    };
  }, [auth0.getAccessToken, auth0.isAuthenticated]);

  const activeUser = useMemo<AuthUser>(() => {
    if (auth0.isAuthenticated && auth0.user) {
      const cleanEmail = auth0.user.email ? normalizeSsoEmail(auth0.user.email) : '';
      const displayName = auth0.user.name || auth0.user.nickname || cleanEmail || 'Auth0 User';
      return {
        id: auth0.user.sub || 'auth0_user',
        sub: auth0.user.sub,
        name: displayName,
        email: cleanEmail,
        provider: 'auth0',
        color: pickColor(auth0.user.sub || cleanEmail || displayName),
        picture: auth0.user.picture,
      };
    }
    return localUser;
  }, [auth0.isAuthenticated, auth0.user, localUser]);

  const activateWorkspaceSession = useCallback(async (name: string, email: string) => {
    const cleanName = name.trim();
    const cleanEmail = email.trim();
    const color = pickColor(cleanName || cleanEmail);

    const res = await fetch('/api/auth/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: cleanName,
        email: cleanEmail,
        color,
      }),
    });

    if (!res.ok) {
      const err = (await res.json().catch(() => ({ error: 'Session error' }))) as { error?: string };
      throw new Error(err.error || 'Failed to activate session');
    }

    const data = (await res.json()) as { token: string; user: AuthUser };
    // Always store as local workspace provider (never elevates to Auth0 admin)
    const workspaceUser: AuthUser = { ...data.user, provider: 'workspace' };
    setLocalBearerToken(data.token);
    setLocalUser(workspaceUser);
    return workspaceUser;
  }, []);

  const launchAuth0Pkce = useCallback(async () => {
    if (!auth0Config.configured) return;
    const randomBytes = new Uint8Array(32);
    crypto.getRandomValues(randomBytes);
    const verifier = btoa(String.fromCharCode(...randomBytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    const authorizeUrl = new URL(`https://${auth0Config.domain}/authorize`);
    authorizeUrl.searchParams.set('response_type', 'code');
    authorizeUrl.searchParams.set('client_id', auth0Config.clientId);
    authorizeUrl.searchParams.set('redirect_uri', auth0Config.callbackUrl);
    authorizeUrl.searchParams.set('scope', 'openid profile email');
    if (auth0Config.audience) {
      authorizeUrl.searchParams.set('audience', auth0Config.audience);
    }
    authorizeUrl.searchParams.set('code_challenge', challenge);
    authorizeUrl.searchParams.set('code_challenge_method', 'S256');

    window.location.assign(authorizeUrl.toString());
  }, [auth0Config]);

  const loginWithAuth0 = useCallback(async () => {
    if (auth0.configured) {
      await auth0.loginWithAuth0();
      return;
    }
    if (auth0Config.configured) {
      await launchAuth0Pkce();
    }
  }, [auth0, auth0Config.configured, launchAuth0Pkce]);

  const getAuth0AccessToken = useCallback(async (): Promise<string | null> => {
    if (!auth0.isAuthenticated) return null;
    const fresh = await auth0.getAccessToken();
    if (fresh) setAuth0Token(fresh);
    return fresh || auth0Token;
  }, [auth0, auth0Token]);

  const signOut = useCallback(() => {
    setLocalBearerToken(null);
    setLocalUser(DEFAULT_USER);
    setAuth0Token(null);
    if (auth0.isAuthenticated) {
      auth0.logoutAuth0();
    }
  }, [auth0]);

  const effectiveBearerToken = auth0.isAuthenticated ? auth0Token : localBearerToken;

  return {
    user: activeUser,
    bearerToken: effectiveBearerToken,
    auth0Config: {
      ...auth0Config,
      configured: auth0.configured || auth0Config.configured,
    },
    isSignedIn: Boolean(auth0.isAuthenticated || localBearerToken),
    auth0Authenticated: auth0.isAuthenticated,
    authLoading: auth0.isLoading,
    auth0Error: auth0.error,
    activateWorkspaceSession,
    loginWithAuth0,
    getAuth0AccessToken,
    signOut,
  };
}
