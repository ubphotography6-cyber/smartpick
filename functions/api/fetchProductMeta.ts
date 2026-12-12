import { verifyAdminRequest } from '../_lib/auth';
import { uploadToCloudinary } from '../_lib/cloudinary';
import { assertSafePublicUrl, fetchHtmlFollowingRedirects } from '../_lib/ssrf';
import { getCfRuntimeConfig, jsonResponse, sanitizeEnvValue, type CfContext } from '../_lib/types';

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number.parseInt(dec, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
}

function isBlockedOrChallengeHtml(status: number, html: string): boolean {
  if (status >= 400 || !html || html.trim().length < 200) return true;
  const lower = html.toLowerCase();
  const challengeMarkers = [
    'security verification',
    'verify you are human',
    'cf-browser-verification',
    'g-recaptcha',
    'hcaptcha',
    'access denied',
    'please complete the captcha',
  ];
  return challengeMarkers.some((marker) => lower.includes(marker));
}

function parseNumericPrice(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0 && val < 100000) {
    return Math.round(val * 1000) / 1000;
  }
  if (typeof val === 'string') {
    const cleaned = val.replace(/[^0-9.]/g, '');
    if (!cleaned) return null;
    const num = Number.parseFloat(cleaned);
    if (Number.isFinite(num) && num > 0 && num < 100000) {
      return Math.round(num * 1000) / 1000;
    }
  }
  return null;
}

function findProductNode(node: unknown): Record<string, unknown> | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findProductNode(item);
      if (found) return found;
    }
    return null;
  }
  const obj = node as Record<string, unknown>;
  const typeVal = obj['@type'];
  const isProductType =
    typeVal === 'Product' || (Array.isArray(typeVal) && typeVal.includes('Product'));
  if (isProductType) return obj;
  if (obj['@graph']) {
    const found = findProductNode(obj['@graph']);
    if (found) return found;
  }
  return null;
}

function extractMetaTagContent(html: string, attrName: 'property' | 'name', attrVal: string): string {
  const escaped = attrVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patternA = new RegExp(
    `<meta[^>]*\\b${attrName}\\s*=\\s*["']${escaped}["'][^>]*\\bcontent\\s*=\\s*["']([^"']*)["'][^>]*>`,
    'i',
  );
  const matchA = html.match(patternA);
  if (matchA?.[1]) return decodeHtmlEntities(matchA[1].trim());

  const patternB = new RegExp(
    `<meta[^>]*\\bcontent\\s*=\\s*["']([^"']*)["'][^>]*\\b${attrName}\\s*=\\s*["']${escaped}["'][^>]*>`,
    'i',
  );
  const matchB = html.match(patternB);
  return matchB?.[1] ? decodeHtmlEntities(matchB[1].trim()) : '';
}

function extractProductMetadata(html: string): {
  title: string;
  image: string;
  original_price: number | null;
  offer_price: number | null;
} {
  let title = '';
  let image = '';
  const detectedPrices: number[] = [];

  // 1. JSON-LD Product data
  const jsonLdRegex = /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch: RegExpExecArray | null;
  while ((ldMatch = jsonLdRegex.exec(html)) !== null) {
    const raw = (ldMatch[1] || '').trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      const product = findProductNode(parsed);
      if (!product) continue;

      if (!title && typeof product.name === 'string') {
        title = decodeHtmlEntities(product.name.trim());
      }
      if (!image && product.image) {
        if (typeof product.image === 'string') {
          image = product.image.trim();
        } else if (Array.isArray(product.image) && typeof product.image[0] === 'string') {
          image = product.image[0].trim();
        } else if (typeof product.image === 'object' && product.image !== null) {
          const imgObj = product.image as Record<string, unknown>;
          if (typeof imgObj.url === 'string') image = imgObj.url.trim();
        }
      }

      const offersRaw = product.offers;
      const offersList = Array.isArray(offersRaw) ? offersRaw : offersRaw ? [offersRaw] : [];
      for (const offer of offersList) {
        if (!offer || typeof offer !== 'object') continue;
        const o = offer as Record<string, unknown>;
        for (const key of ['price', 'lowPrice', 'highPrice']) {
          const p = parseNumericPrice(o[key]);
          if (p !== null) detectedPrices.push(p);
        }
      }
    } catch {
      // ignore malformed JSON-LD
    }
  }

  // 2. OpenGraph and Twitter meta tags
  if (!title) {
    const titleTagMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    title =
      extractMetaTagContent(html, 'property', 'og:title') ||
      extractMetaTagContent(html, 'name', 'twitter:title') ||
      (titleTagMatch?.[1] ? decodeHtmlEntities(titleTagMatch[1].trim()) : '') ||
      '';
  }
  if (!image) {
    image =
      extractMetaTagContent(html, 'property', 'og:image') ||
      extractMetaTagContent(html, 'property', 'og:image:secure_url') ||
      extractMetaTagContent(html, 'name', 'twitter:image') ||
      '';
  }

  for (const [attrName, attrVal] of [
    ['property', 'product:price:amount'],
    ['property', 'og:price:amount'],
    ['name', 'twitter:data1'],
  ] as const) {
    const p = parseNumericPrice(extractMetaTagContent(html, attrName, attrVal));
    if (p !== null) detectedPrices.push(p);
  }

  // 3. Embedded script JSON prices
  const scriptRegex = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let scriptMatch: RegExpExecArray | null;
  while ((scriptMatch = scriptRegex.exec(html)) !== null) {
    const scriptText = scriptMatch[1] || '';
    if (!scriptText || scriptText.length > 500000) continue;
    const jsonPriceRegex =
      /"(?:price|offer_price|sale_price|min_onsale_price|normal_price|market_price|retail_price|original_price|line_price|priceStr)"\s*:\s*"?(?:BHD|BD|\$)?\s*(\d{1,5}(?:\.\d{1,3})?)"?/gi;
    let match: RegExpExecArray | null;
    while ((match = jsonPriceRegex.exec(scriptText)) !== null) {
      const p = parseNumericPrice(match[1]);
      if (p !== null && p >= 0.1) detectedPrices.push(p);
    }
  }

  title = title.replace(/\s*[|\-–]\s*Temu.*$/i, '').trim().slice(0, 200);

  const uniquePrices = Array.from(new Set(detectedPrices)).sort((a, b) => a - b);
  let offer_price: number | null = null;
  let original_price: number | null = null;
  if (uniquePrices.length >= 2) {
    offer_price = uniquePrices[0];
    original_price = uniquePrices[uniquePrices.length - 1];
  } else if (uniquePrices.length === 1) {
    offer_price = uniquePrices[0];
    original_price = uniquePrices[0];
  }

  return { title, image, original_price, offer_price };
}

