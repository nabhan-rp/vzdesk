import type {
  DeskDocument,
  DocumentStorageMeta,
  DocumentStorageTier,
  DrawData,
  FormDataModel,
  FormResponseRecord,
} from '../types/desk';
import {
  protectCommDocumentForStorage,
  unprotectCommDocumentFromStorage,
} from './securityPolicy';

/**
 * 3-Tier Hybrid Storage Engine for all 17 VZ Desk applications:
 *
 * - Tier 1 (`d1_inline`): UTF-8 JSON <= 180 KB -> stored directly in `documents.payload_json` (0 extra queries, 0 R2 ops).
 * - Tier 2 (`d1_chunked`): UTF-8 JSON > 180 KB and gzipped <= 1 MB -> gzip-compressed, Base64-encoded, sliced into
 *   <= 220 KB rows in `document_payload_chunks`. Avoids D1 1 MB row limit while using 0 R2 Class A writes during autosave!
 * - Tier 3 (`r2_offload`): Hard overflow when gzipped > 1 MB, OR opportunistic cold flush when a Tier 2 document has been
 *   idle >= 10 minutes -> 1 single R2 Class A write (`docs/<id>/payload-v<ver>.json.gz`) and D1 chunks are purged.
 *
 * Security order for Communication & Team apps (`chat`, `groups`, `contacts`):
 *   WRITE: AES-256-GCM protect -> JSON.stringify -> gzip -> SHA-256 -> D1 Inline / D1 Chunks / R2
 *   READ : D1 Inline / D1 Chunks / R2 -> SHA-256 verify -> gunzip -> JSON.parse -> AES-256-GCM unprotect
 */

export const TIER_INLINE_MAX_BYTES = 180 * 1024; // 180 KB UTF-8
export const TIER_CHUNK_SLICE_BYTES = 220 * 1024; // 220 KB per D1 chunk row (safe margin under 1 MB D1 limit)
export const TIER_R2_HARD_COMPRESSED_BYTES = 1024 * 1024; // 1 MB compressed -> direct R2 offload
export const TIER_IDLE_FLUSH_MS = 10 * 60 * 1000; // 10 minutes idle -> compact D1 chunks once to R2
export const SUMMARY_INLINE_PAYLOAD_MAX_BYTES = 32 * 1024; // Keep tiny docs/contacts/groups inline for instant UI
export const INLINE_FORM_RESPONSES_LIMIT = 50;
export const FORM_RESPONSES_R2_ARCHIVE_THRESHOLD = 500;
export const HOT_REVISIONS_KEEP_COUNT = 5;
export const HOT_REVISION_MAX_BYTES = 128 * 1024;
export const BASE64_EXTRACT_THRESHOLD_BYTES = 24 * 1024;

export interface DocumentPayloadChunkRow {
  document_id: string;
  chunk_index: number;
  total_chunks: number;
  encoding: string;
  sha256: string;
  chunk_data: string;
  updated_at: string;
}

export interface StoredDocumentStubEnvelope {
  __vzStorageEnvelope: 'tiered-v1';
  id: string;
  type: DeskDocument['type'];
  title: string;
  folder: string;
  starred: boolean;
  version: number;
  ownerSub?: string;
  ownerName: string;
  ownerEmail: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
  purgeAt?: string;
  sharedBucketId?: string;
  isShortcutToDocId?: string;
  shortcutSourceOwner?: string;
  commEncrypted?: boolean;
  sharing: DeskDocument['sharing'];
  activityLog?: DeskDocument['activityLog'];
  storageMeta: DocumentStorageMeta;
}

export interface TieredStorageWritePlan {
  tier: DocumentStorageTier;
  /** Value to persist in `documents.payload_json` (either full doc JSON for Tier 1, or lightweight stub envelope for Tier 2/3) */
  d1PayloadJson: string;
  /** Value to persist in `documents.r2_object_key` (null for Tier 1/2, key string for Tier 3) */
  r2ObjectKey: string | null;
  /** Chunk rows to upsert into `document_payload_chunks` (non-empty only for Tier 2) */
  chunks: DocumentPayloadChunkRow[];
  /** Gzipped binary bytes to upload to R2 (non-null only for Tier 3) */
  r2Bytes: Uint8Array | null;
  /** Whether any pre-existing D1 chunks for this doc should be deleted */
  shouldClearChunks: boolean;
  /** Computed storage metadata */
  storageMeta: DocumentStorageMeta;
  /** Optimized clean document (unencrypted, with updated storageMeta) ready to return to caller */
  cleanDoc: DeskDocument;
}

const PAYLOAD_FIELD_KEYS: (keyof DeskDocument)[] = [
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
];

export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function computeBytesSha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeTextSha256Hex(text: string): Promise<string> {
  return computeBytesSha256Hex(new TextEncoder().encode(text));
}

async function readStreamToUint8Array(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      parts.push(value);
      total += value.byteLength;
    }
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    merged.set(part, offset);
    offset += part.byteLength;
  }
  return merged;
}

/**
 * Compresses UTF-8 text into standard gzip binary bytes using Web Streams `CompressionStream('gzip')`
 * (supported natively in Cloudflare Workers, Node.js 18+, and modern browsers).
 */
export async function gzipCompressUtf8(text: string): Promise<Uint8Array> {
  const inputBytes = new TextEncoder().encode(text);
  if (typeof CompressionStream === 'undefined') {
    return inputBytes;
  }
  const cs = new CompressionStream('gzip');
  const readPromise = readStreamToUint8Array(cs.readable);
  const writer = cs.writable.getWriter();
  const writePromise = (async () => {
    await writer.write(inputBytes);
    await writer.close();
  })();
  const [compressed] = await Promise.all([readPromise, writePromise]);
  return compressed;
}

/**
 * Decompresses gzip binary bytes back to UTF-8 text.
 */
