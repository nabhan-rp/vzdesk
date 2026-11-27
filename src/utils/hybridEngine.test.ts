import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_DESK_DOC_TYPES,
  APP_SUBDOMAIN_MAP,
  buildLegalOrChangelogPath,
  buildSitemapXml,
  buildUgcSeoMeta,
  createDefaultSharePolicy,
  escalationEmailForCategory,
  evaluateDocumentAccess,
  isAdminDeployPath,
  parseLegalOrChangelogPath,
  resolveEffectiveRequestHostname,
  resolveHostContext,
  sanitizeSlug,
  validateAbuseReportPayload,
} from './hybridRouter';
import { CHANGELOG_ENTRIES, ACTIVE_ROADMAP } from '../data/changelogData';
import { DESK_COPY } from '../data/i18n';
import { LEGAL_CONTENT } from '../data/legalContent';
import { createSeedDocuments } from '../data/seedDocuments';
import {
  computeOlsRegression,
  evaluateScientificExpr,
  exportContactsToVcf,
  exportCraftToObj,
  parseVcfContacts,
} from './quantEngine';
import type { DeskDocument } from '../types/desk';

function makeDoc(overrides: Partial<DeskDocument> = {}): DeskDocument {
  return {
    id: 'doc-test-1',
    type: 'docs',
    title: 'Panduan Cloudflare Workers Hybrid',
    folder: 'Engineering',
    starred: false,
    version: 1,
    ownerSub: 'auth0|owner123',
    ownerName: 'Tim VZ Desk',
    ownerEmail: 'owner@vz.gay',
    createdAt: '2026-11-25T00:00:00.000Z',
    updatedAt: '2026-11-25T12:00:00.000Z',
    sharing: createDefaultSharePolicy('tok_secret_123456'),
    docContent: '# Halo Dunia',
    ...overrides,
  };
}

test('hybridRouter resolves desk.vz.gay, all 17 app subdomains, view.vz.gay, pub.vz.gay, and unlisted links', () => {
  assert.equal(ALL_DESK_DOC_TYPES.length, 17);

  const hub = resolveHostContext('desk.vz.gay', '/');
  assert.equal(hub.mode, 'hub');
  assert.equal(hub.canonicalHost, 'desk.vz.gay');

  for (const docType of ALL_DESK_DOC_TYPES) {
    const host = APP_SUBDOMAIN_MAP[docType];
    const resolved = resolveHostContext(host, '/');
    assert.equal(resolved.mode, 'app');
    assert.equal(resolved.appType, docType);
    assert.equal(resolved.canonicalHost, host);
  }

  const ugcPrimary = resolveHostContext('view.vz.gay', '/rfc-edge-desk');
  assert.equal(ugcPrimary.mode, 'ugc');
  assert.equal(ugcPrimary.slug, 'rfc-edge-desk');
  assert.equal(ugcPrimary.isAliasHost, false);
  assert.equal(ugcPrimary.canonicalHost, 'view.vz.gay');

  const ugcAlias = resolveHostContext('pub.vz.gay', '/rfc-edge-desk');
  assert.equal(ugcAlias.mode, 'ugc');
  assert.equal(ugcAlias.slug, 'rfc-edge-desk');
  assert.equal(ugcAlias.isAliasHost, true);
  assert.equal(ugcAlias.canonicalHost, 'view.vz.gay');

  const unlisted = resolveHostContext('desk.vz.gay', '/s/tok_secret_123456');
  assert.equal(unlisted.mode, 'unlisted');
  assert.equal(unlisted.shareToken, 'tok_secret_123456');

  const simHost = resolveHostContext('localhost', '/', '?host=ekonometrics.vz.gay');
  assert.equal(simHost.mode, 'app');
  assert.equal(simHost.appType, 'ekonometrics');
});

test('evaluateDocumentAccess enforces 4-tier sharing including Auth0 SSO email restriction & noindex', () => {
  const restrictedDoc = makeDoc({
    sharing: {
      visibility: 'restricted',
      allowedEmails: [
        { email: 'partner.sso@gmail.com', role: 'editor', addedAt: '2026-11-25T00:00:00.000Z' },
      ],
      allowedGroupIds: ['grp-core'],
      unlistedToken: 'tok_secret_123456',
      unlistedCanEdit: false,
    },
  });

  // Owner always allowed
  assert.equal(evaluateDocumentAccess(restrictedDoc, { email: 'owner@vz.gay' }).role, 'owner');

  // Registered Auth0 SSO email allowed with exact role
  const granted = evaluateDocumentAccess(restrictedDoc, { email: 'Partner.SSO@gmail.com' });
  assert.equal(granted.allowed, true);
  assert.equal(granted.role, 'editor');
  assert.equal(granted.robotsHeader, 'noindex, nofollow, noarchive');

  // Unregistered @imy.li email denied
  const imyDenied = evaluateDocumentAccess(restrictedDoc, { email: 'partner@imy.li' });
  assert.equal(imyDenied.allowed, false);
  assert.equal(imyDenied.role, 'none');

  // Group member allowed via VZ Groups
  const groupGrant = evaluateDocumentAccess(restrictedDoc, {
    email: 'member@company.id',
    groupMemberEmails: { 'grp-core': ['member@company.id'] },
  });
  assert.equal(groupGrant.allowed, true);
  assert.equal(groupGrant.reason, 'group_grant');

  // Unlisted link allowed with token and strictly noindex
  const unlistedDoc = makeDoc({
    sharing: {
      ...createDefaultSharePolicy('tok_unlisted_999'),
      visibility: 'unlisted',
    },
  });
  const unlistedOk = evaluateDocumentAccess(unlistedDoc, { shareToken: 'tok_unlisted_999' });
  assert.equal(unlistedOk.allowed, true);
  assert.equal(unlistedOk.robotsHeader, 'noindex, nofollow, noarchive');

  const unlistedWrong = evaluateDocumentAccess(unlistedDoc, { shareToken: 'wrong_tok' });
  assert.equal(unlistedWrong.allowed, false);
});

