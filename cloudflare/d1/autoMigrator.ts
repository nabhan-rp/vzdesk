import type { DeskDocType } from '../../src/types/desk';
import {
  ALL_22_D1_SHARDS,
  type AnyDeskD1BindingName,
  type D1Database,
  type ServiceDbKey,
} from './types';

export type AutoMigrationSchemaProfile =
  | 'master'
  | 'app_standard'
  | 'app_forms'
  | 'app_chat'
  | 'service_cite'
  | 'service_pub'
  | 'service_anf'
  | 'service_data';

// Bump this integer only when adding new tables, columns, or indexes so existing DBs re-run DDL once.
export const CURRENT_AUTO_DDL_VERSION = 2;

// Per-isolate idempotent cache so DDL runs automatically once per D1 binding without CLI migrations.
const bootstrappedSchemas = new Set<string>();
const inFlightBootstraps = new Map<string, Promise<boolean>>();

const SCHEMA_STATE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS _vz_schema_state (
  profile TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  updated_at TEXT NOT NULL
)`;

const CORE_DOCUMENTS_DDL: readonly string[] = [
  SCHEMA_STATE_TABLE_SQL,
  `CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    folder TEXT NOT NULL DEFAULT 'Workspace',
    starred INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    owner_sub TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    owner_email TEXT NOT NULL,
    visibility TEXT NOT NULL DEFAULT 'private',
    unlisted_token TEXT UNIQUE,
    unlisted_can_edit INTEGER NOT NULL DEFAULT 0,
    payload_json TEXT NOT NULL,
    r2_object_key TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_documents_updated_at ON documents (updated_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_documents_owner_updated ON documents (owner_sub, updated_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_documents_type_updated ON documents (type, updated_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_documents_unlisted_token ON documents (unlisted_token)`,
  `CREATE TABLE IF NOT EXISTS document_acl_emails (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    sso_email TEXT NOT NULL,
    role TEXT NOT NULL,
    added_at TEXT NOT NULL,
    UNIQUE (document_id, sso_email)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_acl_email_lookup ON document_acl_emails (sso_email, document_id)`,
  `CREATE TABLE IF NOT EXISTS document_acl_groups (
    document_id TEXT NOT NULL,
    group_id TEXT NOT NULL,
    added_at TEXT NOT NULL,
    PRIMARY KEY (document_id, group_id)
  )`,
  `CREATE TABLE IF NOT EXISTS document_revisions (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    author_sub TEXT NOT NULL,
    author_name TEXT NOT NULL,
    snapshot_json TEXT NOT NULL,
    r2_object_key TEXT,
    encoding TEXT NOT NULL DEFAULT 'json',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_revisions_doc_version ON document_revisions (document_id, version DESC)`,
  `CREATE TABLE IF NOT EXISTS document_payload_chunks (
    document_id TEXT NOT NULL,
    chunk_index INTEGER NOT NULL,
    total_chunks INTEGER NOT NULL,
    encoding TEXT NOT NULL DEFAULT 'gzip+base64',
    sha256 TEXT NOT NULL,
    chunk_data TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (document_id, chunk_index)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_payload_chunks_doc ON document_payload_chunks (document_id, chunk_index ASC)`,
];

const FORMS_EXTRA_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS form_responses (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    respondent TEXT NOT NULL DEFAULT 'Anonymous',
    values_json TEXT NOT NULL,
    submitted_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_form_responses_doc ON form_responses (document_id, submitted_at DESC)`,
  `CREATE TABLE IF NOT EXISTS user_form_preferences (
    user_key TEXT PRIMARY KEY,
    preferences_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
];

const CHAT_EXTRA_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS chat_message_events (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    channel_name TEXT NOT NULL,
    seq_id INTEGER NOT NULL,
    sender_sub TEXT,
    sender_name TEXT NOT NULL,
    sender_email TEXT NOT NULL,
    message_text TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_chat_events_doc_channel_seq ON chat_message_events (document_id, channel_id, seq_id DESC)`,
];

const PUB_SERVICE_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS document_publications (
    document_id TEXT PRIMARY KEY,
    doc_type TEXT NOT NULL DEFAULT 'docs',
    slug TEXT NOT NULL UNIQUE,
    seo_title TEXT NOT NULL,
    seo_description TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'General',
    canonical_host TEXT NOT NULL DEFAULT 'view.vz.gay',
    alias_host TEXT NOT NULL DEFAULT 'pub.vz.gay',
    shortlink_url TEXT,
    view_count INTEGER NOT NULL DEFAULT 0,
    published_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_publications_slug ON document_publications (slug)`,
  `CREATE INDEX IF NOT EXISTS idx_publications_type ON document_publications (doc_type, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS ugc_public_comments (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    author_email TEXT,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ugc_comments_doc ON ugc_public_comments (document_id, created_at DESC)`,
];

const CITE_SERVICE_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS cite_libraries (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    owner_email TEXT NOT NULL,
    name TEXT NOT NULL,
    default_style TEXT NOT NULL DEFAULT 'apa7',
    items_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cite_libraries_owner ON cite_libraries (owner_sub, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS cite_items (
    id TEXT PRIMARY KEY,
    library_id TEXT NOT NULL,
    owner_sub TEXT NOT NULL,
    doi TEXT,
    title TEXT NOT NULL,
    authors_json TEXT NOT NULL DEFAULT '[]',
    year TEXT,
    source_type TEXT NOT NULL DEFAULT 'article',
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cite_items_owner ON cite_items (owner_sub, updated_at DESC)`,
];

const ANF_SERVICE_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS anf_cloud_backups (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    owner_email TEXT NOT NULL,
    title TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_anf_backups_owner ON anf_cloud_backups (owner_sub, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS log_masters (
    master_id TEXT PRIMARY KEY,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    doc_type TEXT,
    owner_sub TEXT NOT NULL,
    title TEXT NOT NULL,
    latest_rev_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_log_masters_owner ON log_masters (owner_sub, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS cow_master_blobs (
    blob_hash TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    encoding TEXT NOT NULL DEFAULT 'json',
    payload_text TEXT NOT NULL,
    byte_size INTEGER NOT NULL,
    ref_count INTEGER NOT NULL DEFAULT 1,
    storage_tier TEXT NOT NULL DEFAULT 'd1_hot',
    archive_key TEXT,
    compressed_bytes INTEGER,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS cow_revision_deltas (
    rev_id TEXT PRIMARY KEY,
    master_id TEXT NOT NULL,
    doc_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    base_blob_hash TEXT NOT NULL,
    parent_rev_id TEXT,
    chain_depth INTEGER NOT NULL DEFAULT 0,
    strategy TEXT NOT NULL,
    delta_json TEXT NOT NULL,
    changed_keys_json TEXT NOT NULL DEFAULT '[]',
    delta_bytes INTEGER NOT NULL DEFAULT 0,
    logical_full_bytes INTEGER NOT NULL DEFAULT 0,
    is_named_snapshot INTEGER NOT NULL DEFAULT 0,
    snapshot_note TEXT,
    storage_tier TEXT NOT NULL DEFAULT 'd1_hot',
    archive_key TEXT,
    compressed_bytes INTEGER,
    actor_sub TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    summary_label TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cow_revs_doc_created ON cow_revision_deltas (doc_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS unified_audit_logs (
    id TEXT PRIMARY KEY,
    master_id TEXT NOT NULL,
    owner_sub TEXT NOT NULL,
    domain TEXT NOT NULL,
    action_code TEXT NOT NULL,
    storage_strategy TEXT NOT NULL DEFAULT 'metadata_only',
    entity_id TEXT,
    doc_type TEXT,
    title TEXT NOT NULL,
    category TEXT,
    format TEXT,
    file_name TEXT,
    mime_type TEXT,
    size_bytes INTEGER,
    delta_bytes INTEGER DEFAULT 0,
    logical_full_bytes INTEGER,
    cow_rev_id TEXT,
    record_count INTEGER,
    summary_note TEXT,
    meta_delta_json TEXT,
    actor_sub TEXT,
    actor_name TEXT NOT NULL,
    actor_email TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_unified_logs_owner_created ON unified_audit_logs (owner_sub, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_unified_logs_domain_created ON unified_audit_logs (domain, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_unified_logs_entity ON unified_audit_logs (entity_id, created_at DESC)`,
];

const DATA_SERVICE_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS workspace_r2_objects (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    owner_sub TEXT NOT NULL,
    r2_key TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_r2_objects_owner_kind ON workspace_r2_objects (owner_sub, kind, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS shared_buckets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    owner_sub TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    owner_email TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_shared_buckets_owner ON shared_buckets (owner_sub, updated_at DESC)`,
];

const MASTER_EXTRA_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS global_config (
    config_key TEXT PRIMARY KEY,
    config_value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS db_shards (
    shard_key TEXT PRIMARY KEY,
    binding_name TEXT NOT NULL,
    database_name TEXT NOT NULL,
    subdomain TEXT NOT NULL,
    role TEXT NOT NULL,
    max_capacity_gb INTEGER NOT NULL DEFAULT 10,
    status TEXT NOT NULL DEFAULT 'active',
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS user_blocks (
    id TEXT PRIMARY KEY,
    blocker_sub TEXT NOT NULL,
    blocker_email TEXT NOT NULL,
    blocked_email TEXT NOT NULL,
    blocked_name TEXT,
    reason TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (blocker_sub, blocked_email)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_user_blocks_blocker ON user_blocks (blocker_sub, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_user_blocks_target_email ON user_blocks (blocked_email, blocker_email)`,
  `CREATE TABLE IF NOT EXISTS platform_bans (
    id TEXT PRIMARY KEY,
    banned_email TEXT NOT NULL UNIQUE,
    banned_sub TEXT,
    reason TEXT NOT NULL,
    related_ticket_id TEXT,
    banned_by_email TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_platform_bans_email ON platform_bans (banned_email)`,
];

export function resolveSchemaProfileForApp(docType: DeskDocType): AutoMigrationSchemaProfile {
  if (docType === 'forms') return 'app_forms';
  if (docType === 'chat') return 'app_chat';
  return 'app_standard';
}

export function resolveSchemaProfileForService(service: ServiceDbKey): AutoMigrationSchemaProfile {
  if (service === 'cite') return 'service_cite';
  if (service === 'pub') return 'service_pub';
  if (service === 'anf') return 'service_anf';
  if (service === 'data') return 'service_data';
  return 'master';
}

export function getDdlStatementsForProfile(profile: AutoMigrationSchemaProfile): string[] {
  switch (profile) {
    case 'app_standard':
      return [...CORE_DOCUMENTS_DDL];
    case 'app_forms':
      return [...CORE_DOCUMENTS_DDL, ...FORMS_EXTRA_DDL];
    case 'app_chat':
      return [...CORE_DOCUMENTS_DDL, ...CHAT_EXTRA_DDL];
    case 'service_cite':
      return [SCHEMA_STATE_TABLE_SQL, ...CITE_SERVICE_DDL];
    case 'service_pub':
      return [SCHEMA_STATE_TABLE_SQL, ...PUB_SERVICE_DDL];
    case 'service_anf':
      return [SCHEMA_STATE_TABLE_SQL, ...ANF_SERVICE_DDL];
    case 'service_data':
      return [SCHEMA_STATE_TABLE_SQL, ...DATA_SERVICE_DDL];
    case 'master':
      // Master DB keeps backward-compatible legacy tables + global registry/config + moderation
      return [
        ...MASTER_EXTRA_DDL,
        ...CORE_DOCUMENTS_DDL,
        ...FORMS_EXTRA_DDL,
        ...CHAT_EXTRA_DDL,
        ...PUB_SERVICE_DDL,
        ...CITE_SERVICE_DDL,
        ...ANF_SERVICE_DDL,
        ...DATA_SERVICE_DDL,
      ];
  }
}

function isCreateIndexSql(sql: string): boolean {
  return /^\s*CREATE\s+(?:UNIQUE\s+)?INDEX\b/i.test(sql);
}

/**
 * Splits a profile's DDL into Phase 1 (`CREATE TABLE`) and Phase 3 (`CREATE INDEX`).
 * Phase 2 (`ALTER TABLE ... ADD COLUMN`) MUST run in between so legacy tables in `DESK_DB`
 * receive newly added columns (e.g. `document_publications.doc_type`) before indexes reference them.
 */
export function partitionDdlByPhase(statements: readonly string[]): {
  tableStatements: string[];
  indexStatements: string[];
} {
  const tableStatements: string[] = [];
  const indexStatements: string[] = [];
  for (const sql of statements) {
    if (isCreateIndexSql(sql)) {
      indexStatements.push(sql);
    } else {
      tableStatements.push(sql);
    }
  }
  return { tableStatements, indexStatements };
}

/**
 * Executes a group of idempotent DDL statements in a single `db.batch()` round-trip when
 * supported by Cloudflare D1, falling back to safe per-statement execution if any statement
 * encounters a legacy schema mismatch.
 */
async function executeDdlPhaseSafely(
  db: D1Database,
  statements: readonly string[]
): Promise<{ succeeded: number; failed: number }> {
  if (statements.length === 0) return { succeeded: 0, failed: 0 };

  if (typeof db.batch === 'function') {
    try {
      await db.batch(statements.map((sql) => db.prepare(sql)));
      return { succeeded: statements.length, failed: 0 };
    } catch {
      // Fall back to per-statement execution so one legacy mismatch never blocks other tables/indexes
    }
  }

  let succeeded = 0;
  let failed = 0;
  for (const sql of statements) {
    try {
      await db.prepare(sql).run();
      succeeded += 1;
    } catch {
      failed += 1;
    }
  }
  return { succeeded, failed };
}

/**
 * Safe incremental column migrations for pre-existing tables (e.g. legacy `vz_desk_db` Master DB).
 * Always executed AFTER `CREATE TABLE IF NOT EXISTS` and BEFORE `CREATE INDEX IF NOT EXISTS`.
 */
async function applySafeColumnAlterations(
  db: D1Database,
  profile: AutoMigrationSchemaProfile
): Promise<void> {
  const alterCandidates: Array<{ table: string; column: string; sql: string }> = [];
  if (profile === 'master' || profile === 'service_pub') {
    alterCandidates.push(
      {
        table: 'document_publications',
        column: 'doc_type',
        sql: `ALTER TABLE document_publications ADD COLUMN doc_type TEXT NOT NULL DEFAULT 'docs'`,
      },
      {
        table: 'document_publications',
        column: 'canonical_host',
        sql: `ALTER TABLE document_publications ADD COLUMN canonical_host TEXT NOT NULL DEFAULT 'view.vz.gay'`,
      },
      {
        table: 'document_publications',
        column: 'alias_host',
        sql: `ALTER TABLE document_publications ADD COLUMN alias_host TEXT NOT NULL DEFAULT 'pub.vz.gay'`,
      },
      {
        table: 'document_publications',
        column: 'shortlink_url',
        sql: `ALTER TABLE document_publications ADD COLUMN shortlink_url TEXT`,
      }
    );
  }
  if (
    profile === 'master' ||
    profile === 'app_standard' ||
    profile === 'app_forms' ||
    profile === 'app_chat'
  ) {
    alterCandidates.push(
      {
        table: 'documents',
        column: 'r2_object_key',
        sql: `ALTER TABLE documents ADD COLUMN r2_object_key TEXT`,
      },
      {
        table: 'documents',
        column: 'unlisted_can_edit',
        sql: `ALTER TABLE documents ADD COLUMN unlisted_can_edit INTEGER NOT NULL DEFAULT 0`,
      },
      {
        table: 'document_revisions',
        column: 'r2_object_key',
        sql: `ALTER TABLE document_revisions ADD COLUMN r2_object_key TEXT`,
      },
      {
        table: 'document_revisions',
        column: 'encoding',
        sql: `ALTER TABLE document_revisions ADD COLUMN encoding TEXT NOT NULL DEFAULT 'json'`,
      }
    );
  }
  if (profile === 'master' || profile === 'service_anf') {
    alterCandidates.push(
      {
        table: 'log_masters',
        column: 'doc_type',
        sql: `ALTER TABLE log_masters ADD COLUMN doc_type TEXT`,
      },
      {
        table: 'unified_audit_logs',
        column: 'doc_type',
        sql: `ALTER TABLE unified_audit_logs ADD COLUMN doc_type TEXT`,
      },
      {
        table: 'cow_master_blobs',
        column: 'storage_tier',
        sql: `ALTER TABLE cow_master_blobs ADD COLUMN storage_tier TEXT NOT NULL DEFAULT 'd1_hot'`,
      },
      {
        table: 'cow_master_blobs',
        column: 'archive_key',
        sql: `ALTER TABLE cow_master_blobs ADD COLUMN archive_key TEXT`,
      },
      {
        table: 'cow_master_blobs',
        column: 'compressed_bytes',
        sql: `ALTER TABLE cow_master_blobs ADD COLUMN compressed_bytes INTEGER`,
      },
      {
        table: 'cow_revision_deltas',
        column: 'is_named_snapshot',
        sql: `ALTER TABLE cow_revision_deltas ADD COLUMN is_named_snapshot INTEGER NOT NULL DEFAULT 0`,
      },
      {
        table: 'cow_revision_deltas',
        column: 'snapshot_note',
        sql: `ALTER TABLE cow_revision_deltas ADD COLUMN snapshot_note TEXT`,
      },
      {
        table: 'cow_revision_deltas',
        column: 'storage_tier',
        sql: `ALTER TABLE cow_revision_deltas ADD COLUMN storage_tier TEXT NOT NULL DEFAULT 'd1_hot'`,
      },
      {
        table: 'cow_revision_deltas',
        column: 'archive_key',
        sql: `ALTER TABLE cow_revision_deltas ADD COLUMN archive_key TEXT`,
      },
      {
        table: 'cow_revision_deltas',
        column: 'compressed_bytes',
        sql: `ALTER TABLE cow_revision_deltas ADD COLUMN compressed_bytes INTEGER`,
      }
    );
  }

  if (alterCandidates.length === 0) return;

  // Read-only column inspection avoids firing up to 18 failing ALTER TABLE write RPCs per DB
  // when tables already have the required columns (all fresh per-app shards & already-migrated DESK_DB).
  const existingColumnsByTable = new Map<string, Set<string>>();
  const uniqueTables = Array.from(new Set(alterCandidates.map((c) => c.table)));
  try {
    if (typeof db.batch === 'function') {
      const pragmaResults = await db.batch(
        uniqueTables.map((table) => db.prepare(`PRAGMA table_info(${table})`))
      );
      uniqueTables.forEach((table, idx) => {
        const rows = (pragmaResults[idx] as { results?: Array<{ name?: string }> } | undefined)
          ?.results;
        if (Array.isArray(rows) && rows.length > 0) {
          existingColumnsByTable.set(
            table,
            new Set(rows.map((r) => String(r.name || '').toLowerCase()).filter(Boolean))
          );
        }
      });
    } else {
      for (const table of uniqueTables) {
        const res = await db.prepare(`PRAGMA table_info(${table})`).all<{ name?: string }>();
        if (Array.isArray(res.results) && res.results.length > 0) {
          existingColumnsByTable.set(
            table,
            new Set(res.results.map((r) => String(r.name || '').toLowerCase()).filter(Boolean))
          );
        }
      }
    }
  } catch {
    // If PRAGMA inspection is unavailable, fall through and run ALTER TABLE safely per candidate
  }

  for (const candidate of alterCandidates) {
    const knownCols = existingColumnsByTable.get(candidate.table);
    if (knownCols && knownCols.has(candidate.column.toLowerCase())) {
      continue;
    }
    try {
      await db.prepare(candidate.sql).run();
    } catch {
      // Column already exists or table is not present in this profile — safe no-op
    }
  }
}

async function seedMasterShardRegistry(db: D1Database): Promise<void> {
  const now = new Date().toISOString();
  const upsertSql = `INSERT INTO db_shards (
    shard_key, binding_name, database_name, subdomain, role, max_capacity_gb, status, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?)
  ON CONFLICT(shard_key) DO UPDATE SET
    binding_name = excluded.binding_name,
    database_name = excluded.database_name,
    subdomain = excluded.subdomain,
    role = excluded.role,
    max_capacity_gb = excluded.max_capacity_gb,
    updated_at = excluded.updated_at`;

  const boundStatements = ALL_22_D1_SHARDS.map((shard) =>
    db
      .prepare(upsertSql)
      .bind(
        shard.key,
        shard.bindingName,
        shard.databaseName,
        shard.subdomain,
        shard.role,
        shard.maxCapacityGb,
        now
      )
  );

  if (typeof db.batch === 'function') {
    try {
      await db.batch(boundStatements);
      return;
    } catch {
      // Fall back to individual upserts
    }
  }

  for (const stmt of boundStatements) {
    try {
      await stmt.run();
    } catch {
      // Non-fatal registry sync
    }
  }
}

/**
 * Automatically creates required tables & indexes inside any Cloudflare D1 binding
 * the first time an isolate accesses it — eliminating manual `wrangler d1 execute` or Dashboard GUI steps.
 *
 * Execution order (critical for backward compatibility with pre-migration legacy `DESK_DB`):
 *   1. Phase 1: `CREATE TABLE IF NOT EXISTS` (batched when supported, safe fallback per statement)
 *   2. Phase 2: `ALTER TABLE ... ADD COLUMN` (adds missing columns to pre-existing legacy tables)
 *   3. Phase 3: `CREATE INDEX IF NOT EXISTS` (runs AFTER alterations so indexes never fail on legacy schemas)
 *   4. Phase 4: Master shard registry upsert (`db_shards`, single batch, non-fatal)
 */
export async function ensureD1SchemaReady(
  db: D1Database | undefined,
  bindingName: AnyDeskD1BindingName,
  profile: AutoMigrationSchemaProfile
): Promise<boolean> {
  if (!db) return false;
  const cacheKey = `${bindingName}:${profile}`;
  if (bootstrappedSchemas.has(cacheKey)) return true;

  const existingPromise = inFlightBootstraps.get(cacheKey);
  if (existingPromise) return existingPromise;

  const runPromise = (async () => {
    try {
      // Phase 0 (Zero-Write Cold-Start Fast Path):
      // A single tiny SELECT avoids running 150+ DDL/ALTER writes across 18 D1 shards on every
      // cold Worker isolate start, eliminating SQLite write-lock contention & D1 overload errors.
      try {
        const stateRow = await db
          .prepare(`SELECT version FROM _vz_schema_state WHERE profile = ?`)
          .bind(profile)
          .first<{ version: number }>();
        if (stateRow && Number(stateRow.version) >= CURRENT_AUTO_DDL_VERSION) {
          bootstrappedSchemas.add(cacheKey);
          return true;
        }
      } catch {
        // `_vz_schema_state` does not exist yet on this shard — proceed to one-time Auto-DDL
      }

      const statements = getDdlStatementsForProfile(profile);
      const { tableStatements, indexStatements } = partitionDdlByPhase(statements);

      // Phase 1: Create tables first
      const tableResult = await executeDdlPhaseSafely(db, tableStatements);

      // Phase 2: Add incremental columns to any pre-existing legacy tables BEFORE creating indexes
      await applySafeColumnAlterations(db, profile);

      // Phase 3: Create performance indexes (non-fatal per-index if a legacy table differs)
      await executeDdlPhaseSafely(db, indexStatements);

      // Phase 4: Sync 22-shard registry on Master DB (non-fatal, single batch)
      if (profile === 'master') {
        await seedMasterShardRegistry(db);
      }

      // Only fail if literally every single table DDL failed (indicating an unreachable DB binding)
      if (tableStatements.length > 0 && tableResult.succeeded === 0) {
        return false;
      }

      // Phase 5: Persist schema version marker so future cold isolates take the 0-write fast path
      try {
        await db
          .prepare(
            `INSERT INTO _vz_schema_state (profile, version, updated_at) VALUES (?, ?, ?)
             ON CONFLICT(profile) DO UPDATE SET version = excluded.version, updated_at = excluded.updated_at`
          )
          .bind(profile, CURRENT_AUTO_DDL_VERSION, new Date().toISOString())
          .run();
      } catch {
        // Non-fatal — isolate cache still prevents redundant DDL for this isolate's lifetime
      }

      bootstrappedSchemas.add(cacheKey);
      return true;
    } catch {
      return false;
    } finally {
      inFlightBootstraps.delete(cacheKey);
    }
  })();

  inFlightBootstraps.set(cacheKey, runPromise);
  return runPromise;
}

/**
 * Reset in-memory isolate bootstrap cache (used by automated tests).
 */
export function resetAutoMigratorCacheForTests(): void {
  bootstrappedSchemas.clear();
  inFlightBootstraps.clear();
}
