/**
 * VZ Desk Native File Ecosystem Core (vz-file-core)
 *
 * Official 17-Extension Open Package v2 (ZIP container with STORE media & DEFLATE metadata/content)
 * + Universal Cloud Shortcut format (.vzdesk, pointing directly to each app's dedicated *.vz.gay subdomain)
 * + Full backward compatibility for legacy .vzdoc.json (vz-desk-doc-payload-v1).
 */
import JSZip from 'jszip';
import { VZ_DESK_SUITE_APPS } from '../data/suiteApps';
import type {
  CitationItem,
  CitationStyleId,
  DeskDocType,
  DeskDocument,
  HostContext,
  Language,
  VzDeskGroupId,
  WorkspaceAssetItem,
} from '../types/desk';
import {
  buildFormattedBibliographyMarkdown,
  parseBibtexToCitations,
  parseRisToCitations,
} from './citationEngine';
import { downloadBlobFile } from './download';
import { APP_SUBDOMAIN_MAP, normalizeSsoEmail, UGC_CANONICAL_HOST } from './hybridRouter';
import {
  bytesToBase64,
  computeCanonicalDocPayloadSha256,
} from './storageTiering';
import {
  detectAndValidateImageBinary,
  loadAllWorkspaceAssetsRaw,
  loadWorkspaceAssets,
  saveAllWorkspaceAssetsRaw,
} from './workspaceAssets';

export const VZ_PACKAGE_SCHEMA = 'vz-desk-package-v2' as const;
export const VZ_PACKAGE_SCHEMA_VERSION = '2.0.0' as const;
export const VZ_SHORTCUT_SCHEMA = 'vz-desk-shortcut-v1' as const;
export const VZ_SHORTCUT_SCHEMA_VERSION = '1.0.0' as const;
export const VZ_SHORTCUT_EXTENSION = '.vzdesk' as const;
export const VZ_SHORTCUT_MIME_TYPE = 'application/vnd.vzdesk.shortcut+json' as const;
export const VZ_CITE_EXTENSION = '.vzcite' as const;
export const VZ_CITE_MIME_TYPE = 'application/vnd.vzdesk.cite+zip' as const;
export const VZ_CITE_SUBDOMAIN = 'cite.vz.gay' as const;

export interface VzFileFormatSpec {
  docType: DeskDocType;
  appId: string;
  extension: `.vz${string}`;
  mimeType: string;
  subdomain: string;
  group: VzDeskGroupId;
  appName: { id: string; en: string };
  description: { id: string; en: string };
}

export const VZ_CITE_FILE_FORMAT: VzFileFormatSpec = {
  docType: 'docs',
  appId: 'desk-cite',
  extension: VZ_CITE_EXTENSION,
  mimeType: VZ_CITE_MIME_TYPE,
  subdomain: VZ_CITE_SUBDOMAIN,
  group: 'documents_publishing',
  appName: { id: 'VZ Cite', en: 'VZ Cite' },
  description: {
    id: 'Pustaka referensi & sitasi akademik (Mendeley, Crossref DOI, BibTeX, RIS)',
    en: 'Academic reference & citation library (Mendeley, Crossref DOI, BibTeX, RIS)',
  },
};

export const VZ_FILE_FORMATS: VzFileFormatSpec[] = [
  // Documents & Publishing (6)
  {
    docType: 'docs',
    appId: 'desk-docs',
    extension: '.vzdoc',
    mimeType: 'application/vnd.vzdesk.doc+zip',
    subdomain: APP_SUBDOMAIN_MAP.docs,
    group: 'documents_publishing',
    appName: { id: 'VZ Docs', en: 'VZ Docs' },
    description: {
      id: 'Dokumen pengolah kata lengkap dengan tata letak, sitasi & aset gambar',
      en: 'Rich word processor document with layout, citations & embedded images',
    },
  },
  {
    docType: 'sheets',
    appId: 'desk-sheets',
    extension: '.vzsheet',
    mimeType: 'application/vnd.vzdesk.sheet+zip',
    subdomain: APP_SUBDOMAIN_MAP.sheets,
    group: 'documents_publishing',
    appName: { id: 'VZ Sheets', en: 'VZ Sheets' },
    description: {
      id: 'Buku kerja spreadsheet berisi sel, formula, gaya & format angka',
      en: 'Spreadsheet workbook with cells, formulas, styles & number formatting',
    },
  },
  {
    docType: 'presentations',
    appId: 'desk-presentations',
    extension: '.vzslide',
    mimeType: 'application/vnd.vzdesk.slide+zip',
    subdomain: APP_SUBDOMAIN_MAP.presentations,
    group: 'documents_publishing',
    appName: { id: 'VZ Presentations', en: 'VZ Presentations' },
    description: {
      id: 'Dek presentasi multi-slide, tema editorial & media tertanam',
      en: 'Multi-slide presentation deck with editorial themes & embedded media',
    },
  },
  {
    docType: 'forms',
    appId: 'desk-forms',
    extension: '.vzform',
    mimeType: 'application/vnd.vzdesk.form+zip',
    subdomain: APP_SUBDOMAIN_MAP.forms,
    group: 'documents_publishing',
    appName: { id: 'VZ Forms', en: 'VZ Forms' },
    description: {
      id: 'Skema formulir survei, aturan validasi & rekap respons',
      en: 'Survey form schema, validation rules & collected responses',
    },
  },
  {
    docType: 'diary',
    appId: 'desk-diary',
    extension: '.vzdiary',
    mimeType: 'application/vnd.vzdesk.diary+zip',
    subdomain: APP_SUBDOMAIN_MAP.diary,
    group: 'documents_publishing',
    appName: { id: 'VZ Diary', en: 'VZ Diary' },
    description: {
      id: 'Buku catatan & jurnal multi-entri lengkap dengan suasana & tag',
      en: 'Multi-entry digital notebook & journal with moods & tags',
    },
  },
  {
    docType: 'press',
    appId: 'desk-press',
    extension: '.vzpress',
    mimeType: 'application/vnd.vzdesk.press+zip',
    subdomain: APP_SUBDOMAIN_MAP.press,
    group: 'documents_publishing',
    appName: { id: 'VZ Press', en: 'VZ Press' },
    description: {
      id: 'Edisi publikasi cetak multi-kolom A4 & tata letak buletin',
      en: 'Multi-column A4 print publication & newsletter layout package',
    },
  },
  // Visual, Design & 3D (5)
  {
    docType: 'flowcharts',
    appId: 'desk-flowcharts',
    extension: '.vzflow',
    mimeType: 'application/vnd.vzdesk.flow+zip',
    subdomain: APP_SUBDOMAIN_MAP.flowcharts,
    group: 'visual_3d',
    appName: { id: 'VZ Flowcharts', en: 'VZ Flowcharts' },
    description: {
      id: 'Diagram alir, simpul arsitektur & konektor terstruktur',
      en: 'Flowchart canvas, architecture nodes & structured connectors',
    },
  },
  {
    docType: 'draw',
    appId: 'desk-draw',
    extension: '.vzdraw',
    mimeType: 'application/vnd.vzdesk.draw+zip',
    subdomain: APP_SUBDOMAIN_MAP.draw,
    group: 'visual_3d',
    appName: { id: 'VZ Draw', en: 'VZ Draw' },
    description: {
      id: 'Kanvas ilustrasi vektor & bentuk bebas SVG portabel',
      en: 'Portable vector illustration & freehand SVG drawing canvas',
    },
  },
  {
    docType: 'craft',
    appId: 'desk-craft',
    extension: '.vzcraft',
    mimeType: 'application/vnd.vzdesk.craft+zip',
    subdomain: APP_SUBDOMAIN_MAP.craft,
    group: 'visual_3d',
    appName: { id: 'VZ Craft', en: 'VZ Craft' },
    description: {
      id: 'Adegan pemodelan 3D parametrik, objek mesh & material',
      en: 'Parametric 3D modeling scene, mesh objects & materials',
    },
  },
  {
    docType: 'design',
    appId: 'desk-design',
    extension: '.vzdesign',
    mimeType: 'application/vnd.vzdesk.design+zip',
    subdomain: APP_SUBDOMAIN_MAP.design,
    group: 'visual_3d',
    appName: { id: 'VZ Design', en: 'VZ Design' },
    description: {
      id: 'Kanvas desain grafis multi-lapisan & aset visual',
      en: 'Multi-layer graphic design canvas & visual assets',
    },
  },
  {
    docType: 'motion',
    appId: 'desk-motion',
    extension: '.vzmotion',
    mimeType: 'application/vnd.vzdesk.motion+zip',
    subdomain: APP_SUBDOMAIN_MAP.motion,
    group: 'visual_3d',
    appName: { id: 'VZ Motion', en: 'VZ Motion' },
    description: {
      id: 'Linimasa animasi keyframe & properti gerak vektor',
      en: 'Keyframe animation timeline & motion properties',
    },
  },
  // Analytics & Math (3)
  {
    docType: 'math',
    appId: 'desk-math',
    extension: '.vzmath',
    mimeType: 'application/vnd.vzdesk.math+zip',
    subdomain: APP_SUBDOMAIN_MAP.math,
    group: 'analytics_math',
    appName: { id: 'VZ Math', en: 'VZ Math' },
    description: {
      id: 'Lembar kalkulasi simbolik, grafik fungsi & vektor 3D',
      en: 'Symbolic math notebook, function plots & 3D vectors',
    },
  },
  {
    docType: 'ekonometrics',
    appId: 'desk-ekonometrics',
    extension: '.vzekon',
    mimeType: 'application/vnd.vzdesk.ekon+zip',
    subdomain: APP_SUBDOMAIN_MAP.ekonometrics,
    group: 'analytics_math',
    appName: { id: 'VZ Ekonometrics', en: 'VZ Ekonometrics' },
    description: {
      id: 'Dataset deret waktu, model regresi OLS & diagnostik peramalan',
      en: 'Time-series dataset, OLS regression models & forecast diagnostics',
    },
  },
  {
    docType: 'metrics',
    appId: 'desk-metrics',
    extension: '.vzmetric',
    mimeType: 'application/vnd.vzdesk.metric+zip',
    subdomain: APP_SUBDOMAIN_MAP.metrics,
    group: 'analytics_math',
    appName: { id: 'VZ Metrics', en: 'VZ Metrics' },
    description: {
      id: 'Dasbor KPI, seri metrik & konfigurasi visualisasi analitik',
      en: 'KPI dashboard, metric series & analytics visualization config',
    },
  },
  // Communication (3)
  {
    docType: 'chat',
    appId: 'desk-chat',
    extension: '.vzchat',
    mimeType: 'application/vnd.vzdesk.chat+zip',
    subdomain: APP_SUBDOMAIN_MAP.chat,
    group: 'communication',
    appName: { id: 'VZ Chat', en: 'VZ Chat' },
    description: {
      id: 'Arsip saluran percakapan tim & riwayat pesan terstruktur',
      en: 'Structured team channel archive & message history',
    },
  },
  {
    docType: 'groups',
    appId: 'desk-groups',
    extension: '.vzgroup',
    mimeType: 'application/vnd.vzdesk.group+zip',
    subdomain: APP_SUBDOMAIN_MAP.groups,
    group: 'communication',
    appName: { id: 'VZ Groups', en: 'VZ Groups' },
    description: {
      id: 'Direktori grup kolaborasi & daftar peran anggota SSO',
      en: 'Collaboration group directory & SSO member role list',
    },
  },
  {
    docType: 'contacts',
    appId: 'desk-contacts',
    extension: '.vzcontact',
    mimeType: 'application/vnd.vzdesk.contact+zip',
    subdomain: APP_SUBDOMAIN_MAP.contacts,
    group: 'communication',
    appName: { id: 'VZ Contacts', en: 'VZ Contacts' },
    description: {
      id: 'Buku alamat organisasi, email SSO & identitas kontak',
      en: 'Organization address book, SSO emails & contact records',
    },
  },
];

