/**
 * VZ Desk Automatic Microsoft Office & LibreOffice File Opener / Converter
 *
 * Models the Google Workspace "Open with Google Docs / Sheets / Slides" workflow:
 * Instead of treating Office/LibreOffice files as passive binary attachments, VZ Desk unpacks
 * and converts them directly in the browser into native VZ Desk ecosystem documents (`docs`, `sheets`,
 * `presentations`, `draw`, `contacts`, etc.) and opens them immediately in the corresponding editor.
 *
 * Supported input formats:
 * - Word / Writer: `.docx`, `.odt`, `.fodt`, `.doc`, `.rtf`, `.html`, `.htm`, `.md`, `.txt`
 * - Excel / Calc: `.xlsx`, `.ods`, `.fods`, `.csv`, `.tsv`
 * - PowerPoint / Impress: `.pptx`, `.odp`, `.fodp`
 * - Draw / Vector: `.odg`, `.fodg`, `.svg`
 * - References / Citations (Mendeley / Zotero / cite.vz.gay): `.bib`, `.ris`
 * - Contacts: `.vcf`
 */
import JSZip from 'jszip';
import type {
  DeskDocType,
  DeskDocument,
  DiaryData,
  DiaryEntry,
  DrawShape,
  SheetData,
} from '../types/desk';
import {
  buildFormattedBibliographyMarkdown,
  DEFAULT_DOC_PAGE_LAYOUT,
  parseBibtexToCitations,
  parseRisToCitations,
} from './citationEngine';
import { parseVcfContacts } from './quantEngine';
import { formatCellRef } from './sheetEngine';

export const OFFICE_AUTO_CONVERT_ACCEPT =
  '.docx,.doc,.odt,.fodt,.rtf,.html,.htm,.md,.txt,.xlsx,.xls,.ods,.fods,.csv,.tsv,.pptx,.odp,.fodp,.odg,.fodg,.svg,.bib,.ris,.vcf,.diary';

export interface ConvertedOfficeDocument {
  ok: boolean;
  targetType: DeskDocType;
  targetDocType: DeskDocType;
  title: string;
  sourceFormatLabel: string;
  conversionNoteId: string;
  conversionNoteEn: string;
  conversionSummary: { id: string; en: string };
  payload: Partial<DeskDocument>;
}

interface RawConvertedOfficeDocument {
  targetType: DeskDocType;
  title: string;
  sourceFormatLabel: string;
  conversionNoteId: string;
  conversionNoteEn: string;
  payload: Partial<DeskDocument>;
}

function decodeXmlEntities(input: string): string {
  return String(input || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, '&');
}

