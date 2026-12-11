/**
 * VZ Desk Security Policy, ACL, Sharing Matrix, File-Upload Guard & Comm Encryption Engine
 *
 * Pure, deterministic helpers shared by Express (`server.ts`), Cloudflare Worker (`worker-desk.ts`),
 * and the React client so security rules are strictly consistent and unit-testable.
 */
import type {
  DeskDocument,
  FormField,
  FormRegexPreset,
  SharePermissionsMatrix,
  ShareRole,
  SharedBucket,
} from '../types/desk';

export const RECYCLE_BIN_RETENTION_DAYS = 14;
export const RECYCLE_BIN_RETENTION_MS = RECYCLE_BIN_RETENTION_DAYS * 24 * 60 * 60 * 1000;
export const MAX_FORM_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB max form attachment

export const DEFAULT_SHARE_PERMISSIONS_MATRIX: SharePermissionsMatrix = {
  allowDownload: true,
  allowCopy: true,
  allowShortcut: true,
};
export const DEFAULT_SHARE_PERMISSIONS = DEFAULT_SHARE_PERMISSIONS_MATRIX;

export interface EvaluatedSharePermissions {
  canDownload: boolean;
  canCopy: boolean;
  canCopyToPrivate: boolean;
  canCreateShortcut: boolean;
  canAddShortcut: boolean;
  restrictedReason?: string;
}

/**
 * Normalizes a SharePermissionsMatrix so older documents without explicit flags
 * default gracefully to allowing download, copy, and shortcut.
 */
export function normalizeSharePermissions(
  matrix?: Partial<SharePermissionsMatrix> | null
): SharePermissionsMatrix {
  return {
    allowDownload: matrix?.allowDownload !== false,
    allowCopy: matrix?.allowCopy !== false,
    allowShortcut: matrix?.allowShortcut !== false,
  };
}

/**
 * Evaluates the 2×3 Sharing Permissions Matrix:
 * Rows: Allow / Disallow
 * Columns: Download | Copy (Salin ke Berkas Pribadi) | Create Shortcut (Tambah Pintasan)
 *
 * Document owners always retain full rights; non-owners (viewers/commenters/editors/unlisted/public)
 * are governed strictly by the matrix configured on the document.
 */
export function evaluateSharePermissionsMatrix(
  doc: Pick<DeskDocument, 'sharing'>,
  callerRole: 'owner' | ShareRole | 'public'
): EvaluatedSharePermissions {
  if (callerRole === 'owner') {
    return {
      canDownload: true,
      canCopy: true,
      canCopyToPrivate: true,
      canCreateShortcut: true,
      canAddShortcut: true,
    };
  }
  const matrix = normalizeSharePermissions(doc.sharing?.permissions);
  const canDownload = matrix.allowDownload;
  const canCopy = matrix.allowCopy;
  const canCreateShortcut = matrix.allowShortcut;

  const blocked: string[] = [];
  if (!canDownload) blocked.push('unduh');
  if (!canCopy) blocked.push('salin');
  if (!canCreateShortcut) blocked.push('pintasan');

  return {
    canDownload,
    canCopy,
    canCopyToPrivate: canCopy,
    canCreateShortcut,
    canAddShortcut: canCreateShortcut,
    restrictedReason:
      blocked.length > 0
        ? `Pemilik berkas membatasi izin: ${blocked.join(', ')}.`
        : undefined,
  };
}

/**
 * Fixes Group ID Collision IDOR:
 * Collects group member emails ONLY from `groups` documents owned by the SAME owner
 * (`ownerSub` or `ownerEmail`) as the target document being accessed.
 * Prevents an attacker from creating a `groups` doc with a victim's `grp.id` to gain access.
 */
