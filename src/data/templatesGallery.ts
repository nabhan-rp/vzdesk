import type { DeskDocType, DeskDocument } from '../types/desk';

export interface BuiltInTemplate {
  id: string;
  docType: DeskDocType;
  category: { id: string; en: string };
  name: { id: string; en: string };
  description: { id: string; en: string };
  badge: string;
  payload: Partial<DeskDocument>;
}

export const BUILT_IN_TEMPLATES: BuiltInTemplate[] = [
  // =========================================================================
  // 1. VZ DOCS (docs.vz.gay) — Google Docs / MS Word / LibreOffice Writer style
  // =========================================================================
  {
    id: 'tpl-docs-proposal',
    docType: 'docs',
    category: { id: 'Bisnis & Proyek', en: 'Business & Project' },
    name: { id: 'Proposal Bisnis & Rencana Eksekusi', en: 'Business Proposal & Execution Plan' },
    description: {
      id: 'Struktur proposal resmi mencakup ringkasan eksekutif, ruang lingkup, lini masa, dan rincian investasi.',
      en: 'Executive proposal template with scope of work, timeline milestones, and deliverables.',
    },
    badge: 'ODT / DOC / PDF',
    payload: {
      docContent: `# Proposal Proyek & Rencana Eksekusi

**Disusun Oleh:** Tim Produk & Strategi · **Tanggal:** November 2026

## 1. Ringkasan Eksekutif

Proposal ini merinci sasaran strategis, ruang lingkup teknis, serta jadwal peluncuran layanan kolaborasi terpadu untuk meningkatkan efisiensi komunikasi dan dokumentasi tim.

## 2. Ruang Lingkup Pekerjaan

- **Tahap 1 — Riset & Perencanaan**: Audit kebutuhan pengguna, pemetaan alur kerja, dan penyusunan standar dokumen.
- **Tahap 2 — Pengembangan & Integrasi**: Implementasi fitur kolaborasi real-time dan kontrol berbagi empat tingkat.
- **Tahap 3 — Pengujian & Peluncuran**: Pelatihan anggota tim, migrasi arsip, dan publikasi dokumentasi.

## 3. Jadwal & Tonggak Pencapaian

| Fase | Target Waktu | Keluaran Utama |
| --- | --- | --- |
| Fase 1 | Minggu 1–2 | Dokumen Spesifikasi & Desain |
| Fase 2 | Minggu 3–5 | Sistem Siap Uji Coba |
| Fase 3 | Minggu 6 | Peluncuran Penuh & Evaluasi |

> Catatan: Dokumen ini dapat diekspor ke format OpenDocument (.odt), Microsoft Word (.doc), RTF, maupun PDF.
`,
    },
  },
  {
    id: 'tpl-docs-academic',
    docType: 'docs',
    category: { id: 'Akademik & Riset', en: 'Academic & Research' },
    name: { id: 'Karya Ilmiah & Laporan Riset (IMRAD)', en: 'Academic Paper & Research Report' },
    description: {
      id: 'Format karya tulis ilmiah standar dengan Abstrak, Pendahuluan, Metodologi, Hasil, dan Daftar Pustaka.',
      en: 'Standard academic manuscript with Abstract, Introduction, Methodology, Results, and References.',
    },
    badge: 'LibreOffice / Word',
    payload: {
      docContent: `# Judul Penelitian: Analisis Produktivitas Kolaborasi Dokumen Digital

**Penulis:** Tim Peneliti · **Institusi:** Laboratorium Riset Digital

## Abstrak

Penelitian ini mengevaluasi dampak penggunaan ruang kerja kolaboratif berbasis peramban dan standar dokumen terbuka (OpenDocument Format) terhadap kecepatan penyelesaian laporan tim lintas divisi.

## 1. Pendahuluan

Transformasi ruang kerja digital menuntut interoperabilitas format berkas yang tinggi antara lingkungan web, Microsoft Office, dan LibreOffice.

## 2. Metodologi

- **Sampel Data**: 120 sesi kolaborasi dokumen lintas departemen.
- **Metode Analisis**: Regresi linier berganda (OLS) menggunakan modul VZ Ekonometrics.

## 3. Hasil & Pembahasan

Penggunaan template terstandarisasi menurunkan waktu penyuntingan akhir hingga **38,4%** dibandingkan pengiriman lampiran manual.

## 4. Daftar Pustaka

1. OASIS OpenDocument Format v1.3 Specification (2021).
2. Pedoman Tata Kelola Dokumen Elektronik & Keamanan Arsip (2026).
`,
    },
  },
  {
    id: 'tpl-docs-minutes',
    docType: 'docs',
    category: { id: 'Manajemen Tim', en: 'Team Management' },
    name: { id: 'Notula Rapat & Tindak Lanjut', en: 'Meeting Minutes & Action Items' },
    description: {
      id: 'Catatan rapat rapi dengan daftar hadir, pokok bahasan, keputusan, dan penanggung jawab tindak lanjut.',
      en: 'Structured meeting minutes with attendees, decisions made, and assigned action items.',
    },
    badge: 'Template Rapat',
    payload: {
      docContent: `# Notula Rapat Koordinasi Mingguan

**Hari / Tanggal:** Rabu, 26 November 2026 · **Pimpinan Rapat:** Koordinator Produk

## 1. Pokok Bahasan

- Evaluasi kesiapan peluncuran 17 aplikasi ruang kerja
- Peninjauan kebijakan berbagi dokumen per subdomain layanan
- Standarisasi ekspor format terbuka (.odt, .ods, .odp, .odg)

## 2. Daftar Tindak Lanjut (Action Items)

| Tugas | Penanggung Jawab | Tenggat | Status |
| --- | --- | --- | --- |
| Finalisasi template bawaan | Tim Produk | 28 Nov 2026 | Berjalan |
| Audit keamanan & akses berbagi | Tim Keamanan | 29 Nov 2026 | Selesai |
| Publikasi panduan pengguna | Tim Editorial | 30 Nov 2026 | Siap Terbit |
`,
    },
  },

  // =========================================================================
  // 2. VZ SHEETS (sheets.vz.gay) — Google Sheets / Excel / LibreOffice Calc
  // =========================================================================
  {
    id: 'tpl-sheets-budget',
    docType: 'sheets',
    category: { id: 'Keuangan', en: 'Finance' },
    name: { id: 'Anggaran Operasional & Laba Rugi', en: 'Operating Budget & Financial Ledger' },
    description: {
      id: 'Tabel anggaran otomatis dengan rumus =SUM, =AVG, =MAX dan selisih realisasi anggaran.',
      en: 'Automated financial budget sheet with =SUM, =AVG, =MAX formulas and variance tracking.',
    },
    badge: 'ODS / XLS / CSV',
    payload: {
      sheetData: {
        columns: 6,
        rows: 14,
        cells: {
          A1: 'Pos Anggaran',
          B1: 'Divisi',
          C1: 'Unit',
          D1: 'Harga Satuan',
          E1: 'Total Anggaran',
          F1: 'Status',
          A2: 'Pengembangan Produk',
          B2: 'Engineering',
          C2: '5',
          D2: '450',
          E2: '=C2*D2',
          F2: 'Disetujui',
          A3: 'Kampanye Digital',
          B3: 'Marketing',
          C3: '4',
          D3: '320',
          E3: '=C3*D3',
          F3: 'Disetujui',
          A4: 'Lisensi Desain & Font',
          B4: 'Creative',
          C4: '8',
          D4: '85',
          E4: '=C4*D4',
          F4: 'Aktif',
          A5: 'Riset & Survei Pengguna',
          B5: 'Research',
          C5: '3',
          D5: '210',
          E5: '=C5*D5',
          F5: 'Berjalan',
          A7: 'Total Keseluruhan',
          E7: '=SUM(E2:E5)',
          A8: 'Rata-rata per Divisi',
          E8: '=AVG(E2:E5)',
          A9: 'Pos Anggaran Tertinggi',
          E9: '=MAX(E2:E5)',
        },
      },
    },
  },
  {
    id: 'tpl-sheets-kpi',
    docType: 'sheets',
    category: { id: 'Manajemen Proyek', en: 'Project Management' },
    name: { id: 'Pelacak KPI & Inventaris Aset', en: 'KPI Tracker & Asset Inventory' },
    description: {
      id: 'Lembar pemantauan metrik kinerja bulanan dan inventaris aset tim.',
      en: 'Monthly KPI scorecard and asset inventory spreadsheet.',
    },
    badge: 'LibreOffice Calc',
    payload: {
      sheetData: {
        columns: 6,
        rows: 12,
        cells: {
          A1: 'Indikator KPI',
          B1: 'Target',
          C1: 'Bulan 1',
          D1: 'Bulan 2',
          E1: 'Bulan 3',
          F1: 'Total Kuartal',
          A2: 'Artikel Terbit',
          B2: '45',
          C2: '14',
          D2: '16',
          E2: '19',
          F2: '=SUM(C2:E2)',
          A3: 'Responden Survei',
          B3: '300',
          C3: '95',
          D3: '112',
          E3: '128',
          F3: '=SUM(C3:E3)',
          A4: 'Unduhan Dokumen',
          B4: '1200',
          C4: '380',
          D4: '440',
          E4: '510',
          F4: '=SUM(C4:E4)',
          A6: 'Rata-rata Capaian',
          F6: '=AVG(F2:F4)',
        },
      },
    },
  },

  // =========================================================================
  // 3. VZ PRESENTATIONS (presentations.vz.gay) — Slides / PowerPoint / Impress
  // =========================================================================
  {
    id: 'tpl-slides-pitch',
    docType: 'presentations',
    category: { id: 'Pitch & Bisnis', en: 'Pitch & Business' },
    name: { id: 'Pitch Deck Produk & Strategi (5 Slide)', en: 'Product Strategy Pitch Deck (5 Slides)' },
    description: {
      id: 'Dek presentasi eksekutif 5 slide: Visi, Masalah, Solusi, Metrik Pertumbuhan, dan Peta Jalan.',
      en: '5-slide executive pitch deck covering Vision, Problem, Solution, Traction, and Roadmap.',
    },
    badge: 'ODP / HTML / PDF',
    payload: {
      presentationData: {
        theme: 'blueprint',
        markdown: `# Visi Produk & Ekosistem Kolaborasi

Membangun ruang kerja produktivitas **17 aplikasi** yang ringan, aman, dan kompatibel dengan standar dokumen terbuka.

---

## Tantangan Ruang Kerja Modern

- Terlalu banyak aplikasi terpisah untuk dokumen, desain, 3D, dan analitik
- Ketergantungan pada format tertutup yang sulit dibuka lintas perangkat
- Tautan berbagi yang tidak terorganisir per identitas aplikasi

---

## Solusi Terpadu VZ Desk

1. **17 Aplikasi Spesifik**: Setiap layanan memiliki subdomain khusus (\`docs.vz.gay\`, \`forms.vz.gay\`, \`craft.vz.gay\`, dll.)
2. **Dukungan Multi-Format**: Ekspor langsung ke OpenDocument (\`.odt\`, \`.ods\`, \`.odp\`, \`.odg\`), Office, OneNote, STL 3D, hingga GIF/MP4
3. **Brankas Enkripsi .anf**: Perlindungan AES-256-GCM langsung di peramban

---

## Pertumbuhan & Efisiensi Tim

- **17 / 17** editor aktif tanpa instalasi tambahan
- **4 tingkat** kontrol privasi & publikasi terindeks di \`view.vz.gay\`
- Penghematan waktu konversi berkas hingga **40%**

---

## Langkah Selanjutnya & Kolaborasi

- Mulai dari template siap pakai di Galeri Template
- Bagikan tautan sesuai subdomain aplikasi masing-masing
- Publikasikan karya terbaik tim ke \`view.vz.gay\`
`,
      },
    },
  },

  // =========================================================================
  // 4. VZ FORMS (forms.vz.gay) — Google Forms / MS Forms
  // =========================================================================
  {
    id: 'tpl-forms-event',
    docType: 'forms',
    category: { id: 'Acara & Survei', en: 'Events & Surveys' },
    name: { id: 'Formulir Pendaftaran Acara & Workshop', en: 'Event & Workshop Registration Form' },
    description: {
      id: 'Formulir registrasi peserta lengkap dengan pilihan sesi, instansi, dan pengiriman langsung di forms.vz.gay.',
      en: 'Participant registration form with session selection and live forms.vz.gay respondent link.',
    },
    badge: 'forms.vz.gay',
    payload: {
      formData: {
        description:
          'Silakan lengkapi data berikut untuk mendaftar sesi workshop kolaborasi dan publikasi digital.',
        submitLabel: 'Daftar Sekarang',
        fields: [
          {
            id: 'f-name',
            label: 'Nama Lengkap Peserta',
            type: 'text',
            required: true,
            placeholder: 'Masukkan nama lengkap Anda',
          },
          {
            id: 'f-email',
            label: 'Alamat Email Aktif',
            type: 'email',
            required: true,
            placeholder: 'nama@instansi.id',
          },
          {
            id: 'f-track',
            label: 'Sesi Pilihan',
            type: 'select',
            required: true,
            options: [
              'Produktivitas & OpenDocument (Docs, Sheets, Slides)',
              'Desain Visual, Vektor & Objek 3D (Draw, Craft, Design, Motion)',
              'Riset Kuantitatif & Ekonometrika (Math, Ekonometrics)',
            ],
          },
          {
            id: 'f-rating',
            label: 'Tingkat Pengalaman Saat Ini (1–5)',
            type: 'rating',
            required: true,
          },
          {
            id: 'f-notes',
            label: 'Pertanyaan atau Topik yang Ingin Dibahas',
            type: 'textarea',
            required: false,
            placeholder: 'Tuliskan pertanyaan Anda...',
          },
        ],
        responses: [],
      },
    },
  },

  // =========================================================================
  // 5. VZ DIARY (diary.vz.gay) — OneNote / Digital Journal
  // =========================================================================
  {
    id: 'tpl-diary-onenote',
    docType: 'diary',
    category: { id: 'Catatan & Jurnal', en: 'Notes & Journal' },
    name: { id: 'Buku Catatan Riset & Jurnal Harian (OneNote & PDF)', en: 'Research Notebook & Daily Journal' },
    description: {
      id: 'Buku catatan multi-halaman dengan tag topik dan suasana, siap diekspor ke PDF, Microsoft OneNote (.one.html / .mht), dan LibreOffice (.odt).',
      en: 'Multi-page notebook ready for PDF, Microsoft OneNote (.one.html / .mht), and LibreOffice (.odt) export.',
    },
    badge: 'PDF / OneNote / ODT',
    payload: {
      diaryData: {
        notebookName: 'Buku Catatan Riset & Refleksi Mingguan',
        entries: [
          {
            id: 'ent-tpl-1',
            date: '2026-11-26',
            title: 'Perencanaan Arsitektur & Standar Format Terbuka',
            mood: 'focused',
            tags: ['onenote', 'opendocument', 'produktivitas'],
            body: 'Mencatat kebutuhan kompatibilitas lintas platform: setiap catatan di VZ Diary kini dapat diunduh sebagai PDF siap cetak, paket buku catatan Microsoft OneNote (.one.html & .mht), maupun dokumen LibreOffice Writer (.odt).',
          },
          {
            id: 'ent-tpl-2',
            date: '2026-11-25',
            title: 'Evaluasi Desain Visual & Pemodelan 3D',
            mood: 'energized',
            tags: ['desain', '3d-craft', 'motion'],
            body: 'Menguji interaksi kamera orbit 3D di VZ Craft serta ekspor multi-format animasi (.gif, .mp4, .mpeg, .3gp) di VZ Motion untuk kebutuhan presentasi kreatif.',
          },
        ],
      },
    },
  },

  // =========================================================================
  // 6. VZ PRESS (press.vz.gay) — Publisher / Scribus / InDesign A4
  // =========================================================================
  {
    id: 'tpl-press-magazine',
    docType: 'press',
    category: { id: 'Publikasi Cetak', en: 'Print Publishing' },
    name: { id: 'Buletin Editorial 3 Kolom A4', en: '3-Column A4 Editorial Newsletter' },
    description: {
      id: 'Tata letak buletin berita 3 kolom bergaya surat kabar modern siap cetak PDF dan ekspor ODT.',
      en: '3-column editorial print layout ready for A4 PDF printing and ODT export.',
    },
    badge: 'A4 PDF / ODT',
    payload: {
      pressData: {
        format: 'a4',
        columns: 3,
        masthead: 'JURNAL TEKNOLOGI & KREATIVITAS · PRESS.VZ.GAY',
        issueLabel: 'Volume 12 · Edisi Khusus 2026',
        leadTitle: 'Standar Dokumen Terbuka & Kolaborasi Kreatif di Peramban',
        leadSummary:
          'Bagaimana integrasi 17 aplikasi pengolah dokumen, studio desain kanvas, pemodelan 3D interaktif, dan analisis statistik menyederhanakan alur kerja tim modern.',
        sections: [
          {
            id: 'p-sec-1',
            kicker: 'Interoperabilitas',
            heading: 'Dukungan Penuh Ekosistem LibreOffice & Office',
            body: 'Setiap pengguna kini dapat mengunduh berkas langsung dalam format OpenDocument (.odt, .ods, .odp, .odg, .odf) maupun format Microsoft Office dan OneNote tanpa kehilangan struktur.',
          },
          {
            id: 'p-sec-2',
            kicker: 'Identitas Layanan',
            heading: 'Tautan Berbagi Sesuai Subdomain Aplikasi',
            body: 'Tautan berbagi kini diarahkan langsung ke subdomain masing-masing layanan seperti forms.vz.gay, docs.vz.gay, atau craft.vz.gay sehingga responden dan kolaborator mendapatkan konteks yang tepat.',
          },
          {
            id: 'p-sec-3',
            kicker: 'Studio Kreatif',
            heading: 'Vektor, 3D Interaktif, Filter Foto & Animasi',
            body: 'Mulai dari kuas bebas di VZ Draw, orbit kamera 3D di VZ Craft, filter foto di VZ Design, hingga ekspor GIF/MP4/3GP di VZ Motion tersedia langsung di peramban.',
          },
        ],
      },
    },
  },

  // =========================================================================
  // 7. VZ FLOWCHARTS (flowcharts.vz.gay) — Draw.io / Visio style
  // =========================================================================
  {
    id: 'tpl-flow-system',
    docType: 'flowcharts',
    category: { id: 'Diagram & Alur', en: 'Diagrams & Flows' },
    name: { id: 'Diagram Alur Persetujuan & Publikasi Dokumen', en: 'Document Approval & Publishing Flowchart' },
    description: {
      id: 'Peta proses bisnis dari penyusunan draf, verifikasi tim, hingga publikasi akhir.',
      en: 'End-to-end process diagram from drafting and peer review to public release.',
    },
    badge: 'SVG / PNG / ODG',
    payload: {
      flowchartData: {
        nodes: [
          { id: 'fn-1', label: 'Inisiasi Draf', sublabel: 'Penulis / Kreator', kind: 'start', x: 50, y: 180 },
          { id: 'fn-2', label: 'Tinjauan Kualitas', sublabel: 'Editor & Reviewer', kind: 'process', x: 300, y: 180 },
          { id: 'fn-3', label: 'Memenuhi Standar?', sublabel: 'Verifikasi', kind: 'decision', x: 550, y: 80 },
          { id: 'fn-4', label: 'Arsip Brankas .anf', sublabel: 'AES-256-GCM', kind: 'storage', x: 550, y: 300 },
          { id: 'fn-5', label: 'Terbit di view.vz.gay', sublabel: 'Publikasi Terindeks', kind: 'edge', x: 670, y: 190 },
        ],
        edges: [
          { id: 'fe-1', from: 'fn-1', to: 'fn-2', label: 'Kirim Draf' },
          { id: 'fe-2', from: 'fn-2', to: 'fn-3', label: 'Evaluasi' },
          { id: 'fe-3', from: 'fn-2', to: 'fn-4', label: 'Cadangkan' },
          { id: 'fe-4', from: 'fn-3', to: 'fn-5', label: 'Disetujui' },
        ],
      },
    },
  },

  // =========================================================================
  // 8. VZ DRAW (draw.vz.gay) — CorelDRAW Online / draw.io Vector Studio
  // =========================================================================
  {
    id: 'tpl-draw-infographic',
    docType: 'draw',
    category: { id: 'Ilustrasi Vektor', en: 'Vector Illustration' },
    name: { id: 'Ilustrasi Vektor & Skema Kreatif', en: 'Vector Illustration & Creative Diagram' },
    description: {
      id: 'Kanvas ilustrasi vektor dengan bentuk geometris, bintang, konektor panah, callout, dan goresan kuas.',
      en: 'Vector canvas showcasing geometric shapes, stars, arrow connectors, callouts, and brush strokes.',
    },
    badge: 'SVG / PNG / ODG',
    payload: {
      drawData: {
        width: 840,
        height: 480,
        background: '#FFFFFF',
        showGrid: true,
        snapToGrid: false,
        shapes: [
          {
            id: 'dr-1',
            kind: 'rect',
            x: 60,
            y: 70,
            w: 210,
            h: 120,
            stroke: '#2563EB',
            fill: '#EFF6FF',
            strokeWidth: 2.5,
            text: 'Konsep & Sketsa',
          },
          {
            id: 'dr-2',
            kind: 'arrow',
            x: 270,
            y: 130,
            w: 110,
            h: 0,
            stroke: '#2563EB',
            fill: 'none',
            strokeWidth: 3,
          },
          {
            id: 'dr-3',
            kind: 'diamond',
            x: 380,
            y: 60,
            w: 160,
            h: 140,
            stroke: '#D97706',
            fill: '#FFFBEB',
            strokeWidth: 2.5,
            text: 'Desain Vektor',
          },
          {
            id: 'dr-4',
            kind: 'star',
            x: 610,
            y: 65,
            w: 130,
            h: 130,
            stroke: '#059669',
            fill: '#ECFDF5',
            strokeWidth: 2.5,
            text: 'Rilis',
          },
          {
            id: 'dr-5',
            kind: 'callout',
            x: 160,
            y: 260,
            w: 440,
            h: 110,
            stroke: '#7C3AED',
            fill: '#F5F3FF',
            strokeWidth: 2,
            text: 'Gunakan Kuas Bebas, Palet Warna & Ekspor ke .SVG / .PNG / .ODG',
          },
        ],
      },
    },
  },

  // =========================================================================
  // 9. VZ CRAFT (craft.vz.gay) — Windows 3D Objects / MS Office 3D Models
  // =========================================================================
  {
    id: 'tpl-craft-campus',
    docType: 'craft',
    category: { id: 'Model 3D', en: '3D Models' },
    name: { id: 'Arsitektur Kampus & Menara 3D', en: '3D Campus Architecture & Tower' },
    description: {
      id: 'Komposisi objek 3D arsitektural yang dapat diputar (orbit), digeser (pan), dan di-zoom serta diekspor ke .OBJ, .STL, dan .PLY.',
      en: 'Architectural 3D scene with interactive orbit, pan, zoom, and .OBJ / .STL / .PLY export.',
    },
    badge: 'OBJ / STL / PLY',
    payload: {
      craftData: {
        yaw: 42,
        pitch: 24,
        zoom: 1.05,
        panX: 0,
        panY: 0,
        wireframe: false,
        shading: 'smooth',
        autoRotate: false,
        showAxes: true,
        primitives: [
          { id: 'c-base', name: 'Plaza Ground', kind: 'box', x: 0, y: -1.2, z: 0, sx: 5.2, sy: 0.35, sz: 5.2, color: '#334155' },
          { id: 'c-hub', name: 'Main Hall', kind: 'box', x: 0, y: 0.1, z: 0, sx: 2.0, sy: 1.8, sz: 1.8, color: '#2563EB' },
          { id: 'c-dome', name: 'Observatory Sphere', kind: 'sphere', x: 0, y: 1.55, z: 0, sx: 1.35, sy: 1.35, sz: 1.35, color: '#38BDF8' },
          { id: 'c-pillar1', name: 'West Tower', kind: 'cylinder', x: -1.8, y: 0.4, z: -1.4, sx: 0.75, sy: 2.8, sz: 0.75, color: '#10B981' },
          { id: 'c-roof1', name: 'Spire Cone', kind: 'cone', x: -1.8, y: 2.2, z: -1.4, sx: 0.95, sy: 1.1, sz: 0.95, color: '#F59E0B' },
          { id: 'c-ring', name: 'Energy Torus', kind: 'torus', x: 1.7, y: 0.4, z: 1.3, sx: 1.2, sy: 0.5, sz: 1.2, color: '#8B5CF6' },
        ],
      },
    },
  },
  {
    id: 'tpl-craft-rocket',
    docType: 'craft',
    category: { id: 'Windows 3D Objects', en: 'Windows 3D Objects' },
    name: { id: 'Roket Eksplorasi Antariksa 3D', en: '3D Space Exploration Rocket' },
    description: {
      id: 'Model roket 3D bergaya koleksi Windows 3D Objects lengkap dengan badan kapsul, kerucut hidung, dan pendorong.',
      en: 'Space rocket 3D model inspired by Windows 3D Objects with boosters and nose cone.',
    },
    badge: '3D Print STL',
    payload: {
      craftData: {
        yaw: 32,
        pitch: 18,
        zoom: 1.1,
        panX: 0,
        panY: 0,
        wireframe: false,
        shading: 'smooth',
        autoRotate: false,
        showAxes: true,
        primitives: [
          { id: 'rk-pad', name: 'Launchpad', kind: 'cylinder', x: 0, y: -1.5, z: 0, sx: 3.6, sy: 0.3, sz: 3.6, color: '#475569' },
          { id: 'rk-body', name: 'Rocket Fuselage', kind: 'cylinder', x: 0, y: 0.2, z: 0, sx: 1.1, sy: 2.8, sz: 1.1, color: '#E2E8F0' },
          { id: 'rk-nose', name: 'Nose Cone', kind: 'cone', x: 0, y: 2.1, z: 0, sx: 1.15, sy: 1.2, sz: 1.15, color: '#EF4444' },
          { id: 'rk-b1', name: 'Booster Left', kind: 'capsule', x: -0.9, y: -0.4, z: 0, sx: 0.55, sy: 1.6, sz: 0.55, color: '#F97316' },
          { id: 'rk-b2', name: 'Booster Right', kind: 'capsule', x: 0.9, y: -0.4, z: 0, sx: 0.55, sy: 1.6, sz: 0.55, color: '#F97316' },
        ],
      },
    },
  },

  // =========================================================================
  // 10. VZ DESIGN (design.vz.gay) — Canva / Adobe Express Studio
  // =========================================================================
  {
    id: 'tpl-design-social',
    docType: 'design',
    category: { id: 'Media Sosial & Poster', en: 'Social Media & Posters' },
    name: { id: 'Poster Peluncuran Produk & Foto Filter', en: 'Product Launch Poster & Photo Filter' },
    description: {
      id: 'Desain poster bergaya Canva dengan layer foto berfilter, lencana (badge), tipografi, dan latar gradien.',
      en: 'Canva-style poster with photo filter adjustments, badge pill, bold typography, and gradient stage.',
    },
    badge: 'PNG / JPG / WebP / SVG',
    payload: {
      designData: {
        preset: '16:9',
        width: 800,
        height: 450,
        background: '#0F172A',
        backgroundGradient: 'linear-gradient(135deg, #0F172A 0%, #1E3A8A 60%, #065F46 100%)',
        layers: [
          {
            id: 'ds-card',
            name: 'Glass Card',
            kind: 'rect',
            x: 36,
            y: 36,
            w: 728,
            h: 378,
            fill: '#1E293B',
            radius: 22,
            opacity: 0.86,
          },
          {
            id: 'ds-badge',
            name: 'Category Badge',
            kind: 'badge',
            x: 72,
            y: 74,
            w: 210,
            h: 34,
            fill: '#2563EB',
            textColor: '#FFFFFF',
            text: 'STUDIO DESAIN & FOTO',
            fontSize: 13,
            radius: 999,
            opacity: 1,
          },
          {
            id: 'ds-title',
            name: 'Main Headline',
            kind: 'text',
            x: 72,
            y: 132,
            w: 430,
            h: 96,
            fill: '#FFFFFF',
            textColor: '#FFFFFF',
            text: 'Desain Poster & Edit Foto di Peramban',
            fontSize: 32,
            fontFamily: 'display',
            fontWeight: 'bold',
            opacity: 1,
          },
          {
            id: 'ds-sub',
            name: 'Subheadline',
            kind: 'text',
            x: 72,
            y: 245,
            w: 410,
            h: 60,
            fill: '#94A3B8',
            textColor: '#CBD5E1',
            text: 'Atur filter kecerahan, kontras, saturasi, blur, dan ekspor ke PNG, JPG, WebP, SVG & PDF.',
            fontSize: 16,
            fontFamily: 'sans',
            opacity: 0.95,
          },
          {
            id: 'ds-photo',
            name: 'Featured Photo Layer',
            kind: 'image',
            x: 515,
            y: 80,
            w: 210,
            h: 280,
            fill: '#3B82F6',
            radius: 18,
            opacity: 1,
            imageUrl:
              'data:image/svg+xml;utf8,' +
              encodeURIComponent(
                `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 520"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#2563EB"/><stop offset="50%" stop-color="#7C3AED"/><stop offset="100%" stop-color="#10B981"/></linearGradient></defs><rect width="400" height="520" rx="24" fill="url(#g)"/><circle cx="290" cy="120" r="55" fill="#FDE047" opacity="0.9"/><path d="M0 390 L130 250 L240 350 L320 270 L400 350 L400 520 L0 520 Z" fill="#0F172A" opacity="0.55"/><text x="32" y="470" fill="#FFFFFF" font-family="sans-serif" font-size="24" font-weight="bold">VZ Design Studio</text></svg>`
              ),
            filters: {
              brightness: 105,
              contrast: 108,
              saturate: 115,
              grayscale: 0,
              sepia: 0,
              blur: 0,
              hueRotate: 0,
            },
          },
        ],
      },
    },
  },

  // =========================================================================
  // 11. VZ MOTION (motion.vz.gay) — Keyframe Animation & Multi-Format Export
  // =========================================================================
  {
    id: 'tpl-motion-bumper',
    docType: 'motion',
    category: { id: 'Animasi & Video', en: 'Animation & Video' },
    name: { id: 'Intro Animasi Bumper Produk (GIF / MP4 / 3GP / MPEG)', en: 'Product Intro Motion Bumper' },
    description: {
      id: 'Animasi multi-track dengan kurva easing bounce & ease-in-out, siap diunduh sebagai .GIF, .MP4, .MPEG, .3GP, .WebM, dan .SVG.',
      en: 'Multi-track keyframe animation with bounce easing ready for .GIF, .MP4, .MPEG, .3GP, .WebM, and .SVG export.',
    },
    badge: 'GIF / MP4 / 3GP / MPEG',
    payload: {
      motionData: {
        durationSec: 3,
        fps: 30,
        background: '#0B0D11',
        showMotionPath: true,
        tracks: [
          {
            id: 'mt-orb',
            name: 'Cobalt Pulse Orb',
            shape: 'circle',
            color: '#3B82F6',
            size: 44,
            easing: 'bounce',
            startX: 90,
            startY: 180,
            endX: 640,
            endY: 110,
            startScale: 0.7,
            endScale: 1.3,
            startRotate: 0,
            endRotate: 180,
            startOpacity: 0.85,
            endOpacity: 1,
          },
          {
            id: 'mt-star',
            name: 'Emerald Star',
            shape: 'star',
            color: '#10B981',
            size: 42,
            easing: 'easeInOut',
            startX: 640,
            startY: 260,
            endX: 140,
            endY: 240,
            startScale: 0.9,
            endScale: 1.2,
            startRotate: 0,
            endRotate: 360,
            startOpacity: 0.9,
            endOpacity: 1,
          },
          {
            id: 'mt-title',
            name: 'Banner Text',
            shape: 'text',
            text: 'VZ MOTION STUDIO',
            color: '#F8FAFC',
            size: 36,
            easing: 'easeOut',
            startX: 380,
            startY: 310,
            endX: 380,
            endY: 180,
            startScale: 0.8,
            endScale: 1.15,
            startRotate: 0,
            endRotate: 0,
            startOpacity: 0.4,
            endOpacity: 1,
          },
        ],
      },
    },
  },

  // =========================================================================
  // 12–17. MATH, EKONOMETRICS, METRICS, CHAT, GROUPS, CONTACTS
  // =========================================================================
  {
    id: 'tpl-math-calculus',
    docType: 'math',
    category: { id: 'Matematika & Sains', en: 'Math & Science' },
    name: { id: 'Pemodelan Gelombang Harmonik & Finansial', en: 'Harmonic Wave & Financial Modeling' },
    description: {
      id: 'Lembar persamaan trigonometri, bunga majemuk, dan kurva fungsi f(x) dengan ekspor MathML (.odf) & CSV.',
      en: 'Trigonometric and financial equation sheet with f(x) plot and OpenDocument Formula (.odf) export.',
    },
    badge: 'ODF / MathML / CSV',
    payload: {
      mathData: {
        plotExpression: 'sin(x) * cos(0.5 * x) * 2.5',
        xMin: -8,
        xMax: 8,
        blocks: [
          { id: 'm-1', label: 'Frekuensi Sudut (ω = 2πf)', expression: '2 * pi * 60', note: 'Frekuensi 60 Hz' },
          { id: 'm-2', label: 'Nilai Masa Depan Investasi', expression: '1000 * (1 + 0.075)^10', note: '10 tahun @ 7.5%' },
          { id: 'm-3', label: 'Akar Kuadrat & Logaritma Natural', expression: 'sqrt(256) + ln(e^4)', note: 'Identitas eksponensial' },
        ],
      },
    },
  },
  {
    id: 'tpl-ekon-demand',
    docType: 'ekonometrics',
    category: { id: 'Riset Ekonometrika', en: 'Econometrics Research' },
    name: { id: 'Studi Elastisitas Harga & Permintaan (OLS)', en: 'Price Elasticity & Demand OLS Study' },
    description: {
      id: 'Dataset studi regresi linier OLS dengan R², korelasi Pearson r, tabel residual, dan ekspor .ODS / .CSV.',
      en: 'OLS linear regression study with R², Pearson r, residual table, and .ODS / .CSV export.',
    },
    badge: 'OLS / ODS / CSV',
    payload: {
      ekonometricsData: {
        xLabel: 'Insentif Diskon (%)',
        yLabel: 'Volume Konversi Harian (Unit)',
        notes: 'Analisis dampak promosi terhadap volume penjualan harian.',
        rows: [
          { id: 'ek-1', label: 'Minggu 1', x: 5, y: 118 },
          { id: 'ek-2', label: 'Minggu 2', x: 10, y: 146 },
          { id: 'ek-3', label: 'Minggu 3', x: 15, y: 182 },
          { id: 'ek-4', label: 'Minggu 4', x: 20, y: 215 },
          { id: 'ek-5', label: 'Minggu 5', x: 25, y: 254 },
          { id: 'ek-6', label: 'Minggu 6', x: 30, y: 289 },
        ],
      },
    },
  },
];

export function getTemplatesForDocType(docType?: DeskDocType): BuiltInTemplate[] {
  if (!docType) return BUILT_IN_TEMPLATES;
  return BUILT_IN_TEMPLATES.filter((t) => t.docType === docType);
}
