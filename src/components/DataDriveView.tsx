import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownAZ,
  ArrowUpAZ,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  FileArchive,
  FileUp,
  Folder,
  FolderInput,
  FolderPlus,
  FolderSync,
  FolderTree,
  Globe,
  HardDrive,
  History,
  Image as ImageIcon,
  Info,
  LayoutGrid,
  Link2,
  List,
  Lock,
  MoreVertical,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  Square,
  Star,
  Tag,
  Trash2,
  Type,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { VZ_DESK_SUITE_APPS } from '../data/suiteApps';
import type {
  AuthUser,
  DeskDocType,
  DeskDocument,
  Language,
  ShareVisibility,
  SharedBucket,
  UserCustomFont,
  VzDeskGroupId,
  WorkspaceAssetItem,
} from '../types/desk';
import {
  deleteUserCustomFontPermanently,
  loadTrashedUserCustomFonts,
  loadUserCustomFonts,
  restoreUserCustomFont,
} from '../utils/customFonts';
import {
  buildDriveFolderStats,
  estimateDocumentSizeBytes,
  filterAndSortDriveDocuments,
  findBucketForDocument,
  getDriveFileShareUrl,
  isRootWorkspaceFolder,
  normalizeDriveFolderName,
  type DataDriveSection,
  type DataDriveSortDir,
  type DataDriveSortKey,
  type DataDriveViewMode,
} from '../utils/dataDriveEngine';
import { APP_SUBDOMAIN_MAP, DATA_SUBDOMAIN_HOST } from '../utils/hybridRouter';
import {
  addTagToList,
  collectWorkspaceTagCounts,
  filterDocumentsBySelectedTags,
  removeTagFromList,
  renameTagInList,
  sanitizeDocumentTags,
} from '../utils/ownershipAndTags';
import { COMM_DOC_TYPES, evaluateSharePermissionsMatrix, getRecycleBinDaysRemaining } from '../utils/securityPolicy';
import { computeUserStorageSummary, formatStorageBytes } from '../utils/storageMeter';
import {
  deleteWorkspaceAssetPermanently,
  loadTrashedWorkspaceAssets,
  loadWorkspaceAssets,
  restoreWorkspaceAsset,
} from '../utils/workspaceAssets';
import {
  downloadDeskCloudShortcut,
  downloadDeskNativePackage,
  getVzFileFormat,
  getVzFileInputAcceptString,
  VZ_SHORTCUT_EXTENSION,
} from '../utils/vzFileEcosystem';
import { ServiceIcon } from './ServiceIcon';
import { WorkspaceAssetsFontsPanel } from './WorkspaceAssetsFontsPanel';

interface DataDriveViewProps {
  lang: Language;
  documents: DeskDocument[];
  trashedDocuments: DeskDocument[];
  sharedWithMeDocs: DeskDocument[];
  sharedBuckets: SharedBucket[];
  customFolders: string[];
  user: AuthUser | null;
  loading: boolean;
  onOpenDocument: (doc: DeskDocument) => void;
  onOpenVersionHistory?: (doc: DeskDocument, initialRevId?: string, initialVersion?: number) => void;
  onOpenNewFilePicker: () => void;
  onOpenShareModal: (doc: DeskDocument) => void;
  onRenameDocument: (doc: DeskDocument, newTitle: string) => Promise<void> | void;
  onMoveDocToFolder: (doc: DeskDocument, folder: string) => Promise<void> | void;
  onMoveDocToBucket: (doc: DeskDocument, bucketId: string | null) => Promise<void> | void;
  onDuplicateDocument: (doc: DeskDocument) => Promise<void> | void;
  onToggleStar: (doc: DeskDocument) => Promise<void> | void;
  onUpdateDocumentTags?: (doc: DeskDocument, tags: string[]) => Promise<void> | void;
  onDeleteDocument: (doc: DeskDocument) => Promise<void> | void;
  onRestoreTrashedDoc: (docId: string) => Promise<void> | void;
  onPermanentDeleteDoc: (docId: string) => Promise<void> | void;
  onCreateFolder: (folderName: string) => void;
  onRenameFolder: (oldFolder: string, newFolder: string) => Promise<void> | void;
  onBatchMoveFolder: (docs: DeskDocument[], folder: string) => Promise<void> | void;
  onBatchMoveBucket: (docs: DeskDocument[], bucketId: string | null) => Promise<void> | void;
  onBatchDeleteDocs: (docs: DeskDocument[]) => Promise<void> | void;
  onOpenBucketsManager: () => void;
  onImportVzFiles?: (files: FileList | File[]) => void;
  onNotify: (msg: string) => void;
}

const APP_MAP = new Map(VZ_DESK_SUITE_APPS.map((a) => [a.docType, a]));

const DRIVE_APP_CATEGORIES: { id: VzDeskGroupId; labelId: string; labelEn: string }[] = [
  { id: 'documents_publishing', labelId: 'Dokumen & Publikasi', labelEn: 'Documents & Publishing' },
  { id: 'visual_3d', labelId: 'Visual, Desain & 3D', labelEn: 'Visual, Design & 3D' },
  { id: 'analytics_math', labelId: 'Analitik & Matematika', labelEn: 'Analytics & Math' },
  { id: 'communication', labelId: 'Komunikasi', labelEn: 'Communication' },
];

