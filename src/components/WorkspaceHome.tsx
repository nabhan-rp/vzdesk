import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  AlertTriangle,
  BookMarked,
  BrainCircuit,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  Copy,
  EyeOff,
  FileUp,
  Flag,
  Folder,
  FolderPlus,
  FolderTree,
  Globe,
  HardDrive,
  History,
  Image as ImageIcon,
  LayoutGrid,
  LayoutTemplate,
  Link2,
  List,
  Lock,
  Pencil,
  Plus,
  Search,
  Share2,
  ShieldBan,
  Star,
  Tag,
  Trash2,
  Type,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import { VZ_DESK_SUITE_APPS } from '../data/suiteApps';
import { BUILT_IN_TEMPLATES } from '../data/templatesGallery';
import type {
  AuthUser,
  CitationItem,
  CitationStyle,
  DeskDocType,
  DeskDocument,
  DocProfileMode,
  HostContext,
  Language,
  VzDeskGroupId,
} from '../types/desk';
import {
  DEFAULT_DOC_RICH_SETTINGS,
  formatInTextCitation,
  generateBibliographyMarkdown,
} from '../utils/citationEngine';
import { OFFICE_AUTO_CONVERT_ACCEPT } from '../utils/officeConverter';
import {
  convertFileWithDualMode,
  getSavedConversionMode,
  OFFICE_ONLINE_CONVERT_ACCEPT,
  saveConversionMode,
  type ConversionMode,
} from '../utils/vzConvertBridge';
import { summarizeContactBook, summarizeGroupDirectory } from '../utils/commChannelAccess';
import { isEmailBlocked } from '../utils/safetyPolicy';
import {
  addTagToList,
  collectWorkspaceTagCounts,
  filterDocumentsBySelectedTags,
  removeTagFromList,
  renameTagInList,
  sanitizeDocumentTags,
} from '../utils/ownershipAndTags';
import { evaluateSharePermissionsMatrix } from '../utils/securityPolicy';
import { computeUserStorageSummary, formatBytesHuman } from '../utils/storageMeter';
import { getScopedServiceIdentity } from '../utils/subdomainScope';
import { getScopedVzFilePickerDescriptor } from '../utils/vzFileEcosystem';
import type { AiReasoningMode } from '../utils/aiReasoningEngine';
import { CitationManagerModal } from './CitationManagerModal';
import { DocsProfilePickerModal } from './DocsProfilePickerModal';
import { ServiceIcon } from './ServiceIcon';
import { TemplatesModal } from './TemplatesModal';
import { WorkspaceAssetsFontsPanel } from './WorkspaceAssetsFontsPanel';

interface WorkspaceHomeProps {
  lang: Language;
  mode?: 'all' | 'shared_with_me';
  user?: AuthUser | null;
  hostContext: HostContext;
  documents: DeskDocument[];
  loading: boolean;
  filter: 'all' | 'starred' | DeskDocType;
  searchQuery: string;
  activeCollaborators: Record<string, number>;
  customFolders?: string[];
  onCreateFolder?: (name: string) => void;
  onMoveDocToFolder?: (doc: DeskDocument, folder: string) => void;
  onCopySharedDocument?: (doc: DeskDocument) => void;
  onAddShortcutSharedDocument?: (doc: DeskDocument) => void;
  onFilterChange: (next: 'all' | 'starred' | DeskDocType) => void;
  onSearchChange: (q: string) => void;
  onCreateDocument: (type: DeskDocType, docsProfile?: DocProfileMode) => void;
  onCreateFromTemplate?: (type: DeskDocType, title: string, payload: Partial<DeskDocument>) => void;
  onOpenDocument: (doc: DeskDocument) => void;
  onOpenVersionHistory?: (doc: DeskDocument) => void;
  onOpenShareModal: (doc: DeskDocument) => void;
  onToggleStar: (doc: DeskDocument) => void;
  onUpdateDocumentTags?: (doc: DeskDocument, tags: string[]) => void;
  onDuplicateDocument: (doc: DeskDocument) => void;
  onDeleteDocument: (doc: DeskDocument) => void;
  onOpenVaultDecrypt: () => void;
  onSwitchHost: (hostname: string) => void;
  onOpenRecycleBin?: () => void;
  onImportVzFiles?: (files: FileList | File[]) => void;
  blockedEmailSet?: Set<string>;
  onReportDocument?: (doc: DeskDocument) => void;
  onBlockUser?: (target: { email: string; name?: string }) => void;
  searchInputRef?: RefObject<HTMLInputElement | null>;
  otherAppsSharedCount?: number;
  onOpenHubSharedWithMe?: () => void;
  externalOpenTemplatesNonce?: number;
  externalOpenCitationsNonce?: number;
  externalTriggerOfficeImportNonce?: number;
  onOpenWorkspaceAi?: (opts?: {
    prompt?: string;
    mode?: AiReasoningMode;
    autoRun?: boolean;
  }) => void;
}

const APP_ICON_MAP: Record<DeskDocType, string> = Object.fromEntries(
  VZ_DESK_SUITE_APPS.map((a) => [a.docType, a.iconName])
) as Record<DeskDocType, string>;

const LAUNCH_CATEGORIES: { id: VzDeskGroupId; labelId: string; labelEn: string }[] = [
  { id: 'documents_publishing', labelId: 'Dokumen & Publikasi (6)', labelEn: 'Docs & Publishing (6)' },
  { id: 'visual_3d', labelId: 'Visual & 3D (5)', labelEn: 'Visual & 3D (5)' },
  { id: 'analytics_math', labelId: 'Analitik & Math (3)', labelEn: 'Analytics & Math (3)' },
  { id: 'communication', labelId: 'Komunikasi & Tim (3)', labelEn: 'Comms & People (3)' },
];

