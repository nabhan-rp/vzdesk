import type { Language, ShortcutTargetStatus } from '../types/desk';

export interface RefCountedBlobRecord {
  id: string;
  ownerKey: string;
  fileName: string;
  sha256: string;
  localFileName: string;
  sizeBytes: number;
  trashedAt?: string | null;
  isShortcut?: boolean;
  shortcutTargetId?: string | null;
  shortcutTargetOwnerEmail?: string | null;
  shortcutTargetOwnerName?: string | null;
}

/**
 * Compute how many non-shortcut ownership records (active or in Recycle Bin)
 * currently hold a reference to a given physical R2 blob (matched by sha256 or localFileName).
 */
export function countPhysicalBlobReferences(
  records: RefCountedBlobRecord[],
  target: { sha256?: string | null; localFileName?: string | null },
  excludeRecordId?: string
): number {
  const sha = String(target.sha256 || '').trim().toLowerCase();
  const file = String(target.localFileName || '').trim();
  if (!sha && !file) return 0;
  let count = 0;
  for (const rec of records) {
    if (excludeRecordId && rec.id === excludeRecordId) continue;
    if (rec.isShortcut) continue; // Shortcuts (symlinks) never hold physical blob refCount
    const sameSha = Boolean(sha && rec.sha256 && rec.sha256.trim().toLowerCase() === sha);
    const sameFile = Boolean(file && rec.localFileName && rec.localFileName.trim() === file);
    if (sameSha || sameFile) {
      count += 1;
    }
  }
  return count;
}

/**
 * Decide whether the physical R2 object / disk file should be physically deleted
 * when a specific user permanently removes their asset record.
 * Returns shouldDeletePhysical = true ONLY when remainingRefs === 0.
 */
export function evaluatePermanentDeleteRefCount(
  records: RefCountedBlobRecord[],
  recordToDelete: RefCountedBlobRecord
): {
  shouldDeletePhysical: boolean;
  remainingRefs: number;
} {
  if (recordToDelete.isShortcut) {
    return {
      shouldDeletePhysical: false,
      remainingRefs: countPhysicalBlobReferences(records, {
        sha256: recordToDelete.sha256,
        localFileName: recordToDelete.localFileName,
      }),
    };
  }
  const remainingRefs = countPhysicalBlobReferences(
    records,
    {
      sha256: recordToDelete.sha256,
      localFileName: recordToDelete.localFileName,
    },
    recordToDelete.id
  );
  return {
    shouldDeletePhysical: remainingRefs === 0,
    remainingRefs,
  };
}

/**
 * Resolve the live status of a shortcut (symlink) against all existing records.
 * - 'active': source file exists and is not in Recycle Bin
 * - 'in_recycle_bin': source file is currently in the owner's Recycle Bin
 * - 'deleted': source file has been permanently deleted by the owner
 */
export function resolveShortcutTargetStatus(
  shortcut: Pick<RefCountedBlobRecord, 'isShortcut' | 'shortcutTargetId'>,
  allRecords: Pick<RefCountedBlobRecord, 'id' | 'trashedAt' | 'isShortcut'>[]
): ShortcutTargetStatus {
  if (!shortcut.isShortcut || !shortcut.shortcutTargetId) return 'active';
  const target = allRecords.find((r) => r.id === shortcut.shortcutTargetId && !r.isShortcut);
  if (!target) return 'deleted';
  if (target.trashedAt) return 'in_recycle_bin';
  return 'active';
}

export function getShortcutStatusNotice(
  status: ShortcutTargetStatus,
  lang: Language = 'id'
): { title: string; body: string; actionLabel: string } | null {
  if (status === 'deleted') {
    return lang === 'id'
      ? {
          title: 'Berkas sumber tidak tersedia',
          body: 'Berkas ini telah dihapus oleh pemilik. Hapus pintasan?',
          actionLabel: 'Hapus Pintasan',
        }
      : {
          title: 'Source file unavailable',
          body: 'This file was deleted by the owner. Remove shortcut?',
          actionLabel: 'Remove Shortcut',
        };
  }
  if (status === 'in_recycle_bin') {
    return lang === 'id'
      ? {
          title: 'Berkas berada di Recycle Bin pemilik',
          body: 'Berkas ini sedang berada di Recycle Bin. Anda dapat menunggu pemilik memulihkannya atau menghapus pintasan ini.',
          actionLabel: 'Hapus Pintasan',
        }
      : {
          title: 'Source file is in owner Recycle Bin',
          body: 'This file is currently in the Recycle Bin. You can wait for the owner to restore it or remove this shortcut.',
          actionLabel: 'Remove Shortcut',
        };
  }
  return null;
}

/**
 * Find an existing physical blob by SHA-256 across all non-shortcut records
 * for instant zero-duplication R2 storage reuse.
 */
export function findExistingPhysicalBlobBySha256<T extends RefCountedBlobRecord>(
  records: T[],
  sha256: string
): T | undefined {
  const normalized = String(sha256 || '').trim().toLowerCase();
  if (!normalized) return undefined;
  return records.find(
    (r) => !r.isShortcut && r.localFileName && r.sha256.trim().toLowerCase() === normalized
  );
}