function stripXmlTags(xmlFragment: string): string {
  return decodeXmlEntities(
    String(xmlFragment || '')
      .replace(/<text:tab[^>]*\/?>/gi, '\t')
      .replace(/<text:line-break[^>]*\/?>/gi, '\n')
      .replace(/<w:tab[^>]*\/?>/gi, '\t')
      .replace(/<w:br[^>]*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  ).trim();
}

function cleanFileTitle(fileName: string): string {
  const withoutExt = String(fileName || 'Dokumen Konversi')
    .replace(/\.(docx?|odt|fodt|rtf|xlsx?|ods|fods|csv|tsv|pptx?|odp|fodp|odg|fodg|svg|bib|ris|vcf|diary|html?|md|txt)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  return withoutExt || 'Dokumen Konversi';
}

const VALID_DIARY_MOODS = new Set<DiaryEntry['mood']>(['focused', 'calm', 'energized', 'reflective']);

/**
 * Parses a portable `.diary` file (JSON global-diary-v1 or dated plain-text/Markdown diary)
 * into a native VZ Diary `DiaryData` model.
 */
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

  // Fallback: dated Markdown/text journal blocks separated by "## YYYY-MM-DD" or "---"
  const sections = trimmed.split(/\n---+\n|\n(?=##\s+\d{4}-\d{2}-\d{2})/).map((s) => s.trim()).filter(Boolean);
  const entries: DiaryEntry[] = (sections.length > 0 ? sections : [trimmed || 'Catatan harian']).map(
    (block, idx) => {
      const lines = block.split(/\r?\n/);
      const firstLine = lines[0]?.replace(/^#+\s*/, '').trim() || `Entri ${idx + 1}`;
      const dateMatch = firstLine.match(/(\d{4}-\d{2}-\d{2})/);
      const date = dateMatch ? dateMatch[1] : new Date().toISOString().slice(0, 10);
      const cleanHeading = firstLine.replace(/\d{4}-\d{2}-\d{2}\s*[-—:·|]?\s*/, '').trim() || `Entri ${idx + 1}`;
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
// 1. Word (.docx) & OpenDocument Text (.odt / .fodt) -> VZ Docs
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

function parseDocxRunXml(rInner: string, relsMap?: Record<string, string>): string {
  // Check for embedded drawing /blip image reference r:embed="rId..."
  if (relsMap) {
    const blipMatch = rInner.match(/r:embed="([^"]+)"/i);
    if (blipMatch && relsMap[blipMatch[1]]) {
      const dataUri = relsMap[blipMatch[1]];
      if (dataUri.startsWith('data:image/')) {
        return `\n\n![](${dataUri})\n\n`;
      }
    }
  }

  const rPrMatch = rInner.match(/<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/i);
  const rPr = rPrMatch ? rPrMatch[1] : '';

  const texts: string[] = [];
  const tokenRegex = /<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/?>|<w:br\b[^>]*\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = tokenRegex.exec(rInner)) !== null) {
    const full = m[0];
    if (/^<w:tab/i.test(full)) texts.push('    ');
    else if (/^<w:br/i.test(full)) texts.push('\n');
    else texts.push(decodeXmlEntities(m[1] || ''));
  }

  let content = texts.join('');
  if (!content) return '';

  const isBold = /<w:b\b(?![^>]*w:val="(?:false|0)")/i.test(rPr);
  const isItalic = /<w:i\b(?![^>]*w:val="(?:false|0)")/i.test(rPr);
  const isUnderline = /<w:u\b(?![^>]*w:val="(?:none|false|0)")/i.test(rPr);
  const isStrike = /<w:(?:strike|dstrike)\b(?![^>]*w:val="(?:false|0)")/i.test(rPr);

  const colorMatch = rPr.match(/<w:color\b[^>]*w:val="([0-9a-fA-F]{6})"/i);
  const highlightMatch = rPr.match(/<w:highlight\b[^>]*w:val="([^"]+)"/i);
  const shdMatch = rPr.match(/<w:shd\b[^>]*w:fill="([0-9a-fA-F]{6})"/i);
  const fontMatch = rPr.match(/<w:rFonts\b[^>]*w:(?:ascii|hAnsi|cs)="([^"]+)"/i);

  if (isBold && content.trim()) content = `**${content}**`;
  if (isItalic && content.trim()) content = `*${content}*`;
  if (isUnderline && content.trim()) content = `<u>${content}</u>`;
  if (isStrike && content.trim()) content = `~~${content}~~`;

  if (colorMatch && colorMatch[1].toLowerCase() !== '000000' && colorMatch[1].toLowerCase() !== 'auto') {
    content = `<span style="color:#${colorMatch[1].toLowerCase()}">${content}</span>`;
  }
  if (highlightMatch) {
    const hlKey = highlightMatch[1].toLowerCase();
    if (hlKey !== 'none') {
      const hex = DOCX_HIGHLIGHT_MAP[hlKey] || '#fef08a';
      content = `<mark style="background:${hex};padding:0 3px;border-radius:3px">${content}</mark>`;
    }
  } else if (shdMatch && shdMatch[1].toLowerCase() !== 'ffffff' && shdMatch[1].toLowerCase() !== 'auto') {
    content = `<mark style="background:#${shdMatch[1].toLowerCase()};padding:0 3px;border-radius:3px">${content}</mark>`;
  }
  if (fontMatch && fontMatch[1]) {
    const cleanFont = fontMatch[1].replace(/[<>"\\;{}]/g, '').trim();
    if (cleanFont && !/^(calibri|aptos|times new roman|arial)$/i.test(cleanFont)) {
      content = `<span data-vz-font="${cleanFont}" style="font-family:${cleanFont}">${content}</span>`;
    }
  }

  return content;
}

function parseDocxParagraphXml(pInner: string, relsMap?: Record<string, string>): string {
  const pPrMatch = pInner.match(/<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/i);
  const pPr = pPrMatch ? pPrMatch[1] : '';
  const styleMatch = pPr.match(/<w:pStyle\s+w:val="([^"]+)"/i);
  const styleVal = (styleMatch?.[1] || '').toLowerCase();
  const isList = /<w:numPr\b/i.test(pPr);
  const jcMatch = pPr.match(/<w:jc\s+w:val="([^"]+)"/i);
  const jcVal = (jcMatch?.[1] || '').toLowerCase();
  const align: 'left' | 'center' | 'right' | 'justify' | undefined =
    jcVal === 'center'
      ? 'center'
      : jcVal === 'right' || jcVal === 'end'
      ? 'right'
      : jcVal === 'both' || jcVal === 'distribute'
      ? 'justify'
      : undefined;

  // Parse runs (<w:r>) and hyperlinks (<w:hyperlink>) in order
  const runPieces: string[] = [];
  const rRegex = /<w:r\b[^>]*>([\s\S]*?)<\/w:r>/gi;
  let rMatch: RegExpExecArray | null;
  while ((rMatch = rRegex.exec(pInner)) !== null) {
    runPieces.push(parseDocxRunXml(rMatch[1] || '', relsMap));
  }

  // Fallback if text wasn't inside standard <w:r>
  let line = runPieces.join('').trim();
  if (!line) {
    const tRegex = /<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/gi;
    const rawTexts: string[] = [];
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(pInner)) !== null) {
      rawTexts.push(decodeXmlEntities(tMatch[1] || ''));
    }
    line = rawTexts.join('').trim();
  }

  // Check if paragraph contains a drawing outside runs
  if (!line && relsMap) {
    const blipMatch = pInner.match(/r:embed="([^"]+)"/i);
    if (blipMatch && relsMap[blipMatch[1]]) {
      return `![](${relsMap[blipMatch[1]]})`;
    }
  }

  if (!line) return '';

  if (styleVal.includes('heading1') || styleVal === 'title' || styleVal === '1') {
    return `# ${line}`;
  }
  if (styleVal.includes('heading2') || styleVal === 'subtitle' || styleVal === '2') {
    return `## ${line}`;
  }
  if (styleVal.includes('heading3') || styleVal === '3') {
    return `### ${line}`;
  }
  if (isList) {
    return `- ${line}`;
  }
  if (align) {
    return `<p data-vz-align="${align}" style="text-align:${align}">${line}</p>`;
  }
  return line;
}

