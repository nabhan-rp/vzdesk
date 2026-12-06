import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_DESK_DOC_TYPES, type DeskDocument } from '../../src/types/desk';
import {
  CURRENT_AUTO_DDL_VERSION,
  ensureD1SchemaReady,
  getDdlStatementsForProfile,
  partitionDdlByPhase,
  resetAutoMigratorCacheForTests,
} from './autoMigrator';
import {
  buildD1TopologySummary,
  cleanupLegacyMasterDocumentRow,
  cleanupLegacyMasterRows,
  DEFAULT_D1_CONCURRENCY,
  getReadyReadTargets,
  mapWithConcurrency,
  mergeDeduplicatedShardDocuments,
  partitionDedicatedFirstTargets,
  queryDocumentsFromD1Target,
  resolveAllDocumentReadDbs,
  resolveAppReadDbs,
  resolveAppWriteDb,
  resolveServiceReadDbs,
  resolveServiceWriteDb,
} from './d1Router';
import { saveUserCiteLibrary } from './citeStore';
import {
  ALL_22_D1_SHARDS,
  APP_D1_BINDING_MAP,
  type D1Database,
  type DeskMultiD1Bindings,
} from './types';

function createMockD1(name: string) {
  const executedSql: string[] = [];
  const db: D1Database = {
    prepare(query: string) {
      return {
        bind() {
          return this;
        },
        async all<T>() {
          executedSql.push(query);
          return { results: [] as T[] };
        },
        async first<T>() {
          executedSql.push(query);
          return null as T | null;
        },
        async run() {
          executedSql.push(query);
          return { success: true };
        },
      };
    },
  };
  return { name, db, executedSql };
}

test('ALL_22_D1_SHARDS defines Master + 17 Apps + Cite + Pub + ANF + Data (22 DBs / 220 GB)', () => {
  assert.equal(ALL_22_D1_SHARDS.length, 22);
  const totalGb = ALL_22_D1_SHARDS.reduce((s, x) => s + x.maxCapacityGb, 0);
  assert.equal(totalGb, 220);

  const bindingNames = new Set(ALL_22_D1_SHARDS.map((s) => s.bindingName));
  assert.equal(bindingNames.size, 22);
  assert.ok(bindingNames.has('DESK_DB'));
  assert.ok(bindingNames.has('DB_CITE'));
  assert.ok(bindingNames.has('DB_PUB'));
  assert.ok(bindingNames.has('DB_ANF'));
  assert.ok(bindingNames.has('DB_DATA'));
  assert.equal(
    ALL_22_D1_SHARDS.filter((s) => s.role === 'app').length,
    ALL_DESK_DOC_TYPES.length
  );
});

test('Auto-DDL runs idempotently once per isolate per binding and skips manual CLI migration', async () => {
  resetAutoMigratorCacheForTests();
  const sheetsDb = createMockD1('DB_SHEETS');

  const firstRun = await ensureD1SchemaReady(sheetsDb.db, 'DB_SHEETS', 'app_standard');
  assert.equal(firstRun, true);
  const countAfterFirst = sheetsDb.executedSql.length;
  assert.ok(countAfterFirst >= getDdlStatementsForProfile('app_standard').length);
  assert.ok(sheetsDb.executedSql.some((q) => q.includes('CREATE TABLE IF NOT EXISTS documents')));

  // Second call hits in-memory cache -> 0 additional DDL queries
  const secondRun = await ensureD1SchemaReady(sheetsDb.db, 'DB_SHEETS', 'app_standard');
  assert.equal(secondRun, true);
  assert.equal(sheetsDb.executedSql.length, countAfterFirst);
});

