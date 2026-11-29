export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'underline'; value: string }
  | { type: 'strike'; value: string }
  | { type: 'doubleStrike'; value: string }
  | { type: 'highlight'; value: string; color: string }
  | { type: 'color'; value: string; color: string }
  | { type: 'fontSize'; value: string; sizePt: number }
  | { type: 'latex'; value: string; display: boolean }
  | { type: 'cite'; key: string }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; href: string };

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'blockquote'; text: string }
  | { type: 'code'; language: string; code: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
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

export function parseInlineTokens(input: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern =
    /(\$\$[^$]+\$\$|\\cite\{[A-Za-z0-9_.:-]{1,80}\}|<span style="text-decoration:line-through double">[^<]+<\/span>|<span style="color:#[0-9a-fA-F]{3,8}">[^<]+<\/span>|<span style="font-size:\d{1,2}pt">[^<]+<\/span>|~~~[^~]+~~~|~~[^~]+~~|<u>[^<]+<\/u>|<mark style="background:(#[0-9a-fA-F]{3,8})[^"]*">[^<]+<\/mark>|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: input.slice(lastIndex, match.index) });
    }
    const seg = match[0];
    if (seg.startsWith('$$') && seg.endsWith('$$')) {
      tokens.push({ type: 'latex', value: seg.slice(2, -2).trim(), display: true });
    } else if (seg.startsWith('\\cite{') && seg.endsWith('}')) {
      tokens.push({ type: 'cite', key: seg.slice(6, -1).trim() });
    } else if (seg.startsWith('<span style="text-decoration:line-through double">') && seg.endsWith('</span>')) {
      tokens.push({
        type: 'doubleStrike',
        value: seg.slice('<span style="text-decoration:line-through double">'.length, -'</span>'.length),
      });
    } else if (seg.startsWith('<span style="color:') && seg.endsWith('</span>')) {
      const m = /^<span style="color:(#[0-9a-fA-F]{3,8})">([^<]+)<\/span>$/.exec(seg);
      if (m) {
        tokens.push({ type: 'color', color: sanitizeInlineHexColor(m[1], '#0f172a'), value: m[2] });
      } else {
        tokens.push({ type: 'text', value: seg });
      }
    } else if (seg.startsWith('<span style="font-size:') && seg.endsWith('</span>')) {
      const m = /^<span style="font-size:(\d{1,2})pt">([^<]+)<\/span>$/.exec(seg);
      if (m) {
        const pt = Math.max(8, Math.min(72, Number(m[1]) || 12));
        tokens.push({ type: 'fontSize', sizePt: pt, value: m[2] });
      } else {
        tokens.push({ type: 'text', value: seg });
      }
    } else if (seg.startsWith('~~~') && seg.endsWith('~~~')) {
      tokens.push({ type: 'doubleStrike', value: seg.slice(3, -3) });
    } else if (seg.startsWith('~~') && seg.endsWith('~~')) {
      tokens.push({ type: 'strike', value: seg.slice(2, -2) });
    } else if (seg.startsWith('<u>') && seg.endsWith('</u>')) {
      tokens.push({ type: 'underline', value: seg.slice(3, -4) });
    } else if (seg.startsWith('<mark ') && seg.endsWith('</mark>')) {
      const m = /^<mark style="background:(#[0-9a-fA-F]{3,8})[^"]*">([^<]+)<\/mark>$/.exec(seg);
      if (m) {
        tokens.push({
          type: 'highlight',
          color: sanitizeInlineHexColor(m[1]),
          value: m[2],
        });
      } else {
        tokens.push({ type: 'text', value: seg });
      }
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
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < input.length) {
    tokens.push({ type: 'text', value: input.slice(lastIndex) });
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

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ul', items });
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
  const rawSlides = deckMarkdown
    .replace(/\r\n/g, '\n')
    .split(/\n---\n/g)
    .map((s) => s.trim())
    .filter(Boolean);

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
    return {
      index: idx,
      title: firstHeading && firstHeading.type === 'heading' ? firstHeading.text : `Slide ${idx + 1}`,
      subtitle:
        firstParagraph && firstParagraph.type === 'paragraph'
          ? firstParagraph.text.slice(0, 90)
          : '',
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
      if (tok.type === 'bold') return `<strong>${escapeHtml(tok.value)}</strong>`;
      if (tok.type === 'italic') return `<em>${escapeHtml(tok.value)}</em>`;
      if (tok.type === 'underline') return `<u>${escapeHtml(tok.value)}</u>`;
      if (tok.type === 'strike') return `<del>${escapeHtml(tok.value)}</del>`;
      if (tok.type === 'doubleStrike') {
        return `<span data-vz-double-strike="true" style="text-decoration:line-through double">${escapeHtml(
          tok.value
        )}</span>`;
      }
      if (tok.type === 'highlight') {
        const safeColor = sanitizeInlineHexColor(tok.color);
        return `<mark data-vz-highlight="${safeColor}" style="background:${safeColor};padding:0 3px;border-radius:3px">${escapeHtml(
          tok.value
        )}</mark>`;
      }
      if (tok.type === 'color') {
        const safeColor = sanitizeInlineHexColor(tok.color, '#0f172a');
        return `<span data-vz-color="${safeColor}" style="color:${safeColor}">${escapeHtml(
          tok.value
        )}</span>`;
      }
      if (tok.type === 'fontSize') {
        const pt = Math.max(8, Math.min(72, Math.round(tok.sizePt)));
        return `<span data-vz-fontsize="${pt}" style="font-size:${pt}pt">${escapeHtml(
          tok.value
        )}</span>`;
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
        return `<a href="${escapeHtml(tok.href)}">${escapeHtml(tok.label)}</a>`;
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
        case 'paragraph':
          return `<p>${renderInlineToSafeHtml(b.text)}</p>`;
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

export function markdownToSafeHtml(markdown: string): string {
  // Handle embedded base64 data:image/* AND safe same-origin R2 /api/assets/file/... markdown images
  // Mark <figure> as contenteditable="false" so typing/Enter after an image never traps cursor inside <figcaption>
  const withImages = (markdown || '').replace(
    /!\[([^\]]*)\]\(((?:data:image\/(?:png|jpeg|jpg|webp|avif|jxl|gif|svg\+xml);base64,[A-Za-z0-9+/=\s]+)|(?:\/api\/assets\/file\/[A-Za-z0-9._-]+))\)/gi,
    (_m, alt: string, rawSrc: string) => {
      const src = rawSrc.startsWith('data:') ? rawSrc.replace(/\s+/g, '') : rawSrc.trim();
      return `\n\n<figure data-vz-img-alt="${escapeHtml(alt)}" data-vz-img-src="${escapeHtml(
        src
      )}" contenteditable="false" style="margin:14px 0;user-select:none"><img src="${escapeHtml(
        src
      )}" alt="${escapeHtml(
        alt
      )}" referrerPolicy="no-referrer" style="max-width:100%;height:auto;border-radius:8px;border:1px solid #e2e8f0;display:block" /><figcaption style="font-size:11px;color:#64748b;margin-top:4px">${escapeHtml(
        alt
      )}</figcaption></figure>\n\n`;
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
          return `<p>${renderInlineToSafeHtml(b.text)}</p>`;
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
 * Converts a Clean Paper contentEditable DOM tree safely back into canonical VZ Docs Markdown.
 * Preserves headings, lists, blockquotes, tables, bold, italic, underline, strikethrough,
 * double-strikethrough, highlights, LaTeX math boxes, citations, and embedded images.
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
    if (tag === 'mark') {
      const color = sanitizeInlineHexColor(
        el.getAttribute('data-vz-highlight') || el.style?.backgroundColor || '#fef08a'
      );
      const inner = Array.from(el.childNodes).map(serializeInline).join('');
      return inner ? `<mark style="background:${color};padding:0 3px;border-radius:3px">${inner}</mark>` : '';
    }
    if (tag === 'br') return '\n';

    const inner = Array.from(el.childNodes).map(serializeInline).join('');
    if (!inner && tag !== 'img') return '';

    if (tag === 'strong' || tag === 'b') return `**${inner}**`;
    if (tag === 'em' || tag === 'i') return `*${inner}*`;
    if (tag === 'u') return `<u>${inner}</u>`;
    if (tag === 'del' || tag === 's' || tag === 'strike') return `~~${inner}~~`;
    if (tag === 'code') return `\`${inner}\``;
    if (tag === 'a') {
      const href = sanitizeHref(el.getAttribute('href') || '');
      return href ? `[${inner}](${href})` : inner;
    }
    if (tag === 'span') {
      const deco = (el.style?.textDecoration || '').toLowerCase();
      if (deco.includes('double') && deco.includes('line-through')) {
        return `<span style="text-decoration:line-through double">${inner}</span>`;
      }
      if (deco.includes('underline')) return `<u>${inner}</u>`;
      if (deco.includes('line-through')) return `~~${inner}~~`;
      const fsMatch = /^(\d{1,2})pt$/i.exec((el.style?.fontSize || '').trim());
      if (fsMatch) {
        return `<span style="font-size:${fsMatch[1]}pt">${inner}</span>`;
      }
      const rawColor = (el.style?.color || '').trim();
      if (SAFE_HEX_COLOR_RE.test(rawColor)) {
        return `<span style="color:${rawColor}">${inner}</span>`;
      }
    }
    return inner;
  };

  const serializeFigure = (figEl: HTMLElement): string[] => {
    const out: string[] = [];
    const alt = (figEl.getAttribute('data-vz-img-alt') || figEl.querySelector('img')?.getAttribute('alt') || 'image').replace(/[\[\]]/g, '');
    const src = (figEl.getAttribute('data-vz-img-src') || figEl.querySelector('img')?.getAttribute('src') || '').trim();
    if (isSafeEmbeddedImageSrc(src)) {
      out.push(`![${alt}](${src})`);
    }
    // Safety recovery: if user somehow typed extra paragraphs inside <figure> or <figcaption>, preserve them instead of dropping text
    const caption = figEl.querySelector('figcaption');
    if (caption) {
      const extraLines = (caption.textContent || '')
        .replace(/\u00A0/g, ' ')
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && l !== alt.trim());
      for (const line of extraLines) {
        out.push(guardLiteralParagraph(line));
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
    if (tag === 'figure' && (el.hasAttribute('data-vz-img-src') || el.querySelector('img'))) {
      blocks.push(...serializeFigure(el));
      continue;
    }
    if (tag === 'img') {
      const alt = (el.getAttribute('alt') || 'image').replace(/[\[\]]/g, '');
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
      const items = Array.from(el.querySelectorAll(':scope > li'))
        .map((li) => `- ${Array.from(li.childNodes).map(serializeInline).join('').trim()}`)
        .filter((line) => line.length > 2);
      if (items.length) blocks.push(items.join('\n'));
      continue;
    }
    if (tag === 'ol') {
      const items = Array.from(el.querySelectorAll(':scope > li'))
        .map((li, idx) => `${idx + 1}. ${Array.from(li.childNodes).map(serializeInline).join('').trim()}`)
        .filter((line) => line.length > 3);
      if (items.length) blocks.push(items.join('\n'));
      continue;
    }
    if (tag === 'table') {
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
    if (txt) blocks.push(guardLiteralParagraph(txt));
  }

  return blocks.join('\n\n');
}
