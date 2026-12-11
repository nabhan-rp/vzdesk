import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BrainCircuit,
  ChevronRight,
  Cloud,
  CloudOff,
  ExternalLink,
  FileUp,
  Globe,
  HelpCircle,
  History,
  Keyboard,
  Lock,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  MoreVertical,
  PanelLeftClose,
  PanelLeftOpen,
  Redo2,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sun,
  Undo2,
  Users,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type { RealtimeStatus } from '../hooks/useRealtimeRoom';
import type {
  AuthUser,
  CollaboratorPresence,
  DeskDocument,
  HostContext,
  Language,
  ThemeMode,
  WorkspaceView,
} from '../types/desk';
import {
  ALL_DESK_DOC_TYPES,
  ANF_SUBDOMAIN_HOST,
  APP_SUBDOMAIN_MAP,
  CITE_SUBDOMAIN_HOST,
  DATA_SUBDOMAIN_HOST,
  DESK_HUB_HOST,
  UGC_ALIAS_HOST,
  UGC_CANONICAL_HOST,
} from '../utils/hybridRouter';
import { computeSyncQueueStatus } from '../utils/ownershipAndTags';
import {
  deduplicateCollaborators,
  formatCollaboratorLocation,
  formatCollaboratorRoleLabel,
  resolvePresenceIdentityKey,
} from '../utils/presenceDedupe';
import { PWAInstallButton } from './PWAInstallControl';
import { getScopedVzFilePickerDescriptor } from '../utils/vzFileEcosystem';
import { VzNativeExportMenu } from './VzNativeExportMenu';

interface TopBarProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  hostContext: HostContext;
  onSwitchHost: (hostname: string) => void;
  activeView: WorkspaceView;
  activeDoc: DeskDocument | null;
  onBackHome: () => void;
  onTitleChange: (title: string) => void;
  saveState: 'saved' | 'saving';
  isOffline?: boolean;
  hasLocalDraft?: boolean;
  queuedSyncCount?: number;
  onRetrySync?: () => void;
  snapshotSavedFlash: boolean;
  realtimeStatus: RealtimeStatus;
  collaborators: CollaboratorPresence[];
  user: AuthUser | null;
  isSignedIn: boolean;
  aiOpen: boolean;
  onToggleAi: () => void;
  activityOpen: boolean;
  onToggleActivity: () => void;
  activityShortcutHint?: string;
  shortcutsHint?: string;
  onOpenShortcuts: () => void;
  onOpenVzFilePicker?: () => void;
  onOpenVault: () => void;
  onOpenShare: () => void;
  onOpenAuth: () => void;
  onOpenMobileMenu: () => void;
  sidebarCollapsed?: boolean;
  onToggleSidebarCollapse?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  canvasZoom?: number;
  onChangeCanvasZoom?: (zoom: number) => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onOpenHelpGuide?: () => void;
  onNotify?: (msg: string) => void;
}

