import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  Download,
  FileDown,
  Globe,
  Hash,
  Image as ImageIcon,
  LayoutTemplate,
  ListTree,
  Lock,
  Plus,
  Ruler,
  Search,
  Shield,
  SpellCheck,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BuiltInTemplate } from '../../data/templatesGallery';
import type {
  CitationItem,
  CitationStyle,
  DeskDocument,
  DiaryData,
  DiaryEntry,
  Language,
  PressData,
  PressSection,
} from '../../types/desk';
import {
  DEFAULT_DOC_RICH_SETTINGS,
  formatInTextCitation,
  generateBibliographyMarkdown,
} from '../../utils/citationEngine';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import {
  diaryToOdtXml,
  diaryToOneNoteHtml,
  diaryToOneNoteMht,
  downloadDotDiary,
  downloadOdt,
  downloadRtf,
} from '../../utils/exportFormats';
import { parseDotDiaryText } from '../../utils/officeConverter';
import {
  compressUploadedImageFile,
  MAX_MEDIA_COMPRESSED_BYTES,
  MAX_MEDIA_RAW_UPLOAD_BYTES,
  type NextGenImageTarget,
} from '../../utils/mediaCompressor';
import { detectEmbeddedMediaInDoc, formatStorageBytes } from '../../utils/storageMeter';
import { CitationManagerModal } from '../CitationManagerModal';
import { ColorPickerPopover } from '../ColorPickerPopover';
import { DynamicTocSidebar } from '../DynamicTocSidebar';
import { EditorRibbon } from '../EditorRibbon';
import { EditorTextStatusBar } from '../EditorTextStatusBar';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import type { PrintExportOptions } from '../../utils/pdfPrintEngine';
import {
  BUILTIN_DESK_FONTS,
  loadCustomFonts,
  resolveFontFamilyCss,
} from '../../utils/customFonts';
import {
  parsePressTocHeadings,
  type TocHeadingItem,
} from '../../utils/tocAndMetricsEngine';
import {
  checkMultilingualSpelling,
  replaceWordPreservingMarkup,
  transformTextCase,
  type SpellCheckLangCode,
  type TextCaseMode,
} from '../../utils/hunspellEngine';
import { markdownToSafeHtml } from '../../utils/markdownEngine';
import {
  HunspellSpellCheckModal,
  InlineSpellErrorBar,
  InteractivePaperRuler,
  InteractiveVerticalPaperRuler,
  TableGridPickerPopover,
} from './DocsAdvancedDrawers';
import { MarkdownRenderer } from './MarkdownRenderer';
import { UniversalRichTextField } from './UniversalRichTextField';

interface DiaryEditorProps {
  doc: DeskDocument;
  lang: Language;
  onChangeDiary: (data: DiaryData) => void;
  onOpenAnfExport?: () => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}

const MOOD_LABELS: Record<DiaryEntry['mood'], { id: string; en: string }> = {
  focused: { id: 'Fokus', en: 'Focused' },
  calm: { id: 'Tenang', en: 'Calm' },
  energized: { id: 'Berenergi', en: 'Energized' },
  reflective: { id: 'Reflektif', en: 'Reflective' },
};

