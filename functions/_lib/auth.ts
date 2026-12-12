import { sanitizeEnvValue, type CfRuntimeConfig } from './types';

const GOOGLE_JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

interface GoogleJwk extends JsonWebKey {
  kid?: string;
  alg?: string;
}

function base64UrlToUint8Array(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlJson<T>(input: string): T {
  const bytes = base64UrlToUint8Array(input);
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text) as T;
}

async function fetchGooglePublicJwk(kid: string): Promise<GoogleJwk | null> {
  const res = await fetch(GOOGLE_JWK_URL, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error('Failed to fetch Firebase public JWKs.');
  }
  const data = (await res.json()) as { keys?: GoogleJwk[] };
  if (!Array.isArray(data.keys)) return null;
  return data.keys.find((k) => k.kid === kid) || null;
}

export async function verifyAdminRequest(
  request: Request,
  cfg: CfRuntimeConfig,
  projectIdOverride?: unknown,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const authHeader = request.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return { ok: false, status: 401, error: 'Missing Firebase authentication token.' };
  }

  const effectiveProjectId = sanitizeEnvValue(projectIdOverride) || cfg.projectId;
  if (!effectiveProjectId) {
    return { ok: false, status: 400, error: 'Firebase project is not configured.' };
  }

  try {
    const parts = token.split('.');
    if (parts.length !== 3) {
      return { ok: false, status: 401, error: 'Invalid Firebase ID token.' };
    }

    const [headerB64, payloadB64, sigB64] = parts;
    const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
    if (header.alg !== 'RS256' || !header.kid) {
      return { ok: false, status: 401, error: 'Unsupported Firebase token header.' };
    }

    const payload = decodeBase64UrlJson<{
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      auth_time?: number;
      email?: string;
      email_verified?: boolean;
    }>(payloadB64);

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      typeof payload.iat !== 'number' ||
      payload.iat > nowSec + 60 ||
      typeof payload.auth_time !== 'number' ||
      payload.auth_time > nowSec + 60 ||
      payload.aud !== effectiveProjectId ||
      payload.iss !== `https://securetoken.google.com/${effectiveProjectId}` ||
      typeof payload.sub !== 'string' ||
      payload.sub.length === 0
    ) {
      return { ok: false, status: 401, error: 'Invalid or expired Firebase ID token.' };
    }

    const jwk = await fetchGooglePublicJwk(header.kid);
    if (!jwk) {
      return { ok: false, status: 401, error: 'Unable to match Firebase signing key.' };
    }

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );

    const sigBytes = base64UrlToUint8Array(sigB64);
    const signedData = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      new Uint8Array(sigBytes),
      new Uint8Array(signedData),
    );

    if (!valid) {
      return { ok: false, status: 401, error: 'Invalid Firebase ID token signature.' };
    }

    if (!payload.email_verified || (payload.email || '').toLowerCase() !== cfg.adminEmail) {
      return { ok: false, status: 403, error: 'Admin privileges required.' };
    }

    return { ok: true };
  } catch {
    return { ok: false, status: 401, error: 'Invalid or expired Firebase ID token.' };
  }
}
