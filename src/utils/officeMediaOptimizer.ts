/**
 * VZ Desk Office & OpenDocument Media Optimizer
 *
 * Extracts, validates, deduplicates, and optimizes embedded images from `.docx`, `.odt`,
 * `.pptx`, `.odp`, and `.html` documents so imported media renders reliably in VZ Docs / Slides
 * without exceeding document storage limits.
 *
 * - Online mode: compresses to Next-Gen WebP/AVIF and uploads to the workspace asset store (R2),
 *   producing compact `/api/assets/file/...` URLs with automatic local fallback if offline.
 * - Offline mode: compresses locally in the browser to WebP data URIs with zero network upload.
 * - Headless / test runtimes: validates MIME and returns clean base64 data URIs deterministically.
 */
import { compressUploadedImageFile } from './mediaCompressor';
import { addWorkspaceAssetFile, getWorkspaceAssetUrl } from './workspaceAssets';

export interface OfficeMediaOptimizeOptions {
  /** When true, attempts to upload compressed images to the workspace R2 asset store. */
  uploadToWorkspace?: boolean;
  /** Maximum raw binary size per embedded image (defaults to 10 MB). */
  maxBytes?: number;
}

export interface OptimizedOfficeMediaResult {
  src: string;
  mimeType: string;
  uploadedToR2: boolean;
  originalBytes: number;
}

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
};

const ALLOWED_IMAGE_MIMES = new Set<string>(Object.values(MIME_BY_EXT));

export function inferSafeImageMime(fileNameOrPath: string, declaredMime?: string): string | null {
  const cleanDeclared = String(declaredMime || '').trim().toLowerCase().split(';')[0];
  if (cleanDeclared && ALLOWED_IMAGE_MIMES.has(cleanDeclared)) {
    return cleanDeclared;
  }
  const cleanPath = String(fileNameOrPath || '').split('?')[0].split('#')[0];
  const ext = cleanPath.split('.').pop()?.toLowerCase() || '';
  return MIME_BY_EXT[ext] || null;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Strips potentially unsafe script/event markup from embedded SVG bytes before rendering.
 */
function sanitizeEmbeddedSvgBytes(bytes: Uint8Array): Uint8Array {
  try {
    const raw = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const cleaned = raw
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(?:xlink:)?href\s*=\s*["']\s*javascript:[^"']*["']/gi, '');
    return new TextEncoder().encode(cleaned);
  } catch {
    return bytes;
  }
}

/**
 * Validates and optimizes an embedded image extracted from an Office/ODF archive.
 */
export async function optimizeExtractedOfficeImage(
  rawBytes: Uint8Array,
  fileName: string,
  declaredMime?: string,
  options?: OfficeMediaOptimizeOptions
): Promise<OptimizedOfficeMediaResult | null> {
  const maxBytes = options?.maxBytes ?? 10 * 1024 * 1024;
  if (!rawBytes || rawBytes.byteLength === 0 || rawBytes.byteLength > maxBytes) {
    return null;
  }

  const mimeType = inferSafeImageMime(fileName, declaredMime);
  if (!mimeType) return null;

  const safeBytes = mimeType === 'image/svg+xml' ? sanitizeEmbeddedSvgBytes(rawBytes) : rawBytes;
  const cleanName = (fileName.split('/').pop() || 'embedded-image.png')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 96);

  const hasBrowserDom =
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof File !== 'undefined';

  if (hasBrowserDom) {
    const copy = new Uint8Array(safeBytes.byteLength);
    copy.set(safeBytes);
    const file = new File([copy.buffer], cleanName, { type: mimeType });

    // Online mode: compress & upload directly to Workspace Assets (R2) for tiny docContent & cross-device sync
    if (options?.uploadToWorkspace) {
      try {
        const added = await addWorkspaceAssetFile(file, {
          autoCompress: mimeType !== 'image/svg+xml' && mimeType !== 'image/gif',
        });
        const assetUrl = getWorkspaceAssetUrl(added.item);
        if (assetUrl) {
          return {
            src: assetUrl,
            mimeType: added.item.mimeType || mimeType,
            uploadedToR2: added.item.storageBackend === 'r2',
            originalBytes: safeBytes.byteLength,
          };
        }
      } catch {
        // Fall through cleanly to local browser compression if unauthenticated or offline
      }
    }

    // Offline / local compression: shrink heavy PNG/JPEG down to compact WebP data URI
    if (mimeType !== 'image/svg+xml' && mimeType !== 'image/gif') {
      try {
        const compressed = await compressUploadedImageFile(file, {
          targetFormat: 'webp',
          quality: 0.78,
          maxDimension: 1200,
        });
        if (compressed?.dataUrl && compressed.dataUrl.startsWith('data:image/')) {
          return {
            src: compressed.dataUrl,
            mimeType: compressed.actualMime || 'image/webp',
            uploadedToR2: false,
            originalBytes: safeBytes.byteLength,
          };
        }
      } catch {
        // Fall through to raw base64 data URI if canvas decoding is unavailable
      }
    }
  }

  const b64 = uint8ToBase64(safeBytes);
  return {
    src: `data:${mimeType};base64,${b64}`,
    mimeType,
    uploadedToR2: false,
    originalBytes: safeBytes.byteLength,
  };
}
