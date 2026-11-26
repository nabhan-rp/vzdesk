import type { PagesFunction } from '../../types';

const ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export const onRequestGet: PagesFunction = async ({ params, env }) => {
  if (!env.DESK_DB) return jsonResponse({ error: 'DESK_DB not configured.' }, 503);
  const id = typeof params.id === 'string' ? params.id : '';
  if (!ID_PATTERN.test(id)) return jsonResponse({ error: 'Invalid document ID.' }, 400);

  const row = await env.DESK_DB.prepare('SELECT * FROM documents WHERE id = ?').bind(id).first();
  if (!row) return jsonResponse({ error: 'Document not found.' }, 404);

  let payloadJson = typeof row.inline_payload === 'string' ? row.inline_payload : null;
  if (!payloadJson && typeof row.r2_payload_key === 'string' && env.DESK_R2) {
    const obj = await env.DESK_R2.get(row.r2_payload_key);
    if (obj) payloadJson = await obj.text();
  }

  return jsonResponse({ document: row, payload: payloadJson ? JSON.parse(payloadJson) : null });
};

export const onRequestPut: PagesFunction = async ({ params, request, env }) => {
  if (!env.DESK_DB) return jsonResponse({ error: 'DESK_DB not configured.' }, 503);
  const id = typeof params.id === 'string' ? params.id : '';
  if (!ID_PATTERN.test(id)) return jsonResponse({ error: 'Invalid document ID.' }, 400);

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const existing = await env.DESK_DB.prepare('SELECT id, type, version FROM documents WHERE id = ?')
    .bind(id)
    .first<{ id: string; type: string; version: number }>();
  if (!existing) return jsonResponse({ error: 'Document not found.' }, 404);

  const nextVersion = Number(existing.version || 1) + 1;
  const now = new Date().toISOString();
  const payload = JSON.stringify({
    docContent: body.docContent,
    sheetData: body.sheetData,
    presentationData: body.presentationData,
    flowchartData: body.flowchartData,
    formData: body.formData,
  });

  let r2Key: string | null = null;
  let inlinePayload: string | null = payload;
  if (payload.length > 65536 && env.DESK_R2) {
    r2Key = `payloads/${id}/v${nextVersion}.json`;
    await env.DESK_R2.put(r2Key, payload, {
      httpMetadata: { contentType: 'application/json; charset=utf-8' },
    });
    inlinePayload = null;
  }

  const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 140) : null;
  const starred = typeof body.starred === 'boolean' ? (body.starred ? 1 : 0) : null;

  await env.DESK_DB.prepare(
    'UPDATE documents SET title = COALESCE(?, title), starred = COALESCE(?, starred), version = ?, r2_payload_key = ?, inline_payload = ?, updated_at = ? WHERE id = ?'
  )
    .bind(title, starred, nextVersion, r2Key, inlinePayload, now, id)
    .run();

  if (env.DESK_KV) {
    await env.DESK_KV.delete('docs:list:all');
    await env.DESK_KV.delete(`docs:list:${existing.type}`);
  }

  return jsonResponse({ id, version: nextVersion, updatedAt: now });
};

export const onRequestDelete: PagesFunction = async ({ params, env }) => {
  if (!env.DESK_DB) return jsonResponse({ error: 'DESK_DB not configured.' }, 503);
  const id = typeof params.id === 'string' ? params.id : '';
  if (!ID_PATTERN.test(id)) return jsonResponse({ error: 'Invalid document ID.' }, 400);

  await env.DESK_DB.prepare('DELETE FROM documents WHERE id = ?').bind(id).run();
  if (env.DESK_KV) {
    await env.DESK_KV.delete('docs:list:all');
  }
  return jsonResponse({ deleted: true, id });
};
