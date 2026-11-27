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
import { buildSubdomainSeoMeta, injectSeoIntoHtml } from '../src/utils/seoManager';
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
import { createDefaultPayloadForType, createSeedDocuments } from '../src/data/seedDocuments';
import type {
  AbuseReportRecord,
  DeskDocType,
  DeskDocument,
  FormResponseRecord,
  SharePolicy,
  ShareRole,
  ShareVisibility,
} from '../src/types/desk';

export { DeskRoomDO };

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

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

export interface DeskWorkerEnv {
  ASSETS: Fetcher;
  DESK_DB?: D1Database;
  DESK_KV?: KVNamespace;
  DESK_ROOMS?: DurableObjectNamespace;
  // Existing Galbay Ecosystem Bindings (zero code merge, preserves existing data)
  VZMAIL_SERVICE?: Fetcher;
  LINKS_DB?: D1Database;
  LINKS_KV?: KVNamespace;
  FILES_DB?: D1Database;
  // Config vars & secrets
  AUTH0_DOMAIN?: string;
  AUTH0_CLIENT_ID?: string;
  AUTH0_AUDIENCE?: string;
  ADMIN_OWNER_EMAIL?: string;
  MAIL_ORIGIN?: string;
  LINKS_ORIGIN?: string;
  FILES_ORIGIN?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  BREVO_API_KEY?: string;
  BREVO_SENDER_EMAIL?: string;
  BREVO_SENDER_NAME?: string;
  BREVO_MODERATION_RECIPIENTS?: string;
}

interface VerifiedAuth0User {
  sub: string;
  email?: string;
  emailVerified?: boolean;
  name?: string;
}

const ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const TOKEN_PATTERN = /^[a-zA-Z0-9_-]{6,96}$/;
const VALID_DOC_TYPES = new Set<string>(ALL_DESK_DOC_TYPES);
const STORE_DO_NAME = '__desk_doc_store_v1__';

