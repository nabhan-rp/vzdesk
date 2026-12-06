import { ALL_DESK_DOC_TYPES, type DeskDocType, type DeskDocument } from '../../src/types/desk';
import {
  ensureD1SchemaReady,
  resolveSchemaProfileForApp,
  resolveSchemaProfileForService,
  type AutoMigrationSchemaProfile,
} from './autoMigrator';
import {
  ALL_22_D1_SHARDS,
  APP_D1_BINDING_MAP,
  SERVICE_D1_BINDING_MAP,
  type AnyDeskD1BindingName,
  type D1Database,
  type DeskMultiD1Bindings,
  type ServiceDbKey,
} from './types';

export interface ResolvedD1Target {
  db: D1Database;
  bindingName: AnyDeskD1BindingName;
  profile: AutoMigrationSchemaProfile;
  isDedicated: boolean;
}

export interface D1TopologyStatus {
  totalConfiguredShards: number;
  totalProvisionedBindings: number;
  nominalCapacityGb: number;
  provisionedCapacityGb: number;
  autoDdlEnabled: true;
  masterFallbackEnabled: boolean;
  shards: Array<{
    key: string;
    bindingName: AnyDeskD1BindingName;
    databaseName: string;
    subdomain: string;
    role: 'master' | 'app' | 'service';
    bound: boolean;
    fallbackToMaster: boolean;
  }>;
}

/**
 * Resolves the primary WRITE database for any of the 17 document types.
 * Writes ALWAYS target the dedicated per-app D1 DB (`DB_DOCS`, `DB_SHEETS`, etc.) when bound,
 * and gracefully fall back to `DESK_DB` (Master DB) only if that per-app DB is not yet bound in Wrangler.
 */
export function resolveAppWriteDb(
  env: DeskMultiD1Bindings,
  docType: DeskDocType
): ResolvedD1Target | null {
  const bindingName = APP_D1_BINDING_MAP[docType];
  const dedicatedDb = env[bindingName];
  if (dedicatedDb) {
    return {
      db: dedicatedDb,
      bindingName,
      profile: resolveSchemaProfileForApp(docType),
      isDedicated: true,
    };
  }
  if (env.DESK_DB) {
    return {
      db: env.DESK_DB,
      bindingName: 'DESK_DB',
      profile: 'master',
      isDedicated: false,
    };
  }
  return null;
}

/**
 * Resolves the primary database for a dedicated service (`cite`, `pub`, `anf`, `data`, or `master`).
 * Falls back transparently to `DESK_DB` (Master DB) if the dedicated service DB is not yet bound.
 */
export function resolveServiceWriteDb(
  env: DeskMultiD1Bindings,
  service: ServiceDbKey
): ResolvedD1Target | null {
  const bindingName = SERVICE_D1_BINDING_MAP[service];
  const dedicatedDb = env[bindingName];
  if (dedicatedDb) {
    return {
      db: dedicatedDb,
      bindingName,
      profile: resolveSchemaProfileForService(service),
      isDedicated: service !== 'master',
    };
  }
  if (env.DESK_DB) {
    return {
      db: env.DESK_DB,
      bindingName: 'DESK_DB',
      profile: 'master',
      isDedicated: false,
    };
  }
  return null;
}

/**
 * Resolves ordered READ candidates for a given document type:
 * 1. Dedicated per-app DB first (authoritative for all new/updated files)
 * 2. Master DB (`DESK_DB`) second as automatic read-fallback for pre-migration legacy data
 */
export function resolveAppReadDbs(
  env: DeskMultiD1Bindings,
  docType: DeskDocType
): ResolvedD1Target[] {
  const targets: ResolvedD1Target[] = [];
  const bindingName = APP_D1_BINDING_MAP[docType];
  const dedicatedDb = env[bindingName];
  if (dedicatedDb) {
    targets.push({
      db: dedicatedDb,
      bindingName,
      profile: resolveSchemaProfileForApp(docType),
      isDedicated: true,
    });
  }
  if (env.DESK_DB && env.DESK_DB !== dedicatedDb) {
    targets.push({
      db: env.DESK_DB,
      bindingName: 'DESK_DB',
      profile: 'master',
      isDedicated: false,
    });
  }
  return targets;
}

/**
 * Resolves ordered READ candidates for a dedicated service (`cite`, `pub`, `anf`, `data`):
 * 1. Dedicated service DB first
 * 2. Master DB (`DESK_DB`) second as read-fallback for legacy rows
 */
