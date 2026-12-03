import type {
  ChatMessageEventRecord,
  CowRevisionDeltaRecord,
  DeskDocument,
  ExportCategory,
  ExportHistoryEntry,
  UnifiedAuditLogEvent,
  UnifiedLogDomain,
  UnifiedLogStorageStats,
} from '../types/desk';
import { classifyExportFile } from './logExportEngine';

export const EXPORT_HISTORY_MAX_ITEMS = 100;
const EXPORT_HISTORY_STORAGE_PREFIX = 'vz_desk_pdf_export_history_v1';
const PENDING_LOG_QUEUE_PREFIX = 'vz_desk_pending_unified_logs_v2';

export function getExportHistoryStorageKey(userScope: string): string {
  const clean = (userScope || 'anon').trim() || 'anon';
  return clean === 'anon'
    ? EXPORT_HISTORY_STORAGE_PREFIX
    : `${EXPORT_HISTORY_STORAGE_PREFIX}:${clean}`;
}

export function getPendingLogQueueKey(userScope: string): string {
  const clean = (userScope || 'anon').trim() || 'anon';
  return clean === 'anon'
    ? PENDING_LOG_QUEUE_PREFIX
    : `${PENDING_LOG_QUEUE_PREFIX}:${clean}`;
}

function normalizeExportEntry(entry: ExportHistoryEntry): ExportHistoryEntry {
  const classified = classifyExportFile(entry.fileName, entry.mimeType);
  return {
    ...entry,
    category: entry.category || classified.category,
    format: entry.format || classified.format,
    sourceFeature: entry.sourceFeature || 'export',
  };
}

