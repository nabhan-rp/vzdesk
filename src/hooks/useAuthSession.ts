import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth0Bridge } from '../context/Auth0BridgeContext';
import type { AuthUser } from '../types/desk';
import { normalizeSsoEmail } from '../utils/hybridRouter';
import { sanitizeSessionAccessToken } from '../utils/vzOidcAuth';

const COLLAB_COLORS = ['#2563EB', '#059669', '#D97706', '#7C3AED', '#DC2626', '#0891B2'];

function pickColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % COLLAB_COLORS.length;
  }
  return COLLAB_COLORS[Math.abs(hash) % COLLAB_COLORS.length];
}

export function useAuthSession() {
  const auth0 = useAuth0Bridge();

  // Auth0 access token held strictly in memory (never written to localStorage/sessionStorage)
  const [auth0Token, setAuth0Token] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setAuth0Token(null);
    if (!auth0.isAuthenticated) {
      return;
    }
    void auth0.getAccessToken().then((token) => {
      if (active) setAuth0Token(token);
    });
    return () => {
      active = false;
    };
  }, [auth0.getAccessToken, auth0.isAuthenticated, auth0.user?.sub, auth0.user?.email]);

  const activeUser = useMemo<AuthUser | null>(() => {
    if (auth0.isAuthenticated && auth0.user) {
      const cleanEmail = auth0.user.email ? normalizeSsoEmail(auth0.user.email) : '';
      const cleanVzMail = auth0.user.vzMail ? normalizeSsoEmail(auth0.user.vzMail) : undefined;
      const displayName =
        auth0.user.name || auth0.user.username || auth0.user.nickname || cleanEmail || 'Pengguna Akun VZ';
      return {
        id: auth0.user.sub || 'vz_user',
        sub: auth0.user.sub,
        legacyAuth0Sub: auth0.user.legacyAuth0Sub,
        name: displayName,
        email: cleanEmail || cleanVzMail || '',
        vzMail: cleanVzMail,
        username: auth0.user.username || auth0.user.nickname,
        provider: 'vzaccounts',
        color: pickColor(auth0.user.sub || cleanEmail || displayName),
        picture: auth0.user.picture,
      };
    }

    if (
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ) {
      try {
        const raw = window.sessionStorage.getItem('vz_localhost_preview_user');
        if (raw) {
          const parsed = JSON.parse(raw) as AuthUser;
          if (parsed && parsed.email) return parsed;
        }
      } catch {
        // Ignore sessionStorage error
      }
    }

    return null;
  }, [auth0.isAuthenticated, auth0.user]);

  const loginWithAuth0 = useCallback(async () => {
    if (!auth0.configured) return;
    await auth0.loginWithAuth0();
  }, [auth0]);

  const signupWithAuth0 = useCallback(async () => {
    if (!auth0.configured) return;
    await auth0.signupWithAuth0();
  }, [auth0]);

  const getAuth0AccessToken = useCallback(async (): Promise<string | null> => {
    if (!auth0.isAuthenticated) return null;
    const fresh = sanitizeSessionAccessToken(await auth0.getAccessToken());
    setAuth0Token(fresh);
    return fresh;
  }, [auth0]);

  const signOut = useCallback(() => {
    setAuth0Token(null);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem('vz_localhost_preview_user');
        for (const key of Object.keys(window.localStorage)) {
          if (key.startsWith('@@auth0spajs@@')) {
            window.localStorage.removeItem(key);
          }
        }
        for (const key of Object.keys(window.sessionStorage)) {
          if (key.startsWith('@@auth0spajs@@')) {
            window.sessionStorage.removeItem(key);
          }
        }
      } catch {
        // Ignore storage error
      }
    }
    if (auth0.isAuthenticated) {
      auth0.logoutAuth0();
    }
  }, [auth0]);

  return {
    user: activeUser,
    bearerToken: auth0.isAuthenticated ? sanitizeSessionAccessToken(auth0Token) : null,
    auth0Config: auth0.config,
    isSignedIn: Boolean(activeUser),
    auth0Authenticated: Boolean(activeUser),
    authLoading: auth0.isLoading,
    auth0Error: auth0.error,
    loginWithAuth0,
    signupWithAuth0,
    getAuth0AccessToken,
    signOut,
  };
}
