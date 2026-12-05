import { jsPDF } from 'jspdf';
import type {
  DeskDocument,
  DocMarginPreset,
  DocPageNumberFormat,
  DocPageNumberPosition,
  DocPageOrientation,
  DocPaperSize,
  DocPrintPlacement,
  Language,
  PdfTemplateConfig,
  PdfTemplateId,
} from '../types/desk';
import {
  applyMailMergeToMarkdown,
  buildFormattedBibliographyMarkdown,
} from './citationEngine';
import { downloadBlobFile, slugifyFilename } from './download';
import { prepareSvgXmlForRasterization } from './browserCompat';
import {
  markdownToSafeHtml,
  parseInlineTokens,
  parseMarkdownBlocks,
  splitSlides,
} from './markdownEngine';
import {
  computeOlsRegression,
  evaluateScientificExpr,
  exportDesignToSvg,
  exportDrawToSvg,
  exportMotionToAnimatedSvg,
} from './quantEngine';
import { colIndexToLetter, evaluateSheet, formatCellRef } from './sheetEngine';

export interface ResolvedPdfImage {
  dataUrl: string;
  format: 'JPEG' | 'PNG';
  width: number;
  height: number;
}

export interface PrintExportOptions {
  paperSize: DocPaperSize;
  customWidthMm?: number;
  customHeightMm?: number;
  orientation: DocPageOrientation;
  margin: DocMarginPreset;
  customMarginsMm?: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
  showPageNumbers: boolean;
  pageNumberFormat?: DocPageNumberFormat;
  titlePlacement?: DocPrintPlacement;
  pageNumberPlacement?: DocPrintPlacement;
  includeSpeakerNotes: boolean;
  diaryScope: 'all' | 'active';
  activeDiaryEntryId?: string;
  includeFormResponses: boolean;
  singleFormResponseId?: string;
  visualSnapshotDataUrl?: string;
  resolvedImages?: Record<string, ResolvedPdfImage>;
  pdfTemplate?: PdfTemplateConfig;
}

export const DEFAULT_PDF_TEMPLATE_CONFIG: PdfTemplateConfig = {
  templateId: 'standard',
  institution: '',
  author: '',
  letterNumber: '',
  recipient: '',
  academicTwoColumn: false,
  accentColor: '#1e40af',
  watermarkText: '',
  watermarkOpacity: 0.09,
};

export function sanitizePdfHexColor(hex?: string, fallback = '#1e40af'): string {
  const trimmed = (hex || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  }
  return fallback;
}

export function resolvePdfTemplateConfig(
  doc: DeskDocument,
  raw?: Partial<PdfTemplateConfig>,
  lang: Language = 'id'
): PdfTemplateConfig {
  const cov = doc.docSettings?.coverPage;
  const templateId: PdfTemplateId =
    raw?.templateId === 'academic_paper' ||
    raw?.templateId === 'business_report' ||
    raw?.templateId === 'formal_letter'
      ? raw.templateId
      : 'standard';

  const defaultAccentByTemplate: Record<PdfTemplateId, string> = {
    standard: '#1e40af',
    academic_paper: '#1e293b',
    business_report: '#1d4ed8',
    formal_letter: '#0f172a',
  };

  const rawOpacity = typeof raw?.watermarkOpacity === 'number' ? raw.watermarkOpacity : 0.09;
  const clampedOpacity = Math.max(0.03, Math.min(0.28, rawOpacity));

  return {
    templateId,
    institution:
      raw?.institution !== undefined
        ? raw.institution
        : cov?.institution ||
          (templateId === 'formal_letter'
            ? lang === 'id'
              ? 'DIREKTORAT OPERASIONAL · VZ DESK ENTERPRISE'
              : 'OPERATIONS DIRECTORATE · VZ DESK ENTERPRISE'
            : templateId === 'business_report'
            ? 'VZ Desk Enterprise Analytics'
            : templateId === 'academic_paper'
            ? lang === 'id'
              ? 'Fakultas Ilmu Komputer & Riset Terapan'
              : 'Faculty of Computer Science & Applied Research'
            : ''),
    author:
      raw?.author !== undefined
        ? raw.author
        : cov?.author || doc.ownerName || (lang === 'id' ? 'Tim Penyusun' : 'Author'),
    letterNumber:
      raw?.letterNumber !== undefined
        ? raw.letterNumber
        : templateId === 'formal_letter'
        ? '042/VZ-DESK/XI/2026'
        : '',
    recipient:
      raw?.recipient !== undefined
        ? raw.recipient
        : templateId === 'formal_letter'
        ? lang === 'id'
          ? 'Yth. Pimpinan Divisi / Mitra Kerja'
          : 'To: Division Leadership / Partners'
        : '',
    academicTwoColumn: Boolean(raw?.academicTwoColumn),
    accentColor: sanitizePdfHexColor(raw?.accentColor, defaultAccentByTemplate[templateId]),
    watermarkText: (raw?.watermarkText || '').trim().slice(0, 48),
    watermarkOpacity: clampedOpacity,
  };
}

function toRomanLower(num: number): string {
  const n = Math.max(1, Math.min(3999, Math.floor(num)));
  const pairs: [number, string][] = [
    [1000, 'm'],
    [900, 'cm'],
    [500, 'd'],
    [400, 'cd'],
    [100, 'c'],
    [90, 'xc'],
    [50, 'l'],
    [40, 'xl'],
    [10, 'x'],
    [9, 'ix'],
    [5, 'v'],
    [4, 'iv'],
    [1, 'i'],
  ];
  let rem = n;
  let out = '';
  for (const [val, sym] of pairs) {
    while (rem >= val) {
      out += sym;
      rem -= val;
    }
  }
  return out;
}

function toAlphaUpper(num: number): string {
  let n = Math.max(1, Math.floor(num));
  let out = '';
  while (n > 0) {
    n -= 1;
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26);
  }
  return out;
}

export function formatDocPageNumber(
  page: number,
  total: number,
  format: DocPageNumberFormat = 'page_x_of_y',
  lang: Language = 'id'
): string {
  const safePage = Math.max(1, Math.floor(page));
  const safeTotal = Math.max(safePage, Math.floor(total));
  switch (format) {
    case 'number':
      return String(safePage);
    case 'x_slash_y':
      return `${safePage} / ${safeTotal}`;
    case 'roman':
      return toRomanLower(safePage);
    case 'dash_x_dash':
      return `- ${safePage} -`;
    case 'alpha':
      return toAlphaUpper(safePage);
    case 'page_x_of_y':
    default:
      return lang === 'id'
        ? `Halaman ${safePage} dari ${safeTotal}`
        : `Page ${safePage} of ${safeTotal}`;
  }
}

export interface PdfGenerationResult {
  bytes: Uint8Array;
  pageCount: number;
  fileName: string;
}

export interface PrintPreviewSheetMeta {
  isPresentation: boolean;
  pageWmm: number;
  pageHmm: number;
  previewSheetWidthPx: number;
  previewMinHeightPx: number;
  previewPadTopPx: number;
  previewPadRightPx: number;
  previewPadBottomPx: number;
  previewPadLeftPx: number;
  effectiveHeaderLabel: string;
  effectiveFooterLabel: string;
  resolvedPrintNumPos: DocPageNumberPosition;
  numFormat: DocPageNumberFormat;
  lang: Language;
  watermarkText: string;
}

export interface IsolatedPrintDocument {
  html: string;
  estimatedPages: number;
  title: string;
  previewMeta: PrintPreviewSheetMeta;
}

export const PAPER_DIMENSIONS_MM: Record<DocPaperSize, { w: number; h: number }> = {
  a3: { w: 297, h: 420 },
  a4: { w: 210, h: 297 },
  a5: { w: 148, h: 210 },
  b5: { w: 176, h: 250 },
  f4: { w: 215, h: 330 },
  letter: { w: 215.9, h: 279.4 },
  legal: { w: 215.9, h: 355.6 },
  custom: { w: 210, h: 297 },
};

export function resolvePaperDimensionsMm(options: Pick<PrintExportOptions, 'paperSize' | 'customWidthMm' | 'customHeightMm'>): { w: number; h: number } {
  if (options.paperSize === 'custom') {
    const w = Math.max(100, Math.min(420, Number(options.customWidthMm) || 210));
    const h = Math.max(120, Math.min(594, Number(options.customHeightMm) || 297));
    return { w, h };
  }
  return PAPER_DIMENSIONS_MM[options.paperSize] || PAPER_DIMENSIONS_MM.a4;
}

export interface MarginBoxMm {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const MARGIN_MM: Record<DocMarginPreset, number> = {
  narrow: 12.7,
  normal: 20,
  wide: 31.8,
  custom: 20,
};

export function resolveActivePageLayout(doc: DeskDocument) {
  if (doc.type === 'sheets' && doc.sheetData?.pageLayout) {
    return doc.sheetData.pageLayout;
  }
  return doc.docSettings?.pageLayout;
}

function clampMarginMm(val: unknown, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.max(4, Math.min(85, num)) * 10) / 10;
}

/**
 * Resolve exact independent 4-side margins (top/right/bottom/left in mm)
 * from either live PrintPreview overrides, ruler customMarginsMm (Docs or Sheets),
 * or preset margins (narrow/normal/wide).
 */
export function resolveEffectiveMarginBoxMm(
  doc: DeskDocument,
  preset: DocMarginPreset,
  overrideCustom?: { top: number; bottom: number; left: number; right: number }
): MarginBoxMm {
  if (preset === 'custom') {
    const layout = resolveActivePageLayout(doc);
    const cm = overrideCustom || layout?.customMarginsMm;
    if (cm) {
      return {
        top: clampMarginMm(cm.top, 20),
        right: clampMarginMm(cm.right, 20),
        bottom: clampMarginMm(cm.bottom, 20),
        left: clampMarginMm(cm.left, 20),
      };
    }
  }
  const base = MARGIN_MM[preset] ?? MARGIN_MM.normal;
  return { top: base, right: base, bottom: base, left: base };
}

export function resolveEffectiveMarginMm(
  doc: DeskDocument,
  preset: DocMarginPreset,
  overrideCustom?: { top: number; bottom: number; left: number; right: number }
): number {
  const box = resolveEffectiveMarginBoxMm(doc, preset, overrideCustom);
  return Math.round(((box.top + box.right + box.bottom + box.left) / 4) * 10) / 10;
}

/**
 * Normalizes Unicode punctuation (en-dash –, em-dash —, smart quotes, ellipsis, non-breaking space)
 * so jsPDF standard Type1 WinAnsi fonts never misrender `–` as `"` in binary PDF output.
 */
export function normalizePdfUnicodeText(value: string): string {
  return String(value ?? '')
    .replace(/\u200B/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u2013\u2012\u2212]/g, '-')
    .replace(/[\u2014\u2015]/g, '--')
    .replace(/[\u2018\u2019\u201A\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u2033]/g, '"')
    .replace(/\u2026/g, '...');
}

export function hexToRgbTuple(
  hex: string | undefined,
  fallback: [number, number, number] = [15, 23, 42]
): [number, number, number] {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6,8}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return fallback;
}

export function escapeHtmlStrict(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isSafePrintImageUri(uri?: string): boolean {
  if (!uri || typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  if (/^data:image\/(png|jpeg|jpg|webp|avif|jxl|gif|svg\+xml);base64,[a-zA-Z0-9+/=\s]+$/i.test(trimmed)) {
    return true;
  }
  if (/^\/api\/assets\/file\/[A-Za-z0-9._-]+$/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const MARKDOWN_IMAGE_RE = /!\[([^\]]*)\]\(([^)\s]+)\)/g;

export function extractMarkdownImageTokens(
  markdown: string
): Array<{ alt: string; src: string; raw: string; href?: string; widthPx?: number; heightPx?: number }> {
  const results: Array<{ alt: string; src: string; raw: string; href?: string; widthPx?: number; heightPx?: number }> = [];
  const text = String(markdown ?? '');
  let m: RegExpExecArray | null;
  const re = new RegExp(MARKDOWN_IMAGE_RE.source, 'g');
  while ((m = re.exec(text)) !== null) {
    const rawTarget = (m[2] || '').trim();
    if (rawTarget) {
      const [cleanSrc, hashPart] = rawTarget.split('#vzimg=');
      let href: string | undefined;
      let widthPx: number | undefined;
      let heightPx: number | undefined;
      if (hashPart) {
        try {
          const decoded = JSON.parse(decodeURIComponent(hashPart)) as Record<string, string>;
          if (decoded.u) href = decoded.u;
          if (decoded.w) widthPx = Number(decoded.w) || undefined;
          if (decoded.h) heightPx = Number(decoded.h) || undefined;
        } catch {
          // ignore
        }
      }
      results.push({ alt: (m[1] || '').trim(), src: cleanSrc, raw: m[0], href, widthPx, heightPx });
    }
  }
  return results;
}

export function collectDocumentImageSources(doc: DeskDocument): string[] {
  const seen = new Set<string>();
  const scan = (md?: string) => {
    if (!md) return;
    for (const tok of extractMarkdownImageTokens(md)) {
      if (isSafePrintImageUri(tok.src)) {
        seen.add(tok.src);
      }
    }
  };
  if (doc.docContent) scan(doc.docContent);
  if (doc.diaryData?.entries) {
    for (const entry of doc.diaryData.entries) scan(entry.body);
  }
  if (doc.presentationData?.markdown) {
    scan(doc.presentationData.markdown);
  }
  if (doc.pressData) {
    scan(doc.pressData.leadSummary);
    for (const sec of doc.pressData.sections || []) {
      scan(sec.body);
    }
  }
  return Array.from(seen);
}

export async function rasterizeImageSourceForPdf(
  src: string
): Promise<ResolvedPdfImage | null> {
  const trimmed = (src || '').trim();
  if (!isSafePrintImageUri(trimmed)) return null;

  const isDirectJpeg = /^data:image\/jpe?g;base64,/i.test(trimmed);
  const isDirectPng = /^data:image\/png;base64,/i.test(trimmed);

  // Node / SSR fallback for unit tests and non-DOM contexts
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    if (isDirectJpeg || isDirectPng) {
      return {
        dataUrl: trimmed.replace(/\s+/g, ''),
        format: isDirectJpeg ? 'JPEG' : 'PNG',
        width: 1200,
        height: 675,
      };
    }
    return null;
  }

  let objectUrlToRevoke: string | null = null;
  try {
    let loadUrl = trimmed;
    if (trimmed.startsWith('/api/assets/file/')) {
      const resp = await fetch(trimmed, { credentials: 'include' });
      if (!resp.ok) return null;
      const blob = await resp.blob();
      objectUrlToRevoke = URL.createObjectURL(blob);
      loadUrl = objectUrlToRevoke;
    } else if (trimmed.startsWith('data:image/')) {
      loadUrl = trimmed.replace(/\s+/g, '');
    }

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      if (!loadUrl.startsWith('data:') && !loadUrl.startsWith('blob:')) {
        image.crossOrigin = 'anonymous';
      }
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to decode PDF image'));
      image.src = loadUrl;
    });

    const natW = Math.max(1, img.naturalWidth || img.width || 800);
    const natH = Math.max(1, img.naturalHeight || img.height || 450);
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      if (isDirectJpeg || isDirectPng) {
        return {
          dataUrl: loadUrl,
          format: isDirectJpeg ? 'JPEG' : 'PNG',
          width: natW,
          height: natH,
        };
      }
      return null;
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const jpegUrl = canvas.toDataURL('image/jpeg', 0.9);
    if (jpegUrl && jpegUrl.startsWith('data:image/jpeg;base64,')) {
      return {
        dataUrl: jpegUrl,
        format: 'JPEG',
        width: targetW,
        height: targetH,
      };
    }

    const pngUrl = canvas.toDataURL('image/png');
    if (pngUrl && pngUrl.startsWith('data:image/png;base64,')) {
      return {
        dataUrl: pngUrl,
        format: 'PNG',
        width: targetW,
        height: targetH,
      };
    }
    return null;
  } catch {
    if (isDirectJpeg || isDirectPng) {
      return {
        dataUrl: trimmed.replace(/\s+/g, ''),
        format: isDirectJpeg ? 'JPEG' : 'PNG',
        width: 1200,
        height: 675,
      };
    }
    return null;
  } finally {
    if (objectUrlToRevoke) {
      try {
        URL.revokeObjectURL(objectUrlToRevoke);
      } catch {
        // ignore
      }
    }
  }
}

export async function resolveDocumentPdfImages(
  doc: DeskDocument
): Promise<Record<string, ResolvedPdfImage>> {
  const sources = collectDocumentImageSources(doc);
  const resolved: Record<string, ResolvedPdfImage> = {};
  await Promise.all(
    sources.map(async (src) => {
      const img = await rasterizeImageSourceForPdf(src);
      if (img) {
        resolved[src] = img;
      }
    })
  );
  return resolved;
}

function lookupDirectPdfImage(
  src: string,
  resolvedImages?: Record<string, ResolvedPdfImage>
): ResolvedPdfImage | null {
  const trimmed = (src || '').trim();
  if (resolvedImages && resolvedImages[trimmed]) {
    return resolvedImages[trimmed];
  }
  if (/^data:image\/jpe?g;base64,/i.test(trimmed)) {
    return { dataUrl: trimmed.replace(/\s+/g, ''), format: 'JPEG', width: 1200, height: 675 };
  }
  if (/^data:image\/png;base64,/i.test(trimmed)) {
    return { dataUrl: trimmed.replace(/\s+/g, ''), format: 'PNG', width: 1200, height: 675 };
  }
  return null;
}

export function stripMarkdownInline(text: string): string {
  return normalizePdfUnicodeText(
    String(text ?? '')
      .replace(/\u200B/g, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, (_, alt: string) => (alt ? `[Gambar: ${alt}]` : '[Gambar]'))
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, '$1')
      .replace(/<u>([\s\S]+?)<\/u>/gi, '$1')
      .replace(/<mark\b[^>]*>([\s\S]+?)<\/mark>/gi, '$1')
      .replace(/<span\b[^>]*>([\s\S]+?)<\/span>/gi, '$1')
      .replace(/\\cite\{([a-zA-Z0-9_.:-]+)\}/g, '[$1]')
      .replace(/\$\$([\s\S]+?)\$\$/g, '$1')
      .replace(/~~~(.+?)~~~/g, '$1')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/__(.+?)__/g, '$1')
      .replace(/\*(.+?)\*/g, '$1')
      .replace(/_(.+?)_/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/~~(.+?)~~/g, '$1')
      .trim()
  );
}

export function getDefaultPrintOptions(
  doc: DeskDocument,
  overrides?: Partial<PrintExportOptions>
): PrintExportOptions {
  const layout = resolveActivePageLayout(doc);
  const isPresentation = doc.type === 'presentations';
  const isSheet = doc.type === 'sheets';
  const isVisual =
    doc.type === 'flowcharts' ||
    doc.type === 'draw' ||
    doc.type === 'craft' ||
    doc.type === 'design' ||
    doc.type === 'motion';

  const showPageNumbers =
    doc.type === 'docs' || doc.type === 'sheets'
      ? (layout?.pageNumberPosition ?? (isSheet ? 'bottom-right' : 'bottom-right')) !== 'none' &&
        layout?.printPageNumPlacement !== 'none'
      : true;

  const pageNumberPlacement: DocPrintPlacement = !showPageNumbers
    ? 'none'
    : layout?.printPageNumPlacement
    ? layout.printPageNumPlacement
    : layout?.pageNumberPosition?.startsWith('top-')
    ? 'header'
    : 'footer';

  const titlePlacement: DocPrintPlacement =
    layout?.printTitlePlacement ?? 'none';

  const defaultOrientation: DocPageOrientation =
    layout?.orientation
      ? layout.orientation
      : isPresentation || isSheet || isVisual
      ? 'landscape'
      : 'portrait';

  const baseCustomMargins = layout?.customMarginsMm
    ? {
        top: clampMarginMm(layout.customMarginsMm.top, 20),
        bottom: clampMarginMm(layout.customMarginsMm.bottom, 20),
        left: clampMarginMm(layout.customMarginsMm.left, 20),
        right: clampMarginMm(layout.customMarginsMm.right, 20),
      }
    : undefined;

  const base: PrintExportOptions = {
    paperSize: layout?.paperSize || 'a4',
    customWidthMm: layout?.customWidthMm || 210,
    customHeightMm: layout?.customHeightMm || 297,
    orientation: defaultOrientation,
    margin: layout?.margins || (isSheet ? 'narrow' : 'normal'),
    customMarginsMm: baseCustomMargins,
    showPageNumbers,
    pageNumberFormat: layout?.pageNumberFormat || 'page_x_of_y',
    titlePlacement,
    pageNumberPlacement,
    includeSpeakerNotes: true,
    diaryScope: 'all',
    includeFormResponses: true,
    pdfTemplate: { ...DEFAULT_PDF_TEMPLATE_CONFIG },
  };

  return {
    ...base,
    ...overrides,
    customMarginsMm: overrides?.customMarginsMm ?? base.customMarginsMm,
    pdfTemplate: {
      ...DEFAULT_PDF_TEMPLATE_CONFIG,
      ...(overrides?.pdfTemplate || {}),
    },
  };
}

/**
 * Safely captures the primary <canvas> or <svg> inside an editor container
 * (or generates an SVG raster from Draw/Design/Motion data) into a crisp PNG data URL.
 */