test('buildUgcSeoMeta and buildSitemapXml generate canonical view.vz.gay indexable metadata', () => {
  const pubDoc = makeDoc({
    type: 'ekonometrics',
    sharing: {
      ...createDefaultSharePolicy('tok_1'),
      visibility: 'published',
      publish: {
        slug: sanitizeSlug('Analisis Regresi Cloud Edge 2026!'),
        seoTitle: 'Analisis Regresi Biaya Cloud Edge 2026',
        seoDescription: 'Studi ekonometrika biaya serverless Cloudflare Workers.',
        category: 'Research',
        canonicalHost: 'view.vz.gay',
        aliasHost: 'pub.vz.gay',
        publishedAt: '2026-11-25T10:00:00.000Z',
        viewCount: 42,
      },
    },
  });

  const seo = buildUgcSeoMeta(pubDoc);
  assert.equal(seo.canonicalUrl, 'https://view.vz.gay/analisis-regresi-cloud-edge-2026');
  assert.equal(seo.aliasUrl, 'https://pub.vz.gay/analisis-regresi-cloud-edge-2026');
  assert.equal(seo.robots, 'index, follow');
  assert.equal(seo.jsonLd['@type'], 'Dataset');

  const sitemap = buildSitemapXml([pubDoc, makeDoc()]);
  assert.ok(sitemap.includes('<loc>https://view.vz.gay/analisis-regresi-cloud-edge-2026</loc>'));
  assert.ok(!sitemap.includes('doc-test-1'));
});

test('quantEngine evaluates scientific math safely, computes OLS regression, OBJ, and vCard round-trip', () => {
  const m1 = evaluateScientificExpr('2 + 3 * 4 ^ 2');
  assert.equal(m1.ok, true);
  if (m1.ok) assert.equal(m1.value, 50);

  const m2 = evaluateScientificExpr('sin(pi / 2) + sqrt(16) + x * 2', { x: 5 });
  assert.equal(m2.ok, true);
  if (m2.ok) assert.ok(Math.abs(m2.value - 15) < 1e-9);

  const divZero = evaluateScientificExpr('10 / 0');
  assert.equal(divZero.ok, false);

  // Exact linear relationship y = 2x + 1
  const ols = computeOlsRegression([
    { id: '1', label: 'Q1', x: 1, y: 3 },
    { id: '2', label: 'Q2', x: 2, y: 5 },
    { id: '3', label: 'Q3', x: 3, y: 7 },
    { id: '4', label: 'Q4', x: 4, y: 9 },
  ]);
  assert.ok(Math.abs(ols.slope - 2) < 1e-9);
  assert.ok(Math.abs(ols.intercept - 1) < 1e-9);
  assert.ok(Math.abs(ols.rSquared - 1) < 1e-9);

  const obj = exportCraftToObj({
    yaw: 35,
    pitch: 25,
    wireframe: false,
    primitives: [
      { id: 'p1', name: 'Edge Node', kind: 'box', x: 0, y: 0, z: 0, sx: 2, sy: 2, sz: 2, color: '#2563EB' },
    ],
  });
  assert.ok(obj.includes('o Edge_Node'));
  assert.ok(obj.includes('f 1 2 3 4'));

  const vcf = exportContactsToVcf([
    {
      id: 'c1',
      name: 'Nadia Putri',
      ssoEmail: 'nadia.sso@gmail.com',
      imyMail: 'nadia@imy.li',
      org: 'Galbay',
      role: 'Product Lead',
      groupTag: 'Core Team',
    },
  ]);
  const parsed = parseVcfContacts(vcf);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, 'Nadia Putri');
  assert.equal(parsed[0].ssoEmail, 'nadia.sso@gmail.com');
  assert.equal(parsed[0].imyMail, 'nadia@imy.li');
});

test('legal/changelog path routing, abuse report validation, and TLD compliance (.gay & ccTLD .li, zero .cc Verisign)', () => {
  assert.deepEqual(parseLegalOrChangelogPath('/legal/terms'), { view: 'legal', legalTab: 'terms' });
  assert.deepEqual(parseLegalOrChangelogPath('/legal/privacy'), { view: 'legal', legalTab: 'privacy' });
  assert.deepEqual(parseLegalOrChangelogPath('/legal/storage'), { view: 'legal', legalTab: 'storage' });
  assert.deepEqual(parseLegalOrChangelogPath('/legal/abuse'), { view: 'legal', legalTab: 'abuse' });
  assert.deepEqual(parseLegalOrChangelogPath('/changelog'), { view: 'changelog' });
  assert.equal(parseLegalOrChangelogPath('/'), null);
  assert.equal(buildLegalOrChangelogPath('legal', 'storage'), '/legal/storage');
  assert.equal(buildLegalOrChangelogPath('changelog'), '/changelog');

  // Abuse report validation: accepts valid payload
  const okReport = validateAbuseReportPayload({
    category: 'li_phishing_spam',
    targetUrl: 'https://imy.li/s/suspicious-link',
    reporterEmail: 'security@example.org',
    details: 'Tautan ini mengarahkan pengguna ke halaman phishing kredensial.',
  });
  assert.equal(okReport.ok, true);
  assert.equal(escalationEmailForCategory('li_phishing_spam'), 'abuse@imy.li');
  assert.equal(escalationEmailForCategory('uu_pdp_privacy'), 'privacy@vz.gay');
  assert.equal(escalationEmailForCategory('dmca_copyright'), 'legal@vz.gay');

  // Abuse report validation: rejects javascript: URLs and too-short details
  const badUrl = validateAbuseReportPayload({
    category: 'gay_rights',
    targetUrl: 'javascript:alert(1)',
    reporterEmail: 'security@example.org',
    details: 'Laporan pelanggaran konten dengan URL skrip berbahaya.',
  });
  assert.equal(badUrl.ok, false);

  const shortDetails = validateAbuseReportPayload({
    category: 'uu_pdp_privacy',
    reporterEmail: 'user@example.org',
    details: 'singkat',
  });
  assert.equal(shortDetails.ok, false);

  // Verify TLD & provider compliance corpus (MUST include .gay GoDaddy & ccTLD .li SWITCH, MUST NOT include .cc Verisign)
  const serializedLegal = JSON.stringify(LEGAL_CONTENT);
  assert.ok(serializedLegal.includes('PT Galeri Langkah Bahagia Yuwana'));
  assert.ok(serializedLegal.includes('GoDaddy Registry'));
  assert.ok(serializedLegal.includes('SWITCH Registry'));
  assert.ok(serializedLegal.includes('Cloudflare'));
  assert.ok(serializedLegal.includes('VikingFiles'));
  assert.ok(serializedLegal.includes('Auth0'));
  assert.ok(serializedLegal.includes('UU PDP'));
  assert.ok(serializedLegal.includes('UU ITE'));
  assert.ok(!/verisign/i.test(serializedLegal), 'Must NOT mention Verisign');
  assert.ok(!/\.cc\b/i.test(serializedLegal), 'Must NOT include .cc TLD');
});

