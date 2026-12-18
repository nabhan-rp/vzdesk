import type { PresentationData } from '../types/desk';

export const SLIDE_LOGICAL_WIDTH = 960;
export const SLIDE_LOGICAL_HEIGHT = 540;
export const SLIDE_ASPECT_RATIO = SLIDE_LOGICAL_WIDTH / SLIDE_LOGICAL_HEIGHT;

export type MobileSlideDisplayMode = 'fit16x9' | 'reading_card';
export type CastScreenOverlay = 'none' | 'black' | 'white';
export type CastPeerRole = 'presenter' | 'audience' | 'remote';

export interface CastInkPoint {
  x: number;
  y: number;
}

export interface CastInkStroke {
  id: string;
  color: string;
  width: number;
  opacity: number;
  points: CastInkPoint[];
}

export interface CastLaserPoint {
  x: number;
  y: number;
}

export interface PresentationCastDeckSnapshot {
  title: string;
  data: PresentationData;
  showSlideNumbers: boolean;
  updatedAt: number;
}

export interface PresentationCastState {
  slideIndex: number;
  direction: 1 | -1;
  animStep: number;
  screenOverlay: CastScreenOverlay;
  laserPos: CastLaserPoint | null;
  strokesBySlide: Record<number, CastInkStroke[]>;
  timerSec: number;
  timerRunning: boolean;
  updatedAt: number;
}

export interface CastPresenceSummary {
  audienceCount: number;
  remoteCount: number;
  presenterCount: number;
}

export type PresentationCastMessage =
  | {
      type: 'cast:hello';
      role: CastPeerRole;
      clientId: string;
    }
  | {
      type: 'cast:presence';
      presence: CastPresenceSummary;
    }
  | {
      type: 'deck:snapshot';
      deck: PresentationCastDeckSnapshot;
      senderId?: string;
    }
  | {
      type: 'state:full';
      state: PresentationCastState;
      senderId?: string;
    }
  | {
      type: 'slide:change';
      slideIndex: number;
      direction: 1 | -1;
      animStep: number;
      senderId?: string;
    }
  | {
      type: 'overlay:change';
      screenOverlay: CastScreenOverlay;
      senderId?: string;
    }
  | {
      type: 'laser:move';
      pos: CastLaserPoint | null;
      senderId?: string;
    }
  | {
      type: 'ink:upsert';
      slideIndex: number;
      stroke: CastInkStroke;
      senderId?: string;
    }
  | {
      type: 'ink:clear';
      slideIndex: number;
      senderId?: string;
    }
  | {
      type: 'timer:sync';
      timerSec: number;
      timerRunning: boolean;
      senderId?: string;
    }
  | {
      type: 'cast:end';
      senderId?: string;
    };

export const MOBILE_SLIDE_MODE_STORAGE_KEY = 'vzdesk_present_mobile_mode';
const SESSION_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const PIN_CODE_RE = /^\d{6}$/;
const PRESENTER_TOKEN_RE = /^[a-f0-9]{24,96}$/i;
const MAX_STROKES_PER_SLIDE = 120;
const MAX_POINTS_PER_STROKE = 400;

export function createInitialCastState(initialSlideIndex = 0): PresentationCastState {
  return {
    slideIndex: Math.max(0, Math.floor(initialSlideIndex)),
    direction: 1,
    animStep: 0,
    screenOverlay: 'none',
    laserPos: null,
    strokesBySlide: {},
    timerSec: 0,
    timerRunning: true,
    updatedAt: Date.now(),
  };
}

/**
 * Computes the exact largest 16:9 box dimensions and uniform scale factor
 * that fit completely inside (availWidth x availHeight) with zero clipping.
 */
export function computeFitted16x9Box(
  availWidth: number,
  availHeight: number
): { width: number; height: number; scale: number } {
  const safeW = Number.isFinite(availWidth) && availWidth > 0 ? availWidth : SLIDE_LOGICAL_WIDTH;
  const safeH = Number.isFinite(availHeight) && availHeight > 0 ? availHeight : SLIDE_LOGICAL_HEIGHT;
  const widthFromHeight = safeH * SLIDE_ASPECT_RATIO;
  const width = Math.min(safeW, widthFromHeight);
  const height = width / SLIDE_ASPECT_RATIO;
  const scale = width / SLIDE_LOGICAL_WIDTH;
  return {
    width: Math.max(1, width),
    height: Math.max(1, height),
    scale: Math.max(0.05, scale),
  };
}

