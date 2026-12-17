import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AuthUser,
  CollaboratorPresence,
  DeskDocument,
  DocumentActivityEntry,
} from '../types/desk';

export type RealtimeStatus = 'connected' | 'connecting' | 'offline';

interface UseRealtimeRoomOptions {
  docId: string | null;
  user: AuthUser | null;
  bearerToken?: string | null;
  getAuth0AccessToken?: () => Promise<string | null>;
  shareToken?: string | null;
  guestName?: string | null;
  onRemoteSync: (doc: DeskDocument) => void;
  onAck?: (version: number, updatedAt: string, activityLog?: DocumentActivityEntry[]) => void;
}

export function useRealtimeRoom({
  docId,
  user,
  bearerToken,
  getAuth0AccessToken,
  shareToken,
  guestName,
  onRemoteSync,
  onAck,
}: UseRealtimeRoomOptions) {
  const [status, setStatus] = useState<RealtimeStatus>('offline');
  const [collaborators, setCollaborators] = useState<CollaboratorPresence[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const clientIdRef = useRef<string>(`cli_${Math.random().toString(36).slice(2, 10)}`);
  const reconnectTimerRef = useRef<number | null>(null);
  const attemptsRef = useRef(0);
  const callbacksRef = useRef({ onRemoteSync, onAck, getAuth0AccessToken });
  callbacksRef.current = { onRemoteSync, onAck, getAuth0AccessToken };
  const tokenRef = useRef<string | null>(bearerToken ?? null);
  tokenRef.current = bearerToken ?? null;

  useEffect(() => {
    const canJoinViaShareToken = Boolean(shareToken && (user || (guestName && guestName.trim().length > 0)));
    if (!docId || (!user && !canJoinViaShareToken)) {
      setStatus('offline');
      setCollaborators([]);
      return;
    }

    let disposed = false;

    const connect = async () => {
      if (disposed) return;
      setStatus('connecting');

      const token =
        tokenRef.current ||
        (callbacksRef.current.getAuth0AccessToken
          ? await callbacksRef.current.getAuth0AccessToken()
          : null);
      if (disposed) return;
      if (!user && !shareToken) {
        setStatus('offline');
        return;
      }

      let ticket = '';
      try {
        const ticketUrl = shareToken
          ? `/api/public/unlisted/${encodeURIComponent(shareToken)}/realtime-ticket`
          : '/api/realtime/ticket';
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;
        const ticketRes = await fetch(ticketUrl, {
          method: 'POST',
          credentials: 'include',
          headers,
          body: JSON.stringify(
            shareToken
              ? { guestName: guestName || user?.name || '', color: user?.color || '#10B981' }
              : { docId, color: user?.color || '#2563EB' }
          ),
        });
        if (!ticketRes.ok) {
          if (disposed) return;
          setStatus('offline');
          if (ticketRes.status !== 401 && ticketRes.status !== 403 && ticketRes.status !== 404) {
            const delay = Math.min(10000, 1500 * Math.pow(2, attemptsRef.current));
            attemptsRef.current += 1;
            reconnectTimerRef.current = window.setTimeout(() => {
              void connect();
            }, delay);
          }
          return;
        }
        const ticketData = (await ticketRes.json()) as { ticket?: string };
        ticket = typeof ticketData.ticket === 'string' ? ticketData.ticket : '';
      } catch {
        if (disposed) return;
        setStatus('offline');
        const delay = Math.min(10000, 1500 * Math.pow(2, attemptsRef.current));
        attemptsRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(() => {
          void connect();
        }, delay);
        return;
      }

      if (disposed || !ticket) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const qs = new URLSearchParams({
        docId,
        clientId: clientIdRef.current,
        ticket,
      });
      const wsUrl = `${protocol}//${window.location.host}/ws?${qs.toString()}`;

      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (disposed) {
            ws.close();
            return;
          }
          attemptsRef.current = 0;
          setStatus('connected');
          ws.send(
            JSON.stringify({
              type: 'room:join',
              docId,
              clientId: clientIdRef.current,
              user: {
                color: user?.color || '#10B981',
              },
            })
          );
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
            if (msg.type === 'doc:init') {
              if (Array.isArray(msg.collaborators)) {
                setCollaborators(msg.collaborators as CollaboratorPresence[]);
              }
              if (msg.document && typeof msg.document === 'object') {
                callbacksRef.current.onRemoteSync(msg.document as DeskDocument);
              }
            } else if (msg.type === 'presence:list' && Array.isArray(msg.collaborators)) {
              setCollaborators(msg.collaborators as CollaboratorPresence[]);
            } else if (msg.type === 'doc:synced' && msg.document && typeof msg.document === 'object') {
              if (msg.senderId !== clientIdRef.current) {
                callbacksRef.current.onRemoteSync(msg.document as DeskDocument);
              }
            } else if (
              msg.type === 'doc:ack' &&
              typeof msg.version === 'number' &&
              typeof msg.updatedAt === 'string'
            ) {
              const activityLog = Array.isArray(msg.activityLog)
                ? (msg.activityLog as DocumentActivityEntry[])
                : undefined;
              callbacksRef.current.onAck?.(msg.version, msg.updatedAt, activityLog);
            }
          } catch {
            // Ignore malformed socket frames
          }
        };

        ws.onclose = () => {
          wsRef.current = null;
          if (disposed) return;
          setStatus('offline');
          const delay = Math.min(8000, 1000 * Math.pow(2, attemptsRef.current));
          attemptsRef.current += 1;
          reconnectTimerRef.current = window.setTimeout(() => {
            void connect();
          }, delay);
        };

        ws.onerror = () => {
          // Handled via onclose
        };
      } catch {
        setStatus('offline');
      }
    };

    void connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [docId, user?.sub, user?.color, bearerToken, shareToken, guestName]);

  const sendPatch = useCallback((patch: Partial<DeskDocument>): boolean => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'doc:update', patch }));
      return true;
    }
    return false;
  }, []);

  const sendPresence = useCallback(
    (meta: { activeCell?: string; activeSlide?: number; activeNodeId?: string; cursorLine?: number }) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'presence:update', ...meta }));
      }
    },
    []
  );

  return {
    status,
    collaborators,
    clientId: clientIdRef.current,
    sendPatch,
    sendPresence,
  };
}
