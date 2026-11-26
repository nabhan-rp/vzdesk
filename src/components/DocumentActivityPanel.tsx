import { useMemo, useState } from 'react';
import {
  BookmarkCheck,
  FileEdit,
  FilePlus2,
  History,
  Loader2,
  PencilLine,
  Search,
  Share2,
  X,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type {
  ActivityActionType,
  DeskDocument,
  DocumentActivityEntry,
  Language,
} from '../types/desk';

interface DocumentActivityPanelProps {
  isOpen: boolean;
  lang: Language;
  activeDoc: DeskDocument | null;
  savingSnapshot: boolean;
  onSaveSnapshot: (note?: string) => Promise<void>;
  onClose: () => void;
}

type ActivityFilter = 'all' | ActivityActionType;

function formatActivityTimestamp(iso: string, lang: Language): string {
  try {
    return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function ActionIcon({ action }: { action: ActivityActionType }) {
  switch (action) {
    case 'created':
      return <FilePlus2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />;
    case 'renamed':
      return <PencilLine className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />;
    case 'sharing':
      return <Share2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />;
    case 'snapshot':
      return <BookmarkCheck className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />;
    default:
      return <FileEdit className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />;
  }
}

export function DocumentActivityPanel({
  isOpen,
  lang,
  activeDoc,
  savingSnapshot,
  onSaveSnapshot,
  onClose,
}: DocumentActivityPanelProps) {
  const t = DESK_COPY[lang].activityLog;
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [snapshotNote, setSnapshotNote] = useState('');

  const entries: DocumentActivityEntry[] = useMemo(() => {
    if (!activeDoc?.activityLog) return [];
    return activeDoc.activityLog;
  }, [activeDoc]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const visibleEntries = useMemo(() => {
    return entries.filter((entry) => {
      if (filter !== 'all' && entry.action !== filter) return false;
      if (!normalizedQuery) return true;
      const hay = `${entry.actorName} ${entry.actorEmail ?? ''} ${entry.summary} ${
        entry.detail ?? ''
      } v${entry.version}`.toLowerCase();
      return hay.includes(normalizedQuery);
    });
  }, [entries, filter, normalizedQuery]);

  if (!isOpen) return null;

  const handleSnapshotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDoc || savingSnapshot) return;
    const clean = snapshotNote.trim();
    await onSaveSnapshot(clean || undefined);
    setSnapshotNote('');
  };

  const filterOptions: { id: ActivityFilter; label: string }[] = [
    { id: 'all', label: t.filters.all },
    { id: 'edited', label: t.filters.edited },
    { id: 'renamed', label: t.filters.renamed },
    { id: 'sharing', label: t.filters.sharing },
    { id: 'snapshot', label: t.filters.snapshot },
  ];

  return (
    <aside
      aria-label={t.title}
      className="fixed inset-y-0 right-0 z-40 w-full sm:w-[400px] bg-white dark:bg-[#13161C] border-l border-slate-200 dark:border-[#232732] shadow-xl flex flex-col no-print"
    >
      {/* Header */}
      <div className="h-14 px-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <History className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
              {t.title}
            </h2>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={t.close}
          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Revision Summary + Save Snapshot Bar */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="truncate font-medium text-slate-700 dark:text-slate-300">
            {activeDoc ? activeDoc.title : t.noActiveDoc}
          </span>
          {activeDoc && (
            <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
              v{activeDoc.version} · {entries.length} {t.eventsUnit}
            </span>
          )}
        </div>

        {activeDoc && (
          <form onSubmit={(e) => void handleSnapshotSubmit(e)} className="flex items-center gap-2">
            <input
              type="text"
              value={snapshotNote}
              onChange={(e) => setSnapshotNote(e.target.value)}
              placeholder={t.snapshotPlaceholder}
              maxLength={120}
              aria-label={t.snapshotPlaceholder}
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
            />
            <button
              type="submit"
              disabled={savingSnapshot}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {savingSnapshot ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <BookmarkCheck className="w-3.5 h-3.5" />
              )}
              <span>{t.saveSnapshot}</span>
            </button>
          </form>
        )}
      </div>

      {/* Category Filter & Search */}
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#232732] space-y-2 shrink-0">
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#161A23] overflow-x-auto">
          {filterOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filter === opt.id
                  ? 'bg-white dark:bg-[#242A37] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
          />
        </div>
      </div>

      {/* Activity Timeline */}
      <div className="flex-1 overflow-y-auto px-4 py-3">
        {!activeDoc ? (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
            {t.noActiveDoc}
          </div>
        ) : visibleEntries.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {entries.length === 0 ? t.emptyTitle : t.filteredEmptyTitle}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-[260px] mx-auto leading-relaxed">
              {entries.length === 0 ? t.emptySubtitle : t.filteredEmptySubtitle}
            </p>
          </div>
        ) : (
          <ol className="divide-y divide-slate-100 dark:divide-[#1E232D]">
            {visibleEntries.map((entry) => (
              <li key={entry.id} className="py-3 first:pt-1 last:pb-1">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 w-6 h-6 rounded-md bg-slate-100 dark:bg-[#1A1F29] border border-slate-200/80 dark:border-[#232732] flex items-center justify-center shrink-0">
                    <ActionIcon action={entry.action} />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs font-medium text-slate-900 dark:text-white leading-snug break-words">
                      {entry.summary}
                    </p>

                    {entry.detail && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed break-words">
                        {entry.detail}
                      </p>
                    )}

                    {/* Zero-pill metadata line with dot separators and tabular numerals */}
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: entry.actorColor || '#2563EB' }}
                          aria-hidden="true"
                        />
                        <span className="truncate max-w-[140px]">{entry.actorName}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{t.actionLabels[entry.action]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">v{entry.version}</span>
                      <span aria-hidden="true">·</span>
                      <time
                        dateTime={entry.timestamp}
                        className="font-mono tabular-nums whitespace-nowrap"
                      >
                        {formatActivityTimestamp(entry.timestamp, lang)}
                      </time>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </aside>
  );
}
