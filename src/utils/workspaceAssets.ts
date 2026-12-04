/**
 * Unified Serverless Workspace Assets Manager (inspired by builder.vz.gay).
 * Features:
 * - Strict MIME type, magic-byte binary header verification, and polyglot / SVG code injection prevention
 * - Automatic Next-Gen image compression (WebP / AVIF / JPEG XL) with browser encoder negotiation
 * - Extension rewriting (.png/.jpg -> .webp/.avif) + original-vs-compressed byte savings metadata (-XX%)
 * - Batch retroactive compression for legacy PNG/JPEG assets already stored in /assets
 * - Dual SHA-256 content hashing (compressed sha256 + raw originalSha256) for instant deduplication
 * - Soft-delete into Recycle Bin (14-day retention) before permanent purge
 */
import type { WorkspaceAssetFormat, WorkspaceAssetItem } from '../types/desk';
import {
  compressUploadedImageFile,
  describeMimeFormatLabel,
  encodeCanvasWithNextGenFallback,
  estimateDataUrlByteSize,
  MAX_COMPRESSED_DATA_URL_BYTES,
  type NextGenImageFormat,
} from './mediaCompressor';
import { formatStorageBytes } from './storageMeter';
import {
  countPhysicalBlobReferences,
  resolveShortcutTargetStatus,
  type RefCountedBlobRecord,
} from './r2RefCountEngine';

const ASSETS_STORAGE_KEY = 'vz_desk_workspace_assets_v1';
const PREFERRED_CODEC_STORAGE_KEY = 'vz_desk_assets_preferred_codec_v1';
export const MAX_WORKSPACE_ASSET_BYTES = 10 * 1024 * 1024; // 10 MB raw input (compressed down to <=450 KB Next-Gen)
export const MAX_WORKSPACE_ASSETS_PER_USER = 48;

let currentWorkspaceUserScope = 'default';
let assetAuthTokenProvider: ((forceRefresh?: boolean) => Promise<string | null>) | null = null;
const MAX_LOCAL_PREVIEW_DATA_URL_CHARS = 140_000;

export interface WorkspaceAssetTargetDocContext {
  docId: string;
  shareToken?: string;
  requireSsoForUpload?: boolean;
  ownerName?: string;
}

let activeAssetTargetDocContext: WorkspaceAssetTargetDocContext | null = null;

export function setWorkspaceAssetTargetDocContext(
  ctx: WorkspaceAssetTargetDocContext | null
): void {
  activeAssetTargetDocContext = ctx ? { ...ctx } : null;
}

export function getWorkspaceAssetTargetDocContext(): WorkspaceAssetTargetDocContext | null {
  return activeAssetTargetDocContext;
}

export function setWorkspaceAssetAuthTokenProvider(
  provider: ((forceRefresh?: boolean) => Promise<string | null>) | null
): void {
  assetAuthTokenProvider = provider;
}

async function buildAssetAuthHeaders(
  json = false,
  forceRefresh = false
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (json) headers['Content-Type'] = 'application/json';
  if (assetAuthTokenProvider) {
    try {
      const token = await assetAuthTokenProvider(forceRefresh);
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      // Proceed without token (will fall back to localStorage if server rejects)
    }
  }
  return headers;
}

export function sanitizeServerErrorSnippet(raw?: string | null): string {
  const text = String(raw || '')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [redacted]')
    .replace(/\s+/g, ' ')
    .trim();
  return text.slice(0, 180);
}

export function formatR2SyncErrorMessage(
  status: number | undefined,
  serverError: string | undefined,
  resourceLabel: { id: string; en: string }
): { id: string; en: string } {
  const detail = sanitizeServerErrorSnippet(serverError);
  if (status === 401) {
    return {
      id: `Sesi SSO perlu diperbarui (HTTP 401)${detail ? ` — ${detail}` : ''}. Silakan keluar lalu masuk kembali melalui Akun Galbay SSO untuk menyinkronkan ${resourceLabel.id} ke Cloudflare R2.`,
      en: `SSO session needs refresh (HTTP 401)${detail ? ` — ${detail}` : ''}. Please sign out and sign back in via Galbay SSO to sync ${resourceLabel.en} to Cloudflare R2.`,
    };
  }
  if (status === 404) {
    return {
      id: `Endpoint API Cloudflare R2 tidak ditemukan (HTTP 404). Pastikan Cloudflare Worker terbaru sudah di-deploy pada domain aktif.`,
      en: `Cloudflare R2 API endpoint not found (HTTP 404). Ensure the latest Cloudflare Worker is deployed on the active domain.`,
    };
  }
  if (status === 413) {
    return {
      id: `Ukuran ${resourceLabel.id} melebihi batas unggahan server (HTTP 413)${detail ? ` — ${detail}` : ''}. Kompres aset terlebih dahulu sebelum sinkronisasi.`,
      en: `${resourceLabel.en} payload exceeds server upload limit (HTTP 413)${detail ? ` — ${detail}` : ''}. Compress the asset before syncing.`,
    };
  }
  if (status === 503) {
    return {
      id: `Layanan bucket Cloudflare R2 belum aktif atau tidak tersedia (HTTP 503)${detail ? ` — ${detail}` : ''}.`,
      en: `Cloudflare R2 bucket service is not enabled or unavailable (HTTP 503)${detail ? ` — ${detail}` : ''}.`,
    };
  }
  if (typeof status === 'number' && status >= 400) {
    return {
      id: `Gagal menyinkronkan ${resourceLabel.id} ke Cloudflare R2 (HTTP ${status})${detail ? ` — ${detail}` : ''}.`,
      en: `Failed to sync ${resourceLabel.en} to Cloudflare R2 (HTTP ${status})${detail ? ` — ${detail}` : ''}.`,
    };
  }
  return {
    id: `Gagal menyinkronkan ${resourceLabel.id} ke Cloudflare R2${detail ? ` — ${detail}` : ' (gangguan jaringan atau server tidak merespons)'}.`,
    en: `Failed to sync ${resourceLabel.en} to Cloudflare R2${detail ? ` — ${detail}` : ' (network error or server did not respond)'}.`,
  };
}

export function getWorkspaceAssetUrl(asset: Pick<WorkspaceAssetItem, 'remoteUrl' | 'dataUrl'>): string {
  return asset.remoteUrl || asset.dataUrl || '';
}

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

export function getPreferredAssetCodec(): NextGenImageFormat {
  if (typeof window === 'undefined') return 'webp';
  try {
    const raw = window.localStorage.getItem(PREFERRED_CODEC_STORAGE_KEY);
    if (raw === 'webp' || raw === 'avif' || raw === 'jxl') return raw;
  } catch {
    // ignore storage errors
  }
  return 'webp';
}

export function setPreferredAssetCodec(codec: NextGenImageFormat): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFERRED_CODEC_STORAGE_KEY, codec);
  } catch {
    // ignore storage errors
  }
}

export interface AssetUploadResult {
  item: WorkspaceAssetItem;
  status: 'uploaded_new' | 'reused_identical_hash' | 'renamed_different_hash' | 'restored_from_trash';
  conflictingPath?: string;
  message: { id: string; en: string };
}