test('staging hardening: deprecated deploy paths redirect silently and public corpora leak zero internal bindings or developer details', () => {
  // Deprecated deploy path matcher for silent home redirect
  assert.equal(isAdminDeployPath('/deploy'), true);
  assert.equal(isAdminDeployPath('/deploy/'), true);
  assert.equal(isAdminDeployPath('/cloudflare'), true);
  assert.equal(isAdminDeployPath('/admin/deploy'), true);
  assert.equal(isAdminDeployPath('/worker'), true);
  assert.equal(isAdminDeployPath('/'), false);
  assert.equal(isAdminDeployPath('/legal/terms'), false);

  // Public data & copy audit: MUST NOT contain internal Cloudflare binding names, DB names, 404 notices, or personal dev emails
  const publicSurface = JSON.stringify({
    seeds: createSeedDocuments(),
    changelog: CHANGELOG_ENTRIES,
    roadmap: ACTIVE_ROADMAP,
    legal: LEGAL_CONTENT,
    copy: DESK_COPY,
  });

  const forbiddenPatterns = [
    /DESK_DB/,
    /DESK_R2/,
    /DESK_KV/,
    /DESK_ROOMS/,
    /VZMAIL_SERVICE/,
    /vzlinks-db/,
    /vzfiles_db/,
    /LINKS_KV/,
    /DeskRoomDO/,
    /VITE_AUTH0_CLIENT_ID/,
    /myaccount\.vz\.gay/i,
    /nabhanraflipratama/i,
    /Cloudflare Workers Stack/i,
    /\(404\)/,
  ];

  for (const pattern of forbiddenPatterns) {
    assert.equal(
      pattern.test(publicSurface),
      false,
      `Public surface leaked forbidden internal pattern: ${pattern}`
    );
  }
});

test('resolveEffectiveRequestHostname trusts vz-wildcard-proxy *.vz.gay headers and blocks spoofed external hosts', () => {
  // Direct Zone Route access (no proxy headers)
  assert.equal(resolveEffectiveRequestHostname('docs.vz.gay', new Headers()), 'docs.vz.gay');

  // Proxied via vz-wildcard-proxy with X-Original-Host
  const proxyHeaders = new Headers({
    'x-proxy-origin': 'vz-wildcard-proxy',
    'x-original-host': 'view.vz.gay',
  });
  assert.equal(
    resolveEffectiveRequestHostname('vzdesk.nabhanrp.workers.dev', proxyHeaders),
    'view.vz.gay'
  );

  // Fallback to X-Forwarded-Host when X-Original-Host is absent
  const fwdHeaders = new Headers({
    'x-proxy-origin': 'vz-wildcard-proxy',
    'x-forwarded-host': 'pub.vz.gay, edge.internal',
  });
  assert.equal(
    resolveEffectiveRequestHostname('vzdesk.nabhanrp.workers.dev', fwdHeaders),
    'pub.vz.gay'
  );

  // Reject forwarded header without trusted X-Proxy-Origin
  const untrustedHeaders = new Headers({
    'x-original-host': 'view.vz.gay',
  });
  assert.equal(
    resolveEffectiveRequestHostname('desk.vz.gay', untrustedHeaders),
    'desk.vz.gay'
  );

  // Reject external spoofed host even if X-Proxy-Origin is set
  const spoofedHeaders = new Headers({
    'x-proxy-origin': 'vz-wildcard-proxy',
    'x-original-host': 'evil.example.com',
  });
  assert.equal(
    resolveEffectiveRequestHostname('desk.vz.gay', spoofedHeaders),
    'desk.vz.gay'
  );
});

test('moderation route, owner SSO email verifier, ticket ID validation, and Brevo notification dispatch', async () => {
  const {
    isOwnerSsoEmail,
    sendBrevoAbuseNotifications,
    TICKET_ID_PATTERN,
    resolveModerationRecipients,
  } = await import('./brevoAbuseMailer');

  assert.deepEqual(parseLegalOrChangelogPath('/moderation'), { view: 'moderation' });
  assert.deepEqual(parseLegalOrChangelogPath('/abuse-inbox'), { view: 'moderation' });
  assert.equal(buildLegalOrChangelogPath('moderation'), '/moderation');

  assert.equal(TICKET_ID_PATTERN.test('VZ-ABUSE-1A2B3C4D'), true);
  assert.equal(TICKET_ID_PATTERN.test('VZ-ABUSE-INVALID!'), false);

  // Verify obfuscated owner email match without plaintext in bundle
  const reconstructedOwner = [
    110, 97, 98, 104, 97, 110, 114, 97, 102, 108, 105, 112, 114, 97, 116, 97, 109, 97, 46, 105, 100,
    64, 103, 109, 97, 105, 108, 46, 99, 111, 109,
  ]
    .map((c) => String.fromCharCode(c))
    .join('');
  assert.equal(isOwnerSsoEmail(reconstructedOwner), true);
  assert.equal(isOwnerSsoEmail(reconstructedOwner.toUpperCase()), true);
  assert.equal(isOwnerSsoEmail('guest@vz.gay'), false);
  assert.equal(isOwnerSsoEmail('custom.owner@vz.gay', 'custom.owner@vz.gay'), true);

  // Recipients resolution includes abuse@imy.li, legal@vz.gay, and category escalation email
  const recipients = resolveModerationRecipients('abuse@imy.li,legal@vz.gay', 'privacy@vz.gay');
  assert.deepEqual(recipients, ['abuse@imy.li', 'legal@vz.gay', 'privacy@vz.gay']);

  // Graceful fallback when BREVO_API_KEY is not configured
  const sampleReport = {
    ticketId: 'VZ-ABUSE-A1B2C3D4',
    receivedAt: '2026-11-26T08:00:00.000Z',
    category: 'li_phishing_spam' as const,
    targetUrl: 'https://imy.li/s/test-link',
    reporterName: 'Tim Audit',
    reporterEmail: 'reporter@example.org',
    details: 'Laporan uji otomatis untuk memverifikasi alur notifikasi Brevo & antrean moderasi.',
    escalationEmail: 'abuse@imy.li',
  };

  const unconfiguredStatus = await sendBrevoAbuseNotifications(sampleReport, { apiKey: '' });
  assert.equal(unconfiguredStatus.configured, false);
  assert.equal(unconfiguredStatus.moderationSent, false);
  assert.equal(unconfiguredStatus.receiptSent, false);
  assert.equal(unconfiguredStatus.senderEmail, 'noreply@imy.li');

  // Mocked Brevo API v3 dispatch verifies both moderation team email and reporter receipt email
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      body: JSON.parse(String(init?.body || '{}')) as Record<string, unknown>,
    });
    return new Response(JSON.stringify({ messageId: '<msg-1@brevo>' }), { status: 201 });
  }) as typeof fetch;

  const sentStatus = await sendBrevoAbuseNotifications(sampleReport, {
    apiKey: 'xkeysib-test-key',
    senderEmail: 'noreply@imy.li',
    moderationRecipients: 'abuse@imy.li,legal@vz.gay',
    fetchImpl: mockFetch,
  });

  assert.equal(sentStatus.configured, true);
  assert.equal(sentStatus.moderationSent, true);
  assert.equal(sentStatus.receiptSent, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://api.brevo.com/v3/smtp/email');
  assert.deepEqual(calls[0].body.sender, {
    name: 'VZ Desk Moderation & Trust',
    email: 'noreply@imy.li',
  });
});

