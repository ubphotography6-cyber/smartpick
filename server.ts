import 'dotenv/config';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';
import express from 'express';
import { getApps, initializeApp, type App as AdminApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import sharp from 'sharp';

const MAX_CLOUDINARY_IMAGE_BYTES = 90 * 1024; // 90 KB (92,160 bytes) for products
const MAX_BANNER_IMAGE_BYTES = 960 * 1024; // < 1 MB (983,040 bytes) for top banners

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = 3000;

interface RuntimeEnvConfig {
  projectId: string;
  adminEmail: string;
  cloudinaryCloudName: string;
  cloudinaryUploadPreset: string;
  cloudinaryApiKey: string;
  cloudinaryApiSecret: string;
  scraperApiKey: string;
}

function parseDotEnvFile(): Record<string, string> {
  const envPath = path.resolve(__dirname, '.env');
  const parsed: Record<string, string> = {};
  if (!fs.existsSync(envPath)) return parsed;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    parsed[key] = val;
  }
  return parsed;
}

function getRuntimeConfig(): RuntimeEnvConfig {
  const dotEnv = parseDotEnvFile();
  let appletProjectId = '';
  const appletCfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(appletCfgPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(appletCfgPath, 'utf8'));
      if (raw?.projectId && raw.projectId !== 'remixed-project-id') {
        appletProjectId = String(raw.projectId);
      }
    } catch {
      // ignore invalid config
    }
  }

  return {
    projectId: dotEnv.VITE_FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || appletProjectId || '',
    adminEmail: (dotEnv.VITE_ADMIN_EMAIL || process.env.VITE_ADMIN_EMAIL || 'modernworld891@gmail.com').trim().toLowerCase(),
    cloudinaryCloudName:
      dotEnv.CLOUDINARY_CLOUD_NAME ||
      process.env.CLOUDINARY_CLOUD_NAME ||
      dotEnv.VITE_CLOUDINARY_CLOUD_NAME ||
      process.env.VITE_CLOUDINARY_CLOUD_NAME ||
      '',
    cloudinaryUploadPreset: dotEnv.VITE_CLOUDINARY_UPLOAD_PRESET || process.env.VITE_CLOUDINARY_UPLOAD_PRESET || '',
    cloudinaryApiKey: dotEnv.CLOUDINARY_API_KEY || process.env.CLOUDINARY_API_KEY || '',
    cloudinaryApiSecret: dotEnv.CLOUDINARY_API_SECRET || process.env.CLOUDINARY_API_SECRET || '',
    scraperApiKey: dotEnv.SCRAPER_API_KEY || process.env.SCRAPER_API_KEY || '',
  };
}

function getFirebaseAdminApp(projectId: string): AdminApp {
  const appName = `smartpick-${projectId}`;
  const existing = getApps().find((a) => a.name === appName);
  if (existing) return existing;
  return initializeApp({ projectId }, appName);
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('fe80')) return true;
    if (normalized.startsWith('::ffff:')) {
      return isPrivateIp(normalized.slice(7));
    }
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP/HTTPS URLs are allowed');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Private hostnames are not allowed');
  }
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error('Private IP addresses are not allowed');
    }
    return parsed;
  }
  const records = await dns.lookup(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Hostname did not resolve');
  }
  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new Error('Resolved IP address is private');
    }
  }
  return parsed;
}

const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

async function fetchHtmlFollowingRedirects(startUrl: string): Promise<{ html: string; finalUrl: string; status: number }> {
  let currentUrl = startUrl;
  for (let hop = 0; hop < 8; hop++) {
    const safeUrl = await assertSafePublicUrl(currentUrl);
    const response = await fetch(safeUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(12000),
      headers: {
        'User-Agent': MOBILE_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-BH,en;q=0.9',
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        return { html: '', finalUrl: currentUrl, status: response.status };
      }
      currentUrl = new URL(location, safeUrl).toString();
      continue;
    }

    const html = await response.text();
    return { html, finalUrl: currentUrl, status: response.status };
  }
  throw new Error('Too many redirects');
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
    typeVal === 'Product' ||
    (Array.isArray(typeVal) && typeVal.includes('Product'));
  if (isProductType) return obj;
  if (obj['@graph']) {
    const found = findProductNode(obj['@graph']);
    if (found) return found;
  }
  return null;
}

