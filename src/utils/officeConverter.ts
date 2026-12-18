/**
 * VZ Desk Full-Fidelity Office, OpenDocument & Google Docs Auto-Converter
 *
 * Unpacks and converts Microsoft Office, LibreOffice, Google Docs/Sheets/Slides exports,
 * Apple/WPS exports, HTML, RTF, Vector SVG/ODG, Citations, Contacts, and Diaries directly
 * into native VZ Desk documents while preserving structure, formatting, tables, links, lists,
 * footnotes, and embedded media.
 */
import JSZip from 'jszip';
import type { DeskDocType, DeskDocument, DiaryData, DiaryEntry } from '../types/desk';
import {
  buildFormattedBibliographyMarkdown,
  DEFAULT_DOC_PAGE_LAYOUT,
  parseBibtexToCitations,
  parseRisToCitations,
} from './citationEngine';
import { sanitizeHref } from './markdownEngine';
import {
  decodeXmlEntities,
  parseDelimitedToSheetData,
  parseHtmlDocToMarkdown,
  parseOdgToDrawData,
  parseOdpXmlToSlidesMarkdown,
  parseOdsXmlToSheetData,
  parsePptxSlideXmlToMarkdown,
  parseRtfToMarkdown,
  parseSvgToDrawData,
  parseXlsxXmlToSheetData,
  scanTopLevelXmlBlocks,
  stripXmlTags,
} from './officeExtraParsers';
import { optimizeExtractedOfficeImage } from './officeMediaOptimizer';
import { parseVcfContacts } from './quantEngine';

export {
  parseDelimitedToSheetData,
  parseHtmlDocToMarkdown,
  parseOdgToDrawData,
  parseOdpXmlToSlidesMarkdown,
  parseOdsXmlToSheetData,
  parsePptxSlideXmlToMarkdown,
  parseRtfToMarkdown,
  parseSvgToDrawData,
  parseXlsxXmlToSheetData,
};

export const OFFICE_AUTO_CONVERT_ACCEPT =
  '.docx,.doc,.odt,.fodt,.rtf,.html,.htm,.md,.txt,.xlsx,.xls,.ods,.fods,.csv,.tsv,.pptx,.odp,.fodp,.odg,.fodg,.svg,.bib,.ris,.vcf,.diary';

export interface OfficeConvertOptions {
  /** Upload extracted embedded images to Workspace R2 assets when online & authenticated. */
  uploadMediaToWorkspace?: boolean;
  /** Label of the active conversion mode for user-facing summary badges. */
  mode?: 'offline' | 'online';
}

export interface ConversionDiagnostics {
  headings: number;
  tables: number;
  images: number;
  links: number;
  lists: number;
  uploadedMediaCount: number;
  engineMode: 'offline' | 'online';
}

export interface ConvertedOfficeDocument {
  ok: boolean;
  targetType: DeskDocType;
  targetDocType: DeskDocType;
  title: string;
  sourceFormatLabel: string;
  conversionNoteId: string;
  conversionNoteEn: string;
  conversionSummary: { id: string; en: string };
  conversionStats?: ConversionDiagnostics;
  payload: Partial<DeskDocument>;
}

interface RawConvertedOfficeDocument {
  targetType: DeskDocType;
  title: string;
  sourceFormatLabel: string;
  conversionNoteId: string;
  conversionNoteEn: string;
  conversionStats?: ConversionDiagnostics;
  payload: Partial<DeskDocument>;
}

// Neutral default body-text ink colors emitted by Google Docs, Word, and LibreOffice.
// Suppressing these avoids wrapping every word in noisy `<span style="color:#1f1f1f">`.
const DEFAULT_BODY_INK_COLORS = new Set([
  '000000',
  'auto',
  '1f1f1f',
  '202124',
  '222222',
  '111111',
  '0d0d0d',
  '0f172a',
  '1a1a1a',
  '333333',
  '444444',
  '444746',
]);

// Default hyperlink blue colors (when inside an explicit link, Markdown `[text](url)` styles it).
const DEFAULT_LINK_COLORS = new Set(['1155cc', '0000ee', '0563c1', '0000ff', '1a73e8', '2563eb']);

const DEFAULT_GENERIC_FONTS = new Set([
  'calibri',
  'aptos',
  'times new roman',
  'arial',
  'arial1',
  'arial2',
  'liberation sans',
  'liberation serif',
  'cambria',
  'segoe ui',
  'helvetica',
  'sans-serif',
  'serif',
]);

function cleanFileTitle(fileName: string): string {
  const withoutExt = String(fileName || 'Dokumen Konversi')
    .replace(
      /\.(docx?|odt|fodt|rtf|xlsx?|xlsm|xlsb|ods|fods|csv|tsv|pptx?|ppsx?|odp|fodp|odg|fodg|svg|bib|ris|vcf|diary|html?|md|txt|pdf|epub|pages|wpd|wps)$/i,
      ''
    )
    .replace(/[_-]+/g, ' ')
    .trim();
  return withoutExt || 'Dokumen Konversi';
}

