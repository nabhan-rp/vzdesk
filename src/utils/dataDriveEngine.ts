import type { DeskDocType, DeskDocument, ShareVisibility, SharedBucket } from '../types/desk';
import { APP_SUBDOMAIN_MAP, UGC_CANONICAL_HOST } from './hybridRouter';

export type DataDriveSection =
  | 'quick_access'
  | 'my_drive'
  | 'shared_buckets'
  | 'shared_with_me'
  | 'starred'
  | 'recent'
  | 'assets'
  | 'fonts'
  | 'trash'
  | 'assets_fonts';

export type DataDriveSortKey = 'updatedAt' | 'title' | 'type' | 'sizeBytes' | 'createdAt';
export type DataDriveSortDir = 'asc' | 'desc';
export type DataDriveViewMode = 'list' | 'grid' | 'tree';

export interface DriveFolderStat {
  name: string;
  count: number;
  totalBytes: number;
  latestUpdatedAt: string;
}

export interface DriveFilterOptions {
  section: DataDriveSection;
  activeFolder: string | null;
  activeBucketId: string | null;
  appTypeFilter: 'all' | DeskDocType;
  visibilityFilter: 'all' | ShareVisibility;
  searchQuery: string;
  sortKey: DataDriveSortKey;
  sortDir: DataDriveSortDir;
  sharedWithMeIds?: Set<string>;
  /**
   * When true (default in My Drive root without active search/filters),
   * only uncategorized root documents (folder empty or 'Workspace') are returned
   * so categorized files stay neatly inside their folders.
   */
  myDriveRootUncategorizedOnly?: boolean;
  /**
   * Indicates whether external filters (such as tag filters) are active,
   * allowing My Drive root to display matching categorized files too.
   */
  hasExternalFilter?: boolean;
}

/**
 * Estimates the serialized payload size (in bytes) of a VZ Desk document
 * for Drive-style metadata inspection and sorting.
 */
export function estimateDocumentSizeBytes(doc: DeskDocument): number {
  try {
    const payload = {
      title: doc.title,
      folder: doc.folder,
      docContent: doc.docContent,
      docSettings: doc.docSettings,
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
    };
    const json = JSON.stringify(payload);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(json).byteLength;
    }
    return json.length;
  } catch {
    return 512;
  }
}

/**
 * Normalizes a folder name cleanly (trims, collapses slashes, max 80 chars).
 */
export function normalizeDriveFolderName(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .trim()
    .slice(0, 80);
  return cleaned || 'Workspace';
}

/**
 * Returns true if a folder string represents the default root / uncategorized
 * Drive level (empty string or default 'Workspace').
 */
export function isRootWorkspaceFolder(folder?: string | null): boolean {
  const raw = String(folder || '').trim();
  if (!raw) return true;
  return normalizeDriveFolderName(raw).toLowerCase() === 'workspace';
}

/**
 * Returns true if a document has not been placed into any specific named folder.
 */
export function isUncategorizedDriveDocument(doc: Pick<DeskDocument, 'folder'>): boolean {
  return isRootWorkspaceFolder(doc.folder);
}

/**
 * Aggregates all unique folders from documents + custom folders with file counts,
 * total estimated bytes, and most recent modification timestamp.
 * When `excludeRootWorkspace` is true, omits the default uncategorized 'Workspace'
 * root bucket so My Drive shows real named folders alongside uncategorized root files.
 */