export const VZ_FILE_FORMAT_MAP = new Map<DeskDocType, VzFileFormatSpec>(
  VZ_FILE_FORMATS.map((f) => [f.docType, f])
);

const FORMAT_BY_EXTENSION = new Map<string, VzFileFormatSpec>([
  ...VZ_FILE_FORMATS.map((f) => [f.extension.toLowerCase(), f] as const),
  [VZ_CITE_EXTENSION, VZ_CITE_FILE_FORMAT],
]);

const VALID_DOC_TYPES = new Set<DeskDocType>(VZ_FILE_FORMATS.map((f) => f.docType));

const ALREADY_COMPRESSED_EXT_RE =
  /\.(webp|avif|jxl|jpg|jpeg|png|gif|mp3|m4a|ogg|opus|mp4|webm|woff2|zip|gz|br|pdf)$/i;

export function getVzFileFormat(docType: DeskDocType): VzFileFormatSpec {
  return VZ_FILE_FORMAT_MAP.get(docType) || VZ_FILE_FORMATS[0];
}

export function isVzCitationLibraryDocLike(
  doc?: Pick<DeskDocument, 'type' | 'tags'> | null
): boolean {
  if (!doc) return false;
  const tags = Array.isArray(doc.tags) ? doc.tags.map((t) => String(t).trim().toLowerCase()) : [];
  return tags.includes('vz-cite-library') || tags.includes('vz-cite');
}

export function getVzFileFormatForDoc(
  doc: Pick<DeskDocument, 'type' | 'tags'>
): VzFileFormatSpec {
  if (isVzCitationLibraryDocLike(doc)) {
    return VZ_CITE_FILE_FORMAT;
  }
  return getVzFileFormat(doc.type);
}

export function getVzFileFormatByExtension(fileNameOrExt: string): VzFileFormatSpec | null {
  const lower = String(fileNameOrExt || '').trim().toLowerCase();
  if (!lower) return null;
  if (FORMAT_BY_EXTENSION.has(lower)) {
    return FORMAT_BY_EXTENSION.get(lower) || null;
  }
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx === -1) return null;
  return FORMAT_BY_EXTENSION.get(lower.slice(dotIdx)) || null;
}

export function isSupportedVzEcosystemFileName(fileName: string): boolean {
  const lower = String(fileName || '').trim().toLowerCase();
  if (!lower) return false;
  if (lower.endsWith(VZ_SHORTCUT_EXTENSION)) return true;
  if (lower.endsWith('.vzdoc.json')) return true;
  if (lower.endsWith('.vzcite.json')) return true;
  return Boolean(getVzFileFormatByExtension(lower));
}

/**
 * Strict OS file-manager / PWA `launchQueue` allowlist.
 * Deliberately rejects EVERY `.json` file (including `.vzdoc.json`, `.vdoc.json`, `.vzcite.json`, `package.json`, etc.)
 * so installing the PWA on desktop or mobile NEVER hijacks developer `.json` associations.
 * Legacy `.vzdoc.json` and `.vzcite.json` archives remain importable strictly via the in-app Import dialog.
 */
export function isAllowedPwaOsLaunchFileName(fileName: string): boolean {
  const lower = String(fileName || '').trim().toLowerCase();
  if (!lower) return false;
  if (lower.endsWith('.json')) return false;
  if (lower.endsWith(VZ_SHORTCUT_EXTENSION)) return true;
  return Boolean(getVzFileFormatByExtension(lower));
}

export function partitionPwaOsLaunchFiles<T extends { name: string }>(
  files: T[]
): { allowed: T[]; blockedJson: T[]; unsupported: T[] } {
  const allowed: T[] = [];
  const blockedJson: T[] = [];
  const unsupported: T[] = [];

  for (const file of files) {
    const lower = String(file?.name || '').trim().toLowerCase();
    if (!lower) {
      unsupported.push(file);
    } else if (lower.endsWith('.json')) {
      blockedJson.push(file);
    } else if (isAllowedPwaOsLaunchFileName(lower)) {
      allowed.push(file);
    } else {
      unsupported.push(file);
    }
  }

  return { allowed, blockedJson, unsupported };
}

export interface ScopedVzFilePickerDescriptor {
  isScoped: boolean;
  primaryExtension: string;
  secondaryExtension: typeof VZ_SHORTCUT_EXTENSION;
  acceptString: string;
  sidebarPrefix: string;
  sidebarPrimaryExt: string;
  sidebarSecondaryExt: typeof VZ_SHORTCUT_EXTENSION;
  sidebarFullLabel: string;
  topbarPrefix: string;
  topbarPrimaryExt: string;
  topbarFullLabel: string;
  toolbarLabel: string;
  overlayBadgeText: string;
  tooltipText: string;
}

export function getVzFileInputAcceptString(hostContext?: HostContext | null): string {
  if (hostContext?.mode === 'app' && hostContext.appType) {
    const fmt = getVzFileFormat(hostContext.appType);
    return `${fmt.extension},${VZ_SHORTCUT_EXTENSION}`;
  }
  if (hostContext?.mode === 'cite') {
    return `${VZ_CITE_EXTENSION},${VZ_SHORTCUT_EXTENSION}`;
  }
  if (hostContext?.mode === 'anf') {
    return `.anf,${VZ_SHORTCUT_EXTENSION}`;
  }
  const exts = VZ_FILE_FORMATS.map((f) => f.extension);
  return [...exts, VZ_CITE_EXTENSION, VZ_SHORTCUT_EXTENSION, '.vzdoc.json', '.vzcite.json'].join(',');
}

/**
 * Resolves the exact extension labels, tooltips, drag-and-drop badge text, and `<input accept>`
 * filter for the active subdomain (`forms.vz.gay` -> `.vzform` & `.vzdesk`, `docs.vz.gay` -> `.vzdoc` & `.vzdesk`,
 * `cite.vz.gay` -> `.vzcite` & `.vzdesk`, `desk.vz.gay` / `data.vz.gay` -> `.vz*` & `.vzdesk`).
 */
export function getScopedVzFilePickerDescriptor(
  hostContext?: HostContext | null,
  lang: Language = 'id'
): ScopedVzFilePickerDescriptor {
  const acceptString = getVzFileInputAcceptString(hostContext);

  if (hostContext?.mode === 'app' && hostContext.appType) {
    const fmt = getVzFileFormat(hostContext.appType);
    const ext = fmt.extension;
    const appTitle = fmt.appName[lang];
    const openPrefix = lang === 'id' ? 'Buka ' : 'Open ';
    const importPrefix = lang === 'id' ? 'Impor ' : 'Import ';
    return {
      isScoped: true,
      primaryExtension: ext,
      secondaryExtension: VZ_SHORTCUT_EXTENSION,
      acceptString,
      sidebarPrefix: openPrefix,
      sidebarPrimaryExt: ext,
      sidebarSecondaryExt: VZ_SHORTCUT_EXTENSION,
      sidebarFullLabel: `${openPrefix}${ext} / ${VZ_SHORTCUT_EXTENSION}`,
      topbarPrefix: openPrefix,
      topbarPrimaryExt: ext,
      topbarFullLabel: `${openPrefix}${ext}`,
      toolbarLabel: `${importPrefix}${ext} / ${VZ_SHORTCUT_EXTENSION}`,
      overlayBadgeText: `${ext} · ${VZ_SHORTCUT_EXTENSION}`,
      tooltipText:
        lang === 'id'
          ? `Buka paket ${appTitle} (${ext}) atau pintasan cloud universal (${VZ_SHORTCUT_EXTENSION})`
          : `Open ${appTitle} package (${ext}) or universal cloud shortcut (${VZ_SHORTCUT_EXTENSION})`,
    };
  }

  if (hostContext?.mode === 'cite') {
    const ext = VZ_CITE_EXTENSION;
    const openPrefix = lang === 'id' ? 'Buka ' : 'Open ';
    const importPrefix = lang === 'id' ? 'Impor ' : 'Import ';
    return {
      isScoped: true,
      primaryExtension: ext,
      secondaryExtension: VZ_SHORTCUT_EXTENSION,
      acceptString,
      sidebarPrefix: openPrefix,
      sidebarPrimaryExt: ext,
      sidebarSecondaryExt: VZ_SHORTCUT_EXTENSION,
      sidebarFullLabel: `${openPrefix}${ext} / ${VZ_SHORTCUT_EXTENSION}`,
      topbarPrefix: openPrefix,
      topbarPrimaryExt: ext,
      topbarFullLabel: `${openPrefix}${ext}`,
      toolbarLabel: `${importPrefix}${ext} / ${VZ_SHORTCUT_EXTENSION}`,
      overlayBadgeText: `${ext} · ${VZ_SHORTCUT_EXTENSION}`,
      tooltipText:
        lang === 'id'
          ? `Buka pustaka referensi VZ Cite (${ext}) atau pintasan cloud universal (${VZ_SHORTCUT_EXTENSION})`
          : `Open VZ Cite reference library (${ext}) or universal cloud shortcut (${VZ_SHORTCUT_EXTENSION})`,
    };
  }

  if (hostContext?.mode === 'anf') {
    const ext = '.anf';
    const openPrefix = lang === 'id' ? 'Buka ' : 'Open ';
    const importPrefix = lang === 'id' ? 'Impor ' : 'Import ';
    return {
      isScoped: true,
      primaryExtension: ext,
      secondaryExtension: VZ_SHORTCUT_EXTENSION,
      acceptString,
      sidebarPrefix: openPrefix,
      sidebarPrimaryExt: ext,
      sidebarSecondaryExt: VZ_SHORTCUT_EXTENSION,
      sidebarFullLabel: `${openPrefix}${ext} / ${VZ_SHORTCUT_EXTENSION}`,
      topbarPrefix: openPrefix,
      topbarPrimaryExt: ext,
      topbarFullLabel: `${openPrefix}${ext}`,
      toolbarLabel: `${importPrefix}${ext} / ${VZ_SHORTCUT_EXTENSION}`,
      overlayBadgeText: `${ext} · ${VZ_SHORTCUT_EXTENSION}`,
      tooltipText:
        lang === 'id'
          ? `Buka brankas terenkripsi VZ ANF (${ext}) atau pintasan cloud universal (${VZ_SHORTCUT_EXTENSION})`
          : `Open VZ ANF encrypted vault (${ext}) or universal cloud shortcut (${VZ_SHORTCUT_EXTENSION})`,
    };
  }

  const sidebarPrefix = lang === 'id' ? 'Buka Berkas ' : 'Open ';
  const topbarPrefix = lang === 'id' ? 'Buka ' : 'Open ';
  const importPrefix = lang === 'id' ? 'Impor ' : 'Import ';
  return {
    isScoped: false,
    primaryExtension: '.vz*',
    secondaryExtension: VZ_SHORTCUT_EXTENSION,
    acceptString,
    sidebarPrefix,
    sidebarPrimaryExt: '.vz*',
    sidebarSecondaryExt: VZ_SHORTCUT_EXTENSION,
    sidebarFullLabel: `${sidebarPrefix}.vz* / ${VZ_SHORTCUT_EXTENSION}`,
    topbarPrefix,
    topbarPrimaryExt: '.vz*',
    topbarFullLabel: `${topbarPrefix}.vz*`,
    toolbarLabel: `${importPrefix}.vz* / ${VZ_SHORTCUT_EXTENSION}`,
    overlayBadgeText: '.vzdoc · .vzsheet · .vzslide · .vzcite · .vzdiary · .vzdesk · .vzdoc.json',
    tooltipText:
      lang === 'id'
        ? 'Buka berkas lokal .vz* (17 aplikasi), pintasan .vzdesk, atau arsip .vzdoc.json'
        : 'Open local .vz* (17 apps), .vzdesk shortcuts, or legacy .vzdoc.json files',
  };
}

