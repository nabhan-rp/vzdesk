import { VZ_DESK_SUITE_APPS } from '../data/suiteApps';
import type {
  DeskDocType,
  DeskDocument,
  HostContext,
  Language,
  LegalTab,
  WorkspaceView,
} from '../types/desk';
import {
  APP_SUBDOMAIN_MAP,
  buildUgcSeoMeta,
  CITE_SUBDOMAIN_HOST,
  DESK_HUB_HOST,
  UGC_CANONICAL_HOST,
} from './hybridRouter';

export interface SubdomainSeoConfig {
  title: string;
  description: string;
  canonicalUrl: string;
  siteName: string;
  ogType: 'website' | 'article';
  robots: 'index, follow' | 'noindex, nofollow, noarchive';
  keywords: string;
  jsonLd: Record<string, unknown>;
}

const APP_KEYWORDS: Record<DeskDocType, string> = {
  docs: 'pengolah kata online, dokumen kolaboratif, markdown, odt, doc, pdf, docs.vz.gay',
  sheets: 'spreadsheet online, lembar kerja kolaboratif, rumus excel, ods, xls, csv, sheets.vz.gay',
  presentations: 'slide presentasi online, dek presentasi, odp, html slide, pdf, presentations.vz.gay',
  forms: 'formulir online, survei kuesioner, pengumpulan data, forms.vz.gay',
  diary: 'jurnal digital, buku catatan harian, ekspor onenote pdf odt, diary.vz.gay',
  press: 'tata letak buletin, publikasi cetak a4, brosur pdf, press.vz.gay',
  flowcharts: 'diagram alur online, flowchart, peta proses, svg png odg, flowcharts.vz.gay',
  draw: 'menggambar vektor online, ilustrasi svg, kanvas kuas, odg, draw.vz.gay',
  craft: 'pemodelan 3d online, objek 3d browser, wavefront obj, stl, ply, craft.vz.gay',
  design: 'studio desain grafis, edit foto poster sosial media, png jpg webp svg, design.vz.gay',
  motion: 'animasi keyframe online, motion graphics, ekspor gif mp4 3gp mpeg svg, motion.vz.gay',
  math: 'kalkulator ilmiah online, grafik fungsi matematika, mathml odf, math.vz.gay',
  ekonometrics: 'regresi linier ols, analisis ekonometrika online, scatter plot r2, ekonometrics.vz.gay',
  metrics: 'analitik trafik publikasi, statistik pembaca web, metrics.vz.gay',
  chat: 'pesan instan tim, kanal diskusi proyek kolaboratif, chat.vz.gay',
  groups: 'manajemen grup tim, hak akses berbagi dokumen sso, groups.vz.gay',
  contacts: 'buku alamat digital, direktori kontak vcard vcf, contacts.vz.gay',
};

const APP_CATEGORY_SCHEMA: Record<DeskDocType, string> = {
  docs: 'BusinessApplication',
  sheets: 'BusinessApplication',
  presentations: 'BusinessApplication',
  forms: 'BusinessApplication',
  diary: 'LifestyleApplication',
  press: 'DesignApplication',
  flowcharts: 'DesignApplication',
  draw: 'DesignApplication',
  craft: 'DesignApplication',
  design: 'DesignApplication',
  motion: 'MultimediaApplication',
  math: 'EducationalApplication',
  ekonometrics: 'EducationalApplication',
  metrics: 'BusinessApplication',
  chat: 'CommunicationApplication',
  groups: 'BusinessApplication',
  contacts: 'BusinessApplication',
};

export interface BuildSubdomainSeoOptions {
  hostContext?: HostContext;
  lang?: Language;
  activeView?: WorkspaceView;
  legalTab?: LegalTab;
  activeDoc?: DeskDocument | null;
  publishedDoc?: DeskDocument | null;
  docTitle?: string;
}

