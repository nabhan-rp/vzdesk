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