export function slugifyVzBaseName(rawTitle: string, fallback = 'vz-document'): string {
  const clean = String(rawTitle || '')
    .trim()
    .replace(/\.(vz[a-z0-9]+|vzdoc\.json|vzcite\.json|json|zip|anf|md)$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (clean || fallback).slice(0, 72);
}

export function toVzNativeFilename(
  title: string,
  docTypeOrDoc: DeskDocType | Pick<DeskDocument, 'type' | 'tags'>
): string {
  const fmt =
    typeof docTypeOrDoc === 'string'
      ? getVzFileFormat(docTypeOrDoc)
      : getVzFileFormatForDoc(docTypeOrDoc);
  const docType = typeof docTypeOrDoc === 'string' ? docTypeOrDoc : docTypeOrDoc.type;
  return `${slugifyVzBaseName(title, fmt === VZ_CITE_FILE_FORMAT ? 'vz-cite-library' : `vz-${docType}`)}${fmt.extension}`;
}

export function toVzShortcutFilename(title: string): string {
  return `${slugifyVzBaseName(title, 'vz-shortcut')}${VZ_SHORTCUT_EXTENSION}`;
}

/**
 * Always resolves a document's cloud shortcut URL to its dedicated app subdomain
 * (e.g. https://docs.vz.gay/?doc=..., https://cite.vz.gay/?doc=..., https://diary.vz.gay/?doc=...)
 * rather than generic desk.vz.gay/* paths.
 */
export function buildDedicatedSubdomainDocUrl(
  doc: Pick<DeskDocument, 'id' | 'type' | 'sharing' | 'tags'>
): {
  subdomain: string;
  url: string;
  publicUrl?: string;
} {
  const subdomain = isVzCitationLibraryDocLike(doc)
    ? VZ_CITE_SUBDOMAIN
    : APP_SUBDOMAIN_MAP[doc.type] || 'docs.vz.gay';
  const params = new URLSearchParams();
  params.set('doc', doc.id);
  if (doc.sharing?.visibility === 'unlisted' && doc.sharing.unlistedToken) {
    params.set('token', doc.sharing.unlistedToken);
  }
  const url = `https://${subdomain}/?${params.toString()}`;
  const publicSlug = doc.sharing?.visibility === 'published' ? doc.sharing.publish?.slug : undefined;
  const publicUrl = publicSlug
    ? `https://${UGC_CANONICAL_HOST}/${encodeURIComponent(publicSlug)}`
    : undefined;
  return { subdomain, url, publicUrl };
}

export interface VzEmbeddedAssetManifestEntry {
  assetPath: string; // e.g. /assets/Cuplikan-Layar.webp
  originalRef: string; // e.g. /api/assets/file/Cuplikan-Layar.webp
  zipEntry: string; // e.g. assets/Cuplikan-Layar.webp
  mimeType: string;
  sizeBytes: number;
  sha256: string;
}

export interface VzPackageManifest {
  schema: typeof VZ_PACKAGE_SCHEMA;
  schemaVersion: typeof VZ_PACKAGE_SCHEMA_VERSION;
  appId: string;
  appType: DeskDocType;
  extension: string;
  mimeType: string;
  subdomain: string;
  sourceDocId?: string;
  ownerName?: string;
  ownerEmail?: string;
  title: string;
  folder: string;
  version: number;
  contentSha256: string;
  canonicalPayloadSha256?: string;
  createdAt: string;
  updatedAt: string;
  exportedAt: string;
  embeddedAssets: VzEmbeddedAssetManifestEntry[];
}

export interface VzCloudShortcutEnvelope {
  schema: typeof VZ_SHORTCUT_SCHEMA;
  schemaVersion: typeof VZ_SHORTCUT_SCHEMA_VERSION;
  kind: 'cloud_shortcut';
  docId: string;
  appType: DeskDocType;
  appName: string;
  nativeExtension: string;
  subdomain: string;
  url: string;
  publicUrl?: string;
  title: string;
  folder: string;
  ownerName?: string;
  ownerEmail?: string;
  createdAt: string;
  updatedAt: string;
  exportedAt: string;
}

export interface VzRestoredEmbeddedAsset {
  assetPath: string;
  originalRef: string;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  sha256: string;
}

export interface VzRestoredDocumentPayload {
  type: DeskDocType;
  title: string;
  folder?: string;
  patch: Partial<DeskDocument>;
}

export type ParsedVzEcosystemFile =
  | {
      kind: 'package';
      format: VzFileFormatSpec;
      manifest: VzPackageManifest;
      restoredDoc: VzRestoredDocumentPayload;
      restoredAssets: VzRestoredEmbeddedAsset[];
      checksumVerified: boolean;
      canonicalPayloadSha256: string;
    }
  | {
      kind: 'shortcut';
      format: VzFileFormatSpec;
      shortcut: VzCloudShortcutEnvelope;
    }
  | {
      kind: 'legacy_v1';
      format: VzFileFormatSpec;
      restoredDoc: VzRestoredDocumentPayload;
      canonicalPayloadSha256: string;
    };

export function extractDeskDocumentPayload(doc: DeskDocument): Partial<DeskDocument> {
  const payload: Partial<DeskDocument> = {};
  switch (doc.type) {
    case 'docs':
      payload.docContent = doc.docContent ?? '';
      if (doc.docSettings) payload.docSettings = doc.docSettings;
      break;
    case 'sheets':
      payload.sheetData = doc.sheetData;
      break;
    case 'presentations':
      payload.presentationData = doc.presentationData;
      break;
    case 'flowcharts':
      payload.flowchartData = doc.flowchartData;
      break;
    case 'forms':
      payload.formData = doc.formData;
      break;
    case 'diary':
      payload.diaryData = doc.diaryData;
      break;
    case 'press':
      payload.pressData = doc.pressData;
      break;
    case 'draw':
      payload.drawData = doc.drawData;
      break;
    case 'craft':
      payload.craftData = doc.craftData;
      break;
    case 'design':
      payload.designData = doc.designData;
      break;
    case 'motion':
      payload.motionData = doc.motionData;
      break;
    case 'math':
      payload.mathData = doc.mathData;
      break;
    case 'ekonometrics':
      payload.ekonometricsData = doc.ekonometricsData;
      break;
    case 'metrics':
      payload.metricsData = doc.metricsData;
      break;
    case 'chat':
      payload.chatData = doc.chatData;
      break;
    case 'groups':
      payload.groupsData = doc.groupsData;
      break;
    case 'contacts':
      payload.contactsData = doc.contactsData;
      break;
  }
  return payload;
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function dataUrlToBinary(dataUrl: string): { mimeType: string; bytes: Uint8Array } | null {
  const m = dataUrl.match(/^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!m) return null;
  try {
    const mimeType = m[1];
    const cleanB64 = m[2].replace(/\s+/g, '');
    const binaryStr = atob(cleanB64);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i += 1) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    return { mimeType, bytes };
  } catch {
    return null;
  }
}

function binaryToDataUrl(bytes: Uint8Array, mimeType: string): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

function collectReferencedAssetPaths(serializedContentJson: string): string[] {
  const found = new Set<string>();
  const re = /(?:\/api\/assets\/file\/([A-Za-z0-9._-]+)|\/assets\/([A-Za-z0-9._-]+))/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(serializedContentJson)) !== null) {
    found.add(match[0]);
  }
  return Array.from(found);
}

