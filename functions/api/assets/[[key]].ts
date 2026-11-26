import type { PagesFunction } from '../../types';

const SAFE_KEY_PATTERN = /^[a-zA-Z0-9._/-]{1,200}$/;

export const onRequestGet: PagesFunction = async ({ params, env }) => {
  if (!env.DESK_R2) {
    return new Response('DESK_R2 bucket binding not configured.', { status: 503 });
  }

  const rawKey = Array.isArray(params.key) ? params.key.join('/') : params.key || '';
  if (!rawKey || rawKey.includes('..') || rawKey.startsWith('/') || !SAFE_KEY_PATTERN.test(rawKey)) {
    return new Response('Invalid asset key.', { status: 400 });
  }

  const object = await env.DESK_R2.get(rawKey);
  if (!object) {
    return new Response('Asset not found.', { status: 404 });
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('ETag', object.httpEtag);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  return new Response(object.body, { headers });
};
