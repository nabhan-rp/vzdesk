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

test('recordDocumentChange coalesces rapid edited saves within 150s in both CoW and unified logs without overwriting renamed milestones', () => {
  const dir = makeTempDir();
  try {
    const store = new LocalUnifiedLogStore(dir);
    const t0 = '2026-12-04T00:00:00.000Z';
    const tRename = '2026-12-04T00:00:10.000Z';
    const tEdit1 = '2026-12-04T00:00:20.000Z';
    const tEdit2 = '2026-12-04T00:01:20.000Z';
    const tEdit3 = '2026-12-04T00:03:00.000Z';
    const tEditAfterGap = '2026-12-04T00:06:00.000Z';
    const tOtherActor = '2026-12-04T00:06:30.000Z';
    const tSnapshot = '2026-12-04T00:06:45.000Z';

    const v1 = makeDoc({ id: 'doc_coalesce_1', version: 1, title: 'Untitled Form' });
    const vRenamed = makeDoc({
      id: 'doc_coalesce_1',
      version: 2,
      title: 'Survey Pemateri Gender 1',
      updatedAt: tRename,
    });
    const vEdit1 = makeDoc({
      id: 'doc_coalesce_1',
      version: 3,
      title: 'Survey Pemateri Gender 1',
      updatedAt: tEdit1,
      sheetData: { ...v1.sheetData!, cells: { ...v1.sheetData!.cells, D1: 'Draft-1' } },
    });
    const vEdit2 = makeDoc({
      id: 'doc_coalesce_1',
      version: 4,
      title: 'Survey Pemateri Gender 1',
      updatedAt: tEdit2,
      sheetData: { ...v1.sheetData!, cells: { ...v1.sheetData!.cells, D1: 'Draft-2', D2: 'Added' } },
    });
    const vEdit3 = makeDoc({
      id: 'doc_coalesce_1',
      version: 5,
      title: 'Survey Pemateri Gender 1',
      updatedAt: tEdit3,
      sheetData: { ...v1.sheetData!, cells: { ...v1.sheetData!.cells, D1: 'Draft-3', D2: 'Added' } },
    });
    const vEditAfterGap = makeDoc({
      id: 'doc_coalesce_1',
      version: 6,
      title: 'Survey Pemateri Gender 1',
      updatedAt: tEditAfterGap,
      sheetData: { ...v1.sheetData!, cells: { ...v1.sheetData!.cells, D1: 'Draft-4', D3: 'AfterGap' } },
    });
    const vOtherActor = makeDoc({
      id: 'doc_coalesce_1',
      version: 7,
      title: 'Survey Pemateri Gender 1',
      updatedAt: tOtherActor,
      sheetData: { ...v1.sheetData!, cells: { ...v1.sheetData!.cells, D1: 'Draft-5', D4: 'Collab' } },
    });
    const vSnapshot = makeDoc({
      id: 'doc_coalesce_1',
      version: 8,
      title: 'Survey Pemateri Gender 1',
      updatedAt: tSnapshot,
      sheetData: { ...v1.sheetData!, cells: { ...v1.sheetData!.cells, D1: 'Final', D4: 'Collab' } },
    });

    const cCreated = store.recordDocumentChange({
      doc: v1,
      actionCode: 'created',
      summaryLabel: 'Created "Untitled Form"',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
      nowIso: t0,
    });
    const cRenamed = store.recordDocumentChange({
      doc: vRenamed,
      previousDoc: v1,
      actionCode: 'renamed',
      summaryLabel: 'Renamed document to "Survey Pemateri Gender 1"',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
      nowIso: tRename,
    });
    const cEdit1 = store.recordDocumentChange({
      doc: vEdit1,
      previousDoc: vRenamed,
      actionCode: 'edited',
      summaryLabel: 'Updated sheet cells (1)',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
      nowIso: tEdit1,
    });
    assert.equal(cEdit1.coalesced, false, 'Edited immediately after renamed must NOT overwrite renamed revision');
    assert.notEqual(cEdit1.revision?.revId, cRenamed.revision?.revId);

    const cEdit2 = store.recordDocumentChange({
      doc: vEdit2,
      previousDoc: vEdit1,
      actionCode: 'edited',
      summaryLabel: 'Updated sheet cells (2)',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
      nowIso: tEdit2,
    });
    const cEdit3 = store.recordDocumentChange({
      doc: vEdit3,
      previousDoc: vEdit2,
      actionCode: 'edited',
      summaryLabel: 'Updated sheet cells (3)',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
      nowIso: tEdit3,
    });

    assert.equal(cEdit2.coalesced, true);
    assert.equal(cEdit3.coalesced, true);
    assert.equal(cEdit2.revision?.revId, cEdit1.revision?.revId);
    assert.equal(cEdit3.revision?.revId, cEdit1.revision?.revId);

    assert.equal(store.getDocumentRevisions('doc_coalesce_1').totalCount, 3);
    const logsMid = store.queryUnifiedLogs({
      callerSub: 'auth0|owner1',
      isOwner: true,
      accessibleDocIds: new Set(['doc_coalesce_1']),
    });
    assert.equal(logsMid.events.length, 3);
    assert.equal(logsMid.events[0].summaryNote, 'Updated sheet cells (3)');

    const recCoalesced = store.reconstructDocumentRevision('doc_coalesce_1', cEdit3.revision!.revId);
    assert.ok(recCoalesced);
    assert.equal((recCoalesced!.payload.sheetData as { cells: Record<string, string> }).cells.D1, 'Draft-3');
    const recRenamed = store.reconstructDocumentRevision('doc_coalesce_1', cRenamed.revision!.revId);
    assert.ok(recRenamed);
    assert.equal(recRenamed!.payload.title, 'Survey Pemateri Gender 1');
    assert.equal((recRenamed!.payload.sheetData as { cells: Record<string, string> }).cells.D1, undefined);

    const cAfterGap = store.recordDocumentChange({
      doc: vEditAfterGap,
      previousDoc: vEdit3,
      actionCode: 'edited',
      summaryLabel: 'After 3m gap',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
      nowIso: tEditAfterGap,
    });
    const cOther = store.recordDocumentChange({
      doc: vOtherActor,
      previousDoc: vEditAfterGap,
      actionCode: 'edited',
      summaryLabel: 'Collaborator edit',
      actorSub: 'auth0|collab2',
      actorName: 'Rina',
      nowIso: tOtherActor,
    });
    const cSnap = store.recordDocumentChange({
      doc: vSnapshot,
      previousDoc: vOtherActor,
      actionCode: 'snapshot',
      isNamedSnapshot: true,
      summaryLabel: 'Saved snapshot: Milestone 1',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
      nowIso: tSnapshot,
    });

    assert.equal(cCreated.coalesced, false);
    assert.equal(cAfterGap.coalesced, false);
    assert.equal(cOther.coalesced, false);
    assert.equal(cSnap.coalesced, false);
    assert.equal(store.getDocumentRevisions('doc_coalesce_1').totalCount, 6);
    const logsFinal = store.queryUnifiedLogs({
      callerSub: 'auth0|owner1',
      isOwner: true,
      accessibleDocIds: new Set(['doc_coalesce_1']),
    });
    assert.equal(logsFinal.events.length, 6);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('recordDocumentChange splits coalesced session once max 10-minute span is exceeded', () => {
  const dir = makeTempDir();
  try {
    const store = new LocalUnifiedLogStore(dir);
    let prev = makeDoc({ id: 'doc_span_1', version: 1 });
    store.recordDocumentChange({
      doc: prev,
      actionCode: 'created',
      summaryLabel: 'Created',
      actorSub: 'auth0|owner1',
      actorName: 'Nabhan',
      nowIso: '2026-12-04T01:00:00.000Z',
    });

    const revIds = new Set<string>();
    for (let i = 0; i < 7; i++) {
      const minute = 1 + i * 2;
      const iso = `2026-12-04T01:${String(minute).padStart(2, '0')}:00.000Z`;
      const next = makeDoc({
        id: 'doc_span_1',
        version: i + 2,
        updatedAt: iso,
        sheetData: { ...prev.sheetData!, cells: { ...prev.sheetData!.cells, E1: `Step-${i}` } },
      });
      const res = store.recordDocumentChange({
        doc: next,
        previousDoc: prev,
        actionCode: 'edited',
        summaryLabel: `Step ${i}`,
        actorSub: 'auth0|owner1',
        actorName: 'Nabhan',
        nowIso: iso,
      });
      if (res.revision) revIds.add(res.revision.revId);
      prev = next;
    }

    assert.equal(revIds.size, 2, 'Expected 2 coalesced edit revisions across a 12-minute continuous editing session');
    assert.equal(store.getDocumentRevisions('doc_span_1').totalCount, 3);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
