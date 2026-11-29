/**
 * VZ Desk Universal `.anf` (Advanced/Archival Neural File) Cryptographic Engine
 *
 * Modeled on nabhan-rp/chipervaultpro and standardized across all 17 VZ Desk apps
 * plus arbitrary binary files & multi-file ZIP archives under the unified `.anf` extension:
 * - Cipher: AES-256-GCM (random 16-byte salt, random 12-byte IV per container)
 * - KDF: PBKDF2-SHA256 (200,000 iterations for new .anf; auto-compatible with 100k .cvp & 120k .enc)
 * - Modes: Standard .anf, Polyglot Stealth .anf (PDF/ZIP decoy header + explicit headerOffset trailer),
 *          and Double-Encrypted ZIP Archive (.anf -> ZIP -> AES-256-GCM -> single .anf)
 * - 12-Word BIP39-style Mnemonic + PIN-encrypted local vault (never stores plaintext mnemonic)
 * - Universal Decryptor: transparently reads .anf, legacy .cvp (CipherVault Pro), and legacy .enc
 */
import JSZip from 'jszip';
import type { DeskDocType, DeskDocument } from '../types/desk';
import {
  buildVzNativePackage,
  extractDeskDocumentPayload,
  hydrateEmbeddedAssetsToLocalWorkspace,
  isZipMagicBytes,
  parseVzEcosystemFile,
  toVzNativeFilename,
} from './vzFileEcosystem';

export const ANF_EXTENSION = '.anf';
export const ANF_FORMAT_ID = 'vz-anf-v1' as const;
export const ANF_POLYGLOT_MARKER = '---VZ_ANF_v1_SIG---';
export const LEGACY_CVP_POLYGLOT_MARKER = '---CV_PRO_v3_SIG---';
export const DEFAULT_ANF_ITERATIONS = 200_000;
export const LEGACY_CVP_ITERATIONS = 100_000;
export const PIN_VAULT_ITERATIONS = 150_000;
const MIN_DECRYPT_ITERATIONS = 10_000;
const MAX_DECRYPT_ITERATIONS = 1_000_000;

function clampDecryptIterations(raw: unknown, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  const rounded = Math.floor(raw);
  if (rounded < MIN_DECRYPT_ITERATIONS || rounded > MAX_DECRYPT_ITERATIONS) {
    throw new Error('Parameter iterasi enkripsi berkas di luar batas aman (10.000–1.000.000).');
  }
  return rounded;
}

export type AnfContainerMode = 'standard' | 'polyglot';

export interface VzAnfPackage {
  format: typeof ANF_FORMAT_ID;
  v: 4;
  mode: AnfContainerMode;
  cipher: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  fileName: string;
  mimeType: string;
  originalSize: number;
  encryptedAt: string;
  content: string; // base64 ciphertext
  vzDocType?: DeskDocType;
  vzDocTitle?: string;
  isDoubleArchive?: boolean;
  innerCount?: number;
}

export interface LegacyCvpPackage {
  v: number;
  mode?: string;
  fileName: string;
  fileType?: string;
  iv: string;
  salt: string;
  content: string;
}

export interface VzEncryptedBundle {
  format: 'vz-desk-enc-v1';
  cipher: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  meta: {
    title: string;
    docType: string;
    encryptedAt: string;
  };
}

export interface EncryptedLocalVaultRecord {
  format: 'vz-anf-pin-vault-v1';
  cipher: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  createdAt: string;
}

export type DetectedFormatKind =
  | 'vz-anf-polyglot'
  | 'vz-anf-standard'
  | 'legacy-cvp-polyglot'
  | 'legacy-cvp-standard'
  | 'legacy-enc-v1';

export interface DetectedContainerInfo {
  kind: DetectedFormatKind;
  fileName: string;
  mimeType: string;
  mode: AnfContainerMode;
  vzDocType?: DeskDocType;
  vzDocTitle?: string;
  isDoubleArchive?: boolean;
  innerCount?: number;
  encryptedAt?: string;
}

export interface RestoredDeskDocument {
  type: DeskDocType;
  title: string;
  folder?: string;
  patch: Partial<DeskDocument>;
}

export interface DecryptedVaultResult {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  sourceFormat: DetectedFormatKind;
  isDoubleArchive: boolean;
  innerCount?: number;
  restoredDeskDoc?: RestoredDeskDocument;
}

