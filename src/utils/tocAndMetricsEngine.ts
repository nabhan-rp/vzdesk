import type { DeskDocType, DeskDocument, PressData } from '../types/desk';

export interface TocHeadingItem {
  id: string;
  level: 1 | 2 | 3 | 4;
  text: string;
  lineIndex: number;
  headingOrderIndex: number;
  sectionId?: string;
  kicker?: string;
}

export interface RealtimeTextMetrics {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  paragraphs: number;
  lines: number;
  readingTimeMinutes: number;
  readingTimeLabel: { id: string; en: string };
  isTextSupported: boolean;
}

export const TEXT_SUPPORTED_DOC_TYPES: ReadonlySet<DeskDocType> = new Set<DeskDocType>([
  'docs',
  'press',
  'diary',
  'presentations',
  'forms',
  'flowcharts',
  'math',
  'ekonometrics',
  'sheets',
  'draw',
  'design',
  'motion',
  'chat',
  'groups',
  'contacts',
]);

/**
 * Strips inline Markdown syntax and HTML tags from a heading line
 * so the Table of Contents displays clean, human-readable section titles.
 */
export function cleanHeadingDisplayText(raw: string): string {
  return String(raw || '')
    .replace(/\u200B/g, '')
    .replace(/\s+#+\s*$/, '')
    .replace(/\\cite\{([A-Za-z0-9_.:-]{1,80})\}/g, '[$1]')
    .replace(/\$\$([^$]+)\$\$/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

function slugifyHeadingId(text: string, index: number): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `toc-h-${index}-${base || 'section'}`;
}

/**
 * Parses Markdown content to extract H1..H4 headings for the Dynamic Table of Contents.
 * Safely ignores lines inside fenced code blocks (``` or ~~~) and literal-guarded lines (\u200B).
 */
export function parseMarkdownTocHeadings(markdown: string): TocHeadingItem[] {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const items: TocHeadingItem[] = [];
  let inFencedCode = false;
  let headingOrderIndex = 0;

  for (let idx = 0; idx < lines.length; idx++) {
    const rawLine = lines[idx];
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inFencedCode = !inFencedCode;
      continue;
    }
    if (inFencedCode) continue;

    // Skip lines explicitly guarded as literal text in Pure/Complex Paper mode
    if (rawLine.startsWith('\u200B') || trimmed.startsWith('\u200B')) {
      continue;
    }

    const match = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (!match) continue;

    const level = Math.min(4, Math.max(1, match[1].length)) as 1 | 2 | 3 | 4;
    const cleanText = cleanHeadingDisplayText(match[2]);
    if (!cleanText) continue;

    items.push({
      id: slugifyHeadingId(cleanText, headingOrderIndex),
      level,
      text: cleanText,
      lineIndex: idx,
      headingOrderIndex,
    });
    headingOrderIndex += 1;
  }

  return items;
}

/**
 * Builds a dynamic Table of Contents for VZ Press ('press') documents,
 * combining the Lead Headline, each Press Section (kicker + heading),
 * and any nested Markdown subheadings inside section bodies.
 */
export function parsePressTocHeadings(
  pressData?: PressData | null,
  fallbackTitle = 'Untitled Press Issue'
): TocHeadingItem[] {
  if (!pressData) return [];
  const items: TocHeadingItem[] = [];
  let orderIdx = 0;

  const leadText = cleanHeadingDisplayText(pressData.leadTitle || fallbackTitle);
  if (leadText) {
    items.push({
      id: `toc-press-lead`,
      level: 1,
      text: leadText,
      lineIndex: 0,
      headingOrderIndex: orderIdx++,
      sectionId: 'press-lead',
      kicker: pressData.masthead || 'VZ PRESS',
    });
  }

  const sections = Array.isArray(pressData.sections) ? pressData.sections : [];
  sections.forEach((sec, secIdx) => {
    const headingText = cleanHeadingDisplayText(sec.heading || sec.kicker || `Rubrik ${secIdx + 1}`);
    items.push({
      id: `toc-press-sec-${sec.id}`,
      level: 2,
      text: headingText,
      lineIndex: secIdx + 1,
      headingOrderIndex: orderIdx++,
      sectionId: sec.id,
      kicker: sec.kicker || undefined,
    });

    // Also parse any Markdown headings (#, ##, ###) written inside a section body
    if (sec.body) {
      const bodyLines = sec.body.replace(/\r\n/g, '\n').split('\n');
      bodyLines.forEach((line, bodyLineIdx) => {
        const m = /^(#{1,4})\s+(.+)$/.exec(line.trim());
        if (m) {
          const subText = cleanHeadingDisplayText(m[2]);
          if (subText) {
            items.push({
              id: `toc-press-sec-${sec.id}-sub-${bodyLineIdx}`,
              level: 3,
              text: subText,
              lineIndex: bodyLineIdx,
              headingOrderIndex: orderIdx++,
              sectionId: sec.id,
            });
          }
        }
      });
    }
  });

  return items;
}

/**
 * Strips inline base64 data URIs (`data:image/...;base64,...`) from text before computing
 * word/character metrics so embedded images do not artificially inflate character counts.
 */
export function stripEmbeddedDataUrlsForMetrics(raw: string): string {
  return String(raw || '')
    .replace(/\u200B/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/!\[([^\]]*)\]\((?:data:[^)]+|\/api\/assets\/file\/[^)]+)\)/gi, '$1')
    .replace(/data:[a-zA-Z0-9/+.-]+;base64,[A-Za-z0-9+/=]+/g, '');
}

