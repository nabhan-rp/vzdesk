import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  ChevronUp,
  Code,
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
import { BUILTIN_DESK_FONTS, loadUserCustomFonts } from '../../utils/customFonts';
import type { TextCaseTransformMode } from '../../utils/hunspellEngine';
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

/* ============================================================================
 * 1. UNIVERSAL RICH TEXT FIELD (Full Format Bar + Desktop Floating + Mobile Dock)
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
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selectionRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });

  const [barExpanded, setBarExpanded] = useState(
    showFormatBar === 'full' ? true : defaultExpanded
  );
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

  const computeBottomOffset = useCallback(() => {
    if (typeof window === 'undefined') return 0;
    const vv = window.visualViewport;
    return computeVisualViewportBottomOffset({
      layoutViewportHeight: window.innerHeight,
      visualViewportHeight: vv?.height,
      visualViewportOffsetTop: vv?.offsetTop,
    });
  }, []);

  const syncSelectionAndFloatingToolbar = useCallback(
    (forceFocused?: boolean) => {
      if (readOnly || disabled || previewMode || typeof window === 'undefined') {
        setFloatingPos(null);
        return;
      }
      const el = textareaRef.current;
      if (!el) return;

      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? start;
      selectionRef.current = { start, end };

      const hasSelection = end > start;
      const focusedNow = forceFocused ?? document.activeElement === el;
      const vw = window.innerWidth;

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

      // Desktop floating selection popup (viewport fixed coordinates so never clipped)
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
    [computeBottomOffset, disabled, mobileDockDismissed, previewMode, readOnly]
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

  const executeFormatAction = useCallback(
    (kind: RichTextActionKind, arg?: string, customLinkUrl?: string) => {
      if (readOnly || disabled) return;

      if (kind === 'link' && !customLinkUrl && !arg) {
        setLinkUrlDraft('https://');
        setLinkPopoverOpen(true);
        return;
      }

      const el = textareaRef.current;
      const start = el && document.activeElement === el ? (el.selectionStart ?? selectionRef.current.start) : selectionRef.current.start;
      const end = el && document.activeElement === el ? (el.selectionEnd ?? selectionRef.current.end) : selectionRef.current.end;

      if (kind === 'fontFamily' && arg) setActiveFontId(arg);
      if (kind === 'fontSize' && arg) setActiveFontSizePt(Number(arg) || 12);
      if (kind === 'color' && arg) setActiveTextColor(arg);
      if (kind === 'highlight' && arg) setActiveHighlightColor(arg);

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
    [disabled, onChange, readOnly, syncSelectionAndFloatingToolbar, value]
  );

  const handleConfirmLink = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = linkUrlDraft.trim() || 'https://';
    setLinkPopoverOpen(false);
    executeFormatAction('link', cleaned, cleaned);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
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

  return (
    <div ref={rootRef} data-testid={testId} className={`flex flex-col gap-1.5 ${className}`}>
      {/* Header / Collapsible Toggle / Preview Switch */}
      {(label || showFormatBar === 'collapsible' || enablePreviewToggle) && (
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
                onMouseDown={(e) => e.preventDefault()}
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
      )}

      {/* Full Rich Formatting Bar (mirrors all VZ Docs ribbon & floating options) */}
      {isBarVisible && !previewMode && !readOnly && (
        <div
          data-testid="universal-rich-format-bar"
          onMouseDown={(e) => {
            const tag = (e.target as HTMLElement).tagName;
            if (tag !== 'SELECT' && tag !== 'INPUT') {
              e.preventDefault();
            }
          }}
          className="flex flex-wrap items-center gap-1 px-2 py-1.5 rounded-lg border border-[var(--vz-border)] bg-[var(--vz-surface)] text-[11px] no-print"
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

      {/* Main Editor Area or Rich Live Preview */}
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
          onKeyDown={handleKeyDown}
          className={`w-full rounded-xl border border-[var(--vz-border)] bg-[var(--vz-bg)] px-3 py-2.5 text-sm leading-relaxed text-[var(--vz-text)] focus:outline-none focus:border-blue-500 resize-y ${textareaClassName}`}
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
  /** When true, renders floating bar above/below anchor on desktop or keyboard-pinned dock on mobile (< 640px) */
  showContextualPopup?: boolean;
  /** Optional viewport-relative anchor position on desktop */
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
    if (showContextualPopup) {
      setMobileDockDismissed(false);
    }
  }, [showContextualPopup, anchorLabel]);

  const currentFont = styleValue.fontFamily || 'sans';
  const currentSize = Math.round(styleValue.fontSize || 14);
  const currentColor = styleValue.textColor || '#0f172a';
  const currentHighlight = styleValue.highlightColor || '';
  const currentAlign = styleValue.align || 'left';

  const activeBtn = (active?: boolean) =>
    `p-1 rounded-md transition-colors cursor-pointer ${
      active
        ? 'bg-blue-600 text-white'
        : 'hover:bg-[var(--vz-surface-2)] text-[var(--vz-text)]'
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

      {/* Contextual Floating Bar (Desktop) / Keyboard-Pinned Dock (Mobile < 640px) when object is active */}
      {showContextualPopup && !mobileDockDismissed && (
        <div
          data-testid={isMobile ? 'visual-mobile-selection-dock' : 'visual-desktop-floating-bar'}
          style={
            isMobile
              ? { bottom: `${bottomOffsetPx}px` }
              : { bottom: '16px', left: '50%', transform: 'translateX(-50%)' }
          }
          className={
            isMobile
              ? 'fixed left-0 right-0 z-50 w-full bg-slate-900/95 text-white border-t border-slate-700/90 px-2 py-1.5 shadow-2xl no-print backdrop-blur-xs flex items-center gap-1.5'
              : 'fixed z-40 max-w-[94vw] px-2.5 py-1.5 rounded-xl bg-slate-900/95 text-white border border-slate-700 shadow-2xl no-print backdrop-blur-xs flex items-center gap-1.5'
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
            onClick={() => setMobileDockDismissed(true)}
            className="p-1 rounded-md bg-slate-800/90 hover:bg-slate-700 text-slate-300 shrink-0 cursor-pointer"
            title={lang === 'id' ? 'Tutup' : 'Close'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
