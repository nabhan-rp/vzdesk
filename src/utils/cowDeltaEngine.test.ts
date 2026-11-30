import test from 'node:test';
import assert from 'node:assert/strict';
import type { CowMasterBlobRecord, CowRevisionDeltaRecord, DeskDocument } from '../types/desk';
import {
  COW_KEYFRAME_INTERVAL,
  applyCowDelta,
  computeCowDelta,
  computeCowStorageStats,
  extractCowDocumentPayload,
  isAppendOnlyDocType,
  planCowRevisionCommit,
  reconstructCowPayload,
  sha256HexSync,
} from './cowDeltaEngine';

function makeSampleDoc(overrides: Partial<DeskDocument> = {}): DeskDocument {
  return {
    id: 'doc_test_01',
    type: 'docs',
    title: 'Laporan Nusantara Q4',
    folder: 'Workspace',
    tags: ['laporan', 'nusantara'],
    starred: false,
    version: 1,
    ownerSub: 'auth0|user1',
    ownerName: 'Budi Santoso',
    ownerEmail: 'budi@example.com',
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    sharing: {
      visibility: 'private',
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken: 'tok_abc123',
      unlistedCanEdit: false,
    },
    docContent: '# Bab 1\n' + 'Konten panjang dokumen riset VZ Desk. '.repeat(80),
    ...overrides,
  };
}

