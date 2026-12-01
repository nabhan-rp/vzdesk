import type { AuthUser, CollaboratorPresence, DeskDocument, Language } from '../types/desk';

export interface DeduplicatedCollaborator extends CollaboratorPresence {
  identityKey: string;
  sessionCount: number;
  isSelf: boolean;
  role: 'owner' | 'editor' | 'viewer' | 'guest';
}

const ROLE_WEIGHT: Record<DeduplicatedCollaborator['role'], number> = {
  owner: 4,
  editor: 3,
  viewer: 2,
  guest: 1,
};

/**
 * Compute a stable canonical identity key for presence deduplication.
 * Prevents duplicate ghost entries (2 online, 3 online, 4 online) when the same user
 * closes/reopens a document quickly or opens multiple tabs of the same document.
 */
export function resolvePresenceIdentityKey(
  peer: Pick<CollaboratorPresence, 'sub' | 'email' | 'clientId' | 'name'>
): string {
  const cleanSub = typeof peer.sub === 'string' ? peer.sub.trim().toLowerCase() : '';
  if (cleanSub && cleanSub !== 'guest' && !cleanSub.startsWith('guest:')) {
    return `sub:${cleanSub}`;
  }
  const cleanEmail = typeof peer.email === 'string' ? peer.email.trim().toLowerCase() : '';
  if (cleanEmail && cleanEmail.includes('@') && cleanEmail !== 'guest@vz.gay') {
    return `email:${cleanEmail}`;
  }
  return `client:${peer.clientId || peer.name || 'anon'}`;
}

export function resolveSocketPeerRole(opts: {
  isOwner: boolean;
  canWrite: boolean;
  isGuest?: boolean;
}): DeduplicatedCollaborator['role'] {
  if (opts.isOwner) return 'owner';
  if (opts.isGuest) return 'guest';
  return opts.canWrite ? 'editor' : 'viewer';
}

export function inferCollaboratorRole(
  peer: Pick<CollaboratorPresence, 'sub' | 'email' | 'role'>,
  doc?: Pick<DeskDocument, 'ownerSub' | 'ownerEmail' | 'sharing'> | null
): DeduplicatedCollaborator['role'] {
  if (peer.role) return peer.role;
  if (doc) {
    const cleanSub = (peer.sub || '').trim().toLowerCase();
    const cleanEmail = (peer.email || '').trim().toLowerCase();
    if (
      (cleanSub && doc.ownerSub && cleanSub === doc.ownerSub.trim().toLowerCase()) ||
      (cleanEmail && doc.ownerEmail && cleanEmail === doc.ownerEmail.trim().toLowerCase())
    ) {
      return 'owner';
    }
    if (cleanEmail && doc.sharing?.allowedEmails?.length) {
      const grant = doc.sharing.allowedEmails.find(
        (g) => g.email.trim().toLowerCase() === cleanEmail
      );
      if (grant) {
        return grant.role === 'editor' ? 'editor' : 'viewer';
      }
    }
    if (doc.sharing?.unlistedCanEdit || doc.sharing?.unlistedRole === 'editor') return 'editor';
    if (doc.sharing?.visibility === 'unlisted' || doc.sharing?.visibility === 'published') {
      return 'viewer';
    }
  }
  return peer.email && peer.email.includes('@') ? 'editor' : 'guest';
}

/**
 * Deduplicate raw socket-level presence entries into unique human collaborators,
 * aggregating multi-tab `sessionCount` per unique account and merging the active local user
 * so a single user reopening a document NEVER sees "2 online" or "3 online".
 */
