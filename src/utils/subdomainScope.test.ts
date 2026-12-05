import assert from 'node:assert/strict';
import test from 'node:test';
import { APP_SIDEBAR_TOOLS } from '../data/appSidebarTools';
import type { DeskDocType, DeskDocument } from '../types/desk';
import {
  ALL_DESK_DOC_TYPES,
  ANF_SUBDOMAIN_HOST,
  createDefaultSharePolicy,
  resolveHostContext,
} from './hybridRouter';
import { buildSubdomainSeoMeta } from './seoManager';
import {
  filterDocumentsForHostContext,
  filterSharedDocumentsForHostContext,
  filterTrashedDocumentsForHostContext,
  getScopedDocType,
  getScopedServiceIdentity,
  isIsolatedSubdomainMode,
  type IsolatedServiceKey,
} from './subdomainScope';

function makeDoc(id: string, type: DeskDocType, overrides: Partial<DeskDocument> = {}): DeskDocument {
  const now = '2026-12-05T00:00:00.000Z';
  return {
    id,
    title: `Sample ${type} ${id}`,
    type,
    ownerSub: 'auth0|test',
    ownerEmail: 'owner@vz.gay',
    ownerName: 'Owner',
    createdAt: now,
    updatedAt: now,
    starred: false,
    version: 1,
    folder: 'Umum',
    sharing: createDefaultSharePolicy(`tok_${id}`),
    ...overrides,
  };
}

test('resolveHostContext maps anf.vz.gay to internal anf mode distinct from external vault.vz.gay', () => {
  const anfCtx = resolveHostContext(ANF_SUBDOMAIN_HOST, '/');
  assert.equal(anfCtx.mode, 'anf');
  assert.equal(anfCtx.canonicalHost, 'anf.vz.gay');
  assert.equal(isIsolatedSubdomainMode(anfCtx), true);
  assert.equal(getScopedDocType(anfCtx), null);

  const seo = buildSubdomainSeoMeta(anfCtx, { lang: 'id' });
  assert.equal(seo.canonicalUrl, 'https://anf.vz.gay/');
  assert.ok(seo.description.includes('vault.vz.gay'));

  const identity = getScopedServiceIdentity(anfCtx, 'id');
  assert.equal(identity.dbShardName, 'vz_anf_db');
  assert.ok(identity.ecosystemNote?.includes('vault.vz.gay'));
});

test('dedicated app subdomains strictly isolate active docs, Recycle Bin, and Shared With Me', () => {
  const docsCtx = resolveHostContext('docs.vz.gay', '/');
  const sheetsCtx = resolveHostContext('sheets.vz.gay', '/');
  const hubCtx = resolveHostContext('desk.vz.gay', '/');

  assert.equal(isIsolatedSubdomainMode(docsCtx), true);
  assert.equal(isIsolatedSubdomainMode(sheetsCtx), true);
  assert.equal(isIsolatedSubdomainMode(hubCtx), false);

  const docsList = [
    makeDoc('d1', 'docs'),
    makeDoc('s1', 'sheets'),
    makeDoc('s2', 'sheets'),
    makeDoc('f1', 'forms'),
  ];

  // On sheets.vz.gay -> only VZ Sheets visible
  const sheetsActive = filterDocumentsForHostContext(docsList, sheetsCtx);
  assert.equal(sheetsActive.isScoped, true);
  assert.equal(sheetsActive.scoped.length, 2);
  assert.equal(sheetsActive.otherAppsCount, 2);
  assert.ok(sheetsActive.scoped.every((d) => d.type === 'sheets'));

  // On docs.vz.gay Trash when only Sheets are trashed -> empty scoped trash + disclaimer
  const trashedList = [
    makeDoc('ts1', 'sheets', { deletedAt: '2026-12-05T00:10:00.000Z' }),
    makeDoc('ts2', 'sheets', { deletedAt: '2026-12-05T00:11:00.000Z' }),
  ];
  const docsTrash = filterTrashedDocumentsForHostContext(trashedList, docsCtx);
  assert.equal(docsTrash.scoped.length, 0);
  assert.equal(docsTrash.otherAppsCount, 2);

  const docsIdentity = getScopedServiceIdentity(docsCtx, 'id');
  assert.ok(docsIdentity.trashDisclaimer.includes('VZ Docs'));
  assert.ok(docsIdentity.sharedDisclaimer.includes('VZ Docs'));

  // Shared With Me isolation
  const sharedDocs = [makeDoc('sh1', 'docs'), makeDoc('sh2', 'sheets')];
  const docsShared = filterSharedDocumentsForHostContext(sharedDocs, docsCtx);
  assert.equal(docsShared.scoped.length, 1);
  assert.equal(docsShared.scoped[0].id, 'sh1');
  assert.equal(docsShared.otherAppsCount, 1);

  // On desk.vz.gay Hub -> ALL files remain visible
  const hubActive = filterDocumentsForHostContext(docsList, hubCtx);
  assert.equal(hubActive.isScoped, false);
  assert.equal(hubActive.scoped.length, 4);
  assert.equal(hubActive.otherAppsCount, 0);
});

test('all 20 isolated services (17 apps + cite + data + anf) have distinct non-empty sidebar toolsets', () => {
  const allServices: IsolatedServiceKey[] = [...ALL_DESK_DOC_TYPES, 'cite', 'data', 'anf'];
  assert.equal(allServices.length, 20);

  const seenToolIds = new Set<string>();
  for (const key of allServices) {
    const group = APP_SIDEBAR_TOOLS[key];
    assert.ok(group, `Missing sidebar tools for ${key}`);
    assert.ok(group.tools.length >= 3, `Expected at least 3 contextual tools for ${key}`);
    for (const tool of group.tools) {
      assert.equal(seenToolIds.has(tool.id), false, `Duplicate tool id ${tool.id}`);
      seenToolIds.add(tool.id);
    }
  }
});
