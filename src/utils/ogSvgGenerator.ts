/**
 * Dynamic, XSS-safe SVG generator for bespoke per-subdomain vector favicons & OpenGraph preview cards
 * across all 22 VZ Desk identities:
 * - Hub (`desk.vz.gay`)
 * - 17 Dedicated App Subdomains (`docs.vz.gay` .. `contacts.vz.gay`)
 * - 4 Dedicated Service Subdomains (`cite.vz.gay`, `data.vz.gay`, `anf.vz.gay`, `view.vz.gay`)
 *
 * Uses authentic Lucide-matched vector icon paths (24x24 coordinate space) over each app's
 * signature gradient squircle — replacing plain 2-letter text placeholders in browser tabs.
 */

export interface AppVisualMeta {
  label: string;
  short: string;
  color: string;
  bg2: string;
  /** Inner SVG vector primitives in a 24x24 coordinate space (rendered with white stroke/fill) */
  iconPaths: string;
}

export const APP_VISUAL_META: Record<string, AppVisualMeta> = {
  hub: {
    label: 'VZ Desk',
    short: 'VZ',
    color: '#2563eb',
    bg2: '#1e3a8a',
    // 4-quadrant workspace suite grid (LayoutGrid)
    iconPaths: `<rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" />`,
  },
  data: {
    label: 'VZ Data',
    short: 'DT',
    color: '#0284c7',
    bg2: '#0c4a6e',
    // HardDrive / Cloud Drive icon
    iconPaths: `<line x1="22" y1="12" x2="2" y2="12" /><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" /><line x1="6" y1="16" x2="6.01" y2="16" /><line x1="10" y1="16" x2="10.01" y2="16" />`,
  },
  cite: {
    label: 'VZ Cite',
    short: 'CT',
    color: '#7c3aed',
    bg2: '#4c1d95',
    // BookMarked / Academic Citation icon
    iconPaths: `<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" /><polyline points="10 2 10 10 13 7 16 10 16 2" />`,
  },
  anf: {
    label: 'VZ ANF',
    short: 'ANF',
    color: '#d97706',
    bg2: '#78350f',
    // Shield + Lock vault icon
    iconPaths: `<rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /><circle cx="12" cy="16.5" r="1" />`,
  },
  ugc: {
    label: 'VZ View',
    short: 'VW',
    color: '#0f766e',
    bg2: '#134e4a',
    // Globe / Open Publication icon
    iconPaths: `<circle cx="12" cy="12" r="10" /><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" /><path d="M2 12h20" />`,
  },
  docs: {
    label: 'VZ Docs',
    short: 'DO',
    color: '#2563eb',
    bg2: '#1d4ed8',
    // FileText icon
    iconPaths: `<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path d="M14 2v4a2 2 0 0 0 2 2h4" /><line x1="10" x2="8" y1="9" y2="9" /><line x1="16" x2="8" y1="13" y2="13" /><line x1="16" x2="8" y1="17" y2="17" />`,
  },
  sheets: {
    label: 'VZ Sheets',
    short: 'SH',
    color: '#16a34a',
    bg2: '#14532d',
    // Table2 / Spreadsheet grid icon
    iconPaths: `<rect width="18" height="18" x="3" y="3" rx="2" /><line x1="3" x2="21" y1="9" y2="9" /><line x1="3" x2="21" y1="15" y2="15" /><line x1="9" x2="9" y1="3" y2="21" /><line x1="15" x2="15" y1="3" y2="21" />`,
  },
  presentations: {
    label: 'VZ Presentations',
    short: 'PR',
    color: '#ea580c',
    bg2: '#9a3412',
    // Presentation board & easel stand icon
    iconPaths: `<path d="M2 3h20" /><path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3" /><path d="m7 21 5-5 5 5" />`,
  },
  forms: {
    label: 'VZ Forms',
    short: 'FM',
    color: '#9333ea',
    bg2: '#581c87',
    // ClipboardList icon
    iconPaths: `<rect width="8" height="4" x="8" y="2" rx="1" ry="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="M12 11h4" /><path d="M12 16h4" /><path d="M8 11h.01" /><path d="M8 16h.01" />`,
  },
  diary: {
    label: 'VZ Diary',
    short: 'DR',
    color: '#0d9488',
    bg2: '#115e59',
    // NotebookPen / Journal icon
    iconPaths: `<path d="M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4" /><path d="M2 6h4" /><path d="M2 10h4" /><path d="M2 14h4" /><path d="M2 18h4" /><path d="M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z" />`,
  },
  press: {
    label: 'VZ Press',
    short: 'PS',
    color: '#e11d48',
    bg2: '#881337',
    // Newspaper icon (matches VZ Press UI icon!)
    iconPaths: `<path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" /><path d="M18 14h-8" /><path d="M15 18h-5" /><rect width="8" height="4" x="10" y="6" rx="1" />`,
  },
  flowcharts: {
    label: 'VZ Flowcharts',
    short: 'FL',
    color: '#0284c7',
    bg2: '#0c4a6e',
    // GitBranch / Flowchart nodes icon
    iconPaths: `<line x1="6" x2="6" y1="3" y2="15" /><circle cx="18" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><circle cx="6" cy="6" r="3" /><path d="M18 9a9 9 0 0 1-9 9" />`,
  },
  draw: {
    label: 'VZ Draw',
    short: 'DW',
    color: '#d97706',
    bg2: '#78350f',
    // PenTool vector nib icon
    iconPaths: `<path d="M15.707 21.293a1 1 0 0 1-1.414 0l-1.586-1.586a1 1 0 0 1 0-1.414l5.586-5.586a1 1 0 0 1 1.414 0l1.586 1.586a1 1 0 0 1 0 1.414z" /><path d="m18 13-1.375-6.874a1 1 0 0 0-.746-.776L3.235 2.028a1 1 0 0 0-1.207 1.207L5.35 15.879a1 1 0 0 0 .776.746L13 18" /><path d="m2.3 2.3 7.286 7.286" /><circle cx="11" cy="11" r="2" />`,
  },
  craft: {
    label: 'VZ Craft',
    short: '3D',
    color: '#4f46e5',
    bg2: '#312e81',
    // 3D Isometric Box / Cube icon
    iconPaths: `<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /><path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" />`,
  },
  design: {
    label: 'VZ Design',
    short: 'DS',
    color: '#db2777',
    bg2: '#831843',
    // Artist Palette icon
    iconPaths: `<circle cx="13.5" cy="6.5" r="1" fill="#ffffff" /><circle cx="17.5" cy="10.5" r="1" fill="#ffffff" /><circle cx="8.5" cy="7.5" r="1" fill="#ffffff" /><circle cx="6.5" cy="12.5" r="1" fill="#ffffff" /><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />`,
  },
  motion: {
    label: 'VZ Motion',
    short: 'MT',
    color: '#7c3aed',
    bg2: '#4c1d95',
    // Clapperboard animation studio icon
    iconPaths: `<path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z" /><path d="m6.2 5.3 3.1 3.9" /><path d="m12.4 3.4 3.1 4" /><path d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />`,
  },
  math: {
    label: 'VZ Math',
    short: 'MX',
    color: '#059669',
    bg2: '#064e3b',
    // Scientific Calculator icon
    iconPaths: `<rect width="16" height="20" x="4" y="2" rx="2" /><line x1="8" x2="16" y1="6" y2="6" /><line x1="16" x2="16" y1="14" y2="18" /><path d="M16 10h.01" /><path d="M12 10h.01" /><path d="M8 10h.01" /><path d="M12 14h.01" /><path d="M8 14h.01" /><path d="M12 18h.01" /><path d="M8 18h.01" />`,
  },
  ekonometrics: {
    label: 'VZ Ekonometrics',
    short: 'EK',
    color: '#1d4ed8',
    bg2: '#1e3a8a',
    // TrendingUp OLS regression line icon
    iconPaths: `<polyline points="22 7 13.5 15.5 8.5 10.5 2 17" /><polyline points="16 7 22 7 22 13" />`,
  },
  metrics: {
    label: 'VZ Metrics',
    short: 'AN',
    color: '#0891b2',
    bg2: '#164e63',
    // BarChart3 analytics icon
    iconPaths: `<path d="M3 3v18h18" /><path d="M18 17V9" /><path d="M13 17V5" /><path d="M8 17v-3" />`,
  },
  chat: {
    label: 'VZ Chat',
    short: 'CH',
    color: '#2563eb',
    bg2: '#1e40af',
    // MessageSquare icon
    iconPaths: `<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /><line x1="8" x2="16" y1="9" y2="9" /><line x1="8" x2="13" y1="13" y2="13" />`,
  },
  groups: {
    label: 'VZ Groups',
    short: 'GR',
    color: '#4f46e5',
    bg2: '#312e81',
    // Users / Team Group icon
    iconPaths: `<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />`,
  },
  contacts: {
    label: 'VZ Contacts',
    short: 'CN',
    color: '#0f766e',
    bg2: '#134e4a',
    // Contact address card icon
    iconPaths: `<path d="M16 2v2" /><path d="M7 22v-2a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v2" /><path d="M8 2v2" /><circle cx="12" cy="11" r="3" /><rect x="3" y="4" width="18" height="18" rx="2" />`,
  },
};

function escXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function resolveAppVisualKey(rawKey?: string | null): string {
  const cleaned = String(rawKey || 'hub').trim().toLowerCase();
  if (cleaned in APP_VISUAL_META) return cleaned;
  if (cleaned === 'vault') return 'anf';
  if (cleaned === 'view' || cleaned === 'pub') return 'ugc';
  if (cleaned === 'drive') return 'data';
  if (cleaned === 'ref') return 'cite';
  if (cleaned === 'slides') return 'presentations';
  if (cleaned === 'flow') return 'flowcharts';
  if (cleaned === 'ekon') return 'ekonometrics';
  return 'hub';
}

/**
 * Generates a crisp 64x64 vector SVG favicon for the given VZ Desk app or service key.
 * Renders the authentic Lucide vector icon centered over a rounded gradient squircle.
 */
export function renderAppIconSvg(appKeyRaw: string): string {
  const key = resolveAppVisualKey(appKeyRaw);
  const meta = APP_VISUAL_META[key] || APP_VISUAL_META.hub;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="${escXml(meta.label)}">
  <defs>
    <linearGradient id="g-${escXml(key)}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${meta.color}" />
      <stop offset="100%" stop-color="${meta.bg2}" />
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="16" fill="url(#g-${escXml(key)})" />
  <rect x="4.5" y="4.5" width="55" height="55" rx="13" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.5" />
  <g transform="translate(12, 12) scale(1.6667)" fill="none" stroke="#ffffff" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round">
    ${meta.iconPaths}
  </g>
</svg>`;
}

/**
 * Generates a 1200x630 OpenGraph social share card SVG with the authentic vector app icon badge.
 */
export function renderOgCardSvg(params: {
  app?: string;
  title?: string;
  subtitle?: string;
}): string {
  const key = resolveAppVisualKey(params.app);
  const meta = APP_VISUAL_META[key] || APP_VISUAL_META.hub;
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

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630" role="img" aria-label="${escXml(rawTitle)}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a" />
      <stop offset="60%" stop-color="${meta.bg2}" />
      <stop offset="100%" stop-color="${meta.color}" />
    </linearGradient>
    <linearGradient id="badge" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${meta.color}" />
      <stop offset="100%" stop-color="${meta.bg2}" />
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)" />
  <rect x="48" y="48" width="1104" height="534" rx="28" fill="rgba(15,23,42,0.52)" stroke="rgba(255,255,255,0.16)" stroke-width="2" />
  <rect x="92" y="96" width="84" height="84" rx="22" fill="url(#badge)" stroke="rgba(255,255,255,0.25)" stroke-width="1.5" />
  <g transform="translate(108, 112) scale(2.1667)" fill="none" stroke="#ffffff" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round">
    ${meta.iconPaths}
  </g>
  <text x="200" y="132" font-family="Plus Jakarta Sans, DM Sans, system-ui, sans-serif" font-size="24" font-weight="700" fill="#e2e8f0">${escXml(meta.label)}</text>
  <text x="200" y="164" font-family="DM Sans, system-ui, sans-serif" font-size="18" fill="#94a3b8">Ekosistem VZ Desk · desk.vz.gay</text>
  <text x="92" y="298" font-family="Plus Jakarta Sans, DM Sans, system-ui, sans-serif" font-size="54" font-weight="800" fill="#ffffff">${escXml(line1)}</text>
  ${line2 ? `<text x="92" y="366" font-family="Plus Jakarta Sans, DM Sans, system-ui, sans-serif" font-size="54" font-weight="800" fill="#ffffff">${escXml(line2)}</text>` : ''}
  <text x="92" y="${line2 ? 436 : 382}" font-family="DM Sans, system-ui, sans-serif" font-size="26" fill="#cbd5e1">${escXml(rawSub)}</text>
  <line x1="92" y1="504" x2="1108" y2="504" stroke="rgba(255,255,255,0.14)" stroke-width="1.5" />
  <text x="92" y="546" font-family="DM Sans, system-ui, sans-serif" font-size="19" fill="#94a3b8">PT Galeri Langkah Bahagia Yuwana (galbay) · 17 Aplikasi Ruang Kerja &amp; Sitasi Akademik</text>
</svg>`;
}