// Short-lived in-memory Auth0 /userinfo cache (keyed by SHA-256 token hash, 5-min TTL)
// Prevents hitting Auth0's strict /userinfo rate limit during rapid autosave edits.
const USERINFO_CACHE = new Map<string, { user: VerifiedAuth0User; expiresAt: number }>();
const USERINFO_CACHE_TTL_MS = 5 * 60 * 1000;
const USERINFO_CACHE_MAX = 500;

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
  "connect-src 'self' https://accounts.vz.gay https://*.auth0.com https://*.vz.gay wss://*.vz.gay https://imy.li https://cloudflareinsights.com",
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

  if (env.DESK_KV) {
    const kvKey = `rl:${scope}:${ipHash}`;
    try {
      const raw = await env.DESK_KV.get(kvKey, 'text');
      const timestamps = typeof raw === 'string' && raw
        ? (JSON.parse(raw) as number[]).filter((ts) => typeof ts === 'number' && now - ts < windowMs)
        : [];
      if (timestamps.length >= maxRequests) {
        return false;
      }
      timestamps.push(now);
      await env.DESK_KV.put(kvKey, JSON.stringify(timestamps), { expirationTtl: windowSec + 60 });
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

function sanitizeDocumentForPublic(doc: DeskDocument): DeskDocument {
  const base = stripPrivateActivityForPublic(doc);
  return {
    ...base,
    ownerSub: 'public',
    ownerEmail: 'published@vz.gay',
    formData: base.formData
      ? {
          ...base.formData,
          responses: [],
        }
      : undefined,
    sharing: {
      ...base.sharing,
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken: base.sharing.visibility === 'unlisted' ? base.sharing.unlistedToken : '',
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
    starred: typeof patch.starred === 'boolean' ? patch.starred : existing.starred,
    docContent: typeof patch.docContent === 'string' ? patch.docContent : existing.docContent,
    sheetData: patch.sheetData ?? existing.sheetData,
    presentationData: patch.presentationData ?? existing.presentationData,
    flowchartData: patch.flowchartData ?? existing.flowchartData,
    formData: patch.formData ?? existing.formData,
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

async function verifyAuth0Bearer(
  request: Request,
  env: DeskWorkerEnv
): Promise<{ user: VerifiedAuth0User | null; rawToken: string | null }> {
  const header = request.headers.get('authorization') || '';
  if (!header.toLowerCase().startsWith('bearer ')) {
    return { user: null, rawToken: null };
  }
  const token = header.slice(7).trim();
  if (!token) return { user: null, rawToken: null };

  const domain = (env.AUTH0_DOMAIN || 'accounts.vz.gay').trim();
  const cacheKey = await sha256Hex(`${domain}:${token}`);
  const cached = USERINFO_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { user: cached.user, rawToken: token };
  }

  try {
    const res = await fetch(`https://${domain}/userinfo`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    if (!res.ok) return { user: null, rawToken: token };
    const info = (await res.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };
    if (!info.sub) return { user: null, rawToken: token };
    const verified: VerifiedAuth0User = {
      sub: info.sub,
      email: info.email ? normalizeSsoEmail(info.email) : undefined,
      emailVerified: info.email_verified,
      name: info.name,
    };

    if (USERINFO_CACHE.size >= USERINFO_CACHE_MAX) {
      const oldestKey = USERINFO_CACHE.keys().next().value;
      if (oldestKey) USERINFO_CACHE.delete(oldestKey);
    }
    USERINFO_CACHE.set(cacheKey, { user: verified, expiresAt: Date.now() + USERINFO_CACHE_TTL_MS });
    return { user: verified, rawToken: token };
  } catch {
    return { user: null, rawToken: token };
  }
}


// ============================================================================
// PERSISTENT DOCUMENT STORAGE LAYER
// Primary: Cloudflare D1 (`DESK_DB` / vz_desk_db)
// Fallback: SQLite-backed Durable Object (`DESK_ROOMS`) when `DESK_DB` is not yet bound
// ============================================================================

async function upsertDocInD1(db: D1Database, doc: DeskDocument): Promise<void> {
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
        payload_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      hydrated.sharing.unlistedCanEdit ? 1 : 0,
      JSON.stringify(hydrated),
      hydrated.createdAt,
      hydrated.updatedAt
    )
    .run();

  // Keep publication index synchronized for view.vz.gay / pub.vz.gay
  if (hydrated.sharing.visibility === 'published' && hydrated.sharing.publish?.slug) {
    const pub = hydrated.sharing.publish;
    await db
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
        hydrated.id,
        pub.slug,
        pub.seoTitle,
        pub.seoDescription,
        pub.category,
        pub.canonicalHost || UGC_CANONICAL_HOST,
        pub.aliasHost || UGC_ALIAS_HOST,
        pub.shortlinkUrl || null,
        pub.viewCount ?? 1,
        pub.publishedAt || hydrated.updatedAt,
        hydrated.updatedAt
      )
      .run();
  } else {
    await db.prepare(`DELETE FROM document_publications WHERE document_id = ?`).bind(hydrated.id).run();
  }
}

async function ensureD1Seeded(db: D1Database): Promise<void> {
  const countRow = await db.prepare(`SELECT COUNT(*) AS cnt FROM documents`).first<{ cnt: number }>();
  if (countRow && Number(countRow.cnt) > 0) return;
  for (const seed of createSeedDocuments()) {
    try {
      await upsertDocInD1(db, seed);
    } catch {
      // Ignore concurrent seed race
    }
  }
}

function getFallbackStoreStub(env: DeskWorkerEnv): Fetcher | null {
  if (!env.DESK_ROOMS) return null;
  return env.DESK_ROOMS.get(env.DESK_ROOMS.idFromName(STORE_DO_NAME));
}

async function loadAllDocuments(env: DeskWorkerEnv): Promise<DeskDocument[]> {
  if (env.DESK_DB) {
    try {
      await ensureD1Seeded(env.DESK_DB);
      const rows = await env.DESK_DB.prepare(
        `SELECT payload_json FROM documents ORDER BY updated_at DESC LIMIT 500`
      ).all<{ payload_json: string }>();
      const docs: DeskDocument[] = [];
      for (const r of rows.results) {
        try {
          const parsed = JSON.parse(r.payload_json) as DeskDocument;
          docs.push({ ...parsed, activityLog: ensureInitialActivityLog(parsed) });
        } catch {
          // skip malformed
        }
      }
      return docs;
    } catch {
      // Fall through to DO fallback if D1 tables aren't migrated yet
    }
  }

  const stub = getFallbackStoreStub(env);
  if (stub) {
    const res = await stub.fetch('https://desk-internal/__store/documents');
    if (res.ok) {
      const data = (await res.json()) as { documents?: DeskDocument[] };
      return (data.documents || []).map((d) => ({ ...d, activityLog: ensureInitialActivityLog(d) }));
    }
  }
  return [];
}

async function loadDocumentById(env: DeskWorkerEnv, id: string): Promise<DeskDocument | null> {
  if (env.DESK_DB) {
    try {
      await ensureD1Seeded(env.DESK_DB);
      const row = await env.DESK_DB.prepare(`SELECT payload_json FROM documents WHERE id = ?`)
        .bind(id)
        .first<{ payload_json: string }>();
      if (row) {
        const parsed = JSON.parse(row.payload_json) as DeskDocument;
        return { ...parsed, activityLog: ensureInitialActivityLog(parsed) };
      }
      return null;
    } catch {
      // Fall through if schema not applied
    }
  }

  const stub = getFallbackStoreStub(env);
  if (stub) {
    const res = await stub.fetch(`https://desk-internal/__store/documents/${encodeURIComponent(id)}`);
    if (res.ok) {
      const data = (await res.json()) as { document?: DeskDocument };
      return data.document
        ? { ...data.document, activityLog: ensureInitialActivityLog(data.document) }
        : null;
    }
  }
  return null;
}

async function saveDocument(env: DeskWorkerEnv, doc: DeskDocument): Promise<DeskDocument> {
  const hydrated: DeskDocument = {
    ...doc,
    activityLog: ensureInitialActivityLog(doc),
  };

  if (env.DESK_DB) {
    try {
      await upsertDocInD1(env.DESK_DB, hydrated);
      return hydrated;
    } catch {
      // Fall through to DO fallback if D1 schema not yet applied
    }
  }

  const stub = getFallbackStoreStub(env);
  if (stub) {
    await stub.fetch(`https://desk-internal/__store/documents/${encodeURIComponent(hydrated.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(hydrated),
    });
    return hydrated;
  }

  throw new Error('Storage service temporarily unavailable.');
}

async function deleteDocumentById(env: DeskWorkerEnv, id: string): Promise<boolean> {
  if (env.DESK_DB) {
    try {
      const existing = await env.DESK_DB.prepare(`SELECT id FROM documents WHERE id = ?`)
        .bind(id)
        .first<{ id: string }>();
      if (!existing) return false;
      await env.DESK_DB.prepare(`DELETE FROM documents WHERE id = ?`).bind(id).run();
      return true;
    } catch {
      // Fall through
    }
  }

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
  if (env.DESK_DB) {
    try {
      await ensureD1Seeded(env.DESK_DB);
      const row = await env.DESK_DB.prepare(
        `SELECT d.payload_json
         FROM document_publications p
         JOIN documents d ON d.id = p.document_id
         WHERE p.slug = ? AND d.visibility = 'published'`
      )
        .bind(slug)
        .first<{ payload_json: string }>();
      if (row) return JSON.parse(row.payload_json) as DeskDocument;
      return null;
    } catch {
      // Fall through
    }
  }

  const all = await loadAllDocuments(env);
  return all.find((d) => d.sharing.visibility === 'published' && d.sharing.publish?.slug === slug) ?? null;
}

async function loadUnlistedDocByToken(env: DeskWorkerEnv, token: string): Promise<DeskDocument | null> {
  if (env.DESK_DB) {
    try {
      await ensureD1Seeded(env.DESK_DB);
      const row = await env.DESK_DB.prepare(
        `SELECT payload_json FROM documents WHERE visibility = 'unlisted' AND unlisted_token = ?`
      )
        .bind(token)
        .first<{ payload_json: string }>();
      if (row) return JSON.parse(row.payload_json) as DeskDocument;
      return null;
    } catch {
      // Fall through
    }
  }

  const all = await loadAllDocuments(env);
  return all.find((d) => d.sharing.visibility === 'unlisted' && d.sharing.unlistedToken === token) ?? null;
}

function collectGroupMemberEmails(docs: DeskDocument[]): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const doc of docs) {
    if (doc.type === 'groups' && doc.groupsData) {
      for (const grp of doc.groupsData.groups) {
        map[grp.id] = grp.members.map((m) => normalizeSsoEmail(m.email));
      }
    }
  }
  return map;
}

function isStarterSeedDocument(doc: DeskDocument): boolean {
  const ownerEmail = normalizeSsoEmail(doc.ownerEmail || '');
  return (
    ownerEmail === 'tim@vz.gay' ||
    doc.ownerSub === 'auth0|workspace' ||
    doc.ownerSub === 'auth0|seed-owner'
  );
}

function canUserReadDoc(
  doc: DeskDocument,
  user: VerifiedAuth0User | null,
  allDocs: DeskDocument[],
  env: DeskWorkerEnv
): boolean {
  if (isStarterSeedDocument(doc)) return true;
  if (doc.sharing.visibility === 'published') return true;
  if (!user) return false;
  const trustedEmail = getTrustedAuthEmail(user);
  if (isOwnerSsoEmail(trustedEmail, env.ADMIN_OWNER_EMAIL)) return true;
  const access = evaluateDocumentAccess(doc, {
    sub: user.sub,
    email: trustedEmail,
    groupMemberEmails: collectGroupMemberEmails(allDocs),
  });
  return access.allowed;
}

function canUserManageDoc(
  doc: DeskDocument,
  user: VerifiedAuth0User | null,
  env: DeskWorkerEnv
): boolean {
  if (!user) return false;
  const trustedEmail = getTrustedAuthEmail(user);
  if (isOwnerSsoEmail(trustedEmail, env.ADMIN_OWNER_EMAIL)) return true;
  if (isStarterSeedDocument(doc)) return false;
  const callerEmail = normalizeSsoEmail(trustedEmail || '');
  const ownerEmail = normalizeSsoEmail(doc.ownerEmail || '');
  return (
    (Boolean(user.sub) && Boolean(doc.ownerSub) && user.sub === doc.ownerSub) ||
    (Boolean(callerEmail) && Boolean(ownerEmail) && callerEmail === ownerEmail)
  );
}

function sanitizeDocumentForCaller(
  doc: DeskDocument,
  user: VerifiedAuth0User | null,
  allDocs: DeskDocument[],
  env: DeskWorkerEnv
): DeskDocument {
  if (canUserManageDoc(doc, user, env)) return doc;
  const canWrite = canUserWriteDoc(doc, user, allDocs, env);
  return {
    ...doc,
    formData:
      doc.formData && !canWrite
        ? {
            ...doc.formData,
            responses: [],
          }
        : doc.formData,
    sharing: {
      ...doc.sharing,
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken: canWrite ? doc.sharing.unlistedToken : '',
    },
  };
}

function canUserWriteDoc(
  doc: DeskDocument,
  user: VerifiedAuth0User | null,
  allDocs: DeskDocument[],
  env: DeskWorkerEnv
): boolean {
  if (!user) return false;
  const trustedEmail = getTrustedAuthEmail(user);
  if (isStarterSeedDocument(doc) || isOwnerSsoEmail(trustedEmail, env.ADMIN_OWNER_EMAIL)) return true;
  const access = evaluateDocumentAccess(doc, {
    sub: user.sub,
    email: trustedEmail,
    groupMemberEmails: collectGroupMemberEmails(allDocs),
  });
  return access.allowed && (access.role === 'owner' || access.role === 'editor');
}

export default {
  async fetch(request: Request, env: DeskWorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const hostname = resolveEffectiveRequestHostname(url.hostname, request.headers);
    const effectiveOrigin = `${url.protocol}//${hostname}${url.port ? `:${url.port}` : ''}`;
    const pathname = url.pathname;
    const isHttps = url.protocol === 'https:';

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

    // 2. Dynamic robots.txt & sitemap.xml for view.vz.gay / pub.vz.gay
    if (pathname === '/robots.txt') {
      const body = [
        'User-agent: *',
        'Allow: /',
        'Disallow: /s/',
        'Disallow: /api/',
        'Disallow: /ws',
        'Disallow: /deploy',
        'Disallow: /cloudflare',
        'Disallow: /moderation',
        'Disallow: /abuse-inbox',
        `Sitemap: https://${UGC_CANONICAL_HOST}/sitemap.xml`,
      ].join('\n');
      return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }

    if (pathname === '/sitemap.xml') {
      const allDocs = await loadAllDocuments(env);
      const published = allDocs.filter((d) => d.sharing.visibility === 'published' && d.sharing.publish?.slug);
      return new Response(buildSitemapXml(published), {
        headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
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

    if (pathname === '/api/auth/config' && request.method === 'GET') {
      const domain = (env.AUTH0_DOMAIN || 'accounts.vz.gay').trim();
      const clientId = (env.AUTH0_CLIENT_ID || '').trim();
      const audience = (env.AUTH0_AUDIENCE || '').trim();
      return jsonRes({
        configured: Boolean(domain && clientId),
        domain,
        clientId,
        audience,
        callbackUrl: effectiveOrigin,
        appUrl: effectiveOrigin,
        ugcCanonicalHost: UGC_CANONICAL_HOST,
        ugcAliasHost: UGC_ALIAS_HOST,
        accountPortalStatus: 'local-panel',
      });
    }

    if (pathname === '/api/auth/me' && request.method === 'GET') {
      const { user } = await verifyAuth0Bearer(request, env);
      if (!user) {
        return jsonRes({ authenticated: false, isOwner: false });
      }
      return jsonRes({
        authenticated: true,
        isOwner: isOwnerSsoEmail(getTrustedAuthEmail(user), env.ADMIN_OWNER_EMAIL),
        sub: user.sub,
        email: user.email || '',
        name: user.name || '',
      });
    }

    if (pathname === '/api/realtime/ticket' && request.method === 'POST') {
      const { user } = await verifyAuth0Bearer(request, env);
      if (!user) {
        return jsonRes({ error: 'Auth0 SSO sign-in required for realtime collaboration.' }, 401);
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
      const allDocs = await loadAllDocuments(env);
      if (!canUserReadDoc(doc, user, allDocs, env)) {
        return jsonRes({ error: 'Forbidden — insufficient permission to access this document room.' }, 403);
      }
      const canWrite = canUserWriteDoc(doc, user, allDocs, env);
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
          expiresAt: Date.now() + 60_000,
          document: doc,
        }),
      });
      if (!regRes.ok) {
        return jsonRes({ error: 'Failed to issue realtime collaboration ticket.' }, 500);
      }
      return jsonRes({ ticket, canWrite, expiresInSec: 60 }, 201);
    }

    if (pathname === '/api/auth/session') {
      return jsonRes(
        { error: 'Local collaborator sessions are disabled. Please sign in with Auth0 SSO (accounts.vz.gay).' },
        410
      );
    }

    // 4. Core 17-App Document CRUD, Snapshots, Sharing & Forms
    if (pathname === '/api/documents' && request.method === 'GET') {
      const { user } = await verifyAuth0Bearer(request, env);
      if (!user) {
        return jsonRes({ error: 'Auth0 SSO sign-in required.' }, 401);
      }

      const typeFilter = url.searchParams.get('type') || '';
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      const starredOnly = url.searchParams.get('starred') === 'true';

      const allDocs = await loadAllDocuments(env);
      let list = allDocs.filter((d) => canUserReadDoc(d, user, allDocs, env));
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
        documents: list.map((d) => sanitizeDocumentForCaller(d, user, allDocs, env)),
        activeCollaborators: {},
      });
    }

    if (pathname === '/api/documents' && request.method === 'POST') {
      const { user } = await verifyAuth0Bearer(request, env);
      if (!user) {
        return jsonRes({ error: 'Auth0 SSO sign-in required.' }, 401);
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

      const now = new Date().toISOString();
      const id = `${type.slice(0, 4)}-${randomHex(4)}`;
      const defaults = createDefaultPayloadForType(type, title);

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
        sharing: createDefaultSharePolicy(`tok_${randomHex(10)}`),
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

    // Sub-routes under /api/documents/:id...
    const docMatch = pathname.match(/^\/api\/documents\/([a-zA-Z0-9_-]{1,64})(?:\/(snapshot|sharing|responses))?$/);
    if (docMatch) {
      const docId = docMatch[1];
      const subAction = docMatch[2] || '';

      if (!ID_PATTERN.test(docId)) {
        return jsonRes({ error: 'Invalid document ID.' }, 400);
      }

      // POST /api/documents/:id/responses (public for unlisted/published forms; owner/editor for private preview)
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
        if (!existing || existing.type !== 'forms' || !existing.formData) {
          return jsonRes({ error: 'Form document not found.' }, 404);
        }

        const isPubliclyAccepting =
          existing.sharing.visibility === 'unlisted' || existing.sharing.visibility === 'published';
        if (!isPubliclyAccepting) {
          const { user } = await verifyAuth0Bearer(request, env);
          const allDocs = await loadAllDocuments(env);
          if (!user || !canUserReadDoc(existing, user, allDocs, env)) {
            return jsonRes(
              { error: 'Formulir ini bersifat privat dan belum menerima respons publik.' },
              403
            );
          }
        }

        if (existing.formData.responses.length >= 500) {
          return jsonRes({ error: 'Batas maksimum penyimpanan respons formulir (500) telah tercapai.' }, 429);
        }

        let body: { respondent?: string; values?: Record<string, string> };
        try {
          const rawText = await request.text();
          if (rawText.length > 50_000) {
            return jsonRes({ error: 'Payload respons terlalu besar (maks 50 KB).' }, 413);
          }
          body = JSON.parse(rawText) as { respondent?: string; values?: Record<string, string> };
        } catch {
          return jsonRes({ error: 'Invalid JSON payload.' }, 400);
        }

        const values = body.values && typeof body.values === 'object' ? body.values : {};
        for (const field of existing.formData.fields) {
          if (field.required) {
            const val = typeof values[field.id] === 'string' ? values[field.id].trim() : '';
            if (!val) {
              return jsonRes({ error: `Field "${field.label}" is required.` }, 400);
            }
          }
        }

        const sanitizedValues: Record<string, string> = {};
        for (const field of existing.formData.fields) {
          const val = values[field.id];
          sanitizedValues[field.id] = typeof val === 'string' ? val.trim().slice(0, 1000) : '';
        }

        const nowIso = new Date().toISOString();
        const record: FormResponseRecord = {
          id: `resp-${randomHex(4)}`,
          submittedAt: nowIso,
          respondent:
            typeof body.respondent === 'string' && body.respondent.trim()
              ? body.respondent.trim().slice(0, 120)
              : 'Anonymous',
          values: sanitizedValues,
        };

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
            responses: [record, ...existing.formData.responses],
          },
        };

        const saved = await saveDocument(env, updated);
        await syncDocumentToRoom(env, saved);
        if (env.DESK_DB) {
          try {
            await env.DESK_DB.prepare(
              `INSERT INTO form_responses (id, document_id, respondent, values_json, submitted_at)
               VALUES (?, ?, ?, ?, ?)`
            )
              .bind(record.id, docId, record.respondent, JSON.stringify(record.values), record.submittedAt)
              .run();
          } catch {
            // Optional secondary table
          }
        }
        return jsonRes({ response: record, document: sanitizeDocumentForPublic(saved) }, 201);
      }

      // Authenticated document routes below
      const { user } = await verifyAuth0Bearer(request, env);
      if (!user) {
        return jsonRes({ error: 'Auth0 SSO sign-in required.' }, 401);
      }

      // GET /api/documents/:id
      if (!subAction && request.method === 'GET') {
        const doc = await loadDocumentById(env, docId);
        if (!doc) return jsonRes({ error: 'Document not found.' }, 404);
        const allDocs = await loadAllDocuments(env);
        if (!canUserReadDoc(doc, user, allDocs, env)) {
          return jsonRes({ error: 'Forbidden — SSO email not granted access.' }, 403);
        }
        const access = evaluateDocumentAccess(doc, {
          sub: user.sub,
          email: getTrustedAuthEmail(user),
          groupMemberEmails: collectGroupMemberEmails(allDocs),
        });
        return jsonRes(
          { document: sanitizeDocumentForCaller(doc, user, allDocs, env), access },
          200,
          { 'X-Robots-Tag': access.robotsHeader }
        );
      }

      // PUT /api/documents/:id
      if (!subAction && request.method === 'PUT') {
        const existing = await loadDocumentById(env, docId);
        if (!existing) return jsonRes({ error: 'Document not found.' }, 404);
        const allDocs = await loadAllDocuments(env);
        if (!canUserWriteDoc(existing, user, allDocs, env)) {
          return jsonRes({ error: 'Forbidden — insufficient permission to edit this document.' }, 403);
        }

        const parsedBody = await readBoundedJson<
          Partial<DeskDocument> & { actor?: ActivityActor; clientId?: string }
        >(request, 3_000_000);
        if (!parsedBody.ok) {
          return jsonRes({ error: parsedBody.error }, parsedBody.status);
        }
        const body = parsedBody.data;

        const actor: ActivityActor = {
          name: user.name || body.actor?.name,
          email: user.email || body.actor?.email,
          color: body.actor?.color,
        };
        const updated = applyDocumentPayloadPatch(existing, body, actor);
        const saved = await saveDocument(env, updated);
        await syncDocumentToRoom(env, saved, typeof body.clientId === 'string' ? body.clientId : undefined);
        return jsonRes({ document: sanitizeDocumentForCaller(saved, user, allDocs, env) });
      }

      // DELETE /api/documents/:id (owner-only)
      if (!subAction && request.method === 'DELETE') {
        const existing = await loadDocumentById(env, docId);
        if (!existing) return jsonRes({ error: 'Document not found.' }, 404);
        if (!canUserManageDoc(existing, user, env)) {
          return jsonRes({ error: 'Forbidden — only the document owner can delete this file.' }, 403);
        }
        const deleted = await deleteDocumentById(env, docId);
        if (!deleted) return jsonRes({ error: 'Document not found.' }, 404);
        return jsonRes({ deleted: true, id: docId });
      }

      // POST /api/documents/:id/snapshot
      if (subAction === 'snapshot' && request.method === 'POST') {
        const existing = await loadDocumentById(env, docId);
        if (!existing) return jsonRes({ error: 'Document not found.' }, 404);
        const allDocs = await loadAllDocuments(env);
        if (!canUserWriteDoc(existing, user, allDocs, env)) {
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

        const nextLog = appendActivityEntry(
          ensureInitialActivityLog(baseDoc),
          {
            id: createActivityId(),
            action: 'snapshot',
            summary: cleanNote ? `Saved snapshot: ${cleanNote}` : 'Saved manual snapshot',
            detail: `Revision v${nextVersion}`,
            actorName: normalizedActor.actorName,
            actorEmail: normalizedActor.actorEmail,
            actorColor: normalizedActor.actorColor,
            version: nextVersion,
            timestamp: nowIso,
          },
          { coalesceEdits: false }
        );

        const updated: DeskDocument = {
          ...baseDoc,
          version: nextVersion,
          updatedAt: nowIso,
          activityLog: nextLog,
        };

        const saved = await saveDocument(env, updated);
        await syncDocumentToRoom(env, saved);
        return jsonRes({ document: sanitizeDocumentForCaller(saved, user, allDocs, env) }, 201);
      }

      // PUT /api/documents/:id/sharing (owner-only)
      if (subAction === 'sharing' && request.method === 'PUT') {
        const existing = await loadDocumentById(env, docId);
        if (!existing) return jsonRes({ error: 'Document not found.' }, 404);
        if (!canUserManageDoc(existing, user, env)) {
          return jsonRes({ error: 'Forbidden — only the document owner can change sharing settings.' }, 403);
        }

        let body: Partial<SharePolicy> & { actor?: ActivityActor };
        try {
          body = (await request.json()) as Partial<SharePolicy> & { actor?: ActivityActor };
        } catch {
          return jsonRes({ error: 'Invalid JSON payload.' }, 400);
        }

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
              }))
          : existing.sharing.allowedEmails;

        const allowedGroupIds = Array.isArray(body.allowedGroupIds)
          ? body.allowedGroupIds
              .filter((g): g is string => typeof g === 'string' && ID_PATTERN.test(g))
              .slice(0, 30)
          : existing.sharing.allowedGroupIds;

        const unlistedToken =
          typeof body.unlistedToken === 'string' && TOKEN_PATTERN.test(body.unlistedToken)
            ? body.unlistedToken
            : existing.sharing.unlistedToken || `tok_${randomHex(10)}`;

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

        const nextSharing: SharePolicy = {
          visibility,
          allowedEmails,
          allowedGroupIds,
          unlistedToken,
          unlistedCanEdit:
            typeof body.unlistedCanEdit === 'boolean'
              ? body.unlistedCanEdit
              : existing.sharing.unlistedCanEdit,
          publish,
        };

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
        return jsonRes({ document: saved, seoMeta: buildUgcSeoMeta(saved) });
      }
    }

    // 5. Public UGC Directory, Reader & Unlisted No-Index Links
    if (pathname === '/api/public/ugc' && request.method === 'GET') {
      const all = await loadAllDocuments(env);
      const published = all
        .filter((d) => d.sharing.visibility === 'published' && d.sharing.publish?.slug)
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

    if (pathname.startsWith('/api/public/unlisted/') && request.method === 'GET') {
      const token = pathname.replace('/api/public/unlisted/', '').replace(/\/+$/, '');
      if (!TOKEN_PATTERN.test(token)) {
        return jsonRes({ error: 'Invalid share token.' }, 400, {
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        });
      }
      const found = await loadUnlistedDocByToken(env, token);
      if (!found) {
        return jsonRes({ error: 'Unlisted share link not found or revoked.' }, 404, {
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        });
      }
      return jsonRes(
        {
          document: sanitizeDocumentForPublic(found),
          canEdit: Boolean(found.sharing.unlistedCanEdit),
          robots: 'noindex, nofollow, noarchive',
        },
        200,
        { 'X-Robots-Tag': 'noindex, nofollow, noarchive' }
      );
    }

    // 6. Hybrid Ecosystem Sync Routes (Zero code merge — preserves existing vzmail/vzlinks/vzfiles data)
    if (pathname === '/api/ecosystem/links' && request.method === 'GET') {
      const { user } = await verifyAuth0Bearer(request, env);
      if (!user) return jsonRes({ error: 'Auth0 SSO token required to access VZ Links.' }, 401);

      if (env.LINKS_DB) {
        try {
          const rows = await env.LINKS_DB.prepare(
            `SELECT slug, target_url, title, clicks, created_at FROM shortlinks ORDER BY created_at DESC LIMIT 50`
          ).all<{ slug: string; target_url: string; title?: string; clicks?: number; created_at: string }>();
          return jsonRes({
            service: 'links',
            source: 'd1-binding',
            liveHost: 'links.vz.gay',
            synced: true,
            items: rows.results.map((r) => ({
              slug: r.slug,
              targetUrl: r.target_url,
              title: r.title,
              clicks: Number(r.clicks || 0),
              createdAt: r.created_at,
              shortUrl: `https://imy.li/s/${r.slug}`,
            })),
          });
        } catch {
          // Fall through to Service Binding
        }
      }
      if (env.VZMAIL_SERVICE) {
        try {
          const upstream = await env.VZMAIL_SERVICE.fetch(
            new Request('https://links.vz.gay/api/links/shortlinks', {
              headers: buildForwardedServiceHeaders(request),
            })
          );
          if (upstream.ok) {
            const data = (await upstream.json()) as { shortlinks?: unknown[] };
            return jsonRes({
              service: 'links',
              source: 'service-binding',
              liveHost: 'links.vz.gay',
              synced: true,
              items: data.shortlinks || [],
            });
          }
        } catch {
          // Fall through
        }
      }
      return jsonRes({ service: 'links', source: 'api-proxy', liveHost: 'links.vz.gay', synced: false, items: [] });
    }

    if (pathname === '/api/ecosystem/links/shorten' && request.method === 'POST') {
      const { user } = await verifyAuth0Bearer(request, env);
      if (!user) return jsonRes({ error: 'Auth0 SSO token required to shorten links.' }, 401);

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

      const slug = sanitizeSlug(typeof body.customSlug === 'string' ? body.customSlug : '') || `vz-${randomHex(3)}`;
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : parsedUrl.hostname;
      let source = 'api-proxy';

      if (env.VZMAIL_SERVICE) {
        try {
          const upstream = await env.VZMAIL_SERVICE.fetch(
            new Request('https://links.vz.gay/api/links/shortlinks', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({ url: parsedUrl.toString(), slug, title }),
            })
          );
          if (upstream.ok) source = 'service-binding';
        } catch {
          // Fall through to KV/D1 write
        }
      }

      if (source !== 'service-binding' && env.LINKS_KV) {
        try {
          await env.LINKS_KV.put(slug, parsedUrl.toString());
          source = 'd1-binding';
        } catch {
          // Ignore KV write failure
        }
      }

      return jsonRes(
        {
          shortlink: {
            slug,
            targetUrl: parsedUrl.toString(),
            title,
            clicks: 0,
            createdAt: new Date().toISOString(),
            shortUrl: `https://imy.li/s/${slug}`,
          },
          source,
        },
        201
      );
    }

    if (pathname === '/api/ecosystem/files' && request.method === 'GET') {
      const { user, rawToken } = await verifyAuth0Bearer(request, env);
      if (!user) return jsonRes({ error: 'Auth0 SSO token required to sync VZ Files.' }, 401);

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
      const { user } = await verifyAuth0Bearer(request, env);
      if (!user) return jsonRes({ error: 'Auth0 SSO token required to access VZ Mail.' }, 401);

      if (env.VZMAIL_SERVICE) {
        try {
          const targetPath = pathname.replace('/api/ecosystem/mail', '/api/mail');
          const forwardReq = new Request(`https://mail.vz.gay${targetPath}${url.search}`, {
            method: request.method,
            headers: buildForwardedServiceHeaders(request),
            body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
          });
          const upstream = await env.VZMAIL_SERVICE.fetch(forwardReq);
          if (upstream.ok) return upstream;
        } catch {
          // Fall through gracefully
        }
      }
      if (request.method === 'GET') {
        return jsonRes({
          service: 'mail',
          source: 'service-binding',
          liveHost: 'mail.vz.gay',
          synced: false,
          items: [],
        });
      }
      return jsonRes({ error: 'VZ Mail service temporarily unavailable.' }, 503);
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
      const { user } = await verifyAuth0Bearer(request, env);
      if (!user) {
        return jsonRes({ error: 'Auth0 SSO sign-in required.' }, 401, {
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
      const { user } = await verifyAuth0Bearer(request, env);
      if (!user) {
        return jsonRes({ error: 'Auth0 SSO sign-in required.' }, 401, {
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

    // 8. Server-side Deep Thinking AI Assistant (Gemini REST API via GEMINI_API_KEY secret)
    if (pathname === '/api/ai/think' && request.method === 'POST') {
      const { user } = await verifyAuth0Bearer(request, env);
      if (!user) {
        return jsonRes({ error: 'Auth0 SSO sign-in required.' }, 401);
      }
      const aiRateAllowed = await checkEdgeRateLimit(env, 'ai', user.sub, 20, 600);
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
      };
      try {
        body = (await request.json()) as {
          prompt?: string;
          docTitle?: string;
          docType?: DeskDocType;
          context?: string;
          lang?: string;
        };
      } catch {
        return jsonRes({ error: 'Invalid JSON payload.' }, 400);
      }

      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt || prompt.length > 4000) {
        return jsonRes({ error: 'Prompt is required (max 4000 characters).' }, 400);
      }

      const apiKey = (env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        return jsonRes(
          { error: 'Layanan Asisten Penalaran AI belum diaktifkan (secret GEMINI_API_KEY belum terpasang).' },
          503
        );
      }

      const modelName = (env.GEMINI_MODEL || 'gemini-2.5-flash').trim();
      const langInstruction =
        body.lang === 'en'
          ? 'Respond clearly in concise, structured English.'
          : 'Jawab dengan jelas, terstruktur, dan ringkas dalam Bahasa Indonesia.';
      const docContext = typeof body.context === 'string' ? body.context.slice(0, 12000) : '';
      const fullPrompt = [
        `Active VZ Desk file: "${body.docTitle || 'Untitled'}" (type: ${body.docType || 'docs'})`,
        docContext ? `\n--- CURRENT FILE CONTENT ---\n${docContext}\n--- END CONTENT ---` : '',
        `\nUser Request:\n${prompt}`,
      ].join('\n');

      try {
        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify({
              systemInstruction: {
                parts: [
                  {
                    text: `You are the VZ Desk Deep Thinking assistant for desk.vz.gay (17-app hybrid Cloudflare Workers office suite with view.vz.gay UGC publishing, Auth0 galbay SSO, and VZ Mail/Links/Files sync). Provide practical, high-precision, directly usable output. ${langInstruction}`,
                  },
                ],
              },
              contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
            }),
          }
        );

        const data = (await geminiRes.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          error?: { message?: string };
        };
        if (!geminiRes.ok) {
          return jsonRes({ error: data.error?.message || 'Failed to generate AI analysis.' }, geminiRes.status);
        }

        const text =
          data.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || '')
            .join('')
            .trim() || '';
        return jsonRes({ text, model: modelName });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to generate AI analysis.';
        return jsonRes({ error: message }, 500);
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
        const seo = buildSubdomainSeoMeta(hostCtx);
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
      applySecurityHeaders(nextHeaders, true, isHttps);
      return new Response(injectSeoIntoHtml(html, seo), {
        status: assetResponse.status,
        headers: nextHeaders,
      });
    }

    const assetHeaders = new Headers(assetResponse.headers);
    applySecurityHeaders(assetHeaders, false, isHttps);
    return new Response(assetResponse.body, {
      status: assetResponse.status,
      headers: assetHeaders,
    });
  },
};