async function resolveAssetsForPackage(
  serializedContentJson: string,
  extraAssets?: WorkspaceAssetItem[],
  bearerToken?: string
): Promise<Array<{ entry: VzEmbeddedAssetManifestEntry; bytes: Uint8Array }>> {
  const refs = collectReferencedAssetPaths(serializedContentJson);
  if (refs.length === 0) return [];

  let localAssets: WorkspaceAssetItem[] = [];
  if (Array.isArray(extraAssets)) {
    localAssets = extraAssets;
  } else if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      localAssets = loadWorkspaceAssets();
    } catch {
      localAssets = [];
    }
  }

  const results: Array<{ entry: VzEmbeddedAssetManifestEntry; bytes: Uint8Array }> = [];
  const usedNames = new Set<string>();

  for (const ref of refs) {
    const rawFileName = ref
      .replace(/^\/api\/assets\/file\//, '')
      .replace(/^\/assets\//, '')
      .replace(/[^A-Za-z0-9._-]/g, '_');
    if (!rawFileName) continue;

    let bytes: Uint8Array | null = null;
    let mimeType = 'application/octet-stream';
    let assetPath = `/assets/${rawFileName}`;
    let fetchUrl = ref.startsWith('/api/assets/file/') ? ref : '';

    // 1. Check local cached asset inventory first
    const matchedLocal = localAssets.find(
      (a) =>
        a.remoteUrl === ref ||
        a.virtualPath === ref ||
        a.fileName === rawFileName ||
        a.virtualPath === `/assets/${rawFileName}`
    );
    if (matchedLocal) {
      assetPath = matchedLocal.virtualPath || assetPath;
      mimeType = matchedLocal.mimeType || mimeType;
      if (!fetchUrl && matchedLocal.remoteUrl) {
        fetchUrl = matchedLocal.remoteUrl;
      }
      if (matchedLocal.dataUrl) {
        const decoded = dataUrlToBinary(matchedLocal.dataUrl);
        if (decoded) {
          bytes = decoded.bytes;
          mimeType = decoded.mimeType || mimeType;
        }
      }
    }

    // 2. Fallback to live same-origin fetch from R2 proxy endpoint in browser/worker
    if (!bytes && fetchUrl && typeof fetch === 'function') {
      try {
        const headers: Record<string, string> = {};
        if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
        const res = await fetch(fetchUrl, { headers });
        if (res.ok) {
          const buf = await res.arrayBuffer();
          bytes = new Uint8Array(buf);
          mimeType = res.headers.get('content-type') || mimeType;
        }
      } catch {
        // Offline or unreachable — skip cleanly without failing export
      }
    }

    if (!bytes || bytes.byteLength === 0) continue;

    let uniqueName = rawFileName;
    let suffix = 2;
    while (usedNames.has(uniqueName.toLowerCase())) {
      const dot = rawFileName.lastIndexOf('.');
      uniqueName =
        dot > 0
          ? `${rawFileName.slice(0, dot)}-${suffix}${rawFileName.slice(dot)}`
          : `${rawFileName}-${suffix}`;
      suffix += 1;
    }
    usedNames.add(uniqueName.toLowerCase());

    const sha256 = await computeSha256Hex(bytes);
    results.push({
      bytes,
      entry: {
        assetPath,
        originalRef: ref,
        zipEntry: `assets/${uniqueName}`,
        mimeType,
        sizeBytes: bytes.byteLength,
        sha256,
      },
    });
  }

  return results;
}

/**
 * Packs any of the 17 VZ Desk documents into a VZ Open Package v2 ZIP container (.vzdoc .. .vzcontact)
 * with uncompressed `mimetype` header, DEFLATE `manifest.json` + `content.json`, and STORE Level-0 binary `assets/*`.
 */
export async function buildVzNativePackage(
  doc: DeskDocument,
  options?: {
    extraAssets?: WorkspaceAssetItem[];
    skipAssetEmbedding?: boolean;
    bearerToken?: string;
  }
): Promise<{
  bytes: Uint8Array;
  fileName: string;
  format: VzFileFormatSpec;
  manifest: VzPackageManifest;
}> {
  const format = getVzFileFormatForDoc(doc);
  const payload = extractDeskDocumentPayload(doc);
  if (isVzCitationLibraryDocLike(doc) || Array.isArray(doc.tags)) {
    payload.tags = doc.tags;
  }
  const contentObject = {
    schema: VZ_PACKAGE_SCHEMA,
    schemaVersion: VZ_PACKAGE_SCHEMA_VERSION,
    type: doc.type,
    title: doc.title,
    folder: doc.folder || 'Workspace',
    ...(Array.isArray(doc.tags) && doc.tags.length > 0 ? { tags: doc.tags } : {}),
    payload,
  };

  const contentJson = JSON.stringify(contentObject, null, 2);
  const contentBytes = new TextEncoder().encode(contentJson);
  const contentSha256 = await computeSha256Hex(contentBytes);
  const canonicalPayloadSha256 = await computeCanonicalDocPayloadSha256({
    type: doc.type,
    payload,
  });

  const embedded = options?.skipAssetEmbedding
    ? []
    : await resolveAssetsForPackage(contentJson, options?.extraAssets, options?.bearerToken);

  const now = new Date().toISOString();
  const manifest: VzPackageManifest = {
    schema: VZ_PACKAGE_SCHEMA,
    schemaVersion: VZ_PACKAGE_SCHEMA_VERSION,
    appId: format.appId,
    appType: doc.type,
    extension: format.extension,
    mimeType: format.mimeType,
    subdomain: format.subdomain,
    ...(doc.id ? { sourceDocId: doc.id } : {}),
    ...(doc.ownerName ? { ownerName: doc.ownerName } : {}),
    ...(doc.ownerEmail ? { ownerEmail: doc.ownerEmail } : {}),
    title: doc.title,
    folder: doc.folder || 'Workspace',
    version: doc.version || 1,
    contentSha256,
    canonicalPayloadSha256,
    createdAt: doc.createdAt || now,
    updatedAt: doc.updatedAt || now,
    exportedAt: now,
    embeddedAssets: embedded.map((item) => item.entry),
  };

  const zip = new JSZip();
  // 1. ISO OpenDocument convention: uncompressed `mimetype` as very first entry
  zip.file('mimetype', format.mimeType, { compression: 'STORE' });
  // 2. Deflated JSON metadata & document content
  zip.file('manifest.json', JSON.stringify(manifest, null, 2), {
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  zip.file('content.json', contentBytes, {
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  // 3. Binary media assets with selective STORE (Level 0) compression
  for (const item of embedded) {
    const useStore = ALREADY_COMPRESSED_EXT_RE.test(item.entry.zipEntry);
    zip.file(item.entry.zipEntry, item.bytes, {
      compression: useStore ? 'STORE' : 'DEFLATE',
      compressionOptions: useStore ? undefined : { level: 6 },
    });
  }
  // 4. Human-readable README descriptor
  const readmeText = [
    `VZ Desk Open Package v${VZ_PACKAGE_SCHEMA_VERSION}`,
    `Application : ${format.appName.en} (${format.subdomain})`,
    `Extension   : ${format.extension}`,
    `MIME Type   : ${format.mimeType}`,
    `Document    : ${doc.title}`,
    `Integrity   : SHA-256 ${contentSha256}`,
    '',
    `Open this file by dragging it into https://desk.vz.gay or https://${format.subdomain},`,
    `or double-click it directly if VZ Desk is installed as a desktop PWA.`,
  ].join('\n');
  zip.file('README.txt', readmeText, {
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  return {
    bytes: zipBytes,
    fileName: toVzNativeFilename(doc.title, doc),
    format,
    manifest,
  };
}

/**
 * Builds a universal lightweight cloud shortcut (.vzdesk) similar to .gdoc,
 * always targeting the document's dedicated *.vz.gay app subdomain.
 */
export function buildVzCloudShortcut(doc: DeskDocument): {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  shortcut: VzCloudShortcutEnvelope;
} {
  const format = getVzFileFormatForDoc(doc);
  const { subdomain, url, publicUrl } = buildDedicatedSubdomainDocUrl(doc);
  const now = new Date().toISOString();

  const shortcut: VzCloudShortcutEnvelope = {
    schema: VZ_SHORTCUT_SCHEMA,
    schemaVersion: VZ_SHORTCUT_SCHEMA_VERSION,
    kind: 'cloud_shortcut',
    docId: doc.id,
    appType: doc.type,
    appName: format.appName.en,
    nativeExtension: format.extension,
    subdomain,
    url,
    ...(publicUrl ? { publicUrl } : {}),
    title: doc.title,
    folder: doc.folder || 'Workspace',
    ...(doc.ownerName ? { ownerName: doc.ownerName } : {}),
    ...(doc.ownerEmail ? { ownerEmail: doc.ownerEmail } : {}),
    createdAt: doc.createdAt || now,
    updatedAt: doc.updatedAt || now,
    exportedAt: now,
  };

  const json = JSON.stringify(shortcut, null, 2);
  return {
    bytes: new TextEncoder().encode(json),
    fileName: toVzShortcutFilename(doc.title),
    mimeType: VZ_SHORTCUT_MIME_TYPE,
    shortcut,
  };
}

function isTrustedVzShortcutUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'vz.gay' || host.endsWith('.vz.gay');
  } catch {
    return false;
  }
}

export function isZipMagicBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/**
 * Unified content-first parser for all VZ Desk native ecosystem files:
 * - ZIP v2 packages (.vzdoc .. .vzcontact, plus .vzcite) — strictly validated via manifest.json + SHA-256
 * - Universal cloud shortcuts (.vzdesk) — validated against *.vz.gay subdomain policy
 * - Legacy v1 JSON envelopes (.vzdoc.json & .vzcite.json) — backward-compatible restoration
 */
export async function parseVzEcosystemFile(
  bytes: Uint8Array,
  fallbackFileName?: string
): Promise<ParsedVzEcosystemFile> {
  // 1. ZIP Open Package v2
  if (isZipMagicBytes(bytes)) {
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(bytes);
    } catch {
      throw new Error('Arsip ZIP rusak atau tidak dapat dibaca sebagai paket VZ Desk.');
    }

    const manifestFile = zip.file('manifest.json');
    const contentFile = zip.file('content.json');
    if (!manifestFile || !contentFile) {
      throw new Error(
        'Berkas ZIP ini bukan paket VZ Desk yang valid (manifest.json atau content.json tidak ditemukan).'
      );
    }

    let manifest: VzPackageManifest;
    try {
      manifest = JSON.parse(await manifestFile.async('string')) as VzPackageManifest;
    } catch {
      throw new Error('manifest.json di dalam paket VZ Desk tidak valid.');
    }

    if (
      manifest.schema !== VZ_PACKAGE_SCHEMA ||
      !manifest.appType ||
      !VALID_DOC_TYPES.has(manifest.appType)
    ) {
      throw new Error('Skema paket VZ Desk tidak dikenali atau tipe aplikasi tidak didukung.');
    }

    const contentBytes = await contentFile.async('uint8array');
    const actualSha256 = await computeSha256Hex(contentBytes);
    if (manifest.contentSha256 && actualSha256 !== manifest.contentSha256) {
      throw new Error(
        'Verifikasi integritas SHA-256 gagal: isi berkas kemungkinan rusak atau telah dimodifikasi.'
      );
    }

    let parsedContent: {
      type?: DeskDocType;
      title?: string;
      folder?: string;
      tags?: string[];
      payload?: Partial<DeskDocument>;
    };
    try {
      parsedContent = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(contentBytes));
    } catch {
      throw new Error('content.json di dalam paket VZ Desk rusak.');
    }

    const docType =
      parsedContent.type && VALID_DOC_TYPES.has(parsedContent.type)
        ? parsedContent.type
        : manifest.appType;

    const restoredPatch: Partial<DeskDocument> =
      parsedContent.payload && typeof parsedContent.payload === 'object'
        ? { ...parsedContent.payload }
        : {};
    if (Array.isArray(parsedContent.tags) && !restoredPatch.tags) {
      restoredPatch.tags = parsedContent.tags;
    }

    const isCitePackage =
      manifest.extension === VZ_CITE_EXTENSION ||
      manifest.appId === VZ_CITE_FILE_FORMAT.appId ||
      manifest.mimeType === VZ_CITE_MIME_TYPE ||
      isVzCitationLibraryDocLike({ type: docType, tags: restoredPatch.tags });

    if (isCitePackage) {
      const existingTags = Array.isArray(restoredPatch.tags) ? restoredPatch.tags : [];
      if (!existingTags.some((t) => String(t).toLowerCase() === 'vz-cite-library')) {
        restoredPatch.tags = ['vz-cite-library', ...existingTags];
      }
    }

    const format = isCitePackage ? VZ_CITE_FILE_FORMAT : getVzFileFormat(docType);

    // Extract any embedded assets from assets/*
    const restoredAssets: VzRestoredEmbeddedAsset[] = [];
    if (Array.isArray(manifest.embeddedAssets)) {
      for (const meta of manifest.embeddedAssets) {
        if (!meta?.zipEntry || !meta.zipEntry.startsWith('assets/') || meta.zipEntry.includes('..')) {
          continue;
        }
        const entryFile = zip.file(meta.zipEntry);
        if (!entryFile) continue;
        const assetBytes = await entryFile.async('uint8array');
        const assetSha = await computeSha256Hex(assetBytes);
        if (meta.sha256 && assetSha !== meta.sha256) continue;
        const fileName = meta.zipEntry.replace(/^assets\//, '');
        restoredAssets.push({
          assetPath: meta.assetPath || `/assets/${fileName}`,
          originalRef: meta.originalRef || `/api/assets/file/${fileName}`,
          fileName,
          mimeType: meta.mimeType || 'application/octet-stream',
          bytes: assetBytes,
          sha256: assetSha,
        });
      }
    }

    const canonicalPayloadSha256 = await computeCanonicalDocPayloadSha256({
      type: docType,
      payload: restoredPatch,
    });

    return {
      kind: 'package',
      format,
      manifest: {
        ...manifest,
        canonicalPayloadSha256: manifest.canonicalPayloadSha256 || canonicalPayloadSha256,
      },
      restoredDoc: {
        type: docType,
        title: parsedContent.title || manifest.title || fallbackFileName || format.appName.en,
        folder: parsedContent.folder || manifest.folder || (isCitePackage ? 'VZ Cite Libraries' : 'Impor VZ Desk'),
        patch: restoredPatch,
      },
      restoredAssets,
      checksumVerified: Boolean(manifest.contentSha256 && actualSha256 === manifest.contentSha256),
      canonicalPayloadSha256,
    };
  }

  // 2. JSON Text Containers (.vzdesk cloud shortcut OR legacy .vzdoc.json / .vzcite.json v1)
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim();
  } catch {
    throw new Error('Format berkas biner tidak dikenali sebagai ekosistem VZ Desk.');
  }

  if (!text.startsWith('{') && !text.startsWith('[')) {
    throw new Error('Berkas tidak dikenali sebagai paket .vz*, pintasan .vzdesk, atau .vzdoc.json.');
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(text);
  } catch {
    throw new Error('Struktur JSON di dalam berkas VZ Desk tidak valid.');
  }

  const parsed =
    parsedRaw && typeof parsedRaw === 'object' && !Array.isArray(parsedRaw)
      ? (parsedRaw as Record<string, unknown>)
      : {};

  // 2a. Universal Cloud Shortcut (.vzdesk)
  if (parsed.schema === VZ_SHORTCUT_SCHEMA && parsed.kind === 'cloud_shortcut') {
    const appType = parsed.appType as DeskDocType;
    const docId = String(parsed.docId || '').trim();
    const url = String(parsed.url || '').trim();
    if (!appType || !VALID_DOC_TYPES.has(appType) || !docId || !isTrustedVzShortcutUrl(url)) {
      throw new Error('Pintasan .vzdesk tidak valid atau mengarah ke domain di luar *.vz.gay.');
    }
    const isCiteShortcut =
      parsed.nativeExtension === VZ_CITE_EXTENSION ||
      parsed.subdomain === VZ_CITE_SUBDOMAIN;
    const format = isCiteShortcut ? VZ_CITE_FILE_FORMAT : getVzFileFormat(appType);
    const shortcut: VzCloudShortcutEnvelope = {
      schema: VZ_SHORTCUT_SCHEMA,
      schemaVersion: VZ_SHORTCUT_SCHEMA_VERSION,
      kind: 'cloud_shortcut',
      docId,
      appType,
      appName: String(parsed.appName || format.appName.en),
      nativeExtension: String(parsed.nativeExtension || format.extension),
      subdomain: String(parsed.subdomain || format.subdomain),
      url,
      publicUrl:
        typeof parsed.publicUrl === 'string' && isTrustedVzShortcutUrl(parsed.publicUrl)
          ? parsed.publicUrl
          : undefined,
      title: String(parsed.title || fallbackFileName || format.appName.en),
      folder: String(parsed.folder || 'Workspace'),
      ownerName: typeof parsed.ownerName === 'string' ? parsed.ownerName : undefined,
      ownerEmail: typeof parsed.ownerEmail === 'string' ? parsed.ownerEmail : undefined,
      createdAt: String(parsed.createdAt || new Date().toISOString()),
      updatedAt: String(parsed.updatedAt || new Date().toISOString()),
      exportedAt: String(parsed.exportedAt || new Date().toISOString()),
    };
    return {
      kind: 'shortcut',
      format,
      shortcut,
    };
  }

  // 2b. Legacy v1 JSON Envelope (.vzdoc.json)
  if (
    parsed.envelope === 'vz-desk-doc-payload-v1' &&
    typeof parsed.type === 'string' &&
    VALID_DOC_TYPES.has(parsed.type as DeskDocType) &&
    parsed.payload &&
    typeof parsed.payload === 'object'
  ) {
    const docType = parsed.type as DeskDocType;
    const format = getVzFileFormat(docType);
    const patch = parsed.payload as Partial<DeskDocument>;
    const canonicalPayloadSha256 = await computeCanonicalDocPayloadSha256({
      type: docType,
      payload: patch,
    });
    return {
      kind: 'legacy_v1',
      format,
      restoredDoc: {
        type: docType,
        title: String(parsed.title || fallbackFileName || format.appName.en),
        folder: typeof parsed.folder === 'string' ? parsed.folder : 'Impor VZ Desk',
        patch,
      },
      canonicalPayloadSha256,
    };
  }

  // 2c. Legacy v1 VZ Cite JSON (.vzcite.json) backward compatibility
  const legacyCiteItemsRaw = Array.isArray(parsedRaw)
    ? parsedRaw
    : parsed.format === 'vz-cite-library' && Array.isArray(parsed.items)
    ? parsed.items
    : typeof fallbackFileName === 'string' &&
      fallbackFileName.toLowerCase().endsWith('.vzcite.json') &&
      (Array.isArray(parsed.items) || Array.isArray(parsed.citations))
    ? (parsed.items as unknown[]) || (parsed.citations as unknown[])
    : null;

  if (Array.isArray(legacyCiteItemsRaw)) {
    const validItems = legacyCiteItemsRaw.filter(
      (item): item is NonNullable<DeskDocument['docSettings']>['citations'] extends
        | { items: Array<infer U> }
        | undefined
        ? U
        : never =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as { title?: unknown }).title === 'string' &&
        Array.isArray((item as { authors?: unknown }).authors)
    );
    const style =
      typeof parsed.style === 'string' &&
      ['apa', 'ieee', 'harvard', 'chicago', 'mla', 'vancouver'].includes(parsed.style)
        ? (parsed.style as NonNullable<
            NonNullable<DeskDocument['docSettings']>['citations']
          >['style'])
        : 'apa';
    const title =
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim()
        : `Pustaka Sitasi VZ Cite (${validItems.length} Referensi · ${style.toUpperCase()})`;
    const patch: Partial<DeskDocument> = {
      tags: ['vz-cite-library', 'sitasi', style],
      docContent: `# ${title}\n\n> Berkas Pustaka Sitasi bersama dari **cite.vz.gay** · Gaya: **${style.toUpperCase()}** · Total **${validItems.length}** referensi.\n`,
      docSettings: {
        citations: {
          style,
          autoAppendBibliography: true,
          items: validItems,
        },
      },
    };
    const canonicalPayloadSha256 = await computeCanonicalDocPayloadSha256({
      type: 'docs',
      payload: patch,
    });
    return {
      kind: 'legacy_v1',
      format: VZ_CITE_FILE_FORMAT,
      restoredDoc: {
        type: 'docs',
        title,
        folder: 'VZ Cite Libraries',
        patch,
      },
      canonicalPayloadSha256,
    };
  }

  throw new Error('Format berkas JSON tidak cocok dengan standar VZ Desk v2, .vzdesk, atau .vzdoc.json.');
}

/**
 * Re-hydrates any embedded assets unpacked from a .vz* ZIP package into local workspace asset storage
 * so images embedded offline appear immediately in the editor even without R2 connectivity.
 */
export function hydrateEmbeddedAssetsToLocalWorkspace(
  assets: VzRestoredEmbeddedAsset[],
  ownerEmail = 'local@vz.gay'
): number {
  if (!assets.length || typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return 0;
  }
  try {
    const existing = loadWorkspaceAssets();
    const byHash = new Set(existing.map((a) => a.sha256));
    const byRef = new Set(existing.map((a) => a.remoteUrl || a.virtualPath));
    const added: WorkspaceAssetItem[] = [];
    const now = new Date().toISOString();

    for (const asset of assets) {
      if (byHash.has(asset.sha256) || byRef.has(asset.originalRef) || byRef.has(asset.assetPath)) {
        continue;
      }
      const lowerMime = asset.mimeType.toLowerCase();
      const format: WorkspaceAssetItem['format'] = lowerMime.includes('webp')
        ? 'webp'
        : lowerMime.includes('avif')
        ? 'avif'
        : lowerMime.includes('jxl')
        ? 'jxl'
        : lowerMime.includes('png')
        ? 'png'
        : lowerMime.includes('gif')
        ? 'gif'
        : lowerMime.includes('svg')
        ? 'svg'
        : 'jpeg';

      added.push({
        id: `vzpkg-${asset.sha256.slice(0, 12)}`,
        fileName: asset.fileName,
        virtualPath: asset.assetPath,
        mimeType: asset.mimeType,
        format,
        sizeBytes: asset.bytes.byteLength,
        sha256: asset.sha256,
        dataUrl: binaryToDataUrl(asset.bytes, asset.mimeType),
        remoteUrl: asset.originalRef,
        storageBackend: 'local',
        uploadedAt: now,
      });
      byHash.add(asset.sha256);
    }

    if (added.length > 0) {
      const allRaw = loadAllWorkspaceAssetsRaw();
      saveAllWorkspaceAssetsRaw([...added, ...allRaw]);
    }
    return added.length;
  } catch {
    return 0;
  }
}

let vzEcosystemAuthTokenProvider: (() => Promise<string | null>) | null = null;

export function setVzEcosystemAuthTokenProvider(
  provider: (() => Promise<string | null>) | null
): void {
  vzEcosystemAuthTokenProvider = provider;
}

export async function downloadDeskNativePackage(doc: DeskDocument): Promise<{
  fileName: string;
  extension: string;
  byteSize: number;
  embeddedAssetCount: number;
}> {
  let targetDoc = doc;
  const bearerToken = vzEcosystemAuthTokenProvider
    ? (await vzEcosystemAuthTokenProvider().catch(() => null)) || undefined
    : undefined;

  // Guard against exporting a lazy-loaded summary stub from Beranda / VZ Data
  if (targetDoc.payloadHydrated === false && targetDoc.id && typeof fetch === 'function') {
    try {
      const headers: Record<string, string> = {};
      if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
      const res = await fetch(`/api/documents/${encodeURIComponent(targetDoc.id)}`, {
        headers,
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as { document?: DeskDocument };
        if (data.document) targetDoc = data.document;
      }
    } catch {
      // Proceed with available data if offline
    }
  }

  const pkg = await buildVzNativePackage(targetDoc, { bearerToken });
  downloadBlobFile(pkg.fileName, pkg.bytes, pkg.format.mimeType);
  return {
    fileName: pkg.fileName,
    extension: pkg.format.extension,
    byteSize: pkg.bytes.byteLength,
    embeddedAssetCount: pkg.manifest.embeddedAssets.length,
  };
}

export function downloadDeskCloudShortcut(doc: DeskDocument): {
  fileName: string;
  subdomain: string;
  url: string;
} {
  const res = buildVzCloudShortcut(doc);
  downloadBlobFile(res.fileName, res.bytes, res.mimeType);
  return {
    fileName: res.fileName,
    subdomain: res.shortcut.subdomain,
    url: res.shortcut.url,
  };
}

export const CITE_PERSONAL_LIBRARY_STORAGE_KEY = 'vz_cite_personal_library_v1' as const;

/**
 * Builds a VZ Open Package v2 `.vzcite` ZIP container (`application/vnd.vzdesk.cite+zip`)
 * for a VZ Cite academic reference library (`cite.vz.gay`).
 */
export async function buildVzCitationLibraryPackage(params: {
  items: CitationItem[];
  style: CitationStyleId;
  title?: string;
}): Promise<{
  bytes: Uint8Array;
  fileName: string;
  format: VzFileFormatSpec;
  manifest: VzPackageManifest;
}> {
  const now = new Date().toISOString();
  const safeTitle =
    (params.title && params.title.trim().slice(0, 120)) ||
    `vz-cite-library`;
  const bibliographyMd = buildFormattedBibliographyMarkdown(params.items, params.style);
  const docContent = `# ${safeTitle}\n\n> Berkas Pustaka Sitasi dari **cite.vz.gay** · Gaya: **${params.style.toUpperCase()}** · Total **${params.items.length}** referensi.\n\n${bibliographyMd}\n`;

  const pseudoDoc: DeskDocument = {
    id: `cite-pkg-${Date.now().toString(36)}`,
    type: 'docs',
    title: safeTitle,
    folder: 'VZ Cite Libraries',
    tags: ['vz-cite-library', 'sitasi', params.style],
    starred: false,
    version: 1,
    ownerName: 'VZ Cite',
    ownerEmail: 'cite@vz.gay',
    createdAt: now,
    updatedAt: now,
    docContent,
    docSettings: {
      citations: {
        style: params.style,
        autoAppendBibliography: true,
        items: params.items.map((c) => ({ ...c, authors: [...c.authors] })),
      },
    },
    sharing: {
      visibility: 'private',
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken: '',
      unlistedCanEdit: false,
    },
  };

  return buildVzNativePackage(pseudoDoc, { skipAssetEmbedding: true });
}

export async function downloadVzCitationLibraryPackage(params: {
  items: CitationItem[];
  style: CitationStyleId;
  title?: string;
}): Promise<{
  fileName: string;
  extension: string;
  byteSize: number;
}> {
  const pkg = await buildVzCitationLibraryPackage(params);
  downloadBlobFile(pkg.fileName, pkg.bytes, pkg.format.mimeType);
  return {
    fileName: pkg.fileName,
    extension: pkg.format.extension,
    byteSize: pkg.bytes.byteLength,
  };
}

/**
 * Dual-format citation file parser for VZ Cite (`cite.vz.gay`) and VZ Docs Citation Manager:
 * - Native `.vzcite` ZIP Open Package v2 (extracts `docSettings.citations.items` + `style`)
 * - Legacy `.vzcite.json` / `.json` citation arrays or objects (full backward compatibility)
 * - `.ris` (Mendeley / Zotero) and `.bib` (BibTeX)
 */
export async function parseCitationImportBytes(
  bytes: Uint8Array,
  fileName = ''
): Promise<{
  items: CitationItem[];
  style?: CitationStyleId;
  sourceKind: 'vzcite_zip' | 'vzcite_json' | 'ris' | 'bib';
}> {
  const lower = String(fileName || '').trim().toLowerCase();

  if (isZipMagicBytes(bytes)) {
    const parsed = await parseVzEcosystemFile(bytes, fileName);
    if (parsed.kind === 'package') {
      const items = parsed.restoredDoc.patch.docSettings?.citations?.items || [];
      const style = parsed.restoredDoc.patch.docSettings?.citations?.style;
      return {
        items,
        style,
        sourceKind: 'vzcite_zip',
      };
    }
    return { items: [], sourceKind: 'vzcite_zip' };
  }

  const text = new TextDecoder('utf-8').decode(bytes).trim();
  if (
    lower.endsWith('.vzcite.json') ||
    lower.endsWith('.vzcite') ||
    lower.endsWith('.json') ||
    text.startsWith('{') ||
    text.startsWith('[')
  ) {
    try {
      const raw = JSON.parse(text) as
        | {
            items?: CitationItem[];
            citations?: CitationItem[];
            style?: CitationStyleId;
            payload?: Partial<DeskDocument>;
          }
        | CitationItem[];
      const arr = Array.isArray(raw)
        ? raw
        : Array.isArray(raw?.items)
        ? raw.items
        : Array.isArray(raw?.citations)
        ? raw.citations
        : Array.isArray(raw?.payload?.docSettings?.citations?.items)
        ? raw.payload.docSettings.citations.items
        : [];
      const valid = arr.filter(
        (item): item is CitationItem =>
          Boolean(item) && typeof item.title === 'string' && Array.isArray(item.authors)
      );
      const style =
        !Array.isArray(raw) && typeof raw?.style === 'string' ? raw.style : undefined;
      if (valid.length > 0 || lower.endsWith('.json') || lower.endsWith('.vzcite')) {
        return { items: valid, style, sourceKind: 'vzcite_json' };
      }
    } catch {
      // If a .vzcite file was not valid JSON, fall through to RIS/BibTeX check
    }
  }

  if (lower.endsWith('.ris') || /^TY\s+-/m.test(text)) {
    return { items: parseRisToCitations(text), sourceKind: 'ris' };
  }

  return { items: parseBibtexToCitations(text), sourceKind: 'bib' };
}

/**
 * Merges any CitationItem entries from an imported `.vzcite` package into the user's
 * personal `cite.vz.gay` localStorage library (`vz_cite_personal_library_v1`) without duplicates.
 */
export function syncRestoredCitationsToLocalLibrary(items: CitationItem[]): number {
  if (!Array.isArray(items) || items.length === 0) return 0;
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(CITE_PERSONAL_LIBRARY_STORAGE_KEY);
    const existing: CitationItem[] = raw ? (JSON.parse(raw) as CitationItem[]) : [];
    const safeExisting = Array.isArray(existing) ? existing : [];
    const seenKeys = new Set(
      safeExisting.map((c) => (c.doi || c.bibtexKey || c.title).trim().toLowerCase())
    );
    const added: CitationItem[] = [];
    for (const item of items) {
      if (!item || typeof item.title !== 'string' || !Array.isArray(item.authors)) continue;
      const key = (item.doi || item.bibtexKey || item.title).trim().toLowerCase();
      if (!key || seenKeys.has(key)) continue;
      seenKeys.add(key);
      added.push(item);
    }
    if (added.length > 0 || safeExisting.length === 0) {
      const merged = [...added, ...safeExisting];
      window.localStorage.setItem(CITE_PERSONAL_LIBRARY_STORAGE_KEY, JSON.stringify(merged));
      window.dispatchEvent(new CustomEvent('vz:cite-library-updated'));
    }
    return added.length;
  } catch {
    return 0;
  }
}

/**
 * Generates PWA `file_handlers` manifest definitions strictly for the 17 native VZ Desk extensions + .vzcite + .vzdesk
 * (Excludes generic application/json or ANY .json extension including .vzdoc.json / .vzcite.json
 * so installing the PWA never hijacks developer .json files in OS).
 */
export function buildPwaFileHandlersSpec(hostContext?: HostContext | null): Array<{
  action: string;
  accept: Record<string, string[]>;
}> {
  const accept: Record<string, string[]> = {};
  if (hostContext?.mode === 'app' && hostContext.appType) {
    const fmt = getVzFileFormat(hostContext.appType);
    accept[fmt.mimeType] = [fmt.extension];
    accept[VZ_SHORTCUT_MIME_TYPE] = [VZ_SHORTCUT_EXTENSION];
  } else if (hostContext?.mode === 'cite') {
    accept[VZ_CITE_MIME_TYPE] = [VZ_CITE_EXTENSION];
    accept[VZ_SHORTCUT_MIME_TYPE] = [VZ_SHORTCUT_EXTENSION];
  } else if (hostContext?.mode === 'anf') {
    accept['application/vnd.vzdesk.anf+octet-stream'] = ['.anf'];
    accept[VZ_SHORTCUT_MIME_TYPE] = [VZ_SHORTCUT_EXTENSION];
  } else {
    for (const fmt of VZ_FILE_FORMATS) {
      accept[fmt.mimeType] = [fmt.extension];
    }
    accept[VZ_CITE_MIME_TYPE] = [VZ_CITE_EXTENSION];
    accept[VZ_SHORTCUT_MIME_TYPE] = [VZ_SHORTCUT_EXTENSION];
  }
  return [
    {
      action: '/',
      accept,
    },
  ];
}

export type VzHostImportValidationResult =
  | {
      allowed: true;
      redirectShortcutUrl?: string;
      redirectSubdomain?: string;
    }
  | {
      allowed: false;
      reason: string;
      targetSubdomain: string;
      expectedExtension: string;
      actualExtension: string;
    };

/**
 * Validates an imported `.vz*` package or `.vzdesk` universal shortcut against the active subdomain:
 * - On Hub (`desk.vz.gay`) and VZ Data (`data.vz.gay`), all 17 `.vz*` packages and `.vzdesk` shortcuts are accepted.
 * - On a dedicated subdomain (`forms.vz.gay`, `docs.vz.gay`, `cite.vz.gay`, etc.):
 *   1. Universal `.vzdesk` shortcuts pointing to another subdomain return `allowed: true` with `redirectShortcutUrl`
 *      so the browser automatically redirects to the shortcut's target subdomain.
 *   2. Native `.vz*` packages belonging to a different app are rejected (`allowed: false`) with a localized message
 *      directing the user to the correct app subdomain.
 */
export function validateVzImportForHostContext(
  parsed: ParsedVzEcosystemFile,
  hostContext?: HostContext | null,
  lang: Language = 'id'
): VzHostImportValidationResult {
  if (!hostContext || hostContext.mode === 'hub' || hostContext.mode === 'data' || hostContext.mode === 'ugc' || hostContext.mode === 'unlisted') {
    return { allowed: true };
  }

  if (parsed.kind === 'shortcut') {
    const targetSubdomain = parsed.shortcut.subdomain;
    if (hostContext.mode === 'app' && hostContext.appType) {
      const currentSubdomain = APP_SUBDOMAIN_MAP[hostContext.appType];
      if (parsed.shortcut.appType !== hostContext.appType || targetSubdomain !== currentSubdomain) {
        return {
          allowed: true,
          redirectShortcutUrl: parsed.shortcut.url,
          redirectSubdomain: targetSubdomain,
        };
      }
      return { allowed: true };
    }
    if (hostContext.mode === 'cite') {
      if (targetSubdomain !== VZ_CITE_SUBDOMAIN) {
        return {
          allowed: true,
          redirectShortcutUrl: parsed.shortcut.url,
          redirectSubdomain: targetSubdomain,
        };
      }
      return { allowed: true };
    }
    if (hostContext.mode === 'anf') {
      return {
        allowed: true,
        redirectShortcutUrl: parsed.shortcut.url,
        redirectSubdomain: targetSubdomain,
      };
    }
    return { allowed: true };
  }

  // Package (.vz*) or legacy_v1 (.vzdoc.json)
  const isCitePackage =
    parsed.format.extension === VZ_CITE_EXTENSION ||
    isVzCitationLibraryDocLike({
      type: parsed.restoredDoc.type,
      tags: parsed.restoredDoc.patch.tags,
    });
  const actualFmt = isCitePackage
    ? VZ_CITE_FILE_FORMAT
    : getVzFileFormat(parsed.restoredDoc.type);

  if (hostContext.mode === 'app' && hostContext.appType) {
    const expectedFmt = getVzFileFormat(hostContext.appType);
    if (!isCitePackage && parsed.restoredDoc.type === hostContext.appType) {
      return { allowed: true };
    }
    return {
      allowed: false,
      targetSubdomain: actualFmt.subdomain,
      expectedExtension: expectedFmt.extension,
      actualExtension: actualFmt.extension,
      reason:
        lang === 'id'
          ? `Subdomain ${expectedFmt.subdomain} hanya menerima berkas ${expectedFmt.extension} dan pintasan ${VZ_SHORTCUT_EXTENSION}. Berkas ${actualFmt.extension} (${actualFmt.appName.id}) ditolak di subdomain ini — silakan buka di ${actualFmt.subdomain} atau portal utama desk.vz.gay.`
          : `Subdomain ${expectedFmt.subdomain} only accepts ${expectedFmt.extension} files and ${VZ_SHORTCUT_EXTENSION} shortcuts. ${actualFmt.extension} (${actualFmt.appName.en}) is rejected here — please open it on ${actualFmt.subdomain} or the main desk.vz.gay Hub.`,
    };
  }

  if (hostContext.mode === 'cite') {
    if (isCitePackage) {
      return { allowed: true };
    }
    return {
      allowed: false,
      targetSubdomain: actualFmt.subdomain,
      expectedExtension: VZ_CITE_EXTENSION,
      actualExtension: actualFmt.extension,
      reason:
        lang === 'id'
          ? `Subdomain cite.vz.gay hanya menerima pustaka referensi ${VZ_CITE_EXTENSION} dan pintasan ${VZ_SHORTCUT_EXTENSION}. Berkas ${actualFmt.extension} (${actualFmt.appName.id}) harus dibuka di ${actualFmt.subdomain} atau desk.vz.gay.`
          : `Subdomain cite.vz.gay only accepts ${VZ_CITE_EXTENSION} reference libraries and ${VZ_SHORTCUT_EXTENSION} shortcuts. Open ${actualFmt.extension} (${actualFmt.appName.en}) on ${actualFmt.subdomain} or desk.vz.gay.`,
    };
  }

  if (hostContext.mode === 'anf') {
    return {
      allowed: false,
      targetSubdomain: actualFmt.subdomain,
      expectedExtension: '.anf',
      actualExtension: actualFmt.extension,
      reason:
        lang === 'id'
          ? `Subdomain anf.vz.gay hanya menerima brankas terenkripsi .anf dan pintasan ${VZ_SHORTCUT_EXTENSION}. Berkas ${actualFmt.extension} harus dibuka di ${actualFmt.subdomain} atau desk.vz.gay.`
          : `Subdomain anf.vz.gay only accepts .anf encrypted vaults and ${VZ_SHORTCUT_EXTENSION} shortcuts. Open ${actualFmt.extension} on ${actualFmt.subdomain} or desk.vz.gay.`,
    };
  }

  return { allowed: true };
}

export function formatExtensionCatalogBadge(docType: DeskDocType, _lang?: Language): string {
  return getVzFileFormat(docType).extension;
}

export function getAllSuiteFormatsCount(): number {
  // Sanity helper tying VZ_FILE_FORMATS directly to VZ_DESK_SUITE_APPS
  return Math.min(VZ_FILE_FORMATS.length, VZ_DESK_SUITE_APPS.length);
}

// ============================================================================
// SMART .vz* EXECUTION: MULTI-APP URL REWRITING, AUTOMATIC R2 ASSET UPLOAD,
// HASH+STRUCTURE ANTI-DUPLICATE RESOLUTION & LOCAL READ-ONLY ZERO-UPLOAD MODE
// ============================================================================

function replaceRefsInText(text: string, refMap: Record<string, string>): string {
  let out = text;
  for (const [oldRef, newRef] of Object.entries(refMap)) {
    if (oldRef && newRef && oldRef !== newRef && out.includes(oldRef)) {
      out = out.split(oldRef).join(newRef);
    }
  }
  return out;
}

function replaceExactOrEmbeddedRef(url: string | undefined, refMap: Record<string, string>): string | undefined {
  if (!url) return url;
  if (refMap[url]) return refMap[url];
  return replaceRefsInText(url, refMap);
}

/**
 * Rewrites embedded asset URLs/virtualPaths across all 17 VZ Desk app payloads
 * (Docs, Design, Press, Forms, Presentations, Diary) after uploading to R2 or creating
 * ephemeral in-memory previews for Local Read-Only Mode.
 */
export function rewriteAssetReferencesInDocPatch(
  patch: Partial<DeskDocument>,
  refMap: Record<string, string>
): Partial<DeskDocument> {
  if (!patch || Object.keys(refMap).length === 0) return patch;
  const next: Partial<DeskDocument> = { ...patch };

  if (typeof next.docContent === 'string') {
    next.docContent = replaceRefsInText(next.docContent, refMap);
  }
  if (next.presentationData?.markdown) {
    next.presentationData = {
      ...next.presentationData,
      markdown: replaceRefsInText(next.presentationData.markdown, refMap),
    };
  }
  if (next.diaryData?.entries?.length) {
    next.diaryData = {
      ...next.diaryData,
      entries: next.diaryData.entries.map((entry) => ({
        ...entry,
        body: replaceRefsInText(entry.body || '', refMap),
      })),
    };
  }
  if (next.designData?.layers?.length) {
    next.designData = {
      ...next.designData,
      layers: next.designData.layers.map((layer) =>
        layer.imageUrl
          ? { ...layer, imageUrl: replaceExactOrEmbeddedRef(layer.imageUrl, refMap) }
          : layer
      ),
    };
  }
  if (next.pressData?.sections?.length) {
    next.pressData = {
      ...next.pressData,
      sections: next.pressData.sections.map((sec) => ({
        ...sec,
        imageUrl: replaceExactOrEmbeddedRef(sec.imageUrl, refMap),
        body: replaceRefsInText(sec.body || '', refMap),
      })),
    };
  }
  if (next.formData) {
    next.formData = {
      ...next.formData,
      fields: (next.formData.fields || []).map((field) =>
        field.imageUrl
          ? { ...field, imageUrl: replaceExactOrEmbeddedRef(field.imageUrl, refMap) }
          : field
      ),
      theme: next.formData.theme?.bannerImageUrl
        ? {
            ...next.formData.theme,
            bannerImageUrl: replaceExactOrEmbeddedRef(next.formData.theme.bannerImageUrl, refMap),
          }
        : next.formData.theme,
    };
  }
  return next;
}

/**
 * Automatically uploads every valid image binary from a `.vz*` package's `assets/*` folder
 * into Cloudflare R2 via `/api/assets` (with SHA-256 deduplication and magic-byte verification),
 * returning a `refMap` to rewrite document references cleanly to the user's R2 URLs.
 */
export async function uploadRestoredPackageAssetsToR2(
  assets: VzRestoredEmbeddedAsset[],
  options?: {
    bearerToken?: string;
    fetchImpl?: typeof fetch;
    ownerEmail?: string;
  }
): Promise<{
  uploadedCount: number;
  deduplicatedCount: number;
  r2Count: number;
  localFallbackCount: number;
  refMap: Record<string, string>;
}> {
  const refMap: Record<string, string> = {};
  if (!assets.length) {
    return { uploadedCount: 0, deduplicatedCount: 0, r2Count: 0, localFallbackCount: 0, refMap };
  }

  const doFetch = options?.fetchImpl || (typeof fetch === 'function' ? fetch : undefined);
  let uploadedCount = 0;
  let deduplicatedCount = 0;
  let r2Count = 0;
  let localFallbackCount = 0;
  const fallbackAssets: VzRestoredEmbeddedAsset[] = [];

  for (const asset of assets) {
    const check = detectAndValidateImageBinary(asset.fileName, asset.mimeType, asset.bytes);
    if (!check.valid) continue;

    let uploadedUrl: string | null = null;
    if (doFetch) {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (options?.bearerToken) {
          headers.Authorization = `Bearer ${options.bearerToken}`;
        }
        const res = await doFetch('/api/assets', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            fileName: asset.fileName,
            mimeType: check.mimeType || asset.mimeType,
            base64: bytesToBase64(asset.bytes),
            originalSha256: asset.sha256,
            originalSizeBytes: asset.bytes.byteLength,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            status?: string;
            item?: WorkspaceAssetItem;
            r2Stored?: boolean;
          };
          if (data.item?.remoteUrl) {
            uploadedUrl = data.item.remoteUrl;
            r2Count += 1;
            if (data.status === 'reused_identical_hash' || data.status === 'restored_from_trash') {
              deduplicatedCount += 1;
            } else {
              uploadedCount += 1;
            }
          }
        }
      } catch {
        // Offline or network error -> fall back below
      }
    }

    if (uploadedUrl) {
      if (asset.originalRef) refMap[asset.originalRef] = uploadedUrl;
      if (asset.assetPath) refMap[asset.assetPath] = uploadedUrl;
    } else {
      fallbackAssets.push(asset);
      const dataUrl = binaryToDataUrl(asset.bytes, check.mimeType || asset.mimeType);
      if (asset.originalRef) refMap[asset.originalRef] = dataUrl;
      if (asset.assetPath) refMap[asset.assetPath] = dataUrl;
      localFallbackCount += 1;
    }
  }

  if (fallbackAssets.length > 0) {
    hydrateEmbeddedAssetsToLocalWorkspace(fallbackAssets, options?.ownerEmail);
  }

  return { uploadedCount, deduplicatedCount, r2Count, localFallbackCount, refMap };
}

