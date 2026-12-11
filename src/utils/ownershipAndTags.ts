import type {
  CitationItem,
  CitationStyleId,
  DeskDocument,
  DocumentActivityEntry,
  SharePolicy,
} from '../types/desk';
import { buildFormattedBibliographyMarkdown } from './citationEngine';

export const MAX_DOCUMENT_TAGS = 12;
export const MAX_TAG_LENGTH = 28;
export const CITE_LIBRARY_TAG = 'vz-cite-library';

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

export function normalizeOwnerEmail(raw: string | undefined | null): string {
  return String(raw || '').trim().toLowerCase();
}

export function isValidOwnershipEmail(raw: string | undefined | null): boolean {
  const clean = normalizeOwnerEmail(raw);
  return clean.length >= 5 && clean.length <= 160 && SIMPLE_EMAIL_RE.test(clean);
}

/**
 * Sanitizes custom user-defined tags on a DeskDocument.
 * - Strips leading `#`, collapses internal whitespace, trims to MAX_TAG_LENGTH
 * - Deduplicates case-insensitively while preserving first-seen readable casing
 * - Enforces MAX_DOCUMENT_TAGS cap
 */
export function sanitizeDocumentTags(rawTags: unknown): string[] {
  if (!Array.isArray(rawTags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawTags) {
    if (typeof item !== 'string') continue;
    const cleaned = item
      .trim()
      .replace(/^#+/, '')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim()
      .slice(0, MAX_TAG_LENGTH);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= MAX_DOCUMENT_TAGS) break;
  }
  return out;
}

export function addTagToList(existing: string[] | undefined, rawTag: string): string[] {
  const parts = rawTag
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return sanitizeDocumentTags([...(existing || []), ...parts]);
}

export function removeTagFromList(existing: string[] | undefined, tagToRemove: string): string[] {
  const target = tagToRemove.trim().toLowerCase();
  return sanitizeDocumentTags(existing).filter((t) => t.toLowerCase() !== target);
}

/**
 * Renames an existing tag in-place while preserving tag order, sanitizing the replacement,
 * and deduplicating case-insensitively if the renamed tag already exists.
 */
export function renameTagInList(
  existing: string[] | undefined,
  oldTag: string,
  nextRawTag: string
): string[] {
  const cleanExisting = sanitizeDocumentTags(existing);
  const oldKey = oldTag.trim().replace(/^#+/, '').toLowerCase();
  const [cleanNext] = sanitizeDocumentTags([nextRawTag]);
  if (!oldKey || !cleanNext) return cleanExisting;

  const replaced = cleanExisting.map((t) => (t.toLowerCase() === oldKey ? cleanNext : t));
  return sanitizeDocumentTags(replaced);
}

export interface WorkspaceTagCount {
  tag: string;
  count: number;
}

export function collectWorkspaceTagCounts(docs: DeskDocument[]): WorkspaceTagCount[] {
  const map = new Map<string, { tag: string; count: number }>();
  for (const doc of docs) {
    if (doc.deletedAt) continue;
    for (const tag of sanitizeDocumentTags(doc.tags)) {
      const key = tag.toLowerCase();
      const prev = map.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        map.set(key, { tag, count: 1 });
      }
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    b.count !== a.count ? b.count - a.count : a.tag.localeCompare(b.tag)
  );
}

/**
 * Filters documents so that every tag in `selectedTags` (AND semantics) is present on the document.
 * When `selectedTags` is empty, returns `docs` unchanged.
 */
export function filterDocumentsBySelectedTags(
  docs: DeskDocument[],
  selectedTags: string[]
): DeskDocument[] {
  const normalizedSelected = selectedTags
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (normalizedSelected.length === 0) return docs;

  return docs.filter((doc) => {
    const docTagSet = new Set(sanitizeDocumentTags(doc.tags).map((t) => t.toLowerCase()));
    return normalizedSelected.every((t) => docTagSet.has(t));
  });
}

export function isCitationLibraryDocument(doc: DeskDocument): boolean {
  const tags = sanitizeDocumentTags(doc.tags).map((t) => t.toLowerCase());
  return tags.includes(CITE_LIBRARY_TAG) || Boolean(doc.docSettings?.citations?.items?.length);
}

export interface OwnershipValidationInput {
  doc: Pick<DeskDocument, 'ownerEmail' | 'ownerSub' | 'type' | 'title'>;
  callerEmail?: string;
  callerVzMail?: string;
  callerSub?: string;
  callerLegacySub?: string;
  isAdmin?: boolean;
  targetEmail: string;
}

export type OwnershipValidationResult =
  | { ok: true; normalizedTarget: string }
  | { ok: false; errorId: string; errorEn: string };

export function validateOwnershipTransfer(
  input: OwnershipValidationInput
): OwnershipValidationResult {
  const callerEmail = normalizeOwnerEmail(input.callerEmail);
  const callerVzMail = normalizeOwnerEmail(input.callerVzMail);
  const ownerEmail = normalizeOwnerEmail(input.doc.ownerEmail);
  const ownerSub = (input.doc.ownerSub || '').trim();
  const isOwner =
    Boolean(input.isAdmin) ||
    (Boolean(ownerSub) &&
      ((Boolean(input.callerSub) && input.callerSub === ownerSub) ||
        (Boolean(input.callerLegacySub) && input.callerLegacySub === ownerSub))) ||
    (Boolean(ownerEmail) &&
      ((Boolean(callerEmail) && callerEmail === ownerEmail) ||
        (Boolean(callerVzMail) && callerVzMail === ownerEmail)));

  if (!isOwner) {
    return {
      ok: false,
      errorId: 'Hanya pemilik berkas saat ini yang dapat mentransfer kepemilikan.',
      errorEn: 'Only the current owner can transfer ownership of this file.',
    };
  }

  const normalizedTarget = normalizeOwnerEmail(input.targetEmail);
  if (!isValidOwnershipEmail(normalizedTarget)) {
    return {
      ok: false,
      errorId: 'Masukkan alamat email akun SSO penerima yang valid (mis. rekan@vz.gay).',
      errorEn: 'Enter a valid recipient SSO email address (e.g. colleague@vz.gay).',
    };
  }

  if (normalizedTarget === ownerEmail) {
    return {
      ok: false,
      errorId: 'Email tujuan sudah menjadi pemilik berkas saat ini.',
      errorEn: 'The target email is already the current owner of this file.',
    };
  }

  return { ok: true, normalizedTarget };
}

export interface ApplyOwnershipTransferOptions {
  targetEmail: string;
  targetName?: string;
  keepPreviousOwnerAsEditor: boolean;
  actorName?: string;
  actorEmail?: string;
  actorColor?: string;
  nowIso?: string;
}

/**
 * Pure Google Drive-style ownership transfer across ALL 17 DeskDocument types (plus Citation Library files).
 * - Assigns new `ownerEmail` & `ownerName`, clears `ownerSub` (rebound when new owner edits/saves)
 * - Removes `targetEmail` from `sharing.allowedEmails` (they are now the owner)
 * - Optionally retains previous owner as an `editor` collaborator (auto-upgrading `private` -> `restricted`)
 * - Appends an auditable activity log entry and bumps document version
 */
export function applyOwnershipTransfer(
  doc: DeskDocument,
  options: ApplyOwnershipTransferOptions
): DeskDocument {
  const nowIso = options.nowIso || new Date().toISOString();
  const normalizedTarget = normalizeOwnerEmail(options.targetEmail);
  const prevOwnerEmail = normalizeOwnerEmail(doc.ownerEmail);
  const prevOwnerName = doc.ownerName || prevOwnerEmail || 'Previous Owner';

  const derivedTargetName =
    options.targetName && options.targetName.trim()
      ? options.targetName.trim().slice(0, 100)
      : normalizedTarget.split('@')[0] || normalizedTarget;

  // Remove target from allowedEmails since they are now owner
  const filteredGrants = (doc.sharing.allowedEmails || []).filter(
    (g) => normalizeOwnerEmail(g.email) !== normalizedTarget
  );

  // Retain previous owner as editor if requested (Google Drive default behavior)
  const nextAllowedEmails = [...filteredGrants];
  if (
    options.keepPreviousOwnerAsEditor &&
    prevOwnerEmail &&
    prevOwnerEmail !== normalizedTarget &&
    isValidOwnershipEmail(prevOwnerEmail) &&
    !nextAllowedEmails.some((g) => normalizeOwnerEmail(g.email) === prevOwnerEmail)
  ) {
    nextAllowedEmails.push({
      email: prevOwnerEmail,
      role: 'editor',
      addedAt: nowIso,
      canShareChannel: doc.type === 'chat' ? true : undefined,
    });
  }

  const nextVisibility: SharePolicy['visibility'] =
    doc.sharing.visibility === 'private' && options.keepPreviousOwnerAsEditor
      ? 'restricted'
      : doc.sharing.visibility;

  const nextSharing: SharePolicy = {
    ...doc.sharing,
    visibility: nextVisibility,
    allowedEmails: nextAllowedEmails,
  };

  const nextVersion = (doc.version || 1) + 1;
  const transferEntry: DocumentActivityEntry = {
    id: `act_xfer_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    action: 'sharing',
    summary: `Transferred ownership to ${derivedTargetName} (${normalizedTarget})`,
    detail: options.keepPreviousOwnerAsEditor
      ? `Previous owner ${prevOwnerName} retained as Editor`
      : `Previous owner ${prevOwnerName} removed from direct access`,
    actorName: options.actorName || prevOwnerName,
    actorEmail: options.actorEmail || prevOwnerEmail,
    actorColor: options.actorColor || '#2563EB',
    version: nextVersion,
    timestamp: nowIso,
  };

  const nextLog = [transferEntry, ...(doc.activityLog || [])].slice(0, 60);

  return {
    ...doc,
    ownerSub: undefined,
    ownerName: derivedTargetName,
    ownerEmail: normalizedTarget,
    sharing: nextSharing,
    activityLog: nextLog,
    version: nextVersion,
    updatedAt: nowIso,
  };
}

/**
 * Builds a shareable VZ Desk Citation Library file (`vz-cite-library`) from VZ Cite items,
 * ready to be shared (4-tier sharing) or transferred to another SSO user.
 */
export function buildCitationSharePayload(
  citations: CitationItem[],
  style: CitationStyleId,
  customTitle?: string
): {
  title: string;
  folder: string;
  tags: string[];
  docContent: string;
  docSettings: DeskDocument['docSettings'];
} {
  const safeTitle =
    (customTitle && customTitle.trim().slice(0, 120)) ||
    `Pustaka Sitasi VZ Cite (${citations.length} Referensi · ${style.toUpperCase()})`;
  const bibliographyMd = buildFormattedBibliographyMarkdown(citations, style);
  const docContent = `# ${safeTitle}\n\n> Berkas Pustaka Sitasi bersama dari **cite.vz.gay** · Gaya: **${style.toUpperCase()}** · Total **${citations.length}** referensi.\n\n${bibliographyMd}\n`;

  return {
    title: safeTitle,
    folder: 'VZ Cite Libraries',
    tags: sanitizeDocumentTags([CITE_LIBRARY_TAG, 'sitasi', style]),
    docContent,
    docSettings: {
      citations: {
        style,
        autoAppendBibliography: true,
        items: citations.map((c) => ({ ...c, authors: [...c.authors] })),
      },
    },
  };
}

export interface SyncQueueIndicatorState {
  tone: 'offline' | 'queued' | 'syncing' | 'synced';
  showAlways: boolean;
  canRetry: boolean;
  labelId: string;
  labelEn: string;
  detailId: string;
  detailEn: string;
}

export function computeSyncQueueStatus(params: {
  isOffline: boolean;
  saveState: 'saved' | 'saving';
  queuedCount: number;
  hasLocalDraft?: boolean;
}): SyncQueueIndicatorState {
  const count = Math.max(0, Math.floor(params.queuedCount || 0));

  if (params.isOffline) {
    return {
      tone: 'offline',
      showAlways: true,
      canRetry: false,
      labelId: count > 0 ? `Offline · ${count} antrean` : 'Mode Offline',
      labelEn: count > 0 ? `Offline · ${count} queued` : 'Working Offline',
      detailId:
        count > 0
          ? `${count} perubahan lokal diantrekan di peramban dan akan otomatis disinkronkan saat koneksi kembali.`
          : 'Anda sedang bekerja offline. Suntingan baru akan diantrekan secara lokal.',
      detailEn:
        count > 0
          ? `${count} local edit(s) queued in your browser and will sync automatically once online.`
          : 'You are currently working offline. Edits will be queued locally until reconnected.',
    };
  }

  if (count > 0) {
    return {
      tone: 'queued',
      showAlways: true,
      canRetry: true,
      labelId: `${count} antrean sinkron`,
      labelEn: `${count} queued to sync`,
      detailId: `${count} suntingan lokal sedang menunggu sinkronisasi server. Klik untuk sinkron sekarang.`,
      detailEn: `${count} local edit(s) queued for server synchronization. Click to sync now.`,
    };
  }

  if (params.saveState === 'saving') {
    return {
      tone: 'syncing',
      showAlways: true,
      canRetry: false,
      labelId: 'Menyinkronkan...',
      labelEn: 'Syncing...',
      detailId: 'Menyimpan perubahan terbaru ke server VZ Desk.',
      detailEn: 'Saving latest changes to the VZ Desk server.',
    };
  }

  return {
    tone: 'synced',
    showAlways: Boolean(params.hasLocalDraft),
    canRetry: false,
    labelId: 'Tersinkron',
    labelEn: 'Synced',
    detailId: 'Semua perubahan lokal telah tersimpan di server.',
    detailEn: 'All local edits are synchronized with the server.',
  };
}