export interface BatchAssetCompressionReport {
  compressedCount: number;
  skippedCount: number;
  originalBytesTotal: number;
  compressedBytesTotal: number;
  savedBytesTotal: number;
  savedPercentTotal: number;
  targetCodec: NextGenImageFormat;
  updatedItems: WorkspaceAssetItem[];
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

export function replaceAssetExtensionForMime(
  fileName: string,
  actualMime: string
): { fileName: string; format: WorkspaceAssetFormat; mimeType: string } {
  const clean = sanitizeAssetFileName(fileName);
  const lastDot = clean.lastIndexOf('.');
  const baseName = lastDot > 0 ? clean.slice(0, lastDot) : clean;
  const lowerMime = (actualMime || '').toLowerCase();

  if (lowerMime.includes('avif')) {
    return { fileName: `${baseName}.avif`, format: 'avif', mimeType: 'image/avif' };
  }
  if (lowerMime.includes('jxl')) {
    return { fileName: `${baseName}.jxl`, format: 'jxl', mimeType: 'image/jxl' };
  }
  if (lowerMime.includes('webp')) {
    return { fileName: `${baseName}.webp`, format: 'webp', mimeType: 'image/webp' };
  }
  if (lowerMime.includes('jpeg') || lowerMime.includes('jpg')) {
    return { fileName: `${baseName}.jpg`, format: 'jpeg', mimeType: 'image/jpeg' };
  }
  if (lowerMime.includes('gif')) {
    return { fileName: `${baseName}.gif`, format: 'gif', mimeType: 'image/gif' };
  }
  if (lowerMime.includes('svg')) {
    return { fileName: `${baseName}.svg`, format: 'svg', mimeType: 'image/svg+xml' };
  }
  return { fileName: `${baseName}.png`, format: 'png', mimeType: 'image/png' };
}

export function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    return new TextEncoder().encode(dataUrl);
  }
  const base64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  return new Uint8Array(Buffer.from(base64, 'base64'));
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
      error: 'Ukuran berkas melebihi batas maksimal 10 MB per aset gambar.',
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

  // 6. Check JPEG XL magic bytes: FF 0A (codestream) or 00 00 00 0C 4A 58 4C 20 0D 0A 87 0A
  if (
    (bytes.byteLength >= 2 && bytes[0] === 0xff && bytes[1] === 0x0a) ||
    (bytes.byteLength >= 12 &&
      bytes[4] === 0x4a &&
      bytes[5] === 0x58 &&
      bytes[6] === 0x4c &&
      bytes[7] === 0x20)
  ) {
    return { valid: true, format: 'jxl', mimeType: 'image/jxl' };
  }

  // 7. Check SVG vector XML (must contain <svg and </svg> and pass strict script/event handler sanitization)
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
      'Format berkas tidak dikenali atau header biner tidak cocok dengan MIME type gambar (.png, .jpg, .webp, .avif, .jxl, .gif, .svg).',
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

function toRefRecord(a: WorkspaceAssetItem): RefCountedBlobRecord {
  return {
    id: a.id,
    ownerKey: a.ownerEmail || currentWorkspaceUserScope || 'local',
    fileName: a.fileName,
    sha256: a.sha256,
    localFileName: a.r2Key || a.remoteUrl || a.virtualPath,
    sizeBytes: a.sizeBytes,
    trashedAt: a.trashedAt || null,
    isShortcut: Boolean(a.isShortcut),
    shortcutTargetId: a.shortcutTargetId || null,
    shortcutTargetOwnerEmail: a.shortcutTargetOwnerEmail || null,
    shortcutTargetOwnerName: a.shortcutTargetOwnerName || null,
  };
}

export function hydrateWorkspaceAssetItems(allItems: WorkspaceAssetItem[]): WorkspaceAssetItem[] {
  const refRecords = allItems.map(toRefRecord);
  return allItems.map((item) => {
    const localRefCount = countPhysicalBlobReferences(refRecords, {
      sha256: item.sha256,
      localFileName: item.r2Key || item.remoteUrl || item.virtualPath,
    });
    const refCount =
      typeof item.refCount === 'number' && item.refCount > localRefCount
        ? item.refCount
        : Math.max(item.isShortcut ? 0 : 1, localRefCount);
    if (!item.isShortcut) {
      return { ...item, refCount };
    }
    // Preserve server-evaluated status if target belongs to another user (not in local store),
    // otherwise resolve live against all local items (active vs Recycle Bin vs deleted)
    const hasLocalTarget = Boolean(
      item.shortcutTargetId && allItems.some((other) => other.id === item.shortcutTargetId && !other.isShortcut)
    );
    const shortcutTargetStatus =
      item.storageBackend === 'r2' && item.shortcutTargetStatus && !hasLocalTarget
        ? item.shortcutTargetStatus
        : resolveShortcutTargetStatus(toRefRecord(item), refRecords);
    return {
      ...item,
      refCount,
      shortcutTargetStatus,
    };
  });
}

export function loadWorkspaceAssets(): WorkspaceAssetItem[] {
  return hydrateWorkspaceAssetItems(loadAllWorkspaceAssetsRaw()).filter((item) => !item.trashedAt);
}

export function loadTrashedWorkspaceAssets(): WorkspaceAssetItem[] {
  return loadAllWorkspaceAssetsRaw().filter((item) => Boolean(item.trashedAt));
}

export function countUncompressedLegacyAssets(items = loadWorkspaceAssets()): number {
  return items.filter(
    (a) =>
      !a.trashedAt &&
      (a.format === 'png' || a.format === 'jpeg') &&
      typeof a.compressedSavingsPercent !== 'number'
  ).length;
}