test('Write routes to per-app DB when bound, and reads check per-app DB first + Master DB fallback', () => {
  const master = createMockD1('DESK_DB');
  const sheets = createMockD1('DB_SHEETS');
  const anf = createMockD1('DB_ANF');

  const env: DeskMultiD1Bindings = {
    DESK_DB: master.db,
    DB_SHEETS: sheets.db,
    DB_ANF: anf.db,
  };

  // Sheets is bound -> writes go directly to DB_SHEETS
  const sheetsWrite = resolveAppWriteDb(env, 'sheets');
  assert.equal(sheetsWrite?.bindingName, 'DB_SHEETS');
  assert.equal(sheetsWrite?.isDedicated, true);

  // Sheets reads check DB_SHEETS first, then DESK_DB fallback for legacy docs
  const sheetsReads = resolveAppReadDbs(env, 'sheets');
  assert.deepEqual(
    sheetsReads.map((r) => r.bindingName),
    ['DB_SHEETS', 'DESK_DB']
  );

  // Docs is not bound yet -> gracefully falls back to Master DESK_DB without error
  const docsWrite = resolveAppWriteDb(env, 'docs');
  assert.equal(docsWrite?.bindingName, 'DESK_DB');
  assert.equal(docsWrite?.isDedicated, false);

  // ANF service routes to DB_ANF + Master fallback
  assert.equal(resolveServiceWriteDb(env, 'anf')?.bindingName, 'DB_ANF');
  assert.deepEqual(
    resolveServiceReadDbs(env, 'anf').map((r) => r.bindingName),
    ['DB_ANF', 'DESK_DB']
  );

  // Filtered document read for sheets only touches DB_SHEETS + DESK_DB (never fans out to other apps)
  const scopedReads = resolveAllDocumentReadDbs(env, 'sheets');
  assert.equal(scopedReads.length, 2);
  assert.equal(scopedReads[0].bindingName, 'DB_SHEETS');
  assert.equal(scopedReads[1].bindingName, 'DESK_DB');

  const topology = buildD1TopologySummary(env);
  assert.equal(topology.totalConfiguredShards, 22);
  assert.equal(topology.totalProvisionedBindings, 3);
  assert.equal(topology.nominalCapacityGb, 220);
  assert.equal(topology.provisionedCapacityGb, 30);
});

test('mergeDeduplicatedShardDocuments prefers dedicated per-app shard over legacy Master DB row', () => {
  const makeDoc = (id: string, title: string, version: number, updatedAt: string): DeskDocument =>
    ({
      id,
      type: 'sheets',
      title,
      folder: 'Workspace',
      starred: false,
      version,
      ownerSub: 'u1',
      ownerName: 'User',
      ownerEmail: 'user@vz.gay',
      sharing: {
        visibility: 'private',
        allowedEmails: [],
        allowedGroupIds: [],
        unlistedToken: 'tok_123456',
        unlistedCanEdit: false,
      },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt,
    }) as DeskDocument;

  const merged = mergeDeduplicatedShardDocuments([
    {
      doc: makeDoc('doc-1', 'Legacy Master Version', 1, '2026-01-02T00:00:00.000Z'),
      fromDedicatedShard: false,
    },
    {
      doc: makeDoc('doc-1', 'Updated Per-App Shard Version', 2, '2026-01-03T00:00:00.000Z'),
      fromDedicatedShard: true,
    },
    {
      doc: makeDoc('doc-legacy-only', 'Only in Master DB', 1, '2026-01-01T12:00:00.000Z'),
      fromDedicatedShard: false,
    },
  ]);

  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'doc-1');
  assert.equal(merged[0].title, 'Updated Per-App Shard Version');
  assert.equal(merged[1].id, 'doc-legacy-only');
});

test('REGRESSION: legacy DESK_DB without document_publications.doc_type runs ALTER TABLE before CREATE INDEX and stays in Hub read targets', async () => {
  resetAutoMigratorCacheForTests();
  let hasDocTypeColumn = false;
  const executedOrder: string[] = [];

  const legacyMasterDb: D1Database = {
    prepare(query: string) {
      return {
        bind() {
          return this;
        },
        async all<T>() {
          return { results: [] as T[] };
        },
        async first<T>() {
          return null as T | null;
        },
        async run() {
          executedOrder.push(query);
          if (query.includes('ALTER TABLE document_publications ADD COLUMN doc_type')) {
            hasDocTypeColumn = true;
            return { success: true };
          }
          if (query.includes('idx_publications_type') && !hasDocTypeColumn) {
            throw new Error('SQLITE_ERROR: no such column: doc_type');
          }
          return { success: true };
        },
      };
    },
  };

  // Build full 18-DB Hub env: 17 brand-new per-app DBs + 1 legacy DESK_DB
  const env: DeskMultiD1Bindings = { DESK_DB: legacyMasterDb };
  for (const dt of ALL_DESK_DOC_TYPES) {
    env[APP_D1_BINDING_MAP[dt]] = createMockD1(APP_D1_BINDING_MAP[dt]).db;
  }

  // Hub read (`filterDocType === undefined`) MUST include DESK_DB FIRST + all 17 app DBs (18 total)
  const hubTargets = resolveAllDocumentReadDbs(env);
  assert.equal(hubTargets.length, 18);
  assert.equal(hubTargets[0].bindingName, 'DESK_DB');

  const readyTargets = await getReadyReadTargets(hubTargets);
  assert.equal(readyTargets.length, 18);
  assert.ok(readyTargets.some((t) => t.bindingName === 'DESK_DB'));
  assert.equal(hasDocTypeColumn, true);

  const alterIdx = executedOrder.findIndex((q) =>
    q.includes('ALTER TABLE document_publications ADD COLUMN doc_type')
  );
  const indexIdx = executedOrder.findIndex((q) => q.includes('idx_publications_type'));
  assert.ok(alterIdx >= 0 && indexIdx > alterIdx, 'ALTER TABLE must execute strictly before CREATE INDEX');

  // Verify partitionDdlByPhase separates tables and indexes cleanly
  const { tableStatements, indexStatements } = partitionDdlByPhase(getDdlStatementsForProfile('master'));
  assert.ok(tableStatements.every((s) => !/^\s*CREATE\s+(?:UNIQUE\s+)?INDEX\b/i.test(s)));
  assert.ok(indexStatements.every((s) => /^\s*CREATE\s+(?:UNIQUE\s+)?INDEX\b/i.test(s)));
});

