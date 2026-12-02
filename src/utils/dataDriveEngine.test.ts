import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeskDocument } from '../types/desk';
import {
  buildDriveFolderStats,
  filterAndSortDriveDocuments,
  isRootWorkspaceFolder,
  isUncategorizedDriveDocument,
} from './dataDriveEngine';

function makeDoc(overrides: Partial<DeskDocument> & { id: string; title: string }): DeskDocument {
  return {
    id: overrides.id,
    type: overrides.type ?? 'docs',
    title: overrides.title,
    folder: overrides.folder ?? 'Workspace',
    starred: overrides.starred ?? false,
    ownerSub: 'auth0|u1',
    ownerName: 'User Test',
    ownerEmail: 'user@vz.gay',
    createdAt: overrides.createdAt ?? '2026-11-25T10:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-11-25T12:00:00.000Z',
    version: 1,
    sharing: {
      visibility: overrides.sharing?.visibility ?? 'private',
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken: 'tok_test',
      unlistedCanEdit: false,
    },
    deletedAt: overrides.deletedAt,
    tags: overrides.tags,
  };
}

test('isRootWorkspaceFolder & isUncategorizedDriveDocument detect uncategorized root files', () => {
  assert.equal(isRootWorkspaceFolder(''), true);
  assert.equal(isRootWorkspaceFolder('   '), true);
  assert.equal(isRootWorkspaceFolder('Workspace'), true);
  assert.equal(isRootWorkspaceFolder('workspace'), true);
  assert.equal(isRootWorkspaceFolder('Analitik / Metrik'), false);

  assert.equal(isUncategorizedDriveDocument(makeDoc({ id: 'a', title: 'Root', folder: 'Workspace' })), true);
  assert.equal(isUncategorizedDriveDocument(makeDoc({ id: 'b', title: 'Empty', folder: '' })), true);
  assert.equal(isUncategorizedDriveDocument(makeDoc({ id: 'c', title: 'Named', folder: 'Editorial / Buletin' })), false);
});

test('buildDriveFolderStats omits default Workspace root when excludeRootWorkspace is true', () => {
  const docs = [
    makeDoc({ id: '1', title: 'Root File', folder: 'Workspace' }),
    makeDoc({ id: '2', title: 'Metrics', folder: 'Analitik / Metrik' }),
    makeDoc({ id: '3', title: 'Design', folder: 'Desain / UI' }),
  ];

  const allFolders = buildDriveFolderStats(docs);
  assert.deepEqual(
    allFolders.map((f) => f.name),
    ['Analitik / Metrik', 'Desain / UI', 'Workspace']
  );

  const namedOnly = buildDriveFolderStats(docs, ['Proyek Baru', 'Workspace'], {
    excludeRootWorkspace: true,
  });
  assert.deepEqual(
    namedOnly.map((f) => f.name),
    ['Analitik / Metrik', 'Desain / UI', 'Proyek Baru']
  );
});

test('quick_access returns all active files across folders sorted by updatedAt desc', () => {
  const docs = [
    makeDoc({ id: '1', title: 'Older Named', folder: 'Editorial / Buletin', updatedAt: '2026-11-24T08:00:00.000Z' }),
    makeDoc({ id: '2', title: 'Newest Root', folder: 'Workspace', updatedAt: '2026-11-26T09:00:00.000Z' }),
    makeDoc({ id: '3', title: 'Trashed', folder: 'Workspace', deletedAt: '2026-11-26T10:00:00.000Z' }),
  ];

  const result = filterAndSortDriveDocuments(docs, {
    section: 'quick_access',
    activeFolder: null,
    activeBucketId: null,
    appTypeFilter: 'all',
    visibilityFilter: 'all',
    searchQuery: '',
    sortKey: 'updatedAt',
    sortDir: 'desc',
    myDriveRootUncategorizedOnly: true,
  });

  assert.deepEqual(
    result.map((d) => d.id),
    ['2', '1']
  );
});

test('my_drive root returns only uncategorized files by default, and includes categorized files inside folder or when searching', () => {
  const docs = [
    makeDoc({ id: 'root-1', title: 'Draft Bebas', folder: 'Workspace' }),
    makeDoc({ id: 'cat-1', title: 'Dasbor Trafik', folder: 'Analitik / Metrik' }),
    makeDoc({ id: 'cat-2', title: 'Buletin Mingguan', folder: 'Editorial / Buletin' }),
  ];

  // Root of Drive Saya without search/filters -> only uncategorized root files
  const rootFiles = filterAndSortDriveDocuments(docs, {
    section: 'my_drive',
    activeFolder: null,
    activeBucketId: null,
    appTypeFilter: 'all',
    visibilityFilter: 'all',
    searchQuery: '',
    sortKey: 'updatedAt',
    sortDir: 'desc',
    myDriveRootUncategorizedOnly: true,
  });
  assert.deepEqual(
    rootFiles.map((d) => d.id),
    ['root-1']
  );

  // Opening a named folder -> shows files inside that folder
  const insideFolder = filterAndSortDriveDocuments(docs, {
    section: 'my_drive',
    activeFolder: 'Analitik / Metrik',
    activeBucketId: null,
    appTypeFilter: 'all',
    visibilityFilter: 'all',
    searchQuery: '',
    sortKey: 'updatedAt',
    sortDir: 'desc',
    myDriveRootUncategorizedOnly: true,
  });
  assert.deepEqual(
    insideFolder.map((d) => d.id),
    ['cat-1']
  );

  // Searching at root -> matches categorized files too
  const searched = filterAndSortDriveDocuments(docs, {
    section: 'my_drive',
    activeFolder: null,
    activeBucketId: null,
    appTypeFilter: 'all',
    visibilityFilter: 'all',
    searchQuery: 'buletin',
    sortKey: 'updatedAt',
    sortDir: 'desc',
    myDriveRootUncategorizedOnly: true,
  });
  assert.deepEqual(
    searched.map((d) => d.id),
    ['cat-2']
  );
});