test('sha256HexSync produces standard SHA-256 hex digest', () => {
  assert.equal(
    sha256HexSync('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
  assert.equal(
    sha256HexSync(''),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
  );
});

test('isAppendOnlyDocType excludes VZ Chat from Copy-on-Write diffing', () => {
  assert.equal(isAppendOnlyDocType('chat'), true);
  assert.equal(isAppendOnlyDocType('docs'), false);
  assert.equal(isAppendOnlyDocType('sheets'), false);
  assert.equal(isAppendOnlyDocType('forms'), false);

  const chatDoc = makeSampleDoc({ id: 'chat_1', type: 'chat' });
  const plan = planCowRevisionCommit({
    revId: 'rev_chat_1',
    masterId: 'm_chat_1',
    doc: chatDoc,
    existingBlobLookup: () => undefined,
    actorSub: 'auth0|user1',
    actorName: 'Budi',
    summaryLabel: 'New chat message',
  });
  assert.equal(plan.skippedForAppendOnly, true);
  assert.equal(plan.revision, undefined);
});

test('computeCowDelta & applyCowDelta accurately diff and apply nested updates and deletions', () => {
  const prev = {
    title: 'Sheet A',
    sheetData: {
      rows: 10,
      cells: { A1: 'Item', B1: 'Qty', A2: 'Laptop', B2: '2' },
    },
    tags: ['finance'],
  };
  const next = {
    title: 'Sheet A',
    sheetData: {
      rows: 10,
      cells: { A1: 'Item', B1: 'Qty', A2: 'Laptop', B2: '5', C2: 'Updated' },
    },
  };

  const diff = computeCowDelta(prev, next);
  assert.equal(diff.isEmpty, false);
  assert.ok(diff.changedKeys.includes('sheetData'));
  assert.ok(diff.changedKeys.includes('tags'));
  const reconstructed = applyCowDelta(prev, diff.ops);
  assert.deepEqual(reconstructed, next);
});

test('Btrfs-style CoW chain handles 20 incremental edits, keyframe promotion, symlink dedupe, and exact reconstruction', () => {
  const blobs = new Map<string, CowMasterBlobRecord>();
  const revisions: CowRevisionDeltaRecord[] = [];
  const snapshots = new Map<string, Record<string, unknown>>();

  let prevDoc: DeskDocument | null = null;
  let currentDoc = makeSampleDoc({
    type: 'sheets',
    docContent: undefined,
    sheetData: {
      rows: 40,
      columns: 12,
      cells: Object.fromEntries(
        Array.from({ length: 60 }, (_, idx) => [`A${idx + 1}`, `Data Baris ${idx + 1} `.repeat(4)])
      ),
    },
  });

  // Commit 20 versions (crosses COW_KEYFRAME_INTERVAL = 15)
  for (let v = 1; v <= 20; v++) {
    currentDoc = {
      ...currentDoc,
      version: v,
      updatedAt: new Date(Date.UTC(2026, 10, 1, 0, v)).toISOString(),
      sheetData: {
        ...currentDoc.sheetData!,
        cells: {
          ...currentDoc.sheetData!.cells,
          [`B${v}`]: `Nilai-${v}`,
        },
      },
    };

    const plan = planCowRevisionCommit({
      revId: `rev_${v}`,
      masterId: 'master_sheet_1',
      doc: currentDoc,
      previousDoc: prevDoc,
      latestRevision: revisions[revisions.length - 1] || null,
      existingBlobLookup: (hash) => blobs.get(hash),
      actorSub: 'auth0|user1',
      actorName: 'Budi',
      summaryLabel: `Edit cell B${v}`,
    });

    assert.equal(plan.skippedForAppendOnly, false);
    assert.ok(plan.revision);
    if (plan.newBlob) blobs.set(plan.newBlob.blobHash, plan.newBlob);
    revisions.push(plan.revision!);
    snapshots.set(plan.revision!.revId, extractCowDocumentPayload(currentDoc));
    prevDoc = currentDoc;
  }

  // Version 1 is keyframe, 2..15 are tiny cow_delta, 16 promotes new keyframe!
  assert.equal(revisions[0].strategy, 'cow_keyframe');
  assert.equal(revisions[1].strategy, 'cow_delta');
  assert.equal(revisions[1].chainDepth, 1);
  assert.equal(revisions[COW_KEYFRAME_INTERVAL - 1].chainDepth, COW_KEYFRAME_INTERVAL - 1);
  assert.equal(revisions[COW_KEYFRAME_INTERVAL].strategy, 'cow_keyframe');
  assert.equal(revisions[COW_KEYFRAME_INTERVAL].chainDepth, 0);

  // Re-committing identical payload uses 0-byte cow_symlink!
  const dupPlan = planCowRevisionCommit({
    revId: 'rev_21_dup',
    masterId: 'master_sheet_1',
    doc: currentDoc,
    previousDoc: currentDoc,
    latestRevision: revisions[revisions.length - 1],
    existingBlobLookup: (hash) => blobs.get(hash),
    actorSub: 'auth0|user1',
    actorName: 'Budi',
    summaryLabel: 'PDF Export symlink',
  });
  // Since rev_20 was a delta (not itself a blob), commit a duplicate of keyframe rev_16
  const rev16State = snapshots.get('rev_16')! as unknown as DeskDocument;
  const symlinkPlan = planCowRevisionCommit({
    revId: 'rev_symlink',
    masterId: 'master_sheet_1',
    doc: rev16State,
    previousDoc: currentDoc,
    latestRevision: revisions[revisions.length - 1],
    existingBlobLookup: (hash) => blobs.get(hash),
    actorSub: 'auth0|user1',
    actorName: 'Budi',
    summaryLabel: 'Restored v16 exact symlink',
  });
  assert.equal(symlinkPlan.newBlob, undefined);
  assert.equal(symlinkPlan.revision?.strategy, 'cow_symlink');
  assert.ok(dupPlan.revision);

  // Reconstruct version 14 (deep in delta chain) and version 20 (after second keyframe)
  const reconstructByRevId = (targetId: string) => {
    const byId = new Map(revisions.map((r) => [r.revId, r]));
    const chain: CowRevisionDeltaRecord[] = [];
    let cur = byId.get(targetId);
    while (cur) {
      chain.unshift(cur);
      if (cur.chainDepth === 0) break;
      cur = cur.parentRevId ? byId.get(cur.parentRevId) : undefined;
    }
    const baseBlob = blobs.get(chain[0].baseBlobHash)!;
    return reconstructCowPayload(baseBlob.payloadText, chain.slice(1));
  };

  assert.deepEqual(reconstructByRevId('rev_14'), snapshots.get('rev_14'));
  assert.deepEqual(reconstructByRevId('rev_20'), snapshots.get('rev_20'));

  // Verify substantial real space savings (>70% saved across 20 versions!)
  const stats = computeCowStorageStats({
    totalEvents: 20,
    totalAppendOnlyEvents: 0,
    revisions,
    blobs: Array.from(blobs.values()),
  });
  assert.ok(stats.savedPercent > 70, `Expected >70% savings, got ${stats.savedPercent}%`);
  assert.equal(stats.uniqueMasterBlobs, 2);
});