export function countLocalOnlyWorkspaceAssets(items = loadWorkspaceAssets()): number {
  return items.filter(
    (a) => !a.trashedAt && (a.storageBackend !== 'r2' || !a.remoteUrl) && Boolean(a.dataUrl)
  ).length;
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
      a.sha256 !== sha256 &&
      a.originalSha256 !== sha256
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
  originalSha256?: string;
  originalSizeBytes?: number;
  originalFormat?: string;
  compressedSavingsPercent?: number;
  codecLabel?: string;
}): Promise<AssetUploadResult> {
  const check = detectAndValidateImageBinary(params.fileName, params.mimeType, params.bytes);
  if (!check.valid || !check.format || !check.mimeType) {
    throw new Error(check.error || 'Berkas aset tidak valid.');
  }

  const sha256 = await computeSha256Hex(params.bytes);
  const rawSha = params.originalSha256 || sha256;
  const allItems = loadAllWorkspaceAssetsRaw();
  const activeItems = allItems.filter((a) => !a.trashedAt);

  // 1. Check if identical SHA-256 (either compressed or original raw hash) already exists in active assets
  const identicalActive = activeItems.find(
    (a) =>
      a.sha256 === sha256 ||
      a.sha256 === rawSha ||
      (Boolean(a.originalSha256) && (a.originalSha256 === sha256 || a.originalSha256 === rawSha))
  );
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
  const identicalTrashed = allItems.find(
    (a) =>
      Boolean(a.trashedAt) &&
      (a.sha256 === sha256 ||
        a.sha256 === rawSha ||
        (Boolean(a.originalSha256) && (a.originalSha256 === sha256 || a.originalSha256 === rawSha)))
  );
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

  const computedSavingsPercent =
    typeof params.compressedSavingsPercent === 'number'
      ? params.compressedSavingsPercent
      : typeof params.originalSizeBytes === 'number' &&
        params.originalSizeBytes > params.bytes.byteLength
      ? Math.max(0, Math.round((1 - params.bytes.byteLength / params.originalSizeBytes) * 100))
      : undefined;

  const entry: WorkspaceAssetItem = {
    id: `asset-${Date.now().toString(36)}-${sha256.slice(0, 6)}`,
    fileName: pathResolution.finalFileName,
    virtualPath: pathResolution.virtualPath,
    mimeType: check.mimeType,
    format: check.format,
    sizeBytes: params.bytes.byteLength,
    sha256,
    originalSha256: params.originalSha256,
    originalSizeBytes: params.originalSizeBytes,
    originalFormat: params.originalFormat,
    compressedSavingsPercent: computedSavingsPercent,
    codecLabel: params.codecLabel,
    dataUrl: params.dataUrl,
    storageBackend: 'local',
    width: params.width,
    height: params.height,
    uploadedAt: new Date().toISOString(),
  };

  saveAllWorkspaceAssetsRaw([entry, ...allItems]);

  const hasSavings =
    typeof params.originalSizeBytes === 'number' &&
    params.originalSizeBytes > entry.sizeBytes &&
    typeof computedSavingsPercent === 'number';
  const savingsInfoId = hasSavings
    ? ` (dikompresi dari ${formatStorageBytes(params.originalSizeBytes!)} → ${formatStorageBytes(
        entry.sizeBytes
      )}, hemat ${computedSavingsPercent}% · ${entry.format.toUpperCase()})`
    : ` (${formatStorageBytes(entry.sizeBytes)} · ${entry.format.toUpperCase()})`;
  const savingsInfoEn = hasSavings
    ? ` (compressed from ${formatStorageBytes(params.originalSizeBytes!)} → ${formatStorageBytes(
        entry.sizeBytes
      )}, saved ${computedSavingsPercent}% · ${entry.format.toUpperCase()})`
    : ` (${formatStorageBytes(entry.sizeBytes)} · ${entry.format.toUpperCase()})`;

  if (pathResolution.hadNameCollision) {
    return {
      item: entry,
      status: 'renamed_different_hash',
      conflictingPath: pathResolution.conflictingPath,
      message: {
        id: `Nama berkas sudah ada di ${pathResolution.conflictingPath} namun hash SHA-256 berbeda. Dikompresi & disimpan sebagai ${entry.virtualPath}${savingsInfoId}.`,
        en: `Filename already exists at ${pathResolution.conflictingPath} with a different SHA-256 hash. Compressed & saved as ${entry.virtualPath}${savingsInfoEn}.`,
      },
    };
  }

  return {
    item: entry,
    status: 'uploaded_new',
    message: {
      id: `Aset berhasil dikompresi & disimpan di ${entry.virtualPath}${savingsInfoId} · SHA-256: ${sha256.slice(0, 10)}….`,
      en: `Asset compressed & saved at ${entry.virtualPath}${savingsInfoEn} · SHA-256: ${sha256.slice(0, 10)}….`,
    },
  };
}

function mergeServerAssetIntoCache(
  serverItem: WorkspaceAssetItem,
  fallbackPreviewDataUrl?: string
): WorkspaceAssetItem {
  const cachedDataUrl =
    fallbackPreviewDataUrl && fallbackPreviewDataUrl.length <= MAX_LOCAL_PREVIEW_DATA_URL_CHARS
      ? fallbackPreviewDataUrl
      : serverItem.dataUrl || '';
  const mergedItem: WorkspaceAssetItem = {
    ...serverItem,
    dataUrl: cachedDataUrl,
    storageBackend: 'r2',
  };
  const existing = loadAllWorkspaceAssetsRaw();
  const filtered = existing.filter(
    (a) =>
      a.id !== mergedItem.id &&
      a.sha256 !== mergedItem.sha256 &&
      (!mergedItem.originalSha256 ||
        (a.originalSha256 !== mergedItem.originalSha256 && a.sha256 !== mergedItem.originalSha256))
  );
  saveAllWorkspaceAssetsRaw([mergedItem, ...filtered]);
  return mergedItem;
}

type R2AssetUploadOutcome =
  | { ok: true; result: AssetUploadResult }
  | { ok: false; status: number; error: string };

async function extractHttpErrorText(res: Response): Promise<string> {
  try {
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const body = (await res.json()) as { error?: string; message?: string; hint?: string };
      return sanitizeServerErrorSnippet(body.error || body.message || body.hint || res.statusText);
    }
    const text = await res.text();
    if (text && !text.trim().startsWith('<')) {
      return sanitizeServerErrorSnippet(text);
    }
  } catch {
    // ignore body parsing failure
  }
  return sanitizeServerErrorSnippet(res.statusText || '');
}

