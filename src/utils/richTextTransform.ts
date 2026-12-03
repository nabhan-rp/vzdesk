import { resolveFontFamilyCss } from './customFonts';
import { transformTextCase, type TextCaseTransformMode } from './hunspellEngine';
import {
  normalizeNestedInlineTags,
  sanitizeFontFamilyToken,
  sanitizeInlineHexColor,
} from './markdownEngine';

export type RichTextActionKind =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'doubleStrike'
  | 'sup'
  | 'sub'
  | 'code'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'blockquote'
  | 'ul'
  | 'bulletStyle'
  | 'ol'
  | 'numberStyle'
  | 'align'
  | 'indent'
  | 'color'
  | 'highlight'
  | 'fontFamily'
  | 'fontSize'
  | 'case'
  | 'link'
  | 'clearFormat'
  | 'copy'
  | 'reviewComment';

export interface RichTextTransformResult {
  nextValue: string;
  selectionStart: number;
  selectionEnd: number;
  copiedText?: string;
}

const BULLET_PREFIX_MAP: Record<string, string> = {
  disc: '- ',
  arrow: '→ ',
  square: '■ ',
  triangle: '▸ ',
  check: '✓ ',
  diamond: '◆ ',
};

/**
 * Strips rich Markdown & inline HTML formatting back to clean plain text.
 */
