import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bold,
  Code,
  Columns,
  Download,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Hash,
  Heading1,
  Heading2,
  Image as ImageIcon,
  Italic,
  LayoutTemplate,
  List,
  ListTree,
  Lock,
  Mail,
  PenLine,
  Plus,
  Quote,
  Replace,
  Search,
  Sigma,
  SlidersHorizontal,
  Sparkles,
  Strikethrough,
  Table,
  Underline,
  X,
} from 'lucide-react';
import { DESK_COPY } from '../../data/i18n';
import { useBufferedTextEditor } from '../../hooks/useBufferedTextEditor';
import type {
  ContactEntry,
  DeskDocument,
  DocCitationsConfig,
  DocCoverPageConfig,
  DocEditorMode,
  DocMailMergeConfig,
  DocMarginPreset,
  DocPageLayoutConfig,
  DocPageNumberFormat,
  DocPageNumberPosition,
  DocPageOrientation,
  DocPaperSize,
  DocProfileMode,
  DocRichSettings,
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
  cleanDomElementToMarkdown,
  countCharacters,
  countWords,
  markdownToSafeHtml,
  stripMarkdownLiteralGuards,
} from '../../utils/markdownEngine';
import {
  compressUploadedImageFile,
  type NextGenImageFormat,
} from '../../utils/mediaCompressor';
import { formatStorageBytes } from '../../utils/storageMeter';
import { formatDocPageNumber, type PrintExportOptions } from '../../utils/pdfPrintEngine';
import { CitationManagerModal } from '../CitationManagerModal';
import { ColorPickerPopover } from '../ColorPickerPopover';
import { CustomFontManagerModal } from '../CustomFontManagerModal';
import { DynamicTocSidebar } from '../DynamicTocSidebar';
import { EditorTextStatusBar } from '../EditorTextStatusBar';
import { EmojiSymbolPicker } from '../EmojiSymbolPicker';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import {
  parseMarkdownTocHeadings,
  type TocHeadingItem,
} from '../../utils/tocAndMetricsEngine';
import { addWorkspaceAssetFile, getWorkspaceAssetUrl } from '../../utils/workspaceAssets';

interface DocsEditorProps {
  doc: DeskDocument;
  lang: Language;
  contacts?: ContactEntry[];
  onChangeContent: (content: string) => void;
  onChangeDocSettings?: (docSettings: DocRichSettings) => void;
  onPatchDocument?: (patch: Partial<DeskDocument>) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}

type ViewMode = 'write' | 'split' | 'preview';
type RibbonTab = 'home' | 'insert' | 'layout' | 'references' | 'mailings' | 'export';

