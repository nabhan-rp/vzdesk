/**
 * Unified Serverless Workspace Assets Manager (inspired by builder.vz.gay).
 * Features:
 * - Strict MIME type, magic-byte binary header verification, and polyglot / SVG code injection prevention
 * - SHA-256 content hashing for deduplication & conflict resolution:
 *   • Identical SHA-256 hash -> reuses existing asset at /assets/$FILENAME without duplicating storage
 *   • Same filename but different SHA-256 hash -> preserves existing asset and assigns unique path /assets/$NAME-2 ($HASH6).$EXT
 * - Soft-delete into Recycle Bin (14-day retention) before permanent purge
 */
import type { WorkspaceAssetFormat, WorkspaceAssetItem } from '../types/desk';

const ASSETS_STORAGE_KEY = 'vz_desk_workspace_assets_v1';
export const MAX_WORKSPACE_ASSET_BYTES = 5 * 1024 * 1024; // 5 MB per image asset
export const MAX_WORKSPACE_ASSETS_PER_USER = 48;

let currentWorkspaceUserScope = 'default';

export function normalizeWorkspaceUserScope(raw?: string | null): string {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9@._|-]/g, '_');
  return cleaned || 'default';
}

export function setWorkspaceAssetUserScope(userScope?: string | null): string {
  currentWorkspaceUserScope = normalizeWorkspaceUserScope(userScope);
  return currentWorkspaceUserScope;
}

export function getWorkspaceAssetStorageKey(userScope = currentWorkspaceUserScope): string {
  const scope = normalizeWorkspaceUserScope(userScope);
  return scope === 'default' ? ASSETS_STORAGE_KEY : `${ASSETS_STORAGE_KEY}:${scope}`;
}

export interface AssetUploadResult {
  item: WorkspaceAssetItem;
  status: 'uploaded_new' | 'reused_identical_hash' | 'renamed_different_hash' | 'restored_from_trash';
  conflictingPath?: string;
  message: { id: string; en: string };
}

const FORBIDDEN_DOUBLE_EXT_REGEX =
  /\.(php\d*|phtml|phar|exe|sh|bat|cmd|ps1|dll|scr|msi|vbs|js|mjs|cjs|jsp|asp|aspx|cgi|pl|py|rb|jar|war|htaccess|html|htm)(\.|$)/i;

const POLYGLOT_CODE_INJECTION_REGEX =
  /(<\?php|<\?=|<script\b|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|<!ENTITY\b)/i;

const SVG_DANGEROUS_PATTERN =
  /(<script\b|<foreignObject\b|<iframe\b|<embed\b|<object\b|\bon[a-z]+\s*=|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|<!ENTITY\b)/i;

export function sanitizeAssetFileName(rawName: string): string {
  const trimmed = String(rawName || 'asset.png').trim();
  const lastDot = trimmed.lastIndexOf('.');
  const rawBase = lastDot > 0 ? trimmed.slice(0, lastDot) : trimmed;
  const rawExt = lastDot > 0 ? trimmed.slice(lastDot + 1).toLowerCase() : 'png';
  const cleanBase =
    rawBase
      .replace(/[^a-zA-Z0-9._-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^[-.]+|[-.]+$/g, '')
      .slice(0, 48) || 'asset';
  const cleanExt = rawExt.replace(/[^a-z0-9]/g, '').slice(0, 8) || 'png';
  return `${cleanBase}.${cleanExt}`;
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fall back to deterministic hash below
    }
  }
  // Deterministic fallback hash (FNV-1a 256-bit expansion) for non-WebCrypto test environments
  const seeds = [
    0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b,
    0xc2b2ae35, 0x27d4eb2f, 0x165667b1, 0xd3a2646c,
  ];
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    const lane = i & 7;
    seeds[lane] = Math.imul(seeds[lane] ^ b, 0x01000193) >>> 0;
  }
  return seeds.map((s) => (s >>> 0).toString(16).padStart(8, '0')).join('');
}

