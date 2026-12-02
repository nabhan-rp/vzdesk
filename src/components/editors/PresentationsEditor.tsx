import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  Eye,
  FolderOpen,
  Hash,
  Image as ImageIcon,
  LayoutTemplate,
  Lock,
  Maximize2,
  Minimize2,
  PenLine,
  Plus,
  SpellCheck,
  Table2,
  Trash2,
} from 'lucide-react';
import { DESK_COPY } from '../../data/i18n';
import type { BuiltInTemplate } from '../../data/templatesGallery';
import type {
  CitationItem,
  CitationStyle,
  DeskDocument,
  Language,
  PresentationData,
  SlideTheme,
  UserCustomFont,
  WorkspaceAssetItem,
} from '../../types/desk';
import {
  DEFAULT_DOC_RICH_SETTINGS,
  formatInTextCitation,
  generateBibliographyMarkdown,
} from '../../utils/citationEngine';
import {
  BUILTIN_DESK_FONTS,
  loadUserCustomFonts,
  resolveFontFamilyCss,
} from '../../utils/customFonts';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import { presentationToOdpXml } from '../../utils/exportFormats';
import { markdownToWordHtml, splitSlides } from '../../utils/markdownEngine';
import {
  checkMultilingualSpelling,
  transformTextCase,
  type SpellCheckLangCode,
  type TextCaseMode,
} from '../../utils/hunspellEngine';
import { getWorkspaceAssetUrl } from '../../utils/workspaceAssets';
import {
  compressUploadedImageFile,
  MAX_MEDIA_COMPRESSED_BYTES,
  MAX_MEDIA_RAW_UPLOAD_BYTES,
  type NextGenImageTarget,
} from '../../utils/mediaCompressor';
import type { PrintExportOptions } from '../../utils/pdfPrintEngine';
import { detectEmbeddedMediaInDoc, formatStorageBytes } from '../../utils/storageMeter';
import { CitationManagerModal } from '../CitationManagerModal';
import { ColorPickerPopover } from '../ColorPickerPopover';
import { EditorRibbon } from '../EditorRibbon';
import { CustomFontManagerModal } from '../CustomFontManagerModal';
import { EditorTextStatusBar } from '../EditorTextStatusBar';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import {
  HunspellSpellCheckModal,
  InlineSpellErrorBar,
  TableGridPickerPopover,
} from './DocsAdvancedDrawers';
import { MarkdownRenderer } from './MarkdownRenderer';
import { UniversalRichTextField } from './UniversalRichTextField';

interface PresentationsEditorProps {
  doc: DeskDocument;
  lang: Language;
  onChangePresentation: (data: PresentationData) => void;
  onSlideChange: (slideIndex: number) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}

const THEME_STYLES: Record<SlideTheme, { stage: string; inverted: boolean; footer: string }> = {
  editorial: {
    stage: 'bg-white text-slate-900 border-slate-200',
    inverted: false,
    footer: 'text-slate-400',
  },
  slate: {
    stage: 'bg-[#0F131B] text-white border-[#232732]',
    inverted: true,
    footer: 'text-slate-500',
  },
  blueprint: {
    stage: 'bg-[#102A63] text-white border-[#1E3F8A]',
    inverted: true,
    footer: 'text-blue-200/70',
  },
};

function parseSlideHeadingAndBody(rawMd: string): {
  headingPrefix: string;
  headingText: string;
  bodyText: string;
  images: Array<{ raw: string; alt: string; url: string }>;
} {
  const lines = rawMd.split('\n');
  let headingPrefix = '## ';
  let headingText = '';
  let bodyStartIdx = 0;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine.trim()) continue;
    const match = rawLine.trimStart().match(/^(#{1,3})\s+(.*)$/);
    if (match) {
      headingPrefix = `${match[1]} `;
      headingText = match[2];
      bodyStartIdx = i + 1;
    }
    break;
  }

  const remaining = lines.slice(bodyStartIdx).join('\n').replace(/^\n+/, '');
  const images: Array<{ raw: string; alt: string; url: string }> = [];
  const imgRegex = /!\[([^\]]*)\]\(([^)]+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = imgRegex.exec(remaining)) !== null) {
    images.push({ raw: m[0], alt: m[1], url: m[2] });
  }

  return {
    headingPrefix,
    headingText,
    bodyText: remaining,
    images,
  };
}

