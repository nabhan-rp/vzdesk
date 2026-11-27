import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize2,
  Minimize2,
  Plus,
  Printer,
} from 'lucide-react';
import { DESK_COPY } from '../../data/i18n';
import type { DeskDocument, Language, PresentationData, SlideTheme } from '../../types/desk';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import { presentationToOdpXml } from '../../utils/exportFormats';
import { getTemplatesForDocType } from '../../data/templatesGallery';
import { markdownToWordHtml, splitSlides } from '../../utils/markdownEngine';
import { MarkdownRenderer } from './MarkdownRenderer';

interface PresentationsEditorProps {
  doc: DeskDocument;
  lang: Language;
  onChangePresentation: (data: PresentationData) => void;
  onSlideChange: (slideIndex: number) => void;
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

export function PresentationsEditor({
  doc,
  lang,
  onChangePresentation,
  onSlideChange,
}: PresentationsEditorProps) {
  const t = DESK_COPY[lang].editors.presentations;
  const data: PresentationData = doc.presentationData ?? {
    markdown: '# New Slide Deck\n\nStart writing...',
    theme: 'editorial',
  };
  const slides = useMemo(() => splitSlides(data.markdown), [data.markdown]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [presenting, setPresenting] = useState(false);
  const templates = getTemplatesForDocType('presentations');

  const safeIndex = Math.min(activeIndex, slides.length - 1);
  const currentSlide = slides[safeIndex];
  const themeStyle = THEME_STYLES[data.theme] ?? THEME_STYLES.editorial;

  useEffect(() => {
    onSlideChange(safeIndex);
  }, [safeIndex, onSlideChange]);

  useEffect(() => {
    if (!presenting) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresenting(false);
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        setActiveIndex((prev) => Math.min(slides.length - 1, prev + 1));
      }
      if (e.key === 'ArrowLeft') {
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

  const addSlide = () => {
    const appended = `${data.markdown.trim()}\n\n---\n\n## Slide ${slides.length + 1}\n\n- Poin utama pertama\n- Poin utama kedua`;
    onChangePresentation({ ...data, markdown: appended });
    setActiveIndex(slides.length);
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
            className={`w-full max-w-5xl aspect-video rounded-2xl border p-10 sm:p-16 flex flex-col justify-between shadow-2xl ${themeStyle.stage}`}
          >
            <div className="my-auto">
              <MarkdownRenderer markdown={currentSlide.markdown} inverted={themeStyle.inverted} />
            </div>
            <div className={`flex items-center justify-between text-xs font-mono tabular-nums ${themeStyle.footer}`}>
              <span>VZ Presentations · presentations.vz.gay</span>
              <span>
                {safeIndex + 1} / {slides.length}
              </span>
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
    <div className="flex flex-col h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden">
      {/* Toolbar */}
      <div className="px-3 sm:px-6 py-2 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] mobile-toolbar-scroll flex md:flex-wrap items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={addSlide}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.addSlide.replace(/^\+\s*/, '')}</span>
          </button>

          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B] shrink-0">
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
                onClick={() => onChangePresentation({ ...data, theme: opt.id })}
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

          {templates.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                if (tpl.payload.presentationData) {
                  onChangePresentation(tpl.payload.presentationData);
                  setActiveIndex(0);
                }
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-blue-500 cursor-pointer whitespace-nowrap"
            >
              Template: {tpl.name[lang]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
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
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.exportHtml}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => setPresenting(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-blue-500 cursor-pointer whitespace-nowrap"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>{t.presentMode}</span>
          </button>
        </div>
      </div>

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

        {/* Slide Preview Stage + Active Slide Source */}
        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto bg-[#F4F6F9] dark:bg-[#0B0D11] p-4 sm:p-6 gap-5">
          <div className="w-full max-w-4xl mx-auto">
            <div
              className={`aspect-video rounded-xl border p-6 sm:p-10 flex flex-col justify-between shadow-sm overflow-y-auto ${themeStyle.stage}`}
            >
              <div className="my-auto">
                <MarkdownRenderer
                  markdown={currentSlide.markdown}
                  inverted={themeStyle.inverted}
                  compact
                />
              </div>
              <div className={`pt-4 flex items-center justify-between text-xs font-mono tabular-nums ${themeStyle.footer}`}>
                <span>{doc.title}</span>
                <span>
                  {safeIndex + 1} / {slides.length}
                </span>
              </div>
            </div>
          </div>

          <div className="w-full max-w-4xl mx-auto rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden no-print">
            <div className="px-4 py-2 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono">Slide {safeIndex + 1} Markdown</span>
              <div className="flex items-center gap-2">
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
            <textarea
              aria-label="Active slide markdown source"
              value={currentSlide.markdown}
              onChange={(e) => updateCurrentSlideMarkdown(e.target.value)}
              rows={7}
              className="w-full p-4 bg-transparent font-mono text-xs sm:text-sm text-slate-900 dark:text-slate-100 leading-6 focus:outline-none resize-y"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