export function DocsEditor({
  doc,
  lang,
  contacts = [],
  onChangeContent,
  onChangeDocSettings,
  onPatchDocument,
  onOpenPrintPreview,
}: DocsEditorProps) {
  const t = DESK_COPY[lang].editors.docs;
  const externalContent = doc.docContent ?? '';
  const settings: DocRichSettings = doc.docSettings ?? {};
  const pageLayout: DocPageLayoutConfig = {
    ...DEFAULT_DOC_PAGE_LAYOUT,
    ...(settings.pageLayout || {}),
  };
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
    debounceMs: 160,
  });

  const docProfile: DocProfileMode = pageLayout.docProfile || 'flexi';
  const editorMode: DocEditorMode =
    docProfile === 'fixed_complex'
      ? 'clean'
      : pageLayout.editorMode ||
        (docProfile === 'fixed_md' || externalContent.trim().startsWith('#')
          ? 'markdown'
          : 'clean');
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
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [citationModalOpen, setCitationModalOpen] = useState(false);
  const [assetsFontsModalOpen, setAssetsFontsModalOpen] = useState(false);
  const [assetsFontsInitialTab, setAssetsFontsInitialTab] = useState<'assets' | 'fonts'>('assets');
  const [autoTagNotice, setAutoTagNotice] = useState<string | null>(null);
  const [customFonts, setCustomFonts] = useState<UserCustomFont[]>(() => loadUserCustomFonts());
  const cleanEditableRef = useRef<HTMLDivElement | null>(null);
  const [cleanHydrateTick, setCleanHydrateTick] = useState(0);
  const isCleanLocalInputRef = useRef(false);
  const lastCleanDomMarkdownRef = useRef<string | null>(null);
  const lastHydratedContextRef = useRef<string>('');

  // Hydrate Clean Paper rendered surface ONLY on doc switch, mode switch into clean, or explicit programmatic edits.
  // Never overwrite innerHTML while the user is actively typing or when buffered autosave echoes back local edits (fixes 0.5s cursor jump).
  useEffect(() => {
    if (editorMode !== 'clean') return;
    const el = cleanEditableRef.current;
    if (!el) return;

    const contextKey = `${doc.id}:${editorMode}:${docProfile}:${autoMarkdownTagging}:${cleanHydrateTick}`;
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
      el.innerHTML = html;
    }
  }, [doc.id, editorMode, docProfile, autoMarkdownTagging, cleanHydrateTick, content]);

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
    if (!autoMarkdownTagging) return;
    if (e.key !== ' ' && e.key !== 'Enter') return;
    if (typeof window === 'undefined') return;

    const sel = window.getSelection();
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

  const insertSnippet = (prefix: string, suffix = '', fallback = 'Teks') => {
    if (editorMode === 'clean') {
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
      const sep = base ? '\n\n' : '';
      const next = `${base}${sep}${prefix}${selectedText}${suffix}`;
      isCleanLocalInputRef.current = false;
      const normalizedNext = autoMarkdownTagging ? stripMarkdownLiteralGuards(next) : next;
      lastCleanDomMarkdownRef.current = normalizedNext;
      if (cleanEditableRef.current) {
        cleanEditableRef.current.innerHTML = normalizedNext.trim()
          ? markdownToSafeHtml(normalizedNext)
          : '';
      }
      applyProgrammaticEdit(next);
      setCleanHydrateTick((n) => n + 1);
      return;
    }
    const el = textareaRef.current;
    if (!el) {
      applyProgrammaticEdit(`${content}\n${prefix}${fallback}${suffix}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end) || fallback;
    const next = `${content.slice(0, start)}${prefix}${selected}${suffix}${content.slice(end)}`;
    const cursor = start + prefix.length + selected.length + suffix.length;
    applyProgrammaticEdit(next, cursor);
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
    if (complexity.isComplexLockMd) return;
    downloadTextFile(
      slugifyFilename(doc.title, 'md'),
      content,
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

  const marginPaddingClass =
    pageLayout.margins === 'narrow'
      ? 'p-4 sm:p-6'
      : pageLayout.margins === 'wide'
      ? 'p-7 sm:p-14'
      : 'p-5 sm:p-10';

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

  return (
    <div className="flex flex-col h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden">
      {/* Categorized Office / Google Docs Ribbon Tabs */}
      <div className="px-3 sm:px-6 pt-1.5 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2 no-print">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'home', idLabel: 'Beranda', enLabel: 'Home' },
              { id: 'insert', idLabel: 'Sisipkan', enLabel: 'Insert' },
              { id: 'layout', idLabel: 'Tata Letak', enLabel: 'Page Layout' },
              { id: 'references', idLabel: 'Referensi', enLabel: 'References' },
              { id: 'mailings', idLabel: 'Surat Massal', enLabel: 'Mailings' },
              { id: 'export', idLabel: 'Ekspor & Cetak', enLabel: 'Export & Print' },
            ] as const
          ).map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setActiveRibbonTab(tabItem.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeRibbonTab === tabItem.id
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-blue-50/40 dark:bg-blue-500/10'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {lang === 'id' ? tabItem.idLabel : tabItem.enLabel}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 pb-1.5 shrink-0">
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

          {!complexity.isComplexLockMd && (
            <button
              type="button"
              data-testid="docs-toolbar-save-md-btn"
              onClick={handleExportMd}
              title={lang === 'id' ? 'Simpan sebagai berkas Markdown (.md)' : 'Save as Markdown (.md)'}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50/80 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Simpan .md' : 'Save .md'}</span>
            </button>
          )}

          <PrintExportButtons
            doc={doc}
            lang={lang}
            onOpenPrintPreview={onOpenPrintPreview}
          />
        </div>
      </div>

      {/* Active Ribbon Tab Controls */}
      <div className="px-3 sm:px-6 py-2 bg-[#FAFAFA] dark:bg-[#0E1117] border-b border-slate-200 dark:border-[#232732] text-xs no-print">
        {activeRibbonTab === 'home' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Font Family (Built-in + Shared Custom Fonts) */}
            <select
              aria-label="Jenis Font"
              value={pageLayout.fontFamily || 'sans'}
              onChange={(e) => updatePageLayout({ fontFamily: e.target.value })}
              className="px-2 py-1 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs max-w-[140px]"
            >
              <optgroup label="Font Bawaan">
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

            {/* Font Size */}
            <select
              aria-label="Ukuran Font"
              value={activeFontSizePt}
              onChange={(e) => updatePageLayout({ fontSizePt: Number(e.target.value) })}
              className="px-2 py-1 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono"
            >
              {[10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 36].map((pt) => (
                <option key={pt} value={pt}>
                  {pt}pt
                </option>
              ))}
            </select>

            <div className="h-4 w-px bg-slate-200 dark:bg-[#232732] mx-0.5" />

            <button type="button" onClick={() => insertSnippet('# ', '', 'Judul Utama')} title="Heading 1" className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"><Heading1 className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => insertSnippet('## ', '', 'Subjudul')} title="Heading 2" className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"><Heading2 className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => insertSnippet('**', '**', 'teks tebal')} title="Tebal (Bold)" className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"><Bold className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => insertSnippet('*', '*', 'teks miring')} title="Miring (Italic)" className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"><Italic className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => insertSnippet('<u>', '</u>', 'garis bawah')} title="Garis Bawah (Underline)" className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"><Underline className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => insertSnippet('~~', '~~', 'coret')} title="Coret (Strikethrough)" className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"><Strikethrough className="w-3.5 h-3.5" /></button>
            <button
              type="button"
              onClick={() => insertSnippet('<span style="text-decoration:line-through double">', '</span>', 'coret ganda')}
              title={lang === 'id' ? 'Coret Ganda (Double Strikethrough)' : 'Double Strikethrough'}
              className="px-1.5 py-1 rounded-md text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer line-through decoration-double"
            >
              S═
            </button>
            <button type="button" onClick={() => insertSnippet('- ', '', 'Butir daftar')} title="Daftar Poin" className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"><List className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => insertSnippet('> ', '', 'Kutipan penting')} title="Kutipan" className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"><Quote className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => insertSnippet('`', '`', 'kode')} title="Kode Inline" className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1C202B] cursor-pointer"><Code className="w-3.5 h-3.5" /></button>

            <div className="h-4 w-px bg-slate-200 dark:bg-[#232732] mx-0.5" />

            {/* Text Color & Highlight Color (HEX/RGB/CMYK + Eyedropper) */}
            <ColorPickerPopover
              label={lang === 'id' ? 'Teks' : 'Text'}
              value={pageLayout.textColor || '#0f172a'}
              onChange={(color) => {
                updatePageLayout({ textColor: color });
              }}
              compact
            />
            <ColorPickerPopover
              label={lang === 'id' ? 'Sorot' : 'Highlight'}
              value={pageLayout.highlightColor || '#fef08a'}
              onChange={(color) => {
                updatePageLayout({ highlightColor: color });
                insertSnippet(`<mark style="background:${color};padding:0 3px;border-radius:3px">`, '</mark>', 'sorotan');
              }}
              compact
            />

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
              <span>{lang === 'id' ? 'Daftar Isi (TOC)' : 'TOC'}</span>
              <span className="font-mono text-[10px] tabular-nums opacity-75">
                ({headingsOutline.length})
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
        )}

        {activeRibbonTab === 'insert' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  insertSnippet(
                    '\n| Kolom A | Kolom B | Kolom C |\n| :--- | :--- | :--- |\n| Data 1 | Data 2 | Data 3 |\n',
                    '',
                    ''
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 cursor-pointer"
              >
                <Table className="w-3.5 h-3.5 text-blue-600" />
                <span>{lang === 'id' ? 'Tabel' : 'Table'}</span>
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
              <button
                type="button"
                onClick={() => insertSnippet('\n\n<!-- pagebreak -->\n\n', '', '')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 cursor-pointer"
              >
                + Page Break
              </button>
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
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  ✓ {mediaCompressionBadge}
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
                    className="flex-1 px-2 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                  >
                    <option value="a4">A4 (210 × 297 mm)</option>
                    <option value="f4">F4 / Folio (215 × 330 mm)</option>
                    <option value="letter">Letter (216 × 279 mm)</option>
                    <option value="legal">Legal (216 × 356 mm)</option>
                    <option value="a3">A3 (297 × 420 mm)</option>
                    <option value="a5">A5 (148 × 210 mm)</option>
                    <option value="b5">B5 (176 × 250 mm)</option>
                    <option value="custom">{lang === 'id' ? 'Custom (mm)' : 'Custom (mm)'}</option>
                  </select>
                  <select
                    value={pageLayout.orientation}
                    onChange={(e) =>
                      updatePageLayout({ orientation: e.target.value as DocPageOrientation })
                    }
                    className="px-2 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                  >
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </div>
                {pageLayout.paperSize === 'custom' && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
                    <input
                      type="number"
                      min={100}
                      max={420}
                      value={pageLayout.customWidthMm || 210}
                      onChange={(e) => updatePageLayout({ customWidthMm: Number(e.target.value) })}
                      className="w-16 px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] font-mono"
                      title="Lebar (mm)"
                    />
                    <span>×</span>
                    <input
                      type="number"
                      min={120}
                      max={594}
                      value={pageLayout.customHeightMm || 297}
                      onChange={(e) => updatePageLayout({ customHeightMm: Number(e.target.value) })}
                      className="w-16 px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] font-mono"
                      title="Tinggi (mm)"
                    />
                    <span className="font-mono text-slate-400">mm</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  {lang === 'id' ? 'Margin, Kolom & Spasi' : 'Margins, Columns & Spacing'}
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={pageLayout.margins}
                    onChange={(e) =>
                      updatePageLayout({ margins: e.target.value as DocMarginPreset })
                    }
                    className="flex-1 px-2 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                  >
                    <option value="normal">Normal (2.54 cm)</option>
                    <option value="narrow">Sempit (1.27 cm)</option>
                    <option value="wide">Lebar (3.18 cm)</option>
                  </select>
                  <select
                    value={pageLayout.columns}
                    onChange={(e) =>
                      updatePageLayout({ columns: Number(e.target.value) === 2 ? 2 : 1 })
                    }
                    className="px-2 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                  >
                    <option value={1}>1 Kol</option>
                    <option value={2}>2 Kol</option>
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
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  {lang === 'id' ? 'Header, Footer & Judul Ekspor' : 'Header, Footer & Export Title'}
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={pageLayout.headerText}
                    onChange={(e) => updatePageLayout({ headerText: e.target.value })}
                    placeholder="Header..."
                    className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                  />
                  <input
                    type="text"
                    value={pageLayout.footerText}
                    onChange={(e) => updatePageLayout({ footerText: e.target.value })}
                    placeholder="Footer..."
                    className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                  />
                  <select
                    aria-label={lang === 'id' ? 'Posisi Judul saat Ekspor/Cetak' : 'Export Title Placement'}
                    value={pageLayout.printTitlePlacement || 'footer'}
                    onChange={(e) =>
                      updatePageLayout({
                        printTitlePlacement: e.target.value as 'none' | 'header' | 'footer',
                      })
                    }
                    className="px-2 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                  >
                    <option value="footer">{lang === 'id' ? 'Judul: Footer' : 'Title: Footer'}</option>
                    <option value="header">{lang === 'id' ? 'Judul: Header' : 'Title: Header'}</option>
                    <option value="none">{lang === 'id' ? 'Tanpa Judul' : 'No Title'}</option>
                  </select>
                </div>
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
              <button
                type="button"
                disabled={complexity.isComplexLockMd}
                onClick={handleExportMd}
                data-testid="docs-export-md-btn"
                title={
                  complexity.isComplexLockMd
                    ? `Dikunci: ${complexity.reasonsId.join(', ')}`
                    : 'Markdown (.md)'
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
                  complexity.isComplexLockMd
                    ? 'border-amber-300 bg-amber-50/70 text-amber-800 opacity-75 cursor-not-allowed'
                    : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:bg-slate-100 cursor-pointer'
                }`}
              >
                {complexity.isComplexLockMd ? <Lock className="w-3.5 h-3.5 text-amber-600" /> : <Download className="w-3.5 h-3.5" />}
                <span>Markdown (.md)</span>
              </button>
            </div>
            {complexity.isComplexLockMd && (
              <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
                <SlidersHorizontal className="w-3 h-3 inline mr-1" />
                .md dikunci karena format kaya aktif → gunakan .odt / .doc / .rtf / PDF
              </span>
            )}
          </div>
        )}
      </div>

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
          />
        )}

        {editorMode === 'clean' ? (
          /* Clean Paper Mode: Google Docs-style rendered paper canvas — blank by default, renders Markdown seamlessly without losing content */
          <div className="flex-1 min-w-0 overflow-y-auto editor-scroll-guard bg-[#F1F5F9] dark:bg-[#0E1117] p-4 sm:p-8">
            <article
              style={{
                ...customPaperStyle,
                fontFamily: activeFontCss,
                fontSize: `${activeFontSizePt}pt`,
                color: pageLayout.textColor || undefined,
              }}
              className={`relative ${paperMaxWidthClass} mx-auto min-h-[760px] rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] ${marginPaddingClass} flex flex-col justify-between shadow-xs`}
            >
              {(pageLayout.headerText.trim() ||
                pageLayout.printTitlePlacement === 'header' ||
                pageLayout.pageNumberPosition.startsWith('top-')) && (
                <header className="pb-2.5 mb-3 border-b border-slate-200 dark:border-[#232732] grid grid-cols-3 items-center gap-2 text-[11px] font-mono text-slate-500">
                  <div className="truncate text-left">
                    {pageLayout.pageNumberPosition === 'top-left' ? (
                      <span data-testid="page-number-badge-1" className="font-semibold text-slate-700 dark:text-slate-200">
                        {formatPageNumberLabel(1, Math.max(1, pages.length))}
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
                      <span data-testid="page-number-badge-1" className="font-semibold text-slate-700 dark:text-slate-200">
                        {formatPageNumberLabel(1, Math.max(1, pages.length))}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-right">
                    {pageLayout.pageNumberPosition === 'top-right' ? (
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
                {autoTagNotice && (
                  <div
                    data-testid="docs-autotag-toast"
                    className="mb-2 self-end px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[11px] font-mono text-blue-700 dark:text-blue-300"
                  >
                    {autoTagNotice}
                  </div>
                )}
                {!content.trim() && (
                  <div
                    aria-hidden="true"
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
                  role="textbox"
                  aria-multiline="true"
                  aria-label={doc.title}
                  onKeyDown={handleCleanPaperAutoMarkdownKeyDown}
                  onInput={(e) => {
                    isCleanLocalInputRef.current = true;
                    const md = cleanDomElementToMarkdown(e.currentTarget, {
                      preserveLiteralParagraphPrefixes: !autoMarkdownTagging,
                    });
                    lastCleanDomMarkdownRef.current = md;
                    handleBufferedChange(md);
                  }}
                  style={{
                    fontFamily: activeFontCss,
                    fontSize: `${activeFontSizePt}pt`,
                    lineHeight: pageLayout.lineSpacing || '1.5',
                  }}
                  className="vz-doc-preview flex-1 w-full min-h-[600px] bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none editor-scroll-guard"
                />
              </div>

              {(pageLayout.footerText.trim() ||
                (pageLayout.printTitlePlacement ?? 'footer') === 'footer' ||
                pageLayout.pageNumberPosition.startsWith('bottom-')) && (
                <footer className="pt-2.5 mt-3 border-t border-slate-200 dark:border-[#232732] grid grid-cols-3 items-center gap-2 text-[11px] font-mono text-slate-500">
                  <div className="truncate text-left">
                    {pageLayout.pageNumberPosition === 'bottom-left' ? (
                      <span data-testid="page-number-badge-1" className="font-semibold text-slate-700 dark:text-slate-200">
                        {formatPageNumberLabel(1, Math.max(1, pages.length))}
                      </span>
                    ) : (
                      <span>
                        {pageLayout.footerText.trim() ||
                          ((pageLayout.printTitlePlacement ?? 'footer') === 'footer' ? doc.title : '')}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-center">
                    {pageLayout.pageNumberPosition === 'bottom-center' && (
                      <span data-testid="page-number-badge-1" className="font-semibold text-slate-700 dark:text-slate-200">
                        {formatPageNumberLabel(1, Math.max(1, pages.length))}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-right">
                    {pageLayout.pageNumberPosition === 'bottom-right' ? (
                      <span data-testid="page-number-badge-1" className="font-semibold text-slate-700 dark:text-slate-200">
                        {formatPageNumberLabel(1, Math.max(1, pages.length))}
                      </span>
                    ) : pageLayout.pageNumberPosition === 'bottom-left' ? (
                      <span>
                        {pageLayout.footerText.trim() ||
                          ((pageLayout.printTitlePlacement ?? 'footer') === 'footer' ? doc.title : '')}
                      </span>
                    ) : null}
                  </div>
                </footer>
              )}
            </article>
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
                  spellCheck={false}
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
                <div className="p-4 sm:p-8 space-y-6">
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
                            pageLayout.columns === 2 ? 'sm:columns-2 sm:gap-8' : ''
                          }`}
                          dangerouslySetInnerHTML={{ __html: pageHtml }}
                        />

                        {(pageLayout.footerText.trim() ||
                          (pageLayout.printTitlePlacement ?? 'footer') === 'footer' ||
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
                                    ((pageLayout.printTitlePlacement ?? 'footer') === 'footer'
                                      ? doc.title
                                      : '')}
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
                                    ((pageLayout.printTitlePlacement ?? 'footer') === 'footer'
                                      ? doc.title
                                      : '')}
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
      </div>

      {/* Real-Time Word, Character, Paragraph & Reading Time Status Bar */}
      <EditorTextStatusBar
        doc={doc}
        lang={lang}
        liveDocContentOverride={content}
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
