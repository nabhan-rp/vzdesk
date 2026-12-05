import type { HostContext, Language } from '../types/desk';
import {
  getScopedVzFilePickerDescriptor,
  type VzCloudShortcutEnvelope,
} from '../utils/vzFileEcosystem';
import { OfflineIndicator } from './PWAInstallControl';

export interface WorkspaceGlobalOverlaysProps {
  lang: Language;
  hostContext?: HostContext | null;
  vzDragActive: boolean;
  vzShortcutPrompt: VzCloudShortcutEnvelope | null;
  onDismissShortcutPrompt: () => void;
  actionToast: string | null;
}

export function WorkspaceGlobalOverlays({
  lang,
  hostContext,
  vzDragActive,
  vzShortcutPrompt,
  onDismissShortcutPrompt,
  actionToast,
}: WorkspaceGlobalOverlaysProps) {
  const vzPickerDesc = getScopedVzFilePickerDescriptor(hostContext, lang);
  return (
    <>
      <OfflineIndicator lang={lang} />
      {vzDragActive && (
        <div
          data-testid="vz-global-drop-overlay"
          className="no-print fixed inset-0 z-50 bg-sky-950/50 backdrop-blur-[2px] flex items-center justify-center p-6 pointer-events-none"
        >
          <div className="max-w-md w-full rounded-2xl border-2 border-dashed border-sky-400 bg-white dark:bg-[#13161C] p-6 text-center shadow-2xl space-y-2">
            <div className="font-mono text-xs font-semibold text-sky-600 dark:text-sky-400">
              {vzPickerDesc.overlayBadgeText}
            </div>
            <div className="font-display text-base font-bold text-slate-900 dark:text-white">
              {lang === 'id'
                ? 'Lepas Berkas Ekosistem VZ Desk di Sini'
                : 'Drop VZ Desk Ecosystem Files Here'}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'id'
                ? 'Otomatis memverifikasi SHA-256, memulihkan aset tertanam, dan membuka editor yang sesuai.'
                : 'Automatically verifies SHA-256, restores embedded assets, and opens the matching editor.'}
            </p>
          </div>
        </div>
      )}
      {vzShortcutPrompt && (
        <div
          role="dialog"
          data-testid="vz-shortcut-launcher-banner"
          className="no-print fixed bottom-nav-safe lg:bottom-5 left-4 z-50 max-w-md rounded-xl border border-emerald-200 dark:border-emerald-500/40 bg-white dark:bg-[#13161C] p-4 shadow-2xl space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                Pintasan Cloud .vzdesk · {vzShortcutPrompt.subdomain}
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate mt-0.5">
                {vzShortcutPrompt.title}
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissShortcutPrompt}
              aria-label="Close shortcut launcher"
              className="text-slate-400 hover:text-slate-700 dark:hover:text-white text-xs px-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            {lang === 'id'
              ? `Dokumen ini berada di subdomain khusus ${vzShortcutPrompt.subdomain}. Klik tombol di bawah untuk membukanya langsung di browser.`
              : `This cloud shortcut points to dedicated subdomain ${vzShortcutPrompt.subdomain}. Click below to open it directly.`}
          </p>
          <div className="flex items-center gap-2">
            <a
              href={vzShortcutPrompt.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onDismissShortcutPrompt}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
            >
              <span>
                {lang === 'id'
                  ? `Buka di ${vzShortcutPrompt.subdomain}`
                  : `Open on ${vzShortcutPrompt.subdomain}`}
              </span>
            </a>
            {vzShortcutPrompt.publicUrl && (
              <a
                href={vzShortcutPrompt.publicUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B]"
              >
                <span>view.vz.gay</span>
              </a>
            )}
          </div>
        </div>
      )}
      {actionToast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="global-action-toast"
          className={`no-print fixed bottom-nav-safe lg:bottom-5 right-4 z-[60] max-w-md rounded-xl border px-4 py-3 text-xs font-medium shadow-xl ${
            /^(gagal|failed|error|tidak dapat|dibatasi)/i.test(actionToast.trim())
              ? 'border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-[#1E1419] text-rose-800 dark:text-rose-200'
              : /^(pengaturan akses|tersimpan|berhasil)/i.test(actionToast.trim())
                ? 'border-emerald-300 dark:border-emerald-500/50 bg-emerald-600 text-white'
                : 'border-slate-200 dark:border-[#2A3040] bg-slate-900 dark:bg-white text-white dark:text-slate-900'
          }`}
        >
          {actionToast}
        </div>
      )}
    </>
  );
}
