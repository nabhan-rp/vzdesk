import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileImage,
  Fingerprint,
  Image as ImageIcon,
  Plus,
  Search,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import type { Language, UserCustomFont, WorkspaceAssetItem } from '../types/desk';
import {
  addUserCustomFontFileWithReport,
  BUILTIN_DESK_FONTS,
  loadTrashedUserCustomFonts,
  loadUserCustomFonts,
  MAX_CUSTOM_FONTS_PER_USER,
  trashUserCustomFont,
} from '../utils/customFonts';
import { formatStorageBytes } from '../utils/storageMeter';
import {
  addWorkspaceAssetFile,
  loadTrashedWorkspaceAssets,
  loadWorkspaceAssets,
  MAX_WORKSPACE_ASSETS_PER_USER,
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
  const [searchQuery, setSearchQuery] = useState('');
  const [previewSampleText, setPreviewSampleText] = useState(
    'VZ Desk Ekosistem Serverless — Contoh Tipografi 0123456789'
  );
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'info' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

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
    window.addEventListener('vz:workspace-assets-updated', syncAll);
    window.addEventListener('vz:custom-fonts-updated', syncAll);
    return () => {
      window.removeEventListener('vz:workspace-assets-updated', syncAll);
      window.removeEventListener('vz:custom-fonts-updated', syncAll);
    };
  }, []);

  const handleUploadAsset = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    try {
      const res = await addWorkspaceAssetFile(file);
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div className="flex items-center gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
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
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 p-4">
            <div className="space-y-1">
              <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Fingerprint className="w-4 h-4 text-blue-600" />
                <span>
                  {lang === 'id'
                    ? 'Pustaka Aset Serverless (/assets/$NAMAFILE) — Validasi Magic-Bytes & Deduplikasi SHA-256'
                    : 'Serverless Assets Library (/assets/$FILENAME) — Magic-Byte Validation & SHA-256 Deduplication'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {lang === 'id'
                  ? 'Unggah sekali untuk dipakai ulang di semua dokumen. Jika hash SHA-256 sama, aset otomatis dipakai ulang. Jika nama sama tetapi hash berbeda, otomatis diberi path unik.'
                  : 'Upload once and reuse across all documents. Identical SHA-256 hashes reuse existing assets; same names with different hashes get a unique path.'}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer shrink-0">
              <Upload className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Unggah Gambar Aset' : 'Upload Image Asset'}</span>
              <input
                type="file"
                accept=".png,.jpg,.jpeg,.webp,.avif,.gif,.svg,image/png,image/jpeg,image/webp,image/avif,image/gif,image/svg+xml"
                onChange={handleUploadAsset}
                className="hidden"
                data-testid="upload-workspace-asset-input"
              />
            </label>
          </div>

          {filteredAssets.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-2">
              <FileImage className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {lang === 'id' ? 'Belum ada aset gambar tersimpan' : 'No image assets saved yet'}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {lang === 'id'
                  ? 'Unggah PNG, JPEG, WebP, AVIF, GIF, atau SVG (maks 5 MB). Setiap aset diverifikasi keamanan MIME/magic-bytes dan dapat disisipkan ulang di seluruh 17 aplikasi.'
                  : 'Upload PNG, JPEG, WebP, AVIF, GIF, or SVG (max 5 MB). Every asset is security-verified and reusable across all 17 apps.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredAssets.map((asset) => (
                <div
                  key={asset.id}
                  data-testid={`asset-card-${asset.id}`}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                >
                  <div className="h-36 bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-2 border-b border-slate-100 dark:border-slate-800 overflow-hidden">
                    <img
                      src={asset.dataUrl}
                      alt={asset.fileName}
                      referrerPolicy="no-referrer"
                      className="max-h-full max-w-full object-contain rounded"
                    />
                  </div>
                  <div className="p-3.5 space-y-2.5">
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {asset.fileName}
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
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-mono tabular-nums mt-1">
                        <span>{asset.format.toUpperCase()}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatStorageBytes(asset.sizeBytes)}</span>
                        <span aria-hidden="true">·</span>
                        <span title={`SHA-256: ${asset.sha256}`}>
                          SHA256:{asset.sha256.slice(0, 8)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                      {onSelectAsset ? (
                        <button
                          type="button"
                          onClick={() => onSelectAsset(asset)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{lang === 'id' ? 'Sisipkan Aset' : 'Insert Asset'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleCopyPath(asset.id, asset.virtualPath)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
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
                      <button
                        type="button"
                        onClick={() => handleTrashAsset(asset)}
                        title={
                          lang === 'id'
                            ? 'Pindahkan ke Recycle Bin'
                            : 'Move to Recycle Bin'
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{lang === 'id' ? 'Hapus' : 'Trash'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: CUSTOM FONTS COLLECTION & VIEWER */}
      {subTab === 'fonts' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 p-4">
            <div className="space-y-1">
              <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Type className="w-4 h-4 text-indigo-600" />
                <span>
                  {lang === 'id'
                    ? 'Penjelajah & Pengelola Font Kustom (/fonts/$NAMAFONT)'
                    : 'Custom Font Browser & Manager (/fonts/$FONTNAME)'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {lang === 'id'
                  ? 'Unggah .woff2, .ttf, atau .otf (maks 1,5 MB). Font otomatis muncul di pemilih font seluruh editor (Docs, Sheets, Presentations, Forms, Press, Design) dan penghapusan masuk ke Recycle Bin terlebih dahulu.'
                  : 'Upload .woff2, .ttf, or .otf (max 1.5 MB). Fonts automatically appear in the font selector of all editors and deletions go to Recycle Bin first.'}
              </p>
            </div>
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

                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-mono tabular-nums">
                        <span>.{font.format.toUpperCase()}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatStorageBytes(font.sizeBytes)}</span>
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
