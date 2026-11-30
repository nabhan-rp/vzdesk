import { useMemo, useState } from 'react';
import {
  Clock,
  Cloud,
  CloudOff,
  Download,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  FileText,
  History,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { VZ_DESK_SUITE_APPS } from '../data/suiteApps';
import type {
  CowStorageStrategy,
  DeskDocument,
  ExportCategory,
  ExportHistoryEntry,
  Language,
  PdfTemplateId,
  UnifiedAuditLogEvent,
  UnifiedLogDomain,
  UnifiedLogStorageStats,
} from '../types/desk';
import {
  exportStructuredLogAsCsv,
  exportStructuredLogAsJson,
  exportStructuredLogAsPrintableHtml,
  formatBytesCompact,
} from '../utils/logExportEngine';
import { ServiceIcon } from './ServiceIcon';

interface ExportHistoryViewProps {
  lang: Language;
  isOwner?: boolean;
  entries: ExportHistoryEntry[];
  unifiedEvents: UnifiedAuditLogEvent[];
  storageStats: UnifiedLogStorageStats;
  pendingQueueCount: number;
  loadingServer: boolean;
  documents: DeskDocument[];
  onRefreshServer: () => Promise<void>;
  onFlushOfflineQueue: () => Promise<void>;
  onRedownloadEntry: (entry: ExportHistoryEntry) => Promise<void>;
  onOpenInPrintPreview: (entry: ExportHistoryEntry) => void;
  onRestoreCowRevision?: (docId: string, revId: string) => Promise<void>;
  onRemoveEntry: (id: string) => void;
  onClearAll: () => void;
  onOpenDocument?: (doc: DeskDocument) => void;
}

type DomainTabId =
  | 'all'
  | 'export'
  | 'document_activity'
  | 'realtime_streams'
  | 'vault_anf'
  | 'workspace_ecosystem'
  | 'moderation';

const TEMPLATE_LABELS: Record<PdfTemplateId, { id: string; en: string }> = {
  standard: { id: 'Standar', en: 'Standard' },
  academic_paper: { id: 'Makalah Akademik', en: 'Academic Paper' },
  business_report: { id: 'Laporan Bisnis', en: 'Business Report' },
  formal_letter: { id: 'Surat Resmi', en: 'Formal Letter' },
};

const CATEGORY_LABELS: Record<'all' | ExportCategory, { id: string; en: string }> = {
  all: { id: 'Semua Format', en: 'All Formats' },
  pdf: { id: 'PDF', en: 'PDF' },
  office: { id: 'Office & Teks', en: 'Office & Text' },
  vz_native: { id: 'Paket .vz*', en: '.vz* Native' },
  media_3d: { id: 'Media & 3D', en: 'Media & 3D' },
  citation: { id: 'Sitasi', en: 'Citations' },
  vault_anf: { id: 'Brankas .anf', en: '.anf Vault' },
  log_archive: { id: 'Arsip Log', en: 'Log Archives' },
  other: { id: 'Lainnya', en: 'Other' },
};

function formatStrategyLabel(
  strategy: CowStorageStrategy | undefined,
  deltaBytes: number | undefined,
  isId: boolean
): string {
  switch (strategy) {
    case 'cow_delta':
      return deltaBytes && deltaBytes > 0
        ? `CoW Delta (+${formatBytesCompact(deltaBytes)})`
        : 'CoW Delta';
    case 'cow_keyframe':
      return isId ? 'CoW Keyframe' : 'CoW Keyframe';
    case 'cow_symlink':
      return isId ? 'CoW Symlink (0 B duplikasi)' : 'CoW Symlink (0 B dup)';
    case 'append_only':
      return 'Append-Only Stream';
    default:
      return isId ? 'Metadata Ringkas' : 'Compact Metadata';
  }
}

function domainLabel(domain: UnifiedLogDomain, isId: boolean): string {
  switch (domain) {
    case 'export':
      return isId ? 'Ekspor File' : 'File Export';
    case 'document_activity':
      return isId ? 'Aktivitas 17 App' : '17-App Activity';
    case 'forms':
      return 'VZ Forms';
    case 'chat':
      return 'VZ Chat';
    case 'vault_anf':
      return isId ? 'Brankas .anf' : '.anf Vault';
    case 'moderation':
      return isId ? 'Moderasi' : 'Moderation';
    case 'citation':
      return 'VZ Cite';
    case 'workspace_assets':
      return isId ? 'Aset & Font' : 'Assets & Fonts';
    case 'ecosystem':
      return isId ? 'Ekosistem' : 'Ecosystem';
  }
}

export function ExportHistoryView({
  lang,
  isOwner = false,
  entries,
  unifiedEvents,
  storageStats,
  pendingQueueCount,
  loadingServer,
  documents,
  onRefreshServer,
  onFlushOfflineQueue,
  onRedownloadEntry,
  onOpenInPrintPreview,
  onRestoreCowRevision,
  onRemoveEntry,
  onClearAll,
  onOpenDocument,
}: ExportHistoryViewProps) {
  const isId = lang === 'id';
  const [query, setQuery] = useState('');
  const [domainTab, setDomainTab] = useState<DomainTabId>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExportCategory>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const docMap = useMemo(() => {
    const map = new Map<string, DeskDocument>();
    for (const d of documents) map.set(d.id, d);
    return map;
  }, [documents]);

  const pdfEntryById = useMemo(() => {
    const map = new Map<string, ExportHistoryEntry>();
    for (const e of entries) map.set(e.id, e);
    return map;
  }, [entries]);

  // Combine Server-First unified events with any legacy local PDF export entries not yet mirrored
  const combinedEvents = useMemo<UnifiedAuditLogEvent[]>(() => {
    const byId = new Map<string, UnifiedAuditLogEvent>();
    for (const evt of unifiedEvents) {
      byId.set(evt.id, evt);
    }
    for (const legacy of entries) {
      if (byId.has(legacy.id)) continue;
      byId.set(legacy.id, {
        id: legacy.id,
        masterId: `document:${legacy.docId}`,
        ownerSub: 'local',
        domain: legacy.sourceFeature || 'export',
        actionCode: legacy.category === 'pdf' || !legacy.category ? 'export_pdf' : 'export_file',
        storageStrategy: legacy.storageStrategy || (legacy.cowRevId ? 'cow_symlink' : 'metadata_only'),
        entityId: legacy.docId,
        docType: legacy.docType,
        title: legacy.docTitle,
        category: legacy.category || 'pdf',
        format: legacy.format || 'pdf',
        fileName: legacy.fileName,
        mimeType: legacy.mimeType,
        sizeBytes: legacy.sizeBytes,
        cowRevId: legacy.cowRevId,
        recordCount: legacy.recordCount,
        summaryNote:
          legacy.summaryNote ||
          `${TEMPLATE_LABELS[legacy.templateId]?.[lang] || 'Standar'} · ${legacy.paperSize} · ${
            legacy.pageCount
          } ${isId ? 'hal.' : 'pg.'}`,
        metaDelta: {
          templateId: legacy.templateId,
          paperSize: legacy.paperSize,
          orientation: legacy.orientation,
          pageCount: legacy.pageCount,
          watermarkText: legacy.watermarkText,
        },
        actorName: isId ? 'Anda' : 'You',
        createdAt: legacy.exportedAt,
        syncStatus: legacy.syncStatus || 'synced',
      });
    }
    return Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [unifiedEvents, entries, lang, isId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return combinedEvents.filter((evt) => {
      if (evt.domain === 'moderation' && !isOwner) return false;
      if (domainTab === 'export' && evt.domain !== 'export') return false;
      if (domainTab === 'document_activity' && evt.domain !== 'document_activity') return false;
      if (domainTab === 'realtime_streams' && evt.domain !== 'chat' && evt.domain !== 'forms') {
        return false;
      }
      if (domainTab === 'vault_anf' && evt.domain !== 'vault_anf') return false;
      if (
        domainTab === 'workspace_ecosystem' &&
        evt.domain !== 'citation' &&
        evt.domain !== 'workspace_assets' &&
        evt.domain !== 'ecosystem'
      ) {
        return false;
      }
      if (domainTab === 'moderation' && evt.domain !== 'moderation') return false;

      if (domainTab === 'export' && categoryFilter !== 'all' && evt.category !== categoryFilter) {
        return false;
      }

      if (!q) return true;
      const hay = `${evt.title} ${evt.fileName || ''} ${evt.format || ''} ${evt.docType || ''} ${
        evt.actionCode
      } ${evt.actorName} ${evt.summaryNote || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [combinedEvents, domainTab, categoryFilter, query, isOwner]);

  const domainTabs: { id: DomainTabId; label: string }[] = useMemo(() => {
    const base: { id: DomainTabId; label: string }[] = [
      { id: 'all', label: isId ? `Semua (${combinedEvents.length})` : `All (${combinedEvents.length})` },
      { id: 'export', label: isId ? 'Ekspor File' : 'File Exports' },
      { id: 'document_activity', label: isId ? 'Aktivitas 17 App' : '17-App Activity' },
      { id: 'realtime_streams', label: isId ? 'Chat & Forms' : 'Chat & Forms' },
      { id: 'vault_anf', label: isId ? 'Brankas .anf' : '.anf Vault' },
      { id: 'workspace_ecosystem', label: isId ? 'Sitasi & Ekosistem' : 'Cite & Ecosystem' },
    ];
    if (isOwner) {
      base.push({ id: 'moderation', label: isId ? 'Moderasi (Admin)' : 'Moderation (Admin)' });
    }
    return base;
  }, [combinedEvents.length, isId, isOwner]);

  const buildArchivePayload = () => {
    const headers = isId
      ? ['Waktu (ISO)', 'Domain', 'Aksi', 'Strategi', 'Judul', 'Nama Berkas', 'Format', 'Ukuran (B)', 'Delta (B)', 'Aktor', 'Ringkasan']
      : ['Timestamp (ISO)', 'Domain', 'Action', 'Strategy', 'Title', 'File Name', 'Format', 'Size (B)', 'Delta (B)', 'Actor', 'Summary'];
    const rows = filtered.map((e) => [
      e.createdAt,
      e.domain,
      e.actionCode,
      e.storageStrategy,
      e.title,
      e.fileName || '',
      e.format || '',
      e.sizeBytes ?? '',
      e.deltaBytes ?? '',
      e.actorName,
      e.summaryNote || '',
    ]);
    const jsonRecords = filtered.map((e) => ({
      id: e.id,
      masterId: e.masterId,
      createdAt: e.createdAt,
      domain: e.domain,
      actionCode: e.actionCode,
      storageStrategy: e.storageStrategy,
      title: e.title,
      docType: e.docType,
      category: e.category,
      format: e.format,
      fileName: e.fileName,
      sizeBytes: e.sizeBytes,
      deltaBytes: e.deltaBytes,
      cowRevId: e.cowRevId,
      actorName: e.actorName,
      summaryNote: e.summaryNote,
    }));
    return {
      fileBaseName: `vz-desk-riwayat-${domainTab}`,
      reportTitle: isId
        ? `Arsip Riwayat Ekspor & Log VZ Desk (${domainTab})`
        : `VZ Desk Unified Export & Audit Log (${domainTab})`,
      sourceFeature: 'export' as const,
      headers,
      rows,
      jsonRecords,
      lang,
      metaSummary: `CoW Saved ${storageStats.savedPercent}%`,
    };
  };

  const handleRedownload = async (entry: ExportHistoryEntry) => {
    setBusyId(entry.id);
    try {
      await onRedownloadEntry(entry);
    } finally {
      setBusyId(null);
    }
  };

  const handleRestoreCow = async (evt: UnifiedAuditLogEvent) => {
    if (!evt.entityId || !evt.cowRevId || !onRestoreCowRevision) return;
    setBusyId(evt.id);
    try {
      await onRestoreCowRevision(evt.entityId, evt.cowRevId);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      data-testid="export-history-view"
      className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 border-b border-slate-200 dark:border-[#1E222B] pb-5">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono">
            <span className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
              <History className="w-3.5 h-3.5 shrink-0" />
              <span>SERVER-FIRST UNIFIED LOGS · BTRFS COW</span>
            </span>
            {pendingQueueCount > 0 ? (
              <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                <CloudOff className="w-3 h-3" />
                <span className="tabular-nums">
                  {pendingQueueCount} {isId ? 'antrean offline' : 'queued offline'}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <Cloud className="w-3 h-3" />
                <span>{isId ? 'Tersinkronisasi Server D1/SQLite' : 'Synced to Server D1/SQLite'}</span>
              </span>
            )}
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            {isId ? 'Riwayat Ekspor & Log Universal' : 'Universal Export & Audit History'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
            {isId
              ? 'Semua ekspor file, revisi 17 aplikasi (delta Copy-on-Write hemat ruang), aliran append-only VZ Chat & Forms, audit Brankas .anf, dan log sistem tersinkronisasi otomatis lintas perangkat.'
              : 'All file exports, 17-app revisions (space-saving Copy-on-Write deltas), append-only VZ Chat & Forms streams, .anf Vault audit records, and system logs automatically synced across devices.'}
          </p>
        </div>

        {/* Primary Export & Sync Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {pendingQueueCount > 0 && (
            <button
              type="button"
              onClick={() => void onFlushOfflineQueue()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white cursor-pointer whitespace-nowrap"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>{isId ? `Kirim ${pendingQueueCount} Antrean` : `Sync ${pendingQueueCount} Queued`}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="export-history-refresh-btn"
            onClick={() => void onRefreshServer()}
            disabled={loadingServer}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A1F29] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingServer ? 'animate-spin' : ''}`} />
            <span>{isId ? 'Segarkan' : 'Refresh'}</span>
          </button>

          <button
            type="button"
            data-testid="export-unified-log-csv-btn"
            onClick={() => exportStructuredLogAsCsv(buildArchivePayload())}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A1F29] disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>{isId ? 'Ekspor .csv' : 'Export .csv'}</span>
          </button>

          <button
            type="button"
            data-testid="export-unified-log-json-btn"
            onClick={() => exportStructuredLogAsJson(buildArchivePayload())}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A1F29] disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <FileCode2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>{isId ? 'Ekspor .json' : 'Export .json'}</span>
          </button>

          <button
            type="button"
            data-testid="export-unified-log-html-btn"
            onClick={() => exportStructuredLogAsPrintableHtml(buildArchivePayload())}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A1F29] disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>{isId ? 'Laporan Cetak' : 'Print Report'}</span>
          </button>

          {combinedEvents.length > 0 && (
            confirmClearAll ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {isId ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="button"
                  data-testid="export-history-confirm-clear-btn"
                  onClick={() => {
                    onClearAll();
                    setConfirmClearAll(false);
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                >
                  {isId ? 'Ya, Bersihkan Ekspor' : 'Yes, Clear Exports'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-testid="export-history-clear-btn"
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-300 dark:hover:border-rose-900 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isId ? 'Bersihkan Ekspor' : 'Clear Exports'}</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Real Server-Measured Btrfs Copy-on-Write Efficiency Bar (Flat Single-Elevation Grid) */}
      <div
        data-testid="cow-efficiency-bar"
        className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-[#1E222B] rounded-xl border border-slate-200 dark:border-[#1E222B] bg-white dark:bg-[#13161C]"
      >
        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isId ? 'Total Log Server' : 'Total Server Events'}
          </div>
          <div className="mt-0.5 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-white">
            {Math.max(storageStats.totalEvents, combinedEvents.length)}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isId ? 'Revisi CoW (Btrfs-Style)' : 'CoW Revisions (Btrfs-Style)'}
          </div>
          <div className="mt-0.5 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-white">
            {storageStats.totalCowRevisions}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              · {storageStats.uniqueMasterBlobs} {isId ? 'blob induk' : 'master blobs'}
            </span>
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isId ? 'Efisiensi Delta CoW' : 'CoW Delta Efficiency'}
          </div>
          <div className="mt-0.5 font-mono tabular-nums text-lg font-semibold text-emerald-600 dark:text-emerald-400">
            {storageStats.cowLogicalBytes > 0
              ? `${isId ? 'Hemat' : 'Saved'} ${storageStats.savedPercent}%`
              : '0 B'}
            {storageStats.cowLogicalBytes > 0 && (
              <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                ({formatBytesCompact(storageStats.cowStoredBytes)} /{' '}
                {formatBytesCompact(storageStats.cowLogicalBytes)})
              </span>
            )}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isId ? 'Stream Real-Time (Non-CoW)' : 'Real-Time Append-Only'}
          </div>
          <div className="mt-0.5 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-white">
            {storageStats.totalAppendOnlyEvents}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              {isId ? 'Chat & Forms' : 'Chat & Forms'}
            </span>
          </div>
        </div>
      </div>

      {/* Domain Segmented Tabs + Search */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#13161C] border border-slate-200/80 dark:border-[#1E222B]">
          {domainTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-testid={`log-domain-tab-${tab.id}`}
              onClick={() => setDomainTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                domainTab === tab.id
                  ? 'bg-white dark:bg-[#1F2430] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              data-testid="export-history-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isId
                  ? 'Cari judul berkas, nama file, format (.pdf/.docx/.vz*/.anf), aksi, atau pengguna...'
                  : 'Search title, filename, format (.pdf/.docx/.vz*/.anf), action, or actor...'
              }
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>

          {domainTab === 'export' && (
            <div className="flex flex-wrap items-center gap-1">
              {(
                ['all', 'pdf', 'office', 'vz_native', 'media_3d', 'citation', 'vault_anf', 'log_archive'] as const
              ).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    categoryFilter === cat
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#1A1F29]'
                  }`}
                >
                  {CATEGORY_LABELS[cat][lang]}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Loading / Empty / Unified Flat List */}
      {loadingServer && combinedEvents.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-[#1E222B] bg-white dark:bg-[#13161C] divide-y divide-slate-100 dark:divide-[#1E222B]">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="p-4 flex items-center justify-between gap-4 animate-pulse">
              <div className="space-y-2 flex-1">
                <div className="h-4 w-56 rounded bg-slate-200 dark:bg-[#1F2430]" />
                <div className="h-3 w-80 rounded bg-slate-100 dark:bg-[#191E28]" />
              </div>
              <div className="h-7 w-24 rounded-lg bg-slate-100 dark:bg-[#191E28]" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-[#252A36] bg-white dark:bg-[#13161C] p-10 text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#1A1F29] text-slate-400 flex items-center justify-center mx-auto">
            <FileText className="w-5 h-5" />
          </div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            {combinedEvents.length === 0
              ? isId
                ? 'Belum ada catatan log atau ekspor'
                : 'No export or audit logs recorded yet'
              : isId
              ? 'Tidak ada catatan yang cocok dengan filter'
              : 'No matching log records'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {isId
              ? 'Edit berkas dari 17 aplikasi, kirim pesan VZ Chat, simpan respons VZ Forms, atau ekspor file dalam format apa pun—seluruh jejak otomatis tersimpan di server.'
              : 'Edit any of the 17 apps, post in VZ Chat, collect VZ Forms responses, or export any file format—every trail automatically syncs to the server.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-[#1E222B] rounded-xl border border-slate-200 dark:border-[#1E222B] bg-white dark:bg-[#13161C] overflow-hidden">
          {filtered.map((evt) => {
            const liveDoc = evt.entityId ? docMap.get(evt.entityId) : undefined;
            const pdfEntry = pdfEntryById.get(evt.id);
            const appMeta = evt.docType
              ? VZ_DESK_SUITE_APPS.find((a) => a.docType === evt.docType)
              : undefined;
            const isBusy = busyId === evt.id;
            const canRedownloadPdf = Boolean(
              pdfEntry && (liveDoc || pdfEntry.docSnapshot)
            );
            const canRestoreCow = Boolean(
              evt.domain === 'document_activity' &&
                evt.entityId &&
                evt.cowRevId &&
                onRestoreCowRevision &&
                evt.docType !== 'chat'
            );

            return (
              <div
                key={evt.id}
                data-testid={`export-history-item-${evt.id}`}
                className="px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#181C24] transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#1B202C] text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                    <ServiceIcon name={appMeta?.iconName || 'FileText'} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {evt.title}
                      </span>
                      {evt.fileName && (
                        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">
                          {evt.fileName}
                        </span>
                      )}
                      {evt.syncStatus === 'queued_offline' && (
                        <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          ({isId ? 'antre offline' : 'queued offline'})
                        </span>
                      )}
                    </div>

                    {evt.summaryNote && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                        {evt.summaryNote}
                      </p>
                    )}

                    {/* Zero-pill typographic metadata line with tabular numerals */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      <span className="font-sans font-medium text-slate-700 dark:text-slate-300">
                        {domainLabel(evt.domain, isId)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{evt.actionCode}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-blue-600 dark:text-blue-400">
                        {formatStrategyLabel(evt.storageStrategy, evt.deltaBytes, isId)}
                      </span>
                      {typeof evt.sizeBytes === 'number' && evt.sizeBytes > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{formatBytesCompact(evt.sizeBytes)}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-sans">{evt.actorName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <Clock className="w-3 h-3" />
                        {new Date(evt.createdAt).toLocaleString(isId ? 'id-ID' : 'en-US', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {canRedownloadPdf && pdfEntry && (
                    <>
                      <button
                        type="button"
                        data-testid={`export-history-redownload-${evt.id}`}
                        disabled={isBusy}
                        onClick={() => void handleRedownload(pdfEntry)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        <span>{isId ? 'Unduh .pdf' : 'Re-download .pdf'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenInPrintPreview(pdfEntry)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E232E] cursor-pointer whitespace-nowrap"
                        title={isId ? 'Buka di Pratinjau Cetak' : 'Open in Print Preview'}
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{isId ? 'Pratinjau' : 'Preview'}</span>
                      </button>
                    </>
                  )}

                  {canRestoreCow && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRestoreCow(evt)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E232E] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      title={
                        isId
                          ? 'Rekonstruksi & pulihkan versi dokumen dari rantai delta CoW'
                          : 'Reconstruct & restore document version from CoW delta chain'
                      }
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5" />
                      )}
                      <span>{isId ? 'Pulihkan CoW' : 'Restore CoW'}</span>
                    </button>
                  )}

                  {liveDoc && onOpenDocument && (
                    <button
                      type="button"
                      onClick={() => onOpenDocument(liveDoc)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      title={isId ? 'Buka berkas asli' : 'Open source document'}
                      aria-label={isId ? `Buka ${evt.title}` : `Open ${evt.title}`}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {evt.domain !== 'moderation' && (
                    <button
                      type="button"
                      onClick={() => onRemoveEntry(evt.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                      title={isId ? 'Hapus catatan' : 'Remove record'}
                      aria-label={isId ? `Hapus ${evt.title}` : `Remove ${evt.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