function extractProductMetadata(html: string): {
  title: string;
  image: string;
  original_price: number | null;
  offer_price: number | null;
} {
  const $ = cheerio.load(html);
  let title = '';
  let image = '';
  const detectedPrices: number[] = [];

  // 1. JSON-LD Product data
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).text().trim();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      const product = findProductNode(parsed);
      if (!product) return;

      if (!title && typeof product.name === 'string') {
        title = product.name.trim();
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
  });

  // 2. OpenGraph and Twitter meta tags
  if (!title) {
    title =
      $('meta[property="og:title"]').attr('content')?.trim() ||
      $('meta[name="twitter:title"]').attr('content')?.trim() ||
      $('title').text().trim() ||
      '';
  }
  if (!image) {
    image =
      $('meta[property="og:image"]').attr('content')?.trim() ||
      $('meta[property="og:image:secure_url"]').attr('content')?.trim() ||
      $('meta[name="twitter:image"]').attr('content')?.trim() ||
      '';
  }

  for (const selector of [
    'meta[property="product:price:amount"]',
    'meta[property="og:price:amount"]',
    'meta[name="twitter:data1"]',
  ]) {
    const p = parseNumericPrice($(selector).attr('content'));
    if (p !== null) detectedPrices.push(p);
  }

  // 3. Embedded script JSON prices
  $('script').each((_, el) => {
    const scriptText = $(el).text();
    if (!scriptText || scriptText.length > 500000) return;
    const jsonPriceRegex =
      /"(?:price|offer_price|sale_price|min_onsale_price|normal_price|market_price|retail_price|original_price|line_price|priceStr)"\s*:\s*"?(?:BHD|BD|\$)?\s*(\d{1,5}(?:\.\d{1,3})?)"?/gi;
    let match: RegExpExecArray | null;
    while ((match = jsonPriceRegex.exec(scriptText)) !== null) {
      const p = parseNumericPrice(match[1]);
      if (p !== null && p >= 0.1) detectedPrices.push(p);
    }
  });

  // Clean up title suffix
  title = title.replace(/\s*[|\-–]\s*Temu.*$/i, '').trim().slice(0, 200);

  // Deduplicate and resolve original_price vs offer_price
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

function signCloudinaryParams(params: Record<string, string | number>, apiSecret: string): string {
  const sortedKeys = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '')
    .sort();
  const payload = sortedKeys.map((k) => `${k}=${params[k]}`).join('&') + apiSecret;
  return crypto.createHash('sha1').update(payload).digest('hex');
}

function extractCloudinaryPublicId(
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

async function fetchPublicImageBuffer(startUrl: string): Promise<Buffer> {
  let currentUrl = startUrl;
  for (let hop = 0; hop < 6; hop++) {
    const safeUrl = await assertSafePublicUrl(currentUrl);
    const res = await fetch(safeUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
      headers: {
        'User-Agent': MOBILE_UA,
        Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*',
      },
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('Image redirect missing location');
      currentUrl = new URL(loc, safeUrl).toString();
      continue;
    }
    if (!res.ok) {
      throw new Error(`Failed to fetch remote image (${res.status})`);
    }
    const contentLength = Number(res.headers.get('content-length') || 0);
    if (contentLength > 15 * 1024 * 1024) {
      throw new Error('Remote image is too large');
    }
    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength > 15 * 1024 * 1024) {
      throw new Error('Remote image exceeds 15 MB');
    }
    return Buffer.from(arrayBuf);
  }
  throw new Error('Too many image redirects');
}