export async function gzipDecompressToUtf8(bytes: Uint8Array): Promise<string> {
  // Check gzip magic bytes (0x1f 0x8b); if uncompressed fallback, decode directly
  if (bytes.length < 2 || bytes[0] !== 0x1f || bytes[1] !== 0x8b) {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream(gzip) tidak tersedia di runtime ini.');
  }
  const ds = new DecompressionStream('gzip');
  const readPromise = readStreamToUint8Array(ds.readable);
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const writePromise = (async () => {
    await writer.write(copy);
    await writer.close();
  })();
  const [outBytes] = await Promise.all([readPromise, writePromise]);
  return new TextDecoder('utf-8', { fatal: true }).decode(outBytes);
}

/**
 * Deterministic key-sorted JSON serializer for structural/content deduplication hashing.
 */
export function canonicalStableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStableStringify(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((k) => record[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStableStringify(record[k])}`).join(',')}}`;
}

/**
 * Extracts only the content payload portion of a DeskDocument for deterministic content hashing.
 */
export function extractCanonicalPayloadObject(doc: Partial<DeskDocument>): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const key of PAYLOAD_FIELD_KEYS) {
    if (doc[key] !== undefined) {
      payload[key] = doc[key];
    }
  }
  return payload;
}

/**
 * Computes a deterministic SHA-256 fingerprint over `{ type, payload }` so identical documents
 * match reliably regardless of filename renames, timestamps, or key ordering.
 */
export async function computeCanonicalDocPayloadSha256(input: {
  type: DeskDocument['type'];
  payload?: Partial<DeskDocument>;
}): Promise<string> {
  const normalizedPayload = extractCanonicalPayloadObject(input.payload || {});
  const canonical = canonicalStableStringify({
    type: input.type,
    payload: normalizedPayload,
  });
  return computeTextSha256Hex(canonical);
}

/**
 * Ramer-Douglas-Peucker polyline simplification for VZ Draw freehand strokes.
 * Dramatically shrinks excessive raw pointermove point arrays (50-80%) while preserving curve fidelity.
 */
function perpendicularDistance(
  pt: { x: number; y: number },
  lineStart: { x: number; y: number },
  lineEnd: { x: number; y: number }
): number {
  const dx = lineEnd.x - lineStart.x;
  const dy = lineEnd.y - lineStart.y;
  const magSq = dx * dx + dy * dy;
  if (magSq === 0) {
    return Math.hypot(pt.x - lineStart.x, pt.y - lineStart.y);
  }
  const t = Math.max(0, Math.min(1, ((pt.x - lineStart.x) * dx + (pt.y - lineStart.y) * dy) / magSq));
  const projX = lineStart.x + t * dx;
  const projY = lineStart.y + t * dy;
  return Math.hypot(pt.x - projX, pt.y - projY);
}

export function simplifyDrawPointsRDP(
  points: { x: number; y: number }[],
  tolerance = 1.25
): { x: number; y: number }[] {
  if (!Array.isArray(points) || points.length <= 2) return points || [];

  // First pass: remove consecutive duplicate coordinates
  const deduped: { x: number; y: number }[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = deduped[deduped.length - 1];
    const curr = points[i];
    if (curr.x !== prev.x || curr.y !== prev.y) {
      deduped.push(curr);
    }
  }
  if (deduped.length <= 2) return deduped;

  // Iterative RDP (avoids call-stack overflow on massive 20,000-point freehand paths)
  const keep = new Uint8Array(deduped.length);
  keep[0] = 1;
  keep[deduped.length - 1] = 1;
  const stack: [number, number][] = [[0, deduped.length - 1]];

  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    let maxDist = 0;
    let index = start;
    for (let i = start + 1; i < end; i++) {
      const dist = perpendicularDistance(deduped[i], deduped[start], deduped[end]);
      if (dist > maxDist) {
        maxDist = dist;
        index = i;
      }
    }
    if (maxDist > tolerance && index > start && index < end) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }

  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < deduped.length; i++) {
    if (keep[i]) out.push({ x: Math.round(deduped[i].x), y: Math.round(deduped[i].y) });
  }
  return out;
}

export function optimizeDrawDataForStorage(drawData: DrawData): DrawData {
  if (!drawData || !Array.isArray(drawData.shapes)) return drawData;
  let changed = false;
  const nextShapes = drawData.shapes.map((shape) => {
    if (shape.kind === 'path' && Array.isArray(shape.points) && shape.points.length > 12) {
      const simplified = simplifyDrawPointsRDP(shape.points, 1.25);
      if (simplified.length < shape.points.length) {
        changed = true;
        return { ...shape, points: simplified };
      }
    }
    return shape;
  });
  return changed ? { ...drawData, shapes: nextShapes } : drawData;
}

/**
 * Counts embedded media URLs/paths across a document for lightweight metadata summaries.
 */