async function uploadCompressedAssetToR2(params: {
  fileName: string;
  mimeType: string;
  dataUrl: string;
  width?: number;
  height?: number;
  originalSha256?: string;
  originalSizeBytes?: number;
  originalFormat?: string;
  compressedSavingsPercent?: number;
  codecLabel?: string;
}): Promise<R2AssetUploadOutcome> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return { ok: false, status: 0, error: 'Fetch API tidak tersedia di lingkungan ini.' };
  }
  const targetCtx = activeAssetTargetDocContext;
  const requestBody = JSON.stringify({
    fileName: params.fileName,
    mimeType: params.mimeType,
    base64: params.dataUrl,
    width: params.width,
    height: params.height,
    originalSha256: params.originalSha256,
    originalSizeBytes: params.originalSizeBytes,
    originalFormat: params.originalFormat,
    compressedSavingsPercent: params.compressedSavingsPercent,
    codecLabel: params.codecLabel,
    targetDocumentId: targetCtx?.docId,
    shareToken: targetCtx?.shareToken,
  });

  try {
    let headers = await buildAssetAuthHeaders(true, false);
    if (targetCtx?.requireSsoForUpload && !headers.Authorization) {
      return {
        ok: false,
        status: 401,
        error:
          'Unggah gambar/media memerlukan login akun SSO Auth0 agar tersimpan aman di kuota pemilik berkas. Anda tetap dapat menyunting teks/isi sebagai tamu.',
      };
    }
    let res = await fetch('/api/assets', {
      method: 'POST',
      headers,
      body: requestBody,
    });

    // If token was stale (401), force-refresh the Auth0 access token and retry once
    if (res.status === 401 && assetAuthTokenProvider) {
      headers = await buildAssetAuthHeaders(true, true);
      if (headers.Authorization) {
        res = await fetch('/api/assets', {
          method: 'POST',
          headers,
          body: requestBody,
        });
      }
    }

    if (!res.ok) {
      const serverErr = await extractHttpErrorText(res);
      return { ok: false, status: res.status, error: serverErr };
    }

    const payload = (await res.json()) as {
      item?: WorkspaceAssetItem;
      status?: AssetUploadResult['status'];
      attributedToOwner?: boolean;
      storageOwnerName?: string;
    };
    if (!payload.item) {
      return { ok: false, status: res.status, error: 'Respons server tidak menyertakan metadata aset.' };
    }
    // Only merge into personal local asset cache when the asset belongs to the caller's own workspace
    const item = payload.attributedToOwner
      ? payload.item
      : mergeServerAssetIntoCache(payload.item, params.dataUrl);
    const status = payload.status || 'uploaded_new';
    const ownerQuotaSuffixId = payload.attributedToOwner
      ? ` · Kuota penyimpanan pemilik berkas (${payload.storageOwnerName || 'Pemilik'})`
      : '';
    const ownerQuotaSuffixEn = payload.attributedToOwner
      ? ` · Stored under document owner's quota (${payload.storageOwnerName || 'Owner'})`
      : '';
    const hasSavings =
      typeof item.originalSizeBytes === 'number' &&
      item.originalSizeBytes > item.sizeBytes &&
      typeof item.compressedSavingsPercent === 'number' &&
      item.compressedSavingsPercent > 0;
    const savingsInfoId = hasSavings
      ? ` (${formatStorageBytes(item.originalSizeBytes!)} → ${formatStorageBytes(
          item.sizeBytes
        )}, hemat ${item.compressedSavingsPercent}% · ${item.format.toUpperCase()})`
      : ` (${formatStorageBytes(item.sizeBytes)} · ${item.format.toUpperCase()})`;
    const savingsInfoEn = hasSavings
      ? ` (${formatStorageBytes(item.originalSizeBytes!)} → ${formatStorageBytes(
          item.sizeBytes
        )}, saved ${item.compressedSavingsPercent}% · ${item.format.toUpperCase()})`
      : ` (${formatStorageBytes(item.sizeBytes)} · ${item.format.toUpperCase()})`;

    if (status === 'reused_identical_hash') {
      return {
        ok: true,
        result: {
          item,
          status,
          message: {
            id: `Hash SHA-256 identik (${item.sha256.slice(0, 10)}…) sudah tersimpan di Cloudflare R2 (${item.virtualPath})${ownerQuotaSuffixId}. Memakai ulang objek R2 tanpa duplikasi.`,
            en: `Identical SHA-256 hash (${item.sha256.slice(0, 10)}…) already stored in Cloudflare R2 (${item.virtualPath})${ownerQuotaSuffixEn}. Reusing R2 object.`,
          },
        },
      };
    }
    if (status === 'restored_from_trash') {
      return {
        ok: true,
        result: {
          item,
          status,
          message: {
            id: `Aset identik di Recycle Bin Cloudflare R2 dipulihkan ke ${item.virtualPath}${ownerQuotaSuffixId}.`,
            en: `Identical asset in Cloudflare R2 Recycle Bin restored to ${item.virtualPath}${ownerQuotaSuffixEn}.`,
          },
        },
      };
    }
    return {
      ok: true,
      result: {
        item,
        status,
        message: {
          id: `Aset berhasil dikompresi & disimpan ke Cloudflare R2 (${item.virtualPath})${savingsInfoId}${ownerQuotaSuffixId} · SHA-256: ${item.sha256.slice(0, 10)}….`,
          en: `Asset compressed & uploaded to Cloudflare R2 (${item.virtualPath})${savingsInfoEn}${ownerQuotaSuffixEn} · SHA-256: ${item.sha256.slice(0, 10)}….`,
        },
      },
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: sanitizeServerErrorSnippet(err instanceof Error ? err.message : 'Network error'),
    };
  }
}

export async function syncWorkspaceAssetsFromServer(): Promise<{
  synced: boolean;
  count: number;
  totalBytes: number;
}> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return { synced: false, count: 0, totalBytes: 0 };
  }
  try {
    const headers = await buildAssetAuthHeaders(false);
    const res = await fetch('/api/assets', { headers });
    if (!res.ok) return { synced: false, count: 0, totalBytes: 0 };
    const payload = (await res.json()) as {
      assets?: WorkspaceAssetItem[];
      trashedAssets?: WorkspaceAssetItem[];
      totalBytes?: number;
    };
    const serverActive = Array.isArray(payload.assets) ? payload.assets : [];
    const serverTrashed = Array.isArray(payload.trashedAssets) ? payload.trashedAssets : [];
    const serverAll = [...serverActive, ...serverTrashed].map((item) => ({
      ...item,
      storageBackend: 'r2' as const,
    }));

    const existingLocal = loadAllWorkspaceAssetsRaw();
    const serverIds = new Set(serverAll.map((a) => a.id));
    const serverHashes = new Set(
      serverAll.flatMap((a) => [a.sha256, a.originalSha256].filter((h): h is string => Boolean(h)))
    );

    // Keep cached dataUrl on R2 items if previously cached & small, plus preserve local-only unsynced items
    const existingById = new Map(existingLocal.map((a) => [a.id, a]));
    const hydratedServer = serverAll.map((item) => {
      const prev = existingById.get(item.id);
      return prev?.dataUrl && prev.dataUrl.length <= MAX_LOCAL_PREVIEW_DATA_URL_CHARS
        ? { ...item, dataUrl: prev.dataUrl }
        : item;
    });

    const localOnlyUnsynced = existingLocal.filter(
      (a) =>
        (a.storageBackend !== 'r2' || !a.remoteUrl) &&
        !serverIds.has(a.id) &&
        !serverHashes.has(a.sha256) &&
        (!a.originalSha256 || !serverHashes.has(a.originalSha256))
    );

    saveAllWorkspaceAssetsRaw([...hydratedServer, ...localOnlyUnsynced]);
    return {
      synced: true,
      count: serverActive.length,
      totalBytes:
        typeof payload.totalBytes === 'number'
          ? payload.totalBytes
          : serverActive.reduce((acc, a) => acc + (a.sizeBytes || 0), 0),
    };
  } catch {
    return { synced: false, count: 0, totalBytes: 0 };
  }
}

export async function syncLocalAssetsToR2(): Promise<{
  syncedCount: number;
  failedCount: number;
  totalBytesSynced: number;
  lastErrorStatus?: number;
  lastErrorDetail?: string;
  message: { id: string; en: string };
}> {
  const localOnly = loadWorkspaceAssets().filter(
    (a) => (a.storageBackend !== 'r2' || !a.remoteUrl) && Boolean(a.dataUrl)
  );
  if (localOnly.length === 0) {
    return {
      syncedCount: 0,
      failedCount: 0,
      totalBytesSynced: 0,
      message: {
        id: 'Seluruh aset gambar Anda sudah tersinkron ke Cloudflare R2.',
        en: 'All your image assets are already synced to Cloudflare R2.',
      },
    };
  }

  let syncedCount = 0;
  let failedCount = 0;
  let totalBytesSynced = 0;
  let lastErrorStatus: number | undefined;
  let lastErrorDetail: string | undefined;

  for (const item of localOnly) {
    const outcome = await uploadCompressedAssetToR2({
      fileName: item.fileName,
      mimeType: item.mimeType,
      dataUrl: item.dataUrl,
      width: item.width,
      height: item.height,
      originalSha256: item.originalSha256 || item.sha256,
      originalSizeBytes: item.originalSizeBytes || item.sizeBytes,
      originalFormat: item.originalFormat || item.format.toUpperCase(),
      compressedSavingsPercent: item.compressedSavingsPercent,
      codecLabel: item.codecLabel,
    });
    if (outcome.ok) {
      syncedCount += 1;
      totalBytesSynced += outcome.result.item.sizeBytes || item.sizeBytes;
    } else {
      failedCount += 1;
      lastErrorStatus = outcome.status;
      lastErrorDetail = outcome.error;
    }
  }

  return {
    syncedCount,
    failedCount,
    totalBytesSynced,
    lastErrorStatus,
    lastErrorDetail,
    message:
      syncedCount > 0
        ? {
            id: `${syncedCount} aset gambar lokal berhasil disinkronkan ke bucket Cloudflare R2 (${formatStorageBytes(
              totalBytesSynced
            )})${
              failedCount > 0
                ? ` · ${failedCount} gagal${
                    lastErrorStatus ? ` (HTTP ${lastErrorStatus})` : ''
                  }${lastErrorDetail ? `: ${lastErrorDetail}` : ''}.`
                : '.'
            }`,
            en: `${syncedCount} local image asset(s) synced to Cloudflare R2 (${formatStorageBytes(
              totalBytesSynced
            )})${
              failedCount > 0
                ? ` · ${failedCount} failed${
                    lastErrorStatus ? ` (HTTP ${lastErrorStatus})` : ''
                  }${lastErrorDetail ? `: ${lastErrorDetail}` : ''}.`
                : '.'
            }`,
          }
        : formatR2SyncErrorMessage(lastErrorStatus, lastErrorDetail, {
            id: 'aset gambar',
            en: 'image assets',
          }),
  };
}

