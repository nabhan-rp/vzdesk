import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  AtSign,
  Bell,
  BellOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Copy,
  Eye,
  EyeOff,
  Flag,
  Globe,
  Hash,
  Link2,
  Lock,
  LogIn,
  Maximize2,
  MessageSquare,
  Minimize2,
  Pencil,
  Play,
  Send,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import { useRealtimeRoom } from '../hooks/useRealtimeRoom';
import type {
  AuthUser,
  DeskDocument,
  DocumentPublicComment,
  HostContext,
  Language,
  LegalTab,
  ShareRole,
} from '../types/desk';
import { resolveUnlistedRole } from '../utils/commChannelAccess';
import {
  APP_SUBDOMAIN_MAP,
  buildUgcSeoMeta,
  buildUnlistedShareUrl,
  UGC_ALIAS_HOST,
  UGC_CANONICAL_HOST,
  type UgcSeoMeta,
} from '../utils/hybridRouter';
import { resolveFontFamilyCss } from '../utils/customFonts';
import { splitSlides } from '../utils/markdownEngine';
import { computeOlsRegression, evaluateScientificExpr, isSafeDesignImageHref } from '../utils/quantEngine';
import {
  evaluateSharePermissionsMatrix,
  resolveFormFieldRegex,
  validateFormFileUpload,
  validateFormResponseFields,
} from '../utils/securityPolicy';
import { applyClientSeoMeta, buildSubdomainSeoMeta } from '../utils/seoManager';
import { evaluateSheet, formatCellRef } from '../utils/sheetEngine';
import { sanitizeGuestDisplayName } from '../utils/unlistedCollabPolicy';
import { setWorkspaceAssetTargetDocContext } from '../utils/workspaceAssets';
import { BrandFooter } from './BrandFooter';
import type { ReportContentTarget } from './ReportContentModal';
import { UniversalDocumentEditor } from './UniversalDocumentEditor';
import {
  applyMentionCandidateToText,
  buildChatMentionCandidates,
  canUserTriggerMassMention,
  DEFAULT_CHAT_NOTIFICATION_SETTINGS,
  doesMessageMentionUser,
  evaluateIncomingChatMessageNotification,
  extractActiveMentionQuery,
  filterChatMentionCandidates,
  formatChatNotificationPayload,
  getChatRoleLabel,
  playChatNotificationChime,
  resolveEffectiveMassMentionPolicy,
  resolveUserChatRole,
  validateChatMessageMentions,
  type ChatMentionCandidate,
} from '../utils/chatNotificationEngine';
import { ChatMentionAutocompletePopover } from './editors/ChatModals';
import { FormRespondentView, type FormSubmitPayload, type FormSubmitResult } from './editors/FormRespondentView';
import { MarkdownRenderer } from './editors/MarkdownRenderer';

const GUEST_NAME_SESSION_KEY = 'vz_unlisted_collab_guest_name_v1';

interface PublicViewerPageProps {
  hostContext: HostContext;
  lang: Language;
  authUser?: AuthUser | null;
  bearerToken?: string | null;
  getAuth0AccessToken?: (forceRefresh?: boolean) => Promise<string | null>;
  onLoginWithAuth0?: () => void;
  onExitToDesk: () => void;
  onOpenDocInDesk?: (docId: string) => void;
  onSwitchUgcSlug: (slug: string, asAlias?: boolean) => void;
  onOpenLegal: (tab: LegalTab) => void;
  onOpenChangelog: () => void;
  onReportContent?: (target: ReportContentTarget) => void;
}