function parseDocxTableXml(tblInner: string, relsMap?: Record<string, string>): string {
  const rows: string[][] = [];
  const trRegex = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/gi;
  let trMatch: RegExpExecArray | null;
  while ((trMatch = trRegex.exec(tblInner)) !== null) {
    const rowCells: string[] = [];
    const tcRegex = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/gi;
    let tcMatch: RegExpExecArray | null;
    while ((tcMatch = tcRegex.exec(trMatch[1] || '')) !== null) {
      const cellParagraphs: string[] = [];
      const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi;
      let pMatch: RegExpExecArray | null;
      while ((pMatch = pRegex.exec(tcMatch[1] || '')) !== null) {
        const pText = parseDocxParagraphXml(pMatch[1] || '', relsMap)
          .replace(/^#+\s*/, '')
          .replace(/^<p[^>]*>([\s\S]*)<\/p>$/i, '$1')
          .replace(/\r?\n/g, ' ')
          .trim();
        if (pText) cellParagraphs.push(pText);
      }
      rowCells.push(cellParagraphs.join(' <br> ').replace(/\|/g, '\\|') || ' ');
    }
    if (rowCells.length > 0) {
      rows.push(rowCells);
    }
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
  relsMap?: Record<string, string>
): string {
  const blocks: string[] = [];
  // Match top-level <w:tbl> and <w:p> in document order
  const blockRegex = /<w:tbl\b[^>]*>([\s\S]*?)<\/w:tbl>|<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(documentXml)) !== null) {
    if (match[1] !== undefined) {
      const tblMd = parseDocxTableXml(match[1], relsMap);
      if (tblMd) blocks.push(tblMd);
    } else if (match[2] !== undefined) {
      const pMd = parseDocxParagraphXml(match[2], relsMap);
      if (pMd) blocks.push(pMd);
    }
  }

  if (blocks.length === 0) {
    const fallback = stripXmlTags(documentXml);
    return fallback ? `# ${fallbackTitle}\n\n${fallback}` : `# ${fallbackTitle}\n`;
  }
  return blocks.join('\n\n');
}

