import { FolderOpen, Globe, LayoutGrid, Lock, Plus } from 'lucide-react';
import type { DeskDocType, HostContext, Language, WorkspaceView } from '../types/desk';

interface MobileBottomNavProps {
  lang: Language;
  activeView: WorkspaceView;
  hostContext: HostContext;
  homeFilter: 'all' | 'starred' | DeskDocType;
  publishedCount: number;
  onSelectHome: () => void;
  onSelectSuite: () => void;
  onQuickCreate: (type: DeskDocType) => void;
  onSelectUgc: () => void;
  onSelectVault: () => void;
}

export function MobileBottomNav({
  lang,
  activeView,
  hostContext,
  homeFilter,
  publishedCount,
  onSelectHome,
  onSelectSuite,
  onQuickCreate,
  onSelectUgc,
  onSelectVault,
}: MobileBottomNavProps) {
  // Hide bottom nav inside full-screen editors so the mobile keyboard & canvas have maximum vertical space
  if (activeView === 'editor') return null;

  const targetCreateType: DeskDocType =
    hostContext.mode === 'app' && hostContext.appType
      ? hostContext.appType
      : homeFilter !== 'all' && homeFilter !== 'starred'
      ? homeFilter
      : 'docs';

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#13161C]/95 backdrop-blur-md border-t border-slate-200 dark:border-[#232732] px-2 pt-1.5 pb-safe px-safe flex items-center justify-around no-print shadow-lg"
    >
      <button
        type="button"
        onClick={onSelectHome}
        className={`flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
          activeView === 'home'
            ? 'text-blue-600 dark:text-blue-400 font-semibold'
            : 'text-slate-600 dark:text-slate-400'
        }`}
      >
        <FolderOpen className="w-4 h-4" />
        <span>{lang === 'id' ? 'Berkas' : 'Files'}</span>
      </button>

      <button
        type="button"
        onClick={onSelectSuite}
        className={`flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
          activeView === 'suite'
            ? 'text-blue-600 dark:text-blue-400 font-semibold'
            : 'text-slate-600 dark:text-slate-400'
        }`}
      >
        <LayoutGrid className="w-4 h-4" />
        <span>{lang === 'id' ? '17 Aplikasi' : '17 Apps'}</span>
      </button>

      <button
        type="button"
        onClick={() => onQuickCreate(targetCreateType)}
        aria-label={lang === 'id' ? 'Buat berkas baru' : 'Create new file'}
        className="flex items-center justify-center gap-1 px-3.5 py-2 -mt-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-md shadow-blue-600/25 cursor-pointer"
      >
        <Plus className="w-4 h-4" />
        <span>{lang === 'id' ? 'Buat' : 'New'}</span>
      </button>

      <button
        type="button"
        onClick={onSelectUgc}
        className={`relative flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
          activeView === 'ugc_directory'
            ? 'text-blue-600 dark:text-blue-400 font-semibold'
            : 'text-slate-600 dark:text-slate-400'
        }`}
      >
        <Globe className="w-4 h-4" />
        <span>view.vz.gay</span>
        {publishedCount > 0 && (
          <span className="absolute top-0.5 right-1.5 w-1.5 h-1.5 rounded-full bg-emerald-500" />
        )}
      </button>

      <button
        type="button"
        onClick={onSelectVault}
        className={`flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
          activeView === 'vault'
            ? 'text-blue-600 dark:text-blue-400 font-semibold'
            : 'text-slate-600 dark:text-slate-400'
        }`}
      >
        <Lock className="w-4 h-4" />
        <span>.anf</span>
      </button>
    </nav>
  );
}