export function detectAndValidateImageBinary(
  fileName: string,
  declaredMime: string,
  bytes: Uint8Array
): {
  valid: boolean;
  format?: WorkspaceAssetFormat;
  mimeType?: string;
  error?: string;
} {
  const cleanName = String(fileName || '').trim();
  if (!cleanName) {
    return { valid: false, error: 'Nama berkas aset kosong.' };
  }
  if (FORBIDDEN_DOUBLE_EXT_REGEX.test(cleanName)) {
    return {
      valid: false,
      error: 'Berkas ditolak: terdeteksi ekstensi skrip atau ekstensi ganda berbahaya.',
    };
  }
  if (!bytes || bytes.byteLength === 0) {
    return { valid: false, error: 'Berkas aset kosong (0 byte).' };
  }
  if (bytes.byteLength > MAX_WORKSPACE_ASSET_BYTES) {
    return {
      valid: false,
      error: 'Ukuran berkas melebihi batas maksimal 5 MB per aset gambar.',
    };
  }

  // Decode first and last 4 KB as Latin-1 / UTF-8 to detect polyglot PHP / HTML / JS code injection
  const headSlice = bytes.subarray(0, Math.min(bytes.byteLength, 4096));
  const tailSlice =
    bytes.byteLength > 4096
      ? bytes.subarray(bytes.byteLength - 4096)
      : new Uint8Array(0);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const headText = decoder.decode(headSlice);
  const tailText = tailSlice.byteLength > 0 ? decoder.decode(tailSlice) : '';

  if (POLYGLOT_CODE_INJECTION_REGEX.test(headText) || POLYGLOT_CODE_INJECTION_REGEX.test(tailText)) {
    return {
      valid: false,
      error: 'Berkas ditolak: terdeteksi pola injeksi kode (script/PHP/HTML) di dalam payload berkas.',
    };
  }

  // 1. Check PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { valid: true, format: 'png', mimeType: 'image/png' };
  }

  // 2. Check JPEG magic bytes: FF D8 FF
  if (
    bytes.byteLength >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return { valid: true, format: 'jpeg', mimeType: 'image/jpeg' };
  }

  // 3. Check GIF magic bytes: "GIF87a" or "GIF89a"
  if (
    bytes.byteLength >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return { valid: true, format: 'gif', mimeType: 'image/gif' };
  }

  // 4. Check WEBP magic bytes: "RIFF" .... "WEBP"
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { valid: true, format: 'webp', mimeType: 'image/webp' };
  }

  // 5. Check AVIF magic bytes: ISO BMFF "ftypavif" / "ftypavis" / "ftypmif1" at offset 4
  if (
    bytes.byteLength >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1') {
      return { valid: true, format: 'avif', mimeType: 'image/avif' };
    }
  }

  // 6. Check SVG vector XML (must contain <svg and </svg> and pass strict script/event handler sanitization)
  const fullText = bytes.byteLength <= 512 * 1024 ? decoder.decode(bytes) : headText;
  if (
    (cleanName.toLowerCase().endsWith('.svg') ||
      declaredMime.toLowerCase().includes('svg')) &&
    /<svg[\s>]/i.test(fullText) &&
    /<\/svg\s*>/i.test(fullText)
  ) {
    if (SVG_DANGEROUS_PATTERN.test(fullText)) {
      return {
        valid: false,
        error: 'Berkas SVG ditolak: mengandung elemen script, event handler, atau objek eksternal berbahaya.',
      };
    }
    return { valid: true, format: 'svg', mimeType: 'image/svg+xml' };
  }

  return {
    valid: false,
    error:
      'Format berkas tidak dikenali atau header biner tidak cocok dengan MIME type gambar (.png, .jpg, .webp, .avif, .gif, .svg).',
  };
}

export function loadAllWorkspaceAssetsRaw(): WorkspaceAssetItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getWorkspaceAssetStorageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function loadWorkspaceAssets(): WorkspaceAssetItem[] {
  return loadAllWorkspaceAssetsRaw().filter((item) => !item.trashedAt);
}

export function loadTrashedWorkspaceAssets(): WorkspaceAssetItem[] {
  return loadAllWorkspaceAssetsRaw().filter((item) => Boolean(item.trashedAt));
}

