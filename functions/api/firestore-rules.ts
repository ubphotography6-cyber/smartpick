import type { CfContext } from '../_lib/types';

export async function onRequestGet(context: CfContext): Promise<Response> {
  if (!context.env.ASSETS) {
    return new Response('firestore.rules asset binding unavailable.', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  const assetUrl = new URL('/firestore.rules', context.request.url);
  const res = await context.env.ASSETS.fetch(assetUrl);
  if (!res.ok) {
    return new Response('firestore.rules not found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  const rulesText = await res.text();
  return new Response(rulesText, {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
