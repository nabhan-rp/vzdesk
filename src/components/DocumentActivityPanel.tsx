import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BookmarkCheck,
  Eye,
  FileCode2,
  FileEdit,
  FilePlus2,
  FileSpreadsheet,
  History,
  Loader2,
  PencilLine,
  Printer,
  RotateCcw,
  Search,
  Share2,
  X,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type {
  ActivityActionType,
  CowRevisionDeltaRecord,
  DeskDocument,
  DocumentActivityEntry,
  Language,
  UnifiedLogStorageStats,
} from '../types/desk';
import { fetchDocumentCowRevisions } from '../utils/exportHistoryStore';
import {
  exportStructuredLogAsCsv,
  exportStructuredLogAsJson,
  exportStructuredLogAsPrintableHtml,
  formatBytesCompact,
} from '../utils/logExportEngine';

interface DocumentActivityPanelProps {
  isOpen: boolean;
  lang: Language;
  activeDoc: DeskDocument | null;
  savingSnapshot: boolean;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  onSaveSnapshot: (note?: string) => Promise<void>;
  onRestoreCowRevision?: (docId: string, revId: string) => Promise<void>;
  onOpenVersionPreview?: (doc: DeskDocument, initialRevId?: string, initialVersion?: number) => void;
  onClose: () => void;
}

