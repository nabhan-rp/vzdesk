import type { Language } from '../types/desk';

export type ChangelogCategory = 'all' | 'apps' | 'publishing' | 'sync' | 'legal_infra';

export interface ChangelogEntry {
  version: string;
  date: string;
  stage: 'under_development' | 'prototype';
  category: Exclude<ChangelogCategory, 'all'>;
  title: Record<Language, string>;
  summary: Record<Language, string>;
  changes: Record<Language, string[]>;
}

export interface RoadmapItem {
  id: string;
  status: Record<Language, string>;
  title: Record<Language, string>;
  detail: Record<Language, string>;
}

export const CURRENT_DEV_VERSION = 'v0.6.0-dev';

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    version: 'v0.6.0-dev',
    date: '2026-11-27',
    stage: 'under_development',
    category: 'legal_infra',
    title: {
      id: 'Galeri 35+ Template, VZ Cite (cite.vz.gay), Optimasi Mobile Safe-Area, Auth0 JWT Middleware & Kunci PIN 3-Mode VZ Vault',
      en: '35+ Template Gallery, VZ Cite (cite.vz.gay), Mobile Safe-Area UX, Auth0 JWT Middleware & 3-Mode VZ Vault PIN Lock',
    },
    summary: {
      id: 'Peningkatan produktivitas menyeluruh di seluruh 17 aplikasi VZ Desk beserta penguatan keamanan Auth0 JWT RS256, responsivitas lintas User Agent mobile, banner In-App Browser, serta penguncian PIN opt-in 3 mode pada Brankas .anf.',
      en: 'Comprehensive productivity upgrade across all 17 VZ Desk apps paired with Auth0 RS256 JWT verification middleware, cross-User-Agent mobile safe-area layout, In-App Browser SSO guidance, and opt-in 3-mode PIN protection for the .anf Vault.',
    },
    changes: {
      id: [
        'Galeri Template khusus (35+ template lintas 17 aplikasi), tata letak halaman Word-style (A4/Letter, Nomor Halaman/Tanpa Halaman, Sampul, Mail Merge), penguncian cerdas ekspor .md saat dokumen kompleks, kompresi media WebP/AVIF/JPEG XL ketat, konversi otomatis berkas MS Office & LibreOffice, serta meteran penyimpanan per-file & total per-pengguna.',
        'Manajer Referensi VZ Cite (cite.vz.gay) dengan pencarian DOI Crossref, integrasi Mendeley Cloud API, ekspor BibTeX/RIS, serta sinergi ekosistem ke portal OJS journal.vz.gay (Coming Soon).',
        'Optimasi layout mobile safe-area (env(safe-area-inset-*), 100dvh fallback) lintas User Agent serta Banner In-App Browser + panduan langsung pada tombol Login SSO untuk WhatsApp, Instagram, TikTok, Discord, Telegram, Shopee, Gojek, Grab, dan WebView lainnya.',
        'Verifikasi terpusat Auth0 JWT (RS256 JWKS + validasi issuer/audience/exp/nbf & fallback dev lokal khusus localhost) pada Cloudflare Worker dan Express, serta kunci PIN opt-in 3 mode pada VZ Vault (PBKDF2-SHA256 150.000 iterasi, auto-lock 1/5/15 menit, kunci saat pindah tab, dan auto-reset setelah 5 kali salah).',
      ],
      en: [
        'Dedicated Template Gallery (35+ templates across all 17 apps), Word-style Page Layout (A4/Letter, Page Numbers/Pageless, Cover, Mail Merge), smart .md export lock for complex documents, strict WebP/AVIF/JPEG XL media compression, automatic MS Office & LibreOffice conversion, and per-file + per-user storage meters.',
        'VZ Cite (cite.vz.gay) Reference Manager featuring Crossref DOI lookup, Mendeley Cloud API integration, BibTeX/RIS export, and ecosystem synergy with the upcoming journal.vz.gay OJS portal.',
        'Cross-User-Agent mobile safe-area layout optimization (env(safe-area-inset-*), 100dvh fallbacks) plus top In-App Browser banner and inline SSO guidance on Login buttons for WhatsApp, Instagram, TikTok, Discord, Telegram, Shopee, Gojek, Grab, and embedded WebViews.',
        'Centralized Auth0 JWT verification middleware (RS256 JWKS with issuer/audience/exp/nbf enforcement and strict localhost-only dev fallback) across Cloudflare Worker and Express, plus opt-in 3-mode VZ Vault PIN protection (PBKDF2-SHA256 150,000 iterations, 1/5/15-min auto-lock, tab-switch lock, and 5-attempt auto-reset).',
      ],
    },
  },
  {
    version: 'v0.5.0-dev',
    date: '2026-11-26',
    stage: 'under_development',
    category: 'apps',
    title: {
      id: 'Brankas Universal .anf (12-Kata + PIN, ZIP Ganda, Polyglot) & Kesiapan Staging',
      en: 'Universal .anf Vault (12-Word + PIN, Double-Encrypted ZIP, Polyglot) & Staging Readiness',
    },
    summary: {
      id: 'Menghadirkan format enkripsi universal .anf (Advanced/Archival Neural File) untuk seluruh 17 jenis berkas, bundel multi-file ZIP, dan kontainer Polyglot, serta pembersihan antarmuka publik menjelang tahap staging.',
      en: 'Introduced the universal .anf (Advanced/Archival Neural File) encryption format across all 17 file types, multi-file ZIP archives, and Polyglot containers, paired with public UI hardening ahead of staging.',
    },
    changes: {
      id: [
        'Brankas Enkripsi .anf sisi klien (AES-256-GCM + PBKDF2-SHA256) dengan dukungan Kunci Utama 12-Kata + PIN lokal maupun Passphrase kustom.',
        'Dukungan enkripsi multi-file menjadi bundel ZIP terenkripsi ganda serta kontainer Polyglot .anf (media pembawa + muatan terenkripsi) dengan kompatibilitas dekripsi berkas lama .cvp dan .enc.',
        'Halaman khusus Brankas .anf di Sidebar dan modal cepat di TopBar untuk enkripsi maupun pemulihan dokumen secara langsung.',
        'Penyederhanaan antarmuka publik dan contoh dokumen awal yang bersih untuk persiapan rilis tahap staging.',
      ],
      en: [
        'Client-side .anf Vault (AES-256-GCM + PBKDF2-SHA256) supporting 12-Word Master Phrase + local PIN as well as custom passphrases.',
        'Multi-file double-encrypted ZIP bundling and Polyglot .anf containers (carrier media + encrypted payload) with full decryption compatibility for legacy .cvp and .enc files.',
        'Dedicated .anf Vault workspace page in the Sidebar plus quick-access modal in the TopBar for instant encryption and restoration.',
        'Cleaned public-facing copy and workspace starter documents ahead of staging deployment.',
      ],
    },
  },
  {
    version: 'v0.4.0-dev',
    date: '2026-11-25',
    stage: 'under_development',
    category: 'legal_infra',
    title: {
      id: 'Identitas Brand Ekosistem, Pusat Legal Lengkap & Changelog Dev',
      en: 'Platform Brand Identity Footer, Legal Compliance Center & Dev Changelog',
    },
    summary: {
      id: 'Menyelaraskan identitas hukum PT Galeri Langkah Bahagia Yuwana (galbay), sponsor JajanServer, kepatuhan TLD .gay & ccTLD .li, serta transparansi penyimpanan Cloudflare, VikingFiles, dan Auth0.',
      en: 'Aligned legal identity for PT Galeri Langkah Bahagia Yuwana (galbay), JajanServer sponsorship, .gay TLD & .li ccTLD compliance, and Cloudflare, VikingFiles, and Auth0 storage transparency.',
    },
    changes: {
      id: [
        'Menambahkan footer identitas brand konsisten pada Workspace Hub, Katalog 17 Aplikasi, Sinkronisasi Galbay, Direktori view.vz.gay, dan pembaca publik (disembunyikan di kanvas editor agar tetap lapang).',
        'Menghadirkan halaman khusus Syarat & Ketentuan (hukum RI, UU ITE, PSE Komdigi, TLD .gay GoDaddy Registry, ccTLD .li SWITCH Registry), Kebijakan Privasi (UU PDP No. 27/2022), serta Matriks Penyimpanan & Sub-Prosesor.',
        'Menambahkan formulir Laporan Abuse, DMCA & Permintaan UU PDP tervalidasi dengan penerbitan tiket referensi otomatis.',
        'Menambahkan halaman Changelog berstatus Under Development beserta filter kategori dan peta jalan pengembangan aktif.',
      ],
      en: [
        'Added a consistent brand identity footer across Workspace Hub, 17-App Catalog, Galbay Sync, view.vz.gay Directory, and Public Viewer while keeping the active document editor uncluttered.',
        'Launched dedicated Terms of Service (Indonesian law, UU ITE, Komdigi PSE, .gay GoDaddy Registry, .li SWITCH Registry), Privacy Policy (UU PDP No. 27/2022), and Storage & Sub-Processors Matrix pages.',
        'Built a validated Abuse, DMCA & UU PDP reporting form with instant reference ticket ID generation.',
        'Introduced the transparent Under Development Changelog with category filters and active product roadmap.',
      ],
    },
  },
  {
    version: 'v0.3.0-dev',
    date: '2026-11-24',
    stage: 'under_development',
    category: 'publishing',
    title: {
      id: 'Berbagi 4-Tier (SSO Email ACL, No-Index /s/) & Publikasi UGC view.vz.gay',
      en: '4-Tier Sharing (SSO Email ACL, No-Index /s/) & Indexed view.vz.gay UGC',
    },
    summary: {
      id: 'Kontrol privasi penuh dari Privat, Email SSO Auth0, tautan rahasia noindex, hingga publikasi SEO terindeks lintas seluruh 17 tipe berkas di view.vz.gay dan alias pub.vz.gay.',
      en: 'Full visibility control spanning Private, Auth0 SSO Email ACL, noindex secret links, and search-indexed UGC publishing across all 17 file types on view.vz.gay and pub.vz.gay.',
    },
    changes: {
      id: [
        'Penegakan akses berbasis email login SSO Auth0 (bukan alias @imy.li) serta integrasi pemilihan cepat dari VZ Contacts dan VZ Groups.',
        'Tautan rahasia /s/<token> dengan header otomatis X-Robots-Tag: noindex, nofollow, noarchive dan sanitasi data pribadi pemilik.',
        'Publikasi UGC terindeks di view.vz.gay (kanonis) dan pub.vz.gay (alias addon) lengkap dengan meta OpenGraph, JSON-LD Schema.org, /sitemap.xml, dan /robots.txt.',
      ],
      en: [
        'Auth0 SSO login email ACL enforcement (distinct from @imy.li aliases) with quick-pick selectors from VZ Contacts and VZ Groups.',
        'Unlisted secret links at /s/<token> with automatic X-Robots-Tag: noindex, nofollow, noarchive headers and owner PII stripping.',
        'Search-indexed UGC publishing at view.vz.gay (canonical) and pub.vz.gay (addon alias) with OpenGraph, Schema.org JSON-LD, /sitemap.xml, and /robots.txt.',
      ],
    },
  },
  {
    version: 'v0.2.0-dev',
    date: '2026-11-22',
    stage: 'under_development',
    category: 'sync',
    title: {
      id: 'Sinkronisasi Galbay SSO (VZ Links, VZ Files, VZ Mail) & Panel Akun SSO',
      en: 'Galbay SSO Sync (VZ Links, VZ Files, VZ Mail) & Unified SSO Account Panel',
    },
    summary: {
      id: 'Menampilkan data VZ Links, VZ Files, dan VZ Mail dalam satu akun Galbay SSO secara mulus langsung dari ruang kerja VZ Desk.',
      en: 'Brings VZ Links, VZ Files, and VZ Mail together under one Galbay SSO account seamlessly inside the VZ Desk workspace.',
    },
    changes: {
      id: [
        'Integrasi lintas layanan terverifikasi Galbay SSO untuk menampilkan shortlink VZ Links, riwayat transfer VZ Files, dan pesan VZ Mail.',
        'Pemendek tautan satu-klik ke imy.li/s/ langsung dari modal Berbagi dan impor referensi berkas VZ Files ke VZ Docs.',
        'Panel Akun SSO terpadu untuk mengelola autentikasi Auth0 (accounts.vz.gay), profil kolaborator, dan status layanan terhubung.',
      ],
      en: [
        'Galbay SSO cross-service integration surfacing VZ Links shortlinks, VZ Files transfer history, and VZ Mail messages.',
        'One-click imy.li/s/ shortlink creation from the Share modal and direct VZ Files reference import into VZ Docs.',
        'Unified SSO Account Panel for managing Auth0 sign-in (accounts.vz.gay), collaborator profiles, and connected services.',
      ],
    },
  },
  {
    version: 'v0.1.0-dev',
    date: '2026-11-20',
    stage: 'prototype',
    category: 'apps',
    title: {
      id: 'Fondasi 17 Aplikasi Hybrid VZ Desk & Kolaborasi Real-Time',
      en: '17-App Hybrid VZ Desk Foundation & Real-Time Collaboration',
    },
    summary: {
      id: 'Implementasi awal seluruh 17 aplikasi VZ Desk yang berjalan pada hub desk.vz.gay maupun subdomain khusus masing-masing.',
      en: 'Initial implementation of all 17 VZ Desk applications running both inside desk.vz.gay and on dedicated subdomains.',
    },
    changes: {
      id: [
        'Seluruh 17 aplikasi aktif: Docs, Sheets, Presentations, Forms, Diary, Press, Flowcharts, Draw, Craft 3D, Design, Motion, Math, Ekonometrics (OLS), Metrics, Chat, Groups, dan Contacts (vCard).',
        'Kolaborasi real-time berbasis WebSocket, ekspor format terbuka (.md, .csv, .svg, .obj, .vcf), dan dukungan enkripsi sisi klien.',
      ],
      en: [
        'All 17 interactive apps live: Docs, Sheets, Presentations, Forms, Diary, Press, Flowcharts, Draw, Craft 3D, Design, Motion, Math, Ekonometrics (OLS), Metrics, Chat, Groups, and Contacts (vCard).',
        'Real-time WebSocket collaboration, open-format exports (.md, .csv, .svg, .obj, .vcf), and client-side encryption support.',
      ],
    },
  },
];

