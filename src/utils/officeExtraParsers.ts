/**
 * VZ Desk Extended Office, Web, Spreadsheet, Presentation & Vector Parsers
 *
 * Full-fidelity client-side parsers for non-Word/Writer formats:
 * - HTML / Google Docs Web Export (`.html`, `.htm`)
 * - Rich Text Format (`.rtf`)
 * - Microsoft Excel & LibreOffice Calc / Google Sheets (`.xlsx`, `.ods`, `.fods`, `.csv`, `.tsv`)
 * - Microsoft PowerPoint & LibreOffice Impress / Google Slides (`.pptx`, `.odp`, `.fodp`)
 * - Vector Diagrams & Drawings (`.svg`, `.odg`, `.fodg`) -> native VZ Draw `DrawData`
 */
import type { DrawData, DrawShape, SheetData } from '../types/desk';
import { isSafeEmbeddedImageSrc, sanitizeHref } from './markdownEngine';
import { formatCellRef } from './sheetEngine';

export function decodeXmlEntities(input: string): string {
  return String(input || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&');
}

export function stripXmlTags(xmlFragment: string): string {
  return decodeXmlEntities(
    String(xmlFragment || '')
      .replace(/<text:tab[^>]*\/?>/gi, '\t')
      .replace(/<text:line-break[^>]*\/?>/gi, '\n')
      .replace(/<text:s(?:\s+text:c="(\d+)")?[^>]*\/?>/gi, (_m, count) =>
        ' '.repeat(Math.min(32, Math.max(1, Number(count || 1))))
      )
      .replace(/<w:tab[^>]*\/?>/gi, '\t')
      .replace(/<w:br[^>]*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  ).trim();
}

/**
 * Extracts balanced top-level blocks matching any of `tagNames` inside an XML string
 * without breaking on nested tags of the same name (e.g. nested tables or lists).
 */
export function scanTopLevelXmlBlocks(
  xml: string,
  tagNames: string[]
): Array<{ tag: string; attrs: string; inner: string }> {
  const results: Array<{ tag: string; attrs: string; inner: string }> = [];
  if (!xml || tagNames.length === 0) return results;

  const escapedNames = tagNames.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const openRe = new RegExp(`<(${escapedNames.join('|')})\\b([^>]*?)(\\/)?>`, 'gi');

  let pos = 0;
  while (pos < xml.length) {
    openRe.lastIndex = pos;
    const m = openRe.exec(xml);
    if (!m) break;

    const tag = m[1];
    const attrs = m[2] || '';
    const isSelfClosing = Boolean(m[3]);
    if (isSelfClosing) {
      results.push({ tag, attrs, inner: '' });
      pos = openRe.lastIndex;
      continue;
    }

    const innerStart = openRe.lastIndex;
    const escapedTag = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const stepRe = new RegExp(`<(\\/)?${escapedTag}\\b([^>]*?)(\\/)?>`, 'gi');
    stepRe.lastIndex = innerStart;

    let depth = 1;
    let endIdx = xml.length;
    let nextPos = xml.length;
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

    results.push({ tag, attrs, inner: xml.slice(innerStart, endIdx) });
    pos = nextPos;
  }

  return results;
}

// ============================================================================
// 1. RTF Parser (Skips Destination Groups, Decodes Unicode/Hex, Preserves Basic Formatting)
// ============================================================================
export function parseRtfToMarkdown(rtfText: string, fallbackTitle: string): string {
  const src = String(rtfText || '');
  if (!src.trim()) return `# ${fallbackTitle}\n`;

  const SKIP_DESTINATIONS = new Set([
    'fonttbl',
    'colortbl',
    'stylesheet',
    'info',
    'pict',
    'object',
    'header',
    'footer',
    'headerl',
    'headerr',
    'headerf',
    'footerl',
    'footerr',
    'footerf',
    'listtable',
    'listoverridetable',
    'revtbl',
    'rsidtbl',
    'generator',
    'xmlnstbl',
    'themedata',
    'colorschememapping',
    'latentstyles',
    'datastore',
    'mmathPr',
    'pnseclvl',
    'fldinst',
  ]);

  interface RtfState {
    bold: boolean;
    italic: boolean;
    underline: boolean;
    skip: boolean;
    uc: number;
  }

  const stack: RtfState[] = [{ bold: false, italic: false, underline: false, skip: false, uc: 1 }];
  let cur: RtfState = { ...stack[0] };
  const paragraphs: string[] = [];
  let currentPara: Array<{ text: string; bold: boolean; italic: boolean; underline: boolean }> = [];

  const pushText = (txt: string) => {
    if (cur.skip || !txt) return;
    const last = currentPara[currentPara.length - 1];
    if (
      last &&
      last.bold === cur.bold &&
      last.italic === cur.italic &&
      last.underline === cur.underline
    ) {
      last.text += txt;
    } else {
      currentPara.push({
        text: txt,
        bold: cur.bold,
        italic: cur.italic,
        underline: cur.underline,
      });
    }
  };

  const flushParagraph = () => {
    if (currentPara.length === 0) return;
    const formatted = currentPara
      .map((seg) => {
        let t = seg.text;
        if (!t.trim()) return t;
        const lead = t.match(/^\s*/)?.[0] || '';
        const trail = t.match(/\s*$/)?.[0] || '';
        let core = t.trim();
        if (seg.bold) core = `**${core}**`;
        if (seg.italic) core = `*${core}*`;
        if (seg.underline) core = `<u>${core}</u>`;
        return `${lead}${core}${trail}`;
      })
      .join('')
      .trim();
    if (formatted) paragraphs.push(formatted);
    currentPara = [];
  };

  let i = 0;
  let ignorablePending = false;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '{') {
      stack.push({ ...cur });
      ignorablePending = false;
      i++;
      continue;
    }
    if (ch === '}') {
      cur = stack.pop() || { bold: false, italic: false, underline: false, skip: false, uc: 1 };
      ignorablePending = false;
      i++;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      i++;
      continue;
    }
    if (ch === '\\') {
      i++;
      if (i >= src.length) break;
      const next = src[i];
      if (next === '\\' || next === '{' || next === '}') {
        pushText(next);
        i++;
        continue;
      }
      if (next === '*') {
        ignorablePending = true;
        i++;
        continue;
      }
      if (next === '~') {
        pushText(' ');
        i++;
        continue;
      }
      if (next === '-' || next === '_') {
        pushText('-');
        i++;
        continue;
      }
      if (next === "'" && i + 2 < src.length) {
        const hex = src.slice(i + 1, i + 3);
        const code = parseInt(hex, 16);
        if (Number.isFinite(code)) {
          pushText(String.fromCharCode(code));
        }
        i += 3;
        continue;
      }
      if (next === '\r' || next === '\n') {
        flushParagraph();
        i++;
        continue;
      }

      // Control word
      const cwMatch = /^([a-zA-Z]+)(-?\d+)? ?/.exec(src.slice(i));
      if (cwMatch) {
        const word = cwMatch[1];
        const param = cwMatch[2] !== undefined ? Number(cwMatch[2]) : undefined;
        i += cwMatch[0].length;

        if (ignorablePending) {
          if (SKIP_DESTINATIONS.has(word) || word !== 'fldinst') {
            cur.skip = true;
          }
          ignorablePending = false;
          continue;
        }
        if (SKIP_DESTINATIONS.has(word)) {
          cur.skip = true;
          continue;
        }
        if (cur.skip) continue;

        if (word === 'par' || word === 'page') {
          flushParagraph();
          if (word === 'page') paragraphs.push('<!-- pagebreak -->');
        } else if (word === 'line') {
          pushText('\n');
        } else if (word === 'tab') {
          pushText('    ');
        } else if (word === 'bullet') {
          pushText('- ');
        } else if (word === 'endash') {
          pushText('–');
        } else if (word === 'emdash') {
          pushText('—');
        } else if (word === 'lquote') {
          pushText('‘');
        } else if (word === 'rquote') {
          pushText('’');
        } else if (word === 'ldblquote') {
          pushText('“');
        } else if (word === 'rdblquote') {
          pushText('”');
        } else if (word === 'b') {
          cur.bold = param !== 0;
        } else if (word === 'i') {
          cur.italic = param !== 0;
        } else if (word === 'ul') {
          cur.underline = param !== 0;
        } else if (word === 'ulnone') {
          cur.underline = false;
        } else if (word === 'plain') {
          cur.bold = false;
          cur.italic = false;
          cur.underline = false;
        } else if (word === 'uc' && param !== undefined) {
          cur.uc = Math.max(0, param);
        } else if (word === 'u' && param !== undefined) {
          const codePoint = param < 0 ? param + 65536 : param;
          pushText(String.fromCharCode(codePoint));
          // Skip replacement fallback characters according to \ucN
          let skipped = 0;
          while (skipped < cur.uc && i < src.length) {
            if (src[i] === '\\' && src[i + 1] === "'") {
              i += 4;
            } else if (src[i] === '{' || src[i] === '}') {
              break;
            } else {
              i += 1;
            }
            skipped++;
          }
        }
        continue;
      }

      i++;
      continue;
    }

    pushText(ch);
    i++;
  }

  flushParagraph();
  const output = paragraphs.join('\n\n').trim();
  return output || `# ${fallbackTitle}\n`;
}

