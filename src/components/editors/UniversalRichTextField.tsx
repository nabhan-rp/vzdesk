import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  ChevronUp,
  Code,
  Code2,
  Copy,
  Edit3,
  Eraser,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  Quote,
  Strikethrough,
  Subscript,
  Superscript,
  Type,
  Underline,
  X,
} from 'lucide-react';
import type { Language, UserCustomFont } from '../../types/desk';
import {
  BUILTIN_DESK_FONTS,
  loadUserCustomFonts,
  resolveFontFamilyCss,
} from '../../utils/customFonts';
import { transformTextCase, type TextCaseTransformMode } from '../../utils/hunspellEngine';
import {
  cleanDomElementToMarkdown,
  markdownToSafeHtml,
  sanitizeFontFamilyToken,
  sanitizeInlineHexColor,
} from '../../utils/markdownEngine';
import {
  applyRichTextAction,
  measureInputSelectionRect,
  type RichTextActionKind,
} from '../../utils/richTextTransform';
import {
  computeSelectionToolbarPosition,
  computeVisualViewportBottomOffset,
  MOBILE_SELECTION_DOCK_BREAKPOINT,
  shouldShowMobileSelectionDock,
  type SelectionToolbarPosition,
} from '../../utils/selectionToolbarPosition';
import { ColorPickerPopover } from '../ColorPickerPopover';
import { RichTextSelectionToolbar } from './DocsAdvancedDrawers';
import { MarkdownRenderer } from './MarkdownRenderer';

const FONT_SIZE_OPTIONS = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48];

const HIGHLIGHT_SWATCHES = [
  { hex: '#fef08a', label: 'Kuning' },
  { hex: '#bbf7d0', label: 'Hijau' },
  { hex: '#bae6fd', label: 'Biru' },
  { hex: '#fbcfe8', label: 'Merah Muda' },
  { hex: '#fed7aa', label: 'Oranye' },
  { hex: '#e9d5ff', label: 'Ungu' },
];

const TEXT_COLOR_SWATCHES = [
  { hex: '#0f172a', label: 'Hitam' },
  { hex: '#2563eb', label: 'Biru' },
  { hex: '#dc2626', label: 'Merah' },
  { hex: '#16a34a', label: 'Hijau' },
  { hex: '#9333ea', label: 'Ungu' },
  { hex: '#ea580c', label: 'Oranye' },
];

function useLiveCustomFonts(): UserCustomFont[] {
  const [fonts, setFonts] = useState<UserCustomFont[]>(() => loadUserCustomFonts());

  useEffect(() => {
    const refresh = () => setFonts(loadUserCustomFonts());
    refresh();
    window.addEventListener('vz:custom-fonts-updated', refresh);
    return () => window.removeEventListener('vz:custom-fonts-updated', refresh);
  }, []);

  return fonts;
}

function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.innerWidth < MOBILE_SELECTION_DOCK_BREAKPOINT
  );
}

function findClosestBlockElement(node: Node | null, root: HTMLElement): HTMLElement | null {
  let cur: Node | null = node;
  while (cur && cur !== root) {
    if (cur.nodeType === 1) {
      const tag = (cur as HTMLElement).tagName.toLowerCase();
      if (['p', 'div', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'li'].includes(tag)) {
        return cur as HTMLElement;
      }
    }
    cur = cur.parentNode;
  }
  return null;
}

function unwrapDescendantStyleNodes(
  fragment: DocumentFragment,
  attrName: string
): void {
  const matches = Array.from(fragment.querySelectorAll(`[${attrName}]`));
  for (const node of matches) {
    const parent = node.parentNode;
    if (!parent) continue;
    while (node.firstChild) {
      parent.insertBefore(node.firstChild, node);
    }
    parent.removeChild(node);
  }
}

function wrapDomRangeWithElement(
  range: Range,
  el: HTMLElement,
  fallbackText: string,
  root?: HTMLElement,
  dedupeAttrName?: string
): Range {
  // If selection is collapsed inside an existing element with the same style attribute, update it in-place
  if (dedupeAttrName && root) {
    const ancestorNode =
      range.commonAncestorContainer.nodeType === 1
        ? (range.commonAncestorContainer as HTMLElement)
        : range.commonAncestorContainer.parentElement;
    const existing = ancestorNode?.closest(`[${dedupeAttrName}]`) as HTMLElement | null;
    if (existing && root.contains(existing)) {
      const selectedText = range.toString().trim();
      const existingText = (existing.textContent || '').trim();
      if (!range.collapsed && selectedText && selectedText === existingText) {
        const attrVal = el.getAttribute(dedupeAttrName);
        if (attrVal !== null) existing.setAttribute(dedupeAttrName, attrVal);
        if (el.getAttribute('style')) {
          existing.setAttribute('style', el.getAttribute('style') || '');
        }
        const nextRange = document.createRange();
        nextRange.selectNodeContents(existing);
        return nextRange;
      }
    }
  }

  if (range.collapsed) {
    el.textContent = fallbackText;
    range.insertNode(el);
    const nextRange = document.createRange();
    nextRange.selectNodeContents(el);
    return nextRange;
  }

  const contents = range.extractContents();
  if (dedupeAttrName) {
    unwrapDescendantStyleNodes(contents, dedupeAttrName);
  }
  el.appendChild(contents);
  range.insertNode(el);
  const nextRange = document.createRange();
  nextRange.selectNodeContents(el);
  return nextRange;
}

/* ============================================================================
 * 1. UNIVERSAL RICH TEXT FIELD (True Visual WYSIWYG + Optional Code Source View
 *    + Full Format Bar + Desktop Floating Popup + Mobile Keyboard-Pinned Dock)
 * ============================================================================ */
export interface UniversalRichTextFieldProps {
  lang: Language;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  rows?: number;
  className?: string;
  textareaClassName?: string;
  label?: string;
  /** 'full' = always visible bar; 'collapsible' = compact toggle header; 'none' = floating/mobile dock only */
  showFormatBar?: 'full' | 'collapsible' | 'none';
  defaultExpanded?: boolean;
  enablePreviewToggle?: boolean;
  compactPreview?: boolean;
  showBlockControls?: boolean;
  submitOnEnter?: boolean;
  onSubmit?: () => void;
  readOnly?: boolean;
  disabled?: boolean;
  testId?: string;
  ariaLabel?: string;
}