function formatDateTime(iso: string, lang: Language): string {
  try {
    return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

function formatShortDate(iso: string, lang: Language): string {
  try {
    return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function visibilityLabel(v: ShareVisibility, lang: Language): { label: string; cls: string } {
  switch (v) {
    case 'published':
      return {
        label: lang === 'id' ? 'Publik (view.vz.gay)' : 'Published (view.vz.gay)',
        cls: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-500/30',
      };
    case 'unlisted':
      return {
        label: lang === 'id' ? 'Tautan Rahasia' : 'Unlisted Link',
        cls: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200/70 dark:border-amber-500/30',
      };
    case 'restricted':
      return {
        label: lang === 'id' ? 'Terbatas (SSO)' : 'Restricted (SSO)',
        cls: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200/70 dark:border-blue-500/30',
      };
    case 'private':
    default:
      return {
        label: lang === 'id' ? 'Privat' : 'Private',
        cls: 'bg-slate-100 dark:bg-[#1C202B] text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-[#2A3040]',
      };
  }
}

export function DataDriveView({
  lang,
  documents,
  trashedDocuments,
  sharedWithMeDocs,
  sharedBuckets,
  customFolders,
  user,
  loading,
  onOpenDocument,
  onOpenVersionHistory,
  onOpenNewFilePicker,
  onOpenShareModal,
  onRenameDocument,
  onMoveDocToFolder,
  onMoveDocToBucket,
  onDuplicateDocument,
  onToggleStar,
  onUpdateDocumentTags,
  onDeleteDocument,
  onRestoreTrashedDoc,
  onPermanentDeleteDoc,
  onCreateFolder,
  onRenameFolder,
  onBatchMoveFolder,
  onBatchMoveBucket,
  onBatchDeleteDocs,
  onOpenBucketsManager,
  onImportVzFiles,
  onNotify,
}: DataDriveViewProps) {
  const vzImportInputRef = useRef<HTMLInputElement | null>(null);
  const [section, setSection] = useState<DataDriveSection>('quick_access');
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [activeBucketId, setActiveBucketId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<DataDriveViewMode>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [appTypeFilter, setAppTypeFilter] = useState<'all' | DeskDocType>('all');
  const [appFilterMenuOpen, setAppFilterMenuOpen] = useState(false);
  const appFilterMenuRef = useRef<HTMLDivElement | null>(null);
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | ShareVisibility>('all');
  const [sortKey, setSortKey] = useState<DataDriveSortKey>('updatedAt');
  const [sortDir, setSortDir] = useState<DataDriveSortDir>('desc');

  useEffect(() => {
    if (!appFilterMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (appFilterMenuRef.current && !appFilterMenuRef.current.contains(event.target as Node)) {
        setAppFilterMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAppFilterMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [appFilterMenuOpen]);

  const activeAppFilterSpec = appTypeFilter === 'all' ? null : APP_MAP.get(appTypeFilter) ?? null;

  // Selection & Inspector state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [inspectedDocId, setInspectedDocId] = useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'details' | 'activity'>('details');
  const [inspectorTagInput, setInspectorTagInput] = useState('');
  const [inspectorRenamingTag, setInspectorRenamingTag] = useState<string | null>(null);
  const [inspectorRenameDraft, setInspectorRenameDraft] = useState('');
  const [openMenuDocId, setOpenMenuDocId] = useState<string | null>(null);
  const [collapsedTreeFolders, setCollapsedTreeFolders] = useState<Record<string, boolean>>({});
  const [showAllFolders, setShowAllFolders] = useState(false);

  // Action Modals
  const [renameTarget, setRenameTarget] = useState<DeskDocument | null>(null);
  const [renameInput, setRenameInput] = useState('');
  const [moveFolderTargets, setMoveFolderTargets] = useState<DeskDocument[] | null>(null);
  const [moveFolderSelection, setMoveFolderSelection] = useState('Workspace');
  const [moveNewFolderInput, setMoveNewFolderInput] = useState('');
  const [moveBucketTargets, setMoveBucketTargets] = useState<DeskDocument[] | null>(null);
  const [moveBucketSelection, setMoveBucketSelection] = useState<string>('');
  const [newFolderModalOpen, setNewFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renameFolderTarget, setRenameFolderTarget] = useState<string | null>(null);
  const [renameFolderInput, setRenameFolderInput] = useState('');

  // Workspace Assets (/assets) & Custom Fonts (/fonts) live inventory for VZ Data
  const [workspaceAssets, setWorkspaceAssets] = useState<WorkspaceAssetItem[]>(() =>
    loadWorkspaceAssets()
  );
  const [trashedAssets, setTrashedAssets] = useState<WorkspaceAssetItem[]>(() =>
    loadTrashedWorkspaceAssets()
  );
  const [customFonts, setCustomFonts] = useState<UserCustomFont[]>(() => loadUserCustomFonts());
  const [trashedFonts, setTrashedFonts] = useState<UserCustomFont[]>(() =>
    loadTrashedUserCustomFonts()
  );

  useEffect(() => {
    const syncAssetsAndFonts = () => {
      setWorkspaceAssets(loadWorkspaceAssets());
      setTrashedAssets(loadTrashedWorkspaceAssets());
      setCustomFonts(loadUserCustomFonts());
      setTrashedFonts(loadTrashedUserCustomFonts());
    };
    window.addEventListener('vz:workspace-assets-updated', syncAssetsAndFonts);
    window.addEventListener('vz:custom-fonts-updated', syncAssetsAndFonts);
    return () => {
      window.removeEventListener('vz:workspace-assets-updated', syncAssetsAndFonts);
      window.removeEventListener('vz:custom-fonts-updated', syncAssetsAndFonts);
    };
  }, []);

  const storageSummary = useMemo(
    () => computeUserStorageSummary(documents, user),
    [documents, user]
  );

  const sharedWithMeIds = useMemo(
    () => new Set(sharedWithMeDocs.map((d) => d.id)),
    [sharedWithMeDocs]
  );

  const folderStats = useMemo(
    () => buildDriveFolderStats(documents, customFolders, { excludeRootWorkspace: true }),
    [documents, customFolders]
  );

  const allFolderNames = useMemo(() => {
    const names = new Set<string>(['Workspace', ...folderStats.map((f) => f.name)]);
    return Array.from(names).sort((a, b) => {
      if (a === 'Workspace') return -1;
      if (b === 'Workspace') return 1;
      return a.localeCompare(b);
    });
  }, [folderStats]);

  const sourceDocs = section === 'trash' ? trashedDocuments : documents;

  const workspaceTagCounts = useMemo(
    () => collectWorkspaceTagCounts(documents),
    [documents]
  );

  // Auto-prune active tag filters if a tag is deleted or renamed across all documents
  useEffect(() => {
    setSelectedTags((prev) => {
      if (prev.length === 0) return prev;
      const available = new Set(workspaceTagCounts.map((item) => item.tag.toLowerCase()));
      const next = prev.filter((t) => available.has(t.toLowerCase()));
      return next.length === prev.length ? prev : next;
    });
  }, [workspaceTagCounts]);

  // Reset inline inspector tag edit state when switching inspected files
  useEffect(() => {
    setInspectorRenamingTag(null);
    setInspectorRenameDraft('');
    setInspectorTagInput('');
  }, [inspectedDocId]);

  const toggleSelectedTag = (tag: string) => {
    const key = tag.trim().toLowerCase();
    setSelectedTags((prev) =>
      prev.some((t) => t.toLowerCase() === key)
        ? prev.filter((t) => t.toLowerCase() !== key)
        : [...prev, tag]
    );
  };

  const handleInspectorAddTag = (doc: DeskDocument, rawInput?: string) => {
    if (!onUpdateDocumentTags) return;
    const raw = (rawInput ?? inspectorTagInput).trim();
    if (!raw) return;
    const nextTags = addTagToList(doc.tags, raw);
    void onUpdateDocumentTags(doc, nextTags);
    if (rawInput === undefined) setInspectorTagInput('');
  };

  const handleInspectorRenameTag = (doc: DeskDocument, oldTag: string) => {
    if (!onUpdateDocumentTags) return;
    const trimmed = inspectorRenameDraft.trim();
    if (!trimmed) {
      setInspectorRenamingTag(null);
      setInspectorRenameDraft('');
      return;
    }
    const nextTags = renameTagInList(doc.tags, oldTag, trimmed);
    void onUpdateDocumentTags(doc, nextTags);
    setInspectorRenamingTag(null);
    setInspectorRenameDraft('');
  };

  // Allow closing Info Detail drawer/panel with Escape when no modal is open
  useEffect(() => {
    if (!inspectorOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !renameTarget &&
        !moveFolderTargets &&
        !moveBucketTargets &&
        !newFolderModalOpen &&
        !renameFolderTarget
      ) {
        setInspectorOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    inspectorOpen,
    renameTarget,
    moveFolderTargets,
    moveBucketTargets,
    newFolderModalOpen,
    renameFolderTarget,
  ]);

  const hasActiveDriveFilters =
    Boolean(searchQuery.trim()) ||
    appTypeFilter !== 'all' ||
    visibilityFilter !== 'all' ||
    selectedTags.length > 0;

  const isMyDriveRootUncategorizedView =
    section === 'my_drive' && !activeFolder && viewMode !== 'tree' && !hasActiveDriveFilters;

  const visibleDocs = useMemo(() => {
    const base = filterAndSortDriveDocuments(sourceDocs, {
      section,
      activeFolder,
      activeBucketId,
      appTypeFilter,
      visibilityFilter,
      searchQuery,
      sortKey,
      sortDir,
      sharedWithMeIds,
      myDriveRootUncategorizedOnly: viewMode !== 'tree',
      hasExternalFilter: selectedTags.length > 0,
    });
    return selectedTags.length > 0 ? filterDocumentsBySelectedTags(base, selectedTags) : base;
  }, [
    sourceDocs,
    section,
    activeFolder,
    activeBucketId,
    appTypeFilter,
    visibilityFilter,
    searchQuery,
    sortKey,
    sortDir,
    sharedWithMeIds,
    selectedTags,
    viewMode,
  ]);

  const inspectedDoc = useMemo(() => {
    if (!inspectedDocId) return visibleDocs[0] ?? null;
    return (
      documents.find((d) => d.id === inspectedDocId) ||
      sharedWithMeDocs.find((d) => d.id === inspectedDocId) ||
      trashedDocuments.find((d) => d.id === inspectedDocId) ||
      visibleDocs.find((d) => d.id === inspectedDocId) ||
      null
    );
  }, [inspectedDocId, documents, sharedWithMeDocs, trashedDocuments, visibleDocs]);

  const selectedDocs = useMemo(
    () => visibleDocs.filter((d) => selectedIds.has(d.id)),
    [visibleDocs, selectedIds]
  );

  const activeBucket = useMemo(
    () => sharedBuckets.find((b) => b.id === activeBucketId) || null,
    [sharedBuckets, activeBucketId]
  );

  const toggleSelectDoc = (docId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(docId)) next.delete(docId);
      else next.add(docId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (visibleDocs.length === 0) return;
    if (selectedDocs.length === visibleDocs.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleDocs.map((d) => d.id)));
    }
  };

  const openInspectorFor = (doc: DeskDocument) => {
    setInspectedDocId(doc.id);
    setInspectorOpen(true);
    setOpenMenuDocId(null);
  };

  const startRename = (doc: DeskDocument) => {
    setRenameTarget(doc);
    setRenameInput(doc.title);
    setOpenMenuDocId(null);
  };

  const submitRename = async () => {
    if (!renameTarget) return;
    const clean = renameInput.trim();
    if (!clean) return;
    await onRenameDocument(renameTarget, clean);
    setRenameTarget(null);
    setRenameInput('');
  };

  const startMoveFolder = (targets: DeskDocument[]) => {
    setMoveFolderTargets(targets);
    setMoveFolderSelection(targets[0]?.folder || allFolderNames[0] || 'Workspace');
    setMoveNewFolderInput('');
    setOpenMenuDocId(null);
  };

  const submitMoveFolder = async () => {
    if (!moveFolderTargets || moveFolderTargets.length === 0) return;
    const chosen = normalizeDriveFolderName(moveNewFolderInput.trim() || moveFolderSelection);
    if (moveFolderTargets.length === 1) {
      await onMoveDocToFolder(moveFolderTargets[0], chosen);
    } else {
      await onBatchMoveFolder(moveFolderTargets, chosen);
    }
    setMoveFolderTargets(null);
    setSelectedIds(new Set());
  };

  const startMoveBucket = (targets: DeskDocument[]) => {
    setMoveBucketTargets(targets);
    setMoveBucketSelection(targets[0]?.sharedBucketId || '');
    setOpenMenuDocId(null);
  };

  const submitMoveBucket = async () => {
    if (!moveBucketTargets || moveBucketTargets.length === 0) return;
    const nextBucketId = moveBucketSelection ? moveBucketSelection : null;
    if (moveBucketTargets.length === 1) {
      await onMoveDocToBucket(moveBucketTargets[0], nextBucketId);
    } else {
      await onBatchMoveBucket(moveBucketTargets, nextBucketId);
    }
    setMoveBucketTargets(null);
    setSelectedIds(new Set());
  };

  const handleCopyFileLink = async (doc: DeskDocument) => {
    const url = getDriveFileShareUrl(doc);
    setOpenMenuDocId(null);
    try {
      await navigator.clipboard.writeText(url);
      onNotify(
        lang === 'id'
          ? `Tautan disalin: ${url}`
          : `Link copied: ${url}`
      );
    } catch {
      onNotify(url);
    }
  };

  const submitNewFolder = () => {
    const clean = normalizeDriveFolderName(newFolderName);
    if (!newFolderName.trim()) return;
    onCreateFolder(clean);
    setNewFolderName('');
    setNewFolderModalOpen(false);
    onNotify(lang === 'id' ? `Folder "${clean}" dibuat.` : `Folder "${clean}" created.`);
  };

  const submitRenameFolder = async () => {
    if (!renameFolderTarget || !renameFolderInput.trim()) return;
    const clean = normalizeDriveFolderName(renameFolderInput);
    if (clean !== renameFolderTarget) {
      await onRenameFolder(renameFolderTarget, clean);
      if (activeFolder === renameFolderTarget) {
        setActiveFolder(clean);
      }
    }
    setRenameFolderTarget(null);
    setRenameFolderInput('');
  };

  const groupedForTree = useMemo(() => {
    const map = new Map<string, DeskDocument[]>();
    for (const doc of visibleDocs) {
      const folder = normalizeDriveFolderName(doc.folder || 'Workspace');
      const arr = map.get(folder) || [];
      arr.push(doc);
      map.set(folder, arr);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [visibleDocs]);

  const sectionItems: {
    id: DataDriveSection;
    label: string;
    count: number;
    icon: typeof HardDrive;
  }[] = [
    {
      id: 'quick_access',
      label: lang === 'id' ? 'Akses Cepat' : 'Quick Access',
      count: documents.length,
      icon: Zap,
    },
    {
      id: 'my_drive',
      label: lang === 'id' ? 'Drive Saya' : 'My Drive',
      count: folderStats.length,
      icon: HardDrive,
    },
    {
      id: 'shared_buckets',
      label: lang === 'id' ? 'Ember Bersama' : 'Shared Buckets',
      count: sharedBuckets.length,
      icon: FolderSync,
    },
    {
      id: 'shared_with_me',
      label: lang === 'id' ? 'Dibagikan ke Saya' : 'Shared with Me',
      count: sharedWithMeDocs.length,
      icon: Users,
    },
    {
      id: 'starred',
      label: lang === 'id' ? 'Berbintang' : 'Starred',
      count: documents.filter((d) => d.starred).length,
      icon: Star,
    },
    {
      id: 'recent',
      label: lang === 'id' ? 'Terbaru' : 'Recent',
      count: documents.length,
      icon: Clock,
    },
    {
      id: 'assets',
      label: lang === 'id' ? 'Galeri Aset (/assets)' : 'Assets Gallery (/assets)',
      count: workspaceAssets.length,
      icon: ImageIcon,
    },
    {
      id: 'fonts',
      label: lang === 'id' ? 'Font Kustom (/fonts)' : 'Custom Fonts (/fonts)',
      count: customFonts.length,
      icon: Type,
    },
    {
      id: 'trash',
      label: 'Recycle Bin',
      count: trashedDocuments.length + trashedAssets.length + trashedFonts.length,
      icon: Trash2,
    },
  ];

  const switchSection = (next: DataDriveSection) => {
    setSection(next);
    setActiveFolder(null);
    setActiveBucketId(null);
    setSelectedIds(new Set());
    setOpenMenuDocId(null);
  };

  return (
    <div
      data-testid="data-drive-view"
      className="max-w-[1600px] mx-auto px-4 sm:px-6 py-5 space-y-4"
    >
      {/* Drive Header */}
      <div className="bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-sky-600 text-white shrink-0">
              <HardDrive className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  VZ Data
                </h1>
                <span className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 font-mono text-xs font-semibold">
                  {DATA_SUBDOMAIN_HOST}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'id'
                  ? 'Manajer berkas ruang kerja VZ Desk — atur folder, ganti nama, pindah ke Ember Bersama, berbagi, dan inspeksi detail metadata.'
                  : 'Advanced VZ Desk workspace file manager — organize folders, rename, move to Shared Buckets, share, and inspect metadata.'}
              </p>
            </div>
          </div>

          {/* Explicit No-Upload Policy Notice (Directing Raw Uploads to files.vz.gay) */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-mono">
              <ShieldCheck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>
                {lang === 'id'
                  ? 'Khusus pengelolaan berkas native VZ Desk (tanpa unggah file bebas).'
                  : 'Native VZ Desk workspace management only (arbitrary file upload disabled).'}
              </span>
            </span>
            <a
              href="https://files.vz.gay"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline font-medium"
            >
              <span>
                {lang === 'id' ? 'Hosting file umum: files.vz.gay' : 'General file uploads: files.vz.gay'}
              </span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* Storage Quota + Primary Actions (Strictly NO file upload button!) */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] min-w-[225px]">
            <div className="flex items-center justify-between gap-3 text-[11px] font-mono text-slate-600 dark:text-slate-300 mb-1">
              <span className="whitespace-nowrap">{lang === 'id' ? 'Ruang Kerja' : 'Storage'}</span>
              <span className="tabular-nums whitespace-nowrap">
                {storageSummary.userOwnedFormatted} / {storageSummary.quotaFormatted}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#232732] overflow-hidden">
              <div
                className="h-full bg-sky-600 rounded-full transition-all"
                style={{ width: `${Math.min(100, Math.max(2, storageSummary.quotaUsedPercent))}%` }}
              />
            </div>
          </div>

          {onImportVzFiles && (
            <>
              <input
                ref={vzImportInputRef}
                type="file"
                multiple
                accept={getVzFileInputAcceptString()}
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
                data-testid="drive-import-vz-btn"
                onClick={() => vzImportInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#1C202B] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#232836] transition-colors cursor-pointer whitespace-nowrap"
              >
                <FileUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{lang === 'id' ? 'Impor .vz* / .vzdesk' : 'Import .vz* / .vzdesk'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            data-testid="drive-new-folder-btn"
            onClick={() => setNewFolderModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#1C202B] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#232836] transition-colors cursor-pointer"
          >
            <FolderPlus className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>{lang === 'id' ? 'Folder Baru' : 'New Folder'}</span>
          </button>

          <button
            type="button"
            data-testid="drive-new-doc-btn"
            onClick={onOpenNewFilePicker}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{lang === 'id' ? 'Buat Berkas Baru' : 'New Workspace File'}</span>
          </button>
        </div>
      </div>

      {/* Drive Section Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {sectionItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`drive-tab-${item.id}`}
              onClick={() => switchSection(item.id)}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap border transition-colors cursor-pointer ${
                active
                  ? 'bg-sky-50 dark:bg-sky-500/15 border-sky-200 dark:border-sky-500/30 text-sky-700 dark:text-sky-300 font-semibold'
                  : 'bg-white dark:bg-[#13161C] border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1C202B]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{item.label}</span>
              <span className="font-mono text-[11px] tabular-nums opacity-75">{item.count}</span>
            </button>
          );
        })}
      </div>

      {/* Command Bar: Breadcrumbs + Search + Filters + View Mode + Inspector Toggle */}
      <div className="bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] rounded-xl p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Breadcrumbs */}
          <nav aria-label="Drive location breadcrumb" className="flex items-center gap-1 text-xs font-medium min-w-0">
            <button
              type="button"
              onClick={() => {
                setActiveFolder(null);
                setActiveBucketId(null);
              }}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              {section === 'quick_access' ? (
                <Zap className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              ) : (
                <HardDrive className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              )}
              <span>
                {section === 'quick_access'
                  ? lang === 'id'
                    ? 'Akses Cepat'
                    : 'Quick Access'
                  : section === 'my_drive'
                  ? lang === 'id'
                    ? 'Drive Saya'
                    : 'My Drive'
                  : section === 'shared_buckets'
                  ? lang === 'id'
                    ? 'Ember Bersama'
                    : 'Shared Buckets'
                  : section === 'shared_with_me'
                  ? lang === 'id'
                    ? 'Dibagikan ke Saya'
                    : 'Shared with Me'
                  : section === 'starred'
                  ? lang === 'id'
                    ? 'Berbintang'
                    : 'Starred'
                  : section === 'recent'
                  ? lang === 'id'
                    ? 'Terbaru'
                    : 'Recent'
                  : section === 'assets'
                  ? lang === 'id'
                    ? 'Galeri Aset (/assets)'
                    : 'Assets Gallery (/assets)'
                  : section === 'fonts'
                  ? lang === 'id'
                    ? 'Font Kustom (/fonts)'
                    : 'Custom Fonts (/fonts)'
                  : 'Recycle Bin'}
              </span>
            </button>
            {activeFolder && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold truncate">
                  <Folder className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{activeFolder}</span>
                </span>
              </>
            )}
            {activeBucket && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold truncate">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: activeBucket.color || '#0284c7' }}
                  />
                  <span className="truncate">{activeBucket.name}</span>
                </span>
              </>
            )}
          </nav>

          {/* View Mode & Inspector Button */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#232732] overflow-hidden bg-[#FAFAFA] dark:bg-[#0B0D11]">
              <button
                type="button"
                aria-label={lang === 'id' ? 'Tampilan Daftar Detail' : 'Detail List View'}
                title={lang === 'id' ? 'Daftar Detail' : 'Detail List'}
                onClick={() => setViewMode('list')}
                className={`p-1.5 cursor-pointer transition-colors ${
                  viewMode === 'list'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label={lang === 'id' ? 'Tampilan Grid' : 'Grid View'}
                title={lang === 'id' ? 'Grid Kartu' : 'Grid'}
                onClick={() => setViewMode('grid')}
                className={`p-1.5 border-l border-slate-200 dark:border-[#232732] cursor-pointer transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label={lang === 'id' ? 'Tampilan Pohon Folder' : 'Folder Tree View'}
                title={lang === 'id' ? 'Pohon Folder' : 'Folder Tree'}
                onClick={() => setViewMode('tree')}
                className={`p-1.5 border-l border-slate-200 dark:border-[#232732] cursor-pointer transition-colors ${
                  viewMode === 'tree'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                }`}
              >
                <FolderTree className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              data-testid="drive-toggle-inspector-btn"
              onClick={() => setInspectorOpen((v) => !v)}
              aria-pressed={inspectorOpen}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                inspectorOpen
                  ? 'bg-slate-900 dark:bg-white border-slate-900 dark:border-white text-white dark:text-slate-900'
                  : 'border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B]'
              }`}
            >
              <Info className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Info Detail' : 'Details'}</span>
            </button>
          </div>
        </div>

        {/* Search, App Filter, Visibility Filter, Sort Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              data-testid="drive-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                lang === 'id'
                  ? 'Cari nama berkas, folder, pemilik, atau slug publik...'
                  : 'Search file name, folder, owner, or public slug...'
              }
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
          </div>

          <div ref={appFilterMenuRef} className="relative">
            <button
              type="button"
              data-testid="drive-app-filter-trigger"
              aria-label={lang === 'id' ? 'Filter jenis aplikasi' : 'Filter by app type'}
              aria-haspopup="listbox"
              aria-expanded={appFilterMenuOpen}
              onClick={() => setAppFilterMenuOpen((open) => !open)}
              className={`inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer min-w-[148px] ${
                appFilterMenuOpen || appTypeFilter !== 'all'
                  ? 'border-sky-500/60 bg-sky-50/70 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300'
                  : 'border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                {activeAppFilterSpec && (
                  <ServiceIcon
                    name={activeAppFilterSpec.iconName}
                    className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-400"
                  />
                )}
                <span className="truncate">
                  {activeAppFilterSpec
                    ? activeAppFilterSpec.name[lang]
                    : lang === 'id'
                    ? 'Semua 17 Aplikasi'
                    : 'All 17 Apps'}
                </span>
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 text-slate-400 transition-transform ${
                  appFilterMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {appFilterMenuOpen && (
              <div
                data-testid="drive-app-filter-menu"
                role="listbox"
                aria-label={lang === 'id' ? 'Daftar 17 Aplikasi VZ Desk' : '17 VZ Desk Apps list'}
                className="absolute left-0 mt-1.5 w-64 sm:w-72 max-w-[calc(100vw-2rem)] max-h-[65vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] shadow-xl z-40 p-2 space-y-2"
              >
                <button
                  type="button"
                  role="option"
                  aria-selected={appTypeFilter === 'all'}
                  data-testid="drive-app-filter-option-all"
                  onClick={() => {
                    setAppTypeFilter('all');
                    setAppFilterMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    appTypeFilter === 'all'
                      ? 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <span>{lang === 'id' ? 'Semua 17 Aplikasi' : 'All 17 Apps'}</span>
                  {appTypeFilter === 'all' && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>

                {DRIVE_APP_CATEGORIES.map((category) => {
                  const appsInCategory = VZ_DESK_SUITE_APPS.filter((a) => a.group === category.id);
                  return (
                    <div
                      key={category.id}
                      className="pt-1.5 border-t border-slate-100 dark:border-[#1F2430]"
                    >
                      <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                        {lang === 'id' ? category.labelId : category.labelEn}
                      </div>
                      <div className="space-y-0.5">
                        {appsInCategory.map((app) => {
                          const selected = appTypeFilter === app.docType;
                          return (
                            <button
                              key={app.docType}
                              type="button"
                              role="option"
                              aria-selected={selected}
                              data-testid={`drive-app-filter-option-${app.docType}`}
                              onClick={() => {
                                setAppTypeFilter(app.docType);
                                setAppFilterMenuOpen(false);
                              }}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                                selected
                                  ? 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold'
                                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <ServiceIcon
                                  name={app.iconName}
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    selected
                                      ? 'text-sky-600 dark:text-sky-400'
                                      : 'text-slate-400 dark:text-slate-500'
                                  }`}
                                />
                                <span className="truncate">{app.name[lang]}</span>
                              </span>
                              {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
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

          <select
            aria-label={lang === 'id' ? 'Filter visibilitas' : 'Filter by visibility'}
            value={visibilityFilter}
            onChange={(e) => setVisibilityFilter(e.target.value as 'all' | ShareVisibility)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/40 cursor-pointer"
          >
            <option value="all" className="bg-white dark:bg-[#13161C] text-slate-800 dark:text-slate-100">
              {lang === 'id' ? 'Semua Akses' : 'All Visibility'}
            </option>
            <option value="private" className="bg-white dark:bg-[#13161C] text-slate-800 dark:text-slate-100">
              {lang === 'id' ? 'Privat' : 'Private'}
            </option>
            <option value="restricted" className="bg-white dark:bg-[#13161C] text-slate-800 dark:text-slate-100">
              {lang === 'id' ? 'Terbatas SSO' : 'Restricted SSO'}
            </option>
            <option value="unlisted" className="bg-white dark:bg-[#13161C] text-slate-800 dark:text-slate-100">
              {lang === 'id' ? 'Tautan Rahasia' : 'Unlisted Link'}
            </option>
            <option value="published" className="bg-white dark:bg-[#13161C] text-slate-800 dark:text-slate-100">
              {lang === 'id' ? 'Publik view.vz.gay' : 'Published'}
            </option>
          </select>

          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] overflow-hidden">
            <select
              data-testid="drive-sort-select"
              aria-label={lang === 'id' ? 'Urutkan berdasarkan' : 'Sort by'}
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as DataDriveSortKey)}
              className="px-2.5 py-1.5 bg-[#FAFAFA] dark:bg-[#0B0D11] text-xs text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="updatedAt" className="bg-white dark:bg-[#13161C] text-slate-800 dark:text-slate-100">
                {lang === 'id' ? 'Terakhir Diubah' : 'Last Modified'}
              </option>
              <option value="title" className="bg-white dark:bg-[#13161C] text-slate-800 dark:text-slate-100">
                {lang === 'id' ? 'Nama Berkas' : 'Name'}
              </option>
              <option value="type" className="bg-white dark:bg-[#13161C] text-slate-800 dark:text-slate-100">
                {lang === 'id' ? 'Jenis Aplikasi' : 'App Type'}
              </option>
              <option value="sizeBytes" className="bg-white dark:bg-[#13161C] text-slate-800 dark:text-slate-100">
                {lang === 'id' ? 'Ukuran' : 'Size'}
              </option>
              <option value="createdAt" className="bg-white dark:bg-[#13161C] text-slate-800 dark:text-slate-100">
                {lang === 'id' ? 'Tanggal Dibuat' : 'Date Created'}
              </option>
            </select>
            <button
              type="button"
              onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
              aria-label={sortDir === 'asc' ? 'Sort descending' : 'Sort ascending'}
              className="px-2 py-1.5 border-l border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              {sortDir === 'asc' ? <ArrowUpAZ className="w-3.5 h-3.5" /> : <ArrowDownAZ className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Workspace Tag Filter Bar inside VZ Data */}
        {section !== 'trash' && (workspaceTagCounts.length > 0 || selectedTags.length > 0) && (
          <div
            data-testid="drive-tag-filter-bar"
            className="pt-2.5 border-t border-slate-100 dark:border-[#1E222D] flex flex-wrap items-center gap-1.5"
          >
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
              <Tag className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Daftar Tag:' : 'Tags:'}</span>
            </span>
            {workspaceTagCounts.map((item) => {
              const active = selectedTags.some(
                (t) => t.toLowerCase() === item.tag.toLowerCase()
              );
              return (
                <button
                  key={item.tag}
                  type="button"
                  data-testid={`drive-tag-filter-${item.tag.toLowerCase()}`}
                  onClick={() => toggleSelectedTag(item.tag)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-slate-50 dark:bg-[#0E1117] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#232732] hover:border-sky-400'
                  }`}
                >
                  <span>#{item.tag}</span>
                  <span
                    className={`font-mono text-[10px] ${
                      active ? 'text-sky-100' : 'text-slate-400'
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
                data-testid="drive-tag-filter-clear"
                onClick={() => setSelectedTags([])}
                className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>{lang === 'id' ? 'Reset Filter' : 'Clear Filter'}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Batch Multi-Select Action Bar */}
      {selectedDocs.length > 0 && section !== 'trash' && (
        <div
          data-testid="drive-batch-bar"
          className="bg-sky-600 text-white rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm"
        >
          <div className="flex items-center gap-2 text-xs font-semibold">
            <CheckSquare className="w-4 h-4 shrink-0" />
            <span>
              {selectedDocs.length} {lang === 'id' ? 'berkas dipilih' : 'selected'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => startMoveFolder(selectedDocs)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-medium cursor-pointer"
            >
              <FolderInput className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Pindah Folder' : 'Move Folder'}</span>
            </button>
            <button
              type="button"
              onClick={() => startMoveBucket(selectedDocs)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-medium cursor-pointer"
            >
              <FolderSync className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Pindah ke Ember' : 'Move to Bucket'}</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                await onBatchDeleteDocs(selectedDocs);
                setSelectedIds(new Set());
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-600 text-xs font-medium cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Recycle Bin' : 'Move to Bin'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-2 py-1.5 rounded-lg hover:bg-white/15 text-xs cursor-pointer"
            >
              {lang === 'id' ? 'Batal' : 'Clear'}
            </button>
          </div>
        </div>
      )}

      {/* Main Split Workspace: Left Navigation Sidebar + File/Asset Browser + Sticky/Drawer Detail Inspector */}
      <div className="flex flex-col lg:flex-row items-start gap-4">
        {/* Dedicated Left Navigation Sidebar for VZ Data (auto-collapses when Info Detail is open on < 2xl so center stays spacious) */}
        <aside
          data-testid="drive-left-sidebar"
          aria-label={lang === 'id' ? 'Navigasi VZ Data' : 'VZ Data Navigation'}
          className={`${
            inspectorOpen ? 'hidden 2xl:block' : 'hidden xl:block'
          } w-60 shrink-0 bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] rounded-xl p-3 space-y-3 xl:sticky xl:top-[4.5rem] xl:max-h-[calc(100dvh-5.5rem)] xl:overflow-y-auto`}
        >
          <div className="px-2 pt-0.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {lang === 'id' ? 'Navigasi Drive' : 'Drive Sections'}
            </span>
            <span className="font-mono text-[10px] text-slate-400">{DATA_SUBDOMAIN_HOST}</span>
          </div>
          <nav className="space-y-1">
            {sectionItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={`sidebar-${item.id}`}
                  type="button"
                  data-testid={`drive-sidebar-${item.id}`}
                  onClick={() => switchSection(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold border border-sky-200/80 dark:border-sky-500/30'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1C202B] border border-transparent'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums opacity-75 shrink-0">
                    {item.count}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Virtual Path Quick Reference for /assets & /fonts */}
          <div className="pt-2 border-t border-slate-100 dark:border-[#1E222D] px-2 space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {lang === 'id' ? 'Path Virtual Terpadu' : 'Unified Virtual Paths'}
            </div>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => switchSection('assets')}
                className="px-2 py-0.5 rounded bg-slate-100 dark:bg-[#1C202B] hover:bg-sky-50 dark:hover:bg-sky-500/15 font-mono text-[10px] text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                /assets ({workspaceAssets.length})
              </button>
              <button
                type="button"
                onClick={() => switchSection('fonts')}
                className="px-2 py-0.5 rounded bg-slate-100 dark:bg-[#1C202B] hover:bg-sky-50 dark:hover:bg-sky-500/15 font-mono text-[10px] text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                /fonts ({customFonts.length})
              </button>
            </div>
          </div>
        </aside>

        <div className="flex-1 min-w-0 w-full space-y-4">
          {section === 'assets' || section === 'fonts' ? (
            <div data-testid={`drive-unified-${section}-panel`}>
              <WorkspaceAssetsFontsPanel
                lang={lang}
                initialSubTab={section === 'fonts' ? 'fonts' : 'assets'}
                onSubTabChange={(sub) => setSection(sub)}
                onOpenRecycleBin={() => switchSection('trash')}
              />
            </div>
          ) : (
            <>
          {/* Folder Cards Grid (Primary focus in My Drive Root — spacious cards with 2-line readable titles) */}
          {section === 'my_drive' && !activeFolder && folderStats.length > 0 && viewMode !== 'tree' && (
            <section
              data-testid="drive-folders-section"
              aria-label={lang === 'id' ? 'Folder Saya' : 'Folders'}
              className="space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {lang === 'id' ? `Folder (${folderStats.length})` : `Folders (${folderStats.length})`}
                </h2>
                {folderStats.length > 12 && (
                  <button
                    type="button"
                    data-testid="drive-toggle-all-folders-btn"
                    onClick={() => setShowAllFolders((v) => !v)}
                    className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    {showAllFolders
                      ? lang === 'id'
                        ? 'Ringkas Folder'
                        : 'Show Fewer Folders'
                      : lang === 'id'
                      ? `Lihat Semua ${folderStats.length} Folder`
                      : `Show All ${folderStats.length} Folders`}
                  </button>
                )}
              </div>
              <div
                className={`grid gap-3 ${
                  inspectorOpen
                    ? 'grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                }`}
              >
                {(showAllFolders ? folderStats : folderStats.slice(0, 12)).map((f) => (
                  <div
                    key={f.name}
                    data-testid={`drive-folder-card-${f.name}`}
                    className="group bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:border-sky-400 dark:hover:border-sky-500/50 rounded-xl px-3.5 py-3 min-h-[68px] flex items-start justify-between gap-2.5 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => setActiveFolder(f.name)}
                      title={f.name}
                      className="flex items-start gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <span className="w-9 h-9 rounded-lg bg-sky-50 dark:bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 mt-0.5">
                        <Folder className="w-4.5 h-4.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-semibold leading-snug text-slate-900 dark:text-white line-clamp-2 break-words">
                          {f.name}
                        </div>
                        <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {f.count} {lang === 'id' ? 'berkas' : 'files'} · {formatStorageBytes(f.totalBytes)}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenameFolderTarget(f.name);
                        setRenameFolderInput(f.name);
                      }}
                      aria-label={`${lang === 'id' ? 'Ganti nama folder' : 'Rename folder'} ${f.name}`}
                      title={lang === 'id' ? 'Ganti nama folder' : 'Rename folder'}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B] opacity-70 group-hover:opacity-100 shrink-0 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Shared Buckets Strip (Shown in Shared Buckets section) */}
          {section === 'shared_buckets' && (
            <section aria-label={lang === 'id' ? 'Daftar Ember Bersama' : 'Shared Buckets'} className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {lang === 'id'
                    ? `Ember Bersama (${sharedBuckets.length})`
                    : `Shared Buckets (${sharedBuckets.length})`}
                </h2>
                <button
                  type="button"
                  onClick={onOpenBucketsManager}
                  className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  {lang === 'id' ? 'Kelola Anggota & Buat Ember →' : 'Manage Members & Create Bucket →'}
                </button>
              </div>
              {sharedBuckets.length === 0 ? (
                <div className="bg-white dark:bg-[#13161C] border border-dashed border-slate-300 dark:border-[#2A3040] rounded-xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'id'
                    ? 'Belum ada Ember Bersama. Buat Ember Bersama untuk mengelompokkan berkas kolaborasi tim.'
                    : 'No Shared Buckets yet. Create a Shared Bucket to collaborate with your team.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {sharedBuckets.map((bucket) => {
                    const count = documents.filter((d) => d.sharedBucketId === bucket.id).length;
                    const active = activeBucketId === bucket.id;
                    return (
                      <button
                        key={bucket.id}
                        type="button"
                        onClick={() => setActiveBucketId(active ? null : bucket.id)}
                        className={`text-left rounded-xl p-3 border transition-colors cursor-pointer ${
                          active
                            ? 'bg-sky-50 dark:bg-sky-500/15 border-sky-400 dark:border-sky-500/50'
                            : 'bg-white dark:bg-[#13161C] border-slate-200 dark:border-[#232732] hover:border-sky-300'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: bucket.color || '#0284c7' }}
                          />
                          <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {bucket.name}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-1">
                          {bucket.description || (lang === 'id' ? 'Ruang kolaborasi tim' : 'Team collaboration bucket')}
                        </p>
                        <div className="mt-2 font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {count} {lang === 'id' ? 'berkas' : 'files'} · {bucket.memberEmails.length} email · {bucket.memberGroupIds.length} grup
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Contextual Section Label above File List (My Drive Root Uncategorized Files or Quick Access) */}
          {!loading && section === 'my_drive' && !activeFolder && viewMode !== 'tree' && visibleDocs.length > 0 && (
            <div className="flex items-center justify-between gap-2 pt-1">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {isMyDriveRootUncategorizedView
                  ? lang === 'id'
                    ? `Berkas Tanpa Folder (${visibleDocs.length})`
                    : `Uncategorized Files (${visibleDocs.length})`
                  : lang === 'id'
                  ? `Hasil Pencarian & Filter (${visibleDocs.length})`
                  : `Filtered Results (${visibleDocs.length})`}
              </h2>
              {isMyDriveRootUncategorizedView && (
                <button
                  type="button"
                  onClick={() => switchSection('quick_access')}
                  className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  {lang === 'id' ? 'Lihat Semua di Akses Cepat →' : 'View All in Quick Access →'}
                </button>
              )}
            </div>
          )}

          {/* Files Section */}
          {loading ? (
            <div className="bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] rounded-xl p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {lang === 'id' ? 'Memuat daftar berkas VZ Data...' : 'Loading VZ Data files...'}
            </div>
          ) : visibleDocs.length === 0 ? (
            isMyDriveRootUncategorizedView && folderStats.length > 0 ? (
              <div
                data-testid="drive-my-drive-root-clean-banner"
                className="bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] rounded-xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {lang === 'id'
                      ? 'Semua berkas sudah tertata rapi di dalam folder'
                      : 'All files are neatly organized inside folders'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {lang === 'id'
                      ? 'Buka salah satu folder di atas untuk melihat isinya, atau gunakan tab Akses Cepat untuk melihat seluruh berkas sekaligus.'
                      : 'Open any folder above to browse its files, or switch to Quick Access to see every file at once.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchSection('quick_access')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/30 text-sky-700 dark:text-sky-300 text-xs font-semibold hover:bg-sky-100 dark:hover:bg-sky-500/25 transition-colors cursor-pointer shrink-0"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Buka Akses Cepat' : 'Open Quick Access'}</span>
                </button>
              </div>
            ) : (
              <div className="bg-white dark:bg-[#13161C] border border-dashed border-slate-300 dark:border-[#2A3040] rounded-xl p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {section === 'trash'
                    ? lang === 'id'
                      ? 'Recycle Bin kosong'
                      : 'Recycle Bin is empty'
                    : lang === 'id'
                    ? 'Tidak ada berkas di tampilan ini'
                    : 'No files match this view'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'id'
                    ? 'Ubah filter pencarian atau buat berkas baru dari 17 aplikasi VZ Desk.'
                    : 'Adjust filters or create a new document from any of the 17 VZ Desk apps.'}
                </p>
              </div>
            )
          ) : viewMode === 'list' ? (
            /* Detail Table View (Google Drive Style, adapts columns cleanly when Info Detail is open) */
            <div className="bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] rounded-xl overflow-visible">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#232732] text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-[#FAFAFA] dark:bg-[#0E1117]">
                      {section !== 'trash' && (
                        <th className="py-2.5 pl-3 pr-1 w-9">
                          <button
                            type="button"
                            onClick={toggleSelectAll}
                            aria-label={lang === 'id' ? 'Pilih semua berkas' : 'Select all files'}
                            className="p-1 text-slate-500 hover:text-sky-600 cursor-pointer"
                          >
                            {selectedDocs.length === visibleDocs.length && visibleDocs.length > 0 ? (
                              <CheckSquare className="w-4 h-4 text-sky-600" />
                            ) : (
                              <Square className="w-4 h-4" />
                            )}
                          </button>
                        </th>
                      )}
                      <th className="py-2.5 px-3">{lang === 'id' ? 'Nama Berkas' : 'Name'}</th>
                      <th
                        className={`py-2.5 px-3 ${
                          inspectorOpen ? 'hidden 2xl:table-cell' : 'hidden md:table-cell'
                        }`}
                      >
                        {lang === 'id' ? 'Lokasi / Ember' : 'Location / Bucket'}
                      </th>
                      <th
                        className={`py-2.5 px-3 ${
                          inspectorOpen ? 'hidden 2xl:table-cell' : 'hidden lg:table-cell'
                        }`}
                      >
                        {lang === 'id' ? 'Akses' : 'Access'}
                      </th>
                      <th className="py-2.5 px-3 hidden sm:table-cell">{lang === 'id' ? 'Diubah' : 'Modified'}</th>
                      <th
                        className={`py-2.5 px-3 text-right ${
                          inspectorOpen ? 'hidden 2xl:table-cell' : 'hidden xl:table-cell'
                        }`}
                      >
                        {lang === 'id' ? 'Ukuran' : 'Size'}
                      </th>
                      <th className="py-2.5 px-3 text-right">{lang === 'id' ? 'Aksi' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1E222D] text-xs">
                    {visibleDocs.map((doc) => {
                      const appSpec = APP_MAP.get(doc.type);
                      const bucket = findBucketForDocument(doc, sharedBuckets);
                      const vis = visibilityLabel(doc.sharing.visibility, lang);
                      const sizeBytes = estimateDocumentSizeBytes(doc);
                      const isSelected = selectedIds.has(doc.id);
                      const isInspected = inspectorOpen && inspectedDoc?.id === doc.id;
                      const isComm = COMM_DOC_TYPES.has(doc.type);

                      return (
                        <tr
                          key={doc.id}
                          data-testid={`drive-row-${doc.id}`}
                          onClick={() => openInspectorFor(doc)}
                          onDoubleClick={() => {
                            if (section !== 'trash') onOpenDocument(doc);
                          }}
                          className={`transition-colors cursor-pointer select-none ${
                            isInspected
                              ? 'bg-sky-50/80 dark:bg-sky-500/15'
                              : isSelected
                              ? 'bg-blue-50/50 dark:bg-blue-500/5'
                              : 'hover:bg-slate-50/80 dark:hover:bg-[#181C25]'
                          }`}
                        >
                          {section !== 'trash' && (
                            <td className="py-2.5 pl-3 pr-1" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => toggleSelectDoc(doc.id)}
                                aria-label={`${lang === 'id' ? 'Pilih' : 'Select'} ${doc.title}`}
                                className="p-1 text-slate-400 hover:text-sky-600 cursor-pointer"
                              >
                                {isSelected ? (
                                  <CheckSquare className="w-4 h-4 text-sky-600" />
                                ) : (
                                  <Square className="w-4 h-4" />
                                )}
                              </button>
                            </td>
                          )}

                          <td className="py-2.5 px-3 min-w-[180px] max-w-[380px]">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-[#1C202B] text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                                <ServiceIcon name={appSpec?.iconName || 'FileText'} className="w-4 h-4" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openInspectorFor(doc);
                                    }}
                                    onDoubleClick={(e) => {
                                      e.stopPropagation();
                                      if (section !== 'trash') onOpenDocument(doc);
                                    }}
                                    title={
                                      lang === 'id'
                                        ? '1× klik untuk Detail & Aktivitas · 2× klik untuk membuka'
                                        : '1× click for Details & Activity · 2× click to open'
                                    }
                                    className="font-semibold text-slate-900 dark:text-white hover:text-sky-600 dark:hover:text-sky-400 truncate text-left cursor-pointer"
                                  >
                                    {doc.title}
                                  </button>
                                  {doc.starred && (
                                    <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                                  )}
                                  {isComm && (
                                    <span
                                      title="Terenkripsi Tambahan AES-256-GCM"
                                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono text-[9px] shrink-0"
                                    >
                                      <Lock className="w-2.5 h-2.5" />
                                      AES-256
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono min-w-0">
                                  <span className="shrink-0">{appSpec?.name[lang] || doc.type}</span>
                                  <span>·</span>
                                  <span className="truncate">{doc.ownerName || doc.ownerEmail || 'VZ Desk'}</span>
                                  {inspectorOpen && !isRootWorkspaceFolder(doc.folder) && (
                                    <>
                                      <span className="2xl:hidden">·</span>
                                      <span className="inline-flex 2xl:hidden items-center gap-1 text-slate-500 dark:text-slate-400 truncate">
                                        <Folder className="w-3 h-3 shrink-0" />
                                        <span className="truncate">{doc.folder}</span>
                                      </span>
                                    </>
                                  )}
                                </div>
                                {(() => {
                                  const rowTags = sanitizeDocumentTags(doc.tags);
                                  if (rowTags.length === 0) return null;
                                  return (
                                    <div className="mt-1 flex flex-wrap items-center gap-1">
                                      {rowTags.map((tag) => {
                                        const active = selectedTags.some(
                                          (t) => t.toLowerCase() === tag.toLowerCase()
                                        );
                                        return (
                                          <button
                                            key={tag}
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              toggleSelectedTag(tag);
                                            }}
                                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                                              active
                                                ? 'bg-sky-600 text-white border-sky-600'
                                                : 'bg-slate-100 dark:bg-[#1C212C] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#2A3040] hover:border-sky-400'
                                            }`}
                                          >
                                            #{tag}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  );
                                })()}
                              </div>
                            </div>
                          </td>

                          <td
                            className={`py-2.5 px-3 ${
                              inspectorOpen ? 'hidden 2xl:table-cell' : 'hidden md:table-cell'
                            }`}
                          >
                            <div className="flex flex-col gap-1">
                              <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 truncate max-w-[160px]">
                                <Folder className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="truncate">
                                  {isRootWorkspaceFolder(doc.folder)
                                    ? lang === 'id'
                                      ? 'Tanpa Folder'
                                      : 'Drive Root'
                                    : doc.folder}
                                </span>
                              </span>
                              {bucket && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 w-fit max-w-[160px] truncate">
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: bucket.color || '#0284c7' }}
                                  />
                                  <span className="truncate">{bucket.name}</span>
                                </span>
                              )}
                            </div>
                          </td>

                          <td
                            className={`py-2.5 px-3 ${
                              inspectorOpen ? 'hidden 2xl:table-cell' : 'hidden lg:table-cell'
                            }`}
                          >
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-medium ${vis.cls}`}>
                              {vis.label}
                            </span>
                          </td>

                          <td className="py-2.5 px-3 hidden sm:table-cell font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                            {section === 'trash'
                              ? `${getRecycleBinDaysRemaining(doc)} ${lang === 'id' ? 'hari lagi' : 'd left'}`
                              : formatShortDate(doc.updatedAt, lang)}
                          </td>

                          <td
                            className={`py-2.5 px-3 text-right font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums ${
                              inspectorOpen ? 'hidden 2xl:table-cell' : 'hidden xl:table-cell'
                            }`}
                          >
                            {formatStorageBytes(sizeBytes)}
                          </td>

                          <td
                            className="py-2.5 px-3 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {section === 'trash' ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void onRestoreTrashedDoc(doc.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium hover:bg-emerald-100 cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>{lang === 'id' ? 'Pulihkan' : 'Restore'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void onPermanentDeleteDoc(doc.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[11px] font-medium hover:bg-rose-100 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>{lang === 'id' ? 'Hapus Permanen' : 'Delete Forever'}</span>
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-0.5 sm:gap-1 relative">
                                <button
                                  type="button"
                                  onClick={() => onOpenDocument(doc)}
                                  aria-label={`${lang === 'id' ? 'Buka' : 'Open'} ${doc.title}`}
                                  title={lang === 'id' ? 'Buka di Editor' : 'Open in Editor'}
                                  className="p-1.5 rounded-md text-slate-500 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </button>
                                {onOpenVersionHistory && doc.type !== 'chat' && (
                                  <button
                                    type="button"
                                    data-testid={`drive-row-history-${doc.id}`}
                                    onClick={() => onOpenVersionHistory(doc)}
                                    aria-label={`${lang === 'id' ? 'Riwayat versi' : 'Version history'} ${doc.title}`}
                                    title={lang === 'id' ? 'Riwayat & Pratinjau Versi' : 'Version History & Preview'}
                                    className={`p-1.5 rounded-md text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer ${
                                      inspectorOpen ? 'hidden 2xl:inline-flex' : 'inline-flex'
                                    }`}
                                  >
                                    <History className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openInspectorFor(doc)}
                                  aria-label={`Info detail ${doc.title}`}
                                  title={lang === 'id' ? 'Info & Detail' : 'Details & Info'}
                                  className={`p-1.5 rounded-md text-slate-500 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer ${
                                    isInspected ? 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-500/15' : ''
                                  }`}
                                >
                                  <Info className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onOpenShareModal(doc)}
                                  aria-label={`${lang === 'id' ? 'Bagikan' : 'Share'} ${doc.title}`}
                                  title={lang === 'id' ? 'Berbagi & Publikasi' : 'Share & Publish'}
                                  className={`p-1.5 rounded-md text-slate-500 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer ${
                                    inspectorOpen ? 'hidden 2xl:inline-flex' : 'inline-flex'
                                  }`}
                                >
                                  <Share2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpenMenuDocId((cur) => (cur === doc.id ? null : doc.id))
                                  }
                                  aria-label={`${lang === 'id' ? 'Menu aksi untuk' : 'Actions for'} ${doc.title}`}
                                  className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                                >
                                  <MoreVertical className="w-3.5 h-3.5" />
                                </button>

                                {openMenuDocId === doc.id && (
                                  <div
                                    role="menu"
                                    className="absolute right-0 top-8 z-40 w-56 rounded-xl bg-white dark:bg-[#171B24] border border-slate-200 dark:border-[#2A3040] shadow-xl py-1.5 text-left"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuDocId(null);
                                        onOpenDocument(doc);
                                      }}
                                      className="w-full px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#232836] flex items-center gap-2 cursor-pointer"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                      <span>{lang === 'id' ? 'Buka di Editor' : 'Open in Editor'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openInspectorFor(doc)}
                                      className="w-full px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#232836] flex items-center gap-2 cursor-pointer"
                                    >
                                      <Info className="w-3.5 h-3.5" />
                                      <span>{lang === 'id' ? 'Info & Detail' : 'Details & Activity'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => startRename(doc)}
                                      className="w-full px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#232836] flex items-center gap-2 cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                      <span>{lang === 'id' ? 'Ganti Nama' : 'Rename'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => startMoveFolder([doc])}
                                      className="w-full px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#232836] flex items-center gap-2 cursor-pointer"
                                    >
                                      <FolderInput className="w-3.5 h-3.5" />
                                      <span>{lang === 'id' ? 'Pindah ke Folder' : 'Move to Folder'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => startMoveBucket([doc])}
                                      className="w-full px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#232836] flex items-center gap-2 cursor-pointer"
                                    >
                                      <FolderSync className="w-3.5 h-3.5" />
                                      <span>{lang === 'id' ? 'Pindah ke Ember Bersama' : 'Move to Shared Bucket'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuDocId(null);
                                        onOpenShareModal(doc);
                                      }}
                                      className="w-full px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#232836] flex items-center gap-2 cursor-pointer"
                                    >
                                      <Share2 className="w-3.5 h-3.5" />
                                      <span>{lang === 'id' ? 'Berbagi & Izin' : 'Share & Permissions'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleCopyFileLink(doc)}
                                      className="w-full px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#232836] flex items-center gap-2 cursor-pointer"
                                    >
                                      <Link2 className="w-3.5 h-3.5" />
                                      <span>{lang === 'id' ? 'Salin Tautan' : 'Copy Link'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuDocId(null);
                                        void downloadDeskNativePackage(doc)
                                          .then((res) =>
                                            onNotify(
                                              lang === 'id'
                                                ? `Berkas offline ${res.fileName} berhasil diunduh.`
                                                : `Downloaded offline file ${res.fileName}.`
                                            )
                                          )
                                          .catch((err) =>
                                            onNotify(
                                              err instanceof Error ? err.message : 'Gagal mengunduh berkas .vz*.'
                                            )
                                          );
                                      }}
                                      className="w-full px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#232836] flex items-center gap-2 cursor-pointer"
                                    >
                                      <FileArchive className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                                      <span>
                                        {lang === 'id'
                                          ? `Unduh Offline (${getVzFileFormat(doc.type).extension})`
                                          : `Download Offline (${getVzFileFormat(doc.type).extension})`}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuDocId(null);
                                        const res = downloadDeskCloudShortcut(doc);
                                        onNotify(
                                          lang === 'id'
                                            ? `Pintasan ${res.fileName} diunduh (${res.subdomain}).`
                                            : `Shortcut ${res.fileName} downloaded (${res.subdomain}).`
                                        );
                                      }}
                                      className="w-full px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#232836] flex items-center gap-2 cursor-pointer"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                      <span>
                                        {lang === 'id'
                                          ? `Pintasan Cloud (${VZ_SHORTCUT_EXTENSION})`
                                          : `Cloud Shortcut (${VZ_SHORTCUT_EXTENSION})`}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuDocId(null);
                                        void onDuplicateDocument(doc);
                                      }}
                                      className="w-full px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#232836] flex items-center gap-2 cursor-pointer"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                      <span>{lang === 'id' ? 'Duplikat' : 'Make a Copy'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuDocId(null);
                                        void onToggleStar(doc);
                                      }}
                                      className="w-full px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#232836] flex items-center gap-2 cursor-pointer"
                                    >
                                      <Star className="w-3.5 h-3.5" />
                                      <span>
                                        {doc.starred
                                          ? lang === 'id'
                                            ? 'Hapus Bintang'
                                            : 'Remove Star'
                                          : lang === 'id'
                                          ? 'Bintangi'
                                          : 'Add Star'}
                                      </span>
                                    </button>
                                    <div className="my-1 border-t border-slate-100 dark:border-[#232732]" />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuDocId(null);
                                        void onDeleteDocument(doc);
                                      }}
                                      className="w-full px-3 py-1.5 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 flex items-center gap-2 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>{lang === 'id' ? 'Pindah ke Recycle Bin' : 'Move to Recycle Bin'}</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : viewMode === 'grid' ? (
            /* Grid Cards View */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
              {visibleDocs.map((doc) => {
                const appSpec = APP_MAP.get(doc.type);
                const bucket = findBucketForDocument(doc, sharedBuckets);
                const vis = visibilityLabel(doc.sharing.visibility, lang);
                const isSelected = selectedIds.has(doc.id);
                const isInspectedCard = inspectorOpen && inspectedDoc?.id === doc.id;
                return (
                  <div
                    key={doc.id}
                    onClick={() => openInspectorFor(doc)}
                    onDoubleClick={() => {
                      if (section !== 'trash') onOpenDocument(doc);
                    }}
                    className={`bg-white dark:bg-[#13161C] border rounded-xl p-3.5 flex flex-col justify-between gap-3 transition-colors cursor-pointer ${
                      isInspectedCard
                        ? 'border-sky-500 ring-2 ring-sky-500/25 bg-sky-50/30 dark:bg-sky-500/10'
                        : isSelected
                        ? 'border-sky-500 ring-2 ring-sky-500/20'
                        : 'border-slate-200 dark:border-[#232732] hover:border-sky-300 dark:hover:border-sky-500/40'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {section !== 'trash' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSelectDoc(doc.id);
                              }}
                              aria-label={`${lang === 'id' ? 'Pilih' : 'Select'} ${doc.title}`}
                              className="text-slate-400 hover:text-sky-600 cursor-pointer shrink-0"
                            >
                              {isSelected ? (
                                <CheckSquare className="w-4 h-4 text-sky-600" />
                              ) : (
                                <Square className="w-4 h-4" />
                              )}
                            </button>
                          )}
                          <span className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#1C202B] text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                            <ServiceIcon name={appSpec?.iconName || 'FileText'} className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openInspectorFor(doc);
                              }}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                if (section !== 'trash') onOpenDocument(doc);
                              }}
                              className="text-xs font-semibold text-slate-900 dark:text-white hover:text-sky-600 truncate block max-w-full text-left cursor-pointer"
                            >
                              {doc.title}
                            </button>
                            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                              {appSpec?.name[lang] || doc.type} · {formatStorageBytes(estimateDocumentSizeBytes(doc))}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onToggleStar(doc);
                          }}
                          aria-label={`Star ${doc.title}`}
                          className="p-1 text-slate-400 hover:text-amber-500 cursor-pointer shrink-0"
                        >
                          <Star className={`w-3.5 h-3.5 ${doc.starred ? 'text-amber-500 fill-amber-400' : ''}`} />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#1C202B] text-slate-600 dark:text-slate-300">
                          <Folder className="w-3 h-3" />
                          {doc.folder || 'Workspace'}
                        </span>
                        {bucket && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300">
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: bucket.color || '#0284c7' }}
                            />
                            {bucket.name}
                          </span>
                        )}
                        <span className={`px-1.5 py-0.5 rounded border ${vis.cls}`}>{vis.label}</span>
                      </div>
                      {(() => {
                        const cardTags = sanitizeDocumentTags(doc.tags);
                        if (cardTags.length === 0) return null;
                        return (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            {cardTags.map((tag) => {
                              const active = selectedTags.some(
                                (t) => t.toLowerCase() === tag.toLowerCase()
                              );
                              return (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleSelectedTag(tag);
                                  }}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-sky-600 text-white border-sky-600'
                                      : 'bg-slate-100 dark:bg-[#1C212C] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#2A3040] hover:border-sky-400'
                                  }`}
                                >
                                  #{tag}
                                </button>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-[#1E222D] flex items-center justify-between gap-1 text-[11px]">
                      <span className="font-mono text-[10px] text-slate-400">
                        {formatShortDate(doc.updatedAt, lang)}
                      </span>
                      {section === 'trash' ? (
                        <button
                          type="button"
                          onClick={() => void onRestoreTrashedDoc(doc.id)}
                          className="px-2 py-1 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-medium cursor-pointer"
                        >
                          {lang === 'id' ? 'Pulihkan' : 'Restore'}
                        </button>
                      ) : (
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => openInspectorFor(doc)}
                            title={lang === 'id' ? 'Info Detail' : 'Details'}
                            className="p-1.5 rounded text-slate-500 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                          >
                            <Info className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startRename(doc)}
                            title={lang === 'id' ? 'Ganti Nama' : 'Rename'}
                            className="p-1.5 rounded text-slate-500 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startMoveFolder([doc])}
                            title={lang === 'id' ? 'Pindah Folder' : 'Move Folder'}
                            className="p-1.5 rounded text-slate-500 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                          >
                            <FolderInput className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startMoveBucket([doc])}
                            title={lang === 'id' ? 'Pindah ke Ember' : 'Move to Bucket'}
                            className="p-1.5 rounded text-slate-500 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                          >
                            <FolderSync className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenShareModal(doc)}
                            title={lang === 'id' ? 'Bagikan' : 'Share'}
                            className="p-1.5 rounded text-slate-500 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Folder Tree View */
            <div className="space-y-2.5">
              {groupedForTree.map(([folderName, folderDocs]) => {
                const isCollapsed = Boolean(collapsedTreeFolders[folderName]);
                return (
                  <div
                    key={folderName}
                    className="bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] rounded-xl overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedTreeFolders((prev) => ({
                          ...prev,
                          [folderName]: !prev[folderName],
                        }))
                      }
                      className="w-full px-4 py-2.5 bg-[#FAFAFA] dark:bg-[#0E1117] flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        {isCollapsed ? (
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-400" />
                        )}
                        <Folder className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                        <span>{folderName}</span>
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {folderDocs.length} {lang === 'id' ? 'berkas' : 'files'}
                      </span>
                    </button>
                    {!isCollapsed && (
                      <div className="divide-y divide-slate-100 dark:divide-[#1E222D]">
                        {folderDocs.map((doc) => {
                          const appSpec = APP_MAP.get(doc.type);
                          const bucket = findBucketForDocument(doc, sharedBuckets);
                          return (
                            <div
                              key={doc.id}
                              className="px-4 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-[#181C25]"
                            >
                              <button
                                type="button"
                                onClick={() => onOpenDocument(doc)}
                                className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                              >
                                <ServiceIcon
                                  name={appSpec?.iconName || 'FileText'}
                                  className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0"
                                />
                                <span className="font-medium text-slate-900 dark:text-white truncate">
                                  {doc.title}
                                </span>
                                {bucket && (
                                  <span className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px] shrink-0">
                                    {bucket.name}
                                  </span>
                                )}
                              </button>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openInspectorFor(doc)}
                                  className="p-1 text-slate-500 hover:text-sky-600 cursor-pointer"
                                  title="Info Detail"
                                >
                                  <Info className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startRename(doc)}
                                  className="p-1 text-slate-500 hover:text-sky-600 cursor-pointer"
                                  title="Ganti Nama"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startMoveBucket([doc])}
                                  className="p-1 text-slate-500 hover:text-sky-600 cursor-pointer"
                                  title="Pindah ke Ember"
                                >
                                  <FolderSync className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Trashed Assets (/assets) & Custom Fonts (/fonts) inside VZ Data Recycle Bin */}
          {section === 'trash' && (trashedAssets.length > 0 || trashedFonts.length > 0) && (
            <div
              data-testid="drive-trash-assets-fonts-section"
              className="bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] rounded-xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  {lang === 'id'
                    ? `Aset (/assets) & Font Kustom (/fonts) di Recycle Bin (${trashedAssets.length + trashedFonts.length})`
                    : `Trashed Assets (/assets) & Custom Fonts (/fonts) (${trashedAssets.length + trashedFonts.length})`}
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {trashedAssets.map((asset) => (
                  <div
                    key={asset.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {asset.fileName}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {asset.virtualPath} · {formatStorageBytes(asset.sizeBytes)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          restoreWorkspaceAsset(asset.id);
                          onNotify(
                            lang === 'id'
                              ? `Aset "${asset.fileName}" dipulihkan ke /assets.`
                              : `Asset "${asset.fileName}" restored to /assets.`
                          );
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{lang === 'id' ? 'Pulihkan' : 'Restore'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteWorkspaceAssetPermanently(asset.id);
                          onNotify(
                            lang === 'id'
                              ? `Aset "${asset.fileName}" dihapus permanen.`
                              : `Asset "${asset.fileName}" permanently deleted.`
                          );
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{lang === 'id' ? 'Hapus Permanen' : 'Delete Forever'}</span>
                      </button>
                    </div>
                  </div>
                ))}

                {trashedFonts.map((font) => (
                  <div
                    key={font.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {font.familyName}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {font.virtualPath || `/fonts/${font.fileName}`} · {font.format.toUpperCase()}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          restoreUserCustomFont(font.id);
                          onNotify(
                            lang === 'id'
                              ? `Font "${font.familyName}" dipulihkan ke /fonts.`
                              : `Font "${font.familyName}" restored to /fonts.`
                          );
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{lang === 'id' ? 'Pulihkan' : 'Restore'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteUserCustomFontPermanently(font.id);
                          onNotify(
                            lang === 'id'
                              ? `Font "${font.familyName}" dihapus permanen.`
                              : `Font "${font.familyName}" permanently deleted.`
                          );
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{lang === 'id' ? 'Hapus Permanen' : 'Delete Forever'}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
            </>
          )}
        </div>

        {/* Right-Hand Info & Detail Inspector (Viewport-Pinned Sticky on Desktop lg+, Fixed Slide-Over Drawer on Mobile/Tablet) */}
        {inspectorOpen && (
          <>
            <div
              aria-hidden="true"
              onClick={() => setInspectorOpen(false)}
              className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px] lg:hidden"
            />
            <aside
              data-testid="drive-detail-inspector"
              aria-label={lang === 'id' ? 'Panel Info & Detail Berkas' : 'File Info & Details Panel'}
              className="fixed inset-y-0 right-0 z-50 w-full max-w-md h-dvh flex flex-col bg-white dark:bg-[#13161C] border-l lg:border border-slate-200 dark:border-[#232732] shadow-2xl lg:shadow-none lg:rounded-xl overflow-hidden lg:sticky lg:top-[4.5rem] lg:inset-y-auto lg:right-auto lg:z-10 lg:w-[360px] xl:w-[390px] lg:max-w-none lg:h-auto lg:max-h-[calc(100dvh-5.5rem)] shrink-0"
            >
              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-2 bg-[#FAFAFA] dark:bg-[#0E1117] shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {inspectedDoc ? inspectedDoc.title : lang === 'id' ? 'Info & Detail' : 'Details'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectorOpen(false)}
                  aria-label={lang === 'id' ? 'Tutup panel info' : 'Close details panel'}
                  className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto">
              {!inspectedDoc ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'id'
                    ? 'Pilih salah satu berkas untuk melihat metadata lengkap, izin berbagi, Ember Bersama, dan riwayat aktivitas.'
                    : 'Select a file to inspect full metadata, sharing permissions, Shared Bucket assignment, and activity history.'}
                </div>
              ) : (
                (() => {
                  const appSpec = APP_MAP.get(inspectedDoc.type);
                  const bucket = findBucketForDocument(inspectedDoc, sharedBuckets);
                  const vis = visibilityLabel(inspectedDoc.sharing.visibility, lang);
                  const perms = evaluateSharePermissionsMatrix(inspectedDoc, 'viewer');
                  const isComm = COMM_DOC_TYPES.has(inspectedDoc.type);
                  const activity = inspectedDoc.activityLog || [];

                  return (
                    <div className="p-4 space-y-4">
                    {/* File Identity Card */}
                    <div className="flex items-start gap-3">
                      <span className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                        <ServiceIcon name={appSpec?.iconName || 'FileText'} className="w-5 h-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white break-words">
                          {inspectedDoc.title}
                        </h3>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                          {appSpec?.name[lang] || inspectedDoc.type} · {APP_SUBDOMAIN_MAP[inspectedDoc.type]}
                        </p>
                      </div>
                    </div>

                    {isComm && (
                      <div className="px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                        <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>
                          {lang === 'id'
                            ? 'Terenkripsi Tambahan (AES-256-GCM At-Rest) untuk kategori Komunikasi & Tim.'
                            : 'Additional AES-256-GCM At-Rest Encryption active for Communication & Team data.'}
                        </span>
                      </div>
                    )}

                    {/* Quick Actions */}
                    {!inspectedDoc.deletedAt && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenDocument(inspectedDoc)}
                          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{lang === 'id' ? 'Buka' : 'Open'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenShareModal(inspectedDoc)}
                          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] text-xs font-medium cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>{lang === 'id' ? 'Berbagi' : 'Share'}</span>
                        </button>
                        <button
                          type="button"
                          data-testid="inspector-rename-btn"
                          onClick={() => startRename(inspectedDoc)}
                          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] text-xs font-medium cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{lang === 'id' ? 'Ganti Nama' : 'Rename'}</span>
                        </button>
                        <button
                          type="button"
                          data-testid="inspector-move-bucket-btn"
                          onClick={() => startMoveBucket([inspectedDoc])}
                          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] text-xs font-medium cursor-pointer"
                        >
                          <FolderSync className="w-3.5 h-3.5" />
                          <span>{lang === 'id' ? 'Ember Bersama' : 'Move Bucket'}</span>
                        </button>
                        {onOpenVersionHistory && inspectedDoc.type !== 'chat' && (
                          <button
                            type="button"
                            data-testid="inspector-version-history-btn"
                            onClick={() => onOpenVersionHistory(inspectedDoc)}
                            className="col-span-2 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-500/20 text-xs font-semibold cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5" />
                            <span>
                              {lang === 'id'
                                ? 'Riwayat & Pratinjau Versi (Tanpa Batas)'
                                : 'Unlimited Version History & Preview'}
                            </span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* Inspector Sub-tabs */}
                    <div className="flex border-b border-slate-200 dark:border-[#232732] text-xs font-medium">
                      <button
                        type="button"
                        onClick={() => setInspectorTab('details')}
                        className={`flex-1 py-2 border-b-2 transition-colors cursor-pointer ${
                          inspectorTab === 'details'
                            ? 'border-sky-600 text-sky-600 dark:text-sky-400 font-semibold'
                            : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {lang === 'id' ? 'Detail & Metadata' : 'Details'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setInspectorTab('activity')}
                        className={`flex-1 py-2 border-b-2 transition-colors cursor-pointer ${
                          inspectorTab === 'activity'
                            ? 'border-sky-600 text-sky-600 dark:text-sky-400 font-semibold'
                            : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {lang === 'id' ? `Aktivitas (${activity.length})` : `Activity (${activity.length})`}
                      </button>
                    </div>

                    {inspectorTab === 'details' ? (
                      <dl className="space-y-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-slate-500 dark:text-slate-400">{lang === 'id' ? 'ID Berkas' : 'File ID'}</dt>
                          <dd className="font-mono text-[11px] text-slate-800 dark:text-slate-200">{inspectedDoc.id}</dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-slate-500 dark:text-slate-400">{lang === 'id' ? 'Pemilik' : 'Owner'}</dt>
                          <dd className="text-right font-medium text-slate-800 dark:text-slate-200 truncate max-w-[200px]">
                            {inspectedDoc.ownerName || user?.name || 'VZ Desk'}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-slate-500 dark:text-slate-400">{lang === 'id' ? 'Folder' : 'Folder'}</dt>
                          <dd className="flex items-center gap-1.5">
                            <span className="font-medium text-slate-800 dark:text-slate-200">
                              {inspectedDoc.folder || 'Workspace'}
                            </span>
                            {!inspectedDoc.deletedAt && (
                              <button
                                type="button"
                                onClick={() => startMoveFolder([inspectedDoc])}
                                className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                              >
                                {lang === 'id' ? 'Pindah' : 'Move'}
                              </button>
                            )}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-slate-500 dark:text-slate-400">{lang === 'id' ? 'Ember Bersama' : 'Shared Bucket'}</dt>
                          <dd className="flex items-center gap-1.5">
                            {bucket ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 font-medium">
                                <span
                                  className="w-2 h-2 rounded-full"
                                  style={{ backgroundColor: bucket.color || '#0284c7' }}
                                />
                                {bucket.name}
                              </span>
                            ) : (
                              <span className="text-slate-500 dark:text-slate-400">
                                {lang === 'id' ? 'Drive Pribadi' : 'Personal Drive'}
                              </span>
                            )}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-slate-500 dark:text-slate-400">{lang === 'id' ? 'Ukuran Estimasi' : 'Estimated Size'}</dt>
                          <dd className="font-mono text-[11px] tabular-nums text-slate-800 dark:text-slate-200">
                            {formatStorageBytes(estimateDocumentSizeBytes(inspectedDoc))}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-slate-500 dark:text-slate-400">{lang === 'id' ? 'Revisi' : 'Version'}</dt>
                          <dd className="font-mono text-[11px] tabular-nums text-slate-800 dark:text-slate-200">
                            v{inspectedDoc.version}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-slate-500 dark:text-slate-400">{lang === 'id' ? 'Dibuat' : 'Created'}</dt>
                          <dd className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                            {formatDateTime(inspectedDoc.createdAt, lang)}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-slate-500 dark:text-slate-400">{lang === 'id' ? 'Terakhir Diubah' : 'Modified'}</dt>
                          <dd className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                            {formatDateTime(inspectedDoc.updatedAt, lang)}
                          </dd>
                        </div>

                        {/* File Tags List & Inline Add / Edit / Delete inside Detail & Metadata */}
                        {(() => {
                          const docTags = sanitizeDocumentTags(inspectedDoc.tags);
                          const canEditTags = Boolean(onUpdateDocumentTags && !inspectedDoc.deletedAt);
                          const suggestedTags = workspaceTagCounts
                            .map((item) => item.tag)
                            .filter(
                              (t) => !docTags.some((dt) => dt.toLowerCase() === t.toLowerCase())
                            )
                            .slice(0, 6);

                          return (
                            <div
                              data-testid="drive-inspector-tags"
                              className="pt-2.5 border-t border-slate-100 dark:border-[#1E222D] space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <dt className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                  <Tag className="w-3.5 h-3.5" />
                                  <span>
                                    {lang === 'id'
                                      ? `Daftar Tag (${docTags.length})`
                                      : `Tags (${docTags.length})`}
                                  </span>
                                </dt>
                              </div>

                              {docTags.length === 0 ? (
                                <p className="text-[11px] text-slate-400 dark:text-slate-500 italic">
                                  {lang === 'id'
                                    ? 'Belum ada tag pada berkas ini.'
                                    : 'No tags on this file yet.'}
                                </p>
                              ) : (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {docTags.map((tag) => {
                                    const isActiveFilter = selectedTags.some(
                                      (s) => s.toLowerCase() === tag.toLowerCase()
                                    );
                                    const isRenaming =
                                      inspectorRenamingTag !== null &&
                                      inspectorRenamingTag.toLowerCase() === tag.toLowerCase();

                                    if (isRenaming && canEditTags) {
                                      return (
                                        <div
                                          key={tag}
                                          className="inline-flex items-center gap-1"
                                        >
                                          <input
                                            type="text"
                                            data-testid={`drive-inspector-tag-rename-input-${tag}`}
                                            value={inspectorRenameDraft}
                                            onChange={(e) => setInspectorRenameDraft(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                e.preventDefault();
                                                handleInspectorRenameTag(inspectedDoc, tag);
                                              } else if (e.key === 'Escape') {
                                                setInspectorRenamingTag(null);
                                                setInspectorRenameDraft('');
                                              }
                                            }}
                                            aria-label={
                                              lang === 'id' ? `Ubah tag ${tag}` : `Rename tag ${tag}`
                                            }
                                            autoFocus
                                            className="w-24 px-1.5 py-0.5 text-[11px] rounded border border-sky-500 bg-white dark:bg-[#0B0D11] text-slate-900 dark:text-white focus:outline-none"
                                          />
                                          <button
                                            type="button"
                                            data-testid={`drive-inspector-tag-rename-save-${tag}`}
                                            onClick={() => handleInspectorRenameTag(inspectedDoc, tag)}
                                            aria-label={lang === 'id' ? 'Simpan tag' : 'Save tag'}
                                            className="p-1 rounded bg-sky-600 text-white hover:bg-sky-700 cursor-pointer"
                                          >
                                            <Check className="w-3 h-3" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setInspectorRenamingTag(null);
                                              setInspectorRenameDraft('');
                                            }}
                                            aria-label={lang === 'id' ? 'Batal' : 'Cancel'}
                                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                                          >
                                            <X className="w-3 h-3" />
                                          </button>
                                        </div>
                                      );
                                    }

                                    return (
                                      <span
                                        key={tag}
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                                          isActiveFilter
                                            ? 'bg-sky-600 text-white border-sky-600'
                                            : 'bg-slate-100 dark:bg-[#1C212C] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-[#2A3040]'
                                        }`}
                                      >
                                        <button
                                          type="button"
                                          onClick={() => toggleSelectedTag(tag)}
                                          className="hover:underline cursor-pointer"
                                          title={
                                            lang === 'id'
                                              ? `Filter berkas dengan #${tag}`
                                              : `Filter files by #${tag}`
                                          }
                                        >
                                          #{tag}
                                        </button>
                                        {canEditTags && (
                                          <>
                                            <button
                                              type="button"
                                              data-testid={`drive-inspector-tag-rename-btn-${tag}`}
                                              onClick={() => {
                                                setInspectorRenamingTag(tag);
                                                setInspectorRenameDraft(tag);
                                              }}
                                              aria-label={
                                                lang === 'id' ? `Edit tag ${tag}` : `Edit tag ${tag}`
                                              }
                                              title={lang === 'id' ? 'Edit tag' : 'Edit tag'}
                                              className={`p-0.5 rounded cursor-pointer ${
                                                isActiveFilter
                                                  ? 'text-sky-100 hover:text-white'
                                                  : 'text-slate-400 hover:text-sky-600 dark:hover:text-sky-400'
                                              }`}
                                            >
                                              <Pencil className="w-2.5 h-2.5" />
                                            </button>
                                            <button
                                              type="button"
                                              data-testid={`drive-inspector-tag-delete-btn-${tag}`}
                                              onClick={() =>
                                                void onUpdateDocumentTags!(
                                                  inspectedDoc,
                                                  removeTagFromList(inspectedDoc.tags, tag)
                                                )
                                              }
                                              aria-label={
                                                lang === 'id' ? `Hapus tag ${tag}` : `Delete tag ${tag}`
                                              }
                                              title={lang === 'id' ? 'Hapus tag' : 'Delete tag'}
                                              className={`p-0.5 rounded cursor-pointer ${
                                                isActiveFilter
                                                  ? 'text-sky-100 hover:text-white'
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
                                </div>
                              )}

                              {canEditTags && (
                                <div className="space-y-1.5 pt-0.5">
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      data-testid="drive-inspector-tag-input"
                                      value={inspectorTagInput}
                                      onChange={(e) => setInspectorTagInput(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          handleInspectorAddTag(inspectedDoc);
                                        }
                                      }}
                                      placeholder={
                                        lang === 'id'
                                          ? 'Tambah tag baru (pisahkan koma)...'
                                          : 'Add new tag (comma-separated)...'
                                      }
                                      aria-label={
                                        lang === 'id' ? 'Tambah tag berkas' : 'Add file tag'
                                      }
                                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-[11px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                                    />
                                    <button
                                      type="button"
                                      data-testid="drive-inspector-tag-add-btn"
                                      disabled={!inspectorTagInput.trim()}
                                      onClick={() => handleInspectorAddTag(inspectedDoc)}
                                      className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                                    >
                                      <Plus className="w-3 h-3" />
                                      <span>{lang === 'id' ? 'Tambah' : 'Add'}</span>
                                    </button>
                                  </div>

                                  {suggestedTags.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1 text-[10px]">
                                      <span className="text-slate-400 mr-0.5">
                                        {lang === 'id' ? 'Tag tersedia:' : 'Existing:'}
                                      </span>
                                      {suggestedTags.map((st) => (
                                        <button
                                          key={st}
                                          type="button"
                                          onClick={() => handleInspectorAddTag(inspectedDoc, st)}
                                          className="px-1.5 py-0.5 rounded border border-dashed border-slate-300 dark:border-[#2C3344] text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:border-sky-400 cursor-pointer"
                                        >
                                          + #{st}
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        <div className="pt-2.5 border-t border-slate-100 dark:border-[#1E222D] space-y-2">
                          <div className="flex items-center justify-between">
                            <dt className="text-slate-500 dark:text-slate-400">{lang === 'id' ? 'Status Akses' : 'Access Policy'}</dt>
                            <span className={`px-2 py-0.5 rounded border text-[10px] font-medium ${vis.cls}`}>
                              {vis.label}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                            <div>
                              {lang === 'id' ? 'Akses SSO terdaftar:' : 'Granted SSO emails:'}{' '}
                              <span className="font-mono font-semibold">
                                {inspectedDoc.sharing.allowedEmails.length}
                              </span>{' '}
                              · {lang === 'id' ? 'Grup:' : 'Groups:'}{' '}
                              <span className="font-mono font-semibold">
                                {inspectedDoc.sharing.allowedGroupIds.length}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#1C202B] text-[10px]">
                                {perms.canDownload ? '✓' : '✕'} {lang === 'id' ? 'Unduh' : 'Download'}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#1C202B] text-[10px]">
                                {perms.canCopy ? '✓' : '✕'} {lang === 'id' ? 'Salin' : 'Copy'}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#1C202B] text-[10px]">
                                {perms.canCreateShortcut ? '✓' : '✕'} {lang === 'id' ? 'Pintasan' : 'Shortcut'}
                              </span>
                            </div>
                          </div>

                          {inspectedDoc.sharing.visibility === 'published' && inspectedDoc.sharing.publish?.slug && (
                            <div className="p-2 rounded-lg bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-300 truncate">
                                <Globe className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">view.vz.gay/{inspectedDoc.sharing.publish.slug}</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleCopyFileLink(inspectedDoc)}
                                className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline shrink-0 cursor-pointer"
                              >
                                {lang === 'id' ? 'Salin' : 'Copy'}
                              </button>
                            </div>
                          )}
                        </div>
                      </dl>
                    ) : (
                      <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                        {activity.length === 0 ? (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {lang === 'id' ? 'Belum ada catatan aktivitas.' : 'No activity recorded yet.'}
                          </p>
                        ) : (
                          activity.slice(0, 20).map((entry) => {
                            const canOpenVersion = Boolean(
                              onOpenVersionHistory && inspectedDoc.type !== 'chat'
                            );
                            return (
                              <div
                                key={entry.id}
                                className="p-2.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0E1117] border border-slate-200/80 dark:border-[#1E222D] text-xs space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                    {entry.actorName}
                                  </span>
                                  <span className="font-mono text-[10px] text-slate-400 shrink-0 tabular-nums">
                                    v{entry.version}
                                  </span>
                                </div>
                                <p className="text-slate-600 dark:text-slate-300">{entry.summary}</p>
                                {entry.detail && (
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {entry.detail}
                                  </p>
                                )}
                                <div className="flex items-center justify-between gap-2 pt-0.5">
                                  <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                                    {formatDateTime(entry.timestamp, lang)}
                                  </p>
                                  {canOpenVersion && onOpenVersionHistory && (
                                    <button
                                      type="button"
                                      data-testid={`inspector-activity-version-btn-${entry.id}`}
                                      onClick={() =>
                                        onOpenVersionHistory(
                                          inspectedDoc,
                                          entry.cowRevId,
                                          entry.version
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-500/20 text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                                    >
                                      <History className="w-3 h-3" />
                                      <span>{lang === 'id' ? 'Lihat Versi' : 'View Version'}</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                    </div>
                  );
                })()
              )}
              </div>
            </aside>
          </>
        )}
      </div>

      {/* Rename Document Modal */}
      {renameTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'id' ? 'Ganti Nama Berkas' : 'Rename File'}
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] rounded-xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {lang === 'id' ? 'Ganti Nama Berkas' : 'Rename File'}
              </h3>
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              data-testid="drive-rename-input"
              value={renameInput}
              onChange={(e) => setRenameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void submitRename();
              }}
              autoFocus
              maxLength={140}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {lang === 'id' ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="button"
                data-testid="drive-rename-submit-btn"
                onClick={() => void submitRename()}
                disabled={!renameInput.trim()}
                className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'id' ? 'Simpan Nama' : 'Save Name'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Move to Folder Modal */}
      {moveFolderTargets && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'id' ? 'Pindah ke Folder' : 'Move to Folder'}
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] rounded-xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {lang === 'id'
                  ? `Pindahkan ${moveFolderTargets.length} Berkas ke Folder`
                  : `Move ${moveFolderTargets.length} File(s) to Folder`}
              </h3>
              <button
                type="button"
                onClick={() => setMoveFolderTargets(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5 max-h-52 overflow-y-auto">
              {allFolderNames.map((folderName) => {
                const selected = !moveNewFolderInput.trim() && moveFolderSelection === folderName;
                return (
                  <button
                    key={folderName}
                    type="button"
                    onClick={() => {
                      setMoveFolderSelection(folderName);
                      setMoveNewFolderInput('');
                    }}
                    className={`w-full px-3 py-2 rounded-lg border text-left text-xs flex items-center justify-between cursor-pointer ${
                      selected
                        ? 'bg-sky-50 dark:bg-sky-500/15 border-sky-400 text-sky-700 dark:text-sky-300 font-semibold'
                        : 'border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <Folder className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {folderName === 'Workspace'
                          ? lang === 'id'
                            ? 'Workspace (Tanpa Folder / Akar Drive)'
                            : 'Workspace (Uncategorized / Drive Root)'
                          : folderName}
                      </span>
                    </span>
                    {selected && <Check className="w-4 h-4 shrink-0" />}
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-[#1E222D] space-y-1.5">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {lang === 'id' ? 'Atau buat folder tujuan baru:' : 'Or create a new target folder:'}
              </label>
              <input
                type="text"
                value={moveNewFolderInput}
                onChange={(e) => setMoveNewFolderInput(e.target.value)}
                placeholder={lang === 'id' ? 'Contoh: Proyek Q4 / Arsip' : 'e.g. Q4 Projects / Archive'}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMoveFolderTargets(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {lang === 'id' ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="button"
                data-testid="drive-move-folder-submit-btn"
                onClick={() => void submitMoveFolder()}
                className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'id' ? 'Pindahkan Sekarang' : 'Move Here'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Move to Shared Bucket Modal */}
      {moveBucketTargets && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'id' ? 'Pindah ke Ember Bersama' : 'Move to Shared Bucket'}
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] rounded-xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {lang === 'id'
                  ? `Pindah ${moveBucketTargets.length} Berkas ke Ember Bersama`
                  : `Move ${moveBucketTargets.length} File(s) to Shared Bucket`}
              </h3>
              <button
                type="button"
                onClick={() => setMoveBucketTargets(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              <button
                type="button"
                onClick={() => setMoveBucketSelection('')}
                className={`w-full px-3 py-2.5 rounded-lg border text-left text-xs flex items-center justify-between cursor-pointer ${
                  moveBucketSelection === ''
                    ? 'bg-sky-50 dark:bg-sky-500/15 border-sky-400 text-sky-700 dark:text-sky-300 font-semibold'
                    : 'border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B]'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <HardDrive className="w-4 h-4" />
                  <span>{lang === 'id' ? 'Drive Pribadi (Keluarkan dari Ember)' : 'Personal Drive (No Bucket)'}</span>
                </span>
                {moveBucketSelection === '' && <Check className="w-4 h-4" />}
              </button>

              {sharedBuckets.map((bucket) => {
                const selected = moveBucketSelection === bucket.id;
                return (
                  <button
                    key={bucket.id}
                    type="button"
                    onClick={() => setMoveBucketSelection(bucket.id)}
                    className={`w-full px-3 py-2.5 rounded-lg border text-left text-xs flex items-center justify-between cursor-pointer ${
                      selected
                        ? 'bg-sky-50 dark:bg-sky-500/15 border-sky-400 text-sky-700 dark:text-sky-300 font-semibold'
                        : 'border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: bucket.color || '#0284c7' }}
                      />
                      <span className="truncate">{bucket.name}</span>
                    </span>
                    {selected && <Check className="w-4 h-4 shrink-0" />}
                  </button>
                );
              })}

              {sharedBuckets.length === 0 && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 px-1 pt-1">
                  {lang === 'id'
                    ? 'Belum ada Ember Bersama. Buat terlebih dahulu di menu Ember Bersama.'
                    : 'No Shared Buckets available yet. Create one in Shared Buckets first.'}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMoveBucketTargets(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {lang === 'id' ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="button"
                data-testid="drive-move-bucket-submit-btn"
                onClick={() => void submitMoveBucket()}
                className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'id' ? 'Simpan Lokasi Ember' : 'Save Bucket Location'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Folder Modal */}
      {newFolderModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'id' ? 'Buat Folder Baru' : 'Create New Folder'}
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] rounded-xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {lang === 'id' ? 'Buat Folder Baru' : 'Create New Folder'}
              </h3>
              <button
                type="button"
                onClick={() => setNewFolderModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              data-testid="drive-new-folder-input"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitNewFolder();
              }}
              placeholder={lang === 'id' ? 'Nama folder (contoh: Skripsi, Keuangan 2026)' : 'Folder name (e.g. Research, Finance)'}
              autoFocus
              maxLength={80}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewFolderModalOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {lang === 'id' ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="button"
                data-testid="drive-new-folder-submit-btn"
                onClick={submitNewFolder}
                disabled={!newFolderName.trim()}
                className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'id' ? 'Buat Folder' : 'Create Folder'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename Folder Modal */}
      {renameFolderTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'id' ? 'Ganti Nama Folder' : 'Rename Folder'}
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] rounded-xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {lang === 'id' ? 'Ganti Nama Folder' : 'Rename Folder'}
              </h3>
              <button
                type="button"
                onClick={() => setRenameFolderTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={renameFolderInput}
              onChange={(e) => setRenameFolderInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void submitRenameFolder();
              }}
              autoFocus
              maxLength={80}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameFolderTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {lang === 'id' ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => void submitRenameFolder()}
                disabled={!renameFolderInput.trim()}
                className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'id' ? 'Simpan Folder' : 'Rename Folder'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