// ============================================================================
// 2. HTML / Google Docs Web Export Parser (Headings, Formatting, Links, Images, Tables, Lists)
// ============================================================================
function convertInlineHtmlToMarkdown(fragment: string): string {
  let out = String(fragment || '');
  // Convert inline images first (only safe data:image/* or /api/assets/file/*)
  out = out.replace(/<img\b([^>]*)>/gi, (_m, attrs: string) => {
    const srcMatch = /\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i.exec(attrs);
    const altMatch = /\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    const src = (srcMatch?.[1] || srcMatch?.[2] || '').trim();
    const alt = decodeXmlEntities(altMatch?.[1] || altMatch?.[2] || '').replace(/[\[\]]/g, '').trim();
    if (isSafeEmbeddedImageSrc(src)) {
      return `\n\n![${alt}](${src})\n\n`;
    }
    return alt ? `[${alt}]` : '';
  });

  // Links (sanitized to block javascript:/data: schemes)
  out = out.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_m, attrs: string, inner: string) => {
    const hrefMatch = /\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')/i.exec(attrs);
    const label = convertInlineHtmlToMarkdown(inner).trim();
    if (!label) return '';
    const safeUrl = sanitizeHref(decodeXmlEntities(hrefMatch?.[1] || hrefMatch?.[2] || ''));
    return safeUrl ? `[${label}](${safeUrl})` : label;
  });

  out = out
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_m, c: string) => `\`${stripXmlTags(c)}\``)
    .replace(/<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_m, c: string) => {
      const inner = convertInlineHtmlToMarkdown(c).trim();
      return inner ? `**${inner}**` : '';
    })
    .replace(/<(?:em|i)\b[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, (_m, c: string) => {
      const inner = convertInlineHtmlToMarkdown(c).trim();
      return inner ? `*${inner}*` : '';
    })
    .replace(/<u\b[^>]*>([\s\S]*?)<\/u>/gi, (_m, c: string) => {
      const inner = convertInlineHtmlToMarkdown(c).trim();
      return inner ? `<u>${inner}</u>` : '';
    })
    .replace(/<(?:del|s|strike)\b[^>]*>([\s\S]*?)<\/(?:del|s|strike)>/gi, (_m, c: string) => {
      const inner = convertInlineHtmlToMarkdown(c).trim();
      return inner ? `~~${inner}~~` : '';
    })
    .replace(/<sup\b[^>]*>([\s\S]*?)<\/sup>/gi, (_m, c: string) => {
      const inner = stripXmlTags(c);
      return inner ? `<sup>${inner}</sup>` : '';
    })
    .replace(/<sub\b[^>]*>([\s\S]*?)<\/sub>/gi, (_m, c: string) => {
      const inner = stripXmlTags(c);
      return inner ? `<sub>${inner}</sub>` : '';
    })
    .replace(/<mark\b[^>]*>([\s\S]*?)<\/mark>/gi, (_m, c: string) => {
      const inner = convertInlineHtmlToMarkdown(c).trim();
      return inner ? `<mark style="background:#fef08a;padding:0 3px;border-radius:3px">${inner}</mark>` : '';
    })
    // Strip all remaining HTML tags EXCEPT our safe VZ inline formatting tags
    .replace(/<(?!\/?(?:u|sup|sub|mark)\b)[^>]+>/gi, '');

  return decodeXmlEntities(out).replace(/[ \t]{2,}/g, ' ');
}

