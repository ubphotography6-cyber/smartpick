export const MAX_CLOUDINARY_IMAGE_BYTES = 90 * 1024; // 90 KB (92,160 bytes) for products
export const MAX_BANNER_IMAGE_BYTES = 960 * 1024; // < 1 MB (983,040 bytes) for top banners

export interface OptimizedImageResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
  wasCompressed: boolean;
}

function loadImageFromFile(file: File): Promise<{ img: HTMLImageElement; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    const cleanup = () => URL.revokeObjectURL(objectUrl);

    img.onload = () => resolve({ img, cleanup });
    img.onerror = () => {
      cleanup();
      reject(new Error('Could not decode image file. Please try another PNG, JPG, or WebP photo.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function buildOutputFileName(originalName: string, mimeType: string): string {
  const base = originalName.replace(/\.[^.]+$/, '') || 'smartpick_image';
  const ext = mimeType === 'image/webp' ? 'webp' : 'jpg';
  return `${base}.${ext}`;
}

/**
 * Compresses an image file to <= maxBytes using WebP and progressive quality
 * binary-search so visual sharpness and color fidelity stay as high as possible.
 */
export async function optimizeImageToMaxBytes(
  file: File,
  options?: {
    maxBytes?: number;
    maxDimension?: number;
    highQuality?: number;
    preferredMinQuality?: number;
  },
): Promise<OptimizedImageResult> {
  const maxBytes = options?.maxBytes ?? MAX_CLOUDINARY_IMAGE_BYTES;
  const maxDimension = options?.maxDimension ?? 1080;
  const highQ = options?.highQuality ?? 0.9;
  const preferredMinQ = options?.preferredMinQuality ?? 0.62;
  const originalBytes = file.size;

  const passthroughTypes = ['image/webp', 'image/jpeg', 'image/jpg', 'image/png'];
  if (file.size <= maxBytes && passthroughTypes.includes(file.type.toLowerCase())) {
    return {
      file,
      originalBytes,
      compressedBytes: file.size,
      wasCompressed: false,
    };
  }

  const { img, cleanup } = await loadImageFromFile(file);
  try {
    const srcW = img.naturalWidth || img.width || maxDimension;
    const srcH = img.naturalHeight || img.height || maxDimension;
    const initialScale = Math.min(1, maxDimension / Math.max(srcW, srcH));

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable for image optimization.');
    }

    // Detect browser WebP support cleanly; fallback to JPEG if unsupported
    canvas.width = 4;
    canvas.height = 4;
    const probeWebp = await canvasToBlob(canvas, 'image/webp', 0.85);
    const outputMime = probeWebp && probeWebp.type === 'image/webp' ? 'image/webp' : 'image/jpeg';

    const resolutionMultipliers = [1.0, 0.85, 0.72, 0.6, 0.48, 0.36, 0.28];
    let bestBlob: Blob | null = null;

    for (let tierIdx = 0; tierIdx < resolutionMultipliers.length; tierIdx++) {
      const mult = resolutionMultipliers[tierIdx];
      const w = Math.max(160, Math.round(srcW * initialScale * mult));
      const h = Math.max(160, Math.round(srcH * initialScale * mult));

      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      if (outputMime === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);

      const minQualityFloor = tierIdx >= resolutionMultipliers.length - 2 ? 0.45 : preferredMinQ;

      const highBlob = await canvasToBlob(canvas, outputMime, highQ);
      if (highBlob && highBlob.size <= maxBytes) {
        bestBlob = highBlob;
        break;
      }

      const floorBlob = await canvasToBlob(canvas, outputMime, minQualityFloor);
      if (floorBlob && floorBlob.size <= maxBytes) {
        // Binary search between minQualityFloor and highQ to pick the sharpest quality <= 90 KB
        let low = minQualityFloor;
        let high = highQ;
        let sharpestValid = floorBlob;

        for (let step = 0; step < 5; step++) {
          const mid = (low + high) / 2;
          const candidate = await canvasToBlob(canvas, outputMime, mid);
          if (candidate && candidate.size <= maxBytes) {
            sharpestValid = candidate;
            low = mid;
          } else {
            high = mid;
          }
        }
        bestBlob = sharpestValid;
        break;
      }

      if (floorBlob && (!bestBlob || floorBlob.size < bestBlob.size)) {
        bestBlob = floorBlob;
      }
    }

    if (!bestBlob || bestBlob.size > maxBytes) {
      throw new Error(
        `Could not optimize this image below ${formatBytesCompact(maxBytes)} without losing too much detail. Try another photo.`,
      );
    }

    const optimizedFile = new File([bestBlob], buildOutputFileName(file.name, outputMime), {
      type: outputMime,
      lastModified: Date.now(),
    });

    return {
      file: optimizedFile,
      originalBytes,
      compressedBytes: optimizedFile.size,
      wasCompressed: true,
    };
  } finally {
    cleanup();
  }
}

export function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
