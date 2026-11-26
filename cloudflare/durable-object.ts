// Cloudflare Durable Object for Real-Time Collaboration on desk.vz.gay
// Uses Cloudflare's WebSocket Hibernation API so idle rooms cost zero compute duration.
// Deploy as a companion Worker (`vz-desk-realtime`) bound to Pages via `DESK_ROOMS`.

export interface CfWebSocket {
  send(message: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
}

export interface CfDurableObjectStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put<T = unknown>(key: string, value: T): Promise<void>;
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

export class DeskRoomDO {
  private readonly state: CfDurableObjectState;

  constructor(state: CfDurableObjectState) {
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    // Standard Cloudflare Worker WebSocketPair global
    const pairCtor = (globalThis as unknown as { WebSocketPair: new () => { 0: CfWebSocket; 1: CfWebSocket } }).WebSocketPair;
    const pair = new pairCtor();
    const clientSocket = pair[0];
    const serverSocket = pair[1];

    const url = new URL(request.url);
    const clientId = url.searchParams.get('clientId') || crypto.randomUUID().slice(0, 8);
    const name = (url.searchParams.get('name') || 'Collaborator').slice(0, 60);
    const email = (url.searchParams.get('email') || 'member@vz.gay').slice(0, 120);
    const color = url.searchParams.get('color') || '#2563EB';

    this.state.acceptWebSocket(serverSocket, [clientId]);
    const attachment: AttachedPeer = { clientId, name, email, color };
    serverSocket.serializeAttachment(attachment);

    const latestDoc = await this.state.storage.get<Record<string, unknown>>('latest_doc');
    serverSocket.send(
      JSON.stringify({
        type: 'doc:init',
        document: latestDoc ?? null,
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
      name: 'Guest',
      email: 'guest@vz.gay',
      color: '#2563EB',
    };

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
      const updated = {
        ...current,
        ...(parsed.patch as Record<string, unknown>),
        version: nextVersion,
        updatedAt: new Date().toISOString(),
      };
      await this.state.storage.put('latest_doc', updated);

      ws.send(JSON.stringify({ type: 'doc:ack', version: nextVersion, updatedAt: updated.updatedAt }));
      const payload = JSON.stringify({ type: 'doc:synced', document: updated, senderId: peer.clientId });
      for (const sock of this.state.getWebSockets()) {
        if (sock !== ws) {
          sock.send(payload);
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
