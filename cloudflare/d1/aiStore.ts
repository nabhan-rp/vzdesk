/**
 * Isolated 23rd Cloudflare D1 Storage Module for VZ Desk Multi-Conversation AI (`vzdesk_ai_db` · binding `DB_AI`).
 *
 * 3-Layer Isolation Guarantee:
 * 1. Dedicated D1 database (`vzdesk_ai_db`) — zero overlap with workspace documents, VZ Cite, VZ Data, or VZ ANF.
 * 2. Zero schema changes or queries against the existing 22 D1 databases (`DESK_DB`..`DB_DATA`).
 * 3. Circuit-breaker degradation — if `DB_AI` is unbound or temporarily unavailable, returns `{ bound: false, storageMode: 'local_only' }`
 *    so the client gracefully uses its local cache without ever impacting workspace documents.
 */
import type { D1Database } from './types';
import {
  isAiExcludedDocType,
  normalizeAiContextScope,
  normalizeAiReasoningMode,
  resolveAuthorizedAiModel,
  type AiChatMessage,
  type AiChatThread,
} from '../../src/utils/aiReasoningEngine';

const THREAD_ID_PATTERN = /^[a-zA-Z0-9_-]{6,80}$/;
const MAX_THREADS_PER_USER = 100;
const MAX_MESSAGES_PER_THREAD = 200;
export const AI_RECYCLE_BIN_RETENTION_DAYS = 14;
const AI_RECYCLE_BIN_RETENTION_MS = AI_RECYCLE_BIN_RETENTION_DAYS * 24 * 60 * 60 * 1000;

const initializedAiDbs = new WeakSet<D1Database>();

export interface AiThreadStoreStatus {
  bound: boolean;
  storageMode: 'd1_isolated' | 'local_only';
  databaseName: 'vzdesk_ai_db';
}