// 256-word clean BIP39-compatible English wordlist for 12-word recovery phrases (96-bit entropy)
const MNEMONIC_WORDLIST: readonly string[] = [
  'abandon', 'ability', 'able', 'about', 'above', 'absent', 'absorb', 'abstract',
  'absurd', 'abuse', 'access', 'accident', 'account', 'accuse', 'achieve', 'acid',
  'acoustic', 'acquire', 'across', 'act', 'action', 'actor', 'actress', 'actual',
  'adapt', 'add', 'addict', 'address', 'adjust', 'admit', 'adult', 'advance',
  'advice', 'aerobic', 'affair', 'afford', 'afraid', 'again', 'age', 'agent',
  'agree', 'ahead', 'aim', 'air', 'airport', 'aisle', 'alarm', 'album',
  'alcohol', 'alert', 'alien', 'all', 'alley', 'allow', 'almost', 'alone',
  'alpha', 'already', 'also', 'alter', 'always', 'amateur', 'amazing', 'among',
  'amount', 'amuse', 'analyst', 'anchor', 'ancient', 'anger', 'angle', 'angry',
  'animal', 'ankle', 'announce', 'annual', 'another', 'answer', 'antenna', 'antique',
  'anxiety', 'any', 'apart', 'apology', 'appear', 'apple', 'approve', 'april',
  'arch', 'arctic', 'area', 'arena', 'argue', 'arm', 'armed', 'armor',
  'army', 'around', 'arrange', 'arrest', 'arrive', 'arrow', 'art', 'artefact',
  'artist', 'artwork', 'ask', 'aspect', 'assault', 'asset', 'assist', 'assume',
  'asthma', 'athlete', 'atom', 'attack', 'attend', 'attitude', 'attract', 'auction',
  'audit', 'august', 'aunt', 'author', 'auto', 'autumn', 'average', 'avocado',
  'avoid', 'awake', 'aware', 'away', 'awesome', 'awful', 'awkward', 'axis',
  'baby', 'bachelor', 'bacon', 'badge', 'bag', 'balance', 'balcony', 'ball',
  'bamboo', 'banana', 'banner', 'bar', 'barely', 'bargain', 'barrel', 'base',
  'basic', 'basket', 'battle', 'beach', 'bean', 'beauty', 'because', 'become',
  'beef', 'before', 'begin', 'behave', 'behind', 'believe', 'below', 'belt',
  'bench', 'benefit', 'best', 'betray', 'better', 'between', 'beyond', 'bicycle',
  'bid', 'bike', 'bind', 'biology', 'bird', 'birth', 'bitter', 'black',
  'blade', 'blame', 'blanket', 'blast', 'bleak', 'bless', 'blind', 'blood',
  'blossom', 'blouse', 'blue', 'blur', 'blush', 'board', 'boat', 'body',
  'boil', 'bomb', 'bone', 'bonus', 'book', 'boost', 'border', 'boring',
  'borrow', 'boss', 'bottom', 'bounce', 'box', 'boy', 'bracket', 'brain',
  'brand', 'brass', 'brave', 'bread', 'breeze', 'brick', 'bridge', 'brief',
  'bright', 'bring', 'brisk', 'broccoli', 'broken', 'bronze', 'broom', 'brother',
  'brown', 'brush', 'bubble', 'buddy', 'budget', 'buffalo', 'build', 'bulb',
  'bulk', 'bullet', 'bundle', 'bunker', 'burden', 'burger', 'burst', 'bus',
  'business', 'busy', 'butter', 'buyer', 'buzz', 'cabbage', 'cabin', 'cable',
];

const ANF_PDF_DECOY_HEADER =
  '%PDF-1.7\n%\u00e2\u00e3\u00cf\u00d3\n1 0 obj\n<< /Length 14 >>\nstream\nVZ-ANF-NEURAL\nendstream\nendobj\n';
const LEGACY_CVP_PDF_HEADER =
  '%PDF-1.7\n%\u00e2\u00e3\u00cf\u00d3\n1 0 obj\n<< /Length 12 >>\nstream\nCIPHERVAULT\nendstream\nendobj\n';
