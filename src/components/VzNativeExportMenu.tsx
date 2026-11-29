import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, ExternalLink, FileArchive, Link2, Loader2 } from 'lucide-react';
import type { DeskDocument, Language } from '../types/desk';
import {
  buildDedicatedSubdomainDocUrl,
  downloadDeskCloudShortcut,
  downloadDeskNativePackage,
  getVzFileFormat,
  VZ_SHORTCUT_EXTENSION,
} from '../utils/vzFileEcosystem';

interface VzNativeExportMenuProps {
  doc: DeskDocument;
  lang: Language;
  onNotify?: (message: string) => void;
  compact?: boolean;
}

/**
 * Reusable 2-mode VZ Desk Native Format Export control for all 17 editors:
 * 1) Full Offline ZIP v2 Package (.vzdoc, .vzsheet, .vzslide, .vzdiary, ...)
 * 2) Lightweight Cloud Shortcut (.vzdesk -> dedicated https://<app>.vz.gay/?doc=...)
 */
export function VzNativeExportMenu({
  doc,
  lang,
  onNotify,
  compact = true,
}: VzNativeExportMenuProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const fmt = getVzFileFormat(doc.type);
  const { subdomain } = buildDedicatedSubdomainDocUrl(doc);
  const isId = lang === 'id';

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleDownloadFullPackage = async () => {
    setBusy(true);
    try {
      const res = await downloadDeskNativePackage(doc);
      setOpen(false);
      onNotify?.(
        isId
          ? `Berkas offline ${res.fileName} berhasil diunduh (${(res.byteSize / 1024).toFixed(1)} KB${
              res.embeddedAssetCount > 0 ? ` · ${res.embeddedAssetCount} aset tertanam` : ''
            }).`
          : `Downloaded offline package ${res.fileName} (${(res.byteSize / 1024).toFixed(1)} KB${
              res.embeddedAssetCount > 0 ? ` · ${res.embeddedAssetCount} embedded assets` : ''
            }).`
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : isId
          ? 'Gagal mengemas berkas format asli VZ Desk.'
          : 'Failed to pack native VZ Desk file.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadCloudShortcut = () => {
    const res = downloadDeskCloudShortcut(doc);
    setOpen(false);
    onNotify?.(
      isId
        ? `Pintasan cloud ${res.fileName} diunduh (mengarah ke ${res.subdomain}).`
        : `Downloaded cloud shortcut ${res.fileName} (points to ${res.subdomain}).`
    );
  };

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        data-testid="vz-native-export-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        disabled={busy}
        title={
          isId
            ? `Unduh format asli VZ Desk (${fmt.extension} offline atau ${VZ_SHORTCUT_EXTENSION} pintasan cloud)`
            : `Download native VZ Desk format (${fmt.extension} offline or ${VZ_SHORTCUT_EXTENSION} cloud shortcut)`
        }
        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
      >
        {busy ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600 dark:text-sky-400" />
        ) : (
          <Download className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
        )}
        <span className={compact ? 'hidden sm:inline font-mono text-[11px]' : 'font-mono text-[11px]'}>
          {fmt.extension}
        </span>
        <ChevronDown
          className={`w-3 h-3 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="menu"
          data-testid="vz-native-export-menu"
          className="absolute right-0 mt-1.5 w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] shadow-xl z-50 p-1.5 space-y-1"
        >
          <div className="px-2.5 py-1.5 border-b border-slate-100 dark:border-[#1F2430]">
            <div className="text-[11px] font-semibold text-slate-900 dark:text-white">
              {isId ? 'Ekosistem Berkas Asli VZ Desk' : 'VZ Desk Native File Ecosystem'}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">
              {isId
                ? 'Pilih salinan offline utuh atau pintasan tautan cloud.'
                : 'Choose a full offline package or a lightweight cloud shortcut.'}
            </div>
          </div>

          <button
            type="button"
            role="menuitem"
            data-testid="vz-native-export-full-btn"
            disabled={busy}
            onClick={() => void handleDownloadFullPackage()}
            className="w-full text-left flex items-start gap-2.5 px-2.5 py-2 rounded-lg hover:bg-sky-50 dark:hover:bg-sky-500/10 transition-colors cursor-pointer disabled:opacity-60"
          >
            <div className="w-7 h-7 rounded-md bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0 mt-0.5">
              <FileArchive className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  {isId ? 'Unduh Offline Penuh' : 'Download Full Offline'}
                </span>
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 font-semibold">
                  {fmt.extension}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                {isId
                  ? 'Kontainer ZIP v2 mandiri berisi dokumen, pengaturan, aset gambar, dan checksum SHA-256.'
                  : 'Self-contained ZIP v2 container with full content, settings, embedded assets & SHA-256.'}
              </p>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            data-testid="vz-native-export-shortcut-btn"
            onClick={handleDownloadCloudShortcut}
            className="w-full text-left flex items-start gap-2.5 px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer"
          >
            <div className="w-7 h-7 rounded-md bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
              <Link2 className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  {isId ? 'Unduh Pintasan Cloud' : 'Download Cloud Shortcut'}
                </span>
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-semibold">
                  {VZ_SHORTCUT_EXTENSION}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                {isId
                  ? `Tautan ringan seperti .gdoc yang langsung membuka subdomain khusus `
                  : `Lightweight .gdoc-style pointer opening dedicated subdomain `}
                <span className="font-mono text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-0.5">
                  {subdomain}
                  <ExternalLink className="w-2.5 h-2.5 inline" />
                </span>
                .
              </p>
            </div>
          </button>
        </div>
      )}
    </div>
  );
}
