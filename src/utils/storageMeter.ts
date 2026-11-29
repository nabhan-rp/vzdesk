import type { DeskDocType, DeskDocument } from '../types/desk';
import { loadAllUserCustomFontsRaw } from './customFonts';
import { loadAllWorkspaceAssetsRaw } from './workspaceAssets';

/**
 * Default per-user D1/R2 workspace document storage quota (250 MB compressed).
 */
export const DEFAULT_USER_STORAGE_QUOTA_BYTES = 250 * 1024 * 1024;

export interface DocumentStorageBreakdown {
  docId: string;
  title: string;
  type: DeskDocType;
  ownerEmail: string;
  ownerSub?: string;
  isStarterSeed: boolean;
  bytes: number;
  formattedSize: string;
  hasEmbeddedMedia: boolean;
  embeddedMediaCount: number;
}

export interface UserStorageSummary {
  userEmail: string;
  userSub?: string;
  userOwnedBytes: number;
  userOwnedFormatted: string;
  userOwnedCount: number;
  userOwnedDocCount: number;
  userOwnedFileCount: number;
  assetsBytes?: number;
  fontsBytes?: number;
  workspaceTotalBytes: number;
  workspaceTotalFormatted: string;
  allVisibleFormatted: string;
  workspaceTotalCount: number;
  workspaceFileCount: number;
  quotaBytes: number;
  quotaFormatted: string;
  quotaUsedPercent: number;
  quotaPercent: number;
  byDocId: Record<string, DocumentStorageBreakdown>;
  perDocBytes: Record<string, DocumentStorageBreakdown>;
}

