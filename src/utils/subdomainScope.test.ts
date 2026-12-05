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
import {
  dehydrateInactiveDocuments,
  detectAdaptiveMemoryProfile,
  isDocumentHoldingHydratedPayload,
  touchHydratedDocLru,
} from './memoryManager';
import { renderAppIconSvg, renderOgCardSvg } from './ogSvgGenerator';
import {
  buildLlmsTxt,
  buildSubdomainSeoMeta,
  buildSubdomainWebManifest,
  injectSeoIntoHtml,
} from './seoManager';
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

test('renderAppIconSvg renders authentic vector icon paths for all 22 subdomain keys without 2-letter text placeholders', () => {
  const allIconKeys = ['hub', 'data', 'cite', 'anf', 'ugc', ...ALL_DESK_DOC_TYPES];
  assert.equal(allIconKeys.length, 22);

  for (const key of allIconKeys) {
    const svg = renderAppIconSvg(key);
    assert.ok(svg.startsWith('<svg '), `Expected SVG output for ${key}`);
    assert.equal(
      svg.includes('<text'),
      false,
      `Favicon SVG for ${key} must render vector iconography, not <text> initials`
    );
    assert.ok(
      /<(path|rect|circle|polyline|line)\b/.test(svg),
      `Expected vector shape elements inside favicon SVG for ${key}`
    );

    const ogSvg = renderOgCardSvg({ app: key, title: `Test ${key}` });
    assert.ok(ogSvg.includes('stroke-linecap="round"'), `Expected vector badge in OG card for ${key}`);
  }
});

test('hardware-adaptive RAM LRU scales between 2 and 10 docs and dehydrates inactive documents safely', () => {
  const lowProfile = detectAdaptiveMemoryProfile({ deviceMemoryGb: 2, hardwareConcurrency: 2 });
  const midProfile = detectAdaptiveMemoryProfile({ deviceMemoryGb: 4, hardwareConcurrency: 4 });
  const highProfile = detectAdaptiveMemoryProfile({ deviceMemoryGb: 8, hardwareConcurrency: 8 });
  const proProfile = detectAdaptiveMemoryProfile({ deviceMemoryGb: 16, hardwareConcurrency: 12 });

  assert.equal(lowProfile.maxHydratedDocsInRam, 2);
  assert.equal(midProfile.maxHydratedDocsInRam, 4);
  assert.equal(highProfile.maxHydratedDocsInRam, 7);
  assert.equal(proProfile.maxHydratedDocsInRam, 10);

  let lru: string[] = [];
  for (const id of ['d1', 'd2', 'd3', 'd4', 'd5']) {
    lru = touchHydratedDocLru(lru, id, 3);
  }
  // Most recent at front: d5, d4, d3, ...
  assert.equal(lru[0], 'd5');
  assert.equal(lru[1], 'd4');
  assert.equal(lru[2], 'd3');

  const docs: DeskDocument[] = [
    makeDoc('d1', 'docs', { payloadHydrated: true, docContent: 'Heavy payload 1'.repeat(200) }),
    makeDoc('d2', 'press', { payloadHydrated: true, docContent: 'Heavy payload 2'.repeat(200) }),
    makeDoc('d3', 'sheets', { payloadHydrated: true, docContent: 'Heavy payload 3'.repeat(200) }),
    makeDoc('d4', 'docs', { payloadHydrated: true, docContent: 'Heavy payload 4'.repeat(200) }),
    makeDoc('d5', 'press', { payloadHydrated: true, docContent: 'Heavy payload 5'.repeat(200) }),
    makeDoc('g1', 'groups', {
      payloadHydrated: true,
      groupsData: {
        groups: [
          {
            id: 'grp1',
            name: 'Tim Inti',
            handle: '@tim-inti',
            description: '',
            defaultRole: 'editor',
            members: [],
          },
        ],
      },
    }),
  ];

  // Cap at 2 hydrated docs in RAM, with d5 active and d1 dirty/protected
  const result = dehydrateInactiveDocuments(docs, {
    activeDocId: 'd5',
    lruIds: lru,
    maxHydratedDocs: 2,
    protectedDocIds: new Set(['d1']),
  });

  // d5 (active) and d4 (most recent in LRU up to cap=2) stay hydrated; d1 is protected (dirty draft); g1 is groups (always kept)
  // d2 and d3 must be dehydrated back to lightweight summary stubs!
  assert.equal(result.dehydratedCount, 2);
  const byId = new Map(result.documents.map((d) => [d.id, d]));
  assert.equal(isDocumentHoldingHydratedPayload(byId.get('d5')!), true);
  assert.equal(isDocumentHoldingHydratedPayload(byId.get('d4')!), true);
  assert.equal(isDocumentHoldingHydratedPayload(byId.get('d1')!), true);
  assert.equal(byId.get('g1')!.payloadHydrated, true);
  assert.equal(byId.get('d2')!.payloadHydrated, false);
  assert.equal(byId.get('d3')!.payloadHydrated, false);
});

test('per-subdomain PWA manifest, hreflang SEO injection, and /llms.txt + /llvm.txt discovery endpoints', () => {
  const pressCtx = resolveHostContext('press.vz.gay', '/');
  const pressManifest = buildSubdomainWebManifest(pressCtx, 'id');
  assert.equal(pressManifest.short_name, 'VZ Press');
  assert.equal(String(pressManifest.theme_color).toLowerCase(), '#e11d48');
  const icons = pressManifest.icons as Array<{ src: string; type: string }>;
  assert.ok(icons[0].src.includes('/api/app-icon.svg?app=press&v=2'));

  const pressSeo = buildSubdomainSeoMeta(pressCtx, { lang: 'id' });
  assert.ok(pressSeo.faviconUrl.includes('app=press&v=2'));
  assert.equal(pressSeo.manifestUrl, '/manifest.webmanifest?app=press');

  const html = injectSeoIntoHtml(
    '<!doctype html><html><head><title>Default</title><link rel="manifest" href="/manifest.webmanifest" /></head><body></body></html>',
    pressSeo
  );
  assert.ok(html.includes('hreflang="id-ID"'));
  assert.ok(html.includes('hreflang="en-US"'));
  assert.ok(html.includes('href="/manifest.webmanifest?app=press"'));
  assert.ok(html.includes('"@type":"BreadcrumbList"'));

  const llmsCompact = buildLlmsTxt([makeDoc('p1', 'press')], { full: false, variant: 'llms' });
  const llvmFull = buildLlmsTxt([makeDoc('p1', 'press')], { full: true, variant: 'llvm' });
  assert.ok(llmsCompact.includes('https://press.vz.gay/'));
  assert.ok(llmsCompact.includes('https://desk.vz.gay/llms-full.txt'));
  assert.ok(llvmFull.includes('llvm-full.txt'));
  assert.ok(llvmFull.includes('17 Dedicated Application Subdomains'));
});