export async function ensureAiDbSchemaReady(db: D1Database): Promise<boolean> {
  if (initializedAiDbs.has(db)) return true;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS ai_chat_threads (
          id TEXT PRIMARY KEY,
          owner_sub TEXT NOT NULL,
          owner_email TEXT NOT NULL,
          title TEXT NOT NULL,
          pinned INTEGER NOT NULL DEFAULT 0,
          model_id TEXT NOT NULL,
          reasoning_mode TEXT NOT NULL DEFAULT 'fast',
          scope TEXT NOT NULL DEFAULT 'workspace',
          linked_doc_ids_json TEXT NOT NULL DEFAULT '[]',
          messages_json TEXT NOT NULL DEFAULT '[]',
          message_count INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          deleted_at TEXT DEFAULT NULL
        )`
      )
      .run();

    // Idempotent zero-CLI migration for existing production vzdesk_ai_db tables
    try {
      await db
        .prepare(`ALTER TABLE ai_chat_threads ADD COLUMN deleted_at TEXT DEFAULT NULL`)
        .run();
    } catch {
      // Column already exists — safe to ignore
    }

    await db
      .prepare(
        `CREATE INDEX IF NOT EXISTS idx_ai_chat_threads_owner
         ON ai_chat_threads (owner_sub, pinned DESC, updated_at DESC)`
      )
      .run();

    await db
      .prepare(
        `CREATE INDEX IF NOT EXISTS idx_ai_chat_threads_owner_deleted
         ON ai_chat_threads (owner_sub, deleted_at, updated_at DESC)`
      )
      .run();

    initializedAiDbs.add(db);
    return true;
  } catch {
    return false;
  }
}

export function isValidAiThreadId(id: string): boolean {
  return THREAD_ID_PATTERN.test(id);
}

export function sanitizeAiChatMessage(raw: unknown): AiChatMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 80) : '';
  const role = obj.role === 'user' || obj.role === 'assistant' ? obj.role : null;
  const content = typeof obj.content === 'string' ? obj.content.slice(0, 24000) : '';
  if (!id || !role || !content.trim()) return null;

  const createdAt =
    typeof obj.createdAt === 'string' && obj.createdAt.trim()
      ? obj.createdAt.trim().slice(0, 40)
      : new Date().toISOString();

  const linkedDocs = Array.isArray(obj.linkedDocs)
    ? obj.linkedDocs
        .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
        .filter((d) => !isAiExcludedDocType(typeof d.type === 'string' ? d.type : ''))
        .slice(0, 12)
        .map((d) => ({
          id: String(d.id || '').slice(0, 80),
          title: String(d.title || 'Dokumen').slice(0, 140),
          type: String(d.type || 'docs') as AiChatMessage['linkedDocs'] extends Array<infer T>
            ? T extends { type: infer U }
              ? U
              : never
            : never,
          folder: String(d.folder || '').slice(0, 80),
        }))
        .filter((d) => Boolean(d.id))
    : undefined;

  const rawQuote = obj.quotedMessage && typeof obj.quotedMessage === 'object'
    ? (obj.quotedMessage as Record<string, unknown>)
    : null;
  const quotedMessage =
    rawQuote &&
    typeof rawQuote.messageId === 'string' &&
    typeof rawQuote.excerpt === 'string' &&
    rawQuote.excerpt.trim()
      ? {
          messageId: rawQuote.messageId.slice(0, 80),
          role: (rawQuote.role === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
          excerpt: rawQuote.excerpt.slice(0, 400),
          createdAt: typeof rawQuote.createdAt === 'string' ? rawQuote.createdAt.slice(0, 40) : undefined,
          ...(rawQuote.isPartialSelection === true ? { isPartialSelection: true } : {}),
        }
      : null;

  return {
    id,
    role,
    content,
    createdAt,
    ...(typeof obj.reasoningTrace === 'string' && obj.reasoningTrace.trim()
      ? { reasoningTrace: obj.reasoningTrace.slice(0, 16000) }
      : {}),
    ...(typeof obj.model === 'string' ? { model: obj.model.slice(0, 100) } : {}),
    ...(typeof obj.requestedModel === 'string' ? { requestedModel: obj.requestedModel.slice(0, 100) } : {}),
    ...(obj.provider === 'workers-ai' || obj.provider === 'gemini-server'
      ? { provider: obj.provider }
      : {}),
    ...(typeof obj.reasoningMode === 'string'
      ? { reasoningMode: normalizeAiReasoningMode(obj.reasoningMode) }
      : {}),
    ...(typeof obj.cached === 'boolean' ? { cached: obj.cached } : {}),
    ...(typeof obj.fallbackUsed === 'boolean' ? { fallbackUsed: obj.fallbackUsed } : {}),
    ...(typeof obj.fallbackReason === 'string' ? { fallbackReason: obj.fallbackReason.slice(0, 280) } : {}),
    ...(typeof obj.latencyMs === 'number' && Number.isFinite(obj.latencyMs)
      ? { latencyMs: Math.max(0, Math.round(obj.latencyMs)) }
      : {}),
    ...(quotedMessage ? { quotedMessage } : {}),
    ...(linkedDocs && linkedDocs.length > 0 ? { linkedDocs } : {}),
    ...(Array.isArray(obj.citedDocs) ? { citedDocs: obj.citedDocs.slice(0, 10) } : {}),
    ...(obj.memoryStats && typeof obj.memoryStats === 'object'
      ? { memoryStats: obj.memoryStats as AiChatMessage['memoryStats'] }
      : {}),
  };
}

export function sanitizeAiChatThread(raw: unknown): AiChatThread | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  if (!isValidAiThreadId(id)) return null;

  const now = new Date().toISOString();
  const title =
    typeof obj.title === 'string' && obj.title.trim()
      ? obj.title.trim().slice(0, 120)
      : 'Percakapan AI Baru';
  const pinned = Boolean(obj.pinned);
  const modelId = resolveAuthorizedAiModel(typeof obj.modelId === 'string' ? obj.modelId : undefined).id;
  const reasoningMode = normalizeAiReasoningMode(
    typeof obj.reasoningMode === 'string' ? obj.reasoningMode : 'fast'
  );
  const scope = normalizeAiContextScope(typeof obj.scope === 'string' ? obj.scope : 'workspace');
  const linkedDocIds = Array.isArray(obj.linkedDocIds)
    ? Array.from(
        new Set(
          obj.linkedDocIds
            .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
            .map((x) => x.trim().slice(0, 80))
        )
      ).slice(0, 16)
    : [];
  const messages = Array.isArray(obj.messages)
    ? obj.messages
        .map((m) => sanitizeAiChatMessage(m))
        .filter((m): m is AiChatMessage => Boolean(m))
        .slice(-MAX_MESSAGES_PER_THREAD)
    : [];

  const createdAt =
    typeof obj.createdAt === 'string' && obj.createdAt.trim() ? obj.createdAt.trim().slice(0, 40) : now;
  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt.trim() ? obj.updatedAt.trim().slice(0, 40) : now;
  const deletedAt =
    typeof obj.deletedAt === 'string' && obj.deletedAt.trim() ? obj.deletedAt.trim().slice(0, 40) : null;

  return {
    id,
    title,
    pinned: deletedAt ? false : pinned,
    modelId,
    reasoningMode,
    scope,
    linkedDocIds,
    messages,
    createdAt,
    updatedAt,
    deletedAt,
  };
}

interface AiThreadD1Row {
  id: string;
  owner_sub: string;
  owner_email: string;
  title: string;
  pinned: number;
  model_id: string;
  reasoning_mode: string;
  scope: string;
  linked_doc_ids_json: string;
  messages_json: string;
  message_count: number;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

function rowToAiThread(row: AiThreadD1Row): AiChatThread {
  let linkedDocIds: string[] = [];
  let messages: AiChatMessage[] = [];
  try {
    const parsed = JSON.parse(row.linked_doc_ids_json) as unknown;
    if (Array.isArray(parsed)) {
      linkedDocIds = parsed.filter((x): x is string => typeof x === 'string');
    }
  } catch {
    linkedDocIds = [];
  }
  try {
    const parsed = JSON.parse(row.messages_json) as unknown;
    if (Array.isArray(parsed)) {
      messages = parsed
        .map((m) => sanitizeAiChatMessage(m))
        .filter((m): m is AiChatMessage => Boolean(m));
    }
  } catch {
    messages = [];
  }

  return {
    id: row.id,
    title: row.title,
    pinned: Boolean(row.pinned) && !row.deleted_at,
    modelId: resolveAuthorizedAiModel(row.model_id).id,
    reasoningMode: normalizeAiReasoningMode(row.reasoning_mode),
    scope: normalizeAiContextScope(row.scope),
    linkedDocIds,
    messages,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at || null,
  };
}

export async function purgeExpiredTrashedAiThreadsInD1(
  db: D1Database,
  ownerSub: string,
  nowMs = Date.now()
): Promise<void> {
  try {
    const cutoffIso = new Date(nowMs - AI_RECYCLE_BIN_RETENTION_MS).toISOString();
    await db
      .prepare(
        `DELETE FROM ai_chat_threads
         WHERE owner_sub = ? AND deleted_at IS NOT NULL AND deleted_at < ?`
      )
      .bind(ownerSub, cutoffIso)
      .run();
  } catch {
    // Non-fatal maintenance sweep
  }
}

export async function listAiThreadsFromD1(
  db: D1Database | undefined,
  ownerSub: string,
  opts?: { nowMs?: number }
): Promise<AiThreadStoreStatus & { threads: AiChatThread[]; trashedThreads: AiChatThread[] }> {
  if (!db) {
    return {
      bound: false,
      storageMode: 'local_only',
      databaseName: 'vzdesk_ai_db',
      threads: [],
      trashedThreads: [],
    };
  }
  const ready = await ensureAiDbSchemaReady(db);
  if (!ready) {
    return {
      bound: false,
      storageMode: 'local_only',
      databaseName: 'vzdesk_ai_db',
      threads: [],
      trashedThreads: [],
    };
  }
  const nowMs = opts?.nowMs ?? Date.now();
  try {
    await purgeExpiredTrashedAiThreadsInD1(db, ownerSub, nowMs);

    const res = await db
      .prepare(
        `SELECT id, owner_sub, owner_email, title, pinned, model_id, reasoning_mode, scope,
                linked_doc_ids_json, messages_json, message_count, created_at, updated_at, deleted_at
         FROM ai_chat_threads
         WHERE owner_sub = ?
         ORDER BY pinned DESC, updated_at DESC
         LIMIT ?`
      )
      .bind(ownerSub, MAX_THREADS_PER_USER)
      .all<AiThreadD1Row>();

    const all = (res.results || []).map(rowToAiThread);
    const cutoffMs = nowMs - AI_RECYCLE_BIN_RETENTION_MS;
    const threads: AiChatThread[] = [];
    const trashedThreads: AiChatThread[] = [];
    for (const item of all) {
      if (item.deletedAt) {
        const delMs = Date.parse(item.deletedAt);
        if (Number.isFinite(delMs) && delMs < cutoffMs) continue;
        trashedThreads.push(item);
      } else {
        threads.push(item);
      }
    }
    trashedThreads.sort((a, b) =>
      (b.deletedAt || b.updatedAt).localeCompare(a.deletedAt || a.updatedAt)
    );

    return {
      bound: true,
      storageMode: 'd1_isolated',
      databaseName: 'vzdesk_ai_db',
      threads,
      trashedThreads,
    };
  } catch {
    return {
      bound: false,
      storageMode: 'local_only',
      databaseName: 'vzdesk_ai_db',
      threads: [],
      trashedThreads: [],
    };
  }
}

export async function upsertAiThreadInD1(
  db: D1Database | undefined,
  ownerSub: string,
  ownerEmail: string,
  thread: AiChatThread
): Promise<AiThreadStoreStatus & { thread: AiChatThread }> {
  if (!db) {
    return {
      bound: false,
      storageMode: 'local_only',
      databaseName: 'vzdesk_ai_db',
      thread,
    };
  }
  const ready = await ensureAiDbSchemaReady(db);
  if (!ready) {
    return {
      bound: false,
      storageMode: 'local_only',
      databaseName: 'vzdesk_ai_db',
      thread,
    };
  }

  try {
    await db
      .prepare(
        `INSERT INTO ai_chat_threads (
          id, owner_sub, owner_email, title, pinned, model_id, reasoning_mode, scope,
          linked_doc_ids_json, messages_json, message_count, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          pinned = excluded.pinned,
          model_id = excluded.model_id,
          reasoning_mode = excluded.reasoning_mode,
          scope = excluded.scope,
          linked_doc_ids_json = excluded.linked_doc_ids_json,
          messages_json = excluded.messages_json,
          message_count = excluded.message_count,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at
        WHERE ai_chat_threads.owner_sub = excluded.owner_sub`
      )
      .bind(
        thread.id,
        ownerSub,
        ownerEmail,
        thread.title,
        thread.pinned && !thread.deletedAt ? 1 : 0,
        thread.modelId,
        thread.reasoningMode,
        thread.scope,
        JSON.stringify(thread.linkedDocIds),
        JSON.stringify(thread.messages),
        thread.messages.length,
        thread.createdAt,
        thread.updatedAt,
        thread.deletedAt ?? null
      )
      .run();

    return {
      bound: true,
      storageMode: 'd1_isolated',
      databaseName: 'vzdesk_ai_db',
      thread,
    };
  } catch {
    return {
      bound: false,
      storageMode: 'local_only',
      databaseName: 'vzdesk_ai_db',
      thread,
    };
  }
}

export async function patchAiThreadMetaInD1(
  db: D1Database | undefined,
  ownerSub: string,
  threadId: string,
  patch: { title?: string; pinned?: boolean }
): Promise<AiThreadStoreStatus & { updated: boolean }> {
  if (!db) {
    return { bound: false, storageMode: 'local_only', databaseName: 'vzdesk_ai_db', updated: false };
  }
  const ready = await ensureAiDbSchemaReady(db);
  if (!ready) {
    return { bound: false, storageMode: 'local_only', databaseName: 'vzdesk_ai_db', updated: false };
  }
  try {
    const existing = await db
      .prepare(
        `SELECT title, pinned FROM ai_chat_threads
         WHERE id = ? AND owner_sub = ? AND deleted_at IS NULL LIMIT 1`
      )
      .bind(threadId, ownerSub)
      .first<{ title: string; pinned: number }>();

    if (!existing) {
      return { bound: true, storageMode: 'd1_isolated', databaseName: 'vzdesk_ai_db', updated: false };
    }

    const nextTitle =
      typeof patch.title === 'string' && patch.title.trim()
        ? patch.title.trim().slice(0, 120)
        : existing.title;
    const nextPinned =
      typeof patch.pinned === 'boolean' ? (patch.pinned ? 1 : 0) : existing.pinned;
    const now = new Date().toISOString();

    await db
      .prepare(
        `UPDATE ai_chat_threads
         SET title = ?, pinned = ?, updated_at = ?
         WHERE id = ? AND owner_sub = ? AND deleted_at IS NULL`
      )
      .bind(nextTitle, nextPinned, now, threadId, ownerSub)
      .run();

    return { bound: true, storageMode: 'd1_isolated', databaseName: 'vzdesk_ai_db', updated: true };
  } catch {
    return { bound: false, storageMode: 'local_only', databaseName: 'vzdesk_ai_db', updated: false };
  }
}

export async function softDeleteAiThreadInD1(
  db: D1Database | undefined,
  ownerSub: string,
  threadId: string,
  nowIso = new Date().toISOString()
): Promise<AiThreadStoreStatus & { deleted: boolean; softDeleted: boolean; deletedAt: string | null }> {
  if (!db) {
    return {
      bound: false,
      storageMode: 'local_only',
      databaseName: 'vzdesk_ai_db',
      deleted: false,
      softDeleted: false,
      deletedAt: null,
    };
  }
  const ready = await ensureAiDbSchemaReady(db);
  if (!ready) {
    return {
      bound: false,
      storageMode: 'local_only',
      databaseName: 'vzdesk_ai_db',
      deleted: false,
      softDeleted: false,
      deletedAt: null,
    };
  }
  try {
    await db
      .prepare(
        `UPDATE ai_chat_threads
         SET deleted_at = ?, pinned = 0, updated_at = ?
         WHERE id = ? AND owner_sub = ?`
      )
      .bind(nowIso, nowIso, threadId, ownerSub)
      .run();
    return {
      bound: true,
      storageMode: 'd1_isolated',
      databaseName: 'vzdesk_ai_db',
      deleted: true,
      softDeleted: true,
      deletedAt: nowIso,
    };
  } catch {
    return {
      bound: false,
      storageMode: 'local_only',
      databaseName: 'vzdesk_ai_db',
      deleted: false,
      softDeleted: false,
      deletedAt: null,
    };
  }
}

export async function restoreAiThreadInD1(
  db: D1Database | undefined,
  ownerSub: string,
  threadId: string,
  nowIso = new Date().toISOString()
): Promise<AiThreadStoreStatus & { restored: boolean }> {
  if (!db) {
    return { bound: false, storageMode: 'local_only', databaseName: 'vzdesk_ai_db', restored: false };
  }
  const ready = await ensureAiDbSchemaReady(db);
  if (!ready) {
    return { bound: false, storageMode: 'local_only', databaseName: 'vzdesk_ai_db', restored: false };
  }
  try {
    const existing = await db
      .prepare(`SELECT id FROM ai_chat_threads WHERE id = ? AND owner_sub = ? LIMIT 1`)
      .bind(threadId, ownerSub)
      .first<{ id: string }>();
    if (!existing) {
      return { bound: true, storageMode: 'd1_isolated', databaseName: 'vzdesk_ai_db', restored: false };
    }
    await db
      .prepare(
        `UPDATE ai_chat_threads
         SET deleted_at = NULL, updated_at = ?
         WHERE id = ? AND owner_sub = ?`
      )
      .bind(nowIso, threadId, ownerSub)
      .run();
    return { bound: true, storageMode: 'd1_isolated', databaseName: 'vzdesk_ai_db', restored: true };
  } catch {
    return { bound: false, storageMode: 'local_only', databaseName: 'vzdesk_ai_db', restored: false };
  }
}

export async function deleteAiThreadFromD1(
  db: D1Database | undefined,
  ownerSub: string,
  threadId: string
): Promise<AiThreadStoreStatus & { deleted: boolean; permanent: boolean }> {
  if (!db) {
    return {
      bound: false,
      storageMode: 'local_only',
      databaseName: 'vzdesk_ai_db',
      deleted: false,
      permanent: false,
    };
  }
  const ready = await ensureAiDbSchemaReady(db);
  if (!ready) {
    return {
      bound: false,
      storageMode: 'local_only',
      databaseName: 'vzdesk_ai_db',
      deleted: false,
      permanent: false,
    };
  }
  try {
    await db
      .prepare(`DELETE FROM ai_chat_threads WHERE id = ? AND owner_sub = ?`)
      .bind(threadId, ownerSub)
      .run();
    return {
      bound: true,
      storageMode: 'd1_isolated',
      databaseName: 'vzdesk_ai_db',
      deleted: true,
      permanent: true,
    };
  } catch {
    return {
      bound: false,
      storageMode: 'local_only',
      databaseName: 'vzdesk_ai_db',
      deleted: false,
      permanent: false,
    };
  }
}

export async function emptyTrashedAiThreadsInD1(
  db: D1Database | undefined,
  ownerSub: string
): Promise<AiThreadStoreStatus & { emptied: boolean }> {
  if (!db) {
    return { bound: false, storageMode: 'local_only', databaseName: 'vzdesk_ai_db', emptied: false };
  }
  const ready = await ensureAiDbSchemaReady(db);
  if (!ready) {
    return { bound: false, storageMode: 'local_only', databaseName: 'vzdesk_ai_db', emptied: false };
  }
  try {
    await db
      .prepare(`DELETE FROM ai_chat_threads WHERE owner_sub = ? AND deleted_at IS NOT NULL`)
      .bind(ownerSub)
      .run();
    return { bound: true, storageMode: 'd1_isolated', databaseName: 'vzdesk_ai_db', emptied: true };
  } catch {
    return { bound: false, storageMode: 'local_only', databaseName: 'vzdesk_ai_db', emptied: false };
  }
}

/**
 * Isolated KV Namespace surface (`DESK_AI_KV`) dedicated exclusively to VZ Desk AI
 * (10-minute response edge cache & AI per-user rate-limiting).
 * Never reads from or writes to the shared workspace `DESK_KV` namespace.
 */
export interface AiKvNamespace {
  get(key: string, type?: 'text' | 'json'): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export async function readAiEdgeCacheFromKv<T>(
  aiKv: AiKvNamespace | undefined,
  cacheKey: string
): Promise<T | null> {
  if (!aiKv || !cacheKey) return null;
  try {
    const raw = (await aiKv.get(cacheKey, 'json')) as T | null;
    return raw ?? null;
  } catch {
    return null;
  }
}

export async function writeAiEdgeCacheToKv(
  aiKv: AiKvNamespace | undefined,
  cacheKey: string,
  payload: unknown,
  ttlSeconds: number
): Promise<boolean> {
  if (!aiKv || !cacheKey) return false;
  try {
    await aiKv.put(cacheKey, JSON.stringify(payload), {
      expirationTtl: Math.max(60, Math.round(ttlSeconds)),
    });
    return true;
  } catch {
    return false;
  }
}
