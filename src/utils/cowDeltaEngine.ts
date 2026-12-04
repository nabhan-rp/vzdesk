import type {
  CowDeltaOp,
  CowMasterBlobRecord,
  CowRevisionDeltaRecord,
  CowStorageStrategy,
  DeskDocType,
  DeskDocument,
  UnifiedLogDomain,
  UnifiedLogStorageStats,
} from '../types/desk';

/**
 * Promote a new deduplicated keyframe blob every N incremental deltas so
 * reconstructing any historical version is bounded at O(COW_KEYFRAME_INTERVAL).
 */
export const COW_KEYFRAME_INTERVAL = 15;

/**
 * Number of newest revisions kept hot in D1/SQLite per document.
 * Older revisions (all the way back to v1!) are NEVER deleted—they are automatically
 * gzip-compressed and archived to Cloudflare R2 (or local gzip archive) for unlimited
 * time & unlimited revision count retention.
 */
export const COW_HOT_REVISION_WINDOW = 50;

/**
 * Rapid routine autosaves by the same user within this window (2.5 minutes) are coalesced
 * into a single clean revision (like Google Docs), capped at a 10-minute continuous editing
 * session span. v1, Named Snapshots, renames, sharing changes, and restores are ALWAYS
 * preserved as distinct permanent checkpoints.
 */
export const COW_COALESCE_WINDOW_MS = 150_000;
export const COW_COALESCE_MAX_SPAN_MS = 10 * 60_000;

const NON_COALESCABLE_ACTIONS = new Set([
  'created',
  'snapshot',
  'renamed',
  'sharing',
  'transfer_ownership',
  'restored',
  'trashed',
]);

function isMilestoneSummary(summaryLabel?: string): boolean {
  if (!summaryLabel) return false;
  return /^(Created\s+"|Renamed document\b|Saved snapshot\b|Restored\b|Published\b|Changed sharing\b|Transferred ownership\b|Moved to trash\b)/i.test(
    summaryLabel.trim()
  );
}

/**
 * Determine whether an incoming edit should coalesce into the latest revision instead
 * of spawning noisy per-keystroke micro-revisions.
 * Guarantees v1 (initial document), Named Snapshots, renames, and other milestone checkpoints
 * are NEVER overwritten or merged away.
 */
export function shouldCoalesceCowRevision(params: {
  latestRevision?: CowRevisionDeltaRecord | null;
  incomingActorSub: string;
  incomingActionCode: string;
  incomingIsNamedSnapshot?: boolean;
  nowIso: string;
  windowMs?: number;
  maxSpanMs?: number;
}): boolean {
  const { latestRevision, incomingActorSub, incomingActionCode, incomingIsNamedSnapshot, nowIso } = params;
  const windowMs = params.windowMs ?? COW_COALESCE_WINDOW_MS;
  const maxSpanMs = params.maxSpanMs ?? COW_COALESCE_MAX_SPAN_MS;
  if (!latestRevision) return false;
  // Never coalesce into or from v1 (original creation state), Named Snapshots, or major milestones
  if (latestRevision.version <= 1) return false;
  if (latestRevision.isNamedSnapshot || incomingIsNamedSnapshot) return false;
  if (latestRevision.storageTier === 'r2_gzip') return false;
  if (NON_COALESCABLE_ACTIONS.has(incomingActionCode)) return false;
  if (latestRevision.actionCode && NON_COALESCABLE_ACTIONS.has(latestRevision.actionCode)) {
    return false;
  }
  if (isMilestoneSummary(latestRevision.summaryLabel)) return false;
  if (latestRevision.strategy !== 'cow_delta') return false;
  if (latestRevision.actorSub !== incomingActorSub) return false;

  const prevTime = Date.parse(latestRevision.createdAt);
  const nextTime = Date.parse(nowIso);
  if (!Number.isFinite(prevTime) || !Number.isFinite(nextTime)) return false;
  const elapsed = nextTime - prevTime;
  if (elapsed < 0 || elapsed > windowMs) return false;

  const sessionStart = Date.parse(latestRevision.sessionStartedAt || latestRevision.createdAt);
  if (Number.isFinite(sessionStart)) {
    const sessionSpan = nextTime - sessionStart;
    if (sessionSpan > maxSpanMs) return false;
  }
  return true;
}

/**
 * Universal Web-Standard Gzip compression (works in Cloudflare Workers, Node 18+, and modern Browsers).
 */
export async function gzipCompressUtf8(text: string): Promise<Uint8Array> {
  const raw = new TextEncoder().encode(text);
  if (typeof CompressionStream !== 'undefined') {
    const cs = new CompressionStream('gzip');
    const writer = cs.writable.getWriter();
    await writer.write(raw);
    await writer.close();
    const res = new Response(cs.readable);
    return new Uint8Array(await res.arrayBuffer());
  }
  return raw;
}

