import test from 'node:test';
import assert from 'node:assert/strict';
import type { D1Database, D1PreparedStatement } from './types';
import {
  deleteAiThreadFromD1,
  listAiThreadsFromD1,
  patchAiThreadMetaInD1,
  readAiEdgeCacheFromKv,
  sanitizeAiChatThread,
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
          const normalized = query.trim().toUpperCase();
          if (normalized.startsWith('CREATE TABLE') || normalized.startsWith('CREATE INDEX')) {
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
              });
            }
            return { success: true };
          }
          if (normalized.startsWith('UPDATE AI_CHAT_THREADS')) {
            const [title, pinned, updated_at, id, owner_sub] = bindings as [
              string,
              number,
              string,
              string,
              string,
            ];
            const existing = rows.get(id);
            if (existing && existing.owner_sub === owner_sub) {
              existing.title = title;
              existing.pinned = pinned;
              existing.updated_at = updated_at;
            }
            return { success: true };
          }
          if (normalized.startsWith('DELETE FROM AI_CHAT_THREADS')) {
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
          const [id, owner_sub] = bindings as [string, string];
          const existing = rows.get(id);
          if (existing && existing.owner_sub === owner_sub) {
            return { title: existing.title, pinned: existing.pinned } as unknown as T;
          }
          return null;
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
});

test('aiStore isolates threads per Auth0 owner_sub, runs Auto-DDL on DB_AI only, and strips excluded Komunikasi & Tim linkedDocs', async () => {
  const { db, ddlStatements } = createMockAiD1();

  const sanitized = sanitizeAiChatThread({
    id: 'thr_test_001',
    title: 'Analisis Fiskal 2026',
    pinned: false,
    modelId: '@cf/meta/llama-3.1-8b-instruct-fast',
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
  // Encrypted chat doc must be stripped even at persistence sanitization layer
  assert.equal(sanitized.messages[0].linkedDocs?.length, 1);
  assert.equal(sanitized.messages[0].linkedDocs?.[0].id, 'd_report');
  assert.equal(sanitized.messages[0].quotedMessage?.excerpt, 'margin kotor naik 14%');
  assert.equal(sanitized.messages[0].quotedMessage?.isPartialSelection, true);

  const saved = await upsertAiThreadInD1(db, 'auth0|alice', 'alice@vz.gay', sanitized);
  assert.equal(saved.bound, true);
  assert.equal(saved.storageMode, 'd1_isolated');
  assert.equal(ddlStatements.length, 2); // CREATE TABLE + CREATE INDEX run once

  // Alice sees her thread; Bob sees zero threads
  const aliceList = await listAiThreadsFromD1(db, 'auth0|alice');
  const bobList = await listAiThreadsFromD1(db, 'auth0|bob');
  assert.equal(aliceList.threads.length, 1);
  assert.equal(bobList.threads.length, 0);

  // Pin & rename by Alice succeeds; Bob cannot touch Alice's thread
  const bobPatch = await patchAiThreadMetaInD1(db, 'auth0|bob', 'thr_test_001', { pinned: true });
  assert.equal(bobPatch.updated, false);

  const alicePatch = await patchAiThreadMetaInD1(db, 'auth0|alice', 'thr_test_001', {
    title: 'Audit Fiskal Q4 (Final)',
    pinned: true,
  });
  assert.equal(alicePatch.updated, true);

  const aliceAfterPatch = await listAiThreadsFromD1(db, 'auth0|alice');
  assert.equal(aliceAfterPatch.threads[0].title, 'Audit Fiskal Q4 (Final)');
  assert.equal(aliceAfterPatch.threads[0].pinned, true);

  // Delete by Alice removes it cleanly
  const del = await deleteAiThreadFromD1(db, 'auth0|alice', 'thr_test_001');
  assert.equal(del.deleted, true);
  const aliceAfterDel = await listAiThreadsFromD1(db, 'auth0|alice');
  assert.equal(aliceAfterDel.threads.length, 0);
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