function convertHtmlTableToMarkdown(tableInner: string): string {
  const rows: string[][] = [];
  const trBlocks = scanTopLevelXmlBlocks(tableInner, ['tr']);
  for (const tr of trBlocks) {
    const cellBlocks = scanTopLevelXmlBlocks(tr.inner, ['th', 'td']);
    const cells = cellBlocks.map((cell) =>
      convertInlineHtmlToMarkdown(cell.inner).replace(/\r?\n+/g, ' <br> ').replace(/\|/g, '\\|').trim() || ' '
    );
    if (cells.length > 0) rows.push(cells);
  }
  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length));
  const pad = (r: string[]) => Array.from({ length: colCount }, (_, idx) => r[idx] ?? ' ');
  const header = pad(rows[0]);
  const body = rows.slice(1).map(pad);
  return [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => ':---').join(' | ')} |`,
    ...body.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');
}

export function parseHtmlDocToMarkdown(htmlText: string, fallbackTitle: string): string {
  const raw = String(htmlText || '')
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '');

  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(raw);
  let body = bodyMatch ? bodyMatch[1] : raw;

  // Replace tables, preformatted code blocks, blockquotes, lists, headings, and paragraphs cleanly
  const placeholders: string[] = [];
  const stash = (blockMd: string): string => {
    const idx = placeholders.length;
    placeholders.push(blockMd.trim());
    return `\n\n@@VZ_HTML_BLK_${idx}@@\n\n`;
  };

  // 1. Pre/Code blocks
  body = body.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_m, inner: string) => {
    const code = decodeXmlEntities(inner.replace(/<[^>]+>/g, '')).trimEnd();
    return stash(`\`\`\`\n${code}\n\`\`\``);
  });

  // 2. Tables (top-level balanced scan)
  const topTables = scanTopLevelXmlBlocks(body, ['table']);
  if (topTables.length > 0) {
    body = body.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, (tblHtml) => {
      const mdTbl = convertHtmlTableToMarkdown(tblHtml);
      return mdTbl ? stash(mdTbl) : '';
    });
  }

  // 3. Ordered & Unordered lists
  body = body.replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_m, inner: string) => {
    const items = scanTopLevelXmlBlocks(inner, ['li'])
      .map((li, idx) => `${idx + 1}. ${convertInlineHtmlToMarkdown(li.inner).replace(/\s+/g, ' ').trim()}`)
      .filter((line) => !/^\d+\.\s*$/.test(line));
    return items.length > 0 ? stash(items.join('\n')) : '';
  });
  body = body.replace(/<ul\b[^>]*>([\s\S]*?)<\/ul>/gi, (_m, inner: string) => {
    const items = scanTopLevelXmlBlocks(inner, ['li'])
      .map((li) => `- ${convertInlineHtmlToMarkdown(li.inner).replace(/\s+/g, ' ').trim()}`)
      .filter((line) => line !== '-');
    return items.length > 0 ? stash(items.join('\n')) : '';
  });

  // 4. Headings H1–H6 (H5/H6 mapped to #### for VZ Docs TOC)
  body = body.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, lvl: string, inner: string) => {
    const level = Math.min(4, Math.max(1, Number(lvl) || 1));
    const text = convertInlineHtmlToMarkdown(inner).replace(/\s+/g, ' ').trim();
    return text ? stash(`${'#'.repeat(level)} ${text}`) : '';
  });

  // 5. Blockquotes
  body = body.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner: string) => {
    const text = convertInlineHtmlToMarkdown(inner).replace(/\s+/g, ' ').trim();
    return text ? stash(`> ${text}`) : '';
  });

  // 6. Horizontal rules
  body = body.replace(/<hr\b[^>]*\/?>/gi, () => stash('---'));

  // 7. Paragraphs & divs
  body = body.replace(/<(?:p|div|section|article)\b[^>]*>([\s\S]*?)<\/(?:p|div|section|article)>/gi, (_m, inner: string) => {
    if (inner.includes('@@VZ_HTML_BLK_')) return `\n\n${inner}\n\n`;
    const text = convertInlineHtmlToMarkdown(inner).trim();
    return text ? `\n\n${text}\n\n` : '';
  });

  let finalMd = convertInlineHtmlToMarkdown(body);
  finalMd = finalMd.replace(/@@VZ_HTML_BLK_(\d+)@@/g, (_m, idxStr: string) => {
    return placeholders[Number(idxStr)] || '';
  });

  finalMd = finalMd.replace(/\n{3,}/g, '\n\n').trim();
  return finalMd || `# ${fallbackTitle}\n`;
}

