import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AbuseInboxView } from './components/AbuseInboxView';
import { AiThinkPanel, type AiPanelLaunchConfig } from './components/AiThinkPanel';
import {
  applyAiOutputToDocument,
  isAiExcludedDocument,
  type AiReasoningMode,
} from './utils/aiReasoningEngine';
import { AnfVaultView } from './components/AnfVaultView';
import { AppHelpGuideModal } from './components/AppHelpGuideModal';
import { Auth0Gate } from './components/Auth0Gate';
import { Auth0Modal } from './components/Auth0Modal';
import { BlockConfirmModal, type BlockUserTarget } from './components/BlockConfirmModal';
import {
  GetStartedTourModal,
  isWelcomeDontShowAgainEnabled,
} from './components/GetStartedTourModal';
import { BrandFooter } from './components/BrandFooter';
import { BugReportModal } from './components/BugReportModal';
import { ChangelogView } from './components/ChangelogView';
import { ChatRoomLobbyView } from './components/ChatRoomLobbyView';
import { ChatShareModal } from './components/ChatShareModal';
import { CiteWorkspaceView } from './components/CiteWorkspaceView';
import { CustomFontManagerModal } from './components/CustomFontManagerModal';
import { DataDriveView } from './components/DataDriveView';
import { DocsProfilePickerModal } from './components/DocsProfilePickerModal';
import { DocumentActivityPanel } from './components/DocumentActivityPanel';
import { EcosystemSyncView } from './components/EcosystemSyncView';
import { ExportHistoryView } from './components/ExportHistoryView';
import { InAppBrowserBanner } from './components/InAppBrowserBanner';
import { LegalCenterView } from './components/LegalCenterView';
import { MetricsDashboardGrid } from './components/MetricsDashboardGrid';
import { MobileBottomNav } from './components/MobileBottomNav';
import { NewDocumentModal } from './components/NewDocumentModal';
import { PrintPreviewModal } from './components/PrintPreviewModal';
import { PublicViewerPage } from './components/PublicViewerPage';
import { PresentationAudienceStage } from './components/editors/PresentationAudienceStage';
import { PresentationRemoteConsole } from './components/editors/PresentationRemoteConsole';
import { RecycleBinView } from './components/RecycleBinView';
import { ReportContentModal, type ReportContentTarget } from './components/ReportContentModal';
import { SharePublishModal } from './components/SharePublishModal';
import { SharedBucketsView } from './components/SharedBucketsView';
import { ShortcutsModal } from './components/ShortcutsModal';
import { Sidebar } from './components/Sidebar';
import { SuiteHubView } from './components/SuiteHubView';
import { TemplatesModal } from './components/TemplatesModal';
import { TopBar } from './components/TopBar';
import { UgcDirectoryView } from './components/UgcDirectoryView';
import { UniversalDocumentEditor } from './components/UniversalDocumentEditor';
import { VaultModal } from './components/VaultModal';
import {
  VzImportResolutionModal,
  type VzImportActionChoice,
  type VzPendingImportRequest,
} from './components/VzImportResolutionModal';
import { WorkspaceGlobalOverlays } from './components/WorkspaceGlobalOverlays';
import { WorkspaceHome } from './components/WorkspaceHome';
import { VersionHistoryModal } from './components/VersionHistoryModal';
import type { AppSidebarToolAction } from './data/appSidebarTools';
import { DESK_COPY } from './data/i18n';
import { createDefaultPayloadForType } from './data/seedDocuments';
import { useAnfVault } from './hooks/useAnfVault';
import { useAuthSession } from './hooks/useAuthSession';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useLanguage } from './hooks/useLanguage';
import { useRealtimeRoom } from './hooks/useRealtimeRoom';
import { useSafetyBlocks } from './hooks/useSafetyBlocks';
import { useTheme } from './hooks/useTheme';
import type {
  CitationItem,
  CitationStyleId,
  ContactEntry,
  ContactsViewMode,
  DeskDocType,
  DeskDocument,
  DocProfileMode,
  DocumentActivityEntry,
  EcosystemFileRecord,
  EcosystemTab,
  ExportHistoryEntry,
  UnifiedAuditLogEvent,
  UnifiedLogDomain,
  UnifiedLogStorageStats,
  HostContext,
  LegalTab,
  MetricsDashboardWidget,
  SharePolicy,
  SharedBucket,
  TeamGroup,
  TransferOwnershipPayload,
  WorkspaceView,
} from './types/desk';
import {
  isDraftNewerThanDoc,
  mergeServerSaveAck,
  serializeDraftKey,
  setDraftUserScope,
  shouldApplyRemoteSync,
  type LocalDraftPayload,
} from './utils/autosaveGuard';
import {
  mergeFormDataPreservingResponses,
  mergeFormResponseLists,
} from './utils/storageTiering';
import {
  getVzFileInputAcceptString,
  hydrateRestoredAssetsForLocalReadOnlyPreview,
  isSupportedVzEcosystemFileName,
  partitionPwaOsLaunchFiles,
  resolveVzPackageAgainstWorkspace,
  rewriteAssetReferencesInDocPatch,
  setVzEcosystemAuthTokenProvider,
  syncRestoredCitationsToLocalLibrary,
  uploadRestoredPackageAssetsToR2,
  validateVzImportForHostContext,
  type ParsedVzEcosystemFile,
  type VzCloudShortcutEnvelope,
} from './utils/vzFileEcosystem';
import { parseVzEcosystemFileInBackground } from './utils/vzPackageRunner';
import {
  buildFormattedBibliographyMarkdown,
  createDefaultDocRichSettings,
  formatInTextCitation,
} from './utils/citationEngine';
import {
  hydrateAllCustomFonts,
  setCustomFontAuthTokenProvider,
  setCustomFontUserScope,
  syncCustomFontsFromServer,
} from './utils/customFonts';
import {
  normalizeWorkspaceUserScope,
  setWorkspaceAssetAuthTokenProvider,
  setWorkspaceAssetTargetDocContext,
  setWorkspaceAssetUserScope,
  syncWorkspaceAssetsFromServer,
} from './utils/workspaceAssets';
import { setFormPreferencesAuthTokenProvider } from './utils/formEngine';
import {
  ALL_DESK_DOC_TYPES,
  buildLegalOrChangelogPath,
  CITE_SUBDOMAIN_HOST,
  createDefaultSharePolicy,
  DESK_HUB_HOST,
  isAdminDeployPath,
  parseLegalOrChangelogPath,
  resolveHostContext,
  UGC_ALIAS_HOST,
  UGC_CANONICAL_HOST,
} from './utils/hybridRouter';
import {
  convertFileWithDualMode,
  getSavedConversionMode,
  OFFICE_ONLINE_CONVERT_ACCEPT,
} from './utils/vzConvertBridge';
import { createDefaultDashboardWidgets } from './utils/metricsDashboardLayout';
import { WORKSPACE_LIVE_SOURCE_ID } from './utils/workspaceAnalytics';
import { downloadDocumentAsPdf, type PrintExportOptions } from './utils/pdfPrintEngine';
import {
  extractTokCanonicalKey,
  type ShortenUrlDetailedResult,
} from './utils/shortlinkDedup';
import {
  applyOwnershipTransfer,
  buildCitationSharePayload,
  sanitizeDocumentTags,
} from './utils/ownershipAndTags';
import {
  appendExportHistoryEntry,
  clearExportLogsOnServer,
  deleteUnifiedLogEventOnServer,
  enqueuePendingLogEvent,
  fetchUnifiedLogsFromServer,
  loadExportHistory,
  loadPendingLogQueue,
  mergeUnifiedLogEvents,
  pushUnifiedLogEventsToServer,
  reconstructDocumentCowRevision,
  removeExportHistoryEntry,
  saveExportHistory,
  savePendingLogQueue,
} from './utils/exportHistoryStore';
import { registerDownloadObserver } from './utils/download';
import { classifyExportFile } from './utils/logExportEngine';
import {
  dehydrateInactiveDocuments,
  detectAdaptiveMemoryProfile,
  pruneOfflineDocSnapshotsInStorage,
  revokeExpiredObjectUrls,
  touchHydratedDocLru,
} from './utils/memoryManager';
import { computeRecycleBinPurgeDate } from './utils/securityPolicy';
import { applyClientSeoMeta, buildSubdomainSeoMeta } from './utils/seoManager';
import { formatCellRef } from './utils/sheetEngine';
import { formatComboInline } from './utils/shortcuts';
import { isStarterWorkspaceSeed } from './utils/storageMeter';
import {
  filterDocumentsForHostContext,
  filterSharedDocumentsForHostContext,
  filterTrashedDocumentsForHostContext,
  getScopedServiceIdentity,
  isIsolatedSubdomainMode,
} from './utils/subdomainScope';
import type { RestoredDeskDocument } from './utils/vaultCrypto';

function readCurrentHostContext(): HostContext {
  return resolveHostContext(
    window.location.hostname,
    window.location.pathname,
    window.location.search
  );
}