export function computeMarkdownConversionStats(
  markdown: string,
  uploadedMediaCount = 0,
  engineMode: 'offline' | 'online' = 'offline'
): ConversionDiagnostics {
  const src = String(markdown || '');
  return {
    headings: (src.match(/^#{1,6}\s+\S/gm) || []).length,
    tables: (src.match(/^\|[\s:|-]+\|$/gm) || []).length,
    images: (src.match(/!\[[^\]]*\]\(/g) || []).length,
    links: (src.match(/(?<!!)\[[^\]]+\]\(https?:\/\//g) || []).length,
    lists: (src.match(/^\s*(?:[-*+]|\d+\.)\s+\S/gm) || []).length,
    uploadedMediaCount,
    engineMode,
  };
}

function buildRichStatsNote(
  sourceLabel: string,
  stats: ConversionDiagnostics
): { id: string; en: string } {
  const partsId: string[] = [];
  const partsEn: string[] = [];
  if (stats.headings > 0) {
    partsId.push(`${stats.headings} judul`);
    partsEn.push(`${stats.headings} headings`);
  }
  if (stats.tables > 0) {
    partsId.push(`${stats.tables} tabel`);
    partsEn.push(`${stats.tables} tables`);
  }
  if (stats.images > 0) {
    partsId.push(`${stats.images} gambar`);
    partsEn.push(`${stats.images} images`);
  }
  if (stats.links > 0) {
    partsId.push(`${stats.links} tautan`);
    partsEn.push(`${stats.links} links`);
  }
  if (stats.lists > 0) {
    partsId.push(`${stats.lists} butir daftar`);
    partsEn.push(`${stats.lists} list items`);
  }
  const modeId = stats.engineMode === 'online' ? 'Mode Online' : 'Mode Offline/Cepat';
  const modeEn = stats.engineMode === 'online' ? 'Online Mode' : 'Offline/Fast Mode';
  const detailId = partsId.length > 0 ? ` (${partsId.join(', ')})` : '';
  const detailEn = partsEn.length > 0 ? ` (${partsEn.join(', ')})` : '';
  return {
    id: `Berhasil dikonversi dari ${sourceLabel} [${modeId}]${detailId} ke VZ Docs.`,
    en: `Converted from ${sourceLabel} [${modeEn}]${detailEn} to VZ Docs.`,
  };
}

// ============================================================================
// 0. Global Diary Format (.diary) -> VZ Diary
// ============================================================================
const VALID_DIARY_MOODS = new Set<DiaryEntry['mood']>(['focused', 'calm', 'energized', 'reflective']);

export function parseDotDiaryText(rawText: string, fallbackTitle = 'VZ Diary'): DiaryData {
  const trimmed = String(rawText || '').trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown> | unknown[];
      const rawEntries = Array.isArray(parsed)
        ? parsed
        : Array.isArray((parsed as Record<string, unknown>).entries)
        ? ((parsed as Record<string, unknown>).entries as unknown[])
        : [];
      const notebookName =
        !Array.isArray(parsed) && typeof (parsed as Record<string, unknown>).notebookName === 'string'
          ? String((parsed as Record<string, unknown>).notebookName).trim() || fallbackTitle
          : !Array.isArray(parsed) && typeof (parsed as Record<string, unknown>).title === 'string'
          ? String((parsed as Record<string, unknown>).title).trim() || fallbackTitle
          : fallbackTitle;

      const entries: DiaryEntry[] = rawEntries
        .map((item, idx) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const rawMood = String(obj.mood || 'reflective').toLowerCase() as DiaryEntry['mood'];
          const mood: DiaryEntry['mood'] = VALID_DIARY_MOODS.has(rawMood) ? rawMood : 'reflective';
          const date =
            typeof obj.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(obj.date.trim())
              ? obj.date.trim().slice(0, 10)
              : new Date().toISOString().slice(0, 10);
          const tags = Array.isArray(obj.tags)
            ? obj.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 12)
            : [];
          return {
            id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `de-imp-${idx + 1}`,
            date,
            title:
              typeof obj.title === 'string' && obj.title.trim()
                ? obj.title.trim()
                : `Entri ${idx + 1}`,
            mood,
            tags,
            body: typeof obj.body === 'string' ? obj.body : String(obj.content || obj.text || ''),
          };
        })
        .filter((e) => e.title || e.body);

      if (entries.length > 0) {
        return { notebookName, entries };
      }
    } catch {
      // Fall through to structured plain-text diary parser
    }
  }

  const sections = trimmed
    .split(/\n---+\n|\n(?=##\s+\d{4}-\d{2}-\d{2})/)
    .map((s) => s.trim())
    .filter(Boolean);
  const entries: DiaryEntry[] = (sections.length > 0 ? sections : [trimmed || 'Catatan harian']).map(
    (block, idx) => {
      const lines = block.split(/\r?\n/);
      const firstLine = lines[0]?.replace(/^#+\s*/, '').trim() || `Entri ${idx + 1}`;
      const dateMatch = firstLine.match(/(\d{4}-\d{2}-\d{2})/);
      const date = dateMatch ? dateMatch[1] : new Date().toISOString().slice(0, 10);
      const cleanHeading =
        firstLine.replace(/\d{4}-\d{2}-\d{2}\s*[-—:·|]?\s*/, '').trim() || `Entri ${idx + 1}`;
      const body = lines.slice(1).join('\n').trim() || firstLine;
      return {
        id: `de-txt-${idx + 1}`,
        date,
        title: cleanHeading,
        mood: 'reflective',
        tags: ['impor-diary'],
        body,
      };
    }
  );
  return {
    notebookName: fallbackTitle,
    entries,
  };
}

// ============================================================================
// Shared Inline Formatting Helper (Merges Adjacent Identical Runs Cleanly)
// ============================================================================
interface InlineStyleState {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  doubleStrike?: boolean;
  sup?: boolean;
  sub?: boolean;
  color?: string; // 6-char hex without #
  highlight?: string; // #hex
  fontFamily?: string;
}

interface StyledInlinePiece {
  kind: 'text' | 'raw';
  text: string;
  style?: InlineStyleState;
}

function sameInlineStyle(a?: InlineStyleState, b?: InlineStyleState): boolean {
  return (
    Boolean(a?.bold) === Boolean(b?.bold) &&
    Boolean(a?.italic) === Boolean(b?.italic) &&
    Boolean(a?.underline) === Boolean(b?.underline) &&
    Boolean(a?.strike) === Boolean(b?.strike) &&
    Boolean(a?.doubleStrike) === Boolean(b?.doubleStrike) &&
    Boolean(a?.sup) === Boolean(b?.sup) &&
    Boolean(a?.sub) === Boolean(b?.sub) &&
    (a?.color || '') === (b?.color || '') &&
    (a?.highlight || '') === (b?.highlight || '') &&
    (a?.fontFamily || '') === (b?.fontFamily || '')
  );
}

function formatStyledInlineText(rawText: string, style?: InlineStyleState, inLink = false): string {
  if (!rawText) return '';
  if (!style) return rawText;

  // Keep leading/trailing whitespace outside Markdown delimiters (`**`, `*`, `~~`)
  const hasVisible = rawText.trim().length > 0;
  if (!hasVisible) return rawText;

  const lead = rawText.match(/^[\s]*/)?.[0] || '';
  const trail = rawText.match(/[\s]*$/)?.[0] || '';
  let core = rawText.slice(lead.length, rawText.length - trail.length);

  if (style.bold) core = `**${core}**`;
  if (style.italic) core = `*${core}*`;
  if (style.underline && !inLink) core = `<u>${core}</u>`;
  if (style.doubleStrike) {
    core = `<span style="text-decoration:line-through double">${core}</span>`;
  } else if (style.strike) {
    core = `~~${core}~~`;
  }
  if (style.sup) core = `<sup>${core}</sup>`;
  else if (style.sub) core = `<sub>${core}</sub>`;

  if (style.color) {
    const cleanHex = style.color.replace(/^#/, '').toLowerCase();
    const isDefaultInk = DEFAULT_BODY_INK_COLORS.has(cleanHex);
    const isLinkBlue = inLink && DEFAULT_LINK_COLORS.has(cleanHex);
    if (!isDefaultInk && !isLinkBlue && /^[0-9a-f]{6}$/.test(cleanHex)) {
      core = `<span style="color:#${cleanHex}">${core}</span>`;
    }
  }
  if (style.highlight && /^#[0-9a-fA-F]{6}$/.test(style.highlight)) {
    const hlLower = style.highlight.toLowerCase();
    if (hlLower !== '#ffffff') {
      core = `<mark style="background:${hlLower};padding:0 3px;border-radius:3px">${core}</mark>`;
    }
  }
  if (style.fontFamily) {
    const cleanFont = style.fontFamily.replace(/[<>"\\;{}']/g, '').trim();
    if (cleanFont && !DEFAULT_GENERIC_FONTS.has(cleanFont.toLowerCase())) {
      core = `<span data-vz-font="${cleanFont}" style="font-family:${cleanFont}">${core}</span>`;
    }
  }

  return `${lead}${core}${trail}`;
}

function serializeStyledPieces(pieces: StyledInlinePiece[], inLink = false): string {
  const merged: StyledInlinePiece[] = [];
  for (const piece of pieces) {
    if (!piece.text) continue;
    const last = merged[merged.length - 1];
    if (
      piece.kind === 'text' &&
      last &&
      last.kind === 'text' &&
      sameInlineStyle(last.style, piece.style)
    ) {
      last.text += piece.text;
    } else {
      merged.push({ ...piece });
    }
  }

  return merged
    .map((p) => (p.kind === 'raw' ? p.text : formatStyledInlineText(p.text, p.style, inLink)))
    .join('');
}

function detectHeadingLevelFromName(rawName: string): 1 | 2 | 3 | 4 | null {
  const s = String(rawName || '')
    .toLowerCase()
    .replace(/_20_/g, ' ')
    .replace(/[-_]+/g, ' ')
    .trim();
  if (!s) return null;
  if (s === 'title' || s === 'judul' || s === 'document title') return 1;
  if (s === 'subtitle' || s === 'subjudul') return 2;
  const numMatch =
    /^(?:heading|judul|tajuk|titre|überschrift|encabezado|cabecalho|título|h)\s*(\d)$/.exec(s) ||
    /^heading(\d)$/.exec(s);
  if (numMatch) {
    const n = Number(numMatch[1]);
    if (n >= 1 && n <= 6) return Math.min(4, n) as 1 | 2 | 3 | 4;
  }
  if (s === '1') return 1;
  if (s === '2') return 2;
  if (s === '3') return 3;
  if (s === '4') return 4;
  return null;
}

function isQuoteStyleName(rawName: string): boolean {
  const s = String(rawName || '').toLowerCase();
  return s.includes('quote') || s.includes('quotations') || s.includes('kutipan');
}

function stripRedundantHeadingFormatting(headingText: string): string {
  // Headings in VZ Docs are already bold; remove outer redundant **...** wrapping the whole heading
  const trimmed = headingText.trim();
  if (trimmed.startsWith('**') && trimmed.endsWith('**') && trimmed.indexOf('**', 2) === trimmed.length - 2) {
    return trimmed.slice(2, -2).trim();
  }
  return trimmed;
}

// ============================================================================
// 1. Microsoft Word / Google Docs / LibreOffice (.docx) -> VZ Docs
// ============================================================================
const DOCX_HIGHLIGHT_MAP: Record<string, string> = {
  yellow: '#fef08a',
  green: '#bbf7d0',
  cyan: '#a5f3fc',
  magenta: '#f5d0fe',
  blue: '#bfdbfe',
  red: '#fecaca',
  darkblue: '#93c5fd',
  darkcyan: '#67e8f9',
  darkgreen: '#86efac',
  darkmagenta: '#e879f9',
  darkred: '#fca5a5',
  darkyellow: '#fde047',
  lightgray: '#e2e8f0',
  darkgray: '#cbd5e1',
};

export interface DocxStyleDef {
  id: string;
  name: string;
  basedOn?: string;
  outlineLevel?: number; // 0-based (0 = H1, 1 = H2, ...)
  isQuote?: boolean;
  align?: 'left' | 'center' | 'right' | 'justify';
  fontSizePt?: number;
  bold?: boolean;
  italic?: boolean;
}

export interface DocxNumberingMap {
  /** numId -> (ilvl -> 'ordered' | 'unordered') */
  byNumId: Record<string, Record<number, 'ordered' | 'unordered'>>;
}

export interface DocxParseContext {
  relsMap?: Record<string, string>;
  hyperlinkMap?: Record<string, string>;
  stylesMap?: Record<string, DocxStyleDef>;
  numbering?: DocxNumberingMap;
  footnotes?: Record<string, string>;
  endnotes?: Record<string, string>;
  usedFootnotes?: Array<{ id: string; text: string }>;
}

export function parseDocxStylesXml(stylesXml: string): Record<string, DocxStyleDef> {
  const map: Record<string, DocxStyleDef> = {};
  if (!stylesXml) return map;

  const styleBlocks = scanTopLevelXmlBlocks(stylesXml, ['w:style']);
  for (const sb of styleBlocks) {
    const idMatch = sb.attrs.match(/w:styleId="([^"]+)"/i);
    if (!idMatch) continue;
    const id = idMatch[1];
    const nameMatch = sb.inner.match(/<w:name\b[^>]*w:val="([^"]+)"/i);
    const basedOnMatch = sb.inner.match(/<w:basedOn\b[^>]*w:val="([^"]+)"/i);
    const outlineMatch = sb.inner.match(/<w:outlineLvl\b[^>]*w:val="(\d+)"/i);
    const jcMatch = sb.inner.match(/<w:jc\b[^>]*w:val="([^"]+)"/i);
    const szMatch = sb.inner.match(/<w:sz\b[^>]*w:val="(\d+)"/i);
    const rPrMatch = sb.inner.match(/<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/i);
    const rPr = rPrMatch ? rPrMatch[1] : '';

    const jcVal = (jcMatch?.[1] || '').toLowerCase();
    const align: DocxStyleDef['align'] =
      jcVal === 'center'
        ? 'center'
        : jcVal === 'right' || jcVal === 'end'
        ? 'right'
        : jcVal === 'both' || jcVal === 'distribute'
        ? 'justify'
        : undefined;

    const name = nameMatch?.[1] || id;
    map[id.toLowerCase()] = {
      id,
      name,
      basedOn: basedOnMatch?.[1]?.toLowerCase(),
      outlineLevel: outlineMatch ? Number(outlineMatch[1]) : undefined,
      isQuote: isQuoteStyleName(id) || isQuoteStyleName(name),
      align,
      fontSizePt: szMatch ? Number(szMatch[1]) / 2 : undefined,
      bold: /<w:b\b(?![^>]*w:val="(?:false|0)")/i.test(rPr) || undefined,
      italic: /<w:i\b(?![^>]*w:val="(?:false|0)")/i.test(rPr) || undefined,
    };
  }
  return map;
}

export function parseDocxNumberingXml(numberingXml: string): DocxNumberingMap {
  const abstractFormats: Record<string, Record<number, 'ordered' | 'unordered'>> = {};
  const byNumId: Record<string, Record<number, 'ordered' | 'unordered'>> = {};
  if (!numberingXml) return { byNumId };

  const orderedFmts = new Set([
    'decimal',
    'decimalzero',
    'lowerletter',
    'upperletter',
    'lowerroman',
    'upperroman',
    'ordinal',
    'cardinaltext',
    'ordinaltext',
  ]);

  for (const abs of scanTopLevelXmlBlocks(numberingXml, ['w:abstractNum'])) {
    const absIdMatch = abs.attrs.match(/w:abstractNumId="([^"]+)"/i);
    if (!absIdMatch) continue;
    const levels: Record<number, 'ordered' | 'unordered'> = {};
    for (const lvl of scanTopLevelXmlBlocks(abs.inner, ['w:lvl'])) {
      const ilvlMatch = lvl.attrs.match(/w:ilvl="(\d+)"/i);
      const ilvl = Number(ilvlMatch?.[1] || 0);
      const fmtMatch = lvl.inner.match(/<w:numFmt\b[^>]*w:val="([^"]+)"/i);
      const fmt = (fmtMatch?.[1] || '').toLowerCase();
      levels[ilvl] = orderedFmts.has(fmt) ? 'ordered' : 'unordered';
    }
    abstractFormats[absIdMatch[1]] = levels;
  }

  for (const num of scanTopLevelXmlBlocks(numberingXml, ['w:num'])) {
    const numIdMatch = num.attrs.match(/w:numId="([^"]+)"/i);
    const absRefMatch = num.inner.match(/<w:abstractNumId\b[^>]*w:val="([^"]+)"/i);
    if (numIdMatch && absRefMatch && abstractFormats[absRefMatch[1]]) {
      byNumId[numIdMatch[1]] = abstractFormats[absRefMatch[1]];
    }
  }

  return { byNumId };
}

