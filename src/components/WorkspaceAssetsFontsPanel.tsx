import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  FileImage,
  Fingerprint,
  Image as ImageIcon,
  Link2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import type { Language, UserCustomFont, WorkspaceAssetItem } from '../types/desk';
import {
  addUserCustomFontFileWithReport,
  BUILTIN_DESK_FONTS,
  countLocalOnlyCustomFonts,
  loadTrashedUserCustomFonts,
  loadUserCustomFonts,
  MAX_CUSTOM_FONTS_PER_USER,
  syncCustomFontsFromServer,
  syncLocalFontsToR2,
  trashUserCustomFont,
} from '../utils/customFonts';
import type { NextGenImageFormat } from '../utils/mediaCompressor';
import { formatStorageBytes } from '../utils/storageMeter';
import { getShortcutStatusNotice } from '../utils/r2RefCountEngine';
import {
  addWorkspaceAssetFile,
  compressExistingWorkspaceAssets,
  countLocalOnlyWorkspaceAssets,
  countUncompressedLegacyAssets,
  createAssetShortcut,
  deleteWorkspaceAssetPermanently,
  getPreferredAssetCodec,
  getWorkspaceAssetUrl,
  loadTrashedWorkspaceAssets,
  loadWorkspaceAssets,
  MAX_WORKSPACE_ASSETS_PER_USER,
  setPreferredAssetCodec,
  syncLocalAssetsToR2,
  syncWorkspaceAssetsFromServer,
  trashWorkspaceAsset,
} from '../utils/workspaceAssets';

interface WorkspaceAssetsFontsPanelProps {
  lang: Language;
  initialSubTab?: 'assets' | 'fonts';
  onSubTabChange?: (tab: 'assets' | 'fonts') => void;
  /** When provided, displays a "Sisipkan ke Dokumen" / "Pilih Font" action button on each item */
  onSelectAsset?: (asset: WorkspaceAssetItem) => void;
  onSelectFont?: (fontFamilyName: string) => void;
  onOpenRecycleBin?: () => void;
}

