import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AuthUser, UserBlockRecord } from '../types/desk';
import { buildBlockedEmailSet, normalizeSafetyEmail } from '../utils/safetyPolicy';

interface UseSafetyBlocksOptions {
  user: AuthUser | null;
  auth0Authenticated: boolean;
  bearerToken: string | null;
  getAuth0AccessToken: () => Promise<string | null>;
}

export function useSafetyBlocks({
  user,
  auth0Authenticated,
  bearerToken,
  getAuth0AccessToken,
}: UseSafetyBlocksOptions) {
  const [blockedUsers, setBlockedUsers] = useState<UserBlockRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const token = bearerToken || (await getAuth0AccessToken());
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  }, [bearerToken, getAuth0AccessToken]);

  const refreshBlocks = useCallback(async () => {
    if (!auth0Authenticated || !user) {
      setBlockedUsers([]);
      return;
    }
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/safety/blocks', { headers });
      if (!res.ok) return;
      const data = (await res.json().catch(() => ({}))) as { blocks?: UserBlockRecord[] };
      if (Array.isArray(data.blocks)) {
        setBlockedUsers(data.blocks);
      }
    } catch {
      // Non-fatal; keep existing state
    } finally {
      setLoading(false);
    }
  }, [auth0Authenticated, getAuthHeaders, user]);

  useEffect(() => {
    void refreshBlocks();
  }, [refreshBlocks]);

  const blockUser = useCallback(
    async (
      blockedEmail: string,
      options?: { blockedName?: string; reason?: string }
    ): Promise<UserBlockRecord> => {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/safety/blocks', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          blockedEmail,
          blockedName: options?.blockedName,
          reason: options?.reason,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        block?: UserBlockRecord;
        error?: string;
      };
      if (!res.ok || !data.block) {
        throw new Error(data.error || 'Gagal memblokir akun pengguna.');
      }
      const saved = data.block;
      setBlockedUsers((prev) => {
        const cleanEmail = normalizeSafetyEmail(saved.blockedEmail);
        const filtered = prev.filter((b) => normalizeSafetyEmail(b.blockedEmail) !== cleanEmail);
        return [saved, ...filtered];
      });
      return saved;
    },
    [getAuthHeaders]
  );

  const unblockUser = useCallback(
    async (emailOrId: string): Promise<void> => {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/safety/blocks/${encodeURIComponent(emailOrId)}`, {
        method: 'DELETE',
        headers,
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal membuka blokir pengguna.');
      }
      const cleanTarget = normalizeSafetyEmail(emailOrId);
      setBlockedUsers((prev) =>
        prev.filter(
          (b) => b.id !== emailOrId && normalizeSafetyEmail(b.blockedEmail) !== cleanTarget
        )
      );
    },
    [getAuthHeaders]
  );

  const blockedEmailSet = useMemo(() => buildBlockedEmailSet(blockedUsers), [blockedUsers]);

  return {
    blockedUsers,
    blockedEmailSet,
    loading,
    refreshBlocks,
    blockUser,
    unblockUser,
  };
}