function parseDocxNotesXml(notesXml: string): Record<string, string> {
  const notes: Record<string, string> = {};
  if (!notesXml) return notes;
  for (const note of scanTopLevelXmlBlocks(notesXml, ['w:footnote', 'w:endnote'])) {
    const idMatch = note.attrs.match(/w:id="([^"]+)"/i);
    const typeMatch = note.attrs.match(/w:type="([^"]+)"/i);
    if (!idMatch) continue;
    const noteType = (typeMatch?.[1] || '').toLowerCase();
    if (noteType === 'separator' || noteType === 'continuationseparator') continue;
    const text = stripXmlTags(note.inner).replace(/\s+/g, ' ').trim();
    if (text) notes[idMatch[1]] = text;
  }
  return notes;
}

function resolveDocxHeadingAndQuote(
  styleVal: string,
  pPr: string,
  stylesMap?: Record<string, DocxStyleDef>
): { headingLevel: 1 | 2 | 3 | 4 | null; isQuote: boolean; align?: 'left' | 'center' | 'right' | 'justify' } {
  // Direct outlineLvl on paragraph takes highest precedence
  const directOutline = pPr.match(/<w:outlineLvl\b[^>]*w:val="(\d+)"/i);
  let headingLevel: 1 | 2 | 3 | 4 | null = directOutline
    ? (Math.min(4, Math.max(1, Number(directOutline[1]) + 1)) as 1 | 2 | 3 | 4)
    : null;
  let isQuote = isQuoteStyleName(styleVal);
  let align: 'left' | 'center' | 'right' | 'justify' | undefined;

  if (!headingLevel && styleVal) {
    headingLevel = detectHeadingLevelFromName(styleVal);
  }

  // Walk styles.xml inheritance chain (basedOn)
  if (stylesMap && styleVal) {
    const visited = new Set<string>();
    let curKey: string | undefined = styleVal.toLowerCase();
    while (curKey && !visited.has(curKey)) {
      visited.add(curKey);
      const def: DocxStyleDef | undefined = stylesMap[curKey];
      if (!def) break;
      if (!headingLevel) {
        if (typeof def.outlineLevel === 'number' && def.outlineLevel >= 0 && def.outlineLevel <= 8) {
          headingLevel = Math.min(4, def.outlineLevel + 1) as 1 | 2 | 3 | 4;
        } else {
          headingLevel = detectHeadingLevelFromName(def.name) || detectHeadingLevelFromName(def.id);
        }
      }
      if (def.isQuote) isQuote = true;
      if (!align && def.align) align = def.align;
      curKey = def.basedOn;
    }
  }

  return { headingLevel, isQuote, align };
}

function extractDocxRunPieces(
  rInnerRaw: string,
  ctx: DocxParseContext,
  outImages: string[],
  outPageBreaks: { hasBreak: boolean }
): StyledInlinePiece[] {
  // Strip <mc:Fallback> inside <mc:AlternateContent> so drawings aren't duplicated
  const rInner = rInnerRaw.replace(/<mc:Fallback\b[^>]*>[\s\S]*?<\/mc:Fallback>/gi, '');
  const pieces: StyledInlinePiece[] = [];

  // 1. Extract embedded images inside this run (a:blip r:embed or legacy v:imagedata r:id)
  if (ctx.relsMap) {
    const imgIds = new Set<string>();
    const blipRegex = /<a:blip\b[^>]*r:embed="([^"]+)"/gi;
    let bm: RegExpExecArray | null;
    while ((bm = blipRegex.exec(rInner)) !== null) imgIds.add(bm[1]);
    const vmlRegex = /<v:imagedata\b[^>]*r:id="([^"]+)"/gi;
    let vm: RegExpExecArray | null;
    while ((vm = vmlRegex.exec(rInner)) !== null) imgIds.add(vm[1]);

    // Extract optional alt text from wp:docPr descr/name
    const docPrMatch = rInner.match(/<wp:docPr\b[^>]*?(?:descr="([^"]*)"|name="([^"]*)")/i);
    const rawAlt = decodeXmlEntities(docPrMatch?.[1] || docPrMatch?.[2] || '')
      .replace(/[\[\]]/g, '')
      .trim();
    const alt = /^Picture\s*\d*$|^Image\s*\d*$/i.test(rawAlt) ? '' : rawAlt;

    for (const rId of imgIds) {
      const src = ctx.relsMap[rId];
      if (src) {
        outImages.push(`![${alt}](${src})`);
      }
    }
  }

  // 2. Parse run properties (<w:rPr>)
  const rPrMatch = rInner.match(/<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/i);
  const rPr = rPrMatch ? rPrMatch[1] : '';

  const style: InlineStyleState = {};
  if (/<w:b\b(?![^>]*w:val="(?:false|0)")/i.test(rPr)) style.bold = true;
  if (/<w:i\b(?![^>]*w:val="(?:false|0)")/i.test(rPr)) style.italic = true;
  if (/<w:u\b(?![^>]*w:val="(?:none|false|0)")/i.test(rPr)) style.underline = true;
  if (/<w:dstrike\b(?![^>]*w:val="(?:false|0)")/i.test(rPr)) style.doubleStrike = true;
  else if (/<w:strike\b(?![^>]*w:val="(?:false|0)")/i.test(rPr)) style.strike = true;

  const vertMatch = rPr.match(/<w:vertAlign\b[^>]*w:val="(superscript|subscript)"/i);
  if (vertMatch?.[1]?.toLowerCase() === 'superscript') style.sup = true;
  else if (vertMatch?.[1]?.toLowerCase() === 'subscript') style.sub = true;

  const colorMatch = rPr.match(/<w:color\b[^>]*w:val="([0-9a-fA-F]{6})"/i);
  if (colorMatch) style.color = colorMatch[1].toLowerCase();

  const highlightMatch = rPr.match(/<w:highlight\b[^>]*w:val="([^"]+)"/i);
  const shdMatch = rPr.match(/<w:shd\b[^>]*w:fill="([0-9a-fA-F]{6})"/i);
  if (highlightMatch && highlightMatch[1].toLowerCase() !== 'none') {
    style.highlight = DOCX_HIGHLIGHT_MAP[highlightMatch[1].toLowerCase()] || '#fef08a';
  } else if (shdMatch && shdMatch[1].toLowerCase() !== 'ffffff' && shdMatch[1].toLowerCase() !== 'auto') {
    style.highlight = `#${shdMatch[1].toLowerCase()}`;
  }

  const fontMatch = rPr.match(/<w:rFonts\b[^>]*w:(?:ascii|hAnsi|cs)="([^"]+)"/i);
  if (fontMatch?.[1]) style.fontFamily = fontMatch[1];

  // 3. Extract text, tabs, line breaks, page breaks, and footnote/endnote references in order
  const tokenRegex =
    /<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/?>|<w:br\b([^>]*)\/?>|<w:cr\b[^>]*\/?>|<w:footnoteReference\b[^>]*w:id="([^"]+)"[^>]*\/?>|<w:endnoteReference\b[^>]*w:id="([^"]+)"[^>]*\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = tokenRegex.exec(rInner)) !== null) {
    const full = m[0];
    if (/^<w:tab/i.test(full)) {
      pieces.push({ kind: 'text', text: '    ', style });
    } else if (/^<w:br/i.test(full)) {
      if (/w:type="page"/i.test(m[2] || '')) {
        outPageBreaks.hasBreak = true;
      } else {
        pieces.push({ kind: 'text', text: '\n', style });
      }
    } else if (/^<w:cr/i.test(full)) {
      pieces.push({ kind: 'text', text: '\n', style });
    } else if (m[3] !== undefined) {
      const fnId = m[3];
      const fnText = ctx.footnotes?.[fnId];
      if (fnText && ctx.usedFootnotes) {
        const num = ctx.usedFootnotes.length + 1;
        ctx.usedFootnotes.push({ id: String(num), text: fnText });
        pieces.push({ kind: 'raw', text: `<sup>[${num}]</sup>` });
      }
    } else if (m[4] !== undefined) {
      const enId = m[4];
      const enText = ctx.endnotes?.[enId];
      if (enText && ctx.usedFootnotes) {
        const num = ctx.usedFootnotes.length + 1;
        ctx.usedFootnotes.push({ id: String(num), text: enText });
        pieces.push({ kind: 'raw', text: `<sup>[${num}]</sup>` });
      }
    } else {
      const decoded = decodeXmlEntities(m[1] || '');
      if (decoded) pieces.push({ kind: 'text', text: decoded, style });
    }
  }

  return pieces;
}

