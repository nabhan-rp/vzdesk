/**
 * Shared Custom Font Manager for VZ Desk (all 17 apps).
 * Stores validated user-uploaded .woff2 / .ttf / .otf fonts in a shared user folder
 * and dynamically registers them into document.fonts via FontFace API.
 */
import type { UserCustomFont } from '../types/desk';

const STORAGE_KEY = 'vz_desk_shared_custom_fonts_v1';
export const MAX_CUSTOM_FONT_BYTES = 1.5 * 1024 * 1024; // 1.5 MB max font file
export const MAX_CUSTOM_FONTS_PER_USER = 12;

export const BUILTIN_DESK_FONTS: { id: string; label: string; cssFamily: string }[] = [
  { id: 'sans', label: 'Inter / Sans', cssFamily: "'Inter', system-ui, sans-serif" },
  { id: 'serif', label: 'Georgia / Serif', cssFamily: "Georgia, 'Times New Roman', serif" },
  { id: 'mono', label: 'JetBrains / Mono', cssFamily: "'JetBrains Mono', ui-monospace, monospace" },
  { id: 'jakarta', label: 'Plus Jakarta Sans', cssFamily: "'Plus Jakarta Sans', system-ui, sans-serif" },
  { id: 'times', label: 'Times New Roman', cssFamily: "'Times New Roman', Times, serif" },
  { id: 'arial', label: 'Arial / Helvetica', cssFamily: "Arial, Helvetica, sans-serif" },
];

export function loadUserCustomFonts(): UserCustomFont[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const loadCustomFonts = loadUserCustomFonts;

export function saveUserCustomFonts(fonts: UserCustomFont[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fonts.slice(0, MAX_CUSTOM_FONTS_PER_USER)));
    window.dispatchEvent(new CustomEvent('vz:custom-fonts-updated'));
  } catch {
    // quota fallback
  }
}

export function validateCustomFontFile(file: { name: string; size: number }): {
  valid: boolean;
  format?: 'woff2' | 'ttf' | 'otf';
  error?: string;
} {
  const lower = String(file.name || '').toLowerCase();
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
  return { valid: true, format: ext };
}

export async function registerCustomFontFace(font: UserCustomFont): Promise<boolean> {
  if (typeof window === 'undefined' || typeof FontFace === 'undefined') return false;
  try {
    const safeName = font.familyName.replace(/["'\\]/g, '');
    const face = new FontFace(safeName, `url(${font.dataUrl})`);
    const loaded = await face.load();
    document.fonts.add(loaded);
    return true;
  } catch {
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

export async function addUserCustomFontFile(file: File): Promise<UserCustomFont> {
  const check = validateCustomFontFile(file);
  if (!check.valid || !check.format) {
    throw new Error(check.error || 'Berkas font tidak valid.');
  }
  const existing = loadUserCustomFonts();
  if (existing.length >= MAX_CUSTOM_FONTS_PER_USER) {
    throw new Error(`Maksimal ${MAX_CUSTOM_FONTS_PER_USER} font kustom tersimpan per pengguna.`);
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas font.'));
    reader.readAsDataURL(file);
  });

  const baseName = file.name.replace(/\.(woff2|ttf|otf)$/i, '').replace(/[^a-zA-Z0-9 \-]/g, ' ').trim();
  const familyName = baseName || `VZ Custom Font ${existing.length + 1}`;
  const entry: UserCustomFont = {
    id: `font-${Date.now().toString(36)}`,
    familyName,
    fileName: file.name,
    format: check.format,
    sizeBytes: file.size,
    dataUrl,
    uploadedAt: new Date().toISOString(),
  };

  await registerCustomFontFace(entry);
  saveUserCustomFonts([entry, ...existing]);
  return entry;
}

export function deleteUserCustomFont(id: string): UserCustomFont[] {
  const next = loadUserCustomFonts().filter((f) => f.id !== id);
  saveUserCustomFonts(next);
  return next;
}

export function resolveFontFamilyCss(fontId?: string): string {
  if (!fontId) return BUILTIN_DESK_FONTS[0].cssFamily;
  const builtin = BUILTIN_DESK_FONTS.find((f) => f.id === fontId);
  if (builtin) return builtin.cssFamily;
  const custom = loadUserCustomFonts().find((f) => f.id === fontId || f.familyName === fontId);
  if (custom) return `'${custom.familyName.replace(/['"\\]/g, '')}', sans-serif`;
  return `'${fontId.replace(/['"\\]/g, '')}', sans-serif`;
}