/**
 * Hydrates embedded assets from a `.vz*` package strictly in memory (ephemeral Data URLs)
 * for Local Read-Only Mode — ZERO R2 upload, ZERO localStorage write, ZERO SSO account quota used.
 */
export function hydrateRestoredAssetsForLocalReadOnlyPreview(
  assets: VzRestoredEmbeddedAsset[],
  patch: Partial<DeskDocument>
): { patch: Partial<DeskDocument>; previewAssetCount: number } {
  if (!assets.length) return { patch, previewAssetCount: 0 };
  const refMap: Record<string, string> = {};
  let previewAssetCount = 0;
  for (const asset of assets) {
    const check = detectAndValidateImageBinary(asset.fileName, asset.mimeType, asset.bytes);
    if (!check.valid) continue;
    const dataUrl = binaryToDataUrl(asset.bytes, check.mimeType || asset.mimeType);
    if (asset.originalRef) refMap[asset.originalRef] = dataUrl;
    if (asset.assetPath) refMap[asset.assetPath] = dataUrl;
    previewAssetCount += 1;
  }
  return {
    patch: rewriteAssetReferencesInDocPatch(patch, refMap),
    previewAssetCount,
  };
}

export type VzWorkspaceMatchKind =
  | 'owned_exact'
  | 'owned_modified'
  | 'shared_edit_exact'
  | 'shared_edit_modified'
  | 'shared_view_only'
  | 'external_new';

