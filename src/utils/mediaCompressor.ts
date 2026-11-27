/**
 * VZ Desk Next-Gen Media Upload Guard & Image Compression Engine
 *
 * Enforces strict upload security and storage limits for Cloudflare R2 & D1 (`vz_desk_db`):
 * - Blocks executable/scriptable image formats (SVG/HTML/XML) from raster upload paths
 * - Enforces raw upload file cap (10 MB max raw input) and post-compression byte cap (450 KB max)
 * - Supports Next-Gen image codecs: WebP (`image/webp`), AVIF (`image/avif`), and JPEG XL (`image/jxl`)
 *   with automatic browser encoder capability negotiation & lossless fallback
 */
import { formatStorageBytes } from './storageMeter';

export type NextGenImageFormat = 'webp' | 'avif' | 'jxl';
export type NextGenImageTarget = NextGenImageFormat;

export const MAX_RAW_MEDIA_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB raw file limit (compressed down to <=450 KB for R2/D1)
export const MAX_MEDIA_RAW_UPLOAD_BYTES = MAX_RAW_MEDIA_UPLOAD_BYTES;
export const MAX_COMPRESSED_DATA_URL_BYTES = 450 * 1024; // 450 KB compressed R2/D1 limit
export const MAX_MEDIA_COMPRESSED_BYTES = MAX_COMPRESSED_DATA_URL_BYTES;
export const DEFAULT_MAX_IMAGE_DIMENSION_PX = 1280;

export const ALLOWED_RASTER_UPLOAD_MIMES = new Set<string>([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/avif',
  'image/jxl',
  'image/gif',
]);

export interface MediaUploadValidationResult {
  valid: boolean;
  errorId?: string;
  errorEn?: string;
}

export interface CompressedMediaResult {
  ok: boolean;
  error: { id: string; en: string };
  dataUrl: string;
  requestedFormat: NextGenImageFormat;
  actualMime: string;
  actualFormatLabel: string;
  formatLabel: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
  savedBytes: number;
  savedPercent: number;
  summaryBadge: string;
}

export function validateMediaUploadFile(
  file: { name: string; type: string; size: number },
  maxRawBytes = MAX_RAW_MEDIA_UPLOAD_BYTES
): MediaUploadValidationResult {
  if (!file || typeof file.size !== 'number' || file.size <= 0) {
    return {
      valid: false,
      errorId: 'Berkas gambar kosong atau tidak valid.',
      errorEn: 'Image file is empty or invalid.',
    };
  }

  const lowerName = (file.name || '').toLowerCase();
  const lowerMime = (file.type || '').toLowerCase();

  if (
    lowerMime.includes('svg') ||
    lowerName.endsWith('.svg') ||
    lowerName.endsWith('.html') ||
    lowerName.endsWith('.xml')
  ) {
    return {
      valid: false,
      errorId:
        'Unggahan SVG/XML ditolak demi keamanan XSS. Gunakan format raster (PNG, JPG, WebP, AVIF, JPEG XL).',
      errorEn:
        'SVG/XML uploads are blocked for XSS safety. Please use raster formats (PNG, JPG, WebP, AVIF, JPEG XL).',
    };
  }

  const hasAllowedExtension = /\.(png|jpe?g|webp|avif|jxl|gif)$/i.test(lowerName);
  if (!ALLOWED_RASTER_UPLOAD_MIMES.has(lowerMime) && !hasAllowedExtension) {
    return {
      valid: false,
      errorId: 'Format gambar tidak didukung. Gunakan PNG, JPEG, WebP, AVIF, atau JPEG XL (.jxl).',
      errorEn: 'Unsupported image format. Please use PNG, JPEG, WebP, AVIF, or JPEG XL (.jxl).',
    };
  }

  if (file.size > maxRawBytes) {
    return {
      valid: false,
      errorId: `Ukuran gambar melebihi batas unggah (${formatStorageBytes(
        file.size
      )} > maks ${formatStorageBytes(maxRawBytes)}).`,
      errorEn: `Image size exceeds upload limit (${formatStorageBytes(
        file.size
      )} > max ${formatStorageBytes(maxRawBytes)}).`,
    };
  }

  return { valid: true };
}

export function targetFormatToMime(format: NextGenImageFormat): string {
  switch (format) {
    case 'avif':
      return 'image/avif';
    case 'jxl':
      return 'image/jxl';
    case 'webp':
    default:
      return 'image/webp';
  }
}

export function describeMimeFormatLabel(mime: string, requested?: NextGenImageFormat): string {
  const clean = (mime || '').toLowerCase();
  if (clean.includes('jxl')) return 'JPEG XL (.jxl)';
  if (clean.includes('avif')) {
    return requested === 'jxl' ? 'AVIF (Next-Gen JXL Fallback)' : 'AVIF (.avif)';
  }
  if (clean.includes('webp')) {
    return requested === 'jxl'
      ? 'WebP (Next-Gen JXL Fallback)'
      : requested === 'avif'
      ? 'WebP (Next-Gen AVIF Fallback)'
      : 'WebP (.webp)';
  }
  if (clean.includes('jpeg') || clean.includes('jpg')) return 'JPEG (.jpg)';
  return 'PNG (.png)';
}

export function estimateDataUrlByteSize(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64Length = dataUrl.length - commaIdx - 1;
  return Math.max(1, Math.floor((base64Length * 3) / 4));
}