export async function captureVisualElementAsDataUrl(
  doc: DeskDocument,
  container?: HTMLElement | null
): Promise<string | undefined> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return undefined;
  }

  // 1. Try active <canvas> (VZ Craft WebGL/2D, VZ Motion stage, etc.)
  const root = container || document.querySelector('main') || document.body;
  const canvas = root?.querySelector('canvas');
  if (canvas instanceof HTMLCanvasElement && canvas.width > 0 && canvas.height > 0) {
    try {
      const dataUrl = canvas.toDataURL('image/png');
      if (dataUrl && dataUrl.startsWith('data:image/png;base64,') && dataUrl.length > 100) {
        return dataUrl;
      }
    } catch {
      // Tainted canvas fallback below
    }
  }

  // 2. Try serialized SVG directly from structured data for vector studios
  let svgMarkup: string | null = null;
  let svgWidth = 960;
  let svgHeight = 540;

  if (doc.type === 'draw' && doc.drawData) {
    svgMarkup = exportDrawToSvg(doc.drawData);
    svgWidth = Math.max(400, doc.drawData.width || 900);
    svgHeight = Math.max(300, doc.drawData.height || 560);
  } else if (doc.type === 'design' && doc.designData) {
    svgMarkup = exportDesignToSvg(doc.designData);
    svgWidth = Math.max(400, doc.designData.width || 960);
    svgHeight = Math.max(300, doc.designData.height || 540);
  } else if (doc.type === 'motion' && doc.motionData) {
    svgMarkup = exportMotionToAnimatedSvg(doc.motionData);
    svgWidth = 960;
    svgHeight = 540;
  } else {
    // Try visible large <svg> in DOM (e.g., Flowcharts, Math plot, Ekonometrics scatter, Metrics chart)
    const svgs = Array.from(root?.querySelectorAll('svg') || []);
    const candidate = svgs.find((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width >= 180 && rect.height >= 120;
    });
    if (candidate) {
      const rect = candidate.getBoundingClientRect();
      svgWidth = Math.max(360, Math.round(rect.width * 2));
      svgHeight = Math.max(240, Math.round(rect.height * 2));
      svgMarkup = new XMLSerializer().serializeToString(candidate);
    }
  }

  if (!svgMarkup) return undefined;

  try {
    const prepared = prepareSvgXmlForRasterization(svgMarkup, svgWidth, svgHeight);
    const blob = new Blob([prepared], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('SVG raster load failed'));
        image.src = url;
      });
      const outCanvas = document.createElement('canvas');
      outCanvas.width = svgWidth;
      outCanvas.height = svgHeight;
      const ctx = outCanvas.getContext('2d');
      if (!ctx) return undefined;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, svgWidth, svgHeight);
      ctx.drawImage(img, 0, 0, svgWidth, svgHeight);
      return outCanvas.toDataURL('image/png');
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return undefined;
  }
}

// ============================================================================
// ENGINE 1: NATIVE BINARY MULTI-PAGE PDF GENERATOR (jsPDF) — ALL 17 APPS
// ============================================================================

function getPdfFontFamily(doc: DeskDocument): 'helvetica' | 'times' | 'courier' {
  const family = doc.docSettings?.pageLayout?.fontFamily;
  if (family === 'serif') return 'times';
  if (family === 'mono') return 'courier';
  return 'helvetica';
}

function getLineHeightFactor(doc: DeskDocument): number {
  const sp = doc.docSettings?.pageLayout?.lineSpacing;
  if (sp === '1.0') return 1.18;
  if (sp === '1.5') return 1.55;
  if (sp === '2.0') return 1.9;
  return 1.35;
}

class MultiPagePdfWriter {
  pdf: jsPDF;
  pageW: number;
  pageH: number;
  margin: number;
  marginTop: number;
  marginRight: number;
  marginBottom: number;
  marginLeft: number;
  contentW: number;
  y: number;
  fontFamily: 'helvetica' | 'times' | 'courier';
  lineFactor: number;
  headerText: string;
  footerText: string;
  showPageNumbers: boolean;
  pageNumberPosition: DocPageNumberPosition;
  pageNumberFormat: DocPageNumberFormat;
  lang: Language;
  skipHeaderFooterOnPages: Set<number> = new Set();

  constructor(
    pdf: jsPDF,
    margin: number | MarginBoxMm,
    fontFamily: 'helvetica' | 'times' | 'courier',
    lineFactor: number,
    options: {
      headerText?: string;
      footerText?: string;
      showPageNumbers: boolean;
      pageNumberPosition?: DocPageNumberPosition;
      pageNumberFormat?: DocPageNumberFormat;
      lang: Language;
    }
  ) {
    this.pdf = pdf;
    this.pageW = pdf.internal.pageSize.getWidth();
    this.pageH = pdf.internal.pageSize.getHeight();
    const box: MarginBoxMm =
      typeof margin === 'number'
        ? { top: margin, right: margin, bottom: margin, left: margin }
        : margin;
    this.marginTop = box.top;
    this.marginRight = box.right;
    this.marginBottom = box.bottom;
    this.marginLeft = box.left;
    this.margin = box.left;
    this.contentW = Math.max(30, this.pageW - this.marginLeft - this.marginRight);
    this.y = this.marginTop + (options.headerText ? 8 : 0);
    this.fontFamily = fontFamily;
    this.lineFactor = lineFactor;
    this.headerText = options.headerText || '';
    this.footerText = options.footerText || '';
    this.showPageNumbers = options.showPageNumbers;
    this.pageNumberPosition = options.pageNumberPosition || 'bottom-right';
    this.pageNumberFormat = options.pageNumberFormat || 'page_x_of_y';
    this.lang = options.lang;
  }

  get bottomLimit(): number {
    return this.pageH - this.marginBottom - (this.showPageNumbers || this.footerText ? 8 : 0);
  }

  ensureSpace(heightNeededMm: number): void {
    if (this.y + heightNeededMm > this.bottomLimit) {
      this.newPage();
    }
  }

  newPage(): void {
    this.pdf.addPage();
    this.y = this.marginTop + (this.headerText ? 8 : 0);
  }

  writeParagraph(
    text: string,
    opts?: {
      fontSize?: number;
      bold?: boolean;
      italic?: boolean;
      color?: [number, number, number];
      indentMm?: number;
      spacingAfterMm?: number;
      font?: 'helvetica' | 'times' | 'courier';
      align?: 'left' | 'center' | 'right' | 'justify';
    }
  ): void {
    const clean = normalizePdfUnicodeText(text).trim();
    if (!clean) return;
    const fontSize = opts?.fontSize ?? 10.5;
    const style =
      opts?.bold && opts?.italic
        ? 'bolditalic'
        : opts?.bold
        ? 'bold'
        : opts?.italic
        ? 'italic'
        : 'normal';
    const font = opts?.font ?? this.fontFamily;
    const indent = opts?.indentMm ?? 0;
    const maxW = Math.max(20, this.contentW - indent);
    const [r, g, b] = opts?.color ?? [15, 23, 42];

    this.pdf.setFont(font, style);
    this.pdf.setFontSize(fontSize);
    this.pdf.setTextColor(r, g, b);

    const lines = this.pdf.splitTextToSize(clean, maxW) as string[];
    const lineHeightMm = fontSize * 0.352778 * this.lineFactor;

    for (const line of lines) {
      this.ensureSpace(lineHeightMm);
      const align = opts?.align || 'left';
      const xPos =
        align === 'center'
          ? this.margin + indent + maxW / 2
          : align === 'right'
          ? this.margin + indent + maxW
          : this.margin + indent;
      this.pdf.text(line, xPos, this.y, align === 'center' || align === 'right' ? { align } : undefined);
      this.y += lineHeightMm;
    }

    this.y += opts?.spacingAfterMm ?? 2.6;
  }

  /**
   * Renders a rich paragraph preserving inline text color (<span style="color:#...">),
   * highlight background boxes (<mark style="background:#...">), bold, italic, underline,
   * strikethrough, and clickable blue hyperlinks ([label](url)).
   */
  writeRichParagraph(
    rawText: string,
    opts?: {
      fontSize?: number;
      indentMm?: number;
      spacingAfterMm?: number;
      defaultColor?: [number, number, number];
      align?: 'left' | 'center' | 'right' | 'justify';
    }
  ): void {
    const hasRichTags =
      /<mark\b|<span\b|<u>|\*\*|\*|~~|\[[^\]]+\]\([^)]+\)|\\cite\{|\$\$/i.test(rawText);
    if (!hasRichTags) {
      this.writeParagraph(stripMarkdownInline(rawText), {
        fontSize: opts?.fontSize,
        indentMm: opts?.indentMm,
        spacingAfterMm: opts?.spacingAfterMm,
        color: opts?.defaultColor,
        align: opts?.align,
      });
      return;
    }

    interface StyledWordSpan {
      text: string;
      bold?: boolean;
      italic?: boolean;
      underline?: boolean;
      strike?: boolean;
      color: [number, number, number];
      bgColor?: [number, number, number];
      linkUrl?: string;
      fontSize: number;
    }

    const baseFontSize = opts?.fontSize ?? 10.5;
    const baseColor: [number, number, number] = opts?.defaultColor ?? [15, 23, 42];

    const flattenTokens = (
      inputStr: string,
      inherited: Partial<StyledWordSpan>
    ): StyledWordSpan[] => {
      const tokens = parseInlineTokens(inputStr);
      const out: StyledWordSpan[] = [];
      for (const tok of tokens) {
        if (tok.type === 'text') {
          const val = normalizePdfUnicodeText(tok.value);
          if (val) {
            out.push({
              text: val,
              bold: inherited.bold,
              italic: inherited.italic,
              underline: inherited.underline,
              strike: inherited.strike,
              color: inherited.color || baseColor,
              bgColor: inherited.bgColor,
              linkUrl: inherited.linkUrl,
              fontSize: inherited.fontSize || baseFontSize,
            });
          }
        } else if (tok.type === 'bold') {
          out.push(...flattenTokens(tok.value, { ...inherited, bold: true }));
        } else if (tok.type === 'italic') {
          out.push(...flattenTokens(tok.value, { ...inherited, italic: true }));
        } else if (tok.type === 'underline') {
          out.push(...flattenTokens(tok.value, { ...inherited, underline: true }));
        } else if (tok.type === 'strike' || tok.type === 'doubleStrike') {
          out.push(...flattenTokens(tok.value, { ...inherited, strike: true }));
        } else if (tok.type === 'color') {
          out.push(
            ...flattenTokens(tok.value, {
              ...inherited,
              color: hexToRgbTuple(tok.color, baseColor),
            })
          );
        } else if (tok.type === 'highlight') {
          out.push(
            ...flattenTokens(tok.value, {
              ...inherited,
              bgColor: hexToRgbTuple(tok.color, [254, 240, 138]),
            })
          );
        } else if (tok.type === 'fontSize') {
          out.push(
            ...flattenTokens(tok.value, {
              ...inherited,
              fontSize: Math.max(8, Math.min(36, tok.sizePt)),
            })
          );
        } else if (tok.type === 'fontFamily') {
          out.push(...flattenTokens(tok.value, inherited));
        } else if (tok.type === 'link') {
          out.push(
            ...flattenTokens(tok.label, {
              ...inherited,
              color: [37, 99, 235],
              underline: true,
              linkUrl: tok.href,
            })
          );
        } else if (tok.type === 'cite') {
          out.push({
            text: `[${normalizePdfUnicodeText(tok.key)}]`,
            bold: inherited.bold,
            italic: inherited.italic,
            color: [29, 78, 216],
            bgColor: [239, 246, 255],
            fontSize: inherited.fontSize || baseFontSize,
          });
        } else if (tok.type === 'code' || tok.type === 'latex') {
          out.push({
            text: normalizePdfUnicodeText(tok.value),
            color: [30, 41, 59],
            bgColor: [241, 245, 249],
            fontSize: inherited.fontSize || baseFontSize,
          });
        }
      }
      return out;
    };

    const spans = flattenTokens(rawText, {});
    if (spans.length === 0) return;

    // Split spans into word units for line wrapping
    const words: StyledWordSpan[] = [];
    for (const sp of spans) {
      const parts = sp.text.split(/(\s+)/);
      for (const p of parts) {
        if (!p) continue;
        words.push({ ...sp, text: p });
      }
    }

    const indent = opts?.indentMm ?? 0;
    const maxW = Math.max(20, this.contentW - indent);
    const lineHeightMm = baseFontSize * 0.352778 * this.lineFactor;

    let currentLine: Array<StyledWordSpan & { widthMm: number }> = [];
    let currentLineW = 0;

    const flushLine = () => {
      if (currentLine.length === 0) return;
      this.ensureSpace(lineHeightMm);
      let cursorX = this.margin + indent;
      if (opts?.align === 'center') {
        cursorX += Math.max(0, (maxW - currentLineW) / 2);
      } else if (opts?.align === 'right') {
        cursorX += Math.max(0, maxW - currentLineW);
      }

      for (const seg of currentLine) {
        const style =
          seg.bold && seg.italic
            ? 'bolditalic'
            : seg.bold
            ? 'bold'
            : seg.italic
            ? 'italic'
            : 'normal';
        this.pdf.setFont(this.fontFamily, style);
        this.pdf.setFontSize(seg.fontSize);

        const boxH = seg.fontSize * 0.38;
        const boxTop = this.y - seg.fontSize * 0.29;

        if (seg.bgColor && seg.text.trim()) {
          this.pdf.setFillColor(seg.bgColor[0], seg.bgColor[1], seg.bgColor[2]);
          this.pdf.rect(cursorX - 0.3, boxTop, seg.widthMm + 0.6, boxH, 'F');
        }

        this.pdf.setTextColor(seg.color[0], seg.color[1], seg.color[2]);
        this.pdf.text(seg.text, cursorX, this.y);

        if (seg.underline && seg.text.trim()) {
          this.pdf.setDrawColor(seg.color[0], seg.color[1], seg.color[2]);
          this.pdf.setLineWidth(0.2);
          this.pdf.line(cursorX, this.y + 0.6, cursorX + seg.widthMm, this.y + 0.6);
        }
        if (seg.strike && seg.text.trim()) {
          this.pdf.setDrawColor(seg.color[0], seg.color[1], seg.color[2]);
          this.pdf.setLineWidth(0.2);
          this.pdf.line(
            cursorX,
            this.y - seg.fontSize * 0.1,
            cursorX + seg.widthMm,
            this.y - seg.fontSize * 0.1
          );
        }
        if (seg.linkUrl && seg.text.trim()) {
          try {
            this.pdf.link(cursorX, boxTop, seg.widthMm, boxH, { url: seg.linkUrl });
          } catch {
            // ignore link annotation errors in older engines
          }
        }

        cursorX += seg.widthMm;
      }

      this.y += lineHeightMm;
      currentLine = [];
      currentLineW = 0;
    };

    for (const w of words) {
      if (w.text.includes('\n')) {
        const subLines = w.text.split('\n');
        subLines.forEach((sub, idx) => {
          if (sub) {
            const style =
              w.bold && w.italic ? 'bolditalic' : w.bold ? 'bold' : w.italic ? 'italic' : 'normal';
            this.pdf.setFont(this.fontFamily, style);
            this.pdf.setFontSize(w.fontSize);
            const wMm = this.pdf.getTextWidth(sub);
            currentLine.push({ ...w, text: sub, widthMm: wMm });
            currentLineW += wMm;
          }
          if (idx < subLines.length - 1) {
            flushLine();
          }
        });
        continue;
      }

      const style =
        w.bold && w.italic ? 'bolditalic' : w.bold ? 'bold' : w.italic ? 'italic' : 'normal';
      this.pdf.setFont(this.fontFamily, style);
      this.pdf.setFontSize(w.fontSize);
      const wMm = this.pdf.getTextWidth(w.text);

      if (currentLine.length > 0 && currentLineW + wMm > maxW && w.text.trim() !== '') {
        flushLine();
      }
      if (currentLine.length === 0 && w.text.trim() === '') {
        continue;
      }
      currentLine.push({ ...w, widthMm: wMm });
      currentLineW += wMm;
    }

    flushLine();
    this.y += opts?.spacingAfterMm ?? 2.6;
  }

  writeDivider(): void {
    this.ensureSpace(6);
    this.pdf.setDrawColor(203, 213, 225);
    this.pdf.setLineWidth(0.3);
    this.pdf.line(this.marginLeft, this.y, this.pageW - this.marginRight, this.y);
    this.y += 4.5;
  }

  writeSectionHeader(title: string, subtitle?: string): void {
    this.ensureSpace(14);
    this.writeParagraph(title, { fontSize: 15, bold: true, spacingAfterMm: subtitle ? 1.2 : 3.5 });
    if (subtitle) {
      this.writeParagraph(subtitle, {
        fontSize: 9,
        color: [100, 116, 139],
        spacingAfterMm: 3.5,
      });
    }
    this.writeDivider();
  }

  writeTable(headers: string[], rows: string[][]): void {
    if (headers.length === 0) return;
    const colCount = headers.length;
    const colW = this.contentW / colCount;
    const fontSize = colCount > 7 ? 7.5 : colCount > 5 ? 8.2 : 9;
    const padX = 1.8;
    const padY = 2.0;
    const lineH = fontSize * 0.352778 * 1.25;

    const renderRow = (cells: string[], isHeader: boolean) => {
      this.pdf.setFont(this.fontFamily, isHeader ? 'bold' : 'normal');
      this.pdf.setFontSize(fontSize);

      const wrapped = cells.map((cell) => {
        const text = String(cell ?? '').trim() || ' ';
        return this.pdf.splitTextToSize(text, Math.max(8, colW - padX * 2)) as string[];
      });
      const maxLines = Math.max(1, ...wrapped.map((w) => w.length));
      const rowH = maxLines * lineH + padY * 2;

      if (this.y + rowH > this.bottomLimit) {
        this.newPage();
        if (!isHeader) {
          renderRow(headers, true);
        }
      }

      if (isHeader) {
        this.pdf.setFillColor(241, 245, 249);
        this.pdf.rect(this.margin, this.y, this.contentW, rowH, 'F');
      }

      this.pdf.setDrawColor(203, 213, 225);
      this.pdf.setLineWidth(0.2);

      for (let c = 0; c < colCount; c++) {
        const x = this.margin + c * colW;
        this.pdf.rect(x, this.y, colW, rowH, 'S');
        this.pdf.setTextColor(isHeader ? 15 : 30, isHeader ? 23 : 41, isHeader ? 42 : 59);
        const cellLines = wrapped[c] || [''];
        cellLines.forEach((ln, idx) => {
          this.pdf.text(ln, x + padX, this.y + padY + lineH * (idx + 0.8));
        });
      }
      this.y += rowH;
    };

    renderRow(headers, true);
    for (const row of rows) {
      const normalized = Array.from({ length: colCount }, (_, i) => row[i] ?? '');
      renderRow(normalized, false);
    }
    this.y += 4;
  }

  embedImageCentered(
    dataUrl: string,
    maxHeightMm?: number,
    meta?: { width?: number; height?: number; caption?: string; format?: 'JPEG' | 'PNG'; href?: string }
  ): boolean {
    if (!isSafePrintImageUri(dataUrl) || !dataUrl.startsWith('data:image/')) return false;
    const fmt =
      meta?.format ||
      (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')
        ? 'JPEG'
        : 'PNG');
    const cleanCap = normalizePdfUnicodeText(meta?.caption?.trim() || '');
    const showCaption = Boolean((cleanCap && cleanCap.toLowerCase() !== 'image') || meta?.href);
    const captionH = showCaption ? 6 : 0;
    const maxCapH = Math.min(maxHeightMm ?? 125, this.pageH - this.marginTop - this.marginBottom - 22);
    const availableH = Math.min(maxCapH, this.bottomLimit - this.y - captionH - 6);
    if (availableH < 36) {
      this.newPage();
    }
    const boxH = Math.min(maxCapH, Math.max(40, this.bottomLimit - this.y - captionH - 6));
    const boxW = this.contentW;
    const aspect =
      meta?.width && meta?.height && meta.width > 0 && meta.height > 0
        ? meta.height / meta.width
        : 9 / 16;
    let drawW = boxW;
    let drawH = drawW * aspect;
    if (drawH > boxH) {
      drawH = boxH;
      drawW = drawH / aspect;
    }
    if (drawW > boxW) {
      drawW = boxW;
      drawH = drawW * aspect;
    }
    const x = this.margin + (this.contentW - drawW) / 2;
    try {
      this.pdf.setDrawColor(meta?.href ? 37 : 226, meta?.href ? 99 : 232, meta?.href ? 235 : 240);
      this.pdf.setLineWidth(meta?.href ? 0.4 : 0.25);
      this.pdf.addImage(dataUrl, fmt, x, this.y, drawW, drawH, undefined, 'FAST');
      this.pdf.rect(x, this.y, drawW, drawH, 'S');
      if (meta?.href) {
        try {
          this.pdf.link(x, this.y, drawW, drawH, { url: meta.href });
        } catch {
          // ignore
        }
      }
      this.y += drawH + 3.5;
      if (showCaption) {
        this.pdf.setFont(this.fontFamily, 'italic');
        this.pdf.setFontSize(8.5);
        if (meta?.href) {
          this.pdf.setTextColor(37, 99, 235);
        } else {
          this.pdf.setTextColor(100, 116, 139);
        }
        const label =
          cleanCap && cleanCap.toLowerCase() !== 'image'
            ? meta?.href
              ? `${cleanCap} (${meta.href})`
              : cleanCap
            : meta?.href || '';
        const capLines = this.pdf.splitTextToSize(label, this.contentW) as string[];
        for (const cl of capLines.slice(0, 2)) {
          this.ensureSpace(4.2);
          this.pdf.text(cl, this.pageW / 2, this.y, { align: 'center' });
          if (meta?.href) {
            const w = this.pdf.getTextWidth(cl);
            const lx = this.pageW / 2 - w / 2;
            this.pdf.setDrawColor(37, 99, 235);
            this.pdf.setLineWidth(0.2);
            this.pdf.line(lx, this.y + 0.6, lx + w, this.y + 0.6);
            try {
              this.pdf.link(lx, this.y - 3, w, 4, { url: meta.href });
            } catch {
              // ignore
            }
          }
          this.y += 4.2;
        }
      }
      this.y += 2;
      return true;
    } catch {
      return false;
    }
  }

  stampHeadersAndFooters(watermark?: { text: string; opacity: number }): void {
    const total = this.pdf.getNumberOfPages();
    const wmText = watermark?.text ? normalizePdfUnicodeText(watermark.text.trim()) : '';
    const wmOpacity = Math.max(0.03, Math.min(0.28, watermark?.opacity ?? 0.09));
    // Blend dark slate toward white based on opacity so jsPDF renders subtle watermark reliably without GState dependency
    const wmTone = Math.round(255 - (255 - 100) * Math.min(1, wmOpacity * 2.4));

    for (let p = 1; p <= total; p++) {
      this.pdf.setPage(p);

      if (wmText) {
        this.pdf.setFont('helvetica', 'bold');
        this.pdf.setFontSize(42);
        this.pdf.setTextColor(wmTone, wmTone, Math.min(255, wmTone + 6));
        this.pdf.text(wmText.toUpperCase(), this.pageW / 2, this.pageH / 2 + 10, {
          align: 'center',
          angle: 35,
        });
      }

      if (this.skipHeaderFooterOnPages.has(p)) continue;
      this.pdf.setFont('helvetica', 'normal');
      this.pdf.setFontSize(8.5);
      this.pdf.setTextColor(100, 116, 139);

      const headerY = Math.max(6, this.marginTop - 4);
      const footerY = this.pageH - Math.max(6, this.marginBottom - 6);
      const pageLabel = formatDocPageNumber(p, total, this.pageNumberFormat, this.lang);
      const pos = this.showPageNumbers ? this.pageNumberPosition : 'none';

      // Top Header + Top Page Number (avoid overlap when top-left is chosen)
      if (pos === 'top-left') {
        this.pdf.text(pageLabel, this.marginLeft, headerY);
        if (this.headerText) {
          this.pdf.text(this.headerText, this.pageW - this.marginRight, headerY, { align: 'right' });
        }
      } else {
        if (this.headerText) {
          this.pdf.text(this.headerText, this.marginLeft, headerY);
        }
        if (pos === 'top-center') {
          this.pdf.text(pageLabel, this.marginLeft + this.contentW / 2, headerY, { align: 'center' });
        } else if (pos === 'top-right') {
          this.pdf.text(pageLabel, this.pageW - this.marginRight, headerY, { align: 'right' });
        }
      }

      // Bottom Footer + Bottom Page Number (avoid overlap when bottom-left is chosen)
      if (pos === 'bottom-left') {
        this.pdf.text(pageLabel, this.marginLeft, footerY);
        if (this.footerText) {
          this.pdf.text(this.footerText, this.pageW - this.marginRight, footerY, { align: 'right' });
        }
      } else {
        if (this.footerText) {
          this.pdf.text(this.footerText, this.marginLeft, footerY);
        }
        if (pos === 'bottom-center') {
          this.pdf.text(pageLabel, this.marginLeft + this.contentW / 2, footerY, { align: 'center' });
        } else if (pos === 'bottom-right') {
          this.pdf.text(pageLabel, this.pageW - this.marginRight, footerY, { align: 'right' });
        }
      }
    }
  }
}

