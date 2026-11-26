import type { PagesFunction } from '../../types';

export const onRequestGet: PagesFunction = async ({ env }) => {
  const domain = (env.AUTH0_DOMAIN || 'accounts.vz.gay').trim();
  const clientId = (env.AUTH0_CLIENT_ID || '').trim();
  const audience = (env.AUTH0_AUDIENCE || 'https://desk.vz.gay/api').trim();
  const appUrl = (env.APP_URL || 'https://desk.vz.gay').trim();
  const callbackUrl = (env.AUTH0_CALLBACK_URL || `${appUrl.replace(/\/$/, '')}/auth/callback`).trim();

  return new Response(
    JSON.stringify({
      configured: Boolean(domain && clientId),
      domain,
      clientId,
      audience,
      callbackUrl,
      appUrl,
    }),
    {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      },
    }
  );
};