export function collectOwnerScopedGroupMemberEmails(
  targetDoc: Pick<DeskDocument, 'ownerSub' | 'ownerEmail'>,
  allDocs: DeskDocument[]
): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  const targetSub = (targetDoc.ownerSub || '').trim();
  const targetEmail = (targetDoc.ownerEmail || '').trim().toLowerCase();

  for (const doc of allDocs) {
    if (doc.type !== 'groups' || doc.deletedAt || !doc.groupsData?.groups) continue;
    const groupDocSub = (doc.ownerSub || '').trim();
    const groupDocEmail = (doc.ownerEmail || '').trim().toLowerCase();

    const sameOwner =
      (targetSub && groupDocSub && targetSub === groupDocSub) ||
      (!targetSub && !groupDocSub && targetEmail && groupDocEmail === targetEmail) ||
      (targetEmail && groupDocEmail && targetEmail === groupDocEmail && (!targetSub || !groupDocSub));

    if (!sameOwner) continue;

    for (const grp of doc.groupsData.groups) {
      if (!grp?.id) continue;
      map[grp.id] = (grp.members || [])
        .map((m) => (m.email || '').trim().toLowerCase())
        .filter(Boolean);
    }
  }
  return map;
}

/**
 * Checks whether an authenticated user is a member of a Shared Bucket (Ember Bersama)
 * either directly by email or via a group owned by the bucket owner.
 */
export function isUserInSharedBucket(
  bucket: SharedBucket | undefined,
  caller: { sub?: string; legacyAuth0Sub?: string; email?: string; vzMail?: string } | null | undefined,
  allDocs: DeskDocument[]
): boolean {
  if (!bucket || !caller) return false;
  const subs = new Set<string>();
  if (caller.sub && caller.sub.trim()) subs.add(caller.sub.trim());
  if (caller.legacyAuth0Sub && caller.legacyAuth0Sub.trim()) {
    subs.add(caller.legacyAuth0Sub.trim());
  }
  const emails = new Set<string>();
  if (caller.email && caller.email.trim()) emails.add(caller.email.trim().toLowerCase());
  if (caller.vzMail && caller.vzMail.trim()) emails.add(caller.vzMail.trim().toLowerCase());

  if (bucket.ownerSub && subs.has(bucket.ownerSub.trim())) return true;
  if (bucket.ownerEmail && emails.has(bucket.ownerEmail.trim().toLowerCase())) return true;
  if (
    emails.size > 0 &&
    (bucket.memberEmails || []).some((e) => emails.has(e.trim().toLowerCase()))
  ) {
    return true;
  }
  if (emails.size > 0 && (bucket.memberGroupIds || []).length > 0) {
    const ownerGroups = collectOwnerScopedGroupMemberEmails(
      { ownerSub: bucket.ownerSub, ownerEmail: bucket.ownerEmail },
      allDocs
    );
    for (const gid of bucket.memberGroupIds || []) {
      const members = ownerGroups[gid] || [];
      if (members.some((m) => emails.has(m.trim().toLowerCase()))) return true;
    }
  }
  return false;
}

/**
 * Checks whether a document in Recycle Bin has passed its 14-day retention window
 * and is eligible for permanent purge from D1 / KV / R2.
 */
export function isExpiredRecycleBinItem(
  doc: Pick<DeskDocument, 'deletedAt' | 'purgeAt'>,
  nowMs = Date.now()
): boolean {
  if (!doc.deletedAt) return false;
  if (doc.purgeAt) {
    const purgeTime = Date.parse(doc.purgeAt);
    if (!Number.isNaN(purgeTime)) return nowMs >= purgeTime;
  }
  const deletedTime = Date.parse(doc.deletedAt);
  if (Number.isNaN(deletedTime)) return false;
  return nowMs >= deletedTime + RECYCLE_BIN_RETENTION_MS;
}

export function buildSoftDeleteTimestamps(nowMs = Date.now()): {
  deletedAt: string;
  purgeAt: string;
} {
  return {
    deletedAt: new Date(nowMs).toISOString(),
    purgeAt: new Date(nowMs + RECYCLE_BIN_RETENTION_MS).toISOString(),
  };
}

export function computeRecycleBinPurgeDate(nowOrIso: number | string = Date.now()): string {
  const ms = typeof nowOrIso === 'string' ? Date.parse(nowOrIso) || Date.now() : nowOrIso;
  return buildSoftDeleteTimestamps(ms).purgeAt;
}

