import { useMemo, useRef, useState } from 'react';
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
  Printer,
  Quote,
  Replace,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table,
  Trash2,
  X,
} from 'lucide-react';
import { DESK_COPY } from '../../data/i18n';
import type {
  ContactEntry,
  DeskDocument,
  DocCitationsConfig,
  DocCoverPageConfig,
  DocMailMergeConfig,
  DocMarginPreset,
  DocPageLayoutConfig,
  DocPageNumberFormat,
  DocPageNumberPosition,
  DocPageOrientation,
  DocPaperSize,
  DocRichSettings,
  Language,
} from '../../types/desk';
import { triggerPrintDialog } from '../../utils/browserCompat';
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
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import {
  downloadOdt,
  downloadRtf,
  richDocToWordHtml,
} from '../../utils/exportFormats';
import { countCharacters, countWords, markdownToSafeHtml } from '../../utils/markdownEngine';
import {
  compressUploadedImageFile,
  type NextGenImageFormat,
} from '../../utils/mediaCompressor';
import { CitationManagerModal } from '../CitationManagerModal';
import { TemplatesModal } from '../TemplatesModal';

interface DocsEditorProps {
  doc: DeskDocument;
  lang: Language;
  contacts?: ContactEntry[];
  onChangeContent: (content: string) => void;
  onChangeDocSettings?: (docSettings: DocRichSettings) => void;
  onPatchDocument?: (patch: Partial<DeskDocument>) => void;
}

type ViewMode = 'write' | 'split' | 'preview';
type RibbonPanel = 'none' | 'page_layout' | 'cover' | 'mailings' | 'media';