export function buildSubdomainSeoMeta(
  hostContextOrOptions: HostContext | BuildSubdomainSeoOptions,
  extraOptions?: Omit<BuildSubdomainSeoOptions, 'hostContext'>
): SubdomainSeoConfig {
  const isHostContext =
    'mode' in hostContextOrOptions && 'canonicalHost' in hostContextOrOptions;
  const hostContext: HostContext = isHostContext
    ? (hostContextOrOptions as HostContext)
    : (hostContextOrOptions as BuildSubdomainSeoOptions).hostContext!;
  const opts: BuildSubdomainSeoOptions = isHostContext
    ? extraOptions || {}
    : (hostContextOrOptions as BuildSubdomainSeoOptions);

  const lang = opts.lang || 'id';
  const activeView = opts.activeView || 'home';
  const legalTab = opts.legalTab || 'terms';
  const activeDoc = opts.activeDoc || opts.publishedDoc || null;
  const overrideDocTitle = opts.docTitle;

  // 1. Unlisted secret share links (/s/<token>) are ALWAYS noindex
  if (hostContext.mode === 'unlisted') {
    const appHost =
      (activeDoc && APP_SUBDOMAIN_MAP[activeDoc.type]) ||
      (hostContext.appType && APP_SUBDOMAIN_MAP[hostContext.appType]) ||
      hostContext.canonicalHost;
    const appSpec = VZ_DESK_SUITE_APPS.find(
      (a) => a.docType === (activeDoc?.type || hostContext.appType)
    );
    const appName = appSpec ? appSpec.name[lang] : 'VZ Desk';
    const docTitle =
      overrideDocTitle ||
      activeDoc?.title ||
      (lang === 'id' ? 'Tautan Berbagi' : 'Shared File');
    const canonicalUrl = `https://${appHost}/s/${hostContext.shareToken || ''}`;
    return {
      title: `${docTitle} — ${appName} (${appHost})`,
      description:
        lang === 'id'
          ? `Berkas dibagikan melalui tautan terbatas di ${appName} (${appHost}).`
          : `File shared via direct link on ${appName} (${appHost}).`,
      canonicalUrl,
      siteName: `${appName} · ${appHost}`,
      ogType: 'article',
      robots: 'noindex, nofollow, noarchive',
      keywords: `${appName}, ${appHost}, vz.gay`,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: `${docTitle} — ${appName}`,
        url: canonicalUrl,
        isPartOf: {
          '@type': 'WebSite',
          name: appName,
          url: `https://${appHost}`,
        },
      },
    };
  }

  // 2. Public UGC host: view.vz.gay / pub.vz.gay
  if (hostContext.mode === 'ugc') {
    if (activeDoc) {
      const ugcMeta = buildUgcSeoMeta(activeDoc);
      return {
        title: ugcMeta.title,
        description: ugcMeta.description,
        canonicalUrl: ugcMeta.canonicalUrl,
        siteName: `VZ View · ${UGC_CANONICAL_HOST}`,
        ogType: 'article',
        robots: ugcMeta.robots,
        keywords: `${activeDoc.title}, ${activeDoc.type}, view.vz.gay, pub.vz.gay, VZ Desk`,
        jsonLd: ugcMeta.jsonLd,
      };
    }
    const canonicalUrl = `https://${UGC_CANONICAL_HOST}/`;
    const title =
      lang === 'id'
        ? 'VZ View — Direktori Publikasi Terbuka 17 Aplikasi VZ Desk · view.vz.gay'
        : 'VZ View — Public Publication Directory for 17 VZ Desk Apps · view.vz.gay';
    const description =
      lang === 'id'
        ? 'Jelajahi dokumen, lembar kerja, presentasi, formulir, model 3D, desain grafis, dan riset ekonometrika yang dipublikasikan secara terbuka di view.vz.gay dan pub.vz.gay.'
        : 'Explore documents, spreadsheets, slide decks, forms, 3D models, graphic designs, and econometrics studies published on view.vz.gay and pub.vz.gay.';
    return {
      title,
      description,
      canonicalUrl,
      siteName: `VZ View · ${UGC_CANONICAL_HOST}`,
      ogType: 'website',
      robots: 'index, follow',
      keywords: 'view.vz.gay, pub.vz.gay, publikasi dokumen, open access, VZ Desk, vz.gay',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        description,
        url: canonicalUrl,
        publisher: {
          '@type': 'Organization',
          name: 'PT Galeri Langkah Bahagia Yuwana (galbay)',
          url: 'https://vz.gay',
        },
      },
    };
  }

  // 3. Owner-only moderation view -> strictly noindex
  if (activeView === 'moderation') {
    return {
      title: 'Kotak Masuk Moderasi Abuse — VZ Desk',
      description: 'Panel internal moderasi tiket laporan pelanggaran VZ Desk.',
      canonicalUrl: `https://${DESK_HUB_HOST}/moderation`,
      siteName: `VZ Desk · ${DESK_HUB_HOST}`,
      ogType: 'website',
      robots: 'noindex, nofollow, noarchive',
      keywords: 'VZ Desk',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: 'Kotak Masuk Moderasi Abuse',
      },
    };
  }

  // 3c. Dedicated VZ Cite Reference Manager (cite.vz.gay or /cite)
  if (hostContext.mode === 'cite' || activeView === 'cite') {
    const title =
      lang === 'id'
        ? 'VZ Cite — Manajer Referensi & Sitasi Akademik (Mendeley, DOI, BibTeX) · cite.vz.gay'
        : 'VZ Cite — Academic Reference & Citation Manager (Mendeley, DOI, BibTeX) · cite.vz.gay';
    const description =
      lang === 'id'
        ? 'Kelola referensi ilmiah, impor DOI Crossref & Mendeley API, format APA/IEEE/Harvard/Chicago otomatis, dan sisipkan langsung ke VZ Docs serta portal jurnal OJS journal.vz.gay.'
        : 'Manage academic references, import Crossref DOI & Mendeley API libraries, format APA/IEEE/Harvard/Chicago automatically, and insert directly into VZ Docs & journal.vz.gay.';
    const canonicalUrl = `https://${CITE_SUBDOMAIN_HOST}/`;
    return {
      title,
      description,
      canonicalUrl,
      siteName: `VZ Cite · ${CITE_SUBDOMAIN_HOST}`,
      ogType: 'website',
      robots: 'index, follow',
      keywords:
        'cite.vz.gay, manajer referensi, mendeley alternatif gratis, bibtex, ris, crossref doi, apa ieee harvard, journal.vz.gay, vz desk',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'VZ Cite — Manajer Referensi Akademik',
        description,
        url: canonicalUrl,
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'All',
        isAccessibleForFree: true,
        publisher: {
          '@type': 'Organization',
          name: 'PT Galeri Langkah Bahagia Yuwana (galbay)',
          url: 'https://vz.gay',
        },
      },
    };
  }

  // 4. Special public routes (/vault, /legal/*, /changelog)
  if (activeView === 'vault') {
    const title =
      lang === 'id'
        ? 'Brankas Universal .anf — Enkripsi Berkas AES-256-GCM · VZ Desk'
        : 'Universal .anf Vault — Client-Side AES-256-GCM File Encryption · VZ Desk';
    const description =
      lang === 'id'
        ? 'Enkripsi dan dekripsi berkas dokumen, foto, dan arsip secara lokal di peramban dengan standar AES-256-GCM dan frasa pemulihan 12 kata.'
        : 'Encrypt and decrypt documents, photos, and archives locally in your browser with AES-256-GCM and a 12-word recovery phrase.';
    const canonicalUrl = `https://${DESK_HUB_HOST}/vault`;
    return {
      title,
      description,
      canonicalUrl,
      siteName: `VZ Desk · ${DESK_HUB_HOST}`,
      ogType: 'website',
      robots: 'index, follow',
      keywords: 'brankas anf, enkripsi aes-256, keamanan berkas, desk.vz.gay',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: title,
        description,
        url: canonicalUrl,
        applicationCategory: 'SecurityApplication',
        operatingSystem: 'All',
      },
    };
  }

  if (activeView === 'legal') {
    const tabTitles: Record<LegalTab, { id: string; en: string }> = {
      terms: {
        id: 'Ketentuan Layanan & Kepatuhan Ekosistem — VZ Desk',
        en: 'Terms of Service & Ecosystem Compliance — VZ Desk',
      },
      privacy: {
        id: 'Kebijakan Privasi & Perlindungan Data Pribadi (UU PDP) — VZ Desk',
        en: 'Privacy Policy & Personal Data Protection — VZ Desk',
      },
      storage: {
        id: 'Transparansi Penyimpanan & Pemroses Data — VZ Desk',
        en: 'Storage & Data Processor Transparency — VZ Desk',
      },
      abuse: {
        id: 'Pusat Pelaporan Pelanggaran (Abuse, Phishing & DMCA) — VZ Desk',
        en: 'Abuse, Phishing & DMCA Reporting Center — VZ Desk',
      },
    };
    const title = `${tabTitles[legalTab][lang]} · ${DESK_HUB_HOST}`;
    const description =
      lang === 'id'
        ? 'Pusat informasi hukum, kebijakan privasi UU PDP, transparansi penyimpanan data, dan pelaporan pelanggaran resmi PT Galeri Langkah Bahagia Yuwana (galbay).'
        : 'Official legal center, privacy policy, storage transparency, and abuse reporting for PT Galeri Langkah Bahagia Yuwana (galbay).';
    const canonicalUrl = `https://${DESK_HUB_HOST}/legal/${legalTab}`;
    return {
      title,
      description,
      canonicalUrl,
      siteName: `VZ Desk · ${DESK_HUB_HOST}`,
      ogType: 'website',
      robots: 'index, follow',
      keywords: 'ketentuan layanan vz desk, kebijakan privasi uu pdp, lapor abuse vz.gay',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: title,
        description,
        url: canonicalUrl,
      },
    };
  }

  if (activeView === 'changelog') {
    const title =
      lang === 'id'
        ? 'Catatan Rilis & Pembaruan Fitur — VZ Desk · desk.vz.gay'
        : 'Release Notes & Feature Changelog — VZ Desk · desk.vz.gay';
    const description =
      lang === 'id'
        ? 'Riwayat pembaruan fitur, peningkatan keamanan, dukungan format OpenDocument/Office, dan penyempurnaan 17 aplikasi VZ Desk.'
        : 'History of feature releases, security enhancements, OpenDocument/Office format support, and improvements across all 17 VZ Desk apps.';
    const canonicalUrl = `https://${DESK_HUB_HOST}/changelog`;
    return {
      title,
      description,
      canonicalUrl,
      siteName: `VZ Desk · ${DESK_HUB_HOST}`,
      ogType: 'website',
      robots: 'index, follow',
      keywords: 'catatan rilis vz desk, pembaruan fitur, desk.vz.gay',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: title,
        description,
        url: canonicalUrl,
      },
    };
  }

  // 5. Dedicated 17 Application Subdomains (docs.vz.gay, sheets.vz.gay, forms.vz.gay, etc.)
  const effectiveAppType =
    hostContext.mode === 'app' && hostContext.appType
      ? hostContext.appType
      : activeView === 'editor' && activeDoc
      ? activeDoc.type
      : undefined;

  if (effectiveAppType) {
    const appSpec = VZ_DESK_SUITE_APPS.find((a) => a.docType === effectiveAppType);
    const domain = APP_SUBDOMAIN_MAP[effectiveAppType];
    if (appSpec) {
      const appName = appSpec.name[lang];
      const refTitle = appSpec.reference[lang];
      const title =
        activeView === 'editor' && activeDoc && hostContext.mode !== 'app'
          ? `${activeDoc.title} — ${appName} · ${DESK_HUB_HOST}`
          : `${appName} — ${refTitle} · ${domain}`;
      const description = appSpec.description[lang];
      const canonicalUrl = `https://${domain}/`;
      return {
        title,
        description,
        canonicalUrl,
        siteName: `${appName} · ${domain}`,
        ogType: 'website',
        robots: activeView === 'editor' ? 'noindex, nofollow, noarchive' : 'index, follow',
        keywords: APP_KEYWORDS[effectiveAppType],
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'WebApplication',
          name: appName,
          alternateName: domain,
          description,
          url: canonicalUrl,
          applicationCategory: APP_CATEGORY_SCHEMA[effectiveAppType],
          applicationSuite: 'VZ Desk (desk.vz.gay)',
          operatingSystem: 'All',
          isAccessibleForFree: true,
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'IDR',
          },
          publisher: {
            '@type': 'Organization',
            name: 'PT Galeri Langkah Bahagia Yuwana (galbay)',
            url: 'https://vz.gay',
          },
        },
      };
    }
  }

  // 6. Unified Workspace Hub: desk.vz.gay
  const title =
    lang === 'id'
      ? 'VZ Desk — Ruang Kerja Kolaboratif 17 Aplikasi & Brankas .anf · desk.vz.gay'
      : 'VZ Desk — 17-App Collaborative Office Suite & .anf Vault · desk.vz.gay';
  const description =
    lang === 'id'
      ? 'Ruang kerja kolaboratif 17 aplikasi dalam ekosistem vz.gay: dokumen, spreadsheet, presentasi, formulir, jurnal, diagram, vektor, objek 3D, desain grafis, animasi, matematika, dan ekonometrika dengan dukungan OpenDocument/Office serta enkripsi .anf.'
      : '17-application collaborative workspace in the vz.gay ecosystem: documents, spreadsheets, presentations, forms, journals, flowcharts, vector drawing, 3D modeling, graphic design, motion, math, and econometrics with OpenDocument/Office support and .anf encryption.';
  const canonicalUrl = `https://${DESK_HUB_HOST}/`;

  return {
    title,
    description,
    canonicalUrl,
    siteName: `VZ Desk · ${DESK_HUB_HOST}`,
    ogType: 'website',
    robots: 'index, follow',
    keywords:
      'VZ Desk, desk.vz.gay, office suite online, dokumen kolaboratif, libreoffice opendocument odt ods odp odg, brankas anf, view.vz.gay, vz.gay',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'VZ Desk',
      alternateName: 'desk.vz.gay',
      description,
      url: canonicalUrl,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'All',
      isAccessibleForFree: true,
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'IDR',
      },
      hasPart: VZ_DESK_SUITE_APPS.map((app) => ({
        '@type': 'WebApplication',
        name: app.name[lang],
        url: `https://${app.domain}/`,
        applicationCategory: APP_CATEGORY_SCHEMA[app.docType],
      })),
      publisher: {
        '@type': 'Organization',
        name: 'PT Galeri Langkah Bahagia Yuwana (galbay)',
        url: 'https://vz.gay',
      },
    },
  };
}