export function formatStorageBytes(bytes: number): string {
  const safe = Math.max(0, Math.round(bytes || 0));
  if (safe < 1024) {
    return `${safe} B`;
  }
  const kb = safe / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} KB`;
  }
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function isStarterWorkspaceSeed(doc: Pick<DeskDocument, 'ownerEmail' | 'ownerSub'>): boolean {
  const email = (doc.ownerEmail || '').trim().toLowerCase();
  return (
    email === 'tim@vz.gay' ||
    doc.ownerSub === 'auth0|workspace' ||
    doc.ownerSub === 'auth0|seed-owner'
  );
}

/**
 * Computes exact UTF-8 byte footprint of a DeskDocument payload as persisted in Cloudflare D1/R2.
 * Respects server-computed `storageMeta.rawBytes` when the document is a lazy-loaded summary stub.
 */
export function computeDocumentByteSize(doc: DeskDocument): number {
  if (
    doc.payloadHydrated === false &&
    doc.storageMeta &&
    typeof doc.storageMeta.rawBytes === 'number' &&
    doc.storageMeta.rawBytes > 0
  ) {
    return doc.storageMeta.rawBytes;
  }
  try {
    const serialized = JSON.stringify(doc);
    const liveBytes =
      typeof TextEncoder !== 'undefined'
        ? new TextEncoder().encode(serialized).byteLength
        : serialized.length;
    if (
      doc.storageMeta &&
      typeof doc.storageMeta.rawBytes === 'number' &&
      doc.storageMeta.rawBytes > liveBytes &&
      doc.payloadHydrated === false
    ) {
      return doc.storageMeta.rawBytes;
    }
    return liveBytes;
  } catch {
    return doc.storageMeta?.rawBytes || 0;
  }
}

export function detectEmbeddedMediaInDoc(doc: DeskDocument): boolean {
  if (doc.storageMeta && (doc.storageMeta.embeddedMediaCount || 0) > 0) {
    return true;
  }
  if (doc.docContent && /data:image\/[a-zA-Z0-9.+-]+;base64,/i.test(doc.docContent)) {
    return true;
  }
  if (
    doc.designData?.layers?.some(
      (el) => el.kind === 'image' && Boolean(el.imageUrl)
    )
  ) {
    return true;
  }
  if (
    doc.pressData?.sections?.some((b) =>
      /data:image\/[a-zA-Z0-9.+-]+;base64,/i.test(b.body || '')
    )
  ) {
    return true;
  }
  return false;
}

export function computeUserStorageSummary(
  documents: DeskDocument[],
  user?: { email?: string; sub?: string } | null,
  quotaBytes = DEFAULT_USER_STORAGE_QUOTA_BYTES
): UserStorageSummary {
  const cleanUserEmail = (user?.email || '').trim().toLowerCase();
  const cleanUserSub = (user?.sub || '').trim();

  let userOwnedBytes = 0;
  let userOwnedCount = 0;
  let workspaceTotalBytes = 0;
  const byDocId: Record<string, DocumentStorageBreakdown> = {};

  for (const doc of documents) {
    const bytes = computeDocumentByteSize(doc);
    const seed = isStarterWorkspaceSeed(doc);
    const docEmail = (doc.ownerEmail || '').trim().toLowerCase();
    const isOwnedByUser =
      !seed &&
      ((Boolean(cleanUserSub) && Boolean(doc.ownerSub) && doc.ownerSub === cleanUserSub) ||
        (Boolean(cleanUserEmail) && Boolean(docEmail) && docEmail === cleanUserEmail));

    workspaceTotalBytes += bytes;
    if (isOwnedByUser) {
      userOwnedBytes += bytes;
      userOwnedCount += 1;
    }

    byDocId[doc.id] = {
      docId: doc.id,
      title: doc.title,
      type: doc.type,
      ownerEmail: doc.ownerEmail,
      ownerSub: doc.ownerSub,
      isStarterSeed: seed,
      bytes,
      formattedSize: formatStorageBytes(bytes),
      hasEmbeddedMedia: detectEmbeddedMediaInDoc(doc),
      embeddedMediaCount: detectEmbeddedMediaInDoc(doc) ? 1 : 0,
    };
  }

  // Include reusable workspace assets & custom fonts (active + in Recycle Bin)
  const allAssets = loadAllWorkspaceAssetsRaw();
  const allFonts = loadAllUserCustomFontsRaw();
  const assetsBytes = allAssets.reduce((acc, a) => acc + Math.max(0, a.sizeBytes || 0), 0);
  const fontsBytes = allFonts.reduce((acc, f) => acc + Math.max(0, f.sizeBytes || 0), 0);
  const extraFilesCount = allAssets.length + allFonts.length;

  workspaceTotalBytes += assetsBytes + fontsBytes;

  // If user hasn't created custom documents yet, reflect their active workspace footprint
  const baseUserDocBytes = userOwnedCount > 0 ? userOwnedBytes : workspaceTotalBytes - (assetsBytes + fontsBytes);
  const effectiveUserBytes = baseUserDocBytes + assetsBytes + fontsBytes;
  const effectiveUserCount = (userOwnedCount > 0 ? userOwnedCount : documents.length) + extraFilesCount;
  const quotaUsedPercent = Math.min(
    100,
    Number(((effectiveUserBytes / Math.max(1, quotaBytes)) * 100).toFixed(2))
  );

  return {
    userEmail: cleanUserEmail || 'user@accounts.vz.gay',
    userSub: cleanUserSub || undefined,
    userOwnedBytes: effectiveUserBytes,
    userOwnedFormatted: formatStorageBytes(effectiveUserBytes),
    userOwnedCount: effectiveUserCount,
    userOwnedDocCount: userOwnedCount > 0 ? userOwnedCount : documents.length,
    userOwnedFileCount: effectiveUserCount,
    assetsBytes,
    fontsBytes,
    workspaceTotalBytes,
    workspaceTotalFormatted: formatStorageBytes(workspaceTotalBytes),
    allVisibleFormatted: formatStorageBytes(workspaceTotalBytes),
    workspaceTotalCount: documents.length + extraFilesCount,
    workspaceFileCount: documents.length + extraFilesCount,
    quotaBytes,
    quotaFormatted: formatStorageBytes(quotaBytes),
    quotaUsedPercent,
    quotaPercent: quotaUsedPercent,
    byDocId,
    perDocBytes: byDocId,
  };
}

export const formatBytesHuman = formatStorageBytes;
export const estimateDocumentStorageBytes = computeDocumentByteSize;

