import React from 'react';
import {
  CloudUpload,
  Eye,
  FileCheck2,
  FolderOpen,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type { Language } from '../types/desk';
import type {
  ParsedVzEcosystemFile,
  VzWorkspaceMatchResolution,
} from '../utils/vzFileEcosystem';

export type VzImportActionChoice =
  | 'open_existing'
  | 'update_existing'
  | 'open_local_readonly'
  | 'upload_as_new';

export interface VzPendingImportRequest {
  fileName: string;
  parsed: Extract<ParsedVzEcosystemFile, { kind: 'package' | 'legacy_v1' }>;
  resolution: VzWorkspaceMatchResolution;
  isOffline: boolean;
}

interface VzImportResolutionModalProps {
  lang: Language;
  request: VzPendingImportRequest | null;
  busy?: boolean;
  onSelect: (choice: VzImportActionChoice) => void;
  onClose: () => void;
}

export const VzImportResolutionModal: React.FC<VzImportResolutionModalProps> = ({
  lang,
  request,
  busy = false,
  onSelect,
  onClose,
}) => {
  if (!request) return null;

  const { parsed, resolution, isOffline, fileName } = request;
  const docTitle = parsed.restoredDoc.title || fileName;
  const senderLabel =
    resolution.senderName ||
    resolution.senderEmail ||
    (lang === 'id' ? 'pengguna lain' : 'another user');
  const assetCount = parsed.kind === 'package' ? parsed.restoredAssets.length : 0;
  const isVerified = parsed.kind === 'package' ? parsed.checksumVerified : false;

  const heading = (() => {
    if (resolution.kind === 'shared_view_only') {
      return lang === 'id'
        ? 'Berkas Dibagikan dengan Akses Lihat Saja'
        : 'Shared File with View-Only Access';
    }
    if (resolution.kind === 'owned_modified' || resolution.kind === 'shared_edit_modified') {
      return lang === 'id'
        ? 'Berkas Sudah Ada di Ruang Kerja (Versi Berbeda)'
        : 'File Already Exists in Workspace (Different Version)';
    }
    return lang === 'id'
      ? `Buka Berkas ${parsed.format.extension}`
      : `Open ${parsed.format.extension} File`;
  })();

  const description = (() => {
    if (resolution.kind === 'shared_view_only') {
      return lang === 'id'
        ? `"${docTitle}" cocok dengan berkas yang dikirim oleh ${senderLabel} (akses Lihat Saja). Pilih buka langsung berkas asli tanpa duplikat, baca lokal tanpa unggah ke akun SSO, atau buat salinan baru untuk diedit.`
        : `"${docTitle}" matches a file shared by ${senderLabel} (View-Only access). Open the original shared file without duplicating, view locally without uploading to your SSO account, or upload an editable copy.`;
    }
    if (resolution.kind === 'owned_modified' || resolution.kind === 'shared_edit_modified') {
      return lang === 'id'
        ? `"${docTitle}" sudah terdaftar di akun Anda, tetapi isi paket lokal ini berbeda dengan versi cloud saat ini. Pilih tindakan yang Anda inginkan untuk menghindari duplikat yang tidak perlu.`
        : `"${docTitle}" already exists in your workspace, but this local package differs from the cloud version. Choose how to proceed without creating unwanted duplicates.`;
    }
    return lang === 'id'
      ? `Pilih apakah Anda ingin mengunggah "${docTitle}" ke akun SSO VZ Desk (termasuk aset gambar ke R2), atau membukanya dalam Mode Baca Saja Lokal tanpa mengunggah ke akun Anda.`
      : `Choose whether to upload "${docTitle}" to your VZ Desk SSO account (including image assets to R2), or open it in Local Read-Only Mode without uploading to your account.`;
  })();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vz-import-resolution-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400 mb-1">
              <span>{parsed.format.appName[lang]}</span>
              <span>·</span>
              <span className="font-mono">{parsed.format.extension}</span>
              {isVerified && (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  SHA-256
                </span>
              )}
            </div>
            <h2
              id="vz-import-resolution-title"
              className="text-base font-semibold text-slate-900 dark:text-white truncate"
            >
              {heading}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label={lang === 'id' ? 'Tutup' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{description}</p>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <FileCheck2 className="w-4 h-4 text-blue-500 shrink-0" />
              <span className="font-medium text-slate-900 dark:text-white truncate">{docTitle}</span>
            </div>
            <div className="flex items-center gap-3 shrink-0 text-slate-500 dark:text-slate-400">
              {resolution.senderName && (
                <span className="inline-flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5" />
                  {resolution.senderName}
                </span>
              )}
              {assetCount > 0 && (
                <span>
                  {assetCount} {lang === 'id' ? 'aset media' : 'media assets'}
                </span>
              )}
            </div>
          </div>

          <div className="space-y-2.5">
            {resolution.kind === 'shared_view_only' && resolution.matchedDoc && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onSelect('open_existing')}
                className="w-full text-left px-4 py-3 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100/80 dark:hover:bg-blue-900/50 transition-colors flex items-start gap-3"
              >
                <FolderOpen className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {lang === 'id'
                      ? `Buka "${docTitle}" dikirim oleh ${senderLabel}`
                      : `Open "${docTitle}" shared by ${senderLabel}`}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {lang === 'id'
                      ? 'Langsung buka berkas asli yang dibagikan tanpa membuat duplikat atau mengunggah ulang.'
                      : 'Open the original shared document directly with zero duplicate or re-upload.'}
                  </div>
                </div>
              </button>
            )}

            {(resolution.kind === 'owned_modified' || resolution.kind === 'shared_edit_modified') &&
              resolution.matchedDoc && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onSelect('open_existing')}
                    className="w-full text-left px-4 py-3 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100/80 dark:hover:bg-blue-900/50 transition-colors flex items-start gap-3"
                  >
                    <FolderOpen className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {lang === 'id'
                          ? 'Buka Versi Cloud yang Sudah Ada'
                          : 'Open Existing Cloud Version'}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        {lang === 'id'
                          ? 'Tidak ada unggahan ulang dan tidak menimpa perubahan terbaru di akun Anda.'
                          : 'Zero upload and preserves your latest cloud edits.'}
                      </div>
                    </div>
                  </button>

                  {!isOffline && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onSelect('update_existing')}
                      className="w-full text-left px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors flex items-start gap-3"
                    >
                      <RefreshCw className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white">
                          {lang === 'id'
                            ? 'Perbarui Berkas yang Ada dengan Isi Paket Ini'
                            : 'Update Existing File with This Package'}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {lang === 'id'
                            ? 'Memperbarui dokumen lama tanpa menambah duplikat baru di ruang kerja.'
                            : 'Updates the existing document in place without creating a duplicate.'}
                        </div>
                      </div>
                    </button>
                  )}
                </>
              )}

            {/* Always available: Local Read-Only Mode (Zero Upload to SSO Account) */}
            <button
              type="button"
              disabled={busy}
              onClick={() => onSelect('open_local_readonly')}
              className="w-full text-left px-4 py-3 rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/60 dark:bg-emerald-950/30 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40 transition-colors flex items-start gap-3"
            >
              <Eye className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {lang === 'id'
                    ? 'Buka Mode Baca Saja Lokal (Tanpa Unggah ke Akun SSO)'
                    : 'Open Local Read-Only Mode (No Upload to SSO Account)'}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  {lang === 'id'
                    ? 'Aman dari perubahan tidak sengaja, 0 pemakaian kuota akun & tetap berjalan saat offline.'
                    : 'Protected against accidental edits, 0 account storage used & works offline.'}
                </div>
              </div>
            </button>

            {!isOffline && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onSelect('upload_as_new')}
                className="w-full text-left px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors flex items-start gap-3"
              >
                <CloudUpload className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {resolution.kind === 'shared_view_only'
                      ? lang === 'id'
                        ? `Lanjut Buka, Edit & Unggah "${docTitle}" ke Akun Anda`
                        : `Continue Open, Edit & Upload "${docTitle}" to Your Account`
                      : resolution.kind === 'external_new'
                      ? lang === 'id'
                        ? `Buka, Edit & Unggah "${docTitle}" ke Akun Anda`
                        : `Open, Edit & Upload "${docTitle}" to Your Account`
                      : lang === 'id'
                      ? 'Unggah sebagai Salinan Baru di Akun Anda'
                      : 'Upload as New Copy to Your Account'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {assetCount > 0
                      ? lang === 'id'
                        ? `Otomatis mengunggah ${assetCount} aset media di dalam paket ke R2 dan menyimpannya ke ruang kerja Anda.`
                        : `Automatically uploads ${assetCount} embedded media assets to R2 and saves to your workspace.`
                      : lang === 'id'
                      ? 'Menyimpan berkas ke ruang kerja SSO Anda agar dapat diedit dan disinkronkan.'
                      : 'Saves the file to your SSO workspace for editing and sync.'}
                  </div>
                </div>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