export function UniversalRichTextField({
  lang,
  value,
  onChange,
  placeholder,
  rows = 5,
  className = '',
  textareaClassName = '',
  label,
  showFormatBar = 'full',
  defaultExpanded = false,
  enablePreviewToggle = false,
  compactPreview = false,
  showBlockControls = true,
  submitOnEnter = false,
  onSubmit,
  readOnly = false,
  disabled = false,
  testId,
  ariaLabel,
}: UniversalRichTextFieldProps) {
  const customFonts = useLiveCustomFonts();
  const editableRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selectionRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });
  const savedRangeRef = useRef<Range | null>(null);
  const lastSyncedValueRef = useRef<string | null>(null);

  const [barExpanded, setBarExpanded] = useState(
    showFormatBar === 'full' ? true : defaultExpanded
  );
  /** 'visual' = pure WYSIWYG (no visible HTML/Markdown tags); 'code' = optional raw syntax view */
  const [editorMode, setEditorMode] = useState<'visual' | 'code'>('visual');
  const [previewMode, setPreviewMode] = useState(false);
  const [activeFontId, setActiveFontId] = useState('sans');
  const [activeFontSizePt, setActiveFontSizePt] = useState(12);
  const [activeTextColor, setActiveTextColor] = useState('#2563eb');
  const [activeHighlightColor, setActiveHighlightColor] = useState('#fef08a');

  const [isFocused, setIsFocused] = useState(false);
  const [mobileDockDismissed, setMobileDockDismissed] = useState(false);
  const [floatingPos, setFloatingPos] = useState<SelectionToolbarPosition | null>(null);
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkUrlDraft, setLinkUrlDraft] = useState('https://');
  const [copiedHint, setCopiedHint] = useState(false);

  const isVisualMode = editorMode === 'visual' && !previewMode;
  const minHeightPx = Math.max(44, rows * 24);

  // Sync external `value` changes into visual contentEditable DOM without resetting cursor on own edits
  useEffect(() => {
    if (!isVisualMode) return;
    const el = editableRef.current;
    if (!el) return;
    if (lastSyncedValueRef.current === value) return;
    const html = value && value.trim().length > 0 ? markdownToSafeHtml(value) : '';
    if (el.innerHTML !== html) {
      el.innerHTML = html;
    }
    lastSyncedValueRef.current = value;
  }, [value, isVisualMode]);

  // Reset sync cache when leaving visual mode so returning re-hydrates from latest value
  useEffect(() => {
    if (!isVisualMode) {
      lastSyncedValueRef.current = null;
    }
  }, [isVisualMode]);

  const emitVisualDomChange = useCallback(() => {
    const el = editableRef.current;
    if (!el) return;
    const rawText = (el.textContent || '').replace(/\u200B/g, '');
    const hasRichNodes = Boolean(el.querySelector('img, figure, table, hr'));
    if (!rawText.trim() && !hasRichNodes) {
      lastSyncedValueRef.current = '';
      if (value !== '') onChange('');
      return;
    }
    const md = cleanDomElementToMarkdown(el);
    lastSyncedValueRef.current = md;
    onChange(md);
  }, [onChange, value]);

  const computeBottomOffset = useCallback(() => {
    if (typeof window === 'undefined') return 0;
    const vv = window.visualViewport;
    return computeVisualViewportBottomOffset({
      layoutViewportHeight: window.innerHeight,
      visualViewportHeight: vv?.height,
      visualViewportOffsetTop: vv?.offsetTop,
    });
  }, []);

  const captureVisualRange = useCallback(() => {
    const el = editableRef.current;
    if (!el || typeof window === 'undefined') return null;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    if (!el.contains(range.commonAncestorContainer)) return null;
    savedRangeRef.current = range.cloneRange();
    return range;
  }, []);

  const syncSelectionAndFloatingToolbar = useCallback(
    (forceFocused?: boolean) => {
      if (readOnly || disabled || previewMode || typeof window === 'undefined') {
        setFloatingPos(null);
        return;
      }
      const vw = window.innerWidth;

      if (editorMode === 'visual') {
        const el = editableRef.current;
        if (!el) return;
        const range = captureVisualRange();
        const hasSelection = Boolean(range && !range.collapsed && range.toString().trim().length > 0);
        const focusedNow = forceFocused ?? (document.activeElement === el || el.contains(document.activeElement));

        if (vw < MOBILE_SELECTION_DOCK_BREAKPOINT) {
          const showDock = shouldShowMobileSelectionDock({
            viewportWidth: vw,
            hasTextSelection: hasSelection,
            isEditorFocused: focusedNow,
            isDismissed: mobileDockDismissed,
          });
          if (showDock) {
            setFloatingPos({
              mode: 'mobile-dock',
              placement: 'docked',
              top: 0,
              left: 0,
              bottomOffsetPx: computeBottomOffset(),
            });
          } else {
            setFloatingPos(null);
          }
          return;
        }

        if (!hasSelection || !range) {
          setFloatingPos(null);
          return;
        }

        const rect = range.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) {
          setFloatingPos(null);
          return;
        }
        const viewportContainer = {
          top: 0,
          bottom: window.innerHeight,
          left: 0,
          width: window.innerWidth,
          height: window.innerHeight,
        };
        const pos = computeSelectionToolbarPosition({
          selectionRect: {
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            width: Math.max(24, rect.width),
            height: Math.max(18, rect.height),
          },
          containerRect: viewportContainer,
          viewportWidth: vw,
          toolbarHeight: 84,
          toolbarWidth: 520,
          gap: 10,
        });
        setFloatingPos(pos);
        return;
      }

      // Raw code textarea mode
      const el = textareaRef.current;
      if (!el) return;

      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? start;
      selectionRef.current = { start, end };

      const hasSelection = end > start;
      const focusedNow = forceFocused ?? document.activeElement === el;

      if (vw < MOBILE_SELECTION_DOCK_BREAKPOINT) {
        const showDock = shouldShowMobileSelectionDock({
          viewportWidth: vw,
          hasTextSelection: hasSelection,
          isEditorFocused: focusedNow,
          isDismissed: mobileDockDismissed,
        });
        if (showDock) {
          setFloatingPos({
            mode: 'mobile-dock',
            placement: 'docked',
            top: 0,
            left: 0,
            bottomOffsetPx: computeBottomOffset(),
          });
        } else {
          setFloatingPos(null);
        }
        return;
      }

      if (!hasSelection) {
        setFloatingPos(null);
        return;
      }

      const selRect = measureInputSelectionRect(el, start, end);
      const viewportContainer = {
        top: 0,
        bottom: window.innerHeight,
        left: 0,
        width: window.innerWidth,
        height: window.innerHeight,
      };
      const pos = computeSelectionToolbarPosition({
        selectionRect: selRect,
        containerRect: viewportContainer,
        viewportWidth: vw,
        toolbarHeight: 84,
        toolbarWidth: 520,
        gap: 10,
      });
      setFloatingPos(pos);
    },
    [captureVisualRange, computeBottomOffset, disabled, editorMode, mobileDockDismissed, previewMode, readOnly]
  );

  // Keep mobile keyboard dock offset synced with visualViewport resize/scroll
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onViewportChange = () => {
      if (isFocused) {
        syncSelectionAndFloatingToolbar(true);
      }
    };
    window.addEventListener('resize', onViewportChange);
    window.visualViewport?.addEventListener('resize', onViewportChange);
    window.visualViewport?.addEventListener('scroll', onViewportChange);
    return () => {
      window.removeEventListener('resize', onViewportChange);
      window.visualViewport?.removeEventListener('resize', onViewportChange);
      window.visualViewport?.removeEventListener('scroll', onViewportChange);
    };
  }, [isFocused, syncSelectionAndFloatingToolbar]);

  // Track selection changes inside visual contentEditable
  useEffect(() => {
    if (!isVisualMode || typeof document === 'undefined') return;
    const onSelChange = () => {
      const el = editableRef.current;
      if (!el) return;
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        syncSelectionAndFloatingToolbar(true);
      }
    };
    document.addEventListener('selectionchange', onSelChange);
    return () => document.removeEventListener('selectionchange', onSelChange);
  }, [isVisualMode, syncSelectionAndFloatingToolbar]);

  // Dismiss desktop floating popup when clicking outside this editor
  useEffect(() => {
    if (!floatingPos) return;
    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        rootRef.current?.contains(target) ||
        target.closest('[data-testid="docs-floating-selection-toolbar"]') ||
        target.closest('[data-testid="docs-mobile-selection-dock"]')
      ) {
        return;
      }
      setFloatingPos(null);
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [floatingPos]);

  const executeVisualFormatAction = useCallback(
    (kind: RichTextActionKind, arg?: string, customLinkUrl?: string) => {
      const el = editableRef.current;
      if (!el || typeof window === 'undefined') return;

      el.focus();
      const sel = window.getSelection();
      let range: Range | null = null;
      if (sel && sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        range = sel.getRangeAt(0);
      } else if (savedRangeRef.current && el.contains(savedRangeRef.current.commonAncestorContainer)) {
        range = savedRangeRef.current.cloneRange();
        sel?.removeAllRanges();
        sel?.addRange(range);
      } else {
        range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        sel?.removeAllRanges();
        sel?.addRange(range);
      }

      if (kind === 'copy') {
        const textToCopy = (range && !range.collapsed ? range.toString() : el.innerText) || '';
        if (textToCopy && typeof navigator !== 'undefined' && navigator.clipboard) {
          void navigator.clipboard.writeText(textToCopy).catch(() => undefined);
          setCopiedHint(true);
          window.setTimeout(() => setCopiedHint(false), 1200);
        }
        return;
      }

      const applyWrapper = (node: HTMLElement, fallback: string, dedupeAttrName?: string) => {
        if (!range || !sel) return;
        const nextRange = wrapDomRangeWithElement(range, node, fallback, el, dedupeAttrName);
        sel.removeAllRanges();
        sel.addRange(nextRange);
        savedRangeRef.current = nextRange.cloneRange();
      };

      switch (kind) {
        case 'bold':
          document.execCommand('bold');
          break;
        case 'italic':
          document.execCommand('italic');
          break;
        case 'underline':
          document.execCommand('underline');
          break;
        case 'strike':
          document.execCommand('strikeThrough');
          break;
        case 'doubleStrike': {
          const span = document.createElement('span');
          span.setAttribute('data-vz-double-strike', 'true');
          span.style.textDecoration = 'line-through double';
          applyWrapper(span, lang === 'id' ? 'coret ganda' : 'double strike', 'data-vz-double-strike');
          break;
        }
        case 'sup': {
          const sup = document.createElement('sup');
          applyWrapper(sup, '2');
          break;
        }
        case 'sub': {
          const sub = document.createElement('sub');
          applyWrapper(sub, '2');
          break;
        }
        case 'code': {
          const code = document.createElement('code');
          applyWrapper(code, lang === 'id' ? 'kode' : 'code');
          break;
        }
        case 'color': {
          const hex = sanitizeInlineHexColor(arg || '#2563eb', '#2563eb');
          const span = document.createElement('span');
          span.setAttribute('data-vz-color', hex);
          span.style.color = hex;
          applyWrapper(span, lang === 'id' ? 'teks berwarna' : 'colored text', 'data-vz-color');
          break;
        }
        case 'highlight': {
          const hex = sanitizeInlineHexColor(arg || '#fef08a', '#fef08a');
          const mark = document.createElement('mark');
          mark.setAttribute('data-vz-highlight', hex);
          mark.style.backgroundColor = hex;
          mark.style.color = '#0f172a';
          mark.style.padding = '0 3px';
          mark.style.borderRadius = '3px';
          applyWrapper(mark, lang === 'id' ? 'sorotan' : 'highlighted', 'data-vz-highlight');
          break;
        }
        case 'fontSize': {
          const pt = Math.max(8, Math.min(48, Math.round(Number(arg) || 14)));
          const span = document.createElement('span');
          span.setAttribute('data-vz-fontsize', String(pt));
          span.style.fontSize = `${pt}pt`;
          applyWrapper(span, lang === 'id' ? 'ukuran teks' : 'sized text', 'data-vz-fontsize');
          break;
        }
        case 'fontFamily': {
          const cssFont = sanitizeFontFamilyToken(resolveFontFamilyCss(arg || 'sans'));
          const span = document.createElement('span');
          span.setAttribute('data-vz-font', cssFont);
          span.style.fontFamily = cssFont;
          applyWrapper(span, lang === 'id' ? 'gaya huruf' : 'styled font', 'data-vz-font');
          break;
        }
        case 'case': {
          const mode = (arg || 'upper') as TextCaseTransformMode;
          if (range && !range.collapsed) {
            const transformed = transformTextCase(range.toString(), mode);
            document.execCommand('insertText', false, transformed);
          } else {
            const block = findClosestBlockElement(range?.startContainer || null, el);
            if (block) {
              block.textContent = transformTextCase(block.textContent || '', mode);
            }
          }
          break;
        }
        case 'h1':
          document.execCommand('formatBlock', false, '<h1>');
          break;
        case 'h2':
          document.execCommand('formatBlock', false, '<h2>');
          break;
        case 'h3':
          document.execCommand('formatBlock', false, '<h3>');
          break;
        case 'blockquote':
          document.execCommand('formatBlock', false, '<blockquote>');
          break;
        case 'ul':
        case 'bulletStyle': {
          document.execCommand('insertUnorderedList');
          const ul = sel?.anchorNode
            ? (sel.anchorNode.nodeType === 1
                ? (sel.anchorNode as HTMLElement)
                : sel.anchorNode.parentElement
              )?.closest('ul')
            : null;
          if (ul && arg && arg !== 'disc') {
            ul.setAttribute('data-vz-bullet', arg);
          }
          break;
        }
        case 'ol':
        case 'numberStyle': {
          document.execCommand('insertOrderedList');
          const ol = sel?.anchorNode
            ? (sel.anchorNode.nodeType === 1
                ? (sel.anchorNode as HTMLElement)
                : sel.anchorNode.parentElement
              )?.closest('ol')
            : null;
          if (ol && arg && arg !== 'decimal') {
            ol.setAttribute('data-vz-num', arg);
            ol.style.listStyleType = arg;
          }
          break;
        }
        case 'align': {
          const align = (['left', 'center', 'right', 'justify'].includes(arg || '')
            ? arg
            : 'left') as 'left' | 'center' | 'right' | 'justify';
          let block = findClosestBlockElement(range?.startContainer || null, el);
          if (!block) {
            document.execCommand('formatBlock', false, '<p>');
            block = findClosestBlockElement(window.getSelection()?.anchorNode || null, el);
          }
          if (block) {
            if (align === 'left') {
              block.removeAttribute('data-vz-align');
              block.style.textAlign = '';
            } else {
              block.setAttribute('data-vz-align', align);
              block.style.textAlign = align;
            }
          }
          break;
        }
        case 'indent': {
          const delta = Number(arg) < 0 ? -1 : 1;
          let block = findClosestBlockElement(range?.startContainer || null, el);
          if (!block) {
            document.execCommand('formatBlock', false, '<p>');
            block = findClosestBlockElement(window.getSelection()?.anchorNode || null, el);
          }
          if (block) {
            const curr = Number(block.getAttribute('data-vz-indent') || 0);
            const next = Math.max(0, Math.min(6, curr + delta));
            if (next === 0) {
              block.removeAttribute('data-vz-indent');
              block.style.paddingLeft = '';
            } else {
              block.setAttribute('data-vz-indent', String(next));
              block.style.paddingLeft = `${next * 24}px`;
            }
          }
          break;
        }
        case 'link': {
          const href = (customLinkUrl || arg || 'https://').trim();
          const a = document.createElement('a');
          a.href = href;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.style.color = '#2563eb';
          a.style.textDecoration = 'underline';
          applyWrapper(a, lang === 'id' ? 'Teks tautan' : 'Link text');
          break;
        }
        case 'clearFormat': {
          document.execCommand('removeFormat');
          if (range && !range.collapsed) {
            const plain = range.toString();
            document.execCommand('insertText', false, plain);
          } else {
            const block = findClosestBlockElement(range?.startContainer || null, el);
            if (block) {
              block.removeAttribute('data-vz-align');
              block.removeAttribute('data-vz-indent');
              block.style.textAlign = '';
              block.style.paddingLeft = '';
              block.textContent = block.textContent || '';
            }
          }
          break;
        }
        default:
          break;
      }

      emitVisualDomChange();
      captureVisualRange();
      window.requestAnimationFrame(() => syncSelectionAndFloatingToolbar(true));
    },
    [captureVisualRange, emitVisualDomChange, lang, syncSelectionAndFloatingToolbar]
  );

  const executeFormatAction = useCallback(
    (kind: RichTextActionKind, arg?: string, customLinkUrl?: string) => {
      if (readOnly || disabled) return;

      if (kind === 'link' && !customLinkUrl && !arg) {
        setLinkUrlDraft('https://');
        setLinkPopoverOpen(true);
        return;
      }

      if (kind === 'fontFamily' && arg) setActiveFontId(arg);
      if (kind === 'fontSize' && arg) setActiveFontSizePt(Number(arg) || 12);
      if (kind === 'color' && arg) setActiveTextColor(arg);
      if (kind === 'highlight' && arg) setActiveHighlightColor(arg);

      if (editorMode === 'visual') {
        executeVisualFormatAction(kind, arg, customLinkUrl);
        return;
      }

      const el = textareaRef.current;
      const start =
        el && document.activeElement === el
          ? (el.selectionStart ?? selectionRef.current.start)
          : selectionRef.current.start;
      const end =
        el && document.activeElement === el
          ? (el.selectionEnd ?? selectionRef.current.end)
          : selectionRef.current.end;

      const res = applyRichTextAction({
        value,
        selectionStart: start,
        selectionEnd: end,
        kind,
        arg,
        linkUrl: customLinkUrl,
      });

      if (kind === 'copy') {
        if (res.copiedText && typeof navigator !== 'undefined' && navigator.clipboard) {
          void navigator.clipboard.writeText(res.copiedText).catch(() => undefined);
          setCopiedHint(true);
          window.setTimeout(() => setCopiedHint(false), 1200);
        }
        return;
      }

      selectionRef.current = { start: res.selectionStart, end: res.selectionEnd };
      onChange(res.nextValue);

      if (el) {
        window.requestAnimationFrame(() => {
          el.focus();
          try {
            el.setSelectionRange(res.selectionStart, res.selectionEnd);
          } catch {
            // ignore unsupported range errors
          }
          syncSelectionAndFloatingToolbar(true);
        });
      }
    },
    [disabled, editorMode, executeVisualFormatAction, onChange, readOnly, syncSelectionAndFloatingToolbar, value]
  );

  const handleConfirmLink = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = linkUrlDraft.trim() || 'https://';
    setLinkPopoverOpen(false);
    executeFormatAction('link', cleaned, cleaned);
  };

  const handleVisualKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'b') {
        e.preventDefault();
        executeFormatAction('bold');
        return;
      }
      if (k === 'i') {
        e.preventDefault();
        executeFormatAction('italic');
        return;
      }
      if (k === 'u') {
        e.preventDefault();
        executeFormatAction('underline');
        return;
      }
      if (k === 'k') {
        e.preventDefault();
        executeFormatAction('link');
        return;
      }
    }
    if (e.key === 'Escape' && floatingPos) {
      setFloatingPos(null);
      return;
    }
    if (submitOnEnter && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      setFloatingPos(null);
      onSubmit?.();
    }
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'b') {
        e.preventDefault();
        executeFormatAction('bold');
        return;
      }
      if (k === 'i') {
        e.preventDefault();
        executeFormatAction('italic');
        return;
      }
      if (k === 'u') {
        e.preventDefault();
        executeFormatAction('underline');
        return;
      }
      if (k === 'k') {
        e.preventDefault();
        executeFormatAction('link');
        return;
      }
    }
    if (e.key === 'Escape' && floatingPos) {
      setFloatingPos(null);
      return;
    }
    if (submitOnEnter && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      setFloatingPos(null);
      onSubmit?.();
    }
  };

  const isBarVisible = showFormatBar === 'full' || (showFormatBar === 'collapsible' && barExpanded);

  const btnCls =
    'p-1 rounded-md hover:bg-[var(--vz-surface-2)] text-[var(--vz-text)] transition-colors cursor-pointer disabled:opacity-40';

  const handleDesktopOnlyPreventMouseDown = (e: React.MouseEvent) => {
    if (isTouchDevice()) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag !== 'SELECT' && tag !== 'INPUT') {
      e.preventDefault();
    }
  };

  return (
    <div ref={rootRef} data-testid={testId} className={`flex flex-col gap-1.5 touch-pan-y ${className}`}>
      {/* Header / Collapsible Toggle / Visual-Code Switch / Preview Switch */}
      {(label || showFormatBar === 'collapsible' || enablePreviewToggle || !readOnly) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {label && (
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vz-text-muted)]">
                {label}
              </span>
            )}
            {showFormatBar === 'collapsible' && !readOnly && (
              <button
                type="button"
                onMouseDown={handleDesktopOnlyPreventMouseDown}
                onClick={() => setBarExpanded((prev) => !prev)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                  barExpanded
                    ? 'bg-blue-600/15 border-blue-500/40 text-blue-600 dark:text-blue-400'
                    : 'bg-[var(--vz-surface-2)] border-[var(--vz-border)] text-[var(--vz-text-muted)] hover:text-[var(--vz-text)]'
                }`}
                title={lang === 'id' ? 'Tampilkan / Sembunyikan Bilah Format Teks' : 'Toggle Rich Text Format Bar'}
              >
                <Type className="w-3 h-3" />
                <span>{lang === 'id' ? 'Format Teks' : 'Rich Format'}</span>
                {barExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            )}
            {copiedHint && (
              <span className="text-[10px] font-medium text-emerald-500">
                {lang === 'id' ? 'Tersalin!' : 'Copied!'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {/* Optional Visual WYSIWYG vs Raw Code Mode Switch */}
            {!readOnly && !previewMode && (
              <div
                data-testid="universal-wysiwyg-mode-switch"
                className="inline-flex rounded-lg border border-[var(--vz-border)] bg-[var(--vz-surface-2)] p-0.5 text-[10px]"
              >
                <button
                  type="button"
                  onClick={() => {
                    setEditorMode('visual');
                    setFloatingPos(null);
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                    editorMode === 'visual'
                      ? 'bg-[var(--vz-surface)] text-[var(--vz-text)] font-semibold shadow-xs'
                      : 'text-[var(--vz-text-muted)] hover:text-[var(--vz-text)]'
                  }`}
                  title={lang === 'id' ? 'Mode Visual WYSIWYG (tanpa tag HTML)' : 'Pure Visual WYSIWYG Mode'}
                >
                  <Edit3 className="w-2.5 h-2.5" />
                  <span>{lang === 'id' ? 'Visual' : 'Visual'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditorMode('code');
                    setFloatingPos(null);
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                    editorMode === 'code'
                      ? 'bg-[var(--vz-surface)] text-[var(--vz-text)] font-semibold shadow-xs'
                      : 'text-[var(--vz-text-muted)] hover:text-[var(--vz-text)]'
                  }`}
                  title={lang === 'id' ? 'Lihat atau sunting kode Markdown / HTML' : 'Inspect or edit raw Markdown / HTML code'}
                >
                  <Code2 className="w-2.5 h-2.5" />
                  <span>{lang === 'id' ? 'Kode' : 'Code'}</span>
                </button>
              </div>
            )}

            {enablePreviewToggle && (
              <div className="inline-flex rounded-lg border border-[var(--vz-border)] bg-[var(--vz-surface-2)] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setPreviewMode(false)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md cursor-pointer ${
                    !previewMode
                      ? 'bg-[var(--vz-surface)] text-[var(--vz-text)] font-semibold shadow-xs'
                      : 'text-[var(--vz-text-muted)]'
                  }`}
                >
                  <Edit3 className="w-3 h-3" />
                  {lang === 'id' ? 'Sunting' : 'Edit'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewMode(true);
                    setFloatingPos(null);
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md cursor-pointer ${
                    previewMode
                      ? 'bg-[var(--vz-surface)] text-[var(--vz-text)] font-semibold shadow-xs'
                      : 'text-[var(--vz-text-muted)]'
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  {lang === 'id' ? 'Pratinjau' : 'Preview'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full Rich Formatting Bar (mirrors all VZ Docs ribbon & floating options) */}
      {isBarVisible && !previewMode && !readOnly && (
        <div
          data-testid="universal-rich-format-bar"
          onMouseDown={handleDesktopOnlyPreventMouseDown}
          className="flex flex-wrap items-center gap-1 px-2 py-1.5 rounded-lg border border-[var(--vz-border)] bg-[var(--vz-surface)] text-[11px] touch-pan-y no-print"
        >
          {/* Font Family (Built-in + User /fonts) */}
          <select
            aria-label={lang === 'id' ? 'Pilih jenis font' : 'Select font family'}
            value={activeFontId}
            onChange={(e) => executeFormatAction('fontFamily', e.target.value)}
            className="px-1.5 py-1 rounded-md border border-[var(--vz-border)] bg-[var(--vz-bg)] text-[11px] text-[var(--vz-text)] max-w-[132px] cursor-pointer"
          >
            {BUILTIN_DESK_FONTS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
            {customFonts.length > 0 && (
              <optgroup label={lang === 'id' ? 'Font Kustom (/fonts)' : 'Custom Fonts (/fonts)'}>
                {customFonts.map((cf) => (
                  <option key={cf.id} value={cf.id}>
                    {cf.familyName}
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          {/* Font Size */}
          <select
            aria-label={lang === 'id' ? 'Ukuran font' : 'Font size'}
            value={activeFontSizePt}
            onChange={(e) => executeFormatAction('fontSize', e.target.value)}
            className="px-1.5 py-1 rounded-md border border-[var(--vz-border)] bg-[var(--vz-bg)] text-[11px] font-mono tabular-nums text-[var(--vz-text)] cursor-pointer"
          >
            {FONT_SIZE_OPTIONS.map((pt) => (
              <option key={pt} value={pt}>
                {pt}pt
              </option>
            ))}
          </select>

          <div className="h-4 w-px bg-[var(--vz-border)] mx-0.5" />

          {/* Inline Character Formatting */}
          <button type="button" onClick={() => executeFormatAction('bold')} className={btnCls} title="Bold (Ctrl+B)">
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => executeFormatAction('italic')} className={btnCls} title="Italic (Ctrl+I)">
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => executeFormatAction('underline')} className={btnCls} title="Underline (Ctrl+U)">
            <Underline className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => executeFormatAction('strike')} className={btnCls} title="Strikethrough">
            <Strikethrough className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => executeFormatAction('doubleStrike')}
            className="px-1.5 py-0.5 rounded-md hover:bg-[var(--vz-surface-2)] font-mono text-[11px] font-bold text-[var(--vz-text)] cursor-pointer"
            title={lang === 'id' ? 'Coret Ganda (Double Strikethrough)' : 'Double Strikethrough'}
          >
            S=
          </button>
          <button
            type="button"
            onClick={() => executeFormatAction('sup')}
            className={btnCls}
            title={lang === 'id' ? 'Pangkat Atas (Superscript)' : 'Superscript'}
          >
            <Superscript className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => executeFormatAction('sub')}
            className={btnCls}
            title={lang === 'id' ? 'Indeks Bawah (Subscript)' : 'Subscript'}
          >
            <Subscript className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => executeFormatAction('code')} className={btnCls} title="Inline Code">
            <Code className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-[var(--vz-border)] mx-0.5" />

          {/* Text Case Transform */}
          <select
            aria-label={lang === 'id' ? 'Ubah kapital teks' : 'Text case transform'}
            defaultValue=""
            onChange={(e) => {
              const mode = e.target.value;
              if (mode) {
                executeFormatAction('case', mode);
                e.target.value = '';
              }
            }}
            className="px-1.5 py-1 rounded-md border border-[var(--vz-border)] bg-[var(--vz-bg)] text-[11px] font-mono text-[var(--vz-text)] cursor-pointer"
          >
            <option value="" disabled>
              Aa
            </option>
            <option value="lower">lowercase</option>
            <option value="upper">UPPERCASE</option>
            <option value="title">Title Case</option>
            <option value="sentence">Sentence case</option>
            <option value="toggle">tOGGLE cASE</option>
          </select>

          {/* Text Color & Highlight Color Popovers */}
          <ColorPickerPopover
            label={lang === 'id' ? 'Teks' : 'Text'}
            value={activeTextColor}
            onChange={(hex) => executeFormatAction('color', hex)}
            compact
          />
          <ColorPickerPopover
            label={lang === 'id' ? 'Sorot' : 'Mark'}
            value={activeHighlightColor}
            onChange={(hex) => executeFormatAction('highlight', hex)}
            compact
          />

          {/* Block / Paragraph Controls */}
          {showBlockControls && (
            <>
              <div className="h-4 w-px bg-[var(--vz-border)] mx-0.5" />
              <button type="button" onClick={() => executeFormatAction('h1')} className={btnCls} title="Heading 1">
                <Heading1 className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => executeFormatAction('h2')} className={btnCls} title="Heading 2">
                <Heading2 className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => executeFormatAction('h3')} className={btnCls} title="Heading 3">
                <Heading3 className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => executeFormatAction('blockquote')} className={btnCls} title="Blockquote">
                <Quote className="w-3.5 h-3.5" />
              </button>

              <div className="h-4 w-px bg-[var(--vz-border)] mx-0.5" />

              <button type="button" onClick={() => executeFormatAction('align', 'left')} className={btnCls} title={lang === 'id' ? 'Rata Kiri' : 'Align Left'}>
                <AlignLeft className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => executeFormatAction('align', 'center')} className={btnCls} title={lang === 'id' ? 'Rata Tengah' : 'Align Center'}>
                <AlignCenter className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => executeFormatAction('align', 'right')} className={btnCls} title={lang === 'id' ? 'Rata Kanan' : 'Align Right'}>
                <AlignRight className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => executeFormatAction('align', 'justify')} className={btnCls} title={lang === 'id' ? 'Rata Kiri-Kanan' : 'Justify'}>
                <AlignJustify className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => executeFormatAction('indent', '-1')} className={btnCls} title={lang === 'id' ? 'Kurangi Indentasi' : 'Outdent'}>
                <IndentDecrease className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => executeFormatAction('indent', '1')} className={btnCls} title={lang === 'id' ? 'Tambah Indentasi' : 'Indent'}>
                <IndentIncrease className="w-3.5 h-3.5" />
              </button>

              {/* Bullet List Style Picker */}
              <select
                aria-label={lang === 'id' ? 'Gaya daftar poin' : 'Bullet list style'}
                defaultValue=""
                onChange={(e) => {
                  const style = e.target.value;
                  if (style) {
                    executeFormatAction('bulletStyle', style);
                    e.target.value = '';
                  }
                }}
                className="px-1.5 py-1 rounded-md border border-[var(--vz-border)] bg-[var(--vz-bg)] text-[11px] text-[var(--vz-text)] cursor-pointer"
              >
                <option value="" disabled>
                  • {lang === 'id' ? 'Poin' : 'List'}
                </option>
                <option value="disc">• {lang === 'id' ? 'Bulat' : 'Disc'}</option>
                <option value="arrow">→ {lang === 'id' ? 'Panah' : 'Arrow'}</option>
                <option value="square">■ {lang === 'id' ? 'Kotak' : 'Square'}</option>
                <option value="triangle">▸ {lang === 'id' ? 'Segitiga' : 'Triangle'}</option>
                <option value="check">✓ {lang === 'id' ? 'Ceklis' : 'Check'}</option>
                <option value="diamond">◆ {lang === 'id' ? 'Berlian' : 'Diamond'}</option>
              </select>

              {/* Numbering Style Picker */}
              <select
                aria-label={lang === 'id' ? 'Gaya penomoran' : 'Numbering style'}
                defaultValue=""
                onChange={(e) => {
                  const style = e.target.value;
                  if (style) {
                    executeFormatAction('numberStyle', style);
                    e.target.value = '';
                  }
                }}
                className="px-1.5 py-1 rounded-md border border-[var(--vz-border)] bg-[var(--vz-bg)] text-[11px] text-[var(--vz-text)] cursor-pointer"
              >
                <option value="" disabled>
                  1. {lang === 'id' ? 'Nomor' : 'Num'}
                </option>
                <option value="decimal">1, 2, 3</option>
                <option value="lower-alpha">a, b, c</option>
                <option value="upper-alpha">A, B, C</option>
                <option value="lower-roman">i, ii, iii</option>
                <option value="upper-roman">I, II, III</option>
              </select>
            </>
          )}

          <div className="h-4 w-px bg-[var(--vz-border)] mx-0.5" />

          {/* Link, Copy, Clear Formatting */}
          <button
            type="button"
            onClick={() => executeFormatAction('link')}
            className={`${btnCls} text-blue-500`}
            title={lang === 'id' ? 'Sisipkan Tautan (Ctrl+K)' : 'Insert Link (Ctrl+K)'}
          >
            <Link2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => executeFormatAction('copy')}
            className={btnCls}
            title={lang === 'id' ? 'Salin Teks Terpilih' : 'Copy Selected Text'}
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => executeFormatAction('clearFormat')}
            className={`${btnCls} text-rose-500`}
            title={lang === 'id' ? 'Bersihkan Format' : 'Clear Formatting'}
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Inline URL Popover for Insert Link (no window.prompt) */}
      {linkPopoverOpen && !previewMode && !readOnly && (
        <form
          onSubmit={handleConfirmLink}
          className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg border border-blue-500/40 bg-blue-500/5 text-xs"
        >
          <Link2 className="w-3.5 h-3.5 text-blue-500 shrink-0" />
          <input
            type="url"
            value={linkUrlDraft}
            onChange={(e) => setLinkUrlDraft(e.target.value)}
            placeholder="https://vz.gay"
            autoFocus
            className="flex-1 px-2 py-1 rounded border border-[var(--vz-border)] bg-[var(--vz-bg)] text-xs text-[var(--vz-text)] focus:outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            className="px-2.5 py-1 rounded bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700 cursor-pointer"
          >
            {lang === 'id' ? 'Sisipkan' : 'Insert'}
          </button>
          <button
            type="button"
            onClick={() => setLinkPopoverOpen(false)}
            className="p-1 rounded hover:bg-[var(--vz-surface-2)] text-[var(--vz-text-muted)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </form>
      )}

      {/* Main Editor Area: Preview OR Pure Visual WYSIWYG (Default) OR Optional Raw Code */}
      {previewMode ? (
        <div className="p-3 rounded-xl border border-[var(--vz-border)] bg-[var(--vz-bg)] min-h-[100px] overflow-auto">
          {value.trim() ? (
            <MarkdownRenderer markdown={value} compact={compactPreview} />
          ) : (
            <p className="text-xs italic text-[var(--vz-text-muted)]">
              {lang === 'id' ? 'Belum ada isi untuk dipratinjau.' : 'Nothing to preview yet.'}
            </p>
          )}
        </div>
      ) : editorMode === 'visual' ? (
        <div
          ref={editableRef}
          role="textbox"
          aria-multiline="true"
          aria-label={ariaLabel || label || placeholder || 'Rich text editor'}
          aria-readonly={readOnly}
          data-testid={testId ? `${testId}-visual` : 'universal-wysiwyg-surface'}
          data-placeholder={placeholder || ''}
          contentEditable={!readOnly && !disabled}
          suppressContentEditableWarning
          onInput={emitVisualDomChange}
          onPaste={(e) => {
            e.preventDefault();
            const plain = e.clipboardData.getData('text/plain');
            if (plain) {
              document.execCommand('insertText', false, plain);
              emitVisualDomChange();
            }
          }}
          onFocus={() => {
            setIsFocused(true);
            setMobileDockDismissed(false);
            window.requestAnimationFrame(() => syncSelectionAndFloatingToolbar(true));
          }}
          onBlur={() => {
            setIsFocused(false);
            emitVisualDomChange();
            window.setTimeout(() => {
              const active = document.activeElement;
              if (
                active &&
                (active.closest('[data-testid="docs-floating-selection-toolbar"]') ||
                  active.closest('[data-testid="docs-mobile-selection-dock"]'))
              ) {
                return;
              }
              setFloatingPos(null);
            }, 140);
          }}
          onMouseUp={() => syncSelectionAndFloatingToolbar(true)}
          onKeyUp={() => syncSelectionAndFloatingToolbar(true)}
          onKeyDown={handleVisualKeyDown}
          style={{ minHeight: `${minHeightPx}px` }}
          className={`vz-wysiwyg-field w-full rounded-xl border border-[var(--vz-border)] bg-[var(--vz-bg)] px-3 py-2.5 text-sm leading-relaxed text-[var(--vz-text)] focus:outline-none focus:border-blue-500 overflow-x-hidden break-words touch-pan-y ${
            disabled ? 'opacity-50 pointer-events-none' : ''
          } ${textareaClassName}`}
        />
      ) : (
        <textarea
          ref={textareaRef}
          rows={rows}
          value={value}
          readOnly={readOnly}
          disabled={disabled}
          aria-label={ariaLabel || label || placeholder}
          placeholder={placeholder}
          onChange={(e) => {
            onChange(e.target.value);
            selectionRef.current = {
              start: e.target.selectionStart ?? 0,
              end: e.target.selectionEnd ?? 0,
            };
          }}
          onFocus={() => {
            setIsFocused(true);
            setMobileDockDismissed(false);
            window.requestAnimationFrame(() => syncSelectionAndFloatingToolbar(true));
          }}
          onBlur={() => {
            setIsFocused(false);
            window.setTimeout(() => {
              const active = document.activeElement;
              if (
                active &&
                (active.closest('[data-testid="docs-floating-selection-toolbar"]') ||
                  active.closest('[data-testid="docs-mobile-selection-dock"]'))
              ) {
                return;
              }
              setFloatingPos(null);
            }, 140);
          }}
          onSelect={() => syncSelectionAndFloatingToolbar(true)}
          onMouseUp={() => syncSelectionAndFloatingToolbar(true)}
          onKeyUp={() => syncSelectionAndFloatingToolbar(true)}
          onKeyDown={handleTextareaKeyDown}
          className={`w-full rounded-xl border border-[var(--vz-border)] bg-[var(--vz-bg)] px-3 py-2.5 text-xs font-mono leading-relaxed text-[var(--vz-text)] focus:outline-none focus:border-blue-500 resize-y touch-pan-y ${textareaClassName}`}
        />
      )}

      {/* Desktop Floating Selection Toolbar & Mobile Keyboard-Pinned Dock */}
      {!previewMode && !readOnly && !disabled && floatingPos && (
        <RichTextSelectionToolbar
          lang={lang}
          position={floatingPos}
          activeFontId={activeFontId}
          activeFontSizePt={activeFontSizePt}
          customFonts={customFonts}
          showReviewComment={false}
          showBlockControls={showBlockControls}
          useFixedPosition={true}
          onAction={(kind, arg) => executeFormatAction(kind, arg)}
          onExtendedAction={(kind, arg) => executeFormatAction(kind, arg)}
          onClose={() => {
            setFloatingPos(null);
            if (typeof window !== 'undefined' && window.innerWidth < MOBILE_SELECTION_DOCK_BREAKPOINT) {
              setMobileDockDismissed(true);
            }
          }}
        />
      )}
    </div>
  );
}

