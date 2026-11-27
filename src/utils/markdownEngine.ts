export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; href: string };

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'blockquote'; text: string }
  | { type: 'code'; language: string; code: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'hr' };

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
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: input.slice(lastIndex, match.index) });
    }
    const seg = match[0];
    if (seg.startsWith('**') && seg.endsWith('**')) {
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

    // Heading
    const hMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (hMatch) {
      const level = hMatch[1].length as 1 | 2 | 3;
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

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,3}\s|```|>|[-*+]\s|\d+\.\s|-{3,})/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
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
  // Handle embedded base64 data:image/* markdown images safely
  const withImages = (markdown || '').replace(
    /!\[([^\]]*)\]\((data:image\/(?:png|jpeg|jpg|webp|avif|jxl|gif);base64,[A-Za-z0-9+/=]+)\)/gi,
    (_m, alt: string, src: string) =>
      `<figure style="margin:12px 0"><img src="${escapeHtml(src)}" alt="${escapeHtml(
        alt
      )}" style="max-width:100%;height:auto;border-radius:8px;border:1px solid #e2e8f0" /><figcaption style="font-size:11px;color:#64748b;margin-top:4px">${escapeHtml(
        alt
      )}</figcaption></figure>`
  );

  const blocks = parseMarkdownBlocks(withImages);
  return blocks
    .map((b) => {
      switch (b.type) {
        case 'heading':
          return `<h${b.level}>${renderInlineToSafeHtml(b.text)}</h${b.level}>`;
        case 'paragraph':
          if (b.text.startsWith('<figure ') && b.text.endsWith('</figure>')) {
            return b.text;
          }
          return `<p>${renderInlineToSafeHtml(b.text)}</p>`;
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
    .join('\n');
}