export function getSavedMobileSlideMode(): MobileSlideDisplayMode {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'fit16x9';
    const raw = window.localStorage.getItem(MOBILE_SLIDE_MODE_STORAGE_KEY);
    return raw === 'reading_card' ? 'reading_card' : 'fit16x9';
  } catch {
    return 'fit16x9';
  }
}

export function saveMobileSlideMode(mode: MobileSlideDisplayMode): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      MOBILE_SLIDE_MODE_STORAGE_KEY,
      mode === 'reading_card' ? 'reading_card' : 'fit16x9'
    );
  } catch {
    // Ignore restricted storage environments
  }
}

export function sanitizeCastSessionId(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return SESSION_ID_RE.test(trimmed) ? trimmed : null;
}

export function sanitizeCastPin(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');
  return PIN_CODE_RE.test(digits) ? digits : null;
}

export function sanitizePresenterToken(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return PRESENTER_TOKEN_RE.test(trimmed) ? trimmed : null;
}

function randomHexBytes(byteLength: number): string {
  const arr = new Uint8Array(byteLength);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i += 1) {
      arr[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateCastPinCode(): string {
  const arr = new Uint32Array(1);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(100000 + Math.floor(Math.random() * 900000));
}

export function createCastSessionCredentials(): {
  sessionId: string;
  pinCode: string;
  presenterToken: string;
} {
  return {
    sessionId: `cst_${randomHexBytes(10)}`,
    pinCode: generateCastPinCode(),
    presenterToken: randomHexBytes(20),
  };
}

export function clampNormalizedCoord(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Number(value.toFixed(2))));
}

export function sanitizeInkStroke(stroke: CastInkStroke): CastInkStroke | null {
  if (!stroke || typeof stroke.id !== 'string' || stroke.id.length < 2 || stroke.id.length > 80) {
    return null;
  }
  if (!Array.isArray(stroke.points) || stroke.points.length === 0) {
    return null;
  }
  const color =
    typeof stroke.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(stroke.color)
      ? stroke.color
      : '#EF4444';
  const width = Number.isFinite(stroke.width) ? Math.max(0.2, Math.min(6, stroke.width)) : 0.65;
  const opacity = Number.isFinite(stroke.opacity) ? Math.max(0.1, Math.min(1, stroke.opacity)) : 1;
  const safePoints: CastInkPoint[] = [];
  const limit = Math.min(stroke.points.length, MAX_POINTS_PER_STROKE);
  for (let i = 0; i < limit; i += 1) {
    const pt = stroke.points[i];
    if (pt && typeof pt.x === 'number' && typeof pt.y === 'number') {
      safePoints.push({
        x: clampNormalizedCoord(pt.x),
        y: clampNormalizedCoord(pt.y),
      });
    }
  }
  if (safePoints.length === 0) return null;
  return {
    id: stroke.id,
    color,
    width,
    opacity,
    points: safePoints,
  };
}

/**
 * Pure, deterministic state reducer for Cast synchronization messages.
 * Guarantees idempotency for ink strokes (keyed by stroke.id) and bounded bounds.
 */
