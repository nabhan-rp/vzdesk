import test from 'node:test';
import assert from 'node:assert/strict';
import type { D1Database, D1PreparedStatement } from './types';
import {
  AI_RECYCLE_BIN_RETENTION_DAYS,
  deleteAiThreadFromD1,
  emptyTrashedAiThreadsInD1,
  listAiThreadsFromD1,
  patchAiThreadMetaInD1,
  readAiEdgeCacheFromKv,
  restoreAiThreadInD1,
  sanitizeAiChatThread,
  softDeleteAiThreadInD1,
  upsertAiThreadInD1,
  writeAiEdgeCacheToKv,
  type AiKvNamespace,
} from './aiStore';

interface StoredRow {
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
  deleted_at: string | null;
}

function createMockAiD1(): { db: D1Database; ddlStatements: string[] } {
  const rows = new Map<string, StoredRow>();
  const ddlStatements: string[] = [];

  const db: D1Database = {
    prepare(query: string): D1PreparedStatement {
      let bindings: unknown[] = [];
      const stmt: D1PreparedStatement = {
        bind(...values: unknown[]) {
          bindings = values;
          return stmt;
        },
        async run() {
          const normalized = query.replace(/\s+/g, ' ').trim().toUpperCase();
          if (
            normalized.startsWith('CREATE TABLE') ||
            normalized.startsWith('CREATE INDEX') ||
            normalized.startsWith('ALTER TABLE')
          ) {
            ddlStatements.push(query);
            return { success: true };
          }
          if (normalized.startsWith('INSERT INTO AI_CHAT_THREADS')) {
            const [
              id,
              owner_sub,
              owner_email,
              title,
              pinned,
              model_id,
              reasoning_mode,
              scope,
              linked_doc_ids_json,
              messages_json,
              message_count,
              created_at,
              updated_at,
              deleted_at,
            ] = bindings as [
              string,
              string,
              string,
              string,
              number,
              string,
              string,
              string,
              string,
              string,
              number,
              string,
              string,
              string | null,
            ];
            const existing = rows.get(id);
            if (!existing || existing.owner_sub === owner_sub) {
              rows.set(id, {
                id,
                owner_sub,
                owner_email,
                title,
                pinned,
                model_id,
                reasoning_mode,
                scope,
                linked_doc_ids_json,
                messages_json,
                message_count,
                created_at,
                updated_at,
                deleted_at: deleted_at ?? null,
              });
            }
            return { success: true };
          }
          if (normalized.startsWith('UPDATE AI_CHAT_THREADS SET DELETED_AT = ?, PINNED = 0')) {
            const [deleted_at, updated_at, id, owner_sub] = bindings as [
              string,
              string,
              string,
              string,
            ];
            const existing = rows.get(id);
            if (existing && existing.owner_sub === owner_sub) {
              existing.deleted_at = deleted_at;
              existing.pinned = 0;
              existing.updated_at = updated_at;
            }
            return { success: true };
          }
          if (normalized.startsWith('UPDATE AI_CHAT_THREADS SET DELETED_AT = NULL')) {
            const [updated_at, id, owner_sub] = bindings as [string, string, string];
            const existing = rows.get(id);
            if (existing && existing.owner_sub === owner_sub) {
              existing.deleted_at = null;
              existing.updated_at = updated_at;
            }
            return { success: true };
          }
          if (normalized.startsWith('UPDATE AI_CHAT_THREADS SET TITLE = ?')) {
            const [title, pinned, updated_at, id, owner_sub] = bindings as [
              string,
              number,
              string,
              string,
              string,
            ];
            const existing = rows.get(id);
            if (existing && existing.owner_sub === owner_sub && existing.deleted_at === null) {
              existing.title = title;
              existing.pinned = pinned;
              existing.updated_at = updated_at;
            }
            return { success: true };
          }
          if (
            normalized.startsWith(
              'DELETE FROM AI_CHAT_THREADS WHERE OWNER_SUB = ? AND DELETED_AT IS NOT NULL AND DELETED_AT < ?'
            )
          ) {
            const [owner_sub, cutoffIso] = bindings as [string, string];
            for (const [key, row] of rows.entries()) {
              if (row.owner_sub === owner_sub && row.deleted_at && row.deleted_at < cutoffIso) {
                rows.delete(key);
              }
            }
            return { success: true };
          }
          if (
            normalized.startsWith(
              'DELETE FROM AI_CHAT_THREADS WHERE OWNER_SUB = ? AND DELETED_AT IS NOT NULL'
            )
          ) {
            const [owner_sub] = bindings as [string];
            for (const [key, row] of rows.entries()) {
              if (row.owner_sub === owner_sub && row.deleted_at !== null) {
                rows.delete(key);
              }
            }
            return { success: true };
          }
          if (normalized.startsWith('DELETE FROM AI_CHAT_THREADS WHERE ID = ? AND OWNER_SUB = ?')) {
            const [id, owner_sub] = bindings as [string, string];
            const existing = rows.get(id);
            if (existing && existing.owner_sub === owner_sub) {
              rows.delete(id);
            }
            return { success: true };
          }
          return { success: true };
        },
        async first<T>() {
          const normalized = query.replace(/\s+/g, ' ').trim().toUpperCase();
          const [id, owner_sub] = bindings as [string, string];
          const existing = rows.get(id);
          if (!existing || existing.owner_sub !== owner_sub) return null;
          if (normalized.includes('DELETED_AT IS NULL') && existing.deleted_at !== null) {
            return null;
          }
          return { id: existing.id, title: existing.title, pinned: existing.pinned } as unknown as T;
        },
        async all<T>() {
          const [owner_sub] = bindings as [string, number];
          const matched = Array.from(rows.values())
            .filter((r) => r.owner_sub === owner_sub)
            .sort((a, b) => b.pinned - a.pinned || b.updated_at.localeCompare(a.updated_at));
          return { results: matched as unknown as T[] };
        },
      };
      return stmt;
    },
  };

  return { db, ddlStatements };
}