test('REGRESSION: Auto-DDL uses db.batch() when available and getReadyReadTargets never silently drops DESK_DB', async () => {
  resetAutoMigratorCacheForTests();
  let batchCalls = 0;
  let individualRunCalls = 0;

  const batchedDb: D1Database = {
    prepare(query: string) {
      return {
        bind() {
          return this;
        },
        async all<T>() {
          return { results: [] as T[] };
        },
        async first<T>() {
          return null as T | null;
        },
        async run() {
          individualRunCalls += 1;
          return { success: true };
        },
        _query: query,
      } as unknown as ReturnType<D1Database['prepare']>;
    },
    async batch(stmts) {
      batchCalls += 1;
      return stmts.map(() => ({ success: true }));
    },
  };

  const ok = await ensureD1SchemaReady(batchedDb, 'DB_DOCS', 'app_standard');
  assert.equal(ok, true);
  // Phase 1 (tables) + Phase 2 (PRAGMA table_info) + Phase 3 (indexes) = 3 batch calls
  assert.equal(batchCalls, 3);
  // Only Phase 2 (ALTER TABLE candidates when PRAGMA returned empty) + Phase 5 (_vz_schema_state upsert) use individual runs
  assert.ok(individualRunCalls <= 5);

  // Even if DESK_DB fails every DDL statement on a weird legacy schema, getReadyReadTargets MUST NOT drop DESK_DB
  resetAutoMigratorCacheForTests();
  const brokenDdlMaster: D1Database = {
    prepare() {
      return {
        bind() {
          return this;
        },
        async all<T>() {
          return { results: [] as T[] };
        },
        async first<T>() {
          return null as T | null;
        },
        async run() {
          throw new Error('simulated legacy DDL lock');
        },
      };
    },
  };

  const targets = await getReadyReadTargets([
    { db: brokenDdlMaster, bindingName: 'DESK_DB', profile: 'master', isDedicated: false },
  ]);
  assert.equal(targets.length, 1);
  assert.equal(targets[0].bindingName, 'DESK_DB');
});

test('mapWithConcurrency bounds parallel D1 shard operations to Cloudflare Workers 6-connection ceiling', async () => {
  let active = 0;
  let maxActive = 0;
  const items = Array.from({ length: 18 }, (_, i) => i);

  const output = await mapWithConcurrency(items, DEFAULT_D1_CONCURRENCY, async (item) => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 5));
    active -= 1;
    return item * 2;
  });

  assert.equal(output.length, 18);
  assert.equal(output[17], 34);
  assert.ok(DEFAULT_D1_CONCURRENCY <= 4, `Expected concurrency headroom <= 4, got ${DEFAULT_D1_CONCURRENCY}`);
  assert.ok(maxActive <= DEFAULT_D1_CONCURRENCY, `Expected <= ${DEFAULT_D1_CONCURRENCY}, got ${maxActive}`);
  assert.ok(maxActive >= 2, 'Should still run concurrently across shards');
});

test('REGRESSION: Cold Worker isolate skips all DDL writes (0 writes) when _vz_schema_state is at current version', async () => {
  resetAutoMigratorCacheForTests();
  let selectCalls = 0;
  let writeOrBatchCalls = 0;

  const alreadyMigratedDb: D1Database = {
    prepare(query: string) {
      return {
        bind() {
          return this;
        },
        async all<T>() {
          return { results: [] as T[] };
        },
        async first<T>() {
          if (query.includes('FROM _vz_schema_state')) {
            selectCalls += 1;
            return { version: CURRENT_AUTO_DDL_VERSION } as T;
          }
          return null as T | null;
        },
        async run() {
          writeOrBatchCalls += 1;
          return { success: true };
        },
      };
    },
    async batch(stmts) {
      writeOrBatchCalls += 1;
      return stmts.map(() => ({ success: true }));
    },
  };

  const ok = await ensureD1SchemaReady(alreadyMigratedDb, 'DESK_DB', 'master');
  assert.equal(ok, true);
  assert.equal(selectCalls, 1);
  assert.equal(writeOrBatchCalls, 0, 'Cold-start fast path must execute 0 DDL/write queries on migrated DB');
});