const ZIP_DECOY_HEADER = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00]);

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    let chunk = '';
    for (let j = 0; j < slice.length; j++) {
      chunk += String.fromCharCode(slice[j]);
    }
    binary += chunk;
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function sanitizeRestoredFilename(rawName: string, fallback = 'vz-restored-file'): string {
  const stripped = (rawName || '')
    .replace(/\\/g, '/')
    .split('/')
    .pop() || '';
  const cleaned = stripped
    .replace(/[\x00-\x1f\x7f<>:"|?*]/g, '')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

/**
 * Guarantees every encrypted output in the VZ ecosystem ends cleanly in `.anf`
 * (Advanced/Archival Neural File), stripping prior extensions like `.zip`, `.pdf`, `.md`, `.cvp`, `.enc`.
 */
export function toAnfFilename(rawName: string): string {
  const safe = sanitizeRestoredFilename(rawName, 'vz-vault-file');
  const withoutKnownExt = safe.replace(/\.(anf|cvp|enc)$/i, '');
  const lastDot = withoutKnownExt.lastIndexOf('.');
  const stem =
    lastDot > 0 && withoutKnownExt.length - lastDot <= 8
      ? withoutKnownExt.slice(0, lastDot)
      : withoutKnownExt;
  const slug = stem
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return `${slug || 'vz-vault-file'}${ANF_EXTENSION}`;
}

export function generateMnemonic(wordCount = 12): string[] {
  const rand = new Uint32Array(wordCount);
  globalThis.crypto.getRandomValues(rand);
  return Array.from(rand, (val) => MNEMONIC_WORDLIST[val % MNEMONIC_WORDLIST.length]);
}

export function normalizeMnemonicInput(raw: string): string[] {
  return raw
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

// ============================================================================
// PIN-Protected Local Mnemonic Vault (zero plaintext mnemonic in localStorage)
// ============================================================================

export async function encryptMnemonicWithPin(
  words: string[],
  pin: string
): Promise<EncryptedLocalVaultRecord> {
  const cleanPin = pin.trim();
  if (!/^\d{4,6}$/.test(cleanPin)) {
    throw new Error('PIN harus terdiri dari 4 hingga 6 angka.');
  }
  if (words.length !== 12) {
    throw new Error('Frasa pemulihan harus terdiri dari tepat 12 kata.');
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(cleanPin, salt, PIN_VAULT_ITERATIONS);
  const plaintext = new TextEncoder().encode(JSON.stringify({ words }));
  const encrypted = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(plaintext)
  );
  return {
    format: 'vz-anf-pin-vault-v1',
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PIN_VAULT_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    createdAt: new Date().toISOString(),
  };
}

export async function decryptMnemonicWithPin(
  record: EncryptedLocalVaultRecord,
  pin: string
): Promise<string[]> {
  const cleanPin = pin.trim();
  if (!/^\d{4,6}$/.test(cleanPin)) {
    throw new Error('PIN tidak valid (harus 4–6 angka).');
  }
  const salt = base64ToBytes(record.salt);
  const iv = base64ToBytes(record.iv);
  const ciphertext = base64ToBytes(record.ciphertext);
  const key = await deriveAesKey(
    cleanPin,
    salt,
    clampDecryptIterations(record.iterations ?? PIN_VAULT_ITERATIONS, PIN_VAULT_ITERATIONS)
  );

  try {
    const decrypted = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ciphertext)
    );
    const parsed = JSON.parse(new TextDecoder().decode(decrypted)) as { words?: unknown };
    if (!Array.isArray(parsed.words) || parsed.words.length !== 12) {
      throw new Error('Korup');
    }
    return parsed.words.map((w) => String(w));
  } catch {
    throw new Error('PIN salah. Tidak dapat membuka kunci brankas.');
  }
}

// ============================================================================
// Full 17-App VZ Desk Document Serialization & Restoration
// ============================================================================

interface SerializedDeskEnvelope {
  envelope: 'vz-desk-doc-payload-v1';
  type: DeskDocType;
  title: string;
  folder: string;
  payload: Partial<DeskDocument>;
}

const VALID_DOC_TYPES = new Set<DeskDocType>([
  'docs', 'sheets', 'presentations', 'forms', 'diary', 'press',
  'flowcharts', 'draw', 'craft', 'design', 'motion',
  'math', 'ekonometrics', 'metrics',
  'chat', 'groups', 'contacts',
]);

export function serializeDeskDocumentForAnf(doc: DeskDocument): {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  vzDocType: DeskDocType;
  vzDocTitle: string;
} {
  const payload = extractDeskDocumentPayload(doc);

  const envelope: SerializedDeskEnvelope = {
    envelope: 'vz-desk-doc-payload-v1',
    type: doc.type,
    title: doc.title,
    folder: doc.folder,
    payload,
  };

  return {
    bytes: new TextEncoder().encode(JSON.stringify(envelope, null, 2)),
    fileName: toVzNativeFilename(doc.title, doc.type),
    mimeType: 'application/json',
    vzDocType: doc.type,
    vzDocTitle: doc.title,
  };
}

/**
 * Preferred async serializer for .anf Vault packaging:
 * produces a real compressed VZ Open Package v2 ZIP container (.vzdoc, .vzsheet, .vzdiary, etc.)
 * complete with manifest, SHA-256 checksum, and binary embedded assets.
 */
export async function serializeDeskDocumentPackageForAnf(doc: DeskDocument): Promise<{
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  vzDocType: DeskDocType;
  vzDocTitle: string;
}> {
  const pkg = await buildVzNativePackage(doc);
  return {
    bytes: pkg.bytes,
    fileName: pkg.fileName,
    mimeType: pkg.format.mimeType,
    vzDocType: doc.type,
    vzDocTitle: doc.title,
  };
}

export function tryParseRestoredDeskDocument(
  bytes: Uint8Array,
  fallbackTitle?: string,
  fallbackDocType?: DeskDocType
): RestoredDeskDocument | undefined {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const trimmed = text.trim();
    if (trimmed.startsWith('{')) {
      const parsed = JSON.parse(trimmed) as Partial<SerializedDeskEnvelope>;
      if (
        parsed.envelope === 'vz-desk-doc-payload-v1' &&
        parsed.type &&
        VALID_DOC_TYPES.has(parsed.type) &&
        parsed.payload &&
        typeof parsed.payload === 'object'
      ) {
        return {
          type: parsed.type,
          title: parsed.title || fallbackTitle || 'Decrypted VZ Document',
          folder: parsed.folder,
          patch: parsed.payload,
        };
      }
    }
    // Legacy .enc plaintext docs fallback
    if (fallbackDocType && VALID_DOC_TYPES.has(fallbackDocType)) {
      if (fallbackDocType === 'docs') {
        return {
          type: 'docs',
          title: fallbackTitle || 'Decrypted VZ Document',
          patch: { docContent: text },
        };
      }
      if (fallbackDocType === 'presentations') {
        return {
          type: 'presentations',
          title: fallbackTitle || 'Decrypted VZ Deck',
          patch: { presentationData: { markdown: text, theme: 'editorial' } },
        };
      }
    }
  } catch {
    // Non-UTF8 binary file (PDF, ZIP, image, etc.)
  }
  return undefined;
}

// ============================================================================
// Polyglot Packing & Unpacking (`.anf` v1 + legacy `.cvp` v3 compatibility)
// ============================================================================

function findMarkerIndexFromEnd(haystack: Uint8Array, needle: Uint8Array, maxTail = 128_000): number {
  const searchLimit = Math.max(0, haystack.length - maxTail);
  for (let i = haystack.length - needle.length; i >= searchLimit; i--) {
    let match = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        match = false;
        break;
      }
    }
    if (match) return i;
  }
  return -1;
}

function concatUint8Arrays(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((acc, p) => acc + p.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.byteLength;
  }
  return out;
}

