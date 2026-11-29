/**
 * Shared Custom Font Manager for VZ Desk (all 17 apps).
 * Stores validated user-uploaded .woff2 / .ttf / .otf fonts in a shared user folder,
 * deduplicates via SHA-256 hash (/fonts/$FILENAME), moves deleted fonts to Recycle Bin first,
 * and dynamically registers active fonts into document.fonts via FontFace API.
 */
import type { UserCustomFont } from '../types/desk';
import {
  computeSha256Hex,
  formatR2SyncErrorMessage,
  normalizeWorkspaceUserScope,
  sanitizeAssetFileName,
  sanitizeServerErrorSnippet,
} from './workspaceAssets';

const STORAGE_KEY = 'vz_desk_shared_custom_fonts_v1';
export const MAX_CUSTOM_FONT_BYTES = 1.5 * 1024 * 1024; // 1.5 MB max font file
export const MAX_CUSTOM_FONTS_PER_USER = 16;

let currentCustomFontUserScope = 'default';
let customFontAuthTokenProvider: ((forceRefresh?: boolean) => Promise<string | null>) | null = null;

export function setCustomFontAuthTokenProvider(
  provider: ((forceRefresh?: boolean) => Promise<string | null>) | null
): void {
  customFontAuthTokenProvider = provider;
}

async function buildFontAuthHeaders(
  json = false,
  forceRefresh = false
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (json) headers['Content-Type'] = 'application/json';
  if (customFontAuthTokenProvider) {
    try {
      const token = await customFontAuthTokenProvider(forceRefresh);
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      // ignore token errors; fallback to local cache
    }
  }
  return headers;
}

export function getCustomFontUrl(font: Pick<UserCustomFont, 'remoteUrl' | 'dataUrl'>): string {
  return font.remoteUrl || font.dataUrl || '';
}

export function setCustomFontUserScope(userScope?: string | null): string {
  currentCustomFontUserScope = normalizeWorkspaceUserScope(userScope);
  return currentCustomFontUserScope;
}

export function getCustomFontStorageKey(userScope = currentCustomFontUserScope): string {
  const scope = normalizeWorkspaceUserScope(userScope);
  return scope === 'default' ? STORAGE_KEY : `${STORAGE_KEY}:${scope}`;
}

export interface CustomFontUploadResult {
  font: UserCustomFont;
  status: 'uploaded_new' | 'reused_identical_hash' | 'renamed_different_hash' | 'restored_from_trash';
  conflictingPath?: string;
  message: { id: string; en: string };
}

export const BUILTIN_DESK_FONTS: { id: string; label: string; cssFamily: string }[] = [
  { id: 'sans', label: 'Inter / Sans', cssFamily: "'Inter', system-ui, sans-serif" },
  { id: 'jakarta', label: 'Plus Jakarta Sans', cssFamily: "'Plus Jakarta Sans', system-ui, sans-serif" },
  { id: 'serif', label: 'Georgia / Serif', cssFamily: "Georgia, 'Times New Roman', serif" },
  { id: 'times', label: 'Times New Roman', cssFamily: "'Times New Roman', Times, serif" },
  { id: 'arial', label: 'Arial / Helvetica', cssFamily: "Arial, Helvetica, sans-serif" },
  { id: 'mono', label: 'JetBrains / Mono', cssFamily: "'JetBrains Mono', ui-monospace, monospace" },
  { id: 'garamond', label: 'EB Garamond / Klasik', cssFamily: "'EB Garamond', Garamond, 'Baskerville', serif" },
  { id: 'merriweather', label: 'Merriweather / Jurnal', cssFamily: "'Merriweather', 'Cambria', Georgia, serif" },
  { id: 'lora', label: 'Lora / Editorial', cssFamily: "'Lora', 'Palatino Linotype', Palatino, serif" },
  { id: 'playfair', label: 'Playfair Display / Tajuk', cssFamily: "'Playfair Display', 'Didot', Georgia, serif" },
  { id: 'calibri', label: 'Calibri / Carlito', cssFamily: "Calibri, 'Carlito', 'Segoe UI', sans-serif" },
  { id: 'trebuchet', label: 'Trebuchet MS / Humanis', cssFamily: "'Trebuchet MS', 'Lucida Sans Unicode', sans-serif" },
  { id: 'verdana', label: 'Verdana / Layar Lebar', cssFamily: "Verdana, Geneva, sans-serif" },
  { id: 'tahoma', label: 'Tahoma / Padat', cssFamily: "Tahoma, Geneva, sans-serif" },
  { id: 'palatino', label: 'Book Antiqua / Palatino', cssFamily: "'Palatino Linotype', 'Book Antiqua', Palatino, serif" },
  { id: 'courier', label: 'Courier New / Naskah', cssFamily: "'Courier New', Courier, monospace" },
  { id: 'cursive', label: 'Segoe Script / Tulis Tangan', cssFamily: "'Segoe Script', 'Bradley Hand', 'Comic Sans MS', cursive" },
  { id: 'noto_multilang', label: 'Noto Sans / Multi-Aksara', cssFamily: "'Noto Sans', 'Noto Sans Arabic', 'Noto Sans JP', 'Noto Sans SC', system-ui, sans-serif" },
];

