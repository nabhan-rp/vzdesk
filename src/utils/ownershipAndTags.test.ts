import assert from 'node:assert/strict';
import test from 'node:test';
import { ALL_DESK_DOC_TYPES, type DeskDocument } from '../types/desk';
import {
  addTagToList,
  applyOwnershipTransfer,
  buildCitationSharePayload,
  CITE_LIBRARY_TAG,
  collectWorkspaceTagCounts,
  computeSyncQueueStatus,
  filterDocumentsBySelectedTags,
  isCitationLibraryDocument,
  MAX_DOCUMENT_TAGS,
  removeTagFromList,
  renameTagInList,
  sanitizeDocumentTags,
  validateOwnershipTransfer,
} from './ownershipAndTags';
import { filterAndSortDriveDocuments } from './dataDriveEngine';
import {
  appendExportHistoryEntry,
  EXPORT_HISTORY_MAX_ITEMS,
  removeExportHistoryEntry,
} from './exportHistoryStore';

function makeSampleDoc(overrides: Partial<DeskDocument> = {}): DeskDocument {
  return {
    id: overrides.id || 'doc-test1234',
    type: overrides.type || 'docs',
    title: overrides.title || 'Sample Document',
    folder: overrides.folder || 'Workspace',
    tags: overrides.tags,
    starred: false,
    version: 3,
    ownerSub: 'auth0|owner1',
    ownerName: 'Alice Owner',
    ownerEmail: 'alice@vz.gay',
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    sharing: {
      visibility: 'private',
      allowedEmails: [
        { email: 'bob@vz.gay', role: 'editor', addedAt: '2026-11-01T00:00:00.000Z' },
        { email: 'carol@vz.gay', role: 'viewer', addedAt: '2026-11-01T00:00:00.000Z' },
      ],
      allowedGroupIds: [],
      unlistedToken: 'tok_abcdef1234',
      unlistedCanEdit: false,
    },
    ...overrides,
  };
}

test('Transfer ownership works across ALL 17 VZ Desk document types', () => {
  assert.equal(ALL_DESK_DOC_TYPES.length, 17);

  for (const docType of ALL_DESK_DOC_TYPES) {
    const doc = makeSampleDoc({ id: `${docType}-1`, type: docType, title: `File ${docType}` });
    const validation = validateOwnershipTransfer({
      doc,
      callerEmail: 'alice@vz.gay',
      callerSub: 'auth0|owner1',
      targetEmail: 'Bob@VZ.GAY ',
    });
    assert.equal(validation.ok, true, `Validation failed for ${docType}`);
    if (!validation.ok) continue;
    assert.equal(validation.normalizedTarget, 'bob@vz.gay');

    const transferred = applyOwnershipTransfer(doc, {
      targetEmail: validation.normalizedTarget,
      targetName: 'Bob NewOwner',
      keepPreviousOwnerAsEditor: true,
      actorName: 'Alice Owner',
      actorEmail: 'alice@vz.gay',
    });

    assert.equal(transferred.ownerEmail, 'bob@vz.gay');
    assert.equal(transferred.ownerName, 'Bob NewOwner');
    assert.equal(transferred.ownerSub, undefined);
    assert.equal(transferred.version, doc.version + 1);
    // Upgraded from private -> restricted so previous owner retains editor access
    assert.equal(transferred.sharing.visibility, 'restricted');
    assert.equal(
      transferred.sharing.allowedEmails.some((g) => g.email === 'bob@vz.gay'),
      false,
      'New owner should be removed from allowedEmails'
    );
    const aliceGrant = transferred.sharing.allowedEmails.find((g) => g.email === 'alice@vz.gay');
    assert.ok(aliceGrant, `Previous owner retained as editor for ${docType}`);
    assert.equal(aliceGrant?.role, 'editor');
    if (docType === 'chat') {
      assert.equal(aliceGrant?.canShareChannel, true);
    }
    assert.ok(transferred.activityLog?.[0]?.summary.includes('bob@vz.gay'));
  }
});