function packAnfPolyglotBytes(pkg: VzAnfPackage, ciphertextBytes: Uint8Array): Uint8Array {
  const encoder = new TextEncoder();
  const decoyHeader = pkg.mimeType.includes('pdf')
    ? encoder.encode(ANF_PDF_DECOY_HEADER)
    : ZIP_DECOY_HEADER;

  const trailer = JSON.stringify({
    format: ANF_FORMAT_ID,
    v: 4,
    mode: 'polyglot',
    iterations: pkg.iterations,
    headerOffset: decoyHeader.byteLength,
    iv: pkg.iv,
    salt: pkg.salt,
    fileName: pkg.fileName,
    mimeType: pkg.mimeType,
    originalSize: pkg.originalSize,
    encryptedAt: pkg.encryptedAt,
    vzDocType: pkg.vzDocType,
    vzDocTitle: pkg.vzDocTitle,
    isDoubleArchive: pkg.isDoubleArchive,
    innerCount: pkg.innerCount,
  });

  return concatUint8Arrays([
    decoyHeader,
    ciphertextBytes,
    encoder.encode(ANF_POLYGLOT_MARKER),
    encoder.encode(trailer),
  ]);
}

interface ParsedContainerInternal {
  info: DetectedContainerInfo;
  salt: Uint8Array;
  iv: Uint8Array;
  ciphertext: Uint8Array;
  iterations: number;
}

function parseContainerBytes(input: ArrayBuffer | Uint8Array): ParsedContainerInternal | null {
  const uint8 = input instanceof Uint8Array ? input : new Uint8Array(input);
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  // 1. Check VZ .anf Polyglot trailer (`---VZ_ANF_v1_SIG---`)
  const anfMarker = encoder.encode(ANF_POLYGLOT_MARKER);
  const anfMarkerIdx = findMarkerIndexFromEnd(uint8, anfMarker);
  if (anfMarkerIdx !== -1) {
    try {
      const meta = JSON.parse(decoder.decode(uint8.subarray(anfMarkerIdx + anfMarker.length))) as {
        headerOffset?: number;
        iv?: string;
        salt?: string;
        iterations?: number;
        fileName?: string;
        mimeType?: string;
        encryptedAt?: string;
        vzDocType?: DeskDocType;
        vzDocTitle?: string;
        isDoubleArchive?: boolean;
        innerCount?: number;
      };
      if (meta.iv && meta.salt) {
        const headerOffset =
          typeof meta.headerOffset === 'number' && meta.headerOffset >= 0 && meta.headerOffset < anfMarkerIdx
            ? meta.headerOffset
            : meta.mimeType?.includes('pdf')
            ? encoder.encode(ANF_PDF_DECOY_HEADER).byteLength
            : ZIP_DECOY_HEADER.byteLength;
        return {
          info: {
            kind: 'vz-anf-polyglot',
            fileName: sanitizeRestoredFilename(meta.fileName || 'restored-file'),
            mimeType: meta.mimeType || 'application/octet-stream',
            mode: 'polyglot',
            vzDocType: meta.vzDocType,
            vzDocTitle: meta.vzDocTitle,
            isDoubleArchive: Boolean(meta.isDoubleArchive),
            innerCount: meta.innerCount,
            encryptedAt: meta.encryptedAt,
          },
          salt: base64ToBytes(meta.salt),
          iv: base64ToBytes(meta.iv),
          ciphertext: uint8.slice(headerOffset, anfMarkerIdx),
          iterations: clampDecryptIterations(meta.iterations ?? DEFAULT_ANF_ITERATIONS, DEFAULT_ANF_ITERATIONS),
        };
      }
    } catch {
      return null;
    }
  }

  // 2. Check Legacy CipherVault Pro Polyglot trailer (`---CV_PRO_v3_SIG---`)
  const cvpMarker = encoder.encode(LEGACY_CVP_POLYGLOT_MARKER);
  const cvpMarkerIdx = findMarkerIndexFromEnd(uint8, cvpMarker);
  if (cvpMarkerIdx !== -1) {
    try {
      const meta = JSON.parse(decoder.decode(uint8.subarray(cvpMarkerIdx + cvpMarker.length))) as {
        iv?: string;
        salt?: string;
        fileName?: string;
        fileType?: string;
      };
      if (meta.iv && meta.salt) {
        const headerOffset = meta.fileType?.includes('pdf')
          ? encoder.encode(LEGACY_CVP_PDF_HEADER).byteLength
          : 10;
        return {
          info: {
            kind: 'legacy-cvp-polyglot',
            fileName: sanitizeRestoredFilename(meta.fileName || 'restored-cvp-file'),
            mimeType: meta.fileType || 'application/octet-stream',
            mode: 'polyglot',
            isDoubleArchive: meta.fileType === 'application/zip',
          },
          salt: base64ToBytes(meta.salt),
          iv: base64ToBytes(meta.iv),
          ciphertext: uint8.slice(headerOffset, cvpMarkerIdx),
          iterations: LEGACY_CVP_ITERATIONS,
        };
      }
    } catch {
      return null;
    }
  }

  // 3. Check JSON-wrapped containers (.anf Standard, legacy .cvp Standard, legacy .enc v1)
  try {
    const text = decoder.decode(uint8).trim();
    if (!text.startsWith('{')) return null;
    const parsed = JSON.parse(text) as Record<string, unknown>;

    // 3a. VZ .anf Standard (`vz-anf-v1`)
    if (
      parsed.format === ANF_FORMAT_ID &&
      typeof parsed.salt === 'string' &&
      typeof parsed.iv === 'string' &&
      typeof parsed.content === 'string'
    ) {
      return {
        info: {
          kind: 'vz-anf-standard',
          fileName: sanitizeRestoredFilename(String(parsed.fileName || 'restored-file')),
          mimeType: String(parsed.mimeType || 'application/octet-stream'),
          mode: 'standard',
          vzDocType:
            typeof parsed.vzDocType === 'string' && VALID_DOC_TYPES.has(parsed.vzDocType as DeskDocType)
              ? (parsed.vzDocType as DeskDocType)
              : undefined,
          vzDocTitle: typeof parsed.vzDocTitle === 'string' ? parsed.vzDocTitle : undefined,
          isDoubleArchive: Boolean(parsed.isDoubleArchive),
          innerCount: typeof parsed.innerCount === 'number' ? parsed.innerCount : undefined,
          encryptedAt: typeof parsed.encryptedAt === 'string' ? parsed.encryptedAt : undefined,
        },
        salt: base64ToBytes(parsed.salt),
        iv: base64ToBytes(parsed.iv),
        ciphertext: base64ToBytes(parsed.content),
        iterations: clampDecryptIterations(
          parsed.iterations ?? DEFAULT_ANF_ITERATIONS,
          DEFAULT_ANF_ITERATIONS
        ),
      };
    }

    // 3b. Legacy CipherVault Pro `.cvp` Standard (`v: 3`, `content`, `iv`, `salt`)
    if (
      typeof parsed.v === 'number' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.iv === 'string' &&
      typeof parsed.content === 'string' &&
      typeof parsed.fileName === 'string'
    ) {
      const mimeType = typeof parsed.fileType === 'string' && parsed.fileType
        ? parsed.fileType
        : 'application/octet-stream';
      return {
        info: {
          kind: 'legacy-cvp-standard',
          fileName: sanitizeRestoredFilename(parsed.fileName),
          mimeType,
          mode: 'standard',
          isDoubleArchive: mimeType === 'application/zip' || parsed.fileName.toLowerCase().endsWith('.zip'),
        },
        salt: base64ToBytes(parsed.salt),
        iv: base64ToBytes(parsed.iv),
        ciphertext: base64ToBytes(parsed.content),
        iterations: LEGACY_CVP_ITERATIONS,
      };
    }

    // 3c. Legacy VZ Desk `.enc` (`vz-desk-enc-v1`)
    if (
      parsed.format === 'vz-desk-enc-v1' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.iv === 'string' &&
      typeof parsed.ciphertext === 'string' &&
      typeof parsed.iterations === 'number'
    ) {
      const meta = (parsed.meta && typeof parsed.meta === 'object'
        ? parsed.meta
        : {}) as Partial<VzEncryptedBundle['meta']>;
      const rawDocType = typeof meta.docType === 'string' ? meta.docType : 'docs';
      const vzDocType = VALID_DOC_TYPES.has(rawDocType as DeskDocType)
        ? (rawDocType as DeskDocType)
        : 'docs';
      const title = meta.title || 'Decrypted VZ Document';
      return {
        info: {
          kind: 'legacy-enc-v1',
          fileName: sanitizeRestoredFilename(`${title}.md`),
          mimeType: 'text/markdown;charset=utf-8',
          mode: 'standard',
          vzDocType,
          vzDocTitle: title,
          encryptedAt: meta.encryptedAt,
        },
        salt: base64ToBytes(parsed.salt),
        iv: base64ToBytes(parsed.iv),
        ciphertext: base64ToBytes(parsed.ciphertext),
        iterations: clampDecryptIterations(parsed.iterations, 120_000),
      };
    }
  } catch {
    return null;
  }

  return null;
}