export const WorkspaceAssetsFontsPanel: React.FC<WorkspaceAssetsFontsPanelProps> = ({
  lang,
  initialSubTab = 'assets',
  onSubTabChange,
  onSelectAsset,
  onSelectFont,
  onOpenRecycleBin,
}) => {
  const [subTab, setSubTab] = useState<'assets' | 'fonts'>(initialSubTab);
  const [assets, setAssets] = useState<WorkspaceAssetItem[]>(() => loadWorkspaceAssets());
  const [fonts, setFonts] = useState<UserCustomFont[]>(() => loadUserCustomFonts());
  const [trashedCount, setTrashedCount] = useState<number>(
    () => loadTrashedWorkspaceAssets().length + loadTrashedUserCustomFonts().length
  );
  const [targetCodec, setTargetCodec] = useState<NextGenImageFormat>(() =>
    getPreferredAssetCodec()
  );
  const [uploadingAsset, setUploadingAsset] = useState(false);
  const [batchCompressing, setBatchCompressing] = useState(false);
  const [syncingAssetsR2, setSyncingAssetsR2] = useState(false);
  const [syncingFontsR2, setSyncingFontsR2] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [previewSampleText, setPreviewSampleText] = useState(
    'VZ Desk Ekosistem Serverless — Contoh Tipografi 0123456789'
  );
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'info' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const legacyUncompressedCount = useMemo(
    () => countUncompressedLegacyAssets(assets),
    [assets]
  );
  const localOnlyAssetsCount = useMemo(
    () => countLocalOnlyWorkspaceAssets(assets),
    [assets]
  );
  const localOnlyFontsCount = useMemo(
    () => countLocalOnlyCustomFonts(fonts),
    [fonts]
  );

  const syncAll = () => {
    setAssets(loadWorkspaceAssets());
    setFonts(loadUserCustomFonts());
    setTrashedCount(loadTrashedWorkspaceAssets().length + loadTrashedUserCustomFonts().length);
  };

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    syncAll();
    void syncWorkspaceAssetsFromServer().then(() => syncAll());
    void syncCustomFontsFromServer().then(() => syncAll());
    window.addEventListener('vz:workspace-assets-updated', syncAll);
    window.addEventListener('vz:custom-fonts-updated', syncAll);
    return () => {
      window.removeEventListener('vz:workspace-assets-updated', syncAll);
      window.removeEventListener('vz:custom-fonts-updated', syncAll);
    };
  }, []);

  const handleCodecChange = (nextCodec: NextGenImageFormat) => {
    setTargetCodec(nextCodec);
    setPreferredAssetCodec(nextCodec);
  };

  const handleUploadAsset = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    setUploadingAsset(true);
    try {
      const res = await addWorkspaceAssetFile(file, {
        targetCodec,
        autoCompress: true,
      });
      syncAll();
      setFeedback({
        kind:
          res.status === 'renamed_different_hash'
            ? 'warning'
            : res.status === 'reused_identical_hash'
            ? 'info'
            : 'success',
        text: res.message[lang],
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengunggah aset gambar.',
      });
    } finally {
      setUploadingAsset(false);
    }
  };

  const handleBatchCompressLegacyAssets = async () => {
    if (batchCompressing) return;
    setFeedback(null);
    setBatchCompressing(true);
    try {
      const report = await compressExistingWorkspaceAssets(targetCodec);
      syncAll();
      setFeedback({
        kind: report.compressedCount > 0 ? 'success' : 'info',
        text: report.message[lang],
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengompresi aset lama.',
      });
    } finally {
      setBatchCompressing(false);
    }
  };

  const handleSyncLocalAssetsToR2 = async () => {
    if (syncingAssetsR2) return;
    setFeedback(null);
    setSyncingAssetsR2(true);
    try {
      const report = await syncLocalAssetsToR2();
      syncAll();
      setFeedback({
        kind: report.syncedCount > 0 ? 'success' : report.failedCount > 0 ? 'error' : 'info',
        text: report.message[lang],
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyinkronkan aset ke Cloudflare R2.',
      });
    } finally {
      setSyncingAssetsR2(false);
    }
  };

  const handleSyncLocalFontsToR2 = async () => {
    if (syncingFontsR2) return;
    setFeedback(null);
    setSyncingFontsR2(true);
    try {
      const report = await syncLocalFontsToR2();
      syncAll();
      setFeedback({
        kind: report.syncedCount > 0 ? 'success' : report.failedCount > 0 ? 'error' : 'info',
        text: report.message[lang],
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyinkronkan font ke Cloudflare R2.',
      });
    } finally {
      setSyncingFontsR2(false);
    }
  };

  const handleUploadFont = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    try {
      const res = await addUserCustomFontFileWithReport(file);
      syncAll();
      setFeedback({
        kind:
          res.status === 'renamed_different_hash'
            ? 'warning'
            : res.status === 'reused_identical_hash'
            ? 'info'
            : 'success',
        text: res.message[lang],
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengunggah berkas font.',
      });
    }
  };

  const handleTrashAsset = (asset: WorkspaceAssetItem) => {
    if (asset.isShortcut) {
      deleteWorkspaceAssetPermanently(asset.id);
      syncAll();
      setFeedback({
        kind: 'info',
        text:
          lang === 'id'
            ? `Pintasan "${asset.virtualPath}" berhasil dihapus.`
            : `Shortcut "${asset.virtualPath}" removed.`,
      });
      return;
    }
    trashWorkspaceAsset(asset.id);
    syncAll();
    setFeedback({
      kind: 'info',
      text:
        lang === 'id'
          ? `Aset "${asset.virtualPath}" dipindahkan ke Recycle Bin (dapat dipulihkan dalam 14 hari).`
          : `Asset "${asset.virtualPath}" moved to Recycle Bin (restorable for 14 days).`,
    });
  };

  const handleCreateShortcutFromAsset = async (asset: WorkspaceAssetItem) => {
    const res = await createAssetShortcut({
      assetId: asset.id,
      fileName: asset.fileName,
      mimeType: asset.mimeType,
      format: asset.format,
      sizeBytes: asset.sizeBytes,
      sha256: asset.sha256,
      remoteUrl: asset.remoteUrl,
      dataUrl: asset.dataUrl,
      r2Key: asset.r2Key,
      ownerEmail: asset.ownerEmail,
      ownerName: asset.ownerName,
    });
    syncAll();
    setFeedback({ kind: 'success', text: res.message[lang] });
  };

  const handleTrashFont = (font: UserCustomFont) => {
    trashUserCustomFont(font.id);
    syncAll();
    setFeedback({
      kind: 'info',
      text:
        lang === 'id'
          ? `Font "${font.familyName}" dipindahkan ke Recycle Bin (dapat dipulihkan dalam 14 hari).`
          : `Font "${font.familyName}" moved to Recycle Bin (restorable for 14 days).`,
    });
  };

  const handleCopyPath = (id: string, virtualPath: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(virtualPath);
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const q = searchQuery.trim().toLowerCase();

  const filteredAssets = useMemo(() => {
    if (!q) return assets;
    return assets.filter(
      (a) =>
        a.fileName.toLowerCase().includes(q) ||
        a.virtualPath.toLowerCase().includes(q) ||
        a.sha256.toLowerCase().includes(q) ||
        a.format.toLowerCase().includes(q)
    );
  }, [assets, q]);

  const filteredFonts = useMemo(() => {
    if (!q) return fonts;
    return fonts.filter(
      (f) =>
        f.familyName.toLowerCase().includes(q) ||
        f.fileName.toLowerCase().includes(q) ||
        (f.virtualPath || '').toLowerCase().includes(q) ||
        (f.sha256 || '').toLowerCase().includes(q)
    );
  }, [fonts, q]);

  return (
    <div className="space-y-4" data-testid="workspace-assets-fonts-panel">
      {/* Top Sub-nav & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 max-w-full">
          <button
            type="button"
            onClick={() => {
              setSubTab('assets');
              onSubTabChange?.('assets');
            }}
            data-testid="tab-assets-gallery"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'assets'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5 text-blue-600" />
            <span>
              {lang === 'id' ? 'Galeri Aset Gambar' : 'Image Assets Gallery'} ({assets.length}/
              {MAX_WORKSPACE_ASSETS_PER_USER})
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('fonts');
              onSubTabChange?.('fonts');
            }}
            data-testid="tab-custom-fonts"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'fonts'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Type className="w-3.5 h-3.5 text-indigo-600" />
            <span>
              {lang === 'id' ? 'Koleksi Font Kustom' : 'Custom Fonts Collection'} ({fonts.length}/
              {MAX_CUSTOM_FONTS_PER_USER})
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                subTab === 'assets'
                  ? lang === 'id'
                    ? 'Cari path /assets/... atau hash SHA-256'
                    : 'Search /assets/... path or SHA-256'
                  : lang === 'id'
                  ? 'Cari nama font atau /fonts/...'
                  : 'Search font family or /fonts/...'
              }
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </div>

          {trashedCount > 0 && onOpenRecycleBin && (
            <button
              type="button"
              onClick={onOpenRecycleBin}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-100 whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Recycle Bin ({trashedCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          data-testid="workspace-assets-feedback"
          className={`flex items-start justify-between gap-3 p-3.5 rounded-xl border text-xs ${
            feedback.kind === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
              : feedback.kind === 'warning'
              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
              : feedback.kind === 'info'
              ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.kind === 'error' || feedback.kind === 'warning' ? (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-70 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* SUBTAB 1: IMAGE ASSETS GALLERY */}
      {subTab === 'assets' && (
        <div className="space-y-4">
          <div
            data-testid="assets-upload-banner"
            className="flex flex-col gap-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 p-4 overflow-hidden"
          >
            <div className="min-w-0 space-y-1">
              <div className="text-xs font-bold text-slate-900 dark:text-white flex items-start gap-2 leading-snug">
                <Fingerprint className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <span className="break-words">
                  {lang === 'id'
                    ? 'Pustaka Aset Serverless (/assets/$NAMAFILE) — Kompresi Next-Gen Otomatis & Deduplikasi SHA-256'
                    : 'Serverless Assets Library (/assets/$FILENAME) — Automatic Next-Gen Compression & SHA-256 Deduplication'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {lang === 'id'
                  ? 'Setiap unggahan PNG/JPEG otomatis dikompresi ke WebP/AVIF/JXL dan ekstensi diubah ke format hasil kompresi. Hash SHA-256 identik otomatis memakai aset yang sudah ada.'
                  : 'Uploaded PNG/JPEG images are automatically compressed into WebP/AVIF/JXL with updated extension. Identical SHA-256 hashes reuse existing assets.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-800/80">
              <div className="inline-flex items-center gap-1.5 max-w-full">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {lang === 'id' ? 'Codec:' : 'Codec:'}
                </span>
                <select
                  value={targetCodec}
                  onChange={(e) => handleCodecChange(e.target.value as NextGenImageFormat)}
                  data-testid="assets-target-codec-select"
                  className="max-w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:border-blue-500 focus:outline-none"
                >
                  <option value="webp">
                    {lang === 'id' ? 'WebP (.webp) — Hemat & Kompatibel' : 'WebP (.webp) — Fast & Compatible'}
                  </option>
                  <option value="avif">
                    {lang === 'id' ? 'AVIF (.avif) — Ultra Hemat' : 'AVIF (.avif) — Ultra Compact'}
                  </option>
                  <option value="jxl">
                    {lang === 'id' ? 'JPEG XL (.jxl) — Next-Gen' : 'JPEG XL (.jxl) — Next-Gen'}
                  </option>
                </select>
              </div>

              <button
                type="button"
                onClick={handleBatchCompressLegacyAssets}
                disabled={batchCompressing || legacyUncompressedCount === 0}
                data-testid="batch-compress-legacy-assets-btn"
                title={
                  lang === 'id'
                    ? 'Kompres ulang semua aset PNG/JPG lama di Galeri Aset ke format Next-Gen terpilih'
                    : 'Re-compress all existing legacy PNG/JPG assets into the selected Next-Gen codec'
                }
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                  legacyUncompressedCount > 0
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/50 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {batchCompressing
                    ? lang === 'id'
                      ? 'Mengompresi...'
                      : 'Compressing...'
                    : lang === 'id'
                    ? `Kompres Aset Lama (${legacyUncompressedCount})`
                    : `Compress Legacy (${legacyUncompressedCount})`}
                </span>
              </button>

              {localOnlyAssetsCount > 0 && (
                <button
                  type="button"
                  onClick={handleSyncLocalAssetsToR2}
                  disabled={syncingAssetsR2}
                  data-testid="sync-local-assets-r2-btn"
                  title={
                    lang === 'id'
                      ? 'Unggah aset gambar yang masih tersimpan di cache lokal browser ke bucket Cloudflare R2'
                      : 'Upload browser-local image assets to Cloudflare R2 bucket'
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  <span>
                    {syncingAssetsR2
                      ? lang === 'id'
                        ? 'Menyinkronkan R2...'
                        : 'Syncing R2...'
                      : lang === 'id'
                      ? `Sinkronkan ke R2 (${localOnlyAssetsCount})`
                      : `Sync to R2 (${localOnlyAssetsCount})`}
                  </span>
                </button>
              )}

              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {uploadingAsset
                    ? lang === 'id'
                      ? 'Mengompresi...'
                      : 'Compressing...'
                    : lang === 'id'
                    ? 'Unggah Gambar Aset'
                    : 'Upload Image Asset'}
                </span>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,.avif,.gif,.svg,image/png,image/jpeg,image/webp,image/avif,image/gif,image/svg+xml"
                  onChange={handleUploadAsset}
                  className="hidden"
                  data-testid="upload-workspace-asset-input"
                />
              </label>
            </div>
          </div>

          {filteredAssets.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-2">
              <FileImage className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {lang === 'id' ? 'Belum ada aset gambar tersimpan' : 'No image assets saved yet'}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {lang === 'id'
                  ? 'Unggah PNG, JPEG, WebP, AVIF, GIF, atau SVG (maks 5 MB). Setiap aset diverifikasi keamanan MIME/magic-bytes, dikompresi otomatis, dan dapat disisipkan ulang di seluruh 17 aplikasi.'
                  : 'Upload PNG, JPEG, WebP, AVIF, GIF, or SVG (max 5 MB). Every asset is security-verified, automatically compressed, and reusable across all 17 apps.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredAssets.map((asset) => {
                const hasSavings =
                  typeof asset.originalSizeBytes === 'number' &&
                  asset.originalSizeBytes > asset.sizeBytes &&
                  typeof asset.compressedSavingsPercent === 'number' &&
                  asset.compressedSavingsPercent > 0;
                const shortcutNotice = asset.isShortcut
                  ? getShortcutStatusNotice(asset.shortcutTargetStatus || 'active', lang)
                  : null;
                const isCitationAsset = asset.format === 'ris' || asset.format === 'bib';
                return (
                <div
                  key={asset.id}
                  data-testid={`asset-card-${asset.id}`}
                  className={`flex flex-col justify-between rounded-xl border bg-white dark:bg-slate-900 overflow-hidden ${
                    shortcutNotice
                      ? 'border-amber-300 dark:border-amber-700/70'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="h-36 bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-2 border-b border-slate-100 dark:border-slate-800 overflow-hidden relative">
                    {shortcutNotice ? (
                      <div className="text-center px-3 space-y-1">
                        <AlertTriangle className="w-7 h-7 text-amber-500 mx-auto" />
                        <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                          {shortcutNotice.title}
                        </div>
                      </div>
                    ) : isCitationAsset ? (
                      <div className="text-center px-3 space-y-1">
                        <BookMarked className="w-8 h-8 text-indigo-500 mx-auto" />
                        <div className="text-[11px] font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                          .{asset.format.toUpperCase()} · VZ Cite Dataset
                        </div>
                      </div>
                    ) : (
                      <img
                        src={getWorkspaceAssetUrl(asset)}
                        alt={asset.fileName}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          if (asset.dataUrl && e.currentTarget.src !== asset.dataUrl) {
                            e.currentTarget.src = asset.dataUrl;
                          }
                        }}
                        className="max-h-full max-w-full object-contain rounded"
                      />
                    )}
                  </div>
                  <div className="p-3.5 space-y-2.5">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {asset.fileName}
                        </div>
                        {asset.isShortcut && (
                          <span
                            data-testid={`asset-shortcut-label-${asset.id}`}
                            className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-indigo-600 dark:text-indigo-400 shrink-0"
                          >
                            <Link2 className="w-3 h-3" />
                            <span>{lang === 'id' ? 'Pintasan' : 'Shortcut'}</span>
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-blue-600 dark:text-blue-400 truncate mt-0.5">
                        <span className="truncate">{asset.virtualPath}</span>
                        <button
                          type="button"
                          onClick={() => handleCopyPath(asset.id, asset.virtualPath)}
                          title={lang === 'id' ? 'Salin path aset' : 'Copy asset path'}
                          className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                        >
                          {copiedId === asset.id ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 font-mono tabular-nums mt-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {asset.format.toUpperCase()}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {asset.isShortcut
                            ? lang === 'id'
                              ? '0 B (symlink)'
                              : '0 B (symlink)'
                            : formatStorageBytes(asset.sizeBytes)}
                        </span>
                        {!asset.isShortcut && typeof asset.refCount === 'number' && asset.refCount > 1 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              data-testid={`asset-refcount-${asset.id}`}
                              className="text-blue-600 dark:text-blue-400 font-semibold"
                            >
                              {asset.refCount} {lang === 'id' ? 'referensi · 1 blob R2' : 'refs · 1 R2 blob'}
                            </span>
                          </>
                        )}
                        {hasSavings && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              data-testid={`asset-savings-${asset.id}`}
                              className="text-emerald-600 dark:text-emerald-400 font-semibold"
                            >
                              {lang === 'id' ? 'dari' : 'from'}{' '}
                              {formatStorageBytes(asset.originalSizeBytes!)} (-
                              {asset.compressedSavingsPercent}%)
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span
                          data-testid={`asset-storage-${asset.id}`}
                          className={
                            asset.storageBackend === 'r2'
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : 'text-amber-600 dark:text-amber-400 font-semibold'
                          }
                        >
                          {asset.storageBackend === 'r2' ? 'R2' : lang === 'id' ? 'Lokal' : 'Local'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span title={`SHA-256: ${asset.sha256}`}>
                          SHA256:{asset.sha256.slice(0, 8)}
                        </span>
                      </div>

                      {/* Shortcut Missing / Recycle Bin Contextual Notice */}
                      {shortcutNotice && (
                        <div
                          data-testid={`shortcut-status-notice-${asset.id}`}
                          className="mt-2.5 p-2.5 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 space-y-2"
                        >
                          <p className="text-[11px] leading-relaxed text-amber-900 dark:text-amber-200">
                            {shortcutNotice.body}
                          </p>
                          <button
                            type="button"
                            data-testid={`remove-broken-shortcut-btn-${asset.id}`}
                            onClick={() => handleTrashAsset(asset)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{shortcutNotice.actionLabel}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-1.5">
                        {onSelectAsset && !shortcutNotice ? (
                          <button
                            type="button"
                            onClick={() => onSelectAsset(asset)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{lang === 'id' ? 'Sisipkan Aset' : 'Insert Asset'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleCopyPath(asset.id, asset.virtualPath)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            <span>
                              {copiedId === asset.id
                                ? lang === 'id'
                                  ? 'Path Disalin'
                                  : 'Path Copied'
                                : lang === 'id'
                                ? 'Salin Path'
                                : 'Copy Path'}
                            </span>
                          </button>
                        )}
                        {!asset.isShortcut && (
                          <button
                            type="button"
                            data-testid={`create-shortcut-from-asset-${asset.id}`}
                            onClick={() => void handleCreateShortcutFromAsset(asset)}
                            title={
                              lang === 'id'
                                ? 'Buat pintasan symlink ringan (0 byte kuota)'
                                : 'Create lightweight symlink shortcut (0 quota bytes)'
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Link2 className="w-3 h-3" />
                            <span>{lang === 'id' ? 'Pintasan' : 'Shortcut'}</span>
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        data-testid={`trash-asset-btn-${asset.id}`}
                        onClick={() => handleTrashAsset(asset)}
                        title={
                          asset.isShortcut
                            ? lang === 'id'
                              ? 'Hapus Pintasan'
                              : 'Remove Shortcut'
                            : lang === 'id'
                            ? 'Pindahkan ke Recycle Bin'
                            : 'Move to Recycle Bin'
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>
                          {asset.isShortcut
                            ? lang === 'id'
                              ? 'Hapus Pintasan'
                              : 'Remove'
                            : lang === 'id'
                            ? 'Hapus'
                            : 'Trash'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: CUSTOM FONTS COLLECTION & VIEWER */}
      {subTab === 'fonts' && (
        <div className="space-y-4">
          <div
            data-testid="fonts-upload-banner"
            className="flex flex-col gap-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 p-4 overflow-hidden"
          >
            <div className="min-w-0 space-y-1">
              <div className="text-xs font-bold text-slate-900 dark:text-white flex items-start gap-2 leading-snug">
                <Type className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <span className="break-words">
                  {lang === 'id'
                    ? 'Penjelajah & Pengelola Font Kustom (/fonts/$NAMAFONT)'
                    : 'Custom Font Browser & Manager (/fonts/$FONTNAME)'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {lang === 'id'
                  ? 'Unggah .woff2, .ttf, atau .otf (maks 1,5 MB). Font otomatis muncul di pemilih font seluruh editor (Docs, Sheets, Presentations, Forms, Press, Design) dan penghapusan masuk ke Recycle Bin terlebih dahulu.'
                  : 'Upload .woff2, .ttf, or .otf (max 1.5 MB). Fonts automatically appear in the font selector of all editors and deletions go to Recycle Bin first.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-800/80">
              {localOnlyFontsCount > 0 && (
                <button
                  type="button"
                  onClick={handleSyncLocalFontsToR2}
                  disabled={syncingFontsR2}
                  data-testid="sync-local-fonts-r2-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-300 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  <span>
                    {syncingFontsR2
                      ? lang === 'id'
                        ? 'Menyinkronkan R2...'
                        : 'Syncing R2...'
                      : lang === 'id'
                      ? `Sinkronkan ke R2 (${localOnlyFontsCount})`
                      : `Sync to R2 (${localOnlyFontsCount})`}
                  </span>
                </button>
              )}
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Unggah Font (.woff2/.ttf/.otf)' : 'Upload Font'}</span>
                <input
                  type="file"
                  accept=".woff2,.ttf,.otf"
                  onChange={handleUploadFont}
                  className="hidden"
                  data-testid="upload-custom-font-input"
                />
              </label>
            </div>
          </div>

          {/* Live Specimen Preview Input */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5">
            <span className="text-xs font-semibold text-slate-500 whitespace-nowrap shrink-0">
              {lang === 'id' ? 'Teks Uji Pratinjau Font:' : 'Font Preview Specimen:'}
            </span>
            <input
              type="text"
              value={previewSampleText}
              onChange={(e) => setPreviewSampleText(e.target.value)}
              className="flex-1 text-xs bg-transparent border-none focus:outline-none text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Custom Uploaded Fonts List */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
              {lang === 'id'
                ? `Font Kustom Terunggah (${filteredFonts.length})`
                : `Uploaded Custom Fonts (${filteredFonts.length})`}
            </h3>

            {filteredFonts.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-1.5">
                <Type className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {lang === 'id'
                    ? 'Belum ada font kustom yang diunggah'
                    : 'No custom fonts uploaded yet'}
                </p>
                <p className="text-[11px] text-slate-500">
                  {lang === 'id'
                    ? 'Unggah berkas .woff2, .ttf, atau .otf di atas untuk melihat pratinjau dan memakainya di toolbar editor.'
                    : 'Upload a .woff2, .ttf, or .otf file above to preview and select it in editor toolbars.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredFonts.map((font) => {
                  const vPath = font.virtualPath || `/fonts/${font.fileName}`;
                  return (
                    <div
                      key={font.id}
                      data-testid={`font-card-${font.id}`}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {font.familyName}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] font-mono text-indigo-600 dark:text-indigo-400 mt-0.5">
                            <span className="truncate">{vPath}</span>
                            <button
                              type="button"
                              onClick={() => handleCopyPath(font.id, vPath)}
                              className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                            >
                              {copiedId === font.id ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {onSelectFont && (
                            <button
                              type="button"
                              onClick={() => onSelectFont(font.familyName)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                            >
                              {lang === 'id' ? 'Pakai Font' : 'Use Font'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleTrashFont(font)}
                            title={
                              lang === 'id'
                                ? 'Pindahkan font ke Recycle Bin'
                                : 'Move font to Recycle Bin'
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{lang === 'id' ? 'Hapus' : 'Trash'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Live Font Rendered Preview */}
                      <div
                        className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-base text-slate-900 dark:text-slate-100 truncate"
                        style={{ fontFamily: `'${font.familyName}', sans-serif` }}
                      >
                        {previewSampleText || font.familyName}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 font-mono tabular-nums">
                        <span>.{font.format.toUpperCase()}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatStorageBytes(font.sizeBytes)}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          data-testid={`font-storage-${font.id}`}
                          className={
                            font.storageBackend === 'r2'
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : 'text-amber-600 dark:text-amber-400 font-semibold'
                          }
                        >
                          {font.storageBackend === 'r2' ? 'R2' : lang === 'id' ? 'Lokal' : 'Local'}
                        </span>
                        {font.sha256 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>SHA256:{font.sha256.slice(0, 8)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Built-in System Fonts Reference */}
          <div className="space-y-2 pt-2">
            <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400">
              {lang === 'id'
                ? 'Font Bawaan Ruang Kerja VZ Desk (Selalu Aktif)'
                : 'Built-in VZ Desk Workspace Fonts (Always Active)'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {BUILTIN_DESK_FONTS.map((bf) => (
                <div
                  key={bf.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {bf.label}
                    </div>
                    <div
                      className="text-sm text-slate-900 dark:text-white truncate mt-1"
                      style={{ fontFamily: bf.cssFamily }}
                    >
                      {previewSampleText}
                    </div>
                  </div>
                  {onSelectFont && (
                    <button
                      type="button"
                      onClick={() => onSelectFont(bf.id)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                    >
                      {lang === 'id' ? 'Pilih' : 'Select'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