export interface VzWorkspaceMatchResolution {
  kind: VzWorkspaceMatchKind;
  matchedDoc?: DeskDocument;
  senderName?: string;
  senderEmail?: string;
  hashMatches: boolean;
  idMatches: boolean;
}

/**
 * Verifies a parsed `.vz*` package against the user's current workspace (Owned + Shared-with-Me)
 * using both `sourceDocId` AND deterministic `canonicalPayloadSha256` + structural type matching
 * to prevent duplicate uploads and offer smart View-Only / Read-Only / Copy choices.
 */
export async function resolveVzPackageAgainstWorkspace(
  parsed: Extract<ParsedVzEcosystemFile, { kind: 'package' | 'legacy_v1' }>,
  workspaceDocs: DeskDocument[],
  currentUser?: { sub?: string; email?: string; name?: string } | null
): Promise<VzWorkspaceMatchResolution> {
  const sourceDocId = parsed.kind === 'package' ? parsed.manifest.sourceDocId : undefined;
  const manifestOwnerName = parsed.kind === 'package' ? parsed.manifest.ownerName : undefined;
  const manifestOwnerEmail = parsed.kind === 'package' ? parsed.manifest.ownerEmail : undefined;
  const targetType = parsed.restoredDoc.type;
  const targetHash = parsed.canonicalPayloadSha256;

  const callerSub = (currentUser?.sub || '').trim();
  const callerEmail = normalizeSsoEmail(currentUser?.email || '');

  const activeDocs = workspaceDocs.filter((d) => !d.deletedAt && d.type === targetType);

  const getDocCanonicalHash = async (doc: DeskDocument): Promise<string | null> => {
    if (doc.storageMeta?.canonicalPayloadSha256) {
      return doc.storageMeta.canonicalPayloadSha256;
    }
    if (doc.payloadHydrated === false) {
      return null;
    }
    return computeCanonicalDocPayloadSha256({ type: doc.type, payload: doc });
  };

  // 1. Primary lookup by `sourceDocId`
  let matchedDoc: DeskDocument | undefined = sourceDocId
    ? activeDocs.find((d) => d.id === sourceDocId)
    : undefined;
  let idMatches = Boolean(matchedDoc);
  let hashMatches = false;

  if (matchedDoc) {
    const existingHash = await getDocCanonicalHash(matchedDoc);
    if (existingHash) {
      hashMatches = existingHash === targetHash;
    } else if (
      parsed.kind === 'package' &&
      matchedDoc.version === parsed.manifest.version &&
      matchedDoc.updatedAt === parsed.manifest.updatedAt
    ) {
      hashMatches = true;
    }
  } else {
    // 2. Fallback structural + hash lookup across workspace docs of the same appType
    for (const candidate of activeDocs) {
      const candidateHash = await getDocCanonicalHash(candidate);
      if (candidateHash && candidateHash === targetHash) {
        matchedDoc = candidate;
        hashMatches = true;
        break;
      }
    }
  }

  if (!matchedDoc) {
    return {
      kind: 'external_new',
      senderName: manifestOwnerName,
      senderEmail: manifestOwnerEmail,
      hashMatches: false,
      idMatches: false,
    };
  }

  const docOwnerEmail = normalizeSsoEmail(matchedDoc.ownerEmail || '');
  const isOwned =
    Boolean(callerSub && matchedDoc.ownerSub && matchedDoc.ownerSub === callerSub) ||
    Boolean(callerEmail && docOwnerEmail && docOwnerEmail === callerEmail);

  const senderName = matchedDoc.ownerName || manifestOwnerName;
  const senderEmail = matchedDoc.ownerEmail || manifestOwnerEmail;

  if (isOwned) {
    return {
      kind: hashMatches ? 'owned_exact' : 'owned_modified',
      matchedDoc,
      senderName,
      senderEmail,
      hashMatches,
      idMatches,
    };
  }

  // Check shared permission level for Shared-with-Me documents
  const emailGrant = callerEmail
    ? matchedDoc.sharing?.allowedEmails?.find((g) => normalizeSsoEmail(g.email) === callerEmail)
    : undefined;
  const canEditShared =
    emailGrant?.role === 'editor' ||
    Boolean(matchedDoc.sharedBucketId) ||
    (matchedDoc.sharing?.visibility === 'unlisted' && Boolean(matchedDoc.sharing.unlistedCanEdit));

  if (canEditShared) {
    return {
      kind: hashMatches ? 'shared_edit_exact' : 'shared_edit_modified',
      matchedDoc,
      senderName,
      senderEmail,
      hashMatches,
      idMatches,
    };
  }

  return {
    kind: 'shared_view_only',
    matchedDoc,
    senderName,
    senderEmail,
    hashMatches,
    idMatches,
  };
}