test('per-app subdomain unlisted share URLs and dynamic SSR/client SEO meta across all 17 subdomains', async () => {
  const { buildUnlistedShareUrl, getAppSubdomainHost } = await import('./hybridRouter');
  const { buildSubdomainSeoMeta, injectSeoIntoHtml } = await import('./seoManager');

  // Unlisted share links use dedicated app identity subdomain (<app>.vz.gay/s/<token>) instead of desk.vz.gay
  assert.equal(getAppSubdomainHost('forms'), 'forms.vz.gay');
  assert.equal(
    buildUnlistedShareUrl('forms', 'tok_form_999'),
    'https://forms.vz.gay/s/tok_form_999'
  );
  assert.equal(
    buildUnlistedShareUrl('docs', 'tok_doc_111'),
    'https://docs.vz.gay/s/tok_doc_111'
  );
  assert.equal(
    buildUnlistedShareUrl('craft', 'tok_3d_222'),
    'https://craft.vz.gay/s/tok_3d_222'
  );

  // Resolving /s/<token> on an app subdomain preserves appType and canonicalHost
  const formsShareCtx = resolveHostContext('forms.vz.gay', '/s/tok_form_999');
  assert.equal(formsShareCtx.mode, 'unlisted');
  assert.equal(formsShareCtx.appType, 'forms');
  assert.equal(formsShareCtx.canonicalHost, 'forms.vz.gay');
  assert.equal(formsShareCtx.shareToken, 'tok_form_999');

  // Dynamic SEO meta for each subdomain
  const formsAppCtx = resolveHostContext('forms.vz.gay', '/');
  const formsSeo = buildSubdomainSeoMeta(formsAppCtx);
  assert.ok(formsSeo.title.includes('VZ Forms'));
  assert.equal(formsSeo.canonicalUrl, 'https://forms.vz.gay/');
  assert.equal(formsSeo.robots, 'index, follow');

  // No-index enforcement on unlisted share context
  const unlistedSeo = buildSubdomainSeoMeta(formsShareCtx);
  assert.equal(unlistedSeo.robots, 'noindex, nofollow, noarchive');

  // HTML head injection check
  const sampleHtml = '<html><head><title>Old</title><meta name="description" content="Old" /></head><body></body></html>';
  const injected = injectSeoIntoHtml(sampleHtml, formsSeo);
  assert.ok(injected.includes('https://forms.vz.gay/'));
  assert.ok(injected.includes('application/ld+json'));
});

test('OpenDocument (.odt, .ods, .odp, .odg, .odf), OneNote (.one.html, .mht), 3D (.stl, .ply), GIF89a, CSV formula sanitization, and templates gallery', async () => {
  const {
    markdownToOdtXml,
    markdownToRtf,
    sheetToOdsXml,
    presentationToOdpXml,
    svgToOdgXml,
    mathToOdfMathMl,
    diaryToOneNoteHtml,
    diaryToOneNoteMht,
    craftToAsciiStl,
    craftToPly,
    encodeAnimatedGif89a,
    sanitizeCsvCell,
  } = await import('./exportFormats');
  const { BUILT_IN_TEMPLATES, getTemplatesForDocType } = await import('../data/templatesGallery');

  // CSV Formula Injection prevention (CWE-1236)
  assert.equal(sanitizeCsvCell('=CMD()'), "'=CMD()");
  assert.equal(sanitizeCsvCell('+SUM(A1:A2)'), "'+SUM(A1:A2)");
  assert.equal(sanitizeCsvCell('@HYPERLINK()'), "'@HYPERLINK()");
  assert.equal(sanitizeCsvCell('Normal Text'), 'Normal Text');

  // OpenDocument exports
  const odt = markdownToOdtXml('Dokumen Uji', '# Judul\n\nParagraf isi.');
  assert.ok(odt.includes('office:document'));
  assert.ok(odt.includes('office:text'));

  const rtf = markdownToRtf('Dokumen Uji', '# Judul\n\nParagraf.');
  assert.ok(rtf.startsWith('{\\rtf1'));

  const ods = sheetToOdsXml('Tabel Uji', [
    ['Item', 'Biaya'],
    ['Server', '150000'],
  ]);
  assert.ok(ods.includes('office:spreadsheet'));
  assert.ok(ods.includes('table:table-cell'));

  const odp = presentationToOdpXml('Slide Uji', [{ title: 'Slide 1', markdown: '- Poin A' }]);
  assert.ok(odp.includes('office:presentation'));
  assert.ok(odp.includes('draw:page'));

  const odg = svgToOdgXml('Vektor Uji', '<svg viewBox="0 0 100 100"></svg>', 100, 100);
  assert.ok(odg.includes('office:drawing'));

  const odf = mathToOdfMathMl('Rumus Uji', [{ label: 'f1', expression: 'sin(x)', result: '0.5' }], 'sin(x)');
  assert.ok(odf.includes('<math xmlns="http://www.w3.org/1998/Math/MathML"'));

  // Microsoft OneNote exports for VZ Diary
  const diarySample = {
    notebookName: 'Jurnal Harian',
    entries: [
      {
        id: 'e1',
        date: '2026-11-26',
        title: 'Catatan Harian',
        mood: 'focused' as const,
        tags: ['produktif'],
        body: 'Menyelesaikan ekspor OneNote dan PDF.',
      },
    ],
  };
  const oneHtml = diaryToOneNoteHtml('Jurnal Harian', diarySample);
  assert.ok(oneHtml.includes('OneNote.File'));
  const oneMht = diaryToOneNoteMht('Jurnal Harian', diarySample);
  assert.ok(oneMht.includes('MIME-Version: 1.0'));
  assert.ok(oneMht.includes('multipart/related'));

  // 3D STL & PLY exports for VZ Craft
  const craftSample = {
    yaw: 35,
    pitch: 25,
    wireframe: false,
    primitives: [
      { id: 'c1', name: 'Cube', kind: 'box' as const, x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1, color: '#2563EB' },
    ],
  };
  const stl = craftToAsciiStl('CubeScene', craftSample);
  assert.ok(stl.startsWith('solid '));
  assert.ok(stl.includes('facet normal'));
  assert.ok(stl.trim().endsWith('endsolid CubeScene'));

  const ply = craftToPly('CubeScene', craftSample);
  assert.ok(ply.startsWith('ply\nformat ascii 1.0'));

  // Animated GIF89a encoder for VZ Motion
  const f1 = new Uint8ClampedArray(4 * 4 * 4).fill(255);
  const f2 = new Uint8ClampedArray(4 * 4 * 4).fill(128);
  const gifBytes = encodeAnimatedGif89a(4, 4, [f1, f2], 10);
  const headerStr = String.fromCharCode(...gifBytes.slice(0, 6));
  assert.equal(headerStr, 'GIF89a');
  assert.equal(gifBytes[gifBytes.length - 1], 0x3b);

  // Built-in Templates Gallery
  assert.ok(BUILT_IN_TEMPLATES.length >= 10);
  assert.ok(getTemplatesForDocType('docs').length >= 1);
  assert.ok(getTemplatesForDocType('design').length >= 1);
});