export function DiaryEditor({ doc, lang, onChangeDiary, onOpenAnfExport, onOpenPrintPreview }: DiaryEditorProps) {
  const data: DiaryData = doc.diaryData ?? {
    notebookName: doc.title,
    entries: [],
  };
  const [selectedId, setSelectedId] = useState<string>(data.entries[0]?.id ?? '');
  const [previewMode, setPreviewMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [citationModalOpen, setCitationModalOpen] = useState(false);
  const [citationStyle, setCitationStyle] = useState<CitationStyle>('apa7');
  const [citationItems, setCitationItems] = useState<CitationItem[]>(
    DEFAULT_DOC_RICH_SETTINGS.citations.items
  );
  const [mediaTarget, setMediaTarget] = useState<NextGenImageTarget>('webp');
  const [mediaStatus, setMediaStatus] = useState<string | null>(null);
  const [showRuler, setShowRuler] = useState(true);
  const [marginsMm, setMarginsMm] = useState({ top: 18, right: 18, bottom: 18, left: 18 });
  const [firstLineIndentMm, setFirstLineIndentMm] = useState(0);
  const [diaryFontId, setDiaryFontId] = useState('sans');
  const [tableGridOpen, setTableGridOpen] = useState(false);
  const [spellCheckEnabled, setSpellCheckEnabled] = useState(true);
  const [spellCheckLang, setSpellCheckLang] = useState<SpellCheckLangCode>(lang === 'id' ? 'id' : 'en');
  const [spellModalOpen, setSpellModalOpen] = useState(false);
  const [customFonts, setCustomFonts] = useState(() => loadCustomFonts());
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const diaryImportRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const syncFonts = () => setCustomFonts(loadCustomFonts());
    window.addEventListener('vz:custom-fonts-updated', syncFonts);
    return () => window.removeEventListener('vz:custom-fonts-updated', syncFonts);
  }, []);

  const filteredEntries = data.entries.filter((entry) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      entry.title.toLowerCase().includes(q) ||
      entry.body.toLowerCase().includes(q) ||
      entry.date.includes(q) ||
      entry.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  const activeEntry =
    data.entries.find((e) => e.id === selectedId) ??
    filteredEntries[0] ??
    data.entries[0] ??
    null;

  const hasEmbeddedMedia = detectEmbeddedMediaInDoc(doc);

  const diarySpellIssues = useMemo(
    () =>
      spellCheckEnabled && activeEntry
        ? checkMultilingualSpelling(`${activeEntry.title}\n${activeEntry.body}`, spellCheckLang)
        : [],
    [spellCheckEnabled, activeEntry, spellCheckLang]
  );

  const updateEntry = (id: string, patch: Partial<DiaryEntry>) => {
    onChangeDiary({
      ...data,
      entries: data.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    });
  };

  const addEntry = () => {
    const entry: DiaryEntry = {
      id: `ent-${Date.now().toString(36)}`,
      date: new Date().toISOString().slice(0, 10),
      title: lang === 'id' ? 'Catatan Baru' : 'New Journal Entry',
      mood: 'focused',
      tags: ['vz-diary'],
      body:
        lang === 'id'
          ? 'Tulis refleksi, catatan rapat, atau ide baru di sini...'
          : 'Write your notes or ideas here...',
    };
    onChangeDiary({ ...data, entries: [entry, ...data.entries] });
    setSelectedId(entry.id);
  };

  const deleteEntry = (id: string) => {
    const next = data.entries.filter((e) => e.id !== id);
    onChangeDiary({ ...data, entries: next });
    if (selectedId === id) setSelectedId(next[0]?.id ?? '');
  };

  const handleApplyTemplate = (tpl: BuiltInTemplate) => {
    if (tpl.payload.diaryData) {
      onChangeDiary(tpl.payload.diaryData);
      setSelectedId(tpl.payload.diaryData.entries[0]?.id ?? '');
    }
  };

  const handleInsertDiaryTable = (rows: number, cols: number) => {
    if (!activeEntry) return;
    const header = `| ${Array.from({ length: cols }, (_, i) => `Kolom ${i + 1}`).join(' | ')} |`;
    const sep = `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`;
    const bodyRows = Array.from({ length: Math.max(1, rows - 1) }, (_, r) =>
      `| ${Array.from({ length: cols }, (__, c) => `Sel ${r + 1}.${c + 1}`).join(' | ')} |`
    );
    const mdTable = `\n\n${[header, sep, ...bodyRows].join('\n')}\n`;
    updateEntry(activeEntry.id, { body: `${activeEntry.body.trim()}${mdTable}` });
  };

  const handleDiaryCaseTransform = (mode: TextCaseMode) => {
    if (!activeEntry) return;
    updateEntry(activeEntry.id, {
      body: transformTextCase(activeEntry.body, mode),
    });
  };

  const handleReplaceDiarySpellWord = (wrongWord: string, suggestion: string) => {
    if (!activeEntry) return;
    updateEntry(activeEntry.id, {
      title: replaceWordPreservingMarkup(activeEntry.title, wrongWord, suggestion),
      body: replaceWordPreservingMarkup(activeEntry.body, wrongWord, suggestion),
    });
  };

  const handleUploadCompressedImage = async (file: File) => {
    if (!activeEntry) return;
    setMediaStatus(null);
    const res = await compressUploadedImageFile(file, mediaTarget);
    if (!res.ok) {
      setMediaStatus(res.error[lang]);
      return;
    }
    const mdImg = `\n\n![${file.name.replace(/\.[^.]+$/, '')} (${res.formatLabel} · ${formatStorageBytes(
      res.compressedBytes
    )})](${res.dataUrl})\n`;
    updateEntry(activeEntry.id, { body: `${activeEntry.body.trim()}${mdImg}` });
    setMediaStatus(
      `${res.formatLabel}: ${formatStorageBytes(res.originalBytes)} → ${formatStorageBytes(
        res.compressedBytes
      )} (-${res.savedPercent}% R2)`
    );
  };

  const handleExportMd = () => {
    if (hasEmbeddedMedia) return;
    const md = data.entries
      .map(
        (e) =>
          `---\ndate: ${e.date}\nmood: ${e.mood}\ntags: [${e.tags.join(', ')}]\n---\n\n# ${
            e.title
          }\n\n${e.body}\n`
      )
      .join('\n---\n\n');
    downloadTextFile(slugifyFilename(doc.title, 'md'), md, 'text/markdown;charset=utf-8');
  };

  const handleExportOneNoteHtml = () => {
    const html = diaryToOneNoteHtml(doc.title, data);
    downloadTextFile(
      slugifyFilename(doc.title, 'one.html'),
      html,
      'text/html;charset=utf-8'
    );
  };

  const handleExportOneNoteMht = () => {
    const mht = diaryToOneNoteMht(doc.title, data);
    downloadTextFile(
      slugifyFilename(doc.title, 'mht'),
      mht,
      'message/rfc822;charset=utf-8'
    );
  };

  const handleExportOdt = () => {
    const xml = diaryToOdtXml(doc.title, data);
    downloadTextFile(
      slugifyFilename(doc.title, 'odt'),
      xml,
      'application/vnd.oasis.opendocument.text;charset=utf-8'
    );
  };

  const handleExportDotDiary = () => {
    downloadDotDiary(doc.title, data);
    setMediaStatus(
      lang === 'id'
        ? 'Berhasil mengekspor berkas format global .diary.'
        : 'Exported portable global .diary file.'
    );
  };

  const handleImportDotDiary = async (file: File) => {
    const text = await file.text();
    const parsed = parseDotDiaryText(text, doc.title);
    if (parsed.entries.length > 0) {
      const mergedEntries = [...parsed.entries, ...data.entries];
      onChangeDiary({
        notebookName: data.notebookName || parsed.notebookName,
        entries: mergedEntries,
      });
      setSelectedId(parsed.entries[0].id);
      setMediaStatus(
        lang === 'id'
          ? `Berhasil mengimpor ${parsed.entries.length} entri dari ${file.name} (.diary).`
          : `Imported ${parsed.entries.length} entries from ${file.name} (.diary).`
      );
    }
  };

  return (
    <div className="flex flex-col min-h-[calc(100dvh-3rem)] sm:min-h-[calc(100dvh-3.5rem)] md:h-[calc(100dvh-3.5rem)] max-w-full overflow-x-clip">
      {/* Hidden Diary File Inputs (always mounted across tabs) */}
      <input
        ref={mediaInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif,image/jxl,image/gif"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleUploadCompressedImage(file);
          e.target.value = '';
        }}
      />
      <input
        ref={diaryImportRef}
        type="file"
        accept=".diary,.json,.md,.txt"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleImportDotDiary(file);
          e.target.value = '';
        }}
      />

      {/* Unified Grouped Tabbed Ribbon (VZ Diary) */}
      <EditorRibbon
        lang={lang}
        testIdPrefix="diary-ribbon"
        defaultTabId="home"
        rightSlot={
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
            {data.entries.length} {lang === 'id' ? 'entri' : 'entries'}
          </span>
        }
        tabs={[
          {
            id: 'home',
            labelId: 'Beranda',
            labelEn: 'Home',
            content: (
              <>
                <button
                  type="button"
                  onClick={addEntry}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Entri Jurnal' : 'New Entry'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode((v) => !v)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  {previewMode
                    ? lang === 'id'
                      ? 'Mode Tulis'
                      : 'Write Mode'
                    : lang === 'id'
                    ? 'Pratinjau'
                    : 'Preview'}
                </button>

                <select
                  aria-label="Diary font family"
                  value={diaryFontId}
                  onChange={(e) => setDiaryFontId(e.target.value)}
                  className="px-2 py-1.5 rounded-lg bg-white dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-medium max-w-[140px]"
                >
                  {BUILTIN_DESK_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                  {customFonts.map((f) => (
                    <option key={f.id} value={f.familyName}>
                      {f.familyName} (Custom)
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Diary text capitalization"
                  defaultValue=""
                  onChange={(e) => {
                    const mode = e.target.value as TextCaseMode;
                    if (mode) handleDiaryCaseTransform(mode);
                    e.target.value = '';
                  }}
                  className="px-2 py-1.5 rounded-lg bg-white dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-semibold"
                >
                  <option value="" disabled>Aa</option>
                  <option value="uppercase">UPPERCASE</option>
                  <option value="lowercase">lowercase</option>
                  <option value="titlecase">Title Case</option>
                  <option value="sentencecase">Sentence case</option>
                </select>

                <button
                  type="button"
                  onClick={() => setTemplatesModalOpen(true)}
                  className="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-500/20 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <LayoutTemplate className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
                </button>
              </>
            ),
          },
          {
            id: 'insert',
            labelId: 'Sisipkan & Media',
            labelEn: 'Insert & Media',
            content: (
              <>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setTableGridOpen((v) => !v)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Table2 className="w-3.5 h-3.5 text-blue-600" />
                    <span>{lang === 'id' ? 'Tabel 20×20' : 'Table 20×20'}</span>
                  </button>
                  <TableGridPickerPopover
                    open={tableGridOpen}
                    lang={lang}
                    onClose={() => setTableGridOpen(false)}
                    onSelectGrid={(r, c) => handleInsertDiaryTable(r, c)}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setCitationModalOpen(true)}
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <BookMarked className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Referensi (cite.vz.gay)' : 'Citations (cite.vz.gay)'}</span>
                </button>

                <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden">
                  <select
                    aria-label="Target kompresi gambar jurnal"
                    value={mediaTarget}
                    onChange={(e) => setMediaTarget(e.target.value as NextGenImageTarget)}
                    className="px-2 py-1.5 bg-[#FAFAFA] dark:bg-[#0B0D11] text-[11px] font-mono text-slate-700 dark:text-slate-200 border-r border-slate-200 dark:border-[#232732]"
                  >
                    <option value="webp">WebP</option>
                    <option value="avif">AVIF</option>
                    <option value="jxl">JPEG XL</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => mediaInputRef.current?.click()}
                    title={`Maks ${formatStorageBytes(MAX_MEDIA_RAW_UPLOAD_BYTES)} → kompresi ≤${formatStorageBytes(
                      MAX_MEDIA_COMPRESSED_BYTES
                    )}`}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-blue-600" />
                    <span>{lang === 'id' ? 'Media Hemat R2' : 'R2 Media'}</span>
                  </button>
                </div>
              </>
            ),
          },
          {
            id: 'layout',
            labelId: 'Tata Letak & Ejaan',
            labelEn: 'Layout & Spelling',
            content: (
              <>
                <button
                  type="button"
                  onClick={() => setShowRuler((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showRuler
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Ruler className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Mistar' : 'Ruler'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSpellModalOpen(true)}
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <SpellCheck className="w-3.5 h-3.5" />
                  <span>Hunspell ({diarySpellIssues.length})</span>
                </button>
              </>
            ),
          },
          {
            id: 'export',
            labelId: 'Ekspor & Impor',
            labelEn: 'Export & Import',
            content: (
              <>
                {onOpenAnfExport && (
                  <button
                    type="button"
                    onClick={onOpenAnfExport}
                    data-testid="diary-anf-btn"
                    title={
                      lang === 'id'
                        ? 'Enkripsi jurnal ini langsung ke format .anf (Unduh lokal atau Cadangan Cloud Zero-Knowledge)'
                        : 'Encrypt this journal directly to .anf (Local download or Zero-Knowledge Cloud Backup)'
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>.anf</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleExportDotDiary}
                  data-testid="diary-export-dotdiary-btn"
                  title={
                    lang === 'id'
                      ? 'Ekspor ke format jurnal global terbuka (.diary)'
                      : 'Export to portable global journal format (.diary)'
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 text-xs font-semibold text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>.diary</span>
                </button>

                <button
                  type="button"
                  onClick={() => diaryImportRef.current?.click()}
                  title={lang === 'id' ? 'Impor berkas jurnal .diary' : 'Import .diary file'}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Impor .diary' : 'Import .diary'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportOneNoteHtml}
                  title="Ekspor paket buku catatan Microsoft OneNote (.one.html)"
                  className="px-2.5 py-1.5 rounded-lg border border-purple-200 dark:border-purple-500/30 bg-purple-50/70 dark:bg-purple-500/10 text-xs font-medium text-purple-800 dark:text-purple-200 hover:bg-purple-100 dark:hover:bg-purple-500/20 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>MS OneNote (.one.html)</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportOneNoteMht}
                  title="Ekspor arsip Microsoft OneNote (.mht)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>OneNote .mht</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportOdt}
                  title="Ekspor OpenDocument Text (.odt) untuk LibreOffice Writer"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>.odt</span>
                </button>

                {hasEmbeddedMedia ? (
                  <button
                    type="button"
                    disabled
                    title={
                      lang === 'id'
                        ? 'Unduhan .md dikunci karena catatan memuat media terkompresi. Gunakan MS OneNote (.one.html / .mht), .odt, atau PDF.'
                        : '.md download locked due to embedded compressed media. Use OneNote, .odt, or PDF.'
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50/80 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-mono inline-flex items-center gap-1 cursor-not-allowed opacity-85 whitespace-nowrap"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>.md</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleExportMd}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.md</span>
                  </button>
                )}

                <PrintExportButtons
                  doc={doc}
                  lang={lang}
                  onOpenPrintPreview={onOpenPrintPreview}
                  defaultOverrides={{ activeDiaryEntryId: selectedId || undefined }}
                />
              </>
            ),
          },
        ]}
      />

      {/* Red Wavy Auto-Spell Inline Error Bar */}
      <InlineSpellErrorBar
        enabled={spellCheckEnabled}
        langCode={spellCheckLang}
        issues={diarySpellIssues}
        uiLang={lang}
        onReplaceWord={handleReplaceDiarySpellWord}
        onAddWordToDictionary={() => setMediaStatus(lang === 'id' ? 'Kata ditambahkan ke Kamus Hunspell.' : 'Added to Hunspell dictionary.')}
        onOpenSpellModal={() => setSpellModalOpen(true)}
      />

      {mediaStatus && (
        <div className="px-4 py-1.5 bg-emerald-50 dark:bg-emerald-950/30 border-b border-emerald-200 dark:border-emerald-500/30 text-xs font-mono text-emerald-800 dark:text-emerald-200 flex items-center justify-between no-print">
          <span>{mediaStatus}</span>
          <button
            type="button"
            onClick={() => setMediaStatus(null)}
            className="underline cursor-pointer"
          >
            OK
          </button>
        </div>
      )}

      <div className="flex-1 md:min-h-0 grid grid-cols-1 md:grid-cols-[270px_1fr]">
        <aside className="max-h-52 md:max-h-none border-b md:border-b-0 md:border-r border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] overflow-y-auto touch-pan-y p-3 space-y-2.5 no-print">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={lang === 'id' ? 'Cari catatan / tag...' : 'Search entries / tags...'}
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
            />
          </div>

          {filteredEntries.length === 0 ? (
            <p className="text-xs text-slate-500 p-3">
              {lang === 'id'
                ? 'Belum ada catatan yang cocok. Klik Entri Jurnal untuk mulai.'
                : 'No matching entries yet.'}
            </p>
          ) : (
            filteredEntries.map((entry) => (
              <div
                key={entry.id}
                className={`p-3 rounded-xl border transition-colors ${
                  activeEntry?.id === entry.id
                    ? 'bg-white dark:bg-[#161B24] border-blue-500'
                    : 'bg-white/70 dark:bg-[#13161C] border-slate-200 dark:border-[#232732]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedId(entry.id)}
                    className="text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {entry.date} · {MOOD_LABELS[entry.mood][lang]}
                    </div>
                    <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {entry.title}
                    </div>
                    {entry.tags.length > 0 && (
                      <div className="mt-1 font-mono text-[10px] text-blue-600 dark:text-blue-400 truncate">
                        {entry.tags.map((t) => `#${t}`).join(' ')}
                      </div>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteEntry(entry.id)}
                    aria-label={`Delete ${entry.title}`}
                    className="p-1 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </aside>

        <section className="md:overflow-y-auto touch-pan-y bg-white dark:bg-[#0B0D11] p-4 sm:p-8 pb-28 md:pb-8">
          {activeEntry ? (
            <div className="max-w-4xl mx-auto space-y-4">
              {showRuler && (
                <InteractivePaperRuler
                  paperWidthMm={210}
                  leftMarginMm={marginsMm.left}
                  rightMarginMm={marginsMm.right}
                  firstLineIndentMm={firstLineIndentMm}
                  onChangeLeftMargin={(left) => setMarginsMm((m) => ({ ...m, left }))}
                  onChangeRightMargin={(right) => setMarginsMm((m) => ({ ...m, right }))}
                  onChangeFirstLineIndent={setFirstLineIndentMm}
                />
              )}
              <div className="flex items-start gap-3">
                {showRuler && (
                  <div className="hidden sm:block shrink-0">
                    <InteractiveVerticalPaperRuler
                      paperHeightMm={297}
                      topMarginMm={marginsMm.top}
                      bottomMarginMm={marginsMm.bottom}
                      displayHeightPx={520}
                      onChangeTopMargin={(top) => setMarginsMm((m) => ({ ...m, top }))}
                      onChangeBottomMargin={(bottom) => setMarginsMm((m) => ({ ...m, bottom }))}
                    />
                  </div>
                )}
                <div
                  style={{
                    fontFamily: resolveFontFamilyCss(diaryFontId),
                    paddingTop: `${Math.round(marginsMm.top * 1.1)}px`,
                    paddingBottom: `${Math.round(marginsMm.bottom * 1.1)}px`,
                    paddingLeft: `${Math.round(marginsMm.left * 1.1)}px`,
                    paddingRight: `${Math.round(marginsMm.right * 1.1)}px`,
                  }}
                  className="flex-1 min-w-0 space-y-4 rounded-2xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#11141B] shadow-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 no-print">
                    <input
                      type="date"
                      aria-label="Entry date"
                      value={activeEntry.date}
                      onChange={(e) => updateEntry(activeEntry.id, { date: e.target.value })}
                      className="px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono text-slate-800 dark:text-slate-100"
                    />
                    <select
                      aria-label="Entry mood"
                      value={activeEntry.mood}
                      onChange={(e) =>
                        updateEntry(activeEntry.id, { mood: e.target.value as DiaryEntry['mood'] })
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs text-slate-800 dark:text-slate-100"
                    >
                      {(Object.keys(MOOD_LABELS) as DiaryEntry['mood'][]).map((m) => (
                        <option key={m} value={m}>
                          {MOOD_LABELS[m][lang]}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      aria-label="Frontmatter tags"
                      value={activeEntry.tags.join(', ')}
                      onChange={(e) =>
                        updateEntry(activeEntry.id, {
                          tags: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      placeholder="tag1, tag2"
                      className="px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono text-slate-800 dark:text-slate-100"
                    />
                  </div>

                  <input
                    type="text"
                    aria-label="Entry title"
                    spellCheck={spellCheckEnabled}
                    lang={spellCheckLang}
                    value={activeEntry.title}
                    onChange={(e) => updateEntry(activeEntry.id, { title: e.target.value })}
                    className="w-full bg-transparent font-display text-2xl font-bold text-slate-900 dark:text-white focus:outline-none border-b border-slate-200 dark:border-[#232732] pb-2"
                  />

                  {previewMode ? (
                    <div className="pt-2">
                      <MarkdownRenderer markdown={activeEntry.body} />
                    </div>
                  ) : (
                    <UniversalRichTextField
                      key={`diary-entry-${doc.id}-${activeEntry.id}`}
                      lang={lang}
                      ariaLabel="Journal entry content"
                      value={activeEntry.body}
                      onChange={(nextVal) => updateEntry(activeEntry.id, { body: nextVal })}
                      rows={14}
                      showFormatBar="full"
                      textareaClassName="p-4 bg-[#FAFAFA] dark:bg-[#13161C]"
                    />
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-16 text-sm text-slate-500">
              {lang === 'id'
                ? 'Pilih atau buat entri jurnal baru.'
                : 'Select or create a journal entry.'}
            </div>
          )}
        </section>
      </div>

      <EditorTextStatusBar
        doc={doc}
        lang={lang}
        contextLabel={
          lang === 'id'
            ? `${data.entries.length} entri jurnal`
            : `${data.entries.length} journal entries`
        }
        spellCheckEnabled={spellCheckEnabled}
        spellCheckLang={spellCheckLang}
        spellIssueCount={diarySpellIssues.length}
        onToggleSpellCheck={() => setSpellCheckEnabled((v) => !v)}
        onChangeSpellCheckLang={setSpellCheckLang}
        onOpenManualSpellCheck={() => setSpellModalOpen(true)}
      />

      <HunspellSpellCheckModal
        open={spellModalOpen}
        lang={lang}
        spellLang={spellCheckLang}
        issues={diarySpellIssues}
        onChangeSpellLang={setSpellCheckLang}
        onReplaceWord={handleReplaceDiarySpellWord}
        onDictionaryChanged={() => setMediaStatus(lang === 'id' ? 'Kamus Hunspell diperbarui.' : 'Hunspell dictionary updated.')}
        onClose={() => setSpellModalOpen(false)}
      />

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="diary"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={handleApplyTemplate}
      />

      <CitationManagerModal
        isOpen={citationModalOpen}
        lang={lang}
        style={citationStyle}
        autoAppendBibliography={false}
        items={citationItems}
        onClose={() => setCitationModalOpen(false)}
        onChangeStyle={setCitationStyle}
        onToggleAutoBibliography={() => {}}
        onUpdateItems={setCitationItems}
        onInsertInTextCitation={(item, idx) => {
          if (!activeEntry) return;
          const cite = formatInTextCitation(item, citationStyle, idx);
          updateEntry(activeEntry.id, { body: `${activeEntry.body.trim()} ${cite}` });
        }}
        onInsertBibliographyBlock={() => {
          if (!activeEntry) return;
          const bib = generateBibliographyMarkdown(citationItems, citationStyle, lang);
          if (bib) {
            updateEntry(activeEntry.id, { body: `${activeEntry.body.trim()}\n\n${bib}` });
          }
        }}
      />
    </div>
  );
}

interface PressEditorProps {
  doc: DeskDocument;
  lang: Language;
  onChangePress: (data: PressData) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}

export function PressEditor({ doc, lang, onChangePress, onOpenPrintPreview }: PressEditorProps) {
  const data: PressData = doc.pressData ?? {
    format: 'newsletter',
    columns: 2,
    masthead: 'VZ PRESS',
    issueLabel: 'Issue #1',
    leadTitle: doc.title,
    leadSummary: '',
    sections: [],
  };

  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [citationModalOpen, setCitationModalOpen] = useState(false);
  const [citationStyle, setCitationStyle] = useState<CitationStyle>('apa7');
  const [citationItems, setCitationItems] = useState<CitationItem[]>(
    DEFAULT_DOC_RICH_SETTINGS.citations.items
  );
  const [showPageNumbers, setShowPageNumbers] = useState(true);
  const [showToc, setShowToc] = useState(false);
  const [activeTocId, setActiveTocId] = useState<string | null>(null);
  const [showRuler, setShowRuler] = useState(true);
  const [marginsMm, setMarginsMm] = useState({ top: 18, right: 18, bottom: 18, left: 18 });
  const [firstLineIndentMm, setFirstLineIndentMm] = useState(0);
  const [tableGridOpen, setTableGridOpen] = useState(false);
  const [spellCheckEnabled, setSpellCheckEnabled] = useState(true);
  const [spellCheckLang, setSpellCheckLang] = useState<SpellCheckLangCode>(lang === 'id' ? 'id' : 'en');
  const [spellModalOpen, setSpellModalOpen] = useState(false);
  const pressRootRef = useRef<HTMLDivElement | null>(null);
  const [customFonts, setCustomFonts] = useState(() => loadCustomFonts());
  useEffect(() => {
    const syncFonts = () => setCustomFonts(loadCustomFonts());
    window.addEventListener('vz:custom-fonts-updated', syncFonts);
    return () => window.removeEventListener('vz:custom-fonts-updated', syncFonts);
  }, []);
  const accentColor = data.accentColor || '#2563EB';
  const activeFont = data.fontFamily || 'Plus Jakarta Sans';

  const pressTocHeadings = useMemo(
    () => parsePressTocHeadings(data, doc.title),
    [data, doc.title]
  );

  const pressFullText = useMemo(
    () =>
      [
        data.masthead,
        data.leadTitle,
        data.leadSummary,
        ...data.sections.flatMap((s) => [s.kicker, s.heading, s.body, s.pullQuote || '', s.calloutBox || '']),
      ].join('\n'),
    [data]
  );

  const pressSpellIssues = useMemo(
    () => (spellCheckEnabled ? checkMultilingualSpelling(pressFullText, spellCheckLang) : []),
    [spellCheckEnabled, pressFullText, spellCheckLang]
  );

  const handleReplacePressSpellWord = (wrongWord: string, suggestion: string) => {
    onChangePress({
      ...data,
      leadTitle: replaceWordPreservingMarkup(data.leadTitle, wrongWord, suggestion),
      leadSummary: replaceWordPreservingMarkup(data.leadSummary, wrongWord, suggestion),
      sections: data.sections.map((s) => ({
        ...s,
        kicker: replaceWordPreservingMarkup(s.kicker, wrongWord, suggestion),
        heading: replaceWordPreservingMarkup(s.heading, wrongWord, suggestion),
        body: replaceWordPreservingMarkup(s.body, wrongWord, suggestion),
        pullQuote: s.pullQuote ? replaceWordPreservingMarkup(s.pullQuote, wrongWord, suggestion) : s.pullQuote,
        calloutBox: s.calloutBox ? replaceWordPreservingMarkup(s.calloutBox, wrongWord, suggestion) : s.calloutBox,
      })),
    });
  };

  const handlePressCaseTransform = (mode: TextCaseMode) => {
    onChangePress({
      ...data,
      leadSummary: transformTextCase(data.leadSummary, mode),
      sections: data.sections.map((s) => ({
        ...s,
        body: transformTextCase(s.body, mode),
      })),
    });
  };

  const handleInsertPressTable = (rows: number, cols: number) => {
    const header = `| ${Array.from({ length: cols }, (_, i) => `Kolom ${i + 1}`).join(' | ')} |`;
    const sep = `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`;
    const bodyRows = Array.from({ length: Math.max(1, rows - 1) }, (_, r) =>
      `| ${Array.from({ length: cols }, (__, c) => `Data ${r + 1}.${c + 1}`).join(' | ')} |`
    );
    const mdTable = [header, sep, ...bodyRows].join('\n');
    const sec: PressSection = {
      id: `sec-tbl-${Date.now().toString(36)}`,
      kicker: lang === 'id' ? 'TABEL DATA' : 'DATA TABLE',
      heading: `${lang === 'id' ? 'Tabel' : 'Table'} ${rows}×${cols}`,
      body: mdTable,
    };
    onChangePress({ ...data, sections: [...data.sections, sec] });
  };

  const jumpToPressTocHeading = (item: TocHeadingItem) => {
    setActiveTocId(item.id);
    const root = pressRootRef.current;
    if (!root) return;
    const sectionKey = item.sectionId || 'press-lead';
    const editorCard = root.querySelector<HTMLElement>(
      `[data-press-editor-section="${sectionKey}"]`
    );
    const previewSection = root.querySelector<HTMLElement>(
      `[data-press-preview-section="${sectionKey}"]`
    );
    if (previewSection) {
      previewSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (editorCard) {
      editorCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const firstInput = editorCard.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        'input[type="text"], textarea'
      );
      firstInput?.focus();
    }
  };

  const escapeHtml = (str: string) =>
    String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const exportSemiWebPageHtml = () => {
    const colCss =
      data.columns === 3
        ? 'grid-template-columns:repeat(auto-fit,minmax(240px,1fr));'
        : data.columns === 2
        ? 'grid-template-columns:repeat(auto-fit,minmax(320px,1fr));'
        : 'grid-template-columns:1fr;';
    const safeAccent = /^#[0-9a-fA-F]{3,8}$/.test(accentColor) ? accentColor : '#2563EB';
    const sectionsHtml = data.sections
      .map((sec) => {
        const dropCapClass = sec.dropCap ? ' class="drop-cap"' : '';
        const pullQuoteHtml = sec.pullQuote
          ? `<blockquote style="border-left:4px solid ${safeAccent};padding:10px 14px;margin:14px 0;background:#f8fafc;font-style:italic;color:#1e293b;">${markdownToSafeHtml(sec.pullQuote)}</blockquote>`
          : '';
        const calloutHtml = sec.calloutBox
          ? `<aside style="margin-top:12px;padding:12px 14px;border-radius:10px;border:1px solid ${safeAccent}44;background:${safeAccent}12;font-size:13px;color:#0f172a;">${markdownToSafeHtml(sec.calloutBox)}</aside>`
          : '';
        return `<section style="background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;padding:20px;">
          <div style="font-family:monospace;font-size:11px;font-weight:700;color:${safeAccent};letter-spacing:0.06em;text-transform:uppercase;">${escapeHtml(sec.kicker)}</div>
          <h2 style="margin:6px 0 10px;font-size:20px;line-height:1.3;color:#0f172a;">${escapeHtml(sec.heading)}</h2>
          <div${dropCapClass} style="margin:0;font-size:14px;line-height:1.7;color:#334155;">${markdownToSafeHtml(sec.body)}</div>
          ${pullQuoteHtml}
          ${calloutHtml}
        </section>`;
      })
      .join('\n');

    const html = `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(data.leadTitle || doc.title)} — ${escapeHtml(data.masthead)}</title>
  <style>
    body{margin:0;background:#f1f5f9;color:#0f172a;font-family:${escapeHtml(activeFont)},system-ui,-apple-system,sans-serif;}
    .wrap{max-width:960px;margin:0 auto;padding:32px 20px 64px;}
    .hero{background:#ffffff;border-top:5px solid ${safeAccent};border-radius:16px;padding:32px;box-shadow:0 8px 24px rgba(15,23,42,.06);margin-bottom:24px;}
    .grid{display:grid;gap:20px;${colCss}}
    .drop-cap p:first-child::first-letter{float:left;font-size:3.1em;line-height:0.86;padding-right:8px;font-weight:800;color:${safeAccent};}
    footer{margin-top:32px;text-align:center;font-size:12px;color:#64748b;font-family:monospace;}
  </style>
</head>
<body>
  <main class="wrap">
    <header class="hero">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;font-family:monospace;font-size:12px;color:${safeAccent};font-weight:700;">
        <span>${escapeHtml(data.masthead)}</span>
        <span>${escapeHtml(data.issueLabel)}</span>
      </div>
      <h1 style="margin:12px 0;font-size:34px;line-height:1.15;letter-spacing:-0.02em;">${escapeHtml(data.leadTitle)}</h1>
      ${data.leadSummary ? `<div style="margin:0;font-size:16px;line-height:1.65;color:#475569;">${markdownToSafeHtml(data.leadSummary)}</div>` : ''}
    </header>
    <div class="grid">${sectionsHtml}</div>
    <footer>${escapeHtml(data.masthead)} · Published with VZ Press (press.vz.gay)</footer>
  </main>
</body>
</html>`;
    downloadTextFile(slugifyFilename(doc.title, 'html'), html, 'text/html;charset=utf-8');
  };

  const addSection = () => {
    const sec: PressSection = {
      id: `sec-${Date.now().toString(36)}`,
      kicker: lang === 'id' ? 'Rubrik Baru' : 'New Column',
      heading: lang === 'id' ? 'Judul Artikel' : 'Article Heading',
      body:
        lang === 'id'
          ? 'Tulis isi kolom buletin, brosur cetak, atau semi web page Anda di sini.'
          : 'Write your print layout or semi web page column body here.',
      dropCap: false,
    };
    onChangePress({ ...data, sections: [...data.sections, sec] });
  };

  const updateSection = (id: string, patch: Partial<PressSection>) => {
    onChangePress({
      ...data,
      sections: data.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const removeSection = (id: string) => {
    onChangePress({ ...data, sections: data.sections.filter((s) => s.id !== id) });
  };

  const pressToMarkdown = () =>
    [
      `# ${data.leadTitle}`,
      `**${data.masthead}** · ${data.issueLabel}`,
      '',
      data.leadSummary,
      '',
      ...data.sections.flatMap((s) => [
        `## ${s.kicker} — ${s.heading}`,
        '',
        s.body,
        s.pullQuote ? `\n> ${s.pullQuote}` : '',
        s.calloutBox ? `\n> **Info:** ${s.calloutBox}` : '',
        '',
      ]),
    ].join('\n');

  const isComplexPressLayout =
    data.columns > 1 ||
    showPageNumbers ||
    data.format === 'webpage' ||
    data.sections.some((s) => s.dropCap || s.pullQuote || s.calloutBox);

  const colsClass =
    data.columns === 3
      ? 'md:grid-cols-3'
      : data.columns === 2
      ? 'md:grid-cols-2'
      : 'grid-cols-1';

  return (
    <div className="flex flex-col min-h-[calc(100dvh-3rem)] sm:min-h-[calc(100dvh-3.5rem)] xl:h-[calc(100dvh-3.5rem)] max-w-full overflow-x-clip">
      {/* Unified Grouped Tabbed Ribbon (VZ Press) */}
      <EditorRibbon
        lang={lang}
        testIdPrefix="press-ribbon"
        defaultTabId="home"
        rightSlot={
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
            {data.sections.length} {lang === 'id' ? 'rubrik' : 'sections'} · {data.columns} col
          </span>
        }
        tabs={[
          {
            id: 'home',
            labelId: 'Beranda',
            labelEn: 'Home',
            content: (
              <>
                <button
                  type="button"
                  onClick={addSection}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Tambah Rubrik' : 'Add Section'}</span>
                </button>

                <select
                  aria-label="Press font family"
                  value={activeFont}
                  onChange={(e) => onChangePress({ ...data, fontFamily: e.target.value })}
                  className="px-2 py-1.5 rounded-lg bg-white dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-medium max-w-[140px]"
                >
                  <option value="Plus Jakarta Sans">Sans (Editorial)</option>
                  <option value="Georgia">Serif (Print)</option>
                  <option value="JetBrains Mono">Monospace</option>
                  {BUILTIN_DESK_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                  {customFonts.map((f) => (
                    <option key={f.id} value={f.familyName}>
                      {f.familyName} (Custom)
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Press text capitalization"
                  defaultValue=""
                  onChange={(e) => {
                    const mode = e.target.value as TextCaseMode;
                    if (mode) handlePressCaseTransform(mode);
                    e.target.value = '';
                  }}
                  className="px-2 py-1.5 rounded-lg bg-white dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-semibold"
                >
                  <option value="" disabled>Aa</option>
                  <option value="uppercase">UPPERCASE</option>
                  <option value="lowercase">lowercase</option>
                  <option value="titlecase">Title Case</option>
                  <option value="sentencecase">Sentence case</option>
                </select>

                <ColorPickerPopover
                  label={lang === 'id' ? 'Aksen' : 'Accent'}
                  value={accentColor}
                  onChange={(hex) => onChangePress({ ...data, accentColor: hex })}
                />

                <button
                  type="button"
                  onClick={() => setTemplatesModalOpen(true)}
                  className="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <LayoutTemplate className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
                </button>
              </>
            ),
          },
          {
            id: 'layout',
            labelId: 'Halaman & Tata Letak',
            labelEn: 'Page & Layout',
            content: (
              <>
                <select
                  aria-label="Print layout format"
                  value={data.format}
                  onChange={(e) =>
                    onChangePress({ ...data, format: e.target.value as PressData['format'] })
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-medium"
                >
                  <option value="newsletter">Newsletter</option>
                  <option value="a4">A4 Editorial / OJS</option>
                  <option value="brochure">Brochure</option>
                  <option value="webpage">Semi Web Page</option>
                </select>

                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B] shrink-0">
                  {([1, 2, 3] as const).map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => onChangePress({ ...data, columns: col })}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono cursor-pointer whitespace-nowrap ${
                        data.columns === col
                          ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {col} col
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowRuler((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showRuler
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Ruler className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Mistar' : 'Ruler'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowPageNumbers((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showPageNumbers
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Hash className="w-3.5 h-3.5" />
                  <span>{showPageNumbers ? 'Hal. Aktif' : 'Tanpa Halaman'}</span>
                </button>

                <button
                  type="button"
                  data-testid="press-toggle-toc-btn"
                  onClick={() => setShowToc((v) => !v)}
                  aria-pressed={showToc}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showToc
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <ListTree className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Daftar Isi (TOC)' : 'TOC'}</span>
                  <span className="font-mono text-[10px] tabular-nums opacity-75">
                    ({pressTocHeadings.length})
                  </span>
                </button>
              </>
            ),
          },
          {
            id: 'insert',
            labelId: 'Sisipkan & Sitasi',
            labelEn: 'Insert & Citations',
            content: (
              <>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setTableGridOpen((v) => !v)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Table2 className="w-3.5 h-3.5 text-blue-600" />
                    <span>{lang === 'id' ? 'Tabel 20×20' : 'Table 20×20'}</span>
                  </button>
                  <TableGridPickerPopover
                    open={tableGridOpen}
                    lang={lang}
                    onClose={() => setTableGridOpen(false)}
                    onSelectGrid={(r, c) => handleInsertPressTable(r, c)}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setCitationModalOpen(true)}
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <BookMarked className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Sitasi & OJS (cite.vz.gay)' : 'Citations (cite.vz.gay)'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSpellModalOpen(true)}
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <SpellCheck className="w-3.5 h-3.5" />
                  <span>Hunspell ({pressSpellIssues.length})</span>
                </button>
              </>
            ),
          },
          {
            id: 'export',
            labelId: 'Ekspor & Cetak',
            labelEn: 'Export & Print',
            content: (
              <>
                <button
                  type="button"
                  onClick={exportSemiWebPageHtml}
                  className="px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-medium hover:bg-indigo-100 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Ekspor Web (.html)' : 'Web Page (.html)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadOdt(doc.title, pressToMarkdown())}
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium hover:bg-emerald-100 inline-flex items-center gap-1 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>.odt</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadRtf(doc.title, pressToMarkdown())}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>.rtf</span>
                </button>
                {isComplexPressLayout ? (
                  <button
                    type="button"
                    disabled
                    title={
                      lang === 'id'
                        ? 'Unduhan .md dikunci karena tata letak Publisher/multi-kolom/nomor halaman aktif. Gunakan .html, .odt, .rtf, atau PDF.'
                        : '.md download locked for Publisher/multi-column layout. Use .html, .odt, .rtf, or PDF.'
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50/80 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-mono inline-flex items-center gap-1 cursor-not-allowed opacity-85"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>.md</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        slugifyFilename(doc.title, 'md'),
                        pressToMarkdown(),
                        'text/markdown;charset=utf-8'
                      )
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.md</span>
                  </button>
                )}
                <PrintExportButtons
                  doc={doc}
                  lang={lang}
                  onOpenPrintPreview={onOpenPrintPreview}
                  defaultOverrides={{ showPageNumbers }}
                />
              </>
            ),
          },
        ]}
      />

      {/* Red Wavy Auto-Spell Inline Error Bar */}
      <InlineSpellErrorBar
        enabled={spellCheckEnabled}
        langCode={spellCheckLang}
        issues={pressSpellIssues}
        uiLang={lang}
        onReplaceWord={handleReplacePressSpellWord}
        onAddWordToDictionary={() => {}}
        onOpenSpellModal={() => setSpellModalOpen(true)}
      />

      <div ref={pressRootRef} className="flex-1 xl:min-h-0 flex">
        {showToc && (
          <DynamicTocSidebar
            lang={lang}
            editorType="press"
            headings={pressTocHeadings}
            activeHeadingId={activeTocId}
            onSelectHeading={jumpToPressTocHeading}
            onClose={() => setShowToc(false)}
          />
        )}

        <div className="flex-1 min-w-0 grid grid-cols-1 xl:grid-cols-[360px_1fr]">
          <div className="border-b xl:border-b-0 xl:border-r border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] xl:overflow-y-auto touch-pan-y p-4 space-y-4 no-print">
            <div data-press-editor-section="press-lead" className="space-y-2.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Masthead & Issue
                <input
                  type="text"
                  value={data.masthead}
                  onChange={(e) => onChangePress({ ...data, masthead: e.target.value })}
                  className="mt-1 w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono"
                />
              </label>
              <input
                type="text"
                aria-label="Issue label"
                value={data.issueLabel}
                onChange={(e) => onChangePress({ ...data, issueLabel: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs"
              />
              <input
                type="text"
                aria-label="Lead headline"
                spellCheck={spellCheckEnabled}
                lang={spellCheckLang}
                value={data.leadTitle}
                onChange={(e) => onChangePress({ ...data, leadTitle: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-sm font-semibold"
              />
              <UniversalRichTextField
                lang={lang}
                ariaLabel="Lead summary"
                rows={3}
                value={data.leadSummary}
                onChange={(nextVal) => onChangePress({ ...data, leadSummary: nextVal })}
                showFormatBar="collapsible"
                textareaClassName="text-xs px-3 py-1.5 bg-white dark:bg-[#13161C]"
              />
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-[#232732]">
              {data.sections.map((sec) => (
                <div
                  key={sec.id}
                  data-press-editor-section={sec.id}
                  className={`p-3 rounded-xl bg-white dark:bg-[#13161C] border space-y-2 transition-colors ${
                    activeTocId?.includes(sec.id)
                      ? 'border-blue-500 ring-2 ring-blue-500/20'
                      : 'border-slate-200 dark:border-[#232732]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      aria-label="Section kicker"
                      value={sec.kicker}
                      onChange={(e) => updateSection(sec.id, { kicker: e.target.value })}
                      className="flex-1 text-xs font-mono text-blue-600 dark:text-blue-400 bg-transparent focus:outline-none"
                    />
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(sec.dropCap)}
                        onChange={(e) => updateSection(sec.id, { dropCap: e.target.checked })}
                      />
                      <span>Drop Cap</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => removeSection(sec.id)}
                      aria-label={`Remove ${sec.heading}`}
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    aria-label="Section heading"
                    spellCheck={spellCheckEnabled}
                    lang={spellCheckLang}
                    value={sec.heading}
                    onChange={(e) => updateSection(sec.id, { heading: e.target.value })}
                    className="w-full px-2 py-1 rounded bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-semibold"
                  />
                  <UniversalRichTextField
                    lang={lang}
                    ariaLabel="Section body"
                    rows={4}
                    value={sec.body}
                    onChange={(nextVal) => updateSection(sec.id, { body: nextVal })}
                    showFormatBar="collapsible"
                    textareaClassName="text-xs px-2.5 py-1.5 bg-[#FAFAFA] dark:bg-[#0B0D11]"
                  />
                  <input
                    type="text"
                    aria-label="Pull quote"
                    placeholder={lang === 'id' ? 'Pull-Quote sorotan (opsional)...' : 'Pull-Quote highlight (optional)...'}
                    value={sec.pullQuote || ''}
                    onChange={(e) => updateSection(sec.id, { pullQuote: e.target.value })}
                    className="w-full px-2 py-1 rounded bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-[11px] italic"
                  />
                  <input
                    type="text"
                    aria-label="Callout box"
                    placeholder={lang === 'id' ? 'Kotak Info / Callout Box (opsional)...' : 'Callout Box note (optional)...'}
                    value={sec.calloutBox || ''}
                    onChange={(e) => updateSection(sec.id, { calloutBox: e.target.value })}
                    className="w-full px-2 py-1 rounded bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-[11px]"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="xl:overflow-y-auto touch-pan-y p-4 sm:p-10 pb-28 xl:pb-10 bg-slate-100/70 dark:bg-[#0B0D11]">
            <div className="max-w-4xl mx-auto space-y-3">
              {showRuler && (
                <InteractivePaperRuler
                  paperWidthMm={210}
                  leftMarginMm={marginsMm.left}
                  rightMarginMm={marginsMm.right}
                  firstLineIndentMm={firstLineIndentMm}
                  onChangeLeftMargin={(left) => setMarginsMm((m) => ({ ...m, left }))}
                  onChangeRightMargin={(right) => setMarginsMm((m) => ({ ...m, right }))}
                  onChangeFirstLineIndent={setFirstLineIndentMm}
                />
              )}
              <div className="flex items-start gap-3">
                {showRuler && (
                  <div className="hidden sm:block shrink-0">
                    <InteractiveVerticalPaperRuler
                      paperHeightMm={297}
                      topMarginMm={marginsMm.top}
                      bottomMarginMm={marginsMm.bottom}
                      displayHeightPx={560}
                      onChangeTopMargin={(top) => setMarginsMm((m) => ({ ...m, top }))}
                      onChangeBottomMargin={(bottom) => setMarginsMm((m) => ({ ...m, bottom }))}
                    />
                  </div>
                )}
                <article
                  style={{
                    fontFamily: activeFont,
                    borderTopColor: accentColor,
                    paddingTop: `${Math.round(marginsMm.top * 1.4)}px`,
                    paddingBottom: `${Math.round(marginsMm.bottom * 1.4)}px`,
                    paddingLeft: `${Math.round(marginsMm.left * 1.4)}px`,
                    paddingRight: `${Math.round(marginsMm.right * 1.4)}px`,
                  }}
                  className={`flex-1 min-w-0 mx-auto bg-white text-slate-900 border border-slate-200 border-t-4 shadow-sm space-y-6 ${
                    data.format === 'webpage' ? 'max-w-[960px] rounded-2xl' : 'max-w-[820px]'
                  }`}
                >
                  <header
                    data-press-preview-section="press-lead"
                    className="border-b-2 border-slate-900 pb-4 flex items-end justify-between gap-4"
                  >
                    <div>
                      <div className="font-mono text-xs tracking-wider font-semibold" style={{ color: accentColor }}>
                        {data.masthead}
                      </div>
                      <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 text-balance">
                        {data.leadTitle}
                      </h1>
                    </div>
                    <div className="font-mono text-xs text-slate-500 text-right shrink-0">
                      <div>{data.issueLabel}</div>
                      <div>press.vz.gay · {data.format.toUpperCase()}</div>
                    </div>
                  </header>

                  {data.leadSummary && (
                    <div className="text-base text-slate-700 leading-relaxed border-b border-slate-200 pb-5">
                      <MarkdownRenderer markdown={data.leadSummary} compact lightSurface />
                    </div>
                  )}

                  <div className={`grid gap-6 ${colsClass}`}>
                    {data.sections.map((sec) => (
                      <div
                        key={sec.id}
                        data-press-preview-section={sec.id}
                        className={`space-y-2 ${
                          data.format === 'webpage'
                            ? 'p-4 rounded-xl border border-slate-200 bg-slate-50/50'
                            : ''
                        }`}
                      >
                        <div className="font-mono text-[11px] font-semibold" style={{ color: accentColor }}>
                          {sec.kicker}
                        </div>
                        <h2 className="font-display text-lg font-bold text-slate-900">{sec.heading}</h2>
                        {sec.dropCap && sec.body.length > 1 && /^[A-Za-z0-9]/.test(sec.body) ? (
                          <div className="text-sm text-slate-700 leading-relaxed">
                            <span
                              className="float-left text-4xl font-extrabold leading-none pr-2 pt-0.5"
                              style={{ color: accentColor }}
                            >
                              {sec.body.charAt(0)}
                            </span>
                            <MarkdownRenderer markdown={sec.body.slice(1)} compact lightSurface />
                          </div>
                        ) : (
                          <div className="text-sm text-slate-700 leading-relaxed">
                            <MarkdownRenderer markdown={sec.body} compact lightSurface />
                          </div>
                        )}
                        {sec.pullQuote && (
                          <blockquote
                            className="pl-3 py-1.5 my-2 border-l-4 bg-slate-50 text-sm italic text-slate-800"
                            style={{ borderLeftColor: accentColor }}
                          >
                            <MarkdownRenderer markdown={`“${sec.pullQuote}”`} compact lightSurface />
                          </blockquote>
                        )}
                        {sec.calloutBox && (
                          <aside
                            className="p-3 rounded-lg text-xs text-slate-800 border"
                            style={{
                              borderColor: `${accentColor}44`,
                              backgroundColor: `${accentColor}12`,
                            }}
                          >
                            <MarkdownRenderer markdown={sec.calloutBox} compact lightSurface />
                          </aside>
                        )}
                      </div>
                    ))}
                  </div>

                  {showPageNumbers && (
                    <footer className="pt-4 border-t border-slate-200 flex items-center justify-between text-[11px] font-mono text-slate-400">
                      <span>{data.masthead} · journal.vz.gay (OJS Ready)</span>
                      <span>Halaman 1 / 1</span>
                    </footer>
                  )}
                </article>
              </div>
            </div>
          </div>
        </div>
      </div>

      <EditorTextStatusBar
        doc={doc}
        lang={lang}
        contextLabel={`${data.sections.length} ${lang === 'id' ? 'rubrik' : 'sections'} · ${data.columns} col · ${data.format.toUpperCase()}`}
        spellCheckEnabled={spellCheckEnabled}
        spellCheckLang={spellCheckLang}
        spellIssueCount={pressSpellIssues.length}
        onToggleSpellCheck={() => setSpellCheckEnabled((v) => !v)}
        onChangeSpellCheckLang={setSpellCheckLang}
        onOpenManualSpellCheck={() => setSpellModalOpen(true)}
      />

      <HunspellSpellCheckModal
        open={spellModalOpen}
        lang={lang}
        spellLang={spellCheckLang}
        issues={pressSpellIssues}
        onChangeSpellLang={setSpellCheckLang}
        onReplaceWord={handleReplacePressSpellWord}
        onDictionaryChanged={() => {}}
        onClose={() => setSpellModalOpen(false)}
      />

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="press"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={(tpl) => {
          if (tpl.payload.pressData) {
            onChangePress(tpl.payload.pressData);
          }
        }}
      />

      <CitationManagerModal
        isOpen={citationModalOpen}
        lang={lang}
        style={citationStyle}
        autoAppendBibliography={false}
        items={citationItems}
        onClose={() => setCitationModalOpen(false)}
        onChangeStyle={setCitationStyle}
        onToggleAutoBibliography={() => {}}
        onUpdateItems={setCitationItems}
        onInsertInTextCitation={(item, idx) => {
          const cite = formatInTextCitation(item, citationStyle, idx);
          const lastSec = data.sections[data.sections.length - 1];
          if (lastSec) {
            updateSection(lastSec.id, { body: `${lastSec.body.trim()} ${cite}` });
          } else {
            onChangePress({ ...data, leadSummary: `${data.leadSummary.trim()} ${cite}` });
          }
        }}
        onInsertBibliographyBlock={() => {
          const bib = generateBibliographyMarkdown(citationItems, citationStyle, lang)
            .replace(/^##\s+[^\n]+\n+/, '')
            .trim();
          const sec: PressSection = {
            id: `sec-bib-${Date.now().toString(36)}`,
            kicker: 'REFERENSI & PUSTAKA (CITE.VZ.GAY)',
            heading: lang === 'id' ? 'Daftar Pustaka' : 'References',
            body: bib,
          };
          onChangePress({ ...data, sections: [...data.sections, sec] });
        }}
      />
    </div>
  );
}

