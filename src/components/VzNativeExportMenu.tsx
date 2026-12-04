import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  Download,
  ExternalLink,
  FileArchive,
  FolderArchive,
  Link2,
  Loader2,
} from 'lucide-react';
import type { DeskDocument, Language } from '../types/desk';
import { downloadBinaryFile } from '../utils/download';
import { buildAllGroupsZipArchive } from '../utils/commChannelAccess';
import {
  buildDedicatedSubdomainDocUrl,
  downloadDeskCloudShortcut,
  downloadDeskNativePackage,
  getVzFileFormatForDoc,
  VZ_SHORTCUT_EXTENSION,
} from '../utils/vzFileEcosystem';

interface VzNativeExportMenuProps {
  doc: DeskDocument;
  lang: Language;
  onNotify?: (message: string) => void;
  compact?: boolean;
}

interface PopoverCoords {
  top: number;
  left: number;
  width: number;
}

/**
 * Reusable 2-mode VZ Desk Native Format Export control for all 17 editors (plus VZ Cite library files):
 * 1) Full Offline ZIP v2 Package (.vzdoc, .vzcite, .vzsheet, .vzslide, .vzchat, .vzgroup, .vzcontact, ...)
 * 2) Lightweight Cloud Shortcut (.vzdesk -> dedicated https://<app>.vz.gay/?doc=...)
 *
 * Rendered through a React Portal to document.body with fixed viewport positioning so
 * sticky/scrollable TopBar headers NEVER vertically clip the menu on any of the 17 apps.
 */
export function VzNativeExportMenu({
  doc,
  lang,
  onNotify,
  compact = true,
}: VzNativeExportMenuProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const portalMenuRef = useRef<HTMLDivElement | null>(null);

  const fmt = getVzFileFormatForDoc(doc);
  const { subdomain } = buildDedicatedSubdomainDocUrl(doc);
  const isId = lang === 'id';
  const groupCount = doc.type === 'groups' ? doc.groupsData?.groups?.length ?? 0 : 0;

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const menuWidth = Math.min(304, window.innerWidth - 24);
    const preferredLeft = rect.right - menuWidth;
    const clampedLeft = Math.max(12, Math.min(preferredLeft, window.innerWidth - menuWidth - 12));
    const estimatedHeight = groupCount > 0 ? 276 : 210;
    const fitsBelow = rect.bottom + 8 + estimatedHeight <= window.innerHeight - 12;
    const top = fitsBelow
      ? rect.bottom + 6
      : Math.max(12, rect.top - estimatedHeight - 6);
    setCoords({ top, left: clampedLeft, width: menuWidth });
  }, [groupCount]);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        portalMenuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const handleReposition = () => updatePosition();

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, updatePosition]);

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

  const handleDownloadAllGroupsZip = async () => {
    const groups = doc.groupsData?.groups || [];
    if (groups.length === 0) return;
    setBusy(true);
    try {
      const archive = await buildAllGroupsZipArchive(doc, groups);
      downloadBinaryFile(archive.fileName, archive.bytes, 'application/zip');
      setOpen(false);
      onNotify?.(
        isId
          ? `Arsip ${archive.fileName} diunduh (${archive.groupFileNames.length} berkas .vzgroup terpisah).`
          : `Downloaded ${archive.fileName} (${archive.groupFileNames.length} separate .vzgroup files).`
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : isId
          ? 'Gagal mengemas arsip ZIP grup.'
          : 'Failed to pack groups ZIP archive.'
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

  const menuPortal =
    open && coords && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={portalMenuRef}
            role="menu"
            data-testid="vz-native-export-menu"
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
            }}
            className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] shadow-2xl z-[120] p-1.5 space-y-1 max-h-[calc(100dvh-24px)] overflow-y-auto"
          >
            <div className="px-2.5 py-1.5 border-b border-slate-100 dark:border-[#1F2430]">
              <div className="text-[11px] font-semibold text-slate-900 dark:text-white">
                {doc.type === 'chat'
                  ? isId
                    ? 'Ekspor Arsip Obrolan VZ Chat'
                    : 'Export VZ Chat Archive'
                  : isId
                  ? 'Ekosistem Berkas Asli VZ Desk'
                  : 'VZ Desk Native File Ecosystem'}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                {doc.type === 'chat'
                  ? isId
                    ? 'Simpan salinan offline seluruh kanal room atau pintasan tautan.'
                    : 'Save an offline copy of room channels or a cloud shortcut.'
                  : isId
                  ? 'Pilih salinan offline utuh atau pintasan tautan cloud.'
                  : 'Choose a full offline package or a lightweight cloud shortcut.'}
              </div>
            </div>

            {doc.type === 'groups' && groupCount > 0 && (
              <button
                type="button"
                role="menuitem"
                data-testid="vz-native-export-groups-zip-btn"
                disabled={busy}
                onClick={() => void handleDownloadAllGroupsZip()}
                className="w-full text-left flex items-start gap-2.5 px-2.5 py-2 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition-colors cursor-pointer disabled:opacity-60"
              >
                <div className="w-7 h-7 rounded-md bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0 mt-0.5">
                  <FolderArchive className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {isId ? 'Unduh Semua Grup (.zip)' : 'Download All Groups (.zip)'}
                    </span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-semibold tabular-nums">
                      {groupCount} × .vzgroup
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                    {isId
                      ? 'Mengemas arsip .zip berisi 1 berkas .vzgroup terpisah untuk setiap grup. (Unduh satuan tersedia di tiap kartu grup.)'
                      : 'Packs a .zip archive containing 1 separate .vzgroup file per group. (Single-group export is on each group card.)'}
                  </p>
                </div>
              </button>
            )}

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
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    {doc.type === 'chat'
                      ? isId
                        ? 'Ekspor Arsip Room'
                        : 'Export Room Archive'
                      : doc.type === 'groups'
                      ? isId
                        ? 'Unduh Koleksi Gabungan'
                        : 'Download Combined Bundle'
                      : isId
                      ? 'Unduh Offline Penuh'
                      : 'Download Full Offline'}
                  </span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 font-semibold">
                    {fmt.extension}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                  {doc.type === 'chat'
                    ? isId
                      ? 'Kontainer ZIP v2 mandiri berisi seluruh kanal obrolan, pesan, dan checksum SHA-256.'
                      : 'Self-contained ZIP v2 archive with all visible channels, messages & SHA-256.'
                    : isId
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
                <div className="flex items-center gap-1.5 flex-wrap">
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
          </div>,
          document.body
        )
      : null;

  return (
    <div className="relative shrink-0">
      <button
        ref={triggerRef}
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
          <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600 dark:text-sky-400 shrink-0" />
        ) : (
          <Download className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
        )}
        <span className={compact ? 'hidden sm:inline font-mono text-[11px]' : 'font-mono text-[11px]'}>
          {fmt.extension}
        </span>
        <ChevronDown
          className={`w-3 h-3 text-slate-400 transition-transform shrink-0 ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {menuPortal}
    </div>
  );
}
