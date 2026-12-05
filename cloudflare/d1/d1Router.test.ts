import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_DESK_DOC_TYPES, type DeskDocument } from '../../src/types/desk';
import {
  ensureD1SchemaReady,
  getDdlStatementsForProfile,
  resetAutoMigratorCacheForTests,
} from './autoMigrator';
import {
  buildD1TopologySummary,
  mergeDeduplicatedShardDocuments,
  resolveAllDocumentReadDbs,
  resolveAppReadDbs,
  resolveAppWriteDb,
  resolveServiceReadDbs,
  resolveServiceWriteDb,
} from './d1Router';
import { ALL_22_D1_SHARDS, type D1Database, type DeskMultiD1Bindings } from './types';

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