function parseDocxParagraphXml(pInnerRaw: string, ctx: DocxParseContext, insideTable = false): string {
  // Remove tracked deletions (<w:del>) so deleted revisions don't pollute text
  const pInner = pInnerRaw.replace(/<w:del\b[^>]*>[\s\S]*?<\/w:del>/gi, '');

  const pPrMatch = pInner.match(/<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/i);
  const pPr = pPrMatch ? pPrMatch[1] : '';
  const styleMatch = pPr.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/i);
  const styleVal = styleMatch?.[1] || '';

  const { headingLevel, isQuote, align: styleAlign } = resolveDocxHeadingAndQuote(
    styleVal,
    pPr,
    ctx.stylesMap
  );

  // Detect list item (ordered vs unordered + nesting level)
  const numPrMatch = pPr.match(/<w:numPr\b[^>]*>([\s\S]*?)<\/w:numPr>/i);
  let listKind: 'ordered' | 'unordered' | null = null;
  let listLevel = 0;
  if (numPrMatch) {
    const ilvlMatch = numPrMatch[1].match(/<w:ilvl\b[^>]*w:val="(\d+)"/i);
    const numIdMatch = numPrMatch[1].match(/<w:numId\b[^>]*w:val="(\d+)"/i);
    listLevel = Number(ilvlMatch?.[1] || 0);
    const numId = numIdMatch?.[1] || '';
    if (numId && numId !== '0') {
      listKind = ctx.numbering?.byNumId[numId]?.[listLevel] || 'unordered';
    }
  }

  const jcMatch = pPr.match(/<w:jc\b[^>]*w:val="([^"]+)"/i);
  const jcVal = (jcMatch?.[1] || '').toLowerCase();
  const align: 'left' | 'center' | 'right' | 'justify' | undefined =
    jcVal === 'center'
      ? 'center'
      : jcVal === 'right' || jcVal === 'end'
      ? 'right'
      : jcVal === 'both' || jcVal === 'distribute'
      ? 'justify'
      : styleAlign;

  // Walk child elements (<w:hyperlink>, <w:r>, <w:ins>) in exact document order
  const bodyWithoutPPr = pInner.replace(/<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>/i, '');
  const childNodes = scanTopLevelXmlBlocks(bodyWithoutPPr, ['w:hyperlink', 'w:r', 'w:ins', 'w:fldSimple']);

  const pieces: StyledInlinePiece[] = [];
  const images: string[] = [];
  const pageBreaks = { hasBreak: false };

  for (const child of childNodes) {
    const tagLower = child.tag.toLowerCase();
    if (tagLower === 'w:r') {
      pieces.push(...extractDocxRunPieces(child.inner, ctx, images, pageBreaks));
    } else if (tagLower === 'w:hyperlink') {
      const rIdMatch = child.attrs.match(/r:id="([^"]+)"/i);
      const rawUrl = rIdMatch && ctx.hyperlinkMap ? ctx.hyperlinkMap[rIdMatch[1]] : '';
      const safeUrl = rawUrl ? sanitizeHref(rawUrl) : null;
      const linkPieces: StyledInlinePiece[] = [];
      for (const rNode of scanTopLevelXmlBlocks(child.inner, ['w:r'])) {
        linkPieces.push(...extractDocxRunPieces(rNode.inner, ctx, images, pageBreaks));
      }
      const linkLabel = serializeStyledPieces(linkPieces, true).trim();
      if (linkLabel && safeUrl) {
        pieces.push({ kind: 'raw', text: `[${linkLabel}](${safeUrl})` });
      } else if (linkLabel) {
        pieces.push({ kind: 'raw', text: linkLabel });
      }
    } else if (tagLower === 'w:ins' || tagLower === 'w:fldsimple') {
      for (const rNode of scanTopLevelXmlBlocks(child.inner, ['w:r'])) {
        pieces.push(...extractDocxRunPieces(rNode.inner, ctx, images, pageBreaks));
      }
    }
  }

  let line = serializeStyledPieces(pieces).trim();

  // Fallback if text wasn't inside standard <w:r>
  if (!line && images.length === 0) {
    const rawTexts: string[] = [];
    const tRegex = /<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/gi;
    let tm: RegExpExecArray | null;
    while ((tm = tRegex.exec(bodyWithoutPPr)) !== null) {
      rawTexts.push(decodeXmlEntities(tm[1] || ''));
    }
    line = rawTexts.join('').trim();
  }

  // Fallback image check outside <w:r>
  if (images.length === 0 && ctx.relsMap) {
    const cleaned = bodyWithoutPPr.replace(/<mc:Fallback\b[^>]*>[\s\S]*?<\/mc:Fallback>/gi, '');
    const blipMatch = cleaned.match(/r:embed="([^"]+)"/i);
    if (blipMatch && ctx.relsMap[blipMatch[1]]) {
      images.push(`![](${ctx.relsMap[blipMatch[1]]})`);
    }
  }

  const outBlocks: string[] = [];
  if (pageBreaks.hasBreak && !insideTable) {
    outBlocks.push('<!-- pagebreak -->');
  }

  if (line) {
    if (headingLevel && !insideTable) {
      outBlocks.push(`${'#'.repeat(headingLevel)} ${stripRedundantHeadingFormatting(line)}`);
    } else if (isQuote && !insideTable) {
      outBlocks.push(`> ${line}`);
    } else if (listKind && !insideTable) {
      const indent = listLevel > 0 ? '  '.repeat(Math.min(3, listLevel)) : '';
      const marker = listKind === 'ordered' ? '1.' : '-';
      outBlocks.push(`${indent}${marker} ${line}`);
    } else if (align && !insideTable && align !== 'left') {
      outBlocks.push(`<p data-vz-align="${align}" style="text-align:${align}">${line}</p>`);
    } else {
      outBlocks.push(line);
    }
  }

  if (images.length > 0) {
    outBlocks.push(...images);
  }

  return outBlocks.join('\n\n');
}

function parseDocxTableXml(tblInner: string, ctx: DocxParseContext): string {
  const rows: string[][] = [];
  const trBlocks = scanTopLevelXmlBlocks(tblInner, ['w:tr']);

  for (const tr of trBlocks) {
    const rowCells: string[] = [];
    const tcBlocks = scanTopLevelXmlBlocks(tr.inner, ['w:tc']);
    for (const tc of tcBlocks) {
      const cellParts: string[] = [];
      const cellChildren = scanTopLevelXmlBlocks(tc.inner, ['w:p', 'w:tbl']);
      for (const child of cellChildren) {
        if (child.tag.toLowerCase() === 'w:p') {
          const pText = parseDocxParagraphXml(child.inner, ctx, true)
            .replace(/\r?\n+/g, ' <br> ')
            .trim();
          if (pText) cellParts.push(pText);
        } else {
          // Nested table inside cell: flatten cleanly into cell text
          const nestedText = stripXmlTags(child.inner).replace(/\s+/g, ' ').trim();
          if (nestedText) cellParts.push(nestedText);
        }
      }
      rowCells.push(cellParts.join(' <br> ').replace(/\|/g, '\\|') || ' ');
    }
    if (rowCells.length > 0) rows.push(rowCells);
  }

  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length));
  const normalizeRow = (r: string[]) =>
    Array.from({ length: colCount }, (_, idx) => r[idx] ?? ' ');
  const header = normalizeRow(rows[0]);
  const body = rows.slice(1).map(normalizeRow);
  return [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => ':---').join(' | ')} |`,
    ...body.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');
}

export function parseWordDocxXmlToMarkdown(
  documentXml: string,
  fallbackTitle = 'Dokumen Word',
  relsMap?: Record<string, string>,
  extraCtx?: Omit<DocxParseContext, 'relsMap'>
): string {
  const ctx: DocxParseContext = {
    relsMap,
    hyperlinkMap: extraCtx?.hyperlinkMap,
    stylesMap: extraCtx?.stylesMap,
    numbering: extraCtx?.numbering,
    footnotes: extraCtx?.footnotes,
    endnotes: extraCtx?.endnotes,
    usedFootnotes: [],
  };

  const bodyMatch = /<w:body\b[^>]*>([\s\S]*?)<\/w:body>/i.exec(documentXml);
  const bodyXml = bodyMatch ? bodyMatch[1] : documentXml;

  const blocks: string[] = [];
  const walkBodyBlocks = (xmlFragment: string) => {
    const topNodes = scanTopLevelXmlBlocks(xmlFragment, ['w:tbl', 'w:p', 'w:sdt']);
    for (const node of topNodes) {
      const tag = node.tag.toLowerCase();
      if (tag === 'w:tbl') {
        const tblMd = parseDocxTableXml(node.inner, ctx);
        if (tblMd) blocks.push(tblMd);
      } else if (tag === 'w:p') {
        const pMd = parseDocxParagraphXml(node.inner, ctx, false);
        if (pMd) blocks.push(pMd);
      } else if (tag === 'w:sdt') {
        const sdtContent = /<w:sdtContent\b[^>]*>([\s\S]*?)<\/w:sdtContent>/i.exec(node.inner);
        if (sdtContent) walkBodyBlocks(sdtContent[1]);
      }
    }
  };

  walkBodyBlocks(bodyXml);

  if (ctx.usedFootnotes && ctx.usedFootnotes.length > 0) {
    blocks.push('---');
    blocks.push('### Catatan Kaki');
    for (const fn of ctx.usedFootnotes) {
      blocks.push(`${fn.id}. ${fn.text}`);
    }
  }

  if (blocks.length === 0) {
    const fallback = stripXmlTags(documentXml);
    return fallback ? `# ${fallbackTitle}\n\n${fallback}` : `# ${fallbackTitle}\n`;
  }

  // Keep consecutive list items tight (`\n`) while separating paragraphs/headings/tables (`\n\n`)
  return joinMarkdownBlocksCleanly(blocks);
}

// ============================================================================
// 2. OpenDocument Text (.odt / .fodt — LibreOffice Writer & Google Docs ODT Export)
// ============================================================================
export interface OdtStyleDef {
  name: string;
  family: 'paragraph' | 'text' | 'other';
  parentName?: string;
  displayName?: string;
  outlineLevel?: number;
  align?: 'left' | 'center' | 'right' | 'justify';
  inline: InlineStyleState;
  fontSizePt?: number;
}

export interface OdtParsedStyles {
  paragraphs: Record<string, OdtStyleDef>;
  texts: Record<string, OdtStyleDef>;
  /** listStyleName -> (level 1-based -> 'ordered' | 'unordered') */
  lists: Record<string, Record<number, 'ordered' | 'unordered'>>;
}

export interface OdtParseContext {
  styles: OdtParsedStyles;
  imageMap?: Record<string, string>;
  footnotes: Array<{ id: string; text: string }>;
}