export function stripRichFormatting(input: string): string {
  return String(input || '')
    .replace(/<p\s+data-vz-[^>]*>([\s\S]*?)<\/p>/gi, '$1')
    .replace(/<span[^>]*>([\s\S]*?)<\/span>/gi, '$1')
    .replace(/<mark[^>]*>([\s\S]*?)<\/mark>/gi, '$1')
    .replace(/<\/?(?:u|sup|sub|strong|em|del|b|i)>/gi, '')
    .replace(/~~~([^~]+)~~~/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/^(?:#{1,4}\s+|>\s+|(?:[-*+]|→|■|▸|✓|◆)\s+|\d+\.\s+)/gm, '');
}

/**
 * Pure, deterministic rich-text transformer matching every VZ Docs formatting
 * capability (both floating selection toolbar shortcuts and full ribbon controls).
 * Works on any `<textarea>` or string value + `[start, end]` selection range.
 */
export function applyRichTextAction(params: {
  value: string;
  selectionStart: number;
  selectionEnd: number;
  kind: RichTextActionKind;
  arg?: string;
  linkUrl?: string;
}): RichTextTransformResult {
  const { value, kind, arg, linkUrl } = params;
  const safeVal = String(value ?? '');
  const start = Math.max(0, Math.min(safeVal.length, params.selectionStart));
  const end = Math.max(start, Math.min(safeVal.length, params.selectionEnd));
  const selected = safeVal.slice(start, end);
  const before = safeVal.slice(0, start);
  const after = safeVal.slice(end);

  const wrap = (prefix: string, suffix: string, fallback: string): RichTextTransformResult => {
    const inner = selected || fallback;
    const nextValue = `${before}${prefix}${inner}${suffix}${after}`;
    const nextStart = start + prefix.length;
    const nextEnd = nextStart + inner.length;
    return { nextValue, selectionStart: nextStart, selectionEnd: nextEnd };
  };

  const transformLineBlock = (fn: (line: string, lineIndex: number) => string): RichTextTransformResult => {
    const lineStart = safeVal.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const lineEndRaw = safeVal.indexOf('\n', end);
    const lineEnd = lineEndRaw === -1 ? safeVal.length : lineEndRaw;
    const block = safeVal.slice(lineStart, lineEnd);
    const lines = block.split('\n');
    const transformed = lines.map((line, idx) => fn(line, idx)).join('\n');
    const nextValue = `${safeVal.slice(0, lineStart)}${transformed}${safeVal.slice(lineEnd)}`;
    return {
      nextValue,
      selectionStart: lineStart,
      selectionEnd: lineStart + transformed.length,
    };
  };

  switch (kind) {
    case 'bold':
      return wrap('**', '**', 'teks tebal');
    case 'italic':
      return wrap('*', '*', 'teks miring');
    case 'underline':
      return wrap('<u>', '</u>', 'garis bawah');
    case 'strike':
      return wrap('~~', '~~', 'coret');
    case 'doubleStrike': {
      const res = wrap('<span style="text-decoration:line-through double">', '</span>', 'coret ganda');
      return { ...res, nextValue: normalizeNestedInlineTags(res.nextValue) };
    }
    case 'sup':
      return wrap('<sup>', '</sup>', '2');
    case 'sub':
      return wrap('<sub>', '</sub>', '2');
    case 'code':
      return wrap('`', '`', 'kode');
    case 'color': {
      const hex = sanitizeInlineHexColor(arg || '#2563eb', '#2563eb');
      const res = wrap(`<span style="color:${hex}">`, '</span>', 'teks berwarna');
      return { ...res, nextValue: normalizeNestedInlineTags(res.nextValue) };
    }
    case 'highlight': {
      const hex = sanitizeInlineHexColor(arg || '#fef08a', '#fef08a');
      const res = wrap(`<mark style="background:${hex};padding:0 3px;border-radius:3px">`, '</mark>', 'sorotan');
      return { ...res, nextValue: normalizeNestedInlineTags(res.nextValue) };
    }
    case 'fontSize': {
      const pt = Math.max(8, Math.min(48, Math.round(Number(arg) || 14)));
      const res = wrap(`<span style="font-size:${pt}pt">`, '</span>', 'teks ukuran khusus');
      return { ...res, nextValue: normalizeNestedInlineTags(res.nextValue) };
    }
    case 'fontFamily': {
      const cssFont = sanitizeFontFamilyToken(resolveFontFamilyCss(arg || 'sans'));
      const fontKey = sanitizeFontFamilyToken(arg || 'sans');
      const res = wrap(`<span data-vz-font="${fontKey}" style="font-family:${cssFont}">`, '</span>', 'teks font khusus');
      return { ...res, nextValue: normalizeNestedInlineTags(res.nextValue) };
    }
    case 'case': {
      const mode = (arg || 'upper') as TextCaseTransformMode;
      if (!selected) {
        return transformLineBlock((line) => transformTextCase(line, mode));
      }
      const nextChunk = transformTextCase(selected, mode);
      return {
        nextValue: `${before}${nextChunk}${after}`,
        selectionStart: start,
        selectionEnd: start + nextChunk.length,
      };
    }
    case 'h1':
      return transformLineBlock((line) => `# ${line.replace(/^#{1,4}\s+/, '') || 'Judul Utama'}`);
    case 'h2':
      return transformLineBlock((line) => `## ${line.replace(/^#{1,4}\s+/, '') || 'Subjudul'}`);
    case 'h3':
      return transformLineBlock((line) => `### ${line.replace(/^#{1,4}\s+/, '') || 'Subbagian'}`);
    case 'blockquote':
      return transformLineBlock((line) => `> ${line.replace(/^>\s+/, '') || 'Kutipan'}`);
    case 'ul':
      return transformLineBlock((line) => `- ${line.replace(/^(?:[-*+]|→|■|▸|✓|◆)\s+/, '') || 'Butir daftar'}`);
    case 'bulletStyle': {
      const prefix = BULLET_PREFIX_MAP[arg || 'disc'] || '- ';
      return transformLineBlock((line) => `${prefix}${line.replace(/^(?:[-*+]|→|■|▸|✓|◆)\s+/, '') || 'Butir daftar'}`);
    }
    case 'ol':
    case 'numberStyle': {
      const formatIndex = (idx: number): string => {
        if (arg === 'lower-alpha') return `${String.fromCharCode(97 + (idx % 26))}. `;
        if (arg === 'upper-alpha') return `${String.fromCharCode(65 + (idx % 26))}. `;
        if (arg === 'lower-roman') {
          const romans = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];
          return `${romans[idx] || idx + 1}. `;
        }
        if (arg === 'upper-roman') {
          const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
          return `${romans[idx] || idx + 1}. `;
        }
        return `${idx + 1}. `;
      };
      return transformLineBlock((line, idx) => {
        const cleaned = line.replace(/^(?:\d+|[a-zA-Z]|[ivxIVX]+)\.\s+/, '');
        if (!arg || arg === 'decimal') {
          return `${idx + 1}. ${cleaned || 'Butir bernomor'}`;
        }
        return `${formatIndex(idx)}${cleaned || 'Butir bernomor'}`;
      });
    }
    case 'align': {
      const align = (['left', 'center', 'right', 'justify'].includes(arg || '')
        ? arg
        : 'left') as 'left' | 'center' | 'right' | 'justify';
      return transformLineBlock((line) => {
        const trimmed = line.trim();
        const existingIndent = /data-vz-indent="(\d+)"/.exec(trimmed)?.[1];
        const inner = trimmed.replace(/^<p\s+data-vz-[^>]*>([\s\S]*)<\/p>$/i, '$1') || 'Paragraf';
        if (align === 'left' && !existingIndent) {
          return inner;
        }
        const indentAttr = existingIndent ? ` data-vz-indent="${existingIndent}"` : '';
        return `<p data-vz-align="${align}"${indentAttr}>${inner}</p>`;
      });
    }
    case 'indent': {
      const delta = Number(arg) < 0 ? -1 : 1;
      return transformLineBlock((line) => {
        const trimmed = line.trim();
        const existingAlign = /data-vz-align="(left|center|right|justify)"/.exec(trimmed)?.[1];
        const currentIndent = Number(/data-vz-indent="(\d+)"/.exec(trimmed)?.[1] || 0);
        const nextIndent = Math.max(0, Math.min(6, currentIndent + delta));
        const inner = trimmed.replace(/^<p\s+data-vz-[^>]*>([\s\S]*)<\/p>$/i, '$1') || 'Paragraf';
        if (nextIndent === 0 && (!existingAlign || existingAlign === 'left')) {
          return inner;
        }
        const alignAttr = existingAlign ? ` data-vz-align="${existingAlign}"` : '';
        const indentAttr = nextIndent > 0 ? ` data-vz-indent="${nextIndent}"` : '';
        return `<p${alignAttr}${indentAttr}>${inner}</p>`;
      });
    }
    case 'link': {
      const href = (linkUrl || arg || 'https://').trim();
      const label = selected || 'Teks tautan';
      const nextChunk = `[${label}](${href})`;
      return {
        nextValue: `${before}${nextChunk}${after}`,
        selectionStart: start + 1,
        selectionEnd: start + 1 + label.length,
      };
    }
    case 'clearFormat': {
      if (!selected) {
        return transformLineBlock((line) => stripRichFormatting(line));
      }
      const cleaned = stripRichFormatting(selected);
      return {
        nextValue: `${before}${cleaned}${after}`,
        selectionStart: start,
        selectionEnd: start + cleaned.length,
      };
    }
    case 'copy':
      return {
        nextValue: safeVal,
        selectionStart: start,
        selectionEnd: end,
        copiedText: selected || safeVal,
      };
    case 'reviewComment':
    default:
      return {
        nextValue: safeVal,
        selectionStart: start,
        selectionEnd: end,
      };
  }
}

/**
 * Measures the approximate screen-space bounding rectangle of a text selection
 * inside an HTMLTextAreaElement or HTMLInputElement using an off-screen mirror div,
 * so the desktop floating RichTextSelectionToolbar anchors right above/below the
 * exact selected line without ever covering the text.
 */
export function measureInputSelectionRect(
  el: HTMLTextAreaElement | HTMLInputElement,
  selectionStart: number,
  selectionEnd: number
): { top: number; bottom: number; left: number; width: number; height: number } {
  const elRect = el.getBoundingClientRect();
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return {
      top: elRect.top + 8,
      bottom: elRect.top + 28,
      left: elRect.left + 12,
      width: Math.min(200, elRect.width),
      height: 20,
    };
  }

  const cs = window.getComputedStyle(el);
  const mirror = document.createElement('div');
  const styleProps = [
    'boxSizing',
    'width',
    'fontFamily',
    'fontSize',
    'fontWeight',
    'fontStyle',
    'letterSpacing',
    'lineHeight',
    'paddingTop',
    'paddingRight',
    'paddingBottom',
    'paddingLeft',
    'borderTopWidth',
    'borderRightWidth',
    'borderBottomWidth',
    'borderLeftWidth',
    'textTransform',
    'wordBreak',
    'overflowWrap',
  ] as const;

  mirror.style.position = 'fixed';
  mirror.style.visibility = 'hidden';
  mirror.style.pointerEvents = 'none';
  mirror.style.top = '-9999px';
  mirror.style.left = '-9999px';
  mirror.style.whiteSpace = el.tagName === 'INPUT' ? 'pre' : 'pre-wrap';

  for (const prop of styleProps) {
    mirror.style[prop] = cs[prop];
  }

  const val = el.value || '';
  const start = Math.max(0, Math.min(val.length, selectionStart));
  const end = Math.max(start, Math.min(val.length, selectionEnd));

  const beforeText = document.createTextNode(val.slice(0, start));
  const span = document.createElement('span');
  span.textContent = val.slice(start, end) || '\u200b';
  const afterText = document.createTextNode(val.slice(end));

  mirror.appendChild(beforeText);
  mirror.appendChild(span);
  mirror.appendChild(afterText);
  document.body.appendChild(mirror);

  const mirrorRect = mirror.getBoundingClientRect();
  const spanRect = span.getBoundingClientRect();
  document.body.removeChild(mirror);

  const lineHeight = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4 || 20;
  const relTop = spanRect.top - mirrorRect.top - el.scrollTop;
  const relLeft = spanRect.left - mirrorRect.left - el.scrollLeft;

  const clampedTop = Math.max(elRect.top, Math.min(elRect.bottom - lineHeight, elRect.top + relTop));
  const clampedLeft = Math.max(elRect.left + 8, Math.min(elRect.right - 24, elRect.left + relLeft));
  const height = Math.max(lineHeight, Math.min(elRect.height, spanRect.height || lineHeight));

  return {
    top: clampedTop,
    bottom: Math.min(elRect.bottom, clampedTop + height),
    left: clampedLeft,
    width: Math.max(24, Math.min(elRect.width - 16, spanRect.width || 40)),
    height,
  };
}
