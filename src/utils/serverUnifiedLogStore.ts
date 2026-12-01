import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type {
  ChatMessageEventRecord,
  CowMasterBlobRecord,
  CowRevisionDeltaRecord,
  CowStorageStrategy,
  DeskDocType,
  DeskDocument,
  ExportCategory,
  LogMasterRecord,
  UnifiedAuditLogEvent,
  UnifiedLogDomain,
  UnifiedLogStorageStats,
} from '../types/desk';
import {
  computeCowStorageStats,
  COW_HOT_REVISION_WINDOW,
  isAppendOnlyDocType,
  planCowRevisionCommit,
  reconstructCowPayload,
  shouldCoalesceCowRevision,
  utf8ByteLength,
} from './cowDeltaEngine';
import { classifyExportFile, sanitizeVaultAuditMeta } from './logExportEngine';

const SAFE_ARCHIVE_ID = /^[A-Za-z0-9_-]{1,80}$/;

export interface UnifiedLogDiskSnapshot {
  version: 2;
  masters: Record<string, LogMasterRecord>;
  blobs: Record<string, CowMasterBlobRecord>;
  revisions: CowRevisionDeltaRecord[];
  events: UnifiedAuditLogEvent[];
  chatMessages: ChatMessageEventRecord[];
}

const MAX_STORED_EVENTS = 6000;
const MAX_STORED_CHAT_EVENTS = 15000;

export class LocalUnifiedLogStore {
  private readonly filePath: string;
  private readonly archiveDir: string;
  private masters = new Map<string, LogMasterRecord>();
  private blobs = new Map<string, CowMasterBlobRecord>();
  private revisions: CowRevisionDeltaRecord[] = [];
  private events: UnifiedAuditLogEvent[] = [];
  private chatMessages: ChatMessageEventRecord[] = [];
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(dataDir: string) {
    this.filePath = path.join(dataDir, 'unified-logs.store');
    this.archiveDir = path.resolve(dataDir, 'cow-archive');
    this.loadFromDisk();
  }

  private resolveSafeArchiveFilePath(docId: string, revId: string): string | null {
    if (!SAFE_ARCHIVE_ID.test(docId) || !SAFE_ARCHIVE_ID.test(revId)) return null;
    const target = path.resolve(this.archiveDir, docId, `${revId}.json.gz`);
    if (!target.startsWith(this.archiveDir + path.sep)) return null;
    return target;
  }

  private archiveColdRevisionsForDoc(docId: string): void {
    const docRevs = this.revisions.filter((r) => r.docId === docId);
    if (docRevs.length <= COW_HOT_REVISION_WINDOW) return;
    // Keep the newest COW_HOT_REVISION_WINDOW revisions hot; gzip-archive older ones without deleting any version!
    const coldRevs = docRevs.slice(COW_HOT_REVISION_WINDOW);
    for (const rev of coldRevs) {
      if (rev.storageTier === 'r2_gzip' && rev.archiveKey) continue;
      const targetPath = this.resolveSafeArchiveFilePath(docId, rev.revId);
      if (!targetPath) continue;
      try {
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        const gz = zlib.gzipSync(Buffer.from(rev.deltaJson || '[]', 'utf8'));
        fs.writeFileSync(targetPath, gz);
        rev.storageTier = 'r2_gzip';
        rev.archiveKey = `cow-archive/${docId}/${rev.revId}.json.gz`;
        rev.compressedBytes = gz.byteLength;
        rev.deltaJson = '[]';
      } catch {
        // Keep inline if archive write fails
      }
    }
  }