export const ACTIVE_ROADMAP: RoadmapItem[] = [
  {
    id: 'prod-launch',
    status: { id: 'Dalam Persiapan', en: 'In Preparation' },
    title: {
      id: 'Peluncuran Produksi Penuh (17 Subdomain + view.vz.gay)',
      en: 'Full Production Launch (17 Subdomains + view.vz.gay)',
    },
    detail: {
      id: 'Aktivasi domain penuh untuk desk.vz.gay, 17 subdomain aplikasi, view.vz.gay, dan pub.vz.gay setelah tahap uji staging selesai.',
      en: 'Full custom-domain activation for desk.vz.gay, all 17 app subdomains, view.vz.gay, and pub.vz.gay following staging verification.',
    },
  },
  {
    id: 'central-account-portal',
    status: { id: 'Direncanakan', en: 'Planned' },
    title: {
      id: 'Portal Manajemen Akun Terpusat Ekosistem vz.gay',
      en: 'Centralized vz.gay Ecosystem Account Portal',
    },
    detail: {
      id: 'Menghubungkan Panel Akun SSO dengan portal profil terpusat PT Galeri Langkah Bahagia Yuwana untuk pengelolaan sesi lintas layanan.',
      en: 'Connecting the SSO Account Panel with the centralized profile portal operated by PT Galeri Langkah Bahagia Yuwana.',
    },
  },
  {
    id: 'abuse-moderation-queue',
    status: { id: 'Dalam Pengembangan', en: 'In Progress' },
    title: {
      id: 'Antrean Moderasi UGC Otomatis & Notifikasi Email abuse@imy.li',
      en: 'Automated UGC Moderation Queue & abuse@imy.li Email Relay',
    },
    detail: {
      id: 'Peningkatan alur penanganan laporan kepatuhan .gay, .li, DMCA, dan permintaan UU PDP secara otomatis.',
      en: 'Streamlined automated compliance workflows for .gay, .li, DMCA, and UU PDP subject requests.',
    },
  },
];