/* ============================================================================
 * 2. VISUAL / CANVAS / CELL RICH TEXT STYLE BAR (+ Desktop Floating & Mobile Dock)
 * Used in VZ Design, VZ Draw, VZ Motion, VZ Flowcharts, and VZ Sheets
 * ============================================================================ */
export interface VisualRichTextStyle {
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  doubleStrikethrough?: boolean;
  textColor?: string;
  highlightColor?: string;
  align?: 'left' | 'center' | 'right' | 'justify';
}

export interface VisualTextStyleBarProps {
  lang: Language;
  styleValue: VisualRichTextStyle;
  onChangeStyle: (patch: Partial<VisualRichTextStyle>) => void;
  onTransformCase?: (mode: TextCaseTransformMode) => void;
  onClearFormat?: () => void;
  label?: string;
  showInlineBar?: boolean;
  /** When true, renders floating bar on desktop or keyboard-pinned dock on mobile (< 640px) */
  showContextualPopup?: boolean;
  /** When true, suppresses the dark floating bar on desktop (>= 640px) unless desktopAnchorRect is provided */
  mobileOnlyContextualDock?: boolean;
  /** Optional viewport coordinates for desktop floating WYSIWYG popup (e.g. above/below selected text in a VZ Sheets cell) */
  desktopAnchorRect?: { top: number; left: number; placement: 'above' | 'below' } | null;
  /** Optional callback when user dismisses the contextual popup/dock */
  onDismissContextual?: () => void;
  /** Optional viewport-relative anchor label */
  anchorLabel?: string;
  className?: string;
}