test('REGRESSION: PRAGMA table_info skips ALTER TABLE writes when columns already exist on fresh shards', async () => {
  resetAutoMigratorCacheForTests();
  const alterQueries: string[] = [];

  const upToDateShardDb: D1Database = {
    prepare(query: string) {
      return {
        bind() {
          return this;
        },
        async all<T>() {
          if (query.includes('PRAGMA table_info(documents)')) {
            return { results: [{ name: 'r2_object_key' }, { name: 'unlisted_can_edit' }] as T[] };
          }
          if (query.includes('PRAGMA table_info(document_revisions)')) {
            return { results: [{ name: 'r2_object_key' }, { name: 'encoding' }] as T[] };
          }
          return { results: [] as T[] };
        },
        async first<T>() {
          return null as T | null;
        },
        async run() {
          if (query.startsWith('ALTER TABLE')) {
            alterQueries.push(query);
          }
          return { success: true };
        },
      };
    },
  };

  const ok = await ensureD1SchemaReady(upToDateShardDb, 'DB_PRESS', 'app_standard');
  assert.equal(ok, true);
  assert.equal(alterQueries.length, 0, 'No ALTER TABLE writes should run when PRAGMA confirms columns exist');
});

test('REGRESSION: queryDocumentsFromD1Target recovers via Tier 2 unsorted retry and Tier 3 chunked + single-ID fallback', async () => {
  // Tier 2 recovery: ORDER BY updated_at DESC throws SQLITE_BUSY / temp sort OOM, unsorted succeeds
  const busySortDb: D1Database = {
    prepare(query: string) {
      return {
        bind() {
          return this;
        },
        async all<T>() {
          if (query.includes('ORDER BY updated_at DESC')) {
            throw new Error('D1_ERROR: SQLITE_BUSY temporary sort memory exceeded');
          }
          return { results: [{ payload_json: '{"id":"legacy-1"}' }] as T[] };
        },
        async first<T>() {
          return null as T | null;
        },
        async run() {
          return { success: true };
        },
      };
    },
  };

  const tier2 = await queryDocumentsFromD1Target(
    { db: busySortDb, bindingName: 'DESK_DB', profile: 'master', isDedicated: false },
    { retryDelayMs: 0 }
  );
  assert.equal(tier2.ok, true);
  assert.equal(tier2.strategy, 'unsorted_retry');
  assert.equal(tier2.rows.length, 1);

  // Tier 3 recovery: both bulk SELECT payload_json queries fail (response size limit),
  // chunked IN (...) fails on chunk containing 'doc-huge', single-ID fallback recovers all healthy rows
  const hugePayloadDb: D1Database = {
    prepare(query: string) {
      let boundArgs: unknown[] = [];
      return {
        bind(...args: unknown[]) {
          boundArgs = args;
          return this;
        },
        async all<T>() {
          if (query.includes('SELECT id FROM documents')) {
            return { results: [{ id: 'doc-a' }, { id: 'doc-huge' }, { id: 'doc-b' }] as T[] };
          }
          if (query.includes('WHERE id IN (')) {
            if (boundArgs.includes('doc-huge')) {
              throw new Error('D1_ERROR: response size exceeded');
            }
            return { results: boundArgs.map((id) => ({ payload_json: `{"id":"${id}"}` })) as T[] };
          }
          throw new Error('D1_ERROR: bulk payload query exceeded memory limit');
        },
        async first<T>() {
          if (query.includes('WHERE id = ?')) {
            if (boundArgs[0] === 'doc-huge') {
              throw new Error('D1_ERROR: single row corrupted');
            }
            return { payload_json: `{"id":"${boundArgs[0]}"}` } as T;
          }
          return null as T | null;
        },
        async run() {
          return { success: true };
        },
      };
    },
  };

  const tier3 = await queryDocumentsFromD1Target(
    { db: hugePayloadDb, bindingName: 'DESK_DB', profile: 'master', isDedicated: false },
    { retryDelayMs: 0, chunkSize: 2 }
  );
  assert.equal(tier3.ok, true);
  assert.equal(tier3.strategy, 'chunked_ids');
  assert.deepEqual(
    tier3.rows.map((r) => r.payload_json),
    ['{"id":"doc-a"}', '{"id":"doc-b"}']
  );
});