function parseOdtInlinePropsFromTag(textPropsXml: string): { inline: InlineStyleState; fontSizePt?: number } {
  const inline: InlineStyleState = {};
  if (!textPropsXml) return { inline };

  if (/fo:font-weight="(?:bold|[6-9]00)"/i.test(textPropsXml)) inline.bold = true;
  if (/fo:font-style="(?:italic|oblique)"/i.test(textPropsXml)) inline.italic = true;
  if (
    /style:text-underline-style="(?!none)[^"]+"/i.test(textPropsXml) ||
    /style:text-underline-type="(?!none)[^"]+"/i.test(textPropsXml)
  ) {
    inline.underline = true;
  }
  if (/style:text-line-through-type="double"/i.test(textPropsXml)) {
    inline.doubleStrike = true;
  } else if (/style:text-line-through-style="(?!none)[^"]+"/i.test(textPropsXml)) {
    inline.strike = true;
  }

  const textPos = textPropsXml.match(/style:text-position="([^"]+)"/i)?.[1]?.toLowerCase() || '';
  if (textPos.startsWith('super')) inline.sup = true;
  else if (textPos.startsWith('sub')) inline.sub = true;

  const colorMatch = textPropsXml.match(/fo:color="#([0-9a-fA-F]{6})"/i);
  if (colorMatch) inline.color = colorMatch[1].toLowerCase();

  const bgMatch = textPropsXml.match(/fo:background-color="(#[0-9a-fA-F]{6})"/i);
  if (bgMatch && bgMatch[1].toLowerCase() !== '#ffffff') {
    inline.highlight = bgMatch[1].toLowerCase();
  }

  const fontMatch =
    textPropsXml.match(/style:font-name="([^"]+)"/i) ||
    textPropsXml.match(/fo:font-family="([^"]+)"/i);
  if (fontMatch?.[1]) {
    inline.fontFamily = decodeXmlEntities(fontMatch[1]).replace(/['"]/g, '');
  }

  const fsMatch = textPropsXml.match(/fo:font-size="([\d.]+)pt"/i);
  const fontSizePt = fsMatch ? Number(fsMatch[1]) : undefined;

  return { inline, fontSizePt };
}

export function parseOdtStylesXml(...xmlDocs: string[]): OdtParsedStyles {
  const paragraphs: Record<string, OdtStyleDef> = {};
  const texts: Record<string, OdtStyleDef> = {};
  const lists: Record<string, Record<number, 'ordered' | 'unordered'>> = {};

  for (const xml of xmlDocs) {
    if (!xml) continue;

    // 1. Paragraph & Text styles
    const styleBlocks = scanTopLevelXmlBlocks(xml, ['style:style']);
    for (const sb of styleBlocks) {
      const name = sb.attrs.match(/style:name="([^"]+)"/i)?.[1];
      if (!name) continue;
      const familyRaw = (sb.attrs.match(/style:family="([^"]+)"/i)?.[1] || '').toLowerCase();
      const family: OdtStyleDef['family'] =
        familyRaw === 'paragraph' ? 'paragraph' : familyRaw === 'text' ? 'text' : 'other';
      const parentName = sb.attrs.match(/style:parent-style-name="([^"]+)"/i)?.[1];
      const displayName = sb.attrs.match(/style:display-name="([^"]+)"/i)?.[1];
      const outlineMatch = sb.attrs.match(/style:default-outline-level="(\d+)"/i);

      const pProps = sb.inner.match(/<style:paragraph-properties\b([^>]*)/i)?.[1] || '';
      const tProps = sb.inner.match(/<style:text-properties\b([^>]*)/i)?.[1] || '';

      const alignRaw = (pProps.match(/fo:text-align="([^"]+)"/i)?.[1] || '').toLowerCase();
      const align: OdtStyleDef['align'] =
        alignRaw === 'center'
          ? 'center'
          : alignRaw === 'right' || alignRaw === 'end'
          ? 'right'
          : alignRaw === 'justify'
          ? 'justify'
          : undefined;

      const { inline, fontSizePt } = parseOdtInlinePropsFromTag(tProps);
      const def: OdtStyleDef = {
        name,
        family,
        parentName,
        displayName,
        outlineLevel: outlineMatch ? Number(outlineMatch[1]) : undefined,
        align,
        inline,
        fontSizePt,
      };

      if (family === 'paragraph') paragraphs[name] = def;
      else if (family === 'text') texts[name] = def;
    }

    // 2. List styles (<text:list-style>)
    const listBlocks = scanTopLevelXmlBlocks(xml, ['text:list-style']);
    for (const lb of listBlocks) {
      const name = lb.attrs.match(/style:name="([^"]+)"/i)?.[1];
      if (!name) continue;
      const levels: Record<number, 'ordered' | 'unordered'> = {};
      const lvlRe = /<text:list-level-style-(number|bullet)\b([^>]*)/gi;
      let lm: RegExpExecArray | null;
      while ((lm = lvlRe.exec(lb.inner)) !== null) {
        const kind = lm[1].toLowerCase() === 'number' ? 'ordered' : 'unordered';
        const lvlNum = Number(lm[2].match(/text:level="(\d+)"/i)?.[1] || 1);
        levels[lvlNum] = kind;
      }
      lists[name] = levels;
    }
  }

  return { paragraphs, texts, lists };
}

function resolveOdtParagraphMeta(
  styleName: string,
  styles: OdtParsedStyles
): {
  headingLevel: 1 | 2 | 3 | 4 | null;
  isQuote: boolean;
  align?: 'left' | 'center' | 'right' | 'justify';
  inheritedInline: InlineStyleState;
} {
  let headingLevel: 1 | 2 | 3 | 4 | null = detectHeadingLevelFromName(styleName);
  let isQuote = isQuoteStyleName(styleName);
  let align: 'left' | 'center' | 'right' | 'justify' | undefined;
  const chain: OdtStyleDef[] = [];

  const visited = new Set<string>();
  let cur: string | undefined = styleName;
  while (cur && !visited.has(cur)) {
    visited.add(cur);
    const def: OdtStyleDef | undefined = styles.paragraphs[cur];
    if (!def) {
      if (!headingLevel) headingLevel = detectHeadingLevelFromName(cur);
      if (isQuoteStyleName(cur)) isQuote = true;
      break;
    }
    chain.push(def);
    if (!headingLevel) {
      if (typeof def.outlineLevel === 'number' && def.outlineLevel >= 1) {
        headingLevel = Math.min(4, def.outlineLevel) as 1 | 2 | 3 | 4;
      } else {
        headingLevel =
          detectHeadingLevelFromName(def.name) ||
          detectHeadingLevelFromName(def.displayName || '') ||
          detectHeadingLevelFromName(def.parentName || '');
      }
    }
    if (isQuoteStyleName(def.name) || isQuoteStyleName(def.displayName || '') || isQuoteStyleName(def.parentName || '')) {
      isQuote = true;
    }
    if (!align && def.align) align = def.align;
    cur = def.parentName;
  }

  // Merge inherited paragraph text properties root -> child
  const inheritedInline: InlineStyleState = {};
  for (let i = chain.length - 1; i >= 0; i--) {
    Object.assign(inheritedInline, chain[i].inline);
  }

  return { headingLevel, isQuote, align, inheritedInline };
}

function resolveOdtTextStyle(
  styleName: string,
  base: InlineStyleState,
  styles: OdtParsedStyles
): InlineStyleState {
  const merged: InlineStyleState = { ...base };
  const chain: OdtStyleDef[] = [];
  const visited = new Set<string>();
  let cur: string | undefined = styleName;
  while (cur && !visited.has(cur)) {
    visited.add(cur);
    const def: OdtStyleDef | undefined = styles.texts[cur];
    if (!def) break;
    chain.push(def);
    cur = def.parentName;
  }
  for (let i = chain.length - 1; i >= 0; i--) {
    Object.assign(merged, chain[i].inline);
  }
  return merged;
}

function parseOdtInlineXml(
  xml: string,
  baseStyle: InlineStyleState,
  ctx: OdtParseContext,
  outImages: string[]
): StyledInlinePiece[] {
  const pieces: StyledInlinePiece[] = [];
  const tagRe =
    /<(text:span|text:a|text:s|text:tab|text:line-break|text:note|draw:frame|draw:image)\b([^>]*?)(\/)?>/gi;

  let pos = 0;
  while (pos < xml.length) {
    tagRe.lastIndex = pos;
    const m = tagRe.exec(xml);
    if (!m) {
      const tail = decodeXmlEntities(xml.slice(pos).replace(/<[^>]+>/g, ''));
      if (tail) pieces.push({ kind: 'text', text: tail, style: baseStyle });
      break;
    }

    if (m.index > pos) {
      const plain = decodeXmlEntities(xml.slice(pos, m.index).replace(/<[^>]+>/g, ''));
      if (plain) pieces.push({ kind: 'text', text: plain, style: baseStyle });
    }

    const tag = m[1].toLowerCase();
    const attrs = m[2] || '';
    const selfClosing = Boolean(m[3]);

    if (tag === 'text:s') {
      const count = Math.min(32, Math.max(1, Number(attrs.match(/text:c="(\d+)"/i)?.[1] || 1)));
      pieces.push({ kind: 'text', text: ' '.repeat(count), style: baseStyle });
      pos = tagRe.lastIndex;
      continue;
    }
    if (tag === 'text:tab') {
      pieces.push({ kind: 'text', text: '    ', style: baseStyle });
      pos = tagRe.lastIndex;
      continue;
    }
    if (tag === 'text:line-break') {
      pieces.push({ kind: 'text', text: '\n', style: baseStyle });
      pos = tagRe.lastIndex;
      continue;
    }
    if (tag === 'draw:image') {
      const href = (attrs.match(/xlink:href="([^"]+)"/i)?.[1] || '').replace(/^\.\//, '');
      const resolved = ctx.imageMap?.[href] || ctx.imageMap?.[`/${href}`];
      if (resolved) outImages.push(`![](${resolved})`);
      pos = tagRe.lastIndex;
      continue;
    }

    // Find matching closing tag for paired elements
    let inner = '';
    let nextPos = tagRe.lastIndex;
    if (!selfClosing) {
      const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const stepRe = new RegExp(`<(\\/)?${escaped}\\b([^>]*?)(\\/)?>`, 'gi');
      stepRe.lastIndex = tagRe.lastIndex;
      let depth = 1;
      let endIdx = xml.length;
      let sm: RegExpExecArray | null;
      while ((sm = stepRe.exec(xml)) !== null) {
        if (sm[1]) {
          depth -= 1;
          if (depth === 0) {
            endIdx = sm.index;
            nextPos = stepRe.lastIndex;
            break;
          }
        } else if (!sm[3]) {
          depth += 1;
        }
      }
      inner = xml.slice(tagRe.lastIndex, endIdx);
    }

    if (tag === 'text:span') {
      const styleName = attrs.match(/text:style-name="([^"]+)"/i)?.[1] || '';
      const nextStyle = resolveOdtTextStyle(styleName, baseStyle, ctx.styles);
      pieces.push(...parseOdtInlineXml(inner, nextStyle, ctx, outImages));
    } else if (tag === 'text:a') {
      const rawHref = decodeXmlEntities(attrs.match(/xlink:href="([^"]+)"/i)?.[1] || '');
      const safeUrl = sanitizeHref(rawHref);
      const linkPieces = parseOdtInlineXml(inner, baseStyle, ctx, outImages);
      const label = serializeStyledPieces(linkPieces, true).trim();
      if (label && safeUrl) {
        pieces.push({ kind: 'raw', text: `[${label}](${safeUrl})` });
      } else if (label) {
        pieces.push({ kind: 'raw', text: label });
      }
    } else if (tag === 'draw:frame') {
      const frameName = decodeXmlEntities(attrs.match(/draw:name="([^"]+)"/i)?.[1] || '')
        .replace(/[\[\]]/g, '')
        .trim();
      const alt = /^image\d*\.(?:png|jpe?g|gif|webp)$|^Picture\s*\d*$|^Graphics\d*$/i.test(frameName)
        ? ''
        : frameName;
      const imgMatch = inner.match(/<draw:image\b[^>]*xlink:href="([^"]+)"/i);
      if (imgMatch && ctx.imageMap) {
        const href = imgMatch[1].replace(/^\.\//, '');
        const resolved = ctx.imageMap[href] || ctx.imageMap[`/${href}`];
        if (resolved) outImages.push(`![${alt}](${resolved})`);
      } else {
        // Text box frame
        const tbText = stripXmlTags(inner);
        if (tbText) pieces.push({ kind: 'text', text: tbText, style: baseStyle });
      }
    } else if (tag === 'text:note') {
      const bodyMatch = inner.match(/<text:note-body\b[^>]*>([\s\S]*?)<\/text:note-body>/i);
      const fnText = bodyMatch ? stripXmlTags(bodyMatch[1]).replace(/\s+/g, ' ').trim() : '';
      if (fnText) {
        const num = ctx.footnotes.length + 1;
        ctx.footnotes.push({ id: String(num), text: fnText });
        pieces.push({ kind: 'raw', text: `<sup>[${num}]</sup>` });
      }
    }

    pos = nextPos;
  }

  return pieces;
}

