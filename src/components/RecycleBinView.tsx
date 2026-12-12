import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BrainCircuit,
  Clock,
  FileImage,
  FileText,
  Info,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Type,
} from 'lucide-react';
import type {
  DeskDocType,
  DeskDocument,
  Language,
  UserCustomFont,
  WorkspaceAssetItem,
} from '../types/desk';
import {
  resolveAuthorizedAiModel,
  type AiChatThread,
} from '../utils/aiReasoningEngine';
import {
  AI_THREADS_UPDATED_EVENT,
  emptyTrashedAiThreadsInList,
  getAiThreadPreviewSnippet,
  getAiThreadRecycleBinDaysRemaining,
  mergeCloudAndLocalAiThreads,
  partitionAiThreads,
  permanentlyDeleteAiThreadInList,
  readCachedAiThreads,
  restoreAiThreadInList,
  writeCachedAiThreads,
} from '../utils/aiThreadStore';
import {
  deleteUserCustomFontPermanently,
  emptyTrashedUserCustomFonts,
  loadTrashedUserCustomFonts,
  restoreUserCustomFont,
} from '../utils/customFonts';
import {
  getRecycleBinDaysRemaining,
  isValidEmptyTrashConfirmation,
  RECYCLE_BIN_RETENTION_DAYS,
} from '../utils/securityPolicy';
import { estimateDocumentStorageBytes, formatStorageBytes } from '../utils/storageMeter';
import {
  deleteWorkspaceAssetPermanently,
  emptyTrashedWorkspaceAssets,
  loadTrashedWorkspaceAssets,
  restoreWorkspaceAsset,
} from '../utils/workspaceAssets';

interface RecycleBinViewProps {
  trashedDocs: DeskDocument[];
  lang: Language;
  userId?: string | null;
  bearerToken?: string | null;
  scopedAppType?: DeskDocType | null;
  scopedAppLabel?: string;
  scopedDisclaimer?: string;
  otherAppsTrashCount?: number;
  onOpenHubRecycleBin?: () => void;
  onRestore: (id: string) => Promise<void>;
  onDeletePermanent: (id: string) => Promise<void>;
  onEmptyTrash: (confirmText: string, scopedDocType?: DeskDocType) => Promise<void>;
}

function computeDaysLeftFromIso(iso?: string): number {
  if (!iso) return RECYCLE_BIN_RETENTION_DAYS;
  const deletedMs = Date.parse(iso);
  if (!Number.isFinite(deletedMs)) return RECYCLE_BIN_RETENTION_DAYS;
  const elapsedDays = (Date.now() - deletedMs) / (1000 * 60 * 60 * 24);
  return Math.max(1, Math.ceil(RECYCLE_BIN_RETENTION_DAYS - elapsedDays));
}

