import { useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BookMarked,
  Bug,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileUp,
  FolderArchive,
  FolderOpen,
  FolderSync,
  Globe,
  HardDrive,
  History,
  Inbox,
  LayoutGrid,
  Link2,
  Lock,
  Mail,
  Plus,
  Scale,
  ShieldCheck,
  Star,
  Trash2,
  Type,
  Users,
  X,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import { VZ_DESK_SUITE_APPS } from '../data/suiteApps';
import type {
  DeskDocType,
  EcosystemTab,
  HostContext,
  Language,
  VzDeskGroupId,
  WorkspaceView,
} from '../types/desk';
import { ServiceIcon } from './ServiceIcon';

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
  isOwner?: boolean;
}

const APP_GROUPS: { id: VzDeskGroupId; shortId: string; shortEn: string }[] = [
  { id: 'documents_publishing', shortId: 'Dokumen & Publikasi', shortEn: 'Docs & Publishing' },
  { id: 'visual_3d', shortId: 'Visual, Diagram & 3D', shortEn: 'Visual & 3D' },
  { id: 'analytics_math', shortId: 'Analitik & Kuantitatif', shortEn: 'Analytics & Math' },
  { id: 'communication', shortId: 'Komunikasi & Tim', shortEn: 'Comms & People' },
];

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
  isOwner = false,
}: SidebarProps) {
  const t = DESK_COPY[lang];
  const [expandedGroups, setExpandedGroups] = useState<Record<VzDeskGroupId, boolean>>({
    documents_publishing: true,
    visual_3d: false,
    analytics_math: false,
    communication: false,
  });

  const isDedicatedApp = hostContext.mode === 'app' && Boolean(hostContext.appType);
  const dedicatedAppMeta = isDedicatedApp ? t.docTypes[hostContext.appType!] : null;

  const handleFilterClick = (filter: 'all' | 'starred' | DeskDocType) => {
    onSelectHomeFilter(filter);
    onCloseMobile();
  };

  const handleViewClick = (view: WorkspaceView) => {
    onSelectView(view);
    onCloseMobile();
  };

  const handleEcoClick = (tab: EcosystemTab) => {
    onOpenEcosystem(tab);
    onCloseMobile();
  };

  const toggleGroup = (gid: VzDeskGroupId) => {
    setExpandedGroups((prev) => ({ ...prev, [gid]: !prev[gid] }));
  };

  const navContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#13161C] border-r border-slate-200 dark:border-[#232732]">
      {/* Brand Header */}
      <div className="min-h-14 pt-safe px-4 flex items-center justify-between border-b border-slate-200 dark:border-[#232732] shrink-0">
        <button
          type="button"
          onClick={() => handleFilterClick(isDedicatedApp ? hostContext.appType! : 'all')}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md cursor-pointer min-w-0"
        >
          <span className="w-7 h-7 rounded-lg bg-blue-600 text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
            VZ
          </span>
          <div className="min-w-0">
            <div className="font-display font-bold text-sm tracking-tight text-slate-900 dark:text-white truncate">
              {dedicatedAppMeta ? dedicatedAppMeta.label : 'VZ Desk'}
            </div>
            <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
              {hostContext.hostname}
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

      {/* Mobile-Only Subdomain Switcher */}
      {onSwitchHost && (
        <div className="sm:hidden px-3 py-2 border-b border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117]">
          <label className="block text-[10px] font-mono text-slate-500 dark:text-slate-400 mb-1">
            {lang === 'id' ? 'Mode Subdomain Aktif' : 'Active Subdomain Mode'}
          </label>
          <select
            aria-label="Mobile subdomain switcher"
            value={hostContext.hostname}
            onChange={(e) => {
              onSwitchHost(e.target.value);
              onCloseMobile();
            }}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] font-mono text-xs text-slate-800 dark:text-slate-200"
          >
            <option value="desk.vz.gay">desk.vz.gay (Hub)</option>
            <option value="data.vz.gay">data.vz.gay — VZ Data (Drive Ruang Kerja)</option>
            <option value="cite.vz.gay">cite.vz.gay — VZ Cite (Referensi & Mendeley)</option>
            {VZ_DESK_SUITE_APPS.map((app) => (
              <option key={app.id} value={app.domain}>
                {app.domain} — {app.name[lang]}
              </option>
            ))}
            <option value="view.vz.gay">view.vz.gay (Publikasi SEO)</option>
            <option value="pub.vz.gay">pub.vz.gay (Alias Publikasi)</option>
          </select>
        </div>
      )}

      {/* Dedicated Subdomain Focus Banner */}
      {isDedicatedApp && (
        <div className="px-3 py-2.5 bg-blue-50/70 dark:bg-blue-500/10 border-b border-blue-200/70 dark:border-blue-500/20 space-y-1.5">
          <div className="text-[11px] font-mono text-blue-700 dark:text-blue-300">
            {t.nav.hostModeLabel}: {hostContext.hostname}
          </div>
          <button
            type="button"
            onClick={() => {
              onExitSubdomainMode();
              onCloseMobile();
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t.nav.backToHub}</span>
          </button>
        </div>
      )}

      {/* Primary Create & Open .vz* Actions */}
      <div className="p-3 border-b border-slate-200 dark:border-[#232732] space-y-2">
        <button
          type="button"
          data-testid="sidebar-new-file-btn"
          onClick={() => {
            if (isDedicatedApp && hostContext.appType) {
              onQuickCreate(hostContext.appType);
            } else if (onOpenNewFilePicker) {
              onOpenNewFilePicker();
            } else {
              onQuickCreate('docs');
            }
            onCloseMobile();
          }}
          className="w-full py-2 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span className="truncate">
            {dedicatedAppMeta
              ? lang === 'id'
                ? `Buat ${dedicatedAppMeta.label}`
                : `New ${dedicatedAppMeta.label}`
              : t.nav.newFile}
          </span>
        </button>

        {onOpenVzFilePicker && (
          <button
            type="button"
            data-testid="sidebar-open-vz-file-btn"
            onClick={() => {
              onOpenVzFilePicker();
              onCloseMobile();
            }}
            title={
              lang === 'id'
                ? 'Buka berkas lokal .vzdoc, .vzsheet, .vzslide, .vzdesk, atau .vzdoc.json'
                : 'Open local .vzdoc, .vzsheet, .vzslide, .vzdesk, or .vzdoc.json files'
            }
            className="w-full py-1.5 px-3 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] hover:bg-slate-100 dark:hover:bg-[#1C202B] text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileUp className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
            <span className="truncate">
              {lang === 'id' ? 'Buka Berkas ' : 'Open '}
              <span className="font-mono">.vz*</span>
              <span className="text-slate-400 dark:text-slate-500"> / </span>
              <span className="font-mono">.vzdesk</span>
            </span>
          </button>
        )}
      </div>

      {/* Scrollable Navigation Sections */}
      <nav aria-label="VZ Desk workspace navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        <div>
          <p className="px-2.5 mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.nav.workspace}
          </p>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => handleFilterClick('all')}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                activeView === 'home' && homeFilter === 'all'
                  ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 truncate">
                <FolderOpen className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.nav.allFiles}</span>
              </span>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {counts.all}
              </span>
            </button>

            <button
              type="button"
              data-testid="sidebar-data-drive-btn"
              onClick={() => handleViewClick('data')}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                activeView === 'data'
                  ? 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 truncate">
                <HardDrive className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400" />
                <span className="truncate">VZ Data</span>
              </span>
              <span className="font-mono text-[10px] text-sky-600 dark:text-sky-400">
                data.vz.gay
              </span>
            </button>

            <button
              type="button"
              data-testid="sidebar-metrics-dashboard-btn"
              onClick={() => handleViewClick('metrics_dashboard')}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                activeView === 'metrics_dashboard'
                  ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 truncate">
                <BarChart3 className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <span className="truncate">
                  {lang === 'id' ? 'Dasbor Analitik' : 'Analytics Dashboard'}
                </span>
              </span>
              <span className="font-mono text-[10px] text-blue-600 dark:text-blue-400">
                Grid
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleFilterClick('starred')}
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
                {counts.starred}
              </span>
            </button>

            <button
              type="button"
              data-testid="sidebar-shared-with-me-btn"
              onClick={() => handleViewClick('shared_with_me')}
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
                {sharedWithMeCount}
              </span>
            </button>

            <button
              type="button"
              data-testid="sidebar-shared-buckets-btn"
              onClick={() => handleViewClick('shared_buckets')}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                activeView === 'shared_buckets'
                  ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 truncate">
                <FolderSync className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {lang === 'id' ? 'Ember Bersama' : 'Shared Buckets'}
                </span>
              </span>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {sharedBucketsCount}
              </span>
            </button>

            <button
              type="button"
              data-testid="sidebar-export-history-btn"
              onClick={() => handleViewClick('export_history')}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                activeView === 'export_history'
                  ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 truncate">
                <History className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {lang === 'id' ? 'Riwayat Ekspor & Log' : 'Export & Log History'}
                </span>
              </span>
              {exportHistoryCount > 0 && (
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {exportHistoryCount}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid="sidebar-trash-btn"
              onClick={() => handleViewClick('trash')}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                activeView === 'trash'
                  ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 truncate">
                <Trash2 className="w-4 h-4 shrink-0" />
                <span className="truncate">Recycle Bin</span>
              </span>
              {trashCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-500/20 font-mono text-[11px] tabular-nums text-rose-700 dark:text-rose-300">
                  {trashCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* All 17 VZ Desk Apps grouped cleanly */}
        <div>
          <p className="px-2.5 mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.nav.editorsGroup}
          </p>
          <div className="space-y-1.5">
            {APP_GROUPS.map((grp) => {
              const apps = VZ_DESK_SUITE_APPS.filter((a) => a.group === grp.id);
              const isOpen =
                expandedGroups[grp.id] ||
                apps.some((a) => homeFilter === a.docType || hostContext.appType === a.docType);
              return (
                <div key={grp.id}>
                  <button
                    type="button"
                    onClick={() => toggleGroup(grp.id)}
                    title={
                      grp.id === 'communication'
                        ? lang === 'id'
                          ? 'Komunikasi & Tim dilindungi enkripsi tambahan at-rest AES-256-GCM (VZ Chat, VZ Groups, VZ Contacts)'
                          : 'Communication & Team apps are protected with additional AES-256-GCM at-rest encryption'
                        : undefined
                    }
                    className="w-full flex items-center justify-between px-2 py-1.5 rounded-md text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      {isOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">{lang === 'id' ? grp.shortId : grp.shortEn}</span>
                      {grp.id === 'communication' && (
                        <span
                          data-testid="sidebar-comm-encryption-badge"
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono text-[9px] font-semibold shrink-0"
                        >
                          <Lock className="w-2.5 h-2.5" />
                          <span>AES-256</span>
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums">{apps.length}</span>
                  </button>

                  {isOpen && (
                    <div className="mt-0.5 pl-2 space-y-0.5">
                      {grp.id === 'communication' && (
                        <div className="mx-1.5 mb-1 px-2 py-1.5 rounded-md bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/40 text-[10px] text-emerald-800 dark:text-emerald-300 leading-snug">
                          {lang === 'id'
                            ? '🔒 Terenkripsi Tambahan (AES-256-GCM At-Rest): Pesan VZ Chat, VZ Groups, dan VZ Contacts dienkripsi di penyimpanan.'
                            : '🔒 Additional Encryption (AES-256-GCM At-Rest): VZ Chat, VZ Groups, and VZ Contacts payloads are encrypted at rest.'}
                        </div>
                      )}
                      {apps.map((app) => {
                        const isSelected = activeView === 'home' && homeFilter === app.docType;
                        return (
                          <button
                            key={app.id}
                            type="button"
                            onClick={() => handleFilterClick(app.docType)}
                            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400'
                                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2 truncate">
                              <ServiceIcon name={app.iconName} className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{app.name[lang]}</span>
                            </span>
                            <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                              {counts[app.docType] || 0}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Galbay SSO Sync (VZ Links, VZ Files, VZ Mail) */}
        <div>
          <p className="px-2.5 mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.nav.ecosystemSyncGroup}
          </p>
          <div className="space-y-0.5">
            {(
              [
                { id: 'links', label: t.nav.syncLinks, icon: Link2 },
                { id: 'files', label: t.nav.syncFiles, icon: FolderArchive },
                { id: 'mail', label: t.nav.syncMail, icon: Mail },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = activeView === 'ecosystem' && activeEcosystemTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleEcoClick(id)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Publishing, Tools & Edge Infrastructure */}
        <div>
          <p className="px-2.5 mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.nav.ecosystemGroup}
          </p>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => handleViewClick('ugc_directory')}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                activeView === 'ugc_directory'
                  ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Globe className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.nav.ugcDirectory}</span>
              </span>
              <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                {publishedCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleViewClick('suite')}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                activeView === 'suite'
                  ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.nav.suiteHub}</span>
              </span>
              <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                17
              </span>
            </button>

            <button
              type="button"
              data-testid="sidebar-cite-btn"
              onClick={() => handleViewClick('cite')}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                activeView === 'cite'
                  ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <BookMarked className="w-3.5 h-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                <span className="truncate">VZ Cite</span>
              </span>
              <span className="font-mono text-[10px] text-indigo-600 dark:text-indigo-400">
                cite.vz.gay
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleViewClick('vault')}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                activeView === 'vault'
                  ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.nav.anfVault}</span>
              </span>
              <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                .anf
              </span>
            </button>

            {onOpenCustomFonts && (
              <button
                type="button"
                data-testid="sidebar-custom-fonts-btn"
                onClick={() => {
                  onOpenCustomFonts();
                  onCloseMobile();
                }}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <Type className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {lang === 'id' ? 'Folder Font Kustom' : 'Custom Fonts'}
                  </span>
                </span>
                <span className="font-mono text-[10px] text-slate-400">.ttf/.woff2</span>
              </button>
            )}

            {onOpenBugReport && (
              <button
                type="button"
                data-testid="sidebar-bug-report-btn"
                onClick={() => {
                  onOpenBugReport();
                  onCloseMobile();
                }}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <Bug className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span className="truncate">
                    {lang === 'id' ? 'Laporkan Bug & Bantuan' : 'Report Bug & Support'}
                  </span>
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleViewClick('legal')}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                activeView === 'legal'
                  ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Scale className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.nav.legalCenter}</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleViewClick('changelog')}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                activeView === 'changelog'
                  ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <History className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.nav.changelog}</span>
              </span>
            </button>

            {isOwner && (
              <button
                type="button"
                data-testid="sidebar-moderation-btn"
                onClick={() => handleViewClick('moderation')}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  activeView === 'moderation'
                    ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                }`}
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <Inbox className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span className="truncate">
                    {lang === 'id' ? 'Moderasi & Bug' : 'Moderation & Bugs'}
                  </span>
                </span>
                <span className="font-mono text-[10px] text-blue-600 dark:text-blue-400">
                  Owner
                </span>
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* Bottom Portal & SSO Account Panel */}
      <div className="p-3 border-t border-slate-200 dark:border-[#232732] space-y-1 text-xs">
        <a
          href="https://vz.gay"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between px-2.5 py-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors"
        >
          <span>{t.nav.backToPortal}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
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
          <aside className="relative z-10 w-72 max-w-[85vw] h-[100dvh] pl-safe pb-safe">{navContent}</aside>
        </div>
      )}
    </>
  );
}