export function inspectEncryptedBytes(input: ArrayBuffer | Uint8Array): DetectedContainerInfo | null {
  const parsed = parseContainerBytes(input);
  return parsed ? parsed.info : null;
}

// ============================================================================
// Core .anf Encryption & Double-Encrypted ZIP Archive Pipelines
// ============================================================================

export async function encryptBytesToAnf(
  data: Uint8Array | ArrayBuffer,
  passphrase: string,
  options: {
    fileName: string;
    mimeType?: string;
    mode?: AnfContainerMode;
    vzDocType?: DeskDocType;
    vzDocTitle?: string;
    isDoubleArchive?: boolean;
    innerCount?: number;
  }
): Promise<{ bytes: Uint8Array; outputFileName: string; pkg: VzAnfPackage }> {
  const cleanPass = passphrase.trim();
  if (!cleanPass || cleanPass.length < 4) {
    throw new Error('Passphrase atau kunci enkripsi minimal 4 karakter.');
  }

  const rawBytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const mode: AnfContainerMode = options.mode || 'standard';
  const mimeType = options.mimeType || 'application/octet-stream';
  const safeOriginalName = sanitizeRestoredFilename(options.fileName, 'vz-file');
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(cleanPass, salt, DEFAULT_ANF_ITERATIONS);

  const encryptedBuf = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(rawBytes)
  );
  const ciphertextBytes = new Uint8Array(encryptedBuf);

  const pkg: VzAnfPackage = {
    format: ANF_FORMAT_ID,
    v: 4,
    mode,
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: DEFAULT_ANF_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    fileName: safeOriginalName,
    mimeType,
    originalSize: rawBytes.byteLength,
    encryptedAt: new Date().toISOString(),
    content: mode === 'standard' ? bytesToBase64(ciphertextBytes) : '',
    vzDocType: options.vzDocType,
    vzDocTitle: options.vzDocTitle,
    isDoubleArchive: options.isDoubleArchive,
    innerCount: options.innerCount,
  };

  const outBytes =
    mode === 'polyglot'
      ? packAnfPolyglotBytes(pkg, ciphertextBytes)
      : new TextEncoder().encode(JSON.stringify(pkg, null, 2));

  return {
    bytes: outBytes,
    outputFileName: toAnfFilename(options.vzDocTitle || safeOriginalName),
    pkg,
  };
}