/**
 * Universal Web-Standard Gzip decompression (works in Cloudflare Workers, Node 18+, and modern Browsers).
 */
export async function gzipDecompressUtf8(bytes: Uint8Array): Promise<string> {
  // Detect gzip magic bytes (0x1f 0x8b) so plain UTF-8 fallback works seamlessly
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (isGzip && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const writer = ds.writable.getWriter();
    await writer.write(bytes as unknown as BufferSource);
    await writer.close();
    const res = new Response(ds.readable);
    return await res.text();
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Real-time append-only document types excluded from Copy-on-Write diffing.
 * VZ Chat continuously appends new messages rather than mutating historical text.
 */
export function isAppendOnlyDocType(docType: DeskDocType | string | undefined): boolean {
  return docType === 'chat';
}

export function isAppendOnlyLogDomain(domain: UnifiedLogDomain | string): boolean {
  return domain === 'chat' || domain === 'forms';
}

/**
 * Measure exact UTF-8 byte length across Node, Cloudflare Workers, and Browsers.
 */
export function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).byteLength;
  }
  return unescape(encodeURIComponent(text)).length;
}

/**
 * Pure, synchronous, zero-dependency SHA-256 implementation returning lowercase hex.
 * Works identically in Cloudflare Workers, Node.js, and Browsers for content-addressed CoW blobs.
 */
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256HexSync(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function deepCloneJson<T>(val: T): T {
  if (val === undefined || val === null) return val;
  return JSON.parse(JSON.stringify(val)) as T;
}

function stableJsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!stableJsonEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    for (const key of ka) {
      if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
      if (!stableJsonEqual(a[key], b[key])) return false;
    }
    return true;
  }
  return false;
}

/**
 * Extract the reconstructible core payload of a DeskDocument for Copy-on-Write storage.
 * Strips recursive `activityLog` and transient runtime flags so revisions never self-bloat.
 */
export function extractCowDocumentPayload(doc: DeskDocument): Record<string, unknown> {
  const {
    activityLog: _dropActivity,
    storageMeta: _dropStorageMeta,
    payloadHydrated: _dropHydrated,
    isLocalReadOnlyPreview: _dropPreview,
    ...rest
  } = doc;
  return deepCloneJson(rest) as unknown as Record<string, unknown>;
}

/**
 * Compute minimal structural Copy-on-Write delta operations between two JSON objects.
 * Walks plain objects recursively up to maxDepth so editing one cell in a 500-cell sheet
 * or one field in a complex document produces only a tiny patch.
 */
export function computeCowDelta(
  prevObj: Record<string, unknown>,
  nextObj: Record<string, unknown>,
  maxDepth = 5
): {
  ops: CowDeltaOp[];
  changedKeys: string[];
  deltaJson: string;
  deltaBytes: number;
  isEmpty: boolean;
} {
  const ops: CowDeltaOp[] = [];
  const topChangedSet = new Set<string>();

  const walk = (prev: unknown, next: unknown, path: string[], depth: number) => {
    if (stableJsonEqual(prev, next)) return;

    if (depth < maxDepth && isPlainObject(prev) && isPlainObject(next)) {
      const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
      for (const key of keys) {
        const hasPrev = Object.prototype.hasOwnProperty.call(prev, key);
        const hasNext = Object.prototype.hasOwnProperty.call(next, key);
        const childPath = [...path, key];
        if (!hasNext && hasPrev) {
          ops.push({ op: 'del', path: childPath });
          if (childPath.length > 0) topChangedSet.add(childPath[0]);
        } else if (hasNext && !hasPrev) {
          ops.push({ op: 'set', path: childPath, value: deepCloneJson(next[key]) });
          if (childPath.length > 0) topChangedSet.add(childPath[0]);
        } else {
          walk(prev[key], next[key], childPath, depth + 1);
        }
      }
      return;
    }

    if (path.length > 0) {
      ops.push({ op: 'set', path, value: deepCloneJson(next) });
      topChangedSet.add(path[0]);
    }
  };

  walk(prevObj, nextObj, [], 0);
  const deltaJson = JSON.stringify(ops);
  return {
    ops,
    changedKeys: Array.from(topChangedSet).slice(0, 24),
    deltaJson,
    deltaBytes: utf8ByteLength(deltaJson),
    isEmpty: ops.length === 0,
  };
}

/**
 * Deterministically apply a list of CowDeltaOps onto a cloned base object.
 */