export function resolveServiceReadDbs(
  env: DeskMultiD1Bindings,
  service: ServiceDbKey
): ResolvedD1Target[] {
  const targets: ResolvedD1Target[] = [];
  const bindingName = SERVICE_D1_BINDING_MAP[service];
  const dedicatedDb = env[bindingName];
  if (dedicatedDb) {
    targets.push({
      db: dedicatedDb,
      bindingName,
      profile: resolveSchemaProfileForService(service),
      isDedicated: service !== 'master',
    });
  }
  if (service !== 'master' && env.DESK_DB && env.DESK_DB !== dedicatedDb) {
    targets.push({
      db: env.DESK_DB,
      bindingName: 'DESK_DB',
      profile: 'master',
      isDedicated: false,
    });
  }
  return targets;
}

/**
 * Returns all unique D1 targets that may contain documents.
 * - When `filterDocType` is provided (e.g. `sheets.vz.gay`), returns at most 2 targets: `[DB_SHEETS, DESK_DB]`.
 * - When omitted (Hub `desk.vz.gay`), returns all bound per-app DBs first followed by `DESK_DB` fallback.
 */
export function resolveAllDocumentReadDbs(
  env: DeskMultiD1Bindings,
  filterDocType?: DeskDocType
): ResolvedD1Target[] {
  if (filterDocType) {
    return resolveAppReadDbs(env, filterDocType);
  }

  const seen = new Set<D1Database>();
  const targets: ResolvedD1Target[] = [];

  // Put DESK_DB (Master DB) FIRST on unfiltered Hub reads so legacy pre-migration documents
  // are never starved at the tail of an 18-shard queue. `mergeDeduplicatedShardDocuments`
  // still gives dedicated per-app shards (`isDedicated: true`) strict precedence over Master DB.
  if (env.DESK_DB && !seen.has(env.DESK_DB)) {
    seen.add(env.DESK_DB);
    targets.push({
      db: env.DESK_DB,
      bindingName: 'DESK_DB',
      profile: 'master',
      isDedicated: false,
    });
  }

  for (const dt of ALL_DESK_DOC_TYPES) {
    const bindingName = APP_D1_BINDING_MAP[dt];
    const db = env[bindingName];
    if (db && !seen.has(db)) {
      seen.add(db);
      targets.push({
        db,
        bindingName,
        profile: resolveSchemaProfileForApp(dt),
        isDedicated: true,
      });
    }
  }

  return targets;
}

/**
 * Ensures the target DB's schema is auto-bootstrapped (Zero-CLI Auto-DDL) and returns the ready target.
 */
export async function getReadyAppWriteDb(
  env: DeskMultiD1Bindings,
  docType: DeskDocType
): Promise<ResolvedD1Target | null> {
  const target = resolveAppWriteDb(env, docType);
  if (!target) return null;
  const ok = await ensureD1SchemaReady(target.db, target.bindingName, target.profile);
  return ok ? target : null;
}

export async function getReadyServiceWriteDb(
  env: DeskMultiD1Bindings,
  service: ServiceDbKey
): Promise<ResolvedD1Target | null> {
  const target = resolveServiceWriteDb(env, service);
  if (!target) return null;
  const ok = await ensureD1SchemaReady(target.db, target.bindingName, target.profile);
  return ok ? target : null;
}

// Keep safe headroom below Cloudflare Workers' 6-simultaneous-connection ceiling per invocation
export const DEFAULT_D1_CONCURRENCY = 4;

/**
 * Runs async work over items with bounded concurrency (default 4 to stay safely inside
 * Cloudflare Workers' 6-connection outgoing I/O ceiling when fanning out across 18+ D1 shards).
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const limit = Math.max(1, Math.min(concurrency, items.length));
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await worker(items[current], current);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => runWorker()));
  return results;
}

export async function getReadyReadTargets(
  targets: ResolvedD1Target[]
): Promise<ResolvedD1Target[]> {
  const results = await mapWithConcurrency(targets, DEFAULT_D1_CONCURRENCY, async (target) => {
    const ok = await ensureD1SchemaReady(target.db, target.bindingName, target.profile);
    // CRITICAL SAFETY NET: Never silently drop `DESK_DB` (legacy Master DB) from read candidates
    // even if a non-critical secondary DDL statement returned false — callers wrap SELECT in try/catch
    // so pre-migration documents remain readable under all circumstances.
    if (ok || target.bindingName === 'DESK_DB') {
      return target;
    }
    return null;
  });
  return results.filter((t): t is ResolvedD1Target => t !== null);
}

/**
 * Splits resolved read targets into dedicated shard(s) first and Master DB (`DESK_DB`) fallback second.
 * Ensures single-record lookups (unlisted tokens, document IDs, chunks) NEVER return a stale legacy
 * Master DB copy when an authoritative dedicated shard already contains the record.
 */