export const RecycleBinView: React.FC<RecycleBinViewProps> = ({
  trashedDocs,
  lang,
  userId = null,
  bearerToken = null,
  scopedAppType = null,
  scopedAppLabel,
  scopedDisclaimer,
  otherAppsTrashCount = 0,
  onOpenHubRecycleBin,
  onRestore,
  onDeletePermanent,
  onEmptyTrash,
}) => {
  const isScoped = Boolean(scopedAppType);
  const [activeCategory, setActiveCategory] = useState<'all' | 'docs' | 'assets' | 'fonts' | 'ai'>('all');
  const [trashedAssets, setTrashedAssets] = useState<WorkspaceAssetItem[]>(() =>
    loadTrashedWorkspaceAssets()
  );
  const [trashedFonts, setTrashedFonts] = useState<UserCustomFont[]>(() =>
    loadTrashedUserCustomFonts()
  );
  const [trashedAiThreads, setTrashedAiThreads] = useState<AiChatThread[]>(() =>
    partitionAiThreads(readCachedAiThreads(userId)).trashed
  );
  const [confirmSingleId, setConfirmSingleId] = useState<string | null>(null);
  const [emptyModalOpen, setEmptyModalOpen] = useState(false);
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const buildAiAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
    return headers;
  }, [bearerToken]);

  const syncLocalTrash = useCallback(() => {
    setTrashedAssets(loadTrashedWorkspaceAssets());
    setTrashedFonts(loadTrashedUserCustomFonts());
    setTrashedAiThreads(partitionAiThreads(readCachedAiThreads(userId)).trashed);
  }, [userId]);

  useEffect(() => {
    syncLocalTrash();
    window.addEventListener('vz:workspace-assets-updated', syncLocalTrash);
    window.addEventListener('vz:custom-fonts-updated', syncLocalTrash);
    window.addEventListener(AI_THREADS_UPDATED_EVENT, syncLocalTrash);
    return () => {
      window.removeEventListener('vz:workspace-assets-updated', syncLocalTrash);
      window.removeEventListener('vz:custom-fonts-updated', syncLocalTrash);
      window.removeEventListener(AI_THREADS_UPDATED_EVENT, syncLocalTrash);
    };
  }, [syncLocalTrash]);

  // Hydrate soft-deleted AI conversations from isolated DB_AI (vzdesk_ai_db) for cross-device sync
  useEffect(() => {
    if (isScoped) return;
    let cancelled = false;
    fetch('/api/ai/threads', {
      method: 'GET',
      headers: buildAiAuthHeaders(),
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          threads?: AiChatThread[];
          trashedThreads?: AiChatThread[];
        };
      })
      .then((data) => {
        if (cancelled || !data) return;
        const cloudCombined = [
          ...(Array.isArray(data.threads) ? data.threads : []),
          ...(Array.isArray(data.trashedThreads) ? data.trashedThreads : []),
        ];
        if (cloudCombined.length > 0 || Array.isArray(data.trashedThreads)) {
          const merged = mergeCloudAndLocalAiThreads(cloudCombined, readCachedAiThreads(userId));
          writeCachedAiThreads(userId, merged, { silent: true });
          setTrashedAiThreads(partitionAiThreads(merged).trashed);
        }
      })
      .catch(() => {
        // Keep local cache intact when offline
      });
    return () => {
      cancelled = true;
    };
  }, [isScoped, userId, buildAiAuthHeaders]);

  const handleRestoreAiThread = (threadId: string) => {
    const next = restoreAiThreadInList(readCachedAiThreads(userId), threadId);
    writeCachedAiThreads(userId, next);
    setTrashedAiThreads(partitionAiThreads(next).trashed);
    setConfirmSingleId((cur) => (cur === `ai-${threadId}` ? null : cur));
    void fetch(`/api/ai/threads/${encodeURIComponent(threadId)}/restore`, {
      method: 'POST',
      headers: buildAiAuthHeaders(),
    }).catch(() => {});
  };

  const handleDeleteAiThreadPermanent = (threadId: string) => {
    const next = permanentlyDeleteAiThreadInList(readCachedAiThreads(userId), threadId);
    writeCachedAiThreads(userId, next);
    setTrashedAiThreads(partitionAiThreads(next).trashed);
    setConfirmSingleId(null);
    void fetch(`/api/ai/threads/${encodeURIComponent(threadId)}?permanent=1`, {
      method: 'DELETE',
      headers: buildAiAuthHeaders(),
    }).catch(() => {});
  };

  const visibleTrashedDocs = isScoped
    ? trashedDocs.filter((doc) => doc.type === scopedAppType)
    : trashedDocs;
  const totalItemsCount = isScoped
    ? visibleTrashedDocs.length
    : visibleTrashedDocs.length + trashedAssets.length + trashedFonts.length + trashedAiThreads.length;

  const handleEmptyAll = async () => {
    if (!isValidEmptyTrashConfirmation(confirmPhrase)) {
      setError(
        lang === 'id'
          ? 'Ketik persis "HAPUS SEMUA" untuk mengonfirmasi penghapusan permanen.'
          : 'Type "DELETE ALL" exactly to confirm permanent deletion.'
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (visibleTrashedDocs.length > 0) {
        await onEmptyTrash(confirmPhrase.trim(), scopedAppType || undefined);
      }
      if (!isScoped) {
        emptyTrashedWorkspaceAssets();
        emptyTrashedUserCustomFonts();
        if (trashedAiThreads.length > 0) {
          const nextAi = emptyTrashedAiThreadsInList(readCachedAiThreads(userId));
          writeCachedAiThreads(userId, nextAi);
          await fetch('/api/ai/threads/empty-trash', {
            method: 'POST',
            headers: buildAiAuthHeaders(),
          }).catch(() => {});
        }
        syncLocalTrash();
      }
      setEmptyModalOpen(false);
      setConfirmPhrase('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengosongkan Recycle Bin.');
    } finally {
      setBusy(false);
    }
  };

  const showDocs = isScoped || activeCategory === 'all' || activeCategory === 'docs';
  const showAssets = !isScoped && (activeCategory === 'all' || activeCategory === 'assets');
  const showFonts = !isScoped && (activeCategory === 'all' || activeCategory === 'fonts');
  const showAi = !isScoped && (activeCategory === 'all' || activeCategory === 'ai');
  const appLabel = scopedAppLabel || (scopedAppType ? `VZ ${scopedAppType}` : 'VZ Desk');

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              {isScoped
                ? lang === 'id'
                  ? `Tempat Sampah ${appLabel} (Retensi ${RECYCLE_BIN_RETENTION_DAYS} Hari)`
                  : `${appLabel} Recycle Bin (${RECYCLE_BIN_RETENTION_DAYS}-Day Retention)`
                : lang === 'id'
                ? 'Recycle Bin Terpadu — Dokumen, Aset, Font & Percakapan AI (Retensi 14 Hari)'
                : 'Unified Recycle Bin — Documents, Assets, Fonts & AI Chats (14-Day Retention)'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isScoped
                ? scopedDisclaimer ||
                  (lang === 'id'
                    ? `Tempat Sampah ini hanya menampilkan file ${appLabel} yang dihapus. File yang dihapus dari aplikasi lain tersimpan terpisah di Hub desk.vz.gay.`
                    : `This Recycle Bin only displays deleted ${appLabel} files. Deleted files from other apps remain separate in the desk.vz.gay Hub.`)
                : lang === 'id'
                ? `Semua operasi hapus (dokumen, aset gambar /assets, font kustom /fonts, maupun percakapan AI) disimpan selama ${RECYCLE_BIN_RETENTION_DAYS} hari sebelum dihapus permanen untuk mencegah kehilangan data.`
                : `All deleted documents, image assets, custom fonts, and AI conversations are kept for ${RECYCLE_BIN_RETENTION_DAYS} days before permanent purge.`}
            </p>
          </div>
        </div>

        {totalItemsCount > 0 && (
          <button
            type="button"
            data-testid="recycle-bin-empty-all-btn"
            onClick={() => {
              setEmptyModalOpen(true);
              setConfirmPhrase('');
              setError(null);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>
              {isScoped
                ? lang === 'id'
                  ? `Kosongkan ${appLabel}`
                  : `Empty ${appLabel} Bin`
                : lang === 'id'
                ? 'Kosongkan Permanen'
                : 'Empty Permanently'}{' '}
              ({totalItemsCount})
            </span>
          </button>
        )}
      </div>

      {/* Explicit Per-App Scope Disclaimer Banner */}
      {isScoped && (
        <div
          data-testid="scoped-trash-disclaimer"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-blue-200/80 dark:border-blue-500/30 bg-blue-50/60 dark:bg-blue-950/25 px-4 py-3 text-xs text-blue-900 dark:text-blue-200"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                {lang === 'id'
                  ? `Isolasi Subdomain Aktif: Hanya menampilkan file ${appLabel} yang dihapus`
                  : `Subdomain Isolation Active: Showing deleted ${appLabel} files only`}
              </p>
              <p className="text-blue-800/85 dark:text-blue-300/85 leading-relaxed">
                {otherAppsTrashCount > 0
                  ? lang === 'id'
                    ? `Terdapat ${otherAppsTrashCount} berkas terhapus milik aplikasi lain yang disembunyikan di sini agar ruang kerja ${appLabel} tetap bersih.`
                    : `There are ${otherAppsTrashCount} deleted file(s) from other apps hidden here to keep your ${appLabel} workspace focused.`
                  : lang === 'id'
                  ? `Berkas yang dihapus dari 16 aplikasi VZ Desk lainnya tidak dicampur di sini dan dapat dikelola melalui Hub desk.vz.gay.`
                  : `Deleted files from the other 16 VZ Desk apps are not mixed here and can be managed from the desk.vz.gay Hub.`}
              </p>
            </div>
          </div>
          {onOpenHubRecycleBin && (
            <button
              type="button"
              data-testid="open-hub-recycle-bin-btn"
              onClick={onOpenHubRecycleBin}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-500/40 text-blue-700 dark:text-blue-300 font-semibold hover:bg-blue-50 dark:hover:bg-blue-500/10 shrink-0 cursor-pointer whitespace-nowrap"
            >
              <span>
                {lang === 'id' ? 'Buka Tempat Sampah Hub (desk.vz.gay)' : 'Open Hub Recycle Bin (desk.vz.gay)'}
              </span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Filter Tabs (Hub / VZ Data only) */}
      {!isScoped && (
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 w-fit">
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeCategory === 'all'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            {lang === 'id' ? 'Semua' : 'All'} ({totalItemsCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveCategory('docs')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeCategory === 'docs'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-blue-600" />
            <span>
              {lang === 'id' ? 'Dokumen' : 'Documents'} ({visibleTrashedDocs.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveCategory('assets')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeCategory === 'assets'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            <FileImage className="w-3.5 h-3.5 text-emerald-600" />
            <span>
              {lang === 'id' ? 'Aset Gambar' : 'Image Assets'} ({trashedAssets.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveCategory('fonts')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeCategory === 'fonts'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            <Type className="w-3.5 h-3.5 text-indigo-600" />
            <span className="tabular-nums">
              {lang === 'id' ? 'Font Kustom' : 'Custom Fonts'} ({trashedFonts.length})
            </span>
          </button>
          <button
            type="button"
            data-testid="recycle-bin-tab-ai"
            onClick={() => setActiveCategory('ai')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeCategory === 'ai'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            <BrainCircuit className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
            <span className="tabular-nums">
              {lang === 'id' ? 'Percakapan AI' : 'AI Chats'} ({trashedAiThreads.length})
            </span>
          </button>
        </div>
      )}

      {totalItemsCount === 0 ? (
        <div
          data-testid="recycle-bin-empty-state"
          className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-12 text-center space-y-2.5"
        >
          <Trash2 className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {isScoped
              ? lang === 'id'
                ? `Tempat Sampah ${appLabel} kosong`
                : `${appLabel} Recycle Bin is empty`
              : lang === 'id'
              ? 'Recycle Bin kosong'
              : 'Recycle Bin is empty'}
          </p>
          <p className="text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
            {isScoped
              ? lang === 'id'
                ? `Tempat Sampah ini hanya menampilkan file ${appLabel} yang dihapus. File yang dihapus dari aplikasi lain tidak tampil di sini.`
                : `This Recycle Bin only displays deleted ${appLabel} files. Deleted files from other applications are not shown here.`
              : lang === 'id'
              ? 'Dokumen, aset gambar (/assets), font kustom (/fonts), atau percakapan AI yang Anda hapus akan muncul di sini selama 14 hari.'
              : 'Documents, image assets (/assets), custom fonts (/fonts), or AI conversations you delete will stay here for 14 days before permanent removal.'}
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {/* 1. TRASHED DOCUMENTS */}
          {showDocs &&
            visibleTrashedDocs.map((doc) => {
              const daysLeft = getRecycleBinDaysRemaining(doc);
              const sizeBytes = estimateDocumentStorageBytes(doc);
              return (
                <div
                  key={`doc-${doc.id}`}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                      <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {doc.title}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        · {doc.type}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1 font-mono tabular-nums">
                      <span>{formatStorageBytes(sizeBytes)}</span>
                      <span aria-hidden="true">·</span>
                      <span>Folder: {doc.folder}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-sans font-medium">
                        <Clock className="w-3 h-3" />
                        {lang === 'id'
                          ? `Hapus permanen dalam ${daysLeft} hari`
                          : `Permanent purge in ${daysLeft} days`}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRestore(doc.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 text-xs font-semibold"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{lang === 'id' ? 'Pulihkan' : 'Restore'}</span>
                    </button>
                    {confirmSingleId === doc.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeletePermanent(doc.id);
                            setConfirmSingleId(null);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                        >
                          {lang === 'id' ? 'Ya, Hapus Permanen' : 'Confirm Purge'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmSingleId(null)}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                        >
                          {lang === 'id' ? 'Batal' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmSingleId(doc.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-medium"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{lang === 'id' ? 'Hapus Permanen' : 'Delete Forever'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

          {/* 2. TRASHED WORKSPACE IMAGE ASSETS */}
          {showAssets &&
            trashedAssets.map((asset) => {
              const daysLeft = computeDaysLeftFromIso(asset.trashedAt);
              return (
                <div
                  key={`asset-${asset.id}`}
                  data-testid={`trashed-asset-${asset.id}`}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
                      <img
                        src={asset.dataUrl}
                        alt={asset.fileName}
                        referrerPolicy="no-referrer"
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {asset.fileName}
                        </span>
                        <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
                          {asset.virtualPath}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1 font-mono tabular-nums">
                        <span>Aset Gambar ({asset.format.toUpperCase()})</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatStorageBytes(asset.sizeBytes)}</span>
                        <span aria-hidden="true">·</span>
                        <span>SHA256:{asset.sha256.slice(0, 8)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-sans font-medium">
                          <Clock className="w-3 h-3" />
                          {lang === 'id'
                            ? `Hapus permanen dalam ${daysLeft} hari`
                            : `Permanent purge in ${daysLeft} days`}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setTrashedAssets(restoreWorkspaceAsset(asset.id));
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 text-xs font-semibold"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{lang === 'id' ? 'Pulihkan' : 'Restore'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTrashedAssets(deleteWorkspaceAssetPermanently(asset.id));
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-medium"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{lang === 'id' ? 'Hapus Permanen' : 'Delete Forever'}</span>
                    </button>
                  </div>
                </div>
              );
            })}

          {/* 3. TRASHED CUSTOM FONTS */}
          {showFonts &&
            trashedFonts.map((font) => {
              const daysLeft = computeDaysLeftFromIso(font.trashedAt);
              return (
                <div
                  key={`font-${font.id}`}
                  data-testid={`trashed-font-${font.id}`}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Type className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {font.familyName}
                      </span>
                      <span className="text-xs font-mono text-indigo-600 dark:text-indigo-400">
                        {font.virtualPath || `/fonts/${font.fileName}`}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1 font-mono tabular-nums">
                      <span>Font Kustom (.{font.format.toUpperCase()})</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatStorageBytes(font.sizeBytes)}</span>
                      {font.sha256 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>SHA256:{font.sha256.slice(0, 8)}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-sans font-medium">
                        <Clock className="w-3 h-3" />
                        {lang === 'id'
                          ? `Hapus permanen dalam ${daysLeft} hari`
                          : `Permanent purge in ${daysLeft} days`}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setTrashedFonts(restoreUserCustomFont(font.id));
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 text-xs font-semibold"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{lang === 'id' ? 'Pulihkan' : 'Restore'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTrashedFonts(deleteUserCustomFontPermanently(font.id));
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-medium"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{lang === 'id' ? 'Hapus Permanen' : 'Delete Forever'}</span>
                    </button>
                  </div>
                </div>
              );
            })}

          {/* 4. TRASHED AI CONVERSATIONS (Isolated DB_AI · 14-day retention) */}
          {showAi &&
            trashedAiThreads.map((thread) => {
              const daysLeft = getAiThreadRecycleBinDaysRemaining(thread);
              const modelSpec = resolveAuthorizedAiModel(thread.modelId);
              const preview = getAiThreadPreviewSnippet(thread);
              const confirmKey = `ai-${thread.id}`;
              return (
                <div
                  key={confirmKey}
                  data-testid={`trashed-ai-thread-${thread.id}`}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <BrainCircuit className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
                      <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {thread.title}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap shrink-0">
                        · {lang === 'id' ? 'Percakapan AI' : 'AI Chat'}
                      </span>
                    </div>
                    {preview && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-1 max-w-2xl">
                        {preview}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1 font-mono tabular-nums">
                      <span>
                        {thread.messages.length} {lang === 'id' ? 'pesan' : 'messages'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{modelSpec.shortLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-sans font-medium">
                        <Clock className="w-3 h-3" />
                        {lang === 'id'
                          ? `Hapus permanen dalam ${daysLeft} hari`
                          : `Permanent purge in ${daysLeft} days`}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid={`restore-ai-thread-btn-${thread.id}`}
                      onClick={() => handleRestoreAiThread(thread.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{lang === 'id' ? 'Pulihkan' : 'Restore'}</span>
                    </button>
                    {confirmSingleId === confirmKey ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          data-testid={`confirm-purge-ai-thread-btn-${thread.id}`}
                          onClick={() => handleDeleteAiThreadPermanent(thread.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                        >
                          {lang === 'id' ? 'Ya, Hapus Permanen' : 'Confirm Purge'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmSingleId(null)}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs whitespace-nowrap cursor-pointer"
                        >
                          {lang === 'id' ? 'Batal' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        data-testid={`purge-ai-thread-btn-${thread.id}`}
                        onClick={() => setConfirmSingleId(confirmKey)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-medium whitespace-nowrap cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{lang === 'id' ? 'Hapus Permanen' : 'Delete Forever'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

          {/* Empty active filter category notice when totalItemsCount > 0 */}
          {activeCategory === 'ai' && trashedAiThreads.length === 0 && (
            <div className="p-10 text-center space-y-1.5">
              <BrainCircuit className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {lang === 'id'
                  ? 'Tidak ada percakapan AI di Recycle Bin.'
                  : 'No deleted AI conversations in Recycle Bin.'}
              </p>
            </div>
          )}
        </div>
      )}

      {emptyModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 shadow-2xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950 text-rose-600 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'id'
                    ? 'Konfirmasi Hapus Permanen Semua'
                    : 'Confirm Permanent Delete All'}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {lang === 'id'
                    ? `Tindakan ini akan menghapus ${totalItemsCount} item (dokumen, aset gambar, font kustom, dan percakapan AI) secara permanen dan tidak dapat dibatalkan.`
                    : `This will permanently erase ${totalItemsCount} items (documents, image assets, custom fonts, and AI conversations) and cannot be undone.`}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {lang === 'id'
                  ? 'Ketik HAPUS SEMUA untuk melanjutkan:'
                  : 'Type DELETE ALL to proceed:'}
              </label>
              <input
                type="text"
                data-testid="recycle-bin-confirm-input"
                value={confirmPhrase}
                onChange={(e) => {
                  setConfirmPhrase(e.target.value);
                  if (error) setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !busy && isValidEmptyTrashConfirmation(confirmPhrase)) {
                    e.preventDefault();
                    void handleEmptyAll();
                  }
                }}
                placeholder={lang === 'id' ? 'HAPUS SEMUA' : 'DELETE ALL'}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            {error && (
              <div
                data-testid="recycle-bin-confirm-error"
                className="flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEmptyModalOpen(false);
                  setError(null);
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {lang === 'id' ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="button"
                data-testid="recycle-bin-confirm-submit-btn"
                disabled={busy || !isValidEmptyTrashConfirmation(confirmPhrase)}
                onClick={handleEmptyAll}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer disabled:cursor-not-allowed"
              >
                {busy
                  ? 'Menghapus...'
                  : lang === 'id'
                  ? 'Hapus Permanen Semua'
                  : 'Permanently Erase All'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