export async function addWorkspaceAssetFile(
  file: File,
  options?: {
    targetCodec?: NextGenImageFormat;
    autoCompress?: boolean;
  }
): Promise<AssetUploadResult> {
  const targetCtx = activeAssetTargetDocContext;
  if (targetCtx?.requireSsoForUpload) {
    const authHeaders = await buildAssetAuthHeaders(false, false);
    if (!authHeaders.Authorization) {
      throw new Error(
        'Unggah gambar/media memerlukan masuk akun SSO Auth0 agar tersimpan aman di kuota pemilik berkas. Anda tetap dapat menyunting teks/isi dokumen sebagai tamu.'
      );
    }
  }

  const arrayBuffer = await file.arrayBuffer();
  const rawBytes = new Uint8Array(arrayBuffer);

  // 1. Always run strict magic-bytes and polyglot security validation on the raw uploaded file first
  const rawCheck = detectAndValidateImageBinary(file.name, file.type || 'image/png', rawBytes);
  if (!rawCheck.valid || !rawCheck.format || !rawCheck.mimeType) {
    throw new Error(rawCheck.error || 'Berkas aset tidak valid.');
  }

  const rawSha256 = await computeSha256Hex(rawBytes);

  // 2. Check fast-path deduplication against rawSha256 ONLY if editing own workspace (never reuse collaborator's personal R2 cache for owner-attributed shared doc uploads)
  const allItems = targetCtx ? [] : loadAllWorkspaceAssetsRaw();
  const existingR2Active = allItems.find(
    (a) =>
      !a.trashedAt &&
      a.storageBackend === 'r2' &&
      Boolean(a.remoteUrl) &&
      (a.sha256 === rawSha256 || a.originalSha256 === rawSha256)
  );
  if (existingR2Active) {
    return {
      item: existingR2Active,
      status: 'reused_identical_hash',
      message: {
        id: `Hash SHA-256 berkas asli (${rawSha256.slice(0, 10)}…) sudah tersimpan di R2 (${existingR2Active.virtualPath}). Memakai ulang aset terkompresi tanpa duplikasi penyimpanan.`,
        en: `Original file SHA-256 hash (${rawSha256.slice(0, 10)}…) already stored in R2 (${existingR2Active.virtualPath}). Reusing existing compressed asset.`,
      },
    };
  }

  const shouldCompress =
    options?.autoCompress !== false &&
    rawCheck.format !== 'svg' &&
    rawCheck.format !== 'gif' &&
    typeof document !== 'undefined' &&
    typeof window !== 'undefined';

  const targetCodec: NextGenImageFormat = options?.targetCodec || getPreferredAssetCodec();

  if (shouldCompress) {
    try {
      const compressed = await compressUploadedImageFile(file, {
        targetFormat: targetCodec,
        quality: 0.82,
        maxDimension: 1280,
      });

      const compressedBytes = dataUrlToUint8Array(compressed.dataUrl);
      const renamed = replaceAssetExtensionForMime(file.name, compressed.actualMime);

      // Upload directly to Cloudflare R2 (/api/assets) first; fall back to localStorage cache if offline
      const r2Outcome = await uploadCompressedAssetToR2({
        fileName: renamed.fileName,
        mimeType: renamed.mimeType,
        dataUrl: compressed.dataUrl,
        width: compressed.width,
        height: compressed.height,
        originalSha256: rawSha256,
        originalSizeBytes: rawBytes.byteLength,
        originalFormat: rawCheck.format.toUpperCase(),
        compressedSavingsPercent: compressed.savedPercent,
        codecLabel: compressed.actualFormatLabel,
      });
      if (r2Outcome.ok) {
        return r2Outcome.result;
      }
      if (targetCtx && (r2Outcome.status === 401 || r2Outcome.status === 403)) {
        throw new Error(
          r2Outcome.error ||
            'Unggah gambar memerlukan login SSO Auth0 dan izin Editor pada dokumen ini.'
        );
      }

      return await addWorkspaceAssetFromBuffer({
        fileName: renamed.fileName,
        mimeType: renamed.mimeType,
        bytes: compressedBytes,
        dataUrl: compressed.dataUrl,
        width: compressed.width,
        height: compressed.height,
        originalSha256: rawSha256,
        originalSizeBytes: rawBytes.byteLength,
        originalFormat: rawCheck.format.toUpperCase(),
        compressedSavingsPercent: compressed.savedPercent,
        codecLabel: compressed.actualFormatLabel,
      });
    } catch (err) {
      if (targetCtx && err instanceof Error && /SSO|Editor|kuota|Forbidden|401|403/i.test(err.message)) {
        throw err;
      }
      // Fall back to raw validated buffer if canvas decoding fails in headless environment
    }
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas aset gambar.'));
    reader.readAsDataURL(file);
  });

  const r2RawOutcome = await uploadCompressedAssetToR2({
    fileName: file.name,
    mimeType: rawCheck.mimeType,
    dataUrl,
    originalSha256: rawSha256,
    originalSizeBytes: rawBytes.byteLength,
    originalFormat: rawCheck.format.toUpperCase(),
  });
  if (r2RawOutcome.ok) {
    return r2RawOutcome.result;
  }
  if (targetCtx && (r2RawOutcome.status === 401 || r2RawOutcome.status === 403)) {
    throw new Error(
      r2RawOutcome.error ||
        'Unggah gambar memerlukan login SSO Auth0 dan izin Editor pada dokumen ini.'
    );
  }

  return addWorkspaceAssetFromBuffer({
    fileName: file.name,
    mimeType: rawCheck.mimeType,
    bytes: rawBytes,
    dataUrl,
    originalSha256: rawSha256,
  });
}

/**
 * Retroactively compresses all unoptimized PNG/JPEG assets currently stored in /assets
 * into the selected Next-Gen codec (WebP / AVIF / JPEG XL), updating their virtualPath
 * extension (.webp / .avif) and recording originalSizeBytes & compressedSavingsPercent.
 */