export function partitionDedicatedFirstTargets(targets: readonly ResolvedD1Target[]): {
  dedicated: ResolvedD1Target[];
  fallbacks: ResolvedD1Target[];
} {
  const dedicated: ResolvedD1Target[] = [];
  const fallbacks: ResolvedD1Target[] = [];
  for (const t of targets) {
    if (t.isDedicated) dedicated.push(t);
    else fallbacks.push(t);
  }
  return { dedicated, fallbacks };
}

/**
 * Deletes stale legacy rows from Master DB (`DESK_DB`) strictly AFTER a write to a dedicated shard
 * has succeeded. Non-fatal by design so a transient Master DB error never fails an already-committed
 * dedicated shard write.
 */
export async function cleanupLegacyMasterRows(
  env: DeskMultiD1Bindings,
  writeTarget: ResolvedD1Target,
  statements: ReadonlyArray<{ sql: string; bindings: readonly unknown[] }>
): Promise<number> {
  if (!writeTarget.isDedicated || !env.DESK_DB || writeTarget.db === env.DESK_DB) {
    return 0;
  }
  let executed = 0;
  for (const stmt of statements) {
    try {
      await env.DESK_DB.prepare(stmt.sql)
        .bind(...stmt.bindings)
        .run();
      executed += 1;
    } catch {
      // Non-fatal: dedicated shard already holds the authoritative copy
    }
  }
  return executed;
}

/**
 * Removes legacy `documents` and `document_payload_chunks` rows from `DESK_DB` after a document
 * has been persisted to its dedicated per-app shard (`DB_DOCS`..`DB_CONTACTS`).
 */
export async function cleanupLegacyMasterDocumentRow(
  env: DeskMultiD1Bindings,
  writeTarget: ResolvedD1Target,
  docId: string
): Promise<number> {
  return cleanupLegacyMasterRows(env, writeTarget, [
    { sql: `DELETE FROM documents WHERE id = ?`, bindings: [docId] },
    { sql: `DELETE FROM document_payload_chunks WHERE document_id = ?`, bindings: [docId] },
  ]);
}

export interface ShardDocumentQueryResult {
  target: ResolvedD1Target;
  rows: Array<{ payload_json: string }>;
  ok: boolean;
  strategy: 'primary' | 'unsorted_retry' | 'chunked_ids' | 'failed';
}

function delayMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Resilient 3-tier document reader for any D1 shard (especially large legacy `DESK_DB`):
 * 1. Primary indexed query (`ORDER BY updated_at DESC LIMIT 500`)
 * 2. Backoff retry without `ORDER BY` (avoids SQLite temp-sort memory & recovers from `SQLITE_BUSY` / D1 overload)
 * 3. ID-Chunked safe pagination (`SELECT id` -> fetch `payload_json` in 12-ID chunks, with 1-by-1 fallback)
 *    so a shard with large document payloads can never hit D1's single-query response size ceiling.
 */
