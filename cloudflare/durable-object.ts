// Cloudflare Durable Object for VZ Desk (`DeskRoomDO`)
// 1. Real-Time Collaboration & VZ Chat via WebSocket Hibernation API (0 GB-s idle cost).
// 2. Internal SQLite-backed Document Store fallback when D1 (`DESK_DB`) is not yet bound.
import { createSeedDocuments } from '../src/data/seedDocuments';
import type { DeskDocument } from '../src/types/desk';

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
  clientId: string;
  name: string;
  email: string;
  color: string;
  activeCell?: string;
  activeSlide?: number;
  activeNodeId?: string;
}

function doJson(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export class DeskRoomDO {
  private readonly state: CfDurableObjectState;

  constructor(state: CfDurableObjectState) {
    this.state = state;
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

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Strictly internal Worker-to-DO SQLite document store fallback
    if (url.pathname.startsWith('/__store/')) {
      return this.handleInternalStoreRequest(request, url);
    }

    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    // Standard Cloudflare Worker WebSocketPair global
    const pairCtor = (
      globalThis as unknown as { WebSocketPair: new () => { 0: CfWebSocket; 1: CfWebSocket } }
    ).WebSocketPair;
    const pair = new pairCtor();
    const clientSocket = pair[0];
    const serverSocket = pair[1];

    const clientId = url.searchParams.get('clientId') || crypto.randomUUID().slice(0, 8);
    const name = (url.searchParams.get('name') || 'Collaborator').slice(0, 60);
    const email = (url.searchParams.get('email') || 'member@vz.gay').slice(0, 120);
    const color = url.searchParams.get('color') || '#2563EB';

    this.state.acceptWebSocket(serverSocket, [clientId]);
    const attachment: AttachedPeer = { clientId, name, email, color };
    serverSocket.serializeAttachment(attachment);

    const latestDoc = await this.state.storage.get<Record<string, unknown>>('latest_doc');
    const hasCompleteDoc = Boolean(latestDoc && typeof latestDoc.id === 'string' && typeof latestDoc.type === 'string');

    serverSocket.send(
      JSON.stringify({
        type: 'doc:init',
        document: hasCompleteDoc ? latestDoc : null,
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
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(message) as Record<string, unknown>;
    } catch {
      return;
    }

    const peer = (ws.deserializeAttachment() as AttachedPeer | null) ?? {
      clientId: 'unknown',
      name: 'Collaborator',
      email: 'member@vz.gay',
      color: '#2563EB',
    };

    if (parsed.type === 'room:join') {
      const user = (parsed.user as Record<string, unknown> | undefined) ?? {};
      const updatedPeer: AttachedPeer = {
        ...peer,
        clientId: typeof parsed.clientId === 'string' && parsed.clientId ? parsed.clientId.slice(0, 64) : peer.clientId,
        name: typeof user.name === 'string' && user.name.trim() ? user.name.trim().slice(0, 60) : peer.name,
        email: typeof user.email === 'string' && user.email.trim() ? user.email.trim().slice(0, 120) : peer.email,
        color: typeof user.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(user.color) ? user.color : peer.color,
      };
      ws.serializeAttachment(updatedPeer);
      this.broadcastPeers();
      return;
    }

    if (parsed.type === 'presence:update') {
      const updatedPeer: AttachedPeer = {
        ...peer,
        activeCell: typeof parsed.activeCell === 'string' ? parsed.activeCell.slice(0, 10) : undefined,
        activeSlide: typeof parsed.activeSlide === 'number' ? parsed.activeSlide : undefined,
        activeNodeId: typeof parsed.activeNodeId === 'string' ? parsed.activeNodeId.slice(0, 40) : undefined,
      };
      ws.serializeAttachment(updatedPeer);
      this.broadcastPeers(ws);
      return;
    }

    if (parsed.type === 'doc:update' && parsed.patch && typeof parsed.patch === 'object') {
      const current = (await this.state.storage.get<Record<string, unknown>>('latest_doc')) ?? {};
      const nextVersion = typeof current.version === 'number' ? current.version + 1 : 1;
      const updated: Record<string, unknown> = {
        ...current,
        ...(parsed.patch as Record<string, unknown>),
        version: nextVersion,
        updatedAt: new Date().toISOString(),
      };
      await this.state.storage.put('latest_doc', updated);

      ws.send(JSON.stringify({ type: 'doc:ack', version: nextVersion, updatedAt: updated.updatedAt }));
      if (typeof updated.id === 'string' && typeof updated.type === 'string') {
        const payload = JSON.stringify({ type: 'doc:synced', document: updated, senderId: peer.clientId });
        for (const sock of this.state.getWebSockets()) {
          if (sock !== ws) {
            sock.send(payload);
          }
        }
      }
    }
  }

  webSocketClose(ws: CfWebSocket): void {
    this.broadcastPeers(ws);
  }

  private collectPeers(): AttachedPeer[] {
    return this.state
      .getWebSockets()
      .map((s) => s.deserializeAttachment() as AttachedPeer | null)
      .filter((p): p is AttachedPeer => Boolean(p));
  }

  private broadcastPeers(exclude?: CfWebSocket): void {
    const payload = JSON.stringify({
      type: 'presence:list',
      collaborators: this.collectPeers(),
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