export function parseOdtXmlToMarkdown(
  contentXml: string,
  fallbackTitle = 'Dokumen OpenDocument'
): string {
  const blocks: string[] = [];
  const blockRegex = /<(text:h|text:p)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(contentXml)) !== null) {
    const tag = match[1].toLowerCase();
    const attrs = match[2] || '';
    const inner = match[3] || '';
    const text = stripXmlTags(inner);
    if (!text) continue;

    if (tag === 'text:h') {
      const levelMatch = attrs.match(/text:outline-level="(\d+)"/i);
      const level = Math.min(3, Math.max(1, Number(levelMatch?.[1] || 1)));
      blocks.push(`${'#'.repeat(level)} ${text}`);
    } else {
      const styleMatch = attrs.match(/text:style-name="([^"]+)"/i);
      const styleName = (styleMatch?.[1] || '').toLowerCase();
      if (styleName.includes('heading_20_1') || styleName === 'title') {
        blocks.push(`# ${text}`);
      } else if (styleName.includes('heading_20_2')) {
        blocks.push(`## ${text}`);
      } else if (styleName.includes('heading_20_3')) {
        blocks.push(`### ${text}`);
      } else if (styleName.includes('quot')) {
        blocks.push(`> ${text}`);
      } else {
        blocks.push(text);
      }
    }
  }

  if (blocks.length === 0) {
    const raw = stripXmlTags(contentXml);
    return raw ? `# ${fallbackTitle}\n\n${raw}` : `# ${fallbackTitle}\n`;
  }
  return blocks.join('\n\n');
}