test('Transfer ownership rejects non-owners, self-transfer, and invalid emails', () => {
  const doc = makeSampleDoc();

  const nonOwner = validateOwnershipTransfer({
    doc,
    callerEmail: 'bob@vz.gay',
    callerSub: 'auth0|bob',
    targetEmail: 'carol@vz.gay',
  });
  assert.equal(nonOwner.ok, false);

  const selfTransfer = validateOwnershipTransfer({
    doc,
    callerEmail: 'alice@vz.gay',
    callerSub: 'auth0|owner1',
    targetEmail: 'ALICE@vz.gay',
  });
  assert.equal(selfTransfer.ok, false);

  const badEmail = validateOwnershipTransfer({
    doc,
    callerEmail: 'alice@vz.gay',
    callerSub: 'auth0|owner1',
    targetEmail: 'not-an-email',
  });
  assert.equal(badEmail.ok, false);

  // Dropping previous owner keeps private visibility
  const dropped = applyOwnershipTransfer(doc, {
    targetEmail: 'dave@vz.gay',
    keepPreviousOwnerAsEditor: false,
  });
  assert.equal(dropped.ownerEmail, 'dave@vz.gay');
  assert.equal(dropped.sharing.visibility, 'private');
  assert.equal(
    dropped.sharing.allowedEmails.some((g) => g.email === 'alice@vz.gay'),
    false
  );
});

test('Citation Library file builder creates shareable & transferable citation document', () => {
  const payload = buildCitationSharePayload(
    [
      {
        id: 'cit-1',
        bibtexKey: 'smith2026',
        kind: 'journal',
        title: 'Distributed Academic Suites',
        authors: ['Smith, J.'],
        year: '2026',
        venue: 'VZ Journal',
      },
    ],
    'apa7'
  );
  assert.ok(payload.tags.includes(CITE_LIBRARY_TAG));
  assert.equal(payload.docSettings?.citations?.items.length, 1);
  assert.ok(payload.docContent.includes('Distributed Academic Suites'));

  const citeDoc = makeSampleDoc({
    tags: payload.tags,
    docSettings: payload.docSettings,
  });
  assert.equal(isCitationLibraryDocument(citeDoc), true);
});

test('Custom document tags sanitize, deduplicate, cap, aggregate, and filter accurately', () => {
  const clean = sanitizeDocumentTags([
    '#Q4-Report',
    'q4-report',
    '  Urgent  ',
    '',
    'Client   Alpha',
    'a'.repeat(50),
  ]);
  assert.deepEqual(clean, ['Q4-Report', 'Urgent', 'Client Alpha', 'a'.repeat(28)]);

  const capped = sanitizeDocumentTags(Array.from({ length: 20 }, (_, i) => `tag-${i}`));
  assert.equal(capped.length, MAX_DOCUMENT_TAGS);

  const added = addTagToList(['Skripsi'], 'Bab 1, Skripsi, Revisi');
  assert.deepEqual(added, ['Skripsi', 'Bab 1', 'Revisi']);
  assert.deepEqual(removeTagFromList(added, 'bab 1'), ['Skripsi', 'Revisi']);

  const docs = [
    makeSampleDoc({ id: 'd1', tags: ['Q4', 'Finance'] }),
    makeSampleDoc({ id: 'd2', tags: ['Q4', 'Academic'] }),
    makeSampleDoc({ id: 'd3', tags: ['Finance'] }),
  ];
  const counts = collectWorkspaceTagCounts(docs);
  assert.equal(counts.find((c) => c.tag === 'Q4')?.count, 2);
  assert.equal(counts.find((c) => c.tag === 'Finance')?.count, 2);

  assert.deepEqual(
    filterDocumentsBySelectedTags(docs, ['q4']).map((d) => d.id),
    ['d1', 'd2']
  );
  assert.deepEqual(
    filterDocumentsBySelectedTags(docs, ['q4', 'finance']).map((d) => d.id),
    ['d1']
  );

  // Rename existing tag in-place preserving order
  assert.deepEqual(
    renameTagInList(['alpha', 'test', 'beta'], 'test', '#penting'),
    ['alpha', 'penting', 'beta']
  );
  // Case-insensitive match and deduplication when renaming to an existing tag
  assert.deepEqual(
    renameTagInList(['test', 'urgent', 'draft'], 'TEST', 'URGENT'),
    ['URGENT', 'draft']
  );
  // Empty / whitespace replacement leaves existing tags unchanged
  assert.deepEqual(renameTagInList(['test', 'lama'], 'test', '   ###  '), ['test', 'lama']);

  // VZ Data search matches tags with or without leading '#'
  const driveMatchesHash = filterAndSortDriveDocuments(docs, {
    section: 'my_drive',
    activeFolder: null,
    activeBucketId: null,
    appTypeFilter: 'all',
    visibilityFilter: 'all',
    searchQuery: '#academic',
    sortKey: 'updatedAt',
    sortDir: 'desc',
  });
  assert.deepEqual(driveMatchesHash.map((d) => d.id), ['d2']);

  const driveMatchesPlain = filterAndSortDriveDocuments(docs, {
    section: 'my_drive',
    activeFolder: null,
    activeBucketId: null,
    appTypeFilter: 'all',
    visibilityFilter: 'all',
    searchQuery: 'finance',
    sortKey: 'updatedAt',
    sortDir: 'desc',
  });
  assert.deepEqual(driveMatchesPlain.map((d) => d.id).sort(), ['d1', 'd3']);
});