export async function onRequestPost(context: CfContext): Promise<Response> {
  try {
    const cfg = getCfRuntimeConfig(context.env);
    let body: {
      url?: unknown;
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

    if (typeof body.url !== 'string' || body.url.trim().length < 10 || body.url.trim().length > 2000) {
      return jsonResponse({ error: 'Please provide a valid HTTPS Temu link.' }, 400);
    }

    const initialUrl = body.url.trim();
    assertSafePublicUrl(initialUrl);

    let html = '';
    let finalUrl = initialUrl;
    let fetchFailed = false;

    try {
      const result = await fetchHtmlFollowingRedirects(initialUrl);
      finalUrl = result.finalUrl;
      if (isBlockedOrChallengeHtml(result.status, result.html)) {
        fetchFailed = true;
      } else {
        html = result.html;
      }
    } catch {
      fetchFailed = true;
    }

    if (fetchFailed && cfg.scraperApiKey) {
      try {
        const scraperUrl = new URL('https://api.scraperapi.com/');
        scraperUrl.searchParams.set('api_key', cfg.scraperApiKey);
        scraperUrl.searchParams.set('url', finalUrl);
        scraperUrl.searchParams.set('render', 'true');
        scraperUrl.searchParams.set('device_type', 'mobile');
        const scraperRes = await fetch(scraperUrl.toString(), {
          method: 'GET',
          signal: AbortSignal.timeout(25000),
        });
        if (scraperRes.ok) {
          html = await scraperRes.text();
        }
      } catch {
        // ignore scraper fallback error
      }
    }

    if (!html) {
      return jsonResponse({ error: 'Could not fetch, please fill manually' }, 422);
    }

    const meta = extractProductMetadata(html);
    if (!meta.title && !meta.image && meta.offer_price === null) {
      return jsonResponse({ error: 'Could not fetch, please fill manually' }, 422);
    }

    const cloudName = sanitizeEnvValue(body.cloudinaryCloudName) || cfg.cloudinaryCloudName;
    const uploadPreset = sanitizeEnvValue(body.cloudinaryUploadPreset) || cfg.cloudinaryUploadPreset;
    let hostedImage = meta.image;

    if (meta.image) {
      try {
        const uploaded = await uploadToCloudinary({
          imageSource: meta.image,
          cloudName,
          uploadPreset,
          apiKey: cfg.cloudinaryApiKey,
          apiSecret: cfg.cloudinaryApiSecret,
        });
        if (uploaded) hostedImage = uploaded;
      } catch {
        // Keep extracted image URL if Cloudinary upload fails
      }
    }

    return jsonResponse({
      title: meta.title,
      image: hostedImage,
      original_price: meta.original_price,
      offer_price: meta.offer_price,
    });
  } catch {
    return jsonResponse({ error: 'Could not fetch, please fill manually' }, 422);
  }
}