test('REGRESSION: partitionDedicatedFirstTargets places all dedicated shards before DESK_DB to prevent stale /s/:token split-brain', () => {
  const env: DeskMultiD1Bindings = { DESK_DB: createMockD1('DESK_DB').db };
  for (const dt of ALL_DESK_DOC_TYPES) {
    env[APP_D1_BINDING_MAP[dt]] = createMockD1(APP_D1_BINDING_MAP[dt]).db;
  }

  // Unfiltered Hub targets put DESK_DB at index 0 for bulk listing resilience
  const hubTargets = resolveAllDocumentReadDbs(env);
  assert.equal(hubTargets[0].bindingName, 'DESK_DB');

  // Single-record lookups (unlisted token, chunks, docId) partition dedicated shards strictly first
  const { dedicated, fallbacks } = partitionDedicatedFirstTargets(hubTargets);
  assert.equal(dedicated.length, 17);
  assert.ok(dedicated.every((t) => t.isDedicated && t.bindingName !== 'DESK_DB'));
  assert.equal(fallbacks.length, 1);
  assert.equal(fallbacks[0].bindingName, 'DESK_DB');
});

test('REGRESSION: cleanupLegacyMasterDocumentRow deletes stale Master DB row + chunks ONLY after dedicated shard write', async () => {
  const master = createMockD1('DESK_DB');
  const forms = createMockD1('DB_FORMS');
  const env: DeskMultiD1Bindings = {
    DESK_DB: master.db,
    DB_FORMS: forms.db,
  };

  // Dedicated write -> deletes stale row + chunks from DESK_DB
  const dedicatedTarget = resolveAppWriteDb(env, 'forms')!;
  assert.equal(dedicatedTarget.isDedicated, true);
  const cleaned = await cleanupLegacyMasterDocumentRow(env, dedicatedTarget, 'form-legacy-1');
  assert.equal(cleaned, 2);
  assert.ok(master.executedSql.some((sql) => sql.includes('DELETE FROM documents WHERE id = ?')));
  assert.ok(
    master.executedSql.some((sql) =>
      sql.includes('DELETE FROM document_payload_chunks WHERE document_id = ?')
    )
  );

  // Master-only fallback write (when app DB is unbound) -> MUST NOT delete from DESK_DB!
  const masterBefore = master.executedSql.length;
  const masterFallbackTarget = resolveAppWriteDb(env, 'docs')!;
  assert.equal(masterFallbackTarget.isDedicated, false);
  const skipped = await cleanupLegacyMasterDocumentRow(env, masterFallbackTarget, 'doc-master-1');
  assert.equal(skipped, 0);
  assert.equal(master.executedSql.length, masterBefore);

  // Non-fatal behavior when Master DB throws transiently during cleanup
  const throwingMaster: D1Database = {
    prepare() {
      return {
        bind() {
          return this;
        },
        async all<T>() {
          return { results: [] as T[] };
        },
        async first<T>() {
          return null as T | null;
        },
        async run() {
          throw new Error('D1_ERROR: transient master busy');
        },
      };
    },
  };
  const executedOnThrow = await cleanupLegacyMasterRows(
    { DESK_DB: throwingMaster, DB_FORMS: forms.db },
    dedicatedTarget,
    [{ sql: 'DELETE FROM documents WHERE id = ?', bindings: ['form-legacy-1'] }]
  );
  assert.equal(executedOnThrow, 0);
});

test('REGRESSION: saveUserCiteLibrary writes to DB_CITE and cleans up stale legacy cite_libraries row in DESK_DB', async () => {
  resetAutoMigratorCacheForTests();
  const master = createMockD1('DESK_DB');
  const cite = createMockD1('DB_CITE');
  const env: DeskMultiD1Bindings = {
    DESK_DB: master.db,
    DB_CITE: cite.db,
  };

  const saved = await saveUserCiteLibrary(env, {
    ownerSub: 'auth0|nabhan',
    ownerEmail: 'nabhan@vz.gay',
    name: 'Referensi Skripsi',
    defaultStyle: 'apa7',
    items: [],
  });
  assert.ok(saved);
  assert.ok(cite.executedSql.some((sql) => sql.includes('INSERT INTO cite_libraries')));
  assert.ok(master.executedSql.some((sql) => sql.includes('DELETE FROM cite_libraries WHERE id = ?')));
});