export function getRecycleBinDaysRemaining(
  doc: Pick<DeskDocument, 'deletedAt' | 'purgeAt'>,
  nowMs = Date.now()
): number {
  if (!doc.deletedAt) return RECYCLE_BIN_RETENTION_DAYS;
  const purgeMs = doc.purgeAt
    ? Date.parse(doc.purgeAt)
    : Date.parse(doc.deletedAt) + RECYCLE_BIN_RETENTION_MS;
  if (Number.isNaN(purgeMs)) return RECYCLE_BIN_RETENTION_DAYS;
  return Math.max(0, Math.ceil((purgeMs - nowMs) / (24 * 60 * 60 * 1000)));
}

/**
 * Validates typed permanent delete-all confirmation phrase.
 */
export function isValidEmptyTrashConfirmation(phrase: string): boolean {
  const normalized = String(phrase || '').trim().toUpperCase();
  return normalized === 'HAPUS SEMUA' || normalized === 'DELETE ALL';
}

/**
 * Extracts typed empty-trash confirmation phrase from JSON body (`confirmText` or legacy `confirmation`)
 * or URL query fallback (protects against HTTP proxies stripping DELETE request bodies).
 */
export function extractEmptyTrashConfirmation(
  body?: { confirmText?: unknown; confirmation?: unknown } | null,
  queryConfirmText?: string | null
): string {
  if (body && typeof body.confirmText === 'string' && body.confirmText.trim()) {
    return body.confirmText.trim();
  }
  if (body && typeof body.confirmation === 'string' && body.confirmation.trim()) {
    return body.confirmation.trim();
  }
  if (typeof queryConfirmText === 'string' && queryConfirmText.trim()) {
    return queryConfirmText.trim();
  }
  return '';
}

// ============================================================================
// VZ Forms Safe File Upload Guard (Size Cap + Injection & Polyglot Defense)
// ============================================================================
const DANGEROUS_FORM_EXTENSIONS = new Set<string>([
  'php', 'phtml', 'phar', 'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx',
  'html', 'htm', 'xhtml', 'svg', 'xml', 'xsl', 'exe', 'dll', 'bat',
  'cmd', 'com', 'msi', 'sh', 'bash', 'zsh', 'ps1', 'vbs', 'scr',
  'jar', 'war', 'py', 'rb', 'pl', 'cgi', 'asp', 'aspx', 'jsp',
  'htaccess', 'env', 'sql', 'sqlite',
]);

const ALLOWED_FORM_EXTENSIONS = new Set<string>([
  'pdf', 'png', 'jpg', 'jpeg', 'webp', 'avif', 'jxl', 'gif',
  'txt', 'csv', 'md', 'odt', 'ods', 'odp', 'docx', 'xlsx', 'pptx', 'rtf', 'zip',
]);

const ALLOWED_FORM_MIME_PREFIXES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/avif',
  'image/jxl',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/vnd.oasis.opendocument.',
  'application/vnd.openxmlformats-officedocument.',
  'application/rtf',
  'application/zip',
];

const SCRIPT_INJECTION_PATTERNS = [
  /<script[\s>]/i,
  /<\?php/i,
  /javascript:/i,
  /onerror\s*=/i,
  /onload\s*=/i,
  /<iframe[\s>]/i,
  /<svg[\s>]/i,
];

export interface FormUploadCheckResult {
  valid: boolean;
  ok: boolean;
  allowed: boolean;
  reason?: string;
  error?: string;
  sanitizedFileName?: string;
}

export interface ResolvedFormRegex {
  pattern: string | null;
  message: string;
}

const FORM_REGEX_PRESET_MAP: Record<Exclude<FormRegexPreset, 'none' | 'custom'>, { pattern: string; messageId: string }> = {
  email: {
    pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$',
    messageId: 'Harap masukkan alamat email yang valid (contoh: nama@domain.com).',
  },
  phone_id: {
    pattern: '^(?:\\+62|62|0)8[1-9][0-9]{7,11}$',
    messageId: 'Harap masukkan nomor telepon Indonesia yang valid (+628... atau 08...).',
  },
  nik_16: {
    pattern: '^\\d{16}$',
    messageId: 'Harap masukkan 16 digit angka NIK/identitas yang valid.',
  },
  url: {
    pattern: '^https?:\\/\\/[^\\s/$.?#].[^\\s]*$',
    messageId: 'Harap masukkan URL http:// atau https:// yang valid.',
  },
  alphanumeric: {
    pattern: '^[a-zA-Z0-9\\s_-]+$',
    messageId: 'Hanya huruf, angka, spasi, garis bawah, atau tanda hubung yang diizinkan.',
  },
  numeric: {
    pattern: '^-?\\d+(?:[.,]\\d+)?$',
    messageId: 'Hanya angka murni yang diizinkan.',
  },
};