export async function compressExistingWorkspaceAssets(
  targetCodec: NextGenImageFormat = getPreferredAssetCodec()
): Promise<BatchAssetCompressionReport> {
  const allItems = loadAllWorkspaceAssetsRaw();
  let compressedCount = 0;
  let skippedCount = 0;
  let originalBytesTotal = 0;
  let compressedBytesTotal = 0;

  const updatedAll: WorkspaceAssetItem[] = [];

  for (const item of allItems) {
    const isCandidate =
      !item.trashedAt &&
      (item.format === 'png' || item.format === 'jpeg') &&
      typeof item.compressedSavingsPercent !== 'number';

    if (!isCandidate) {
      skippedCount += 1;
      updatedAll.push(item);
      continue;
    }

    const origBytes = item.originalSizeBytes || item.sizeBytes;
    const origSha = item.originalSha256 || item.sha256;
    const origFormat = item.originalFormat || item.format.toUpperCase();

    if (typeof document !== 'undefined' && typeof window !== 'undefined') {
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new window.Image();
          el.crossOrigin = 'anonymous';
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Failed to decode legacy asset image'));
          el.src = getWorkspaceAssetUrl(item);
        });

        const maxDim = 1280;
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
        if (!ctx) throw new Error('No 2D canvas context');
        ctx.drawImage(img, 0, 0, width, height);

        let stepQuality = 0.82;
        let encoded = encodeCanvasWithNextGenFallback(canvas, targetCodec, stepQuality);
        let estBytes = estimateDataUrlByteSize(encoded.dataUrl);

        while (estBytes > MAX_COMPRESSED_DATA_URL_BYTES && stepQuality > 0.45) {
          stepQuality = Number((stepQuality - 0.12).toFixed(2));
          encoded = encodeCanvasWithNextGenFallback(canvas, targetCodec, stepQuality);
          estBytes = estimateDataUrlByteSize(encoded.dataUrl);
        }

        const newBytes = dataUrlToUint8Array(encoded.dataUrl);
        const newSha = await computeSha256Hex(newBytes);
        const renamed = replaceAssetExtensionForMime(item.fileName, encoded.actualMime);
        const pathRes = resolveUniqueAssetVirtualPath(
          renamed.fileName,
          newSha,
          updatedAll.filter((a) => !a.trashedAt && a.id !== item.id)
        );

        const savedBytes = Math.max(0, origBytes - newBytes.byteLength);
        const savedPercent =
          origBytes > 0
            ? Math.max(1, Math.min(99, Math.round((savedBytes / origBytes) * 100)))
            : 0;

        const codecLabel = describeMimeFormatLabel(encoded.actualMime, targetCodec);
        originalBytesTotal += origBytes;
        compressedBytesTotal += newBytes.byteLength;
        compressedCount += 1;

        // Also upload the newly compressed asset to R2 when online
        let nextItem: WorkspaceAssetItem = {
          ...item,
          fileName: pathRes.finalFileName,
          virtualPath: pathRes.virtualPath,
          mimeType: renamed.mimeType,
          format: renamed.format,
          sizeBytes: newBytes.byteLength,
          sha256: newSha,
          originalSha256: origSha,
          originalSizeBytes: origBytes,
          originalFormat: origFormat,
          compressedSavingsPercent: savedPercent,
          codecLabel,
          dataUrl: encoded.dataUrl,
          width,
          height,
        };

        const r2Outcome = await uploadCompressedAssetToR2({
          fileName: pathRes.finalFileName,
          mimeType: renamed.mimeType,
          dataUrl: encoded.dataUrl,
          width,
          height,
          originalSha256: origSha,
          originalSizeBytes: origBytes,
          originalFormat: origFormat,
          compressedSavingsPercent: savedPercent,
          codecLabel,
        });
        if (r2Outcome.ok) {
          // If the old uncompressed item was on R2 under a different ID, purge the old heavy object
          if (item.storageBackend === 'r2' && item.id !== r2Outcome.result.item.id) {
            void buildAssetAuthHeaders(false).then((headers) =>
              fetch(`/api/assets/${encodeURIComponent(item.id)}?permanent=true`, {
                method: 'DELETE',
                headers,
              }).catch(() => undefined)
            );
          }
          nextItem = r2Outcome.result.item;
        }

        updatedAll.push(nextItem);
        continue;
      } catch {
        // If canvas is unavailable or fails, fall through
      }
    }

    skippedCount += 1;
    updatedAll.push(item);
  }

  if (compressedCount > 0) {
    saveAllWorkspaceAssetsRaw(updatedAll);
  }

  const savedBytesTotal = Math.max(0, originalBytesTotal - compressedBytesTotal);
  const savedPercentTotal =
    originalBytesTotal > 0
      ? Math.max(0, Math.min(99, Math.round((savedBytesTotal / originalBytesTotal) * 100)))
      : 0;

  const message =
    compressedCount > 0
      ? {
          id: `${compressedCount} aset PNG/JPEG lama berhasil dikompresi ke ${targetCodec.toUpperCase()} (${formatStorageBytes(
            originalBytesTotal
          )} → ${formatStorageBytes(compressedBytesTotal)}, hemat ${savedPercentTotal}%).`,
          en: `${compressedCount} legacy PNG/JPEG asset(s) compressed to ${targetCodec.toUpperCase()} (${formatStorageBytes(
            originalBytesTotal
          )} → ${formatStorageBytes(compressedBytesTotal)}, saved ${savedPercentTotal}%).`,
        }
      : {
          id: 'Seluruh aset gambar di Galeri Aset sudah dalam format terkompresi Next-Gen.',
          en: 'All image assets in the gallery are already compressed in Next-Gen format.',
        };

  return {
    compressedCount,
    skippedCount,
    originalBytesTotal,
    compressedBytesTotal,
    savedBytesTotal,
    savedPercentTotal,
    targetCodec,
    updatedItems: updatedAll.filter((a) => !a.trashedAt),
    message,
  };
}

/**
 * Soft-deletes an asset by moving it to the Recycle Bin (14-day retention).
 */
export function trashWorkspaceAsset(id: string): WorkspaceAssetItem[] {
  const now = new Date().toISOString();
  const current = loadAllWorkspaceAssetsRaw();
  const target = current.find((item) => item.id === id);
  const updated = current.map((item) =>
    item.id === id ? { ...item, trashedAt: now } : item
  );
  saveAllWorkspaceAssetsRaw(updated);
  if (target?.storageBackend === 'r2' && typeof fetch !== 'undefined') {
    void buildAssetAuthHeaders(false).then((headers) =>
      fetch(`/api/assets/${encodeURIComponent(id)}`, { method: 'DELETE', headers }).catch(
        () => undefined
      )
    );
  }
  return updated.filter((item) => !item.trashedAt);
}

/**
 * Restores a soft-deleted asset from the Recycle Bin.
 */
export function restoreWorkspaceAsset(id: string): WorkspaceAssetItem[] {
  const current = loadAllWorkspaceAssetsRaw();
  const target = current.find((item) => item.id === id);
  const updated = current.map((item) =>
    item.id === id ? { ...item, trashedAt: undefined } : item
  );
  saveAllWorkspaceAssetsRaw(updated);
  if (target?.storageBackend === 'r2' && typeof fetch !== 'undefined') {
    void buildAssetAuthHeaders(false).then((headers) =>
      fetch(`/api/assets/${encodeURIComponent(id)}/restore`, { method: 'POST', headers }).catch(
        () => undefined
      )
    );
  }
  return updated.filter((item) => Boolean(item.trashedAt));
}

