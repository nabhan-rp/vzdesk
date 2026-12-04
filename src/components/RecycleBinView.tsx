import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  FileImage,
  FileText,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Type,
} from 'lucide-react';
import type {
  DeskDocument,
  Language,
  UserCustomFont,
  WorkspaceAssetItem,
} from '../types/desk';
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
  onRestore: (id: string) => Promise<void>;
  onDeletePermanent: (id: string) => Promise<void>;
  onEmptyTrash: (confirmText: string) => Promise<void>;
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
  onRestore,
  onDeletePermanent,
  onEmptyTrash,
}) => {
  const [activeCategory, setActiveCategory] = useState<'all' | 'docs' | 'assets' | 'fonts'>('all');
  const [trashedAssets, setTrashedAssets] = useState<WorkspaceAssetItem[]>(() =>
    loadTrashedWorkspaceAssets()
  );
  const [trashedFonts, setTrashedFonts] = useState<UserCustomFont[]>(() =>
    loadTrashedUserCustomFonts()
  );
  const [confirmSingleId, setConfirmSingleId] = useState<string | null>(null);
  const [emptyModalOpen, setEmptyModalOpen] = useState(false);
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const syncLocalTrash = () => {
    setTrashedAssets(loadTrashedWorkspaceAssets());
    setTrashedFonts(loadTrashedUserCustomFonts());
  };

  useEffect(() => {
    syncLocalTrash();
    window.addEventListener('vz:workspace-assets-updated', syncLocalTrash);
    window.addEventListener('vz:custom-fonts-updated', syncLocalTrash);
    return () => {
      window.removeEventListener('vz:workspace-assets-updated', syncLocalTrash);
      window.removeEventListener('vz:custom-fonts-updated', syncLocalTrash);
    };
  }, []);

  const totalItemsCount = trashedDocs.length + trashedAssets.length + trashedFonts.length;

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
      if (trashedDocs.length > 0) {
        await onEmptyTrash(confirmPhrase.trim());
      }
      emptyTrashedWorkspaceAssets();
      emptyTrashedUserCustomFonts();
      syncLocalTrash();
      setEmptyModalOpen(false);
      setConfirmPhrase('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengosongkan Recycle Bin.');
    } finally {
      setBusy(false);
    }
  };

  const showDocs = activeCategory === 'all' || activeCategory === 'docs';
  const showAssets = activeCategory === 'all' || activeCategory === 'assets';
  const showFonts = activeCategory === 'all' || activeCategory === 'fonts';

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              {lang === 'id'
                ? 'Recycle Bin Terpadu — Dokumen, Aset Gambar & Font Kustom (Retensi 14 Hari)'
                : 'Unified Recycle Bin — Documents, Image Assets & Custom Fonts (14-Day Retention)'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {lang === 'id'
                ? `Semua operasi hapus (dokumen, aset gambar /assets, maupun font kustom /fonts) disimpan selama ${RECYCLE_BIN_RETENTION_DAYS} hari sebelum dihapus permanen untuk mencegah kehilangan data.`
                : `All deleted documents, image assets, and custom fonts are kept for ${RECYCLE_BIN_RETENTION_DAYS} days before permanent purge.`}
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
              {lang === 'id' ? 'Kosongkan Permanen' : 'Empty Permanently'} ({totalItemsCount})
            </span>
          </button>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 w-fit">
        <button
          type="button"
          onClick={() => setActiveCategory('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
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
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            activeCategory === 'docs'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
          }`}
        >
          <FileText className="w-3.5 h-3.5 text-blue-600" />
          <span>
            {lang === 'id' ? 'Dokumen' : 'Documents'} ({trashedDocs.length})
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveCategory('assets')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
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
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            activeCategory === 'fonts'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
          }`}
        >
          <Type className="w-3.5 h-3.5 text-indigo-600" />
          <span>
            {lang === 'id' ? 'Font Kustom' : 'Custom Fonts'} ({trashedFonts.length})
          </span>
        </button>
      </div>

      {totalItemsCount === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-12 text-center space-y-2">
          <Trash2 className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {lang === 'id' ? 'Recycle Bin kosong' : 'Recycle Bin is empty'}
          </p>
          <p className="text-xs text-slate-500">
            {lang === 'id'
              ? 'Dokumen, aset gambar (/assets), atau font kustom (/fonts) yang Anda hapus akan muncul di sini selama 14 hari.'
              : 'Documents, image assets (/assets), or custom fonts (/fonts) you delete will stay here for 14 days before permanent removal.'}
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {/* 1. TRASHED DOCUMENTS */}
          {showDocs &&
            trashedDocs.map((doc) => {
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
                    ? `Tindakan ini akan menghapus ${totalItemsCount} item (dokumen, aset gambar, dan font kustom) secara permanen dan tidak dapat dibatalkan.`
                    : `This will permanently erase ${totalItemsCount} items (documents, image assets, and custom fonts) and cannot be undone.`}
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