export function loadAllUserCustomFontsRaw(): UserCustomFont[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getCustomFontStorageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function loadUserCustomFonts(): UserCustomFont[] {
  return loadAllUserCustomFontsRaw().filter((f) => !f.trashedAt);
}

export const loadCustomFonts = loadUserCustomFonts;

export function loadTrashedUserCustomFonts(): UserCustomFont[] {
  return loadAllUserCustomFontsRaw().filter((f) => Boolean(f.trashedAt));
}

export function countLocalOnlyCustomFonts(fonts = loadUserCustomFonts()): number {
  return fonts.filter(
    (f) => !f.trashedAt && (f.storageBackend !== 'r2' || !f.remoteUrl) && Boolean(f.dataUrl)
  ).length;
}

export function saveAllUserCustomFontsRaw(fonts: UserCustomFont[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      getCustomFontStorageKey(),
      JSON.stringify(fonts.slice(0, MAX_CUSTOM_FONTS_PER_USER * 2))
    );
    window.dispatchEvent(new CustomEvent('vz:custom-fonts-updated'));
  } catch {
    // quota fallback
  }
}

export function saveUserCustomFonts(fonts: UserCustomFont[]): void {
  const trashed = loadTrashedUserCustomFonts();
  saveAllUserCustomFontsRaw([...fonts.slice(0, MAX_CUSTOM_FONTS_PER_USER), ...trashed]);
}

export function validateCustomFontFile(
  file: { name: string; size: number },
  bytes?: Uint8Array
): {
  valid: boolean;
  format?: 'woff2' | 'ttf' | 'otf';
  error?: string;
} {
  const lower = String(file.name || '').trim().toLowerCase();
  if (/\.(php\d*|exe|sh|bat|js|html|htm|svg)(\.|$)/i.test(lower)) {
    return {
      valid: false,
      error: 'Berkas font ditolak: terdeteksi ekstensi ganda atau skrip berbahaya.',
    };
  }
  const ext = lower.endsWith('.woff2')
    ? 'woff2'
    : lower.endsWith('.ttf')
    ? 'ttf'
    : lower.endsWith('.otf')
    ? 'otf'
    : null;
  if (!ext) {
    return { valid: false, error: 'Hanya berkas font .woff2, .ttf, atau .otf yang didukung.' };
  }
  if (!file.size || file.size <= 0) {
    return { valid: false, error: 'Berkas font kosong.' };
  }
  if (file.size > MAX_CUSTOM_FONT_BYTES) {
    return { valid: false, error: 'Ukuran font melebihi batas 1,5 MB.' };
  }

  // Optional magic-byte verification when binary buffer is provided
  if (bytes && bytes.byteLength >= 4) {
    const sig = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
    const isWoff2 = sig === 'wOF2';
    const isOtf = sig === 'OTTO';
    const isTtf =
      (bytes[0] === 0x00 && bytes[1] === 0x01 && bytes[2] === 0x00 && bytes[3] === 0x00) ||
      sig === 'true' ||
      sig === 'typ1';

    const headText = new TextDecoder('utf-8', { fatal: false }).decode(
      bytes.subarray(0, Math.min(bytes.byteLength, 1024))
    );
    if (/(<\?php|<script\b|<!DOCTYPE\s+html|<html\b)/i.test(headText)) {
      return {
        valid: false,
        error: 'Berkas font ditolak: terdeteksi payload skrip atau HTML di dalam biner font.',
      };
    }

    if (!isWoff2 && !isOtf && !isTtf) {
      return {
        valid: false,
        error: 'Header biner berkas tidak cocok dengan tanda tangan font WOFF2, TTF, atau OTF.',
      };
    }
  }

  return { valid: true, format: ext };
}