export function countEmbeddedMediaInDoc(doc: DeskDocument): number {
  let count = 0;
  const mediaRe = /(?:\/assets\/[^\s)"']+|\/api\/assets\/(?:file\/[a-zA-Z0-9_-]+|[a-zA-Z0-9_-]+\/raw)|data:image\/[a-zA-Z0-9.+-]+;base64,)/gi;
  if (doc.docContent) {
    count += (doc.docContent.match(mediaRe) || []).length;
  }
  if (doc.presentationData?.markdown) {
    count += (doc.presentationData.markdown.match(mediaRe) || []).length;
  }
  if (doc.diaryData?.entries) {
    for (const e of doc.diaryData.entries) {
      count += ((e.body || '').match(mediaRe) || []).length;
    }
  }
  if (doc.designData?.layers) {
    count += doc.designData.layers.filter((l) => l.kind === 'image' && Boolean(l.imageUrl)).length;
  }
  if (doc.pressData?.sections) {
    for (const s of doc.pressData.sections) {
      if (s.imageUrl) count += 1;
      count += ((s.body || '').match(mediaRe) || []).length;
    }
  }
  if (doc.formData?.fields) {
    count += doc.formData.fields.filter((f) => f.type === 'image' && Boolean(f.imageUrl)).length;
  }
  return count;
}

export type Base64AssetUploader = (input: {
  bytes: Uint8Array;
  mimeType: string;
  suggestedExt: string;
  docId: string;
}) => Promise<string | null>;

const DATA_IMAGE_REGEX = /data:image\/(png|jpeg|jpg|webp|gif|avif|svg\+xml);base64,([A-Za-z0-9+/=\s]+)/gi;

function extFromImageMimeSubtype(subtype: string): string {
  const lower = subtype.toLowerCase();
  if (lower === 'jpeg' || lower === 'jpg') return 'jpg';
  if (lower === 'svg+xml') return 'svg';
  return lower;
}

async function maybeOffloadSingleDataUrl(
  rawUrl: string,
  docId: string,
  uploader: Base64AssetUploader,
  thresholdBytes: number,
  cache: Map<string, string>
): Promise<string> {
  const trimmed = rawUrl.trim();
  const match = /^data:image\/(png|jpeg|jpg|webp|gif|avif|svg\+xml);base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
  if (!match) return rawUrl;
  const subtype = match[1].toLowerCase();
  const b64Clean = match[2].replace(/\s+/g, '');
  const approxBytes = Math.floor((b64Clean.length * 3) / 4);
  if (approxBytes < thresholdBytes) return rawUrl;
  const cached = cache.get(b64Clean.slice(0, 64) + ':' + b64Clean.length);
  if (cached) return cached;
  try {
    const bytes = base64ToBytes(b64Clean);
    const uploadedUrl = await uploader({
      bytes,
      mimeType: `image/${subtype === 'jpg' ? 'jpeg' : subtype}`,
      suggestedExt: extFromImageMimeSubtype(subtype),
      docId,
    });
    if (uploadedUrl) {
      cache.set(b64Clean.slice(0, 64) + ':' + b64Clean.length, uploadedUrl);
      return uploadedUrl;
    }
  } catch {
    // Keep original if upload fails
  }
  return rawUrl;
}

async function replaceInlineDataImagesInString(
  text: string,
  docId: string,
  uploader: Base64AssetUploader,
  thresholdBytes: number,
  cache: Map<string, string>
): Promise<{ text: string; extractedCount: number }> {
  if (!text || !text.includes('data:image/')) {
    return { text, extractedCount: 0 };
  }
  const matches = Array.from(text.matchAll(DATA_IMAGE_REGEX));
  if (matches.length === 0) return { text, extractedCount: 0 };

  let result = text;
  let extractedCount = 0;
  for (const m of matches) {
    const full = m[0];
    const replaced = await maybeOffloadSingleDataUrl(full, docId, uploader, thresholdBytes, cache);
    if (replaced !== full) {
      result = result.split(full).join(replaced);
      extractedCount += 1;
    }
  }
  return { text: result, extractedCount };
}

/**
 * Anti-Base64 Bloat Guard across VZ Design, VZ Docs, VZ Press, VZ Forms, VZ Presentations, and VZ Diary.
 * Automatically offloads oversized inline `data:image/*;base64` strings (> 24 KB) into R2 `/assets`
 * and rewrites document references to lean R2 URLs.
 */
export async function extractOversizedBase64Assets(
  doc: DeskDocument,
  uploader: Base64AssetUploader,
  thresholdBytes = BASE64_EXTRACT_THRESHOLD_BYTES
): Promise<{ doc: DeskDocument; extractedCount: number }> {
  let extractedCount = 0;
  const next: DeskDocument = { ...doc };
  const cache = new Map<string, string>();

  if (next.designData?.layers?.length) {
    let layersChanged = false;
    const nextLayers = await Promise.all(
      next.designData.layers.map(async (layer) => {
        if (layer.imageUrl && layer.imageUrl.startsWith('data:image/')) {
          const replaced = await maybeOffloadSingleDataUrl(
            layer.imageUrl,
            doc.id,
            uploader,
            thresholdBytes,
            cache
          );
          if (replaced !== layer.imageUrl) {
            layersChanged = true;
            extractedCount += 1;
            return { ...layer, imageUrl: replaced };
          }
        }
        return layer;
      })
    );
    if (layersChanged) {
      next.designData = { ...next.designData, layers: nextLayers };
    }
  }

  if (next.docContent && next.docContent.includes('data:image/')) {
    const res = await replaceInlineDataImagesInString(
      next.docContent,
      doc.id,
      uploader,
      thresholdBytes,
      cache
    );
    if (res.extractedCount > 0) {
      next.docContent = res.text;
      extractedCount += res.extractedCount;
    }
  }

  if (next.presentationData?.markdown && next.presentationData.markdown.includes('data:image/')) {
    const res = await replaceInlineDataImagesInString(
      next.presentationData.markdown,
      doc.id,
      uploader,
      thresholdBytes,
      cache
    );
    if (res.extractedCount > 0) {
      next.presentationData = { ...next.presentationData, markdown: res.text };
      extractedCount += res.extractedCount;
    }
  }

  if (next.diaryData?.entries?.length) {
    let diaryChanged = false;
    const nextEntries = await Promise.all(
      next.diaryData.entries.map(async (entry) => {
        if (entry.body && entry.body.includes('data:image/')) {
          const res = await replaceInlineDataImagesInString(
            entry.body,
            doc.id,
            uploader,
            thresholdBytes,
            cache
          );
          if (res.extractedCount > 0) {
            diaryChanged = true;
            extractedCount += res.extractedCount;
            return { ...entry, body: res.text };
          }
        }
        return entry;
      })
    );
    if (diaryChanged) {
      next.diaryData = { ...next.diaryData, entries: nextEntries };
    }
  }

  if (next.pressData?.sections?.length) {
    let pressChanged = false;
    const nextSections = await Promise.all(
      next.pressData.sections.map(async (sec) => {
        let updatedSec = sec;
        if (sec.imageUrl && sec.imageUrl.startsWith('data:image/')) {
          const replaced = await maybeOffloadSingleDataUrl(
            sec.imageUrl,
            doc.id,
            uploader,
            thresholdBytes,
            cache
          );
          if (replaced !== sec.imageUrl) {
            pressChanged = true;
            extractedCount += 1;
            updatedSec = { ...updatedSec, imageUrl: replaced };
          }
        }
        if (updatedSec.body && updatedSec.body.includes('data:image/')) {
          const res = await replaceInlineDataImagesInString(
            updatedSec.body,
            doc.id,
            uploader,
            thresholdBytes,
            cache
          );
          if (res.extractedCount > 0) {
            pressChanged = true;
            extractedCount += res.extractedCount;
            updatedSec = { ...updatedSec, body: res.text };
          }
        }
        return updatedSec;
      })
    );
    if (pressChanged) {
      next.pressData = { ...next.pressData, sections: nextSections };
    }
  }

  if (next.formData?.fields?.length) {
    let formChanged = false;
    const nextFields = await Promise.all(
      next.formData.fields.map(async (field) => {
        if (field.imageUrl && field.imageUrl.startsWith('data:image/')) {
          const replaced = await maybeOffloadSingleDataUrl(
            field.imageUrl,
            doc.id,
            uploader,
            thresholdBytes,
            cache
          );
          if (replaced !== field.imageUrl) {
            formChanged = true;
            extractedCount += 1;
            return { ...field, imageUrl: replaced };
          }
        }
        return field;
      })
    );
    let nextTheme = next.formData.theme;
    if (nextTheme?.bannerImageUrl && nextTheme.bannerImageUrl.startsWith('data:image/')) {
      const replaced = await maybeOffloadSingleDataUrl(
        nextTheme.bannerImageUrl,
        doc.id,
        uploader,
        thresholdBytes,
        cache
      );
      if (replaced !== nextTheme.bannerImageUrl) {
        formChanged = true;
        extractedCount += 1;
        nextTheme = { ...nextTheme, bannerImageUrl: replaced };
      }
    }
    if (formChanged) {
      next.formData = { ...next.formData, fields: nextFields, theme: nextTheme };
    }
  }

  return { doc: next, extractedCount };
}

/**
 * Caps inline `formData.responses` mirror to the newest `INLINE_FORM_RESPONSES_LIMIT` items
 * so viral forms with thousands of submissions never bloat the primary document row.
 * Full responses remain persisted in the `form_responses` table (and R2 archive when >500).
 */
export function trimFormResponsesForInlineDoc(
  doc: DeskDocument,
  limit = INLINE_FORM_RESPONSES_LIMIT
): {
  doc: DeskDocument;
  overflowResponses: FormResponseRecord[];
  totalResponses: number;
} {
  if (doc.type !== 'forms' || !doc.formData || !Array.isArray(doc.formData.responses)) {
    return { doc, overflowResponses: [], totalResponses: 0 };
  }
  const all = doc.formData.responses;
  if (all.length <= limit) {
    return { doc, overflowResponses: [], totalResponses: all.length };
  }
  const sorted = [...all].sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
  const kept = sorted.slice(0, limit);
  const overflow = sorted.slice(limit);
  return {
    doc: {
      ...doc,
      formData: {
        ...doc.formData,
        responses: kept,
      },
    },
    overflowResponses: overflow,
    totalResponses: all.length,
  };
}

function mergeSingleFormResponseRecord(
  base: FormResponseRecord,
  candidate: FormResponseRecord
): FormResponseRecord {
  const baseEditedMs = Date.parse(base.updatedAt || base.submittedAt || '');
  const candEditedMs = Date.parse(candidate.updatedAt || candidate.submittedAt || '');
  const candidateIsNewer =
    Boolean(candidate.updatedAt) &&
    (!base.updatedAt || (Number.isFinite(candEditedMs) && Number.isFinite(baseEditedMs) && candEditedMs > baseEditedMs));

  const primary = candidateIsNewer ? candidate : base;
  const secondary = candidateIsNewer ? base : candidate;

  const mergedValues = {
    ...(secondary.values || {}),
    ...(primary.values || {}),
  };

  return {
    ...secondary,
    ...primary,
    id: primary.id || secondary.id,
    submittedAt: primary.submittedAt || secondary.submittedAt,
    updatedAt: primary.updatedAt || secondary.updatedAt,
    respondent: primary.respondent || secondary.respondent,
    respondentEmail: primary.respondentEmail ?? secondary.respondentEmail,
    values: mergedValues,
    attachments: primary.attachments ?? secondary.attachments,
    quizScore: primary.quizScore ?? secondary.quizScore,
    quizMaxScore: primary.quizMaxScore ?? secondary.quizMaxScore,
    resultSegmentName: primary.resultSegmentName ?? secondary.resultSegmentName,
    resultSegmentDescription:
      primary.resultSegmentDescription ?? secondary.resultSegmentDescription,
    personalKeyUsed: primary.personalKeyUsed ?? secondary.personalKeyUsed,
    editToken: primary.editToken ?? secondary.editToken,
  };
}

/**
 * Union-merges two `FormResponseRecord[]` lists by `id` in append-only fashion so editor
 * autosaves, draft recoveries, or stale WebSocket snapshots can never wipe out respondent
 * submissions recorded concurrently. Preserves the newest `updatedAt` edits and richer
 * metadata (attachments, quiz scores, edit tokens, respondentEmail) when merging minimal D1 rows.
 */
export function mergeFormResponseLists(
  authoritative: FormResponseRecord[] | undefined,
  incoming: FormResponseRecord[] | undefined
): FormResponseRecord[] {
  const byId = new Map<string, FormResponseRecord>();
  for (const r of authoritative || []) {
    if (!r || typeof r.id !== 'string' || !r.id) continue;
    const prev = byId.get(r.id);
    byId.set(r.id, prev ? mergeSingleFormResponseRecord(prev, r) : r);
  }
  for (const r of incoming || []) {
    if (!r || typeof r.id !== 'string' || !r.id) continue;
    const prev = byId.get(r.id);
    byId.set(r.id, prev ? mergeSingleFormResponseRecord(prev, r) : r);
  }
  return Array.from(byId.values()).sort((a, b) =>
    (b.submittedAt || '').localeCompare(a.submittedAt || '')
  );
}

/**
 * Applies an editor `formData` patch while strictly preserving append-only `responses`
 * (and `personalKeys` usage markers) already persisted on the authoritative server document.
 */
export function mergeFormDataPreservingResponses(
  existingFormData: FormDataModel | undefined,
  patchFormData: FormDataModel | undefined
): FormDataModel | undefined {
  if (!patchFormData) return existingFormData;
  if (!existingFormData) return patchFormData;

  const mergedResponses = mergeFormResponseLists(
    existingFormData.responses,
    patchFormData.responses
  );

  // Preserve one-time personal key redemption markers (`usedAt`, `usedByResponseId`) from server
  const existingKeys = existingFormData.settings?.personalKeys;
  const patchKeys = patchFormData.settings?.personalKeys;
  let mergedSettings = patchFormData.settings;
  if (Array.isArray(existingKeys) && existingKeys.length > 0 && Array.isArray(patchKeys)) {
    const usedByKey = new Map(
      existingKeys.filter((k) => Boolean(k.usedAt)).map((k) => [k.key, k])
    );
    if (usedByKey.size > 0) {
      mergedSettings = {
        ...patchFormData.settings,
        personalKeys: patchKeys.map((pk) => {
          const used = usedByKey.get(pk.key);
          return used && !pk.usedAt
            ? { ...pk, usedAt: used.usedAt, usedByResponseId: used.usedByResponseId }
            : pk;
        }),
      };
    }
  }

  return {
    ...patchFormData,
    settings: mergedSettings,
    responses: mergedResponses,
  };
}

export function mergeHydratedFormResponses(
  doc: DeskDocument,
  tableResponses: FormResponseRecord[]
): DeskDocument {
  if (doc.type !== 'forms' || !doc.formData) return doc;
  const merged = mergeFormResponseLists(doc.formData.responses, tableResponses);
  return {
    ...doc,
    formData: {
      ...doc.formData,
      responses: merged,
    },
    storageMeta: doc.storageMeta
      ? { ...doc.storageMeta, totalFormResponses: merged.length }
      : undefined,
  };
}

export function isTieredStorageStub(raw: unknown): raw is StoredDocumentStubEnvelope {
  return (
    Boolean(raw) &&
    typeof raw === 'object' &&
    (raw as StoredDocumentStubEnvelope).__vzStorageEnvelope === 'tiered-v1' &&
    Boolean((raw as StoredDocumentStubEnvelope).storageMeta)
  );
}

/**
 * Builds deterministic R2 object key for a Tier 3 offloaded document payload.
 */
export function buildDocumentPayloadR2Key(docId: string, version: number): string {
  const safeId = docId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeVer = Math.max(1, Math.floor(version || 1));
  return `docs/${safeId}/payload-v${safeVer}.json.gz`;
}

export function buildRevisionSnapshotR2Key(docId: string, revId: string): string {
  const safeDoc = docId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeRev = revId.replace(/[^a-zA-Z0-9_-]/g, '');
  return `docs/${safeDoc}/revisions/${safeRev}.json.gz`;
}

export function buildFormResponsesArchiveR2Key(docId: string): string {
  const safeDoc = docId.replace(/[^a-zA-Z0-9_-]/g, '');
  return `docs/${safeDoc}/forms-responses-archive.json.gz`;
}

/**
 * Splits a Base64 string into deterministic rows <= `sliceBytes` for `document_payload_chunks`.
 */
export function sliceBase64IntoChunks(
  docId: string,
  base64Data: string,
  sha256: string,
  updatedAt: string,
  sliceBytes = TIER_CHUNK_SLICE_BYTES
): DocumentPayloadChunkRow[] {
  const totalChunks = Math.max(1, Math.ceil(base64Data.length / sliceBytes));
  const rows: DocumentPayloadChunkRow[] = [];
  for (let idx = 0; idx < totalChunks; idx++) {
    rows.push({
      document_id: docId,
      chunk_index: idx,
      total_chunks: totalChunks,
      encoding: 'gzip+base64',
      sha256,
      chunk_data: base64Data.slice(idx * sliceBytes, (idx + 1) * sliceBytes),
      updated_at: updatedAt,
    });
  }
  return rows;
}

function buildStubEnvelope(
  doc: DeskDocument,
  storageMeta: DocumentStorageMeta
): StoredDocumentStubEnvelope {
  return {
    __vzStorageEnvelope: 'tiered-v1',
    id: doc.id,
    type: doc.type,
    title: doc.title,
    folder: doc.folder,
    starred: doc.starred,
    version: doc.version,
    ownerSub: doc.ownerSub,
    ownerName: doc.ownerName,
    ownerEmail: doc.ownerEmail,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    ...(doc.deletedAt ? { deletedAt: doc.deletedAt } : {}),
    ...(doc.purgeAt ? { purgeAt: doc.purgeAt } : {}),
    ...(doc.sharedBucketId ? { sharedBucketId: doc.sharedBucketId } : {}),
    ...(doc.isShortcutToDocId ? { isShortcutToDocId: doc.isShortcutToDocId } : {}),
    ...(doc.shortcutSourceOwner ? { shortcutSourceOwner: doc.shortcutSourceOwner } : {}),
    ...(doc.commEncrypted ? { commEncrypted: true } : {}),
    sharing: doc.sharing,
    activityLog: (doc.activityLog || []).slice(0, 20),
    storageMeta,
  };
}

/**
 * Prepares any of the 17 VZ Desk documents for 3-Tier Hybrid persistence:
 * 1. Optimizes Draw vector paths (RDP)
 * 2. Computes deterministic canonical payload SHA-256 (for zero-duplicate `.vz*` matching)
 * 3. Encrypts Communication & Team docs (AES-256-GCM) BEFORE compression / chunking / R2
 * 4. Selects Tier 1 (D1 Inline <=180 KB), Tier 2 (Gzipped D1 Chunks <=1 MB compressed),
 *    or Tier 3 (Gzipped R2 object >1 MB compressed)
 */
export async function prepareDocumentForTieredStorage(
  doc: DeskDocument,
  options: {
    commSecret: string;
    hasR2: boolean;
    nowIso?: string;
    inlineMaxBytes?: number;
    chunkSliceBytes?: number;
    r2HardCompressedBytes?: number;
    totalFormResponses?: number;
  }
): Promise<TieredStorageWritePlan> {
  const nowIso = options.nowIso || doc.updatedAt || new Date().toISOString();
  const inlineMaxBytes = options.inlineMaxBytes ?? TIER_INLINE_MAX_BYTES;
  const chunkSliceBytes = options.chunkSliceBytes ?? TIER_CHUNK_SLICE_BYTES;
  const r2HardBytes = options.r2HardCompressedBytes ?? TIER_R2_HARD_COMPRESSED_BYTES;

  // 1. Apply lightweight Draw RDP optimization if applicable
  let optimizedDoc: DeskDocument =
    doc.type === 'draw' && doc.drawData
      ? { ...doc, drawData: optimizeDrawDataForStorage(doc.drawData) }
      : { ...doc };

  // Strip transient flags before persisting
  delete optimizedDoc.payloadHydrated;
  delete optimizedDoc.isLocalReadOnlyPreview;

  // 2. Compute canonical content hash BEFORE encryption so dedup works even for encrypted comm docs
  const canonicalPayloadSha256 = await computeCanonicalDocPayloadSha256({
    type: optimizedDoc.type,
    payload: optimizedDoc,
  });
  const embeddedMediaCount = countEmbeddedMediaInDoc(optimizedDoc);

  // 3. Encrypt Communication & Team payloads BEFORE serialization/compression/chunking/R2
  const protectedDoc = await protectCommDocumentForStorage(optimizedDoc, options.commSecret);

  // Serialize without circular storageMeta inflation
  const { storageMeta: _oldMeta, ...docBodyForSerialization } = protectedDoc;
  const fullJson = JSON.stringify(docBodyForSerialization);
  const rawBytes = utf8ByteLength(fullJson);

  // TIER 1: Small / Normal Documents (<= 180 KB) -> Direct D1 Inline (0 chunks, 0 R2 ops)
  if (rawBytes <= inlineMaxBytes) {
    const sha256 = await computeTextSha256Hex(fullJson);
    const storageMeta: DocumentStorageMeta = {
      tier: 'd1_inline',
      rawBytes,
      storedBytes: rawBytes,
      compressed: false,
      sha256,
      canonicalPayloadSha256,
      lastActiveEditAt: nowIso,
      embeddedMediaCount,
      ...(typeof options.totalFormResponses === 'number'
        ? { totalFormResponses: options.totalFormResponses }
        : {}),
    };
    const inlineStored: DeskDocument = {
      ...protectedDoc,
      storageMeta,
    };
    return {
      tier: 'd1_inline',
      d1PayloadJson: JSON.stringify(inlineStored),
      r2ObjectKey: null,
      chunks: [],
      r2Bytes: null,
      shouldClearChunks: true,
      storageMeta,
      cleanDoc: { ...optimizedDoc, storageMeta, payloadHydrated: true },
    };
  }

  // > 180 KB -> Gzip compress first (60-85% reduction) + SHA-256 over compressed bytes
  const compressedBytes = await gzipCompressUtf8(fullJson);
  const compressedSha256 = await computeBytesSha256Hex(compressedBytes);

  // TIER 3 (Hard Overflow): Compressed > 1 MB (and R2 available) -> Direct R2 Object
  if (options.hasR2 && compressedBytes.byteLength > r2HardBytes) {
    const r2Key = buildDocumentPayloadR2Key(protectedDoc.id, protectedDoc.version);
    const storageMeta: DocumentStorageMeta = {
      tier: 'r2_offload',
      rawBytes,
      storedBytes: compressedBytes.byteLength,
      compressed: true,
      r2Key,
      sha256: compressedSha256,
      canonicalPayloadSha256,
      lastActiveEditAt: nowIso,
      offloadedAt: nowIso,
      embeddedMediaCount,
      ...(typeof options.totalFormResponses === 'number'
        ? { totalFormResponses: options.totalFormResponses }
        : {}),
    };
    const stub = buildStubEnvelope(protectedDoc, storageMeta);
    return {
      tier: 'r2_offload',
      d1PayloadJson: JSON.stringify(stub),
      r2ObjectKey: r2Key,
      chunks: [],
      r2Bytes: compressedBytes,
      shouldClearChunks: true,
      storageMeta,
      cleanDoc: { ...optimizedDoc, storageMeta, payloadHydrated: true },
    };
  }

  // TIER 2 (Hot Active-Edit Buffer): Gzipped D1 Chunks (<= 220 KB per row, 0 R2 Class A ops during edits!)
  const b64Compressed = bytesToBase64(compressedBytes);
  const chunks = sliceBase64IntoChunks(
    protectedDoc.id,
    b64Compressed,
    compressedSha256,
    nowIso,
    chunkSliceBytes
  );
  const storageMeta: DocumentStorageMeta = {
    tier: 'd1_chunked',
    rawBytes,
    storedBytes: compressedBytes.byteLength,
    compressed: true,
    chunkCount: chunks.length,
    sha256: compressedSha256,
    canonicalPayloadSha256,
    lastActiveEditAt: nowIso,
    embeddedMediaCount,
    ...(typeof options.totalFormResponses === 'number'
      ? { totalFormResponses: options.totalFormResponses }
      : {}),
  };
  const stub = buildStubEnvelope(protectedDoc, storageMeta);
  return {
    tier: 'd1_chunked',
    d1PayloadJson: JSON.stringify(stub),
    r2ObjectKey: null,
    chunks,
    r2Bytes: null,
    shouldClearChunks: false,
    storageMeta,
    cleanDoc: { ...optimizedDoc, storageMeta, payloadHydrated: true },
  };
}

/**
 * Rehydrates a stored `documents.payload_json` row (Tier 1 Inline, Tier 2 D1 Chunks,
 * Tier 3 R2 Offload, or legacy pre-tiering JSON) back into a full, decrypted DeskDocument.
 */
export async function rehydrateDocumentFromTieredStorage(
  rawPayloadJson: string,
  loaders: {
    commSecret: string;
    loadChunks: (docId: string) => Promise<DocumentPayloadChunkRow[]>;
    loadR2Object: (r2Key: string) => Promise<Uint8Array | null>;
  }
): Promise<DeskDocument> {
  const parsed = JSON.parse(rawPayloadJson) as DeskDocument | StoredDocumentStubEnvelope;

  if (!isTieredStorageStub(parsed)) {
    const decrypted = await unprotectCommDocumentFromStorage(parsed, loaders.commSecret);
    return { ...decrypted, payloadHydrated: true };
  }

  const meta = parsed.storageMeta;
  let compressedBytes: Uint8Array | null = null;

  if (meta.tier === 'd1_chunked') {
    const rows = await loaders.loadChunks(parsed.id);
    if (!rows.length) {
      throw new Error(`Chunk data hilang untuk dokumen ${parsed.id}.`);
    }
    const ordered = [...rows].sort((a, b) => a.chunk_index - b.chunk_index);
    const expectedTotal = ordered[0].total_chunks;
    if (ordered.length !== expectedTotal) {
      throw new Error(
        `Chunk tidak lengkap untuk dokumen ${parsed.id} (${ordered.length}/${expectedTotal}).`
      );
    }
    const joinedBase64 = ordered.map((r) => r.chunk_data).join('');
    compressedBytes = base64ToBytes(joinedBase64);
  } else if (meta.tier === 'r2_offload') {
    if (!meta.r2Key) {
      throw new Error(`Kunci objek R2 tidak ditemukan untuk dokumen ${parsed.id}.`);
    }
    compressedBytes = await loaders.loadR2Object(meta.r2Key);
    if (!compressedBytes) {
      throw new Error(`Objek R2 (${meta.r2Key}) tidak ditemukan untuk dokumen ${parsed.id}.`);
    }
  } else {
    throw new Error(`Tier penyimpanan tidak dikenal: ${String(meta.tier)}`);
  }

  if (meta.sha256) {
    const actualSha = await computeBytesSha256Hex(compressedBytes);
    if (actualSha !== meta.sha256) {
      throw new Error(
        `Verifikasi integritas SHA-256 gagal saat membaca dokumen ${parsed.id} (${meta.tier}).`
      );
    }
  }

  const jsonStr = meta.compressed
    ? await gzipDecompressToUtf8(compressedBytes)
    : new TextDecoder('utf-8', { fatal: true }).decode(compressedBytes);

  const restoredProtected = JSON.parse(jsonStr) as DeskDocument;
  const decrypted = await unprotectCommDocumentFromStorage(restoredProtected, loaders.commSecret);
  return {
    ...decrypted,
    // Ensure latest stub metadata (e.g. sharing/starred/folder/deletedAt) is preserved
    title: parsed.title,
    folder: parsed.folder,
    starred: parsed.starred,
    version: parsed.version,
    updatedAt: parsed.updatedAt,
    deletedAt: parsed.deletedAt,
    purgeAt: parsed.purgeAt,
    sharedBucketId: parsed.sharedBucketId,
    sharing: parsed.sharing,
    storageMeta: meta,
    payloadHydrated: true,
  };
}

/**
 * Checks whether a Tier 2 (`d1_chunked`) document has been idle long enough to compact once into R2.
 */
export function shouldFlushChunkedDocToR2(
  stubOrDoc: StoredDocumentStubEnvelope | DeskDocument,
  nowMs = Date.now(),
  idleWindowMs = TIER_IDLE_FLUSH_MS
): boolean {
  const meta = stubOrDoc.storageMeta;
  if (!meta || meta.tier !== 'd1_chunked') return false;
  const lastEditIso = meta.lastActiveEditAt || stubOrDoc.updatedAt;
  const lastEditMs = Date.parse(lastEditIso);
  if (!Number.isFinite(lastEditMs)) return false;
  return nowMs - lastEditMs >= idleWindowMs;
}

/**
 * Compacts an idle Tier 2 (`d1_chunked`) document into a single Tier 3 R2 gzipped object
 * (1× Class A write) and returns the updated D1 stub + R2 payload without re-decompressing!
 */
export async function buildIdleR2CompactionFromChunks(
  stub: StoredDocumentStubEnvelope,
  chunks: DocumentPayloadChunkRow[],
  nowIso = new Date().toISOString()
): Promise<{
  r2Key: string;
  r2Bytes: Uint8Array;
  updatedStubJson: string;
  updatedMeta: DocumentStorageMeta;
}> {
  if (!chunks.length) {
    throw new Error(`Tidak ada chunk untuk dikompaksi ke R2 (${stub.id}).`);
  }
  const ordered = [...chunks].sort((a, b) => a.chunk_index - b.chunk_index);
  if (ordered.length !== ordered[0].total_chunks) {
    throw new Error(`Chunk tidak lengkap saat kompaksi R2 (${stub.id}).`);
  }
  const r2Bytes = base64ToBytes(ordered.map((c) => c.chunk_data).join(''));
  const actualSha = await computeBytesSha256Hex(r2Bytes);
  if (stub.storageMeta.sha256 && actualSha !== stub.storageMeta.sha256) {
    throw new Error(`SHA-256 tidak cocok saat kompaksi R2 (${stub.id}).`);
  }
  const r2Key = buildDocumentPayloadR2Key(stub.id, stub.version);
  const updatedMeta: DocumentStorageMeta = {
    ...stub.storageMeta,
    tier: 'r2_offload',
    r2Key,
    chunkCount: undefined,
    sha256: actualSha,
    offloadedAt: nowIso,
  };
  const updatedStub: StoredDocumentStubEnvelope = {
    ...stub,
    storageMeta: updatedMeta,
  };
  return {
    r2Key,
    r2Bytes,
    updatedStubJson: JSON.stringify(updatedStub),
    updatedMeta,
  };
}

/**
 * Builds a fast lightweight summary document for `GET /api/documents` (Home & VZ Data).
 * - Never touches D1 Chunks or R2 objects for Tier 2/3 documents.
 * - Strips heavy content bodies on large Tier 1 documents (> 32 KB), preserving exact `storageMeta`
 *   so the 250 MB storage meter stays 100% accurate and opening the doc lazy-hydrates via `GET /api/documents/:id`.
 * - Keeps tiny docs & small `groupsData` / `contactsData` (< 32 KB) hydrated so ShareModal autocomplete works instantly.
 */
export function buildDocumentSummaryForList(
  rawOrDoc: DeskDocument | StoredDocumentStubEnvelope
): DeskDocument {
  if (isTieredStorageStub(rawOrDoc)) {
    return {
      id: rawOrDoc.id,
      type: rawOrDoc.type,
      title: rawOrDoc.title,
      folder: rawOrDoc.folder,
      starred: rawOrDoc.starred,
      version: rawOrDoc.version,
      ownerSub: rawOrDoc.ownerSub,
      ownerName: rawOrDoc.ownerName,
      ownerEmail: rawOrDoc.ownerEmail,
      createdAt: rawOrDoc.createdAt,
      updatedAt: rawOrDoc.updatedAt,
      deletedAt: rawOrDoc.deletedAt,
      purgeAt: rawOrDoc.purgeAt,
      sharedBucketId: rawOrDoc.sharedBucketId,
      isShortcutToDocId: rawOrDoc.isShortcutToDocId,
      shortcutSourceOwner: rawOrDoc.shortcutSourceOwner,
      commEncrypted: rawOrDoc.commEncrypted,
      sharing: rawOrDoc.sharing,
      activityLog: (rawOrDoc.activityLog || []).slice(0, 10),
      storageMeta: rawOrDoc.storageMeta,
      payloadHydrated: false,
    };
  }

  const serializedBytes =
    rawOrDoc.storageMeta?.rawBytes ?? utf8ByteLength(JSON.stringify(rawOrDoc));
  const keepHydrated = serializedBytes <= SUMMARY_INLINE_PAYLOAD_MAX_BYTES;

  if (keepHydrated) {
    return {
      ...rawOrDoc,
      storageMeta: rawOrDoc.storageMeta ?? {
        tier: 'd1_inline',
        rawBytes: serializedBytes,
        storedBytes: serializedBytes,
        compressed: false,
        embeddedMediaCount: countEmbeddedMediaInDoc(rawOrDoc),
      },
      payloadHydrated: true,
    };
  }

  // Strip heavy content fields for fast Home / VZ Data listing while keeping accurate storageMeta
  const summary: DeskDocument = {
    id: rawOrDoc.id,
    type: rawOrDoc.type,
    title: rawOrDoc.title,
    folder: rawOrDoc.folder,
    starred: rawOrDoc.starred,
    version: rawOrDoc.version,
    ownerSub: rawOrDoc.ownerSub,
    ownerName: rawOrDoc.ownerName,
    ownerEmail: rawOrDoc.ownerEmail,
    createdAt: rawOrDoc.createdAt,
    updatedAt: rawOrDoc.updatedAt,
    deletedAt: rawOrDoc.deletedAt,
    purgeAt: rawOrDoc.purgeAt,
    sharedBucketId: rawOrDoc.sharedBucketId,
    isShortcutToDocId: rawOrDoc.isShortcutToDocId,
    shortcutSourceOwner: rawOrDoc.shortcutSourceOwner,
    commEncrypted: rawOrDoc.commEncrypted,
    sharing: rawOrDoc.sharing,
    activityLog: (rawOrDoc.activityLog || []).slice(0, 10),
    storageMeta: rawOrDoc.storageMeta ?? {
      tier: 'd1_inline',
      rawBytes: serializedBytes,
      storedBytes: serializedBytes,
      compressed: false,
      embeddedMediaCount: countEmbeddedMediaInDoc(rawOrDoc),
    },
    payloadHydrated: false,
  };
  return summary;
}

/**
 * Tiered storage helper for `document_revisions`:
 * Keeps the 5 newest small revisions hot in D1, and offloads older or >128 KB snapshots gzipped to R2.
 */
export async function prepareRevisionForTieredStorage(input: {
  revId: string;
  docId: string;
  snapshotDoc: DeskDocument;
  commSecret: string;
  existingRevisionCount: number;
  hasR2: boolean;
}): Promise<{
  snapshotJson: string;
  r2ObjectKey: string | null;
  encoding: 'json' | 'gzip+r2';
  r2Bytes: Uint8Array | null;
  rawBytes: number;
  storedBytes: number;
}> {
  const protectedSnapshot = await protectCommDocumentForStorage(
    input.snapshotDoc,
    input.commSecret
  );
  const fullJson = JSON.stringify(protectedSnapshot);
  const rawBytes = utf8ByteLength(fullJson);
  const shouldOffloadToR2 =
    input.hasR2 &&
    (rawBytes > HOT_REVISION_MAX_BYTES || input.existingRevisionCount >= HOT_REVISIONS_KEEP_COUNT);

  if (!shouldOffloadToR2) {
    return {
      snapshotJson: fullJson,
      r2ObjectKey: null,
      encoding: 'json',
      r2Bytes: null,
      rawBytes,
      storedBytes: rawBytes,
    };
  }

  const r2Bytes = await gzipCompressUtf8(fullJson);
  const sha256 = await computeBytesSha256Hex(r2Bytes);
  const r2ObjectKey = buildRevisionSnapshotR2Key(input.docId, input.revId);
  return {
    snapshotJson: JSON.stringify({
      __vzRevisionStub: true,
      r2ObjectKey,
      sha256,
      rawBytes,
      storedBytes: r2Bytes.byteLength,
      version: input.snapshotDoc.version,
    }),
    r2ObjectKey,
    encoding: 'gzip+r2',
    r2Bytes,
    rawBytes,
    storedBytes: r2Bytes.byteLength,
  };
}