test('aiStore gracefully degrades to local_only when DB_AI is unbound', async () => {
  const listed = await listAiThreadsFromD1(undefined, 'auth0|user1');
  assert.equal(listed.bound, false);
  assert.equal(listed.storageMode, 'local_only');
  assert.equal(listed.databaseName, 'vzdesk_ai_db');
  assert.deepEqual(listed.threads, []);
  assert.deepEqual(listed.trashedThreads, []);
});

test('aiStore isolates threads per owner_sub, runs Auto-DDL + ALTER TABLE on DB_AI only, and strips excluded Komunikasi & Tim linkedDocs', async () => {
  const { db, ddlStatements } = createMockAiD1();

  const sanitized = sanitizeAiChatThread({
    id: 'thr_test_001',
    title: 'Analisis Fiskal 2026',
    pinned: false,
    modelId: '@cf/deepseek-ai/deepseek-r1-distill-qwen-32b', // deprecated ID must auto-migrate
    reasoningMode: 'deep',
    scope: 'workspace',
    linkedDocIds: ['d_report'],
    messages: [
      {
        id: 'msg_1',
        role: 'user',
        content: 'Bandingkan laporan Q4',
        createdAt: '2026-12-08T01:00:00.000Z',
        quotedMessage: {
          messageId: 'msg_0',
          role: 'assistant',
          excerpt: 'margin kotor naik 14%',
          isPartialSelection: true,
        },
        linkedDocs: [
          { id: 'd_report', title: 'Laporan Fiskal', type: 'docs', folder: 'Riset' },
          { id: 'd_chat', title: 'Chat Rahasia', type: 'chat', folder: 'Tim' },
        ],
      },
    ],
  });

  assert.ok(sanitized);
  // Deprecated model ID transparently upgraded to active successor
  assert.equal(sanitized.modelId, '@cf/deepseek-ai/deepseek-v4.1-flash-1017');
  // Encrypted chat doc must be stripped even at persistence sanitization layer
  assert.equal(sanitized.messages[0].linkedDocs?.length, 1);
  assert.equal(sanitized.messages[0].linkedDocs?.[0].id, 'd_report');
  assert.equal(sanitized.messages[0].quotedMessage?.excerpt, 'margin kotor naik 14%');
  assert.equal(sanitized.messages[0].quotedMessage?.isPartialSelection, true);

  const saved = await upsertAiThreadInD1(db, 'vz|alice', 'alice@vz.gay', sanitized);
  assert.equal(saved.bound, true);
  assert.equal(saved.storageMode, 'd1_isolated');
  assert.equal(ddlStatements.length, 4); // CREATE TABLE + ALTER TABLE + 2 CREATE INDEX run once

  // Alice sees her thread; Bob sees zero threads
  const aliceList = await listAiThreadsFromD1(db, 'vz|alice');
  const bobList = await listAiThreadsFromD1(db, 'vz|bob');
  assert.equal(aliceList.threads.length, 1);
  assert.equal(aliceList.trashedThreads.length, 0);
  assert.equal(bobList.threads.length, 0);

  // Pin & rename by Alice succeeds; Bob cannot touch Alice's thread
  const bobPatch = await patchAiThreadMetaInD1(db, 'vz|bob', 'thr_test_001', { pinned: true });
  assert.equal(bobPatch.updated, false);

  const alicePatch = await patchAiThreadMetaInD1(db, 'vz|alice', 'thr_test_001', {
    title: 'Audit Fiskal Q4 (Final)',
    pinned: true,
  });
  assert.equal(alicePatch.updated, true);

  const aliceAfterPatch = await listAiThreadsFromD1(db, 'vz|alice');
  assert.equal(aliceAfterPatch.threads[0].title, 'Audit Fiskal Q4 (Final)');
  assert.equal(aliceAfterPatch.threads[0].pinned, true);

  // Soft-delete moves thread to Recycle Bin (trashedThreads) and clears pinned
  const nowIso = '2026-12-10T10:00:00.000Z';
  const softDel = await softDeleteAiThreadInD1(db, 'vz|alice', 'thr_test_001', nowIso);
  assert.equal(softDel.deleted, true);
  assert.equal(softDel.softDeleted, true);
  assert.equal(softDel.deletedAt, nowIso);

  const afterSoftDel = await listAiThreadsFromD1(db, 'vz|alice', {
    nowMs: Date.parse('2026-12-12T10:00:00.000Z'),
  });
  assert.equal(afterSoftDel.threads.length, 0);
  assert.equal(afterSoftDel.trashedThreads.length, 1);
  assert.equal(afterSoftDel.trashedThreads[0].pinned, false);
  assert.equal(afterSoftDel.trashedThreads[0].deletedAt, nowIso);

  // Trashed threads cannot be renamed/pinned until restored
  const patchTrashed = await patchAiThreadMetaInD1(db, 'vz|alice', 'thr_test_001', { pinned: true });
  assert.equal(patchTrashed.updated, false);

  // Bob cannot restore Alice's trashed thread; Alice can restore it cleanly
  const bobRestore = await restoreAiThreadInD1(db, 'vz|bob', 'thr_test_001');
  assert.equal(bobRestore.restored, false);

  const aliceRestore = await restoreAiThreadInD1(db, 'vz|alice', 'thr_test_001', '2026-12-12T11:00:00.000Z');
  assert.equal(aliceRestore.restored, true);

  const afterRestore = await listAiThreadsFromD1(db, 'vz|alice', {
    nowMs: Date.parse('2026-12-12T12:00:00.000Z'),
  });
  assert.equal(afterRestore.threads.length, 1);
  assert.equal(afterRestore.trashedThreads.length, 0);
  assert.equal(afterRestore.threads[0].deletedAt, null);

  // Permanent delete removes it completely
  const del = await deleteAiThreadFromD1(db, 'vz|alice', 'thr_test_001');
  assert.equal(del.deleted, true);
  assert.equal(del.permanent, true);
  const aliceAfterDel = await listAiThreadsFromD1(db, 'vz|alice');
  assert.equal(aliceAfterDel.threads.length, 0);
  assert.equal(aliceAfterDel.trashedThreads.length, 0);
});