function parseOdtParagraphOrHeading(
  tag: string,
  attrs: string,
  inner: string,
  ctx: OdtParseContext,
  insideTable = false
): string {
  const styleName = attrs.match(/text:style-name="([^"]+)"/i)?.[1] || '';
  const meta = resolveOdtParagraphMeta(styleName, ctx.styles);

  let headingLevel: 1 | 2 | 3 | 4 | null = meta.headingLevel;
  if (tag === 'text:h') {
    const lvlMatch = attrs.match(/text:outline-level="(\d+)"/i);
    headingLevel = Math.min(4, Math.max(1, Number(lvlMatch?.[1] || 1))) as 1 | 2 | 3 | 4;
  }

  // Don't carry heading bold/size as redundant inline span inside `# Heading`
  const baseStyle: InlineStyleState = headingLevel
    ? { ...meta.inheritedInline, bold: false }
    : meta.inheritedInline;

  const images: string[] = [];
  const pieces = parseOdtInlineXml(inner, baseStyle, ctx, images);
  const line = serializeStyledPieces(pieces).trim();

  const out: string[] = [];
  if (line) {
    if (headingLevel && !insideTable) {
      out.push(`${'#'.repeat(headingLevel)} ${stripRedundantHeadingFormatting(line)}`);
    } else if (meta.isQuote && !insideTable) {
      out.push(`> ${line}`);
    } else if (meta.align && meta.align !== 'left' && !insideTable) {
      out.push(`<p data-vz-align="${meta.align}" style="text-align:${meta.align}">${line}</p>`);
    } else {
      out.push(line);
    }
  }
  if (images.length > 0) {
    out.push(...images);
  }
  return out.join('\n\n');
}

function parseOdtTableBlock(tblInner: string, ctx: OdtParseContext): string {
  // Unwrap <table:table-header-rows> transparently so header rows stay in exact order
  const flattened = tblInner.replace(/<\/?table:table-header-rows\b[^>]*>/gi, '');
  const trBlocks = scanTopLevelXmlBlocks(flattened, ['table:table-row']);
  const rows: string[][] = [];

  for (const tr of trBlocks) {
    const rowCells: string[] = [];
    const cellBlocks = scanTopLevelXmlBlocks(tr.inner, ['table:table-cell']);
    for (const cell of cellBlocks) {
      const repeat = Math.min(
        12,
        Math.max(1, Number(cell.attrs.match(/table:number-columns-repeated="(\d+)"/i)?.[1] || 1))
      );
      const cellParts: string[] = [];
      for (const p of scanTopLevelXmlBlocks(cell.inner, ['text:p', 'text:h'])) {
        const rendered = parseOdtParagraphOrHeading(p.tag.toLowerCase(), p.attrs, p.inner, ctx, true)
          .replace(/\r?\n+/g, ' <br> ')
          .trim();
        if (rendered) cellParts.push(rendered);
      }
      const cellText = cellParts.join(' <br> ').replace(/\|/g, '\\|') || ' ';
      for (let k = 0; k < repeat; k++) {
        rowCells.push(cellText);
      }
    }
    if (rowCells.length > 0) rows.push(rowCells);
  }

  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length));
  const pad = (r: string[]) => Array.from({ length: colCount }, (_, i) => r[i] ?? ' ');
  const header = pad(rows[0]);
  const body = rows.slice(1).map(pad);
  return [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => ':---').join(' | ')} |`,
    ...body.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');
}

function parseOdtListBlock(
  listAttrs: string,
  listInner: string,
  ctx: OdtParseContext,
  depth = 0,
  inheritedStyleName = ''
): string[] {
  const styleName = listAttrs.match(/text:style-name="([^"]+)"/i)?.[1] || inheritedStyleName;
  const levelKey = depth + 1;
  const kind = ctx.styles.lists[styleName]?.[levelKey] || 'unordered';
  const marker = kind === 'ordered' ? '1.' : '-';
  const indent = depth > 0 ? '  '.repeat(Math.min(3, depth)) : '';

  const lines: string[] = [];
  const items = scanTopLevelXmlBlocks(listInner, ['text:list-item', 'text:list-header']);
  for (const item of items) {
    const children = scanTopLevelXmlBlocks(item.inner, ['text:p', 'text:h', 'text:list']);
    for (const child of children) {
      const tag = child.tag.toLowerCase();
      if (tag === 'text:list') {
        lines.push(...parseOdtListBlock(child.attrs, child.inner, ctx, depth + 1, styleName));
      } else {
        const rendered = parseOdtParagraphOrHeading(tag, child.attrs, child.inner, ctx, true).trim();
        if (rendered) {
          const parts = rendered.split(/\n{2,}/);
          const textParts: string[] = [];
          const imgParts: string[] = [];
          for (const part of parts) {
            const p = part.trim();
            if (!p) continue;
            if (/^!\[[^\]]*\]\([^)]+\)$/.test(p)) {
              imgParts.push(p);
            } else {
              textParts.push(p.replace(/\n+/g, ' '));
            }
          }
          if (textParts.length > 0) {
            lines.push(`${indent}${marker} ${textParts.join(' ')}`);
          }
          for (const img of imgParts) {
            lines.push(`\n${img}\n`);
          }
        }
      }
    }
  }
  return lines;
}

function joinMarkdownBlocksCleanly(blocks: string[]): string {
  const out: string[] = [];
  const isListLine = (s: string) => /^\s*(?:[-*+]|\d+\.)\s+/.test(s) && !s.includes('\n');
  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;
    if (out.length > 0 && isListLine(out[out.length - 1]) && isListLine(trimmed)) {
      out[out.length - 1] = `${out[out.length - 1]}\n${trimmed}`;
    } else {
      out.push(trimmed);
    }
  }
  return out.join('\n\n');
}

export function parseOdtXmlToMarkdown(
  contentXml: string,
  fallbackTitle = 'Dokumen OpenDocument',
  stylesXml = '',
  imageMap?: Record<string, string>
): string {
  const styles = parseOdtStylesXml(stylesXml, contentXml);
  const ctx: OdtParseContext = {
    styles,
    imageMap,
    footnotes: [],
  };

  const officeTextMatch = /<office:text\b[^>]*>([\s\S]*?)<\/office:text>/i.exec(contentXml);
  const bodyXml = officeTextMatch ? officeTextMatch[1] : contentXml;

  const blocks: string[] = [];
  const walkOdtBlocks = (xmlFragment: string) => {
    const topNodes = scanTopLevelXmlBlocks(xmlFragment, [
      'table:table',
      'text:list',
      'text:h',
      'text:p',
      'text:section',
      'draw:frame',
    ]);
    for (const node of topNodes) {
      const tag = node.tag.toLowerCase();
      if (tag === 'table:table') {
        const tblMd = parseOdtTableBlock(node.inner, ctx);
        if (tblMd) blocks.push(tblMd);
      } else if (tag === 'text:list') {
        const listLines = parseOdtListBlock(node.attrs, node.inner, ctx, 0);
        if (listLines.length > 0) blocks.push(...listLines);
      } else if (tag === 'text:section') {
        walkOdtBlocks(node.inner);
      } else if (tag === 'draw:frame') {
        const imgMatch = node.inner.match(/<draw:image\b[^>]*xlink:href="([^"]+)"/i);
        if (imgMatch && ctx.imageMap) {
          const href = imgMatch[1].replace(/^\.\//, '');
          const resolved = ctx.imageMap[href] || ctx.imageMap[`/${href}`];
          if (resolved) blocks.push(`![](${resolved})`);
        }
      } else {
        const rendered = parseOdtParagraphOrHeading(tag, node.attrs, node.inner, ctx, false);
        if (rendered) blocks.push(rendered);
      }
    }
  };

  walkOdtBlocks(bodyXml);

  if (ctx.footnotes.length > 0) {
    blocks.push('---');
    blocks.push('### Catatan Kaki');
    for (const fn of ctx.footnotes) {
      blocks.push(`${fn.id}. ${fn.text}`);
    }
  }

  if (blocks.length === 0) {
    const raw = stripXmlTags(contentXml);
    return raw ? `# ${fallbackTitle}\n\n${raw}` : `# ${fallbackTitle}\n`;
  }

  return joinMarkdownBlocksCleanly(blocks);
}

