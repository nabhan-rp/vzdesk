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
      id: 'Pengolah Kata & Dokumen (Ekspor ODT, DOC, RTF, PDF, MD)',
      en: 'Word Processor & Documents (Export ODT, DOC, RTF, PDF, MD)',
    },
    description: {
      id: 'Pengolah kata kolaboratif real-time dengan template siap pakai, pratinjau langsung, ekspor OpenDocument (.odt), Word (.doc), RTF, HTML, dan PDF, publikasi artikel view.vz.gay, serta brankas terenkripsi .anf.',
      en: 'Real-time collaborative word processor with built-in templates, live preview, OpenDocument (.odt), Word (.doc), RTF, HTML, and PDF export, view.vz.gay article publishing, and .anf encrypted vaults.',
    },
    formatNote: {
      id: 'docs.vz.gay · Sumber .md · Ekspor .odt / .doc / .rtf / PDF',
      en: 'docs.vz.gay · .md source · .odt / .doc / .rtf / PDF export',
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
      id: 'Lembar Kerja & Spreadsheet (Formula, ODS, XLS, CSV)',
      en: 'Spreadsheet & Tabular Data (Formulas, ODS, XLS, CSV)',
    },
    description: {
      id: 'Lembar kerja data tabular dengan mesin formula langsung (=SUM, =AVG, =MIN, =MAX, =COUNT), template anggaran & inventaris, sinkronisasi sel real-time, serta impor/ekspor CSV, LibreOffice Calc (.ods), dan Excel (.xls).',
      en: 'High-speed tabular spreadsheet with live formula engine (=SUM, =AVG, =MIN, =MAX, =COUNT), budget & inventory templates, real-time cell sync, and CSV, LibreOffice Calc (.ods), and Excel (.xls) export.',
    },
    formatNote: {
      id: 'sheets.vz.gay · Formula aman · Ekspor .ods / .xls / .csv',
      en: 'sheets.vz.gay · Safe formulas · .ods / .xls / .csv export',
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
      id: 'Slide Presentasi (Mode Presenter, ODP, HTML Deck, PDF)',
      en: 'Slide Decks & Presentations (Presenter Mode, ODP, HTML, PDF)',
    },
    description: {
      id: 'Pembuat slide presentasi dengan mode presenter layar penuh, 3 tema editorial, template pitch deck & kuliah, serta ekspor ke LibreOffice Impress (.odp), dek HTML mandiri, maupun PDF.',
      en: 'Slide deck studio with fullscreen presenter mode, 3 editorial themes, pitch deck & lecture templates, and LibreOffice Impress (.odp), standalone HTML deck, and PDF export.',
    },
    formatNote: {
      id: 'presentations.vz.gay · Slide (---) · Ekspor .odp / HTML / PDF',
      en: 'presentations.vz.gay · (---) decks · .odp / HTML / PDF export',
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
      id: 'Formulir & Survei Online (Tautan forms.vz.gay, CSV & VZ Sheets)',
      en: 'Online Forms & Surveys (forms.vz.gay Links, CSV & VZ Sheets)',
    },
    description: {
      id: 'Pembuat formulir survei, pendaftaran acara, dan kuesioner dengan tautan responden khusus di forms.vz.gay, validasi otomatis, ekspor CSV/ODS, serta konversi instan ke VZ Sheets.',
      en: 'Survey, event registration, and questionnaire builder with dedicated forms.vz.gay respondent links, validation, CSV/ODS export, and one-click VZ Sheets conversion.',
    },
    formatNote: {
      id: 'forms.vz.gay · Tautan responden langsung · CSV, .ods & VZ Sheets',
      en: 'forms.vz.gay · Direct respondent links · CSV, .ods & VZ Sheets',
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
      id: 'Buku Catatan & Jurnal Digital (Ekspor PDF, MS OneNote & ODT)',
      en: 'Digital Notebooks & Journals (Export PDF, MS OneNote & ODT)',
    },
    description: {
      id: 'Ruang buku catatan multi-entri bertanggal dengan indeks suasana, tag topik, pencarian entri, serta unduhan dalam bentuk PDF, paket Microsoft OneNote (.one.html / .mht), LibreOffice (.odt), Markdown, dan brankas .anf.',
      en: 'Multi-entry dated journal and notebook with mood indexing, tags, entry search, and exports to PDF, Microsoft OneNote (.one.html / .mht), LibreOffice (.odt), Markdown, and .anf vaults.',
    },
    formatNote: {
      id: 'diary.vz.gay · Ekspor PDF, MS OneNote (.one.html), .odt & .md',
      en: 'diary.vz.gay · Export PDF, MS OneNote (.one.html), .odt & .md',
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
      id: 'Tata Letak Cetak & Buletin (Multi-Kolom, A4, PDF & ODT)',
      en: 'Desktop Publishing & Newsletters (Multi-Column, A4, PDF & ODT)',
    },
    description: {
      id: 'Studio tata letak publikasi desktop untuk brosur, buletin, dan edisi cetak multi-kolom dengan pratinjau halaman A4 siap cetak PDF, ekspor OpenDocument (.odt), dan publikasi view.vz.gay.',
      en: 'Desktop publishing studio for multi-column newsletters, brochures, and print editions with print-ready A4 PDF preview, OpenDocument (.odt) export, and view.vz.gay publishing.',
    },
    formatNote: {
      id: 'press.vz.gay · Grid 1–3 kolom · Cetak A4 PDF & .odt',
      en: 'press.vz.gay · 1–3 column grids · Print A4 PDF & .odt',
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
      id: 'Diagram Alur & Arsitektur Sistem (SVG, PNG, ODG)',
      en: 'Flowcharts & Process Architecture Diagrams (SVG, PNG, ODG)',
    },
    description: {
      id: 'Kanvas node dan relasi interaktif untuk diagram alur proses, struktur organisasi, ERD basis data, dan alur kerja sistem dengan ekspor SVG, PNG, serta LibreOffice Draw (.odg).',
      en: 'Interactive node-and-edge canvas for process flowcharts, org charts, ERDs, and workflows with crisp SVG, PNG, and LibreOffice Draw (.odg) export.',
    },
    formatNote: {
      id: 'flowcharts.vz.gay · Diagram interaktif · Ekspor .svg, .png & .odg',
      en: 'flowcharts.vz.gay · Interactive diagrams · .svg, .png & .odg export',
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
      id: 'Studio Gambar Vektor & Kuas Bebas (SVG, PNG, LibreOffice ODG)',
      en: 'Vector Illustration & Freehand Brush Studio (SVG, PNG, ODG)',
    },
    description: {
      id: 'Studio menggambar vektor dan ilustrasi dengan kuas bebas (freehand brush), konektor panah, bentuk geometris, palet warna lengkap, geser-dan-ubah-ukuran langsung di kanvas, serta ekspor .svg, .png, dan LibreOffice Draw (.odg).',
      en: 'Vector drawing and illustration studio with freehand brush, connectors, geometric shapes, rich color palettes, canvas drag-and-resize, and .svg, .png, and LibreOffice Draw (.odg) export.',
    },
    formatNote: {
      id: 'draw.vz.gay · Kuas & vektor interaktif · Ekspor .svg, .png & .odg',
      en: 'draw.vz.gay · Freehand & vector tools · .svg, .png & .odg export',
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
      id: 'Studio Objek 3D Interaktif (Geser Orbit 3D, OBJ, STL, PLY)',
      en: 'Interactive 3D Objects Studio (Drag Orbit, OBJ, STL, PLY)',
    },
    description: {
      id: 'Studio pemodelan 3D interaktif bergaya Windows 3D Objects / MS Office 3D: putar orbit, geser kamera (pan), dan zoom langsung memakai mouse/sentuhan, lengkap dengan preset model 3D serta ekspor Wavefront .obj, .stl (3D print), .ply, dan .svg.',
      en: 'Interactive 3D modeling studio inspired by Windows 3D Objects / MS Office 3D: drag to orbit, pan, and zoom directly with mouse or touch, complete with 3D model presets and Wavefront .obj, .stl (3D print), .ply, and .svg exports.',
    },
    formatNote: {
      id: 'craft.vz.gay · Orbit/Pan/Zoom 3D interaktif · Ekspor .obj, .stl & .ply',
      en: 'craft.vz.gay · Interactive 3D Orbit/Pan/Zoom · .obj, .stl & .ply export',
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
      id: 'Studio Desain Grafis & Edit Foto (Template, Filter, PNG/JPG/WebP/SVG)',
      en: 'Graphic Design & Photo Studio (Templates, Filters, PNG/JPG/WebP/SVG)',
    },
    description: {
      id: 'Studio desain grafis dan penyuntingan foto bergaya Canva & Adobe Online dengan koleksi template poster/sosial media, layer foto dengan filter kecerahan/kontras/saturasi/blur, tipografi, serta ekspor PNG, JPG, WebP, SVG, ODG, dan PDF.',
      en: 'Canva & Adobe Online style graphic design and photo studio with poster/social templates, photo layers with brightness/contrast/saturation/blur filters, typography controls, and PNG, JPG, WebP, SVG, ODG, and PDF export.',
    },
    formatNote: {
      id: 'design.vz.gay · Template & filter foto · Ekspor PNG, JPG, WebP, SVG & PDF',
      en: 'design.vz.gay · Templates & photo filters · PNG, JPG, WebP, SVG & PDF',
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
      id: 'Studio Animasi Keyframe (Ekspor GIF, MP4, MPEG, 3GP, WebM, SVG)',
      en: 'Keyframe Animation Studio (Export GIF, MP4, MPEG, 3GP, WebM, SVG)',
    },
    description: {
      id: 'Pembuat motion graphics berbasis keyframe dengan kurva easing, jalur gerak visual, template animasi siap pakai, serta ekspor multi-format ke animasi .gif, video .mp4, .mpeg, .3gp, .webm, dan .svg animasi.',
      en: 'Keyframe motion graphics studio with easing curves, visual motion paths, starter templates, and multi-format export to animated .gif, .mp4, .mpeg, .3gp, .webm video, and animated .svg.',
    },
    formatNote: {
      id: 'motion.vz.gay · Keyframe & easing · Ekspor .gif, .mp4, .mpeg, .3gp & .svg',
      en: 'motion.vz.gay · Keyframes & easing · .gif, .mp4, .mpeg, .3gp & .svg export',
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
      id: 'Kalkulator Ilmiah & Plotter Fungsi (Ekspor ODF MathML, SVG & CSV)',
      en: 'Scientific Calculator & Function Plotter (Export ODF MathML, SVG & CSV)',
    },
    description: {
      id: 'Lembar perhitungan ilmiah aman dengan dukungan trigonometri, logaritma, konstanta pi/e, grafik kurva fungsi f(x) interaktif, serta ekspor OpenDocument Formula (.odf / MathML) dan CSV.',
      en: 'Scientific notebook supporting trigonometry, logarithms, pi/e constants, interactive f(x) curve plotting, and OpenDocument Formula (.odf / MathML) and CSV export.',
    },
    formatNote: {
      id: 'math.vz.gay · Grafik fungsi f(x) · Ekspor .odf (MathML) & .csv',
      en: 'math.vz.gay · Interactive f(x) plot · .odf (MathML) & .csv export',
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
      id: 'Analisis Ekonometrika & Regresi OLS (R², Scatter, ODS & CSV)',
      en: 'Econometrics & OLS Regression (R², Scatter Plot, ODS & CSV)',
    },
    description: {
      id: 'Ruang kerja statistik untuk regresi linier OLS, koefisien korelasi Pearson r, R², galat baku, tabel residual, plot sebaran interaktif, serta ekspor ke LibreOffice Calc (.ods) dan CSV.',
      en: 'Statistical workbench computing OLS linear regression, Pearson r, R², standard error, residual tables, live scatter charts, and LibreOffice Calc (.ods) and CSV export.',
    },
    formatNote: {
      id: 'ekonometrics.vz.gay · Regresi OLS live · Ekspor .ods & .csv',
      en: 'ekonometrics.vz.gay · Live OLS regression · .ods & .csv export',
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
      id: 'Analitik Trafik Web & Publikasi view.vz.gay (Ekspor ODS & CSV)',
      en: 'Web Traffic & view.vz.gay Publication Analytics (ODS & CSV Export)',
    },
    description: {
      id: 'Dasbor analitik kunjungan halaman publik view.vz.gay & pub.vz.gay, tren pembaca harian, sumber rujukan, serta ekspor laporan ke CSV dan LibreOffice Calc (.ods).',
      en: 'Privacy-first analytics dashboard tracking view.vz.gay & pub.vz.gay readership trends, top UGC pages, referrers, and CSV / LibreOffice Calc (.ods) reports.',
    },
    formatNote: {
      id: 'metrics.vz.gay · Analitik pembaca publikasi · Ekspor .ods & .csv',
      en: 'metrics.vz.gay · Publication readership analytics · .ods & .csv export',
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
      id: 'Pesan Instan & Kanal Kolaborasi Tim Real-Time',
      en: 'Real-Time Instant Messaging & Team Channels',
    },
    description: {
      id: 'Kanal diskusi proyek dan pesan kolaborasi real-time dengan kemampuan menautkan dokumen VZ Desk serta mengekspor transkrip diskusi (.txt / .md / .odt).',
      en: 'Real-time project discussion channels with direct VZ Desk document links and chat transcript export (.txt / .md / .odt).',
    },
    formatNote: {
      id: 'chat.vz.gay · Diskusi tim real-time · Ekspor transkrip .txt / .odt',
      en: 'chat.vz.gay · Real-time team channels · Transcript .txt / .odt export',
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
      id: 'Manajemen Grup Tim & Hak Akses Berbagi Dokumen',
      en: 'Team Group Management & Document Sharing Permissions',
    },
    description: {
      id: 'Pengelolaan grup anggota tim berbasis email akun SSO yang langsung terintegrasi dengan pengaturan berbagi dokumen di seluruh 17 aplikasi serta ekspor daftar anggota (.csv / .ods).',
      en: 'SSO email-based team groups directly selectable inside the sharing modal across all 17 applications with member list export (.csv / .ods).',
    },
    formatNote: {
      id: 'groups.vz.gay · Grup kolaborasi tim · Sinkron ke modal berbagi',
      en: 'groups.vz.gay · Team sharing groups · Synced to Share modal',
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
      id: 'Buku Alamat & Direktori Kontak (.vcf vCard 3.0, CSV & ODS)',
      en: 'Address Book & Contact Directory (.vcf vCard 3.0, CSV & ODS)',
    },
    description: {
      id: 'Buku alamat organisasi yang memisahkan email akun SSO (untuk berbagi dokumen) dan alamat @imy.li, mendukung impor/ekspor standar terbuka vCard (.vcf), CSV, serta LibreOffice Calc (.ods).',
      en: 'Directory separating SSO login emails (for document sharing) from @imy.li addresses with standard vCard (.vcf), CSV, and LibreOffice Calc (.ods) import/export.',
    },
    formatNote: {
      id: 'contacts.vz.gay · vCard 3.0 (.vcf), .csv & .ods · Autocomplete berbagi',
      en: 'contacts.vz.gay · vCard 3.0 (.vcf), .csv & .ods · Sharing autocomplete',
    },
  },
];
