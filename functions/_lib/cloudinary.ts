import { assertSafePublicUrl } from './ssrf';

export const MAX_PRODUCT_IMAGE_BYTES = 90 * 1024;
export const MAX_BANNER_IMAGE_BYTES = 960 * 1024;

export async function signCloudinaryParams(
  params: Record<string, string | number>,
  apiSecret: string,
): Promise<string> {
  const sortedKeys = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '')
    .sort();
  const payload = sortedKeys.map((k) => `${k}=${params[k]}`).join('&') + apiSecret;
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(payload));
  const bytes = new Uint8Array(digest);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function extractCloudinaryPublicId(
  imageUrl: string,
  expectedCloudName?: string,
): { cloudName: string; publicId: string } | null {
  try {
    const parsed = new URL(imageUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.hostname.toLowerCase() !== 'res.cloudinary.com') return null;

    const match = parsed.pathname.match(/^\/([^/]+)\/image\/upload\/(.+)$/);
    if (!match) return null;

    const urlCloudName = decodeURIComponent(match[1]);
    if (expectedCloudName && urlCloudName !== expectedCloudName) {
      return null;
    }

    const segments = match[2].split('/').filter(Boolean);
    if (segments.length === 0) return null;

    let startIdx = 0;
    const versionIdx = segments.findIndex((seg) => /^v\d+$/.test(seg));
    if (versionIdx >= 0) {
      startIdx = versionIdx + 1;
    } else {
      while (
        startIdx < segments.length - 1 &&
        (segments[startIdx].includes(',') || /^[a-z]{1,3}_[^/]+$/.test(segments[startIdx]))
      ) {
        startIdx += 1;
      }
    }

    const assetSegments = segments.slice(startIdx);
    if (assetSegments.length === 0) return null;

    const joined = decodeURIComponent(assetSegments.join('/'));
    const publicId = joined.replace(/\.[a-zA-Z0-9]+$/, '');
    if (!publicId) return null;

    return { cloudName: urlCloudName, publicId };
  } catch {
    return null;
  }
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function uploadToCloudinary(opts: {
  imageSource: string;
  cloudName: string;
  uploadPreset?: string;
  apiKey?: string;
  apiSecret?: string;
  isBanner?: boolean;
}): Promise<string> {
  const { imageSource, cloudName, uploadPreset, apiKey, apiSecret, isBanner } = opts;
  if (!imageSource || !cloudName) return '';

  const form = new FormData();
  const dataUrlMatch = imageSource.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif|avif));base64,([A-Za-z0-9+/=]+)$/i);

  let isRemoteUrl = false;
  if (dataUrlMatch) {
    const mime = dataUrlMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : dataUrlMatch[1].toLowerCase();
    const bytes = base64ToUint8Array(dataUrlMatch[2]);
    const maxAllowed = isBanner ? MAX_BANNER_IMAGE_BYTES : MAX_PRODUCT_IMAGE_BYTES;
    if (bytes.byteLength > maxAllowed) {
      throw new Error(
        isBanner
          ? 'Banner image exceeds 1 MB limit. Please upload through the Admin Panel optimizer.'
          : 'Product image exceeds 90 KB limit. Please upload through the Admin Panel optimizer.',
      );
    }
    const ext = mime === 'image/webp' ? 'webp' : mime === 'image/png' ? 'png' : 'jpg';
    const blob = new Blob([new Uint8Array(bytes)], { type: mime });
    form.append('file', blob, `smartpick.${ext}`);
  } else {
    assertSafePublicUrl(imageSource);
    isRemoteUrl = true;
    form.append('file', imageSource);
  }

  if (apiKey && apiSecret) {
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = 'smartpick';
    const signParams: Record<string, string | number> = { folder, timestamp };
    if (isRemoteUrl) {
      // Optimize remote auto-fill images on Cloudinary ingestion to crisp compact WebP
      signParams.transformation = 'c_limit,w_1080,h_1080/f_webp,q_auto:good';
      form.append('transformation', String(signParams.transformation));
    }
    const signature = await signCloudinaryParams(signParams, apiSecret);
    form.append('folder', folder);
    form.append('timestamp', String(timestamp));
    form.append('api_key', apiKey);
    form.append('signature', signature);
  } else if (uploadPreset) {
    form.append('upload_preset', uploadPreset);
  } else {
    return '';
  }

  const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Cloudinary upload failed (${res.status}): ${errText.slice(0, 180)}`);
  }
  const data = (await res.json()) as { secure_url?: string };
  return data.secure_url || '';
}