export async function encryptMultipleToDoubleZipAnf(
  entries: Array<{
    bytes: Uint8Array | ArrayBuffer;
    fileName: string;
    mimeType?: string;
    vzDocType?: DeskDocType;
    vzDocTitle?: string;
  }>,
  passphrase: string,
  options: {
    archiveName?: string;
    mode?: AnfContainerMode;
    onProgress?: (pct: number) => void;
  } = {}
): Promise<{ bytes: Uint8Array; outputFileName: string; pkg: VzAnfPackage; innerFiles: string[] }> {
  if (entries.length === 0) {
    throw new Error('Pilih minimal 1 berkas untuk dibuat arsip terenkripsi .anf.');
  }

  const mode = options.mode || 'standard';
  const zip = new JSZip();
  const innerFiles: string[] = [];
  const usedNames = new Set<string>();

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const single = await encryptBytesToAnf(entry.bytes, passphrase, {
      fileName: entry.fileName,
      mimeType: entry.mimeType,
      mode,
      vzDocType: entry.vzDocType,
      vzDocTitle: entry.vzDocTitle,
    });

    let uniqueName = single.outputFileName;
    let suffix = 2;
    while (usedNames.has(uniqueName)) {
      uniqueName = single.outputFileName.replace(/\.anf$/i, `-${suffix}.anf`);
      suffix += 1;
    }
    usedNames.add(uniqueName);
    innerFiles.push(uniqueName);
    zip.file(uniqueName, single.bytes);

    options.onProgress?.(Math.round(((i + 1) / (entries.length + 1)) * 85));
  }

  const zipUint8 = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  options.onProgress?.(92);

  const archiveStem = (options.archiveName || 'vz-vault-archive').replace(/\.(zip|anf)$/i, '');
  const doubleEncrypted = await encryptBytesToAnf(zipUint8, passphrase, {
    fileName: `${archiveStem}.zip`,
    mimeType: 'application/zip',
    mode,
    isDoubleArchive: true,
    innerCount: innerFiles.length,
  });

  options.onProgress?.(100);
  return {
    bytes: doubleEncrypted.bytes,
    outputFileName: toAnfFilename(archiveStem),
    pkg: doubleEncrypted.pkg,
    innerFiles,
  };
}

// ============================================================================
// Universal Decryptor (.anf Standard/Polyglot, legacy .cvp, legacy .enc)
// ============================================================================

export async function decryptUniversalVault(
  input: ArrayBuffer | Uint8Array,
  passphrase: string
): Promise<DecryptedVaultResult> {
  const cleanPass = passphrase.trim();
  if (!cleanPass) {
    throw new Error('Masukkan kunci 12-kata atau passphrase terlebih dahulu.');
  }

  const parsed = parseContainerBytes(input);
  if (!parsed) {
    throw new Error('Format kontainer tidak dikenali. Pastikan berkas adalah .anf, .cvp, atau .enc yang valid.');
  }

  const key = await deriveAesKey(cleanPass, parsed.salt, parsed.iterations);
  let decryptedBuf: ArrayBuffer;
  try {
    decryptedBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(parsed.iv) },
      key,
      toArrayBuffer(parsed.ciphertext)
    );
  } catch {
    throw new Error('Passphrase atau kunci 12-kata tidak cocok, atau berkas telah termodifikasi.');
  }

  const bytes = new Uint8Array(decryptedBuf);
  let restoredDeskDoc: RestoredDeskDocument | undefined;
  if (!parsed.info.isDoubleArchive) {
    if (isZipMagicBytes(bytes)) {
      try {
        const unpacked = await parseVzEcosystemFile(
          bytes,
          parsed.info.vzDocTitle || parsed.info.fileName
        );
        if (unpacked.kind === 'package') {
          hydrateEmbeddedAssetsToLocalWorkspace(unpacked.restoredAssets);
          restoredDeskDoc = unpacked.restoredDoc;
        }
      } catch {
        // Not a VZ Package ZIP (e.g. arbitrary user ZIP file) — leave restoredDeskDoc undefined
      }
    }
    if (!restoredDeskDoc) {
      restoredDeskDoc = tryParseRestoredDeskDocument(
        bytes,
        parsed.info.vzDocTitle,
        parsed.info.vzDocType
      );
    }
  }

  return {
    bytes,
    fileName: parsed.info.fileName,
    mimeType: parsed.info.mimeType,
    sourceFormat: parsed.info.kind,
    isDoubleArchive: Boolean(parsed.info.isDoubleArchive),
    innerCount: parsed.info.innerCount,
    restoredDeskDoc,
  };
}

