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
  ANF_SUBDOMAIN_HOST,
  APP_SUBDOMAIN_MAP,
  buildUgcSeoMeta,
  CITE_SUBDOMAIN_HOST,
  DATA_SUBDOMAIN_HOST,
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
  ogImage: string;
  faviconUrl: string;
  manifestUrl?: string;
  appKey?: string;
  accentColor: string;
  jsonLd: Record<string, unknown>;
}

const APP_BRAND_COLORS: Record<string, string> = {
  hub: '#2563eb',
  data: '#0284c7',
  cite: '#7c3aed',
  anf: '#d97706',
  ugc: '#0f766e',
  docs: '#2563eb',
  sheets: '#16a34a',
  presentations: '#ea580c',
  forms: '#9333ea',
  diary: '#0d9488',
  press: '#e11d48',
  flowcharts: '#0284c7',
  draw: '#d97706',
  craft: '#4f46e5',
  design: '#db2777',
  motion: '#7c3aed',
  math: '#059669',
  ekonometrics: '#1d4ed8',
  metrics: '#0891b2',
  chat: '#2563eb',
  groups: '#4f46e5',
  contacts: '#0f766e',
};

export function extractDocPreviewDescription(doc: DeskDocument | null | undefined, lang: Language = 'id'): string {
  if (!doc) {
    return lang === 'id'
      ? 'Berkas dibagikan melalui ekosistem ruang kerja VZ Desk.'
      : 'File shared via the VZ Desk workspace ecosystem.';
  }
  if (doc.sharing?.publish?.seoDescription) {
    return doc.sharing.publish.seoDescription.slice(0, 180);
  }
  if (doc.docContent) {
    const plain = doc.docContent
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/[#>*_`~\[\]()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (plain.length > 10) return plain.slice(0, 175) + (plain.length > 175 ? '…' : '');
  }
  if (doc.formData?.description) return doc.formData.description.slice(0, 175);
  if (doc.pressData?.leadSummary) return doc.pressData.leadSummary.slice(0, 175);
  if (doc.diaryData?.entries?.[0]?.body) return doc.diaryData.entries[0].body.slice(0, 175);
  if (doc.presentationData?.markdown) {
    const plain = doc.presentationData.markdown.replace(/[#>*_`\-]/g, ' ').replace(/\s+/g, ' ').trim();
    if (plain.length > 10) return plain.slice(0, 175);
  }
  return lang === 'id'
    ? `Berkas ${doc.title} oleh ${doc.ownerName || 'Pengguna VZ Desk'} — buka langsung di VZ Desk.`
    : `${doc.title} by ${doc.ownerName || 'VZ Desk User'} — open directly on VZ Desk.`;
}

function buildBrandAssetUrls(appKey: string, title: string, subtitle: string): {
  ogImage: string;
  faviconUrl: string;
  manifestUrl: string;
  appKey: string;
  accentColor: string;
} {
  const safeApp = encodeURIComponent(appKey || 'hub');
  const safeTitle = encodeURIComponent(title.slice(0, 80));
  const safeSub = encodeURIComponent(subtitle.slice(0, 100));
  return {
    ogImage: `https://${DESK_HUB_HOST}/api/og-card.svg?app=${safeApp}&title=${safeTitle}&subtitle=${safeSub}`,
    faviconUrl: `/api/app-icon.svg?app=${safeApp}&v=2`,
    manifestUrl: `/manifest.webmanifest?app=${safeApp}`,
    appKey: appKey || 'hub',
    accentColor: APP_BRAND_COLORS[appKey] || '#2563eb',
  };
}

/**
 * Resolves the active icon/manifest identity key (`hub`, `data`, `cite`, `anf`, `ugc`, or one of the 17 `DeskDocType`s)
 * directly from a resolved `HostContext`.
 */
export function resolveSubdomainIconKey(hostContext: HostContext): string {
  if (hostContext.mode === 'app' && hostContext.appType) return hostContext.appType;
  if (hostContext.mode === 'unlisted' && hostContext.appType) return hostContext.appType;
  if (hostContext.mode === 'data') return 'data';
  if (hostContext.mode === 'cite') return 'cite';
  if (hostContext.mode === 'anf') return 'anf';
  if (hostContext.mode === 'ugc') return 'ugc';
  return 'hub';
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

  // 1. Unlisted secret share links (/s/<token>) are ALWAYS noindex,
  //    but expose document title & safe description in OG tags so WhatsApp/Telegram previews look clean!
  if (hostContext.mode === 'unlisted') {
    const appType = activeDoc?.type || hostContext.appType;
    const appHost =
      (activeDoc && APP_SUBDOMAIN_MAP[activeDoc.type]) ||
      (hostContext.appType && APP_SUBDOMAIN_MAP[hostContext.appType]) ||
      hostContext.canonicalHost;
    const appSpec = VZ_DESK_SUITE_APPS.find((a) => a.docType === appType);
    const appName = appSpec ? appSpec.name[lang] : 'VZ Desk';
    const docTitle =
      overrideDocTitle ||
      activeDoc?.title ||
      (lang === 'id' ? 'Tautan Berbagi' : 'Shared File');
    const description = activeDoc
      ? extractDocPreviewDescription(activeDoc, lang)
      : lang === 'id'
      ? `Berkas dibagikan melalui tautan terbatas di ${appName} (${appHost}).`
      : `File shared via direct link on ${appName} (${appHost}).`;
    const canonicalUrl = `https://${appHost}/s/${hostContext.shareToken || ''}`;
    const assets = buildBrandAssetUrls(appType || 'hub', docTitle, `${appName} · ${appHost}`);
    return {
      title: `${docTitle} — ${appName} (${appHost})`,
      description,
      canonicalUrl,
      siteName: `${appName} · ${appHost}`,
      ogType: 'article',
      robots: 'noindex, nofollow, noarchive',
      keywords: `${appName}, ${appHost}, vz.gay`,
      ...assets,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: `${docTitle} — ${appName}`,
        description,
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
      const assets = buildBrandAssetUrls(activeDoc.type, activeDoc.title, `view.vz.gay · ${activeDoc.ownerName}`);
      return {
        title: ugcMeta.title,
        description: ugcMeta.description,
        canonicalUrl: ugcMeta.canonicalUrl,
        siteName: `VZ View · ${UGC_CANONICAL_HOST}`,
        ogType: 'article',
        robots: ugcMeta.robots,
        keywords: `${activeDoc.title}, ${activeDoc.type}, view.vz.gay, pub.vz.gay, VZ Desk`,
        ...assets,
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
    const assets = buildBrandAssetUrls('ugc', 'VZ View', 'Direktori Publikasi Terbuka · view.vz.gay');
    return {
      title,
      description,
      canonicalUrl,
      siteName: `VZ View · ${UGC_CANONICAL_HOST}`,
      ogType: 'website',
      robots: 'index, follow',
      keywords: 'view.vz.gay, pub.vz.gay, publikasi dokumen, open access, VZ Desk, vz.gay',
      ...assets,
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
    const assets = buildBrandAssetUrls('hub', 'Moderasi & Dukungan VZ Desk', DESK_HUB_HOST);
    return {
      title: 'Kotak Masuk Moderasi & Bug — VZ Desk',
      description: 'Panel internal moderasi tiket laporan pelanggaran dan laporan bug VZ Desk.',
      canonicalUrl: `https://${DESK_HUB_HOST}/moderation`,
      siteName: `VZ Desk · ${DESK_HUB_HOST}`,
      ogType: 'website',
      robots: 'noindex, nofollow, noarchive',
      keywords: 'VZ Desk',
      ...assets,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: 'Kotak Masuk Moderasi & Bug',
      },
    };
  }

  // 3b. Dedicated VZ Data Advanced File Manager (data.vz.gay or /data)
  if (hostContext.mode === 'data' || activeView === 'data') {
    const title =
      lang === 'id'
        ? 'VZ Data — Manajer Berkas & Drive Ruang Kerja VZ Desk · data.vz.gay'
        : 'VZ Data — Advanced Workspace Drive & File Manager for VZ Desk · data.vz.gay';
    const description =
      lang === 'id'
        ? 'Kelola folder, ganti nama, pindah berkas antar folder & Ember Bersama, inspeksi detail riwayat & izin berbagi, serta kelola aset 17 aplikasi VZ Desk di data.vz.gay.'
        : 'Organize folders, rename, move files across folders & Shared Buckets, inspect full metadata & sharing permissions, and manage all 17 VZ Desk workspace apps at data.vz.gay.';
    const canonicalUrl = `https://${DATA_SUBDOMAIN_HOST}/`;
    const assets = buildBrandAssetUrls('data', 'VZ Data', 'Drive Ruang Kerja VZ Desk · data.vz.gay');
    return {
      title,
      description,
      canonicalUrl,
      siteName: `VZ Data · ${DATA_SUBDOMAIN_HOST}`,
      ogType: 'website',
      robots: 'index, follow',
      keywords:
        'data.vz.gay, vz data, drive ruang kerja, manajer berkas, ember bersama, shared bucket, folder dokumen, vz desk, vz.gay',
      ...assets,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'VZ Data — Manajer Berkas Ruang Kerja',
        description,
        url: canonicalUrl,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        publisher: {
          '@type': 'Organization',
          name: 'PT Galeri Langkah Bahagia Yuwana (galbay)',
          url: 'https://vz.gay',
        },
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
        ? 'Kelola referensi ilmiah, impor DOI Crossref & Mendeley API, format APA/IEEE/Harvard/Chicago/MLA/Vancouver otomatis, dan sisipkan langsung ke VZ Docs serta portal jurnal OJS journal.vz.gay.'
        : 'Manage academic references, import Crossref DOI & Mendeley API libraries, format APA/IEEE/Harvard/Chicago/MLA/Vancouver automatically, and insert directly into VZ Docs & journal.vz.gay.';
    const canonicalUrl = `https://${CITE_SUBDOMAIN_HOST}/`;
    const assets = buildBrandAssetUrls('cite', 'VZ Cite', 'Manajer Sitasi & Referensi · cite.vz.gay');
    return {
      title,
      description,
      canonicalUrl,
      siteName: `VZ Cite · ${CITE_SUBDOMAIN_HOST}`,
      ogType: 'website',
      robots: 'index, follow',
      keywords:
        'cite.vz.gay, manajer referensi, mendeley alternatif gratis, bibtex, ris, crossref doi, apa ieee harvard mla vancouver, journal.vz.gay, vz desk',
      ...assets,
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

  // 4. Dedicated Internal VZ ANF Vault (anf.vz.gay) & Hub /vault route
  if (hostContext.mode === 'anf' || activeView === 'vault') {
    const isDedicatedAnfHost = hostContext.mode === 'anf';
    const title = isDedicatedAnfHost
      ? lang === 'id'
        ? 'VZ ANF — Brankas Enkripsi .anf Internal VZ Desk (AES-256-GCM) · anf.vz.gay'
        : 'VZ ANF — Internal VZ Desk .anf Encryption Vault (AES-256-GCM) · anf.vz.gay'
      : lang === 'id'
      ? 'Brankas Universal .anf — Enkripsi Berkas AES-256-GCM · VZ Desk'
      : 'Universal .anf Vault — Client-Side AES-256-GCM File Encryption · VZ Desk';
    const description =
      lang === 'id'
        ? 'Brankas enkripsi .anf (Advanced/Archival Neural File) internal ekosistem VZ Desk di anf.vz.gay (terpisah dari vault.vz.gay eksternal). Enkripsi & dekripsi AES-256-GCM lokal, cadangan cloud terenkripsi, dan kunci PBKDF2/Passkey.'
        : 'Internal VZ Desk .anf (Advanced/Archival Neural File) encryption vault at anf.vz.gay (distinct from external vault.vz.gay). Client-side AES-256-GCM encryption/decryption, encrypted cloud backups, and PBKDF2/Passkey key management.';
    const canonicalUrl = isDedicatedAnfHost
      ? `https://${ANF_SUBDOMAIN_HOST}/`
      : `https://${DESK_HUB_HOST}/vault`;
    const assets = buildBrandAssetUrls(
      'anf',
      isDedicatedAnfHost ? 'VZ ANF Internal' : 'Brankas .anf VZ Desk',
      isDedicatedAnfHost
        ? 'Advanced/Archival Neural File · anf.vz.gay'
        : 'Advanced/Archival Neural File · desk.vz.gay/vault'
    );
    return {
      title,
      description,
      canonicalUrl,
      siteName: isDedicatedAnfHost ? `VZ ANF · ${ANF_SUBDOMAIN_HOST}` : `VZ Desk · ${DESK_HUB_HOST}`,
      ogType: 'website',
      robots: 'index, follow',
      keywords:
        'anf.vz.gay, vz anf, advanced archival neural file, brankas anf internal vz desk, enkripsi aes-256-gcm, passkey biometrik, keamanan berkas, desk.vz.gay',
      ...assets,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: title,
        description,
        url: canonicalUrl,
        applicationCategory: 'SecurityApplication',
        applicationSuite: 'VZ Desk (desk.vz.gay)',
        operatingSystem: 'All',
        publisher: {
          '@type': 'Organization',
          name: 'PT Galeri Langkah Bahagia Yuwana (galbay)',
          url: 'https://vz.gay',
        },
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
    const assets = buildBrandAssetUrls('hub', tabTitles[legalTab][lang], 'Pusat Legal & Privasi · desk.vz.gay');
    return {
      title,
      description,
      canonicalUrl,
      siteName: `VZ Desk · ${DESK_HUB_HOST}`,
      ogType: 'website',
      robots: 'index, follow',
      keywords: 'ketentuan layanan vz desk, kebijakan privasi uu pdp, lapor abuse vz.gay',
      ...assets,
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
    const assets = buildBrandAssetUrls('hub', 'Catatan Rilis VZ Desk', 'Pembaruan 17 Aplikasi · desk.vz.gay');
    return {
      title,
      description,
      canonicalUrl,
      siteName: `VZ Desk · ${DESK_HUB_HOST}`,
      ogType: 'website',
      robots: 'index, follow',
      keywords: 'catatan rilis vz desk, pembaruan fitur, desk.vz.gay',
      ...assets,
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
      const assets = buildBrandAssetUrls(effectiveAppType, appName, `${refTitle} · ${domain}`);
      return {
        title,
        description,
        canonicalUrl,
        siteName: `${appName} · ${domain}`,
        ogType: 'website',
        robots: activeView === 'editor' ? 'noindex, nofollow, noarchive' : 'index, follow',
        keywords: APP_KEYWORDS[effectiveAppType],
        ...assets,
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
          breadcrumb: {
            '@type': 'BreadcrumbList',
            itemListElement: [
              {
                '@type': 'ListItem',
                position: 1,
                name: 'VZ Desk Hub',
                item: `https://${DESK_HUB_HOST}/`,
              },
              {
                '@type': 'ListItem',
                position: 2,
                name: appName,
                item: canonicalUrl,
              },
            ],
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
  const assets = buildBrandAssetUrls('hub', 'VZ Desk', 'Ruang Kerja 17 Aplikasi · desk.vz.gay');

  return {
    title,
    description,
    canonicalUrl,
    siteName: `VZ Desk · ${DESK_HUB_HOST}`,
    ogType: 'website',
    robots: 'index, follow',
    keywords:
      'VZ Desk, desk.vz.gay, office suite online, dokumen kolaboratif, libreoffice opendocument odt ods odp odg, brankas anf, view.vz.gay, vz.gay',
    ...assets,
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
  const safeOgImage = escapeHtmlAttr(seo.ogImage);
  const safeFavicon = escapeHtmlAttr(seo.faviconUrl);
  const safeManifest = escapeHtmlAttr(
    seo.manifestUrl || `/manifest.webmanifest?app=${encodeURIComponent(seo.appKey || 'hub')}`
  );
  const safeThemeColor = escapeHtmlAttr(seo.accentColor || '#2563eb');
  const isIndexable = seo.robots === 'index, follow';
  const hreflangTags = isIndexable
    ? `\n    <link rel="alternate" hreflang="id-ID" href="${safeUrl}" />\n    <link rel="alternate" hreflang="en-US" href="${safeUrl}" />\n    <link rel="alternate" hreflang="x-default" href="${safeUrl}" />`
    : '';
  const jsonLdScript = `<script id="vz-schema-jsonld" type="application/ld+json">${escapeJsonForScriptTag(
    seo.jsonLd
  )}</script>`;

  const stripped = html
    .replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="icon"[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="shortcut icon"[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="apple-touch-icon"[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="manifest"[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="alternate"\s+hreflang=[^>]*>\s*/gi, '')
    .replace(/<meta\s+name="robots"[^>]*>\s*/gi, '')
    .replace(/<meta\s+name="theme-color"[^>]*>\s*/gi, '')
    .replace(/<meta\s+name="keywords"[^>]*>\s*/gi, '')
    .replace(/<meta\s+property="og:url"[^>]*>\s*/gi, '')
    .replace(/<meta\s+property="og:image"[^>]*>\s*/gi, '')
    .replace(/<meta\s+property="og:image:width"[^>]*>\s*/gi, '')
    .replace(/<meta\s+property="og:image:height"[^>]*>\s*/gi, '')
    .replace(/<meta\s+property="og:image:alt"[^>]*>\s*/gi, '')
    .replace(/<meta\s+property="og:locale"[^>]*>\s*/gi, '')
    .replace(/<meta\s+name="twitter:card"[^>]*>\s*/gi, '')
    .replace(/<meta\s+name="twitter:title"[^>]*>\s*/gi, '')
    .replace(/<meta\s+name="twitter:description"[^>]*>\s*/gi, '')
    .replace(/<meta\s+name="twitter:image"[^>]*>\s*/gi, '')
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
      `  <link rel="icon" type="image/svg+xml" sizes="any" href="${safeFavicon}" />\n    <link rel="shortcut icon" type="image/svg+xml" href="${safeFavicon}" />\n    <link rel="apple-touch-icon" href="${safeFavicon}" />\n    <link rel="manifest" href="${safeManifest}" />\n    <link rel="canonical" href="${safeUrl}" />${hreflangTags}\n    <meta name="theme-color" content="${safeThemeColor}" />\n    <meta name="robots" content="${safeRobots}" />\n    <meta name="keywords" content="${safeKeywords}" />\n    <meta property="og:url" content="${safeUrl}" />\n    <meta property="og:locale" content="id_ID" />\n    <meta property="og:image" content="${safeOgImage}" />\n    <meta property="og:image:width" content="1200" />\n    <meta property="og:image:height" content="630" />\n    <meta property="og:image:alt" content="${safeTitle}" />\n    <meta name="twitter:card" content="summary_large_image" />\n    <meta name="twitter:title" content="${safeTitle}" />\n    <meta name="twitter:description" content="${safeDesc}" />\n    <meta name="twitter:image" content="${safeOgImage}" />\n    ${jsonLdScript}\n  </head>`
    );
}

/**
 * Synchronizes browser <head> tags dynamically on the client whenever the active subdomain,
 * document, or view changes — including desktop tab favicon, mobile tab icon, and PWA manifest.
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
  upsertMeta('name', 'theme-color', seo.accentColor || '#2563eb');
  upsertMeta('name', 'apple-mobile-web-app-title', seo.siteName.split('·')[0].trim() || 'VZ Desk');
  upsertMeta('property', 'og:title', seo.title);
  upsertMeta('property', 'og:description', seo.description);
  upsertMeta('property', 'og:url', seo.canonicalUrl);
  upsertMeta('property', 'og:type', seo.ogType);
  upsertMeta('property', 'og:site_name', seo.siteName);
  upsertMeta('property', 'og:locale', 'id_ID');
  upsertMeta('property', 'og:image', seo.ogImage);
  upsertMeta('property', 'og:image:width', '1200');
  upsertMeta('property', 'og:image:height', '630');
  upsertMeta('property', 'og:image:alt', seo.title);
  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', seo.title);
  upsertMeta('name', 'twitter:description', seo.description);
  upsertMeta('name', 'twitter:image', seo.ogImage);

  const upsertLink = (
    selector: string,
    attrs: Record<string, string>
  ): HTMLLinkElement => {
    let el = document.head.querySelector(selector) as HTMLLinkElement | null;
    if (!el) {
      el = document.createElement('link');
      document.head.appendChild(el);
    }
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, v);
    }
    return el;
  };

  upsertLink('link[rel="icon"]', {
    rel: 'icon',
    type: 'image/svg+xml',
    sizes: 'any',
    href: seo.faviconUrl,
  });
  upsertLink('link[rel="shortcut icon"]', {
    rel: 'shortcut icon',
    type: 'image/svg+xml',
    href: seo.faviconUrl,
  });
  upsertLink('link[rel="apple-touch-icon"]', {
    rel: 'apple-touch-icon',
    href: seo.faviconUrl,
  });
  upsertLink('link[rel="manifest"]', {
    rel: 'manifest',
    href: seo.manifestUrl || `/manifest.webmanifest?app=${encodeURIComponent(seo.appKey || 'hub')}`,
  });
  upsertLink('link[rel="canonical"]', {
    rel: 'canonical',
    href: seo.canonicalUrl,
  });

  if (seo.robots === 'index, follow') {
    for (const hl of ['id-ID', 'en-US', 'x-default']) {
      upsertLink(`link[rel="alternate"][hreflang="${hl}"]`, {
        rel: 'alternate',
        hreflang: hl,
        href: seo.canonicalUrl,
      });
    }
  }

  let ldEl = document.getElementById('vz-schema-jsonld') as HTMLScriptElement | null;
  if (!ldEl) {
    ldEl = document.createElement('script');
    ldEl.id = 'vz-schema-jsonld';
    ldEl.type = 'application/ld+json';
    document.head.appendChild(ldEl);
  }
  ldEl.textContent = JSON.stringify(seo.jsonLd);
}

/**
 * Generates a dynamic, per-subdomain PWA Web App Manifest (`manifest.webmanifest`) so installing
 * `press.vz.gay`, `sheets.vz.gay`, `anf.vz.gay`, etc. installs that specific application's
 * name, short_name (<= 12 chars), theme_color, and vector app icon.
 */
export function buildSubdomainWebManifest(
  hostContext: HostContext,
  lang: Language = 'id',
  explicitAppKey?: string
): Record<string, unknown> {
  const appKey = explicitAppKey || resolveSubdomainIconKey(hostContext);
  const seo = buildSubdomainSeoMeta(hostContext, { lang });
  const appSpec = VZ_DESK_SUITE_APPS.find((a) => a.docType === appKey);

  const SHORT_NAMES: Record<string, string> = {
    hub: 'VZ Desk',
    data: 'VZ Data',
    cite: 'VZ Cite',
    anf: 'VZ ANF',
    ugc: 'VZ View',
    docs: 'VZ Docs',
    sheets: 'VZ Sheets',
    presentations: 'VZ Slides',
    forms: 'VZ Forms',
    diary: 'VZ Diary',
    press: 'VZ Press',
    flowcharts: 'VZ Flow',
    draw: 'VZ Draw',
    craft: 'VZ Craft',
    design: 'VZ Design',
    motion: 'VZ Motion',
    math: 'VZ Math',
    ekonometrics: 'VZ Ekon',
    metrics: 'VZ Metrics',
    chat: 'VZ Chat',
    groups: 'VZ Groups',
    contacts: 'VZ Contacts',
  };

  const shortName = (SHORT_NAMES[appKey] || 'VZ Desk').slice(0, 12);
  const fullName = appSpec
    ? `${appSpec.name[lang]} — ${appSpec.reference[lang]}`
    : seo.title.split('·')[0].trim();
  const iconUrl = `/api/app-icon.svg?app=${encodeURIComponent(appKey)}&v=2`;

  return {
    id: '/',
    name: fullName,
    short_name: shortName,
    description: seo.description,
    lang: lang === 'id' ? 'id-ID' : 'en-US',
    dir: 'ltr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    theme_color: seo.accentColor || '#0B0D11',
    background_color: '#0B0D11',
    categories: ['productivity', 'business', 'education', 'utilities'],
    icons: [
      {
        src: iconUrl,
        sizes: '64x64 192x192 512x512',
        type: 'image/svg+xml',
        purpose: 'any',
      },
      {
        src: iconUrl,
        sizes: '192x192 512x512',
        type: 'image/svg+xml',
        purpose: 'maskable',
      },
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    file_handlers: [
      {
        action: '/',
        accept: (() => {
          const allAccept: Record<string, string[]> = {
            'application/vnd.vzdesk.doc+zip': ['.vzdoc'],
            'application/vnd.vzdesk.sheet+zip': ['.vzsheet'],
            'application/vnd.vzdesk.slide+zip': ['.vzslide'],
            'application/vnd.vzdesk.form+zip': ['.vzform'],
            'application/vnd.vzdesk.diary+zip': ['.vzdiary'],
            'application/vnd.vzdesk.press+zip': ['.vzpress'],
            'application/vnd.vzdesk.flow+zip': ['.vzflow'],
            'application/vnd.vzdesk.draw+zip': ['.vzdraw'],
            'application/vnd.vzdesk.craft+zip': ['.vzcraft'],
            'application/vnd.vzdesk.design+zip': ['.vzdesign'],
            'application/vnd.vzdesk.motion+zip': ['.vzmotion'],
            'application/vnd.vzdesk.math+zip': ['.vzmath'],
            'application/vnd.vzdesk.ekon+zip': ['.vzekon'],
            'application/vnd.vzdesk.metric+zip': ['.vzmetric'],
            'application/vnd.vzdesk.chat+zip': ['.vzchat'],
            'application/vnd.vzdesk.group+zip': ['.vzgroup'],
            'application/vnd.vzdesk.contact+zip': ['.vzcontact'],
            'application/vnd.vzdesk.cite+zip': ['.vzcite'],
            'application/vnd.vzdesk.shortcut+json': ['.vzdesk'],
          };
          const appMimeByKey: Record<string, [string, string]> = {
            docs: ['application/vnd.vzdesk.doc+zip', '.vzdoc'],
            sheets: ['application/vnd.vzdesk.sheet+zip', '.vzsheet'],
            presentations: ['application/vnd.vzdesk.slide+zip', '.vzslide'],
            forms: ['application/vnd.vzdesk.form+zip', '.vzform'],
            diary: ['application/vnd.vzdesk.diary+zip', '.vzdiary'],
            press: ['application/vnd.vzdesk.press+zip', '.vzpress'],
            flowcharts: ['application/vnd.vzdesk.flow+zip', '.vzflow'],
            draw: ['application/vnd.vzdesk.draw+zip', '.vzdraw'],
            craft: ['application/vnd.vzdesk.craft+zip', '.vzcraft'],
            design: ['application/vnd.vzdesk.design+zip', '.vzdesign'],
            motion: ['application/vnd.vzdesk.motion+zip', '.vzmotion'],
            math: ['application/vnd.vzdesk.math+zip', '.vzmath'],
            ekonometrics: ['application/vnd.vzdesk.ekon+zip', '.vzekon'],
            metrics: ['application/vnd.vzdesk.metric+zip', '.vzmetric'],
            chat: ['application/vnd.vzdesk.chat+zip', '.vzchat'],
            groups: ['application/vnd.vzdesk.group+zip', '.vzgroup'],
            contacts: ['application/vnd.vzdesk.contact+zip', '.vzcontact'],
            cite: ['application/vnd.vzdesk.cite+zip', '.vzcite'],
            anf: ['application/vnd.vzdesk.anf+octet-stream', '.anf'],
          };
          const dedicatedPair = appMimeByKey[appKey];
          if (!dedicatedPair) {
            return allAccept;
          }
          return {
            [dedicatedPair[0]]: [dedicatedPair[1]],
            'application/vnd.vzdesk.shortcut+json': ['.vzdesk'],
          };
        })(),
      },
    ],
  };
}

/**
 * Generates structured Markdown discovery files for `/llms.txt`, `/llms-full.txt`,
 * `/llvm.txt`, and `/llvm-full.txt` describing the 22-subdomain VZ Desk ecosystem,
 * all 17 collaborative applications, 4 dedicated services, open file formats, and public UGC publications.
 */
export function buildLlmsTxt(
  docs: readonly DeskDocument[] = [],
  options?: { full?: boolean; variant?: 'llms' | 'llvm' }
): string {
  const isFull = Boolean(options?.full);
  const variant = options?.variant || 'llms';
  const published = docs.filter(
    (d) => d.sharing?.visibility === 'published' && d.sharing?.publish?.slug && !d.deletedAt
  );

  const lines: string[] = [
    `# VZ Desk — 17-Application Collaborative Workspace & .anf Encryption Ecosystem (${DESK_HUB_HOST})`,
    '',
    `> VZ Desk (https://${DESK_HUB_HOST}) is a modular, privacy-first 17-application collaborative office, creative, 3D, quantitative, and academic citation suite in the vz.gay ecosystem, operated by PT Galeri Langkah Bahagia Yuwana (galbay). Each application operates on its own isolated subdomain (<app>.vz.gay) with full OpenDocument/Office compatibility, client-side AES-256-GCM .anf vault encryption (${ANF_SUBDOMAIN_HOST}), academic citation management (${CITE_SUBDOMAIN_HOST}), workspace drive (${DATA_SUBDOMAIN_HOST}), and open UGC publishing (${UGC_CANONICAL_HOST}).`,
    '',
    '## Core Ecosystem & Service Subdomains',
    '',
    `- [VZ Desk Unified Hub](https://${DESK_HUB_HOST}/): Central portal aggregating all 17 applications, Shared Buckets (Ember Bersama), and cross-app search.`,
    `- [VZ Data Workspace Drive](https://${DATA_SUBDOMAIN_HOST}/): Advanced native file manager, folder hierarchy, Shared Buckets, and R2 next-gen asset & font gallery.`,
    `- [VZ Cite Academic Reference Manager](https://${CITE_SUBDOMAIN_HOST}/): DOI/Crossref & Mendeley integration, BibTeX (.bib) and RIS (.ris) library management, and APA 7th/IEEE/Harvard/Chicago/MLA/Vancouver citation formatting.`,
    `- [VZ ANF Internal Encryption Vault](https://${ANF_SUBDOMAIN_HOST}/): Client-side AES-256-GCM & PBKDF2-SHA256 (310,000 iterations) encrypted container vault (.anf) for VZ Desk documents, distinct from external vault.vz.gay.`,
    `- [VZ View Open Publication Directory](https://${UGC_CANONICAL_HOST}/): Canonical public reading & open-access publication portal (alias: https://pub.vz.gay/).`,
    '',
    '## 17 Dedicated Application Subdomains',
    '',
  ];

  for (const app of VZ_DESK_SUITE_APPS) {
    lines.push(
      `- [${app.name.en} (${app.domain})](https://${app.domain}/): ${app.reference.en} — ${app.description.en}`
    );
  }

  lines.push(
    '',
    '## Machine-Readable Discovery & Legal Endpoints',
    '',
    `- [Sitemap XML](https://${DESK_HUB_HOST}/sitemap.xml)`,
    `- [LLMs Summary (/llms.txt)](https://${DESK_HUB_HOST}/llms.txt)`,
    `- [LLMs Full Specification (/llms-full.txt)](https://${DESK_HUB_HOST}/llms-full.txt)`,
    `- [LLVM Alias (/llvm.txt)](https://${DESK_HUB_HOST}/llvm.txt)`,
    `- [LLVM Full Alias (/llvm-full.txt)](https://${DESK_HUB_HOST}/llvm-full.txt)`,
    `- [Release Changelog](https://${DESK_HUB_HOST}/changelog)`,
    `- [Terms of Service](https://${DESK_HUB_HOST}/legal/terms)`,
    `- [Privacy Policy (UU PDP)](https://${DESK_HUB_HOST}/legal/privacy)`,
    `- [Storage & Data Transparency](https://${DESK_HUB_HOST}/legal/storage)`
  );

  if (isFull) {
    lines.push(
      '',
      '## Supported Open Standards & Native Container Formats',
      '',
      '- **OpenDocument & Office Interoperability**: LibreOffice / OpenDocument (`.odt`, `.ods`, `.odp`, `.odg`, `.odf` MathML), Microsoft Office (`.doc`, `.docx` import, `.xls`, `.xlsx` import, `.ppt`/`.pptx` import, `.rtf`, `.one.html` / `.mht` OneNote), Markdown (`.md`), CSV (`.csv` with formula injection protection), and print-ready A4 PDF.',
      '- **3D, Vector, Media & Academic Formats**: Wavefront 3D (`.obj`), stereolithography 3D printing (`.stl`), Stanford Polygon (`.ply`), scalable vector graphics (`.svg`), animated GIF89a (`.gif`), video containers (`.mp4`, `.webm`, `.mpeg`, `.3gp`), academic references (`.bib` BibTeX, `.ris` RIS), and address book contacts (`.vcf` vCard 3.0).',
      '- **Native VZ Desk Packages & Encrypted Vaults**: Portable ZIP-based `.vz*` packages (`.vzdoc`, `.vzsheet`, `.vzslide`, `.vzform`, `.vzdiary`, `.vzpress`, `.vzflow`, `.vzdraw`, `.vzcraft`, `.vzdesign`, `.vzmotion`, `.vzmath`, `.vzekon`, `.vzmetric`, `.vzchat`, `.vzgroup`, `.vzcontact`, `.vzcite`), `.vzdesk` shortcuts, and zero-knowledge `.anf` encrypted containers.',
      '',
      '## Client Architecture & Memory Efficiency',
      '',
      '- **Subdomain Isolation**: Visiting any dedicated `<app>.vz.gay` subdomain isolates the file view, contextual sidebar tools, Recycle Bin, and Shared With Me view strictly to that application, while `desk.vz.gay` serves as the unified cross-app Hub.',
      '- **Hardware-Adaptive RAM & Garbage Collection**: Automatically detects client device memory and CPU concurrency to maintain an adaptive LRU cache (2 to 10 hydrated documents in RAM) and reclaims memory from inactive documents and background browser tabs.',
      '- **Copy-on-Write (CoW) Revision History**: Content-addressable SHA-256 deduplication and delta revision chains with standalone read-only snapshot preview.'
    );

    if (published.length > 0) {
      lines.push('', `## Public Open-Access Publications on ${UGC_CANONICAL_HOST}`, '');
      for (const doc of published.slice(0, 100)) {
        const slug = doc.sharing.publish!.slug;
        const pubTitle = doc.sharing.publish?.seoTitle || doc.title;
        const pubDesc = extractDocPreviewDescription(doc, 'en');
        lines.push(
          `- [${pubTitle}](https://${UGC_CANONICAL_HOST}/${slug}) (${doc.type.toUpperCase()} by ${doc.ownerName}): ${pubDesc}`
        );
      }
    }
  }

  lines.push(
    '',
    `---`,
    `Generated by VZ Desk Discovery Engine (${variant}${isFull ? '-full' : ''}.txt) · https://${DESK_HUB_HOST}`
  );

  return lines.join('\n');
}