/**
 * Computes real-time word count, character count (with & without spaces),
 * paragraph count, line count, and estimated reading time (at 200 WPM).
 */
export function computeRealtimeTextMetrics(
  rawText: string,
  isTextSupported = true
): RealtimeTextMetrics {
  const cleaned = stripEmbeddedDataUrlsForMetrics(rawText);
  const normalized = cleaned.replace(/\r\n/g, '\n');
  const trimmed = normalized.trim();

  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const characters = normalized.length;
  const charactersNoSpaces = normalized.replace(/\s+/g, '').length;
  const paragraphs = trimmed
    ? trimmed
        .split(/\n\s*\n+/)
        .map((p) => p.trim())
        .filter(Boolean).length
    : 0;
  const lines = normalized ? normalized.split('\n').length : 0;
  const readingTimeMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 200));

  const readingTimeLabel =
    words === 0
      ? { id: '0 mnt baca', en: '0 min read' }
      : words < 100
      ? { id: '< 1 mnt baca', en: '< 1 min read' }
      : { id: `~${readingTimeMinutes} mnt baca`, en: `~${readingTimeMinutes} min read` };

  return {
    words,
    characters,
    charactersNoSpaces,
    paragraphs,
    lines,
    readingTimeMinutes,
    readingTimeLabel,
    isTextSupported,
  };
}

/**
 * Extracts all user-authored text content from any text-supporting VZ Desk document.
 * Always prioritizes `liveDocContentOverride` (or `doc.docContent`) when provided so changes
 * to `docContent` update word & character counts in real time.
 */