export function TopBar({
  lang,
  onChangeLang,
  theme,
  onChangeTheme,
  hostContext,
  onSwitchHost,
  activeView,
  activeDoc,
  onBackHome,
  onTitleChange,
  saveState,
  isOffline = false,
  hasLocalDraft = false,
  queuedSyncCount = 0,
  onRetrySync,
  snapshotSavedFlash,
  realtimeStatus,
  collaborators,
  user,
  isSignedIn,
  aiOpen,
  onToggleAi,
  activityOpen,
  onToggleActivity,
  activityShortcutHint,
  shortcutsHint,
  onOpenShortcuts,
  onOpenVzFilePicker,
  onOpenVault,
  onOpenShare,
  onOpenAuth,
  onOpenMobileMenu,
  sidebarCollapsed = false,
  onToggleSidebarCollapse,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  canvasZoom = 100,
  onChangeCanvasZoom,
  isFullscreen = false,
  onToggleFullscreen,
  onOpenHelpGuide,
  onNotify,
}: TopBarProps) {
  const t = DESK_COPY[lang];
  const vzPickerDesc = getScopedVzFilePickerDescriptor(hostContext, lang);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [presencePopoverOpen, setPresencePopoverOpen] = useState(false);
  const presenceContainerRef = useRef<HTMLDivElement | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const accountMenuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.picture]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (
        accountMenuContainerRef.current &&
        !accountMenuContainerRef.current.contains(event.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [accountMenuOpen]);
  const [titleDraft, setTitleDraft] = useState(activeDoc?.title ?? '');
  const titleDraftRef = useRef(titleDraft);
  const isTitleFocusedRef = useRef(false);
  const skipNextBlurCommitRef = useRef(false);
  const activeDocIdRef = useRef(activeDoc?.id ?? '');
  const activeDocTitleRef = useRef(activeDoc?.title ?? '');
  const onTitleChangeRef = useRef(onTitleChange);

  titleDraftRef.current = titleDraft;
  activeDocTitleRef.current = activeDoc?.title ?? '';
  onTitleChangeRef.current = onTitleChange;

  useEffect(() => {
    const nextId = activeDoc?.id ?? '';
    const nextTitle = activeDoc?.title ?? '';
    if (nextId !== activeDocIdRef.current) {
      activeDocIdRef.current = nextId;
      isTitleFocusedRef.current = false;
      skipNextBlurCommitRef.current = false;
      setTitleDraft(nextTitle);
      titleDraftRef.current = nextTitle;
      return;
    }
    if (!isTitleFocusedRef.current) {
      setTitleDraft(nextTitle);
      titleDraftRef.current = nextTitle;
    }
  }, [activeDoc?.id, activeDoc?.title]);

  const commitTitleDraft = () => {
    const currentTitle = activeDocTitleRef.current;
    const trimmed = titleDraftRef.current.trim();
    if (!trimmed) {
      setTitleDraft(currentTitle);
      titleDraftRef.current = currentTitle;
      return;
    }
    if (trimmed !== currentTitle) {
      setTitleDraft(trimmed);
      titleDraftRef.current = trimmed;
      onTitleChangeRef.current(trimmed);
    } else if (titleDraftRef.current !== currentTitle) {
      setTitleDraft(currentTitle);
      titleDraftRef.current = currentTitle;
    }
  };

  useEffect(() => {
    return () => {
      if (isTitleFocusedRef.current && !skipNextBlurCommitRef.current) {
        const trimmed = titleDraftRef.current.trim();
        if (trimmed && trimmed !== activeDocTitleRef.current) {
          onTitleChangeRef.current(trimmed);
        }
      }
    };
  }, []);

  const uniqueCollaborators = useMemo(
    () => deduplicateCollaborators(collaborators, user, activeDoc),
    [collaborators, user, activeDoc]
  );

  const selfIdentityKey = useMemo(
    () =>
      user
        ? resolvePresenceIdentityKey({
            sub: user.sub || user.id,
            email: user.email,
            name: user.name || user.email || '',
            clientId: 'self',
          })
        : null,
    [user]
  );

  useEffect(() => {
    if (!presencePopoverOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        presenceContainerRef.current &&
        !presenceContainerRef.current.contains(e.target as Node)
      ) {
        setPresencePopoverOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresencePopoverOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [presencePopoverOpen]);

  const isDark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const toggleTheme = () => {
    onChangeTheme(isDark ? 'light' : 'dark');
  };

  const scopedAppLabel =
    hostContext.mode === 'app' && hostContext.appType
      ? t.docTypes[hostContext.appType]?.label
      : null;

  const viewLabel =
    activeView === 'suite'
      ? t.nav.suiteHub
      : activeView === 'ecosystem'
      ? t.nav.ecosystemSyncGroup
      : activeView === 'ugc_directory'
      ? t.nav.ugcDirectory
      : activeView === 'legal'
      ? t.nav.legalCenter
      : activeView === 'changelog'
      ? t.nav.changelog
      : activeView === 'vault'
      ? hostContext.mode === 'anf'
        ? 'VZ ANF (anf.vz.gay)'
        : t.nav.anfVault
      : activeView === 'cite'
      ? 'VZ Cite (cite.vz.gay)'
      : activeView === 'data'
      ? 'VZ Data (data.vz.gay)'
      : activeView === 'metrics_dashboard'
      ? lang === 'id'
        ? 'Dasbor Analitik VZ Metrics'
        : 'VZ Metrics Analytics Dashboard'
      : activeView === 'export_history'
      ? lang === 'id'
        ? 'Riwayat Ekspor & Log'
        : 'Export & Log History'
      : activeView === 'moderation'
      ? t.nav.abuseInbox
      : activeView === 'trash'
      ? scopedAppLabel
        ? lang === 'id'
          ? `Tempat Sampah ${scopedAppLabel}`
          : `${scopedAppLabel} Recycle Bin`
        : lang === 'id'
        ? 'Tempat Sampah'
        : 'Recycle Bin'
      : activeView === 'shared_with_me'
      ? scopedAppLabel
        ? lang === 'id'
          ? `${scopedAppLabel} Dibagikan ke Saya`
          : `${scopedAppLabel} Shared with Me`
        : lang === 'id'
        ? 'Dibagikan kepada Saya'
        : 'Shared with Me'
      : activeView === 'shared_buckets'
      ? lang === 'id'
        ? 'Ember Bersama'
        : 'Shared Buckets'
      : scopedAppLabel
      ? lang === 'id'
        ? `Berkas ${scopedAppLabel}`
        : `${scopedAppLabel} Files`
      : t.nav.allFiles;

  const isEditor = activeView === 'editor' && Boolean(activeDoc);
  const isCommApp =
    activeDoc?.type === 'chat' || activeDoc?.type === 'groups' || activeDoc?.type === 'contacts';

  const syncQueueState = computeSyncQueueStatus({
    isOffline,
    saveState,
    queuedCount: queuedSyncCount,
    hasLocalDraft,
  });

  const syncLabel =
    syncQueueState.tone === 'offline' || syncQueueState.tone === 'queued'
      ? lang === 'id'
        ? syncQueueState.labelId
        : syncQueueState.labelEn
      : saveState === 'saving'
      ? t.topBar.saving
      : hasLocalDraft
      ? lang === 'id'
        ? 'Tersimpan Lokal'
        : 'Saved Locally'
      : snapshotSavedFlash
      ? `${t.topBar.snapshotSaved} · v${activeDoc?.version ?? 1}`
      : lang === 'id'
      ? 'Tersinkron'
      : 'Synced';

  const syncTooltip =
    lang === 'id' ? syncQueueState.detailId : syncQueueState.detailEn;

  return (
    <header
      className={`${
        isEditor ? 'min-h-12 sm:min-h-14' : 'min-h-14'
      } pt-safe px-safe w-full max-w-[100vw] overflow-x-clip sticky top-0 z-30 bg-white/95 dark:bg-[#13161C]/95 backdrop-blur border-b border-slate-200 dark:border-[#232732] px-2.5 sm:px-5 flex items-center justify-between gap-1.5 sm:gap-3 no-print`}
    >
      {/* Zone 1: Menu/Collapse + Host Switcher + Document Title */}
      <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1 pr-1 sm:pr-2">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] shrink-0 cursor-pointer"
        >
          <Menu className="w-4 h-4" />
        </button>

        {onToggleSidebarCollapse && (
          <button
            type="button"
            onClick={onToggleSidebarCollapse}
            data-testid="toggle-sidebar-collapse-btn"
            aria-label={
              sidebarCollapsed
                ? lang === 'id'
                  ? 'Tampilkan Sidebar'
                  : 'Expand Sidebar'
                : lang === 'id'
                ? 'Sembunyikan Sidebar'
                : 'Collapse Sidebar'
            }
            title={
              sidebarCollapsed
                ? lang === 'id'
                  ? 'Tampilkan Sidebar'
                  : 'Expand Sidebar'
                : lang === 'id'
                ? 'Sembunyikan Sidebar'
                : 'Collapse Sidebar'
            }
            className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] shrink-0 cursor-pointer"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}

        {isEditor && (
          <button
            type="button"
            onClick={onBackHome}
            aria-label={lang === 'id' ? 'Kembali ke daftar berkas' : 'Back to files'}
            title={lang === 'id' ? 'Kembali ke daftar berkas' : 'Back to files'}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}

        {/* Hybrid Host Switcher (shown on Hub/Workspace views; hidden inside editor so document title never collides with Undo/Redo) */}
        {!isEditor && (
          <div className="hidden sm:flex items-center shrink-0">
            <select
              aria-label="Switch active vz.gay subdomain"
              value={hostContext.hostname}
              onChange={(e) => onSwitchHost(e.target.value)}
              className="px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/40 cursor-pointer max-w-[180px]"
            >
              <option value={DESK_HUB_HOST}>{DESK_HUB_HOST} (Hub)</option>
              <optgroup label="Layanan Modular & Brankas">
                <option value={DATA_SUBDOMAIN_HOST}>
                  {DATA_SUBDOMAIN_HOST} (VZ Data · Drive)
                </option>
                <option value={CITE_SUBDOMAIN_HOST}>
                  {CITE_SUBDOMAIN_HOST} (VZ Cite · Mendeley)
                </option>
                <option value={ANF_SUBDOMAIN_HOST}>
                  {ANF_SUBDOMAIN_HOST} (VZ ANF · Brankas Internal)
                </option>
              </optgroup>
              <optgroup label="17 Subdomain Aplikasi">
                {ALL_DESK_DOC_TYPES.map((dt) => (
                  <option key={dt} value={APP_SUBDOMAIN_MAP[dt]}>
                    {APP_SUBDOMAIN_MAP[dt]}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Publikasi UGC (SEO)">
                <option value={UGC_CANONICAL_HOST}>{UGC_CANONICAL_HOST} (Kanonis)</option>
                <option value={UGC_ALIAS_HOST}>{UGC_ALIAS_HOST} (Alias)</option>
              </optgroup>
            </select>
          </div>
        )}

        {!isEditor && (
          <button
            type="button"
            onClick={onBackHome}
            className="sm:hidden text-xs font-mono font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            {hostContext.hostname}
          </button>
        )}

        {isEditor && activeDoc ? (
          <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
            <span className="hidden 2xl:inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#1C202B] font-mono text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
              {APP_SUBDOMAIN_MAP[activeDoc.type]}
            </span>
            <ChevronRight className="hidden 2xl:block w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              data-testid="topbar-doc-title-input"
              aria-label={activeDoc.type === 'chat' ? 'Chat Room name' : 'Document title'}
              title={titleDraft || activeDoc.title}
              value={titleDraft}
              onFocus={() => {
                isTitleFocusedRef.current = true;
                skipNextBlurCommitRef.current = false;
              }}
              onChange={(e) => {
                setTitleDraft(e.target.value);
                titleDraftRef.current = e.target.value;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  skipNextBlurCommitRef.current = true;
                  isTitleFocusedRef.current = false;
                  commitTitleDraft();
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  skipNextBlurCommitRef.current = true;
                  isTitleFocusedRef.current = false;
                  const prevTitle = activeDocTitleRef.current;
                  setTitleDraft(prevTitle);
                  titleDraftRef.current = prevTitle;
                  e.currentTarget.blur();
                }
              }}
              onBlur={() => {
                isTitleFocusedRef.current = false;
                if (skipNextBlurCommitRef.current) {
                  skipNextBlurCommitRef.current = false;
                  return;
                }
                commitTitleDraft();
              }}
              className="min-w-0 w-full flex-1 max-w-lg bg-transparent hover:bg-slate-50 dark:hover:bg-[#1C202B] text-xs sm:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40 rounded px-1.5 sm:px-2 py-1 truncate"
            />
          </div>
        ) : (
          <>
            <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 shrink-0" />
            <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
              {viewLabel}
            </span>
          </>
        )}
      </div>

      {/* Zone 2: Editor Canvas Controls (Undo/Redo, Canvas Zoom hidden on Chat/Groups/Contacts so toolbar never crowds) */}
      {isEditor && activeDoc && (
        <div className="hidden md:flex items-center gap-1 sm:gap-1.5 shrink-0">
          {!isCommApp && onUndo && onRedo && (
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#232732] overflow-hidden">
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                aria-label="Undo"
                title={lang === 'id' ? 'Urungkan (Ctrl+Z)' : 'Undo (Ctrl+Z)'}
                className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] disabled:opacity-35 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                aria-label="Redo"
                title={lang === 'id' ? 'Ulangi (Ctrl+Shift+Z)' : 'Redo (Ctrl+Shift+Z)'}
                className="p-1.5 border-l border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] disabled:opacity-35 cursor-pointer"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {!isCommApp && onChangeCanvasZoom && (
            <div
              data-testid="canvas-zoom-controls"
              className={`${
                syncQueueState.showAlways ? 'hidden 2xl:inline-flex' : 'hidden xl:inline-flex'
              } items-center rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] overflow-hidden`}
            >
              <button
                type="button"
                onClick={() => onChangeCanvasZoom(Math.max(50, canvasZoom - 10))}
                aria-label="Zoom out canvas"
                title={lang === 'id' ? 'Perkecil kanvas' : 'Zoom out canvas'}
                className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onChangeCanvasZoom(100)}
                title={lang === 'id' ? 'Reset Zoom 100%' : 'Reset Zoom 100%'}
                className="px-1.5 py-1 text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
              >
                {canvasZoom}%
              </button>
              <button
                type="button"
                onClick={() => onChangeCanvasZoom(Math.min(200, canvasZoom + 10))}
                aria-label="Zoom in canvas"
                title={lang === 'id' ? 'Perbesar kanvas' : 'Zoom in canvas'}
                className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            data-testid="topbar-sync-queue-indicator"
            disabled={!syncQueueState.canRetry || !onRetrySync}
            onClick={() => {
              if (syncQueueState.canRetry && onRetrySync) onRetrySync();
            }}
            title={`${syncTooltip} · ${collaborators.length + 1} online`}
            className={`${
              syncQueueState.showAlways
                ? 'inline-flex'
                : sidebarCollapsed
                ? 'hidden xl:inline-flex'
                : 'hidden 2xl:inline-flex'
            } items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-mono whitespace-nowrap transition-colors ${
              syncQueueState.tone === 'offline'
                ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-300/80 dark:border-amber-500/40'
                : syncQueueState.tone === 'queued'
                ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/35 hover:bg-blue-100 dark:hover:bg-blue-500/25 cursor-pointer'
                : syncQueueState.tone === 'syncing'
                ? 'bg-blue-50/80 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {syncQueueState.tone === 'offline' ? (
              <CloudOff className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            ) : syncQueueState.tone === 'queued' || syncQueueState.tone === 'syncing' ? (
              <RefreshCw
                className={`w-3 h-3 shrink-0 ${
                  syncQueueState.tone === 'syncing' ? 'animate-spin' : ''
                }`}
              />
            ) : (
              <Cloud
                className={`w-3 h-3 shrink-0 ${
                  realtimeStatus === 'connected'
                    ? 'text-emerald-500'
                    : realtimeStatus === 'connecting'
                    ? 'text-amber-500'
                    : 'text-slate-400'
                }`}
              />
            )}
            <span className="tabular-nums">{syncLabel}</span>
          </button>
        </div>
      )}

      {/* Zone 3: Functional Controls (Account button hidden inside editor to protect title width!) */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        {!isEditor && (syncQueueState.tone === 'offline' || syncQueueState.tone === 'queued') && (
          <button
            type="button"
            data-testid="topbar-sync-queue-indicator"
            disabled={!syncQueueState.canRetry || !onRetrySync}
            onClick={() => {
              if (syncQueueState.canRetry && onRetrySync) onRetrySync();
            }}
            title={syncTooltip}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono whitespace-nowrap border transition-colors ${
              syncQueueState.tone === 'offline'
                ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-300/80 dark:border-amber-500/40'
                : 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/35 hover:bg-blue-100 cursor-pointer'
            }`}
          >
            {syncQueueState.tone === 'offline' ? (
              <CloudOff className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            ) : (
              <RefreshCw className="w-3 h-3 shrink-0" />
            )}
            <span className="tabular-nums">{syncLabel}</span>
          </button>
        )}
        {isEditor && activeDoc && (
          <>
            <button
              type="button"
              onClick={onOpenShare}
              data-testid="topbar-share-btn"
              aria-label={
                activeDoc.type === 'chat'
                  ? lang === 'id'
                    ? 'Undang / Bagikan'
                    : 'Invite / Share'
                  : t.topBar.share
              }
              className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              {activeDoc.sharing.visibility === 'published' ? (
                <Globe className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Share2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {activeDoc.type === 'chat'
                  ? lang === 'id'
                    ? 'Undang / Bagikan'
                    : 'Invite / Share'
                  : t.topBar.share}
              </span>
            </button>

            <div className="hidden md:inline-flex items-center">
              <VzNativeExportMenu doc={activeDoc} lang={lang} onNotify={onNotify} />
            </div>

            <button
              type="button"
              onClick={onOpenVault}
              title={t.topBar.vault}
              aria-label={t.topBar.vault}
              className="hidden md:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              <span className={sidebarCollapsed ? 'hidden sm:inline' : 'hidden xl:inline'}>
                .anf
              </span>
            </button>

            <div ref={presenceContainerRef} className="relative hidden md:inline-flex items-center">
              <button
                type="button"
                data-testid="topbar-online-collaborators-badge"
                aria-expanded={presencePopoverOpen}
                aria-haspopup="dialog"
                aria-label={
                  lang === 'id'
                    ? `${uniqueCollaborators.length} orang sedang aktif di dokumen ini`
                    : `${uniqueCollaborators.length} active collaborator(s) in this document`
                }
                onClick={() => setPresencePopoverOpen((v) => !v)}
                title={`${syncLabel} · ${uniqueCollaborators.map((c) => c.name).join(', ')}`}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/80 dark:bg-emerald-500/10 hover:bg-emerald-100/80 dark:hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-mono font-semibold whitespace-nowrap transition-colors cursor-pointer"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span className="tabular-nums">
                  {uniqueCollaborators.length}
                  <span className={sidebarCollapsed ? 'inline' : 'hidden 2xl:inline'}>
                    {' '}
                    online
                  </span>
                </span>
              </button>

              {presencePopoverOpen && (
                <div
                  role="dialog"
                  data-testid="topbar-online-popover"
                  aria-label={
                    lang === 'id' ? 'Daftar Kolaborator Online' : 'Active Online Collaborators'
                  }
                  className="absolute right-0 top-10 z-50 w-80 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#242936] shadow-2xl overflow-hidden"
                >
                  <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        {lang === 'id'
                          ? `Kolaborator Aktif (${uniqueCollaborators.length})`
                          : `Active Collaborators (${uniqueCollaborators.length})`}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      {syncLabel}
                    </span>
                  </div>

                  <ul className="divide-y divide-slate-100 dark:divide-[#1E232D] max-h-72 overflow-y-auto">
                    {uniqueCollaborators.map((collab) => {
                      const isSelf =
                        selfIdentityKey !== null &&
                        resolvePresenceIdentityKey(collab) === selfIdentityKey;
                      const initials = (collab.name || 'U')
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((part) => part[0]?.toUpperCase() || '')
                        .join('');
                      const roleLabel = formatCollaboratorRoleLabel(collab.role, lang);
                      const locLabel = formatCollaboratorLocation(collab, lang);

                      return (
                        <li
                          key={resolvePresenceIdentityKey(collab)}
                          className="px-3.5 py-2.5 flex items-start gap-2.5"
                        >
                          <span
                            className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0 mt-0.5"
                            style={{ backgroundColor: collab.color || '#2563EB' }}
                          >
                            {initials || 'U'}
                          </span>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {collab.name}
                                {isSelf && (
                                  <span className="ml-1 font-normal text-slate-500 dark:text-slate-400">
                                    ({lang === 'id' ? 'Anda' : 'You'})
                                  </span>
                                )}
                              </span>
                              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                                {roleLabel}
                              </span>
                            </div>
                            {collab.email && (
                              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                {collab.email}
                              </p>
                            )}
                            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[10px] font-mono text-emerald-700 dark:text-emerald-300">
                              <span>{lang === 'id' ? 'Aktif sekarang' : 'Active now'}</span>
                              {(collab.sessionCount ?? 1) > 1 && (
                                <>
                                  <span>·</span>
                                  <span>
                                    {collab.sessionCount} {lang === 'id' ? 'tab aktif' : 'active tabs'}
                                  </span>
                                </>
                              )}
                              {locLabel && (
                                <>
                                  <span>·</span>
                                  <span className="text-blue-600 dark:text-blue-400">{locLabel}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onToggleActivity}
              aria-pressed={activityOpen}
              aria-label={t.topBar.activity}
              title={
                activityShortcutHint
                  ? `${t.topBar.activity} (${activityShortcutHint})`
                  : t.topBar.activity
              }
              className={`hidden md:inline-flex items-center gap-1.5 p-1.5 sm:px-2 sm:py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activityOpen
                  ? 'bg-slate-900 dark:bg-white border-slate-900 dark:border-white text-white dark:text-slate-900'
                  : 'border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">{t.topBar.activity}</span>
            </button>

            <button
              type="button"
              onClick={onToggleAi}
              aria-pressed={aiOpen}
              aria-label={t.topBar.aiThink}
              title={
                lang === 'id'
                  ? 'Penalaran AI Multi-Model'
                  : 'Multi-Model AI Reasoning'
              }
              className={`hidden md:inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                aiOpen
                  ? 'bg-slate-900 dark:bg-white border-slate-900 dark:border-white text-white dark:text-slate-900'
                  : 'border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <BrainCircuit className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden lg:inline">AI</span>
            </button>

            {onToggleFullscreen && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen mode'}
                title={
                  isFullscreen
                    ? lang === 'id'
                      ? 'Keluar Layar Penuh'
                      : 'Exit Fullscreen'
                    : lang === 'id'
                    ? 'Mode Layar Penuh'
                    : 'Fullscreen Mode'
                }
                className="hidden md:inline-flex p-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
            )}

            {/* Mobile Overflow Menu Trigger (< md) so TopBar stays clean and single-row without hiding the title */}
            <button
              type="button"
              data-testid="topbar-mobile-more-btn"
              onClick={() => setMobileMoreOpen((v) => !v)}
              aria-expanded={mobileMoreOpen}
              aria-label={lang === 'id' ? 'Menu aksi dokumen lainnya' : 'More document actions'}
              className="md:hidden inline-flex items-center justify-center p-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </>
        )}

        {!isEditor && (
          <button
            type="button"
            data-testid="topbar-hub-ai-btn"
            onClick={onToggleAi}
            aria-pressed={aiOpen}
            aria-label={t.topBar.aiThink}
            title={
              lang === 'id'
                ? 'Penalaran AI Multi-Model'
                : 'Multi-Model AI Reasoning'
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              aiOpen
                ? 'bg-indigo-600 border-indigo-600 text-white'
                : 'border-indigo-200 dark:border-indigo-500/35 bg-indigo-50/70 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/80 dark:hover:bg-indigo-500/20'
            }`}
          >
            <BrainCircuit className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">AI</span>
          </button>
        )}

        {!isEditor && <PWAInstallButton lang={lang} compact />}

        {!isEditor && onOpenVzFilePicker && (
          <button
            type="button"
            data-testid="topbar-open-vz-file-btn"
            onClick={onOpenVzFilePicker}
            title={vzPickerDesc.tooltipText}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/35 bg-blue-50/70 dark:bg-blue-500/10 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100/80 dark:hover:bg-blue-500/20 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileUp className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden md:inline">{vzPickerDesc.topbarPrefix}</span>
            <span className="font-mono">{vzPickerDesc.topbarPrimaryExt}</span>
          </button>
        )}

        {!isEditor && activeView !== 'vault' && (
          <button
            type="button"
            onClick={onOpenVault}
            title={t.topBar.vault}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>.anf</span>
          </button>
        )}

        {onOpenHelpGuide && (
          <button
            type="button"
            data-testid="topbar-help-guide-btn"
            onClick={onOpenHelpGuide}
            aria-label={lang === 'id' ? 'Panduan & Bantuan 17 Aplikasi' : '17-App Help & User Guide'}
            title={lang === 'id' ? 'Panduan & Bantuan 17 Aplikasi' : '17-App Help & User Guide'}
            className={`${
              isEditor ? 'hidden md:inline-flex' : 'inline-flex'
            } items-center gap-1 p-1.5 sm:px-2 sm:py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-500/20 text-xs font-medium transition-colors cursor-pointer`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{lang === 'id' ? 'Panduan' : 'Guide'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenShortcuts}
          aria-label={t.topBar.shortcuts}
          title={shortcutsHint ? `${t.topBar.shortcuts} (${shortcutsHint})` : t.topBar.shortcuts}
          className="hidden sm:inline-flex p-1.5 sm:p-2 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer"
        >
          <Keyboard className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => onChangeLang(lang === 'id' ? 'en' : 'id')}
          aria-label="Toggle language"
          className={`${
            isEditor ? 'hidden lg:inline-flex' : 'inline-flex'
          } px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-mono font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer whitespace-nowrap`}
        >
          {lang.toUpperCase()}
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? t.topBar.themeLight : t.topBar.themeDark}
          className={`${
            isEditor ? 'hidden md:inline-flex' : 'inline-flex'
          } p-1.5 sm:p-2 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer`}
        >
          {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        {/* Account / Avatar menu shown on Home/Workspace views, intentionally hidden inside Editor to prevent title clipping */}
        {!isEditor && (
          <div ref={accountMenuContainerRef} className="relative">
            <button
              type="button"
              onClick={() => {
                if (isSignedIn && user) {
                  setAccountMenuOpen((prev) => !prev);
                } else {
                  onOpenAuth();
                }
              }}
              data-testid="topbar-account-btn"
              aria-haspopup={isSignedIn && user ? 'menu' : undefined}
              aria-expanded={isSignedIn && user ? accountMenuOpen : undefined}
              aria-label={isSignedIn && user ? user.name : t.topBar.authSignIn}
              className="inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              {isSignedIn && user ? (
                user.picture && !avatarFailed ? (
                  <img
                    src={user.picture}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="w-4 h-4 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="w-4 h-4 rounded-full inline-flex items-center justify-center text-[9px] font-semibold text-white shrink-0"
                    style={{ backgroundColor: user.color || '#2563EB' }}
                  >
                    {(user.name || 'VZ').trim().slice(0, 2).toUpperCase()}
                  </span>
                )
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden sm:inline max-w-[140px] truncate">
                {isSignedIn && user ? user.name : t.topBar.authSignIn}
              </span>
            </button>

            {isSignedIn && user && accountMenuOpen && (
              <div
                role="menu"
                data-testid="topbar-account-menu"
                className="absolute right-0 mt-1.5 w-64 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-xl py-1.5 z-50"
              >
                <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-[#1E232D]">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {user.name}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {user.email}
                  </div>
                  {user.vzMail && user.vzMail.toLowerCase() !== user.email.toLowerCase() && (
                    <div className="font-mono text-[11px] text-blue-600 dark:text-blue-400 truncate mt-0.5">
                      {user.vzMail}
                    </div>
                  )}
                </div>

                <div className="p-1.5 space-y-0.5">
                  <a
                    href="https://myaccount.vz.gay"
                    target="_blank"
                    rel="noopener noreferrer"
                    role="menuitem"
                    data-testid="topbar-myaccount-link"
                    onClick={() => setAccountMenuOpen(false)}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-500/10 transition-colors"
                  >
                    <span className="truncate">
                      {lang === 'id' ? 'Kelola Akun VZ' : 'Manage VZ Account'}
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>

                  <button
                    type="button"
                    role="menuitem"
                    data-testid="topbar-open-account-modal-btn"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onOpenAuth();
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer"
                  >
                    <span className="truncate">
                      {lang === 'id' ? 'Pengaturan & Daftar Blokir' : 'Account & Blocked Users'}
                    </span>
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Mobile Overflow Action Drawer for Editor Mode (< md) */}
      {isEditor && activeDoc && mobileMoreOpen && (
        <div className="md:hidden fixed inset-0 z-50 no-print">
          <div
            className="fixed inset-0 bg-slate-950/35"
            onClick={() => setMobileMoreOpen(false)}
            aria-hidden="true"
          />
          <div
            data-testid="topbar-mobile-more-menu"
            className="fixed top-13 right-2.5 z-50 w-64 max-w-[90vw] rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-xl p-2 space-y-1.5"
          >
            {/* Status & Collaborators summary */}
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0E1117] text-[11px] font-mono">
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 truncate">
                {isOffline ? (
                  <CloudOff className="w-3 h-3 text-amber-500 shrink-0" />
                ) : (
                  <Cloud className="w-3 h-3 text-emerald-500 shrink-0" />
                )}
                <span className="truncate">{syncLabel}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">
                <Users className="w-3 h-3" />
                {collaborators.length + 1} online
              </span>
            </div>

            {!isCommApp && onUndo && onRedo && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onUndo();
                    setMobileMoreOpen(false);
                  }}
                  disabled={!canUndo}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onRedo();
                    setMobileMoreOpen(false);
                  }}
                  disabled={!canRedo}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                  <span>Redo</span>
                </button>
              </div>
            )}

            <div className="px-1 pt-0.5">
              <VzNativeExportMenu doc={activeDoc} lang={lang} onNotify={onNotify} />
            </div>

            <button
              type="button"
              onClick={() => {
                setMobileMoreOpen(false);
                onOpenVault();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{t.topBar.vault} (.anf)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMoreOpen(false);
                onToggleActivity();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
              <span>{t.topBar.activity}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMoreOpen(false);
                onToggleAi();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              <BrainCircuit className="w-3.5 h-3.5" />
              <span>{t.topBar.aiThink}</span>
            </button>

            {onOpenHelpGuide && (
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  onOpenHelpGuide();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-500/10 cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Panduan & Bantuan' : 'Help & Guide'}</span>
              </button>
            )}

            <div className="pt-1 border-t border-slate-200 dark:border-[#232732] grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onChangeLang(lang === 'id' ? 'en' : 'id');
                  setMobileMoreOpen(false);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-mono text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <span>{lang === 'id' ? 'Bahasa: ID' : 'Lang: EN'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  toggleTheme();
                  setMobileMoreOpen(false);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{isDark ? 'Light' : 'Dark'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
