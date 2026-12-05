import type { AppSidebarToolAction } from '../data/appSidebarTools';
import type {
  DeskDocType,
  EcosystemTab,
  HostContext,
  Language,
  WorkspaceView,
} from '../types/desk';
import { isIsolatedSubdomainMode } from '../utils/subdomainScope';
import { DedicatedAppSidebarContent } from './sidebar/DedicatedAppSidebarContent';
import { HubSidebarContent } from './sidebar/HubSidebarContent';

interface SidebarProps {
  lang: Language;
  hostContext: HostContext;
  activeView: WorkspaceView;
  activeEcosystemTab: EcosystemTab;
  homeFilter: 'all' | 'starred' | DeskDocType;
  counts: Record<'all' | 'starred' | DeskDocType, number>;
  publishedCount: number;
  sharedWithMeCount?: number;
  sharedBucketsCount?: number;
  exportHistoryCount?: number;
  trashCount?: number;
  activeAnfTab?: 'encrypt' | 'decrypt' | 'cloud' | 'keys';
  collapsed?: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectHomeFilter: (filter: 'all' | 'starred' | DeskDocType) => void;
  onSelectView: (view: WorkspaceView) => void;
  onOpenEcosystem: (tab: EcosystemTab) => void;
  onQuickCreate: (type: DeskDocType) => void;
  onOpenNewFilePicker?: () => void;
  onOpenVzFilePicker?: () => void;
  onExitSubdomainMode: () => void;
  onSwitchHost?: (hostname: string) => void;
  onOpenAuthPanel: () => void;
  onOpenCustomFonts?: () => void;
  onOpenBugReport?: () => void;
  onRunAppTool?: (action: AppSidebarToolAction) => void;
  isOwner?: boolean;
}

export function Sidebar({
  lang,
  hostContext,
  activeView,
  activeEcosystemTab,
  homeFilter,
  counts,
  publishedCount,
  sharedWithMeCount = 0,
  sharedBucketsCount = 0,
  exportHistoryCount = 0,
  trashCount = 0,
  activeAnfTab = 'encrypt',
  collapsed = false,
  mobileOpen,
  onCloseMobile,
  onSelectHomeFilter,
  onSelectView,
  onOpenEcosystem,
  onQuickCreate,
  onOpenNewFilePicker,
  onOpenVzFilePicker,
  onExitSubdomainMode,
  onSwitchHost,
  onOpenAuthPanel,
  onOpenCustomFonts,
  onOpenBugReport,
  onRunAppTool,
  isOwner = false,
}: SidebarProps) {
  const isIsolated = isIsolatedSubdomainMode(hostContext);

  const navContent = isIsolated ? (
    <DedicatedAppSidebarContent
      lang={lang}
      hostContext={hostContext}
      activeView={activeView}
      homeFilter={homeFilter}
      scopedFilesCount={
        hostContext.mode === 'app' && hostContext.appType
          ? counts[hostContext.appType] || 0
          : counts.all
      }
      scopedStarredCount={counts.starred}
      scopedSharedCount={sharedWithMeCount}
      scopedTrashCount={trashCount}
      activeAnfTab={activeAnfTab}
      onCloseMobile={onCloseMobile}
      onSelectHomeFilter={onSelectHomeFilter}
      onSelectView={onSelectView}
      onQuickCreate={onQuickCreate}
      onOpenVzFilePicker={onOpenVzFilePicker}
      onExitSubdomainMode={onExitSubdomainMode}
      onSwitchHost={onSwitchHost}
      onOpenAuthPanel={onOpenAuthPanel}
      onOpenBugReport={onOpenBugReport}
      onRunAppTool={onRunAppTool}
    />
  ) : (
    <HubSidebarContent
      lang={lang}
      hostContext={hostContext}
      activeView={activeView}
      activeEcosystemTab={activeEcosystemTab}
      homeFilter={homeFilter}
      counts={counts}
      publishedCount={publishedCount}
      sharedWithMeCount={sharedWithMeCount}
      sharedBucketsCount={sharedBucketsCount}
      exportHistoryCount={exportHistoryCount}
      trashCount={trashCount}
      onCloseMobile={onCloseMobile}
      onSelectHomeFilter={onSelectHomeFilter}
      onSelectView={onSelectView}
      onOpenEcosystem={onOpenEcosystem}
      onQuickCreate={onQuickCreate}
      onOpenNewFilePicker={onOpenNewFilePicker}
      onOpenVzFilePicker={onOpenVzFilePicker}
      onSwitchHost={onSwitchHost}
      onOpenAuthPanel={onOpenAuthPanel}
      onOpenCustomFonts={onOpenCustomFonts}
      onOpenBugReport={onOpenBugReport}
      isOwner={isOwner}
    />
  );

  return (
    <>
      {!collapsed && (
        <aside className="hidden lg:block w-64 shrink-0 h-[100dvh] sticky top-0 no-print">
          {navContent}
        </aside>
      )}

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-[100dvh] pl-safe pb-safe">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