export function extractDocumentTextPayload(
  doc: DeskDocument,
  liveDocContentOverride?: string
): { text: string; isTextSupported: boolean } {
  const effectiveDocContent =
    liveDocContentOverride !== undefined ? liveDocContentOverride : doc.docContent;

  const isSupportedType =
    TEXT_SUPPORTED_DOC_TYPES.has(doc.type) ||
    typeof effectiveDocContent === 'string';

  if (doc.type === 'docs') {
    return {
      text: effectiveDocContent ?? '',
      isTextSupported: true,
    };
  }

  const parts: string[] = [];
  if (typeof effectiveDocContent === 'string' && effectiveDocContent.trim()) {
    parts.push(effectiveDocContent);
  }

  switch (doc.type) {
    case 'press': {
      const p = doc.pressData;
      if (p) {
        if (p.leadTitle) parts.push(p.leadTitle);
        if (p.leadSummary) parts.push(p.leadSummary);
        for (const sec of p.sections || []) {
          const secParts = [sec.kicker, sec.heading, sec.body, sec.pullQuote, sec.calloutBox]
            .filter(Boolean)
            .join('\n');
          if (secParts) parts.push(secParts);
        }
      }
      break;
    }
    case 'diary': {
      const d = doc.diaryData;
      if (d) {
        for (const entry of d.entries || []) {
          const entryText = [entry.title, entry.body].filter(Boolean).join('\n');
          if (entryText) parts.push(entryText);
        }
      }
      break;
    }
    case 'presentations': {
      const pr = doc.presentationData;
      if (pr) {
        if (pr.markdown) parts.push(pr.markdown);
        if (pr.speakerNotes) {
          for (const note of Object.values(pr.speakerNotes)) {
            if (note) parts.push(note);
          }
        }
      }
      break;
    }
    case 'forms': {
      const f = doc.formData;
      if (f) {
        if (f.description) parts.push(f.description);
        for (const field of f.fields || []) {
          const fText = [field.label, field.placeholder, ...(field.options || [])]
            .filter(Boolean)
            .join(' ');
          if (fText) parts.push(fText);
        }
      }
      break;
    }
    case 'flowcharts': {
      const fl = doc.flowchartData;
      if (fl) {
        for (const node of fl.nodes || []) {
          const nText = [node.label, node.sublabel].filter(Boolean).join(' ');
          if (nText) parts.push(nText);
        }
        for (const edge of fl.edges || []) {
          if (edge.label) parts.push(edge.label);
        }
      }
      break;
    }
    case 'math': {
      const m = doc.mathData;
      if (m) {
        for (const block of m.blocks || []) {
          const bText = [block.label, block.expression, block.note].filter(Boolean).join(' ');
          if (bText) parts.push(bText);
        }
      }
      break;
    }
    case 'ekonometrics': {
      const ek = doc.ekonometricsData;
      if (ek) {
        if (ek.notes) parts.push(ek.notes);
        for (const row of ek.rows || []) {
          if (row.label) parts.push(row.label);
        }
      }
      break;
    }
    case 'sheets': {
      const sh = doc.sheetData;
      if (sh && sh.cells) {
        const cellTexts = Object.values(sh.cells).filter((v) => typeof v === 'string' && v.trim());
        if (cellTexts.length > 0) parts.push(cellTexts.join(' '));
      }
      break;
    }
    case 'draw': {
      const dr = doc.drawData;
      if (dr) {
        for (const shape of dr.shapes || []) {
          if (shape.text) parts.push(shape.text);
        }
      }
      break;
    }
    case 'design': {
      const ds = doc.designData;
      if (ds) {
        for (const layer of ds.layers || []) {
          if (layer.text) parts.push(layer.text);
        }
      }
      break;
    }
    case 'motion': {
      const mo = doc.motionData;
      if (mo) {
        for (const track of mo.tracks || []) {
          if (track.text) parts.push(track.text);
        }
      }
      break;
    }
    case 'chat': {
      const c = doc.chatData;
      if (c) {
        for (const ch of c.channels || []) {
          if (ch.topic) parts.push(ch.topic);
          for (const msg of ch.messages || []) {
            if (msg.text) parts.push(msg.text);
          }
        }
      }
      break;
    }
    case 'groups': {
      const g = doc.groupsData;
      if (g) {
        for (const grp of g.groups || []) {
          const gText = [grp.name, grp.handle, grp.description].filter(Boolean).join(' ');
          if (gText) parts.push(gText);
        }
      }
      break;
    }
    case 'contacts': {
      const ct = doc.contactsData;
      if (ct) {
        for (const person of ct.contacts || []) {
          const pText = [person.name, person.role, person.org, person.groupTag]
            .filter(Boolean)
            .join(' ');
          if (pText) parts.push(pText);
        }
      }
      break;
    }
    default:
      break;
  }

  return {
    text: parts.join('\n\n'),
    isTextSupported: isSupportedType,
  };
}

/**
 * High-level helper that computes real-time text metrics directly from a DeskDocument
 * (and optional live `docContent` override).
 */
export function getDocumentRealtimeTextMetrics(
  doc: DeskDocument,
  liveDocContentOverride?: string
): RealtimeTextMetrics {
  const { text, isTextSupported } = extractDocumentTextPayload(doc, liveDocContentOverride);
  return computeRealtimeTextMetrics(text, isTextSupported);
}

const AUTO_TOC_BLOCK_RE = /<!--\s*vz-toc:auto\s*-->[\s\S]*?<!--\s*\/vz-toc\s*-->/i;

export function hasAutoTocBlock(markdown: string): boolean {
  return AUTO_TOC_BLOCK_RE.test(String(markdown || ''));
}

/**
 * Generates an automatic Markdown Table of Contents block synchronized with all H1–H4 headings
 * in the document (excluding the TOC's own heading).
 */