function resolveDocPrintNumberPosition(
  doc: DeskDocument,
  showPageNumbers: boolean,
  numPlacement: DocPrintPlacement
): DocPageNumberPosition {
  if (!showPageNumbers || numPlacement === 'none') return 'none';
  const configured =
    doc.type === 'docs' ? doc.docSettings?.pageLayout?.pageNumberPosition : undefined;
  const align =
    configured && configured !== 'none'
      ? configured.endsWith('-left')
        ? 'left'
        : configured.endsWith('-center')
        ? 'center'
        : 'right'
      : 'right';
  const band = numPlacement === 'header' ? 'top' : 'bottom';
  return `${band}-${align}` as DocPageNumberPosition;
}

function renderParagraphWithEmbeddedImages(
  writer: MultiPagePdfWriter,
  rawText: string,
  resolvedImages?: Record<string, ResolvedPdfImage>,
  paraOpts?: { align?: 'left' | 'center' | 'right' | 'justify'; indentMm?: number }
): void {
  const trimmed = String(rawText ?? '').trim();
  if (!trimmed) return;

  // Explicit pagebreak HTML comment triggers a real page break in binary PDF
  if (/^<!--\s*pagebreak\s*-->$/i.test(trimmed)) {
    writer.newPage();
    return;
  }
  // Skip internal VZ TOC markers
  if (/^<!--\s*\/?vz-toc(?::[a-z]+)?\s*-->$/i.test(trimmed)) {
    return;
  }

  const re = new RegExp(MARKDOWN_IMAGE_RE.source, 'g');
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let foundImage = false;

  while ((match = re.exec(trimmed)) !== null) {
    foundImage = true;
    const before = trimmed.slice(lastIndex, match.index).trim();
    if (before) {
      writer.writeRichParagraph(before, {
        fontSize: 10.5,
        spacingAfterMm: 2.5,
        align: paraOpts?.align,
        indentMm: paraOpts?.indentMm,
      });
    }

    const alt = (match[1] || '').trim();
    const rawTarget = (match[2] || '').trim();
    const [src, hashPart] = rawTarget.split('#vzimg=');
    let href: string | undefined;
    if (hashPart) {
      try {
        const decoded = JSON.parse(decodeURIComponent(hashPart)) as Record<string, string>;
        if (decoded.u) href = decoded.u;
      } catch {
        // ignore
      }
    }
    const imgInfo = lookupDirectPdfImage(src, resolvedImages);
    let embedded = false;
    if (imgInfo) {
      embedded = writer.embedImageCentered(imgInfo.dataUrl, 125, {
        width: imgInfo.width,
        height: imgInfo.height,
        caption: alt,
        format: imgInfo.format,
        href,
      });
    }
    if (!embedded) {
      writer.writeParagraph(alt ? `[Gambar: ${alt}]` : '[Gambar]', {
        fontSize: 9.5,
        italic: true,
        color: [100, 116, 139],
        spacingAfterMm: 2.5,
      });
    }

    lastIndex = re.lastIndex;
  }

  if (!foundImage) {
    writer.writeRichParagraph(trimmed, {
      fontSize: 10.5,
      spacingAfterMm: 3,
      align: paraOpts?.align,
      indentMm: paraOpts?.indentMm,
    });
    return;
  }

  const tail = trimmed.slice(lastIndex).trim();
  if (tail) {
    writer.writeRichParagraph(tail, {
      fontSize: 10.5,
      spacingAfterMm: 3,
      align: paraOpts?.align,
      indentMm: paraOpts?.indentMm,
    });
  }
}

function renderMarkdownBlocksToPdf(
  writer: MultiPagePdfWriter,
  markdown: string,
  resolvedImages?: Record<string, ResolvedPdfImage>
): void {
  const blocks = parseMarkdownBlocks(markdown || '');
  if (blocks.length === 0) {
    writer.writeParagraph('(Dokumen belum berisi teks.)', {
      italic: true,
      color: [148, 163, 184],
    });
    return;
  }

  for (const block of blocks) {
    switch (block.type) {
      case 'heading': {
        const size = block.level === 1 ? 18 : block.level === 2 ? 14 : 11.8;
        writer.ensureSpace(12);
        writer.y += block.level === 1 ? 2 : 1.5;
        writer.writeParagraph(stripMarkdownInline(block.text), {
          fontSize: size,
          bold: true,
          spacingAfterMm: block.level === 1 ? 4 : 2.8,
        });
        break;
      }
      case 'paragraph': {
        renderParagraphWithEmbeddedImages(writer, block.text, resolvedImages, {
          align: block.align,
          indentMm: block.indent ? block.indent * 6 : undefined,
        });
        break;
      }
      case 'ul': {
        for (const item of block.items) {
          writer.writeRichParagraph(`•  ${item}`, {
            fontSize: 10.2,
            indentMm: 4,
            spacingAfterMm: 1.5,
          });
        }
        writer.y += 1.5;
        break;
      }
      case 'ol': {
        block.items.forEach((item, idx) => {
          writer.writeRichParagraph(`${idx + 1}.  ${item}`, {
            fontSize: 10.2,
            indentMm: 4,
            spacingAfterMm: 1.5,
          });
        });
        writer.y += 1.5;
        break;
      }
      case 'rawHtmlBlock': {
        const plainFromHtml = stripMarkdownInline(block.html.replace(/<[^>]+>/g, ' '));
        if (plainFromHtml) {
          writer.writeParagraph(plainFromHtml, { fontSize: 10, spacingAfterMm: 2.5 });
        }
        break;
      }
      case 'blockquote': {
        const clean = stripMarkdownInline(block.text);
        writer.ensureSpace(10);
        const startY = writer.y;
        writer.writeParagraph(clean, {
          fontSize: 10,
          italic: true,
          color: [71, 85, 105],
          indentMm: 6,
          spacingAfterMm: 3.5,
        });
        const endY = writer.y - 2;
        if (endY > startY) {
          writer.pdf.setDrawColor(148, 163, 184);
          writer.pdf.setLineWidth(0.7);
          writer.pdf.line(writer.margin + 2, startY - 3, writer.margin + 2, endY);
        }
        break;
      }
      case 'code': {
        const lines = (block.code || '').split('\n');
        writer.ensureSpace(10);
        for (const ln of lines) {
          writer.writeParagraph(ln || ' ', {
            font: 'courier',
            fontSize: 8.8,
            color: [30, 41, 59],
            indentMm: 4,
            spacingAfterMm: 0.6,
          });
        }
        writer.y += 2.5;
        break;
      }
      case 'table': {
        writer.writeTable(
          block.headers.map((h) => stripMarkdownInline(h)),
          block.rows.map((r) => r.map((c) => stripMarkdownInline(c)))
        );
        break;
      }
      case 'hr': {
        writer.writeDivider();
        break;
      }
    }
  }
}

function buildPresentationsPdf(
  doc: DeskDocument,
  options: PrintExportOptions,
  lang: Language
): PdfGenerationResult {
  const pres = doc.presentationData;
  const slides = splitSlides(pres?.markdown || `# ${doc.title}`);
  const speakerNotes = pres?.speakerNotes || {};
  const theme = pres?.theme || 'editorial';

  // True 16:9 widescreen slide page (297mm x 167mm)
  const slideW = 297;
  const slideH = options.includeSpeakerNotes ? 195 : 167;
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [slideW, slideH],
    compress: true,
  });

  const themeColors =
    theme === 'slate'
      ? {
          bg: [15, 23, 42] as [number, number, number],
          title: [248, 250, 252] as [number, number, number],
          body: [203, 213, 225] as [number, number, number],
          accent: [56, 189, 248] as [number, number, number],
          muted: [148, 163, 184] as [number, number, number],
        }
      : theme === 'blueprint'
      ? {
          bg: [239, 246, 255] as [number, number, number],
          title: [30, 58, 138] as [number, number, number],
          body: [30, 41, 59] as [number, number, number],
          accent: [37, 99, 235] as [number, number, number],
          muted: [71, 85, 105] as [number, number, number],
        }
      : {
          bg: [255, 255, 255] as [number, number, number],
          title: [15, 23, 42] as [number, number, number],
          body: [51, 65, 85] as [number, number, number],
          accent: [37, 99, 235] as [number, number, number],
          muted: [100, 116, 139] as [number, number, number],
        };

  const slideStageH = 167;

  slides.forEach((slide, idx) => {
    if (idx > 0) pdf.addPage([slideW, slideH], 'landscape');

    // Slide stage background (16:9 area)
    pdf.setFillColor(...themeColors.bg);
    pdf.rect(0, 0, slideW, slideStageH, 'F');

    // Top thin accent bar
    pdf.setFillColor(...themeColors.accent);
    pdf.rect(0, 0, slideW, 2.2, 'F');

    // Slide header meta
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(...themeColors.muted);
    pdf.text(doc.title, 18, 13);
    if (options.showPageNumbers) {
      pdf.text(`Slide ${idx + 1} / ${slides.length}`, slideW - 18, 13, { align: 'right' });
    }

    // Render slide blocks cleanly inside 16:9 canvas
    const blocks = parseMarkdownBlocks(slide.markdown || '');
    let cursorY = 30;
    const maxY = slideStageH - 16;
    const contentW = slideW - 36;

    for (const block of blocks) {
      if (cursorY > maxY) break;
      if (block.type === 'heading') {
        const size = block.level === 1 ? 26 : block.level === 2 ? 19 : 15;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(size);
        pdf.setTextColor(...themeColors.title);
        const lines = pdf.splitTextToSize(stripMarkdownInline(block.text), contentW) as string[];
        for (const ln of lines) {
          if (cursorY > maxY) break;
          pdf.text(ln, 18, cursorY);
          cursorY += size * 0.42;
        }
        cursorY += 4;
      } else if (block.type === 'paragraph') {
        const imgTokens = extractMarkdownImageTokens(block.text);
        if (imgTokens.length > 0) {
          for (const tok of imgTokens) {
            const imgInfo = lookupDirectPdfImage(tok.src, options.resolvedImages);
            const availH = Math.max(20, maxY - cursorY - 6);
            if (imgInfo && availH >= 24) {
              const aspect = imgInfo.height / Math.max(1, imgInfo.width);
              let drawW = Math.min(contentW * 0.72, 180);
              let drawH = drawW * aspect;
              if (drawH > availH) {
                drawH = availH;
                drawW = drawH / aspect;
              }
              const drawX = (slideW - drawW) / 2;
              try {
                pdf.addImage(imgInfo.dataUrl, imgInfo.format, drawX, cursorY, drawW, drawH, undefined, 'FAST');
                cursorY += drawH + 4;
                continue;
              } catch {
                // fallback to caption below
              }
            }
            pdf.setFont('helvetica', 'italic');
            pdf.setFontSize(11);
            pdf.setTextColor(...themeColors.muted);
            pdf.text(tok.alt ? `[Gambar: ${tok.alt}]` : '[Gambar]', 18, cursorY);
            cursorY += 6;
          }
          const strippedRemainder = stripMarkdownInline(
            block.text.replace(new RegExp(MARKDOWN_IMAGE_RE.source, 'g'), '')
          );
          if (strippedRemainder) {
            pdf.setFont('helvetica', 'normal');
            pdf.setFontSize(13.5);
            pdf.setTextColor(...themeColors.body);
            const lines = pdf.splitTextToSize(strippedRemainder, contentW) as string[];
            for (const ln of lines) {
              if (cursorY > maxY) break;
              pdf.text(ln, 18, cursorY);
              cursorY += 6.5;
            }
            cursorY += 3;
          }
        } else {
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(13.5);
          pdf.setTextColor(...themeColors.body);
          const lines = pdf.splitTextToSize(stripMarkdownInline(block.text), contentW) as string[];
          for (const ln of lines) {
            if (cursorY > maxY) break;
            pdf.text(ln, 18, cursorY);
            cursorY += 6.5;
          }
          cursorY += 3;
        }
      } else if (block.type === 'ul' || block.type === 'ol') {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(13);
        pdf.setTextColor(...themeColors.body);
        block.items.forEach((item, i) => {
          const prefix = block.type === 'ol' ? `${i + 1}. ` : '•  ';
          const lines = pdf.splitTextToSize(
            `${prefix}${stripMarkdownInline(item)}`,
            contentW - 8
          ) as string[];
          for (const ln of lines) {
            if (cursorY > maxY) break;
            pdf.text(ln, 24, cursorY);
            cursorY += 6.2;
          }
          cursorY += 1.5;
        });
        cursorY += 2;
      } else if (block.type === 'blockquote') {
        pdf.setFont('helvetica', 'italic');
        pdf.setFontSize(13);
        pdf.setTextColor(...themeColors.muted);
        const lines = pdf.splitTextToSize(stripMarkdownInline(block.text), contentW - 12) as string[];
        for (const ln of lines) {
          if (cursorY > maxY) break;
          pdf.text(ln, 26, cursorY);
          cursorY += 6.2;
        }
        cursorY += 3;
      } else if (block.type === 'code') {
        pdf.setFont('courier', 'normal');
        pdf.setFontSize(10);
        pdf.setTextColor(...themeColors.body);
        const lines = (block.code || '').split('\n').slice(0, 10);
        for (const ln of lines) {
          if (cursorY > maxY) break;
          pdf.text(ln.slice(0, 100), 22, cursorY);
          cursorY += 4.8;
        }
        cursorY += 3;
      }
    }

    // Optional Speaker Notes strip directly beneath the 16:9 slide
    if (options.includeSpeakerNotes) {
      pdf.setFillColor(248, 250, 252);
      pdf.rect(0, slideStageH, slideW, slideH - slideStageH, 'F');
      pdf.setDrawColor(203, 213, 225);
      pdf.setLineWidth(0.3);
      pdf.line(0, slideStageH, slideW, slideStageH);

      const noteLabel = lang === 'id' ? 'Catatan Pembicara:' : 'Speaker Notes:';
      const noteText =
        (speakerNotes[idx] || '').trim() ||
        (lang === 'id' ? '(Tidak ada catatan pembicara untuk slide ini.)' : '(No speaker notes for this slide.)');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(71, 85, 105);
      pdf.text(noteLabel, 18, slideStageH + 7);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(51, 65, 85);
      const noteLines = (pdf.splitTextToSize(noteText, slideW - 36) as string[]).slice(0, 4);
      noteLines.forEach((ln, lineIdx) => {
        pdf.text(ln, 18, slideStageH + 12.5 + lineIdx * 4.2);
      });
    }
  });

  const arrayBuffer = pdf.output('arraybuffer');
  return {
    bytes: new Uint8Array(arrayBuffer),
    pageCount: pdf.getNumberOfPages(),
    fileName: slugifyFilename(doc.title || 'presentasi', 'pdf'),
  };
}