  private readRevisionDeltaJson(rev: CowRevisionDeltaRecord): string {
    if (rev.storageTier === 'r2_gzip' && rev.archiveKey) {
      const targetPath = this.resolveSafeArchiveFilePath(rev.docId, rev.revId);
      if (targetPath && fs.existsSync(targetPath)) {
        try {
          const gz = fs.readFileSync(targetPath);
          return zlib.gunzipSync(gz).toString('utf8');
        } catch {
          return rev.deltaJson || '[]';
        }
      }
    }
    return rev.deltaJson || '[]';
  }

  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<UnifiedLogDiskSnapshot>;
      if (raw.masters && typeof raw.masters === 'object') {
        for (const [k, v] of Object.entries(raw.masters)) {
          if (v && v.masterId) this.masters.set(k, v);
        }
      }
      if (raw.blobs && typeof raw.blobs === 'object') {
        for (const [k, v] of Object.entries(raw.blobs)) {
          if (v && v.blobHash) this.blobs.set(k, v);
        }
      }
      if (Array.isArray(raw.revisions)) this.revisions = raw.revisions;
      if (Array.isArray(raw.events)) this.events = raw.events;
      if (Array.isArray(raw.chatMessages)) this.chatMessages = raw.chatMessages;
    } catch {
      // Ignore corrupt store on fresh start
    }
  }

  private schedulePersist(): void {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persistNow();
    }, 250);
  }

  public persistNow(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const snapshot: UnifiedLogDiskSnapshot = {
        version: 2,
        masters: Object.fromEntries(this.masters.entries()),
        blobs: Object.fromEntries(this.blobs.entries()),
        // Unlimited CoW revision retention: never truncate or delete older versions back to v1!
        revisions: this.revisions,
        events: this.events.slice(0, MAX_STORED_EVENTS),
        chatMessages: this.chatMessages.slice(0, MAX_STORED_CHAT_EVENTS),
      };
      fs.writeFileSync(this.filePath, JSON.stringify(snapshot), 'utf8');
    } catch {
      // Ignore transient disk write failures
    }
  }

  public upsertMaster(input: {
    entityType: LogMasterRecord['entityType'];
    entityId: string;
    ownerSub: string;
    title: string;
    docType?: DeskDocType;
    latestRevId?: string;
    nowIso?: string;
  }): LogMasterRecord {
    const nowIso = input.nowIso || new Date().toISOString();
    const masterId = `${input.entityType}:${input.entityId}`;
    const existing = this.masters.get(masterId);
    const next: LogMasterRecord = {
      masterId,
      entityType: input.entityType,
      entityId: input.entityId,
      docType: input.docType ?? existing?.docType,
      ownerSub: input.ownerSub || existing?.ownerSub || 'system',
      title: (input.title || existing?.title || input.entityId).slice(0, 160),
      latestRevId: input.latestRevId ?? existing?.latestRevId,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    this.masters.set(masterId, next);
    this.schedulePersist();
    return next;
  }

  public getLatestRevisionForDoc(docId: string): CowRevisionDeltaRecord | undefined {
    return this.revisions.find((r) => r.docId === docId);
  }

  /**
   * Commit a document mutation or snapshot into either:
   * - Btrfs-style CoW Master Blob + Incremental Delta (for 16 non-realtime doc types), OR
   * - Append-Only Chat Event Stream (for VZ Chat, explicitly excluded from CoW diffing).
   */
  public recordDocumentChange(params: {
    doc: DeskDocument;
    previousDoc?: DeskDocument | null;
    actionCode: string;
    summaryLabel: string;
    actorSub: string;
    actorName: string;
    actorEmail?: string;
    domain?: UnifiedLogDomain;
    isNamedSnapshot?: boolean;
    snapshotNote?: string;
    metaDelta?: Record<string, unknown>;
  }): { revision?: CowRevisionDeltaRecord; event: UnifiedAuditLogEvent; appendedChatCount: number } {
    const nowIso = new Date().toISOString();
    const ownerSub = params.doc.ownerSub || params.actorSub;
    const master = this.upsertMaster({
      entityType: params.doc.tags?.includes('vz-cite') ? 'citation' : 'document',
      entityId: params.doc.id,
      ownerSub,
      title: params.doc.title,
      docType: params.doc.type,
      nowIso,
    });

    // Explicit CoW exclusion for real-time append-only VZ Chat
    if (isAppendOnlyDocType(params.doc.type)) {
      const appendedChatCount = this.appendNewChatMessagesFromDoc(params.doc, params.previousDoc, params.actorSub);
      const event = this.recordEvent({
        ownerSub,
        masterId: master.masterId,
        entityType: 'document',
        entityId: params.doc.id,
        docType: params.doc.type,
        title: params.doc.title,
        domain: params.domain || 'chat',
        actionCode: params.actionCode,
        storageStrategy: 'append_only',
        recordCount: appendedChatCount > 0 ? appendedChatCount : undefined,
        summaryNote: params.summaryLabel,
        metaDelta: {
          version: params.doc.version,
          appendedMessages: appendedChatCount,
          ...(params.metaDelta || {}),
        },
        actorSub: params.actorSub,
        actorName: params.actorName,
        actorEmail: params.actorEmail,
        createdAt: nowIso,
      });
      return { event, appendedChatCount };
    }

    const latestRev = this.getLatestRevisionForDoc(params.doc.id) || null;
    const isNamedSnapshot = Boolean(params.isNamedSnapshot || params.actionCode === 'snapshot');
    const canCoalesce = shouldCoalesceCowRevision({
      latestRevision: latestRev,
      incomingActorSub: params.actorSub,
      incomingActionCode: params.actionCode,
      incomingIsNamedSnapshot: isNamedSnapshot,
      nowIso,
    });

    let committedRevision: CowRevisionDeltaRecord | undefined;

    if (canCoalesce && latestRev && latestRev.parentRevId) {
      // Coalesce rapid routine autosaves into the latest revision cleanly without losing its parent state
      const parentRec = this.reconstructDocumentRevision(params.doc.id, latestRev.parentRevId);
      const parentRevObj = this.revisions.find((r) => r.revId === latestRev.parentRevId) || null;
      if (parentRec && parentRevObj) {
        const coalescedPlan = planCowRevisionCommit({
          revId: latestRev.revId,
          masterId: master.masterId,
          doc: params.doc,
          previousDoc: parentRec.payload as unknown as DeskDocument,
          latestRevision: parentRevObj,
          existingBlobLookup: (hash) => this.blobs.get(hash),
          actorSub: params.actorSub,
          actorName: params.actorName,
          summaryLabel: params.summaryLabel,
          isNamedSnapshot: false,
          nowIso,
        });
        if (coalescedPlan.newBlob) {
          this.blobs.set(coalescedPlan.newBlob.blobHash, coalescedPlan.newBlob);
        }
        if (coalescedPlan.revision) {
          const idx = this.revisions.findIndex((r) => r.revId === latestRev.revId);
          if (idx >= 0) {
            this.revisions[idx] = coalescedPlan.revision;
          }
          committedRevision = coalescedPlan.revision;
        }
      }
    }

    if (!committedRevision) {
      const revId = `rev_${crypto.randomBytes(6).toString('hex')}`;
      const plan = planCowRevisionCommit({
        revId,
        masterId: master.masterId,
        doc: params.doc,
        previousDoc: params.previousDoc,
        latestRevision: latestRev,
        existingBlobLookup: (hash) => this.blobs.get(hash),
        actorSub: params.actorSub,
        actorName: params.actorName,
        summaryLabel: params.summaryLabel,
        isNamedSnapshot,
        snapshotNote: params.snapshotNote,
        nowIso,
      });

      if (plan.newBlob) {
        this.blobs.set(plan.newBlob.blobHash, plan.newBlob);
      } else if (plan.incrementBlobHash) {
        const existingBlob = this.blobs.get(plan.incrementBlobHash);
        if (existingBlob) {
          existingBlob.refCount += 1;
        }
      }

      if (plan.revision) {
        this.revisions.unshift(plan.revision);
        master.latestRevId = plan.revision.revId;
        this.masters.set(master.masterId, master);
        committedRevision = plan.revision;
        // Archive older revisions beyond the 50-revision hot window as gzip (never deleting v1!)
        this.archiveColdRevisionsForDoc(params.doc.id);
      }
    }

    const eventDomain: UnifiedLogDomain =
      params.domain ||
      (params.doc.type === 'forms' && params.actionCode === 'form_response'
        ? 'forms'
        : params.doc.tags?.includes('vz-cite')
        ? 'citation'
        : 'document_activity');

    const event = this.recordEvent({
      ownerSub,
      masterId: master.masterId,
      entityType: master.entityType,
      entityId: params.doc.id,
      docType: params.doc.type,
      title: params.doc.title,
      domain: eventDomain,
      actionCode: params.actionCode,
      storageStrategy: committedRevision?.strategy || 'metadata_only',
      cowRevId: committedRevision?.revId,
      deltaBytes: committedRevision?.deltaBytes,
      logicalFullBytes: committedRevision?.logicalFullBytes,
      summaryNote: params.summaryLabel,
      metaDelta: {
        version: params.doc.version,
        changedKeys: committedRevision?.changedKeys || [],
        chainDepth: committedRevision?.chainDepth ?? 0,
        isNamedSnapshot: isNamedSnapshot || undefined,
        ...(params.metaDelta || {}),
      },
      actorSub: params.actorSub,
      actorName: params.actorName,
      actorEmail: params.actorEmail,
      createdAt: nowIso,
    });

    this.schedulePersist();
    return { revision: committedRevision, event, appendedChatCount: 0 };
  }

  public appendChatMessageEvent(input: {
    documentId: string;
    channelId: string;
    channelName: string;
    id?: string;
    senderSub?: string;
    senderName: string;
    senderEmail: string;
    messageText: string;
    createdAt?: string;
  }): ChatMessageEventRecord {
    const existingId = input.id
      ? this.chatMessages.find((m) => m.id === input.id && m.documentId === input.documentId)
      : undefined;
    if (existingId) return existingId;

    const currentMaxSeq = this.chatMessages
      .filter((m) => m.documentId === input.documentId && m.channelId === input.channelId)
      .reduce((acc, m) => Math.max(acc, m.seqId), 0);

    const record: ChatMessageEventRecord = {
      id: input.id || `cmsg_${crypto.randomBytes(6).toString('hex')}`,
      documentId: input.documentId,
      channelId: input.channelId,
      channelName: input.channelName.slice(0, 80),
      seqId: currentMaxSeq + 1,
      senderSub: input.senderSub,
      senderName: (input.senderName || 'User').slice(0, 80),
      senderEmail: (input.senderEmail || '').slice(0, 120),
      messageText: String(input.messageText || '').slice(0, 4000),
      createdAt: input.createdAt || new Date().toISOString(),
    };
    this.chatMessages.unshift(record);
    if (this.chatMessages.length > MAX_STORED_CHAT_EVENTS) {
      this.chatMessages.length = MAX_STORED_CHAT_EVENTS;
    }
    this.schedulePersist();
    return record;
  }

  private appendNewChatMessagesFromDoc(
    doc: DeskDocument,
    previousDoc: DeskDocument | null | undefined,
    actorSub?: string
  ): number {
    if (!doc.chatData?.channels) return 0;
    const prevMsgIds = new Set<string>();
    if (previousDoc?.chatData?.channels) {
      for (const ch of previousDoc.chatData.channels) {
        for (const msg of ch.messages) {
          prevMsgIds.add(msg.id);
        }
      }
    }

    let appended = 0;
    for (const ch of doc.chatData.channels) {
      for (const msg of ch.messages) {
        if (prevMsgIds.has(msg.id)) continue;
        const alreadyStored = this.chatMessages.some(
          (m) => m.documentId === doc.id && m.id === msg.id
        );
        if (alreadyStored) continue;
        this.appendChatMessageEvent({
          id: msg.id,
          documentId: doc.id,
          channelId: ch.id,
          channelName: ch.name,
          senderSub: actorSub,
          senderName: msg.senderName,
          senderEmail: msg.senderEmail,
          messageText: msg.text,
          createdAt: msg.sentAt,
        });
        appended += 1;
      }
    }
    return appended;
  }

  public recordEvent(input: {
    id?: string;
    ownerSub: string;
    masterId?: string;
    entityType?: LogMasterRecord['entityType'];
    entityId?: string;
    docType?: DeskDocType;
    title: string;
    domain: UnifiedLogDomain;
    actionCode: string;
    storageStrategy?: CowStorageStrategy;
    category?: ExportCategory;
    format?: string;
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
    deltaBytes?: number;
    logicalFullBytes?: number;
    cowRevId?: string;
    recordCount?: number;
    summaryNote?: string;
    metaDelta?: Record<string, unknown>;
    actorSub?: string;
    actorName: string;
    actorEmail?: string;
    createdAt?: string;
  }): UnifiedAuditLogEvent {
    const nowIso = input.createdAt || new Date().toISOString();
    const entityType: LogMasterRecord['entityType'] =
      input.entityType ||
      (input.domain === 'vault_anf'
        ? 'vault'
        : input.domain === 'moderation'
        ? 'moderation'
        : input.domain === 'citation'
        ? 'citation'
        : input.domain === 'ecosystem'
        ? 'ecosystem'
        : input.domain === 'workspace_assets'
        ? 'asset'
        : 'document');

    const entityId = input.entityId || `${input.domain}_root`;
    const master = this.upsertMaster({
      entityType,
      entityId,
      ownerSub: input.ownerSub,
      title: input.title,
      docType: input.docType,
      nowIso,
    });

    const classified = input.fileName
      ? classifyExportFile(input.fileName, input.mimeType)
      : undefined;

    // Enforce Zero-Knowledge sanitization for Brankas .anf and VZ Mail metadata
    let cleanMeta = input.metaDelta;
    if (input.domain === 'vault_anf' && cleanMeta) {
      cleanMeta = sanitizeVaultAuditMeta(cleanMeta);
    }

    const safeMetaBytes = cleanMeta ? utf8ByteLength(JSON.stringify(cleanMeta)) : 0;

    // If this is a PDF export for an existing document, symlink to its latest CoW revision automatically!
    const linkedCowRevId =
      input.cowRevId ||
      (input.domain === 'export' && input.entityId
        ? this.getLatestRevisionForDoc(input.entityId)?.revId
        : undefined);

    const strategy: CowStorageStrategy =
      input.storageStrategy ||
      (input.domain === 'chat' || input.domain === 'forms'
        ? 'append_only'
        : linkedCowRevId
        ? 'cow_symlink'
        : 'metadata_only');

    const eventId = input.id || `ulog_${crypto.randomBytes(6).toString('hex')}`;
    const event: UnifiedAuditLogEvent = {
      id: eventId,
      masterId: input.masterId || master.masterId,
      ownerSub: input.ownerSub,
      domain: input.domain,
      actionCode: input.actionCode.slice(0, 64),
      storageStrategy: strategy,
      entityId: input.entityId,
      docType: input.docType,
      title: input.title.slice(0, 160),
      category: input.category || classified?.category,
      format: input.format || classified?.format,
      fileName: input.fileName?.slice(0, 180),
      mimeType: input.mimeType?.slice(0, 120),
      sizeBytes: typeof input.sizeBytes === 'number' ? Math.max(0, input.sizeBytes) : undefined,
      deltaBytes:
        typeof input.deltaBytes === 'number' ? Math.max(0, input.deltaBytes) : safeMetaBytes,
      logicalFullBytes:
        typeof input.logicalFullBytes === 'number'
          ? Math.max(0, input.logicalFullBytes)
          : undefined,
      cowRevId: linkedCowRevId,
      recordCount:
        typeof input.recordCount === 'number' ? Math.max(0, input.recordCount) : undefined,
      summaryNote: input.summaryNote?.slice(0, 240),
      metaDelta: cleanMeta,
      actorSub: input.actorSub,
      actorName: (input.actorName || 'VZ Desk User').slice(0, 80),
      actorEmail: input.actorEmail?.slice(0, 120),
      createdAt: nowIso,
      syncStatus: 'synced',
    };

    this.events = [event, ...this.events.filter((e) => e.id !== event.id)].slice(
      0,
      MAX_STORED_EVENTS
    );
    this.schedulePersist();
    return event;
  }

  public queryUnifiedLogs(params: {
    callerSub: string;
    isOwner: boolean;
    accessibleDocIds: Set<string>;
    domain?: string;
    category?: string;
    entityId?: string;
    q?: string;
    limit?: number;
    cursor?: string;
  }): {
    events: UnifiedAuditLogEvent[];
    stats: UnifiedLogStorageStats;
    hasMore: boolean;
    nextCursor: string | null;
  } {
    const visibleAll = this.events.filter((evt) => {
      if (evt.domain === 'moderation') return params.isOwner;
      if (evt.ownerSub === params.callerSub || evt.actorSub === params.callerSub) return true;
      if (evt.entityId && params.accessibleDocIds.has(evt.entityId)) return true;
      return false;
    });

    const visibleRevs = this.revisions.filter(
      (r) =>
        r.actorSub === params.callerSub ||
        params.accessibleDocIds.has(r.docId) ||
        this.masters.get(r.masterId)?.ownerSub === params.callerSub
    );

    const referencedHashes = new Set(visibleRevs.map((r) => r.baseBlobHash));
    const visibleBlobs = Array.from(this.blobs.values()).filter((b) =>
      referencedHashes.has(b.blobHash)
    );

    const appendOnlyCount = visibleAll.filter(
      (e) => e.storageStrategy === 'append_only'
    ).length;

    const stats = computeCowStorageStats({
      totalEvents: visibleAll.length,
      totalAppendOnlyEvents: appendOnlyCount,
      revisions: visibleRevs,
      blobs: visibleBlobs,
    });

    const qLower = (params.q || '').trim().toLowerCase();
    const filtered = visibleAll.filter((evt) => {
      if (params.domain && params.domain !== 'all' && evt.domain !== params.domain) {
        return false;
      }
      if (params.category && params.category !== 'all' && evt.category !== params.category) {
        return false;
      }
      if (params.entityId && evt.entityId !== params.entityId) {
        return false;
      }
      if (qLower) {
        const hay = `${evt.title} ${evt.fileName || ''} ${evt.format || ''} ${evt.actionCode} ${
          evt.actorName
        } ${evt.summaryNote || ''} ${evt.docType || ''}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });

    const limit = Math.min(200, Math.max(10, Number(params.limit) || 60));
    let startIdx = 0;
    if (params.cursor) {
      const idx = filtered.findIndex((e) => e.id === params.cursor);
      if (idx >= 0) startIdx = idx + 1;
    }

    const page = filtered.slice(startIdx, startIdx + limit);
    const hasMore = startIdx + limit < filtered.length;
    const nextCursor = hasMore && page.length > 0 ? page[page.length - 1].id : null;

    return { events: page, stats, hasMore, nextCursor };
  }

  public getDocumentRevisions(
    docId: string,
    options?: {
      limit?: number;
      cursor?: string;
      filter?: 'all' | 'snapshots' | 'archived';
    }
  ): {
    revisions: CowRevisionDeltaRecord[];
    stats: UnifiedLogStorageStats;
    totalCount: number;
    hasMore: boolean;
    nextCursor: string | null;
  } {
    const allDocRevs = this.revisions.filter((r) => r.docId === docId);
    const hashes = new Set(allDocRevs.map((r) => r.baseBlobHash));
    const docBlobs = Array.from(this.blobs.values()).filter((b) => hashes.has(b.blobHash));
    const stats = computeCowStorageStats({
      totalEvents: allDocRevs.length,
      totalAppendOnlyEvents: 0,
      revisions: allDocRevs,
      blobs: docBlobs,
    });

    const filtered = allDocRevs.filter((r) => {
      if (options?.filter === 'snapshots') {
        return Boolean(r.isNamedSnapshot || r.summaryLabel.toLowerCase().includes('snapshot'));
      }
      if (options?.filter === 'archived') {
        return r.storageTier === 'r2_gzip';
      }
      return true;
    });

    const limit = Math.min(200, Math.max(10, Number(options?.limit) || 50));
    let startIdx = 0;
    if (options?.cursor) {
      const idx = filtered.findIndex((r) => r.revId === options.cursor);
      if (idx >= 0) startIdx = idx + 1;
    }

    const page = filtered.slice(startIdx, startIdx + limit);
    const hasMore = startIdx + limit < filtered.length;
    const nextCursor = hasMore && page.length > 0 ? page[page.length - 1].revId : null;

    return {
      revisions: page,
      stats,
      totalCount: allDocRevs.length,
      hasMore,
      nextCursor,
    };
  }

  public reconstructDocumentRevision(
    docId: string,
    revId: string
  ): { revision: CowRevisionDeltaRecord; payload: Record<string, unknown> } | null {
    const byId = new Map(
      this.revisions.filter((r) => r.docId === docId).map((r) => [r.revId, r])
    );
    const target = byId.get(revId);
    if (!target) return null;

    const chain: CowRevisionDeltaRecord[] = [];
    let cursor: CowRevisionDeltaRecord | undefined = target;
    let guard = 0;
    while (cursor && guard < 60) {
      chain.unshift(cursor);
      if (cursor.chainDepth === 0) break;
      cursor = cursor.parentRevId ? byId.get(cursor.parentRevId) : undefined;
      guard += 1;
    }

    const baseBlob = this.blobs.get(chain[0].baseBlobHash);
    if (!baseBlob) return null;

    const inflatedChain = chain.slice(1).map((rev) => ({
      ...rev,
      deltaJson: this.readRevisionDeltaJson(rev),
    }));

    const payload = reconstructCowPayload(baseBlob.payloadText, inflatedChain);
    return { revision: target, payload };
  }

  public getChatMessageEvents(
    docId: string,
    allowedChannelIds?: Set<string> | null
  ): ChatMessageEventRecord[] {
    return this.chatMessages
      .filter((m) => {
        if (m.documentId !== docId) return false;
        if (allowedChannelIds && !allowedChannelIds.has(m.channelId)) return false;
        return true;
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  public deleteEvent(id: string, callerSub: string): boolean {
    const idx = this.events.findIndex(
      (e) => e.id === id && e.ownerSub === callerSub && e.domain !== 'moderation'
    );
    if (idx < 0) return false;
    this.events.splice(idx, 1);
    this.schedulePersist();
    return true;
  }

  public clearDomainEvents(domain: UnifiedLogDomain, callerSub: string): number {
    if (domain === 'moderation') return 0;
    const before = this.events.length;
    this.events = this.events.filter(
      (e) => !(e.ownerSub === callerSub && e.domain === domain)
    );
    const removed = before - this.events.length;
    if (removed > 0) this.schedulePersist();
    return removed;
  }
}
