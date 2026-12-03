import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DeskDocument } from '../types/desk';
import { LocalUnifiedLogStore } from './serverUnifiedLogStore';

function makeDoc(overrides: Partial<DeskDocument> = {}): DeskDocument {
  return {
    id: 'doc_cow_sync_1',
    type: 'sheets',
    title: 'Anggaran Operasional 2026',
    folder: 'Workspace',
    tags: ['keuangan'],
    starred: false,
    version: 1,
    ownerSub: 'auth0|owner1',
    ownerName: 'Nabhan',
    ownerEmail: 'nabhan@example.com',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    sharing: {
      visibility: 'private',
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken: 'tok_sync_1',
      unlistedCanEdit: false,
    },
    sheetData: {
      rows: 20,
      columns: 8,
      cells: Object.fromEntries(
        Array.from({ length: 40 }, (_, i) => [`A${i + 1}`, `Pos Anggaran Ke-${i + 1} Tahun 2026`])
      ),
    },
    ...overrides,
  };
}

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'vz-unified-log-test-'));
}

test('deleteEvent with deleteCowDelta=false removes log row only and preserves CoW revision', () => {
  const dir = makeTempDir();
  try {
    const store = new LocalUnifiedLogStore(dir);
    const v1 = makeDoc({ version: 1 });
    const v2 = makeDoc({
      version: 2,
      updatedAt: '2026-12-01T00:05:00.000Z',
      sheetData: {
        ...v1.sheetData!,
        cells: { ...v1.sheetData!.cells, B1: 'Revisi 2' },
      },
    });

    const c1 = store.recordDocumentChange({
      doc: v1,
      actionCode: 'created',
      summaryLabel: 'Buat berkas',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
    });
    const c2 = store.recordDocumentChange({
      doc: v2,
      previousDoc: v1,
      actionCode: 'snapshot',
      isNamedSnapshot: true,
      summaryLabel: 'Snapshot v2',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
    });

    assert.ok(c1.revision);
    assert.ok(c2.revision);
    assert.equal(store.getDocumentRevisions(v1.id).totalCount, 2);

    const res = store.deleteEvent(c2.event.id, 'auth0|owner1', { deleteCowDelta: false });
    assert.equal(res.deleted, true);
    assert.equal(res.deletedCowRevId, undefined);

    // Log event removed, but CoW revisions remain intact!
    assert.equal(store.getDocumentRevisions(v1.id).totalCount, 2);
    const rebuilt = store.reconstructDocumentRevision(v1.id, c2.revision!.revId);
    assert.ok(rebuilt);
    assert.equal((rebuilt!.payload.sheetData as { cells: Record<string, string> }).cells.B1, 'Revisi 2');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('deleteEvent with deleteCowDelta=true deletes target CoW delta and chain-heals child revisions', () => {
  const dir = makeTempDir();
  try {
    const store = new LocalUnifiedLogStore(dir);
    const v1 = makeDoc({ version: 1 });
    const v2 = makeDoc({
      version: 2,
      updatedAt: '2026-12-01T00:05:00.000Z',
      sheetData: {
        ...v1.sheetData!,
        cells: { ...v1.sheetData!.cells, B1: 'Nilai-v2' },
      },
    });
    const v3 = makeDoc({
      version: 3,
      updatedAt: '2026-12-01T00:10:00.000Z',
      sheetData: {
        ...v2.sheetData!,
        cells: { ...v2.sheetData!.cells, B2: 'Nilai-v3' },
      },
    });
    const v4 = makeDoc({
      version: 4,
      updatedAt: '2026-12-01T00:15:00.000Z',
      sheetData: {
        ...v3.sheetData!,
        cells: { ...v3.sheetData!.cells, B3: 'Nilai-v4' },
      },
    });

    const c1 = store.recordDocumentChange({
      doc: v1,
      actionCode: 'created',
      summaryLabel: 'v1',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
    });
    const c2 = store.recordDocumentChange({
      doc: v2,
      previousDoc: v1,
      actionCode: 'snapshot',
      isNamedSnapshot: true,
      summaryLabel: 'v2',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
    });
    const c3 = store.recordDocumentChange({
      doc: v3,
      previousDoc: v2,
      actionCode: 'snapshot',
      isNamedSnapshot: true,
      summaryLabel: 'v3',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
    });
    const c4 = store.recordDocumentChange({
      doc: v4,
      previousDoc: v3,
      actionCode: 'snapshot',
      isNamedSnapshot: true,
      summaryLabel: 'v4',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
    });

    assert.equal(c2.revision?.strategy, 'cow_delta');
    assert.equal(c3.revision?.strategy, 'cow_delta');
    assert.equal(c4.revision?.strategy, 'cow_delta');
    assert.equal(store.getDocumentRevisions(v1.id).totalCount, 4);

    // Delete middle delta v2 WITH deleteCowDelta=true
    const delRes = store.deleteEvent(c2.event.id, 'auth0|owner1', { deleteCowDelta: true });
    assert.equal(delRes.deleted, true);
    assert.equal(delRes.deletedCowRevId, c2.revision!.revId);
    assert.equal(store.getDocumentRevisions(v1.id).totalCount, 3);
    assert.equal(store.reconstructDocumentRevision(v1.id, c2.revision!.revId), null);

    // Child v3 should be chain-healed (promoted to keyframe) and v4 should still reconstruct 100% faithfully!
    const rec3 = store.reconstructDocumentRevision(v1.id, c3.revision!.revId);
    const rec4 = store.reconstructDocumentRevision(v1.id, c4.revision!.revId);
    assert.ok(rec3);
    assert.ok(rec4);
    assert.equal(rec3!.revision.strategy, 'cow_keyframe');
    assert.equal(rec3!.revision.chainDepth, 0);
    assert.equal((rec3!.payload.sheetData as { cells: Record<string, string> }).cells.B1, 'Nilai-v2');
    assert.equal((rec3!.payload.sheetData as { cells: Record<string, string> }).cells.B2, 'Nilai-v3');
    assert.equal((rec4!.payload.sheetData as { cells: Record<string, string> }).cells.B1, 'Nilai-v2');
    assert.equal((rec4!.payload.sheetData as { cells: Record<string, string> }).cells.B2, 'Nilai-v3');
    assert.equal((rec4!.payload.sheetData as { cells: Record<string, string> }).cells.B3, 'Nilai-v4');

    // Original v1 is still intact too
    const rec1 = store.reconstructDocumentRevision(v1.id, c1.revision!.revId);
    assert.ok(rec1);
    assert.equal((rec1!.payload.sheetData as { cells: Record<string, string> }).cells.B1, undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('clearDomainEvents with pruneCowDeltas=true prunes older deltas, preserves latest keyframe, and protects moderation logs', () => {
  const dir = makeTempDir();
  try {
    const store = new LocalUnifiedLogStore(dir);
    const v1 = makeDoc({ id: 'doc_prune_1', version: 1 });
    const v2 = makeDoc({
      id: 'doc_prune_1',
      version: 2,
      updatedAt: '2026-12-01T01:00:00.000Z',
      sheetData: { ...v1.sheetData!, cells: { ...v1.sheetData!.cells, C1: 'Mid' } },
    });
    const v3 = makeDoc({
      id: 'doc_prune_1',
      version: 3,
      updatedAt: '2026-12-01T02:00:00.000Z',
      sheetData: { ...v2.sheetData!, cells: { ...v2.sheetData!.cells, C2: 'LatestActive' } },
    });

    store.recordDocumentChange({
      doc: v1,
      actionCode: 'created',
      summaryLabel: 'v1',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
    });
    store.recordDocumentChange({
      doc: v2,
      previousDoc: v1,
      actionCode: 'snapshot',
      isNamedSnapshot: true,
      summaryLabel: 'v2',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
    });
    const c3 = store.recordDocumentChange({
      doc: v3,
      previousDoc: v2,
      actionCode: 'snapshot',
      isNamedSnapshot: true,
      summaryLabel: 'v3',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
    });

    // Also add an export event and a protected moderation event
    store.recordEvent({
      ownerSub: 'auth0|owner1',
      domain: 'export',
      actionCode: 'export_pdf',
      title: 'Anggaran.pdf',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
    });
    store.recordEvent({
      ownerSub: 'auth0|owner1',
      domain: 'moderation',
      actionCode: 'audit_policy',
      title: 'Moderation Record',
      actorSub: 'auth0|owner1',
      actorName: 'Admin',
    });

    // Clear all non-moderation logs WITH pruneCowDeltas=true
    const clearRes = store.clearDomainEvents('all', 'auth0|owner1', { pruneCowDeltas: true });
    assert.equal(clearRes.removedEvents, 4);
    assert.equal(clearRes.prunedRevisions, 2);
    assert.deepEqual(clearRes.affectedDocIds, ['doc_prune_1']);

    // Moderation event must still be protected!
    const remainingLogs = store.queryUnifiedLogs({
      callerSub: 'auth0|owner1',
      isOwner: true,
      accessibleDocIds: new Set(['doc_prune_1']),
    });
    assert.equal(remainingLogs.events.length, 1);
    assert.equal(remainingLogs.events[0].domain, 'moderation');

    // Only the 1 latest active revision remains, promoted to keyframe, reconstructing LatestActive!
    const revs = store.getDocumentRevisions('doc_prune_1');
    assert.equal(revs.totalCount, 1);
    assert.equal(revs.revisions[0].revId, c3.revision!.revId);
    assert.equal(revs.revisions[0].strategy, 'cow_keyframe');
    assert.equal(revs.revisions[0].chainDepth, 0);

    const recLatest = store.reconstructDocumentRevision('doc_prune_1', c3.revision!.revId);
    assert.ok(recLatest);
    assert.equal(
      (recLatest!.payload.sheetData as { cells: Record<string, string> }).cells.C2,
      'LatestActive'
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