export function applyCastMessageToState(
  prev: PresentationCastState,
  msg: PresentationCastMessage,
  maxSlideCount?: number
): PresentationCastState {
  const clampSlide = (idx: number): number => {
    const safe = Number.isFinite(idx) ? Math.max(0, Math.floor(idx)) : 0;
    if (typeof maxSlideCount === 'number' && maxSlideCount > 0) {
      return Math.min(maxSlideCount - 1, safe);
    }
    return safe;
  };

  switch (msg.type) {
    case 'state:full': {
      const incoming = msg.state;
      if (!incoming) return prev;
      const sanitizedStrokes: Record<number, CastInkStroke[]> = {};
      if (incoming.strokesBySlide && typeof incoming.strokesBySlide === 'object') {
        for (const [k, list] of Object.entries(incoming.strokesBySlide)) {
          const slideIdx = Number(k);
          if (!Number.isInteger(slideIdx) || slideIdx < 0 || !Array.isArray(list)) continue;
          const cleanList: CastInkStroke[] = [];
          for (const st of list.slice(0, MAX_STROKES_PER_SLIDE)) {
            const clean = sanitizeInkStroke(st);
            if (clean) cleanList.push(clean);
          }
          if (cleanList.length > 0) sanitizedStrokes[slideIdx] = cleanList;
        }
      }
      const nextOverlay: CastScreenOverlay =
        incoming.screenOverlay === 'black' || incoming.screenOverlay === 'white'
          ? incoming.screenOverlay
          : 'none';
      const nextLaser =
        incoming.laserPos &&
        typeof incoming.laserPos.x === 'number' &&
        typeof incoming.laserPos.y === 'number'
          ? {
              x: clampNormalizedCoord(incoming.laserPos.x),
              y: clampNormalizedCoord(incoming.laserPos.y),
            }
          : null;
      return {
        slideIndex: clampSlide(incoming.slideIndex),
        direction: incoming.direction === -1 ? -1 : 1,
        animStep: Number.isFinite(incoming.animStep) ? Math.max(0, Math.floor(incoming.animStep)) : 0,
        screenOverlay: nextOverlay,
        laserPos: nextLaser,
        strokesBySlide: sanitizedStrokes,
        timerSec: Number.isFinite(incoming.timerSec) ? Math.max(0, Math.floor(incoming.timerSec)) : prev.timerSec,
        timerRunning: typeof incoming.timerRunning === 'boolean' ? incoming.timerRunning : prev.timerRunning,
        updatedAt: Date.now(),
      };
    }

    case 'slide:change': {
      return {
        ...prev,
        slideIndex: clampSlide(msg.slideIndex),
        direction: msg.direction === -1 ? -1 : 1,
        animStep: Number.isFinite(msg.animStep) ? Math.max(0, Math.floor(msg.animStep)) : 0,
        updatedAt: Date.now(),
      };
    }

    case 'overlay:change': {
      const nextOverlay: CastScreenOverlay =
        msg.screenOverlay === 'black' || msg.screenOverlay === 'white' ? msg.screenOverlay : 'none';
      return {
        ...prev,
        screenOverlay: nextOverlay,
        updatedAt: Date.now(),
      };
    }

    case 'laser:move': {
      const nextLaser =
        msg.pos && typeof msg.pos.x === 'number' && typeof msg.pos.y === 'number'
          ? { x: clampNormalizedCoord(msg.pos.x), y: clampNormalizedCoord(msg.pos.y) }
          : null;
      return {
        ...prev,
        laserPos: nextLaser,
        updatedAt: Date.now(),
      };
    }

    case 'ink:upsert': {
      const targetSlide = clampSlide(msg.slideIndex);
      const cleanStroke = sanitizeInkStroke(msg.stroke);
      if (!cleanStroke) return prev;
      const existing = prev.strokesBySlide[targetSlide] || [];
      const idx = existing.findIndex((s) => s.id === cleanStroke.id);
      let nextList: CastInkStroke[];
      if (idx >= 0) {
        nextList = [...existing];
        nextList[idx] = cleanStroke;
      } else {
        nextList = [...existing, cleanStroke].slice(-MAX_STROKES_PER_SLIDE);
      }
      return {
        ...prev,
        strokesBySlide: {
          ...prev.strokesBySlide,
          [targetSlide]: nextList,
        },
        updatedAt: Date.now(),
      };
    }

    case 'ink:clear': {
      const targetSlide = clampSlide(msg.slideIndex);
      if (!prev.strokesBySlide[targetSlide]?.length) return prev;
      const nextMap = { ...prev.strokesBySlide };
      delete nextMap[targetSlide];
      return {
        ...prev,
        strokesBySlide: nextMap,
        updatedAt: Date.now(),
      };
    }

    case 'timer:sync': {
      return {
        ...prev,
        timerSec: Number.isFinite(msg.timerSec) ? Math.max(0, Math.floor(msg.timerSec)) : prev.timerSec,
        timerRunning: typeof msg.timerRunning === 'boolean' ? msg.timerRunning : prev.timerRunning,
        updatedAt: Date.now(),
      };
    }

    default:
      return prev;
  }
}

export function buildAudienceStageUrl(sessionId: string, origin?: string): string {
  const base =
    origin ||
    (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  return `${base}/present-stage?cast=${encodeURIComponent(sessionId)}`;
}

export function buildRemoteConsoleUrl(
  sessionId: string,
  presenterToken: string,
  origin?: string
): string {
  const base =
    origin ||
    (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  return `${base}/present-remote?cast=${encodeURIComponent(sessionId)}&token=${encodeURIComponent(presenterToken)}`;
}

export function isPresentationApiSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as unknown as { PresentationRequest?: unknown }).PresentationRequest === 'function';
}

