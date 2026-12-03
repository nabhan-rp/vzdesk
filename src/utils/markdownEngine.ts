export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'underline'; value: string }
  | { type: 'strike'; value: string }
  | { type: 'doubleStrike'; value: string }
  | { type: 'sup'; value: string }
  | { type: 'sub'; value: string }
  | { type: 'highlight'; value: string; color: string }
  | { type: 'color'; value: string; color: string }
  | { type: 'fontSize'; value: string; sizePt: number }
  | { type: 'fontFamily'; value: string; font: string }
  | { type: 'latex'; value: string; display: boolean }
  | { type: 'cite'; key: string }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; href: string };

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'paragraph'; text: string; align?: 'left' | 'center' | 'right' | 'justify'; indent?: number }
  | { type: 'blockquote'; text: string }
  | { type: 'code'; language: string; code: string }
  | { type: 'ul'; items: string[]; bulletStyle?: string }
  | { type: 'ol'; items: string[]; numStyle?: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'rawHtmlBlock'; html: string }
  | { type: 'hr' };

const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|avif|jxl|gif|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/i;
const SAFE_R2_ASSET_RE = /^\/api\/assets\/file\/[A-Za-z0-9._-]+$/i;

export function isSafeEmbeddedImageSrc(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  return SAFE_DATA_IMAGE_RE.test(trimmed) || SAFE_R2_ASSET_RE.test(trimmed);
}

export function sanitizeInlineHexColor(raw: string, fallback = '#fef08a'): string {
  const clean = (raw || '').trim();
  return SAFE_HEX_COLOR_RE.test(clean) ? clean : fallback;
}