export interface VzDocumentDiffSummary {
  titleChanged: boolean;
  cloudTitle: string;
  localTitle: string;
  cloudVersion: number;
  localVersion: number;
  cloudUpdatedAt: string;
  localUpdatedAt: string;
  cloudMetricLabel: string;
  localMetricLabel: string;
  cloudSnippet: string;
  localSnippet: string;
  changedFields: string[];
}

function summarizeDocPayloadForDiff(
  type: DeskDocType,
  patch: Partial<DeskDocument>,
  lang: Language = 'id'
): { metricLabel: string; snippet: string } {
  if (type === 'docs') {
    const text = (patch.docContent || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const words = text ? text.split(/\s+/).length : 0;
    return {
      metricLabel: `${words} ${lang === 'id' ? 'kata' : 'words'} · ${(patch.docContent || '').length} char`,
      snippet: text.slice(0, 180) || (lang === 'id' ? '(Dokumen kosong)' : '(Empty document)'),
    };
  }
  if (type === 'sheets') {
    const cells = patch.sheetData?.cells || {};
    const entries = Object.entries(cells).filter(([, v]) => String(v || '').trim().length > 0);
    return {
      metricLabel: `${entries.length} ${lang === 'id' ? 'sel terisi' : 'filled cells'}`,
      snippet:
        entries
          .slice(0, 6)
          .map(([k, v]) => `${k}: ${v}`)
          .join(' | ') || (lang === 'id' ? '(Lembar kosong)' : '(Empty sheet)'),
    };
  }
  if (type === 'presentations') {
    const md = patch.presentationData?.markdown || '';
    const slides = md.split(/\n---\n/).length;
    return {
      metricLabel: `${slides} slide · ${md.length} char`,
      snippet: md.replace(/\s+/g, ' ').trim().slice(0, 180) || '(Empty presentation)',
    };
  }
  if (type === 'diary') {
    const entries = patch.diaryData?.entries || [];
    return {
      metricLabel: `${entries.length} ${lang === 'id' ? 'entri jurnal' : 'journal entries'}`,
      snippet: entries.map((e) => e.title).join(', ').slice(0, 180) || '(No entries)',
    };
  }
  const raw = JSON.stringify(patch);
  return {
    metricLabel: `${raw.length.toLocaleString()} bytes`,
    snippet: raw.slice(0, 180),
  };
}

/**
 * Builds a side-by-side diff summary between an existing workspace document and an incoming `.vz*` package.
 */
export function computeVzDocumentDiffSummary(
  existingDoc: DeskDocument,
  parsed: Extract<ParsedVzEcosystemFile, { kind: 'package' | 'legacy_v1' }>,
  lang: Language = 'id'
): VzDocumentDiffSummary {
  const cloudSummary = summarizeDocPayloadForDiff(existingDoc.type, existingDoc, lang);
  const localSummary = summarizeDocPayloadForDiff(
    parsed.restoredDoc.type,
    parsed.restoredDoc.patch,
    lang
  );
  const localTitle = parsed.restoredDoc.title || existingDoc.title;
  const titleChanged = localTitle.trim() !== existingDoc.title.trim();
  const changedFields: string[] = [];
  if (titleChanged) {
    changedFields.push(lang === 'id' ? 'Judul Dokumen' : 'Document Title');
  }
  if (cloudSummary.snippet !== localSummary.snippet || cloudSummary.metricLabel !== localSummary.metricLabel) {
    changedFields.push(lang === 'id' ? 'Isi / Konten Utama' : 'Main Content / Payload');
  }
  if (
    existingDoc.type === 'docs' &&
    JSON.stringify(existingDoc.docSettings || {}) !==
      JSON.stringify(parsed.restoredDoc.patch.docSettings || {})
  ) {
    changedFields.push(lang === 'id' ? 'Tata Letak & Pengaturan Kertas' : 'Page Layout & Settings');
  }
  if (changedFields.length === 0) {
    changedFields.push(lang === 'id' ? 'Metadata / Waktu Ekspor' : 'Metadata / Export Timestamp');
  }

  return {
    titleChanged,
    cloudTitle: existingDoc.title,
    localTitle,
    cloudVersion: existingDoc.version || 1,
    localVersion: parsed.kind === 'package' ? parsed.manifest.version || 1 : 1,
    cloudUpdatedAt: existingDoc.updatedAt || '',
    localUpdatedAt:
      parsed.kind === 'package'
        ? parsed.manifest.updatedAt || parsed.manifest.exportedAt || ''
        : '',
    cloudMetricLabel: cloudSummary.metricLabel,
    localMetricLabel: localSummary.metricLabel,
    cloudSnippet: cloudSummary.snippet,
    localSnippet: localSummary.snippet,
    changedFields,
  };
}