test('Export History store appends newest-first, enforces max cap, and removes cleanly', () => {
  let list = appendExportHistoryEntry([], {
    docId: 'doc-1',
    docTitle: 'Laporan Q4',
    docType: 'docs',
    fileName: 'laporan-q4.pdf',
    pageCount: 4,
    templateId: 'business_report',
    paperSize: 'A4',
    orientation: 'portrait',
    printOptions: { paperSize: 'a4' },
  });
  assert.equal(list.length, 1);

  for (let i = 0; i < EXPORT_HISTORY_MAX_ITEMS + 5; i++) {
    list = appendExportHistoryEntry(list, {
      docId: `doc-${i + 2}`,
      docTitle: `Report ${i}`,
      docType: 'docs',
      fileName: `report-${i}.pdf`,
      pageCount: 2,
      templateId: 'standard',
      paperSize: 'A4',
      orientation: 'portrait',
      printOptions: {},
    });
  }
  assert.equal(list.length, EXPORT_HISTORY_MAX_ITEMS);
  const newestId = list[0].id;
  const afterRemove = removeExportHistoryEntry(list, newestId);
  assert.equal(afterRemove.length, EXPORT_HISTORY_MAX_ITEMS - 1);
  assert.equal(afterRemove.some((e) => e.id === newestId), false);
});

test('TopBar sync queue status highlights offline mode and queued server edits clearly', () => {
  const offlineQueued = computeSyncQueueStatus({
    isOffline: true,
    saveState: 'saving',
    queuedCount: 2,
  });
  assert.equal(offlineQueued.tone, 'offline');
  assert.equal(offlineQueued.showAlways, true);
  assert.equal(offlineQueued.canRetry, false);
  assert.ok(offlineQueued.labelId.includes('2'));

  const onlineQueued = computeSyncQueueStatus({
    isOffline: false,
    saveState: 'saved',
    queuedCount: 3,
  });
  assert.equal(onlineQueued.tone, 'queued');
  assert.equal(onlineQueued.showAlways, true);
  assert.equal(onlineQueued.canRetry, true);

  const synced = computeSyncQueueStatus({
    isOffline: false,
    saveState: 'saved',
    queuedCount: 0,
  });
  assert.equal(synced.tone, 'synced');
  assert.equal(synced.showAlways, false);
});
