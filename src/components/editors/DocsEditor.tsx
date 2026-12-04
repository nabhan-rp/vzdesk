import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  BarChart3,
  BookOpen,
  Bold,
  ChevronDown,
  ChevronUp,
  Code,
  Columns,
  Download,
  Eye,
  FileArchive,
  FileCode2,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Grid,
  Hash,
  Heading1,
  Heading2,
  HelpCircle,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Info,
  Italic,
  LayoutTemplate,
  Link2,
  List,
  ListOrdered,
  ListTree,
  Lock,
  Mail,
  MessageSquarePlus,
  PanelTop,
  PenLine,
  Plus,
  Quote,
  RefreshCw,
  Replace,
  Ruler,
  Save,
  Search,
  Sigma,
  SlidersHorizontal,
  Sparkles,
  SpellCheck,
  Strikethrough,
  Table,
  Trash2,
  Type,
  Underline,
  X,
} from 'lucide-react';
import { DESK_COPY } from '../../data/i18n';
import { useBufferedTextEditor } from '../../hooks/useBufferedTextEditor';
import {
  formatLengthFromMm,
  formatPaperSizeOptionLabel,
  getUnitFullLabel,
  getUnitInputStep,
  getUnitShortLabel,
  mmToUnit,
  unitToMm,
  useMeasurementUnit,
} from '../../utils/measurementUnit';
import type {
  MeasurementUnit,
  ContactEntry,
  DeskDocument,
  DocBulletStyle,
  DocCitationsConfig,
  DocCoverPageConfig,
  DocCustomMarginsMm,
  DocEditorMode,
  DocMailMergeConfig,
  DocMarginPreset,
  DocNumberingStyle,
  DocPageLayoutConfig,
  DocPageNumberFormat,
  DocPageNumberPosition,
  DocPageOrientation,
  DocPaperSize,
  DocProfileMode,
  DocReviewComment,
  DocRichSettings,
  DocSpellCheckLang,
  Language,
  UserCustomFont,
  WorkspaceAssetItem,
} from '../../types/desk';
import {
  analyzeDocComplexityForMdLock,
  applyMailMergeToMarkdown,
  buildFormattedBibliographyMarkdown,
  DEFAULT_DOC_COVER_PAGE,
  DEFAULT_DOC_MAIL_MERGE,
  DEFAULT_DOC_PAGE_LAYOUT,
  paginateDocumentMarkdown,
  STARTER_MENDELEY_CITE_LIBRARY,
} from '../../utils/citationEngine';
import {
  BUILTIN_DESK_FONTS,
  loadUserCustomFonts,
  resolveFontFamilyCss,
} from '../../utils/customFonts';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import {
  downloadOdt,
  downloadRtf,
  richDocToWordHtml,
} from '../../utils/exportFormats';
import {
  scanDocumentSpellCheck,
  transformTextCase,
} from '../../utils/hunspellEngine';
import {
  cleanDomElementToMarkdown,
  countCharacters,
  countWords,
  exportCleanMarkdown,
  markdownToSafeHtml,
  stripMarkdownLiteralGuards,
} from '../../utils/markdownEngine';
import {
  compressUploadedImageFile,
  type NextGenImageFormat,
} from '../../utils/mediaCompressor';
import { formatStorageBytes } from '../../utils/storageMeter';
import { formatDocPageNumber, type PrintExportOptions } from '../../utils/pdfPrintEngine';
import {
  downloadDeskCloudShortcut,
  downloadDeskNativePackage,
} from '../../utils/vzFileEcosystem';
import { CitationManagerModal } from '../CitationManagerModal';
import { ColorPickerPopover } from '../ColorPickerPopover';
import { CustomFontManagerModal } from '../CustomFontManagerModal';
import { DynamicTocSidebar } from '../DynamicTocSidebar';
import { EditorTextStatusBar } from '../EditorTextStatusBar';
import { EmojiSymbolPicker } from '../EmojiSymbolPicker';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import {
  buildManualTocMarkdown,
  hasAutoTocBlock,
  parseMarkdownTocHeadings,
  upsertAutoTocInMarkdown,
  type TocHeadingItem,
} from '../../utils/tocAndMetricsEngine';
import { addWorkspaceAssetFile, getWorkspaceAssetUrl } from '../../utils/workspaceAssets';
import {
  ContextualPictureToolbar,
  ContextualTableToolbar,
  CrossAppEmbedModal,
  HunspellSpellCheckModal,
  InlineSpellErrorBar,
  InteractivePaperRuler,
  InteractiveVerticalPaperRuler,
  ReviewCommentsSidebar,
  RichTextSelectionToolbar,
  TableGridPickerPopover,
  useHunspellDomHighlight,
  type ImageTransformMode,
} from './DocsAdvancedDrawers';
import {
  computeSelectionToolbarPosition,
  computeVisualViewportBottomOffset,
  MOBILE_SELECTION_DOCK_BREAKPOINT,
  shouldShowMobileSelectionDock,
  type SelectionToolbarPosition,
} from '../../utils/selectionToolbarPosition';

const GLOBAL_DEFAULT_LAYOUT_STORAGE_KEY = 'vz_docs_global_default_page_layout_v1';

function loadGlobalDefaultPageLayout(): Partial<DocPageLayoutConfig> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(GLOBAL_DEFAULT_LAYOUT_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<DocPageLayoutConfig>) : {};
  } catch {
    return {};
  }
}

interface DocsEditorProps {
  doc: DeskDocument;
  lang: Language;
  contacts?: ContactEntry[];
  allDocuments?: DeskDocument[];
  canvasZoom?: number;
  historyRevision?: number;
  remoteSyncRevision?: number;
  onChangeContent: (content: string) => void;
  onChangeDocSettings?: (docSettings: DocRichSettings) => void;
  onPatchDocument?: (patch: Partial<DeskDocument>) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
  onOpenAppHelp?: () => void;
}

type ViewMode = 'write' | 'split' | 'preview';
type RibbonTab =
  | 'home'
  | 'insert'
  | 'layout'
  | 'references'
  | 'mailings'
  | 'export'
  | 'preferences'
  | 'help';

