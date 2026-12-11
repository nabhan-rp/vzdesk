import type {
  AbuseReportCategory,
  AbuseReportPayload,
  DeskDocType,
  DeskDocument,
  HostContext,
  LegalTab,
  SharePolicy,
  ShareRole,
} from '../types/desk';

export const DESK_HUB_HOST = 'desk.vz.gay';
export const UGC_CANONICAL_HOST = 'view.vz.gay';
export const UGC_ALIAS_HOST = 'pub.vz.gay';
export const CITE_SUBDOMAIN_HOST = 'cite.vz.gay';
export const DATA_SUBDOMAIN_HOST = 'data.vz.gay';
export const ANF_SUBDOMAIN_HOST = 'anf.vz.gay';

export const APP_SUBDOMAIN_MAP: Record<DeskDocType, string> = {
  docs: 'docs.vz.gay',
  sheets: 'sheets.vz.gay',
  presentations: 'presentations.vz.gay',
  forms: 'forms.vz.gay',
  diary: 'diary.vz.gay',
  press: 'press.vz.gay',
  flowcharts: 'flowcharts.vz.gay',
  draw: 'draw.vz.gay',
  craft: 'craft.vz.gay',
  design: 'design.vz.gay',
  motion: 'motion.vz.gay',
  math: 'math.vz.gay',
  ekonometrics: 'ekonometrics.vz.gay',
  metrics: 'metrics.vz.gay',
  chat: 'chat.vz.gay',
  groups: 'groups.vz.gay',
  contacts: 'contacts.vz.gay',
};

const SUBDOMAIN_TO_APP: Record<string, DeskDocType> = Object.fromEntries(
  Object.entries(APP_SUBDOMAIN_MAP).map(([docType, host]) => [host.toLowerCase(), docType as DeskDocType])
) as Record<string, DeskDocType>;

// Short subdomain aliases (e.g. slides.vz.gay -> presentations, flow.vz.gay -> flowcharts)
const SUBDOMAIN_ALIASES: Record<string, DeskDocType> = {
  'slides.vz.gay': 'presentations',
  'flow.vz.gay': 'flowcharts',
  'eco.vz.gay': 'ekonometrics',
};

export const ALL_DESK_DOC_TYPES = Object.keys(APP_SUBDOMAIN_MAP) as DeskDocType[];

export function isValidDocType(value: string): value is DeskDocType {
  return value in APP_SUBDOMAIN_MAP;
}

export function getAppSubdomainHost(docType: DeskDocType): string {
  return APP_SUBDOMAIN_MAP[docType] || DESK_HUB_HOST;
}

/**
 * Generates an unlisted secret share link (/s/<token>) scoped to the document's dedicated
 * application subdomain (e.g. https://forms.vz.gay/s/tok_... for VZ Forms,
 * https://docs.vz.gay/s/tok_... for VZ Docs) rather than the editing hub desk.vz.gay.
 */
export function buildUnlistedShareUrl(docType: DeskDocType, unlistedToken: string): string {
  const host = getAppSubdomainHost(docType);
  return `https://${host}/s/${encodeURIComponent(unlistedToken.trim())}`;
}

export function sanitizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function normalizeSsoEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailFormat(email: string): boolean {
  const normalized = normalizeSsoEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized) && normalized.length <= 160;
}

export function createDefaultSharePolicy(tokenSeed: string): SharePolicy {
  return {
    visibility: 'private',
    allowedEmails: [],
    allowedGroupIds: [],
    unlistedToken: tokenSeed,
    unlistedCanEdit: false,
  };
}

const VALID_VZ_HOSTNAME_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+vz\.gay$/;

export interface HeaderGetterLike {
  get(name: string): string | null;
}

/**
 * Resolve the effective request hostname.
 * Trusts X-Original-Host / X-Forwarded-Host ONLY when forwarded by `vz-wildcard-proxy`
 * and strictly restricted to valid `*.vz.gay` hostnames to prevent host header spoofing.
 */
