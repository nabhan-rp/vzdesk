/**
 * Pure Color Conversion & Palette Utilities (HEX, RGB, RGBA, CMYK)
 */

export interface RgbaColor {
  r: number; // 0-255
  g: number; // 0-255
  b: number; // 0-255
  a: number; // 0-1
}

export interface CmykColor {
  c: number; // 0-100
  m: number; // 0-100
  y: number; // 0-100
  k: number; // 0-100
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(v) ? v : min));
}

export function hexToRgba(hexInput: string): RgbaColor {
  const clean = String(hexInput || '#2563eb').trim().replace(/^#/, '');
  let r = 37;
  let g = 99;
  let b = 235;
  let a = 1;

  if (clean.length === 3 || clean.length === 4) {
    r = parseInt(clean[0] + clean[0], 16);
    g = parseInt(clean[1] + clean[1], 16);
    b = parseInt(clean[2] + clean[2], 16);
    if (clean.length === 4) {
      a = parseInt(clean[3] + clean[3], 16) / 255;
    }
  } else if (clean.length === 6 || clean.length === 8) {
    r = parseInt(clean.slice(0, 2), 16);
    g = parseInt(clean.slice(2, 4), 16);
    b = parseInt(clean.slice(4, 6), 16);
    if (clean.length === 8) {
      a = parseInt(clean.slice(6, 8), 16) / 255;
    }
  }

  return {
    r: clamp(Number.isNaN(r) ? 37 : r, 0, 255),
    g: clamp(Number.isNaN(g) ? 99 : g, 0, 255),
    b: clamp(Number.isNaN(b) ? 235 : b, 0, 255),
    a: Number(clamp(Number.isNaN(a) ? 1 : a, 0, 1).toFixed(2)),
  };
}

export function parseCssColorToRgba(input: string): RgbaColor {
  const raw = String(input || '').trim();
  if (raw.startsWith('#')) return hexToRgba(raw);
  const rgbaMatch = raw.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([\d.]+))?\s*\)$/i
  );
  if (rgbaMatch) {
    return {
      r: clamp(Number(rgbaMatch[1]), 0, 255),
      g: clamp(Number(rgbaMatch[2]), 0, 255),
      b: clamp(Number(rgbaMatch[3]), 0, 255),
      a: rgbaMatch[4] !== undefined ? Number(clamp(Number(rgbaMatch[4]), 0, 1).toFixed(2)) : 1,
    };
  }
  return hexToRgba(raw);
}

export function rgbaToHex(color: RgbaColor, includeAlpha = false): string {
  const hex2 = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  const base = `#${hex2(color.r)}${hex2(color.g)}${hex2(color.b)}`;
  if (!includeAlpha && color.a >= 0.995) return base;
  return `${base}${hex2(color.a * 255)}`;
}

export function rgbaToCss(color: RgbaColor): string {
  const r = clamp(Math.round(color.r), 0, 255);
  const g = clamp(Math.round(color.g), 0, 255);
  const b = clamp(Math.round(color.b), 0, 255);
  const a = Number(clamp(color.a, 0, 1).toFixed(2));
  return a >= 0.995 ? rgbaToHex({ r, g, b, a: 1 }) : `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function rgbaToCmyk(color: RgbaColor): CmykColor {
  const r = clamp(color.r, 0, 255) / 255;
  const g = clamp(color.g, 0, 255) / 255;
  const b = clamp(color.b, 0, 255) / 255;
  const k = 1 - Math.max(r, g, b);
  if (k >= 0.9999) {
    return { c: 0, m: 0, y: 0, k: 100 };
  }
  const c = ((1 - r - k) / (1 - k)) * 100;
  const m = ((1 - g - k) / (1 - k)) * 100;
  const y = ((1 - b - k) / (1 - k)) * 100;
  return {
    c: Math.round(clamp(c, 0, 100)),
    m: Math.round(clamp(m, 0, 100)),
    y: Math.round(clamp(y, 0, 100)),
    k: Math.round(clamp(k * 100, 0, 100)),
  };
}

export function cmykToRgba(cmyk: CmykColor, alpha = 1): RgbaColor {
  const c = clamp(cmyk.c, 0, 100) / 100;
  const m = clamp(cmyk.m, 0, 100) / 100;
  const y = clamp(cmyk.y, 0, 100) / 100;
  const k = clamp(cmyk.k, 0, 100) / 100;
  return {
    r: Math.round(255 * (1 - c) * (1 - k)),
    g: Math.round(255 * (1 - m) * (1 - k)),
    b: Math.round(255 * (1 - y) * (1 - k)),
    a: Number(clamp(alpha, 0, 1).toFixed(2)),
  };
}

export const DEFAULT_COLOR_SWATCHES = [
  '#0f172a',
  '#334155',
  '#64748b',
  '#ffffff',
  '#2563eb',
  '#0284c7',
  '#0d9488',
  '#16a34a',
  '#ca8a04',
  '#ea580c',
  '#dc2626',
  '#db2777',
  '#7c3aed',
  '#fef08a',
  '#bfdbfe',
  '#bbf7d0',
];