export function DocsEditor({
  doc,
  lang,
  contacts = [],
  onChangeContent,
  onChangeDocSettings,
  onPatchDocument,
}: DocsEditorProps) {
  const t = DESK_COPY[lang].editors.docs;
  const content = doc.docContent ?? '';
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

  const [mode, setMode] = useState<ViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'write' : 'split'
  );
  const [ribbonPanel, setRibbonPanel] = useState<RibbonPanel>('none');
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [citationModalOpen, setCitationModalOpen] = useState(false);

  // LibreOffice / Word / Google Docs productivity tools
  const [showOutline, setShowOutline] = useState(false);
  const [showFindReplace, setShowFindReplace] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [replaceFeedback, setReplaceFeedback] = useState<string | null>(null);

  // Media compression state
  const [targetImageFormat, setTargetImageFormat] = useState<NextGenImageFormat>('avif');
  const [mediaCompressionBadge, setMediaCompressionBadge] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [compressingMedia, setCompressingMedia] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const headingsOutline = useMemo(() => {
    const lines = content.split(/\r?\n/);
    const items: Array<{ level: number; text: string; lineIndex: number }> = [];
    lines.forEach((line, idx) => {
      const m = line.match(/^(#{1,3})\s+(.+)$/);
      if (m) {
        items.push({ level: m[1].length, text: m[2].trim(), lineIndex: idx });
      }
    });
    return items;
  }, [content]);

  const jumpToHeadingLine = (lineIndex: number) => {
    const el = textareaRef.current;
    if (!el) return;
    const lines = content.split(/\r?\n/);
    let pos = 0;
    for (let i = 0; i < lineIndex && i < lines.length; i++) {
      pos += lines[i].length + 1;
    }
    el.focus();
    el.setSelectionRange(pos, pos);
    const approxLineHeight = 22;
    el.scrollTop = Math.max(0, lineIndex * approxLineHeight - 80);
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
    onChangeContent(content.replace(regex, replaceQuery));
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
    const el = textareaRef.current;
    if (!el) {
      onChangeContent(`${content}\n${prefix}${fallback}${suffix}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end) || fallback;
    const next = `${content.slice(0, start)}${prefix}${selected}${suffix}${content.slice(end)}`;
    onChangeContent(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + prefix.length + selected.length + suffix.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const handleUploadCompressedImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaError(null);
    setCompressingMedia(true);
    try {
      const compressed = await compressUploadedImageFile(file, {
        targetFormat: targetImageFormat,
        quality: 0.82,
        maxDimension: 1200,
      });
      setMediaCompressionBadge(compressed.summaryBadge);
      const cleanAlt = file.name.replace(/\.[^.]+$/, '').replace(/[\]()]/g, '');
      insertSnippet(`\n![${cleanAlt} (${compressed.actualFormatLabel})](${compressed.dataUrl})\n`, '', '');
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Gagal mengompresi gambar.');
    } finally {
      setCompressingMedia(false);
      e.target.value = '';
    }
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
    if (pageLayout.pageNumberFormat === 'page_x_of_y') {
      return lang === 'id'
        ? `Halaman ${pageIdx1Based} dari ${totalPages}`
        : `Page ${pageIdx1Based} of ${totalPages}`;
    }
    return `${pageIdx1Based}`;
  };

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

  return (
    <div className="flex flex-col h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden">
      {/* Primary Toolbar */}
      <div className="px-3 sm:px-6 py-2 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] mobile-toolbar-scroll flex md:flex-wrap items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-1.5 shrink-0">
          {/* View Mode Segmented Control */}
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
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  mode === id
                    ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="h-4 w-px bg-slate-200 dark:bg-[#232732] mx-1" />

          {/* Markdown Formatting Quick Actions */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => insertSnippet('# ', '', 'Judul Utama')}
              title="Heading 1"
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              <Heading1 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => insertSnippet('## ', '', 'Subjudul')}
              title="Heading 2"
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              <Heading2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => insertSnippet('**', '**', 'teks tebal')}
              title="Bold"
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              <Bold className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => insertSnippet('*', '*', 'teks miring')}
              title="Italic"
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              <Italic className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => insertSnippet('- ', '', 'Butir daftar')}
              title="Bullet List"
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => insertSnippet('> ', '', 'Kutipan penting')}
              title="Quote"
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              <Quote className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => insertSnippet('`', '`', 'kode')}
              title="Inline Code"
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              <Code className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                insertSnippet(
                  '\n| Kolom A | Kolom B | Kolom C |\n| :--- | :--- | :--- |\n| Data 1 | Data 2 | Data 3 |\n',
                  '',
                  ''
                )
              }
              title={lang === 'id' ? 'Sisipkan Tabel Markdown' : 'Insert Markdown Table'}
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              <Table className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                insertSnippet(
                  '[^1]\n\n[^1]: ',
                  '',
                  lang === 'id' ? 'Catatan kaki referensi' : 'Footnote reference note'
                )
              }
              title={lang === 'id' ? 'Sisipkan Catatan Kaki (Footnote)' : 'Insert Footnote'}
              className="px-1.5 py-1 rounded-md text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              fn¹
            </button>
            <button
              type="button"
              onClick={() => setShowOutline((v) => !v)}
              title={lang === 'id' ? 'Garis Besar Dokumen / Daftar Isi (Outline)' : 'Document Outline (TOC)'}
              className={`p-1.5 rounded-md cursor-pointer ${
                showOutline
                  ? 'bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <ListTree className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowFindReplace((v) => !v)}
              title={lang === 'id' ? 'Cari & Ganti Teks (Find & Replace)' : 'Find & Replace'}
              className={`p-1.5 rounded-md cursor-pointer ${
                showFindReplace
                  ? 'bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <Replace className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right: Stats & Export Formats (with Smart .md Lock!) */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden xl:flex items-center gap-3 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums mr-1">
            <span>
              {words} {t.words} · ~{Math.max(1, Math.ceil(words / 200))}m
            </span>
            <span>·</span>
            <span>
              {chars} {t.chars}
            </span>
          </div>

          <button
            type="button"
            onClick={() => downloadOdt(doc.title, content, settings)}
            title="LibreOffice / OpenDocument Text (.odt)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>.odt</span>
          </button>

          <button
            type="button"
            onClick={handleExportWordDoc}
            title="Microsoft Word (.doc)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100 cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>.doc</span>
          </button>

          <button
            type="button"
            onClick={() => downloadRtf(doc.title, content, settings)}
            title="Rich Text Format (.rtf)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>.rtf</span>
          </button>

          {/* Smart .md Export Button: Automatically locked when complex Word/Office features are active */}
          <button
            type="button"
            disabled={complexity.isComplexLockMd}
            onClick={handleExportMd}
            data-testid="docs-export-md-btn"
            title={
              complexity.isComplexLockMd
                ? lang === 'id'
                  ? `Dikunci: Dokumen memakai fitur kompleks (${complexity.reasonsId.join(
                      ', '
                    )}). Unduh dalam bentuk Office (.doc), OpenDocument (.odt), .rtf, atau Ekspor PDF.`
                  : `Locked: Document uses complex layout features (${complexity.reasonsEn.join(
                      ', '
                    )}). Download as Office (.doc), OpenDocument (.odt), .rtf, or Export PDF.`
                : 'Markdown (.md)'
            }
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap ${
              complexity.isComplexLockMd
                ? 'border-amber-300/80 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 opacity-75 cursor-not-allowed'
                : 'border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer'
            }`}
          >
            {complexity.isComplexLockMd ? (
              <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>.md</span>
          </button>

          <button
            type="button"
            onClick={() => triggerPrintDialog()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-blue-500 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t.printPdf}</span>
          </button>
        </div>
      </div>

      {/* Secondary Office Ribbon Bar: Dedicated Template Popup Tab + Page Layout + Cover + References (cite.vz.gay) + Mailings + Compressed Media */}
      <div className="px-3 sm:px-6 py-1.5 bg-[#FAFAFA] dark:bg-[#0E1117] border-b border-slate-200 dark:border-[#232732] mobile-toolbar-scroll flex items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-1.5 shrink-0">
          {/* 1. Dedicated Template Tab -> Opens Popup Modal */}
          <button
            type="button"
            onClick={() => setTemplatesModalOpen(true)}
            data-testid="open-templates-modal-btn"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Galeri Template' : 'Template Gallery'}</span>
          </button>

          {/* 2. Page Layout & Page Numbers */}
          <button
            type="button"
            onClick={() =>
              updatePageLayout({
                pageNumberPosition:
                  pageLayout.pageNumberPosition === 'none' ? 'bottom-right' : 'none',
              })
            }
            data-testid="toggle-page-numbers-btn"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
              pageLayout.pageNumberPosition !== 'none'
                ? 'border-emerald-500/70 bg-emerald-50/80 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:border-blue-500'
            }`}
          >
            <Hash className="w-3.5 h-3.5" />
            <span>
              {pageLayout.pageNumberPosition !== 'none'
                ? lang === 'id'
                  ? 'Nomor Halaman: Aktif'
                  : 'Page Numbers: On'
                : lang === 'id'
                ? 'Tanpa Halaman (Pageless)'
                : 'No Page Numbers'}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setRibbonPanel((prev) => (prev === 'page_layout' ? 'none' : 'page_layout'))
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
              ribbonPanel === 'page_layout'
                ? 'border-blue-500 bg-blue-50/80 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:border-blue-500'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>
              {lang === 'id' ? 'Tata Letak & Tipografi' : 'Page Layout & Typography'}
            </span>
          </button>

          {/* 3. Cover Page */}
          <button
            type="button"
            onClick={() => setRibbonPanel((prev) => (prev === 'cover' ? 'none' : 'cover'))}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
              ribbonPanel === 'cover' || coverPage.enabled
                ? 'border-blue-500 bg-blue-50/80 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:border-blue-500'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {lang === 'id' ? 'Halaman Sampul (Cover)' : 'Cover Page'}
              {coverPage.enabled ? ' ✓' : ''}
            </span>
          </button>

          {/* 4. References & Mendeley / cite.vz.gay */}
          <button
            type="button"
            onClick={() => setCitationModalOpen(true)}
            data-testid="open-citation-modal-btn"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
              settings.citations && settings.citations.items.length > 0
                ? 'border-emerald-500/60 bg-emerald-50/80 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:border-blue-500'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>
              {lang === 'id'
                ? 'Referensi & Mendeley (cite.vz.gay)'
                : 'References & Mendeley (cite.vz.gay)'}
            </span>
          </button>

          {/* 5. Mailings / Mail Merge */}
          <button
            type="button"
            onClick={() =>
              setRibbonPanel((prev) => (prev === 'mailings' ? 'none' : 'mailings'))
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
              ribbonPanel === 'mailings' || mailMerge.enabled
                ? 'border-blue-500 bg-blue-50/80 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:border-blue-500'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>
              {lang === 'id' ? 'Surat Massal (Mailings)' : 'Mailings (Mail Merge)'}
              {mailMerge.enabled ? ' ✓' : ''}
            </span>
          </button>

          {/* 6. Compressed Media (WebP / AVIF / JPEG XL) */}
          <button
            type="button"
            onClick={() => setRibbonPanel((prev) => (prev === 'media' ? 'none' : 'media'))}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
              ribbonPanel === 'media'
                ? 'border-blue-500 bg-blue-50/80 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:border-blue-500'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>
              {lang === 'id' ? 'Media Hemat R2 (AVIF/WebP/JXL)' : 'R2 Media (AVIF/WebP/JXL)'}
            </span>
          </button>
        </div>

        {complexity.isComplexLockMd && (
          <div className="hidden lg:inline-flex items-center gap-1.5 font-mono text-[11px] text-amber-700 dark:text-amber-300 shrink-0">
            <Lock className="w-3 h-3" />
            <span>
              {lang === 'id'
                ? '.md dikunci (Format Kompleks Aktif → Unduh .odt / .doc / .rtf / PDF)'
                : '.md locked (Complex Layout Active → Use .odt / .doc / .rtf / PDF)'}
            </span>
          </div>
        )}
      </div>

      {/* Expandable Ribbon Configuration Drawer */}
      {ribbonPanel !== 'none' && (
        <div className="px-3 sm:px-6 py-3 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] text-xs no-print">
          {ribbonPanel === 'page_layout' && (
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
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                  >
                    <option value="a4">A4 (210 × 297 mm)</option>
                    <option value="letter">US Letter</option>
                    <option value="legal">Legal</option>
                  </select>
                  <select
                    value={pageLayout.orientation}
                    onChange={(e) =>
                      updatePageLayout({ orientation: e.target.value as DocPageOrientation })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                  >
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  {lang === 'id' ? 'Margin & Kolom' : 'Margins & Columns'}
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={pageLayout.margins}
                    onChange={(e) =>
                      updatePageLayout({ margins: e.target.value as DocMarginPreset })
                    }
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                  >
                    <option value="normal">Normal (2.54 cm)</option>
                    <option value="narrow">Narrow (1.27 cm)</option>
                    <option value="wide">Wide (3.18 cm)</option>
                  </select>
                  <select
                    value={pageLayout.columns}
                    onChange={(e) =>
                      updatePageLayout({ columns: Number(e.target.value) === 2 ? 2 : 1 })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                  >
                    <option value={1}>1 Kolom</option>
                    <option value={2}>2 Kolom (Jurnal)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  {lang === 'id' ? 'Font & Spasi Baris (Word/Writer)' : 'Font & Line Spacing'}
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={pageLayout.fontFamily || 'sans'}
                    onChange={(e) =>
                      updatePageLayout({
                        fontFamily: e.target.value as 'sans' | 'serif' | 'mono',
                      })
                    }
                    className="flex-1 px-2 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                  >
                    <option value="sans">Sans-Serif (Modern)</option>
                    <option value="serif">Serif (Skripsi / Jurnal)</option>
                    <option value="mono">Monospace (Teknis)</option>
                  </select>
                  <select
                    value={pageLayout.lineSpacing || '1.5'}
                    onChange={(e) =>
                      updatePageLayout({
                        lineSpacing: e.target.value as '1.0' | '1.15' | '1.5' | '2.0',
                      })
                    }
                    className="px-2 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                  >
                    <option value="1.0">Spasi 1.0</option>
                    <option value="1.15">Spasi 1.15</option>
                    <option value="1.5">Spasi 1.5</option>
                    <option value="2.0">Spasi 2.0 (Ganda)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  {lang === 'id' ? 'Watermark Halaman (Opsional)' : 'Page Watermark (Optional)'}
                </label>
                <input
                  type="text"
                  value={pageLayout.watermarkText || ''}
                  onChange={(e) => updatePageLayout({ watermarkText: e.target.value })}
                  placeholder={lang === 'id' ? 'Contoh: DRAF / RAHASIA' : 'e.g. DRAFT / CONFIDENTIAL'}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  {lang === 'id'
                    ? 'Nomor Halaman & Tanpa Halaman'
                    : 'Page Numbers & Page-less Mode'}
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={pageLayout.pageNumberPosition}
                    onChange={(e) =>
                      updatePageLayout({
                        pageNumberPosition: e.target.value as DocPageNumberPosition,
                      })
                    }
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                  >
                    <option value="none">
                      {lang === 'id' ? 'Tanpa Nomor Halaman (Pageless)' : 'No Page Numbers'}
                    </option>
                    <option value="bottom-right">
                      {lang === 'id' ? 'Kanan Bawah' : 'Bottom Right'}
                    </option>
                    <option value="bottom-center">
                      {lang === 'id' ? 'Tengah Bawah' : 'Bottom Center'}
                    </option>
                    <option value="top-right">
                      {lang === 'id' ? 'Kanan Atas' : 'Top Right'}
                    </option>
                  </select>
                  <select
                    value={pageLayout.pageNumberFormat}
                    onChange={(e) =>
                      updatePageLayout({
                        pageNumberFormat: e.target.value as DocPageNumberFormat,
                      })
                    }
                    className="px-2 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                  >
                    <option value="page_x_of_y">Hal X dari Y</option>
                    <option value="number">1, 2, 3</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  {lang === 'id' ? 'Header / Footer & Pemisah Halaman' : 'Header / Footer & Page Break'}
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={pageLayout.headerText}
                    onChange={(e) => updatePageLayout({ headerText: e.target.value })}
                    placeholder="Teks Header..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                  />
                  <button
                    type="button"
                    onClick={() => insertSnippet('\n\n<!-- pagebreak -->\n\n', '', '')}
                    className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium cursor-pointer whitespace-nowrap"
                  >
                    + Page Break
                  </button>
                </div>
              </div>
            </div>
          )}

          {ribbonPanel === 'cover' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-900 dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={coverPage.enabled}
                    onChange={(e) => updateCoverPage({ enabled: e.target.checked })}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>
                    {lang === 'id'
                      ? 'Aktifkan Halaman Sampul (Cover Page) Resmi di Halaman Pertama'
                      : 'Enable Formal Cover Page on First Page'}
                  </span>
                </label>
                <span className="font-mono text-[11px] text-slate-500">
                  {lang === 'id'
                    ? 'Disertakan otomatis di ekspor .doc, .odt, .rtf & Cetak PDF'
                    : 'Automatically included in .doc, .odt, .rtf & Print PDF'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <input
                  type="text"
                  value={coverPage.title}
                  onChange={(e) => updateCoverPage({ title: e.target.value, enabled: true })}
                  placeholder={lang === 'id' ? 'Judul Sampul Utama' : 'Cover Title'}
                  className="px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                />
                <input
                  type="text"
                  value={coverPage.subtitle}
                  onChange={(e) => updateCoverPage({ subtitle: e.target.value, enabled: true })}
                  placeholder={lang === 'id' ? 'Subjudul / Jenis Laporan' : 'Subtitle'}
                  className="px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                />
                <input
                  type="text"
                  value={coverPage.author}
                  onChange={(e) => updateCoverPage({ author: e.target.value, enabled: true })}
                  placeholder={lang === 'id' ? 'Nama Penulis / NIM' : 'Author Name / ID'}
                  className="px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                />
                <input
                  type="text"
                  value={coverPage.institution}
                  onChange={(e) =>
                    updateCoverPage({ institution: e.target.value, enabled: true })
                  }
                  placeholder={lang === 'id' ? 'Universitas / Instansi' : 'Institution / Company'}
                  className="px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                />
                <input
                  type="date"
                  value={coverPage.date}
                  onChange={(e) => updateCoverPage({ date: e.target.value, enabled: true })}
                  className="px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono"
                />
              </div>
            </div>
          )}

          {ribbonPanel === 'mailings' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 flex-wrap">
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-900 dark:text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mailMerge.enabled}
                      onChange={(e) => updateMailMerge({ enabled: e.target.checked })}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>
                      {lang === 'id'
                        ? 'Aktifkan Surat Massal (Mailings / Mail Merge)'
                        : 'Enable Mail Merge (Mailings)'}
                    </span>
                  </label>

                  <div className="flex items-center gap-1">
                    <span className="text-slate-500">
                      {lang === 'id' ? 'Sisipkan Field:' : 'Insert Field:'}
                    </span>
                    {mailMerge.fields.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => {
                          updateMailMerge({ enabled: true });
                          insertSnippet(`{{${f}}}`, '', '');
                        }}
                        className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 font-mono text-[11px] text-blue-700 dark:text-blue-300 hover:bg-blue-100 cursor-pointer"
                      >
                        {`{{${f}}}`}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {contacts.length > 0 && (
                    <button
                      type="button"
                      onClick={handleImportContactsToMailMerge}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] hover:border-blue-500 font-medium cursor-pointer"
                    >
                      {lang === 'id'
                        ? `Tarik dari VZ Contacts (${contacts.length})`
                        : `Pull from VZ Contacts (${contacts.length})`}
                    </button>
                  )}
                  <label className="inline-flex items-center gap-1.5">
                    <span className="text-slate-500">
                      {lang === 'id' ? 'Pratinjau Penerima:' : 'Preview Recipient:'}
                    </span>
                    <select
                      value={mailMerge.activeRecipientIndex}
                      onChange={(e) =>
                        updateMailMerge({
                          activeRecipientIndex: Number(e.target.value),
                          enabled: true,
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-medium"
                    >
                      {mailMerge.recipients.map((r, idx) => (
                        <option key={idx} value={idx}>
                          #{idx + 1} — {r.Nama || r.Email || `Penerima ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      updateMailMerge({
                        enabled: true,
                        recipients: [
                          ...mailMerge.recipients,
                          {
                            Nama: `Penerima Baru ${mailMerge.recipients.length + 1}`,
                            Email: `mitra${mailMerge.recipients.length + 1}@imy.li`,
                            Instansi: 'Instansi Mitra',
                            Jabatan: 'Peserta Undangan',
                          },
                        ],
                        activeRecipientIndex: mailMerge.recipients.length,
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Penerima' : 'Recipient'}</span>
                  </button>
                </div>
              </div>

              {mailMerge.recipients[mailMerge.activeRecipientIndex] && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {mailMerge.fields.map((fieldKey) => {
                    const currentRec = mailMerge.recipients[mailMerge.activeRecipientIndex] || {};
                    return (
                      <div key={fieldKey}>
                        <label className="block text-[10px] font-mono text-slate-500 mb-0.5">
                          {`{{${fieldKey}}}`}
                        </label>
                        <input
                          type="text"
                          value={currentRec[fieldKey] || ''}
                          onChange={(e) => {
                            const nextRecipients = mailMerge.recipients.map((r, i) =>
                              i === mailMerge.activeRecipientIndex
                                ? { ...r, [fieldKey]: e.target.value }
                                : r
                            );
                            updateMailMerge({ recipients: nextRecipients, enabled: true });
                          }}
                          className="w-full px-2.5 py-1 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {ribbonPanel === 'media' && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-semibold text-slate-900 dark:text-white">
                  {lang === 'id'
                    ? 'Unggah & Kompresi Citra Otomatis (Batas Maks 5 MB → ≤450 KB R2/D1):'
                    : 'Upload & Auto-Compress Image (Max 5 MB → ≤450 KB R2/D1):'}
                </span>
                <select
                  value={targetImageFormat}
                  onChange={(e) => setTargetImageFormat(e.target.value as NextGenImageFormat)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono font-semibold"
                >
                  <option value="avif">AVIF (.avif — Kompresi Tertinggi)</option>
                  <option value="webp">WebP (.webp — Kompatibilitas Luas)</option>
                  <option value="jxl">JPEG XL (.jxl — Next-Gen Container)</option>
                </select>

                <label className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>
                    {compressingMedia
                      ? lang === 'id'
                        ? 'Mengompresi...'
                        : 'Compressing...'
                      : lang === 'id'
                      ? 'Pilih Gambar & Kompres'
                      : 'Select & Compress Image'}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/avif,image/jxl,image/gif"
                    onChange={handleUploadCompressedImage}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="flex items-center gap-2">
                {mediaCompressionBadge && (
                  <span className="font-mono text-[11px] px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
                    ✓ {mediaCompressionBadge}
                  </span>
                )}
                {mediaError && (
                  <span className="text-xs text-rose-600 dark:text-rose-400">{mediaError}</span>
                )}
              </div>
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

      {/* Editor Body */}
      <div className="flex-1 min-h-0 flex">
        {/* Optional Document Outline (Daftar Isi) Sidebar */}
        {showOutline && (
          <aside className="hidden md:flex w-56 shrink-0 flex-col border-r border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0F1218] p-3 overflow-y-auto editor-scroll-guard no-print">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {lang === 'id' ? 'Garis Besar (Outline)' : 'Document Outline'}
              </span>
              <button
                type="button"
                onClick={() => setShowOutline(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {headingsOutline.length === 0 ? (
              <p className="text-xs text-slate-400">
                {lang === 'id'
                  ? 'Gunakan # atau ## untuk menampilkan struktur bab otomatis.'
                  : 'Add # or ## headings to build an automatic outline.'}
              </p>
            ) : (
              <div className="space-y-1">
                {headingsOutline.map((h, i) => (
                  <button
                    key={`${h.lineIndex}-${i}`}
                    type="button"
                    onClick={() => jumpToHeadingLine(h.lineIndex)}
                    style={{ paddingLeft: `${(h.level - 1) * 10 + 8}px` }}
                    className="w-full text-left py-1 pr-2 rounded text-xs text-slate-700 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-950/30 hover:text-blue-600 truncate cursor-pointer"
                  >
                    {h.text}
                  </button>
                ))}
              </div>
            )}
          </aside>
        )}

        {(mode === 'write' || mode === 'split') && (
          <div
            className={`flex-1 min-w-0 flex flex-col bg-white dark:bg-[#0B0D11] editor-scroll-guard ${
              mode === 'split' ? 'border-r border-slate-200 dark:border-[#232732]' : ''
            } no-print`}
          >
            <textarea
              key={doc.id}
              ref={textareaRef}
              value={content}
              onChange={(e) => onChangeContent(e.target.value)}
              placeholder={
                lang === 'id'
                  ? 'Tulis dokumen Markdown, sisipkan sitasi ilmiah cite.vz.gay, atau tempel variabel {{Nama}} untuk Surat Massal...'
                  : 'Write Markdown document, insert cite.vz.gay citations, or add {{Nama}} mail merge variables...'
              }
              spellCheck={false}
              aria-label={doc.title}
              className="flex-1 w-full p-5 sm:p-8 bg-transparent text-slate-900 dark:text-slate-100 font-mono text-sm leading-relaxed resize-none focus:outline-none editor-scroll-guard"
            />
          </div>
        )}

        {(mode === 'preview' || mode === 'split') && (
          <div className="flex-1 min-w-0 overflow-y-auto editor-scroll-guard bg-[#F1F5F9] dark:bg-[#0E1117] p-4 sm:p-8 print-full-bleed">
            <div className="space-y-6">
              {/* Optional Formal Cover Page Sheet */}
              {coverPage.enabled && (
                <div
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

              {/* Visual Paginated Document Sheets with Visible Page Numbers */}
              {pages.map((pageMd, idx) => {
                const pageHtml = markdownToSafeHtml(pageMd);
                const pageNumLabel = formatPageNumberLabel(idx + 1, pages.length);
                const fontClass =
                  pageLayout.fontFamily === 'serif'
                    ? 'font-serif'
                    : pageLayout.fontFamily === 'mono'
                    ? 'font-mono'
                    : 'font-sans';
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
                    className={`relative overflow-hidden ${paperMaxWidthClass} mx-auto min-h-[680px] rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] ${marginPaddingClass} flex flex-col justify-between gap-6 shadow-xs`}
                  >
                    {/* Optional Subtle Watermark */}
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

                    {/* Running Page Header */}
                    {(pageLayout.headerText.trim() ||
                      pageLayout.pageNumberPosition === 'top-right') && (
                      <header className="relative z-10 pb-2.5 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        <span className="truncate">{pageLayout.headerText}</span>
                        {pageLayout.pageNumberPosition === 'top-right' && (
                          <span
                            data-testid={`page-number-badge-${idx + 1}`}
                            className="tabular-nums shrink-0 font-semibold text-slate-700 dark:text-slate-200"
                          >
                            {pageNumLabel}
                          </span>
                        )}
                      </header>
                    )}

                    {/* Page Content */}
                    <div
                      className={`relative z-10 vz-doc-preview flex-1 ${fontClass} ${leadingClass} ${
                        pageLayout.columns === 2 ? 'sm:columns-2 sm:gap-8' : ''
                      }`}
                      dangerouslySetInnerHTML={{ __html: pageHtml }}
                    />

                    {/* Running Page Footer & Visible Page Numbers */}
                    {(pageLayout.footerText.trim() ||
                      pageLayout.pageNumberPosition === 'bottom-right' ||
                      pageLayout.pageNumberPosition === 'bottom-center') && (
                      <footer className="relative z-10 pt-2.5 border-t border-slate-200 dark:border-[#232732] flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        <span className="truncate">{pageLayout.footerText || doc.title}</span>
                        {pageLayout.pageNumberPosition === 'bottom-center' && (
                          <span
                            data-testid={`page-number-badge-${idx + 1}`}
                            className="tabular-nums mx-auto font-semibold text-slate-700 dark:text-slate-200"
                          >
                            {pageNumLabel}
                          </span>
                        )}
                        {pageLayout.pageNumberPosition === 'bottom-right' && (
                          <span
                            data-testid={`page-number-badge-${idx + 1}`}
                            className="tabular-nums shrink-0 font-semibold text-slate-700 dark:text-slate-200"
                          >
                            {pageNumLabel}
                          </span>
                        )}
                      </footer>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Dedicated Template Gallery Popup Modal */}
      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialFilter="docs"
        onApplyToCurrentDoc={(payload) => {
          if (typeof payload.docContent === 'string') {
            onChangeContent(payload.docContent);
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
    </div>
  );
}