export function buildAutoTocMarkdown(markdown: string, lang: 'id' | 'en' = 'id'): string {
  const strippedOfOldToc = String(markdown || '').replace(AUTO_TOC_BLOCK_RE, '');
  const headings = parseMarkdownTocHeadings(strippedOfOldToc).filter(
    (h) => !/^(daftar isi|table of contents)$/i.test(h.text.trim())
  );

  const title = lang === 'id' ? 'Daftar Isi' : 'Table of Contents';
  if (headings.length === 0) {
    const emptyHint =
      lang === 'id'
        ? '- *(Belum ada Heading H1–H4. Tambahkan judul bab lalu klik Perbarui Daftar Isi.)*'
        : '- *(No H1–H4 headings yet. Add section headings then click Update TOC.)*';
    return `<!-- vz-toc:auto -->\n## ${title}\n\n${emptyHint}\n<!-- /vz-toc -->`;
  }

  let topCounter = 0;
  let subCounter = 0;
  const lines = headings.map((h) => {
    if (h.level === 1) {
      topCounter += 1;
      subCounter = 0;
      return `- **${topCounter}. ${h.text}**`;
    }
    if (h.level === 2) {
      subCounter += 1;
      const prefix = topCounter > 0 ? `${topCounter}.${subCounter} ` : '';
      return `  - ${prefix}${h.text}`;
    }
    const indent = '  '.repeat(Math.max(1, h.level - 1));
    return `${indent}- ${h.text}`;
  });

  return `<!-- vz-toc:auto -->\n## ${title}\n\n${lines.join('\n')}\n<!-- /vz-toc -->`;
}

/**
 * Generates an editable Manual Table of Contents template that users can freely customize.
 */
export function buildManualTocMarkdown(lang: 'id' | 'en' = 'id'): string {
  if (lang === 'en') {
    return [
      '<!-- vz-toc:manual -->',
      '## Table of Contents',
      '',
      '- **1. Introduction** ................................. 1',
      '  - 1.1 Background .................................... 1',
      '  - 1.2 Objectives .................................... 2',
      '- **2. Discussion & Analysis** ........................ 3',
      '  - 2.1 Methodology ................................... 3',
      '  - 2.2 Key Findings .................................. 4',
      '- **3. Conclusion & References** ...................... 5',
      '<!-- /vz-toc -->',
    ].join('\n');
  }
  return [
    '<!-- vz-toc:manual -->',
    '## Daftar Isi',
    '',
    '- **Bab I. Pendahuluan** .............................. 1',
    '  - 1.1 Latar Belakang ................................ 1',
    '  - 1.2 Rumusan Masalah ............................... 2',
    '- **Bab II. Pembahasan & Analisis** ................... 3',
    '  - 2.1 Metodologi .................................... 3',
    '  - 2.2 Hasil Utama ................................... 4',
    '- **Bab III. Penutup & Daftar Pustaka** ............... 5',
    '<!-- /vz-toc -->',
  ].join('\n');
}

/**
 * Inserts or updates the Automatic TOC block inside the document Markdown.
 * If an existing `<!-- vz-toc:auto -->...<!-- /vz-toc -->` block exists, replaces it in-place;
 * otherwise inserts right after the first H1 title (or at the very top).
 */
export function upsertAutoTocInMarkdown(markdown: string, lang: 'id' | 'en' = 'id'): string {
  const src = String(markdown || '');
  const tocBlock = buildAutoTocMarkdown(src, lang);
  if (AUTO_TOC_BLOCK_RE.test(src)) {
    return src.replace(AUTO_TOC_BLOCK_RE, tocBlock);
  }
  const trimmed = src.trim();
  if (!trimmed) return `${tocBlock}\n\n`;
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  const firstNonEmptyIdx = lines.findIndex((l) => l.trim() !== '');
  if (firstNonEmptyIdx >= 0 && /^#\s+/.test(lines[firstNonEmptyIdx].trim())) {
    const before = lines.slice(0, firstNonEmptyIdx + 1).join('\n').trimEnd();
    const after = lines.slice(firstNonEmptyIdx + 1).join('\n').trimStart();
    return after ? `${before}\n\n${tocBlock}\n\n${after}` : `${before}\n\n${tocBlock}\n\n`;
  }
  return `${tocBlock}\n\n${trimmed}`;
}