export async function extractAndDecryptZipArchive(
  zipBytes: Uint8Array,
  passphrase: string
): Promise<DecryptedVaultResult[]> {
  const zip = await JSZip.loadAsync(zipBytes);
  const results: DecryptedVaultResult[] = [];
  const fileNames = Object.keys(zip.files).filter((name) => !zip.files[name].dir);

  for (const name of fileNames) {
    const innerBytes = await zip.files[name].async('uint8array');
    const detected = inspectEncryptedBytes(innerBytes);
    if (detected) {
      const decrypted = await decryptUniversalVault(innerBytes, passphrase);
      results.push(decrypted);
    } else {
      results.push({
        bytes: innerBytes,
        fileName: sanitizeRestoredFilename(name),
        mimeType: 'application/octet-stream',
        sourceFormat: 'vz-anf-standard',
        isDoubleArchive: false,
      });
    }
  }
  return results;
}

// ============================================================================
// Backward-compatible legacy helpers (preserved for existing callers & tests)
// ============================================================================

export async function encryptToVzVault(
  plaintext: string,
  passphrase: string,
  meta: { title: string; docType: string }
): Promise<string> {
  if (!passphrase || passphrase.length < 4) {
    throw new Error('Passphrase must be at least 4 characters');
  }
  const iterations = 120000;
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, iterations);

  const enc = new TextEncoder();
  const encrypted = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    enc.encode(plaintext)
  );

  const bundle: VzEncryptedBundle = {
    format: 'vz-desk-enc-v1',
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    meta: {
      title: meta.title,
      docType: meta.docType,
      encryptedAt: new Date().toISOString(),
    },
  };

  return JSON.stringify(bundle, null, 2);
}

export async function decryptFromVzVault(
  encFileContent: string,
  passphrase: string
): Promise<{ plaintext: string; meta: VzEncryptedBundle['meta'] }> {
  let parsed: Partial<VzEncryptedBundle>;
  try {
    parsed = JSON.parse(encFileContent) as Partial<VzEncryptedBundle>;
  } catch {
    throw new Error('Invalid .enc container format');
  }

  if (
    parsed.format !== 'vz-desk-enc-v1' ||
    !parsed.salt ||
    !parsed.iv ||
    !parsed.ciphertext ||
    !parsed.iterations
  ) {
    throw new Error('Unsupported or corrupted VZ Desk .enc file');
  }

  const salt = base64ToBytes(parsed.salt);
  const iv = base64ToBytes(parsed.iv);
  const ciphertext = base64ToBytes(parsed.ciphertext);
  const key = await deriveAesKey(
    passphrase,
    salt,
    clampDecryptIterations(parsed.iterations, 120_000)
  );

  try {
    const decrypted = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ciphertext)
    );
    const dec = new TextDecoder();
    return {
      plaintext: dec.decode(decrypted),
      meta: parsed.meta ?? { title: 'Decrypted Document', docType: 'docs', encryptedAt: '' },
    };
  } catch {
    throw new Error('Incorrect passphrase or tampered .enc payload');
  }
}

// ============================================================================
// Opt-In 3-Mode VZ Vault Access PIN Policy (PBKDF2-SHA256 · 150,000 iterations)
// ============================================================================

export type VaultPinMode = 'full_lock' | 'sensitive_only' | 'first_run_prompt';
export type VaultAutoLockMinutes = 1 | 5 | 15;

export interface VaultPinVerifier {
  algorithm: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  hash: string;
  createdAt: string;
}

export interface VaultPinConfig {
  enabled: boolean;
  mode: VaultPinMode;
  autoLockMinutes: VaultAutoLockMinutes;
  lockOnTabSwitch: boolean;
  failedAttempts: number;
  maxAttempts: 5;
  verifier: VaultPinVerifier | null;
  firstRunGuideDismissed?: boolean;
  lastAutoResetAt?: string;
}

export const VAULT_PIN_MAX_ATTEMPTS = 5 as const;

export const DEFAULT_VAULT_PIN_CONFIG: VaultPinConfig = {
  enabled: false,
  mode: 'first_run_prompt',
  autoLockMinutes: 5,
  lockOnTabSwitch: true,
  failedAttempts: 0,
  maxAttempts: VAULT_PIN_MAX_ATTEMPTS,
  verifier: null,
  firstRunGuideDismissed: false,
};

function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePinVerifierHash(
  pin: string,
  salt: Uint8Array,
  iterations: number
): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  return new Uint8Array(bits);
}

/**
 * Generates a salted PBKDF2-SHA256 (150,000 iterations) PIN verifier.
 * The raw PIN is never stored anywhere.
 */