// ============================================================================
// 3. Helper: Extract & Optimize Images from OpenXML / ODF ZIP Archives
// ============================================================================
async function extractZipImagesByPath(
  zip: JSZip,
  paths: Array<{ key: string; zipPath: string }>,
  options?: OfficeConvertOptions
): Promise<{ map: Record<string, string>; uploadedCount: number }> {
  const map: Record<string, string> = {};
  const cacheByZipPath = new Map<string, string>();
  let uploadedCount = 0;

  for (const item of paths) {
    const normalized = item.zipPath.replace(/^\/+/, '');
    if (cacheByZipPath.has(normalized)) {
      map[item.key] = cacheByZipPath.get(normalized)!;
      continue;
    }
    const entry = zip.file(normalized);
    if (!entry) continue;
    try {
      const bytes = await entry.async('uint8array');
      const optimized = await optimizeExtractedOfficeImage(bytes, normalized, undefined, {
        uploadToWorkspace: Boolean(options?.uploadMediaToWorkspace),
      });
      if (optimized?.src) {
        cacheByZipPath.set(normalized, optimized.src);
        map[item.key] = optimized.src;
        if (optimized.uploadedToR2) uploadedCount++;
      }
    } catch {
      // Ignore corrupted image entry cleanly
    }
  }

  return { map, uploadedCount };
}

function parseOpenXmlRelationships(relsXml: string): {
  imageTargets: Array<{ id: string; target: string }>;
  hyperlinks: Record<string, string>;
} {
  const imageTargets: Array<{ id: string; target: string }> = [];
  const hyperlinks: Record<string, string> = {};
  if (!relsXml) return { imageTargets, hyperlinks };

  const relRegex = /<Relationship\b([^>]+)\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = relRegex.exec(relsXml)) !== null) {
    const attrs = m[1];
    const id = attrs.match(/\bId="([^"]+)"/i)?.[1];
    const target = attrs.match(/\bTarget="([^"]+)"/i)?.[1];
    const type = (attrs.match(/\bType="([^"]+)"/i)?.[1] || '').toLowerCase();
    const targetMode = (attrs.match(/\bTargetMode="([^"]+)"/i)?.[1] || '').toLowerCase();
    if (!id || !target) continue;

    if (type.includes('/hyperlink') || targetMode === 'external') {
      const safe = sanitizeHref(decodeXmlEntities(target));
      if (safe) hyperlinks[id] = safe;
    } else if (type.includes('/image') || /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(target)) {
      imageTargets.push({ id, target: decodeXmlEntities(target) });
    }
  }

  return { imageTargets, hyperlinks };
}

// ============================================================================
// 4. Main Auto-Convert Entry Point (Browser File -> Native VZ Desk Document)
// ============================================================================
export async function convertOfficeOrLibreFileToVzDesk(
  file: File,
  options?: OfficeConvertOptions
): Promise<ConvertedOfficeDocument> {
  const raw = await convertOfficeOrLibreFileToVzDeskInternal(file, options);
  return {
    ...raw,
    ok: true,
    targetDocType: raw.targetType,
    conversionSummary: {
      id: raw.conversionNoteId,
      en: raw.conversionNoteEn,
    },
  };
}

