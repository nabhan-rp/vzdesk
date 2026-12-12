import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  BrainCircuit,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  CornerDownRight,
  ExternalLink,
  FilePlus2,
  FileText,
  FolderSearch,
  History,
  Loader2,
  Lock,
  MessageSquare,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Quote,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type { DeskDocType, DeskDocument, Language } from '../types/desk';
import {
  AI_CREATABLE_DOC_TYPES,
  AI_MEMORY_MAX_MESSAGES,
  AI_MODEL_GROUP_META,
  AI_REASONING_MODES,
  AI_REASONING_MODELS,
  buildArisuOptimizedMemoryContext,
  buildWorkspaceAiContextBundle,
  computeFloatingQuotePosition,
  DEFAULT_AI_REASONING_MODEL,
  deriveAiThreadTitle,
  extractSelectedQuoteExcerpt,
  filterLinkableWorkspaceDocuments,
  getSmartApplyActionMeta,
  isAiExcludedDocument,
  normalizeAiReasoningMode,
  resolveAuthorizedAiModel,
  type AiChatMessage,
  type AiChatQuotedMessage,
  type AiChatThread,
  type AiContextScope,
  type AiLinkedDocRef,
  type AiModelGroupId,
  type AiReasoningMode,
  type AiThinkResponsePayload,
} from '../utils/aiReasoningEngine';
import {
  AI_THREAD_RETENTION_DAYS,
  AI_THREADS_UPDATED_EVENT,
  emptyTrashedAiThreadsInList,
  getAiThreadRecycleBinDaysRemaining,
  mergeCloudAndLocalAiThreads,
  partitionAiThreads,
  permanentlyDeleteAiThreadInList,
  readCachedAiThreads,
  restoreAiThreadInList,
  softDeleteAiThreadInList,
  sortAiThreads,
  writeCachedAiThreads,
} from '../utils/aiThreadStore';
import { copyTextToClipboard } from '../utils/browserCompat';
import { MarkdownRenderer } from './editors/MarkdownRenderer';

export interface AiPanelLaunchConfig {
  scope?: AiContextScope;
  mode?: AiReasoningMode;
  prompt?: string;
  autoRun?: boolean;
  nonce: number;
}

interface AiThinkPanelProps {
  isOpen: boolean;
  lang: Language;
  activeDoc: DeskDocument | null;
  documents?: DeskDocument[];
  userId?: string | null;
  bearerToken?: string | null;
  launchConfig?: AiPanelLaunchConfig | null;
  onClose: () => void;
  onInsertText: (text: string) => void;
  onCreateDocumentFromAi?: (type: DeskDocType, title: string, aiText: string) => Promise<void> | void;
  onOpenDocument?: (doc: DeskDocument) => void;
  onOpenRecycleBin?: () => void;
}

const STORAGE_MODEL_KEY = 'vz_desk_ai_model_v2';
const STORAGE_MODE_KEY = 'vz_desk_ai_mode_v2';

const MODEL_GROUP_ORDER: AiModelGroupId[] = [
  'workers-ai-fast',
  'workers-ai-reasoning',
  'gemini-server',
];