export function resolveFormFieldRegex(
  field: Pick<FormField, 'label' | 'regexPreset' | 'regexPattern' | 'regexErrorMessage' | 'regexMessage'>
): ResolvedFormRegex {
  const customMsg = (field.regexErrorMessage || field.regexMessage || '').trim();
  const preset = field.regexPreset || 'none';
  if (preset !== 'none' && preset !== 'custom' && preset in FORM_REGEX_PRESET_MAP) {
    const entry = FORM_REGEX_PRESET_MAP[preset];
    return {
      pattern: entry.pattern,
      message: customMsg || `${field.label}: ${entry.messageId}`,
    };
  }
  const rawPattern = (field.regexPattern || '').trim();
  if (rawPattern && rawPattern.length <= 160 && (preset === 'custom' || preset === 'none')) {
    return {
      pattern: rawPattern,
      message: customMsg || `Format "${field.label}" tidak sesuai pola yang ditentukan.`,
    };
  }
  return { pattern: null, message: customMsg };
}

export function validateFormResponseFields(
  fields: FormField[],
  values: Record<string, string>,
  attachments?: Record<string, { fileName: string; mimeType: string; sizeBytes: number; dataUrl?: string }>
): { ok: true } | { ok: false; error: string } {
  for (const field of fields) {
    if (field.type === 'image' || field.type === 'section_text' || field.type === 'page_break') continue;
    const rawVal = typeof values[field.id] === 'string' ? values[field.id].trim() : '';
    const attached = attachments?.[field.id];
    const effectiveVal = rawVal || (attached ? attached.fileName : '');

    if (field.required && !effectiveVal) {
      return { ok: false, error: `Kolom wajib "${field.label}" belum diisi.` };
    }
    if (!effectiveVal) continue;

    if (field.type === 'integer') {
      if (!/^-?\d+$/.test(effectiveVal)) {
        return { ok: false, error: `"${field.label}" harus berupa bilangan bulat (integer).` };
      }
    }

    if (field.type === 'mc_grid' && field.required && (field.gridRows?.length || 0) > 0) {
      try {
        const parsed = JSON.parse(effectiveVal) as Record<string, string>;
        const missingRow = field.gridRows!.find((row) => !parsed[row] || !String(parsed[row]).trim());
        if (missingRow) {
          return { ok: false, error: `Kolom wajib "${field.label}" belum melengkapi baris "${missingRow}".` };
        }
      } catch {
        // Fallback plain text grid serialization allowed
      }
    }

    const resolvedRx = resolveFormFieldRegex(field);
    if (resolvedRx.pattern && resolvedRx.pattern.length <= 160) {
      try {
        const rx = new RegExp(resolvedRx.pattern);
        if (!rx.test(effectiveVal)) {
          return { ok: false, error: resolvedRx.message };
        }
      } catch {
        // Ignore malformed custom regex
      }
    }

    if (field.type === 'file') {
      const maxSizeMb = field.maxFileSizeMb ?? field.maxFileMb ?? 5;
      if (attached && attached.fileName) {
        const check = validateFormFileUpload({
          fileName: attached.fileName,
          mimeType: attached.mimeType || '',
          sizeBytes: Number(attached.sizeBytes || 1),
          maxSizeMb,
        });
        if (!check.valid) {
          return { ok: false, error: check.reason || 'Unggahan berkas ditolak oleh filter keamanan.' };
        }
        continue;
      }
      try {
        const meta = JSON.parse(effectiveVal) as { name?: string; type?: string; size?: number };
        if (meta && typeof meta.name === 'string') {
          const check = validateFormFileUpload({
            fileName: meta.name,
            mimeType: meta.type || '',
            sizeBytes: Number(meta.size || 1),
            maxSizeMb,
          });
          if (!check.valid) {
            return { ok: false, error: check.reason || 'Unggahan berkas ditolak oleh filter keamanan.' };
          }
          continue;
        }
      } catch {
        // Formatted plain string e.g. "dokumen.pdf (120.5 KB · application/pdf)" or "shell.php.png (12 KB)"
      }
      const extractedName = effectiveVal.split(/\s+\(\d/)[0]?.trim() || effectiveVal;
      const kbMatch = /\((\d+(?:\.\d+)?)\s*KB/i.exec(effectiveVal);
      const mimeMatch = /·\s*([^)]+)\)/i.exec(effectiveVal);
      const check = validateFormFileUpload({
        fileName: extractedName,
        mimeType: mimeMatch ? mimeMatch[1].trim() : '',
        sizeBytes: kbMatch ? Math.max(1, Math.round(Number(kbMatch[1]) * 1024)) : 1024,
        maxSizeMb,
      });
      if (!check.valid) {
        return { ok: false, error: check.reason || 'Unggahan berkas ditolak oleh filter keamanan.' };
      }
    }
  }
  return { ok: true };
}

