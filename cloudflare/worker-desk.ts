/**
 * Unified Cloudflare Worker for VZ Desk (`vzdesk`)
 * Mirrors nabhan-rp/vzmail architecture: Workers + Static Assets (`[assets]`) + Durable Objects + Service Bindings.
 *
 * Serves:
 * - desk.vz.gay (Hybrid Hub)
 * - 17 Dedicated App Subdomains (docs.vz.gay ... contacts.vz.gay)
 * - view.vz.gay (Primary Canonical UGC) & pub.vz.gay (Addon Alias) with SSR SEO Meta + JSON-LD + /sitemap.xml
 * - /s/:token (Unlisted public share links with X-Robots-Tag: noindex, nofollow, noarchive)
 * - /api/ecosystem/* (Hybrid bridge to vzmail Service Binding + vzlinks-db/LINKS_KV + vzfiles_db)
 */
import { DeskRoomDO } from './durable-object';
import {
  buildSitemapXml,
  buildUgcSeoMeta,
  escalationEmailForCategory,
  evaluateDocumentAccess,
  isAdminDeployPath,
  normalizeSsoEmail,
  resolveEffectiveRequestHostname,
  sanitizeSlug,
  UGC_ALIAS_HOST,
  UGC_CANONICAL_HOST,
  validateAbuseReportPayload,
} from '../src/utils/hybridRouter';
import { stripPrivateActivityForPublic } from '../src/utils/activityLog';
import type { AbuseReportRecord, DeskDocument } from '../src/types/desk';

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
  // Config vars
  AUTH0_DOMAIN?: string;
  AUTH0_CLIENT_ID?: string;
  AUTH0_AUDIENCE?: string;
  MAIL_ORIGIN?: string;
  LINKS_ORIGIN?: string;
  FILES_ORIGIN?: string;
}

interface VerifiedAuth0User {
  sub: string;
  email?: string;
  emailVerified?: boolean;
  name?: string;
}

