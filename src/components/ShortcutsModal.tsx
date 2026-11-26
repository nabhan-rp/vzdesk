import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Keyboard,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type { Language, ShortcutActionId, ShortcutCategory } from '../types/desk';
import {
  findShortcutConflict,
  formatComboTokens,
  keyboardEventToCombo,
  SHORTCUT_DEFINITIONS,
  type ShortcutBindingMap,
} from '../utils/shortcuts';

interface ShortcutsModalProps {
  isOpen: boolean;
  lang: Language;
  isMac: boolean;
  bindings: ShortcutBindingMap;
  hasAnyCustomization: boolean;
  isCustomized: (id: ShortcutActionId) => boolean;
  onUpdateBinding: (
    id: ShortcutActionId,
    combo: string,
    resolution?: 'swap' | 'override'
  ) => void;
  onResetBinding: (id: ShortcutActionId) => void;
  onResetAll: () => void;
  onRecordingChange: (recording: boolean) => void;
  onClose: () => void;
}

const CATEGORY_ORDER: ShortcutCategory[] = ['document', 'navigation', 'tools'];

export function ShortcutsModal({
  isOpen,
  lang,
  isMac,
  bindings,
  hasAnyCustomization,
  isCustomized,
  onUpdateBinding,
  onResetBinding,
  onResetAll,
  onRecordingChange,
  onClose,
}: ShortcutsModalProps) {
  const t = DESK_COPY[lang].shortcuts;
  const [query, setQuery] = useState('');
  const [recordingId, setRecordingId] = useState<ShortcutActionId | null>(null);
  const [pendingConflict, setPendingConflict] = useState<{
    actionId: ShortcutActionId;
    combo: string;
    conflictId: ShortcutActionId;
  } | null>(null);

  useEffect(() => {
    onRecordingChange(Boolean(recordingId));
    return () => onRecordingChange(false);
  }, [recordingId, onRecordingChange]);

  // Reset modal transient states when closed
  useEffect(() => {
    if (!isOpen) {
      setRecordingId(null);
      setPendingConflict(null);
      setQuery('');
    }
  }, [isOpen]);

  // Live key-combo capture while recording a binding
  useEffect(() => {
    if (!isOpen || !recordingId) return;

    const handleCapture = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();

      if (event.key === 'Escape' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        setRecordingId(null);
        setPendingConflict(null);
        return;
      }

      const combo = keyboardEventToCombo(event, isMac);
      if (!combo) return;

      const conflictId = findShortcutConflict(bindings, recordingId, combo);
      if (conflictId) {
        setPendingConflict({
          actionId: recordingId,
          combo,
          conflictId,
        });
        setRecordingId(null);
        return;
      }

      onUpdateBinding(recordingId, combo, 'swap');
      setPendingConflict(null);
      setRecordingId(null);
    };

    window.addEventListener('keydown', handleCapture, true);
    return () => window.removeEventListener('keydown', handleCapture, true);
  }, [bindings, isMac, isOpen, onUpdateBinding, recordingId]);

  const normalizedQuery = query.trim().toLowerCase();

  const grouped = useMemo(() => {
    return CATEGORY_ORDER.map((category) => {
      const items = SHORTCUT_DEFINITIONS.filter((def) => {
        if (def.category !== category) return false;
        if (!normalizedQuery) return true;
        const copy = t.actions[def.id];
        const comboText = (bindings[def.id] || '').toLowerCase();
        return (
          copy.label.toLowerCase().includes(normalizedQuery) ||
          copy.desc.toLowerCase().includes(normalizedQuery) ||
          comboText.includes(normalizedQuery)
        );
      });
      return { category, items };
    }).filter((group) => group.items.length > 0);
  }, [bindings, normalizedQuery, t.actions]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !recordingId) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-2xl max-h-[86vh] rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#232732] flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-[#1C202B] text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Keyboard className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="shortcuts-modal-title"
                className="font-display text-base font-semibold text-slate-900 dark:text-white"
              >
                {t.title}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t.subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Reset Toolbar */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchPlaceholder}
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
            />
          </div>

          <button
            type="button"
            disabled={!hasAnyCustomization}
            onClick={() => {
              setRecordingId(null);
              setPendingConflict(null);
              onResetAll();
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t.resetAll}</span>
          </button>
        </div>

        {/* Conflict Resolution Banner */}
        {pendingConflict && (
          <div className="px-5 py-3 bg-amber-50 dark:bg-amber-500/10 border-b border-amber-200 dark:border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
            <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-mono font-semibold">
                  {formatComboTokens(pendingConflict.combo, isMac).join(isMac ? '' : '+')}
                </span>{' '}
                {t.conflictMessage}{' '}
                <span className="font-semibold">
                  “{t.actions[pendingConflict.conflictId].label}”
                </span>
                .
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onUpdateBinding(pendingConflict.actionId, pendingConflict.combo, 'swap');
                  setPendingConflict(null);
                }}
                className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                {t.conflictSwap}
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateBinding(pendingConflict.actionId, pendingConflict.combo, 'override');
                  setPendingConflict(null);
                }}
                className="px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-500/20 text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                {t.conflictOverride}
              </button>
              <button
                type="button"
                onClick={() => setPendingConflict(null)}
                className="px-2 py-1 rounded-md text-xs text-amber-800 dark:text-amber-300 hover:underline cursor-pointer"
              >
                {t.cancel}
              </button>
            </div>
          </div>
        )}

        {/* Grouped Shortcut Catalog */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {grouped.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {t.noMatches}
            </div>
          ) : (
            grouped.map(({ category, items }) => (
              <section key={category} className="space-y-2">
                <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t.categories[category]}
                </h3>
                <div className="rounded-xl border border-slate-200 dark:border-[#232732] divide-y divide-slate-100 dark:divide-[#1E232D] overflow-hidden">
                  {items.map((def) => {
                    const copy = t.actions[def.id];
                    const combo = bindings[def.id];
                    const tokens = formatComboTokens(combo, isMac);
                    const isRecording = recordingId === def.id;
                    const customized = isCustomized(def.id);

                    return (
                      <div
                        key={def.id}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                          isRecording
                            ? 'bg-blue-50/70 dark:bg-blue-500/10'
                            : 'bg-white dark:bg-[#13161C] hover:bg-slate-50/80 dark:hover:bg-[#171B23]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs sm:text-sm font-medium text-slate-900 dark:text-white truncate">
                              {copy.label}
                            </span>
                            {def.editorOnly && (
                              <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 whitespace-nowrap">
                                · {t.editorScope}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {copy.desc}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isRecording ? (
                            <span className="px-2.5 py-1 rounded-md border border-blue-500 bg-blue-600/10 text-blue-700 dark:text-blue-300 font-mono text-[11px] font-medium animate-pulse whitespace-nowrap">
                              {t.pressKeys}
                            </span>
                          ) : tokens.length > 0 ? (
                            <div className="flex items-center gap-1" aria-label={combo}>
                              {tokens.map((tok, idx) => (
                                <kbd
                                  key={`${def.id}-${idx}-${tok}`}
                                  className="min-w-[24px] px-1.5 py-0.5 text-center rounded border border-slate-200 dark:border-[#2C3344] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono text-[11px] font-medium text-slate-800 dark:text-slate-200 tabular-nums shadow-[0_1px_0_rgba(15,23,42,0.06)]"
                                >
                                  {tok}
                                </kbd>
                              ))}
                            </div>
                          ) : (
                            <span className="font-mono text-[11px] text-slate-400 italic">
                              {t.unassigned}
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setPendingConflict(null);
                              setRecordingId(isRecording ? null : def.id);
                            }}
                            className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                              isRecording
                                ? 'border-slate-300 dark:border-[#2C3344] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                                : 'border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                            }`}
                          >
                            {isRecording ? t.cancel : t.edit}
                          </button>

                          {customized && !isRecording && (
                            <button
                              type="button"
                              onClick={() => onResetBinding(def.id)}
                              title={t.resetOne}
                              aria-label={`${t.resetOne}: ${copy.label}`}
                              className="p-1 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] flex items-center justify-between gap-3 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
          <span>{t.footerHint}</span>
          <span className="font-mono tabular-nums whitespace-nowrap">
            {SHORTCUT_DEFINITIONS.length} {t.actionsCount}
          </span>
        </div>
      </div>
    </div>
  );
}