export function sanitizeFontFamilyToken(raw: string): string {
  return String(raw || '')
    .replace(/[<>"\\;{}]/g, '')
    .trim()
    .slice(0, 120) || 'Inter, sans-serif';
}

export function sanitizeHref(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Strips inline HTML & Markdown wrappers into clean human-readable plain text
 * (used for slide thumbnails, TOC previews, and word counts).
 */
export function stripInlineMarkupToPlainText(input: string): string {
  let text = String(input || '');
  let prev = '';
  let guard = 0;
  while (text !== prev && guard < 8) {
    prev = text;
    guard++;
    text = text
      .replace(/<\/?(?:span|mark|u|sup|sub|strong|b|em|i|del|s|strike|code|font|a|p|div)[^>]*>/gi, '')
      .replace(/~~~([^~]+)~~~/g, '$1')
      .replace(/~~([^~]+)~~/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  }
  return text.replace(/\s+/g, ' ').trim();
}

type InlineSpanKind =
  | { type: 'color'; color: string }
  | { type: 'fontSize'; sizePt: number }
  | { type: 'fontFamily'; font: string }
  | { type: 'doubleStrike' }
  | { type: 'highlight'; color: string }
  | { type: 'underline' }
  | { type: 'strike' }
  | { type: 'plain' };

function parseCssColorHexLoose(raw: string): string | null {
  const clean = (raw || '').trim();
  if (SAFE_HEX_COLOR_RE.test(clean)) return clean.toLowerCase();
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+)?\s*\)$/i.exec(clean);
  if (rgb) {
    const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
    return `#${toHex(Number(rgb[1]))}${toHex(Number(rgb[2]))}${toHex(Number(rgb[3]))}`;
  }
  return null;
}

function classifySpanOpenTag(openTag: string): InlineSpanKind[] {
  const attrs = openTag;
  const styles: InlineSpanKind[] = [];
  const styleAttrMatch = /style\s*=\s*"([^"]*)"/i.exec(attrs) || /style\s*=\s*'([^']*)'/i.exec(attrs);
  const styleStr = styleAttrMatch ? styleAttrMatch[1] : '';

  const doubleStrikeMatch =
    /data-vz-double-strike\s*=\s*"true"/i.test(attrs) ||
    /text-decoration\s*:\s*[^;"]*line-through[^;"]*double/i.test(styleStr) ||
    (/text-decoration[^:]*:\s*[^;"]*line-through/i.test(styleStr) && /double/i.test(styleStr));
  if (doubleStrikeMatch) {
    styles.push({ type: 'doubleStrike' });
  } else {
    if (/text-decoration[^:]*:\s*[^;"]*underline/i.test(styleStr)) {
      styles.push({ type: 'underline' });
    }
    if (/text-decoration[^:]*:\s*[^;"]*line-through/i.test(styleStr)) {
      styles.push({ type: 'strike' });
    }
  }

  const fontFamMatch = /font-family\s*:\s*([^;"]+)/i.exec(styleStr);
  const dataFontMatch = /data-vz-font\s*=\s*"([^"]+)"/i.exec(attrs);
  if (fontFamMatch) {
    styles.push({ type: 'fontFamily', font: sanitizeFontFamilyToken(fontFamMatch[1]) });
  } else if (dataFontMatch) {
    styles.push({ type: 'fontFamily', font: sanitizeFontFamilyToken(dataFontMatch[1]) });
  }

  const fontSizeMatch = /font-size\s*:\s*(\d{1,2})(?:\.\d+)?pt/i.exec(styleStr);
  const dataSizeMatch = /data-vz-fontsize\s*=\s*"(\d{1,2})"/i.exec(attrs);
  if (fontSizeMatch || dataSizeMatch) {
    const pt = Math.max(8, Math.min(72, Number(fontSizeMatch?.[1] || dataSizeMatch?.[1]) || 12));
    styles.push({ type: 'fontSize', sizePt: pt });
  }

  // Match `color:` but NOT `background-color:`
  const colorStyleMatch = /(?:^|;)\s*color\s*:\s*([^;"]+)/i.exec(styleStr);
  const dataColorMatch = /data-vz-color\s*=\s*"([^"]+)"/i.exec(attrs);
  const resolvedColor =
    parseCssColorHexLoose(colorStyleMatch?.[1] || '') ||
    parseCssColorHexLoose(dataColorMatch?.[1] || '');
  if (resolvedColor) {
    styles.push({ type: 'color', color: sanitizeInlineHexColor(resolvedColor, '#0f172a') });
  }

  const bgStyleMatch = /background(?:-color)?\s*:\s*([^;"]+)/i.exec(styleStr);
  const dataHlMatch = /data-vz-highlight\s*=\s*"([^"]+)"/i.exec(attrs);
  const resolvedBg =
    parseCssColorHexLoose(bgStyleMatch?.[1] || '') ||
    parseCssColorHexLoose(dataHlMatch?.[1] || '');
  if (resolvedBg) {
    styles.push({ type: 'highlight', color: sanitizeInlineHexColor(resolvedBg, '#fef08a') });
  }

  return styles.length > 0 ? styles : [{ type: 'plain' }];
}

/**
 * Finds the matching closing tag index for an opening HTML tag (`span`, `mark`, `u`, `sup`, `sub`)
 * using depth-aware balanced scanning. If the tag is unclosed (legacy corrupted data),
 * gracefully heals by returning end-of-string so raw `<span ...>` never leaks as literal text.
 */
function findBalancedClosingTag(
  input: string,
  tagName: string,
  afterOpenIndex: number
): { innerEnd: number; nextIndex: number } {
  const re = new RegExp(`<(\\/)?${tagName}(?:\\s[^>]*)?>`, 'gi');
  re.lastIndex = afterOpenIndex;
  let depth = 1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input)) !== null) {
    if (m[1]) {
      depth -= 1;
      if (depth === 0) {
        return { innerEnd: m.index, nextIndex: re.lastIndex };
      }
    } else {
      depth += 1;
    }
  }
  // Self-heal unclosed tag: treat rest of line/string as inner content
  return { innerEnd: input.length, nextIndex: input.length };
}

/**
 * Strips inner redundant spans of the exact same style type (e.g. `<span style="color:#0f172a">`
 * trapped inside `<span style="color:#dc2626">`) so the outer (most recently applied) style wins
 * cleanly and legacy stacked tags are automatically healed.
 */
function unwrapRedundantInnerSpans(inner: string, outerKind: 'color' | 'fontSize' | 'fontFamily' | 'highlight' | 'doubleStrike'): string {
  let result = '';
  let cursor = 0;
  const openRe = /<(span|mark)(\s[^>]*)?>/gi;

  while (cursor < inner.length) {
    openRe.lastIndex = cursor;
    const m = openRe.exec(inner);
    if (!m) {
      result += inner.slice(cursor);
      break;
    }
    if (m.index > cursor) {
      result += inner.slice(cursor, m.index);
    }
    const tag = m[1].toLowerCase();
    const openFull = m[0];
    const { innerEnd, nextIndex } = findBalancedClosingTag(inner, tag, openRe.lastIndex);
    const childInner = inner.slice(openRe.lastIndex, innerEnd);
    const cleanedChild = unwrapRedundantInnerSpans(childInner, outerKind);

    if (tag === 'mark' && outerKind === 'highlight') {
      result += cleanedChild;
    } else if (tag === 'span') {
      const kinds = classifySpanOpenTag(openFull);
      const isSameSingleKind =
        kinds.length === 1 &&
        (kinds[0].type === outerKind || kinds[0].type === 'plain');
      if (isSameSingleKind) {
        result += cleanedChild;
      } else {
        result += `${openFull}${cleanedChild}</span>`;
      }
    } else {
      result += `${openFull}${cleanedChild}</${tag}>`;
    }
    cursor = nextIndex;
  }

  return result;
}

/**
 * Normalizes legacy stacked or imbalanced inline `<span>` / `<mark>` markup into
 * clean, canonical, balanced VZ inline markup without dropping user formatting.
 */
export function normalizeNestedInlineTags(input: string): string {
  const raw = String(input || '');
  if (!raw.includes('<')) return raw;

  let out = '';
  let cursor = 0;
  const tagRe = /<(\/?)(span|mark)(\s[^>]*)?>/gi;

  while (cursor < raw.length) {
    tagRe.lastIndex = cursor;
    const m = tagRe.exec(raw);
    if (!m) {
      out += raw.slice(cursor);
      break;
    }
    if (m.index > cursor) {
      out += raw.slice(cursor, m.index);
    }
    const isClosing = Boolean(m[1]);
    const tag = m[2].toLowerCase();
    const openFull = m[0];

    if (isClosing) {
      // Stray unmatched closing </span> or </mark>: drop gracefully
      cursor = tagRe.lastIndex;
      continue;
    }

    const { innerEnd, nextIndex } = findBalancedClosingTag(raw, tag, tagRe.lastIndex);
    const innerRaw = raw.slice(tagRe.lastIndex, innerEnd);
    const normalizedInner = normalizeNestedInlineTags(innerRaw);

    if (tag === 'mark') {
      const bgMatch = /background(?:-color)?\s*:\s*([^;"]+)/i.exec(openFull);
      const dataHlMatch = /data-vz-highlight\s*=\s*"([^"]+)"/i.exec(openFull);
      const hex = sanitizeInlineHexColor(
        parseCssColorHexLoose(bgMatch?.[1] || '') || parseCssColorHexLoose(dataHlMatch?.[1] || '') || '#fef08a',
        '#fef08a'
      );
      const deduped = unwrapRedundantInnerSpans(normalizedInner, 'highlight');
      out += deduped ? `<mark style="background:${hex};padding:0 3px;border-radius:3px">${deduped}</mark>` : '';
    } else {
      const kinds = classifySpanOpenTag(openFull);
      let wrapped = normalizedInner;
      // Apply in reverse so the first style ends up outermost
      for (let k = kinds.length - 1; k >= 0; k--) {
        const kind = kinds[k];
        if (kind.type === 'color') {
          wrapped = `<span style="color:${kind.color}">${unwrapRedundantInnerSpans(wrapped, 'color')}</span>`;
        } else if (kind.type === 'fontSize') {
          wrapped = `<span style="font-size:${kind.sizePt}pt">${unwrapRedundantInnerSpans(wrapped, 'fontSize')}</span>`;
        } else if (kind.type === 'fontFamily') {
          wrapped = `<span data-vz-font="${escapeHtml(kind.font)}" style="font-family:${escapeHtml(kind.font)}">${unwrapRedundantInnerSpans(wrapped, 'fontFamily')}</span>`;
        } else if (kind.type === 'doubleStrike') {
          wrapped = `<span style="text-decoration:line-through double">${unwrapRedundantInnerSpans(wrapped, 'doubleStrike')}</span>`;
        } else if (kind.type === 'highlight') {
          wrapped = `<mark style="background:${kind.color};padding:0 3px;border-radius:3px">${unwrapRedundantInnerSpans(wrapped, 'highlight')}</mark>`;
        } else if (kind.type === 'underline') {
          wrapped = `<u>${wrapped}</u>`;
        } else if (kind.type === 'strike') {
          wrapped = `~~${wrapped}~~`;
        }
      }
      out += wrapped;
    }

    cursor = nextIndex;
  }

  return out;
}

function buildWrappedInlineToken(kinds: InlineSpanKind[], inner: string): InlineToken {
  // Wrap nested styles inside-out into a single InlineToken whose `value` preserves inner styles
  let currentInner = inner;
  for (let i = kinds.length - 1; i >= 1; i--) {
    const k = kinds[i];
    if (k.type === 'color') currentInner = `<span style="color:${k.color}">${currentInner}</span>`;
    else if (k.type === 'fontSize') currentInner = `<span style="font-size:${k.sizePt}pt">${currentInner}</span>`;
    else if (k.type === 'fontFamily') currentInner = `<span style="font-family:${k.font}">${currentInner}</span>`;
    else if (k.type === 'doubleStrike') currentInner = `<span style="text-decoration:line-through double">${currentInner}</span>`;
    else if (k.type === 'highlight') currentInner = `<mark style="background:${k.color}">${currentInner}</mark>`;
    else if (k.type === 'underline') currentInner = `<u>${currentInner}</u>`;
    else if (k.type === 'strike') currentInner = `~~${currentInner}~~`;
  }
  const outer = kinds[0];
  switch (outer.type) {
    case 'color':
      return { type: 'color', color: outer.color, value: unwrapRedundantInnerSpans(currentInner, 'color') };
    case 'fontSize':
      return { type: 'fontSize', sizePt: outer.sizePt, value: unwrapRedundantInnerSpans(currentInner, 'fontSize') };
    case 'fontFamily':
      return { type: 'fontFamily', font: outer.font, value: unwrapRedundantInnerSpans(currentInner, 'fontFamily') };
    case 'doubleStrike':
      return { type: 'doubleStrike', value: unwrapRedundantInnerSpans(currentInner, 'doubleStrike') };
    case 'highlight':
      return { type: 'highlight', color: outer.color, value: unwrapRedundantInnerSpans(currentInner, 'highlight') };
    case 'underline':
      return { type: 'underline', value: currentInner };
    case 'strike':
      return { type: 'strike', value: currentInner };
    default:
      return { type: 'text', value: currentInner };
  }
}

export function parseInlineTokens(input: string): InlineToken[] {
  const src = String(input || '');
  const tokens: InlineToken[] = [];
  const startPattern =
    /(\$\$[^$]+\$\$|\\cite\{[A-Za-z0-9_.:-]{1,80}\}|<(?:\/)?(?:span|mark|u|sup|sub)(?:\s[^>]*)?>|~~~[^~]+~~~|~~[^~]+~~|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/gi;

  let cursor = 0;

  while (cursor < src.length) {
    startPattern.lastIndex = cursor;
    const match = startPattern.exec(src);
    if (!match) {
      tokens.push({ type: 'text', value: src.slice(cursor) });
      break;
    }

    if (match.index > cursor) {
      tokens.push({ type: 'text', value: src.slice(cursor, match.index) });
    }

    const seg = match[0];
    const segLower = seg.toLowerCase();

    // Balanced HTML inline tags (depth-aware — supports arbitrarily nested <span> / <mark> / <u> / <sup> / <sub>)
    const htmlTagMatch = /^<(\/?)(span|mark|u|sup|sub)(\s[^>]*)?>$/i.exec(seg);
    if (htmlTagMatch) {
      const isClosing = Boolean(htmlTagMatch[1]);
      const tag = htmlTagMatch[2].toLowerCase();

      if (isClosing) {
        // Stray unmatched closing tag: ignore safely instead of printing raw `</span>`
        cursor = startPattern.lastIndex;
        continue;
      }

      const { innerEnd, nextIndex } = findBalancedClosingTag(src, tag, startPattern.lastIndex);
      const inner = src.slice(startPattern.lastIndex, innerEnd);

      if (tag === 'span') {
        const kinds = classifySpanOpenTag(seg);
        if (kinds.length === 1 && kinds[0].type === 'plain') {
          // Unwrap plain span by parsing its inner tokens directly
          tokens.push(...parseInlineTokens(inner));
        } else {
          tokens.push(buildWrappedInlineToken(kinds, inner));
        }
      } else if (tag === 'mark') {
        const bgMatch = /background(?:-color)?\s*:\s*([^;"]+)/i.exec(seg);
        const dataHlMatch = /data-vz-highlight\s*=\s*"([^"]+)"/i.exec(seg);
        const hex = sanitizeInlineHexColor(
          parseCssColorHexLoose(bgMatch?.[1] || '') || parseCssColorHexLoose(dataHlMatch?.[1] || '') || '#fef08a',
          '#fef08a'
        );
        tokens.push({
          type: 'highlight',
          color: hex,
          value: unwrapRedundantInnerSpans(inner, 'highlight'),
        });
      } else if (tag === 'u') {
        tokens.push({ type: 'underline', value: inner });
      } else if (tag === 'sup') {
        tokens.push({ type: 'sup', value: inner });
      } else if (tag === 'sub') {
        tokens.push({ type: 'sub', value: inner });
      }

      cursor = nextIndex;
      continue;
    }

    if (seg.startsWith('$$') && seg.endsWith('$$')) {
      tokens.push({ type: 'latex', value: seg.slice(2, -2).trim(), display: true });
    } else if (segLower.startsWith('\\cite{') && seg.endsWith('}')) {
      tokens.push({ type: 'cite', key: seg.slice(6, -1).trim() });
    } else if (seg.startsWith('~~~') && seg.endsWith('~~~')) {
      tokens.push({ type: 'doubleStrike', value: seg.slice(3, -3) });
    } else if (seg.startsWith('~~') && seg.endsWith('~~')) {
      tokens.push({ type: 'strike', value: seg.slice(2, -2) });
    } else if (seg.startsWith('**') && seg.endsWith('**')) {
      tokens.push({ type: 'bold', value: seg.slice(2, -2) });
    } else if (seg.startsWith('*') && seg.endsWith('*')) {
      tokens.push({ type: 'italic', value: seg.slice(1, -1) });
    } else if (seg.startsWith('`') && seg.endsWith('`')) {
      tokens.push({ type: 'code', value: seg.slice(1, -1) });
    } else if (seg.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(seg);
      if (linkMatch) {
        const safe = sanitizeHref(linkMatch[2]);
        if (safe) {
          tokens.push({ type: 'link', label: linkMatch[1], href: safe });
        } else {
          tokens.push({ type: 'text', value: linkMatch[1] });
        }
      }
    }

    cursor = startPattern.lastIndex;
  }

  return tokens;
}

export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ type: 'code', language, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Preserved rich HTML block (styled table, rich list, or aligned/indented paragraph)
    if (
      (trimmed.startsWith('<table data-vz-') && trimmed.endsWith('</table>')) ||
      (trimmed.startsWith('<ul data-vz-') && trimmed.endsWith('</ul>')) ||
      (trimmed.startsWith('<ol data-vz-') && trimmed.endsWith('</ol>')) ||
      (trimmed.startsWith('<div data-vz-embed=') && trimmed.endsWith('</div>'))
    ) {
      blocks.push({ type: 'rawHtmlBlock', html: trimmed });
      i++;
      continue;
    }

    // Paragraph with explicit alignment / indentation attributes
    if (trimmed.startsWith('<p data-vz-') && trimmed.endsWith('</p>')) {
      const alignMatch = /data-vz-align="(left|center|right|justify)"/.exec(trimmed);
      const indentMatch = /data-vz-indent="(\d+)"/.exec(trimmed);
      const innerMatch = /^<p[^>]*>([\s\S]*)<\/p>$/.exec(trimmed);
      blocks.push({
        type: 'paragraph',
        text: innerMatch ? innerMatch[1] : trimmed,
        align: (alignMatch?.[1] as 'left' | 'center' | 'right' | 'justify') || undefined,
        indent: indentMatch ? Number(indentMatch[1]) : undefined,
      });
      i++;
      continue;
    }

    // Heading (H1 - H4)
    const hMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (hMatch) {
      const level = Math.min(4, Math.max(1, hMatch[1].length)) as 1 | 2 | 3 | 4;
      blocks.push({ type: 'heading', level, text: hMatch[2].trim() });
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', text: quoteLines.join(' ') });
      continue;
    }

    // Markdown table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
    ) {
      const splitRow = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => cell.trim());

      const headers = splitRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Styled unordered list (bullet markers: disc, arrow, square, triangle, check, diamond)
    if (/^(?:[-*+]|→|■|▸|✓|◆)\s+/.test(trimmed)) {
      const items: string[] = [];
      let bulletStyle: string | undefined;
      if (trimmed.startsWith('→ ')) bulletStyle = 'arrow';
      else if (trimmed.startsWith('■ ')) bulletStyle = 'square';
      else if (trimmed.startsWith('▸ ')) bulletStyle = 'triangle';
      else if (trimmed.startsWith('✓ ')) bulletStyle = 'check';
      else if (trimmed.startsWith('◆ ')) bulletStyle = 'diamond';
      while (i < lines.length && /^(?:[-*+]|→|■|▸|✓|◆)\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^(?:[-*+]|→|■|▸|✓|◆)\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ul', items, bulletStyle });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Standalone embedded image figure block
    if (trimmed.startsWith('<figure data-vz-img-') && trimmed.endsWith('</figure>')) {
      blocks.push({ type: 'paragraph', text: trimmed });
      i++;
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('<figure data-vz-img-') &&
      !lines[i].trim().startsWith('<table data-vz-') &&
      !lines[i].trim().startsWith('<ul data-vz-') &&
      !lines[i].trim().startsWith('<ol data-vz-') &&
      !lines[i].trim().startsWith('<div data-vz-embed=') &&
      !lines[i].trim().startsWith('<p data-vz-') &&
      !/^(#{1,4}\s|```|>|[-*+]\s|\d+\.\s|-{3,})/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
    }
  }

  return blocks;
}

export interface DocumentStats {
  words: number;
  characters: number;
  lines: number;
  readingMinutes: number;
}

export function computeDocumentStats(markdown: string): DocumentStats {
  const trimmed = markdown.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const characters = markdown.length;
  const lines = markdown ? markdown.split('\n').length : 0;
  const readingMinutes = Math.max(1, Math.ceil(words / 200));
  return { words, characters, lines, readingMinutes };
}

export interface ParsedSlide {
  index: number;
  title: string;
  subtitle: string;
  markdown: string;
  blocks: MarkdownBlock[];
}

export function splitSlides(deckMarkdown: string): ParsedSlide[] {
  const normalized = (deckMarkdown || '').replace(/\r\n/g, '\n');
  const rawSlides = normalized
    .split(/\n\n---\n\n|\n---\n/g)
    .filter((s, idx, arr) => s.trim().length > 0 || (arr.length === 1 && s.length > 0));

  if (rawSlides.length === 0) {
    return [
      {
        index: 0,
        title: 'Untitled Slide',
        subtitle: '',
        markdown: '# Untitled Slide',
        blocks: [{ type: 'heading', level: 1, text: 'Untitled Slide' }],
      },
    ];
  }

  return rawSlides.map((md, idx) => {
    const blocks = parseMarkdownBlocks(md);
    const firstHeading = blocks.find((b) => b.type === 'heading');
    const firstParagraph = blocks.find((b) => b.type === 'paragraph');
    const cleanTitle =
      firstHeading && firstHeading.type === 'heading'
        ? stripInlineMarkupToPlainText(firstHeading.text)
        : '';
    const cleanSubtitle =
      firstParagraph && firstParagraph.type === 'paragraph'
        ? stripInlineMarkupToPlainText(firstParagraph.text).slice(0, 90)
        : '';
    return {
      index: idx,
      title: cleanTitle || `Slide ${idx + 1}`,
      subtitle: cleanSubtitle,
      markdown: md,
      blocks,
    };
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderInlineToSafeHtml(text: string): string {
  return parseInlineTokens(text)
    .map((tok) => {
      if (tok.type === 'bold') return `<strong>${renderInlineToSafeHtml(tok.value)}</strong>`;
      if (tok.type === 'italic') return `<em>${renderInlineToSafeHtml(tok.value)}</em>`;
      if (tok.type === 'underline') return `<u>${renderInlineToSafeHtml(tok.value)}</u>`;
      if (tok.type === 'strike') return `<del>${renderInlineToSafeHtml(tok.value)}</del>`;
      if (tok.type === 'sup') return `<sup>${renderInlineToSafeHtml(tok.value)}</sup>`;
      if (tok.type === 'sub') return `<sub>${renderInlineToSafeHtml(tok.value)}</sub>`;
      if (tok.type === 'doubleStrike') {
        return `<span data-vz-double-strike="true" style="text-decoration:line-through double">${renderInlineToSafeHtml(
          tok.value
        )}</span>`;
      }
      if (tok.type === 'highlight') {
        const safeColor = sanitizeInlineHexColor(tok.color);
        return `<mark data-vz-highlight="${safeColor}" style="background:${safeColor};padding:0 3px;border-radius:3px">${renderInlineToSafeHtml(
          tok.value
        )}</mark>`;
      }
      if (tok.type === 'color') {
        const safeColor = sanitizeInlineHexColor(tok.color, '#0f172a');
        return `<span data-vz-color="${safeColor}" style="color:${safeColor}">${renderInlineToSafeHtml(
          tok.value
        )}</span>`;
      }
      if (tok.type === 'fontSize') {
        const pt = Math.max(8, Math.min(72, Math.round(tok.sizePt)));
        return `<span data-vz-fontsize="${pt}" style="font-size:${pt}pt">${renderInlineToSafeHtml(
          tok.value
        )}</span>`;
      }
      if (tok.type === 'fontFamily') {
        const safeFont = sanitizeFontFamilyToken(tok.font);
        return `<span data-vz-font="${escapeHtml(safeFont)}" style="font-family:${escapeHtml(
          safeFont
        )}">${renderInlineToSafeHtml(tok.value)}</span>`;
      }
      if (tok.type === 'latex') {
        return `<span data-vz-latex="${escapeHtml(
          tok.value
        )}" style="display:inline-block;padding:2px 8px;margin:2px 0;border-radius:6px;background:#f1f5f9;border:1px solid #cbd5e1;font-family:monospace;font-size:0.92em;color:#0f172a">∑ ${escapeHtml(
          tok.value
        )}</span>`;
      }
      if (tok.type === 'cite') {
        return `<span data-vz-cite="${escapeHtml(
          tok.key
        )}" style="display:inline-block;padding:1px 6px;border-radius:4px;background:#eff6ff;border:1px solid #bfdbfe;color:#1d4ed8;font-family:monospace;font-size:0.85em">[${escapeHtml(
          tok.key
        )}]</span>`;
      }
      if (tok.type === 'code') return `<code>${escapeHtml(tok.value)}</code>`;
      if (tok.type === 'link') {
        return `<a href="${escapeHtml(tok.href)}" style="color:#2563eb;text-decoration:underline">${escapeHtml(
          tok.label
        )}</a>`;
      }
      return escapeHtml(tok.value);
    })
    .join('');
}

export function markdownToWordHtml(title: string, markdown: string): string {
  const blocks = parseMarkdownBlocks(markdown);
  const body = blocks
    .map((b) => {
      switch (b.type) {
        case 'heading':
          return `<h${b.level}>${renderInlineToSafeHtml(b.text)}</h${b.level}>`;
        case 'paragraph': {
          const styleParts: string[] = [];
          if (b.align) styleParts.push(`text-align:${b.align}`);
          if (b.indent) styleParts.push(`padding-left:${b.indent * 24}px`);
          const styleAttr = styleParts.length ? ` style="${styleParts.join(';')}"` : '';
          return `<p${styleAttr}>${renderInlineToSafeHtml(b.text)}</p>`;
        }
        case 'blockquote':
          return `<blockquote style="border-left:3px solid #2563eb;padding-left:12px;color:#475569">${renderInlineToSafeHtml(b.text)}</blockquote>`;
        case 'code':
          return `<pre style="background:#f1f5f9;padding:12px;font-family:monospace">${escapeHtml(b.code)}</pre>`;
        case 'ul':
          return `<ul>${b.items.map((it) => `<li>${renderInlineToSafeHtml(it)}</li>`).join('')}</ul>`;
        case 'ol':
          return `<ol>${b.items.map((it) => `<li>${renderInlineToSafeHtml(it)}</li>`).join('')}</ol>`;
        case 'table':
          return `<table border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse;width:100%"><thead><tr>${b.headers
            .map((h) => `<th>${renderInlineToSafeHtml(h)}</th>`)
            .join('')}</tr></thead><tbody>${b.rows
            .map(
              (row) =>
                `<tr>${row.map((c) => `<td>${renderInlineToSafeHtml(c)}</td>`).join('')}</tr>`
            )
            .join('')}</tbody></table>`;
        case 'rawHtmlBlock':
          return b.html;
        case 'hr':
          return '<hr />';
      }
    })
    .join('\n');

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; line-height: 1.65; max-width: 780px; margin: 36px auto; }
    h1, h2, h3 { color: #0f172a; }
    code { background: #f1f5f9; padding: 2px 5px; border-radius: 3px; }
  </style>
</head>
<body>
${body}
</body>
</html>`;
}

export function countWords(markdown: string): number {
  return computeDocumentStats(markdown || '').words;
}

export function countCharacters(markdown: string): number {
  return computeDocumentStats(markdown || '').characters;
}

/**
 * Strips rich HTML tags (<span style="font-family:...">, <mark>, styled tables, etc.)
 * into clean standard Markdown when the user explicitly exports a clean `.md` file.
 */
export function exportCleanMarkdown(rawDocContent: string): string {
  return String(rawDocContent || '')
    .replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, '$1')
    .replace(/<mark[^>]*>([\s\S]*?)<\/mark>/gi, '$1')
    .replace(/<span[^>]*>([\s\S]*?)<\/span>/gi, '$1')
    .replace(/<u>([\s\S]*?)<\/u>/gi, '$1')
    .replace(/<sup>([\s\S]*?)<\/sup>/gi, '$1')
    .replace(/<sub>([\s\S]*?)<\/sub>/gi, '$1')
    .replace(/#vzimg=[^)\s]+/gi, '')
    .replace(
      /<figure[^>]*data-vz-img-alt="([^"]*)"[^>]*data-vz-img-src="([^"]*)"[^>]*>[\s\S]*?<\/figure>/gi,
      '![$1]($2)'
    );
}

export function markdownToSafeHtml(markdown: string): string {
  // Handle embedded base64 data:image/* AND safe same-origin R2 /api/assets/file/... markdown images
  // Also supports optional trailing fragment `#vzimg=...` carrying 8-handle width/height/transform/border/href metadata
  const withImages = (markdown || '').replace(
    /!\[([^\]]*)\]\(((?:data:image\/(?:png|jpeg|jpg|webp|avif|jxl|gif|svg\+xml);base64,[A-Za-z0-9+/=\s]+)|(?:\/api\/assets\/file\/[A-Za-z0-9._-]+))(?:#vzimg=([A-Za-z0-9%_=-]+))?\)/gi,
    (_m, alt: string, rawSrc: string, rawMeta?: string) => {
      const src = rawSrc.startsWith('data:') ? rawSrc.replace(/\s+/g, '') : rawSrc.trim();
      let widthPx = '';
      let heightPx = '';
      let borderCss = '1px solid #e2e8f0';
      let transformCss = '';
      let clipCss = '';
      let href = '';
      if (rawMeta) {
        try {
          const decoded = JSON.parse(decodeURIComponent(rawMeta)) as Record<string, string>;
          if (decoded.w) widthPx = `${Number(decoded.w) || 320}px`;
          if (decoded.h) heightPx = `${Number(decoded.h) || 220}px`;
          if (decoded.b) borderCss = decoded.b.replace(/[<>"']/g, '');
          if (decoded.t) transformCss = decoded.t.replace(/[<>"']/g, '');
          if (decoded.c) clipCss = decoded.c.replace(/[<>"']/g, '');
          if (decoded.u) href = sanitizeHref(decoded.u) || '';
        } catch {
          // ignore malformed meta
        }
      }
      const imgStyle = [
        widthPx ? `width:${widthPx}` : 'max-width:100%',
        heightPx ? `height:${heightPx};object-fit:fill` : 'height:auto',
        'border-radius:8px',
        `border:${borderCss}`,
        'display:block',
        transformCss ? `transform:${transformCss}` : '',
        clipCss ? `clip-path:${clipCss}` : '',
      ]
        .filter(Boolean)
        .join(';');
      const dataAttrs = [
        `data-vz-img-alt="${escapeHtml(alt)}"`,
        `data-vz-img-src="${escapeHtml(src)}"`,
        widthPx ? `data-vz-img-width="${escapeHtml(widthPx.replace('px', ''))}"` : '',
        heightPx ? `data-vz-img-height="${escapeHtml(heightPx.replace('px', ''))}"` : '',
        borderCss ? `data-vz-img-border="${escapeHtml(borderCss)}"` : '',
        transformCss ? `data-vz-img-transform="${escapeHtml(transformCss)}"` : '',
        clipCss ? `data-vz-img-clip="${escapeHtml(clipCss)}"` : '',
        href ? `data-vz-img-href="${escapeHtml(href)}"` : '',
      ]
        .filter(Boolean)
        .join(' ');
      const captionHtml = alt.trim()
        ? `<figcaption style="font-size:11px;color:${href ? '#2563eb' : '#64748b'};margin-top:4px">${
            href
              ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" style="color:#2563eb;text-decoration:underline">${escapeHtml(
                  alt
                )} (${escapeHtml(href)})</a>`
              : escapeHtml(alt)
          }</figcaption>`
        : href
        ? `<figcaption style="font-size:11px;color:#2563eb;margin-top:4px"><a href="${escapeHtml(
            href
          )}" target="_blank" rel="noopener noreferrer" style="color:#2563eb;text-decoration:underline">${escapeHtml(
            href
          )}</a></figcaption>`
        : '';
      return `\n\n<figure ${dataAttrs} contenteditable="false" style="margin:14px 0;user-select:none;display:inline-block;max-width:100%"><img src="${escapeHtml(
        src
      )}" alt="${escapeHtml(
        alt
      )}" referrerPolicy="no-referrer" style="${imgStyle}" />${captionHtml}</figure>\n\n`;
    }
  );

  const blocks = parseMarkdownBlocks(withImages);
  let headingCounter = 0;
  const htmlParts = blocks
    .map((b) => {
      switch (b.type) {
        case 'heading': {
          const idx = headingCounter++;
          return `<h${b.level} data-toc-heading-index="${idx}">${renderInlineToSafeHtml(b.text)}</h${b.level}>`;
        }
        case 'paragraph': {
          const trimmed = b.text.trim();
          if (/^<!--\s*pagebreak\s*-->$/i.test(trimmed)) {
            return `<div data-vz-pagebreak="true" contenteditable="false" style="margin:18px 0;border-top:1px dashed #94a3b8;text-align:center;font-size:10px;font-family:monospace;color:#64748b;padding-top:4px;user-select:none">— Pemisah Halaman (Page Break) —</div>`;
          }
          if (/^<!--\s*vz-toc:(auto|manual)\s*-->$/i.test(trimmed)) {
            const mode = trimmed.toLowerCase().includes('auto') ? 'auto' : 'manual';
            return `<div data-vz-toc-marker="start:${mode}" contenteditable="false" style="display:none"></div>`;
          }
          if (/^<!--\s*\/vz-toc\s*-->$/i.test(trimmed)) {
            return `<div data-vz-toc-marker="end" contenteditable="false" style="display:none"></div>`;
          }
          if (trimmed.startsWith('<figure ') && trimmed.endsWith('</figure>')) {
            return trimmed;
          }
          const attrs: string[] = [];
          const styles: string[] = [];
          if (b.align) {
            attrs.push(`data-vz-align="${b.align}"`);
            styles.push(`text-align:${b.align}`);
          }
          if (b.indent && b.indent > 0) {
            attrs.push(`data-vz-indent="${b.indent}"`);
            styles.push(`padding-left:${b.indent * 24}px`);
          }
          const attrStr = attrs.length ? ` ${attrs.join(' ')}` : '';
          const styleStr = styles.length ? ` style="${styles.join(';')}"` : '';
          return `<p${attrStr}${styleStr}>${renderInlineToSafeHtml(b.text)}</p>`;
        }
        case 'blockquote':
          return `<blockquote>${renderInlineToSafeHtml(b.text)}</blockquote>`;
        case 'code':
          return `<pre><code>${escapeHtml(b.code)}</code></pre>`;
        case 'ul':
          return `<ul>${b.items.map((it) => `<li>${renderInlineToSafeHtml(it)}</li>`).join('')}</ul>`;
        case 'ol':
          return `<ol>${b.items.map((it) => `<li>${renderInlineToSafeHtml(it)}</li>`).join('')}</ol>`;
        case 'table':
          return `<table><thead><tr>${b.headers
            .map((h) => `<th>${renderInlineToSafeHtml(h)}</th>`)
            .join('')}</tr></thead><tbody>${b.rows
            .map((row) => `<tr>${row.map((c) => `<td>${renderInlineToSafeHtml(c)}</td>`).join('')}</tr>`)
            .join('')}</tbody></table>`;
        case 'rawHtmlBlock':
          return b.html;
        case 'hr':
          return '<hr />';
      }
    })
    .filter(Boolean);

  // Always guarantee an editable clean paragraph below a trailing non-editable <figure> or pagebreak
  const lastPart = htmlParts[htmlParts.length - 1] || '';
  if (lastPart.startsWith('<figure ') || lastPart.includes('data-vz-pagebreak="true"')) {
    htmlParts.push('<p><br></p>');
  }

  return htmlParts.join('\n');
}

/**
 * Removes zero-width literal paragraph prefix guards (\u200B) that were inserted
 * in Pure/Complex Paper mode so lines like `# Heading` become active Markdown tags
 * when the user switches to Auto-.md or Raw .md mode.
 */
export function stripMarkdownLiteralGuards(markdown: string): string {
  return String(markdown ?? '').replace(/\u200B/g, '');
}

/**
 * Converts a Clean Paper contentEditable DOM tree safely back into canonical VZ Docs Markdown/HTML.
 * Preserves headings, lists (including custom bullet/numbering styles & nested lists), blockquotes,
 * tables (including cell backgrounds & border styles), bold, italic, underline, strikethrough,
 * double-strikethrough, highlights, inline font-family, LaTeX math boxes, citations, and 8-handle images.
 */
export function cleanDomElementToMarkdown(
  root: HTMLElement,
  options?: { preserveLiteralParagraphPrefixes?: boolean }
): string {
  const preserveLiteral = Boolean(options?.preserveLiteralParagraphPrefixes);
  const guardLiteralParagraph = (txt: string): string => {
    const cleaned = preserveLiteral ? txt : txt.replace(/\u200B/g, '');
    if (!preserveLiteral) return cleaned;
    if (/^(#{1,3}\s|>|[-*+]\s|\d+\.\s|-{3,})/.test(cleaned)) {
      return `\u200B${cleaned}`;
    }
    return cleaned;
  };
  const cssColorToHex = (raw: string): string | null => {
    const trimmed = (raw || '').trim();
    if (SAFE_HEX_COLOR_RE.test(trimmed)) return trimmed;
    const rgbMatch = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+)?\s*\)$/i.exec(trimmed);
    if (rgbMatch) {
      const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
      return `#${toHex(Number(rgbMatch[1]))}${toHex(Number(rgbMatch[2]))}${toHex(Number(rgbMatch[3]))}`;
    }
    return null;
  };

  const serializeInline = (node: Node): string => {
    if (node.nodeType === 3) {
      const raw = (node.textContent || '').replace(/\u00A0/g, ' ');
      return preserveLiteral ? raw : raw.replace(/\u200B/g, '');
    }
    if (node.nodeType !== 1) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (el.hasAttribute('data-vz-latex')) {
      return `$$${el.getAttribute('data-vz-latex') || ''}$$`;
    }
    if (el.hasAttribute('data-vz-cite')) {
      return `\\cite{${el.getAttribute('data-vz-cite') || ''}}`;
    }
    if (el.hasAttribute('data-vz-double-strike')) {
      const inner = Array.from(el.childNodes).map(serializeInline).join('');
      return inner ? `<span style="text-decoration:line-through double">${inner}</span>` : '';
    }
    if (el.hasAttribute('data-vz-color')) {
      const color = sanitizeInlineHexColor(el.getAttribute('data-vz-color') || '#0f172a', '#0f172a');
      const inner = Array.from(el.childNodes).map(serializeInline).join('');
      return inner ? `<span style="color:${color}">${inner}</span>` : '';
    }
    if (el.hasAttribute('data-vz-fontsize')) {
      const pt = Math.max(8, Math.min(72, Number(el.getAttribute('data-vz-fontsize')) || 12));
      const inner = Array.from(el.childNodes).map(serializeInline).join('');
      return inner ? `<span style="font-size:${pt}pt">${inner}</span>` : '';
    }
    if (el.hasAttribute('data-vz-font')) {
      const font = sanitizeFontFamilyToken(el.getAttribute('data-vz-font') || el.style?.fontFamily || '');
      const inner = Array.from(el.childNodes).map(serializeInline).join('');
      return inner ? `<span data-vz-font="${escapeHtml(font)}" style="font-family:${escapeHtml(font)}">${inner}</span>` : '';
    }
    if (tag === 'mark') {
      const rawBg = el.getAttribute('data-vz-highlight') || el.style?.backgroundColor || '#fef08a';
      const color = sanitizeInlineHexColor(cssColorToHex(rawBg) || rawBg, '#fef08a');
      const inner = Array.from(el.childNodes).map(serializeInline).join('');
      return inner ? `<mark style="background:${color};padding:0 3px;border-radius:3px">${inner}</mark>` : '';
    }
    if (tag === 'br') return '\n';

    const inner = Array.from(el.childNodes).map(serializeInline).join('');
    if (!inner && tag !== 'img') return '';

    if (tag === 'strong' || tag === 'b') return `**${inner}**`;
    if (tag === 'em' || tag === 'i') return `*${inner}*`;
    if (tag === 'u') return `<u>${inner}</u>`;
    if (tag === 'sup') return `<sup>${inner}</sup>`;
    if (tag === 'sub') return `<sub>${inner}</sub>`;
    if (tag === 'del' || tag === 's' || tag === 'strike') return `~~${inner}~~`;
    if (tag === 'code') return `\`${inner}\``;
    if (tag === 'font') {
      const fontColor = cssColorToHex(el.getAttribute('color') || '');
      if (fontColor) return `<span style="color:${fontColor}">${inner}</span>`;
      const face = (el.getAttribute('face') || '').trim();
      if (face) {
        const cleanFont = sanitizeFontFamilyToken(face);
        return `<span data-vz-font="${escapeHtml(cleanFont)}" style="font-family:${escapeHtml(cleanFont)}">${inner}</span>`;
      }
      return inner;
    }
    if (tag === 'a') {
      const href = sanitizeHref(el.getAttribute('href') || '');
      return href ? `[${inner}](${href})` : inner;
    }
    if (tag === 'span') {
      let wrapped = inner;
      const deco = (el.style?.textDecoration || el.style?.textDecorationLine || '').toLowerCase();
      const decoStyle = (el.style?.textDecorationStyle || '').toLowerCase();
      if ((deco.includes('double') || decoStyle.includes('double')) && deco.includes('line-through')) {
        wrapped = `<span style="text-decoration:line-through double">${wrapped}</span>`;
      } else {
        if (deco.includes('underline')) wrapped = `<u>${wrapped}</u>`;
        if (deco.includes('line-through')) wrapped = `~~${wrapped}~~`;
      }
      const fontFam = (el.style?.fontFamily || '').trim();
      if (fontFam) {
        const cleanFont = sanitizeFontFamilyToken(fontFam);
        wrapped = `<span data-vz-font="${escapeHtml(cleanFont)}" style="font-family:${escapeHtml(cleanFont)}">${wrapped}</span>`;
      }
      const fsMatch = /^(\d{1,2})pt$/i.exec((el.style?.fontSize || '').trim());
      if (fsMatch) {
        wrapped = `<span style="font-size:${fsMatch[1]}pt">${wrapped}</span>`;
      }
      const hexColor = cssColorToHex(el.style?.color || '');
      if (hexColor) {
        wrapped = `<span style="color:${hexColor}">${wrapped}</span>`;
      }
      const hexBg = cssColorToHex(el.style?.backgroundColor || '');
      if (hexBg) {
        wrapped = `<mark style="background:${hexBg};padding:0 3px;border-radius:3px">${wrapped}</mark>`;
      }
      return wrapped;
    }
    return inner;
  };

  const serializeFigure = (figEl: HTMLElement): string[] => {
    const out: string[] = [];
    const alt = (figEl.getAttribute('data-vz-img-alt') || figEl.querySelector('img')?.getAttribute('alt') || '').replace(/[\[\]]/g, '');
    const src = (figEl.getAttribute('data-vz-img-src') || figEl.querySelector('img')?.getAttribute('src') || '').trim();
    if (isSafeEmbeddedImageSrc(src)) {
      const w = figEl.getAttribute('data-vz-img-width') || '';
      const h = figEl.getAttribute('data-vz-img-height') || '';
      const b = figEl.getAttribute('data-vz-img-border') || '';
      const t = figEl.getAttribute('data-vz-img-transform') || '';
      const c = figEl.getAttribute('data-vz-img-clip') || '';
      const u = figEl.getAttribute('data-vz-img-href') || '';
      if (w || h || b || t || c || u) {
        const metaObj: Record<string, string> = {};
        if (w) metaObj.w = w;
        if (h) metaObj.h = h;
        if (b) metaObj.b = b;
        if (t) metaObj.t = t;
        if (c) metaObj.c = c;
        if (u) metaObj.u = u;
        const encoded = encodeURIComponent(JSON.stringify(metaObj));
        out.push(`![${alt}](${src}#vzimg=${encoded})`);
      } else {
        out.push(`![${alt}](${src})`);
      }
    }
    return out;
  };

  const blocks: string[] = [];
  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType === 3) {
      const txt = (child.textContent || '').replace(/\u00A0/g, ' ').trim();
      if (txt) blocks.push(guardLiteralParagraph(txt));
      continue;
    }
    if (child.nodeType !== 1) continue;
    const el = child as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (el.hasAttribute('data-vz-pagebreak')) {
      blocks.push('<!-- pagebreak -->');
      continue;
    }
    if (el.hasAttribute('data-vz-toc-marker')) {
      const marker = el.getAttribute('data-vz-toc-marker') || '';
      if (marker === 'start:auto') blocks.push('<!-- vz-toc:auto -->');
      else if (marker === 'start:manual') blocks.push('<!-- vz-toc:manual -->');
      else if (marker === 'end') blocks.push('<!-- /vz-toc -->');
      continue;
    }
    if (el.hasAttribute('data-vz-embed')) {
      blocks.push(el.outerHTML.replace(/\r?\n/g, ' '));
      continue;
    }
    if (tag === 'figure' && (el.hasAttribute('data-vz-img-src') || el.querySelector('img'))) {
      blocks.push(...serializeFigure(el));
      continue;
    }
    if (tag === 'img') {
      const alt = (el.getAttribute('alt') || '').replace(/[\[\]]/g, '');
      const src = (el.getAttribute('src') || '').trim();
      if (isSafeEmbeddedImageSrc(src)) {
        blocks.push(`![${alt}](${src})`);
      }
      continue;
    }
    const nestedFigure = el.querySelector<HTMLElement>('figure[data-vz-img-src]');
    if (nestedFigure) {
      blocks.push(...serializeFigure(nestedFigure));
      continue;
    }
    if (tag === 'h1') {
      const t = Array.from(el.childNodes).map(serializeInline).join('').trim();
      if (t) blocks.push(`# ${t}`);
      continue;
    }
    if (tag === 'h2') {
      const t = Array.from(el.childNodes).map(serializeInline).join('').trim();
      if (t) blocks.push(`## ${t}`);
      continue;
    }
    if (tag === 'h3') {
      const t = Array.from(el.childNodes).map(serializeInline).join('').trim();
      if (t) blocks.push(`### ${t}`);
      continue;
    }
    if (tag === 'h4') {
      const t = Array.from(el.childNodes).map(serializeInline).join('').trim();
      if (t) blocks.push(`#### ${t}`);
      continue;
    }
    if (tag === 'blockquote') {
      const t = Array.from(el.childNodes).map(serializeInline).join('').trim();
      if (t) blocks.push(`> ${t}`);
      continue;
    }
    if (tag === 'pre') {
      const code = (el.textContent || '').trimEnd();
      blocks.push(`\`\`\`\n${code}\n\`\`\``);
      continue;
    }
    if (tag === 'hr') {
      blocks.push('---');
      continue;
    }
    if (tag === 'ul') {
      if (el.hasAttribute('data-vz-bullet') || el.querySelector('ul, ol')) {
        blocks.push(el.outerHTML.replace(/\r?\n/g, ' '));
        continue;
      }
      const items = Array.from(el.querySelectorAll(':scope > li'))
        .map((li) => `- ${Array.from(li.childNodes).map(serializeInline).join('').trim()}`)
        .filter((line) => line.length > 2);
      if (items.length) blocks.push(items.join('\n'));
      continue;
    }
    if (tag === 'ol') {
      if (el.hasAttribute('data-vz-num') || el.querySelector('ul, ol')) {
        blocks.push(el.outerHTML.replace(/\r?\n/g, ' '));
        continue;
      }
      const items = Array.from(el.querySelectorAll(':scope > li'))
        .map((li, idx) => `${idx + 1}. ${Array.from(li.childNodes).map(serializeInline).join('').trim()}`)
        .filter((line) => line.length > 3);
      if (items.length) blocks.push(items.join('\n'));
      continue;
    }
    if (tag === 'table') {
      // If table has custom borders or cell background colors, preserve its single-line safe HTML
      if (
        el.hasAttribute('data-vz-table') ||
        el.querySelector('[style*="background"], [data-vz-cell-bg]')
      ) {
        el.setAttribute('data-vz-table', 'true');
        blocks.push(el.outerHTML.replace(/\r?\n/g, ' '));
        continue;
      }
      const headerCells = Array.from(el.querySelectorAll('thead th')).map((th) =>
        Array.from(th.childNodes).map(serializeInline).join('').trim()
      );
      const bodyRows = Array.from(el.querySelectorAll('tbody tr')).map((tr) =>
        Array.from(tr.querySelectorAll('td')).map((td) =>
          Array.from(td.childNodes).map(serializeInline).join('').trim()
        )
      );
      if (headerCells.length > 0) {
        const lines = [
          `| ${headerCells.join(' | ')} |`,
          `| ${headerCells.map(() => ':---').join(' | ')} |`,
          ...bodyRows.map((r) => `| ${r.join(' | ')} |`),
        ];
        blocks.push(lines.join('\n'));
      }
      continue;
    }

    const txt = Array.from(el.childNodes).map(serializeInline).join('').trim();
    if (txt) {
      const align = el.getAttribute('data-vz-align') || el.style?.textAlign || '';
      const indent = Number(el.getAttribute('data-vz-indent') || 0);
      if ((align && align !== 'left') || indent > 0) {
        const attrs: string[] = [];
        const styles: string[] = [];
        if (align && align !== 'left') {
          attrs.push(`data-vz-align="${align}"`);
          styles.push(`text-align:${align}`);
        }
        if (indent > 0) {
          attrs.push(`data-vz-indent="${indent}"`);
          styles.push(`padding-left:${indent * 24}px`);
        }
        blocks.push(`<p ${attrs.join(' ')} style="${styles.join(';')}">${guardLiteralParagraph(txt)}</p>`);
      } else {
        blocks.push(guardLiteralParagraph(txt));
      }
    }
  }

  return blocks
    .map((block) =>
      block.startsWith('<table ') ||
      block.startsWith('<ul ') ||
      block.startsWith('<ol ') ||
      block.startsWith('<div ') ||
      block.startsWith('```')
        ? block
        : normalizeNestedInlineTags(block)
    )
    .join('\n\n');
}