function escapeHtmlAttr(str?: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeJsonForScriptTag(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Injects subdomain-aware or UGC-specific SEO meta tags and JSON-LD into the HTML template on the edge.
 */
export function injectSeoIntoHtml(html: string, seo: SubdomainSeoConfig): string {
  const safeTitle = escapeHtmlAttr(seo.title);
  const safeDesc = escapeHtmlAttr(seo.description);
  const safeUrl = escapeHtmlAttr(seo.canonicalUrl);
  const safeSiteName = escapeHtmlAttr(seo.siteName);
  const safeKeywords = escapeHtmlAttr(seo.keywords);
  const safeRobots = escapeHtmlAttr(seo.robots);
  const jsonLdScript = `<script id="vz-schema-jsonld" type="application/ld+json">${escapeJsonForScriptTag(
    seo.jsonLd
  )}</script>`;

  // Strip existing tags that we are going to inject freshly so there are never duplicate canonical/meta tags.
  const stripped = html
    .replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '')
    .replace(/<meta\s+name="robots"[^>]*>\s*/gi, '')
    .replace(/<meta\s+name="keywords"[^>]*>\s*/gi, '')
    .replace(/<meta\s+property="og:url"[^>]*>\s*/gi, '')
    .replace(/<meta\s+name="twitter:title"[^>]*>\s*/gi, '')
    .replace(/<meta\s+name="twitter:description"[^>]*>\s*/gi, '')
    .replace(/<script\s+id="vz-schema-jsonld"[^>]*>[\s\S]*?<\/script>\s*/gi, '');

  return stripped
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+property="og:site_name"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:site_name" content="${safeSiteName}" />`
    )
    .replace(
      /<\/head>/i,
      `  <link rel="canonical" href="${safeUrl}" />\n    <meta name="robots" content="${safeRobots}" />\n    <meta name="keywords" content="${safeKeywords}" />\n    <meta property="og:url" content="${safeUrl}" />\n    <meta name="twitter:title" content="${safeTitle}" />\n    <meta name="twitter:description" content="${safeDesc}" />\n    ${jsonLdScript}\n  </head>`
    );
}