// ============================================================================
// 3. Excel (.xlsx), LibreOffice Calc (.ods / .fods), & CSV/TSV -> VZ Sheets
// ============================================================================
export function parseDelimitedToSheetData(rawText: string, delimiter = ','): SheetData {
  const lines = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  const cells: Record<string, string> = {};
  let maxCols = 6;

  lines.slice(0, 500).forEach((line, rIdx) => {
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
    rows: Math.max(15, Math.min(500, lines.length) + 3),
    cells,
  };
}

export function parseOdsXmlToSheetData(contentXml: string): SheetData {
  const cells: Record<string, string> = {};
  const rowRegex = /<table:table-row\b([^>]*)>([\s\S]*?)<\/table:table-row>/gi;
  let rIdx = 0;
  let maxCols = 6;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(contentXml)) !== null && rIdx < 500) {
    const rowAttrs = rowMatch[1] || '';
    const rowInner = rowMatch[2] || '';
    const rowRepMatch = rowAttrs.match(/table:number-rows-repeated="(\d+)"/i);
    const rowRepeat = Number(rowRepMatch?.[1] || 1);

    const cellRegex = /<table:table-cell\b([^>]*)(?:\/>|>([\s\S]*?)<\/table:table-cell>)/gi;
    const rowValues: Array<{ col: number; val: string }> = [];
    let cIdx = 0;
    let cellMatch: RegExpExecArray | null;

    while ((cellMatch = cellRegex.exec(rowInner)) !== null && cIdx < 26) {
      const attrs = cellMatch[1] || '';
      const cellInner = cellMatch[2] || '';
      const repeatMatch = attrs.match(/table:number-columns-repeated="(\d+)"/i);
      const rawRepeat = Math.max(1, Number(repeatMatch?.[1] || 1));

      const formulaMatch = attrs.match(/table:formula="of:([^"]+)"/i);
      const textVal = stripXmlTags(cellInner);
      const officeValMatch =
        attrs.match(/office:value="([^"]+)"/i) ||
        attrs.match(/office:date-value="([^"]+)"/i) ||
        attrs.match(/office:boolean-value="([^"]+)"/i);

      let cellValue = '';
      if (formulaMatch) {
        const cleanFormula = decodeXmlEntities(formulaMatch[1])
          .replace(/\[\.([A-Z]+\d+)\]/gi, '$1')
          .replace(/\[\.([A-Z]+\d+):\.([A-Z]+\d+)\]/gi, '$1:$2');
        cellValue = cleanFormula.startsWith('=') ? cleanFormula : `=${cleanFormula}`;
      } else if (textVal) {
        cellValue = textVal;
      } else if (officeValMatch) {
        cellValue = decodeXmlEntities(officeValMatch[1]);
      }

      // Skip huge trailing empty column repeats without inflating maxCols
      if (!cellValue && rawRepeat > 26) {
        break;
      }

      const cappedRepeat = Math.min(26 - cIdx, rawRepeat);
      for (let k = 0; k < cappedRepeat && cIdx < 26; k++) {
        if (cellValue) {
          rowValues.push({ col: cIdx, val: cellValue });
          maxCols = Math.max(maxCols, cIdx + 1);
        }
        cIdx++;
      }
    }

    if (rowValues.length === 0) {
      // Skip large empty row blocks cleanly
      if (rowRepeat > 20) continue;
      rIdx += rowRepeat;
      continue;
    }

    const effectiveRowRepeat = Math.min(25, Math.max(1, rowRepeat));
    for (let rr = 0; rr < effectiveRowRepeat && rIdx < 500; rr++) {
      for (const item of rowValues) {
        cells[formatCellRef(item.col, rIdx)] = item.val;
      }
      rIdx++;
    }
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
    if (colIdx < 0 || colIdx >= 26 || rowNum < 1 || rowNum > 500) continue;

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
    } else if (cellType === 'b' && vMatch) {
      val = vMatch[1].trim() === '1' ? 'TRUE' : 'FALSE';
    } else if ((cellType === 'str' || cellType === 'e') && vMatch) {
      val = decodeXmlEntities(vMatch[1].trim());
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
// 4. PowerPoint (.pptx) & LibreOffice Impress (.odp / .fodp) -> VZ Presentations
// ============================================================================
export function parseOdpXmlToSlidesMarkdown(
  contentXml: string,
  fallbackTitle: string,
  imageMap?: Record<string, string>
): string {
  const slides: string[] = [];
  const pages = scanTopLevelXmlBlocks(contentXml, ['draw:page']);

  for (const page of pages) {
    const pageInner = page.inner;
    const parts: string[] = [];
    let slideTitle = '';

    // 1. Extract embedded images in this slide
    const slideImages: string[] = [];
    if (imageMap) {
      const imgRegex = /<draw:image\b[^>]*xlink:href="([^"]+)"[^>]*\/?>/gi;
      let im: RegExpExecArray | null;
      while ((im = imgRegex.exec(pageInner)) !== null) {
        const href = im[1].replace(/^\.\//, '');
        const resolved = imageMap[href] || imageMap[`/${href}`];
        if (resolved) slideImages.push(`![](${resolved})`);
      }
    }

    // 2. Extract tables on this slide
    const tables = scanTopLevelXmlBlocks(pageInner, ['table:table']);
    const tableMds: string[] = [];
    for (const tbl of tables) {
      const rows: string[][] = [];
      for (const tr of scanTopLevelXmlBlocks(tbl.inner, ['table:table-row'])) {
        const cells = scanTopLevelXmlBlocks(tr.inner, ['table:table-cell']).map(
          (c) => stripXmlTags(c.inner).replace(/\|/g, '\\|') || ' '
        );
        if (cells.length > 0) rows.push(cells);
      }
      if (rows.length > 0) {
        const cols = Math.max(...rows.map((r) => r.length));
        const pad = (r: string[]) => Array.from({ length: cols }, (_, i) => r[i] ?? ' ');
        tableMds.push(
          [
            `| ${pad(rows[0]).join(' | ')} |`,
            `| ${pad(rows[0]).map(() => ':---').join(' | ')} |`,
            ...rows.slice(1).map((r) => `| ${pad(r).join(' | ')} |`),
          ].join('\n')
        );
      }
    }

    // 3. Extract text frames (strip table XML so table cells aren't duplicated as bullets)
    const withoutTables = pageInner.replace(/<table:table\b[\s\S]*?<\/table:table>/gi, '');
    const frames = scanTopLevelXmlBlocks(withoutTables, ['draw:frame']);
    for (const frame of frames) {
      const isTitleFrame = /presentation:class="(?:title|subtitle)"/i.test(frame.attrs);
      const pBlocks = scanTopLevelXmlBlocks(frame.inner, ['text:p', 'text:h']);
      for (const p of pBlocks) {
        const t = stripXmlTags(p.inner);
        if (!t) continue;
        if (!slideTitle && isTitleFrame) {
          slideTitle = t;
        } else {
          parts.push(t);
        }
      }
    }

    // Fallback if text wasn't inside draw:frame
    if (!slideTitle && parts.length === 0) {
      const pBlocks = scanTopLevelXmlBlocks(withoutTables, ['text:p', 'text:h']);
      for (const p of pBlocks) {
        const t = stripXmlTags(p.inner);
        if (t) parts.push(t);
      }
    }

    if (!slideTitle && parts.length > 0) {
      slideTitle = parts.shift() || '';
    }

    if (slideTitle || parts.length > 0 || tableMds.length > 0 || slideImages.length > 0) {
      const slideSections: string[] = [];
      if (slideTitle) slideSections.push(`# ${slideTitle}`);
      for (const l of parts) {
        slideSections.push(l.startsWith('-') ? l : `- ${l}`);
      }
      slideSections.push(...tableMds);
      slideSections.push(...slideImages);
      slides.push(slideSections.join('\n\n'));
    }
  }

  if (slides.length === 0) {
    return `# ${fallbackTitle}\n\n- Slide hasil konversi otomatis ke ekosistem VZ Presentations`;
  }
  return slides.join('\n\n---\n\n');
}

