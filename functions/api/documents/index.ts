import type { PagesFunction } from '../../types';

const VALID_TYPES = new Set(['docs', 'sheets', 'presentations', 'flowcharts', 'forms']);

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export const onRequestGet: PagesFunction = async ({ request, env }) => {
  if (!env.DESK_DB) {
    return jsonResponse(
      { error: 'DESK_DB binding not configured. Bind D1 database in Cloudflare Pages settings.' },
      503
    );
  }

  const url = new URL(request.url);
  const type = url.searchParams.get('type') || '';

  // Edge KV cache lookup for unfiltered listing
  const cacheKey = type ? `docs:list:${type}` : 'docs:list:all';
  if (env.DESK_KV) {
    const cached = await env.DESK_KV.get(cacheKey, 'json');
    if (cached) {
      return jsonResponse({ documents: cached, source: 'kv-edge-cache' });
    }
  }

  const stmt =
    type && VALID_TYPES.has(type)
      ? env.DESK_DB.prepare(
          'SELECT id, type, title, folder, starred, version, owner_name, owner_email, inline_payload, created_at, updated_at FROM documents WHERE type = ? ORDER BY updated_at DESC LIMIT 100'
        ).bind(type)
      : env.DESK_DB.prepare(
          'SELECT id, type, title, folder, starred, version, owner_name, owner_email, inline_payload, created_at, updated_at FROM documents ORDER BY updated_at DESC LIMIT 100'
        );

  const { results } = await stmt.all();

  if (env.DESK_KV) {
    await env.DESK_KV.put(cacheKey, JSON.stringify(results), { expirationTtl: 60 });
  }

  return jsonResponse({ documents: results, source: 'd1-sqlite' });
};

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  if (!env.DESK_DB) {
    return jsonResponse({ error: 'DESK_DB binding not configured.' }, 503);
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.type !== 'string' || !VALID_TYPES.has(body.type)) {
    return jsonResponse({ error: 'Invalid document type.' }, 400);
  }

  const id = `${body.type.slice(0, 4)}-${crypto.randomUUID().slice(0, 8)}`;
  const title =
    typeof body.title === 'string' && body.title.trim()
      ? body.title.trim().slice(0, 140)
      : `Untitled ${body.type}`;
  const folder =
    typeof body.folder === 'string' && body.folder.trim()
      ? body.folder.trim().slice(0, 80)
      : 'Workspace';
  const ownerName =
    typeof body.ownerName === 'string' && body.ownerName.trim()
      ? body.ownerName.trim().slice(0, 60)
      : 'VZ Member';
  const ownerEmail =
    typeof body.ownerEmail === 'string' && body.ownerEmail.trim()
      ? body.ownerEmail.trim().slice(0, 120)
      : 'member@vz.gay';

  const payload = JSON.stringify({
    docContent: body.docContent,
    sheetData: body.sheetData,
    presentationData: body.presentationData,
    flowchartData: body.flowchartData,
    formData: body.formData,
  });

  // Offload large payloads (>64 KB) to R2 Object Storage
  let r2Key: string | null = null;
  let inlinePayload: string | null = payload;
  if (payload.length > 65536 && env.DESK_R2) {
    r2Key = `payloads/${id}/v1.json`;
    await env.DESK_R2.put(r2Key, payload, {
      httpMetadata: { contentType: 'application/json; charset=utf-8' },
    });
    inlinePayload = null;
  }

  const now = new Date().toISOString();
  await env.DESK_DB.prepare(
    'INSERT INTO documents (id, type, title, folder, starred, version, owner_name, owner_email, r2_payload_key, inline_payload, created_at, updated_at) VALUES (?, ?, ?, ?, 0, 1, ?, ?, ?, ?, ?, ?)'
  )
    .bind(id, body.type, title, folder, ownerName, ownerEmail, r2Key, inlinePayload, now, now)
    .run();

  if (env.DESK_KV) {
    await env.DESK_KV.delete('docs:list:all');
    await env.DESK_KV.delete(`docs:list:${body.type}`);
  }

  return jsonResponse({ id, title, type: body.type, createdAt: now }, 201);
};