function rejectUpload(reason: string): FormUploadCheckResult {
  return { valid: false, ok: false, allowed: false, reason, error: reason };
}

export function validateFormFileUpload(input: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  maxBytes?: number;
  maxSizeMb?: number;
  textSample?: string;
}): FormUploadCheckResult {
  const requestedBytes =
    input.maxBytes ?? (input.maxSizeMb ? input.maxSizeMb * 1024 * 1024 : MAX_FORM_ATTACHMENT_BYTES);
  const maxBytes = Math.min(
    MAX_FORM_ATTACHMENT_BYTES,
    Math.max(64 * 1024, requestedBytes)
  );
  const rawName = String(input.fileName || '').trim();
  if (!rawName || rawName.length > 180) {
    return rejectUpload('Nama berkas tidak valid atau terlalu panjang.');
  }
  if (rawName.includes('..') || rawName.includes('/') || rawName.includes('\\') || rawName.includes('\0')) {
    return rejectUpload('Nama berkas mengandung karakter jalur berbahaya.');
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return rejectUpload('Berkas kosong tidak diperbolehkan.');
  }
  if (input.sizeBytes > maxBytes) {
    const mb = (maxBytes / (1024 * 1024)).toFixed(1);
    return rejectUpload(
      `Ukuran berkas melebihi batas keamanan formulir (maks ${mb} MB) untuk mencegah penyalahgunaan penyimpanan.`
    );
  }

  // Check ALL dot-separated segments to block double extensions like `shell.php.png` or `xss.html.txt`
  const segments = rawName.toLowerCase().split('.').filter(Boolean);
  if (segments.length < 2) {
    return rejectUpload('Berkas harus memiliki ekstensi resmi yang valid.');
  }
  const finalExt = segments[segments.length - 1];
  for (let i = 1; i < segments.length; i++) {
    if (DANGEROUS_FORM_EXTENSIONS.has(segments[i])) {
      return rejectUpload(
        `Ekstensi berbahaya (.${segments[i]}) ditolak untuk mencegah injeksi kode.`
      );
    }
  }
  if (!ALLOWED_FORM_EXTENSIONS.has(finalExt)) {
    return rejectUpload(`Format .${finalExt} tidak diizinkan pada unggahan VZ Forms.`);
  }

  const lowerMime = String(input.mimeType || '').toLowerCase().trim();
  if (lowerMime) {
    if (lowerMime.includes('svg') || lowerMime.includes('html') || lowerMime.includes('javascript') || lowerMime.includes('php')) {
      return rejectUpload('Tipe MIME skrip/HTML/SVG diblokir demi keamanan.');
    }
    const mimeAllowed = ALLOWED_FORM_MIME_PREFIXES.some((prefix) => lowerMime.startsWith(prefix));
    if (!mimeAllowed && lowerMime !== 'application/octet-stream') {
      return rejectUpload(`Tipe MIME (${lowerMime}) tidak diizinkan.`);
    }
  }

  if (input.textSample) {
    for (const pattern of SCRIPT_INJECTION_PATTERNS) {
      if (pattern.test(input.textSample)) {
        return rejectUpload(
          'Konten berkas mengandung pola skrip/injeksi yang diblokir secara otomatis.'
        );
      }
    }
  }

  const sanitizedFileName = rawName.replace(/[^a-zA-Z0-9._\- ()]/g, '_');
  return { valid: true, ok: true, allowed: true, sanitizedFileName };
}