test('security & integrity: JSON-LD script-tag XSS escaping and canonical/OG/Twitter meta deduplication', async () => {
  const { escapeJsonForScriptTag, injectSeoIntoHtml } = await import('./seoManager');

  const escaped = escapeJsonForScriptTag({
    name: 'Attack </script><script>alert(1)</script> & Test',
  });
  assert.ok(!escaped.includes('</script>'), 'JSON-LD must never contain raw </script>');
  assert.ok(escaped.includes('\\u003c/script\\u003e'));
  assert.ok(escaped.includes('\\u0026'));

  const baseHtml = `<!doctype html>
<html>
<head>
  <title>Default</title>
  <meta name="description" content="Default" />
  <meta name="robots" content="index, follow" />
  <link rel="canonical" href="https://desk.vz.gay/" />
  <meta property="og:title" content="Default" />
  <meta property="og:description" content="Default" />
  <meta property="og:url" content="https://desk.vz.gay/" />
  <meta name="twitter:title" content="Default" />
  <meta name="twitter:description" content="Default" />
  <script id="vz-schema-jsonld" type="application/ld+json">{"old":true}</script>
</head>
<body></body>
</html>`;

  const injected = injectSeoIntoHtml(baseHtml, {
    title: 'Doc </script><script>alert(1)</script>',
    description: 'Desc </script>',
    canonicalUrl: 'https://view.vz.gay/safe-doc',
    siteName: 'VZ Desk',
    robots: 'index, follow',
    ogType: 'article',
    ogImage: 'https://desk.vz.gay/api/og/docs.svg',
    faviconUrl: 'https://desk.vz.gay/api/favicon/docs.svg',
    accentColor: '#2563EB',
    keywords: 'vz desk, docs',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: 'Doc </script><script>alert(1)</script>',
    },
  });

  // No duplicate canonical, og:url, twitter:title, twitter:description, or vz-schema-jsonld tags
  assert.equal((injected.match(/rel="canonical"/gi) || []).length, 1);
  assert.equal((injected.match(/property="og:url"/gi) || []).length, 1);
  assert.equal((injected.match(/name="twitter:title"/gi) || []).length, 1);
  assert.equal((injected.match(/name="twitter:description"/gi) || []).length, 1);
  assert.equal((injected.match(/id="vz-schema-jsonld"/gi) || []).length, 1);

  // Script tag breakout neutralized
  const jsonLdMatch = injected.match(/<script id="vz-schema-jsonld"[^>]*>([\s\S]*?)<\/script>/i);
  assert.ok(jsonLdMatch);
  assert.ok(!jsonLdMatch[1].includes('</script>'));
  assert.ok(!jsonLdMatch[1].includes('<script>'));
});

test('data integrity: Indonesian and US decimal parsing in sheetEngine and UTF-8 Base64 in exportFormats', async () => {
  const { parseSheetNumericValue, evaluateCellValue } = await import('./sheetEngine');
  const { utf8ToBase64, svgToOdgXml } = await import('./exportFormats');

  assert.equal(parseSheetNumericValue('1.000,50'), 1000.5);
  assert.equal(parseSheetNumericValue('1.250.000'), 1250000);
  assert.equal(parseSheetNumericValue('12,5'), 12.5);
  assert.equal(parseSheetNumericValue('1,000.50'), 1000.5);
  assert.equal(parseSheetNumericValue('1,250,000'), 1250000);
  assert.equal(parseSheetNumericValue('-2.500,75'), -2500.75);
  assert.equal(parseSheetNumericValue('Bukan Angka'), null);

  const cells = {
    A1: '1.000,50',
    A2: '2.500,25',
    A3: '=SUM(A1:A2)',
  };
  const evaluated = evaluateCellValue('A3', cells);
  assert.equal(evaluated.numeric, 3500.75);
  assert.equal(evaluated.error, null);

  const sampleUnicode = 'Halo VZ Desk — Catatan Harian & Rumus π ≈ 3,14 ✨';
  const encoded = utf8ToBase64(sampleUnicode);
  const decoded = Buffer.from(encoded, 'base64').toString('utf8');
  assert.equal(decoded, sampleUnicode);

  const odgUnicode = svgToOdgXml('Grafik π ✨', '<svg><text>Halo π ✨</text></svg>', 400, 300);
  assert.ok(odgUnicode.includes('office:binary-data'));
});

