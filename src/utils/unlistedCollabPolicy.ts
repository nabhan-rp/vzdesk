import type { DeskDocument, Language, SharePolicy } from '../types/desk';
import { resolveUnlistedRole } from './commChannelAccess';

/**
 * Editable document content keys permitted through collaborative unlisted Editor links.
 * Explicitly excludes ownership, sharing policies, trash state, IDs, and system metadata.
 */
export const UNLISTED_EDITABLE_DOC_KEYS = [
  'title',
  'docContent',
  'docSettings',
  'sheetData',
  'presentationData',
  'flowchartData',
  'formData',
  'diaryData',
  'pressData',
  'drawData',
  'craftData',
  'designData',
  'motionData',
  'mathData',
  'ekonometricsData',
  'metricsData',
  'chatData',
  'groupsData',
  'contactsData',
] as const;

type UnlistedEditableKey = (typeof UNLISTED_EDITABLE_DOC_KEYS)[number];
const UNLISTED_EDITABLE_KEY_SET = new Set<string>(UNLISTED_EDITABLE_DOC_KEYS);

/**
 * Strips any non-content / privileged fields from an incoming unlisted collaborative patch.
 */
export function sanitizeUnlistedEditorPatch(
  rawPatch: Record<string, unknown> | null | undefined
): Partial<DeskDocument> {
  const clean: Record<string, unknown> = {};
  if (!rawPatch || typeof rawPatch !== 'object') return clean as Partial<DeskDocument>;

  for (const [key, value] of Object.entries(rawPatch)) {
    if (!UNLISTED_EDITABLE_KEY_SET.has(key)) continue;
    if (key === 'title') {
      if (typeof value === 'string') {
        const trimmed = value.trim().slice(0, 140);
        if (trimmed) clean.title = trimmed;
      }
      continue;
    }
    clean[key as UnlistedEditableKey] = value;
  }

  return clean as Partial<DeskDocument>;
}

const INLINE_DATA_IMAGE_RE = /data:image\/[a-z0-9.+-]+;base64,/i;

/**
 * Detects whether a patch attempts to embed raw base64 `data:image/*` blobs.
 * Used to enforce the rule that guest (non-SSO) editors may edit text/structured data,
 * while uploading or embedding new images requires Auth0 SSO authentication.
 */
export function patchContainsInlineImageDataUrl(value: unknown, depth = 0): boolean {
  if (depth > 14 || value === null || value === undefined) return false;
  if (typeof value === 'string') {
    return INLINE_DATA_IMAGE_RE.test(value);
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      if (patchContainsInlineImageDataUrl(value[i], depth + 1)) return true;
    }
    return false;
  }
  if (typeof value === 'object') {
    for (const v of Object.values(value as Record<string, unknown>)) {
      if (patchContainsInlineImageDataUrl(v, depth + 1)) return true;
    }
  }
  return false;
}

/**
 * Sanitizes a guest collaborator display name provided before editing via an unlisted link.
 */
export function sanitizeGuestDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
}

/**
 * Produces a clear, plain-language confirmation summary after sharing settings are saved to DB.
 */
export function describeSavedSharingSummary(policy: SharePolicy, lang: Language): string {
  const isId = lang === 'id';
  if (policy.visibility === 'private') {
    return isId
      ? 'Pengaturan akses tersimpan ke database: Privat (Hanya Pemilik).'
      : 'Access settings saved to database: Private (Owner Only).';
  }
  if (policy.visibility === 'restricted') {
    const emailCount = policy.allowedEmails?.length || 0;
    const groupCount = policy.allowedGroupIds?.length || 0;
    return isId
      ? `Pengaturan akses tersimpan ke database: Terbatas SSO (${emailCount} email, ${groupCount} grup).`
      : `Access settings saved to database: Restricted SSO (${emailCount} emails, ${groupCount} groups).`;
  }
  if (policy.visibility === 'published') {
    const slug = policy.publish?.slug ? `view.vz.gay/${policy.publish.slug}` : 'view.vz.gay';
    return isId
      ? `Publikasi tersimpan ke database & aktif di ${slug}.`
      : `Publication saved to database & live at ${slug}.`;
  }
  const role = resolveUnlistedRole(policy);
  const roleLabel =
    role === 'editor'
      ? isId
        ? 'Editor (Kolaboratif)'
        : 'Editor (Collaborative)'
      : role === 'commenter'
      ? isId
        ? 'Commenter (Komentar)'
        : 'Commenter'
      : isId
      ? 'Viewer (Hanya Baca)'
      : 'Viewer (Read-Only)';
  return isId
    ? `Pengaturan akses tersimpan ke database: Tautan Rahasia (No-Index) — ${roleLabel}.`
    : `Access settings saved to database: Secret Link (No-Index) — ${roleLabel}.`;
}