export function buildDocumentPdfBytes(
  doc: DeskDocument,
  rawOptions?: Partial<PrintExportOptions>,
  lang: Language = 'id'
): PdfGenerationResult {
  const options = getDefaultPrintOptions(doc, rawOptions);

  // Presentations uses true 16:9 widescreen multi-slide geometry
  if (doc.type === 'presentations') {
    return buildPresentationsPdf(doc, options, lang);
  }

  const dim = resolvePaperDimensionsMm(options);
  const pdf = new jsPDF({
    orientation: options.orientation,
    unit: 'mm',
    format: [dim.w, dim.h],
    compress: true,
  });

  const marginBox = resolveEffectiveMarginBoxMm(doc, options.margin, options.customMarginsMm);
  const layout = resolveActivePageLayout(doc);
  const titlePlacement = options.titlePlacement ?? layout?.printTitlePlacement ?? 'none';
  const numPlacement =
    options.pageNumberPlacement ?? (options.showPageNumbers ? 'footer' : 'none');
  const resolvedHeaderText = normalizePdfUnicodeText(
    layout?.headerText?.trim()
      ? layout.headerText.trim()
      : titlePlacement === 'header'
      ? doc.title
      : ''
  );
  const resolvedFooterText = normalizePdfUnicodeText(
    layout?.footerText?.trim()
      ? layout.footerText.trim()
      : titlePlacement === 'footer'
      ? doc.title
      : ''
  );
  const resolvedNumPos = resolveDocPrintNumberPosition(
    doc,
    options.showPageNumbers,
    numPlacement
  );

  const tpl = resolvePdfTemplateConfig(doc, options.pdfTemplate, lang);
  const accentRgb = hexToRgbTuple(tpl.accentColor, [30, 64, 175]);
  const templateFont: 'helvetica' | 'times' | 'courier' =
    tpl.templateId === 'academic_paper' || tpl.templateId === 'formal_letter'
      ? 'times'
      : tpl.templateId === 'business_report'
      ? 'helvetica'
      : getPdfFontFamily(doc);

  const writer = new MultiPagePdfWriter(
    pdf,
    marginBox,
    templateFont,
    getLineHeightFactor(doc),
    {
      headerText: resolvedHeaderText || (tpl.templateId === 'business_report' && tpl.institution ? normalizePdfUnicodeText(tpl.institution) : ''),
      footerText: resolvedFooterText,
      showPageNumbers: options.showPageNumbers && numPlacement !== 'none',
      pageNumberPosition: resolvedNumPos,
      pageNumberFormat: options.pageNumberFormat || layout?.pageNumberFormat || 'page_x_of_y',
      lang,
    }
  );

  // Render PDF Template masthead / letterhead at top of page 1 when a styled template is active
  if (tpl.templateId === 'academic_paper') {
    pdf.setDrawColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    pdf.setLineWidth(0.7);
    pdf.line(writer.margin, writer.y - 2, writer.pageW - writer.margin, writer.y - 2);
    writer.y += 2;
    writer.writeParagraph(doc.title, {
      fontSize: 17,
      bold: true,
      align: 'center',
      color: accentRgb,
      spacingAfterMm: 2,
    });
    if (tpl.author) {
      writer.writeParagraph(tpl.author, {
        fontSize: 10.5,
        bold: true,
        align: 'center',
        color: [30, 41, 59],
        spacingAfterMm: 1,
      });
    }
    if (tpl.institution) {
      writer.writeParagraph(tpl.institution, {
        fontSize: 9.5,
        italic: true,
        align: 'center',
        color: [71, 85, 105],
        spacingAfterMm: 3,
      });
    }
    writer.writeDivider();
  } else if (tpl.templateId === 'business_report') {
    const bannerH = 22;
    pdf.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    pdf.rect(writer.margin, writer.y, writer.contentW, bannerH, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(226, 232, 240);
    pdf.text(
      normalizePdfUnicodeText((tpl.institution || 'EXECUTIVE BUSINESS REPORT').toUpperCase()),
      writer.margin + 5,
      writer.y + 6.5
    );
    pdf.setFontSize(15);
    pdf.setTextColor(255, 255, 255);
    pdf.text(normalizePdfUnicodeText(doc.title).slice(0, 68), writer.margin + 5, writer.y + 13.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(226, 232, 240);
    const metaLine = [
      tpl.author ? `${lang === 'id' ? 'Disusun oleh' : 'Prepared by'}: ${tpl.author}` : '',
      new Date().toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    ]
      .filter(Boolean)
      .join('  |  ');
    pdf.text(normalizePdfUnicodeText(metaLine), writer.margin + 5, writer.y + 19);
    writer.y += bannerH + 6;
  } else if (tpl.templateId === 'formal_letter') {
    if (tpl.institution) {
      writer.writeParagraph(tpl.institution.toUpperCase(), {
        fontSize: 13.5,
        bold: true,
        align: 'center',
        color: accentRgb,
        spacingAfterMm: 1.5,
      });
    }
    pdf.setDrawColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    pdf.setLineWidth(0.9);
    pdf.line(writer.margin, writer.y, writer.pageW - writer.margin, writer.y);
    pdf.setLineWidth(0.25);
    pdf.line(writer.margin, writer.y + 1.3, writer.pageW - writer.margin, writer.y + 1.3);
    writer.y += 5;

    const todayStr = new Date().toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    if (tpl.letterNumber) {
      writer.writeParagraph(
        `${lang === 'id' ? 'Nomor' : 'Ref No.'}: ${tpl.letterNumber}   |   ${todayStr}`,
        { fontSize: 9.5, color: [51, 65, 85], spacingAfterMm: 1.5 }
      );
    } else {
      writer.writeParagraph(todayStr, {
        fontSize: 9.5,
        align: 'right',
        color: [51, 65, 85],
        spacingAfterMm: 1.5,
      });
    }
    writer.writeParagraph(`${lang === 'id' ? 'Perihal' : 'Subject'}: ${doc.title}`, {
      fontSize: 10,
      bold: true,
      color: [15, 23, 42],
      spacingAfterMm: 2,
    });
    if (tpl.recipient) {
      writer.writeParagraph(tpl.recipient, {
        fontSize: 10,
        color: [30, 41, 59],
        spacingAfterMm: 4,
      });
    }
  }

  switch (doc.type) {
    case 'docs': {
      const settings = doc.docSettings;
      if (settings?.coverPage?.enabled) {
        const cov = settings.coverPage;
        writer.skipHeaderFooterOnPages.add(1);
        writer.y = writer.pageH * 0.28;
        writer.writeParagraph(cov.title || doc.title, {
          fontSize: 24,
          bold: true,
          spacingAfterMm: 5,
        });
        if (cov.subtitle) {
          writer.writeParagraph(cov.subtitle, {
            fontSize: 13,
            color: [71, 85, 105],
            spacingAfterMm: 10,
          });
        }
        writer.writeDivider();
        if (cov.author) {
          writer.writeParagraph(`${lang === 'id' ? 'Penyusun' : 'Author'}: ${cov.author}`, {
            fontSize: 11,
            spacingAfterMm: 2,
          });
        }
        if (cov.institution) {
          writer.writeParagraph(cov.institution, {
            fontSize: 11,
            color: [71, 85, 105],
            spacingAfterMm: 2,
          });
        }
        if (cov.date) {
          writer.writeParagraph(cov.date, {
            fontSize: 10,
            color: [100, 116, 139],
            spacingAfterMm: 2,
          });
        }
        writer.newPage();
      }

      const mergedBody = applyMailMergeToMarkdown(doc.docContent || '', settings?.mailMerge);
      let fullMd = mergedBody;
      if (
        settings?.citations &&
        settings.citations.autoAppendBibliography &&
        settings.citations.items.length > 0 &&
        !/##\s+(Daftar Pustaka|References)/i.test(mergedBody)
      ) {
        fullMd = `${fullMd}\n\n${buildFormattedBibliographyMarkdown(
          settings.citations.items,
          settings.citations.style,
          lang
        )}`;
      }
      renderMarkdownBlocksToPdf(writer, fullMd, options.resolvedImages);
      break;
    }

    case 'sheets': {
      const sheet = doc.sheetData;
      writer.writeSectionHeader(
        doc.title,
        `VZ Sheets · ${sheet?.rows || 0} ${lang === 'id' ? 'baris' : 'rows'} × ${sheet?.columns || 0} ${lang === 'id' ? 'kolom' : 'cols'}`
      );
      if (sheet) {
        const evaluated = evaluateSheet(sheet);
        // Find actual populated bounding box so we never waste 15 blank pages
        let maxR = 1;
        let maxC = 1;
        for (let r = 1; r <= sheet.rows; r++) {
          for (let c = 0; c < sheet.columns; c++) {
            const ref = formatCellRef(c, r);
            if ((sheet.cells[ref] || '').trim()) {
              if (r > maxR) maxR = r;
              if (c + 1 > maxC) maxC = c + 1;
            }
          }
        }
        const colsPerBand = options.orientation === 'landscape' ? 8 : 5;
        for (let startCol = 0; startCol < maxC; startCol += colsPerBand) {
          if (startCol > 0) writer.newPage();
          const endCol = Math.min(maxC, startCol + colsPerBand);
          const headers = ['#'];
          for (let c = startCol; c < endCol; c++) {
            headers.push(colIndexToLetter(c));
          }
          const tableRows: string[][] = [];
          for (let r = 1; r <= maxR; r++) {
            const rowCells = [String(r)];
            for (let c = startCol; c < endCol; c++) {
              const ref = formatCellRef(c, r);
              rowCells.push(evaluated[ref]?.display ?? sheet.cells[ref] ?? '');
            }
            tableRows.push(rowCells);
          }
          writer.writeTable(headers, tableRows);
        }
      }
      break;
    }

    case 'forms': {
      const form = doc.formData;
      const fields = form?.fields || [];
      const singleRespIdx = options.singleFormResponseId
        ? (form?.responses || []).findIndex((r) => r.id === options.singleFormResponseId)
        : -1;
      const singleResp = singleRespIdx >= 0 ? form?.responses?.[singleRespIdx] : undefined;

      if (singleResp) {
        const respondentName = singleResp.respondentEmail || singleResp.respondent || (lang === 'id' ? 'Anonim' : 'Anonymous');
        const submittedLabel = singleResp.submittedAt.slice(0, 16).replace('T', ' ');
        const scoreBadge =
          singleResp.quizScore !== undefined
            ? ` · ${lang === 'id' ? 'Skor' : 'Score'}: ${singleResp.quizScore}/${singleResp.quizMaxScore ?? 0}${
                singleResp.resultSegmentName ? ` (${singleResp.resultSegmentName})` : ''
              }`
            : '';

        writer.writeSectionHeader(
          doc.title,
          `${lang === 'id' ? 'Respons Individual' : 'Individual Response'} #${singleRespIdx + 1}/${form?.responses.length || 1} · ${respondentName} · ${submittedLabel}${scoreBadge}`
        );

        if (form?.description) {
          writer.writeParagraph(form.description, {
            fontSize: 9.8,
            color: [71, 85, 105],
            spacingAfterMm: 3,
          });
        }

        writer.writeParagraph(
          lang === 'id' ? 'Jawaban tidak dapat diedit (Arsip Respons 1:1)' : 'Responses cannot be edited (1:1 Response Archive)',
          {
            fontSize: 8.8,
            italic: true,
            color: [100, 116, 139],
            spacingAfterMm: 4,
          }
        );

        let qNum = 0;
        fields.forEach((field) => {
          if (field.type === 'page_break' || field.type === 'section_text') {
            writer.ensureSpace(14);
            writer.writeDivider();
            writer.writeParagraph(field.label, {
              fontSize: 12,
              bold: true,
              color: [30, 64, 175],
              spacingAfterMm: 1.5,
            });
            if (field.description) {
              writer.writeParagraph(field.description, {
                fontSize: 9.5,
                color: [100, 116, 139],
                spacingAfterMm: 2.5,
              });
            }
            return;
          }
          if (field.type === 'image') {
            writer.ensureSpace(12);
            writer.writeParagraph(`[${lang === 'id' ? 'Blok Gambar' : 'Image Block'}] ${field.label}`, {
              fontSize: 9.5,
              italic: true,
              color: [100, 116, 139],
              spacingAfterMm: 2.5,
            });
            return;
          }

          qNum += 1;
          writer.ensureSpace(18);
          const req = field.required ? ' *' : '';
          const ptsLabel =
            form?.settings?.quizMode && field.points
              ? ` (${field.points} ${lang === 'id' ? 'poin' : 'pts'})`
              : '';
          writer.writeParagraph(`${qNum}. ${field.label}${req}${ptsLabel}`, {
            fontSize: 10.8,
            bold: true,
            spacingAfterMm: 1.2,
          });
          if (field.description) {
            writer.writeParagraph(field.description, {
              fontSize: 9,
              color: [100, 116, 139],
              spacingAfterMm: 1.5,
            });
          }

          const rawAns = (singleResp.values[field.id] ?? '').trim();
          const att = singleResp.attachments?.[field.id];

          if (
            (field.type === 'radio' || field.type === 'select' || field.type === 'yesno') &&
            field.options?.length
          ) {
            let matchedOption = false;
            for (const opt of field.options) {
              const isSelected = rawAns === opt;
              if (isSelected) matchedOption = true;
              writer.writeParagraph(`${isSelected ? '[X]' : '[  ]'}  ${opt}`, {
                fontSize: 9.8,
                bold: isSelected,
                color: isSelected ? [29, 78, 216] : [71, 85, 105],
                indentMm: 5,
                spacingAfterMm: 1,
              });
            }
            if (rawAns && !matchedOption) {
              writer.writeParagraph(
                `[X]  ${lang === 'id' ? 'Lainnya' : 'Other'}: ${rawAns}`,
                {
                  fontSize: 9.8,
                  bold: true,
                  color: [29, 78, 216],
                  indentMm: 5,
                  spacingAfterMm: 1.2,
                }
              );
            }
            writer.y += 1.5;
          } else if (field.type === 'checkbox' && field.options?.length) {
            const pickedSet = new Set(
              rawAns
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            );
            for (const opt of field.options) {
              const isSelected = pickedSet.has(opt);
              if (isSelected) pickedSet.delete(opt);
              writer.writeParagraph(`${isSelected ? '[X]' : '[  ]'}  ${opt}`, {
                fontSize: 9.8,
                bold: isSelected,
                color: isSelected ? [29, 78, 216] : [71, 85, 105],
                indentMm: 5,
                spacingAfterMm: 1,
              });
            }
            if (pickedSet.size > 0) {
              writer.writeParagraph(
                `[X]  ${lang === 'id' ? 'Lainnya' : 'Other'}: ${Array.from(pickedSet).join(', ')}`,
                {
                  fontSize: 9.8,
                  bold: true,
                  color: [29, 78, 216],
                  indentMm: 5,
                  spacingAfterMm: 1.2,
                }
              );
            }
            writer.y += 1.5;
          } else if (field.type === 'file' && att) {
            writer.writeParagraph(
              `${lang === 'id' ? 'Berkas Terlampir' : 'Attached File'}: ${att.fileName} (${Math.max(1, Math.round(att.sizeBytes / 1024))} KB)`,
              {
                fontSize: 9.8,
                bold: true,
                color: [29, 78, 216],
                indentMm: 5,
                spacingAfterMm: 2.5,
              }
            );
          } else {
            const displayAns =
              rawAns || (lang === 'id' ? '— (Tidak dijawab)' : '— (No answer provided)');
            writer.writeParagraph(displayAns, {
              fontSize: 10,
              bold: Boolean(rawAns),
              italic: !rawAns,
              color: rawAns ? [15, 23, 42] : [148, 163, 184],
              indentMm: 5,
              spacingAfterMm: 2.8,
            });
          }

          if (form?.settings?.quizMode && field.correctAnswer) {
            const isCorrect =
              rawAns.toLowerCase() === field.correctAnswer.trim().toLowerCase();
            writer.writeParagraph(
              `${isCorrect ? (lang === 'id' ? 'Benar' : 'Correct') : lang === 'id' ? 'Kunci Jawaban' : 'Answer Key'}: ${field.correctAnswer}${
                field.answerFeedback ? ` — ${field.answerFeedback}` : ''
              }`,
              {
                fontSize: 8.8,
                color: isCorrect ? [21, 128, 61] : [180, 83, 9],
                indentMm: 5,
                spacingAfterMm: 2.5,
              }
            );
          }
        });
        break;
      }

      writer.writeSectionHeader(doc.title, form?.description || 'VZ Forms');
      fields.forEach((field, idx) => {
        writer.ensureSpace(18);
        const req = field.required ? ' *' : '';
        writer.writeParagraph(`${idx + 1}. ${field.label}${req}`, {
          fontSize: 11,
          bold: true,
          spacingAfterMm: 1.5,
        });
        if (field.type === 'select' && field.options?.length) {
          for (const opt of field.options) {
            writer.writeParagraph(`[  ]  ${opt}`, {
              fontSize: 9.8,
              indentMm: 5,
              spacingAfterMm: 1.2,
            });
          }
        } else if (field.type === 'rating') {
          writer.writeParagraph('[ 1 ]   [ 2 ]   [ 3 ]   [ 4 ]   [ 5 ]', {
            fontSize: 9.8,
            indentMm: 5,
            spacingAfterMm: 2,
          });
        } else {
          writer.writeParagraph(
            field.type === 'textarea'
              ? '___________________________________________________________________\n___________________________________________________________________'
              : '___________________________________________________________________',
            { fontSize: 9.5, indentMm: 5, color: [148, 163, 184], spacingAfterMm: 3 }
          );
        }
      });

      if (options.includeFormResponses && form?.responses && form.responses.length > 0) {
        writer.newPage();
        writer.writeSectionHeader(
          lang === 'id' ? 'Ringkasan Respons Formulir' : 'Form Responses Summary',
          `${form.responses.length} ${lang === 'id' ? 'tanggapan tercatat' : 'recorded responses'}`
        );
        const headers = [
          lang === 'id' ? 'Responden' : 'Respondent',
          lang === 'id' ? 'Waktu' : 'Submitted',
          ...fields.slice(0, 4).map((f) => f.label),
        ];
        const rows = form.responses.map((resp) => [
          resp.respondent || '-',
          resp.submittedAt.slice(0, 16).replace('T', ' '),
          ...fields.slice(0, 4).map((f) => resp.values[f.id] || '-'),
        ]);
        writer.writeTable(headers, rows);
      }
      break;
    }

    case 'diary': {
      const diary = doc.diaryData;
      const allEntries = diary?.entries || [];
      const entries =
        options.diaryScope === 'active' && options.activeDiaryEntryId
          ? allEntries.filter((e) => e.id === options.activeDiaryEntryId)
          : allEntries;
      const list = entries.length > 0 ? entries : allEntries;

      writer.writeSectionHeader(
        diary?.notebookName || doc.title,
        `VZ Diary · ${list.length} ${lang === 'id' ? 'entri jurnal' : 'journal entries'}`
      );
      list.forEach((entry, idx) => {
        if (idx > 0) writer.writeDivider();
        writer.writeParagraph(`${entry.date} — ${entry.title}`, {
          fontSize: 13,
          bold: true,
          spacingAfterMm: 1.5,
        });
        const meta = [
          `${lang === 'id' ? 'Suasana' : 'Mood'}: ${entry.mood}`,
          entry.tags.length ? `Tag: ${entry.tags.join(', ')}` : '',
        ]
          .filter(Boolean)
          .join('  ·  ');
        writer.writeParagraph(meta, {
          fontSize: 9,
          color: [100, 116, 139],
          spacingAfterMm: 2.5,
        });
        renderMarkdownBlocksToPdf(writer, entry.body || '', options.resolvedImages);
      });
      break;
    }

    case 'press': {
      const press = doc.pressData;
      writer.writeParagraph((press?.masthead || doc.title).toUpperCase(), {
        fontSize: 18,
        bold: true,
        spacingAfterMm: 1.5,
      });
      writer.writeParagraph(
        `${press?.issueLabel || 'VZ Press'} · ${press?.format?.toUpperCase() || 'A4'} · ${press?.columns || 2} ${lang === 'id' ? 'Kolom' : 'Columns'}`,
        { fontSize: 9, color: [100, 116, 139], spacingAfterMm: 3 }
      );
      writer.writeDivider();
      if (press?.leadTitle) {
        writer.writeParagraph(press.leadTitle, { fontSize: 15, bold: true, spacingAfterMm: 2 });
      }
      if (press?.leadSummary) {
        writer.writeParagraph(press.leadSummary, {
          fontSize: 10.8,
          italic: true,
          color: [71, 85, 105],
          spacingAfterMm: 5,
        });
      }
      for (const sec of press?.sections || []) {
        if (sec.kicker) {
          writer.writeParagraph(sec.kicker.toUpperCase(), {
            fontSize: 8.5,
            bold: true,
            color: [37, 99, 235],
            spacingAfterMm: 1,
          });
        }
        writer.writeParagraph(sec.heading, { fontSize: 12.5, bold: true, spacingAfterMm: 1.8 });
        renderMarkdownBlocksToPdf(writer, sec.body || '', options.resolvedImages);
      }
      break;
    }

    case 'flowcharts': {
      const fc = doc.flowchartData;
      writer.writeSectionHeader(
        doc.title,
        `VZ Flowcharts · ${fc?.nodes.length || 0} node · ${fc?.edges.length || 0} relasi`
      );
      if (options.visualSnapshotDataUrl) {
        writer.embedImageCentered(options.visualSnapshotDataUrl, 105);
      }
      if (fc?.nodes.length) {
        writer.writeTable(
          ['ID', 'Node', lang === 'id' ? 'Tipe' : 'Kind', lang === 'id' ? 'Subjudul' : 'Sublabel'],
          fc.nodes.map((n) => [n.id, n.label, n.kind, n.sublabel || '-'])
        );
      }
      if (fc?.edges.length) {
        const nodeMap = new Map((fc.nodes || []).map((n) => [n.id, n.label]));
        writer.writeTable(
          [lang === 'id' ? 'Dari' : 'From', lang === 'id' ? 'Ke' : 'To', 'Label'],
          fc.edges.map((e) => [
            nodeMap.get(e.from) || e.from,
            nodeMap.get(e.to) || e.to,
            e.label || '-',
          ])
        );
      }
      break;
    }

    case 'draw': {
      const draw = doc.drawData;
      writer.writeSectionHeader(
        doc.title,
        `VZ Draw · ${draw?.width || 900}×${draw?.height || 560}px · ${draw?.shapes.length || 0} objek vektor`
      );
      if (options.visualSnapshotDataUrl) {
        writer.embedImageCentered(options.visualSnapshotDataUrl, 120);
      }
      if (draw?.shapes.length) {
        writer.writeTable(
          ['#', lang === 'id' ? 'Bentuk' : 'Shape', 'X, Y', lang === 'id' ? 'Ukuran' : 'Size', 'Teks'],
          draw.shapes.map((s, i) => [
            String(i + 1),
            s.kind,
            `${Math.round(s.x)}, ${Math.round(s.y)}`,
            `${Math.round(s.w)}×${Math.round(s.h)}`,
            s.text || '-',
          ])
        );
      }
      break;
    }

    case 'craft': {
      const craft = doc.craftData;
      writer.writeSectionHeader(
        doc.title,
        `VZ Craft 3D · ${craft?.primitives.length || 0} objek 3D · Shading: ${craft?.shading || 'solid'}`
      );
      if (options.visualSnapshotDataUrl) {
        writer.embedImageCentered(options.visualSnapshotDataUrl, 115);
      }
      if (craft?.primitives.length) {
        writer.writeTable(
          [lang === 'id' ? 'Nama' : 'Name', lang === 'id' ? 'Bentuk' : 'Kind', 'Pos (X,Y,Z)', 'Skala', 'Warna'],
          craft.primitives.map((p) => [
            p.name,
            p.kind,
            `${p.x}, ${p.y}, ${p.z}`,
            `${p.sx}×${p.sy}×${p.sz}`,
            p.color,
          ])
        );
      }
      break;
    }

    case 'design': {
      const design = doc.designData;
      writer.writeSectionHeader(
        doc.title,
        `VZ Design · Preset ${design?.preset || '16:9'} (${design?.width || 960}×${design?.height || 540}) · ${design?.layers.length || 0} layer`
      );
      if (options.visualSnapshotDataUrl) {
        writer.embedImageCentered(options.visualSnapshotDataUrl, 120);
      }
      if (design?.layers.length) {
        writer.writeTable(
          ['#', 'Layer', lang === 'id' ? 'Tipe' : 'Type', 'Konten / Warna', 'Opasitas'],
          design.layers.map((l, i) => [
            String(i + 1),
            l.name,
            l.kind,
            l.text || l.fill || '-',
            `${Math.round((l.opacity ?? 1) * 100)}%`,
          ])
        );
      }
      break;
    }

    case 'motion': {
      const motion = doc.motionData;
      writer.writeSectionHeader(
        doc.title,
        `VZ Motion · ${motion?.durationSec || 4}s @ ${motion?.fps || 30} FPS · ${motion?.tracks.length || 0} track`
      );
      if (options.visualSnapshotDataUrl) {
        writer.embedImageCentered(options.visualSnapshotDataUrl, 110);
      }
      if (motion?.tracks.length) {
        writer.writeTable(
          ['Track', lang === 'id' ? 'Bentuk' : 'Shape', 'Easing', 'Start -> End', 'Skala'],
          motion.tracks.map((tr) => [
            tr.name,
            tr.shape,
            tr.easing || 'easeInOut',
            `(${tr.startX},${tr.startY}) -> (${tr.endX},${tr.endY})`,
            `${tr.startScale} -> ${tr.endScale}`,
          ])
        );
      }
      break;
    }

    case 'math': {
      const math = doc.mathData;
      writer.writeSectionHeader(
        doc.title,
        `VZ Math · Plot f(x) = ${math?.plotExpression || '-'} [${math?.xMin ?? -10}, ${math?.xMax ?? 10}]`
      );
      if (options.visualSnapshotDataUrl) {
        writer.embedImageCentered(options.visualSnapshotDataUrl, 85);
      }
      const rows = (math?.blocks || []).map((b, i) => {
        const res = evaluateScientificExpr(b.expression);
        return [
          String(i + 1),
          b.label,
          b.expression,
          res.ok ? String(Number(res.value.toFixed(6))) : `Error: ${res.error}`,
          b.note || '-',
        ];
      });
      writer.writeTable(
        ['#', 'Label', lang === 'id' ? 'Ekspresi' : 'Expression', lang === 'id' ? 'Hasil' : 'Result', lang === 'id' ? 'Catatan' : 'Note'],
        rows
      );
      break;
    }

    case 'ekonometrics': {
      const ek = doc.ekonometricsData;
      const ols = computeOlsRegression(ek?.rows || []);
      writer.writeSectionHeader(
        doc.title,
        `VZ Ekonometrics · Y = ${ols.intercept.toFixed(4)} + ${ols.slope.toFixed(4)}X · R² = ${ols.rSquared.toFixed(4)} · r = ${ols.r.toFixed(4)} · n = ${ols.n}`
      );
      if (options.visualSnapshotDataUrl) {
        writer.embedImageCentered(options.visualSnapshotDataUrl, 85);
      }
      if (ek?.notes) {
        writer.writeParagraph(ek.notes, { fontSize: 10, spacingAfterMm: 4 });
      }
      writer.writeTable(
        [
          lang === 'id' ? 'Observasi' : 'Label',
          ek?.xLabel || 'X',
          ek?.yLabel || 'Y',
          'Y-Hat',
          'Residual',
        ],
        ols.points.map((pt) => [
          pt.label,
          pt.x.toFixed(3),
          pt.y.toFixed(3),
          pt.yHat.toFixed(3),
          pt.residual.toFixed(3),
        ])
      );
      break;
    }

    case 'metrics': {
      const mt = doc.metricsData;
      const totalViews = (mt?.series || []).reduce((s, p) => s + p.views, 0);
      const totalVisitors = (mt?.series || []).reduce((s, p) => s + p.visitors, 0);
      const totalUgc = (mt?.series || []).reduce((s, p) => s + p.ugcReads, 0);
      writer.writeSectionHeader(
        doc.title,
        `VZ Metrics · ${mt?.siteDomain || 'view.vz.gay'} (${mt?.period || '7d'}) · Views: ${totalViews} · Visitors: ${totalVisitors} · UGC Reads: ${totalUgc}`
      );
      if (options.visualSnapshotDataUrl) {
        writer.embedImageCentered(options.visualSnapshotDataUrl, 80);
      }
      if (mt?.series.length) {
        writer.writeTable(
          [lang === 'id' ? 'Tanggal' : 'Date', 'Views', 'Visitors', 'UGC Reads'],
          mt.series.map((p) => [p.date, String(p.views), String(p.visitors), String(p.ugcReads)])
        );
      }
      if (mt?.topPages.length) {
        writer.writeTable(
          [lang === 'id' ? 'Halaman' : 'Page', 'Slug', 'Views', 'Avg Dur (s)'],
          mt.topPages.map((pg) => [pg.title, pg.slug, String(pg.views), String(pg.avgDurationSec)])
        );
      }
      break;
    }

    case 'chat': {
      const chat = doc.chatData;
      writer.writeSectionHeader(
        doc.title,
        `VZ Chat · ${chat?.channels.length || 0} ${lang === 'id' ? 'kanal diskusi' : 'channels'}`
      );
      for (const ch of chat?.channels || []) {
        writer.writeParagraph(`#${ch.name}${ch.topic ? ` — ${ch.topic}` : ''}`, {
          fontSize: 12.5,
          bold: true,
          spacingAfterMm: 2,
        });
        for (const msg of ch.messages) {
          writer.writeParagraph(
            `[${msg.sentAt.slice(0, 16).replace('T', ' ')}] ${msg.senderName} (${msg.senderEmail}):`,
            { fontSize: 8.8, bold: true, color: [71, 85, 105], spacingAfterMm: 0.5 }
          );
          writer.writeParagraph(msg.text, {
            fontSize: 10,
            indentMm: 4,
            spacingAfterMm: 2.5,
          });
        }
        writer.writeDivider();
      }
      break;
    }

    case 'groups': {
      const groups = doc.groupsData;
      writer.writeSectionHeader(
        doc.title,
        `VZ Groups · ${groups?.groups.length || 0} ${lang === 'id' ? 'grup tim' : 'team groups'}`
      );
      for (const g of groups?.groups || []) {
        writer.writeParagraph(`${g.name} (@${g.handle})`, {
          fontSize: 12.5,
          bold: true,
          spacingAfterMm: 1,
        });
        if (g.description) {
          writer.writeParagraph(g.description, {
            fontSize: 9.5,
            color: [100, 116, 139],
            spacingAfterMm: 2.5,
          });
        }
        writer.writeTable(
          [lang === 'id' ? 'Nama' : 'Name', 'Email SSO', lang === 'id' ? 'Peran' : 'Role'],
          g.members.map((m) => [m.name, m.email, m.role])
        );
      }
      break;
    }

    case 'contacts': {
      const contacts = doc.contactsData;
      writer.writeSectionHeader(
        doc.title,
        `VZ Contacts · ${contacts?.contacts.length || 0} ${lang === 'id' ? 'kontak' : 'contacts'}`
      );
      writer.writeTable(
        [lang === 'id' ? 'Nama' : 'Name', 'Email SSO', lang === 'id' ? 'Organisasi' : 'Org', lang === 'id' ? 'Peran' : 'Role', lang === 'id' ? 'Telepon' : 'Phone'],
        (contacts?.contacts || []).map((c) => [
          c.name,
          c.ssoEmail,
          c.org || '-',
          c.role || '-',
          c.phone || '-',
        ])
      );
      break;
    }
  }

  if (tpl.templateId === 'formal_letter') {
    writer.y += 6;
    writer.writeParagraph(lang === 'id' ? 'Hormat kami,' : 'Sincerely,', {
      fontSize: 10,
      color: [30, 41, 59],
      spacingAfterMm: 14,
    });
    writer.writeParagraph(tpl.author || (lang === 'id' ? 'Penandatangan' : 'Signatory'), {
      fontSize: 10.5,
      bold: true,
      color: accentRgb,
      spacingAfterMm: 1,
    });
    if (tpl.institution) {
      writer.writeParagraph(tpl.institution, {
        fontSize: 9.5,
        color: [71, 85, 105],
        spacingAfterMm: 2,
      });
    }
  }

  writer.stampHeadersAndFooters(
    tpl.watermarkText
      ? { text: tpl.watermarkText, opacity: tpl.watermarkOpacity ?? 0.09 }
      : undefined
  );
  const arrayBuffer = pdf.output('arraybuffer');
  const singleFormRespIdx =
    doc.type === 'forms' && options.singleFormResponseId
      ? (doc.formData?.responses || []).findIndex((r) => r.id === options.singleFormResponseId)
      : -1;
  const singleFormResp =
    singleFormRespIdx >= 0 ? doc.formData?.responses?.[singleFormRespIdx] : undefined;
  const pdfBaseName = singleFormResp
    ? `${doc.title || 'forms'}-respons-${singleFormRespIdx + 1}-${singleFormResp.respondentEmail || singleFormResp.respondent || 'anonim'}`
    : doc.title || doc.type;
  return {
    bytes: new Uint8Array(arrayBuffer),
    pageCount: pdf.getNumberOfPages(),
    fileName: slugifyFilename(pdfBaseName, 'pdf'),
  };
}

export async function downloadDocumentAsPdf(
  doc: DeskDocument,
  rawOptions?: Partial<PrintExportOptions>,
  lang: Language = 'id',
  captureRoot?: HTMLElement | null
): Promise<PdfGenerationResult> {
  const options = getDefaultPrintOptions(doc, rawOptions);
  if (!options.visualSnapshotDataUrl) {
    const needsVisual =
      doc.type === 'flowcharts' ||
      doc.type === 'draw' ||
      doc.type === 'craft' ||
      doc.type === 'design' ||
      doc.type === 'motion' ||
      doc.type === 'math' ||
      doc.type === 'ekonometrics' ||
      doc.type === 'metrics';
    if (needsVisual) {
      options.visualSnapshotDataUrl = await captureVisualElementAsDataUrl(doc, captureRoot);
    }
  }

  // Pre-resolve and rasterize all Markdown/R2 images (WebP/AVIF/JXL/PNG/JPEG) into native PDF images
  if (!options.resolvedImages) {
    options.resolvedImages = await resolveDocumentPdfImages(doc);
  }

  const result = buildDocumentPdfBytes(doc, options, lang);
  const blob = new Blob([result.bytes as unknown as BlobPart], { type: 'application/pdf' });
  downloadBlobFile(result.fileName, blob);
  return result;
}

// ============================================================================
// ENGINE 2: ISOLATED SANITIZED MULTI-PAGE PRINT HTML & IFRAME PRINT SANDBOX
// ============================================================================

function renderSafeVisualImgHtml(dataUrl?: string, alt = 'Visual'): string {
  if (!isSafePrintImageUri(dataUrl)) return '';
  return `<figure class="visual-frame"><img src="${escapeHtmlStrict(dataUrl!)}" alt="${escapeHtmlStrict(alt)}" /></figure>`;
}

function buildHtmlTable(headers: string[], rows: string[][]): string {
  const th = headers.map((h) => `<th>${escapeHtmlStrict(h)}</th>`).join('');
  const trs = rows
    .map(
      (r) =>
        `<tr>${headers
          .map((_, i) => `<td>${escapeHtmlStrict(r[i] ?? '')}</td>`)
          .join('')}</tr>`
    )
    .join('');
  return `<table><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table>`;
}

export function estimateMarkdownPageCount(markdown: string): number {
  const source = (markdown || '').trim();
  if (!source) return 1;

  // Count explicit manual page breaks
  const explicitBreaks = (source.match(/<!--\s*pagebreak\s*-->/gi) || []).length;

  // Count embedded images (Markdown syntax + raw <figure data-vz-img-...> / <img ...>)
  const mdImages = extractMarkdownImageTokens(source).length;
  const rawImgMatches = (source.match(/<img\b[^>]*>/gi) || []).length;
  const imageCount = Math.max(mdImages, rawImgMatches);

  // Strip image syntax, HTML tags, and comments before counting words
  const plainText = source
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  const wordCount = plainText.trim().split(/\s+/).filter(Boolean).length;

  // Count table rows and fenced code blocks which consume extra vertical height
  const tableRows = (source.match(/^\|.+\|$/gm) || []).length;
  const codeFences = Math.floor((source.match(/^```/gm) || []).length / 2);

  // Weighted vertical page equivalents (A4 normal margins)
  const weightedPages =
    wordCount / 360 +
    imageCount * 0.55 +
    tableRows * 0.045 +
    codeFences * 0.25;

  return Math.max(1, Math.ceil(weightedPages) + explicitBreaks);
}

export function buildIsolatedPrintDocument(
  doc: DeskDocument,
  rawOptions?: Partial<PrintExportOptions>,
  lang: Language = 'id'
): IsolatedPrintDocument {
  const options = getDefaultPrintOptions(doc, rawOptions);
  const marginBox = resolveEffectiveMarginBoxMm(doc, options.margin, options.customMarginsMm);
  const activeLayout = resolveActivePageLayout(doc);
  const dim = resolvePaperDimensionsMm(options);
  const pageWmm = options.orientation === 'landscape' ? dim.h : dim.w;
  const pageHmm = options.orientation === 'landscape' ? dim.w : dim.h;
  const pageSizeCss =
    doc.type === 'presentations'
      ? `297mm ${options.includeSpeakerNotes ? '195mm' : '167mm'}`
      : options.paperSize === 'a4' || options.paperSize === 'letter' || options.paperSize === 'legal'
      ? `${options.paperSize.toUpperCase()} ${options.orientation}`
      : `${pageWmm}mm ${pageHmm}mm`;

  // True proportional preview geometry so Portrait vs Landscape flips visibly inside PrintPreviewModal
  // and ruler margins (top/right/bottom/left) match exact paper scale.
  const previewSheetWidthPx =
    doc.type === 'presentations'
      ? 740
      : options.orientation === 'landscape'
      ? 720
      : 480;
  const pxPerMm = previewSheetWidthPx / Math.max(100, pageWmm);
  const previewMinHeightPx = Math.round(pageHmm * pxPerMm);
  const previewPadTopPx = Math.round(marginBox.top * pxPerMm);
  const previewPadRightPx = Math.round(marginBox.right * pxPerMm);
  const previewPadBottomPx = Math.round(marginBox.bottom * pxPerMm);
  const previewPadLeftPx = Math.round(marginBox.left * pxPerMm);
  const pageMarginCss = `${marginBox.top}mm ${marginBox.right}mm ${marginBox.bottom}mm ${marginBox.left}mm`;

  const tpl = resolvePdfTemplateConfig(doc, options.pdfTemplate, lang);
  const accentHex = sanitizePdfHexColor(tpl.accentColor, '#1e40af');

  const fontCss =
    tpl.templateId === 'academic_paper' || tpl.templateId === 'formal_letter'
      ? `Georgia, 'Times New Roman', serif`
      : tpl.templateId === 'business_report'
      ? `'DM Sans', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`
      : activeLayout?.fontFamily === 'serif'
      ? `Georgia, 'Times New Roman', serif`
      : activeLayout?.fontFamily === 'mono'
      ? `'JetBrains Mono', ui-monospace, monospace`
      : `'DM Sans', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`;

  const lineHeightCss =
    tpl.templateId === 'academic_paper'
      ? '1.45'
      : tpl.templateId === 'formal_letter'
      ? '1.55'
      : activeLayout?.lineSpacing || '1.5';
  const headerText = activeLayout?.headerText?.trim() || '';
  const footerText = activeLayout?.footerText?.trim() || '';

  let bodyHtml = '';
  let estimatedPages = 1;

  if (doc.type === 'presentations') {
    const pres = doc.presentationData;
    const slides = splitSlides(pres?.markdown || `# ${doc.title}`);
    const speakerNotes = pres?.speakerNotes || {};
    const theme = pres?.theme || 'editorial';
    estimatedPages = Math.max(1, slides.length);

    bodyHtml = slides
      .map((slide, idx) => {
        const note = (speakerNotes[idx] || '').trim();
        const noteHtml = options.includeSpeakerNotes
          ? `<div class="slide-notes"><strong>${
              lang === 'id' ? 'Catatan Pembicara' : 'Speaker Notes'
            }:</strong> ${escapeHtmlStrict(
              note ||
                (lang === 'id'
                  ? 'Tidak ada catatan pembicara untuk slide ini.'
                  : 'No speaker notes for this slide.')
            )}</div>`
          : '';
        return `
          <section class="slide-page theme-${escapeHtmlStrict(theme)}">
            <div class="slide-stage">
              <div class="slide-meta">
                <span>${escapeHtmlStrict(doc.title)}</span>
                ${
                  options.showPageNumbers
                    ? `<span>Slide ${idx + 1} / ${slides.length}</span>`
                    : ''
                }
              </div>
              <div class="slide-body">${markdownToSafeHtml(slide.markdown)}</div>
            </div>
            ${noteHtml}
          </section>
        `;
      })
      .join('\n');
  } else if (doc.type === 'docs') {
    const settings = doc.docSettings;
    let coverHtml = '';
    if (settings?.coverPage?.enabled) {
      const cov = settings.coverPage;
      estimatedPages += 1;
      coverHtml = `
        <section class="doc-cover-page">
          <h1>${escapeHtmlStrict(cov.title || doc.title)}</h1>
          ${cov.subtitle ? `<p class="cover-sub">${escapeHtmlStrict(cov.subtitle)}</p>` : ''}
          <hr />
          <div class="cover-meta">
            ${cov.author ? `<div><strong>${lang === 'id' ? 'Penyusun' : 'Author'}:</strong> ${escapeHtmlStrict(cov.author)}</div>` : ''}
            ${cov.institution ? `<div>${escapeHtmlStrict(cov.institution)}</div>` : ''}
            ${cov.date ? `<div>${escapeHtmlStrict(cov.date)}</div>` : ''}
          </div>
        </section>
      `;
    }

    const mergedBody = applyMailMergeToMarkdown(doc.docContent || '', settings?.mailMerge);
    let fullMd = mergedBody;
    if (
      settings?.citations &&
      settings.citations.autoAppendBibliography &&
      settings.citations.items.length > 0 &&
      !/##\s+(Daftar Pustaka|References)/i.test(mergedBody)
    ) {
      fullMd = `${fullMd}\n\n${buildFormattedBibliographyMarkdown(
        settings.citations.items,
        settings.citations.style,
        lang
      )}`;
    }
    const bodyEstimated = estimateMarkdownPageCount(fullMd);
    estimatedPages = (settings?.coverPage?.enabled ? 1 : 0) + bodyEstimated;

    bodyHtml = `
      ${coverHtml}
      <article class="doc-flow ${
        settings?.pageLayout?.columns === 3
          ? 'cols-3'
          : settings?.pageLayout?.columns === 2
          ? 'cols-2'
          : ''
      }">
        ${headerText ? `<div class="running-header">${escapeHtmlStrict(headerText)}</div>` : ''}
        ${markdownToSafeHtml(fullMd)}
      </article>
    `;
  } else if (doc.type === 'sheets') {
    const sheet = doc.sheetData;
    if (sheet) {
      const evaluated = evaluateSheet(sheet);
      let maxR = 1;
      let maxC = 1;
      for (let r = 1; r <= sheet.rows; r++) {
        for (let c = 0; c < sheet.columns; c++) {
          const ref = formatCellRef(c, r);
          if ((sheet.cells[ref] || '').trim()) {
            if (r > maxR) maxR = r;
            if (c + 1 > maxC) maxC = c + 1;
          }
        }
      }
      const headers = ['#'];
      for (let c = 0; c < maxC; c++) headers.push(colIndexToLetter(c));
      const rows: string[][] = [];
      for (let r = 1; r <= maxR; r++) {
        const line = [String(r)];
        for (let c = 0; c < maxC; c++) {
          const ref = formatCellRef(c, r);
          line.push(evaluated[ref]?.display ?? sheet.cells[ref] ?? '');
        }
        rows.push(line);
      }
      estimatedPages = Math.max(1, Math.ceil(maxR / 26));
      bodyHtml = `
        <header class="doc-header">
          <h1>${escapeHtmlStrict(doc.title)}</h1>
          <p class="doc-meta">VZ Sheets · ${maxR} × ${maxC}</p>
        </header>
        ${buildHtmlTable(headers, rows)}
      `;
    }
  } else if (doc.type === 'forms') {
    const form = doc.formData;
    const fields = form?.fields || [];
    const singleRespIdx = options.singleFormResponseId
      ? (form?.responses || []).findIndex((r) => r.id === options.singleFormResponseId)
      : -1;
    const singleResp = singleRespIdx >= 0 ? form?.responses?.[singleRespIdx] : undefined;

    if (singleResp) {
      const respondentName =
        singleResp.respondentEmail ||
        singleResp.respondent ||
        (lang === 'id' ? 'Anonim' : 'Anonymous');
      const submittedTime = new Date(singleResp.submittedAt).toLocaleString(
        lang === 'id' ? 'id-ID' : 'en-US'
      );
      let qCounter = 0;
      const singleFieldsHtml = fields
        .map((f) => {
          if (f.type === 'page_break' || f.type === 'section_text') {
            return `<div class="form-item" style="border-top:2px solid #cbd5e1;padding-top:10pt;margin-top:12pt">
              <div class="form-q" style="font-size:12pt;color:#1e40af">${escapeHtmlStrict(f.label)}</div>
              ${f.description ? `<p class="doc-meta">${escapeHtmlStrict(f.description)}</p>` : ''}
            </div>`;
          }
          if (f.type === 'image') {
            return `<div class="form-item">
              <div class="form-q">${escapeHtmlStrict(f.label)}</div>
              ${isSafePrintImageUri(f.imageUrl) ? renderSafeVisualImgHtml(f.imageUrl, f.label) : ''}
            </div>`;
          }

          qCounter += 1;
          const rawVal = (singleResp.values[f.id] ?? '').trim();
          const att = singleResp.attachments?.[f.id];
          const ptsTag =
            form?.settings?.quizMode && f.points
              ? ` <span style="font-size:8.5pt;font-weight:500;color:#64748b">(${f.points} ${lang === 'id' ? 'poin' : 'pts'})</span>`
              : '';

          let answerHtml = '';
          if (
            (f.type === 'radio' || f.type === 'select' || f.type === 'yesno') &&
            f.options?.length
          ) {
            let matched = false;
            const items = f.options.map((opt) => {
              const selected = rawVal === opt;
              if (selected) matched = true;
              return `<li style="${selected ? 'font-weight:700;color:#1d4ed8' : 'color:#475569'}">${
                selected ? '◉' : '○'
              } ${escapeHtmlStrict(opt)}</li>`;
            });
            if (rawVal && !matched) {
              items.push(
                `<li style="font-weight:700;color:#1d4ed8">◉ ${
                  lang === 'id' ? 'Lainnya' : 'Other'
                }: ${escapeHtmlStrict(rawVal)}</li>`
              );
            }
            answerHtml = `<ul class="choice-list">${items.join('')}</ul>`;
          } else if (f.type === 'checkbox' && f.options?.length) {
            const picked = new Set(
              rawVal
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            );
            const items = f.options.map((opt) => {
              const selected = picked.has(opt);
              if (selected) picked.delete(opt);
              return `<li style="${selected ? 'font-weight:700;color:#1d4ed8' : 'color:#475569'}">${
                selected ? '☑' : '☐'
              } ${escapeHtmlStrict(opt)}</li>`;
            });
            if (picked.size > 0) {
              items.push(
                `<li style="font-weight:700;color:#1d4ed8">☑ ${
                  lang === 'id' ? 'Lainnya' : 'Other'
                }: ${escapeHtmlStrict(Array.from(picked).join(', '))}</li>`
              );
            }
            answerHtml = `<ul class="choice-list">${items.join('')}</ul>`;
          } else if (f.type === 'rating' || f.type === 'linear_scale' || f.type === 'nps') {
            const min = f.scaleMin ?? (f.type === 'nps' ? 0 : 1);
            const max = f.scaleMax ?? (f.type === 'nps' ? 10 : 5);
            const pills: string[] = [];
            for (let n = min; n <= max; n++) {
              const active = rawVal === String(n);
              pills.push(
                `<span style="display:inline-block;padding:2pt 7pt;margin-right:4pt;border-radius:4px;border:1px solid ${
                  active ? '#1d4ed8' : '#cbd5e1'
                };background:${active ? '#dbeafe' : '#f8fafc'};color:${
                  active ? '#1e3a8a' : '#475569'
                };font-weight:${active ? '700' : '400'}">${n}</span>`
              );
            }
            answerHtml = `<div class="rating-row">${
              f.scaleMinLabel ? `<span style="font-size:8.5pt;color:#64748b;margin-right:6pt">${escapeHtmlStrict(f.scaleMinLabel)}</span>` : ''
            }${pills.join('')}${
              f.scaleMaxLabel ? `<span style="font-size:8.5pt;color:#64748b;margin-left:4pt">${escapeHtmlStrict(f.scaleMaxLabel)}</span>` : ''
            }</div>`;
          } else if (f.type === 'file' && att) {
            answerHtml = `<div style="padding:6pt 10pt;border:1px solid #bfdbfe;background:#eff6ff;border-radius:6px;font-size:9.5pt;color:#1e40af;font-weight:600">📎 ${escapeHtmlStrict(
              att.fileName
            )} (${Math.max(1, Math.round(att.sizeBytes / 1024))} KB)</div>`;
          } else {
            answerHtml = `<div style="padding:6pt 10pt;border:1px solid #cbd5e1;background:#f8fafc;border-radius:6px;font-size:10pt;color:${
              rawVal ? '#0f172a' : '#94a3b8'
            };font-style:${rawVal ? 'normal' : 'italic'};white-space:pre-wrap;word-break:break-word">${
              rawVal
                ? escapeHtmlStrict(rawVal)
                : lang === 'id'
                ? '— Tidak dijawab —'
                : '— No answer provided —'
            }</div>`;
          }

          let quizFeedbackHtml = '';
          if (form?.settings?.quizMode && f.correctAnswer) {
            const isCorrect = rawVal.toLowerCase() === f.correctAnswer.trim().toLowerCase();
            quizFeedbackHtml = `<div style="margin-top:4pt;font-size:8.8pt;color:${
              isCorrect ? '#15803d' : '#b45309'
            }"><strong>${
              isCorrect
                ? lang === 'id'
                  ? '✓ Jawaban Benar'
                  : '✓ Correct'
                : lang === 'id'
                ? 'Kunci Jawaban'
                : 'Answer Key'
            }:</strong> ${escapeHtmlStrict(f.correctAnswer)}${
              f.answerFeedback ? ` · ${escapeHtmlStrict(f.answerFeedback)}` : ''
            }</div>`;
          }

          return `<div class="form-item" style="padding:8pt 10pt;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:10pt">
            <div class="form-q">${qCounter}. ${escapeHtmlStrict(f.label)}${f.required ? ' <span class="req">*</span>' : ''}${ptsTag}</div>
            ${f.description ? `<p class="doc-meta" style="margin-bottom:6pt">${escapeHtmlStrict(f.description)}</p>` : ''}
            ${answerHtml}
            ${quizFeedbackHtml}
          </div>`;
        })
        .join('');

      estimatedPages = Math.max(1, Math.ceil(fields.length / 6));
      bodyHtml = `
        <header class="doc-header">
          <div style="font-size:8.5pt;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#2563eb;margin-bottom:4pt">
            ${
              lang === 'id'
                ? `LEMBAR JAWABAN INDIVIDUAL (${singleRespIdx + 1} DARI ${form?.responses.length || 1}) · JAWABAN TIDAK DAPAT DIEDIT`
                : `INDIVIDUAL RESPONSE SHEET (${singleRespIdx + 1} OF ${form?.responses.length || 1}) · RESPONSES CANNOT BE EDITED`
            }
          </div>
          <h1>${escapeHtmlStrict(doc.title)}</h1>
          ${form?.description ? `<p class="doc-meta">${escapeHtmlStrict(form.description)}</p>` : ''}
          <div style="margin-top:8pt;padding:7pt 10pt;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;font-size:9.2pt;color:#334155;display:flex;flex-wrap:wrap;gap:12pt">
            <span><strong>${lang === 'id' ? 'Responden' : 'Respondent'}:</strong> ${escapeHtmlStrict(respondentName)}</span>
            <span><strong>${lang === 'id' ? 'Waktu Kirim' : 'Submitted'}:</strong> ${escapeHtmlStrict(submittedTime)}</span>
            ${
              singleResp.quizScore !== undefined
                ? `<span><strong>${lang === 'id' ? 'Skor Kuis' : 'Quiz Score'}:</strong> ${singleResp.quizScore} / ${singleResp.quizMaxScore ?? 0}${
                    singleResp.resultSegmentName ? ` (${escapeHtmlStrict(singleResp.resultSegmentName)})` : ''
                  }</span>`
                : ''
            }
          </div>
        </header>
        ${singleFieldsHtml}
      `;
    } else {
      const fieldsHtml = fields
        .map((f, idx) => {
          const answerArea =
            f.type === 'select' && f.options?.length
              ? `<ul class="choice-list">${f.options
                  .map((o) => `<li>☐ ${escapeHtmlStrict(o)}</li>`)
                  .join('')}</ul>`
              : f.type === 'rating'
              ? `<div class="rating-row">① &nbsp; ② &nbsp; ③ &nbsp; ④ &nbsp; ⑤</div>`
              : `<div class="answer-line ${f.type === 'textarea' ? 'tall' : ''}"></div>`;
          return `<div class="form-item"><div class="form-q">${idx + 1}. ${escapeHtmlStrict(f.label)}${f.required ? ' <span class="req">*</span>' : ''}</div>${answerArea}</div>`;
        })
        .join('');
      let respHtml = '';
      const fieldsPages = Math.max(1, Math.ceil(fields.length / 8));
      if (options.includeFormResponses && form?.responses?.length) {
        estimatedPages = fieldsPages + Math.max(1, Math.ceil(form.responses.length / 16));
        respHtml = `
          <section class="page-break-before">
            <h2>${lang === 'id' ? 'Ringkasan Respons Formulir' : 'Form Responses Summary'} (${form.responses.length})</h2>
            ${buildHtmlTable(
              [
                lang === 'id' ? 'Responden' : 'Respondent',
                lang === 'id' ? 'Waktu' : 'Submitted',
                ...fields.slice(0, 4).map((f) => f.label),
              ],
              form.responses.map((r) => [
                r.respondent || '-',
                r.submittedAt.slice(0, 16).replace('T', ' '),
                ...fields.slice(0, 4).map((f) => r.values[f.id] || '-'),
              ])
            )}
          </section>
        `;
      } else {
        estimatedPages = fieldsPages;
      }
      bodyHtml = `
        <header class="doc-header">
          <h1>${escapeHtmlStrict(doc.title)}</h1>
          ${form?.description ? `<p class="doc-meta">${escapeHtmlStrict(form.description)}</p>` : ''}
        </header>
        ${fieldsHtml}
        ${respHtml}
      `;
    }
  } else if (doc.type === 'diary') {
    const diary = doc.diaryData;
    const allEntries = diary?.entries || [];
    const filtered =
      options.diaryScope === 'active' && options.activeDiaryEntryId
        ? allEntries.filter((e) => e.id === options.activeDiaryEntryId)
        : allEntries;
    const list = filtered.length > 0 ? filtered : allEntries;
    const diaryCombinedMd = list.map((e) => `${e.title}\n\n${e.body || ''}`).join('\n\n');
    estimatedPages = Math.max(
      Math.max(1, Math.ceil(list.length / 2)),
      estimateMarkdownPageCount(diaryCombinedMd)
    );
    bodyHtml = `
      <header class="doc-header">
        <h1>${escapeHtmlStrict(diary?.notebookName || doc.title)}</h1>
        <p class="doc-meta">VZ Diary · ${list.length} ${lang === 'id' ? 'entri' : 'entries'}</p>
      </header>
      ${list
        .map(
          (e) => `
          <article class="diary-entry">
            <h2>${escapeHtmlStrict(e.date)} — ${escapeHtmlStrict(e.title)}</h2>
            <p class="doc-meta">${escapeHtmlStrict(e.mood)}${e.tags.length ? ` · ${escapeHtmlStrict(e.tags.join(', '))}` : ''}</p>
            <div>${markdownToSafeHtml(e.body || '')}</div>
          </article>
        `
        )
        .join('')}
    `;
  } else if (doc.type === 'press') {
    const press = doc.pressData;
    bodyHtml = `
      <header class="press-masthead">
        <div class="press-brand">${escapeHtmlStrict(press?.masthead || doc.title)}</div>
        <div class="doc-meta">${escapeHtmlStrict(press?.issueLabel || 'VZ Press')}</div>
      </header>
      ${press?.leadTitle ? `<h1 class="press-lead">${escapeHtmlStrict(press.leadTitle)}</h1>` : ''}
      ${press?.leadSummary ? `<p class="press-summary">${escapeHtmlStrict(press.leadSummary)}</p>` : ''}
      <div class="press-cols cols-${press?.columns || 2}">
        ${(press?.sections || [])
          .map(
            (s) => `
            <section class="press-section">
              ${s.kicker ? `<div class="kicker">${escapeHtmlStrict(s.kicker)}</div>` : ''}
              <h3>${escapeHtmlStrict(s.heading)}</h3>
              <p>${escapeHtmlStrict(s.body)}</p>
            </section>
          `
          )
          .join('')}
      </div>
    `;
  } else if (doc.type === 'flowcharts') {
    const fc = doc.flowchartData;
    const nodeMap = new Map((fc?.nodes || []).map((n) => [n.id, n.label]));
    bodyHtml = `
      <header class="doc-header">
        <h1>${escapeHtmlStrict(doc.title)}</h1>
        <p class="doc-meta">VZ Flowcharts · ${fc?.nodes.length || 0} node · ${fc?.edges.length || 0} relasi</p>
      </header>
      ${renderSafeVisualImgHtml(options.visualSnapshotDataUrl, doc.title)}
      ${buildHtmlTable(
        ['ID', 'Node', lang === 'id' ? 'Tipe' : 'Kind', lang === 'id' ? 'Subjudul' : 'Sublabel'],
        (fc?.nodes || []).map((n) => [n.id, n.label, n.kind, n.sublabel || '-'])
      )}
      ${
        fc?.edges.length
          ? buildHtmlTable(
              [lang === 'id' ? 'Dari' : 'From', lang === 'id' ? 'Ke' : 'To', 'Label'],
              fc.edges.map((e) => [nodeMap.get(e.from) || e.from, nodeMap.get(e.to) || e.to, e.label || '-'])
            )
          : ''
      }
    `;
  } else if (doc.type === 'draw') {
    const draw = doc.drawData;
    bodyHtml = `
      <header class="doc-header">
        <h1>${escapeHtmlStrict(doc.title)}</h1>
        <p class="doc-meta">VZ Draw · ${draw?.width || 900}×${draw?.height || 560}px · ${draw?.shapes.length || 0} objek</p>
      </header>
      ${renderSafeVisualImgHtml(options.visualSnapshotDataUrl, doc.title)}
      ${
        draw?.shapes.length
          ? buildHtmlTable(
              ['#', lang === 'id' ? 'Bentuk' : 'Shape', 'X, Y', lang === 'id' ? 'Ukuran' : 'Size', 'Teks'],
              draw.shapes.map((s, i) => [String(i + 1), s.kind, `${Math.round(s.x)}, ${Math.round(s.y)}`, `${Math.round(s.w)}×${Math.round(s.h)}`, s.text || '-'])
            )
          : ''
      }
    `;
  } else if (doc.type === 'craft') {
    const craft = doc.craftData;
    bodyHtml = `
      <header class="doc-header">
        <h1>${escapeHtmlStrict(doc.title)}</h1>
        <p class="doc-meta">VZ Craft 3D · ${craft?.primitives.length || 0} objek · ${escapeHtmlStrict(craft?.shading || 'solid')}</p>
      </header>
      ${renderSafeVisualImgHtml(options.visualSnapshotDataUrl, doc.title)}
      ${
        craft?.primitives.length
          ? buildHtmlTable(
              [lang === 'id' ? 'Nama' : 'Name', lang === 'id' ? 'Bentuk' : 'Kind', 'Pos (X,Y,Z)', 'Skala', 'Warna'],
              craft.primitives.map((p) => [p.name, p.kind, `${p.x}, ${p.y}, ${p.z}`, `${p.sx}×${p.sy}×${p.sz}`, p.color])
            )
          : ''
      }
    `;
  } else if (doc.type === 'design') {
    const design = doc.designData;
    bodyHtml = `
      <header class="doc-header">
        <h1>${escapeHtmlStrict(doc.title)}</h1>
        <p class="doc-meta">VZ Design · ${escapeHtmlStrict(design?.preset || '16:9')} (${design?.width || 960}×${design?.height || 540})</p>
      </header>
      ${renderSafeVisualImgHtml(options.visualSnapshotDataUrl, doc.title)}
      ${
        design?.layers.length
          ? buildHtmlTable(
              ['#', 'Layer', lang === 'id' ? 'Tipe' : 'Type', 'Konten / Warna', 'Opasitas'],
              design.layers.map((l, i) => [String(i + 1), l.name, l.kind, l.text || l.fill || '-', `${Math.round((l.opacity ?? 1) * 100)}%`])
            )
          : ''
      }
    `;
  } else if (doc.type === 'motion') {
    const motion = doc.motionData;
    bodyHtml = `
      <header class="doc-header">
        <h1>${escapeHtmlStrict(doc.title)}</h1>
        <p class="doc-meta">VZ Motion · ${motion?.durationSec || 4}s @ ${motion?.fps || 30} FPS</p>
      </header>
      ${renderSafeVisualImgHtml(options.visualSnapshotDataUrl, doc.title)}
      ${
        motion?.tracks.length
          ? buildHtmlTable(
              ['Track', lang === 'id' ? 'Bentuk' : 'Shape', 'Easing', 'Start -> End', 'Skala'],
              motion.tracks.map((tr) => [tr.name, tr.shape, tr.easing || 'easeInOut', `(${tr.startX},${tr.startY}) -> (${tr.endX},${tr.endY})`, `${tr.startScale} -> ${tr.endScale}`])
            )
          : ''
      }
    `;
  } else if (doc.type === 'math') {
    const math = doc.mathData;
    bodyHtml = `
      <header class="doc-header">
        <h1>${escapeHtmlStrict(doc.title)}</h1>
        <p class="doc-meta">VZ Math · f(x) = ${escapeHtmlStrict(math?.plotExpression || '-')}</p>
      </header>
      ${renderSafeVisualImgHtml(options.visualSnapshotDataUrl, doc.title)}
      ${buildHtmlTable(
        ['#', 'Label', lang === 'id' ? 'Ekspresi' : 'Expression', lang === 'id' ? 'Hasil' : 'Result', lang === 'id' ? 'Catatan' : 'Note'],
        (math?.blocks || []).map((b, i) => {
          const r = evaluateScientificExpr(b.expression);
          return [String(i + 1), b.label, b.expression, r.ok ? String(Number(r.value.toFixed(6))) : `Error: ${r.error}`, b.note || '-'];
        })
      )}
    `;
  } else if (doc.type === 'ekonometrics') {
    const ek = doc.ekonometricsData;
    const ols = computeOlsRegression(ek?.rows || []);
    bodyHtml = `
      <header class="doc-header">
        <h1>${escapeHtmlStrict(doc.title)}</h1>
        <p class="doc-meta">VZ Ekonometrics · Y = ${ols.intercept.toFixed(4)} + ${ols.slope.toFixed(4)}X · R² = ${ols.rSquared.toFixed(4)} · r = ${ols.r.toFixed(4)}</p>
      </header>
      ${renderSafeVisualImgHtml(options.visualSnapshotDataUrl, doc.title)}
      ${ek?.notes ? `<p>${escapeHtmlStrict(ek.notes)}</p>` : ''}
      ${buildHtmlTable(
        [lang === 'id' ? 'Observasi' : 'Label', ek?.xLabel || 'X', ek?.yLabel || 'Y', 'Y-Hat', 'Residual'],
        ols.points.map((pt) => [pt.label, pt.x.toFixed(3), pt.y.toFixed(3), pt.yHat.toFixed(3), pt.residual.toFixed(3)])
      )}
    `;
  } else if (doc.type === 'metrics') {
    const mt = doc.metricsData;
    const totalViews = (mt?.series || []).reduce((s, p) => s + p.views, 0);
    const totalVisitors = (mt?.series || []).reduce((s, p) => s + p.visitors, 0);
    bodyHtml = `
      <header class="doc-header">
        <h1>${escapeHtmlStrict(doc.title)}</h1>
        <p class="doc-meta">VZ Metrics · ${escapeHtmlStrict(mt?.siteDomain || 'view.vz.gay')} · Views: ${totalViews} · Visitors: ${totalVisitors}</p>
      </header>
      ${renderSafeVisualImgHtml(options.visualSnapshotDataUrl, doc.title)}
      ${buildHtmlTable(
        [lang === 'id' ? 'Tanggal' : 'Date', 'Views', 'Visitors', 'UGC Reads'],
        (mt?.series || []).map((p) => [p.date, String(p.views), String(p.visitors), String(p.ugcReads)])
      )}
      ${
        mt?.topPages.length
          ? buildHtmlTable(
              [lang === 'id' ? 'Halaman' : 'Page', 'Slug', 'Views', 'Avg (s)'],
              mt.topPages.map((pg) => [pg.title, pg.slug, String(pg.views), String(pg.avgDurationSec)])
            )
          : ''
      }
    `;
  } else if (doc.type === 'chat') {
    const chat = doc.chatData;
    bodyHtml = `
      <header class="doc-header">
        <h1>${escapeHtmlStrict(doc.title)}</h1>
        <p class="doc-meta">VZ Chat · ${chat?.channels.length || 0} kanal</p>
      </header>
      ${(chat?.channels || [])
        .map(
          (ch) => `
          <section class="chat-channel">
            <h2>#${escapeHtmlStrict(ch.name)}${ch.topic ? ` — ${escapeHtmlStrict(ch.topic)}` : ''}</h2>
            ${ch.messages
              .map(
                (m) => `
                <div class="chat-msg">
                  <div class="chat-meta"><strong>${escapeHtmlStrict(m.senderName)}</strong> <span>${escapeHtmlStrict(m.senderEmail)} · ${escapeHtmlStrict(m.sentAt.slice(0, 16).replace('T', ' '))}</span></div>
                  <div>${escapeHtmlStrict(m.text)}</div>
                </div>
              `
              )
              .join('')}
          </section>
        `
        )
        .join('')}
    `;
  } else if (doc.type === 'groups') {
    const groups = doc.groupsData;
    bodyHtml = `
      <header class="doc-header">
        <h1>${escapeHtmlStrict(doc.title)}</h1>
        <p class="doc-meta">VZ Groups · ${groups?.groups.length || 0} grup</p>
      </header>
      ${(groups?.groups || [])
        .map(
          (g) => `
          <section>
            <h2>${escapeHtmlStrict(g.name)} (@${escapeHtmlStrict(g.handle)})</h2>
            ${g.description ? `<p class="doc-meta">${escapeHtmlStrict(g.description)}</p>` : ''}
            ${buildHtmlTable(
              [lang === 'id' ? 'Nama' : 'Name', 'Email SSO', lang === 'id' ? 'Peran' : 'Role'],
              g.members.map((m) => [m.name, m.email, m.role])
            )}
          </section>
        `
        )
        .join('')}
    `;
  } else if (doc.type === 'contacts') {
    const contacts = doc.contactsData;
    bodyHtml = `
      <header class="doc-header">
        <h1>${escapeHtmlStrict(doc.title)}</h1>
        <p class="doc-meta">VZ Contacts · ${contacts?.contacts.length || 0} kontak</p>
      </header>
      ${buildHtmlTable(
        [lang === 'id' ? 'Nama' : 'Name', 'Email SSO', lang === 'id' ? 'Organisasi' : 'Org', lang === 'id' ? 'Peran' : 'Role', lang === 'id' ? 'Telepon' : 'Phone'],
        (contacts?.contacts || []).map((c) => [c.name, c.ssoEmail, c.org || '-', c.role || '-', c.phone || '-'])
      )}
    `;
  }

  const titlePlacement = options.titlePlacement ?? doc.docSettings?.pageLayout?.printTitlePlacement ?? 'none';
  const numPlacement =
    options.pageNumberPlacement ?? (options.showPageNumbers ? 'footer' : 'none');
  const numFormat =
    options.pageNumberFormat || doc.docSettings?.pageLayout?.pageNumberFormat || 'page_x_of_y';
  const effectiveHeaderLabel = headerText || (titlePlacement === 'header' ? doc.title : '');
  const effectiveFooterLabel = footerText || (titlePlacement === 'footer' ? doc.title : '');
  const safeHeaderCss = escapeHtmlStrict(effectiveHeaderLabel).replace(/"/g, '\\"');
  const safeFooterCss = escapeHtmlStrict(effectiveFooterLabel).replace(/"/g, '\\"');
  const cssCounterExpr =
    numFormat === 'number'
      ? 'counter(page)'
      : numFormat === 'x_slash_y'
      ? 'counter(page) " / " counter(pages)'
      : numFormat === 'roman'
      ? 'counter(page, lower-roman)'
      : numFormat === 'dash_x_dash'
      ? '"- " counter(page) " -"'
      : numFormat === 'alpha'
      ? 'counter(page, upper-alpha)'
      : `"${lang === 'id' ? 'Halaman ' : 'Page '}" counter(page) "${lang === 'id' ? ' dari ' : ' of '}" counter(pages)`;

  const resolvedPrintNumPos = resolveDocPrintNumberPosition(
    doc,
    options.showPageNumbers,
    numPlacement
  );
  const pageCssBoxes: string[] = [];
  if (doc.type !== 'presentations') {
    if (effectiveHeaderLabel) {
      const box = resolvedPrintNumPos === 'top-left' ? '@top-right' : '@top-left';
      pageCssBoxes.push(`${box} { content: "${safeHeaderCss}"; font-size: 9pt; color: #64748b; }`);
    }
    if (effectiveFooterLabel) {
      const box = resolvedPrintNumPos === 'bottom-left' ? '@bottom-right' : '@bottom-left';
      pageCssBoxes.push(`${box} { content: "${safeFooterCss}"; font-size: 9pt; color: #64748b; }`);
    }
    if (resolvedPrintNumPos !== 'none') {
      pageCssBoxes.push(`@${resolvedPrintNumPos} { content: ${cssCounterExpr}; font-size: 9pt; color: #64748b; }`);
    }
  }
  const pageCounterCss = pageCssBoxes.join('\n         ');
  const previewNumLabel = escapeHtmlStrict(formatDocPageNumber(1, estimatedPages, numFormat, lang));
  const previewHeaderLeft =
    resolvedPrintNumPos === 'top-left'
      ? previewNumLabel
      : effectiveHeaderLabel
      ? escapeHtmlStrict(effectiveHeaderLabel)
      : '';
  const previewHeaderCenter = resolvedPrintNumPos === 'top-center' ? previewNumLabel : '';
  const previewHeaderRight =
    resolvedPrintNumPos === 'top-right'
      ? previewNumLabel
      : resolvedPrintNumPos === 'top-left' && effectiveHeaderLabel
      ? escapeHtmlStrict(effectiveHeaderLabel)
      : '';
  const previewFooterLeft =
    resolvedPrintNumPos === 'bottom-left'
      ? previewNumLabel
      : effectiveFooterLabel
      ? escapeHtmlStrict(effectiveFooterLabel)
      : '';
  const previewFooterCenter = resolvedPrintNumPos === 'bottom-center' ? previewNumLabel : '';
  const previewFooterRight =
    resolvedPrintNumPos === 'bottom-right'
      ? previewNumLabel
      : resolvedPrintNumPos === 'bottom-left' && effectiveFooterLabel
      ? escapeHtmlStrict(effectiveFooterLabel)
      : '';

  const previewHeaderBar =
    doc.type !== 'presentations' && (previewHeaderLeft || previewHeaderCenter || previewHeaderRight)
      ? `<div class="preview-chrome preview-chrome-top"><span>${previewHeaderLeft}</span><span style="text-align:center">${previewHeaderCenter}</span><span style="text-align:right">${previewHeaderRight}</span></div>`
      : '';
  const previewFooterBar =
    doc.type !== 'presentations' && (previewFooterLeft || previewFooterCenter || previewFooterRight)
      ? `<div class="preview-chrome preview-chrome-bottom"><span>${previewFooterLeft}</span><span style="text-align:center">${previewFooterCenter}</span><span style="text-align:right">${previewFooterRight}</span></div>`
      : '';

  const previewMeta: PrintPreviewSheetMeta = {
    isPresentation: doc.type === 'presentations',
    pageWmm,
    pageHmm,
    previewSheetWidthPx,
    previewMinHeightPx,
    previewPadTopPx,
    previewPadRightPx,
    previewPadBottomPx,
    previewPadLeftPx,
    effectiveHeaderLabel,
    effectiveFooterLabel,
    resolvedPrintNumPos,
    numFormat,
    lang,
    watermarkText: tpl.watermarkText || '',
  };

  const previewContentHeightPx = Math.max(
    180,
    previewMinHeightPx - previewPadTopPx - previewPadBottomPx - (previewHeaderBar ? 34 : 0) - (previewFooterBar ? 34 : 0)
  );
  const printContentHeightMm = Math.max(
    90,
    pageHmm - marginBox.top - marginBox.bottom - 18
  );

  const html = `<!doctype html>
<html lang="${lang === 'id' ? 'id' : 'en'}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtmlStrict(doc.title)}</title>
  <style>
    @page {
      size: ${pageSizeCss};
      margin: ${doc.type === 'presentations' ? '0mm' : pageMarginCss};
      ${pageCounterCss}
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #e2e8f0;
      color: #0f172a;
      font-family: ${fontCss};
      font-size: 10.5pt;
      line-height: ${lineHeightCss};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    #vz-print-pages-root {
      padding: 18px 0 28px;
    }
    .print-sheet-wrapper {
      position: relative;
      width: min(calc(100% - 24px), ${previewSheetWidthPx}px);
      min-height: ${doc.type === 'presentations' ? 'auto' : `${previewMinHeightPx}px`};
      aspect-ratio: ${doc.type === 'presentations' ? 'auto' : `${pageWmm} / ${pageHmm}`};
      margin: 0 auto 20px;
      background: #ffffff;
      padding: ${
        doc.type === 'presentations'
          ? '20px'
          : `var(--vz-pad-top, ${previewPadTopPx}px) var(--vz-pad-right, ${previewPadRightPx}px) var(--vz-pad-bottom, ${previewPadBottomPx}px) var(--vz-pad-left, ${previewPadLeftPx}px)`
      };
      box-shadow: 0 6px 24px rgba(15, 23, 42, 0.14);
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      display: flex;
      flex-direction: column;
      overflow: visible;
    }
    .print-sheet-wrapper:last-child {
      margin-bottom: 0;
    }
    .print-sheet-wrapper.vz-paginated-sheet {
      aspect-ratio: auto;
      min-height: var(--vz-sheet-min-h, ${previewMinHeightPx}px);
    }
    .print-sheet-wrapper::before {
      content: "";
      position: absolute;
      top: var(--vz-pad-top, ${previewPadTopPx}px);
      right: var(--vz-pad-right, ${previewPadRightPx}px);
      bottom: var(--vz-pad-bottom, ${previewPadBottomPx}px);
      left: var(--vz-pad-left, ${previewPadLeftPx}px);
      border: 1px dashed rgba(59, 130, 246, 0.28);
      pointer-events: none;
      display: ${doc.type === 'presentations' ? 'none' : 'block'};
    }
    [data-vz-pagebreak="true"] {
      height: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      border: 0 !important;
      font-size: 0 !important;
      line-height: 0 !important;
      overflow: hidden !important;
      break-before: page;
      page-break-before: always;
    }
    figure {
      margin: 10pt 0 12pt;
      max-width: 100%;
      display: block !important;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    figure img, .doc-flow img, .diary-entry img {
      max-width: 100% !important;
      max-height: var(--vz-img-max-h, ${Math.max(160, previewContentHeightPx - 36)}px);
      width: auto;
      height: auto !important;
      object-fit: contain;
    }
    figcaption {
      font-size: 8.5pt;
      color: #64748b;
      margin-top: 4pt;
      word-break: break-word;
    }
    @media print {
      html, body { background: #ffffff !important; }
      #vz-print-pages-root { padding: 0 !important; }
      .print-sheet-wrapper {
        width: auto !important;
        max-width: none !important;
        min-height: 0 !important;
        height: auto !important;
        aspect-ratio: auto !important;
        margin: 0 !important;
        padding: 0 !important;
        border: none !important;
        box-shadow: none !important;
        border-radius: 0 !important;
        display: block !important;
        overflow: visible !important;
      }
      .print-sheet-wrapper.vz-paginated-sheet {
        break-after: page;
        page-break-after: always;
      }
      .print-sheet-wrapper.vz-paginated-sheet:last-child {
        break-after: auto;
        page-break-after: auto;
      }
      .print-sheet-wrapper::before { display: none !important; }
      figure img, .doc-flow img, .diary-entry img {
        max-height: ${printContentHeightMm}mm !important;
      }
    }
    h1 { font-size: 20pt; margin: 0 0 8pt; line-height: 1.25; color: #0f172a; }
    h2 { font-size: 14pt; margin: 16pt 0 6pt; line-height: 1.3; color: #0f172a; break-after: avoid; }
    h3 { font-size: 11.5pt; margin: 12pt 0 4pt; color: #1e293b; break-after: avoid; }
    p { margin: 0 0 8pt; }
    ul, ol { margin: 0 0 10pt; padding-left: 18pt; }
    li { margin-bottom: 3pt; }
    blockquote {
      margin: 8pt 0 10pt;
      padding: 6pt 12pt;
      border-left: 3px solid #94a3b8;
      color: #475569;
      font-style: italic;
      background: #f8fafc;
    }
    pre {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 10pt;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 8.8pt;
      overflow-x: auto;
      white-space: pre-wrap;
      word-break: break-word;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 10pt 0 14pt;
      font-size: 9.2pt;
    }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 5pt 7pt;
      text-align: left;
      vertical-align: top;
      word-break: break-word;
    }
    th { background: #f1f5f9; font-weight: 600; color: #0f172a; }
    .doc-header { border-bottom: 1px solid #cbd5e1; padding-bottom: 10pt; margin-bottom: 14pt; }
    .doc-meta { font-size: 9pt; color: #64748b; margin: 2pt 0 0; }
    .running-header { font-size: 8.5pt; color: #64748b; border-bottom: 1px solid #e2e8f0; padding-bottom: 4pt; margin-bottom: 12pt; }
    .doc-cover-page {
      min-height: 230mm;
      display: flex;
      flex-direction: column;
      justify-content: center;
      break-after: page;
      page-break-after: always;
    }
    .cover-sub { font-size: 13pt; color: #475569; margin-bottom: 16pt; }
    .cover-meta { margin-top: 14pt; font-size: 10.5pt; color: #334155; display: grid; gap: 4pt; }
    .cols-2 { column-count: 2; column-gap: 20pt; }
    .cols-3 { column-count: 3; column-gap: 18pt; }
    .page-break-before { break-before: page; page-break-before: always; }
    .visual-frame { margin: 10pt 0 14pt; text-align: center; break-inside: avoid; }
    .visual-frame img { max-width: 100%; max-height: 120mm; border: 1px solid #e2e8f0; border-radius: 6px; }
    .form-item { margin-bottom: 12pt; break-inside: avoid; }
    .form-q { font-weight: 600; margin-bottom: 4pt; }
    .req { color: #dc2626; }
    .choice-list { list-style: none; padding-left: 8pt; margin: 4pt 0; }
    .answer-line { border-bottom: 1px solid #94a3b8; height: 22pt; }
    .answer-line.tall { height: 54pt; border: 1px solid #cbd5e1; border-radius: 4px; }
    .rating-row { font-size: 12pt; color: #334155; padding: 4pt 0; }
    .diary-entry { padding-bottom: 12pt; margin-bottom: 14pt; border-bottom: 1px solid #e2e8f0; }
    .press-masthead { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 8pt; margin-bottom: 14pt; }
    .press-brand { font-size: 20pt; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; }
    .press-lead { font-size: 18pt; margin-bottom: 6pt; }
    .press-summary { font-size: 11pt; color: #475569; font-style: italic; margin-bottom: 14pt; }
    .press-cols { column-gap: 18pt; }
    .press-cols.cols-2 { column-count: 2; }
    .press-cols.cols-3 { column-count: 3; }
    .press-section { break-inside: avoid; margin-bottom: 12pt; }
    .kicker { font-size: 8pt; font-weight: 700; text-transform: uppercase; color: #2563eb; letter-spacing: 0.06em; }
    .chat-channel { margin-bottom: 14pt; }
    .chat-msg { padding: 6pt 0; border-bottom: 1px solid #f1f5f9; break-inside: avoid; }
    .chat-meta { font-size: 8.5pt; color: #64748b; margin-bottom: 2pt; }

    /* Presentations 16:9 Multi-Slide Print & Preview */
    .slide-page {
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      overflow: hidden;
      margin-bottom: 18px;
      break-after: page;
      page-break-after: always;
      break-inside: avoid;
      display: flex;
      flex-direction: column;
    }
    .slide-page:last-child {
      break-after: auto;
      page-break-after: auto;
      margin-bottom: 0;
    }
    .slide-stage {
      aspect-ratio: 16 / 9;
      padding: 28px 36px;
      display: flex;
      flex-direction: column;
      border-top: 4px solid #2563eb;
    }
    .slide-page.theme-editorial .slide-stage { background: #ffffff; color: #0f172a; }
    .slide-page.theme-slate .slide-stage { background: #0f172a; color: #f8fafc; border-top-color: #38bdf8; }
    .slide-page.theme-slate .slide-stage h1,
    .slide-page.theme-slate .slide-stage h2,
    .slide-page.theme-slate .slide-stage h3 { color: #f8fafc; }
    .slide-page.theme-slate .slide-meta { color: #94a3b8; }
    .slide-page.theme-blueprint .slide-stage { background: #eff6ff; color: #1e3a8a; border-top-color: #2563eb; }
    .slide-page.theme-blueprint .slide-stage h1,
    .slide-page.theme-blueprint .slide-stage h2 { color: #1e3a8a; }
    .slide-meta {
      display: flex;
      justify-content: space-between;
      font-size: 9pt;
      color: #64748b;
      margin-bottom: 14px;
    }
    .slide-body { flex: 1; font-size: 13pt; line-height: 1.5; }
    .slide-body h1 { font-size: 24pt; margin-bottom: 10pt; }
    .slide-body h2 { font-size: 18pt; margin-bottom: 8pt; }
    .slide-notes {
      background: #f8fafc;
      border-top: 1px solid #cbd5e1;
      padding: 10px 20px;
      font-size: 9.2pt;
      color: #334155;
    }
    @media print {
      .slide-page {
        border: none !important;
        border-radius: 0 !important;
        margin: 0 !important;
        width: 297mm;
        height: ${options.includeSpeakerNotes ? '195mm' : '167mm'};
      }
      .slide-stage {
        height: 167mm;
        aspect-ratio: auto;
      }
      .slide-notes {
        height: 28mm;
        overflow: hidden;
      }
    }
    .preview-chrome {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      gap: 8pt;
      align-items: center;
      font-size: 8.5pt;
      color: #64748b;
      padding: 6pt 0;
    }
    .preview-chrome-top { border-bottom: 1px solid #e2e8f0; margin-bottom: 10pt; flex-shrink: 0; }
    .preview-chrome-bottom { border-top: 1px solid #e2e8f0; margin-top: auto; padding-top: 6pt; flex-shrink: 0; }
    @media print {
      .preview-chrome { display: none !important; }
    }

    /* Template-Based PDF Export Engine Styles */
    :root { --vz-pdf-accent: ${accentHex}; }
    .pdf-watermark-layer {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
      z-index: 20;
      user-select: none;
      overflow: hidden;
    }
    @media print {
      .pdf-watermark-layer {
        position: fixed;
      }
    }
    .pdf-watermark-layer span {
      font-family: 'DM Sans', 'Plus Jakarta Sans', sans-serif;
      font-size: 48pt;
      font-weight: 800;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--vz-pdf-accent);
      opacity: ${tpl.watermarkOpacity ?? 0.09};
      transform: rotate(-32deg);
      white-space: nowrap;
    }
    .print-sheet-content {
      position: relative;
      z-index: 1;
      flex: 1;
      display: flex;
      flex-direction: column;
      min-height: 0;
    }
    .tpl-body-flow {
      flex: 1;
    }
    .vz-flow-measure-inner {
      display: block;
    }
    .tpl-academic-head,
    .tpl-business-banner,
    .tpl-letter-kop,
    .tpl-letter-meta,
    .tpl-letter-recipient,
    .tpl-letter-sign {
      column-span: all;
    }

    /* Academic Paper (IEEE / APA / OJS) */
    .tpl-academic_paper .tpl-academic-head {
      text-align: center;
      border-top: 2.5pt solid var(--vz-pdf-accent);
      border-bottom: 1pt solid #cbd5e1;
      padding: 12pt 0 10pt;
      margin-bottom: 16pt;
    }
    .tpl-academic_paper .tpl-academic-head h1 {
      font-size: 18pt;
      color: var(--vz-pdf-accent);
      margin-bottom: 6pt;
    }
    .tpl-academic_paper .tpl-academic-author { font-size: 10.5pt; font-weight: 700; color: #1e293b; }
    .tpl-academic_paper .tpl-academic-inst { font-size: 9.5pt; font-style: italic; color: #475569; margin-top: 2pt; }
    .tpl-academic_paper p { text-align: justify; }
    .tpl-academic_paper h2 { color: var(--vz-pdf-accent); border-bottom: 0.75pt solid #e2e8f0; padding-bottom: 2pt; }
    .tpl-academic_paper.tpl-academic-2col .tpl-body-flow { column-count: 2; column-gap: 18pt; }

    /* Executive Business Report */
    .tpl-business_report .tpl-business-banner {
      background: var(--vz-pdf-accent);
      color: #ffffff;
      padding: 16pt 20pt;
      border-radius: 6px;
      margin-bottom: 18pt;
    }
    .tpl-business_report .tpl-business-kicker {
      font-size: 8.5pt;
      font-weight: 700;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      opacity: 0.85;
      margin-bottom: 4pt;
    }
    .tpl-business_report .tpl-business-banner h1 { color: #ffffff; font-size: 18pt; margin: 0 0 6pt; }
    .tpl-business_report .tpl-business-meta { font-size: 9pt; opacity: 0.9; }
    .tpl-business_report h2 {
      color: var(--vz-pdf-accent);
      border-left: 3pt solid var(--vz-pdf-accent);
      padding-left: 8pt;
    }
    .tpl-business_report th {
      background: var(--vz-pdf-accent);
      color: #ffffff;
      border-color: var(--vz-pdf-accent);
    }

    /* Formal Letter (Surat Resmi / Kop Surat) */
    .tpl-formal_letter .tpl-letter-kop {
      text-align: center;
      padding-bottom: 10pt;
      margin-bottom: 14pt;
      border-bottom: 3pt double var(--vz-pdf-accent);
    }
    .tpl-formal_letter .tpl-letter-inst {
      font-size: 14pt;
      font-weight: 800;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--vz-pdf-accent);
    }
    .tpl-formal_letter .tpl-letter-meta {
      display: flex;
      justify-content: space-between;
      gap: 12pt;
      font-size: 9.5pt;
      color: #334155;
      margin-bottom: 10pt;
    }
    .tpl-formal_letter .tpl-letter-recipient {
      margin-bottom: 14pt;
      font-size: 10pt;
      color: #0f172a;
      white-space: pre-line;
    }
    .tpl-formal_letter .tpl-letter-sign {
      margin-top: 26pt;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .tpl-formal_letter .tpl-letter-sign-space { height: 42pt; }
    .tpl-formal_letter .tpl-letter-sign-name {
      font-weight: 700;
      color: var(--vz-pdf-accent);
      text-decoration: underline;
    }
  </style>
</head>
<body>
  <div id="vz-print-pages-root">
  <div id="vz-preview-page-1" data-preview-page-index="1" class="print-sheet-wrapper tpl-${escapeHtmlStrict(tpl.templateId)}${
    tpl.templateId === 'academic_paper' && tpl.academicTwoColumn ? ' tpl-academic-2col' : ''
  }" data-pdf-template="${escapeHtmlStrict(tpl.templateId)}">
    ${
      tpl.watermarkText
        ? `<div class="pdf-watermark-layer" data-pdf-watermark="true"><span>${escapeHtmlStrict(
            tpl.watermarkText
          )}</span></div>`
        : ''
    }
    <div class="print-sheet-content">
      ${previewHeaderBar}
      ${
        doc.type !== 'presentations' && tpl.templateId === 'academic_paper'
          ? `<header class="tpl-academic-head">
              <h1>${escapeHtmlStrict(doc.title)}</h1>
              ${tpl.author ? `<div class="tpl-academic-author">${escapeHtmlStrict(tpl.author)}</div>` : ''}
              ${tpl.institution ? `<div class="tpl-academic-inst">${escapeHtmlStrict(tpl.institution)}</div>` : ''}
            </header>`
          : doc.type !== 'presentations' && tpl.templateId === 'business_report'
          ? `<header class="tpl-business-banner">
              <div class="tpl-business-kicker">${escapeHtmlStrict(
                tpl.institution || (lang === 'id' ? 'LAPORAN BISNIS EKSEKUTIF' : 'EXECUTIVE BUSINESS REPORT')
              )}</div>
              <h1>${escapeHtmlStrict(doc.title)}</h1>
              <div class="tpl-business-meta">${escapeHtmlStrict(
                [
                  tpl.author ? `${lang === 'id' ? 'Disusun oleh' : 'Prepared by'}: ${tpl.author}` : '',
                  new Date().toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  }),
                ]
                  .filter(Boolean)
                  .join(' · ')
              )}</div>
            </header>`
          : doc.type !== 'presentations' && tpl.templateId === 'formal_letter'
          ? `<header class="tpl-letter-kop">
              <div class="tpl-letter-inst">${escapeHtmlStrict(
                tpl.institution || (lang === 'id' ? 'KOP SURAT INSTANSI' : 'OFFICIAL LETTERHEAD')
              )}</div>
            </header>
            <div class="tpl-letter-meta">
              <div>
                ${
                  tpl.letterNumber
                    ? `<div><strong>${lang === 'id' ? 'Nomor' : 'Ref No.'}:</strong> ${escapeHtmlStrict(
                        tpl.letterNumber
                      )}</div>`
                    : ''
                }
                <div><strong>${lang === 'id' ? 'Perihal' : 'Subject'}:</strong> ${escapeHtmlStrict(
              doc.title
            )}</div>
              </div>
              <div>${escapeHtmlStrict(
                new Date().toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })
              )}</div>
            </div>
            ${
              tpl.recipient
                ? `<div class="tpl-letter-recipient">${escapeHtmlStrict(tpl.recipient)}</div>`
                : ''
            }`
          : ''
      }
      <div class="tpl-body-flow">${bodyHtml}</div>
      ${
        doc.type !== 'presentations' && tpl.templateId === 'formal_letter'
          ? `<div class="tpl-letter-sign">
              <div>${lang === 'id' ? 'Hormat kami,' : 'Sincerely,'}</div>
              <div class="tpl-letter-sign-space"></div>
              <div class="tpl-letter-sign-name">${escapeHtmlStrict(
                tpl.author || (lang === 'id' ? 'Penandatangan' : 'Signatory')
              )}</div>
              ${tpl.institution ? `<div style="font-size:9.5pt;color:#475569">${escapeHtmlStrict(tpl.institution)}</div>` : ''}
            </div>`
          : ''
      }
      ${previewFooterBar}
    </div>
  </div>
  </div>
</body>
</html>`;

  return {
    html,
    estimatedPages,
    title: doc.title,
    previewMeta,
  };
}

// ============================================================================
// ENGINE 2B: LIVE MULTI-SHEET DOM AUTO-PAGINATOR FOR PRINT PREVIEW IFRAME
// ============================================================================

export function buildPreviewSheetChromeLabels(
  pageNum: number,
  totalPages: number,
  meta: PrintPreviewSheetMeta
): {
  header: [string, string, string] | null;
  footer: [string, string, string] | null;
} {
  if (meta.isPresentation) return { header: null, footer: null };
  const numLabel = formatDocPageNumber(pageNum, totalPages, meta.numFormat, meta.lang);
  const pos = meta.resolvedPrintNumPos;
  const hdr = meta.effectiveHeaderLabel;
  const ftr = meta.effectiveFooterLabel;

  const hLeft = pos === 'top-left' ? numLabel : hdr || '';
  const hCenter = pos === 'top-center' ? numLabel : '';
  const hRight = pos === 'top-right' ? numLabel : pos === 'top-left' && hdr ? hdr : '';

  const fLeft = pos === 'bottom-left' ? numLabel : ftr || '';
  const fCenter = pos === 'bottom-center' ? numLabel : '';
  const fRight = pos === 'bottom-right' ? numLabel : pos === 'bottom-left' && ftr ? ftr : '';

  return {
    header: hLeft || hCenter || hRight ? [hLeft, hCenter, hRight] : null,
    footer: fLeft || fCenter || fRight ? [fLeft, fCenter, fRight] : null,
  };
}

function createPreviewChromeElement(
  doc: Document,
  position: 'top' | 'bottom',
  cells: [string, string, string]
): HTMLDivElement {
  const bar = doc.createElement('div');
  bar.className = `preview-chrome preview-chrome-${position}`;
  const alignments = ['', 'center', 'right'];
  cells.forEach((text, i) => {
    const span = doc.createElement('span');
    span.textContent = text;
    if (alignments[i]) span.style.textAlign = alignments[i];
    bar.appendChild(span);
  });
  return bar;
}

function isEmptyPreviewSpacerNode(el: HTMLElement): boolean {
  const tag = el.tagName.toLowerCase();
  if (tag !== 'p' && tag !== 'div') return false;
  if (el.hasAttribute('data-vz-pagebreak') || el.hasAttribute('data-vz-toc-marker')) return false;
  if (el.querySelector('img, figure, svg, canvas, table, hr, iframe, video')) return false;
  const text = (el.textContent || '').replace(/\u00A0|\u200B/g, '').trim();
  return text.length === 0;
}

function isHeadingTag(el: HTMLElement): boolean {
  const tag = el.tagName.toLowerCase();
  return tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4';
}

interface PaginatedFlowMetadata {
  wrapperClassName: string;
  templateId: string;
  docFlowClassName: string;
  watermarkHtml: string;
}

const previewFlowMetaMap = new WeakMap<Document, PaginatedFlowMetadata>();
let splitElementCounter = 0;

function collectAndNormalizeFlowItems(
  iframeDoc: Document,
  root: HTMLElement
): { items: HTMLElement[]; meta: PaginatedFlowMetadata } {
  const sheets = Array.from(root.querySelectorAll<HTMLElement>('.print-sheet-wrapper'));
  const firstSheet = sheets[0];

  let stored = previewFlowMetaMap.get(iframeDoc);
  if (!stored) {
    const docFlowEl = firstSheet?.querySelector<HTMLElement>('article.doc-flow');
    const watermarkEl = firstSheet?.querySelector<HTMLElement>('.pdf-watermark-layer');
    stored = {
      wrapperClassName: (firstSheet?.className || 'print-sheet-wrapper')
        .replace(/\bvz-paginated-sheet\b/g, '')
        .trim(),
      templateId: firstSheet?.getAttribute('data-pdf-template') || 'standard',
      docFlowClassName: docFlowEl?.className || '',
      watermarkHtml: watermarkEl ? watermarkEl.outerHTML : '',
    };
    previewFlowMetaMap.set(iframeDoc, stored);
  }

  const rawItems: HTMLElement[] = [];

  for (const sheet of sheets) {
    const contentHost = sheet.querySelector<HTMLElement>('.print-sheet-content');
    if (!contentHost) continue;

    for (const child of Array.from(contentHost.children) as HTMLElement[]) {
      if (child.classList.contains('preview-chrome')) continue;

      if (child.classList.contains('tpl-body-flow')) {
        for (const bodyChild of Array.from(child.children) as HTMLElement[]) {
          if (
            (bodyChild.tagName.toLowerCase() === 'article' && bodyChild.classList.contains('doc-flow')) ||
            bodyChild.classList.contains('vz-flow-measure-inner')
          ) {
            for (const docBlock of Array.from(bodyChild.children) as HTMLElement[]) {
              rawItems.push(docBlock);
            }
          } else if (
            bodyChild.tagName.toLowerCase() === 'section' &&
            bodyChild.classList.contains('page-break-before') &&
            bodyChild.children.length > 1
          ) {
            const innerChildren = Array.from(bodyChild.children) as HTMLElement[];
            innerChildren.forEach((inner, idx) => {
              if (idx === 0) inner.setAttribute('data-vz-break-before', 'true');
              rawItems.push(inner);
            });
          } else {
            rawItems.push(bodyChild);
          }
        }
      } else {
        rawItems.push(child);
      }
    }
  }

  // Merge previously split tables and lists back together so re-pagination is lossless
  const merged: HTMLElement[] = [];
  for (const item of rawItems) {
    const splitTableId = item.getAttribute('data-vz-split-table-id');
    if (splitTableId && item.tagName.toLowerCase() === 'table') {
      const prev = merged[merged.length - 1];
      if (
        prev &&
        prev.tagName.toLowerCase() === 'table' &&
        prev.getAttribute('data-vz-split-table-id') === splitTableId
      ) {
        const prevBody = prev.querySelector('tbody') || prev;
        const currBody = item.querySelector('tbody') || item;
        for (const row of Array.from(currBody.children)) {
          prevBody.appendChild(row);
        }
        continue;
      }
    }

    const splitListId = item.getAttribute('data-vz-split-list-id');
    if (splitListId && (item.tagName.toLowerCase() === 'ul' || item.tagName.toLowerCase() === 'ol')) {
      const prev = merged[merged.length - 1];
      if (
        prev &&
        prev.tagName.toLowerCase() === item.tagName.toLowerCase() &&
        prev.getAttribute('data-vz-split-list-id') === splitListId
      ) {
        for (const li of Array.from(item.children)) {
          prev.appendChild(li);
        }
        continue;
      }
    }

    merged.push(item);
  }

  // Drop trailing invisible spacer paragraphs (<p><br></p>) so they never spawn blank pages
  while (merged.length > 1 && isEmptyPreviewSpacerNode(merged[merged.length - 1])) {
    merged.pop();
  }

  return { items: merged, meta: stored };
}

/**
 * Splits a multi-page print preview document inside a same-origin sandboxed iframe
 * into distinct proportional paper sheets (.print-sheet-wrapper.vz-paginated-sheet),
 * preserving live <img> elements without refetching and stamping per-page headers/footers.
 */
export function paginatePrintPreviewIframe(
  iframeDoc: Document,
  meta: PrintPreviewSheetMeta
): { pageCount: number } {
  const root = iframeDoc.getElementById('vz-print-pages-root') || iframeDoc.body;
  if (!root) return { pageCount: 1 };

  // Presentations already render 1 dedicated .slide-page per slide
  if (meta.isPresentation) {
    const slides = Array.from(root.querySelectorAll<HTMLElement>('.slide-page'));
    slides.forEach((slide, idx) => {
      slide.id = `vz-preview-page-${idx + 1}`;
      slide.setAttribute('data-preview-page-index', String(idx + 1));
    });
    return { pageCount: Math.max(1, slides.length) };
  }

  const { items, meta: flowMeta } = collectAndNormalizeFlowItems(iframeDoc, root);
  if (items.length === 0) return { pageCount: 1 };

  // Compute true proportional sheet dimensions based on actual iframe width
  const containerWidth = Math.max(260, root.clientWidth || iframeDoc.documentElement.clientWidth || meta.previewSheetWidthPx + 24);
  const sheetWidthPx = Math.min(containerWidth - 24, meta.previewSheetWidthPx);
  const scale = sheetWidthPx / Math.max(100, meta.previewSheetWidthPx);
  const sheetHeightPx = Math.max(260, Math.round(sheetWidthPx * (meta.pageHmm / Math.max(50, meta.pageWmm))));
  const padTopPx = Math.max(12, Math.round(meta.previewPadTopPx * scale));
  const padRightPx = Math.max(12, Math.round(meta.previewPadRightPx * scale));
  const padBottomPx = Math.max(12, Math.round(meta.previewPadBottomPx * scale));
  const padLeftPx = Math.max(12, Math.round(meta.previewPadLeftPx * scale));

  const sampleChrome = buildPreviewSheetChromeLabels(1, 2, meta);
  const chromeTopReservePx = sampleChrome.header ? 34 : 0;
  const chromeBottomReservePx = sampleChrome.footer ? 34 : 0;
  const maxBodyHeightPx = Math.max(
    140,
    sheetHeightPx - padTopPx - padBottomPx - chromeTopReservePx - chromeBottomReservePx
  );
  const imgMaxHeightPx = Math.max(120, maxBodyHeightPx - 56);

  // Clear root while keeping live DOM nodes referenced in `items`
  while (root.firstChild) {
    root.removeChild(root.firstChild);
  }

  interface SheetRecord {
    wrapper: HTMLDivElement;
    contentHost: HTMLDivElement;
    bodyHost: HTMLElement;
    isCoverPage: boolean;
    itemCount: number;
  }

  const sheets: SheetRecord[] = [];

  const createSheet = (isCoverPage = false): SheetRecord => {
    const wrapper = iframeDoc.createElement('div');
    wrapper.className = `${flowMeta.wrapperClassName} vz-paginated-sheet`.trim();
    wrapper.setAttribute('data-pdf-template', flowMeta.templateId);
    wrapper.style.setProperty('--vz-sheet-min-h', `${sheetHeightPx}px`);
    wrapper.style.setProperty('--vz-pad-top', `${padTopPx}px`);
    wrapper.style.setProperty('--vz-pad-right', `${padRightPx}px`);
    wrapper.style.setProperty('--vz-pad-bottom', `${padBottomPx}px`);
    wrapper.style.setProperty('--vz-pad-left', `${padLeftPx}px`);
    wrapper.style.setProperty('--vz-img-max-h', `${imgMaxHeightPx}px`);

    if (flowMeta.watermarkHtml && !isCoverPage) {
      const wmWrap = iframeDoc.createElement('div');
      wmWrap.innerHTML = flowMeta.watermarkHtml;
      if (wmWrap.firstElementChild) {
        wrapper.appendChild(wmWrap.firstElementChild);
      }
    }

    const contentHost = iframeDoc.createElement('div');
    contentHost.className = 'print-sheet-content';

    const bodyFlow = iframeDoc.createElement('div');
    bodyFlow.className = 'tpl-body-flow';

    let bodyHost: HTMLElement;
    if (flowMeta.docFlowClassName && !isCoverPage) {
      const article = iframeDoc.createElement('article');
      article.className = flowMeta.docFlowClassName;
      bodyFlow.appendChild(article);
      bodyHost = article;
    } else {
      const inner = iframeDoc.createElement('div');
      inner.className = 'vz-flow-measure-inner';
      bodyFlow.appendChild(inner);
      bodyHost = inner;
    }

    contentHost.appendChild(bodyFlow);
    wrapper.appendChild(contentHost);
    root.appendChild(wrapper);

    const record: SheetRecord = {
      wrapper,
      contentHost,
      bodyHost,
      isCoverPage,
      itemCount: 0,
    };
    sheets.push(record);
    return record;
  };

  let currentSheet = createSheet(false);
  let forceNextSheet = false;

  const doesCurrentBodyOverflow = (sheet: SheetRecord): boolean => {
    // Compare rendered height of the content flow against the printable area budget
    const bodyEl = sheet.bodyHost;
    if (bodyEl.scrollHeight > maxBodyHeightPx + 2) return true;
    const rect = bodyEl.getBoundingClientRect();
    return rect.height > maxBodyHeightPx + 2;
  };

  const placeTableAcrossSheets = (table: HTMLElement): void => {
    const tbody = table.querySelector('tbody');
    const rows = tbody ? Array.from(tbody.querySelectorAll<HTMLTableRowElement>(':scope > tr')) : [];
    if (!tbody || rows.length <= 1) {
      if (currentSheet.itemCount > 0) {
        currentSheet = createSheet(false);
      }
      currentSheet.bodyHost.appendChild(table);
      currentSheet.itemCount += 1;
      return;
    }

    const splitId = table.getAttribute('data-vz-split-table-id') || `vz-tbl-${++splitElementCounter}`;
    table.setAttribute('data-vz-split-table-id', splitId);

    const thead = table.querySelector('thead');
    // Detach all rows first, then feed them row-by-row across sheets
    rows.forEach((r) => tbody.removeChild(r));

    let activeTable: HTMLElement = table;
    let activeTbody: HTMLElement = tbody;

    const mountActiveTable = (sheet: SheetRecord) => {
      sheet.bodyHost.appendChild(activeTable);
      sheet.itemCount += 1;
    };

    const spawnContinuationTable = () => {
      const nextTable = iframeDoc.createElement('table');
      nextTable.className = table.className;
      nextTable.setAttribute('data-vz-split-table-id', splitId);
      if (thead) {
        nextTable.appendChild(thead.cloneNode(true));
      }
      const nextTbody = iframeDoc.createElement('tbody');
      nextTable.appendChild(nextTbody);
      activeTable = nextTable;
      activeTbody = nextTbody;
      currentSheet = createSheet(false);
      mountActiveTable(currentSheet);
    };

    mountActiveTable(currentSheet);

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      activeTbody.appendChild(row);
      if (doesCurrentBodyOverflow(currentSheet)) {
        if (activeTbody.children.length === 1 && currentSheet.itemCount === 1) {
          // Single giant row on an otherwise empty sheet: keep it here to prevent infinite loop
          continue;
        }
        activeTbody.removeChild(row);
        // If no rows fit on the first sheet at all, move the whole table to a fresh sheet
        if (activeTbody.children.length === 0) {
          activeTable.parentNode?.removeChild(activeTable);
          currentSheet.itemCount = Math.max(0, currentSheet.itemCount - 1);
          currentSheet = createSheet(false);
          mountActiveTable(currentSheet);
          activeTbody.appendChild(row);
        } else {
          spawnContinuationTable();
          activeTbody.appendChild(row);
        }
      }
    }
  };

  const placeListAcrossSheets = (listEl: HTMLElement): void => {
    const tag = listEl.tagName.toLowerCase();
    const listItems = Array.from(listEl.children).filter(
      (c): c is HTMLLIElement => c.tagName.toLowerCase() === 'li'
    );
    if (listItems.length <= 1) {
      if (currentSheet.itemCount > 0) {
        currentSheet = createSheet(false);
      }
      currentSheet.bodyHost.appendChild(listEl);
      currentSheet.itemCount += 1;
      return;
    }

    const splitId = listEl.getAttribute('data-vz-split-list-id') || `vz-lst-${++splitElementCounter}`;
    listEl.setAttribute('data-vz-split-list-id', splitId);
    const baseStart = tag === 'ol' ? Math.max(1, Number(listEl.getAttribute('start')) || 1) : 1;

    listItems.forEach((li) => listEl.removeChild(li));
    let activeList: HTMLElement = listEl;
    currentSheet.bodyHost.appendChild(activeList);
    currentSheet.itemCount += 1;

    for (let i = 0; i < listItems.length; i++) {
      const li = listItems[i];
      activeList.appendChild(li);
      if (doesCurrentBodyOverflow(currentSheet)) {
        if (activeList.children.length === 1 && currentSheet.itemCount === 1) {
          continue;
        }
        activeList.removeChild(li);
        if (activeList.children.length === 0) {
          activeList.parentNode?.removeChild(activeList);
          currentSheet.itemCount = Math.max(0, currentSheet.itemCount - 1);
          currentSheet = createSheet(false);
          currentSheet.bodyHost.appendChild(activeList);
          currentSheet.itemCount += 1;
          activeList.appendChild(li);
        } else {
          const nextList = iframeDoc.createElement(tag);
          nextList.className = listEl.className;
          nextList.setAttribute('data-vz-split-list-id', splitId);
          if (tag === 'ol') {
            nextList.setAttribute('start', String(baseStart + i));
          }
          currentSheet = createSheet(false);
          currentSheet.bodyHost.appendChild(nextList);
          currentSheet.itemCount += 1;
          activeList = nextList;
          activeList.appendChild(li);
        }
      }
    }
  };

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];

    // 1. Explicit manual page break marker
    if (item.hasAttribute('data-vz-pagebreak')) {
      if (currentSheet.itemCount > 0) {
        forceNextSheet = true;
      }
      continue;
    }

    // 2. Standalone Cover Page
    if (item.classList.contains('doc-cover-page')) {
      if (currentSheet.itemCount > 0) {
        currentSheet = createSheet(true);
      } else {
        currentSheet.isCoverPage = true;
        // Remove watermark on cover page if present
        currentSheet.wrapper.querySelector('.pdf-watermark-layer')?.remove();
      }
      currentSheet.bodyHost.appendChild(item);
      currentSheet.itemCount += 1;
      forceNextSheet = true;
      continue;
    }

    // 3. Explicit break-before (e.g. VZ Forms Responses section)
    const wantsBreakBefore =
      forceNextSheet ||
      item.classList.contains('page-break-before') ||
      item.getAttribute('data-vz-break-before') === 'true';

    if (wantsBreakBefore && currentSheet.itemCount > 0) {
      currentSheet = createSheet(false);
    }
    forceNextSheet = false;

    // Avoid starting a brand-new sheet just for an empty spacer paragraph
    if (isEmptyPreviewSpacerNode(item) && currentSheet.itemCount === 0) {
      continue;
    }

    // Attempt to place item on currentSheet
    currentSheet.bodyHost.appendChild(item);
    currentSheet.itemCount += 1;

    if (!doesCurrentBodyOverflow(currentSheet)) {
      continue;
    }

    // Overflow detected! Remove item and handle smart splitting or page break.
    const tag = item.tagName.toLowerCase();
    currentSheet.bodyHost.removeChild(item);
    currentSheet.itemCount = Math.max(0, currentSheet.itemCount - 1);

    if (isEmptyPreviewSpacerNode(item)) {
      continue;
    }

    if (tag === 'table') {
      placeTableAcrossSheets(item);
      continue;
    }

    if (tag === 'ul' || tag === 'ol') {
      placeListAcrossSheets(item);
      continue;
    }

    if (currentSheet.itemCount === 0) {
      // Even alone on a fresh sheet it's slightly taller than maxBodyHeightPx; keep it unclipped
      currentSheet.bodyHost.appendChild(item);
      currentSheet.itemCount += 1;
      continue;
    }

    // Heading orphan protection: if the last item on currentSheet is a heading and there's content before it,
    // pull the heading onto the next sheet together with this item.
    let pulledHeading: HTMLElement | null = null;
    if (currentSheet.itemCount >= 2) {
      const prevEl = currentSheet.bodyHost.lastElementChild as HTMLElement | null;
      if (prevEl && isHeadingTag(prevEl)) {
        currentSheet.bodyHost.removeChild(prevEl);
        currentSheet.itemCount -= 1;
        pulledHeading = prevEl;
      }
    }

    currentSheet = createSheet(false);
    if (pulledHeading) {
      currentSheet.bodyHost.appendChild(pulledHeading);
      currentSheet.itemCount += 1;
    }
    currentSheet.bodyHost.appendChild(item);
    currentSheet.itemCount += 1;
  }

  // Remove any trailing empty sheet if created
  while (sheets.length > 1 && sheets[sheets.length - 1].itemCount === 0) {
    const empty = sheets.pop()!;
    empty.wrapper.remove();
  }

  const totalPages = Math.max(1, sheets.length);

  // Stamp page IDs, indices, and exact per-page headers/footers on every sheet
  sheets.forEach((sheet, idx) => {
    const pageNum = idx + 1;
    sheet.wrapper.id = `vz-preview-page-${pageNum}`;
    sheet.wrapper.setAttribute('data-preview-page-index', String(pageNum));
    sheet.wrapper.setAttribute('data-total-pages', String(totalPages));

    if (!sheet.isCoverPage) {
      const chrome = buildPreviewSheetChromeLabels(pageNum, totalPages, meta);
      if (chrome.header) {
        const hdrEl = createPreviewChromeElement(iframeDoc, 'top', chrome.header);
        sheet.contentHost.insertBefore(hdrEl, sheet.contentHost.firstChild);
      }
      if (chrome.footer) {
        const ftrEl = createPreviewChromeElement(iframeDoc, 'bottom', chrome.footer);
        sheet.contentHost.appendChild(ftrEl);
      }
    }
  });

  return { pageCount: totalPages };
}