async function convertOfficeOrLibreFileToVzDeskInternal(
  file: File,
  options?: OfficeConvertOptions
): Promise<RawConvertedOfficeDocument> {
  const name = (file.name || 'document').trim();
  const lower = name.toLowerCase();
  const title = cleanFileTitle(name);
  const engineMode: 'offline' | 'online' = options?.mode || 'offline';

  // 1. OpenXML zipped packages (.docx, .xlsx, .pptx) or ODF zipped packages (.odt, .ods, .odp, .odg)
  if (/\.(docx|xlsx|pptx|odt|ods|odp|odg)$/i.test(lower)) {
    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const isZipHeader = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;

    if (isZipHeader) {
      const zip = await JSZip.loadAsync(arrayBuffer);

      if (lower.endsWith('.docx')) {
        const docXml = (await zip.file('word/document.xml')?.async('string')) || '';
        const stylesXml = (await zip.file('word/styles.xml')?.async('string')) || '';
        const numberingXml = (await zip.file('word/numbering.xml')?.async('string')) || '';
        const relsXml = (await zip.file('word/_rels/document.xml.rels')?.async('string')) || '';
        const footnotesXml = (await zip.file('word/footnotes.xml')?.async('string')) || '';
        const endnotesXml = (await zip.file('word/endnotes.xml')?.async('string')) || '';

        const { imageTargets, hyperlinks } = parseOpenXmlRelationships(relsXml);
        const { map: relsMap, uploadedCount } = await extractZipImagesByPath(
          zip,
          imageTargets.map((it) => ({
            key: it.id,
            zipPath: it.target.startsWith('word/')
              ? it.target
              : it.target.startsWith('/')
              ? it.target.slice(1)
              : `word/${it.target.replace(/^\.\//, '')}`,
          })),
          options
        );

        let extractedHeader = '';
        let extractedFooter = '';
        for (const hf of zip.file(/^word\/header\d*\.xml$/i)) {
          const txt = stripXmlTags(await hf.async('string')).replace(/\s+/g, ' ').trim();
          if (txt && !extractedHeader) extractedHeader = txt;
        }
        for (const ff of zip.file(/^word\/footer\d*\.xml$/i)) {
          const txt = stripXmlTags(await ff.async('string')).replace(/\s+/g, ' ').trim();
          if (txt && !extractedFooter) extractedFooter = txt;
        }

        const md = parseWordDocxXmlToMarkdown(docXml, title, relsMap, {
          hyperlinkMap: hyperlinks,
          stylesMap: parseDocxStylesXml(stylesXml),
          numbering: parseDocxNumberingXml(numberingXml),
          footnotes: parseDocxNotesXml(footnotesXml),
          endnotes: parseDocxNotesXml(endnotesXml),
        });
        const stats = computeMarkdownConversionStats(md, uploadedCount, engineMode);
        const notes = buildRichStatsNote('Microsoft Word / Google Docs (.docx)', stats);

        return {
          targetType: 'docs',
          title,
          sourceFormatLabel: 'Microsoft Word (.docx)',
          conversionNoteId: notes.id,
          conversionNoteEn: notes.en,
          conversionStats: stats,
          payload: {
            docContent: md,
            docSettings: {
              pageLayout: {
                ...DEFAULT_DOC_PAGE_LAYOUT,
                headerText: extractedHeader,
                footerText: extractedFooter,
                printTitlePlacement: extractedHeader ? 'header' : extractedFooter ? 'footer' : 'none',
              },
            },
          },
        };
      }

      if (lower.endsWith('.odt')) {
        const contentXml = (await zip.file('content.xml')?.async('string')) || '';
        const stylesXml = (await zip.file('styles.xml')?.async('string')) || '';

        // Extract all Pictures/* embedded in the ODT archive
        const pictureEntries = zip.file(/^Pictures\/.+$/i);
        const { map: imageMap, uploadedCount } = await extractZipImagesByPath(
          zip,
          pictureEntries.map((pe) => ({ key: pe.name, zipPath: pe.name })),
          options
        );

        let extractedHeader = '';
        let extractedFooter = '';
        const hdrMatch = stylesXml.match(/<style:header\b[^>]*>([\s\S]*?)<\/style:header>/i);
        if (hdrMatch) extractedHeader = stripXmlTags(hdrMatch[1]).replace(/\s+/g, ' ').trim();
        const ftrMatch = stylesXml.match(/<style:footer\b[^>]*>([\s\S]*?)<\/style:footer>/i);
        if (ftrMatch) extractedFooter = stripXmlTags(ftrMatch[1]).replace(/\s+/g, ' ').trim();

        const md = parseOdtXmlToMarkdown(contentXml, title, stylesXml, imageMap);
        const stats = computeMarkdownConversionStats(md, uploadedCount, engineMode);
        const notes = buildRichStatsNote('OpenDocument / Google Docs (.odt)', stats);

        return {
          targetType: 'docs',
          title,
          sourceFormatLabel: 'LibreOffice Writer (.odt)',
          conversionNoteId: notes.id,
          conversionNoteEn: notes.en,
          conversionStats: stats,
          payload: {
            docContent: md,
            docSettings: {
              pageLayout: {
                ...DEFAULT_DOC_PAGE_LAYOUT,
                headerText: extractedHeader,
                footerText: extractedFooter,
                printTitlePlacement: extractedHeader ? 'header' : extractedFooter ? 'footer' : 'none',
              },
            },
          },
        };
      }

      if (lower.endsWith('.xlsx')) {
        const sharedXml = (await zip.file('xl/sharedStrings.xml')?.async('string')) || '';
        const sheetFile =
          zip.file('xl/worksheets/sheet1.xml') ||
          zip.file(/xl\/worksheets\/sheet\d+\.xml/i)[0];
        const sheetXml = (await sheetFile?.async('string')) || '';
        const sheetData = parseXlsxXmlToSheetData(sheetXml, sharedXml);
        return {
          targetType: 'sheets',
          title,
          sourceFormatLabel: 'Microsoft Excel (.xlsx)',
          conversionNoteId: 'Dikonversi otomatis dari Microsoft Excel (.xlsx) lengkap dengan formula & sel ke VZ Sheets.',
          conversionNoteEn: 'Automatically converted from Microsoft Excel (.xlsx) with formulas & cells to VZ Sheets.',
          payload: { sheetData },
        };
      }

      if (lower.endsWith('.ods')) {
        const contentXml = (await zip.file('content.xml')?.async('string')) || '';
        const sheetData = parseOdsXmlToSheetData(contentXml);
        return {
          targetType: 'sheets',
          title,
          sourceFormatLabel: 'LibreOffice Calc (.ods)',
          conversionNoteId: 'Dikonversi otomatis dari LibreOffice Calc (.ods) lengkap dengan formula & sel ke VZ Sheets.',
          conversionNoteEn: 'Automatically converted from LibreOffice Calc (.ods) with formulas & cells to VZ Sheets.',
          payload: { sheetData },
        };
      }

      if (lower.endsWith('.pptx')) {
        const slideFiles = zip
          .file(/^ppt\/slides\/slide\d+\.xml$/i)
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        const slideMds: string[] = [];
        for (let i = 0; i < slideFiles.length; i++) {
          const sf = slideFiles[i];
          const sXml = await sf.async('string');
          const slideFileName = sf.name.split('/').pop() || '';
          const relsPath = `ppt/slides/_rels/${slideFileName}.rels`;
          const relsXml = (await zip.file(relsPath)?.async('string')) || '';
          const { imageTargets, hyperlinks } = parseOpenXmlRelationships(relsXml);
          const { map: relsMap } = await extractZipImagesByPath(
            zip,
            imageTargets.map((it) => {
              const cleaned = it.target.replace(/^(\.\.\/)+/, 'ppt/').replace(/^\/+/, '');
              return {
                key: it.id,
                zipPath: cleaned.startsWith('ppt/') ? cleaned : `ppt/slides/${cleaned}`,
              };
            }),
            options
          );
          slideMds.push(parsePptxSlideXmlToMarkdown(sXml, i, relsMap, hyperlinks));
        }
        return {
          targetType: 'presentations',
          title,
          sourceFormatLabel: 'Microsoft PowerPoint (.pptx)',
          conversionNoteId: `Dikonversi otomatis dari Microsoft PowerPoint (.pptx) (${slideMds.length} slide, tabel & gambar) ke VZ Presentations.`,
          conversionNoteEn: `Automatically converted from Microsoft PowerPoint (.pptx) (${slideMds.length} slides, tables & media) to VZ Presentations.`,
          payload: {
            presentationData: {
              theme: 'editorial',
              markdown:
                slideMds.length > 0
                  ? slideMds.join('\n\n---\n\n')
                  : `# ${title}\n\n- Slide Presentasi`,
            },
          },
        };
      }

      if (lower.endsWith('.odp')) {
        const contentXml = (await zip.file('content.xml')?.async('string')) || '';
        const pictureEntries = zip.file(/^Pictures\/.+$/i);
        const { map: imageMap } = await extractZipImagesByPath(
          zip,
          pictureEntries.map((pe) => ({ key: pe.name, zipPath: pe.name })),
          options
        );
        const md = parseOdpXmlToSlidesMarkdown(contentXml, title, imageMap);
        return {
          targetType: 'presentations',
          title,
          sourceFormatLabel: 'LibreOffice Impress (.odp)',
          conversionNoteId: 'Dikonversi otomatis dari LibreOffice Impress (.odp) lengkap dengan slide, tabel & gambar ke VZ Presentations.',
          conversionNoteEn: 'Automatically converted from LibreOffice Impress (.odp) with slides, tables & images to VZ Presentations.',
          payload: {
            presentationData: {
              theme: 'editorial',
              markdown: md,
            },
          },
        };
      }

      if (lower.endsWith('.odg')) {
        const contentXml = (await zip.file('content.xml')?.async('string')) || '';
        const drawData = parseOdgToDrawData(contentXml, title);
        return {
          targetType: 'draw',
          title,
          sourceFormatLabel: 'LibreOffice Draw (.odg)',
          conversionNoteId: `Dikonversi otomatis dari LibreOffice Draw (.odg) (${drawData.shapes.length} objek vektor) ke VZ Draw.`,
          conversionNoteEn: `Automatically converted from LibreOffice Draw (.odg) (${drawData.shapes.length} vector shapes) to VZ Draw.`,
          payload: { drawData },
        };
      }
    }
  }

  // 2. Text-based / Flat XML / Delimited / BibTeX / RIS / RTF / HTML / SVG / VCF files
  const rawText = await file.text();

  if (lower.endsWith('.odt') || lower.endsWith('.fodt')) {
    const md = parseOdtXmlToMarkdown(rawText, title);
    const stats = computeMarkdownConversionStats(md, 0, engineMode);
    const notes = buildRichStatsNote('OpenDocument (.fodt/.odt)', stats);
    return {
      targetType: 'docs',
      title,
      sourceFormatLabel: 'OpenDocument Text (.odt)',
      conversionNoteId: notes.id,
      conversionNoteEn: notes.en,
      conversionStats: stats,
      payload: {
        docContent: md,
        docSettings: { pageLayout: { ...DEFAULT_DOC_PAGE_LAYOUT } },
      },
    };
  }

  if (lower.endsWith('.ods') || lower.endsWith('.fods')) {
    return {
      targetType: 'sheets',
      title,
      sourceFormatLabel: 'OpenDocument Spreadsheet (.ods)',
      conversionNoteId: 'Dikonversi otomatis dari OpenDocument (.ods) ke VZ Sheets.',
      conversionNoteEn: 'Automatically converted from OpenDocument (.ods) to VZ Sheets.',
      payload: {
        sheetData: parseOdsXmlToSheetData(rawText),
      },
    };
  }

  if (lower.endsWith('.odp') || lower.endsWith('.fodp')) {
    return {
      targetType: 'presentations',
      title,
      sourceFormatLabel: 'OpenDocument Presentation (.odp)',
      conversionNoteId: 'Dikonversi otomatis dari OpenDocument (.odp) ke VZ Presentations.',
      conversionNoteEn: 'Automatically converted from OpenDocument (.odp) to VZ Presentations.',
      payload: {
        presentationData: {
          theme: 'editorial',
          markdown: parseOdpXmlToSlidesMarkdown(rawText, title),
        },
      },
    };
  }

  if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.xls')) {
    const delimiter = lower.endsWith('.tsv') || rawText.includes('\t') ? '\t' : ',';
    return {
      targetType: 'sheets',
      title,
      sourceFormatLabel: lower.endsWith('.xls') ? 'Spreadsheet (.xls)' : 'Spreadsheet (.csv/.tsv)',
      conversionNoteId: 'Dikonversi otomatis ke lembar kerja VZ Sheets.',
      conversionNoteEn: 'Automatically converted into a VZ Sheets workbook.',
      payload: {
        sheetData: parseDelimitedToSheetData(rawText, delimiter),
      },
    };
  }

  if (lower.endsWith('.rtf')) {
    const md = parseRtfToMarkdown(rawText, title);
    const stats = computeMarkdownConversionStats(md, 0, engineMode);
    const notes = buildRichStatsNote('Rich Text Format (.rtf)', stats);
    return {
      targetType: 'docs',
      title,
      sourceFormatLabel: 'Rich Text Format (.rtf)',
      conversionNoteId: notes.id,
      conversionNoteEn: notes.en,
      conversionStats: stats,
      payload: {
        docContent: md,
        docSettings: { pageLayout: { ...DEFAULT_DOC_PAGE_LAYOUT } },
      },
    };
  }

  if (lower.endsWith('.doc') || lower.endsWith('.html') || lower.endsWith('.htm')) {
    const md = parseHtmlDocToMarkdown(rawText, title);
    const stats = computeMarkdownConversionStats(
      md,
      0,
      engineMode
    );
    const label = lower.endsWith('.doc') ? 'Microsoft Word (.doc)' : 'HTML Document (.html)';
    const notes = buildRichStatsNote(label, stats);
    return {
      targetType: 'docs',
      title,
      sourceFormatLabel: label,
      conversionNoteId: notes.id,
      conversionNoteEn: notes.en,
      conversionStats: stats,
      payload: {
        docContent: md,
        docSettings: { pageLayout: { ...DEFAULT_DOC_PAGE_LAYOUT } },
      },
    };
  }

  if (lower.endsWith('.bib') || lower.endsWith('.ris')) {
    const citations = lower.endsWith('.bib')
      ? parseBibtexToCitations(rawText)
      : parseRisToCitations(rawText);
    const bibMd = buildFormattedBibliographyMarkdown(citations, 'apa', 'id');
    return {
      targetType: 'docs',
      title: `Pustaka Referensi — ${title}`,
      sourceFormatLabel: lower.endsWith('.bib')
        ? 'BibTeX Reference (.bib)'
        : 'Mendeley / RIS Reference (.ris)',
      conversionNoteId: `Dikonversi otomatis (${citations.length} referensi ilmiah) ke VZ Docs & cite.vz.gay.`,
      conversionNoteEn: `Automatically converted (${citations.length} academic references) into VZ Docs & cite.vz.gay.`,
      payload: {
        docContent: `# Pustaka Referensi & Sitasi: ${title}\n\nKoleksi ini diimpor otomatis ke ekosistem **VZ Cite (\`cite.vz.gay\`)** dan siap disisipkan ke naskah skripsi, tesis, atau artikel **\`journal.vz.gay\`**.\n\n${bibMd}`,
        docSettings: {
          pageLayout: { ...DEFAULT_DOC_PAGE_LAYOUT, pageNumberPosition: 'bottom-right' },
          citations: {
            style: 'apa',
            autoAppendBibliography: true,
            items: citations,
          },
        },
      },
    };
  }

  if (lower.endsWith('.vcf')) {
    const contacts = parseVcfContacts(rawText).map((c, idx) => ({
      ...c,
      id: `ct-conv-${Date.now().toString(36)}-${idx}`,
    }));
    return {
      targetType: 'contacts',
      title,
      sourceFormatLabel: 'vCard Address Book (.vcf)',
      conversionNoteId: `Dikonversi otomatis (${contacts.length} kontak) ke VZ Contacts.`,
      conversionNoteEn: `Automatically converted (${contacts.length} contacts) to VZ Contacts.`,
      payload: {
        contactsData: { contacts },
      },
    };
  }

  if (lower.endsWith('.svg')) {
    const drawData = parseSvgToDrawData(rawText, title);
    return {
      targetType: 'draw',
      title,
      sourceFormatLabel: 'SVG Vector (.svg)',
      conversionNoteId: `Dikonversi otomatis dari SVG (${drawData.shapes.length} elemen vektor) ke VZ Draw.`,
      conversionNoteEn: `Automatically converted from SVG (${drawData.shapes.length} vector shapes) to VZ Draw.`,
      payload: { drawData },
    };
  }

  if (lower.endsWith('.odg') || lower.endsWith('.fodg')) {
    const drawData = parseOdgToDrawData(rawText, title);
    return {
      targetType: 'draw',
      title,
      sourceFormatLabel: 'LibreOffice Draw (.odg)',
      conversionNoteId: `Dikonversi otomatis dari OpenDocument Draw (${drawData.shapes.length} objek vektor) ke VZ Draw.`,
      conversionNoteEn: `Automatically converted from OpenDocument Draw (${drawData.shapes.length} vector shapes) to VZ Draw.`,
      payload: { drawData },
    };
  }

  if (lower.endsWith('.diary')) {
    const diaryData = parseDotDiaryText(rawText, title);
    return {
      targetType: 'diary',
      title: diaryData.notebookName || title,
      sourceFormatLabel: 'Global Diary Format (.diary)',
      conversionNoteId: `Dikonversi otomatis (${diaryData.entries.length} entri jurnal) ke VZ Diary.`,
      conversionNoteEn: `Automatically converted (${diaryData.entries.length} journal entries) into VZ Diary.`,
      payload: {
        diaryData,
      },
    };
  }

  // Default fallback: Markdown / Plain Text -> VZ Docs
  return {
    targetType: 'docs',
    title,
    sourceFormatLabel: 'Dokumen Teks (.md/.txt)',
    conversionNoteId: 'Dibuka langsung di editor VZ Docs.',
    conversionNoteEn: 'Opened directly in VZ Docs editor.',
    payload: {
      docContent: rawText || `# ${title}\n`,
      docSettings: { pageLayout: { ...DEFAULT_DOC_PAGE_LAYOUT } },
    },
  };
}