export function resolveEffectiveRequestHostname(
  urlHostname: string,
  headers?: HeaderGetterLike | null
): string {
  const fallback = (urlHostname || DESK_HUB_HOST).trim().toLowerCase().split(':')[0];
  if (!headers) return fallback;

  const proxyOrigin = (headers.get('x-proxy-origin') || '').trim().toLowerCase();
  if (proxyOrigin !== 'vz-wildcard-proxy') {
    return fallback;
  }

  const forwardedRaw =
    headers.get('x-original-host') || headers.get('x-forwarded-host') || '';
  const candidate = forwardedRaw.split(',')[0].trim().toLowerCase().split(':')[0];

  if (candidate && (candidate === 'vz.gay' || VALID_VZ_HOSTNAME_PATTERN.test(candidate))) {
    return candidate;
  }

  return fallback;
}

export function resolveHostContext(
  rawHostname: string,
  rawPathname: string,
  rawSearch = ''
): HostContext {
  const params = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch);
  const simulatedHostParam = params.get('host')?.trim().toLowerCase() || '';
  const hostname = (simulatedHostParam || rawHostname || DESK_HUB_HOST).toLowerCase().split(':')[0];
  const pathname = rawPathname || '/';

  // 1. Dedicated unlisted share path: /s/<token> on per-app subdomain (e.g. forms.vz.gay/s/tok_...) or hub
  const unlistedMatch = pathname.match(/^\/s\/([a-zA-Z0-9_-]{6,96})\/?$/);
  if (unlistedMatch) {
    const matchedApp = SUBDOMAIN_TO_APP[hostname] || SUBDOMAIN_ALIASES[hostname];
    const canonicalHost = matchedApp ? APP_SUBDOMAIN_MAP[matchedApp] : DESK_HUB_HOST;
    return {
      mode: 'unlisted',
      hostname: matchedApp ? canonicalHost : hostname,
      appType: matchedApp,
      shareToken: unlistedMatch[1],
      isAliasHost: hostname in SUBDOMAIN_ALIASES,
      canonicalHost,
      simulatedHost: simulatedHostParam || undefined,
    };
  }

  // 2. Local preview path for UGC public publishing: /u/<slug> or ?ugc=<slug>
  const ugcPathMatch = pathname.match(/^\/u\/([a-zA-Z0-9-]{2,80})\/?$/);
  const ugcQuerySlug = params.get('ugc')?.trim().toLowerCase() || '';
  if (ugcPathMatch || ugcQuerySlug) {
    const isAlias = hostname === UGC_ALIAS_HOST;
    return {
      mode: 'ugc',
      hostname: isAlias ? UGC_ALIAS_HOST : UGC_CANONICAL_HOST,
      slug: sanitizeSlug(ugcPathMatch ? ugcPathMatch[1] : ugcQuerySlug),
      isAliasHost: isAlias,
      canonicalHost: UGC_CANONICAL_HOST,
      simulatedHost: simulatedHostParam || undefined,
    };
  }

  // 3. Production UGC hosts: view.vz.gay (canonical) or pub.vz.gay (addon alias)
  if (hostname === UGC_CANONICAL_HOST || hostname === UGC_ALIAS_HOST) {
    const cleanPath = pathname.replace(/^\/+|\/+$/g, '');
    const slug = cleanPath && cleanPath !== 'index.html' ? sanitizeSlug(cleanPath.split('/')[0]) : undefined;
    return {
      mode: 'ugc',
      hostname,
      slug,
      isAliasHost: hostname === UGC_ALIAS_HOST,
      canonicalHost: UGC_CANONICAL_HOST,
      simulatedHost: simulatedHostParam || undefined,
    };
  }

  // 3b. Dedicated VZ Cite Reference Manager subdomain: cite.vz.gay (or /cite path)
  if (hostname === CITE_SUBDOMAIN_HOST || hostname === 'ref.vz.gay') {
    return {
      mode: 'cite',
      hostname: CITE_SUBDOMAIN_HOST,
      isAliasHost: hostname === 'ref.vz.gay',
      canonicalHost: CITE_SUBDOMAIN_HOST,
      simulatedHost: simulatedHostParam || undefined,
    };
  }

  // 3c. Dedicated VZ Data Advanced File Manager subdomain: data.vz.gay (alias drive.vz.gay)
  if (hostname === DATA_SUBDOMAIN_HOST || hostname === 'drive.vz.gay') {
    return {
      mode: 'data',
      hostname: DATA_SUBDOMAIN_HOST,
      isAliasHost: hostname === 'drive.vz.gay',
      canonicalHost: DATA_SUBDOMAIN_HOST,
      simulatedHost: simulatedHostParam || undefined,
    };
  }

  // 3d. Dedicated Internal VZ Desk .anf Vault subdomain: anf.vz.gay
  //     Distinct from external vault.vz.gay (outside VZ Desk ecosystem)
  if (hostname === ANF_SUBDOMAIN_HOST) {
    return {
      mode: 'anf',
      hostname: ANF_SUBDOMAIN_HOST,
      isAliasHost: false,
      canonicalHost: ANF_SUBDOMAIN_HOST,
      simulatedHost: simulatedHostParam || undefined,
    };
  }

  // 4. Dedicated 17 App Subdomains (e.g. docs.vz.gay, sheets.vz.gay, craft.vz.gay)
  const matchedApp = SUBDOMAIN_TO_APP[hostname] || SUBDOMAIN_ALIASES[hostname];
  if (matchedApp) {
    return {
      mode: 'app',
      hostname,
      appType: matchedApp,
      isAliasHost: hostname in SUBDOMAIN_ALIASES,
      canonicalHost: APP_SUBDOMAIN_MAP[matchedApp],
      simulatedHost: simulatedHostParam || undefined,
    };
  }

  // 5. Query param shortcut ?app=<docType> on desk.vz.gay
  const appParam = params.get('app')?.trim().toLowerCase() || '';
  if (isValidDocType(appParam)) {
    return {
      mode: 'app',
      hostname: APP_SUBDOMAIN_MAP[appParam],
      appType: appParam,
      isAliasHost: false,
      canonicalHost: APP_SUBDOMAIN_MAP[appParam],
      simulatedHost: APP_SUBDOMAIN_MAP[appParam],
    };
  }

  // 6. Default unified hub: desk.vz.gay
  return {
    mode: 'hub',
    hostname: hostname === 'localhost' || hostname === '127.0.0.1' ? DESK_HUB_HOST : hostname,
    isAliasHost: false,
    canonicalHost: DESK_HUB_HOST,
    simulatedHost: simulatedHostParam || undefined,
  };
}