/**
 * Smoothly scrolls the Print Preview iframe to a specific 1-based page or slide number.
 */
export function scrollToPrintPreviewPage(iframeDoc: Document, pageNumber: number): boolean {
  const safeNum = Math.max(1, Math.floor(pageNumber));
  const target =
    iframeDoc.getElementById(`vz-preview-page-${safeNum}`) ||
    iframeDoc.querySelector<HTMLElement>(`[data-preview-page-index="${safeNum}"]`);
  if (!target) return false;
  target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return true;
}

/**
 * Detects which 1-based page/slide is currently centered/most visible inside the Print Preview iframe viewport.
 */
export function detectVisiblePrintPreviewPage(iframeDoc: Document): number {
  const win = iframeDoc.defaultView;
  if (!win) return 1;
  const pages = Array.from(iframeDoc.querySelectorAll<HTMLElement>('[data-preview-page-index]'));
  if (pages.length <= 1) return 1;

  const viewportMid = win.innerHeight * 0.35;
  let bestPage = 1;
  let bestDist = Infinity;

  for (const el of pages) {
    const rect = el.getBoundingClientRect();
    const idx = Number(el.getAttribute('data-preview-page-index')) || 1;
    if (rect.top <= viewportMid && rect.bottom >= viewportMid) {
      return idx;
    }
    const dist = Math.min(Math.abs(rect.top - viewportMid), Math.abs(rect.bottom - viewportMid));
    if (dist < bestDist) {
      bestDist = dist;
      bestPage = idx;
    }
  }
  return bestPage;
}

