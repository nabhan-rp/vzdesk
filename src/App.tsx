import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AbuseInboxView } from './components/AbuseInboxView';
import { AiThinkPanel } from './components/AiThinkPanel';
import { AnfVaultView } from './components/AnfVaultView';
import { Auth0Gate } from './components/Auth0Gate';
import { Auth0Modal } from './components/Auth0Modal';
import { BrandFooter } from './components/BrandFooter';
import { ChangelogView } from './components/ChangelogView';
import { DocumentActivityPanel } from './components/DocumentActivityPanel';
import { EcosystemSyncView } from './components/EcosystemSyncView';
import { InAppBrowserBanner } from './components/InAppBrowserBanner';
import { LegalCenterView } from './components/LegalCenterView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { PublicViewerPage } from './components/PublicViewerPage';
import { SharePublishModal } from './components/SharePublishModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { Sidebar } from './components/Sidebar';
import { SuiteHubView } from './components/SuiteHubView';
import { TopBar } from './components/TopBar';
import { UgcDirectoryView } from './components/UgcDirectoryView';
import { VaultModal } from './components/VaultModal';
import { WorkspaceHome } from './components/WorkspaceHome';
import {
  ChatEditor,
  ContactsEditor,
  GroupsEditor,
} from './components/editors/CommunicationEditors';
import { DocsEditor } from './components/editors/DocsEditor';
import { FlowchartsEditor } from './components/editors/FlowchartsEditor';
import { FormsEditor } from './components/editors/FormsEditor';
import { PresentationsEditor } from './components/editors/PresentationsEditor';
import { DiaryEditor, PressEditor } from './components/editors/PublishingEditors';
import {
  EkonometricsEditor,
  MathEditor,
  MetricsEditor,
} from './components/editors/QuantitativeEditors';
import { SheetsEditor } from './components/editors/SheetsEditor';
import {
  CraftEditor,
  DesignEditor,
  DrawEditor,
  MotionEditor,
} from './components/editors/Visual3DEditors';
import { DESK_COPY } from './data/i18n';
import { useAnfVault } from './hooks/useAnfVault';
import { useAuthSession } from './hooks/useAuthSession';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useLanguage } from './hooks/useLanguage';
import { useRealtimeRoom } from './hooks/useRealtimeRoom';
import { useTheme } from './hooks/useTheme';
import type {
  ChatData,
  ContactEntry,
  ContactsData,
  CraftData,
  DesignData,
  DeskDocType,
  DeskDocument,
  DiaryData,
  DocumentActivityEntry,
  DrawData,
  EcosystemFileRecord,
  EcosystemTab,
  EkonometricsData,
  FlowchartData,
  FormDataModel,
  GroupsData,
  HostContext,
  LegalTab,
  MathData,
  MetricsData,
  MotionData,
  PresentationData,
  PressData,
  SharePolicy,
  SheetData,
  TeamGroup,
  WorkspaceView,
} from './types/desk';
import {
  ALL_DESK_DOC_TYPES,
  buildLegalOrChangelogPath,
  DESK_HUB_HOST,
  isAdminDeployPath,
  parseLegalOrChangelogPath,
  resolveHostContext,
  UGC_ALIAS_HOST,
  UGC_CANONICAL_HOST,
} from './utils/hybridRouter';
import { applyClientSeoMeta, buildSubdomainSeoMeta } from './utils/seoManager';
import { formatCellRef } from './utils/sheetEngine';
import { formatComboInline } from './utils/shortcuts';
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

  const [hostContext, setHostContext] = useState<HostContext>(() => readCurrentHostContext());
  const [documents, setDocuments] = useState<DeskDocument[]>([]);
  const [activeCollaborators, setActiveCollaborators] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState<WorkspaceView>(() => {
    const special = parseLegalOrChangelogPath(window.location.pathname);
    return special ? special.view : 'home';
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
  const [aiOpen, setAiOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [shortcutsRecording, setShortcutsRecording] = useState(false);
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [snapshotSavedFlash, setSnapshotSavedFlash] = useState(false);
  const [vaultState, setVaultState] = useState<{ open: boolean; tab: 'encrypt' | 'decrypt' }>({
    open: false,
    tab: 'encrypt',
  });
  const [shareDocId, setShareDocId] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const persistTimerRef = useRef<number | null>(null);
  const pendingPatchRef = useRef<Partial<DeskDocument> | null>(null);
  const snapshotFlashTimerRef = useRef<number | null>(null);
  const homeSearchInputRef = useRef<HTMLInputElement | null>(null);

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === activeDocId) ?? null,
    [documents, activeDocId]
  );

  const shareModalDoc = useMemo(
    () => documents.find((d) => d.id === shareDocId) ?? null,
    [documents, shareDocId]
  );

  const [isOwner, setIsOwner] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showActionToast = useCallback((message: string) => {
    setActionToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setActionToast(null);
    }, 3600);
  }, []);

  // Resolve server-authoritative owner flag via /api/auth/me (zero owner email data in client bundle)
  useEffect(() => {
    let active = true;
    if (!auth0Authenticated) {
      setIsOwner(false);
      return;
    }
    const resolveMe = async () => {
      try {
        const token = bearerToken || (await getAuth0AccessToken());
        if (!token || !active) return;
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || !active) return;
        const data = (await res.json()) as { isOwner?: boolean };
        if (active) setIsOwner(Boolean(data.isOwner));
      } catch {
        if (active) setIsOwner(false);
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
      if (next.mode === 'app' && next.appType) {
        setHomeFilter(next.appType);
        setActiveView('home');
      } else if (next.mode === 'hub') {
        setHomeFilter('all');
        setActiveView((prev) =>
          prev === 'legal' || prev === 'changelog' || prev === 'vault' || prev === 'moderation'
            ? 'home'
            : prev
        );
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Switch between desk.vz.gay, 17 <app>.vz.gay subdomains, view.vz.gay, and pub.vz.gay
  const navigateToHost = useCallback((targetHost: string) => {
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
    if (next.mode === 'app' && next.appType) {
      setHomeFilter(next.appType);
      setActiveView('home');
      setActiveDocId(null);
    } else if (next.mode === 'hub') {
      setHomeFilter('all');
      setActiveView('home');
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

  // Load workspace documents from server only after Auth0 SSO authentication
  const fetchDocuments = useCallback(async () => {
    if (!auth0Authenticated) {
      setDocuments([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const token = bearerToken || (await getAuth0AccessToken());
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/documents', { headers });
      if (!res.ok) return;
      const data = (await res.json()) as {
        documents: DeskDocument[];
        activeCollaborators?: Record<string, number>;
      };
      setDocuments(data.documents || []);
      if (data.activeCollaborators) {
        setActiveCollaborators(data.activeCollaborators);
      }
    } catch {
      // Keep current state
    } finally {
      setLoading(false);
    }
  }, [auth0Authenticated, bearerToken, getAuth0AccessToken]);

  useEffect(() => {
    void fetchDocuments();
  }, [fetchDocuments]);

  // Handle incoming remote sync from WebSocket room (monotonic version guard prevents stale overwrites)
  const handleRemoteSync = useCallback((remoteDoc: DeskDocument) => {
    setDocuments((prev) => {
      const existing = prev.find((d) => d.id === remoteDoc.id);
      if (!existing) return [remoteDoc, ...prev];
      if (typeof existing.version === 'number' && typeof remoteDoc.version === 'number') {
        if (remoteDoc.version < existing.version) {
          return prev;
        }
        if (remoteDoc.version === existing.version && remoteDoc.updatedAt < existing.updatedAt) {
          return prev;
        }
      }
      return prev.map((d) =>
        d.id === remoteDoc.id
          ? {
              ...remoteDoc,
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
      setSaveState('saved');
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

  const { status: realtimeStatus, collaborators, clientId, sendPresence } =
    useRealtimeRoom({
      docId: activeView === 'editor' && hostContext.mode !== 'ugc' && hostContext.mode !== 'unlisted'
        ? activeDocId
        : null,
      user,
      bearerToken,
      getAuth0AccessToken,
      onRemoteSync: handleRemoteSync,
      onAck: handleAck,
    });

  // Optimistic local edit + authoritative REST persistence (server pushes synced version to room peers)
  const patchActiveDocument = useCallback(
    (patch: Partial<DeskDocument>) => {
      if (!activeDocId) return;
      setSaveState('saving');
      const nowIso = new Date().toISOString();

      pendingPatchRef.current = { ...(pendingPatchRef.current || {}), ...patch };

      setDocuments((prev) =>
        prev.map((d) => (d.id === activeDocId ? { ...d, ...patch, updatedAt: nowIso } : d))
      );

      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
      }

      persistTimerRef.current = window.setTimeout(async () => {
        const mergedPatch = pendingPatchRef.current || patch;
        pendingPatchRef.current = null;
        persistTimerRef.current = null;

        try {
          const token = bearerToken || (await getAuth0AccessToken());
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (token) headers.Authorization = `Bearer ${token}`;
          const res = await fetch(`/api/documents/${activeDocId}`, {
            method: 'PUT',
            headers,
            body: JSON.stringify({
              ...mergedPatch,
              clientId,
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
            setDocuments((prev) =>
              prev.map((d) => (d.id === data.document.id ? data.document : d))
            );
          } else {
            showActionToast(
              lang === 'id'
                ? 'Perubahan gagal disimpan ke server. Periksa hak akses atau koneksi Anda.'
                : 'Failed to save changes to server. Please check permissions or connection.'
            );
          }
        } catch {
          showActionToast(
            lang === 'id'
              ? 'Koneksi terputus saat menyimpan perubahan.'
              : 'Connection lost while saving changes.'
          );
        } finally {
          setSaveState('saved');
        }
      }, 220);
    },
    [activeDocId, bearerToken, clientId, getAuth0AccessToken, lang, showActionToast, user]
  );

  const handleSaveSnapshot = useCallback(
    async (note?: string) => {
      if (!activeDocId || savingSnapshot) return;
      setSavingSnapshot(true);
      setSaveState('saving');

      let flushedPatch: Partial<DeskDocument> | undefined;
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
      if (pendingPatchRef.current) {
        flushedPatch = pendingPatchRef.current;
        pendingPatchRef.current = null;
      }

      try {
        const token = bearerToken || (await getAuth0AccessToken());
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch(`/api/documents/${activeDocId}/snapshot`, {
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
          setDocuments((prev) =>
            prev.map((d) => (d.id === data.document.id ? data.document : d))
          );
          setSnapshotSavedFlash(true);
          if (snapshotFlashTimerRef.current !== null) {
            window.clearTimeout(snapshotFlashTimerRef.current);
          }
          snapshotFlashTimerRef.current = window.setTimeout(() => {
            setSnapshotSavedFlash(false);
          }, 2200);
        }
      } finally {
        setSavingSnapshot(false);
        setSaveState('saved');
      }
    },
    [activeDocId, bearerToken, getAuth0AccessToken, savingSnapshot, user]
  );

  const handleCreateDocument = useCallback(
    async (type: DeskDocType, customTitle?: string, extraPayload?: Partial<DeskDocument>) => {
      if (!user) return;
      const label = DESK_COPY[lang].docTypes[type].label;
      const defaultTitle = lang === 'id' ? `Berkas Baru ${label}` : `Untitled ${label}`;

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
      if (!res.ok) return;
      const data = (await res.json()) as { document: DeskDocument };
      setDocuments((prev) => [data.document, ...prev]);
      setActiveDocId(data.document.id);
      setActiveView('editor');
    },
    [bearerToken, getAuth0AccessToken, lang, user]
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

  const handleOpenDocument = (doc: DeskDocument) => {
    setActiveDocId(doc.id);
    setActiveView('editor');
  };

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
    await handleCreateDocument(doc.type, `${doc.title} (Copy)`, {
      folder: doc.folder,
      docContent: doc.docContent,
      sheetData: doc.sheetData,
      presentationData: doc.presentationData,
      flowchartData: doc.flowchartData,
      formData: doc.formData,
      diaryData: doc.diaryData,
      pressData: doc.pressData,
      drawData: doc.drawData,
      craftData: doc.craftData,
      designData: doc.designData,
      motionData: doc.motionData,
      mathData: doc.mathData,
      ekonometricsData: doc.ekonometricsData,
      metricsData: doc.metricsData,
      chatData: doc.chatData,
      groupsData: doc.groupsData,
      contactsData: doc.contactsData,
      docSettings: doc.docSettings,
    });
  };

  const handleDeleteDocument = async (doc: DeskDocument) => {
    const prevDocs = documents;
    const prevActiveId = activeDocId;
    const prevActiveView = activeView;

    setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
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
    } catch {
      setDocuments(prevDocs);
      setActiveDocId(prevActiveId);
      setActiveView(prevActiveView);
      showActionToast(
        lang === 'id'
          ? 'Gagal menghapus dokumen. Periksa hak akses atau koneksi Anda.'
          : 'Failed to delete document. Please check your permissions or connection.'
      );
    }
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

  const handleShortenViaLinks = async (targetUrl: string, title: string): Promise<string> => {
    const token = bearerToken || (await getAuth0AccessToken());
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch('/api/ecosystem/links/shorten', {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetUrl, title }),
    });
    const data = (await res.json()) as { shortlink?: { shortUrl: string }; error?: string };
    if (!res.ok || !data.shortlink) {
      throw new Error(data.error || 'Gagal mempersingkat tautan.');
    }
    return data.shortlink.shortUrl;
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
    values: Record<string, string>
  ) => {
    if (!activeDoc || activeDoc.type !== 'forms') return;
    const token = bearerToken || (await getAuth0AccessToken());
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/documents/${activeDoc.id}/responses`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ respondent, values }),
    });
    const data = (await res.json()) as { document?: DeskDocument; error?: string };
    if (!res.ok || !data.document) {
      throw new Error(data.error || 'Failed to submit form response');
    }
    setDocuments((prev) =>
      prev.map((d) => (d.id === data.document!.id ? data.document! : d))
    );
  };

  const handleOpenFormResponsesInSheets = async () => {
    if (!activeDoc || activeDoc.type !== 'forms' || !activeDoc.formData) return;
    const { fields, responses } = activeDoc.formData;
    const cells: Record<string, string> = {};
    const headers = ['Submitted At', 'Respondent', ...fields.map((f) => f.label)];
    headers.forEach((h, cIdx) => {
      cells[formatCellRef(cIdx, 0)] = h;
    });
    responses.forEach((r, rIdx) => {
      cells[formatCellRef(0, rIdx + 1)] = new Date(r.submittedAt).toLocaleString();
      cells[formatCellRef(1, rIdx + 1)] = r.respondent;
      fields.forEach((f, fIdx) => {
        cells[formatCellRef(fIdx + 2, rIdx + 1)] = r.values[f.id] ?? '';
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

  const handleInsertAiText = (aiText: string) => {
    if (!activeDoc) return;
    if (activeDoc.type === 'docs') {
      const next = `${(activeDoc.docContent ?? '').trim()}\n\n${aiText.trim()}\n`;
      patchActiveDocument({ docContent: next });
    } else if (activeDoc.type === 'presentations' && activeDoc.presentationData) {
      const next = `${activeDoc.presentationData.markdown.trim()}\n\n---\n\n${aiText.trim()}`;
      patchActiveDocument({
        presentationData: { ...activeDoc.presentationData, markdown: next },
      });
    } else if (activeDoc.type === 'diary' && activeDoc.diaryData) {
      const entries = [...activeDoc.diaryData.entries];
      if (entries.length > 0) {
        entries[0] = { ...entries[0], body: `${entries[0].body.trim()}\n\n${aiText.trim()}` };
        patchActiveDocument({ diaryData: { ...activeDoc.diaryData, entries } });
      }
    }
  };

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

  // Aggregate VZ Contacts & VZ Groups for the SharePublishModal SSO email picker
  const allContacts: ContactEntry[] = useMemo(
    () => documents.flatMap((d) => d.contactsData?.contacts ?? []),
    [documents]
  );

  const allGroups: TeamGroup[] = useMemo(
    () => documents.flatMap((d) => d.groupsData?.groups ?? []),
    [documents]
  );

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
      if (shortcutsModalOpen) {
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
        void handleCreateDocument(targetType);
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

  // Dedicated public viewer for view.vz.gay, pub.vz.gay (SEO indexable) and /s/:token (noindex)
  if (
    (hostContext.mode === 'ugc' || hostContext.mode === 'unlisted') &&
    activeView !== 'legal' &&
    activeView !== 'changelog' &&
    activeView !== 'vault' &&
    activeView !== 'moderation'
  ) {
    return (
      <PublicViewerPage
        hostContext={hostContext}
        lang={lang}
        onExitToDesk={exitPublicViewerToDesk}
        onSwitchUgcSlug={(slug, asAlias) => navigateToUgcPreview(slug, asAlias)}
        onOpenLegal={navigateToLegal}
        onOpenChangelog={navigateToChangelog}
      />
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
        counts={counts}
        publishedCount={publishedDocs.length}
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
            navigateToVault();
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
          void handleCreateDocument(type);
        }}
        onExitSubdomainMode={() => navigateToHost(DESK_HUB_HOST)}
        onSwitchHost={navigateToHost}
        onOpenAuthPanel={() => setAuthModalOpen(true)}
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
          onOpenVault={() =>
            setVaultState({
              open: true,
              tab: activeView === 'editor' && activeDoc ? 'encrypt' : 'decrypt',
            })
          }
          onOpenShare={() => activeDoc && setShareDocId(activeDoc.id)}
          onOpenAuth={() => setAuthModalOpen(true)}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 min-w-0 max-w-full overflow-x-hidden">
          {activeView === 'home' && (
            <WorkspaceHome
              lang={lang}
              hostContext={hostContext}
              documents={documents}
              user={user}
              loading={loading}
              filter={homeFilter}
              searchQuery={searchQuery}
              activeCollaborators={activeCollaborators}
              onFilterChange={setHomeFilter}
              onSearchChange={setSearchQuery}
              onCreateDocument={(type) => void handleCreateDocument(type)}
              onCreateFromTemplate={(type, title, payload) =>
                void handleCreateDocument(type, title, payload)
              }
              onOpenDocument={handleOpenDocument}
              onOpenShareModal={(doc) => setShareDocId(doc.id)}
              onToggleStar={(doc) => void handleToggleStar(doc)}
              onDuplicateDocument={(doc) => void handleDuplicateDocument(doc)}
              onDeleteDocument={(doc) => void handleDeleteDocument(doc)}
              onOpenVaultDecrypt={() => setVaultState({ open: true, tab: 'decrypt' })}
              onSwitchHost={navigateToHost}
              searchInputRef={homeSearchInputRef}
            />
          )}

          {activeView === 'ecosystem' && (
            <EcosystemSyncView
              lang={lang}
              initialTab={activeEcosystemTab}
              bearerToken={bearerToken}
              onImportFileToDocs={(file) => void handleImportVzFileToDocs(file)}
            />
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
                void handleCreateDocument(type, `${appTitle} — Draft`)
              }
              onSwitchSubdomain={(domain) => navigateToHost(domain)}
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
              onRestoreDeskDocument={handleRestoreDecryptedDocument}
              onBackWorkspace={() => {
                clearSpecialPathIfNeeded();
                setActiveView('home');
              }}
            />
          )}

          {activeView === 'editor' && activeDoc && (
            <>
              {activeDoc.type === 'docs' && (
                <DocsEditor
                  doc={activeDoc}
                  lang={lang}
                  contacts={documents.flatMap((d) => d.contactsData?.contacts || [])}
                  onChangeContent={(docContent) => patchActiveDocument({ docContent })}
                  onChangeDocSettings={(docSettings) => patchActiveDocument({ docSettings })}
                  onPatchDocument={patchActiveDocument}
                />
              )}

              {activeDoc.type === 'sheets' && (
                <SheetsEditor
                  doc={activeDoc}
                  lang={lang}
                  collaborators={collaborators}
                  clientId={clientId}
                  onChangeSheet={(sheetData: SheetData) => patchActiveDocument({ sheetData })}
                  onActiveCellChange={(activeCell) => sendPresence({ activeCell })}
                />
              )}

              {activeDoc.type === 'presentations' && (
                <PresentationsEditor
                  doc={activeDoc}
                  lang={lang}
                  onChangePresentation={(presentationData: PresentationData) =>
                    patchActiveDocument({ presentationData })
                  }
                  onSlideChange={(activeSlide) => sendPresence({ activeSlide })}
                />
              )}

              {activeDoc.type === 'flowcharts' && (
                <FlowchartsEditor
                  doc={activeDoc}
                  lang={lang}
                  onChangeFlowchart={(flowchartData: FlowchartData) =>
                    patchActiveDocument({ flowchartData })
                  }
                  onSelectNode={(activeNodeId) => sendPresence({ activeNodeId })}
                />
              )}

              {activeDoc.type === 'forms' && (
                <FormsEditor
                  doc={activeDoc}
                  lang={lang}
                  onChangeForm={(formData: FormDataModel) => patchActiveDocument({ formData })}
                  onSubmitResponse={handleSubmitFormResponse}
                  onOpenResponsesInSheets={() => void handleOpenFormResponsesInSheets()}
                  onEnablePublicFormLink={async () => {
                    const updated = await handleSaveSharing(activeDoc.id, {
                      ...activeDoc.sharing,
                      visibility: 'unlisted',
                    });
                    return updated.sharing.unlistedToken;
                  }}
                />
              )}

              {activeDoc.type === 'diary' && (
                <DiaryEditor
                  doc={activeDoc}
                  lang={lang}
                  onChangeDiary={(diaryData: DiaryData) => patchActiveDocument({ diaryData })}
                />
              )}

              {activeDoc.type === 'press' && (
                <PressEditor
                  doc={activeDoc}
                  lang={lang}
                  onChangePress={(pressData: PressData) => patchActiveDocument({ pressData })}
                />
              )}

              {activeDoc.type === 'draw' && (
                <DrawEditor
                  doc={activeDoc}
                  lang={lang}
                  onChangeDraw={(drawData: DrawData) => patchActiveDocument({ drawData })}
                />
              )}

              {activeDoc.type === 'craft' && (
                <CraftEditor
                  doc={activeDoc}
                  lang={lang}
                  onChangeCraft={(craftData: CraftData) => patchActiveDocument({ craftData })}
                />
              )}

              {activeDoc.type === 'design' && (
                <DesignEditor
                  doc={activeDoc}
                  lang={lang}
                  onChangeDesign={(designData: DesignData) => patchActiveDocument({ designData })}
                />
              )}

              {activeDoc.type === 'motion' && (
                <MotionEditor
                  doc={activeDoc}
                  lang={lang}
                  onChangeMotion={(motionData: MotionData) => patchActiveDocument({ motionData })}
                />
              )}

              {activeDoc.type === 'math' && (
                <MathEditor
                  doc={activeDoc}
                  lang={lang}
                  onChangeMath={(mathData: MathData) => patchActiveDocument({ mathData })}
                />
              )}

              {activeDoc.type === 'ekonometrics' && (
                <EkonometricsEditor
                  doc={activeDoc}
                  lang={lang}
                  onChangeEkonometrics={(ekonometricsData: EkonometricsData) =>
                    patchActiveDocument({ ekonometricsData })
                  }
                />
              )}

              {activeDoc.type === 'metrics' && (
                <MetricsEditor
                  doc={activeDoc}
                  lang={lang}
                  publishedDocs={publishedDocs}
                  onChangeMetrics={(metricsData: MetricsData) =>
                    patchActiveDocument({ metricsData })
                  }
                />
              )}

              {activeDoc.type === 'chat' && user && (
                <ChatEditor
                  doc={activeDoc}
                  lang={lang}
                  user={user}
                  onChangeChat={(chatData: ChatData) => patchActiveDocument({ chatData })}
                />
              )}

              {activeDoc.type === 'groups' && (
                <GroupsEditor
                  doc={activeDoc}
                  lang={lang}
                  onChangeGroups={(groupsData: GroupsData) => patchActiveDocument({ groupsData })}
                />
              )}

              {activeDoc.type === 'contacts' && (
                <ContactsEditor
                  doc={activeDoc}
                  lang={lang}
                  onChangeContacts={(contactsData: ContactsData) =>
                    patchActiveDocument({ contactsData })
                  }
                />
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
            void handleCreateDocument(type);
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
        bearerToken={bearerToken}
        onClose={() => setAiOpen(false)}
        onInsertText={handleInsertAiText}
      />

      <DocumentActivityPanel
        isOpen={activityOpen && activeView === 'editor'}
        lang={lang}
        activeDoc={activeDoc}
        savingSnapshot={savingSnapshot}
        onSaveSnapshot={handleSaveSnapshot}
        onClose={() => setActivityOpen(false)}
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

      <SharePublishModal
        isOpen={Boolean(shareModalDoc)}
        doc={shareModalDoc}
        lang={lang}
        contacts={allContacts}
        groups={allGroups}
        onClose={() => setShareDocId(null)}
        onSaveSharing={handleSaveSharing}
        onShortenUrl={handleShortenViaLinks}
        onPreviewUnlisted={navigateToUnlistedPreview}
        onPreviewUgc={navigateToUgcPreview}
      />

      <VaultModal
        isOpen={vaultState.open}
        initialTab={vaultState.tab}
        lang={lang}
        activeDoc={activeDoc}
        vault={anfVault}
        onClose={() => setVaultState((prev) => ({ ...prev, open: false }))}
        onRestoreDeskDocument={handleRestoreDecryptedDocument}
        onOpenFullVault={() => {
          setVaultState((prev) => ({ ...prev, open: false }));
          navigateToVault();
        }}
      />

      <Auth0Modal
        isOpen={authModalOpen}
        lang={lang}
        user={user}
        auth0Authenticated={auth0Authenticated}
        authLoading={authLoading}
        auth0Error={auth0Error}
        auth0Config={auth0Config}
        onClose={() => setAuthModalOpen(false)}
        onLoginWithAuth0={loginWithAuth0}
        onSignupWithAuth0={signupWithAuth0}
        onSignOut={signOut}
      />
      {actionToast && (
        <div
          role="alert"
          className="fixed bottom-nav-safe lg:bottom-5 right-4 z-50 max-w-sm rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-[#1E1419] px-4 py-2.5 text-xs font-medium text-rose-800 dark:text-rose-200 shadow-lg"
        >
          {actionToast}
        </div>
      )}
    </div>
  );
}
