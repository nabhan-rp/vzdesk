import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deduplicateCollaborators,
  formatCollaboratorLocation,
  formatCollaboratorRoleLabel,
} from './presenceDedupe';
import {
  COW_COALESCE_WINDOW_MS,
  gzipCompressUtf8,
  gzipDecompressUtf8,
  shouldCoalesceCowRevision,
} from './cowDeltaEngine';
import type { CollaboratorPresence, CowRevisionDeltaRecord } from '../types/desk';

test('deduplicateCollaborators eliminates duplicate ghost counts on rapid reopen & multi-tab same account', () => {
  const now = Date.now();
  const rawPeers: CollaboratorPresence[] = [
    {
      clientId: 'sock_old_1',
      sub: 'auth0|nabhan',
      name: 'Nabhan Rafli Pratama',
      email: 'nabhan@vz.gay',
      color: '#2563EB',
      lastSeen: now - 4000,
    },
    {
      clientId: 'sock_new_2',
      sub: 'auth0|nabhan',
      name: 'Nabhan Rafli Pratama',
      email: 'nabhan@vz.gay',
      color: '#2563EB',
      activeCell: 'B4',
      lastSeen: now - 500,
    },
    {
      clientId: 'sock_stale_3',
      sub: 'auth0|ghost_user',
      name: 'Stale Ghost',
      email: 'ghost@vz.gay',
      color: '#DC2626',
      lastSeen: now - 10 * 60 * 1000, // 10 min ago -> pruned!
    },
  ];

  const deduped = deduplicateCollaborators(
    rawPeers,
    {
      id: 'auth0|nabhan',
      sub: 'auth0|nabhan',
      name: 'Nabhan Rafli Pratama',
      email: 'nabhan@vz.gay',
      color: '#2563EB',
    },
    {
      ownerSub: 'auth0|nabhan',
      ownerEmail: 'nabhan@vz.gay',
      sharing: {
        visibility: 'private',
        allowedEmails: [],
        allowedGroupIds: [],
        unlistedToken: '',
        unlistedCanEdit: false,
      },
    },
    now
  );

  // Must count as 1 unique person (NEVER 2 or 3!) with 2 tracked tab sessions & owner role
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].isSelf, true);
  assert.equal(deduped[0].sessionCount, 2);
  assert.equal(deduped[0].role, 'owner');
  assert.equal(deduped[0].activeCell, 'B4');
  assert.equal(formatCollaboratorRoleLabel(deduped[0].role, 'id'), 'Pemilik');
  assert.equal(formatCollaboratorLocation(deduped[0], 'id'), 'Sel B4');
});

test('deduplicateCollaborators counts multiple distinct users accurately alongside self', () => {
  const now = Date.now();
  const deduped = deduplicateCollaborators(
    [
      {
        clientId: 'c1',
        sub: 'auth0|alice',
        name: 'Alice',
        email: 'alice@vz.gay',
        color: '#059669',
        role: 'editor',
        activeSlide: 2,
        lastSeen: now - 1000,
      },
      {
        clientId: 'c2',
        sub: 'auth0|bob',
        name: 'Bob',
        email: 'bob@vz.gay',
        color: '#D97706',
        role: 'viewer',
        lastSeen: now - 2000,
      },
    ],
    {
      id: 'auth0|owner',
      sub: 'auth0|owner',
      name: 'Owner',
      email: 'owner@vz.gay',
      color: '#2563EB',
    },
    null,
    now
  );

  assert.equal(deduped.length, 3);
  assert.equal(deduped[0].isSelf, true);
  assert.equal(deduped[1].name, 'Alice');
  assert.equal(formatCollaboratorLocation(deduped[1], 'en'), 'Slide 3');
  assert.equal(deduped[2].name, 'Bob');
});

test('shouldCoalesceCowRevision merges rapid autosaves within 90s while permanently protecting v1 and Named Snapshots', () => {
  const baseRev: CowRevisionDeltaRecord = {
    revId: 'rev_2',
    masterId: 'document:doc_1',
    docId: 'doc_1',
    version: 2,
    baseBlobHash: 'abc',
    parentRevId: 'rev_1',
    chainDepth: 1,
    strategy: 'cow_delta',
    deltaJson: '[{"op":"set","path":["docContent"],"value":"hello"}]',
    changedKeys: ['docContent'],
    deltaBytes: 52,
    logicalFullBytes: 1200,
    actorSub: 'auth0|u1',
    actorName: 'User 1',
    summaryLabel: 'Edited content',
    isNamedSnapshot: false,
    storageTier: 'd1_hot',
    createdAt: '2026-11-30T10:00:00.000Z',
  };

  // Same actor, routine edit within 45s -> coalesce!
  assert.equal(
    shouldCoalesceCowRevision({
      latestRevision: baseRev,
      incomingActorSub: 'auth0|u1',
      incomingActionCode: 'edited',
      nowIso: '2026-11-30T10:00:45.000Z',
    }),
    true
  );

  // After 90s window -> keep as separate revision!
  assert.equal(
    shouldCoalesceCowRevision({
      latestRevision: baseRev,
      incomingActorSub: 'auth0|u1',
      incomingActionCode: 'edited',
      nowIso: new Date(Date.parse(baseRev.createdAt) + COW_COALESCE_WINDOW_MS + 5000).toISOString(),
    }),
    false
  );

  // Different actor -> never coalesce!
  assert.equal(
    shouldCoalesceCowRevision({
      latestRevision: baseRev,
      incomingActorSub: 'auth0|u2',
      incomingActionCode: 'edited',
      nowIso: '2026-11-30T10:00:20.000Z',
    }),
    false
  );

  // v1 creation revision -> NEVER coalesce (preserve blank/initial state forever!)
  assert.equal(
    shouldCoalesceCowRevision({
      latestRevision: { ...baseRev, version: 1 },
      incomingActorSub: 'auth0|u1',
      incomingActionCode: 'edited',
      nowIso: '2026-11-30T10:00:10.000Z',
    }),
    false
  );

  // Existing Named Snapshot -> NEVER coalesce!
  assert.equal(
    shouldCoalesceCowRevision({
      latestRevision: { ...baseRev, isNamedSnapshot: true, snapshotNote: 'Draft Final' },
      incomingActorSub: 'auth0|u1',
      incomingActionCode: 'edited',
      nowIso: '2026-11-30T10:00:10.000Z',
    }),
    false
  );

  // Incoming Named Snapshot -> NEVER coalesce!
  assert.equal(
    shouldCoalesceCowRevision({
      latestRevision: baseRev,
      incomingActorSub: 'auth0|u1',
      incomingActionCode: 'snapshot',
      incomingIsNamedSnapshot: true,
      nowIso: '2026-11-30T10:00:10.000Z',
    }),
    false
  );
});

test('gzipCompressUtf8 and gzipDecompressUtf8 achieve high compression and lossless round-trip for archived CoW blobs', async () => {
  const sampleDocJson = JSON.stringify({
    id: 'doc_archive_test',
    title: 'Laporan Tahunan 2026 VZ Desk',
    docContent: 'Paragraf analisis ekonomi dan keuangan perusahaan PT Galeri Langkah Bahagia Yuwana. '.repeat(80),
  });

  const compressed = await gzipCompressUtf8(sampleDocJson);
  assert.ok(compressed.byteLength < sampleDocJson.length * 0.25, 'Gzip should shrink repetitive JSON by >75%');
  assert.equal(compressed[0], 0x1f);
  assert.equal(compressed[1], 0x8b);

  const inflated = await gzipDecompressUtf8(compressed);
  assert.equal(inflated, sampleDocJson);
});