export async function queryDocumentsFromD1Target(
  target: ResolvedD1Target,
  options?: {
    filterDocType?: DeskDocType;
    retryDelayMs?: number;
    chunkSize?: number;
  }
): Promise<ShardDocumentQueryResult> {
  const filterDocType = options?.filterDocType;
  const retryDelay = options?.retryDelayMs ?? 120;
  const chunkSize = Math.max(1, Math.min(25, options?.chunkSize ?? 12));
  const useTypeFilter = Boolean(filterDocType && !target.isDedicated);

  // Tier 1: Fast primary query
  try {
    const res = useTypeFilter
      ? await target.db
          .prepare(
            `SELECT payload_json FROM documents
             WHERE type = ?
             ORDER BY updated_at DESC LIMIT 500`
          )
          .bind(filterDocType)
          .all<{ payload_json: string }>()
      : await target.db
          .prepare(
            `SELECT payload_json FROM documents
             WHERE type NOT IN ('anf_cloud_backup', 'shared_bucket')
             ORDER BY updated_at DESC LIMIT 500`
          )
          .all<{ payload_json: string }>();
    return { target, rows: res.results || [], ok: true, strategy: 'primary' };
  } catch {
    // Fall through to Tier 2
  }

  // Tier 2: Short backoff + unsorted query (eliminates SQLite temp-sort memory and handles transient busy lock)
  await delayMs(retryDelay);
  try {
    const res = useTypeFilter
      ? await target.db
          .prepare(`SELECT payload_json FROM documents WHERE type = ? LIMIT 500`)
          .bind(filterDocType)
          .all<{ payload_json: string }>()
      : await target.db
          .prepare(
            `SELECT payload_json FROM documents WHERE type NOT IN ('anf_cloud_backup', 'shared_bucket') LIMIT 500`
          )
          .all<{ payload_json: string }>();
    return { target, rows: res.results || [], ok: true, strategy: 'unsorted_retry' };
  } catch {
    // Fall through to Tier 3
  }

  // Tier 3: ID-chunked safe pagination (never exceeds D1 single-query response/memory limits)
  await delayMs(retryDelay * 2);
  try {
    const idRes = useTypeFilter
      ? await target.db
          .prepare(`SELECT id FROM documents WHERE type = ? LIMIT 500`)
          .bind(filterDocType)
          .all<{ id: string }>()
      : await target.db
          .prepare(
            `SELECT id FROM documents WHERE type NOT IN ('anf_cloud_backup', 'shared_bucket') LIMIT 500`
          )
          .all<{ id: string }>();

    const ids = (idRes.results || []).map((r) => r.id).filter(Boolean);
    if (ids.length === 0) {
      return { target, rows: [], ok: true, strategy: 'chunked_ids' };
    }

    const collected: Array<{ payload_json: string }> = [];
    for (let i = 0; i < ids.length; i += chunkSize) {
      const slice = ids.slice(i, i + chunkSize);
      const placeholders = slice.map(() => '?').join(', ');
      try {
        const chunkRes = await target.db
          .prepare(`SELECT payload_json FROM documents WHERE id IN (${placeholders})`)
          .bind(...slice)
          .all<{ payload_json: string }>();
        for (const row of chunkRes.results || []) {
          if (row.payload_json) collected.push(row);
        }
      } catch {
        // One oversized row in this chunk — fetch each ID individually so every healthy document still loads
        for (const singleId of slice) {
          try {
            const one = await target.db
              .prepare(`SELECT payload_json FROM documents WHERE id = ?`)
              .bind(singleId)
              .first<{ payload_json: string }>();
            if (one?.payload_json) collected.push(one);
          } catch {
            // Skip only the single unreadable row
          }
        }
      }
    }

    return { target, rows: collected, ok: true, strategy: 'chunked_ids' };
  } catch {
    return { target, rows: [], ok: false, strategy: 'failed' };
  }
}

/**
 * Merges documents read from per-app shards and Master DB fallback.
 * Dedicated shard rows ALWAYS take precedence over stale legacy rows in Master DB
 * (or higher `version` / newer `updatedAt` wins if both come from equal priority).
 */
export function mergeDeduplicatedShardDocuments(
  entries: Array<{ doc: DeskDocument; fromDedicatedShard: boolean }>
): DeskDocument[] {
  const byId = new Map<string, { doc: DeskDocument; fromDedicatedShard: boolean }>();

  for (const entry of entries) {
    const existing = byId.get(entry.doc.id);
    if (!existing) {
      byId.set(entry.doc.id, entry);
      continue;
    }
    // Prefer dedicated shard over legacy Master fallback
    if (entry.fromDedicatedShard && !existing.fromDedicatedShard) {
      byId.set(entry.doc.id, entry);
      continue;
    }
    if (!entry.fromDedicatedShard && existing.fromDedicatedShard) {
      continue;
    }
    // Same priority: pick higher version or newer updatedAt
    const entryUpdated = Date.parse(entry.doc.updatedAt || '') || 0;
    const existingUpdated = Date.parse(existing.doc.updatedAt || '') || 0;
    if (
      (entry.doc.version || 0) > (existing.doc.version || 0) ||
      entryUpdated > existingUpdated
    ) {
      byId.set(entry.doc.id, entry);
    }
  }

  return Array.from(byId.values())
    .map((e) => e.doc)
    .sort((a, b) => (Date.parse(b.updatedAt || '') || 0) - (Date.parse(a.updatedAt || '') || 0));
}

export function buildD1TopologySummary(env: DeskMultiD1Bindings): D1TopologyStatus {
  const hasMaster = Boolean(env.DESK_DB);
  let provisionedCount = 0;
  const shards = ALL_22_D1_SHARDS.map((shard) => {
    const bound = Boolean(env[shard.bindingName]);
    if (bound) provisionedCount += 1;
    return {
      key: shard.key,
      bindingName: shard.bindingName,
      databaseName: shard.databaseName,
      subdomain: shard.subdomain,
      role: shard.role,
      bound,
      fallbackToMaster: !bound && hasMaster && shard.role !== 'master',
    };
  });

  return {
    totalConfiguredShards: ALL_22_D1_SHARDS.length,
    totalProvisionedBindings: provisionedCount,
    nominalCapacityGb: ALL_22_D1_SHARDS.reduce((sum, s) => sum + s.maxCapacityGb, 0),
    provisionedCapacityGb: provisionedCount * 10,
    autoDdlEnabled: true,
    masterFallbackEnabled: hasMaster,
    shards,
  };
}