export function parsePptxSlideXmlToMarkdown(
  slideXml: string,
  slideIndex: number,
  relsMap?: Record<string, string>,
  hyperlinkMap?: Record<string, string>
): string {
  let slideTitle = '';
  const bullets: string[] = [];
  const tables: string[] = [];
  const images: string[] = [];

  const parseDrawingParagraph = (pInner: string): string => {
    const pieces: string[] = [];
    const rRegex = /<a:r\b[^>]*>([\s\S]*?)<\/a:r>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = rRegex.exec(pInner)) !== null) {
      const rInner = rm[1] || '';
      const rPr = rInner.match(/<a:rPr\b([^>]*)>([\s\S]*?)<\/a:rPr>/i);
      const rPrAttrs = rPr?.[1] || '';
      const rPrInner = rPr?.[2] || '';
      const tMatches = [...rInner.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi)];
      let txt = tMatches.map((m) => decodeXmlEntities(m[1] || '')).join('');
      if (!txt) continue;

      const isBold = /\bb="(?:1|true)"/i.test(rPrAttrs);
      const isItalic = /\bi="(?:1|true)"/i.test(rPrAttrs);
      const hlinkMatch = rPrInner.match(/<a:hlinkClick\b[^>]*r:id="([^"]+)"/i);

      if (txt.trim()) {
        const lead = txt.match(/^\s*/)?.[0] || '';
        const trail = txt.match(/\s*$/)?.[0] || '';
        let core = txt.trim();
        if (isBold) core = `**${core}**`;
        if (isItalic) core = `*${core}*`;
        if (hlinkMatch && hyperlinkMap?.[hlinkMatch[1]]) {
          const safeUrl = sanitizeHref(hyperlinkMap[hlinkMatch[1]]);
          if (safeUrl) core = `[${core}](${safeUrl})`;
        }
        txt = `${lead}${core}${trail}`;
      }
      pieces.push(txt);
    }
    return pieces.join('').trim();
  };

  // 1. Parse shapes (<p:sp>) — distinguish title/ctrTitle placeholders from body bullets
  const shapes = scanTopLevelXmlBlocks(slideXml, ['p:sp']);
  for (const sp of shapes) {
    const isTitleShape = /<p:ph\b[^>]*type="(?:title|ctrTitle)"/i.test(sp.inner);
    const pBlocks = scanTopLevelXmlBlocks(sp.inner, ['a:p']);
    for (const p of pBlocks) {
      const line = parseDrawingParagraph(p.inner);
      if (!line) continue;
      if (isTitleShape && !slideTitle) {
        slideTitle = line.replace(/^\*\*(.*)\*\*$/, '$1');
      } else {
        const lvlMatch = p.inner.match(/<a:pPr\b[^>]*lvl="(\d+)"/i);
        const lvl = Number(lvlMatch?.[1] || 0);
        const indent = lvl > 0 ? '  '.repeat(Math.min(3, lvl)) : '';
        bullets.push(`${indent}- ${line}`);
      }
    }
  }

  // 2. Parse tables (<a:tbl>)
  const tblBlocks = scanTopLevelXmlBlocks(slideXml, ['a:tbl']);
  for (const tbl of tblBlocks) {
    const rows: string[][] = [];
    for (const tr of scanTopLevelXmlBlocks(tbl.inner, ['a:tr'])) {
      const cells = scanTopLevelXmlBlocks(tr.inner, ['a:tc']).map((tc) => {
        const ps = scanTopLevelXmlBlocks(tc.inner, ['a:p'])
          .map((p) => parseDrawingParagraph(p.inner))
          .filter(Boolean);
        return ps.join(' <br> ').replace(/\|/g, '\\|') || ' ';
      });
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length > 0) {
      const cols = Math.max(...rows.map((r) => r.length));
      const pad = (r: string[]) => Array.from({ length: cols }, (_, i) => r[i] ?? ' ');
      tables.push(
        [
          `| ${pad(rows[0]).join(' | ')} |`,
          `| ${pad(rows[0]).map(() => ':---').join(' | ')} |`,
          ...rows.slice(1).map((r) => `| ${pad(r).join(' | ')} |`),
        ].join('\n')
      );
    }
  }

  // 3. Parse embedded pictures (<p:pic> / a:blip r:embed)
  if (relsMap) {
    const seen = new Set<string>();
    const blipRegex = /<a:blip\b[^>]*r:embed="([^"]+)"/gi;
    let bm: RegExpExecArray | null;
    while ((bm = blipRegex.exec(slideXml)) !== null) {
      const rId = bm[1];
      const src = relsMap[rId];
      if (src && !seen.has(rId)) {
        seen.add(rId);
        images.push(`![](${src})`);
      }
    }
  }

  // Fallback if XML wasn't wrapped in <p:sp> (e.g. minimal unit-test XML)
  if (!slideTitle && bullets.length === 0 && tables.length === 0 && images.length === 0) {
    const lines: string[] = [];
    const pBlocks = scanTopLevelXmlBlocks(slideXml, ['a:p']);
    for (const p of pBlocks) {
      const tMatches = [...p.inner.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi)];
      const line = tMatches.map((m) => decodeXmlEntities(m[1] || '')).join('').trim();
      if (line) lines.push(line);
    }
    if (lines.length === 0) return `# Slide ${slideIndex + 1}`;
    const [first, ...rest] = lines;
    return [`# ${first}`, ...rest.map((b) => `- ${b}`)].join('\n\n');
  }

  const sections: string[] = [`# ${slideTitle || `Slide ${slideIndex + 1}`}`];
  if (bullets.length > 0) sections.push(bullets.join('\n'));
  sections.push(...tables);
  sections.push(...images);
  return sections.join('\n\n');
}