/**
 * Synchronizes browser <head> tags dynamically on the client whenever the active subdomain,
 * document, or view changes.
 */
export function applyClientSeoMeta(seo: SubdomainSeoConfig): void {
  if (typeof document === 'undefined') return;

  document.title = seo.title;

  const upsertMeta = (attr: 'name' | 'property', key: string, content: string) => {
    let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content);
  };

  upsertMeta('name', 'description', seo.description);
  upsertMeta('name', 'robots', seo.robots);
  upsertMeta('name', 'keywords', seo.keywords);
  upsertMeta('property', 'og:title', seo.title);
  upsertMeta('property', 'og:description', seo.description);
  upsertMeta('property', 'og:url', seo.canonicalUrl);
  upsertMeta('property', 'og:type', seo.ogType);
  upsertMeta('property', 'og:site_name', seo.siteName);
  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', seo.title);
  upsertMeta('name', 'twitter:description', seo.description);

  let canonicalEl = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!canonicalEl) {
    canonicalEl = document.createElement('link');
    canonicalEl.setAttribute('rel', 'canonical');
    document.head.appendChild(canonicalEl);
  }
  canonicalEl.setAttribute('href', seo.canonicalUrl);

  let ldEl = document.getElementById('vz-schema-jsonld') as HTMLScriptElement | null;
  if (!ldEl) {
    ldEl = document.createElement('script');
    ldEl.id = 'vz-schema-jsonld';
    ldEl.type = 'application/ld+json';
    document.head.appendChild(ldEl);
  }
  ldEl.textContent = JSON.stringify(seo.jsonLd);
}
