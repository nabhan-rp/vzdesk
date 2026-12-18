// Cloudflare Durable Object for VZ Desk (`DeskRoomDO`)
// 1. Real-Time Collaboration & VZ Chat via WebSocket Hibernation API (0 GB-s idle cost).
// 2. Internal SQLite-backed Document Store fallback when D1 (`DESK_DB`) is not yet bound.
import { createSeedDocuments } from '../src/data/seedDocuments';
import {
  filterChatDocForCaller,
  mergeChannelScopedChatUpdate,
  type ChatAccessResolution,
} from '../src/utils/commChannelAccess';
import {
  patchContainsInlineImageDataUrl,
  sanitizeUnlistedEditorPatch,
} from '../src/utils/unlistedCollabPolicy';
import {
  deduplicateCollaborators,
  resolveSocketPeerRole,
} from '../src/utils/presenceDedupe';
import { mergeFormDataPreservingResponses } from '../src/utils/storageTiering';
import type { ChatData, CollaboratorPresence, DeskDocument, FormDataModel } from '../src/types/desk';

export interface CfWebSocket {
  send(message: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
}

export interface CfDurableObjectStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put<T = unknown>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
  list<T = unknown>(options?: { prefix?: string; limit?: number }): Promise<Map<string, T>>;
}

export interface CfDurableObjectState {
  storage: CfDurableObjectStorage;
  acceptWebSocket(ws: CfWebSocket, tags?: string[]): void;
  getWebSockets(tag?: string): CfWebSocket[];
}

interface AttachedPeer {
  kind?: 'collab' | 'cast';
  clientId: string;
  sub: string;
  name: string;
  email: string;
  color: string;
  canWrite: boolean;
  role?: CollaboratorPresence['role'];
  castRole?: 'presenter' | 'audience' | 'remote';
  connectedAt?: number;
  lastSeen?: number;
  isGuest?: boolean;
  isUnlistedSession?: boolean;
  chatAccess?: ChatAccessResolution;
  activeCell?: string;
  activeSlide?: number;
  activeNodeId?: string;
}

interface StoredCastPinEntry {
  sessionId: string;
  pinCode: string;
  presenterToken: string;
  title: string;
  expiresAt: number;
}

interface PendingRoomTicket {
  user: {
    sub: string;
    name: string;
    email: string;
    color: string;
  };
  canWrite: boolean;
  isGuest?: boolean;
  isUnlistedSession?: boolean;
  chatAccess?: ChatAccessResolution;
  expiresAt: number;
}

const ALLOWED_WS_PATCH_KEYS = new Set<string>([
  'title',
  'folder',
  'starred',
  'docContent',
  'docSettings',
  'sheetData',
  'presentationData',
  'flowchartData',
  'formData',
  'diaryData',
  'pressData',
  'drawData',
  'craftData',
  'designData',
  'motionData',
  'mathData',
  'ekonometricsData',
  'metricsData',
  'chatData',
  'groupsData',
  'contactsData',
]);

function filterAllowedWsPatch(patch: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (ALLOWED_WS_PATCH_KEYS.has(k)) {
      clean[k] = v;
    }
  }
  return clean;
}

function sanitizeDocForWsPeer(
  doc: Record<string, unknown>,
  canWrite: boolean,
  chatAccess?: ChatAccessResolution,
  isUnlistedSession?: boolean
): Record<string, unknown> {
  const baseDoc =
    doc.type === 'chat' && chatAccess
      ? (filterChatDocForCaller(doc as unknown as DeskDocument, chatAccess) as unknown as Record<
          string,
          unknown
        >)
      : doc;
  const next: Record<string, unknown> = { ...baseDoc };
  if (isUnlistedSession) {
    next.ownerSub = 'public';
    next.ownerEmail = 'published@vz.gay';
    next.activityLog = undefined;
  }
  if (baseDoc.sharing && typeof baseDoc.sharing === 'object') {
    const sharing = baseDoc.sharing as Record<string, unknown>;
    next.sharing = {
      ...sharing,
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken: '',
      channelShares: undefined,
    };
  }
  if ((!canWrite || isUnlistedSession) && baseDoc.formData && typeof baseDoc.formData === 'object') {
    const formData = baseDoc.formData as Record<string, unknown>;
    next.formData = {
      ...formData,
      responses: [],
    };
  }
  return next;
}