export function buildDriveFolderStats(
  docs: DeskDocument[],
  customFolders: string[] = [],
  options?: { excludeRootWorkspace?: boolean }
): DriveFolderStat[] {
  const excludeRoot = Boolean(options?.excludeRootWorkspace);
  const map = new Map<string, DriveFolderStat>();

  for (const rawFolder of customFolders) {
    const name = normalizeDriveFolderName(rawFolder);
    if (excludeRoot && isRootWorkspaceFolder(name)) continue;
    if (!map.has(name)) {
      map.set(name, {
        name,
        count: 0,
        totalBytes: 0,
        latestUpdatedAt: '',
      });
    }
  }

  for (const doc of docs) {
    if (doc.deletedAt) continue;
    const name = normalizeDriveFolderName(doc.folder || 'Workspace');
    if (excludeRoot && isRootWorkspaceFolder(name)) continue;
    const bytes = estimateDocumentSizeBytes(doc);
    const existing = map.get(name);
    if (!existing) {
      map.set(name, {
        name,
        count: 1,
        totalBytes: bytes,
        latestUpdatedAt: doc.updatedAt || '',
      });
    } else {
      existing.count += 1;
      existing.totalBytes += bytes;
      if ((doc.updatedAt || '') > existing.latestUpdatedAt) {
        existing.latestUpdatedAt = doc.updatedAt || '';
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Filters and sorts VZ Desk documents for data.vz.gay (VZ Data) across sections,
 * folders, Shared Buckets, app types, visibility tiers, and search queries.
 */
export function filterAndSortDriveDocuments(
  docs: DeskDocument[],
  opts: DriveFilterOptions
): DeskDocument[] {
  const q = opts.searchQuery.trim().toLowerCase();
  const hasAnyActiveFilter =
    Boolean(q) ||
    opts.appTypeFilter !== 'all' ||
    opts.visibilityFilter !== 'all' ||
    Boolean(opts.hasExternalFilter);

  let filtered = docs.filter((doc) => {
    if (opts.section === 'trash') {
      return Boolean(doc.deletedAt);
    }
    if (doc.deletedAt) return false;

    if (opts.section === 'starred' && !doc.starred) return false;

    if (opts.section === 'shared_with_me') {
      if (opts.sharedWithMeIds && !opts.sharedWithMeIds.has(doc.id)) {
        return false;
      }
    }

    if (opts.section === 'shared_buckets') {
      if (opts.activeBucketId) {
        if (doc.sharedBucketId !== opts.activeBucketId) return false;
      } else if (!doc.sharedBucketId) {
        return false;
      }
    }

    if (opts.section === 'my_drive') {
      if (opts.activeFolder) {
        if (
          normalizeDriveFolderName(doc.folder || 'Workspace') !==
          normalizeDriveFolderName(opts.activeFolder)
        ) {
          return false;
        }
      } else if (opts.myDriveRootUncategorizedOnly && !hasAnyActiveFilter) {
        if (!isUncategorizedDriveDocument(doc)) {
          return false;
        }
      }
    }

    if (opts.appTypeFilter !== 'all' && doc.type !== opts.appTypeFilter) {
      return false;
    }

    if (opts.visibilityFilter !== 'all' && doc.sharing.visibility !== opts.visibilityFilter) {
      return false;
    }

    if (q) {
      const tagTokens = Array.isArray(doc.tags)
        ? doc.tags.flatMap((t) => [t, `#${t}`])
        : [];
      const hay = [
        doc.title,
        doc.folder,
        doc.type,
        doc.ownerName,
        doc.ownerEmail,
        doc.sharing.publish?.slug || '',
        ...tagTokens,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  const dir = opts.sortDir === 'asc' ? 1 : -1;
  const sizeCache = new Map<string, number>();
  const getSize = (doc: DeskDocument) => {
    let val = sizeCache.get(doc.id);
    if (val === undefined) {
      val = estimateDocumentSizeBytes(doc);
      sizeCache.set(doc.id, val);
    }
    return val;
  };

  filtered = [...filtered].sort((a, b) => {
    switch (opts.sortKey) {
      case 'title':
        return a.title.localeCompare(b.title) * dir;
      case 'type':
        return (a.type.localeCompare(b.type) || a.title.localeCompare(b.title)) * dir;
      case 'sizeBytes':
        return (getSize(a) - getSize(b)) * dir;
      case 'createdAt':
        return (a.createdAt || '').localeCompare(b.createdAt || '') * dir;
      case 'updatedAt':
      default:
        return (a.updatedAt || '').localeCompare(b.updatedAt || '') * dir;
    }
  });

  return filtered;
}

/**
 * Resolves the canonical shareable URL for a document (published UGC slug, unlisted token, or app subdomain).
 */
export function getDriveFileShareUrl(doc: DeskDocument): string {
  if (doc.sharing.visibility === 'published' && doc.sharing.publish?.slug) {
    return `https://${UGC_CANONICAL_HOST}/${encodeURIComponent(doc.sharing.publish.slug)}`;
  }
  const appHost = APP_SUBDOMAIN_MAP[doc.type] || 'desk.vz.gay';
  if (doc.sharing.visibility === 'unlisted' && doc.sharing.unlistedToken) {
    return `https://${appHost}/s/${encodeURIComponent(doc.sharing.unlistedToken)}`;
  }
  return `https://${appHost}/?doc=${encodeURIComponent(doc.id)}`;
}

/**
 * Resolves the Shared Bucket metadata for a document if assigned.
 */
export function findBucketForDocument(
  doc: DeskDocument,
  buckets: SharedBucket[]
): SharedBucket | undefined {
  if (!doc.sharedBucketId) return undefined;
  return buckets.find((b) => b.id === doc.sharedBucketId);
}