type ActivityFilter = 'all' | ActivityActionType;
type PanelMode = 'activity' | 'cow_revisions';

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
  getAuthHeaders,
  onSaveSnapshot,
  onRestoreCowRevision,
  onOpenVersionPreview,
  onClose,
}: DocumentActivityPanelProps) {
  const t = DESK_COPY[lang].activityLog;
  const isId = lang === 'id';
  const [panelMode, setPanelMode] = useState<PanelMode>('activity');
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [snapshotNote, setSnapshotNote] = useState('');
  const [cowRevisions, setCowRevisions] = useState<CowRevisionDeltaRecord[]>([]);
  const [cowStats, setCowStats] = useState<UnifiedLogStorageStats | null>(null);
  const [storageMode, setStorageMode] = useState<'cow_btrfs' | 'append_only'>('cow_btrfs');
  const [loadingRevs, setLoadingRevs] = useState(false);
  const [restoringRevId, setRestoringRevId] = useState<string | null>(null);

  const entries: DocumentActivityEntry[] = useMemo(() => {
    if (!activeDoc?.activityLog) return [];
    return activeDoc.activityLog;
  }, [activeDoc]);

  useEffect(() => {
    if (!isOpen || !activeDoc) return;
    let cancelled = false;
    const loadRevs = async () => {
      setLoadingRevs(true);
      try {
        const headers = getAuthHeaders ? await getAuthHeaders() : {};
        const data = await fetchDocumentCowRevisions(activeDoc.id, headers);
        if (!cancelled && data) {
          setCowRevisions(data.revisions);
          setCowStats(data.stats);
          setStorageMode(data.storageMode);
        }
      } catch {
        // Ignore offline fetch failure
      } finally {
        if (!cancelled) setLoadingRevs(false);
      }
    };
    void loadRevs();
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeDoc?.id, activeDoc?.version, getAuthHeaders]);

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

  const visibleRevisions = useMemo(() => {
    if (!normalizedQuery) return cowRevisions;
    return cowRevisions.filter((r) => {
      const hay = `${r.actorName} ${r.summaryLabel} ${r.strategy} v${r.version} ${r.changedKeys.join(' ')}`.toLowerCase();
      return hay.includes(normalizedQuery);
    });
  }, [cowRevisions, normalizedQuery]);

  if (!isOpen) return null;

  const handleSnapshotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDoc || savingSnapshot) return;
    const clean = snapshotNote.trim();
    await onSaveSnapshot(clean || undefined);
    setSnapshotNote('');
  };

  const buildActivityExportPayload = () => {
    const docTitle = activeDoc?.title || 'document';
    if (panelMode === 'cow_revisions') {
      return {
        fileBaseName: `${docTitle}-cow-revisions`,
        reportTitle: isId
          ? `Riwayat Revisi CoW: ${docTitle}`
          : `CoW Revision History: ${docTitle}`,
        sourceFeature: 'document_activity' as const,
        headers: isId
          ? ['Waktu (ISO)', 'Rev ID', 'Versi', 'Strategi CoW', 'Delta (B)', 'Logis Penuh (B)', 'Field Berubah', 'Aktor', 'Ringkasan']
          : ['Timestamp (ISO)', 'Rev ID', 'Version', 'CoW Strategy', 'Delta (B)', 'Logical Full (B)', 'Changed Keys', 'Actor', 'Summary'],
        rows: visibleRevisions.map((r) => [
          r.createdAt,
          r.revId,
          `v${r.version}`,
          r.strategy,
          r.deltaBytes,
          r.logicalFullBytes,
          r.changedKeys.join(', '),
          r.actorName,
          r.summaryLabel,
        ]),
        jsonRecords: visibleRevisions.map((r) => ({
          revId: r.revId,
          version: r.version,
          strategy: r.strategy,
          baseBlobHash: r.baseBlobHash,
          parentRevId: r.parentRevId,
          chainDepth: r.chainDepth,
          deltaBytes: r.deltaBytes,
          logicalFullBytes: r.logicalFullBytes,
          changedKeys: r.changedKeys,
          actorName: r.actorName,
          summaryLabel: r.summaryLabel,
          createdAt: r.createdAt,
        })),
        lang,
        metaSummary: cowStats ? `CoW Saved ${cowStats.savedPercent}%` : undefined,
      };
    }

    return {
      fileBaseName: `${docTitle}-activity`,
      reportTitle: isId
        ? `Log Aktivitas Dokumen: ${docTitle}`
        : `Document Activity Log: ${docTitle}`,
      sourceFeature: 'document_activity' as const,
      headers: isId
        ? ['Waktu (ISO)', 'Versi', 'Aksi', 'Aktor', 'Email', 'Ringkasan', 'Detail']
        : ['Timestamp (ISO)', 'Version', 'Action', 'Actor', 'Email', 'Summary', 'Detail'],
      rows: visibleEntries.map((e) => [
        e.timestamp,
        `v${e.version}`,
        e.action,
        e.actorName,
        e.actorEmail || '',
        e.summary,
        e.detail || '',
      ]),
      jsonRecords: visibleEntries.map((e) => ({ ...e })),
      lang,
    };
  };

  const handleRestoreRev = async (revId: string) => {
    if (!activeDoc || !onRestoreCowRevision) return;
    setRestoringRevId(revId);
    try {
      await onRestoreCowRevision(activeDoc.id, revId);
    } finally {
      setRestoringRevId(null);
    }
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
      data-testid="document-activity-panel"
      className="fixed inset-y-0 right-0 z-40 w-full sm:w-[420px] bg-white dark:bg-[#13161C] border-l border-slate-200 dark:border-[#232732] shadow-xl flex flex-col no-print"
    >
      {/* Header */}
      <div className="h-14 px-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <History className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
            {t.title}
          </h2>
        </div>

        <div className="flex items-center gap-1">
          {activeDoc && (
            <>
              <button
                type="button"
                data-testid="activity-export-csv-btn"
                onClick={() => exportStructuredLogAsCsv(buildActivityExportPayload())}
                title={isId ? 'Ekspor Log (.csv)' : 'Export Log (.csv)'}
                aria-label={isId ? 'Ekspor Log CSV' : 'Export Log CSV'}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
              >
                <FileSpreadsheet className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                <span>.csv</span>
              </button>
              <button
                type="button"
                data-testid="activity-export-json-btn"
                onClick={() => exportStructuredLogAsJson(buildActivityExportPayload())}
                title={isId ? 'Ekspor Log (.json)' : 'Export Log (.json)'}
                aria-label={isId ? 'Ekspor Log JSON' : 'Export Log JSON'}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
              >
                <FileCode2 className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                <span>.json</span>
              </button>
              <button
                type="button"
                data-testid="activity-export-print-btn"
                onClick={() => exportStructuredLogAsPrintableHtml(buildActivityExportPayload())}
                title={isId ? 'Laporan Cetak / PDF' : 'Printable Report'}
                aria-label={isId ? 'Ekspor Laporan Cetak' : 'Export Printable Report'}
                className="p-1.5 rounded-md border border-slate-200 dark:border-[#232732] text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
              >
                <Printer className="w-3 h-3" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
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

        {/* Mode Switcher: Activity vs CoW Delta Revisions */}
        {activeDoc && (
          <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#161A23]">
            <button
              type="button"
              onClick={() => setPanelMode('activity')}
              className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                panelMode === 'activity'
                  ? 'bg-white dark:bg-[#242A37] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {isId ? `Aktivitas (${entries.length})` : `Activity (${entries.length})`}
            </button>
            <button
              type="button"
              data-testid="activity-cow-revisions-tab"
              onClick={() => setPanelMode('cow_revisions')}
              className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                panelMode === 'cow_revisions'
                  ? 'bg-white dark:bg-[#242A37] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {storageMode === 'append_only'
                ? 'Append-Only'
                : isId
                ? `Revisi CoW (${cowRevisions.length})`
                : `CoW Revisions (${cowRevisions.length})`}
            </button>
          </div>
        )}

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
        {panelMode === 'activity' && (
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
        )}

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

      {/* Body: Activity Timeline OR Btrfs CoW Revisions */}
      <div className="flex-1 overflow-y-auto px-4 py-3">
        {!activeDoc ? (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
            {t.noActiveDoc}
          </div>
        ) : panelMode === 'cow_revisions' ? (
          storageMode === 'append_only' ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                {isId ? 'Mode Aliran Real-Time Append-Only' : 'Append-Only Real-Time Stream Mode'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed max-w-[300px] mx-auto">
                {isId
                  ? 'VZ Chat dikecualikan dari Copy-on-Write diffing karena pesan terus bertambah real-time. Gunakan tombol Ekspor Log (.csv / .json) di VZ Chat untuk mengunduh transkrip pesan lengkap.'
                  : 'VZ Chat is excluded from Copy-on-Write diffing because messages append continuously in real time. Use the Export Log (.csv / .json) buttons inside VZ Chat to download full message logs.'}
              </p>
            </div>
          ) : loadingRevs ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{isId ? 'Memuat revisi CoW server...' : 'Loading server CoW revisions...'}</span>
            </div>
          ) : visibleRevisions.length === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {isId ? 'Belum ada delta revisi CoW di server' : 'No CoW revision deltas on server yet'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-[280px] mx-auto">
                {isId
                  ? 'Setiap kali Anda mengedit atau menyimpan snapshot, server otomatis menyimpan patch delta inkremental hemat ruang di sini.'
                  : 'Each edit or snapshot automatically commits a space-saving incremental delta patch on the server.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {cowStats && cowStats.cowLogicalBytes > 0 && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-900/50 text-[11px] font-mono tabular-nums text-emerald-800 dark:text-emerald-300">
                  <span>
                    Btrfs CoW: {formatBytesCompact(cowStats.cowStoredBytes)} /{' '}
                    {formatBytesCompact(cowStats.cowLogicalBytes)} ({isId ? 'hemat' : 'saved'}{' '}
                    {cowStats.savedPercent}%)
                  </span>
                  {onOpenVersionPreview && activeDoc && (
                    <button
                      type="button"
                      onClick={() => onOpenVersionPreview(activeDoc)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-sans font-semibold hover:bg-emerald-700 cursor-pointer shrink-0"
                    >
                      <Eye className="w-3 h-3" />
                      <span>{isId ? 'Pratinjau Penuh' : 'Full Preview'}</span>
                    </button>
                  )}
                </div>
              )}

              <ol className="divide-y divide-slate-100 dark:divide-[#1E232D]">
                {visibleRevisions.map((rev) => (
                  <li key={rev.revId} className="py-3 first:pt-1 last:pb-1 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          activeDoc && onOpenVersionPreview?.(activeDoc, rev.revId, rev.version)
                        }
                        className="min-w-0 flex-1 text-left group cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5">
                          {rev.isNamedSnapshot && (
                            <BookmarkCheck className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                          )}
                          {rev.storageTier === 'r2_gzip' && (
                            <Archive className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          )}
                          <p className="text-xs font-medium text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 leading-snug break-words">
                            {rev.snapshotNote ? `Snapshot: ${rev.snapshotNote}` : rev.summaryLabel}
                          </p>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          <span>v{rev.version}</span>
                          <span>·</span>
                          <span className="text-blue-600 dark:text-blue-400">
                            {rev.strategy === 'cow_delta'
                              ? `+${formatBytesCompact(rev.compressedBytes ?? rev.deltaBytes)} delta`
                              : rev.strategy === 'cow_symlink'
                              ? 'symlink (0 B)'
                              : 'keyframe'}
                          </span>
                          <span>·</span>
                          <span>{rev.actorName}</span>
                          <span>·</span>
                          <time dateTime={rev.createdAt}>
                            {formatActivityTimestamp(rev.createdAt, lang)}
                          </time>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {onOpenVersionPreview && activeDoc && (
                          <button
                            type="button"
                            onClick={() => onOpenVersionPreview(activeDoc, rev.revId, rev.version)}
                            title={isId ? 'Pratinjau Baca-Saja' : 'Read-Only Preview'}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-500/20 cursor-pointer whitespace-nowrap"
                          >
                            <Eye className="w-3 h-3" />
                            <span>{isId ? 'Pratinjau' : 'Preview'}</span>
                          </button>
                        )}
                        {onRestoreCowRevision && (
                          <button
                            type="button"
                            disabled={restoringRevId === rev.revId}
                            onClick={() => void handleRestoreRev(rev.revId)}
                            title={isId ? 'Pulihkan langsung' : 'Restore directly'}
                            className="inline-flex items-center gap-1 p-1.5 rounded-md text-[11px] font-medium border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E232E] disabled:opacity-50 cursor-pointer"
                          >
                            {restoringRevId === rev.revId ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3 h-3" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )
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
            {visibleEntries.map((entry) => {
              const canPreviewEntry =
                Boolean(onOpenVersionPreview && activeDoc && storageMode !== 'append_only') &&
                (entry.action === 'snapshot' ||
                  entry.action === 'edited' ||
                  entry.action === 'created' ||
                  Boolean(entry.cowRevId));

              return (
                <li key={entry.id} className="py-3 first:pt-1 last:pb-1">
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 w-6 h-6 rounded-md bg-slate-100 dark:bg-[#1A1F29] border border-slate-200/80 dark:border-[#232732] flex items-center justify-center shrink-0">
                      <ActionIcon action={entry.action} />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-medium text-slate-900 dark:text-white leading-snug break-words">
                          {entry.summary}
                        </p>
                        {canPreviewEntry && activeDoc && onOpenVersionPreview && (
                          <button
                            type="button"
                            data-testid={`activity-preview-version-${entry.id}`}
                            onClick={() =>
                              onOpenVersionPreview(activeDoc, entry.cowRevId, entry.version)
                            }
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-500/20 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Eye className="w-3 h-3" />
                            <span>
                              {entry.action === 'snapshot'
                                ? isId
                                  ? 'Buka Snapshot'
                                  : 'Open Snapshot'
                                : isId
                                ? 'Pratinjau'
                                : 'Preview'}
                            </span>
                          </button>
                        )}
                      </div>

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
              );
            })}
          </ol>
        )}
      </div>
    </aside>
  );
}