export function VisualTextStyleBar({
  lang,
  styleValue,
  onChangeStyle,
  onTransformCase,
  onClearFormat,
  label,
  showInlineBar = true,
  showContextualPopup = false,
  mobileOnlyContextualDock = true,
  desktopAnchorRect = null,
  onDismissContextual,
  anchorLabel,
  className = '',
}: VisualTextStyleBarProps) {
  const customFonts = useLiveCustomFonts();
  const [mobileDockDismissed, setMobileDockDismissed] = useState(false);
  const [bottomOffsetPx, setBottomOffsetPx] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => {
      setViewportWidth(window.innerWidth);
      const vv = window.visualViewport;
      setBottomOffsetPx(
        computeVisualViewportBottomOffset({
          layoutViewportHeight: window.innerHeight,
          visualViewportHeight: vv?.height,
          visualViewportOffsetTop: vv?.offsetTop,
        })
      );
    };
    sync();
    window.addEventListener('resize', sync);
    window.visualViewport?.addEventListener('resize', sync);
    window.visualViewport?.addEventListener('scroll', sync);
    return () => {
      window.removeEventListener('resize', sync);
      window.visualViewport?.removeEventListener('resize', sync);
      window.visualViewport?.removeEventListener('scroll', sync);
    };
  }, []);

  useEffect(() => {
    if (showContextualPopup || desktopAnchorRect) {
      setMobileDockDismissed(false);
    }
  }, [showContextualPopup, desktopAnchorRect, anchorLabel]);

  const currentFont = styleValue.fontFamily || 'sans';
  const currentSize = Math.round(styleValue.fontSize || 14);
  const currentColor = styleValue.textColor || '#0f172a';
  const currentHighlight = styleValue.highlightColor || '';
  const currentAlign = styleValue.align || 'left';

  const activeBtn = (active?: boolean) =>
    `p-1 rounded-md transition-colors cursor-pointer ${
      active
        ? 'bg-blue-600 text-white'
        : 'hover:bg-slate-100 dark:hover:bg-[#1C202B] text-slate-700 dark:text-slate-200'
    }`;

  const darkActiveBtn = (active?: boolean) =>
    `p-1.5 rounded-md transition-colors shrink-0 cursor-pointer ${
      active ? 'bg-blue-600 text-white' : 'hover:bg-slate-800 text-white'
    }`;

  const renderFontOptions = () => (
    <>
      {BUILTIN_DESK_FONTS.map((f) => (
        <option key={f.id} value={f.id}>
          {f.label}
        </option>
      ))}
      {customFonts.length > 0 && (
        <optgroup label={lang === 'id' ? 'Font Kustom (/fonts)' : 'Custom Fonts (/fonts)'}>
          {customFonts.map((cf) => (
            <option key={cf.id} value={cf.id}>
              {cf.familyName}
            </option>
          ))}
        </optgroup>
      )}
    </>
  );

  const isMobile = viewportWidth < MOBILE_SELECTION_DOCK_BREAKPOINT;
  const shouldRenderDesktopAnchoredPopup = !isMobile && Boolean(desktopAnchorRect) && !mobileDockDismissed;
  const shouldRenderContextualBar =
    shouldRenderDesktopAnchoredPopup ||
    (showContextualPopup && !mobileDockDismissed && (!mobileOnlyContextualDock || isMobile));

  return (
    <>
      {showInlineBar && (
        <div
          className={`flex flex-wrap items-center gap-1 p-2 rounded-xl border border-[var(--vz-border)] bg-[var(--vz-surface)] text-[11px] ${className}`}
        >
          {label && (
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--vz-text-muted)] mr-1">
              {label}
            </span>
          )}

          <select
            aria-label="Visual text font family"
            value={currentFont}
            onChange={(e) => onChangeStyle({ fontFamily: e.target.value })}
            className="px-1.5 py-1 rounded-md border border-[var(--vz-border)] bg-[var(--vz-bg)] text-[11px] text-[var(--vz-text)] max-w-[130px] cursor-pointer"
          >
            {renderFontOptions()}
          </select>

          <select
            aria-label="Visual text font size"
            value={FONT_SIZE_OPTIONS.includes(currentSize) ? currentSize : 14}
            onChange={(e) => onChangeStyle({ fontSize: Number(e.target.value) })}
            className="px-1.5 py-1 rounded-md border border-[var(--vz-border)] bg-[var(--vz-bg)] text-[11px] font-mono tabular-nums text-[var(--vz-text)] cursor-pointer"
          >
            {FONT_SIZE_OPTIONS.map((pt) => (
              <option key={pt} value={pt}>
                {pt}pt
              </option>
            ))}
          </select>

          <div className="h-4 w-px bg-[var(--vz-border)] mx-0.5" />

          <button
            type="button"
            onClick={() => onChangeStyle({ bold: !styleValue.bold })}
            className={activeBtn(styleValue.bold)}
            title="Bold"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChangeStyle({ italic: !styleValue.italic })}
            className={activeBtn(styleValue.italic)}
            title="Italic"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChangeStyle({ underline: !styleValue.underline })}
            className={activeBtn(styleValue.underline)}
            title="Underline"
          >
            <Underline className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeStyle({
                strikethrough: !styleValue.strikethrough,
                doubleStrikethrough: false,
              })
            }
            className={activeBtn(styleValue.strikethrough && !styleValue.doubleStrikethrough)}
            title="Strikethrough"
          >
            <Strikethrough className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeStyle({
                doubleStrikethrough: !styleValue.doubleStrikethrough,
                strikethrough: false,
              })
            }
            className={`px-1.5 py-0.5 rounded-md font-mono text-[11px] font-bold transition-colors cursor-pointer ${
              styleValue.doubleStrikethrough
                ? 'bg-blue-600 text-white'
                : 'hover:bg-[var(--vz-surface-2)] text-[var(--vz-text)]'
            }`}
            title={lang === 'id' ? 'Coret Ganda (Double Strikethrough)' : 'Double Strikethrough'}
          >
            S=
          </button>

          <div className="h-4 w-px bg-[var(--vz-border)] mx-0.5" />

          <ColorPickerPopover
            label={lang === 'id' ? 'Teks' : 'Text'}
            value={currentColor}
            onChange={(hex) => onChangeStyle({ textColor: hex })}
            compact
          />
          <ColorPickerPopover
            label={lang === 'id' ? 'Sorot' : 'Highlight'}
            value={currentHighlight || '#fef08a'}
            onChange={(hex) => onChangeStyle({ highlightColor: hex })}
            compact
          />
          {currentHighlight && (
            <button
              type="button"
              onClick={() => onChangeStyle({ highlightColor: '' })}
              className="px-1 py-0.5 rounded text-[10px] text-[var(--vz-text-muted)] hover:text-rose-500 cursor-pointer"
              title={lang === 'id' ? 'Hapus Sorotan' : 'Clear Highlight'}
            >
              ×
            </button>
          )}

          <div className="h-4 w-px bg-[var(--vz-border)] mx-0.5" />

          <button
            type="button"
            onClick={() => onChangeStyle({ align: 'left' })}
            className={activeBtn(currentAlign === 'left')}
            title={lang === 'id' ? 'Rata Kiri' : 'Align Left'}
          >
            <AlignLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChangeStyle({ align: 'center' })}
            className={activeBtn(currentAlign === 'center')}
            title={lang === 'id' ? 'Rata Tengah' : 'Align Center'}
          >
            <AlignCenter className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChangeStyle({ align: 'right' })}
            className={activeBtn(currentAlign === 'right')}
            title={lang === 'id' ? 'Rata Kanan' : 'Align Right'}
          >
            <AlignRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChangeStyle({ align: 'justify' })}
            className={activeBtn(currentAlign === 'justify')}
            title={lang === 'id' ? 'Rata Kiri-Kanan' : 'Justify'}
          >
            <AlignJustify className="w-3.5 h-3.5" />
          </button>

          {onTransformCase && (
            <select
              aria-label="Visual text case transform"
              defaultValue=""
              onChange={(e) => {
                const mode = e.target.value as TextCaseTransformMode;
                if (mode) {
                  onTransformCase(mode);
                  e.target.value = '';
                }
              }}
              className="px-1.5 py-1 rounded-md border border-[var(--vz-border)] bg-[var(--vz-bg)] text-[11px] font-mono text-[var(--vz-text)] cursor-pointer"
            >
              <option value="" disabled>
                Aa
              </option>
              <option value="lower">lowercase</option>
              <option value="upper">UPPERCASE</option>
              <option value="title">Title Case</option>
              <option value="sentence">Sentence case</option>
              <option value="toggle">tOGGLE cASE</option>
            </select>
          )}

          {onClearFormat && (
            <button
              type="button"
              onClick={onClearFormat}
              className="p-1 rounded-md hover:bg-[var(--vz-surface-2)] text-rose-500 cursor-pointer"
              title={lang === 'id' ? 'Bersihkan Format' : 'Clear Formatting'}
            >
              <Eraser className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Contextual Floating Bar (Desktop anchored near selection / centered) OR Keyboard-Pinned Dock (Mobile < 640px) */}
      {shouldRenderContextualBar &&
        typeof document !== 'undefined' &&
        createPortal(
        <div
          data-testid={isMobile ? 'visual-mobile-selection-dock' : 'visual-desktop-floating-bar'}
          onMouseDown={(e) => {
            const tag = (e.target as HTMLElement)?.tagName;
            if (tag !== 'SELECT' && tag !== 'OPTION') {
              e.preventDefault();
            }
          }}
          style={
            isMobile
              ? { bottom: `${bottomOffsetPx}px` }
              : desktopAnchorRect
              ? {
                  top: `${desktopAnchorRect.top}px`,
                  left: `${desktopAnchorRect.left}px`,
                  transform: 'translateX(-50%)',
                }
              : { bottom: '16px', left: '50%', transform: 'translateX(-50%)' }
          }
          className={
            isMobile
              ? 'fixed left-0 right-0 z-[120] w-full bg-slate-900/95 text-white border-t border-slate-700/90 px-2 py-1.5 shadow-2xl no-print backdrop-blur-xs flex items-center gap-1.5'
              : 'fixed z-[120] max-w-[min(92vw,700px)] px-2.5 py-1.5 rounded-xl bg-slate-900/95 text-white border border-slate-700 shadow-2xl no-print backdrop-blur-xs flex items-center gap-1.5'
          }
        >
          <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 text-[11px]">
            {anchorLabel && !isMobile && (
              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-semibold text-blue-300 shrink-0 max-w-[110px] truncate">
                {anchorLabel}
              </span>
            )}
            <select
              aria-label="Floating visual font"
              value={currentFont}
              onChange={(e) => onChangeStyle({ fontFamily: e.target.value })}
              className="px-1.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-[11px] text-white max-w-[115px] shrink-0 cursor-pointer"
            >
              {renderFontOptions()}
            </select>
            <select
              aria-label="Floating visual size"
              value={FONT_SIZE_OPTIONS.includes(currentSize) ? currentSize : 14}
              onChange={(e) => onChangeStyle({ fontSize: Number(e.target.value) })}
              className="px-1.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-[11px] font-mono tabular-nums text-white shrink-0 cursor-pointer"
            >
              {FONT_SIZE_OPTIONS.map((pt) => (
                <option key={pt} value={pt}>
                  {pt}pt
                </option>
              ))}
            </select>

            <div className="h-4 w-px bg-slate-700 shrink-0" />

            <button type="button" onClick={() => onChangeStyle({ bold: !styleValue.bold })} className={darkActiveBtn(styleValue.bold)} title="Bold">
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => onChangeStyle({ italic: !styleValue.italic })} className={darkActiveBtn(styleValue.italic)} title="Italic">
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => onChangeStyle({ underline: !styleValue.underline })} className={darkActiveBtn(styleValue.underline)} title="Underline">
              <Underline className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeStyle({ strikethrough: !styleValue.strikethrough, doubleStrikethrough: false })}
              className={darkActiveBtn(styleValue.strikethrough && !styleValue.doubleStrikethrough)}
              title="Strikethrough"
            >
              <Strikethrough className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeStyle({ doubleStrikethrough: !styleValue.doubleStrikethrough, strikethrough: false })}
              className={`px-1.5 py-1 rounded-md font-mono text-[11px] font-bold shrink-0 cursor-pointer ${
                styleValue.doubleStrikethrough ? 'bg-blue-600 text-white' : 'hover:bg-slate-800 text-white'
              }`}
              title="Double Strikethrough"
            >
              S=
            </button>

            <div className="h-4 w-px bg-slate-700 shrink-0" />

            <Highlighter className="w-3.5 h-3.5 text-yellow-300 shrink-0" />
            {HIGHLIGHT_SWATCHES.map((sw) => (
              <button
                key={sw.hex}
                type="button"
                onClick={() => onChangeStyle({ highlightColor: sw.hex })}
                title={`Sorot ${sw.label}`}
                style={{ backgroundColor: sw.hex }}
                className="w-4 h-4 rounded-full border border-slate-600 shrink-0 cursor-pointer"
              />
            ))}

            <div className="h-4 w-px bg-slate-700 shrink-0" />

            {TEXT_COLOR_SWATCHES.map((sw) => (
              <button
                key={sw.hex}
                type="button"
                onClick={() => onChangeStyle({ textColor: sw.hex })}
                title={`Warna ${sw.label}`}
                style={{ backgroundColor: sw.hex }}
                className="w-4 h-4 rounded-xs border border-slate-500 shrink-0 cursor-pointer"
              />
            ))}

            <div className="h-4 w-px bg-slate-700 shrink-0" />

            <button type="button" onClick={() => onChangeStyle({ align: 'left' })} className={darkActiveBtn(currentAlign === 'left')} title="Rata Kiri">
              <AlignLeft className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => onChangeStyle({ align: 'center' })} className={darkActiveBtn(currentAlign === 'center')} title="Rata Tengah">
              <AlignCenter className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => onChangeStyle({ align: 'right' })} className={darkActiveBtn(currentAlign === 'right')} title="Rata Kanan">
              <AlignRight className="w-3.5 h-3.5" />
            </button>

            {onTransformCase && (
              <select
                aria-label="Floating visual text case"
                defaultValue=""
                onChange={(e) => {
                  const mode = e.target.value as TextCaseTransformMode;
                  if (mode) {
                    onTransformCase(mode);
                    e.target.value = '';
                  }
                }}
                className="px-1.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-[11px] font-mono text-white shrink-0 cursor-pointer"
              >
                <option value="" disabled>
                  Aa Case
                </option>
                <option value="upper">UPPERCASE</option>
                <option value="lower">lowercase</option>
                <option value="title">Title Case</option>
                <option value="sentence">Sentence case</option>
                <option value="toggle">tOGGLE cASE</option>
              </select>
            )}

            {onClearFormat && (
              <button
                type="button"
                onClick={onClearFormat}
                className="p-1.5 rounded-md hover:bg-slate-800 text-rose-300 shrink-0 cursor-pointer"
                title={lang === 'id' ? 'Bersihkan Format' : 'Clear Formatting'}
              >
                <Eraser className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setMobileDockDismissed(true);
              onDismissContextual?.();
            }}
            className="p-1 rounded-md bg-slate-800/90 hover:bg-slate-700 text-slate-300 shrink-0 cursor-pointer"
            title={lang === 'id' ? 'Tutup' : 'Close'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>,
        document.body
      )}
    </>
  );
}