// ============================================================================
// 5. Real Vector Parsers: SVG (.svg) & LibreOffice Draw (.odg / .fodg) -> VZ Draw
// ============================================================================
function parseCssColor(raw?: string, fallback = '#2563EB'): string {
  const clean = String(raw || '').trim();
  if (!clean || clean === 'none' || clean === 'transparent') return 'transparent';
  if (/^#[0-9a-fA-F]{3,8}$/.test(clean)) return clean;
  if (/^rgba?\(/i.test(clean)) return clean;
  const named: Record<string, string> = {
    black: '#0f172a',
    white: '#ffffff',
    red: '#ef4444',
    blue: '#2563eb',
    green: '#16a34a',
    yellow: '#eab308',
    orange: '#f97316',
    purple: '#9333ea',
    gray: '#64748b',
    grey: '#64748b',
  };
  return named[clean.toLowerCase()] || fallback;
}

function getXmlAttr(attrs: string, name: string): string {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(attrs);
  return m ? decodeXmlEntities(m[1] ?? m[2] ?? '') : '';
}

function parseSvgUnitToPx(raw: string, fallback = 0): number {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return fallback;
  const m = /^(-?[\d.]+)(px|pt|cm|mm|in)?$/i.exec(trimmed);
  if (!m) return fallback;
  const v = Number(m[1]);
  if (!Number.isFinite(v)) return fallback;
  const unit = (m[2] || 'px').toLowerCase();
  if (unit === 'in') return v * 96;
  if (unit === 'cm') return (v * 96) / 2.54;
  if (unit === 'mm') return (v * 96) / 25.4;
  if (unit === 'pt') return (v * 96) / 72;
  return v;
}

function extractStyleProp(styleStr: string, prop: string): string {
  const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'i').exec(styleStr);
  return m ? m[1].trim() : '';
}

/**
 * Parses a real SVG document into VZ Draw `DrawData` primitives (`rect`, `ellipse`, `line`, `path`, `text`),
 * normalizing viewBox coordinates cleanly onto VZ Draw's 960×540 canvas.
 */
export function parseSvgToDrawData(svgText: string, fallbackTitle = 'SVG Vector'): DrawData {
  const raw = String(svgText || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');

  const svgTag = /<svg\b([^>]*)>/i.exec(raw);
  const svgAttrs = svgTag?.[1] || '';
  const viewBoxRaw = getXmlAttr(svgAttrs, 'viewBox');
  let vbX = 0;
  let vbY = 0;
  let vbW = parseSvgUnitToPx(getXmlAttr(svgAttrs, 'width'), 960) || 960;
  let vbH = parseSvgUnitToPx(getXmlAttr(svgAttrs, 'height'), 540) || 540;
  if (viewBoxRaw) {
    const nums = viewBoxRaw
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter(Number.isFinite);
    if (nums.length === 4 && nums[2] > 0 && nums[3] > 0) {
      [vbX, vbY, vbW, vbH] = nums;
    }
  }

  const canvasW = 960;
  const canvasH = 540;
  const scale = Math.min(canvasW / Math.max(1, vbW), canvasH / Math.max(1, vbH));
  const offsetX = (canvasW - vbW * scale) / 2;
  const offsetY = (canvasH - vbH * scale) / 2;
  const sx = (x: number) => Math.round((x - vbX) * scale + offsetX);
  const sy = (y: number) => Math.round((y - vbY) * scale + offsetY);
  const sw = (v: number) => Math.max(2, Math.round(v * scale));

  const shapes: DrawShape[] = [];
  let background = '#FFFFFF';
  const MAX_SHAPES = 180;

  const elemRegex =
    /<(rect|circle|ellipse|line|polyline|polygon|path|text)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/gi;
  let m: RegExpExecArray | null;

  while ((m = elemRegex.exec(raw)) !== null && shapes.length < MAX_SHAPES) {
    const tag = m[1].toLowerCase();
    const attrs = m[2] || '';
    const inner = m[3] || '';
    const style = getXmlAttr(attrs, 'style');

    const fillRaw = getXmlAttr(attrs, 'fill') || extractStyleProp(style, 'fill');
    const strokeRaw = getXmlAttr(attrs, 'stroke') || extractStyleProp(style, 'stroke');
    const swRaw = getXmlAttr(attrs, 'stroke-width') || extractStyleProp(style, 'stroke-width');
    const opacityRaw = getXmlAttr(attrs, 'opacity') || extractStyleProp(style, 'opacity');

    const fill = parseCssColor(fillRaw, tag === 'line' ? 'transparent' : '#EFF6FF');
    const stroke = parseCssColor(strokeRaw, tag === 'text' ? 'transparent' : '#2563EB');
    const strokeWidth = Math.max(1, Math.min(16, Math.round(parseSvgUnitToPx(swRaw, 2))));
    const opacity = opacityRaw ? Math.max(0.05, Math.min(1, Number(opacityRaw) || 1)) : 1;
    const id = `svg-${shapes.length + 1}`;

    if (tag === 'rect') {
      const x = parseSvgUnitToPx(getXmlAttr(attrs, 'x'), 0);
      const y = parseSvgUnitToPx(getXmlAttr(attrs, 'y'), 0);
      const w = parseSvgUnitToPx(getXmlAttr(attrs, 'width'), 120);
      const h = parseSvgUnitToPx(getXmlAttr(attrs, 'height'), 80);
      // Detect full-canvas background rect
      if (shapes.length === 0 && x <= vbX + 1 && y <= vbY + 1 && w >= vbW * 0.98 && h >= vbH * 0.98 && fill !== 'transparent') {
        background = fill;
        continue;
      }
      shapes.push({
        id,
        kind: 'rect',
        x: sx(x),
        y: sy(y),
        w: sw(w),
        h: sw(h),
        stroke: stroke === 'transparent' ? fill : stroke,
        fill,
        strokeWidth,
        opacity,
      });
    } else if (tag === 'circle') {
      const cx = parseSvgUnitToPx(getXmlAttr(attrs, 'cx'), 0);
      const cy = parseSvgUnitToPx(getXmlAttr(attrs, 'cy'), 0);
      const r = parseSvgUnitToPx(getXmlAttr(attrs, 'r'), 40);
      shapes.push({
        id,
        kind: 'ellipse',
        x: sx(cx - r),
        y: sy(cy - r),
        w: sw(r * 2),
        h: sw(r * 2),
        stroke: stroke === 'transparent' ? fill : stroke,
        fill,
        strokeWidth,
        opacity,
      });
    } else if (tag === 'ellipse') {
      const cx = parseSvgUnitToPx(getXmlAttr(attrs, 'cx'), 0);
      const cy = parseSvgUnitToPx(getXmlAttr(attrs, 'cy'), 0);
      const rx = parseSvgUnitToPx(getXmlAttr(attrs, 'rx'), 50);
      const ry = parseSvgUnitToPx(getXmlAttr(attrs, 'ry'), 35);
      shapes.push({
        id,
        kind: 'ellipse',
        x: sx(cx - rx),
        y: sy(cy - ry),
        w: sw(rx * 2),
        h: sw(ry * 2),
        stroke: stroke === 'transparent' ? fill : stroke,
        fill,
        strokeWidth,
        opacity,
      });
    } else if (tag === 'line') {
      const x1 = parseSvgUnitToPx(getXmlAttr(attrs, 'x1'), 0);
      const y1 = parseSvgUnitToPx(getXmlAttr(attrs, 'y1'), 0);
      const x2 = parseSvgUnitToPx(getXmlAttr(attrs, 'x2'), 100);
      const y2 = parseSvgUnitToPx(getXmlAttr(attrs, 'y2'), 0);
      shapes.push({
        id,
        kind: 'line',
        x: sx(x1),
        y: sy(y1),
        w: Math.round((x2 - x1) * scale),
        h: Math.round((y2 - y1) * scale),
        stroke: stroke === 'transparent' ? '#0f172a' : stroke,
        fill: 'transparent',
        strokeWidth,
        opacity,
      });
    } else if (tag === 'polyline' || tag === 'polygon') {
      const ptsRaw = getXmlAttr(attrs, 'points').trim();
      const nums = ptsRaw.split(/[\s,]+/).map(Number).filter(Number.isFinite);
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i + 1 < nums.length; i += 2) {
        pts.push({ x: sx(nums[i]), y: sy(nums[i + 1]) });
      }
      if (tag === 'polygon' && pts.length > 2) {
        pts.push({ ...pts[0] });
      }
      if (pts.length >= 2) {
        const xs = pts.map((p) => p.x);
        const ys = pts.map((p) => p.y);
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        shapes.push({
          id,
          kind: 'path',
          x: minX,
          y: minY,
          w: Math.max(4, Math.max(...xs) - minX),
          h: Math.max(4, Math.max(...ys) - minY),
          stroke: stroke === 'transparent' ? fill : stroke,
          fill: tag === 'polygon' ? fill : 'transparent',
          strokeWidth,
          opacity,
          points: pts,
        });
      }
    } else if (tag === 'path') {
      const d = getXmlAttr(attrs, 'd');
      // Extract coordinate pairs from M/L/H/V/C/Q commands to build an editable polyline path
      const pts: Array<{ x: number; y: number }> = [];
      const cmdRegex = /([MLHVCSQTAZmlhvcsqtaz])([^MLHVCSQTAZmlhvcsqtaz]*)/g;
      let curX = 0;
      let curY = 0;
      let cm: RegExpExecArray | null;
      while ((cm = cmdRegex.exec(d)) !== null && pts.length < 120) {
        const cmd = cm[1];
        const nums = (cm[2].match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number);
        if (cmd === 'M' || cmd === 'L') {
          for (let i = 0; i + 1 < nums.length; i += 2) {
            curX = nums[i];
            curY = nums[i + 1];
            pts.push({ x: sx(curX), y: sy(curY) });
          }
        } else if (cmd === 'm' || cmd === 'l') {
          for (let i = 0; i + 1 < nums.length; i += 2) {
            curX += nums[i];
            curY += nums[i + 1];
            pts.push({ x: sx(curX), y: sy(curY) });
          }
        } else if (cmd === 'H' && nums.length > 0) {
          curX = nums[0];
          pts.push({ x: sx(curX), y: sy(curY) });
        } else if (cmd === 'h' && nums.length > 0) {
          curX += nums[0];
          pts.push({ x: sx(curX), y: sy(curY) });
        } else if (cmd === 'V' && nums.length > 0) {
          curY = nums[0];
          pts.push({ x: sx(curX), y: sy(curY) });
        } else if (cmd === 'v' && nums.length > 0) {
          curY += nums[0];
          pts.push({ x: sx(curX), y: sy(curY) });
        } else if ((cmd === 'C' || cmd === 'Q') && nums.length >= 2) {
          curX = nums[nums.length - 2];
          curY = nums[nums.length - 1];
          pts.push({ x: sx(curX), y: sy(curY) });
        } else if ((cmd === 'c' || cmd === 'q') && nums.length >= 2) {
          curX += nums[nums.length - 2];
          curY += nums[nums.length - 1];
          pts.push({ x: sx(curX), y: sy(curY) });
        } else if ((cmd === 'Z' || cmd === 'z') && pts.length > 1) {
          pts.push({ ...pts[0] });
        }
      }
      if (pts.length >= 2) {
        const xs = pts.map((p) => p.x);
        const ys = pts.map((p) => p.y);
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        shapes.push({
          id,
          kind: 'path',
          x: minX,
          y: minY,
          w: Math.max(4, Math.max(...xs) - minX),
          h: Math.max(4, Math.max(...ys) - minY),
          stroke: stroke === 'transparent' ? fill : stroke,
          fill,
          strokeWidth,
          opacity,
          points: pts,
        });
      }
    } else if (tag === 'text') {
      const txt = stripXmlTags(inner);
      if (!txt) continue;
      const x = parseSvgUnitToPx(getXmlAttr(attrs, 'x'), 40);
      const y = parseSvgUnitToPx(getXmlAttr(attrs, 'y'), 40);
      const fsRaw = getXmlAttr(attrs, 'font-size') || extractStyleProp(style, 'font-size');
      const fontSize = Math.max(10, Math.min(72, Math.round(parseSvgUnitToPx(fsRaw, 16) * scale)));
      shapes.push({
        id,
        kind: 'text',
        x: sx(x),
        y: Math.max(8, sy(y) - fontSize),
        w: Math.max(80, Math.min(820, txt.length * Math.round(fontSize * 0.65))),
        h: Math.max(28, Math.round(fontSize * 1.5)),
        stroke: 'transparent',
        fill: 'transparent',
        strokeWidth: 1,
        text: txt,
        fontSize,
        textColor: fill === 'transparent' ? '#0f172a' : fill,
      });
    }
  }

  if (shapes.length === 0) {
    shapes.push({
      id: 'svg-fallback-1',
      kind: 'rect',
      x: 160,
      y: 120,
      w: 640,
      h: 240,
      stroke: '#2563EB',
      fill: '#EFF6FF',
      strokeWidth: 2,
      text: fallbackTitle,
    });
  }

  return {
    width: canvasW,
    height: canvasH,
    background,
    showGrid: true,
    shapes,
  };
}

/**
 * Parses a LibreOffice Draw (`.odg` / `.fodg`) `content.xml` into native VZ Draw `DrawData`.
 */
export function parseOdgToDrawData(contentXml: string, fallbackTitle = 'LibreOffice Draw'): DrawData {
  const xml = String(contentXml || '');
  // Collect graphic style colors (draw:fill-color / svg:stroke-color)
  const styleColors = new Map<string, { fill?: string; stroke?: string }>();
  const styleRe = /<style:style\b[^>]*style:name="([^"]+)"[^>]*>([\s\S]*?)<\/style:style>/gi;
  let sm: RegExpExecArray | null;
  while ((sm = styleRe.exec(xml)) !== null) {
    const fillMatch = sm[2].match(/draw:fill-color="(#[0-9a-fA-F]{3,8})"/i);
    const strokeMatch = sm[2].match(/svg:stroke-color="(#[0-9a-fA-F]{3,8})"/i);
    if (fillMatch || strokeMatch) {
      styleColors.set(sm[1], { fill: fillMatch?.[1], stroke: strokeMatch?.[1] });
    }
  }

  const shapes: DrawShape[] = [];
  const scale = 0.85; // ~cm/in to 960x540 canvas
  const unitPx = (v: string, fb = 0) => Math.round(parseSvgUnitToPx(v, fb) * scale);

  const pages = scanTopLevelXmlBlocks(xml, ['draw:page']);
  const targetXml = pages[0]?.inner || xml;

  const elemRe =
    /<(draw:rect|draw:ellipse|draw:circle|draw:line|draw:custom-shape|draw:frame)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/gi;
  let m: RegExpExecArray | null;
  while ((m = elemRe.exec(targetXml)) !== null && shapes.length < 160) {
    const tag = m[1].toLowerCase();
    const attrs = m[2] || '';
    const inner = m[3] || '';
    const styleName = getXmlAttr(attrs, 'draw:style-name');
    const styleCol = styleColors.get(styleName);
    const fill = styleCol?.fill || '#EFF6FF';
    const stroke = styleCol?.stroke || '#2563EB';
    const text = stripXmlTags(inner);
    const id = `odg-${shapes.length + 1}`;

    if (tag === 'draw:line') {
      const x1 = unitPx(getXmlAttr(attrs, 'svg:x1'), 40);
      const y1 = unitPx(getXmlAttr(attrs, 'svg:y1'), 40);
      const x2 = unitPx(getXmlAttr(attrs, 'svg:x2'), 240);
      const y2 = unitPx(getXmlAttr(attrs, 'svg:y2'), 40);
      shapes.push({
        id,
        kind: 'line',
        x: x1,
        y: y1,
        w: x2 - x1,
        h: y2 - y1,
        stroke,
        fill: 'transparent',
        strokeWidth: 2,
      });
    } else if (tag === 'draw:ellipse' || tag === 'draw:circle') {
      shapes.push({
        id,
        kind: 'ellipse',
        x: unitPx(getXmlAttr(attrs, 'svg:x'), 80),
        y: unitPx(getXmlAttr(attrs, 'svg:y'), 80),
        w: Math.max(24, unitPx(getXmlAttr(attrs, 'svg:width'), 120)),
        h: Math.max(24, unitPx(getXmlAttr(attrs, 'svg:height'), 120)),
        stroke,
        fill,
        strokeWidth: 2,
        ...(text ? { text } : {}),
      });
    } else if (tag === 'draw:frame') {
      if (!text) continue;
      shapes.push({
        id,
        kind: 'text',
        x: unitPx(getXmlAttr(attrs, 'svg:x'), 80),
        y: unitPx(getXmlAttr(attrs, 'svg:y'), 80),
        w: Math.max(120, unitPx(getXmlAttr(attrs, 'svg:width'), 280)),
        h: Math.max(36, unitPx(getXmlAttr(attrs, 'svg:height'), 56)),
        stroke: 'transparent',
        fill: 'transparent',
        strokeWidth: 1,
        text,
        fontSize: 16,
        textColor: '#0f172a',
      });
    } else {
      shapes.push({
        id,
        kind: 'rect',
        x: unitPx(getXmlAttr(attrs, 'svg:x'), 80),
        y: unitPx(getXmlAttr(attrs, 'svg:y'), 80),
        w: Math.max(36, unitPx(getXmlAttr(attrs, 'svg:width'), 220)),
        h: Math.max(28, unitPx(getXmlAttr(attrs, 'svg:height'), 100)),
        stroke,
        fill,
        strokeWidth: 2,
        ...(text ? { text } : {}),
      });
    }
  }

  if (shapes.length === 0) {
    shapes.push({
      id: 'odg-fallback-1',
      kind: 'rect',
      x: 160,
      y: 120,
      w: 640,
      h: 240,
      stroke: '#2563EB',
      fill: '#EFF6FF',
      strokeWidth: 2,
      text: fallbackTitle,
    });
  }

  return {
    width: 960,
    height: 540,
    background: '#FFFFFF',
    showGrid: true,
    shapes,
  };
}