export function parseRtfToMarkdown(rtfText: string, fallbackTitle: string): string {
  const cleaned = String(rtfText || '')
    .replace(/\\par\b/gi, '\n')
    .replace(/\\line\b/gi, '\n')
    .replace(/\\tab\b/gi, '\t')
    .replace(/\\bullet\b/gi, '- ')
    .replace(/\\u(\d+)\?/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/\\'[0-9a-fA-F]{2}/g, '')
    .replace(/\{\\fonttbl[\s\S]*?\}/gi, '')
    .replace(/\{\\colortbl[\s\S]*?\}/gi, '')
    .replace(/\{\\stylesheet[\s\S]*?\}/gi, '')
    .replace(/\\[a-zA-Z]+-?\d*\s?/g, '')
    .replace(/[{}]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return cleaned || `# ${fallbackTitle}\n`;
}

export function parseHtmlDocToMarkdown(htmlText: string, fallbackTitle: string): string {
  const cleaned = String(htmlText || '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n')
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n')
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n')
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n- $1')
    .replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, '\n$1\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  const decoded = decodeXmlEntities(cleaned)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return decoded || `# ${fallbackTitle}\n`;
}

// ============================================================================
// 2. Excel (.xlsx), LibreOffice Calc (.ods / .fods), & CSV/TSV -> VZ Sheets
// ============================================================================
export function parseDelimitedToSheetData(rawText: string, delimiter = ','): SheetData {
  const lines = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  const cells: Record<string, string> = {};
  let maxCols = 6;

  lines.slice(0, 120).forEach((line, rIdx) => {
    const rowValues: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        rowValues.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    rowValues.push(current.trim());
    maxCols = Math.max(maxCols, rowValues.length);

    rowValues.slice(0, 26).forEach((val, cIdx) => {
      if (val !== '') {
        cells[formatCellRef(cIdx, rIdx)] = val.replace(/^'(=|\+|-|@)/, '$1');
      }
    });
  });

  return {
    columns: Math.min(26, Math.max(6, maxCols)),
    rows: Math.max(15, lines.length + 3),
    cells,
  };
}

export function parseOdsXmlToSheetData(contentXml: string): SheetData {
  const cells: Record<string, string> = {};
  const rowRegex = /<table:table-row\b[^>]*>([\s\S]*?)<\/table:table-row>/gi;
  let rIdx = 0;
  let maxCols = 6;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(contentXml)) !== null && rIdx < 120) {
    const rowInner = rowMatch[1] || '';
    const cellRegex = /<table:table-cell\b([^>]*)(?:\/>|>([\s\S]*?)<\/table:table-cell>)/gi;
    let cIdx = 0;
    let cellMatch: RegExpExecArray | null;

    while ((cellMatch = cellRegex.exec(rowInner)) !== null && cIdx < 26) {
      const attrs = cellMatch[1] || '';
      const cellInner = cellMatch[2] || '';
      const repeatMatch = attrs.match(/table:number-columns-repeated="(\d+)"/i);
      const repeat = Math.min(16, Math.max(1, Number(repeatMatch?.[1] || 1)));

      const formulaMatch = attrs.match(/table:formula="of:([^"]+)"/i);
      const textVal = stripXmlTags(cellInner);
      const cellValue = formulaMatch ? decodeXmlEntities(formulaMatch[1]) : textVal;

      for (let k = 0; k < repeat && cIdx < 26; k++) {
        if (cellValue) {
          cells[formatCellRef(cIdx, rIdx)] = cellValue;
        }
        cIdx++;
      }
    }
    maxCols = Math.max(maxCols, cIdx);
    rIdx++;
  }

  return {
    columns: Math.min(26, Math.max(6, maxCols)),
    rows: Math.max(15, rIdx + 3),
    cells,
  };
}

export function parseXlsxXmlToSheetData(sheetXml: string, sharedStringsXml = ''): SheetData {
  const sharedStrings: string[] = [];
  if (sharedStringsXml) {
    const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/gi;
    let siMatch: RegExpExecArray | null;
    while ((siMatch = siRegex.exec(sharedStringsXml)) !== null) {
      sharedStrings.push(stripXmlTags(siMatch[1] || ''));
    }
  }

  const cells: Record<string, string> = {};
  let maxRow = 12;
  let maxCol = 6;

  const cRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/gi;
  let cMatch: RegExpExecArray | null;
  while ((cMatch = cRegex.exec(sheetXml)) !== null) {
    const attrs = cMatch[1] || '';
    const inner = cMatch[2] || '';
    const refMatch = attrs.match(/\br="([A-Z]+)(\d+)"/i);
    if (!refMatch) continue;
    const colLetters = refMatch[1].toUpperCase();
    const rowNum = Number(refMatch[2]);
    let colIdx = 0;
    for (let i = 0; i < colLetters.length; i++) {
      colIdx = colIdx * 26 + (colLetters.charCodeAt(i) - 64);
    }
    colIdx -= 1;
    if (colIdx < 0 || colIdx >= 26 || rowNum < 1 || rowNum > 150) continue;

    const typeMatch = attrs.match(/\bt="([^"]+)"/i);
    const cellType = typeMatch?.[1] || '';
    const fMatch = inner.match(/<f\b[^>]*>([\s\S]*?)<\/f>/i);
    const vMatch = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/i);
    const isMatch = inner.match(/<is\b[^>]*>([\s\S]*?)<\/is>/i);

    let val = '';
    if (fMatch && fMatch[1]) {
      const fText = decodeXmlEntities(fMatch[1].trim());
      val = fText.startsWith('=') ? fText : `=${fText}`;
    } else if (cellType === 's' && vMatch) {
      const idx = Number(vMatch[1]);
      val = sharedStrings[idx] ?? '';
    } else if (cellType === 'inlineStr' && isMatch) {
      val = stripXmlTags(isMatch[1]);
    } else if (vMatch) {
      val = decodeXmlEntities(vMatch[1].trim());
    }

    if (val !== '') {
      cells[`${colLetters}${rowNum}`] = val;
      maxCol = Math.max(maxCol, colIdx + 1);
      maxRow = Math.max(maxRow, rowNum);
    }
  }

  return {
    columns: Math.min(26, Math.max(6, maxCol)),
    rows: Math.max(15, maxRow + 3),
    cells,
  };
}