function createClientUid(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function readSavedModel(): string {
  try {
    const raw = window.localStorage.getItem(STORAGE_MODEL_KEY);
    return resolveAuthorizedAiModel(raw).id;
  } catch {
    return DEFAULT_AI_REASONING_MODEL;
  }
}

function readSavedMode(): AiReasoningMode {
  try {
    const raw = window.localStorage.getItem(STORAGE_MODE_KEY);
    return normalizeAiReasoningMode(raw);
  } catch {
    return 'fast';
  }
}

function formatShortTime(iso: string, lang: Language): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffMin = Math.floor((Date.now() - ts) / 60_000);
  if (diffMin < 1) return lang === 'id' ? 'baru saja' : 'just now';
  if (diffMin < 60) return `${diffMin}${lang === 'id' ? ' mnt' : 'm'}`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}${lang === 'id' ? ' jam' : 'h'}`;
  return new Date(ts).toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', {
    day: 'numeric',
    month: 'short',
  });
}

export function AiThinkPanel({
  isOpen,
  lang,
  activeDoc,
  documents = [],
  userId,
  bearerToken,
  launchConfig,
  onClose,
  onInsertText,
  onCreateDocumentFromAi,
  onOpenDocument,
  onOpenRecycleBin,
}: AiThinkPanelProps) {
  const t = DESK_COPY[lang].ai;
  const activeDocIsExcluded = isAiExcludedDocument(activeDoc);

  const [selectedModel, setSelectedModel] = useState<string>(() =>
    typeof window !== 'undefined' ? readSavedModel() : DEFAULT_AI_REASONING_MODEL
  );
  const [reasoningMode, setReasoningMode] = useState<AiReasoningMode>(() =>
    typeof window !== 'undefined' ? readSavedMode() : 'fast'
  );
  const [contextScope, setContextScope] = useState<AiContextScope>(() =>
    activeDoc && !isAiExcludedDocument(activeDoc) ? 'active_doc' : 'workspace'
  );

  // Collapsible controls — collapsed by default to maximize conversation space (Gemini in Docs style)
  const [controlsExpanded, setControlsExpanded] = useState(false);

  // Multi-conversation state (synced to isolated D1 vzdesk_ai_db + per-account localStorage cache)
  const [threads, setThreads] = useState<AiChatThread[]>(() =>
    typeof window !== 'undefined' ? readCachedAiThreads(userId) : []
  );
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyTab, setHistoryTab] = useState<'active' | 'trash'>('active');
  const [historySearch, setHistorySearch] = useState('');
  const [cloudStorageMode, setCloudStorageMode] = useState<'d1_isolated' | 'local_only'>('local_only');
  const [syncingThreads, setSyncingThreads] = useState(false);
  const [renamingThreadId, setRenamingThreadId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmPurgeThreadId, setConfirmPurgeThreadId] = useState<string | null>(null);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [recentlyTrashedThread, setRecentlyTrashedThread] = useState<{
    id: string;
    title: string;
  } | null>(null);

  // Composer state: prompt, quoted reply, @linkedDocs, and file picker
  const [prompt, setPrompt] = useState('');
  const [quotedReply, setQuotedReply] = useState<AiChatQuotedMessage | null>(null);
  const [linkedDocIds, setLinkedDocIds] = useState<string[]>([]);
  const [docPickerOpen, setDocPickerOpen] = useState(false);
  const [docPickerSource, setDocPickerSource] = useState<'button' | 'mention'>('button');
  const [docPickerQuery, setDocPickerQuery] = useState('');

  // Per-message UI states
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [appliedMsgId, setAppliedMsgId] = useState<string | null>(null);
  const [createFileMenuMsgId, setCreateFileMenuMsgId] = useState<string | null>(null);
  const [creatingFileType, setCreatingFileType] = useState<DeskDocType | null>(null);
  const [selectionQuotePopup, setSelectionQuotePopup] = useState<{
    messageId: string;
    role: 'user' | 'assistant';
    excerpt: string;
    createdAt?: string;
    left: number;
    top: number;
    placement: 'above' | 'below';
  } | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const lastHandledNonceRef = useRef<number>(0);
  const hasSyncedCloudRef = useRef<string>('');
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Reload local cache if account switches & stay in sync with RecycleBinView mutations
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const cached = readCachedAiThreads(userId);
    const { active } = partitionAiThreads(cached);
    setThreads(cached);
    setActiveThreadId(active[0]?.id ?? null);
    hasSyncedCloudRef.current = '';
  }, [userId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleExternalSync = () => {
      const latest = readCachedAiThreads(userId);
      setThreads(latest);
      setActiveThreadId((cur) => {
        if (!cur) return cur;
        const found = latest.find((item) => item.id === cur && !item.deletedAt);
        return found ? cur : null;
      });
    };
    window.addEventListener(AI_THREADS_UPDATED_EVENT, handleExternalSync);
    return () => window.removeEventListener(AI_THREADS_UPDATED_EVENT, handleExternalSync);
  }, [userId]);

  // Keep scope valid if activeDoc is null or an AES-256 encrypted Komunikasi & Tim doc
  useEffect(() => {
    if ((!activeDoc || activeDocIsExcluded) && contextScope === 'active_doc') {
      setContextScope('workspace');
    }
  }, [activeDoc, activeDocIsExcluded, contextScope]);

  const buildAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
    return headers;
  }, [bearerToken]);

  // Fetch isolated D1 (`vzdesk_ai_db`) thread history (active + 14-day Recycle Bin) when panel opens
  useEffect(() => {
    if (!isOpen) return;
    const syncKey = `${userId || 'local'}::${bearerToken ? 'tok' : 'notok'}`;
    if (hasSyncedCloudRef.current === syncKey) return;
    hasSyncedCloudRef.current = syncKey;

    let cancelled = false;
    setSyncingThreads(true);
    fetch('/api/ai/threads', {
      method: 'GET',
      headers: buildAuthHeaders(),
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          bound?: boolean;
          storageMode?: 'd1_isolated' | 'local_only';
          threads?: AiChatThread[];
          trashedThreads?: AiChatThread[];
        };
      })
      .then((data) => {
        if (cancelled || !data) return;
        setCloudStorageMode(data.storageMode === 'd1_isolated' && data.bound ? 'd1_isolated' : 'local_only');
        const cloudCombined = [
          ...(Array.isArray(data.threads) ? data.threads : []),
          ...(Array.isArray(data.trashedThreads) ? data.trashedThreads : []),
        ];
        if (cloudCombined.length > 0 || Array.isArray(data.threads)) {
          setThreads((prev) => {
            const merged = mergeCloudAndLocalAiThreads(cloudCombined, prev);
            writeCachedAiThreads(userId, merged);
            return merged;
          });
        }
      })
      .catch(() => {
        if (!cancelled) setCloudStorageMode('local_only');
      })
      .finally(() => {
        if (!cancelled) setSyncingThreads(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, userId, bearerToken, buildAuthHeaders]);

  const { active: activeThreads, trashed: trashedThreads } = useMemo(
    () => partitionAiThreads(threads),
    [threads]
  );

  const activeThread = useMemo(
    () => activeThreads.find((th) => th.id === activeThreadId) || null,
    [activeThreads, activeThreadId]
  );

  // Detect highlighted text inside any single AI/User message bubble (ChatGPT & Gemini style quote selection)
  const syncSelectionQuotePopup = useCallback(() => {
    const container = messagesContainerRef.current;
    if (!container || !isOpen || historyOpen) {
      setSelectionQuotePopup(null);
      return;
    }

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setSelectionQuotePopup(null);
      return;
    }

    const getQuoteHost = (node: Node | null): HTMLElement | null => {
      if (!node) return null;
      const el = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement);
      if (!el || typeof el.closest !== 'function') return null;
      return el.closest<HTMLElement>('[data-ai-quote-msg-id]');
    };

    const anchorHost = getQuoteHost(sel.anchorNode);
    const focusHost = getQuoteHost(sel.focusNode);
    if (!anchorHost || !focusHost || anchorHost !== focusHost || !container.contains(anchorHost)) {
      setSelectionQuotePopup(null);
      return;
    }

    const excerpt = extractSelectedQuoteExcerpt(sel.toString(), 360);
    if (!excerpt) {
      setSelectionQuotePopup(null);
      return;
    }

    const range = sel.getRangeAt(0);
    let rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      const clientRects = range.getClientRects();
      if (clientRects.length > 0) {
        rect = clientRects[0];
      }
    }
    if (rect.width === 0 && rect.height === 0) {
      setSelectionQuotePopup(null);
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const pos = computeFloatingQuotePosition({
      selectionRect: {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      },
      containerRect: {
        left: containerRect.left,
        top: containerRect.top,
        width: containerRect.width,
        height: containerRect.height,
      },
      scrollTop: container.scrollTop,
    });

    const msgId = anchorHost.getAttribute('data-ai-quote-msg-id') || '';
    const rawRole = anchorHost.getAttribute('data-ai-quote-msg-role');
    const createdAt = anchorHost.getAttribute('data-ai-quote-msg-created') || undefined;
    if (!msgId) {
      setSelectionQuotePopup(null);
      return;
    }

    setSelectionQuotePopup({
      messageId: msgId,
      role: rawRole === 'user' ? 'user' : 'assistant',
      excerpt,
      createdAt,
      left: pos.left,
      top: pos.top,
      placement: pos.placement,
    });
  }, [historyOpen, isOpen]);

  useEffect(() => {
    if (!isOpen || historyOpen) {
      setSelectionQuotePopup(null);
      return;
    }
    const handleSelectionChange = () => {
      syncSelectionQuotePopup();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectionQuotePopup(null);
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, historyOpen, syncSelectionQuotePopup]);

  useEffect(() => {
    setSelectionQuotePopup(null);
  }, [activeThreadId]);

  // Auto-scroll to latest message when messages change
  useEffect(() => {
    if (!isOpen || historyOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [isOpen, historyOpen, activeThread?.messages.length, loading]);

  const activeModelSpec = useMemo(
    () => resolveAuthorizedAiModel(selectedModel),
    [selectedModel]
  );

  const activeModeSpec = useMemo(
    () => AI_REASONING_MODES.find((m) => m.id === reasoningMode) || AI_REASONING_MODES[0],
    [reasoningMode]
  );

  const indexableDocCount = useMemo(
    () => documents.filter((d) => !d.deletedAt && !isAiExcludedDocument(d)).length,
    [documents]
  );

  const excludedEncryptedCount = useMemo(
    () => documents.filter((d) => !d.deletedAt && isAiExcludedDocument(d)).length,
    [documents]
  );

  const linkableDocs = useMemo(
    () => filterLinkableWorkspaceDocuments(documents, docPickerQuery, 18),
    [documents, docPickerQuery]
  );

  const attachedDocRefs = useMemo<AiLinkedDocRef[]>(() => {
    const byId = new Map(documents.filter((d) => !d.deletedAt && !isAiExcludedDocument(d)).map((d) => [d.id, d]));
    return linkedDocIds
      .map((id) => byId.get(id))
      .filter((d): d is DeskDocument => Boolean(d))
      .map((d) => ({
        id: d.id,
        title: d.title,
        type: d.type,
        folder: d.folder,
      }));
  }, [documents, linkedDocIds]);

  const syncThreadToCloud = useCallback(
    async (thread: AiChatThread) => {
      try {
        const res = await fetch('/api/ai/threads', {
          method: 'POST',
          headers: buildAuthHeaders(),
          body: JSON.stringify({ thread }),
        });
        if (res.ok) {
          const data = (await res.json()) as { bound?: boolean; storageMode?: 'd1_isolated' | 'local_only' };
          setCloudStorageMode(data.storageMode === 'd1_isolated' && data.bound ? 'd1_isolated' : 'local_only');
        }
      } catch {
        // Keep local cache safely intact
      }
    },
    [buildAuthHeaders]
  );

  const persistLocalAndCloud = useCallback(
    (updatedThread: AiChatThread) => {
      setThreads((prev) => {
        const next = sortAiThreads([
          updatedThread,
          ...prev.filter((item) => item.id !== updatedThread.id),
        ]);
        writeCachedAiThreads(userId, next);
        return next;
      });
      void syncThreadToCloud(updatedThread);
    },
    [syncThreadToCloud, userId]
  );

  const handleModelChange = (nextModelId: string) => {
    const valid = resolveAuthorizedAiModel(nextModelId).id;
    setSelectedModel(valid);
    try {
      window.localStorage.setItem(STORAGE_MODEL_KEY, valid);
    } catch {
      // ignore
    }
  };

  const handleModeChange = (nextMode: AiReasoningMode) => {
    setReasoningMode(nextMode);
    try {
      window.localStorage.setItem(STORAGE_MODE_KEY, nextMode);
    } catch {
      // ignore
    }
  };

  const handleStartNewChat = () => {
    setActiveThreadId(null);
    setHistoryOpen(false);
    setQuotedReply(null);
    setLinkedDocIds([]);
    setError(null);
    setPrompt('');
    setDocPickerOpen(false);
    setCreateFileMenuMsgId(null);
    window.setTimeout(() => textareaRef.current?.focus(), 40);
  };

  const handleSelectThread = (thread: AiChatThread) => {
    if (thread.deletedAt) return;
    setActiveThreadId(thread.id);
    setSelectedModel(resolveAuthorizedAiModel(thread.modelId).id);
    setReasoningMode(normalizeAiReasoningMode(thread.reasoningMode));
    if (thread.scope === 'active_doc' && activeDoc && !activeDocIsExcluded) {
      setContextScope('active_doc');
    } else {
      setContextScope('workspace');
    }
    setLinkedDocIds(
      (thread.linkedDocIds || []).filter((id) => {
        const found = documents.find((d) => d.id === id);
        return found ? !isAiExcludedDocument(found) : false;
      })
    );
    setQuotedReply(null);
    setError(null);
    setHistoryOpen(false);
  };

  const handleTogglePinThread = (thread: AiChatThread) => {
    if (thread.deletedAt) return;
    const nextPinned = !thread.pinned;
    const now = new Date().toISOString();
    setThreads((prev) => {
      const next = sortAiThreads(
        prev.map((item) =>
          item.id === thread.id ? { ...item, pinned: nextPinned, updatedAt: now } : item
        )
      );
      writeCachedAiThreads(userId, next);
      return next;
    });
    void fetch(`/api/ai/threads/${encodeURIComponent(thread.id)}`, {
      method: 'PATCH',
      headers: buildAuthHeaders(),
      body: JSON.stringify({ pinned: nextPinned }),
    }).catch(() => {});
  };

  const handleCommitRename = (threadId: string) => {
    const clean = renameDraft.trim().slice(0, 120);
    setRenamingThreadId(null);
    if (!clean) return;
    const now = new Date().toISOString();
    setThreads((prev) => {
      const next = sortAiThreads(
        prev.map((item) => (item.id === threadId ? { ...item, title: clean, updatedAt: now } : item))
      );
      writeCachedAiThreads(userId, next);
      return next;
    });
    void fetch(`/api/ai/threads/${encodeURIComponent(threadId)}`, {
      method: 'PATCH',
      headers: buildAuthHeaders(),
      body: JSON.stringify({ title: clean }),
    }).catch(() => {});
  };

  const handleDeleteThread = (threadId: string) => {
    const target = threads.find((item) => item.id === threadId);
    const nowIso = new Date().toISOString();
    setThreads((prev) => {
      const next = softDeleteAiThreadInList(prev, threadId, nowIso);
      writeCachedAiThreads(userId, next);
      return next;
    });
    if (activeThreadId === threadId) {
      setActiveThreadId(null);
      setQuotedReply(null);
      setLinkedDocIds([]);
    }
    if (target) {
      setRecentlyTrashedThread({ id: target.id, title: target.title });
    }
    void fetch(`/api/ai/threads/${encodeURIComponent(threadId)}`, {
      method: 'DELETE',
      headers: buildAuthHeaders(),
    }).catch(() => {});
  };

  const handleRestoreThread = (threadId: string) => {
    const nowIso = new Date().toISOString();
    setThreads((prev) => {
      const next = restoreAiThreadInList(prev, threadId, nowIso);
      writeCachedAiThreads(userId, next);
      return next;
    });
    setConfirmPurgeThreadId((cur) => (cur === threadId ? null : cur));
    setRecentlyTrashedThread((cur) => (cur?.id === threadId ? null : cur));
    void fetch(`/api/ai/threads/${encodeURIComponent(threadId)}/restore`, {
      method: 'POST',
      headers: buildAuthHeaders(),
    }).catch(() => {});
  };

  const handlePermanentDeleteThread = (threadId: string) => {
    setThreads((prev) => {
      const next = permanentlyDeleteAiThreadInList(prev, threadId);
      writeCachedAiThreads(userId, next);
      return next;
    });
    setConfirmPurgeThreadId(null);
    setRecentlyTrashedThread((cur) => (cur?.id === threadId ? null : cur));
    void fetch(`/api/ai/threads/${encodeURIComponent(threadId)}?permanent=1`, {
      method: 'DELETE',
      headers: buildAuthHeaders(),
    }).catch(() => {});
  };

  const handleEmptyAiTrash = () => {
    setThreads((prev) => {
      const next = emptyTrashedAiThreadsInList(prev);
      writeCachedAiThreads(userId, next);
      return next;
    });
    setConfirmEmptyTrash(false);
    setConfirmPurgeThreadId(null);
    setRecentlyTrashedThread(null);
    void fetch('/api/ai/threads/empty-trash', {
      method: 'POST',
      headers: buildAuthHeaders(),
    }).catch(() => {});
  };

  const handleToggleLinkedDoc = (doc: DeskDocument) => {
    if (isAiExcludedDocument(doc)) return;
    setLinkedDocIds((prev) =>
      prev.includes(doc.id) ? prev.filter((id) => id !== doc.id) : [...prev, doc.id].slice(0, 8)
    );
    if (docPickerSource === 'mention') {
      // Remove the trailing @query token cleanly when selected from @ autocomplete
      setPrompt((prev) => prev.replace(/(?:^|\s)@[^\s@]*$/, (m) => (m.startsWith(' ') ? ' ' : '')));
      setDocPickerOpen(false);
      setDocPickerQuery('');
      window.setTimeout(() => textareaRef.current?.focus(), 20);
    }
  };

  const handlePromptChange = (nextVal: string) => {
    setPrompt(nextVal);
    // Detect `@query` at end of input to trigger Google Docs-style document linker popover
    const mentionMatch = /(?:^|\s)@([^\s@]{0,40})$/.exec(nextVal);
    if (mentionMatch) {
      setDocPickerSource('mention');
      setDocPickerQuery(mentionMatch[1] || '');
      setDocPickerOpen(true);
    } else if (docPickerOpen && docPickerSource === 'mention') {
      setDocPickerOpen(false);
      setDocPickerQuery('');
    }
  };

  const runAnalysis = async (
    queryText: string,
    opts?: {
      bypassCache?: boolean;
      overrideScope?: AiContextScope;
      overrideMode?: AiReasoningMode;
      overrideModel?: string;
      forceNewThread?: boolean;
      retryExistingMessages?: AiChatMessage[];
    }
  ) => {
    const clean = queryText.trim();
    if (!clean || loading) return;

    const effectiveScope: AiContextScope =
      opts?.overrideScope ??
      (activeDoc && !activeDocIsExcluded ? contextScope : 'workspace');
    const effectiveMode = opts?.overrideMode ?? reasoningMode;
    const effectiveModel = resolveAuthorizedAiModel(opts?.overrideModel ?? selectedModel).id;
    const nowIso = new Date().toISOString();

    // Resolve or create conversation thread
    let baseThread: AiChatThread;
    if (!opts?.forceNewThread && activeThread) {
      baseThread = activeThread;
    } else {
      baseThread = {
        id: createClientUid('thr'),
        title: deriveAiThreadTitle(clean, lang),
        pinned: false,
        modelId: effectiveModel,
        reasoningMode: effectiveMode,
        scope: effectiveScope,
        linkedDocIds: [...linkedDocIds],
        messages: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setActiveThreadId(baseThread.id);
    }

    const priorMessages = opts?.retryExistingMessages ?? baseThread.messages;

    // Build Arisu Cloud-style Deep Optimized 16-Message Sliding Memory Context
    const memory = buildArisuOptimizedMemoryContext({
      messages: priorMessages,
      currentLinkedDocIds: linkedDocIds,
      maxMessages: AI_MEMORY_MAX_MESSAGES,
    });

    const bundle = buildWorkspaceAiContextBundle({
      query: clean,
      documents,
      activeDoc: activeDocIsExcluded ? null : activeDoc,
      scope: effectiveScope,
      pinnedDocIds: memory.deduplicatedLinkedDocIds,
      maxTotalChars: 11500,
    });

    const userMsg: AiChatMessage = {
      id: createClientUid('msg'),
      role: 'user',
      content: clean,
      createdAt: nowIso,
      quotedMessage: quotedReply,
      linkedDocs: attachedDocRefs.length > 0 ? attachedDocRefs : undefined,
    };

    const nextMessagesWithUser = opts?.retryExistingMessages
      ? priorMessages
      : [...priorMessages, userMsg];

    const optimisticThread: AiChatThread = {
      ...baseThread,
      title: baseThread.messages.length === 0 ? deriveAiThreadTitle(clean, lang) : baseThread.title,
      modelId: effectiveModel,
      reasoningMode: effectiveMode,
      scope: effectiveScope,
      linkedDocIds: memory.deduplicatedLinkedDocIds,
      messages: nextMessagesWithUser,
      updatedAt: nowIso,
    };

    setHistoryOpen(false);
    setDocPickerOpen(false);
    setError(null);
    setLoading(true);
    if (!opts?.retryExistingMessages) {
      setPrompt('');
      setQuotedReply(null);
    }
    persistLocalAndCloud(optimisticThread);

    try {
      const res = await fetch('/api/ai/think', {
        method: 'POST',
        headers: buildAuthHeaders(),
        body: JSON.stringify({
          prompt: clean,
          docTitle:
            effectiveScope === 'workspace'
              ? lang === 'id'
                ? 'Ruang Kerja VZ Desk (Non-Terenkripsi)'
                : 'VZ Desk Workspace (Non-Encrypted)'
              : activeDoc && !activeDocIsExcluded
              ? activeDoc.title
              : 'Workspace',
          docType: activeDoc && !activeDocIsExcluded ? activeDoc.type : 'docs',
          context: bundle.serializedContext,
          lang,
          model: effectiveModel,
          reasoningMode: effectiveMode,
          scope: effectiveScope,
          bypassCache: Boolean(opts?.bypassCache),
          memoryDigest: memory.memoryDigest || undefined,
          quotedExcerpt: userMsg.quotedMessage?.excerpt || undefined,
          historyMessages: memory.historyMessages,
        }),
      });
      const data = (await res.json()) as AiThinkResponsePayload;
      if (!res.ok) {
        throw new Error(data.error || 'AI analysis failed');
      }

      const assistantMsg: AiChatMessage = {
        id: createClientUid('msg'),
        role: 'assistant',
        content: data.text || '',
        createdAt: new Date().toISOString(),
        reasoningTrace: data.reasoningTrace ?? null,
        model: data.model,
        requestedModel: data.requestedModel,
        provider: data.provider,
        reasoningMode: data.reasoningMode,
        cached: data.cached,
        fallbackUsed: data.fallbackUsed,
        fallbackReason: data.fallbackReason,
        latencyMs: data.latencyMs,
        citedDocs: bundle.matchedDocs,
        memoryStats: {
          totalConsidered: memory.totalConsidered,
          digestedCount: memory.digestedCount,
          verbatimCount: memory.verbatimCount,
          rawChars: memory.rawChars,
          optimizedChars: memory.optimizedChars,
          charsSaved: memory.charsSaved,
        },
      };

      const completedThread: AiChatThread = {
        ...optimisticThread,
        messages: [...nextMessagesWithUser, assistantMsg],
        updatedAt: assistantMsg.createdAt,
      };
      persistLocalAndCloud(completedThread);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === 'id'
          ? 'Gagal terhubung ke layanan Penalaran AI.'
          : 'Unable to reach AI Reasoning service.'
      );
    } finally {
      setLoading(false);
    }
  };

  // Handle external Hub / search-bar launch requests cleanly
  useEffect(() => {
    if (!isOpen || !launchConfig || launchConfig.nonce === lastHandledNonceRef.current) {
      return;
    }
    lastHandledNonceRef.current = launchConfig.nonce;
    const nextScope: AiContextScope =
      launchConfig.scope ?? (activeDoc && !activeDocIsExcluded ? 'active_doc' : 'workspace');
    const nextMode = launchConfig.mode ?? reasoningMode;
    setContextScope(nextScope);
    if (launchConfig.mode) {
      handleModeChange(launchConfig.mode);
    }
    if (typeof launchConfig.prompt === 'string' && launchConfig.prompt.trim()) {
      setHistoryOpen(false);
      setPrompt(launchConfig.prompt);
      if (launchConfig.autoRun) {
        void runAnalysis(launchConfig.prompt, {
          overrideScope: nextScope,
          overrideMode: nextMode,
          forceNewThread: true,
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, launchConfig?.nonce]);

  if (!isOpen) return null;

  const workspaceQuickPrompts =
    lang === 'id'
      ? [
          {
            label: 'Rangkum & hubungkan berkas terbaru di ruang kerja',
            prompt:
              'Rangkum temuan penting dari berkas-berkas terbaru di ruang kerja VZ Desk saya, sebutkan judul berkasnya, dan tunjukkan keterkaitan antar dokumen.',
            mode: 'fast' as AiReasoningMode,
          },
          {
            label: 'Audit angka, formula Sheets/Math & sitasi VZ Cite',
            prompt:
              'Lakukan audit silang atas angka, rumus Sheets/Math/Ekonometrics, serta kelengkapan referensi VZ Cite di seluruh berkas ruang kerja saya. Tandai potensi inkonsistensi.',
            mode: 'audit' as AiReasoningMode,
          },
          {
            label: 'Evaluasi naskah & kesiapan publikasi view.vz.gay',
            prompt:
              'Tinjau artikel yang telah atau siap dipublikasikan ke view.vz.gay di ruang kerja saya, lalu berikan rekomendasi peningkatan struktur, judul SEO, dan ringkasan.',
            mode: 'editorial' as AiReasoningMode,
          },
        ]
      : [
          {
            label: 'Synthesize recent files across my workspace',
            prompt:
              'Synthesize the key insights across my recent VZ Desk workspace files, cite document titles, and highlight cross-file connections.',
            mode: 'fast' as AiReasoningMode,
          },
          {
            label: 'Cross-audit numbers, formulas & VZ Cite references',
            prompt:
              'Audit numbers, Sheets/Math/Ekonometrics formulas, and VZ Cite bibliography completeness across my workspace files. Flag any inconsistencies.',
            mode: 'audit' as AiReasoningMode,
          },
          {
            label: 'Review drafts & view.vz.gay publishing readiness',
            prompt:
              'Review published and draft articles for view.vz.gay in my workspace and recommend structure, SEO title, and summary improvements.',
            mode: 'editorial' as AiReasoningMode,
          },
        ];

  const docQuickPrompts =
    (activeDoc && !activeDocIsExcluded && t.quickPrompts[activeDoc.type]) ||
    t.quickPrompts.default ||
    t.quickPrompts.docs ||
    [];

  const quickPrompts =
    contextScope === 'workspace' || activeDocIsExcluded
      ? workspaceQuickPrompts
      : docQuickPrompts.map((qp) => ({ ...qp, mode: reasoningMode }));

  const smartApplyMeta =
    activeDoc && !activeDocIsExcluded ? getSmartApplyActionMeta(activeDoc.type, lang) : null;

  const visibleHistoryList = historyTab === 'trash' ? trashedThreads : activeThreads;
  const filteredThreads = visibleHistoryList.filter((th) => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      th.title.toLowerCase().includes(q) ||
      th.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  });

  const currentMessages = activeThread?.messages || [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runAnalysis(prompt);
  };

  const handleCopyMessage = (msg: AiChatMessage) => {
    void copyTextToClipboard(msg.content).then((ok) => {
      if (ok) {
        setCopiedMsgId(msg.id);
        window.setTimeout(() => setCopiedMsgId((cur) => (cur === msg.id ? null : cur)), 1800);
      }
    });
  };

  const handleSmartApplyMessage = (msg: AiChatMessage) => {
    if (!activeDoc || activeDocIsExcluded) return;
    onInsertText(msg.content);
    setAppliedMsgId(msg.id);
    window.setTimeout(() => setAppliedMsgId((cur) => (cur === msg.id ? null : cur)), 2200);
  };

  const handleCreateNewFileFromMessage = async (msg: AiChatMessage, targetType: DeskDocType) => {
    if (!onCreateDocumentFromAi || creatingFileType) return;
    setCreatingFileType(targetType);
    setCreateFileMenuMsgId(null);
    try {
      const suggestedTitle = deriveAiThreadTitle(
        msg.content.split(/\r?\n/)[0] || activeThread?.title || 'Hasil Penalaran AI',
        lang
      );
      await onCreateDocumentFromAi(targetType, suggestedTitle, msg.content);
    } finally {
      setCreatingFileType(null);
    }
  };

  const handleApplySelectedQuote = () => {
    if (!selectionQuotePopup) return;
    setQuotedReply({
      messageId: selectionQuotePopup.messageId,
      role: selectionQuotePopup.role,
      excerpt: selectionQuotePopup.excerpt,
      createdAt: selectionQuotePopup.createdAt,
      isPartialSelection: true,
    });
    setSelectionQuotePopup(null);
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      // ignore
    }
    window.setTimeout(() => textareaRef.current?.focus(), 30);
  };

  const handleQuoteMessage = (msg: AiChatMessage) => {
    // If the user already highlighted text inside this specific message, quote only the selected text
    if (selectionQuotePopup && selectionQuotePopup.messageId === msg.id) {
      handleApplySelectedQuote();
      return;
    }
    const cleanExcerpt = msg.content
      .replace(/[#*_`>]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 220);
    setQuotedReply({
      messageId: msg.id,
      role: msg.role,
      excerpt: cleanExcerpt,
      createdAt: msg.createdAt,
      isPartialSelection: false,
    });
    setSelectionQuotePopup(null);
    window.setTimeout(() => textareaRef.current?.focus(), 30);
  };

  const handleBypassCacheRegenerate = () => {
    if (!activeThread || loading) return;
    const lastUserIdx = [...activeThread.messages].map((m) => m.role).lastIndexOf('user');
    if (lastUserIdx < 0) return;
    const lastUserMsg = activeThread.messages[lastUserIdx];
    const priorUpToUser = activeThread.messages.slice(0, lastUserIdx + 1);
    void runAnalysis(lastUserMsg.content, {
      bypassCache: true,
      retryExistingMessages: priorUpToUser,
    });
  };

  return (
    <aside
      aria-label={lang === 'id' ? 'Panel Penalaran AI Multi-Model' : 'Multi-Model AI Reasoning Panel'}
      data-testid="ai-think-panel"
      className="fixed inset-y-0 right-0 z-40 w-full sm:w-[480px] bg-white dark:bg-[#11151E] border-l border-slate-200 dark:border-[#232836] shadow-2xl flex flex-col no-print"
    >
      {/* Header: Full Title + New Chat + History Toggle + Close */}
      <div className="h-13 px-3.5 border-b border-slate-200 dark:border-[#232836] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <BrainCircuit className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
            {lang === 'id' ? 'Penalaran AI Multi-Model' : 'Multi-Model AI Reasoning'}
          </h2>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="ai-new-chat-btn"
            onClick={handleStartNewChat}
            title={lang === 'id' ? 'Mulai percakapan baru' : 'Start a new conversation'}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#252B3B] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C212E] cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>{lang === 'id' ? 'Baru' : 'New'}</span>
          </button>
          <button
            type="button"
            data-testid="ai-history-toggle-btn"
            aria-pressed={historyOpen}
            onClick={() => setHistoryOpen((prev) => !prev)}
            title={
              lang === 'id'
                ? 'Riwayat multi-percakapan (sinkron lintas perangkat)'
                : 'Multi-conversation history (synced across devices)'
            }
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
              historyOpen
                ? 'bg-indigo-600 border-indigo-600 text-white'
                : 'border-slate-200 dark:border-[#252B3B] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C212E]'
            }`}
          >
            <History className="w-3.5 h-3.5 shrink-0" />
            <span>{lang === 'id' ? 'Riwayat' : 'History'}</span>
            {activeThreads.length > 0 && (
              <span className="font-mono tabular-nums text-[11px] opacity-80">({activeThreads.length})</span>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'id' ? 'Tutup panel Penalaran AI' : 'Close AI Reasoning panel'}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C212E] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Collapsible 1-Line Compact Model/Mode/Scope Summary Bar (Collapsed by default!) */}
      {!historyOpen && (
        <div className="border-b border-slate-200 dark:border-[#232836] bg-slate-50/75 dark:bg-[#0C0F16] shrink-0">
          <button
            type="button"
            data-testid="ai-config-toggle-btn"
            aria-expanded={controlsExpanded}
            onClick={() => setControlsExpanded((v) => !v)}
            className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-100/80 dark:hover:bg-[#141925] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-1.5 min-w-0 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 truncate">
              <span className="font-sans font-medium text-slate-800 dark:text-slate-100 truncate">
                {activeModelSpec.shortLabel}
              </span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span>{lang === 'id' ? activeModeSpec.shortId : activeModeSpec.shortEn}</span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span className="truncate">
                {contextScope === 'active_doc' && activeDoc && !activeDocIsExcluded
                  ? lang === 'id'
                    ? 'Berkas Aktif'
                    : 'Active File'
                  : lang === 'id'
                  ? `Ruang Kerja (${indexableDocCount})`
                  : `Workspace (${indexableDocCount})`}
              </span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span>{lang === 'id' ? `Memori ${AI_MEMORY_MAX_MESSAGES}` : `${AI_MEMORY_MAX_MESSAGES}-Msg`}</span>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 shrink-0 whitespace-nowrap">
              <SlidersHorizontal className="w-3 h-3" />
              <span>{lang === 'id' ? 'Atur' : 'Tune'}</span>
              {controlsExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </span>
          </button>

          {controlsExpanded && (
            <div className="px-3.5 pb-3 pt-1.5 space-y-2.5 border-t border-slate-200/80 dark:border-[#1E2330]">
              {/* Context Scope Segmented Control */}
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#161B26]">
                <button
                  type="button"
                  disabled={!activeDoc || activeDocIsExcluded}
                  data-testid="ai-scope-active-doc"
                  onClick={() => setContextScope('active_doc')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    contextScope === 'active_doc' && activeDoc && !activeDocIsExcluded
                      ? 'bg-white dark:bg-[#1F2533] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {activeDocIsExcluded ? (
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {lang === 'id' ? 'Dokumen Aktif' : 'Active File'}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="ai-scope-workspace"
                  onClick={() => setContextScope('workspace')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    contextScope === 'workspace' || !activeDoc || activeDocIsExcluded
                      ? 'bg-white dark:bg-[#1F2533] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <FolderSearch className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate font-mono tabular-nums">
                    {lang === 'id'
                      ? `Lintas Ruang Kerja (${indexableDocCount})`
                      : `Workspace (${indexableDocCount})`}
                  </span>
                </button>
              </div>

              {activeDocIsExcluded && (
                <div className="flex items-start gap-2 px-2.5 py-2 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-300 leading-snug">
                  <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    {lang === 'id'
                      ? 'Berkas aktif termasuk grup Komunikasi & Tim terenkripsi AES-256 (VZ Chat, VZ Groups, VZ Contacts) sehingga tidak dibaca atau diindeks oleh AI.'
                      : 'Active file belongs to AES-256 encrypted Komunikasi & Tim (VZ Chat, VZ Groups, VZ Contacts) and cannot be read or indexed by AI.'}
                  </span>
                </div>
              )}

              {/* Multi-Model Selector */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <label htmlFor="vz-ai-model-select" className="font-medium text-slate-700 dark:text-slate-300">
                    {lang === 'id' ? 'Mesin & Model AI' : 'AI Engine & Model'}
                  </label>
                  <span className="font-mono tabular-nums text-[11px] truncate">
                    {lang === 'id' ? activeModelSpec.billingNoteId : activeModelSpec.billingNoteEn}
                  </span>
                </div>
                <select
                  id="vz-ai-model-select"
                  data-testid="ai-model-select"
                  value={selectedModel}
                  onChange={(e) => handleModelChange(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#252B3B] text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                >
                  {MODEL_GROUP_ORDER.map((groupId) => {
                    const groupMeta = AI_MODEL_GROUP_META[groupId];
                    const groupModels = AI_REASONING_MODELS.filter((m) => m.group === groupId);
                    return (
                      <optgroup
                        key={groupId}
                        label={lang === 'id' ? groupMeta.labelId : groupMeta.labelEn}
                      >
                        {groupModels.map((model) => (
                          <option key={model.id} value={model.id}>
                            {model.label}
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {lang === 'id' ? activeModelSpec.recommendedForId : activeModelSpec.recommendedForEn}
                </p>
              </div>

              {/* Guided Reasoning Mode Selector */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {lang === 'id' ? 'Mode Penalaran Terarah' : 'Guided Reasoning Mode'}
                  </span>
                  <span className="font-mono tabular-nums">
                    {lang === 'id' ? 'Memori 16 Pesan · Cache 10 mnt' : '16-Msg Memory · 10m Cache'}
                  </span>
                </div>
                <div
                  role="radiogroup"
                  aria-label={lang === 'id' ? 'Mode Penalaran AI' : 'AI Reasoning Mode'}
                  className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#161B26]"
                >
                  {AI_REASONING_MODES.map((m) => {
                    const active = reasoningMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        data-testid={`ai-mode-${m.id}`}
                        onClick={() => handleModeChange(m.id)}
                        className={`px-2 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                          active
                            ? 'bg-indigo-600 text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {lang === 'id' ? m.shortId : m.shortEn}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {lang === 'id' ? activeModeSpec.descriptionId : activeModeSpec.descriptionEn}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* BODY: Either History Drawer View OR Active Multi-Turn Conversation */}
      {historyOpen ? (
        <div
          data-testid="ai-history-view"
          className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50/40 dark:bg-[#0D1018]"
        >
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                data-testid="ai-history-search-input"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder={
                  historyTab === 'trash'
                    ? lang === 'id'
                      ? 'Cari di sampah percakapan AI...'
                      : 'Search trashed AI chats...'
                    : lang === 'id'
                    ? 'Cari riwayat percakapan...'
                    : 'Search conversations...'
                }
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#252B3B] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>
            <button
              type="button"
              onClick={handleStartNewChat}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Chat Baru' : 'New Chat'}</span>
            </button>
          </div>

          {/* Segmented Active vs Recycle Bin (Sampah) Tabs */}
          <div className="flex items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label={lang === 'id' ? 'Filter riwayat percakapan AI' : 'AI conversation history filter'}
              className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#161B26]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={historyTab === 'active'}
                data-testid="ai-history-tab-active"
                onClick={() => {
                  setHistoryTab('active');
                  setConfirmPurgeThreadId(null);
                  setConfirmEmptyTrash(false);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  historyTab === 'active'
                    ? 'bg-white dark:bg-[#1F2533] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <MessageSquare className="w-3 h-3" />
                <span>{lang === 'id' ? 'Aktif' : 'Active'}</span>
                <span className="font-mono tabular-nums text-[11px] opacity-80">({activeThreads.length})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={historyTab === 'trash'}
                data-testid="ai-history-tab-trash"
                onClick={() => {
                  setHistoryTab('trash');
                  setRenamingThreadId(null);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  historyTab === 'trash'
                    ? 'bg-white dark:bg-[#1F2533] text-rose-600 dark:text-rose-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Trash2 className="w-3 h-3" />
                <span>{lang === 'id' ? 'Sampah' : 'Trash'}</span>
                <span className="font-mono tabular-nums text-[11px] opacity-80">({trashedThreads.length})</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 min-w-0">
              <span className="truncate">
                {cloudStorageMode === 'd1_isolated'
                  ? lang === 'id'
                    ? 'Sinkron Cloud'
                    : 'Cloud Synced'
                  : lang === 'id'
                  ? 'Cache Lokal'
                  : 'Local Cache'}
              </span>
              {syncingThreads && <Loader2 className="w-3 h-3 animate-spin text-indigo-500 shrink-0" />}
            </div>
          </div>

          {/* Undo Soft-Delete Banner */}
          {recentlyTrashedThread && historyTab === 'active' && (
            <div
              data-testid="ai-trash-undo-banner"
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#252B3B] text-xs"
            >
              <div className="min-w-0">
                <p className="text-slate-700 dark:text-slate-200 truncate">
                  {lang === 'id'
                    ? `"${recentlyTrashedThread.title}" dipindahkan ke Recycle Bin (${AI_THREAD_RETENTION_DAYS} hari).`
                    : `"${recentlyTrashedThread.title}" moved to Recycle Bin (${AI_THREAD_RETENTION_DAYS} days).`}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="ai-trash-undo-btn"
                  onClick={() => handleRestoreThread(recentlyTrashedThread.id)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 font-medium whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{lang === 'id' ? 'Pulihkan' : 'Undo'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRecentlyTrashedThread(null)}
                  aria-label={lang === 'id' ? 'Tutup notifikasi' : 'Dismiss notice'}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}

          {/* Trash Tab Actions Bar */}
          {historyTab === 'trash' && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#232836] text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                {lang === 'id'
                  ? `Disimpan ${AI_THREAD_RETENTION_DAYS} hari sebelum dihapus permanen.`
                  : `Kept for ${AI_THREAD_RETENTION_DAYS} days before automatic purge.`}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {onOpenRecycleBin && (
                  <button
                    type="button"
                    data-testid="ai-open-unified-recycle-bin-btn"
                    onClick={() => {
                      onClose();
                      onOpenRecycleBin();
                    }}
                    className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline font-medium whitespace-nowrap cursor-pointer"
                  >
                    <span>{lang === 'id' ? 'Recycle Bin Terpadu' : 'Unified Bin'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                )}
                {trashedThreads.length > 0 && (
                  confirmEmptyTrash ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        data-testid="ai-empty-trash-confirm-btn"
                        onClick={handleEmptyAiTrash}
                        className="px-2 py-0.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold whitespace-nowrap cursor-pointer"
                      >
                        {lang === 'id' ? 'Ya, Kosongkan' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmEmptyTrash(false)}
                        className="px-1.5 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        {lang === 'id' ? 'Batal' : 'Cancel'}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="ai-empty-trash-btn"
                      onClick={() => setConfirmEmptyTrash(true)}
                      className="text-rose-600 dark:text-rose-400 hover:underline font-medium whitespace-nowrap cursor-pointer"
                    >
                      {lang === 'id' ? 'Kosongkan' : 'Empty'}
                    </button>
                  )
                )}
              </div>
            </div>
          )}

          {filteredThreads.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              {historyTab === 'trash' ? (
                <Trash2 className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
              ) : (
                <MessageSquare className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
              )}
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {historySearch.trim()
                  ? lang === 'id'
                    ? 'Tidak ada percakapan yang cocok dengan pencarian.'
                    : 'No matching conversations found.'
                  : historyTab === 'trash'
                  ? lang === 'id'
                    ? 'Sampah percakapan AI kosong. Percakapan yang dihapus akan tersimpan di sini selama 14 hari.'
                    : 'AI conversation trash is empty. Deleted conversations stay here for 14 days.'
                  : lang === 'id'
                  ? 'Belum ada riwayat percakapan tersimpan. Mulai obrolan pertama Anda.'
                  : 'No saved conversations yet. Start your first AI chat.'}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {filteredThreads.map((thread) => {
                const isSelected = historyTab === 'active' && thread.id === activeThreadId;
                const isRenaming = historyTab === 'active' && renamingThreadId === thread.id;
                const isTrashed = historyTab === 'trash';
                const daysLeft = isTrashed ? getAiThreadRecycleBinDaysRemaining(thread) : 0;

                return (
                  <div
                    key={thread.id}
                    data-testid={
                      isTrashed
                        ? `ai-trashed-thread-row-${thread.id}`
                        : `ai-thread-row-${thread.id}`
                    }
                    className={`rounded-xl border transition-colors ${
                      isSelected
                        ? 'bg-indigo-50/70 dark:bg-indigo-500/10 border-indigo-300 dark:border-indigo-500/40'
                        : 'bg-white dark:bg-[#131722] border-slate-200 dark:border-[#232836] hover:border-slate-300 dark:hover:border-[#323A4E]'
                    }`}
                  >
                    <div className="p-2.5 flex items-start justify-between gap-2">
                      {isRenaming ? (
                        <form
                          className="flex-1 flex items-center gap-1.5"
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleCommitRename(thread.id);
                          }}
                        >
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setRenamingThreadId(null);
                            }}
                            aria-label={lang === 'id' ? 'Judul baru percakapan' : 'New conversation title'}
                            className="flex-1 px-2 py-1 rounded-md bg-white dark:bg-[#0B0E14] border border-indigo-400 text-xs text-slate-900 dark:text-white focus:outline-none"
                          />
                          <button
                            type="submit"
                            aria-label={lang === 'id' ? 'Simpan judul' : 'Save title'}
                            className="p-1 rounded-md bg-indigo-600 text-white cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : isTrashed ? (
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                              {thread.title}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                            <span>{thread.messages.length} {lang === 'id' ? 'pesan' : 'msgs'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{resolveAuthorizedAiModel(thread.modelId).shortLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-sans font-medium">
                              <Clock className="w-3 h-3" />
                              {lang === 'id' ? `Sisa ${daysLeft} hari` : `${daysLeft}d left`}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSelectThread(thread)}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            {thread.pinned && (
                              <Pin className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            )}
                            <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                              {thread.title}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-x-1.5 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                            <span>{thread.messages.length} {lang === 'id' ? 'pesan' : 'msgs'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{resolveAuthorizedAiModel(thread.modelId).shortLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatShortTime(thread.updatedAt, lang)}</span>
                          </div>
                        </button>
                      )}

                      {!isRenaming && (
                        isTrashed ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleRestoreThread(thread.id)}
                              aria-label={`Pulihkan "${thread.title}"`}
                              title={lang === 'id' ? 'Pulihkan percakapan' : 'Restore conversation'}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-[11px] font-medium whitespace-nowrap cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{lang === 'id' ? 'Pulihkan' : 'Restore'}</span>
                            </button>
                            {confirmPurgeThreadId === thread.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handlePermanentDeleteThread(thread.id)}
                                  className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                                >
                                  {lang === 'id' ? 'Hapus' : 'Purge'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmPurgeThreadId(null)}
                                  className="px-1.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer"
                                >
                                  {lang === 'id' ? 'Batal' : 'No'}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmPurgeThreadId(thread.id)}
                                aria-label={`Hapus permanen "${thread.title}"`}
                                title={lang === 'id' ? 'Hapus permanen' : 'Delete permanently'}
                                className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleTogglePinThread(thread)}
                              aria-label={
                                thread.pinned
                                  ? `Lepas sematan "${thread.title}"`
                                  : `Sematkan "${thread.title}"`
                              }
                              title={thread.pinned ? (lang === 'id' ? 'Lepas sematan' : 'Unpin') : (lang === 'id' ? 'Sematkan' : 'Pin')}
                              className="p-1.5 rounded-md text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-[#1C212E] cursor-pointer"
                            >
                              {thread.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingThreadId(thread.id);
                                setRenameDraft(thread.title);
                              }}
                              aria-label={`Ganti judul "${thread.title}"`}
                              title={lang === 'id' ? 'Ganti judul' : 'Rename'}
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C212E] cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteThread(thread.id)}
                              aria-label={`Pindahkan "${thread.title}" ke Recycle Bin`}
                              title={lang === 'id' ? 'Pindahkan ke Recycle Bin' : 'Move to Recycle Bin'}
                              className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Active Conversation Stream */
        <div
          ref={messagesContainerRef}
          data-testid="ai-messages-list"
          onMouseUp={syncSelectionQuotePopup}
          onKeyUp={syncSelectionQuotePopup}
          className="relative flex-1 overflow-y-auto px-3.5 py-3.5 space-y-4"
        >
          {/* Floating ChatGPT/Gemini-style Quote Selected Text Button */}
          {selectionQuotePopup && (
            <div
              data-testid="ai-quote-selection-popover"
              style={{
                left: `${selectionQuotePopup.left}px`,
                top: `${selectionQuotePopup.top}px`,
              }}
              className="absolute z-30 pointer-events-auto"
            >
              <button
                type="button"
                data-testid="ai-quote-selection-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleApplySelectedQuote}
                aria-label={lang === 'id' ? 'Kutip teks terpilih' : 'Quote selected text'}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-xs font-medium shadow-lg border border-slate-700/80 dark:border-indigo-400/40 whitespace-nowrap cursor-pointer transition-colors"
              >
                <Quote className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'id' ? 'Kutip pilihan' : 'Quote selection'}</span>
              </button>
            </div>
          )}

          {/* Active Thread Title Bar (if in an existing thread) */}
          {activeThread && currentMessages.length > 0 && (
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-[#1D2230]">
              <div className="flex items-center gap-1.5 min-w-0">
                {activeThread.pinned && (
                  <Pin className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
                )}
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                  {activeThread.title}
                </span>
              </div>
              <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                {currentMessages.length} {lang === 'id' ? 'pesan' : 'msgs'}
              </span>
            </div>
          )}

          {/* Empty State with Context-Aware Quick Actions */}
          {currentMessages.length === 0 && !loading && (
            <div className="space-y-3.5 pt-1">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {contextScope === 'active_doc' && activeDoc && !activeDocIsExcluded
                    ? lang === 'id'
                      ? `Bantu olah "${activeDoc.title}"`
                      : `Work on "${activeDoc.title}"`
                    : lang === 'id'
                    ? 'Tanya, sintesis, atau buat berkas baru dengan AI'
                    : 'Ask, synthesize, or draft new files with AI'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {lang === 'id'
                    ? 'Ketik @ atau tekan + Berkas untuk menautkan dokumen spesifik, atau blok sebagian teks pada pesan untuk mengutip teks terpilih.'
                    : 'Type @ or click + File to attach specific documents, or highlight any text inside a message to quote only your selection.'}
                </p>
              </div>

              <div className="space-y-1.5">
                {quickPrompts.map((qp) => (
                  <button
                    key={qp.label}
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      if (qp.mode && qp.mode !== reasoningMode) {
                        handleModeChange(qp.mode);
                      }
                      void runAnalysis(qp.prompt, { overrideMode: qp.mode });
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-xl border border-slate-200 dark:border-[#232836] bg-slate-50/70 dark:bg-[#0D1018] hover:border-indigo-500/70 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {qp.label}
                  </button>
                ))}
              </div>

              {excludedEncryptedCount > 0 && (
                <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1018] border border-slate-200/80 dark:border-[#232836] text-[11px] text-slate-500 dark:text-slate-400">
                  <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    {lang === 'id'
                      ? `${excludedEncryptedCount} berkas terenkripsi AES-256 pada Komunikasi & Tim (VZ Chat, VZ Groups, VZ Contacts) tidak dibaca atau diindeks oleh AI.`
                      : `${excludedEncryptedCount} AES-256 encrypted Komunikasi & Tim files (VZ Chat, VZ Groups, VZ Contacts) are excluded from AI reading and indexing.`}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Conversation Messages */}
          {currentMessages.map((msg, msgIndex) => {
            const isUser = msg.role === 'user';
            const isLatestAssistant =
              !isUser && msgIndex === currentMessages.length - 1;
            const traceOpen = Boolean(expandedTraces[msg.id]);
            const executedModel = msg.model ? resolveAuthorizedAiModel(msg.model) : null;

            if (isUser) {
              return (
                <div key={msg.id} className="flex flex-col items-end gap-1">
                  <div className="max-w-[90%] rounded-2xl rounded-tr-sm px-3.5 py-2.5 bg-indigo-600 text-white text-xs sm:text-[13px] leading-relaxed space-y-2 shadow-sm">
                    {msg.quotedMessage && (
                      <div className="pl-2.5 border-l-2 border-indigo-200/80 text-[11px] text-indigo-100/95 space-y-0.5">
                        <div className="inline-flex items-center gap-1 font-medium opacity-90">
                          <CornerDownRight className="w-3 h-3" />
                          <span>
                            {msg.quotedMessage.isPartialSelection
                              ? lang === 'id'
                                ? `Teks terpilih · ${msg.quotedMessage.role === 'assistant' ? 'Penalaran AI' : 'Anda'}`
                                : `Selected text · ${msg.quotedMessage.role === 'assistant' ? 'AI Reasoning' : 'You'}`
                              : msg.quotedMessage.role === 'assistant'
                              ? 'Penalaran AI'
                              : lang === 'id'
                              ? 'Anda'
                              : 'You'}
                          </span>
                        </div>
                        <p className="line-clamp-2 opacity-90">{msg.quotedMessage.excerpt}</p>
                      </div>
                    )}

                    {msg.linkedDocs && msg.linkedDocs.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        {msg.linkedDocs.map((ld) => (
                          <span
                            key={ld.id}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/15 text-[11px] font-medium text-white"
                          >
                            <FileText className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[180px]">@{ld.title}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    <p
                      data-ai-quote-msg-id={msg.id}
                      data-ai-quote-msg-role="user"
                      data-ai-quote-msg-created={msg.createdAt}
                      className="whitespace-pre-wrap break-words select-text"
                    >
                      {msg.content}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 pr-1 text-[11px] text-slate-400">
                    <span className="font-mono tabular-nums">{formatShortTime(msg.createdAt, lang)}</span>
                    <button
                      type="button"
                      onClick={() => handleQuoteMessage(msg)}
                      className="inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                    >
                      <Quote className="w-3 h-3" />
                      <span>{lang === 'id' ? 'Kutip' : 'Quote'}</span>
                    </button>
                  </div>
                </div>
              );
            }

            // Assistant Message Bubble
            return (
              <div key={msg.id} className="space-y-2" data-testid="ai-result-container">
                {/* Collapsible Chain-of-Thought Trace */}
                {msg.reasoningTrace && (
                  <div className="rounded-xl border border-slate-200 dark:border-[#232836] bg-slate-50/80 dark:bg-[#0D1018] overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={traceOpen}
                      onClick={() =>
                        setExpandedTraces((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                      }
                      className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-[#161B26] cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {traceOpen ? (
                          <ChevronDown className="w-3.5 h-3.5 text-indigo-500" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-indigo-500" />
                        )}
                        <span>
                          {lang === 'id'
                            ? 'Jejak Penalaran (Chain-of-Thought)'
                            : 'Reasoning Trace (Chain-of-Thought)'}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-400">
                        {msg.reasoningTrace.length} ch
                      </span>
                    </button>
                    {traceOpen && (
                      <div className="px-3 pb-3 pt-1 border-t border-slate-200 dark:border-[#232836] text-xs text-slate-600 dark:text-slate-400 whitespace-pre-wrap leading-relaxed max-h-56 overflow-y-auto font-mono">
                        {msg.reasoningTrace}
                      </div>
                    )}
                  </div>
                )}

                {/* Main Markdown Answer (selectable for ChatGPT/Gemini-style selected-text quote) */}
                <div
                  data-ai-quote-msg-id={msg.id}
                  data-ai-quote-msg-role="assistant"
                  data-ai-quote-msg-created={msg.createdAt}
                  className="p-3.5 rounded-2xl rounded-tl-sm bg-slate-50/80 dark:bg-[#0D1018] border border-slate-200 dark:border-[#232836] select-text"
                >
                  <MarkdownRenderer markdown={msg.content} compact />
                </div>

                {/* Unboxed Monospace Metadata Line (Zero-Pill Discipline) */}
                <div className="space-y-1 px-0.5">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                    <span>{executedModel?.shortLabel || msg.model || 'Workers AI'}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {msg.cached
                        ? lang === 'id'
                          ? 'Cache cepat'
                          : 'Cached'
                        : lang === 'id'
                        ? 'Langsung'
                        : 'Live'}
                    </span>
                    {typeof msg.latencyMs === 'number' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{msg.latencyMs}ms</span>
                      </>
                    )}
                    {msg.memoryStats && msg.memoryStats.totalConsidered > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {lang === 'id'
                            ? `Memori ${msg.memoryStats.totalConsidered}/${AI_MEMORY_MAX_MESSAGES}`
                            : `Mem ${msg.memoryStats.totalConsidered}/${AI_MEMORY_MAX_MESSAGES}`}
                        </span>
                      </>
                    )}
                  </div>
                  {msg.fallbackUsed && msg.fallbackReason && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-400 leading-snug">
                      {msg.fallbackReason}
                    </p>
                  )}
                </div>

                {/* Action Bar: Quote + Copy + Refresh(Bypass KV) + Smart Apply + Create New File */}
                <div className="flex flex-wrap items-center gap-1.5 relative">
                  <button
                    type="button"
                    data-testid={`ai-quote-msg-${msgIndex}`}
                    onClick={() => handleQuoteMessage(msg)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-[#232836] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C212E] cursor-pointer whitespace-nowrap"
                  >
                    <Quote className="w-3 h-3" />
                    <span>{lang === 'id' ? 'Balas Kutipan' : 'Quote Reply'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopyMessage(msg)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-[#232836] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C212E] cursor-pointer whitespace-nowrap"
                  >
                    {copiedMsgId === msg.id ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedMsgId === msg.id ? t.copied : t.copyResult}</span>
                  </button>

                  {isLatestAssistant && (
                    <button
                      type="button"
                      disabled={loading}
                      data-testid="ai-bypass-cache-btn"
                      onClick={handleBypassCacheRegenerate}
                      title={
                        lang === 'id'
                          ? 'Penalaran ulang segar tanpa cache'
                          : 'Regenerate fresh without cache'
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-[#232836] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C212E] cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>{lang === 'id' ? 'Segarkan' : 'Retry'}</span>
                    </button>
                  )}

                  {onCreateDocumentFromAi && (
                    <div className="relative">
                      <button
                        type="button"
                        data-testid={`ai-create-file-btn-${msgIndex}`}
                        aria-expanded={createFileMenuMsgId === msg.id}
                        disabled={Boolean(creatingFileType)}
                        onClick={() =>
                          setCreateFileMenuMsgId((cur) => (cur === msg.id ? null : msg.id))
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50/70 dark:bg-indigo-500/10 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/80 dark:hover:bg-indigo-500/20 cursor-pointer whitespace-nowrap"
                      >
                        <FilePlus2 className="w-3 h-3" />
                        <span>{lang === 'id' ? 'Buat Berkas Baru' : 'New File'}</span>
                        <ChevronDown className="w-3 h-3" />
                      </button>

                      {createFileMenuMsgId === msg.id && (
                        <div className="absolute left-0 bottom-full mb-1.5 w-48 rounded-xl bg-white dark:bg-[#161B26] border border-slate-200 dark:border-[#2A3142] shadow-xl py-1 z-20">
                          <div className="px-2.5 py-1 text-[10px] font-medium text-slate-400 border-b border-slate-100 dark:border-[#232836]">
                            {lang === 'id' ? 'Simpan jawaban sebagai...' : 'Create new file as...'}
                          </div>
                          {AI_CREATABLE_DOC_TYPES.map((dt) => (
                            <button
                              key={dt}
                              type="button"
                              onClick={() => void handleCreateNewFileFromMessage(msg, dt)}
                              className="w-full px-2.5 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <span>{DESK_COPY[lang].docTypes[dt]?.label || dt}</span>
                              <Plus className="w-3 h-3 text-indigo-500" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {activeDoc && !activeDocIsExcluded && smartApplyMeta && (
                    <button
                      type="button"
                      data-testid="ai-smart-apply-btn"
                      onClick={() => handleSmartApplyMessage(msg)}
                      title={smartApplyMeta.description}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-medium cursor-pointer whitespace-nowrap ml-auto"
                    >
                      {appliedMsgId === msg.id ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <ArrowDownToLine className="w-3 h-3" />
                      )}
                      <span>
                        {appliedMsgId === msg.id
                          ? lang === 'id'
                            ? 'Diterapkan'
                            : 'Applied'
                          : smartApplyMeta.label}
                      </span>
                    </button>
                  )}
                </div>

                {/* Clickable Referenced Workspace Documents */}
                {msg.citedDocs && msg.citedDocs.length > 0 && (
                  <div className="pt-1.5 space-y-1">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {lang === 'id' ? 'Rujukan konteks:' : 'Context sources:'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {msg.citedDocs.slice(0, 5).map((refDoc) => {
                        const matchedFullDoc = documents.find((d) => d.id === refDoc.id);
                        return (
                          <button
                            key={refDoc.id}
                            type="button"
                            disabled={!matchedFullDoc || !onOpenDocument || refDoc.isActive}
                            onClick={() => matchedFullDoc && onOpenDocument?.(matchedFullDoc)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-[#252B3B] bg-white dark:bg-[#131722] text-[11px] text-slate-700 dark:text-slate-300 hover:border-indigo-400 disabled:opacity-70 cursor-pointer disabled:cursor-default max-w-full"
                          >
                            <FileText className="w-3 h-3 text-indigo-500 shrink-0" />
                            <span className="truncate max-w-[160px]">{refDoc.title}</span>
                            {matchedFullDoc && onOpenDocument && !refDoc.isActive && (
                              <ExternalLink className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* Loading Bubble */}
          {loading && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#161B26] border border-slate-200 dark:border-[#232836] flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600 dark:text-indigo-400 shrink-0" />
              <div className="min-w-0">
                <div className="font-medium text-slate-800 dark:text-slate-100">
                  {lang === 'id'
                    ? `Menalar dengan ${activeModelSpec.shortLabel}...`
                    : `Reasoning with ${activeModelSpec.shortLabel}...`}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {contextScope === 'workspace'
                    ? lang === 'id'
                      ? `Memindai ${indexableDocCount} berkas non-terenkripsi · Memori 16 pesan`
                      : `Scanning ${indexableDocCount} non-encrypted files · 16-Msg Memory`
                    : t.thinking}
                </div>
              </div>
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
              {error}
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      )}

      {/* Composer Footer (Gemini in Google Docs Style: Quoted Banner + @Linked Chips + File Picker + Input) */}
      {!historyOpen && (
        <div className="border-t border-slate-200 dark:border-[#232836] bg-white dark:bg-[#11151E] p-3 space-y-2 shrink-0 relative">
          {/* @ / + Berkas Workspace Document Picker Popover */}
          {docPickerOpen && (
            <div
              data-testid="ai-doc-picker-popover"
              className="absolute left-3 right-3 bottom-full mb-2 rounded-xl bg-white dark:bg-[#151A25] border border-slate-200 dark:border-[#2A3142] shadow-2xl overflow-hidden z-30"
            >
              <div className="px-3 py-2 border-b border-slate-100 dark:border-[#232836] flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {lang === 'id' ? 'Tautkan Dokumen Ruang Kerja (@)' : 'Link Workspace Document (@)'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDocPickerOpen(false);
                    setDocPickerQuery('');
                  }}
                  aria-label={lang === 'id' ? 'Tutup pemilih dokumen' : 'Close document picker'}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {docPickerSource === 'button' && (
                <div className="p-2 border-b border-slate-100 dark:border-[#232836]">
                  <input
                    type="text"
                    autoFocus
                    data-testid="ai-doc-picker-search"
                    value={docPickerQuery}
                    onChange={(e) => setDocPickerQuery(e.target.value)}
                    placeholder={lang === 'id' ? 'Cari judul berkas non-terenkripsi...' : 'Search non-encrypted files...'}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0D1018] border border-slate-200 dark:border-[#252B3B] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />
                </div>
              )}

              <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1F2534]">
                {linkableDocs.length === 0 ? (
                  <div className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'id'
                      ? 'Tidak ada berkas non-terenkripsi yang cocok.'
                      : 'No matching non-encrypted files.'}
                  </div>
                ) : (
                  linkableDocs.map((doc) => {
                    const checked = linkedDocIds.includes(doc.id);
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        data-testid={`ai-link-doc-option-${doc.id}`}
                        onClick={() => handleToggleLinkedDoc(doc)}
                        className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                          checked
                            ? 'bg-indigo-50/80 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                            : 'hover:bg-slate-50 dark:hover:bg-[#1C2230] text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-medium truncate">{doc.title}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {DESK_COPY[lang].docTypes[doc.type]?.label || doc.type} · {doc.folder}
                          </div>
                        </div>
                        {checked ? (
                          <Check className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        ) : (
                          <Plus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              {/* Mandatory AES-256 Komunikasi & Tim Privacy Notice */}
              <div
                data-testid="ai-doc-picker-privacy-note"
                className="px-3 py-2 bg-slate-50 dark:bg-[#0D1018] border-t border-slate-200/80 dark:border-[#232836] flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400"
              >
                <Lock className="w-3 h-3 shrink-0 mt-0.5 text-slate-400" />
                <span>
                  {lang === 'id'
                    ? 'Dokumen terenkripsi AES-256 pada Komunikasi & Tim (VZ Chat, VZ Groups, VZ Contacts) tidak ditampilkan & tidak dapat dibaca AI.'
                    : 'AES-256 encrypted Komunikasi & Tim files (VZ Chat, VZ Groups, VZ Contacts) are hidden and cannot be read by AI.'}
                </span>
              </div>
            </div>
          )}

          {/* Active Quoted Reply Banner */}
          {quotedReply && (
            <div
              data-testid="ai-quoted-reply-banner"
              className="px-2.5 py-1.5 rounded-lg bg-indigo-50/80 dark:bg-indigo-500/10 border-l-2 border-indigo-500 flex items-start justify-between gap-2 text-[11px]"
            >
              <div className="min-w-0">
                <div className="font-medium text-indigo-700 dark:text-indigo-300">
                  {quotedReply.isPartialSelection
                    ? lang === 'id'
                      ? `Membalas kutipan teks terpilih · ${quotedReply.role === 'assistant' ? 'Penalaran AI' : 'Anda'}`
                      : `Replying to selected text · ${quotedReply.role === 'assistant' ? 'AI Reasoning' : 'your message'}`
                    : lang === 'id'
                    ? `Membalas kutipan ${quotedReply.role === 'assistant' ? 'Penalaran AI' : 'Anda'}`
                    : `Replying to ${quotedReply.role === 'assistant' ? 'AI Reasoning' : 'your message'}`}
                </div>
                <p className="text-slate-600 dark:text-slate-300 line-clamp-2">&ldquo;{quotedReply.excerpt}&rdquo;</p>
              </div>
              <button
                type="button"
                onClick={() => setQuotedReply(null)}
                aria-label={lang === 'id' ? 'Batalkan balasan kutipan' : 'Dismiss quoted reply'}
                className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Attached @Linked Document Chips */}
          {attachedDocRefs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5" data-testid="ai-linked-docs-chips">
              {attachedDocRefs.map((ref) => (
                <span
                  key={ref.id}
                  className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/35 text-[11px] font-medium text-indigo-700 dark:text-indigo-300"
                >
                  <FileText className="w-3 h-3 shrink-0" />
                  <span className="truncate max-w-[150px]">@{ref.title}</span>
                  <button
                    type="button"
                    onClick={() => setLinkedDocIds((prev) => prev.filter((id) => id !== ref.id))}
                    aria-label={`Hapus tautan ${ref.title}`}
                    className="p-0.5 rounded hover:bg-indigo-200/60 dark:hover:bg-indigo-500/30 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Prompt Form */}
          <form onSubmit={handleSubmit} className="space-y-2">
            <textarea
              ref={textareaRef}
              data-testid="ai-prompt-input"
              value={prompt}
              onChange={(e) => handlePromptChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  void runAnalysis(prompt);
                } else if (e.key === 'Escape' && docPickerOpen) {
                  setDocPickerOpen(false);
                }
              }}
              placeholder={
                lang === 'id'
                  ? 'Tanya AI atau ketik @ untuk tautkan berkas... (Ctrl+Enter)'
                  : 'Ask AI or type @ to link a file... (Ctrl+Enter)'
              }
              rows={2}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#252B3B] text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-600/40 resize-none"
            />
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                data-testid="ai-link-doc-btn"
                onClick={() => {
                  setDocPickerSource('button');
                  setDocPickerQuery('');
                  setDocPickerOpen((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  docPickerOpen
                    ? 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-300 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-[#252B3B] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C212E]'
                }`}
              >
                <Paperclip className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? '+ Berkas (@)' : '+ File (@)'}</span>
              </button>

              <button
                type="submit"
                data-testid="ai-submit-btn"
                disabled={loading || !prompt.trim()}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{t.send}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </aside>
  );
}