export interface AccessEvaluation {
  allowed: boolean;
  role: 'owner' | ShareRole | 'none';
  reason:
    | 'owner'
    | 'sso_email_grant'
    | 'group_grant'
    | 'unlisted_token'
    | 'published_ugc'
    | 'denied';
  robotsHeader: 'noindex, nofollow, noarchive' | 'index, follow';
}

export function evaluateDocumentAccess(
  doc: DeskDocument,
  caller: {
    sub?: string;
    legacyAuth0Sub?: string;
    email?: string;
    vzMail?: string;
    shareToken?: string;
    viaUgcSlug?: string;
    groupMemberEmails?: Record<string, string[]>;
  }
): AccessEvaluation {
  const sharing = doc.sharing;
  const callerEmails = new Set<string>();
  if (caller.email) {
    const clean = normalizeSsoEmail(caller.email);
    if (clean) callerEmails.add(clean);
  }
  if (caller.vzMail) {
    const cleanVz = normalizeSsoEmail(caller.vzMail);
    if (cleanVz) callerEmails.add(cleanVz);
  }
  const callerSubs = new Set<string>();
  if (caller.sub && caller.sub.trim()) callerSubs.add(caller.sub.trim());
  if (caller.legacyAuth0Sub && caller.legacyAuth0Sub.trim()) {
    callerSubs.add(caller.legacyAuth0Sub.trim());
  }

  const ownerEmail = normalizeSsoEmail(doc.ownerEmail || '');
  const ownerSub = (doc.ownerSub || '').trim();

  // 1. Dual-Identity Owner match:
  //    owner_sub IN (vzSub, legacyAuth0Sub) OR lower(owner_email) IN (primaryEmail, vzMail)
  if (
    (ownerSub && callerSubs.has(ownerSub)) ||
    (ownerEmail && callerEmails.has(ownerEmail))
  ) {
    return {
      allowed: true,
      role: 'owner',
      reason: 'owner',
      robotsHeader:
        sharing.visibility === 'published' ? 'index, follow' : 'noindex, nofollow, noarchive',
    };
  }

  // 2. Published UGC public access (indexable on view.vz.gay / pub.vz.gay)
  if (
    sharing.visibility === 'published' &&
    sharing.publish &&
    (!caller.viaUgcSlug || sanitizeSlug(caller.viaUgcSlug) === sanitizeSlug(sharing.publish.slug))
  ) {
    return {
      allowed: true,
      role: 'viewer',
      reason: 'published_ugc',
      robotsHeader: 'index, follow',
    };
  }

  // 3. Unlisted secret share link (strictly NO-INDEX)
  if (
    sharing.visibility === 'unlisted' &&
    caller.shareToken &&
    sharing.unlistedToken &&
    caller.shareToken === sharing.unlistedToken
  ) {
    return {
      allowed: true,
      role: sharing.unlistedCanEdit ? 'editor' : 'viewer',
      reason: 'unlisted_token',
      robotsHeader: 'noindex, nofollow, noarchive',
    };
  }

  // 4. Restricted to specific verified account emails (matches primaryEmail or verified vzMail)
  if (sharing.visibility === 'restricted' && callerEmails.size > 0) {
    const directGrant = sharing.allowedEmails.find((g) =>
      callerEmails.has(normalizeSsoEmail(g.email))
    );
    if (directGrant) {
      return {
        allowed: true,
        role: directGrant.role,
        reason: 'sso_email_grant',
        robotsHeader: 'noindex, nofollow, noarchive',
      };
    }

    if (caller.groupMemberEmails && sharing.allowedGroupIds.length > 0) {
      for (const gid of sharing.allowedGroupIds) {
        const members = caller.groupMemberEmails[gid] || [];
        if (members.some((m) => callerEmails.has(normalizeSsoEmail(m)))) {
          return {
            allowed: true,
            role: 'viewer',
            reason: 'group_grant',
            robotsHeader: 'noindex, nofollow, noarchive',
          };
        }
      }
    }
  }

  return {
    allowed: false,
    role: 'none',
    reason: 'denied',
    robotsHeader: 'noindex, nofollow, noarchive',
  };
}