test('SVG export parity & safety for VZ Draw shapes and VZ Design layers', async () => {
  const { exportDrawToSvg, exportDesignToSvg } = await import('./quantEngine');

  const drawSvg = exportDrawToSvg({
    width: 800,
    height: 500,
    background: '#FFFFFF',
    shapes: [
      { id: 's1', kind: 'diamond', x: 50, y: 50, w: 100, h: 80, stroke: '#2563EB', fill: '#EFF6FF', strokeWidth: 2, opacity: 0.85, dash: 'dashed', rotation: 15, text: 'Decision' },
      { id: 's2', kind: 'arrow', x: 160, y: 90, w: 120, h: 0, stroke: '#0F172A', fill: 'none', strokeWidth: 2 },
      { id: 's3', kind: 'path', x: 10, y: 10, w: 40, h: 40, stroke: '#10B981', fill: 'none', strokeWidth: 3, points: [{ x: 10, y: 10 }, { x: 30, y: 40 }, { x: 50, y: 20 }] },
      { id: 's4', kind: 'star', x: 300, y: 60, w: 80, h: 80, stroke: '#F59E0B', fill: '#FEF3C7', strokeWidth: 2 },
    ],
  });
  assert.ok(drawSvg.includes('<polygon'));
  assert.ok(drawSvg.includes('<path d="M 10.0 10.0 L 30.0 40.0 L 50.0 20.0"'));
  assert.ok(drawSvg.includes('stroke-dasharray="8 5"'));
  assert.ok(drawSvg.includes('opacity="0.85"'));
  assert.ok(drawSvg.includes('rotate(15'));
  assert.ok(drawSvg.includes('vz-draw-arrow'));

  const designSvg = exportDesignToSvg({
    preset: '16:9',
    width: 800,
    height: 450,
    background: '#0F172A',
    layers: [
      { id: 'l1', name: 'Badge', kind: 'badge', x: 20, y: 20, w: 140, h: 36, fill: '#2563EB', text: 'BARU', textColor: '#FFFFFF', opacity: 1 },
      { id: 'l2', name: 'Safe Photo', kind: 'image', x: 100, y: 80, w: 200, h: 150, fill: '#1E293B', opacity: 1, imageUrl: 'data:image/png;base64,iVBORw0KGgo=', filters: { brightness: 110, contrast: 105, saturate: 100, grayscale: 0, sepia: 0, blur: 0, hueRotate: 0 } },
      { id: 'l3', name: 'Blocked SVG', kind: 'image', x: 350, y: 80, w: 100, h: 100, fill: '#1E293B', opacity: 1, imageUrl: 'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+' },
      { id: 'l4', name: 'Blocked UTF8 SVG', kind: 'image', x: 380, y: 80, w: 100, h: 100, fill: '#1E293B', opacity: 1, imageUrl: 'data:image/svg+xml;utf8,<svg onload=alert(1)></svg>' },
      { id: 'l5', name: 'Blocked JS', kind: 'image', x: 460, y: 80, w: 100, h: 100, fill: '#1E293B', opacity: 1, imageUrl: 'javascript:alert(1)' },
    ],
  });
  assert.ok(designSvg.includes('BARU'));
  assert.ok(designSvg.includes('data:image/png;base64,iVBORw0KGgo='));
  assert.ok(!designSvg.includes('data:image/svg+xml'), 'SVG data URIs must be blocked in exported Design SVG');
  assert.ok(!designSvg.includes('javascript:alert'), 'javascript: URLs must be blocked in exported Design SVG');
});