function doJson(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export class DeskRoomDO {
  private readonly state: CfDurableObjectState;
  private readonly pendingTickets = new Map<string, PendingRoomTicket>();

  constructor(state: CfDurableObjectState) {
    this.state = state;
  }

  private pruneExpiredTickets(): void {
    const now = Date.now();
    for (const [key, entry] of this.pendingTickets.entries()) {
      if (entry.expiresAt <= now) {
        this.pendingTickets.delete(key);
      }
    }
  }

  private async syncAuthoritativeDoc(doc: Record<string, unknown>): Promise<void> {
    if (!doc || typeof doc.id !== 'string' || typeof doc.type !== 'string') return;
    const current = await this.state.storage.get<Record<string, unknown>>('latest_doc');
    const incomingVer = typeof doc.version === 'number' ? doc.version : 0;
    const currentVer = typeof current?.version === 'number' ? current.version : 0;
    if (!current || incomingVer >= currentVer) {
      const mergedDoc =
        current && current.type === 'forms' && doc.type === 'forms'
          ? {
              ...doc,
              formData: mergeFormDataPreservingResponses(
                current.formData as FormDataModel | undefined,
                doc.formData as FormDataModel | undefined
              ),
            }
          : doc;
      await this.state.storage.put('latest_doc', mergedDoc);
    } else if (current.type === 'forms' && doc.type === 'forms' && doc.formData) {
      // Even if incoming version is older, never drop append-only respondent submissions
      const mergedFormData = mergeFormDataPreservingResponses(
        current.formData as FormDataModel | undefined,
        {
          ...(current.formData as FormDataModel),
          responses: (doc.formData as FormDataModel).responses || [],
        }
      );
      await this.state.storage.put('latest_doc', { ...current, formData: mergedFormData });
    }
  }

  private async ensureSeeded(): Promise<void> {
    const seeded = await this.state.storage.get<boolean>('__seeded_v1');
    if (seeded) return;
    const existing = await this.state.storage.list<DeskDocument>({ prefix: 'doc:', limit: 1 });
    if (existing.size === 0) {
      for (const doc of createSeedDocuments()) {
        await this.state.storage.put(`doc:${doc.id}`, doc);
      }
    }
    await this.state.storage.put('__seeded_v1', true);
  }

  private async handleInternalStoreRequest(request: Request, url: URL): Promise<Response> {
    await this.ensureSeeded();
    const path = url.pathname;

    if (path === '/__store/documents' && request.method === 'GET') {
      const entries = await this.state.storage.list<DeskDocument>({ prefix: 'doc:' });
      const documents = Array.from(entries.values()).sort((a, b) =>
        (b.updatedAt || '').localeCompare(a.updatedAt || '')
      );
      return doJson({ documents });
    }

    if (path.startsWith('/__store/documents/')) {
      const id = decodeURIComponent(path.slice('/__store/documents/'.length));
      if (!id) return doJson({ error: 'Invalid document ID.' }, 400);

      if (request.method === 'GET') {
        const doc = await this.state.storage.get<DeskDocument>(`doc:${id}`);
        if (!doc) return doJson({ error: 'Document not found.' }, 404);
        return doJson({ document: doc });
      }

      if (request.method === 'PUT') {
        const doc = (await request.json()) as DeskDocument;
        await this.state.storage.put(`doc:${id}`, doc);
        return doJson({ document: doc });
      }

      if (request.method === 'DELETE') {
        const deleted = await this.state.storage.delete(`doc:${id}`);
        return doJson({ deleted, id });
      }
    }

    return doJson({ error: 'Internal store route not found.' }, 404);
  }

  private async handleInternalRoomRequest(request: Request, url: URL): Promise<Response> {
    if (url.pathname === '/__room/ticket' && request.method === 'POST') {
      this.pruneExpiredTickets();
      const body = (await request.json()) as {
        ticket?: string;
        user?: { sub?: string; name?: string; email?: string; color?: string };
        canWrite?: boolean;
        isGuest?: boolean;
        isUnlistedSession?: boolean;
        chatAccess?: ChatAccessResolution;
        expiresAt?: number;
        document?: Record<string, unknown>;
      };
      if (!body.ticket || !body.user?.sub) {
        return doJson({ error: 'Invalid ticket registration payload.' }, 400);
      }
      this.pendingTickets.set(body.ticket, {
        user: {
          sub: String(body.user.sub).slice(0, 128),
          name: String(body.user.name || 'Collaborator').slice(0, 60),
          email: String(body.user.email || '').slice(0, 120),
          color:
            typeof body.user.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.user.color)
              ? body.user.color
              : '#2563EB',
        },
        canWrite: Boolean(body.canWrite),
        isGuest: Boolean(body.isGuest),
        isUnlistedSession: Boolean(body.isUnlistedSession),
        chatAccess: body.chatAccess,
        expiresAt:
          typeof body.expiresAt === 'number' ? body.expiresAt : Date.now() + 60_000,
      });

      if (body.document) {
        await this.syncAuthoritativeDoc(body.document);
      }
      return doJson({ ok: true });
    }

    if (url.pathname === '/__room/sync' && request.method === 'POST') {
      const body = (await request.json()) as {
        document?: Record<string, unknown>;
        senderClientId?: string;
      };
      if (body.document) {
        await this.syncAuthoritativeDoc(body.document);
        const latest = await this.state.storage.get<Record<string, unknown>>('latest_doc');
        if (latest && typeof latest.id === 'string' && typeof latest.type === 'string') {
          const senderId = body.senderClientId || '__rest__';
          for (const sock of this.state.getWebSockets()) {
            const peer = sock.deserializeAttachment() as AttachedPeer | null;
            if (body.senderClientId && peer?.clientId === body.senderClientId) continue;
            try {
              sock.send(
                JSON.stringify({
                  type: 'doc:synced',
                  document: sanitizeDocForWsPeer(
                    latest,
                    Boolean(peer?.canWrite),
                    peer?.chatAccess,
                    peer?.isUnlistedSession
                  ),
                  senderId,
                })
              );
            } catch {
              // Socket closing
            }
          }
        }
      }
      return doJson({ ok: true });
    }

    return doJson({ error: 'Internal room route not found.' }, 404);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Strictly internal Worker-to-DO SQLite document store fallback
    if (url.pathname.startsWith('/__store/')) {
      return this.handleInternalStoreRequest(request, url);
    }

    // Strictly internal Worker-to-DO Presentation Cast PIN registry & token registration
    if (url.pathname.startsWith('/__cast/')) {
      return this.handleInternalCastRequest(request, url);
    }

    // Strictly internal Worker-to-DO per-user Form Auto-Save Draft store
    if (url.pathname.startsWith('/__formdraft/')) {
      return this.handleInternalFormDraftRequest(request, url);
    }

    // Strictly internal Worker-to-DO ticket issuance & authoritative D1 room sync
    if (url.pathname.startsWith('/__room/')) {
      return this.handleInternalRoomRequest(request, url);
    }

    // Presentation Dual-Screen Cast & Remote HP WebSocket upgrade (Hibernation API — 0 idle cost)
    if (url.pathname === '/ws/present-cast') {
      return this.handleCastWebSocketUpgrade(request, url);
    }

    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    // Validate and consume single-use authenticated ticket issued by Worker
    this.pruneExpiredTickets();
    const ticketKey = url.searchParams.get('ticket') || '';
    const ticket = ticketKey ? this.pendingTickets.get(ticketKey) : undefined;
    if (!ticket || ticket.expiresAt <= Date.now()) {
      return doJson({ error: 'Unauthorized WebSocket connection — invalid or expired ticket.' }, 401);
    }
    this.pendingTickets.delete(ticketKey);

    // Standard Cloudflare Worker WebSocketPair global
    const pairCtor = (
      globalThis as unknown as { WebSocketPair: new () => { 0: CfWebSocket; 1: CfWebSocket } }
    ).WebSocketPair;
    const pair = new pairCtor();
    const clientSocket = pair[0];
    const serverSocket = pair[1];

    const rawClientId = url.searchParams.get('clientId') || '';
    const clientId = /^[a-zA-Z0-9_-]{4,48}$/.test(rawClientId)
      ? rawClientId
      : `cli_${crypto.randomUUID().slice(0, 8)}`;

    // Close any lingering duplicate socket for the exact same clientId before accepting
    for (const oldSock of this.state.getWebSockets(clientId)) {
      if (oldSock !== serverSocket) {
        try {
          oldSock.close(1000, 'Replaced by fresh tab connection');
        } catch {
          // Already closing
        }
      }
    }

    const latestDoc = await this.state.storage.get<Record<string, unknown>>('latest_doc');
    const hasCompleteDoc = Boolean(
      latestDoc && typeof latestDoc.id === 'string' && typeof latestDoc.type === 'string'
    );
    const nowMs = Date.now();
    const peerRole = resolveSocketPeerRole({
      isOwner:
        Boolean(latestDoc?.ownerSub && latestDoc.ownerSub === ticket.user.sub) ||
        Boolean(
          latestDoc?.ownerEmail &&
            ticket.user.email &&
            String(latestDoc.ownerEmail).toLowerCase() === ticket.user.email.toLowerCase()
        ),
      canWrite: ticket.canWrite,
      isGuest: ticket.isGuest,
    });

    this.state.acceptWebSocket(serverSocket, [clientId]);
    const attachment: AttachedPeer = {
      clientId,
      sub: ticket.user.sub,
      name: ticket.user.name,
      email: ticket.user.email,
      color: ticket.user.color,
      canWrite: ticket.canWrite,
      role: peerRole,
      connectedAt: nowMs,
      lastSeen: nowMs,
      isGuest: ticket.isGuest,
      isUnlistedSession: ticket.isUnlistedSession,
      chatAccess: ticket.chatAccess,
    };
    serverSocket.serializeAttachment(attachment);

    serverSocket.send(
      JSON.stringify({
        type: 'doc:init',
        document:
          hasCompleteDoc && latestDoc
            ? sanitizeDocForWsPeer(
                latestDoc,
                ticket.canWrite,
                ticket.chatAccess,
                ticket.isUnlistedSession
              )
            : null,
        collaborators: this.collectPeers(),
        clientId,
      })
    );

    this.broadcastPeers(serverSocket);

    return new Response(null, {
      status: 101,
      // @ts-expect-error Cloudflare Workers ResponseInit webSocket field
      webSocket: clientSocket,
    });
  }

  async webSocketMessage(ws: CfWebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return;
    if (message.length > 512 * 1024) return;

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(message) as Record<string, unknown>;
    } catch {
      return;
    }

    const peer = ws.deserializeAttachment() as AttachedPeer | null;
    if (!peer) {
      ws.close(4001, 'Unauthorized peer');
      return;
    }

    if (peer.kind === 'cast') {
      await this.handleCastWebSocketMessage(ws, peer, parsed);
      return;
    }

    if (!peer.sub) {
      ws.close(4001, 'Unauthorized peer');
      return;
    }

    if (parsed.type === 'room:join') {
      // Identity (sub, name, email, canWrite) is immutable and server-verified via ticket.
      const user = (parsed.user as Record<string, unknown> | undefined) ?? {};
      const nextColor =
        typeof user.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(user.color)
          ? user.color
          : peer.color;
      ws.serializeAttachment({ ...peer, color: nextColor, lastSeen: Date.now() });
      this.broadcastPeers();
      return;
    }

    if (parsed.type === 'presence:update') {
      const updatedPeer: AttachedPeer = {
        ...peer,
        activeCell: typeof parsed.activeCell === 'string' ? parsed.activeCell.slice(0, 10) : undefined,
        activeSlide: typeof parsed.activeSlide === 'number' ? parsed.activeSlide : undefined,
        activeNodeId: typeof parsed.activeNodeId === 'string' ? parsed.activeNodeId.slice(0, 40) : undefined,
        lastSeen: Date.now(),
      };
      ws.serializeAttachment(updatedPeer);
      this.broadcastPeers(ws);
      return;
    }

    if (parsed.type === 'doc:update' && parsed.patch && typeof parsed.patch === 'object') {
      if (!peer.canWrite) {
        ws.send(JSON.stringify({ type: 'error', message: 'Forbidden — read-only document access.' }));
        return;
      }
      const cleanPatch = peer.isUnlistedSession
        ? sanitizeUnlistedEditorPatch(parsed.patch as Record<string, unknown>)
        : filterAllowedWsPatch(parsed.patch as Record<string, unknown>);
      if (Object.keys(cleanPatch).length === 0) return;

      if (peer.isGuest && patchContainsInlineImageDataUrl(cleanPatch)) {
        ws.send(
          JSON.stringify({
            type: 'error',
            message: 'Unggah atau tempel gambar langsung mewajibkan login Auth0 SSO.',
          })
        );
        return;
      }

      const current = (await this.state.storage.get<Record<string, unknown>>('latest_doc')) ?? {};
      if (current.type === 'chat' && peer.chatAccess) {
        if (!peer.chatAccess.isFullRoomAccess) {
          delete cleanPatch.title;
        }
        if (cleanPatch.chatData) {
          cleanPatch.chatData = mergeChannelScopedChatUpdate(
            current.chatData as ChatData | undefined,
            cleanPatch.chatData as ChatData | undefined,
            peer.chatAccess
          );
        }
      }
      if (current.type === 'forms' && cleanPatch.formData && current.formData) {
        cleanPatch.formData = mergeFormDataPreservingResponses(
          current.formData as FormDataModel | undefined,
          cleanPatch.formData as FormDataModel | undefined
        );
      }
      const nextVersion = typeof current.version === 'number' ? current.version + 1 : 1;
      const updated: Record<string, unknown> = {
        ...current,
        ...cleanPatch,
        version: nextVersion,
        updatedAt: new Date().toISOString(),
      };
      await this.state.storage.put('latest_doc', updated);

      ws.send(JSON.stringify({ type: 'doc:ack', version: nextVersion, updatedAt: updated.updatedAt }));
      if (typeof updated.id === 'string' && typeof updated.type === 'string') {
        for (const sock of this.state.getWebSockets()) {
          if (sock !== ws) {
            const targetPeer = sock.deserializeAttachment() as AttachedPeer | null;
            try {
              sock.send(
                JSON.stringify({
                  type: 'doc:synced',
                  document: sanitizeDocForWsPeer(
                    updated,
                    Boolean(targetPeer?.canWrite),
                    targetPeer?.chatAccess,
                    targetPeer?.isUnlistedSession
                  ),
                  senderId: peer.clientId,
                })
              );
            } catch {
              // Socket closing
            }
          }
        }
      }
    }
  }

  webSocketClose(ws: CfWebSocket): void {
    const peer = ws.deserializeAttachment() as AttachedPeer | null;
    if (peer?.kind === 'cast') {
      this.broadcastCastPresence(ws);
      return;
    }
    this.broadcastPeers(ws);
  }

  webSocketError(ws: CfWebSocket): void {
    const peer = ws.deserializeAttachment() as AttachedPeer | null;
    try {
      ws.close(1011, 'Socket error');
    } catch {
      // Ignore already closed socket
    }
    if (peer?.kind === 'cast') {
      this.broadcastCastPresence(ws);
      return;
    }
    this.broadcastPeers(ws);
  }

  private async handleInternalCastRequest(request: Request, url: URL): Promise<Response> {
    if (url.pathname === '/__cast/pin' && request.method === 'POST') {
      const body = (await request.json()) as {
        sessionId?: string;
        pinCode?: string;
        presenterToken?: string;
        title?: string;
      };
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
      let pinCode = typeof body.pinCode === 'string' ? body.pinCode.replace(/\D/g, '') : '';
      const presenterToken = typeof body.presenterToken === 'string' ? body.presenterToken.trim() : '';
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
      if (!/^[a-zA-Z0-9_-]{8,64}$/.test(sessionId) || !/^[a-f0-9]{24,96}$/i.test(presenterToken)) {
        return doJson({ error: 'Invalid cast session payload.' }, 400);
      }
      if (!/^\d{6}$/.test(pinCode)) {
        const arr = new Uint32Array(1);
        crypto.getRandomValues(arr);
        pinCode = String(100000 + (arr[0] % 900000));
      }
      const now = Date.now();
      const existing = await this.state.storage.get<StoredCastPinEntry>(`castpin:${pinCode}`);
      if (existing && existing.sessionId !== sessionId && existing.expiresAt > now) {
        const arr = new Uint32Array(1);
        crypto.getRandomValues(arr);
        pinCode = String(100000 + (arr[0] % 900000));
      }
      const expiresAt = now + 4 * 60 * 60 * 1000;
      await this.state.storage.put(`castpin:${pinCode}`, {
        sessionId,
        pinCode,
        presenterToken,
        title,
        expiresAt,
      });
      return doJson({ ok: true, sessionId, pinCode, expiresAt });
    }

    if (url.pathname.startsWith('/__cast/pin/') && request.method === 'GET') {
      const pin = decodeURIComponent(url.pathname.slice('/__cast/pin/'.length)).replace(/\D/g, '');
      if (!/^\d{6}$/.test(pin)) {
        return doJson({ error: 'PIN harus berupa 6 digit angka.' }, 400);
      }
      const entry = await this.state.storage.get<StoredCastPinEntry>(`castpin:${pin}`);
      if (!entry || entry.expiresAt <= Date.now()) {
        if (entry) await this.state.storage.delete(`castpin:${pin}`);
        return doJson({ error: 'Sesi presentasi tidak ditemukan atau sudah berakhir.' }, 404);
      }
      return doJson({ ok: true, sessionId: entry.sessionId, title: entry.title });
    }

    if (url.pathname === '/__cast/register' && request.method === 'POST') {
      const body = (await request.json()) as { presenterToken?: string };
      const presenterToken = typeof body.presenterToken === 'string' ? body.presenterToken.trim() : '';
      if (!/^[a-f0-9]{24,96}$/i.test(presenterToken)) {
        return doJson({ error: 'Invalid presenter token.' }, 400);
      }
      const existingToken = await this.state.storage.get<string>('cast_presenter_token');
      if (existingToken && existingToken !== presenterToken) {
        return doJson({ error: 'Session ID already owned by another presenter.' }, 403);
      }
      await this.state.storage.put('cast_presenter_token', presenterToken);
      return doJson({ ok: true });
    }

    return doJson({ error: 'Internal cast route not found.' }, 404);
  }

  private async handleInternalFormDraftRequest(request: Request, url: URL): Promise<Response> {
    const docId = decodeURIComponent(url.pathname.slice('/__formdraft/'.length)).trim();
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(docId)) {
      return doJson({ error: 'Invalid form document ID.' }, 400);
    }
    const storageKey = `formdraft:${docId}`;

    if (request.method === 'GET') {
      const draft = (await this.state.storage.get<Record<string, unknown>>(storageKey)) || null;
      return doJson({ draft });
    }

    if (request.method === 'PUT') {
      const rawText = await request.text();
      if (rawText.length > 131_072) {
        return doJson({ error: 'Draft payload exceeds 128 KB limit.' }, 413);
      }
      try {
        const parsed = JSON.parse(rawText) as { draft?: Record<string, unknown> };
        if (!parsed.draft || typeof parsed.draft !== 'object' || Array.isArray(parsed.draft)) {
          return doJson({ error: 'Invalid draft payload.' }, 400);
        }
        await this.state.storage.put(storageKey, parsed.draft);
        return doJson({ ok: true, draft: parsed.draft });
      } catch {
        return doJson({ error: 'Invalid JSON payload.' }, 400);
      }
    }

    if (request.method === 'DELETE') {
      await this.state.storage.delete(storageKey);
      return doJson({ ok: true });
    }

    return doJson({ error: 'Method not allowed.' }, 405);
  }

  private async handleCastWebSocketUpgrade(request: Request, url: URL): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }
    const rawRole = (url.searchParams.get('role') || 'audience').trim();
    const castRole: 'presenter' | 'audience' | 'remote' =
      rawRole === 'presenter' || rawRole === 'remote' ? rawRole : 'audience';
    const token = (url.searchParams.get('token') || '').trim();

    const storedToken = await this.state.storage.get<string>('cast_presenter_token');
    if (castRole === 'presenter' || castRole === 'remote') {
      if (!/^[a-f0-9]{24,96}$/i.test(token)) {
        return doJson({ error: 'Valid presenter token is required.' }, 401);
      }
      if (storedToken && storedToken !== token) {
        return doJson({ error: 'Unauthorized presenter token.' }, 401);
      }
      if (!storedToken) {
        await this.state.storage.put('cast_presenter_token', token);
      }
    }

    const pairCtor = (
      globalThis as unknown as { WebSocketPair: new () => { 0: CfWebSocket; 1: CfWebSocket } }
    ).WebSocketPair;
    const pair = new pairCtor();
    const clientSocket = pair[0];
    const serverSocket = pair[1];

    const rawClientId = url.searchParams.get('clientId') || '';
    const clientId = /^[a-zA-Z0-9_-]{4,48}$/.test(rawClientId)
      ? rawClientId
      : `cp_${crypto.randomUUID().slice(0, 8)}`;

    for (const oldSock of this.state.getWebSockets(clientId)) {
      if (oldSock !== serverSocket) {
        try {
          oldSock.close(1000, 'Replaced by fresh cast connection');
        } catch {
          // Ignore
        }
      }
    }

    this.state.acceptWebSocket(serverSocket, [clientId]);
    const attachment: AttachedPeer = {
      kind: 'cast',
      clientId,
      sub: `cast:${clientId}`,
      name: castRole,
      email: '',
      color: '#2563EB',
      canWrite: castRole !== 'audience',
      castRole,
      connectedAt: Date.now(),
      lastSeen: Date.now(),
    };
    serverSocket.serializeAttachment(attachment);

    const deckSnapshot = await this.state.storage.get<Record<string, unknown>>('cast_deck_snapshot');
    const castState = await this.state.storage.get<Record<string, unknown>>('cast_state');
    if (deckSnapshot) {
      serverSocket.send(JSON.stringify({ type: 'deck:snapshot', deck: deckSnapshot }));
    }
    if (castState) {
      serverSocket.send(JSON.stringify({ type: 'state:full', state: castState }));
    }
    this.broadcastCastPresence();

    return new Response(null, {
      status: 101,
      // @ts-expect-error Cloudflare Workers ResponseInit webSocket field
      webSocket: clientSocket,
    });
  }

  private async handleCastWebSocketMessage(
    ws: CfWebSocket,
    peer: AttachedPeer,
    parsed: Record<string, unknown>
  ): Promise<void> {
    // Audience peers are strictly read-only
    if (peer.castRole === 'audience' || !peer.canWrite) return;

    const msgType = typeof parsed.type === 'string' ? parsed.type : '';
    const allowedControlTypes = new Set([
      'deck:snapshot',
      'state:full',
      'slide:change',
      'overlay:change',
      'laser:move',
      'ink:upsert',
      'ink:clear',
      'timer:sync',
      'cast:end',
    ]);
    if (!allowedControlTypes.has(msgType)) return;

    if (msgType === 'deck:snapshot' && parsed.deck && typeof parsed.deck === 'object') {
      await this.state.storage.put('cast_deck_snapshot', parsed.deck);
    } else if (msgType === 'state:full' && parsed.state && typeof parsed.state === 'object') {
      await this.state.storage.put('cast_state', parsed.state);
    } else if (msgType === 'slide:change' || msgType === 'overlay:change' || msgType === 'timer:sync') {
      const existing = (await this.state.storage.get<Record<string, unknown>>('cast_state')) || {};
      if (msgType === 'slide:change') {
        await this.state.storage.put('cast_state', {
          ...existing,
          slideIndex: typeof parsed.slideIndex === 'number' ? Math.max(0, Math.floor(parsed.slideIndex)) : existing.slideIndex ?? 0,
          direction: parsed.direction === -1 ? -1 : 1,
          animStep: typeof parsed.animStep === 'number' ? Math.max(0, Math.floor(parsed.animStep)) : 0,
        });
      } else if (msgType === 'overlay:change') {
        await this.state.storage.put('cast_state', {
          ...existing,
          screenOverlay:
            parsed.screenOverlay === 'black' || parsed.screenOverlay === 'white'
              ? parsed.screenOverlay
              : 'none',
        });
      } else if (msgType === 'timer:sync') {
        await this.state.storage.put('cast_state', {
          ...existing,
          timerSec: typeof parsed.timerSec === 'number' ? Math.max(0, Math.floor(parsed.timerSec)) : existing.timerSec ?? 0,
          timerRunning: typeof parsed.timerRunning === 'boolean' ? parsed.timerRunning : existing.timerRunning ?? true,
        });
      }
    }

    const relay = JSON.stringify({ ...parsed, senderId: peer.clientId });
    for (const sock of this.state.getWebSockets()) {
      if (sock === ws) continue;
      try {
        sock.send(relay);
      } catch {
        // Ignore closing socket
      }
    }
  }

  private broadcastCastPresence(exclude?: CfWebSocket): void {
    let audienceCount = 0;
    let remoteCount = 0;
    let presenterCount = 0;
    for (const sock of this.state.getWebSockets()) {
      if (exclude && sock === exclude) continue;
      const peer = sock.deserializeAttachment() as AttachedPeer | null;
      if (!peer || peer.kind !== 'cast') continue;
      if (peer.castRole === 'audience') audienceCount += 1;
      else if (peer.castRole === 'remote') remoteCount += 1;
      else presenterCount += 1;
    }
    const frame = JSON.stringify({
      type: 'cast:presence',
      presence: { audienceCount, remoteCount, presenterCount },
    });
    for (const sock of this.state.getWebSockets()) {
      if (exclude && sock === exclude) continue;
      try {
        sock.send(frame);
      } catch {
        // Ignore closing socket
      }
    }
  }

  private collectPeers(exclude?: CfWebSocket): CollaboratorPresence[] {
    const rawPeers: CollaboratorPresence[] = this.state
      .getWebSockets()
      .filter((s) => !exclude || s !== exclude)
      .map((s) => {
        try {
          return s.deserializeAttachment() as AttachedPeer | null;
        } catch {
          return null;
        }
      })
      .filter((p): p is AttachedPeer => Boolean(p && p.sub))
      .map(
        ({
          clientId,
          sub,
          name,
          email,
          color,
          role,
          connectedAt,
          lastSeen,
          activeCell,
          activeSlide,
          activeNodeId,
        }) => ({
          clientId,
          sub,
          name,
          email,
          color,
          role,
          connectedAt,
          lastSeen: lastSeen || connectedAt || Date.now(),
          activeCell,
          activeSlide,
          activeNodeId,
        })
      );

    return deduplicateCollaborators(rawPeers);
  }

  private broadcastPeers(exclude?: CfWebSocket): void {
    const payload = JSON.stringify({
      type: 'presence:list',
      collaborators: this.collectPeers(exclude),
    });
    for (const sock of this.state.getWebSockets()) {
      if (exclude && sock === exclude) continue;
      try {
        sock.send(payload);
      } catch {
        // Socket closing
      }
    }
  }
}
