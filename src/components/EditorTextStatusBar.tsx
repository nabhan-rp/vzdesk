import { useMemo } from 'react';
import { LayoutGrid, SpellCheck } from 'lucide-react';
import type { DeskDocument, DocSpellCheckLang, Language } from '../types/desk';
import { HUNSPELL_12_LANGUAGES } from '../utils/hunspellEngine';
import { getDocumentRealtimeTextMetrics } from '../utils/tocAndMetricsEngine';

interface EditorTextStatusBarProps {
  doc: DeskDocument;
  lang: Language;
  /** Optional live un-debounced docContent string (e.g., from DocsEditor buffer) for instant keystroke updates */
  liveDocContentOverride?: string;
  /** Optional extra context label (e.g. current mode or active entry/section info) */
  contextLabel?: string;
  /** Optional multi-page grid view columns (1, 2, 4, 6, 8 pages side-by-side) */
  multiPageGridCols?: 1 | 2 | 4 | 6 | 8;
  onChangeMultiPageGridCols?: (cols: 1 | 2 | 4 | 6 | 8) => void;
  /** Optional Hunspell 12-language spellcheck status bar controls */
  spellCheckEnabled?: boolean;
  spellCheckLang?: DocSpellCheckLang;
  spellIssueCount?: number;
  onToggleSpellCheck?: () => void;
  onChangeSpellCheckLang?: (lang: DocSpellCheckLang) => void;
  onOpenManualSpellCheck?: () => void;
}

export function EditorTextStatusBar({
  doc,
  lang,
  liveDocContentOverride,
  contextLabel,
  multiPageGridCols,
  onChangeMultiPageGridCols,
  spellCheckEnabled,
  spellCheckLang = 'id',
  spellIssueCount = 0,
  onToggleSpellCheck,
  onChangeSpellCheckLang,
  onOpenManualSpellCheck,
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
      className="px-2.5 sm:px-6 py-1 sm:py-1.5 bg-white dark:bg-[#13161C] border-t border-slate-200 dark:border-[#232732] flex flex-nowrap sm:flex-wrap items-center justify-between gap-x-3 gap-y-1 overflow-x-auto no-scrollbar text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 shrink-0 no-print"
    >
      <div className="flex flex-nowrap sm:flex-wrap items-center gap-x-2 sm:gap-x-2.5 gap-y-0.5 font-mono tabular-nums whitespace-nowrap shrink-0">
        <span data-testid="status-bar-words" className="text-slate-800 dark:text-slate-200 font-medium">
          {metrics.words.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')}{' '}
          {lang === 'id' ? 'kata' : metrics.words === 1 ? 'word' : 'words'}
        </span>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
          ·
        </span>
        <span data-testid="status-bar-chars">
          {metrics.characters.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')}{' '}
          {lang === 'id' ? 'kar' : 'ch'}
          <span className="hidden sm:inline">{lang === 'id' ? 'akter' : 'ars'}</span>
        </span>
        <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-slate-600">
          ·
        </span>
        <span data-testid="status-bar-chars-nospace" className="hidden sm:inline">
          {metrics.charactersNoSpaces.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')}{' '}
          {lang === 'id' ? 'tanpa spasi' : 'no spaces'}
        </span>
        <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-slate-600">
          ·
        </span>
        <span data-testid="status-bar-paragraphs" className="hidden sm:inline">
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

      <div className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0">
        {/* Hunspell 12-Language Spell Check Controls */}
        {(onToggleSpellCheck || onOpenManualSpellCheck) && (
          <div className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-[#1C202B] px-1.5 py-0.5 border border-slate-200/80 dark:border-[#232732]">
            {onToggleSpellCheck && (
              <button
                type="button"
                data-testid="status-bar-spellcheck-toggle"
                onClick={onToggleSpellCheck}
                title={
                  lang === 'id'
                    ? 'Aktif/Nonaktifkan Pemeriksa Ejaan Otomatis (Hunspell .dic + .aff)'
                    : 'Toggle Automatic Hunspell Spell Check (.dic + .aff)'
                }
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer transition-colors ${
                  spellCheckEnabled
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                <SpellCheck className="w-3 h-3" />
                <span className="hidden sm:inline">
                  {spellCheckEnabled ? 'Hunspell ON' : 'Hunspell OFF'}
                </span>
                <span className="sm:hidden">{spellCheckEnabled ? 'ON' : 'OFF'}</span>
              </button>
            )}
            {onChangeSpellCheckLang && (
              <select
                aria-label={lang === 'id' ? 'Bahasa Kamus Hunspell' : 'Hunspell Dictionary Language'}
                data-testid="status-bar-spellcheck-lang-select"
                value={spellCheckLang}
                onChange={(e) => onChangeSpellCheckLang(e.target.value as DocSpellCheckLang)}
                className="hidden sm:inline-block bg-transparent text-[10px] font-mono font-semibold text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
              >
                {HUNSPELL_12_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="bg-white dark:bg-[#13161C]">
                    {l.code.toUpperCase()} — {l.nativeName}
                  </option>
                ))}
              </select>
            )}
            {onOpenManualSpellCheck && (
              <button
                type="button"
                data-testid="status-bar-open-manual-spellcheck"
                onClick={onOpenManualSpellCheck}
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold cursor-pointer ${
                  spellIssueCount > 0
                    ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                    : 'bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-300 hover:text-blue-600'
                }`}
              >
                <span className="hidden sm:inline">
                  {lang === 'id' ? `Cek Ejaan (${spellIssueCount})` : `Spell Check (${spellIssueCount})`}
                </span>
                <span className="sm:hidden">{lang === 'id' ? `Cek (${spellIssueCount})` : `Check (${spellIssueCount})`}</span>
              </button>
            )}
          </div>
        )}

        {/* Multi-Page Grid View Selector (1, 2, 4, 6, 8 pages) — hidden on narrow mobile */}
        {onChangeMultiPageGridCols && (
          <div
            data-testid="status-bar-multipage-grid-selector"
            className="hidden sm:inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-[#1C202B] px-1.5 py-0.5 border border-slate-200/80 dark:border-[#232732]"
          >
            <LayoutGrid className="w-3 h-3 text-slate-500" />
            <span className="text-[10px] font-mono text-slate-500 hidden md:inline">
              {lang === 'id' ? 'Grid Hal:' : 'Page Grid:'}
            </span>
            {([1, 2, 4, 6, 8] as const).map((cols) => (
              <button
                key={cols}
                type="button"
                data-testid={`status-bar-page-grid-${cols}`}
                onClick={() => onChangeMultiPageGridCols(cols)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold cursor-pointer transition-colors ${
                  (multiPageGridCols || 1) === cols
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-[#262C3B]'
                }`}
              >
                {cols}
              </button>
            ))}
          </div>
        )}

        {contextLabel && (
          <div className="hidden md:block font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {contextLabel}
          </div>
        )}
      </div>
    </footer>
  );
}