export function appendExportHistoryEntry(
  entries: ExportHistoryEntry[],
  incoming: Omit<ExportHistoryEntry, 'id' | 'exportedAt'> & {
    id?: string;
    exportedAt?: string;
  },
  maxItems = EXPORT_HISTORY_MAX_ITEMS
): ExportHistoryEntry[] {
  const classified = classifyExportFile(incoming.fileName, incoming.mimeType);
  const entry: ExportHistoryEntry = {
    ...incoming,
    category: incoming.category || classified.category,
    format: incoming.format || classified.format,
    sourceFeature: incoming.sourceFeature || 'export',
    id:
      incoming.id ||
      `exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    exportedAt: incoming.exportedAt || new Date().toISOString(),
  };
  return [entry, ...entries.filter((e) => e.id !== entry.id)].slice(0, maxItems);
}

export function removeExportHistoryEntry(
  entries: ExportHistoryEntry[],
  id: string
): ExportHistoryEntry[] {
  return entries.filter((e) => e.id !== id);
}

function stripOversizedSnapshot(entry: ExportHistoryEntry): ExportHistoryEntry {
  if (!entry.docSnapshot) return entry;
  try {
    const serialized = JSON.stringify(entry.docSnapshot);
    if (serialized.length > 180_000) {
      const { docSnapshot: _drop, ...rest } = entry;
      return rest;
    }
  } catch {
    const { docSnapshot: _drop, ...rest } = entry;
    return rest;
  }
  return entry;
}

export function loadExportHistory(userScope: string): ExportHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getExportHistoryStorageKey(userScope));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ExportHistoryEntry =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as ExportHistoryEntry).id === 'string' &&
          typeof (item as ExportHistoryEntry).fileName === 'string'
      )
      .map(normalizeExportEntry)
      .slice(0, EXPORT_HISTORY_MAX_ITEMS);
  } catch {
    return [];
  }
}

export function saveExportHistory(userScope: string, entries: ExportHistoryEntry[]): void {
  if (typeof window === 'undefined') return;
  const key = getExportHistoryStorageKey(userScope);
  const compact = entries.slice(0, EXPORT_HISTORY_MAX_ITEMS).map(stripOversizedSnapshot);
  try {
    window.localStorage.setItem(key, JSON.stringify(compact));
  } catch {
    try {
      const lite = compact.map(({ docSnapshot: _drop, ...rest }) => rest);
      window.localStorage.setItem(key, JSON.stringify(lite));
    } catch {
      // Ignore quota exhaustion
    }
  }
}

// --- Offline Write-Through Queue (flushes automatically to D1 / SQLite server when online) ---

export function loadPendingLogQueue(userScope: string): UnifiedAuditLogEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getPendingLogQueueKey(userScope));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is UnifiedAuditLogEvent =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as UnifiedAuditLogEvent).id === 'string' &&
          typeof (item as UnifiedAuditLogEvent).domain === 'string'
      )
      .slice(0, 120);
  } catch {
    return [];
  }
}

export function savePendingLogQueue(userScope: string, events: UnifiedAuditLogEvent[]): void {
  if (typeof window === 'undefined') return;
  const key = getPendingLogQueueKey(userScope);
  try {
    if (events.length === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(events.slice(0, 120)));
    }
  } catch {
    // Ignore quota exhaustion
  }
}

export function enqueuePendingLogEvent(
  queue: UnifiedAuditLogEvent[],
  event: UnifiedAuditLogEvent
): UnifiedAuditLogEvent[] {
  const stamped: UnifiedAuditLogEvent = { ...event, syncStatus: 'queued_offline' };
  return [stamped, ...queue.filter((e) => e.id !== stamped.id)].slice(0, 120);
}

/**
 * Merge server-persisted unified events with any pending offline-queued events.
 * Deduplicates by ID (preferring synced server record) and sorts newest-first.
 */
export function mergeUnifiedLogEvents(
  serverEvents: UnifiedAuditLogEvent[],
  queuedEvents: UnifiedAuditLogEvent[]
): UnifiedAuditLogEvent[] {
  const byId = new Map<string, UnifiedAuditLogEvent>();
  for (const q of queuedEvents) {
    byId.set(q.id, { ...q, syncStatus: 'queued_offline' });
  }
  for (const s of serverEvents) {
    byId.set(s.id, { ...s, syncStatus: 'synced' });
  }
  return Array.from(byId.values()).sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );
}

// --- Server-First Unified Log & CoW Revision API Client ---

export interface UnifiedLogsResponse {
  events: UnifiedAuditLogEvent[];
  stats: UnifiedLogStorageStats;
  hasMore: boolean;
  nextCursor: string | null;
}

export async function fetchUnifiedLogsFromServer(params: {
  authHeaders: Record<string, string>;
  domain?: 'all' | UnifiedLogDomain;
  category?: 'all' | ExportCategory;
  entityId?: string;
  q?: string;
  limit?: number;
  cursor?: string;
}): Promise<UnifiedLogsResponse | null> {
  const qs = new URLSearchParams();
  if (params.domain && params.domain !== 'all') qs.set('domain', params.domain);
  if (params.category && params.category !== 'all') qs.set('category', params.category);
  if (params.entityId) qs.set('entityId', params.entityId);
  if (params.q && params.q.trim()) qs.set('q', params.q.trim());
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.cursor) qs.set('cursor', params.cursor);

  const res = await fetch(`/api/logs/unified${qs.toString() ? `?${qs.toString()}` : ''}`, {
    headers: params.authHeaders,
  });
  if (!res.ok) return null;
  const data = (await res.json()) as UnifiedLogsResponse;
  if (!Array.isArray(data.events)) return null;
  return data;
}

export async function pushUnifiedLogEventsToServer(params: {
  authHeaders: Record<string, string>;
  events: Array<
    Partial<UnifiedAuditLogEvent> & {
      domain: UnifiedLogDomain;
      actionCode: string;
      title: string;
    }
  >;
}): Promise<{ syncedIds: string[]; events: UnifiedAuditLogEvent[] } | null> {
  if (params.events.length === 0) return { syncedIds: [], events: [] };
  const res = await fetch('/api/logs/events', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...params.authHeaders,
    },
    body: JSON.stringify({ events: params.events }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    syncedIds?: string[];
    events?: UnifiedAuditLogEvent[];
  };
  return {
    syncedIds: Array.isArray(data.syncedIds) ? data.syncedIds : [],
    events: Array.isArray(data.events) ? data.events : [],
  };
}

export interface DeleteUnifiedLogResult {
  deleted: boolean;
  deletedCowRevId?: string | null;
  affectedDocId?: string | null;
  stats?: UnifiedLogStorageStats;
}

export interface ClearUnifiedLogsResult {
  cleared: boolean;
  domain: UnifiedLogDomain | 'all';
  removed?: number;
  prunedRevisions?: number;
  prunedBlobs?: number;
  affectedDocIds?: string[];
  stats?: UnifiedLogStorageStats;
}

export async function deleteUnifiedLogEventOnServer(
  id: string,
  authHeaders: Record<string, string>,
  options?: { deleteCowDelta?: boolean }
): Promise<DeleteUnifiedLogResult | null> {
  const qs = options?.deleteCowDelta ? '?deleteCowDelta=true' : '';
  const res = await fetch(`/api/logs/events/${encodeURIComponent(id)}${qs}`, {
    method: 'DELETE',
    headers: authHeaders,
  });
  if (!res.ok) return null;
  try {
    return (await res.json()) as DeleteUnifiedLogResult;
  } catch {
    return { deleted: true };
  }
}

export async function clearExportLogsOnServer(
  authHeaders: Record<string, string>,
  domain: UnifiedLogDomain | 'all' = 'export',
  options?: { pruneCowDeltas?: boolean }
): Promise<ClearUnifiedLogsResult | null> {
  const qs = new URLSearchParams();
  qs.set('domain', domain);
  if (options?.pruneCowDeltas) qs.set('pruneCowDeltas', 'true');
  const res = await fetch(`/api/logs/events?${qs.toString()}`, {
    method: 'DELETE',
    headers: authHeaders,
  });
  if (!res.ok) return null;
  try {
    return (await res.json()) as ClearUnifiedLogsResult;
  } catch {
    return { cleared: true, domain };
  }
}

export interface DocumentCowRevisionsResponse {
  revisions: CowRevisionDeltaRecord[];
  storageMode: 'cow_btrfs' | 'append_only';
  stats: UnifiedLogStorageStats;
  totalCount?: number;
  hasMore?: boolean;
  nextCursor?: string | null;
}

export async function fetchDocumentCowRevisions(
  docId: string,
  authHeaders: Record<string, string>,
  options?: {
    limit?: number;
    cursor?: string;
    filter?: 'all' | 'snapshots' | 'archived';
  }
): Promise<DocumentCowRevisionsResponse | null> {
  const qs = new URLSearchParams();
  if (options?.limit) qs.set('limit', String(options.limit));
  if (options?.cursor) qs.set('cursor', options.cursor);
  if (options?.filter && options.filter !== 'all') qs.set('filter', options.filter);

  const res = await fetch(
    `/api/documents/${encodeURIComponent(docId)}/revisions${qs.toString() ? `?${qs.toString()}` : ''}`,
    {
      headers: authHeaders,
    }
  );
  if (!res.ok) return null;
  return (await res.json()) as DocumentCowRevisionsResponse;
}

export async function reconstructDocumentCowRevision(
  docId: string,
  revId: string,
  authHeaders: Record<string, string>
): Promise<{ revision: CowRevisionDeltaRecord; document: DeskDocument } | null> {
  const res = await fetch(
    `/api/documents/${encodeURIComponent(docId)}/revisions/${encodeURIComponent(revId)}/reconstruct`,
    { headers: authHeaders }
  );
  if (!res.ok) return null;
  return (await res.json()) as { revision: CowRevisionDeltaRecord; document: DeskDocument };
}

export async function fetchChatAppendLog(
  docId: string,
  authHeaders: Record<string, string>
): Promise<ChatMessageEventRecord[] | null> {
  const res = await fetch(`/api/documents/${encodeURIComponent(docId)}/chat-log`, {
    headers: authHeaders,
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { messages?: ChatMessageEventRecord[] };
  return Array.isArray(data.messages) ? data.messages : [];
}
