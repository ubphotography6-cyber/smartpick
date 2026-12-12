export interface CfEnv {
  ASSETS?: {
    fetch: (input: Request | URL | string) => Promise<Response>;
  };
  VITE_FIREBASE_PROJECT_ID?: string;
  VITE_ADMIN_EMAIL?: string;
  VITE_CLOUDINARY_CLOUD_NAME?: string;
  VITE_CLOUDINARY_UPLOAD_PRESET?: string;
  CLOUDINARY_CLOUD_NAME?: string;
  CLOUDINARY_API_KEY?: string;
  CLOUDINARY_API_SECRET?: string;
  SCRAPER_API_KEY?: string;
}

export interface CfContext {
  request: Request;
  env: CfEnv;
  params: Record<string, string | string[]>;
  waitUntil: (promise: Promise<unknown>) => void;
  next: () => Promise<Response>;
}

export interface CfRuntimeConfig {
  projectId: string;
  adminEmail: string;
  cloudinaryCloudName: string;
  cloudinaryUploadPreset: string;
  cloudinaryApiKey: string;
  cloudinaryApiSecret: string;
  scraperApiKey: string;
}

export function sanitizeEnvValue(val: unknown): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\r\n"'`\\]/g, '').trim();
}

export function getCfRuntimeConfig(env: CfEnv): CfRuntimeConfig {
  return {
    projectId: sanitizeEnvValue(env.VITE_FIREBASE_PROJECT_ID),
    adminEmail: (sanitizeEnvValue(env.VITE_ADMIN_EMAIL) || 'modernworld891@gmail.com').toLowerCase(),
    cloudinaryCloudName: sanitizeEnvValue(env.CLOUDINARY_CLOUD_NAME) || sanitizeEnvValue(env.VITE_CLOUDINARY_CLOUD_NAME),
    cloudinaryUploadPreset: sanitizeEnvValue(env.VITE_CLOUDINARY_UPLOAD_PRESET),
    cloudinaryApiKey: sanitizeEnvValue(env.CLOUDINARY_API_KEY),
    cloudinaryApiSecret: sanitizeEnvValue(env.CLOUDINARY_API_SECRET),
    scraperApiKey: sanitizeEnvValue(env.SCRAPER_API_KEY),
  };
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
