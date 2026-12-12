import { verifyAdminRequest } from '../../_lib/auth';
import { extractCloudinaryPublicId, signCloudinaryParams } from '../../_lib/cloudinary';
import { getCfRuntimeConfig, jsonResponse, type CfContext } from '../../_lib/types';

export async function onRequestPost(context: CfContext): Promise<Response> {
  try {
    const cfg = getCfRuntimeConfig(context.env);
    let body: {
      imageUrl?: unknown;
      projectId?: unknown;
    } = {};

    try {
      body = (await context.request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
    }

    const authCheck = await verifyAdminRequest(context.request, cfg, body.projectId);
    if (!authCheck.ok) {
      return jsonResponse({ error: authCheck.error }, authCheck.status);
    }

    if (typeof body.imageUrl !== 'string' || !body.imageUrl.trim()) {
      return jsonResponse({ ok: true, skipped: true, reason: 'empty_url' });
    }

    const extracted = extractCloudinaryPublicId(body.imageUrl, cfg.cloudinaryCloudName || undefined);
    if (!extracted) {
      return jsonResponse({ ok: true, skipped: true, reason: 'not_cloudinary' });
    }

    if (!cfg.cloudinaryApiKey || !cfg.cloudinaryApiSecret) {
      return jsonResponse({
        ok: false,
        missingCredentials: true,
        reason: 'missing_cloudinary_api_credentials',
      });
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = await signCloudinaryParams(
      {
        invalidate: 'true',
        public_id: extracted.publicId,
        timestamp,
      },
      cfg.cloudinaryApiSecret,
    );

    const form = new FormData();
    form.append('public_id', extracted.publicId);
    form.append('invalidate', 'true');
    form.append('timestamp', String(timestamp));
    form.append('api_key', cfg.cloudinaryApiKey);
    form.append('signature', signature);

    const destroyRes = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(extracted.cloudName)}/image/destroy`,
      {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(15000),
      },
    );

    if (!destroyRes.ok) {
      const errText = await destroyRes.text().catch(() => '');
      return jsonResponse(
        { error: `Cloudinary delete failed (${destroyRes.status}): ${errText.slice(0, 160)}` },
        502,
      );
    }

    const data = (await destroyRes.json()) as { result?: string };
    return jsonResponse({
      ok: true,
      deleted: data.result === 'ok' || data.result === 'not found',
      result: data.result || 'unknown',
    });
  } catch {
    return jsonResponse({ error: 'Failed to delete Cloudinary image.' }, 500);
  }
}