export function saveAllWorkspaceAssetsRaw(items: WorkspaceAssetItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      getWorkspaceAssetStorageKey(),
      JSON.stringify(items.slice(0, MAX_WORKSPACE_ASSETS_PER_USER))
    );
    window.dispatchEvent(new CustomEvent('vz:workspace-assets-updated'));
  } catch {
    // storage quota fallback
  }
}

export function resolveUniqueAssetVirtualPath(
  cleanFileName: string,
  sha256: string,
  existingAssets: WorkspaceAssetItem[]
): { virtualPath: string; finalFileName: string; hadNameCollision: boolean; conflictingPath?: string } {
  const baseVirtualPath = `/assets/${cleanFileName}`;
  const collision = existingAssets.find(
    (a) =>
      !a.trashedAt &&
      (a.virtualPath.toLowerCase() === baseVirtualPath.toLowerCase() ||
        a.fileName.toLowerCase() === cleanFileName.toLowerCase()) &&
      a.sha256 !== sha256
  );

  if (!collision) {
    return {
      virtualPath: baseVirtualPath,
      finalFileName: cleanFileName,
      hadNameCollision: false,
    };
  }

  const lastDot = cleanFileName.lastIndexOf('.');
  const namePart = lastDot > 0 ? cleanFileName.slice(0, lastDot) : cleanFileName;
  const extPart = lastDot > 0 ? cleanFileName.slice(lastDot) : '';
  const shortHash = sha256.slice(0, 6);

  let counter = 2;
  let candidateName = `${namePart}-${counter}-${shortHash}${extPart}`;
  let candidatePath = `/assets/${candidateName}`;

  while (
    existingAssets.some(
      (a) =>
        !a.trashedAt &&
        a.virtualPath.toLowerCase() === candidatePath.toLowerCase()
    )
  ) {
    counter += 1;
    candidateName = `${namePart}-${counter}-${shortHash}${extPart}`;
    candidatePath = `/assets/${candidateName}`;
  }

  return {
    virtualPath: candidatePath,
    finalFileName: candidateName,
    hadNameCollision: true,
    conflictingPath: collision.virtualPath,
  };
}

