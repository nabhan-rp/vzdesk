/**
 * Shared client-side store & 14-day Recycle Bin helper for VZ Desk AI Conversations.
 * Keeps `AiThinkPanel` (Aktif / Sampah tabs) and `RecycleBinView` (Percakapan AI tab)
 * synchronized in real time via custom window event `vz:ai-threads-updated`, while
 * mirroring every mutation to the isolated Cloudflare D1 database `vzdesk_ai_db` (`DB_AI`).
 */
import {
  resolveAuthorizedAiModel,
  type AiChatThread,
} from './aiReasoningEngine';
import { RECYCLE_BIN_RETENTION_DAYS } from './securityPolicy';

export const AI_THREADS_UPDATED_EVENT = 'vz:ai-threads-updated';
export const AI_THREADS_STORAGE_PREFIX = 'vz_desk_ai_threads_v1::';
export const AI_THREAD_RETENTION_DAYS = RECYCLE_BIN_RETENTION_DAYS; // 14 days
const AI_THREAD_RETENTION_MS = AI_THREAD_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const MAX_CACHED_THREADS = 100;

export function getAiThreadsCacheKey(userId?: string | null): string {
  const clean = (userId || 'local')
    .trim()
    .replace(/[^a-zA-Z0-9_|@.-]/g, '_')
    .slice(0, 64);
  return `${AI_THREADS_STORAGE_PREFIX}${clean}`;
}

export function isAiThreadTrashExpired(
  thread: Pick<AiChatThread, 'deletedAt'>,
  nowMs = Date.now()
): boolean {
  if (!thread.deletedAt) return false;
  const deletedMs = Date.parse(thread.deletedAt);
  if (!Number.isFinite(deletedMs)) return false;
  return nowMs - deletedMs >= AI_THREAD_RETENTION_MS;
}

export function getAiThreadRecycleBinDaysRemaining(
  thread: Pick<AiChatThread, 'deletedAt'>,
  nowMs = Date.now()
): number {
  if (!thread.deletedAt) return AI_THREAD_RETENTION_DAYS;
  const deletedMs = Date.parse(thread.deletedAt);
  if (!Number.isFinite(deletedMs)) return AI_THREAD_RETENTION_DAYS;
  const elapsedDays = (nowMs - deletedMs) / (1000 * 60 * 60 * 24);
  return Math.max(1, Math.ceil(AI_THREAD_RETENTION_DAYS - elapsedDays));
}

export function sortAiThreads(threads: AiChatThread[]): AiChatThread[] {
  return [...threads].sort((a, b) => {
    const aTrashed = Boolean(a.deletedAt);
    const bTrashed = Boolean(b.deletedAt);
    if (aTrashed !== bTrashed) return aTrashed ? 1 : -1;
    if (aTrashed && bTrashed) {
      return (b.deletedAt || b.updatedAt).localeCompare(a.deletedAt || a.updatedAt);
    }
    return Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function pruneExpiredTrashedAiThreads(
  threads: AiChatThread[],
  nowMs = Date.now()
): AiChatThread[] {
  return threads
    .filter((t) => !isAiThreadTrashExpired(t, nowMs))
    .map((t) => ({
      ...t,
      modelId: resolveAuthorizedAiModel(t.modelId).id,
    }));
}

export function partitionAiThreads(
  threads: AiChatThread[],
  nowMs = Date.now()
): { active: AiChatThread[]; trashed: AiChatThread[] } {
  const valid = sortAiThreads(pruneExpiredTrashedAiThreads(threads, nowMs));
  const active: AiChatThread[] = [];
  const trashed: AiChatThread[] = [];
  for (const t of valid) {
    if (t.deletedAt) {
      trashed.push(t);
    } else {
      active.push(t);
    }
  }
  return { active, trashed };
}

export function mergeCloudAndLocalAiThreads(
  cloud: AiChatThread[],
  local: AiChatThread[],
  nowMs = Date.now()
): AiChatThread[] {
  const map = new Map<string, AiChatThread>();
  for (const t of pruneExpiredTrashedAiThreads(local, nowMs)) {
    map.set(t.id, t);
  }
  for (const t of pruneExpiredTrashedAiThreads(cloud, nowMs)) {
    const existing = map.get(t.id);
    if (!existing || t.updatedAt >= existing.updatedAt) {
      map.set(t.id, t);
    }
  }
  return sortAiThreads(Array.from(map.values())).slice(0, MAX_CACHED_THREADS);
}

export function readCachedAiThreads(userId?: string | null): AiChatThread[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getAiThreadsCacheKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return sortAiThreads(pruneExpiredTrashedAiThreads(parsed as AiChatThread[]));
  } catch {
    return [];
  }
}

export function dispatchAiThreadsUpdated(userId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent(AI_THREADS_UPDATED_EVENT, {
        detail: { userId: userId || 'local' },
      })
    );
  } catch {
    // ignore
  }
}

export function writeCachedAiThreads(
  userId: string | null | undefined,
  threads: AiChatThread[],
  opts?: { silent?: boolean }
): AiChatThread[] {
  const cleaned = sortAiThreads(pruneExpiredTrashedAiThreads(threads)).slice(0, MAX_CACHED_THREADS);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(getAiThreadsCacheKey(userId), JSON.stringify(cleaned));
    } catch {
      // ignore quota errors
    }
    if (!opts?.silent) {
      dispatchAiThreadsUpdated(userId);
    }
  }
  return cleaned;
}

export function softDeleteAiThreadInList(
  threads: AiChatThread[],
  threadId: string,
  nowIso = new Date().toISOString()
): AiChatThread[] {
  return sortAiThreads(
    threads.map((item) =>
      item.id === threadId
        ? { ...item, pinned: false, deletedAt: nowIso, updatedAt: nowIso }
        : item
    )
  );
}

export function restoreAiThreadInList(
  threads: AiChatThread[],
  threadId: string,
  nowIso = new Date().toISOString()
): AiChatThread[] {
  return sortAiThreads(
    threads.map((item) =>
      item.id === threadId
        ? { ...item, deletedAt: null, updatedAt: nowIso }
        : item
    )
  );
}

export function permanentlyDeleteAiThreadInList(
  threads: AiChatThread[],
  threadId: string
): AiChatThread[] {
  return threads.filter((item) => item.id !== threadId);
}

export function emptyTrashedAiThreadsInList(threads: AiChatThread[]): AiChatThread[] {
  return threads.filter((item) => !item.deletedAt);
}

export function getAiThreadPreviewSnippet(thread: AiChatThread): string {
  const messages = thread.messages || [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const clean = (messages[i]?.content || '').replace(/\s+/g, ' ').trim();
    if (clean) {
      return clean.length > 120 ? `${clean.slice(0, 119).trim()}…` : clean;
    }
  }
  return '';
}
