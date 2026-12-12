import { getCfRuntimeConfig, jsonResponse, type CfContext } from '../_lib/types';

export async function onRequestGet(context: CfContext): Promise<Response> {
  const cfg = getCfRuntimeConfig(context.env);
  const cloudinaryUploadConfigured = Boolean(
    cfg.cloudinaryCloudName &&
      (cfg.cloudinaryUploadPreset || (cfg.cloudinaryApiKey && cfg.cloudinaryApiSecret)),
  );
  const cloudinaryDeleteConfigured = Boolean(
    cfg.cloudinaryCloudName && cfg.cloudinaryApiKey && cfg.cloudinaryApiSecret,
  );

  return jsonResponse({
    ok: true,
    runtime: 'cloudflare-pages',
    firebaseConfigured: Boolean(cfg.projectId),
    cloudinaryConfigured: cloudinaryUploadConfigured,
    cloudinaryUploadConfigured,
    cloudinaryDeleteConfigured,
  });
}