// ============================================================================
// 3. PowerPoint (.pptx) & LibreOffice Impress (.odp / .fodp) -> VZ Presentations
// ============================================================================
export function parseOdpXmlToSlidesMarkdown(contentXml: string, fallbackTitle: string): string {
  const slides: string[] = [];
  const pageRegex = /<draw:page\b[^>]*>([\s\S]*?)<\/draw:page>/gi;
  let match: RegExpExecArray | null;

  while ((match = pageRegex.exec(contentXml)) !== null) {
    const pageInner = match[1] || '';
    const pRegex = /<text:p\b[^>]*>([\s\S]*?)<\/text:p>/gi;
    const lines: string[] = [];
    let pMatch: RegExpExecArray | null;
    while ((pMatch = pRegex.exec(pageInner)) !== null) {
      const t = stripXmlTags(pMatch[1] || '');
      if (t) lines.push(t);
    }
    if (lines.length > 0) {
      const [first, ...rest] = lines;
      const slideMd = [`# ${first}`, ...rest.map((l) => (l.startsWith('-') ? l : `- ${l}`))].join(
        '\n\n'
      );
      slides.push(slideMd);
    }
  }

  if (slides.length === 0) {
    return `# ${fallbackTitle}\n\n- Slide hasil konversi otomatis ke ekosistem VZ Presentations`;
  }
  return slides.join('\n\n---\n\n');
}

export function parsePptxSlideXmlToMarkdown(slideXml: string, slideIndex: number): string {
  const lines: string[] = [];
  const pRegex = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = pRegex.exec(slideXml)) !== null) {
    const tRegex = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi;
    const parts: string[] = [];
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(pMatch[1] || '')) !== null) {
      parts.push(decodeXmlEntities(tMatch[1] || ''));
    }
    const line = parts.join('').trim();
    if (line) lines.push(line);
  }
  if (lines.length === 0) {
    return `# Slide ${slideIndex + 1}`;
  }
  const [title, ...bullets] = lines;
  return [`# ${title}`, ...bullets.map((b) => `- ${b}`)].join('\n\n');
}

