import type { DeskDocument } from '../types/desk';
import { buildDocumentSummaryForList } from './storageTiering';

export interface AdaptiveMemoryProfile {
  /** Maximum number of full hydrated documents kept in React RAM (strictly bounded between 2 and 10) */
  maxHydratedDocsInRam: number;
  /** Maximum number of hydrated documents kept in RAM when the browser tab is hidden/passive */
  maxHydratedDocsWhenTabHidden: number;
  /** Maximum number of per-document offline snapshots retained in localStorage */
  maxOfflineLocalStorageSnapshots: number;
  /** Detected device tier label */
  tier: 'low' | 'medium' | 'high' | 'workstation';
  detectedDeviceMemoryGb: number | null;
  detectedHardwareConcurrency: number | null;
}

export interface DeviceHardwareHints {
  deviceMemory?: number;
  deviceMemoryGb?: number;
  hardwareConcurrency?: number;
}

/**
 * Automatically detects the user's device RAM (`navigator.deviceMemory`) and CPU threads
 * (`navigator.hardwareConcurrency`) to compute an optimal LRU hydrated document cap (2–10 docs).
 *
 * - Low-memory mobile / budget devices (<= 2 GB RAM or <= 2 threads): max 2 hydrated docs in RAM
 * - Mid-range laptops / phones (4 GB RAM or 4 threads): max 4 hydrated docs in RAM
 * - High-end desktops / phones (8 GB RAM or 6–8 threads): max 7 hydrated docs in RAM
 * - Workstation / high-memory setups (>= 16 GB RAM or >= 10 threads): max 10 hydrated docs in RAM
 *
 * This prevents browser RAM bloat & OOM crashes across multiple tabs while saving D1/R2 read ops
 * when the user switches back and forth among their most recently edited files.
 */
export function detectAdaptiveMemoryProfile(hints?: DeviceHardwareHints): AdaptiveMemoryProfile {
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { deviceMemory?: number })
      : undefined;

  const hintMem =
    typeof hints?.deviceMemoryGb === 'number'
      ? hints.deviceMemoryGb
      : typeof hints?.deviceMemory === 'number'
      ? hints.deviceMemory
      : null;

  const rawMem =
    hintMem !== null
      ? hintMem
      : typeof nav?.deviceMemory === 'number'
      ? nav.deviceMemory
      : null;

  const rawCores =
    typeof hints?.hardwareConcurrency === 'number'
      ? hints.hardwareConcurrency
      : typeof nav?.hardwareConcurrency === 'number'
      ? nav.hardwareConcurrency
      : null;

  let maxHydratedDocsInRam = 4;
  let tier: AdaptiveMemoryProfile['tier'] = 'medium';

  if ((rawMem !== null && rawMem <= 2) || (rawMem === null && rawCores !== null && rawCores <= 2)) {
    maxHydratedDocsInRam = 2;
    tier = 'low';
  } else if (
    (rawMem !== null && rawMem >= 16) ||
    (rawMem !== null && rawMem >= 8 && rawCores !== null && rawCores >= 10) ||
    (rawMem === null && rawCores !== null && rawCores >= 12)
  ) {
    maxHydratedDocsInRam = 10;
    tier = 'workstation';
  } else if (
    (rawMem !== null && rawMem >= 8) ||
    (rawMem === null && rawCores !== null && rawCores >= 6)
  ) {
    maxHydratedDocsInRam = 7;
    tier = 'high';
  } else {
    maxHydratedDocsInRam = 4;
    tier = 'medium';
  }

  return {
    maxHydratedDocsInRam,
    maxHydratedDocsWhenTabHidden: 1,
    maxOfflineLocalStorageSnapshots: Math.max(6, maxHydratedDocsInRam + 4),
    tier,
    detectedDeviceMemoryGb: rawMem,
    detectedHardwareConcurrency: rawCores,
  };
}