export async function createVaultPinVerifier(pin: string): Promise<VaultPinVerifier> {
  const cleanPin = pin.trim();
  if (!/^\d{4,6}$/.test(cleanPin)) {
    throw new Error('PIN harus terdiri dari 4 hingga 6 angka.');
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const hashBytes = await derivePinVerifierHash(cleanPin, salt, PIN_VAULT_ITERATIONS);
  return {
    algorithm: 'PBKDF2-SHA256',
    iterations: PIN_VAULT_ITERATIONS,
    salt: bytesToBase64(salt),
    hash: bytesToBase64(hashBytes),
    createdAt: new Date().toISOString(),
  };
}

/**
 * Verifies a 4-6 digit PIN against a stored salted PBKDF2-SHA256 verifier
 * using constant-time byte comparison.
 */
export async function verifyVaultPin(
  pin: string,
  verifier: VaultPinVerifier | null | undefined
): Promise<boolean> {
  if (!verifier || verifier.algorithm !== 'PBKDF2-SHA256') return false;
  const cleanPin = pin.trim();
  if (!/^\d{4,6}$/.test(cleanPin)) return false;

  try {
    const salt = base64ToBytes(verifier.salt);
    const expectedHash = base64ToBytes(verifier.hash);
    const iterations = clampDecryptIterations(verifier.iterations, PIN_VAULT_ITERATIONS);
    const actualHash = await derivePinVerifierHash(cleanPin, salt, iterations);
    return constantTimeEqualBytes(actualHash, expectedHash);
  } catch {
    return false;
  }
}

export interface VaultPinAttemptOutcome {
  nextConfig: VaultPinConfig;
  autoResetTriggered: boolean;
  remainingAttempts: number;
}

/**
 * Pure state machine for PIN attempt tracking:
 * - On match: resets failedAttempts to 0.
 * - On mismatch: increments failedAttempts; at 5 consecutive failures,
 *   auto-resets the local PIN lock & wipes the verifier to prevent brute force.
 */
export function applyVaultPinAttemptResult(
  config: VaultPinConfig,
  matched: boolean,
  nowIso: string = new Date().toISOString()
): VaultPinAttemptOutcome {
  const maxAttempts = config.maxAttempts || VAULT_PIN_MAX_ATTEMPTS;

  if (matched) {
    return {
      nextConfig: {
        ...config,
        failedAttempts: 0,
      },
      autoResetTriggered: false,
      remainingAttempts: maxAttempts,
    };
  }

  const nextFailed = (config.failedAttempts || 0) + 1;
  if (nextFailed >= maxAttempts) {
    return {
      nextConfig: {
        ...DEFAULT_VAULT_PIN_CONFIG,
        autoLockMinutes: config.autoLockMinutes,
        lockOnTabSwitch: config.lockOnTabSwitch,
        firstRunGuideDismissed: false,
        lastAutoResetAt: nowIso,
      },
      autoResetTriggered: true,
      remainingAttempts: 0,
    };
  }

  return {
    nextConfig: {
      ...config,
      failedAttempts: nextFailed,
    },
    autoResetTriggered: false,
    remainingAttempts: Math.max(0, maxAttempts - nextFailed),
  };
}

// ============================================================================
// Zero-Knowledge Cloud .anf Vault Backup Validation (Anti-Abuse, Desk-Only)
// ============================================================================

export const ANF_CLOUD_BACKUP_MAX_BYTES = 2 * 1024 * 1024; // 2 MB max per backup
export const ANF_CLOUD_BACKUP_MAX_ITEMS = 10; // Max 10 cloud backups per user
export const ANF_CLOUD_BACKUP_MAX_TOTAL_BYTES = 10 * 1024 * 1024; // 10 MB total per user

export type DeskAnfCloudValidationResult =
  | {
      ok: true;
      info: DetectedContainerInfo & { vzDocType: DeskDocType };
      sizeBytes: number;
    }
  | {
      ok: false;
      error: string;
    };

/**
 * Validates that an `.anf` container is strictly generated by one of VZ Desk's 17 native apps
 * (Diary, Docs, Sheets, Presentations, etc.) and NOT a manual external file upload.
 *
 * The server only inspects the outer unencrypted metadata header (`format`, `vzDocType`, `fileName`)
 * while the ciphertext remains 100% client-encrypted (zero-knowledge — passphrase/keys never leave client).
 */
export function validateDeskGeneratedAnfForCloudBackup(
  input: ArrayBuffer | Uint8Array,
  maxBytes: number = ANF_CLOUD_BACKUP_MAX_BYTES
): DeskAnfCloudValidationResult {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength === 0) {
    return { ok: false, error: 'Berkas .anf kosong.' };
  }
  if (bytes.byteLength > maxBytes) {
    return {
      ok: false,
      error: `Ukuran cadangan .anf melebihi batas ${(maxBytes / (1024 * 1024)).toFixed(1)} MB. Gunakan unduh ke perangkat lokal.`,
    };
  }

  const info = inspectEncryptedBytes(bytes);
  if (!info) {
    return {
      ok: false,
      error: 'Format kontainer .anf tidak valid atau rusak.',
    };
  }

  if (info.kind !== 'vz-anf-standard' && info.kind !== 'vz-anf-polyglot') {
    return {
      ok: false,
      error: 'Hanya kontainer .anf v1 hasil enkripsi resmi VZ Desk yang diizinkan disimpan ke cloud.',
    };
  }

  if (info.isDoubleArchive) {
    return {
      ok: false,
      error: 'Arsip multi-berkas eksternal tidak dapat dicadangkan ke cloud untuk mencegah penyalahgunaan penyimpanan. Unduh ke perangkat lokal.',
    };
  }

  if (!info.vzDocType || !VALID_DOC_TYPES.has(info.vzDocType)) {
    return {
      ok: false,
      error: 'Cadangan cloud .anf hanya diizinkan untuk berkas yang dibuat langsung dari 17 aplikasi VZ Desk (bukan unggahan berkas manual).',
    };
  }

  return {
    ok: true,
    info: info as DetectedContainerInfo & { vzDocType: DeskDocType },
    sizeBytes: bytes.byteLength,
  };
}

export function encodeAnfBytesToBase64(bytes: Uint8Array): string {
  return bytesToBase64(bytes);
}

export function decodeAnfBase64ToBytes(b64: string): Uint8Array {
  return base64ToBytes(b64);
}