export async function registerCustomFontFace(font: UserCustomFont): Promise<boolean> {
  if (typeof window === 'undefined' || typeof FontFace === 'undefined') return false;
  const safeName = font.familyName.replace(/["'\\]/g, '');
  const primarySrc = getCustomFontUrl(font);
  if (!primarySrc) return false;
  try {
    const face = new FontFace(safeName, `url(${primarySrc})`);
    const loaded = await face.load();
    document.fonts.add(loaded);
    return true;
  } catch {
    // Offline fallback to cached base64 dataUrl if remoteUrl failed
    if (font.remoteUrl && font.dataUrl && font.dataUrl !== primarySrc) {
      try {
        const fallbackFace = new FontFace(safeName, `url(${font.dataUrl})`);
        const loaded = await fallbackFace.load();
        document.fonts.add(loaded);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}

export async function hydrateAllCustomFonts(): Promise<UserCustomFont[]> {
  const fonts = loadUserCustomFonts();
  for (const font of fonts) {
    await registerCustomFontFace(font);
  }
  return fonts;
}

export async function addUserCustomFontFromBuffer(params: {
  fileName: string;
  bytes: Uint8Array;
  dataUrl: string;
}): Promise<CustomFontUploadResult> {
  const check = validateCustomFontFile(
    { name: params.fileName, size: params.bytes.byteLength },
    params.bytes
  );
  if (!check.valid || !check.format) {
    throw new Error(check.error || 'Berkas font tidak valid.');
  }

  const sha256 = await computeSha256Hex(params.bytes);
  const allFonts = loadAllUserCustomFontsRaw();
  const activeFonts = allFonts.filter((f) => !f.trashedAt);

  // 1. Check identical SHA-256 in active fonts
  const identicalActive = activeFonts.find((f) => f.sha256 && f.sha256 === sha256);
  if (identicalActive) {
    return {
      font: identicalActive,
      status: 'reused_identical_hash',
      message: {
        id: `Font dengan hash SHA-256 identik (${sha256.slice(0, 10)}…) sudah terpasang sebagai "${identicalActive.familyName}" (${identicalActive.virtualPath || `/fonts/${identicalActive.fileName}`}).`,
        en: `Font with identical SHA-256 hash (${sha256.slice(0, 10)}…) is already installed as "${identicalActive.familyName}".`,
      },
    };
  }

  // 2. Check identical SHA-256 in Recycle Bin -> restore
  const identicalTrashed = allFonts.find((f) => Boolean(f.trashedAt) && f.sha256 === sha256);
  if (identicalTrashed) {
    const restored: UserCustomFont = { ...identicalTrashed, trashedAt: undefined };
    await registerCustomFontFace(restored);
    saveAllUserCustomFontsRaw(allFonts.map((f) => (f.id === restored.id ? restored : f)));
    return {
      font: restored,
      status: 'restored_from_trash',
      message: {
        id: `Font "${restored.familyName}" ditemukan di Recycle Bin dengan hash identik dan telah dipulihkan.`,
        en: `Font "${restored.familyName}" found in Recycle Bin with identical hash and restored.`,
      },
    };
  }

  if (activeFonts.length >= MAX_CUSTOM_FONTS_PER_USER) {
    throw new Error(`Maksimal ${MAX_CUSTOM_FONTS_PER_USER} font kustom aktif per pengguna.`);
  }

  const cleanFileName = sanitizeAssetFileName(params.fileName);
  const baseVirtualPath = `/fonts/${cleanFileName}`;
  const baseName = cleanFileName
    .replace(/\.(woff2|ttf|otf)$/i, '')
    .replace(/[^a-zA-Z0-9 \-]/g, ' ')
    .trim();
  let familyName = baseName || `VZ Custom Font ${activeFonts.length + 1}`;
  let virtualPath = baseVirtualPath;
  let finalFileName = cleanFileName;
  let hadCollision = false;
  let conflictingPath: string | undefined;

  const collision = activeFonts.find(
    (f) =>
      ((f.virtualPath || `/fonts/${f.fileName}`).toLowerCase() === baseVirtualPath.toLowerCase() ||
        f.familyName.toLowerCase() === familyName.toLowerCase()) &&
      f.sha256 !== sha256
  );

  if (collision) {
    hadCollision = true;
    conflictingPath = collision.virtualPath || `/fonts/${collision.fileName}`;
    const shortHash = sha256.slice(0, 6);
    const lastDot = cleanFileName.lastIndexOf('.');
    const namePart = lastDot > 0 ? cleanFileName.slice(0, lastDot) : cleanFileName;
    const extPart = lastDot > 0 ? cleanFileName.slice(lastDot) : `.${check.format}`;
    finalFileName = `${namePart}-2-${shortHash}${extPart}`;
    virtualPath = `/fonts/${finalFileName}`;
    familyName = `${familyName} (${shortHash.slice(0, 4)})`;
  }

  const entry: UserCustomFont = {
    id: `font-${Date.now().toString(36)}-${sha256.slice(0, 6)}`,
    familyName,
    fileName: finalFileName,
    virtualPath,
    format: check.format,
    sizeBytes: params.bytes.byteLength,
    sha256,
    dataUrl: params.dataUrl,
    storageBackend: 'local',
    uploadedAt: new Date().toISOString(),
  };

  await registerCustomFontFace(entry);
  saveAllUserCustomFontsRaw([entry, ...allFonts]);

  if (hadCollision) {
    return {
      font: entry,
      status: 'renamed_different_hash',
      conflictingPath,
      message: {
        id: `Nama berkas font sudah ada di ${conflictingPath} namun hash SHA-256 berbeda. Disimpan sebagai ${entry.virtualPath} ("${entry.familyName}").`,
        en: `Font filename already exists at ${conflictingPath} with a different hash. Saved as ${entry.virtualPath} ("${entry.familyName}").`,
      },
    };
  }

  return {
    font: entry,
    status: 'uploaded_new',
    message: {
      id: `Font "${entry.familyName}" berhasil dipasang di ${entry.virtualPath} dan tersedia di seluruh 17 aplikasi VZ Desk.`,
      en: `Font "${entry.familyName}" installed at ${entry.virtualPath} and available across all 17 VZ Desk apps.`,
    },
  };
}

function mergeServerFontIntoCache(serverFont: UserCustomFont): UserCustomFont {
  const merged: UserCustomFont = {
    ...serverFont,
    dataUrl: '',
    storageBackend: 'r2',
  };
  const existing = loadAllUserCustomFontsRaw();
  const filtered = existing.filter(
    (f) => f.id !== merged.id && (!merged.sha256 || f.sha256 !== merged.sha256)
  );
  saveAllUserCustomFontsRaw([merged, ...filtered]);
  return merged;
}

type R2FontUploadOutcome =
  | { ok: true; result: CustomFontUploadResult }
  | { ok: false; status: number; error: string };

async function extractFontHttpError(res: Response): Promise<string> {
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
    // ignore
  }
  return sanitizeServerErrorSnippet(res.statusText || '');
}

async function uploadCustomFontToR2(params: {
  fileName: string;
  dataUrl: string;
}): Promise<R2FontUploadOutcome> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return { ok: false, status: 0, error: 'Fetch API tidak tersedia di lingkungan ini.' };
  }
  const requestBody = JSON.stringify({
    fileName: params.fileName,
    base64: params.dataUrl,
  });
  try {
    let headers = await buildFontAuthHeaders(true, false);
    let res = await fetch('/api/fonts', {
      method: 'POST',
      headers,
      body: requestBody,
    });
    if (res.status === 401 && customFontAuthTokenProvider) {
      headers = await buildFontAuthHeaders(true, true);
      if (headers.Authorization) {
        res = await fetch('/api/fonts', {
          method: 'POST',
          headers,
          body: requestBody,
        });
      }
    }
    if (!res.ok) {
      const serverErr = await extractFontHttpError(res);
      return { ok: false, status: res.status, error: serverErr };
    }
    const payload = (await res.json()) as {
      font?: UserCustomFont;
      status?: CustomFontUploadResult['status'];
    };
    if (!payload.font) {
      return { ok: false, status: res.status, error: 'Respons server tidak menyertakan metadata font.' };
    }
    const font = mergeServerFontIntoCache(payload.font);
    await registerCustomFontFace(font);
    const status = payload.status || 'uploaded_new';
    if (status === 'reused_identical_hash') {
      return {
        ok: true,
        result: {
          font,
          status,
          message: {
            id: `Font dengan hash SHA-256 identik (${(font.sha256 || '').slice(0, 10)}…) sudah tersimpan di Cloudflare R2 sebagai "${font.familyName}".`,
            en: `Font with identical SHA-256 hash is already stored in Cloudflare R2 as "${font.familyName}".`,
          },
        },
      };
    }
    if (status === 'restored_from_trash') {
      return {
        ok: true,
        result: {
          font,
          status,
          message: {
            id: `Font "${font.familyName}" di Recycle Bin Cloudflare R2 telah dipulihkan.`,
            en: `Font "${font.familyName}" in Cloudflare R2 Recycle Bin has been restored.`,
          },
        },
      };
    }
    return {
      ok: true,
      result: {
        font,
        status,
        message: {
          id: `Font "${font.familyName}" berhasil disimpan ke Cloudflare R2 (${font.virtualPath || `/fonts/${font.fileName}`}) dan tersedia di seluruh 17 aplikasi VZ Desk.`,
          en: `Font "${font.familyName}" uploaded to Cloudflare R2 (${font.virtualPath || `/fonts/${font.fileName}`}) and available across all 17 VZ Desk apps.`,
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

export async function syncCustomFontsFromServer(): Promise<{ synced: boolean; count: number }> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return { synced: false, count: 0 };
  }
  try {
    const headers = await buildFontAuthHeaders(false);
    const res = await fetch('/api/fonts', { headers });
    if (!res.ok) return { synced: false, count: 0 };
    const payload = (await res.json()) as {
      fonts?: UserCustomFont[];
      trashedFonts?: UserCustomFont[];
    };
    const serverActive = Array.isArray(payload.fonts) ? payload.fonts : [];
    const serverTrashed = Array.isArray(payload.trashedFonts) ? payload.trashedFonts : [];
    const serverAll = [...serverActive, ...serverTrashed].map((f) => ({
      ...f,
      storageBackend: 'r2' as const,
    }));

    const existingLocal = loadAllUserCustomFontsRaw();
    const serverIds = new Set(serverAll.map((f) => f.id));
    const serverHashes = new Set(
      serverAll.map((f) => f.sha256).filter((h): h is string => Boolean(h))
    );
    const localOnlyUnsynced = existingLocal.filter(
      (f) =>
        (f.storageBackend !== 'r2' || !f.remoteUrl) &&
        !serverIds.has(f.id) &&
        (!f.sha256 || !serverHashes.has(f.sha256))
    );

    saveAllUserCustomFontsRaw([...serverAll, ...localOnlyUnsynced]);
    for (const font of serverActive) {
      void registerCustomFontFace({ ...font, storageBackend: 'r2' });
    }
    return { synced: true, count: serverActive.length };
  } catch {
    return { synced: false, count: 0 };
  }
}

export async function syncLocalFontsToR2(): Promise<{
  syncedCount: number;
  failedCount: number;
  lastErrorStatus?: number;
  lastErrorDetail?: string;
  message: { id: string; en: string };
}> {
  const localOnly = loadUserCustomFonts().filter(
    (f) => (f.storageBackend !== 'r2' || !f.remoteUrl) && Boolean(f.dataUrl)
  );
  if (localOnly.length === 0) {
    return {
      syncedCount: 0,
      failedCount: 0,
      message: {
        id: 'Seluruh font kustom Anda sudah tersinkron ke Cloudflare R2.',
        en: 'All your custom fonts are already synced to Cloudflare R2.',
      },
    };
  }
  let syncedCount = 0;
  let failedCount = 0;
  let lastErrorStatus: number | undefined;
  let lastErrorDetail: string | undefined;

  for (const font of localOnly) {
    const outcome = await uploadCustomFontToR2({
      fileName: font.fileName,
      dataUrl: font.dataUrl,
    });
    if (outcome.ok) {
      syncedCount += 1;
    } else {
      failedCount += 1;
      lastErrorStatus = outcome.status;
      lastErrorDetail = outcome.error;
    }
  }
  return {
    syncedCount,
    failedCount,
    lastErrorStatus,
    lastErrorDetail,
    message:
      syncedCount > 0
        ? {
            id: `${syncedCount} font kustom lokal berhasil disinkronkan ke Cloudflare R2${
              failedCount > 0
                ? ` · ${failedCount} gagal${
                    lastErrorStatus ? ` (HTTP ${lastErrorStatus})` : ''
                  }${lastErrorDetail ? `: ${lastErrorDetail}` : ''}.`
                : '.'
            }`,
            en: `${syncedCount} local custom font(s) synced to Cloudflare R2${
              failedCount > 0
                ? ` · ${failedCount} failed${
                    lastErrorStatus ? ` (HTTP ${lastErrorStatus})` : ''
                  }${lastErrorDetail ? `: ${lastErrorDetail}` : ''}.`
                : '.'
            }`,
          }
        : formatR2SyncErrorMessage(lastErrorStatus, lastErrorDetail, {
            id: 'font kustom',
            en: 'custom fonts',
          }),
  };
}

export async function addUserCustomFontFileWithReport(file: File): Promise<CustomFontUploadResult> {
  const check = validateCustomFontFile(file);
  if (!check.valid || !check.format) {
    throw new Error(check.error || 'Berkas font tidak valid.');
  }
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const fullCheck = validateCustomFontFile(file, bytes);
  if (!fullCheck.valid || !fullCheck.format) {
    throw new Error(fullCheck.error || 'Berkas font tidak valid.');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas font.'));
    reader.readAsDataURL(file);
  });

  // Upload to Cloudflare R2 first; fall back to localStorage cache if offline
  const r2Outcome = await uploadCustomFontToR2({ fileName: file.name, dataUrl });
  if (r2Outcome.ok) {
    return r2Outcome.result;
  }

  return addUserCustomFontFromBuffer({
    fileName: file.name,
    bytes,
    dataUrl,
  });
}

export async function addUserCustomFontFile(file: File): Promise<UserCustomFont> {
  const res = await addUserCustomFontFileWithReport(file);
  return res.font;
}

/**
 * Soft-deletes a custom font by moving it to the Recycle Bin (14-day retention).
 */
export function trashUserCustomFont(id: string): UserCustomFont[] {
  const now = new Date().toISOString();
  const current = loadAllUserCustomFontsRaw();
  const target = current.find((f) => f.id === id);
  const updated = current.map((f) =>
    f.id === id ? { ...f, trashedAt: now } : f
  );
  saveAllUserCustomFontsRaw(updated);
  if (target?.storageBackend === 'r2' && typeof fetch !== 'undefined') {
    void buildFontAuthHeaders(false).then((headers) =>
      fetch(`/api/fonts/${encodeURIComponent(id)}`, { method: 'DELETE', headers }).catch(
        () => undefined
      )
    );
  }
  return updated.filter((f) => !f.trashedAt);
}

export const deleteUserCustomFont = trashUserCustomFont;

/**
 * Restores a trashed custom font from the Recycle Bin.
 */
export function restoreUserCustomFont(id: string): UserCustomFont[] {
  const current = loadAllUserCustomFontsRaw();
  const target = current.find((f) => f.id === id);
  const updated = current.map((f) =>
    f.id === id ? { ...f, trashedAt: undefined } : f
  );
  saveAllUserCustomFontsRaw(updated);
  const restored = updated.find((f) => f.id === id);
  if (restored) {
    void registerCustomFontFace(restored);
  }
  if (target?.storageBackend === 'r2' && typeof fetch !== 'undefined') {
    void buildFontAuthHeaders(false).then((headers) =>
      fetch(`/api/fonts/${encodeURIComponent(id)}/restore`, { method: 'POST', headers }).catch(
        () => undefined
      )
    );
  }
  return updated.filter((f) => Boolean(f.trashedAt));
}

/**
 * Permanently removes a custom font from the Recycle Bin.
 */
export function deleteUserCustomFontPermanently(id: string): UserCustomFont[] {
  const current = loadAllUserCustomFontsRaw();
  const target = current.find((f) => f.id === id);
  const updated = current.filter((f) => f.id !== id);
  saveAllUserCustomFontsRaw(updated);
  if (target?.storageBackend === 'r2' && typeof fetch !== 'undefined') {
    void buildFontAuthHeaders(false).then((headers) =>
      fetch(`/api/fonts/${encodeURIComponent(id)}?permanent=true`, {
        method: 'DELETE',
        headers,
      }).catch(() => undefined)
    );
  }
  return updated.filter((f) => Boolean(f.trashedAt));
}

/**
 * Permanently empties all trashed custom fonts in the Recycle Bin.
 */
export function emptyTrashedUserCustomFonts(): void {
  const current = loadAllUserCustomFontsRaw();
  const trashedR2 = current.filter((f) => Boolean(f.trashedAt) && f.storageBackend === 'r2');
  const activeOnly = current.filter((f) => !f.trashedAt);
  saveAllUserCustomFontsRaw(activeOnly);
  if (trashedR2.length > 0 && typeof fetch !== 'undefined') {
    void buildFontAuthHeaders(false).then((headers) => {
      for (const f of trashedR2) {
        void fetch(`/api/fonts/${encodeURIComponent(f.id)}?permanent=true`, {
          method: 'DELETE',
          headers,
        }).catch(() => undefined);
      }
    });
  }
}

export function resolveFontFamilyCss(fontId?: string): string {
  if (!fontId) return BUILTIN_DESK_FONTS[0].cssFamily;
  const builtin = BUILTIN_DESK_FONTS.find((f) => f.id === fontId);
  if (builtin) return builtin.cssFamily;
  const custom = loadUserCustomFonts().find((f) => f.id === fontId || f.familyName === fontId);
  if (custom) return `'${custom.familyName.replace(/['"\\]/g, '')}', sans-serif`;
  return `'${fontId.replace(/['"\\]/g, '')}', sans-serif`;
}