/**
 * Promotes `docId` to the front (most-recently-used) of the LRU list and trims the list
 * to `maxEntries`.
 */
export function touchHydratedDocLru(
  currentLru: readonly string[],
  docId: string,
  maxEntries: number
): string[] {
  const cap = Math.max(1, Math.min(20, maxEntries));
  const filtered = currentLru.filter((id) => id && id !== docId);
  return [docId, ...filtered].slice(0, cap);
}

/**
 * Returns true if the document currently holds a heavy hydrated payload in React memory
 * (`docContent`, `sheetData`, `presentationData`, `formData`, `drawData`, `designData`, etc.).
 */
export function isDocumentHoldingHydratedPayload(doc: DeskDocument): boolean {
  if (doc.isLocalReadOnlyPreview) return false;
  // VZ Groups documents stay hydrated because their lightweight member lists are used for sharing lookup
  if (doc.type === 'groups') return false;
  if (doc.payloadHydrated === false) return false;

  return Boolean(
    doc.docContent ||
      doc.sheetData ||
      doc.presentationData ||
      doc.formData ||
      doc.diaryData ||
      doc.pressData ||
      doc.flowchartData ||
      doc.drawData ||
      doc.craftData ||
      doc.designData ||
      doc.motionData ||
      doc.mathData ||
      doc.ekonometricsData ||
      doc.metricsData ||
      doc.chatData ||
      doc.contactsData
  );
}

export interface DehydrationResult {
  documents: DeskDocument[];
  dehydratedDocIds: string[];
  dehydratedCount: number;
  keptHydratedCount: number;
  keptHydratedIds: string[];
}

function buildDehydratedDocumentStub(doc: DeskDocument): DeskDocument {
  const summary = buildDocumentSummaryForList(doc);
  return {
    id: summary.id,
    type: summary.type,
    title: summary.title,
    folder: summary.folder,
    starred: summary.starred,
    version: summary.version,
    ownerSub: summary.ownerSub,
    ownerName: summary.ownerName,
    ownerEmail: summary.ownerEmail,
    createdAt: summary.createdAt,
    updatedAt: summary.updatedAt,
    deletedAt: summary.deletedAt,
    purgeAt: summary.purgeAt,
    sharedBucketId: summary.sharedBucketId,
    isShortcutToDocId: summary.isShortcutToDocId,
    shortcutSourceOwner: summary.shortcutSourceOwner,
    commEncrypted: summary.commEncrypted,
    sharing: summary.sharing,
    tags: summary.tags,
    activityLog: (summary.activityLog || []).slice(0, 10),
    storageMeta: summary.storageMeta,
    payloadHydrated: false,
  };
}

/**
 * Dehydrates inactive documents outside the LRU window back into lightweight summary stubs
 * (`payloadHydrated: false`) so V8 / JavaScriptCore / SpiderMonkey
 * garbage collectors can immediately reclaim multi-megabyte buffers (cells, canvas layers, 3D meshes,
 * markdown strings, and form response arrays).
 *
 * Safety guarantees:
 * 1. Never dehydrates the currently open `activeDocId`.
 * 2. Never dehydrates any document with unsaved local edits (`protectedDocIds` / `pendingPatches`).
 * 3. Never dehydrates `type === 'groups'` (needed for ACL resolution) or `isLocalReadOnlyPreview`.
 * 4. Preserves exact `storageMeta` byte sizes so the 250 MB workspace quota bar stays 100% accurate.
 */