export function DocsEditor({
  doc,
  lang,
  contacts = [],
  allDocuments = [],
  canvasZoom = 100,
  historyRevision = 0,
  remoteSyncRevision = 0,
  onChangeContent,
  onChangeDocSettings,
  onPatchDocument,
  onOpenPrintPreview,
  onOpenAppHelp,
}: DocsEditorProps) {
  const t = DESK_COPY[lang].editors.docs;
  const [unit, setUnit] = useMeasurementUnit();
  const externalContent = doc.docContent ?? '';
  const settings: DocRichSettings = doc.docSettings ?? {};
  const globalDefaultLayout = useMemo(() => loadGlobalDefaultPageLayout(), []);
  const pageLayout: DocPageLayoutConfig = {
    ...DEFAULT_DOC_PAGE_LAYOUT,
    ...globalDefaultLayout,
    ...(settings.pageLayout || {}),
  };
  const reviewComments: DocReviewComment[] = settings.reviewComments || [];
  const coverPage: DocCoverPageConfig = {
    ...DEFAULT_DOC_COVER_PAGE,
    title: doc.title,
    ...(settings.coverPage || {}),
  };
  const citations: DocCitationsConfig = settings.citations ?? {
    style: 'apa',
    autoAppendBibliography: true,
    items: STARTER_MENDELEY_CITE_LIBRARY,
  };
  const mailMerge: DocMailMergeConfig = {
    ...DEFAULT_DOC_MAIL_MERGE,
    ...(settings.mailMerge || {}),
  };

  // Cursor-safe buffered text editor eliminates caret jumps during autosave & remote sync
  const {
    textareaRef,
    value: content,
    handleChange: handleBufferedChange,
    applyProgrammaticEdit,
  } = useBufferedTextEditor({
    docId: doc.id,
    externalValue: externalContent,
    onCommit: onChangeContent,
    debounceMs: 140,
    forceSyncVersion: historyRevision + remoteSyncRevision,
  });

  const docProfile: DocProfileMode = pageLayout.docProfile || 'flexi';
  const isFixedMd = docProfile === 'fixed_md';
  const editorMode: DocEditorMode =
    docProfile === 'fixed_complex'
      ? 'clean'
      : pageLayout.editorMode || (docProfile === 'fixed_md' ? 'markdown' : 'clean');
  const autoMarkdownTagging: boolean =
    docProfile === 'fixed_complex'
      ? false
      : docProfile === 'fixed_md'
      ? true
      : pageLayout.autoMarkdownTagging !== false;

  const [mode, setMode] = useState<ViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'write' : 'split'
  );
  const [activeRibbonTab, setActiveRibbonTab] = useState<RibbonTab>('home');
  const [ribbonCollapsed, setRibbonCollapsed] = useState<boolean>(
    () =>
      Boolean(pageLayout.ribbonCollapsed) ||
      (typeof window !== 'undefined' && window.innerWidth < 768)
  );
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [citationModalOpen, setCitationModalOpen] = useState(false);
  const [assetsFontsModalOpen, setAssetsFontsModalOpen] = useState(false);
  const [assetsFontsInitialTab, setAssetsFontsInitialTab] = useState<'assets' | 'fonts'>('assets');
  const [crossAppEmbedOpen, setCrossAppEmbedOpen] = useState(false);
  const [spellCheckModalOpen, setSpellCheckModalOpen] = useState(false);
  const [showReviewComments, setShowReviewComments] = useState(false);
  const [preferenceSaveBanner, setPreferenceSaveBanner] = useState<string | null>(null);
  const [autoTagNotice, setAutoTagNotice] = useState<string | null>(null);
  const [customFonts, setCustomFonts] = useState<UserCustomFont[]>(() => loadUserCustomFonts());
  const cleanEditableRef = useRef<HTMLDivElement | null>(null);
  const headerInputRef = useRef<HTMLInputElement | null>(null);
  const savedSelectionRangeRef = useRef<Range | null>(null);
  const lastHighlightMarkRef = useRef<HTMLElement | null>(null);
  const [selectedQuoteText, setSelectedQuoteText] = useState('');
  const [floatingToolbarPos, setFloatingToolbarPos] = useState<SelectionToolbarPosition | null>(
    null
  );
  const [isCleanEditorFocused, setIsCleanEditorFocused] = useState(false);
  const [isMobileDockDismissed, setIsMobileDockDismissed] = useState(false);
  const [mobileViewportWidth, setMobileViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440
  );
  const [mobileKeyboardBottomOffset, setMobileKeyboardBottomOffset] = useState<number>(0);
  const [activeTableCell, setActiveTableCell] = useState<HTMLTableCellElement | null>(null);
  const [selectedFigureEl, setSelectedFigureEl] = useState<HTMLElement | null>(null);
  const [imageTransformMode, setImageTransformMode] = useState<ImageTransformMode>('resize');
  const [cleanHydrateTick, setCleanHydrateTick] = useState(0);
  const [cleanHasDomContent, setCleanHasDomContent] = useState<boolean>(() => Boolean(externalContent.trim()));
  const [editingHeaderInline, setEditingHeaderInline] = useState(false);
  const [editingFooterInline, setEditingFooterInline] = useState(false);
  const isCleanLocalInputRef = useRef(false);
  const lastCleanDomMarkdownRef = useRef<string | null>(null);
  const lastHydratedContextRef = useRef<string>('');
  const lastRemoteSyncRevRef = useRef<number>(remoteSyncRevision);

  // Track mobile virtual keyboard height and viewport width via window.visualViewport
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncVisualViewport = () => {
      const vv = window.visualViewport;
      setMobileViewportWidth(window.innerWidth);
      const offset = computeVisualViewportBottomOffset({
        layoutViewportHeight: window.innerHeight,
        visualViewportHeight: vv ? vv.height : window.innerHeight,
        visualViewportOffsetTop: vv ? vv.offsetTop : 0,
      });
      setMobileKeyboardBottomOffset(offset);
    };
    syncVisualViewport();
    window.addEventListener('resize', syncVisualViewport);
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', syncVisualViewport);
      vv.addEventListener('scroll', syncVisualViewport);
    }
    return () => {
      window.removeEventListener('resize', syncVisualViewport);
      if (vv) {
        vv.removeEventListener('resize', syncVisualViewport);
        vv.removeEventListener('scroll', syncVisualViewport);
      }
    };
  }, []);

  // Capture selection inside Clean Paper editor so clicking toolbar dropdowns or ColorPickerPopover never loses selection
  const captureCleanEditorSelection = () => {
    const root = cleanEditableRef.current;
    if (!root || typeof window === 'undefined') return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return;
    savedSelectionRangeRef.current = range.cloneRange();
    const text = range.toString().trim();
    const isMobileViewport = window.innerWidth < MOBILE_SELECTION_DOCK_BREAKPOINT;
    if (text) {
      setSelectedQuoteText(text);
      setIsMobileDockDismissed(false);
      const rect = range.getBoundingClientRect();
      const rootRect = root.getBoundingClientRect();
      const computedPos = computeSelectionToolbarPosition({
        selectionRect: {
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        },
        containerRect: {
          top: rootRect.top,
          bottom: rootRect.bottom,
          left: rootRect.left,
          width: rootRect.width,
          height: rootRect.height,
        },
        viewportWidth: window.innerWidth,
        bottomOffsetPx: mobileKeyboardBottomOffset,
      });
      if (computedPos) {
        setFloatingToolbarPos(computedPos);
      }
    } else if (isMobileViewport && document.activeElement === root) {
      setSelectedQuoteText('');
      setFloatingToolbarPos({
        mode: 'mobile-dock',
        placement: 'docked',
        top: 0,
        left: 0,
        bottomOffsetPx: mobileKeyboardBottomOffset,
      });
    } else {
      setSelectedQuoteText('');
      setFloatingToolbarPos(null);
    }
  };

  useEffect(() => {
    if (typeof document === 'undefined' || editorMode !== 'clean') return;
    const handleSelectionChange = () => {
      const root = cleanEditableRef.current;
      if (!root) return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (root.contains(range.commonAncestorContainer)) {
        captureCleanEditorSelection();
      }
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [editorMode, mobileKeyboardBottomOffset]);

  // Paint MS Word / Google Docs style red wavy underlines under misspelled words when Auto-Spell is enabled
  useHunspellDomHighlight(
    cleanEditableRef,
    content,
    pageLayout.spellCheckEnabled !== false,
    pageLayout.spellCheckLang || 'id',
    cleanHydrateTick
  );

  const handleReplaceWordInDocument = (oldWord: string, newWord: string) => {
    const escaped = oldWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'g');
    const next = content.replace(regex, newWord);
    applyProgrammaticEdit(next);
    if (editorMode === 'clean' && cleanEditableRef.current) {
      isCleanLocalInputRef.current = false;
      const normalized = autoMarkdownTagging ? stripMarkdownLiteralGuards(next) : next;
      lastCleanDomMarkdownRef.current = normalized;
      cleanEditableRef.current.innerHTML = normalized.trim()
        ? markdownToSafeHtml(normalized)
        : '';
      setCleanHasDomContent(Boolean(normalized.trim()));
      setCleanHydrateTick((n) => n + 1);
    }
  };

  // Keep Ribbon tab valid if user switches into Fixed Simplified (.md) while on hidden tabs
  useEffect(() => {
    if (isFixedMd && (activeRibbonTab === 'layout' || activeRibbonTab === 'mailings')) {
      setActiveRibbonTab('home');
    }
  }, [isFixedMd, activeRibbonTab]);

  // Hydrate Clean Paper rendered surface on doc switch, mode switch, explicit programmatic edit, Undo/Redo (historyRevision), OR live remote collaboration (remoteSyncRevision).
  useEffect(() => {
    if (editorMode !== 'clean') return;
    const el = cleanEditableRef.current;
    if (!el) return;

    const isRemoteUpdate = remoteSyncRevision !== lastRemoteSyncRevRef.current;
    lastRemoteSyncRevRef.current = remoteSyncRevision;

    const contextKey = `${doc.id}:${editorMode}:${docProfile}:${autoMarkdownTagging}:${cleanHydrateTick}:${historyRevision}:${remoteSyncRevision}`;
    const isContextSwitch = lastHydratedContextRef.current !== contextKey;

    if (!isContextSwitch) {
      if (isCleanLocalInputRef.current) {
        isCleanLocalInputRef.current = false;
        return;
      }
      if (typeof document !== 'undefined' && document.activeElement === el) {
        return;
      }
      if (
        lastCleanDomMarkdownRef.current !== null &&
        content.trim() === lastCleanDomMarkdownRef.current.trim()
      ) {
        return;
      }
    }

    lastHydratedContextRef.current = contextKey;
    isCleanLocalInputRef.current = false;
    const normalizedSource = autoMarkdownTagging
      ? stripMarkdownLiteralGuards(content)
      : content;
    lastCleanDomMarkdownRef.current = normalizedSource;
    const html = normalizedSource.trim() ? markdownToSafeHtml(normalizedSource) : '';
    if (el.innerHTML !== html) {
      // Save character offset if focused during live remote sync
      let savedCharOffset: number | null = null;
      if (isRemoteUpdate && typeof document !== 'undefined' && document.activeElement === el) {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
          const preRange = sel.getRangeAt(0).cloneRange();
          preRange.selectNodeContents(el);
          preRange.setEnd(sel.anchorNode!, sel.anchorOffset);
          savedCharOffset = preRange.toString().length;
        }
      }
      el.innerHTML = html;
      if (savedCharOffset !== null && typeof window !== 'undefined') {
        try {
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let remaining = savedCharOffset;
          let node = walker.nextNode() as Text | null;
          let targetNode: Text | null = null;
          let targetOffset = 0;
          while (node) {
            const len = node.data.length;
            if (remaining <= len) {
              targetNode = node;
              targetOffset = remaining;
              break;
            }
            remaining -= len;
            node = walker.nextNode() as Text | null;
          }
          if (targetNode) {
            const nextRange = document.createRange();
            nextRange.setStart(targetNode, targetOffset);
            nextRange.collapse(true);
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(nextRange);
          }
        } catch {
          // ignore caret restoration errors
        }
      }
    }
    setCleanHasDomContent(Boolean(normalizedSource.trim() || el.querySelector('img, figure, table, hr')));
  }, [doc.id, editorMode, docProfile, autoMarkdownTagging, cleanHydrateTick, historyRevision, remoteSyncRevision, content]);

  useEffect(() => {
    const syncFonts = () => setCustomFonts(loadUserCustomFonts());
    window.addEventListener('vz:custom-fonts-updated', syncFonts);
    return () => window.removeEventListener('vz:custom-fonts-updated', syncFonts);
  }, []);

  // LibreOffice / Word / Google Docs productivity tools
  const [showOutline, setShowOutline] = useState(false);
  const [activeTocId, setActiveTocId] = useState<string | null>(null);
  const resultPaneRef = useRef<HTMLDivElement | null>(null);
  const [showFindReplace, setShowFindReplace] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [replaceFeedback, setReplaceFeedback] = useState<string | null>(null);

  // Media compression state
  const [targetImageFormat, setTargetImageFormat] = useState<NextGenImageFormat>('avif');
  const [mediaCompressionBadge, setMediaCompressionBadge] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [compressingMedia, setCompressingMedia] = useState(false);

  const headingsOutline = useMemo(() => parseMarkdownTocHeadings(content), [content]);

  const highlightTargetElement = (el: HTMLElement | null) => {
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const prevTransition = el.style.transition;
    const prevBg = el.style.backgroundColor;
    const prevRadius = el.style.borderRadius;
    el.style.transition = 'background-color 200ms ease';
    el.style.backgroundColor = 'rgba(37, 99, 235, 0.14)';
    el.style.borderRadius = '6px';
    setTimeout(() => {
      el.style.backgroundColor = prevBg;
      el.style.borderRadius = prevRadius;
      el.style.transition = prevTransition;
    }, 1100);
  };

  const jumpToTocHeading = (item: TocHeadingItem) => {
    setActiveTocId(item.id);

    // 1. Clean Paper Mode (contentEditable DOM)
    if (editorMode === 'clean' && cleanEditableRef.current) {
      const root = cleanEditableRef.current;
      const byAttr = root.querySelector<HTMLElement>(
        `[data-toc-heading-index="${item.headingOrderIndex}"]`
      );
      const allDomHeadings = Array.from(root.querySelectorAll<HTMLElement>('h1, h2, h3, h4'));
      const targetEl = byAttr || allDomHeadings[item.headingOrderIndex] || null;
      if (targetEl) {
        highlightTargetElement(targetEl);
        try {
          const sel = window.getSelection();
          if (sel) {
            const range = document.createRange();
            range.selectNodeContents(targetEl);
            range.collapse(true);
            sel.removeAllRanges();
            sel.addRange(range);
          }
        } catch {
          // ignore selection errors
        }
      }
      return;
    }

    // 2. Markdown Code View (textarea)
    const el = textareaRef.current;
    if (el) {
      const lines = content.split(/\r?\n/);
      let pos = 0;
      for (let i = 0; i < item.lineIndex && i < lines.length; i++) {
        pos += lines[i].length + 1;
      }
      el.focus();
      el.setSelectionRange(pos, pos);
      const approxLineHeight = 22;
      el.scrollTop = Math.max(0, item.lineIndex * approxLineHeight - 80);
    }

    // 3. Markdown 2-View / Result Preview Pane
    if (resultPaneRef.current) {
      const pane = resultPaneRef.current;
      const byAttr = pane.querySelector<HTMLElement>(
        `[data-toc-heading-index="${item.headingOrderIndex}"]`
      );
      const allPreviewHeadings = Array.from(
        pane.querySelectorAll<HTMLElement>('.vz-doc-preview h1, .vz-doc-preview h2, .vz-doc-preview h3, .vz-doc-preview h4')
      );
      const targetEl = byAttr || allPreviewHeadings[item.headingOrderIndex] || null;
      highlightTargetElement(targetEl);
    }
  };

  const handleReplaceAll = () => {
    if (!findQuery) return;
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'g');
    const matches = content.match(regex);
    if (!matches || matches.length === 0) {
      setReplaceFeedback(lang === 'id' ? 'Tidak ditemukan kecocokan.' : 'No matches found.');
      return;
    }
    applyProgrammaticEdit(content.replace(regex, replaceQuery));
    setReplaceFeedback(
      lang === 'id'
        ? `${matches.length} teks berhasil diganti.`
        : `Replaced ${matches.length} occurrence(s).`
    );
  };

  const updateSettings = (patch: Partial<DocRichSettings>) => {
    const next: DocRichSettings = {
      ...settings,
      ...patch,
    };
    if (onChangeDocSettings) {
      onChangeDocSettings(next);
    } else if (onPatchDocument) {
      onPatchDocument({ docSettings: next });
    }
  };

  const updatePageLayout = (patch: Partial<DocPageLayoutConfig>) => {
    updateSettings({
      pageLayout: {
        ...pageLayout,
        ...patch,
      },
    });
  };

  const switchEditorMode = (nextMode: DocEditorMode, nextAutoMd?: boolean) => {
    const patch: Partial<DocPageLayoutConfig> = { editorMode: nextMode };
    if (typeof nextAutoMd === 'boolean') {
      patch.autoMarkdownTagging = nextAutoMd;
    }
    const effectiveAutoMd =
      typeof nextAutoMd === 'boolean' ? nextAutoMd : autoMarkdownTagging;

    // If switching into an Auto-MD or Raw Markdown mode, flush current Clean DOM and strip \u200B guards
    // so existing lines like `# Kucing` typed earlier in Non-MD mode immediately convert into headings.
    let baseContent = content;
    if (editorMode === 'clean' && cleanEditableRef.current) {
      const domMd = cleanDomElementToMarkdown(cleanEditableRef.current, {
        preserveLiteralParagraphPrefixes: !effectiveAutoMd && nextMode === 'clean',
      });
      if (domMd.trim() || !content.trim()) {
        baseContent = domMd;
      }
    }
    if (effectiveAutoMd || nextMode === 'markdown') {
      const unguarded = stripMarkdownLiteralGuards(baseContent);
      if (unguarded !== content) {
        lastCleanDomMarkdownRef.current = unguarded;
        applyProgrammaticEdit(unguarded);
      }
    }

    updatePageLayout(patch);
    if (nextMode === 'markdown') {
      setMode('split');
    } else {
      isCleanLocalInputRef.current = false;
      setCleanHydrateTick((n) => n + 1);
    }
  };

  const handleCleanPaperAutoMarkdownKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (typeof window === 'undefined') return;
    const sel = window.getSelection();
    const rootEditor = cleanEditableRef.current;

    // Escape trap if cursor ever lands inside a <figure> or <figcaption>: Enter creates a clean normal <p> below
    if (e.key === 'Enter' && sel && sel.rangeCount > 0 && rootEditor) {
      const anchorEl =
        sel.anchorNode?.nodeType === Node.ELEMENT_NODE
          ? (sel.anchorNode as HTMLElement)
          : sel.anchorNode?.parentElement;
      const fig = anchorEl?.closest('figure');
      if (fig && rootEditor.contains(fig)) {
        e.preventDefault();
        const nextP = document.createElement('p');
        nextP.appendChild(document.createElement('br'));
        fig.insertAdjacentElement('afterend', nextP);
        const range = document.createRange();
        range.selectNodeContents(nextP);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        isCleanLocalInputRef.current = true;
        const md = cleanDomElementToMarkdown(rootEditor, {
          preserveLiteralParagraphPrefixes: !autoMarkdownTagging,
        });
        lastCleanDomMarkdownRef.current = md;
        setCleanHasDomContent(Boolean(md.trim() || rootEditor.querySelector('img, figure')));
        handleBufferedChange(md);
        return;
      }
    }

    // Tab / Shift+Tab inside lists for multi-level nested lists, or paragraph indent/outdent
    if (e.key === 'Tab' && rootEditor) {
      e.preventDefault();
      if (e.shiftKey) {
        document.execCommand('outdent');
      } else {
        document.execCommand('indent');
      }
      syncCleanDomNow(true);
      return;
    }

    if (!autoMarkdownTagging) return;
    if (e.key !== ' ' && e.key !== 'Enter') return;

    if (!sel || !sel.rangeCount || !sel.isCollapsed) return;
    const anchorNode = sel.anchorNode;
    if (!anchorNode || anchorNode.nodeType !== Node.TEXT_NODE) return;

    const textNode = anchorNode as Text;
    const rawText = textNode.data || '';
    const offset = sel.anchorOffset;
    const beforeCaret = rawText.slice(0, offset);
    const afterCaret = rawText.slice(offset);
    const trimmedLine = beforeCaret.replace(/^\u00a0+/, '');

    const syncDomToMarkdown = (badgeLabel: string) => {
      setAutoTagNotice(badgeLabel);
      setTimeout(() => setAutoTagNotice((prev) => (prev === badgeLabel ? null : prev)), 1800);
      if (cleanEditableRef.current) {
        isCleanLocalInputRef.current = true;
        const md = cleanDomElementToMarkdown(cleanEditableRef.current, {
          preserveLiteralParagraphPrefixes: false,
        });
        lastCleanDomMarkdownRef.current = md;
        handleBufferedChange(md);
      }
    };

    const replaceBlockWithTag = (tagName: 'h1' | 'h2' | 'h3' | 'blockquote', badgeLabel: string) => {
      e.preventDefault();
      const el = document.createElement(tagName);
      if (afterCaret.trim()) {
        el.textContent = afterCaret;
      } else {
        el.appendChild(document.createElement('br'));
      }
      const parentElem = textNode.parentElement;
      const rootEditor = cleanEditableRef.current;
      if (
        parentElem &&
        parentElem !== rootEditor &&
        ['P', 'DIV', 'SPAN', 'H1', 'H2', 'H3', 'BLOCKQUOTE'].includes(parentElem.tagName)
      ) {
        parentElem.replaceWith(el);
      } else {
        textNode.replaceWith(el);
      }
      const nextRange = document.createRange();
      nextRange.selectNodeContents(el);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
      syncDomToMarkdown(badgeLabel);
    };

    if (e.key === ' ') {
      if (trimmedLine === '#') {
        replaceBlockWithTag('h1', 'Auto-MD: # → Heading 1');
        return;
      }
      if (trimmedLine === '##') {
        replaceBlockWithTag('h2', 'Auto-MD: ## → Heading 2');
        return;
      }
      if (trimmedLine === '###') {
        replaceBlockWithTag('h3', 'Auto-MD: ### → Heading 3');
        return;
      }
      if (trimmedLine === '>') {
        replaceBlockWithTag('blockquote', 'Auto-MD: > → Kutipan (Blockquote)');
        return;
      }
      if (trimmedLine === '-' || trimmedLine === '*') {
        e.preventDefault();
        textNode.data = afterCaret;
        document.execCommand('insertUnorderedList');
        syncDomToMarkdown('Auto-MD: - → Daftar Poin (Bullet List)');
        return;
      }
      if (trimmedLine === '1.') {
        e.preventDefault();
        textNode.data = afterCaret;
        document.execCommand('insertOrderedList');
        syncDomToMarkdown('Auto-MD: 1. → Daftar Bernomor');
        return;
      }

      // Inline **bold** + Space
      const boldMatch = beforeCaret.match(/\*\*([^*]+)\*\*$/);
      if (boldMatch) {
        e.preventDefault();
        const prefixText = beforeCaret.slice(0, beforeCaret.length - boldMatch[0].length);
        const strong = document.createElement('strong');
        strong.textContent = boldMatch[1];
        const trailingSpace = document.createTextNode(`\u00a0${afterCaret}`);
        const frag = document.createDocumentFragment();
        if (prefixText) frag.appendChild(document.createTextNode(prefixText));
        frag.appendChild(strong);
        frag.appendChild(trailingSpace);
        textNode.replaceWith(frag);
        const nextRange = document.createRange();
        nextRange.setStart(trailingSpace, 1);
        nextRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nextRange);
        syncDomToMarkdown('Auto-MD: **teks** → Tebal (Bold)');
        return;
      }

      // Inline `code` + Space
      const codeMatch = beforeCaret.match(/`([^`]+)`$/);
      if (codeMatch) {
        e.preventDefault();
        const prefixText = beforeCaret.slice(0, beforeCaret.length - codeMatch[0].length);
        const codeEl = document.createElement('code');
        codeEl.textContent = codeMatch[1];
        const trailingSpace = document.createTextNode(`\u00a0${afterCaret}`);
        const frag = document.createDocumentFragment();
        if (prefixText) frag.appendChild(document.createTextNode(prefixText));
        frag.appendChild(codeEl);
        frag.appendChild(trailingSpace);
        textNode.replaceWith(frag);
        const nextRange = document.createRange();
        nextRange.setStart(trailingSpace, 1);
        nextRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nextRange);
        syncDomToMarkdown('Auto-MD: `kode` → Inline Code');
        return;
      }
    }

    if (e.key === 'Enter') {
      if (trimmedLine === '---') {
        e.preventDefault();
        const hr = document.createElement('hr');
        const nextP = document.createElement('p');
        nextP.appendChild(document.createElement('br'));
        const parentElem = textNode.parentElement;
        const rootEditor = cleanEditableRef.current;
        if (parentElem && parentElem !== rootEditor && ['P', 'DIV'].includes(parentElem.tagName)) {
          parentElem.replaceWith(hr, nextP);
        } else {
          textNode.replaceWith(hr, nextP);
        }
        const nextRange = document.createRange();
        nextRange.selectNodeContents(nextP);
        nextRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nextRange);
        syncDomToMarkdown('Auto-MD: --- → Garis Pemisah');
        return;
      }

      // If user typed `# Judul` in a paragraph/div and presses Enter, convert that line to Heading and open a fresh paragraph below
      const fullLineText = `${beforeCaret}${afterCaret}`.replace(/^\u200B+/, '').trim();
      const headingLineMatch = fullLineText.match(/^(#{1,3})\s+(.+)$/);
      if (headingLineMatch) {
        e.preventDefault();
        const level = headingLineMatch[1].length as 1 | 2 | 3;
        const tagName = (`h${level}` as 'h1' | 'h2' | 'h3');
        const headingEl = document.createElement(tagName);
        headingEl.textContent = headingLineMatch[2];
        const nextP = document.createElement('p');
        nextP.appendChild(document.createElement('br'));
        const parentElem = textNode.parentElement;
        const rootEditor = cleanEditableRef.current;
        if (
          parentElem &&
          parentElem !== rootEditor &&
          ['P', 'DIV', 'SPAN'].includes(parentElem.tagName)
        ) {
          parentElem.replaceWith(headingEl, nextP);
        } else {
          textNode.replaceWith(headingEl, nextP);
        }
        const nextRange = document.createRange();
        nextRange.selectNodeContents(nextP);
        nextRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nextRange);
        syncDomToMarkdown(`Auto-MD: ${headingLineMatch[1]} → Heading ${level}`);
      }
    }
  };

  const updateCoverPage = (patch: Partial<DocCoverPageConfig>) => {
    updateSettings({
      coverPage: {
        ...coverPage,
        ...patch,
      },
    });
  };

  const updateMailMerge = (patch: Partial<DocMailMergeConfig>) => {
    updateSettings({
      mailMerge: {
        ...mailMerge,
        ...patch,
      },
    });
  };

  const complexity = useMemo(
    () => analyzeDocComplexityForMdLock({ docContent: content, docSettings: settings }),
    [content, settings]
  );

  const mergedMarkdown = useMemo(() => {
    let md = applyMailMergeToMarkdown(content, mailMerge);
    if (
      citations.autoAppendBibliography &&
      citations.items.length > 0 &&
      (Boolean(settings.citations) || /\([A-Za-z][^)]*\d{4}\)|\[\d+\]/.test(md)) &&
      !/##\s+(Daftar Pustaka|References)/i.test(md)
    ) {
      md = `${md.trim()}\n\n${buildFormattedBibliographyMarkdown(
        citations.items,
        citations.style,
        lang
      )}`;
    }
    return md;
  }, [citations, content, lang, mailMerge, settings.citations]);

  const pages = useMemo(() => {
    const hasPaginationActive =
      pageLayout.pageNumberPosition !== 'none' ||
      coverPage.enabled ||
      Boolean(pageLayout.headerText.trim()) ||
      Boolean(pageLayout.footerText.trim()) ||
      /<!--\s*pagebreak\s*-->|^===$/im.test(mergedMarkdown);

    if (!hasPaginationActive) {
      return [mergedMarkdown];
    }
    return paginateDocumentMarkdown(mergedMarkdown, 42);
  }, [
    coverPage.enabled,
    mergedMarkdown,
    pageLayout.footerText,
    pageLayout.headerText,
    pageLayout.pageNumberPosition,
  ]);

  const renderedFullHtml = useMemo(() => markdownToSafeHtml(mergedMarkdown), [mergedMarkdown]);
  const words = useMemo(() => countWords(content), [content]);
  const chars = useMemo(() => countCharacters(content), [content]);

  const syncCleanDomNow = (commitImmediately = true) => {
    const root = cleanEditableRef.current;
    if (!root) return '';
    isCleanLocalInputRef.current = true;
    const md = cleanDomElementToMarkdown(root, {
      preserveLiteralParagraphPrefixes: !autoMarkdownTagging,
    });
    lastCleanDomMarkdownRef.current = md;
    setCleanHasDomContent(
      Boolean(
        md.trim() ||
          (root.textContent || '').replace(/\u200B/g, '').trim() ||
          root.querySelector('img, figure, table, hr')
      )
    );
    if (commitImmediately) {
      applyProgrammaticEdit(md);
    } else {
      handleBufferedChange(md);
    }
    return md;
  };

  const applyCleanInlineOrBlockFormat = (
    kind:
      | 'h1'
      | 'h2'
      | 'bold'
      | 'italic'
      | 'underline'
      | 'strike'
      | 'doubleStrike'
      | 'ul'
      | 'ol'
      | 'bulletStyle'
      | 'numberStyle'
      | 'blockquote'
      | 'code'
      | 'highlight'
      | 'color'
      | 'fontSize'
      | 'fontFamily'
      | 'align'
      | 'indent'
      | 'case',
    arg?: string | number
  ): boolean => {
    const root = cleanEditableRef.current;
    if (!root || typeof window === 'undefined') return false;
    root.focus();

    const sel = window.getSelection();
    // Restore saved selection range if clicking a toolbar dropdown/popover stole focus or collapsed selection
    if (sel) {
      const currentInRoot =
        sel.rangeCount > 0 && root.contains(sel.getRangeAt(0).commonAncestorContainer);
      const savedRange = savedSelectionRangeRef.current;
      if (
        savedRange &&
        root.contains(savedRange.commonAncestorContainer) &&
        (!currentInRoot || (sel.isCollapsed && !savedRange.collapsed))
      ) {
        try {
          sel.removeAllRanges();
          sel.addRange(savedRange.cloneRange());
        } catch {
          // ignore range restoration errors
        }
      }
    }

    const hasSelectionInside = Boolean(
      sel &&
        sel.rangeCount > 0 &&
        root.contains(sel.getRangeAt(0).commonAncestorContainer)
    );

    const wrapRangeWithElement = (
      tagName: string,
      attrs: Record<string, string>,
      fallbackText: string,
      keepSelected = false
    ): HTMLElement | null => {
      if (!sel) return null;
      let range: Range;
      if (hasSelectionInside && sel.rangeCount > 0) {
        range = sel.getRangeAt(0);
      } else {
        range = document.createRange();
        range.selectNodeContents(root);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      }

      const dedupeAttr = Object.keys(attrs).find((k) =>
        ['data-vz-color', 'data-vz-fontsize', 'data-vz-font', 'data-vz-highlight', 'data-vz-double-strike'].includes(k)
      );

      if (dedupeAttr && !range.collapsed) {
        const anc =
          range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
            ? (range.commonAncestorContainer as HTMLElement)
            : range.commonAncestorContainer.parentElement;
        const existing = anc?.closest(`[${dedupeAttr}]`) as HTMLElement | null;
        if (
          existing &&
          root.contains(existing) &&
          range.toString().trim() &&
          range.toString().trim() === (existing.textContent || '').trim()
        ) {
          Object.entries(attrs).forEach(([k, v]) => existing.setAttribute(k, v));
          const nextRange = document.createRange();
          if (keepSelected) {
            nextRange.selectNodeContents(existing);
          } else {
            nextRange.setStartAfter(existing);
            nextRange.collapse(true);
          }
          sel.removeAllRanges();
          sel.addRange(nextRange);
          savedSelectionRangeRef.current = nextRange.cloneRange();
          return existing;
        }
      }

      const el = document.createElement(tagName);
      Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
      if (!range.collapsed) {
        const extracted = range.extractContents();
        if (extracted.querySelector('figure')) {
          range.insertNode(extracted);
          return null;
        }
        if (dedupeAttr) {
          Array.from(extracted.querySelectorAll(`[${dedupeAttr}]`)).forEach((dup) => {
            const p = dup.parentNode;
            if (!p) return;
            while (dup.firstChild) p.insertBefore(dup.firstChild, dup);
            p.removeChild(dup);
          });
        }
        el.appendChild(extracted);
      } else if (fallbackText) {
        el.textContent = fallbackText;
      } else {
        return null;
      }
      range.insertNode(el);
      const nextRange = document.createRange();
      if (keepSelected) {
        nextRange.selectNodeContents(el);
      } else {
        nextRange.setStartAfter(el);
        nextRange.collapse(true);
      }
      sel.removeAllRanges();
      sel.addRange(nextRange);
      savedSelectionRangeRef.current = nextRange.cloneRange();
      return el;
    };

    if (kind === 'bold') {
      if (hasSelectionInside && sel && !sel.isCollapsed) {
        document.execCommand('bold');
      } else {
        wrapRangeWithElement('strong', {}, lang === 'id' ? 'teks tebal' : 'bold text');
      }
      syncCleanDomNow(true);
      return true;
    }
    if (kind === 'italic') {
      if (hasSelectionInside && sel && !sel.isCollapsed) {
        document.execCommand('italic');
      } else {
        wrapRangeWithElement('em', {}, lang === 'id' ? 'teks miring' : 'italic text');
      }
      syncCleanDomNow(true);
      return true;
    }
    if (kind === 'underline') {
      if (hasSelectionInside && sel && !sel.isCollapsed) {
        document.execCommand('underline');
      } else {
        wrapRangeWithElement('u', {}, lang === 'id' ? 'garis bawah' : 'underlined');
      }
      syncCleanDomNow(true);
      return true;
    }
    if (kind === 'strike') {
      if (hasSelectionInside && sel && !sel.isCollapsed) {
        document.execCommand('strikeThrough');
      } else {
        wrapRangeWithElement('del', {}, lang === 'id' ? 'coret' : 'strikethrough');
      }
      syncCleanDomNow(true);
      return true;
    }
    if (kind === 'doubleStrike') {
      wrapRangeWithElement(
        'span',
        { 'data-vz-double-strike': 'true', style: 'text-decoration:line-through double' },
        lang === 'id' ? 'coret ganda' : 'double strike'
      );
      syncCleanDomNow(true);
      return true;
    }
    if (kind === 'code') {
      wrapRangeWithElement('code', {}, lang === 'id' ? 'kode' : 'code');
      syncCleanDomNow(true);
      return true;
    }
    if (kind === 'highlight') {
      const safeHex = typeof arg === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(arg) ? arg : '#fef08a';
      // 1. If user is re-coloring an existing <mark> or active selection inside a <mark>, update its background in place!
      if (
        lastHighlightMarkRef.current &&
        root.contains(lastHighlightMarkRef.current) &&
        (!hasSelectionInside ||
          (sel &&
            sel.rangeCount > 0 &&
            lastHighlightMarkRef.current.contains(sel.getRangeAt(0).commonAncestorContainer)))
      ) {
        const markEl = lastHighlightMarkRef.current;
        markEl.setAttribute('data-vz-highlight', safeHex);
        markEl.style.background = safeHex;
        syncCleanDomNow(true);
        return true;
      }
      // 2. If user has non-empty selected text, wrap it in <mark> and keep it tracked so changing swatch colors updates it without inserting "sorotan"!
      if (hasSelectionInside && sel && !sel.isCollapsed) {
        const created = wrapRangeWithElement(
          'mark',
          {
            'data-vz-highlight': safeHex,
            style: `background:${safeHex};padding:0 3px;border-radius:3px`,
          },
          '',
          true
        );
        if (created) {
          lastHighlightMarkRef.current = created;
        }
        syncCleanDomNow(true);
        return true;
      }
      // 3. If cursor is inside an existing <mark>, update that <mark>
      if (hasSelectionInside && sel && sel.rangeCount > 0) {
        const anchorEl =
          sel.anchorNode?.nodeType === Node.ELEMENT_NODE
            ? (sel.anchorNode as HTMLElement)
            : sel.anchorNode?.parentElement;
        const parentMark = anchorEl?.closest('mark') as HTMLElement | null;
        if (parentMark && root.contains(parentMark)) {
          parentMark.setAttribute('data-vz-highlight', safeHex);
          parentMark.style.background = safeHex;
          lastHighlightMarkRef.current = parentMark;
          syncCleanDomNow(true);
          return true;
        }
      }
      // Never insert dummy "sorotan" + newline when no text is selected
      return true;
    }
    if (kind === 'color') {
      const safeHex = typeof arg === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(arg) ? arg : '#0f172a';
      if (hasSelectionInside && sel && !sel.isCollapsed) {
        wrapRangeWithElement('span', { 'data-vz-color': safeHex, style: `color:${safeHex}` }, '', true);
        syncCleanDomNow(true);
        return true;
      }
      return false;
    }
    if (kind === 'fontSize') {
      const pt = Math.max(8, Math.min(72, Number(arg) || 12));
      if (hasSelectionInside && sel && !sel.isCollapsed) {
        wrapRangeWithElement('span', { 'data-vz-fontsize': String(pt), style: `font-size:${pt}pt` }, '', true);
        syncCleanDomNow(true);
        return true;
      }
      return false;
    }
    if (kind === 'fontFamily') {
      const fontId = String(arg || 'sans').trim();
      if (hasSelectionInside && sel && !sel.isCollapsed) {
        const fontCss = resolveFontFamilyCss(fontId);
        wrapRangeWithElement(
          'span',
          { 'data-vz-font': fontId, style: `font-family:${fontCss}` },
          '',
          true
        );
        syncCleanDomNow(true);
        return true;
      }
      return false;
    }
    if (kind === 'align') {
      const alignVal = (String(arg || 'left') as 'left' | 'center' | 'right' | 'justify');
      if (hasSelectionInside && sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const block = (
          range.startContainer.nodeType === Node.ELEMENT_NODE
            ? (range.startContainer as HTMLElement)
            : range.startContainer.parentElement
        )?.closest('p, div, h1, h2, h3, h4, blockquote, li') as HTMLElement | null;
        if (block && block !== root && root.contains(block)) {
          block.setAttribute('data-vz-align', alignVal);
          block.style.textAlign = alignVal;
          syncCleanDomNow(true);
          return true;
        }
      }
      updatePageLayout({ textAlign: alignVal });
      return true;
    }
    if (kind === 'indent') {
      const delta = Number(arg) || 1;
      if (hasSelectionInside && sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const block = (
          range.startContainer.nodeType === Node.ELEMENT_NODE
            ? (range.startContainer as HTMLElement)
            : range.startContainer.parentElement
        )?.closest('p, div, h1, h2, h3, h4, blockquote, li') as HTMLElement | null;
        if (block && block !== root && root.contains(block)) {
          const cur = Number(block.getAttribute('data-vz-indent') || 0);
          const next = Math.max(0, Math.min(8, cur + delta));
          if (next > 0) {
            block.setAttribute('data-vz-indent', String(next));
            block.style.marginLeft = `${next * 24}px`;
          } else {
            block.removeAttribute('data-vz-indent');
            block.style.marginLeft = '';
          }
          syncCleanDomNow(true);
          return true;
        }
      }
      return false;
    }
    if (kind === 'case') {
      const modeVal = String(arg || 'upper') as 'lower' | 'upper' | 'title' | 'toggle' | 'sentence';
      if (hasSelectionInside && sel && !sel.isCollapsed && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const rawText = range.toString();
        const transformed = transformTextCase(rawText, modeVal);
        range.deleteContents();
        const textNode = document.createTextNode(transformed);
        range.insertNode(textNode);
        const nextRange = document.createRange();
        nextRange.selectNodeContents(textNode);
        sel.removeAllRanges();
        sel.addRange(nextRange);
        savedSelectionRangeRef.current = nextRange.cloneRange();
        syncCleanDomNow(true);
        return true;
      }
      return false;
    }
    if (kind === 'ul' || kind === 'bulletStyle') {
      const bStyle = (typeof arg === 'string' ? arg : 'disc') as DocBulletStyle;
      const markerMap: Record<DocBulletStyle, string> = {
        disc: 'disc',
        square: 'square',
        arrow: "'→  '",
        triangle: "'▸  '",
        check: "'✓  '",
        diamond: "'◆  '",
      };
      if (hasSelectionInside && sel && sel.rangeCount > 0) {
        const anchorEl =
          sel.anchorNode?.nodeType === Node.ELEMENT_NODE
            ? (sel.anchorNode as HTMLElement)
            : sel.anchorNode?.parentElement;
        let ul = anchorEl?.closest('ul') as HTMLUListElement | null;
        if (!ul) {
          document.execCommand('insertUnorderedList');
          const afterSel = window.getSelection();
          const afterEl =
            afterSel?.anchorNode?.nodeType === Node.ELEMENT_NODE
              ? (afterSel.anchorNode as HTMLElement)
              : afterSel?.anchorNode?.parentElement;
          ul = afterEl?.closest('ul') as HTMLUListElement | null;
        }
        if (ul && root.contains(ul)) {
          ul.setAttribute('data-vz-bullet', bStyle);
          ul.style.listStyleType = markerMap[bStyle] || 'disc';
        }
      } else {
        const ul = document.createElement('ul');
        ul.setAttribute('data-vz-bullet', bStyle);
        ul.style.listStyleType = markerMap[bStyle] || 'disc';
        const li = document.createElement('li');
        li.textContent = lang === 'id' ? 'Butir daftar' : 'List item';
        ul.appendChild(li);
        root.appendChild(ul);
      }
      syncCleanDomNow(true);
      return true;
    }
    if (kind === 'ol' || kind === 'numberStyle') {
      const nStyle = (typeof arg === 'string' ? arg : 'decimal') as DocNumberingStyle;
      if (hasSelectionInside && sel && sel.rangeCount > 0) {
        const anchorEl =
          sel.anchorNode?.nodeType === Node.ELEMENT_NODE
            ? (sel.anchorNode as HTMLElement)
            : sel.anchorNode?.parentElement;
        let ol = anchorEl?.closest('ol') as HTMLOListElement | null;
        if (!ol) {
          document.execCommand('insertOrderedList');
          const afterSel = window.getSelection();
          const afterEl =
            afterSel?.anchorNode?.nodeType === Node.ELEMENT_NODE
              ? (afterSel.anchorNode as HTMLElement)
              : afterSel?.anchorNode?.parentElement;
          ol = afterEl?.closest('ol') as HTMLOListElement | null;
        }
        if (ol && root.contains(ol)) {
          ol.setAttribute('data-vz-num', nStyle);
          ol.style.listStyleType = nStyle;
        }
      } else {
        const ol = document.createElement('ol');
        ol.setAttribute('data-vz-num', nStyle);
        ol.style.listStyleType = nStyle;
        const li = document.createElement('li');
        li.textContent = lang === 'id' ? 'Butir bernomor' : 'Numbered item';
        ol.appendChild(li);
        root.appendChild(ol);
      }
      syncCleanDomNow(true);
      return true;
    }
    if (kind === 'h1' || kind === 'h2' || kind === 'blockquote') {
      const fallbackText =
        kind === 'h1'
          ? lang === 'id'
            ? 'Judul Utama'
            : 'Main Heading'
          : kind === 'h2'
          ? lang === 'id'
            ? 'Subjudul'
            : 'Subheading'
          : lang === 'id'
          ? 'Kutipan penting'
          : 'Important quote';
      const selectedStr = hasSelectionInside && sel ? sel.toString().trim() : '';
      const blockEl = document.createElement(kind);
      blockEl.textContent = selectedStr || fallbackText;
      if (hasSelectionInside && sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const anchorBlock = (
          range.startContainer.nodeType === Node.ELEMENT_NODE
            ? (range.startContainer as HTMLElement)
            : range.startContainer.parentElement
        )?.closest('p, div, h1, h2, h3, h4, blockquote');
        if (anchorBlock && anchorBlock !== root && root.contains(anchorBlock) && !anchorBlock.querySelector('figure')) {
          anchorBlock.replaceWith(blockEl);
        } else {
          root.appendChild(blockEl);
        }
      } else {
        root.appendChild(blockEl);
      }
      const nextP = document.createElement('p');
      nextP.appendChild(document.createElement('br'));
      blockEl.insertAdjacentElement('afterend', nextP);
      if (sel) {
        const nextRange = document.createRange();
        nextRange.selectNodeContents(blockEl);
        nextRange.collapse(false);
        sel.removeAllRanges();
        sel.addRange(nextRange);
      }
      syncCleanDomNow(true);
      return true;
    }
    return false;
  };

  const insertRawHtmlIntoCleanDom = (rawHtml: string) => {
    const root = cleanEditableRef.current;
    if (!root) {
      insertSnippet(`\n${rawHtml}\n`, '', '');
      return;
    }
    root.focus();
    const wrapper = document.createElement('div');
    wrapper.innerHTML = rawHtml;
    const frag = document.createDocumentFragment();
    while (wrapper.firstChild) {
      frag.appendChild(wrapper.firstChild);
    }
    root.appendChild(frag);
    syncCleanDomNow(true);
  };

  const docsContextActionRef = useRef<
    (actionId: string, tableCell?: HTMLTableCellElement | null) => void
  >(() => {});
  docsContextActionRef.current = (actionId: string, tableCell?: HTMLTableCellElement | null) => {
    const cell = tableCell || activeTableCell;
    const table = cell?.closest('table') || null;
    const row = cell?.closest('tr') || null;

    switch (actionId) {
      case 'docs_bold':
        applyCleanInlineOrBlockFormat('bold');
        break;
      case 'docs_italic':
        applyCleanInlineOrBlockFormat('italic');
        break;
      case 'docs_underline':
        applyCleanInlineOrBlockFormat('underline');
        break;
      case 'docs_clear_format':
        if (editorMode === 'clean' && cleanEditableRef.current) {
          cleanEditableRef.current.focus();
          document.execCommand('removeFormat');
          syncCleanDomNow(true);
        }
        break;
      case 'docs_insert_table':
        if (editorMode === 'clean') {
          insertRawHtmlIntoCleanDom(
            '<table><thead><tr><th>Kolom 1</th><th>Kolom 2</th><th>Kolom 3</th></tr></thead><tbody><tr><td>Data 1</td><td>Data 2</td><td>Data 3</td></tr><tr><td>Data 4</td><td>Data 5</td><td>Data 6</td></tr></tbody></table><p><br/></p>'
          );
        } else {
          insertSnippet(
            '\n| Kolom 1 | Kolom 2 | Kolom 3 |\n| :--- | :--- | :--- |\n| Data 1 | Data 2 | Data 3 |\n',
            '',
            ''
          );
        }
        break;
      case 'docs_add_row':
        if (table && row) {
          const colCount = row.cells.length || 3;
          const tr = document.createElement('tr');
          for (let i = 0; i < colCount; i++) {
            const td = document.createElement('td');
            td.innerHTML = '&nbsp;';
            tr.appendChild(td);
          }
          row.insertAdjacentElement('afterend', tr);
          syncCleanDomNow(true);
        }
        break;
      case 'docs_add_col':
        if (table && cell) {
          const cIdx = cell.cellIndex;
          Array.from(table.rows).forEach((tr, rIdx) => {
            const el = document.createElement(rIdx === 0 ? 'th' : 'td');
            el.innerHTML = rIdx === 0 ? 'Kolom Baru' : '&nbsp;';
            const refCell = tr.cells[cIdx + 1] || null;
            tr.insertBefore(el, refCell);
          });
          syncCleanDomNow(true);
        }
        break;
      case 'docs_delete_row':
        if (table && row) {
          if (table.rows.length <= 1) {
            table.remove();
            setActiveTableCell(null);
          } else {
            row.remove();
          }
          syncCleanDomNow(true);
        }
        break;
      case 'docs_delete_col':
        if (table && cell) {
          const cIdx = cell.cellIndex;
          const maxCols = Math.max(...Array.from(table.rows).map((r) => r.cells.length));
          if (maxCols <= 1) {
            table.remove();
            setActiveTableCell(null);
          } else {
            Array.from(table.rows).forEach((tr) => {
              if (tr.cells[cIdx]) tr.deleteCell(cIdx);
            });
          }
          syncCleanDomNow(true);
        }
        break;
      case 'docs_delete_table':
        if (table) {
          table.remove();
          setActiveTableCell(null);
          syncCleanDomNow(true);
        }
        break;
      default:
        break;
    }
  };

  useEffect(() => {
    const onDocsContextAction = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{ actionId?: string; tableCell?: HTMLTableCellElement | null }>
      ).detail;
      if (detail?.actionId) {
        docsContextActionRef.current(detail.actionId, detail.tableCell);
      }
    };
    window.addEventListener('vz:docs-context-action', onDocsContextAction);
    return () => window.removeEventListener('vz:docs-context-action', onDocsContextAction);
  }, []);

  const insertSnippet = (prefix: string, suffix = '', fallback = 'Teks') => {
    const isBlockSnippet =
      prefix.startsWith('\n') ||
      prefix.startsWith('#') ||
      prefix.startsWith('> ') ||
      prefix.startsWith('- ') ||
      prefix.includes('<!-- pagebreak -->') ||
      prefix.includes('[^1]:') ||
      prefix.includes('| :---');

    if (editorMode === 'clean') {
      // Map common inline/block formatting calls directly to in-place DOM formatting so images & selection are NEVER wiped
      if (prefix === '**' && suffix === '**') {
        applyCleanInlineOrBlockFormat('bold');
        return;
      }
      if (prefix === '*' && suffix === '*') {
        applyCleanInlineOrBlockFormat('italic');
        return;
      }
      if (prefix === '<u>' && suffix === '</u>') {
        applyCleanInlineOrBlockFormat('underline');
        return;
      }
      if (prefix === '~~' && suffix === '~~') {
        applyCleanInlineOrBlockFormat('strike');
        return;
      }
      if (prefix.includes('line-through double')) {
        applyCleanInlineOrBlockFormat('doubleStrike');
        return;
      }
      if (prefix === '`' && suffix === '`') {
        applyCleanInlineOrBlockFormat('code');
        return;
      }
      if (prefix === '# ' && !suffix) {
        applyCleanInlineOrBlockFormat('h1');
        return;
      }
      if (prefix === '## ' && !suffix) {
        applyCleanInlineOrBlockFormat('h2');
        return;
      }
      if (prefix === '- ' && !suffix) {
        applyCleanInlineOrBlockFormat('ul');
        return;
      }
      if (prefix === '> ' && !suffix) {
        applyCleanInlineOrBlockFormat('blockquote');
        return;
      }

      const sel = typeof window !== 'undefined' ? window.getSelection() : null;
      const selectedText = sel && sel.toString().trim() ? sel.toString().trim() : fallback;
      let liveBase = content;
      if (cleanEditableRef.current) {
        const domMd = cleanDomElementToMarkdown(cleanEditableRef.current, {
          preserveLiteralParagraphPrefixes: !autoMarkdownTagging,
        });
        if (domMd.trim() || !content.trim()) {
          liveBase = domMd;
        }
      }
      const base = liveBase.trimEnd();
      const snippetBody = `${prefix}${selectedText}${suffix}`.trim();
      const sep = base ? '\n\n' : '';
      const next = `${base}${sep}${snippetBody}\n\n`;
      isCleanLocalInputRef.current = false;
      const normalizedNext = autoMarkdownTagging ? stripMarkdownLiteralGuards(next) : next;
      lastCleanDomMarkdownRef.current = normalizedNext;
      if (cleanEditableRef.current) {
        cleanEditableRef.current.innerHTML = normalizedNext.trim()
          ? markdownToSafeHtml(normalizedNext)
          : '';
        setCleanHasDomContent(Boolean(normalizedNext.trim()));
      }
      applyProgrammaticEdit(next);
      setCleanHydrateTick((n) => n + 1);
      return;
    }

    const el = textareaRef.current;
    if (!el) {
      const base = content.trimEnd();
      const sep = base ? (isBlockSnippet ? '\n\n' : ' ') : '';
      applyProgrammaticEdit(`${base}${sep}${prefix}${fallback}${suffix}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end) || fallback;
    if (isBlockSnippet) {
      const before = content.slice(0, start).trimEnd();
      const after = content.slice(end).trimStart();
      const cleanSnippet = `${prefix}${selected}${suffix}`.trim();
      const lead = before ? '\n\n' : '';
      const trail = after ? '\n\n' : '\n';
      const next = `${before}${lead}${cleanSnippet}${trail}${after}`;
      const cursor = before.length + lead.length + cleanSnippet.length;
      applyProgrammaticEdit(next, cursor);
      return;
    }
    const beforeRaw = content.slice(0, start);
    const afterRaw = content.slice(end);
    const needsLeadingSpace =
      beforeRaw.length > 0 && !/[\s(\[{]$/.test(beforeRaw) && !prefix.startsWith(' ');
    const leadSpace = needsLeadingSpace ? ' ' : '';
    const next = `${beforeRaw}${leadSpace}${prefix}${selected}${suffix}${afterRaw}`;
    const cursor = start + leadSpace.length + prefix.length + selected.length + suffix.length;
    applyProgrammaticEdit(next, cursor);
  };

  const handleInsertAutoToc = () => {
    let liveBase = content;
    if (editorMode === 'clean' && cleanEditableRef.current) {
      const domMd = cleanDomElementToMarkdown(cleanEditableRef.current, {
        preserveLiteralParagraphPrefixes: !autoMarkdownTagging,
      });
      if (domMd.trim() || !content.trim()) {
        liveBase = domMd;
      }
    }
    const next = upsertAutoTocInMarkdown(liveBase, lang);
    if (editorMode === 'clean' && cleanEditableRef.current) {
      isCleanLocalInputRef.current = false;
      const normalized = autoMarkdownTagging ? stripMarkdownLiteralGuards(next) : next;
      lastCleanDomMarkdownRef.current = normalized;
      cleanEditableRef.current.innerHTML = markdownToSafeHtml(normalized);
      setCleanHasDomContent(true);
      setCleanHydrateTick((n) => n + 1);
    }
    applyProgrammaticEdit(next);
    const notice = hasAutoTocBlock(liveBase)
      ? lang === 'id'
        ? 'Daftar Isi Otomatis diperbarui'
        : 'Automatic TOC updated'
      : lang === 'id'
      ? 'Daftar Isi Otomatis disisipkan ke halaman'
      : 'Automatic TOC inserted into page';
    setAutoTagNotice(notice);
    setTimeout(() => setAutoTagNotice((prev) => (prev === notice ? null : prev)), 2200);
  };

  const handleInsertManualToc = () => {
    const manualBlock = buildManualTocMarkdown(lang);
    insertSnippet(`\n${manualBlock}\n`, '', '');
    const notice =
      lang === 'id'
        ? 'Templat Daftar Isi Manual disisipkan (dapat diedit bebas)'
        : 'Editable Manual TOC template inserted';
    setAutoTagNotice(notice);
    setTimeout(() => setAutoTagNotice((prev) => (prev === notice ? null : prev)), 2200);
  };

  const insertImageMarkdownBlock = (imageMarkdown: string) => {
    const cleanImgBlock = imageMarkdown.trim();
    if (editorMode === 'clean') {
      let liveBase = content;
      if (cleanEditableRef.current) {
        const domMd = cleanDomElementToMarkdown(cleanEditableRef.current, {
          preserveLiteralParagraphPrefixes: !autoMarkdownTagging,
        });
        if (domMd.trim() || !content.trim()) {
          liveBase = domMd;
        }
      }
      const base = liveBase.trimEnd();
      const next = base ? `${base}\n\n${cleanImgBlock}\n\n` : `${cleanImgBlock}\n\n`;
      isCleanLocalInputRef.current = false;
      const normalizedNext = autoMarkdownTagging ? stripMarkdownLiteralGuards(next) : next;
      lastCleanDomMarkdownRef.current = normalizedNext;
      if (cleanEditableRef.current) {
        cleanEditableRef.current.innerHTML = markdownToSafeHtml(normalizedNext);
        setCleanHasDomContent(true);
        // Move cursor cleanly into the fresh editable <p> right below the inserted <figure>
        requestAnimationFrame(() => {
          const root = cleanEditableRef.current;
          if (!root) return;
          let lastChild = root.lastElementChild as HTMLElement | null;
          if (!lastChild || lastChild.tagName !== 'P') {
            const p = document.createElement('p');
            p.appendChild(document.createElement('br'));
            root.appendChild(p);
            lastChild = p;
          }
          root.focus();
          const sel = window.getSelection();
          if (sel) {
            const range = document.createRange();
            range.selectNodeContents(lastChild);
            range.collapse(true);
            sel.removeAllRanges();
            sel.addRange(range);
          }
        });
      }
      applyProgrammaticEdit(next);
      setCleanHydrateTick((n) => n + 1);
      return;
    }

    const el = textareaRef.current;
    if (!el) {
      const base = content.trimEnd();
      applyProgrammaticEdit(base ? `${base}\n\n${cleanImgBlock}\n\n` : `${cleanImgBlock}\n\n`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const before = content.slice(0, start).trimEnd();
    const after = content.slice(end).trimStart();
    const prefixSep = before ? '\n\n' : '';
    const suffixSep = after ? '\n\n' : '\n';
    const next = `${before}${prefixSep}${cleanImgBlock}${suffixSep}${after}`;
    const cursor = before.length + prefixSep.length + cleanImgBlock.length + suffixSep.length;
    applyProgrammaticEdit(next, cursor);
  };

  const handleUploadCompressedImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaError(null);
    setCompressingMedia(true);
    try {
      // Register & automatically compress in Shared Workspace Assets Library (/assets/$FILENAME) with SHA-256 deduplication
      try {
        const assetRes = await addWorkspaceAssetFile(file, {
          targetCodec: targetImageFormat,
          autoCompress: true,
        });
        const item = assetRes.item;
        const origBytes = item.originalSizeBytes || file.size || item.sizeBytes;
        const savingsPct =
          typeof item.compressedSavingsPercent === 'number'
            ? item.compressedSavingsPercent
            : origBytes > item.sizeBytes
            ? Math.round((1 - item.sizeBytes / origBytes) * 100)
            : 0;
        const codecLabel = item.codecLabel || item.format.toUpperCase();
        const badgeText =
          savingsPct > 0
            ? `${formatStorageBytes(origBytes)} → ${formatStorageBytes(item.sizeBytes)} ${codecLabel} (-${savingsPct}% hemat) · ${item.virtualPath}`
            : `${formatStorageBytes(item.sizeBytes)} ${codecLabel} · ${item.virtualPath}`;
        setMediaCompressionBadge(badgeText);
        const cleanAlt = item.fileName.replace(/\.[^.]+$/, '').replace(/[\]()]/g, '');
        insertImageMarkdownBlock(`![${cleanAlt} (${item.virtualPath})](${getWorkspaceAssetUrl(item)})`);
        return;
      } catch {
        // Fallback if asset library slot is full: still compress & insert inline
      }

      const compressed = await compressUploadedImageFile(file, {
        targetFormat: targetImageFormat,
        quality: 0.82,
        maxDimension: 1200,
      });
      setMediaCompressionBadge(compressed.summaryBadge);
      const cleanAlt = file.name.replace(/\.[^.]+$/, '').replace(/[\]()]/g, '');
      insertImageMarkdownBlock(
        `![${cleanAlt} (${compressed.actualFormatLabel})](${compressed.dataUrl})`
      );
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Gagal mengompresi gambar.');
    } finally {
      setCompressingMedia(false);
      e.target.value = '';
    }
  };

  const handleInsertWorkspaceAsset = (asset: WorkspaceAssetItem) => {
    const cleanAlt = asset.fileName.replace(/\.[^.]+$/, '').replace(/[\]()]/g, '');
    insertImageMarkdownBlock(`![${cleanAlt} (${asset.virtualPath})](${getWorkspaceAssetUrl(asset)})`);
    setMediaCompressionBadge(
      `Disisipkan dari Pustaka ${asset.virtualPath} (SHA256:${asset.sha256.slice(0, 8)})`
    );
  };

  const handleImportContactsToMailMerge = () => {
    if (contacts.length === 0) return;
    const importedRecipients = contacts.map((c) => ({
      Nama: c.name,
      Email: c.imyMail || c.ssoEmail,
      Instansi: c.org,
      Jabatan: c.role,
    }));
    updateMailMerge({
      enabled: true,
      recipients: importedRecipients,
      activeRecipientIndex: 0,
    });
  };

  const handleExportMd = () => {
    const cleanMd = exportCleanMarkdown(content);
    downloadTextFile(
      slugifyFilename(doc.title, 'md'),
      cleanMd,
      'text/markdown;charset=utf-8'
    );
  };

  const handleExportWordDoc = () => {
    const wordHtml = richDocToWordHtml(doc.title, renderedFullHtml, settings);
    downloadTextFile(
      slugifyFilename(doc.title, 'doc'),
      wordHtml,
      'application/msword;charset=utf-8'
    );
  };

  const formatPageNumberLabel = (pageIdx1Based: number, totalPages: number): string => {
    if (pageLayout.pageNumberPosition === 'none') return '';
    return formatDocPageNumber(pageIdx1Based, totalPages, pageLayout.pageNumberFormat, lang);
  };

  const activeFontCss = resolveFontFamilyCss(pageLayout.fontFamily || 'sans');
  const activeFontSizePt = pageLayout.fontSizePt || 12;
  const spellCheckLang: DocSpellCheckLang = pageLayout.spellCheckLang || 'id';
  const spellCheckEnabled = pageLayout.spellCheckEnabled !== false;
  const multiPageGridCols = (pageLayout.multiPageGridCols || 1) as 1 | 2 | 4 | 6 | 8;

  const spellIssues = useMemo(
    () => (spellCheckEnabled ? scanDocumentSpellCheck(content, spellCheckLang, 25) : []),
    [content, spellCheckEnabled, spellCheckLang]
  );

  const customMargins: DocCustomMarginsMm = pageLayout.customMarginsMm || {
    top: 25.4,
    bottom: 25.4,
    left: 25.4,
    right: 25.4,
    unit: 'mm',
  };

  const marginPaddingClass =
    pageLayout.margins === 'narrow'
      ? 'p-4 sm:p-6'
      : pageLayout.margins === 'wide'
      ? 'p-7 sm:p-14'
      : pageLayout.margins === 'custom'
      ? ''
      : 'p-5 sm:p-10';

  const customMarginPaddingStyle: React.CSSProperties | undefined =
    pageLayout.margins === 'custom'
      ? {
          paddingTop: `${Math.max(8, customMargins.top * 2.4)}px`,
          paddingBottom: `${Math.max(8, customMargins.bottom * 2.4)}px`,
          paddingLeft: `${Math.max(8, customMargins.left * 2.4)}px`,
          paddingRight: `${Math.max(8, customMargins.right * 2.4)}px`,
        }
      : undefined;

  const paperMaxWidthClass =
    pageLayout.orientation === 'landscape'
      ? 'max-w-5xl'
      : pageLayout.paperSize === 'legal'
      ? 'max-w-3xl'
      : 'max-w-[816px]';

  const customPaperStyle =
    pageLayout.paperSize === 'custom' && pageLayout.customWidthMm
      ? { maxWidth: `${Math.max(120, Math.min(420, pageLayout.customWidthMm)) * 3.2}px` }
      : undefined;

  const paperZoomFactor = Math.max(0.5, Math.min(2.0, (canvasZoom || 100) / 100));

  const handleSavePreferenceScope = (scope: 'document' | 'global') => {
    if (scope === 'global' && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(
          GLOBAL_DEFAULT_LAYOUT_STORAGE_KEY,
          JSON.stringify(pageLayout)
        );
      } catch {
        // ignore storage quota errors
      }
      updatePageLayout({ preferenceScope: 'global' });
      const msg =
        lang === 'id'
          ? '✓ Disimpan sebagai Standar Bawaan Akun (Global Default) untuk semua dokumen VZ Docs baru.'
          : '✓ Saved as Global Account Default for all new VZ Docs documents.';
      setPreferenceSaveBanner(msg);
    } else {
      updatePageLayout({ preferenceScope: 'document' });
      const msg =
        lang === 'id'
          ? '✓ Pengaturan disimpan khusus untuk dokumen aktif ini saja.'
          : '✓ Settings saved for this active document only.';
      setPreferenceSaveBanner(msg);
    }
    setTimeout(() => setPreferenceSaveBanner(null), 3200);
  };

  const handleFigure8HandleDrag = (
    handlePos: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w',
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const fig = selectedFigureEl;
    const img = fig?.querySelector('img') as HTMLImageElement | null;
    if (!fig || !img) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const startW = Number(fig.getAttribute('data-vz-img-w') || img.clientWidth || 420);
    const startH = Number(fig.getAttribute('data-vz-img-h') || img.clientHeight || 260);
    const startSkewX = Number(fig.getAttribute('data-vz-img-skewx') || 0);
    const startSkewY = Number(fig.getAttribute('data-vz-img-skewy') || 0);
    const rawDistort = fig.getAttribute('data-vz-img-distort') || '0,0,100,0,100,100,0,100';
    const startDistort =
      rawDistort.split(',').map(Number).length === 8
        ? rawDistort.split(',').map(Number)
        : [0, 0, 100, 0, 100, 100, 0, 100];

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;

      // Mode 2: Skew / Trapezoid / Parallelogram
      if (imageTransformMode === 'skew_trapezoid') {
        const nextSkewX = Math.max(-40, Math.min(40, Math.round(startSkewX + dx * 0.15)));
        const nextSkewY = Math.max(-40, Math.min(40, Math.round(startSkewY + dy * 0.15)));
        fig.setAttribute('data-vz-img-skewx', String(nextSkewX));
        fig.setAttribute('data-vz-img-skewy', String(nextSkewY));
        img.style.transform = `skew(${nextSkewX}deg, ${nextSkewY}deg)`;
        return;
      }

      // Mode 3: Free Corner Distortion when dragging corner handles (nw, ne, se, sw)
      if (
        imageTransformMode === 'free_corner' &&
        (handlePos === 'nw' || handlePos === 'ne' || handlePos === 'se' || handlePos === 'sw')
      ) {
        const next = [...startDistort];
        const pctDx = Math.round((dx / Math.max(120, startW)) * 100);
        const pctDy = Math.round((dy / Math.max(120, startH)) * 100);
        const cornerIdx =
          handlePos === 'nw' ? 0 : handlePos === 'ne' ? 2 : handlePos === 'se' ? 4 : 6;
        next[cornerIdx] = Math.max(0, Math.min(100, startDistort[cornerIdx] + pctDx));
        next[cornerIdx + 1] = Math.max(0, Math.min(100, startDistort[cornerIdx + 1] + pctDy));
        fig.setAttribute('data-vz-img-distort', next.join(','));
        img.style.clipPath = `polygon(${next[0]}% ${next[1]}%, ${next[2]}% ${next[3]}%, ${next[4]}% ${next[5]}%, ${next[6]}% ${next[7]}%)`;
        return;
      }

      // Mode 1: Normal 8-Handle Resize
      let nextW = startW;
      let nextH = startH;
      if (handlePos.includes('e')) nextW = Math.max(80, Math.min(760, startW + dx));
      if (handlePos.includes('w')) nextW = Math.max(80, Math.min(760, startW - dx));
      if (handlePos.includes('s')) nextH = Math.max(60, Math.min(760, startH + dy));
      if (handlePos.includes('n')) nextH = Math.max(60, Math.min(760, startH - dy));

      fig.setAttribute('data-vz-img-w', String(Math.round(nextW)));
      fig.setAttribute('data-vz-img-h', String(Math.round(nextH)));
      img.style.width = `${Math.round(nextW)}px`;
      img.style.height = `${Math.round(nextH)}px`;
      img.style.objectFit = 'cover';
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      syncCleanDomNow(true);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-3rem)] sm:h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden">
      {/* Categorized Office / Google Docs Ribbon Tabs */}
      <div
        data-testid="docs-ribbon-header"
        data-ribbon-collapsed={ribbonCollapsed ? 'true' : 'false'}
        className="px-2 sm:px-6 pt-1 sm:pt-1.5 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] flex flex-col md:flex-row md:flex-wrap md:items-center md:justify-between gap-1.5 md:gap-2 shrink-0 no-print"
      >
        <div className="flex items-center justify-between gap-1.5 min-w-0 w-full md:w-auto">
          <div
            role="tablist"
            aria-label={lang === 'id' ? 'Tab pita alat VZ Docs' : 'VZ Docs ribbon tabs'}
            className="flex flex-nowrap md:flex-wrap items-center gap-1 overflow-x-auto no-scrollbar min-w-0 flex-1"
          >
            {(
              [
                { id: 'home', idLabel: 'Beranda', enLabel: 'Home', hideInFixedMd: false },
                { id: 'insert', idLabel: 'Sisipkan', enLabel: 'Insert', hideInFixedMd: false },
                { id: 'layout', idLabel: 'Tata Letak', enLabel: 'Page Layout', hideInFixedMd: true },
                { id: 'references', idLabel: 'Referensi', enLabel: 'References', hideInFixedMd: false },
                { id: 'mailings', idLabel: 'Surat Massal', enLabel: 'Mailings', hideInFixedMd: true },
                { id: 'export', idLabel: 'Ekspor & Cetak', enLabel: 'Export & Print', hideInFixedMd: false },
                { id: 'preferences', idLabel: 'Preferensi', enLabel: 'Preferences', hideInFixedMd: false },
                { id: 'help', idLabel: 'Bantuan', enLabel: 'Help & Guide', hideInFixedMd: false },
              ] as const
            )
              .filter((tabItem) => !(isFixedMd && tabItem.hideInFixedMd))
              .map((tabItem) => {
                const isActive = activeRibbonTab === tabItem.id && !ribbonCollapsed;
                return (
                  <button
                    key={tabItem.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-expanded={isActive}
                    data-testid={`docs-ribbon-tab-${tabItem.id}`}
                    onClick={() => {
                      if (!ribbonCollapsed && activeRibbonTab === tabItem.id) {
                        setRibbonCollapsed(true);
                        updatePageLayout({ ribbonCollapsed: true });
                        return;
                      }
                      setActiveRibbonTab(tabItem.id);
                      if (ribbonCollapsed) {
                        setRibbonCollapsed(false);
                        updatePageLayout({ ribbonCollapsed: false });
                      }
                    }}
                    className={`px-2.5 sm:px-3 py-1 sm:py-1.5 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-blue-50/40 dark:bg-blue-500/10'
                        : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {lang === 'id' ? tabItem.idLabel : tabItem.enLabel}
                  </button>
                );
              })}
          </div>

          {/* Always-visible pinned Collapse/Expand Ribbon Toggle (never scrolled off-screen on mobile) */}
          <button
            type="button"
            data-testid="docs-collapse-ribbon-btn"
            aria-expanded={!ribbonCollapsed}
            onClick={() => {
              const next = !ribbonCollapsed;
              setRibbonCollapsed(next);
              updatePageLayout({ ribbonCollapsed: next });
            }}
            title={
              ribbonCollapsed
                ? lang === 'id'
                  ? 'Tampilkan Pita Alat (Expand Ribbon)'
                  : 'Expand Ribbon'
                : lang === 'id'
                ? 'Sembunyikan Pita Alat (atau klik ulang tab aktif)'
                : 'Collapse Ribbon (or click active tab again)'
            }
            className="mb-1 inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-[#262B38] bg-slate-50 dark:bg-[#181C26] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap shrink-0"
          >
            {ribbonCollapsed ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Buka' : 'Show'}</span>
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Tutup' : 'Hide'}</span>
              </>
            )}
          </button>
        </div>

        <div className={`${ribbonCollapsed ? 'hidden md:flex' : 'flex'} flex-nowrap md:flex-wrap items-center gap-2 pb-1 sm:pb-1.5 overflow-x-auto no-scrollbar shrink-0`}>
          {/* Document Profile Selector (a. Flexi 3-Mode, b. Fixed .md, c. Fixed Complex) */}
          <select
            aria-label={lang === 'id' ? 'Profil Dokumen VZ Docs' : 'VZ Docs Document Profile'}
            data-testid="docs-profile-mode-select"
            value={docProfile}
            onChange={(e) => {
              const nextProfile = e.target.value as DocProfileMode;
              let baseContent = content;
              if (editorMode === 'clean' && cleanEditableRef.current) {
                const domMd = cleanDomElementToMarkdown(cleanEditableRef.current, {
                  preserveLiteralParagraphPrefixes: nextProfile === 'fixed_complex',
                });
                if (domMd.trim() || !content.trim()) {
                  baseContent = domMd;
                }
              }
              if (nextProfile === 'fixed_complex') {
                updatePageLayout({
                  docProfile: 'fixed_complex',
                  editorMode: 'clean',
                  autoMarkdownTagging: false,
                });
                setCleanHydrateTick((n) => n + 1);
              } else if (nextProfile === 'fixed_md') {
                const unguarded = stripMarkdownLiteralGuards(baseContent);
                if (unguarded !== content) {
                  lastCleanDomMarkdownRef.current = unguarded;
                  applyProgrammaticEdit(unguarded);
                }
                updateSettings({
                  pageLayout: {
                    ...pageLayout,
                    docProfile: 'fixed_md',
                    editorMode: 'markdown',
                    autoMarkdownTagging: true,
                    pageNumberPosition: 'none',
                  },
                });
                setMode('split');
              } else {
                const unguarded = stripMarkdownLiteralGuards(baseContent);
                if (unguarded !== content) {
                  lastCleanDomMarkdownRef.current = unguarded;
                  applyProgrammaticEdit(unguarded);
                }
                updatePageLayout({
                  docProfile: 'flexi',
                  autoMarkdownTagging: true,
                });
                setCleanHydrateTick((n) => n + 1);
              }
            }}
            className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#1C202B] border border-slate-200 dark:border-[#232732] text-[11px] font-semibold text-slate-800 dark:text-slate-200"
          >
            <option value="flexi">
              {lang === 'id' ? 'Profil: Flexi (3 Mode)' : 'Profile: Flexi (3 Modes)'}
            </option>
            <option value="fixed_md">
              {lang === 'id' ? 'Profil: Fixed Simplified (.md)' : 'Profile: Fixed Simplified (.md)'}
            </option>
            <option value="fixed_complex">
              {lang === 'id' ? 'Profil: Fixed Complex (Non-.md)' : 'Profile: Fixed Complex (Non-.md)'}
            </option>
          </select>

          {/* 3-Mode Toolbar Switcher for Flexi, or Profile-Specific Switcher */}
          {docProfile === 'flexi' && (
            <div
              data-testid="docs-flexi-3mode-switcher"
              className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B] text-[11px] font-semibold"
            >
              <button
                type="button"
                data-testid="docs-mode-clean-automd"
                onClick={() => switchEditorMode('clean', true)}
                title={
                  lang === 'id'
                    ? 'Kertas Bersih dengan Auto-Tagging Markdown (# jadi Heading, - jadi List, **teks** jadi Bold)'
                    : 'Clean Paper with Live Markdown Auto-Tagging (# to Heading, - to List)'
                }
                className={`px-2 py-1 rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                  editorMode === 'clean' && autoMarkdownTagging
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {lang === 'id' ? 'Kertas Auto-.md' : 'Auto-.md Paper'}
              </button>
              <button
                type="button"
                data-testid="docs-mode-clean-strict"
                onClick={() => switchEditorMode('clean', false)}
                title={
                  lang === 'id'
                    ? 'Kertas Bersih Murni tanpa auto-tagging Markdown (simbol # dan * tertulis apa adanya)'
                    : 'Pure Clean Paper without Markdown auto-tagging (# and * stay literal)'
                }
                className={`px-2 py-1 rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                  editorMode === 'clean' && !autoMarkdownTagging
                    ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {lang === 'id' ? 'Kertas Murni' : 'Pure Paper'}
              </button>
              <button
                type="button"
                data-testid="docs-mode-raw-markdown"
                onClick={() => switchEditorMode('markdown', true)}
                className={`px-2 py-1 rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                  editorMode === 'markdown'
                    ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {lang === 'id' ? 'Kode .md' : 'Raw .md'}
              </button>
            </div>
          )}

          {docProfile === 'fixed_md' && (
            <div className="inline-flex items-center p-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-[11px] font-semibold">
              <button
                type="button"
                data-testid="docs-fixed-md-2view-btn"
                onClick={() => {
                  switchEditorMode('markdown', true);
                  setMode('split');
                }}
                className={`px-2 py-1 rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                  editorMode === 'markdown'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-indigo-700 dark:text-indigo-300'
                }`}
              >
                {lang === 'id' ? '2-View (Kode .md + Hasil)' : '2-View (Code .md + Preview)'}
              </button>
              <button
                type="button"
                data-testid="docs-fixed-md-clean-btn"
                onClick={() => switchEditorMode('clean', true)}
                className={`px-2 py-1 rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                  editorMode === 'clean'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-indigo-700 dark:text-indigo-300'
                }`}
              >
                {lang === 'id' ? 'Kertas Auto-.md' : 'Auto-.md Paper'}
              </button>
            </div>
          )}

          {docProfile === 'fixed_complex' && (
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-mono whitespace-nowrap">
              {lang === 'id' ? 'Kertas Kompleks (Auto-.md Nonaktif)' : 'Complex Paper (Auto-.md Off)'}
            </span>
          )}

          {/* Preview & Split buttons ONLY in Markdown mode */}
          {editorMode === 'markdown' && (
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B] shrink-0">
              {(
                [
                  { id: 'write', label: t.writeMode, icon: PenLine },
                  { id: 'split', label: t.splitMode, icon: Columns },
                  { id: 'preview', label: t.previewMode, icon: Eye },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMode(id)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    mode === id
                      ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              ))}
            </div>
          )}

          <div className="hidden xl:flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            <span>{words} {t.words}</span>
            <span>·</span>
            <span>{chars} {t.chars}</span>
          </div>

          <button
            type="button"
            data-testid="docs-toolbar-save-md-btn"
            onClick={handleExportMd}
            title={
              lang === 'id'
                ? 'Simpan sebagai berkas Markdown (.md) bersih'
                : 'Save as clean Markdown (.md)'
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50/80 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Simpan .md' : 'Save .md'}</span>
          </button>

          <PrintExportButtons
            doc={{ ...doc, docContent: content }}
            lang={lang}
            onOpenPrintPreview={onOpenPrintPreview}
          />
        </div>
      </div>

      {/* Active Ribbon Tab Controls (Hidden when ribbonCollapsed is true) */}
      {!ribbonCollapsed && (
        <div className="px-3 sm:px-6 py-2 bg-[#FAFAFA] dark:bg-[#0E1117] border-b border-slate-200 dark:border-[#232732] text-xs max-h-[38vh] overflow-y-auto md:max-h-none md:overflow-visible shrink-0 no-print">
          {activeRibbonTab === 'home' && (
            <div className="space-y-2">
              {isFixedMd && (
                <div
                  data-testid="docs-fixed-md-profile-banner"
                  className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800/60 text-[11px] text-indigo-800 dark:text-indigo-200"
                >
                  <Info className="w-3.5 h-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                  <span>
                    {lang === 'id'
                      ? 'Profil Fixed Simplified (.md) aktif — fitur tata letak & gaya non-Markdown (font, warna, garis bawah, coret ganda, sampul, surat massal) disembunyikan agar sintaks .md tetap bersih.'
                      : 'Fixed Simplified (.md) profile active — non-Markdown styling & layout controls are hidden to keep pure .md clean.'}
                  </span>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-1.5">
                {!isFixedMd && (
                  <>
                    {/* Font Family (Applies to selected text range if highlighted, or document base font) */}
                    <select
                      aria-label="Jenis Font"
                      data-testid="docs-font-family-select"
                      value={pageLayout.fontFamily || 'sans'}
                      onChange={(e) => {
                        const nextFont = e.target.value;
                        if (
                          editorMode === 'clean' &&
                          applyCleanInlineOrBlockFormat('fontFamily', nextFont)
                        ) {
                          return;
                        }
                        updatePageLayout({ fontFamily: nextFont });
                      }}
                      className="px-2 py-1 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs max-w-[148px]"
                    >
                      <optgroup label="Font Bawaan (18 Font)">
                        {BUILTIN_DESK_FONTS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </optgroup>
                      {customFonts.length > 0 && (
                        <optgroup label="Font Kustom Saya">
                          {customFonts.map((f) => (
                            <option key={f.id} value={f.familyName}>
                              {f.familyName} (.{f.format})
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>

                    <button
                      type="button"
                      data-testid="docs-open-fonts-manager-btn"
                      onClick={() => {
                        setAssetsFontsInitialTab('fonts');
                        setAssetsFontsModalOpen(true);
                      }}
                      title={
                        lang === 'id'
                          ? 'Kelola & Jelajahi Koleksi Font Kustom (/fonts) serta Aset (/assets)'
                          : 'Browse & Manage Custom Fonts (/fonts) and Assets (/assets)'
                      }
                      className="px-2 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold hover:bg-indigo-100 whitespace-nowrap cursor-pointer"
                    >
                      {lang === 'id' ? '+ Font / Aset' : '+ Fonts / Assets'}
                    </button>

                    {/* Font Size (applies to selected text in Clean Paper, or document base size) */}
                    <select
                      aria-label="Ukuran Font"
                      value={activeFontSizePt}
                      onChange={(e) => {
                        const nextPt = Number(e.target.value);
                        if (editorMode === 'clean' && applyCleanInlineOrBlockFormat('fontSize', nextPt)) {
                          return;
                        }
                        updatePageLayout({ fontSizePt: nextPt });
                      }}
                      className="px-2 py-1 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono"
                    >
                      {[8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 36, 48].map((pt) => (
                        <option key={pt} value={pt}>
                          {pt}pt
                        </option>
                      ))}
                    </select>

                    <div className="h-4 w-px bg-slate-200 dark:bg-[#232732] mx-0.5" />
                  </>
                )}

                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertSnippet('# ', '', 'Judul Utama')} title="Heading 1" className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"><Heading1 className="w-3.5 h-3.5" /></button>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertSnippet('## ', '', 'Subjudul')} title="Heading 2" className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"><Heading2 className="w-3.5 h-3.5" /></button>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertSnippet('**', '**', 'teks tebal')} title="Tebal (Bold)" className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"><Bold className="w-3.5 h-3.5" /></button>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertSnippet('*', '*', 'teks miring')} title="Miring (Italic)" className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"><Italic className="w-3.5 h-3.5" /></button>
                {!isFixedMd && (
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertSnippet('<u>', '</u>', 'garis bawah')} title="Garis Bawah (Underline)" className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"><Underline className="w-3.5 h-3.5" /></button>
                )}
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertSnippet('~~', '~~', 'coret')} title="Coret (Strikethrough)" className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"><Strikethrough className="w-3.5 h-3.5" /></button>
                {!isFixedMd && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertSnippet('<span style="text-decoration:line-through double">', '</span>', 'coret ganda')}
                    title={lang === 'id' ? 'Coret Ganda (Double Strikethrough)' : 'Double Strikethrough'}
                    className="px-1.5 py-1 rounded-md text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer line-through decoration-double"
                  >
                    S═
                  </button>
                )}

                {!isFixedMd && (
                  <>
                    {/* Text Case Transformation (Kapitalisasi: lowercase, UPPERCASE, Title Case, tOGGLE cASE, Sentence case) */}
                    <select
                      aria-label={lang === 'id' ? 'Kapitalisasi Teks' : 'Text Case'}
                      data-testid="docs-text-case-select"
                      defaultValue=""
                      onChange={(e) => {
                        const val = e.target.value as
                          | 'lower'
                          | 'upper'
                          | 'title'
                          | 'toggle'
                          | 'sentence';
                        if (!val) return;
                        if (editorMode === 'clean') {
                          applyCleanInlineOrBlockFormat('case', val);
                        } else if (textareaRef.current) {
                          const ta = textareaRef.current;
                          const s = ta.selectionStart;
                          const end = ta.selectionEnd;
                          if (end > s) {
                            const next =
                              content.slice(0, s) +
                              transformTextCase(content.slice(s, end), val) +
                              content.slice(end);
                            applyProgrammaticEdit(next, end);
                          }
                        }
                        e.target.value = '';
                      }}
                      className="px-1.5 py-1 rounded-md bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-[11px] font-semibold cursor-pointer"
                    >
                      <option value="">Aa</option>
                      <option value="lower">huruf kecil semua (lowercase)</option>
                      <option value="upper">HURUF BESAR SEMUA (UPPERCASE)</option>
                      <option value="title">Kapital Setiap Kata (Title Case)</option>
                      <option value="sentence">Kapital awal kalimat (Sentence case)</option>
                      <option value="toggle">kEBALIKAN kAPITAL (tOGGLE cASE)</option>
                    </select>

                    {/* Text Alignment (Left, Center, Right, Justify) & Manual Indent */}
                    <div className="h-4 w-px bg-slate-200 dark:bg-[#232732] mx-0.5" />
                    <button
                      type="button"
                      data-testid="docs-align-left-btn"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyCleanInlineOrBlockFormat('align', 'left')}
                      title={lang === 'id' ? 'Rata Kiri' : 'Align Left'}
                      className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"
                    >
                      <AlignLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      data-testid="docs-align-center-btn"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyCleanInlineOrBlockFormat('align', 'center')}
                      title={lang === 'id' ? 'Rata Tengah' : 'Align Center'}
                      className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"
                    >
                      <AlignCenter className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      data-testid="docs-align-right-btn"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyCleanInlineOrBlockFormat('align', 'right')}
                      title={lang === 'id' ? 'Rata Kanan' : 'Align Right'}
                      className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"
                    >
                      <AlignRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      data-testid="docs-align-justify-btn"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyCleanInlineOrBlockFormat('align', 'justify')}
                      title={lang === 'id' ? 'Rata Kiri-Kanan (Justify)' : 'Justify'}
                      className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"
                    >
                      <AlignJustify className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyCleanInlineOrBlockFormat('indent', -1)}
                      title={lang === 'id' ? 'Kurangi Inden (Shift+Tab)' : 'Decrease Indent'}
                      className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"
                    >
                      <IndentDecrease className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyCleanInlineOrBlockFormat('indent', 1)}
                      title={lang === 'id' ? 'Tambah Inden (Tab)' : 'Increase Indent'}
                      className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"
                    >
                      <IndentIncrease className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}

                {/* Rich Bullets & Numbering Selectors */}
                <select
                  aria-label={lang === 'id' ? 'Gaya Daftar Poin (Bullets)' : 'Bullet List Style'}
                  data-testid="docs-bullet-style-select"
                  defaultValue=""
                  onChange={(e) => {
                    const bStyle = e.target.value as DocBulletStyle;
                    if (!bStyle) return;
                    if (editorMode === 'clean') {
                      applyCleanInlineOrBlockFormat('bulletStyle', bStyle);
                    } else {
                      insertSnippet('- ', '', 'Butir daftar');
                    }
                    e.target.value = '';
                  }}
                  className="px-1.5 py-1 rounded-md bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-[11px] cursor-pointer"
                >
                  <option value="">• Poin</option>
                  <option value="disc">• Bulat (Disc)</option>
                  <option value="arrow">→ Panah (Arrow)</option>
                  <option value="square">■ Kotak (Square)</option>
                  <option value="triangle">▸ Segitiga (Triangle)</option>
                  <option value="check">✓ Centang (Check)</option>
                  <option value="diamond">◆ Berlian (Diamond)</option>
                </select>

                <select
                  aria-label={lang === 'id' ? 'Gaya Daftar Bernomor (Numbering)' : 'Numbering Style'}
                  data-testid="docs-numbering-style-select"
                  defaultValue=""
                  onChange={(e) => {
                    const nStyle = e.target.value as DocNumberingStyle;
                    if (!nStyle) return;
                    if (editorMode === 'clean') {
                      applyCleanInlineOrBlockFormat('numberStyle', nStyle);
                    } else {
                      insertSnippet('1. ', '', 'Butir bernomor');
                    }
                    e.target.value = '';
                  }}
                  className="px-1.5 py-1 rounded-md bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-[11px] cursor-pointer"
                >
                  <option value="">1. Nomor</option>
                  <option value="decimal">1, 2, 3 (Angka)</option>
                  <option value="lower-alpha">a, b, c (Huruf Kecil)</option>
                  <option value="upper-alpha">A, B, C (Huruf Besar)</option>
                  <option value="lower-roman">i, ii, iii (Romawi Kecil)</option>
                  <option value="upper-roman">I, II, III (Romawi Besar)</option>
                </select>

                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertSnippet('> ', '', 'Kutipan penting')} title="Kutipan" className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"><Quote className="w-3.5 h-3.5" /></button>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertSnippet('`', '`', 'kode')} title="Kode Inline" className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"><Code className="w-3.5 h-3.5" /></button>

                {!isFixedMd && (
                  <>
                    <div className="h-4 w-px bg-slate-200 dark:bg-[#232732] mx-0.5" />

                    {/* Text Color & Highlight Color (HEX/RGB/CMYK + Eyedropper) */}
                    <ColorPickerPopover
                      label={lang === 'id' ? 'Teks' : 'Text'}
                      value={pageLayout.textColor || '#0f172a'}
                      onChange={(color) => {
                        if (editorMode === 'clean' && applyCleanInlineOrBlockFormat('color', color)) {
                          return;
                        }
                        updatePageLayout({ textColor: color });
                      }}
                      compact
                    />
                    <ColorPickerPopover
                      label={lang === 'id' ? 'Sorot' : 'Highlight'}
                      value={pageLayout.highlightColor || '#fef08a'}
                      onChange={(color) => {
                        updatePageLayout({ highlightColor: color });
                        if (editorMode === 'clean') {
                          applyCleanInlineOrBlockFormat('highlight', color);
                        } else {
                          insertSnippet(`<mark style="background:${color};padding:0 3px;border-radius:3px">`, '</mark>', 'sorotan');
                        }
                      }}
                      compact
                    />
                  </>
                )}

                <div className="h-4 w-px bg-slate-200 dark:bg-[#232732] mx-0.5" />

                <button
                  type="button"
                  data-testid="docs-toggle-toc-btn"
                  onClick={() => setShowOutline((v) => !v)}
                  aria-pressed={showOutline}
                  title={lang === 'id' ? 'Daftar Isi Dinamis (TOC)' : 'Dynamic Table of Contents (TOC)'}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                    showOutline
                      ? 'bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <ListTree className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'TOC' : 'TOC'}</span>
                  <span className="font-mono text-[10px] tabular-nums opacity-75">
                    ({headingsOutline.length})
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="docs-toggle-review-comments-btn"
                  onClick={() => setShowReviewComments((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                    showReviewComments
                      ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'id'
                      ? `Revisi (${reviewComments.length})`
                      : `Comments (${reviewComments.length})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowFindReplace((v) => !v)}
                  title={lang === 'id' ? 'Cari & Ganti' : 'Find & Replace'}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                    showFindReplace
                      ? 'bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <Replace className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Cari & Ganti' : 'Find'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTemplatesModalOpen(true)}
                  data-testid="open-templates-modal-btn"
                  className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <LayoutTemplate className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Galeri Template' : 'Templates'}</span>
                </button>
              </div>
            </div>
          )}

          {activeRibbonTab === 'insert' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {/* 20 x 20 Interactive Grid Table Picker */}
                <TableGridPickerPopover
                  lang={lang}
                  onInsertTableHtml={(tableHtml) => {
                    if (editorMode === 'clean') {
                      insertRawHtmlIntoCleanDom(tableHtml);
                    } else {
                      insertSnippet(
                        '\n| Kolom A | Kolom B | Kolom C |\n| :--- | :--- | :--- |\n| Data 1 | Data 2 | Data 3 |\n',
                        '',
                        ''
                      );
                    }
                  }}
                />
                {activeTableCell && (
                  <button
                    type="button"
                    data-testid="docs-ribbon-delete-table-btn"
                    onClick={() => {
                      const table = activeTableCell.closest('table');
                      if (table) {
                        table.remove();
                        setActiveTableCell(null);
                        syncCleanDomNow(true);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-100 font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Hapus Tabel' : 'Delete Table'}</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="docs-open-cross-app-embed-btn"
                  onClick={() => setCrossAppEmbedOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-100 font-semibold cursor-pointer"
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'id'
                      ? 'Diagram & Grafik (VZ Suite)'
                      : 'Diagrams & Charts (VZ Suite)'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => insertSnippet('\n$$\n', '\n$$\n', '\\int_{0}^{\\infty} e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 cursor-pointer"
                >
                  <Sigma className="w-3.5 h-3.5 text-indigo-600" />
                  <span>{lang === 'id' ? 'Rumus LaTeX (Math)' : 'LaTeX Math Box'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => insertSnippet('\\cite{', '}', citations.items[0]?.bibtexKey || 'yuwana2026')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>LaTeX \cite{'{key}'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => insertSnippet('[^1]\n\n[^1]: ', '', lang === 'id' ? 'Catatan kaki' : 'Footnote')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 font-mono cursor-pointer"
                >
                  fn¹ {lang === 'id' ? 'Catatan Kaki' : 'Footnote'}
                </button>
                {!isFixedMd && (
                  <>
                    <button
                      type="button"
                      onClick={() => insertSnippet('\n\n<!-- pagebreak -->\n\n', '', '')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 cursor-pointer"
                    >
                      + Page Break
                    </button>
                    <button
                      type="button"
                      data-testid="docs-insert-header-footer-btn"
                      onClick={() => {
                        setActiveRibbonTab('layout');
                        setEditingHeaderInline(true);
                        setTimeout(() => headerInputRef.current?.focus(), 60);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-100 cursor-pointer font-medium"
                    >
                      <PanelTop className="w-3.5 h-3.5" />
                      <span>{lang === 'id' ? 'Header & Footer' : 'Header & Footer'}</span>
                    </button>
                  </>
                )}
                <EmojiSymbolPicker
                  initialTab="emoji"
                  buttonLabel="Emoji"
                  onInsert={(txt) => insertSnippet(txt, '', '')}
                />
                <EmojiSymbolPicker
                  initialTab="symbol"
                  buttonLabel={lang === 'id' ? 'Simbol & ASCII' : 'Symbols & ASCII'}
                  onInsert={(txt) => insertSnippet(txt, '', '')}
                />
              </div>

              {/* R2 Compressed Media Upload Bar (10 MB -> <=450 KB) */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80 dark:border-[#232732]">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {lang === 'id'
                    ? 'Media Hemat R2 (Maks 10 MB → ≤450 KB):'
                    : 'R2 Compressed Media (Max 10 MB → ≤450 KB):'}
                </span>
                <select
                  value={targetImageFormat}
                  onChange={(e) => setTargetImageFormat(e.target.value as NextGenImageFormat)}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-[11px]"
                >
                  <option value="avif">AVIF (.avif)</option>
                  <option value="webp">WebP (.webp)</option>
                  <option value="jxl">JPEG XL (.jxl)</option>
                </select>
                <label className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{compressingMedia ? 'Mengompresi...' : lang === 'id' ? 'Unggah Gambar Baru' : 'Upload New Image'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/avif,image/jxl,image/gif"
                    onChange={handleUploadCompressedImage}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  data-testid="docs-pick-workspace-asset-btn"
                  onClick={() => {
                    setAssetsFontsInitialTab('assets');
                    setAssetsFontsModalOpen(true);
                  }}
                  className="px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'id'
                      ? 'Sisipkan dari Galeri Aset (/assets)'
                      : 'Insert from Assets Gallery (/assets)'}
                  </span>
                </button>
                {mediaCompressionBadge && (
                  <span
                    data-testid="docs-compression-badge"
                    className="inline-flex items-center gap-1.5 font-mono text-[11px] pl-2 pr-1 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30"
                  >
                    <span>✓ {mediaCompressionBadge}</span>
                    <button
                      type="button"
                      data-testid="docs-dismiss-compression-badge-btn"
                      onClick={() => setMediaCompressionBadge(null)}
                      aria-label={lang === 'id' ? 'Tutup notifikasi kompresi' : 'Dismiss compression notice'}
                      title={lang === 'id' ? 'Tutup' : 'Dismiss'}
                      className="p-0.5 rounded hover:bg-emerald-200/70 dark:hover:bg-emerald-500/30 text-emerald-700 dark:text-emerald-200 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
                {mediaError && <span className="text-rose-600">{mediaError}</span>}
              </div>
            </div>
          )}

          {activeRibbonTab === 'layout' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    {lang === 'id' ? 'Ukuran Kertas & Orientasi' : 'Paper Size & Orientation'}
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      value={pageLayout.paperSize}
                      onChange={(e) =>
                        updatePageLayout({ paperSize: e.target.value as DocPaperSize })
                      }
                      className="flex-1 px-2 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] tabular-nums"
                    >
                      {(['a4', 'f4', 'letter', 'legal', 'a3', 'a5', 'b5', 'custom'] as DocPaperSize[]).map(
                        (ps) => (
                          <option key={ps} value={ps}>
                            {formatPaperSizeOptionLabel(ps, unit, lang)}
                          </option>
                        )
                      )}
                    </select>
                    <select
                      value={pageLayout.orientation}
                      onChange={(e) =>
                        updatePageLayout({ orientation: e.target.value as DocPageOrientation })
                      }
                      className="px-2 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                    >
                      <option value="portrait">{lang === 'id' ? 'Potret' : 'Portrait'}</option>
                      <option value="landscape">{lang === 'id' ? 'Lanskap' : 'Landscape'}</option>
                    </select>
                  </div>
                  {pageLayout.paperSize === 'custom' && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
                      <input
                        type="number"
                        step={getUnitInputStep(unit)}
                        value={mmToUnit(pageLayout.customWidthMm || 210, unit)}
                        onChange={(e) =>
                          updatePageLayout({
                            customWidthMm: Math.max(100, Math.min(420, unitToMm(Number(e.target.value) || 0, unit) || 210)),
                          })
                        }
                        className="w-16 px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] font-mono tabular-nums"
                        title={`Lebar (${getUnitShortLabel(unit)})`}
                      />
                      <span>×</span>
                      <input
                        type="number"
                        step={getUnitInputStep(unit)}
                        value={mmToUnit(pageLayout.customHeightMm || 297, unit)}
                        onChange={(e) =>
                          updatePageLayout({
                            customHeightMm: Math.max(120, Math.min(594, unitToMm(Number(e.target.value) || 0, unit) || 297)),
                          })
                        }
                        className="w-16 px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] font-mono tabular-nums"
                        title={`Tinggi (${getUnitShortLabel(unit)})`}
                      />
                      <span className="font-mono text-slate-400">{getUnitShortLabel(unit)}</span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    {lang === 'id' ? 'Margin (Termasuk Custom), Kolom (1–3) & Spasi' : 'Margins (with Custom), Columns (1–3) & Spacing'}
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      data-testid="docs-margin-preset-select"
                      value={pageLayout.margins}
                      onChange={(e) =>
                        updatePageLayout({ margins: e.target.value as DocMarginPreset })
                      }
                      className="flex-1 px-2 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] tabular-nums"
                    >
                      <option value="normal">Normal ({formatLengthFromMm(20, unit)})</option>
                      <option value="narrow">Sempit ({formatLengthFromMm(12.7, unit)})</option>
                      <option value="wide">Lebar ({formatLengthFromMm(31.8, unit)})</option>
                      <option value="custom">
                        {lang === 'id'
                          ? `Mistar / Kustom (${getUnitShortLabel(unit)})`
                          : `Ruler / Custom (${getUnitShortLabel(unit)})`}
                      </option>
                    </select>
                    <select
                      data-testid="docs-columns-select"
                      value={pageLayout.columns}
                      onChange={(e) => {
                        const cols = Number(e.target.value);
                        updatePageLayout({ columns: cols === 3 ? 3 : cols === 2 ? 2 : 1 });
                      }}
                      className="px-2 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                    >
                      <option value={1}>1 Kol</option>
                      <option value={2}>2 Kol</option>
                      <option value={3}>3 Kol</option>
                    </select>
                    <select
                      value={pageLayout.lineSpacing || '1.5'}
                      onChange={(e) =>
                        updatePageLayout({
                          lineSpacing: e.target.value as '1.0' | '1.15' | '1.5' | '2.0',
                        })
                      }
                      className="px-2 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                    >
                      <option value="1.0">1.0</option>
                      <option value="1.15">1.15</option>
                      <option value="1.5">1.5</option>
                      <option value="2.0">2.0</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    {lang === 'id'
                      ? 'Nomor Halaman (6 Gaya Penomoran)'
                      : 'Page Numbers (6 Formats)'}
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      data-testid="toggle-page-numbers-select"
                      value={pageLayout.pageNumberPosition}
                      onChange={(e) =>
                        updatePageLayout({
                          pageNumberPosition: e.target.value as DocPageNumberPosition,
                        })
                      }
                      className="flex-1 px-2 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                    >
                      <option value="none">{lang === 'id' ? 'Tanpa Nomor' : 'None'}</option>
                      <option value="top-left">{lang === 'id' ? 'Kiri Atas' : 'Top Left'}</option>
                      <option value="top-center">{lang === 'id' ? 'Tengah Atas' : 'Top Center'}</option>
                      <option value="top-right">{lang === 'id' ? 'Kanan Atas' : 'Top Right'}</option>
                      <option value="bottom-left">{lang === 'id' ? 'Kiri Bawah' : 'Bottom Left'}</option>
                      <option value="bottom-center">{lang === 'id' ? 'Tengah Bawah' : 'Bottom Center'}</option>
                      <option value="bottom-right">{lang === 'id' ? 'Kanan Bawah' : 'Bottom Right'}</option>
                    </select>
                    <select
                      aria-label="Format penomoran halaman"
                      value={pageLayout.pageNumberFormat}
                      onChange={(e) =>
                        updatePageLayout({
                          pageNumberFormat: e.target.value as DocPageNumberFormat,
                        })
                      }
                      className="px-2 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                    >
                      <option value="page_x_of_y">Hal 1 dari N</option>
                      <option value="x_slash_y">1 / N</option>
                      <option value="number">1, 2, 3</option>
                      <option value="roman">i, ii, iii</option>
                      <option value="dash_x_dash">- 1 -</option>
                      <option value="alpha">A, B, C</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'id' ? 'Header, Footer & Judul Ekspor (Kosong Bawaan)' : 'Header, Footer & Export Title'}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    <input
                      ref={headerInputRef}
                      type="text"
                      aria-label={lang === 'id' ? 'Teks Header Halaman' : 'Page Header Text'}
                      data-testid="docs-header-text-input"
                      value={pageLayout.headerText}
                      onChange={(e) => updatePageLayout({ headerText: e.target.value })}
                      placeholder={lang === 'id' ? 'Teks Header...' : 'Header text...'}
                      className="flex-1 min-w-[110px] px-2 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    />
                    <input
                      type="text"
                      aria-label={lang === 'id' ? 'Teks Footer Halaman' : 'Page Footer Text'}
                      data-testid="docs-footer-text-input"
                      value={pageLayout.footerText}
                      onChange={(e) => updatePageLayout({ footerText: e.target.value })}
                      placeholder={lang === 'id' ? 'Teks Footer...' : 'Footer text...'}
                      className="flex-1 min-w-[110px] px-2 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    />
                    <select
                      aria-label={lang === 'id' ? 'Posisi Judul saat Ekspor/Cetak' : 'Export Title Placement'}
                      value={pageLayout.printTitlePlacement || 'none'}
                      onChange={(e) =>
                        updatePageLayout({
                          printTitlePlacement: e.target.value as 'none' | 'header' | 'footer',
                        })
                      }
                      className="px-2 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                    >
                      <option value="none">{lang === 'id' ? 'Tanpa Judul Otomatis' : 'No Auto Title'}</option>
                      <option value="header">{lang === 'id' ? 'Judul: Header' : 'Title: Header'}</option>
                      <option value="footer">{lang === 'id' ? 'Judul: Footer' : 'Title: Footer'}</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Custom Margin Inputs (Top, Bottom, Left, Right synced with global unit cm/mm/in) */}
              {pageLayout.margins === 'custom' && (
                <div
                  data-testid="docs-custom-margins-row"
                  className="p-2.5 rounded-xl bg-blue-50/60 dark:bg-blue-950/20 border border-blue-200/80 dark:border-blue-800/40 flex flex-wrap items-center gap-3 text-[11px]"
                >
                  <span className="font-semibold text-blue-900 dark:text-blue-200">
                    {lang === 'id' ? `Ukuran Margin Mistar (${getUnitShortLabel(unit)}):` : `Ruler Margins (${getUnitShortLabel(unit)}):`}
                  </span>
                  {(['top', 'bottom', 'left', 'right'] as const).map((side) => (
                    <label key={side} className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <span className="uppercase">{side}:</span>
                      <input
                        type="number"
                        step={getUnitInputStep(unit)}
                        data-testid={`docs-custom-margin-${side}`}
                        value={mmToUnit(customMargins[side], unit)}
                        onChange={(e) => {
                          const mmVal = Math.max(4, Math.min(85, unitToMm(Number(e.target.value) || 0, unit)));
                          updatePageLayout({
                            margins: 'custom',
                            customMarginsMm: {
                              ...customMargins,
                              unit,
                              [side]: mmVal,
                            },
                          });
                        }}
                        className="w-16 px-1.5 py-0.5 rounded bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                      />
                    </label>
                  ))}
                  <select
                    data-testid="docs-custom-margin-unit-select"
                    value={unit}
                    onChange={(e) => {
                      const nextUnit = e.target.value as MeasurementUnit;
                      setUnit(nextUnit);
                      updatePageLayout({
                        measurementUnit: nextUnit,
                        customMarginsMm: {
                          ...customMargins,
                          unit: nextUnit,
                        },
                      });
                    }}
                    className="px-2 py-0.5 rounded bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono"
                  >
                    <option value="cm">cm</option>
                    <option value="mm">mm</option>
                    <option value="in">inch</option>
                  </select>
                </div>
              )}

              {/* Typography Spacing, Ruler Toggle & Cosmetic Non-Printing Gridlines */}
              <div className="pt-2 border-t border-slate-200/80 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1 font-mono">
                    <span>{lang === 'id' ? 'Jarak Huruf:' : 'Letter Spacing:'}</span>
                    <input
                      type="number"
                      step={0.01}
                      min={-0.05}
                      max={0.5}
                      value={pageLayout.letterSpacingEm || 0}
                      onChange={(e) => updatePageLayout({ letterSpacingEm: Number(e.target.value) })}
                      className="w-14 px-1.5 py-0.5 rounded bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                    />
                    <span className="text-slate-400">em</span>
                  </label>

                  <label className="inline-flex items-center gap-1 font-mono">
                    <span>{lang === 'id' ? 'Spasi Antar-Paragraf:' : 'Paragraph Gap:'}</span>
                    <input
                      type="number"
                      min={0}
                      max={48}
                      value={pageLayout.paragraphSpacingPx ?? 10}
                      onChange={(e) =>
                        updatePageLayout({ paragraphSpacingPx: Number(e.target.value) })
                      }
                      className="w-14 px-1.5 py-0.5 rounded bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                    />
                    <span className="text-slate-400">{pageLayout.spacingUnit || 'px'}</span>
                  </label>

                  <button
                    type="button"
                    onClick={() =>
                      updatePageLayout({
                        spaceBeforePt: (pageLayout.spaceBeforePt || 0) > 0 ? 0 : 8,
                        spaceAfterPt: (pageLayout.spaceAfterPt || 0) > 0 ? 0 : 8,
                      })
                    }
                    className="px-2 py-0.5 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 cursor-pointer"
                  >
                    {(pageLayout.spaceBeforePt || 0) > 0
                      ? lang === 'id'
                        ? '- Hapus Spasi Sebelum/Sesudah Paragraf'
                        : '- Remove Space Before/After Paragraph'
                      : lang === 'id'
                      ? '+ Tambah Spasi Sebelum/Sesudah Paragraf'
                      : '+ Add Space Before/After Paragraph'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="docs-toggle-ruler-btn"
                    onClick={() => updatePageLayout({ showRuler: pageLayout.showRuler === false })}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer ${
                      pageLayout.showRuler !== false
                        ? 'border-blue-500 bg-blue-50/80 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C]'
                    }`}
                  >
                    <Ruler className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Mistar (Ruler)' : 'Ruler'}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="docs-toggle-gridlines-btn"
                    onClick={() => updatePageLayout({ showGridlines: !pageLayout.showGridlines })}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer ${
                      pageLayout.showGridlines
                        ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                        : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C]'
                    }`}
                  >
                    <Grid className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'id'
                        ? 'Garis Bantu Kertas (Non-Cetak)'
                        : 'Cosmetic Gridlines (Non-Print)'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Cover Page Quick Toggle & Inputs */}
              <div className="pt-2 border-t border-slate-200/80 dark:border-[#232732] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-900 dark:text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={coverPage.enabled}
                      onChange={(e) => updateCoverPage({ enabled: e.target.checked })}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                    <span>{lang === 'id' ? 'Aktifkan Halaman Sampul (Cover Page)' : 'Enable Cover Page'}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      updatePageLayout({
                        pageNumberPosition:
                          pageLayout.pageNumberPosition === 'none' ? 'bottom-right' : 'none',
                      })
                    }
                    data-testid="toggle-page-numbers-btn"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium cursor-pointer"
                  >
                    <Hash className="w-3.5 h-3.5 text-emerald-600" />
                    <span>
                      {pageLayout.pageNumberPosition !== 'none'
                        ? lang === 'id' ? 'Matikan Nomor Halaman' : 'Disable Page Numbers'
                        : lang === 'id' ? 'Aktifkan Nomor Halaman' : 'Enable Page Numbers'}
                    </span>
                  </button>
                </div>
                {coverPage.enabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                    <input type="text" value={coverPage.title} onChange={(e) => updateCoverPage({ title: e.target.value })} placeholder="Judul Sampul" className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]" />
                    <input type="text" value={coverPage.subtitle} onChange={(e) => updateCoverPage({ subtitle: e.target.value })} placeholder="Subjudul" className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]" />
                    <input type="text" value={coverPage.author} onChange={(e) => updateCoverPage({ author: e.target.value })} placeholder="Penulis / NIM" className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]" />
                    <input type="text" value={coverPage.institution} onChange={(e) => updateCoverPage({ institution: e.target.value })} placeholder="Instansi" className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]" />
                    <input type="date" value={coverPage.date} onChange={(e) => updateCoverPage({ date: e.target.value })} className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono" />
                  </div>
                )}
              </div>
            </div>
          )}

          {activeRibbonTab === 'references' && (
            <div className="space-y-2.5">
              {/* Table of Contents (Insert Auto / Manual into Page + Toggle Live TOC Viewer + Hunspell SpellCheck + Review Comments) */}
              <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-slate-200/80 dark:border-[#232732]">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {lang === 'id' ? 'Daftar Isi & Pemeriksa:' : 'TOC & Proofing:'}
                </span>
                <button
                  type="button"
                  data-testid="docs-insert-auto-toc-btn"
                  onClick={handleInsertAutoToc}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>
                    {hasAutoTocBlock(content)
                      ? lang === 'id'
                        ? 'Perbarui Daftar Isi Otomatis'
                        : 'Update Auto TOC'
                      : lang === 'id'
                      ? 'Sisipkan Daftar Isi Otomatis (H1–H4)'
                      : 'Insert Automatic TOC (H1–H4)'}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="docs-insert-manual-toc-btn"
                  onClick={handleInsertManualToc}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 text-slate-800 dark:text-slate-200 font-medium cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>{lang === 'id' ? 'Sisipkan Daftar Isi Manual' : 'Insert Manual TOC'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSpellCheckModalOpen(true)}
                  data-testid="docs-open-hunspell-modal-btn"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-50/80 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold cursor-pointer"
                >
                  <SpellCheck className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'id'
                      ? `Kamus Hunspell 12 Bahasa (${spellCheckLang.toUpperCase()})`
                      : `Hunspell 12-Language Spell Check (${spellCheckLang.toUpperCase()})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowReviewComments((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-500/40 bg-amber-50/80 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 font-semibold cursor-pointer"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'id'
                      ? `Catatan Revisi (${reviewComments.length})`
                      : `Review Notes (${reviewComments.length})`}
                  </span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCitationModalOpen(true)}
                    data-testid="open-citation-modal-btn"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'id'
                        ? `Buka Manajer Sitasi VZ Cite / Mendeley (${citations.items.length})`
                        : `Open VZ Cite / Mendeley Manager (${citations.items.length})`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertSnippet('\\cite{', '}', citations.items[0]?.bibtexKey || 'yuwana2026')
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] font-mono hover:border-blue-500 cursor-pointer"
                  >
                    + Sisipkan \cite{'{key}'}
                  </button>
                  <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={citations.autoAppendBibliography}
                      onChange={(e) =>
                        updateSettings({
                          citations: { ...citations, autoAppendBibliography: e.target.checked },
                        })
                      }
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>{lang === 'id' ? 'Lampirkan Daftar Pustaka Otomatis' : 'Auto-append Bibliography'}</span>
                  </label>
                </div>
                <span className="font-mono text-[11px] text-slate-500">
                  cite.vz.gay · Gaya aktif: {citations.style.toUpperCase()}
                </span>
              </div>
            </div>
          )}

          {activeRibbonTab === 'mailings' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-900 dark:text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mailMerge.enabled}
                      onChange={(e) => updateMailMerge({ enabled: e.target.checked })}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <Mail className="w-3.5 h-3.5 text-blue-600" />
                    <span>{lang === 'id' ? 'Aktifkan Surat Massal (Mail Merge)' : 'Enable Mail Merge'}</span>
                  </label>
                  {mailMerge.fields.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => {
                        updateMailMerge({ enabled: true });
                        insertSnippet(`{{${f}}}`, '', '');
                      }}
                      className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 font-mono text-[11px] text-blue-700 dark:text-blue-300 cursor-pointer"
                    >
                      {`{{${f}}}`}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  {contacts.length > 0 && (
                    <button
                      type="button"
                      onClick={handleImportContactsToMailMerge}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 font-medium cursor-pointer"
                    >
                      Tarik VZ Contacts ({contacts.length})
                    </button>
                  )}
                  <select
                    value={mailMerge.activeRecipientIndex}
                    onChange={(e) =>
                      updateMailMerge({
                        activeRecipientIndex: Number(e.target.value),
                        enabled: true,
                      })
                    }
                    className="px-2 py-1 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                  >
                    {mailMerge.recipients.map((r, idx) => (
                      <option key={idx} value={idx}>
                        #{idx + 1} — {r.Nama || r.Email || `Penerima ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      updateMailMerge({
                        enabled: true,
                        recipients: [
                          ...mailMerge.recipients,
                          {
                            Nama: `Penerima ${mailMerge.recipients.length + 1}`,
                            Email: `mitra${mailMerge.recipients.length + 1}@imy.li`,
                            Instansi: 'Instansi Mitra',
                            Jabatan: 'Peserta',
                          },
                        ],
                        activeRecipientIndex: mailMerge.recipients.length,
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Penerima</span>
                  </button>
                </div>
              </div>
              {mailMerge.recipients[mailMerge.activeRecipientIndex] && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {mailMerge.fields.map((fieldKey) => {
                    const currentRec = mailMerge.recipients[mailMerge.activeRecipientIndex] || {};
                    return (
                      <input
                        key={fieldKey}
                        type="text"
                        placeholder={`{{${fieldKey}}}`}
                        value={currentRec[fieldKey] || ''}
                        onChange={(e) => {
                          const nextRecipients = mailMerge.recipients.map((r, i) =>
                            i === mailMerge.activeRecipientIndex ? { ...r, [fieldKey]: e.target.value } : r
                          );
                          updateMailMerge({ recipients: nextRecipients, enabled: true });
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeRibbonTab === 'export' && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {!isFixedMd && (
                  <>
                    <button
                      type="button"
                      onClick={() => downloadOdt(doc.title, content, settings)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>LibreOffice (.odt)</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportWordDoc}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>MS Word (.doc)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadRtf(doc.title, content, settings)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium hover:bg-slate-100 cursor-pointer"
                    >
                      <FileCode2 className="w-3.5 h-3.5" />
                      <span>Rich Text (.rtf)</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleExportMd}
                  data-testid="docs-export-md-btn"
                  title="Ekspor Markdown (.md) bersih"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/80 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 text-xs font-medium cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Markdown (.md)</span>
                </button>
                <span className="hidden sm:inline-block w-px h-5 bg-slate-200 dark:bg-[#232732] mx-0.5" />
                <button
                  type="button"
                  data-testid="docs-export-vzdoc-btn"
                  onClick={() =>
                    void downloadDeskNativePackage({
                      ...doc,
                      docContent: content,
                      docSettings: settings,
                    })
                  }
                  title={
                    lang === 'id'
                      ? 'Unduh salinan offline utuh format asli VZ Docs (.vzdoc ZIP v2 beserta aset tertanam)'
                      : 'Download full offline VZ Docs native package (.vzdoc ZIP v2 with embedded assets)'
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-300 dark:border-sky-500/40 bg-sky-50/80 dark:bg-sky-500/15 text-sky-800 dark:text-sky-200 text-xs font-semibold hover:bg-sky-100 dark:hover:bg-sky-500/25 cursor-pointer"
                >
                  <FileArchive className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Offline (.vzdoc)' : 'Offline (.vzdoc)'}</span>
                </button>
                <button
                  type="button"
                  data-testid="docs-export-vzdesk-shortcut-btn"
                  onClick={() => downloadDeskCloudShortcut(doc)}
                  title={
                    lang === 'id'
                      ? 'Unduh pintasan cloud ringan (.vzdesk) yang langsung membuka docs.vz.gay'
                      : 'Download lightweight cloud shortcut (.vzdesk) pointing directly to docs.vz.gay'
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{lang === 'id' ? 'Pintasan (.vzdesk)' : 'Shortcut (.vzdesk)'}</span>
                </button>
              </div>
              <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                ✓ Format kaya tersimpan utuh di .vzdoc · Ekspor .md bersih selalu aktif
              </span>
            </div>
          )}

          {activeRibbonTab === 'preferences' && (
            <div
              data-testid="docs-ribbon-preferences-panel"
              className="space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-200/80 dark:border-[#232732]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {lang === 'id'
                      ? 'Satuan Pengukuran Global (Mistar, Margin, Kertas & Pratinjau Cetak):'
                      : 'Global Measurement Unit (Rulers, Margins, Paper & Print Preview):'}
                  </span>
                  <div
                    data-testid="docs-pref-unit-group"
                    className="inline-flex rounded-lg border border-slate-200 dark:border-[#232732] overflow-hidden bg-white dark:bg-[#13161C]"
                  >
                    {(['cm', 'mm', 'in'] as MeasurementUnit[]).map((u) => (
                      <button
                        key={u}
                        type="button"
                        data-testid={`docs-pref-unit-${u}`}
                        onClick={() => {
                          setUnit(u);
                          updatePageLayout({ measurementUnit: u });
                        }}
                        className={`px-3 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                          unit === u
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                        }`}
                      >
                        {getUnitFullLabel(u, lang)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {lang === 'id'
                      ? 'Cakupan Penyimpanan Preferensi Editor (Font, Margin, Spasi, Mistar, Kamus Hunspell):'
                      : 'Editor Preferences Storage Scope:'}
                  </span>
                  <button
                    type="button"
                    data-testid="docs-pref-save-doc-only-btn"
                    onClick={() => handleSavePreferenceScope('document')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 font-semibold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5 text-blue-600" />
                    <span>
                      {lang === 'id'
                        ? 'Simpan untuk Dokumen Aktif Saja'
                        : 'Save for Active Document Only'}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid="docs-pref-save-global-default-btn"
                    onClick={() => handleSavePreferenceScope('global')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'id'
                        ? 'Jadikan Standar Bawaan Akun (Global Default)'
                        : 'Set as Global Account Default'}
                    </span>
                  </button>
                </div>
                {preferenceSaveBanner && (
                  <span
                    data-testid="docs-pref-save-banner"
                    className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold"
                  >
                    {preferenceSaveBanner}
                  </span>
                )}
              </div>
            </div>
          )}

          {activeRibbonTab === 'help' && (
            <div
              data-testid="docs-ribbon-help-panel"
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-slate-900 dark:text-white">
                  {lang === 'id' ? 'Panduan Cepat VZ Docs:' : 'VZ Docs Quick Guide:'}
                </span>
                <span>• Sorot teks untuk mengganti Font/Warna/Sorotan per kata</span>
                <span>• Klik gambar untuk 8-Titik Resize, Miring/Trapesium, Distorsi Sudut & Link</span>
                <span>• Klik di dalam Tabel untuk warna sel/baris/kolom</span>
                <span>• Cek Ejaan Hunspell 12 Bahasa (.dic + .aff) di bar bawah</span>
              </div>
              {onOpenAppHelp && (
                <button
                  type="button"
                  data-testid="docs-open-17app-help-modal-btn"
                  onClick={onOpenAppHelp}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer shrink-0"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'id'
                      ? 'Buka Panduan Lengkap 17 Aplikasi'
                      : 'Open Full 17-App Guide'}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Optional Find & Replace Bar (Google Docs / LibreOffice Writer style) */}
      {showFindReplace && (
        <div className="px-3 sm:px-6 py-2 bg-slate-50 dark:bg-[#161A23] border-b border-slate-200 dark:border-[#232732] flex flex-wrap items-center gap-2 text-xs no-print">
          <div className="relative flex-1 min-w-[160px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              placeholder={lang === 'id' ? 'Cari kata...' : 'Find text...'}
              className="w-full pl-8 pr-2.5 py-1 rounded-lg bg-white dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
            />
          </div>
          <input
            type="text"
            value={replaceQuery}
            onChange={(e) => setReplaceQuery(e.target.value)}
            placeholder={lang === 'id' ? 'Ganti dengan...' : 'Replace with...'}
            className="flex-1 min-w-[160px] max-w-xs px-2.5 py-1 rounded-lg bg-white dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
          />
          <button
            type="button"
            onClick={handleReplaceAll}
            disabled={!findQuery}
            className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white font-semibold cursor-pointer"
          >
            {lang === 'id' ? 'Ganti Semua' : 'Replace All'}
          </button>
          {replaceFeedback && (
            <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
              {replaceFeedback}
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowFindReplace(false)}
            className="ml-auto p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Real-time Red Wavy Auto-Spell Error Bar (MS Word / Google Docs style) */}
      <InlineSpellErrorBar
        lang={lang}
        content={content}
        spellCheckEnabled={spellCheckEnabled}
        spellCheckLang={spellCheckLang}
        onReplaceWord={handleReplaceWordInDocument}
        onOpenSpellModal={() => setSpellCheckModalOpen(true)}
      />

      {/* Editor Body */}
      <div className="flex-1 min-h-0 flex">
        {/* Dynamic Table of Contents (TOC) Sidebar */}
        {showOutline && (
          <DynamicTocSidebar
            lang={lang}
            editorType="docs"
            headings={headingsOutline}
            activeHeadingId={activeTocId}
            onSelectHeading={jumpToTocHeading}
            onClose={() => setShowOutline(false)}
            hasAutoToc={hasAutoTocBlock(content)}
            onInsertAutoToc={handleInsertAutoToc}
            onInsertManualToc={handleInsertManualToc}
          />
        )}

        {editorMode === 'clean' ? (
          /* Clean Paper Mode: Google Docs-style rendered paper canvas — supports Interactive Horizontal & Vertical Rulers, Contextual Table/Picture toolbars, Paper-only Zoom, Multi-page Grid, and Marginal Review Comments */
          <div
            data-testid="docs-clean-scroll-container"
            className="flex-1 min-w-0 min-h-0 overflow-y-auto editor-scroll-guard bg-[#F1F5F9] dark:bg-[#0E1117] px-3 sm:px-8 py-4"
          >
            {/* Interactive Horizontal Ruler (Toggleable) */}
            {!isFixedMd && pageLayout.showRuler !== false && (
              <InteractivePaperRuler
                lang={lang}
                pageLayout={pageLayout}
                onUpdatePageLayout={updatePageLayout}
              />
            )}

            {/* Contextual Table Settings Bar when cursor is inside a <table> */}
            {activeTableCell && (
              <ContextualTableToolbar
                lang={lang}
                activeCell={activeTableCell}
                onMutateDom={() => syncCleanDomNow(true)}
                onClose={() => setActiveTableCell(null)}
              />
            )}

            {/* Contextual Pictures / Image 8-Handle Transform & Hyperlink Toolbar */}
            {selectedFigureEl && (
              <ContextualPictureToolbar
                lang={lang}
                figureEl={selectedFigureEl}
                transformMode={imageTransformMode}
                onChangeTransformMode={setImageTransformMode}
                onMutateDom={() => syncCleanDomNow(true)}
                onClose={() => setSelectedFigureEl(null)}
              />
            )}

            {/* Multi-Page Grid Preview if multiPageGridCols > 1 and document has multiple pages */}
            {multiPageGridCols > 1 ? (
              <div
                data-testid="docs-multipage-grid-container"
                style={{ zoom: paperZoomFactor }}
                className={`grid gap-4 mx-auto ${
                  multiPageGridCols === 2
                    ? 'grid-cols-1 md:grid-cols-2 max-w-6xl'
                    : multiPageGridCols === 4
                    ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 max-w-7xl'
                    : 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 max-w-7xl'
                }`}
              >
                {(pages.length > 1 ? pages : [mergedMarkdown, ...Array.from({ length: multiPageGridCols - 1 }, () => '')]).map(
                  (pageMd, idx) => (
                    <article
                      key={idx}
                      onClick={() => updatePageLayout({ multiPageGridCols: 1 })}
                      style={{
                        fontFamily: activeFontCss,
                        fontSize: `${Math.max(9, activeFontSizePt - 1)}pt`,
                      }}
                      className="relative min-h-[420px] rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] p-5 flex flex-col justify-between shadow-xs cursor-pointer hover:border-blue-500 transition-colors"
                    >
                      <div className="text-[10px] font-mono text-slate-400 flex items-center justify-between border-b border-slate-100 dark:border-[#232732] pb-1.5 mb-2">
                        <span>{pageLayout.headerText}</span>
                        <span>Hal {idx + 1}</span>
                      </div>
                      <div
                        className="vz-doc-preview flex-1 overflow-hidden"
                        dangerouslySetInnerHTML={{
                          __html: pageMd.trim()
                            ? markdownToSafeHtml(pageMd)
                            : `<p class="text-slate-400 italic">${
                                lang === 'id'
                                  ? `Halaman ${idx + 1} (Klik untuk fokus menyunting)`
                                  : `Page ${idx + 1} (Click to focus editing)`
                              }</p>`,
                        }}
                      />
                      <div className="text-[10px] font-mono text-slate-400 text-right pt-1.5 mt-2 border-t border-slate-100 dark:border-[#232732]">
                        {formatPageNumberLabel(idx + 1, Math.max(pages.length, multiPageGridCols))}
                      </div>
                    </article>
                  )
                )}
              </div>
            ) : (
              /* Primary Editable Paper Surface + Left Vertical Ruler (Scaled ONLY by paperZoomFactor, keeping Ribbon at 100%) */
              <div
                style={{ zoom: paperZoomFactor }}
                className="flex items-stretch justify-center gap-2 sm:gap-2.5 mx-auto"
              >
                {!isFixedMd && pageLayout.showRuler !== false && (
                  <InteractiveVerticalPaperRuler
                    lang={lang}
                    pageLayout={pageLayout}
                    onUpdatePageLayout={updatePageLayout}
                    heightPx={720}
                  />
                )}
                <article
                  style={{
                    ...customPaperStyle,
                    ...customMarginPaddingStyle,
                    fontFamily: activeFontCss,
                    fontSize: `${activeFontSizePt}pt`,
                    color: pageLayout.textColor || undefined,
                    backgroundImage: pageLayout.showGridlines
                      ? 'linear-gradient(to right, rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.14) 1px, transparent 1px)'
                      : undefined,
                    backgroundSize: pageLayout.showGridlines ? '24px 24px' : undefined,
                  }}
                  className={`relative flex-1 ${paperMaxWidthClass} min-h-[720px] rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] ${marginPaddingClass} flex flex-col justify-between shadow-xs`}
                >
                  {/* Interactive Header Zone (Empty by default unless hovered/clicked or filled) */}
                  {!isFixedMd && (
                    <header
                      data-testid="docs-clean-header-zone"
                      onClick={() => setEditingHeaderInline(true)}
                      className={`pb-2 mb-2 border-b transition-colors grid grid-cols-3 items-center gap-2 text-[11px] font-mono ${
                        editingHeaderInline ||
                        pageLayout.headerText.trim() ||
                        pageLayout.printTitlePlacement === 'header' ||
                        pageLayout.pageNumberPosition.startsWith('top-')
                          ? 'border-slate-200 dark:border-[#232732] text-slate-500'
                          : 'border-dashed border-transparent hover:border-slate-200 dark:hover:border-[#232732] text-transparent hover:text-slate-400 cursor-text no-print'
                      }`}
                    >
                      <div className="truncate text-left col-span-2">
                        {editingHeaderInline ? (
                          <input
                            type="text"
                            autoFocus
                            value={pageLayout.headerText}
                            onChange={(e) => updatePageLayout({ headerText: e.target.value })}
                            onBlur={() => setEditingHeaderInline(false)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === 'Escape') setEditingHeaderInline(false);
                            }}
                            placeholder={lang === 'id' ? 'Ketik teks Header halaman...' : 'Type page Header...'}
                            className="w-full px-1.5 py-0.5 rounded bg-slate-50 dark:bg-[#0E1117] border border-blue-400 text-slate-700 dark:text-slate-200 text-[11px] font-mono focus:outline-none"
                          />
                        ) : pageLayout.pageNumberPosition === 'top-left' ? (
                          <span data-testid="page-number-badge-1" className="font-semibold text-slate-700 dark:text-slate-200">
                            {formatPageNumberLabel(1, Math.max(1, pages.length))}
                          </span>
                        ) : (
                          <span>
                            {pageLayout.headerText.trim() ||
                              (pageLayout.printTitlePlacement === 'header'
                                ? doc.title
                                : lang === 'id'
                                ? 'Header (klik untuk mengisi)'
                                : 'Header (click to edit)')}
                          </span>
                        )}
                      </div>
                      <div className="truncate text-right">
                        {pageLayout.pageNumberPosition === 'top-right' ||
                        pageLayout.pageNumberPosition === 'top-center' ? (
                          <span data-testid="page-number-badge-1" className="font-semibold text-slate-700 dark:text-slate-200">
                            {formatPageNumberLabel(1, Math.max(1, pages.length))}
                          </span>
                        ) : pageLayout.pageNumberPosition === 'top-left' ? (
                          <span>
                            {pageLayout.headerText.trim() ||
                              (pageLayout.printTitlePlacement === 'header' ? doc.title : '')}
                          </span>
                        ) : null}
                      </div>
                    </header>
                  )}

                  <div className="relative flex-1 flex flex-col">
                    {/* Desktop Floating Selection Toolbar (Collision-free above/below selected text line) */}
                    {floatingToolbarPos?.mode !== 'mobile-dock' && (
                      <RichTextSelectionToolbar
                        lang={lang}
                        position={floatingToolbarPos}
                        activeFontId={pageLayout.fontFamily || 'sans'}
                        activeFontSizePt={activeFontSizePt}
                        onClose={() => setFloatingToolbarPos(null)}
                        onAction={(kind, arg) => {
                          if (kind === 'reviewComment') {
                            setShowReviewComments(true);
                            setFloatingToolbarPos(null);
                            return;
                          }
                          if (kind === 'copy') {
                            if (
                              selectedQuoteText &&
                              typeof navigator !== 'undefined' &&
                              navigator.clipboard
                            ) {
                              void navigator.clipboard.writeText(selectedQuoteText);
                            }
                            return;
                          }
                          if (kind === 'clearFormat') {
                            if (typeof document !== 'undefined') {
                              document.execCommand('removeFormat');
                              syncCleanDomNow(true);
                            }
                            return;
                          }
                          if (kind === 'link') {
                            insertSnippet('[', '](https://vz.gay)', selectedQuoteText || 'Tautan');
                            return;
                          }
                          applyCleanInlineOrBlockFormat(kind, arg);
                        }}
                      />
                    )}

                    {/* 8-Handle Overlay around Selected Picture / Figure */}
                    {selectedFigureEl && cleanEditableRef.current?.contains(selectedFigureEl) && (
                      <div
                        data-testid="docs-figure-8handle-overlay"
                        style={{
                          top: `${selectedFigureEl.offsetTop}px`,
                          left: `${selectedFigureEl.offsetLeft}px`,
                          width: `${selectedFigureEl.offsetWidth}px`,
                          height: `${selectedFigureEl.offsetHeight}px`,
                        }}
                        className="pointer-events-none absolute z-20 border-2 border-indigo-500 rounded-lg no-print"
                      >
                        {(
                          [
                            { id: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                            { id: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                            { id: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                            { id: 'e', cls: 'top-1/2 -translate-y-1/2 -right-1.5 cursor-ew-resize' },
                            { id: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                            { id: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                            { id: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                            { id: 'w', cls: 'top-1/2 -translate-y-1/2 -left-1.5 cursor-ew-resize' },
                          ] as const
                        ).map((h) => (
                          <button
                            key={h.id}
                            type="button"
                            data-testid={`docs-img-handle-${h.id}`}
                            onMouseDown={(e) => handleFigure8HandleDrag(h.id, e)}
                            className={`pointer-events-auto absolute w-3.5 h-3.5 rounded-full bg-indigo-600 border-2 border-white shadow ${h.cls}`}
                            aria-label={`Handle ${h.id}`}
                          />
                        ))}
                      </div>
                    )}

                    {autoTagNotice && (
                      <div
                        data-testid="docs-autotag-toast"
                        className="mb-2 self-end px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[11px] font-mono text-blue-700 dark:text-blue-300"
                      >
                        {autoTagNotice}
                      </div>
                    )}
                    {!content.trim() && !cleanHasDomContent && (
                      <div
                        aria-hidden="true"
                        data-testid="docs-clean-paper-placeholder"
                        className="pointer-events-none absolute top-0 left-0 text-slate-400 dark:text-slate-500 select-none"
                      >
                        {autoMarkdownTagging
                          ? lang === 'id'
                            ? 'Kertas Pintar Auto-MD aktif: ketik # + Spasi untuk Heading 1, ## untuk Subheading, - untuk Daftar Poin, atau **teks** untuk Tebal…'
                            : 'Smart Auto-MD Paper active: type # + Space for Heading 1, ## for Subheading, - for Bullet List, or **text** for Bold…'
                          : lang === 'id'
                          ? 'Kertas Bersih Murni aktif (Auto-Tagging .md Nonaktif): mulai mengetik dokumen kompleks Anda, simbol # dan * akan tertulis apa adanya…'
                          : 'Pure Clean Paper active (Auto-Tagging .md Off): start typing your rich document, # and * will stay literal…'}
                      </div>
                    )}
                    <div
                      ref={cleanEditableRef}
                      data-testid="docs-clean-paper-editor"
                      contentEditable
                      suppressContentEditableWarning
                      spellCheck={spellCheckEnabled}
                      lang={spellCheckLang}
                      role="textbox"
                      aria-multiline="true"
                      aria-label={doc.title}
                      onKeyDown={handleCleanPaperAutoMarkdownKeyDown}
                      onFocus={() => {
                        setIsCleanEditorFocused(true);
                        setIsMobileDockDismissed(false);
                        captureCleanEditorSelection();
                      }}
                      onBlur={(e) => {
                        const nextTarget = e.relatedTarget as HTMLElement | null;
                        if (
                          nextTarget &&
                          nextTarget.closest('[data-testid="docs-mobile-selection-dock"]')
                        ) {
                          return;
                        }
                        setIsCleanEditorFocused(false);
                      }}
                      onMouseUp={captureCleanEditorSelection}
                      onKeyUp={captureCleanEditorSelection}
                      onTouchEnd={() => {
                        setIsMobileDockDismissed(false);
                        captureCleanEditorSelection();
                      }}
                      onClick={(e) => {
                        const target = e.target as HTMLElement;
                        const cell = target.closest('td, th') as HTMLTableCellElement | null;
                        setActiveTableCell(cell);
                        const fig = target.closest('figure[data-vz-img-src]') as HTMLElement | null;
                        setSelectedFigureEl(fig);
                      }}
                      onInput={(e) => {
                        isCleanLocalInputRef.current = true;
                        const target = e.currentTarget;
                        const md = cleanDomElementToMarkdown(target, {
                          preserveLiteralParagraphPrefixes: !autoMarkdownTagging,
                        });
                        const rawText = (target.textContent || '').replace(/\u200B/g, '').trim();
                        const hasMedia = Boolean(target.querySelector('img, figure, table, hr'));
                        setCleanHasDomContent(Boolean(md.trim() || rawText || hasMedia));
                        lastCleanDomMarkdownRef.current = md;
                        handleBufferedChange(md);
                      }}
                      style={{
                        fontFamily: activeFontCss,
                        fontSize: `${activeFontSizePt}pt`,
                        lineHeight: pageLayout.lineSpacing || '1.5',
                        letterSpacing: pageLayout.letterSpacingEm
                          ? `${pageLayout.letterSpacingEm}em`
                          : undefined,
                        textAlign: pageLayout.textAlign || undefined,
                        textIndent: pageLayout.firstLineIndentMm
                          ? `${pageLayout.firstLineIndentMm}mm`
                          : undefined,
                        columnCount:
                          pageLayout.columns === 3
                            ? 3
                            : pageLayout.columns === 2
                            ? 2
                            : undefined,
                        columnGap: pageLayout.columns > 1 ? '28px' : undefined,
                      }}
                      className="vz-doc-preview flex-1 w-full min-h-[580px] bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                  </div>

                  {/* Interactive Footer Zone (Empty by default unless hovered/clicked or explicitly configured) */}
                  {!isFixedMd && (
                    <footer
                      data-testid="docs-clean-footer-zone"
                      onClick={() => setEditingFooterInline(true)}
                      className={`pt-2 mt-2 border-t transition-colors grid grid-cols-3 items-center gap-2 text-[11px] font-mono ${
                        editingFooterInline ||
                        pageLayout.footerText.trim() ||
                        pageLayout.printTitlePlacement === 'footer' ||
                        pageLayout.pageNumberPosition.startsWith('bottom-')
                          ? 'border-slate-200 dark:border-[#232732] text-slate-500'
                          : 'border-dashed border-transparent hover:border-slate-200 dark:hover:border-[#232732] text-transparent hover:text-slate-400 cursor-text no-print'
                      }`}
                    >
                      <div className="truncate text-left col-span-2">
                        {editingFooterInline ? (
                          <input
                            type="text"
                            autoFocus
                            value={pageLayout.footerText}
                            onChange={(e) => updatePageLayout({ footerText: e.target.value })}
                            onBlur={() => setEditingFooterInline(false)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === 'Escape') setEditingFooterInline(false);
                            }}
                            placeholder={lang === 'id' ? 'Ketik teks Footer halaman...' : 'Type page Footer...'}
                            className="w-full px-1.5 py-0.5 rounded bg-slate-50 dark:bg-[#0E1117] border border-blue-400 text-slate-700 dark:text-slate-200 text-[11px] font-mono focus:outline-none"
                          />
                        ) : pageLayout.pageNumberPosition === 'bottom-left' ? (
                          <span data-testid="page-number-badge-1" className="font-semibold text-slate-700 dark:text-slate-200">
                            {formatPageNumberLabel(1, Math.max(1, pages.length))}
                          </span>
                        ) : (
                          <span>
                            {pageLayout.footerText.trim() ||
                              (pageLayout.printTitlePlacement === 'footer'
                                ? doc.title
                                : lang === 'id'
                                ? 'Footer (klik untuk mengisi)'
                                : 'Footer (click to edit)')}
                          </span>
                        )}
                      </div>
                      <div className="truncate text-right">
                        {pageLayout.pageNumberPosition === 'bottom-right' ||
                        pageLayout.pageNumberPosition === 'bottom-center' ? (
                          <span data-testid="page-number-badge-1" className="font-semibold text-slate-700 dark:text-slate-200">
                            {formatPageNumberLabel(1, Math.max(1, pages.length))}
                          </span>
                        ) : pageLayout.pageNumberPosition === 'bottom-left' ? (
                          <span>
                            {pageLayout.footerText.trim() ||
                              (pageLayout.printTitlePlacement === 'footer' ? doc.title : '')}
                          </span>
                        ) : null}
                      </div>
                    </footer>
                  )}
                </article>
              </div>
            )}
          </div>
        ) : (
          <>
            {(mode === 'write' || mode === 'split') && (
              <div
                data-testid="docs-md-code-pane"
                className={`flex-1 min-w-0 flex flex-col bg-white dark:bg-[#0B0D11] editor-scroll-guard ${
                  mode === 'split' ? 'border-r border-slate-200 dark:border-[#232732]' : ''
                } no-print`}
              >
                <div className="px-4 py-2 border-b border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#13161C] flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  <div className="flex items-center gap-1.5">
                    <PenLine className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>
                      {lang === 'id'
                        ? 'Tampilan Kode .md (Sintaks Markdown)'
                        : 'Markdown Code View (.md Syntax)'}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                    # Heading · **Bold** · - List
                  </span>
                </div>
                <textarea
                  key={`${doc.id}-md`}
                  ref={textareaRef}
                  value={content}
                  onChange={(e) => handleBufferedChange(e.target.value)}
                  placeholder={
                    lang === 'id'
                      ? 'Tulis dokumen Markdown (# Heading 1, ## Subheading, - Daftar Poin, **Tebal**), sisipkan sitasi ilmiah cite.vz.gay, rumus LaTeX $$...$$, atau variabel {{Nama}}...'
                      : 'Write Markdown document (# Heading 1, ## Subheading, - List, **Bold**), insert cite.vz.gay citations, LaTeX $$...$$, or {{Nama}} mail merge variables...'
                  }
                  spellCheck={spellCheckEnabled}
                  lang={spellCheckLang}
                  aria-label={doc.title}
                  className="flex-1 w-full p-5 sm:p-8 bg-transparent text-slate-900 dark:text-slate-100 font-mono text-sm leading-relaxed resize-none focus:outline-none editor-scroll-guard"
                />
              </div>
            )}

            {(mode === 'preview' || mode === 'split') && (
              <div
                ref={resultPaneRef}
                data-testid="docs-md-result-pane"
                className="flex-1 min-w-0 flex flex-col overflow-y-auto editor-scroll-guard bg-[#F1F5F9] dark:bg-[#0E1117] print-full-bleed"
              >
                <div className="px-4 py-2 border-b border-slate-200 dark:border-[#232732] bg-slate-50/90 dark:bg-[#13161C] flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-700 dark:text-slate-300 sticky top-0 z-20 no-print">
                  <div className="flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {lang === 'id'
                        ? 'Tampilan Hasil (Pratinjau Kertas & Cetak)'
                        : 'Result View (Live Paper & Print Preview)'}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    {lang === 'id' ? 'Sinkron dengan Cetak / PDF' : 'Synced with Print / PDF'}
                  </span>
                </div>
                <div style={{ zoom: paperZoomFactor }} className="p-4 sm:p-8 space-y-6">
                  {coverPage.enabled && (
                    <div
                      style={customPaperStyle}
                      className={`${paperMaxWidthClass} mx-auto rounded-xl bg-white dark:bg-[#13161C] border-2 border-blue-600/80 dark:border-blue-500/60 ${marginPaddingClass} text-center space-y-6 shadow-xs`}
                    >
                      <div className="font-mono text-xs uppercase tracking-widest text-blue-600 dark:text-blue-400">
                        {coverPage.institution || 'VZ Desk Academic & Enterprise Suite'}
                      </div>
                      <div className="py-8 space-y-3">
                        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                          {coverPage.title || doc.title}
                        </h1>
                        {coverPage.subtitle && (
                          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
                            {coverPage.subtitle}
                          </p>
                        )}
                      </div>
                      <div className="pt-8 border-t border-slate-200 dark:border-[#232732] text-xs sm:text-sm space-y-1">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {coverPage.author || doc.ownerName}
                        </div>
                        <div className="font-mono text-xs text-slate-500">{coverPage.date}</div>
                      </div>
                    </div>
                  )}

                  {pages.map((pageMd, idx) => {
                    const pageHtml = markdownToSafeHtml(pageMd);
                    const pageNumLabel = formatPageNumberLabel(idx + 1, pages.length);
                    const leadingClass =
                      pageLayout.lineSpacing === '2.0'
                        ? 'leading-loose'
                        : pageLayout.lineSpacing === '1.5'
                        ? 'leading-relaxed'
                        : pageLayout.lineSpacing === '1.0'
                        ? 'leading-tight'
                        : 'leading-normal';

                    return (
                      <article
                        key={idx}
                        data-page-number={idx + 1}
                        style={{
                          ...customPaperStyle,
                          ...customMarginPaddingStyle,
                          fontFamily: activeFontCss,
                          fontSize: `${activeFontSizePt}pt`,
                        }}
                        className={`relative overflow-hidden ${paperMaxWidthClass} mx-auto min-h-[680px] rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] ${marginPaddingClass} flex flex-col justify-between gap-6 shadow-xs`}
                      >
                        {pageLayout.watermarkText?.trim() && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-[0.06] dark:opacity-[0.08]"
                          >
                            <span className="-rotate-45 text-5xl sm:text-7xl font-black uppercase tracking-widest text-slate-900 dark:text-white">
                              {pageLayout.watermarkText.trim()}
                            </span>
                          </div>
                        )}

                        {(pageLayout.headerText.trim() ||
                          pageLayout.printTitlePlacement === 'header' ||
                          pageLayout.pageNumberPosition.startsWith('top-')) && (
                          <header className="relative z-10 pb-2.5 border-b border-slate-200 dark:border-[#232732] grid grid-cols-3 items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            <div className="truncate text-left">
                              {pageLayout.pageNumberPosition === 'top-left' ? (
                                <span
                                  data-testid={`page-number-badge-${idx + 1}`}
                                  className="tabular-nums font-semibold text-slate-700 dark:text-slate-200"
                                >
                                  {pageNumLabel}
                                </span>
                              ) : (
                                <span>
                                  {pageLayout.headerText.trim() ||
                                    (pageLayout.printTitlePlacement === 'header' ? doc.title : '')}
                                </span>
                              )}
                            </div>
                            <div className="truncate text-center">
                              {pageLayout.pageNumberPosition === 'top-center' && (
                                <span
                                  data-testid={`page-number-badge-${idx + 1}`}
                                  className="tabular-nums font-semibold text-slate-700 dark:text-slate-200"
                                >
                                  {pageNumLabel}
                                </span>
                              )}
                            </div>
                            <div className="truncate text-right">
                              {pageLayout.pageNumberPosition === 'top-right' ? (
                                <span
                                  data-testid={`page-number-badge-${idx + 1}`}
                                  className="tabular-nums font-semibold text-slate-700 dark:text-slate-200"
                                >
                                  {pageNumLabel}
                                </span>
                              ) : pageLayout.pageNumberPosition === 'top-left' ? (
                                <span>
                                  {pageLayout.headerText.trim() ||
                                    (pageLayout.printTitlePlacement === 'header' ? doc.title : '')}
                                </span>
                              ) : null}
                            </div>
                          </header>
                        )}

                        <div
                          className={`relative z-10 vz-doc-preview flex-1 ${leadingClass} ${
                            pageLayout.columns === 3
                              ? 'sm:columns-3 sm:gap-7'
                              : pageLayout.columns === 2
                              ? 'sm:columns-2 sm:gap-8'
                              : ''
                          }`}
                          dangerouslySetInnerHTML={{ __html: pageHtml }}
                        />

                        {(pageLayout.footerText.trim() ||
                          pageLayout.printTitlePlacement === 'footer' ||
                          pageLayout.pageNumberPosition.startsWith('bottom-')) && (
                          <footer className="relative z-10 pt-2.5 border-t border-slate-200 dark:border-[#232732] grid grid-cols-3 items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            <div className="truncate text-left">
                              {pageLayout.pageNumberPosition === 'bottom-left' ? (
                                <span
                                  data-testid={`page-number-badge-${idx + 1}`}
                                  className="tabular-nums font-semibold text-slate-700 dark:text-slate-200"
                                >
                                  {pageNumLabel}
                                </span>
                              ) : (
                                <span>
                                  {pageLayout.footerText.trim() ||
                                    (pageLayout.printTitlePlacement === 'footer' ? doc.title : '')}
                                </span>
                              )}
                            </div>
                            <div className="truncate text-center">
                              {pageLayout.pageNumberPosition === 'bottom-center' && (
                                <span
                                  data-testid={`page-number-badge-${idx + 1}`}
                                  className="tabular-nums font-semibold text-slate-700 dark:text-slate-200"
                                >
                                  {pageNumLabel}
                                </span>
                              )}
                            </div>
                            <div className="truncate text-right">
                              {pageLayout.pageNumberPosition === 'bottom-right' ? (
                                <span
                                  data-testid={`page-number-badge-${idx + 1}`}
                                  className="tabular-nums font-semibold text-slate-700 dark:text-slate-200"
                                >
                                  {pageNumLabel}
                                </span>
                              ) : pageLayout.pageNumberPosition === 'bottom-left' ? (
                                <span>
                                  {pageLayout.footerText.trim() ||
                                    (pageLayout.printTitlePlacement === 'footer' ? doc.title : '')}
                                </span>
                              ) : null}
                            </div>
                          </footer>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {/* Marginal Review Comments Sidebar (Catatan Revisi Dosen / Reviewer) */}
        {showReviewComments && (
          <ReviewCommentsSidebar
            lang={lang}
            comments={reviewComments}
            selectedQuote={selectedQuoteText}
            onAddComment={(quote, body, author) => {
              const newComment: DocReviewComment = {
                id: `rev_${Date.now()}`,
                authorName: author,
                selectedQuote: quote,
                body,
                createdAt: new Date().toISOString(),
                resolved: false,
              };
              updateSettings({
                reviewComments: [newComment, ...reviewComments],
              });
            }}
            onToggleResolve={(id) => {
              updateSettings({
                reviewComments: reviewComments.map((c) =>
                  c.id === id ? { ...c, resolved: !c.resolved } : c
                ),
              });
            }}
            onDeleteComment={(id) => {
              updateSettings({
                reviewComments: reviewComments.filter((c) => c.id !== id),
              });
            }}
            onClose={() => setShowReviewComments(false)}
          />
        )}
      </div>

      {/* Mobile Keyboard-Pinned Format Bar (< 640px): anchored directly above virtual keyboard (or bottom viewport edge) whenever typing OR selecting text */}
      {editorMode === 'clean' &&
        shouldShowMobileSelectionDock({
          viewportWidth: mobileViewportWidth,
          hasTextSelection: Boolean(
            selectedQuoteText.trim() || floatingToolbarPos?.mode === 'mobile-dock'
          ),
          isEditorFocused: isCleanEditorFocused,
          isDismissed: isMobileDockDismissed,
        }) && (
          <RichTextSelectionToolbar
            lang={lang}
            position={{
              mode: 'mobile-dock',
              placement: 'docked',
              top: 0,
              left: 0,
              bottomOffsetPx: mobileKeyboardBottomOffset,
            }}
            activeFontId={pageLayout.fontFamily || 'sans'}
            activeFontSizePt={activeFontSizePt}
            onClose={() => {
              setIsMobileDockDismissed(true);
              setFloatingToolbarPos(null);
            }}
            onAction={(kind, arg) => {
              if (kind === 'reviewComment') {
                setShowReviewComments(true);
                setFloatingToolbarPos(null);
                return;
              }
              if (kind === 'copy') {
                if (
                  selectedQuoteText &&
                  typeof navigator !== 'undefined' &&
                  navigator.clipboard
                ) {
                  void navigator.clipboard.writeText(selectedQuoteText);
                }
                return;
              }
              if (kind === 'clearFormat') {
                if (typeof document !== 'undefined') {
                  document.execCommand('removeFormat');
                  syncCleanDomNow(true);
                }
                return;
              }
              if (kind === 'link') {
                insertSnippet('[', '](https://vz.gay)', selectedQuoteText || 'Tautan');
                return;
              }
              applyCleanInlineOrBlockFormat(kind, arg);
            }}
          />
        )}

      {/* Real-Time Word, Character, Paragraph, Reading Time, Hunspell 12-Language Spell Check & Multi-Page Grid Status Bar */}
      <EditorTextStatusBar
        doc={doc}
        lang={lang}
        liveDocContentOverride={content}
        multiPageGridCols={multiPageGridCols}
        onChangeMultiPageGridCols={(cols) => updatePageLayout({ multiPageGridCols: cols })}
        spellCheckEnabled={spellCheckEnabled}
        spellCheckLang={spellCheckLang}
        spellIssueCount={spellIssues.length}
        onToggleSpellCheck={() =>
          updatePageLayout({ spellCheckEnabled: !spellCheckEnabled })
        }
        onChangeSpellCheckLang={(nextLang) =>
          updatePageLayout({ spellCheckLang: nextLang })
        }
        onOpenManualSpellCheck={() => setSpellCheckModalOpen(true)}
        contextLabel={
          docProfile === 'fixed_md'
            ? 'Profil: Fixed Simplified (.md)'
            : docProfile === 'fixed_complex'
            ? 'Profil: Fixed Complex (Non-.md)'
            : editorMode === 'clean' && autoMarkdownTagging
            ? 'Flexi · Kertas Auto-.md'
            : editorMode === 'clean'
            ? 'Flexi · Kertas Murni'
            : 'Flexi · Kode .md'
        }
      />

      {/* Cross-App Diagram, Chart & Statistics Embed Modal */}
      <CrossAppEmbedModal
        open={crossAppEmbedOpen}
        lang={lang}
        allDocuments={allDocuments}
        onInsertEmbedHtml={(embedHtml) => {
          if (editorMode === 'clean') {
            insertRawHtmlIntoCleanDom(embedHtml);
          } else {
            insertSnippet(`\n${embedHtml}\n`, '', '');
          }
        }}
        onClose={() => setCrossAppEmbedOpen(false)}
      />

      {/* Hunspell 12-Language Spell Check & Dictionary (.dic / .aff / .oxt) Modal */}
      <HunspellSpellCheckModal
        open={spellCheckModalOpen}
        lang={lang}
        content={content}
        spellCheckLang={spellCheckLang}
        onChangeSpellCheckLang={(nextLang) =>
          updatePageLayout({ spellCheckLang: nextLang })
        }
        onReplaceWordInDoc={handleReplaceWordInDocument}
        onClose={() => setSpellCheckModalOpen(false)}
      />

      {/* Dedicated Template Gallery Popup Modal */}
      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialFilter="docs"
        onApplyToCurrentDoc={(payload) => {
          if (typeof payload.docContent === 'string') {
            applyProgrammaticEdit(payload.docContent);
          }
          if (payload.docSettings) {
            updateSettings(payload.docSettings);
          }
        }}
        onClose={() => setTemplatesModalOpen(false)}
      />

      {/* Dedicated VZ Cite (cite.vz.gay) & Mendeley Reference Manager Modal */}
      <CitationManagerModal
        isOpen={citationModalOpen}
        lang={lang}
        docTitle={doc.title}
        citationsConfig={citations}
        onChangeCitationsConfig={(nextCitations) =>
          updateSettings({ citations: nextCitations })
        }
        onInsertInTextCitation={(item, _idx, inText) => {
          const exists = citations.items.some((i) => i.id === item.id);
          const nextItems = exists ? citations.items : [item, ...citations.items];
          updateSettings({
            citations: {
              ...citations,
              items: nextItems,
            },
          });
          insertSnippet(` ${inText} `, '', '');
        }}
        onInsertBibliographyBlock={(bibMd) => {
          updateSettings({
            citations: {
              ...citations,
              autoAppendBibliography: true,
            },
          });
          onChangeContent(`${content.trim()}\n\n${bibMd}\n`);
        }}
        onClose={() => setCitationModalOpen(false)}
      />

      {/* Shared Image Assets (/assets) & Custom Fonts (/fonts) Picker Modal */}
      <CustomFontManagerModal
        open={assetsFontsModalOpen}
        onClose={() => setAssetsFontsModalOpen(false)}
        lang={lang}
        initialSubTab={assetsFontsInitialTab}
        onSelectAsset={handleInsertWorkspaceAsset}
        onSelectFont={(fontFamily) => {
          updatePageLayout({ fontFamily });
        }}
      />
    </div>
  );
}
