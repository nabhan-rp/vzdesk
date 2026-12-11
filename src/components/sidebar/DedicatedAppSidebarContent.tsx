import {
  ArrowLeft,
  BarChart3,
  BookMarked,
  BookUser,
  Bug,
  Calculator,
  ClipboardList,
  Cloud,
  ExternalLink,
  FileUp,
  FolderOpen,
  Globe,
  HardDrive,
  HelpCircle,
  History,
  Key,
  Layers,
  Lock,
  MessageSquare,
  Plus,
  Presentation,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
  Table2,
  Trash2,
  TrendingUp,
  Type,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import {
  getAppSidebarToolsForService,
  type AppSidebarToolAction,
  type AppSidebarToolItem,
} from '../../data/appSidebarTools';
import { DESK_COPY } from '../../data/i18n';
import { VZ_DESK_SUITE_APPS } from '../../data/suiteApps';
import type {
  DeskDocType,
  HostContext,
  Language,
  WorkspaceView,
} from '../../types/desk';
import {
  getScopedServiceIdentity,
  type IsolatedServiceKey,
} from '../../utils/subdomainScope';
import { getScopedVzFilePickerDescriptor } from '../../utils/vzFileEcosystem';
import { ServiceIcon } from '../ServiceIcon';

export interface DedicatedAppSidebarContentProps {
  lang: Language;
  hostContext: HostContext;
  activeView: WorkspaceView;
  homeFilter: 'all' | 'starred' | DeskDocType;
  scopedFilesCount: number;
  scopedStarredCount: number;
  scopedSharedCount: number;
  scopedTrashCount: number;
  activeAnfTab?: 'encrypt' | 'decrypt' | 'cloud' | 'keys';
  onCloseMobile: () => void;
  onSelectHomeFilter: (filter: 'all' | 'starred' | DeskDocType) => void;
  onSelectView: (view: WorkspaceView) => void;
  onQuickCreate: (type: DeskDocType) => void;
  onOpenVzFilePicker?: () => void;
  onExitSubdomainMode: () => void;
  onSwitchHost?: (hostname: string) => void;
  onOpenAuthPanel: () => void;
  onOpenBugReport?: () => void;
  onRunAppTool?: (action: AppSidebarToolAction) => void;
}

function ToolIcon({ name, className }: { name: AppSidebarToolItem['iconName']; className?: string }) {
  switch (name) {
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'file-up':
      return <FileUp className={className} />;
    case 'folder-open':
      return <FolderOpen className={className} />;
    case 'book-marked':
      return <BookMarked className={className} />;
    case 'type':
      return <Type className={className} />;
    case 'history':
      return <History className={className} />;
    case 'shield':
      return <Shield className={className} />;
    case 'lock':
      return <Lock className={className} />;
    case 'unlock':
      return <Unlock className={className} />;
    case 'cloud':
      return <Cloud className={className} />;
    case 'key':
      return <Key className={className} />;
    case 'help-circle':
      return <HelpCircle className={className} />;
    case 'table-2':
      return <Table2 className={className} />;
    case 'presentation':
      return <Presentation className={className} />;
    case 'clipboard-list':
      return <ClipboardList className={className} />;
    case 'calculator':
      return <Calculator className={className} />;
    case 'trending-up':
      return <TrendingUp className={className} />;
    case 'bar-chart-3':
      return <BarChart3 className={className} />;
    case 'layers':
      return <Layers className={className} />;
    case 'globe':
      return <Globe className={className} />;
    case 'hard-drive':
      return <HardDrive className={className} />;
    case 'users':
      return <Users className={className} />;
    case 'message-square':
      return <MessageSquare className={className} />;
    case 'book-user':
      return <BookUser className={className} />;
  }
}

export function DedicatedAppSidebarContent({
  lang,
  hostContext,
  activeView,
  homeFilter,
  scopedFilesCount,
  scopedStarredCount,
  scopedSharedCount,
  scopedTrashCount,
  activeAnfTab = 'encrypt',
  onCloseMobile,
  onSelectHomeFilter,
  onSelectView,
  onQuickCreate,
  onOpenVzFilePicker,
  onExitSubdomainMode,
  onSwitchHost,
  onOpenAuthPanel,
  onOpenBugReport,
  onRunAppTool,
}: DedicatedAppSidebarContentProps) {
  const t = DESK_COPY[lang];
  const identity = getScopedServiceIdentity(hostContext, lang);
  const vzPickerDesc = getScopedVzFilePickerDescriptor(hostContext, lang);
  const serviceKey: IsolatedServiceKey =
    hostContext.mode === 'app' && hostContext.appType
      ? hostContext.appType
      : hostContext.mode === 'cite'
      ? 'cite'
      : hostContext.mode === 'data'
      ? 'data'
      : 'anf';

  const appSpec =
    hostContext.mode === 'app' && hostContext.appType
      ? VZ_DESK_SUITE_APPS.find((a) => a.docType === hostContext.appType)
      : null;
  const toolGroup = getAppSidebarToolsForService(serviceKey);

  const handlePrimaryBrandClick = () => {
    if (hostContext.mode === 'app' && hostContext.appType) {
      onSelectHomeFilter(hostContext.appType);
    } else if (hostContext.mode === 'anf') {
      onSelectView('vault');
    } else if (hostContext.mode === 'cite') {
      onSelectView('cite');
    } else if (hostContext.mode === 'data') {
      onSelectView('data');
    }
    onCloseMobile();
  };

  const handleToolClick = (tool: AppSidebarToolItem) => {
    if (onRunAppTool) {
      onRunAppTool(tool.action);
    } else {
      if (tool.action.type === 'create_doc') {
        onQuickCreate(tool.action.docType);
      } else if (tool.action.type === 'import_vz' && onOpenVzFilePicker) {
        onOpenVzFilePicker();
      } else if (tool.action.type === 'navigate_host' && onSwitchHost) {
        onSwitchHost(tool.action.host);
      } else if (tool.action.type === 'open_export_history') {
        onSelectView('export_history');
      } else if (tool.action.type === 'open_view') {
        if (tool.action.view === 'starred') {
          onSelectHomeFilter('starred');
        } else {
          onSelectView(tool.action.view);
        }
      }
    }
    onCloseMobile();
  };

  return (
    <div
      data-testid="dedicated-app-sidebar"
      data-service-key={serviceKey}
      className="flex flex-col h-full bg-white dark:bg-[#13161C] border-r border-slate-200 dark:border-[#232732]"
    >
      {/* Dedicated App / Service Brand Header */}
      <div className="min-h-14 pt-safe px-4 flex items-center justify-between border-b border-slate-200 dark:border-[#232732] shrink-0">
        <button
          type="button"
          onClick={handlePrimaryBrandClick}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md cursor-pointer min-w-0"
        >
          <span
            className={`w-8 h-8 rounded-lg ${identity.accentBgClass} text-white flex items-center justify-center shrink-0`}
          >
            {appSpec ? (
              <ServiceIcon name={appSpec.iconName} className="w-4 h-4" />
            ) : serviceKey === 'anf' ? (
              <Lock className="w-4 h-4" />
            ) : serviceKey === 'cite' ? (
              <BookMarked className="w-4 h-4" />
            ) : (
              <HardDrive className="w-4 h-4" />
            )}
          </span>
          <div className="min-w-0">
            <div className="font-display font-bold text-sm tracking-normal text-slate-900 dark:text-white truncate">
              {identity.name}
            </div>
            <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
              {identity.domain}
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Return to Unified Hub (desk.vz.gay) */}
      <div className="px-3 py-2.5 bg-slate-50 dark:bg-[#0E1117] border-b border-slate-200 dark:border-[#232732] space-y-1">
        <button
          type="button"
          data-testid="sidebar-back-to-hub-btn"
          onClick={() => {
            onExitSubdomainMode();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-500/10 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5 truncate">
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t.nav.backToHub}</span>
          </span>
        </button>
        <div className="px-2 flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400">
          <span className="truncate">{hostContext.hostname}</span>
          <span>{lang === 'id' ? 'Ruang Khusus' : 'Focused'}</span>
        </div>
      </div>

      {/* Primary Scoped Create / Action CTA */}
      <div className="p-3 border-b border-slate-200 dark:border-[#232732] space-y-2">
        {hostContext.mode === 'app' && hostContext.appType ? (
          <button
            type="button"
            data-testid="sidebar-new-file-btn"
            onClick={() => {
              onQuickCreate(hostContext.appType!);
              onCloseMobile();
            }}
            className={`w-full py-2 px-3.5 rounded-lg ${identity.accentBgClass} hover:opacity-95 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-opacity cursor-pointer whitespace-nowrap`}
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="truncate">{identity.createLabel}</span>
          </button>
        ) : hostContext.mode === 'anf' ? (
          <button
            type="button"
            data-testid="sidebar-anf-encrypt-primary-btn"
            onClick={() => {
              onRunAppTool?.({ type: 'open_anf_tab', tab: 'encrypt' });
              onCloseMobile();
            }}
            className="w-full py-2 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Lock className="w-4 h-4 shrink-0" />
            <span className="truncate">{identity.createLabel}</span>
          </button>
        ) : hostContext.mode === 'cite' ? (
          <button
            type="button"
            data-testid="sidebar-cite-add-primary-btn"
            onClick={() => {
              onRunAppTool?.({ type: 'open_citations' });
              onCloseMobile();
            }}
            className="w-full py-2 px-3.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <BookMarked className="w-4 h-4 shrink-0" />
            <span className="truncate">{identity.createLabel}</span>
          </button>
        ) : (
          <button
            type="button"
            data-testid="sidebar-data-drive-primary-btn"
            onClick={() => {
              onSelectView('data');
              onCloseMobile();
            }}
            className="w-full py-2 px-3.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <HardDrive className="w-4 h-4 shrink-0" />
            <span className="truncate">{identity.createLabel}</span>
          </button>
        )}

        {onOpenVzFilePicker && (hostContext.mode === 'app' || hostContext.mode === 'cite' || hostContext.mode === 'data') && (
          <button
            type="button"
            data-testid="sidebar-open-vz-file-btn"
            onClick={() => {
              onOpenVzFilePicker();
              onCloseMobile();
            }}
            title={vzPickerDesc.tooltipText}
            className="w-full py-1.5 px-3 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] hover:bg-slate-100 dark:hover:bg-[#1C202B] text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileUp className={`w-3.5 h-3.5 shrink-0 ${identity.accentTextClass}`} />
            <span className="truncate">
              {vzPickerDesc.sidebarPrefix}
              <span className="font-mono">{vzPickerDesc.sidebarPrimaryExt}</span>
              {' / '}
              <span className="font-mono">{vzPickerDesc.sidebarSecondaryExt}</span>
            </span>
          </button>
        )}
      </div>

      {/* Scrollable Isolated Workspace & Contextual App Tools */}
      <nav
        aria-label={`${identity.name} dedicated navigation`}
        className="flex-1 overflow-y-auto px-3 py-4 space-y-5"
      >
        {/* 1. Scoped Workspace Files (ONLY this service — never the other 16 apps!) */}
        <div>
          <p className="px-2.5 mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            {lang === 'id' ? `Ruang Kerja ${identity.name}` : `${identity.name} Workspace`}
          </p>
          <div className="space-y-0.5">
            {hostContext.mode === 'app' && hostContext.appType ? (
              <>
                <button
                  type="button"
                  data-testid="sidebar-scoped-files-btn"
                  onClick={() => {
                    onSelectHomeFilter(hostContext.appType!);
                    onCloseMobile();
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    activeView === 'home' && homeFilter !== 'starred'
                      ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 truncate">
                    <FolderOpen className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {lang === 'id' ? `Berkas ${identity.name}` : `${identity.name} Files`}
                    </span>
                  </span>
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {scopedFilesCount}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="sidebar-scoped-starred-btn"
                  onClick={() => {
                    onSelectHomeFilter('starred');
                    onCloseMobile();
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    activeView === 'home' && homeFilter === 'starred'
                      ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 truncate">
                    <Star className="w-4 h-4 shrink-0" />
                    <span className="truncate">{t.nav.starred}</span>
                  </span>
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {scopedStarredCount}
                  </span>
                </button>
              </>
            ) : hostContext.mode === 'anf' ? (
              <button
                type="button"
                data-testid="sidebar-anf-home-btn"
                onClick={() => {
                  onSelectView('vault');
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  activeView === 'vault'
                    ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {lang === 'id' ? 'Brankas Internal .anf' : 'Internal .anf Vault'}
                  </span>
                </span>
                <span className="font-mono text-[10px]">AES-256</span>
              </button>
            ) : hostContext.mode === 'cite' ? (
              <button
                type="button"
                data-testid="sidebar-cite-home-btn"
                onClick={() => {
                  onSelectView('cite');
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  activeView === 'cite'
                    ? 'bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <BookMarked className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {lang === 'id' ? 'Pustaka Referensi' : 'Reference Library'}
                  </span>
                </span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="sidebar-data-home-btn"
                onClick={() => {
                  onSelectView('data');
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  activeView === 'data'
                    ? 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <HardDrive className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {lang === 'id' ? 'Drive & Aset Ruang Kerja' : 'Drive & Workspace Assets'}
                  </span>
                </span>
              </button>
            )}

            {/* Scoped Shared With Me (preserved per user clarification, strictly filtered per app) */}
            {(hostContext.mode === 'app' || hostContext.mode === 'data') && (
              <button
                type="button"
                data-testid="sidebar-shared-with-me-btn"
                onClick={() => {
                  onSelectView('shared_with_me');
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  activeView === 'shared_with_me'
                    ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <Users className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {lang === 'id' ? 'Dibagikan ke Saya' : 'Shared with Me'}
                  </span>
                </span>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {scopedSharedCount}
                </span>
              </button>
            )}

            {/* Scoped Recycle Bin (preserved per user clarification, strictly filtered per app) */}
            {(hostContext.mode === 'app' || hostContext.mode === 'data') && (
              <button
                type="button"
                data-testid="sidebar-trash-btn"
                onClick={() => {
                  onSelectView('trash');
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  activeView === 'trash'
                    ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {lang === 'id' ? 'Tempat Sampah' : 'Recycle Bin'}
                  </span>
                </span>
                {scopedTrashCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-500/20 font-mono text-[11px] tabular-nums text-rose-700 dark:text-rose-300">
                    {scopedTrashCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        {/* 2. App-Specific Contextual Tools (Replaces the 16 other apps!) */}
        <div data-testid="sidebar-app-specific-tools">
          <p className="px-2.5 mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            {toolGroup.sectionTitle[lang]}
          </p>
          <div className="space-y-1">
            {toolGroup.tools.map((tool) => {
              const isAnfActiveTab =
                hostContext.mode === 'anf' &&
                activeView === 'vault' &&
                tool.action.type === 'open_anf_tab' &&
                tool.action.tab === activeAnfTab;
              return (
                <button
                  key={tool.id}
                  type="button"
                  data-testid={`sidebar-tool-${tool.id}`}
                  onClick={() => handleToolClick(tool)}
                  className={`w-full text-left flex items-start gap-2.5 px-2.5 py-2 rounded-lg transition-colors cursor-pointer ${
                    isAnfActiveTab
                      ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <ToolIcon
                    name={tool.iconName}
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      isAnfActiveTab ? 'text-amber-600 dark:text-amber-400' : identity.accentTextClass
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{tool.label[lang]}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {tool.description[lang]}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Internal ANF vs External vault.vz.gay Distinction Card */}
        {identity.ecosystemNote && (
          <div
            data-testid="anf-internal-distinction-card"
            className="mx-1 p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-800/40 space-y-1"
          >
            <div className="text-[11px] font-semibold text-amber-900 dark:text-amber-200">
              anf.vz.gay vs vault.vz.gay
            </div>
            <p className="text-[11px] leading-relaxed text-amber-800/90 dark:text-amber-300/90">
              {identity.ecosystemNote}
            </p>
          </div>
        )}
      </nav>

      {/* Compact Footer: Manage VZ Account, Bug Report & Account Settings */}
      <div className="p-3 border-t border-slate-200 dark:border-[#232732] space-y-1 text-xs">
        <a
          href="https://myaccount.vz.gay"
          target="_blank"
          rel="noopener noreferrer"
          data-testid="sidebar-myaccount-link"
          className="flex items-center justify-between px-2.5 py-1.5 rounded-md text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-500/10 font-medium transition-colors"
        >
          <span className="truncate">
            {lang === 'id' ? 'Kelola Akun VZ' : 'Manage VZ Account'}
          </span>
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        </a>
        {onOpenBugReport && (
          <button
            type="button"
            onClick={() => {
              onOpenBugReport();
              onCloseMobile();
            }}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer"
          >
            <span className="truncate">
              {lang === 'id' ? 'Laporkan Bug & Bantuan' : 'Report Bug & Support'}
            </span>
            <Bug className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            onOpenAuthPanel();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer"
        >
          <span className="truncate">{t.nav.accountDashboard}</span>
          <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
        </button>
      </div>
    </div>
  );
}
