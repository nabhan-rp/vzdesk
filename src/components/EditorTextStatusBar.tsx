import { useMemo } from 'react';
import type { DeskDocument, Language } from '../types/desk';
import { getDocumentRealtimeTextMetrics } from '../utils/tocAndMetricsEngine';

interface EditorTextStatusBarProps {
  doc: DeskDocument;
  lang: Language;
  /** Optional live un-debounced docContent string (e.g., from DocsEditor buffer) for instant keystroke updates */
  liveDocContentOverride?: string;
  /** Optional extra context label (e.g. current mode or active entry/section info) */
  contextLabel?: string;
}

export function EditorTextStatusBar({
  doc,
  lang,
  liveDocContentOverride,
  contextLabel,
}: EditorTextStatusBarProps) {
  const metrics = useMemo(
    () => getDocumentRealtimeTextMetrics(doc, liveDocContentOverride),
    [doc, liveDocContentOverride]
  );

  if (!metrics.isTextSupported) return null;

  return (
    <footer
      data-testid={`editor-text-status-bar-${doc.type}`}
      aria-live="polite"
      className="px-3 sm:px-6 py-1.5 bg-white dark:bg-[#13161C] border-t border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400 shrink-0 no-print"
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono tabular-nums">
        <span data-testid="status-bar-words" className="text-slate-800 dark:text-slate-200 font-medium">
          {metrics.words.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')}{' '}
          {lang === 'id' ? 'kata' : metrics.words === 1 ? 'word' : 'words'}
        </span>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
          ·
        </span>
        <span data-testid="status-bar-chars">
          {metrics.characters.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')}{' '}
          {lang === 'id' ? 'karakter' : 'chars'}
        </span>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
          ·
        </span>
        <span data-testid="status-bar-chars-nospace" className="hidden sm:inline">
          {metrics.charactersNoSpaces.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')}{' '}
          {lang === 'id' ? 'tanpa spasi' : 'no spaces'}
        </span>
        <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-slate-600">
          ·
        </span>
        <span data-testid="status-bar-paragraphs">
          {metrics.paragraphs.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')}{' '}
          {lang === 'id' ? 'paragraf' : 'paragraphs'}
        </span>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
          ·
        </span>
        <span data-testid="status-bar-reading-time" className="text-blue-600 dark:text-blue-400">
          {metrics.readingTimeLabel[lang]}
        </span>
      </div>

      {contextLabel && (
        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
          {contextLabel}
        </div>
      )}
    </footer>
  );
}