export function PublicViewerPage({
  hostContext,
  lang,
  authUser = null,
  bearerToken = null,
  getAuth0AccessToken,
  onLoginWithAuth0,
  onExitToDesk,
  onOpenDocInDesk,
  onSwitchUgcSlug,
  onOpenLegal,
  onOpenChangelog,
  onReportContent,
}: PublicViewerPageProps) {
  const t = DESK_COPY[lang];
  const isId = lang === 'id';
  const [doc, setDoc] = useState<DeskDocument | null>(null);
  const [seo, setSeo] = useState<UgcSeoMeta | null>(null);
  const [directory, setDirectory] = useState<{ document: DeskDocument; seo: UgcSeoMeta }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [takenDownInfo, setTakenDownInfo] = useState<{ reason: string } | null>(null);
  const [unlistedRole, setUnlistedRole] = useState<ShareRole>('viewer');
  const [channelScoped, setChannelScoped] = useState(false);

  // Public unlisted comments state (for commenter & editor roles)
  const [commentAuthor, setCommentAuthor] = useState('');
  const [commentText, setCommentText] = useState('');
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);

  // Public unlisted VZ Chat messaging state (for editor / channel post role)
  const [publicChatChannelId, setPublicChatChannelId] = useState('');
  const [publicChatName, setPublicChatName] = useState('');
  const [publicChatText, setPublicChatText] = useState('');
  const [publicChatSending, setPublicChatSending] = useState(false);
  const [publicChatError, setPublicChatError] = useState<string | null>(null);
  const [publicChatMentionsOnly, setPublicChatMentionsOnly] = useState(false);
  const [publicChatNotifMode, setPublicChatNotifMode] = useState<'off' | 'all' | 'mentions'>('off');
  const [publicChatNotifToast, setPublicChatNotifToast] = useState<string | null>(null);
  const [publicChatMentionDismissed, setPublicChatMentionDismissed] = useState(false);
  const [publicChatMentionActiveIdx, setPublicChatMentionActiveIdx] = useState(0);
  const [publicChatUnreadMentionsByChannel, setPublicChatUnreadMentionsByChannel] = useState<
    Record<string, number>
  >({});
  const publicChatInputRef = useRef<HTMLInputElement | null>(null);
  const publicChatSeenIdsRef = useRef<Set<string> | null>(null);
  const publicChatLastDocIdRef = useRef<string | null>(null);

  // Personal link one-time key from URL query (?key=pk_...)
  const personalFormKey = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    return params.get('key')?.trim() || null;
  }, []);

  // Fullscreen & F5 Presentation Mode for unlisted / public VZ Presentations links
  const [presentingPublicSlides, setPresentingPublicSlides] = useState(false);
  const [publicSlideIndex, setPublicSlideIndex] = useState(0);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const presentationOverlayRef = useRef<HTMLDivElement | null>(null);
  const touchSwipeStartXRef = useRef<number | null>(null);

  const publicPresentationSlides = useMemo(() => {
    if (doc?.type !== 'presentations' || !doc.presentationData) return [];
    return splitSlides(doc.presentationData.markdown);
  }, [doc]);

  const enterPublicPresentation = useCallback(
    (startIdx = 0, requestNativeFs = true) => {
      setPublicSlideIndex(Math.max(0, startIdx));
      setPresentingPublicSlides(true);
      if (requestNativeFs && typeof document !== 'undefined' && document.documentElement.requestFullscreen) {
        void document.documentElement.requestFullscreen().catch(() => undefined);
      }
    },
    []
  );

  const exitPublicPresentation = useCallback(() => {
    setPresentingPublicSlides(false);
    if (typeof document !== 'undefined' && document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => undefined);
    }
  }, []);

  const toggleNativeFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
    } else {
      const target = presentationOverlayRef.current || document.documentElement;
      void target.requestFullscreen?.().catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFsChange = () => setIsNativeFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (doc?.type !== 'presentations' || publicPresentationSlides.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement | null)?.isContentEditable) {
        return;
      }
      if (e.key === 'F5' && !presentingPublicSlides) {
        e.preventDefault();
        enterPublicPresentation(0, true);
        return;
      }
      if (!presentingPublicSlides) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        exitPublicPresentation();
      } else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown' || e.key === 'Enter') {
        e.preventDefault();
        setPublicSlideIndex((i) => Math.min(publicPresentationSlides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || e.key === 'Backspace') {
        e.preventDefault();
        setPublicSlideIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setPublicSlideIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setPublicSlideIndex(publicPresentationSlides.length - 1);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleNativeFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    doc?.type,
    enterPublicPresentation,
    exitPublicPresentation,
    presentingPublicSlides,
    publicPresentationSlides.length,
    toggleNativeFullscreen,
  ]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setTakenDownInfo(null);
    setDoc(null);
    setUnlistedRole('viewer');
    setChannelScoped(false);
    setCommentError(null);
    setPublicChatError(null);

    const load = async () => {
      try {
        if (hostContext.mode === 'unlisted' && hostContext.shareToken) {
          const keyQuery = personalFormKey ? `?key=${encodeURIComponent(personalFormKey)}` : '';
          const res = await fetch(
            `/api/public/unlisted/${encodeURIComponent(hostContext.shareToken)}${keyQuery}`
          );
          const data = (await res.json()) as {
            document?: DeskDocument;
            unlistedRole?: ShareRole;
            channelScoped?: boolean;
            channelId?: string;
            takenDown?: boolean;
            reason?: string;
            error?: string;
          };
          if (res.status === 410 || data.takenDown) {
            if (active) {
              setTakenDownInfo({
                reason:
                  data.reason ||
                  data.error ||
                  'Konten ini telah diturunkan oleh moderasi VZ Desk.',
              });
            }
            return;
          }
          if (!res.ok || !data.document) {
            throw new Error(data.error || 'Tautan tidak ditemukan atau sudah dicabut.');
          }
          if (active) {
            setDoc(data.document);
            setSeo(buildUgcSeoMeta(data.document));
            setUnlistedRole(data.unlistedRole || resolveUnlistedRole(data.document.sharing));
            setChannelScoped(Boolean(data.channelScoped));
            if (data.document.type === 'chat' && data.document.chatData?.channels?.length) {
              setPublicChatChannelId(data.channelId || data.document.chatData.channels[0].id);
            }
          }
        } else if (hostContext.mode === 'ugc' && hostContext.slug) {
          const res = await fetch(`/api/public/ugc/${encodeURIComponent(hostContext.slug)}`);
          const data = (await res.json()) as {
            document?: DeskDocument;
            seo?: UgcSeoMeta;
            takenDown?: boolean;
            reason?: string;
            error?: string;
          };
          if (res.status === 410 || data.takenDown) {
            if (active) {
              setTakenDownInfo({
                reason:
                  data.reason ||
                  data.error ||
                  'Publikasi ini telah diturunkan oleh moderasi VZ Desk.',
              });
            }
            return;
          }
          if (!res.ok || !data.document) {
            throw new Error(data.error || 'Publikasi tidak ditemukan di view.vz.gay.');
          }
          if (active) {
            setDoc(data.document);
            setSeo(data.seo || buildUgcSeoMeta(data.document));
          }
        } else {
          const res = await fetch('/api/public/ugc');
          const data = (await res.json()) as { items?: { document: DeskDocument; seo: UgcSeoMeta }[] };
          if (active) {
            setDirectory(data.items || []);
          }
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load public content');
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [hostContext.mode, hostContext.shareToken, hostContext.slug]);

  // Synchronize document <head> SEO & Robots tags dynamically
  useEffect(() => {
    const computedSeo = buildSubdomainSeoMeta({
      hostContext,
      lang,
      activeDoc: doc,
    });
    applyClientSeoMeta(computedSeo);
  }, [doc, seo, hostContext, lang]);

  // Collaborative unlisted Editor mode state (Read-First -> Click Green Button -> Live Editor)
  const [viewMode, setViewMode] = useState<'read' | 'edit'>('read');
  const [guestName, setGuestName] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return sanitizeGuestDisplayName(window.sessionStorage.getItem(GUEST_NAME_SESSION_KEY) || '');
    } catch {
      return '';
    }
  });
  const [guestPromptOpen, setGuestPromptOpen] = useState(false);
  const [guestNameDraft, setGuestNameDraft] = useState('');
  const [guestNameError, setGuestNameError] = useState<string | null>(null);
  const [collabSaveState, setCollabSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [collabToast, setCollabToast] = useState<{ kind: 'info' | 'success' | 'error'; text: string } | null>(null);
  const [remoteSyncRevision, setRemoteSyncRevision] = useState(0);
  const pendingPatchRef = useRef<Partial<DeskDocument>>({});
  const saveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // In-place Copy & Shortcut execution state for signed-in SSO users
  const [recipientActionNotice, setRecipientActionNotice] = useState<{
    kind: 'info' | 'success' | 'error';
    text: string;
    createdDocId?: string;
    needsLogin?: boolean;
  } | null>(null);
  const [recipientBusyAction, setRecipientBusyAction] = useState<'copy' | 'shortcut' | null>(null);

  const showCollabToast = useCallback((text: string, kind: 'info' | 'success' | 'error' = 'info') => {
    setCollabToast({ text, kind });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setCollabToast(null), 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Reset editor mode when switching share token / slug
  useEffect(() => {
    setViewMode('read');
    setGuestPromptOpen(false);
    setRecipientActionNotice(null);
    setCollabSaveState('idle');
    pendingPatchRef.current = {};
  }, [hostContext.mode, hostContext.shareToken, hostContext.slug]);

  // Configure owner-attributed R2 media storage & guest SSO gate while in collaborative edit mode
  useEffect(() => {
    if (
      viewMode === 'edit' &&
      hostContext.mode === 'unlisted' &&
      hostContext.shareToken &&
      doc &&
      unlistedRole === 'editor'
    ) {
      setWorkspaceAssetTargetDocContext({
        docId: doc.id,
        shareToken: hostContext.shareToken,
        requireSsoForUpload: !authUser,
        ownerName: doc.ownerName,
      });
      return () => {
        setWorkspaceAssetTargetDocContext(null);
      };
    }
    setWorkspaceAssetTargetDocContext(null);
    return undefined;
  }, [viewMode, hostContext.mode, hostContext.shareToken, doc?.id, doc?.ownerName, unlistedRole, authUser]);

  const effectiveEditorUser: AuthUser = useMemo(() => {
    if (authUser) return authUser;
    const cleanName = guestName || (isId ? 'Tamu Kolaborator' : 'Guest Collaborator');
    return {
      id: `guest:${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'anon'}`,
      sub: `guest:${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'anon'}`,
      name: cleanName,
      email: 'guest@unlisted.vz.gay',
      provider: 'workspace',
      color: '#10B981',
    };
  }, [authUser, guestName, isId]);

  const isLiveCollabActive =
    viewMode === 'edit' &&
    hostContext.mode === 'unlisted' &&
    Boolean(hostContext.shareToken) &&
    unlistedRole === 'editor' &&
    Boolean(doc);

  const {
    status: realtimeStatus,
    collaborators: realtimeCollaborators,
    clientId: realtimeClientId,
    sendPatch: sendRealtimePatch,
    sendPresence: sendRealtimePresence,
  } = useRealtimeRoom({
    docId: isLiveCollabActive && doc ? doc.id : null,
    user: authUser,
    bearerToken,
    getAuth0AccessToken: getAuth0AccessToken
      ? () => getAuth0AccessToken(false)
      : undefined,
    shareToken: isLiveCollabActive ? hostContext.shareToken || null : null,
    guestName: !authUser ? guestName : null,
    onRemoteSync: (remoteDoc) => {
      setDoc((prev) => {
        if (!prev) return remoteDoc;
        return {
          ...prev,
          ...remoteDoc,
        };
      });
      setRemoteSyncRevision((r) => r + 1);
    },
    onAck: (version, updatedAt) => {
      setDoc((prev) => (prev ? { ...prev, version, updatedAt } : prev));
      setCollabSaveState('saved');
    },
  });

  const flushUnlistedEditToServer = useCallback(async () => {
    if (!hostContext.shareToken || !doc) return;
    const patch = pendingPatchRef.current;
    if (!patch || Object.keys(patch).length === 0) return;
    pendingPatchRef.current = {};

    setCollabSaveState('saving');
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const token =
        bearerToken || (getAuth0AccessToken ? await getAuth0AccessToken(false) : null);
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(
        `/api/public/unlisted/${encodeURIComponent(hostContext.shareToken)}/document`,
        {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            patch,
            guestName: !authUser ? guestName : undefined,
            actorColor: effectiveEditorUser.color,
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        document?: DeskDocument;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(
          data.error ||
            (isId
              ? 'Gagal menyimpan perubahan kolaboratif ke server.'
              : 'Failed to save collaborative changes to server.')
        );
      }
      if (data.document) {
        setDoc((prev) =>
          prev
            ? {
                ...prev,
                version: data.document!.version,
                updatedAt: data.document!.updatedAt,
              }
            : data.document!
        );
      }
      setCollabSaveState('saved');
    } catch (err) {
      setCollabSaveState('error');
      showCollabToast(
        err instanceof Error
          ? err.message
          : isId
          ? 'Gagal menyimpan perubahan kolaboratif.'
          : 'Failed to save collaborative changes.',
        'error'
      );
    }
  }, [
    hostContext.shareToken,
    doc,
    bearerToken,
    getAuth0AccessToken,
    authUser,
    guestName,
    effectiveEditorUser.color,
    isId,
    showCollabToast,
  ]);

  const handlePatchUnlistedDocument = useCallback(
    (patch: Partial<DeskDocument>) => {
      if (!doc || unlistedRole !== 'editor') return;
      setDoc((prev) => (prev ? { ...prev, ...patch } : prev));
      pendingPatchRef.current = { ...pendingPatchRef.current, ...patch };
      setCollabSaveState('saving');

      // Broadcast immediately over WebSocket/DO if connected
      sendRealtimePatch(patch);

      // Persist authoritatively via REST (debounced) so changes always land in DB
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        void flushUnlistedEditToServer();
      }, 450);
    },
    [doc, unlistedRole, sendRealtimePatch, flushUnlistedEditToServer]
  );

  const handleEnterCollaborativeEditor = () => {
    if (hostContext.mode !== 'unlisted' || unlistedRole !== 'editor') return;
    if (authUser) {
      setViewMode('edit');
      return;
    }
    if (guestName.trim().length >= 2) {
      setViewMode('edit');
      return;
    }
    setGuestNameDraft(guestName);
    setGuestNameError(null);
    setGuestPromptOpen(true);
  };

  const handleConfirmGuestName = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeGuestDisplayName(guestNameDraft);
    if (cleaned.length < 2) {
      setGuestNameError(
        isId
          ? 'Masukkan nama tampilan minimal 2 karakter sebelum mulai menyunting.'
          : 'Please enter a display name of at least 2 characters before editing.'
      );
      return;
    }
    setGuestName(cleaned);
    try {
      window.sessionStorage.setItem(GUEST_NAME_SESSION_KEY, cleaned);
    } catch {
      // ignore storage errors
    }
    setGuestPromptOpen(false);
    setViewMode('edit');
  };

  const handleInPlaceCopyOrShortcut = async (action: 'copy' | 'shortcut') => {
    if (!doc) return;
    if (!authUser) {
      setRecipientActionNotice({
        kind: 'info',
        needsLogin: true,
        text:
          action === 'copy'
            ? isId
              ? 'Masuk dengan akun SSO Auth0 untuk langsung menyalin berkas ini ke Berkas Pribadi Anda.'
              : 'Sign in with Auth0 SSO to copy this file directly to your Private Files.'
            : isId
            ? 'Masuk dengan akun SSO Auth0 untuk langsung menambahkan pintasan berkas ini di Ruang Kerja Anda.'
            : 'Sign in with Auth0 SSO to add a shortcut to this file in your Workspace.',
      });
      return;
    }

    setRecipientBusyAction(action);
    setRecipientActionNotice(null);
    try {
      let token =
        bearerToken || (getAuth0AccessToken ? await getAuth0AccessToken(false) : null);
      if (!token && getAuth0AccessToken) {
        token = await getAuth0AccessToken(true);
      }
      if (!token) {
        throw new Error(
          isId
            ? 'Sesi SSO Anda perlu diperbarui. Silakan masuk kembali.'
            : 'Your SSO session needs refresh. Please sign in again.'
        );
      }
      const qs =
        hostContext.mode === 'unlisted' && hostContext.shareToken
          ? `?token=${encodeURIComponent(hostContext.shareToken)}`
          : '';
      const res = await fetch(`/api/documents/${encodeURIComponent(doc.id)}/${action}${qs}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = (await res.json().catch(() => ({}))) as {
        document?: DeskDocument;
        error?: string;
      };
      if (!res.ok || !data.document) {
        throw new Error(
          data.error ||
            (action === 'copy'
              ? isId
                ? 'Gagal menyalin berkas ke akun Anda.'
                : 'Failed to copy file to your account.'
              : isId
              ? 'Gagal menambahkan pintasan ke Ruang Kerja Anda.'
              : 'Failed to add shortcut to your workspace.')
        );
      }
      setRecipientActionNotice({
        kind: 'success',
        createdDocId: data.document.id,
        text:
          action === 'copy'
            ? isId
              ? `Berhasil disalin ke Berkas Pribadi Anda ("${data.document.title}") tanpa keluar dari halaman ini.`
              : `Copied to your Private Files ("${data.document.title}") without leaving this page.`
            : isId
            ? `Pintasan "${data.document.title}" berhasil ditambahkan ke Ruang Kerja SSO Anda.`
            : `Shortcut "${data.document.title}" added to your SSO workspace.`,
      });
    } catch (err) {
      setRecipientActionNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Error',
      });
    } finally {
      setRecipientBusyAction(null);
    }
  };

  const submitPublicFormPayload = async (
    item: DeskDocument,
    payload: FormSubmitPayload
  ): Promise<FormSubmitResult> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = bearerToken || (getAuth0AccessToken ? await getAuth0AccessToken(false) : null);
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/documents/${encodeURIComponent(item.id)}/responses`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as FormSubmitResult & { error?: string };
    if (!res.ok) {
      throw new Error(
        data.error ||
          (lang === 'id' ? 'Gagal mengirim respons formulir.' : 'Failed to submit form response.')
      );
    }
    return {
      response: data.response,
      editToken: data.editToken,
      quizSummary: data.quizSummary,
    };
  };

  const updatePublicFormPayload = async (
    item: DeskDocument,
    responseId: string,
    editToken: string,
    payload: FormSubmitPayload
  ): Promise<FormSubmitResult> => {
    const res = await fetch(
      `/api/documents/${encodeURIComponent(item.id)}/responses/${encodeURIComponent(responseId)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, editToken }),
      }
    );
    const data = (await res.json().catch(() => ({}))) as FormSubmitResult & { error?: string };
    if (!res.ok) {
      throw new Error(
        data.error ||
          (lang === 'id' ? 'Gagal memperbarui respons formulir.' : 'Failed to update form response.')
      );
    }
    return {
      response: data.response,
      editToken: data.editToken || editToken,
      quizSummary: data.quizSummary,
    };
  };

  const handlePublicCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hostContext.shareToken || !commentText.trim()) return;
    setCommentError(null);
    setCommentSubmitting(true);
    try {
      const res = await fetch(
        `/api/public/unlisted/${encodeURIComponent(hostContext.shareToken)}/comments`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            authorName: commentAuthor.trim() || (lang === 'id' ? 'Tamu Tautan Rahasia' : 'Secret Link Guest'),
            text: commentText.trim(),
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        publicComments?: DocumentPublicComment[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || (lang === 'id' ? 'Gagal mengirim komentar.' : 'Failed to post comment.'));
      }
      setDoc((prev) => (prev ? { ...prev, publicComments: data.publicComments || prev.publicComments } : prev));
      setCommentText('');
    } catch (err) {
      setCommentError(err instanceof Error ? err.message : 'Error');
    } finally {
      setCommentSubmitting(false);
    }
  };

  useEffect(() => {
    if (!publicChatChannelId) return;
    setPublicChatUnreadMentionsByChannel((prev) =>
      prev[publicChatChannelId] ? { ...prev, [publicChatChannelId]: 0 } : prev
    );
  }, [publicChatChannelId]);

  // Opt-in public/guest VZ Chat incoming message observer (default strictly 'off')
  useEffect(() => {
    if (doc?.type !== 'chat' || !doc.chatData) return;
    if (publicChatLastDocIdRef.current !== doc.id || !publicChatSeenIdsRef.current) {
      publicChatLastDocIdRef.current = doc.id;
      const seed = new Set<string>();
      for (const ch of doc.chatData.channels || []) {
        for (const m of ch.messages || []) {
          seed.add(`${ch.id}:${m.id}`);
        }
      }
      publicChatSeenIdsRef.current = seed;
      return;
    }

    const seen = publicChatSeenIdsRef.current;
    const activeChId = publicChatChannelId || doc.chatData.channels[0]?.id || '';
    const effectiveViewer = {
      name: authUser?.name || publicChatName.trim(),
      email: authUser?.email || '',
    };
    const guestSettings = {
      ...DEFAULT_CHAT_NOTIFICATION_SETTINGS,
      enabled: publicChatNotifMode !== 'off',
      triggerMode: publicChatNotifMode === 'mentions' ? ('mentions' as const) : ('all' as const),
      browserNotifications: false,
      soundEnabled: true,
      unreadBadgeEnabled: true,
    };

    for (const ch of doc.chatData.channels || []) {
      for (const m of ch.messages || []) {
        const key = `${ch.id}:${m.id}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const decision = evaluateIncomingChatMessageNotification({
          message: m,
          channelId: ch.id,
          activeChannelId: activeChId,
          settings: guestSettings,
          currentUser: effectiveViewer,
          chatData: doc.chatData,
          ownerEmail: doc.ownerEmail,
        });

        if (decision.incrementMentionBadge) {
          setPublicChatUnreadMentionsByChannel((prev) => ({
            ...prev,
            [ch.id]: (prev[ch.id] || 0) + 1,
          }));
        }

        if (decision.shouldAlert) {
          if (decision.playSound) playChatNotificationChime();
          const payload = formatChatNotificationPayload({
            message: m,
            channelName: ch.name,
            roomTitle: doc.title,
            settings: guestSettings,
            lang,
          });
          setPublicChatNotifToast(`${payload.title}: ${payload.body}`);
        }
      }
    }
  }, [authUser?.email, authUser?.name, doc, lang, publicChatChannelId, publicChatName, publicChatNotifMode]);

  const handlePublicChatSend = async (e: React.FormEvent, channelId: string) => {
    e.preventDefault();
    const trimmedText = publicChatText.trim();
    if (!hostContext.shareToken || !trimmedText) return;
    const ownerNorm = (doc?.ownerEmail || '').trim().toLowerCase();
    const callerNorm = (authUser?.email || '').trim().toLowerCase();
    const mentionCheck = validateChatMessageMentions({
      text: trimmedText,
      chatData: doc?.chatData,
      channelId,
      userEmail: callerNorm,
      isRoomCreator: Boolean(callerNorm && ownerNorm && callerNorm === ownerNorm),
      ownerEmail: doc?.ownerEmail,
      lang,
    });
    if (!mentionCheck.ok) {
      setPublicChatError(mentionCheck.error);
      return;
    }
    setPublicChatError(null);
    setPublicChatSending(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (bearerToken) {
        headers.Authorization = `Bearer ${bearerToken}`;
      }
      const res = await fetch(
        `/api/public/unlisted/${encodeURIComponent(hostContext.shareToken)}/chat-message`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            channelId,
            senderName:
              publicChatName.trim() ||
              authUser?.name ||
              (lang === 'id' ? 'Tamu Chat' : 'Chat Guest'),
            text: trimmedText,
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        document?: DeskDocument;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || (lang === 'id' ? 'Gagal mengirim pesan.' : 'Failed to send message.'));
      }
      if (data.document) {
        setDoc(data.document);
      }
      setPublicChatText('');
      setPublicChatMentionDismissed(false);
    } catch (err) {
      setPublicChatError(err instanceof Error ? err.message : 'Error');
    } finally {
      setPublicChatSending(false);
    }
  };

  const renderDocumentBody = (item: DeskDocument) => {
    if (item.type === 'docs') {
      return <MarkdownRenderer markdown={item.docContent || ''} />;
    }
    if (item.type === 'sheets' && item.sheetData) {
      const sheet = item.sheetData;
      const evaluated = evaluateSheet(sheet);
      return (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-[#232732]">
          <table className="w-full text-xs border-collapse font-mono tabular-nums">
            <tbody>
              {Array.from({ length: sheet.rows }, (_, r) => {
                const hasRow = Array.from({ length: sheet.columns }, (_, c) => sheet.cells[formatCellRef(c, r)]).some(Boolean);
                if (!hasRow) return null;
                return (
                  <tr key={r} className="border-b border-slate-100 dark:border-[#1E232D]">
                    {Array.from({ length: sheet.columns }, (_, c) => {
                      const ref = formatCellRef(c, r);
                      const val = evaluated[ref]?.display ?? sheet.cells[ref] ?? '';
                      const cellStyle = sheet.cellStyles?.[ref];
                      return (
                        <td
                          key={ref}
                          style={{
                            ...(cellStyle?.bgColor ? { backgroundColor: cellStyle.bgColor } : {}),
                            ...(cellStyle?.textColor ? { color: cellStyle.textColor } : {}),
                            ...(cellStyle?.fontFamily ? { fontFamily: resolveFontFamilyCss(cellStyle.fontFamily) } : {}),
                            ...(cellStyle?.fontSize ? { fontSize: `${cellStyle.fontSize}pt` } : {}),
                            ...(cellStyle?.bold ? { fontWeight: 700 } : {}),
                            ...(cellStyle?.italic ? { fontStyle: 'italic' } : {}),
                            ...(cellStyle?.align ? { textAlign: cellStyle.align } : {}),
                            ...(cellStyle?.borders?.top ? { borderTop: cellStyle.borders.top } : {}),
                            ...(cellStyle?.borders?.right ? { borderRight: cellStyle.borders.right } : {}),
                            ...(cellStyle?.borders?.bottom ? { borderBottom: cellStyle.borders.bottom } : {}),
                            ...(cellStyle?.borders?.left ? { borderLeft: cellStyle.borders.left } : {}),
                          }}
                          className={`px-3 py-2 ${r === 0 ? 'font-semibold bg-slate-50 dark:bg-[#161A23]' : ''}`}
                        >
                          {val}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }
    if (item.type === 'presentations' && item.presentationData) {
      const pres = item.presentationData;
      const slides = splitSlides(pres.markdown);
      const slideTheme = pres.theme || 'editorial';
      const stagePalette =
        slideTheme === 'slate'
          ? { stage: 'bg-[#0F131B] text-white border-[#232732]', inverted: true, footer: 'text-slate-400' }
          : slideTheme === 'blueprint'
          ? { stage: 'bg-[#102A63] text-white border-[#1E3F8A]', inverted: true, footer: 'text-blue-200/80' }
          : { stage: 'bg-white text-slate-900 border-slate-200', inverted: false, footer: 'text-slate-400' };
      const customStageStyle: React.CSSProperties = {
        ...(pres.bgColor ? { backgroundColor: pres.bgColor } : {}),
        ...(pres.textColor ? { color: pres.textColor } : {}),
        ...(pres.accentColor ? { borderColor: pres.accentColor } : {}),
        ...(pres.fontFamily ? { fontFamily: resolveFontFamilyCss(pres.fontFamily) } : {}),
      };
      const safePresentIdx = Math.min(publicSlideIndex, Math.max(0, slides.length - 1));
      const activePresentSlide = slides[safePresentIdx] || slides[0];

      return (
        <div className="space-y-5">
          {/* Canva-style Share Bar: Launch F5 Presentation Mode & Fullscreen without Edit Access */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                {slides.length} {isId ? 'Slide' : 'Slides'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{isId ? 'Tekan F5 untuk presentasi layar penuh' : 'Press F5 for fullscreen presentation'}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="public-presentation-f5-btn"
                onClick={() => enterPublicPresentation(0, true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{isId ? 'Mode Presentasi (F5)' : 'Present Mode (F5)'}</span>
              </button>
              <button
                type="button"
                data-testid="public-presentation-fullscreen-btn"
                onClick={() => enterPublicPresentation(0, true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#191E28] hover:bg-slate-100 dark:hover:bg-[#222836] text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>{isId ? 'Layar Penuh' : 'Fullscreen'}</span>
              </button>
            </div>
          </div>

          {/* Slide Deck Overview Cards (click "Mulai dari sini" to present from any slide) */}
          <div className="space-y-5">
            {slides.map((s, idx) => (
              <section
                key={idx}
                style={customStageStyle}
                className={`p-6 sm:p-10 rounded-2xl border shadow-xs ${stagePalette.stage}`}
              >
                <div className="flex items-center justify-between gap-2 mb-4">
                  <span className={`font-mono text-xs tabular-nums ${stagePalette.footer}`}>
                    Slide {idx + 1} / {slides.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => enterPublicPresentation(idx, true)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      stagePalette.inverted
                        ? 'bg-white/10 hover:bg-white/20 text-white'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    <Play className="w-3 h-3" />
                    <span>{isId ? 'Presentasikan dari sini' : 'Present from here'}</span>
                  </button>
                </div>
                <MarkdownRenderer markdown={s.markdown} inverted={stagePalette.inverted} />
              </section>
            ))}
          </div>

          {/* Interactive Fullscreen / F5 Presentation Player Overlay */}
          {presentingPublicSlides && activePresentSlide && (
            <div
              ref={presentationOverlayRef}
              data-testid="public-presentation-fullscreen-overlay"
              onTouchStart={(e) => {
                touchSwipeStartXRef.current = e.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                const startX = touchSwipeStartXRef.current;
                const endX = e.changedTouches[0]?.clientX ?? null;
                touchSwipeStartXRef.current = null;
                if (startX === null || endX === null) return;
                const dx = endX - startX;
                if (Math.abs(dx) > 48) {
                  if (dx < 0) {
                    setPublicSlideIndex((i) => Math.min(slides.length - 1, i + 1));
                  } else {
                    setPublicSlideIndex((i) => Math.max(0, i - 1));
                  }
                }
              }}
              className="fixed inset-0 z-[100] bg-[#090B10] text-white flex flex-col justify-between p-4 sm:p-8 select-none"
            >
              {/* Top Presentation Controls */}
              <div className="flex items-center justify-between gap-3 text-xs text-slate-300">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold text-white truncate">{item.title}</span>
                  <span className="hidden sm:inline font-mono text-slate-400">· presentations.vz.gay</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={toggleNativeFullscreen}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium cursor-pointer"
                  >
                    {isNativeFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">
                      {isNativeFullscreen
                        ? isId ? 'Keluar Layar Penuh' : 'Exit Fullscreen'
                        : isId ? 'Layar Penuh (F)' : 'Fullscreen (F)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid="public-presentation-exit-btn"
                    onClick={exitPublicPresentation}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{isId ? 'Tutup (Esc)' : 'Exit (Esc)'}</span>
                  </button>
                </div>
              </div>

              {/* 16:9 Slide Stage */}
              <div className="flex-1 min-h-0 flex items-center justify-center py-4">
                <div
                  key={safePresentIdx}
                  style={customStageStyle}
                  className={`w-full max-w-6xl max-h-full aspect-video rounded-2xl border p-6 sm:p-14 flex flex-col justify-between shadow-2xl overflow-y-auto transition-all duration-200 ${stagePalette.stage}`}
                >
                  <div className="my-auto">
                    <MarkdownRenderer markdown={activePresentSlide.markdown} inverted={stagePalette.inverted} />
                  </div>
                  <div className={`pt-4 flex items-center justify-between text-xs font-mono tabular-nums ${stagePalette.footer}`}>
                    <span>{item.title}</span>
                    <span>
                      {safePresentIdx + 1} / {slides.length}
                    </span>
                  </div>
                </div>
              </div>

              {/* Bottom Slide Navigation + Jump Dots */}
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  data-testid="public-presentation-prev-btn"
                  disabled={safePresentIdx === 0}
                  onClick={() => setPublicSlideIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white text-xs font-medium cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{isId ? 'Sebelumnya' : 'Previous'}</span>
                </button>

                <div className="flex items-center gap-1.5 px-2">
                  {slides.map((_, dotIdx) => (
                    <button
                      key={dotIdx}
                      type="button"
                      aria-label={`Slide ${dotIdx + 1}`}
                      onClick={() => setPublicSlideIndex(dotIdx)}
                      className={`h-2 rounded-full transition-all cursor-pointer ${
                        dotIdx === safePresentIdx ? 'w-6 bg-blue-500' : 'w-2 bg-white/30 hover:bg-white/60'
                      }`}
                    />
                  ))}
                </div>

                <span className="font-mono text-xs text-slate-300 tabular-nums px-1">
                  {safePresentIdx + 1} / {slides.length}
                </span>

                <button
                  type="button"
                  data-testid="public-presentation-next-btn"
                  disabled={safePresentIdx >= slides.length - 1}
                  onClick={() => setPublicSlideIndex((i) => Math.min(slides.length - 1, i + 1))}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-35 text-white text-xs font-semibold cursor-pointer"
                >
                  <span>{isId ? 'Berikutnya' : 'Next'}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      );
    }
    if (item.type === 'flowcharts' && item.flowchartData) {
      const { nodes, edges } = item.flowchartData;
      return (
        <svg viewBox="0 0 840 440" className="w-full rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
          {edges.map((e) => {
            const from = nodes.find((n) => n.id === e.from);
            const to = nodes.find((n) => n.id === e.to);
            if (!from || !to) return null;
            return (
              <line
                key={e.id}
                x1={from.x + 95}
                y1={from.y + 30}
                x2={to.x + 95}
                y2={to.y + 30}
                stroke="#64748B"
                strokeWidth="2"
              />
            );
          })}
          {nodes.map((n) => (
            <g key={n.id} transform={`translate(${n.x}, ${n.y})`}>
              <rect width="190" height="60" rx="10" fill="#EFF6FF" stroke="#2563EB" strokeWidth="1.5" />
              <text x="12" y="26" fill="#0F172A" fontSize="13" fontWeight="700">
                {n.label}
              </text>
              {n.sublabel && (
                <text x="12" y="44" fill="#475569" fontSize="10">
                  {n.sublabel.slice(0, 26)}
                </text>
              )}
            </g>
          ))}
        </svg>
      );
    }
    if (item.type === 'ekonometrics' && item.ekonometricsData) {
      const ols = computeOlsRegression(item.ekonometricsData.rows);
      return (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-sm">
            Ŷ = {ols.intercept.toFixed(4)} + {ols.slope.toFixed(4)}·X · R² = {ols.rSquared.toFixed(4)} · r = {ols.r.toFixed(4)}
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-[#232732]">
            <table className="w-full text-xs text-left font-mono tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#161A23]">
                  <th className="py-2 px-3">Label</th>
                  <th className="py-2 px-3 text-right">{item.ekonometricsData.xLabel}</th>
                  <th className="py-2 px-3 text-right">{item.ekonometricsData.yLabel}</th>
                  <th className="py-2 px-3 text-right">Ŷ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D]">
                {ols.points.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 px-3">{p.label}</td>
                    <td className="py-2 px-3 text-right">{p.x}</td>
                    <td className="py-2 px-3 text-right">{p.y}</td>
                    <td className="py-2 px-3 text-right">{p.yHat.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }
    if (item.type === 'math' && item.mathData) {
      return (
        <div className="space-y-2.5">
          {item.mathData.blocks.map((b) => {
            const res = evaluateScientificExpr(b.expression);
            return (
              <div
                key={b.id}
                className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex justify-between gap-3 text-sm"
              >
                <div>
                  <div className="font-semibold">{b.label}</div>
                  <div className="font-mono text-xs text-slate-500">{b.expression}</div>
                </div>
                <div className="font-mono font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                  {res.ok ? `= ${Number(res.value.toFixed(6))}` : res.error}
                </div>
              </div>
            );
          })}
        </div>
      );
    }
    if (item.type === 'diary' && item.diaryData) {
      return (
        <div className="space-y-4">
          {item.diaryData.entries.map((e) => (
            <article key={e.id} className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-2">
              <div className="font-mono text-xs text-slate-500">{e.date} · {e.tags.join(', ')}</div>
              <h3 className="font-display text-lg font-bold">{e.title}</h3>
              <MarkdownRenderer markdown={e.body} />
            </article>
          ))}
        </div>
      );
    }
    if (item.type === 'press' && item.pressData) {
      return (
        <article className="p-8 rounded-xl bg-white text-slate-900 border border-slate-200 space-y-5">
          <div className="font-mono text-xs text-slate-500">{item.pressData.masthead} · {item.pressData.issueLabel}</div>
          <h2 className="font-display text-2xl font-bold">{item.pressData.leadTitle}</h2>
          <p className="text-sm text-slate-700">{item.pressData.leadSummary}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-3 border-t border-slate-200">
            {item.pressData.sections.map((s) => (
              <div key={s.id} className="space-y-1">
                <div className="font-mono text-xs text-blue-700">{s.kicker}</div>
                <h3 className="font-display font-bold">{s.heading}</h3>
                <p className="text-sm text-slate-700 leading-relaxed">{s.body}</p>
              </div>
            ))}
          </div>
        </article>
      );
    }
    if (item.type === 'draw' && item.drawData) {
      const renderPolygonPoints = (kind: string, x: number, y: number, w: number, h: number) => {
        const cx = x + w / 2;
        const cy = y + h / 2;
        if (kind === 'diamond') return `${cx},${y} ${x + w},${cy} ${cx},${y + h} ${x},${cy}`;
        if (kind === 'triangle') return `${cx},${y} ${x + w},${y + h} ${x},${y + h}`;
        const outerR = Math.min(Math.abs(w), Math.abs(h)) / 2;
        const innerR = outerR * 0.42;
        const pts: string[] = [];
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? outerR : innerR;
          const angle = (Math.PI / 5) * i - Math.PI / 2;
          pts.push(`${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`);
        }
        return pts.join(' ');
      };
      return (
        <svg
          viewBox={`0 0 ${item.drawData.width} ${item.drawData.height}`}
          className="w-full rounded-xl border border-slate-200 dark:border-[#232732]"
          style={{ backgroundColor: item.drawData.background }}
        >
          <defs>
            <marker
              id="pub-draw-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="context-stroke" />
            </marker>
          </defs>
          {item.drawData.shapes.map((s) => {
            const opacity = typeof s.opacity === 'number' ? s.opacity : 1;
            const dashArray =
              s.dash === 'dashed' ? '8 5' : s.dash === 'dotted' ? '2 5' : undefined;
            const transform = s.rotation
              ? `rotate(${s.rotation} ${s.x + s.w / 2} ${s.y + s.h / 2})`
              : undefined;

            if (s.kind === 'path' && Array.isArray(s.points) && s.points.length > 0) {
              const d = s.points
                .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
                .join(' ');
              return (
                <path
                  key={s.id}
                  d={d}
                  fill="none"
                  stroke={s.stroke}
                  strokeWidth={s.strokeWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={dashArray}
                  opacity={opacity}
                  transform={transform}
                />
              );
            }
            if (s.kind === 'ellipse') {
              return (
                <ellipse
                  key={s.id}
                  cx={s.x + s.w / 2}
                  cy={s.y + s.h / 2}
                  rx={Math.abs(s.w / 2)}
                  ry={Math.abs(s.h / 2)}
                  fill={s.fill}
                  stroke={s.stroke}
                  strokeWidth={s.strokeWidth}
                  strokeDasharray={dashArray}
                  opacity={opacity}
                  transform={transform}
                />
              );
            }
            if (s.kind === 'line' || s.kind === 'arrow') {
              return (
                <line
                  key={s.id}
                  x1={s.x}
                  y1={s.y}
                  x2={s.x + s.w}
                  y2={s.y + s.h}
                  stroke={s.stroke}
                  strokeWidth={s.strokeWidth}
                  strokeLinecap="round"
                  strokeDasharray={dashArray}
                  markerEnd={s.kind === 'arrow' ? 'url(#pub-draw-arrow)' : undefined}
                  opacity={opacity}
                  transform={transform}
                />
              );
            }
            if (s.kind === 'diamond' || s.kind === 'triangle' || s.kind === 'star') {
              return (
                <polygon
                  key={s.id}
                  points={renderPolygonPoints(s.kind, s.x, s.y, s.w, s.h)}
                  fill={s.fill}
                  stroke={s.stroke}
                  strokeWidth={s.strokeWidth}
                  strokeDasharray={dashArray}
                  opacity={opacity}
                  transform={transform}
                />
              );
            }
            if (s.kind === 'cylinder') {
              const rx = Math.abs(s.w / 2);
              const ry = Math.min(16, Math.abs(s.h) * 0.22);
              const cx = s.x + s.w / 2;
              return (
                <g key={s.id} opacity={opacity} transform={transform}>
                  <rect
                    x={s.x}
                    y={s.y + ry}
                    width={s.w}
                    height={Math.max(4, s.h - ry * 2)}
                    fill={s.fill}
                    stroke={s.stroke}
                    strokeWidth={s.strokeWidth}
                    strokeDasharray={dashArray}
                  />
                  <ellipse cx={cx} cy={s.y + s.h - ry} rx={rx} ry={ry} fill={s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} />
                  <ellipse cx={cx} cy={s.y + ry} rx={rx} ry={ry} fill={s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} />
                </g>
              );
            }
            if (s.kind === 'callout') {
              const bodyH = Math.max(24, s.h - 14);
              return (
                <g key={s.id} opacity={opacity} transform={transform}>
                  <rect
                    x={s.x}
                    y={s.y}
                    width={s.w}
                    height={bodyH}
                    rx="10"
                    fill={s.fill}
                    stroke={s.stroke}
                    strokeWidth={s.strokeWidth}
                    strokeDasharray={dashArray}
                  />
                  <polygon
                    points={`${s.x + 22},${s.y + bodyH} ${s.x + 38},${s.y + bodyH} ${s.x + 18},${s.y + s.h}`}
                    fill={s.fill}
                    stroke={s.stroke}
                    strokeWidth={s.strokeWidth}
                  />
                  {s.text && (
                    <text
                      x={s.x + s.w / 2}
                      y={s.y + bodyH / 2 + 5}
                      textAnchor="middle"
                      fill={s.stroke}
                      fontSize={s.fontSize || 14}
                      fontWeight="600"
                    >
                      {s.text}
                    </text>
                  )}
                </g>
              );
            }
            if (s.kind === 'text') {
              const fs = s.fontSize || 18;
              return (
                <text
                  key={s.id}
                  x={s.x}
                  y={s.y + fs}
                  fill={s.stroke || s.fill}
                  fontSize={fs}
                  fontWeight="700"
                  opacity={opacity}
                  transform={transform}
                >
                  {s.text || ''}
                </text>
              );
            }
            return (
              <g key={s.id} opacity={opacity} transform={transform}>
                <rect
                  x={s.x}
                  y={s.y}
                  width={s.w}
                  height={s.h}
                  rx="8"
                  fill={s.fill}
                  stroke={s.stroke}
                  strokeWidth={s.strokeWidth}
                  strokeDasharray={dashArray}
                />
                {s.text && (
                  <text
                    x={s.x + s.w / 2}
                    y={s.y + s.h / 2 + 5}
                    textAnchor="middle"
                    fill={s.stroke}
                    fontSize={s.fontSize || 14}
                    fontWeight="600"
                  >
                    {s.text}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      );
    }
    if (item.type === 'design' && item.designData) {
      return (
        <svg
          viewBox={`0 0 ${item.designData.width} ${item.designData.height}`}
          className="w-full rounded-xl border border-slate-200 dark:border-[#232732]"
          style={{ backgroundColor: item.designData.background }}
        >
          {item.designData.layers.map((l) => {
            const transform = l.rotation
              ? `rotate(${l.rotation} ${l.x + l.w / 2} ${l.y + l.h / 2})`
              : undefined;
            const fontStack =
              l.fontFamily === 'mono'
                ? 'JetBrains Mono, monospace'
                : l.fontFamily === 'serif'
                ? 'Georgia, serif'
                : 'Plus Jakarta Sans, sans-serif';
            const fontWeight = l.fontWeight === 'normal' ? '400' : l.fontWeight === 'semibold' ? '600' : '700';

            if (l.kind === 'text') {
              return (
                <text
                  key={l.id}
                  x={l.x}
                  y={l.y + (l.fontSize || 24)}
                  fill={l.textColor || l.fill}
                  fontSize={l.fontSize || 24}
                  fontFamily={fontStack}
                  fontWeight={fontWeight}
                  opacity={l.opacity}
                  transform={transform}
                >
                  {l.text || ''}
                </text>
              );
            }
            if (l.kind === 'badge') {
              const fs = l.fontSize || 13;
              return (
                <g key={l.id} opacity={l.opacity} transform={transform}>
                  <rect x={l.x} y={l.y} width={l.w} height={l.h} rx={l.radius ?? 999} fill={l.fill} />
                  <text
                    x={l.x + l.w / 2}
                    y={l.y + l.h / 2 + fs * 0.35}
                    textAnchor="middle"
                    fill={l.textColor || '#FFFFFF'}
                    fontSize={fs}
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {l.text || l.name}
                  </text>
                </g>
              );
            }
            if (l.kind === 'line') {
              return (
                <line
                  key={l.id}
                  x1={l.x}
                  y1={l.y}
                  x2={l.x + l.w}
                  y2={l.y + l.h}
                  stroke={l.stroke || l.fill}
                  strokeWidth={l.strokeWidth || 3}
                  strokeLinecap="round"
                  opacity={l.opacity}
                  transform={transform}
                />
              );
            }
            if (l.kind === 'image' && isSafeDesignImageHref(l.imageUrl)) {
              const f = l.filters;
              const filterStr = f
                ? `brightness(${f.brightness}%) contrast(${f.contrast}%) saturate(${f.saturate}%) grayscale(${f.grayscale}%) sepia(${f.sepia}%) blur(${f.blur}px) hue-rotate(${f.hueRotate}deg)`
                : undefined;
              return (
                <image
                  key={l.id}
                  href={l.imageUrl}
                  x={l.x}
                  y={l.y}
                  width={l.w}
                  height={l.h}
                  preserveAspectRatio="xMidYMid slice"
                  opacity={l.opacity}
                  transform={transform}
                  style={{ filter: filterStr }}
                />
              );
            }
            if (l.kind === 'circle') {
              return (
                <ellipse
                  key={l.id}
                  cx={l.x + l.w / 2}
                  cy={l.y + l.h / 2}
                  rx={Math.abs(l.w / 2)}
                  ry={Math.abs(l.h / 2)}
                  fill={l.fill}
                  opacity={l.opacity}
                  transform={transform}
                />
              );
            }
            return (
              <rect
                key={l.id}
                x={l.x}
                y={l.y}
                width={l.w}
                height={l.h}
                rx={l.radius || 0}
                fill={l.fill}
                opacity={l.opacity}
                transform={transform}
              />
            );
          })}
        </svg>
      );
    }
    if (item.type === 'forms' && item.formData) {
      const formUrl =
        typeof window !== 'undefined'
          ? window.location.href
          : buildUnlistedShareUrl('forms', item.sharing.unlistedToken || `tok_${item.id}`);
      return (
        <div
          data-testid="public-form-card"
          className="rounded-2xl overflow-hidden border border-slate-200 dark:border-[#232732] shadow-xs"
        >
          <FormRespondentView
            title={item.sharing.publish?.seoTitle || item.title}
            form={item.formData}
            lang={lang}
            publicUrl={formUrl}
            personalKey={personalFormKey}
            isAuthenticated={Boolean(authUser)}
            isPubliclyPublished={
              item.sharing.visibility === 'unlisted' || item.sharing.visibility === 'published'
            }
            onSubmit={(payload) => submitPublicFormPayload(item, payload)}
            onUpdateResponse={(responseId, editToken, payload) =>
              updatePublicFormPayload(item, responseId, editToken, payload)
            }
          />
        </div>
      );
    }
    if (item.type === 'metrics' && item.metricsData) {
      const totalViews = item.metricsData.series.reduce((sum, pt) => sum + pt.views, 0);
      const totalVisitors = item.metricsData.series.reduce((sum, pt) => sum + pt.visitors, 0);
      const totalUgcReads = item.metricsData.series.reduce((sum, pt) => sum + pt.ugcReads, 0);
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
              <div className="text-xs text-slate-500">Views ({item.metricsData.period})</div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {totalViews.toLocaleString()}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
              <div className="text-xs text-slate-500">Visitors</div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {totalVisitors.toLocaleString()}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
              <div className="text-xs text-slate-500">UGC Reads</div>
              <div className="mt-1 font-mono text-xl font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                {totalUgcReads.toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      );
    }
    if (item.type === 'craft' && item.craftData) {
      return (
        <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3">
          <div className="font-mono text-xs text-blue-600 dark:text-blue-400">
            craft.vz.gay · {item.craftData.primitives.length} objek 3D
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-mono">
            {item.craftData.primitives.map((p) => (
              <div key={p.id} className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] flex items-center justify-between">
                <span className="inline-flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full inline-block" style={{ backgroundColor: p.color }} />
                  <span>{p.name} ({p.kind})</span>
                </span>
                <span className="text-slate-500">[{p.x}, {p.y}, {p.z}]</span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    if (item.type === 'motion' && item.motionData) {
      return (
        <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3">
          <div className="font-mono text-xs text-blue-600 dark:text-blue-400">
            motion.vz.gay · {item.motionData.durationSec}s · {item.motionData.fps} FPS · {item.motionData.tracks.length} layer animasi
          </div>
          <div className="space-y-2 text-xs font-mono">
            {item.motionData.tracks.map((tr) => (
              <div key={tr.id} className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] flex justify-between">
                <span>{tr.name}</span>
                <span className="text-slate-500">({tr.startX},{tr.startY}) -&gt; ({tr.endX},{tr.endY})</span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    if (item.type === 'chat' && item.chatData) {
      const channels = item.chatData.channels || [];
      const activeChannel =
        channels.find((c) => c.id === publicChatChannelId) || channels[0] || null;
      const canPostChat = hostContext.mode === 'unlisted' && unlistedRole === 'editor';
      const effectivePublicUser = {
        name: authUser?.name || publicChatName.trim(),
        email: authUser?.email || '',
      };
      const callerNorm = (authUser?.email || '').trim().toLowerCase();
      const ownerNorm = (item.ownerEmail || '').trim().toLowerCase();
      const publicIsOwner = Boolean(callerNorm && ownerNorm && callerNorm === ownerNorm);
      const effectiveMassPolicy = resolveEffectiveMassMentionPolicy(
        item.chatData,
        activeChannel?.id
      );
      const publicCanMass = canUserTriggerMassMention({
        chatData: item.chatData,
        channelId: activeChannel?.id,
        userEmail: callerNorm,
        isRoomCreator: publicIsOwner,
        ownerEmail: item.ownerEmail,
      });
      const publicMentionCandidates = buildChatMentionCandidates({
        doc: item,
        chatData: item.chatData,
        channelId: activeChannel?.id,
        currentUser: effectivePublicUser,
        isRoomCreator: publicIsOwner,
        lang,
      });
      const activeMentionQuery = extractActiveMentionQuery(publicChatText);
      const filteredPublicMentions = activeMentionQuery
        ? filterChatMentionCandidates(publicMentionCandidates, activeMentionQuery.query)
        : [];
      const isPublicMentionOpen = Boolean(activeMentionQuery) && !publicChatMentionDismissed;

      const handleSelectPublicMention = (cand: ChatMentionCandidate) => {
        if (cand.restricted) return;
        if (activeMentionQuery) {
          const { nextText } = applyMentionCandidateToText(
            publicChatText,
            activeMentionQuery,
            cand.insertText
          );
          setPublicChatText(nextText);
        } else {
          const sep = publicChatText.length > 0 && !/\s$/.test(publicChatText) ? ' ' : '';
          setPublicChatText(`${publicChatText}${sep}${cand.insertText} `);
        }
        setPublicChatMentionDismissed(true);
        setPublicChatMentionActiveIdx(0);
        setPublicChatError(null);
        publicChatInputRef.current?.focus();
      };

      const handleTriggerPublicMention = () => {
        setPublicChatMentionDismissed(false);
        setPublicChatMentionActiveIdx(0);
        if (!activeMentionQuery) {
          const sep = publicChatText.length > 0 && !/\s$/.test(publicChatText) ? ' ' : '';
          setPublicChatText(`${publicChatText}${sep}@`);
        }
        publicChatInputRef.current?.focus();
      };

      const activeChannelMessages = activeChannel?.messages || [];
      let publicChannelMentionCount = 0;
      const filteredChannelMessages = activeChannelMessages.filter((m) => {
        if (m.isSystemNotice || m.isDeleted) return !publicChatMentionsOnly;
        const senderCanMass = canUserTriggerMassMention({
          chatData: item.chatData,
          channelId: activeChannel?.id,
          userEmail: m.senderEmail === 'guest@chat.vz.gay' ? '' : m.senderEmail,
          ownerEmail: item.ownerEmail,
        });
        const hitsViewer = doesMessageMentionUser(m.text, effectivePublicUser, {
          allowMassMention: senderCanMass,
        });
        if (hitsViewer) publicChannelMentionCount += 1;
        return !publicChatMentionsOnly || hitsViewer;
      });

      const formatChannelLabel = (name: string) => (name.startsWith('#') ? name : `#${name}`);

      return (
        <div className="space-y-4">
          {channelScoped && (
            <div className="px-3.5 py-2.5 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 text-xs text-indigo-800 dark:text-indigo-200 flex items-center gap-2">
              <Hash className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'id'
                  ? 'Anda membuka tautan kanal spesifik VZ Chat. Kanal lain di ruang chat ini disembunyikan secara ketat.'
                  : 'You are viewing a single-channel VZ Chat share link. Other channels in this room are strictly hidden.'}
              </span>
            </div>
          )}

          {publicChatNotifToast && (
            <div
              role="status"
              data-testid="public-chat-notif-toast"
              className="px-3.5 py-2.5 rounded-xl border border-amber-200 dark:border-amber-500/35 bg-amber-50/80 dark:bg-amber-500/10 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Bell className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="truncate">{publicChatNotifToast}</span>
              </span>
              <button
                type="button"
                onClick={() => setPublicChatNotifToast(null)}
                aria-label={lang === 'id' ? 'Tutup notifikasi' : 'Dismiss notification'}
                className="p-0.5 rounded hover:bg-amber-200/60 dark:hover:bg-amber-500/20 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {channels.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {channels.map((ch) => {
                const unreadMentions = publicChatUnreadMentionsByChannel[ch.id] || 0;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setPublicChatChannelId(ch.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono border cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                      activeChannel?.id === ch.id
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#232732] hover:border-blue-500'
                    }`}
                  >
                    <span>
                      {formatChannelLabel(ch.name)} ({ch.messages.length})
                    </span>
                    {unreadMentions > 0 && (
                      <span
                        data-testid={`public-chat-channel-mention-badge-${ch.id}`}
                        className="px-1.5 py-0.5 rounded bg-amber-500 text-white text-[10px] font-bold tabular-nums"
                      >
                        @{unreadMentions}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {activeChannel && (
            <div className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2.5 bg-slate-50/70 dark:bg-[#161A23]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="font-mono text-sm font-semibold text-blue-600 dark:text-blue-400">
                      {formatChannelLabel(activeChannel.name)}
                    </div>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {canPostChat
                        ? lang === 'id'
                          ? 'Bisa Baca & Kirim Pesan'
                          : 'Read & Post'
                        : lang === 'id'
                        ? 'Hanya Baca'
                        : 'Read-Only'}
                    </span>
                    {effectiveMassPolicy === 'admins_only' && (
                      <>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                          ·
                        </span>
                        <span className="font-mono text-[11px] text-amber-700 dark:text-amber-400">
                          {lang === 'id' ? '@semua Khusus Admin' : '@all Admins Only'}
                        </span>
                      </>
                    )}
                  </div>
                  {activeChannel.topic && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {activeChannel.topic}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="public-chat-filter-mentions-btn"
                    aria-pressed={publicChatMentionsOnly}
                    onClick={() => setPublicChatMentionsOnly((prev) => !prev)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      publicChatMentionsOnly
                        ? 'border-amber-500/60 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300'
                        : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B]'
                    }`}
                  >
                    <AtSign className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>{lang === 'id' ? 'Mention Saya' : 'My Mentions'}</span>
                    <span className="font-mono text-[11px] tabular-nums opacity-75">
                      ({publicChannelMentionCount})
                    </span>
                  </button>

                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs text-slate-700 dark:text-slate-200">
                    {publicChatNotifMode === 'off' ? (
                      <BellOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    ) : (
                      <Bell className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    )}
                    <select
                      aria-label={
                        lang === 'id' ? 'Mode notifikasi obrolan publik' : 'Public chat notification mode'
                      }
                      data-testid="public-chat-notif-mode-select"
                      value={publicChatNotifMode}
                      onChange={(e) =>
                        setPublicChatNotifMode(e.target.value as 'off' | 'all' | 'mentions')
                      }
                      className="bg-transparent text-xs font-medium focus:outline-none cursor-pointer"
                    >
                      <option value="off">
                        {lang === 'id' ? 'Notifikasi: Nonaktif' : 'Notifications: Off'}
                      </option>
                      <option value="mentions">
                        {lang === 'id' ? 'Notifikasi: Hanya @Mention' : 'Notifications: @Mentions Only'}
                      </option>
                      <option value="all">
                        {lang === 'id' ? 'Notifikasi: Semua Pesan' : 'Notifications: All Messages'}
                      </option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="p-4 space-y-3 max-h-[440px] overflow-y-auto">
                {filteredChannelMessages.length === 0 ? (
                  <div className="py-6 text-center space-y-2">
                    <p className="text-xs text-slate-500 italic">
                      {publicChatMentionsOnly
                        ? lang === 'id'
                          ? 'Belum ada pesan yang menyebut Anda (@mention) di kanal ini.'
                          : 'No messages mentioning you in this channel yet.'
                        : lang === 'id'
                        ? 'Belum ada pesan di kanal ini.'
                        : 'No messages in this channel yet.'}
                    </p>
                    {publicChatMentionsOnly && (
                      <button
                        type="button"
                        data-testid="public-chat-clear-mentions-filter-btn"
                        onClick={() => setPublicChatMentionsOnly(false)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] cursor-pointer"
                      >
                        {lang === 'id' ? 'Tampilkan Semua Pesan' : 'Show All Messages'}
                      </button>
                    )}
                  </div>
                ) : (
                  filteredChannelMessages.map((m) => {
                    if (m.isSystemNotice) {
                      return (
                        <div
                          key={m.id}
                          className="py-1.5 text-center text-xs text-slate-400 dark:text-slate-500"
                        >
                          {m.text}
                        </div>
                      );
                    }
                    const senderEmailNorm = (m.senderEmail || '').trim().toLowerCase();
                    const senderRole = resolveUserChatRole({
                      chatData: item.chatData,
                      channelId: activeChannel.id,
                      userEmail: senderEmailNorm === 'guest@chat.vz.gay' ? '' : senderEmailNorm,
                      ownerEmail: item.ownerEmail,
                    });
                    const senderCanMass = canUserTriggerMassMention({
                      chatData: item.chatData,
                      channelId: activeChannel.id,
                      userEmail: senderEmailNorm === 'guest@chat.vz.gay' ? '' : senderEmailNorm,
                      ownerEmail: item.ownerEmail,
                    });
                    const isMentioningViewer =
                      !m.isDeleted &&
                      doesMessageMentionUser(m.text, effectivePublicUser, {
                        allowMassMention: senderCanMass,
                      });
                    return (
                      <div
                        key={m.id}
                        data-testid={`public-chat-msg-${m.id}`}
                        data-mentioned-me={isMentioningViewer ? 'true' : 'false'}
                        className={`p-3 rounded-lg border space-y-1 transition-colors ${
                          isMentioningViewer
                            ? 'bg-amber-50/75 dark:bg-amber-500/10 border-amber-200/80 dark:border-amber-500/30'
                            : 'bg-slate-50 dark:bg-[#0B0D11] border-slate-100 dark:border-[#1E232D]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {m.senderName}
                            </span>
                            {senderRole !== 'member' && (
                              <span className="font-mono text-[10px] text-blue-600 dark:text-blue-400">
                                · {getChatRoleLabel(senderRole, lang)}
                              </span>
                            )}
                            {isMentioningViewer && (
                              <span className="font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                · @Mention
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-slate-400 tabular-nums">
                            {new Date(m.sentAt).toLocaleTimeString(lang === 'id' ? 'id-ID' : 'en-US', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          <MarkdownRenderer
                            markdown={m.text}
                            compact
                            mentionHighlight={{
                              currentUser: effectivePublicUser,
                              allowMassMention: senderCanMass,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {canPostChat && (
                <form
                  onSubmit={(e) => handlePublicChatSend(e, activeChannel.id)}
                  className="p-3.5 border-t border-slate-200 dark:border-[#232732] bg-slate-50/50 dark:bg-[#161A23]/60 space-y-2.5"
                >
                  {publicChatError && (
                    <div
                      role="alert"
                      data-testid="public-chat-error"
                      className="px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-500/35 bg-rose-50/80 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2"
                    >
                      <span>{publicChatError}</span>
                      <button
                        type="button"
                        onClick={() => setPublicChatError(null)}
                        aria-label={lang === 'id' ? 'Tutup peringatan' : 'Dismiss error'}
                        className="p-0.5 rounded hover:bg-rose-200/60 dark:hover:bg-rose-500/20 cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {isPublicMentionOpen && (
                    <ChatMentionAutocompletePopover
                      isOpen={isPublicMentionOpen}
                      lang={lang}
                      query={activeMentionQuery?.query || ''}
                      candidates={filteredPublicMentions}
                      activeIndex={Math.min(
                        publicChatMentionActiveIdx,
                        Math.max(0, filteredPublicMentions.length - 1)
                      )}
                      onHoverIndex={setPublicChatMentionActiveIdx}
                      onSelect={handleSelectPublicMention}
                      onClose={() => setPublicChatMentionDismissed(true)}
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <button
                      type="button"
                      data-testid="public-chat-insert-mention-btn"
                      onClick={handleTriggerPublicMention}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] font-medium cursor-pointer"
                    >
                      <AtSign className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                      <span>{lang === 'id' ? 'Sebut @Mention' : 'Mention @'}</span>
                    </button>
                    {!publicCanMass && (
                      <span className="font-mono text-[10px] text-amber-700 dark:text-amber-400">
                        {lang === 'id'
                          ? '@semua khusus Admin · Ketik @nama untuk menyebut peserta'
                          : '@all Admins only · Type @name to mention someone'}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr_auto] gap-2">
                    <input
                      type="text"
                      data-testid="public-chat-name-input"
                      value={publicChatName}
                      onChange={(e) => setPublicChatName(e.target.value)}
                      placeholder={lang === 'id' ? 'Nama Anda (untuk @mention)' : 'Your name (for @mentions)'}
                      className="px-3 py-2 rounded-lg bg-white dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
                    />
                    <input
                      ref={publicChatInputRef}
                      type="text"
                      data-testid="public-chat-message-input"
                      value={publicChatText}
                      onChange={(e) => {
                        setPublicChatText(e.target.value);
                        setPublicChatMentionDismissed(false);
                        setPublicChatMentionActiveIdx(0);
                        if (publicChatError) setPublicChatError(null);
                      }}
                      onKeyDown={(e) => {
                        if (!isPublicMentionOpen || filteredPublicMentions.length === 0) return;
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setPublicChatMentionActiveIdx(
                            (prev) => (prev + 1) % filteredPublicMentions.length
                          );
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setPublicChatMentionActiveIdx(
                            (prev) =>
                              (prev - 1 + filteredPublicMentions.length) %
                              filteredPublicMentions.length
                          );
                        } else if (e.key === 'Enter') {
                          const target =
                            filteredPublicMentions[
                              Math.min(
                                publicChatMentionActiveIdx,
                                filteredPublicMentions.length - 1
                              )
                            ];
                          if (target && !target.restricted) {
                            e.preventDefault();
                            handleSelectPublicMention(target);
                          }
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setPublicChatMentionDismissed(true);
                        }
                      }}
                      placeholder={
                        lang === 'id'
                          ? `Kirim pesan ke ${formatChannelLabel(activeChannel.name)}... Ketik @ untuk mention`
                          : `Send message to ${formatChannelLabel(activeChannel.name)}... Type @ to mention`
                      }
                      className="px-3 py-2 rounded-lg bg-white dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
                    />
                    <button
                      type="submit"
                      data-testid="public-chat-send-btn"
                      disabled={publicChatSending || !publicChatText.trim()}
                      className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{lang === 'id' ? 'Kirim' : 'Send'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      );
    }
    if (item.type === 'groups' && item.groupsData) {
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {item.groupsData.groups.map((g) => (
            <div key={g.id} className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold text-sm">{g.name}</div>
                {g.department && (
                  <span className="font-mono text-[10px] text-slate-500">{g.department}</span>
                )}
              </div>
              <div className="text-xs text-slate-500">{g.description}</div>
              <div className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                {g.members.length}
                {g.maxMembers ? ` / ${g.maxMembers}` : ''} members · {g.status === 'archived' ? 'Archived' : 'Active'}
              </div>
            </div>
          ))}
        </div>
      );
    }
    if (item.type === 'contacts' && item.contactsData) {
      const isFull = item.contactsData.viewMode === 'full_vcard';
      return (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#161A23] text-slate-500">
                <th className="py-2 px-3">{lang === 'id' ? 'Nama' : 'Name'}</th>
                <th className="py-2 px-3">{lang === 'id' ? 'Organisasi' : 'Organization'}</th>
                <th className="py-2 px-3">Email SSO</th>
                {isFull && <th className="py-2 px-3">{lang === 'id' ? 'Telepon' : 'Phone'}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D]">
              {item.contactsData.contacts.map((c) => (
                <tr key={c.id}>
                  <td className="py-2 px-3 font-medium">
                    <div>{c.name}</div>
                    {c.role && <div className="text-[11px] text-slate-500">{c.role}</div>}
                  </td>
                  <td className="py-2 px-3 text-slate-500">
                    {c.org}
                    {c.department ? ` · ${c.department}` : ''}
                  </td>
                  <td className="py-2 px-3 font-mono">{c.ssoEmail}</td>
                  {isFull && <td className="py-2 px-3 font-mono">{c.phone || c.workPhone || '—'}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    if (item.type === 'craft' && item.craftData) {
      return (
        <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="font-mono text-blue-600 dark:text-blue-400">
              VZ Craft 3D · {item.craftData.primitives.length} {isId ? 'objek 3D' : '3D primitives'}
            </span>
            <span className="font-mono tabular-nums">
              Yaw {Math.round(item.craftData.yaw)}° · Pitch {Math.round(item.craftData.pitch)}° ·{' '}
              {item.craftData.shading || (item.craftData.wireframe ? 'wireframe' : 'solid')}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            {item.craftData.primitives.map((p) => (
              <div
                key={p.id}
                className="p-3 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-1 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white truncate">{p.name}</span>
                  <span
                    className="w-3.5 h-3.5 rounded border border-slate-300 dark:border-slate-600 shrink-0"
                    style={{ backgroundColor: p.color }}
                  />
                </div>
                <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {p.kind} · pos({p.x}, {p.y}, {p.z}) · scale({p.sx}, {p.sy}, {p.sz})
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }
    if (item.type === 'motion' && item.motionData) {
      return (
        <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="font-mono text-blue-600 dark:text-blue-400">
              VZ Motion · {item.motionData.tracks.length} {isId ? 'jalur animasi' : 'animation tracks'}
            </span>
            <span className="font-mono tabular-nums">
              {item.motionData.durationSec}s · {item.motionData.fps} FPS
            </span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-[#1E232D] rounded-lg border border-slate-200 dark:border-[#232732]">
            {item.motionData.tracks.map((tr) => (
              <div key={tr.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white truncate">{tr.name}</div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {tr.shape} · {tr.easing || 'ease-in-out'}
                  </div>
                </div>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                  ({tr.startX},{tr.startY}) → ({tr.endX},{tr.endY})
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    return (
      <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-sm text-slate-700 dark:text-slate-300 space-y-2">
        <div className="font-mono text-xs text-blue-600 dark:text-blue-400">
          {t.docTypes[item.type].label} ({t.docTypes[item.type].domain})
        </div>
        <p>
          {lang === 'id'
            ? 'Publikasi terstruktur untuk berkas ini siap dilihat publik melalui view.vz.gay dan alias pub.vz.gay.'
            : 'Structured public view for this file type served cleanly on view.vz.gay and pub.vz.gay.'}
        </p>
      </div>
    );
  };

  const isUnlistedEditorEligible =
    hostContext.mode === 'unlisted' && Boolean(hostContext.shareToken) && unlistedRole === 'editor';
  const isCleanPublicForm = doc?.type === 'forms' && !isUnlistedEditorEligible;
  const formPageBg = isCleanPublicForm
    ? doc?.formData?.theme?.bgColor || doc?.formData?.theme?.backgroundColor
    : undefined;
  const shareMatrix = doc ? evaluateSharePermissionsMatrix(doc, 'public') : null;

  return (
    <div
      className="min-h-[100dvh] flex flex-col bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-slate-100"
      style={formPageBg ? { backgroundColor: formPageBg } : undefined}
    >
      {/* Hide "Tautan Berbagi" header bar on clean public respondent VZ Forms */}
      {!isCleanPublicForm && (
        <header
          data-testid="public-viewer-header"
          className="min-h-14 pt-safe sticky top-0 z-30 bg-white/95 dark:bg-[#13161C]/95 backdrop-blur border-b border-slate-200 dark:border-[#232732] px-4 sm:px-6 flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-blue-600 text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
              VZ
            </span>
            <span className="font-mono text-sm font-semibold text-slate-900 dark:text-white truncate">
              {hostContext.mode === 'unlisted'
                ? `${
                    (doc && APP_SUBDOMAIN_MAP[doc.type]) ||
                    (hostContext.appType && APP_SUBDOMAIN_MAP[hostContext.appType]) ||
                    hostContext.canonicalHost
                  }`
                : hostContext.isAliasHost
                ? `${UGC_ALIAS_HOST} (Alias -> ${UGC_CANONICAL_HOST})`
                : UGC_CANONICAL_HOST}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {viewMode === 'edit' && isUnlistedEditorEligible && (
              <button
                type="button"
                data-testid="exit-collab-editor-btn"
                onClick={() => {
                  void flushUnlistedEditToServer();
                  setViewMode('read');
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{isId ? 'Mode Baca' : 'Read Mode'}</span>
              </button>
            )}
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-mono text-slate-500">
              {hostContext.mode === 'unlisted' ? (
                <>
                  <EyeOff className="w-3.5 h-3.5 text-amber-600" />
                  <span>noindex, nofollow</span>
                </>
              ) : (
                <>
                  <Globe className="w-3.5 h-3.5 text-emerald-600" />
                  <span>index, follow · SEO Ready</span>
                </>
              )}
            </span>
            <button
              type="button"
              onClick={onExitToDesk}
              className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>desk.vz.gay</span>
            </button>
          </div>
        </header>
      )}

      <main
        className={`flex-1 w-full ${
          viewMode === 'edit'
            ? 'max-w-[1380px] py-5'
            : isCleanPublicForm
            ? 'max-w-2xl py-6 sm:py-10'
            : 'max-w-4xl py-10'
        } mx-auto px-4 sm:px-6 space-y-6`}
      >
        {collabToast && (
          <div
            role="status"
            className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
              collabToast.kind === 'error'
                ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
                : collabToast.kind === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-blue-50 dark:bg-blue-500/15 border-blue-200 dark:border-blue-500/30 text-blue-800 dark:text-blue-200'
            }`}
          >
            <span>{collabToast.text}</span>
            <button
              type="button"
              onClick={() => setCollabToast(null)}
              className="p-1 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              aria-label="Close notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] animate-pulse space-y-3">
            <div className="h-4 w-48 bg-slate-200 dark:bg-[#1C202B] rounded" />
            <div className="h-7 w-96 bg-slate-200 dark:bg-[#1C202B] rounded" />
          </div>
        ) : takenDownInfo ? (
          <div
            data-testid="public-takedown-notice"
            className="p-8 rounded-2xl bg-white dark:bg-[#13161C] border border-rose-200 dark:border-rose-500/30 text-center space-y-3"
          >
            <div className="inline-flex items-center gap-1.5 font-mono text-xs text-rose-600 dark:text-rose-400">
              <ShieldAlert className="w-4 h-4" />
              <span>410 · MODERATION TAKEDOWN</span>
            </div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {isId
                ? 'Konten Diturunkan oleh Moderasi VZ Desk'
                : 'Content Removed by VZ Desk Moderation'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
              {takenDownInfo.reason}
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onExitToDesk}
                className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium cursor-pointer"
              >
                {isId ? 'Kembali ke VZ Desk' : 'Back to VZ Desk'}
              </button>
              <button
                type="button"
                onClick={() => onOpenLegal('abuse')}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] cursor-pointer"
              >
                {isId ? 'Kebijakan Moderasi & Banding' : 'Moderation Policy & Appeals'}
              </button>
            </div>
          </div>
        ) : error ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-[#13161C] border border-rose-200 dark:border-rose-500/30 text-center space-y-3">
            <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">{error}</h1>
            <button
              type="button"
              onClick={onExitToDesk}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium cursor-pointer"
            >
              {lang === 'id' ? 'Kembali ke VZ Desk' : 'Back to VZ Desk'}
            </button>
          </div>
        ) : doc ? (
          <>
            {viewMode === 'edit' && isUnlistedEditorEligible ? (
              <div data-testid="unlisted-collab-editor-shell" className="space-y-4">
                {/* Collaborative Editor Top Strip */}
                <div className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3 min-w-0 flex-1">
                    {!channelScoped ? (
                      <input
                        type="text"
                        aria-label={isId ? 'Judul dokumen kolaboratif' : 'Collaborative document title'}
                        value={doc.title}
                        onChange={(e) => handlePatchUnlistedDocument({ title: e.target.value })}
                        className="font-display text-base font-bold text-slate-900 dark:text-white bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-[#232732] focus:border-blue-500 focus:outline-none rounded-lg px-2 py-1 min-w-[200px] max-w-md"
                      />
                    ) : (
                      <span className="font-display text-base font-bold text-slate-900 dark:text-white px-1">
                        {doc.title}
                      </span>
                    )}

                    <span className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-700 dark:text-emerald-400">
                      <Cloud className="w-3.5 h-3.5" />
                      <span>
                        {collabSaveState === 'saving'
                          ? isId
                            ? 'Menyimpan...'
                            : 'Saving...'
                          : collabSaveState === 'error'
                          ? isId
                            ? 'Gagal simpan'
                            : 'Save error'
                          : realtimeStatus === 'connected'
                          ? isId
                            ? `Tersinkron Real-Time · v${doc.version}`
                            : `Live Synced · v${doc.version}`
                          : isId
                          ? `Tersimpan · v${doc.version}`
                          : `Saved · v${doc.version}`}
                      </span>
                    </span>

                    <span className="inline-flex items-center gap-1 text-xs font-mono text-slate-500 tabular-nums">
                      <Users className="w-3.5 h-3.5" />
                      <span>
                        {Math.max(1, realtimeCollaborators.length)}{' '}
                        {isId ? 'aktif' : 'active'}
                      </span>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 min-w-0 text-xs">
                    <span className="text-slate-600 dark:text-slate-300 font-medium">
                      {authUser
                        ? `SSO · ${authUser.name}`
                        : `${isId ? 'Tamu' : 'Guest'} · ${guestName}`}
                    </span>
                    {!authUser && onLoginWithAuth0 && (
                      <button
                        type="button"
                        data-testid="guest-login-for-media-btn"
                        onClick={onLoginWithAuth0}
                        className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>{isId ? 'Masuk SSO (Unggah Gambar)' : 'Sign In SSO (Upload Media)'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        void flushUnlistedEditToServer();
                        setViewMode('read');
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-700 dark:text-slate-200 hover:border-blue-500 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{isId ? 'Kembali ke Mode Baca' : 'Back to Read Mode'}</span>
                    </button>
                  </div>
                </div>

                {/* Clear Owner-Quota & Guest Media Policy Notice */}
                <div className="px-3.5 py-2.5 rounded-lg bg-slate-100/80 dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {authUser
                      ? isId
                        ? `Menyunting dokumen asli tanpa salinan. Seluruh suntingan & unggahan media Anda tersimpan langsung menggunakan kuota pemilik berkas (${doc.ownerName}).`
                        : `Editing the live original file without copying. All edits and media uploads use the owner's storage quota (${doc.ownerName}).`
                      : isId
                      ? `Mode Tamu (${guestName}): Anda dapat langsung menyunting isi dokumen asli secara real-time (memakai kuota ${doc.ownerName}). Untuk mengunggah gambar/media, silakan masuk akun SSO Auth0.`
                      : `Guest Mode (${guestName}): You can edit content in real time under ${doc.ownerName}'s quota. Uploading images/media requires Auth0 SSO sign-in.`}
                  </span>
                </div>

                {/* Full Interactive Editor for ALL 17 Apps */}
                <div className="rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] p-3 sm:p-4">
                  <UniversalDocumentEditor
                    doc={doc}
                    lang={lang}
                    documents={[doc]}
                    publishedDocs={[]}
                    contacts={[]}
                    user={effectiveEditorUser}
                    collaborators={realtimeCollaborators}
                    clientId={realtimeClientId}
                    remoteSyncRevision={remoteSyncRevision}
                    onPatchDocument={handlePatchUnlistedDocument}
                    onSendPresence={sendRealtimePresence}
                    onNotify={(msg) => showCollabToast(msg, 'info')}
                  />
                </div>
              </div>
            ) : (
              <>
                {!isCleanPublicForm && (
                  <div className="space-y-3 border-b border-slate-200 dark:border-[#232732] pb-6">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono text-blue-600 dark:text-blue-400">
                        {t.docTypes[doc.type].label} ({APP_SUBDOMAIN_MAP[doc.type]})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{doc.ownerName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">v{doc.version}</span>
                      {hostContext.mode === 'unlisted' && (
                        <>
                          <span aria-hidden="true">·</span>
                          {unlistedRole === 'editor' ? (
                            <button
                              type="button"
                              data-testid="enter-collab-editor-btn"
                              onClick={handleEnterCollaborativeEditor}
                              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-medium text-xs transition-colors cursor-pointer whitespace-nowrap shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>
                                {isId
                                  ? 'Buka Editor Kolaboratif'
                                  : 'Open Collaborative Editor'}
                              </span>
                            </button>
                          ) : (
                            <span
                              data-testid="unlisted-role-badge"
                              className={`inline-flex items-center gap-1 font-mono text-[11px] font-medium ${
                                unlistedRole === 'commenter'
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {unlistedRole === 'commenter' ? (
                                <MessageSquare className="w-3 h-3" />
                              ) : (
                                <Eye className="w-3 h-3" />
                              )}
                              <span>
                                {unlistedRole === 'commenter'
                                  ? isId
                                    ? 'Commenter (Boleh Komentar)'
                                    : 'Commenter'
                                  : isId
                                  ? 'Viewer (Hanya Baca)'
                                  : 'Viewer (Read-Only)'}
                              </span>
                            </span>
                          )}
                        </>
                      )}
                      {hostContext.mode === 'unlisted' && hostContext.shareToken && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono break-all">
                            {buildUnlistedShareUrl(doc.type, hostContext.shareToken)}
                          </span>
                        </>
                      )}
                      {hostContext.mode === 'ugc' && seo && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{seo.canonicalUrl}</span>
                        </>
                      )}
                    </div>
                    <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                      {doc.sharing.publish?.seoTitle || doc.title}
                    </h1>
                    {doc.sharing.publish?.seoDescription && hostContext.mode === 'ugc' && (
                      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                        {doc.sharing.publish.seoDescription}
                      </p>
                    )}

                    {/* Recipient Action Controls (Strictly governed by Owner's 2x3 Permission Matrix) */}
                    {(shareMatrix || isUnlistedEditorEligible || onReportContent) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {isUnlistedEditorEligible && (
                          <button
                            type="button"
                            onClick={handleEnterCollaborativeEditor}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>
                              {isId
                                ? 'Sunting Langsung (Tanpa Salin)'
                                : 'Edit Live (No Copy Needed)'}
                            </span>
                          </button>
                        )}
                        {shareMatrix?.canCopyToPrivate && (
                          <button
                            type="button"
                            data-testid="public-copy-to-private-btn"
                            disabled={recipientBusyAction !== null}
                            onClick={() => void handleInPlaceCopyOrShortcut('copy')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>
                              {recipientBusyAction === 'copy'
                                ? isId
                                  ? 'Menyalin...'
                                  : 'Copying...'
                                : isId
                                ? 'Salin ke Berkas Pribadi'
                                : 'Copy to Private'}
                            </span>
                          </button>
                        )}
                        {shareMatrix?.canAddShortcut && (
                          <button
                            type="button"
                            data-testid="public-add-shortcut-btn"
                            disabled={recipientBusyAction !== null}
                            onClick={() => void handleInPlaceCopyOrShortcut('shortcut')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>
                              {recipientBusyAction === 'shortcut'
                                ? isId
                                  ? 'Menambahkan...'
                                  : 'Adding...'
                                : isId
                                ? 'Tambah Pintasan'
                                : 'Add Shortcut'}
                            </span>
                          </button>
                        )}
                        {onReportContent && (
                          <button
                            type="button"
                            data-testid="public-report-doc-btn"
                            onClick={() =>
                              onReportContent({
                                targetType: 'document',
                                targetUrl:
                                  typeof window !== 'undefined' ? window.location.href : '',
                                targetDocId: doc.id,
                                targetDocTitle: doc.title,
                                reportedEmail:
                                  doc.ownerEmail && doc.ownerEmail.toLowerCase() !== 'published@vz.gay'
                                    ? doc.ownerEmail
                                    : undefined,
                                reportedName: doc.ownerName,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-white dark:bg-[#13161C] text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-500/10 cursor-pointer whitespace-nowrap"
                          >
                            <Flag className="w-3.5 h-3.5" />
                            <span>{isId ? 'Laporkan' : 'Report'}</span>
                          </button>
                        )}
                        {shareMatrix &&
                          (!shareMatrix.canDownload ||
                            !shareMatrix.canCopyToPrivate ||
                            !shareMatrix.canAddShortcut) && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-amber-700 dark:text-amber-400">
                              <Lock className="w-3 h-3" />
                              <span>
                                {isId
                                  ? 'Sebagian aksi penerima dibatasi oleh pemilik'
                                  : 'Some recipient actions restricted by owner'}
                              </span>
                            </span>
                          )}
                      </div>
                    )}

                    {recipientActionNotice && (
                      <div
                        data-testid="recipient-action-notice"
                        className={`p-3 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
                          recipientActionNotice.kind === 'success'
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
                            : recipientActionNotice.kind === 'error'
                            ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
                            : 'bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30 text-blue-800 dark:text-blue-200'
                        }`}
                      >
                        <span>{recipientActionNotice.text}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          {recipientActionNotice.needsLogin && onLoginWithAuth0 && (
                            <button
                              type="button"
                              onClick={onLoginWithAuth0}
                              className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-medium cursor-pointer whitespace-nowrap"
                            >
                              {isId ? 'Masuk SSO Auth0' : 'Sign In SSO'}
                            </button>
                          )}
                          {recipientActionNotice.createdDocId && (
                            <button
                              type="button"
                              onClick={() => {
                                if (onOpenDocInDesk && recipientActionNotice.createdDocId) {
                                  onOpenDocInDesk(recipientActionNotice.createdDocId);
                                } else {
                                  onExitToDesk();
                                }
                              }}
                              className="font-semibold underline cursor-pointer whitespace-nowrap"
                            >
                              {isId ? 'Buka di desk.vz.gay' : 'Open in desk.vz.gay'}
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {hostContext.isAliasHost && seo && (
                      <div className="pt-2 text-xs font-mono text-slate-500 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                        <span>
                          Canonical SEO: {seo.canonicalUrl} (disajikan lewat alias {UGC_ALIAS_HOST})
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {renderDocumentBody(doc)}
              </>
            )}

            {/* Public Unlisted Comments Section (active when role is Commenter or Editor) */}
            {hostContext.mode === 'unlisted' &&
              !isCleanPublicForm &&
              !channelScoped &&
              (unlistedRole === 'commenter' || unlistedRole === 'editor') && (
                <section
                  data-testid="unlisted-comments-section"
                  className="mt-8 p-5 rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        {lang === 'id' ? 'Komentar Tautan Rahasia' : 'Secret Link Comments'}
                      </h2>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {(doc.publicComments || []).length} {lang === 'id' ? 'komentar' : 'comments'}
                    </span>
                  </div>

                  {(doc.publicComments || []).length > 0 ? (
                    <div className="space-y-2.5">
                      {(doc.publicComments || []).map((c) => (
                        <div
                          key={c.id}
                          className="p-3 rounded-xl bg-slate-50 dark:bg-[#0B0D11] border border-slate-100 dark:border-[#1E232D] space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {c.authorName}
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-slate-400 tabular-nums">
                                {new Date(c.createdAt).toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')}
                              </span>
                              {onReportContent && (
                                <button
                                  type="button"
                                  data-testid={`report-comment-btn-${c.id}`}
                                  onClick={() =>
                                    onReportContent({
                                      targetType: 'public_comment',
                                      targetUrl:
                                        typeof window !== 'undefined' ? window.location.href : '',
                                      targetDocId: doc.id,
                                      targetDocTitle: doc.title,
                                      targetItemId: c.id,
                                      targetSnippet: c.text.slice(0, 200),
                                      reportedName: c.authorName,
                                    })
                                  }
                                  title={isId ? 'Laporkan komentar ini' : 'Report this comment'}
                                  className="inline-flex items-center gap-1 text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer"
                                >
                                  <Flag className="w-3 h-3" />
                                  <span>{isId ? 'Laporkan' : 'Report'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                            {c.text}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      {lang === 'id'
                        ? 'Belum ada komentar. Anda dapat meninggalkan catatan atau masukan melalui tautan ini tanpa perlu masuk akun.'
                        : 'No comments yet. Leave feedback via this link without signing in.'}
                    </p>
                  )}

                  <form onSubmit={handlePublicCommentSubmit} className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-[#1E232D]">
                    {commentError && (
                      <div className="text-xs text-rose-600 dark:text-rose-400">{commentError}</div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-2">
                      <input
                        type="text"
                        value={commentAuthor}
                        onChange={(e) => setCommentAuthor(e.target.value)}
                        placeholder={lang === 'id' ? 'Nama Anda (opsional)' : 'Your name (optional)'}
                        className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
                      />
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={commentText}
                          onChange={(e) => setCommentText(e.target.value)}
                          placeholder={lang === 'id' ? 'Tulis komentar atau catatan review...' : 'Write a comment or review note...'}
                          className="flex-1 px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
                        />
                        <button
                          type="submit"
                          disabled={commentSubmitting || !commentText.trim()}
                          className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{lang === 'id' ? 'Kirim' : 'Post'}</span>
                        </button>
                      </div>
                    </div>
                  </form>
                </section>
              )}
          </>
        ) : (
          <div className="space-y-6">
            <div>
              <p className="font-mono text-xs text-blue-600 dark:text-blue-400">
                {UGC_CANONICAL_HOST} · Alias {UGC_ALIAS_HOST} · 17 Tipe File UGC
              </p>
              <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {lang === 'id' ? 'Publikasi Pengguna VZ Desk' : 'VZ Desk Public UGC Directory'}
              </h1>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {directory.map((entry) => (
                <button
                  key={entry.document.id}
                  type="button"
                  onClick={() => onSwitchUgcSlug(entry.document.sharing.publish!.slug, hostContext.isAliasHost)}
                  className="text-left p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:border-blue-500 transition-colors cursor-pointer space-y-2"
                >
                  <div className="font-mono text-xs text-blue-600 dark:text-blue-400">
                    {t.docTypes[entry.document.type].label} · {entry.document.sharing.publish?.slug}
                  </div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    {entry.document.sharing.publish?.seoTitle || entry.document.title}
                  </h2>
                  <p className="text-xs text-slate-500 line-clamp-2">
                    {entry.document.sharing.publish?.seoDescription}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Guest Display Name Modal (required for non-SSO collaborators before editing) */}
      {guestPromptOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]">
          <form
            role="dialog"
            aria-modal="true"
            data-testid="guest-name-modal"
            onSubmit={handleConfirmGuestName}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {isId ? 'Mulai Menyunting Sebagai Tamu' : 'Start Editing as Guest'}
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isId
                    ? 'Masukkan nama tampilan singkat Anda agar kolaborator lain mengenali suntingan Anda secara real-time. Untuk mengunggah gambar/media, Anda dapat masuk dengan akun SSO Auth0.'
                    : 'Enter a short display name so other collaborators recognize your live edits. Uploading images/media requires Auth0 SSO sign-in.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGuestPromptOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {guestNameError && (
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                {guestNameError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {isId ? 'Nama Tampilan Anda' : 'Your Display Name'}
              </label>
              <input
                type="text"
                autoFocus
                maxLength={48}
                data-testid="guest-name-input"
                value={guestNameDraft}
                onChange={(e) => {
                  setGuestNameDraft(e.target.value);
                  setGuestNameError(null);
                }}
                placeholder={isId ? 'Contoh: Rina — Tim Editorial' : 'e.g. Alex — Reviewer'}
                className="w-full px-3.5 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {onLoginWithAuth0 ? (
                <button
                  type="button"
                  onClick={onLoginWithAuth0}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{isId ? 'Atau Masuk SSO Auth0' : 'Or Sign In with Auth0 SSO'}</span>
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setGuestPromptOpen(false)}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {isId ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  data-testid="guest-name-confirm-btn"
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>{isId ? 'Masuk Editor' : 'Enter Editor'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      <BrandFooter
        lang={lang}
        onOpenLegal={onOpenLegal}
        onOpenChangelog={onOpenChangelog}
        compact
      />
    </div>
  );
}