/**
 * Negotiates the best Next-Gen encoder supported by the user's browser canvas:
 * 1. Tries requested format (`image/jxl`, `image/avif`, `image/webp`)
 * 2. If browser falls back to `image/png` (meaning native encoder isn't compiled in),
 *    automatically cascades `jxl -> avif -> webp -> jpeg` so R2/D1 always gets a tightly compressed asset.
 */
export function encodeCanvasWithNextGenFallback(
  canvas: Pick<HTMLCanvasElement, 'toDataURL'>,
  requestedFormat: NextGenImageFormat,
  quality = 0.82
): {
  dataUrl: string;
  actualMime: string;
  mime: string;
  format: NextGenImageFormat | 'jpeg';
  fallbackUsed: boolean;
} {
  const candidates: string[] =
    requestedFormat === 'jxl'
      ? ['image/jxl', 'image/avif', 'image/webp', 'image/jpeg']
      : requestedFormat === 'avif'
      ? ['image/avif', 'image/webp', 'image/jpeg']
      : ['image/webp', 'image/avif', 'image/jpeg'];

  for (const mime of candidates) {
    try {
      const url = canvas.toDataURL(mime, quality);
      if (url.startsWith(`data:${mime}`)) {
        const format: NextGenImageFormat | 'jpeg' = mime.includes('jxl')
          ? 'jxl'
          : mime.includes('avif')
          ? 'avif'
          : mime.includes('webp')
          ? 'webp'
          : 'jpeg';
        return {
          dataUrl: url,
          actualMime: mime,
          mime,
          format,
          fallbackUsed: format !== requestedFormat,
        };
      }
    } catch {
      // Try next candidate
    }
  }

  const fallbackUrl = canvas.toDataURL('image/jpeg', quality);
  return {
    dataUrl: fallbackUrl,
    actualMime: 'image/jpeg',
    mime: 'image/jpeg',
    format: 'jpeg',
    fallbackUsed: true,
  };
}

export async function compressUploadedImageFile(
  file: File,
  optionsOrFormat?:
    | NextGenImageFormat
    | {
        targetFormat?: NextGenImageFormat;
        quality?: number;
        maxDimension?: number;
        maxCompressedBytes?: number;
      },
  qualityArg?: number,
  maxDimArg?: number
): Promise<CompressedMediaResult> {
  const options =
    typeof optionsOrFormat === 'string'
      ? {
          targetFormat: optionsOrFormat,
          quality: qualityArg,
          maxDimension: maxDimArg,
        }
      : optionsOrFormat;

  const check = validateMediaUploadFile(file);
  if (!check.valid) {
    throw new Error(check.errorId || 'Berkas gambar tidak valid.');
  }

  const requestedFormat: NextGenImageFormat = options?.targetFormat || 'avif';
  const initialQuality = Math.min(0.95, Math.max(0.45, options?.quality ?? 0.82));
  const maxDim = options?.maxDimension || DEFAULT_MAX_IMAGE_DIMENSION_PX;
  const maxCompressedBytes = options?.maxCompressedBytes || MAX_COMPRESSED_DATA_URL_BYTES;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(
          new Error(
            'Gagal mendekode gambar di peramban. Pastikan format PNG/JPG/WebP/AVIF/JXL valid.'
          )
        );
      el.src = objectUrl;
    });

    const scale = Math.min(
      1,
      maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
    );
    const width = Math.max(1, Math.round((img.naturalWidth || 400) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 300) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Konteks kanvas 2D tidak tersedia untuk kompresi media.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    let encoded = encodeCanvasWithNextGenFallback(canvas, requestedFormat, initialQuality);
    let compressedBytes = estimateDataUrlByteSize(encoded.dataUrl);

    // Adaptive quality step-down if image is still above R2/D1 budget
    let stepQuality = initialQuality;
    while (compressedBytes > maxCompressedBytes && stepQuality > 0.45) {
      stepQuality = Number((stepQuality - 0.12).toFixed(2));
      encoded = encodeCanvasWithNextGenFallback(canvas, requestedFormat, stepQuality);
      compressedBytes = estimateDataUrlByteSize(encoded.dataUrl);
    }

    if (compressedBytes > maxCompressedBytes) {
      throw new Error(
        `Gambar setelah kompresi masih terlalu besar (${formatStorageBytes(
          compressedBytes
        )} > batas hemat R2 ${formatStorageBytes(maxCompressedBytes)}). Gunakan resolusi lebih kecil.`
      );
    }

    const originalBytes = file.size;
    const savedBytes = Math.max(0, originalBytes - compressedBytes);
    const savedPercent =
      originalBytes > 0
        ? Math.max(0, Math.min(99, Math.round((savedBytes / originalBytes) * 100)))
        : 0;
    const actualFormatLabel = describeMimeFormatLabel(encoded.actualMime, requestedFormat);

    return {
      ok: true,
      error: { id: '', en: '' },
      dataUrl: encoded.dataUrl,
      requestedFormat,
      actualMime: encoded.actualMime,
      actualFormatLabel,
      formatLabel: actualFormatLabel,
      width,
      height,
      originalBytes,
      compressedBytes,
      savedBytes,
      savedPercent,
      summaryBadge: `${actualFormatLabel} · ${formatStorageBytes(
        originalBytes
      )} → ${formatStorageBytes(compressedBytes)} (-${savedPercent}% R2/D1)`,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
