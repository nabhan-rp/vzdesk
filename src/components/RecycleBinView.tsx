import React, { useState } from 'react';
import { Trash2, RotateCcw, AlertTriangle, Clock, ShieldAlert } from 'lucide-react';
import type { DeskDocument, Language } from '../types/desk';
import {
  getRecycleBinDaysRemaining,
  isValidEmptyTrashConfirmation,
  RECYCLE_BIN_RETENTION_DAYS,
} from '../utils/securityPolicy';
import { estimateDocumentStorageBytes, formatStorageBytes } from '../utils/storageMeter';

interface RecycleBinViewProps {
  trashedDocs: DeskDocument[];
  lang: Language;
  onRestore: (id: string) => Promise<void>;
  onDeletePermanent: (id: string) => Promise<void>;
  onEmptyTrash: (confirmText: string) => Promise<void>;
}

export const RecycleBinView: React.FC<RecycleBinViewProps> = ({
  trashedDocs,
  lang,
  onRestore,
  onDeletePermanent,
  onEmptyTrash,
}) => {
  const [confirmSingleId, setConfirmSingleId] = useState<string | null>(null);
  const [emptyModalOpen, setEmptyModalOpen] = useState(false);
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      await onEmptyTrash(confirmPhrase);
      setEmptyModalOpen(false);
      setConfirmPhrase('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengosongkan Recycle Bin.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              {lang === 'id' ? 'Recycle Bin (Retensi 14 Hari)' : 'Recycle Bin (14-Day Retention)'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {lang === 'id'
                ? `Berkas yang dihapus disimpan selama ${RECYCLE_BIN_RETENTION_DAYS} hari sebelum dihapus permanen otomatis dari D1, KV, dan R2 untuk menghemat penyimpanan.`
                : `Deleted files are kept for ${RECYCLE_BIN_RETENTION_DAYS} days before automatic permanent purge from D1, KV, and R2.`}
            </p>
          </div>
        </div>

        {trashedDocs.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setEmptyModalOpen(true);
              setConfirmPhrase('');
              setError(null);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Kosongkan Permanen' : 'Empty Permanently'}</span>
          </button>
        )}
      </div>

      {trashedDocs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-12 text-center space-y-2">
          <Trash2 className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {lang === 'id' ? 'Recycle Bin kosong' : 'Recycle Bin is empty'}
          </p>
          <p className="text-xs text-slate-500">
            {lang === 'id'
              ? 'Berkas yang Anda hapus akan muncul di sini selama 14 hari.'
              : 'Files you delete will stay here for 14 days before permanent removal.'}
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {trashedDocs.map((doc) => {
            const daysLeft = getRecycleBinDaysRemaining(doc);
            const sizeBytes = estimateDocumentStorageBytes(doc);
            return (
              <div
                key={doc.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {doc.title}
                    </span>
                    <span className="text-[11px] uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono">
                      {doc.type}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
                    <span>{formatStorageBytes(sizeBytes)}</span>
                    <span>Folder: {doc.folder}</span>
                    <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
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
                  {lang === 'id' ? 'Konfirmasi Hapus Permanen Semua' : 'Confirm Permanent Delete All'}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {lang === 'id'
                    ? `Tindakan ini akan menghapus ${trashedDocs.length} berkas secara permanen dari D1, KV, dan R2 dan tidak dapat dibatalkan.`
                    : `This will permanently erase ${trashedDocs.length} files from D1, KV, and R2 and cannot be undone.`}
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
                value={confirmPhrase}
                onChange={(e) => setConfirmPhrase(e.target.value)}
                placeholder={lang === 'id' ? 'HAPUS SEMUA' : 'DELETE ALL'}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            {error && (
              <div className="flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEmptyModalOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                {lang === 'id' ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busy || !isValidEmptyTrashConfirmation(confirmPhrase)}
                onClick={handleEmptyAll}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-semibold"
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