/**
 * Permanently deletes an asset from the Recycle Bin.
 */
export function deleteWorkspaceAssetPermanently(id: string): WorkspaceAssetItem[] {
  const current = loadAllWorkspaceAssetsRaw();
  const target = current.find((item) => item.id === id);
  const updated = current.filter((item) => item.id !== id);
  saveAllWorkspaceAssetsRaw(updated);
  if (target?.storageBackend === 'r2' && typeof fetch !== 'undefined') {
    void buildAssetAuthHeaders(false).then((headers) =>
      fetch(`/api/assets/${encodeURIComponent(id)}?permanent=true`, {
        method: 'DELETE',
        headers,
      }).catch(() => undefined)
    );
  }
  return updated.filter((item) => Boolean(item.trashedAt));
}

/**
 * Permanently purges all trashed assets in the Recycle Bin.
 */
export function emptyTrashedWorkspaceAssets(): void {
  const current = loadAllWorkspaceAssetsRaw();
  const trashedR2 = current.filter((item) => Boolean(item.trashedAt) && item.storageBackend === 'r2');
  const activeOnly = current.filter((item) => !item.trashedAt);
  saveAllWorkspaceAssetsRaw(activeOnly);
  if (trashedR2.length > 0 && typeof fetch !== 'undefined') {
    void buildAssetAuthHeaders(false).then((headers) => {
      for (const item of trashedR2) {
        void fetch(`/api/assets/${encodeURIComponent(item.id)}?permanent=true`, {
          method: 'DELETE',
          headers,
        }).catch(() => undefined);
      }
    });
  }
}

export interface SharedAssetActionInput {
  assetId?: string;
  fileName: string;
  mimeType: string;
  format?: WorkspaceAssetFormat;
  sizeBytes: number;
  sha256: string;
  remoteUrl?: string;
  dataUrl?: string;
  r2Key?: string;
  ownerEmail?: string;
  ownerName?: string;
}

/**
 * Copy a shared asset into the current user's own /assets workspace.
 * - Counts toward the copier's personal storage quota (new ownership record)
 * - Points to the exact same physical R2 blob via SHA-256 (0 duplicate physical bytes, increments refCount)
 */
export async function copyAssetToWorkspace(
  source: SharedAssetActionInput
): Promise<AssetUploadResult> {
  if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
    try {
      const headers = await buildAssetAuthHeaders(true);
      const res = await fetch('/api/assets/copy-to-workspace', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          sourceAssetId: source.assetId,
          fileName: source.fileName,
          mimeType: source.mimeType,
          format: source.format,
          sizeBytes: source.sizeBytes,
          sha256: source.sha256,
          remoteUrl: source.remoteUrl,
          base64: source.dataUrl,
          sourceOwnerEmail: source.ownerEmail,
          sourceOwnerName: source.ownerName,
        }),
      });
      if (res.ok) {
        const payload = (await res.json()) as {
          item?: WorkspaceAssetItem;
          status?: AssetUploadResult['status'];
          refCount?: number;
        };
        if (payload.item) {
          const merged = mergeServerAssetIntoCache(
            {
              ...payload.item,
              refCount: payload.refCount ?? payload.item.refCount ?? 2,
            },
            source.dataUrl
          );
          return {
            item: merged,
            status: payload.status || 'reused_identical_hash',
            message: {
              id: `Disalin ke /assets (${merged.virtualPath}). Terhitung di kuota Anda dengan 1 blob fisik R2 bersama (SHA-256: ${merged.sha256.slice(0, 10)}…, ${merged.refCount ?? 2} referensi).`,
              en: `Copied to /assets (${merged.virtualPath}). Counts toward your quota while sharing 1 physical R2 blob (SHA-256: ${merged.sha256.slice(0, 10)}…, ${merged.refCount ?? 2} refs).`,
            },
          };
        }
      }
    } catch {
      // Fallback to local cache when offline
    }
  }

  const allItems = loadAllWorkspaceAssetsRaw();
  const activeItems = allItems.filter((a) => !a.trashedAt);
  const existingCopy = activeItems.find(
    (a) => !a.isShortcut && a.sha256 === source.sha256 && a.copiedFromAssetId === source.assetId
  );
  if (existingCopy) {
    return {
      item: existingCopy,
      status: 'reused_identical_hash',
      message: {
        id: `Salinan aset identik sudah tersedia di ${existingCopy.virtualPath} (1 blob fisik R2).`,
        en: `An identical copy already exists at ${existingCopy.virtualPath} (1 physical R2 blob).`,
      },
    };
  }

  const cleanFileName = sanitizeAssetFileName(source.fileName);
  const pathRes = resolveUniqueAssetVirtualPath(cleanFileName, source.sha256, activeItems);
  const inferredFormat: WorkspaceAssetFormat =
    source.format ||
    (source.fileName.toLowerCase().endsWith('.ris')
      ? 'ris'
      : source.fileName.toLowerCase().endsWith('.bib')
      ? 'bib'
      : replaceAssetExtensionForMime(source.fileName, source.mimeType).format);

  const entry: WorkspaceAssetItem = {
    id: `ast_copy_${Date.now().toString(36)}_${source.sha256.slice(0, 6)}`,
    fileName: pathRes.finalFileName,
    virtualPath: pathRes.virtualPath,
    mimeType: source.mimeType || 'application/octet-stream',
    format: inferredFormat,
    sizeBytes: source.sizeBytes,
    sha256: source.sha256,
    dataUrl: source.dataUrl || '',
    remoteUrl: source.remoteUrl,
    r2Key: source.r2Key,
    storageBackend: source.remoteUrl ? 'r2' : 'local',
    uploadedAt: new Date().toISOString(),
    copiedFromAssetId: source.assetId,
    copiedFromOwnerEmail: source.ownerEmail,
    refCount: 2,
  };
  saveAllWorkspaceAssetsRaw([entry, ...allItems]);
  return {
    item: entry,
    status: 'uploaded_new',
    message: {
      id: `Disalin ke ruang kerja Anda di ${entry.virtualPath} (1 blob fisik R2 bersama · aman meski pemilik asli menghapusnya).`,
      en: `Copied to your workspace at ${entry.virtualPath} (shared 1 physical R2 blob · safe even if original owner deletes it).`,
    },
  };
}

/**
 * Create a lightweight symlink-style shortcut in /assets referencing the owner's source file.
 * - Consumes 0 bytes of personal quota and does NOT increment physical R2 refCount
 * - Tracks live status: active / in_recycle_bin / deleted
 */
