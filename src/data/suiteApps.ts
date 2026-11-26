import type { VzDeskSuiteApp } from '../types/desk';

export const VZ_DESK_SUITE_APPS: VzDeskSuiteApp[] = [
  // Documents & Publishing (6)
  {
    id: 'desk-docs',
    docType: 'docs',
    domain: 'docs.vz.gay',
    group: 'documents_publishing',
    iconName: 'file-text',
    name: { id: 'VZ Docs', en: 'VZ Docs' },
    reference: {
      id: 'Pengolah Kata & Dokumen (Ekspor DOC, PDF, MD)',
      en: 'Word Processor & Documents (Export DOC, PDF, MD)',
    },
    description: {
      id: 'Pengolah kata kolaboratif real-time berbasis Markdown ringan dengan pratinjau langsung, ekspor DOC/HTML/PDF, publikasi artikel view.vz.gay, dan arsip terenkripsi AES-256 .enc.',
      en: 'Real-time collaborative Markdown word processor with live preview, DOC/HTML/PDF export, view.vz.gay article publishing, and AES-256 .enc vaults.',
    },
    formatNote: {
      id: 'docs.vz.gay · Sumber .md · Ekspor DOC/PDF & publikasi view.vz.gay',
      en: 'docs.vz.gay · .md source · DOC/PDF export & view.vz.gay publishing',
    },
  },
  {
    id: 'desk-sheets',
    docType: 'sheets',
    domain: 'sheets.vz.gay',
    group: 'documents_publishing',
    iconName: 'table-2',
    name: { id: 'VZ Sheets', en: 'VZ Sheets' },
    reference: {
      id: 'Lembar Kerja & Spreadsheet (Formula, CSV, XLS)',
      en: 'Spreadsheet & Tabular Data (Formulas, CSV, XLS)',
    },
    description: {
      id: 'Lembar kerja data tabular dengan mesin formula langsung (=SUM, =AVG, =MIN, =MAX, =COUNT), sinkronisasi sel real-time, serta impor/ekspor CSV dan Excel .xls.',
      en: 'High-speed tabular spreadsheet with live formula engine (=SUM, =AVG, =MIN, =MAX, =COUNT), real-time cell sync, and CSV / Excel .xls export.',
    },
    formatNote: {
      id: 'sheets.vz.gay · Formula aman · Ekspor CSV & Excel .xls',
      en: 'sheets.vz.gay · Safe formulas · CSV & Excel .xls export',
    },
  },
  {
    id: 'desk-presentations',
    docType: 'presentations',
    domain: 'presentations.vz.gay',
    group: 'documents_publishing',
    iconName: 'presentation',
    name: { id: 'VZ Presentations', en: 'VZ Presentations' },
    reference: {
      id: 'Slide Presentasi (Mode Presenter, HTML Deck, PDF)',
      en: 'Slide Decks & Presentations (Presenter Mode, HTML, PDF)',
    },
    description: {
      id: 'Pembuat slide presentasi berbasis teks polos (---) dengan mode presenter layar penuh, 3 tema editorial, dan ekspor ke dek HTML mandiri maupun PDF.',
      en: 'Plain-text (---) slide deck studio with fullscreen presenter mode, 3 editorial themes, and standalone HTML deck & PDF export.',
    },
    formatNote: {
      id: 'presentations.vz.gay · Slide (---) · Mode Presenter & HTML/PDF',
      en: 'presentations.vz.gay · (---) decks · Presenter Mode & HTML/PDF',
    },
  },
  {
    id: 'desk-forms',
    docType: 'forms',
    domain: 'forms.vz.gay',
    group: 'documents_publishing',
    iconName: 'clipboard-list',
    name: { id: 'VZ Forms', en: 'VZ Forms' },
    reference: {
      id: 'Formulir & Survei Online (Respons Live, CSV & VZ Sheets)',
      en: 'Online Forms & Surveys (Live Responses, CSV & VZ Sheets)',
    },
    description: {
      id: 'Pembuat formulir survei dan kuesioner dengan validasi otomatis yang mengalirkan respons real-time ke tabel hasil, CSV, serta konversi instan ke VZ Sheets.',
      en: 'Survey and registration builder with validation streaming real-time submissions to tabular results, CSV, and one-click VZ Sheets conversion.',
    },
    formatNote: {
      id: 'forms.vz.gay · Validasi server · Ekspor CSV & VZ Sheets',
      en: 'forms.vz.gay · Server validation · CSV & VZ Sheets export',
    },
  },
  {
    id: 'desk-diary',
    docType: 'diary',
    domain: 'diary.vz.gay',
    group: 'documents_publishing',
    iconName: 'notebook-pen',
    name: { id: 'VZ Diary', en: 'VZ Diary' },
    reference: {
      id: 'Buku Catatan & Jurnal Digital (Timeline, Tag & .anf)',
      en: 'Digital Notebooks & Journals (Timeline, Tags & .anf)',
    },
    description: {
      id: 'Ruang buku catatan multi-entri berjanggal dengan indeks suasana, tag frontmatter, ekspor Markdown, serta kunci enkripsi lokal AES-256 .anf.',
      en: 'Multi-entry dated journal and notebook with mood indexing, frontmatter tags, Markdown export, and local AES-256 .anf vault locking.',
    },
    formatNote: {
      id: 'diary.vz.gay · Jurnal berjanggal · Kunci brankas .anf',
      en: 'diary.vz.gay · Dated entries · Local .anf vault lock',
    },
  },
  {
    id: 'desk-press',
    docType: 'press',
    domain: 'press.vz.gay',
    group: 'documents_publishing',
    iconName: 'newspaper',
    name: { id: 'VZ Press', en: 'VZ Press' },
    reference: {
      id: 'Tata Letak Cetak & Buletin (Multi-Kolom, A4, Cetak PDF)',
      en: 'Desktop Publishing & Newsletters (Multi-Column, A4, Print PDF)',
    },
    description: {
      id: 'Studio tata letak publikasi desktop untuk brosur, buletin, dan edisi cetak multi-kolom dengan pratinjau halaman A4 siap cetak PDF dan publikasi view.vz.gay.',
      en: 'Desktop publishing studio for multi-column newsletters, brochures, and print editions with print-ready A4 PDF preview and view.vz.gay publishing.',
    },
    formatNote: {
      id: 'press.vz.gay · Grid 1–3 kolom · Pratinjau cetak A4 & PDF',
      en: 'press.vz.gay · 1–3 column grids · Print-ready A4 & PDF',
    },
  },

  // Visual, 3D & Diagrams (5)
  {
    id: 'desk-flowcharts',
    docType: 'flowcharts',
    domain: 'flowcharts.vz.gay',
    group: 'visual_3d',
    iconName: 'git-branch',
    name: { id: 'VZ Flowcharts', en: 'VZ Flowcharts' },
    reference: {
      id: 'Diagram Alur & Arsitektur Sistem (SVG, PNG)',
      en: 'Flowcharts & System Architecture Diagrams (SVG, PNG)',
    },
    description: {
      id: 'Kanvas node dan relasi interaktif untuk topologi Cloudflare Edge, ERD basis data, dan alur kerja sistem dengan ekspor SVG & PNG presisi.',
      en: 'Interactive node-and-edge canvas for Cloudflare Edge topologies, ERDs, and workflows with crisp SVG & PNG export.',
    },
    formatNote: {
      id: 'flowcharts.vz.gay · Kanvas SVG · Kolaborasi real-time',
      en: 'flowcharts.vz.gay · SVG canvas · Real-time sync',
    },
  },
  {
    id: 'desk-draw',
    docType: 'draw',
    domain: 'draw.vz.gay',
    group: 'visual_3d',
    iconName: 'pen-tool',
    name: { id: 'VZ Draw', en: 'VZ Draw' },
    reference: {
      id: 'Kanvas Gambar & Ilustrasi Vektor (SVG Murni)',
      en: 'Vector Drawing & Illustration Canvas (Pure SVG)',
    },
    description: {
      id: 'Kanvas vektor bebas berbasis SVG ringan untuk menyusun kotak, elips, garis, anotasi teks, palet warna kustom, serta ekspor langsung .svg.',
      en: 'Lightweight pure-SVG vector drawing studio with rectangles, ellipses, lines, text labels, color controls, and direct .svg export.',
    },
    formatNote: {
      id: 'draw.vz.gay · Vektor .svg murni · Siap publikasi view.vz.gay',
      en: 'draw.vz.gay · Pure .svg vectors · Ready for view.vz.gay',
    },
  },
  {
    id: 'desk-craft',
    docType: 'craft',
    domain: 'craft.vz.gay',
    group: 'visual_3d',
    iconName: 'box',
    name: { id: 'VZ Craft', en: 'VZ Craft' },
    reference: {
      id: 'Studio Pemodelan Objek 3D (Orbit 3D & Ekspor .obj)',
      en: '3D Object Modeling Studio (3D Orbit & .obj Export)',
    },
    description: {
      id: 'Studio pemodelan 3D parametrik berbasis browser untuk menyusun objek primitif, mengatur orbit kamera/wireframe, dan mengekspor mesh Wavefront .obj.',
      en: 'Browser-native parametric 3D studio to compose primitives, inspect orbit/wireframe projections, and export Wavefront .obj meshes.',
    },
    formatNote: {
      id: 'craft.vz.gay · Proyeksi 3D interaktif · Ekspor Wavefront .obj',
      en: 'craft.vz.gay · Interactive 3D projection · Wavefront .obj export',
    },
  },
  {
    id: 'desk-design',
    docType: 'design',
    domain: 'design.vz.gay',
    group: 'visual_3d',
    iconName: 'palette',
    name: { id: 'VZ Design', en: 'VZ Design' },
    reference: {
      id: 'Studio Desain Grafis & Poster (Layer, Preset 16:9 / 1:1 / A4)',
      en: 'Graphic Design & Poster Studio (Layers, 16:9 / 1:1 / A4)',
    },
    description: {
      id: 'Editor grafis berbasis layer untuk poster, kartu media sosial, dan banner OpenGraph dengan kontrol opasitas, radius, dan ekspor SVG siap Cloudflare Images.',
      en: 'Layer-based graphic editor for posters, social cards, and OpenGraph banners with opacity/radius controls and Cloudflare Images-ready SVG export.',
    },
    formatNote: {
      id: 'design.vz.gay · Kanvas multi-layer · Ekspor SVG & R2/Images',
      en: 'design.vz.gay · Multi-layer canvas · SVG & R2/Images export',
    },
  },
  {
    id: 'desk-motion',
    docType: 'motion',
    domain: 'motion.vz.gay',
    group: 'visual_3d',
    iconName: 'clapperboard',
    name: { id: 'VZ Motion', en: 'VZ Motion' },
    reference: {
      id: 'Studio Animasi Timeline Keyframe (Play/Scrub & SVG Animasi)',
      en: 'Keyframe Timeline Animation Studio (Play/Scrub & Animated SVG)',
    },
    description: {
      id: 'Pembuat motion graphics berbasis keyframe awal-akhir dengan pratinjau putar real-time, scrubbing timeline, dan ekspor SVG animasi mandiri.',
      en: 'Start-to-end keyframe motion studio with live playback, timeline scrubbing, and standalone animated SVG export.',
    },
    formatNote: {
      id: 'motion.vz.gay · Keyframe real-time · Ekspor SVG animasi',
      en: 'motion.vz.gay · Real-time keyframes · Animated SVG export',
    },
  },

  // Analytics & Quantitative (3)
  {
    id: 'desk-math',
    docType: 'math',
    domain: 'math.vz.gay',
    group: 'analytics_math',
    iconName: 'calculator',
    name: { id: 'VZ Math', en: 'VZ Math' },
    reference: {
      id: 'Kalkulator Ilmiah & Plotter Fungsi (Zero-Eval Engine)',
      en: 'Scientific Calculator & Function Plotter (Zero-Eval Engine)',
    },
    description: {
      id: 'Lembar perhitungan ilmiah aman tanpa eval dengan dukungan trigonometri, logaritma, konstanta pi/e, serta grafik kurva fungsi f(x) SVG interaktif.',
      en: 'Safe zero-eval scientific notebook supporting trigonometry, logarithms, pi/e constants, and live interactive SVG f(x) curve plotting.',
    },
    formatNote: {
      id: 'math.vz.gay · Parser aman & grafik f(x) · Ekspor CSV',
      en: 'math.vz.gay · Safe parser & f(x) plot · CSV export',
    },
  },
  {
    id: 'desk-ekonometrics',
    docType: 'ekonometrics',
    domain: 'ekonometrics.vz.gay',
    group: 'analytics_math',
    iconName: 'trending-up',
    name: { id: 'VZ Ekonometrics', en: 'VZ Ekonometrics' },
    reference: {
      id: 'Analisis Ekonometrika & Regresi OLS (R², Scatter, CSV)',
      en: 'Econometrics & OLS Regression (R², Scatter Plot, CSV)',
    },
    description: {
      id: 'Ruang kerja statistik untuk regresi linier OLS, koefisien korelasi Pearson r, R², galat baku, tabel residual, dan plot sebaran interaktif.',
      en: 'Statistical workbench computing OLS linear regression, Pearson r, R², standard error, residual tables, and live scatter charts.',
    },
    formatNote: {
      id: 'ekonometrics.vz.gay · Regresi OLS live · Ekspor dataset CSV',
      en: 'ekonometrics.vz.gay · Live OLS regression · CSV dataset export',
    },
  },
  {
    id: 'desk-metrics',
    docType: 'metrics',
    domain: 'metrics.vz.gay',
    group: 'analytics_math',
    iconName: 'bar-chart-3',
    name: { id: 'VZ Metrics', en: 'VZ Metrics' },
    reference: {
      id: 'Analitik Trafik Web & Publikasi view.vz.gay (Analytics Engine)',
      en: 'Web Traffic & view.vz.gay Publication Analytics',
    },
    description: {
      id: 'Dasbor analitik kunjungan halaman publik view.vz.gay & pub.vz.gay, tren pembaca harian, sumber rujukan, dan ekspor laporan CSV.',
      en: 'Privacy-first analytics dashboard tracking view.vz.gay & pub.vz.gay readership trends, top UGC pages, referrers, and CSV reports.',
    },
    formatNote: {
      id: 'metrics.vz.gay · Cloudflare Analytics Engine · Ekspor CSV',
      en: 'metrics.vz.gay · Cloudflare Analytics Engine · CSV export',
    },
  },

  // Communication & People (3)
  {
    id: 'desk-chat',
    docType: 'chat',
    domain: 'chat.vz.gay',
    group: 'communication',
    iconName: 'message-square',
    name: { id: 'VZ Chat', en: 'VZ Chat' },
    reference: {
      id: 'Pesan Instan & Kanal Kolaborasi Tim (Durable Objects WS)',
      en: 'Instant Messaging & Team Channels (Durable Objects WS)',
    },
    description: {
      id: 'Kanal diskusi proyek dan pesan real-time berbasis WebSocket / Durable Objects dengan kemampuan menautkan dokumen VZ Desk secara langsung.',
      en: 'Real-time project channels powered by WebSockets / Durable Objects with direct VZ Desk document links.',
    },
    formatNote: {
      id: 'chat.vz.gay · WebSocket real-time · Terhubung ke mail.vz.gay',
      en: 'chat.vz.gay · Real-time WebSocket · Bridged with mail.vz.gay',
    },
  },
  {
    id: 'desk-groups',
    docType: 'groups',
    domain: 'groups.vz.gay',
    group: 'communication',
    iconName: 'users',
    name: { id: 'VZ Groups', en: 'VZ Groups' },
    reference: {
      id: 'Milis, Grup Tim & Kebijakan ACL Email SSO (D1 + Auth0)',
      en: 'Team Groups & Auth0 SSO Email ACL Policies (D1 + Auth0)',
    },
    description: {
      id: 'Pengelolaan grup anggota berbasis email login SSO Auth0 yang langsung terintegrasi dengan modal berbagi dokumen di seluruh 17 aplikasi.',
      en: 'Auth0 SSO email-based team groups directly selectable inside the sharing modal across all 17 applications.',
    },
    formatNote: {
      id: 'groups.vz.gay · Grup ACL SSO · Sinkron ke modal berbagi',
      en: 'groups.vz.gay · SSO ACL groups · Synced to Share modal',
    },
  },
  {
    id: 'desk-contacts',
    docType: 'contacts',
    domain: 'contacts.vz.gay',
    group: 'communication',
    iconName: 'contact',
    name: { id: 'VZ Contacts', en: 'VZ Contacts' },
    reference: {
      id: 'Buku Alamat & Direktori Email SSO (.vcf vCard 3.0 & CSV)',
      en: 'Address Book & SSO Email Directory (.vcf vCard 3.0 & CSV)',
    },
    description: {
      id: 'Buku alamat organisasi yang memisahkan email SSO login (untuk berbagi dokumen) dan alamat @imy.li, mendukung impor/ekspor standar terbuka vCard (.vcf).',
      en: 'Directory separating Auth0 SSO login emails (for document sharing) from @imy.li addresses with standard vCard (.vcf) import/export.',
    },
    formatNote: {
      id: 'contacts.vz.gay · vCard 3.0 (.vcf) · Autocomplete berbagi SSO',
      en: 'contacts.vz.gay · vCard 3.0 (.vcf) · SSO sharing autocomplete',
    },
  },
];

