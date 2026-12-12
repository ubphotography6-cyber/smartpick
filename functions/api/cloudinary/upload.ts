import { verifyAdminRequest } from '../../_lib/auth';
import { uploadToCloudinary } from '../../_lib/cloudinary';
import { getCfRuntimeConfig, jsonResponse, sanitizeEnvValue, type CfContext } from '../../_lib/types';

export async function onRequestPost(context: CfContext): Promise<Response> {
  try {
    const cfg = getCfRuntimeConfig(context.env);
    let body: {
      dataUrl?: unknown;
      kind?: unknown;
      projectId?: unknown;
      cloudinaryCloudName?: unknown;
      cloudinaryUploadPreset?: unknown;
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

    if (
      typeof body.dataUrl !== 'string' ||
      !/^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/i.test(body.dataUrl)
    ) {
      return jsonResponse(
        { error: 'Invalid image payload. Please upload a PNG, JPG, WEBP, GIF, or AVIF image.' },
        400,
      );
    }

    if (body.dataUrl.length > 2_000_000) {
      return jsonResponse({ error: 'Image payload exceeds upload limit.' }, 400);
    }

    const cloudName = sanitizeEnvValue(body.cloudinaryCloudName) || cfg.cloudinaryCloudName;
    const uploadPreset = sanitizeEnvValue(body.cloudinaryUploadPreset) || cfg.cloudinaryUploadPreset;

    if (!cloudName || (!uploadPreset && !(cfg.cloudinaryApiKey && cfg.cloudinaryApiSecret))) {
      return jsonResponse(
        {
          error:
            'Cloudinary is not configured. Add VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET (or server CLOUDINARY_API_KEY & CLOUDINARY_API_SECRET) in Cloudflare environment variables.',
        },
        400,
      );
    }

    const secureUrl = await uploadToCloudinary({
      imageSource: body.dataUrl,
      cloudName,
      uploadPreset,
      apiKey: cfg.cloudinaryApiKey,
      apiSecret: cfg.cloudinaryApiSecret,
      isBanner: body.kind === 'banner',
    });

    if (!secureUrl) {
      return jsonResponse({ error: 'Cloudinary did not return an image URL.' }, 502);
    }

    return jsonResponse({ secure_url: secureUrl });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Cloudinary upload failed.' },
      502,
    );
  }
}