export function dehydrateInactiveDocuments(
  docs: readonly DeskDocument[],
  options: {
    activeDocId?: string | null;
    lruDocIds?: readonly string[];
    lruIds?: readonly string[];
    maxHydratedInRam?: number;
    maxHydratedDocs?: number;
    protectedDocIds?: ReadonlySet<string>;
  }
): DehydrationResult {
  const rawCap = options.maxHydratedDocs ?? options.maxHydratedInRam ?? 4;
  const cap = Math.max(0, rawCap);
  const lruList = options.lruIds ?? options.lruDocIds ?? [];
  const protectedIds = options.protectedDocIds || new Set<string>();
  const lruKeepSet = new Set<string>();

  if (options.activeDocId && cap > 0) {
    lruKeepSet.add(options.activeDocId);
  }
  for (const id of lruList) {
    if (lruKeepSet.size >= cap) break;
    if (id && !protectedIds.has(id)) {
      lruKeepSet.add(id);
    }
  }

  // If LRU didn't fill up `cap`, allow the most recently updated hydrated docs up to `cap`
  if (lruKeepSet.size < cap) {
    for (const d of docs) {
      if (lruKeepSet.size >= cap) break;
      if (isDocumentHoldingHydratedPayload(d) && !protectedIds.has(d.id)) {
        lruKeepSet.add(d.id);
      }
    }
  }

  const dehydratedDocIds: string[] = [];
  const keptHydratedIds: string[] = Array.from(lruKeepSet);
  let keptHydratedCount = 0;
  let mutated = false;

  const nextDocs = docs.map((doc) => {
    if (!isDocumentHoldingHydratedPayload(doc)) {
      return doc;
    }
    if (lruKeepSet.has(doc.id) || protectedIds.has(doc.id)) {
      keptHydratedCount += 1;
      return doc;
    }
    mutated = true;
    dehydratedDocIds.push(doc.id);
    return buildDehydratedDocumentStub(doc);
  });

  return {
    documents: mutated ? nextDocs : (docs as DeskDocument[]),
    dehydratedDocIds,
    dehydratedCount: dehydratedDocIds.length,
    keptHydratedCount,
    keptHydratedIds,
  };
}

/**
 * Registry of temporary `blob:` Object URLs created during exports, previews, or canvas rasterization.
 * Ensures zero memory leaks if a user closes an editor or switches tabs before a timer fires.
 */
const trackedObjectUrls = new Map<string, number>();

export function registerTemporaryObjectUrl(url: string): string {
  if (url && url.startsWith('blob:')) {
    trackedObjectUrls.set(url, Date.now());
  }
  return url;
}

export function revokeTemporaryObjectUrl(url: string): void {
  if (!url) return;
  trackedObjectUrls.delete(url);
  try {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
  } catch {
    // ignore
  }
}

export function revokeExpiredObjectUrls(minAgeMs = 15_000): number {
  const now = Date.now();
  let revoked = 0;
  for (const [url, createdAt] of Array.from(trackedObjectUrls.entries())) {
    if (now - createdAt >= minAgeMs) {
      revokeTemporaryObjectUrl(url);
      revoked += 1;
    }
  }
  return revoked;
}

/**
 * Bounds per-document offline snapshots in `localStorage` (`vz_desk_offline_doc_v1:<scope>:<docId>`)
 * using the LRU list so localStorage never fills up or slows down serialization across long sessions.
 */
export function pruneOfflineDocSnapshotsInStorage(
  userScope: string,
  keepLruIds: readonly string[],
  maxSnapshots = 12
): number {
  if (typeof window === 'undefined' || !window.localStorage || !userScope || userScope === 'anon') {
    return 0;
  }
  const prefix = `vz_desk_offline_doc_v1:${userScope}:`;
  const matchingKeys: Array<{ key: string; docId: string }> = [];

  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(prefix)) {
        matchingKeys.push({ key: k, docId: k.slice(prefix.length) });
      }
    }
  } catch {
    return 0;
  }

  if (matchingKeys.length <= maxSnapshots) return 0;

  const keepSet = new Set(keepLruIds.slice(0, maxSnapshots));
  let removed = 0;

  for (const item of matchingKeys) {
    if (matchingKeys.length - removed <= maxSnapshots) break;
    if (!keepSet.has(item.docId)) {
      try {
        window.localStorage.removeItem(item.key);
        removed += 1;
      } catch {
        // ignore
      }
    }
  }

  return removed;
}
