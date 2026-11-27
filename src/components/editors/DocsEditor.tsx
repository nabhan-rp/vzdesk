import { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Code,
  Columns2,
  Download,
  Eye,
  FileDown,
  Heading1,
  Heading2,
  Italic,
  List,
  Pencil,
  Printer,
  Quote,
  Table,
} from 'lucide-react';
import { DESK_COPY } from '../../data/i18n';
import type { DeskDocument, Language } from '../../types/desk';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import { addMediaQueryListener } from '../../utils/browserCompat';
import { markdownToOdtXml, markdownToRtf } from '../../utils/exportFormats';
import { computeDocumentStats, markdownToWordHtml } from '../../utils/markdownEngine';
import { getTemplatesForDocType } from '../../data/templatesGallery';
import { MarkdownRenderer } from './MarkdownRenderer';

interface DocsEditorProps {
  doc: DeskDocument;
  lang: Language;
  onChangeContent: (content: string) => void;
}

type ViewMode = 'write' | 'split' | 'preview';

export function DocsEditor({ doc, lang, onChangeContent }: DocsEditorProps) {
  const t = DESK_COPY[lang].editors.docs;
  const [mode, setMode] = useState<ViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'write' : 'split'
  );
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const content = doc.docContent ?? '';
  const stats = computeDocumentStats(content);
  const templates = getTemplatesForDocType('docs');

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const handleViewportChange = (e: MediaQueryListEvent | MediaQueryList) => {
      if (e.matches) {
        setMode((prev) => (prev === 'split' ? 'write' : prev));
      }
    };
    handleViewportChange(mq);
    return addMediaQueryListener(mq, handleViewportChange);
  }, []);

  const insertSnippet = (before: string, after = '', placeholder = '') => {
    const el = textareaRef.current;
    if (!el) {
      onChangeContent(`${content}\n${before}${placeholder}${after}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end) || placeholder;
    const next = content.slice(0, start) + before + selected + after + content.slice(end);
    onChangeContent(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursorPos = start + before.length + selected.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const handleExportMd = () => {
    downloadTextFile(slugifyFilename(doc.title, 'md'), content, 'text/markdown;charset=utf-8');
  };

  const handleExportDoc = () => {
    const html = markdownToWordHtml(doc.title, content);
    downloadTextFile(slugifyFilename(doc.title, 'doc'), html, 'application/msword;charset=utf-8');
  };

  const handleExportOdt = () => {
    const odt = markdownToOdtXml(doc.title, content);
    downloadTextFile(
      slugifyFilename(doc.title, 'odt'),
      odt,
      'application/vnd.oasis.opendocument.text;charset=utf-8'
    );
  };

  const handleExportRtf = () => {
    const rtf = markdownToRtf(doc.title, content);
    downloadTextFile(slugifyFilename(doc.title, 'rtf'), rtf, 'application/rtf;charset=utf-8');
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden">
      {/* Formatting & Export Toolbar (Single-row touch scroll on mobile) */}
      <div className="px-3 sm:px-6 py-2 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] mobile-toolbar-scroll flex md:flex-wrap items-center justify-between gap-2 sm:gap-3 no-print">
        <div className="flex items-center gap-1 shrink-0">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B] mr-1 sm:mr-2 shrink-0">
            {(
              [
                { id: 'write', icon: Pencil, label: t.writeMode, hideMobile: false },
                { id: 'split', icon: Columns2, label: t.splitMode, hideMobile: true },
                { id: 'preview', icon: Eye, label: t.previewMode, hideMobile: false },
              ] as const
            ).map(({ id, icon: Icon, label, hideMobile }) => (
              <button
                key={id}
                type="button"
                onClick={() => setMode(id)}
                className={`${
                  hideMobile ? 'hidden md:inline-flex' : 'inline-flex'
                } items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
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

          {mode !== 'preview' && (
            <div className="flex items-center gap-0.5 border-l border-slate-200 dark:border-[#232732] pl-2 shrink-0">
              <button
                type="button"
                onClick={() => insertSnippet('# ', '', 'Heading')}
                aria-label="Heading 1"
                title="Heading 1"
                className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
              >
                <Heading1 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => insertSnippet('## ', '', 'Section')}
                aria-label="Heading 2"
                title="Heading 2"
                className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
              >
                <Heading2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => insertSnippet('**', '**', 'bold')}
                aria-label="Bold"
                title="Bold"
                className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
              >
                <Bold className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => insertSnippet('*', '*', 'italic')}
                aria-label="Italic"
                title="Italic"
                className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
              >
                <Italic className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => insertSnippet('- ', '', 'List item')}
                aria-label="Bullet list"
                title="Bullet list"
                className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => insertSnippet('> ', '', 'Callout note')}
                aria-label="Blockquote"
                title="Blockquote"
                className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
              >
                <Quote className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => insertSnippet('```\n', '\n```', 'code')}
                aria-label="Code block"
                title="Code block"
                className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
              >
                <Code className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  insertSnippet(
                    '\n| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |\n'
                  )
                }
                aria-label="Insert table"
                title="Insert table"
                className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
              >
                <Table className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {templates.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                if (tpl.payload.docContent) onChangeContent(tpl.payload.docContent);
              }}
              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-[#232732] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-blue-500 cursor-pointer whitespace-nowrap"
            >
              Template: {tpl.name[lang]}
            </button>
          ))}

          <div className="hidden 2xl:flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums mx-1">
            <span>{stats.words} {t.words}</span>
            <span aria-hidden="true">·</span>
            <span>{stats.readingMinutes} {t.minRead}</span>
          </div>

          <button
            type="button"
            onClick={handleExportOdt}
            title="LibreOffice Writer (.odt)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>.odt</span>
          </button>

          <button
            type="button"
            onClick={handleExportRtf}
            title="Rich Text Format (.rtf)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>.rtf</span>
          </button>

          <button
            type="button"
            onClick={handleExportMd}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.md</span>
          </button>

          <button
            type="button"
            onClick={handleExportDoc}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>.doc</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-blue-500 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t.printPdf}</span>
          </button>
        </div>
      </div>

      {/* Main Writing & Preview Panes */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        {mode !== 'preview' && (
          <div
            className={`flex flex-col min-h-0 no-print ${
              mode === 'split'
                ? 'w-full md:w-1/2 border-b md:border-b-0 md:border-r border-slate-200 dark:border-[#232732]'
                : 'w-full max-w-4xl mx-auto'
            }`}
          >
            <textarea
              ref={textareaRef}
              aria-label="Markdown document editor"
              value={content}
              onChange={(e) => onChangeContent(e.target.value)}
              spellCheck={false}
              className="flex-1 w-full p-5 sm:p-7 bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-slate-100 font-mono text-sm leading-7 resize-none focus:outline-none"
            />
          </div>
        )}

        {mode !== 'write' && (
          <div
            className={`flex-1 min-h-0 overflow-y-auto bg-white dark:bg-[#13161C] ${
              mode === 'preview' ? 'px-6 sm:px-12 py-8' : 'px-6 sm:px-8 py-7'
            }`}
          >
            <article className="max-w-3xl mx-auto">
              <MarkdownRenderer markdown={content} />
            </article>
          </div>
        )}
      </div>
    </div>
  );
}
