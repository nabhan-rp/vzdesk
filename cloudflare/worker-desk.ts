/**
 * Unified Cloudflare Worker for VZ Desk (`vzdesk`)
 * Mirrors nabhan-rp/vzmail architecture: Workers + Static Assets (`[assets]`) + Durable Objects + Service Bindings.
 *
 * Serves:
 * - desk.vz.gay (Hybrid Hub)
 * - 17 Dedicated App Subdomains (docs.vz.gay ... contacts.vz.gay)
 * - view.vz.gay (Primary Canonical UGC) & pub.vz.gay (Addon Alias) with SSR SEO Meta + JSON-LD + /sitemap.xml
 * - /s/:token (Unlisted public share links with X-Robots-Tag: noindex, nofollow, noarchive)
 * - /api/documents/* (Full 17-app CRUD, Snapshots, 4-Tier Sharing, VZ Forms — D1 `DESK_DB` primary + SQLite `DESK_ROOMS` fallback)
 * - /api/public/ugc/* & /api/public/unlisted/*
 * - /api/ecosystem/* (Hybrid bridge to vzmail Service Binding + vzlinks-db/LINKS_KV + vzfiles_db)
 * - /api/ai/think (Server-side Gemini Deep Thinking)
 */
import { DeskRoomDO } from './durable-object';
import {
  ALL_DESK_DOC_TYPES,
  buildSitemapXml,
  buildUgcSeoMeta,
  createDefaultSharePolicy,
  escalationEmailForCategory,
  evaluateDocumentAccess,
  isAdminDeployPath,
  isPublicHttpTargetUrl,
  isValidEmailFormat,
  normalizeSsoEmail,
  resolveEffectiveRequestHostname,
  resolveHostContext,
  sanitizeSlug,
  UGC_ALIAS_HOST,
  UGC_CANONICAL_HOST,
  validateAbuseReportPayload,
} from '../src/utils/hybridRouter';
import {
  buildLlmsTxt,
  buildSubdomainSeoMeta,
  buildSubdomainWebManifest,
  injectSeoIntoHtml,
  resolveSubdomainIconKey,
} from '../src/utils/seoManager';
import {
  appendActivityEntry,
  createActivityId,
  describeDocumentPatchActivity,
  describeSharingActivity,
  ensureInitialActivityLog,
  normalizeActivityActor,
  stripPrivateActivityForPublic,
  type ActivityActor,
} from '../src/utils/activityLog';
import {
  isOwnerSsoEmail,
  sendBrevoAbuseNotifications,
  TICKET_ID_PATTERN,
} from '../src/utils/brevoAbuseMailer';
import {
  authenticateWorkerRequest,
  buildWorkerUnauthorizedResponse,
} from '../src/utils/workerAuthMiddleware';
import {
  fetchVzAccountUserInfo,
  verifyAuth0Token,
  type VerifiedDeskUser,
} from '../src/utils/auth0JwtVerify';
import {
  assertStrictlyReadOnlySelectSql,
  buildDeskSessionCookie,
  buildDualIdentityCandidates,
  buildUserSummaryResponse,
  buildVzAuthorizeUrl,
  constantTimeEqual,
  generatePkceCodeVerifier,
  generateRandomOidcToken,
  matchesDualIdentityOwner,
  normalizeIssuerUrl,
  parseSessionCookie,
  resolveVzOidcRedirectUri,
  sanitizeSessionAccessToken,
  sanitizeVzDeskReturnTo,
  VZ_ACCOUNTS_ISSUER,
  VZ_DESK_OIDC_CLIENT_ID,
  VZ_MYACCOUNT_URL,
} from '../src/utils/vzOidcAuth';
import {
  filterMailPacketsForUser,
  filterShortlinksForUser,
  mergeUniqueShortlinks,
  pickOwnerColumnFromPragma,
} from '../src/utils/ecosystemOwnership';
import {
  extractTokCanonicalInfo,
  findExistingShortlinkForTokUrl,
  resolveCandidateShortUrl,
  resolveCandidateTargetUrl,
} from '../src/utils/shortlinkDedup';
import {
  applyOwnershipTransfer,
  sanitizeDocumentTags,
  validateOwnershipTransfer,
} from '../src/utils/ownershipAndTags';
import {
  ANF_CLOUD_BACKUP_MAX_BYTES,
  ANF_CLOUD_BACKUP_MAX_ITEMS,
  ANF_CLOUD_BACKUP_MAX_TOTAL_BYTES,
  decodeAnfBase64ToBytes,
  validateDeskGeneratedAnfForCloudBackup,
} from '../src/utils/vaultCrypto';
import { createDefaultPayloadForType, createSeedDocuments } from '../src/data/seedDocuments';
import {
  buildSoftDeleteTimestamps,
  collectOwnerScopedGroupMemberEmails,
  evaluateSharePermissionsMatrix,
  isExpiredRecycleBinItem,
  isUserInSharedBucket,
  isValidEmptyTrashConfirmation,
  normalizeSharePermissions,
  protectCommDocumentForStorage,
  unprotectCommDocumentFromStorage,
  validateFormFileUpload,
  validateFormResponseFields,
} from '../src/utils/securityPolicy';
import {
  BUG_TICKET_PATTERN,
  sendBrevoBugNotifications,
  validateBugReportPayload,
} from '../src/utils/bugReportHelper';
import { renderAppIconSvg, renderOgCardSvg } from '../src/utils/ogSvgGenerator';
import {
  detectAndValidateImageBinary,
  MAX_WORKSPACE_ASSETS_PER_USER,
  resolveUniqueAssetVirtualPath,
  sanitizeAssetFileName,
} from '../src/utils/workspaceAssets';
import {
  MAX_CUSTOM_FONTS_PER_USER,
  validateCustomFontFile,
} from '../src/utils/customFonts';
import {
  buildDocumentSummaryForList,
  buildFormResponsesArchiveR2Key,
  buildIdleR2CompactionFromChunks,
  extractOversizedBase64Assets,
  FORM_RESPONSES_R2_ARCHIVE_THRESHOLD,
  gzipCompressUtf8,
  gzipDecompressToUtf8,
  isTieredStorageStub,
  mergeFormDataPreservingResponses,
  mergeHydratedFormResponses,
  prepareDocumentForTieredStorage,
  prepareRevisionForTieredStorage,
  rehydrateDocumentFromTieredStorage,
  shouldFlushChunkedDocToR2,
  trimFormResponsesForInlineDoc,
  type DocumentPayloadChunkRow,
  type StoredDocumentStubEnvelope,
} from '../src/utils/storageTiering';
import {
  findChannelByShareToken,
  filterChatDocForCaller,
  mergeChannelScopedChatUpdate,
  normalizeChannelShares,
  resolveChatAccessForCaller,
  resolveUnlistedRole,
  type ChatAccessResolution,
} from '../src/utils/commChannelAccess';
import {
  validateChatMessageMentions,
  validateIncomingChatPatchMentions,
} from '../src/utils/chatNotificationEngine';
import {
  patchContainsInlineImageDataUrl,
  sanitizeGuestDisplayName,
  sanitizeUnlistedEditorPatch,
} from '../src/utils/unlistedCollabPolicy';
import {
  applyUserFormPreferencesToNewForm,
  evaluateFormAcceptanceGate,
  gradeFormSubmission,
  normalizeFormPreferences,
  normalizeFormSettings,
  sanitizeEmbeddedFormAttachments,
  sanitizeFormDataForPublic,
} from '../src/utils/formEngine';
import {
  buildBlockedEmailSet,
  filterDocumentsForBlocker,
  findActivePlatformBan,
  findRecipientsWhoBlockedSender,
  hasUserBlockedCaller,
  isDocumentTakenDown,
  MAX_BLOCKED_USERS_PER_ACCOUNT,
  normalizeSafetyEmail,
  sanitizeSafetyReason,
  validateUserBlockRequest,
} from '../src/utils/safetyPolicy';
import {
  computeCowStorageStats,
  COW_HOT_REVISION_WINDOW,
  isAppendOnlyDocType,
  planCowRevisionCommit,
  reconstructCowPayload,
  sha256HexSync,
  shouldCoalesceCowRevision,
  utf8ByteLength,
} from '../src/utils/cowDeltaEngine';
import { classifyExportFile, sanitizeVaultAuditMeta } from '../src/utils/logExportEngine';
import {
  AI_THINK_CACHE_TTL_SECONDS,
  buildAiReasoningSystemInstruction,
  buildAiThinkCacheKey,
  buildWorkersAiRunPayload,
  extractReasoningTrace,
  extractWorkersAiResponseText,
  FALLBACK_GEMINI_SERVER_MODEL,
  FALLBACK_WORKERS_AI_MODEL,
  isAiExcludedDocType,
  normalizeAiContextScope,
  normalizeAiReasoningMode,
  resolveAuthorizedAiModel,
  resolveGeminiThinkingLevelForMode,
  type AiHistoryTurn,
  type AiProviderKind,
  type AiThinkResponsePayload,
} from '../src/utils/aiReasoningEngine';
import type {
  AbuseModerationAction,
  AbuseReportRecord,
  BugReportRecord,
  ChatMessageEventRecord,
  CloudAnfBackupItem,
  CowMasterBlobRecord,
  CowRevisionDeltaRecord,
  CowStorageStrategy,
  DeskDocType,
  DeskDocument,
  DocumentPublicComment,
  ExportCategory,
  FormPreferencesConfig,
  FormResponseRecord,
  LogMasterRecord,
  PlatformBanRecord,
  SharedBucket,
  SharePolicy,
  ShareRole,
  ShareVisibility,
  UnifiedAuditLogEvent,
  UnifiedLogDomain,
  UnifiedLogStorageStats,
  UserBlockRecord,
  UserCustomFont,
  WorkspaceAssetItem,
} from '../src/types/desk';

import {
  ensureD1SchemaReady,
} from './d1/autoMigrator';
import {
  buildD1TopologySummary,
  cleanupLegacyMasterDocumentRow,
  cleanupLegacyMasterRows,
  DEFAULT_D1_CONCURRENCY,
  getReadyAppWriteDb,
  getReadyReadTargets,
  getReadyServiceWriteDb,
  mapWithConcurrency,
  mergeDeduplicatedShardDocuments,
  partitionDedicatedFirstTargets,
  queryDocumentsFromD1Target,
  resolveAllDocumentReadDbs,
  resolveAppReadDbs,
  resolveServiceReadDbs,
} from './d1/d1Router';
import { loadUserCiteLibrary, saveUserCiteLibrary } from './d1/citeStore';
import {
  deleteAiThreadFromD1,
  emptyTrashedAiThreadsInD1,
  isValidAiThreadId,
  listAiThreadsFromD1,
  patchAiThreadMetaInD1,
  readAiEdgeCacheFromKv,
  restoreAiThreadInD1,
  sanitizeAiChatThread,
  softDeleteAiThreadInD1,
  upsertAiThreadInD1,
  writeAiEdgeCacheToKv,
} from './d1/aiStore';
import type { D1Database, DeskMultiD1Bindings } from './d1/types';

export { DeskRoomDO };

interface KVNamespace {
  get(key: string, type?: 'text' | 'json'): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: {
    prefix?: string;
    limit?: number;
  }): Promise<{ keys: Array<{ name: string; expiration?: number; metadata?: unknown }> }>;
}

interface Fetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface DurableObjectNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): Fetcher;
}

interface R2ObjectBody {
  arrayBuffer(): Promise<ArrayBuffer>;
  httpMetadata?: {
    contentType?: string;
    cacheControl?: string;
    contentDisposition?: string;
  };
  customMetadata?: Record<string, string>;
  size?: number;
  etag?: string;
}

interface R2BucketBinding {
  get(key: string): Promise<R2ObjectBody | null>;
  put(
    key: string,
    value: ArrayBuffer | Uint8Array | string,
    options?: {
      httpMetadata?: {
        contentType?: string;
        cacheControl?: string;
        contentDisposition?: string;
      };
      customMetadata?: Record<string, string>;
    }
  ): Promise<unknown>;
  delete(key: string): Promise<void>;
  list?(options?: { prefix?: string; limit?: number }): Promise<{ objects: Array<{ key: string; size?: number }> }>;
}

interface WorkersAiBinding {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

export interface DeskWorkerEnv extends DeskMultiD1Bindings {
  ASSETS: Fetcher;
  AI?: WorkersAiBinding;
  // Isolated 23rd D1 database (`vzdesk_ai_db`) & isolated KV (`DESK_AI_KV`) dedicated strictly to AI
  DB_AI?: D1Database;
  DESK_AI_KV?: KVNamespace;
  DESK_KV?: KVNamespace;
  DESK_R2?: R2BucketBinding;
  DESK_ROOMS?: DurableObjectNamespace;
  // Existing Ecosystem Service Bindings
  VZACCOUNTS?: Fetcher;
  VZMAIL_SERVICE?: Fetcher;
  VZ_CONVERT_SERVICE?: Fetcher;
  LINKS_DB?: D1Database;
  LINKS_KV?: KVNamespace;
  FILES_DB?: D1Database;
  // Config vars & secrets
  OIDC_ISSUER?: string;
  OIDC_CLIENT_ID?: string;
  OIDC_AUDIENCE?: string;
  OIDC_REDIRECT_URI?: string;
  MYACCOUNT_URL?: string;
  INTERNAL_RPC_SECRET?: string;
  AUTH0_DOMAIN?: string;
  AUTH0_CLIENT_ID?: string;
  AUTH0_AUDIENCE?: string;
  AUTH0_STRICT_LOCAL?: string;
  ADMIN_OWNER_EMAIL?: string;
  DESK_COMM_AT_REST_KEY?: string;
  MAIL_ORIGIN?: string;
  LINKS_ORIGIN?: string;
  FILES_ORIGIN?: string;
  VZ_CONVERT_ORIGIN?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
  BREVO_API_KEY?: string;
  BREVO_SENDER_EMAIL?: string;
  BREVO_SENDER_NAME?: string;
  BREVO_MODERATION_RECIPIENTS?: string;
}

function resolveCommEncryptionSecret(env: DeskWorkerEnv): string {
  return (
    (env.DESK_COMM_AT_REST_KEY || '').trim() ||
    (env.BREVO_API_KEY || '').trim() ||
    `vz-desk-comm-at-rest::${env.AUTH0_CLIENT_ID || 'desk.vz.gay'}`
  );
}

type VerifiedAuth0User = VerifiedDeskUser;

const ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const TOKEN_PATTERN = /^[a-zA-Z0-9_-]{6,96}$/;
const VALID_DOC_TYPES = new Set<string>(ALL_DESK_DOC_TYPES);
const STORE_DO_NAME = '__desk_doc_store_v1__';

function isValidDocType(value: unknown): value is DeskDocType {
  return typeof value === 'string' && VALID_DOC_TYPES.has(value);
}

function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256HexBytes(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const buf = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function decodeBase64ToUint8Array(rawInput: string, maxBytes: number): Uint8Array | null {
  const cleaned = String(rawInput || '')
    .replace(/^data:[^;]+;base64,/i, '')
    .replace(/\s+/g, '');
  if (!cleaned || cleaned.length > Math.ceil((maxBytes * 4) / 3) + 64) {
    return null;
  }
  try {
    const bin = atob(cleaned);
    if (bin.length === 0 || bin.length > maxBytes) return null;
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

const ASSET_OBJECT_ID_PATTERN = /^(ast|fnt)_[a-zA-Z0-9_-]{8,72}$/;

function fontMimeTypeForFormat(format: 'woff2' | 'ttf' | 'otf'): string {
  if (format === 'woff2') return 'font/woff2';
  if (format === 'otf') return 'font/otf';
  return 'font/ttf';
}

function assetExtForFormat(format: string): string {
  if (format === 'jpeg') return 'jpg';
  return format;
}

async function resolveDataObjectsDb(env: DeskWorkerEnv): Promise<D1Database | null> {
  const target = await getReadyServiceWriteDb(env, 'data');
  return target?.db || null;
}

async function resolveAnfLogDb(env: DeskWorkerEnv): Promise<D1Database | null> {
  const target = await getReadyServiceWriteDb(env, 'anf');
  return target?.db || null;
}

async function resolveChatEventsDb(env: DeskWorkerEnv): Promise<D1Database | null> {
  const target = await getReadyAppWriteDb(env, 'chat');
  return target?.db || null;
}

async function loadWorkspaceR2ObjectById<T>(
  env: DeskWorkerEnv,
  id: string,
  kind: 'asset' | 'font',
  ownerSub?: string
): Promise<T | null> {
  const targets = await getReadyReadTargets(resolveServiceReadDbs(env, 'data'));
  for (const target of targets) {
    try {
      const row = ownerSub
        ? await target.db
            .prepare(
              `SELECT payload_json FROM workspace_r2_objects WHERE id = ? AND kind = ? AND owner_sub = ?`
            )
            .bind(id, kind, ownerSub)
            .first<{ payload_json: string }>()
        : await target.db
            .prepare(`SELECT payload_json FROM workspace_r2_objects WHERE id = ? AND kind = ?`)
            .bind(id, kind)
            .first<{ payload_json: string }>();
      if (row?.payload_json) {
        return JSON.parse(row.payload_json) as T;
      }
    } catch {
      // Try next fallback DB
    }
  }
  return null;
}

async function listWorkspaceR2ObjectsByOwner<T extends { id: string }>(
  env: DeskWorkerEnv,
  ownerSub: string,
  kind: 'asset' | 'font',
  limit: number
): Promise<T[]> {
  const targets = await getReadyReadTargets(resolveServiceReadDbs(env, 'data'));
  const byId = new Map<string, T>();
  for (const target of targets) {
    try {
      const rows = await target.db
        .prepare(
          `SELECT payload_json FROM workspace_r2_objects WHERE kind = ? AND owner_sub = ? ORDER BY updated_at DESC LIMIT ?`
        )
        .bind(kind, ownerSub, limit)
        .all<{ payload_json: string }>();
      for (const r of rows.results || []) {
        try {
          const parsed = JSON.parse(r.payload_json) as T;
          if (parsed?.id && !byId.has(parsed.id)) {
            byId.set(parsed.id, parsed);
          }
        } catch {
          // skip malformed
        }
      }
    } catch {
      // Try next fallback DB
    }
  }
  return Array.from(byId.values()).slice(0, limit);
}

async function upsertWorkspaceR2Object(
  env: DeskWorkerEnv,
  params: {
    id: string;
    kind: 'asset' | 'font';
    ownerSub: string;
    r2Key: string;
    payloadJson: string;
    createdAt: string;
    updatedAt: string;
  }
): Promise<boolean> {
  const target = await getReadyServiceWriteDb(env, 'data');
  if (!target) return false;
  try {
    await target.db
      .prepare(
        `INSERT INTO workspace_r2_objects (
          id, kind, owner_sub, r2_key, payload_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          r2_key = excluded.r2_key,
          payload_json = excluded.payload_json,
          updated_at = excluded.updated_at`
      )
      .bind(
        params.id,
        params.kind,
        params.ownerSub,
        params.r2Key,
        params.payloadJson,
        params.createdAt,
        params.updatedAt
      )
      .run();
    await cleanupLegacyMasterRows(env, target, [
      {
        sql: `DELETE FROM workspace_r2_objects WHERE id = ? AND kind = ? AND owner_sub = ?`,
        bindings: [params.id, params.kind, params.ownerSub],
      },
    ]);
    return true;
  } catch {
    return false;
  }
}

async function deleteWorkspaceR2ObjectEverywhere(
  env: DeskWorkerEnv,
  id: string,
  kind: 'asset' | 'font',
  ownerSub: string
): Promise<void> {
  const targets = await getReadyReadTargets(resolveServiceReadDbs(env, 'data'));
  await Promise.all(
    targets.map((target) =>
      target.db
        .prepare(`DELETE FROM workspace_r2_objects WHERE id = ? AND kind = ? AND owner_sub = ?`)
        .bind(id, kind, ownerSub)
        .run()
        .catch(() => {})
    )
  );
}

async function countRemainingR2AssetRefs(
  env: DeskWorkerEnv,
  excludeAssetId: string,
  r2Key?: string,
  sha256?: string
): Promise<number> {
  if (!r2Key && !sha256) return 0;
  const targets = await getReadyReadTargets(resolveServiceReadDbs(env, 'data'));
  const seenIds = new Set<string>();
  let remainingRefs = 0;
  for (const target of targets) {
    try {
      const allRows = await target.db
        .prepare(`SELECT id, payload_json FROM workspace_r2_objects WHERE kind = 'asset' AND id != ?`)
        .bind(excludeAssetId)
        .all<{ id: string; payload_json: string }>();
      for (const row of allRows.results || []) {
        if (!row.id || seenIds.has(row.id)) continue;
        seenIds.add(row.id);
        try {
          const other = JSON.parse(row.payload_json) as WorkspaceAssetItem;
          if (other.isShortcut) continue;
          if ((r2Key && other.r2Key === r2Key) || (sha256 && other.sha256 === sha256)) {
            remainingRefs += 1;
          }
        } catch {
          // ignore malformed row
        }
      }
    } catch {
      // continue across shards
    }
  }
  return remainingRefs;
}

async function ensureWorkspaceR2Table(env: DeskWorkerEnv): Promise<boolean> {
  const dataTarget = await getReadyServiceWriteDb(env, 'data');
  if (env.DESK_DB) {
    await ensureD1SchemaReady(env.DESK_DB, 'DESK_DB', 'master');
  }
  return Boolean(dataTarget || env.DESK_DB);
}

async function ensureTieredStorageTables(env: DeskWorkerEnv): Promise<boolean> {
  const formsTarget = await getReadyAppWriteDb(env, 'forms');
  const masterOk = env.DESK_DB ? await ensureD1SchemaReady(env.DESK_DB, 'DESK_DB', 'master') : false;
  return Boolean(formsTarget || masterOk);
}

async function ensureSafetyTables(env: DeskWorkerEnv): Promise<boolean> {
  return ensureD1SchemaReady(env.DESK_DB, 'DESK_DB', 'master');
}

async function ensureUnifiedLogTables(env: DeskWorkerEnv): Promise<boolean> {
  const [anfTarget, chatTarget, masterOk] = await Promise.all([
    getReadyServiceWriteDb(env, 'anf'),
    getReadyAppWriteDb(env, 'chat'),
    env.DESK_DB ? ensureD1SchemaReady(env.DESK_DB, 'DESK_DB', 'master') : Promise.resolve(false),
  ]);
  return Boolean(anfTarget || chatTarget || masterOk);
}

function resolveWorkerUserFormPrefsKey(user: { sub?: string; email?: string }): string {
  const email = normalizeSsoEmail(user.email || '');
  if (email) return `email:${email}`;
  const sub = String(user.sub || '').trim().toLowerCase();
  return sub ? `sub:${sub}` : 'anonymous';
}

async function ensureUserFormPrefsTable(env: DeskWorkerEnv): Promise<boolean> {
  const formsTarget = await getReadyAppWriteDb(env, 'forms');
  const masterOk = env.DESK_DB ? await ensureD1SchemaReady(env.DESK_DB, 'DESK_DB', 'master') : false;
  return Boolean(formsTarget || masterOk);
}

async function loadUserFormPreferencesD1(
  env: DeskWorkerEnv,
  user: { sub?: string; email?: string }
): Promise<FormPreferencesConfig | null> {
  const candidates = await getReadyReadTargets(resolveAppReadDbs(env, 'forms'));
  const key = resolveWorkerUserFormPrefsKey(user);
  for (const target of candidates) {
    try {
      const row = await target.db
        .prepare(`SELECT preferences_json FROM user_form_preferences WHERE user_key = ? LIMIT 1`)
        .bind(key)
        .first<{ preferences_json?: string }>();
      if (row?.preferences_json) {
        const parsed = JSON.parse(row.preferences_json) as Partial<FormPreferencesConfig>;
        return normalizeFormPreferences(parsed);
      }
    } catch {
      // Try Master fallback
    }
  }
  return null;
}

async function saveUserFormPreferencesD1(
  env: DeskWorkerEnv,
  user: { sub?: string; email?: string },
  prefs: FormPreferencesConfig
): Promise<void> {
  const target = await getReadyAppWriteDb(env, 'forms');
  if (!target) return;
  const key = resolveWorkerUserFormPrefsKey(user);
  const nowIso = new Date().toISOString();
  await target.db
    .prepare(
      `INSERT INTO user_form_preferences (user_key, preferences_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(user_key) DO UPDATE SET
         preferences_json = excluded.preferences_json,
         updated_at = excluded.updated_at`
    )
    .bind(key, JSON.stringify(prefs), nowIso)
    .run();
  await cleanupLegacyMasterRows(env, target, [
    { sql: `DELETE FROM user_form_preferences WHERE user_key = ?`, bindings: [key] },
  ]);
}

async function d1UpsertLogMaster(
  env: DeskWorkerEnv,
  input: {
    entityType: LogMasterRecord['entityType'];
    entityId: string;
    ownerSub: string;
    title: string;
    docType?: DeskDocType;
    latestRevId?: string | null;
    nowIso: string;
  }
): Promise<string> {
  const masterId = `${input.entityType}:${input.entityId}`;
  const logDb = await resolveAnfLogDb(env);
  if (!logDb) return masterId;
  await logDb.prepare(
    `INSERT INTO log_masters (master_id, entity_type, entity_id, doc_type, owner_sub, title, latest_rev_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(master_id) DO UPDATE SET
       title = excluded.title,
       owner_sub = excluded.owner_sub,
       latest_rev_id = COALESCE(excluded.latest_rev_id, log_masters.latest_rev_id),
       updated_at = excluded.updated_at`
  )
    .bind(
      masterId,
      input.entityType,
      input.entityId,
      input.docType || null,
      input.ownerSub,
      input.title.slice(0, 160),
      input.latestRevId || null,
      input.nowIso,
      input.nowIso
    )
    .run();
  return masterId;
}

async function d1RecordUnifiedEvent(
  env: DeskWorkerEnv,
  input: {
    id?: string;
    ownerSub: string;
    entityType?: LogMasterRecord['entityType'];
    entityId?: string;
    docType?: DeskDocType;
    title: string;
    domain: UnifiedLogDomain;
    actionCode: string;
    storageStrategy?: CowStorageStrategy;
    category?: ExportCategory;
    format?: string;
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
    deltaBytes?: number;
    logicalFullBytes?: number;
    cowRevId?: string;
    recordCount?: number;
    summaryNote?: string;
    metaDelta?: Record<string, unknown>;
    actorSub?: string;
    actorName: string;
    actorEmail?: string;
    createdAt?: string;
  }
): Promise<UnifiedAuditLogEvent | null> {
  const logDb = await resolveAnfLogDb(env);
  if (!logDb) return null;
  const nowIso = input.createdAt || new Date().toISOString();
  const entityType: LogMasterRecord['entityType'] =
    input.entityType ||
    (input.domain === 'vault_anf'
      ? 'vault'
      : input.domain === 'moderation'
      ? 'moderation'
      : input.domain === 'citation'
      ? 'citation'
      : input.domain === 'ecosystem'
      ? 'ecosystem'
      : input.domain === 'workspace_assets'
      ? 'asset'
      : 'document');
  const entityId = input.entityId || `${input.domain}_root`;
  const masterId = await d1UpsertLogMaster(env, {
    entityType,
    entityId,
    ownerSub: input.ownerSub,
    title: input.title,
    docType: input.docType,
    nowIso,
  });

  const classified = input.fileName ? classifyExportFile(input.fileName, input.mimeType) : undefined;
  const cleanMeta =
    input.domain === 'vault_anf' && input.metaDelta
      ? sanitizeVaultAuditMeta(input.metaDelta)
      : input.metaDelta;
  const metaJson = cleanMeta ? JSON.stringify(cleanMeta) : null;
  const safeMetaBytes = metaJson ? utf8ByteLength(metaJson) : 0;

  let linkedCowRevId = input.cowRevId;
  if (!linkedCowRevId && input.domain === 'export' && input.entityId) {
    const latest = await logDb.prepare(
      `SELECT rev_id FROM cow_revision_deltas WHERE doc_id = ? ORDER BY created_at DESC LIMIT 1`
    )
      .bind(input.entityId)
      .first<{ rev_id: string }>();
    if (latest?.rev_id) linkedCowRevId = latest.rev_id;
  }

  const strategy: CowStorageStrategy =
    input.storageStrategy ||
    (input.domain === 'chat' || input.domain === 'forms'
      ? 'append_only'
      : linkedCowRevId
      ? 'cow_symlink'
      : 'metadata_only');

  const id = input.id || `ulog_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const event: UnifiedAuditLogEvent = {
    id,
    masterId,
    ownerSub: input.ownerSub,
    domain: input.domain,
    actionCode: input.actionCode.slice(0, 64),
    storageStrategy: strategy,
    entityId: input.entityId,
    docType: input.docType,
    title: input.title.slice(0, 160),
    category: input.category || classified?.category,
    format: input.format || classified?.format,
    fileName: input.fileName?.slice(0, 180),
    mimeType: input.mimeType?.slice(0, 120),
    sizeBytes: typeof input.sizeBytes === 'number' ? Math.max(0, input.sizeBytes) : undefined,
    deltaBytes: typeof input.deltaBytes === 'number' ? Math.max(0, input.deltaBytes) : safeMetaBytes,
    logicalFullBytes:
      typeof input.logicalFullBytes === 'number' ? Math.max(0, input.logicalFullBytes) : undefined,
    cowRevId: linkedCowRevId,
    recordCount: typeof input.recordCount === 'number' ? Math.max(0, input.recordCount) : undefined,
    summaryNote: input.summaryNote?.slice(0, 240),
    metaDelta: cleanMeta,
    actorSub: input.actorSub,
    actorName: (input.actorName || 'VZ Desk User').slice(0, 80),
    actorEmail: input.actorEmail?.slice(0, 120),
    createdAt: nowIso,
    syncStatus: 'synced',
  };

  await logDb.prepare(
    `INSERT OR REPLACE INTO unified_audit_logs (
       id, master_id, owner_sub, domain, action_code, storage_strategy,
       entity_id, doc_type, title, category, format, file_name, mime_type,
       size_bytes, delta_bytes, logical_full_bytes, cow_rev_id, record_count,
       summary_note, meta_delta_json, actor_sub, actor_name, actor_email, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      event.id,
      event.masterId,
      event.ownerSub,
      event.domain,
      event.actionCode,
      event.storageStrategy,
      event.entityId || null,
      event.docType || null,
      event.title,
      event.category || null,
      event.format || null,
      event.fileName || null,
      event.mimeType || null,
      event.sizeBytes ?? null,
      event.deltaBytes ?? 0,
      event.logicalFullBytes ?? null,
      event.cowRevId || null,
      event.recordCount ?? null,
      event.summaryNote || null,
      metaJson,
      event.actorSub || null,
      event.actorName,
      event.actorEmail || null,
      event.createdAt
    )
    .run();

  return event;
}

function mapD1CowRevisionRow(r: Record<string, unknown>): CowRevisionDeltaRecord {
  return {
    revId: String(r.rev_id),
    masterId: String(r.master_id),
    docId: String(r.doc_id),
    version: Number(r.version || 1),
    baseBlobHash: String(r.base_blob_hash),
    parentRevId: r.parent_rev_id ? String(r.parent_rev_id) : null,
    chainDepth: Number(r.chain_depth || 0),
    strategy: String(r.strategy) as CowStorageStrategy,
    deltaJson: String(r.delta_json || '[]'),
    changedKeys: JSON.parse(String(r.changed_keys_json || '[]')) as string[],
    deltaBytes: Number(r.delta_bytes || 0),
    logicalFullBytes: Number(r.logical_full_bytes || 0),
    isNamedSnapshot: Boolean(Number(r.is_named_snapshot || 0)),
    snapshotNote: r.snapshot_note ? String(r.snapshot_note) : undefined,
    storageTier: r.storage_tier === 'r2_gzip' ? 'r2_gzip' : 'd1_hot',
    archiveKey: r.archive_key ? String(r.archive_key) : undefined,
    compressedBytes:
      typeof r.compressed_bytes === 'number' ? Number(r.compressed_bytes) : undefined,
    actorSub: String(r.actor_sub || ''),
    actorName: String(r.actor_name || ''),
    summaryLabel: String(r.summary_label || ''),
    createdAt: String(r.created_at),
  };
}

async function d1ArchiveColdCowRevisionsToR2(env: DeskWorkerEnv, docId: string): Promise<void> {
  if (!env.DESK_R2) return;
  const targets = await getReadyReadTargets(resolveServiceReadDbs(env, 'anf'));
  if (targets.length === 0) return;
  for (const target of targets) {
    try {
      // Keep newest COW_HOT_REVISION_WINDOW revisions hot in D1; gzip-archive older deltas to R2 indefinitely (zero deletion!)
      const coldRows = await target.db
        .prepare(
          `SELECT rev_id, delta_json FROM cow_revision_deltas
           WHERE doc_id = ? AND (storage_tier IS NULL OR storage_tier = 'd1_hot')
           ORDER BY created_at DESC
           LIMIT 25 OFFSET ?`
        )
        .bind(docId, COW_HOT_REVISION_WINDOW)
        .all<{ rev_id: string; delta_json: string }>();
      for (const row of coldRows.results || []) {
        const archiveKey = `cow-archive/${docId}/${row.rev_id}.json.gz`;
        const gzBytes = await gzipCompressUtf8(row.delta_json || '[]');
        await env.DESK_R2.put(archiveKey, gzBytes, {
          httpMetadata: { contentType: 'application/gzip' },
          customMetadata: { documentId: docId, revId: row.rev_id },
        });
        await target.db
          .prepare(
            `UPDATE cow_revision_deltas
             SET storage_tier = 'r2_gzip', archive_key = ?, compressed_bytes = ?, delta_json = '[]'
             WHERE rev_id = ?`
          )
          .bind(archiveKey, gzBytes.byteLength, row.rev_id)
          .run();
      }
    } catch {
      // Keep inline in D1 if R2 archival fails transiently
    }
  }
}

async function d1FindCowRevisionAcrossAnfTargets(
  targets: readonly { db: D1Database }[],
  docId: string,
  revId: string
): Promise<{ db: D1Database; row: Record<string, unknown> } | null> {
  for (const t of targets) {
    try {
      const row = await t.db
        .prepare(`SELECT * FROM cow_revision_deltas WHERE doc_id = ? AND rev_id = ?`)
        .bind(docId, revId)
        .first<Record<string, unknown>>();
      if (row) return { db: t.db, row };
    } catch {
      // Try next fallback target
    }
  }
  return null;
}

async function d1ReconstructRevisionPayload(
  env: DeskWorkerEnv,
  docId: string,
  revId: string
): Promise<{ revision: CowRevisionDeltaRecord; payload: Record<string, unknown> } | null> {
  const targets = await getReadyReadTargets(resolveServiceReadDbs(env, 'anf'));
  if (targets.length === 0) return null;
  const targetHit = await d1FindCowRevisionAcrossAnfTargets(targets, docId, revId);
  if (!targetHit) return null;
  const target = mapD1CowRevisionRow(targetHit.row);

  const chain: CowRevisionDeltaRecord[] = [];
  let cur: CowRevisionDeltaRecord | undefined = target;
  let guard = 0;
  while (cur && guard < 60) {
    chain.unshift(cur);
    if (cur.chainDepth === 0 || !cur.parentRevId) break;
    const parentHit = await d1FindCowRevisionAcrossAnfTargets(targets, docId, cur.parentRevId);
    cur = parentHit ? mapD1CowRevisionRow(parentHit.row) : undefined;
    guard += 1;
  }

  let blobRow: { payload_text: string; storage_tier?: string; archive_key?: string } | null = null;
  for (const t of targets) {
    try {
      const hit = await t.db
        .prepare(`SELECT payload_text, storage_tier, archive_key FROM cow_master_blobs WHERE blob_hash = ?`)
        .bind(chain[0].baseBlobHash)
        .first<{ payload_text: string; storage_tier?: string; archive_key?: string }>();
      if (hit) {
        blobRow = hit;
        break;
      }
    } catch {
      // Try next fallback target
    }
  }
  if (!blobRow) return null;

  let basePayloadText = blobRow.payload_text;
  if (blobRow.storage_tier === 'r2_gzip' && blobRow.archive_key && env.DESK_R2) {
    const r2Obj = await env.DESK_R2.get(blobRow.archive_key);
    if (r2Obj) {
      basePayloadText = await gzipDecompressToUtf8(new Uint8Array(await r2Obj.arrayBuffer()));
    }
  }

  const inflatedChain: CowRevisionDeltaRecord[] = [];
  for (const rev of chain.slice(1)) {
    if (rev.storageTier === 'r2_gzip' && rev.archiveKey && env.DESK_R2) {
      const r2Obj = await env.DESK_R2.get(rev.archiveKey);
      if (r2Obj) {
        const deltaJson = await gzipDecompressToUtf8(new Uint8Array(await r2Obj.arrayBuffer()));
        inflatedChain.push({ ...rev, deltaJson });
        continue;
      }
    }
    inflatedChain.push(rev);
  }

  const payload = reconstructCowPayload(basePayloadText, inflatedChain);
  return { revision: target, payload };
}

async function d1PromoteRevisionToKeyframe(
  env: DeskWorkerEnv,
  docId: string,
  revId: string
): Promise<boolean> {
  const targets = await getReadyReadTargets(resolveServiceReadDbs(env, 'anf'));
  if (targets.length === 0) return false;
  const targetHit = await d1FindCowRevisionAcrossAnfTargets(targets, docId, revId);
  if (!targetHit) return false;
  const holderDb = targetHit.db;

  const reconstructed = await d1ReconstructRevisionPayload(env, docId, revId);
  if (!reconstructed) return false;

  const payloadText = JSON.stringify(reconstructed.payload);
  const byteSize = utf8ByteLength(payloadText);
  const blobHash = sha256HexSync(payloadText);

  await holderDb
    .prepare(
      `INSERT OR IGNORE INTO cow_master_blobs
       (blob_hash, owner_sub, encoding, payload_text, byte_size, ref_count, storage_tier, created_at)
       VALUES (?, ?, 'json', ?, ?, 1, 'd1_hot', ?)`
    )
    .bind(
      blobHash,
      reconstructed.revision.actorSub,
      payloadText,
      byteSize,
      reconstructed.revision.createdAt
    )
    .run();

  if (reconstructed.revision.storageTier === 'r2_gzip' && reconstructed.revision.archiveKey && env.DESK_R2) {
    await env.DESK_R2.delete(reconstructed.revision.archiveKey).catch(() => {});
  }

  await holderDb
    .prepare(
      `UPDATE cow_revision_deltas
       SET base_blob_hash = ?, parent_rev_id = NULL, chain_depth = 0, strategy = 'cow_keyframe',
           delta_json = '[]', delta_bytes = 0, logical_full_bytes = ?,
           storage_tier = 'd1_hot', archive_key = NULL, compressed_bytes = NULL
       WHERE doc_id = ? AND rev_id = ?`
    )
    .bind(blobHash, byteSize, docId, revId)
    .run();

  // Re-root any child delta revisions on the same shard so chain_depth and base_blob_hash stay accurate
  const allDocRevsRes = await holderDb
    .prepare(`SELECT rev_id, parent_rev_id, chain_depth FROM cow_revision_deltas WHERE doc_id = ?`)
    .bind(docId)
    .all<{ rev_id: string; parent_rev_id: string | null; chain_depth: number }>();
  const rows = allDocRevsRes.results || [];
  const queue: Array<{ id: string; depth: number }> = [{ id: revId, depth: 0 }];
  const visited = new Set<string>([revId]);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const row of rows) {
      if (row.parent_rev_id === cur.id && Number(row.chain_depth) > 0 && !visited.has(row.rev_id)) {
        visited.add(row.rev_id);
        const nextDepth = cur.depth + 1;
        await holderDb
          .prepare(
            `UPDATE cow_revision_deltas SET base_blob_hash = ?, chain_depth = ? WHERE doc_id = ? AND rev_id = ?`
          )
          .bind(blobHash, nextDepth, docId, row.rev_id)
          .run();
        queue.push({ id: row.rev_id, depth: nextDepth });
      }
    }
  }
  return true;
}

async function d1GarbageCollectBlobs(env: DeskWorkerEnv, ownerSub: string): Promise<number> {
  const targets = await getReadyReadTargets(resolveServiceReadDbs(env, 'anf'));
  if (targets.length === 0) return 0;

  // Gather referenced blob hashes across BOTH DB_ANF and Master DB before deleting any blob
  const referencedHashes = new Set<string>();
  for (const target of targets) {
    try {
      const refs = await target.db
        .prepare(`SELECT DISTINCT base_blob_hash FROM cow_revision_deltas`)
        .all<{ base_blob_hash: string }>();
      for (const r of refs.results || []) {
        if (r.base_blob_hash) referencedHashes.add(r.base_blob_hash);
      }
    } catch {
      // continue
    }
  }

  let deletedCount = 0;
  for (const target of targets) {
    try {
      const ownerBlobs = await target.db
        .prepare(`SELECT blob_hash, archive_key FROM cow_master_blobs WHERE owner_sub = ?`)
        .bind(ownerSub)
        .all<{ blob_hash: string; archive_key?: string | null }>();
      for (const row of ownerBlobs.results || []) {
        if (referencedHashes.has(row.blob_hash)) continue;
        if (row.archive_key && env.DESK_R2) {
          await env.DESK_R2.delete(row.archive_key).catch(() => {});
        }
        await target.db
          .prepare(`DELETE FROM cow_master_blobs WHERE blob_hash = ? AND owner_sub = ?`)
          .bind(row.blob_hash, ownerSub)
          .run();
        deletedCount += 1;
      }
    } catch {
      // continue
    }
  }
  return deletedCount;
}

async function d1DeleteCowRevisionSafe(
  env: DeskWorkerEnv,
  docId: string,
  revId: string,
  callerSub: string
): Promise<boolean> {
  const targets = await getReadyReadTargets(resolveServiceReadDbs(env, 'anf'));
  if (targets.length === 0) return false;
  const targetHit = await d1FindCowRevisionAcrossAnfTargets(targets, docId, revId);
  if (!targetHit) return false;
  const holderDb = targetHit.db;
  const target = mapD1CowRevisionRow(targetHit.row);

  let masterRow: { owner_sub: string } | null = null;
  for (const t of targets) {
    try {
      const hit = await t.db
        .prepare(`SELECT owner_sub FROM log_masters WHERE master_id = ?`)
        .bind(target.masterId)
        .first<{ owner_sub: string }>();
      if (hit) {
        masterRow = hit;
        break;
      }
    } catch {
      // continue
    }
  }
  if (masterRow && masterRow.owner_sub !== callerSub && target.actorSub !== callerSub) {
    return false;
  }

  const childRows = await holderDb
    .prepare(`SELECT rev_id, chain_depth FROM cow_revision_deltas WHERE doc_id = ? AND parent_rev_id = ?`)
    .bind(docId, revId)
    .all<{ rev_id: string; chain_depth: number }>();

  for (const child of childRows.results || []) {
    if (Number(child.chain_depth) > 0) {
      await d1PromoteRevisionToKeyframe(env, docId, child.rev_id);
    } else {
      await holderDb
        .prepare(`UPDATE cow_revision_deltas SET parent_rev_id = ? WHERE doc_id = ? AND rev_id = ?`)
        .bind(target.parentRevId ?? null, docId, child.rev_id)
        .run();
    }
  }

  if (target.archiveKey && env.DESK_R2) {
    await env.DESK_R2.delete(target.archiveKey).catch(() => {});
  }
  await holderDb
    .prepare(`DELETE FROM cow_revision_deltas WHERE doc_id = ? AND rev_id = ?`)
    .bind(docId, revId)
    .run();
  await Promise.all(
    targets.map((t) =>
      t.db
        .prepare(`UPDATE unified_audit_logs SET cow_rev_id = NULL WHERE cow_rev_id = ? AND owner_sub = ?`)
        .bind(revId, callerSub)
        .run()
        .catch(() => {})
    )
  );
  await d1GarbageCollectBlobs(env, callerSub);
  return true;
}

async function d1PruneOlderCowRevisions(
  env: DeskWorkerEnv,
  callerSub: string
): Promise<{ prunedRevisions: number; prunedBlobs: number; affectedDocIds: string[] }> {
  const targets = await getReadyReadTargets(resolveServiceReadDbs(env, 'anf'));
  if (targets.length === 0) return { prunedRevisions: 0, prunedBlobs: 0, affectedDocIds: [] };

  let prunedRevisions = 0;
  const affectedDocIdSet = new Set<string>();

  for (const target of targets) {
    try {
      const docsRes = await target.db
        .prepare(
          `SELECT DISTINCT d.doc_id
           FROM cow_revision_deltas d
           LEFT JOIN log_masters m ON m.master_id = d.master_id
           WHERE m.owner_sub = ? OR (m.owner_sub IS NULL AND d.actor_sub = ?)`
        )
        .bind(callerSub, callerSub)
        .all<{ doc_id: string }>();

      for (const row of docsRes.results || []) {
        const docId = row.doc_id;
        const revsRes = await target.db
          .prepare(
            `SELECT rev_id, chain_depth, strategy, archive_key FROM cow_revision_deltas
             WHERE doc_id = ? ORDER BY created_at DESC`
          )
          .bind(docId)
          .all<{ rev_id: string; chain_depth: number; strategy: string; archive_key?: string | null }>();
        const revs = revsRes.results || [];
        if (revs.length <= 1) continue;

        const newest = revs[0];
        if (Number(newest.chain_depth) > 0 || newest.strategy === 'cow_delta') {
          await d1PromoteRevisionToKeyframe(env, docId, newest.rev_id);
        } else {
          await target.db
            .prepare(`UPDATE cow_revision_deltas SET parent_rev_id = NULL WHERE doc_id = ? AND rev_id = ?`)
            .bind(docId, newest.rev_id)
            .run();
        }

        const older = revs.slice(1);
        for (const oldRev of older) {
          if (oldRev.archive_key && env.DESK_R2) {
            await env.DESK_R2.delete(oldRev.archive_key).catch(() => {});
          }
          await target.db
            .prepare(`DELETE FROM cow_revision_deltas WHERE doc_id = ? AND rev_id = ?`)
            .bind(docId, oldRev.rev_id)
            .run();
          await Promise.all(
            targets.map((t) =>
              t.db
                .prepare(
                  `UPDATE unified_audit_logs SET cow_rev_id = NULL WHERE cow_rev_id = ? AND owner_sub = ?`
                )
                .bind(oldRev.rev_id, callerSub)
                .run()
                .catch(() => {})
            )
          );
          prunedRevisions += 1;
        }
        affectedDocIdSet.add(docId);
      }
    } catch {
      // continue across shards
    }
  }

  const prunedBlobs = await d1GarbageCollectBlobs(env, callerSub);
  return { prunedRevisions, prunedBlobs, affectedDocIds: Array.from(affectedDocIdSet) };
}

async function d1ComputeUnifiedLogStats(
  env: DeskWorkerEnv,
  userSub: string,
  isOwner: boolean
): Promise<UnifiedLogStorageStats> {
  const targets = await getReadyReadTargets(resolveServiceReadDbs(env, 'anf'));
  if (targets.length === 0) {
    return {
      totalEvents: 0,
      totalCowRevisions: 0,
      totalAppendOnlyEvents: 0,
      uniqueMasterBlobs: 0,
      cowStoredBytes: 0,
      cowLogicalBytes: 0,
      savedBytes: 0,
      savedPercent: 0,
    };
  }

  const seenEventIds = new Set<string>();
  let totalAppendOnlyEvents = 0;
  const seenRevIds = new Set<string>();
  const revisions: Array<{ baseBlobHash: string; deltaBytes: number; logicalFullBytes: number }> = [];
  const seenBlobHashes = new Set<string>();
  const blobs: Array<{ blobHash: string; byteSize: number }> = [];

  for (const target of targets) {
    try {
      const evtRows = await target.db
        .prepare(
          `SELECT id, storage_strategy FROM unified_audit_logs
           WHERE (owner_sub = ? OR actor_sub = ? OR (? = 1 AND domain = 'moderation'))
           LIMIT 2000`
        )
        .bind(userSub, userSub, isOwner ? 1 : 0)
        .all<{ id: string; storage_strategy?: string }>();
      for (const e of evtRows.results || []) {
        if (!e.id || seenEventIds.has(e.id)) continue;
        seenEventIds.add(e.id);
        if (e.storage_strategy === 'append_only') totalAppendOnlyEvents += 1;
      }
    } catch {
      // continue
    }
    try {
      const revRows = await target.db
        .prepare(
          `SELECT rev_id, base_blob_hash, delta_bytes, logical_full_bytes FROM cow_revision_deltas WHERE actor_sub = ? LIMIT 1000`
        )
        .bind(userSub)
        .all<Record<string, unknown>>();
      for (const r of revRows.results || []) {
        const revId = String(r.rev_id || '');
        if (!revId || seenRevIds.has(revId)) continue;
        seenRevIds.add(revId);
        revisions.push({
          baseBlobHash: String(r.base_blob_hash),
          deltaBytes: Number(r.delta_bytes || 0),
          logicalFullBytes: Number(r.logical_full_bytes || 0),
        });
      }
    } catch {
      // continue
    }
    try {
      const blobRows = await target.db
        .prepare(`SELECT blob_hash, byte_size FROM cow_master_blobs WHERE owner_sub = ? LIMIT 1000`)
        .bind(userSub)
        .all<Record<string, unknown>>();
      for (const b of blobRows.results || []) {
        const hash = String(b.blob_hash || '');
        if (!hash || seenBlobHashes.has(hash)) continue;
        seenBlobHashes.add(hash);
        blobs.push({
          blobHash: hash,
          byteSize: Number(b.byte_size || 0),
        });
      }
    } catch {
      // continue
    }
  }

  return computeCowStorageStats({
    totalEvents: seenEventIds.size,
    totalAppendOnlyEvents,
    revisions,
    blobs,
  });
}

async function d1RecordDocumentCowChange(
  env: DeskWorkerEnv,
  params: {
    doc: DeskDocument;
    previousDoc?: DeskDocument | null;
    actionCode: string;
    summaryLabel: string;
    actorSub: string;
    actorName: string;
    actorEmail?: string;
    isNamedSnapshot?: boolean;
    snapshotNote?: string;
  }
): Promise<string | undefined> {
  const anfTarget = await getReadyServiceWriteDb(env, 'anf');
  if (!anfTarget) return undefined;
  const anfDb = anfTarget.db;
  const nowIso = new Date().toISOString();
  const ownerSub = params.doc.ownerSub || params.actorSub;

  if (isAppendOnlyDocType(params.doc.type)) {
    const chatDb = await resolveChatEventsDb(env);
    let appended = 0;
    const prevIds = new Set<string>();
    for (const ch of params.previousDoc?.chatData?.channels || []) {
      for (const m of ch.messages) prevIds.add(m.id);
    }
    for (const ch of params.doc.chatData?.channels || []) {
      for (const m of ch.messages) {
        if (prevIds.has(m.id) || !chatDb) continue;
        const seqRow = await chatDb
          .prepare(
            `SELECT COALESCE(MAX(seq_id), 0) AS max_seq FROM chat_message_events WHERE document_id = ? AND channel_id = ?`
          )
          .bind(params.doc.id, ch.id)
          .first<{ max_seq: number }>();
        const nextSeq = Number(seqRow?.max_seq || 0) + 1;
        await chatDb
          .prepare(
            `INSERT OR IGNORE INTO chat_message_events
               (id, document_id, channel_id, channel_name, seq_id, sender_sub, sender_name, sender_email, message_text, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            m.id,
            params.doc.id,
            ch.id,
            ch.name.slice(0, 80),
            nextSeq,
            params.actorSub,
            (m.senderName || 'User').slice(0, 80),
            (m.senderEmail || '').slice(0, 120),
            String(m.text || '').slice(0, 4000),
            m.sentAt || nowIso
          )
          .run();
        appended += 1;
      }
    }
    await d1RecordUnifiedEvent(env, {
      ownerSub,
      entityType: 'document',
      entityId: params.doc.id,
      docType: 'chat',
      title: params.doc.title,
      domain: 'chat',
      actionCode: params.actionCode,
      storageStrategy: 'append_only',
      recordCount: appended > 0 ? appended : undefined,
      summaryNote: params.summaryLabel,
      actorSub: params.actorSub,
      actorName: params.actorName,
      actorEmail: params.actorEmail,
      createdAt: nowIso,
    });
    return undefined;
  }

  const masterId = await d1UpsertLogMaster(env, {
    entityType: params.doc.tags?.includes('vz-cite') ? 'citation' : 'document',
    entityId: params.doc.id,
    ownerSub,
    title: params.doc.title,
    docType: params.doc.type,
    nowIso,
  });

  // Read latest revision & existing blobs strictly from `anfDb` so new chains in DB_ANF
  // always start with a self-contained keyframe/blob inside DB_ANF (zero broken cross-DB links).
  const latestRow = await anfDb
    .prepare(`SELECT * FROM cow_revision_deltas WHERE doc_id = ? ORDER BY created_at DESC LIMIT 1`)
    .bind(params.doc.id)
    .first<Record<string, unknown>>();

  const latestRevision: CowRevisionDeltaRecord | null = latestRow
    ? mapD1CowRevisionRow(latestRow)
    : null;

  const blobCache = new Map<string, CowMasterBlobRecord>();
  const existingHashes = await anfDb
    .prepare(
      `SELECT blob_hash, owner_sub, encoding, byte_size, ref_count, created_at
       FROM cow_master_blobs WHERE owner_sub = ? ORDER BY created_at DESC LIMIT 60`
    )
    .bind(ownerSub)
    .all<Record<string, unknown>>();
  for (const b of existingHashes.results || []) {
    blobCache.set(String(b.blob_hash), {
      blobHash: String(b.blob_hash),
      ownerSub: String(b.owner_sub),
      encoding: 'json',
      payloadText: '',
      byteSize: Number(b.byte_size || 0),
      refCount: Number(b.ref_count || 1),
      createdAt: String(b.created_at || nowIso),
    });
  }

  const isNamedSnapshot = Boolean(params.isNamedSnapshot || params.actionCode === 'snapshot');
  const canCoalesce = shouldCoalesceCowRevision({
    latestRevision,
    incomingActorSub: params.actorSub,
    incomingActionCode: params.actionCode,
    incomingIsNamedSnapshot: isNamedSnapshot,
    nowIso,
  });

  let committedRevision: CowRevisionDeltaRecord | undefined;
  let didCoalesce = false;

  if (canCoalesce && latestRevision && latestRevision.parentRevId) {
    const parentRec = await d1ReconstructRevisionPayload(
      env,
      params.doc.id,
      latestRevision.parentRevId
    );
    if (parentRec) {
      const coalescedPlan = planCowRevisionCommit({
        revId: latestRevision.revId,
        masterId,
        doc: params.doc,
        previousDoc: parentRec.payload as unknown as DeskDocument,
        latestRevision: parentRec.revision,
        existingBlobLookup: (hash) => blobCache.get(hash),
        actorSub: params.actorSub,
        actorName: params.actorName,
        actionCode: params.actionCode,
        summaryLabel: params.summaryLabel,
        isNamedSnapshot: false,
        sessionStartedAt: latestRevision.sessionStartedAt || latestRevision.createdAt,
        nowIso,
      });
      if (coalescedPlan.newBlob) {
        await anfDb
          .prepare(
            `INSERT OR IGNORE INTO cow_master_blobs (blob_hash, owner_sub, encoding, payload_text, byte_size, ref_count, storage_tier, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 'd1_hot', ?)`
          )
          .bind(
            coalescedPlan.newBlob.blobHash,
            coalescedPlan.newBlob.ownerSub,
            coalescedPlan.newBlob.encoding,
            coalescedPlan.newBlob.payloadText,
            coalescedPlan.newBlob.byteSize,
            1,
            coalescedPlan.newBlob.createdAt
          )
          .run();
      }
      if (coalescedPlan.revision) {
        const r = coalescedPlan.revision;
        await anfDb
          .prepare(
            `UPDATE cow_revision_deltas
             SET version = ?, base_blob_hash = ?, chain_depth = ?, strategy = ?,
                 delta_json = ?, changed_keys_json = ?, delta_bytes = ?, logical_full_bytes = ?,
                 summary_label = ?, created_at = ?
             WHERE rev_id = ?`
          )
          .bind(
            r.version,
            r.baseBlobHash,
            r.chainDepth,
            r.strategy,
            r.deltaJson,
            JSON.stringify(r.changedKeys),
            r.deltaBytes,
            r.logicalFullBytes,
            r.summaryLabel,
            r.createdAt,
            r.revId
          )
          .run();
        committedRevision = r;
        didCoalesce = true;
      }
    }
  }

  if (!committedRevision) {
    const revId = `rev_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const plan = planCowRevisionCommit({
      revId,
      masterId,
      doc: params.doc,
      previousDoc: params.previousDoc,
      latestRevision,
      existingBlobLookup: (hash) => blobCache.get(hash),
      actorSub: params.actorSub,
      actorName: params.actorName,
      actionCode: params.actionCode,
      summaryLabel: params.summaryLabel,
      isNamedSnapshot,
      snapshotNote: params.snapshotNote,
      sessionStartedAt: nowIso,
      nowIso,
    });

    if (plan.newBlob) {
      await anfDb
        .prepare(
          `INSERT OR IGNORE INTO cow_master_blobs (blob_hash, owner_sub, encoding, payload_text, byte_size, ref_count, storage_tier, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'd1_hot', ?)`
        )
        .bind(
          plan.newBlob.blobHash,
          plan.newBlob.ownerSub,
          plan.newBlob.encoding,
          plan.newBlob.payloadText,
          plan.newBlob.byteSize,
          1,
          plan.newBlob.createdAt
        )
        .run();
    } else if (plan.incrementBlobHash) {
      await anfDb
        .prepare(`UPDATE cow_master_blobs SET ref_count = ref_count + 1 WHERE blob_hash = ?`)
        .bind(plan.incrementBlobHash)
        .run();
    }

    if (plan.revision) {
      const r = plan.revision;
      await anfDb
        .prepare(
          `INSERT INTO cow_revision_deltas (
             rev_id, master_id, doc_id, version, base_blob_hash, parent_rev_id, chain_depth,
             strategy, delta_json, changed_keys_json, delta_bytes, logical_full_bytes,
             is_named_snapshot, snapshot_note, storage_tier,
             actor_sub, actor_name, summary_label, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'd1_hot', ?, ?, ?, ?)`
        )
        .bind(
          r.revId,
          r.masterId,
          r.docId,
          r.version,
          r.baseBlobHash,
          r.parentRevId || null,
          r.chainDepth,
          r.strategy,
          r.deltaJson,
          JSON.stringify(r.changedKeys),
          r.deltaBytes,
          r.logicalFullBytes,
          r.isNamedSnapshot ? 1 : 0,
          r.snapshotNote || null,
          r.actorSub,
          r.actorName,
          r.summaryLabel,
          r.createdAt
        )
        .run();

      await d1UpsertLogMaster(env, {
        entityType: params.doc.tags?.includes('vz-cite') ? 'citation' : 'document',
        entityId: params.doc.id,
        ownerSub,
        title: params.doc.title,
        docType: params.doc.type,
        latestRevId: r.revId,
        nowIso,
      });
      committedRevision = r;
      await d1ArchiveColdCowRevisionsToR2(env, params.doc.id);
    }
  }

  const metaDelta: Record<string, unknown> = {
    version: params.doc.version,
    changedKeys: committedRevision?.changedKeys || [],
    chainDepth: committedRevision?.chainDepth ?? 0,
    isNamedSnapshot: isNamedSnapshot || undefined,
  };

  let updatedUnifiedInPlace = false;
  if (didCoalesce && committedRevision) {
    const updRes = await anfDb
      .prepare(
        `UPDATE unified_audit_logs
         SET title = ?, storage_strategy = ?, delta_bytes = ?, logical_full_bytes = ?,
             summary_note = ?, meta_delta_json = ?, created_at = ?
         WHERE cow_rev_id = ? AND entity_id = ? AND action_code = ?`
      )
      .bind(
        params.doc.title.slice(0, 180),
        committedRevision.strategy || 'metadata_only',
        Math.max(0, committedRevision.deltaBytes ?? 0),
        typeof committedRevision.logicalFullBytes === 'number'
          ? Math.max(0, committedRevision.logicalFullBytes)
          : null,
        params.summaryLabel.slice(0, 240),
        JSON.stringify(metaDelta),
        nowIso,
        committedRevision.revId,
        params.doc.id,
        params.actionCode
      )
      .run();
    const updMeta = (updRes as { success?: boolean; meta?: { changes?: number } })?.meta;
    updatedUnifiedInPlace = Number(updMeta?.changes || 0) > 0;
  }

  if (!updatedUnifiedInPlace) {
    await d1RecordUnifiedEvent(env, {
      ownerSub,
      entityType: params.doc.tags?.includes('vz-cite') ? 'citation' : 'document',
      entityId: params.doc.id,
      docType: params.doc.type,
      title: params.doc.title,
      domain: params.doc.tags?.includes('vz-cite') ? 'citation' : 'document_activity',
      actionCode: params.actionCode,
      storageStrategy: committedRevision?.strategy || 'metadata_only',
      cowRevId: committedRevision?.revId,
      deltaBytes: committedRevision?.deltaBytes,
      logicalFullBytes: committedRevision?.logicalFullBytes,
      summaryNote: params.summaryLabel,
      metaDelta,
      actorSub: params.actorSub,
      actorName: params.actorName,
      actorEmail: params.actorEmail,
      createdAt: nowIso,
    });
  }

  return committedRevision?.revId;
}
    // (Unified audit event already recorded inside d1RecordDocumentCowChange above)

async function loadAllUserBlocks(env: DeskWorkerEnv): Promise<UserBlockRecord[]> {
  if (env.DESK_DB && (await ensureSafetyTables(env))) {
    try {
      const rows = await env.DESK_DB.prepare(
        `SELECT id, blocker_sub, blocker_email, blocked_email, blocked_name, reason, created_at
         FROM user_blocks ORDER BY created_at DESC LIMIT 5000`
      ).all<{
        id: string;
        blocker_sub: string;
        blocker_email: string;
        blocked_email: string;
        blocked_name: string | null;
        reason: string | null;
        created_at: string;
      }>();
      return (rows.results || []).map((r) => ({
        id: r.id,
        blockerSub: r.blocker_sub,
        blockerEmail: r.blocker_email,
        blockedEmail: r.blocked_email,
        blockedName: r.blocked_name || undefined,
        reason: r.reason || undefined,
        createdAt: r.created_at,
      }));
    } catch {
      // fall back to KV
    }
  }
  if (env.DESK_KV) {
    try {
      const raw = await env.DESK_KV.get('safety:user_blocks', 'text');
      if (typeof raw === 'string' && raw) {
        const parsed = JSON.parse(raw) as UserBlockRecord[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
  }
  return [];
}

async function loadUserBlocksForCaller(
  env: DeskWorkerEnv,
  user: VerifiedDeskUser
): Promise<UserBlockRecord[]> {
  const cleanEmail = normalizeSafetyEmail(getTrustedAuthEmail(user) || user.email);
  const all = await loadAllUserBlocks(env);
  return all.filter(
    (b) =>
      (Boolean(user.sub) && b.blockerSub === user.sub) ||
      (Boolean(cleanEmail) && normalizeSafetyEmail(b.blockerEmail) === cleanEmail)
  );
}

async function upsertUserBlock(env: DeskWorkerEnv, record: UserBlockRecord): Promise<void> {
  if (env.DESK_DB && (await ensureSafetyTables(env))) {
    try {
      await env.DESK_DB.prepare(
        `INSERT INTO user_blocks (id, blocker_sub, blocker_email, blocked_email, blocked_name, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(blocker_email, blocked_email) DO UPDATE SET
           blocker_sub = excluded.blocker_sub,
           blocked_name = COALESCE(excluded.blocked_name, user_blocks.blocked_name),
           reason = COALESCE(excluded.reason, user_blocks.reason)`
      )
        .bind(
          record.id,
          record.blockerSub,
          normalizeSafetyEmail(record.blockerEmail),
          normalizeSafetyEmail(record.blockedEmail),
          record.blockedName || null,
          record.reason || null,
          record.createdAt
        )
        .run();
      return;
    } catch {
      // fall through to KV
    }
  }
  if (env.DESK_KV) {
    const existing = await loadAllUserBlocks(env);
    const cleanBlocker = normalizeSafetyEmail(record.blockerEmail);
    const cleanBlocked = normalizeSafetyEmail(record.blockedEmail);
    const next = [
      record,
      ...existing.filter(
        (b) =>
          !(
            (b.blockerSub === record.blockerSub ||
              (cleanBlocker && normalizeSafetyEmail(b.blockerEmail) === cleanBlocker)) &&
            normalizeSafetyEmail(b.blockedEmail) === cleanBlocked
          )
      ),
    ].slice(0, 5000);
    await env.DESK_KV.put('safety:user_blocks', JSON.stringify(next));
  }
}

async function deleteUserBlock(
  env: DeskWorkerEnv,
  user: VerifiedDeskUser,
  rawTarget: string
): Promise<void> {
  const cleanEmail = normalizeSafetyEmail(getTrustedAuthEmail(user) || user.email);
  const cleanTargetEmail = normalizeSafetyEmail(rawTarget);
  if (env.DESK_DB && (await ensureSafetyTables(env))) {
    try {
      await env.DESK_DB.prepare(
        `DELETE FROM user_blocks
         WHERE (blocker_sub = ? OR blocker_email = ?)
           AND (id = ? OR blocked_email = ?)`
      )
        .bind(user.sub, cleanEmail, rawTarget, cleanTargetEmail)
        .run();
      return;
    } catch {
      // fall through to KV
    }
  }
  if (env.DESK_KV) {
    const existing = await loadAllUserBlocks(env);
    const next = existing.filter((b) => {
      const isMine =
        b.blockerSub === user.sub ||
        (Boolean(cleanEmail) && normalizeSafetyEmail(b.blockerEmail) === cleanEmail);
      if (!isMine) return true;
      return b.id !== rawTarget && normalizeSafetyEmail(b.blockedEmail) !== cleanTargetEmail;
    });
    await env.DESK_KV.put('safety:user_blocks', JSON.stringify(next));
  }
}

async function loadAllPlatformBans(env: DeskWorkerEnv): Promise<PlatformBanRecord[]> {
  if (env.DESK_DB && (await ensureSafetyTables(env))) {
    try {
      const rows = await env.DESK_DB.prepare(
        `SELECT id, banned_email, banned_sub, reason, banned_by_email, ticket_id, created_at
         FROM platform_bans ORDER BY created_at DESC LIMIT 2000`
      ).all<{
        id: string;
        banned_email: string;
        banned_sub: string | null;
        reason: string;
        banned_by_email: string;
        ticket_id: string | null;
        created_at: string;
      }>();
      return (rows.results || []).map((r) => ({
        id: r.id,
        bannedEmail: r.banned_email,
        bannedSub: r.banned_sub || undefined,
        reason: r.reason,
        bannedByEmail: r.banned_by_email,
        ticketId: r.ticket_id || undefined,
        createdAt: r.created_at,
      }));
    } catch {
      // fall back to KV
    }
  }
  if (env.DESK_KV) {
    try {
      const raw = await env.DESK_KV.get('safety:platform_bans', 'text');
      if (typeof raw === 'string' && raw) {
        const parsed = JSON.parse(raw) as PlatformBanRecord[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
  }
  return [];
}

async function upsertPlatformBan(env: DeskWorkerEnv, record: PlatformBanRecord): Promise<void> {
  if (env.DESK_DB && (await ensureSafetyTables(env))) {
    try {
      await env.DESK_DB.prepare(
        `INSERT INTO platform_bans (id, banned_email, banned_sub, reason, banned_by_email, ticket_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(banned_email) DO UPDATE SET
           banned_sub = COALESCE(excluded.banned_sub, platform_bans.banned_sub),
           reason = excluded.reason,
           banned_by_email = excluded.banned_by_email,
           ticket_id = COALESCE(excluded.ticket_id, platform_bans.ticket_id),
           created_at = excluded.created_at`
      )
        .bind(
          record.id,
          normalizeSafetyEmail(record.bannedEmail),
          record.bannedSub || null,
          record.reason,
          record.bannedByEmail,
          record.ticketId || null,
          record.createdAt
        )
        .run();
      return;
    } catch {
      // fall through to KV
    }
  }
  if (env.DESK_KV) {
    const existing = await loadAllPlatformBans(env);
    const cleanEmail = normalizeSafetyEmail(record.bannedEmail);
    const next = [
      record,
      ...existing.filter((b) => normalizeSafetyEmail(b.bannedEmail) !== cleanEmail),
    ].slice(0, 2000);
    await env.DESK_KV.put('safety:platform_bans', JSON.stringify(next));
  }
}

async function deletePlatformBan(env: DeskWorkerEnv, rawTarget: string): Promise<void> {
  const cleanEmail = normalizeSafetyEmail(rawTarget);
  if (env.DESK_DB && (await ensureSafetyTables(env))) {
    try {
      await env.DESK_DB.prepare(
        `DELETE FROM platform_bans WHERE id = ? OR banned_email = ?`
      )
        .bind(rawTarget, cleanEmail)
        .run();
      return;
    } catch {
      // fall through to KV
    }
  }
  if (env.DESK_KV) {
    const existing = await loadAllPlatformBans(env);
    const next = existing.filter(
      (b) => b.id !== rawTarget && normalizeSafetyEmail(b.bannedEmail) !== cleanEmail
    );
    await env.DESK_KV.put('safety:platform_bans', JSON.stringify(next));
  }
}

async function getActiveBanForWorkerUser(
  env: DeskWorkerEnv,
  user: VerifiedDeskUser
): Promise<PlatformBanRecord | null> {
  const trustedEmail = getTrustedAuthEmail(user);
  if (isOwnerSsoEmail(trustedEmail, env.ADMIN_OWNER_EMAIL)) return null;
  const bans = await loadAllPlatformBans(env);
  return findActivePlatformBan({ sub: user.sub, email: trustedEmail || user.email }, bans);
}

async function offloadBase64AssetToR2(
  env: DeskWorkerEnv,
  ownerSub: string,
  input: {
    bytes: Uint8Array;
    mimeType: string;
    suggestedExt: string;
    docId: string;
  }
): Promise<string | null> {
  if (!env.DESK_R2) return null;
  const suggestedFileName = `embedded_${input.docId.slice(0, 12)}.${input.suggestedExt || 'png'}`;
  const check = detectAndValidateImageBinary(suggestedFileName, input.mimeType, input.bytes);
  if (!check.valid || !check.format || !check.mimeType) return null;

  const sha256 = await sha256HexBytes(input.bytes);
  const effectiveOwner = ownerSub || 'auth0|workspace';
  const ownerHash = (await sha256Hex(effectiveOwner)).slice(0, 16);

  // Deduplicate by SHA-256 against owner's existing R2 assets (DB_DATA with Master fallback)
  const existingAssets = await listWorkspaceR2ObjectsByOwner<WorkspaceAssetItem>(
    env,
    effectiveOwner,
    'asset',
    120
  );
  for (const item of existingAssets) {
    if (!item.trashedAt && (item.sha256 === sha256 || item.originalSha256 === sha256)) {
      return item.remoteUrl || `/api/assets/file/${item.id}`;
    }
  }

  const assetId = `ast_${sha256.slice(0, 12)}_${randomHex(8)}`;
  const ext = assetExtForFormat(check.format);
  const r2Key = `users/${ownerHash}/assets/${assetId}.${ext}`;
  const remoteUrl = `/api/assets/file/${assetId}`;

  try {
    await env.DESK_R2.put(r2Key, input.bytes, {
      httpMetadata: {
        contentType: check.mimeType,
        cacheControl: 'public, max-age=31536000, immutable',
      },
      customMetadata: {
        ownerSub: effectiveOwner,
        sha256,
        sourceDocId: input.docId,
      },
    });
  } catch {
    return null;
  }

  const nowIso = new Date().toISOString();
  const cleanName = sanitizeAssetFileName(suggestedFileName);
  const entry: WorkspaceAssetItem = {
    id: assetId,
    fileName: cleanName,
    virtualPath: `/assets/${assetId.slice(0, 14)}_${cleanName}`,
    mimeType: check.mimeType,
    format: check.format,
    sizeBytes: input.bytes.byteLength,
    sha256,
    dataUrl: '',
    r2Key,
    remoteUrl,
    storageBackend: 'r2',
    uploadedAt: nowIso,
  };

  await upsertWorkspaceR2Object(env, {
    id: entry.id,
    kind: 'asset',
    ownerSub: effectiveOwner,
    r2Key,
    payloadJson: JSON.stringify(entry),
    createdAt: nowIso,
    updatedAt: nowIso,
  });
  if (env.DESK_KV) {
    await env.DESK_KV.put(`r2asset:${entry.id}`, JSON.stringify(entry)).catch(() => {});
    await env.DESK_KV.put(`r2asset_idx:${ownerHash}:${entry.id}`, JSON.stringify(entry)).catch(() => {});
  }

  return remoteUrl;
}

const EDGE_RATE_LIMIT_MEM = new Map<string, number[]>();

const HTML_CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com",
  "worker-src 'self' blob:",
  "child-src 'self' blob: https://accounts.vz.gay https://*.auth0.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob:",
  "connect-src 'self' https://accounts.vz.gay https://*.auth0.com https://*.vz.gay wss://*.vz.gay https://imy.li https://cloudflareinsights.com https://api.crossref.org https://api.mendeley.com",
  "frame-src 'self' https://accounts.vz.gay https://*.auth0.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.vz.gay https://*.auth0.com",
].join('; ');

function applySecurityHeaders(headers: Headers, isHtml: boolean, isHttps = true): void {
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  if (isHttps) {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  if (isHtml) {
    headers.set('Content-Security-Policy', HTML_CSP_HEADER);
  }
}

function isAllowedWsOrigin(originHeader: string | null, requestHost: string): boolean {
  if (!originHeader) return false;
  let parsed: URL;
  try {
    parsed = new URL(originHeader);
  } catch {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (host === requestHost.toLowerCase()) return true;
  if (
    parsed.protocol === 'https:' &&
    (host === 'vz.gay' || host.endsWith('.vz.gay') || host === 'vzdesk.nabhanrp.workers.dev')
  ) {
    return true;
  }
  if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && (host === 'localhost' || host === '127.0.0.1')) {
    return true;
  }
  return false;
}

async function readBoundedJson<T>(
  request: Request,
  maxBytes = 3_000_000
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  const declaredLen = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    return { ok: false, status: 413, error: 'Ukuran payload melebihi batas maksimum (3 MB).' };
  }
  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return { ok: false, status: 400, error: 'Failed to read request body.' };
  }
  if (rawText.length > maxBytes) {
    return { ok: false, status: 413, error: 'Ukuran payload melebihi batas maksimum (3 MB).' };
  }
  try {
    return { ok: true, data: JSON.parse(rawText) as T };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON payload.' };
  }
}

function getTrustedAuthEmail(user: VerifiedAuth0User | null): string | undefined {
  if (!user || !user.email) return undefined;
  if (user.emailVerified === false) return undefined;
  return user.email;
}

async function checkEdgeRateLimit(
  env: DeskWorkerEnv,
  scope: string,
  clientIp: string,
  maxRequests: number,
  windowSec: number
): Promise<boolean> {
  const ipHash = (await sha256Hex(`${scope}:${clientIp || 'unknown'}`)).slice(0, 24);
  const now = Date.now();
  const windowMs = windowSec * 1000;

  // Strict KV isolation: AI rate-limit uses dedicated `DESK_AI_KV` only (never touches shared `DESK_KV`)
  const targetKv = scope === 'ai' ? env.DESK_AI_KV : env.DESK_KV;
  if (targetKv) {
    const kvKey = `rl:${scope}:${ipHash}`;
    try {
      const raw = await targetKv.get(kvKey, 'text');
      const timestamps = typeof raw === 'string' && raw
        ? (JSON.parse(raw) as number[]).filter((ts) => typeof ts === 'number' && now - ts < windowMs)
        : [];
      if (timestamps.length >= maxRequests) {
        return false;
      }
      timestamps.push(now);
      await targetKv.put(kvKey, JSON.stringify(timestamps), { expirationTtl: windowSec + 60 });
      return true;
    } catch {
      // Fall through to in-memory isolate rate limit
    }
  }

  const memKey = `${scope}:${ipHash}`;
  const recent = (EDGE_RATE_LIMIT_MEM.get(memKey) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxRequests) {
    return false;
  }
  recent.push(now);
  EDGE_RATE_LIMIT_MEM.set(memKey, recent);
  return true;
}

async function syncDocumentToRoom(
  env: DeskWorkerEnv,
  doc: DeskDocument,
  senderClientId?: string
): Promise<void> {
  if (!env.DESK_ROOMS) return;
  try {
    const stub = env.DESK_ROOMS.get(env.DESK_ROOMS.idFromName(doc.id));
    await stub.fetch('https://desk-room.internal/__room/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ document: doc, senderClientId }),
    });
  } catch {
    // Non-fatal room broadcast failure
  }
}

function jsonRes(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function sanitizeDocumentForPublic(doc: DeskDocument, activePersonalKey?: string | null): DeskDocument {
  const base = stripPrivateActivityForPublic(doc);
  const unlistedRole = resolveUnlistedRole(base.sharing);
  return {
    ...base,
    ownerSub: 'public',
    ownerEmail: 'published@vz.gay',
    formData: base.formData ? sanitizeFormDataForPublic(base.formData, activePersonalKey) : undefined,
    sharing: {
      ...base.sharing,
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken: base.sharing.visibility === 'unlisted' ? base.sharing.unlistedToken : '',
      unlistedRole,
      unlistedCanEdit: unlistedRole === 'editor',
      channelShares: undefined,
    },
  };
}

function buildForwardedServiceHeaders(request: Request): Headers {
  const headers = new Headers({ Accept: 'application/json' });
  const auth = request.headers.get('Authorization');
  if (auth) headers.set('Authorization', auth);
  const ct = request.headers.get('Content-Type');
  if (ct) headers.set('Content-Type', ct);
  return headers;
}

function applyDocumentPayloadPatch(
  existing: DeskDocument,
  patch: Partial<DeskDocument>,
  actor?: ActivityActor
): DeskDocument {
  const nowIso = new Date().toISOString();
  const nextVersion = existing.version + 1;
  const activityMeta = describeDocumentPatchActivity(existing, patch);
  const normalizedActor = normalizeActivityActor(actor, existing);

  const nextLog = appendActivityEntry(
    ensureInitialActivityLog(existing),
    {
      id: createActivityId(),
      action: activityMeta.action,
      summary: activityMeta.summary,
      detail: activityMeta.detail,
      actorName: normalizedActor.actorName,
      actorEmail: normalizedActor.actorEmail,
      actorColor: normalizedActor.actorColor,
      version: nextVersion,
      timestamp: nowIso,
    },
    { coalesceEdits: true }
  );

  return {
    ...existing,
    title:
      typeof patch.title === 'string' && patch.title.trim()
        ? patch.title.trim().slice(0, 140)
        : existing.title,
    folder:
      typeof patch.folder === 'string' && patch.folder.trim()
        ? patch.folder.trim().slice(0, 80)
        : existing.folder,
    tags: patch.tags !== undefined ? sanitizeDocumentTags(patch.tags) : existing.tags,
    starred: typeof patch.starred === 'boolean' ? patch.starred : existing.starred,
    docContent: typeof patch.docContent === 'string' ? patch.docContent : existing.docContent,
    docSettings: patch.docSettings ?? existing.docSettings,
    sheetData: patch.sheetData ?? existing.sheetData,
    presentationData: patch.presentationData ?? existing.presentationData,
    flowchartData: patch.flowchartData ?? existing.flowchartData,
    formData: mergeFormDataPreservingResponses(existing.formData, patch.formData),
    diaryData: patch.diaryData ?? existing.diaryData,
    pressData: patch.pressData ?? existing.pressData,
    drawData: patch.drawData ?? existing.drawData,
    craftData: patch.craftData ?? existing.craftData,
    designData: patch.designData ?? existing.designData,
    motionData: patch.motionData ?? existing.motionData,
    mathData: patch.mathData ?? existing.mathData,
    ekonometricsData: patch.ekonometricsData ?? existing.ekonometricsData,
    metricsData: patch.metricsData ?? existing.metricsData,
    chatData: patch.chatData ?? existing.chatData,
    groupsData: patch.groupsData ?? existing.groupsData,
    contactsData: patch.contactsData ?? existing.contactsData,
    activityLog: nextLog,
    version: nextVersion,
    updatedAt: nowIso,
  };
}

interface StoredOidcPkceState {
  codeVerifier: string;
  nonce: string;
  returnTo: string;
  redirectUri: string;
  clientId: string;
  createdAt: number;
}

interface StoredDeskSession {
  user: VerifiedDeskUser;
  accessToken?: string;
  createdAt: number;
  expiresAt: number;
}

const OIDC_PKCE_MEM_FALLBACK = new Map<string, StoredOidcPkceState>();
const OIDC_SESSION_MEM_FALLBACK = new Map<string, StoredDeskSession>();
const DESK_SESSION_TTL_SEC = 60 * 60 * 24 * 14; // 14 days

function resolveWorkerOidcConfig(env: DeskWorkerEnv) {
  const issuer = normalizeIssuerUrl(env.OIDC_ISSUER || env.AUTH0_DOMAIN || VZ_ACCOUNTS_ISSUER);
  const domain = issuer.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const clientId = (env.OIDC_CLIENT_ID || env.AUTH0_CLIENT_ID || VZ_DESK_OIDC_CLIENT_ID).trim();
  const audience = (env.OIDC_AUDIENCE || env.AUTH0_AUDIENCE || '').trim();
  const myAccountUrl = (env.MYACCOUNT_URL || VZ_MYACCOUNT_URL).trim();
  return { issuer, domain, clientId, audience, myAccountUrl };
}

async function saveWorkerOidcPkceState(
  env: DeskWorkerEnv,
  state: string,
  payload: StoredOidcPkceState
): Promise<void> {
  if (env.DESK_KV) {
    await env.DESK_KV.put(`oidc_pkce:${state}`, JSON.stringify(payload), { expirationTtl: 600 });
    return;
  }
  OIDC_PKCE_MEM_FALLBACK.set(state, payload);
}

async function consumeWorkerOidcPkceState(
  env: DeskWorkerEnv,
  state: string
): Promise<StoredOidcPkceState | null> {
  if (env.DESK_KV) {
    const raw = await env.DESK_KV.get(`oidc_pkce:${state}`, 'text');
    await env.DESK_KV.delete(`oidc_pkce:${state}`);
    if (typeof raw !== 'string' || !raw) return null;
    try {
      return JSON.parse(raw) as StoredOidcPkceState;
    } catch {
      return null;
    }
  }
  const mem = OIDC_PKCE_MEM_FALLBACK.get(state) || null;
  OIDC_PKCE_MEM_FALLBACK.delete(state);
  if (mem && Date.now() - mem.createdAt > 10 * 60 * 1000) return null;
  return mem;
}

async function saveWorkerDeskSession(
  env: DeskWorkerEnv,
  rawSessionToken: string,
  session: StoredDeskSession
): Promise<void> {
  const tokenHash = await sha256Hex(rawSessionToken);
  if (env.DESK_KV) {
    await env.DESK_KV.put(`desk_sess:${tokenHash}`, JSON.stringify(session), {
      expirationTtl: DESK_SESSION_TTL_SEC,
    });
    return;
  }
  OIDC_SESSION_MEM_FALLBACK.set(tokenHash, session);
}

async function resolveWorkerDeskSession(
  env: DeskWorkerEnv,
  rawSessionToken: string
): Promise<{ user: VerifiedDeskUser; accessToken?: string } | null> {
  const tokenHash = await sha256Hex(rawSessionToken);
  let stored: StoredDeskSession | null = null;
  if (env.DESK_KV) {
    const raw = await env.DESK_KV.get(`desk_sess:${tokenHash}`, 'text');
    if (typeof raw === 'string' && raw) {
      try {
        stored = JSON.parse(raw) as StoredDeskSession;
      } catch {
        stored = null;
      }
    }
  } else {
    stored = OIDC_SESSION_MEM_FALLBACK.get(tokenHash) || null;
  }
  if (!stored || !stored.user || !stored.user.sub) return null;
  if (stored.expiresAt && stored.expiresAt < Date.now()) {
    await deleteWorkerDeskSession(env, rawSessionToken);
    return null;
  }
  return { user: stored.user, accessToken: stored.accessToken };
}

async function deleteWorkerDeskSession(env: DeskWorkerEnv, rawSessionToken: string): Promise<void> {
  const tokenHash = await sha256Hex(rawSessionToken);
  if (env.DESK_KV) {
    await env.DESK_KV.delete(`desk_sess:${tokenHash}`);
  }
  OIDC_SESSION_MEM_FALLBACK.delete(tokenHash);
}

function decodeJwtPayloadUnsafe(jwt: string): Record<string, unknown> | null {
  try {
    const parts = jwt.split('.');
    if (parts.length !== 3) return null;
    const norm = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = norm + '='.repeat((4 - (norm.length % 4)) % 4);
    const jsonStr = atob(padded);
    return JSON.parse(jsonStr) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function verifyAuth0Bearer(
  request: Request,
  env: DeskWorkerEnv
) {
  return authenticateWorkerRequest(request, env, {
    resolveSessionCookie: (rawSessionToken) => resolveWorkerDeskSession(env, rawSessionToken),
  });
}

function isWorkerUserAdmin(user: VerifiedAuth0User | null, env: DeskWorkerEnv): boolean {
  if (!user) return false;
  const trustedEmail = getTrustedAuthEmail(user);
  return (
    isOwnerSsoEmail(trustedEmail, env.ADMIN_OWNER_EMAIL) ||
    isOwnerSsoEmail(user.vzMail, env.ADMIN_OWNER_EMAIL)
  );
}

/**
 * Strictly read-only D1 summary handler for Service Binding calls from `vzdashboard` (`myaccount.vz.gay`).
 * Never runs DDL or write queries; every SELECT is parameterized and guarded by `assertStrictlyReadOnlySelectSql`.
 */
async function handleInternalUserSummary(request: Request, env: DeskWorkerEnv): Promise<Response> {
  const expectedSecret = (env.INTERNAL_RPC_SECRET || '').trim();
  const providedSecret = request.headers.get('X-VZ-Internal-Secret') || '';
  if (!expectedSecret || !constantTimeEqual(providedSecret, expectedSecret)) {
    return jsonRes({ ok: false, error: 'Unauthorized internal RPC request.' }, 401);
  }

  const userSub = (request.headers.get('X-VZ-User-Sub') || '').trim();
  const legacySub = (request.headers.get('X-VZ-Legacy-Sub') || '').trim();
  const userEmail = (request.headers.get('X-VZ-User-Email') || '').trim();
  const vzMail = (
    request.headers.get('X-VZ-Mail') ||
    request.headers.get('X-VZ-User-VzMail') ||
    ''
  ).trim();

  const candidates = buildDualIdentityCandidates({
    sub: userSub,
    legacyAuth0Sub: legacySub,
    email: userEmail,
    vzMail,
  });

  if (candidates.subs.length === 0 && candidates.emails.length === 0) {
    return jsonRes(
      buildUserSummaryResponse({
        documentCount: 0,
        sharedCount: 0,
        publishedCount: 0,
        lastActivityAt: null,
      })
    );
  }

  const NO_MATCH = '__vz_no_match__';
  const sub0 = candidates.subs[0] || NO_MATCH;
  const sub1 = candidates.subs[1] || sub0;
  const email0 = candidates.emails[0] || NO_MATCH;
  const email1 = candidates.emails[1] || email0;

  const ownedDocsSql = `SELECT id, visibility, updated_at, payload_json FROM documents WHERE (owner_sub IN (?, ?) OR LOWER(owner_email) IN (?, ?))`;
  const sharedDocsSql = `SELECT DISTINCT document_id FROM document_acl_emails WHERE LOWER(sso_email) IN (?, ?)`;

  if (
    !assertStrictlyReadOnlySelectSql(ownedDocsSql).safe ||
    !assertStrictlyReadOnlySelectSql(sharedDocsSql).safe
  ) {
    return jsonRes({ ok: false, error: 'Read-only SQL guard rejected query.' }, 500);
  }

  const ownedDocIds = new Set<string>();
  const publishedDocIds = new Set<string>();
  const sharedDocIds = new Set<string>();
  let maxUpdatedAt: string | null = null;

  const docTargets = resolveAllDocumentReadDbs(env);
  await mapWithConcurrency(docTargets, DEFAULT_D1_CONCURRENCY, async (target) => {
    try {
      const ownedRes = await target.db
        .prepare(ownedDocsSql)
        .bind(sub0, sub1, email0, email1)
        .all<{ id: string; visibility?: string; updated_at?: string; payload_json?: string }>();
      for (const row of ownedRes.results || []) {
        if (!row.id) continue;
        // Skip soft-deleted documents in Recycle Bin
        if (typeof row.payload_json === 'string' && row.payload_json.includes('"deletedAt"')) {
          try {
            const parsed = JSON.parse(row.payload_json) as { deletedAt?: string | null };
            if (parsed.deletedAt) continue;
          } catch {
            // Keep row if payload is stub/non-JSON
          }
        }
        ownedDocIds.add(row.id);
        if (row.visibility === 'published') {
          publishedDocIds.add(row.id);
        }
        if (typeof row.updated_at === 'string' && row.updated_at.trim()) {
          if (!maxUpdatedAt || row.updated_at > maxUpdatedAt) {
            maxUpdatedAt = row.updated_at;
          }
        }
      }
    } catch {
      // Shard may not have tables initialized yet — skip without any write/DDL
    }

    if (candidates.emails.length > 0) {
      try {
        const sharedRes = await target.db
          .prepare(sharedDocsSql)
          .bind(email0, email1)
          .all<{ document_id: string }>();
        for (const row of sharedRes.results || []) {
          if (row.document_id) sharedDocIds.add(row.document_id);
        }
      } catch {
        // Skip uninitialized shard cleanly
      }
    }
  });

  // Remove any doc IDs that the user owns from the shared-with-me count
  for (const ownedId of ownedDocIds) {
    sharedDocIds.delete(ownedId);
  }

  // Count active entries in `document_publications` belonging to user's owned documents
  const ownedIdArray = Array.from(ownedDocIds);
  if (ownedIdArray.length > 0) {
    const pubTargets = resolveServiceReadDbs(env, 'pub');
    const BATCH_SIZE = 40;
    for (let i = 0; i < ownedIdArray.length; i += BATCH_SIZE) {
      const batch = ownedIdArray.slice(i, i + BATCH_SIZE);
      const placeholders = batch.map(() => '?').join(', ');
      const pubSql = `SELECT DISTINCT document_id FROM document_publications WHERE document_id IN (${placeholders})`;
      if (!assertStrictlyReadOnlySelectSql(pubSql).safe) continue;
      for (const target of pubTargets) {
        try {
          const pubRes = await target.db
            .prepare(pubSql)
            .bind(...batch)
            .all<{ document_id: string }>();
          for (const row of pubRes.results || []) {
            if (row.document_id) publishedDocIds.add(row.document_id);
          }
        } catch {
          // Skip uninitialized publication shard cleanly
        }
      }
    }
  }

  return jsonRes(
    buildUserSummaryResponse({
      documentCount: ownedDocIds.size,
      sharedCount: sharedDocIds.size,
      publishedCount: publishedDocIds.size,
      lastActivityAt: maxUpdatedAt,
    })
  );
}


// ============================================================================
// PERSISTENT DOCUMENT STORAGE LAYER
// Primary: Cloudflare D1 (`DESK_DB` / vz_desk_db)
// Fallback: SQLite-backed Durable Object (`DESK_ROOMS`) when `DESK_DB` is not yet bound
// ============================================================================

async function loadChunksForDoc(
  env: DeskWorkerEnv,
  docId: string,
  hintDocType?: DeskDocType
): Promise<DocumentPayloadChunkRow[]> {
  const candidates = await getReadyReadTargets(resolveAllDocumentReadDbs(env, hintDocType));
  const { dedicated, fallbacks } = partitionDedicatedFirstTargets(candidates);

  for (const group of [dedicated, fallbacks]) {
    if (group.length === 0) continue;
    const results = await mapWithConcurrency(group, DEFAULT_D1_CONCURRENCY, async (target) => {
      try {
        const res = await target.db
          .prepare(
            `SELECT document_id, chunk_index, total_chunks, encoding, sha256, chunk_data, updated_at
             FROM document_payload_chunks
             WHERE document_id = ?
             ORDER BY chunk_index ASC`
          )
          .bind(docId)
          .all<DocumentPayloadChunkRow>();
        return res.results && res.results.length > 0 ? res.results : null;
      } catch {
        return null;
      }
    });
    const hit = results.find((rows): rows is DocumentPayloadChunkRow[] => Boolean(rows && rows.length > 0));
    if (hit) return hit;
  }
  return [];
}

async function loadR2Bytes(env: DeskWorkerEnv, r2Key: string): Promise<Uint8Array | null> {
  if (!env.DESK_R2) return null;
  const obj = await env.DESK_R2.get(r2Key);
  if (!obj) return null;
  const buf = await obj.arrayBuffer();
  return new Uint8Array(buf);
}

async function hydrateFullFormResponses(env: DeskWorkerEnv, doc: DeskDocument): Promise<DeskDocument> {
  if (doc.type !== 'forms' || !doc.formData) return doc;
  const tableRecords: FormResponseRecord[] = [];
  const seenResponseIds = new Set<string>();
  const formCandidates = await getReadyReadTargets(resolveAppReadDbs(env, 'forms'));
  for (const target of formCandidates) {
    try {
      const rows = await target.db
        .prepare(
          `SELECT id, respondent, values_json, submitted_at
           FROM form_responses
           WHERE document_id = ?
           ORDER BY submitted_at DESC
           LIMIT 2000`
        )
        .bind(doc.id)
        .all<{ id: string; respondent: string; values_json: string; submitted_at: string }>();
      for (const r of rows.results || []) {
        if (seenResponseIds.has(r.id)) continue;
        seenResponseIds.add(r.id);
        try {
          tableRecords.push({
            id: r.id,
            respondent: r.respondent,
            values: JSON.parse(r.values_json) as Record<string, string>,
            submittedAt: r.submitted_at,
          });
        } catch {
          // skip malformed
        }
      }
    } catch {
      // optional table
    }
  }
  if (env.DESK_R2) {
    try {
      const archiveBytes = await loadR2Bytes(env, buildFormResponsesArchiveR2Key(doc.id));
      if (archiveBytes) {
        const archiveJson = await gzipDecompressToUtf8(archiveBytes);
        const archived = JSON.parse(archiveJson) as FormResponseRecord[];
        if (Array.isArray(archived)) {
          tableRecords.push(...archived);
        }
      }
    } catch {
      // no archive or non-fatal
    }
  }
  return tableRecords.length > 0 ? mergeHydratedFormResponses(doc, tableRecords) : doc;
}

async function syncPublicationIndex(
  env: DeskWorkerEnv,
  doc: DeskDocument
): Promise<void> {
  const pubTarget = await getReadyServiceWriteDb(env, 'pub');
  if (!pubTarget) return;

  if (doc.sharing.visibility === 'published' && doc.sharing.publish?.slug) {
    const pub = doc.sharing.publish;
    try {
      await pubTarget.db
        .prepare(
          `INSERT INTO document_publications (
            document_id, doc_type, slug, seo_title, seo_description, category,
            canonical_host, alias_host, shortlink_url, view_count, published_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(document_id) DO UPDATE SET
            doc_type = excluded.doc_type,
            slug = excluded.slug,
            seo_title = excluded.seo_title,
            seo_description = excluded.seo_description,
            category = excluded.category,
            canonical_host = excluded.canonical_host,
            alias_host = excluded.alias_host,
            shortlink_url = excluded.shortlink_url,
            view_count = excluded.view_count,
            updated_at = excluded.updated_at`
        )
        .bind(
          doc.id,
          doc.type,
          pub.slug,
          pub.seoTitle,
          pub.seoDescription,
          pub.category,
          pub.canonicalHost || UGC_CANONICAL_HOST,
          pub.aliasHost || UGC_ALIAS_HOST,
          pub.shortlinkUrl || null,
          pub.viewCount ?? 1,
          pub.publishedAt || doc.updatedAt,
          doc.updatedAt
        )
        .run();
    } catch {
      // Backward-compatible fallback if legacy schema lacks doc_type column
      await pubTarget.db
        .prepare(
          `INSERT INTO document_publications (
            document_id, slug, seo_title, seo_description, category,
            canonical_host, alias_host, shortlink_url, view_count, published_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(document_id) DO UPDATE SET
            slug = excluded.slug,
            seo_title = excluded.seo_title,
            seo_description = excluded.seo_description,
            category = excluded.category,
            canonical_host = excluded.canonical_host,
            alias_host = excluded.alias_host,
            shortlink_url = excluded.shortlink_url,
            view_count = excluded.view_count,
            updated_at = excluded.updated_at`
        )
        .bind(
          doc.id,
          pub.slug,
          pub.seoTitle,
          pub.seoDescription,
          pub.category,
          pub.canonicalHost || UGC_CANONICAL_HOST,
          pub.aliasHost || UGC_ALIAS_HOST,
          pub.shortlinkUrl || null,
          pub.viewCount ?? 1,
          pub.publishedAt || doc.updatedAt,
          doc.updatedAt
        )
        .run()
        .catch(() => {});
    }
    await cleanupLegacyMasterRows(env, pubTarget, [
      { sql: `DELETE FROM document_publications WHERE document_id = ?`, bindings: [doc.id] },
    ]);
  } else {
    const pubReadTargets = await getReadyReadTargets(resolveServiceReadDbs(env, 'pub'));
    await Promise.all(
      pubReadTargets.map((t) =>
        t.db
          .prepare(`DELETE FROM document_publications WHERE document_id = ?`)
          .bind(doc.id)
          .run()
          .catch(() => {})
      )
    );
  }
}

async function upsertDocInD1(
  db: D1Database,
  doc: DeskDocument,
  serializedPayloadJson?: string,
  r2ObjectKey?: string | null,
  env?: DeskWorkerEnv
): Promise<void> {
  const hydrated: DeskDocument = {
    ...doc,
    activityLog: ensureInitialActivityLog(doc),
  };
  await db
    .prepare(
      `INSERT INTO documents (
        id, type, title, folder, starred, version,
        owner_sub, owner_name, owner_email,
        visibility, unlisted_token, unlisted_can_edit,
        payload_json, r2_object_key, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        type = excluded.type,
        title = excluded.title,
        folder = excluded.folder,
        starred = excluded.starred,
        version = excluded.version,
        owner_sub = excluded.owner_sub,
        owner_name = excluded.owner_name,
        owner_email = excluded.owner_email,
        visibility = excluded.visibility,
        unlisted_token = excluded.unlisted_token,
        unlisted_can_edit = excluded.unlisted_can_edit,
        payload_json = excluded.payload_json,
        r2_object_key = excluded.r2_object_key,
        updated_at = excluded.updated_at`
    )
    .bind(
      hydrated.id,
      hydrated.type,
      hydrated.title,
      hydrated.folder,
      hydrated.starred ? 1 : 0,
      hydrated.version,
      hydrated.ownerSub || 'auth0|workspace',
      hydrated.ownerName || 'Tim VZ Desk',
      hydrated.ownerEmail || 'tim@vz.gay',
      hydrated.sharing.visibility,
      hydrated.sharing.unlistedToken || null,
      resolveUnlistedRole(hydrated.sharing) === 'editor' ? 1 : 0,
      serializedPayloadJson ?? JSON.stringify(hydrated),
      r2ObjectKey ?? null,
      hydrated.createdAt,
      hydrated.updatedAt
    )
    .run();

  if (env) {
    await syncPublicationIndex(env, hydrated);
  }
}

let d1SeedCheckedInIsolate = false;

async function ensureD1Seeded(env: DeskWorkerEnv): Promise<void> {
  if (d1SeedCheckedInIsolate) return;
  const masterDb = env.DESK_DB;
  if (!masterDb) {
    d1SeedCheckedInIsolate = true;
    return;
  }
  try {
    await ensureD1SchemaReady(masterDb, 'DESK_DB', 'master');
    const hasMasterDoc = await masterDb
      .prepare(`SELECT 1 AS has_any FROM documents LIMIT 1`)
      .first<{ has_any: number }>();
    if (hasMasterDoc) {
      d1SeedCheckedInIsolate = true;
      return;
    }
    // Also check if the dedicated docs shard already contains seeded or user-created documents
    if (env.DB_DOCS) {
      await ensureD1SchemaReady(env.DB_DOCS, 'DB_DOCS', 'app_standard');
      const hasDocsRow = await env.DB_DOCS.prepare(`SELECT 1 AS has_any FROM documents LIMIT 1`)
        .first<{ has_any: number }>()
        .catch(() => null);
      if (hasDocsRow) {
        d1SeedCheckedInIsolate = true;
        return;
      }
    }
    for (const seed of createSeedDocuments()) {
      try {
        const target = await getReadyAppWriteDb(env, seed.type);
        if (target) {
          await upsertDocInD1(target.db, seed, undefined, null, env);
        }
      } catch {
        // Ignore concurrent seed race
      }
    }
    d1SeedCheckedInIsolate = true;
  } catch {
    // Never abort document loading if seed check fails on a cold isolate
  }
}

function getFallbackStoreStub(env: DeskWorkerEnv): Fetcher | null {
  if (!env.DESK_ROOMS) return null;
  return env.DESK_ROOMS.get(env.DESK_ROOMS.idFromName(STORE_DO_NAME));
}

async function purgeR2AssetsForDoc(env: DeskWorkerEnv, docId: string): Promise<void> {
  if (!env.DESK_R2) return;
  try {
    if (env.DESK_R2.list) {
      const listed = await env.DESK_R2.list({ prefix: `docs/${docId}/`, limit: 100 });
      await Promise.all((listed.objects || []).map((o) => env.DESK_R2!.delete(o.key)));
    }
  } catch {
    // Non-fatal R2 cleanup
  }
}

let lastIdleFlushCheckMs = 0;

/**
 * Opportunistic background Tier 2 (`d1_chunked`) -> Tier 3 (`r2_offload`) compaction.
 * Runs via `ctx.waitUntil(...)` at most once per 60s per isolate and compacts up to 5
 * documents that have been idle >= 10 minutes into a single R2 gzipped object (1× Class A write),
 * then deletes their temporary D1 chunks to reclaim D1 space.
 */
async function flushIdleChunkedDocumentsToR2(env: DeskWorkerEnv): Promise<number> {
  if (!env.DESK_R2) return 0;
  const nowMs = Date.now();
  if (nowMs - lastIdleFlushCheckMs < 60_000) return 0;
  lastIdleFlushCheckMs = nowMs;

  try {
    const readTargets = await getReadyReadTargets(resolveAllDocumentReadDbs(env));
    if (readTargets.length === 0) return 0;

    let flushed = 0;
    const maxTotalFlush = 5;
    for (const target of readTargets) {
      if (flushed >= maxTotalFlush) break;
      try {
        const remaining = maxTotalFlush - flushed;
        const candidates = await target.db
          .prepare(
            `SELECT id, payload_json
             FROM documents
             WHERE payload_json LIKE '%"tier":"d1_chunked"%'
             ORDER BY updated_at ASC
             LIMIT ?`
          )
          .bind(remaining)
          .all<{ id: string; payload_json: string }>();

        for (const row of candidates.results || []) {
          if (flushed >= maxTotalFlush) break;
          try {
            const parsed = JSON.parse(row.payload_json) as StoredDocumentStubEnvelope;
            if (!isTieredStorageStub(parsed) || !shouldFlushChunkedDocToR2(parsed, nowMs)) {
              continue;
            }
            const shardChunksRes = await target.db
              .prepare(
                `SELECT document_id, chunk_index, total_chunks, encoding, sha256, chunk_data, updated_at
                 FROM document_payload_chunks
                 WHERE document_id = ?
                 ORDER BY chunk_index ASC`
              )
              .bind(parsed.id)
              .all<DocumentPayloadChunkRow>();
            const chunks =
              shardChunksRes.results && shardChunksRes.results.length > 0
                ? shardChunksRes.results
                : await loadChunksForDoc(env, parsed.id, parsed.type);
            if (!chunks.length) continue;
            const compacted = await buildIdleR2CompactionFromChunks(
              parsed,
              chunks,
              new Date(nowMs).toISOString()
            );
            await env.DESK_R2.put(compacted.r2Key, compacted.r2Bytes, {
              httpMetadata: {
                contentType: 'application/gzip',
              },
              customMetadata: {
                documentId: parsed.id,
                tier: 'r2_offload',
                sha256: compacted.updatedMeta.sha256 || '',
              },
            });
            await target.db
              .prepare(`UPDATE documents SET payload_json = ?, r2_object_key = ? WHERE id = ?`)
              .bind(compacted.updatedStubJson, compacted.r2Key, parsed.id)
              .run();
            await target.db
              .prepare(`DELETE FROM document_payload_chunks WHERE document_id = ?`)
              .bind(parsed.id)
              .run();
            flushed += 1;
          } catch {
            // Leave chunks intact if compaction fails so no data is ever lost
          }
        }
      } catch {
        // Continue scanning remaining shards
      }
    }
    return flushed;
  } catch {
    return 0;
  }
}

async function loadAllSharedBuckets(env: DeskWorkerEnv): Promise<SharedBucket[]> {
  const byId = new Map<string, SharedBucket>();
  const dataTargets = await getReadyReadTargets(resolveServiceReadDbs(env, 'data'));

  for (const target of dataTargets) {
    // 1. Dedicated `shared_buckets` table in DB_DATA (and Master auto-DDL)
    try {
      const rows = await target.db
        .prepare(`SELECT payload_json FROM shared_buckets ORDER BY updated_at DESC LIMIT 200`)
        .all<{ payload_json: string }>();
      for (const r of rows.results || []) {
        try {
          const parsed = JSON.parse(r.payload_json) as SharedBucket;
          if (parsed?.id && !byId.has(parsed.id)) byId.set(parsed.id, parsed);
        } catch {
          // skip
        }
      }
    } catch {
      // continue to legacy check
    }

    // 2. Legacy Master DB fallback (`documents` where type = 'shared_bucket')
    if (target.bindingName === 'DESK_DB') {
      try {
        const legacyRows = await target.db
          .prepare(
            `SELECT payload_json FROM documents WHERE type = 'shared_bucket' ORDER BY updated_at DESC LIMIT 200`
          )
          .all<{ payload_json: string }>();
        for (const r of legacyRows.results || []) {
          try {
            const parsed = JSON.parse(r.payload_json) as SharedBucket;
            if (parsed?.id && !byId.has(parsed.id)) byId.set(parsed.id, parsed);
          } catch {
            // skip
          }
        }
      } catch {
        // ignore
      }
    }
  }

  if (byId.size > 0) {
    return Array.from(byId.values());
  }

  if (env.DESK_KV) {
    try {
      const listed = await env.DESK_KV.list({ prefix: 'bucket:', limit: 200 });
      const vals = await Promise.all(listed.keys.map((k) => env.DESK_KV!.get(k.name, 'text')));
      for (const v of vals) {
        if (typeof v === 'string' && v) {
          try {
            const parsed = JSON.parse(v) as SharedBucket;
            if (parsed?.id && !byId.has(parsed.id)) byId.set(parsed.id, parsed);
          } catch {
            // skip
          }
        }
      }
    } catch {
      // ignore
    }
  }
  return Array.from(byId.values());
}

async function saveSharedBucket(env: DeskWorkerEnv, bucket: SharedBucket): Promise<void> {
  const dataTarget = await getReadyServiceWriteDb(env, 'data');
  if (dataTarget) {
    try {
      await dataTarget.db
        .prepare(
          `INSERT INTO shared_buckets (
            id, name, owner_sub, owner_name, owner_email, payload_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            payload_json = excluded.payload_json,
            updated_at = excluded.updated_at`
        )
        .bind(
          bucket.id,
          bucket.name,
          bucket.ownerSub || '',
          bucket.ownerName,
          bucket.ownerEmail,
          JSON.stringify(bucket),
          bucket.createdAt,
          bucket.updatedAt
        )
        .run();
      await cleanupLegacyMasterRows(env, dataTarget, [
        { sql: `DELETE FROM shared_buckets WHERE id = ?`, bindings: [bucket.id] },
        {
          sql: `DELETE FROM documents WHERE id = ? AND type = 'shared_bucket'`,
          bindings: [bucket.id],
        },
      ]);
      return;
    } catch {
      // fallback to KV
    }
  }
  if (env.DESK_KV) {
    await env.DESK_KV.put(`bucket:${bucket.id}`, JSON.stringify(bucket));
  }
}

async function deleteSharedBucketById(env: DeskWorkerEnv, id: string): Promise<void> {
  const dataTargets = await getReadyReadTargets(resolveServiceReadDbs(env, 'data'));
  await Promise.all(
    dataTargets.map(async (target) => {
      await target.db.prepare(`DELETE FROM shared_buckets WHERE id = ?`).bind(id).run().catch(() => {});
      if (target.bindingName === 'DESK_DB') {
        await target.db
          .prepare(`DELETE FROM documents WHERE id = ? AND type = 'shared_bucket'`)
          .bind(id)
          .run()
          .catch(() => {});
      }
    })
  );
  if (env.DESK_KV) {
    await env.DESK_KV.delete(`bucket:${id}`);
  }
}

async function loadAllDocuments(
  env: DeskWorkerEnv,
  options?: {
    summaryOnly?: boolean;
    filterDocType?: DeskDocType;
    diagnostics?: { failedBindings: string[] };
  }
): Promise<DeskDocument[]> {
  const summaryOnly = Boolean(options?.summaryOnly);
  const filterDocType = options?.filterDocType;
  const commSecret = resolveCommEncryptionSecret(env);
  const rawPayloads: Array<{ rawJson: string; fromDedicatedShard: boolean; hintDocType?: DeskDocType }> = [];
  let doDocs: DeskDocument[] = [];

  await ensureD1Seeded(env);
  const candidateTargets = await getReadyReadTargets(resolveAllDocumentReadDbs(env, filterDocType));

  if (candidateTargets.length > 0) {
    const queryResults = await mapWithConcurrency(
      candidateTargets,
      DEFAULT_D1_CONCURRENCY,
      (target) => queryDocumentsFromD1Target(target, { filterDocType })
    );

    for (const { target, rows, ok } of queryResults) {
      if (!ok) {
        options?.diagnostics?.failedBindings.push(target.bindingName);
      }
      for (const r of rows) {
        if (r.payload_json) {
          rawPayloads.push({
            rawJson: r.payload_json,
            fromDedicatedShard: target.isDedicated,
            hintDocType: filterDocType,
          });
        }
      }
    }
  }

  if (rawPayloads.length === 0 && candidateTargets.length === 0) {
    const stub = getFallbackStoreStub(env);
    if (stub) {
      const res = await stub.fetch('https://desk-internal/__store/documents');
      if (res.ok) {
        const data = (await res.json()) as { documents?: DeskDocument[] };
        doDocs = (data.documents || []).map((d) => ({ ...d, activityLog: ensureInitialActivityLog(d) }));
      }
    }
  }

  const nowMs = Date.now();
  const collectedEntries: Array<{ doc: DeskDocument; fromDedicatedShard: boolean }> = [];

  for (const item of rawPayloads) {
    try {
      const parsed = JSON.parse(item.rawJson) as DeskDocument | StoredDocumentStubEnvelope;
      if (isExpiredRecycleBinItem(parsed as DeskDocument, nowMs)) {
        void deleteDocumentById(env, parsed.id, parsed.type as DeskDocType);
        continue;
      }

      const loaders = {
        commSecret,
        loadChunks: (docId: string) => loadChunksForDoc(env, docId, parsed.type as DeskDocType),
        loadR2Object: (r2Key: string) => loadR2Bytes(env, r2Key),
      };

      if (summaryOnly) {
        if (isTieredStorageStub(parsed)) {
          if (parsed.type === 'groups') {
            const hydratedGroup = await rehydrateDocumentFromTieredStorage(item.rawJson, loaders);
            collectedEntries.push({ doc: hydratedGroup, fromDedicatedShard: item.fromDedicatedShard });
          } else {
            collectedEntries.push({
              doc: buildDocumentSummaryForList(parsed),
              fromDedicatedShard: item.fromDedicatedShard,
            });
          }
        } else {
          const decrypted = await unprotectCommDocumentFromStorage(parsed, commSecret);
          const withLog: DeskDocument = { ...decrypted, activityLog: ensureInitialActivityLog(decrypted) };
          collectedEntries.push({
            doc:
              withLog.type === 'groups'
                ? { ...withLog, payloadHydrated: true }
                : buildDocumentSummaryForList(withLog),
            fromDedicatedShard: item.fromDedicatedShard,
          });
        }
      } else {
        const fullDoc = await rehydrateDocumentFromTieredStorage(item.rawJson, loaders);
        collectedEntries.push({
          doc: { ...fullDoc, activityLog: ensureInitialActivityLog(fullDoc) },
          fromDedicatedShard: item.fromDedicatedShard,
        });
      }
    } catch {
      // skip malformed
    }
  }

  for (const d of doDocs) {
    if (isExpiredRecycleBinItem(d, nowMs)) {
      void deleteDocumentById(env, d.id, d.type);
      continue;
    }
    const decrypted = await unprotectCommDocumentFromStorage(d, commSecret);
    collectedEntries.push({
      doc:
        summaryOnly && decrypted.type !== 'groups'
          ? buildDocumentSummaryForList(decrypted)
          : { ...decrypted, payloadHydrated: true },
      fromDedicatedShard: false,
    });
  }

  const activeOrTrash = mergeDeduplicatedShardDocuments(collectedEntries);

  const formDocsNeedingCheck = activeOrTrash.filter((d) => d.type === 'forms' && !d.deletedAt);
  if (formDocsNeedingCheck.length > 0) {
    try {
      const formTargets = await getReadyReadTargets(resolveAppReadDbs(env, 'forms'));
      const countByDoc = new Map<string, number>();
      for (const target of formTargets) {
        const countRes = await target.db
          .prepare(`SELECT document_id, COUNT(*) AS cnt FROM form_responses GROUP BY document_id`)
          .all<{ document_id: string; cnt: number }>();
        for (const row of countRes.results || []) {
          if (row.document_id && Number(row.cnt) > 0) {
            countByDoc.set(row.document_id, Math.max(countByDoc.get(row.document_id) || 0, Number(row.cnt)));
          }
        }
      }
      for (let i = 0; i < activeOrTrash.length; i += 1) {
        const item = activeOrTrash[i];
        if (item.type !== 'forms' || item.deletedAt) continue;
        const d1Count = countByDoc.get(item.id) || 0;
        if (d1Count <= 0) continue;
        const inlineLen = item.formData?.responses?.length ?? 0;
        const metaLen = item.storageMeta?.totalFormResponses ?? inlineLen;
        if (d1Count > Math.max(inlineLen, metaLen)) {
          if (item.formData) {
            const recovered = await hydrateFullFormResponses(env, item);
            activeOrTrash[i] = recovered;
            if ((recovered.formData?.responses?.length ?? 0) > Math.max(inlineLen, metaLen)) {
              await saveDocument(env, recovered).catch(() => {});
            }
          } else {
            activeOrTrash[i] = {
              ...item,
              payloadHydrated: false,
              storageMeta: item.storageMeta
                ? { ...item.storageMeta, totalFormResponses: d1Count }
                : undefined,
            };
          }
        }
      }
    } catch {
      // Non-fatal if form_responses table is not initialized yet
    }
  }

  return activeOrTrash;
}

async function loadDocumentById(
  env: DeskWorkerEnv,
  id: string,
  hintDocType?: DeskDocType
): Promise<DeskDocument | null> {
  const commSecret = resolveCommEncryptionSecret(env);
  let found: DeskDocument | null = null;
  await ensureD1Seeded(env);
  const candidates = await getReadyReadTargets(resolveAllDocumentReadDbs(env, hintDocType));

  if (candidates.length > 0) {
    // Check dedicated shard(s) first, then Master fallback
    const dedicated = candidates.filter((c) => c.isDedicated);
    const fallbacks = candidates.filter((c) => !c.isDedicated);

    for (const group of [dedicated, fallbacks]) {
      if (group.length === 0) continue;
      const results = await mapWithConcurrency(
        group,
        DEFAULT_D1_CONCURRENCY,
        async (target) => {
          try {
            const row = await target.db
              .prepare(
                `SELECT payload_json FROM documents
                 WHERE id = ? AND type NOT IN ('anf_cloud_backup', 'shared_bucket')`
              )
              .bind(id)
              .first<{ payload_json: string }>();
            return row?.payload_json || null;
          } catch {
            return null;
          }
        }
      );
      const raw = results.find((r): r is string => Boolean(r));
      if (raw) {
        const parsedHint = (() => {
          try {
            return (JSON.parse(raw) as { type?: DeskDocType }).type;
          } catch {
            return hintDocType;
          }
        })();
        const rehydrated = await rehydrateDocumentFromTieredStorage(raw, {
          commSecret,
          loadChunks: (docId) => loadChunksForDoc(env, docId, parsedHint),
          loadR2Object: (r2Key) => loadR2Bytes(env, r2Key),
        });
        found = { ...rehydrated, activityLog: ensureInitialActivityLog(rehydrated) };
        break;
      }
    }
  }

  if (!found && candidates.length === 0) {
    const stub = getFallbackStoreStub(env);
    if (stub) {
      const res = await stub.fetch(`https://desk-internal/__store/documents/${encodeURIComponent(id)}`);
      if (res.ok) {
        const data = (await res.json()) as { document?: DeskDocument };
        if (data.document) {
          const decrypted = await unprotectCommDocumentFromStorage(data.document, commSecret);
          found = { ...decrypted, activityLog: ensureInitialActivityLog(decrypted), payloadHydrated: true };
        }
      }
    }
  }

  if (!found) return null;
  if (isExpiredRecycleBinItem(found)) {
    void deleteDocumentById(env, found.id, found.type);
    return null;
  }

  if (found.type === 'forms' && found.formData) {
    const inlineBefore = found.formData.responses?.length ?? 0;
    const metaBefore = found.storageMeta?.totalFormResponses ?? inlineBefore;
    const hydrated = await hydrateFullFormResponses(env, found);
    found = hydrated;
    const recoveredTotal = hydrated.formData?.responses?.length ?? 0;
    if (recoveredTotal > Math.max(inlineBefore, metaBefore)) {
      await saveDocument(env, hydrated).catch(() => {});
    }
  }

  return found;
}

async function saveDocument(env: DeskWorkerEnv, doc: DeskDocument): Promise<DeskDocument> {
  let workingDoc: DeskDocument = {
    ...doc,
    activityLog: ensureInitialActivityLog(doc),
  };

  // 1. Anti-Base64 Bloat Guard: extract oversized inline data:image/* (>24 KB) to R2 `/assets`
  if (env.DESK_R2) {
    const ownerSub = workingDoc.ownerSub || 'auth0|workspace';
    const extracted = await extractOversizedBase64Assets(workingDoc, (assetInput) =>
      offloadBase64AssetToR2(env, ownerSub, assetInput)
    );
    workingDoc = extracted.doc;
  }

  // 2. Massive VZ Forms Responses Tiering -> writes directly to DB_FORMS (`vz_forms_db`) with Master fallback
  let fullFormResponsesForCaller: FormResponseRecord[] | null = null;
  let totalFormResponses: number | undefined;
  if (workingDoc.type === 'forms' && workingDoc.formData && Array.isArray(workingDoc.formData.responses)) {
    const trimmed = trimFormResponsesForInlineDoc(workingDoc);
    totalFormResponses = trimmed.totalResponses;
    if (trimmed.overflowResponses.length > 0) {
      fullFormResponsesForCaller = workingDoc.formData.responses;
      const formsDb = await getReadyAppWriteDb(env, 'forms');
      if (formsDb) {
        for (const r of trimmed.overflowResponses.slice(0, 200)) {
          await formsDb.db
            .prepare(
              `INSERT OR IGNORE INTO form_responses (id, document_id, respondent, values_json, submitted_at)
               VALUES (?, ?, ?, ?, ?)`
            )
            .bind(r.id, workingDoc.id, r.respondent, JSON.stringify(r.values), r.submittedAt)
            .run()
            .catch(() => {});
        }
      }
      if (env.DESK_R2 && trimmed.totalResponses > FORM_RESPONSES_R2_ARCHIVE_THRESHOLD) {
        const archiveBytes = await gzipCompressUtf8(JSON.stringify(workingDoc.formData.responses));
        await env.DESK_R2.put(buildFormResponsesArchiveR2Key(workingDoc.id), archiveBytes, {
          httpMetadata: { contentType: 'application/gzip' },
          customMetadata: { documentId: workingDoc.id, count: String(trimmed.totalResponses) },
        }).catch(() => {});
      }
      workingDoc = trimmed.doc;
    }
  }

  // 3. Prepare 3-Tier Hybrid Write Plan (AES-256-GCM before gzip -> Tier 1 D1 Inline / Tier 2 D1 Chunks / Tier 3 R2)
  const commSecret = resolveCommEncryptionSecret(env);
  const plan = await prepareDocumentForTieredStorage(workingDoc, {
    commSecret,
    hasR2: Boolean(env.DESK_R2),
    totalFormResponses,
  });

  // 4. Route write directly to the document's dedicated per-app D1 DB (`DB_DOCS`..`DB_CONTACTS`),
  //    with automatic Zero-CLI Auto-DDL and transparent Master DB fallback when a shard isn't bound yet.
  const writeTarget = await getReadyAppWriteDb(env, workingDoc.type);
  if (writeTarget) {
    try {
      if (plan.tier === 'r2_offload' && plan.r2ObjectKey && plan.r2Bytes && env.DESK_R2) {
        await env.DESK_R2.put(plan.r2ObjectKey, plan.r2Bytes, {
          httpMetadata: { contentType: 'application/gzip' },
          customMetadata: {
            documentId: workingDoc.id,
            tier: 'r2_offload',
            sha256: plan.storageMeta.sha256 || '',
          },
        });
      }

      if (plan.tier === 'd1_chunked' && plan.chunks.length > 0) {
        await writeTarget.db
          .prepare(`DELETE FROM document_payload_chunks WHERE document_id = ?`)
          .bind(workingDoc.id)
          .run();
        for (const chunk of plan.chunks) {
          await writeTarget.db
            .prepare(
              `INSERT INTO document_payload_chunks (
                document_id, chunk_index, total_chunks, encoding, sha256, chunk_data, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              chunk.document_id,
              chunk.chunk_index,
              chunk.total_chunks,
              chunk.encoding,
              chunk.sha256,
              chunk.chunk_data,
              chunk.updated_at
            )
            .run();
        }
      }

      await upsertDocInD1(writeTarget.db, workingDoc, plan.d1PayloadJson, plan.r2ObjectKey, env);

      if (plan.shouldClearChunks) {
        await writeTarget.db
          .prepare(`DELETE FROM document_payload_chunks WHERE document_id = ?`)
          .bind(workingDoc.id)
          .run()
          .catch(() => {});
      }

      // Delete stale legacy row + chunks in Master DB (`DESK_DB`) strictly AFTER dedicated shard write succeeded
      await cleanupLegacyMasterDocumentRow(env, writeTarget, workingDoc.id);

      if (fullFormResponsesForCaller && plan.cleanDoc.formData) {
        return {
          ...plan.cleanDoc,
          formData: {
            ...plan.cleanDoc.formData,
            responses: fullFormResponsesForCaller,
          },
        };
      }
      return plan.cleanDoc;
    } catch {
      // Fall through to DO fallback if D1 write fails
    }
  }

  const protectedFallback = await protectCommDocumentForStorage(workingDoc, commSecret);
  const stub = getFallbackStoreStub(env);
  if (stub) {
    const fallbackRes = await stub.fetch(
      `https://desk-internal/__store/documents/${encodeURIComponent(workingDoc.id)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(protectedFallback),
      }
    );
    if (!fallbackRes.ok) {
      throw new Error('Gagal menyimpan dokumen ke penyimpanan cadangan Durable Object.');
    }
    return plan.cleanDoc;
  }

  throw new Error('Storage service temporarily unavailable.');
}

async function deleteDocumentById(
  env: DeskWorkerEnv,
  id: string,
  hintDocType?: DeskDocType
): Promise<boolean> {
  await purgeR2AssetsForDoc(env, id);
  if (env.DESK_KV) {
    try {
      await env.DESK_KV.delete(`doc_cache:${id}`);
    } catch {
      // ignore
    }
  }

  const candidates = await getReadyReadTargets(resolveAllDocumentReadDbs(env, hintDocType));
  const pubTargets = await getReadyReadTargets(resolveServiceReadDbs(env, 'pub'));
  let deletedFromAnyD1 = false;

  await Promise.all(
    pubTargets.map((t) =>
      t.db.prepare(`DELETE FROM document_publications WHERE document_id = ?`).bind(id).run().catch(() => {})
    )
  );

  for (const target of candidates) {
    try {
      const existing = await target.db
        .prepare(`SELECT id FROM documents WHERE id = ?`)
        .bind(id)
        .first<{ id: string }>();
      if (!existing) continue;
      await target.db.prepare(`DELETE FROM document_payload_chunks WHERE document_id = ?`).bind(id).run().catch(() => {});
      await target.db.prepare(`DELETE FROM document_revisions WHERE document_id = ?`).bind(id).run().catch(() => {});
      await target.db.prepare(`DELETE FROM document_publications WHERE document_id = ?`).bind(id).run().catch(() => {});
      await target.db.prepare(`DELETE FROM form_responses WHERE document_id = ?`).bind(id).run().catch(() => {});
      await target.db.prepare(`DELETE FROM documents WHERE id = ?`).bind(id).run();
      deletedFromAnyD1 = true;
    } catch {
      // continue across shards
    }
  }

  if (deletedFromAnyD1) return true;

  const stub = getFallbackStoreStub(env);
  if (stub) {
    const res = await stub.fetch(`https://desk-internal/__store/documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      const data = (await res.json()) as { deleted?: boolean };
      return Boolean(data.deleted);
    }
  }
  return false;
}

async function loadPublishedDocBySlug(env: DeskWorkerEnv, slug: string): Promise<DeskDocument | null> {
  const pubTargets = await getReadyReadTargets(resolveServiceReadDbs(env, 'pub'));
  for (const target of pubTargets) {
    try {
      const pubRow = await target.db
        .prepare(`SELECT document_id, doc_type FROM document_publications WHERE slug = ? LIMIT 1`)
        .bind(slug)
        .first<{ document_id: string; doc_type?: string }>();
      if (pubRow?.document_id) {
        const hintType = isValidDocType(pubRow.doc_type) ? pubRow.doc_type : undefined;
        const doc = await loadDocumentById(env, pubRow.document_id, hintType);
        if (doc && !doc.deletedAt && doc.sharing.visibility === 'published') {
          return doc;
        }
      }
    } catch {
      // Legacy fallback without doc_type column
      try {
        const pubRow = await target.db
          .prepare(`SELECT document_id FROM document_publications WHERE slug = ? LIMIT 1`)
          .bind(slug)
          .first<{ document_id: string }>();
        if (pubRow?.document_id) {
          const doc = await loadDocumentById(env, pubRow.document_id);
          if (doc && !doc.deletedAt && doc.sharing.visibility === 'published') {
            return doc;
          }
        }
      } catch {
        // continue
      }
    }
  }

  const all = await loadAllDocuments(env);
  return (
    all.find(
      (d) => !d.deletedAt && d.sharing.visibility === 'published' && d.sharing.publish?.slug === slug
    ) ?? null
  );
}

async function loadUnlistedDocByToken(
  env: DeskWorkerEnv,
  token: string,
  hintDocType?: DeskDocType
): Promise<DeskDocument | null> {
  const commSecret = resolveCommEncryptionSecret(env);

  const queryTokenAcrossTargets = async (
    rawTargets: ReturnType<typeof resolveAllDocumentReadDbs>
  ): Promise<{ matched: boolean; doc: DeskDocument | null }> => {
    const candidates = await getReadyReadTargets(rawTargets);
    const { dedicated, fallbacks } = partitionDedicatedFirstTargets(candidates);

    for (const group of [dedicated, fallbacks]) {
      if (group.length === 0) continue;
      const results = await mapWithConcurrency(group, DEFAULT_D1_CONCURRENCY, async (target) => {
        try {
          const row = await target.db
            .prepare(`SELECT payload_json FROM documents WHERE unlisted_token = ? LIMIT 1`)
            .bind(token)
            .first<{ payload_json: string }>();
          return row?.payload_json || null;
        } catch {
          return null;
        }
      });
      const raw = results.find((r): r is string => Boolean(r));
      if (raw) {
        const parsedHint = (() => {
          try {
            return (JSON.parse(raw) as { type?: DeskDocType }).type;
          } catch {
            return hintDocType;
          }
        })();
        const rehydrated = await rehydrateDocumentFromTieredStorage(raw, {
          commSecret,
          loadChunks: (docId) => loadChunksForDoc(env, docId, parsedHint),
          loadR2Object: (r2Key) => loadR2Bytes(env, r2Key),
        });
        // Authoritative shard match: if revoked, soft-deleted, or expired, do NOT fall back to a stale Master row
        if (
          rehydrated.deletedAt ||
          isExpiredRecycleBinItem(rehydrated) ||
          rehydrated.sharing.visibility !== 'unlisted' ||
          rehydrated.sharing.unlistedToken !== token
        ) {
          return { matched: true, doc: null };
        }
        return { matched: true, doc: rehydrated };
      }
    }
    return { matched: false, doc: null };
  };

  // 1. Fast path: check hinted app shard first (e.g. `forms.vz.gay` -> `DB_FORMS`)
  if (hintDocType) {
    const hintedOnlyDedicated = resolveAppReadDbs(env, hintDocType).filter((t) => t.isDedicated);
    if (hintedOnlyDedicated.length > 0) {
      const hintedRes = await queryTokenAcrossTargets(hintedOnlyDedicated);
      if (hintedRes.matched) return hintedRes.doc;
    }
  }

  // 2. Full dedicated-first scan across all 17 app shards, then Master DB (`DESK_DB`) fallback
  const fullRes = await queryTokenAcrossTargets(resolveAllDocumentReadDbs(env));
  if (fullRes.matched) return fullRes.doc;

  const all = await loadAllDocuments(env, { filterDocType: hintDocType });
  const fromHint =
    all.find(
      (d) => !d.deletedAt && d.sharing.visibility === 'unlisted' && d.sharing.unlistedToken === token
    ) ?? null;
  if (fromHint || !hintDocType) return fromHint;

  const allUnfiltered = await loadAllDocuments(env);
  return (
    allUnfiltered.find(
      (d) => !d.deletedAt && d.sharing.visibility === 'unlisted' && d.sharing.unlistedToken === token
    ) ?? null
  );
}

function isStarterSeedDocument(doc: DeskDocument): boolean {
  const ownerEmail = normalizeSsoEmail(doc.ownerEmail || '');
  return (
    ownerEmail === 'tim@vz.gay' ||
    doc.ownerSub === 'auth0|workspace' ||
    doc.ownerSub === 'auth0|seed-owner'
  );
}

function resolveWorkerChatAccess(
  doc: DeskDocument,
  user: VerifiedAuth0User | null,
  allDocs: DeskDocument[],
  env: DeskWorkerEnv,
  buckets: SharedBucket[] = [],
  channelShareToken?: string
): ChatAccessResolution {
  const isOwner = canUserManageDoc(doc, user, env);
  const trustedEmail = user ? getTrustedAuthEmail(user) : undefined;
  const userEmails = [trustedEmail, user?.vzMail]
    .filter((e): e is string => Boolean(e && e.trim()))
    .map((e) => normalizeSsoEmail(e));
  let hasFullRoomViaGroupOrBucket = false;
  let roomGroupRole: ShareRole | undefined;

  if (isStarterSeedDocument(doc)) {
    hasFullRoomViaGroupOrBucket = true;
    roomGroupRole = 'viewer';
  } else if (!isOwner && user) {
    if (doc.sharedBucketId) {
      const bucket = buckets.find((b) => b.id === doc.sharedBucketId);
      if (
        isUserInSharedBucket(
          bucket,
          {
            sub: user.sub,
            legacyAuth0Sub: user.legacyAuth0Sub,
            email: trustedEmail,
            vzMail: user.vzMail,
          },
          allDocs
        )
      ) {
        hasFullRoomViaGroupOrBucket = true;
        roomGroupRole = 'editor';
      }
    }
    if (!hasFullRoomViaGroupOrBucket && doc.sharing.allowedGroupIds.length > 0 && userEmails.length > 0) {
      const groupEmails = collectOwnerScopedGroupMemberEmails(doc, allDocs);
      const inGroup = doc.sharing.allowedGroupIds.some((gid) =>
        (groupEmails[gid] || []).some((m) => userEmails.includes(normalizeSsoEmail(m)))
      );
      if (inGroup) {
        hasFullRoomViaGroupOrBucket = true;
        const evalAcc = evaluateDocumentAccess(doc, {
          sub: user.sub,
          legacyAuth0Sub: user.legacyAuth0Sub,
          email: trustedEmail,
          vzMail: user.vzMail,
          groupMemberEmails: groupEmails,
        });
        roomGroupRole = evalAcc.role === 'editor' ? 'editor' : 'viewer';
      }
    }
  }

  return resolveChatAccessForCaller(doc, {
    isOwner,
    callerEmail: trustedEmail || user?.vzMail,
    hasFullRoomViaGroupOrBucket,
    roomGroupRole,
    channelShareToken,
  });
}

function canUserReadDoc(
  doc: DeskDocument,
  user: VerifiedAuth0User | null,
  allDocs: DeskDocument[],
  env: DeskWorkerEnv,
  buckets: SharedBucket[] = []
): boolean {
  // Deleted items in Recycle Bin are ONLY visible to the document owner / admin
  if (doc.deletedAt) {
    return canUserManageDoc(doc, user, env);
  }
  if (isStarterSeedDocument(doc)) return true;
  if (doc.sharing.visibility === 'published') return true;
  if (!user) return false;
  const trustedEmail = getTrustedAuthEmail(user);
  if (isWorkerUserAdmin(user, env)) return true;
  if (doc.sharedBucketId) {
    const bucket = buckets.find((b) => b.id === doc.sharedBucketId);
    if (
      isUserInSharedBucket(
        bucket,
        {
          sub: user.sub,
          legacyAuth0Sub: user.legacyAuth0Sub,
          email: trustedEmail,
          vzMail: user.vzMail,
        },
        allDocs
      )
    ) {
      return true;
    }
  }
  const access = evaluateDocumentAccess(doc, {
    sub: user.sub,
    legacyAuth0Sub: user.legacyAuth0Sub,
    email: trustedEmail,
    vzMail: user.vzMail,
    groupMemberEmails: collectOwnerScopedGroupMemberEmails(doc, allDocs),
  });
  if (access.allowed) return true;
  if (doc.type === 'chat') {
    return resolveWorkerChatAccess(doc, user, allDocs, env, buckets).hasRoomAccess;
  }
  return false;
}

function isDocStrictlyOwnedByUser(
  doc: DeskDocument,
  user: VerifiedAuth0User | null
): boolean {
  if (!user) return false;
  if (isStarterSeedDocument(doc)) return false;
  const trustedEmail = getTrustedAuthEmail(user);
  return matchesDualIdentityOwner(
    { ownerSub: doc.ownerSub, ownerEmail: doc.ownerEmail },
    {
      sub: user.sub,
      legacyAuth0Sub: user.legacyAuth0Sub,
      email: trustedEmail,
      vzMail: user.vzMail,
    }
  );
}

function canUserManageDoc(
  doc: DeskDocument,
  user: VerifiedAuth0User | null,
  env: DeskWorkerEnv
): boolean {
  if (!user) return false;
  if (isWorkerUserAdmin(user, env)) return true;
  return isDocStrictlyOwnedByUser(doc, user);
}

function sanitizeDocumentForCaller(
  doc: DeskDocument,
  user: VerifiedAuth0User | null,
  allDocs: DeskDocument[],
  env: DeskWorkerEnv,
  buckets: SharedBucket[] = []
): DeskDocument {
  if (canUserManageDoc(doc, user, env)) {
    if (doc.type === 'chat') {
      return filterChatDocForCaller(doc, resolveWorkerChatAccess(doc, user, allDocs, env, buckets));
    }
    return doc;
  }
  const canWrite = canUserWriteDoc(doc, user, allDocs, env, buckets);
  const chatAccess =
    doc.type === 'chat' ? resolveWorkerChatAccess(doc, user, allDocs, env, buckets) : null;
  const scopedDoc = chatAccess ? filterChatDocForCaller(doc, chatAccess) : doc;
  return {
    ...scopedDoc,
    formData:
      scopedDoc.formData && !canWrite
        ? {
            ...scopedDoc.formData,
            responses: [],
          }
        : scopedDoc.formData,
    sharing: {
      ...scopedDoc.sharing,
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken:
        canWrite && (!chatAccess || chatAccess.isFullRoomAccess)
          ? scopedDoc.sharing.unlistedToken
          : '',
      channelShares: chatAccess?.canShareChannels ? scopedDoc.sharing.channelShares : undefined,
    },
  };
}

function canUserWriteDoc(
  doc: DeskDocument,
  user: VerifiedAuth0User | null,
  allDocs: DeskDocument[],
  env: DeskWorkerEnv,
  buckets: SharedBucket[] = []
): boolean {
  if (!user) return false;
  if (doc.deletedAt) return false;
  const trustedEmail = getTrustedAuthEmail(user);
  if (isWorkerUserAdmin(user, env)) return true;
  // Starter seed documents are strictly read-only for regular users (client forks on edit)
  if (isStarterSeedDocument(doc)) return false;
  if (doc.sharedBucketId) {
    const bucket = buckets.find((b) => b.id === doc.sharedBucketId);
    if (
      isUserInSharedBucket(
        bucket,
        {
          sub: user.sub,
          legacyAuth0Sub: user.legacyAuth0Sub,
          email: trustedEmail,
          vzMail: user.vzMail,
        },
        allDocs
      )
    ) {
      return true;
    }
  }
  const access = evaluateDocumentAccess(doc, {
    sub: user.sub,
    legacyAuth0Sub: user.legacyAuth0Sub,
    email: trustedEmail,
    vzMail: user.vzMail,
    groupMemberEmails: collectOwnerScopedGroupMemberEmails(doc, allDocs),
  });
  if (access.allowed && (access.role === 'owner' || access.role === 'editor')) return true;
  if (doc.type === 'chat') {
    const chatAccess = resolveWorkerChatAccess(doc, user, allDocs, env, buckets);
    return Object.values(chatAccess.channelRoles).some((r) => r === 'post');
  }
  return false;
}

export default {
  async fetch(
    request: Request,
    env: DeskWorkerEnv,
    ctx?: { waitUntil(promise: Promise<unknown>): void }
  ): Promise<Response> {
    const url = new URL(request.url);
    const hostname = resolveEffectiveRequestHostname(url.hostname, request.headers);
    const effectiveOrigin = `${url.protocol}//${hostname}${url.port ? `:${url.port}` : ''}`;
    const pathname = url.pathname;
    const isHttps = url.protocol === 'https:';

    // Opportunistic idle Tier 2 (D1 Chunks) -> Tier 3 (R2) compaction in background (0ms latency impact)
    if (ctx && env.DESK_R2 && pathname.startsWith('/api/')) {
      ctx.waitUntil(flushIdleChunkedDocumentsToR2(env));
    }

    // 1. WebSocket Collaboration & VZ Chat Upgrade -> Durable Object DeskRoomDO (authenticated via single-use ticket)
    if (pathname === '/ws' && request.headers.get('upgrade')?.toLowerCase() === 'websocket') {
      if (!env.DESK_ROOMS) {
        return jsonRes({ error: 'Realtime collaboration service temporarily unavailable.' }, 503);
      }
      if (!isAllowedWsOrigin(request.headers.get('origin'), hostname)) {
        return jsonRes({ error: 'Forbidden WebSocket origin.' }, 403);
      }
      const roomId = url.searchParams.get('docId') || '';
      const ticket = url.searchParams.get('ticket') || '';
      if (!ID_PATTERN.test(roomId) || !/^[a-f0-9]{32,64}$/i.test(ticket)) {
        return jsonRes({ error: 'Valid docId and single-use realtime ticket are required.' }, 401);
      }
      const stub = env.DESK_ROOMS.get(env.DESK_ROOMS.idFromName(roomId));
      return stub.fetch(request);
    }

    // 1b. Presentation Dual-Screen Cast & Remote HP WebSocket -> Dedicated Cast Durable Object room (0 D1 writes)
    if (pathname === '/ws/present-cast' && request.headers.get('upgrade')?.toLowerCase() === 'websocket') {
      if (!env.DESK_ROOMS) {
        return jsonRes({ error: 'Presentation cast service temporarily unavailable.' }, 503);
      }
      if (!isAllowedWsOrigin(request.headers.get('origin'), hostname)) {
        return jsonRes({ error: 'Forbidden WebSocket origin.' }, 403);
      }
      const sessionId = (url.searchParams.get('sessionId') || '').trim();
      if (!/^[a-zA-Z0-9_-]{8,64}$/.test(sessionId)) {
        return jsonRes({ error: 'Valid cast sessionId is required.' }, 400);
      }
      const stub = env.DESK_ROOMS.get(env.DESK_ROOMS.idFromName(`cast_${sessionId}`));
      return stub.fetch(request);
    }

    // 1c. Presentation Cast 6-digit PIN Registry (Ephemeral Durable Object storage, zero D1 writes)
    if (pathname === '/api/present-cast/sessions' && request.method === 'POST') {
      if (!env.DESK_ROOMS) {
        return jsonRes({ error: 'Presentation cast service temporarily unavailable.' }, 503);
      }
      const body = (await request.json().catch(() => ({}))) as {
        sessionId?: string;
        pinCode?: string;
        presenterToken?: string;
        title?: string;
      };
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
      const presenterToken = typeof body.presenterToken === 'string' ? body.presenterToken.trim() : '';
      if (!/^[a-zA-Z0-9_-]{8,64}$/.test(sessionId) || !/^[a-f0-9]{24,96}$/i.test(presenterToken)) {
        return jsonRes({ error: 'Invalid cast session payload.' }, 400);
      }
      // Bind presenterToken on the cast room DO first
      const roomStub = env.DESK_ROOMS.get(env.DESK_ROOMS.idFromName(`cast_${sessionId}`));
      const regRes = await roomStub.fetch(
        new Request('https://do.internal/__cast/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ presenterToken }),
        })
      );
      if (!regRes.ok) {
        return jsonRes({ error: 'Session ID already owned by another presenter.' }, 403);
      }
      // Store 6-digit PIN lookup on singleton registry DO
      const pinStub = env.DESK_ROOMS.get(env.DESK_ROOMS.idFromName('__vz_present_cast_pins__'));
      const pinRes = await pinStub.fetch(
        new Request('https://do.internal/__cast/pin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
      );
      const pinPayload = await pinRes.json().catch(() => ({ ok: false }));
      return jsonRes(pinPayload, pinRes.status);
    }

    if (pathname.startsWith('/api/present-cast/sessions/') && request.method === 'GET') {
      if (!env.DESK_ROOMS) {
        return jsonRes({ error: 'Presentation cast service temporarily unavailable.' }, 503);
      }
      const pin = decodeURIComponent(pathname.slice('/api/present-cast/sessions/'.length)).replace(/\D/g, '');
      if (!/^\d{6}$/.test(pin)) {
        return jsonRes({ error: 'PIN harus berupa 6 digit angka.' }, 400);
      }
      const pinStub = env.DESK_ROOMS.get(env.DESK_ROOMS.idFromName('__vz_present_cast_pins__'));
      const pinRes = await pinStub.fetch(new Request(`https://do.internal/__cast/pin/${pin}`, { method: 'GET' }));
      const pinPayload = await pinRes.json().catch(() => ({ error: 'Not found' }));
      return jsonRes(pinPayload, pinRes.status);
    }

    // 2. Dynamic robots.txt, sitemap.xml, and AI/Search discovery endpoints (/llms.txt, /llvm.txt)
    if (pathname === '/robots.txt') {
      const sitemaps = new Set<string>([
        `https://${hostname}/sitemap.xml`,
        `https://${UGC_CANONICAL_HOST}/sitemap.xml`,
      ]);
      const body = [
        'User-agent: *',
        'Allow: /',
        'Allow: /llms.txt',
        'Allow: /llms-full.txt',
        'Allow: /llvm.txt',
        'Allow: /llvm-full.txt',
        'Disallow: /s/',
        'Disallow: /api/',
        'Disallow: /ws',
        'Disallow: /deploy',
        'Disallow: /cloudflare',
        'Disallow: /moderation',
        'Disallow: /abuse-inbox',
        ...Array.from(sitemaps).map((sm) => `Sitemap: ${sm}`),
      ].join('\n');
      return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }

    if (
      (pathname === '/llms.txt' ||
        pathname === '/llms-full.txt' ||
        pathname === '/llvm.txt' ||
        pathname === '/llvm-full.txt') &&
      request.method === 'GET'
    ) {
      const allDocs = await loadAllDocuments(env, { summaryOnly: true });
      const isFull = pathname.endsWith('-full.txt');
      const variant = pathname.startsWith('/llvm') ? 'llvm' : 'llms';
      return new Response(buildLlmsTxt(allDocs, { full: isFull, variant }), {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=600',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    if (pathname === '/sitemap.xml') {
      const allDocs = await loadAllDocuments(env, { summaryOnly: true });
      const published = allDocs.filter((d) => d.sharing.visibility === 'published' && d.sharing.publish?.slug);
      return new Response(buildSitemapXml(published), {
        headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
      });
    }

    if (pathname === '/manifest.webmanifest' && request.method === 'GET') {
      const hostCtx = resolveHostContext(hostname, pathname, url.search);
      const explicitApp = url.searchParams.get('app') || resolveSubdomainIconKey(hostCtx);
      const manifest = buildSubdomainWebManifest(hostCtx, 'id', explicitApp);
      return new Response(JSON.stringify(manifest, null, 2), {
        headers: {
          'Content-Type': 'application/manifest+json; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    // 2b. Dynamic bespoke per-subdomain Vector Favicon & OpenGraph social card SVGs
    if (
      (pathname === '/api/app-icon.svg' ||
        pathname === '/icon.svg' ||
        pathname === '/favicon.svg' ||
        pathname === '/favicon.ico') &&
      request.method === 'GET'
    ) {
      const hostCtx = resolveHostContext(hostname, pathname, url.search);
      const appKey = url.searchParams.get('app') || resolveSubdomainIconKey(hostCtx);
      return new Response(renderAppIconSvg(appKey), {
        headers: {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': url.searchParams.has('v') ? 'public, max-age=86400' : 'no-cache, must-revalidate',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    if (pathname === '/api/og-card.svg' && request.method === 'GET') {
      const hostCtx = resolveHostContext(hostname, pathname, url.search);
      const svg = renderOgCardSvg({
        app: url.searchParams.get('app') || resolveSubdomainIconKey(hostCtx),
        title: url.searchParams.get('title') || undefined,
        subtitle: url.searchParams.get('subtitle') || undefined,
      });
      return new Response(svg, {
        headers: {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    // 3. Health & Auth0 Public Config
    if (pathname === '/api/health' && request.method === 'GET') {
      return jsonRes({
        ok: true,
        service: 'vz-desk',
        domain: 'desk.vz.gay',
        ugcCanonicalHost: UGC_CANONICAL_HOST,
        ugcAliasHost: UGC_ALIAS_HOST,
        supportedApps: 17,
        timestamp: new Date().toISOString(),
      });
    }

    // Internal Service Binding RPC for vzdashboard (myaccount.vz.gay) — strictly read-only
    if (pathname === '/internal/v1/user-summary' && request.method === 'GET') {
      return handleInternalUserSummary(request, env);
    }

    if (pathname === '/api/auth/config' && request.method === 'GET') {
      const oidc = resolveWorkerOidcConfig(env);
      const callbackUrl = resolveVzOidcRedirectUri(request.url, env.OIDC_REDIRECT_URI);
      return jsonRes({
        configured: Boolean(oidc.domain && oidc.clientId),
        issuer: oidc.issuer,
        domain: oidc.domain,
        clientId: oidc.clientId,
        audience: oidc.audience,
        callbackUrl,
        appUrl: effectiveOrigin,
        myAccountUrl: oidc.myAccountUrl,
        ugcCanonicalHost: UGC_CANONICAL_HOST,
        ugcAliasHost: UGC_ALIAS_HOST,
        accountPortalStatus: 'external',
      });
    }

    // Start OIDC PKCE (S256) flow from desk.vz.gay or ANY of the 22 VZ Desk subdomains
    if (pathname === '/api/auth/oidc/start' && request.method === 'POST') {
      const oidc = resolveWorkerOidcConfig(env);
      let body: { returnTo?: string; screenHint?: 'login' | 'signup' } = {};
      try {
        body = (await request.json()) as { returnTo?: string; screenHint?: 'login' | 'signup' };
      } catch {
        // Optional body
      }
      const redirectUri = resolveVzOidcRedirectUri(request.url, env.OIDC_REDIRECT_URI);
      const returnTo = sanitizeVzDeskReturnTo(body.returnTo, effectiveOrigin);
      const state = generateRandomOidcToken(24);
      const nonce = generateRandomOidcToken(24);
      const codeVerifier = generatePkceCodeVerifier();

      await saveWorkerOidcPkceState(env, state, {
        codeVerifier,
        nonce,
        returnTo,
        redirectUri,
        clientId: oidc.clientId,
        createdAt: Date.now(),
      });

      const authorizeUrl = await buildVzAuthorizeUrl({
        issuer: oidc.issuer,
        clientId: oidc.clientId,
        redirectUri,
        state,
        nonce,
        codeVerifier,
        screenHint: body.screenHint,
      });

      return jsonRes({ ok: true, authorizeUrl });
    }

    // OIDC PKCE Callback (desk.vz.gay/auth/callback or preview host /auth/callback)
    if (pathname === '/auth/callback' && request.method === 'GET') {
      const oidc = resolveWorkerOidcConfig(env);
      const oauthError = url.searchParams.get('error');
      const oauthErrorDesc = url.searchParams.get('error_description');
      const code = (url.searchParams.get('code') || '').trim();
      const state = (url.searchParams.get('state') || '').trim();

      const redirectWithError = (targetBase: string, msg: string) => {
        const dest = new URL(sanitizeVzDeskReturnTo(targetBase, effectiveOrigin));
        dest.searchParams.set('auth_error', msg.slice(0, 180));
        return Response.redirect(dest.toString(), 302);
      };

      const pkceState = state ? await consumeWorkerOidcPkceState(env, state) : null;
      const returnTarget = pkceState?.returnTo || `${effectiveOrigin}/`;

      if (oauthError) {
        return redirectWithError(
          returnTarget,
          oauthErrorDesc || 'Proses masuk Akun VZ dibatalkan.'
        );
      }
      if (!code || !pkceState) {
        return redirectWithError(
          returnTarget,
          'Sesi masuk tidak valid atau telah kedaluwarsa. Silakan coba masuk kembali.'
        );
      }

      const tokenForm = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: pkceState.clientId,
        redirect_uri: pkceState.redirectUri,
        code_verifier: pkceState.codeVerifier,
      });

      const tokenReqInit: RequestInit = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: tokenForm.toString(),
      };

      let tokenRes: Response;
      try {
        if (env.VZACCOUNTS) {
          try {
            tokenRes = await env.VZACCOUNTS.fetch(
              'https://vzaccounts.internal/oauth/token',
              tokenReqInit
            );
          } catch (bindingErr) {
            console.error('[vzdesk-oidc] VZACCOUNTS binding fetch failed, retrying HTTPS:', String(bindingErr));
            tokenRes = await fetch(`${oidc.issuer}/oauth/token`, tokenReqInit);
          }
        } else {
          tokenRes = await fetch(`${oidc.issuer}/oauth/token`, tokenReqInit);
        }
      } catch (err) {
        console.error('[vzdesk-oidc] token endpoint unreachable:', String(err));
        return redirectWithError(returnTarget, 'Gagal menghubungi server Akun VZ.');
      }

      if (!tokenRes.ok) {
        const errBody = await tokenRes.text().catch(() => '');
        console.error(
          `[vzdesk-oidc] token exchange failed: status=${tokenRes.status} viaBinding=${Boolean(env.VZACCOUNTS)} body=${errBody.slice(0, 200)}`
        );
        return redirectWithError(returnTarget, 'Penukaran kode masuk Akun VZ gagal.');
      }

      const tokenPayload = (await tokenRes.json()) as {
        access_token?: string;
        id_token?: string;
      };
      const accessToken = (tokenPayload.access_token || '').trim();
      const idToken = (tokenPayload.id_token || '').trim();
      const primaryToken = idToken || accessToken;
      if (!primaryToken) {
        return redirectWithError(returnTarget, 'Token Akun VZ tidak ditemukan.');
      }

      // Verify JWT cryptographically against accounts.vz.gay JWKS (or VZACCOUNTS binding)
      const verified = await verifyAuth0Token(primaryToken, {
        domain: oidc.domain,
        audience: idToken ? pkceState.clientId : oidc.audience || undefined,
        accountsBinding: env.VZACCOUNTS,
      });

      if (!verified.ok || !verified.user) {
        console.error(
          `[vzdesk-oidc] JWT verify failed: code=${verified.errorCode ?? 'unknown'} desc=${verified.errorDescription ?? ''}`
        );
        return redirectWithError(returnTarget, 'Verifikasi tanda tangan Akun VZ gagal.');
      }

      // Enforce OIDC nonce binding on ID Token when present
      if (idToken) {
        const rawPayload = decodeJwtPayloadUnsafe(idToken);
        if (
          rawPayload &&
          typeof rawPayload.nonce === 'string' &&
          rawPayload.nonce !== pkceState.nonce
        ) {
          return redirectWithError(returnTarget, 'Validasi keamanan sesi masuk gagal.');
        }
      }

      let sessionUser: VerifiedDeskUser = verified.user;
      if (accessToken) {
        const enriched = await fetchVzAccountUserInfo(
          oidc.domain,
          accessToken,
          globalThis.fetch,
          env.VZACCOUNTS
        );
        if (enriched && enriched.sub === sessionUser.sub) {
          sessionUser = {
            ...sessionUser,
            legacyAuth0Sub: enriched.legacyAuth0Sub ?? sessionUser.legacyAuth0Sub,
            email: enriched.email ?? sessionUser.email,
            vzMail: enriched.vzMail ?? sessionUser.vzMail,
            emailVerified: enriched.emailVerified ?? sessionUser.emailVerified,
            name: enriched.name ?? sessionUser.name,
            username: enriched.username ?? sessionUser.username,
            picture: enriched.picture ?? sessionUser.picture,
          };
        }
      }

      const rawSessionToken = generateRandomOidcToken(32);
      await saveWorkerDeskSession(env, rawSessionToken, {
        user: sessionUser,
        accessToken: accessToken || idToken,
        createdAt: Date.now(),
        expiresAt: Date.now() + DESK_SESSION_TTL_SEC * 1000,
      });

      const cookieHeader = buildDeskSessionCookie({
        token: rawSessionToken,
        hostname,
        maxAgeSec: DESK_SESSION_TTL_SEC,
        isHttps,
      });

      const headers = new Headers({
        Location: sanitizeVzDeskReturnTo(returnTarget, effectiveOrigin),
        'Cache-Control': 'no-store',
      });
      headers.append('Set-Cookie', cookieHeader);
      return new Response(null, { status: 302, headers });
    }

    // Current VZ Account session check (used on mount by SPA across desk.vz.gay and all subdomains)
    if (pathname === '/api/auth/session' && request.method === 'GET') {
      const sessionCookie = parseSessionCookie(request.headers.get('cookie'));
      if (sessionCookie) {
        const resolved = await resolveWorkerDeskSession(env, sessionCookie);
        if (resolved && resolved.user) {
          return jsonRes({
            authenticated: true,
            user: {
              sub: resolved.user.sub,
              legacyAuth0Sub: resolved.user.legacyAuth0Sub,
              email: resolved.user.email || '',
              vzMail: resolved.user.vzMail || '',
              emailVerified: resolved.user.emailVerified,
              name: resolved.user.name || '',
              username: resolved.user.username || '',
              picture: resolved.user.picture || '',
            },
            accessToken: sanitizeSessionAccessToken(resolved.accessToken),
          });
        }
      }
      return jsonRes({ authenticated: false, user: null, accessToken: null });
    }

    // Logout: delete KV session and clear .vz.gay + host-only cookies
    if (pathname === '/api/auth/logout' && request.method === 'POST') {
      const oidc = resolveWorkerOidcConfig(env);
      const sessionCookie = parseSessionCookie(request.headers.get('cookie'));
      if (sessionCookie) {
        await deleteWorkerDeskSession(env, sessionCookie);
      }
      let body: { returnTo?: string } = {};
      try {
        body = (await request.json()) as { returnTo?: string };
      } catch {
        // Optional
      }
      const postLogoutRedirect = sanitizeVzDeskReturnTo(body.returnTo, effectiveOrigin);
      const logoutUrl = `${oidc.issuer}/oauth/logout?post_logout_redirect_uri=${encodeURIComponent(postLogoutRedirect)}`;

      const headers = new Headers({
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      headers.append(
        'Set-Cookie',
        buildDeskSessionCookie({ token: '', hostname, clear: true, isHttps })
      );
      headers.append(
        'Set-Cookie',
        buildDeskSessionCookie({ token: '', hostname: 'localhost', clear: true, isHttps })
      );
      return new Response(JSON.stringify({ ok: true, logoutUrl }), { status: 200, headers });
    }

    if (pathname === '/api/auth/me' && request.method === 'GET') {
      const { user } = await verifyAuth0Bearer(request, env);
      if (!user) {
        return jsonRes({ authenticated: false, isOwner: false, banned: null });
      }
      const activeBan = await getActiveBanForWorkerUser(env, user);
      return jsonRes({
        authenticated: true,
        isOwner: isWorkerUserAdmin(user, env),
        sub: user.sub,
        legacyAuth0Sub: user.legacyAuth0Sub || '',
        email: user.email || '',
        vzMail: user.vzMail || '',
        name: user.name || '',
        username: user.username || '',
        banned: activeBan
          ? {
              reason: activeBan.reason,
              createdAt: activeBan.createdAt,
            }
          : null,
      });
    }

    if (pathname === '/api/realtime/ticket' && request.method === 'POST') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth, 'Masuk dengan Akun VZ diperlukan untuk kolaborasi waktu nyata.');
      }
      if (!env.DESK_ROOMS) {
        return jsonRes({ error: 'Realtime collaboration service temporarily unavailable.' }, 503);
      }
      let body: { docId?: string; color?: string };
      try {
        body = (await request.json()) as { docId?: string; color?: string };
      } catch {
        return jsonRes({ error: 'Invalid JSON payload.' }, 400);
      }
      const docId = typeof body.docId === 'string' ? body.docId.trim() : '';
      if (!ID_PATTERN.test(docId)) {
        return jsonRes({ error: 'Invalid document ID.' }, 400);
      }
      const doc = await loadDocumentById(env, docId);
      if (!doc) {
        return jsonRes({ error: 'Document not found.' }, 404);
      }
      const [allDocs, buckets] = await Promise.all([loadAllDocuments(env), loadAllSharedBuckets(env)]);
      if (!canUserReadDoc(doc, user, allDocs, env, buckets)) {
        return jsonRes({ error: 'Forbidden — insufficient permission to access this document room.' }, 403);
      }
      const canWrite = canUserWriteDoc(doc, user, allDocs, env, buckets);
      const chatAccess =
        doc.type === 'chat' ? resolveWorkerChatAccess(doc, user, allDocs, env, buckets) : undefined;
      const ticket = randomHex(24);
      const color =
        typeof body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color)
          ? body.color
          : '#2563EB';
      const stub = env.DESK_ROOMS.get(env.DESK_ROOMS.idFromName(docId));
      const regRes = await stub.fetch('https://desk-room.internal/__room/ticket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticket,
          user: {
            sub: user.sub,
            name: user.name || user.email || 'Collaborator',
            email: user.email || '',
            color,
          },
          canWrite,
          chatAccess,
          expiresAt: Date.now() + 60_000,
          document: doc,
        }),
      });
      if (!regRes.ok) {
        return jsonRes({ error: 'Failed to issue realtime collaboration ticket.' }, 500);
      }
      return jsonRes({ ticket, canWrite, expiresInSec: 60 }, 201);
    }

    if (pathname === '/api/auth/session' && request.method === 'POST') {
      return jsonRes(
        { error: 'Sesi lokal tidak tersedia. Silakan masuk dengan Akun VZ.' },
        410
      );
    }

    // 4a. Empty Recycle Bin permanently (requires explicit typed phrase HAPUS SEMUA / DELETE ALL)
    if (pathname === '/api/trash/empty' && (request.method === 'DELETE' || request.method === 'POST')) {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) return buildWorkerUnauthorizedResponse(auth);
      let body: { confirmText?: unknown; confirmation?: unknown } = {};
      try {
        const rawText = await request.text();
        if (rawText.trim()) {
          body = JSON.parse(rawText) as { confirmText?: unknown; confirmation?: unknown };
        }
      } catch {
        // Fallback to query parameter if DELETE body is empty/non-JSON
      }
      const queryConfirm = url.searchParams.get('confirmText') || '';
      const phrase =
        (typeof body.confirmText === 'string' && body.confirmText.trim()) ||
        (typeof body.confirmation === 'string' && body.confirmation.trim()) ||
        queryConfirm.trim();
      if (!isValidEmptyTrashConfirmation(phrase)) {
        return jsonRes(
          { error: 'Ketik "HAPUS SEMUA" atau "DELETE ALL" untuk menghapus permanen seluruh berkas di Recycle Bin.' },
          400
        );
      }
      const allDocs = await loadAllDocuments(env);
      const ownedTrashed = allDocs.filter((d) => Boolean(d.deletedAt) && isDocStrictlyOwnedByUser(d, user));
      let purgedCount = 0;
      for (const doc of ownedTrashed) {
        if (await deleteDocumentById(env, doc.id)) purgedCount++;
      }
      return jsonRes({ emptied: true, purgedCount });
    }

    // 4b. Shared Buckets (Ember Bersama) CRUD
    if (pathname === '/api/buckets' && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) return buildWorkerUnauthorizedResponse(auth);
      const [buckets, allDocs] = await Promise.all([loadAllSharedBuckets(env), loadAllDocuments(env)]);
      const trustedEmail = getTrustedAuthEmail(user);
      const visible = buckets.filter((b) =>
        isUserInSharedBucket(b, { sub: user.sub, email: trustedEmail }, allDocs)
      );
      return jsonRes({ buckets: visible }, 200, {
        'Cache-Control': 'private, no-store, no-cache, must-revalidate',
        Vary: 'Authorization, Origin',
      });
    }

    if (pathname === '/api/buckets' && request.method === 'POST') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) return buildWorkerUnauthorizedResponse(auth);
      const activeBan = await getActiveBanForWorkerUser(env, user);
      if (activeBan) {
        return jsonRes({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` }, 403);
      }
      let body: Partial<SharedBucket>;
      try {
        body = (await request.json()) as Partial<SharedBucket>;
      } catch {
        return jsonRes({ error: 'Payload tidak valid.' }, 400);
      }
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
      if (!name) return jsonRes({ error: 'Nama Ember Bersama wajib diisi.' }, 400);
      const memberEmails = Array.isArray(body.memberEmails)
        ? body.memberEmails
            .filter((e): e is string => typeof e === 'string' && isValidEmailFormat(e))
            .map((e) => normalizeSsoEmail(e))
            .slice(0, 100)
        : [];
      const senderEmail = getTrustedAuthEmail(user) || user.email || '';
      const allBlocks = await loadAllUserBlocks(env);
      const blockingRecipients = findRecipientsWhoBlockedSender(memberEmails, senderEmail, allBlocks);
      if (blockingRecipients.length > 0) {
        return jsonRes(
          { error: `Tidak dapat mengundang ${blockingRecipients.join(', ')} karena akun tersebut memblokir Anda.` },
          403
        );
      }
      const now = new Date().toISOString();
      const bucket: SharedBucket = {
        id: `bkt-${randomHex(5)}`,
        name,
        description: typeof body.description === 'string' ? body.description.trim().slice(0, 240) : '',
        color:
          typeof body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color)
            ? body.color
            : '#2563eb',
        ownerSub: user.sub,
        ownerName: user.name || user.email || 'Pengguna SSO',
        ownerEmail: senderEmail,
        memberEmails,
        memberGroupIds: Array.isArray(body.memberGroupIds)
          ? body.memberGroupIds.filter((g): g is string => typeof g === 'string' && ID_PATTERN.test(g)).slice(0, 30)
          : [],
        createdAt: now,
        updatedAt: now,
      };
      await saveSharedBucket(env, bucket);
      return jsonRes({ bucket }, 201);
    }

    const bucketItemMatch = pathname.match(/^\/api\/buckets\/([a-zA-Z0-9_-]{4,64})$/);
    if (bucketItemMatch) {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) return buildWorkerUnauthorizedResponse(auth);
      const bucketId = bucketItemMatch[1];
      const buckets = await loadAllSharedBuckets(env);
      const existing = buckets.find((b) => b.id === bucketId);
      if (!existing) return jsonRes({ error: 'Ember Bersama tidak ditemukan.' }, 404);
      const trustedEmail = getTrustedAuthEmail(user);
      const isBucketOwner =
        isOwnerSsoEmail(trustedEmail, env.ADMIN_OWNER_EMAIL) ||
        (existing.ownerSub && existing.ownerSub === user.sub) ||
        (trustedEmail && existing.ownerEmail.toLowerCase() === trustedEmail.toLowerCase());
      if (!isBucketOwner) {
        return jsonRes({ error: 'Hanya pemilik Ember Bersama yang dapat mengubah atau menghapusnya.' }, 403);
      }
      if (request.method === 'PUT') {
        const activeBan = await getActiveBanForWorkerUser(env, user);
        if (activeBan) {
          return jsonRes({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` }, 403);
        }
        let body: Partial<SharedBucket>;
        try {
          body = (await request.json()) as Partial<SharedBucket>;
        } catch {
          return jsonRes({ error: 'Payload tidak valid.' }, 400);
        }
        const nextMemberEmails = Array.isArray(body.memberEmails)
          ? body.memberEmails
              .filter((e): e is string => typeof e === 'string' && isValidEmailFormat(e))
              .map((e) => normalizeSsoEmail(e))
              .slice(0, 100)
          : existing.memberEmails;
        const prevSet = new Set(existing.memberEmails.map((e) => normalizeSafetyEmail(e)));
        const newlyAdded = nextMemberEmails.filter((e) => !prevSet.has(normalizeSafetyEmail(e)));
        if (newlyAdded.length > 0) {
          const allBlocks = await loadAllUserBlocks(env);
          const blockingRecipients = findRecipientsWhoBlockedSender(
            newlyAdded,
            trustedEmail || user.email,
            allBlocks
          );
          if (blockingRecipients.length > 0) {
            return jsonRes(
              {
                error: `Tidak dapat mengundang ${blockingRecipients.join(', ')} karena akun tersebut memblokir Anda.`,
              },
              403
            );
          }
        }
        const updated: SharedBucket = {
          ...existing,
          name: typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 80) : existing.name,
          description:
            typeof body.description === 'string' ? body.description.trim().slice(0, 240) : existing.description,
          color:
            typeof body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color) ? body.color : existing.color,
          memberEmails: nextMemberEmails,
          memberGroupIds: Array.isArray(body.memberGroupIds)
            ? body.memberGroupIds.filter((g): g is string => typeof g === 'string' && ID_PATTERN.test(g)).slice(0, 30)
            : existing.memberGroupIds,
          updatedAt: new Date().toISOString(),
        };
        await saveSharedBucket(env, updated);
        return jsonRes({ bucket: updated });
      }
      if (request.method === 'DELETE') {
        await deleteSharedBucketById(env, bucketId);
        return jsonRes({ deleted: true, id: bucketId });
      }
    }

    // 3b. VZ Convert Online Proxy (https://convert.vz.gay or optional VZ_CONVERT_SERVICE binding)
    if (pathname.startsWith('/api/convert/vz-online/')) {
      const auth = await verifyAuth0Bearer(request, env);
      if (!auth.authenticated || !auth.user) {
        return buildWorkerUnauthorizedResponse(auth);
      }

      const VZ_CONVERT_JOB_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
      const VZ_CONVERT_GUEST_COOKIE_RE = /^[a-zA-Z0-9._=%-]{4,256}$/;

      const resolveAllowedConvertOrigin = (): string => {
        const raw = (env.VZ_CONVERT_ORIGIN || 'https://convert.vz.gay').trim();
        try {
          const parsed = new URL(raw);
          if (parsed.protocol === 'https:' && parsed.hostname === 'convert.vz.gay') {
            return parsed.origin;
          }
        } catch {
          // ignore
        }
        return 'https://convert.vz.gay';
      };

      const fetchVzConvert = (pathAndQuery: string, init: RequestInit): Promise<Response> => {
        const origin = resolveAllowedConvertOrigin();
        const targetUrl = `${origin}${pathAndQuery}`;
        if (env.VZ_CONVERT_SERVICE) {
          return env.VZ_CONVERT_SERVICE.fetch(new Request(targetUrl, init));
        }
        return fetch(targetUrl, init);
      };

      const upstreamHeaders = new Headers();
      upstreamHeaders.set('X-VZ-Source-App', 'vz-desk');
      const authHeader = request.headers.get('Authorization');
      if (authHeader && authHeader.startsWith('Bearer ')) {
        upstreamHeaders.set('Authorization', authHeader);
      }
      const guestToken = (request.headers.get('X-VZ-Convert-Guest') || '').trim();
      if (guestToken && VZ_CONVERT_GUEST_COOKIE_RE.test(guestToken)) {
        upstreamHeaders.set('Cookie', guestToken);
      }

      if (pathname === '/api/convert/vz-online/jobs' && request.method === 'POST') {
        const contentType = request.headers.get('Content-Type') || '';
        if (!contentType.toLowerCase().includes('multipart/form-data')) {
          return jsonRes({ error: 'Unggahan harus menggunakan multipart/form-data.' }, 400);
        }
        const contentLen = Number(request.headers.get('Content-Length') || 0);
        if (contentLen > 26 * 1024 * 1024) {
          return jsonRes({ error: 'Ukuran berkas melebihi batas 25 MB untuk Mode Online.' }, 413);
        }
        upstreamHeaders.set('Content-Type', contentType);
        try {
          const bodyBuf = await request.arrayBuffer();
          if (bodyBuf.byteLength === 0) {
            return jsonRes({ error: 'Berkas unggahan kosong.' }, 400);
          }
          if (bodyBuf.byteLength > 26 * 1024 * 1024) {
            return jsonRes({ error: 'Ukuran berkas melebihi batas 25 MB untuk Mode Online.' }, 413);
          }
          const upstream = await fetchVzConvert('/api/v1/convert/jobs', {
            method: 'POST',
            headers: upstreamHeaders,
            body: bodyBuf,
          });
          const resHeaders = new Headers({
            'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
            'X-Content-Type-Options': 'nosniff',
            'X-Robots-Tag': 'noindex, nofollow, noarchive',
          });
          const setCookie = upstream.headers.get('Set-Cookie') || '';
          const firstPair = setCookie.split(';')[0]?.trim() || '';
          if (/^[a-zA-Z0-9_-]+=/.test(firstPair) && VZ_CONVERT_GUEST_COOKIE_RE.test(firstPair)) {
            resHeaders.set('X-VZ-Convert-Guest', firstPair);
          }
          return new Response(await upstream.text(), {
            status: upstream.status,
            headers: resHeaders,
          });
        } catch (err) {
          return jsonRes(
            {
              error: `Gagal menghubungi layanan VZ Convert: ${
                err instanceof Error ? err.message : 'network error'
              }`,
            },
            502
          );
        }
      }

      const jobDownloadMatch = /^\/api\/convert\/vz-online\/jobs\/([^/]+)\/download$/.exec(pathname);
      if (jobDownloadMatch && request.method === 'GET') {
        const jobId = decodeURIComponent(jobDownloadMatch[1] || '');
        if (!VZ_CONVERT_JOB_ID_RE.test(jobId)) {
          return jsonRes({ error: 'ID antrean konversi tidak valid.' }, 400);
        }
        try {
          const upstream = await fetchVzConvert(
            `/api/v1/convert/jobs/${encodeURIComponent(jobId)}/download`,
            {
              method: 'GET',
              headers: upstreamHeaders,
            }
          );
          if (!upstream.ok) {
            return new Response(await upstream.text(), {
              status: upstream.status,
              headers: {
                'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
                'X-Content-Type-Options': 'nosniff',
              },
            });
          }
          return new Response(upstream.body, {
            status: 200,
            headers: {
              'Content-Type': upstream.headers.get('Content-Type') || 'application/octet-stream',
              'X-Content-Type-Options': 'nosniff',
              'X-Robots-Tag': 'noindex, nofollow, noarchive',
            },
          });
        } catch (err) {
          return jsonRes(
            {
              error: `Gagal mengunduh hasil VZ Convert: ${
                err instanceof Error ? err.message : 'network error'
              }`,
            },
            502
          );
        }
      }

      const jobStatusMatch = /^\/api\/convert\/vz-online\/jobs\/([^/]+)$/.exec(pathname);
      if (jobStatusMatch && request.method === 'GET') {
        const jobId = decodeURIComponent(jobStatusMatch[1] || '');
        if (!VZ_CONVERT_JOB_ID_RE.test(jobId)) {
          return jsonRes({ error: 'ID antrean konversi tidak valid.' }, 400);
        }
        try {
          const upstream = await fetchVzConvert(`/api/v1/convert/jobs/${encodeURIComponent(jobId)}`, {
            method: 'GET',
            headers: upstreamHeaders,
          });
          return new Response(await upstream.text(), {
            status: upstream.status,
            headers: {
              'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
              'X-Content-Type-Options': 'nosniff',
              'X-Robots-Tag': 'noindex, nofollow, noarchive',
            },
          });
        } catch (err) {
          return jsonRes(
            {
              error: `Gagal memeriksa status VZ Convert: ${
                err instanceof Error ? err.message : 'network error'
              }`,
            },
            502
          );
        }
      }

      return jsonRes({ error: 'Endpoint konversi tidak ditemukan.' }, 404);
    }

    // 4. Core 17-App Document CRUD, Snapshots, Sharing, Copy/Shortcut, Recycle Bin & Forms
    if (pathname === '/api/documents' && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth);
      }

      const typeFilter = url.searchParams.get('type') || '';
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      const starredOnly = url.searchParams.get('starred') === 'true';
      const includeTrash = url.searchParams.get('includeTrash') === 'true';
      const summaryOnly = url.searchParams.get('summary') !== '0';

      const allowPartial = url.searchParams.get('allowPartial') === '1';
      const diagnostics = { failedBindings: [] as string[] };
      // Run document shard fanout first, then shared buckets sequentially so we never stack
      // simultaneous D1 connections past Cloudflare Workers' 6-connection ceiling on cold starts.
      const allDocs = await loadAllDocuments(env, {
        summaryOnly,
        filterDocType: isValidDocType(typeFilter) ? typeFilter : undefined,
        diagnostics,
      });
      const masterFailed = Boolean(env.DESK_DB) && diagnostics.failedBindings.includes('DESK_DB');
      const anyShardFailed = diagnostics.failedBindings.length > 0;
      if (masterFailed || (anyShardFailed && !allowPartial)) {
        return jsonRes(
          {
            error: 'Sinkronisasi basis data sedang sibuk. Memuat ulang otomatis...',
            retryable: true,
            degradedShards: diagnostics.failedBindings,
          },
          503
        );
      }
      const buckets = await loadAllSharedBuckets(env);
      const trustedEmail = getTrustedAuthEmail(user);
      const normalizedCallerEmail = normalizeSsoEmail(trustedEmail || '');
      let list = allDocs.filter((d) => {
        if (d.deletedAt && !includeTrash) return false;
        // Recycle Bin items are strictly scoped to the account that owns them (never leak across multi-account logins)
        if (d.deletedAt) return isDocStrictlyOwnedByUser(d, user);
        if (isStarterSeedDocument(d)) return true;
        if (isDocStrictlyOwnedByUser(d, user)) return true;

        // Otherwise only show in workspace if explicitly shared with this user via email, VZ Groups, or Shared Bucket
        const inAllowedEmails =
          Boolean(normalizedCallerEmail) &&
          d.sharing.allowedEmails.some(
            (g) => normalizeSsoEmail(g.email) === normalizedCallerEmail
          );
        if (inAllowedEmails) return true;

        if (d.sharedBucketId) {
          const bucket = buckets.find((b) => b.id === d.sharedBucketId);
          if (isUserInSharedBucket(bucket, { sub: user.sub, email: trustedEmail }, allDocs)) {
            return true;
          }
        }

        if (d.sharing.allowedGroupIds.length > 0 && normalizedCallerEmail) {
          const groupEmails = collectOwnerScopedGroupMemberEmails(d, allDocs);
          if (
            d.sharing.allowedGroupIds.some((gid) =>
              (groupEmails[gid] || []).some(
                (m) => normalizeSsoEmail(m) === normalizedCallerEmail
              )
            )
          ) {
            return true;
          }
        }

        if (d.type === 'chat' && resolveWorkerChatAccess(d, user, allDocs, env, buckets).hasRoomAccess) {
          return true;
        }

        return false;
      });
      const callerBlocks = await loadUserBlocksForCaller(env, user);
      list = filterDocumentsForBlocker(
        list,
        { sub: user.sub, email: trustedEmail },
        buildBlockedEmailSet(callerBlocks)
      );
      if (typeFilter && isValidDocType(typeFilter)) {
        list = list.filter((d) => d.type === typeFilter);
      }
      if (starredOnly) {
        list = list.filter((d) => d.starred);
      }
      if (q) {
        list = list.filter(
          (d) =>
            d.title.toLowerCase().includes(q) ||
            d.folder.toLowerCase().includes(q) ||
            d.type.toLowerCase().includes(q) ||
            (d.sharing.publish?.slug || '').toLowerCase().includes(q)
        );
      }

      list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return jsonRes({
        documents: list.map((d) => sanitizeDocumentForCaller(d, user, allDocs, env, buckets)),
        activeCollaborators: {},
      });
    }

    if (pathname === '/api/documents' && request.method === 'POST') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth);
      }
      const activeBan = await getActiveBanForWorkerUser(env, user);
      if (activeBan) {
        return jsonRes({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` }, 403);
      }

      const parsedBody = await readBoundedJson<Record<string, unknown>>(request, 3_000_000);
      if (!parsedBody.ok) {
        return jsonRes({ error: parsedBody.error }, parsedBody.status);
      }
      const body = parsedBody.data;

      const type = body.type;
      if (!isValidDocType(type)) {
        return jsonRes({ error: 'Invalid document type.' }, 400);
      }

      const title =
        typeof body.title === 'string' && body.title.trim().length > 0
          ? body.title.trim().slice(0, 140)
          : `Untitled ${type}`;
      const folder =
        typeof body.folder === 'string' && body.folder.trim().length > 0
          ? body.folder.trim().slice(0, 80)
          : 'Workspace';
      const rawBucketId =
        typeof body.sharedBucketId === 'string' && ID_PATTERN.test(body.sharedBucketId)
          ? body.sharedBucketId
          : undefined;
      let sharedBucketId: string | undefined;
      if (rawBucketId) {
        const [allDocs, buckets] = await Promise.all([loadAllDocuments(env), loadAllSharedBuckets(env)]);
        const targetBucket = buckets.find((b) => b.id === rawBucketId);
        const trustedEmail = getTrustedAuthEmail(user);
        if (
          targetBucket &&
          (isOwnerSsoEmail(trustedEmail, env.ADMIN_OWNER_EMAIL) ||
            isUserInSharedBucket(targetBucket, { sub: user.sub, email: trustedEmail }, allDocs))
        ) {
          sharedBucketId = rawBucketId;
        }
      }

      const now = new Date().toISOString();
      const id = `${type.slice(0, 4)}-${randomHex(4)}`;
      const defaults = createDefaultPayloadForType(type, title);

      // For brand-new VZ Forms documents (not duplicating/importing an existing form payload),
      // automatically apply the user's DB-synced future-form default preferences.
      if (type === 'forms' && defaults.formData && !body.formData) {
        const savedPrefs = await loadUserFormPreferencesD1(env, user);
        if (savedPrefs) {
          defaults.formData = applyUserFormPreferencesToNewForm(defaults.formData, savedPrefs);
        }
      }

      const baseDoc: DeskDocument = {
        id,
        type,
        title,
        folder,
        starred: Boolean(body.starred),
        version: 1,
        ownerSub: user.sub,
        ownerName: user.name || user.email || 'Pengguna SSO',
        ownerEmail: user.email || '',
        createdAt: now,
        updatedAt: now,
        sharedBucketId,
        sharing: {
          ...createDefaultSharePolicy(`tok_${randomHex(10)}`),
          permissions: normalizeSharePermissions(null),
        },
        ...defaults,
      };

      const merged = applyDocumentPayloadPatch(baseDoc, body as Partial<DeskDocument>);
      merged.version = 1;
      merged.createdAt = now;
      merged.updatedAt = now;
      merged.activityLog = [
        {
          id: createActivityId(),
          action: 'created',
          summary: `Created "${merged.title}"`,
          detail: `Folder: ${merged.folder}`,
          actorName: merged.ownerName,
          actorEmail: merged.ownerEmail,
          actorColor:
            typeof body.ownerColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.ownerColor)
              ? body.ownerColor
              : '#2563EB',
          version: 1,
          timestamp: now,
        },
      ];

      const saved = await saveDocument(env, merged);
      return jsonRes({ document: saved }, 201);
    }

    if (pathname === '/api/forms/user-preferences' && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth);
      }
      const saved = await loadUserFormPreferencesD1(env, user);
      return jsonRes({ preferences: normalizeFormPreferences(saved) });
    }

    if (pathname === '/api/forms/user-preferences' && request.method === 'PUT') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth);
      }
      const activeBan = await getActiveBanForWorkerUser(env, user);
      if (activeBan) {
        return jsonRes({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` }, 403);
      }
      const parsedBody = await readBoundedJson<Record<string, unknown>>(request, 64_000);
      if (!parsedBody.ok) {
        return jsonRes({ error: parsedBody.error }, parsedBody.status);
      }
      const existing = normalizeFormPreferences(await loadUserFormPreferencesD1(env, user));
      const bodyObj = parsedBody.data as Partial<FormPreferencesConfig> & {
        preferences?: Partial<FormPreferencesConfig>;
      };
      const patch =
        bodyObj.preferences && typeof bodyObj.preferences === 'object' ? bodyObj.preferences : bodyObj;
      const nextPrefs = normalizeFormPreferences({ ...existing, ...patch });
      await saveUserFormPreferencesD1(env, user, nextPrefs);
      return jsonRes({ preferences: nextPrefs, savedAt: new Date().toISOString() });
    }

    // Cloud-synced respondent auto-save drafts for logged-in users (per-user Durable Object SQLite)
    const formDraftMatch = pathname.match(/^\/api\/forms\/([a-zA-Z0-9_-]{1,64})\/draft$/);
    if (
      formDraftMatch &&
      (request.method === 'GET' || request.method === 'PUT' || request.method === 'DELETE')
    ) {
      const docId = formDraftMatch[1];
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth);
      }
      if (!env.DESK_ROOMS) {
        return jsonRes({ draft: null, ok: true });
      }
      const userIdentity = (getTrustedAuthEmail(user) || user.sub || '').trim().toLowerCase();
      const userHash = (await sha256Hex(`formdraft:${userIdentity}`)).slice(0, 32);
      const draftStub = env.DESK_ROOMS.get(env.DESK_ROOMS.idFromName(`formdraft_user_${userHash}`));

      if (request.method === 'GET') {
        const targetDoc = await loadDocumentById(env, docId);
        if (targetDoc?.type === 'forms' && targetDoc.formData) {
          const fSettings = normalizeFormSettings(targetDoc.formData);
          if (!fSettings.allowSaveDraft) {
            return jsonRes({ draft: null });
          }
        }
        const doRes = await draftStub.fetch(
          new Request(`https://do.internal/__formdraft/${encodeURIComponent(docId)}`, {
            method: 'GET',
          })
        );
        const data = (await doRes.json()) as { draft?: unknown };
        return jsonRes({ draft: data.draft ?? null });
      }

      if (request.method === 'DELETE') {
        await draftStub.fetch(
          new Request(`https://do.internal/__formdraft/${encodeURIComponent(docId)}`, {
            method: 'DELETE',
          })
        );
        return jsonRes({ ok: true });
      }

      // PUT
      const activeBan = await getActiveBanForWorkerUser(env, user);
      if (activeBan) {
        return jsonRes(
          { error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` },
          403
        );
      }
      const parsedBody = await readBoundedJson<{ draft?: Record<string, unknown> }>(
        request,
        131_072
      );
      if (!parsedBody.ok) {
        return jsonRes({ error: parsedBody.error }, parsedBody.status);
      }
      const rawDraft = parsedBody.data.draft;
      if (!rawDraft || typeof rawDraft !== 'object' || Array.isArray(rawDraft)) {
        return jsonRes({ error: 'Invalid draft payload.' }, 400);
      }

      const targetDoc = await loadDocumentById(env, docId);
      const disallowedFieldIds = new Set<string>();
      if (targetDoc?.type === 'forms' && targetDoc.formData) {
        const fSettings = normalizeFormSettings(targetDoc.formData);
        if (!fSettings.allowSaveDraft) {
          return jsonRes({ error: 'Auto-save draft is disabled by the form creator.' }, 403);
        }
        for (const f of targetDoc.formData.fields || []) {
          if (f.allowAutoSave === false) disallowedFieldIds.add(f.id);
        }
      }

      const cleanRec = (src: unknown, maxLen: number): Record<string, string> => {
        const out: Record<string, string> = {};
        if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
        let count = 0;
        for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
          if (count >= 250) break;
          if (typeof k !== 'string' || k.length === 0 || k.length > 80) continue;
          if (disallowedFieldIds.has(k)) continue;
          if (typeof v === 'string' && v.length > 0) {
            out[k] = v.slice(0, maxLen);
            count += 1;
          }
        }
        return out;
      };

      const sanitizedDraft = {
        values: cleanRec(rawDraft.values, 20_000),
        otherInputs: cleanRec(rawDraft.otherInputs, 1_000),
        respondentEmail:
          typeof rawDraft.respondentEmail === 'string'
            ? rawDraft.respondentEmail.slice(0, 254)
            : '',
        pageIdx:
          typeof rawDraft.pageIdx === 'number' && Number.isFinite(rawDraft.pageIdx)
            ? Math.max(0, Math.min(500, Math.floor(rawDraft.pageIdx)))
            : 0,
        chatDraftText:
          typeof rawDraft.chatDraftText === 'string' ? rawDraft.chatDraftText.slice(0, 4_000) : '',
        updatedAt:
          typeof rawDraft.updatedAt === 'number' && Number.isFinite(rawDraft.updatedAt)
            ? rawDraft.updatedAt
            : Date.now(),
      };

      await draftStub.fetch(
        new Request(`https://do.internal/__formdraft/${encodeURIComponent(docId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ draft: sanitizedDraft }),
        })
      );
      return jsonRes({ ok: true, draft: sanitizedDraft });
    }

    // PUT /api/documents/:id/responses/:responseId (respondent edit-after-submit)
    const editRespMatch = pathname.match(
      /^\/api\/documents\/([a-zA-Z0-9_-]{1,64})\/responses\/([a-zA-Z0-9_-]{1,64})$/
    );
    if (editRespMatch && request.method === 'PUT') {
      const docId = editRespMatch[1];
      const responseId = editRespMatch[2];
      const existing = await loadDocumentById(env, docId);
      if (!existing || existing.deletedAt || existing.type !== 'forms' || !existing.formData) {
        return jsonRes({ error: 'Form document not found.' }, 404);
      }
      const fSettings = normalizeFormSettings(existing.formData);
      if (!fSettings.allowEditAfterSubmit) {
        return jsonRes({ error: 'Pengeditan respons tidak diaktifkan pada formulir ini.' }, 403);
      }
      let body: {
        editToken?: string;
        respondentEmail?: string;
        values?: Record<string, string>;
        attachments?: Record<string, { fileName: string; mimeType: string; sizeBytes: number; dataUrl: string }>;
      };
      try {
        const rawText = await request.text();
        if (rawText.length > 8_000_000) {
          return jsonRes({ error: 'Payload respons terlalu besar (maks 8 MB).' }, 413);
        }
        body = JSON.parse(rawText);
      } catch {
        return jsonRes({ error: 'Invalid JSON payload.' }, 400);
      }
      const idx = existing.formData.responses.findIndex((r) => r.id === responseId);
      if (idx < 0) return jsonRes({ error: 'Respons tidak ditemukan.' }, 404);
      const prevRecord = existing.formData.responses[idx];
      if (!prevRecord.editToken || !body.editToken || prevRecord.editToken !== body.editToken) {
        return jsonRes({ error: 'Token pengeditan respons tidak valid.' }, 403);
      }
      const values = body.values && typeof body.values === 'object' ? body.values : {};
      const attCheck = sanitizeEmbeddedFormAttachments(body.attachments, existing.formData.fields);
      if (!attCheck.ok) return jsonRes({ error: attCheck.error }, 400);
      const formCheck = validateFormResponseFields(
        existing.formData.fields,
        values,
        attCheck.attachments ?? prevRecord.attachments
      );
      if (!formCheck.ok) return jsonRes({ error: formCheck.error }, 400);

      const sanitizedValues: Record<string, string> = {};
      for (const field of existing.formData.fields) {
        const val = values[field.id];
        sanitizedValues[field.id] = typeof val === 'string' ? val.trim().slice(0, 2500) : '';
      }
      const quizSummary = gradeFormSubmission(existing.formData.fields, sanitizedValues, fSettings);
      const nowIso = new Date().toISOString();
      const updatedRecord: FormResponseRecord = {
        ...prevRecord,
        updatedAt: nowIso,
        respondentEmail:
          typeof body.respondentEmail === 'string' && body.respondentEmail.trim()
            ? body.respondentEmail.trim().slice(0, 160)
            : prevRecord.respondentEmail,
        values: sanitizedValues,
        attachments: attCheck.attachments ?? prevRecord.attachments,
        quizScore: fSettings.quizMode ? quizSummary.score : undefined,
        quizMaxScore: fSettings.quizMode ? quizSummary.maxScore : undefined,
        resultSegmentName: fSettings.quizMode ? quizSummary.segment?.name : undefined,
        resultSegmentDescription: fSettings.quizMode ? quizSummary.segment?.description : undefined,
      };
      const nextResponses = [...existing.formData.responses];
      nextResponses[idx] = updatedRecord;
      const updated: DeskDocument = {
        ...existing,
        version: existing.version + 1,
        updatedAt: nowIso,
        formData: { ...existing.formData, responses: nextResponses },
      };
      const saved = await saveDocument(env, updated);
      await syncDocumentToRoom(env, saved);
      const formsTarget = await getReadyAppWriteDb(env, 'forms');
      if (formsTarget) {
        try {
          await formsTarget.db
            .prepare(
              `INSERT INTO form_responses (id, document_id, respondent, values_json, submitted_at)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET
                 respondent = excluded.respondent,
                 values_json = excluded.values_json`
            )
            .bind(
              updatedRecord.id,
              docId,
              updatedRecord.respondentEmail || updatedRecord.respondent,
              JSON.stringify(updatedRecord.values),
              updatedRecord.submittedAt
            )
            .run();
          await cleanupLegacyMasterRows(env, formsTarget, [
            {
              sql: `DELETE FROM form_responses WHERE document_id = ? AND id = ?`,
              bindings: [docId, updatedRecord.id],
            },
          ]);
        } catch {
          // Optional secondary table
        }
      }
      return jsonRes({
        response: updatedRecord,
        editToken: updatedRecord.editToken,
        quizSummary: fSettings.quizMode && fSettings.showQuizScoreImmediately ? quizSummary : undefined,
      });
    }

    // DELETE /api/documents/:id/responses/:responseId (owner/editor permanent single-response delete)
    if (editRespMatch && request.method === 'DELETE') {
      const docId = editRespMatch[1];
      const responseId = editRespMatch[2];
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth);
      }
      const activeBan = await getActiveBanForWorkerUser(env, user);
      if (activeBan) {
        return jsonRes(
          { error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` },
          403
        );
      }

      // Remove from D1 `form_responses` across BOTH DB_FORMS and legacy DESK_DB so deleted responses never resurrect
      const formDeleteTargets = await getReadyReadTargets(resolveAppReadDbs(env, 'forms'));
      await Promise.all(
        formDeleteTargets.map((t) =>
          t.db
            .prepare(`DELETE FROM form_responses WHERE document_id = ? AND id = ?`)
            .bind(docId, responseId)
            .run()
            .catch(() => {})
        )
      );

      const existing = await loadDocumentById(env, docId);
      if (!existing || existing.deletedAt || existing.type !== 'forms' || !existing.formData) {
        return jsonRes({ error: 'Form document not found.' }, 404);
      }
      const [allDocs, buckets] = await Promise.all([
        loadAllDocuments(env, { summaryOnly: true }),
        loadAllSharedBuckets(env),
      ]);
      if (!canUserWriteDoc(existing, user, allDocs, env, buckets)) {
        return jsonRes(
          { error: 'Forbidden — insufficient permission to delete responses.' },
          403
        );
      }

      const target = existing.formData.responses.find((r) => r.id === responseId);
      const nextResponses = existing.formData.responses.filter((r) => r.id !== responseId);
      const nowIso = new Date().toISOString();
      const nextVersion = existing.version + 1;
      const actorName = user.name || getTrustedAuthEmail(user) || existing.ownerName;
      const nextLog = appendActivityEntry(
        ensureInitialActivityLog(existing),
        {
          id: createActivityId(),
          action: 'edited',
          summary: `Deleted form response from ${target?.respondentEmail || target?.respondent || responseId}`,
          detail: `${nextResponses.length} total responses remaining`,
          actorName,
          actorEmail: getTrustedAuthEmail(user) || existing.ownerEmail,
          actorColor: '#DC2626',
          version: nextVersion,
          timestamp: nowIso,
        },
        { coalesceEdits: false }
      );

      if (env.DESK_R2) {
        const archiveKey = buildFormResponsesArchiveR2Key(docId);
        if (nextResponses.length > FORM_RESPONSES_R2_ARCHIVE_THRESHOLD) {
          const archiveBytes = await gzipCompressUtf8(JSON.stringify(nextResponses));
          await env.DESK_R2.put(archiveKey, archiveBytes, {
            httpMetadata: { contentType: 'application/gzip' },
            customMetadata: { documentId: docId, count: String(nextResponses.length) },
          }).catch(() => {});
        } else {
          await env.DESK_R2.delete(archiveKey).catch(() => {});
        }
      }

      const updated: DeskDocument = {
        ...existing,
        version: nextVersion,
        updatedAt: nowIso,
        activityLog: nextLog,
        formData: {
          ...existing.formData,
          responses: nextResponses,
        },
        storageMeta: existing.storageMeta
          ? {
              ...existing.storageMeta,
              totalFormResponses: nextResponses.length,
            }
          : undefined,
      };

      const saved = await saveDocument(env, updated);
      await syncDocumentToRoom(env, saved);

      return jsonRes({
        deleted: true,
        responseId,
        totalResponses: nextResponses.length,
        document: sanitizeDocumentForCaller(saved, user, allDocs, env, buckets),
      });
    }

    // Sub-routes under /api/documents/:id...
    const docMatch = pathname.match(
      /^\/api\/documents\/([a-zA-Z0-9_-]{1,64})(?:\/(snapshot|sharing|responses|restore|copy|shortcut|transfer-ownership))?$/
    );
    if (docMatch) {
      const docId = docMatch[1];
      const subAction = docMatch[2] || '';

      if (!ID_PATTERN.test(docId)) {
        return jsonRes({ error: 'Invalid document ID.' }, 400);
      }

      // POST /api/documents/:id/responses (public for unlisted/published forms or valid personal key; owner/editor for private preview)
      if (subAction === 'responses' && request.method === 'POST') {
        const clientIp =
          request.headers.get('cf-connecting-ip') ||
          request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
          'unknown';
        const allowedRate = await checkEdgeRateLimit(env, `form:${docId}`, clientIp, 20, 15 * 60);
        if (!allowedRate) {
          return jsonRes(
            { error: 'Terlalu banyak kiriman formulir dari alamat ini. Coba lagi dalam beberapa menit.' },
            429
          );
        }

        const existing = await loadDocumentById(env, docId);
        if (!existing || existing.deletedAt || existing.type !== 'forms' || !existing.formData) {
          return jsonRes({ error: 'Form document not found.' }, 404);
        }

        let body: {
          respondent?: string;
          respondentEmail?: string;
          values?: Record<string, string>;
          attachments?: Record<string, { fileName: string; mimeType: string; sizeBytes: number; dataUrl: string }>;
          personalKey?: string;
        };
        try {
          const rawText = await request.text();
          if (rawText.length > 8_000_000) {
            return jsonRes({ error: 'Payload respons terlalu besar (maks 8 MB).' }, 413);
          }
          body = JSON.parse(rawText);
        } catch {
          return jsonRes({ error: 'Invalid JSON payload.' }, 400);
        }

        const personalKey = typeof body.personalKey === 'string' ? body.personalKey.trim() : '';
        const fSettings = normalizeFormSettings(existing.formData);
        const hasPersonalKeyAccess = Boolean(
          personalKey &&
            fSettings.personalKeysEnabled &&
            fSettings.personalKeys.some((k) => k.key === personalKey && !k.usedAt)
        );

        const isPubliclyAccepting =
          existing.sharing.visibility === 'unlisted' || existing.sharing.visibility === 'published';
        const { user } = await verifyAuth0Bearer(request, env);
        const allDocs = user ? await loadAllDocuments(env) : [];
        const isAuthenticatedReader = Boolean(user && canUserReadDoc(existing, user, allDocs, env));

        if (!isPubliclyAccepting && !hasPersonalKeyAccess && !isAuthenticatedReader) {
          return jsonRes(
            { error: 'Formulir ini bersifat privat dan belum menerima respons publik.' },
            403
          );
        }

        if (!isAuthenticatedReader || personalKey) {
          const gate = evaluateFormAcceptanceGate(existing.formData, {
            personalKey: personalKey || undefined,
            isAuthenticated: Boolean(user),
            isPubliclyPublished: isPubliclyAccepting,
          });
          if (!gate.allowed) {
            return jsonRes({ error: gate.messageId }, 403);
          }
        }

        if (existing.formData.responses.length >= 500) {
          return jsonRes({ error: 'Batas maksimum penyimpanan respons formulir (500) telah tercapai.' }, 429);
        }

        const values = body.values && typeof body.values === 'object' ? body.values : {};
        const attCheck = sanitizeEmbeddedFormAttachments(body.attachments, existing.formData.fields);
        if (!attCheck.ok) {
          return jsonRes({ error: attCheck.error }, 400);
        }

        const formCheck = validateFormResponseFields(
          existing.formData.fields,
          values,
          attCheck.attachments
        );
        if (!formCheck.ok) {
          return jsonRes({ error: formCheck.error }, 400);
        }

        const sanitizedValues: Record<string, string> = {};
        for (const field of existing.formData.fields) {
          const val = values[field.id];
          sanitizedValues[field.id] = typeof val === 'string' ? val.trim().slice(0, 2500) : '';
        }

        const quizSummary = gradeFormSubmission(existing.formData.fields, sanitizedValues, fSettings);
        const nowIso = new Date().toISOString();
        const editToken = fSettings.allowEditAfterSubmit ? `edt_${randomHex(8)}` : undefined;
        const cleanEmail =
          typeof body.respondentEmail === 'string' && body.respondentEmail.trim()
            ? body.respondentEmail.trim().slice(0, 160)
            : undefined;

        const record: FormResponseRecord = {
          id: `resp-${randomHex(4)}`,
          submittedAt: nowIso,
          respondent:
            cleanEmail ||
            (typeof body.respondent === 'string' && body.respondent.trim()
              ? body.respondent.trim().slice(0, 120)
              : 'Anonim'),
          respondentEmail: cleanEmail,
          values: sanitizedValues,
          attachments: attCheck.attachments,
          quizScore: fSettings.quizMode ? quizSummary.score : undefined,
          quizMaxScore: fSettings.quizMode ? quizSummary.maxScore : undefined,
          resultSegmentName: fSettings.quizMode ? quizSummary.segment?.name : undefined,
          resultSegmentDescription: fSettings.quizMode ? quizSummary.segment?.description : undefined,
          personalKeyUsed: personalKey || undefined,
          editToken,
        };

        const nextPersonalKeys = personalKey
          ? fSettings.personalKeys.map((k) =>
              k.key === personalKey ? { ...k, usedAt: nowIso, usedByResponseId: record.id } : k
            )
          : existing.formData.settings?.personalKeys;

        const nextVersion = existing.version + 1;
        const nextLog = appendActivityEntry(
          ensureInitialActivityLog(existing),
          {
            id: createActivityId(),
            action: 'edited',
            summary: `Received form response from ${record.respondent}`,
            detail: `${existing.formData.responses.length + 1} total responses`,
            actorName: record.respondent,
            actorColor: '#16A34A',
            version: nextVersion,
            timestamp: nowIso,
          },
          { coalesceEdits: false }
        );

        const updated: DeskDocument = {
          ...existing,
          version: nextVersion,
          updatedAt: nowIso,
          activityLog: nextLog,
          formData: {
            ...existing.formData,
            settings: personalKey
              ? { ...existing.formData.settings, personalKeys: nextPersonalKeys }
              : existing.formData.settings,
            responses: [record, ...existing.formData.responses],
          },
        };

        const saved = await saveDocument(env, updated);
        await syncDocumentToRoom(env, saved);
        const formsTarget = await getReadyAppWriteDb(env, 'forms');
        if (formsTarget) {
          try {
            await formsTarget.db
              .prepare(
                `INSERT OR REPLACE INTO form_responses (id, document_id, respondent, values_json, submitted_at)
                 VALUES (?, ?, ?, ?, ?)`
              )
              .bind(record.id, docId, record.respondent, JSON.stringify(record.values), record.submittedAt)
              .run();
            await cleanupLegacyMasterRows(env, formsTarget, [
              {
                sql: `DELETE FROM form_responses WHERE document_id = ? AND id = ?`,
                bindings: [docId, record.id],
              },
            ]);
          } catch {
            // Optional secondary table
          }
        }
        return jsonRes(
          {
            response: record,
            editToken,
            quizSummary: fSettings.quizMode && fSettings.showQuizScoreImmediately ? quizSummary : undefined,
            document: isAuthenticatedReader ? saved : sanitizeDocumentForPublic(saved),
          },
          201
        );
      }

      // Authenticated document routes below
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth);
      }

      // GET /api/documents/:id
      if (!subAction && request.method === 'GET') {
        const doc = await loadDocumentById(env, docId);
        if (!doc) return jsonRes({ error: 'Document not found.' }, 404);
        const [allDocs, buckets] = await Promise.all([
          loadAllDocuments(env, { summaryOnly: true }),
          loadAllSharedBuckets(env),
        ]);
        if (!canUserReadDoc(doc, user, allDocs, env, buckets)) {
          return jsonRes({ error: 'Forbidden — SSO email not granted access.' }, 403);
        }
        const access = evaluateDocumentAccess(doc, {
          sub: user.sub,
          email: getTrustedAuthEmail(user),
          groupMemberEmails: collectOwnerScopedGroupMemberEmails(doc, allDocs),
        });
        return jsonRes(
          { document: sanitizeDocumentForCaller(doc, user, allDocs, env, buckets), access },
          200,
          { 'X-Robots-Tag': access.robotsHeader }
        );
      }

      // PUT /api/documents/:id
      if (!subAction && request.method === 'PUT') {
        const activeBan = await getActiveBanForWorkerUser(env, user);
        if (activeBan) {
          return jsonRes({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` }, 403);
        }
        const existing = await loadDocumentById(env, docId);
        if (!existing) return jsonRes({ error: 'Document not found.' }, 404);
        const [allDocs, buckets, allBlocks] = await Promise.all([
          loadAllDocuments(env, { summaryOnly: true }),
          loadAllSharedBuckets(env),
          loadAllUserBlocks(env),
        ]);
        if (!canUserWriteDoc(existing, user, allDocs, env, buckets)) {
          return jsonRes({ error: 'Forbidden — insufficient permission to edit this document.' }, 403);
        }
        const callerTrustedEmail = getTrustedAuthEmail(user);
        if (
          !isDocStrictlyOwnedByUser(existing, user) &&
          !isOwnerSsoEmail(callerTrustedEmail, env.ADMIN_OWNER_EMAIL) &&
          hasUserBlockedCaller(existing.ownerEmail, callerTrustedEmail || user.email, allBlocks)
        ) {
          return jsonRes(
            { error: 'Akses ditolak — pemilik dokumen ini telah memblokir akun Anda.' },
            403
          );
        }

        const parsedBody = await readBoundedJson<
          Partial<DeskDocument> & {
            actor?: ActivityActor;
            clientId?: string;
            sharedBucketId?: string | null;
          }
        >(request, 3_000_000);
        if (!parsedBody.ok) {
          return jsonRes({ error: parsedBody.error }, parsedBody.status);
        }
        const body = parsedBody.data;

        let nextSharedBucketId: string | undefined = existing.sharedBucketId;
        let bucketChanged = false;
        if ('sharedBucketId' in body) {
          if (body.sharedBucketId === null || body.sharedBucketId === '') {
            nextSharedBucketId = undefined;
            bucketChanged = Boolean(existing.sharedBucketId);
          } else if (typeof body.sharedBucketId === 'string' && ID_PATTERN.test(body.sharedBucketId)) {
            const targetBucket = buckets.find((b) => b.id === body.sharedBucketId);
            const trustedEmail = getTrustedAuthEmail(user);
            if (
              !targetBucket ||
              (!isOwnerSsoEmail(trustedEmail, env.ADMIN_OWNER_EMAIL) &&
                !isUserInSharedBucket(targetBucket, { sub: user.sub, email: trustedEmail }, allDocs))
            ) {
              return jsonRes(
                { error: 'Forbidden — Anda tidak memiliki akses ke Ember Bersama tujuan.' },
                403
              );
            }
            nextSharedBucketId = targetBucket.id;
            bucketChanged = existing.sharedBucketId !== targetBucket.id;
          } else {
            return jsonRes({ error: 'Invalid sharedBucketId.' }, 400);
          }
        }

        const actor: ActivityActor = {
          name: user.name || body.actor?.name,
          email: user.email || body.actor?.email,
          color: body.actor?.color,
        };
        const isChatOwner = canUserManageDoc(existing, user, env);
        const callerChatEmail = getTrustedAuthEmail(user) || user.email || '';
        if (existing.type === 'chat' && body.chatData) {
          const patchMentionCheck = validateIncomingChatPatchMentions({
            existingChatData: existing.chatData,
            incomingChatData: body.chatData,
            userEmail: callerChatEmail,
            isRoomCreator: isChatOwner,
            ownerEmail: existing.ownerEmail,
            lang: 'id',
          });
          if (!patchMentionCheck.ok) {
            return jsonRes({ error: patchMentionCheck.error }, 403);
          }
        }
        const sanitizedBody: Partial<DeskDocument> =
          existing.type === 'chat' && body.chatData
            ? {
                ...body,
                chatData: mergeChannelScopedChatUpdate(
                  existing.chatData,
                  body.chatData,
                  resolveWorkerChatAccess(existing, user, allDocs, env, buckets),
                  {
                    actorEmail: callerChatEmail,
                    isOwner: isChatOwner,
                    ownerEmail: existing.ownerEmail,
                  }
                ),
              }
            : body;
        const updatedBase = applyDocumentPayloadPatch(existing, sanitizedBody, actor);
        const updated: DeskDocument = bucketChanged
          ? {
              ...updatedBase,
              sharedBucketId: nextSharedBucketId,
            }
          : updatedBase;
        const saved = await saveDocument(env, updated);
        const patchSummary = describeDocumentPatchActivity(existing, sanitizedBody);
        await d1RecordDocumentCowChange(env, {
          doc: saved,
          previousDoc: existing,
          actionCode: patchSummary.action,
          summaryLabel: patchSummary.summary,
          actorSub: user.sub,
          actorName: actor.name || user.name || saved.ownerName,
          actorEmail: actor.email || user.email || saved.ownerEmail,
        }).catch(() => {});
        await syncDocumentToRoom(env, saved, typeof body.clientId === 'string' ? body.clientId : undefined);
        return jsonRes({ document: sanitizeDocumentForCaller(saved, user, allDocs, env, buckets) });
      }

      // DELETE /api/documents/:id — Soft-delete to 14-day Recycle Bin by default, ?permanent=true purges D1/KV/R2
      if (!subAction && request.method === 'DELETE') {
        const existing = await loadDocumentById(env, docId);
        if (!existing) return jsonRes({ error: 'Document not found.' }, 404);
        if (!canUserManageDoc(existing, user, env)) {
          return jsonRes({ error: 'Forbidden — only the document owner can delete this file.' }, 403);
        }
        const permanent = url.searchParams.get('permanent') === 'true' || Boolean(existing.deletedAt);
        if (permanent) {
          const deleted = await deleteDocumentById(env, docId);
          if (!deleted) return jsonRes({ error: 'Document not found.' }, 404);
          return jsonRes({ deleted: true, permanent: true, id: docId });
        }
        const { deletedAt, purgeAt } = buildSoftDeleteTimestamps();
        const softDeleted: DeskDocument = {
          ...existing,
          deletedAt,
          purgeAt,
          updatedAt: deletedAt,
        };
        await saveDocument(env, softDeleted);
        return jsonRes({ deleted: true, permanent: false, trashed: true, id: docId, purgeAt });
      }

      // POST /api/documents/:id/restore — Restore from 14-day Recycle Bin
      if (subAction === 'restore' && request.method === 'POST') {
        const existing = await loadDocumentById(env, docId);
        if (!existing) return jsonRes({ error: 'Document not found.' }, 404);
        if (!canUserManageDoc(existing, user, env)) {
          return jsonRes({ error: 'Forbidden — only the document owner can restore this file.' }, 403);
        }
        const { deletedAt: _d, purgeAt: _p, ...rest } = existing;
        const restored: DeskDocument = {
          ...rest,
          updatedAt: new Date().toISOString(),
        };
        const saved = await saveDocument(env, restored);
        return jsonRes({ restored: true, document: saved });
      }

      // POST /api/documents/:id/copy — Copy shared doc to Berkas Pribadi (enforces 2x3 permissions matrix!)
      if (subAction === 'copy' && request.method === 'POST') {
        const source = await loadDocumentById(env, docId);
        if (!source || source.deletedAt) return jsonRes({ error: 'Document not found.' }, 404);
        const [allDocs, buckets] = await Promise.all([loadAllDocuments(env), loadAllSharedBuckets(env)]);
        const shareToken = url.searchParams.get('token') || '';
        const allowedViaToken =
          Boolean(shareToken) &&
          ((source.sharing.visibility === 'unlisted' && source.sharing.unlistedToken === shareToken) ||
            Boolean(findChannelByShareToken(source, shareToken)));
        const allowedViaPublished = source.sharing.visibility === 'published';
        if (!allowedViaToken && !allowedViaPublished && !canUserReadDoc(source, user, allDocs, env, buckets)) {
          return jsonRes({ error: 'Forbidden — tidak memiliki akses baca berkas ini.' }, 403);
        }
        const role = canUserManageDoc(source, user, env) ? 'owner' : 'viewer';
        const perms = evaluateSharePermissionsMatrix(source, role);
        if (!perms.canCopy) {
          return jsonRes({ error: 'Pemilik berkas menonaktifkan izin Salin ke Berkas Pribadi.' }, 403);
        }
        const now = new Date().toISOString();
        const { deletedAt: _d, purgeAt: _p, sharedBucketId: _b, isShortcutToDocId: _s, ...sourceRest } = source;
        const copyDoc: DeskDocument = {
          ...sourceRest,
          id: `${source.type.slice(0, 4)}-${randomHex(4)}`,
          title: `Salinan — ${source.title}`.slice(0, 140),
          folder: 'Berkas Pribadi',
          starred: false,
          version: 1,
          ownerSub: user.sub,
          ownerName: user.name || user.email || 'Pengguna SSO',
          ownerEmail: getTrustedAuthEmail(user) || user.email || '',
          createdAt: now,
          updatedAt: now,
          sharing: {
            ...createDefaultSharePolicy(`tok_${randomHex(10)}`),
            permissions: normalizeSharePermissions(null),
          },
          activityLog: [
            {
              id: createActivityId(),
              action: 'created',
              summary: `Disalin dari "${source.title}"`,
              detail: `Sumber: ${source.ownerName}`,
              actorName: user.name || user.email || 'Pengguna SSO',
              actorEmail: user.email || '',
              actorColor: '#2563EB',
              version: 1,
              timestamp: now,
            },
          ],
        };
        const saved = await saveDocument(env, copyDoc);
        return jsonRes({ document: saved }, 201);
      }

      // POST /api/documents/:id/shortcut — Create shortcut in user's workspace (enforces 2x3 permissions matrix!)
      if (subAction === 'shortcut' && request.method === 'POST') {
        const source = await loadDocumentById(env, docId);
        if (!source || source.deletedAt) return jsonRes({ error: 'Document not found.' }, 404);
        const [allDocs, buckets] = await Promise.all([loadAllDocuments(env), loadAllSharedBuckets(env)]);
        const shareToken = url.searchParams.get('token') || '';
        const allowedViaToken =
          Boolean(shareToken) &&
          ((source.sharing.visibility === 'unlisted' && source.sharing.unlistedToken === shareToken) ||
            Boolean(findChannelByShareToken(source, shareToken)));
        const allowedViaPublished = source.sharing.visibility === 'published';
        if (!allowedViaToken && !allowedViaPublished && !canUserReadDoc(source, user, allDocs, env, buckets)) {
          return jsonRes({ error: 'Forbidden — tidak memiliki akses baca berkas ini.' }, 403);
        }
        const role = canUserManageDoc(source, user, env) ? 'owner' : 'viewer';
        const perms = evaluateSharePermissionsMatrix(source, role);
        if (!perms.canCreateShortcut) {
          return jsonRes({ error: 'Pemilik berkas menonaktifkan izin Tambah Pintasan.' }, 403);
        }
        const now = new Date().toISOString();
        const shortcutDoc: DeskDocument = {
          id: `shrt-${randomHex(4)}`,
          type: source.type,
          title: `Pintasan: ${source.title}`.slice(0, 140),
          folder: 'Pintasan',
          starred: false,
          version: 1,
          ownerSub: user.sub,
          ownerName: user.name || user.email || 'Pengguna SSO',
          ownerEmail: getTrustedAuthEmail(user) || user.email || '',
          createdAt: now,
          updatedAt: now,
          isShortcutToDocId: source.id,
          shortcutSourceOwner: source.ownerName,
          sharing: {
            ...createDefaultSharePolicy(`tok_${randomHex(10)}`),
            permissions: normalizeSharePermissions(null),
          },
        };
        const saved = await saveDocument(env, shortcutDoc);
        return jsonRes({ document: saved }, 201);
      }

      // POST /api/documents/:id/snapshot
      if (subAction === 'snapshot' && request.method === 'POST') {
        const existing = await loadDocumentById(env, docId);
        if (!existing) return jsonRes({ error: 'Document not found.' }, 404);
        const [allDocs, buckets] = await Promise.all([loadAllDocuments(env), loadAllSharedBuckets(env)]);
        if (!canUserWriteDoc(existing, user, allDocs, env, buckets)) {
          return jsonRes({ error: 'Forbidden — insufficient permission to snapshot this document.' }, 403);
        }

        const parsedSnap = await readBoundedJson<{
          note?: string;
          patch?: Partial<DeskDocument>;
          actor?: ActivityActor;
        }>(request, 3_000_000);
        if (!parsedSnap.ok && parsedSnap.status === 413) {
          return jsonRes({ error: parsedSnap.error }, 413);
        }
        const body = parsedSnap.ok ? parsedSnap.data : {};

        const actor: ActivityActor = {
          name: user?.name || body.actor?.name,
          email: user?.email || body.actor?.email,
          color: body.actor?.color,
        };

        const baseDoc =
          body.patch && typeof body.patch === 'object' && Object.keys(body.patch).length > 0
            ? applyDocumentPayloadPatch(existing, body.patch, actor)
            : existing;

        const nowIso = new Date().toISOString();
        const nextVersion = baseDoc.version + 1;
        const normalizedActor = normalizeActivityActor(actor, baseDoc);
        const cleanNote = typeof body.note === 'string' ? body.note.trim().slice(0, 120) : '';

        const snapshotSummary = cleanNote ? `Saved snapshot: ${cleanNote}` : 'Saved manual snapshot';
        const draftForCow: DeskDocument = {
          ...baseDoc,
          version: nextVersion,
          updatedAt: nowIso,
        };
        const linkedCowRevId = await d1RecordDocumentCowChange(env, {
          doc: draftForCow,
          previousDoc: existing,
          actionCode: 'snapshot',
          summaryLabel: snapshotSummary,
          actorSub: user.sub,
          actorName: normalizedActor.actorName,
          actorEmail: normalizedActor.actorEmail,
          isNamedSnapshot: true,
          snapshotNote: cleanNote || undefined,
        });

        const nextLog = appendActivityEntry(
          ensureInitialActivityLog(baseDoc),
          {
            id: createActivityId(),
            action: 'snapshot',
            summary: snapshotSummary,
            detail: `Revision v${nextVersion}`,
            actorName: normalizedActor.actorName,
            actorEmail: normalizedActor.actorEmail,
            actorColor: normalizedActor.actorColor,
            version: nextVersion,
            cowRevId: linkedCowRevId,
            timestamp: nowIso,
          },
          { coalesceEdits: false }
        );

        const updated: DeskDocument = {
          ...draftForCow,
          activityLog: nextLog,
        };

        const saved = await saveDocument(env, updated);
        // Persist tiered revision snapshot to the document's dedicated app shard (with Master fallback)
        const revTarget = await getReadyAppWriteDb(env, saved.type);
        if (revTarget) {
          try {
            const cntRow = await revTarget.db
              .prepare(`SELECT COUNT(*) AS cnt FROM document_revisions WHERE document_id = ?`)
              .bind(docId)
              .first<{ cnt: number }>();
            const revId = linkedCowRevId || `rev_${randomHex(8)}`;
            const revPlan = await prepareRevisionForTieredStorage({
              revId,
              docId,
              snapshotDoc: saved,
              commSecret: resolveCommEncryptionSecret(env),
              existingRevisionCount: Number(cntRow?.cnt ?? 0),
              hasR2: Boolean(env.DESK_R2),
            });
            if (revPlan.r2ObjectKey && revPlan.r2Bytes && env.DESK_R2) {
              await env.DESK_R2.put(revPlan.r2ObjectKey, revPlan.r2Bytes, {
                httpMetadata: { contentType: 'application/gzip' },
                customMetadata: { documentId: docId, revId, version: String(saved.version) },
              });
            }
            const revAuthorSub = user.sub || saved.ownerSub || 'auth0|workspace';
            await revTarget.db
              .prepare(
                `INSERT OR REPLACE INTO document_revisions (
                  id, document_id, version, author_sub, author_name, snapshot_json, r2_object_key, encoding, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .bind(
                revId,
                docId,
                saved.version,
                revAuthorSub,
                normalizedActor.actorName,
                revPlan.snapshotJson,
                revPlan.r2ObjectKey,
                revPlan.encoding,
                nowIso
              )
              .run();
          } catch {
            // Optional secondary revision table
          }
        }
        await syncDocumentToRoom(env, saved);
        return jsonRes(
          {
            document: sanitizeDocumentForCaller(saved, user, allDocs, env, buckets),
            cowRevId: linkedCowRevId,
          },
          201
        );
      }

      // PUT /api/documents/:id/sharing (owner or delegated VZ Chat channel sharer)
      if (subAction === 'sharing' && request.method === 'PUT') {
        const activeBan = await getActiveBanForWorkerUser(env, user);
        if (activeBan) {
          return jsonRes({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` }, 403);
        }
        const existing = await loadDocumentById(env, docId);
        if (!existing) return jsonRes({ error: 'Document not found.' }, 404);
        const [allDocsForShare, bucketsForShare] = await Promise.all([
          loadAllDocuments(env, { summaryOnly: true }),
          loadAllSharedBuckets(env),
        ]);
        const isOwnerOrAdmin = canUserManageDoc(existing, user, env);
        const chatAccess =
          existing.type === 'chat'
            ? resolveWorkerChatAccess(existing, user, allDocsForShare, env, bucketsForShare)
            : null;
        const isDelegatedChannelSharer =
          !isOwnerOrAdmin && existing.type === 'chat' && Boolean(chatAccess?.canShareChannels);

        if (!isOwnerOrAdmin && !isDelegatedChannelSharer) {
          return jsonRes({ error: 'Forbidden — only the document owner can change sharing settings.' }, 403);
        }

        let body: Partial<SharePolicy> & { actor?: ActivityActor };
        try {
          body = (await request.json()) as Partial<SharePolicy> & { actor?: ActivityActor };
        } catch {
          return jsonRes({ error: 'Invalid JSON payload.' }, 400);
        }

        let nextSharing: SharePolicy;
        if (isDelegatedChannelSharer && chatAccess) {
          const incomingShares = normalizeChannelShares(body.channelShares);
          const mergedShares = normalizeChannelShares(existing.sharing.channelShares);
          const allowedSet = new Set(chatAccess.allowedChannelIds);
          for (const [cid, policy] of Object.entries(incomingShares)) {
            if (allowedSet.has(cid)) {
              mergedShares[cid] = policy;
            }
          }
          nextSharing = {
            ...existing.sharing,
            channelShares: mergedShares,
          };
        } else {
          const validVis = new Set<ShareVisibility>(['private', 'restricted', 'unlisted', 'published']);
          const visibility: ShareVisibility =
            body.visibility && validVis.has(body.visibility)
              ? body.visibility
              : existing.sharing.visibility;

          const validRoles = new Set<ShareRole>(['viewer', 'commenter', 'editor']);
          const allowedEmails = Array.isArray(body.allowedEmails)
            ? body.allowedEmails
                .filter((g) => g && typeof g.email === 'string' && isValidEmailFormat(g.email))
                .slice(0, 100)
                .map((g) => ({
                  email: normalizeSsoEmail(g.email),
                  role: validRoles.has(g.role) ? g.role : ('viewer' as ShareRole),
                  addedAt: typeof g.addedAt === 'string' ? g.addedAt : new Date().toISOString(),
                  canShareChannel: Boolean(g.canShareChannel),
                }))
            : existing.sharing.allowedEmails;

          const existingAllowedSet = new Set(
            existing.sharing.allowedEmails.map((g) => normalizeSafetyEmail(g.email))
          );
          const newlyAddedEmails = allowedEmails
            .map((g) => g.email)
            .filter((e) => !existingAllowedSet.has(normalizeSafetyEmail(e)));
          if (newlyAddedEmails.length > 0) {
            const allBlocks = await loadAllUserBlocks(env);
            const blockingRecipients = findRecipientsWhoBlockedSender(
              newlyAddedEmails,
              getTrustedAuthEmail(user) || user.email,
              allBlocks
            );
            if (blockingRecipients.length > 0) {
              return jsonRes(
                {
                  error: `Tidak dapat membagikan dokumen ke ${blockingRecipients.join(', ')} karena akun tersebut memblokir Anda.`,
                },
                403
              );
            }
          }

          const allowedGroupIds = Array.isArray(body.allowedGroupIds)
            ? body.allowedGroupIds
                .filter((g): g is string => typeof g === 'string' && ID_PATTERN.test(g))
                .slice(0, 30)
            : existing.sharing.allowedGroupIds;

          const unlistedToken =
            typeof body.unlistedToken === 'string' && TOKEN_PATTERN.test(body.unlistedToken)
              ? body.unlistedToken
              : existing.sharing.unlistedToken || `tok_${randomHex(10)}`;

          const unlistedRole: ShareRole =
            body.unlistedRole && validRoles.has(body.unlistedRole)
              ? body.unlistedRole
              : typeof body.unlistedCanEdit === 'boolean'
              ? body.unlistedCanEdit
                ? 'editor'
                : 'viewer'
              : resolveUnlistedRole(existing.sharing);

          let publish = existing.sharing.publish;
          if (visibility === 'published' || body.publish) {
            const rawSlug = body.publish?.slug || publish?.slug || existing.title;
            const slug = sanitizeSlug(rawSlug) || sanitizeSlug(existing.id);
            if (slug.length < 3) {
              return jsonRes({ error: 'Public slug must be at least 3 characters (a-z, 0-9, -).' }, 400);
            }

            const allDocs = await loadAllDocuments(env);
            for (const other of allDocs) {
              if (other.id !== docId && other.sharing.publish?.slug === slug) {
                return jsonRes(
                  { error: `Slug "${slug}" sudah dipakai oleh dokumen lain di view.vz.gay.` },
                  409
                );
              }
            }

            publish = {
              slug,
              seoTitle: (body.publish?.seoTitle || publish?.seoTitle || existing.title).trim().slice(0, 90),
              seoDescription: (
                body.publish?.seoDescription ||
                publish?.seoDescription ||
                `Publikasi ${existing.type} di view.vz.gay oleh ${existing.ownerName}.`
              )
                .trim()
                .slice(0, 180),
              category: (body.publish?.category || publish?.category || existing.folder).trim().slice(0, 50),
              canonicalHost: UGC_CANONICAL_HOST,
              aliasHost: UGC_ALIAS_HOST,
              publishedAt: publish?.publishedAt || new Date().toISOString(),
              viewCount: publish?.viewCount ?? 1,
              shortlinkUrl: body.publish?.shortlinkUrl ?? publish?.shortlinkUrl,
            };
          }

          const channelShares =
            body.channelShares !== undefined
              ? normalizeChannelShares(body.channelShares)
              : existing.sharing.channelShares;

          nextSharing = {
            visibility,
            allowedEmails,
            allowedGroupIds,
            unlistedToken,
            unlistedRole,
            unlistedCanEdit: unlistedRole === 'editor',
            permissions: normalizeSharePermissions(body.permissions ?? existing.sharing.permissions),
            publish,
            channelShares,
          };
        }

        const nowIso = new Date().toISOString();
        const nextVersion = existing.version + 1;
        const shareDesc = describeSharingActivity(existing.sharing, nextSharing);
        const normalizedActor = normalizeActivityActor(
          {
            name: user?.name || body.actor?.name,
            email: user?.email || body.actor?.email,
            color: body.actor?.color,
          },
          existing
        );

        const nextLog = appendActivityEntry(
          ensureInitialActivityLog(existing),
          {
            id: createActivityId(),
            action: 'sharing',
            summary: shareDesc.summary,
            detail: shareDesc.detail,
            actorName: normalizedActor.actorName,
            actorEmail: normalizedActor.actorEmail,
            actorColor: normalizedActor.actorColor,
            version: nextVersion,
            timestamp: nowIso,
          },
          { coalesceEdits: false }
        );

        const updated: DeskDocument = {
          ...existing,
          sharing: nextSharing,
          activityLog: nextLog,
          version: nextVersion,
          updatedAt: nowIso,
        };

        const saved = await saveDocument(env, updated);
        await syncDocumentToRoom(env, saved);
        return jsonRes({
          document: sanitizeDocumentForCaller(saved, user, allDocsForShare, env, bucketsForShare),
          seoMeta: buildUgcSeoMeta(saved),
        });
      }

      // POST /api/documents/:id/transfer-ownership — Google Drive-style ownership transfer for ALL 17 types + Citation files
      if (subAction === 'transfer-ownership' && request.method === 'POST') {
        const existing = await loadDocumentById(env, docId);
        if (!existing || existing.deletedAt) {
          return jsonRes({ error: 'Document not found.' }, 404);
        }
        const activeBan = await getActiveBanForWorkerUser(env, user);
        if (activeBan) {
          return jsonRes(
            { error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` },
            403
          );
        }
        if (!canUserManageDoc(existing, user, env)) {
          return jsonRes(
            { error: 'Forbidden — hanya pemilik berkas saat ini yang dapat mentransfer kepemilikan.' },
            403
          );
        }

        let body: {
          targetEmail?: string;
          targetName?: string;
          keepPreviousOwnerAsEditor?: boolean;
          actor?: ActivityActor;
        };
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return jsonRes({ error: 'Invalid JSON payload.' }, 400);
        }

        const trustedEmail = getTrustedAuthEmail(user) || user.email;
        const isAdminCaller = isOwnerSsoEmail(trustedEmail, env.ADMIN_OWNER_EMAIL);
        const check = validateOwnershipTransfer({
          doc: existing,
          callerEmail: trustedEmail,
          callerVzMail: user.vzMail,
          callerSub: user.sub,
          callerLegacySub: user.legacyAuth0Sub,
          isAdmin: isAdminCaller,
          targetEmail: typeof body.targetEmail === 'string' ? body.targetEmail : '',
        });
        if (!check.ok) {
          return jsonRes({ error: check.errorId }, 400);
        }

        const allBlocks = await loadAllUserBlocks(env);
        const blockingRecipients = findRecipientsWhoBlockedSender(
          [check.normalizedTarget],
          trustedEmail,
          allBlocks
        );
        if (blockingRecipients.length > 0) {
          return jsonRes(
            {
              error: `Tidak dapat mentransfer kepemilikan ke ${blockingRecipients.join(', ')} karena akun tersebut memblokir Anda.`,
            },
            403
          );
        }

        const keepPreviousOwnerAsEditor = body.keepPreviousOwnerAsEditor !== false;
        const updated = applyOwnershipTransfer(existing, {
          targetEmail: check.normalizedTarget,
          targetName: typeof body.targetName === 'string' ? body.targetName : undefined,
          keepPreviousOwnerAsEditor,
          actorName: user.name || body.actor?.name,
          actorEmail: trustedEmail || body.actor?.email,
          actorColor: body.actor?.color,
        });

        const [allDocsAfter, bucketsAfter] = await Promise.all([
          loadAllDocuments(env),
          loadAllSharedBuckets(env),
        ]);
        const saved = await saveDocument(env, updated);
        await d1RecordDocumentCowChange(env, {
          doc: saved,
          previousDoc: existing,
          actionCode: 'transfer_ownership',
          summaryLabel: `Transferred ownership to ${check.normalizedTarget}`,
          actorSub: user.sub,
          actorName: user.name || body.actor?.name || existing.ownerName,
          actorEmail: trustedEmail || body.actor?.email || existing.ownerEmail,
        }).catch(() => {});
        await syncDocumentToRoom(env, saved);
        return jsonRes({
          transferred: true,
          document: sanitizeDocumentForCaller(saved, user, allDocsAfter, env, bucketsAfter),
        });
      }
    }

    // 5. Public UGC Directory, Reader & Unlisted No-Index Links
    if (pathname === '/api/public/ugc' && request.method === 'GET') {
      const all = await loadAllDocuments(env);
      const published = all
        .filter(
          (d) =>
            !d.deletedAt &&
            !isDocumentTakenDown(d) &&
            d.sharing.visibility === 'published' &&
            d.sharing.publish?.slug
        )
        .sort((a, b) =>
          (b.sharing.publish?.publishedAt || b.updatedAt).localeCompare(
            a.sharing.publish?.publishedAt || a.updatedAt
          )
        )
        .map((d) => ({
          document: sanitizeDocumentForPublic(d),
          seo: buildUgcSeoMeta(d),
        }));

      return jsonRes(
        {
          canonicalHost: UGC_CANONICAL_HOST,
          aliasHost: UGC_ALIAS_HOST,
          items: published,
        },
        200,
        { 'X-Robots-Tag': 'index, follow' }
      );
    }

    if (pathname.startsWith('/api/public/ugc/') && request.method === 'GET') {
      const rawSlug = pathname.replace('/api/public/ugc/', '').replace(/\/+$/, '');
      const slug = sanitizeSlug(rawSlug);
      const found = slug ? await loadPublishedDocBySlug(env, slug) : null;
      if (!found || !found.sharing.publish) {
        return jsonRes({ error: 'Published UGC document not found on view.vz.gay.' }, 404);
      }
      if (isDocumentTakenDown(found)) {
        return jsonRes(
          {
            takenDown: true,
            reason: found.moderation?.reason || 'Publikasi ini telah diturunkan oleh tim moderasi VZ Desk.',
            error: 'Publikasi ini telah diturunkan oleh tim moderasi VZ Desk.',
          },
          410,
          { 'X-Robots-Tag': 'noindex, nofollow' }
        );
      }

      found.sharing.publish.viewCount = (found.sharing.publish.viewCount || 0) + 1;
      try {
        await saveDocument(env, found);
      } catch {
        // Non-fatal counter bump
      }

      return jsonRes(
        {
          document: sanitizeDocumentForPublic(found),
          seo: buildUgcSeoMeta(found),
          canonicalHost: UGC_CANONICAL_HOST,
          aliasHost: UGC_ALIAS_HOST,
        },
        200,
        { 'X-Robots-Tag': 'index, follow' }
      );
    }

    const unlistedSubMatch = pathname.match(
      /^\/api\/public\/unlisted\/([a-zA-Z0-9_-]{6,96})(?:\/(comments|chat-message|document|realtime-ticket))?\/?$/
    );
    if (unlistedSubMatch) {
      const token = unlistedSubMatch[1];
      const subAction = unlistedSubMatch[2] || '';
      const noIndexHeaders = {
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
        'Cache-Control': 'private, no-store',
      };

      const unlistedHostDocType = resolveHostContext(hostname, pathname, url.search).appType;

      if (!subAction && request.method === 'GET') {
        let roomFound = await loadUnlistedDocByToken(env, token, unlistedHostDocType);
        const personalKeyParam = url.searchParams.get('key')?.trim() || '';
        if (!roomFound && personalKeyParam) {
          const allDocs = await loadAllDocuments(env);
          roomFound =
            allDocs.find((d) => {
              if (d.deletedAt || isExpiredRecycleBinItem(d)) return false;
              if (d.type !== 'forms' || !d.formData || d.sharing.unlistedToken !== token) return false;
              const fSettings = normalizeFormSettings(d.formData);
              return (
                fSettings.personalKeysEnabled &&
                fSettings.personalKeys.some((k) => k.key === personalKeyParam)
              );
            }) ?? null;
        }
        if (roomFound) {
          if (isDocumentTakenDown(roomFound)) {
            return jsonRes(
              {
                takenDown: true,
                reason: roomFound.moderation?.reason || 'Tautan ini telah diturunkan oleh tim moderasi VZ Desk.',
                error: 'Tautan ini telah diturunkan oleh tim moderasi VZ Desk.',
              },
              410,
              noIndexHeaders
            );
          }
          const unlistedRole = resolveUnlistedRole(roomFound.sharing);
          return jsonRes(
            {
              document: sanitizeDocumentForPublic(roomFound, personalKeyParam),
              canEdit: unlistedRole === 'editor',
              unlistedRole,
              channelScoped: false,
              robots: 'noindex, nofollow, noarchive',
            },
            200,
            noIndexHeaders
          );
        }

        // Check per-channel VZ Chat share token
        const allChatDocs = (await loadAllDocuments(env)).filter(
          (d) => !d.deletedAt && !isExpiredRecycleBinItem(d) && d.type === 'chat'
        );
        for (const d of allChatDocs) {
          const chMatch = findChannelByShareToken(d, token);
          if (chMatch) {
            if (isDocumentTakenDown(d)) {
              return jsonRes(
                {
                  takenDown: true,
                  reason: d.moderation?.reason || 'Tautan ini telah diturunkan oleh tim moderasi VZ Desk.',
                  error: 'Tautan ini telah diturunkan oleh tim moderasi VZ Desk.',
                },
                410,
                noIndexHeaders
              );
            }
            const tokenAccess = resolveChatAccessForCaller(d, {
              isOwner: false,
              channelShareToken: token,
            });
            const filtered = filterChatDocForCaller(d, tokenAccess);
            const unlistedRole: ShareRole = chMatch.policy.linkRole === 'post' ? 'editor' : 'viewer';
            return jsonRes(
              {
                document: sanitizeDocumentForPublic(filtered),
                canEdit: unlistedRole === 'editor',
                unlistedRole,
                channelScoped: true,
                channelId: chMatch.channelId,
                robots: 'noindex, nofollow, noarchive',
              },
              200,
              noIndexHeaders
            );
          }
        }

        return jsonRes({ error: 'Unlisted share link not found or revoked.' }, 404, noIndexHeaders);
      }

      if (subAction === 'comments' && request.method === 'POST') {
        const clientIp =
          request.headers.get('cf-connecting-ip') ||
          request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
          'unknown';
        const allowedRate = await checkEdgeRateLimit(env, `unlisted-cmt:${token}`, clientIp, 25, 10 * 60);
        if (!allowedRate) {
          return jsonRes(
            { error: 'Terlalu banyak komentar dalam waktu singkat. Coba beberapa saat lagi.' },
            429,
            noIndexHeaders
          );
        }
        const found = await loadUnlistedDocByToken(env, token, unlistedHostDocType);
        if (!found) {
          return jsonRes({ error: 'Unlisted share link not found or revoked.' }, 404, noIndexHeaders);
        }
        if (isDocumentTakenDown(found)) {
          return jsonRes(
            { error: 'Tautan ini telah diturunkan oleh tim moderasi VZ Desk.' },
            410,
            noIndexHeaders
          );
        }
        const cmtAuth = await verifyAuth0Bearer(request, env);
        if (cmtAuth.authenticated && cmtAuth.user) {
          const activeBan = await getActiveBanForWorkerUser(env, cmtAuth.user);
          if (activeBan) {
            return jsonRes(
              { error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` },
              403,
              noIndexHeaders
            );
          }
          const allBlocks = await loadAllUserBlocks(env);
          if (
            hasUserBlockedCaller(
              found.ownerEmail,
              getTrustedAuthEmail(cmtAuth.user) || cmtAuth.user.email,
              allBlocks
            )
          ) {
            return jsonRes(
              { error: 'Pemilik dokumen ini telah memblokir akun Anda.' },
              403,
              noIndexHeaders
            );
          }
        }
        const unlistedRole = resolveUnlistedRole(found.sharing);
        if (unlistedRole !== 'commenter' && unlistedRole !== 'editor') {
          return jsonRes(
            { error: 'Forbidden — tautan ini hanya memiliki izin Viewer (baca saja).' },
            403,
            noIndexHeaders
          );
        }
        const parsed = await readBoundedJson<{ authorName?: string; text?: string }>(request, 16_000);
        if (!parsed.ok) return jsonRes({ error: parsed.error }, parsed.status, noIndexHeaders);
        const text = typeof parsed.data.text === 'string' ? parsed.data.text.trim().slice(0, 2000) : '';
        if (!text) return jsonRes({ error: 'Komentar tidak boleh kosong.' }, 400, noIndexHeaders);
        const authorName =
          typeof parsed.data.authorName === 'string' && parsed.data.authorName.trim()
            ? parsed.data.authorName.trim().slice(0, 60)
            : 'Tamu Tautan Rahasia';

        const comment: DocumentPublicComment = {
          id: `cmt_${randomHex(6)}`,
          authorName,
          text,
          createdAt: new Date().toISOString(),
        };
        const updated: DeskDocument = {
          ...found,
          publicComments: [...(found.publicComments || []), comment].slice(-200),
          version: found.version + 1,
          updatedAt: comment.createdAt,
        };
        const saved = await saveDocument(env, updated);
        await syncDocumentToRoom(env, saved);
        return jsonRes({ comment, publicComments: saved.publicComments || [] }, 201, noIndexHeaders);
      }

      if (subAction === 'chat-message' && request.method === 'POST') {
        const clientIp =
          request.headers.get('cf-connecting-ip') ||
          request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
          'unknown';
        const allowedRate = await checkEdgeRateLimit(env, `unlisted-chat:${token}`, clientIp, 40, 5 * 60);
        if (!allowedRate) {
          return jsonRes(
            { error: 'Terlalu banyak pesan dalam waktu singkat.' },
            429,
            noIndexHeaders
          );
        }
        const parsed = await readBoundedJson<{
          channelId?: string;
          senderName?: string;
          text?: string;
        }>(request, 16_000);
        if (!parsed.ok) return jsonRes({ error: parsed.error }, parsed.status, noIndexHeaders);

        const text = typeof parsed.data.text === 'string' ? parsed.data.text.trim().slice(0, 2000) : '';
        const senderName =
          typeof parsed.data.senderName === 'string' && parsed.data.senderName.trim()
            ? parsed.data.senderName.trim().slice(0, 60)
            : 'Tamu Chat';
        if (!text) return jsonRes({ error: 'Pesan tidak boleh kosong.' }, 400, noIndexHeaders);

        let targetDoc: DeskDocument | null = null;
        let allowedChannelIds: string[] = [];
        let isChannelScoped = false;

        const roomMatch = await loadUnlistedDocByToken(env, token, 'chat');
        if (roomMatch && roomMatch.type === 'chat' && roomMatch.chatData) {
          if (resolveUnlistedRole(roomMatch.sharing) !== 'editor') {
            return jsonRes(
              { error: 'Tautan ruang chat ini hanya memiliki izin baca.' },
              403,
              noIndexHeaders
            );
          }
          targetDoc = roomMatch;
          allowedChannelIds = roomMatch.chatData.channels.map((c) => c.id);
        } else {
          const allChatDocs = (await loadAllDocuments(env)).filter(
            (d) => !d.deletedAt && !isExpiredRecycleBinItem(d) && d.type === 'chat' && d.chatData
          );
          for (const d of allChatDocs) {
            const chMatch = findChannelByShareToken(d, token);
            if (chMatch) {
              if (chMatch.policy.linkRole !== 'post') {
                return jsonRes(
                  { error: 'Tautan kanal ini hanya memiliki izin baca (read-only).' },
                  403,
                  noIndexHeaders
                );
              }
              targetDoc = d;
              allowedChannelIds = [chMatch.channelId];
              isChannelScoped = true;
              break;
            }
          }
        }

        if (!targetDoc || !targetDoc.chatData) {
          return jsonRes(
            { error: 'Tautan obrolan tidak ditemukan atau sudah dicabut.' },
            404,
            noIndexHeaders
          );
        }
        if (isDocumentTakenDown(targetDoc)) {
          return jsonRes(
            { error: 'Tautan ini telah diturunkan oleh tim moderasi VZ Desk.' },
            410,
            noIndexHeaders
          );
        }
        const chatAuth = await verifyAuth0Bearer(request, env);
        if (chatAuth.authenticated && chatAuth.user) {
          const activeBan = await getActiveBanForWorkerUser(env, chatAuth.user);
          if (activeBan) {
            return jsonRes(
              { error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` },
              403,
              noIndexHeaders
            );
          }
          const allBlocks = await loadAllUserBlocks(env);
          if (
            hasUserBlockedCaller(
              targetDoc.ownerEmail,
              getTrustedAuthEmail(chatAuth.user) || chatAuth.user.email,
              allBlocks
            )
          ) {
            return jsonRes(
              { error: 'Pemilik ruang obrolan ini telah memblokir akun Anda.' },
              403,
              noIndexHeaders
            );
          }
        }

        const requestedChannelId =
          typeof parsed.data.channelId === 'string' && parsed.data.channelId.trim()
            ? parsed.data.channelId.trim()
            : allowedChannelIds[0];

        if (!requestedChannelId || !allowedChannelIds.includes(requestedChannelId)) {
          return jsonRes(
            { error: 'Kanal tujuan tidak diizinkan oleh tautan berbagi ini.' },
            403,
            noIndexHeaders
          );
        }

        const authedChatEmail =
          chatAuth.authenticated && chatAuth.user
            ? getTrustedAuthEmail(chatAuth.user) || chatAuth.user.email || ''
            : '';
        const authedChatIsOwner =
          chatAuth.authenticated && chatAuth.user
            ? canUserManageDoc(targetDoc, chatAuth.user, env)
            : false;
        const publicMentionCheck = validateChatMessageMentions({
          text,
          chatData: targetDoc.chatData,
          channelId: requestedChannelId,
          userEmail: authedChatEmail,
          isRoomCreator: authedChatIsOwner,
          ownerEmail: targetDoc.ownerEmail,
          lang: 'id',
        });
        if (!publicMentionCheck.ok) {
          return jsonRes({ error: publicMentionCheck.error }, 403, noIndexHeaders);
        }

        const nowIso = new Date().toISOString();
        const message = {
          id: `msg_${randomHex(6)}`,
          senderName,
          senderEmail: authedChatEmail || 'guest@chat.vz.gay',
          text,
          sentAt: nowIso,
        };

        const updated: DeskDocument = {
          ...targetDoc,
          chatData: {
            ...targetDoc.chatData,
            channels: targetDoc.chatData.channels.map((ch) =>
              ch.id === requestedChannelId ? { ...ch, messages: [...ch.messages, message] } : ch
            ),
          },
          version: targetDoc.version + 1,
          updatedAt: nowIso,
        };

        const saved = await saveDocument(env, updated);
        await syncDocumentToRoom(env, saved);

        const responseDoc = isChannelScoped
          ? filterChatDocForCaller(
              saved,
              resolveChatAccessForCaller(saved, { isOwner: false, channelShareToken: token })
            )
          : saved;

        return jsonRes(
          { message, document: sanitizeDocumentForPublic(responseDoc) },
          201,
          noIndexHeaders
        );
      }

      if (subAction === 'document' && request.method === 'PUT') {
        const clientIp =
          request.headers.get('cf-connecting-ip') ||
          request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
          'unknown';
        const allowedRate = await checkEdgeRateLimit(env, `unlisted-edit:${token}`, clientIp, 90, 5 * 60);
        if (!allowedRate) {
          return jsonRes(
            { error: 'Terlalu banyak perubahan dalam waktu singkat. Coba lagi sebentar.' },
            429,
            noIndexHeaders
          );
        }

        let targetDoc: DeskDocument | null = null;
        let isChannelScoped = false;
        let channelScopedAccess: ChatAccessResolution | null = null;

        const roomMatch = await loadUnlistedDocByToken(env, token, unlistedHostDocType);
        if (roomMatch) {
          if (resolveUnlistedRole(roomMatch.sharing) !== 'editor') {
            return jsonRes(
              { error: 'Forbidden — tautan rahasia ini tidak memiliki izin Editor.' },
              403,
              noIndexHeaders
            );
          }
          targetDoc = roomMatch;
        } else {
          const allChatDocs = (await loadAllDocuments(env)).filter(
            (d) => !d.deletedAt && !isExpiredRecycleBinItem(d) && d.type === 'chat'
          );
          for (const d of allChatDocs) {
            const chMatch = findChannelByShareToken(d, token);
            if (chMatch) {
              if (chMatch.policy.linkRole !== 'post') {
                return jsonRes(
                  { error: 'Forbidden — tautan kanal ini hanya memiliki izin baca.' },
                  403,
                  noIndexHeaders
                );
              }
              targetDoc = d;
              isChannelScoped = true;
              channelScopedAccess = resolveChatAccessForCaller(d, {
                isOwner: false,
                channelShareToken: token,
              });
              break;
            }
          }
        }

        if (!targetDoc) {
          return jsonRes({ error: 'Unlisted share link not found or revoked.' }, 404, noIndexHeaders);
        }
        if (isDocumentTakenDown(targetDoc)) {
          return jsonRes(
            { error: 'Tautan ini telah diturunkan oleh tim moderasi VZ Desk.' },
            410,
            noIndexHeaders
          );
        }

        const parsed = await readBoundedJson<
          { patch?: Record<string, unknown>; guestName?: string } & Record<string, unknown>
        >(request, 1_500_000);
        if (!parsed.ok) return jsonRes({ error: parsed.error }, parsed.status, noIndexHeaders);

        const auth = await verifyAuth0Bearer(request, env);
        const isAuthenticatedSso = Boolean(auth.authenticated && auth.user);
        if (isAuthenticatedSso && auth.user) {
          const activeBan = await getActiveBanForWorkerUser(env, auth.user);
          if (activeBan) {
            return jsonRes(
              { error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` },
              403,
              noIndexHeaders
            );
          }
          const allBlocks = await loadAllUserBlocks(env);
          if (
            hasUserBlockedCaller(
              targetDoc.ownerEmail,
              getTrustedAuthEmail(auth.user) || auth.user.email,
              allBlocks
            )
          ) {
            return jsonRes(
              { error: 'Pemilik dokumen ini telah memblokir akun Anda.' },
              403,
              noIndexHeaders
            );
          }
        }
        const cleanGuestName = sanitizeGuestDisplayName(parsed.data.guestName);

        if (!isAuthenticatedSso && !cleanGuestName) {
          return jsonRes(
            { error: 'Nama tampilan tamu wajib diisi sebelum menyunting dokumen lewat tautan rahasia.' },
            400,
            noIndexHeaders
          );
        }

        const rawPatch =
          parsed.data.patch && typeof parsed.data.patch === 'object' && !Array.isArray(parsed.data.patch)
            ? parsed.data.patch
            : parsed.data;
        const cleanPatch = sanitizeUnlistedEditorPatch(rawPatch);
        if (Object.keys(cleanPatch).length === 0) {
          return jsonRes({ error: 'Tidak ada perubahan isi dokumen yang valid.' }, 400, noIndexHeaders);
        }

        // Security: Guests without Auth0 SSO may edit text/structure, but cannot inject inline base64 images
        if (!isAuthenticatedSso && patchContainsInlineImageDataUrl(cleanPatch)) {
          return jsonRes(
            {
              error: 'Unggah atau tempel gambar langsung mewajibkan login Auth0 SSO (accounts.vz.gay).',
            },
            403,
            noIndexHeaders
          );
        }

        const unlistedChatActorEmail =
          isAuthenticatedSso && auth.user
            ? getTrustedAuthEmail(auth.user) || auth.user.email || ''
            : '';
        const unlistedChatIsOwner =
          isAuthenticatedSso && auth.user ? canUserManageDoc(targetDoc, auth.user, env) : false;

        if (targetDoc.type === 'chat' && cleanPatch.chatData) {
          const patchMentionCheck = validateIncomingChatPatchMentions({
            existingChatData: targetDoc.chatData,
            incomingChatData: cleanPatch.chatData as DeskDocument['chatData'],
            userEmail: unlistedChatActorEmail,
            isRoomCreator: unlistedChatIsOwner,
            ownerEmail: targetDoc.ownerEmail,
            lang: 'id',
          });
          if (!patchMentionCheck.ok) {
            return jsonRes({ error: patchMentionCheck.error }, 403, noIndexHeaders);
          }

          if (isChannelScoped && channelScopedAccess) {
            delete cleanPatch.title;
            cleanPatch.chatData = mergeChannelScopedChatUpdate(
              targetDoc.chatData,
              cleanPatch.chatData as DeskDocument['chatData'],
              channelScopedAccess,
              {
                actorEmail: unlistedChatActorEmail,
                isOwner: unlistedChatIsOwner,
                ownerEmail: targetDoc.ownerEmail,
              }
            );
          } else {
            const fullUnlistedAccess = resolveChatAccessForCaller(targetDoc, {
              isOwner: unlistedChatIsOwner,
              callerEmail: unlistedChatActorEmail,
              hasFullRoomViaGroupOrBucket: true,
              roomGroupRole: 'editor',
            });
            cleanPatch.chatData = mergeChannelScopedChatUpdate(
              targetDoc.chatData,
              cleanPatch.chatData as DeskDocument['chatData'],
              fullUnlistedAccess,
              {
                actorEmail: unlistedChatActorEmail,
                isOwner: unlistedChatIsOwner,
                ownerEmail: targetDoc.ownerEmail,
              }
            );
          }
        }

        const actor: ActivityActor =
          isAuthenticatedSso && auth.user
            ? {
                name: auth.user.name || auth.user.email || 'Kolaborator SSO',
                email: auth.user.email || '',
                color: '#10B981',
              }
            : {
                name: `${cleanGuestName} (Tamu)`,
                email: '',
                color: '#10B981',
              };

        const updated = applyDocumentPayloadPatch(targetDoc, cleanPatch, actor);
        const saved = await saveDocument(env, updated);
        await syncDocumentToRoom(env, saved);

        const responseDoc =
          isChannelScoped && channelScopedAccess
            ? filterChatDocForCaller(saved, channelScopedAccess)
            : saved;

        return jsonRes(
          {
            document: sanitizeDocumentForPublic(responseDoc),
            savedVersion: saved.version,
            updatedAt: saved.updatedAt,
          },
          200,
          noIndexHeaders
        );
      }

      if (subAction === 'realtime-ticket' && request.method === 'POST') {
        if (!env.DESK_ROOMS) {
          return jsonRes(
            { error: 'Realtime collaboration service temporarily unavailable.' },
            503,
            noIndexHeaders
          );
        }

        let targetDoc: DeskDocument | null = null;
        let canWrite = false;
        let chatAccess: ChatAccessResolution | undefined;

        const roomMatch = await loadUnlistedDocByToken(env, token, unlistedHostDocType);
        if (roomMatch) {
          targetDoc = roomMatch;
          canWrite = resolveUnlistedRole(roomMatch.sharing) === 'editor';
        } else {
          const allChatDocs = (await loadAllDocuments(env)).filter(
            (d) => !d.deletedAt && !isExpiredRecycleBinItem(d) && d.type === 'chat'
          );
          for (const d of allChatDocs) {
            const chMatch = findChannelByShareToken(d, token);
            if (chMatch) {
              targetDoc = d;
              canWrite = chMatch.policy.linkRole === 'post';
              chatAccess = resolveChatAccessForCaller(d, {
                isOwner: false,
                channelShareToken: token,
              });
              break;
            }
          }
        }

        if (!targetDoc) {
          return jsonRes({ error: 'Unlisted share link not found or revoked.' }, 404, noIndexHeaders);
        }

        const parsed = await readBoundedJson<{ guestName?: string; color?: string }>(request, 8_000);
        const body = parsed.ok ? parsed.data : {};
        const auth = await verifyAuth0Bearer(request, env);
        const isAuthenticatedSso = Boolean(auth.authenticated && auth.user);
        const cleanGuestName = sanitizeGuestDisplayName(body.guestName);

        if (!isAuthenticatedSso && canWrite && !cleanGuestName) {
          return jsonRes(
            { error: 'Nama tampilan tamu wajib diisi untuk bergabung sebagai editor kolaboratif.' },
            400,
            noIndexHeaders
          );
        }

        const ticket = randomHex(24);
        const color =
          typeof body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color)
            ? body.color
            : isAuthenticatedSso
              ? '#2563EB'
              : '#10B981';

        const stub = env.DESK_ROOMS.get(env.DESK_ROOMS.idFromName(targetDoc.id));
        const regRes = await stub.fetch('https://desk-room.internal/__room/ticket', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ticket,
            user:
              isAuthenticatedSso && auth.user
                ? {
                    sub: auth.user.sub,
                    name: auth.user.name || auth.user.email || 'Kolaborator SSO',
                    email: auth.user.email || '',
                    color,
                  }
                : {
                    sub: `guest:${randomHex(6)}`,
                    name: cleanGuestName ? `${cleanGuestName} (Tamu)` : 'Tamu Pembaca',
                    email: '',
                    color,
                  },
            canWrite,
            isGuest: !isAuthenticatedSso,
            isUnlistedSession: true,
            chatAccess,
            expiresAt: Date.now() + 60_000,
            document: targetDoc,
          }),
        });
        if (!regRes.ok) {
          return jsonRes({ error: 'Failed to issue realtime collaboration ticket.' }, 500, noIndexHeaders);
        }

        return jsonRes(
          { ticket, canWrite, isGuest: !isAuthenticatedSso, expiresInSec: 60 },
          201,
          noIndexHeaders
        );
      }
    }

    // 6. Hybrid Ecosystem Sync Routes (Zero code merge — strict per-account Galbay SSO isolation)
    if (pathname === '/api/ecosystem/links' && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      if (!auth.authenticated || !auth.user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO token required to access VZ Links.');
      }
      const callerIdentity = {
        sub: auth.user.sub,
        email: getTrustedAuthEmail(auth.user),
      };

      type LinkViewItem = {
        slug: string;
        targetUrl: string;
        title?: string;
        clicks: number;
        createdAt: string;
        shortUrl: string;
      };

      let d1Items: LinkViewItem[] = [];
      let kvItems: LinkViewItem[] = [];
      let serviceItems: LinkViewItem[] = [];
      let activeSource: 'd1-binding' | 'service-binding' | 'api-proxy' = 'd1-binding';

      // 6a. Always load per-user Desk-created links from DESK_KV (strictly keyed by verified sub)
      if (env.DESK_KV) {
        try {
          const rawKv = await env.DESK_KV.get(`user_links:${auth.user.sub}`, 'text');
          if (typeof rawKv === 'string' && rawKv) {
            const parsed = JSON.parse(rawKv) as LinkViewItem[];
            if (Array.isArray(parsed)) {
              kvItems = parsed;
            }
          }
        } catch {
          // Ignore malformed KV entry
        }
      }

      // 6b. Query LINKS_DB strictly filtered by detected owner column (NEVER unfiltered SELECT!)
      if (env.LINKS_DB) {
        try {
          const pragma = await env.LINKS_DB.prepare(`PRAGMA table_info(shortlinks)`).all<{ name: string }>();
          const ownerCol = pickOwnerColumnFromPragma(pragma.results || []);
          if (ownerCol) {
            const bindVal = ownerCol.matchBy === 'sub' ? callerIdentity.sub : callerIdentity.email;
            if (bindVal) {
              const rows = await env.LINKS_DB.prepare(
                `SELECT slug, target_url, title, clicks, created_at
                 FROM shortlinks
                 WHERE LOWER(${ownerCol.column}) = LOWER(?)
                 ORDER BY created_at DESC LIMIT 50`
              )
                .bind(bindVal)
                .all<{ slug: string; target_url: string; title?: string; clicks?: number; created_at: string }>();
              d1Items = rows.results.map((r) => ({
                slug: r.slug,
                targetUrl: r.target_url,
                title: r.title,
                clicks: Number(r.clicks || 0),
                createdAt: r.created_at,
                shortUrl: `https://imy.li/s/${r.slug}`,
              }));
              activeSource = 'd1-binding';
            }
          }
        } catch {
          // Ignore D1 errors cleanly — never leak unfiltered rows
        }
      }

      // 6c. Optional VZMAIL_SERVICE lookup (filtered strictly per verified caller identity)
      if (d1Items.length === 0 && env.VZMAIL_SERVICE) {
        try {
          const svcHeaders = new Headers(buildForwardedServiceHeaders(request));
          svcHeaders.set('Origin', 'https://desk.vz.gay');
          svcHeaders.set('Referer', 'https://desk.vz.gay/');
          svcHeaders.set('X-VZ-SSO-Sub', callerIdentity.sub);
          if (callerIdentity.email) {
            svcHeaders.set('X-VZ-SSO-Email', callerIdentity.email);
            svcHeaders.set('X-VZ-Actor-Email', callerIdentity.email);
          }
          if (auth.rawToken) {
            svcHeaders.set('Authorization', `Bearer ${auth.rawToken}`);
          }
          const upstream = await env.VZMAIL_SERVICE.fetch(
            new Request('https://links.vz.gay/api/links/shortlinks', { headers: svcHeaders })
          );
          if (upstream.ok) {
            const data = (await upstream.json()) as { shortlinks?: Array<Record<string, unknown>> };
            const rawList = Array.isArray(data.shortlinks) ? data.shortlinks : [];
            const owned = filterShortlinksForUser(
              rawList as Array<{ slug: string } & Record<string, unknown>>,
              { sub: callerIdentity.sub, email: callerIdentity.email || '' }
            );
            serviceItems = owned.map((r) => {
              const slug = String(r.slug || '');
              return {
                slug,
                targetUrl: String(r.targetUrl || r.target_url || r.url || ''),
                title: typeof r.title === 'string' ? r.title : undefined,
                clicks: Number(r.clicks || 0),
                createdAt: String(r.createdAt || r.created_at || new Date().toISOString()),
                shortUrl: String(r.shortUrl || `https://imy.li/s/${slug}`),
              };
            });
            activeSource = 'service-binding';
          }
        } catch {
          // Ignore upstream failure cleanly
        }
      }

      const merged = mergeUniqueShortlinks(
        [...kvItems, ...d1Items, ...serviceItems].map((item) => ({
          ...item,
          created_at: item.createdAt,
        })),
        []
      ).map(({ created_at: _unused, ...rest }) => rest);

      return jsonRes({
        service: 'links',
        source: activeSource,
        liveHost: 'links.vz.gay',
        synced: true,
        note: 'Tautan pendek difilter ketat per akun Galbay SSO Anda.',
        items: merged,
      });
    }

    if (pathname === '/api/ecosystem/links/shorten' && request.method === 'POST') {
      const auth = await verifyAuth0Bearer(request, env);
      if (!auth.authenticated || !auth.user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO token required to shorten links.');
      }
      const callerSub = auth.user.sub;
      const callerEmail = getTrustedAuthEmail(auth.user);

      let body: { targetUrl?: string; customSlug?: string; title?: string };
      try {
        body = (await request.json()) as { targetUrl?: string; customSlug?: string; title?: string };
      } catch {
        return jsonRes({ error: 'Invalid JSON payload.' }, 400);
      }

      const targetUrl = typeof body.targetUrl === 'string' ? body.targetUrl.trim() : '';
      if (!isPublicHttpTargetUrl(targetUrl)) {
        return jsonRes({ error: 'URL tujuan tidak valid atau menunjuk jaringan privat.' }, 400);
      }
      const parsedUrl = new URL(targetUrl);
      const normalizedTargetUrl = parsedUrl.toString();
      const explicitCustomSlug = sanitizeSlug(typeof body.customSlug === 'string' ? body.customSlug : '');
      const tokInfo = extractTokCanonicalInfo(normalizedTargetUrl);

      type WorkerShortlinkItem = {
        slug: string;
        targetUrl: string;
        title?: string;
        clicks: number;
        createdAt: string;
        shortUrl: string;
      };

      let tokIndexKvKey: string | null = null;
      if (tokInfo) {
        const tokHash = (await sha256Hex(`${callerSub}::${tokInfo.key}`)).slice(0, 32);
        tokIndexKvKey = `user_link_tok:${tokHash}`;
      }

      const persistTokIndex = async (item: WorkerShortlinkItem) => {
        if (!env.DESK_KV || !tokIndexKvKey) return;
        try {
          await env.DESK_KV.put(tokIndexKvKey, JSON.stringify(item));
        } catch {
          // Non-fatal KV index cache write
        }
      };

      // Prevent duplicate imy.li shortlinks per account for identical canonical tok_* (+ ?pk=) links
      if (tokInfo) {
        // 0a. Fast O(1) per-user KV tok index lookup
        if (env.DESK_KV && tokIndexKvKey) {
          try {
            const rawIndexed = await env.DESK_KV.get(tokIndexKvKey, 'text');
            if (typeof rawIndexed === 'string' && rawIndexed) {
              const indexedItem = JSON.parse(rawIndexed) as WorkerShortlinkItem;
              const matched = findExistingShortlinkForTokUrl(
                [indexedItem],
                normalizedTargetUrl,
                explicitCustomSlug
              );
              if (matched) {
                return jsonRes(
                  {
                    shortlink: {
                      ...matched,
                      shortUrl: resolveCandidateShortUrl(matched),
                    },
                    source: 'kv-dedup',
                    deduplicated: true,
                  },
                  200
                );
              }
            }
          } catch {
            // Ignore malformed KV entry
          }
        }

        // 0b. Per-user DESK_KV list scan
        if (env.DESK_KV) {
          try {
            const rawList = await env.DESK_KV.get(`user_links:${callerSub}`, 'text');
            if (typeof rawList === 'string' && rawList) {
              const parsedList = JSON.parse(rawList) as WorkerShortlinkItem[];
              if (Array.isArray(parsedList)) {
                const matched = findExistingShortlinkForTokUrl(
                  parsedList,
                  normalizedTargetUrl,
                  explicitCustomSlug
                );
                if (matched) {
                  const cleanMatch: WorkerShortlinkItem = {
                    ...matched,
                    shortUrl: resolveCandidateShortUrl(matched),
                  };
                  if (!explicitCustomSlug) await persistTokIndex(cleanMatch);
                  return jsonRes(
                    { shortlink: cleanMatch, source: 'kv-dedup', deduplicated: true },
                    200
                  );
                }
              }
            }
          } catch {
            // Ignore KV list read failure
          }
        }

        // 0c. Parameterized per-owner LINKS_DB D1 lookup
        if (env.LINKS_DB) {
          try {
            const pragma = await env.LINKS_DB.prepare(`PRAGMA table_info(shortlinks)`).all<{
              name: string;
            }>();
            const colNames = new Set((pragma.results || []).map((c) => c.name.toLowerCase()));
            const ownerCol = pickOwnerColumnFromPragma(pragma.results || []);
            if (ownerCol && colNames.has('slug') && colNames.has('target_url')) {
              const ownerVal = ownerCol.matchBy === 'sub' ? callerSub : callerEmail;
              if (ownerVal) {
                const selectCols = [
                  'slug',
                  'target_url',
                  colNames.has('title') ? 'title' : "'' AS title",
                  colNames.has('clicks') ? 'clicks' : '0 AS clicks',
                  colNames.has('created_at') ? 'created_at' : "'' AS created_at",
                ].join(', ');
                const orderClause = colNames.has('created_at') ? 'ORDER BY created_at DESC' : '';
                const rows = await env.LINKS_DB.prepare(
                  `SELECT ${selectCols}
                   FROM shortlinks
                   WHERE LOWER(${ownerCol.column}) = LOWER(?)
                     AND target_url LIKE ?
                   ${orderClause} LIMIT 25`
                )
                  .bind(ownerVal, `%/s/${tokInfo.token}%`)
                  .all<{
                    slug: string;
                    target_url: string;
                    title?: string;
                    clicks?: number;
                    created_at?: string;
                  }>();
                const d1Candidates: WorkerShortlinkItem[] = (rows.results || []).map((r) => ({
                  slug: r.slug,
                  targetUrl: r.target_url,
                  title: r.title || parsedUrl.hostname,
                  clicks: Number(r.clicks || 0),
                  createdAt: r.created_at || new Date().toISOString(),
                  shortUrl: `https://imy.li/s/${r.slug}`,
                }));
                const matched = findExistingShortlinkForTokUrl(
                  d1Candidates,
                  normalizedTargetUrl,
                  explicitCustomSlug
                );
                if (matched) {
                  if (!explicitCustomSlug) await persistTokIndex(matched);
                  return jsonRes(
                    { shortlink: matched, source: 'd1-binding', deduplicated: true },
                    200
                  );
                }
              }
            }
          } catch {
            // Non-fatal D1 lookup error
          }
        }

        // 0d. Upstream VZMAIL_SERVICE lookup (strictly filtered to caller) when no explicit customSlug
        if (!explicitCustomSlug && env.VZMAIL_SERVICE) {
          try {
            const lookupHeaders = new Headers(buildForwardedServiceHeaders(request));
            lookupHeaders.set('Accept', 'application/json');
            lookupHeaders.set('Origin', 'https://desk.vz.gay');
            lookupHeaders.set('Referer', 'https://desk.vz.gay/');
            lookupHeaders.set('X-VZ-SSO-Sub', callerSub);
            if (callerEmail) {
              lookupHeaders.set('X-VZ-SSO-Email', callerEmail);
              lookupHeaders.set('X-VZ-Actor-Email', callerEmail);
            }
            if (auth.rawToken) {
              lookupHeaders.set('Authorization', `Bearer ${auth.rawToken}`);
            }
            const upstreamList = await env.VZMAIL_SERVICE.fetch(
              new Request('https://links.vz.gay/api/links/shortlinks', { headers: lookupHeaders })
            );
            if (upstreamList.ok) {
              const data = (await upstreamList.json()) as {
                shortlinks?: Array<Record<string, unknown>>;
              };
              const owned = filterShortlinksForUser(
                (Array.isArray(data.shortlinks) ? data.shortlinks : []) as Array<
                  { slug: string } & Record<string, unknown>
                >,
                { sub: callerSub, email: callerEmail || '' }
              );
              const matched = findExistingShortlinkForTokUrl(
                owned,
                normalizedTargetUrl,
                explicitCustomSlug
              );
              if (matched) {
                const matchedSlug = String(matched.slug || '');
                const cleanMatch: WorkerShortlinkItem = {
                  slug: matchedSlug,
                  targetUrl: resolveCandidateTargetUrl(matched) || normalizedTargetUrl,
                  title:
                    typeof matched.title === 'string' && matched.title.trim()
                      ? matched.title
                      : parsedUrl.hostname,
                  clicks: Number(matched.clicks || 0),
                  createdAt: String(
                    matched.createdAt || matched.created_at || new Date().toISOString()
                  ),
                  shortUrl: resolveCandidateShortUrl(matched),
                };
                await persistTokIndex(cleanMatch);
                return jsonRes(
                  { shortlink: cleanMatch, source: 'service-binding', deduplicated: true },
                  200
                );
              }
            }
          } catch {
            // Proceed to mint if upstream lookup unavailable
          }
        }
      }

      let slug = explicitCustomSlug || `vz-${randomHex(3)}`;
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : parsedUrl.hostname;
      const nowIso = new Date().toISOString();
      let shortUrl = `https://imy.li/s/${slug}`;
      let source = 'd1-binding';

      // 1. Try upstream VZMAIL_SERVICE with forwarded Auth0 Bearer + verified SSO identity headers
      if (env.VZMAIL_SERVICE) {
        try {
          const svcHeaders = new Headers(buildForwardedServiceHeaders(request));
          svcHeaders.set('Content-Type', 'application/json');
          svcHeaders.set('Accept', 'application/json');
          svcHeaders.set('Origin', 'https://desk.vz.gay');
          svcHeaders.set('Referer', 'https://desk.vz.gay/');
          svcHeaders.set('X-VZ-SSO-Sub', callerSub);
          if (callerEmail) {
            svcHeaders.set('X-VZ-SSO-Email', callerEmail);
            svcHeaders.set('X-VZ-Actor-Email', callerEmail);
          }
          if (auth.rawToken) {
            svcHeaders.set('Authorization', `Bearer ${auth.rawToken}`);
          }
          const upstream = await env.VZMAIL_SERVICE.fetch(
            new Request('https://links.vz.gay/api/links/shortlinks', {
              method: 'POST',
              headers: svcHeaders,
              body: JSON.stringify({
                url: normalizedTargetUrl,
                targetUrl: normalizedTargetUrl,
                slug,
                customSlug: slug,
                title,
                ownerSub: callerSub,
                ownerEmail: callerEmail,
              }),
            })
          );
          if (upstream.ok) {
            source = 'service-binding';
            try {
              const data = (await upstream.json()) as {
                slug?: string;
                shortUrl?: string;
                shortlink?: { slug?: string; shortUrl?: string };
              };
              const upstreamSlug = data.shortlink?.slug || data.slug;
              const upstreamShortUrl = data.shortlink?.shortUrl || data.shortUrl;
              if (typeof upstreamSlug === 'string' && upstreamSlug.trim()) {
                slug = sanitizeSlug(upstreamSlug) || slug;
              }
              if (typeof upstreamShortUrl === 'string' && upstreamShortUrl.startsWith('https://')) {
                shortUrl = upstreamShortUrl;
              } else {
                shortUrl = `https://imy.li/s/${slug}`;
              }
            } catch {
              // Keep locally computed slug & shortUrl if upstream body is empty
            }
          }
        } catch {
          // Cross-client Auth0 rejection or service unavailability -> fall through to direct KV/D1 write
        }
      }

      // 2. Always ensure redirect works on imy.li/s/:slug via LINKS_KV and record ownership in LINKS_DB if supported
      if (source !== 'service-binding' && env.LINKS_KV) {
        try {
          await env.LINKS_KV.put(slug, normalizedTargetUrl);
          source = 'd1-binding';
        } catch {
          // Ignore KV write failure
        }
      }

      if (source !== 'service-binding' && env.LINKS_DB) {
        try {
          const pragma = await env.LINKS_DB.prepare(`PRAGMA table_info(shortlinks)`).all<{ name: string }>();
          const colNames = new Set((pragma.results || []).map((c) => c.name.toLowerCase()));
          const ownerCol = pickOwnerColumnFromPragma(pragma.results || []);
          if (ownerCol && colNames.has('slug') && colNames.has('target_url')) {
            const ownerVal = ownerCol.matchBy === 'sub' ? callerSub : callerEmail;
            if (colNames.has('title') && colNames.has('created_at')) {
              await env.LINKS_DB.prepare(
                `INSERT OR REPLACE INTO shortlinks (slug, target_url, title, clicks, created_at, ${ownerCol.column})
                 VALUES (?, ?, ?, 0, ?, ?)`
              )
                .bind(slug, normalizedTargetUrl, title, nowIso, ownerVal)
                .run();
            } else {
              await env.LINKS_DB.prepare(
                `INSERT OR REPLACE INTO shortlinks (slug, target_url, ${ownerCol.column})
                 VALUES (?, ?, ?)`
              )
                .bind(slug, normalizedTargetUrl, ownerVal)
                .run();
            }
          }
        } catch {
          // Optional D1 insert — never fail if existing table has custom constraints
        }
      }

      const createdItem: WorkerShortlinkItem = {
        slug,
        targetUrl: normalizedTargetUrl,
        title,
        clicks: 0,
        createdAt: nowIso,
        shortUrl,
      };

      // 3. Persist in per-user DESK_KV index so the caller always sees links they created from VZ Desk
      if (env.DESK_KV) {
        try {
          const kvKey = `user_links:${callerSub}`;
          const existingRaw = await env.DESK_KV.get(kvKey, 'text');
          const existingList =
            typeof existingRaw === 'string' && existingRaw
              ? (JSON.parse(existingRaw) as WorkerShortlinkItem[])
              : [];
          const nextList = [createdItem, ...existingList.filter((i) => i.slug !== slug)].slice(0, 100);
          await env.DESK_KV.put(kvKey, JSON.stringify(nextList));
        } catch {
          // Ignore KV index error
        }
        // Populate O(1) tok_* dedup index when no explicit customSlug (or if index not yet set)
        if (tokIndexKvKey && (!explicitCustomSlug || !(await env.DESK_KV.get(tokIndexKvKey, 'text')))) {
          await persistTokIndex(createdItem);
        }
      }

      return jsonRes({ shortlink: createdItem, source, deduplicated: false }, 201);
    }

    if (pathname === '/api/ecosystem/files' && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      const { user, rawToken } = auth;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO token required to sync VZ Files.');
      }

      if (env.FILES_DB) {
        try {
          const rows = await env.FILES_DB.prepare(
            `SELECT hash, name, size, url, source_type, profile_label, created_at
             FROM user_transfer_history
             WHERE sub = ? AND deleted_at IS NULL
             ORDER BY created_at DESC LIMIT 50`
          )
            .bind(user.sub)
            .all<Record<string, unknown>>();
          return jsonRes({
            service: 'files',
            source: 'd1-binding',
            liveHost: 'files.vz.gay',
            synced: true,
            items: rows.results.map((f) => ({
              hash: String(f.hash || ''),
              name: String(f.name || 'Untitled File'),
              size: Number(f.size || 0),
              url: String(f.url || 'https://files.vz.gay'),
              sourceType: String(f.source_type || 'vzfiles'),
              profileLabel: typeof f.profile_label === 'string' ? f.profile_label : undefined,
              createdAt: String(f.created_at || new Date().toISOString()),
            })),
          });
        } catch {
          // Fall through to HTTPS API proxy
        }
      }

      if (rawToken) {
        try {
          const origin = env.FILES_ORIGIN || 'https://files.vz.gay';
          const upstream = await fetch(`${origin}/api/history`, {
            headers: { Authorization: `Bearer ${rawToken}`, Accept: 'application/json' },
          });
          if (upstream.ok) {
            const payload = (await upstream.json()) as { items?: unknown[] };
            return jsonRes({
              service: 'files',
              source: 'api-proxy',
              liveHost: 'files.vz.gay',
              synced: true,
              items: payload.items || [],
            });
          }
        } catch {
          // Fall through
        }
      }
      return jsonRes({ service: 'files', source: 'api-proxy', liveHost: 'files.vz.gay', synced: false, items: [] });
    }

    if (pathname.startsWith('/api/ecosystem/mail')) {
      const auth = await verifyAuth0Bearer(request, env);
      if (!auth.authenticated || !auth.user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO token required to access VZ Mail.');
      }
      const callerSub = auth.user.sub;
      const callerEmail = getTrustedAuthEmail(auth.user);
      const callerName = auth.user.name || callerEmail || 'Pengguna VZ Desk';

      // GET /api/ecosystem/mail — strictly scoped to caller
      if (request.method === 'GET') {
        let kvPackets: Array<{
          id: string;
          from: string;
          to: string;
          subject: string;
          snippet: string;
          receivedAt: string;
          ttlHours: number;
        }> = [];
        if (env.DESK_KV) {
          try {
            const raw = await env.DESK_KV.get(`user_mail:${callerSub}`, 'text');
            if (typeof raw === 'string' && raw) {
              const parsed = JSON.parse(raw);
              if (Array.isArray(parsed)) kvPackets = parsed;
            }
          } catch {
            // ignore
          }
        }

        if (env.VZMAIL_SERVICE) {
          try {
            const svcHeaders = new Headers(buildForwardedServiceHeaders(request));
            svcHeaders.set('X-VZ-SSO-Sub', callerSub);
            if (callerEmail) svcHeaders.set('X-VZ-SSO-Email', callerEmail);
            const targetPath = pathname.replace('/api/ecosystem/mail', '/api/mail');
            const upstream = await env.VZMAIL_SERVICE.fetch(
              new Request(`https://mail.vz.gay${targetPath}${url.search}`, {
                method: 'GET',
                headers: svcHeaders,
              })
            );
            if (upstream.ok) {
              const payload = (await upstream.json()) as { items?: Array<Record<string, unknown>> };
              const rawItems = Array.isArray(payload.items) ? payload.items : [];
              const filtered = filterMailPacketsForUser(
                rawItems as Array<{ id: string; from: string; to: string; subject: string } & Record<string, unknown>>,
                { sub: callerSub, email: callerEmail || '' }
              );
              return jsonRes({
                service: 'mail',
                source: 'service-binding',
                liveHost: 'mail.vz.gay',
                synced: true,
                items: [...kvPackets, ...filtered].slice(0, 50),
              });
            }
          } catch {
            // Fall through to KV transit store
          }
        }

        return jsonRes({
          service: 'mail',
          source: 'service-binding',
          liveHost: 'mail.vz.gay',
          synced: true,
          note: 'Kotak transit VZ Mail (72 jam) difilter khusus untuk akun Galbay SSO Anda.',
          items: kvPackets,
        });
      }

      // POST /api/ecosystem/mail/send — try VZMAIL_SERVICE, fallback cleanly to Brevo API v3 relay
      if (pathname === '/api/ecosystem/mail/send' && request.method === 'POST') {
        let body: { to?: string; subject?: string; text?: string };
        try {
          body = (await request.json()) as { to?: string; subject?: string; text?: string };
        } catch {
          return jsonRes({ error: 'Payload email tidak valid.' }, 400);
        }
        const to = typeof body.to === 'string' ? body.to.trim() : '';
        const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 140) : '';
        const text = typeof body.text === 'string' ? body.text.trim().slice(0, 8000) : '';
        if (!isValidEmailFormat(to) || !subject || !text) {
          return jsonRes({ error: 'Alamat tujuan yang valid, subjek, dan isi pesan wajib diisi.' }, 400);
        }

        let deliveredVia: 'service-binding' | 'brevo-relay' | null = null;
        const attemptErrors: string[] = [];
        if (env.VZMAIL_SERVICE) {
          for (const candidatePath of ['/api/mail/send', '/api/send', '/api/emails/send', '/api/messages/send']) {
            try {
              const svcHeaders = new Headers(buildForwardedServiceHeaders(request));
              svcHeaders.set('Content-Type', 'application/json');
              svcHeaders.set('X-VZ-SSO-Sub', callerSub);
              if (callerEmail) svcHeaders.set('X-VZ-SSO-Email', callerEmail);
              const upstream = await env.VZMAIL_SERVICE.fetch(
                new Request(`https://mail.vz.gay${candidatePath}`, {
                  method: 'POST',
                  headers: svcHeaders,
                  body: JSON.stringify({
                    to,
                    subject,
                    text,
                    body: text,
                    html: `<p>${text.replace(/</g, '&lt;').replace(/\n/g, '<br/>')}</p>`,
                    from: callerEmail || env.BREVO_SENDER_EMAIL || 'noreply@imy.li',
                  }),
                })
              );
              if (upstream.ok) {
                deliveredVia = 'service-binding';
                break;
              }
              attemptErrors.push(`${candidatePath}:${upstream.status}`);
            } catch {
              attemptErrors.push(`${candidatePath}:err`);
            }
          }
        }

        // Cross-client Auth0 fallback: relay directly through Brevo API v3 if configured
        const brevoKey = (env.BREVO_API_KEY || '').trim();
        if (!deliveredVia && brevoKey) {
          try {
            const senderEmail = (env.BREVO_SENDER_EMAIL || 'noreply@imy.li').trim();
            const senderName = (env.BREVO_SENDER_NAME || `${callerName} via VZ Mail`).trim();
            const brevoRes = await fetch('https://api.brevo.com/v3/smtp/email', {
              method: 'POST',
              headers: {
                'api-key': brevoKey,
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify({
                sender: { name: senderName, email: senderEmail },
                ...(callerEmail ? { replyTo: { email: callerEmail, name: callerName } } : {}),
                to: [{ email: to }],
                subject,
                textContent: `${text}\n\n---\nDikirim melalui VZ Desk · VZ Mail (mail.vz.gay) oleh ${callerName}${callerEmail ? ` (${callerEmail})` : ''}.`,
              }),
            });
            if (brevoRes.ok) {
              deliveredVia = 'brevo-relay';
            } else {
              attemptErrors.push(`brevo:${brevoRes.status}`);
            }
          } catch {
            attemptErrors.push('brevo:err');
          }
        }

        if (!deliveredVia) {
          return jsonRes(
            {
              error:
                'Gagal mengirim VZ Mail. Layanan vzmail menolak token lintas aplikasi dan secret BREVO_API_KEY belum aktif/valid pada Worker vzdesk.',
              diagnostics: attemptErrors.slice(0, 6),
            },
            502
          );
        }

        const packet = {
          id: `pkt-${randomHex(4)}`,
          from: callerEmail || 'noreply@vz.gay',
          to,
          subject,
          snippet: text.slice(0, 220),
          receivedAt: new Date().toISOString(),
          ttlHours: 72,
        };

        if (env.DESK_KV) {
          try {
            const kvKey = `user_mail:${callerSub}`;
            const raw = await env.DESK_KV.get(kvKey, 'text');
            const prev = typeof raw === 'string' && raw ? (JSON.parse(raw) as Array<typeof packet>) : [];
            await env.DESK_KV.put(kvKey, JSON.stringify([packet, ...prev].slice(0, 40)), {
              expirationTtl: 60 * 60 * 72,
            });
          } catch {
            // Ignore KV cache error
          }
        }

        return jsonRes({ queued: true, via: deliveredVia, packet }, 201);
      }

      return jsonRes({ error: 'Metode VZ Mail tidak didukung.' }, 405);
    }

    // 6b. Zero-Knowledge Cloud .anf Vault Backup (Routed to dedicated DB_ANF `vz_anf_db` with Master DB fallback)
    if (pathname === '/api/vault/backups' && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      if (!auth.authenticated || !auth.user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO token required to list cloud .anf backups.');
      }
      const byId = new Map<string, CloudAnfBackupItem>();
      const anfTargets = await getReadyReadTargets(resolveServiceReadDbs(env, 'anf'));
      for (const target of anfTargets) {
        try {
          const rows = await target.db
            .prepare(
              `SELECT id, payload_json, created_at FROM anf_cloud_backups
               WHERE owner_sub = ?
               ORDER BY created_at DESC LIMIT 20`
            )
            .bind(auth.user.sub)
            .all<{ id: string; payload_json: string; created_at: string }>();
          for (const r of rows.results || []) {
            if (byId.has(r.id)) continue;
            try {
              const p = JSON.parse(r.payload_json) as {
                fileName: string;
                vzDocType: DeskDocType;
                vzDocTitle: string;
                mode: 'standard' | 'polyglot';
                sizeBytes: number;
                createdAt: string;
              };
              byId.set(r.id, {
                id: r.id,
                fileName: p.fileName,
                vzDocType: p.vzDocType,
                vzDocTitle: p.vzDocTitle,
                mode: p.mode || 'standard',
                sizeBytes: Number(p.sizeBytes || 0),
                createdAt: p.createdAt || r.created_at,
              });
            } catch {
              // skip malformed
            }
          }
        } catch {
          // try legacy Master documents table fallback
        }
        if (target.bindingName === 'DESK_DB') {
          try {
            const legacyRows = await target.db
              .prepare(
                `SELECT id, payload_json, created_at FROM documents
                 WHERE type = 'anf_cloud_backup' AND owner_sub = ?
                 ORDER BY created_at DESC LIMIT 20`
              )
              .bind(auth.user.sub)
              .all<{ id: string; payload_json: string; created_at: string }>();
            for (const r of legacyRows.results || []) {
              if (byId.has(r.id)) continue;
              try {
                const p = JSON.parse(r.payload_json) as {
                  fileName: string;
                  vzDocType: DeskDocType;
                  vzDocTitle: string;
                  mode: 'standard' | 'polyglot';
                  sizeBytes: number;
                  createdAt: string;
                };
                byId.set(r.id, {
                  id: r.id,
                  fileName: p.fileName,
                  vzDocType: p.vzDocType,
                  vzDocTitle: p.vzDocTitle,
                  mode: p.mode || 'standard',
                  sizeBytes: Number(p.sizeBytes || 0),
                  createdAt: p.createdAt || r.created_at,
                });
              } catch {
                // skip malformed
              }
            }
          } catch {
            // ignore
          }
        }
      }
      const backups = Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const usedBytes = backups.reduce((sum, b) => sum + b.sizeBytes, 0);
      return jsonRes({
        backups,
        quota: {
          usedCount: backups.length,
          maxItems: ANF_CLOUD_BACKUP_MAX_ITEMS,
          usedBytes,
          maxTotalBytes: ANF_CLOUD_BACKUP_MAX_TOTAL_BYTES,
          maxPerFileBytes: ANF_CLOUD_BACKUP_MAX_BYTES,
        },
      });
    }

    if (pathname === '/api/vault/backups' && request.method === 'POST') {
      const auth = await verifyAuth0Bearer(request, env);
      if (!auth.authenticated || !auth.user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO token required to store cloud .anf backup.');
      }
      const anfWriteTarget = await getReadyServiceWriteDb(env, 'anf');
      if (!anfWriteTarget) {
        return jsonRes({ error: 'Penyimpanan cloud D1 belum tersedia.' }, 503);
      }
      const parsedBody = await readBoundedJson<{ anfBase64?: string; fileName?: string }>(
        request,
        3_000_000
      );
      if (!parsedBody.ok) {
        return jsonRes({ error: parsedBody.error }, parsedBody.status);
      }
      const b64 = typeof parsedBody.data.anfBase64 === 'string' ? parsedBody.data.anfBase64.trim() : '';
      if (!b64) {
        return jsonRes({ error: 'Payload berkas .anf terenkripsi wajib disertakan.' }, 400);
      }

      let bytes: Uint8Array;
      try {
        bytes = decodeAnfBase64ToBytes(b64);
      } catch {
        return jsonRes({ error: 'Encoding base64 .anf tidak valid.' }, 400);
      }

      const validation = validateDeskGeneratedAnfForCloudBackup(bytes, ANF_CLOUD_BACKUP_MAX_BYTES);
      if (!validation.ok) {
        return jsonRes({ error: validation.error }, 400);
      }

      const anfQuotaTargets = await getReadyReadTargets(resolveServiceReadDbs(env, 'anf'));
      const seenBackupSizes = new Map<string, number>();
      for (const t of anfQuotaTargets) {
        try {
          const rows = await t.db
            .prepare(`SELECT id, size_bytes FROM anf_cloud_backups WHERE owner_sub = ?`)
            .bind(auth.user.sub)
            .all<{ id: string; size_bytes: number }>();
          for (const r of rows.results || []) {
            if (r.id && !seenBackupSizes.has(r.id)) {
              seenBackupSizes.set(r.id, Number(r.size_bytes || 0));
            }
          }
        } catch {
          // continue
        }
        if (t.bindingName === 'DESK_DB') {
          try {
            const legacyRows = await t.db
              .prepare(
                `SELECT id, payload_json FROM documents WHERE type = 'anf_cloud_backup' AND owner_sub = ?`
              )
              .bind(auth.user.sub)
              .all<{ id: string; payload_json: string }>();
            for (const lr of legacyRows.results || []) {
              if (!lr.id || seenBackupSizes.has(lr.id)) continue;
              let sz = 0;
              try {
                const parsed = JSON.parse(lr.payload_json) as { sizeBytes?: number };
                sz = Number(parsed.sizeBytes || 0);
              } catch {
                sz = 0;
              }
              seenBackupSizes.set(lr.id, sz);
            }
          } catch {
            // continue
          }
        }
      }

      const existingCount = seenBackupSizes.size;
      const existingBytes = Array.from(seenBackupSizes.values()).reduce((sum, sz) => sum + sz, 0);

      if (existingCount >= ANF_CLOUD_BACKUP_MAX_ITEMS) {
        return jsonRes(
          { error: `Batas maksimal ${ANF_CLOUD_BACKUP_MAX_ITEMS} cadangan cloud .anf tercapai. Hapus cadangan lama atau unduh ke perangkat lokal.` },
          429
        );
      }
      if (existingBytes + validation.sizeBytes > ANF_CLOUD_BACKUP_MAX_TOTAL_BYTES) {
        return jsonRes(
          { error: 'Kuota total cadangan cloud .anf (10 MB per akun) penuh. Unduh .anf ke perangkat lokal.' },
          413
        );
      }

      const id = `anfb-${randomHex(6)}`;
      const nowIso = new Date().toISOString();
      const rawName = typeof parsedBody.data.fileName === 'string' && parsedBody.data.fileName.trim()
        ? parsedBody.data.fileName.trim().slice(0, 120)
        : validation.info.fileName.endsWith('.anf')
        ? validation.info.fileName
        : `${validation.info.fileName}.anf`;

      const recordPayload = {
        id,
        fileName: rawName,
        vzDocType: validation.info.vzDocType,
        vzDocTitle: validation.info.vzDocTitle || rawName,
        mode: validation.info.mode,
        sizeBytes: validation.sizeBytes,
        createdAt: nowIso,
        anfBase64: b64,
      };

      await anfWriteTarget.db
        .prepare(
          `INSERT INTO anf_cloud_backups (
            id, owner_sub, owner_name, owner_email, title, payload_json, size_bytes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          auth.user.sub,
          auth.user.name || 'Pengguna SSO',
          getTrustedAuthEmail(auth.user),
          recordPayload.vzDocTitle,
          JSON.stringify(recordPayload),
          recordPayload.sizeBytes,
          nowIso,
          nowIso
        )
        .run();

      const item: CloudAnfBackupItem = {
        id,
        fileName: recordPayload.fileName,
        vzDocType: recordPayload.vzDocType,
        vzDocTitle: recordPayload.vzDocTitle,
        mode: recordPayload.mode,
        sizeBytes: recordPayload.sizeBytes,
        createdAt: nowIso,
      };
      return jsonRes({ backup: item }, 201);
    }

    const vaultBackupItemMatch = pathname.match(/^\/api\/vault\/backups\/([a-zA-Z0-9_-]{4,64})(\/download)?$/);
    if (vaultBackupItemMatch) {
      const auth = await verifyAuth0Bearer(request, env);
      if (!auth.authenticated || !auth.user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO token required.');
      }
      const anfTargets = await getReadyReadTargets(resolveServiceReadDbs(env, 'anf'));
      if (anfTargets.length === 0) {
        return jsonRes({ error: 'Penyimpanan cloud D1 belum tersedia.' }, 503);
      }
      const backupId = vaultBackupItemMatch[1];
      const isDownload = Boolean(vaultBackupItemMatch[2]);

      if (isDownload && request.method === 'GET') {
        let rawPayload: string | null = null;
        for (const target of anfTargets) {
          const row = await target.db
            .prepare(`SELECT payload_json FROM anf_cloud_backups WHERE id = ? AND owner_sub = ?`)
            .bind(backupId, auth.user.sub)
            .first<{ payload_json: string }>()
            .catch(() => null);
          if (row?.payload_json) {
            rawPayload = row.payload_json;
            break;
          }
          if (target.bindingName === 'DESK_DB') {
            const legacyRow = await target.db
              .prepare(
                `SELECT payload_json FROM documents
                 WHERE id = ? AND type = 'anf_cloud_backup' AND owner_sub = ?`
              )
              .bind(backupId, auth.user.sub)
              .first<{ payload_json: string }>()
              .catch(() => null);
            if (legacyRow?.payload_json) {
              rawPayload = legacyRow.payload_json;
              break;
            }
          }
        }
        if (!rawPayload) return jsonRes({ error: 'Cadangan .anf tidak ditemukan.' }, 404);
        const p = JSON.parse(rawPayload) as {
          id: string;
          fileName: string;
          vzDocType: DeskDocType;
          vzDocTitle: string;
          sizeBytes: number;
          anfBase64: string;
        };
        return jsonRes({
          id: p.id,
          fileName: p.fileName,
          vzDocType: p.vzDocType,
          vzDocTitle: p.vzDocTitle,
          sizeBytes: p.sizeBytes,
          anfBase64: p.anfBase64,
        });
      }

      if (!isDownload && request.method === 'DELETE') {
        let deleted = false;
        for (const target of anfTargets) {
          const existing = await target.db
            .prepare(`SELECT id FROM anf_cloud_backups WHERE id = ? AND owner_sub = ?`)
            .bind(backupId, auth.user.sub)
            .first<{ id: string }>()
            .catch(() => null);
          if (existing) {
            await target.db
              .prepare(`DELETE FROM anf_cloud_backups WHERE id = ? AND owner_sub = ?`)
              .bind(backupId, auth.user.sub)
              .run();
            deleted = true;
          }
          if (target.bindingName === 'DESK_DB') {
            const legacy = await target.db
              .prepare(`SELECT id FROM documents WHERE id = ? AND type = 'anf_cloud_backup' AND owner_sub = ?`)
              .bind(backupId, auth.user.sub)
              .first<{ id: string }>()
              .catch(() => null);
            if (legacy) {
              await target.db
                .prepare(`DELETE FROM documents WHERE id = ? AND type = 'anf_cloud_backup' AND owner_sub = ?`)
                .bind(backupId, auth.user.sub)
                .run();
              deleted = true;
            }
          }
        }
        if (!deleted) return jsonRes({ error: 'Cadangan .anf tidak ditemukan.' }, 404);
        return jsonRes({ deleted: true, id: backupId });
      }
    }

    // 6b-2. Dedicated VZ Cite Library Persistence (DB_CITE `vz_cite_db` with Master DB fallback)
    if (pathname === '/api/cite/library' && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      if (!auth.authenticated || !auth.user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO token required to access VZ Cite library.');
      }
      const library = await loadUserCiteLibrary(env, auth.user.sub);
      return jsonRes({ library });
    }

    if (pathname === '/api/cite/library' && request.method === 'PUT') {
      const auth = await verifyAuth0Bearer(request, env);
      if (!auth.authenticated || !auth.user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO token required to save VZ Cite library.');
      }
      const parsedBody = await readBoundedJson<{
        name?: string;
        defaultStyle?: string;
        items?: unknown[];
      }>(request, 2_000_000);
      if (!parsedBody.ok) {
        return jsonRes({ error: parsedBody.error }, parsedBody.status);
      }
      const saved = await saveUserCiteLibrary(env, {
        ownerSub: auth.user.sub,
        ownerEmail: getTrustedAuthEmail(auth.user) || '',
        name: parsedBody.data.name,
        defaultStyle: parsedBody.data.defaultStyle as never,
        items: Array.isArray(parsedBody.data.items) ? (parsedBody.data.items as never) : [],
      });
      if (!saved) {
        return jsonRes({ error: 'Database VZ Cite belum tersedia.' }, 503);
      }
      return jsonRes({ library: saved });
    }

    // 6b-3. Owner-Authenticated 22-D1 Topology Health Endpoint
    if (pathname === '/api/system/d1-topology' && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      if (!auth.authenticated || !auth.user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO token required.');
      }
      if (!isOwnerSsoEmail(getTrustedAuthEmail(auth.user), env.ADMIN_OWNER_EMAIL)) {
        return jsonRes({ error: 'Forbidden — Owner SSO access required.' }, 403);
      }
      return jsonRes(buildD1TopologySummary(env), 200, {
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      });
    }

    // 6c. Cloudflare R2 Workspace Assets (/api/assets) & Custom Fonts (/api/fonts)
    // Writes real binary payloads to env.DESK_R2 (`vz-desk-assets`) and indexes lightweight metadata
    // in dedicated `workspace_r2_objects` D1 table (auto-created) + `DESK_KV` fallback.
    if (pathname.startsWith('/api/assets/file/') && request.method === 'GET') {
      const assetId = pathname.slice('/api/assets/file/'.length).trim();
      if (!ASSET_OBJECT_ID_PATTERN.test(assetId)) {
        return jsonRes({ error: 'ID aset tidak valid.' }, 400);
      }
      let meta: WorkspaceAssetItem | null = await loadWorkspaceR2ObjectById<WorkspaceAssetItem>(
        env,
        assetId,
        'asset'
      );
      if (!meta && env.DESK_KV) {
        try {
          const raw = await env.DESK_KV.get(`r2asset:${assetId}`, 'text');
          if (typeof raw === 'string' && raw) meta = JSON.parse(raw) as WorkspaceAssetItem;
        } catch {
          // ignore
        }
      }
      if (!meta || meta.trashedAt || !meta.r2Key) {
        return jsonRes({ error: 'Aset tidak ditemukan.' }, 404);
      }
      if (!env.DESK_R2) {
        return jsonRes({ error: 'Bucket R2 DESK_R2 belum terpasang pada Worker.' }, 503);
      }
      const obj = await env.DESK_R2.get(meta.r2Key);
      if (!obj) {
        return jsonRes({ error: 'Objek biner aset tidak ditemukan di bucket R2.' }, 404);
      }
      const body = await obj.arrayBuffer();
      const headers = new Headers({
        'Content-Type': meta.mimeType || obj.httpMetadata?.contentType || 'application/octet-stream',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      });
      if (meta.format === 'svg' || meta.mimeType === 'image/svg+xml') {
        headers.set('Content-Security-Policy', "sandbox; default-src 'none'");
      }
      return new Response(body, { status: 200, headers });
    }

    if (pathname === '/api/assets' && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      if (!auth.authenticated || !auth.user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO token required to list workspace assets.');
      }
      const allAssets: WorkspaceAssetItem[] = await listWorkspaceR2ObjectsByOwner<WorkspaceAssetItem>(
        env,
        auth.user.sub,
        'asset',
        120
      );
      if (allAssets.length === 0 && env.DESK_KV) {
        try {
          const ownerHash = (await sha256Hex(auth.user.sub)).slice(0, 16);
          const listed = await env.DESK_KV.list({ prefix: `r2asset_idx:${ownerHash}:`, limit: 120 });
          const vals = await Promise.all(listed.keys.map((k) => env.DESK_KV!.get(k.name, 'text')));
          for (const v of vals) {
            if (typeof v === 'string' && v) {
              try {
                allAssets.push(JSON.parse(v) as WorkspaceAssetItem);
              } catch {
                // skip
              }
            }
          }
        } catch {
          // ignore
        }
      }
      const assets = allAssets.filter((a) => !a.trashedAt);
      const trashedAssets = allAssets.filter((a) => Boolean(a.trashedAt));
      const totalBytes = assets.reduce((sum, a) => sum + Number(a.sizeBytes || 0), 0);
      return jsonRes({
        assets,
        trashedAssets,
        totalBytes,
        r2Configured: Boolean(env.DESK_R2),
      });
    }

    if (pathname === '/api/assets' && request.method === 'POST') {
      const auth = await verifyAuth0Bearer(request, env);
      if (!auth.authenticated || !auth.user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO token required to upload workspace assets.');
      }
      const activeBan = await getActiveBanForWorkerUser(env, auth.user);
      if (activeBan) {
        return jsonRes({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` }, 403);
      }
      if (!env.DESK_R2) {
        return jsonRes({ error: 'Bucket R2 DESK_R2 (vz-desk-assets) belum aktif pada Worker.' }, 503);
      }
      const parsedBody = await readBoundedJson<{
        fileName?: string;
        mimeType?: string;
        base64?: string;
        originalSha256?: string;
        originalSizeBytes?: number;
        originalFormat?: string;
        compressedSavingsPercent?: number;
        codecLabel?: string;
        width?: number;
        height?: number;
        targetDocumentId?: string;
        shareToken?: string;
      }>(request, 7_500_000);
      if (!parsedBody.ok) {
        return jsonRes({ error: parsedBody.error }, parsedBody.status);
      }
      const payload = parsedBody.data;

      // Collaborative owner-quota attribution (Google Docs model):
      // Authenticated SSO collaborators uploading media into a shared document consume the document owner's R2 quota.
      let effectiveOwnerSub = auth.user.sub;
      let attributedToOwner = false;
      let storageOwnerName: string | undefined;

      if (typeof payload.targetDocumentId === 'string' && payload.targetDocumentId.trim()) {
        const targetDocId = payload.targetDocumentId.trim();
        if (!ID_PATTERN.test(targetDocId)) {
          return jsonRes({ error: 'ID dokumen tujuan unggahan media tidak valid.' }, 400);
        }
        const targetDoc = await loadDocumentById(env, targetDocId);
        if (!targetDoc || targetDoc.deletedAt) {
          return jsonRes({ error: 'Dokumen tujuan unggahan media tidak ditemukan.' }, 404);
        }
        const shareToken = typeof payload.shareToken === 'string' ? payload.shareToken.trim() : '';
        const [allDocs, buckets] = await Promise.all([loadAllDocuments(env), loadAllSharedBuckets(env)]);
        const canWriteViaSso = canUserWriteDoc(targetDoc, auth.user, allDocs, env, buckets);
        const canWriteViaUnlisted =
          Boolean(shareToken) &&
          ((targetDoc.sharing.visibility === 'unlisted' &&
            targetDoc.sharing.unlistedToken === shareToken &&
            resolveUnlistedRole(targetDoc.sharing) === 'editor') ||
            findChannelByShareToken(targetDoc, shareToken)?.policy.linkRole === 'post');
        if (!canWriteViaSso && !canWriteViaUnlisted) {
          return jsonRes(
            {
              error:
                'Forbidden — Anda tidak memiliki izin Editor pada dokumen tujuan untuk mengunggah media.',
            },
            403
          );
        }
        if (targetDoc.ownerSub) {
          effectiveOwnerSub = targetDoc.ownerSub;
          attributedToOwner = effectiveOwnerSub !== auth.user.sub;
          storageOwnerName = targetDoc.ownerName || undefined;
        }
      }

      const bytes = decodeBase64ToUint8Array(payload.base64 || '', 5 * 1024 * 1024);
      if (!bytes) {
        return jsonRes({ error: 'Payload gambar tidak valid atau melebihi batas 5 MB.' }, 400);
      }
      const rawFileName = String(payload.fileName || 'image.webp');
      const check = detectAndValidateImageBinary(rawFileName, String(payload.mimeType || ''), bytes);
      if (!check.valid || !check.format || !check.mimeType) {
        return jsonRes({ error: check.error || 'Berkas aset gambar tidak valid.' }, 400);
      }

      const sha256 = await sha256HexBytes(bytes);
      const rawSha =
        typeof payload.originalSha256 === 'string' && /^[a-f0-9]{64}$/i.test(payload.originalSha256)
          ? payload.originalSha256.toLowerCase()
          : sha256;
      const ownerHash = (await sha256Hex(effectiveOwnerSub)).slice(0, 16);

      const existingAll: WorkspaceAssetItem[] = await listWorkspaceR2ObjectsByOwner<WorkspaceAssetItem>(
        env,
        effectiveOwnerSub,
        'asset',
        120
      );
      if (existingAll.length === 0 && env.DESK_KV) {
        try {
          const listed = await env.DESK_KV.list({ prefix: `r2asset_idx:${ownerHash}:`, limit: 120 });
          const vals = await Promise.all(listed.keys.map((k) => env.DESK_KV!.get(k.name, 'text')));
          for (const v of vals) {
            if (typeof v === 'string' && v) {
              try {
                existingAll.push(JSON.parse(v) as WorkspaceAssetItem);
              } catch {
                // skip
              }
            }
          }
        } catch {
          // ignore
        }
      }

      const activeExisting = existingAll.filter((a) => !a.trashedAt);
      const identicalActive = activeExisting.find(
        (a) =>
          a.sha256 === sha256 ||
          a.sha256 === rawSha ||
          (Boolean(a.originalSha256) && (a.originalSha256 === sha256 || a.originalSha256 === rawSha))
      );
      if (identicalActive) {
        return jsonRes({
          status: 'reused_identical_hash',
          item: identicalActive,
          r2Stored: true,
          attributedToOwner,
          storageOwnerName,
        });
      }

      const identicalTrashed = existingAll.find(
        (a) =>
          Boolean(a.trashedAt) &&
          (a.sha256 === sha256 ||
            a.sha256 === rawSha ||
            (Boolean(a.originalSha256) && (a.originalSha256 === sha256 || a.originalSha256 === rawSha)))
      );
      if (identicalTrashed) {
        const restored: WorkspaceAssetItem = { ...identicalTrashed, trashedAt: undefined };
        const nowIso = new Date().toISOString();
        await upsertWorkspaceR2Object(env, {
          id: restored.id,
          kind: 'asset',
          ownerSub: effectiveOwnerSub,
          r2Key: restored.r2Key || '',
          payloadJson: JSON.stringify(restored),
          createdAt: restored.uploadedAt || nowIso,
          updatedAt: nowIso,
        });
        if (env.DESK_KV) {
          try {
            await env.DESK_KV.put(`r2asset:${restored.id}`, JSON.stringify(restored));
            await env.DESK_KV.put(`r2asset_idx:${ownerHash}:${restored.id}`, JSON.stringify(restored));
          } catch {
            // ignore KV error
          }
        }
        return jsonRes({
          status: 'restored_from_trash',
          item: restored,
          r2Stored: true,
          attributedToOwner,
          storageOwnerName,
        });
      }

      if (activeExisting.length >= MAX_WORKSPACE_ASSETS_PER_USER) {
        return jsonRes(
          { error: `Batas maksimal ${MAX_WORKSPACE_ASSETS_PER_USER} aset aktif tercapai.` },
          400
        );
      }

      const cleanFileName = sanitizeAssetFileName(rawFileName);
      const pathResolution = resolveUniqueAssetVirtualPath(cleanFileName, sha256, activeExisting);
      const assetId = `ast_${sha256.slice(0, 12)}_${randomHex(8)}`;
      const ext = assetExtForFormat(check.format);
      const r2Key = `users/${ownerHash}/assets/${assetId}.${ext}`;
      const remoteUrl = `/api/assets/file/${assetId}`;

      try {
        await env.DESK_R2.put(r2Key, bytes, {
          httpMetadata: {
            contentType: check.mimeType,
            cacheControl: 'public, max-age=31536000, immutable',
          },
          customMetadata: {
            ownerSub: effectiveOwnerSub,
            uploadedBySub: auth.user.sub,
            sha256,
            virtualPath: pathResolution.virtualPath,
            fileName: pathResolution.finalFileName,
          },
        });
      } catch {
        return jsonRes({ error: 'Gagal menulis objek gambar ke bucket Cloudflare R2 (DESK_R2).' }, 502);
      }

      const nowIso = new Date().toISOString();
      const origBytes =
        typeof payload.originalSizeBytes === 'number' && payload.originalSizeBytes > 0
          ? payload.originalSizeBytes
          : undefined;
      const computedSavings =
        typeof payload.compressedSavingsPercent === 'number'
          ? payload.compressedSavingsPercent
          : origBytes && origBytes > bytes.byteLength
          ? Math.max(0, Math.round((1 - bytes.byteLength / origBytes) * 100))
          : undefined;

      const entry: WorkspaceAssetItem = {
        id: assetId,
        fileName: pathResolution.finalFileName,
        virtualPath: pathResolution.virtualPath,
        mimeType: check.mimeType,
        format: check.format,
        sizeBytes: bytes.byteLength,
        sha256,
        originalSha256: rawSha !== sha256 ? rawSha : undefined,
        originalSizeBytes: origBytes,
        originalFormat: payload.originalFormat,
        compressedSavingsPercent: computedSavings,
        codecLabel: payload.codecLabel,
        dataUrl: '',
        r2Key,
        remoteUrl,
        storageBackend: 'r2',
        width: typeof payload.width === 'number' ? payload.width : undefined,
        height: typeof payload.height === 'number' ? payload.height : undefined,
        uploadedAt: nowIso,
      };

      let metadataPersisted = await upsertWorkspaceR2Object(env, {
        id: entry.id,
        kind: 'asset',
        ownerSub: effectiveOwnerSub,
        r2Key,
        payloadJson: JSON.stringify(entry),
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      if (env.DESK_KV) {
        try {
          await env.DESK_KV.put(`r2asset:${entry.id}`, JSON.stringify(entry));
          await env.DESK_KV.put(`r2asset_idx:${ownerHash}:${entry.id}`, JSON.stringify(entry));
          metadataPersisted = true;
        } catch {
          // ignore KV error if D1 succeeded
        }
      }

      if (!metadataPersisted) {
        return jsonRes(
          { error: 'Objek tersimpan di R2 namun indeks metadata D1/KV tidak tersedia pada Worker.' },
          503
        );
      }

      return jsonRes(
        {
          status: pathResolution.hadNameCollision ? 'renamed_different_hash' : 'uploaded_new',
          conflictingPath: pathResolution.conflictingPath,
          item: entry,
          r2Stored: true,
          attributedToOwner,
          storageOwnerName,
        },
        201
      );
    }

    if (pathname.startsWith('/api/assets/') && !pathname.startsWith('/api/assets/file/')) {
      const auth = await verifyAuth0Bearer(request, env);
      if (!auth.authenticated || !auth.user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO token required to manage workspace assets.');
      }
      const rest = pathname.slice('/api/assets/'.length);
      const isRestore = rest.endsWith('/restore') && request.method === 'POST';
      const assetId = isRestore ? rest.slice(0, -'/restore'.length) : rest;
      if (!ASSET_OBJECT_ID_PATTERN.test(assetId)) {
        return jsonRes({ error: 'ID aset tidak valid.' }, 400);
      }

      const ownerHash = (await sha256Hex(auth.user.sub)).slice(0, 16);
      let meta: WorkspaceAssetItem | null = await loadWorkspaceR2ObjectById<WorkspaceAssetItem>(
        env,
        assetId,
        'asset',
        auth.user.sub
      );
      if (!meta && env.DESK_KV) {
        try {
          const rawKv = await env.DESK_KV.get(`r2asset_idx:${ownerHash}:${assetId}`);
          if (typeof rawKv === 'string' && rawKv) {
            meta = JSON.parse(rawKv) as WorkspaceAssetItem;
          }
        } catch {
          // ignore malformed KV entry
        }
      }
      if (!meta) {
        return jsonRes({ error: 'Aset tidak ditemukan atau bukan milik akun Anda.' }, 404);
      }

      if (isRestore) {
        const restored: WorkspaceAssetItem = { ...meta, trashedAt: undefined };
        const nowIso = new Date().toISOString();
        await upsertWorkspaceR2Object(env, {
          id: assetId,
          kind: 'asset',
          ownerSub: auth.user.sub,
          r2Key: restored.r2Key || '',
          payloadJson: JSON.stringify(restored),
          createdAt: restored.uploadedAt || nowIso,
          updatedAt: nowIso,
        });
        if (env.DESK_KV) {
          try {
            await env.DESK_KV.put(`r2asset:${assetId}`, JSON.stringify(restored));
            await env.DESK_KV.put(`r2asset_idx:${ownerHash}:${assetId}`, JSON.stringify(restored));
          } catch {
            // ignore
          }
        }
        return jsonRes({ restored: true, item: restored });
      }

      if (request.method === 'DELETE') {
        const permanent = url.searchParams.get('permanent') === 'true';
        if (permanent) {
          const remainingRefs =
            meta.r2Key && !meta.isShortcut
              ? await countRemainingR2AssetRefs(env, assetId, meta.r2Key, meta.sha256)
              : 0;
          const shouldDeletePhysical = !meta.isShortcut && remainingRefs === 0;
          if (shouldDeletePhysical && env.DESK_R2 && meta.r2Key) {
            try {
              await env.DESK_R2.delete(meta.r2Key);
            } catch {
              // ignore R2 deletion failure
            }
          }
          await deleteWorkspaceR2ObjectEverywhere(env, assetId, 'asset', auth.user.sub);
          if (env.DESK_KV) {
            try {
              await env.DESK_KV.delete(`r2asset:${assetId}`);
              await env.DESK_KV.delete(`r2asset_idx:${ownerHash}:${assetId}`);
            } catch {
              // ignore
            }
          }
          return jsonRes({
            deleted: true,
            permanent: true,
            id: assetId,
            physicalBlobDeleted: shouldDeletePhysical,
            remainingRefs,
          });
        }

        const trashed: WorkspaceAssetItem = { ...meta, trashedAt: new Date().toISOString() };
        await upsertWorkspaceR2Object(env, {
          id: assetId,
          kind: 'asset',
          ownerSub: auth.user.sub,
          r2Key: trashed.r2Key || '',
          payloadJson: JSON.stringify(trashed),
          createdAt: trashed.uploadedAt || trashed.trashedAt!,
          updatedAt: trashed.trashedAt!,
        });
        if (env.DESK_KV) {
          try {
            await env.DESK_KV.put(`r2asset:${assetId}`, JSON.stringify(trashed));
            await env.DESK_KV.put(`r2asset_idx:${ownerHash}:${assetId}`, JSON.stringify(trashed));
          } catch {
            // ignore
          }
        }
        return jsonRes({ trashed: true, item: trashed });
      }
    }

    // 6d. Cloudflare R2 Custom Fonts (/api/fonts)
    if (pathname.startsWith('/api/fonts/file/') && request.method === 'GET') {
      const fontId = pathname.slice('/api/fonts/file/'.length).trim();
      if (!ASSET_OBJECT_ID_PATTERN.test(fontId)) {
        return jsonRes({ error: 'ID font tidak valid.' }, 400);
      }
      let meta: UserCustomFont | null = await loadWorkspaceR2ObjectById<UserCustomFont>(
        env,
        fontId,
        'font'
      );
      if (!meta && env.DESK_KV) {
        try {
          const raw = await env.DESK_KV.get(`r2font:${fontId}`, 'text');
          if (typeof raw === 'string' && raw) meta = JSON.parse(raw) as UserCustomFont;
        } catch {
          // ignore
        }
      }
      if (!meta || meta.trashedAt || !meta.r2Key) {
        return jsonRes({ error: 'Font tidak ditemukan.' }, 404);
      }
      if (!env.DESK_R2) {
        return jsonRes({ error: 'Bucket R2 DESK_R2 belum terpasang pada Worker.' }, 503);
      }
      const obj = await env.DESK_R2.get(meta.r2Key);
      if (!obj) {
        return jsonRes({ error: 'Objek biner font tidak ditemukan di bucket R2.' }, 404);
      }
      const body = await obj.arrayBuffer();
      return new Response(body, {
        status: 200,
        headers: {
          'Content-Type': fontMimeTypeForFormat(meta.format),
          'Cache-Control': 'public, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    if (pathname === '/api/fonts' && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      if (!auth.authenticated || !auth.user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO token required to list custom fonts.');
      }
      const allFonts: UserCustomFont[] = await listWorkspaceR2ObjectsByOwner<UserCustomFont>(
        env,
        auth.user.sub,
        'font',
        64
      );
      if (allFonts.length === 0 && env.DESK_KV) {
        try {
          const ownerHash = (await sha256Hex(auth.user.sub)).slice(0, 16);
          const listed = await env.DESK_KV.list({ prefix: `r2font_idx:${ownerHash}:`, limit: 64 });
          const vals = await Promise.all(listed.keys.map((k) => env.DESK_KV!.get(k.name, 'text')));
          for (const v of vals) {
            if (typeof v === 'string' && v) {
              try {
                allFonts.push(JSON.parse(v) as UserCustomFont);
              } catch {
                // skip
              }
            }
          }
        } catch {
          // ignore
        }
      }
      const fonts = allFonts.filter((f) => !f.trashedAt);
      const trashedFonts = allFonts.filter((f) => Boolean(f.trashedAt));
      const totalBytes = fonts.reduce((sum, f) => sum + Number(f.sizeBytes || 0), 0);
      return jsonRes({
        fonts,
        trashedFonts,
        totalBytes,
        r2Configured: Boolean(env.DESK_R2),
      });
    }

    if (pathname === '/api/fonts' && request.method === 'POST') {
      const auth = await verifyAuth0Bearer(request, env);
      if (!auth.authenticated || !auth.user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO token required to upload custom fonts.');
      }
      if (!env.DESK_R2) {
        return jsonRes({ error: 'Bucket R2 DESK_R2 belum aktif pada Worker.' }, 503);
      }
      const parsedBody = await readBoundedJson<{
        fileName?: string;
        base64?: string;
      }>(request, 2_500_000);
      if (!parsedBody.ok) {
        return jsonRes({ error: parsedBody.error }, parsedBody.status);
      }
      const bytes = decodeBase64ToUint8Array(parsedBody.data.base64 || '', 1.5 * 1024 * 1024);
      if (!bytes) {
        return jsonRes({ error: 'Payload font tidak valid atau melebihi batas 1,5 MB.' }, 400);
      }
      const rawFileName = String(parsedBody.data.fileName || 'custom-font.woff2');
      const check = validateCustomFontFile({ name: rawFileName, size: bytes.byteLength }, bytes);
      if (!check.valid || !check.format) {
        return jsonRes({ error: check.error || 'Berkas font tidak valid.' }, 400);
      }

      const sha256 = await sha256HexBytes(bytes);
      const ownerHash = (await sha256Hex(auth.user.sub)).slice(0, 16);
      const existingAll: UserCustomFont[] = await listWorkspaceR2ObjectsByOwner<UserCustomFont>(
        env,
        auth.user.sub,
        'font',
        64
      );
      if (existingAll.length === 0 && env.DESK_KV) {
        try {
          const listed = await env.DESK_KV.list({ prefix: `r2font_idx:${ownerHash}:`, limit: 64 });
          const vals = await Promise.all(listed.keys.map((k) => env.DESK_KV!.get(k.name, 'text')));
          for (const v of vals) {
            if (typeof v === 'string' && v) {
              try {
                existingAll.push(JSON.parse(v) as UserCustomFont);
              } catch {
                // skip
              }
            }
          }
        } catch {
          // ignore
        }
      }

      const activeExisting = existingAll.filter((f) => !f.trashedAt);
      const identicalActive = activeExisting.find((f) => f.sha256 && f.sha256 === sha256);
      if (identicalActive) {
        return jsonRes({
          status: 'reused_identical_hash',
          font: identicalActive,
          r2Stored: true,
        });
      }

      const identicalTrashed = existingAll.find((f) => Boolean(f.trashedAt) && f.sha256 === sha256);
      if (identicalTrashed) {
        const restored: UserCustomFont = { ...identicalTrashed, trashedAt: undefined };
        const nowIso = new Date().toISOString();
        await upsertWorkspaceR2Object(env, {
          id: restored.id,
          kind: 'font',
          ownerSub: auth.user.sub,
          r2Key: restored.r2Key || '',
          payloadJson: JSON.stringify(restored),
          createdAt: restored.uploadedAt || nowIso,
          updatedAt: nowIso,
        });
        if (env.DESK_KV) {
          try {
            await env.DESK_KV.put(`r2font:${restored.id}`, JSON.stringify(restored));
            await env.DESK_KV.put(`r2font_idx:${ownerHash}:${restored.id}`, JSON.stringify(restored));
          } catch {
            // ignore
          }
        }
        return jsonRes({ status: 'restored_from_trash', font: restored, r2Stored: true });
      }

      if (activeExisting.length >= MAX_CUSTOM_FONTS_PER_USER) {
        return jsonRes({ error: `Maksimal ${MAX_CUSTOM_FONTS_PER_USER} font kustom aktif.` }, 400);
      }

      const cleanFileName = sanitizeAssetFileName(rawFileName);
      const baseVirtualPath = `/fonts/${cleanFileName}`;
      const baseName = cleanFileName
        .replace(/\.(woff2|ttf|otf)$/i, '')
        .replace(/[^a-zA-Z0-9 \-]/g, ' ')
        .trim();
      let familyName = baseName || `VZ Custom Font ${activeExisting.length + 1}`;
      let finalFileName = cleanFileName;
      let virtualPath = baseVirtualPath;
      let hadCollision = false;
      let conflictingPath: string | undefined;

      const collision = activeExisting.find(
        (f) =>
          ((f.virtualPath || `/fonts/${f.fileName}`).toLowerCase() === baseVirtualPath.toLowerCase() ||
            f.familyName.toLowerCase() === familyName.toLowerCase()) &&
          f.sha256 !== sha256
      );
      if (collision) {
        hadCollision = true;
        conflictingPath = collision.virtualPath || `/fonts/${collision.fileName}`;
        const shortHash = sha256.slice(0, 6);
        const lastDot = cleanFileName.lastIndexOf('.');
        const namePart = lastDot > 0 ? cleanFileName.slice(0, lastDot) : cleanFileName;
        const extPart = lastDot > 0 ? cleanFileName.slice(lastDot) : `.${check.format}`;
        finalFileName = `${namePart}-2-${shortHash}${extPart}`;
        virtualPath = `/fonts/${finalFileName}`;
        familyName = `${familyName} (${shortHash.slice(0, 4)})`;
      }

      const fontId = `fnt_${sha256.slice(0, 12)}_${randomHex(8)}`;
      const r2Key = `users/${ownerHash}/fonts/${fontId}.${check.format}`;
      const remoteUrl = `/api/fonts/file/${fontId}`;

      try {
        await env.DESK_R2.put(r2Key, bytes, {
          httpMetadata: {
            contentType: fontMimeTypeForFormat(check.format),
            cacheControl: 'public, max-age=31536000, immutable',
          },
          customMetadata: {
            ownerSub: auth.user.sub,
            sha256,
            familyName,
            virtualPath,
          },
        });
      } catch {
        return jsonRes({ error: 'Gagal menulis objek font ke bucket Cloudflare R2 (DESK_R2).' }, 502);
      }

      const nowIso = new Date().toISOString();
      const entry: UserCustomFont = {
        id: fontId,
        familyName,
        fileName: finalFileName,
        virtualPath,
        format: check.format,
        sizeBytes: bytes.byteLength,
        sha256,
        dataUrl: '',
        r2Key,
        remoteUrl,
        storageBackend: 'r2',
        uploadedAt: nowIso,
      };

      let metadataPersisted = await upsertWorkspaceR2Object(env, {
        id: entry.id,
        kind: 'font',
        ownerSub: auth.user.sub,
        r2Key,
        payloadJson: JSON.stringify(entry),
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      if (env.DESK_KV) {
        try {
          await env.DESK_KV.put(`r2font:${entry.id}`, JSON.stringify(entry));
          await env.DESK_KV.put(`r2font_idx:${ownerHash}:${entry.id}`, JSON.stringify(entry));
          metadataPersisted = true;
        } catch {
          // ignore if D1 succeeded
        }
      }

      if (!metadataPersisted) {
        return jsonRes(
          { error: 'Font tersimpan di R2 namun indeks metadata D1/KV tidak tersedia pada Worker.' },
          503
        );
      }

      return jsonRes(
        {
          status: hadCollision ? 'renamed_different_hash' : 'uploaded_new',
          conflictingPath,
          font: entry,
          r2Stored: true,
        },
        201
      );
    }

    if (pathname.startsWith('/api/fonts/') && !pathname.startsWith('/api/fonts/file/')) {
      const auth = await verifyAuth0Bearer(request, env);
      if (!auth.authenticated || !auth.user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO token required to manage custom fonts.');
      }
      const rest = pathname.slice('/api/fonts/'.length);
      const isRestore = rest.endsWith('/restore') && request.method === 'POST';
      const fontId = isRestore ? rest.slice(0, -'/restore'.length) : rest;
      if (!ASSET_OBJECT_ID_PATTERN.test(fontId)) {
        return jsonRes({ error: 'ID font tidak valid.' }, 400);
      }

      const ownerHash = (await sha256Hex(auth.user.sub)).slice(0, 16);
      let meta: UserCustomFont | null = await loadWorkspaceR2ObjectById<UserCustomFont>(
        env,
        fontId,
        'font',
        auth.user.sub
      );
      if (!meta && env.DESK_KV) {
        try {
          const rawKv = await env.DESK_KV.get(`r2font_idx:${ownerHash}:${fontId}`);
          if (typeof rawKv === 'string' && rawKv) {
            meta = JSON.parse(rawKv) as UserCustomFont;
          }
        } catch {
          // ignore malformed KV entry
        }
      }
      if (!meta) {
        return jsonRes({ error: 'Font tidak ditemukan atau bukan milik akun Anda.' }, 404);
      }

      if (isRestore) {
        const restored: UserCustomFont = { ...meta, trashedAt: undefined };
        const nowIso = new Date().toISOString();
        await upsertWorkspaceR2Object(env, {
          id: fontId,
          kind: 'font',
          ownerSub: auth.user.sub,
          r2Key: restored.r2Key || '',
          payloadJson: JSON.stringify(restored),
          createdAt: restored.uploadedAt || nowIso,
          updatedAt: nowIso,
        });
        if (env.DESK_KV) {
          try {
            await env.DESK_KV.put(`r2font:${fontId}`, JSON.stringify(restored));
            await env.DESK_KV.put(`r2font_idx:${ownerHash}:${fontId}`, JSON.stringify(restored));
          } catch {
            // ignore
          }
        }
        return jsonRes({ restored: true, font: restored });
      }

      if (request.method === 'DELETE') {
        const permanent = url.searchParams.get('permanent') === 'true';
        if (permanent) {
          if (env.DESK_R2 && meta.r2Key) {
            try {
              await env.DESK_R2.delete(meta.r2Key);
            } catch {
              // ignore
            }
          }
          await deleteWorkspaceR2ObjectEverywhere(env, fontId, 'font', auth.user.sub);
          if (env.DESK_KV) {
            try {
              await env.DESK_KV.delete(`r2font:${fontId}`);
              await env.DESK_KV.delete(`r2font_idx:${ownerHash}:${fontId}`);
            } catch {
              // ignore
            }
          }
          return jsonRes({ deleted: true, permanent: true, id: fontId });
        }

        const trashed: UserCustomFont = { ...meta, trashedAt: new Date().toISOString() };
        await upsertWorkspaceR2Object(env, {
          id: fontId,
          kind: 'font',
          ownerSub: auth.user.sub,
          r2Key: trashed.r2Key || '',
          payloadJson: JSON.stringify(trashed),
          createdAt: trashed.uploadedAt || trashed.trashedAt!,
          updatedAt: trashed.trashedAt!,
        });
        if (env.DESK_KV) {
          try {
            await env.DESK_KV.put(`r2font:${fontId}`, JSON.stringify(trashed));
            await env.DESK_KV.put(`r2font_idx:${ownerHash}:${fontId}`, JSON.stringify(trashed));
          } catch {
            // ignore
          }
        }
        return jsonRes({ trashed: true, font: trashed });
      }
    }

    // 7. Legal Abuse, DMCA & UU PDP Report Intake + Brevo API v3 Dispatch + Owner DESK_KV Moderation Queue
    if (pathname === '/api/legal/abuse-report' && request.method === 'POST') {
      const clientIp =
        request.headers.get('cf-connecting-ip') ||
        request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        'unknown';
      const allowedRate = await checkEdgeRateLimit(env, 'abuse', clientIp, 10, 15 * 60);
      if (!allowedRate) {
        return jsonRes(
          { error: 'Terlalu banyak laporan dari alamat ini. Coba lagi dalam 15 menit.' },
          429,
          { 'X-Robots-Tag': 'noindex, nofollow, noarchive' }
        );
      }

      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return jsonRes({ error: 'Invalid JSON payload.' }, 400);
      }
      const validated = validateAbuseReportPayload(body);
      if (!validated.ok) {
        return jsonRes({ error: validated.error }, 400);
      }

      const report: AbuseReportRecord = {
        ...validated.data,
        ticketId: `VZ-ABUSE-${randomHex(4).toUpperCase()}`,
        receivedAt: new Date().toISOString(),
        escalationEmail: escalationEmailForCategory(validated.data.category),
      };

      const emailStatus = await sendBrevoAbuseNotifications(report, {
        apiKey: env.BREVO_API_KEY,
        senderEmail: env.BREVO_SENDER_EMAIL,
        senderName: env.BREVO_SENDER_NAME,
        moderationRecipients: env.BREVO_MODERATION_RECIPIENTS,
      });

      report.emailDelivery = {
        configured: emailStatus.configured,
        moderationSent: emailStatus.moderationSent,
        receiptSent: emailStatus.receiptSent,
      };

      if (env.DESK_KV) {
        await env.DESK_KV.put(`abuse:${report.ticketId}`, JSON.stringify(report), {
          expirationTtl: 60 * 60 * 24 * 90,
        });
      }

      return jsonRes({ report }, 201, { 'X-Robots-Tag': 'noindex, nofollow, noarchive' });
    }

    if (pathname === '/api/admin/abuse-reports' && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO sign-in required.', {
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        });
      }
      if (!isOwnerSsoEmail(getTrustedAuthEmail(user), env.ADMIN_OWNER_EMAIL)) {
        return jsonRes({ error: 'Forbidden — Owner SSO access required.' }, 403, {
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        });
      }

      const reports: AbuseReportRecord[] = [];
      if (env.DESK_KV) {
        try {
          const listed = await env.DESK_KV.list({ prefix: 'abuse:', limit: 200 });
          const rawValues = await Promise.all(
            listed.keys.map((k) => env.DESK_KV!.get(k.name, 'text'))
          );
          for (const raw of rawValues) {
            if (typeof raw === 'string' && raw) {
              try {
                const parsed = JSON.parse(raw) as AbuseReportRecord;
                if (parsed && typeof parsed.ticketId === 'string') {
                  reports.push(parsed);
                }
              } catch {
                // Skip malformed KV entry
              }
            }
          }
        } catch {
          // Return empty list if KV list fails
        }
      }

      reports.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
      return jsonRes(
        {
          reports,
          brevoConfigured: Boolean((env.BREVO_API_KEY || '').trim()),
        },
        200,
        { 'X-Robots-Tag': 'noindex, nofollow, noarchive' }
      );
    }

    const adminAbuseDeleteMatch = pathname.match(/^\/api\/admin\/abuse-reports\/([A-Za-z0-9-]+)$/);
    if (adminAbuseDeleteMatch && request.method === 'DELETE') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO sign-in required.', {
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        });
      }
      if (!isOwnerSsoEmail(getTrustedAuthEmail(user), env.ADMIN_OWNER_EMAIL)) {
        return jsonRes({ error: 'Forbidden — Owner SSO access required.' }, 403, {
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        });
      }

      const ticketId = adminAbuseDeleteMatch[1].toUpperCase();
      if (!TICKET_ID_PATTERN.test(ticketId)) {
        return jsonRes({ error: 'Invalid ticket ID format.' }, 400, {
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        });
      }

      if (env.DESK_KV) {
        await env.DESK_KV.delete(`abuse:${ticketId}`);
      }

      return jsonRes(
        { deleted: true, ticketId },
        200,
        { 'X-Robots-Tag': 'noindex, nofollow, noarchive' }
      );
    }

    // 7a. Personal Safety Block List (Authenticated Auth0 SSO)
    if (pathname === '/api/safety/blocks' && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth);
      }
      const blocks = await loadUserBlocksForCaller(env, user);
      blocks.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return jsonRes({ blocks }, 200, {
        'Cache-Control': 'private, no-store, no-cache, must-revalidate',
        Vary: 'Authorization, Origin',
      });
    }

    if (pathname === '/api/safety/blocks' && request.method === 'POST') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth);
      }
      const allowedRate = await checkEdgeRateLimit(env, 'safety-blk', user.sub, 30, 10 * 60);
      if (!allowedRate) {
        return jsonRes({ error: 'Terlalu banyak aksi pemblokiran dalam waktu singkat.' }, 429);
      }
      const parsed = await readBoundedJson<{
        blockedEmail?: unknown;
        blockedName?: unknown;
        reason?: unknown;
      }>(request, 8_000);
      if (!parsed.ok) return jsonRes({ error: parsed.error }, parsed.status);

      const blockerEmail = normalizeSafetyEmail(getTrustedAuthEmail(user) || user.email);
      const validated = validateUserBlockRequest({
        blockerEmail,
        blockedEmail: parsed.data.blockedEmail,
        blockedName: parsed.data.blockedName,
        reason: parsed.data.reason,
      });
      if (!validated.ok) return jsonRes({ error: validated.error }, 400);

      const existingBlocks = await loadUserBlocksForCaller(env, user);
      const alreadyExists = existingBlocks.find(
        (b) => normalizeSafetyEmail(b.blockedEmail) === validated.blockedEmail
      );
      if (!alreadyExists && existingBlocks.length >= MAX_BLOCKED_USERS_PER_ACCOUNT) {
        return jsonRes(
          { error: `Maksimal ${MAX_BLOCKED_USERS_PER_ACCOUNT} akun dapat diblokir per akun pengguna.` },
          400
        );
      }

      const record: UserBlockRecord = {
        id: alreadyExists?.id || `blk_${randomHex(6)}`,
        blockerSub: user.sub,
        blockerEmail: blockerEmail || user.email || '',
        blockedEmail: validated.blockedEmail,
        blockedName: validated.blockedName || alreadyExists?.blockedName,
        reason: validated.reason ?? alreadyExists?.reason,
        createdAt: alreadyExists?.createdAt || new Date().toISOString(),
      };
      await upsertUserBlock(env, record);
      return jsonRes({ block: record }, 201);
    }

    const safetyBlockDeleteMatch = pathname.match(/^\/api\/safety\/blocks\/(.+)$/);
    if (safetyBlockDeleteMatch && request.method === 'DELETE') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth);
      }
      const rawTarget = decodeURIComponent(safetyBlockDeleteMatch[1] || '').trim();
      await deleteUserBlock(env, user, rawTarget);
      return jsonRes({ unblocked: true, target: rawTarget });
    }

    // 7a-admin. Owner-Only Moderation Enforcement (Takedown / Delete Comment / Delete Chat Message / Global Ban)
    if (pathname === '/api/admin/moderation/takedown' && request.method === 'POST') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO sign-in required.', {
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        });
      }
      const ownerEmail = getTrustedAuthEmail(user);
      if (!isOwnerSsoEmail(ownerEmail, env.ADMIN_OWNER_EMAIL)) {
        return jsonRes({ error: 'Forbidden — Owner SSO access required.' }, 403, {
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        });
      }
      const parsed = await readBoundedJson<{
        action?: AbuseModerationAction;
        docId?: string;
        itemId?: string;
        reason?: string;
        ticketId?: string;
      }>(request, 16_000);
      if (!parsed.ok) return jsonRes({ error: parsed.error }, parsed.status);

      const { action, itemId, reason, ticketId } = parsed.data;
      const docId = typeof parsed.data.docId === 'string' ? parsed.data.docId.trim() : '';
      if (!ID_PATTERN.test(docId)) {
        return jsonRes({ error: 'ID dokumen tidak valid.' }, 400);
      }
      const existing = await loadDocumentById(env, docId);
      if (!existing) {
        return jsonRes({ error: 'Dokumen tidak ditemukan.' }, 404);
      }
      const cleanReason =
        sanitizeSafetyReason(reason, 240) ||
        'Konten melanggar ketentuan layanan atau kebijakan keamanan VZ Desk.';
      const nowIso = new Date().toISOString();
      const cleanTicketId =
        typeof ticketId === 'string' && TICKET_ID_PATTERN.test(ticketId.trim().toUpperCase())
          ? ticketId.trim().toUpperCase()
          : undefined;

      let updated: DeskDocument;
      if (action === 'takedown_document') {
        updated = {
          ...existing,
          moderation: {
            status: 'taken_down',
            reason: cleanReason,
            takenDownAt: nowIso,
            takenDownBy: ownerEmail || user.email || 'owner',
            ticketId: cleanTicketId,
          },
          version: existing.version + 1,
          updatedAt: nowIso,
        };
      } else if (action === 'restore_document') {
        updated = {
          ...existing,
          moderation: undefined,
          version: existing.version + 1,
          updatedAt: nowIso,
        };
      } else if (action === 'delete_comment') {
        const cleanItemId = typeof itemId === 'string' ? itemId.trim() : '';
        if (!cleanItemId) return jsonRes({ error: 'ID komentar (itemId) wajib diisi.' }, 400);
        updated = {
          ...existing,
          publicComments: (existing.publicComments || []).filter((c) => c.id !== cleanItemId),
          version: existing.version + 1,
          updatedAt: nowIso,
        };
      } else if (action === 'delete_chat_message') {
        const cleanItemId = typeof itemId === 'string' ? itemId.trim() : '';
        if (!cleanItemId || !existing.chatData) {
          return jsonRes(
            { error: 'ID pesan chat (itemId) tidak valid atau dokumen bukan VZ Chat.' },
            400
          );
        }
        updated = {
          ...existing,
          chatData: {
            channels: existing.chatData.channels.map((ch) => ({
              ...ch,
              messages: ch.messages.filter((m) => m.id !== cleanItemId),
            })),
          },
          version: existing.version + 1,
          updatedAt: nowIso,
        };
      } else {
        return jsonRes({ error: 'Aksi moderasi tidak dikenal.' }, 400);
      }

      const saved = await saveDocument(env, updated);
      await syncDocumentToRoom(env, saved);

      if (cleanTicketId && env.DESK_KV) {
        try {
          const raw = await env.DESK_KV.get(`abuse:${cleanTicketId}`, 'text');
          if (typeof raw === 'string' && raw) {
            const ticket = JSON.parse(raw) as AbuseReportRecord;
            ticket.moderationAction = action;
            ticket.resolvedAt = nowIso;
            ticket.resolvedBy = ownerEmail || user.email || 'owner';
            await env.DESK_KV.put(`abuse:${cleanTicketId}`, JSON.stringify(ticket), {
              expirationTtl: 60 * 60 * 24 * 90,
            });
          }
        } catch {
          // Non-fatal ticket annotation error
        }
      }

      return jsonRes(
        { ok: true, action, docId: saved.id, moderation: saved.moderation || null },
        200,
        { 'X-Robots-Tag': 'noindex, nofollow, noarchive' }
      );
    }

    if (pathname === '/api/admin/moderation/bans' && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO sign-in required.', {
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        });
      }
      if (!isOwnerSsoEmail(getTrustedAuthEmail(user), env.ADMIN_OWNER_EMAIL)) {
        return jsonRes({ error: 'Forbidden — Owner SSO access required.' }, 403, {
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        });
      }
      const bans = await loadAllPlatformBans(env);
      return jsonRes({ bans }, 200, { 'X-Robots-Tag': 'noindex, nofollow, noarchive' });
    }

    if (pathname === '/api/admin/moderation/bans' && request.method === 'POST') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO sign-in required.', {
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        });
      }
      const ownerEmail = getTrustedAuthEmail(user);
      if (!isOwnerSsoEmail(ownerEmail, env.ADMIN_OWNER_EMAIL)) {
        return jsonRes({ error: 'Forbidden — Owner SSO access required.' }, 403, {
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        });
      }
      const parsed = await readBoundedJson<{
        bannedEmail?: unknown;
        bannedSub?: unknown;
        reason?: unknown;
        ticketId?: unknown;
      }>(request, 8_000);
      if (!parsed.ok) return jsonRes({ error: parsed.error }, parsed.status);

      const bannedEmail = normalizeSafetyEmail(parsed.data.bannedEmail);
      if (!bannedEmail || !isValidEmailFormat(bannedEmail)) {
        return jsonRes({ error: 'Alamat email SSO yang akan dibanned tidak valid.' }, 400);
      }
      if (isOwnerSsoEmail(bannedEmail, env.ADMIN_OWNER_EMAIL)) {
        return jsonRes({ error: 'Akun Pemilik (Owner) tidak dapat dibanned.' }, 400);
      }
      const reason =
        sanitizeSafetyReason(parsed.data.reason, 240) ||
        'Pelanggaran kebijakan keamanan & penyalahgunaan VZ Desk.';
      const nowIso = new Date().toISOString();
      const cleanTicketId =
        typeof parsed.data.ticketId === 'string' &&
        TICKET_ID_PATTERN.test(parsed.data.ticketId.trim().toUpperCase())
          ? parsed.data.ticketId.trim().toUpperCase()
          : undefined;

      const record: PlatformBanRecord = {
        id: `ban_${randomHex(6)}`,
        bannedEmail,
        bannedSub:
          typeof parsed.data.bannedSub === 'string' && parsed.data.bannedSub.trim()
            ? parsed.data.bannedSub.trim().slice(0, 120)
            : undefined,
        reason,
        bannedByEmail: ownerEmail || user.email || 'owner',
        ticketId: cleanTicketId,
        createdAt: nowIso,
      };
      await upsertPlatformBan(env, record);

      if (cleanTicketId && env.DESK_KV) {
        try {
          const raw = await env.DESK_KV.get(`abuse:${cleanTicketId}`, 'text');
          if (typeof raw === 'string' && raw) {
            const ticket = JSON.parse(raw) as AbuseReportRecord;
            ticket.moderationAction = 'global_ban';
            ticket.resolvedAt = nowIso;
            ticket.resolvedBy = ownerEmail || user.email || 'owner';
            await env.DESK_KV.put(`abuse:${cleanTicketId}`, JSON.stringify(ticket), {
              expirationTtl: 60 * 60 * 24 * 90,
            });
          }
        } catch {
          // Non-fatal
        }
      }

      return jsonRes({ ban: record }, 201, { 'X-Robots-Tag': 'noindex, nofollow, noarchive' });
    }

    const adminBanDeleteMatch = pathname.match(/^\/api\/admin\/moderation\/bans\/(.+)$/);
    if (adminBanDeleteMatch && request.method === 'DELETE') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO sign-in required.', {
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        });
      }
      if (!isOwnerSsoEmail(getTrustedAuthEmail(user), env.ADMIN_OWNER_EMAIL)) {
        return jsonRes({ error: 'Forbidden — Owner SSO access required.' }, 403, {
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        });
      }
      const rawTarget = decodeURIComponent(adminBanDeleteMatch[1] || '').trim();
      await deletePlatformBan(env, rawTarget);
      return jsonRes({ unbanned: true, target: rawTarget }, 200, {
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      });
    }

    // 7b. User Bug Reports & Support Intake (same DESK_KV + Brevo backend as Abuse, displayed side-by-side in Owner Moderation Panel)
    if (pathname === '/api/support/bug-report' && request.method === 'POST') {
      const clientIp =
        request.headers.get('cf-connecting-ip') ||
        request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        'unknown';
      const allowedRate = await checkEdgeRateLimit(env, 'bug', clientIp, 12, 15 * 60);
      if (!allowedRate) {
        return jsonRes({ error: 'Terlalu banyak laporan bug dalam 15 menit. Coba lagi nanti.' }, 429);
      }
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return jsonRes({ error: 'Payload JSON tidak valid.' }, 400);
      }
      const validated = validateBugReportPayload(body);
      if (!validated.ok) return jsonRes({ error: validated.error }, 400);

      const report: BugReportRecord = {
        ...validated.data,
        ticketId: `VZ-BUG-${randomHex(4).toUpperCase()}`,
        receivedAt: new Date().toISOString(),
        status: 'open',
      };

      report.emailDelivery = await sendBrevoBugNotifications(report, {
        apiKey: env.BREVO_API_KEY,
        senderEmail: env.BREVO_SENDER_EMAIL,
        senderName: env.BREVO_SENDER_NAME,
        supportRecipients: env.BREVO_MODERATION_RECIPIENTS,
      });

      if (env.DESK_KV) {
        await env.DESK_KV.put(`bug:${report.ticketId}`, JSON.stringify(report), {
          expirationTtl: 60 * 60 * 24 * 120,
        });
      }
      return jsonRes({ report }, 201, { 'X-Robots-Tag': 'noindex, nofollow, noarchive' });
    }

    if (pathname === '/api/admin/bug-reports' && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO sign-in required.');
      if (!isOwnerSsoEmail(getTrustedAuthEmail(user), env.ADMIN_OWNER_EMAIL)) {
        return jsonRes({ error: 'Forbidden — Owner SSO access required.' }, 403);
      }
      const reports: BugReportRecord[] = [];
      if (env.DESK_KV) {
        try {
          const listed = await env.DESK_KV.list({ prefix: 'bug:', limit: 200 });
          const rawValues = await Promise.all(listed.keys.map((k) => env.DESK_KV!.get(k.name, 'text')));
          for (const raw of rawValues) {
            if (typeof raw === 'string' && raw) {
              try {
                const parsed = JSON.parse(raw) as BugReportRecord;
                if (parsed?.ticketId) reports.push(parsed);
              } catch {
                // skip
              }
            }
          }
        } catch {
          // ignore
        }
      }
      reports.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
      return jsonRes({ reports }, 200, { 'X-Robots-Tag': 'noindex, nofollow, noarchive' });
    }

    const adminBugDeleteMatch = pathname.match(/^\/api\/admin\/bug-reports\/([A-Za-z0-9-]+)$/);
    if (adminBugDeleteMatch && request.method === 'DELETE') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO sign-in required.');
      if (!isOwnerSsoEmail(getTrustedAuthEmail(user), env.ADMIN_OWNER_EMAIL)) {
        return jsonRes({ error: 'Forbidden — Owner SSO access required.' }, 403);
      }
      const ticketId = adminBugDeleteMatch[1].toUpperCase();
      if (!BUG_TICKET_PATTERN.test(ticketId)) {
        return jsonRes({ error: 'Invalid bug ticket ID format.' }, 400);
      }
      if (env.DESK_KV) {
        await env.DESK_KV.delete(`bug:${ticketId}`);
      }
      return jsonRes({ deleted: true, ticketId }, 200, { 'X-Robots-Tag': 'noindex, nofollow, noarchive' });
    }

    // 7.9 Server-First Unified Logs & Btrfs-Style Copy-on-Write Revision API (Cloudflare D1)
    if (pathname === '/api/logs/unified' && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO sign-in required.');
      }
      const isOwner = isOwnerSsoEmail(getTrustedAuthEmail(user), env.ADMIN_OWNER_EMAIL);
      const domainParam = url.searchParams.get('domain') || 'all';
      if (domainParam === 'moderation' && !isOwner) {
        return jsonRes({ error: 'Forbidden — Owner SSO access required.' }, 403);
      }
      const anfTargets = await getReadyReadTargets(resolveServiceReadDbs(env, 'anf'));
      if (anfTargets.length === 0) {
        return jsonRes({
          events: [],
          stats: {
            totalEvents: 0,
            totalCowRevisions: 0,
            totalAppendOnlyEvents: 0,
            uniqueMasterBlobs: 0,
            cowStoredBytes: 0,
            cowLogicalBytes: 0,
            savedBytes: 0,
            savedPercent: 0,
          },
          hasMore: false,
          nextCursor: null,
        });
      }
      const limit = Math.min(200, Math.max(10, Number(url.searchParams.get('limit')) || 60));
      const categoryParam = url.searchParams.get('category') || 'all';
      const qParam = (url.searchParams.get('q') || '').trim().toLowerCase();

      const eventById = new Map<string, UnifiedAuditLogEvent>();
      for (const target of anfTargets) {
        try {
          const rowsRes = await target.db
            .prepare(
              `SELECT * FROM unified_audit_logs
               WHERE (owner_sub = ? OR actor_sub = ? OR (? = 1 AND domain = 'moderation'))
               ORDER BY created_at DESC LIMIT 400`
            )
            .bind(user.sub, user.sub, isOwner ? 1 : 0)
            .all<Record<string, unknown>>();
          for (const r of rowsRes.results || []) {
            const id = String(r.id || '');
            if (!id || eventById.has(id)) continue;
            eventById.set(id, {
              id,
              masterId: String(r.master_id),
              ownerSub: String(r.owner_sub),
              domain: String(r.domain) as UnifiedLogDomain,
              actionCode: String(r.action_code),
              storageStrategy: String(r.storage_strategy || 'metadata_only') as CowStorageStrategy,
              entityId: r.entity_id ? String(r.entity_id) : undefined,
              docType: r.doc_type ? (String(r.doc_type) as DeskDocType) : undefined,
              title: String(r.title),
              category: r.category ? (String(r.category) as ExportCategory) : undefined,
              format: r.format ? String(r.format) : undefined,
              fileName: r.file_name ? String(r.file_name) : undefined,
              mimeType: r.mime_type ? String(r.mime_type) : undefined,
              sizeBytes: typeof r.size_bytes === 'number' ? r.size_bytes : undefined,
              deltaBytes: typeof r.delta_bytes === 'number' ? r.delta_bytes : undefined,
              logicalFullBytes: typeof r.logical_full_bytes === 'number' ? r.logical_full_bytes : undefined,
              cowRevId: r.cow_rev_id ? String(r.cow_rev_id) : undefined,
              recordCount: typeof r.record_count === 'number' ? r.record_count : undefined,
              summaryNote: r.summary_note ? String(r.summary_note) : undefined,
              metaDelta: r.meta_delta_json
                ? (JSON.parse(String(r.meta_delta_json)) as Record<string, unknown>)
                : undefined,
              actorSub: r.actor_sub ? String(r.actor_sub) : undefined,
              actorName: String(r.actor_name || 'VZ Desk User'),
              actorEmail: r.actor_email ? String(r.actor_email) : undefined,
              createdAt: String(r.created_at),
              syncStatus: 'synced',
            });
          }
        } catch {
          // continue across shards
        }
      }

      const allEvents = Array.from(eventById.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );

      const stats = await d1ComputeUnifiedLogStats(env, user.sub, isOwner);

      const filtered = allEvents.filter((evt) => {
        if (domainParam !== 'all' && evt.domain !== domainParam) return false;
        if (categoryParam !== 'all' && evt.category !== categoryParam) return false;
        if (qParam) {
          const hay = `${evt.title} ${evt.fileName || ''} ${evt.format || ''} ${evt.actionCode} ${evt.actorName} ${evt.summaryNote || ''}`.toLowerCase();
          if (!hay.includes(qParam)) return false;
        }
        return true;
      });
      const page = filtered.slice(0, limit);
      return jsonRes({
        events: page,
        stats,
        hasMore: filtered.length > limit,
        nextCursor: filtered.length > limit && page.length > 0 ? page[page.length - 1].id : null,
      });
    }

    if (pathname === '/api/logs/events' && request.method === 'POST') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO sign-in required.');
      }
      const activeBan = await getActiveBanForWorkerUser(env, user);
      if (activeBan) {
        return jsonRes({ error: 'Account restricted from writing logs.' }, 403);
      }
      const isOwner = isOwnerSsoEmail(getTrustedAuthEmail(user), env.ADMIN_OWNER_EMAIL);
      const body = (await request.json().catch(() => ({}))) as { events?: Partial<UnifiedAuditLogEvent>[] };
      const list = Array.isArray(body.events) ? body.events.slice(0, 50) : [];
      const saved: UnifiedAuditLogEvent[] = [];
      for (const item of list) {
        if (!item || typeof item !== 'object' || !item.domain) continue;
        if (item.domain === 'moderation' && !isOwner) continue;
        const recorded = await d1RecordUnifiedEvent(env, {
          id: typeof item.id === 'string' ? item.id.slice(0, 64) : undefined,
          ownerSub: user.sub,
          entityId: typeof item.entityId === 'string' ? item.entityId.slice(0, 80) : undefined,
          docType: item.docType,
          title: typeof item.title === 'string' && item.title.trim() ? item.title : 'VZ Desk Event',
          domain: item.domain,
          actionCode: typeof item.actionCode === 'string' ? item.actionCode : 'recorded',
          storageStrategy: item.storageStrategy,
          category: item.category,
          format: item.format,
          fileName: item.fileName,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          cowRevId: item.cowRevId,
          recordCount: item.recordCount,
          summaryNote: item.summaryNote,
          metaDelta: item.metaDelta,
          actorSub: user.sub,
          actorName: user.name || user.email || 'VZ Desk User',
          actorEmail: getTrustedAuthEmail(user) || user.email,
          createdAt: item.createdAt,
        });
        if (recorded) saved.push(recorded);
      }
      return jsonRes({ syncedIds: saved.map((e) => e.id), events: saved }, 201);
    }

    if (pathname === '/api/logs/events' && request.method === 'DELETE') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO sign-in required.');
      }
      const domain = url.searchParams.get('domain') || 'export';
      const pruneCowDeltas = url.searchParams.get('pruneCowDeltas') === 'true';
      const allowedDomains = new Set([
        'all',
        'export',
        'document_activity',
        'forms',
        'chat',
        'vault_anf',
        'citation',
        'workspace_assets',
        'ecosystem',
      ]);
      if (domain === 'moderation' || !allowedDomains.has(domain)) {
        return jsonRes({ error: 'Invalid or protected domain.' }, 400);
      }
      const isOwner = isOwnerSsoEmail(getTrustedAuthEmail(user), env.ADMIN_OWNER_EMAIL);
      let prunedRevisions = 0;
      let prunedBlobs = 0;
      let affectedDocIds: string[] = [];
      let stats: UnifiedLogStorageStats | undefined;

      const anfDeleteTargets = await getReadyReadTargets(resolveServiceReadDbs(env, 'anf'));
      if (anfDeleteTargets.length > 0) {
        await Promise.all(
          anfDeleteTargets.map((target) =>
            domain === 'all'
              ? target.db
                  .prepare(`DELETE FROM unified_audit_logs WHERE owner_sub = ? AND domain != 'moderation'`)
                  .bind(user.sub)
                  .run()
                  .catch(() => {})
              : target.db
                  .prepare(`DELETE FROM unified_audit_logs WHERE owner_sub = ? AND domain = ?`)
                  .bind(user.sub, domain)
                  .run()
                  .catch(() => {})
          )
        );
        if (pruneCowDeltas) {
          const pruneResult = await d1PruneOlderCowRevisions(env, user.sub);
          prunedRevisions = pruneResult.prunedRevisions;
          prunedBlobs = pruneResult.prunedBlobs;
          affectedDocIds = pruneResult.affectedDocIds;
        }
        stats = await d1ComputeUnifiedLogStats(env, user.sub, isOwner);
      }
      return jsonRes({
        cleared: true,
        domain,
        prunedRevisions,
        prunedBlobs,
        affectedDocIds,
        stats,
      });
    }

    const delLogMatch = pathname.match(/^\/api\/logs\/events\/([A-Za-z0-9_-]{1,64})$/);
    if (delLogMatch && request.method === 'DELETE') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO sign-in required.');
      }
      const deleteCowDelta = url.searchParams.get('deleteCowDelta') === 'true';
      const isOwner = isOwnerSsoEmail(getTrustedAuthEmail(user), env.ADMIN_OWNER_EMAIL);
      let deletedCowRevId: string | null = null;
      let affectedDocId: string | null = null;
      let stats: UnifiedLogStorageStats | undefined;

      const anfDeleteTargets = await getReadyReadTargets(resolveServiceReadDbs(env, 'anf'));
      if (anfDeleteTargets.length > 0) {
        let existingEvent: { id: string; entity_id?: string | null; cow_rev_id?: string | null } | null = null;
        for (const target of anfDeleteTargets) {
          try {
            const hit = await target.db
              .prepare(
                `SELECT id, entity_id, cow_rev_id FROM unified_audit_logs
                 WHERE id = ? AND owner_sub = ? AND domain != 'moderation'`
              )
              .bind(delLogMatch[1], user.sub)
              .first<{ id: string; entity_id?: string | null; cow_rev_id?: string | null }>();
            if (hit) {
              existingEvent = hit;
              break;
            }
          } catch {
            // continue
          }
        }

        await Promise.all(
          anfDeleteTargets.map((target) =>
            target.db
              .prepare(`DELETE FROM unified_audit_logs WHERE id = ? AND owner_sub = ? AND domain != 'moderation'`)
              .bind(delLogMatch[1], user.sub)
              .run()
              .catch(() => {})
          )
        );

        if (deleteCowDelta && existingEvent?.cow_rev_id && existingEvent?.entity_id) {
          const ok = await d1DeleteCowRevisionSafe(
            env,
            existingEvent.entity_id,
            existingEvent.cow_rev_id,
            user.sub
          );
          if (ok) {
            deletedCowRevId = existingEvent.cow_rev_id;
            affectedDocId = existingEvent.entity_id;
          }
        }
        stats = await d1ComputeUnifiedLogStats(env, user.sub, isOwner);
      }
      return jsonRes({
        deleted: true,
        id: delLogMatch[1],
        deletedCowRevId,
        affectedDocId,
        stats,
      });
    }

    const docRevsMatch = pathname.match(/^\/api\/documents\/([A-Za-z0-9_-]{1,64})\/revisions$/);
    if (docRevsMatch && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO sign-in required.');
      }
      const doc = await loadDocumentById(env, docRevsMatch[1]);
      if (!doc) return jsonRes({ error: 'Document not found.' }, 404);
      const allDocs = await loadAllDocuments(env);
      const buckets = await loadAllSharedBuckets(env);
      if (!canUserReadDoc(doc, user, allDocs, env, buckets)) {
        return jsonRes({ error: 'Forbidden.' }, 403);
      }
      const revisions: CowRevisionDeltaRecord[] = [];
      const blobs: CowMasterBlobRecord[] = [];
      let totalCount = 0;
      let hasMore = false;
      let nextCursor: string | null = null;
      const limitParam = Math.min(200, Math.max(10, Number(url.searchParams.get('limit')) || 50));
      const cursorParam = url.searchParams.get('cursor') || '';
      const filterParam = url.searchParams.get('filter') || 'all';

      const anfRevTargets = await getReadyReadTargets(resolveServiceReadDbs(env, 'anf'));
      if (anfRevTargets.length > 0) {
        const revById = new Map<string, CowRevisionDeltaRecord>();
        for (const target of anfRevTargets) {
          try {
            const rows = await target.db
              .prepare(`SELECT * FROM cow_revision_deltas WHERE doc_id = ? ORDER BY created_at DESC LIMIT 500`)
              .bind(doc.id)
              .all<Record<string, unknown>>();
            for (const rawRow of rows.results || []) {
              const mapped = mapD1CowRevisionRow(rawRow);
              if (!revById.has(mapped.revId)) {
                revById.set(mapped.revId, mapped);
              }
            }
          } catch {
            // continue across shards
          }
        }

        const allSortedRevs = Array.from(revById.values()).sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt)
        );
        totalCount = allSortedRevs.length;

        const cursorEntry = cursorParam ? revById.get(cursorParam) : undefined;
        const filteredRevs = allSortedRevs.filter((r) => {
          if (filterParam === 'snapshots') {
            if (!r.isNamedSnapshot && !r.summaryLabel.toLowerCase().includes('snapshot')) return false;
          } else if (filterParam === 'archived') {
            if (r.storageTier !== 'r2_gzip') return false;
          }
          if (cursorEntry) {
            if (r.createdAt > cursorEntry.createdAt) return false;
            if (r.createdAt === cursorEntry.createdAt && r.revId === cursorParam) return false;
          }
          return true;
        });

        hasMore = filteredRevs.length > limitParam;
        const page = hasMore ? filteredRevs.slice(0, limitParam) : filteredRevs;
        nextCursor = hasMore && page.length > 0 ? page[page.length - 1].revId : null;
        revisions.push(...page);

        const hashes = Array.from(new Set(revisions.map((r) => r.baseBlobHash)));
        for (const h of hashes) {
          for (const target of anfRevTargets) {
            try {
              const b = await target.db
                .prepare(
                  `SELECT blob_hash, owner_sub, byte_size, ref_count, storage_tier, archive_key, compressed_bytes, created_at FROM cow_master_blobs WHERE blob_hash = ?`
                )
                .bind(h)
                .first<Record<string, unknown>>();
              if (b) {
                blobs.push({
                  blobHash: String(b.blob_hash),
                  ownerSub: String(b.owner_sub),
                  encoding: 'json',
                  payloadText: '',
                  byteSize: Number(b.byte_size || 0),
                  refCount: Number(b.ref_count || 1),
                  storageTier: b.storage_tier === 'r2_gzip' ? 'r2_gzip' : 'd1_hot',
                  archiveKey: b.archive_key ? String(b.archive_key) : undefined,
                  compressedBytes:
                    typeof b.compressed_bytes === 'number' ? Number(b.compressed_bytes) : undefined,
                  createdAt: String(b.created_at),
                });
                break;
              }
            } catch {
              // continue
            }
          }
        }
      }
      return jsonRes({
        storageMode: isAppendOnlyDocType(doc.type) ? 'append_only' : 'cow_btrfs',
        revisions,
        totalCount,
        hasMore,
        nextCursor,
        stats: computeCowStorageStats({
          totalEvents: totalCount || revisions.length,
          totalAppendOnlyEvents: 0,
          revisions,
          blobs,
        }),
      });
    }

    const docRevReconMatch = pathname.match(
      /^\/api\/documents\/([A-Za-z0-9_-]{1,64})\/revisions\/([A-Za-z0-9_-]{1,64})\/reconstruct$/
    );
    if (docRevReconMatch && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO sign-in required.');
      }
      const doc = await loadDocumentById(env, docRevReconMatch[1]);
      if (!doc) return jsonRes({ error: 'Document not found.' }, 404);
      const allDocs = await loadAllDocuments(env);
      const buckets = await loadAllSharedBuckets(env);
      if (!canUserReadDoc(doc, user, allDocs, env, buckets)) {
        return jsonRes({ error: 'Forbidden.' }, 403);
      }
      const anfTargets = await getReadyReadTargets(resolveServiceReadDbs(env, 'anf'));
      if (anfTargets.length === 0) {
        return jsonRes({ error: 'CoW D1 store unavailable.' }, 503);
      }
      const reconstructed = await d1ReconstructRevisionPayload(env, doc.id, docRevReconMatch[2]);
      if (!reconstructed) {
        return jsonRes({ error: 'Revision not found or base CoW blob missing.' }, 404);
      }
      return jsonRes({
        revision: reconstructed.revision,
        document: sanitizeDocumentForCaller(
          reconstructed.payload as unknown as DeskDocument,
          user,
          allDocs,
          env,
          buckets
        ),
      });
    }

    const docChatLogMatch = pathname.match(/^\/api\/documents\/([A-Za-z0-9_-]{1,64})\/chat-log$/);
    if (docChatLogMatch && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth, 'Auth0 SSO sign-in required.');
      }
      const doc = await loadDocumentById(env, docChatLogMatch[1]);
      if (!doc || doc.type !== 'chat') return jsonRes({ error: 'Chat document not found.' }, 404);
      const allDocs = await loadAllDocuments(env);
      const buckets = await loadAllSharedBuckets(env);
      const chatAccess = resolveWorkerChatAccess(doc, user, allDocs, env, buckets);
      if (!chatAccess.hasRoomAccess) {
        return jsonRes({ error: 'Forbidden.' }, 403);
      }
      const allowedChannels = !chatAccess.isFullRoomAccess ? new Set(chatAccess.allowedChannelIds) : null;
      const messages: ChatMessageEventRecord[] = [];
      const seenMsgIds = new Set<string>();
      const chatTargets = await getReadyReadTargets(resolveAppReadDbs(env, 'chat'));
      for (const target of chatTargets) {
        try {
          const rows = await target.db.prepare(
            `SELECT * FROM chat_message_events WHERE document_id = ? ORDER BY created_at ASC LIMIT 2000`
          )
            .bind(doc.id)
            .all<Record<string, unknown>>();
          for (const r of rows.results || []) {
            const msgId = String(r.id);
            if (seenMsgIds.has(msgId)) continue;
            seenMsgIds.add(msgId);
            const channelId = String(r.channel_id);
            if (allowedChannels && !allowedChannels.has(channelId)) continue;
            messages.push({
              id: msgId,
              documentId: String(r.document_id),
              channelId,
              channelName: String(r.channel_name),
              seqId: Number(r.seq_id || 1),
              senderSub: r.sender_sub ? String(r.sender_sub) : undefined,
              senderName: String(r.sender_name),
              senderEmail: String(r.sender_email),
              messageText: String(r.message_text),
              createdAt: String(r.created_at),
            });
          }
        } catch {
          // fallback next shard
        }
      }
      return jsonRes({ storageMode: 'append_only', messages });
    }

    // 7b. Isolated 23rd D1 Database (`vzdesk_ai_db` · `DB_AI`) — Multi-Conversation AI History CRUD
    //     Completely isolated from the 22 workspace/service D1 databases; gracefully degrades to `local_only` if unbound.
    if (pathname === '/api/ai/threads' && request.method === 'GET') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth);
      }
      const listed = await listAiThreadsFromD1(env.DB_AI, user.sub);
      return jsonRes({
        ...listed,
        kvBound: Boolean(env.DESK_AI_KV),
        kvNamespace: 'DESK_AI_KV',
      });
    }

    if (pathname === '/api/ai/threads' && request.method === 'POST') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth);
      }
      let rawBody: unknown;
      try {
        rawBody = await request.json();
      } catch {
        return jsonRes({ error: 'Invalid JSON payload.' }, 400);
      }
      const payloadObj = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as { thread?: unknown };
      const sanitized = sanitizeAiChatThread(payloadObj.thread ?? rawBody);
      if (!sanitized) {
        return jsonRes({ error: 'Invalid AI conversation thread payload.' }, 400);
      }
      const saved = await upsertAiThreadInD1(env.DB_AI, user.sub, user.email || '', sanitized);
      return jsonRes(saved);
    }

    if (pathname === '/api/ai/threads/empty-trash' && request.method === 'POST') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth);
      }
      const emptied = await emptyTrashedAiThreadsInD1(env.DB_AI, user.sub);
      return jsonRes(emptied);
    }

    const aiThreadRestoreMatch = /^\/api\/ai\/threads\/([a-zA-Z0-9_-]{6,80})\/restore$/.exec(pathname);
    if (aiThreadRestoreMatch && request.method === 'POST') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth);
      }
      const threadId = aiThreadRestoreMatch[1];
      if (!isValidAiThreadId(threadId)) {
        return jsonRes({ error: 'Invalid AI thread ID.' }, 400);
      }
      const restored = await restoreAiThreadInD1(env.DB_AI, user.sub, threadId);
      return jsonRes(restored);
    }

    const aiThreadMatch = /^\/api\/ai\/threads\/([a-zA-Z0-9_-]{6,80})$/.exec(pathname);
    if (aiThreadMatch && (request.method === 'PATCH' || request.method === 'DELETE')) {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth);
      }
      const threadId = aiThreadMatch[1];
      if (!isValidAiThreadId(threadId)) {
        return jsonRes({ error: 'Invalid AI thread ID.' }, 400);
      }
      if (request.method === 'DELETE') {
        const isPermanent =
          url.searchParams.get('permanent') === '1' ||
          url.searchParams.get('permanent') === 'true';
        if (isPermanent) {
          const deleted = await deleteAiThreadFromD1(env.DB_AI, user.sub, threadId);
          return jsonRes(deleted);
        }
        const softDeleted = await softDeleteAiThreadInD1(env.DB_AI, user.sub, threadId);
        return jsonRes(softDeleted);
      }
      let patchBody: { title?: string; pinned?: boolean };
      try {
        patchBody = (await request.json()) as { title?: string; pinned?: boolean };
      } catch {
        return jsonRes({ error: 'Invalid JSON payload.' }, 400);
      }
      const patched = await patchAiThreadMetaInD1(env.DB_AI, user.sub, threadId, {
        title: typeof patchBody.title === 'string' ? patchBody.title : undefined,
        pinned: typeof patchBody.pinned === 'boolean' ? patchBody.pinned : undefined,
      });
      return jsonRes(patched);
    }

    // 8. Server-side Multi-Model AI Reasoning (Cloudflare Workers AI default + Gemini/Gemma Lite + 10-min DESK_KV cache + Arisu 16-msg Memory + Auto-Fallback)
    if (pathname === '/api/ai/think' && request.method === 'POST') {
      const auth = await verifyAuth0Bearer(request, env);
      const user = auth.user;
      if (!auth.authenticated || !user) {
        return buildWorkerUnauthorizedResponse(auth);
      }
      const aiRateAllowed = await checkEdgeRateLimit(env, 'ai', user.sub, 30, 600);
      if (!aiRateAllowed) {
        return jsonRes(
          { error: 'Batas permintaan asisten AI tercapai sementara. Coba lagi dalam beberapa menit.' },
          429
        );
      }

      let body: {
        prompt?: string;
        docTitle?: string;
        docType?: DeskDocType;
        context?: string;
        lang?: string;
        model?: string;
        reasoningMode?: string;
        scope?: string;
        bypassCache?: boolean;
        memoryDigest?: string;
        quotedExcerpt?: string;
        historyMessages?: AiHistoryTurn[];
      };
      try {
        body = (await request.json()) as typeof body;
      } catch {
        return jsonRes({ error: 'Invalid JSON payload.' }, 400);
      }

      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt || prompt.length > 4000) {
        return jsonRes({ error: 'Prompt is required (max 4000 characters).' }, 400);
      }

      const startedAt = Date.now();
      const lang = body.lang === 'en' ? 'en' : 'id';
      const reasoningMode = normalizeAiReasoningMode(body.reasoningMode);
      const scope = normalizeAiContextScope(body.scope);
      const requestedModelSpec = resolveAuthorizedAiModel(body.model);
      // Privacy guard: AES-256 Komunikasi & Tim (chat, groups, contacts) active docs are never readable by AI
      const activeDocTypeExcluded = scope === 'active_doc' && isAiExcludedDocType(body.docType);
      const docContext = activeDocTypeExcluded
        ? ''
        : typeof body.context === 'string'
        ? body.context.slice(0, 12000)
        : '';
      const memoryDigest = typeof body.memoryDigest === 'string' ? body.memoryDigest.trim().slice(0, 2400) : '';
      const quotedExcerpt = typeof body.quotedExcerpt === 'string' ? body.quotedExcerpt.trim().slice(0, 360) : '';
      const safeHistory: AiHistoryTurn[] = Array.isArray(body.historyMessages)
        ? body.historyMessages
            .filter(
              (m): m is AiHistoryTurn =>
                Boolean(m) &&
                (m.role === 'user' || m.role === 'assistant') &&
                typeof m.content === 'string' &&
                m.content.trim().length > 0
            )
            .slice(-8)
            .map((m) => ({
              role: m.role,
              content: m.content.trim().slice(0, 1400),
            }))
        : [];
      const historyFingerprint = [
        memoryDigest,
        quotedExcerpt,
        ...safeHistory.map((h) => `${h.role}:${h.content}`),
      ]
        .filter(Boolean)
        .join('\u001e');

      const bypassCache = Boolean(body.bypassCache);
      const cacheKey = buildAiThinkCacheKey({
        modelId: requestedModelSpec.id,
        reasoningMode,
        scope,
        lang,
        docType: activeDocTypeExcluded ? 'docs' : body.docType || 'docs',
        prompt,
        context: docContext,
        historyFingerprint,
      });

      // Step 1: Check 10-minute isolated DESK_AI_KV Edge Cache (0 Neurons when hit; never touches DESK_KV!)
      if (!bypassCache) {
        const cachedRaw = await readAiEdgeCacheFromKv<Partial<AiThinkResponsePayload>>(
          env.DESK_AI_KV,
          cacheKey
        );
        if (cachedRaw && typeof cachedRaw.text === 'string' && cachedRaw.text.trim()) {
          return jsonRes({
            text: cachedRaw.text,
            reasoningTrace: cachedRaw.reasoningTrace ?? null,
            model: cachedRaw.model || requestedModelSpec.id,
            requestedModel: requestedModelSpec.id,
            provider: (cachedRaw.provider as AiProviderKind) || requestedModelSpec.provider,
            reasoningMode,
            cached: true,
            cacheTtlSeconds: AI_THINK_CACHE_TTL_SECONDS,
            fallbackUsed: Boolean(cachedRaw.fallbackUsed),
            fallbackReason: cachedRaw.fallbackReason ?? null,
            latencyMs: Math.max(1, Date.now() - startedAt),
          });
        }
      }

      const systemInstruction = buildAiReasoningSystemInstruction(
        reasoningMode,
        lang,
        scope,
        activeDocTypeExcluded ? 'docs' : body.docType
      );
      const fullPrompt = [
        scope === 'workspace'
          ? `VZ Desk Cross-Workspace Query (Non-Encrypted Workspace · active focus: "${body.docTitle || 'Workspace Hub'}")`
          : activeDocTypeExcluded
          ? `Active file is an AES-256 encrypted Komunikasi & Tim file and is NOT indexed or readable by AI.`
          : `Active VZ Desk file: "${body.docTitle || 'Untitled'}" (type: ${body.docType || 'docs'})`,
        memoryDigest ? `\n${memoryDigest}` : '',
        docContext ? `\n--- WORKSPACE / FILE CONTEXT ---\n${docContext}\n--- END CONTEXT ---` : '',
        quotedExcerpt ? `\n--- QUOTED MESSAGE BEING REPLIED TO ---\n"${quotedExcerpt}"\n--- END QUOTE ---` : '',
        `\nUser Request:\n${prompt}`,
      ]
        .filter(Boolean)
        .join('\n');

      const geminiApiKey = (env.GEMINI_API_KEY || '').trim();
      const cfAccountId = (env.CLOUDFLARE_ACCOUNT_ID || '').trim();
      const cfApiToken = (env.CLOUDFLARE_API_TOKEN || '').trim();

      const runWorkersAiModel = async (
        modelId: string
      ): Promise<{ rawText: string; separateReasoning?: string }> => {
        const modelSpec = resolveAuthorizedAiModel(modelId);
        const runPayload = buildWorkersAiRunPayload({
          model: modelSpec,
          reasoningMode,
          systemInstruction,
          historyMessages: safeHistory,
          userPrompt: fullPrompt,
        });
        if (env.AI && typeof env.AI.run === 'function') {
          const aiOutput = await env.AI.run(modelSpec.id, runPayload);
          return extractWorkersAiResponseText(aiOutput);
        }
        if (cfAccountId && cfApiToken) {
          const cfRes = await fetch(
            `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfAccountId)}/ai/run/${modelSpec.id}`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${cfApiToken}`,
              },
              body: JSON.stringify(runPayload),
            }
          );
          const cfData = await cfRes.json();
          if (!cfRes.ok) {
            throw new Error(`Cloudflare Workers AI HTTP ${cfRes.status}`);
          }
          return extractWorkersAiResponseText(cfData);
        }
        throw new Error('Workers AI binding [ai] belum aktif pada Worker ini.');
      };

      const runGeminiServerModel = async (
        modelId: string
      ): Promise<{ rawText: string; separateReasoning?: string }> => {
        if (!geminiApiKey) {
          throw new Error('Secret GEMINI_API_KEY belum terpasang di Cloudflare Worker.');
        }
        const modelSpec = resolveAuthorizedAiModel(modelId);
        const thinkingLevel = resolveGeminiThinkingLevelForMode(modelSpec, reasoningMode);
        const generationConfig: Record<string, unknown> = {};
        if (thinkingLevel) {
          generationConfig.thinkingConfig = { thinkingLevel };
        }
        const geminiContents = [
          ...safeHistory.map((h) => ({
            role: h.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: h.content }],
          })),
          { role: 'user', parts: [{ text: fullPrompt }] },
        ];
        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': geminiApiKey,
              'User-Agent': 'aistudio-build',
            },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemInstruction }] },
              contents: geminiContents,
              ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
            }),
          }
        );
        const data = (await geminiRes.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
          error?: { message?: string };
        };
        if (!geminiRes.ok) {
          throw new Error(data.error?.message || `Gemini API HTTP ${geminiRes.status}`);
        }
        const parts = data.candidates?.[0]?.content?.parts || [];
        const thoughtParts = parts.filter((p) => p.thought && p.text).map((p) => p.text || '');
        const answerParts = parts.filter((p) => !p.thought && p.text).map((p) => p.text || '');
        return {
          rawText: answerParts.join('').trim(),
          separateReasoning: thoughtParts.join('\n\n').trim() || undefined,
        };
      };

      let executedModelId = requestedModelSpec.id;
      let executedProvider: AiProviderKind = requestedModelSpec.provider;
      let fallbackUsed = false;
      let fallbackReason: string | null = null;
      let rawOutput: { rawText: string; separateReasoning?: string } | null = null;

      try {
        if (requestedModelSpec.provider === 'workers-ai') {
          try {
            rawOutput = await runWorkersAiModel(requestedModelSpec.id);
          } catch (primaryErr) {
            const primaryMsg = primaryErr instanceof Error ? primaryErr.message : 'Workers AI error';
            // Fallback 1: if user picked a heavier Workers AI model, try Llama 3.1 8B Fast first
            if (requestedModelSpec.id !== FALLBACK_WORKERS_AI_MODEL && (env.AI || (cfAccountId && cfApiToken))) {
              try {
                rawOutput = await runWorkersAiModel(FALLBACK_WORKERS_AI_MODEL);
                executedModelId = FALLBACK_WORKERS_AI_MODEL;
                executedProvider = 'workers-ai';
                fallbackUsed = true;
                fallbackReason = `Dialihkan ke ${FALLBACK_WORKERS_AI_MODEL} (${primaryMsg})`;
              } catch {
                // Fall through to Gemini Lite fallback
              }
            }
            // Fallback 2: fall back to Gemini Lite server if GEMINI_API_KEY is available
            if (!rawOutput && geminiApiKey) {
              rawOutput = await runGeminiServerModel(FALLBACK_GEMINI_SERVER_MODEL);
              executedModelId = FALLBACK_GEMINI_SERVER_MODEL;
              executedProvider = 'gemini-server';
              fallbackUsed = true;
              fallbackReason = `Auto-fallback ke ${FALLBACK_GEMINI_SERVER_MODEL} (${primaryMsg})`;
            } else if (!rawOutput) {
              throw primaryErr;
            }
          }
        } else {
          // Primary is Google Gemini / Gemma Lite Server -> auto-fallback to Workers AI if key missing or error
          try {
            rawOutput = await runGeminiServerModel(requestedModelSpec.id);
          } catch (primaryErr) {
            const primaryMsg = primaryErr instanceof Error ? primaryErr.message : 'Gemini API error';
            if (env.AI || (cfAccountId && cfApiToken)) {
              rawOutput = await runWorkersAiModel(FALLBACK_WORKERS_AI_MODEL);
              executedModelId = FALLBACK_WORKERS_AI_MODEL;
              executedProvider = 'workers-ai';
              fallbackUsed = true;
              fallbackReason = `Auto-fallback ke Workers AI (${primaryMsg})`;
            } else {
              throw primaryErr;
            }
          }
        }

        const parsedTrace = extractReasoningTrace(rawOutput.rawText);
        const finalReasoningTrace =
          rawOutput.separateReasoning || parsedTrace.reasoningTrace || null;
        const finalAnswer = parsedTrace.answer || rawOutput.rawText || '';

        const responsePayload: AiThinkResponsePayload = {
          text: finalAnswer,
          reasoningTrace: finalReasoningTrace,
          model: executedModelId,
          requestedModel: requestedModelSpec.id,
          provider: executedProvider,
          reasoningMode,
          cached: false,
          cacheTtlSeconds: AI_THINK_CACHE_TTL_SECONDS,
          fallbackUsed,
          fallbackReason,
          latencyMs: Math.max(1, Date.now() - startedAt),
        };

        if (finalAnswer.trim()) {
          await writeAiEdgeCacheToKv(
            env.DESK_AI_KV,
            cacheKey,
            responsePayload,
            AI_THINK_CACHE_TTL_SECONDS
          );
        }

        return jsonRes(responsePayload);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to generate AI analysis.';
        return jsonRes(
          {
            error:
              message ||
              'Layanan Penalaran AI belum tersedia (aktifkan binding [ai] Workers AI atau pasang secret GEMINI_API_KEY).',
          },
          503
        );
      }
    }

    // Never let unmatched /api/* routes fall through to SPA index.html
    if (pathname.startsWith('/api/')) {
      return jsonRes({ error: 'API endpoint not found.' }, 404);
    }

    // 9. Serve Static SPA Assets + Edge SEO Meta Injection for desk.vz.gay, all 17 <app>.vz.gay subdomains, view.vz.gay / pub.vz.gay & No-Index for /s/*
    const assetResponse = await env.ASSETS.fetch(request);
    const contentType = assetResponse.headers.get('content-type') || '';

    if (
      pathname.startsWith('/s/') ||
      pathname === '/moderation' ||
      pathname === '/abuse-inbox' ||
      isAdminDeployPath(pathname)
    ) {
      const nextHeaders = new Headers(assetResponse.headers);
      nextHeaders.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
      applySecurityHeaders(nextHeaders, contentType.includes('text/html'), isHttps);
      if (contentType.includes('text/html')) {
        const hostCtx = resolveHostContext(hostname, pathname, url.search);
        // Load unlisted document title + sanitized summary for WhatsApp/Telegram OG cards while keeping noindex!
        let unlistedDoc: DeskDocument | null = null;
        if (pathname.startsWith('/s/')) {
          const shareTok = pathname.replace(/^\/s\//, '').split('/')[0] || '';
          if (TOKEN_PATTERN.test(shareTok)) {
            unlistedDoc = await loadUnlistedDocByToken(env, shareTok, hostCtx.appType);
          }
        }
        const seo = buildSubdomainSeoMeta(hostCtx, { activeDoc: unlistedDoc });
        const html = await assetResponse.text();
        return new Response(injectSeoIntoHtml(html, seo), {
          status: assetResponse.status,
          headers: nextHeaders,
        });
      }
      return new Response(assetResponse.body, { status: assetResponse.status, headers: nextHeaders });
    }

    if (contentType.includes('text/html')) {
      const hostCtx = resolveHostContext(hostname, pathname, url.search);

      // Published UGC article/document on view.vz.gay or pub.vz.gay
      if (hostname === UGC_CANONICAL_HOST || hostname === UGC_ALIAS_HOST) {
        const slug = sanitizeSlug(pathname.replace(/^\/+|\/+$/g, '').split('/')[0] || '');
        if (slug) {
          const doc = await loadPublishedDocBySlug(env, slug);
          if (doc) {
            const seo = buildSubdomainSeoMeta(hostCtx, { publishedDoc: doc });
            const html = await assetResponse.text();
            const nextHeaders = new Headers(assetResponse.headers);
            nextHeaders.set('X-Robots-Tag', 'index, follow');
            applySecurityHeaders(nextHeaders, true, isHttps);
            return new Response(injectSeoIntoHtml(html, seo), { status: 200, headers: nextHeaders });
          }
        }
      }

      // Dynamic SSR SEO for desk.vz.gay, all 17 <app>.vz.gay subdomains, and view.vz.gay directory root
      const seo = buildSubdomainSeoMeta(hostCtx);
      const html = await assetResponse.text();
      const nextHeaders = new Headers(assetResponse.headers);
      nextHeaders.set('X-Robots-Tag', seo.robots);
      nextHeaders.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      applySecurityHeaders(nextHeaders, true, isHttps);
      return new Response(injectSeoIntoHtml(html, seo), {
        status: assetResponse.status,
        headers: nextHeaders,
      });
    }

    const assetHeaders = new Headers(assetResponse.headers);
    if (pathname === '/sw.js' || pathname === '/manifest.webmanifest') {
      assetHeaders.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    }
    applySecurityHeaders(assetHeaders, false, isHttps);
    return new Response(assetResponse.body, {
      status: assetResponse.status,
      headers: assetHeaders,
    });
  },
};
