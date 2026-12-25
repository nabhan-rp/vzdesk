import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import { createDefaultPayloadForType, createSeedDocuments } from './src/data/seedDocuments';
import {
  buildSitemapXml,
  buildUgcSeoMeta,
  createDefaultSharePolicy,
  escalationEmailForCategory,
  evaluateDocumentAccess,
  isAdminDeployPath,
  isPublicHttpTargetUrl,
  isValidDocType,
  isValidEmailFormat,
  normalizeSsoEmail,
  resolveHostContext,
  sanitizeSlug,
  UGC_ALIAS_HOST,
  UGC_CANONICAL_HOST,
  validateAbuseReportPayload,
} from './src/utils/hybridRouter';
import {
  appendActivityEntry,
  createActivityId,
  describeDocumentPatchActivity,
  describeSharingActivity,
  ensureInitialActivityLog,
  normalizeActivityActor,
  stripPrivateActivityForPublic,
  type ActivityActor,
} from './src/utils/activityLog';
import {
  isOwnerSsoEmail,
  sendBrevoAbuseNotifications,
  TICKET_ID_PATTERN,
} from './src/utils/brevoAbuseMailer';
import {
  requireDeskAuth,
  resolveExpressAuth,
  type AuthenticatedExpressRequest,
} from './src/utils/expressAuthMiddleware';
import {
  fetchVzAccountUserInfo,
  verifyAuth0Token,
  type VerifiedDeskUser,
} from './src/utils/auth0JwtVerify';
import {
  buildDeskSessionCookie,
  buildDualIdentityCandidates,
  buildUserSummaryResponse,
  buildVzAuthorizeUrl,
  constantTimeEqual,
  generatePkceCodeVerifier,
  generateRandomOidcToken,
  matchesDualIdentityEmail,
  matchesDualIdentityOwner,
  normalizeIssuerUrl,
  parseSessionCookie,
  resolveVzOidcRedirectUri,
  sanitizeSessionAccessToken,
  sanitizeVzDeskReturnTo,
  VZ_ACCOUNTS_ISSUER,
  VZ_DESK_OIDC_CLIENT_ID,
  VZ_MYACCOUNT_URL,
} from './src/utils/vzOidcAuth';
import {
  filterMailPacketsForUser,
  filterShortlinksForUser,
} from './src/utils/ecosystemOwnership';
import {
  extractTokCanonicalInfo,
  findExistingShortlinkForTokUrl,
  resolveCandidateShortUrl,
  resolveCandidateTargetUrl,
} from './src/utils/shortlinkDedup';
import {
  ANF_CLOUD_BACKUP_MAX_BYTES,
  ANF_CLOUD_BACKUP_MAX_ITEMS,
  ANF_CLOUD_BACKUP_MAX_TOTAL_BYTES,
  decodeAnfBase64ToBytes,
  validateDeskGeneratedAnfForCloudBackup,
} from './src/utils/vaultCrypto';
import {
  applyOwnershipTransfer,
  sanitizeDocumentTags,
  validateOwnershipTransfer,
} from './src/utils/ownershipAndTags';
import {
  buildLlmsTxt,
  buildSubdomainWebManifest,
  resolveSubdomainIconKey,
} from './src/utils/seoManager';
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
} from './src/utils/securityPolicy';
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
  type AiChatThread,
  type AiHistoryTurn,
  type AiProviderKind,
  type AiThinkResponsePayload,
} from './src/utils/aiReasoningEngine';
import { isValidAiThreadId, sanitizeAiChatThread } from './cloudflare/d1/aiStore';
import {
  applyUserFormPreferencesToNewForm,
  evaluateFormAcceptanceGate,
  gradeFormSubmission,
  normalizeFormPreferences,
  normalizeFormSettings,
  sanitizeEmbeddedFormAttachments,
  sanitizeFormDataForPublic,
} from './src/utils/formEngine';
import {
  BUG_TICKET_PATTERN,
  sendBrevoBugNotifications,
  validateBugReportPayload,
} from './src/utils/bugReportHelper';
import { renderAppIconSvg, renderOgCardSvg } from './src/utils/ogSvgGenerator';
import {
  detectAndValidateImageBinary,
  MAX_WORKSPACE_ASSETS_PER_USER,
  resolveUniqueAssetVirtualPath,
  sanitizeAssetFileName,
} from './src/utils/workspaceAssets';
import {
  MAX_CUSTOM_FONTS_PER_USER,
  validateCustomFontFile,
} from './src/utils/customFonts';
import {
  buildDocumentSummaryForList,
  extractOversizedBase64Assets,
  mergeFormDataPreservingResponses,
  prepareDocumentForTieredStorage,
  prepareRevisionForTieredStorage,
  type DocumentPayloadChunkRow,
} from './src/utils/storageTiering';
import {
  findChannelByShareToken,
  filterChatDocForCaller,
  mergeChannelScopedChatUpdate,
  normalizeChannelShares,
  resolveChatAccessForCaller,
  resolveUnlistedRole,
  type ChatAccessResolution,
} from './src/utils/commChannelAccess';
import {
  canUserModerateChannel,
  resolveUserChatRole,
  validateChatMessageMentions,
  validateIncomingChatPatchMentions,
} from './src/utils/chatNotificationEngine';
import {
  patchContainsInlineImageDataUrl,
  sanitizeGuestDisplayName,
  sanitizeUnlistedEditorPatch,
} from './src/utils/unlistedCollabPolicy';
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
} from './src/utils/safetyPolicy';
import { isAppendOnlyDocType } from './src/utils/cowDeltaEngine';
import { deduplicateCollaborators, resolveSocketPeerRole } from './src/utils/presenceDedupe';
import { sanitizeVaultAuditMeta } from './src/utils/logExportEngine';
import { LocalUnifiedLogStore } from './src/utils/serverUnifiedLogStore';
import {
  countPhysicalBlobReferences,
  evaluatePermanentDeleteRefCount,
  findExistingPhysicalBlobBySha256,
  resolveShortcutTargetStatus,
  type RefCountedBlobRecord,
} from './src/utils/r2RefCountEngine';
import {
  purgeAllChatChannelHistory,
  scrubChatMessagesInChannel,
} from './src/utils/chatModerationEngine';
import type {
  AbuseModerationAction,
  AbuseReportRecord,
  Auth0PublicConfig,
  BugReportRecord,
  CloudAnfBackupItem,
  CollaboratorPresence,
  DeskDocType,
  DeskDocument,
  DocumentPublicComment,
  EcosystemFileRecord,
  EcosystemMailPacket,
  EcosystemShortlink,
  EcosystemSyncResponse,
  FormPreferencesConfig,
  FormResponseRecord,
  PlatformBanRecord,
  SharedBucket,
  SharePolicy,
  ShareRole,
  ShareVisibility,
  UserBlockRecord,
  UserCustomFont,
  UnifiedAuditLogEvent,
  UnifiedLogDomain,
  WorkspaceAssetItem,
} from './src/types/desk';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const PUBLIC_AUTH0_SPA_CLIENT_ID = 'SD97tiMzc5D7oIrpVVWf6UN5xX0xjLBO';

const ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const TOKEN_PATTERN = /^[a-zA-Z0-9_-]{6,96}$/;

// Strict host allowlist for ecosystem proxy (prevents SSRF)
const ECOSYSTEM_HOSTS = {
  mail: 'https://mail.vz.gay',
  links: 'https://links.vz.gay',
  files: 'https://files.vz.gay',
} as const;

// Local D1-compatible disk persistence
const DATA_DIR = path.resolve(process.cwd(), '.vz-desk-data');
const DATA_FILE = path.join(DATA_DIR, 'workspace.store');
const LINKS_CACHE_FILE = path.join(DATA_DIR, 'ecosystem-links.store');
const ABUSE_REPORTS_FILE = path.join(DATA_DIR, 'abuse-reports.store');
const BUG_REPORTS_FILE = path.join(DATA_DIR, 'bug-reports.store');
const SHARED_BUCKETS_FILE = path.join(DATA_DIR, 'shared-buckets.store');
const USER_BLOCKS_FILE = path.join(DATA_DIR, 'user-blocks.store');
const PLATFORM_BANS_FILE = path.join(DATA_DIR, 'platform-bans.store');
const VAULT_BACKUPS_FILE = path.join(DATA_DIR, 'vault-backups.store');
const WORKSPACE_ASSETS_META_FILE = path.join(DATA_DIR, 'workspace-assets.store');
const WORKSPACE_FONTS_META_FILE = path.join(DATA_DIR, 'workspace-fonts.store');
const USER_FORM_PREFERENCES_FILE = path.join(DATA_DIR, 'user-form-preferences.store');
const USER_FORM_DRAFTS_FILE = path.join(DATA_DIR, 'user-form-drafts.store');
// Isolated local mirror of 23rd D1 database (`vzdesk_ai_db` · `DB_AI`) — completely separate from workspace.store
const AI_THREADS_FILE = path.join(DATA_DIR, 'vzdesk-ai-threads.store');
const R2_ASSETS_DIR = path.resolve(DATA_DIR, 'r2-assets');
const R2_FONTS_DIR = path.resolve(DATA_DIR, 'r2-fonts');
const R2_OBJECT_ID_PATTERN = /^(ast|fnt)_[a-zA-Z0-9_-]{8,72}$/;

interface StoredR2Asset extends WorkspaceAssetItem {
  ownerSub: string;
  localFileName: string;
}

interface StoredR2Font extends UserCustomFont {
  ownerSub: string;
  localFileName: string;
}

function loadStoredR2Assets(): StoredR2Asset[] {
  try {
    if (fs.existsSync(WORKSPACE_ASSETS_META_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(WORKSPACE_ASSETS_META_FILE, 'utf8'));
      if (Array.isArray(parsed)) return parsed as StoredR2Asset[];
    }
  } catch {
    // ignore
  }
  return [];
}