function jsonRes(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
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
    return {
      user: {
        sub: info.sub,
        email: info.email ? normalizeSsoEmail(info.email) : undefined,
        emailVerified: info.email_verified,
        name: info.name,
      },
      rawToken: token,
    };
  } catch {
    return { user: null, rawToken: token };
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function loadPublishedDocBySlug(env: DeskWorkerEnv, slug: string): Promise<DeskDocument | null> {
  if (!env.DESK_DB) return null;
  const row = await env.DESK_DB.prepare(
    `SELECT d.payload_json, p.slug, p.seo_title, p.seo_description, p.category, p.view_count, p.published_at
     FROM document_publications p
     JOIN documents d ON d.id = p.document_id
     WHERE p.slug = ? AND d.visibility = 'published'`
  )
    .bind(slug)
    .first<{ payload_json: string }>();

  if (!row) return null;
  try {
    return JSON.parse(row.payload_json) as DeskDocument;
  } catch {
    return null;
  }
}

export default {
  async fetch(request: Request, env: DeskWorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const hostname = resolveEffectiveRequestHostname(url.hostname, request.headers);
    const effectiveOrigin = `${url.protocol}//${hostname}${url.port ? `:${url.port}` : ''}`;
    const pathname = url.pathname;

    // 1. WebSocket Collaboration & VZ Chat Upgrade -> Durable Object DeskRoomDO
    if (pathname === '/ws' && request.headers.get('upgrade')?.toLowerCase() === 'websocket') {
      if (!env.DESK_ROOMS) {
        return jsonRes({ error: 'Realtime collaboration service temporarily unavailable.' }, 503);
      }
      const roomId = url.searchParams.get('docId') || 'global-lobby';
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
        `Sitemap: https://${UGC_CANONICAL_HOST}/sitemap.xml`,
      ].join('\n');
      return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }

    if (pathname === '/sitemap.xml') {
      const docs: DeskDocument[] = [];
      if (env.DESK_DB) {
        const res = await env.DESK_DB.prepare(
          `SELECT payload_json FROM documents WHERE visibility = 'published' ORDER BY updated_at DESC LIMIT 500`
        ).all<{ payload_json: string }>();
        for (const r of res.results) {
          try {
            docs.push(JSON.parse(r.payload_json) as DeskDocument);
          } catch {
            // skip malformed
          }
        }
      }
      return new Response(buildSitemapXml(docs), {
        headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
      });
    }

    // 3. Hybrid Ecosystem Sync Routes (Zero code merge — preserves existing vzmail/vzlinks/vzfiles data)
    if (pathname === '/api/ecosystem/links' && request.method === 'GET') {
      // Priority 1: Direct read from existing D1 vzlinks-db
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
      // Priority 2: Service Binding to vzmail worker
      if (env.VZMAIL_SERVICE) {
        const upstream = await env.VZMAIL_SERVICE.fetch(
          new Request('https://links.vz.gay/api/links/shortlinks', { headers: request.headers })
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
      }
      return jsonRes({ service: 'links', source: 'api-proxy', liveHost: 'links.vz.gay', synced: false, items: [] });
    }

    if (pathname === '/api/ecosystem/files' && request.method === 'GET') {
      const { user, rawToken } = await verifyAuth0Bearer(request, env);
      if (!user) return jsonRes({ error: 'Auth0 SSO token required to sync VZ Files.' }, 401);

      // Priority 1: Direct read from existing D1 vzfiles_db scoped strictly by verified Auth0 sub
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
            items: rows.results,
          });
        } catch {
          // Fall through to HTTPS API proxy
        }
      }

      // Priority 2: Authenticated HTTPS proxy to files.vz.gay/api/history
      if (rawToken) {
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
      }
      return jsonRes({ service: 'files', source: 'api-proxy', liveHost: 'files.vz.gay', synced: false, items: [] });
    }

    if (pathname.startsWith('/api/ecosystem/mail') && env.VZMAIL_SERVICE) {
      const targetPath = pathname.replace('/api/ecosystem/mail', '/api/mail');
      const forwardReq = new Request(`https://mail.vz.gay${targetPath}${url.search}`, {
        method: request.method,
        headers: request.headers,
        body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
      });
      return env.VZMAIL_SERVICE.fetch(forwardReq);
    }

    // 4. Document Access Check Helper for API & Unlisted No-Index Links
    if (pathname.startsWith('/api/public/unlisted/')) {
      const token = pathname.replace('/api/public/unlisted/', '').replace(/\/+$/, '');
      if (!env.DESK_DB) return jsonRes({ error: 'Storage service temporarily unavailable.' }, 503);
      const row = await env.DESK_DB.prepare(
        `SELECT payload_json, unlisted_can_edit FROM documents WHERE visibility = 'unlisted' AND unlisted_token = ?`
      )
        .bind(token)
        .first<{ payload_json: string; unlisted_can_edit: number }>();
      if (!row) {
        return jsonRes({ error: 'Unlisted link not found.' }, 404, {
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        });
      }
      const doc = stripPrivateActivityForPublic(JSON.parse(row.payload_json) as DeskDocument);
      return jsonRes(
        { document: doc, canEdit: Boolean(row.unlisted_can_edit), robots: 'noindex, nofollow, noarchive' },
        200,
        { 'X-Robots-Tag': 'noindex, nofollow, noarchive' }
      );
    }

    // 5. Auth0 Public Config (runtime bootstrap for @auth0/auth0-react)
    if (pathname === '/api/auth/config') {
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

    // 5a. Legal Abuse, DMCA & UU PDP Report Intake
    if (pathname === '/api/legal/abuse-report' && request.method === 'POST') {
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

      const hex = Array.from(crypto.getRandomValues(new Uint8Array(4)))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();

      const report: AbuseReportRecord = {
        ...validated.data,
        ticketId: `VZ-ABUSE-${hex}`,
        receivedAt: new Date().toISOString(),
        escalationEmail: escalationEmailForCategory(validated.data.category),
      };

      if (env.DESK_KV) {
        await env.DESK_KV.put(`abuse:${report.ticketId}`, JSON.stringify(report), {
          expirationTtl: 60 * 60 * 24 * 90,
        });
      }

      return jsonRes({ report }, 201, { 'X-Robots-Tag': 'noindex, nofollow, noarchive' });
    }

    // 6. Verify ACL on direct document fetch when DESK_DB is active
    if (pathname.startsWith('/api/documents/') && request.method === 'GET' && env.DESK_DB) {
      const docId = pathname.replace('/api/documents/', '').split('/')[0];
      const { user } = await verifyAuth0Bearer(request, env);
      const row = await env.DESK_DB.prepare(`SELECT payload_json FROM documents WHERE id = ?`)
        .bind(docId)
        .first<{ payload_json: string }>();
      if (!row) return jsonRes({ error: 'Document not found.' }, 404);
      const doc = JSON.parse(row.payload_json) as DeskDocument;
      const access = evaluateDocumentAccess(doc, { sub: user?.sub, email: user?.email });
      if (!access.allowed) return jsonRes({ error: 'Forbidden — SSO email not granted access.' }, 403);
      return jsonRes({ document: doc, access }, 200, { 'X-Robots-Tag': access.robotsHeader });
    }

    // 7. Serve Static SPA Assets + Edge SEO Meta Injection for view.vz.gay / pub.vz.gay & No-Index for /s/*
    const assetResponse = await env.ASSETS.fetch(request);
    const contentType = assetResponse.headers.get('content-type') || '';

    if (pathname.startsWith('/s/') || isAdminDeployPath(pathname)) {
      const nextHeaders = new Headers(assetResponse.headers);
      nextHeaders.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
      return new Response(assetResponse.body, { status: assetResponse.status, headers: nextHeaders });
    }

    if (
      (hostname === UGC_CANONICAL_HOST || hostname === UGC_ALIAS_HOST) &&
      contentType.includes('text/html')
    ) {
      const slug = sanitizeSlug(pathname.replace(/^\/+|\/+$/g, '').split('/')[0] || '');
      if (slug) {
        const doc = await loadPublishedDocBySlug(env, slug);
        if (doc) {
          const seo = buildUgcSeoMeta(doc);
          const html = await assetResponse.text();
          const injectedHead = [
            `<title>${escapeHtml(seo.title)}</title>`,
            `<meta name="description" content="${escapeHtml(seo.description)}" />`,
            `<meta name="robots" content="index, follow" />`,
            `<link rel="canonical" href="${escapeHtml(seo.canonicalUrl)}" />`,
            `<meta property="og:type" content="article" />`,
            `<meta property="og:title" content="${escapeHtml(seo.title)}" />`,
            `<meta property="og:description" content="${escapeHtml(seo.description)}" />`,
            `<meta property="og:url" content="${escapeHtml(seo.canonicalUrl)}" />`,
            `<script type="application/ld+json">${JSON.stringify(seo.jsonLd)}</script>`,
          ].join('\n    ');

          const rewritten = html
            .replace(/<title>[\s\S]*?<\/title>/i, injectedHead)
            .replace(/<meta name="description"[^>]*>/i, '');

          const nextHeaders = new Headers(assetResponse.headers);
          nextHeaders.set('X-Robots-Tag', 'index, follow');
          return new Response(rewritten, { status: 200, headers: nextHeaders });
        }
      }
    }

    return assetResponse;
  },
};