test('multi-browser & multi-OS compatibility: accurate video container matching, Firefox/Safari SVG rasterization, WebP fallback, safe storage, and legacy keys', async () => {
  const {
    prepareSvgXmlForRasterization,
    resolveActualCanvasFormat,
    safeStorageGet,
    safeStorageRemove,
    safeStorageSet,
    selectBestVideoRecordingConfig,
  } = await import('./browserCompat');
  const { normalizePrimaryKey } = await import('./shortcuts');

  // Chrome/Firefox/Linux that only supports WebM must NOT save WebM bytes with a .mp4 extension
  const chromeMp4Request = selectBestVideoRecordingConfig(
    'mp4',
    (m) => m.startsWith('video/webm')
  );
  assert.ok(chromeMp4Request);
  assert.equal(chromeMp4Request.extension, 'webm');
  assert.equal(chromeMp4Request.outputMime, 'video/webm');

  // Safari/Edge that supports native MP4/AVC1 keeps .mp4 container
  const safariMp4Request = selectBestVideoRecordingConfig(
    'mp4',
    (m) => m.startsWith('video/mp4')
  );
  assert.ok(safariMp4Request);
  assert.equal(safariMp4Request.extension, 'mp4');
  assert.equal(safariMp4Request.outputMime, 'video/mp4');

  // Browsers without MediaRecorder support return null (triggering GIF89a fallback)
  assert.equal(selectBestVideoRecordingConfig('mp4', () => false), null);

  // Firefox/Safari SVG canvas rasterization requires explicit xmlns and numeric width/height
  const normalizedSvg = prepareSvgXmlForRasterization(
    '<svg viewBox="0 0 800 500" width="100%" height="100%"><rect /></svg>',
    1600,
    1000
  );
  assert.ok(normalizedSvg.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(normalizedSvg.includes('width="1600"'));
  assert.ok(normalizedSvg.includes('height="1000"'));
  assert.ok(!normalizedSvg.includes('width="100%"'));

  // Safari WebP->PNG canvas fallback extension correction
  assert.deepEqual(
    resolveActualCanvasFormat('webp', 'data:image/png;base64,abc'),
    { ext: 'png', mime: 'image/png' }
  );
  assert.deepEqual(
    resolveActualCanvasFormat('webp', 'image/webp'),
    { ext: 'webp', mime: 'image/webp' }
  );

  // Safe storage works in non-DOM/restricted environments via session memory fallback
  safeStorageSet('vz_compat_test', 'ok');
  assert.equal(safeStorageGet('vz_compat_test'), 'ok');
  safeStorageRemove('vz_compat_test');
  assert.equal(safeStorageGet('vz_compat_test'), null);

  // Legacy Firefox/Edge keyboard key names normalize consistently
  assert.equal(normalizePrimaryKey('Spacebar'), 'Space');
  assert.equal(normalizePrimaryKey('Esc'), 'Escape');
  assert.equal(normalizePrimaryKey('Up'), 'ArrowUp');
  assert.equal(normalizePrimaryKey('Down'), 'ArrowDown');
  assert.equal(normalizePrimaryKey('Left'), 'ArrowLeft');
  assert.equal(normalizePrimaryKey('Right'), 'ArrowRight');
});

test('round-2 security hardening: public URL allowlist and OneNote MHT header injection protection', async () => {
  const { isPublicHttpTargetUrl } = await import('./hybridRouter');
  const { diaryToOneNoteMht } = await import('./exportFormats');

  assert.equal(isPublicHttpTargetUrl('https://forms.vz.gay/s/tok_abc123'), true);
  assert.equal(isPublicHttpTargetUrl('https://view.vz.gay/riset-2026'), true);
  assert.equal(isPublicHttpTargetUrl('http://127.0.0.1:3000/admin'), false);
  assert.equal(isPublicHttpTargetUrl('http://localhost:8080/'), false);
  assert.equal(isPublicHttpTargetUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isPublicHttpTargetUrl('http://10.0.0.5/internal'), false);
  assert.equal(isPublicHttpTargetUrl('http://192.168.1.1/router'), false);
  assert.equal(isPublicHttpTargetUrl('http://172.16.0.2/'), false);
  assert.equal(isPublicHttpTargetUrl('http://[::1]/'), false);
  assert.equal(isPublicHttpTargetUrl('https://user:pass@desk.vz.gay/'), false);
  assert.equal(isPublicHttpTargetUrl('javascript:alert(1)'), false);

  const mht = diaryToOneNoteMht('Judul\r\nX-Injected: evil', {
    notebookName: 'Buku',
    entries: [],
  });
  const headerSection = mht.split('\r\n\r\n')[0] || '';
  const subjectLine = headerSection.split('\r\n').find((line) => line.startsWith('Subject: '));
  assert.equal(subjectLine, 'Subject: Judul X-Injected: evil');
  assert.ok(!headerSection.includes('\r\nX-Injected:'), 'CR/LF must not inject new MIME headers');
});

test('round-3 security hardening: strict design image href validation and PBKDF2 iteration bounds', async () => {
  const { isSafeDesignImageHref, isSafeSvgImageHref } = await import('./quantEngine');
  const { decryptFromVzVault } = await import('./vaultCrypto');

  assert.equal(isSafeSvgImageHref('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeSvgImageHref('https://files.vz.gay/banner.webp'), true);
  assert.equal(isSafeSvgImageHref('javascript:alert(1)'), false);
  assert.equal(isSafeSvgImageHref('data:image/svg+xml;utf8,<svg onload=alert(1)></svg>'), false);
  assert.equal(isSafeDesignImageHref('data:image/svg+xml;utf8,<svg onload=alert(1)></svg>'), false);
  assert.equal(isSafeDesignImageHref('data:text/html;base64,PHNjcmlwdD4='), false);
  assert.equal(isSafeDesignImageHref('http://insecure.example.com/a.png'), false);

  const maliciousEnc = JSON.stringify({
    format: 'vz-desk-enc-v1',
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: 999_999_999,
    salt: 'AAAAAAAAAAAAAAAAAAAAAA==',
    iv: 'AAAAAAAAAAAAAAAA',
    ciphertext: 'AAAA',
    meta: { title: 'Test', docType: 'docs', encryptedAt: new Date().toISOString() },
  });
  await assert.rejects(
    () => decryptFromVzVault(maliciousEnc, 'secret1234'),
    /batas aman/
  );
});

test('all 17 apps template gallery coverage, Smart .md lock, VZ Cite & Mendeley (.bib/.ris), Office/LibreOffice auto-converter, R2 next-gen compression, and per-file/per-user storage meter', async () => {
  const { ALL_DESK_DOC_TYPES } = await import('../types/desk');
  const { BUILT_IN_TEMPLATES, getTemplatesForDocType } = await import('../data/templatesGallery');
  const {
    STARTER_MENDELEY_CITE_LIBRARY,
    analyzeDocComplexityForMdLock,
    applyMailMergeToMarkdown,
    citationsToBibtex,
    citationsToRis,
    createDefaultDocRichSettings,
    formatBibliographyBlock,
    formatInTextCitation,
    paginateDocumentMarkdown,
    parseBibtexToCitations,
    parseRisToCitations,
  } = await import('./citationEngine');
  const {
    parseDelimitedToSheetData,
    parseOdsXmlToSheetData,
    parseOdtXmlToMarkdown,
    parseWordDocxXmlToMarkdown,
  } = await import('./officeConverter');
  const {
    computeDocumentByteSize,
    computeUserStorageSummary,
    formatStorageBytes,
  } = await import('./storageMeter');
  const {
    MAX_RAW_MEDIA_UPLOAD_BYTES,
    encodeCanvasWithNextGenFallback,
    validateMediaUploadFile,
  } = await import('./mediaCompressor');

  // 1. All 17 apps have built-in templates in templatesGallery (35+ templates total)
  assert.ok(BUILT_IN_TEMPLATES.length >= 35, `Expected >= 35 templates, got ${BUILT_IN_TEMPLATES.length}`);
  for (const docType of ALL_DESK_DOC_TYPES) {
    const appTemplates = getTemplatesForDocType(docType);
    assert.ok(
      appTemplates.length >= 1,
      `Every one of the 17 VZ Desk apps must have templates in Galeri Template (missing: ${docType})`
    );
  }

  // 2. VZ Cite (cite.vz.gay) & Mendeley Reference Manager (.bib / .ris / APA / IEEE)
  const sampleCite = STARTER_MENDELEY_CITE_LIBRARY[0];
  assert.ok(formatInTextCitation(sampleCite, 'apa', 1).includes(sampleCite.year));
  assert.equal(formatInTextCitation(sampleCite, 'ieee', 3), '[3]');
  const bibBlock = formatBibliographyBlock([sampleCite], 'apa', 'id');
  assert.ok(bibBlock.includes('## Daftar Pustaka'));
  assert.ok(bibBlock.includes(sampleCite.title));

  const exportedBib = citationsToBibtex([sampleCite]);
  const parsedBib = parseBibtexToCitations(exportedBib);
  assert.equal(parsedBib.length, 1);
  assert.equal(parsedBib[0].year, sampleCite.year);

  const exportedRis = citationsToRis([sampleCite]);
  const parsedRis = parseRisToCitations(exportedRis);
  assert.equal(parsedRis.length, 1);
  assert.equal(parsedRis[0].title, sampleCite.title);

  // 3. Smart .md Lock when complex features (Cover Page, Page Numbers, Citations, Mail Merge, Media) are active
  const baseSettings = createDefaultDocRichSettings();
  const pagelessSettings = {
    ...baseSettings,
    pageLayout: {
      ...baseSettings.pageLayout,
      pageNumberPosition: 'none' as const,
    },
  };
  const simpleDoc: DeskDocument = {
    id: 'doc-simple',
    title: 'Catatan Sederhana',
    type: 'docs',
    folder: 'Umum',
    starred: false,
    version: 1,
    ownerName: 'Nabhan',
    ownerEmail: 'me@nabhanrp.ru',
    createdAt: '2026-11-26T00:00:00.000Z',
    updatedAt: 'Baru saja',
    docContent: '# Halo Dunia\n\nParagraf biasa.',
    docSettings: pagelessSettings,
    sharing: {
      visibility: 'private',
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken: 'tok_1',
      unlistedCanEdit: false,
    },
  };

  const simpleLock = analyzeDocComplexityForMdLock(simpleDoc, 'id');
  assert.equal(simpleLock.locked, false);

  const complexDoc: DeskDocument = {
    ...simpleDoc,
    docSettings: {
      ...baseSettings,
      pageLayout: {
        ...baseSettings.pageLayout,
        pageNumberPosition: 'bottom-right',
      },
      coverPage: {
        ...baseSettings.coverPage,
        enabled: true,
        title: 'Skripsi Sarjana',
      },
      citations: {
        style: 'apa',
        autoAppendBibliography: true,
        items: [sampleCite],
      },
    },
  };
  const complexLock = analyzeDocComplexityForMdLock(complexDoc, 'id');
  assert.equal(complexLock.locked, true);
  assert.ok(complexLock.reasons.length >= 3);
  assert.ok(complexLock.recommendedFormats.includes('.odt'));
  assert.ok(complexLock.recommendedFormats.includes('PDF'));

  // Mail merge & page break pagination
  const mergedText = applyMailMergeToMarkdown('Yth. {{nama}} dari {{organisasi}} ({{email}})', {
    name: 'Dr. Rina',
    org: 'Universitas Indonesia',
    email: 'rina@ui.ac.id',
    date: '2026-11-26',
  });
  assert.equal(mergedText, 'Yth. Dr. Rina dari Universitas Indonesia (rina@ui.ac.id)');

  const pages = paginateDocumentMarkdown('Halaman 1\n\n<!-- pagebreak -->\n\nHalaman 2');
  assert.equal(pages.length, 2);

  // 4. Office & LibreOffice Auto-Converter (.docx XML, .odt XML, .ods XML, .csv/.tsv)
  const odtMd = parseOdtXmlToMarkdown(
    '<office:document-content><office:body><office:text><text:h text:outline-level="1">Judul ODT</text:h><text:p>Isi paragraf LibreOffice Writer.</text:p></office:text></office:body></office:document-content>'
  );
  assert.ok(odtMd.includes('# Judul ODT'));
  assert.ok(odtMd.includes('Isi paragraf LibreOffice Writer.'));

  const docxMd = parseWordDocxXmlToMarkdown(
    '<w:document><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Judul Word DOCX</w:t></w:r></w:p><w:p><w:r><w:t>Paragraf MS Word.</w:t></w:r></w:p></w:body></w:document>'
  );
  assert.ok(docxMd.includes('# Judul Word DOCX'));
  assert.ok(docxMd.includes('Paragraf MS Word.'));

  const odsSheet = parseOdsXmlToSheetData(
    '<office:document-content><table:table><table:table-row><table:table-cell><text:p>Produk</text:p></table:table-cell><table:table-cell><text:p>15000</text:p></table:table-cell></table:table-row></table:table></office:document-content>'
  );
  assert.equal(odsSheet.cells.A1, 'Produk');
  assert.equal(odsSheet.cells.B1, '15000');

  const csvSheet = parseDelimitedToSheetData('Komponen,Biaya\nCloudflare R2,250000', ',');
  assert.equal(csvSheet.cells.A1, 'Komponen');
  assert.equal(csvSheet.cells.B2, '250000');

  // 5. Media Upload Guard & Next-Gen Compression (JPEG XL / AVIF / WebP fallback)
  const svgAttackCheck = validateMediaUploadFile({
    name: 'exploit.svg',
    size: 1024,
    type: 'image/svg+xml',
  });
  assert.equal(svgAttackCheck.valid, false);

  const oversizedCheck = validateMediaUploadFile({
    name: 'huge.png',
    size: MAX_RAW_MEDIA_UPLOAD_BYTES + 100,
    type: 'image/png',
  });
  assert.equal(oversizedCheck.valid, false);

  const validJxlCheck = validateMediaUploadFile({
    name: 'photo.jxl',
    size: 240_000,
    type: 'image/jxl',
  });
  assert.equal(validJxlCheck.valid, true);

  // JXL request gracefully cascades to AVIF or WebP when browser lacks native image/jxl encoder
  const encodedNextGen = encodeCanvasWithNextGenFallback(
    {
      toDataURL: (mime: string) => {
        if (mime === 'image/jxl') return 'data:image/png;base64,fallback';
        if (mime === 'image/avif') return 'data:image/avif;base64,AAAAIGZ0eXBhdmlm';
        return 'data:image/webp;base64,UklGRg==';
      },
    },
    'jxl',
    0.8
  );
  assert.equal(encodedNextGen.format, 'avif');
  assert.equal(encodedNextGen.mime, 'image/avif');
  assert.equal(encodedNextGen.fallbackUsed, true);

  // 6. Per-File & Per-User Storage Usage Meter
  const fileBytes = computeDocumentByteSize(simpleDoc);
  assert.ok(fileBytes > 50);
  assert.ok(formatStorageBytes(fileBytes).includes('B'));

  const summary = computeUserStorageSummary(
    [
      simpleDoc,
      {
        ...simpleDoc,
        id: 'doc-other',
        ownerEmail: 'colleague@vz.gay',
        ownerName: 'Colleague',
      },
    ],
    {
      sub: 'auth0|1',
      email: 'me@nabhanrp.ru',
    }
  );
  assert.equal(summary.userOwnedFileCount, 1);
  assert.equal(summary.workspaceFileCount, 2);
  assert.ok(summary.userOwnedBytes > 0);
  assert.ok(summary.workspaceTotalBytes > summary.userOwnedBytes);
});