export function deduplicateCollaborators(
  rawPeers: CollaboratorPresence[],
  currentUser?: Pick<AuthUser, 'id' | 'sub' | 'name' | 'email' | 'color'> | null,
  activeDoc?: Pick<DeskDocument, 'ownerSub' | 'ownerEmail' | 'sharing'> | null,
  nowMs = Date.now(),
  staleWindowMs = 5 * 60 * 1000
): DeduplicatedCollaborator[] {
  const byKey = new Map<string, DeduplicatedCollaborator>();

  const selfKey = currentUser
    ? resolvePresenceIdentityKey({
        sub: currentUser.sub || currentUser.id,
        email: currentUser.email,
        clientId: currentUser.id,
        name: currentUser.name,
      })
    : null;

  for (const peer of rawPeers) {
    if (!peer || typeof peer !== 'object') continue;
    // Drop stale ghost sessions older than staleWindowMs
    if (typeof peer.lastSeen === 'number' && peer.lastSeen > 0 && nowMs - peer.lastSeen > staleWindowMs) {
      continue;
    }

    const identityKey = resolvePresenceIdentityKey(peer);
    const role = inferCollaboratorRole(peer, activeDoc);
    const incomingSessions = Math.max(1, Number(peer.sessionCount || 1));
    const existing = byKey.get(identityKey);

    if (!existing) {
      byKey.set(identityKey, {
        ...peer,
        identityKey,
        role,
        sessionCount: incomingSessions,
        connectedAt: peer.connectedAt || peer.lastSeen || nowMs,
        lastSeen: peer.lastSeen || nowMs,
        isSelf: selfKey !== null && identityKey === selfKey,
      });
    } else {
      const pickRole = ROLE_WEIGHT[role] >= ROLE_WEIGHT[existing.role] ? role : existing.role;
      const newer = (peer.lastSeen || 0) >= (existing.lastSeen || 0);
      byKey.set(identityKey, {
        ...existing,
        ...(newer ? peer : {}),
        name: (newer ? peer.name : existing.name) || existing.name || peer.name,
        email: peer.email || existing.email,
        sub: peer.sub || existing.sub,
        color: peer.color || existing.color,
        identityKey,
        role: pickRole,
        // Sum socket sessions if distinct clientIds for same user; avoid double-counting identical clientId
        sessionCount:
          peer.clientId && peer.clientId === existing.clientId
            ? Math.max(existing.sessionCount, incomingSessions)
            : existing.sessionCount + incomingSessions,
        connectedAt: Math.min(existing.connectedAt || nowMs, peer.connectedAt || peer.lastSeen || nowMs),
        lastSeen: Math.max(existing.lastSeen || 0, peer.lastSeen || 0),
        activeCell: newer ? peer.activeCell || existing.activeCell : existing.activeCell || peer.activeCell,
        activeSlide:
          newer && typeof peer.activeSlide === 'number'
            ? peer.activeSlide
            : typeof existing.activeSlide === 'number'
            ? existing.activeSlide
            : peer.activeSlide,
        activeNodeId: newer
          ? peer.activeNodeId || existing.activeNodeId
          : existing.activeNodeId || peer.activeNodeId,
        cursorLine:
          newer && typeof peer.cursorLine === 'number'
            ? peer.cursorLine
            : typeof existing.cursorLine === 'number'
            ? existing.cursorLine
            : peer.cursorLine,
        isSelf: existing.isSelf || (selfKey !== null && identityKey === selfKey),
      });
    }
  }

  // Always ensure current local user is represented exactly once (never +1 duplicated!)
  if (currentUser && selfKey) {
    const existingSelf = byKey.get(selfKey);
    const selfRole = inferCollaboratorRole(
      { sub: currentUser.sub || currentUser.id, email: currentUser.email },
      activeDoc
    );
    if (!existingSelf) {
      byKey.set(selfKey, {
        clientId: currentUser.id || 'self',
        sub: currentUser.sub || currentUser.id,
        name: currentUser.name || currentUser.email || 'Anda',
        email: currentUser.email || '',
        color: currentUser.color || '#2563EB',
        role: selfRole,
        sessionCount: 1,
        connectedAt: nowMs,
        lastSeen: nowMs,
        identityKey: selfKey,
        isSelf: true,
      });
    } else {
      byKey.set(selfKey, {
        ...existingSelf,
        name: currentUser.name || existingSelf.name,
        email: currentUser.email || existingSelf.email,
        color: currentUser.color || existingSelf.color,
        role: ROLE_WEIGHT[selfRole] >= ROLE_WEIGHT[existingSelf.role] ? selfRole : existingSelf.role,
        isSelf: true,
      });
    }
  }

  // Sort: self first, then owner/editor/viewer, then newest activity
  return Array.from(byKey.values()).sort((a, b) => {
    if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
    if (ROLE_WEIGHT[a.role] !== ROLE_WEIGHT[b.role]) return ROLE_WEIGHT[b.role] - ROLE_WEIGHT[a.role];
    return (b.lastSeen || 0) - (a.lastSeen || 0);
  });
}

export function formatCollaboratorRoleLabel(
  role: DeduplicatedCollaborator['role'],
  lang: Language
): string {
  if (lang === 'id') {
    if (role === 'owner') return 'Pemilik';
    if (role === 'editor') return 'Editor';
    if (role === 'viewer') return 'Pelihat';
    return 'Tamu';
  }
  if (role === 'owner') return 'Owner';
  if (role === 'editor') return 'Editor';
  if (role === 'viewer') return 'Viewer';
  return 'Guest';
}

export function formatCollaboratorLocation(
  peer: Pick<CollaboratorPresence, 'activeCell' | 'activeSlide' | 'activeNodeId' | 'cursorLine'>,
  lang: Language
): string {
  if (peer.activeCell) {
    return lang === 'id' ? `Sel ${peer.activeCell}` : `Cell ${peer.activeCell}`;
  }
  if (typeof peer.activeSlide === 'number') {
    return `Slide ${peer.activeSlide + 1}`;
  }
  if (peer.activeNodeId) {
    return lang === 'id' ? `Node ${peer.activeNodeId.slice(0, 12)}` : `Node ${peer.activeNodeId.slice(0, 12)}`;
  }
  if (typeof peer.cursorLine === 'number') {
    return lang === 'id' ? `Baris ${peer.cursorLine}` : `Line ${peer.cursorLine}`;
  }
  return lang === 'id' ? 'Sedang aktif di dokumen' : 'Active in document';
}