/**
 * Triggers the browser's native Print dialog strictly against a clean, isolated
 * offscreen <iframe> so zero app ribbons, topbars, sidebars, or hamburgers appear.
 */
export async function printDocumentViaIsolatedIframe(
  doc: DeskDocument,
  rawOptions?: Partial<PrintExportOptions>,
  lang: Language = 'id',
  captureRoot?: HTMLElement | null
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }

  const options = getDefaultPrintOptions(doc, rawOptions);
  if (!options.visualSnapshotDataUrl) {
    const needsVisual =
      doc.type === 'flowcharts' ||
      doc.type === 'draw' ||
      doc.type === 'craft' ||
      doc.type === 'design' ||
      doc.type === 'motion' ||
      doc.type === 'math' ||
      doc.type === 'ekonometrics' ||
      doc.type === 'metrics';
    if (needsVisual) {
      options.visualSnapshotDataUrl = await captureVisualElementAsDataUrl(doc, captureRoot);
    }
  }

  const { html } = buildIsolatedPrintDocument(doc, options, lang);

  return new Promise<boolean>((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.setAttribute('data-vz-print-frame', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      try {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      } catch {
        // Ignore cleanup errors
      }
    };

    iframe.onload = () => {
      const win = iframe.contentWindow;
      if (!win) {
        cleanup();
        resolve(false);
        return;
      }
      const handleAfterPrint = () => {
        setTimeout(cleanup, 300);
      };
      win.addEventListener?.('afterprint', handleAfterPrint, { once: true });

      setTimeout(() => {
        try {
          win.focus();
          win.print();
          resolve(true);
        } catch {
          cleanup();
          resolve(false);
        }
        // Fallback cleanup if browser does not fire afterprint
        setTimeout(cleanup, 60_000);
      }, 150);
    };

    document.body.appendChild(iframe);
    const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!iframeDoc) {
      cleanup();
      resolve(false);
      return;
    }
    iframeDoc.open();
    iframeDoc.write(html);
    iframeDoc.close();
  });
}