test('aiStore enforces 14-day Recycle Bin auto-purge and emptyTrashedAiThreadsInD1 isolates active rows & other users', async () => {
  assert.equal(AI_RECYCLE_BIN_RETENTION_DAYS, 14);
  const { db } = createMockAiD1();

  const makeThread = (id: string, title: string, deletedAt: string | null) =>
    sanitizeAiChatThread({
      id,
      title,
      pinned: false,
      modelId: '@cf/meta/llama-3.1-8b-instruct-fast',
      reasoningMode: 'fast',
      scope: 'workspace',
      linkedDocIds: [],
      messages: [{ id: `m_${id}`, role: 'user', content: title, createdAt: '2026-11-20T00:00:00.000Z' }],
      createdAt: '2026-11-20T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt,
    })!;

  await upsertAiThreadInD1(db, 'vz|alice', 'alice@vz.gay', makeThread('thr_active_01', 'Aktif Alice', null));
  await upsertAiThreadInD1(
    db,
    'vz|alice',
    'alice@vz.gay',
    makeThread('thr_expired_01', 'Kedaluwarsa 15 Hari', '2026-11-25T00:00:00.000Z')
  );
  await upsertAiThreadInD1(
    db,
    'vz|alice',
    'alice@vz.gay',
    makeThread('thr_fresh_01', 'Sampah 3 Hari', '2026-12-09T00:00:00.000Z')
  );
  await upsertAiThreadInD1(
    db,
    'vz|bob',
    'bob@vz.gay',
    makeThread('thr_bob_trash', 'Sampah Bob', '2026-12-09T00:00:00.000Z')
  );

  // Listing on 2026-12-12 auto-purges 15-day-old trash while keeping 3-day-old trash and active row
  const nowMs = Date.parse('2026-12-12T12:00:00.000Z');
  const listed = await listAiThreadsFromD1(db, 'vz|alice', { nowMs });
  assert.equal(listed.threads.length, 1);
  assert.equal(listed.threads[0].id, 'thr_active_01');
  assert.equal(listed.trashedThreads.length, 1);
  assert.equal(listed.trashedThreads[0].id, 'thr_fresh_01');

  // Empty trash clears only Alice's trashed threads, leaving Alice's active thread & Bob's trash untouched
  const emptied = await emptyTrashedAiThreadsInD1(db, 'vz|alice');
  assert.equal(emptied.emptied, true);

  const aliceAfterEmpty = await listAiThreadsFromD1(db, 'vz|alice', { nowMs });
  assert.equal(aliceAfterEmpty.threads.length, 1);
  assert.equal(aliceAfterEmpty.trashedThreads.length, 0);

  const bobAfterEmpty = await listAiThreadsFromD1(db, 'vz|bob', { nowMs });
  assert.equal(bobAfterEmpty.trashedThreads.length, 1);
  assert.equal(bobAfterEmpty.trashedThreads[0].id, 'thr_bob_trash');
});