export function WorkspaceHome({
  lang,
  mode = 'all',
  user,
  hostContext,
  documents,
  loading,
  filter,
  searchQuery,
  activeCollaborators,
  customFolders = [],
  onCreateFolder,
  onMoveDocToFolder,
  onCopySharedDocument,
  onAddShortcutSharedDocument,
  onFilterChange,
  onSearchChange,
  onCreateDocument,
  onCreateFromTemplate,
  onOpenDocument,
  onOpenVersionHistory,
  onOpenShareModal,
  onToggleStar,
  onUpdateDocumentTags,
  onDuplicateDocument,
  onDeleteDocument,
  onOpenVaultDecrypt,
  onSwitchHost,
  onOpenRecycleBin,
  onImportVzFiles,
  blockedEmailSet,
  onReportDocument,
  onBlockUser,
  searchInputRef,
  otherAppsSharedCount = 0,
  onOpenHubSharedWithMe,
  externalOpenTemplatesNonce = 0,
  externalOpenCitationsNonce = 0,
  externalTriggerOfficeImportNonce = 0,
  onOpenWorkspaceAi,
}: WorkspaceHomeProps) {
  const t = DESK_COPY[lang];
  const vzPickerDesc = getScopedVzFilePickerDescriptor(hostContext, lang);
  const [launchCategory, setLaunchCategory] = useState<VzDeskGroupId>('documents_publishing');
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [citationModalOpen, setCitationModalOpen] = useState(false);
  const [docsProfileModalOpen, setDocsProfileModalOpen] = useState(false);
  const [fileManagerTab, setFileManagerTab] = useState<'documents' | 'assets' | 'fonts'>('documents');
  const [citationStyle, setCitationStyle] = useState<CitationStyle>('apa7');
  const [citationItems, setCitationItems] = useState<CitationItem[]>(
    DEFAULT_DOC_RICH_SETTINGS.citations.items
  );
  const [convertingOffice, setConvertingOffice] = useState(false);
  const [convertMode, setConvertMode] = useState<ConversionMode>(() => getSavedConversionMode());
  const [convertOcrEnabled, setConvertOcrEnabled] = useState(false);
  const [conversionProgress, setConversionProgress] = useState<{
    percent: number;
    message: string;
  } | null>(null);
  const [conversionFeedback, setConversionFeedback] = useState<{
    ok: boolean;
    message: string;
    suggestOnlineFile?: File | null;
  } | null>(null);
  const officeFileInputRef = useRef<HTMLInputElement | null>(null);
  const vzEcosystemInputRef = useRef<HTMLInputElement | null>(null);

  // View mode (List vs Folder Tree) + Custom Folder creation + Delete confirmation modal
  const [viewMode, setViewMode] = useState<'list' | 'tree'>('list');
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [pendingDeleteDoc, setPendingDeleteDoc] = useState<DeskDocument | null>(null);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [editingTagsDocId, setEditingTagsDocId] = useState<string | null>(null);
  const [tagDraftInput, setTagDraftInput] = useState('');
  const [renamingTagTarget, setRenamingTagTarget] = useState<{
    docId: string;
    oldTag: string;
  } | null>(null);
  const [renamingTagDraft, setRenamingTagDraft] = useState('');
  const [appsDropdownOpen, setAppsDropdownOpen] = useState(false);
  const appsDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!appsDropdownOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (appsDropdownRef.current && !appsDropdownRef.current.contains(event.target as Node)) {
        setAppsDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAppsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [appsDropdownOpen]);

  const handleRequestCreateDoc = (type: DeskDocType) => {
    if (type === 'docs') {
      setDocsProfileModalOpen(true);
      return;
    }
    if (type === 'chat') {
      onFilterChange('chat');
      return;
    }
    onCreateDocument(type);
  };

  const isDedicatedApp = hostContext.mode === 'app' && Boolean(hostContext.appType);
  const dedicatedType = hostContext.appType;
  const dedicatedMeta = dedicatedType ? t.docTypes[dedicatedType] : null;
  const dedicatedAppSpec = dedicatedType
    ? VZ_DESK_SUITE_APPS.find((a) => a.docType === dedicatedType)
    : null;
  const scopedIdentity = useMemo(
    () => getScopedServiceIdentity(hostContext, lang),
    [hostContext, lang]
  );

  useEffect(() => {
    if (externalOpenTemplatesNonce > 0) setTemplatesModalOpen(true);
  }, [externalOpenTemplatesNonce]);

  useEffect(() => {
    if (externalOpenCitationsNonce > 0) setCitationModalOpen(true);
  }, [externalOpenCitationsNonce]);

  useEffect(() => {
    if (externalTriggerOfficeImportNonce > 0) {
      officeFileInputRef.current?.click();
    }
  }, [externalTriggerOfficeImportNonce]);

  useEffect(() => {
    if (isDedicatedApp && fileManagerTab !== 'documents') {
      setFileManagerTab('documents');
    }
  }, [isDedicatedApp, fileManagerTab]);

  const effectiveFilter = isDedicatedApp && filter === 'all' && dedicatedType ? dedicatedType : filter;

  const storageSummary = useMemo(
    () => computeUserStorageSummary(documents, user),
    [documents, user]
  );

  const userEmailLower = (user?.email || '').trim().toLowerCase();

  const workspaceTagCounts = useMemo(
    () => collectWorkspaceTagCounts(documents),
    [documents]
  );

  // Auto-prune active tag filters if a tag is deleted or renamed from all documents
  useEffect(() => {
    setSelectedTags((prev) => {
      if (prev.length === 0) return prev;
      const available = new Set(workspaceTagCounts.map((item) => item.tag.toLowerCase()));
      const next = prev.filter((t) => available.has(t.toLowerCase()));
      return next.length === prev.length ? prev : next;
    });
  }, [workspaceTagCounts]);

  const toggleSelectedTag = (tag: string) => {
    const key = tag.trim().toLowerCase();
    setSelectedTags((prev) =>
      prev.some((t) => t.toLowerCase() === key)
        ? prev.filter((t) => t.toLowerCase() !== key)
        : [...prev, tag]
    );
  };

  const handleAddTagsToDoc = (doc: DeskDocument) => {
    if (!onUpdateDocumentTags || !tagDraftInput.trim()) return;
    const nextTags = addTagToList(doc.tags, tagDraftInput);
    onUpdateDocumentTags(doc, nextTags);
    setTagDraftInput('');
  };

  const handleConfirmRenameTag = (doc: DeskDocument, oldTag: string) => {
    if (!onUpdateDocumentTags) return;
    const trimmed = renamingTagDraft.trim();
    if (!trimmed) {
      setRenamingTagTarget(null);
      setRenamingTagDraft('');
      return;
    }
    const nextTags = renameTagInList(doc.tags, oldTag, trimmed);
    onUpdateDocumentTags(doc, nextTags);
    setRenamingTagTarget(null);
    setRenamingTagDraft('');
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const { visibleDocs, hiddenBlockedCount } = useMemo(() => {
    let hiddenCount = 0;
    const filtered = documents.filter((doc) => {
      const ownerEmail = (doc.ownerEmail || '').trim().toLowerCase();
      const isMineDoc = Boolean(userEmailLower) && ownerEmail === userEmailLower;
      if (!isMineDoc && blockedEmailSet && blockedEmailSet.size > 0 && isEmailBlocked(ownerEmail, blockedEmailSet)) {
        hiddenCount += 1;
        return false;
      }
      if (mode === 'shared_with_me') {
        if (!ownerEmail || ownerEmail === userEmailLower) return false;
      }
      if (effectiveFilter === 'starred' && !doc.starred) return false;
      if (
        effectiveFilter !== 'all' &&
        effectiveFilter !== 'starred' &&
        doc.type !== effectiveFilter
      ) {
        return false;
      }
      if (!normalizedQuery) return true;
      const hay = `${doc.title} ${doc.folder} ${doc.type} ${t.docTypes[doc.type].domain} ${
        doc.sharing.publish?.slug ?? ''
      } ${(doc.tags || []).join(' ')}`.toLowerCase();
      return hay.includes(normalizedQuery);
    });
    const tagFiltered = filterDocumentsBySelectedTags(filtered, selectedTags);
    return { visibleDocs: tagFiltered, hiddenBlockedCount: hiddenCount };
  }, [documents, mode, userEmailLower, blockedEmailSet, effectiveFilter, normalizedQuery, t.docTypes, selectedTags]);

  const allFolderNames = useMemo(() => {
    const set = new Set<string>(customFolders);
    for (const d of visibleDocs) {
      set.add((d.folder || 'Umum').trim() || 'Umum');
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [customFolders, visibleDocs]);

  const groupedByFolder = useMemo(() => {
    const map = new Map<string, DeskDocument[]>();
    for (const f of allFolderNames) {
      map.set(f, []);
    }
    for (const doc of visibleDocs) {
      const folder = (doc.folder || 'Umum').trim() || 'Umum';
      if (!map.has(folder)) map.set(folder, []);
      map.get(folder)!.push(doc);
    }
    return Array.from(map.entries());
  }, [allFolderNames, visibleDocs]);

  const publishedCount = documents.filter((d) => d.sharing.visibility === 'published').length;
  const launchApps = VZ_DESK_SUITE_APPS.filter((a) => a.group === launchCategory);

  const handleSelectConvertMode = (nextMode: ConversionMode) => {
    setConvertMode(nextMode);
    saveConversionMode(nextMode);
  };

  const handleOpenAndConvertOfficeFile = async (file: File, forcedMode?: ConversionMode) => {
    const activeMode = forcedMode || convertMode;
    setConvertingOffice(true);
    setConversionFeedback(null);
    setConversionProgress({
      percent: 10,
      message:
        lang === 'id'
          ? activeMode === 'online'
            ? 'Menyiapkan konversi Online (VZ Convert)...'
            : 'Menyiapkan konversi Offline/Cepat...'
          : activeMode === 'online'
          ? 'Preparing Online conversion (VZ Convert)...'
          : 'Preparing Offline/Fast conversion...',
    });
    try {
      const res = await convertFileWithDualMode(file, {
        mode: activeMode,
        ocrEnabled: activeMode === 'online' && convertOcrEnabled,
        ocrLanguage: lang === 'id' ? 'ind+eng' : 'eng+ind',
        onProgress: (stage) => {
          setConversionProgress({
            percent: stage.percent,
            message: lang === 'id' ? stage.messageId : stage.messageEn,
          });
        },
      });
      if (!res.ok || !res.converted) {
        setConversionFeedback({
          ok: false,
          message:
            (lang === 'id' ? res.errorId : res.errorEn) ||
            (lang === 'id' ? 'Gagal mengonversi berkas.' : 'Failed to convert file.'),
          suggestOnlineFile: res.suggestOnlineMode ? file : null,
        });
        return;
      }
      const converted = res.converted;
      setConversionFeedback({
        ok: true,
        message: converted.conversionSummary[lang],
      });
      if (onCreateFromTemplate) {
        onCreateFromTemplate(converted.targetDocType, converted.title, {
          folder: `Konversi ${converted.sourceFormatLabel}`,
          ...converted.payload,
        });
      }
    } finally {
      setConvertingOffice(false);
      setConversionProgress(null);
    }
  };

  const handleConfirmCreateFolder = () => {
    const clean = newFolderName.trim();
    if (!clean) return;
    onCreateFolder?.(clean);
    setExpandedFolders((prev) => ({ ...prev, [clean]: true }));
    setNewFolderName('');
    setCreatingFolder(false);
    setViewMode('tree');
  };

  const formatUpdated = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const renderAccessCell = (doc: DeskDocument) => {
    const vis = doc.sharing.visibility;
    if (vis === 'published') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
          <Globe className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate max-w-[150px]">
            view.vz.gay/{doc.sharing.publish?.slug || doc.id}
          </span>
        </span>
      );
    }
    if (vis === 'unlisted') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-mono text-amber-700 dark:text-amber-400 whitespace-nowrap">
          <EyeOff className="w-3.5 h-3.5 shrink-0" />
          <span>{t.sharing.badges.unlisted}</span>
        </span>
      );
    }
    if (vis === 'restricted') {
      const emailCount = doc.sharing.allowedEmails.length;
      const groupCount = doc.sharing.allowedGroupIds.length;
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-mono text-blue-700 dark:text-blue-400 whitespace-nowrap">
          <Users className="w-3.5 h-3.5 shrink-0" />
          <span>
            {t.sharing.badges.restricted} ({emailCount + groupCount})
          </span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
        <Lock className="w-3.5 h-3.5 shrink-0" />
        <span>{t.sharing.badges.private}</span>
      </span>
    );
  };

  const renderDocRow = (doc: DeskDocument) => {
    const peers = activeCollaborators[doc.id] || 0;
    const meta = t.docTypes[doc.type];
    const fileStorage = storageSummary.perDocBytes[doc.id];
    const isMine =
      (doc.ownerEmail || '').trim().toLowerCase() === userEmailLower && Boolean(userEmailLower);
    const shareEval = evaluateSharePermissionsMatrix(doc, isMine ? 'owner' : 'viewer');

    return (
      <tr
        key={doc.id}
        className="hover:bg-slate-50/80 dark:hover:bg-[#181C25] transition-colors"
      >
        <td className="py-2.5 pl-3 sm:pl-4 pr-2 min-w-0 max-w-[240px] lg:max-w-[290px]">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onToggleStar(doc)}
              aria-label={`${t.home.starAction} ${doc.title}`}
              className={`p-1 rounded hover:bg-slate-200/60 dark:hover:bg-[#242A37] cursor-pointer shrink-0 ${
                doc.starred
                  ? 'text-amber-500'
                  : 'text-slate-300 dark:text-slate-600 hover:text-amber-500'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${doc.starred ? 'fill-current' : ''}`} />
            </button>
            <div className="w-7 h-7 rounded-md bg-slate-100 dark:bg-[#1C202B] text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
              <ServiceIcon name={APP_ICON_MAP[doc.type]} className="w-3.5 h-3.5" />
            </div>
            <button
              type="button"
              onClick={() => onOpenDocument(doc)}
              className="text-left min-w-0 flex-1 group cursor-pointer focus-visible:outline-none focus-visible:underline"
            >
              <div className="font-medium text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate flex items-center gap-1.5">
                <span className="truncate">{doc.title}</span>
                {doc.isShortcutToDocId && (
                  <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-mono text-[10px] shrink-0">
                    {lang === 'id' ? 'Pintasan' : 'Shortcut'}
                  </span>
                )}
              </div>
              <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                <span className="truncate">{doc.ownerName}</span>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[110px]">{doc.folder || 'Umum'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums shrink-0">v{doc.version}</span>
                {fileStorage && (
                  <>
                    <span aria-hidden="true" className="sm:hidden">
                      ·
                    </span>
                    <span className="sm:hidden font-mono tabular-nums text-blue-600 dark:text-blue-400 shrink-0">
                      {fileStorage.formattedSize}
                    </span>
                  </>
                )}
                {peers > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-mono tabular-nums shrink-0">
                      {peers} live
                    </span>
                  </>
                )}
              </div>
              {doc.type === 'groups' &&
                (() => {
                  const summary = summarizeGroupDirectory(doc, 2);
                  return (
                    <div
                      data-testid={`group-dir-summary-${doc.id}`}
                      className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate"
                    >
                      {summary.groupCount === 0 ? (
                        <span className="text-slate-400 dark:text-slate-500">
                          {lang === 'id'
                            ? 'Direktori kosong · Belum ada grup'
                            : 'Empty directory · No groups yet'}
                        </span>
                      ) : (
                        <>
                          <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400 shrink-0">
                            {summary.groupCount} {lang === 'id' ? 'grup' : 'groups'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums shrink-0">
                            {summary.uniqueMemberCount} {lang === 'id' ? 'anggota' : 'members'}
                          </span>
                          {summary.previewNames.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">
                                {summary.previewNames.join(', ')}
                                {summary.extraGroupCount > 0 ? ` +${summary.extraGroupCount}` : ''}
                              </span>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  );
                })()}
              {doc.type === 'contacts' &&
                (() => {
                  const summary = summarizeContactBook(doc, 2);
                  return (
                    <div
                      data-testid={`contact-book-summary-${doc.id}`}
                      className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate"
                    >
                      {summary.contactCount === 0 ? (
                        <span className="text-slate-400 dark:text-slate-500">
                          {lang === 'id'
                            ? 'Buku alamat kosong · Belum ada kontak'
                            : 'Empty address book · No contacts yet'}
                        </span>
                      ) : (
                        <>
                          <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400 shrink-0">
                            {summary.contactCount} {lang === 'id' ? 'kontak' : 'contacts'}
                          </span>
                          {summary.previewNames.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">
                                {summary.previewNames.join(', ')}
                                {summary.extraContactCount > 0 ? ` +${summary.extraContactCount}` : ''}
                              </span>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  );
                })()}
            </button>
          </div>
          {(() => {
            const docTags = sanitizeDocumentTags(doc.tags);
            const isEditingTags = editingTagsDocId === doc.id;
            if (docTags.length === 0 && !isEditingTags && !onUpdateDocumentTags) return null;
            return (
              <div className="mt-1.5 pl-9 flex flex-wrap items-center gap-1.5">
                {docTags.map((tag) => {
                  const isActiveTag = selectedTags.some(
                    (s) => s.toLowerCase() === tag.toLowerCase()
                  );
                  const isRenamingThis =
                    renamingTagTarget?.docId === doc.id &&
                    renamingTagTarget.oldTag.toLowerCase() === tag.toLowerCase();

                  if (isRenamingThis && onUpdateDocumentTags) {
                    return (
                      <div
                        key={tag}
                        className="inline-flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          data-testid={`doc-tag-rename-input-${doc.id}-${tag}`}
                          value={renamingTagDraft}
                          onChange={(e) => setRenamingTagDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleConfirmRenameTag(doc, tag);
                            } else if (e.key === 'Escape') {
                              setRenamingTagTarget(null);
                              setRenamingTagDraft('');
                            }
                          }}
                          aria-label={lang === 'id' ? `Ubah nama tag ${tag}` : `Rename tag ${tag}`}
                          autoFocus
                          className="w-24 px-1.5 py-0.5 text-[11px] rounded border border-blue-500 bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white focus:outline-none"
                        />
                        <button
                          type="button"
                          data-testid={`doc-tag-rename-save-${doc.id}-${tag}`}
                          onClick={() => handleConfirmRenameTag(doc, tag)}
                          aria-label={lang === 'id' ? 'Simpan nama tag' : 'Save tag name'}
                          className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-semibold cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingTagTarget(null);
                            setRenamingTagDraft('');
                          }}
                          aria-label={lang === 'id' ? 'Batal ubah tag' : 'Cancel rename tag'}
                          className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  }

                  return (
                    <span
                      key={tag}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium border ${
                        isActiveTag
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-100 dark:bg-[#1C212C] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-[#2A3040]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSelectedTag(tag)}
                        className="hover:underline cursor-pointer"
                        title={
                          lang === 'id'
                            ? `Filter berdasarkan #${tag}`
                            : `Filter by #${tag}`
                        }
                      >
                        #{tag}
                      </button>
                      {onUpdateDocumentTags && (
                        <>
                          <button
                            type="button"
                            data-testid={`doc-tag-rename-btn-${doc.id}-${tag}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenamingTagTarget({ docId: doc.id, oldTag: tag });
                              setRenamingTagDraft(tag);
                            }}
                            aria-label={lang === 'id' ? `Edit tag ${tag}` : `Edit tag ${tag}`}
                            title={lang === 'id' ? 'Edit tag' : 'Edit tag'}
                            className={`p-0.5 rounded transition-colors cursor-pointer ${
                              isActiveTag
                                ? 'text-blue-100 hover:text-white hover:bg-blue-500/40'
                                : 'text-slate-400 hover:text-blue-600 dark:hover:text-blue-400'
                            }`}
                          >
                            <Pencil className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            data-testid={`doc-tag-delete-btn-${doc.id}-${tag}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateDocumentTags(doc, removeTagFromList(doc.tags, tag));
                            }}
                            aria-label={lang === 'id' ? `Hapus tag ${tag}` : `Delete tag ${tag}`}
                            title={lang === 'id' ? 'Hapus tag' : 'Delete tag'}
                            className={`p-0.5 rounded transition-colors cursor-pointer ${
                              isActiveTag
                                ? 'text-blue-100 hover:text-white hover:bg-rose-500/50'
                                : 'text-slate-400 hover:text-rose-500'
                            }`}
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </>
                      )}
                    </span>
                  );
                })}
                {onUpdateDocumentTags && !isEditingTags && (
                  <button
                    type="button"
                    data-testid={`doc-tag-edit-btn-${doc.id}`}
                    onClick={() => {
                      setEditingTagsDocId(doc.id);
                      setTagDraftInput('');
                    }}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 cursor-pointer"
                  >
                    <Tag className="w-2.5 h-2.5" />
                    <span>+ Tag</span>
                  </button>
                )}
                {onUpdateDocumentTags && isEditingTags && (
                  <div className="inline-flex items-center gap-1 mt-0.5">
                    <input
                      type="text"
                      data-testid={`doc-tag-input-${doc.id}`}
                      value={tagDraftInput}
                      onChange={(e) => setTagDraftInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddTagsToDoc(doc);
                        } else if (e.key === 'Escape') {
                          setEditingTagsDocId(null);
                          setTagDraftInput('');
                        }
                      }}
                      placeholder={lang === 'id' ? 'tag baru...' : 'new tag...'}
                      autoFocus
                      className="w-28 px-1.5 py-0.5 text-[11px] rounded border border-blue-400 dark:border-blue-500 bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      data-testid={`doc-tag-add-confirm-${doc.id}`}
                      onClick={() => handleAddTagsToDoc(doc)}
                      aria-label={lang === 'id' ? 'Tambahkan tag' : 'Add tag'}
                      className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-semibold cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTagsDocId(null);
                        setTagDraftInput('');
                      }}
                      aria-label={lang === 'id' ? 'Tutup input tag' : 'Close tag input'}
                      className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })()}
        </td>
        <td className="py-2.5 px-2.5 hidden sm:table-cell whitespace-nowrap">
          <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
            {meta.label}
          </div>
          <button
            type="button"
            onClick={() => onSwitchHost(meta.domain)}
            className="font-mono text-[11px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            {meta.domain}
          </button>
        </td>
        <td className="py-2.5 px-2.5 hidden md:table-cell whitespace-nowrap">
          <button
            type="button"
            onClick={() => onOpenShareModal(doc)}
            className="hover:underline cursor-pointer"
          >
            {renderAccessCell(doc)}
          </button>
        </td>
        <td className="py-2.5 px-2.5 hidden sm:table-cell text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
          <div>{fileStorage?.formattedSize ?? '1.0 KB'}</div>
          {fileStorage && fileStorage.embeddedMediaCount > 0 && (
            <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
              {fileStorage.embeddedMediaCount} media R2
            </div>
          )}
        </td>
        <td className="py-2.5 px-2.5 hidden lg:table-cell text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
          {formatUpdated(doc.updatedAt)}
        </td>
        <td className="py-2.5 pl-1 sm:pl-2 pr-2.5 sm:pr-3.5 text-right whitespace-nowrap">
          <div className="inline-flex items-center gap-0.5 sm:gap-1">
            <button
              type="button"
              onClick={() => onOpenDocument(doc)}
              className="hidden sm:inline-flex px-2.5 py-1 rounded-md text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 cursor-pointer"
            >
              {t.home.openAction}
            </button>
            {mode === 'shared_with_me' ? (
              <>
                {shareEval.canCopyToPrivate && onCopySharedDocument && (
                  <button
                    type="button"
                    onClick={() => onCopySharedDocument(doc)}
                    title={lang === 'id' ? 'Salin ke Berkas Pribadi' : 'Copy to Private Files'}
                    className="p-1.5 rounded-md text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/10 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                )}
                {shareEval.canAddShortcut && onAddShortcutSharedDocument && (
                  <button
                    type="button"
                    onClick={() => onAddShortcutSharedDocument(doc)}
                    title={lang === 'id' ? 'Tambahkan Pintasan' : 'Add Shortcut'}
                    className="p-1.5 rounded-md text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                  </button>
                )}
                {onReportDocument && (
                  <button
                    type="button"
                    data-testid={`report-doc-btn-${doc.id}`}
                    onClick={() => onReportDocument(doc)}
                    aria-label={lang === 'id' ? `Laporkan ${doc.title}` : `Report ${doc.title}`}
                    title={lang === 'id' ? 'Laporkan berkas ini' : 'Report this file'}
                    className="p-1.5 rounded-md text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-500/10 cursor-pointer"
                  >
                    <Flag className="w-3.5 h-3.5" />
                  </button>
                )}
                {onBlockUser &&
                  doc.ownerEmail &&
                  doc.ownerEmail.includes('@') &&
                  doc.ownerEmail.toLowerCase() !== 'published@vz.gay' && (
                    <button
                      type="button"
                      data-testid={`block-owner-btn-${doc.id}`}
                      onClick={() =>
                        onBlockUser({ email: doc.ownerEmail, name: doc.ownerName })
                      }
                      aria-label={
                        lang === 'id'
                          ? `Blokir pemilik ${doc.ownerEmail}`
                          : `Block owner ${doc.ownerEmail}`
                      }
                      title={lang === 'id' ? 'Blokir pemilik berkas' : 'Block file owner'}
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                    >
                      <ShieldBan className="w-3.5 h-3.5" />
                    </button>
                  )}
              </>
            ) : (
              <>
                {onMoveDocToFolder && allFolderNames.length > 1 && (
                  <select
                    aria-label={lang === 'id' ? 'Pindah folder' : 'Move folder'}
                    value={doc.folder || 'Umum'}
                    onChange={(e) => onMoveDocToFolder(doc, e.target.value)}
                    className="hidden 2xl:inline-block max-w-[92px] px-1.5 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-[11px] text-slate-600 dark:text-slate-300"
                  >
                    {allFolderNames.map((fn) => (
                      <option key={fn} value={fn}>
                        {fn}
                      </option>
                    ))}
                  </select>
                )}
                {onOpenVersionHistory && doc.type !== 'chat' && (
                  <button
                    type="button"
                    data-testid={`home-row-history-${doc.id}`}
                    onClick={() => onOpenVersionHistory(doc)}
                    aria-label={`${lang === 'id' ? 'Riwayat versi' : 'Version history'} ${doc.title}`}
                    title={lang === 'id' ? 'Riwayat & Pratinjau Versi' : 'Version History & Preview'}
                    className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenShareModal(doc)}
                  aria-label={`${t.home.shareAction} ${doc.title}`}
                  title={t.home.shareAction}
                  className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDuplicateDocument(doc)}
                  aria-label={`${t.home.duplicateAction} ${doc.title}`}
                  title={t.home.duplicateAction}
                  className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                {!isMine && onReportDocument && (
                  <button
                    type="button"
                    onClick={() => onReportDocument(doc)}
                    aria-label={lang === 'id' ? `Laporkan ${doc.title}` : `Report ${doc.title}`}
                    title={lang === 'id' ? 'Laporkan berkas' : 'Report file'}
                    className="p-1.5 rounded-md text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-500/10 cursor-pointer"
                  >
                    <Flag className="w-3.5 h-3.5" />
                  </button>
                )}
                {!isMine &&
                  onBlockUser &&
                  doc.ownerEmail &&
                  doc.ownerEmail.includes('@') &&
                  doc.ownerEmail.toLowerCase() !== 'published@vz.gay' && (
                    <button
                      type="button"
                      onClick={() =>
                        onBlockUser({ email: doc.ownerEmail, name: doc.ownerName })
                      }
                      aria-label={
                        lang === 'id'
                          ? `Blokir ${doc.ownerEmail}`
                          : `Block ${doc.ownerEmail}`
                      }
                      title={lang === 'id' ? 'Blokir pemilik' : 'Block owner'}
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                    >
                      <ShieldBan className="w-3.5 h-3.5" />
                    </button>
                  )}
                <button
                  type="button"
                  data-testid={`delete-doc-btn-${doc.id}`}
                  onClick={() => setPendingDeleteDoc(doc)}
                  aria-label={`${t.home.deleteAction} ${doc.title}`}
                  title={t.home.deleteAction}
                  className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="w-full max-w-[1200px] mx-auto px-3.5 sm:px-6 pt-5 sm:pt-10 pb-24 lg:pb-10 space-y-6 sm:space-y-8 overflow-x-hidden">
      {/* Header & Summary Metrics */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="max-w-2xl min-w-0">
          <p className="font-mono text-[11px] sm:text-xs text-blue-600 dark:text-blue-400 truncate">
            {mode === 'shared_with_me'
              ? isDedicatedApp && dedicatedMeta
                ? `${dedicatedMeta.domain} · ${dedicatedMeta.label} · Dibagikan ke Saya`
                : 'desk.vz.gay · Kolaborasi & Berkas Dibagikan'
              : isDedicatedApp && dedicatedMeta
              ? `${dedicatedMeta.domain} · Dedicated App Subdomain · vz_${dedicatedType}_db`
              : 'desk.vz.gay · 17 Hybrid Subdomains · cite.vz.gay · anf.vz.gay · view.vz.gay'}
          </p>
          <h1 className="mt-1.5 font-display text-xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
            {mode === 'shared_with_me'
              ? isDedicatedApp && dedicatedMeta
                ? lang === 'id'
                  ? `${dedicatedMeta.label} Dibagikan ke Saya`
                  : `${dedicatedMeta.label} Shared with Me`
                : lang === 'id'
                ? 'Dibagikan kepada Saya'
                : 'Shared with Me'
              : isDedicatedApp && dedicatedMeta
              ? dedicatedMeta.label
              : t.home.title}
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {mode === 'shared_with_me'
              ? isDedicatedApp && dedicatedMeta
                ? lang === 'id'
                  ? `Halaman Dibagikan ke Saya ini hanya menampilkan berkas ${dedicatedMeta.label} yang dibagikan kepada akun SSO Anda.`
                  : `This Shared with Me view only displays ${dedicatedMeta.label} files shared with your SSO account.`
                : lang === 'id'
                ? 'Dokumen dari rekan tim atau grup VZ Groups yang dibagikan kepada akun SSO Anda. Izin unduh, salin, dan pintasan mengikuti matriks pemilik.'
                : 'Documents shared with your SSO account by teammates or VZ Groups. Download, copy, and shortcut actions follow owner permissions.'
              : isDedicatedApp && dedicatedAppSpec
              ? dedicatedAppSpec.description[lang]
              : t.home.subtitle}
          </p>
        </div>

        <div className="grid grid-cols-3 sm:flex items-center gap-3 sm:gap-6 text-xs text-slate-500 dark:text-slate-400 border-t md:border-t-0 pt-3 md:pt-0 border-slate-200 dark:border-[#232732] shrink-0">
          <div>
            <div className="truncate">
              {isDedicatedApp && dedicatedMeta
                ? lang === 'id'
                  ? `Berkas ${dedicatedMeta.short}`
                  : `${dedicatedMeta.short} Files`
                : t.home.statTotalFiles}
            </div>
            <div className="mt-0.5 font-mono text-sm sm:text-base font-semibold text-slate-900 dark:text-white tabular-nums">
              {visibleDocs.length}
            </div>
          </div>
          <div>
            <div className="truncate">
              {lang === 'id' ? 'Penyimpanan Anda' : 'Your Storage'}
            </div>
            <div className="mt-0.5 font-mono text-sm sm:text-base font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {storageSummary.userOwnedFormatted}
            </div>
          </div>
          <div>
            <div className="truncate">{t.home.statEdgeTarget}</div>
            <div className="mt-0.5 font-mono text-sm sm:text-base font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
              {publishedCount} view.vz.gay
            </div>
          </div>
        </div>
      </div>

      {/* Explicit Scoped Shared With Me Disclaimer Banner on Dedicated Subdomains */}
      {mode === 'shared_with_me' && isDedicatedApp && dedicatedMeta && (
        <div
          data-testid="scoped-shared-disclaimer"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-blue-200/80 dark:border-blue-500/30 bg-blue-50/60 dark:bg-blue-950/25 px-4 py-3 text-xs text-blue-900 dark:text-blue-200"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <Users className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                {lang === 'id'
                  ? `Isolasi Subdomain Aktif: Hanya menampilkan file ${dedicatedMeta.label} yang dibagikan`
                  : `Subdomain Isolation Active: Showing shared ${dedicatedMeta.label} files only`}
              </p>
              <p className="text-blue-800/85 dark:text-blue-300/85 leading-relaxed">
                {otherAppsSharedCount > 0
                  ? lang === 'id'
                    ? `Terdapat ${otherAppsSharedCount} berkas bersama dari aplikasi lain yang disembunyikan di subdomain ini. Buka Hub desk.vz.gay untuk melihat semuanya.`
                    : `There are ${otherAppsSharedCount} shared file(s) from other apps hidden on this subdomain. Open the desk.vz.gay Hub to view all of them.`
                  : lang === 'id'
                  ? `Halaman Dibagikan ke Saya ini hanya menampilkan berkas ${dedicatedMeta.label}. Untuk berkas kolaborasi dari aplikasi lain, buka Hub desk.vz.gay.`
                  : `This Shared with Me list only displays ${dedicatedMeta.label} files. Open desk.vz.gay Hub to view shared files from other apps.`}
              </p>
            </div>
          </div>
          {onOpenHubSharedWithMe && (
            <button
              type="button"
              data-testid="open-hub-shared-btn"
              onClick={onOpenHubSharedWithMe}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-blue-200 dark:border-blue-500/40 text-blue-700 dark:text-blue-300 font-semibold hover:bg-blue-50 dark:hover:bg-blue-500/10 shrink-0 cursor-pointer whitespace-nowrap"
            >
              <span>
                {lang === 'id' ? 'Buka Berbagi Hub (desk.vz.gay)' : 'Open Hub Shared (desk.vz.gay)'}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Always-mounted Office Auto-Convert hidden input (also triggered from Dedicated Sidebar Tools) */}
      <input
        ref={officeFileInputRef}
        type="file"
        accept={convertMode === 'online' ? OFFICE_ONLINE_CONVERT_ACCEPT : OFFICE_AUTO_CONVERT_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleOpenAndConvertOfficeFile(file);
          e.target.value = '';
        }}
      />

      {mode === 'all' && (
        <>
          {/* Hub-Only 3-Card Ecosystem Strip (Hidden on Dedicated App Subdomains!) */}
          {!isDedicatedApp && (
          <section
            aria-label={lang === 'id' ? 'Tab Template, Konversi Otomatis & Sitasi' : 'Templates Tab, Auto-Convert & Citations'}
            className="grid grid-cols-1 md:grid-cols-3 gap-3"
          >
            <button
              type="button"
              onClick={() => setTemplatesModalOpen(true)}
              data-testid="open-templates-modal-btn"
              className="group text-left p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:border-blue-500 transition-colors flex items-start justify-between gap-3 cursor-pointer"
            >
              <div className="space-y-1 min-w-0">
                <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-blue-600 dark:text-blue-400 font-semibold">
                  <LayoutTemplate className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'id'
                      ? `Tab Galeri Template (${BUILT_IN_TEMPLATES.length} Template)`
                      : `Templates Gallery Tab (${BUILT_IN_TEMPLATES.length} Templates)`}
                  </span>
                </div>
                <div className="font-display text-sm font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400">
                  {lang === 'id'
                    ? 'Buka Pop-Up Galeri Template (17 Aplikasi)'
                    : 'Open Templates Gallery Pop-Up (17 Apps)'}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                  {lang === 'id'
                    ? 'Skripsi & Sitasi Mendeley, Surat Massal, Faktur Pajak, Jurnal OJS, Mindmap, 3D & Canva.'
                    : 'Academic Thesis, Mail Merge, Tax Invoice, OJS Journal, Mindmap, 3D & Canva.'}
                </p>
              </div>
              <span className="px-2 py-1 rounded-md bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-mono text-[10px] font-semibold shrink-0">
                Pop-Up
              </span>
            </button>

            <div
              data-testid="office-convert-card"
              className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:border-emerald-500 transition-colors flex flex-col justify-between gap-2.5"
            >
              <button
                type="button"
                disabled={convertingOffice}
                onClick={() => officeFileInputRef.current?.click()}
                data-testid="open-office-convert-btn"
                className="text-left flex items-start justify-between gap-3 cursor-pointer disabled:opacity-60"
              >
                <div className="space-y-1 min-w-0">
                  <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                    <FileUp className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {lang === 'id'
                        ? 'Konversi Otomatis Office & Dokumen'
                        : 'Auto-Convert Office & Documents'}
                    </span>
                  </div>
                  <div className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    {convertingOffice
                      ? conversionProgress?.message ||
                        (lang === 'id'
                          ? 'Mengonversi ke Ekosistem VZ Desk...'
                          : 'Converting to VZ Desk Ecosystem...')
                      : convertMode === 'online'
                      ? lang === 'id'
                        ? 'Buka .docx, .doc, .odt, .pdf, .xls, .ppt, .epub'
                        : 'Open .docx, .doc, .odt, .pdf, .xls, .ppt, .epub'
                      : lang === 'id'
                      ? 'Buka .docx, .odt, .xlsx, .ods, .pptx, .odp'
                      : 'Open .docx, .odt, .xlsx, .ods, .pptx, .odp'}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                    {convertMode === 'online'
                      ? lang === 'id'
                        ? 'Terhubung dengan VZ Convert (convert.vz.gay) untuk PDF + OCR, Office lama, eBook & optimasi media awan.'
                        : 'Powered by VZ Convert (convert.vz.gay) for PDF + OCR, legacy Office, eBooks & cloud media optimization.'
                      : lang === 'id'
                      ? 'Cepat & lokal di perangkat (tanpa unggah). Menjaga judul, tabel, tautan, catatan & gambar.'
                      : 'Fast local conversion on your device (zero upload). Preserves headings, tables, links & images.'}
                  </p>
                </div>
                <span className="px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono text-[10px] font-semibold shrink-0">
                  {convertMode === 'online' ? 'Online' : lang === 'id' ? 'Cepat' : 'Fast'}
                </span>
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-[#1E2330]">
                <div
                  role="radiogroup"
                  aria-label={lang === 'id' ? 'Mode Konversi Office' : 'Office Conversion Mode'}
                  className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#1A1F2B] border border-slate-200/80 dark:border-[#2A3040]"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={convertMode === 'offline'}
                    data-testid="convert-mode-offline"
                    disabled={convertingOffice}
                    onClick={() => handleSelectConvertMode('offline')}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      convertMode === 'offline'
                        ? 'bg-white dark:bg-[#252B3B] text-emerald-700 dark:text-emerald-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <Zap className="w-3 h-3" />
                    <span>{lang === 'id' ? 'Offline / Cepat' : 'Offline / Fast'}</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={convertMode === 'online'}
                    data-testid="convert-mode-online"
                    disabled={convertingOffice}
                    onClick={() => handleSelectConvertMode('online')}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      convertMode === 'online'
                        ? 'bg-white dark:bg-[#252B3B] text-blue-700 dark:text-blue-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <Cloud className="w-3 h-3" />
                    <span>{lang === 'id' ? 'Online · VZ Convert' : 'Online · VZ Convert'}</span>
                  </button>
                </div>

                {convertMode === 'online' && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={convertOcrEnabled}
                      onChange={(e) => setConvertOcrEnabled(e.target.checked)}
                      data-testid="convert-ocr-toggle"
                      className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500"
                    />
                    <span>{lang === 'id' ? 'OCR PDF' : 'PDF OCR'}</span>
                  </label>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setCitationModalOpen(true)}
              data-testid="open-citation-manager-btn"
              className="group text-left p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:border-purple-500 transition-colors flex items-start justify-between gap-3 cursor-pointer"
            >
              <div className="space-y-1 min-w-0">
                <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-purple-600 dark:text-purple-400 font-semibold">
                  <BookMarked className="w-3.5 h-3.5" />
                  <span>cite.vz.gay · Mendeley API · Crossref DOI</span>
                </div>
                <div className="font-display text-sm font-bold text-slate-900 dark:text-white group-hover:text-purple-600 dark:group-hover:text-purple-400">
                  {lang === 'id'
                    ? 'Manajer Sitasi VZ Cite & Integrasi Mendeley'
                    : 'VZ Cite Reference Manager & Mendeley Sync'}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                  {lang === 'id'
                    ? 'Alternatif gratis & legal untuk mahasiswa tanpa Office bajakan. Terhubung dengan portal OJS journal.vz.gay (Coming Soon).'
                    : 'Free legal academic reference manager synced with Mendeley & journal.vz.gay (OJS Coming Soon).'}
                </p>
              </div>
              <span className="px-2 py-1 rounded-md bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 font-mono text-[10px] font-semibold shrink-0">
                OJS
              </span>
            </button>
          </section>
          )}

          {conversionFeedback && (
            <div
              role="status"
              data-testid="office-conversion-feedback"
              className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-3 ${
                conversionFeedback.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-200'
              }`}
            >
              <span className="font-medium">{conversionFeedback.message}</span>
              <div className="flex items-center gap-3 shrink-0">
                {conversionFeedback.suggestOnlineFile && (
                  <button
                    type="button"
                    data-testid="retry-convert-online-btn"
                    onClick={() => {
                      const retryFile = conversionFeedback.suggestOnlineFile;
                      if (!retryFile) return;
                      handleSelectConvertMode('online');
                      void handleOpenAndConvertOfficeFile(retryFile, 'online');
                    }}
                    className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-medium cursor-pointer transition-colors inline-flex items-center gap-1"
                  >
                    <Cloud className="w-3 h-3" />
                    <span>
                      {lang === 'id' ? 'Konversi via Mode Online' : 'Convert with Online Mode'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setConversionFeedback(null)}
                  className="underline font-mono cursor-pointer shrink-0"
                >
                  {lang === 'id' ? 'Tutup' : 'Dismiss'}
                </button>
              </div>
            </div>
          )}

          {/* Quick Create Strip */}
          {isDedicatedApp && dedicatedType && dedicatedMeta ? (
            <section className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-10 h-10 rounded-lg ${scopedIdentity.accentBgClass} text-white flex items-center justify-center shrink-0`}>
                  <ServiceIcon name={APP_ICON_MAP[dedicatedType]} className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {dedicatedMeta.label} ({dedicatedMeta.ext})
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'id'
                      ? `Berkas yang dibuat di ${dedicatedMeta.domain} otomatis sinkron dengan desk.vz.gay.`
                      : `Files created on ${dedicatedMeta.domain} stay synced with desk.vz.gay.`}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setTemplatesModalOpen(true)}
                  className="flex-1 sm:flex-initial justify-center px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#2A3040] bg-slate-50 dark:bg-[#191D26] hover:bg-slate-100 dark:hover:bg-[#232836] text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                >
                  <LayoutTemplate className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Galeri Template' : 'Templates'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRequestCreateDoc(dedicatedType)}
                  className={`flex-1 sm:flex-initial justify-center px-4 py-2 rounded-lg ${scopedIdentity.accentBgClass} hover:opacity-95 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-opacity`}
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {lang === 'id'
                      ? `Buat Berkas ${dedicatedMeta.short}`
                      : `New ${dedicatedMeta.short} File`}
                  </span>
                </button>
              </div>
            </section>
          ) : (
            <section aria-label={t.home.quickCreate} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#161A23] overflow-x-auto no-scrollbar max-w-full">
                  {LAUNCH_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setLaunchCategory(cat.id)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        launchCategory === cat.id
                          ? 'bg-white dark:bg-[#242A37] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {lang === 'id' ? cat.labelId : cat.labelEn}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={onOpenVaultDecrypt}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{t.home.importEnc}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
                {launchApps.map((app) => {
                  const meta = t.docTypes[app.docType];
                  return (
                    <div
                      key={app.id}
                      className="group p-3 sm:p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:border-blue-500 dark:hover:border-blue-500/70 transition-colors flex flex-col justify-between gap-2.5 min-w-0"
                    >
                      <button
                        type="button"
                        onClick={() => handleRequestCreateDoc(app.docType)}
                        className="text-left cursor-pointer min-w-0"
                      >
                        <div className="flex items-center justify-between">
                          <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#1C202B] text-slate-700 dark:text-slate-200 group-hover:bg-blue-600 group-hover:text-white transition-colors flex items-center justify-center">
                            <ServiceIcon name={app.iconName} className="w-4 h-4" />
                          </div>
                          <Plus className="w-4 h-4 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors" />
                        </div>
                        <div className="mt-2 font-display text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {meta.label}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {meta.ext}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSwitchHost(app.domain)}
                        className="pt-2 border-t border-slate-100 dark:border-[#1E232D] text-left font-mono text-[10px] text-blue-600 dark:text-blue-400 hover:underline truncate cursor-pointer"
                        title={`Buka mode subdomain ${app.domain}`}
                      >
                        {app.domain}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Per-User & Per-File Storage Summary Meter */}
          <section
            aria-label={lang === 'id' ? 'Keterangan Penyimpanan Pengguna' : 'User Storage Summary'}
            data-testid="user-storage-summary-card"
            className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <HardDrive className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="font-semibold text-slate-900 dark:text-white">
                  {lang === 'id'
                    ? `Penyimpanan Akun Pengguna (${user?.email || 'SSO User'})`
                    : `Per-User Storage Usage (${user?.email || 'SSO User'})`}
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  · {storageSummary.userOwnedDocCount}{' '}
                  {lang === 'id' ? 'berkas milik Anda' : 'owned files'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums">
                <span className="text-slate-900 dark:text-white font-semibold">
                  {storageSummary.userOwnedFormatted} / {storageSummary.quotaFormatted} (
                  {storageSummary.quotaPercent}%)
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {lang === 'id' ? 'Total Ruang Kerja:' : 'Workspace Total:'}{' '}
                  {storageSummary.allVisibleFormatted}
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px]">
                  R2 Next-Gen (AVIF · WebP · JXL ≤450 KB · Input ≤10 MB)
                </span>
              </div>
            </div>

            <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-[#1C202B] overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-all"
                style={{ width: `${Math.max(1.5, Math.min(100, storageSummary.quotaPercent))}%` }}
              />
            </div>
          </section>
        </>
      )}

      {/* Unified File Manager Primary Tabs (Hub Only — Hidden on Dedicated App Subdomains!) */}
      <section aria-label={t.home.recentFiles} className="space-y-4">
        {!isDedicatedApp && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-[#232732] pb-3">
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#161A23] overflow-x-auto no-scrollbar max-w-full">
              <button
                type="button"
                data-testid="file-manager-tab-documents"
                onClick={() => setFileManagerTab('documents')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  fileManagerTab === 'documents'
                    ? 'bg-white dark:bg-[#242A37] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Folder className="w-3.5 h-3.5 text-blue-600" />
                <span>
                  {lang === 'id' ? 'Berkas Dokumen' : 'Document Files'} ({visibleDocs.length})
                </span>
              </button>
              <button
                type="button"
                data-testid="file-manager-tab-assets"
                onClick={() => setFileManagerTab('assets')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  fileManagerTab === 'assets'
                    ? 'bg-white dark:bg-[#242A37] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5 text-emerald-600" />
                <span>{lang === 'id' ? 'Galeri Aset (/assets)' : 'Assets Gallery (/assets)'}</span>
              </button>
              <button
                type="button"
                data-testid="file-manager-tab-fonts"
                onClick={() => setFileManagerTab('fonts')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  fileManagerTab === 'fonts'
                    ? 'bg-white dark:bg-[#242A37] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Type className="w-3.5 h-3.5 text-indigo-600" />
                <span>{lang === 'id' ? 'Koleksi Font (/fonts)' : 'Custom Fonts (/fonts)'}</span>
              </button>
            </div>

            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
              {hiddenBlockedCount > 0
                ? lang === 'id'
                  ? `${hiddenBlockedCount} berkas dari akun diblokir disembunyikan`
                  : `${hiddenBlockedCount} file(s) from blocked accounts hidden`
                : lang === 'id'
                ? 'File Manager Serverless · Deduplikasi SHA-256 · Recycle Bin 14 Hari'
                : 'Serverless File Manager · SHA-256 Deduplication · 14-Day Recycle Bin'}
            </span>
          </div>
        )}

        {fileManagerTab !== 'documents' && !isDedicatedApp ? (
          <WorkspaceAssetsFontsPanel
            lang={lang}
            initialSubTab={fileManagerTab === 'fonts' ? 'fonts' : 'assets'}
            onOpenRecycleBin={onOpenRecycleBin}
          />
        ) : (
          <>
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              {isDedicatedApp && dedicatedType && dedicatedMeta ? (
                <div
                  data-testid="dedicated-app-filter-bar"
                  className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#161A23] w-fit"
                >
                  <button
                    type="button"
                    onClick={() => onFilterChange(dedicatedType)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      effectiveFilter !== 'starred'
                        ? 'bg-white dark:bg-[#242A37] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {lang === 'id' ? `Semua ${dedicatedMeta.label}` : `All ${dedicatedMeta.label}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => onFilterChange('starred')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      effectiveFilter === 'starred'
                        ? 'bg-white dark:bg-[#242A37] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {t.nav.starred}
                  </button>
                </div>
              ) : (() => {
                const PRIMARY_FILTER_TABS = [
                  { id: 'all' as const, label: t.home.filterAll },
                  { id: 'docs' as const, label: t.docTypes.docs.short },
                  { id: 'sheets' as const, label: t.docTypes.sheets.short },
                  { id: 'presentations' as const, label: t.docTypes.presentations.short },
                  { id: 'forms' as const, label: t.docTypes.forms.short },
                ];
                const primaryIds = new Set<string>(PRIMARY_FILTER_TABS.map((tab) => tab.id));
                const activeExtraApp =
                  effectiveFilter !== 'starred' && !primaryIds.has(effectiveFilter)
                    ? VZ_DESK_SUITE_APPS.find((a) => a.docType === effectiveFilter) || null
                    : null;

                return (
                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      data-testid="workspace-primary-filter-tabs"
                      className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#161A23]"
                    >
                      {PRIMARY_FILTER_TABS.map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          data-testid={`filter-tab-${tab.id}`}
                          onClick={() => {
                            onFilterChange(tab.id);
                            setAppsDropdownOpen(false);
                          }}
                          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            effectiveFilter === tab.id
                              ? 'bg-white dark:bg-[#242A37] text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {/* Grouped 17-Apps Filter Dropdown */}
                    <div className="relative" ref={appsDropdownRef}>
                      <button
                        type="button"
                        data-testid="filter-17-apps-dropdown-btn"
                        aria-haspopup="listbox"
                        aria-expanded={appsDropdownOpen}
                        onClick={() => setAppsDropdownOpen((prev) => !prev)}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          activeExtraApp
                            ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                            : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B]'
                        }`}
                      >
                        {activeExtraApp ? (
                          <ServiceIcon
                            name={activeExtraApp.iconName}
                            className="w-3.5 h-3.5 text-white shrink-0"
                          />
                        ) : (
                          <LayoutGrid className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                        )}
                        <span>
                          {activeExtraApp
                            ? t.docTypes[activeExtraApp.docType]?.short || activeExtraApp.name[lang]
                            : lang === 'id'
                            ? '17 Aplikasi'
                            : '17 Apps'}
                        </span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform ${
                            appsDropdownOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {appsDropdownOpen && (
                        <div
                          data-testid="filter-17-apps-dropdown-menu"
                          role="listbox"
                          className="absolute left-0 mt-1.5 w-72 sm:w-80 max-h-[70vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] shadow-lg z-40 p-2 space-y-2"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onFilterChange('all');
                              setAppsDropdownOpen(false);
                            }}
                            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              effectiveFilter === 'all'
                                ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                            }`}
                          >
                            <span>
                              {lang === 'id' ? 'Semua 17 Aplikasi VZ Desk' : 'All 17 VZ Desk Apps'}
                            </span>
                            {effectiveFilter === 'all' && <Check className="w-3.5 h-3.5" />}
                          </button>

                          {LAUNCH_CATEGORIES.map((cat) => {
                            const appsInCat = VZ_DESK_SUITE_APPS.filter((a) => a.group === cat.id);
                            return (
                              <div key={cat.id} className="pt-1 border-t border-slate-100 dark:border-[#1E232D]">
                                <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                                  {lang === 'id' ? cat.labelId : cat.labelEn}
                                </div>
                                <div className="space-y-0.5">
                                  {appsInCat.map((app) => {
                                    const selected = effectiveFilter === app.docType;
                                    return (
                                      <button
                                        key={app.docType}
                                        type="button"
                                        data-testid={`filter-app-option-${app.docType}`}
                                        onClick={() => {
                                          onFilterChange(app.docType);
                                          setAppsDropdownOpen(false);
                                        }}
                                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                                          selected
                                            ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold'
                                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                                        }`}
                                      >
                                        <span className="flex items-center gap-2 min-w-0">
                                          <ServiceIcon
                                            name={app.iconName}
                                            className={`w-3.5 h-3.5 shrink-0 ${
                                              selected
                                                ? 'text-blue-600 dark:text-blue-400'
                                                : 'text-slate-500 dark:text-slate-400'
                                            }`}
                                          />
                                          <span className="truncate">{app.name[lang]}</span>
                                        </span>
                                        <span className="flex items-center gap-1.5 shrink-0">
                                          <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                                            {app.domain.split('.')[0]}
                                          </span>
                                          {selected && <Check className="w-3.5 h-3.5 text-blue-600" />}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

          <div className="flex flex-wrap items-center gap-2">
            {/* List vs Folder Tree Toggle */}
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden">
              <button
                type="button"
                data-testid="view-mode-list-btn"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Daftar' : 'List'}</span>
              </button>
              <button
                type="button"
                data-testid="view-mode-tree-btn"
                onClick={() => setViewMode('tree')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border-l border-slate-200 dark:border-[#232732] cursor-pointer ${
                  viewMode === 'tree'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <FolderTree className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Pohon Folder' : 'Folder Tree'}</span>
              </button>
            </div>

            {onImportVzFiles && (
              <>
                <input
                  ref={vzEcosystemInputRef}
                  type="file"
                  multiple
                  accept={vzPickerDesc.acceptString}
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      onImportVzFiles(e.target.files);
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  data-testid="workspace-import-vz-btn"
                  onClick={() => vzEcosystemInputRef.current?.click()}
                  title={vzPickerDesc.tooltipText}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <FileUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{vzPickerDesc.toolbarLabel}</span>
                </button>
              </>
            )}

            {mode === 'all' && onCreateFolder && (
              <button
                type="button"
                data-testid="new-folder-btn"
                onClick={() => setCreatingFolder((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5 text-blue-600" />
                <span>{lang === 'id' ? 'Folder Baru' : 'New Folder'}</span>
              </button>
            )}

            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="search"
                aria-label={t.topBar.searchPlaceholder}
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={t.topBar.searchPlaceholder}
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
              />
            </div>

            {onOpenWorkspaceAi && (
              <button
                type="button"
                data-testid="hub-ask-ai-btn"
                onClick={() =>
                  onOpenWorkspaceAi({
                    prompt: searchQuery.trim() || undefined,
                    autoRun: Boolean(searchQuery.trim()),
                  })
                }
                title={
                  lang === 'id'
                    ? 'Penalaran AI Multi-Model (Workers AI & Gemini Lite) lintas berkas non-terenkripsi, VZ Cite & view.vz.gay'
                    : 'Multi-Model AI Reasoning (Workers AI & Gemini Lite) across non-encrypted files, VZ Cite & view.vz.gay'
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <BrainCircuit className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {searchQuery.trim()
                    ? lang === 'id'
                      ? 'Tanya AI'
                      : 'Ask AI'
                    : 'AI'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Cross-Workspace Hub AI Reasoning Strip */}
        {mode === 'all' && onOpenWorkspaceAi && (
          <div
            data-testid="hub-ai-reasoning-strip"
            className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300 min-w-0">
              <BrainCircuit className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span className="font-medium text-slate-900 dark:text-white">
                {lang === 'id' ? 'Penelusuran & Sintesis AI Lintas Ruang Kerja' : 'Cross-Workspace AI Search & Synthesis'}
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
              <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                {lang === 'id'
                  ? 'Workers AI & Gemini Lite · Memori 16 · Komunikasi AES-256 dikecualikan'
                  : 'Workers AI & Gemini Lite · 16-Msg Memory · AES-256 Comm excluded'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onOpenWorkspaceAi({
                    prompt:
                      lang === 'id'
                        ? 'Rangkum temuan penting dari berkas terbaru di ruang kerja VZ Desk saya dan sebutkan keterkaitan antar berkas.'
                        : 'Summarize key findings across my recent VZ Desk workspace files and explain how they connect.',
                    mode: 'fast',
                    autoRun: true,
                  })
                }
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#0D1018] hover:border-indigo-500 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                {lang === 'id' ? 'Rangkum Lintas Berkas' : 'Synthesize Files'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onOpenWorkspaceAi({
                    prompt:
                      lang === 'id'
                        ? 'Audit konsistensi angka, formula Sheets/Math/Ekonometrics, dan kelengkapan daftar sitasi VZ Cite di seluruh berkas ruang kerja saya.'
                        : 'Audit numbers, Sheets/Math/Ekonometrics formulas, and VZ Cite reference completeness across my workspace.',
                    mode: 'audit',
                    autoRun: true,
                  })
                }
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#0D1018] hover:border-indigo-500 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                {lang === 'id' ? 'Audit Data & VZ Cite' : 'Audit Data & Cite'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onOpenWorkspaceAi({
                    prompt:
                      lang === 'id'
                        ? 'Evaluasi artikel publikasi view.vz.gay di ruang kerja saya dan berikan saran peningkatan struktur serta SEO.'
                        : 'Review my view.vz.gay published articles and suggest structural and SEO improvements.',
                    mode: 'editorial',
                    autoRun: true,
                  })
                }
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#0D1018] hover:border-indigo-500 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                {lang === 'id' ? 'Ulas view.vz.gay' : 'Review view.vz.gay'}
              </button>
            </div>
          </div>
        )}

        {/* Inline Custom Folder Creator */}
        {creatingFolder && (
          <div className="p-3 rounded-xl bg-white dark:bg-[#13161C] border border-blue-200 dark:border-blue-500/30 flex flex-wrap items-center gap-2">
            <Folder className="w-4 h-4 text-blue-600 shrink-0" />
            <input
              type="text"
              data-testid="new-folder-name-input"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleConfirmCreateFolder();
              }}
              placeholder={
                lang === 'id'
                  ? 'Nama folder baru (mis. Skripsi 2026, Proyek Klien)...'
                  : 'New folder name...'
              }
              className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
            />
            <button
              type="button"
              onClick={handleConfirmCreateFolder}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
            >
              {lang === 'id' ? 'Buat Folder' : 'Create Folder'}
            </button>
            <button
              type="button"
              onClick={() => setCreatingFolder(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Custom User-Defined Tag Filter Bar */}
        {(workspaceTagCounts.length > 0 || selectedTags.length > 0) && (
          <div
            data-testid="workspace-tag-filter-bar"
            className="flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
          >
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
              <Tag className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Filter Tag:' : 'Filter Tags:'}</span>
            </span>
            {workspaceTagCounts.map((item) => {
              const active = selectedTags.some(
                (t) => t.toLowerCase() === item.tag.toLowerCase()
              );
              return (
                <button
                  key={item.tag}
                  type="button"
                  data-testid={`workspace-tag-filter-${item.tag.toLowerCase()}`}
                  onClick={() => toggleSelectedTag(item.tag)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 dark:bg-[#0E1117] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#232732] hover:border-blue-400'
                  }`}
                >
                  <span>#{item.tag}</span>
                  <span
                    className={`font-mono text-[10px] ${
                      active ? 'text-blue-100' : 'text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
            {selectedTags.length > 0 && (
              <button
                type="button"
                data-testid="workspace-tag-filter-clear"
                onClick={() => setSelectedTags([])}
                className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>{lang === 'id' ? 'Reset Filter' : 'Clear Filter'}</span>
              </button>
            )}
          </div>
        )}

        {/* Concise Project Directory Explainer when viewing VZ Groups */}
        {(effectiveFilter === 'groups' || dedicatedType === 'groups') && (
          <div
            data-testid="groups-directory-context-bar"
            className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-2 min-w-0 text-xs text-slate-600 dark:text-slate-300">
              <Users className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="font-semibold text-slate-900 dark:text-white shrink-0">
                {lang === 'id' ? 'Direktori Proyek (.vzgroup)' : 'Project Directory (.vzgroup)'}
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                ·
              </span>
              <span className="truncate sm:whitespace-normal">
                {lang === 'id'
                  ? '1 berkas menampung banyak grup & akses tim (seperti direktori Google Workspace / Cloud), bukan 1 berkas = 1 grup.'
                  : '1 file holds multiple team groups & ACLs (like a Google Workspace / Cloud directory), not 1 file = 1 group.'}
              </span>
            </div>
            <button
              type="button"
              data-testid="groups-quick-new-directory-btn"
              onClick={() => onCreateDocument('groups')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Direktori Baru' : 'New Directory'}</span>
            </button>
          </div>
        )}

        {/* Concise Address Book Explainer when viewing VZ Contacts */}
        {(effectiveFilter === 'contacts' || dedicatedType === 'contacts') && (
          <div
            data-testid="contacts-book-context-bar"
            className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-2 min-w-0 text-xs text-slate-600 dark:text-slate-300">
              <BookMarked className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="font-semibold text-slate-900 dark:text-white shrink-0">
                {lang === 'id' ? 'Buku Alamat (.vzcontact)' : 'Address Book (.vzcontact)'}
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                ·
              </span>
              <span className="truncate sm:whitespace-normal">
                {lang === 'id'
                  ? '1 berkas menampung banyak kontak & entri vCard (.vcf) dalam satu wadah terenkripsi.'
                  : '1 file holds multiple contacts & vCard (.vcf) entries in one encrypted address book.'}
              </span>
            </div>
            <button
              type="button"
              data-testid="contacts-quick-new-book-btn"
              onClick={() => onCreateDocument('contacts')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Buku Alamat Baru' : 'New Address Book'}</span>
            </button>
          </div>
        )}

        {/* High-Density Workspace Table OR Collapsible Folder Tree */}
        {loading ? (
          <div className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] divide-y divide-slate-100 dark:divide-[#1E232D]">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-12 px-4 flex items-center gap-4">
                <div className="w-6 h-6 rounded bg-slate-200/70 dark:bg-[#1C202B] animate-pulse" />
                <div className="h-3.5 w-48 sm:w-64 rounded bg-slate-200/70 dark:bg-[#1C202B] animate-pulse" />
              </div>
            ))}
          </div>
        ) : visibleDocs.length === 0 && viewMode === 'list' ? (
          <div className="p-8 sm:p-10 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-center">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {mode === 'shared_with_me'
                ? lang === 'id'
                  ? 'Belum ada berkas yang dibagikan kepada Anda'
                  : 'No files shared with you yet'
                : t.home.emptyTitle}
            </h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {mode === 'shared_with_me'
                ? lang === 'id'
                  ? 'Berkas dari pengguna lain atau Ember Bersama akan muncul di sini secara otomatis.'
                  : 'Files shared by teammates or Shared Buckets will appear here automatically.'
                : t.home.emptySubtitle}
            </p>
            {mode === 'all' && (
              <button
                type="button"
                onClick={() => onCreateDocument(dedicatedType || 'docs')}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{t.home.emptyCta}</span>
              </button>
            )}
          </div>
        ) : viewMode === 'tree' ? (
          <div data-testid="folder-tree-view" className="space-y-3">
            {groupedByFolder.map(([folderName, folderDocs]) => {
              const isExpanded = expandedFolders[folderName] ?? true;
              const folderTotalBytes = folderDocs.reduce(
                (acc, d) => acc + (storageSummary.perDocBytes[d.id]?.bytes || 1024),
                0
              );
              return (
                <div
                  key={folderName}
                  className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedFolders((prev) => ({ ...prev, [folderName]: !isExpanded }))
                    }
                    className="w-full px-4 py-3 bg-slate-50/70 dark:bg-[#161A23] flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-slate-100/70 dark:hover:bg-[#1C202B]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <Folder className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                        {folderName}
                      </span>
                      <span className="font-mono text-xs text-slate-500">
                        ({folderDocs.length} {lang === 'id' ? 'berkas' : 'files'})
                      </span>
                    </div>
                    <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                      {formatBytesHuman(folderTotalBytes)}
                    </span>
                  </button>

                  {isExpanded && (
                    folderDocs.length === 0 ? (
                      <div className="px-6 py-4 text-xs text-slate-400">
                        {lang === 'id'
                          ? 'Folder kosong. Pindahkan berkas ke folder ini lewat menu folder di sebelah kanan baris.'
                          : 'Empty folder. Move files into this folder using the row folder selector.'}
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full table-fixed sm:table-auto text-left border-collapse text-sm">
                          <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D]">
                            {folderDocs.map((doc) => renderDocRow(doc))}
                          </tbody>
                        </table>
                      </div>
                    )
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-hidden sm:overflow-x-auto rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
            <table className="w-full table-fixed sm:table-auto text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#232732] bg-slate-50/70 dark:bg-[#161A23] text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pl-3 sm:pl-4 pr-2 sm:pr-3">{t.home.colTitle}</th>
                  <th className="py-2.5 px-3 hidden sm:table-cell">{t.home.colType}</th>
                  <th className="py-2.5 px-3 hidden md:table-cell">{t.home.colAccess}</th>
                  <th className="py-2.5 px-3 text-right hidden sm:table-cell">
                    {lang === 'id' ? 'Penyimpanan' : 'Storage'}
                  </th>
                  <th className="py-2.5 px-3 text-right hidden lg:table-cell">{t.home.colUpdated}</th>
                  <th className="py-2.5 pl-2 pr-3 sm:pr-4 text-right w-24 sm:w-auto">{t.home.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D]">
                {visibleDocs.map((doc) => renderDocRow(doc))}
              </tbody>
            </table>
          </div>
        )}
        </>
        )}
      </section>

      {/* VZ Docs 3-Profile Picker Modal */}
      <DocsProfilePickerModal
        open={docsProfileModalOpen}
        lang={lang}
        onClose={() => setDocsProfileModalOpen(false)}
        onSelectProfile={(profile) => {
          onCreateDocument('docs', profile);
        }}
      />

      {/* Delete Confirmation Modal (Moves to 14-day Recycle Bin) */}
      {pendingDeleteDoc && (
        <div
          data-testid="delete-confirmation-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print"
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'id' ? 'Pindahkan ke Recycle Bin?' : 'Move to Recycle Bin?'}
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {lang === 'id'
                    ? `Berkas "${pendingDeleteDoc.title}" akan dipindahkan ke Recycle Bin dan masih dapat dipulihkan hingga 14 hari sebelum terhapus permanen.`
                    : `"${pendingDeleteDoc.title}" will be moved to the Recycle Bin and can be restored for up to 14 days before permanent deletion.`}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingDeleteDoc(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                {lang === 'id' ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="button"
                data-testid="confirm-move-to-trash-btn"
                onClick={() => {
                  const docToDelete = pendingDeleteDoc;
                  setPendingDeleteDoc(null);
                  onDeleteDocument(docToDelete);
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Ya, Pindahkan ke Sampah' : 'Yes, Move to Bin'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Popup Templates Modal */}
      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        lockedDocType={isDedicatedApp && dedicatedType ? dedicatedType : null}
        initialDocType={
          effectiveFilter !== 'all' && effectiveFilter !== 'starred'
            ? effectiveFilter
            : dedicatedType || 'all'
        }
        onClose={() => setTemplatesModalOpen(false)}
        onCreateNewFromTemplate={(tpl) => {
          if (onCreateFromTemplate) {
            onCreateFromTemplate(tpl.docType, tpl.name[lang], tpl.payload);
          }
        }}
      />

      {/* Dedicated VZ Cite (cite.vz.gay) & Mendeley Reference Manager Popup Modal */}
      <CitationManagerModal
        isOpen={citationModalOpen}
        lang={lang}
        style={citationStyle}
        autoAppendBibliography
        items={citationItems}
        onClose={() => setCitationModalOpen(false)}
        onChangeStyle={setCitationStyle}
        onToggleAutoBibliography={() => {}}
        onUpdateItems={setCitationItems}
        onInsertInTextCitation={(item, idx) => {
          if (!onCreateFromTemplate) return;
          const cite = formatInTextCitation(item, citationStyle, idx);
          const bib = generateBibliographyMarkdown(citationItems, citationStyle, lang);
          onCreateFromTemplate('docs', `Naskah Akademik — ${item.title.slice(0, 38)}`, {
            folder: 'VZ Cite (cite.vz.gay)',
            docContent: `# ${item.title}\n\nKutipan pustaka terverifikasi ${cite} dari **cite.vz.gay** (sinkronisasi Mendeley & Crossref DOI).\n\n${bib}\n`,
            docSettings: {
              ...DEFAULT_DOC_RICH_SETTINGS,
              citations: {
                style: citationStyle,
                autoAppendBibliography: true,
                items: citationItems,
              },
            },
          });
          setCitationModalOpen(false);
        }}
        onInsertBibliographyBlock={() => {
          if (!onCreateFromTemplate) return;
          const bib = generateBibliographyMarkdown(citationItems, citationStyle, lang);
          onCreateFromTemplate('docs', 'Daftar Pustaka & Sitasi Mendeley (cite.vz.gay)', {
            folder: 'VZ Cite (cite.vz.gay)',
            docContent: `# Daftar Pustaka Terkurasi (cite.vz.gay)\n\n${bib}\n`,
            docSettings: {
              ...DEFAULT_DOC_RICH_SETTINGS,
              citations: {
                style: citationStyle,
                autoAppendBibliography: true,
                items: citationItems,
              },
            },
          });
          setCitationModalOpen(false);
        }}
      />
    </div>
  );
}