function saveStoredR2Assets(items: StoredR2Asset[]): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(WORKSPACE_ASSETS_META_FILE, JSON.stringify(items, null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function loadStoredR2Fonts(): StoredR2Font[] {
  try {
    if (fs.existsSync(WORKSPACE_FONTS_META_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(WORKSPACE_FONTS_META_FILE, 'utf8'));
      if (Array.isArray(parsed)) return parsed as StoredR2Font[];
    }
  } catch {
    // ignore
  }
  return [];
}

function saveStoredR2Fonts(items: StoredR2Font[]): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(WORKSPACE_FONTS_META_FILE, JSON.stringify(items, null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function resolveConfinedPath(baseDir: string, fileName: string): string | null {
  const safeBase = path.basename(fileName);
  const resolved = path.resolve(baseDir, safeBase);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function decodeBase64PayloadNode(rawInput: string, maxBytes: number): Uint8Array | null {
  const cleaned = String(rawInput || '')
    .replace(/^data:[^;]+;base64,/i, '')
    .replace(/\s+/g, '');
  if (!cleaned || cleaned.length > Math.ceil((maxBytes * 4) / 3) + 64) {
    return null;
  }
  try {
    const buf = Buffer.from(cleaned, 'base64');
    if (buf.length === 0 || buf.length > maxBytes) return null;
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  } catch {
    return null;
  }
}

function stripOwnerMeta<T extends { ownerSub?: string; localFileName?: string }>(
  item: T
): Omit<T, 'ownerSub' | 'localFileName'> {
  const { ownerSub: _o, localFileName: _l, ...clean } = item;
  return clean;
}

function ensureSharePolicy(doc: DeskDocument, seedById?: Map<string, DeskDocument>): DeskDocument {
  if (doc.sharing && typeof doc.sharing.visibility === 'string') {
    return doc;
  }
  const seedMatch = seedById?.get(doc.id);
  if (seedMatch?.sharing) {
    return {
      ...doc,
      sharing: seedMatch.sharing,
    };
  }
  return {
    ...doc,
    sharing: createDefaultSharePolicy(`tok_${doc.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)}_${crypto.randomBytes(4).toString('hex')}`),
  };
}

function loadDocumentsFromStore(): Map<string, DeskDocument> {
  const map = new Map<string, DeskDocument>();
  const seeds = createSeedDocuments();
  const seedById = new Map(seeds.map((s) => [s.id, s]));
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw) as DeskDocument[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        let changed = false;
        for (const doc of parsed) {
          if (doc && typeof doc.id === 'string' && isValidDocType(doc.type)) {
            const hadSharing = Boolean(doc.sharing && typeof doc.sharing.visibility === 'string');
            const hadActivity = Array.isArray(doc.activityLog) && doc.activityLog.length > 0;
            const upgraded = ensureSharePolicy(doc, seedById);
            if (
              (upgraded.id === 'doc-vz-desk-guide' || upgraded.id === 'press-quarterly-bulletin') &&
              !upgraded.sharing.unlistedCanEdit
            ) {
              upgraded.sharing = {
                ...upgraded.sharing,
                visibility: upgraded.id === 'press-quarterly-bulletin' ? 'unlisted' : upgraded.sharing.visibility,
                unlistedRole: 'editor',
                unlistedCanEdit: true,
              };
              changed = true;
            }
            if (!hadActivity) {
              upgraded.activityLog = ensureInitialActivityLog(upgraded);
            }
            if (!hadSharing || !hadActivity) changed = true;
            map.set(doc.id, upgraded);
          }
        }
        // Ensure newly added 17-app starter files exist alongside user docs
        for (const seed of seeds) {
          if (!map.has(seed.id)) {
            map.set(seed.id, { ...seed, activityLog: ensureInitialActivityLog(seed) });
            changed = true;
          }
        }
        if (changed) persistDocumentsToStore(map);
        return map;
      }
    }
  } catch {
    // Fall back to deterministic seed documents
  }

  for (const doc of seeds) {
    map.set(doc.id, { ...doc, activityLog: ensureInitialActivityLog(doc) });
  }
  persistDocumentsToStore(map);
  return map;
}

function resolveServerCommSecret(): string {
  return (process.env.DESK_COMM_AT_REST_KEY || '').trim();
}

let persistDocsQueue: Promise<void> = Promise.resolve();

function persistDocumentsToStore(docs: Map<string, DeskDocument>): void {
  const snapshot = Array.from(docs.values());
  const commSecret = resolveServerCommSecret();
  persistDocsQueue = persistDocsQueue
    .then(async () => {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const toWrite = commSecret
        ? await Promise.all(snapshot.map((d) => protectCommDocumentForStorage(d, commSecret)))
        : snapshot;
      fs.writeFileSync(DATA_FILE, JSON.stringify(toWrite, null, 2), 'utf8');
    })
    .catch(() => {
      // Ignore read-only filesystem errors gracefully
    });
}

async function hydrateEncryptedCommDocsInStore(docs: Map<string, DeskDocument>): Promise<void> {
  const commSecret = resolveServerCommSecret();
  if (!commSecret) return;
  for (const [id, doc] of Array.from(docs.entries())) {
    const plain = await unprotectCommDocumentFromStorage(doc, commSecret);
    docs.set(id, plain);
  }
}

interface OwnedShortlinkRecord extends EcosystemShortlink {
  ownerSub?: string;
  ownerEmail?: string;
}

interface StoredCloudAnfBackup extends CloudAnfBackupItem {
  ownerSub: string;
  anfBase64: string;
}

function loadLocalShortlinks(): OwnedShortlinkRecord[] {
  try {
    if (fs.existsSync(LINKS_CACHE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LINKS_CACHE_FILE, 'utf8')) as OwnedShortlinkRecord[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

function saveLocalShortlinks(links: OwnedShortlinkRecord[]): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(LINKS_CACHE_FILE, JSON.stringify(links, null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function loadVaultBackups(): StoredCloudAnfBackup[] {
  try {
    if (fs.existsSync(VAULT_BACKUPS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(VAULT_BACKUPS_FILE, 'utf8')) as StoredCloudAnfBackup[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

function saveVaultBackups(items: StoredCloudAnfBackup[]): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(VAULT_BACKUPS_FILE, JSON.stringify(items, null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function loadAbuseReports(): AbuseReportRecord[] {
  try {
    if (fs.existsSync(ABUSE_REPORTS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ABUSE_REPORTS_FILE, 'utf8')) as AbuseReportRecord[];
      if (Array.isArray(parsed)) return parsed.slice(0, 500);
    }
  } catch {
    // ignore
  }
  return [];
}

function saveAbuseReports(reports: AbuseReportRecord[]): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(ABUSE_REPORTS_FILE, JSON.stringify(reports.slice(0, 500), null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function loadBugReports(): BugReportRecord[] {
  try {
    if (fs.existsSync(BUG_REPORTS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(BUG_REPORTS_FILE, 'utf8')) as BugReportRecord[];
      if (Array.isArray(parsed)) return parsed.slice(0, 500);
    }
  } catch {
    // ignore
  }
  return [];
}

function saveBugReports(reports: BugReportRecord[]): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(BUG_REPORTS_FILE, JSON.stringify(reports.slice(0, 500), null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function loadSharedBuckets(): SharedBucket[] {
  try {
    if (fs.existsSync(SHARED_BUCKETS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SHARED_BUCKETS_FILE, 'utf8')) as SharedBucket[];
      if (Array.isArray(parsed)) return parsed.slice(0, 200);
    }
  } catch {
    // ignore
  }
  return [];
}

function saveSharedBuckets(buckets: SharedBucket[]): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SHARED_BUCKETS_FILE, JSON.stringify(buckets.slice(0, 200), null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function loadUserBlocks(): UserBlockRecord[] {
  try {
    if (fs.existsSync(USER_BLOCKS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(USER_BLOCKS_FILE, 'utf8')) as UserBlockRecord[];
      if (Array.isArray(parsed)) return parsed.slice(0, 5000);
    }
  } catch {
    // ignore
  }
  return [];
}

function saveUserBlocks(blocks: UserBlockRecord[]): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(USER_BLOCKS_FILE, JSON.stringify(blocks.slice(0, 5000), null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function loadPlatformBans(): PlatformBanRecord[] {
  try {
    if (fs.existsSync(PLATFORM_BANS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PLATFORM_BANS_FILE, 'utf8')) as PlatformBanRecord[];
      if (Array.isArray(parsed)) return parsed.slice(0, 2000);
    }
  } catch {
    // ignore
  }
  return [];
}

function savePlatformBans(bans: PlatformBanRecord[]): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(PLATFORM_BANS_FILE, JSON.stringify(bans.slice(0, 2000), null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function loadUserFormPreferencesStore(): Record<string, FormPreferencesConfig> {
  try {
    if (fs.existsSync(USER_FORM_PREFERENCES_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(USER_FORM_PREFERENCES_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const out: Record<string, FormPreferencesConfig> = {};
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          out[k] = normalizeFormPreferences(v as Partial<FormPreferencesConfig>);
        }
        return out;
      }
    }
  } catch {
    // ignore
  }
  return {};
}

function saveUserFormPreferencesStore(store: Record<string, FormPreferencesConfig>): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(USER_FORM_PREFERENCES_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function resolveUserFormPreferencesKey(caller: { sub?: string; email?: string }): string {
  const email = normalizeSsoEmail(caller.email || '');
  if (email) return `email:${email}`;
  const sub = String(caller.sub || '').trim().toLowerCase();
  return sub ? `sub:${sub}` : 'anonymous';
}

interface StoredCloudFormDraft {
  values: Record<string, string>;
  otherInputs: Record<string, string>;
  respondentEmail: string;
  pageIdx: number;
  chatDraftText?: string;
  updatedAt: number;
}

function loadUserFormDraftsStore(): Record<string, StoredCloudFormDraft> {
  try {
    if (fs.existsSync(USER_FORM_DRAFTS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(USER_FORM_DRAFTS_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, StoredCloudFormDraft>;
      }
    }
  } catch {
    // ignore
  }
  return {};
}

function saveUserFormDraftsStore(store: Record<string, StoredCloudFormDraft>): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(USER_FORM_DRAFTS_FILE, JSON.stringify(store), 'utf8');
  } catch {
    // ignore
  }
}

function sanitizeCloudFormDraft(
  raw: unknown,
  targetDoc?: DeskDocument
): StoredCloudFormDraft | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const formData = targetDoc?.type === 'forms' ? targetDoc.formData : undefined;
  const fSettings = formData ? normalizeFormSettings(formData) : null;
  if (fSettings && !fSettings.allowSaveDraft) return null;

  const disallowedFieldIds = new Set<string>();
  if (formData?.fields) {
    for (const f of formData.fields) {
      if (f.allowAutoSave === false) disallowedFieldIds.add(f.id);
    }
  }

  const cleanRecord = (src: unknown, maxLen: number): Record<string, string> => {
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

  return {
    values: cleanRecord(obj.values, 20_000),
    otherInputs: cleanRecord(obj.otherInputs, 1_000),
    respondentEmail:
      typeof obj.respondentEmail === 'string' ? obj.respondentEmail.slice(0, 254) : '',
    pageIdx:
      typeof obj.pageIdx === 'number' && Number.isFinite(obj.pageIdx)
        ? Math.max(0, Math.min(500, Math.floor(obj.pageIdx)))
        : 0,
    chatDraftText:
      typeof obj.chatDraftText === 'string' ? obj.chatDraftText.slice(0, 4_000) : '',
    updatedAt:
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
        ? obj.updatedAt
        : Date.now(),
  };
}

const documentsStore = loadDocumentsFromStore();
const r2AssetsStore = loadStoredR2Assets();
const r2FontsStore = loadStoredR2Fonts();
const localDocChunksStore = new Map<string, DocumentPayloadChunkRow[]>();
const localDocR2BlobsStore = new Map<string, Uint8Array>();
const localDocRevisionsStore = new Map<string, Array<{ id: string; version: number; encoding: string; r2ObjectKey: string | null; createdAt: string }>>();
let localShortlinksStore: OwnedShortlinkRecord[] = loadLocalShortlinks();
let localVaultBackupsStore: StoredCloudAnfBackup[] = loadVaultBackups();
const abuseReportsStore = loadAbuseReports();
const bugReportsStore = loadBugReports();
let sharedBucketsStore = loadSharedBuckets();
let userBlocksStore: UserBlockRecord[] = loadUserBlocks();
let platformBansStore: PlatformBanRecord[] = loadPlatformBans();
const userFormPreferencesStore: Record<string, FormPreferencesConfig> = loadUserFormPreferencesStore();
const userFormDraftsStore: Record<string, StoredCloudFormDraft> = loadUserFormDraftsStore();
const unifiedLogStore = new LocalUnifiedLogStore(DATA_DIR);
const abuseRateWindow = new Map<string, number[]>();
const formRateWindow = new Map<string, number[]>();

function getActiveBanForCaller(caller: { sub?: string; email?: string; emailVerified?: boolean }): PlatformBanRecord | null {
  const trustedEmail = caller.emailVerified === false ? undefined : caller.email;
  if (isOwnerSsoEmail(trustedEmail, process.env.ADMIN_OWNER_EMAIL)) return null;
  return findActivePlatformBan({ sub: caller.sub, email: trustedEmail || caller.email }, platformBansStore);
}

function getBlocksForCaller(caller: { sub?: string; email?: string; emailVerified?: boolean }): UserBlockRecord[] {
  const cleanEmail = normalizeSafetyEmail(caller.emailVerified === false ? undefined : caller.email);
  return userBlocksStore.filter(
    (b) =>
      (Boolean(caller.sub) && b.blockerSub === caller.sub) ||
      (Boolean(cleanEmail) && normalizeSafetyEmail(b.blockerEmail) === cleanEmail)
  );
}

async function offloadBase64AssetLocal(
  ownerSub: string,
  input: {
    bytes: Uint8Array;
    mimeType: string;
    suggestedExt: string;
    docId: string;
  }
): Promise<string | null> {
  const suggestedFileName = `embedded_${input.docId.slice(0, 12)}.${input.suggestedExt || 'png'}`;
  const check = detectAndValidateImageBinary(suggestedFileName, input.mimeType, input.bytes);
  if (!check.valid || !check.format || !check.mimeType) return null;

  const sha256 = crypto.createHash('sha256').update(input.bytes).digest('hex');
  const effectiveOwner = ownerSub || 'local-dev-user';
  const existing = r2AssetsStore.find(
    (a) =>
      a.ownerSub === effectiveOwner &&
      !a.trashedAt &&
      (a.sha256 === sha256 || a.originalSha256 === sha256)
  );
  if (existing) {
    return existing.remoteUrl || `/api/assets/file/${existing.id}`;
  }

  const cleanFileName = sanitizeAssetFileName(suggestedFileName);
  const activeOwned = r2AssetsStore.filter((a) => a.ownerSub === effectiveOwner && !a.trashedAt);
  const pathResolution = resolveUniqueAssetVirtualPath(cleanFileName, sha256, activeOwned);
  const ownerHash = crypto.createHash('sha256').update(effectiveOwner).digest('hex').slice(0, 16);
  const assetId = `ast_${sha256.slice(0, 12)}_${crypto.randomBytes(8).toString('hex')}`;
  const ext = check.format === 'jpeg' ? 'jpg' : check.format;
  const localFileName = `${assetId}.${ext}`;
  const r2Key = `users/${ownerHash}/assets/${localFileName}`;
  const diskPath = resolveConfinedPath(R2_ASSETS_DIR, localFileName);
  if (!diskPath) return null;
  if (!fs.existsSync(R2_ASSETS_DIR)) fs.mkdirSync(R2_ASSETS_DIR, { recursive: true });
  fs.writeFileSync(diskPath, input.bytes);

  const entry: StoredR2Asset = {
    id: assetId,
    ownerSub: effectiveOwner,
    localFileName,
    fileName: pathResolution.finalFileName,
    virtualPath: pathResolution.virtualPath,
    mimeType: check.mimeType,
    format: check.format,
    sizeBytes: input.bytes.byteLength,
    sha256,
    dataUrl: '',
    r2Key,
    remoteUrl: `/api/assets/file/${assetId}`,
    storageBackend: 'r2',
    uploadedAt: new Date().toISOString(),
  };
  r2AssetsStore.unshift(entry);
  saveStoredR2Assets(r2AssetsStore);
  return entry.remoteUrl || `/api/assets/file/${assetId}`;
}

async function saveDocumentTieredLocal(doc: DeskDocument): Promise<DeskDocument> {
  const ownerSub = doc.ownerSub || 'local-dev-user';
  const extracted = await extractOversizedBase64Assets(doc, (assetInput) =>
    offloadBase64AssetLocal(ownerSub, assetInput)
  );
  const plan = await prepareDocumentForTieredStorage(extracted.doc, {
    commSecret: resolveServerCommSecret() || 'vz-desk-local-dev-comm-key',
    hasR2: true,
    totalFormResponses:
      extracted.doc.type === 'forms' ? extracted.doc.formData?.responses?.length : undefined,
  });
  if (plan.tier === 'd1_chunked' && plan.chunks.length > 0) {
    localDocChunksStore.set(doc.id, plan.chunks);
  } else if (plan.shouldClearChunks) {
    localDocChunksStore.delete(doc.id);
  }
  if (plan.tier === 'r2_offload' && plan.r2ObjectKey && plan.r2Bytes) {
    localDocR2BlobsStore.set(plan.r2ObjectKey, plan.r2Bytes);
  }
  documentsStore.set(plan.cleanDoc.id, plan.cleanDoc);
  persistDocumentsToStore(documentsStore);
  return plan.cleanDoc;
}

interface PendingWsTicket {
  docId: string;
  user: {
    sub: string;
    name: string;
    email: string;
    emailVerified?: boolean;
    color: string;
  };
  canWrite: boolean;
  isGuest?: boolean;
  isUnlistedSession?: boolean;
  channelShareToken?: string;
  expiresAt: number;
}

const pendingWsTickets = new Map<string, PendingWsTicket>();

const ALLOWED_WS_PATCH_KEYS = new Set<string>([
  'title',
  'folder',
  'starred',
  'docContent',
  'docSettings',
  'sheetData',
  'presentationData',
  'flowchartData',
  'formData',
  'diaryData',
  'pressData',
  'drawData',
  'craftData',
  'designData',
  'motionData',
  'mathData',
  'ekonometricsData',
  'metricsData',
  'chatData',
  'groupsData',
  'contactsData',
]);

function filterAllowedWsPatch(patch: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (ALLOWED_WS_PATCH_KEYS.has(k)) {
      clean[k] = v;
    }
  }
  return clean;
}

function isAllowedWsOrigin(originHeader: string | undefined, requestHost: string): boolean {
  if (!originHeader) return false;
  let parsed: URL;
  try {
    parsed = new URL(originHeader);
  } catch {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  const reqHostname = requestHost.split(':')[0].toLowerCase();
  if (host === reqHostname) return true;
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

const localMailStore: EcosystemMailPacket[] = [
  {
    id: 'pkt-01',
    from: 'nadia@imy.li',
    to: 'tim@imy.li',
    subject: 'Review Panduan & Publikasi view.vz.gay',
    snippet: 'Draf panduan pengguna di desk.vz.gay sudah rapi. Siap dibagikan lewat tautan view.vz.gay.',
    receivedAt: '2026-11-25T09:15:00.000Z',
    ttlHours: 72,
  },
  {
    id: 'pkt-02',
    from: 'raka@imy.li',
    to: 'tim@imy.li',
    subject: 'Lampiran Aset Presentasi Q4',
    snippet: 'Berkas presentasi dan arsip terenkripsi .anf sudah diunggah ke VZ Files untuk ditinjau bersama.',
    receivedAt: '2026-11-25T08:05:00.000Z',
    ttlHours: 72,
  },
];

const localFilesPreview: EcosystemFileRecord[] = [
  {
    hash: 'vf_92a8c1f0e3',
    name: 'vz-desk-brand-kit-2026.zip',
    size: 4820992,
    url: 'https://files.vz.gay/?hash=vf_92a8c1f0e3',
    sourceType: 'vikingfile',
    profileLabel: 'Ruang Kerja Utama',
    createdAt: '2026-11-24T16:40:00.000Z',
  },
  {
    hash: 'vf_77b41d2e8a',
    name: 'arsip-proyek-q4.anf',
    size: 98304,
    url: 'https://files.vz.gay/?hash=vf_77b41d2e8a',
    sourceType: 'anf-vault',
    profileLabel: 'Brankas .anf',
    createdAt: '2026-11-25T07:10:00.000Z',
  },
  {
    hash: 'vf_31c09e5a11',
    name: 'laporan-penjualan-q4.csv',
    size: 24576,
    url: 'https://files.vz.gay/?hash=vf_31c09e5a11',
    sourceType: 'vzfiles',
    profileLabel: 'Dokumen Tim',
    createdAt: '2026-11-25T09:00:00.000Z',
  },
];

interface LocalOidcPkceEntry {
  codeVerifier: string;
  nonce: string;
  returnTo: string;
  redirectUri: string;
  clientId: string;
  createdAt: number;
}

interface LocalDeskSessionEntry {
  user: VerifiedDeskUser;
  accessToken?: string;
  expiresAt: number;
}

const localOidcPkceStore = new Map<string, LocalOidcPkceEntry>();
const localDeskSessionStore = new Map<string, LocalDeskSessionEntry>();
const EXPRESS_SESSION_TTL_SEC = 60 * 60 * 24 * 14;

function hashSessionTokenLocal(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

async function resolveLocalExpressSessionCookie(
  rawSessionToken: string
): Promise<{ user: VerifiedDeskUser; accessToken?: string } | null> {
  const hash = hashSessionTokenLocal(rawSessionToken);
  const entry = localDeskSessionStore.get(hash);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    localDeskSessionStore.delete(hash);
    return null;
  }
  return { user: entry.user, accessToken: entry.accessToken };
}

function resolveServerOidcConfig() {
  const issuer = normalizeIssuerUrl(
    process.env.OIDC_ISSUER || process.env.AUTH0_DOMAIN || process.env.VITE_AUTH0_DOMAIN || VZ_ACCOUNTS_ISSUER
  );
  const domain = issuer.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const clientId = (
    process.env.OIDC_CLIENT_ID ||
    process.env.AUTH0_CLIENT_ID ||
    process.env.VITE_AUTH0_CLIENT_ID ||
    VZ_DESK_OIDC_CLIENT_ID
  ).trim();
  const audience = (
    process.env.OIDC_AUDIENCE ||
    process.env.AUTH0_AUDIENCE ||
    process.env.VITE_AUTH0_AUDIENCE ||
    ''
  ).trim();
  const myAccountUrl = (process.env.MYACCOUNT_URL || VZ_MYACCOUNT_URL).trim();
  return { issuer, domain, clientId, audience, myAccountUrl };
}

async function resolveCallerFromRequest(req: express.Request): Promise<{
  sub?: string;
  legacyAuth0Sub?: string;
  email?: string;
  vzMail?: string;
  emailVerified?: boolean;
  name?: string;
  username?: string;
  rawBearer?: string;
  provider?: 'auth0';
}> {
  const existingAuth = (req as AuthenticatedExpressRequest).deskAuth;
  const auth =
    existingAuth ??
    (await resolveExpressAuth(req, {
      resolveSessionCookie: resolveLocalExpressSessionCookie,
    }));
  if (auth.authenticated && auth.user) {
    return {
      sub: auth.user.sub,
      legacyAuth0Sub: auth.user.legacyAuth0Sub,
      email: auth.user.email,
      vzMail: auth.user.vzMail,
      emailVerified: auth.user.emailVerified,
      name: auth.user.name,
      username: auth.user.username,
      rawBearer: auth.rawToken ?? undefined,
      provider: 'auth0',
    };
  }
  return { rawBearer: auth.rawToken ?? undefined };
}

function isStarterSeedDocument(doc: DeskDocument): boolean {
  const ownerEmail = normalizeSsoEmail(doc.ownerEmail || '');
  return (
    ownerEmail === 'tim@vz.gay' ||
    doc.ownerSub === 'auth0|workspace' ||
    doc.ownerSub === 'auth0|seed-owner'
  );
}

type AuthCaller = {
  sub?: string;
  legacyAuth0Sub?: string;
  email?: string;
  vzMail?: string;
  emailVerified?: boolean;
  provider?: 'auth0';
};

function getTrustedCallerEmail(caller: AuthCaller): string | undefined {
  if (!caller.email) return undefined;
  if (caller.emailVerified === false) return undefined;
  return caller.email;
}

function isServerCallerAdmin(caller: AuthCaller): boolean {
  const trustedEmail = getTrustedCallerEmail(caller);
  return (
    isOwnerSsoEmail(trustedEmail, process.env.ADMIN_OWNER_EMAIL) ||
    isOwnerSsoEmail(caller.vzMail, process.env.ADMIN_OWNER_EMAIL)
  );
}

function resolveServerChatAccess(
  doc: DeskDocument,
  caller: AuthCaller,
  channelShareToken?: string
): ChatAccessResolution {
  const isOwner = canCallerManageDoc(doc, caller);
  const trustedEmail = getTrustedCallerEmail(caller);
  const callerEmails = [trustedEmail, caller.vzMail]
    .filter((e): e is string => Boolean(e && e.trim()))
    .map((e) => normalizeSsoEmail(e));
  const allDocs = Array.from(documentsStore.values());
  let hasFullRoomViaGroupOrBucket = false;
  let roomGroupRole: ShareRole | undefined;

  if (isStarterSeedDocument(doc)) {
    hasFullRoomViaGroupOrBucket = true;
    roomGroupRole = 'viewer';
  } else if (!isOwner && caller.provider === 'auth0' && caller.sub) {
    if (doc.sharedBucketId) {
      const bucket = sharedBucketsStore.find((b) => b.id === doc.sharedBucketId);
      if (
        isUserInSharedBucket(
          bucket,
          {
            sub: caller.sub,
            legacyAuth0Sub: caller.legacyAuth0Sub,
            email: trustedEmail,
            vzMail: caller.vzMail,
          },
          allDocs
        )
      ) {
        hasFullRoomViaGroupOrBucket = true;
        roomGroupRole = 'editor';
      }
    }
    if (!hasFullRoomViaGroupOrBucket && doc.sharing.allowedGroupIds.length > 0 && callerEmails.length > 0) {
      const groupEmails = collectOwnerScopedGroupMemberEmails(doc, allDocs);
      const inGroup = doc.sharing.allowedGroupIds.some((gid) =>
        (groupEmails[gid] || []).some((m) => callerEmails.includes(normalizeSsoEmail(m)))
      );
      if (inGroup) {
        hasFullRoomViaGroupOrBucket = true;
        const evalAcc = evaluateDocumentAccess(doc, {
          sub: caller.sub,
          legacyAuth0Sub: caller.legacyAuth0Sub,
          email: trustedEmail,
          vzMail: caller.vzMail,
          groupMemberEmails: groupEmails,
        });
        roomGroupRole = evalAcc.role === 'editor' ? 'editor' : 'viewer';
      }
    }
  }

  return resolveChatAccessForCaller(doc, {
    isOwner,
    callerEmail: trustedEmail || caller.vzMail,
    hasFullRoomViaGroupOrBucket,
    roomGroupRole,
    channelShareToken,
  });
}

function canCallerReadDoc(doc: DeskDocument, caller: AuthCaller): boolean {
  if (doc.deletedAt) return canCallerManageDoc(doc, caller);
  if (isStarterSeedDocument(doc)) return true;
  if (doc.sharing.visibility === 'published') return true;
  if (caller.provider !== 'auth0' || !caller.sub) return false;
  const trustedEmail = getTrustedCallerEmail(caller);
  if (isServerCallerAdmin(caller)) return true;
  const allDocs = Array.from(documentsStore.values());
  if (doc.sharedBucketId) {
    const bucket = sharedBucketsStore.find((b) => b.id === doc.sharedBucketId);
    if (
      isUserInSharedBucket(
        bucket,
        {
          sub: caller.sub,
          legacyAuth0Sub: caller.legacyAuth0Sub,
          email: trustedEmail,
          vzMail: caller.vzMail,
        },
        allDocs
      )
    ) {
      return true;
    }
  }
  const access = evaluateDocumentAccess(doc, {
    sub: caller.sub,
    legacyAuth0Sub: caller.legacyAuth0Sub,
    email: trustedEmail,
    vzMail: caller.vzMail,
    groupMemberEmails: collectOwnerScopedGroupMemberEmails(doc, allDocs),
  });
  if (access.allowed) return true;
  if (doc.type === 'chat') {
    return resolveServerChatAccess(doc, caller).hasRoomAccess;
  }
  return false;
}

function isDocStrictlyOwnedByCaller(doc: DeskDocument, caller: AuthCaller): boolean {
  if (caller.provider !== 'auth0' || !caller.sub) return false;
  if (isStarterSeedDocument(doc)) return false;
  const trustedEmail = getTrustedCallerEmail(caller);
  return matchesDualIdentityOwner(
    { ownerSub: doc.ownerSub, ownerEmail: doc.ownerEmail },
    {
      sub: caller.sub,
      legacyAuth0Sub: caller.legacyAuth0Sub,
      email: trustedEmail,
      vzMail: caller.vzMail,
    }
  );
}

function canCallerManageDoc(doc: DeskDocument, caller: AuthCaller): boolean {
  if (caller.provider !== 'auth0' || !caller.sub) return false;
  if (isServerCallerAdmin(caller)) return true;
  return isDocStrictlyOwnedByCaller(doc, caller);
}

function sanitizeDocumentForCaller(doc: DeskDocument, caller: AuthCaller): DeskDocument {
  const isManager = canCallerManageDoc(doc, caller);
  if (isManager) {
    if (doc.type === 'chat') {
      return filterChatDocForCaller(doc, resolveServerChatAccess(doc, caller));
    }
    return doc;
  }
  const canWrite = canCallerWriteDoc(doc, caller);
  const chatAccess = doc.type === 'chat' ? resolveServerChatAccess(doc, caller) : null;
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
      unlistedToken: canWrite && (!chatAccess || chatAccess.isFullRoomAccess) ? scopedDoc.sharing.unlistedToken : '',
      channelShares: chatAccess?.canShareChannels ? scopedDoc.sharing.channelShares : undefined,
    },
  };
}

function canCallerWriteDoc(doc: DeskDocument, caller: AuthCaller): boolean {
  if (caller.provider !== 'auth0' || !caller.sub) return false;
  if (doc.deletedAt) return false;
  const trustedEmail = getTrustedCallerEmail(caller);
  if (isServerCallerAdmin(caller)) return true;
  if (isStarterSeedDocument(doc)) return false;
  const allDocs = Array.from(documentsStore.values());
  if (doc.sharedBucketId) {
    const bucket = sharedBucketsStore.find((b) => b.id === doc.sharedBucketId);
    if (
      isUserInSharedBucket(
        bucket,
        {
          sub: caller.sub,
          legacyAuth0Sub: caller.legacyAuth0Sub,
          email: trustedEmail,
          vzMail: caller.vzMail,
        },
        allDocs
      )
    ) {
      return true;
    }
  }
  const access = evaluateDocumentAccess(doc, {
    sub: caller.sub,
    legacyAuth0Sub: caller.legacyAuth0Sub,
    email: trustedEmail,
    vzMail: caller.vzMail,
    groupMemberEmails: collectOwnerScopedGroupMemberEmails(doc, allDocs),
  });
  if (access.allowed && (access.role === 'owner' || access.role === 'editor')) return true;
  if (doc.type === 'chat') {
    const chatAccess = resolveServerChatAccess(doc, caller);
    return Object.values(chatAccess.channelRoles).some((r) => r === 'post');
  }
  return false;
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

function sanitizeDocForWsPeer(
  doc: DeskDocument,
  canWrite: boolean,
  peerCaller?: AuthCaller,
  options?: { isUnlistedSession?: boolean; channelShareToken?: string }
): DeskDocument {
  let scoped = doc;
  if (doc.type === 'chat') {
    if (options?.channelShareToken) {
      scoped = filterChatDocForCaller(
        doc,
        resolveChatAccessForCaller(doc, {
          isOwner: false,
          channelShareToken: options.channelShareToken,
        })
      );
    } else if (!options?.isUnlistedSession && peerCaller) {
      scoped = filterChatDocForCaller(doc, resolveServerChatAccess(doc, peerCaller));
    }
  }
  if (options?.isUnlistedSession) {
    return sanitizeDocumentForPublic(scoped);
  }
  return {
    ...scoped,
    formData:
      scoped.formData && !canWrite
        ? {
            ...scoped.formData,
            responses: [],
          }
        : scoped.formData,
    sharing: {
      ...scoped.sharing,
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken: '',
      channelShares: undefined,
    },
  };
}

// WebSocket Collaboration Room State
interface RoomClient {
  ws: WebSocket;
  presence: CollaboratorPresence;
  canWrite: boolean;
  caller: AuthCaller;
  isGuest?: boolean;
  isUnlistedSession?: boolean;
  channelShareToken?: string;
}

const collaborationRooms = new Map<string, Map<string, RoomClient>>();

function getRoomCollaborators(docId: string): CollaboratorPresence[] {
  const room = collaborationRooms.get(docId);
  if (!room) return [];
  const active: CollaboratorPresence[] = [];
  for (const [cid, client] of room.entries()) {
    if (client.ws.readyState !== WebSocket.OPEN) {
      room.delete(cid);
      continue;
    }
    active.push(client.presence);
  }
  if (room.size === 0) {
    collaborationRooms.delete(docId);
    return [];
  }
  return deduplicateCollaborators(active);
}

function broadcastToRoom(docId: string, payload: unknown, excludeClientId?: string): void {
  const room = collaborationRooms.get(docId);
  if (!room) return;
  const serialized = JSON.stringify(payload);
  for (const [cid, client] of room.entries()) {
    if (excludeClientId && cid === excludeClientId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

function broadcastDocSyncToRoom(
  docId: string,
  doc: DeskDocument,
  senderId = '__rest__',
  excludeClientId?: string
): void {
  const room = collaborationRooms.get(docId);
  if (!room) return;
  for (const [cid, client] of room.entries()) {
    if (excludeClientId && cid === excludeClientId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(
        JSON.stringify({
          type: 'doc:synced',
          document: sanitizeDocForWsPeer(doc, client.canWrite, client.caller, {
            isUnlistedSession: client.isUnlistedSession,
            channelShareToken: client.channelShareToken,
          }),
          senderId,
        })
      );
    }
  }
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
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

async function startServer() {
  await hydrateEncryptedCommDocsInStore(documentsStore);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    // Strictly block search engine indexing on unlisted /s/*, /api/*, moderation, and admin deploy routes
    if (
      req.path.startsWith('/s/') ||
      req.path.startsWith('/api/') ||
      req.path === '/moderation' ||
      req.path === '/abuse-inbox' ||
      isAdminDeployPath(req.path)
    ) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'vz-desk',
      domain: 'desk.vz.gay',
      ugcCanonicalHost: UGC_CANONICAL_HOST,
      ugcAliasHost: UGC_ALIAS_HOST,
      supportedApps: 17,
      documentsCount: documentsStore.size,
      activeRooms: collaborationRooms.size,
      timestamp: new Date().toISOString(),
    });
  });

  // Dynamic robots.txt, sitemap.xml, and AI/Search discovery (/llms.txt, /llvm.txt)
  app.get('/robots.txt', (req, res) => {
    const reqHost = (typeof req.query.host === 'string' && req.query.host.trim()) || req.hostname || 'desk.vz.gay';
    const sitemaps = new Set<string>([
      `https://${reqHost}/sitemap.xml`,
      `https://${UGC_CANONICAL_HOST}/sitemap.xml`,
    ]);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(
      [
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
      ].join('\n')
    );
  });

  app.get(['/llms.txt', '/llms-full.txt', '/llvm.txt', '/llvm-full.txt'], (req, res) => {
    const activeDocs = Array.from(documentsStore.values()).filter((d) => !d.deletedAt);
    const isFull = req.path.endsWith('-full.txt');
    const variant = req.path.startsWith('/llvm') ? 'llvm' : 'llms';
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=600');
    res.send(buildLlmsTxt(activeDocs, { full: isFull, variant }));
  });

  app.get('/sitemap.xml', (_req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(buildSitemapXml(Array.from(documentsStore.values()).filter((d) => !d.deletedAt)));
  });

  app.get('/manifest.webmanifest', (req, res) => {
    const reqHost = (typeof req.query.host === 'string' && req.query.host.trim()) || req.hostname || 'desk.vz.gay';
    const rawSearch = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    const hostCtx = resolveHostContext(reqHost, req.path, rawSearch);
    const explicitApp =
      typeof req.query.app === 'string' && req.query.app.trim()
        ? req.query.app.trim()
        : resolveSubdomainIconKey(hostCtx);
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.send(JSON.stringify(buildSubdomainWebManifest(hostCtx, 'id', explicitApp), null, 2));
  });

  app.get('/dev-sw.js', (_req, res) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(
      "self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', () => { self.registration.unregister(); });"
    );
  });

  app.get(['/api/app-icon.svg', '/icon.svg', '/favicon.svg', '/favicon.ico'], (req, res) => {
    const reqHost = (typeof req.query.host === 'string' && req.query.host.trim()) || req.hostname || 'desk.vz.gay';
    const rawSearch = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    const hostCtx = resolveHostContext(reqHost, req.path, rawSearch);
    const appKey =
      typeof req.query.app === 'string' && req.query.app.trim()
        ? req.query.app.trim()
        : resolveSubdomainIconKey(hostCtx);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader(
      'Cache-Control',
      typeof req.query.v === 'string' ? 'public, max-age=86400' : 'no-cache, must-revalidate'
    );
    res.send(renderAppIconSvg(appKey));
  });

  app.get('/api/og-card.svg', (req, res) => {
    const reqHost = (typeof req.query.host === 'string' && req.query.host.trim()) || req.hostname || 'desk.vz.gay';
    const rawSearch = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    const hostCtx = resolveHostContext(reqHost, req.path, rawSearch);
    const appKey =
      typeof req.query.app === 'string' && req.query.app.trim()
        ? req.query.app.trim()
        : resolveSubdomainIconKey(hostCtx);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(
      renderOgCardSvg({
        app: appKey,
        title: typeof req.query.title === 'string' ? req.query.title : undefined,
        subtitle: typeof req.query.subtitle === 'string' ? req.query.subtitle : undefined,
      })
    );
  });

  // Internal strictly read-only summary RPC for vzdashboard (myaccount.vz.gay)
  app.get('/internal/v1/user-summary', (req, res) => {
    const expectedSecret = (process.env.INTERNAL_RPC_SECRET || '').trim();
    const providedSecret = String(req.headers['x-vz-internal-secret'] || '');
    if (!expectedSecret || !constantTimeEqual(providedSecret, expectedSecret)) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(401).json({ ok: false, error: 'Unauthorized internal RPC request.' });
      return;
    }

    const identity = {
      sub: String(req.headers['x-vz-user-sub'] || '').trim(),
      legacyAuth0Sub: String(req.headers['x-vz-legacy-sub'] || '').trim(),
      email: String(req.headers['x-vz-user-email'] || '').trim(),
      vzMail: String(
        req.headers['x-vz-mail'] || req.headers['x-vz-user-vzmail'] || ''
      ).trim(),
    };
    const candidates = buildDualIdentityCandidates(identity);

    let documentCount = 0;
    let publishedCount = 0;
    let sharedCount = 0;
    let lastActivityAt: string | null = null;

    if (candidates.subs.length > 0 || candidates.emails.length > 0) {
      for (const doc of documentsStore.values()) {
        if (doc.deletedAt || isStarterSeedDocument(doc)) continue;
        const owned = matchesDualIdentityOwner(
          { ownerSub: doc.ownerSub, ownerEmail: doc.ownerEmail },
          identity
        );
        if (owned) {
          documentCount += 1;
          if (doc.sharing?.visibility === 'published' || doc.sharing?.publish) {
            publishedCount += 1;
          }
          if (doc.updatedAt && (!lastActivityAt || doc.updatedAt > lastActivityAt)) {
            lastActivityAt = doc.updatedAt;
          }
        } else if (
          candidates.emails.length > 0 &&
          (doc.sharing?.allowedEmails || []).some((g) => matchesDualIdentityEmail(g.email, identity))
        ) {
          sharedCount += 1;
        }
      }
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json(
      buildUserSummaryResponse({
        documentCount,
        sharedCount,
        publishedCount,
        lastActivityAt,
      })
    );
  });

  app.get('/api/auth/config', (req, res) => {
    const oidc = resolveServerOidcConfig();
    const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() || req.protocol;
    const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.get('host');
    const runtimeOrigin = host ? `${proto}://${host}` : (process.env.DESK_APP_URL || 'https://desk.vz.gay').trim();
    const appUrl = runtimeOrigin.replace(/\/$/, '');
    const callbackUrl = resolveVzOidcRedirectUri(
      `${appUrl}/`,
      process.env.OIDC_REDIRECT_URI || process.env.AUTH0_CALLBACK_URL
    );

    const config: Auth0PublicConfig = {
      configured: Boolean(oidc.domain && oidc.clientId),
      issuer: oidc.issuer,
      domain: oidc.domain,
      clientId: oidc.clientId,
      audience: oidc.audience,
      callbackUrl,
      appUrl,
      myAccountUrl: oidc.myAccountUrl,
      ugcCanonicalHost: UGC_CANONICAL_HOST,
      ugcAliasHost: UGC_ALIAS_HOST,
      accountPortalStatus: 'external',
    };
    res.json(config);
  });

  app.post('/api/auth/oidc/start', async (req, res) => {
    const oidc = resolveServerOidcConfig();
    const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() || req.protocol;
    const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.get('host') || 'localhost:3000';
    const effectiveOrigin = `${proto}://${host}`;
    const body = (req.body || {}) as { returnTo?: string; screenHint?: 'login' | 'signup' };

    const redirectUri = resolveVzOidcRedirectUri(
      `${effectiveOrigin}/`,
      process.env.OIDC_REDIRECT_URI
    );
    const returnTo = sanitizeVzDeskReturnTo(body.returnTo, effectiveOrigin);
    const state = generateRandomOidcToken(24);
    const nonce = generateRandomOidcToken(24);
    const codeVerifier = generatePkceCodeVerifier();

    localOidcPkceStore.set(state, {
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

    res.json({ ok: true, authorizeUrl });
  });

  app.get('/auth/callback', async (req, res) => {
    const oidc = resolveServerOidcConfig();
    const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() || req.protocol;
    const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.get('host') || 'localhost:3000';
    const effectiveOrigin = `${proto}://${host}`;
    const hostnameOnly = host.split(':')[0];

    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
    const oauthErrorDesc = typeof req.query.error_description === 'string' ? req.query.error_description : '';
    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';

    const pkceState = state ? localOidcPkceStore.get(state) || null : null;
    if (state) localOidcPkceStore.delete(state);
    const returnTarget = pkceState?.returnTo || `${effectiveOrigin}/`;

    const redirectWithError = (msg: string) => {
      const dest = new URL(sanitizeVzDeskReturnTo(returnTarget, effectiveOrigin));
      dest.searchParams.set('auth_error', msg.slice(0, 180));
      res.redirect(302, dest.toString());
    };

    if (oauthError) {
      redirectWithError(oauthErrorDesc || 'Proses masuk Akun VZ dibatalkan.');
      return;
    }
    if (!code || !pkceState || Date.now() - pkceState.createdAt > 10 * 60 * 1000) {
      redirectWithError('Sesi masuk tidak valid atau kedaluwarsa. Silakan coba lagi.');
      return;
    }

    try {
      const tokenForm = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: pkceState.clientId,
        redirect_uri: pkceState.redirectUri,
        code_verifier: pkceState.codeVerifier,
      });
      const tokenRes = await fetch(`${oidc.issuer}/oauth/token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: tokenForm.toString(),
      });
      if (!tokenRes.ok) {
        redirectWithError('Penukaran kode masuk Akun VZ gagal.');
        return;
      }
      const tokenPayload = (await tokenRes.json()) as {
        access_token?: string;
        id_token?: string;
      };
      const accessToken = (tokenPayload.access_token || '').trim();
      const idToken = (tokenPayload.id_token || '').trim();
      const primaryToken = idToken || accessToken;
      if (!primaryToken) {
        redirectWithError('Token Akun VZ tidak ditemukan.');
        return;
      }

      const verified = await verifyAuth0Token(primaryToken, {
        domain: oidc.domain,
        audience: idToken ? pkceState.clientId : oidc.audience || undefined,
      });
      if (!verified.ok || !verified.user) {
        redirectWithError('Verifikasi tanda tangan Akun VZ gagal.');
        return;
      }

      let sessionUser: VerifiedDeskUser = verified.user;
      if (accessToken) {
        const enriched = await fetchVzAccountUserInfo(oidc.domain, accessToken);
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
      localDeskSessionStore.set(hashSessionTokenLocal(rawSessionToken), {
        user: sessionUser,
        accessToken: accessToken || idToken,
        expiresAt: Date.now() + EXPRESS_SESSION_TTL_SEC * 1000,
      });

      res.setHeader(
        'Set-Cookie',
        buildDeskSessionCookie({
          token: rawSessionToken,
          hostname: hostnameOnly,
          maxAgeSec: EXPRESS_SESSION_TTL_SEC,
          isHttps: proto === 'https',
        })
      );
      res.redirect(302, sanitizeVzDeskReturnTo(returnTarget, effectiveOrigin));
    } catch {
      redirectWithError('Gagal menghubungi server Akun VZ.');
    }
  });

  app.get('/api/auth/session', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawCookie = parseSessionCookie(
      typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined
    );
    if (rawCookie) {
      const resolved = await resolveLocalExpressSessionCookie(rawCookie);
      if (resolved && resolved.user) {
        res.json({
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
        return;
      }
    }
    res.json({ authenticated: false, user: null, accessToken: null });
  });

  app.post('/api/auth/logout', (req, res) => {
    const oidc = resolveServerOidcConfig();
    const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() || req.protocol;
    const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.get('host') || 'localhost:3000';
    const effectiveOrigin = `${proto}://${host}`;
    const hostnameOnly = host.split(':')[0];
    const rawCookie = parseSessionCookie(
      typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined
    );
    if (rawCookie) {
      localDeskSessionStore.delete(hashSessionTokenLocal(rawCookie));
    }
    const body = (req.body || {}) as { returnTo?: string };
    const postLogoutRedirect = sanitizeVzDeskReturnTo(body.returnTo, effectiveOrigin);
    const logoutUrl = `${oidc.issuer}/oauth/logout?post_logout_redirect_uri=${encodeURIComponent(postLogoutRedirect)}`;
    res.setHeader('Set-Cookie', [
      buildDeskSessionCookie({ token: '', hostname: hostnameOnly, clear: true, isHttps: proto === 'https' }),
      buildDeskSessionCookie({ token: '', hostname: 'localhost', clear: true, isHttps: proto === 'https' }),
    ]);
    res.json({ ok: true, logoutUrl });
  });

  app.get('/api/auth/me', async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.json({ authenticated: false, isOwner: false, banned: null });
      return;
    }
    const activeBan = getActiveBanForCaller(caller);
    res.json({
      authenticated: true,
      isOwner: isServerCallerAdmin(caller),
      sub: caller.sub,
      legacyAuth0Sub: caller.legacyAuth0Sub || '',
      email: caller.email || '',
      vzMail: caller.vzMail || '',
      name: caller.name || '',
      username: caller.username || '',
      banned: activeBan
        ? {
            reason: activeBan.reason,
            createdAt: activeBan.createdAt,
          }
        : null,
    });
  });

  const authGuard = requireDeskAuth({
    isProduction: IS_PROD,
    resolveSessionCookie: resolveLocalExpressSessionCookie,
  });

  app.post(
    '/api/realtime/ticket',
    requireDeskAuth({
      isProduction: IS_PROD,
      resolveSessionCookie: resolveLocalExpressSessionCookie,
      unauthorizedMessage: 'Masuk dengan Akun VZ diperlukan untuk kolaborasi waktu nyata.',
    }),
    async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Masuk dengan Akun VZ diperlukan untuk kolaborasi waktu nyata.' });
      return;
    }
    const body = (req.body || {}) as { docId?: string; color?: string };
    const docId = typeof body.docId === 'string' ? body.docId.trim() : '';
    if (!ID_PATTERN.test(docId)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const doc = documentsStore.get(docId);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!canCallerReadDoc(doc, caller)) {
      res.status(403).json({ error: 'Forbidden — insufficient permission to access this document room.' });
      return;
    }
    const now = Date.now();
    for (const [k, v] of pendingWsTickets.entries()) {
      if (v.expiresAt <= now) pendingWsTickets.delete(k);
    }
    const ticket = crypto.randomBytes(24).toString('hex');
    const canWrite = canCallerWriteDoc(doc, caller);
    const color =
      typeof body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color)
        ? body.color
        : '#2563EB';
    pendingWsTickets.set(ticket, {
      docId,
      user: {
        sub: caller.sub,
        name: caller.name || caller.email || 'Collaborator',
        email: caller.email || '',
        emailVerified: caller.emailVerified,
        color,
      },
      canWrite,
      expiresAt: now + 60_000,
    });
    res.status(201).json({ ticket, canWrite, expiresInSec: 60 });
  });

  app.post('/api/auth/session', (_req, res) => {
    res.status(410).json({
      error: 'Sesi lokal tidak tersedia. Silakan masuk dengan Akun VZ.',
    });
  });

  // Empty Recycle Bin permanently (requires typed phrase HAPUS SEMUA / DELETE ALL)
  app.delete('/api/trash/empty', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const body = (req.body || {}) as { confirmText?: unknown; confirmation?: unknown };
    const queryConfirm = typeof req.query.confirmText === 'string' ? req.query.confirmText : '';
    const phrase =
      (typeof body.confirmText === 'string' && body.confirmText.trim()) ||
      (typeof body.confirmation === 'string' && body.confirmation.trim()) ||
      queryConfirm.trim();
    if (!isValidEmptyTrashConfirmation(phrase)) {
      res.status(400).json({
        error: 'Ketik "HAPUS SEMUA" atau "DELETE ALL" untuk menghapus permanen seluruh berkas di Recycle Bin.',
      });
      return;
    }
    let purgedCount = 0;
    for (const [id, doc] of Array.from(documentsStore.entries())) {
      if (doc.deletedAt && isDocStrictlyOwnedByCaller(doc, caller)) {
        documentsStore.delete(id);
        purgedCount++;
      }
    }
    if (purgedCount > 0) persistDocumentsToStore(documentsStore);
    res.json({ emptied: true, purgedCount });
  });

  // Shared Buckets (Ember Bersama) CRUD
  app.get('/api/buckets', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.setHeader('Vary', 'Authorization');
    const trustedEmail = getTrustedCallerEmail(caller);
    const allDocs = Array.from(documentsStore.values());
    const visible = sharedBucketsStore.filter((b) =>
      isUserInSharedBucket(b, { sub: caller.sub, email: trustedEmail }, allDocs)
    );
    res.json({ buckets: visible });
  });

  app.post('/api/buckets', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const activeBan = getActiveBanForCaller(caller);
    if (activeBan) {
      res.status(403).json({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` });
      return;
    }
    const body = (req.body || {}) as Partial<SharedBucket>;
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    if (!name) {
      res.status(400).json({ error: 'Nama Ember Bersama wajib diisi.' });
      return;
    }
    const memberEmails = Array.isArray(body.memberEmails)
      ? body.memberEmails
          .filter((e): e is string => typeof e === 'string' && isValidEmailFormat(e))
          .map((e) => normalizeSsoEmail(e))
          .slice(0, 100)
      : [];
    const senderEmail = getTrustedCallerEmail(caller) || caller.email || '';
    const blockingRecipients = findRecipientsWhoBlockedSender(memberEmails, senderEmail, userBlocksStore);
    if (blockingRecipients.length > 0) {
      res.status(403).json({
        error: `Tidak dapat mengundang ${blockingRecipients.join(', ')} karena akun tersebut memblokir Anda.`,
      });
      return;
    }
    const now = new Date().toISOString();
    const bucket: SharedBucket = {
      id: `bkt-${crypto.randomBytes(5).toString('hex')}`,
      name,
      description: typeof body.description === 'string' ? body.description.trim().slice(0, 240) : '',
      color:
        typeof body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color)
          ? body.color
          : '#2563eb',
      ownerSub: caller.sub,
      ownerName: caller.name || caller.email || 'Pengguna SSO',
      ownerEmail: senderEmail,
      memberEmails,
      memberGroupIds: Array.isArray(body.memberGroupIds)
        ? body.memberGroupIds.filter((g): g is string => typeof g === 'string' && ID_PATTERN.test(g)).slice(0, 30)
        : [],
      createdAt: now,
      updatedAt: now,
    };
    sharedBucketsStore = [bucket, ...sharedBucketsStore];
    saveSharedBuckets(sharedBucketsStore);
    res.status(201).json({ bucket });
  });

  app.put('/api/buckets/:id', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const activeBan = getActiveBanForCaller(caller);
    if (activeBan) {
      res.status(403).json({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` });
      return;
    }
    const existing = sharedBucketsStore.find((b) => b.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Ember Bersama tidak ditemukan.' });
      return;
    }
    const trustedEmail = getTrustedCallerEmail(caller);
    const isBucketOwner =
      isOwnerSsoEmail(trustedEmail, process.env.ADMIN_OWNER_EMAIL) ||
      existing.ownerSub === caller.sub ||
      (trustedEmail && existing.ownerEmail.toLowerCase() === trustedEmail.toLowerCase());
    if (!isBucketOwner) {
      res.status(403).json({ error: 'Hanya pemilik Ember Bersama yang dapat mengubahnya.' });
      return;
    }
    const body = (req.body || {}) as Partial<SharedBucket>;
    const nextMemberEmails = Array.isArray(body.memberEmails)
      ? body.memberEmails
          .filter((e): e is string => typeof e === 'string' && isValidEmailFormat(e))
          .map((e) => normalizeSsoEmail(e))
          .slice(0, 100)
      : existing.memberEmails;
    const prevSet = new Set(existing.memberEmails.map((e) => normalizeSafetyEmail(e)));
    const newlyAddedMembers = nextMemberEmails.filter((e) => !prevSet.has(normalizeSafetyEmail(e)));
    const blockingRecipients = findRecipientsWhoBlockedSender(
      newlyAddedMembers,
      trustedEmail || caller.email,
      userBlocksStore
    );
    if (blockingRecipients.length > 0) {
      res.status(403).json({
        error: `Tidak dapat mengundang ${blockingRecipients.join(', ')} karena akun tersebut memblokir Anda.`,
      });
      return;
    }
    const updated: SharedBucket = {
      ...existing,
      name: typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 80) : existing.name,
      description: typeof body.description === 'string' ? body.description.trim().slice(0, 240) : existing.description,
      color: typeof body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color) ? body.color : existing.color,
      memberEmails: nextMemberEmails,
      memberGroupIds: Array.isArray(body.memberGroupIds)
        ? body.memberGroupIds.filter((g): g is string => typeof g === 'string' && ID_PATTERN.test(g)).slice(0, 30)
        : existing.memberGroupIds,
      updatedAt: new Date().toISOString(),
    };
    sharedBucketsStore = sharedBucketsStore.map((b) => (b.id === updated.id ? updated : b));
    saveSharedBuckets(sharedBucketsStore);
    res.json({ bucket: updated });
  });

  app.delete('/api/buckets/:id', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const existing = sharedBucketsStore.find((b) => b.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Ember Bersama tidak ditemukan.' });
      return;
    }
    const trustedEmail = getTrustedCallerEmail(caller);
    const isBucketOwner =
      isOwnerSsoEmail(trustedEmail, process.env.ADMIN_OWNER_EMAIL) ||
      existing.ownerSub === caller.sub ||
      (trustedEmail && existing.ownerEmail.toLowerCase() === trustedEmail.toLowerCase());
    if (!isBucketOwner) {
      res.status(403).json({ error: 'Hanya pemilik Ember Bersama yang dapat menghapusnya.' });
      return;
    }
    sharedBucketsStore = sharedBucketsStore.filter((b) => b.id !== existing.id);
    saveSharedBuckets(sharedBucketsStore);
    res.json({ deleted: true, id: existing.id });
  });

  // =========================================================================
  // VZ Convert Online Proxy (https://convert.vz.gay) — Mode Online Conversion
  // =========================================================================
  const VZ_CONVERT_JOB_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
  const VZ_CONVERT_GUEST_COOKIE_RE = /^[a-zA-Z0-9._=%-]{4,256}$/;

  const resolveAllowedVzConvertOrigin = (): string => {
    const raw = (process.env.VZ_CONVERT_ORIGIN || 'https://convert.vz.gay').trim();
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:' && parsed.hostname === 'convert.vz.gay') {
        return parsed.origin;
      }
    } catch {
      // fall through to default
    }
    return 'https://convert.vz.gay';
  };

  const extractVzConvertGuestCookie = (upstreamHeaders: Headers): string => {
    const getSetCookie = (upstreamHeaders as unknown as { getSetCookie?: () => string[] }).getSetCookie;
    const rawCookies: string[] =
      typeof getSetCookie === 'function'
        ? getSetCookie.call(upstreamHeaders)
        : upstreamHeaders.get('set-cookie')
        ? [upstreamHeaders.get('set-cookie') as string]
        : [];
    for (const c of rawCookies) {
      const pair = c.split(';')[0]?.trim() || '';
      if (/^[a-zA-Z0-9_-]+=/.test(pair) && VZ_CONVERT_GUEST_COOKIE_RE.test(pair)) {
        return pair;
      }
    }
    return '';
  };

  const buildVzConvertUpstreamHeaders = (req: express.Request): Record<string, string> => {
    const headers: Record<string, string> = {
      'X-VZ-Source-App': 'vz-desk',
    };
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      headers.Authorization = authHeader;
    }
    const guestHeader = req.headers['x-vz-convert-guest'];
    if (typeof guestHeader === 'string' && VZ_CONVERT_GUEST_COOKIE_RE.test(guestHeader.trim())) {
      headers.Cookie = guestHeader.trim();
    }
    return headers;
  };

  app.post(
    '/api/convert/vz-online/jobs',
    authGuard,
    express.raw({ type: 'multipart/form-data', limit: '26mb' }),
    async (req, res) => {
      try {
        const contentType = req.headers['content-type'] || '';
        if (!contentType.toLowerCase().includes('multipart/form-data')) {
          res.status(400).json({ error: 'Unggahan harus menggunakan multipart/form-data.' });
          return;
        }
        const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (rawBody.byteLength === 0) {
          res.status(400).json({ error: 'Berkas unggahan kosong.' });
          return;
        }
        const origin = resolveAllowedVzConvertOrigin();
        const headers = buildVzConvertUpstreamHeaders(req);
        headers['Content-Type'] = contentType;
        const upstream = await fetch(`${origin}/api/v1/convert/jobs`, {
          method: 'POST',
          headers,
          body: new Uint8Array(rawBody),
        });
        const guestCookie = extractVzConvertGuestCookie(upstream.headers);
        if (guestCookie) {
          res.setHeader('X-VZ-Convert-Guest', guestCookie);
        }
        const text = await upstream.text();
        res.status(upstream.status);
        res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
        res.send(text);
      } catch (err) {
        res.status(502).json({
          error: `Gagal menghubungi layanan VZ Convert: ${err instanceof Error ? err.message : 'network error'}`,
        });
      }
    }
  );

  app.get('/api/convert/vz-online/jobs/:id', authGuard, async (req, res) => {
    const jobId = String(req.params.id || '');
    if (!VZ_CONVERT_JOB_ID_RE.test(jobId)) {
      res.status(400).json({ error: 'ID antrean konversi tidak valid.' });
      return;
    }
    try {
      const origin = resolveAllowedVzConvertOrigin();
      const upstream = await fetch(`${origin}/api/v1/convert/jobs/${encodeURIComponent(jobId)}`, {
        method: 'GET',
        headers: buildVzConvertUpstreamHeaders(req),
      });
      const text = await upstream.text();
      res.status(upstream.status);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
      res.send(text);
    } catch (err) {
      res.status(502).json({
        error: `Gagal memeriksa status VZ Convert: ${err instanceof Error ? err.message : 'network error'}`,
      });
    }
  });

  app.get('/api/convert/vz-online/jobs/:id/download', authGuard, async (req, res) => {
    const jobId = String(req.params.id || '');
    if (!VZ_CONVERT_JOB_ID_RE.test(jobId)) {
      res.status(400).json({ error: 'ID antrean konversi tidak valid.' });
      return;
    }
    try {
      const origin = resolveAllowedVzConvertOrigin();
      const upstream = await fetch(
        `${origin}/api/v1/convert/jobs/${encodeURIComponent(jobId)}/download`,
        {
          method: 'GET',
          headers: buildVzConvertUpstreamHeaders(req),
        }
      );
      if (!upstream.ok) {
        const text = await upstream.text().catch(() => '');
        res.status(upstream.status).send(text || JSON.stringify({ error: 'Gagal mengunduh hasil konversi.' }));
        return;
      }
      const arrBuf = await upstream.arrayBuffer();
      res.status(200);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(Buffer.from(arrBuf));
    } catch (err) {
      res.status(502).json({
        error: `Gagal mengunduh hasil VZ Convert: ${err instanceof Error ? err.message : 'network error'}`,
      });
    }
  });

  // Document listing (authenticated & ACL-filtered + 14-day auto-purge)
  app.get('/api/documents', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    // Auto-purge expired Recycle Bin entries
    const nowMs = Date.now();
    let purgedExpired = false;
    for (const [id, d] of Array.from(documentsStore.entries())) {
      if (isExpiredRecycleBinItem(d, nowMs)) {
        documentsStore.delete(id);
        purgedExpired = true;
      }
    }
    if (purgedExpired) persistDocumentsToStore(documentsStore);

    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.setHeader('Vary', 'Authorization');

    const typeFilter = typeof req.query.type === 'string' ? req.query.type : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const starredOnly = req.query.starred === 'true';
    const includeTrash = req.query.includeTrash === 'true';

    const allDocs = Array.from(documentsStore.values());
    const trustedEmail = getTrustedCallerEmail(caller);
    const normalizedCallerEmail = normalizeSsoEmail(trustedEmail || '');

    let list = allDocs.filter((d) => {
      if (d.deletedAt && !includeTrash) return false;
      // Recycle Bin items are strictly scoped to the account that owns them (never leak across multi-account logins)
      if (d.deletedAt) return isDocStrictlyOwnedByCaller(d, caller);
      if (isStarterSeedDocument(d)) return true;
      if (isDocStrictlyOwnedByCaller(d, caller)) return true;

      // Otherwise only show in workspace if explicitly shared with this caller via email, VZ Groups, or Shared Bucket
      const inAllowedEmails =
        Boolean(normalizedCallerEmail) &&
        d.sharing.allowedEmails.some(
          (g) => normalizeSsoEmail(g.email) === normalizedCallerEmail
        );
      if (inAllowedEmails) return true;

      if (d.sharedBucketId) {
        const bucket = sharedBucketsStore.find((b) => b.id === d.sharedBucketId);
        if (isUserInSharedBucket(bucket, { sub: caller.sub, email: trustedEmail }, allDocs)) {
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

      if (d.type === 'chat' && resolveServerChatAccess(d, caller).hasRoomAccess) {
        return true;
      }

      return false;
    });
    const callerBlockedSet = buildBlockedEmailSet(getBlocksForCaller(caller));
    list = filterDocumentsForBlocker(
      list,
      { sub: caller.sub, email: trustedEmail },
      callerBlockedSet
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

    const summaryOnly = req.query.summary !== '0';
    list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    res.json({
      documents: list.map((d) => {
        const sanitized = sanitizeDocumentForCaller(d, caller);
        if (summaryOnly && sanitized.type !== 'groups') {
          return buildDocumentSummaryForList(sanitized);
        }
        return { ...sanitized, payloadHydrated: true };
      }),
      activeCollaborators: Object.fromEntries(
        list.map((d) => [d.id, getRoomCollaborators(d.id).length])
      ),
    });
  });

  app.get('/api/documents/:id', authGuard, async (req, res) => {
    const { id } = req.params;
    if (!ID_PATTERN.test(id)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const doc = documentsStore.get(id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!canCallerReadDoc(doc, caller)) {
      res.status(403).json({ error: 'Forbidden — SSO email not granted access.' });
      return;
    }
    const access = evaluateDocumentAccess(doc, {
      sub: caller.sub,
      email: getTrustedCallerEmail(caller),
      groupMemberEmails: collectOwnerScopedGroupMemberEmails(doc, Array.from(documentsStore.values())),
    });
    res.json({
      document: { ...sanitizeDocumentForCaller(doc, caller), payloadHydrated: true },
      access,
      collaborators: getRoomCollaborators(id),
    });
  });

  app.post('/api/documents', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const activeBan = getActiveBanForCaller(caller);
    if (activeBan) {
      res.status(403).json({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const rawType = typeof body.type === 'string' ? body.type : '';
    if (!isValidDocType(rawType)) {
      res.status(400).json({ error: 'Invalid document type.' });
      return;
    }
    const type: DeskDocType = rawType;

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
      const targetBucket = sharedBucketsStore.find((b) => b.id === rawBucketId);
      const trustedEmail = getTrustedCallerEmail(caller);
      const allDocs = Array.from(documentsStore.values());
      if (
        targetBucket &&
        (isOwnerSsoEmail(trustedEmail, process.env.ADMIN_OWNER_EMAIL) ||
          isUserInSharedBucket(targetBucket, { sub: caller.sub, email: trustedEmail }, allDocs))
      ) {
        sharedBucketId = rawBucketId;
      }
    }

    const now = new Date().toISOString();
    const id = `${type.slice(0, 4)}-${crypto.randomUUID().slice(0, 8)}`;
    const defaults = createDefaultPayloadForType(type, title);

    // For brand-new VZ Forms documents (not duplicating/importing an existing form payload),
    // automatically apply the user's DB-synced future-form default preferences.
    if (type === 'forms' && defaults.formData && !body.formData) {
      const prefKey = resolveUserFormPreferencesKey(caller);
      const savedPrefs = userFormPreferencesStore[prefKey];
      if (savedPrefs) {
        defaults.formData = applyUserFormPreferencesToNewForm(defaults.formData, savedPrefs);
      }
    }

    const doc: DeskDocument = {
      id,
      type,
      title,
      folder,
      starred: Boolean(body.starred),
      version: 1,
      ownerSub: caller.sub,
      ownerName: caller.name || caller.email || 'Pengguna SSO',
      ownerEmail: caller.email || '',
      createdAt: now,
      updatedAt: now,
      sharedBucketId,
      sharing: {
        ...createDefaultSharePolicy(`tok_${crypto.randomBytes(10).toString('hex')}`),
        permissions: normalizeSharePermissions(null),
      },
      ...defaults,
    };

    // Preserve explicit payload overrides when duplicating/importing
    const merged = applyDocumentPayloadPatch(doc, body as Partial<DeskDocument>);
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

    const saved = await saveDocumentTieredLocal(merged);
    unifiedLogStore.recordDocumentChange({
      doc: saved,
      previousDoc: null,
      actionCode: 'created',
      summaryLabel: `Created "${saved.title}"`,
      actorSub: caller.sub,
      actorName: saved.ownerName,
      actorEmail: saved.ownerEmail,
      metaDelta: { folder: saved.folder, docType: saved.type },
    });
    res.status(201).json({ document: saved });
  });

  // Account-level DB-synced default preferences applied to all newly created VZ Forms documents going forward
  app.get('/api/forms/user-preferences', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const key = resolveUserFormPreferencesKey(caller);
    const prefs = normalizeFormPreferences(userFormPreferencesStore[key]);
    res.json({ preferences: prefs });
  });

  app.put('/api/forms/user-preferences', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const activeBan = getActiveBanForCaller(caller);
    if (activeBan) {
      res.status(403).json({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` });
      return;
    }
    const key = resolveUserFormPreferencesKey(caller);
    const existing = normalizeFormPreferences(userFormPreferencesStore[key]);
    const body = (req.body || {}) as Partial<FormPreferencesConfig> & {
      preferences?: Partial<FormPreferencesConfig>;
    };
    const patch = body.preferences && typeof body.preferences === 'object' ? body.preferences : body;
    const nextPrefs = normalizeFormPreferences({ ...existing, ...patch });
    userFormPreferencesStore[key] = nextPrefs;
    saveUserFormPreferencesStore(userFormPreferencesStore);
    res.json({ preferences: nextPrefs, savedAt: new Date().toISOString() });
  });

  // Cloud-synced respondent auto-save drafts for logged-in users (across devices)
  app.get('/api/forms/:docId/draft', authGuard, async (req, res) => {
    const { docId } = req.params;
    if (!ID_PATTERN.test(docId)) {
      res.status(400).json({ error: 'Invalid form document ID.' });
      return;
    }
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const targetDoc = documentsStore.get(docId);
    if (targetDoc?.type === 'forms' && targetDoc.formData) {
      const fSettings = normalizeFormSettings(targetDoc.formData);
      if (!fSettings.allowSaveDraft) {
        res.json({ draft: null });
        return;
      }
    }
    const draftKey = `${resolveUserFormPreferencesKey(caller)}::${docId}`;
    const stored = userFormDraftsStore[draftKey] || null;
    res.json({ draft: stored });
  });

  app.put('/api/forms/:docId/draft', authGuard, async (req, res) => {
    const { docId } = req.params;
    if (!ID_PATTERN.test(docId)) {
      res.status(400).json({ error: 'Invalid form document ID.' });
      return;
    }
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const activeBan = getActiveBanForCaller(caller);
    if (activeBan) {
      res.status(403).json({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` });
      return;
    }
    const body = (req.body || {}) as { draft?: unknown };
    const serialized = JSON.stringify(body.draft ?? {});
    if (serialized.length > 131_072) {
      res.status(413).json({ error: 'Draft payload exceeds maximum size (128 KB).' });
      return;
    }
    const targetDoc = documentsStore.get(docId);
    if (targetDoc?.type === 'forms' && targetDoc.formData) {
      const fSettings = normalizeFormSettings(targetDoc.formData);
      if (!fSettings.allowSaveDraft) {
        res.status(403).json({ error: 'Auto-save draft is disabled by the form creator.' });
        return;
      }
    }
    const cleanDraft = sanitizeCloudFormDraft(body.draft, targetDoc);
    if (!cleanDraft) {
      res.status(400).json({ error: 'Invalid draft payload.' });
      return;
    }
    const draftKey = `${resolveUserFormPreferencesKey(caller)}::${docId}`;
    userFormDraftsStore[draftKey] = cleanDraft;
    saveUserFormDraftsStore(userFormDraftsStore);
    res.json({ ok: true, draft: cleanDraft });
  });

  app.delete('/api/forms/:docId/draft', authGuard, async (req, res) => {
    const { docId } = req.params;
    if (!ID_PATTERN.test(docId)) {
      res.status(400).json({ error: 'Invalid form document ID.' });
      return;
    }
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const draftKey = `${resolveUserFormPreferencesKey(caller)}::${docId}`;
    if (draftKey in userFormDraftsStore) {
      delete userFormDraftsStore[draftKey];
      saveUserFormDraftsStore(userFormDraftsStore);
    }
    res.json({ ok: true });
  });

  app.put('/api/documents/:id', authGuard, async (req, res) => {
    const { id } = req.params;
    if (!ID_PATTERN.test(id)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const activeBan = getActiveBanForCaller(caller);
    if (activeBan) {
      res.status(403).json({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` });
      return;
    }
    const existing = documentsStore.get(id);
    if (!existing) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    if (!canCallerWriteDoc(existing, caller)) {
      res.status(403).json({ error: 'Forbidden — insufficient permission to edit this document.' });
      return;
    }
    const callerTrustedEmail = getTrustedCallerEmail(caller);
    if (
      !isDocStrictlyOwnedByCaller(existing, caller) &&
      !isOwnerSsoEmail(callerTrustedEmail, process.env.ADMIN_OWNER_EMAIL) &&
      hasUserBlockedCaller(existing.ownerEmail, callerTrustedEmail || caller.email, userBlocksStore)
    ) {
      res.status(403).json({
        error: 'Akses ditolak — pemilik dokumen ini telah memblokir akun Anda.',
      });
      return;
    }
    const body = (req.body || {}) as Partial<DeskDocument> & {
      actor?: ActivityActor;
      clientId?: string;
      sharedBucketId?: string | null;
    };
    const actor: ActivityActor = {
      name: caller.name || body.actor?.name,
      email: caller.email || body.actor?.email,
      color: body.actor?.color,
    };

    // Validate sharedBucketId reassignment (Move to Bucket / Remove from Bucket)
    let nextSharedBucketId: string | undefined = existing.sharedBucketId;
    let bucketChanged = false;
    if ('sharedBucketId' in body) {
      if (body.sharedBucketId === null || body.sharedBucketId === '') {
        nextSharedBucketId = undefined;
        bucketChanged = Boolean(existing.sharedBucketId);
      } else if (typeof body.sharedBucketId === 'string' && ID_PATTERN.test(body.sharedBucketId)) {
        const targetBucket = sharedBucketsStore.find((b) => b.id === body.sharedBucketId);
        const trustedEmail = getTrustedCallerEmail(caller);
        const allDocs = Array.from(documentsStore.values());
        if (
          !targetBucket ||
          (!isOwnerSsoEmail(trustedEmail, process.env.ADMIN_OWNER_EMAIL) &&
            !isUserInSharedBucket(targetBucket, { sub: caller.sub, email: trustedEmail }, allDocs))
        ) {
          res.status(403).json({
            error: 'Forbidden — Anda tidak memiliki akses ke Ember Bersama tujuan.',
          });
          return;
        }
        nextSharedBucketId = targetBucket.id;
        bucketChanged = existing.sharedBucketId !== targetBucket.id;
      } else {
        res.status(400).json({ error: 'Invalid sharedBucketId.' });
        return;
      }
    }

    const callerChatEmail = getTrustedCallerEmail(caller) || caller.email || '';
    const callerIsOwner =
      (Boolean(caller.sub) && existing.ownerSub === caller.sub) ||
      (Boolean(callerChatEmail) && (existing.ownerEmail || '').trim().toLowerCase() === callerChatEmail.toLowerCase()) ||
      (existing.ownerSub === 'auth0|workspace-user' && (!caller.sub || caller.sub.startsWith('local')));

    if (existing.type === 'chat' && body.chatData) {
      const mentionCheck = validateIncomingChatPatchMentions({
        existingChatData: existing.chatData,
        incomingChatData: body.chatData,
        userEmail: callerChatEmail,
        isRoomCreator: callerIsOwner,
        ownerEmail: existing.ownerEmail,
        lang: 'id',
      });
      if (!mentionCheck.ok) {
        res.status(403).json({ error: mentionCheck.error });
        return;
      }
    }

    const sanitizedBody: Partial<DeskDocument> =
      existing.type === 'chat' && body.chatData
        ? {
            ...body,
            chatData: mergeChannelScopedChatUpdate(
              existing.chatData,
              body.chatData,
              resolveServerChatAccess(existing, caller),
              {
                actorEmail: callerChatEmail,
                isOwner: callerIsOwner,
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
    const saved = await saveDocumentTieredLocal(updated);
    const patchSummary = describeDocumentPatchActivity(existing, sanitizedBody);
    unifiedLogStore.recordDocumentChange({
      doc: saved,
      previousDoc: existing,
      actionCode: patchSummary.action,
      summaryLabel: patchSummary.summary,
      actorSub: caller.sub,
      actorName: actor.name || caller.name || saved.ownerName,
      actorEmail: actor.email || caller.email || saved.ownerEmail,
      metaDelta: { detail: patchSummary.detail },
    });

    broadcastDocSyncToRoom(
      id,
      saved,
      typeof body.clientId === 'string' ? body.clientId : '__rest__',
      typeof body.clientId === 'string' ? body.clientId : undefined
    );

    res.json({ document: sanitizeDocumentForCaller(saved, caller) });
  });

  // Explicit Save Snapshot endpoint (triggered via Ctrl/Cmd+S or Activity Log sidebar)
  app.post('/api/documents/:id/snapshot', authGuard, async (req, res) => {
    const { id } = req.params;
    if (!ID_PATTERN.test(id)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const existing = documentsStore.get(id);
    if (!existing) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!canCallerWriteDoc(existing, caller)) {
      res.status(403).json({ error: 'Forbidden — insufficient permission to snapshot this document.' });
      return;
    }
    const body = (req.body || {}) as {
      note?: string;
      patch?: Partial<DeskDocument>;
      actor?: ActivityActor;
    };
    const actor: ActivityActor = {
      name: caller.name || body.actor?.name,
      email: caller.email || body.actor?.email,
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

    const draftForCow: DeskDocument = {
      ...baseDoc,
      version: nextVersion,
      updatedAt: nowIso,
    };
    const snapshotSummary = cleanNote ? `Saved snapshot: ${cleanNote}` : 'Saved manual snapshot';
    const cowCommit = unifiedLogStore.recordDocumentChange({
      doc: draftForCow,
      previousDoc: existing,
      actionCode: 'snapshot',
      summaryLabel: snapshotSummary,
      actorSub: caller.sub,
      actorName: normalizedActor.actorName,
      actorEmail: normalizedActor.actorEmail,
      isNamedSnapshot: true,
      snapshotNote: cleanNote || undefined,
      metaDelta: { note: cleanNote || undefined },
    });
    const linkedCowRevId = cowCommit.revision?.revId;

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

    const saved = await saveDocumentTieredLocal(updated);
    const existingRevs = localDocRevisionsStore.get(id) || [];
    const revId = linkedCowRevId || `rev_${crypto.randomBytes(8).toString('hex')}`;
    const revPlan = await prepareRevisionForTieredStorage({
      revId,
      docId: id,
      snapshotDoc: saved,
      commSecret: resolveServerCommSecret() || 'vz-desk-local-dev-comm-key',
      existingRevisionCount: existingRevs.length,
      hasR2: true,
    });
    if (revPlan.r2ObjectKey && revPlan.r2Bytes) {
      localDocR2BlobsStore.set(revPlan.r2ObjectKey, revPlan.r2Bytes);
    }
    existingRevs.unshift({
      id: revId,
      version: saved.version,
      encoding: revPlan.encoding,
      r2ObjectKey: revPlan.r2ObjectKey,
      createdAt: nowIso,
    });
    localDocRevisionsStore.set(id, existingRevs.slice(0, 50));
    broadcastDocSyncToRoom(id, saved);

    res.status(201).json({
      document: sanitizeDocumentForCaller(saved, caller),
      cowRevId: linkedCowRevId,
    });
  });

  // 4-Tier Sharing & UGC Publishing Policy endpoint
  app.put('/api/documents/:id/sharing', authGuard, async (req, res) => {
    const { id } = req.params;
    if (!ID_PATTERN.test(id)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const activeBan = getActiveBanForCaller(caller);
    if (activeBan) {
      res.status(403).json({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` });
      return;
    }
    const existing = documentsStore.get(id);
    if (!existing) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    const isOwnerOrAdmin = canCallerManageDoc(existing, caller);
    const chatAccess =
      existing.type === 'chat' ? resolveServerChatAccess(existing, caller) : null;
    const isDelegatedChannelSharer =
      !isOwnerOrAdmin && existing.type === 'chat' && Boolean(chatAccess?.canShareChannels);

    if (!isOwnerOrAdmin && !isDelegatedChannelSharer) {
      res.status(403).json({ error: 'Forbidden — only the document owner can change sharing settings.' });
      return;
    }
    const body = req.body as Partial<SharePolicy> & { actor?: ActivityActor };

    let nextSharing: SharePolicy;
    if (isDelegatedChannelSharer && chatAccess) {
      // Authorized collaborator may ONLY update channelShares for channels they have access to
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
      const blockingRecipients = findRecipientsWhoBlockedSender(
        newlyAddedEmails,
        getTrustedCallerEmail(caller) || caller.email,
        userBlocksStore
      );
      if (blockingRecipients.length > 0) {
        res.status(403).json({
          error: `Tidak dapat membagikan dokumen ke ${blockingRecipients.join(', ')} karena akun tersebut memblokir Anda.`,
        });
        return;
      }

      const allowedGroupIds = Array.isArray(body.allowedGroupIds)
        ? body.allowedGroupIds
            .filter((g): g is string => typeof g === 'string' && ID_PATTERN.test(g))
            .slice(0, 30)
        : existing.sharing.allowedGroupIds;

      const unlistedToken =
        typeof body.unlistedToken === 'string' && TOKEN_PATTERN.test(body.unlistedToken)
          ? body.unlistedToken
          : existing.sharing.unlistedToken || `tok_${crypto.randomBytes(10).toString('hex')}`;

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
          res.status(400).json({ error: 'Public slug must be at least 3 characters (a-z, 0-9, -).' });
          return;
        }

        // Enforce global slug uniqueness across all 17 types on view.vz.gay
        for (const other of documentsStore.values()) {
          if (other.id !== id && other.sharing.publish?.slug === slug) {
            res.status(409).json({
              error: `Slug "${slug}" sudah dipakai oleh dokumen lain di view.vz.gay.`,
            });
            return;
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
        name: caller.name || body.actor?.name,
        email: caller.email || body.actor?.email,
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

    const saved = await saveDocumentTieredLocal(updated);
    broadcastDocSyncToRoom(id, saved);

    res.json({
      document: sanitizeDocumentForCaller(saved, caller),
      seoMeta: buildUgcSeoMeta(saved),
    });
  });

  // Google Drive-style Transfer Ownership endpoint for ALL 17 DeskDocument types + Citation Library files
  app.post('/api/documents/:id/transfer-ownership', authGuard, async (req, res) => {
    const { id } = req.params;
    if (!ID_PATTERN.test(id)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const activeBan = getActiveBanForCaller(caller);
    if (activeBan) {
      res.status(403).json({
        error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}`,
      });
      return;
    }
    const existing = documentsStore.get(id);
    if (!existing || existing.deletedAt) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!canCallerManageDoc(existing, caller)) {
      res.status(403).json({
        error: 'Forbidden — hanya pemilik berkas saat ini yang dapat mentransfer kepemilikan.',
      });
      return;
    }

    const body = (req.body || {}) as {
      targetEmail?: string;
      targetName?: string;
      keepPreviousOwnerAsEditor?: boolean;
      actor?: ActivityActor;
    };
    const trustedEmail = getTrustedCallerEmail(caller) || caller.email;
    const isAdminCaller = isOwnerSsoEmail(trustedEmail);
    const check = validateOwnershipTransfer({
      doc: existing,
      callerEmail: trustedEmail,
      callerVzMail: caller.vzMail,
      callerSub: caller.sub,
      callerLegacySub: caller.legacyAuth0Sub,
      isAdmin: isAdminCaller,
      targetEmail: typeof body.targetEmail === 'string' ? body.targetEmail : '',
    });
    if (!check.ok) {
      res.status(400).json({ error: check.errorId });
      return;
    }

    const blockingRecipients = findRecipientsWhoBlockedSender(
      [check.normalizedTarget],
      trustedEmail,
      userBlocksStore
    );
    if (blockingRecipients.length > 0) {
      res.status(403).json({
        error: `Tidak dapat mentransfer kepemilikan ke ${blockingRecipients.join(', ')} karena akun tersebut memblokir Anda.`,
      });
      return;
    }

    const keepPreviousOwnerAsEditor = body.keepPreviousOwnerAsEditor !== false;
    const updated = applyOwnershipTransfer(existing, {
      targetEmail: check.normalizedTarget,
      targetName: typeof body.targetName === 'string' ? body.targetName : undefined,
      keepPreviousOwnerAsEditor,
      actorName: caller.name || body.actor?.name,
      actorEmail: trustedEmail || body.actor?.email,
      actorColor: body.actor?.color,
    });

    const saved = await saveDocumentTieredLocal(updated);
    unifiedLogStore.recordDocumentChange({
      doc: saved,
      previousDoc: existing,
      actionCode: 'transfer_ownership',
      summaryLabel: `Transferred ownership to ${check.normalizedTarget}`,
      actorSub: caller.sub,
      actorName: caller.name || body.actor?.name || existing.ownerName,
      actorEmail: trustedEmail || body.actor?.email || existing.ownerEmail,
      metaDelta: {
        previousOwner: existing.ownerEmail,
        newOwner: check.normalizedTarget,
        keepPreviousOwnerAsEditor,
      },
    });
    broadcastDocSyncToRoom(id, saved);

    res.json({
      transferred: true,
      document: sanitizeDocumentForCaller(saved, caller),
    });
  });

  app.delete('/api/documents/:id', authGuard, async (req, res) => {
    const { id } = req.params;
    if (!ID_PATTERN.test(id)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const existing = documentsStore.get(id);
    if (!existing) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!canCallerManageDoc(existing, caller)) {
      res.status(403).json({ error: 'Forbidden — only the document owner can delete this file.' });
      return;
    }
    const permanent = req.query.permanent === 'true' || Boolean(existing.deletedAt);
    if (permanent) {
      documentsStore.delete(id);
      localDocChunksStore.delete(id);
      localDocRevisionsStore.delete(id);
      for (const k of Array.from(localDocR2BlobsStore.keys())) {
        if (k.startsWith(`docs/${id}/`)) localDocR2BlobsStore.delete(k);
      }
      persistDocumentsToStore(documentsStore);
      broadcastToRoom(id, { type: 'doc:deleted', docId: id });
      res.json({ deleted: true, permanent: true, id });
      return;
    }
    const { deletedAt, purgeAt } = buildSoftDeleteTimestamps();
    documentsStore.set(id, { ...existing, deletedAt, purgeAt, updatedAt: deletedAt });
    persistDocumentsToStore(documentsStore);
    unifiedLogStore.recordEvent({
      ownerSub: existing.ownerSub || caller.sub,
      entityType: 'document',
      entityId: existing.id,
      docType: existing.type,
      title: existing.title,
      domain: 'document_activity',
      actionCode: 'trashed',
      storageStrategy: 'metadata_only',
      summaryNote: `Moved to Recycle Bin (auto-purge ${purgeAt.slice(0, 10)})`,
      actorSub: caller.sub,
      actorName: caller.name || existing.ownerName,
      actorEmail: caller.email || existing.ownerEmail,
    });
    res.json({ deleted: true, permanent: false, trashed: true, id, purgeAt });
  });

  app.post('/api/documents/:id/restore', authGuard, async (req, res) => {
    const { id } = req.params;
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const existing = documentsStore.get(id);
    if (!existing) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!canCallerManageDoc(existing, caller)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const { deletedAt: _d, purgeAt: _p, ...rest } = existing;
    const restored: DeskDocument = { ...rest, updatedAt: new Date().toISOString() };
    documentsStore.set(id, restored);
    persistDocumentsToStore(documentsStore);
    unifiedLogStore.recordEvent({
      ownerSub: restored.ownerSub || caller.sub,
      entityType: 'document',
      entityId: restored.id,
      docType: restored.type,
      title: restored.title,
      domain: 'document_activity',
      actionCode: 'restored',
      storageStrategy: 'metadata_only',
      summaryNote: 'Restored from Recycle Bin',
      actorSub: caller.sub,
      actorName: caller.name || restored.ownerName,
      actorEmail: caller.email || restored.ownerEmail,
    });
    res.json({ restored: true, document: restored });
  });

  app.post('/api/documents/:id/copy', authGuard, async (req, res) => {
    const { id } = req.params;
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const source = documentsStore.get(id);
    if (!source || source.deletedAt) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const allowedViaToken =
      Boolean(token) &&
      ((source.sharing.visibility === 'unlisted' && source.sharing.unlistedToken === token) ||
        Boolean(findChannelByShareToken(source, token)));
    const allowedViaPublished = source.sharing.visibility === 'published';
    if (!allowedViaToken && !allowedViaPublished && !canCallerReadDoc(source, caller)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const role = canCallerManageDoc(source, caller) ? 'owner' : 'viewer';
    if (!evaluateSharePermissionsMatrix(source, role).canCopy) {
      res.status(403).json({ error: 'Pemilik berkas menonaktifkan izin Salin ke Berkas Pribadi.' });
      return;
    }
    const now = new Date().toISOString();
    const { deletedAt: _d, purgeAt: _p, sharedBucketId: _b, isShortcutToDocId: _s, ...sourceRest } = source;
    const copyDoc: DeskDocument = {
      ...sourceRest,
      id: `${source.type.slice(0, 4)}-${crypto.randomUUID().slice(0, 8)}`,
      title: `Salinan — ${source.title}`.slice(0, 140),
      folder: 'Berkas Pribadi',
      starred: false,
      version: 1,
      ownerSub: caller.sub,
      ownerName: caller.name || caller.email || 'Pengguna SSO',
      ownerEmail: caller.email || '',
      createdAt: now,
      updatedAt: now,
      sharing: {
        ...createDefaultSharePolicy(`tok_${crypto.randomBytes(10).toString('hex')}`),
        permissions: normalizeSharePermissions(null),
      },
    };
    documentsStore.set(copyDoc.id, copyDoc);
    persistDocumentsToStore(documentsStore);
    res.status(201).json({ document: copyDoc });
  });

  app.post('/api/documents/:id/shortcut', authGuard, async (req, res) => {
    const { id } = req.params;
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const source = documentsStore.get(id);
    if (!source || source.deletedAt) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const allowedViaToken =
      Boolean(token) &&
      ((source.sharing.visibility === 'unlisted' && source.sharing.unlistedToken === token) ||
        Boolean(findChannelByShareToken(source, token)));
    const allowedViaPublished = source.sharing.visibility === 'published';
    if (!allowedViaToken && !allowedViaPublished && !canCallerReadDoc(source, caller)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const role = canCallerManageDoc(source, caller) ? 'owner' : 'viewer';
    if (!evaluateSharePermissionsMatrix(source, role).canCreateShortcut) {
      res.status(403).json({ error: 'Pemilik berkas menonaktifkan izin Tambah Pintasan.' });
      return;
    }
    const now = new Date().toISOString();
    const shortcutDoc: DeskDocument = {
      id: `shrt-${crypto.randomUUID().slice(0, 8)}`,
      type: source.type,
      title: `Pintasan: ${source.title}`.slice(0, 140),
      folder: 'Pintasan',
      starred: false,
      version: 1,
      ownerSub: caller.sub,
      ownerName: caller.name || caller.email || 'Pengguna SSO',
      ownerEmail: caller.email || '',
      createdAt: now,
      updatedAt: now,
      isShortcutToDocId: source.id,
      shortcutSourceOwner: source.ownerName,
      sharing: {
        ...createDefaultSharePolicy(`tok_${crypto.randomBytes(10).toString('hex')}`),
        permissions: normalizeSharePermissions(null),
      },
    };
    documentsStore.set(shortcutDoc.id, shortcutDoc);
    persistDocumentsToStore(documentsStore);
    res.status(201).json({ document: shortcutDoc });
  });

  // Public UGC Directory & Reader endpoints (view.vz.gay & pub.vz.gay)
  app.get('/api/public/ugc', (_req, res) => {
    res.setHeader('X-Robots-Tag', 'index, follow');
    const published = Array.from(documentsStore.values())
      .filter(
        (d) =>
          !d.deletedAt &&
          !isExpiredRecycleBinItem(d) &&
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

    res.json({
      canonicalHost: UGC_CANONICAL_HOST,
      aliasHost: UGC_ALIAS_HOST,
      items: published,
    });
  });

  app.get('/api/public/ugc/:slug', (req, res) => {
    const slug = sanitizeSlug(req.params.slug);
    const found = Array.from(documentsStore.values()).find(
      (d) =>
        !d.deletedAt &&
        !isExpiredRecycleBinItem(d) &&
        d.sharing.visibility === 'published' &&
        d.sharing.publish?.slug === slug
    );
    if (!found || !found.sharing.publish) {
      res.status(404).json({ error: 'Published UGC document not found on view.vz.gay.' });
      return;
    }
    if (isDocumentTakenDown(found)) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.status(410).json({
        takenDown: true,
        reason: found.moderation?.reason || 'Publikasi ini telah diturunkan oleh tim moderasi VZ Desk.',
        error: 'Publikasi ini telah diturunkan oleh tim moderasi VZ Desk.',
      });
      return;
    }

    // Increment view counter
    found.sharing.publish.viewCount = (found.sharing.publish.viewCount || 0) + 1;
    persistDocumentsToStore(documentsStore);

    res.setHeader('X-Robots-Tag', 'index, follow');
    res.json({
      document: sanitizeDocumentForPublic(found),
      seo: buildUgcSeoMeta(found),
      canonicalHost: UGC_CANONICAL_HOST,
      aliasHost: UGC_ALIAS_HOST,
    });
  });

  // Public Unlisted Link resolver (STRICTLY NO-INDEX — supports doc-wide & per-channel VZ Chat links)
  app.get('/api/public/unlisted/:token', (req, res) => {
    const token = req.params.token;
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader('Cache-Control', 'private, no-store');

    if (!TOKEN_PATTERN.test(token)) {
      res.status(400).json({ error: 'Invalid share token.' });
      return;
    }

    const activeDocs = Array.from(documentsStore.values()).filter(
      (d) => !d.deletedAt && !isExpiredRecycleBinItem(d)
    );

    const personalKeyQuery =
      typeof req.query.key === 'string' ? req.query.key.trim() : '';

    const roomFound = activeDocs.find((d) => {
      if (d.sharing.unlistedToken !== token) return false;
      if (
        d.sharing.visibility === 'unlisted' ||
        (d.sharing.visibility === 'published' && d.sharing.unlistedCanEdit)
      ) {
        return true;
      }
      if (personalKeyQuery && d.type === 'forms' && d.formData) {
        const fSettings = normalizeFormSettings(d.formData);
        return (
          fSettings.personalKeysEnabled &&
          fSettings.personalKeys.some((k) => k.key === personalKeyQuery)
        );
      }
      return false;
    });
    if (roomFound) {
      if (isDocumentTakenDown(roomFound)) {
        res.status(410).json({
          takenDown: true,
          reason: roomFound.moderation?.reason || 'Tautan ini telah diturunkan oleh tim moderasi VZ Desk.',
          error: 'Tautan ini telah diturunkan oleh tim moderasi VZ Desk.',
        });
        return;
      }
      const unlistedRole = resolveUnlistedRole(roomFound.sharing);
      res.json({
        document: sanitizeDocumentForPublic(roomFound, personalKeyQuery),
        canEdit: unlistedRole === 'editor',
        unlistedRole,
        channelScoped: false,
        robots: 'noindex, nofollow, noarchive',
      });
      return;
    }

    for (const d of activeDocs) {
      const chMatch = findChannelByShareToken(d, token);
      if (chMatch) {
        if (isDocumentTakenDown(d)) {
          res.status(410).json({
            takenDown: true,
            reason: d.moderation?.reason || 'Tautan ini telah diturunkan oleh tim moderasi VZ Desk.',
            error: 'Tautan ini telah diturunkan oleh tim moderasi VZ Desk.',
          });
          return;
        }
        const tokenAccess = resolveChatAccessForCaller(d, {
          isOwner: false,
          channelShareToken: token,
        });
        const filtered = filterChatDocForCaller(d, tokenAccess);
        const unlistedRole: ShareRole = chMatch.policy.linkRole === 'post' ? 'editor' : 'viewer';
        res.json({
          document: sanitizeDocumentForPublic(filtered),
          canEdit: unlistedRole === 'editor',
          unlistedRole,
          channelScoped: true,
          channelId: chMatch.channelId,
          robots: 'noindex, nofollow, noarchive',
        });
        return;
      }
    }

    res.status(404).json({ error: 'Unlisted share link not found or revoked.' });
  });

  // Public Unlisted Comment endpoint (allowed ONLY when unlistedRole is 'commenter' or 'editor')
  app.post('/api/public/unlisted/:token/comments', async (req, res) => {
    const token = req.params.token;
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    if (!TOKEN_PATTERN.test(token)) {
      res.status(400).json({ error: 'Invalid share token.' });
      return;
    }
    const ipKey = `cmt:${token}:${(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64)}`;
    const nowMs = Date.now();
    const recent = (formRateWindow.get(ipKey) || []).filter((ts) => nowMs - ts < 10 * 60 * 1000);
    if (recent.length >= 25) {
      res.status(429).json({ error: 'Terlalu banyak komentar dalam waktu singkat. Coba beberapa saat lagi.' });
      return;
    }
    formRateWindow.set(ipKey, [...recent, nowMs]);

    const found = Array.from(documentsStore.values()).find(
      (d) =>
        !d.deletedAt &&
        !isExpiredRecycleBinItem(d) &&
        d.sharing.visibility === 'unlisted' &&
        d.sharing.unlistedToken === token
    );
    if (!found) {
      res.status(404).json({ error: 'Unlisted share link not found or revoked.' });
      return;
    }
    if (isDocumentTakenDown(found)) {
      res.status(410).json({ error: 'Tautan ini telah diturunkan oleh tim moderasi VZ Desk.' });
      return;
    }
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider === 'auth0' && caller.sub) {
      const activeBan = getActiveBanForCaller(caller);
      if (activeBan) {
        res.status(403).json({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` });
        return;
      }
      if (hasUserBlockedCaller(found.ownerEmail, getTrustedCallerEmail(caller) || caller.email, userBlocksStore)) {
        res.status(403).json({ error: 'Pemilik dokumen ini telah memblokir akun Anda.' });
        return;
      }
    }
    const unlistedRole = resolveUnlistedRole(found.sharing);
    if (unlistedRole !== 'commenter' && unlistedRole !== 'editor') {
      res.status(403).json({
        error: 'Forbidden — tautan ini hanya memiliki izin Viewer (baca saja).',
      });
      return;
    }
    const body = (req.body || {}) as { authorName?: string; text?: string };
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 2000) : '';
    if (!text) {
      res.status(400).json({ error: 'Komentar tidak boleh kosong.' });
      return;
    }
    const authorName =
      typeof body.authorName === 'string' && body.authorName.trim()
        ? body.authorName.trim().slice(0, 60)
        : 'Tamu Tautan Rahasia';

    const comment: DocumentPublicComment = {
      id: `cmt_${crypto.randomBytes(6).toString('hex')}`,
      authorName,
      text,
      createdAt: new Date().toISOString(),
    };
    const nextComments = [...(found.publicComments || []), comment].slice(-200);
    const updated: DeskDocument = {
      ...found,
      publicComments: nextComments,
      version: found.version + 1,
      updatedAt: comment.createdAt,
    };
    const saved = await saveDocumentTieredLocal(updated);
    broadcastDocSyncToRoom(saved.id, saved);
    res.status(201).json({ comment, publicComments: saved.publicComments || [] });
  });

  // Public Unlisted VZ Chat message endpoint (room link with editor role OR channel link with post role)
  app.post('/api/public/unlisted/:token/chat-message', async (req, res) => {
    const token = req.params.token;
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    if (!TOKEN_PATTERN.test(token)) {
      res.status(400).json({ error: 'Invalid share token.' });
      return;
    }
    const ipKey = `chatmsg:${token}:${(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64)}`;
    const nowMs = Date.now();
    const recent = (formRateWindow.get(ipKey) || []).filter((ts) => nowMs - ts < 5 * 60 * 1000);
    if (recent.length >= 40) {
      res.status(429).json({ error: 'Terlalu banyak pesan dalam waktu singkat.' });
      return;
    }
    formRateWindow.set(ipKey, [...recent, nowMs]);

    const body = (req.body || {}) as { channelId?: string; senderName?: string; text?: string };
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 2000) : '';
    const senderName =
      typeof body.senderName === 'string' && body.senderName.trim()
        ? body.senderName.trim().slice(0, 60)
        : 'Tamu Chat';
    if (!text) {
      res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
      return;
    }

    const activeDocs = Array.from(documentsStore.values()).filter(
      (d) => !d.deletedAt && !isExpiredRecycleBinItem(d) && d.type === 'chat' && d.chatData
    );

    let targetDoc: DeskDocument | undefined;
    let allowedChannelIds: string[] = [];
    let isChannelScoped = false;

    const roomMatch = activeDocs.find(
      (d) => d.sharing.visibility === 'unlisted' && d.sharing.unlistedToken === token
    );
    if (roomMatch) {
      if (resolveUnlistedRole(roomMatch.sharing) !== 'editor') {
        res.status(403).json({ error: 'Tautan ruang chat ini hanya memiliki izin baca.' });
        return;
      }
      targetDoc = roomMatch;
      allowedChannelIds = (roomMatch.chatData?.channels || []).map((c) => c.id);
    } else {
      for (const d of activeDocs) {
        const chMatch = findChannelByShareToken(d, token);
        if (chMatch) {
          if (chMatch.policy.linkRole !== 'post') {
            res.status(403).json({ error: 'Tautan kanal ini hanya memiliki izin baca (read-only).' });
            return;
          }
          targetDoc = d;
          allowedChannelIds = [chMatch.channelId];
          isChannelScoped = true;
          break;
        }
      }
    }

    if (!targetDoc || !targetDoc.chatData) {
      res.status(404).json({ error: 'Tautan obrolan tidak ditemukan atau sudah dicabut.' });
      return;
    }
    if (isDocumentTakenDown(targetDoc)) {
      res.status(410).json({ error: 'Tautan ini telah diturunkan oleh tim moderasi VZ Desk.' });
      return;
    }
    const chatCaller = await resolveCallerFromRequest(req);
    if (chatCaller.provider === 'auth0' && chatCaller.sub) {
      const activeBan = getActiveBanForCaller(chatCaller);
      if (activeBan) {
        res.status(403).json({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` });
        return;
      }
      if (
        hasUserBlockedCaller(
          targetDoc.ownerEmail,
          getTrustedCallerEmail(chatCaller) || chatCaller.email,
          userBlocksStore
        )
      ) {
        res.status(403).json({ error: 'Pemilik ruang obrolan ini telah memblokir akun Anda.' });
        return;
      }
    }

    const requestedChannelId =
      typeof body.channelId === 'string' && body.channelId.trim()
        ? body.channelId.trim()
        : allowedChannelIds[0];

    if (!requestedChannelId || !allowedChannelIds.includes(requestedChannelId)) {
      res.status(403).json({ error: 'Kanal tujuan tidak diizinkan oleh tautan berbagi ini.' });
      return;
    }

    const authedChatEmail =
      chatCaller.provider === 'auth0' && chatCaller.sub
        ? getTrustedCallerEmail(chatCaller) || chatCaller.email || ''
        : '';
    const authedChatIsOwner =
      chatCaller.provider === 'auth0' &&
      ((Boolean(chatCaller.sub) && targetDoc.ownerSub === chatCaller.sub) ||
        (Boolean(authedChatEmail) &&
          (targetDoc.ownerEmail || '').trim().toLowerCase() === authedChatEmail.toLowerCase()));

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
      res.status(403).json({ error: publicMentionCheck.error });
      return;
    }

    const nowIso = new Date().toISOString();
    const message = {
      id: `msg_${crypto.randomBytes(6).toString('hex')}`,
      senderName,
      senderEmail: authedChatEmail || 'guest@chat.vz.gay',
      text,
      sentAt: nowIso,
    };

    const nextChannels = targetDoc.chatData.channels.map((ch) =>
      ch.id === requestedChannelId ? { ...ch, messages: [...ch.messages, message] } : ch
    );

    const updated: DeskDocument = {
      ...targetDoc,
      chatData: {
        ...targetDoc.chatData,
        channels: nextChannels,
      },
      version: targetDoc.version + 1,
      updatedAt: nowIso,
    };

    const saved = await saveDocumentTieredLocal(updated);
    broadcastDocSyncToRoom(saved.id, saved);

    const responseDoc = isChannelScoped
      ? filterChatDocForCaller(
          saved,
          resolveChatAccessForCaller(saved, { isOwner: false, channelShareToken: token })
        )
      : saved;

    res.status(201).json({
      message,
      document: sanitizeDocumentForPublic(responseDoc),
    });
  });

  // Public Unlisted Collaborative Edit endpoint (all 17 apps — supports Auth0 SSO AND named Guests)
  app.put('/api/public/unlisted/:token/document', async (req, res) => {
    const token = req.params.token;
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader('Cache-Control', 'private, no-store');

    if (!TOKEN_PATTERN.test(token)) {
      res.status(400).json({ error: 'Invalid share token.' });
      return;
    }
    const ipKey = `docedit:${token}:${(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64)}`;
    const nowMs = Date.now();
    const recent = (formRateWindow.get(ipKey) || []).filter((ts) => nowMs - ts < 5 * 60 * 1000);
    if (recent.length >= 90) {
      res.status(429).json({ error: 'Terlalu banyak perubahan dalam waktu singkat. Coba lagi sebentar.' });
      return;
    }
    formRateWindow.set(ipKey, [...recent, nowMs]);

    const activeDocs = Array.from(documentsStore.values()).filter(
      (d) => !d.deletedAt && !isExpiredRecycleBinItem(d)
    );

    let targetDoc: DeskDocument | undefined;
    let isChannelScoped = false;
    let channelScopedAccess: ChatAccessResolution | null = null;

    const roomFound = activeDocs.find(
      (d) =>
        d.sharing.unlistedToken === token &&
        (d.sharing.visibility === 'unlisted' || (d.sharing.visibility === 'published' && d.sharing.unlistedCanEdit))
    );
    if (roomFound) {
      if (resolveUnlistedRole(roomFound.sharing) !== 'editor') {
        res.status(403).json({ error: 'Forbidden — tautan rahasia ini tidak memiliki izin Editor.' });
        return;
      }
      targetDoc = roomFound;
    } else {
      for (const d of activeDocs) {
        const chMatch = findChannelByShareToken(d, token);
        if (chMatch) {
          if (chMatch.policy.linkRole !== 'post') {
            res.status(403).json({ error: 'Forbidden — tautan kanal ini hanya memiliki izin baca.' });
            return;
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
      res.status(404).json({ error: 'Unlisted share link not found or revoked.' });
      return;
    }
    if (isDocumentTakenDown(targetDoc)) {
      res.status(410).json({ error: 'Tautan ini telah diturunkan oleh tim moderasi VZ Desk.' });
      return;
    }

    const caller = await resolveCallerFromRequest(req);
    const isAuthenticatedSso = Boolean(caller.provider === 'auth0' && caller.sub);
    if (isAuthenticatedSso) {
      const activeBan = getActiveBanForCaller(caller);
      if (activeBan) {
        res.status(403).json({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` });
        return;
      }
      if (
        hasUserBlockedCaller(
          targetDoc.ownerEmail,
          getTrustedCallerEmail(caller) || caller.email,
          userBlocksStore
        )
      ) {
        res.status(403).json({ error: 'Pemilik dokumen ini telah memblokir akun Anda.' });
        return;
      }
    }
    const body = (req.body || {}) as {
      patch?: Record<string, unknown>;
      guestName?: string;
    } & Record<string, unknown>;

    const cleanGuestName = sanitizeGuestDisplayName(body.guestName);
    if (!isAuthenticatedSso && !cleanGuestName) {
      res.status(400).json({
        error: 'Nama tampilan tamu wajib diisi sebelum menyunting dokumen lewat tautan rahasia.',
      });
      return;
    }

    const rawPatch =
      body.patch && typeof body.patch === 'object' && !Array.isArray(body.patch)
        ? body.patch
        : body;
    const cleanPatch = sanitizeUnlistedEditorPatch(rawPatch);
    if (Object.keys(cleanPatch).length === 0) {
      res.status(400).json({ error: 'Tidak ada perubahan isi dokumen yang valid.' });
      return;
    }

    // Security: Guests without Auth0 SSO may edit text/structure, but cannot inject inline base64 images
    if (!isAuthenticatedSso && patchContainsInlineImageDataUrl(cleanPatch)) {
      res.status(403).json({
        error: 'Unggah atau tempel gambar langsung mewajibkan login Auth0 SSO (accounts.vz.gay).',
      });
      return;
    }

    const unlistedChatEmail = isAuthenticatedSso
      ? getTrustedCallerEmail(caller) || caller.email || ''
      : '';
    const unlistedChatIsOwner =
      isAuthenticatedSso &&
      ((Boolean(caller.sub) && targetDoc.ownerSub === caller.sub) ||
        (Boolean(unlistedChatEmail) &&
          (targetDoc.ownerEmail || '').trim().toLowerCase() === unlistedChatEmail.toLowerCase()));

    if (targetDoc.type === 'chat' && cleanPatch.chatData) {
      const mentionCheck = validateIncomingChatPatchMentions({
        existingChatData: targetDoc.chatData,
        incomingChatData: cleanPatch.chatData as DeskDocument['chatData'],
        userEmail: unlistedChatEmail,
        isRoomCreator: unlistedChatIsOwner,
        ownerEmail: targetDoc.ownerEmail,
        lang: 'id',
      });
      if (!mentionCheck.ok) {
        res.status(403).json({ error: mentionCheck.error });
        return;
      }

      if (isChannelScoped && channelScopedAccess) {
        delete cleanPatch.title;
        cleanPatch.chatData = mergeChannelScopedChatUpdate(
          targetDoc.chatData,
          cleanPatch.chatData as DeskDocument['chatData'],
          channelScopedAccess,
          {
            actorEmail: unlistedChatEmail,
            isOwner: unlistedChatIsOwner,
            ownerEmail: targetDoc.ownerEmail,
          }
        );
      } else {
        const fullUnlistedAccess = resolveChatAccessForCaller(targetDoc, {
          isOwner: unlistedChatIsOwner,
          callerEmail: unlistedChatEmail,
          hasFullRoomViaGroupOrBucket: true,
          roomGroupRole: 'editor',
        });
        cleanPatch.chatData = mergeChannelScopedChatUpdate(
          targetDoc.chatData,
          cleanPatch.chatData as DeskDocument['chatData'],
          fullUnlistedAccess,
          {
            actorEmail: unlistedChatEmail,
            isOwner: unlistedChatIsOwner,
            ownerEmail: targetDoc.ownerEmail,
          }
        );
      }
    }

    const actor: ActivityActor = isAuthenticatedSso
      ? {
          name: caller.name || caller.email || 'Kolaborator SSO',
          email: caller.email || '',
          color: '#10B981',
        }
      : {
          name: `${cleanGuestName} (Tamu)`,
          email: '',
          color: '#10B981',
        };

    const updated = applyDocumentPayloadPatch(targetDoc, cleanPatch, actor);
    const saved = await saveDocumentTieredLocal(updated);
    broadcastDocSyncToRoom(saved.id, saved);

    const responseDoc =
      isChannelScoped && channelScopedAccess
        ? filterChatDocForCaller(saved, channelScopedAccess)
        : saved;

    res.json({
      document: sanitizeDocumentForPublic(responseDoc),
      savedVersion: saved.version,
      updatedAt: saved.updatedAt,
    });
  });

  // Public Unlisted Realtime WebSocket Ticket endpoint (supports Auth0 SSO AND named Guests)
  app.post('/api/public/unlisted/:token/realtime-ticket', async (req, res) => {
    const token = req.params.token;
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader('Cache-Control', 'private, no-store');

    if (!TOKEN_PATTERN.test(token)) {
      res.status(400).json({ error: 'Invalid share token.' });
      return;
    }

    const activeDocs = Array.from(documentsStore.values()).filter(
      (d) => !d.deletedAt && !isExpiredRecycleBinItem(d)
    );

    let targetDoc: DeskDocument | undefined;
    let canWrite = false;
    let channelShareToken: string | undefined;

    const roomFound = activeDocs.find(
      (d) =>
        d.sharing.unlistedToken === token &&
        (d.sharing.visibility === 'unlisted' || (d.sharing.visibility === 'published' && d.sharing.unlistedCanEdit))
    );
    if (roomFound) {
      targetDoc = roomFound;
      canWrite = resolveUnlistedRole(roomFound.sharing) === 'editor';
    } else {
      for (const d of activeDocs) {
        const chMatch = findChannelByShareToken(d, token);
        if (chMatch) {
          targetDoc = d;
          canWrite = chMatch.policy.linkRole === 'post';
          channelShareToken = token;
          break;
        }
      }
    }

    if (!targetDoc) {
      res.status(404).json({ error: 'Unlisted share link not found or revoked.' });
      return;
    }

    const caller = await resolveCallerFromRequest(req);
    const isAuthenticatedSso = Boolean(caller.provider === 'auth0' && caller.sub);
    const body = (req.body || {}) as { guestName?: string; color?: string };
    const cleanGuestName = sanitizeGuestDisplayName(body.guestName);

    if (!isAuthenticatedSso && canWrite && !cleanGuestName) {
      res.status(400).json({
        error: 'Nama tampilan tamu wajib diisi untuk bergabung sebagai editor kolaboratif.',
      });
      return;
    }

    const now = Date.now();
    for (const [k, v] of pendingWsTickets.entries()) {
      if (v.expiresAt <= now) pendingWsTickets.delete(k);
    }

    const ticket = crypto.randomBytes(24).toString('hex');
    const color =
      typeof body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color)
        ? body.color
        : isAuthenticatedSso
          ? '#2563EB'
          : '#10B981';

    pendingWsTickets.set(ticket, {
      docId: targetDoc.id,
      user: isAuthenticatedSso
        ? {
            sub: caller.sub!,
            name: caller.name || caller.email || 'Kolaborator SSO',
            email: caller.email || '',
            emailVerified: caller.emailVerified,
            color,
          }
        : {
            sub: `guest:${crypto.randomBytes(6).toString('hex')}`,
            name: cleanGuestName ? `${cleanGuestName} (Tamu)` : 'Tamu Pembaca',
            email: '',
            emailVerified: false,
            color,
          },
      canWrite,
      isGuest: !isAuthenticatedSso,
      isUnlistedSession: true,
      channelShareToken,
      expiresAt: now + 60_000,
    });

    res.status(201).json({
      ticket,
      canWrite,
      isGuest: !isAuthenticatedSso,
      expiresInSec: 60,
    });
  });

  // Form submissions (public for unlisted/published forms; authenticated reader for private preview)
  app.post('/api/documents/:id/responses', async (req, res) => {
    const { id } = req.params;
    if (!ID_PATTERN.test(id)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const ipKey = `${id}:${(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64)}`;
    const nowMs = Date.now();
    const recent = (formRateWindow.get(ipKey) || []).filter((ts) => nowMs - ts < 15 * 60 * 1000);
    if (recent.length >= 20) {
      res.status(429).json({
        error: 'Terlalu banyak kiriman formulir dari alamat ini. Coba lagi dalam beberapa menit.',
      });
      return;
    }
    recent.push(nowMs);
    formRateWindow.set(ipKey, recent);

    const existing = documentsStore.get(id);
    if (
      !existing ||
      existing.deletedAt ||
      isExpiredRecycleBinItem(existing) ||
      existing.type !== 'forms' ||
      !existing.formData
    ) {
      res.status(404).json({ error: 'Form document not found.' });
      return;
    }

    const body = req.body as {
      respondent?: string;
      respondentEmail?: string;
      values?: Record<string, string>;
      attachments?: Record<string, { fileName: string; mimeType: string; sizeBytes: number; dataUrl: string }>;
      personalKey?: string;
    };
    const personalKey = typeof body.personalKey === 'string' ? body.personalKey.trim() : '';
    const fSettings = normalizeFormSettings(existing.formData);
    const hasPersonalKeyAccess = Boolean(
      personalKey &&
        fSettings.personalKeysEnabled &&
        fSettings.personalKeys.some((k) => k.key === personalKey && !k.usedAt)
    );

    const isPubliclyAccepting =
      existing.sharing.visibility === 'unlisted' || existing.sharing.visibility === 'published';
    const caller = await resolveCallerFromRequest(req);
    const isAuthenticatedReader = canCallerReadDoc(existing, caller);

    if (!isPubliclyAccepting && !hasPersonalKeyAccess && !isAuthenticatedReader) {
      res.status(403).json({
        error: 'Formulir ini bersifat privat dan belum menerima respons publik.',
      });
      return;
    }

    // Enforce form acceptance gate (closed, schedule, max responses, personal key expiry)
    if (!isAuthenticatedReader || personalKey) {
      const gate = evaluateFormAcceptanceGate(existing.formData, {
        personalKey: personalKey || undefined,
        isAuthenticated: Boolean(caller),
        isPubliclyPublished: isPubliclyAccepting,
      });
      if (!gate.allowed) {
        res.status(403).json({ error: gate.messageId });
        return;
      }
    }

    if (existing.formData.responses.length >= 500) {
      res.status(429).json({
        error: 'Batas maksimum penyimpanan respons formulir (500) telah tercapai.',
      });
      return;
    }

    const values = body.values && typeof body.values === 'object' ? body.values : {};
    const attCheck = sanitizeEmbeddedFormAttachments(body.attachments, existing.formData.fields);
    if (!attCheck.ok) {
      res.status(400).json({ error: attCheck.error });
      return;
    }

    const formCheck = validateFormResponseFields(
      existing.formData.fields,
      values,
      attCheck.attachments
    );
    if (!formCheck.ok) {
      res.status(400).json({ error: formCheck.error });
      return;
    }

    const sanitizedValues: Record<string, string> = {};
    for (const field of existing.formData.fields) {
      const val = values[field.id];
      sanitizedValues[field.id] = typeof val === 'string' ? val.trim().slice(0, 2500) : '';
    }

    const quizSummary = gradeFormSubmission(existing.formData.fields, sanitizedValues, fSettings);
    const nowIso = new Date().toISOString();
    const editToken = fSettings.allowEditAfterSubmit
      ? `edt_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
      : undefined;

    const cleanEmail =
      typeof body.respondentEmail === 'string' && body.respondentEmail.trim()
        ? body.respondentEmail.trim().slice(0, 160)
        : undefined;

    const record: FormResponseRecord = {
      id: `resp-${crypto.randomUUID().slice(0, 8)}`,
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

    documentsStore.set(id, updated);
    persistDocumentsToStore(documentsStore);
    unifiedLogStore.recordEvent({
      ownerSub: existing.ownerSub || 'system',
      entityType: 'document',
      entityId: existing.id,
      docType: 'forms',
      title: existing.title,
      domain: 'forms',
      actionCode: 'form_response',
      storageStrategy: 'append_only',
      recordCount: updated.formData?.responses.length || 1,
      summaryNote: `New response from ${record.respondent}`,
      metaDelta: { responseId: record.id, respondent: record.respondent },
      actorName: record.respondent,
      createdAt: nowIso,
    });
    broadcastDocSyncToRoom(id, updated);
    res.status(201).json({
      response: record,
      editToken,
      quizSummary: fSettings.quizMode && fSettings.showQuizScoreImmediately ? quizSummary : undefined,
      document: isAuthenticatedReader ? updated : sanitizeDocumentForPublic(updated),
    });
  });

  // Allow respondents to edit their own submitted response when allowEditAfterSubmit is enabled
  app.put('/api/documents/:id/responses/:responseId', async (req, res) => {
    const { id, responseId } = req.params;
    if (!ID_PATTERN.test(id)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const existing = documentsStore.get(id);
    if (!existing || existing.deletedAt || existing.type !== 'forms' || !existing.formData) {
      res.status(404).json({ error: 'Form document not found.' });
      return;
    }
    const fSettings = normalizeFormSettings(existing.formData);
    if (!fSettings.allowEditAfterSubmit) {
      res.status(403).json({ error: 'Pengeditan respons tidak diaktifkan pada formulir ini.' });
      return;
    }
    const body = req.body as {
      editToken?: string;
      respondent?: string;
      respondentEmail?: string;
      values?: Record<string, string>;
      attachments?: Record<string, { fileName: string; mimeType: string; sizeBytes: number; dataUrl: string }>;
    };
    const idx = existing.formData.responses.findIndex((r) => r.id === responseId);
    if (idx < 0) {
      res.status(404).json({ error: 'Respons tidak ditemukan.' });
      return;
    }
    const prevRecord = existing.formData.responses[idx];
    if (!prevRecord.editToken || !body.editToken || prevRecord.editToken !== body.editToken) {
      res.status(403).json({ error: 'Token pengeditan respons tidak valid.' });
      return;
    }

    const values = body.values && typeof body.values === 'object' ? body.values : {};
    const attCheck = sanitizeEmbeddedFormAttachments(body.attachments, existing.formData.fields);
    if (!attCheck.ok) {
      res.status(400).json({ error: attCheck.error });
      return;
    }
    const formCheck = validateFormResponseFields(
      existing.formData.fields,
      values,
      attCheck.attachments ?? prevRecord.attachments
    );
    if (!formCheck.ok) {
      res.status(400).json({ error: formCheck.error });
      return;
    }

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
      formData: {
        ...existing.formData,
        responses: nextResponses,
      },
    };
    documentsStore.set(id, updated);
    persistDocumentsToStore(documentsStore);
    broadcastDocSyncToRoom(id, updated);
    res.json({
      response: updatedRecord,
      editToken: updatedRecord.editToken,
      quizSummary: fSettings.quizMode && fSettings.showQuizScoreImmediately ? quizSummary : undefined,
    });
  });

  // Allow form owners/editors to permanently delete an individual form response
  app.delete('/api/documents/:id/responses/:responseId', authGuard, async (req, res) => {
    const { id, responseId } = req.params;
    if (!ID_PATTERN.test(id) || !ID_PATTERN.test(responseId)) {
      res.status(400).json({ error: 'Invalid document or response ID.' });
      return;
    }
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const existing = documentsStore.get(id);
    if (!existing || existing.deletedAt || existing.type !== 'forms' || !existing.formData) {
      res.status(404).json({ error: 'Form document not found.' });
      return;
    }
    if (!canCallerWriteDoc(existing, caller)) {
      res.status(403).json({ error: 'Forbidden — insufficient permission to delete responses.' });
      return;
    }
    const target = existing.formData.responses.find((r) => r.id === responseId);
    if (!target) {
      res.status(404).json({ error: 'Respons tidak ditemukan.' });
      return;
    }

    const nextResponses = existing.formData.responses.filter((r) => r.id !== responseId);
    const nowIso = new Date().toISOString();
    const nextVersion = existing.version + 1;
    const actorName = caller.name || caller.email || existing.ownerName;
    const nextLog = appendActivityEntry(
      ensureInitialActivityLog(existing),
      {
        id: createActivityId(),
        action: 'edited',
        summary: `Deleted form response from ${target.respondentEmail || target.respondent}`,
        detail: `${nextResponses.length} total responses remaining`,
        actorName,
        actorEmail: caller.email || existing.ownerEmail,
        actorColor: '#DC2626',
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
        responses: nextResponses,
      },
      storageMeta: existing.storageMeta
        ? {
            ...existing.storageMeta,
            totalFormResponses: nextResponses.length,
          }
        : undefined,
    };

    const saved = await saveDocumentTieredLocal(updated);
    unifiedLogStore.recordEvent({
      ownerSub: saved.ownerSub || caller.sub,
      entityType: 'document',
      entityId: id,
      docType: 'forms',
      title: saved.title,
      domain: 'forms',
      actionCode: 'deleted',
      storageStrategy: 'metadata_only',
      recordCount: nextResponses.length,
      summaryNote: `Deleted individual response (${target.respondentEmail || target.respondent})`,
      metaDelta: { responseId, respondent: target.respondentEmail || target.respondent },
      actorSub: caller.sub,
      actorName,
      actorEmail: caller.email || existing.ownerEmail,
      createdAt: nowIso,
    });
    broadcastDocSyncToRoom(id, saved);

    res.json({
      deleted: true,
      responseId,
      totalResponses: nextResponses.length,
      document: sanitizeDocumentForCaller(saved, caller),
    });
  });

  // ============================================================================
  // ECOSYSTEM SYNC BRIDGE (VZ Links, VZ Files, VZ Mail) — Hybrid Proxy + Fallback
  // ============================================================================
  app.get('/api/ecosystem/links', requireDeskAuth({ isProduction: IS_PROD, resolveSessionCookie: resolveLocalExpressSessionCookie, unauthorizedMessage: 'Auth0 SSO token required to access VZ Links.' }), async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO token required to access VZ Links.' });
      return;
    }
    const callerIdentity = { sub: caller.sub, email: caller.email || '' };
    let remoteItems: EcosystemShortlink[] = [];
    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        Origin: 'https://desk.vz.gay',
        Referer: 'https://desk.vz.gay/',
        'X-VZ-SSO-Sub': caller.sub,
      };
      if (caller.email) {
        headers['X-VZ-SSO-Email'] = caller.email;
        headers['X-VZ-Actor-Email'] = caller.email;
      }
      if (caller.rawBearer) {
        headers.Authorization = `Bearer ${caller.rawBearer}`;
      }
      if (process.env.VZ_ECOSYSTEM_SERVICE_KEY) {
        headers['X-VZ-Ecosystem-Key'] = process.env.VZ_ECOSYSTEM_SERVICE_KEY;
      }
      const upstream = await fetch(`${ECOSYSTEM_HOSTS.links}/api/links/shortlinks`, {
        headers,
        signal: AbortSignal.timeout(3500),
      });
      if (upstream.ok) {
        const payload = (await upstream.json()) as { shortlinks?: Array<Record<string, unknown>> };
        if (Array.isArray(payload.shortlinks) && payload.shortlinks.length > 0) {
          // Strict per-account ownership filter so cross-account links are NEVER leaked
          const ownedRemote = filterShortlinksForUser(
            payload.shortlinks as Array<{ slug: string } & Record<string, unknown>>,
            callerIdentity
          );
          remoteItems = ownedRemote.slice(0, 50).map((s) => {
            const slug = String(s.slug || '');
            return {
              slug,
              targetUrl: String(s.targetUrl || s.url || ''),
              title: typeof s.title === 'string' ? s.title : undefined,
              clicks: Number(s.clicks || 0),
              createdAt: String(s.createdAt || new Date().toISOString()),
              shortUrl: String(s.shortUrl || `https://imy.li/s/${slug}`),
            };
          });
        }
      }
    } catch {
      // Fall through cleanly to caller-owned local synced cache in dev/preview
    }

    const ownedLocal: EcosystemShortlink[] = filterShortlinksForUser(
      localShortlinksStore,
      callerIdentity
    ).map(({ ownerSub: _s, ownerEmail: _e, ...rest }) => rest);

    const seen = new Set<string>();
    const combined: EcosystemShortlink[] = [];
    for (const item of [...ownedLocal, ...remoteItems]) {
      if (seen.has(item.slug)) continue;
      seen.add(item.slug);
      combined.push(item);
    }

    res.json({
      service: 'links',
      source: remoteItems.length > 0 ? 'api-proxy' : 'local-preview',
      liveHost: 'links.vz.gay',
      synced: true,
      note: 'Tautan pendek difilter ketat per akun Galbay SSO Anda.',
      items: combined,
    } satisfies EcosystemSyncResponse<EcosystemShortlink>);
  });

  app.post('/api/ecosystem/links/shorten', requireDeskAuth({ isProduction: IS_PROD, resolveSessionCookie: resolveLocalExpressSessionCookie, unauthorizedMessage: 'Auth0 SSO token required to shorten links.' }), async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO token required to shorten links.' });
      return;
    }
    const body = req.body as { targetUrl?: string; customSlug?: string; title?: string };
    const targetUrl = typeof body.targetUrl === 'string' ? body.targetUrl.trim() : '';
    if (!isPublicHttpTargetUrl(targetUrl)) {
      res.status(400).json({ error: 'URL tujuan tidak valid atau menunjuk jaringan privat.' });
      return;
    }
    const parsedUrl = new URL(targetUrl);
    const normalizedTargetUrl = parsedUrl.toString();
    const explicitCustomSlug = sanitizeSlug(typeof body.customSlug === 'string' ? body.customSlug : '');
    const tokInfo = extractTokCanonicalInfo(normalizedTargetUrl);

    // Prevent duplicate imy.li shortlinks per account for the same canonical tok_* (+ ?pk=) link
    if (tokInfo) {
      const callerOwnedLocal = filterShortlinksForUser(localShortlinksStore, {
        sub: caller.sub,
        email: caller.email || '',
      });
      const localMatch = findExistingShortlinkForTokUrl(
        callerOwnedLocal,
        normalizedTargetUrl,
        explicitCustomSlug
      );
      if (localMatch) {
        const { ownerSub: _s, ownerEmail: _e, ...publicMatch } = localMatch;
        res.status(200).json({
          shortlink: {
            ...publicMatch,
            shortUrl: resolveCandidateShortUrl(localMatch),
          },
          source: 'local-dedup',
          deduplicated: true,
        });
        return;
      }

      // Also check upstream links.vz.gay (strictly filtered to caller identity) when no customSlug is forced
      if (!explicitCustomSlug) {
        try {
          const lookupHeaders: Record<string, string> = {
            Accept: 'application/json',
            Origin: 'https://desk.vz.gay',
            Referer: 'https://desk.vz.gay/',
            'X-VZ-SSO-Sub': caller.sub,
          };
          if (caller.email) {
            lookupHeaders['X-VZ-SSO-Email'] = caller.email;
            lookupHeaders['X-VZ-Actor-Email'] = caller.email;
          }
          if (caller.rawBearer) lookupHeaders.Authorization = `Bearer ${caller.rawBearer}`;
          if (process.env.VZ_ECOSYSTEM_SERVICE_KEY) {
            lookupHeaders['X-VZ-Ecosystem-Key'] = process.env.VZ_ECOSYSTEM_SERVICE_KEY;
          }
          const upstreamList = await fetch(`${ECOSYSTEM_HOSTS.links}/api/links/shortlinks`, {
            headers: lookupHeaders,
            signal: AbortSignal.timeout(3000),
          });
          if (upstreamList.ok) {
            const payload = (await upstreamList.json()) as {
              shortlinks?: Array<Record<string, unknown>>;
            };
            if (Array.isArray(payload.shortlinks) && payload.shortlinks.length > 0) {
              const ownedRemote = filterShortlinksForUser(
                payload.shortlinks as Array<{ slug: string } & Record<string, unknown>>,
                { sub: caller.sub, email: caller.email || '' }
              );
              const remoteMatch = findExistingShortlinkForTokUrl(
                ownedRemote,
                normalizedTargetUrl,
                explicitCustomSlug
              );
              if (remoteMatch) {
                const matchedSlug = String(remoteMatch.slug || '');
                const matchedShortUrl = resolveCandidateShortUrl(remoteMatch);
                const matchedRecord: OwnedShortlinkRecord = {
                  slug: matchedSlug,
                  targetUrl: resolveCandidateTargetUrl(remoteMatch) || normalizedTargetUrl,
                  title:
                    typeof remoteMatch.title === 'string' && remoteMatch.title.trim()
                      ? remoteMatch.title
                      : parsedUrl.hostname,
                  clicks: Number(remoteMatch.clicks || 0),
                  createdAt: String(
                    remoteMatch.createdAt || remoteMatch.created_at || new Date().toISOString()
                  ),
                  shortUrl: matchedShortUrl,
                  ownerSub: caller.sub,
                  ownerEmail: caller.email || '',
                };
                localShortlinksStore = [
                  matchedRecord,
                  ...localShortlinksStore.filter((l) => l.slug !== matchedSlug),
                ];
                saveLocalShortlinks(localShortlinksStore);
                const { ownerSub: _s, ownerEmail: _e, ...publicMatch } = matchedRecord;
                res.status(200).json({
                  shortlink: publicMatch,
                  source: 'api-proxy',
                  deduplicated: true,
                });
                return;
              }
            }
          }
        } catch {
          // Proceed to mint if upstream lookup is unavailable
        }
      }
    }

    let slug = explicitCustomSlug || `vz-${crypto.randomBytes(3).toString('hex')}`;
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : undefined;
    let shortUrl = `https://imy.li/s/${slug}`;

    let syncedRemote = false;
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Origin: 'https://desk.vz.gay',
        Referer: 'https://desk.vz.gay/',
        'X-VZ-SSO-Sub': caller.sub,
      };
      if (caller.email) {
        headers['X-VZ-SSO-Email'] = caller.email;
        headers['X-VZ-Actor-Email'] = caller.email;
      }
      if (caller.rawBearer) headers.Authorization = `Bearer ${caller.rawBearer}`;
      if (process.env.VZ_ECOSYSTEM_SERVICE_KEY) {
        headers['X-VZ-Ecosystem-Key'] = process.env.VZ_ECOSYSTEM_SERVICE_KEY;
      }

      const upstream = await fetch(`${ECOSYSTEM_HOSTS.links}/api/links/shortlinks`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          url: normalizedTargetUrl,
          targetUrl: normalizedTargetUrl,
          slug,
          customSlug: slug,
          title,
          ownerSub: caller.sub,
          ownerEmail: caller.email,
        }),
        signal: AbortSignal.timeout(4000),
      });
      if (upstream.ok) {
        syncedRemote = true;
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
          // Keep locally computed slug & shortUrl if upstream returned empty body
        }
      }
    } catch {
      // Save locally in dev/sandbox preview
    }

    const createdRecord: OwnedShortlinkRecord = {
      slug,
      targetUrl: normalizedTargetUrl,
      title: title || parsedUrl.hostname,
      clicks: 0,
      createdAt: new Date().toISOString(),
      shortUrl,
      ownerSub: caller.sub,
      ownerEmail: caller.email || '',
    };

    localShortlinksStore = [createdRecord, ...localShortlinksStore.filter((l) => l.slug !== slug)];
    saveLocalShortlinks(localShortlinksStore);

    const { ownerSub: _s, ownerEmail: _e, ...publicShortlink } = createdRecord;
    res.status(201).json({
      shortlink: publicShortlink,
      source: syncedRemote ? 'api-proxy' : 'local-preview',
      deduplicated: false,
    });
  });

  app.get('/api/ecosystem/files', requireDeskAuth({ isProduction: IS_PROD, resolveSessionCookie: resolveLocalExpressSessionCookie, unauthorizedMessage: 'Auth0 SSO token required to sync VZ Files.' }), async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO token required to sync VZ Files.' });
      return;
    }
    if (caller.rawBearer) {
      try {
        const upstream = await fetch(`${ECOSYSTEM_HOSTS.files}/api/history`, {
          headers: {
            Authorization: `Bearer ${caller.rawBearer}`,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(3500),
        });
        if (upstream.ok) {
          const payload = (await upstream.json()) as { items?: Array<Record<string, unknown>> };
          if (Array.isArray(payload.items)) {
            const items: EcosystemFileRecord[] = payload.items.slice(0, 50).map((f) => ({
              hash: String(f.hash || ''),
              name: String(f.name || 'Untitled File'),
              size: Number(f.size || 0),
              url: String(f.url || 'https://files.vz.gay'),
              sourceType: String(f.source_type || f.sourceType || 'vzfiles'),
              profileLabel: typeof f.profile_label === 'string' ? f.profile_label : undefined,
              createdAt: String(f.created_at || f.createdAt || new Date().toISOString()),
            }));
            res.json({
              service: 'files',
              source: 'api-proxy',
              liveHost: 'files.vz.gay',
              synced: true,
              items,
            } satisfies EcosystemSyncResponse<EcosystemFileRecord>);
            return;
          }
        }
      } catch {
        // Fall back gracefully
      }
    }

    res.json({
      service: 'files',
      source: 'local-preview',
      liveHost: 'files.vz.gay',
      synced: true,
      note: 'Masuk dengan akun SSO Anda untuk menyinkronkan riwayat berkas pribadi dari VZ Files (files.vz.gay).',
      items: localFilesPreview,
    } satisfies EcosystemSyncResponse<EcosystemFileRecord>);
  });

  app.get('/api/ecosystem/mail', requireDeskAuth({ isProduction: IS_PROD, resolveSessionCookie: resolveLocalExpressSessionCookie, unauthorizedMessage: 'Auth0 SSO token required to access VZ Mail.' }), async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO token required to access VZ Mail.' });
      return;
    }
    const ownedPackets = filterMailPacketsForUser(
      localMailStore as Array<EcosystemMailPacket & { ownerSub?: string; ownerEmail?: string }>,
      { sub: caller.sub, email: caller.email || '' }
    );
    res.json({
      service: 'mail',
      source: 'local-preview',
      liveHost: 'mail.vz.gay',
      synced: true,
      note: 'Terhubung dengan layanan VZ Mail (mail.vz.gay) — difilter khusus per akun Galbay SSO Anda.',
      items: ownedPackets,
    } satisfies EcosystemSyncResponse<EcosystemMailPacket>);
  });

  app.post('/api/ecosystem/mail/send', requireDeskAuth({ isProduction: IS_PROD, resolveSessionCookie: resolveLocalExpressSessionCookie, unauthorizedMessage: 'Auth0 SSO token required to send VZ Mail.' }), async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO token required to send VZ Mail.' });
      return;
    }
    const body = req.body as { to?: string; subject?: string; text?: string; from?: string };
    const to = typeof body.to === 'string' ? body.to.trim() : '';
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!isValidEmailFormat(to) || !subject || !text) {
      res.status(400).json({ error: 'Alamat tujuan, subjek, dan isi pesan wajib diisi.' });
      return;
    }

    const packet: EcosystemMailPacket & { ownerSub?: string; ownerEmail?: string } = {
      id: `pkt-${crypto.randomUUID().slice(0, 6)}`,
      from: caller.email || 'tim@imy.li',
      to,
      subject: subject.slice(0, 140),
      snippet: text.slice(0, 220),
      receivedAt: new Date().toISOString(),
      ttlHours: 72,
      ownerSub: caller.sub,
      ownerEmail: caller.email || '',
    };
    localMailStore.unshift(packet);
    res.status(201).json({ queued: true, packet });
  });

  // ============================================================================
  // ZERO-KNOWLEDGE CLOUD .ANF VAULT BACKUP (Desk-generated 17-app .anf ONLY)
  // ============================================================================
  app.get('/api/vault/backups', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const owned = localVaultBackupsStore
      .filter((b) => b.ownerSub === caller.sub)
      .map(({ ownerSub: _s, anfBase64: _b, ...item }) => item);
    const usedBytes = owned.reduce((sum, b) => sum + b.sizeBytes, 0);
    res.json({
      backups: owned,
      quota: {
        usedCount: owned.length,
        maxItems: ANF_CLOUD_BACKUP_MAX_ITEMS,
        usedBytes,
        maxTotalBytes: ANF_CLOUD_BACKUP_MAX_TOTAL_BYTES,
        maxPerFileBytes: ANF_CLOUD_BACKUP_MAX_BYTES,
      },
    });
  });

  app.post('/api/vault/backups', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const body = (req.body || {}) as { anfBase64?: string; fileName?: string };
    const b64 = typeof body.anfBase64 === 'string' ? body.anfBase64.trim() : '';
    if (!b64) {
      res.status(400).json({ error: 'Payload berkas .anf terenkripsi wajib disertakan.' });
      return;
    }
    let bytes: Uint8Array;
    try {
      bytes = decodeAnfBase64ToBytes(b64);
    } catch {
      res.status(400).json({ error: 'Encoding base64 .anf tidak valid.' });
      return;
    }
    const validation = validateDeskGeneratedAnfForCloudBackup(bytes, ANF_CLOUD_BACKUP_MAX_BYTES);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const owned = localVaultBackupsStore.filter((b) => b.ownerSub === caller.sub);
    const usedBytes = owned.reduce((sum, b) => sum + b.sizeBytes, 0);
    if (owned.length >= ANF_CLOUD_BACKUP_MAX_ITEMS) {
      res.status(429).json({
        error: `Batas maksimal ${ANF_CLOUD_BACKUP_MAX_ITEMS} cadangan cloud .anf tercapai. Unduh .anf ke perangkat lokal atau hapus cadangan lama.`,
      });
      return;
    }
    if (usedBytes + validation.sizeBytes > ANF_CLOUD_BACKUP_MAX_TOTAL_BYTES) {
      res.status(413).json({
        error: 'Kuota total cadangan cloud .anf (10 MB per akun) penuh. Unduh .anf ke perangkat lokal.',
      });
      return;
    }

    const id = `anfb-${crypto.randomBytes(6).toString('hex')}`;
    const rawName =
      typeof body.fileName === 'string' && body.fileName.trim()
        ? body.fileName.trim().slice(0, 120)
        : validation.info.fileName.endsWith('.anf')
        ? validation.info.fileName
        : `${validation.info.fileName}.anf`;

    const stored: StoredCloudAnfBackup = {
      id,
      ownerSub: caller.sub,
      fileName: rawName,
      vzDocType: validation.info.vzDocType,
      vzDocTitle: validation.info.vzDocTitle || rawName,
      mode: validation.info.mode,
      sizeBytes: validation.sizeBytes,
      createdAt: new Date().toISOString(),
      anfBase64: b64,
    };
    localVaultBackupsStore = [stored, ...localVaultBackupsStore];
    saveVaultBackups(localVaultBackupsStore);
    unifiedLogStore.recordEvent({
      ownerSub: caller.sub,
      entityType: 'vault',
      entityId: stored.id,
      docType: stored.vzDocType,
      title: stored.vzDocTitle,
      domain: 'vault_anf',
      actionCode: 'vault_cloud_upload',
      storageStrategy: 'metadata_only',
      category: 'vault_anf',
      format: 'anf',
      fileName: stored.fileName,
      sizeBytes: stored.sizeBytes,
      summaryNote: `Uploaded Zero-Knowledge .anf backup (${stored.mode})`,
      metaDelta: sanitizeVaultAuditMeta({
        action: 'cloud_upload',
        backupId: stored.id,
        fileName: stored.fileName,
        containerMode: stored.mode,
        vzDocType: stored.vzDocType,
        vzDocTitle: stored.vzDocTitle,
        sizeBytes: stored.sizeBytes,
        status: 'success',
      }),
      actorSub: caller.sub,
      actorName: caller.name || caller.email || 'Vault Owner',
      actorEmail: caller.email,
    });

    const { ownerSub: _s, anfBase64: _b, ...publicItem } = stored;
    res.status(201).json({ backup: publicItem });
  });

  app.get('/api/vault/backups/:id/download', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const found = localVaultBackupsStore.find(
      (b) => b.id === req.params.id && b.ownerSub === caller.sub
    );
    if (!found) {
      res.status(404).json({ error: 'Cadangan .anf tidak ditemukan.' });
      return;
    }
    unifiedLogStore.recordEvent({
      ownerSub: caller.sub,
      entityType: 'vault',
      entityId: found.id,
      docType: found.vzDocType,
      title: found.vzDocTitle,
      domain: 'vault_anf',
      actionCode: 'vault_cloud_download',
      storageStrategy: 'metadata_only',
      category: 'vault_anf',
      format: 'anf',
      fileName: found.fileName,
      sizeBytes: found.sizeBytes,
      summaryNote: `Downloaded Zero-Knowledge .anf backup (${found.mode})`,
      metaDelta: sanitizeVaultAuditMeta({
        action: 'cloud_download',
        backupId: found.id,
        fileName: found.fileName,
        containerMode: found.mode,
        vzDocType: found.vzDocType,
        sizeBytes: found.sizeBytes,
        status: 'success',
      }),
      actorSub: caller.sub,
      actorName: caller.name || caller.email || 'Vault Owner',
      actorEmail: caller.email,
    });
    res.json({
      id: found.id,
      fileName: found.fileName,
      vzDocType: found.vzDocType,
      vzDocTitle: found.vzDocTitle,
      sizeBytes: found.sizeBytes,
      anfBase64: found.anfBase64,
    });
  });

  app.delete('/api/vault/backups/:id', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const target = localVaultBackupsStore.find(
      (b) => b.id === req.params.id && b.ownerSub === caller.sub
    );
    if (!target) {
      res.status(404).json({ error: 'Cadangan .anf tidak ditemukan.' });
      return;
    }
    localVaultBackupsStore = localVaultBackupsStore.filter(
      (b) => !(b.id === req.params.id && b.ownerSub === caller.sub)
    );
    saveVaultBackups(localVaultBackupsStore);
    unifiedLogStore.recordEvent({
      ownerSub: caller.sub,
      entityType: 'vault',
      entityId: target.id,
      docType: target.vzDocType,
      title: target.vzDocTitle,
      domain: 'vault_anf',
      actionCode: 'vault_cloud_delete',
      storageStrategy: 'metadata_only',
      fileName: target.fileName,
      sizeBytes: target.sizeBytes,
      summaryNote: 'Deleted cloud .anf backup',
      metaDelta: sanitizeVaultAuditMeta({
        action: 'cloud_delete',
        backupId: target.id,
        fileName: target.fileName,
        containerMode: target.mode,
        sizeBytes: target.sizeBytes,
        status: 'success',
      }),
      actorSub: caller.sub,
      actorName: caller.name || caller.email || 'Vault Owner',
      actorEmail: caller.email,
    });
    res.json({ deleted: true, id: req.params.id });
  });

  // Official Abuse, DMCA & UU PDP Report Intake (strict validation + rate limit + Brevo API v3 + bounded storage)
  app.post('/api/legal/abuse-report', async (req, res) => {
    const ipKey = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
    const now = Date.now();
    const recent = (abuseRateWindow.get(ipKey) || []).filter((ts) => now - ts < 15 * 60 * 1000);
    if (recent.length >= 10) {
      res.status(429).json({
        error: 'Terlalu banyak pengiriman laporan dalam 15 menit. Silakan coba lagi nanti atau hubungi abuse@imy.li.',
      });
      return;
    }

    const validated = validateAbuseReportPayload(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    recent.push(now);
    abuseRateWindow.set(ipKey, recent);

    const report: AbuseReportRecord = {
      ...validated.data,
      ticketId: `VZ-ABUSE-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      receivedAt: new Date().toISOString(),
      escalationEmail: escalationEmailForCategory(validated.data.category),
    };

    const emailStatus = await sendBrevoAbuseNotifications(report, {
      apiKey: process.env.BREVO_API_KEY,
      senderEmail: process.env.BREVO_SENDER_EMAIL,
      senderName: process.env.BREVO_SENDER_NAME,
      moderationRecipients: process.env.BREVO_MODERATION_RECIPIENTS,
    });

    report.emailDelivery = {
      configured: emailStatus.configured,
      moderationSent: emailStatus.moderationSent,
      receiptSent: emailStatus.receiptSent,
    };

    abuseReportsStore.unshift(report);
    if (abuseReportsStore.length > 500) abuseReportsStore.length = 500;
    saveAbuseReports(abuseReportsStore);
    unifiedLogStore.recordEvent({
      ownerSub: 'admin:moderation',
      entityType: 'moderation',
      entityId: report.ticketId,
      title: `Abuse Report ${report.ticketId} (${report.category})`,
      domain: 'moderation',
      actionCode: 'abuse_report_received',
      storageStrategy: 'append_only',
      summaryNote: report.targetUrl || report.details.slice(0, 120),
      metaDelta: {
        ticketId: report.ticketId,
        category: report.category,
        targetType: report.targetType,
      },
      actorName: report.reporterName || report.reporterEmail,
      actorEmail: report.reporterEmail,
      createdAt: report.receivedAt,
    });

    res.status(201).json({ report });
  });

  // Owner-only Abuse Inbox management endpoints (requires verified Auth0 SSO owner token)
  app.get('/api/admin/abuse-reports', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    if (!isOwnerSsoEmail(getTrustedCallerEmail(caller), process.env.ADMIN_OWNER_EMAIL)) {
      res.status(403).json({ error: 'Forbidden — Owner SSO access required.' });
      return;
    }
    res.json({
      reports: abuseReportsStore,
      brevoConfigured: Boolean((process.env.BREVO_API_KEY || '').trim()),
    });
  });

  app.delete('/api/admin/abuse-reports/:ticketId', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    if (!isOwnerSsoEmail(getTrustedCallerEmail(caller), process.env.ADMIN_OWNER_EMAIL)) {
      res.status(403).json({ error: 'Forbidden — Owner SSO access required.' });
      return;
    }

    const ticketId = String(req.params.ticketId || '').toUpperCase();
    if (!TICKET_ID_PATTERN.test(ticketId)) {
      res.status(400).json({ error: 'Invalid ticket ID format.' });
      return;
    }

    const idx = abuseReportsStore.findIndex((r) => r.ticketId === ticketId);
    if (idx !== -1) {
      abuseReportsStore.splice(idx, 1);
      saveAbuseReports(abuseReportsStore);
    }

    res.json({ deleted: true, ticketId });
  });

  // Personal Safety Block List (Authenticated Auth0 SSO)
  app.get('/api/safety/blocks', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.setHeader('Vary', 'Authorization');
    const blocks = getBlocksForCaller(caller).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    res.json({ blocks });
  });

  app.post('/api/safety/blocks', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const rateKey = `blk:${caller.sub}`;
    const nowMs = Date.now();
    const recent = (formRateWindow.get(rateKey) || []).filter((ts) => nowMs - ts < 10 * 60 * 1000);
    if (recent.length >= 30) {
      res.status(429).json({ error: 'Terlalu banyak aksi pemblokiran dalam waktu singkat.' });
      return;
    }
    formRateWindow.set(rateKey, [...recent, nowMs]);

    const body = (req.body || {}) as {
      blockedEmail?: unknown;
      blockedName?: unknown;
      reason?: unknown;
    };
    const blockerEmail = normalizeSafetyEmail(getTrustedCallerEmail(caller) || caller.email);
    const validated = validateUserBlockRequest({
      blockerEmail,
      blockedEmail: body.blockedEmail,
      blockedName: body.blockedName,
      reason: body.reason,
    });
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const existingBlocks = getBlocksForCaller(caller);
    const alreadyExists = existingBlocks.find(
      (b) => normalizeSafetyEmail(b.blockedEmail) === validated.blockedEmail
    );
    if (!alreadyExists && existingBlocks.length >= MAX_BLOCKED_USERS_PER_ACCOUNT) {
      res.status(400).json({
        error: `Maksimal ${MAX_BLOCKED_USERS_PER_ACCOUNT} akun dapat diblokir per akun pengguna.`,
      });
      return;
    }

    const record: UserBlockRecord = {
      id: alreadyExists?.id || `blk_${crypto.randomBytes(6).toString('hex')}`,
      blockerSub: caller.sub,
      blockerEmail: blockerEmail || caller.email || '',
      blockedEmail: validated.blockedEmail,
      blockedName: validated.blockedName || alreadyExists?.blockedName,
      reason: validated.reason ?? alreadyExists?.reason,
      createdAt: alreadyExists?.createdAt || new Date().toISOString(),
    };

    userBlocksStore = [
      record,
      ...userBlocksStore.filter(
        (b) =>
          !(
            (b.blockerSub === caller.sub ||
              (blockerEmail && normalizeSafetyEmail(b.blockerEmail) === blockerEmail)) &&
            normalizeSafetyEmail(b.blockedEmail) === validated.blockedEmail
          )
      ),
    ];
    saveUserBlocks(userBlocksStore);
    res.status(201).json({ block: record });
  });

  app.delete('/api/safety/blocks/:target', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const rawTarget = String(req.params.target || '').trim();
    const cleanEmailTarget = normalizeSafetyEmail(rawTarget);
    const blockerEmail = normalizeSafetyEmail(getTrustedCallerEmail(caller) || caller.email);

    const before = userBlocksStore.length;
    userBlocksStore = userBlocksStore.filter((b) => {
      const isMine =
        b.blockerSub === caller.sub ||
        (Boolean(blockerEmail) && normalizeSafetyEmail(b.blockerEmail) === blockerEmail);
      if (!isMine) return true;
      return b.id !== rawTarget && normalizeSafetyEmail(b.blockedEmail) !== cleanEmailTarget;
    });
    if (userBlocksStore.length !== before) {
      saveUserBlocks(userBlocksStore);
    }
    res.json({ unblocked: true, target: rawTarget });
  });

  // Owner-Only Moderation Enforcement (Takedown Document / Delete Comment / Delete Chat Message / Global Ban)
  app.post('/api/admin/moderation/takedown', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const ownerEmail = getTrustedCallerEmail(caller);
    if (!isOwnerSsoEmail(ownerEmail, process.env.ADMIN_OWNER_EMAIL)) {
      res.status(403).json({ error: 'Forbidden — Owner SSO access required.' });
      return;
    }
    const body = (req.body || {}) as {
      action?: AbuseModerationAction;
      docId?: string;
      itemId?: string;
      reason?: string;
      ticketId?: string;
    };
    const action = body.action;
    const docId = typeof body.docId === 'string' ? body.docId.trim() : '';
    if (!ID_PATTERN.test(docId)) {
      res.status(400).json({ error: 'ID dokumen tidak valid.' });
      return;
    }
    const existing = documentsStore.get(docId);
    if (!existing) {
      res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
      return;
    }
    const cleanReason =
      sanitizeSafetyReason(body.reason, 240) ||
      'Konten melanggar ketentuan layanan atau kebijakan keamanan VZ Desk.';
    const nowIso = new Date().toISOString();
    const cleanTicketId =
      typeof body.ticketId === 'string' && TICKET_ID_PATTERN.test(body.ticketId.trim().toUpperCase())
        ? body.ticketId.trim().toUpperCase()
        : undefined;

    let updated: DeskDocument;
    if (action === 'takedown_document') {
      updated = {
        ...existing,
        moderation: {
          status: 'taken_down',
          reason: cleanReason,
          takenDownAt: nowIso,
          takenDownBy: ownerEmail || caller.email || 'owner',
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
      const itemId = typeof body.itemId === 'string' ? body.itemId.trim() : '';
      if (!itemId) {
        res.status(400).json({ error: 'ID komentar (itemId) wajib diisi.' });
        return;
      }
      updated = {
        ...existing,
        publicComments: (existing.publicComments || []).filter((c) => c.id !== itemId),
        version: existing.version + 1,
        updatedAt: nowIso,
      };
    } else if (action === 'delete_chat_message') {
      const itemId = typeof body.itemId === 'string' ? body.itemId.trim() : '';
      if (!itemId || !existing.chatData) {
        res.status(400).json({ error: 'ID pesan chat (itemId) tidak valid atau dokumen bukan VZ Chat.' });
        return;
      }
      updated = {
        ...existing,
        chatData: {
          channels: existing.chatData.channels.map((ch) => ({
            ...ch,
            messages: ch.messages.filter((m) => m.id !== itemId),
          })),
        },
        version: existing.version + 1,
        updatedAt: nowIso,
      };
    } else {
      res.status(400).json({ error: 'Aksi moderasi tidak dikenal.' });
      return;
    }

    const saved = await saveDocumentTieredLocal(updated);
    broadcastDocSyncToRoom(saved.id, saved);

    if (cleanTicketId) {
      const ticket = abuseReportsStore.find((r) => r.ticketId === cleanTicketId);
      if (ticket) {
        ticket.moderationAction = action;
        ticket.resolvedAt = nowIso;
        ticket.resolvedBy = ownerEmail || caller.email || 'owner';
        saveAbuseReports(abuseReportsStore);
      }
    }

    res.json({ ok: true, action, docId: saved.id, moderation: saved.moderation || null });
  });

  app.get('/api/admin/moderation/bans', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    if (!isOwnerSsoEmail(getTrustedCallerEmail(caller), process.env.ADMIN_OWNER_EMAIL)) {
      res.status(403).json({ error: 'Forbidden — Owner SSO access required.' });
      return;
    }
    res.json({ bans: platformBansStore });
  });

  app.post('/api/admin/moderation/bans', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const ownerEmail = getTrustedCallerEmail(caller);
    if (!isOwnerSsoEmail(ownerEmail, process.env.ADMIN_OWNER_EMAIL)) {
      res.status(403).json({ error: 'Forbidden — Owner SSO access required.' });
      return;
    }
    const body = (req.body || {}) as {
      bannedEmail?: unknown;
      bannedSub?: unknown;
      reason?: unknown;
      ticketId?: unknown;
    };
    const bannedEmail = normalizeSafetyEmail(body.bannedEmail);
    if (!bannedEmail || !isValidEmailFormat(bannedEmail)) {
      res.status(400).json({ error: 'Alamat email SSO yang akan dibanned tidak valid.' });
      return;
    }
    if (isOwnerSsoEmail(bannedEmail, process.env.ADMIN_OWNER_EMAIL)) {
      res.status(400).json({ error: 'Akun Pemilik (Owner) tidak dapat dibanned.' });
      return;
    }
    const reason =
      sanitizeSafetyReason(body.reason, 240) || 'Pelanggaran kebijakan keamanan & penyalahgunaan VZ Desk.';
    const nowIso = new Date().toISOString();
    const cleanTicketId =
      typeof body.ticketId === 'string' && TICKET_ID_PATTERN.test(body.ticketId.trim().toUpperCase())
        ? body.ticketId.trim().toUpperCase()
        : undefined;

    const record: PlatformBanRecord = {
      id: `ban_${crypto.randomBytes(6).toString('hex')}`,
      bannedEmail,
      bannedSub: typeof body.bannedSub === 'string' && body.bannedSub.trim() ? body.bannedSub.trim().slice(0, 120) : undefined,
      reason,
      bannedByEmail: ownerEmail || caller.email || 'owner',
      ticketId: cleanTicketId,
      createdAt: nowIso,
    };

    platformBansStore = [
      record,
      ...platformBansStore.filter((b) => normalizeSafetyEmail(b.bannedEmail) !== bannedEmail),
    ];
    savePlatformBans(platformBansStore);

    if (cleanTicketId) {
      const ticket = abuseReportsStore.find((r) => r.ticketId === cleanTicketId);
      if (ticket) {
        ticket.moderationAction = 'global_ban';
        ticket.resolvedAt = nowIso;
        ticket.resolvedBy = ownerEmail || caller.email || 'owner';
        saveAbuseReports(abuseReportsStore);
      }
    }

    res.status(201).json({ ban: record });
  });

  app.delete('/api/admin/moderation/bans/:target', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    if (!isOwnerSsoEmail(getTrustedCallerEmail(caller), process.env.ADMIN_OWNER_EMAIL)) {
      res.status(403).json({ error: 'Forbidden — Owner SSO access required.' });
      return;
    }
    const rawTarget = String(req.params.target || '').trim();
    const cleanEmailTarget = normalizeSafetyEmail(rawTarget);
    const before = platformBansStore.length;
    platformBansStore = platformBansStore.filter(
      (b) => b.id !== rawTarget && normalizeSafetyEmail(b.bannedEmail) !== cleanEmailTarget
    );
    if (platformBansStore.length !== before) {
      savePlatformBans(platformBansStore);
    }
    res.json({ unbanned: true, target: rawTarget });
  });

  // User Bug Reports & Support Intake (displayed side-by-side with Abuse Reports in Owner Moderation Panel)
  app.post('/api/support/bug-report', async (req, res) => {
    const ipKey = `bug:${(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64)}`;
    const now = Date.now();
    const recent = (abuseRateWindow.get(ipKey) || []).filter((ts) => now - ts < 15 * 60 * 1000);
    if (recent.length >= 12) {
      res.status(429).json({
        error: 'Terlalu banyak pengiriman laporan bug dalam 15 menit. Silakan coba lagi nanti.',
      });
      return;
    }
    const validated = validateBugReportPayload(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    recent.push(now);
    abuseRateWindow.set(ipKey, recent);
    const report: BugReportRecord = {
      ...validated.data,
      ticketId: `VZ-BUG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      receivedAt: new Date().toISOString(),
      status: 'open',
    };
    report.emailDelivery = await sendBrevoBugNotifications(report, {
      apiKey: process.env.BREVO_API_KEY,
      senderEmail: process.env.BREVO_SENDER_EMAIL,
      senderName: process.env.BREVO_SENDER_NAME,
      supportRecipients: process.env.BREVO_MODERATION_RECIPIENTS,
    });
    bugReportsStore.unshift(report);
    if (bugReportsStore.length > 500) bugReportsStore.length = 500;
    saveBugReports(bugReportsStore);
    res.status(201).json({ report });
  });

  app.get('/api/admin/bug-reports', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    if (!isOwnerSsoEmail(getTrustedCallerEmail(caller), process.env.ADMIN_OWNER_EMAIL)) {
      res.status(403).json({ error: 'Forbidden — Owner SSO access required.' });
      return;
    }
    res.json({ reports: bugReportsStore });
  });

  app.delete('/api/admin/bug-reports/:ticketId', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    if (!isOwnerSsoEmail(getTrustedCallerEmail(caller), process.env.ADMIN_OWNER_EMAIL)) {
      res.status(403).json({ error: 'Forbidden — Owner SSO access required.' });
      return;
    }
    const ticketId = String(req.params.ticketId || '').toUpperCase();
    if (!BUG_TICKET_PATTERN.test(ticketId)) {
      res.status(400).json({ error: 'Invalid bug ticket ID format.' });
      return;
    }
    const idx = bugReportsStore.findIndex((r) => r.ticketId === ticketId);
    if (idx !== -1) {
      bugReportsStore.splice(idx, 1);
      saveBugReports(bugReportsStore);
    }
    res.json({ deleted: true, ticketId });
  });

  // Cloudflare R2 Mirror Routes (Workspace Assets `/api/assets` & Custom Fonts `/api/fonts`)
  // (r2AssetsStore & r2FontsStore initialized at module scope so document routes can offload oversized Base64 assets)

  const toRefRecordServer = (a: StoredR2Asset): RefCountedBlobRecord => ({
    id: a.id,
    ownerKey: a.ownerSub,
    fileName: a.fileName,
    sha256: a.sha256,
    localFileName: a.localFileName,
    sizeBytes: a.sizeBytes,
    trashedAt: a.trashedAt || null,
    isShortcut: Boolean(a.isShortcut),
    shortcutTargetId: a.shortcutTargetId || null,
    shortcutTargetOwnerEmail: a.shortcutTargetOwnerEmail || null,
    shortcutTargetOwnerName: a.shortcutTargetOwnerName || null,
  });

  const hydrateAssetForClient = (a: StoredR2Asset): WorkspaceAssetItem => {
    const allRefs = r2AssetsStore.map(toRefRecordServer);
    const refCount = countPhysicalBlobReferences(allRefs, {
      sha256: a.sha256,
      localFileName: a.localFileName,
    });
    const base = stripOwnerMeta(a);
    if (a.isShortcut) {
      const shortcutTargetStatus = resolveShortcutTargetStatus(toRefRecordServer(a), allRefs);
      return {
        ...base,
        refCount,
        shortcutTargetStatus,
      };
    }
    return {
      ...base,
      refCount: Math.max(1, refCount),
    };
  };

  app.get('/api/assets/file/:id', (req, res) => {
    const assetId = String(req.params.id || '').trim();
    if (!R2_OBJECT_ID_PATTERN.test(assetId)) {
      res.status(400).json({ error: 'ID aset tidak valid.' });
      return;
    }
    const found = r2AssetsStore.find((a) => a.id === assetId && !a.trashedAt);
    if (!found) {
      res.status(404).json({ error: 'Aset tidak ditemukan.' });
      return;
    }
    let resolvedAsset = found;
    if (found.isShortcut && found.shortcutTargetId) {
      const target = r2AssetsStore.find((a) => a.id === found.shortcutTargetId && !a.isShortcut);
      if (!target) {
        res.status(404).json({
          error: 'Berkas ini telah dihapus oleh pemilik. Hapus pintasan?',
          shortcutTargetStatus: 'deleted',
        });
        return;
      }
      if (target.trashedAt) {
        res.status(404).json({
          error:
            'Berkas ini sedang berada di Recycle Bin. Anda dapat menunggu pemilik memulihkannya atau menghapus pintasan ini.',
          shortcutTargetStatus: 'in_recycle_bin',
        });
        return;
      }
      resolvedAsset = target;
    }
    const diskPath = resolveConfinedPath(R2_ASSETS_DIR, resolvedAsset.localFileName);
    if (!diskPath || !fs.existsSync(diskPath)) {
      res.status(404).json({ error: 'Berkas biner aset tidak ditemukan.' });
      return;
    }
    res.setHeader('Content-Type', resolvedAsset.mimeType || 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (resolvedAsset.format === 'svg' || resolvedAsset.mimeType === 'image/svg+xml') {
      res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    }
    res.sendFile(diskPath);
  });

  app.get('/api/assets', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    const ownerSub = caller.sub || caller.email || 'local-dev-user';
    const owned = r2AssetsStore.filter((a) => a.ownerSub === ownerSub);
    const assets = owned.filter((a) => !a.trashedAt).map(hydrateAssetForClient);
    const trashedAssets = owned.filter((a) => Boolean(a.trashedAt)).map(hydrateAssetForClient);
    const totalBytes = assets.reduce(
      (sum, a) => sum + (a.isShortcut ? 0 : Number(a.sizeBytes || 0)),
      0
    );
    res.json({ assets, trashedAssets, totalBytes, r2Configured: true });
  });

  app.post('/api/assets', authGuard, express.json({ limit: '8mb' }), async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    const activeBan = getActiveBanForCaller(caller);
    if (activeBan) {
      res.status(403).json({ error: `Akun Anda dibatasi oleh tim moderasi VZ Desk: ${activeBan.reason}` });
      return;
    }
    const callerSub = caller.sub || caller.email || 'local-dev-user';
    const payload = (req.body || {}) as {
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
    };

    // Collaborative owner-quota attribution (Google Docs model):
    // Authenticated SSO collaborators uploading media into a shared document consume the document owner's storage quota.
    let ownerSub = callerSub;
    let attributedToOwner = false;
    let storageOwnerName: string | undefined;

    if (typeof payload.targetDocumentId === 'string' && payload.targetDocumentId.trim()) {
      const targetDocId = payload.targetDocumentId.trim();
      const targetDoc = documentsStore.get(targetDocId);
      if (!targetDoc || targetDoc.deletedAt) {
        res.status(404).json({ error: 'Dokumen tujuan unggahan media tidak ditemukan.' });
        return;
      }
      const shareToken = typeof payload.shareToken === 'string' ? payload.shareToken.trim() : '';
      const canWriteViaSso = canCallerWriteDoc(targetDoc, caller);
      const canWriteViaUnlisted =
        Boolean(shareToken) &&
        ((targetDoc.sharing.visibility === 'unlisted' &&
          targetDoc.sharing.unlistedToken === shareToken &&
          resolveUnlistedRole(targetDoc.sharing) === 'editor') ||
          findChannelByShareToken(targetDoc, shareToken)?.policy.linkRole === 'post');
      if (!canWriteViaSso && !canWriteViaUnlisted) {
        res.status(403).json({
          error: 'Forbidden — Anda tidak memiliki izin Editor pada dokumen tujuan untuk mengunggah media.',
        });
        return;
      }
      if (targetDoc.ownerSub) {
        ownerSub = targetDoc.ownerSub;
        attributedToOwner = ownerSub !== callerSub;
        storageOwnerName = targetDoc.ownerName || undefined;
      }
    }

    const bytes = decodeBase64PayloadNode(payload.base64 || '', 5 * 1024 * 1024);
    if (!bytes) {
      res.status(400).json({ error: 'Payload berkas tidak valid atau melebihi batas 5 MB.' });
      return;
    }
    const rawFileName = String(payload.fileName || 'image.webp');
    const lowerName = rawFileName.toLowerCase();
    const isCitationFile = lowerName.endsWith('.ris') || lowerName.endsWith('.bib');
    let validatedFormat: WorkspaceAssetItem['format'];
    let validatedMime: string;

    if (isCitationFile) {
      validatedFormat = lowerName.endsWith('.ris') ? 'ris' : 'bib';
      validatedMime =
        validatedFormat === 'ris'
          ? 'application/x-research-info-systems'
          : 'application/x-bibtex';
    } else {
      const check = detectAndValidateImageBinary(rawFileName, String(payload.mimeType || ''), bytes);
      if (!check.valid || !check.format || !check.mimeType) {
        res.status(400).json({ error: check.error || 'Berkas aset gambar tidak valid.' });
        return;
      }
      validatedFormat = check.format;
      validatedMime = check.mimeType;
    }

    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    const rawSha =
      typeof payload.originalSha256 === 'string' && /^[a-f0-9]{64}$/i.test(payload.originalSha256)
        ? payload.originalSha256.toLowerCase()
        : sha256;

    const owned = r2AssetsStore.filter((a) => a.ownerSub === ownerSub && !a.isShortcut);
    const activeOwned = owned.filter((a) => !a.trashedAt);
    const identicalActive = activeOwned.find(
      (a) =>
        a.sha256 === sha256 ||
        a.sha256 === rawSha ||
        (Boolean(a.originalSha256) && (a.originalSha256 === sha256 || a.originalSha256 === rawSha))
    );
    if (identicalActive) {
      res.json({
        status: 'reused_identical_hash',
        item: hydrateAssetForClient(identicalActive),
        r2Stored: true,
        attributedToOwner,
        storageOwnerName,
      });
      return;
    }

    const identicalTrashed = owned.find(
      (a) =>
        Boolean(a.trashedAt) &&
        (a.sha256 === sha256 ||
          a.sha256 === rawSha ||
          (Boolean(a.originalSha256) && (a.originalSha256 === sha256 || a.originalSha256 === rawSha)))
    );
    if (identicalTrashed) {
      identicalTrashed.trashedAt = undefined;
      saveStoredR2Assets(r2AssetsStore);
      res.json({
        status: 'restored_from_trash',
        item: hydrateAssetForClient(identicalTrashed),
        r2Stored: true,
        attributedToOwner,
        storageOwnerName,
      });
      return;
    }

    if (activeOwned.length >= MAX_WORKSPACE_ASSETS_PER_USER) {
      res.status(400).json({ error: `Batas maksimal ${MAX_WORKSPACE_ASSETS_PER_USER} aset aktif tercapai.` });
      return;
    }

    const cleanFileName = sanitizeAssetFileName(rawFileName);
    const pathResolution = resolveUniqueAssetVirtualPath(cleanFileName, sha256, activeOwned);
    const assetId = `ast_${sha256.slice(0, 12)}_${crypto.randomBytes(8).toString('hex')}`;
    const ext = validatedFormat === 'jpeg' ? 'jpg' : validatedFormat;

    // Cross-user SHA-256 content-addressed deduplication: reuse existing physical R2/disk blob if already stored
    const existingGlobalPhysical = findExistingPhysicalBlobBySha256(
      r2AssetsStore.map(toRefRecordServer),
      sha256
    );
    const existingSourceAsset = existingGlobalPhysical
      ? r2AssetsStore.find((a) => a.id === existingGlobalPhysical.id)
      : undefined;

    let localFileName = existingSourceAsset?.localFileName || `blob_${sha256}.${ext}`;
    let r2Key = existingSourceAsset?.r2Key || `blobs/sha256/${sha256}.${ext}`;
    const diskPath = resolveConfinedPath(R2_ASSETS_DIR, localFileName);
    if (!diskPath) {
      res.status(400).json({ error: 'Jalur berkas tidak valid.' });
      return;
    }
    if (!fs.existsSync(R2_ASSETS_DIR)) fs.mkdirSync(R2_ASSETS_DIR, { recursive: true });
    if (!fs.existsSync(diskPath)) {
      fs.writeFileSync(diskPath, bytes);
    }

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

    const entry: StoredR2Asset = {
      id: assetId,
      ownerSub,
      ownerEmail: caller.email || undefined,
      ownerName: caller.name || undefined,
      localFileName,
      fileName: pathResolution.finalFileName,
      virtualPath: pathResolution.virtualPath,
      mimeType: validatedMime,
      format: validatedFormat,
      sizeBytes: bytes.byteLength,
      sha256,
      originalSha256: rawSha !== sha256 ? rawSha : undefined,
      originalSizeBytes: origBytes,
      originalFormat: payload.originalFormat,
      compressedSavingsPercent: computedSavings,
      codecLabel: payload.codecLabel,
      dataUrl: '',
      r2Key,
      remoteUrl: `/api/assets/file/${assetId}`,
      storageBackend: 'r2',
      width: typeof payload.width === 'number' ? payload.width : undefined,
      height: typeof payload.height === 'number' ? payload.height : undefined,
      uploadedAt: new Date().toISOString(),
    };
    r2AssetsStore.unshift(entry);
    saveStoredR2Assets(r2AssetsStore);

    res.status(201).json({
      status: pathResolution.hadNameCollision ? 'renamed_different_hash' : 'uploaded_new',
      conflictingPath: pathResolution.conflictingPath,
      item: hydrateAssetForClient(entry),
      r2Stored: true,
      deduplicatedPhysicalBlob: Boolean(existingSourceAsset),
      attributedToOwner,
      storageOwnerName,
    });
  });

  // Copy shared asset to caller's workspace (/assets): counts toward copier's quota, reuses 1 physical R2 blob via SHA-256
  app.post('/api/assets/copy-to-workspace', authGuard, express.json({ limit: '8mb' }), async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    const ownerSub = caller.sub || caller.email || 'local-dev-user';
    const body = (req.body || {}) as {
      sourceAssetId?: string;
      fileName?: string;
      mimeType?: string;
      format?: WorkspaceAssetItem['format'];
      sizeBytes?: number;
      sha256?: string;
      base64?: string;
      sourceOwnerEmail?: string;
      sourceOwnerName?: string;
    };

    const sourceById = body.sourceAssetId
      ? r2AssetsStore.find((a) => a.id === body.sourceAssetId && !a.isShortcut)
      : undefined;
    const sourceBySha =
      !sourceById && body.sha256
        ? r2AssetsStore.find(
            (a) =>
              !a.isShortcut &&
              a.sha256.toLowerCase() === String(body.sha256).trim().toLowerCase()
          )
        : undefined;
    const sourceAsset = sourceById || sourceBySha;

    const sha256 = sourceAsset?.sha256 || String(body.sha256 || '').trim().toLowerCase();
    if (!sha256) {
      res.status(400).json({ error: 'SHA-256 atau sourceAssetId diperlukan untuk menyalin aset.' });
      return;
    }

    const ownedActive = r2AssetsStore.filter((a) => a.ownerSub === ownerSub && !a.trashedAt && !a.isShortcut);
    const alreadyCopied = ownedActive.find((a) => a.sha256 === sha256);
    if (alreadyCopied) {
      const hydrated = hydrateAssetForClient(alreadyCopied);
      res.json({
        status: 'reused_identical_hash',
        item: hydrated,
        refCount: hydrated.refCount,
      });
      return;
    }

    const fileName = sanitizeAssetFileName(body.fileName || sourceAsset?.fileName || 'shared-asset.webp');
    const pathResolution = resolveUniqueAssetVirtualPath(fileName, sha256, ownedActive);
    const assetId = `ast_${sha256.slice(0, 12)}_${crypto.randomBytes(8).toString('hex')}`;
    const format: WorkspaceAssetItem['format'] =
      sourceAsset?.format || body.format || (fileName.endsWith('.ris') ? 'ris' : fileName.endsWith('.bib') ? 'bib' : 'webp');
    const mimeType = sourceAsset?.mimeType || body.mimeType || 'application/octet-stream';
    const ext = format === 'jpeg' ? 'jpg' : format;

    let localFileName = sourceAsset?.localFileName || `blob_${sha256}.${ext}`;
    let r2Key = sourceAsset?.r2Key || `blobs/sha256/${sha256}.${ext}`;
    let sizeBytes = sourceAsset?.sizeBytes || Number(body.sizeBytes || 0);

    if (!sourceAsset && body.base64) {
      const bytes = decodeBase64PayloadNode(body.base64, 5 * 1024 * 1024);
      if (bytes) {
        sizeBytes = bytes.byteLength;
        const diskPath = resolveConfinedPath(R2_ASSETS_DIR, localFileName);
        if (diskPath) {
          if (!fs.existsSync(R2_ASSETS_DIR)) fs.mkdirSync(R2_ASSETS_DIR, { recursive: true });
          if (!fs.existsSync(diskPath)) fs.writeFileSync(diskPath, bytes);
        }
      }
    }

    const copiedEntry: StoredR2Asset = {
      id: assetId,
      ownerSub,
      ownerEmail: caller.email || undefined,
      ownerName: caller.name || undefined,
      localFileName,
      fileName: pathResolution.finalFileName,
      virtualPath: pathResolution.virtualPath,
      mimeType,
      format,
      sizeBytes,
      sha256,
      dataUrl: '',
      r2Key,
      remoteUrl: `/api/assets/file/${assetId}`,
      storageBackend: 'r2',
      uploadedAt: new Date().toISOString(),
      copiedFromAssetId: sourceAsset?.id || body.sourceAssetId,
      copiedFromOwnerEmail: sourceAsset?.ownerEmail || body.sourceOwnerEmail,
    };

    r2AssetsStore.unshift(copiedEntry);
    saveStoredR2Assets(r2AssetsStore);
    const hydrated = hydrateAssetForClient(copiedEntry);
    res.status(201).json({
      status: 'uploaded_new',
      item: hydrated,
      refCount: hydrated.refCount,
      deduplicatedPhysicalBlob: true,
    });
  });

  // Create lightweight symlink-style shortcut in caller's /assets (0 quota bytes, depends on owner's file)
  app.post('/api/assets/create-shortcut', authGuard, express.json({ limit: '512kb' }), async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    const ownerSub = caller.sub || caller.email || 'local-dev-user';
    const body = (req.body || {}) as {
      targetAssetId?: string;
      fileName?: string;
      mimeType?: string;
      format?: WorkspaceAssetItem['format'];
      sha256?: string;
      remoteUrl?: string;
      targetOwnerEmail?: string;
      targetOwnerName?: string;
    };

    const targetAsset = body.targetAssetId
      ? r2AssetsStore.find((a) => a.id === body.targetAssetId && !a.isShortcut)
      : undefined;
    const targetId = targetAsset?.id || body.targetAssetId || '';
    if (!targetId) {
      res.status(400).json({ error: 'targetAssetId diperlukan untuk membuat pintasan.' });
      return;
    }

    const ownedActive = r2AssetsStore.filter((a) => a.ownerSub === ownerSub && !a.trashedAt);
    const existingShortcut = ownedActive.find(
      (a) => a.isShortcut && a.shortcutTargetId === targetId
    );
    if (existingShortcut) {
      res.json({ item: hydrateAssetForClient(existingShortcut), status: 'reused_identical_hash' });
      return;
    }

    const baseName = sanitizeAssetFileName(body.fileName || targetAsset?.fileName || 'pintasan.webp');
    const shortcutName = baseName.startsWith('shortcut-') ? baseName : `shortcut-${baseName}`;
    const sha256 = targetAsset?.sha256 || String(body.sha256 || '').trim() || crypto.randomBytes(16).toString('hex');
    const pathResolution = resolveUniqueAssetVirtualPath(shortcutName, sha256, ownedActive);
    const shortcutId = `ast_${sha256.slice(0, 12)}_${crypto.randomBytes(8).toString('hex')}`;

    const shortcutEntry: StoredR2Asset = {
      id: shortcutId,
      ownerSub,
      ownerEmail: caller.email || undefined,
      ownerName: caller.name || undefined,
      localFileName: targetAsset?.localFileName || '',
      fileName: pathResolution.finalFileName,
      virtualPath: pathResolution.virtualPath,
      mimeType: targetAsset?.mimeType || body.mimeType || 'application/octet-stream',
      format: targetAsset?.format || body.format || 'file',
      sizeBytes: 0,
      sha256,
      dataUrl: '',
      r2Key: targetAsset?.r2Key,
      remoteUrl: `/api/assets/file/${shortcutId}`,
      storageBackend: 'r2',
      uploadedAt: new Date().toISOString(),
      isShortcut: true,
      shortcutTargetId: targetId,
      shortcutTargetOwnerEmail: targetAsset?.ownerEmail || body.targetOwnerEmail,
      shortcutTargetOwnerName: targetAsset?.ownerName || body.targetOwnerName,
    };

    r2AssetsStore.unshift(shortcutEntry);
    saveStoredR2Assets(r2AssetsStore);
    res.status(201).json({
      status: 'uploaded_new',
      item: hydrateAssetForClient(shortcutEntry),
    });
  });

  app.post('/api/assets/:id/restore', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    const ownerSub = caller.sub || caller.email || 'local-dev-user';
    const assetId = String(req.params.id || '').trim();
    if (!R2_OBJECT_ID_PATTERN.test(assetId)) {
      res.status(400).json({ error: 'ID aset tidak valid.' });
      return;
    }
    const found = r2AssetsStore.find((a) => a.id === assetId && a.ownerSub === ownerSub);
    if (!found) {
      res.status(404).json({ error: 'Aset tidak ditemukan.' });
      return;
    }
    found.trashedAt = undefined;
    saveStoredR2Assets(r2AssetsStore);
    res.json({ restored: true, item: hydrateAssetForClient(found) });
  });

  app.delete('/api/assets/:id', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    const ownerSub = caller.sub || caller.email || 'local-dev-user';
    const assetId = String(req.params.id || '').trim();
    if (!R2_OBJECT_ID_PATTERN.test(assetId)) {
      res.status(400).json({ error: 'ID aset tidak valid.' });
      return;
    }
    const idx = r2AssetsStore.findIndex((a) => a.id === assetId && a.ownerSub === ownerSub);
    if (idx === -1) {
      res.status(404).json({ error: 'Aset tidak ditemukan.' });
      return;
    }
    const permanent = String(req.query.permanent || '') === 'true';
    if (permanent) {
      const target = r2AssetsStore[idx];
      const refEval = evaluatePermanentDeleteRefCount(
        r2AssetsStore.map(toRefRecordServer),
        toRefRecordServer(target)
      );
      const [removed] = r2AssetsStore.splice(idx, 1);
      // Reference-counted delete prevention: ONLY unlink physical R2/disk blob when remainingRefs === 0
      if (refEval.shouldDeletePhysical && removed.localFileName) {
        const diskPath = resolveConfinedPath(R2_ASSETS_DIR, removed.localFileName);
        if (diskPath && fs.existsSync(diskPath)) {
          try {
            fs.unlinkSync(diskPath);
          } catch {
            // ignore
          }
        }
      }
      saveStoredR2Assets(r2AssetsStore);
      res.json({
        deleted: true,
        permanent: true,
        id: assetId,
        physicalBlobDeleted: refEval.shouldDeletePhysical,
        remainingRefs: refEval.remainingRefs,
      });
      return;
    }
    r2AssetsStore[idx].trashedAt = new Date().toISOString();
    saveStoredR2Assets(r2AssetsStore);
    res.json({ trashed: true, item: hydrateAssetForClient(r2AssetsStore[idx]) });
  });

  // Zero-zombie-data VZ Chat message deletion / global channel purge endpoint
  app.delete('/api/chat/:docId/channels/:channelId/messages', authGuard, express.json({ limit: '256kb' }), async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    const docId = String(req.params.docId || '').trim();
    const channelId = String(req.params.channelId || '').trim();
    const doc = documentsStore.get(docId);
    if (!doc || doc.type !== 'chat' || !doc.chatData) {
      res.status(404).json({ error: 'Ruang obrolan VZ Chat tidak ditemukan.' });
      return;
    }
    const channel = doc.chatData.channels.find((c) => c.id === channelId);
    if (!channel) {
      res.status(404).json({ error: 'Kanal obrolan tidak ditemukan.' });
      return;
    }
    const body = (req.body || {}) as {
      mode?: 'single' | 'batch' | 'purge_all';
      messageIds?: string[];
    };
    const callerSub = caller.sub || '';
    const callerEmail = (caller.email || '').trim().toLowerCase();
    const isRoomCreator =
      (Boolean(callerSub) && doc.ownerSub === callerSub) ||
      (Boolean(callerEmail) && (doc.ownerEmail || '').trim().toLowerCase() === callerEmail) ||
      (doc.ownerSub === 'auth0|workspace-user' && (!callerSub || callerSub.startsWith('local')));
    const actorRole = resolveUserChatRole({
      chatData: doc.chatData,
      channelId,
      userEmail: callerEmail,
      isRoomCreator,
      ownerEmail: doc.ownerEmail,
    });

    if (body.mode === 'purge_all') {
      if (!canUserModerateChannel(actorRole)) {
        res.status(403).json({
          error:
            'Hanya Pemilik Ruang, Admin Ruangan, atau Admin Kanal yang dapat menghapus seluruh riwayat global.',
        });
        return;
      }
      const purged = purgeAllChatChannelHistory({ channel, isRoomCreator, actorRole });
      doc.chatData = {
        ...doc.chatData,
        channels: doc.chatData.channels.map((c) => (c.id === channelId ? purged.updatedChannel : c)),
      };
      doc.updatedAt = new Date().toISOString();
      await saveDocumentTieredLocal(doc);
      res.json({ purged: true, removedCount: purged.removedCount, channel: purged.updatedChannel });
      return;
    }

    const messageIds = Array.isArray(body.messageIds) ? body.messageIds.map(String) : [];
    const scrubbed = scrubChatMessagesInChannel({
      channel,
      messageIds,
      actorEmail: caller.email,
      actorName: caller.name,
      isRoomCreator,
      actorRole,
    });
    if (scrubbed.deletedCount === 0) {
      res.status(403).json({ error: 'Tidak ada pesan yang dapat dihapus (izin tidak mencukupi).' });
      return;
    }
    doc.chatData = {
      ...doc.chatData,
      channels: doc.chatData.channels.map((c) => (c.id === channelId ? scrubbed.updatedChannel : c)),
    };
    doc.updatedAt = new Date().toISOString();
    await saveDocumentTieredLocal(doc);
    res.json({
      deleted: true,
      deletedCount: scrubbed.deletedCount,
      deletedIds: scrubbed.deletedIds,
      channel: scrubbed.updatedChannel,
    });
  });

  // Custom Fonts R2 Mirror Routes
  app.get('/api/fonts/file/:id', (req, res) => {
    const fontId = String(req.params.id || '').trim();
    if (!R2_OBJECT_ID_PATTERN.test(fontId)) {
      res.status(400).json({ error: 'ID font tidak valid.' });
      return;
    }
    const found = r2FontsStore.find((f) => f.id === fontId && !f.trashedAt);
    if (!found) {
      res.status(404).json({ error: 'Font tidak ditemukan.' });
      return;
    }
    const diskPath = resolveConfinedPath(R2_FONTS_DIR, found.localFileName);
    if (!diskPath || !fs.existsSync(diskPath)) {
      res.status(404).json({ error: 'Berkas biner font tidak ditemukan.' });
      return;
    }
    const mime =
      found.format === 'woff2' ? 'font/woff2' : found.format === 'otf' ? 'font/otf' : 'font/ttf';
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(diskPath);
  });

  app.get('/api/fonts', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    const ownerSub = caller.sub || caller.email || 'local-dev-user';
    const owned = r2FontsStore.filter((f) => f.ownerSub === ownerSub);
    const fonts = owned.filter((f) => !f.trashedAt).map(stripOwnerMeta);
    const trashedFonts = owned.filter((f) => Boolean(f.trashedAt)).map(stripOwnerMeta);
    const totalBytes = fonts.reduce((sum, f) => sum + Number(f.sizeBytes || 0), 0);
    res.json({ fonts, trashedFonts, totalBytes, r2Configured: true });
  });

  app.post('/api/fonts', authGuard, express.json({ limit: '3mb' }), async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    const ownerSub = caller.sub || caller.email || 'local-dev-user';
    const payload = (req.body || {}) as { fileName?: string; base64?: string };
    const bytes = decodeBase64PayloadNode(payload.base64 || '', 1.5 * 1024 * 1024);
    if (!bytes) {
      res.status(400).json({ error: 'Payload font tidak valid atau melebihi batas 1,5 MB.' });
      return;
    }
    const rawFileName = String(payload.fileName || 'custom-font.woff2');
    const check = validateCustomFontFile({ name: rawFileName, size: bytes.byteLength }, bytes);
    if (!check.valid || !check.format) {
      res.status(400).json({ error: check.error || 'Berkas font tidak valid.' });
      return;
    }
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    const owned = r2FontsStore.filter((f) => f.ownerSub === ownerSub);
    const activeOwned = owned.filter((f) => !f.trashedAt);
    const identicalActive = activeOwned.find((f) => f.sha256 && f.sha256 === sha256);
    if (identicalActive) {
      res.json({
        status: 'reused_identical_hash',
        font: stripOwnerMeta(identicalActive),
        r2Stored: true,
      });
      return;
    }
    const identicalTrashed = owned.find((f) => Boolean(f.trashedAt) && f.sha256 === sha256);
    if (identicalTrashed) {
      identicalTrashed.trashedAt = undefined;
      saveStoredR2Fonts(r2FontsStore);
      res.json({
        status: 'restored_from_trash',
        font: stripOwnerMeta(identicalTrashed),
        r2Stored: true,
      });
      return;
    }
    if (activeOwned.length >= MAX_CUSTOM_FONTS_PER_USER) {
      res.status(400).json({ error: `Maksimal ${MAX_CUSTOM_FONTS_PER_USER} font kustom aktif.` });
      return;
    }

    const cleanFileName = sanitizeAssetFileName(rawFileName);
    const baseVirtualPath = `/fonts/${cleanFileName}`;
    const baseName = cleanFileName
      .replace(/\.(woff2|ttf|otf)$/i, '')
      .replace(/[^a-zA-Z0-9 \-]/g, ' ')
      .trim();
    let familyName = baseName || `VZ Custom Font ${activeOwned.length + 1}`;
    let finalFileName = cleanFileName;
    let virtualPath = baseVirtualPath;
    let hadCollision = false;
    let conflictingPath: string | undefined;

    const collision = activeOwned.find(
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

    const ownerHash = crypto.createHash('sha256').update(ownerSub).digest('hex').slice(0, 16);
    const fontId = `fnt_${sha256.slice(0, 12)}_${crypto.randomBytes(8).toString('hex')}`;
    const localFileName = `${fontId}.${check.format}`;
    const r2Key = `users/${ownerHash}/fonts/${localFileName}`;
    const diskPath = resolveConfinedPath(R2_FONTS_DIR, localFileName);
    if (!diskPath) {
      res.status(400).json({ error: 'Jalur berkas font tidak valid.' });
      return;
    }
    if (!fs.existsSync(R2_FONTS_DIR)) fs.mkdirSync(R2_FONTS_DIR, { recursive: true });
    fs.writeFileSync(diskPath, bytes);

    const entry: StoredR2Font = {
      id: fontId,
      ownerSub,
      localFileName,
      familyName,
      fileName: finalFileName,
      virtualPath,
      format: check.format,
      sizeBytes: bytes.byteLength,
      sha256,
      dataUrl: '',
      r2Key,
      remoteUrl: `/api/fonts/file/${fontId}`,
      storageBackend: 'r2',
      uploadedAt: new Date().toISOString(),
    };
    r2FontsStore.unshift(entry);
    saveStoredR2Fonts(r2FontsStore);

    res.status(201).json({
      status: hadCollision ? 'renamed_different_hash' : 'uploaded_new',
      conflictingPath,
      font: stripOwnerMeta(entry),
      r2Stored: true,
    });
  });

  app.post('/api/fonts/:id/restore', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    const ownerSub = caller.sub || caller.email || 'local-dev-user';
    const fontId = String(req.params.id || '').trim();
    if (!R2_OBJECT_ID_PATTERN.test(fontId)) {
      res.status(400).json({ error: 'ID font tidak valid.' });
      return;
    }
    const found = r2FontsStore.find((f) => f.id === fontId && f.ownerSub === ownerSub);
    if (!found) {
      res.status(404).json({ error: 'Font tidak ditemukan.' });
      return;
    }
    found.trashedAt = undefined;
    saveStoredR2Fonts(r2FontsStore);
    res.json({ restored: true, font: stripOwnerMeta(found) });
  });

  app.delete('/api/fonts/:id', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    const ownerSub = caller.sub || caller.email || 'local-dev-user';
    const fontId = String(req.params.id || '').trim();
    if (!R2_OBJECT_ID_PATTERN.test(fontId)) {
      res.status(400).json({ error: 'ID font tidak valid.' });
      return;
    }
    const idx = r2FontsStore.findIndex((f) => f.id === fontId && f.ownerSub === ownerSub);
    if (idx === -1) {
      res.status(404).json({ error: 'Font tidak ditemukan.' });
      return;
    }
    const permanent = String(req.query.permanent || '') === 'true';
    if (permanent) {
      const [removed] = r2FontsStore.splice(idx, 1);
      const diskPath = resolveConfinedPath(R2_FONTS_DIR, removed.localFileName);
      if (diskPath && fs.existsSync(diskPath)) {
        try {
          fs.unlinkSync(diskPath);
        } catch {
          // ignore
        }
      }
      saveStoredR2Fonts(r2FontsStore);
      res.json({ deleted: true, permanent: true, id: fontId });
      return;
    }
    r2FontsStore[idx].trashedAt = new Date().toISOString();
    saveStoredR2Fonts(r2FontsStore);
    res.json({ trashed: true, font: stripOwnerMeta(r2FontsStore[idx]) });
  });

  // ============================================================================
  // SERVER-FIRST UNIFIED LOGS & BTRFS-STYLE COPY-ON-WRITE REVISION ENGINE API
  // ============================================================================
  const VALID_LOG_DOMAINS = new Set<UnifiedLogDomain>([
    'export',
    'document_activity',
    'forms',
    'chat',
    'vault_anf',
    'moderation',
    'citation',
    'workspace_assets',
    'ecosystem',
  ]);

  app.get('/api/logs/unified', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const trustedEmail = getTrustedCallerEmail(caller);
    const isOwner = isOwnerSsoEmail(trustedEmail, process.env.ADMIN_OWNER_EMAIL);
    const domainParam = typeof req.query.domain === 'string' ? req.query.domain : 'all';
    if (domainParam === 'moderation' && !isOwner) {
      res.status(403).json({ error: 'Forbidden — Owner SSO access required for moderation logs.' });
      return;
    }
    const accessibleDocIds = new Set<string>();
    for (const doc of documentsStore.values()) {
      if (canCallerReadDoc(doc, caller)) accessibleDocIds.add(doc.id);
    }

    const result = unifiedLogStore.queryUnifiedLogs({
      callerSub: caller.sub,
      isOwner,
      accessibleDocIds,
      domain: domainParam,
      category: typeof req.query.category === 'string' ? req.query.category : 'all',
      entityId: typeof req.query.entityId === 'string' ? req.query.entityId : undefined,
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
      limit: Number(req.query.limit) || 60,
      cursor: typeof req.query.cursor === 'string' ? req.query.cursor : undefined,
    });
    res.json(result);
  });

  app.post('/api/logs/events', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    if (getActiveBanForCaller(caller)) {
      res.status(403).json({ error: 'Account restricted from writing logs.' });
      return;
    }
    const body = (req.body || {}) as { events?: Partial<UnifiedAuditLogEvent>[] };
    const rawList = Array.isArray(body.events) ? body.events.slice(0, 50) : [];
    if (rawList.length === 0) {
      res.status(400).json({ error: 'No log events provided.' });
      return;
    }
    const trustedEmail = getTrustedCallerEmail(caller);
    const isOwner = isOwnerSsoEmail(trustedEmail, process.env.ADMIN_OWNER_EMAIL);

    const savedEvents: UnifiedAuditLogEvent[] = [];
    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const domain = item.domain as UnifiedLogDomain;
      if (!VALID_LOG_DOMAINS.has(domain)) continue;
      if (domain === 'moderation' && !isOwner) continue;

      const title = typeof item.title === 'string' && item.title.trim() ? item.title.trim() : 'VZ Desk Event';
      const actionCode =
        typeof item.actionCode === 'string' && item.actionCode.trim()
          ? item.actionCode.trim()
          : 'recorded';

      const recorded = unifiedLogStore.recordEvent({
        id: typeof item.id === 'string' && ID_PATTERN.test(item.id) ? item.id : undefined,
        ownerSub: caller.sub,
        entityId:
          typeof item.entityId === 'string' && item.entityId.trim()
            ? item.entityId.trim().slice(0, 80)
            : undefined,
        docType: typeof item.docType === 'string' && isValidDocType(item.docType) ? item.docType : undefined,
        title,
        domain,
        actionCode,
        storageStrategy: item.storageStrategy,
        category: item.category,
        format: typeof item.format === 'string' ? item.format.slice(0, 24) : undefined,
        fileName: typeof item.fileName === 'string' ? item.fileName.slice(0, 180) : undefined,
        mimeType: typeof item.mimeType === 'string' ? item.mimeType.slice(0, 120) : undefined,
        sizeBytes: typeof item.sizeBytes === 'number' ? item.sizeBytes : undefined,
        cowRevId: typeof item.cowRevId === 'string' ? item.cowRevId.slice(0, 64) : undefined,
        recordCount: typeof item.recordCount === 'number' ? item.recordCount : undefined,
        summaryNote: typeof item.summaryNote === 'string' ? item.summaryNote.slice(0, 240) : undefined,
        metaDelta:
          item.metaDelta && typeof item.metaDelta === 'object'
            ? (item.metaDelta as Record<string, unknown>)
            : undefined,
        actorSub: caller.sub,
        actorName: caller.name || caller.email || 'VZ Desk User',
        actorEmail: trustedEmail || caller.email,
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : undefined,
      });
      savedEvents.push(recorded);
    }

    res.status(201).json({
      syncedIds: savedEvents.map((e) => e.id),
      events: savedEvents,
    });
  });

  app.delete('/api/logs/events/:id', authGuard, async (req, res) => {
    const eventId = req.params.id;
    if (!ID_PATTERN.test(eventId)) {
      res.status(400).json({ error: 'Invalid log event ID.' });
      return;
    }
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const deleteCowDelta = req.query.deleteCowDelta === 'true';
    const result = unifiedLogStore.deleteEvent(eventId, caller.sub, { deleteCowDelta });
    if (!result.deleted) {
      res.status(404).json({ error: 'Log event not found or protected.' });
      return;
    }
    const trustedEmail = getTrustedCallerEmail(caller);
    const isOwner = isOwnerSsoEmail(trustedEmail, process.env.ADMIN_OWNER_EMAIL);
    const accessibleDocIds = new Set<string>();
    for (const doc of documentsStore.values()) {
      if (canCallerReadDoc(doc, caller)) accessibleDocIds.add(doc.id);
    }
    const stats = unifiedLogStore.computeStatsForCaller({
      callerSub: caller.sub,
      isOwner,
      accessibleDocIds,
    });
    res.json({
      deleted: true,
      id: eventId,
      deletedCowRevId: result.deletedCowRevId ?? null,
      affectedDocId: result.affectedDocId ?? null,
      stats,
    });
  });

  app.delete('/api/logs/events', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const rawDomain = typeof req.query.domain === 'string' ? req.query.domain : 'export';
    if (rawDomain === 'moderation' || (rawDomain !== 'all' && !VALID_LOG_DOMAINS.has(rawDomain as UnifiedLogDomain))) {
      res.status(400).json({ error: 'Invalid or protected log domain.' });
      return;
    }
    const domain = rawDomain as UnifiedLogDomain | 'all';
    const pruneCowDeltas = req.query.pruneCowDeltas === 'true';
    const result = unifiedLogStore.clearDomainEvents(domain, caller.sub, { pruneCowDeltas });
    const trustedEmail = getTrustedCallerEmail(caller);
    const isOwner = isOwnerSsoEmail(trustedEmail, process.env.ADMIN_OWNER_EMAIL);
    const accessibleDocIds = new Set<string>();
    for (const doc of documentsStore.values()) {
      if (canCallerReadDoc(doc, caller)) accessibleDocIds.add(doc.id);
    }
    const stats = unifiedLogStore.computeStatsForCaller({
      callerSub: caller.sub,
      isOwner,
      accessibleDocIds,
    });
    res.json({
      cleared: true,
      domain,
      removed: result.removedEvents,
      prunedRevisions: result.prunedRevisions,
      prunedBlobs: result.prunedBlobs,
      affectedDocIds: result.affectedDocIds,
      stats,
    });
  });

  app.get('/api/documents/:id/revisions', authGuard, async (req, res) => {
    const { id } = req.params;
    if (!ID_PATTERN.test(id)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const existing = documentsStore.get(id);
    if (!existing) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!canCallerReadDoc(existing, caller)) {
      res.status(403).json({ error: 'Forbidden — insufficient permission to view revisions.' });
      return;
    }
    const rawFilter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
    const filter: 'all' | 'snapshots' | 'archived' =
      rawFilter === 'snapshots' || rawFilter === 'archived' ? rawFilter : 'all';
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 50;
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
    const data = unifiedLogStore.getDocumentRevisions(id, { limit, cursor, filter });
    res.json({
      storageMode: isAppendOnlyDocType(existing.type) ? 'append_only' : 'cow_btrfs',
      revisions: data.revisions,
      stats: data.stats,
      totalCount: data.totalCount,
      hasMore: data.hasMore,
      nextCursor: data.nextCursor,
    });
  });

  app.get('/api/documents/:id/revisions/:revId/reconstruct', authGuard, async (req, res) => {
    const { id, revId } = req.params;
    if (!ID_PATTERN.test(id) || !ID_PATTERN.test(revId)) {
      res.status(400).json({ error: 'Invalid document or revision ID.' });
      return;
    }
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const existing = documentsStore.get(id);
    if (!existing) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!canCallerReadDoc(existing, caller)) {
      res.status(403).json({ error: 'Forbidden — insufficient permission to reconstruct revision.' });
      return;
    }
    const reconstructed = unifiedLogStore.reconstructDocumentRevision(id, revId);
    if (!reconstructed) {
      res.status(404).json({ error: 'Revision not found in CoW store.' });
      return;
    }
    res.json({
      revision: reconstructed.revision,
      document: sanitizeDocumentForCaller(reconstructed.payload as unknown as DeskDocument, caller),
    });
  });

  app.get('/api/documents/:id/chat-log', authGuard, async (req, res) => {
    const { id } = req.params;
    if (!ID_PATTERN.test(id)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const existing = documentsStore.get(id);
    if (!existing || existing.type !== 'chat') {
      res.status(404).json({ error: 'VZ Chat document not found.' });
      return;
    }
    if (!canCallerReadDoc(existing, caller)) {
      res.status(403).json({ error: 'Forbidden — insufficient permission to read chat log.' });
      return;
    }
    const access = resolveServerChatAccess(existing, caller);
    if (!access.hasRoomAccess) {
      res.status(403).json({ error: 'Forbidden — insufficient permission to read chat log.' });
      return;
    }
    const allowedSet = !access.isFullRoomAccess ? new Set(access.allowedChannelIds) : null;
    const messages = unifiedLogStore.getChatMessageEvents(id, allowedSet);
    res.json({
      storageMode: 'append_only',
      messages,
    });
  });

  app.get('/api/admin/moderation/logs', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    if (!isOwnerSsoEmail(getTrustedCallerEmail(caller), process.env.ADMIN_OWNER_EMAIL)) {
      res.status(403).json({ error: 'Forbidden — Owner SSO access required.' });
      return;
    }
    res.json({
      exportedAt: new Date().toISOString(),
      abuseReports: abuseReportsStore,
      bugReports: bugReportsStore,
      platformBans: platformBansStore,
    });
  });

  // Isolated 23rd D1 database local mirror (`vzdesk_ai_db` · `DB_AI`) — completely separate from workspace.store
  const loadIsolatedAiThreadsMap = (): Record<string, AiChatThread[]> => {
    try {
      if (fs.existsSync(AI_THREADS_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(AI_THREADS_FILE, 'utf8')) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, AiChatThread[]>;
        }
      }
    } catch {
      // ignore corrupted AI thread cache without affecting workspace.store
    }
    return {};
  };

  const isolatedAiThreadsBySub = loadIsolatedAiThreadsMap();
  const persistIsolatedAiThreads = () => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(AI_THREADS_FILE, JSON.stringify(isolatedAiThreadsBySub, null, 2), 'utf8');
    } catch {
      // Non-fatal isolated AI thread write error
    }
  };

  const AI_TRASH_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;
  const sweepExpiredAiThreadsForSub = (sub: string) => {
    const list = isolatedAiThreadsBySub[sub];
    if (!Array.isArray(list)) return [];
    const cutoff = Date.now() - AI_TRASH_RETENTION_MS;
    const cleaned = list.filter((t) => {
      if (!t.deletedAt) return true;
      const ts = Date.parse(t.deletedAt);
      return !Number.isFinite(ts) || ts >= cutoff;
    });
    if (cleaned.length !== list.length) {
      isolatedAiThreadsBySub[sub] = cleaned;
      persistIsolatedAiThreads();
    }
    return cleaned;
  };

  app.get('/api/ai/threads', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const all = sweepExpiredAiThreadsForSub(caller.sub);
    const active = all
      .filter((t) => !t.deletedAt)
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
    const trashed = all
      .filter((t) => Boolean(t.deletedAt))
      .sort((a, b) =>
        (b.deletedAt || b.updatedAt).localeCompare(a.deletedAt || a.updatedAt)
      );
    res.json({
      bound: true,
      storageMode: 'd1_isolated',
      databaseName: 'vzdesk_ai_db',
      kvBound: true,
      kvNamespace: 'DESK_AI_KV',
      threads: active,
      trashedThreads: trashed,
    });
  });

  app.post('/api/ai/threads', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const payload = (req.body && typeof req.body === 'object' ? req.body : {}) as { thread?: unknown };
    const sanitized = sanitizeAiChatThread(payload.thread ?? req.body);
    if (!sanitized) {
      res.status(400).json({ error: 'Invalid AI conversation thread payload.' });
      return;
    }
    const existing = isolatedAiThreadsBySub[caller.sub] || [];
    const idx = existing.findIndex((t) => t.id === sanitized.id);
    if (idx >= 0) {
      existing[idx] = sanitized;
    } else {
      existing.unshift(sanitized);
    }
    isolatedAiThreadsBySub[caller.sub] = existing.slice(0, 100);
    persistIsolatedAiThreads();
    res.json({
      bound: true,
      storageMode: 'd1_isolated',
      databaseName: 'vzdesk_ai_db',
      thread: sanitized,
    });
  });

  app.post('/api/ai/threads/empty-trash', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const list = isolatedAiThreadsBySub[caller.sub] || [];
    isolatedAiThreadsBySub[caller.sub] = list.filter((t) => !t.deletedAt);
    persistIsolatedAiThreads();
    res.json({ bound: true, storageMode: 'd1_isolated', databaseName: 'vzdesk_ai_db', emptied: true });
  });

  app.post('/api/ai/threads/:id/restore', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const threadId = String(req.params.id || '');
    if (!isValidAiThreadId(threadId)) {
      res.status(400).json({ error: 'Invalid AI thread ID.' });
      return;
    }
    const list = isolatedAiThreadsBySub[caller.sub] || [];
    const found = list.find((t) => t.id === threadId);
    if (!found) {
      res.json({ bound: true, storageMode: 'd1_isolated', databaseName: 'vzdesk_ai_db', restored: false });
      return;
    }
    found.deletedAt = null;
    found.updatedAt = new Date().toISOString();
    persistIsolatedAiThreads();
    res.json({ bound: true, storageMode: 'd1_isolated', databaseName: 'vzdesk_ai_db', restored: true });
  });

  app.patch('/api/ai/threads/:id', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const threadId = String(req.params.id || '');
    if (!isValidAiThreadId(threadId)) {
      res.status(400).json({ error: 'Invalid AI thread ID.' });
      return;
    }
    const list = isolatedAiThreadsBySub[caller.sub] || [];
    const found = list.find((t) => t.id === threadId && !t.deletedAt);
    if (!found) {
      res.json({ bound: true, storageMode: 'd1_isolated', databaseName: 'vzdesk_ai_db', updated: false });
      return;
    }
    const patchBody = req.body as { title?: string; pinned?: boolean };
    if (typeof patchBody.title === 'string' && patchBody.title.trim()) {
      found.title = patchBody.title.trim().slice(0, 120);
    }
    if (typeof patchBody.pinned === 'boolean') {
      found.pinned = patchBody.pinned;
    }
    found.updatedAt = new Date().toISOString();
    persistIsolatedAiThreads();
    res.json({ bound: true, storageMode: 'd1_isolated', databaseName: 'vzdesk_ai_db', updated: true });
  });

  app.delete('/api/ai/threads/:id', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const threadId = String(req.params.id || '');
    if (!isValidAiThreadId(threadId)) {
      res.status(400).json({ error: 'Invalid AI thread ID.' });
      return;
    }
    const isPermanent =
      req.query.permanent === '1' || req.query.permanent === 'true';
    const list = isolatedAiThreadsBySub[caller.sub] || [];
    if (isPermanent) {
      isolatedAiThreadsBySub[caller.sub] = list.filter((t) => t.id !== threadId);
      persistIsolatedAiThreads();
      res.json({
        bound: true,
        storageMode: 'd1_isolated',
        databaseName: 'vzdesk_ai_db',
        deleted: true,
        permanent: true,
      });
      return;
    }
    const nowIso = new Date().toISOString();
    const found = list.find((t) => t.id === threadId);
    if (found) {
      found.deletedAt = nowIso;
      found.pinned = false;
      found.updatedAt = nowIso;
      persistIsolatedAiThreads();
    }
    res.json({
      bound: true,
      storageMode: 'd1_isolated',
      databaseName: 'vzdesk_ai_db',
      deleted: true,
      softDeleted: true,
      deletedAt: nowIso,
    });
  });

  // Server-side Multi-Model AI Reasoning route (Workers AI REST + @google/genai SDK + 10-min TTL cache + Arisu 16-msg Memory + Auto-Fallback)
  const aiThinkRateLimit = new Map<string, { count: number; resetAt: number }>();
  const aiThinkResponseCache = new Map<
    string,
    { payload: AiThinkResponsePayload; expiresAt: number }
  >();

  app.post('/api/ai/think', authGuard, async (req, res) => {
    const caller = await resolveCallerFromRequest(req);
    if (caller.provider !== 'auth0' || !caller.sub) {
      res.status(401).json({ error: 'Auth0 SSO sign-in required.' });
      return;
    }
    const nowMs = Date.now();
    const rateBucket = aiThinkRateLimit.get(caller.sub);
    if (!rateBucket || nowMs > rateBucket.resetAt) {
      aiThinkRateLimit.set(caller.sub, { count: 1, resetAt: nowMs + 10 * 60_000 });
    } else if (rateBucket.count >= 30) {
      res.status(429).json({
        error: 'Batas permintaan asisten AI tercapai sementara. Coba lagi dalam beberapa menit.',
      });
      return;
    } else {
      rateBucket.count += 1;
    }
    const body = req.body as {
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

    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt || prompt.length > 4000) {
      res.status(400).json({ error: 'Prompt is required (max 4000 characters).' });
      return;
    }

    const startedAt = Date.now();
    const lang = body.lang === 'en' ? 'en' : 'id';
    const reasoningMode = normalizeAiReasoningMode(body.reasoningMode);
    const scope = normalizeAiContextScope(body.scope);
    const requestedModelSpec = resolveAuthorizedAiModel(body.model);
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

    if (!bypassCache) {
      const cachedEntry = aiThinkResponseCache.get(cacheKey);
      if (cachedEntry && cachedEntry.expiresAt > nowMs) {
        res.json({
          ...cachedEntry.payload,
          cached: true,
          latencyMs: Math.max(1, Date.now() - startedAt),
        });
        return;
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

    const cfAccountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
    const cfApiToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
    const geminiClient = createGeminiClient();

    const runWorkersAiRest = async (
      modelId: string
    ): Promise<{ rawText: string; separateReasoning?: string }> => {
      if (!cfAccountId || !cfApiToken) {
        throw new Error('Workers AI binding hanya aktif di Cloudflare Worker (atau atur CLOUDFLARE_ACCOUNT_ID & CLOUDFLARE_API_TOKEN).');
      }
      const modelSpec = resolveAuthorizedAiModel(modelId);
      const runPayload = buildWorkersAiRunPayload({
        model: modelSpec,
        reasoningMode,
        systemInstruction,
        historyMessages: safeHistory,
        userPrompt: fullPrompt,
      });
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
    };

    const runGeminiSdk = async (
      modelId: string
    ): Promise<{ rawText: string; separateReasoning?: string }> => {
      if (!geminiClient) {
        throw new Error('Secret GEMINI_API_KEY belum tersedia di server lokal.');
      }
      const modelSpec = resolveAuthorizedAiModel(modelId);
      const thinkingLevelStr = resolveGeminiThinkingLevelForMode(modelSpec, reasoningMode);
      const thinkingLevelEnum =
        thinkingLevelStr === 'MINIMAL'
          ? ThinkingLevel.MINIMAL
          : thinkingLevelStr === 'LOW'
          ? ThinkingLevel.LOW
          : thinkingLevelStr === 'MEDIUM'
          ? ThinkingLevel.MEDIUM
          : thinkingLevelStr === 'HIGH'
          ? ThinkingLevel.HIGH
          : null;

      const contents = [
        ...safeHistory.map((h) => ({
          role: h.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: h.content }],
        })),
        { role: 'user', parts: [{ text: fullPrompt }] },
      ];

      const response = await geminiClient.models.generateContent({
        model: modelSpec.id,
        contents,
        config: {
          systemInstruction,
          ...(thinkingLevelEnum ? { thinkingConfig: { thinkingLevel: thinkingLevelEnum } } : {}),
        },
      });
      return { rawText: (response.text ?? '').trim() };
    };

    let executedModelId = requestedModelSpec.id;
    let executedProvider: AiProviderKind = requestedModelSpec.provider;
    let fallbackUsed = false;
    let fallbackReason: string | null = null;
    let rawOutput: { rawText: string; separateReasoning?: string } | null = null;

    try {
      if (requestedModelSpec.provider === 'workers-ai') {
        try {
          rawOutput = await runWorkersAiRest(requestedModelSpec.id);
        } catch (primaryErr) {
          const primaryMsg = primaryErr instanceof Error ? primaryErr.message : 'Workers AI unavailable';
          if (geminiClient) {
            rawOutput = await runGeminiSdk(FALLBACK_GEMINI_SERVER_MODEL);
            executedModelId = FALLBACK_GEMINI_SERVER_MODEL;
            executedProvider = 'gemini-server';
            fallbackUsed = true;
            fallbackReason = `Auto-fallback pratinjau lokal ke ${FALLBACK_GEMINI_SERVER_MODEL} (di produksi Cloudflare memakai binding [ai] Workers AI)`;
          } else {
            throw new Error(primaryMsg);
          }
        }
      } else {
        try {
          rawOutput = await runGeminiSdk(requestedModelSpec.id);
        } catch (primaryErr) {
          const primaryMsg = primaryErr instanceof Error ? primaryErr.message : 'Gemini SDK error';
          if (cfAccountId && cfApiToken) {
            rawOutput = await runWorkersAiRest(FALLBACK_WORKERS_AI_MODEL);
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

      const payload: AiThinkResponsePayload = {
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
        aiThinkResponseCache.set(cacheKey, {
          payload,
          expiresAt: Date.now() + AI_THINK_CACHE_TTL_SECONDS * 1000,
        });
        // Prune stale entries if cache grows large
        if (aiThinkResponseCache.size > 200) {
          const cutoff = Date.now();
          for (const [k, entry] of aiThinkResponseCache.entries()) {
            if (entry.expiresAt <= cutoff) aiThinkResponseCache.delete(k);
          }
        }
      }

      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate AI analysis.';
      const status = message.includes('429') ? 429 : message.includes('403') ? 403 : 503;
      res.status(status).json({ error: message });
    }
  });

  // ── Presentation Dual-Screen Cast & Mobile Remote Control (PIN Registry + /ws/present-cast) ──
  interface CastPinRecord {
    sessionId: string;
    pinCode: string;
    presenterToken: string;
    title: string;
    expiresAt: number;
  }
  interface CastPeerSocket {
    ws: WebSocket;
    role: 'presenter' | 'audience' | 'remote';
    clientId: string;
  }
  interface CastRoomRecord {
    presenterToken: string;
    deckSnapshot: Record<string, unknown> | null;
    castState: Record<string, unknown> | null;
    peers: Map<string, CastPeerSocket>;
    expiresAt: number;
  }

  const CAST_SESSION_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
  const CAST_PIN_RE = /^\d{6}$/;
  const CAST_TOKEN_RE = /^[a-f0-9]{24,96}$/i;
  const CAST_TTL_MS = 4 * 60 * 60 * 1000;
  const presentCastPins = new Map<string, CastPinRecord>();
  const presentCastRooms = new Map<string, CastRoomRecord>();

  const pruneExpiredCastSessions = () => {
    const now = Date.now();
    for (const [pin, rec] of presentCastPins.entries()) {
      if (rec.expiresAt <= now) presentCastPins.delete(pin);
    }
    for (const [sid, room] of presentCastRooms.entries()) {
      if (room.expiresAt <= now && room.peers.size === 0) presentCastRooms.delete(sid);
    }
  };

  const broadcastCastPresence = (sessionId: string) => {
    const room = presentCastRooms.get(sessionId);
    if (!room) return;
    let audienceCount = 0;
    let remoteCount = 0;
    let presenterCount = 0;
    for (const peer of room.peers.values()) {
      if (peer.role === 'audience') audienceCount += 1;
      else if (peer.role === 'remote') remoteCount += 1;
      else presenterCount += 1;
    }
    const frame = JSON.stringify({
      type: 'cast:presence',
      presence: { audienceCount, remoteCount, presenterCount },
    });
    for (const peer of room.peers.values()) {
      if (peer.ws.readyState === WebSocket.OPEN) {
        try {
          peer.ws.send(frame);
        } catch {
          // Ignore closing socket
        }
      }
    }
  };

  app.post('/api/present-cast/sessions', (req, res) => {
    pruneExpiredCastSessions();
    const body = (req.body || {}) as {
      sessionId?: unknown;
      pinCode?: unknown;
      presenterToken?: unknown;
      title?: unknown;
    };
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    let pinCode = typeof body.pinCode === 'string' ? body.pinCode.replace(/\D/g, '') : '';
    const presenterToken = typeof body.presenterToken === 'string' ? body.presenterToken.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';

    if (!CAST_SESSION_ID_RE.test(sessionId) || !CAST_TOKEN_RE.test(presenterToken)) {
      res.status(400).json({ error: 'Invalid presentation cast session payload.' });
      return;
    }
    if (!CAST_PIN_RE.test(pinCode)) {
      pinCode = String(100000 + crypto.randomInt(900000));
    }

    // Avoid colliding with another active session's PIN
    const existingPin = presentCastPins.get(pinCode);
    if (existingPin && existingPin.sessionId !== sessionId && existingPin.expiresAt > Date.now()) {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const candidate = String(100000 + crypto.randomInt(900000));
        if (!presentCastPins.has(candidate)) {
          pinCode = candidate;
          break;
        }
      }
    }

    // Protect existing room token from overwrite by unauthorized caller
    const existingRoom = presentCastRooms.get(sessionId);
    if (existingRoom && existingRoom.presenterToken !== presenterToken) {
      res.status(403).json({ error: 'Session ID already owned by another presenter.' });
      return;
    }

    const expiresAt = Date.now() + CAST_TTL_MS;
    if (presentCastPins.size > 2000) {
      const oldestKey = presentCastPins.keys().next().value;
      if (oldestKey) presentCastPins.delete(oldestKey);
    }
    presentCastPins.set(pinCode, { sessionId, pinCode, presenterToken, title, expiresAt });
    if (!existingRoom) {
      presentCastRooms.set(sessionId, {
        presenterToken,
        deckSnapshot: null,
        castState: null,
        peers: new Map(),
        expiresAt,
      });
    } else {
      existingRoom.expiresAt = expiresAt;
    }

    res.json({ ok: true, sessionId, pinCode, expiresAt });
  });

  app.get('/api/present-cast/sessions/:pin', (req, res) => {
    pruneExpiredCastSessions();
    const pin = String(req.params.pin || '').replace(/\D/g, '');
    if (!CAST_PIN_RE.test(pin)) {
      res.status(400).json({ error: 'PIN harus berupa 6 digit angka.' });
      return;
    }
    const rec = presentCastPins.get(pin);
    if (!rec || rec.expiresAt <= Date.now()) {
      res.status(404).json({ error: 'Sesi presentasi tidak ditemukan atau sudah berakhir.' });
      return;
    }
    // Strictly omit presenterToken so audience PIN lookup remains read-only
    res.json({ ok: true, sessionId: rec.sessionId, title: rec.title });
  });

  // HTTP server & WebSocket Server for real-time collaboration + VZ Chat + Presentation Cast
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const castWss = new WebSocketServer({ noServer: true });

  castWss.on(
    'connection',
    (
      ws: WebSocket,
      _request: http.IncomingMessage,
      castMeta: { sessionId: string; role: 'presenter' | 'audience' | 'remote'; clientId: string; presenterToken: string }
    ) => {
      const { sessionId, role, clientId, presenterToken } = castMeta;
      let room = presentCastRooms.get(sessionId);
      if (!room) {
        room = {
          presenterToken,
          deckSnapshot: null,
          castState: null,
          peers: new Map(),
          expiresAt: Date.now() + CAST_TTL_MS,
        };
        presentCastRooms.set(sessionId, room);
      }
      room.expiresAt = Date.now() + CAST_TTL_MS;

      const prevPeer = room.peers.get(clientId);
      if (prevPeer && prevPeer.ws !== ws) {
        try {
          prevPeer.ws.close(1000, 'Replaced by fresh cast connection');
        } catch {
          // Ignore
        }
      }
      room.peers.set(clientId, { ws, role, clientId });

      // Hydrate newly joined screen or reconnected remote immediately
      if (room.deckSnapshot && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'deck:snapshot', deck: room.deckSnapshot }));
      }
      if (room.castState && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'state:full', state: room.castState }));
      }
      broadcastCastPresence(sessionId);

      ws.on('message', (raw) => {
        const text = String(raw);
        if (text.length > 512 * 1024) return;
        // Audience peers are strictly read-only
        if (role === 'audience') return;

        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(text) as Record<string, unknown>;
        } catch {
          return;
        }
        const msgType = typeof msg.type === 'string' ? msg.type : '';
        const allowedControlTypes = new Set([
          'deck:snapshot',
          'state:full',
          'slide:change',
          'overlay:change',
          'laser:move',
          'ink:upsert',
          'ink:clear',
          'timer:sync',
          'cast:end',
        ]);
        if (!allowedControlTypes.has(msgType)) return;

        const activeRoom = presentCastRooms.get(sessionId);
        if (!activeRoom) return;
        activeRoom.expiresAt = Date.now() + CAST_TTL_MS;

        if (msgType === 'deck:snapshot' && msg.deck && typeof msg.deck === 'object') {
          activeRoom.deckSnapshot = msg.deck as Record<string, unknown>;
        } else if (msgType === 'state:full' && msg.state && typeof msg.state === 'object') {
          activeRoom.castState = msg.state as Record<string, unknown>;
        } else if (activeRoom.castState) {
          if (msgType === 'slide:change') {
            activeRoom.castState = {
              ...activeRoom.castState,
              slideIndex: typeof msg.slideIndex === 'number' ? Math.max(0, Math.floor(msg.slideIndex)) : activeRoom.castState.slideIndex,
              direction: msg.direction === -1 ? -1 : 1,
              animStep: typeof msg.animStep === 'number' ? Math.max(0, Math.floor(msg.animStep)) : 0,
            };
          } else if (msgType === 'overlay:change') {
            activeRoom.castState = {
              ...activeRoom.castState,
              screenOverlay: msg.screenOverlay === 'black' || msg.screenOverlay === 'white' ? msg.screenOverlay : 'none',
            };
          } else if (msgType === 'laser:move') {
            activeRoom.castState = {
              ...activeRoom.castState,
              laserPos: msg.pos ?? null,
            };
          } else if (msgType === 'timer:sync') {
            activeRoom.castState = {
              ...activeRoom.castState,
              timerSec: typeof msg.timerSec === 'number' ? Math.max(0, Math.floor(msg.timerSec)) : activeRoom.castState.timerSec,
              timerRunning: typeof msg.timerRunning === 'boolean' ? msg.timerRunning : activeRoom.castState.timerRunning,
            };
          }
        }

        const relay = JSON.stringify({ ...msg, senderId: clientId });
        for (const peer of activeRoom.peers.values()) {
          if (peer.clientId === clientId) continue;
          if (peer.ws.readyState === WebSocket.OPEN) {
            try {
              peer.ws.send(relay);
            } catch {
              // Ignore closing socket
            }
          }
        }
      });

      const cleanupCastPeer = () => {
        const activeRoom = presentCastRooms.get(sessionId);
        if (!activeRoom) return;
        const current = activeRoom.peers.get(clientId);
        if (current && current.ws === ws) {
          activeRoom.peers.delete(clientId);
          broadcastCastPresence(sessionId);
        }
      };

      ws.on('close', cleanupCastPeer);
      ws.on('error', cleanupCastPeer);
    }
  );

  httpServer.on('upgrade', (request, socket, head) => {
    const reqHost = request.headers.host || 'localhost';
    const reqUrl = new URL(request.url || '/', `http://${reqHost}`);

    if (reqUrl.pathname === '/ws/present-cast') {
      if (!isAllowedWsOrigin(request.headers.origin, reqHost)) {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
      const sessionId = (reqUrl.searchParams.get('sessionId') || '').trim();
      const rawRole = (reqUrl.searchParams.get('role') || 'audience').trim();
      const role: 'presenter' | 'audience' | 'remote' =
        rawRole === 'presenter' || rawRole === 'remote' ? rawRole : 'audience';
      const token = (reqUrl.searchParams.get('token') || '').trim();

      if (!CAST_SESSION_ID_RE.test(sessionId)) {
        socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }

      const existingRoom = presentCastRooms.get(sessionId);
      if (role === 'presenter' || role === 'remote') {
        if (!CAST_TOKEN_RE.test(token)) {
          socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
          socket.destroy();
          return;
        }
        if (existingRoom && existingRoom.presenterToken && existingRoom.presenterToken !== token) {
          socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
          socket.destroy();
          return;
        }
      }

      const rawClientId = reqUrl.searchParams.get('clientId') || '';
      const verifiedClientId = ID_PATTERN.test(rawClientId)
        ? rawClientId
        : `cp_${crypto.randomUUID().slice(0, 8)}`;

      castWss.handleUpgrade(request, socket, head, (ws) => {
        castWss.emit('connection', ws, request, {
          sessionId,
          role,
          clientId: verifiedClientId,
          presenterToken: role === 'audience' ? existingRoom?.presenterToken || '' : token,
        });
      });
      return;
    }

    if (reqUrl.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    if (!isAllowedWsOrigin(request.headers.origin, reqHost)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    const docId = reqUrl.searchParams.get('docId') || '';
    const ticketKey = reqUrl.searchParams.get('ticket') || '';
    const ticket = ticketKey ? pendingWsTickets.get(ticketKey) : undefined;
    if (!ticket || ticket.expiresAt <= Date.now() || ticket.docId !== docId || !documentsStore.has(docId)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    pendingWsTickets.delete(ticketKey);

    const rawClientId = reqUrl.searchParams.get('clientId') || '';
    const verifiedClientId = ID_PATTERN.test(rawClientId)
      ? rawClientId
      : `cli_${crypto.randomUUID().slice(0, 8)}`;

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request, ticket, verifiedClientId);
    });
  });

  wss.on(
    'connection',
    (ws: WebSocket, _request: http.IncomingMessage, ticket: PendingWsTicket, verifiedClientId: string) => {
      const joinedDocId = ticket.docId;
      const clientId = verifiedClientId;
      const canWrite = ticket.canWrite;

      const peerCaller: AuthCaller = {
        sub: ticket.user.sub,
        email: ticket.user.email,
        emailVerified: ticket.user.emailVerified,
        provider: ticket.isGuest ? undefined : 'auth0',
      };

      const initialDoc = documentsStore.get(joinedDocId);
      const nowMs = Date.now();
      const presence: CollaboratorPresence = {
        clientId,
        sub: ticket.user.sub,
        name: ticket.user.name,
        email: ticket.user.email,
        color: ticket.user.color,
        role: resolveSocketPeerRole({
          isOwner:
            Boolean(initialDoc?.ownerSub && initialDoc.ownerSub === ticket.user.sub) ||
            Boolean(
              initialDoc?.ownerEmail &&
                ticket.user.email &&
                initialDoc.ownerEmail.toLowerCase() === ticket.user.email.toLowerCase()
            ),
          canWrite,
          isGuest: ticket.isGuest,
        }),
        connectedAt: nowMs,
        lastSeen: nowMs,
      };

      let room = collaborationRooms.get(joinedDocId);
      if (!room) {
        room = new Map();
        collaborationRooms.set(joinedDocId, room);
      }
      const existingSameClient = room.get(clientId);
      if (existingSameClient && existingSameClient.ws !== ws) {
        try {
          existingSameClient.ws.close(1000, 'Replaced by fresh tab connection');
        } catch {
          // Ignore closing error
        }
      }
      room.set(clientId, {
        ws,
        presence,
        canWrite,
        caller: peerCaller,
        isGuest: ticket.isGuest,
        isUnlistedSession: ticket.isUnlistedSession,
        channelShareToken: ticket.channelShareToken,
      });
      ws.send(
        JSON.stringify({
          type: 'doc:init',
          document: initialDoc
            ? sanitizeDocForWsPeer(initialDoc, canWrite, peerCaller, {
                isUnlistedSession: ticket.isUnlistedSession,
                channelShareToken: ticket.channelShareToken,
              })
            : null,
          collaborators: getRoomCollaborators(joinedDocId),
          clientId,
        })
      );

      broadcastToRoom(
        joinedDocId,
        {
          type: 'presence:list',
          collaborators: getRoomCollaborators(joinedDocId),
        },
        clientId
      );

      ws.on('message', (raw) => {
        const text = String(raw);
        if (text.length > 512 * 1024) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(text) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = msg.type;
        const activeRoom = collaborationRooms.get(joinedDocId);
        const member = activeRoom?.get(clientId);
        if (!member) return;

        if (type === 'room:join') {
          // Identity is server-verified via ticket; only color preference may update
          const user = (msg.user as Record<string, unknown>) || {};
          if (typeof user.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(user.color)) {
            member.presence.color = user.color;
          }
          member.presence.lastSeen = Date.now();
          broadcastToRoom(joinedDocId, {
            type: 'presence:list',
            collaborators: getRoomCollaborators(joinedDocId),
          });
          return;
        }

        if (type === 'presence:update') {
          member.presence = {
            ...member.presence,
            activeCell: typeof msg.activeCell === 'string' ? msg.activeCell.slice(0, 10) : undefined,
            activeSlide: typeof msg.activeSlide === 'number' ? msg.activeSlide : undefined,
            activeNodeId: typeof msg.activeNodeId === 'string' ? msg.activeNodeId.slice(0, 40) : undefined,
            cursorLine: typeof msg.cursorLine === 'number' ? msg.cursorLine : undefined,
            lastSeen: Date.now(),
          };
          broadcastToRoom(
            joinedDocId,
            {
              type: 'presence:list',
              collaborators: getRoomCollaborators(joinedDocId),
            },
            clientId
          );
          return;
        }

        if (type === 'doc:update') {
          if (!canWrite) {
            ws.send(JSON.stringify({ type: 'error', message: 'Forbidden — read-only document access.' }));
            return;
          }
          const existing = documentsStore.get(joinedDocId);
          if (!existing || !msg.patch || typeof msg.patch !== 'object') return;
          const cleanPatch = member.isUnlistedSession
            ? sanitizeUnlistedEditorPatch(msg.patch as Record<string, unknown>)
            : filterAllowedWsPatch(msg.patch as Record<string, unknown>);
          if (Object.keys(cleanPatch).length === 0) return;

          if (member.isGuest && patchContainsInlineImageDataUrl(cleanPatch)) {
            ws.send(
              JSON.stringify({
                type: 'error',
                message: 'Unggah atau tempel gambar langsung mewajibkan login Auth0 SSO.',
              })
            );
            return;
          }

          if (existing.type === 'chat' && cleanPatch.chatData) {
            const wsActorEmail = !member.isGuest ? member.caller.email || '' : '';
            const wsIsOwner =
              !member.isGuest &&
              ((Boolean(member.caller.sub) && existing.ownerSub === member.caller.sub) ||
                (Boolean(wsActorEmail) &&
                  (existing.ownerEmail || '').trim().toLowerCase() === wsActorEmail.toLowerCase()));
            const wsMentionCheck = validateIncomingChatPatchMentions({
              existingChatData: existing.chatData,
              incomingChatData: cleanPatch.chatData as DeskDocument['chatData'],
              userEmail: wsActorEmail,
              isRoomCreator: wsIsOwner,
              ownerEmail: existing.ownerEmail,
              lang: 'id',
            });
            if (!wsMentionCheck.ok) {
              ws.send(JSON.stringify({ type: 'error', message: wsMentionCheck.error }));
              return;
            }
            if (member.channelShareToken) {
              delete cleanPatch.title;
              cleanPatch.chatData = mergeChannelScopedChatUpdate(
                existing.chatData,
                cleanPatch.chatData as DeskDocument['chatData'],
                resolveChatAccessForCaller(existing, {
                  isOwner: false,
                  channelShareToken: member.channelShareToken,
                }),
                {
                  actorEmail: wsActorEmail,
                  isOwner: wsIsOwner,
                  ownerEmail: existing.ownerEmail,
                }
              );
            } else if (!member.isUnlistedSession) {
              cleanPatch.chatData = mergeChannelScopedChatUpdate(
                existing.chatData,
                cleanPatch.chatData as DeskDocument['chatData'],
                resolveServerChatAccess(existing, member.caller),
                {
                  actorEmail: wsActorEmail,
                  isOwner: wsIsOwner,
                  ownerEmail: existing.ownerEmail,
                }
              );
            } else {
              cleanPatch.chatData = mergeChannelScopedChatUpdate(
                existing.chatData,
                cleanPatch.chatData as DeskDocument['chatData'],
                resolveChatAccessForCaller(existing, {
                  isOwner: wsIsOwner,
                  callerEmail: wsActorEmail,
                  hasFullRoomViaGroupOrBucket: true,
                  roomGroupRole: 'editor',
                }),
                {
                  actorEmail: wsActorEmail,
                  isOwner: wsIsOwner,
                  ownerEmail: existing.ownerEmail,
                }
              );
            }
          }

          const updated = applyDocumentPayloadPatch(
            existing,
            cleanPatch as Partial<DeskDocument>,
            {
              name: member.presence.name,
              email: member.presence.email,
              color: member.presence.color,
            }
          );

          documentsStore.set(joinedDocId, updated);
          persistDocumentsToStore(documentsStore);

          ws.send(
            JSON.stringify({
              type: 'doc:ack',
              version: updated.version,
              updatedAt: updated.updatedAt,
              activityLog: updated.activityLog,
            })
          );
          broadcastDocSyncToRoom(joinedDocId, updated, clientId, clientId);
        }
      });

      const handleLeaveRoom = () => {
        const activeRoom = collaborationRooms.get(joinedDocId);
        if (!activeRoom) return;
        const current = activeRoom.get(clientId);
        if (current && current.ws === ws) {
          activeRoom.delete(clientId);
        }
        if (activeRoom.size === 0) {
          collaborationRooms.delete(joinedDocId);
        } else {
          broadcastToRoom(joinedDocId, {
            type: 'presence:list',
            collaborators: getRoomCollaborators(joinedDocId),
          });
        }
      };

      ws.on('close', handleLeaveRoom);
      ws.on('error', handleLeaveRoom);
    }
  );

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[VZ Desk] Server listening on http://0.0.0.0:${PORT} (17-App Hybrid + UGC view.vz.gay + WS)`);
  });
}

startServer().catch((err) => {
  console.error('[VZ Desk] Fatal server error:', err);
  process.exit(1);
});