export async function createAssetShortcut(
  source: SharedAssetActionInput
): Promise<AssetUploadResult> {
  if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
    try {
      const headers = await buildAssetAuthHeaders(true);
      const res = await fetch('/api/assets/create-shortcut', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          targetAssetId: source.assetId,
          fileName: source.fileName,
          mimeType: source.mimeType,
          format: source.format,
          sha256: source.sha256,
          remoteUrl: source.remoteUrl,
          targetOwnerEmail: source.ownerEmail,
          targetOwnerName: source.ownerName,
        }),
      });
      if (res.ok) {
        const payload = (await res.json()) as { item?: WorkspaceAssetItem };
        if (payload.item) {
          const all = loadAllWorkspaceAssetsRaw().filter((a) => a.id !== payload.item!.id);
          const merged: WorkspaceAssetItem = {
            ...payload.item,
            dataUrl: source.dataUrl || payload.item.dataUrl || '',
            storageBackend: 'r2',
            isShortcut: true,
          };
          saveAllWorkspaceAssetsRaw([merged, ...all]);
          return {
            item: merged,
            status: 'uploaded_new',
            message: {
              id: `Pintasan dibuat di ${merged.virtualPath} (0 byte kuota · bergantung pada berkas sumber milik ${source.ownerName || source.ownerEmail || 'pemilik'}).`,
              en: `Shortcut created at ${merged.virtualPath} (0 bytes quota · depends on source file owned by ${source.ownerName || source.ownerEmail || 'owner'}).`,
            },
          };
        }
      }
    } catch {
      // Fallback to local cache when offline
    }
  }

  const allItems = loadAllWorkspaceAssetsRaw();
  const activeItems = allItems.filter((a) => !a.trashedAt);
  const existingShortcut = activeItems.find(
    (a) => a.isShortcut && a.shortcutTargetId && a.shortcutTargetId === source.assetId
  );
  if (existingShortcut) {
    return {
      item: existingShortcut,
      status: 'reused_identical_hash',
      message: {
        id: `Pintasan untuk berkas ini sudah ada di ${existingShortcut.virtualPath}.`,
        en: `A shortcut for this file already exists at ${existingShortcut.virtualPath}.`,
      },
    };
  }

  const cleanFileName = sanitizeAssetFileName(source.fileName);
  const shortcutFileName = cleanFileName.startsWith('shortcut-')
    ? cleanFileName
    : `shortcut-${cleanFileName}`;
  const pathRes = resolveUniqueAssetVirtualPath(shortcutFileName, source.sha256, activeItems);
  const inferredFormat: WorkspaceAssetFormat =
    source.format ||
    (source.fileName.toLowerCase().endsWith('.ris')
      ? 'ris'
      : source.fileName.toLowerCase().endsWith('.bib')
      ? 'bib'
      : replaceAssetExtensionForMime(source.fileName, source.mimeType).format);

  const entry: WorkspaceAssetItem = {
    id: `ast_link_${Date.now().toString(36)}_${source.sha256.slice(0, 6)}`,
    fileName: pathRes.finalFileName,
    virtualPath: pathRes.virtualPath,
    mimeType: source.mimeType || 'application/octet-stream',
    format: inferredFormat,
    sizeBytes: 0,
    sha256: source.sha256,
    dataUrl: source.dataUrl || '',
    remoteUrl: source.remoteUrl,
    storageBackend: source.remoteUrl ? 'r2' : 'local',
    uploadedAt: new Date().toISOString(),
    isShortcut: true,
    shortcutTargetId: source.assetId || `target-${source.sha256.slice(0, 10)}`,
    shortcutTargetOwnerEmail: source.ownerEmail,
    shortcutTargetOwnerName: source.ownerName,
    shortcutTargetStatus: 'active',
  };
  saveAllWorkspaceAssetsRaw([entry, ...allItems]);
  return {
    item: entry,
    status: 'uploaded_new',
    message: {
      id: `Pintasan dibuat di ${entry.virtualPath} (0 byte kuota · symlink ke berkas milik ${source.ownerName || source.ownerEmail || 'pemilik'}).`,
      en: `Shortcut created at ${entry.virtualPath} (0 bytes quota · symlink to ${source.ownerName || source.ownerEmail || 'owner'}).`,
    },
  };
}

/**
 * Save a citation dataset (.ris or .bib) into /assets with SHA-256 deduplication & R2 ref-counting.
 */
export async function uploadCitationAssetToWorkspace(params: {
  fileName: string;
  format: 'ris' | 'bib';
  content: string;
}): Promise<AssetUploadResult> {
  const bytes = new TextEncoder().encode(params.content);
  const sha256 = await computeSha256Hex(bytes);
  const mimeType =
    params.format === 'ris' ? 'application/x-research-info-systems' : 'application/x-bibtex';
  const cleanName = sanitizeAssetFileName(
    params.fileName.endsWith(`.${params.format}`)
      ? params.fileName
      : `${params.fileName}.${params.format}`
  );
  const b64 =
    typeof btoa === 'function'
      ? btoa(unescape(encodeURIComponent(params.content)))
      : Buffer.from(params.content, 'utf8').toString('base64');
  const dataUrl = `data:${mimeType};base64,${b64}`;

  if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
    try {
      const headers = await buildAssetAuthHeaders(true);
      const res = await fetch('/api/assets', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          fileName: cleanName,
          mimeType,
          base64: dataUrl,
          originalSha256: sha256,
          originalSizeBytes: bytes.byteLength,
          originalFormat: params.format.toUpperCase(),
        }),
      });
      if (res.ok) {
        const payload = (await res.json()) as {
          item?: WorkspaceAssetItem;
          status?: AssetUploadResult['status'];
        };
        if (payload.item) {
          const merged = mergeServerAssetIntoCache(payload.item, dataUrl);
          return {
            item: merged,
            status: payload.status || 'uploaded_new',
            message: {
              id: `Dataset sitasi ${merged.virtualPath} tersimpan di R2 (SHA-256: ${merged.sha256.slice(0, 10)}…).`,
              en: `Citation dataset ${merged.virtualPath} saved to R2 (SHA-256: ${merged.sha256.slice(0, 10)}…).`,
            },
          };
        }
      }
    } catch {
      // fallback to local storage
    }
  }

  const allItems = loadAllWorkspaceAssetsRaw();
  const activeItems = allItems.filter((a) => !a.trashedAt);
  const existing = activeItems.find((a) => !a.isShortcut && a.sha256 === sha256);
  if (existing) {
    return {
      item: existing,
      status: 'reused_identical_hash',
      message: {
        id: `Dataset sitasi identik (SHA-256: ${sha256.slice(0, 10)}…) sudah ada di ${existing.virtualPath}.`,
        en: `Identical citation dataset (SHA-256: ${sha256.slice(0, 10)}…) already exists at ${existing.virtualPath}.`,
      },
    };
  }
  const pathRes = resolveUniqueAssetVirtualPath(cleanName, sha256, activeItems);
  const entry: WorkspaceAssetItem = {
    id: `ast_cite_${Date.now().toString(36)}_${sha256.slice(0, 6)}`,
    fileName: pathRes.finalFileName,
    virtualPath: pathRes.virtualPath,
    mimeType,
    format: params.format,
    sizeBytes: bytes.byteLength,
    sha256,
    dataUrl,
    storageBackend: 'local',
    uploadedAt: new Date().toISOString(),
    refCount: 1,
  };
  saveAllWorkspaceAssetsRaw([entry, ...allItems]);
  return {
    item: entry,
    status: 'uploaded_new',
    message: {
      id: `Dataset sitasi disimpan di ${entry.virtualPath} (SHA-256: ${sha256.slice(0, 10)}…).`,
      en: `Citation dataset saved at ${entry.virtualPath} (SHA-256: ${sha256.slice(0, 10)}…).`,
    },
  };
}

