import { jsonResponse, type CfContext } from '../_lib/types';

export async function onRequestPost(_context: CfContext): Promise<Response> {
  return jsonResponse(
    {
      error:
        'Cloudflare Pages uses read-only deployments. Set VITE_FIREBASE_* and Cloudinary variables in Cloudflare Pages -> Settings -> Environment variables and redeploy.',
    },
    400,
  );
}