export function PresentationsEditor({
  doc,
  lang,
  onChangePresentation,
  onSlideChange,
  onOpenPrintPreview,
}: PresentationsEditorProps) {
  const t = DESK_COPY[lang].editors.presentations;
  const data: PresentationData = doc.presentationData ?? {
    markdown: '# New Slide Deck\n\nStart writing...',
    theme: 'editorial',
  };
  const slides = useMemo(() => splitSlides(data.markdown), [data.markdown]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [presenting, setPresenting] = useState(false);
  const [slideStageMode, setSlideStageMode] = useState<'canvas' | 'preview'>('canvas');
  const [showSlideNumbers, setShowSlideNumbers] = useState(true);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [citationModalOpen, setCitationModalOpen] = useState(false);
  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [citationStyle, setCitationStyle] = useState<CitationStyle>('apa7');
  const [citationItems, setCitationItems] = useState<CitationItem[]>(
    DEFAULT_DOC_RICH_SETTINGS.citations.items
  );
  const [mediaTarget, setMediaTarget] = useState<NextGenImageTarget>('webp');
  const [mediaStatus, setMediaStatus] = useState<string | null>(null);
  const [customFonts, setCustomFonts] = useState<UserCustomFont[]>(() => loadUserCustomFonts());
  const [ribbonCollapsed, setRibbonCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 768
  );
  const [tableGridOpen, setTableGridOpen] = useState(false);
  const [spellCheckEnabled, setSpellCheckEnabled] = useState(true);
  const [spellCheckLang, setSpellCheckLang] = useState<SpellCheckLangCode>(lang === 'id' ? 'id' : 'en');
  const [spellModalOpen, setSpellModalOpen] = useState(false);
  const [slideImageTransform, setSlideImageTransform] = useState<'resize' | 'skew' | 'corner'>('resize');
  const mediaInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const sync = () => setCustomFonts(loadUserCustomFonts());
    window.addEventListener('vz:custom-fonts-updated', sync);
    return () => window.removeEventListener('vz:custom-fonts-updated', sync);
  }, []);

  const safeIndex = Math.min(activeIndex, slides.length - 1);
  const currentSlide = slides[safeIndex];
  const parsedSlide = useMemo(
    () => parseSlideHeadingAndBody(currentSlide.markdown),
    [currentSlide.markdown]
  );
  const themeStyle = THEME_STYLES[data.theme] ?? THEME_STYLES.editorial;
  const customStageStyle: React.CSSProperties = {
    ...(data.bgColor ? { backgroundColor: data.bgColor } : {}),
    ...(data.textColor ? { color: data.textColor } : {}),
    ...(data.accentColor ? { borderColor: data.accentColor } : {}),
    ...(data.fontFamily ? { fontFamily: resolveFontFamilyCss(data.fontFamily) } : {}),
  };
  const hasEmbeddedMedia = detectEmbeddedMediaInDoc(doc);
  const isMdLocked = hasEmbeddedMedia || slides.length > 1;

  const slideSpellIssues = useMemo(
    () => (spellCheckEnabled ? checkMultilingualSpelling(currentSlide.markdown, spellCheckLang) : []),
    [spellCheckEnabled, currentSlide.markdown, spellCheckLang]
  );

  useEffect(() => {
    onSlideChange(safeIndex);
  }, [safeIndex, onSlideChange]);

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F5' && !presenting) {
        e.preventDefault();
        setPresenting(true);
        if (typeof document !== 'undefined' && document.documentElement.requestFullscreen) {
          void document.documentElement.requestFullscreen().catch(() => undefined);
        }
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [presenting]);

  useEffect(() => {
    if (!presenting) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPresenting(false);
        if (typeof document !== 'undefined' && document.fullscreenElement && document.exitFullscreen) {
          void document.exitFullscreen().catch(() => undefined);
        }
      }
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        setActiveIndex((prev) => Math.min(slides.length - 1, prev + 1));
      }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setActiveIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [presenting, slides.length]);

  const updateCurrentSlideMarkdown = (nextSlideMd: string) => {
    const nextSlides = slides.map((s, idx) => (idx === safeIndex ? nextSlideMd : s.markdown));
    onChangePresentation({
      ...data,
      markdown: nextSlides.join('\n\n---\n\n'),
    });
  };

  const handleReplaceSlideSpellWord = (wrongWord: string, suggestion: string) => {
    const escaped = wrongWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
    updateCurrentSlideMarkdown(currentSlide.markdown.replace(regex, suggestion));
  };

  const handleSlideCaseTransform = (mode: TextCaseMode) => {
    updateCurrentSlideMarkdown(transformTextCase(currentSlide.markdown, mode));
  };

  const handleInsertSlideTable = (rows: number, cols: number) => {
    const header = `| ${Array.from({ length: cols }, (_, i) => `Kolom ${i + 1}`).join(' | ')} |`;
    const sep = `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`;
    const bodyRows = Array.from({ length: Math.max(1, rows - 1) }, (_, r) =>
      `| ${Array.from({ length: cols }, (__, c) => `Data ${r + 1}.${c + 1}`).join(' | ')} |`
    );
    const mdTable = `\n\n${[header, sep, ...bodyRows].join('\n')}\n`;
    updateCurrentSlideMarkdown(`${currentSlide.markdown.trim()}${mdTable}`);
  };

  const updateSlideHeadingOnCanvas = (nextHeading: string) => {
    const prefix = parsedSlide.headingPrefix || '## ';
    const rebuilt = nextHeading.trim()
      ? `${prefix}${nextHeading}${parsedSlide.bodyText ? `\n\n${parsedSlide.bodyText}` : ''}`
      : parsedSlide.bodyText;
    updateCurrentSlideMarkdown(rebuilt);
  };

  const updateSlideBodyOnCanvas = (nextBody: string) => {
    const prefix = parsedSlide.headingPrefix || '## ';
    const rebuilt = parsedSlide.headingText
      ? `${prefix}${parsedSlide.headingText}\n\n${nextBody}`
      : nextBody;
    updateCurrentSlideMarkdown(rebuilt);
  };

  const addSlide = () => {
    const appended = `${data.markdown.trim()}\n\n---\n\n## Slide ${slides.length + 1}\n\n- Poin utama pertama\n- Poin utama kedua`;
    onChangePresentation({ ...data, markdown: appended });
    setActiveIndex(slides.length);
  };

  const duplicateCurrentSlide = () => {
    const nextSlides = slides.map((s) => s.markdown);
    nextSlides.splice(safeIndex + 1, 0, currentSlide.markdown);
    onChangePresentation({ ...data, markdown: nextSlides.join('\n\n---\n\n') });
    setActiveIndex(safeIndex + 1);
  };

  const deleteCurrentSlide = () => {
    if (slides.length <= 1) return;
    const nextSlides = slides.filter((_, idx) => idx !== safeIndex).map((s) => s.markdown);
    onChangePresentation({ ...data, markdown: nextSlides.join('\n\n---\n\n') });
    setActiveIndex(Math.max(0, safeIndex - 1));
  };

  const currentSpeakerNote = data.speakerNotes?.[safeIndex] ?? '';
  const updateSpeakerNote = (note: string) => {
    onChangePresentation({
      ...data,
      speakerNotes: {
        ...(data.speakerNotes || {}),
        [safeIndex]: note,
      },
    });
  };

  const handleApplyTemplate = (tpl: BuiltInTemplate) => {
    if (tpl.payload.presentationData) {
      onChangePresentation(tpl.payload.presentationData);
      setActiveIndex(0);
      setSlideStageMode('canvas');
    }
  };

  const handleUploadSlideImage = async (file: File) => {
    setMediaStatus(null);
    const res = await compressUploadedImageFile(file, mediaTarget);
    if (!res.ok) {
      setMediaStatus(res.error[lang]);
      return;
    }
    const mdImg = `\n\n![${file.name.replace(/\.[^.]+$/, '')} (${res.formatLabel} · ${formatStorageBytes(
      res.compressedBytes
    )})](${res.dataUrl})\n`;
    updateCurrentSlideMarkdown(`${currentSlide.markdown.trim()}${mdImg}`);
    setMediaStatus(
      `${res.formatLabel}: ${formatStorageBytes(res.originalBytes)} → ${formatStorageBytes(
        res.compressedBytes
      )} (-${res.savedPercent}% R2)`
    );
  };

  const handleInsertAssetFromGallery = (asset: WorkspaceAssetItem) => {
    const mdImg = `\n\n![${asset.fileName} (${asset.virtualPath})](${getWorkspaceAssetUrl(asset)})\n`;
    updateCurrentSlideMarkdown(`${currentSlide.markdown.trim()}${mdImg}`);
    setMediaStatus(
      lang === 'id'
        ? `Disisipkan dari Galeri Aset: ${asset.virtualPath} (SHA-256 terverifikasi)`
        : `Inserted from Asset Gallery: ${asset.virtualPath}`
    );
    setAssetModalOpen(false);
  };

  const handleExportHtml = () => {
    const html = markdownToWordHtml(doc.title, data.markdown.replace(/\n---\n/g, '\n\n---\n\n'));
    downloadTextFile(slugifyFilename(doc.title, 'html'), html, 'text/html;charset=utf-8');
  };

  const handleExportOdp = () => {
    const odp = presentationToOdpXml(
      doc.title,
      slides.map((s) => ({ title: s.title, markdown: s.markdown }))
    );
    downloadTextFile(
      slugifyFilename(doc.title, 'odp'),
      odp,
      'application/vnd.oasis.opendocument.presentation;charset=utf-8'
    );
  };

  if (presenting) {
    return (
      <div className="fixed inset-0 z-50 bg-[#0B0D11] flex flex-col justify-between p-6 sm:p-12">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="font-mono">{doc.title} · presentations.vz.gay</span>
          <button
            type="button"
            onClick={() => setPresenting(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-medium cursor-pointer"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span>{t.exitPresent}</span>
          </button>
        </div>

        <div className="flex-1 flex items-center justify-center py-6">
          <div
            style={customStageStyle}
            className={`w-full max-w-5xl aspect-video rounded-2xl border p-10 sm:p-16 flex flex-col justify-between shadow-2xl ${themeStyle.stage}`}
          >
            <div className="my-auto">
              <MarkdownRenderer markdown={currentSlide.markdown} inverted={themeStyle.inverted} />
            </div>
            <div className={`flex items-center justify-between text-xs font-mono tabular-nums ${themeStyle.footer}`}>
              <span>VZ Presentations · presentations.vz.gay</span>
              {showSlideNumbers && (
                <span>
                  {safeIndex + 1} / {slides.length}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={safeIndex === 0}
            onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white text-xs font-medium cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>{t.prevSlide}</span>
          </button>
          <span className="font-mono text-xs text-slate-300 tabular-nums px-2">
            {safeIndex + 1} / {slides.length}
          </span>
          <button
            type="button"
            disabled={safeIndex >= slides.length - 1}
            onClick={() => setActiveIndex((i) => Math.min(slides.length - 1, i + 1))}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-medium cursor-pointer"
          >
            <span>{t.nextSlide}</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100dvh-3rem)] sm:h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden">
      {/* Hidden Slide Image Upload Input (mounted across tabs) */}
      <input
        ref={mediaInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif,image/jxl,image/gif"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleUploadSlideImage(file);
          e.target.value = '';
        }}
      />

      {/* Unified Grouped Tabbed Ribbon (VZ Presentations) */}
      <EditorRibbon
        lang={lang}
        testIdPrefix="presentations-ribbon"
        defaultTabId="home"
        rightSlot={
          <button
            type="button"
            onClick={() => setPresenting(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900 dark:bg-blue-600 text-white text-[11px] font-medium hover:bg-slate-800 dark:hover:bg-blue-500 cursor-pointer whitespace-nowrap"
          >
            <Maximize2 className="w-3 h-3" />
            <span>{t.presentMode}</span>
          </button>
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
                  onClick={addSlide}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.addSlide.replace(/^\+\s*/, '')}</span>
                </button>

                <select
                  aria-label="Font slide"
                  value={data.fontFamily || 'sans'}
                  onChange={(e) => onChangePresentation({ ...data, fontFamily: e.target.value })}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs max-w-[130px]"
                >
                  {BUILTIN_DESK_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>{f.label}</option>
                  ))}
                  {customFonts.map((f) => (
                    <option key={f.id} value={f.familyName}>{f.familyName}</option>
                  ))}
                </select>

                <select
                  aria-label="Slide text capitalization"
                  defaultValue=""
                  onChange={(e) => {
                    const mode = e.target.value as TextCaseMode;
                    if (mode) handleSlideCaseTransform(mode);
                    e.target.value = '';
                  }}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs font-semibold"
                >
                  <option value="" disabled>Aa</option>
                  <option value="uppercase">UPPERCASE</option>
                  <option value="lowercase">lowercase</option>
                  <option value="titlecase">Title Case</option>
                  <option value="sentencecase">Sentence case</option>
                </select>

                <button
                  type="button"
                  onClick={() => setSpellModalOpen(true)}
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <SpellCheck className="w-3.5 h-3.5" />
                  <span>Hunspell ({slideSpellIssues.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTemplatesModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-500/20 cursor-pointer whitespace-nowrap"
                >
                  <LayoutTemplate className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
                </button>
              </>
            ),
          },
          {
            id: 'design',
            labelId: 'Slide & Desain',
            labelEn: 'Slide & Design',
            content: (
              <>
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B]">
                  {(
                    [
                      { id: 'editorial', label: t.themeEditorial },
                      { id: 'slate', label: t.themeSlate },
                      { id: 'blueprint', label: t.themeBlueprint },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onChangePresentation({
                          ...data,
                          theme: opt.id,
                          bgColor: undefined,
                          textColor: undefined,
                        })
                      }
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        data.theme === opt.id
                          ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <ColorPickerPopover
                  label={lang === 'id' ? 'Latar' : 'BG'}
                  value={data.bgColor || (themeStyle.inverted ? '#0f131b' : '#ffffff')}
                  onChange={(bgColor) => onChangePresentation({ ...data, bgColor })}
                  compact
                />
                <ColorPickerPopover
                  label={lang === 'id' ? 'Teks' : 'Text'}
                  value={data.textColor || (themeStyle.inverted ? '#ffffff' : '#0f172a')}
                  onChange={(textColor) => onChangePresentation({ ...data, textColor })}
                  compact
                />
                <ColorPickerPopover
                  label={lang === 'id' ? 'Aksen' : 'Accent'}
                  value={data.accentColor || '#2563eb'}
                  onChange={(accentColor) => onChangePresentation({ ...data, accentColor })}
                  compact
                />

                <button
                  type="button"
                  onClick={() => setShowSlideNumbers((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
                    showSlideNumbers
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Hash className="w-3.5 h-3.5" />
                  <span>{showSlideNumbers ? 'Nomor Slide' : 'Tanpa Nomor'}</span>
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
                    onSelectGrid={(r, c) => handleInsertSlideTable(r, c)}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setCitationModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <BookMarked className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Sitasi (cite.vz.gay)' : 'Citations'}</span>
                </button>

                <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden">
                  <select
                    aria-label="Target kompresi gambar slide"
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
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>{lang === 'id' ? '+ Gambar / Media R2' : '+ R2 Media'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  data-testid="presentations-open-asset-gallery"
                  onClick={() => setAssetModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/80 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-500/20 cursor-pointer whitespace-nowrap"
                >
                  <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>{lang === 'id' ? 'Galeri Aset (/assets)' : 'Asset Gallery'}</span>
                </button>
              </>
            ),
          },
          {
            id: 'export',
            labelId: 'Presentasi & Ekspor',
            labelEn: 'Present & Export',
            content: (
              <>
                <button
                  type="button"
                  onClick={() => setPresenting(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-blue-500 cursor-pointer whitespace-nowrap"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>{t.presentMode}</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportOdp}
                  title="LibreOffice Impress (.odp)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>.odp (Impress)</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportHtml}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.exportHtml}</span>
                </button>
                {isMdLocked ? (
                  <button
                    type="button"
                    disabled
                    title={
                      lang === 'id'
                        ? 'Unduhan .md tunggal dikunci untuk dek multi-slide/media. Gunakan .odp (Impress), .html, atau PDF.'
                        : '.md download locked for multi-slide/media deck. Use .odp (Impress), .html, or PDF.'
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50/80 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-mono cursor-not-allowed opacity-85 whitespace-nowrap"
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
                        data.markdown,
                        'text/markdown;charset=utf-8'
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.md</span>
                  </button>
                )}
                <PrintExportButtons
                  doc={doc}
                  lang={lang}
                  onOpenPrintPreview={onOpenPrintPreview}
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
        issues={slideSpellIssues}
        uiLang={lang}
        onReplaceWord={handleReplaceSlideSpellWord}
        onAddWordToDictionary={() => {}}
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

      {/* Main 3-Panel Studio */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Slide Thumbnails */}
        <div className="lg:w-56 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] p-2 sm:p-3 flex lg:flex-col gap-2 overflow-x-auto no-scrollbar lg:overflow-y-auto shrink-0 no-print">
          <div className="hidden lg:flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 px-1 pb-1">
            <span>{t.slidesLabel}</span>
            <span className="font-mono tabular-nums">{slides.length}</span>
          </div>
          {slides.map((slide, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className={`min-w-[135px] sm:min-w-[160px] lg:min-w-0 text-left p-2 sm:p-2.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                idx === safeIndex
                  ? 'border-blue-600 bg-white dark:bg-[#13161C]'
                  : 'border-slate-200 dark:border-[#232732] bg-white/70 dark:bg-[#13161C]/60 hover:border-slate-300 dark:hover:border-[#343B4C]'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                <span>0{idx + 1}</span>
              </div>
              <div className="mt-1 text-xs font-semibold text-slate-900 dark:text-white truncate">
                {slide.title}
              </div>
              {slide.subtitle && (
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {slide.subtitle}
                </div>
              )}
            </button>
          ))}
        </div>

        {/* Interactive 16:9 Slide Stage + Active Slide Source */}
        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto bg-[#F4F6F9] dark:bg-[#0B0D11] p-4 sm:p-6 gap-5">
          <div className="w-full max-w-4xl mx-auto space-y-2 shrink-0">
            {/* Stage Mode Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs no-print">
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
                <button
                  type="button"
                  data-testid="slide-stage-edit-mode"
                  onClick={() => setSlideStageMode('canvas')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    slideStageMode === 'canvas'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <PenLine className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Edit Langsung di Slide (16:9)' : 'Direct Slide Edit (16:9)'}</span>
                </button>
                <button
                  type="button"
                  data-testid="slide-stage-preview-mode"
                  onClick={() => setSlideStageMode('preview')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    slideStageMode === 'preview'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Pratinjau Render' : 'Rendered Preview'}</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {parsedSlide.images.length > 0 && (
                  <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSlideImageTransform('resize')}
                      className={`px-2 py-0.5 rounded cursor-pointer ${
                        slideImageTransform === 'resize'
                          ? 'bg-blue-600 text-white font-semibold'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Resize
                    </button>
                    <button
                      type="button"
                      onClick={() => setSlideImageTransform('skew')}
                      className={`px-2 py-0.5 rounded cursor-pointer ${
                        slideImageTransform === 'skew'
                          ? 'bg-indigo-600 text-white font-semibold'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Miring/Trapesium
                    </button>
                    <button
                      type="button"
                      onClick={() => setSlideImageTransform('corner')}
                      className={`px-2 py-0.5 rounded cursor-pointer ${
                        slideImageTransform === 'corner'
                          ? 'bg-purple-600 text-white font-semibold'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Sudut Bebas
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setAssetModalOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-white dark:bg-[#13161C] text-indigo-700 dark:text-indigo-300 font-medium hover:bg-indigo-50 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? '+ Sisipkan Gambar dari /assets' : '+ Insert from /assets'}</span>
                </button>
              </div>
            </div>

            <div
              style={customStageStyle}
              onClick={() => {
                if (slideStageMode === 'preview') {
                  setSlideStageMode('canvas');
                }
              }}
              className={`aspect-video rounded-xl border p-6 sm:p-10 flex flex-col justify-between shadow-sm overflow-y-auto ${themeStyle.stage}`}
            >
              {slideStageMode === 'canvas' ? (
                <div className="my-auto flex flex-col gap-3 w-full">
                  <input
                    type="text"
                    data-testid="slide-canvas-title-input"
                    aria-label={lang === 'id' ? 'Judul Slide' : 'Slide Title'}
                    spellCheck={spellCheckEnabled}
                    lang={spellCheckLang}
                    value={parsedSlide.headingText}
                    onChange={(e) => updateSlideHeadingOnCanvas(e.target.value)}
                    placeholder={lang === 'id' ? 'Ketik judul slide di sini...' : 'Type slide title here...'}
                    className={`w-full bg-transparent font-display text-2xl sm:text-3xl font-bold tracking-tight border-b border-dashed pb-2 focus:outline-none ${
                      themeStyle.inverted
                        ? 'border-white/25 focus:border-blue-400 placeholder:text-white/40'
                        : 'border-slate-300 focus:border-blue-600 placeholder:text-slate-400'
                    }`}
                  />
                  <UniversalRichTextField
                    key={`slide-body-${doc.id}-${safeIndex}`}
                    lang={lang}
                    testId="slide-canvas-body-input"
                    ariaLabel={lang === 'id' ? 'Isi Slide' : 'Slide Content'}
                    value={parsedSlide.bodyText}
                    onChange={updateSlideBodyOnCanvas}
                    rows={6}
                    showFormatBar="collapsible"
                    placeholder={
                      lang === 'id'
                        ? 'Ketik poin-poin slide, paragraf, atau tabel Markdown langsung di kanvas slide ini...'
                        : 'Type slide bullet points, paragraphs, or Markdown directly on this slide canvas...'
                    }
                    textareaClassName={`bg-transparent text-sm sm:text-base leading-relaxed p-2.5 border-dashed ${
                      themeStyle.inverted
                        ? '!text-white border-white/25 focus:border-blue-400 placeholder:text-white/40'
                        : '!text-slate-900 border-slate-300/80 focus:border-blue-600 placeholder:text-slate-400'
                    }`}
                  />
                  {parsedSlide.images.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      {parsedSlide.images.map((img, imgIdx) => (
                        <div
                          key={`${img.alt}-${imgIdx}`}
                          className="relative rounded-lg border border-blue-400/50 overflow-hidden bg-black/5 p-1.5 flex flex-col gap-1"
                        >
                          <img
                            src={img.url}
                            alt={img.alt}
                            style={{
                              transform:
                                slideImageTransform === 'skew'
                                  ? 'perspective(520px) rotateY(8deg) skewX(-4deg)'
                                  : slideImageTransform === 'corner'
                                  ? 'perspective(520px) rotateX(6deg) rotateY(-6deg)'
                                  : undefined,
                            }}
                            className="max-h-36 w-full object-contain rounded transition-transform"
                          />
                          <div className="flex items-center justify-between text-[11px] font-mono opacity-80 px-1">
                            <span className="truncate">{img.alt || 'Gambar Slide'}</span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateCurrentSlideMarkdown(
                                  currentSlide.markdown.replace(img.raw, '').trim()
                                );
                              }}
                              className="text-rose-500 hover:underline cursor-pointer"
                            >
                              {lang === 'id' ? 'Hapus' : 'Remove'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="my-auto cursor-text" title={lang === 'id' ? 'Klik untuk mengedit slide ini' : 'Click to edit this slide'}>
                  <MarkdownRenderer
                    markdown={currentSlide.markdown}
                    inverted={themeStyle.inverted}
                    compact
                  />
                </div>
              )}

              <div className={`pt-4 flex items-center justify-between text-xs font-mono tabular-nums ${themeStyle.footer}`}>
                <span>{doc.title}</span>
                <div className="flex items-center gap-3">
                  <span className="text-[11px] opacity-75">
                    {slideStageMode === 'canvas'
                      ? lang === 'id'
                        ? 'Mode Edit Kanvas Aktif'
                        : 'Canvas Edit Active'
                      : lang === 'id'
                      ? 'Klik slide untuk mengedit'
                      : 'Click slide to edit'}
                  </span>
                  {showSlideNumbers && (
                    <span>
                      {safeIndex + 1} / {slides.length}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="w-full max-w-4xl mx-auto rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden shrink-0 no-print">
            <div className="px-4 py-2 border-b border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-2">
                <span className="font-mono font-semibold">Slide {safeIndex + 1} Markdown</span>
                <select
                  aria-label="Transisi slide"
                  value={data.transition || 'fade'}
                  onChange={(e) =>
                    onChangePresentation({
                      ...data,
                      transition: e.target.value as 'none' | 'fade' | 'slide' | 'zoom',
                    })
                  }
                  className="px-2 py-0.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-[11px]"
                >
                  <option value="none">Transisi: Tanpa</option>
                  <option value="fade">Transisi: Fade</option>
                  <option value="slide">Transisi: Slide</option>
                  <option value="zoom">Transisi: Zoom</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={duplicateCurrentSlide}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-[#232732] hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>{lang === 'id' ? 'Duplikat' : 'Duplicate'}</span>
                </button>
                <button
                  type="button"
                  disabled={slides.length <= 1}
                  onClick={deleteCurrentSlide}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-200 dark:border-rose-500/30 text-rose-600 disabled:opacity-40 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{lang === 'id' ? 'Hapus' : 'Delete'}</span>
                </button>
                <button
                  type="button"
                  disabled={safeIndex === 0}
                  onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                  className="px-2 py-0.5 rounded border border-slate-200 dark:border-[#232732] disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                >
                  {t.prevSlide}
                </button>
                <button
                  type="button"
                  disabled={safeIndex >= slides.length - 1}
                  onClick={() => setActiveIndex((i) => Math.min(slides.length - 1, i + 1))}
                  className="px-2 py-0.5 rounded border border-slate-200 dark:border-[#232732] disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                >
                  {t.nextSlide}
                </button>
              </div>
            </div>
            <div className="p-3">
              <UniversalRichTextField
                key={`${doc.id}-slide-${safeIndex}`}
                lang={lang}
                ariaLabel="Active slide markdown source"
                value={currentSlide.markdown}
                onChange={updateCurrentSlideMarkdown}
                rows={5}
                showFormatBar="full"
                textareaClassName="font-mono text-xs sm:text-sm leading-6"
              />
            </div>
            {/* Presenter Speaker Notes Drawer */}
            <div className="border-t border-slate-200 dark:border-[#232732] bg-slate-50/70 dark:bg-[#0F1218] px-4 py-2.5">
              <UniversalRichTextField
                lang={lang}
                label={
                  lang === 'id'
                    ? `Catatan Pembicara (Speaker Notes — Slide ${safeIndex + 1})`
                    : `Speaker Notes (Slide ${safeIndex + 1})`
                }
                value={currentSpeakerNote}
                onChange={updateSpeakerNote}
                rows={2}
                showFormatBar="collapsible"
                enablePreviewToggle
                compactPreview
                placeholder={
                  lang === 'id'
                    ? 'Tulis panduan bicara atau poin penjelasan yang hanya tampil untuk presenter...'
                    : 'Add presenter talking points for this slide...'
                }
                textareaClassName="text-xs px-3 py-1.5"
              />
            </div>
          </div>
        </div>
      </div>

      <EditorTextStatusBar
        doc={doc}
        lang={lang}
        contextLabel={`Slide ${safeIndex + 1} / ${slides.length} · ${data.theme.toUpperCase()}`}
        spellCheckEnabled={spellCheckEnabled}
        spellCheckLang={spellCheckLang}
        spellIssueCount={slideSpellIssues.length}
        onToggleSpellCheck={() => setSpellCheckEnabled((v) => !v)}
        onChangeSpellCheckLang={setSpellCheckLang}
        onOpenManualSpellCheck={() => setSpellModalOpen(true)}
      />

      <HunspellSpellCheckModal
        open={spellModalOpen}
        lang={lang}
        spellLang={spellCheckLang}
        issues={slideSpellIssues}
        onChangeSpellLang={setSpellCheckLang}
        onReplaceWord={handleReplaceSlideSpellWord}
        onDictionaryChanged={() => {}}
        onClose={() => setSpellModalOpen(false)}
      />

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="presentations"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={handleApplyTemplate}
      />

      <CustomFontManagerModal
        open={assetModalOpen}
        onClose={() => setAssetModalOpen(false)}
        lang={lang}
        initialSubTab="assets"
        onSelectAsset={handleInsertAssetFromGallery}
        onSelectFont={(fontFamilyName) => {
          onChangePresentation({ ...data, fontFamily: fontFamilyName });
          setAssetModalOpen(false);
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
          updateCurrentSlideMarkdown(`${currentSlide.markdown.trim()} ${cite}`);
        }}
        onInsertBibliographyBlock={() => {
          const bib = generateBibliographyMarkdown(citationItems, citationStyle, lang);
          if (bib) {
            onChangePresentation({
              ...data,
              markdown: `${data.markdown.trim()}\n\n---\n\n${bib}`,
            });
            setActiveIndex(slides.length);
          }
        }}
      />
    </div>
  );
}
