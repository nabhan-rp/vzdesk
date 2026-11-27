/**
 * Dynamic, XSS-safe SVG generator for bespoke per-subdomain favicons & OpenGraph preview cards
 * (desk.vz.gay, cite.vz.gay, view.vz.gay, and all 17 <app>.vz.gay subdomains).
 */

const APP_META: Record<string, { label: string; short: string; color: string; bg2: string }> = {
  hub: { label: 'VZ Desk', short: 'VZ', color: '#2563eb', bg2: '#1e3a8a' },
  cite: { label: 'VZ Cite', short: 'CT', color: '#7c3aed', bg2: '#4c1d95' },
  ugc: { label: 'VZ View', short: 'VW', color: '#0f766e', bg2: '#134e4a' },
  docs: { label: 'VZ Docs', short: 'DO', color: '#2563eb', bg2: '#1d4ed8' },
  sheets: { label: 'VZ Sheets', short: 'SH', color: '#16a34a', bg2: '#14532d' },
  presentations: { label: 'VZ Slides', short: 'PR', color: '#ea580c', bg2: '#9a3412' },
  forms: { label: 'VZ Forms', short: 'FM', color: '#9333ea', bg2: '#581c87' },
  diary: { label: 'VZ Diary', short: 'DR', color: '#0d9488', bg2: '#115e59' },
  press: { label: 'VZ Press', short: 'PS', color: '#e11d48', bg2: '#881337' },
  flowcharts: { label: 'VZ Flow', short: 'FL', color: '#0284c7', bg2: '#0c4a6e' },
  draw: { label: 'VZ Draw', short: 'DW', color: '#d97706', bg2: '#78350f' },
  craft: { label: 'VZ Craft', short: '3D', color: '#4f46e5', bg2: '#312e81' },
  design: { label: 'VZ Design', short: 'DS', color: '#db2777', bg2: '#831843' },
  motion: { label: 'VZ Motion', short: 'MT', color: '#7c3aed', bg2: '#4c1d95' },
  math: { label: 'VZ Math', short: 'MX', color: '#059669', bg2: '#064e3b' },
  ekonometrics: { label: 'VZ Ekon', short: 'EK', color: '#1d4ed8', bg2: '#1e3a8a' },
  metrics: { label: 'VZ Metrics', short: 'AN', color: '#0891b2', bg2: '#164e63' },
  chat: { label: 'VZ Chat', short: 'CH', color: '#2563eb', bg2: '#1e40af' },
  groups: { label: 'VZ Groups', short: 'GR', color: '#4f46e5', bg2: '#312e81' },
  contacts: { label: 'VZ Contacts', short: 'CN', color: '#0f766e', bg2: '#134e4a' },
};

function escXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderAppIconSvg(appKeyRaw: string): string {
  const key = String(appKeyRaw || 'hub').toLowerCase();
  const meta = APP_META[key] || APP_META.hub;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${meta.color}" />
      <stop offset="100%" stop-color="${meta.bg2}" />
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="16" fill="url(#g)" />
  <rect x="6" y="6" width="52" height="52" rx="12" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.5" />
  <text x="32" y="40" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="24" font-weight="800" fill="#ffffff" letter-spacing="-0.5">${escXml(meta.short)}</text>
</svg>`;
}

export function renderOgCardSvg(params: {
  app?: string;
  title?: string;
  subtitle?: string;
}): string {
  const key = String(params.app || 'hub').toLowerCase();
  const meta = APP_META[key] || APP_META.hub;
  const rawTitle = (params.title || meta.label).trim().slice(0, 72);
  const rawSub = (params.subtitle || 'Ekosistem Ruang Kerja Kolaboratif VZ Desk · vz.gay').trim().slice(0, 96);

  // Simple 2-line wrap for long document titles
  const words = rawTitle.split(/\s+/);
  let line1 = '';
  let line2 = '';
  for (const w of words) {
    if ((line1 + ' ' + w).trim().length <= 32) {
      line1 = (line1 + ' ' + w).trim();
    } else if ((line2 + ' ' + w).trim().length <= 34) {
      line2 = (line2 + ' ' + w).trim();
    }
  }
  if (!line1) line1 = meta.label;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a" />
      <stop offset="60%" stop-color="${meta.bg2}" />
      <stop offset="100%" stop-color="${meta.color}" />
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)" />
  <rect x="48" y="48" width="1104" height="534" rx="28" fill="rgba(15,23,42,0.52)" stroke="rgba(255,255,255,0.16)" stroke-width="2" />
  <rect x="92" y="96" width="84" height="84" rx="20" fill="${meta.color}" />
  <text x="134" y="150" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="34" font-weight="800" fill="#ffffff">${escXml(meta.short)}</text>
  <text x="200" y="132" font-family="Inter, system-ui, sans-serif" font-size="24" font-weight="700" fill="#e2e8f0">${escXml(meta.label)}</text>
  <text x="200" y="164" font-family="Inter, system-ui, sans-serif" font-size="18" fill="#94a3b8">Ekosistem VZ Desk · desk.vz.gay</text>
  <text x="92" y="298" font-family="Inter, system-ui, sans-serif" font-size="54" font-weight="800" fill="#ffffff">${escXml(line1)}</text>
  ${line2 ? `<text x="92" y="366" font-family="Inter, system-ui, sans-serif" font-size="54" font-weight="800" fill="#ffffff">${escXml(line2)}</text>` : ''}
  <text x="92" y="${line2 ? 436 : 382}" font-family="Inter, system-ui, sans-serif" font-size="26" fill="#cbd5e1">${escXml(rawSub)}</text>
  <line x1="92" y1="504" x2="1108" y2="504" stroke="rgba(255,255,255,0.14)" stroke-width="1.5" />
  <text x="92" y="546" font-family="Inter, system-ui, sans-serif" font-size="19" fill="#94a3b8">PT Galeri Langkah Bahagia Yuwana (galbay) · 17 Aplikasi Ruang Kerja &amp; Sitasi Akademik</text>
</svg>`;
}