export function applyCowDelta<T extends Record<string, unknown>>(
  baseObj: T,
  ops: CowDeltaOp[]
): T {
  const result = deepCloneJson(baseObj) as Record<string, unknown>;
  for (const op of ops) {
    if (!Array.isArray(op.path) || op.path.length === 0) continue;
    // Block prototype pollution keys defensively
    if (op.path.some((seg) => seg === '__proto__' || seg === 'constructor' || seg === 'prototype')) {
      continue;
    }
    let cursor: Record<string, unknown> = result;
    for (let i = 0; i < op.path.length - 1; i++) {
      const seg = op.path[i];
      if (!isPlainObject(cursor[seg])) {
        cursor[seg] = {};
      }
      cursor = cursor[seg] as Record<string, unknown>;
    }
    const leaf = op.path[op.path.length - 1];
    if (op.op === 'del') {
      delete cursor[leaf];
    } else {
      cursor[leaf] = deepCloneJson(op.value);
    }
  }
  return result as T;
}

/**
 * Reconstruct a historical document payload by applying an ordered delta chain
 * (oldest -> newest) onto the content-addressed master blob.
 */
export function reconstructCowPayload(
  baseBlobPayloadText: string,
  orderedDeltas: Pick<CowRevisionDeltaRecord, 'deltaJson'>[]
): Record<string, unknown> {
  let state = JSON.parse(baseBlobPayloadText) as Record<string, unknown>;
  for (const step of orderedDeltas) {
    if (!step.deltaJson || step.deltaJson === '[]') continue;
    const ops = JSON.parse(step.deltaJson) as CowDeltaOp[];
    if (Array.isArray(ops) && ops.length > 0) {
      state = applyCowDelta(state, ops);
    }
  }
  return state;
}

export interface PlanCowRevisionInput {
  revId: string;
  masterId: string;
  doc: DeskDocument;
  previousDoc?: DeskDocument | null;
  latestRevision?: CowRevisionDeltaRecord | null;
  existingBlobLookup: (blobHash: string) => CowMasterBlobRecord | undefined;
  actorSub: string;
  actorName: string;
  actionCode?: string;
  summaryLabel: string;
  isNamedSnapshot?: boolean;
  snapshotNote?: string;
  sessionStartedAt?: string;
  nowIso?: string;
}

export interface PlanCowRevisionResult {
  skippedForAppendOnly: boolean;
  newBlob?: CowMasterBlobRecord;
  incrementBlobHash?: string;
  revision?: CowRevisionDeltaRecord;
}

/**
 * Plan a Btrfs-style Copy-on-Write revision commit:
 * 1. Excludes append-only real-time streams (VZ Chat).
 * 2. Deduplicates identical payloads via SHA-256 symlink (0 extra bytes).
 * 3. Stores compact incremental JSON deltas pointing to baseBlobHash + parentRevId.
 * 4. Automatically promotes a keyframe every COW_KEYFRAME_INTERVAL deltas or when delta exceeds 55% of full payload.
 */