export default function App() {
  const { theme, setTheme } = useTheme();
  const { lang, setLang } = useLanguage();
  const {
    user,
    bearerToken,
    auth0Config,
    isSignedIn,
    auth0Authenticated,
    authLoading,
    auth0Error,
    loginWithAuth0,
    signupWithAuth0,
    getAuth0AccessToken,
    signOut,
  } = useAuthSession();
  const anfVault = useAnfVault();
  const {
    blockedUsers,
    blockedEmailSet,
    loading: blocksLoading,
    blockUser,
    unblockUser,
  } = useSafetyBlocks({
    user,
    auth0Authenticated,
    bearerToken,
    getAuth0AccessToken,
  });

  const [hostContext, setHostContext] = useState<HostContext>(() => readCurrentHostContext());
  const [documents, setDocuments] = useState<DeskDocument[]>([]);
  const [trashedDocuments, setTrashedDocuments] = useState<DeskDocument[]>([]);
  const [sharedBuckets, setSharedBuckets] = useState<SharedBucket[]>([]);
  const [activeCollaborators, setActiveCollaborators] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState<WorkspaceView>(() => {
    const special = parseLegalOrChangelogPath(window.location.pathname);
    if (special) return special.view;
    const initialHost = readCurrentHostContext();
    if (initialHost.mode === 'cite') return 'cite';
    if (initialHost.mode === 'data') return 'data';
    if (initialHost.mode === 'anf') return 'vault';
    return 'home';
  });
  const [legalTab, setLegalTab] = useState<LegalTab>(() => {
    const special = parseLegalOrChangelogPath(window.location.pathname);
    return special && special.view === 'legal' ? special.legalTab : 'terms';
  });
  const [activeEcosystemTab, setActiveEcosystemTab] = useState<EcosystemTab>('links');
  const [homeFilter, setHomeFilter] = useState<'all' | 'starred' | DeskDocType>(() =>
    hostContext.mode === 'app' && hostContext.appType ? hostContext.appType : 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [canvasZoom, setCanvasZoom] = useState(100);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [queuedSyncCount, setQueuedSyncCount] = useState(0);
  const activeUserScope = useMemo(
    () =>
      auth0Authenticated && user
        ? normalizeWorkspaceUserScope(user.sub || user.email || 'anon')
        : 'anon',
    [auth0Authenticated, user]
  );

  // Synchronously bind localStorage namespaces (Assets, Custom Fonts, Autosave Drafts) to the active SSO account
  setWorkspaceAssetUserScope(activeUserScope);
  setCustomFontUserScope(activeUserScope);
  setDraftUserScope(activeUserScope);

  const [exportHistory, setExportHistory] = useState<ExportHistoryEntry[]>(() =>
    loadExportHistory(activeUserScope)
  );
  const [unifiedLogs, setUnifiedLogs] = useState<UnifiedAuditLogEvent[]>([]);
  const [pendingLogQueue, setPendingLogQueue] = useState<UnifiedAuditLogEvent[]>(() =>
    loadPendingLogQueue(activeUserScope)
  );
  const [loadingUnifiedLogs, setLoadingUnifiedLogs] = useState(false);
  const [unifiedLogStats, setUnifiedLogStats] = useState<UnifiedLogStorageStats>({
    totalEvents: 0,
    totalCowRevisions: 0,
    totalAppendOnlyEvents: 0,
    uniqueMasterBlobs: 0,
    cowStoredBytes: 0,
    cowLogicalBytes: 0,
    savedBytes: 0,
    savedPercent: 0,
  });

  useEffect(() => {
    setExportHistory(loadExportHistory(activeUserScope));
    setPendingLogQueue(loadPendingLogQueue(activeUserScope));
  }, [activeUserScope]);

  const customFoldersStorageKey =
    activeUserScope === 'anon'
      ? 'vz_desk_custom_folders'
      : `vz_desk_custom_folders:${activeUserScope}`;

  const [customFolders, setCustomFolders] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(customFoldersStorageKey);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const workspaceDashboardStorageKey =
    activeUserScope === 'anon'
      ? 'vz_desk_metrics_workspace_dashboard'
      : `vz_desk_metrics_workspace_dashboard:${activeUserScope}`;
  const [workspaceDashboardWidgets, setWorkspaceDashboardWidgets] = useState<
    MetricsDashboardWidget[]
  >(() => {
    try {
      const raw = window.localStorage.getItem(workspaceDashboardStorageKey);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      if (!Array.isArray(parsed)) return [];
      return (parsed as MetricsDashboardWidget[]).map((w) => ({
        ...w,
        title:
          typeof w.title === 'string'
            ? w.title
                .replace(/Telemetri Ruang Kerja Nyata/gi, 'Telemetri Ruang Kerja')
                .replace(/Real Workspace Telemetry/gi, 'Workspace Telemetry')
            : w.title,
      }));
    } catch {
      return [];
    }
  });
  const handleUpdateWorkspaceDashboardWidgets = useCallback(
    (next: MetricsDashboardWidget[]) => {
      setWorkspaceDashboardWidgets(next);
      try {
        window.localStorage.setItem(workspaceDashboardStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
    },
    [workspaceDashboardStorageKey]
  );
  const [customFontsModalOpen, setCustomFontsModalOpen] = useState(false);
  const [bugReportModalOpen, setBugReportModalOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiLaunchConfig, setAiLaunchConfig] = useState<AiPanelLaunchConfig | null>(null);
  const [activityOpen, setActivityOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [shortcutsRecording, setShortcutsRecording] = useState(false);
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [snapshotSavedFlash, setSnapshotSavedFlash] = useState(false);
  const [newDocModalOpen, setNewDocModalOpen] = useState(false);
  const [docsProfilePickerOpen, setDocsProfilePickerOpen] = useState(false);
  const [globalTemplatesOpen, setGlobalTemplatesOpen] = useState(false);
  const [activeAnfTab, setActiveAnfTab] = useState<'encrypt' | 'decrypt' | 'cloud' | 'keys'>('encrypt');
  const [homeTemplatesNonce, setHomeTemplatesNonce] = useState(0);
  const [homeCitationsNonce, setHomeCitationsNonce] = useState(0);
  const [homeOfficeImportNonce, setHomeOfficeImportNonce] = useState(0);
  const [vaultState, setVaultState] = useState<{ open: boolean; tab: 'encrypt' | 'decrypt' }>({
    open: false,
    tab: 'encrypt',
  });
  const [shareDocId, setShareDocId] = useState<string | null>(null);
  const [chatShareContext, setChatShareContext] = useState<{
    tab: 'room' | 'channel';
    channelId?: string;
  }>({ tab: 'room' });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [historyTick, setHistoryTick] = useState(0);

  // Cursor-safe serialized per-document autosave & undo/redo history refs
  const editSeqRef = useRef<Record<string, number>>({});
  const lastLocalEditAtRef = useRef<Record<string, number>>({});
  const lastHistoryPushAtRef = useRef<Record<string, number>>({});
  const undoStackRef = useRef<Record<string, DeskDocument[]>>({});
  const redoStackRef = useRef<Record<string, DeskDocument[]>>({});
  const [historyRevision, setHistoryRevision] = useState(0);
  const documentsRef = useRef<DeskDocument[]>([]);
  const pendingPatchesRef = useRef<Map<string, Partial<DeskDocument>>>(new Map());
  const inFlightSaveRef = useRef<Set<string>>(new Set());
  const saveTimersRef = useRef<Map<string, number>>(new Map());
  const activeDocIdRef = useRef<string | null>(null);
  const clientIdRef = useRef<string>('');
  const snapshotFlashTimerRef = useRef<number | null>(null);
  const homeSearchInputRef = useRef<HTMLInputElement | null>(null);
  const officeImportInputRef = useRef<HTMLInputElement | null>(null);
  const vzEcosystemImportInputRef = useRef<HTMLInputElement | null>(null);
  const [vzDragActive, setVzDragActive] = useState(false);
  const [vzShortcutPrompt, setVzShortcutPrompt] = useState<VzCloudShortcutEnvelope | null>(null);
  const vzDragDepthRef = useRef(0);
  const handledDocQueryRef = useRef(false);
  const inFlightShortenRef = useRef<Map<string, Promise<ShortenUrlDetailedResult>>>(new Map());

  useEffect(() => {
    activeDocIdRef.current = activeDocId;
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('vz-editor-active', Boolean(activeDocId));
    }
    return () => {
      if (typeof document !== 'undefined') {
        document.documentElement.classList.remove('vz-editor-active');
      }
    };
  }, [activeDocId]);

  // Outside editors (Beranda / VZ Data / Analitik), allow pull-down refresh in mobile PWA
  // to check for Service Worker updates and reload so newly deployed fixes appear immediately.
  useEffect(() => {
    if (activeDocId || typeof window === 'undefined') return;
    let startY: number | null = null;
    let pulled = false;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (window.scrollY <= 2) {
        startY = e.touches[0].clientY;
        pulled = false;
      } else {
        startY = null;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (startY === null || e.touches.length !== 1) return;
      const deltaY = e.touches[0].clientY - startY;
      if (deltaY > 95 && window.scrollY <= 2) {
        pulled = true;
      }
    };

    const onTouchEnd = () => {
      if (pulled && !activeDocIdRef.current) {
        pulled = false;
        startY = null;
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker
            .getRegistration()
            .then((reg) => reg?.update())
            .catch(() => {})
            .finally(() => {
              window.location.reload();
            });
        } else {
          window.location.reload();
        }
        return;
      }
      startY = null;
      pulled = false;
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [activeDocId]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    }
  }, [activeView, activeDocId]);

  useEffect(() => {
    documentsRef.current = documents;
  }, [documents]);

  // Hydrate shared custom fonts once on mount
  useEffect(() => {
    void hydrateAllCustomFonts();
  }, []);

  // Track Fullscreen API state cleanly
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked by iframe sandbox
    }
  }, []);

  const prevUserScopeRef = useRef<string>(activeUserScope);

  // Strict multi-account isolation: purge in-memory workspace state, timers, and undo stacks immediately on account switch or logout
  useEffect(() => {
    if (prevUserScopeRef.current !== activeUserScope) {
      prevUserScopeRef.current = activeUserScope;
      for (const timerId of saveTimersRef.current.values()) {
        window.clearTimeout(timerId);
      }
      saveTimersRef.current.clear();
      pendingPatchesRef.current.clear();
      inFlightSaveRef.current.clear();
      editSeqRef.current = {};
      lastLocalEditAtRef.current = {};
      lastHistoryPushAtRef.current = {};
      undoStackRef.current = {};
      redoStackRef.current = {};
      hydratedLruRef.current = [];
      revokeExpiredObjectUrls(0);
      setDocuments([]);
      setTrashedDocuments([]);
      setSharedBuckets([]);
      setActiveCollaborators({});
      setActiveDocId(null);
      setShareDocId(null);
      setPrintPreviewRequest(null);
    }
    try {
      const raw = window.localStorage.getItem(customFoldersStorageKey);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      setCustomFolders(
        Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
      );
    } catch {
      setCustomFolders([]);
    }
    window.dispatchEvent(new CustomEvent('vz:workspace-assets-updated'));
    window.dispatchEvent(new CustomEvent('vz:custom-fonts-updated'));
    void hydrateAllCustomFonts();
  }, [activeUserScope, customFoldersStorageKey]);

  // Register Auth0 Bearer token provider for Cloudflare R2 asset & font API routes, and hydrate from server
  useEffect(() => {
    const tokenProvider = async (forceRefresh?: boolean) =>
      forceRefresh
        ? (await getAuth0AccessToken()) || bearerToken || null
        : bearerToken || (await getAuth0AccessToken()) || null;
    setWorkspaceAssetAuthTokenProvider(tokenProvider);
    setCustomFontAuthTokenProvider(tokenProvider);
    setVzEcosystemAuthTokenProvider(() => tokenProvider(false));
    setFormPreferencesAuthTokenProvider(tokenProvider);
    if (auth0Authenticated && user) {
      void syncWorkspaceAssetsFromServer();
      void syncCustomFontsFromServer();
    }
    return () => {
      setWorkspaceAssetAuthTokenProvider(null);
      setCustomFontAuthTokenProvider(null);
      setVzEcosystemAuthTokenProvider(null);
      setFormPreferencesAuthTokenProvider(null);
    };
  }, [activeUserScope, auth0Authenticated, bearerToken, getAuth0AccessToken, user]);

  const handleCreateFolder = useCallback((folderName: string) => {
    const clean = folderName.trim().slice(0, 60);
    if (!clean) return;
    setCustomFolders((prev) => {
      if (prev.includes(clean)) return prev;
      const next = [...prev, clean];
      try {
        window.localStorage.setItem(customFoldersStorageKey, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, [customFoldersStorageKey]);

  const [hydratingDocId, setHydratingDocId] = useState<string | null>(null);
  const [localReadOnlyState, setLocalReadOnlyState] = useState<{
    doc: DeskDocument;
    fileName: string;
    parsed: Extract<ParsedVzEcosystemFile, { kind: 'package' | 'legacy_v1' }>;
  } | null>(null);
  const [pendingVzImport, setPendingVzImport] = useState<VzPendingImportRequest | null>(null);
  const [vzImportBusy, setVzImportBusy] = useState(false);

  // Hardware-adaptive RAM & Garbage Collection Manager (2-10 active hydrated docs based on device RAM/cores)
  const memoryProfile = useMemo(() => detectAdaptiveMemoryProfile(), []);
  const hydratedLruRef = useRef<string[]>([]);

  const reclaimInactiveDocumentMemory = useCallback(
    (targetActiveDocId: string | null, customCap?: number) => {
      const cap = customCap ?? memoryProfile.maxHydratedDocsInRam;
      setDocuments((prev) => {
        if (prev.length === 0) return prev;
        const protectedIds = new Set<string>([
          ...pendingPatchesRef.current.keys(),
          ...inFlightSaveRef.current.keys(),
        ]);
        const { documents: nextDocs, dehydratedCount, keptHydratedIds } =
          dehydrateInactiveDocuments(prev, {
            activeDocId: targetActiveDocId,
            lruIds: hydratedLruRef.current,
            maxHydratedDocs: cap,
            protectedDocIds: protectedIds,
          });
        if (dehydratedCount === 0) return prev;
        hydratedLruRef.current = keptHydratedIds;
        const keptSet = new Set<string>(keptHydratedIds);
        if (targetActiveDocId) keptSet.add(targetActiveDocId);
        for (const id of Object.keys(undoStackRef.current)) {
          if (!keptSet.has(id) && !protectedIds.has(id)) {
            delete undoStackRef.current[id];
          }
        }
        for (const id of Object.keys(redoStackRef.current)) {
          if (!keptSet.has(id) && !protectedIds.has(id)) {
            delete redoStackRef.current[id];
          }
        }
        return nextDocs;
      });
      revokeExpiredObjectUrls(5_000);
      pruneOfflineDocSnapshotsInStorage(
        activeUserScope,
        hydratedLruRef.current,
        memoryProfile.maxOfflineLocalStorageSnapshots
      );
    },
    [activeUserScope, memoryProfile.maxHydratedDocsInRam, memoryProfile.maxOfflineLocalStorageSnapshots]
  );

  // Reclaim inactive document RAM when closing an editor or switching subdomain/view
  useEffect(() => {
    if (activeView !== 'editor' || !activeDocId) {
      setLocalReadOnlyState(null);
      reclaimInactiveDocumentMemory(null, memoryProfile.maxHydratedDocsInRam);
    } else {
      hydratedLruRef.current = touchHydratedDocLru(
        hydratedLruRef.current,
        activeDocId,
        memoryProfile.maxHydratedDocsInRam
      );
      reclaimInactiveDocumentMemory(activeDocId, memoryProfile.maxHydratedDocsInRam);
    }
  }, [activeDocId, activeView, hostContext.hostname, memoryProfile.maxHydratedDocsInRam, reclaimInactiveDocumentMemory]);

  // Passive tab / background tab GC: shrink hydrated doc cache when tab is hidden for >=15s or unloaded
  useEffect(() => {
    let backgroundGcTimer: number | null = null;
    const clearBgTimer = () => {
      if (backgroundGcTimer !== null) {
        window.clearTimeout(backgroundGcTimer);
        backgroundGcTimer = null;
      }
    };
    const onVisibilityChange = () => {
      clearBgTimer();
      if (document.visibilityState === 'hidden') {
        backgroundGcTimer = window.setTimeout(() => {
          reclaimInactiveDocumentMemory(
            activeDocIdRef.current,
            memoryProfile.maxHydratedDocsWhenTabHidden
          );
          revokeExpiredObjectUrls(0);
        }, 15_000);
      }
    };
    const onPageHide = () => {
      clearBgTimer();
      revokeExpiredObjectUrls(0);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      clearBgTimer();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [memoryProfile.maxHydratedDocsWhenTabHidden, reclaimInactiveDocumentMemory]);

  const activeDoc = useMemo(() => {
    if (localReadOnlyState && activeDocId === localReadOnlyState.doc.id) {
      return localReadOnlyState.doc;
    }
    return documents.find((d) => d.id === activeDocId) ?? null;
  }, [documents, activeDocId, localReadOnlyState]);

  // When an SSO collaborator edits someone else's shared document inside desk.vz.gay,
  // route media uploads to the document owner's R2 storage quota (Google Docs model).
  useEffect(() => {
    if (
      activeView === 'editor' &&
      activeDoc &&
      !localReadOnlyState &&
      activeDoc.ownerSub &&
      user?.sub &&
      activeDoc.ownerSub !== user.sub
    ) {
      setWorkspaceAssetTargetDocContext({
        docId: activeDoc.id,
        ownerName: activeDoc.ownerName,
        requireSsoForUpload: true,
      });
    } else if (hostContext.mode !== 'unlisted') {
      setWorkspaceAssetTargetDocContext(null);
    }
    return () => {
      if (hostContext.mode !== 'unlisted') {
        setWorkspaceAssetTargetDocContext(null);
      }
    };
  }, [activeDoc, activeView, hostContext.mode, localReadOnlyState, user?.sub]);

  const shareModalDoc = useMemo(
    () => documents.find((d) => d.id === shareDocId) ?? null,
    [documents, shareDocId]
  );

  const [isOwner, setIsOwner] = useState(false);
  const [accountBanned, setAccountBanned] = useState<{ reason: string; bannedAt?: string } | null>(
    null
  );
  const [reportModalTarget, setReportModalTarget] = useState<ReportContentTarget | null>(null);
  const [blockModalTarget, setBlockModalTarget] = useState<BlockUserTarget | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [printPreviewRequest, setPrintPreviewRequest] = useState<{
    doc: DeskDocument;
    overrides?: Partial<PrintExportOptions>;
  } | null>(null);
  const [remoteSyncRevision, setRemoteSyncRevision] = useState(0);
  const [helpGuideOpen, setHelpGuideOpen] = useState(false);
  const [helpGuideApp, setHelpGuideApp] = useState<DeskDocType>('docs');
  const [onboardingTourOpen, setOnboardingTourOpen] = useState(false);
  const pendingLaunchFilesRef = useRef<File[]>([]);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!auth0Authenticated || loading || hostContext.mode !== 'hub') return;
    if (activeView === 'editor' || pendingLaunchFilesRef.current.length > 0 || pendingVzImport) {
      setOnboardingTourOpen(false);
      return;
    }
    if (typeof window !== 'undefined') {
      const hasDocParam = Boolean(new URLSearchParams(window.location.search).get('doc')?.trim());
      if (hasDocParam) {
        setOnboardingTourOpen(false);
        return;
      }
    }
    if (!isWelcomeDontShowAgainEnabled()) {
      setOnboardingTourOpen(true);
    }
  }, [activeView, auth0Authenticated, loading, hostContext.mode, pendingVzImport]);

  const [versionPreviewTarget, setVersionPreviewTarget] = useState<{
    doc: DeskDocument;
    initialRevId?: string;
    initialVersion?: number;
  } | null>(null);

  const handleOpenVersionHistory = useCallback(
    (doc: DeskDocument, initialRevId?: string, initialVersion?: number) => {
      setVersionPreviewTarget({ doc, initialRevId, initialVersion });
    },
    []
  );

  const handleOpenPrintPreview = useCallback(
    (docToPrint: DeskDocument, overrides?: Partial<PrintExportOptions>) => {
      setPrintPreviewRequest({ doc: docToPrint, overrides });
    },
    []
  );

  // Unify Ctrl+P (Print) and Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z (Undo/Redo) across the active editor
  const handleUndoRef = useRef<() => void>(() => {});
  const handleRedoRef = useRef<() => void>(() => {});

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod || e.altKey) return;
      const key = e.key.toLowerCase();

      if (!e.shiftKey && key === 'p') {
        if (activeView === 'editor' && activeDoc) {
          e.preventDefault();
          e.stopPropagation();
          handleOpenPrintPreview(activeDoc);
        }
        return;
      }

      if (activeView === 'editor' && activeDoc && (key === 'z' || key === 'y')) {
        // Keep browser-native undo inside plain single-line <input> fields (Find/Replace, Header/Footer, modal inputs)
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT')) {
          return;
        }
        const isRedo = key === 'y' || (key === 'z' && e.shiftKey);
        const isUndo = key === 'z' && !e.shiftKey;
        if (isUndo) {
          e.preventDefault();
          e.stopPropagation();
          handleUndoRef.current();
        } else if (isRedo) {
          e.preventDefault();
          e.stopPropagation();
          handleRedoRef.current();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [activeView, activeDoc, handleOpenPrintPreview]);

  const showActionToast = useCallback((message: string) => {
    setActionToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setActionToast(null);
    }, message.length > 70 ? 5500 : 3800);
  }, []);

  // Resolve server-authoritative owner & ban status via /api/auth/me (zero owner email data in client bundle)
  useEffect(() => {
    let active = true;
    if (!auth0Authenticated) {
      setIsOwner(false);
      setAccountBanned(null);
      return;
    }
    const resolveMe = async () => {
      try {
        const token = bearerToken || (await getAuth0AccessToken());
        if (!active) return;
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch('/api/auth/me', {
          credentials: 'include',
          cache: 'no-store',
          headers,
        });
        if (!res.ok || !active) return;
        const data = (await res.json()) as {
          isOwner?: boolean;
          banned?: { reason?: string; bannedAt?: string } | null;
        };
        if (active) {
          setIsOwner(Boolean(data.isOwner));
          setAccountBanned(
            data.banned
              ? {
                  reason: data.banned.reason || 'Pelanggaran Ketentuan Layanan VZ Desk',
                  bannedAt: data.banned.bannedAt,
                }
              : null
          );
        }
      } catch {
        if (active) {
          setIsOwner(false);
          setAccountBanned(null);
        }
      }
    };
    void resolveMe();
    return () => {
      active = false;
    };
  }, [auth0Authenticated, bearerToken, getAuth0AccessToken]);

  // Silently normalize deprecated /deploy or /cloudflare paths back to Home
  useEffect(() => {
    if (isAdminDeployPath(window.location.pathname)) {
      const url = new URL(window.location.href);
      url.pathname = '/';
      window.history.replaceState({}, '', `${url.pathname}${url.search}`);
    }
  }, []);

  // Dynamically update client-side SEO meta tags, OpenGraph, canonical URL, and JSON-LD per active subdomain
  useEffect(() => {
    if (hostContext.mode === 'ugc' || hostContext.mode === 'unlisted') return;
    const seo = buildSubdomainSeoMeta(hostContext, {
      docTitle: activeView === 'editor' && activeDoc ? activeDoc.title : undefined,
    });
    applyClientSeoMeta(seo);
  }, [hostContext, activeView, activeDoc]);

  // Sync browser back/forward navigation with Hybrid Host Context & Legal/Changelog paths
  useEffect(() => {
    const onPopState = () => {
      if (isAdminDeployPath(window.location.pathname)) {
        const url = new URL(window.location.href);
        url.pathname = '/';
        window.history.replaceState({}, '', `${url.pathname}${url.search}`);
        setActiveView('home');
        return;
      }
      const special = parseLegalOrChangelogPath(window.location.pathname);
      const next = readCurrentHostContext();
      setHostContext(next);
      if (special) {
        setActiveView(special.view);
        if (special.view === 'legal') {
          setLegalTab(special.legalTab);
        }
        return;
      }
      if (next.mode === 'cite') {
        setActiveView('cite');
      } else if (next.mode === 'data') {
        setActiveView('data');
      } else if (next.mode === 'anf') {
        setActiveView('vault');
      } else if (next.mode === 'app' && next.appType) {
        setHomeFilter(next.appType);
        setActiveView('home');
      } else if (next.mode === 'hub') {
        setHomeFilter('all');
        setActiveView((prev) =>
          prev === 'legal' ||
          prev === 'changelog' ||
          prev === 'vault' ||
          prev === 'moderation' ||
          prev === 'cite' ||
          prev === 'data'
            ? 'home'
            : prev
        );
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Switch between desk.vz.gay, cite.vz.gay, data.vz.gay, anf.vz.gay, 17 <app>.vz.gay subdomains, view.vz.gay, and pub.vz.gay
  const navigateToHost = useCallback((targetHost: string, hubViewOverride?: WorkspaceView) => {
    const clean = targetHost.trim().toLowerCase();
    const isLocalOrPreview =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      !window.location.hostname.endsWith('.vz.gay');

    if (!isLocalOrPreview && clean !== window.location.hostname) {
      window.location.assign(`https://${clean}/`);
      return;
    }

    const url = new URL(window.location.href);
    url.pathname = '/';
    url.searchParams.delete('app');
    url.searchParams.delete('ugc');
    if (clean === DESK_HUB_HOST) {
      url.searchParams.delete('host');
    } else {
      url.searchParams.set('host', clean);
    }
    window.history.pushState({}, '', `${url.pathname}${url.search}`);
    const next = resolveHostContext(window.location.hostname, url.pathname, url.search);
    setHostContext(next);
    if (next.mode === 'cite') {
      setActiveView('cite');
      setActiveDocId(null);
    } else if (next.mode === 'data') {
      setActiveView('data');
      setActiveDocId(null);
    } else if (next.mode === 'anf') {
      setActiveView('vault');
      setActiveDocId(null);
    } else if (next.mode === 'app' && next.appType) {
      setHomeFilter(next.appType);
      setActiveView(hubViewOverride ?? 'home');
      setActiveDocId(null);
    } else if (next.mode === 'hub') {
      setHomeFilter('all');
      setActiveView(hubViewOverride ?? 'home');
      setActiveDocId(null);
    }
  }, []);

  const navigateToUnlistedPreview = useCallback((token: string) => {
    const nextPath = `/s/${encodeURIComponent(token)}`;
    window.history.pushState({}, '', nextPath);
    setHostContext(resolveHostContext(window.location.hostname, nextPath, ''));
    setShareDocId(null);
  }, []);

  const navigateToUgcPreview = useCallback((slug: string, asAlias = false) => {
    const hostParam = asAlias ? UGC_ALIAS_HOST : UGC_CANONICAL_HOST;
    const nextUrl = `/u/${encodeURIComponent(slug)}?host=${encodeURIComponent(hostParam)}`;
    window.history.pushState({}, '', nextUrl);
    setHostContext(
      resolveHostContext(window.location.hostname, `/u/${encodeURIComponent(slug)}`, `?host=${hostParam}`)
    );
    setShareDocId(null);
  }, []);

  const exitPublicViewerToDesk = useCallback(() => {
    window.history.pushState({}, '', '/');
    const next = resolveHostContext(window.location.hostname, '/', '');
    setHostContext(next);
    setActiveView('home');
    setHomeFilter('all');
  }, []);

  const clearSpecialPathIfNeeded = useCallback(() => {
    if (
      parseLegalOrChangelogPath(window.location.pathname) ||
      isAdminDeployPath(window.location.pathname)
    ) {
      const url = new URL(window.location.href);
      url.pathname = '/';
      window.history.pushState({}, '', `${url.pathname}${url.search}`);
    }
  }, []);

  const navigateToLegal = useCallback((tab: LegalTab = 'terms') => {
    const nextPath = buildLegalOrChangelogPath('legal', tab);
    const url = new URL(window.location.href);
    url.pathname = nextPath;
    if (
      url.searchParams.get('host') === UGC_CANONICAL_HOST ||
      url.searchParams.get('host') === UGC_ALIAS_HOST
    ) {
      url.searchParams.delete('host');
    }
    url.searchParams.delete('ugc');
    window.history.pushState({}, '', `${url.pathname}${url.search}`);
    setHostContext(resolveHostContext(window.location.hostname, url.pathname, url.search));
    setLegalTab(tab);
    setActiveView('legal');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateToChangelog = useCallback(() => {
    const nextPath = buildLegalOrChangelogPath('changelog');
    const url = new URL(window.location.href);
    url.pathname = nextPath;
    if (
      url.searchParams.get('host') === UGC_CANONICAL_HOST ||
      url.searchParams.get('host') === UGC_ALIAS_HOST
    ) {
      url.searchParams.delete('host');
    }
    url.searchParams.delete('ugc');
    window.history.pushState({}, '', `${url.pathname}${url.search}`);
    setHostContext(resolveHostContext(window.location.hostname, url.pathname, url.search));
    setActiveView('changelog');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateToVault = useCallback(() => {
    const nextPath = buildLegalOrChangelogPath('vault');
    const url = new URL(window.location.href);
    url.pathname = nextPath;
    if (
      url.searchParams.get('host') === UGC_CANONICAL_HOST ||
      url.searchParams.get('host') === UGC_ALIAS_HOST
    ) {
      url.searchParams.delete('host');
    }
    url.searchParams.delete('ugc');
    window.history.pushState({}, '', `${url.pathname}${url.search}`);
    setHostContext(resolveHostContext(window.location.hostname, url.pathname, url.search));
    setActiveView('vault');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateToModeration = useCallback(() => {
    const nextPath = buildLegalOrChangelogPath('moderation');
    const url = new URL(window.location.href);
    url.pathname = nextPath;
    if (
      url.searchParams.get('host') === UGC_CANONICAL_HOST ||
      url.searchParams.get('host') === UGC_ALIAS_HOST
    ) {
      url.searchParams.delete('host');
    }
    url.searchParams.delete('ugc');
    window.history.pushState({}, '', `${url.pathname}${url.search}`);
    setHostContext(resolveHostContext(window.location.hostname, url.pathname, url.search));
    setActiveView('moderation');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateToCite = useCallback(() => {
    const url = new URL(window.location.href);
    url.pathname = buildLegalOrChangelogPath('cite');
    url.searchParams.delete('ugc');
    window.history.pushState({}, '', `${url.pathname}${url.search}`);
    setHostContext(resolveHostContext(window.location.hostname, url.pathname, url.search));
    setActiveView('cite');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateToDataDrive = useCallback(() => {
    const url = new URL(window.location.href);
    url.pathname = buildLegalOrChangelogPath('data');
    url.searchParams.delete('ugc');
    if (
      url.searchParams.get('host') === UGC_CANONICAL_HOST ||
      url.searchParams.get('host') === UGC_ALIAS_HOST
    ) {
      url.searchParams.delete('host');
    }
    window.history.pushState({}, '', `${url.pathname}${url.search}`);
    setHostContext(resolveHostContext(window.location.hostname, url.pathname, url.search));
    setActiveView('data');
    setActiveDocId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const persistDraftToLocalStorage = useCallback((docId: string, patch: Partial<DeskDocument>) => {
    try {
      const key = serializeDraftKey(docId);
      const existingRaw = window.localStorage.getItem(key);
      const existing = existingRaw ? (JSON.parse(existingRaw) as LocalDraftPayload) : null;
      const merged: LocalDraftPayload = {
        docId,
        savedAt: new Date().toISOString(),
        patch: { ...(existing?.patch || {}), ...patch },
      };
      window.localStorage.setItem(key, JSON.stringify(merged));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }, []);

  const clearDraftFromLocalStorage = useCallback((docId: string) => {
    try {
      window.localStorage.removeItem(serializeDraftKey(docId));
    } catch {
      // Ignore
    }
  }, []);

  // Serialized, cursor-safe per-document save flusher (prevents race conditions & caret jumps)
  const flushDocumentSave = useCallback(
    async (docId: string, options?: { keepalive?: boolean; retryAttempt?: number }) => {
      const existingTimer = saveTimersRef.current.get(docId);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
        saveTimersRef.current.delete(docId);
      }

      const queued = pendingPatchesRef.current.get(docId);
      if (!queued || Object.keys(queued).length === 0) {
        setQueuedSyncCount(pendingPatchesRef.current.size);
        if (pendingPatchesRef.current.size === 0 && inFlightSaveRef.current.size === 0) {
          setSaveState('saved');
        }
        return;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOffline(true);
        setQueuedSyncCount(pendingPatchesRef.current.size);
        return;
      }

      if (inFlightSaveRef.current.has(docId) && !options?.keepalive) {
        // An active PUT is already running for this doc; its finally block will flush queued edits.
        return;
      }

      pendingPatchesRef.current.delete(docId);
      setQueuedSyncCount(pendingPatchesRef.current.size);
      inFlightSaveRef.current.add(docId);
      setSaveState('saving');
      const sentSeq = editSeqRef.current[docId] || 0;

      try {
        const token = bearerToken || (await getAuth0AccessToken());
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;

        const res = await fetch(`/api/documents/${docId}`, {
          method: 'PUT',
          headers,
          keepalive: Boolean(options?.keepalive),
          body: JSON.stringify({
            ...queued,
            clientId: clientIdRef.current,
            actor: user
              ? {
                  name: user.name,
                  email: user.email,
                  color: user.color,
                }
              : undefined,
          }),
        });

        if (res.ok) {
          const data = (await res.json()) as { document: DeskDocument };
          const latestSeq = editSeqRef.current[docId] || sentSeq;
          setDocuments((prev) =>
            prev.map((d) =>
              d.id === data.document.id
                ? mergeServerSaveAck(d, data.document, sentSeq, latestSeq)
                : d
            )
          );
          if (latestSeq === sentSeq && !pendingPatchesRef.current.has(docId)) {
            clearDraftFromLocalStorage(docId);
          }
        } else if (res.status === 403 && !isOwner) {
          // Starter seed docs are read-only for non-admin users — seamlessly fork into a personal copy!
          const currentDoc = documentsRef.current.find((d) => d.id === docId);
          if (currentDoc && isStarterWorkspaceSeed(currentDoc) && user) {
            const forkedDoc = { ...currentDoc, ...queued };
            const forkRes = await fetch('/api/documents', {
              method: 'POST',
              headers,
              body: JSON.stringify({
                type: forkedDoc.type,
                title: `${forkedDoc.title} (${lang === 'id' ? 'Salinan Saya' : 'My Copy'})`,
                folder: forkedDoc.folder || 'Workspace',
                ownerName: user.name,
                ownerEmail: user.email,
                ownerColor: user.color,
                docContent: forkedDoc.docContent,
                docSettings: forkedDoc.docSettings,
                sheetData: forkedDoc.sheetData,
                presentationData: forkedDoc.presentationData,
                flowchartData: forkedDoc.flowchartData,
                formData: forkedDoc.formData,
                diaryData: forkedDoc.diaryData,
                pressData: forkedDoc.pressData,
                drawData: forkedDoc.drawData,
                craftData: forkedDoc.craftData,
                designData: forkedDoc.designData,
                motionData: forkedDoc.motionData,
                mathData: forkedDoc.mathData,
                ekonometricsData: forkedDoc.ekonometricsData,
                metricsData: forkedDoc.metricsData,
                chatData: forkedDoc.chatData,
                groupsData: forkedDoc.groupsData,
                contactsData: forkedDoc.contactsData,
              }),
            });
            if (forkRes.ok) {
              const forked = (await forkRes.json()) as { document: DeskDocument };
              clearDraftFromLocalStorage(docId);
              setDocuments((prev) => [forked.document, ...prev]);
              if (activeDocIdRef.current === docId) {
                setActiveDocId(forked.document.id);
              }
              showActionToast(
                lang === 'id'
                  ? 'Berkas contoh bersifat baca-saja — salinan pribadi Anda telah dibuat otomatis.'
                  : 'Sample document is read-only — a personal copy was automatically created for you.'
              );
              return;
            }
          }
          showActionToast(
            lang === 'id'
              ? 'Perubahan gagal disimpan ke server (draf aman di peramban). Periksa hak akses Anda.'
              : 'Failed to save changes to server (draft kept locally). Please check your permissions.'
          );
        } else if (res.status >= 500 && (options?.retryAttempt || 0) < 1) {
          // Re-queue failed patch behind any newer edits and retry once automatically
          const newer = pendingPatchesRef.current.get(docId) || {};
          pendingPatchesRef.current.set(docId, { ...queued, ...newer });
          const retryTimer = window.setTimeout(() => {
            void flushDocumentSave(docId, { retryAttempt: (options?.retryAttempt || 0) + 1 });
          }, 1200);
          saveTimersRef.current.set(docId, retryTimer);
        } else {
          showActionToast(
            lang === 'id'
              ? 'Perubahan gagal disimpan ke server (draf aman di peramban). Periksa hak akses atau koneksi Anda.'
              : 'Failed to save changes to server (draft kept locally). Please check permissions or connection.'
          );
        }
      } catch {
        // Keep failed edit in the local sync queue so TopBar alerts user & retries cleanly
        const newer = pendingPatchesRef.current.get(docId) || {};
        pendingPatchesRef.current.set(docId, { ...queued, ...newer });
        setQueuedSyncCount(pendingPatchesRef.current.size);
        if ((options?.retryAttempt || 0) < 1 && !options?.keepalive) {
          const retryTimer = window.setTimeout(() => {
            void flushDocumentSave(docId, { retryAttempt: (options?.retryAttempt || 0) + 1 });
          }, 1200);
          saveTimersRef.current.set(docId, retryTimer);
        } else if (!options?.keepalive) {
          showActionToast(
            lang === 'id'
              ? 'Koneksi terputus saat menyimpan. Draf lokal diantrekan dan akan otomatis tersinkron saat online.'
              : 'Connection lost while saving. Local edit queued for sync when reconnected.'
          );
        }
      } finally {
        inFlightSaveRef.current.delete(docId);
        setQueuedSyncCount(pendingPatchesRef.current.size);
        // If user kept typing while PUT was in flight, flush the next queued patch immediately
        if (pendingPatchesRef.current.has(docId) && !saveTimersRef.current.has(docId)) {
          const nextTimer = window.setTimeout(() => {
            void flushDocumentSave(docId);
          }, 300);
          saveTimersRef.current.set(docId, nextTimer);
        } else if (pendingPatchesRef.current.size === 0 && inFlightSaveRef.current.size === 0) {
          setSaveState('saved');
        }
      }
    },
    [bearerToken, clearDraftFromLocalStorage, getAuth0AccessToken, isOwner, lang, showActionToast, user]
  );

  const handleRetryQueuedSync = useCallback(() => {
    for (const docId of Array.from(pendingPatchesRef.current.keys())) {
      void flushDocumentSave(docId);
    }
  }, [flushDocumentSave]);

  // Offline / Online awareness — automatically sync pending local drafts when reconnected
  useEffect(() => {
    const onOffline = () => setIsOffline(true);
    const onOnline = () => {
      setIsOffline(false);
      for (const docId of Array.from(pendingPatchesRef.current.keys())) {
        void flushDocumentSave(docId);
      }
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [flushDocumentSave]);

  const offlineDocsCacheKey = useMemo(
    () => `vz_desk_offline_docs_cache_v1:${activeUserScope}`,
    [activeUserScope]
  );

  const persistOfflineDocSnapshot = useCallback(
    (doc: DeskDocument) => {
      if (doc.isLocalReadOnlyPreview || activeUserScope === 'anon') return;
      try {
        const serialized = JSON.stringify(doc);
        if (serialized.length <= 450_000) {
          window.localStorage.setItem(
            `vz_desk_offline_doc_v1:${activeUserScope}:${doc.id}`,
            serialized
          );
        }
      } catch {
        // Quota full or private mode — non-fatal
      }
    },
    [activeUserScope]
  );

  // Lazy-hydrates a summary document (`payloadHydrated === false`) from `/api/documents/:id`
  // with seamless offline fallback to per-doc local cache & local drafts.
  const ensureDocumentHydrated = useCallback(
    async (doc: DeskDocument): Promise<DeskDocument> => {
      if (doc.isLocalReadOnlyPreview || doc.payloadHydrated !== false) {
        return doc;
      }
      setHydratingDocId(doc.id);
      try {
        const token = bearerToken || (await getAuth0AccessToken());
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch(`/api/documents/${encodeURIComponent(doc.id)}`, {
          headers,
          cache: 'no-store',
        });
        if (res.ok) {
          const data = (await res.json()) as { document?: DeskDocument };
          if (data.document) {
            let fullDoc: DeskDocument = { ...data.document, payloadHydrated: true };
            // Preserve any newer offline local draft on top of hydrated server doc
            try {
              const rawDraft = window.localStorage.getItem(
                serializeDraftKey(doc.id, activeUserScope)
              );
              if (rawDraft) {
                const parsed = JSON.parse(rawDraft) as LocalDraftPayload;
                if (isDraftNewerThanDoc(parsed, fullDoc)) {
                  fullDoc = {
                    ...fullDoc,
                    ...parsed.patch,
                    formData:
                      fullDoc.type === 'forms'
                        ? mergeFormDataPreservingResponses(fullDoc.formData, parsed.patch.formData)
                        : parsed.patch.formData ?? fullDoc.formData,
                    updatedAt: parsed.savedAt,
                  };
                }
              }
            } catch {
              // ignore draft parse error
            }
            persistOfflineDocSnapshot(fullDoc);
            hydratedLruRef.current = touchHydratedDocLru(
              hydratedLruRef.current,
              fullDoc.id,
              memoryProfile.maxHydratedDocsInRam
            );
            setDocuments((prev) => {
              const updated = prev.map((d) => (d.id === fullDoc.id ? fullDoc : d));
              return dehydrateInactiveDocuments(updated, {
                activeDocId: activeDocIdRef.current ?? fullDoc.id,
                lruIds: hydratedLruRef.current,
                maxHydratedDocs: memoryProfile.maxHydratedDocsInRam,
                protectedDocIds: new Set([
                  ...pendingPatchesRef.current.keys(),
                  ...inFlightSaveRef.current.keys(),
                ]),
              }).documents;
            });
            return fullDoc;
          }
        }
      } catch {
        // Network error / offline -> fall through to local offline cache
      } finally {
        setHydratingDocId((curr) => (curr === doc.id ? null : curr));
      }

      // Offline fallback: read last hydrated snapshot for this doc from localStorage
      try {
        const cachedRaw = window.localStorage.getItem(
          `vz_desk_offline_doc_v1:${activeUserScope}:${doc.id}`
        );
        if (cachedRaw) {
          const cachedDoc = JSON.parse(cachedRaw) as DeskDocument;
          const hydratedCached: DeskDocument = { ...cachedDoc, payloadHydrated: true };
          hydratedLruRef.current = touchHydratedDocLru(
            hydratedLruRef.current,
            doc.id,
            memoryProfile.maxHydratedDocsInRam
          );
          setDocuments((prev) => {
            const updated = prev.map((d) => (d.id === doc.id ? hydratedCached : d));
            return dehydrateInactiveDocuments(updated, {
              activeDocId: activeDocIdRef.current ?? doc.id,
              lruIds: hydratedLruRef.current,
              maxHydratedDocs: memoryProfile.maxHydratedDocsInRam,
              protectedDocIds: new Set([
                ...pendingPatchesRef.current.keys(),
                ...inFlightSaveRef.current.keys(),
              ]),
            }).documents;
          });
          return hydratedCached;
        }
      } catch {
        // ignore
      }
      return doc;
    },
    [activeUserScope, bearerToken, getAuth0AccessToken, memoryProfile.maxHydratedDocsInRam, persistOfflineDocSnapshot]
  );

  // Refreshes a VZ Forms document from `/api/documents/:id` (`cache: 'no-store'`) so newly submitted
  // public responses & D1 recovered records appear immediately without clobbering active editor typing.
  const refreshFormResponsesFromServer = useCallback(
    async (docId: string): Promise<number | null> => {
      if (!docId || !auth0Authenticated || activeUserScope === 'anon') return null;
      try {
        const token = bearerToken || (await getAuth0AccessToken());
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch(`/api/documents/${encodeURIComponent(docId)}`, {
          headers,
          cache: 'no-store',
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { document?: DeskDocument };
        const serverDoc = data.document;
        if (!serverDoc || serverDoc.type !== 'forms' || !serverDoc.formData) return null;

        let latestCount = serverDoc.formData.responses?.length ?? 0;
        const hasLocalPending =
          pendingPatchesRef.current.has(docId) || inFlightSaveRef.current.has(docId);

        setDocuments((prev) =>
          prev.map((d) => {
            if (d.id !== docId) return d;
            const mergedResponses = mergeFormResponseLists(
              serverDoc.formData?.responses,
              d.formData?.responses
            );
            latestCount = mergedResponses.length;
            if (hasLocalPending && d.formData) {
              return {
                ...d,
                version: Math.max(d.version || 1, serverDoc.version || 1),
                updatedAt:
                  serverDoc.updatedAt > d.updatedAt ? serverDoc.updatedAt : d.updatedAt,
                activityLog: serverDoc.activityLog ?? d.activityLog,
                formData: {
                  ...d.formData,
                  responses: mergedResponses,
                },
              };
            }
            const nextDoc: DeskDocument = {
              ...serverDoc,
              payloadHydrated: true,
              formData: {
                ...serverDoc.formData!,
                responses: mergedResponses,
              },
            };
            persistOfflineDocSnapshot(nextDoc);
            return nextDoc;
          })
        );
        return latestCount;
      } catch {
        return null;
      }
    },
    [
      activeUserScope,
      auth0Authenticated,
      bearerToken,
      getAuth0AccessToken,
      persistOfflineDocSnapshot,
    ]
  );

  const handleRefreshActiveFormResponses = useCallback(() => {
    const id = activeDocIdRef.current;
    return id ? refreshFormResponsesFromServer(id) : Promise.resolve(null);
  }, [refreshFormResponsesFromServer]);

  // Load workspace documents (active + 14-day Recycle Bin) and Shared Buckets after Auth0 SSO
  const fetchDocuments = useCallback(async () => {
    if (!auth0Authenticated || activeUserScope === 'anon') {
      setDocuments([]);
      setTrashedDocuments([]);
      setSharedBuckets([]);
      setLoading(false);
      return;
    }
    const requestScope = activeUserScope;
    setLoading(true);
    try {
      const token = bearerToken || (await getAuth0AccessToken());
      if (prevUserScopeRef.current !== requestScope) return;
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const bucketsPromise = fetch('/api/buckets', {
        credentials: 'include',
        headers,
        cache: 'no-store',
      }).catch(() => null);

      const retryDelaysMs = [450, 1100, 2000];
      let docsRes: Response | null = null;
      let strippedStaleBearer = false;
      for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
        if (prevUserScopeRef.current !== requestScope) return;
        const allowPartialParam = attempt === retryDelaysMs.length ? '&allowPartial=1' : '';
        try {
          docsRes = await fetch(
            `/api/documents?includeTrash=true&summary=1${allowPartialParam}`,
            { credentials: 'include', headers, cache: 'no-store' }
          );
        } catch {
          docsRes = null;
        }
        if (docsRes && docsRes.ok) break;
        // Defense-in-depth: if an in-flight Bearer JWT just expired, strip it and retry immediately with HttpOnly session cookie
        if (docsRes && docsRes.status === 401 && headers.Authorization && !strippedStaleBearer) {
          strippedStaleBearer = true;
          delete headers.Authorization;
          attempt -= 1;
          continue;
        }
        const isRetryableStatus =
          !docsRes || docsRes.status === 502 || docsRes.status === 503 || docsRes.status === 504;
        if (!isRetryableStatus || attempt >= retryDelaysMs.length) {
          break;
        }
        await new Promise((resolve) => window.setTimeout(resolve, retryDelaysMs[attempt]));
      }

      const bucketsRes = await bucketsPromise;
      if (prevUserScopeRef.current !== requestScope) return;
      if (bucketsRes && bucketsRes.ok) {
        const bData = (await bucketsRes.json()) as { buckets?: SharedBucket[] };
        if (prevUserScopeRef.current === requestScope) {
          setSharedBuckets(bData.buckets || []);
        }
      }
      if (!docsRes || !docsRes.ok) {
        throw new Error(`Documents fetch unavailable (${docsRes?.status ?? 'network'})`);
      }
      const data = (await docsRes.json()) as {
        documents: DeskDocument[];
        activeCollaborators?: Record<string, number>;
      };
      if (prevUserScopeRef.current !== requestScope) return;

      const recoveredIds: string[] = [];
      const activeList: DeskDocument[] = [];
      const trashList: DeskDocument[] = [];

      for (const rawDoc of data.documents || []) {
        if (rawDoc.deletedAt) {
          trashList.push(rawDoc);
          continue;
        }
        let hydratedDoc = rawDoc;
        try {
          const rawDraft = window.localStorage.getItem(serializeDraftKey(rawDoc.id, requestScope));
          if (rawDraft) {
            const parsed = JSON.parse(rawDraft) as LocalDraftPayload;
            if (isDraftNewerThanDoc(parsed, rawDoc)) {
              pendingPatchesRef.current.set(rawDoc.id, {
                ...(pendingPatchesRef.current.get(rawDoc.id) || {}),
                ...parsed.patch,
              });
              recoveredIds.push(rawDoc.id);
              hydratedDoc = {
                ...rawDoc,
                ...parsed.patch,
                formData:
                  rawDoc.type === 'forms'
                    ? mergeFormDataPreservingResponses(rawDoc.formData, parsed.patch.formData)
                    : parsed.patch.formData ?? rawDoc.formData,
                updatedAt: parsed.savedAt,
              };
            } else {
              clearDraftFromLocalStorage(rawDoc.id);
            }
          }
        } catch {
          // Ignore malformed draft
        }
        activeList.push(hydratedDoc);
      }

      setDocuments(activeList);
      setTrashedDocuments(trashList);
      try {
        const cachePayload = JSON.stringify({
          savedAt: new Date().toISOString(),
          active: activeList.slice(0, 120),
          trash: trashList.slice(0, 40),
        });
        if (cachePayload.length <= 1_800_000) {
          window.localStorage.setItem(offlineDocsCacheKey, cachePayload);
        }
      } catch {
        // Quota full — ignore
      }
      if (data.activeCollaborators) {
        setActiveCollaborators(data.activeCollaborators);
      }
      for (const recId of recoveredIds) {
        void flushDocumentSave(recId);
      }
    } catch {
      // Offline mode stability: restore per-user cached workspace snapshot cleanly when network is unavailable
      try {
        const rawCache = window.localStorage.getItem(offlineDocsCacheKey);
        if (rawCache && prevUserScopeRef.current === requestScope) {
          const parsedCache = JSON.parse(rawCache) as {
            active?: DeskDocument[];
            trash?: DeskDocument[];
          };
          if (Array.isArray(parsedCache.active) && parsedCache.active.length > 0) {
            setDocuments(parsedCache.active);
            setTrashedDocuments(Array.isArray(parsedCache.trash) ? parsedCache.trash : []);
          }
        }
      } catch {
        // Keep current state
      }
    } finally {
      if (prevUserScopeRef.current === requestScope) {
        setLoading(false);
      }
    }
  }, [activeUserScope, auth0Authenticated, bearerToken, clearDraftFromLocalStorage, flushDocumentSave, getAuth0AccessToken, offlineDocsCacheKey]);

  useEffect(() => {
    void fetchDocuments();
  }, [fetchDocuments]);

  // Accidental refresh protection (beforeunload) & background flush on tab hide / pagehide
  useEffect(() => {
    const hasUnsaved = () =>
      pendingPatchesRef.current.size > 0 || inFlightSaveRef.current.size > 0;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsaved()) {
        for (const docId of Array.from(pendingPatchesRef.current.keys())) {
          void flushDocumentSave(docId, { keepalive: true });
        }
        // Only block accidental refresh while actively inside an editor.
        // Outside editors (Beranda / VZ Data / Analitik), allow pull-to-refresh & PWA updates freely.
        if (activeDocIdRef.current) {
          e.preventDefault();
          e.returnValue = '';
        }
      }
    };

    const handleVisibilityOrHide = () => {
      if (document.visibilityState === 'hidden') {
        for (const docId of Array.from(pendingPatchesRef.current.keys())) {
          void flushDocumentSave(docId, { keepalive: true });
        }
      }
    };

    const handlePageHide = () => {
      for (const docId of Array.from(pendingPatchesRef.current.keys())) {
        void flushDocumentSave(docId, { keepalive: true });
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibilityOrHide);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityOrHide);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [flushDocumentSave]);

  // Handle incoming remote sync from WebSocket room (cursor-safe guard prevents mid-typing overwrites)
  const handleRemoteSync = useCallback((remoteDoc: DeskDocument) => {
    setDocuments((prev) => {
      const existing = prev.find((d) => d.id === remoteDoc.id);
      if (!existing) return [remoteDoc, ...prev];

      const isActive = activeDocIdRef.current === remoteDoc.id;
      const msSinceEdit =
        Date.now() - (lastLocalEditAtRef.current[remoteDoc.id] || 0);
      const allowed = shouldApplyRemoteSync({
        isActiveDocument: isActive,
        hasPendingLocalEdits: pendingPatchesRef.current.has(remoteDoc.id),
        isSaveInFlight: inFlightSaveRef.current.has(remoteDoc.id),
        msSinceLastLocalEdit: msSinceEdit,
        incomingVersion: remoteDoc.version || 0,
        localVersion: existing.version || 0,
      });
      if (!allowed) {
        // Even while typing in VZ Forms, immediately adopt incoming respondent submissions
        // without touching any editable fields, settings, or cursor positions.
        if (
          remoteDoc.type === 'forms' &&
          existing.type === 'forms' &&
          remoteDoc.formData?.responses?.length &&
          existing.formData
        ) {
          const mergedResponses = mergeFormResponseLists(
            remoteDoc.formData.responses,
            existing.formData.responses
          );
          if (mergedResponses.length !== existing.formData.responses.length) {
            return prev.map((d) =>
              d.id === remoteDoc.id && d.formData
                ? {
                    ...d,
                    version: Math.max(d.version || 1, remoteDoc.version || 1),
                    formData: {
                      ...d.formData,
                      responses: mergedResponses,
                    },
                  }
                : d
            );
          }
        }
        return prev;
      }

      if (typeof existing.version === 'number' && typeof remoteDoc.version === 'number') {
        if (remoteDoc.version < existing.version) {
          return prev;
        }
        if (remoteDoc.version === existing.version && remoteDoc.updatedAt < existing.updatedAt) {
          return prev;
        }
      }
      if (isActive) {
        setRemoteSyncRevision((r) => r + 1);
      }
      return prev.map((d) =>
        d.id === remoteDoc.id
          ? {
              ...remoteDoc,
              formData:
                remoteDoc.type === 'forms'
                  ? mergeFormDataPreservingResponses(d.formData, remoteDoc.formData)
                  : remoteDoc.formData,
              sharing: {
                ...remoteDoc.sharing,
                allowedEmails:
                  remoteDoc.sharing.allowedEmails.length > 0
                    ? remoteDoc.sharing.allowedEmails
                    : d.sharing.allowedEmails,
                allowedGroupIds:
                  remoteDoc.sharing.allowedGroupIds.length > 0
                    ? remoteDoc.sharing.allowedGroupIds
                    : d.sharing.allowedGroupIds,
                unlistedToken: remoteDoc.sharing.unlistedToken || d.sharing.unlistedToken,
              },
            }
          : d
      );
    });
  }, []);

  const handleAck = useCallback(
    (version: number, updatedAt: string, activityLog?: DocumentActivityEntry[]) => {
      if (!activeDocId) return;
      if (pendingPatchesRef.current.size === 0 && inFlightSaveRef.current.size === 0) {
        setSaveState('saved');
      }
      setDocuments((prev) =>
        prev.map((d) =>
          d.id === activeDocId
            ? {
                ...d,
                version: Math.max(d.version || 0, version),
                updatedAt: updatedAt >= d.updatedAt ? updatedAt : d.updatedAt,
                activityLog: activityLog ?? d.activityLog,
              }
            : d
        )
      );
    },
    [activeDocId]
  );

  const { status: realtimeStatus, collaborators, clientId, sendPatch, sendPresence } =
    useRealtimeRoom({
      docId:
        activeView === 'editor' &&
        hostContext.mode !== 'ugc' &&
        hostContext.mode !== 'unlisted' &&
        !activeDoc?.isLocalReadOnlyPreview
          ? activeDocId
          : null,
      user,
      bearerToken,
      getAuth0AccessToken,
      onRemoteSync: handleRemoteSync,
      onAck: handleAck,
    });

  useEffect(() => {
    clientIdRef.current = clientId;
  }, [clientId]);

  // Optimistic local edit + cursor-safe serialized autosave + per-document Undo/Redo history
  const patchActiveDocument = useCallback(
    (patch: Partial<DeskDocument>, options?: { skipHistory?: boolean; forceHistory?: boolean }) => {
      if (!activeDocId) return;
      const docId = activeDocId;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      if (localReadOnlyState && docId === localReadOnlyState.doc.id) {
        showActionToast(
          lang === 'id'
            ? 'Mode Baca Saja Lokal aktif — perubahan diblokir agar berkas asli tidak berubah.'
            : 'Local Read-Only Mode active — edits are locked to protect the original file.'
        );
        return;
      }

      if (!options?.skipHistory) {
        const currentSnapshot = documentsRef.current.find((d) => d.id === docId);
        const lastPush = lastHistoryPushAtRef.current[docId] || 0;
        const prevContent = currentSnapshot?.docContent || '';
        const nextContent = typeof patch.docContent === 'string' ? patch.docContent : prevContent;
        const isStructuralChange =
          Boolean(options?.forceHistory) ||
          Boolean(patch.docSettings) ||
          Math.abs(nextContent.length - prevContent.length) >= 16 ||
          (nextContent.match(/!\[/g)?.length || 0) !== (prevContent.match(/!\[/g)?.length || 0);
        const changed =
          typeof patch.docContent !== 'string' ||
          patch.docContent !== prevContent ||
          Boolean(patch.docSettings) ||
          Boolean(patch.title && patch.title !== currentSnapshot?.title);
        if (currentSnapshot && changed && (isStructuralChange || nowMs - lastPush > 350)) {
          const stack = undoStackRef.current[docId] || [];
          undoStackRef.current[docId] = [...stack.slice(-49), currentSnapshot];
          redoStackRef.current[docId] = [];
          lastHistoryPushAtRef.current[docId] = nowMs;
          setHistoryTick((t) => t + 1);
        }
      }

      setSaveState('saving');
      editSeqRef.current[docId] = (editSeqRef.current[docId] || 0) + 1;
      lastLocalEditAtRef.current[docId] = nowMs;

      const mergedPending = {
        ...(pendingPatchesRef.current.get(docId) || {}),
        ...patch,
      };
      pendingPatchesRef.current.set(docId, mergedPending);
      setQueuedSyncCount(pendingPatchesRef.current.size);
      persistDraftToLocalStorage(docId, patch);

      setDocuments((prev) =>
        prev.map((d) => (d.id === docId ? { ...d, ...patch, updatedAt: nowIso } : d))
      );

      // Immediately broadcast patch to active WebSocket room peers for sub-second collaborative editing
      sendPatch(patch);

      const existingTimer = saveTimersRef.current.get(docId);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
      }

      if (isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        return;
      }

      const timerId = window.setTimeout(() => {
        saveTimersRef.current.delete(docId);
        void flushDocumentSave(docId);
      }, 650);
      saveTimersRef.current.set(docId, timerId);
    },
    [activeDocId, flushDocumentSave, isOffline, lang, localReadOnlyState, persistDraftToLocalStorage, sendPatch, showActionToast]
  );

  const handleUndo = useCallback(() => {
    if (!activeDocId) return;
    const stack = undoStackRef.current[activeDocId] || [];
    if (stack.length === 0) return;
    const previous = stack[stack.length - 1];
    undoStackRef.current[activeDocId] = stack.slice(0, -1);
    const current = documentsRef.current.find((d) => d.id === activeDocId);
    if (current) {
      const rStack = redoStackRef.current[activeDocId] || [];
      redoStackRef.current[activeDocId] = [...rStack.slice(-49), current];
    }
    setHistoryTick((t) => t + 1);
    setHistoryRevision((r) => r + 1);
    patchActiveDocument(
      {
        title: previous.title,
        docContent: previous.docContent,
        docSettings: previous.docSettings,
        sheetData: previous.sheetData,
        presentationData: previous.presentationData,
        flowchartData: previous.flowchartData,
        formData: previous.formData,
        diaryData: previous.diaryData,
        pressData: previous.pressData,
        drawData: previous.drawData,
        craftData: previous.craftData,
        designData: previous.designData,
        motionData: previous.motionData,
        mathData: previous.mathData,
        ekonometricsData: previous.ekonometricsData,
        metricsData: previous.metricsData,
        chatData: previous.chatData,
        groupsData: previous.groupsData,
        contactsData: previous.contactsData,
      },
      { skipHistory: true }
    );
  }, [activeDocId, patchActiveDocument]);

  const handleRedo = useCallback(() => {
    if (!activeDocId) return;
    const rStack = redoStackRef.current[activeDocId] || [];
    if (rStack.length === 0) return;
    const nextSnap = rStack[rStack.length - 1];
    redoStackRef.current[activeDocId] = rStack.slice(0, -1);
    const current = documentsRef.current.find((d) => d.id === activeDocId);
    if (current) {
      const uStack = undoStackRef.current[activeDocId] || [];
      undoStackRef.current[activeDocId] = [...uStack.slice(-49), current];
    }
    setHistoryTick((t) => t + 1);
    setHistoryRevision((r) => r + 1);
    patchActiveDocument(
      {
        title: nextSnap.title,
        docContent: nextSnap.docContent,
        docSettings: nextSnap.docSettings,
        sheetData: nextSnap.sheetData,
        presentationData: nextSnap.presentationData,
        flowchartData: nextSnap.flowchartData,
        formData: nextSnap.formData,
        diaryData: nextSnap.diaryData,
        pressData: nextSnap.pressData,
        drawData: nextSnap.drawData,
        craftData: nextSnap.craftData,
        designData: nextSnap.designData,
        motionData: nextSnap.motionData,
        mathData: nextSnap.mathData,
        ekonometricsData: nextSnap.ekonometricsData,
        metricsData: nextSnap.metricsData,
        chatData: nextSnap.chatData,
        groupsData: nextSnap.groupsData,
        contactsData: nextSnap.contactsData,
      },
      { skipHistory: true }
    );
  }, [activeDocId, patchActiveDocument]);

  handleUndoRef.current = handleUndo;
  handleRedoRef.current = handleRedo;

  const canUndo = useMemo(
    () => Boolean(activeDocId && (undoStackRef.current[activeDocId]?.length || 0) > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeDocId, historyTick]
  );

  const canRedo = useMemo(
    () => Boolean(activeDocId && (redoStackRef.current[activeDocId]?.length || 0) > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeDocId, historyTick]
  );

  const handleSaveSnapshot = useCallback(
    async (note?: string) => {
      if (!activeDocId || savingSnapshot) return;
      const docId = activeDocId;
      setSavingSnapshot(true);
      setSaveState('saving');

      const existingTimer = saveTimersRef.current.get(docId);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
        saveTimersRef.current.delete(docId);
      }
      const flushedPatch = pendingPatchesRef.current.get(docId);
      if (flushedPatch) {
        pendingPatchesRef.current.delete(docId);
      }
      const sentSeq = editSeqRef.current[docId] || 0;

      try {
        const token = bearerToken || (await getAuth0AccessToken());
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch(`/api/documents/${docId}/snapshot`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            note,
            patch: flushedPatch,
            actor: user
              ? {
                  name: user.name,
                  email: user.email,
                  color: user.color,
                }
              : undefined,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { document: DeskDocument };
          const latestSeq = editSeqRef.current[docId] || sentSeq;
          setDocuments((prev) =>
            prev.map((d) =>
              d.id === data.document.id
                ? mergeServerSaveAck(d, data.document, sentSeq, latestSeq)
                : d
            )
          );
          if (latestSeq === sentSeq) {
            clearDraftFromLocalStorage(docId);
          }
          setSnapshotSavedFlash(true);
          if (snapshotFlashTimerRef.current !== null) {
            window.clearTimeout(snapshotFlashTimerRef.current);
          }
          snapshotFlashTimerRef.current = window.setTimeout(() => {
            setSnapshotSavedFlash(false);
          }, 2200);
        } else if (res.status === 403) {
          const currentDoc = documentsRef.current.find((d) => d.id === docId);
          if (currentDoc && isStarterWorkspaceSeed(currentDoc) && user) {
            const forkedSource = flushedPatch ? { ...currentDoc, ...flushedPatch } : currentDoc;
            const forkRes = await fetch('/api/documents', {
              method: 'POST',
              headers,
              body: JSON.stringify({
                type: forkedSource.type,
                title: `${forkedSource.title} (${lang === 'id' ? 'Salinan Saya' : 'My Copy'})`,
                folder: forkedSource.folder || 'Workspace',
                ownerName: user.name,
                ownerEmail: user.email,
                ownerColor: user.color,
                docContent: forkedSource.docContent,
                docSettings: forkedSource.docSettings,
                sheetData: forkedSource.sheetData,
                presentationData: forkedSource.presentationData,
                flowchartData: forkedSource.flowchartData,
                formData: forkedSource.formData,
                diaryData: forkedSource.diaryData,
                pressData: forkedSource.pressData,
                drawData: forkedSource.drawData,
                craftData: forkedSource.craftData,
                designData: forkedSource.designData,
                motionData: forkedSource.motionData,
                mathData: forkedSource.mathData,
                ekonometricsData: forkedSource.ekonometricsData,
                metricsData: forkedSource.metricsData,
                chatData: forkedSource.chatData,
                groupsData: forkedSource.groupsData,
                contactsData: forkedSource.contactsData,
              }),
            });
            if (forkRes.ok) {
              const forked = (await forkRes.json()) as { document: DeskDocument };
              let finalDoc = forked.document;
              const snapForkRes = await fetch(`/api/documents/${forked.document.id}/snapshot`, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                  note,
                  actor: {
                    name: user.name,
                    email: user.email,
                    color: user.color,
                  },
                }),
              });
              if (snapForkRes.ok) {
                const snapData = (await snapForkRes.json()) as { document: DeskDocument };
                finalDoc = snapData.document;
              }
              clearDraftFromLocalStorage(docId);
              setDocuments((prev) => [finalDoc, ...prev]);
              if (activeDocIdRef.current === docId) {
                setActiveDocId(finalDoc.id);
              }
              setSnapshotSavedFlash(true);
              if (snapshotFlashTimerRef.current !== null) {
                window.clearTimeout(snapshotFlashTimerRef.current);
              }
              snapshotFlashTimerRef.current = window.setTimeout(() => {
                setSnapshotSavedFlash(false);
              }, 2200);
              showActionToast(
                lang === 'id'
                  ? 'Berkas contoh disalin otomatis & snapshot berhasil disimpan.'
                  : 'Sample document copied automatically & snapshot saved.'
              );
              return;
            }
          }
          showActionToast(
            lang === 'id'
              ? 'Snapshot tidak dapat disimpan — Anda hanya memiliki akses lihat pada berkas ini.'
              : 'Cannot save snapshot — you only have view access to this file.'
          );
        }
      } finally {
        setSavingSnapshot(false);
        if (pendingPatchesRef.current.size === 0 && inFlightSaveRef.current.size === 0) {
          setSaveState('saved');
        }
      }
    },
    [activeDocId, bearerToken, clearDraftFromLocalStorage, getAuth0AccessToken, lang, savingSnapshot, showActionToast, user]
  );

  const handleCreateDocument = useCallback(
    async (type: DeskDocType, customTitle?: string, extraPayload?: Partial<DeskDocument>) => {
      if (!user) return;
      const label = DESK_COPY[lang].docTypes[type].label;
      const defaultTitle =
        type === 'chat'
          ? lang === 'id'
            ? 'Chat Room Baru'
            : 'New Chat Room'
          : type === 'groups'
          ? lang === 'id'
            ? 'Direktori Grup Baru'
            : 'New Group Directory'
          : type === 'contacts'
          ? lang === 'id'
            ? 'Buku Alamat Baru'
            : 'New Address Book'
          : lang === 'id'
          ? `Berkas Baru ${label}`
          : `Untitled ${label}`;

      const token = bearerToken || (await getAuth0AccessToken());
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/documents', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          type,
          title: customTitle || defaultTitle,
          ownerName: user.name,
          ownerEmail: user.email,
          ownerColor: user.color,
          ...extraPayload,
        }),
      });
      if (!res.ok) {
        const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
        showActionToast(
          errPayload.error ||
            (res.status === 413
              ? lang === 'id'
                ? 'Ukuran dokumen terlalu besar untuk disimpan. Coba aktifkan Mode Online agar gambar tersimpan di awan.'
                : 'Document is too large to save. Try Online Mode to store embedded media in cloud storage.'
              : lang === 'id'
              ? `Gagal menyimpan dokumen baru (HTTP ${res.status}).`
              : `Failed to save new document (HTTP ${res.status}).`)
        );
        return;
      }
      const data = (await res.json()) as { document: DeskDocument };
      setDocuments((prev) => [data.document, ...prev]);
      setActiveDocId(data.document.id);
      setActiveView('editor');
    },
    [bearerToken, getAuth0AccessToken, lang, showActionToast, user]
  );

  const handleCreateDocumentWithProfile = useCallback(
    async (
      type: DeskDocType,
      docsProfile?: DocProfileMode,
      extraPayload?: Partial<DeskDocument>,
      customTitle?: string,
      contactsMode?: ContactsViewMode
    ) => {
      if (type === 'contacts' && contactsMode) {
        const contactTitle =
          customTitle ||
          (contactsMode === 'full_vcard'
            ? lang === 'id'
              ? 'Buku Alamat Lengkap (vCard)'
              : 'Full Address Book (vCard)'
            : lang === 'id'
            ? 'Buku Alamat Baru (VZ)'
            : 'New Address Book (VZ)');
        const baseDefaults = createDefaultPayloadForType('contacts', contactTitle);
        await handleCreateDocument('contacts', contactTitle, {
          ...extraPayload,
          contactsData: {
            ...(baseDefaults.contactsData || { contacts: [] }),
            ...(extraPayload?.contactsData || {}),
            viewMode: contactsMode,
          },
        });
        return;
      }
      if (type !== 'docs') {
        await handleCreateDocument(type, customTitle, extraPayload);
        return;
      }
      if (!docsProfile) {
        setDocsProfilePickerOpen(true);
        return;
      }
      const settings = createDefaultDocRichSettings();
      settings.pageLayout = {
        ...settings.pageLayout,
        editorMode: docsProfile === 'fixed_md' ? 'markdown' : 'clean',
        docProfile: docsProfile,
        autoMarkdownTagging: docsProfile !== 'fixed_complex',
        pageNumberPosition: docsProfile === 'fixed_md' ? 'none' : settings.pageLayout.pageNumberPosition,
      };
      if (docsProfile === 'fixed_md') {
        settings.citations = {
          style: 'apa',
          autoAppendBibliography: true,
          items: [],
        };
      }
      const title =
        customTitle ||
        (docsProfile === 'fixed_md'
          ? lang === 'id'
            ? 'Dokumen Baru Markdown (.md)'
            : 'Untitled Markdown (.md)'
          : docsProfile === 'fixed_complex'
          ? lang === 'id'
            ? 'Dokumen Baru Kertas Kompleks'
            : 'Untitled Complex Paper'
          : lang === 'id'
          ? 'Dokumen Baru VZ Docs (Flexi)'
          : 'Untitled VZ Docs (Flexi)');
      await handleCreateDocument('docs', title, {
        docContent: '',
        docSettings: settings,
        ...extraPayload,
      });
    },
    [handleCreateDocument, lang]
  );

  const handleRestoreDecryptedDocument = useCallback(
    async (restored: RestoredDeskDocument) => {
      clearSpecialPathIfNeeded();
      await handleCreateDocument(restored.type, restored.title, {
        folder: restored.folder || 'Brankas .anf',
        ...restored.patch,
      });
    },
    [clearSpecialPathIfNeeded, handleCreateDocument]
  );

  const handleOpenDocument = useCallback(
    (doc: DeskDocument) => {
      if (activeDocId && activeDocId !== doc.id && pendingPatchesRef.current.has(activeDocId)) {
        void flushDocumentSave(activeDocId);
      }
      setOnboardingTourOpen(false);
      setLocalReadOnlyState(null);
      setActiveDocId(doc.id);
      setActiveView('editor');
      if (doc.payloadHydrated === false) {
        void ensureDocumentHydrated(doc);
      } else if (doc.type === 'forms' && !doc.isLocalReadOnlyPreview) {
        // Always pull latest form responses & trigger D1 recovery when opening a form
        void refreshFormResponsesFromServer(doc.id);
      }
    },
    [activeDocId, ensureDocumentHydrated, flushDocumentSave, refreshFormResponsesFromServer]
  );

  const openVzPackageInLocalReadOnlyMode = useCallback(
    (
      parsed: Extract<ParsedVzEcosystemFile, { kind: 'package' | 'legacy_v1' }>,
      fileName: string
    ) => {
      const assets = parsed.kind === 'package' ? parsed.restoredAssets : [];
      const { patch: previewPatch } = hydrateRestoredAssetsForLocalReadOnlyPreview(
        assets,
        parsed.restoredDoc.patch
      );
      const nowIso = new Date().toISOString();
      const previewId = `local-ro-${Date.now()}`;
      const localDoc: DeskDocument = {
        id: previewId,
        type: parsed.restoredDoc.type,
        title: parsed.restoredDoc.title || fileName,
        folder: 'Mode Baca Saja Lokal',
        starred: false,
        version: parsed.kind === 'package' ? parsed.manifest.version || 1 : 1,
        ownerName:
          (parsed.kind === 'package' && parsed.manifest.ownerName) ||
          user?.name ||
          'Berkas Lokal',
        ownerEmail: (parsed.kind === 'package' && parsed.manifest.ownerEmail) || '',
        createdAt: (parsed.kind === 'package' && parsed.manifest.createdAt) || nowIso,
        updatedAt: (parsed.kind === 'package' && parsed.manifest.updatedAt) || nowIso,
        sharing: createDefaultSharePolicy('local_readonly_preview'),
        ...previewPatch,
        payloadHydrated: true,
        isLocalReadOnlyPreview: true,
      };
      clearSpecialPathIfNeeded();
      setOnboardingTourOpen(false);
      setLocalReadOnlyState({ doc: localDoc, fileName, parsed });
      setActiveDocId(previewId);
      setActiveView('editor');
      showActionToast(
        lang === 'id'
          ? `Dibuka dalam Mode Baca Saja Lokal (${parsed.format.extension}) — tidak diunggah ke akun SSO.`
          : `Opened in Local Read-Only Mode (${parsed.format.extension}) — not uploaded to your SSO account.`
      );
    },
    [clearSpecialPathIfNeeded, lang, showActionToast, user?.name]
  );

  const uploadAndOpenVzPackage = useCallback(
    async (
      parsed: Extract<ParsedVzEcosystemFile, { kind: 'package' | 'legacy_v1' }>,
      options?: { updateTargetDoc?: DeskDocument }
    ) => {
      const token = bearerToken || (await getAuth0AccessToken());
      let finalPatch = parsed.restoredDoc.patch;
      let r2Uploaded = 0;
      let r2Deduped = 0;

      if (parsed.kind === 'package' && parsed.restoredAssets.length > 0) {
        const assetRes = await uploadRestoredPackageAssetsToR2(parsed.restoredAssets, {
          bearerToken: token || undefined,
          ownerEmail: user?.email || 'local@vz.gay',
        });
        r2Uploaded = assetRes.uploadedCount;
        r2Deduped = assetRes.deduplicatedCount;
        finalPatch = rewriteAssetReferencesInDocPatch(finalPatch, assetRes.refMap);
      }

      if (finalPatch.docSettings?.citations?.items?.length) {
        syncRestoredCitationsToLocalLibrary(finalPatch.docSettings.citations.items);
      }

      clearSpecialPathIfNeeded();
      setLocalReadOnlyState(null);

      if (options?.updateTargetDoc) {
        const target = options.updateTargetDoc;
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;
        const putRes = await fetch(`/api/documents/${encodeURIComponent(target.id)}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            title: parsed.restoredDoc.title || target.title,
            ...finalPatch,
          }),
        });
        if (!putRes.ok) {
          throw new Error(
            lang === 'id'
              ? 'Gagal memperbarui berkas yang sudah ada.'
              : 'Failed to update existing document.'
          );
        }
        const putData = (await putRes.json()) as { document?: DeskDocument };
        if (putData.document) {
          setDocuments((prev) =>
            prev.map((d) => (d.id === putData.document!.id ? { ...putData.document!, payloadHydrated: true } : d))
          );
          handleOpenDocument({ ...putData.document, payloadHydrated: true });
        } else {
          handleOpenDocument(target);
        }
      } else {
        await handleCreateDocument(parsed.restoredDoc.type, parsed.restoredDoc.title, {
          folder: parsed.restoredDoc.folder || 'Impor VZ Desk',
          ...finalPatch,
        });
      }

      const assetSuffix =
        r2Uploaded > 0 || r2Deduped > 0
          ? lang === 'id'
            ? ` · ${r2Uploaded + r2Deduped} aset tersinkron ke R2`
            : ` · ${r2Uploaded + r2Deduped} assets synced to R2`
          : '';
      showActionToast(
        lang === 'id'
          ? `Berhasil membuka & menyimpan ${parsed.restoredDoc.title} (${parsed.format.extension}) ✓ SHA-256 terverifikasi${assetSuffix}.`
          : `Opened & saved ${parsed.restoredDoc.title} (${parsed.format.extension}) ✓ SHA-256 verified${assetSuffix}.`
      );
    },
    [
      bearerToken,
      clearSpecialPathIfNeeded,
      getAuth0AccessToken,
      handleCreateDocument,
      handleOpenDocument,
      lang,
      showActionToast,
      user?.email,
    ]
  );

  const handleResolveVzImportChoice = useCallback(
    async (choice: VzImportActionChoice) => {
      if (!pendingVzImport) return;
      const req = pendingVzImport;
      setVzImportBusy(true);
      try {
        if (choice === 'open_existing' && req.resolution.matchedDoc) {
          setPendingVzImport(null);
          clearSpecialPathIfNeeded();
          handleOpenDocument(req.resolution.matchedDoc);
          showActionToast(
            lang === 'id'
              ? `Membuka "${req.resolution.matchedDoc.title}" langsung dari akun (0 duplikat).`
              : `Opened "${req.resolution.matchedDoc.title}" directly from workspace (0 duplicate).`
          );
          return;
        }
        if (choice === 'open_local_readonly') {
          setPendingVzImport(null);
          openVzPackageInLocalReadOnlyMode(req.parsed, req.fileName);
          return;
        }
        if (choice === 'update_existing' && req.resolution.matchedDoc) {
          await uploadAndOpenVzPackage(req.parsed, { updateTargetDoc: req.resolution.matchedDoc });
          setPendingVzImport(null);
          return;
        }
        if (choice === 'upload_as_new') {
          await uploadAndOpenVzPackage(req.parsed);
          setPendingVzImport(null);
        }
      } catch (err) {
        showActionToast(
          err instanceof Error
            ? err.message
            : lang === 'id'
            ? 'Gagal memproses berkas .vz*.'
            : 'Failed to process .vz* file.'
        );
      } finally {
        setVzImportBusy(false);
      }
    },
    [
      clearSpecialPathIfNeeded,
      handleOpenDocument,
      lang,
      openVzPackageInLocalReadOnlyMode,
      pendingVzImport,
      showActionToast,
      uploadAndOpenVzPackage,
    ]
  );

  // Unified smart importer for 17 native .vz* ZIP v2 files, .vzdesk cloud shortcuts, and legacy .vzdoc.json
  // Uses background Web Worker decompression, hash+structure deduplication, R2 asset upload, & Local Read-Only Mode.
  const handleImportVzEcosystemFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList || []);
      if (files.length === 0) return;

      setOnboardingTourOpen(false);
      const currentlyOffline =
        isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false);

      for (const file of files) {
        try {
          const buf = await file.arrayBuffer();
          const parsed = await parseVzEcosystemFileInBackground(new Uint8Array(buf), file.name);

          const hostValidation = validateVzImportForHostContext(parsed, hostContext, lang);
          if (!hostValidation.allowed) {
            showActionToast(hostValidation.reason);
            continue;
          }

          if (parsed.kind === 'shortcut') {
            const { shortcut } = parsed;
            if (hostValidation.redirectShortcutUrl && hostValidation.redirectSubdomain) {
              const isLiveSubdomain =
                typeof window !== 'undefined' &&
                window.location.hostname.toLowerCase().endsWith('.vz.gay');
              showActionToast(
                lang === 'id'
                  ? `Pintasan .vzdesk mengarahkan otomatis ke ${hostValidation.redirectSubdomain}...`
                  : `Redirecting .vzdesk shortcut to ${hostValidation.redirectSubdomain}...`
              );
              if (isLiveSubdomain) {
                window.location.assign(hostValidation.redirectShortcutUrl);
                return;
              }
              navigateToHost(hostValidation.redirectSubdomain);
            }
            const localMatch = documentsRef.current.find((d) => d.id === shortcut.docId);
            if (localMatch) {
              clearSpecialPathIfNeeded();
              handleOpenDocument(localMatch);
              showActionToast(
                lang === 'id'
                  ? `Pintasan .vzdesk membuka "${localMatch.title}" (${shortcut.subdomain}).`
                  : `Opened .vzdesk shortcut "${localMatch.title}" (${shortcut.subdomain}).`
              );
            } else {
              setVzShortcutPrompt(shortcut);
              showActionToast(
                lang === 'id'
                  ? `Pintasan .vzdesk siap dibuka di ${shortcut.subdomain}.`
                  : `Ready to open .vzdesk shortcut on ${shortcut.subdomain}.`
              );
            }
            continue;
          }

          if (parsed.restoredDoc.patch.docSettings?.citations?.items?.length) {
            syncRestoredCitationsToLocalLibrary(
              parsed.restoredDoc.patch.docSettings.citations.items
            );
          }

          // When offline or unauthenticated, immediately open in Local Read-Only Mode without failing on upload!
          if (currentlyOffline || !user) {
            openVzPackageInLocalReadOnlyMode(parsed, file.name);
            continue;
          }

          // Hydrate any matching candidate workspace doc before checking SHA-256 diff so we don't get false diffs
          const sourceId = parsed.kind === 'package' ? parsed.manifest.sourceDocId : undefined;
          let currentWorkspaceDocs = documentsRef.current;
          const unhydratedCandidate = currentWorkspaceDocs.find(
            (d) =>
              !d.deletedAt &&
              d.type === parsed.restoredDoc.type &&
              d.payloadHydrated === false &&
              ((sourceId && d.id === sourceId) ||
                d.title.trim().toLowerCase() === (parsed.restoredDoc.title || '').trim().toLowerCase())
          );
          if (unhydratedCandidate) {
            const hydrated = await ensureDocumentHydrated(unhydratedCandidate);
            currentWorkspaceDocs = currentWorkspaceDocs.map((d) =>
              d.id === hydrated.id ? hydrated : d
            );
          }

          // Verify hash + structure + ownership/permissions against workspace to prevent duplicates
          const resolution = await resolveVzPackageAgainstWorkspace(
            parsed,
            currentWorkspaceDocs,
            user ? { sub: user.sub, email: user.email, name: user.name } : null
          );

          // 1. Owned or Shared-with-Edit & identical hash -> open existing document directly (0 duplicate, 0 upload!)
          if (
            (resolution.kind === 'owned_exact' || resolution.kind === 'shared_edit_exact') &&
            resolution.matchedDoc
          ) {
            clearSpecialPathIfNeeded();
            handleOpenDocument(resolution.matchedDoc);
            showActionToast(
              lang === 'id'
                ? `Berkas "${resolution.matchedDoc.title}" identik dengan ruang kerja — dibuka langsung tanpa duplikat.`
                : `"${resolution.matchedDoc.title}" matches your workspace — opened directly with zero duplicate.`
            );
            continue;
          }

          // 2. Brand-new file not in workspace yet -> open directly in editor without unnecessary modal friction!
          if (resolution.kind === 'external_new') {
            await uploadAndOpenVzPackage(parsed);
            continue;
          }

          // 3. Existing document has differences (owned_modified / shared_edit_modified) or is shared_view_only -> show Side-by-Side Diff modal!
          setPendingVzImport({
            fileName: file.name,
            parsed,
            resolution,
            isOffline: currentlyOffline,
          });
          break;
        } catch (err) {
          showActionToast(
            err instanceof Error
              ? `Gagal mengimpor ${file.name}: ${err.message}`
              : `Gagal mengimpor ${file.name}.`
          );
        }
      }
    },
    [
      clearSpecialPathIfNeeded,
      ensureDocumentHydrated,
      handleOpenDocument,
      hostContext,
      isOffline,
      lang,
      navigateToHost,
      openVzPackageInLocalReadOnlyMode,
      showActionToast,
      uploadAndOpenVzPackage,
      user,
    ]
  );

  // Deep-link support for .vzdesk cloud shortcuts: https://<app>.vz.gay/?doc=<docId>
  useEffect(() => {
    if (handledDocQueryRef.current || loading || documents.length === 0) return;
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const targetDocId = params.get('doc')?.trim();
    if (!targetDocId) return;
    const matched = documents.find((d) => d.id === targetDocId);
    if (matched) {
      handledDocQueryRef.current = true;
      handleOpenDocument(matched);
    }
  }, [documents, loading, handleOpenDocument]);

  // PWA File Handling API consumer (window.launchQueue) for double-clicking .vz* / .vzdesk in OS
  // Strictly blocks .json / .vzdoc.json / .vdoc.json so developer .json files are never hijacked by the PWA.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const win = window as unknown as {
      launchQueue?: {
        setConsumer: (
          cb: (launchParams: { files?: Array<{ getFile: () => Promise<File> }> }) => void
        ) => void;
      };
    };
    if (!win.launchQueue || typeof win.launchQueue.setConsumer !== 'function') return;
    win.launchQueue.setConsumer(async (launchParams) => {
      if (!launchParams?.files || launchParams.files.length === 0) return;
      const loadedFiles: File[] = [];
      for (const handle of launchParams.files) {
        try {
          const f = await handle.getFile();
          if (f) loadedFiles.push(f);
        } catch {
          // Ignore unreadable handle
        }
      }
      if (loadedFiles.length === 0) return;

      const { allowed, blockedJson } = partitionPwaOsLaunchFiles(loadedFiles);
      if (blockedJson.length > 0) {
        showActionToast(
          lang === 'id'
            ? 'Klik ganda OS untuk berkas .json / .vzdoc.json / .vdoc.json diblokir agar tidak mengganggu file coding developer. Buka arsip warisan .vzdoc.json lewat tombol Impor di dalam aplikasi.'
            : 'OS double-click is blocked for .json / .vzdoc.json / .vdoc.json files to avoid conflicting with developer JSON files. Use the in-app Import button for legacy .vzdoc.json archives.'
        );
      }
      if (allowed.length > 0) {
        if (loading) {
          pendingLaunchFilesRef.current.push(...allowed);
        } else {
          await handleImportVzEcosystemFiles(allowed);
        }
      }
    });
  }, [handleImportVzEcosystemFiles, lang, loading, showActionToast]);

  // Drain any OS launchQueue files that arrived while workspace auth/documents were still initializing
  useEffect(() => {
    if (loading || pendingLaunchFilesRef.current.length === 0) return;
    const queued = [...pendingLaunchFilesRef.current];
    pendingLaunchFilesRef.current = [];
    void handleImportVzEcosystemFiles(queued);
  }, [loading, documents.length, handleImportVzEcosystemFiles]);

  // Global drag-and-drop overlay for .vz* / .vzdesk / .vzdoc.json files
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hasFileTransfer = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types || []).includes('Files');

    const handleDragEnter = (e: DragEvent) => {
      if (!hasFileTransfer(e)) return;
      vzDragDepthRef.current += 1;
      setVzDragActive(true);
    };
    const handleDragOver = (e: DragEvent) => {
      if (!hasFileTransfer(e)) return;
      e.preventDefault();
    };
    const handleDragLeave = (e: DragEvent) => {
      if (!hasFileTransfer(e)) return;
      vzDragDepthRef.current = Math.max(0, vzDragDepthRef.current - 1);
      if (vzDragDepthRef.current === 0) {
        setVzDragActive(false);
      }
    };
    const handleDrop = (e: DragEvent) => {
      vzDragDepthRef.current = 0;
      setVzDragActive(false);
      const dropped = Array.from(e.dataTransfer?.files || []);
      const vzFiles = dropped.filter((f) => isSupportedVzEcosystemFileName(f.name));
      if (vzFiles.length > 0) {
        e.preventDefault();
        void handleImportVzEcosystemFiles(vzFiles);
      }
    };

    window.addEventListener('dragenter', handleDragEnter);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('drop', handleDrop);
    return () => {
      window.removeEventListener('dragenter', handleDragEnter);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('drop', handleDrop);
    };
  }, [handleImportVzEcosystemFiles]);

  const handleInsertCitationIntoDoc = useCallback(
    async (docId: string, citation: CitationItem, style: CitationStyleId) => {
      const target = documents.find((d) => d.id === docId);
      if (!target) return;
      const baseSettings = target.docSettings
        ? {
            ...createDefaultDocRichSettings(),
            ...target.docSettings,
          }
        : createDefaultDocRichSettings();
      const existingItems = baseSettings.citations.items || [];
      const alreadyExists = existingItems.some(
        (c) => c.bibtexKey === citation.bibtexKey || (citation.doi && c.doi === citation.doi)
      );
      const nextItems = alreadyExists ? existingItems : [...existingItems, citation];
      const idx = nextItems.findIndex((c) => c.bibtexKey === citation.bibtexKey) + 1;
      const inText = formatInTextCitation(citation, style, Math.max(1, idx));
      const nextContent = `${(target.docContent || '').trimEnd()} ${inText}\n`;
      const nextSettings = {
        ...baseSettings,
        citations: {
          ...baseSettings.citations,
          style,
          items: nextItems,
        },
      };

      setDocuments((prev) =>
        prev.map((d) =>
          d.id === docId
            ? { ...d, docContent: nextContent, docSettings: nextSettings, updatedAt: new Date().toISOString() }
            : d
        )
      );
      pendingPatchesRef.current.set(docId, {
        ...(pendingPatchesRef.current.get(docId) || {}),
        docContent: nextContent,
        docSettings: nextSettings,
      });
      await flushDocumentSave(docId);
    },
    [documents, flushDocumentSave]
  );

  const handleCreateAcademicDocWithBibliography = useCallback(
    async (citations: CitationItem[], style: CitationStyleId) => {
      const bib = buildFormattedBibliographyMarkdown(citations, style, lang);
      const body =
        lang === 'id'
          ? `# Naskah Ilmiah — VZ Cite & VZ Docs\n\n## Abstrak\nTuliskan ringkasan penelitian Anda di sini.\n\n## 1. Pendahuluan\nLatar belakang riset dengan dukungan referensi terintegrasi dari \`cite.vz.gay\`.\n\n<!-- pagebreak -->\n\n## 2. Metodologi & Pembahasan\nUraikan metode penelitian dan temuan utama.\n\n${bib}\n`
          : `# Academic Manuscript — VZ Cite & VZ Docs\n\n## Abstract\nWrite your research summary here.\n\n## 1. Introduction\nResearch background backed by integrated references from \`cite.vz.gay\`.\n\n<!-- pagebreak -->\n\n## 2. Methodology & Discussion\nDetail your methodology and key findings.\n\n${bib}\n`;
      const settings = createDefaultDocRichSettings();
      settings.citations = {
        style,
        autoAppendBibliography: true,
        items: citations,
      };
      clearSpecialPathIfNeeded();
      await handleCreateDocument(
        'docs',
        lang === 'id' ? 'Naskah Ilmiah (VZ Cite)' : 'Academic Paper (VZ Cite)',
        {
          folder: 'Akademik · cite.vz.gay',
          docContent: body,
          docSettings: settings,
        }
      );
    },
    [clearSpecialPathIfNeeded, handleCreateDocument, lang]
  );

  const handleGlobalOfficeImport = useCallback(
    async (file: File | null) => {
      if (!file) return;
      try {
        const mode = getSavedConversionMode();
        const token = bearerToken || (await getAuth0AccessToken());
        const result = await convertFileWithDualMode(file, {
          mode,
          bearerToken: token,
        });
        if (!result.ok || !result.converted) {
          showActionToast(
            (lang === 'id' ? result.errorId : result.errorEn) ||
              (lang === 'id'
                ? 'Gagal mengonversi berkas Office/LibreOffice.'
                : 'Failed to convert Office/LibreOffice file.')
          );
          return;
        }
        clearSpecialPathIfNeeded();
        showActionToast(result.converted.conversionSummary[lang]);
        await handleCreateDocument(result.converted.targetType, result.converted.title, {
          folder: `Konversi ${result.converted.sourceFormatLabel}`,
          ...result.converted.payload,
        });
      } catch (err) {
        showActionToast(
          err instanceof Error
            ? err.message
            : lang === 'id'
            ? 'Gagal mengonversi berkas Office/LibreOffice/.diary.'
            : 'Failed to convert Office/LibreOffice/.diary file.'
        );
      }
    },
    [bearerToken, clearSpecialPathIfNeeded, getAuth0AccessToken, handleCreateDocument, lang, showActionToast]
  );

  const handleToggleStar = async (doc: DeskDocument) => {
    const prevStarred = doc.starred;
    const nextStarred = !prevStarred;
    setDocuments((prev) =>
      prev.map((d) => (d.id === doc.id ? { ...d, starred: nextStarred } : d))
    );
    try {
      const token = bearerToken || (await getAuth0AccessToken());
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/api/documents/${doc.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ starred: nextStarred }),
      });
      if (!res.ok) {
        throw new Error('Star update failed');
      }
    } catch {
      setDocuments((prev) =>
        prev.map((d) => (d.id === doc.id ? { ...d, starred: prevStarred } : d))
      );
      showActionToast(
        lang === 'id'
          ? 'Gagal memperbarui status bintang dokumen.'
          : 'Failed to update star status.'
      );
    }
  };

  const handleDuplicateDocument = async (doc: DeskDocument) => {
    const source = doc.payloadHydrated === false ? await ensureDocumentHydrated(doc) : doc;
    await handleCreateDocument(source.type, `${source.title} (Copy)`, {
      folder: source.folder,
      docContent: source.docContent,
      sheetData: source.sheetData,
      presentationData: source.presentationData,
      flowchartData: source.flowchartData,
      formData: source.formData,
      diaryData: source.diaryData,
      pressData: source.pressData,
      drawData: source.drawData,
      craftData: source.craftData,
      designData: source.designData,
      motionData: source.motionData,
      mathData: source.mathData,
      ekonometricsData: source.ekonometricsData,
      metricsData: source.metricsData,
      chatData: source.chatData,
      groupsData: source.groupsData,
      contactsData: source.contactsData,
      docSettings: source.docSettings,
    });
  };

  // Soft-delete moves document into 14-day Recycle Bin
  const handleDeleteDocument = async (doc: DeskDocument) => {
    const prevDocs = documents;
    const prevTrashed = trashedDocuments;
    const prevActiveId = activeDocId;
    const prevActiveView = activeView;
    const deletedAt = new Date().toISOString();
    const purgeAt = computeRecycleBinPurgeDate(deletedAt);

    setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
    setTrashedDocuments((prev) => [{ ...doc, deletedAt, purgeAt }, ...prev]);
    if (activeDocId === doc.id) {
      setActiveDocId(null);
      setActiveView('home');
    }

    try {
      const token = bearerToken || (await getAuth0AccessToken());
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/api/documents/${doc.id}`, { method: 'DELETE', headers });
      if (!res.ok) {
        throw new Error('Delete failed');
      }
      showActionToast(
        lang === 'id'
          ? 'Dokumen dipindahkan ke Recycle Bin (disimpan 14 hari sebelum dihapus permanen).'
          : 'Document moved to Recycle Bin (kept for 14 days before permanent removal).'
      );
    } catch {
      setDocuments(prevDocs);
      setTrashedDocuments(prevTrashed);
      setActiveDocId(prevActiveId);
      setActiveView(prevActiveView);
      showActionToast(
        lang === 'id'
          ? 'Gagal memindahkan dokumen ke Recycle Bin. Periksa hak akses atau koneksi Anda.'
          : 'Failed to move document to Recycle Bin. Please check permissions or connection.'
      );
    }
  };

  const handleRestoreTrashedDoc = async (docId: string) => {
    const token = bearerToken || (await getAuth0AccessToken());
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/documents/${docId}/restore`, { method: 'POST', headers });
    if (!res.ok) {
      showActionToast(lang === 'id' ? 'Gagal memulihkan dokumen.' : 'Failed to restore document.');
      return;
    }
    const data = (await res.json()) as { document?: DeskDocument };
    const restored = data.document || trashedDocuments.find((d) => d.id === docId);
    setTrashedDocuments((prev) => prev.filter((d) => d.id !== docId));
    if (restored) {
      const clean = { ...restored, deletedAt: undefined, purgeAt: undefined };
      setDocuments((prev) => [clean, ...prev.filter((d) => d.id !== docId)]);
    }
    showActionToast(lang === 'id' ? 'Dokumen berhasil dipulihkan.' : 'Document restored.');
  };

  const handlePermanentDeleteDoc = async (docId: string) => {
    const token = bearerToken || (await getAuth0AccessToken());
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/documents/${docId}?permanent=true`, { method: 'DELETE', headers });
    if (!res.ok) {
      showActionToast(lang === 'id' ? 'Gagal menghapus permanen.' : 'Failed to permanently delete.');
      return;
    }
    setTrashedDocuments((prev) => prev.filter((d) => d.id !== docId));
    showActionToast(lang === 'id' ? 'Dokumen dihapus secara permanen.' : 'Document permanently deleted.');
  };

  const handleEmptyTrash = async (confirmation: string, scopedDocType?: DeskDocType) => {
    const trimmed = confirmation.trim();
    const token = bearerToken || (await getAuth0AccessToken());

    if (scopedDocType) {
      const targetDocs = trashedDocuments.filter((d) => d.type === scopedDocType);
      const authHeaders: Record<string, string> = {};
      if (token) authHeaders.Authorization = `Bearer ${token}`;
      for (const target of targetDocs) {
        const res = await fetch(`/api/documents/${target.id}?permanent=true`, {
          method: 'DELETE',
          headers: authHeaders,
        });
        if (!res.ok) {
          throw new Error(
            lang === 'id'
              ? `Gagal menghapus permanen berkas ${target.title}.`
              : `Failed to permanently delete ${target.title}.`
          );
        }
      }
      setTrashedDocuments((prev) => prev.filter((d) => d.type !== scopedDocType));
      showActionToast(
        lang === 'id'
          ? 'Tempat Sampah layanan ini telah dikosongkan.'
          : 'Recycle Bin for this app has been emptied.'
      );
      return;
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/trash/empty?confirmText=${encodeURIComponent(trimmed)}`, {
      method: 'DELETE',
      headers,
      body: JSON.stringify({ confirmText: trimmed, confirmation: trimmed }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || 'Gagal mengosongkan Recycle Bin.');
    }
    setTrashedDocuments([]);
    showActionToast(lang === 'id' ? 'Recycle Bin telah dikosongkan.' : 'Recycle Bin emptied.');
  };

  const handleMoveDocToFolder = async (doc: DeskDocument, folder: string) => {
    setDocuments((prev) => prev.map((d) => (d.id === doc.id ? { ...d, folder } : d)));
    const token = bearerToken || (await getAuth0AccessToken());
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/documents/${doc.id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ folder }),
    });
    if (!res.ok) {
      showActionToast(lang === 'id' ? 'Gagal memindahkan folder.' : 'Failed to move folder.');
    } else {
      handleCreateFolder(folder);
      showActionToast(
        lang === 'id'
          ? `Berkas dipindahkan ke folder "${folder}".`
          : `Moved file to folder "${folder}".`
      );
    }
  };

  const handleRenameDocument = async (doc: DeskDocument, newTitle: string) => {
    const clean = newTitle.trim().slice(0, 140);
    if (!clean || clean === doc.title) return;
    const prevTitle = doc.title;
    setDocuments((prev) => prev.map((d) => (d.id === doc.id ? { ...d, title: clean } : d)));
    try {
      const token = bearerToken || (await getAuth0AccessToken());
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/api/documents/${doc.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ title: clean }),
      });
      if (!res.ok) throw new Error('Rename failed');
      const data = (await res.json().catch(() => ({}))) as { document?: DeskDocument };
      if (data.document) {
        setDocuments((prev) => prev.map((d) => (d.id === doc.id ? data.document! : d)));
      }
      showActionToast(
        lang === 'id' ? `Nama berkas diubah menjadi "${clean}".` : `Renamed file to "${clean}".`
      );
    } catch {
      setDocuments((prev) => prev.map((d) => (d.id === doc.id ? { ...d, title: prevTitle } : d)));
      showActionToast(lang === 'id' ? 'Gagal mengganti nama berkas.' : 'Failed to rename file.');
    }
  };

  const handleMoveDocToBucket = async (doc: DeskDocument, bucketId: string | null) => {
    const prevBucketId = doc.sharedBucketId;
    setDocuments((prev) =>
      prev.map((d) =>
        d.id === doc.id ? { ...d, sharedBucketId: bucketId || undefined } : d
      )
    );
    try {
      const token = bearerToken || (await getAuth0AccessToken());
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/api/documents/${doc.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ sharedBucketId: bucketId }),
      });
      if (!res.ok) throw new Error('Bucket move failed');
      const data = (await res.json().catch(() => ({}))) as { document?: DeskDocument };
      if (data.document) {
        setDocuments((prev) => prev.map((d) => (d.id === doc.id ? data.document! : d)));
      }
      const targetBucket = bucketId ? sharedBuckets.find((b) => b.id === bucketId) : null;
      showActionToast(
        targetBucket
          ? lang === 'id'
            ? `Berkas dipindahkan ke Ember Bersama "${targetBucket.name}".`
            : `Moved file to Shared Bucket "${targetBucket.name}".`
          : lang === 'id'
          ? 'Berkas dikembalikan ke Drive Pribadi.'
          : 'Moved file back to Personal Drive.'
      );
    } catch {
      setDocuments((prev) =>
        prev.map((d) => (d.id === doc.id ? { ...d, sharedBucketId: prevBucketId } : d))
      );
      showActionToast(
        lang === 'id'
          ? 'Gagal memindahkan berkas ke Ember Bersama.'
          : 'Failed to move file to Shared Bucket.'
      );
    }
  };

  const handleRenameFolder = async (oldFolder: string, newFolder: string) => {
    const cleanNew = newFolder.trim().slice(0, 80);
    if (!cleanNew || cleanNew === oldFolder) return;
    setCustomFolders((prev) => {
      const next = Array.from(new Set(prev.map((f) => (f === oldFolder ? cleanNew : f))));
      if (!next.includes(cleanNew)) next.push(cleanNew);
      try {
        window.localStorage.setItem(customFoldersStorageKey, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
    const affected = documents.filter((d) => (d.folder || 'Workspace') === oldFolder);
    for (const d of affected) {
      await handleMoveDocToFolder(d, cleanNew);
    }
    showActionToast(
      lang === 'id'
        ? `Folder "${oldFolder}" diubah menjadi "${cleanNew}".`
        : `Folder "${oldFolder}" renamed to "${cleanNew}".`
    );
  };

  const handleBatchMoveFolder = async (docsToMove: DeskDocument[], folder: string) => {
    for (const doc of docsToMove) {
      await handleMoveDocToFolder(doc, folder);
    }
  };

  const handleBatchMoveBucket = async (docsToMove: DeskDocument[], bucketId: string | null) => {
    for (const doc of docsToMove) {
      await handleMoveDocToBucket(doc, bucketId);
    }
  };

  const handleBatchDeleteDocs = async (docsToDelete: DeskDocument[]) => {
    for (const doc of docsToDelete) {
      await handleDeleteDocument(doc);
    }
  };

  const handleCopySharedDocument = async (doc: DeskDocument) => {
    const token = bearerToken || (await getAuth0AccessToken());
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/documents/${doc.id}/copy`, { method: 'POST', headers });
    const data = (await res.json().catch(() => ({}))) as { document?: DeskDocument; error?: string };
    if (!res.ok || !data.document) {
      showActionToast(
        data.error || (lang === 'id' ? 'Penyalinan berkas dibatasi oleh pemilik.' : 'Copying is disabled by owner.')
      );
      return;
    }
    setDocuments((prev) => [data.document!, ...prev]);
    showActionToast(
      lang === 'id' ? 'Salinan pribadi berhasil dibuat di Semua Berkas.' : 'Personal copy created in All Files.'
    );
  };

  const handleAddShortcutSharedDocument = async (doc: DeskDocument) => {
    const token = bearerToken || (await getAuth0AccessToken());
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/documents/${doc.id}/shortcut`, { method: 'POST', headers });
    const data = (await res.json().catch(() => ({}))) as { document?: DeskDocument; error?: string };
    if (!res.ok || !data.document) {
      showActionToast(
        data.error || (lang === 'id' ? 'Pintasan dibatasi oleh pemilik.' : 'Shortcuts are disabled by owner.')
      );
      return;
    }
    setDocuments((prev) => [data.document!, ...prev]);
    showActionToast(
      lang === 'id' ? 'Pintasan ditambahkan ke ruang kerja Anda.' : 'Shortcut added to your workspace.'
    );
  };

  const handleCreateBucket = async (payload: {
    name: string;
    description: string;
    color: string;
    memberEmails: string[];
    memberGroupIds: string[];
  }) => {
    const token = bearerToken || (await getAuth0AccessToken());
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch('/api/buckets', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      showActionToast(lang === 'id' ? 'Gagal membuat Ember Bersama.' : 'Failed to create Shared Bucket.');
      return;
    }
    const data = (await res.json()) as { bucket: SharedBucket };
    setSharedBuckets((prev) => [data.bucket, ...prev]);
    showActionToast(lang === 'id' ? 'Ember Bersama dibuat.' : 'Shared Bucket created.');
  };

  const handleUpdateBucket = async (
    bucketId: string,
    payload: {
      name: string;
      description: string;
      color: string;
      memberEmails: string[];
      memberGroupIds: string[];
    }
  ) => {
    const token = bearerToken || (await getAuth0AccessToken());
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/buckets/${bucketId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { bucket?: SharedBucket; error?: string };
    if (!res.ok || !data.bucket) {
      showActionToast(
        data.error ||
          (lang === 'id'
            ? 'Gagal memperbarui izin Ember Bersama.'
            : 'Failed to update Shared Bucket permissions.')
      );
      return;
    }
    setSharedBuckets((prev) => prev.map((b) => (b.id === data.bucket!.id ? data.bucket! : b)));
    showActionToast(
      lang === 'id'
        ? 'Izin & anggota Ember Bersama berhasil diperbarui.'
        : 'Shared Bucket permissions & members updated.'
    );
  };

  const handleDeleteBucket = async (bucketId: string) => {
    const token = bearerToken || (await getAuth0AccessToken());
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/buckets/${bucketId}`, { method: 'DELETE', headers });
    if (res.ok) {
      setSharedBuckets((prev) => prev.filter((b) => b.id !== bucketId));
    }
  };

  const handleCreateDocInBucket = async (
    bucketId: string,
    type: DeskDocType,
    docsProfile?: DocProfileMode
  ) => {
    const bucket = sharedBuckets.find((b) => b.id === bucketId);
    await handleCreateDocumentWithProfile(type, docsProfile, {
      sharedBucketId: bucketId,
      folder: bucket ? `Ember: ${bucket.name}` : 'Ember Bersama',
    });
  };

  const handleSaveSharing = async (docId: string, policy: SharePolicy): Promise<DeskDocument> => {
    const token = bearerToken || (await getAuth0AccessToken());
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/documents/${docId}/sharing`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        ...policy,
        actor: user
          ? {
              name: user.name,
              email: user.email,
              color: user.color,
            }
          : undefined,
      }),
    });
    const data = (await res.json()) as { document?: DeskDocument; error?: string };
    if (!res.ok || !data.document) {
      throw new Error(data.error || 'Gagal menyimpan kebijakan akses.');
    }
    setDocuments((prev) =>
      prev.map((d) => (d.id === data.document!.id ? data.document! : d))
    );
    return data.document;
  };

  const handleTransferOwnership = async (
    docId: string,
    payload: TransferOwnershipPayload
  ): Promise<DeskDocument> => {
    const token = bearerToken || (await getAuth0AccessToken());
    const isLocalPreviewNoToken =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
      !token;

    if (isLocalPreviewNoToken) {
      const targetDoc = documentsRef.current.find((d) => d.id === docId);
      if (!targetDoc) {
        throw new Error(lang === 'id' ? 'Berkas tidak ditemukan.' : 'Document not found.');
      }
      const updated = applyOwnershipTransfer(targetDoc, {
        targetEmail: payload.targetEmail,
        targetName: payload.targetName,
        keepPreviousOwnerAsEditor: payload.keepPreviousOwnerAsEditor !== false,
        actorName: user?.name,
        actorEmail: user?.email,
        actorColor: user?.color,
      });
      setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      return updated;
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/documents/${docId}/transfer-ownership`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...payload,
        actor: user
          ? {
              name: user.name,
              email: user.email,
              color: user.color,
            }
          : undefined,
      }),
    });
    const data = (await res.json()) as { document?: DeskDocument; error?: string };
    if (!res.ok || !data.document) {
      throw new Error(
        data.error ||
          (lang === 'id'
            ? 'Gagal mentransfer kepemilikan berkas.'
            : 'Failed to transfer file ownership.')
      );
    }
    setDocuments((prev) =>
      prev.map((d) => (d.id === data.document!.id ? data.document! : d))
    );
    return data.document;
  };

  const handleUpdateDocumentTags = async (doc: DeskDocument, rawTags: string[]) => {
    const tags = sanitizeDocumentTags(rawTags);
    const nowIso = new Date().toISOString();
    setDocuments((prev) =>
      prev.map((d) => (d.id === doc.id ? { ...d, tags, updatedAt: nowIso } : d))
    );

    if (isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      const mergedPending = {
        ...(pendingPatchesRef.current.get(doc.id) || {}),
        tags,
      };
      pendingPatchesRef.current.set(doc.id, mergedPending);
      setQueuedSyncCount(pendingPatchesRef.current.size);
      return;
    }

    try {
      const token = bearerToken || (await getAuth0AccessToken());
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/api/documents/${doc.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          tags,
          clientId: clientIdRef.current,
          actor: user
            ? { name: user.name, email: user.email, color: user.color }
            : undefined,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { document?: DeskDocument };
        if (data.document) {
          setDocuments((prev) =>
            prev.map((d) => (d.id === data.document!.id ? data.document! : d))
          );
        }
      }
    } catch {
      const mergedPending = {
        ...(pendingPatchesRef.current.get(doc.id) || {}),
        tags,
      };
      pendingPatchesRef.current.set(doc.id, mergedPending);
      setQueuedSyncCount(pendingPatchesRef.current.size);
    }
  };

  const handleShareCitationLibrary = async (
    citations: CitationItem[],
    style: CitationStyleId,
    customTitle?: string
  ) => {
    if (!user) return;
    const payload = buildCitationSharePayload(citations, style, customTitle);
    const token = bearerToken || (await getAuth0AccessToken());
    const isLocalPreviewNoToken =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
      !token;

    if (isLocalPreviewNoToken) {
      const nowIso = new Date().toISOString();
      const localCiteDoc: DeskDocument = {
        id: `cite-${Math.random().toString(36).slice(2, 10)}`,
        type: 'docs',
        title: payload.title,
        folder: payload.folder,
        tags: payload.tags,
        starred: false,
        version: 1,
        ownerSub: user.sub,
        ownerName: user.name,
        ownerEmail: user.email,
        createdAt: nowIso,
        updatedAt: nowIso,
        sharing: createDefaultSharePolicy(`tok_${Math.random().toString(36).slice(2, 12)}`),
        docContent: payload.docContent,
        docSettings: payload.docSettings,
      };
      setDocuments((prev) => [localCiteDoc, ...prev]);
      setShareDocId(localCiteDoc.id);
      return;
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch('/api/documents', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        type: 'docs',
        title: payload.title,
        folder: payload.folder,
        tags: payload.tags,
        ownerName: user.name,
        ownerEmail: user.email,
        ownerColor: user.color,
        docContent: payload.docContent,
        docSettings: payload.docSettings,
      }),
    });
    const data = (await res.json()) as { document?: DeskDocument; error?: string };
    if (!res.ok || !data.document) {
      throw new Error(
        data.error ||
          (lang === 'id'
            ? 'Gagal membuat berkas pustaka sitasi.'
            : 'Failed to create citation library file.')
      );
    }
    setDocuments((prev) => [data.document!, ...prev]);
    setShareDocId(data.document.id);
  };

  const resolveUnifiedLogAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const token = bearerToken || (await getAuth0AccessToken());
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [bearerToken, getAuth0AccessToken]);

  const refreshUnifiedLogsFromServer = useCallback(async () => {
    setLoadingUnifiedLogs(true);
    try {
      const authHeaders = await resolveUnifiedLogAuthHeaders();
      const data = await fetchUnifiedLogsFromServer({ authHeaders, limit: 150 });
      if (data) {
        setUnifiedLogs(mergeUnifiedLogEvents(data.events, loadPendingLogQueue(activeUserScope)));
        setUnifiedLogStats(data.stats);
      }
    } catch {
      // Offline — keep merged local queue visible
    } finally {
      setLoadingUnifiedLogs(false);
    }
  }, [activeUserScope, resolveUnifiedLogAuthHeaders]);

  const flushPendingLogQueue = useCallback(async () => {
    const queued = loadPendingLogQueue(activeUserScope);
    if (queued.length === 0) return;
    try {
      const authHeaders = await resolveUnifiedLogAuthHeaders();
      const res = await pushUnifiedLogEventsToServer({
        authHeaders,
        events: queued,
      });
      if (res && res.syncedIds.length > 0) {
        const syncedSet = new Set(res.syncedIds);
        const remaining = queued.filter((q) => !syncedSet.has(q.id));
        savePendingLogQueue(activeUserScope, remaining);
        setPendingLogQueue(remaining);
        await refreshUnifiedLogsFromServer();
      }
    } catch {
      // Keep queued offline until next reconnect
    }
  }, [activeUserScope, refreshUnifiedLogsFromServer, resolveUnifiedLogAuthHeaders]);

  const recordUnifiedClientEvent = useCallback(
    async (
      eventInput: Omit<UnifiedAuditLogEvent, 'id' | 'masterId' | 'ownerSub' | 'createdAt'> & {
        id?: string;
        createdAt?: string;
      }
    ) => {
      const nowIso = eventInput.createdAt || new Date().toISOString();
      const eventId =
        eventInput.id ||
        `ulog_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const localEvt: UnifiedAuditLogEvent = {
        ...eventInput,
        id: eventId,
        masterId: `${eventInput.domain}:${eventInput.entityId || 'root'}`,
        ownerSub: activeUserScope,
        createdAt: nowIso,
        syncStatus: 'queued_offline',
      };

      // Optimistically render immediately
      setUnifiedLogs((prev) => mergeUnifiedLogEvents(prev, [localEvt]));

      try {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          throw new Error('offline');
        }
        const authHeaders = await resolveUnifiedLogAuthHeaders();
        const res = await pushUnifiedLogEventsToServer({
          authHeaders,
          events: [localEvt],
        });
        if (!res || res.events.length === 0) {
          throw new Error('server_rejected');
        }
        setUnifiedLogs((prev) =>
          mergeUnifiedLogEvents(
            [...res.events, ...prev.filter((e) => e.id !== eventId)],
            loadPendingLogQueue(activeUserScope)
          )
        );
      } catch {
        const nextQueue = enqueuePendingLogEvent(loadPendingLogQueue(activeUserScope), localEvt);
        savePendingLogQueue(activeUserScope, nextQueue);
        setPendingLogQueue(nextQueue);
      }
    },
    [activeUserScope, resolveUnifiedLogAuthHeaders]
  );

  // Auto-load unified logs on sign-in or when opening Export History view, and auto-flush offline queue on reconnect
  useEffect(() => {
    void refreshUnifiedLogsFromServer();
  }, [activeUserScope, refreshUnifiedLogsFromServer]);

  useEffect(() => {
    if (activeView === 'export_history') {
      void flushPendingLogQueue().then(() => refreshUnifiedLogsFromServer());
    }
  }, [activeView, flushPendingLogQueue, refreshUnifiedLogsFromServer]);

  useEffect(() => {
    if (!isOffline && pendingLogQueue.length > 0) {
      void flushPendingLogQueue();
    }
  }, [isOffline, pendingLogQueue.length, flushPendingLogQueue]);

  // Global download observer: automatically logs ALL file exports across all 17 apps, Cite, Vault, & Log Exports
  useEffect(() => {
    return registerDownloadObserver((dl) => {
      const classified = classifyExportFile(dl.fileName, dl.mimeType);
      // PDF Print Preview exports already record richer template metadata via handleRecordPdfExport
      if (classified.category === 'pdf' && !dl.sourceFeature) return;

      const currentDoc = activeDocId
        ? documentsRef.current.find((d) => d.id === activeDocId)
        : undefined;
      const docId = dl.docId || currentDoc?.id;
      const docTitle = dl.docTitle || currentDoc?.title || dl.fileName;
      const docType = dl.docType || currentDoc?.type;

      const isLogArchive = dl.category === 'log_archive' || classified.category === 'log_archive';
      void recordUnifiedClientEvent({
        domain: dl.sourceFeature === 'vault_anf' ? 'vault_anf' : 'export',
        actionCode: isLogArchive ? 'export_log_archive' : `export_${classified.format}`,
        storageStrategy: docId && !isLogArchive ? 'cow_symlink' : 'metadata_only',
        entityId: docId,
        docType,
        title: docTitle,
        category: dl.category || classified.category,
        format: classified.format,
        fileName: dl.fileName,
        mimeType: dl.mimeType,
        sizeBytes: dl.sizeBytes,
        recordCount: dl.recordCount,
        summaryNote:
          dl.summaryNote ||
          `${(dl.category || classified.category).toUpperCase()} (.${classified.format})`,
        actorName: user?.name || user?.email || 'VZ Desk User',
        actorEmail: user?.email,
      });
    });
  }, [activeDocId, recordUnifiedClientEvent, user]);

  const handleRecordPdfExport = useCallback(
    (entry: Omit<ExportHistoryEntry, 'id' | 'exportedAt'>) => {
      const generatedId = `pdfexp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const nowIso = new Date().toISOString();
      setExportHistory((prev) => {
        const next = appendExportHistoryEntry(prev, {
          ...entry,
          id: generatedId,
          exportedAt: nowIso,
          category: 'pdf',
          format: 'pdf',
          sourceFeature: 'export',
        });
        saveExportHistory(activeUserScope, next);
        return next;
      });
      void recordUnifiedClientEvent({
        id: generatedId,
        createdAt: nowIso,
        domain: 'export',
        actionCode: 'export_pdf',
        storageStrategy: 'cow_symlink',
        entityId: entry.docId,
        docType: entry.docType,
        title: entry.docTitle,
        category: 'pdf',
        format: 'pdf',
        fileName: entry.fileName,
        mimeType: 'application/pdf',
        summaryNote: `${entry.templateId} · ${entry.paperSize} · ${entry.pageCount} pg${
          entry.watermarkText ? ` · WM: ${entry.watermarkText}` : ''
        }`,
        metaDelta: {
          templateId: entry.templateId,
          paperSize: entry.paperSize,
          orientation: entry.orientation,
          pageCount: entry.pageCount,
          watermarkText: entry.watermarkText,
        },
        actorName: user?.name || user?.email || 'VZ Desk User',
        actorEmail: user?.email,
      });
    },
    [activeUserScope, recordUnifiedClientEvent, user]
  );

  const handleRedownloadExportEntry = useCallback(
    async (entry: ExportHistoryEntry) => {
      const targetDoc =
        documentsRef.current.find((d) => d.id === entry.docId) || entry.docSnapshot;
      if (!targetDoc) {
        showActionToast(
          lang === 'id'
            ? 'Dokumen sumber tidak lagi tersedia untuk diunduh ulang.'
            : 'Source document is no longer available to re-download.'
        );
        return;
      }
      const savedOpts = entry.printOptions as unknown as PrintExportOptions;
      const res = await downloadDocumentAsPdf(targetDoc, savedOpts, lang);
      showActionToast(
        lang === 'id'
          ? `Berhasil mengunduh ulang ${res.fileName} (${res.pageCount} halaman).`
          : `Re-downloaded ${res.fileName} (${res.pageCount} pages).`
      );
    },
    [lang, showActionToast]
  );

  const handleOpenExportInPrintPreview = useCallback(
    (entry: ExportHistoryEntry) => {
      const targetDoc =
        documentsRef.current.find((d) => d.id === entry.docId) || entry.docSnapshot;
      if (!targetDoc) return;
      setPrintPreviewRequest({
        doc: targetDoc,
        overrides: entry.printOptions as Partial<PrintExportOptions>,
      });
    },
    []
  );

  const handleRestoreCowRevision = useCallback(
    async (docId: string, revId: string) => {
      try {
        const authHeaders = await resolveUnifiedLogAuthHeaders();
        const result = await reconstructDocumentCowRevision(docId, revId, authHeaders);
        if (!result?.document) {
          showActionToast(
            lang === 'id'
              ? 'Gagal merekonstruksi revisi CoW dari server.'
              : 'Failed to reconstruct CoW revision from server.'
          );
          return;
        }
        const rebuilt = result.document;
        const {
          id: _id,
          createdAt: _c,
          updatedAt: _u,
          version: _v,
          activityLog: _a,
          ...restorableFields
        } = rebuilt;
        setActiveDocId(docId);
        setActiveView('editor');
        setTimeout(() => {
          patchActiveDocument(restorableFields);
        }, 60);
        showActionToast(
          lang === 'id'
            ? `Berhasil merekonstruksi & memulihkan revisi CoW v${result.revision.version}.`
            : `Reconstructed & restored CoW revision v${result.revision.version}.`
        );
      } catch {
        showActionToast(
          lang === 'id'
            ? 'Tidak dapat memulihkan revisi CoW saat offline.'
            : 'Unable to restore CoW revision while offline.'
        );
      }
    },
    [lang, patchActiveDocument, resolveUnifiedLogAuthHeaders, showActionToast]
  );

  const handleRemoveExportHistoryEntry = useCallback(
    async (id: string, options?: { deleteCowDelta?: boolean }) => {
      const deleteCowDelta = Boolean(options?.deleteCowDelta);
      setExportHistory((prev) => {
        const next = removeExportHistoryEntry(prev, id);
        saveExportHistory(activeUserScope, next);
        return next;
      });
      setUnifiedLogs((prev) => prev.filter((e) => e.id !== id));
      const nextQueue = loadPendingLogQueue(activeUserScope).filter((e) => e.id !== id);
      savePendingLogQueue(activeUserScope, nextQueue);
      setPendingLogQueue(nextQueue);

      try {
        const headers = await resolveUnifiedLogAuthHeaders();
        const result = await deleteUnifiedLogEventOnServer(id, headers, { deleteCowDelta });
        if (result?.stats) {
          setUnifiedLogStats(result.stats);
        }
        if (result?.deletedCowRevId) {
          setUnifiedLogs((prev) =>
            prev.map((e) =>
              e.cowRevId === result.deletedCowRevId ? { ...e, cowRevId: undefined } : e
            )
          );
          showActionToast(
            lang === 'id'
              ? 'Catatan log & delta revisi CoW di DB dihapus dan disinkronkan ke riwayat versi berkas.'
              : 'Log entry & CoW revision delta deleted from DB and synced to file version history.'
          );
        } else {
          showActionToast(
            lang === 'id'
              ? 'Catatan log dihapus. Delta revisi CoW di dalam berkas tetap utuh.'
              : 'Log entry removed. Per-file CoW revision deltas remain intact.'
          );
        }
      } catch {
        showActionToast(
          lang === 'id'
            ? 'Catatan dihapus dari tampilan lokal.'
            : 'Record removed from local view.'
        );
      }
    },
    [activeUserScope, lang, resolveUnifiedLogAuthHeaders, showActionToast]
  );

  const handleClearExportHistory = useCallback(
    async (options?: { domain?: UnifiedLogDomain | 'all'; pruneCowDeltas?: boolean }) => {
      const domain: UnifiedLogDomain | 'all' = options?.domain ?? 'export';
      const pruneCowDeltas = Boolean(options?.pruneCowDeltas);

      if (domain === 'export' || domain === 'all') {
        setExportHistory([]);
        saveExportHistory(activeUserScope, []);
      }
      setUnifiedLogs((prev) =>
        prev.filter((e) => {
          if (e.domain === 'moderation') return true;
          if (domain === 'all') return false;
          return e.domain !== domain;
        })
      );
      const nextQueue = loadPendingLogQueue(activeUserScope).filter((e) => {
        if (e.domain === 'moderation') return true;
        if (domain === 'all') return false;
        return e.domain !== domain;
      });
      savePendingLogQueue(activeUserScope, nextQueue);
      setPendingLogQueue(nextQueue);

      try {
        const headers = await resolveUnifiedLogAuthHeaders();
        const result = await clearExportLogsOnServer(headers, domain, { pruneCowDeltas });
        if (result?.stats) {
          setUnifiedLogStats(result.stats);
        }
        if (pruneCowDeltas) {
          await refreshUnifiedLogsFromServer();
          const prunedCount = result?.prunedRevisions ?? 0;
          showActionToast(
            lang === 'id'
              ? prunedCount > 0
                ? `Log dibersihkan & ${prunedCount} delta revisi CoW lama di DB dipangkas (versi aktif terbaru setiap berkas tetap aman).`
                : 'Log dibersihkan. Tidak ada delta CoW lama tambahan untuk dipangkas (versi terbaru setiap berkas tetap aman).'
              : prunedCount > 0
              ? `Logs cleared & ${prunedCount} older CoW revision deltas pruned from DB (latest active version per file preserved).`
              : 'Logs cleared. No older CoW deltas needed pruning (latest version per file preserved).'
          );
        } else {
          showActionToast(
            lang === 'id'
              ? 'Catatan log tampilan berhasil dibersihkan. Riwayat versi CoW di dalam berkas tetap utuh.'
              : 'Audit log entries cleared. Per-file CoW version histories remain intact.'
          );
        }
      } catch {
        showActionToast(
          lang === 'id'
            ? 'Catatan log lokal dibersihkan.'
            : 'Local log entries cleared.'
        );
      }
    },
    [
      activeUserScope,
      lang,
      refreshUnifiedLogsFromServer,
      resolveUnifiedLogAuthHeaders,
      showActionToast,
    ]
  );

  const handleShortenViaLinks = async (
    targetUrl: string,
    title: string
  ): Promise<ShortenUrlDetailedResult> => {
    const dedupKey = extractTokCanonicalKey(targetUrl) || `url:${targetUrl.trim()}`;
    const existingInFlight = inFlightShortenRef.current.get(dedupKey);
    if (existingInFlight) {
      return existingInFlight;
    }

    const requestPromise = (async (): Promise<ShortenUrlDetailedResult> => {
      const token = bearerToken || (await getAuth0AccessToken());
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/ecosystem/links/shorten', {
        method: 'POST',
        headers,
        body: JSON.stringify({ targetUrl, title }),
      });
      const data = (await res.json()) as {
        shortlink?: { shortUrl: string; slug?: string };
        deduplicated?: boolean;
        error?: string;
      };
      if (!res.ok || !data.shortlink) {
        throw new Error(data.error || 'Gagal mempersingkat tautan.');
      }
      return {
        shortUrl: data.shortlink.shortUrl,
        slug: data.shortlink.slug,
        deduplicated: Boolean(data.deduplicated),
      };
    })();

    inFlightShortenRef.current.set(dedupKey, requestPromise);
    try {
      return await requestPromise;
    } finally {
      inFlightShortenRef.current.delete(dedupKey);
    }
  };

  const handleImportVzFileToDocs = async (file: EcosystemFileRecord) => {
    const markdown = `# Referensi Berkas VZ Files: ${file.name}\n\n- **Hash**: \`${file.hash}\`\n- **Sumber**: ${file.sourceType}\n- **Profil Brankas**: ${file.profileLabel || 'Default Vault'}\n- **Ukuran**: ${(file.size / 1024).toFixed(1)} KB\n- **Tautan Asal**: https://files.vz.gay\n\n## Catatan Kolaborasi\nTambahkan ringkasan analisis atau tautkan dokumen ini ke publikasi \`view.vz.gay\`.\n`;
    await handleCreateDocument('docs', `Catatan — ${file.name}`, {
      folder: 'VZ Files Sync',
      docContent: markdown,
    });
  };

  const handleSubmitFormResponse = async (
    respondent: string,
    values: Record<string, string>,
    extra?: {
      attachments?: Record<string, import('./types/desk').FormAttachedFilePayload>;
      respondentEmail?: string;
      personalKey?: string;
    }
  ) => {
    if (!activeDoc || activeDoc.type !== 'forms') return;
    const token = bearerToken || (await getAuth0AccessToken());
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/documents/${activeDoc.id}/responses`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        respondent,
        values,
        attachments: extra?.attachments,
        respondentEmail: extra?.respondentEmail,
        personalKey: extra?.personalKey,
      }),
    });
    const data = (await res.json()) as {
      document?: DeskDocument;
      response?: import('./types/desk').FormResponseRecord;
      editToken?: string;
      quizSummary?: import('./utils/formEngine').QuizGradeSummary;
      error?: string;
    };
    if (!res.ok || !data.document) {
      throw new Error(data.error || 'Failed to submit form response');
    }
    setDocuments((prev) =>
      prev.map((d) =>
        d.id === data.document!.id
          ? {
              ...data.document!,
              formData:
                data.document!.type === 'forms'
                  ? mergeFormDataPreservingResponses(d.formData, data.document!.formData)
                  : data.document!.formData,
            }
          : d
      )
    );
    return {
      response: data.response,
      editToken: data.editToken,
      quizSummary: data.quizSummary,
    };
  };

  const handleOpenFormResponsesInSheets = async () => {
    if (!activeDoc || activeDoc.type !== 'forms' || !activeDoc.formData) return;
    const { fields, responses, settings } = activeDoc.formData;
    const answerable = fields.filter(
      (f) => f.type !== 'image' && f.type !== 'section_text' && f.type !== 'page_break'
    );
    const quizOn = Boolean(settings?.quizMode);
    const cells: Record<string, string> = {};
    const headers = [
      'Submitted At',
      'Respondent',
      ...(quizOn ? ['Quiz Score', 'Result Segment'] : []),
      ...answerable.map((f) => f.label),
    ];
    headers.forEach((h, cIdx) => {
      cells[formatCellRef(cIdx, 0)] = h;
    });
    responses.forEach((r, rIdx) => {
      let col = 0;
      cells[formatCellRef(col++, rIdx + 1)] = new Date(r.submittedAt).toLocaleString();
      cells[formatCellRef(col++, rIdx + 1)] = r.respondentEmail || r.respondent;
      if (quizOn) {
        cells[formatCellRef(col++, rIdx + 1)] =
          r.quizScore !== undefined ? `${r.quizScore}/${r.quizMaxScore ?? 0}` : '';
        cells[formatCellRef(col++, rIdx + 1)] = r.resultSegmentName || '';
      }
      answerable.forEach((f) => {
        cells[formatCellRef(col++, rIdx + 1)] = r.values[f.id] ?? '';
      });
    });

    await handleCreateDocument('sheets', `${activeDoc.title} — Responses`, {
      folder: activeDoc.folder,
      sheetData: {
        columns: Math.max(6, headers.length),
        rows: Math.max(12, responses.length + 4),
        cells,
      },
    });
  };

  const handleOpenWorkspaceAi = (opts?: {
    prompt?: string;
    mode?: AiReasoningMode;
    autoRun?: boolean;
  }) => {
    setActivityOpen(false);
    setAiLaunchConfig({
      scope: 'workspace',
      mode: opts?.mode,
      prompt: opts?.prompt,
      autoRun: opts?.autoRun,
      nonce: Date.now(),
    });
    setAiOpen(true);
  };

  const handleInsertAiText = (aiText: string) => {
    if (!activeDoc || isAiExcludedDocument(activeDoc)) return;
    const applied = applyAiOutputToDocument(activeDoc, aiText, {
      actorName: user?.name,
      actorEmail: user?.email,
    });
    if (!applied) return;
    patchActiveDocument(applied.patch);
    showActionToast(lang === 'id' ? applied.summaryId : applied.summaryEn);
  };

  const handleCreateDocumentFromAi = useCallback(
    async (targetType: DeskDocType, customTitle: string, aiText: string) => {
      if (!user || isAiExcludedDocument({ type: targetType })) return;
      const cleanTitle =
        customTitle.trim().slice(0, 96) ||
        (lang === 'id'
          ? `Hasil AI — ${DESK_COPY[lang].docTypes[targetType].label}`
          : `AI Draft — ${DESK_COPY[lang].docTypes[targetType].label}`);

      const basePayload = createDefaultPayloadForType(targetType, cleanTitle);
      const virtualDoc: DeskDocument = {
        id: `ai_new_${Date.now()}`,
        type: targetType,
        title: cleanTitle,
        folder: 'AI Drafts',
        tags: ['penalaran-ai'],
        starred: false,
        version: 1,
        ownerName: user.name,
        ownerEmail: user.email,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        sharing: {
          visibility: 'private',
          allowedEmails: [],
          allowedGroupIds: [],
          unlistedToken: 'tok_tmp',
          unlistedCanEdit: false,
        },
        ...basePayload,
      };
      const applied = applyAiOutputToDocument(virtualDoc, aiText, {
        actorName: user.name,
        actorEmail: user.email,
      });
      const extraPayload: Partial<DeskDocument> = {
        ...basePayload,
        ...(applied?.patch || {}),
        tags: ['penalaran-ai'],
      };
      await handleCreateDocumentWithProfile(
        targetType,
        targetType === 'docs' ? 'flexi' : undefined,
        extraPayload,
        cleanTitle
      );
      showActionToast(
        lang === 'id'
          ? `Berkas baru "${cleanTitle}" dibuat dari hasil Penalaran AI.`
          : `Created new "${cleanTitle}" file from AI Reasoning.`
      );
    },
    [handleCreateDocumentWithProfile, lang, showActionToast, user]
  );

  // Aggregate counts across all 17 document types
  const counts = useMemo(() => {
    const base = { all: documents.length, starred: 0 } as Record<'all' | 'starred' | DeskDocType, number>;
    for (const dt of ALL_DESK_DOC_TYPES) {
      base[dt] = 0;
    }
    for (const d of documents) {
      if (d.starred) base.starred += 1;
      if (d.type in base) base[d.type] += 1;
    }
    return base;
  }, [documents]);

  const publishedDocs = useMemo(
    () => documents.filter((d) => d.sharing.visibility === 'published'),
    [documents]
  );

  const sharedWithMeDocs = useMemo(() => {
    const myEmail = (user?.email || '').trim().toLowerCase();
    const mySub = (user?.sub || '').trim();
    return documents.filter((d) => {
      if (isStarterWorkspaceSeed(d)) return false;
      const docEmail = (d.ownerEmail || '').trim().toLowerCase();
      const ownedByMe =
        (Boolean(mySub) && Boolean(d.ownerSub) && d.ownerSub === mySub) ||
        (Boolean(myEmail) && Boolean(docEmail) && docEmail === myEmail);
      return !ownedByMe;
    });
  }, [documents, user?.email, user?.sub]);

  // Strict per-subdomain scoping (isolates file list, Recycle Bin, and Shared With Me per app subdomain)
  const isIsolatedSubdomain = useMemo(() => isIsolatedSubdomainMode(hostContext), [hostContext]);
  const scopedServiceIdentity = useMemo(
    () => getScopedServiceIdentity(hostContext, lang),
    [hostContext, lang]
  );
  const scopedDocsResult = useMemo(
    () => filterDocumentsForHostContext(documents, hostContext),
    [documents, hostContext]
  );
  const scopedTrashResult = useMemo(
    () => filterTrashedDocumentsForHostContext(trashedDocuments, hostContext),
    [trashedDocuments, hostContext]
  );
  const scopedSharedResult = useMemo(
    () => filterSharedDocumentsForHostContext(sharedWithMeDocs, hostContext),
    [sharedWithMeDocs, hostContext]
  );
  const sidebarCounts = useMemo(() => {
    if (!isIsolatedSubdomain || !scopedDocsResult.scopedDocType) return counts;
    return {
      ...counts,
      all: scopedDocsResult.scoped.length,
      starred: scopedDocsResult.scoped.filter((d) => d.starred).length,
    };
  }, [counts, isIsolatedSubdomain, scopedDocsResult]);

  const handleRunAppTool = useCallback(
    (action: AppSidebarToolAction) => {
      clearSpecialPathIfNeeded();
      switch (action.type) {
        case 'create_doc':
          void handleCreateDocumentWithProfile(
            action.docType,
            undefined,
            undefined,
            action.presetTitle
          );
          break;
        case 'open_templates':
          if (activeView === 'home') {
            setHomeTemplatesNonce((n) => n + 1);
          } else {
            setGlobalTemplatesOpen(true);
          }
          break;
        case 'import_vz':
          vzEcosystemImportInputRef.current?.click();
          break;
        case 'import_office':
          if (activeView === 'home') {
            setHomeOfficeImportNonce((n) => n + 1);
          } else {
            officeImportInputRef.current?.click();
          }
          break;
        case 'open_citations':
          if (activeView === 'home') {
            setHomeCitationsNonce((n) => n + 1);
          } else {
            navigateToCite();
          }
          break;
        case 'open_custom_fonts':
          setCustomFontsModalOpen(true);
          break;
        case 'open_export_history':
          setActiveView('export_history');
          break;
        case 'open_help':
          setHelpGuideApp(hostContext.appType || 'docs');
          setHelpGuideOpen(true);
          break;
        case 'open_anf_tab':
          setActiveAnfTab(action.tab);
          setActiveView('vault');
          break;
        case 'navigate_host':
          navigateToHost(action.host);
          break;
        case 'open_view':
          if (action.view === 'starred') {
            setHomeFilter('starred');
            setActiveView('home');
          } else {
            setActiveView(action.view);
          }
          break;
      }
    },
    [
      activeView,
      clearSpecialPathIfNeeded,
      hostContext.appType,
      navigateToCite,
      navigateToHost,
    ]
  );

  // Aggregate VZ Contacts & VZ Groups for the SharePublishModal SSO email picker
  const allContacts: ContactEntry[] = useMemo(() => {
    const seen = new Map<string, ContactEntry>();
    for (const d of documents) {
      if (d.deletedAt || !d.contactsData?.contacts) continue;
      for (const ct of d.contactsData.contacts) {
        const key = (ct.ssoEmail || '').trim().toLowerCase() || ct.id;
        if (!key) continue;
        if (!seen.has(key)) {
          seen.set(key, ct);
        }
      }
    }
    return Array.from(seen.values());
  }, [documents]);

  const allGroups: TeamGroup[] = useMemo(() => {
    const seen = new Map<string, TeamGroup>();
    for (const d of documents) {
      if (d.deletedAt || !d.groupsData?.groups) continue;
      for (const grp of d.groupsData.groups) {
        if (!grp?.id) continue;
        const prev = seen.get(grp.id);
        if (!prev || grp.members.length > prev.members.length) {
          seen.set(grp.id, grp);
        }
      }
    }
    return Array.from(seen.values());
  }, [documents]);

  // Close editor-scoped right panels when leaving editor view
  useEffect(() => {
    if (activeView !== 'editor') {
      setActivityOpen(false);
    }
  }, [activeView]);

  const toggleAiPanel = useCallback(() => {
    setAiOpen((prev) => {
      const next = !prev;
      if (next) setActivityOpen(false);
      return next;
    });
  }, []);

  const toggleActivityPanel = useCallback(() => {
    setActivityOpen((prev) => {
      const next = !prev;
      if (next) setAiOpen(false);
      return next;
    });
  }, []);

  const isPublicViewerActive =
    (hostContext.mode === 'ugc' || hostContext.mode === 'unlisted') &&
    activeView !== 'legal' &&
    activeView !== 'changelog' &&
    activeView !== 'vault' &&
    activeView !== 'moderation';

  const {
    bindings: shortcutBindings,
    isMac,
    updateBinding: updateShortcutBinding,
    resetBinding: resetShortcutBinding,
    resetAllBindings: resetAllShortcutBindings,
    isCustomized: isShortcutCustomized,
    hasAnyCustomization: hasCustomShortcuts,
  } = useKeyboardShortcuts({
    disabled: isPublicViewerActive || shortcutsRecording,
    isEditorActive: activeView === 'editor' && Boolean(activeDoc),
    onEscape: () => {
      if (newDocModalOpen) {
        setNewDocModalOpen(false);
      } else if (globalTemplatesOpen) {
        setGlobalTemplatesOpen(false);
      } else if (shortcutsModalOpen) {
        setShortcutsModalOpen(false);
      } else if (shareDocId) {
        setShareDocId(null);
      } else if (vaultState.open) {
        setVaultState((prev) => ({ ...prev, open: false }));
      } else if (authModalOpen) {
        setAuthModalOpen(false);
      } else if (activityOpen) {
        setActivityOpen(false);
      } else if (aiOpen) {
        setAiOpen(false);
      }
    },
    handlers: {
      create_new: () => {
        clearSpecialPathIfNeeded();
        const targetType: DeskDocType =
          homeFilter !== 'all' && homeFilter !== 'starred'
            ? homeFilter
            : hostContext.mode === 'app' && hostContext.appType
            ? hostContext.appType
            : 'docs';
        void handleCreateDocumentWithProfile(targetType);
      },
      save_snapshot: () => {
        if (activeView === 'editor' && activeDoc) {
          void handleSaveSnapshot();
        }
      },
      open_share: () => {
        if (activeView === 'editor' && activeDoc) {
          setShareDocId(activeDoc.id);
        }
      },
      toggle_activity: () => {
        if (activeView === 'editor' && activeDoc) {
          toggleActivityPanel();
        }
      },
      toggle_ai: () => {
        if (activeView === 'editor' && activeDoc) {
          toggleAiPanel();
        }
      },
      view_home: () => {
        clearSpecialPathIfNeeded();
        setActiveView('home');
      },
      view_suite: () => {
        clearSpecialPathIfNeeded();
        setActiveView('suite');
      },
      view_ecosystem: () => {
        clearSpecialPathIfNeeded();
        setActiveView('ecosystem');
      },
      view_ugc: () => {
        clearSpecialPathIfNeeded();
        setActiveView('ugc_directory');
      },
      view_vault: () => {
        navigateToVault();
      },
      focus_search: () => {
        clearSpecialPathIfNeeded();
        setActiveView('home');
        window.setTimeout(() => {
          homeSearchInputRef.current?.focus();
          homeSearchInputRef.current?.select();
        }, 40);
      },
      open_vault_modal: () => {
        setVaultState({
          open: true,
          tab: activeView === 'editor' && activeDoc ? 'encrypt' : 'decrypt',
        });
      },
      open_shortcuts: () => {
        setShortcutsModalOpen((prev) => !prev);
      },
    },
  });

  // Dedicated standalone Presentation Dual-Screen Audience Stage (/present-stage, /cast) & Mobile Remote (/present-remote)
  if (typeof window !== 'undefined') {
    const cleanPath = window.location.pathname.replace(/\/+$/, '') || '/';
    if (cleanPath === '/present-stage' || cleanPath === '/cast') {
      const qs = new URLSearchParams(window.location.search);
      return (
        <PresentationAudienceStage
          initialSessionId={qs.get('cast') || qs.get('session')}
          lang={lang}
        />
      );
    }
    if (cleanPath === '/present-remote') {
      const qs = new URLSearchParams(window.location.search);
      return (
        <PresentationRemoteConsole
          sessionId={qs.get('cast') || qs.get('session')}
          presenterToken={qs.get('token')}
          lang={lang}
        />
      );
    }
  }

  // Dedicated public viewer for view.vz.gay, pub.vz.gay (SEO indexable) and /s/:token (noindex)
  if (
    (hostContext.mode === 'ugc' || hostContext.mode === 'unlisted') &&
    activeView !== 'legal' &&
    activeView !== 'changelog' &&
    activeView !== 'vault' &&
    activeView !== 'moderation'
  ) {
    return (
      <>
        <PublicViewerPage
          hostContext={hostContext}
          lang={lang}
          authUser={user}
          bearerToken={bearerToken}
          getAuth0AccessToken={getAuth0AccessToken}
          onLoginWithAuth0={loginWithAuth0}
          onExitToDesk={exitPublicViewerToDesk}
          onOpenDocInDesk={(docId) => {
            exitPublicViewerToDesk();
            const found = documents.find((d) => d.id === docId);
            if (found) {
              void handleOpenDocument(found);
            } else {
              setActiveDocId(docId);
              setActiveView('editor');
            }
          }}
          onSwitchUgcSlug={(slug, asAlias) => navigateToUgcPreview(slug, asAlias)}
          onOpenLegal={navigateToLegal}
          onOpenChangelog={navigateToChangelog}
          onReportContent={(target) => setReportModalTarget(target)}
        />
        <ReportContentModal
          isOpen={Boolean(reportModalTarget)}
          lang={lang}
          target={reportModalTarget}
          authUser={user}
          bearerToken={bearerToken}
          getAuth0AccessToken={getAuth0AccessToken}
          canAlsoBlock={Boolean(auth0Authenticated && user)}
          onBlockUser={async (email, opts) => {
            await blockUser(email, opts);
            void fetchDocuments();
          }}
          onReported={(report, blockedAlso) => {
            showActionToast(
              lang === 'id'
                ? blockedAlso
                  ? `Laporan ${report.ticketId} terkirim dan akun telah diblokir.`
                  : `Laporan ${report.ticketId} berhasil dikirim ke tim moderasi.`
                : blockedAlso
                ? `Report ${report.ticketId} sent and account blocked.`
                : `Report ${report.ticketId} submitted to moderation.`
            );
          }}
          onClose={() => setReportModalTarget(null)}
        />
      </>
    );
  }

  // Enforce Auth0 SSO for all private workspace views (Legal & Changelog remain publicly readable)
  if (!auth0Authenticated && activeView !== 'legal' && activeView !== 'changelog') {
    return (
      <Auth0Gate
        lang={lang}
        onChangeLang={setLang}
        theme={theme}
        onChangeTheme={setTheme}
        hostContext={hostContext}
        auth0Config={auth0Config}
        authLoading={authLoading}
        auth0Error={auth0Error}
        onLogin={loginWithAuth0}
        onSignup={signupWithAuth0}
        onOpenLegal={navigateToLegal}
        onOpenChangelog={navigateToChangelog}
      />
    );
  }

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-clip flex bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-slate-100">
      <Sidebar
        lang={lang}
        hostContext={hostContext}
        activeView={activeView}
        activeEcosystemTab={activeEcosystemTab}
        homeFilter={homeFilter}
        counts={sidebarCounts}
        publishedCount={publishedDocs.length}
        sharedWithMeCount={scopedSharedResult.scoped.length}
        sharedBucketsCount={sharedBuckets.length}
        exportHistoryCount={Math.max(unifiedLogs.length, exportHistory.length)}
        trashCount={scopedTrashResult.scoped.length}
        activeAnfTab={activeAnfTab}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectHomeFilter={(nextFilter) => {
          clearSpecialPathIfNeeded();
          setHomeFilter(nextFilter);
          setActiveView('home');
        }}
        onSelectView={(view) => {
          if (view === 'legal') {
            navigateToLegal('terms');
            return;
          }
          if (view === 'changelog') {
            navigateToChangelog();
            return;
          }
          if (view === 'vault') {
            if (hostContext.mode === 'anf') {
              setActiveView('vault');
            } else {
              navigateToVault();
            }
            return;
          }
          if (view === 'cite') {
            if (hostContext.mode === 'cite') {
              setActiveView('cite');
            } else {
              navigateToCite();
            }
            return;
          }
          if (view === 'data') {
            if (hostContext.mode === 'data') {
              setActiveView('data');
            } else {
              navigateToDataDrive();
            }
            return;
          }
          if (view === 'moderation') {
            navigateToModeration();
            return;
          }
          clearSpecialPathIfNeeded();
          setActiveView(view);
        }}
        onOpenEcosystem={(tab) => {
          clearSpecialPathIfNeeded();
          setActiveEcosystemTab(tab);
          setActiveView('ecosystem');
        }}
        onQuickCreate={(type) => {
          clearSpecialPathIfNeeded();
          void handleCreateDocumentWithProfile(type);
        }}
        onOpenNewFilePicker={() => setNewDocModalOpen(true)}
        onOpenVzFilePicker={() => vzEcosystemImportInputRef.current?.click()}
        onExitSubdomainMode={() => navigateToHost(DESK_HUB_HOST)}
        onSwitchHost={navigateToHost}
        onOpenAuthPanel={() => setAuthModalOpen(true)}
        onOpenCustomFonts={() => setCustomFontsModalOpen(true)}
        onOpenBugReport={() => setBugReportModalOpen(true)}
        onRunAppTool={handleRunAppTool}
        isOwner={isOwner}
      />

      <div className="flex-1 min-w-0 max-w-full flex flex-col pb-mobile-nav-safe lg:pb-0">
        <InAppBrowserBanner lang={lang} />
        <TopBar
          lang={lang}
          onChangeLang={setLang}
          theme={theme}
          onChangeTheme={setTheme}
          hostContext={hostContext}
          onSwitchHost={navigateToHost}
          activeView={activeView}
          activeDoc={activeDoc}
          onBackHome={() => {
            clearSpecialPathIfNeeded();
            setActiveView('home');
          }}
          onTitleChange={(title) => patchActiveDocument({ title })}
          saveState={saveState}
          isOffline={isOffline}
          hasLocalDraft={queuedSyncCount + pendingLogQueue.length > 0}
          queuedSyncCount={queuedSyncCount + pendingLogQueue.length}
          onRetrySync={handleRetryQueuedSync}
          snapshotSavedFlash={snapshotSavedFlash}
          realtimeStatus={realtimeStatus}
          collaborators={collaborators}
          user={user}
          isSignedIn={isSignedIn}
          aiOpen={aiOpen}
          onToggleAi={toggleAiPanel}
          activityOpen={activityOpen}
          onToggleActivity={toggleActivityPanel}
          activityShortcutHint={formatComboInline(shortcutBindings.toggle_activity, isMac)}
          shortcutsHint={formatComboInline(shortcutBindings.open_shortcuts, isMac)}
          onOpenShortcuts={() => setShortcutsModalOpen(true)}
          onOpenVzFilePicker={() => vzEcosystemImportInputRef.current?.click()}
          onOpenVault={() =>
            setVaultState({
              open: true,
              tab: activeView === 'editor' && activeDoc ? 'encrypt' : 'decrypt',
            })
          }
          onOpenShare={() => activeDoc && setShareDocId(activeDoc.id)}
          onOpenAuth={() => setAuthModalOpen(true)}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebarCollapse={() => setSidebarCollapsed((c) => !c)}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={handleUndo}
          onRedo={handleRedo}
          canvasZoom={canvasZoom}
          onChangeCanvasZoom={setCanvasZoom}
          isFullscreen={isFullscreen}
          onToggleFullscreen={() => void handleToggleFullscreen()}
          onOpenHelpGuide={() => {
            setHelpGuideApp(activeDoc?.type || (hostContext.appType as DeskDocType) || 'docs');
            setHelpGuideOpen(true);
          }}
          onNotify={showActionToast}
        />

        <main className="flex-1 min-w-0 max-w-full overflow-x-clip">
          {accountBanned && (
            <div
              role="alert"
              data-testid="global-account-banned-banner"
              className="no-print px-4 sm:px-6 py-3 bg-rose-50 dark:bg-rose-950/50 border-b border-rose-200 dark:border-rose-500/40 text-xs text-rose-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-2"
            >
              <div>
                <strong className="font-semibold">
                  {lang === 'id'
                    ? 'Akun Anda sedang dibatasi oleh Moderasi VZ Desk.'
                    : 'Your account is restricted by VZ Desk Moderation.'}
                </strong>{' '}
                <span>{accountBanned.reason}</span>
              </div>
              <button
                type="button"
                onClick={() => navigateToLegal('abuse')}
                className="font-semibold underline cursor-pointer shrink-0"
              >
                {lang === 'id' ? 'Ajukan Banding' : 'Submit Appeal'}
              </button>
            </div>
          )}
          {(activeView === 'home' || activeView === 'shared_with_me') &&
            (activeView === 'home' && homeFilter === 'chat' ? (
              <ChatRoomLobbyView
                lang={lang}
                user={user}
                chatRooms={documents.filter((d) => d.type === 'chat')}
                activeCollaborators={activeCollaborators}
                onCreateChatRoom={() => void handleCreateDocumentWithProfile('chat')}
                onOpenChatRoom={handleOpenDocument}
                onShareChatRoom={(room) => {
                  setChatShareContext({ tab: 'room' });
                  setShareDocId(room.id);
                }}
                onDeleteChatRoom={(room) => void handleDeleteDocument(room)}
                onOpenVzFilePicker={() => vzEcosystemImportInputRef.current?.click()}
                onNotify={showActionToast}
              />
            ) : (
              <WorkspaceHome
                lang={lang}
                mode={activeView === 'shared_with_me' ? 'shared_with_me' : 'all'}
                hostContext={hostContext}
                documents={
                  activeView === 'shared_with_me'
                    ? scopedSharedResult.scoped
                    : scopedDocsResult.scoped
                }
                user={user}
                loading={loading}
                filter={activeView === 'shared_with_me' ? 'all' : homeFilter}
                searchQuery={searchQuery}
                activeCollaborators={activeCollaborators}
                customFolders={customFolders}
                onCreateFolder={handleCreateFolder}
                onMoveDocToFolder={(doc, folder) => void handleMoveDocToFolder(doc, folder)}
                onCopySharedDocument={(doc) => void handleCopySharedDocument(doc)}
                onAddShortcutSharedDocument={(doc) => void handleAddShortcutSharedDocument(doc)}
                onFilterChange={setHomeFilter}
                onSearchChange={setSearchQuery}
                onCreateDocument={(type, docsProfile) =>
                  void handleCreateDocumentWithProfile(type, docsProfile)
                }
                onCreateFromTemplate={(type, title, payload) =>
                  void handleCreateDocument(type, title, payload)
                }
                onOpenDocument={handleOpenDocument}
                onOpenVersionHistory={(doc) => handleOpenVersionHistory(doc)}
                onOpenShareModal={(doc) => {
                  setChatShareContext({ tab: 'room' });
                  setShareDocId(doc.id);
                }}
                onToggleStar={(doc) => void handleToggleStar(doc)}
                onUpdateDocumentTags={(doc, tags) => void handleUpdateDocumentTags(doc, tags)}
                onDuplicateDocument={(doc) => void handleDuplicateDocument(doc)}
                onDeleteDocument={(doc) => void handleDeleteDocument(doc)}
                onOpenVaultDecrypt={() => setVaultState({ open: true, tab: 'decrypt' })}
                onSwitchHost={navigateToHost}
                onOpenRecycleBin={() => {
                  clearSpecialPathIfNeeded();
                  setActiveView('trash');
                }}
                onImportVzFiles={(files) => void handleImportVzEcosystemFiles(files)}
                blockedEmailSet={blockedEmailSet}
                onReportDocument={(targetDoc) =>
                  setReportModalTarget({
                    targetType: 'document',
                    targetUrl:
                      typeof window !== 'undefined' ? window.location.href : '',
                    targetDocId: targetDoc.id,
                    targetDocTitle: targetDoc.title,
                    reportedEmail:
                      targetDoc.ownerEmail &&
                      targetDoc.ownerEmail.toLowerCase() !== 'published@vz.gay'
                        ? targetDoc.ownerEmail
                        : undefined,
                    reportedName: targetDoc.ownerName,
                  })
                }
                onBlockUser={(target) => setBlockModalTarget(target)}
                searchInputRef={homeSearchInputRef}
                otherAppsSharedCount={scopedSharedResult.otherAppsCount}
                onOpenHubSharedWithMe={() => navigateToHost(DESK_HUB_HOST, 'shared_with_me')}
                externalOpenTemplatesNonce={homeTemplatesNonce}
                externalOpenCitationsNonce={homeCitationsNonce}
                externalTriggerOfficeImportNonce={homeOfficeImportNonce}
                onOpenWorkspaceAi={handleOpenWorkspaceAi}
              />
            ))}

          {activeView === 'data' && (
            <DataDriveView
              lang={lang}
              documents={documents}
              trashedDocuments={trashedDocuments}
              sharedWithMeDocs={sharedWithMeDocs}
              sharedBuckets={sharedBuckets}
              customFolders={customFolders}
              user={user}
              loading={loading}
              onOpenDocument={handleOpenDocument}
              onOpenVersionHistory={handleOpenVersionHistory}
              onOpenNewFilePicker={() => setNewDocModalOpen(true)}
              onOpenShareModal={(doc) => setShareDocId(doc.id)}
              onRenameDocument={handleRenameDocument}
              onMoveDocToFolder={handleMoveDocToFolder}
              onMoveDocToBucket={handleMoveDocToBucket}
              onDuplicateDocument={handleDuplicateDocument}
              onToggleStar={handleToggleStar}
              onUpdateDocumentTags={(doc, tags) => void handleUpdateDocumentTags(doc, tags)}
              onDeleteDocument={handleDeleteDocument}
              onRestoreTrashedDoc={handleRestoreTrashedDoc}
              onPermanentDeleteDoc={handlePermanentDeleteDoc}
              onCreateFolder={handleCreateFolder}
              onRenameFolder={handleRenameFolder}
              onBatchMoveFolder={handleBatchMoveFolder}
              onBatchMoveBucket={handleBatchMoveBucket}
              onBatchDeleteDocs={handleBatchDeleteDocs}
              onOpenBucketsManager={() => {
                clearSpecialPathIfNeeded();
                setActiveView('shared_buckets');
              }}
              onImportVzFiles={(files) => void handleImportVzEcosystemFiles(files)}
              onNotify={showActionToast}
            />
          )}

          {activeView === 'trash' && (
            <RecycleBinView
              trashedDocs={scopedTrashResult.scoped}
              lang={lang}
              userId={user?.sub || user?.email || null}
              bearerToken={bearerToken}
              scopedAppType={scopedTrashResult.scopedDocType}
              scopedAppLabel={scopedServiceIdentity.name}
              scopedDisclaimer={scopedServiceIdentity.trashDisclaimer}
              otherAppsTrashCount={scopedTrashResult.otherAppsCount}
              onOpenHubRecycleBin={() => navigateToHost(DESK_HUB_HOST, 'trash')}
              onRestore={handleRestoreTrashedDoc}
              onDeletePermanent={handlePermanentDeleteDoc}
              onEmptyTrash={handleEmptyTrash}
            />
          )}

          {activeView === 'shared_buckets' && (
            <SharedBucketsView
              buckets={sharedBuckets}
              documents={documents}
              availableGroups={allGroups}
              lang={lang}
              onCreateBucket={handleCreateBucket}
              onUpdateBucket={handleUpdateBucket}
              onDeleteBucket={handleDeleteBucket}
              onOpenDoc={handleOpenDocument}
              onCreateDocInBucket={handleCreateDocInBucket}
            />
          )}

          {activeView === 'ecosystem' && (
            <EcosystemSyncView
              lang={lang}
              initialTab={activeEcosystemTab}
              bearerToken={bearerToken}
              getAuth0AccessToken={getAuth0AccessToken}
              onImportFileToDocs={(file) => void handleImportVzFileToDocs(file)}
            />
          )}

          {activeView === 'cite' && (
            <CiteWorkspaceView
              lang={lang}
              documents={documents}
              onInsertCitationIntoDoc={(docId, citation, style) =>
                void handleInsertCitationIntoDoc(docId, citation, style)
              }
              onCreateAcademicDocWithBibliography={(citations, style) =>
                void handleCreateAcademicDocWithBibliography(citations, style)
              }
              onShareCitationLibrary={handleShareCitationLibrary}
              onOpenShareModal={(doc) => setShareDocId(doc.id)}
              onOpenDoc={(docId) => {
                const found = documents.find((d) => d.id === docId);
                if (found) handleOpenDocument(found);
              }}
              onBackToDesk={() => {
                if (hostContext.mode === 'cite') {
                  navigateToHost(DESK_HUB_HOST);
                } else {
                  clearSpecialPathIfNeeded();
                  setActiveView('home');
                }
              }}
            />
          )}

          {activeView === 'export_history' && (
            <ExportHistoryView
              lang={lang}
              isOwner={isOwner}
              entries={exportHistory}
              unifiedEvents={unifiedLogs}
              storageStats={unifiedLogStats}
              pendingQueueCount={pendingLogQueue.length}
              loadingServer={loadingUnifiedLogs}
              documents={documents}
              onRefreshServer={refreshUnifiedLogsFromServer}
              onFlushOfflineQueue={flushPendingLogQueue}
              onRedownloadEntry={handleRedownloadExportEntry}
              onOpenInPrintPreview={handleOpenExportInPrintPreview}
              onRestoreCowRevision={handleRestoreCowRevision}
              onRemoveEntry={handleRemoveExportHistoryEntry}
              onClearAll={handleClearExportHistory}
              onOpenDocument={handleOpenDocument}
            />
          )}

          {activeView === 'metrics_dashboard' && (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
              <MetricsDashboardGrid
                lang={lang}
                mode="workspace"
                metricsDocuments={documents.filter((d) => d.type === 'metrics' && !d.deletedAt)}
                allDocuments={documents}
                unifiedLogs={unifiedLogs}
                exportHistory={exportHistory}
                widgets={
                  workspaceDashboardWidgets.length > 0
                    ? workspaceDashboardWidgets
                    : createDefaultDashboardWidgets(
                        lang === 'id'
                          ? 'Telemetri Ruang Kerja (7 Hari)'
                          : 'Workspace Telemetry (7 Days)',
                        WORKSPACE_LIVE_SOURCE_ID
                      )
                }
                onChangeWidgets={handleUpdateWorkspaceDashboardWidgets}
                onOpenDocument={handleOpenDocument}
              />
            </div>
          )}

          {activeView === 'ugc_directory' && (
            <UgcDirectoryView
              lang={lang}
              documents={documents}
              onPreviewUgc={(slug, asAlias) => navigateToUgcPreview(slug, asAlias)}
              onOpenShareModal={(doc) => setShareDocId(doc.id)}
            />
          )}

          {activeView === 'suite' && (
            <SuiteHubView
              lang={lang}
              onLaunchIntegrated={(type, appTitle) =>
                void handleCreateDocumentWithProfile(type, undefined, undefined, `${appTitle} — Draft`)
              }
              onSwitchSubdomain={(domain) => navigateToHost(domain)}
              onOpenCite={() => navigateToHost(CITE_SUBDOMAIN_HOST)}
              onImportVzFiles={(files) => void handleImportVzEcosystemFiles(files)}
            />
          )}

          {activeView === 'legal' && (
            <LegalCenterView
              lang={lang}
              activeTab={legalTab}
              onChangeTab={navigateToLegal}
              onBackWorkspace={() => {
                clearSpecialPathIfNeeded();
                setActiveView('home');
              }}
              isOwner={isOwner}
              onOpenModeration={navigateToModeration}
            />
          )}

          {activeView === 'moderation' && (
            <AbuseInboxView
              lang={lang}
              isOwner={isOwner}
              bearerToken={bearerToken}
              getAuth0AccessToken={getAuth0AccessToken}
              onBackWorkspace={() => {
                clearSpecialPathIfNeeded();
                setActiveView('home');
              }}
              onOpenAbuseForm={() => navigateToLegal('abuse')}
              onOpenBugReport={() => setBugReportModalOpen(true)}
            />
          )}

          {activeView === 'changelog' && (
            <ChangelogView
              lang={lang}
              onBackWorkspace={() => {
                clearSpecialPathIfNeeded();
                setActiveView('home');
              }}
            />
          )}

          {activeView === 'vault' && (
            <AnfVaultView
              lang={lang}
              documents={documents}
              vault={anfVault}
              bearerToken={bearerToken}
              getAuth0AccessToken={getAuth0AccessToken}
              externalTab={activeAnfTab}
              onTabChange={setActiveAnfTab}
              isDedicatedAnfHost={hostContext.mode === 'anf'}
              onRestoreDeskDocument={handleRestoreDecryptedDocument}
              onBackWorkspace={() => {
                if (hostContext.mode === 'anf') {
                  navigateToHost(DESK_HUB_HOST);
                } else {
                  clearSpecialPathIfNeeded();
                  setActiveView('home');
                }
              }}
            />
          )}

          {activeView === 'editor' && activeDoc && (
            <>
              {activeDoc.isLocalReadOnlyPreview && localReadOnlyState && (
                <div
                  data-testid="vz-local-readonly-banner"
                  className="no-print sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-emerald-50 dark:bg-emerald-950/60 border-b border-emerald-200 dark:border-emerald-800/80 text-xs"
                >
                  <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200 font-medium">
                    <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    <span>
                      {lang === 'id'
                        ? 'Mode Baca Saja Lokal · Tidak diunggah ke akun SSO · Terlindung dari perubahan tidak sengaja'
                        : 'Local Read-Only Mode · Not uploaded to SSO account · Protected against accidental edits'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {!isOffline && (
                      <button
                        type="button"
                        disabled={vzImportBusy}
                        onClick={() => void uploadAndOpenVzPackage(localReadOnlyState.parsed)}
                        className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition-colors cursor-pointer"
                      >
                        {lang === 'id' ? 'Unggah & Edit di Akun Saya' : 'Upload & Edit in My Account'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setLocalReadOnlyState(null);
                        setActiveDocId(null);
                        setActiveView('home');
                      }}
                      className="px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 font-medium cursor-pointer"
                    >
                      {lang === 'id' ? 'Tutup' : 'Close'}
                    </button>
                  </div>
                </div>
              )}
              {hydratingDocId === activeDoc.id && activeDoc.payloadHydrated === false ? (
                <div className="flex items-center justify-center py-24 text-sm text-slate-500 dark:text-slate-400">
                  {lang === 'id' ? 'Memuat isi dokumen penuh...' : 'Loading full document content...'}
                </div>
              ) : (
            <div
              style={
                canvasZoom !== 100 && activeDoc.type !== 'docs'
                  ? { zoom: canvasZoom / 100 }
                  : undefined
              }
            >
              <UniversalDocumentEditor
                doc={activeDoc}
                lang={lang}
                documents={documents}
                publishedDocs={publishedDocs}
                contacts={allContacts}
                user={
                  user ?? {
                    id: 'workspace_user',
                    name: 'Pengguna VZ',
                    email: '',
                    provider: 'workspace',
                    color: '#2563EB',
                  }
                }
                collaborators={collaborators}
                clientId={clientId}
                historyRevision={historyRevision}
                remoteSyncRevision={remoteSyncRevision}
                canvasZoom={canvasZoom}
                onOpenAppHelp={(appType) => {
                  setHelpGuideApp(appType);
                  setHelpGuideOpen(true);
                }}
                onPatchDocument={patchActiveDocument}
                onSendPresence={sendPresence}
                onOpenPrintPreview={handleOpenPrintPreview}
                onSubmitFormResponse={handleSubmitFormResponse}
                onRefreshFormResponses={handleRefreshActiveFormResponses}
                onOpenFormResponsesInSheets={() => void handleOpenFormResponsesInSheets()}
                onEnablePublicFormLink={async () => {
                  const updated = await handleSaveSharing(activeDoc.id, {
                    ...activeDoc.sharing,
                    visibility: 'unlisted',
                  });
                  return updated.sharing.unlistedToken;
                }}
                onShortenUrl={handleShortenViaLinks}
                onOpenAnfExport={() => setVaultState({ open: true, tab: 'encrypt' })}
                onOpenChatShare={(scope, channelId) => {
                  setChatShareContext({ tab: scope, channelId });
                  setShareDocId(activeDoc.id);
                }}
                onOpenDocument={handleOpenDocument}
                onNavigateToChat={() => {
                  clearSpecialPathIfNeeded();
                  setHomeFilter('chat');
                  setActiveDocId(null);
                  setActiveView('home');
                }}
                onNotify={showActionToast}
                blockedEmailSet={blockedEmailSet}
                onReportChatMessage={(info) =>
                  setReportModalTarget({
                    targetType: 'chat_message',
                    targetUrl:
                      typeof window !== 'undefined' ? window.location.href : '',
                    targetDocId: info.doc.id,
                    targetDocTitle: `${info.doc.title} (${info.channelName})`,
                    targetItemId: info.messageId,
                    targetSnippet: info.text.slice(0, 200),
                    reportedEmail:
                      info.senderEmail && !info.senderEmail.endsWith('@vz.local')
                        ? info.senderEmail
                        : undefined,
                    reportedName: info.senderName,
                  })
                }
                onBlockUser={(target) => setBlockModalTarget(target)}
              />
            </div>
              )}
            </>
          )}
        </main>

        {activeView !== 'editor' && (
          <BrandFooter
            lang={lang}
            onOpenLegal={navigateToLegal}
            onOpenChangelog={navigateToChangelog}
          />
        )}

        <MobileBottomNav
          lang={lang}
          activeView={activeView}
          hostContext={hostContext}
          homeFilter={homeFilter}
          publishedCount={publishedDocs.length}
          onSelectHome={() => {
            clearSpecialPathIfNeeded();
            setActiveView('home');
          }}
          onSelectSuite={() => {
            clearSpecialPathIfNeeded();
            setActiveView('suite');
          }}
          onQuickCreate={(type) => {
            clearSpecialPathIfNeeded();
            void handleCreateDocumentWithProfile(type);
          }}
          onSelectUgc={() => {
            clearSpecialPathIfNeeded();
            setActiveView('ugc_directory');
          }}
          onSelectVault={() => {
            navigateToVault();
          }}
        />
      </div>

      <AiThinkPanel
        isOpen={aiOpen}
        lang={lang}
        activeDoc={activeDoc}
        documents={documents}
        userId={user?.sub || user?.email || null}
        bearerToken={bearerToken}
        launchConfig={aiLaunchConfig}
        onClose={() => setAiOpen(false)}
        onInsertText={handleInsertAiText}
        onCreateDocumentFromAi={handleCreateDocumentFromAi}
        onOpenDocument={(targetDoc) => {
          setAiOpen(false);
          handleOpenDocument(targetDoc);
        }}
        onOpenRecycleBin={() => {
          clearSpecialPathIfNeeded();
          setActiveView('trash');
        }}
      />

      <DocumentActivityPanel
        isOpen={activityOpen && activeView === 'editor'}
        lang={lang}
        activeDoc={activeDoc}
        savingSnapshot={savingSnapshot}
        getAuthHeaders={resolveUnifiedLogAuthHeaders}
        onSaveSnapshot={handleSaveSnapshot}
        onRestoreCowRevision={handleRestoreCowRevision}
        onOpenVersionPreview={handleOpenVersionHistory}
        onClose={() => setActivityOpen(false)}
      />

      <VersionHistoryModal
        isOpen={Boolean(versionPreviewTarget)}
        lang={lang}
        doc={versionPreviewTarget?.doc || null}
        initialRevId={versionPreviewTarget?.initialRevId}
        initialVersion={versionPreviewTarget?.initialVersion}
        canRestore={Boolean(auth0Authenticated)}
        getAuthHeaders={resolveUnifiedLogAuthHeaders}
        onRestoreRevision={handleRestoreCowRevision}
        onClose={() => setVersionPreviewTarget(null)}
      />

      <ShortcutsModal
        isOpen={shortcutsModalOpen}
        lang={lang}
        isMac={isMac}
        bindings={shortcutBindings}
        hasAnyCustomization={hasCustomShortcuts}
        isCustomized={isShortcutCustomized}
        onUpdateBinding={updateShortcutBinding}
        onResetBinding={resetShortcutBinding}
        onResetAll={resetAllShortcutBindings}
        onRecordingChange={setShortcutsRecording}
        onClose={() => setShortcutsModalOpen(false)}
      />

      {shareModalDoc?.type === 'chat' ? (
        <ChatShareModal
          isOpen={Boolean(shareModalDoc)}
          doc={shareModalDoc}
          lang={lang}
          contacts={allContacts}
          groups={allGroups}
          currentUser={user}
          isAdmin={isOwner}
          isOwner={Boolean(
            user &&
              ((user.sub && shareModalDoc.ownerSub === user.sub) ||
                (user.email &&
                  shareModalDoc.ownerEmail.toLowerCase() === user.email.toLowerCase()))
          )}
          canShareChannels={Boolean(
            (user &&
              ((user.sub && shareModalDoc.ownerSub === user.sub) ||
                (user.email &&
                  shareModalDoc.ownerEmail.toLowerCase() === user.email.toLowerCase()))) ||
              shareModalDoc.chatData?.scopedAccess?.canShareChannels
          )}
          initialTab={chatShareContext.tab}
          initialChannelId={chatShareContext.channelId}
          onClose={() => {
            setShareDocId(null);
            setChatShareContext({ tab: 'room' });
          }}
          onSaveSharing={handleSaveSharing}
          onTransferOwnership={handleTransferOwnership}
          onSavedNotice={showActionToast}
          onPreviewUnlisted={navigateToUnlistedPreview}
        />
      ) : (
        <SharePublishModal
          isOpen={Boolean(shareModalDoc)}
          doc={shareModalDoc}
          lang={lang}
          contacts={allContacts}
          groups={allGroups}
          currentUser={user}
          isAdmin={isOwner}
          onClose={() => setShareDocId(null)}
          onSaveSharing={handleSaveSharing}
          onTransferOwnership={handleTransferOwnership}
          onSavedNotice={showActionToast}
          onShortenUrl={handleShortenViaLinks}
          onPreviewUnlisted={navigateToUnlistedPreview}
          onPreviewUgc={navigateToUgcPreview}
        />
      )}

      <input
        ref={officeImportInputRef}
        type="file"
        accept={OFFICE_ONLINE_CONVERT_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0] || null;
          e.target.value = '';
          void handleGlobalOfficeImport(file);
        }}
      />

      <input
        ref={vzEcosystemImportInputRef}
        type="file"
        multiple
        accept={getVzFileInputAcceptString(hostContext)}
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleImportVzEcosystemFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      <NewDocumentModal
        open={newDocModalOpen}
        lang={lang}
        onClose={() => setNewDocModalOpen(false)}
        onCreateDocType={(type, docsProfile, contactsMode) => {
          clearSpecialPathIfNeeded();
          void handleCreateDocumentWithProfile(type, docsProfile, undefined, undefined, contactsMode);
        }}
        onOpenTemplates={() => setGlobalTemplatesOpen(true)}
        onOpenOfficeConverter={() => officeImportInputRef.current?.click()}
        onOpenVzFilePicker={() => vzEcosystemImportInputRef.current?.click()}
      />

      <DocsProfilePickerModal
        open={docsProfilePickerOpen}
        lang={lang}
        onClose={() => setDocsProfilePickerOpen(false)}
        onSelectProfile={(profile) => {
          setDocsProfilePickerOpen(false);
          clearSpecialPathIfNeeded();
          void handleCreateDocumentWithProfile('docs', profile);
        }}
      />

      <TemplatesModal
        isOpen={globalTemplatesOpen}
        lang={lang}
        lockedDocType={hostContext.mode === 'app' ? hostContext.appType ?? null : null}
        onClose={() => setGlobalTemplatesOpen(false)}
        onSelectTemplate={(tpl) => {
          clearSpecialPathIfNeeded();
          void handleCreateDocument(tpl.docType, tpl.name[lang], tpl.payload);
          setGlobalTemplatesOpen(false);
        }}
      />

      <VaultModal
        isOpen={vaultState.open}
        initialTab={vaultState.tab}
        lang={lang}
        activeDoc={activeDoc}
        vault={anfVault}
        bearerToken={bearerToken}
        getAuth0AccessToken={getAuth0AccessToken}
        onClose={() => setVaultState((prev) => ({ ...prev, open: false }))}
        onRestoreDeskDocument={handleRestoreDecryptedDocument}
        onOpenFullVault={() => {
          setVaultState((prev) => ({ ...prev, open: false }));
          navigateToVault();
        }}
      />

      <PrintPreviewModal
        open={Boolean(printPreviewRequest)}
        doc={printPreviewRequest?.doc ?? null}
        lang={lang}
        initialOverrides={printPreviewRequest?.overrides}
        onExportRecorded={handleRecordPdfExport}
        onClose={() => setPrintPreviewRequest(null)}
      />

      <CustomFontManagerModal
        open={customFontsModalOpen}
        onClose={() => setCustomFontsModalOpen(false)}
        lang={lang}
        onOpenRecycleBin={() => {
          clearSpecialPathIfNeeded();
          setActiveView('trash');
        }}
      />

      <BugReportModal
        open={bugReportModalOpen}
        onClose={() => setBugReportModalOpen(false)}
        lang={lang}
        defaultEmail={user?.email || ''}
        defaultName={user?.name || ''}
        activeAppType={
          activeView === 'editor' && activeDoc
            ? activeDoc.type
            : activeView === 'cite'
            ? 'cite'
            : activeView === 'data'
            ? 'data'
            : activeView === 'vault'
            ? 'vault'
            : 'hub'
        }
      />

      <VzImportResolutionModal
        lang={lang}
        request={pendingVzImport}
        busy={vzImportBusy}
        onSelect={(choice) => void handleResolveVzImportChoice(choice)}
        onClose={() => !vzImportBusy && setPendingVzImport(null)}
      />

      <Auth0Modal
        isOpen={authModalOpen}
        lang={lang}
        user={user}
        auth0Authenticated={auth0Authenticated}
        authLoading={authLoading}
        auth0Error={auth0Error}
        auth0Config={auth0Config}
        blockedUsers={blockedUsers}
        blocksLoading={blocksLoading}
        onBlockUser={async (email, opts) => {
          const rec = await blockUser(email, {
            blockedName: opts?.name,
            reason: opts?.reason,
          });
          void fetchDocuments();
          showActionToast(
            lang === 'id'
              ? `Berhasil memblokir penuh akun ${email}.`
              : `Successfully blocked ${email}.`
          );
          return rec;
        }}
        onUnblockUser={async (emailOrId) => {
          await unblockUser(emailOrId);
          void fetchDocuments();
          showActionToast(
            lang === 'id'
              ? `Berhasil membuka blokir ${emailOrId}.`
              : `Successfully unblocked ${emailOrId}.`
          );
        }}
        onClose={() => setAuthModalOpen(false)}
        onLoginWithAuth0={loginWithAuth0}
        onSignupWithAuth0={signupWithAuth0}
        onSignOut={signOut}
      />

      <ReportContentModal
        isOpen={Boolean(reportModalTarget)}
        lang={lang}
        target={reportModalTarget}
        authUser={user}
        bearerToken={bearerToken}
        getAuth0AccessToken={getAuth0AccessToken}
        canAlsoBlock={Boolean(auth0Authenticated && user)}
        onBlockUser={async (email, opts) => {
          const rec = await blockUser(email, opts);
          void fetchDocuments();
          return rec;
        }}
        onReported={(report, blockedAlso) => {
          showActionToast(
            lang === 'id'
              ? blockedAlso
                ? `Berhasil mengirim laporan ${report.ticketId} dan memblokir akun.`
                : `Berhasil mengirim laporan ${report.ticketId} ke kotak moderasi.`
              : blockedAlso
              ? `Report ${report.ticketId} sent and account blocked.`
              : `Report ${report.ticketId} sent to moderation inbox.`
          );
        }}
        onClose={() => setReportModalTarget(null)}
      />

      <BlockConfirmModal
        isOpen={Boolean(blockModalTarget)}
        lang={lang}
        target={blockModalTarget}
        onConfirmBlock={async (email, opts) => {
          const rec = await blockUser(email, opts);
          void fetchDocuments();
          showActionToast(
            lang === 'id'
              ? `Berhasil memblokir penuh akun ${email}.`
              : `Blocked ${email} across your workspace.`
          );
          return rec;
        }}
        onClose={() => setBlockModalTarget(null)}
      />

      <AppHelpGuideModal
        open={helpGuideOpen}
        lang={lang}
        initialDocType={helpGuideApp}
        onClose={() => setHelpGuideOpen(false)}
        onOpenOnboardingTour={() => {
          setHelpGuideOpen(false);
          setOnboardingTourOpen(true);
        }}
      />

      <GetStartedTourModal
        open={onboardingTourOpen}
        lang={lang}
        userName={user?.name}
        onClose={() => setOnboardingTourOpen(false)}
      />

      <WorkspaceGlobalOverlays
        lang={lang}
        hostContext={hostContext}
        vzDragActive={vzDragActive}
        vzShortcutPrompt={vzShortcutPrompt}
        onDismissShortcutPrompt={() => setVzShortcutPrompt(null)}
        actionToast={actionToast}
      />
    </div>
  );
}