export interface UgcSeoMeta {
  title: string;
  description: string;
  canonicalUrl: string;
  aliasUrl: string;
  robots: 'index, follow' | 'noindex, nofollow, noarchive';
  jsonLd: Record<string, unknown>;
}

function schemaTypeForDocType(docType: DeskDocType): string {
  switch (docType) {
    case 'docs':
    case 'diary':
    case 'press':
      return 'Article';
    case 'sheets':
    case 'ekonometrics':
    case 'metrics':
      return 'Dataset';
    case 'presentations':
      return 'PresentationDigitalDocument';
    case 'flowcharts':
    case 'draw':
    case 'design':
      return 'VisualArtwork';
    case 'craft':
      return '3DModel';
    case 'motion':
      return 'VideoObject';
    case 'forms':
      return 'WebPage';
    default:
      return 'CreativeWork';
  }
}

export function buildUgcSeoMeta(doc: DeskDocument): UgcSeoMeta {
  const pub = doc.sharing.publish;
  const slug = sanitizeSlug(pub?.slug || doc.id);
  const canonicalUrl = `https://${UGC_CANONICAL_HOST}/${slug}`;
  const aliasUrl = `https://${UGC_ALIAS_HOST}/${slug}`;
  const title = (pub?.seoTitle || doc.title).trim().slice(0, 90);
  const description = (
    pub?.seoDescription ||
    `Publikasi ${doc.type.toUpperCase()} di ${UGC_CANONICAL_HOST} oleh ${doc.ownerName} melalui ekosistem VZ Desk.`
  )
    .trim()
    .slice(0, 180);

  const isPublished = doc.sharing.visibility === 'published';

  return {
    title: `${title} — VZ View`,
    description,
    canonicalUrl,
    aliasUrl,
    robots: isPublished ? 'index, follow' : 'noindex, nofollow, noarchive',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': schemaTypeForDocType(doc.type),
      headline: title,
      name: title,
      description,
      url: canonicalUrl,
      sameAs: [aliasUrl],
      datePublished: pub?.publishedAt || doc.createdAt,
      dateModified: doc.updatedAt,
      author: {
        '@type': 'Person',
        name: doc.ownerName,
      },
      publisher: {
        '@type': 'Organization',
        name: 'VZ Desk (vz.gay)',
        url: `https://${UGC_CANONICAL_HOST}`,
      },
      isAccessibleForFree: true,
    },
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildSitemapXml(docs: DeskDocument[]): string {
  const published = docs.filter((d) => d.sharing.visibility === 'published' && d.sharing.publish?.slug);
  const appSubdomainUrls = Object.values(APP_SUBDOMAIN_MAP).map(
    (domain) =>
      `  <url>\n    <loc>https://${escapeXml(domain)}/</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.88</priority>\n  </url>`
  );
  const hubPublicPaths = [
    { path: '/changelog', freq: 'weekly', priority: '0.75' },
    { path: '/legal/terms', freq: 'monthly', priority: '0.65' },
    { path: '/legal/privacy', freq: 'monthly', priority: '0.65' },
    { path: '/legal/storage', freq: 'monthly', priority: '0.60' },
    { path: '/llms.txt', freq: 'weekly', priority: '0.80' },
    { path: '/llms-full.txt', freq: 'weekly', priority: '0.80' },
  ].map(
    (item) =>
      `  <url>\n    <loc>https://${DESK_HUB_HOST}${item.path}</loc>\n    <changefreq>${item.freq}</changefreq>\n    <priority>${item.priority}</priority>\n  </url>`
  );
  const urls = [
    `  <url>\n    <loc>https://${DESK_HUB_HOST}/</loc>\n    <changefreq>daily</changefreq>\n    <priority>1.0</priority>\n  </url>`,
    `  <url>\n    <loc>https://${DATA_SUBDOMAIN_HOST}/</loc>\n    <changefreq>daily</changefreq>\n    <priority>0.95</priority>\n  </url>`,
    `  <url>\n    <loc>https://${CITE_SUBDOMAIN_HOST}/</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.95</priority>\n  </url>`,
    `  <url>\n    <loc>https://${ANF_SUBDOMAIN_HOST}/</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.92</priority>\n  </url>`,
    `  <url>\n    <loc>https://${UGC_CANONICAL_HOST}/</loc>\n    <changefreq>daily</changefreq>\n    <priority>0.95</priority>\n  </url>`,
    ...appSubdomainUrls,
    ...hubPublicPaths,
    ...published.map((d) => {
      const slug = sanitizeSlug(d.sharing.publish!.slug);
      const lastmod = d.updatedAt.slice(0, 10);
      return `  <url>\n    <loc>https://${UGC_CANONICAL_HOST}/${escapeXml(slug)}</loc>\n    <lastmod>${escapeXml(lastmod)}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.82</priority>\n  </url>`;
    }),
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`;
}

export type SpecialRouteMatch =
  | { view: 'legal'; legalTab: LegalTab }
  | { view: 'changelog' }
  | { view: 'vault' }
  | { view: 'cite' }
  | { view: 'data' }
  | { view: 'moderation' }
  | null;

const VALID_LEGAL_TABS = new Set<LegalTab>(['terms', 'privacy', 'storage', 'abuse']);

export function parseLegalOrChangelogPath(rawPathname: string): SpecialRouteMatch {
  const clean = (rawPathname || '/').trim().toLowerCase().replace(/\/+$/, '') || '/';
  if (clean === '/vault' || clean === '/anf') {
    return { view: 'vault' };
  }
  if (clean === '/cite' || clean === '/references') {
    return { view: 'cite' };
  }
  if (clean === '/data' || clean === '/drive') {
    return { view: 'data' };
  }
  if (clean === '/moderation' || clean === '/abuse-inbox') {
    return { view: 'moderation' };
  }
  if (clean === '/changelog' || clean === '/releases') {
    return { view: 'changelog' };
  }
  if (clean === '/legal' || clean === '/terms') {
    return { view: 'legal', legalTab: 'terms' };
  }
  if (clean === '/privacy') {
    return { view: 'legal', legalTab: 'privacy' };
  }
  if (clean === '/storage') {
    return { view: 'legal', legalTab: 'storage' };
  }
  if (clean === '/abuse') {
    return { view: 'legal', legalTab: 'abuse' };
  }
  if (clean.startsWith('/legal/')) {
    const seg = clean.slice('/legal/'.length).split('/')[0] as LegalTab;
    return {
      view: 'legal',
      legalTab: VALID_LEGAL_TABS.has(seg) ? seg : 'terms',
    };
  }
  return null;
}

export function buildLegalOrChangelogPath(
  view: 'legal' | 'changelog' | 'vault' | 'cite' | 'data' | 'moderation',
  legalTab: LegalTab = 'terms'
): string {
  if (view === 'vault') return '/vault';
  if (view === 'cite') return '/cite';
  if (view === 'data') return '/data';
  if (view === 'moderation') return '/moderation';
  if (view === 'changelog') return '/changelog';
  return `/legal/${VALID_LEGAL_TABS.has(legalTab) ? legalTab : 'terms'}`;
}

const VALID_ABUSE_CATEGORIES = new Set<AbuseReportCategory>([
  'gay_rights',
  'li_phishing_spam',
  'dmca_copyright',
  'uu_pdp_privacy',
  'other',
]);

export function escalationEmailForCategory(category: AbuseReportCategory): string {
  if (category === 'gay_rights' || category === 'li_phishing_spam') return 'abuse@imy.li';
  if (category === 'uu_pdp_privacy') return 'privacy@vz.gay';
  return 'legal@vz.gay';
}

export function validateAbuseReportPayload(
  raw: unknown
): { ok: true; data: AbuseReportPayload } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Payload laporan tidak valid.' };
  }
  const body = raw as Record<string, unknown>;
  const category = typeof body.category === 'string' ? (body.category.trim() as AbuseReportCategory) : null;
  if (!category || !VALID_ABUSE_CATEGORIES.has(category)) {
    return { ok: false, error: 'Kategori laporan tidak dikenali.' };
  }

  const reporterEmail = typeof body.reporterEmail === 'string' ? normalizeSsoEmail(body.reporterEmail) : '';
  if (!reporterEmail || !isValidEmailFormat(reporterEmail)) {
    return { ok: false, error: 'Alamat email pelapor wajib diisi dengan format valid.' };
  }

  const details = typeof body.details === 'string' ? body.details.trim() : '';
  if (details.length < 15 || details.length > 2000) {
    return { ok: false, error: 'Uraian laporan harus antara 15 hingga 2000 karakter.' };
  }

  const VALID_TARGET_TYPES = new Set([
    'document',
    'chat_message',
    'public_comment',
    'user',
    'general',
  ]);
  const rawTargetType = typeof body.targetType === 'string' ? body.targetType.trim() : '';
  const targetType = VALID_TARGET_TYPES.has(rawTargetType)
    ? (rawTargetType as AbuseReportPayload['targetType'])
    : undefined;

  const rawTargetDocId = typeof body.targetDocId === 'string' ? body.targetDocId.trim() : '';
  const targetDocId =
    rawTargetDocId && /^[a-zA-Z0-9_-]{3,80}$/.test(rawTargetDocId) ? rawTargetDocId : undefined;

  const rawTargetDocTitle =
    typeof body.targetDocTitle === 'string'
      ? body.targetDocTitle.replace(/[\u0000-\u001f\u007f]/g, '').trim()
      : '';
  const targetDocTitle = rawTargetDocTitle ? rawTargetDocTitle.slice(0, 140) : undefined;

  const rawTargetItemId = typeof body.targetItemId === 'string' ? body.targetItemId.trim() : '';
  const targetItemId =
    rawTargetItemId && /^[a-zA-Z0-9_-]{3,80}$/.test(rawTargetItemId) ? rawTargetItemId : undefined;

  const rawTargetSnippet =
    typeof body.targetSnippet === 'string'
      ? body.targetSnippet.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()
      : '';
  const targetSnippet = rawTargetSnippet ? rawTargetSnippet.slice(0, 320) : undefined;

  const rawReportedEmail =
    typeof body.reportedEmail === 'string' ? normalizeSsoEmail(body.reportedEmail) : '';
  const reportedEmail =
    rawReportedEmail && isValidEmailFormat(rawReportedEmail) ? rawReportedEmail : undefined;

  const rawReportedName =
    typeof body.reportedName === 'string'
      ? body.reportedName.replace(/[\u0000-\u001f\u007f]/g, '').trim()
      : '';
  const reportedName = rawReportedName ? rawReportedName.slice(0, 80) : undefined;

  const rawTargetUrl = typeof body.targetUrl === 'string' ? body.targetUrl.trim() : '';
  let targetUrl: string | undefined;
  if (rawTargetUrl) {
    if (rawTargetUrl.length > 500) {
      return { ok: false, error: 'URL target maksimal 500 karakter.' };
    }
    try {
      const parsed = new URL(rawTargetUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return { ok: false, error: 'URL target harus menggunakan protokol http:// atau https://.' };
      }
      targetUrl = parsed.toString();
    } catch {
      return { ok: false, error: 'Format URL target tidak valid (sertakan https://).' };
    }
  } else if (
    !targetDocId &&
    !reportedEmail &&
    (category === 'gay_rights' || category === 'li_phishing_spam' || category === 'dmca_copyright')
  ) {
    return { ok: false, error: 'URL target wajib dicantumkan untuk kategori pelanggaran ini.' };
  }

  const rawName = typeof body.reporterName === 'string' ? body.reporterName.trim() : '';
  const reporterName = rawName ? rawName.slice(0, 80) : undefined;

  return {
    ok: true,
    data: {
      category,
      targetUrl,
      reporterName,
      reporterEmail,
      details,
      ...(targetType ? { targetType } : {}),
      ...(targetDocId ? { targetDocId } : {}),
      ...(targetDocTitle ? { targetDocTitle } : {}),
      ...(targetItemId ? { targetItemId } : {}),
      ...(targetSnippet ? { targetSnippet } : {}),
      ...(reportedEmail ? { reportedEmail } : {}),
      ...(reportedName ? { reportedName } : {}),
    },
  };
}

const ADMIN_DEPLOY_PATHS = new Set(['/deploy', '/cloudflare', '/admin/deploy', '/worker']);

export function isAdminDeployPath(rawPathname: string): boolean {
  const clean = (rawPathname || '/').trim().toLowerCase().replace(/\/+$/, '') || '/';
  return ADMIN_DEPLOY_PATHS.has(clean);
}

/**
 * Validates that a user-supplied URL points to a public http(s) internet destination,
 * rejecting javascript:/data:/file:, embedded credentials, localhost, loopback,
 * cloud metadata (169.254.169.254), and RFC1918/link-local private network ranges.
 */
export function isPublicHttpTargetUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '::1' ||
    host === '0:0:0:0:0:0:0:1' ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80:')
  ) {
    return false;
  }

  // Reject IPv4 private, loopback, link-local, carrier-grade NAT, and unspecified ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
  }

  return true;
}