export function planCowRevisionCommit(input: PlanCowRevisionInput): PlanCowRevisionResult {
  if (isAppendOnlyDocType(input.doc.type)) {
    return { skippedForAppendOnly: true };
  }

  const nowIso = input.nowIso || new Date().toISOString();
  const nextPayload = extractCowDocumentPayload(input.doc);
  const fullPayloadText = JSON.stringify(nextPayload);
  const fullBytes = utf8ByteLength(fullPayloadText);
  const fullHash = sha256HexSync(fullPayloadText);

  const existingExactBlob = input.existingBlobLookup(fullHash);
  const latestRev = input.latestRevision || null;

  // Case 1: Identical content already exists in content-addressed master blob store -> 0-byte CoW symlink!
  if (existingExactBlob) {
    const isSameAsLatest =
      latestRev && latestRev.baseBlobHash === fullHash && latestRev.chainDepth === 0;
    const strategy: CowStorageStrategy = 'cow_symlink';
    const revision: CowRevisionDeltaRecord = {
      revId: input.revId,
      masterId: input.masterId,
      docId: input.doc.id,
      version: input.doc.version,
      baseBlobHash: fullHash,
      parentRevId: latestRev?.revId ?? null,
      chainDepth: 0,
      strategy,
      deltaJson: '[]',
      changedKeys: isSameAsLatest ? [] : ['symlink'],
      deltaBytes: 2,
      logicalFullBytes: fullBytes,
      actorSub: input.actorSub,
      actorName: input.actorName,
      actionCode: input.actionCode,
      summaryLabel: input.summaryLabel,
      isNamedSnapshot: Boolean(input.isNamedSnapshot),
      snapshotNote: input.snapshotNote,
      sessionStartedAt: input.sessionStartedAt || nowIso,
      storageTier: 'd1_hot',
      createdAt: nowIso,
    };
    return {
      skippedForAppendOnly: false,
      incrementBlobHash: fullHash,
      revision,
    };
  }

  // Case 2: Incremental CoW Delta against previous state (if chain depth < keyframe interval)
  if (latestRev && input.previousDoc && latestRev.chainDepth + 1 < COW_KEYFRAME_INTERVAL) {
    const prevPayload = extractCowDocumentPayload(input.previousDoc);
    const diff = computeCowDelta(prevPayload, nextPayload);

    // Only emit incremental delta if it saves meaningful space (<55% of full payload)
    if (diff.deltaBytes <= Math.max(256, Math.floor(fullBytes * 0.55))) {
      const revision: CowRevisionDeltaRecord = {
        revId: input.revId,
        masterId: input.masterId,
        docId: input.doc.id,
        version: input.doc.version,
        baseBlobHash: latestRev.baseBlobHash,
        parentRevId: latestRev.revId,
        chainDepth: latestRev.chainDepth + 1,
        strategy: 'cow_delta',
        deltaJson: diff.deltaJson,
        changedKeys: diff.changedKeys,
        deltaBytes: diff.deltaBytes,
        logicalFullBytes: fullBytes,
        actorSub: input.actorSub,
        actorName: input.actorName,
        actionCode: input.actionCode,
        summaryLabel: input.summaryLabel,
        isNamedSnapshot: Boolean(input.isNamedSnapshot),
        snapshotNote: input.snapshotNote,
        sessionStartedAt: input.sessionStartedAt || nowIso,
        storageTier: 'd1_hot',
        createdAt: nowIso,
      };
      return {
        skippedForAppendOnly: false,
        revision,
      };
    }
  }

  // Case 3: Initial Master Blob or periodic Keyframe Checkpoint
  const newBlob: CowMasterBlobRecord = {
    blobHash: fullHash,
    ownerSub: input.actorSub,
    encoding: 'json',
    payloadText: fullPayloadText,
    byteSize: fullBytes,
    refCount: 1,
    storageTier: 'd1_hot',
    createdAt: nowIso,
  };

  const revision: CowRevisionDeltaRecord = {
    revId: input.revId,
    masterId: input.masterId,
    docId: input.doc.id,
    version: input.doc.version,
    baseBlobHash: fullHash,
    parentRevId: latestRev?.revId ?? null,
    chainDepth: 0,
    strategy: 'cow_keyframe',
    deltaJson: '[]',
    changedKeys: ['keyframe'],
    deltaBytes: 0,
    logicalFullBytes: fullBytes,
    actorSub: input.actorSub,
    actorName: input.actorName,
    actionCode: input.actionCode,
    summaryLabel: input.summaryLabel,
    isNamedSnapshot: Boolean(input.isNamedSnapshot),
    snapshotNote: input.snapshotNote,
    sessionStartedAt: input.sessionStartedAt || nowIso,
    storageTier: 'd1_hot',
    createdAt: nowIso,
  };

  return {
    skippedForAppendOnly: false,
    newBlob,
    revision,
  };
}

/**
 * Compute real, verifiable Copy-on-Write storage efficiency metrics from actual stored blobs & deltas.
 */
export function computeCowStorageStats(params: {
  totalEvents: number;
  totalAppendOnlyEvents: number;
  revisions: Pick<CowRevisionDeltaRecord, 'baseBlobHash' | 'deltaBytes' | 'logicalFullBytes'>[];
  blobs: Pick<CowMasterBlobRecord, 'blobHash' | 'byteSize'>[];
}): UnifiedLogStorageStats {
  const referencedHashes = new Set(params.revisions.map((r) => r.baseBlobHash));
  let blobBytes = 0;
  let uniqueBlobs = 0;
  for (const blob of params.blobs) {
    if (referencedHashes.size === 0 || referencedHashes.has(blob.blobHash)) {
      blobBytes += Math.max(0, blob.byteSize);
      uniqueBlobs += 1;
    }
  }

  let deltaBytesTotal = 0;
  let logicalFullBytesTotal = 0;
  for (const rev of params.revisions) {
    deltaBytesTotal += Math.max(0, rev.deltaBytes);
    logicalFullBytesTotal += Math.max(0, rev.logicalFullBytes);
  }

  const cowStoredBytes = blobBytes + deltaBytesTotal;
  const savedBytes = Math.max(0, logicalFullBytesTotal - cowStoredBytes);
  const savedPercent =
    logicalFullBytesTotal > 0
      ? Math.round((savedBytes / logicalFullBytesTotal) * 1000) / 10
      : 0;

  return {
    totalEvents: params.totalEvents,
    totalCowRevisions: params.revisions.length,
    totalAppendOnlyEvents: params.totalAppendOnlyEvents,
    uniqueMasterBlobs: uniqueBlobs,
    cowStoredBytes,
    cowLogicalBytes: logicalFullBytesTotal,
    savedBytes,
    savedPercent,
  };
}