export interface WirelessCastHandle {
  close: () => void;
  state: string;
}

export async function startWirelessPresentationCast(
  audienceUrl: string
): Promise<{ ok: true; handle: WirelessCastHandle } | { ok: false; reason: string }> {
  if (!isPresentationApiSupported()) {
    return {
      ok: false,
      reason: 'Browser ini belum mendukung Web Presentation Cast nirkabel.',
    };
  }
  try {
    const PresentationRequestCtor = (
      window as unknown as {
        PresentationRequest: new (urls: string[]) => {
          start: () => Promise<{
            state: string;
            terminate?: () => void;
            close?: () => void;
          }>;
        };
      }
    ).PresentationRequest;
    const req = new PresentationRequestCtor([audienceUrl]);
    const conn = await req.start();
    return {
      ok: true,
      handle: {
        state: conn.state || 'connected',
        close: () => {
          try {
            if (typeof conn.terminate === 'function') conn.terminate();
            else if (typeof conn.close === 'function') conn.close();
          } catch {
            // Ignore close error
          }
        },
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, reason: message || 'Cast dibatalkan atau tidak ada perangkat layar nirkabel.' };
  }
}

export async function registerCastSessionPin(params: {
  sessionId: string;
  pinCode: string;
  presenterToken: string;
  title?: string;
}): Promise<{ ok: boolean; pinCode?: string }> {
  try {
    const res = await fetch('/api/present-cast/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: params.sessionId,
        pinCode: params.pinCode,
        presenterToken: params.presenterToken,
        title: (params.title || '').slice(0, 120),
      }),
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as { ok?: boolean; pinCode?: string };
    return { ok: Boolean(data.ok), pinCode: data.pinCode || params.pinCode };
  } catch {
    return { ok: false };
  }
}