// ============================================================================
// Komunikasi & Tim (chat / groups / contacts) At-Rest AES-256-GCM Envelope
// ============================================================================
export const COMM_DOC_TYPES = new Set<string>(['chat', 'groups', 'contacts']);

export interface EncryptedCommEnvelope {
  __vzCommEncV1: true;
  alg: 'AES-GCM-256';
  iv: string;
  ct: string;
}

export function isEncryptedCommEnvelope(val: unknown): val is EncryptedCommEnvelope {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return obj.__vzCommEncV1 === true && typeof obj.iv === 'string' && typeof obj.ct === 'string';
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveCommAesKey(secretMaterial: string, docId: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const digest = await crypto.subtle.digest(
    'SHA-256',
    enc.encode(`vz-desk-comm-at-rest-v1::${secretMaterial}::${docId}`)
  );
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptCommPayloadAtRest(
  payload: unknown,
  docId: string,
  secretMaterial: string
): Promise<EncryptedCommEnvelope> {
  const key = await deriveCommAesKey(secretMaterial, docId);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plainBytes = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBytes);
  return {
    __vzCommEncV1: true,
    alg: 'AES-GCM-256',
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

export async function decryptCommPayloadAtRest<T = unknown>(
  envelope: EncryptedCommEnvelope,
  docId: string,
  secretMaterial: string
): Promise<T | null> {
  try {
    const key = await deriveCommAesKey(secretMaterial, docId);
    const iv = base64ToBytes(envelope.iv);
    const ct = base64ToBytes(envelope.ct);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ct as BufferSource
    );
    return JSON.parse(new TextDecoder().decode(plainBuf)) as T;
  } catch {
    return null;
  }
}

export async function protectCommDocumentForStorage(
  doc: DeskDocument,
  secretMaterial: string
): Promise<DeskDocument> {
  if (!COMM_DOC_TYPES.has(doc.type) || !secretMaterial) return doc;
  const clone: DeskDocument = { ...doc, commEncrypted: true };
  if (doc.type === 'chat' && doc.chatData && !isEncryptedCommEnvelope(doc.chatData)) {
    (clone as unknown as Record<string, unknown>).chatData = await encryptCommPayloadAtRest(
      doc.chatData,
      doc.id,
      secretMaterial
    );
  }
  if (doc.type === 'groups' && doc.groupsData && !isEncryptedCommEnvelope(doc.groupsData)) {
    (clone as unknown as Record<string, unknown>).groupsData = await encryptCommPayloadAtRest(
      doc.groupsData,
      doc.id,
      secretMaterial
    );
  }
  if (doc.type === 'contacts' && doc.contactsData && !isEncryptedCommEnvelope(doc.contactsData)) {
    (clone as unknown as Record<string, unknown>).contactsData = await encryptCommPayloadAtRest(
      doc.contactsData,
      doc.id,
      secretMaterial
    );
  }
  return clone;
}

export async function unprotectCommDocumentFromStorage(
  doc: DeskDocument,
  secretMaterial: string
): Promise<DeskDocument> {
  if (!COMM_DOC_TYPES.has(doc.type) || !secretMaterial) return doc;
  const clone: DeskDocument = { ...doc };
  if (doc.type === 'chat' && isEncryptedCommEnvelope(doc.chatData)) {
    const dec = await decryptCommPayloadAtRest(doc.chatData, doc.id, secretMaterial);
    if (dec) {
      clone.chatData = dec as DeskDocument['chatData'];
      clone.commEncrypted = true;
    }
  }
  if (doc.type === 'groups' && isEncryptedCommEnvelope(doc.groupsData)) {
    const dec = await decryptCommPayloadAtRest(doc.groupsData, doc.id, secretMaterial);
    if (dec) {
      clone.groupsData = dec as DeskDocument['groupsData'];
      clone.commEncrypted = true;
    }
  }
  if (doc.type === 'contacts' && isEncryptedCommEnvelope(doc.contactsData)) {
    const dec = await decryptCommPayloadAtRest(doc.contactsData, doc.id, secretMaterial);
    if (dec) {
      clone.contactsData = dec as DeskDocument['contactsData'];
      clone.commEncrypted = true;
    }
  }
  return clone;
}