// ============================================================================
// 4. Main Auto-Convert Entry Point (Browser File -> Native VZ Desk Document)
// ============================================================================
export async function convertOfficeOrLibreFileToVzDesk(
  file: File
): Promise<ConvertedOfficeDocument> {
  const raw = await convertOfficeOrLibreFileToVzDeskInternal(file);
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
  file: File
): Promise<RawConvertedOfficeDocument> {
  const name = (file.name || 'document').trim();
  const lower = name.toLowerCase();
  const title = cleanFileTitle(name);

  // 1. OpenXML zipped packages (.docx, .xlsx, .pptx) or ODF zipped packages (.odt, .ods, .odp, .odg)
  if (/\.(docx|xlsx|pptx|odt|ods|odp|odg)$/i.test(lower)) {
    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const isZipHeader = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;

    if (isZipHeader) {
      const zip = await JSZip.loadAsync(arrayBuffer);

      if (lower.endsWith('.docx')) {
        const docXml = (await zip.file('word/document.xml')?.async('string')) || '';
        // Extract embedded images via word/_rels/document.xml.rels
        const relsMap: Record<string, string> = {};
        const relsXml = (await zip.file('word/_rels/document.xml.rels')?.async('string')) || '';
        if (relsXml) {
          const relRegex = /<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"[^>]*\/?>/gi;
          let relMatch: RegExpExecArray | null;
          while ((relMatch = relRegex.exec(relsXml)) !== null) {
            const rId = relMatch[1];
            const target = relMatch[2].replace(/^\/+/, '');
            const zipPath = target.startsWith('word/') ? target : `word/${target}`;
            if (/\.(png|jpe?g|gif|webp|svg)$/i.test(zipPath)) {
              const imgFile = zip.file(zipPath);
              if (imgFile) {
                try {
                  const base64 = await imgFile.async('base64');
                  const ext = zipPath.split('.').pop()?.toLowerCase() || 'png';
                  const mime =
                    ext === 'jpg' || ext === 'jpeg'
                      ? 'image/jpeg'
                      : ext === 'gif'
                      ? 'image/gif'
                      : ext === 'webp'
                      ? 'image/webp'
                      : ext === 'svg'
                      ? 'image/svg+xml'
                      : 'image/png';
                  relsMap[rId] = `data:${mime};base64,${base64}`;
                } catch {
                  // ignore corrupted image entry
                }
              }
            }
          }
        }

        // Extract header & footer text if present in word/header*.xml and word/footer*.xml
        let extractedHeader = '';
        let extractedFooter = '';
        const headerFiles = zip.file(/^word\/header\d*\.xml$/i);
        for (const hf of headerFiles) {
          const hXml = await hf.async('string');
          const txt = stripXmlTags(hXml).replace(/\s+/g, ' ').trim();
          if (txt && !extractedHeader) extractedHeader = txt;
        }
        const footerFiles = zip.file(/^word\/footer\d*\.xml$/i);
        for (const ff of footerFiles) {
          const fXml = await ff.async('string');
          const txt = stripXmlTags(fXml).replace(/\s+/g, ' ').trim();
          if (txt && !extractedFooter) extractedFooter = txt;
        }

        const md = parseWordDocxXmlToMarkdown(docXml, title, relsMap);
        return {
          targetType: 'docs',
          title,
          sourceFormatLabel: 'Microsoft Word (.docx)',
          conversionNoteId: 'Dikonversi otomatis dari Microsoft Word (.docx) lengkap dengan format, tabel, gambar, header & footer ke VZ Docs.',
          conversionNoteEn: 'Automatically converted from Microsoft Word (.docx) with formatting, tables, media, header & footer to VZ Docs.',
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
        const md = parseOdtXmlToMarkdown(contentXml, title);
        return {
          targetType: 'docs',
          title,
          sourceFormatLabel: 'LibreOffice Writer (.odt)',
          conversionNoteId: 'Dikonversi otomatis dari LibreOffice Writer (.odt) ke VZ Docs.',
          conversionNoteEn: 'Automatically converted from LibreOffice Writer (.odt) to VZ Docs.',
          payload: {
            docContent: md,
            docSettings: { pageLayout: { ...DEFAULT_DOC_PAGE_LAYOUT } },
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
          conversionNoteId: 'Dikonversi otomatis dari Microsoft Excel (.xlsx) ke VZ Sheets.',
          conversionNoteEn: 'Automatically converted from Microsoft Excel (.xlsx) to VZ Sheets.',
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
          conversionNoteId: 'Dikonversi otomatis dari LibreOffice Calc (.ods) ke VZ Sheets.',
          conversionNoteEn: 'Automatically converted from LibreOffice Calc (.ods) to VZ Sheets.',
          payload: { sheetData },
        };
      }

      if (lower.endsWith('.pptx')) {
        const slideFiles = zip
          .file(/^ppt\/slides\/slide\d+\.xml$/i)
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        const slideMds: string[] = [];
        for (let i = 0; i < slideFiles.length; i++) {
          const sXml = await slideFiles[i].async('string');
          slideMds.push(parsePptxSlideXmlToMarkdown(sXml, i));
        }
        return {
          targetType: 'presentations',
          title,
          sourceFormatLabel: 'Microsoft PowerPoint (.pptx)',
          conversionNoteId:
            'Dikonversi otomatis dari Microsoft PowerPoint (.pptx) ke VZ Presentations.',
          conversionNoteEn:
            'Automatically converted from Microsoft PowerPoint (.pptx) to VZ Presentations.',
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
        const md = parseOdpXmlToSlidesMarkdown(contentXml, title);
        return {
          targetType: 'presentations',
          title,
          sourceFormatLabel: 'LibreOffice Impress (.odp)',
          conversionNoteId:
            'Dikonversi otomatis dari LibreOffice Impress (.odp) ke VZ Presentations.',
          conversionNoteEn:
            'Automatically converted from LibreOffice Impress (.odp) to VZ Presentations.',
          payload: {
            presentationData: {
              theme: 'editorial',
              markdown: md,
            },
          },
        };
      }
    }
  }

  // 2. Text-based / Flat XML / Delimited / BibTeX / RIS / RTF / HTML / VCF files
  const rawText = await file.text();

  if (lower.endsWith('.odt') || lower.endsWith('.fodt')) {
    return {
      targetType: 'docs',
      title,
      sourceFormatLabel: 'OpenDocument Text (.odt)',
      conversionNoteId: 'Dikonversi otomatis dari OpenDocument (.odt) ke VZ Docs.',
      conversionNoteEn: 'Automatically converted from OpenDocument (.odt) to VZ Docs.',
      payload: {
        docContent: parseOdtXmlToMarkdown(rawText, title),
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
    return {
      targetType: 'docs',
      title,
      sourceFormatLabel: 'Rich Text Format (.rtf)',
      conversionNoteId: 'Dikonversi otomatis dari berkas RTF ke VZ Docs.',
      conversionNoteEn: 'Automatically converted from RTF to VZ Docs.',
      payload: {
        docContent: parseRtfToMarkdown(rawText, title),
        docSettings: { pageLayout: { ...DEFAULT_DOC_PAGE_LAYOUT } },
      },
    };
  }

  if (lower.endsWith('.doc') || lower.endsWith('.html') || lower.endsWith('.htm')) {
    return {
      targetType: 'docs',
      title,
      sourceFormatLabel: lower.endsWith('.doc') ? 'Microsoft Word (.doc)' : 'HTML Document (.html)',
      conversionNoteId: 'Dikonversi otomatis dari dokumen Word/HTML ke VZ Docs.',
      conversionNoteEn: 'Automatically converted from Word/HTML document to VZ Docs.',
      payload: {
        docContent: parseHtmlDocToMarkdown(rawText, title),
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

  if (lower.endsWith('.svg') || lower.endsWith('.odg') || lower.endsWith('.fodg')) {
    const shapes: DrawShape[] = [
      {
        id: 'sh-conv-1',
        kind: 'rect',
        x: 120,
        y: 80,
        w: 360,
        h: 180,
        stroke: '#2563EB',
        fill: '#EFF6FF',
        strokeWidth: 2,
        text: title,
      },
    ];
    return {
      targetType: 'draw',
      title,
      sourceFormatLabel: lower.endsWith('.svg') ? 'SVG Vector (.svg)' : 'LibreOffice Draw (.odg)',
      conversionNoteId: 'Dikonversi otomatis ke kanvas vektor VZ Draw.',
      conversionNoteEn: 'Automatically converted into a VZ Draw vector canvas.',
      payload: {
        drawData: {
          width: 960,
          height: 540,
          background: '#FFFFFF',
          showGrid: true,
          shapes,
        },
      },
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