test('DESK_AI_KV edge cache helpers isolate AI cache with TTL and gracefully skip when unbound or throwing', async () => {
  // Unbound DESK_AI_KV returns null / false cleanly without throwing
  assert.equal(await readAiEdgeCacheFromKv(undefined, 'ai_think:v3:abc'), null);
  assert.equal(await writeAiEdgeCacheToKv(undefined, 'ai_think:v3:abc', { text: 'ok' }, 600), false);

  // Bound isolated DESK_AI_KV stores & retrieves payload with TTL
  const store = new Map<string, { value: string; ttl?: number }>();
  const mockAiKv: AiKvNamespace = {
    async get(key, type) {
      const entry = store.get(key);
      if (!entry) return null;
      return type === 'json' ? JSON.parse(entry.value) : entry.value;
    },
    async put(key, value, options) {
      store.set(key, { value, ttl: options?.expirationTtl });
    },
  };

  const wrote = await writeAiEdgeCacheToKv(
    mockAiKv,
    'ai_think:v3:isolated',
    { text: 'Ringkasan Q4', model: '@cf/meta/llama-3.1-8b-instruct-fast' },
    600
  );
  assert.equal(wrote, true);
  assert.equal(store.get('ai_think:v3:isolated')?.ttl, 600);

  const cached = await readAiEdgeCacheFromKv<{ text: string; model: string }>(
    mockAiKv,
    'ai_think:v3:isolated'
  );
  assert.equal(cached?.text, 'Ringkasan Q4');

  // Circuit-breaker: throwing KV never crashes caller
  const failingKv: AiKvNamespace = {
    async get() {
      throw new Error('KV quota exceeded');
    },
    async put() {
      throw new Error('KV quota exceeded');
    },
  };
  assert.equal(await readAiEdgeCacheFromKv(failingKv, 'ai_think:v3:isolated'), null);
  assert.equal(await writeAiEdgeCacheToKv(failingKv, 'ai_think:v3:isolated', { text: 'x' }, 600), false);
});