export async function addWorkspaceAssetFromBuffer(params: {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  dataUrl: string;
  width?: number;
  height?: number;
}): Promise<AssetUploadResult> {
  const check = detectAndValidateImageBinary(params.fileName, params.mimeType, params.bytes);
  if (!check.valid || !check.format || !check.mimeType) {
    throw new Error(check.error || 'Berkas aset tidak valid.');
  }

  const sha256 = await computeSha256Hex(params.bytes);
  const allItems = loadAllWorkspaceAssetsRaw();
  const activeItems = allItems.filter((a) => !a.trashedAt);

  // 1. Check if identical SHA-256 already exists in active assets
  const identicalActive = activeItems.find((a) => a.sha256 === sha256);
  if (identicalActive) {
    return {
      item: identicalActive,
      status: 'reused_identical_hash',
      message: {
        id: `Hash SHA-256 identik (${sha256.slice(0, 10)}…) sudah ada di ${identicalActive.virtualPath}. Memakai ulang aset tanpa duplikasi penyimpanan.`,
        en: `Identical SHA-256 hash (${sha256.slice(0, 10)}…) already exists at ${identicalActive.virtualPath}. Reusing existing asset.`,
      },
    };
  }

  // 2. Check if identical SHA-256 exists in Recycle Bin -> auto-restore
  const identicalTrashed = allItems.find((a) => Boolean(a.trashedAt) && a.sha256 === sha256);
  if (identicalTrashed) {
    const restored: WorkspaceAssetItem = {
      ...identicalTrashed,
      trashedAt: undefined,
    };
    const updated = allItems.map((a) => (a.id === restored.id ? restored : a));
    saveAllWorkspaceAssetsRaw(updated);
    return {
      item: restored,
      status: 'restored_from_trash',
      message: {
        id: `Aset dengan hash identik ditemukan di Recycle Bin dan telah dipulihkan ke ${restored.virtualPath}.`,
        en: `Identical asset found in Recycle Bin and restored to ${restored.virtualPath}.`,
      },
    };
  }

  if (activeItems.length >= MAX_WORKSPACE_ASSETS_PER_USER) {
    throw new Error(
      `Batas maksimal ${MAX_WORKSPACE_ASSETS_PER_USER} aset tercapai. Hapus aset lama yang tidak terpakai terlebih dahulu.`
    );
  }

  const cleanFileName = sanitizeAssetFileName(params.fileName);
  const pathResolution = resolveUniqueAssetVirtualPath(cleanFileName, sha256, activeItems);

  const entry: WorkspaceAssetItem = {
    id: `asset-${Date.now().toString(36)}-${sha256.slice(0, 6)}`,
    fileName: pathResolution.finalFileName,
    virtualPath: pathResolution.virtualPath,
    mimeType: check.mimeType,
    format: check.format,
    sizeBytes: params.bytes.byteLength,
    sha256,
    dataUrl: params.dataUrl,
    width: params.width,
    height: params.height,
    uploadedAt: new Date().toISOString(),
  };

  saveAllWorkspaceAssetsRaw([entry, ...allItems]);

  if (pathResolution.hadNameCollision) {
    return {
      item: entry,
      status: 'renamed_different_hash',
      conflictingPath: pathResolution.conflictingPath,
      message: {
        id: `Nama berkas sudah ada di ${pathResolution.conflictingPath} namun hash SHA-256 berbeda. Disimpan sebagai ${entry.virtualPath}.`,
        en: `Filename already exists at ${pathResolution.conflictingPath} with a different SHA-256 hash. Saved as ${entry.virtualPath}.`,
      },
    };
  }

  return {
    item: entry,
    status: 'uploaded_new',
    message: {
      id: `Aset berhasil disimpan di ${entry.virtualPath} (SHA-256: ${sha256.slice(0, 10)}…).`,
      en: `Asset saved at ${entry.virtualPath} (SHA-256: ${sha256.slice(0, 10)}…).`,
    },
  };
}

export async function addWorkspaceAssetFile(file: File): Promise<AssetUploadResult> {
  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas aset gambar.'));
    reader.readAsDataURL(file);
  });

  return addWorkspaceAssetFromBuffer({
    fileName: file.name,
    mimeType: file.type || 'image/png',
    bytes,
    dataUrl,
  });
}

/**
 * Soft-deletes an asset by moving it to the Recycle Bin (14-day retention).
 */
export function trashWorkspaceAsset(id: string): WorkspaceAssetItem[] {
  const now = new Date().toISOString();
  const updated = loadAllWorkspaceAssetsRaw().map((item) =>
    item.id === id ? { ...item, trashedAt: now } : item
  );
  saveAllWorkspaceAssetsRaw(updated);
  return updated.filter((item) => !item.trashedAt);
}

/**
 * Restores a soft-deleted asset from the Recycle Bin.
 */
export function restoreWorkspaceAsset(id: string): WorkspaceAssetItem[] {
  const updated = loadAllWorkspaceAssetsRaw().map((item) =>
    item.id === id ? { ...item, trashedAt: undefined } : item
  );
  saveAllWorkspaceAssetsRaw(updated);
  return updated.filter((item) => Boolean(item.trashedAt));
}

/**
 * Permanently deletes an asset from the Recycle Bin.
 */
export function deleteWorkspaceAssetPermanently(id: string): WorkspaceAssetItem[] {
  const updated = loadAllWorkspaceAssetsRaw().filter((item) => item.id !== id);
  saveAllWorkspaceAssetsRaw(updated);
  return updated.filter((item) => Boolean(item.trashedAt));
}

/**
 * Permanently purges all trashed assets in the Recycle Bin.
 */
export function emptyTrashedWorkspaceAssets(): void {
  const activeOnly = loadAllWorkspaceAssetsRaw().filter((item) => !item.trashedAt);
  saveAllWorkspaceAssetsRaw(activeOnly);
}