async function optimizeBufferToMaxBytes(
  inputBuffer: Buffer,
  maxDimension = 1080,
  maxBytes = MAX_CLOUDINARY_IMAGE_BYTES,
  preferredMinQuality = 64,
): Promise<Buffer> {
  const basePipeline = sharp(inputBuffer, { failOn: 'none' }).rotate();
  const metadata = await basePipeline.metadata();
  const srcW = metadata.width || maxDimension;
  const srcH = metadata.height || maxDimension;
  const baseMax = Math.min(maxDimension, Math.max(srcW, srcH));

  const encodeAt = async (dimLimit: number, quality: number): Promise<Buffer> => {
    return await sharp(inputBuffer, { failOn: 'none' })
      .rotate()
      .resize({
        width: dimLimit,
        height: dimLimit,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({
        quality,
        effort: 5,
        smartSubsample: true,
      })
      .toBuffer();
  };

  const scaleTiers = [1.0, 0.85, 0.72, 0.6, 0.48, 0.36, 0.28];
  let smallestCandidate: Buffer | null = null;

  for (let i = 0; i < scaleTiers.length; i++) {
    const dimLimit = Math.max(180, Math.round(baseMax * scaleTiers[i]));
    const minQuality = i >= scaleTiers.length - 2 ? 45 : preferredMinQuality;
    const highQuality = 92;

    const highBuf = await encodeAt(dimLimit, highQuality);
    if (highBuf.length <= maxBytes) {
      return highBuf;
    }

    const floorBuf = await encodeAt(dimLimit, minQuality);
    if (!smallestCandidate || floorBuf.length < smallestCandidate.length) {
      smallestCandidate = floorBuf;
    }

    if (floorBuf.length <= maxBytes) {
      let low = minQuality;
      let high = highQuality;
      let sharpestValid = floorBuf;

      for (let step = 0; step < 5; step++) {
        const mid = Math.round((low + high) / 2);
        const candidate = await encodeAt(dimLimit, mid);
        if (candidate.length <= maxBytes) {
          sharpestValid = candidate;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }
      return sharpestValid;
    }
  }

  if (smallestCandidate && smallestCandidate.length <= maxBytes) {
    return smallestCandidate;
  }
  throw new Error('Could not optimize image within target file size limit.');
}

async function uploadImageToCloudinary(
  imageSource: string,
  cloudName: string,
  uploadPreset: string,
  apiKey?: string,
  apiSecret?: string,
  maxDimension = 1080,
  maxBytes = MAX_CLOUDINARY_IMAGE_BYTES,
  preferredMinQuality = 64,
): Promise<string> {
  if (!imageSource || !cloudName) return '';
  const dataUrlMatch = imageSource.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif|avif));base64,([A-Za-z0-9+/=]+)$/i);

  let uploadBuffer: Buffer;
  let uploadMime = 'image/webp';
  let uploadFilename = 'smartpick.webp';

  if (dataUrlMatch) {
    const rawBuffer = Buffer.from(dataUrlMatch[2], 'base64');
    const incomingMime = dataUrlMatch[1].toLowerCase();
    if (
      rawBuffer.length <= maxBytes &&
      (incomingMime === 'image/webp' || incomingMime === 'image/jpeg' || incomingMime === 'image/jpg' || incomingMime === 'image/png')
    ) {
      uploadBuffer = rawBuffer;
      uploadMime = incomingMime === 'image/jpg' ? 'image/jpeg' : incomingMime;
      uploadFilename = `smartpick.${uploadMime === 'image/webp' ? 'webp' : uploadMime === 'image/png' ? 'png' : 'jpg'}`;
    } else {
      uploadBuffer = await optimizeBufferToMaxBytes(rawBuffer, maxDimension, maxBytes, preferredMinQuality);
    }
  } else {
    const rawBuffer = await fetchPublicImageBuffer(imageSource);
    uploadBuffer = await optimizeBufferToMaxBytes(rawBuffer, maxDimension, maxBytes, preferredMinQuality);
  }

  const form = new FormData();
  const blob = new Blob([new Uint8Array(uploadBuffer)], { type: uploadMime });
  form.append('file', blob, uploadFilename);

  if (apiKey && apiSecret) {
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = 'smartpick';
    const signature = signCloudinaryParams({ folder, timestamp }, apiSecret);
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

function sanitizeEnvValue(val: unknown): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\r\n"'`\\]/g, '').trim();
}

async function verifyAdminBearer(
  req: express.Request,
  cfg: RuntimeEnvConfig,
  projectIdOverride?: unknown,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return { ok: false, status: 401, error: 'Missing Firebase authentication token.' };
  }

  const effectiveProjectId = sanitizeEnvValue(projectIdOverride) || cfg.projectId;
  if (!effectiveProjectId) {
    return { ok: false, status: 400, error: 'Firebase project is not configured.' };
  }

  try {
    const adminApp = getFirebaseAdminApp(effectiveProjectId);
    const decoded = await getAuth(adminApp).verifyIdToken(token);
    if (!decoded.email_verified || (decoded.email || '').toLowerCase() !== cfg.adminEmail) {
      return { ok: false, status: 403, error: 'Admin privileges required.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, status: 401, error: 'Invalid or expired Firebase ID token.' };
  }
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  const smallJsonParser = express.json({ limit: '100kb' });
  app.use((req, res, next) => {
    if (req.path === '/api/cloudinary/upload') {
      next();
      return;
    }
    smallJsonParser(req, res, next);
  });

  app.get('/api/health', (_req, res) => {
    const cfg = getRuntimeConfig();
    const cloudinaryUploadConfigured = Boolean(
      cfg.cloudinaryCloudName &&
        (cfg.cloudinaryUploadPreset || (cfg.cloudinaryApiKey && cfg.cloudinaryApiSecret)),
    );
    const cloudinaryDeleteConfigured = Boolean(
      cfg.cloudinaryCloudName && cfg.cloudinaryApiKey && cfg.cloudinaryApiSecret,
    );
    res.json({
      ok: true,
      firebaseConfigured: Boolean(cfg.projectId),
      cloudinaryConfigured: cloudinaryUploadConfigured,
      cloudinaryUploadConfigured,
      cloudinaryDeleteConfigured,
    });
  });

  app.get('/api/firestore-rules', (_req, res) => {
    const rulesPath = path.resolve(__dirname, 'firestore.rules');
    if (!fs.existsSync(rulesPath)) {
      res.status(404).type('text/plain').send('firestore.rules not found');
      return;
    }
    res.type('text/plain').send(fs.readFileSync(rulesPath, 'utf8'));
  });

  // Fallback setup endpoint for saving Firebase config into .env
  app.post('/api/setup-firebase', async (req, res) => {
    try {
      const cfg = getRuntimeConfig();
      if (cfg.projectId) {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        if (!token) {
          res.status(403).json({ error: 'Firebase is already configured. Admin sign-in is required to modify settings.' });
          return;
        }
        try {
          const adminApp = getFirebaseAdminApp(cfg.projectId);
          const decoded = await getAuth(adminApp).verifyIdToken(token);
          if (!decoded.email_verified || (decoded.email || '').toLowerCase() !== cfg.adminEmail) {
            res.status(403).json({ error: 'Admin privileges required.' });
            return;
          }
        } catch {
          res.status(403).json({ error: 'Invalid admin token.' });
          return;
        }
      }

      const body = req.body as Record<string, unknown>;
      const firebaseConfig = (body.firebaseConfig || {}) as Record<string, unknown>;
      const apiKey = sanitizeEnvValue(firebaseConfig.apiKey);
      const authDomain = sanitizeEnvValue(firebaseConfig.authDomain);
      const projectId = sanitizeEnvValue(firebaseConfig.projectId);
      const storageBucket = sanitizeEnvValue(firebaseConfig.storageBucket);
      const messagingSenderId = sanitizeEnvValue(firebaseConfig.messagingSenderId);
      const appId = sanitizeEnvValue(firebaseConfig.appId);
      const databaseId = sanitizeEnvValue(firebaseConfig.databaseId || firebaseConfig.firestoreDatabaseId);
      const adminEmail = sanitizeEnvValue(body.adminEmail || 'modernworld891@gmail.com').toLowerCase();
      const cloudName = sanitizeEnvValue(body.cloudinaryCloudName);
      const uploadPreset = sanitizeEnvValue(body.cloudinaryUploadPreset);

      if (!apiKey || !authDomain || !projectId || !appId) {
        res.status(400).json({ error: 'Missing required Firebase config fields (apiKey, authDomain, projectId, appId).' });
        return;
      }
      if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(adminEmail)) {
        res.status(400).json({ error: 'Please enter a valid Admin Gmail address.' });
        return;
      }

      const existingEnv = parseDotEnvFile();
      const merged: Record<string, string> = {
        ...existingEnv,
        VITE_FIREBASE_API_KEY: apiKey,
        VITE_FIREBASE_AUTH_DOMAIN: authDomain,
        VITE_FIREBASE_PROJECT_ID: projectId,
        VITE_FIREBASE_STORAGE_BUCKET: storageBucket,
        VITE_FIREBASE_MESSAGING_SENDER_ID: messagingSenderId,
        VITE_FIREBASE_APP_ID: appId,
        VITE_ADMIN_EMAIL: adminEmail,
      };
      if (databaseId) merged.VITE_FIREBASE_DATABASE_ID = databaseId;
      if (cloudName) merged.VITE_CLOUDINARY_CLOUD_NAME = cloudName;
      if (uploadPreset) merged.VITE_CLOUDINARY_UPLOAD_PRESET = uploadPreset;

      const envContent =
        Object.entries(merged)
          .map(([k, v]) => `${k}=${v}`)
          .join('\n') + '\n';
      fs.writeFileSync(path.resolve(__dirname, '.env'), envContent, 'utf8');

      // Keep Firestore & Storage rules synced with chosen admin email
      for (const ruleFile of ['firestore.rules', 'storage.rules']) {
        const rulePath = path.resolve(__dirname, ruleFile);
        if (fs.existsSync(rulePath)) {
          const content = fs
            .readFileSync(rulePath, 'utf8')
            .replace(/request\.auth\.token\.email\s*==\s*'[^']*'/g, `request.auth.token.email == '${adminEmail}'`);
          fs.writeFileSync(rulePath, content, 'utf8');
        }
      }

      res.json({ ok: true });
    } catch (err) {
      console.error('Setup save error:', err);
      res.status(500).json({ error: 'Failed to save configuration.' });
    }
  });

  // Admin-only product metadata fetcher
  app.post('/api/fetchProductMeta', async (req, res) => {
    try {
      const cfg = getRuntimeConfig();
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

      if (!token) {
        res.status(401).json({ error: 'Missing Firebase authentication token.' });
        return;
      }

      const body = (req.body || {}) as {
        url?: unknown;
        projectId?: unknown;
        cloudinaryCloudName?: unknown;
        cloudinaryUploadPreset?: unknown;
      };
      const effectiveProjectId = sanitizeEnvValue(body.projectId) || cfg.projectId;
      if (!effectiveProjectId) {
        res.status(400).json({ error: 'Firebase project is not configured.' });
        return;
      }

      const adminApp = getFirebaseAdminApp(effectiveProjectId);
      let decoded;
      try {
        decoded = await getAuth(adminApp).verifyIdToken(token);
      } catch {
        res.status(401).json({ error: 'Invalid or expired Firebase ID token.' });
        return;
      }

      if (!decoded.email_verified || (decoded.email || '').toLowerCase() !== cfg.adminEmail) {
        res.status(403).json({ error: 'Admin privileges required.' });
        return;
      }

      if (typeof body.url !== 'string' || body.url.trim().length < 10 || body.url.trim().length > 2000) {
        res.status(400).json({ error: 'Please provide a valid HTTPS Temu link.' });
        return;
      }

      const initialUrl = body.url.trim();
      await assertSafePublicUrl(initialUrl);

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

      // Retry via optional ScraperAPI with JS rendering if plain fetch failed or hit challenge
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
          // ignore scraper fallback error and proceed cleanly
        }
      }

      if (!html) {
        res.status(422).json({ error: 'Could not fetch, please fill manually' });
        return;
      }

      const meta = extractProductMetadata(html);
      if (!meta.title && !meta.image && meta.offer_price === null) {
        res.status(422).json({ error: 'Could not fetch, please fill manually' });
        return;
      }

      const cloudName = sanitizeEnvValue(body.cloudinaryCloudName) || cfg.cloudinaryCloudName;
      const uploadPreset = sanitizeEnvValue(body.cloudinaryUploadPreset) || cfg.cloudinaryUploadPreset;
      let hostedImage = meta.image;
      if (meta.image) {
        try {
          const uploaded = await uploadImageToCloudinary(
            meta.image,
            cloudName,
            uploadPreset,
            cfg.cloudinaryApiKey,
            cfg.cloudinaryApiSecret,
          );
          if (uploaded) hostedImage = uploaded;
        } catch {
          // Keep extracted image URL if Cloudinary upload fails so auto-fill stays helpful
        }
      }

      res.json({
        title: meta.title,
        image: hostedImage,
        original_price: meta.original_price,
        offer_price: meta.offer_price,
      });
    } catch (err) {
      console.error('fetchProductMeta error:', err);
      res.status(422).json({ error: 'Could not fetch, please fill manually' });
    }
  });

  // Admin-only Cloudinary direct upload proxy (supports signed upload or unsigned preset fallback)
  app.post('/api/cloudinary/upload', express.json({ limit: '8mb' }), async (req, res) => {
    try {
      const cfg = getRuntimeConfig();
      const body = (req.body || {}) as {
        dataUrl?: unknown;
        kind?: unknown;
        projectId?: unknown;
        cloudinaryCloudName?: unknown;
        cloudinaryUploadPreset?: unknown;
      };

      const authCheck = await verifyAdminBearer(req, cfg, body.projectId);
      if (!authCheck.ok) {
        res.status(authCheck.status).json({ error: authCheck.error });
        return;
      }

      if (
        typeof body.dataUrl !== 'string' ||
        !/^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/i.test(body.dataUrl)
      ) {
        res.status(400).json({ error: 'Invalid image payload. Please upload a PNG, JPG, WEBP, GIF, or AVIF image.' });
        return;
      }

      if (body.dataUrl.length > 7_500_000) {
        res.status(400).json({ error: 'Image payload is too large.' });
        return;
      }

      const cloudName = sanitizeEnvValue(body.cloudinaryCloudName) || cfg.cloudinaryCloudName;
      const uploadPreset = sanitizeEnvValue(body.cloudinaryUploadPreset) || cfg.cloudinaryUploadPreset;

      if (!cloudName || (!uploadPreset && !(cfg.cloudinaryApiKey && cfg.cloudinaryApiSecret))) {
        res.status(400).json({
          error:
            'Cloudinary is not configured. Add VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET (or server API credentials) in .env.',
        });
        return;
      }

      const isBanner = body.kind === 'banner';
      const maxDimension = isBanner ? 1920 : 1080;
      const maxBytes = isBanner ? MAX_BANNER_IMAGE_BYTES : MAX_CLOUDINARY_IMAGE_BYTES;
      const preferredMinQuality = isBanner ? 76 : 64;
      const secureUrl = await uploadImageToCloudinary(
        body.dataUrl,
        cloudName,
        uploadPreset,
        cfg.cloudinaryApiKey,
        cfg.cloudinaryApiSecret,
        maxDimension,
        maxBytes,
        preferredMinQuality,
      );

      if (!secureUrl) {
        res.status(502).json({ error: 'Cloudinary did not return an image URL.' });
        return;
      }

      res.json({ secure_url: secureUrl });
    } catch (err) {
      console.error('cloudinary upload error:', err);
      res.status(502).json({ error: err instanceof Error ? err.message : 'Cloudinary upload failed.' });
    }
  });

  // Admin-only Cloudinary asset deletion (called when a product or banner is deleted/replaced)
  app.post('/api/cloudinary/destroy', async (req, res) => {
    try {
      const cfg = getRuntimeConfig();
      const body = (req.body || {}) as {
        imageUrl?: unknown;
        projectId?: unknown;
      };

      const authCheck = await verifyAdminBearer(req, cfg, body.projectId);
      if (!authCheck.ok) {
        res.status(authCheck.status).json({ error: authCheck.error });
        return;
      }

      if (typeof body.imageUrl !== 'string' || !body.imageUrl.trim()) {
        res.json({ ok: true, skipped: true, reason: 'empty_url' });
        return;
      }

      const extracted = extractCloudinaryPublicId(body.imageUrl, cfg.cloudinaryCloudName || undefined);
      if (!extracted) {
        res.json({ ok: true, skipped: true, reason: 'not_cloudinary' });
        return;
      }

      if (!cfg.cloudinaryApiKey || !cfg.cloudinaryApiSecret) {
        res.json({
          ok: false,
          missingCredentials: true,
          reason: 'missing_cloudinary_api_credentials',
        });
        return;
      }

      const timestamp = Math.floor(Date.now() / 1000);
      const signature = signCloudinaryParams(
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
        res.status(502).json({ error: `Cloudinary delete failed (${destroyRes.status}): ${errText.slice(0, 160)}` });
        return;
      }

      const data = (await destroyRes.json()) as { result?: string };
      res.json({
        ok: true,
        deleted: data.result === 'ok' || data.result === 'not found',
        result: data.result || 'unknown',
      });
    } catch (err) {
      console.error('cloudinary destroy error:', err);
      res.status(500).json({ error: 'Failed to delete Cloudinary image.' });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SmartPick server running on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