export async function resolveCastSessionByPin(
  pinCode: string
): Promise<{ ok: true; sessionId: string; title?: string } | { ok: false; error: string }> {
  const cleanPin = sanitizeCastPin(pinCode);
  if (!cleanPin) {
    return { ok: false, error: 'PIN harus berupa 6 digit angka.' };
  }
  try {
    const res = await fetch(`/api/present-cast/sessions/${encodeURIComponent(cleanPin)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const data = (await res.json()) as { sessionId?: string; title?: string; error?: string };
    if (!res.ok || !data.sessionId) {
      return { ok: false, error: data.error || 'Sesi presentasi tidak ditemukan atau sudah berakhir.' };
    }
    return { ok: true, sessionId: data.sessionId, title: data.title };
  } catch {
    return { ok: false, error: 'Gagal menghubungi server sesi presentasi.' };
  }
}

export interface CastTransportCallbacks {
  onMessage: (msg: PresentationCastMessage) => void;
  onConnectionChange?: (status: 'connecting' | 'connected' | 'local_only' | 'disconnected') => void;
  onPresenceChange?: (presence: CastPresenceSummary) => void;
}

/**
 * Dual-Layer Real-Time Presentation Cast Transport:
 *  1) BroadcastChannel (`vz_present_cast:<sessionId>`) for ultra-low-latency (<5ms)
 *     same-browser Screen 1 <-> Screen 2 sync (works even offline!).
 *  2) WebSocket (`/ws/present-cast`) for cross-device Cast, Smart TV/Projector PIN join,
 *     and Mobile Remote Control (`/present-remote`).
 */
export class PresentationCastTransport {
  readonly sessionId: string;
  readonly role: CastPeerRole;
  readonly clientId: string;
  private readonly presenterToken?: string;
  private readonly callbacks: CastTransportCallbacks;
  private bc: BroadcastChannel | null = null;
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;
  private wsConnected = false;
  private localPeers = new Map<string, CastPeerRole>();
  private wsPresence: CastPresenceSummary = { audienceCount: 0, remoteCount: 0, presenterCount: 0 };

  constructor(options: {
    sessionId: string;
    role: CastPeerRole;
    presenterToken?: string;
    callbacks: CastTransportCallbacks;
  }) {
    this.sessionId = options.sessionId;
    this.role = options.role;
    this.presenterToken = options.presenterToken;
    this.callbacks = options.callbacks;
    this.clientId = `cp_${randomHexBytes(6)}`;
  }

  connect(): void {
    if (this.destroyed) return;
    this.setupBroadcastChannel();
    this.connectWebSocket();
  }

  private emitCombinedPresence(): void {
    let localAudience = 0;
    let localRemote = 0;
    let localPresenter = 0;
    for (const r of this.localPeers.values()) {
      if (r === 'audience') localAudience += 1;
      else if (r === 'remote') localRemote += 1;
      else if (r === 'presenter') localPresenter += 1;
    }
    this.callbacks.onPresenceChange?.({
      audienceCount: Math.max(this.wsPresence.audienceCount, localAudience),
      remoteCount: Math.max(this.wsPresence.remoteCount, localRemote),
      presenterCount: Math.max(this.wsPresence.presenterCount, localPresenter),
    });
  }

  private setupBroadcastChannel(): void {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    try {
      this.bc = new BroadcastChannel(`vz_present_cast:${this.sessionId}`);
      this.bc.onmessage = (ev: MessageEvent) => {
        const payload = ev.data as (PresentationCastMessage & { _clientId?: string }) | null;
        if (!payload || typeof payload !== 'object' || payload._clientId === this.clientId) return;
        if (payload.type === 'cast:hello') {
          this.localPeers.set(payload.clientId, payload.role);
          this.emitCombinedPresence();
          this.callbacks.onMessage(payload);
          return;
        }
        if (payload.type === 'cast:end') {
          if (payload.senderId) this.localPeers.delete(payload.senderId);
          this.emitCombinedPresence();
        }
        this.callbacks.onMessage(payload);
      };
      this.bc.postMessage({
        type: 'cast:hello',
        role: this.role,
        clientId: this.clientId,
        _clientId: this.clientId,
      });
    } catch {
      this.bc = null;
    }
  }

  private connectWebSocket(): void {
    if (this.destroyed || typeof window === 'undefined') return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const params = new URLSearchParams({
      sessionId: this.sessionId,
      role: this.role,
      clientId: this.clientId,
    });
    if (this.presenterToken && (this.role === 'presenter' || this.role === 'remote')) {
      params.set('token', this.presenterToken);
    }
    const wsUrl = `${protocol}//${window.location.host}/ws/present-cast?${params.toString()}`;
    this.callbacks.onConnectionChange?.('connecting');

    try {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onopen = () => {
        if (this.destroyed) {
          ws.close();
          return;
        }
        this.wsConnected = true;
        this.callbacks.onConnectionChange?.('connected');
      };

      ws.onmessage = (ev: MessageEvent) => {
        if (typeof ev.data !== 'string') return;
        try {
          const msg = JSON.parse(ev.data) as PresentationCastMessage;
          if (!msg || typeof msg.type !== 'string') return;
          if ('senderId' in msg && msg.senderId === this.clientId) return;
          if (msg.type === 'cast:presence' && msg.presence) {
            this.wsPresence = msg.presence;
            this.emitCombinedPresence();
            return;
          }
          this.callbacks.onMessage(msg);
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        this.wsConnected = false;
        this.ws = null;
        if (this.destroyed) return;
        this.callbacks.onConnectionChange?.(this.bc ? 'local_only' : 'disconnected');
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => {
          if (!this.destroyed) this.connectWebSocket();
        }, 2500);
      };

      ws.onerror = () => {
        // Handled cleanly by onclose fallback to local BroadcastChannel
      };
    } catch {
      this.callbacks.onConnectionChange?.(this.bc ? 'local_only' : 'disconnected');
    }
  }

  send(msg: PresentationCastMessage): void {
    if (this.destroyed) return;
    const stamped = { ...msg, senderId: this.clientId };
    if (this.bc) {
      try {
        this.bc.postMessage({ ...stamped, _clientId: this.clientId });
      } catch {
        // Ignore closed channel
      }
    }
    if (this.ws && this.wsConnected && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(stamped));
      } catch {
        // Ignore transient write error
      }
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.bc) {
      try {
        this.bc.postMessage({
          type: 'cast:end',
          senderId: this.clientId,
          _clientId: this.clientId,
        });
        this.bc.close();
      } catch {
        // Ignore
      }
      this.bc = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'Client closed cast session');
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.wsConnected = false;
  }
}
