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
  // ==========================================================================
  // ADDITIONAL COMPREHENSIVE TEMPLATES ACROSS ALL 17 APPS
  // ==========================================================================
  {
    id: 'tpl-docs-skripsi-complete',
    docType: 'docs',
    category: { id: 'Akademik & Skripsi (cite.vz.gay)', en: 'Academic & Thesis (cite.vz.gay)' },
    name: {
      id: 'Skripsi / Tesis Akademik + Cover & Mendeley (cite.vz.gay)',
      en: 'Academic Thesis + Cover Page & Mendeley Citations',
    },
    description: {
      id: 'Format skripsi/tesis lengkap dengan Halaman Sampul, Nomor Halaman, dan Daftar Pustaka APA 7th terhubung cite.vz.gay.',
      en: 'Complete thesis template with Cover Page, Page Numbers, and APA 7th Bibliography linked to cite.vz.gay.',
    },
    badge: 'ODT / DOC / PDF / Cite',
    payload: {
      docContent: `# BAB I: PENDAHULUAN\n\n## 1.1 Latar Belakang Masalah\nTransformasi sistem kolaborasi dokumen ilmiah berbasis komputasi tepi (*edge computing*) memberikan alternatif legal bagi mahasiswa dan peneliti (Pratama & Kusuma, 2026). Integrasi manajemen referensi otomatis juga menjembatani keterbatasan perangkat lunak perkantoran terbuka (Wijaya et al., 2025).\n\n## 1.2 Rumusan Masalah\n1. Bagaimana merancang arsitektur pengolah kata kolaboratif dengan integrasi sitasi ilmiah?\n2. Bagaimana efisiensi kompresi media generasi baru (WebP, AVIF, JPEG XL) terhadap kuota penyimpanan objek (Sari & Nugroho, 2026)?\n\n<!-- pagebreak -->\n\n# BAB II: TINJAUAN PUSTAKA & METODOLOGI\n\n## 2.1 Standar OpenDocument & Publikasi OJS\nFormat dokumen terbuka OASIS OpenDocument 1.3 (\`.odt\`, \`.ods\`, \`.odp\`) memastikan interoperabilitas jangka panjang dengan portal jurnal akademik \`journal.vz.gay\`.\n\n| Komponen | Standar Format | Target Layanan |\n| :--- | :--- | :--- |\n| Naskah Utama | .odt / .doc / PDF | docs.vz.gay |\n| Manajemen Sitasi | .bib / .ris / Mendeley | cite.vz.gay |\n| Portal Jurnal | OJS 3.4 | journal.vz.gay |\n`,
      docSettings: {
        pageLayout: {
          paperSize: 'a4',
          orientation: 'portrait',
          margins: 'normal',
          columns: 1,
          pageNumberPosition: 'bottom-right',
          pageNumberFormat: 'page_x_of_y',
          headerText: 'Naskah Skripsi & Publikasi Ilmiah — cite.vz.gay · journal.vz.gay',
          footerText: 'Universitas Nusantara · Fakultas Ilmu Komputer',
        },
        coverPage: {
          enabled: true,
          title: 'IMPLEMENTASI RUANG KERJA KOLABORATIF & MANAJEMEN SITASI ILMIAH BERBASIS EDGE',
          subtitle: 'Skripsi Sarjana Komputer & Pratinjau Naskah OJS journal.vz.gay',
          author: 'Mahasiswa Peneliti (NIM 202601042)',
          institution: 'Program Studi Ilmu Komputer — Universitas Nusantara',
          date: '2026-11-27',
          accentColor: '#2563EB',
          style: 'academic',
        },
        citations: {
          style: 'apa',
          autoAppendBibliography: true,
          items: [
            {
              id: 'cite-ojs-2026',
              bibtexKey: 'pratama2026ojs',
              kind: 'journal',
              title:
                'Open-Access Academic Publishing & Real-Time Collaborative Word Processing on Edge Networks',
              authors: ['Pratama, Raka', 'Kusuma, Nadia'],
              year: '2026',
              venue: 'VZ Journal of Open Science & Distributed Systems (journal.vz.gay)',
              volume: '14',
              issue: '2',
              pages: '112-128',
              doi: '10.5281/zenodo.2026114',
            },
            {
              id: 'cite-odf-2025',
              bibtexKey: 'wijaya2025opendocument',
              kind: 'conference',
              title:
                'Interoperability of OASIS OpenDocument Format 1.3 and Web-Native Office Ecosystems for Higher Education',
              authors: ['Wijaya, Arif', 'Santoso, Budi', 'Halim, Citra'],
              year: '2025',
              venue: 'Proceedings of the International Conference on Educational Technology',
              pages: '45-59',
              doi: '10.1145/362025.362099',
            },
          ],
        },
      },
    },
  },
  {
    id: 'tpl-docs-mail-merge-official',
    docType: 'docs',
    category: { id: 'Surat Massal (Mailings)', en: 'Mail Merge (Mailings)' },
    name: {
      id: 'Surat Resmi & Undangan Massal (Mailings / Mail Merge)',
      en: 'Official Letter & Batch Invitation (Mail Merge)',
    },
    description: {
      id: 'Template surat resmi dengan variabel Mail Merge {{Nama}}, {{Jabatan}}, {{Instansi}} siap cetak/ekspor massal.',
      en: 'Official letter template with Mail Merge variables {{Nama}}, {{Jabatan}}, {{Instansi}} ready for batch generation.',
    },
    badge: 'Mail Merge / DOC / ODT',
    payload: {
      docContent: `# SURAT UNDANGAN RESMI\n**Nomor:** 042/VZ-DESK/XI/2026\n**Lampiran:** 1 (Satu) Berkas Proposal\n**Perihal:** Undangan Kolaborasi Riset & Publikasi Ilmiah\n\nKepada Yth.\n**{{Nama}}**\n*{{Jabatan}}*\n**{{Instansi}}**\nEmail: \`{{Email}}\`\n\nDengan hormat,\n\nSehubungan dengan peluncuran ekosistem kolaborasi **VZ Desk (\`desk.vz.gay\`)** beserta manajemen referensi **VZ Cite (\`cite.vz.gay\`)** dan portal jurnal ilmiah **\`journal.vz.gay\`**, kami mengundang Bapak/Ibu **{{Nama}}** dari **{{Instansi}}** untuk menghadiri sesi lokakarya integrasi dokumen terbuka.\n\n- **Hari / Tanggal:** Jumat, 4 Desember 2026\n- **Waktu:** 09.00 – 11.30 WIB\n- **Tempat:** Auditorium Utama & Ruang Kolaborasi Virtual \`desk.vz.gay\`\n\nDemikian surat undangan ini kami sampaikan. Atas perhatian dan kehadiran Bapak/Ibu, kami ucapkan terima kasih.\n\nHormat kami,\n\n**Koordinator Ekosistem VZ Desk**\n`,
      docSettings: {
        pageLayout: {
          paperSize: 'a4',
          orientation: 'portrait',
          margins: 'normal',
          columns: 1,
          pageNumberPosition: 'bottom-center',
          pageNumberFormat: 'number',
          headerText: 'KOP SURAT EKOSISTEM VZ DESK · DESK.VZ.GAY',
          footerText: 'Dokumen Resmi Terverifikasi Galbay SSO',
        },
        mailMerge: {
          enabled: true,
          fields: ['Nama', 'Jabatan', 'Instansi', 'Email'],
          recipients: [
            {
              Nama: 'Dr. Raka Pratama, M.Kom.',
              Jabatan: 'Ketua Program Studi Ilmu Komputer',
              Instansi: 'Universitas Nusantara',
              Email: 'raka@imy.li',
            },
            {
              Nama: 'Ir. Nadia Kusuma, M.T.',
              Jabatan: 'Kepala Laboratorium Sistem Terdistribusi',
              Instansi: 'Institut Teknologi Merdeka',
              Email: 'nadia@imy.li',
            },
            {
              Nama: 'Prof. Budi Santoso, Ph.D.',
              Jabatan: 'Dewan Editor Jurnal OJS',
              Instansi: 'Konsorsium Jurnal Terbuka (journal.vz.gay)',
              Email: 'budi@imy.li',
            },
          ],
          activeRecipientIndex: 0,
        },
      },
    },
  },
  {
    id: 'tpl-docs-cv-executive',
    docType: 'docs',
    category: { id: 'Karier & Akademik', en: 'Career & Academic' },
    name: {
      id: 'CV / Resume Profesional ATS-Friendly',
      en: 'ATS-Friendly Executive CV / Resume',
    },
    description: {
      id: 'Format resume bersih ramah ATS untuk mahasiswa, peneliti, dan insinyur perangkat lunak.',
      en: 'Clean ATS-friendly resume layout for students, researchers, and software engineers.',
    },
    badge: 'ODT / DOC / PDF',
    payload: {
      docContent: `# NAMA LENGKAP, S.Kom., M.T.\n**Software Engineer & Peneliti Sistem Terdistribusi**\nEmail: \`nama@imy.li\` · Portofolio: \`view.vz.gay/portofolio\` · Lokasi: Jakarta, Indonesia\n\n## Ringkasan Profil\nInsinyur perangkat lunak dengan pengalaman 5+ tahun membangun aplikasi web kolaboratif waktu nyata, arsitektur *serverless edge* Cloudflare Workers/D1, dan otomasi pengolahan dokumen ilmiah.\n\n## Pengalaman Kerja\n### Lead Systems Architect — Ruang Kerja Kolaboratif\n*2024 – Sekarang*\n- Merancang arsitektur 17 aplikasi ruang kerja terpadu dengan latensi sinkronisasi di bawah 50ms.\n- Mengimplementasikan kompresi gambar WebP, AVIF, dan JPEG XL untuk penghematan kuota penyimpanan R2 hingga 72%.\n\n## Pendidikan & Publikasi\n- **Magister Teknik Informatika** — IPK 3.92/4.00\n- Penulis artikel terindeks di \`journal.vz.gay\` dengan manajemen sitasi \`cite.vz.gay\`.\n`,
    },
  },
  {
    id: 'tpl-sheets-invoice',
    docType: 'sheets',
    category: { id: 'Keuangan & Bisnis', en: 'Finance & Billing' },
    name: {
      id: 'Faktur Pajak & Tagihan Layanan (Invoice Otomatis)',
      en: 'Commercial Service Invoice & Tax Calculator',
    },
    description: {
      id: 'Template invoice komersial dengan perhitungan subtotal, PPN 11%, dan total akhir otomatis.',
      en: 'Commercial invoice spreadsheet with automatic subtotal, 11% VAT, and grand total formulas.',
    },
    badge: 'ODS / CSV / Formula',
    payload: {
      sheetData: {
        columns: 6,
        rows: 14,
        cells: {
          A1: 'Item Layanan',
          B1: 'Kuantitas',
          C1: 'Harga Satuan',
          D1: 'Total Baris',
          A2: 'Lisensi Ruang Kerja Kolaboratif',
          B2: '10',
          C2: '250000',
          D2: '=B2*C2',
          A3: 'Integrasi Cloud Storage & Arsip .anf',
          B3: '1',
          C3: '1500000',
          D3: '=B3*C3',
          A4: 'Pelatihan Tim & Migrasi Dokumen',
          B4: '2',
          C4: '750000',
          D4: '=B4*C4',
          A5: 'Subtotal',
          D5: '=SUM(D2:D4)',
          A6: 'PPN (11%)',
          D6: '=D5*0.11',
          A7: 'TOTAL TAGIHAN',
          D7: '=D5+D6',
        },
      },
    },
  },
  {
    id: 'tpl-sheets-academic-gradebook',
    docType: 'sheets',
    category: { id: 'Pendidikan & Kampus', en: 'Higher Education' },
    name: {
      id: 'Daftar Nilai Mahasiswa & Bobot SKS Akademik',
      en: 'University Student Gradebook & Weighted GPA',
    },
    description: {
      id: 'Rekapitulasi nilai tugas, UTS, UAS, dan rata-rata kelas otomatis untuk dosen dan asisten riset.',
      en: 'Student assignment, midterm, final exam, and class average calculator for lecturers.',
    },
    badge: 'ODS / Calc / CSV',
    payload: {
      sheetData: {
        columns: 6,
        rows: 14,
        cells: {
          A1: 'Nama Mahasiswa',
          B1: 'Tugas (30%)',
          C1: 'UTS (30%)',
          D1: 'UAS (40%)',
          E1: 'Nilai Akhir',
          A2: 'Raka Pratama',
          B2: '88',
          C2: '85',
          D2: '92',
          E2: '=B2*0.3+C2*0.3+D2*0.4',
          A3: 'Nadia Kusuma',
          B3: '94',
          C3: '90',
          D3: '95',
          E3: '=B3*0.3+C3*0.3+D3*0.4',
          A4: 'Arif Wijaya',
          B4: '80',
          C4: '78',
          D4: '84',
          E4: '=B4*0.3+C4*0.3+D4*0.4',
          A5: 'Rata-Rata Kelas',
          B5: '=AVG(B2:B4)',
          C5: '=AVG(C2:C4)',
          D5: '=AVG(D2:D4)',
          E5: '=AVG(E2:E4)',
        },
      },
    },
  },
  {
    id: 'tpl-pres-thesis-defense',
    docType: 'presentations',
    category: { id: 'Seminar & Sidang Skripsi', en: 'Thesis Defense & Seminar' },
    name: {
      id: 'Sidang Skripsi / Seminar Proposal Akademik',
      en: 'Thesis Defense & Academic Seminar Deck',
    },
    description: {
      id: 'Dek presentasi 5 slide terstruktur untuk seminar proposal, sidang skripsi, atau konferensi ilmiah.',
      en: '5-slide academic deck for thesis defense, research proposal seminar, or conference talk.',
    },
    badge: 'ODP / Impress / HTML',
    payload: {
      presentationData: {
        theme: 'editorial',
        markdown: `# Sidang Skripsi & Seminar Riset\n\n- **Judul**: Optimasi Kolaborasi Dokumen & Sitasi Ilmiah di Edge\n- **Penyaji**: Mahasiswa Peneliti · Fakultas Ilmu Komputer\n- **Referensi**: Terintegrasi dengan Mendeley & \`cite.vz.gay\`\n\n---\n\n# 1. Latar Belakang & Motivasi\n\n- Biaya lisensi perangkat lunak komersial menjadi beban bagi mahasiswa\n- Solusi sumber terbuka tradisional belum memiliki integrasi API Mendeley langsung di web\n- VZ Desk + \`cite.vz.gay\` menghadirkan alternatif legal, ringan, dan kolaboratif\n\n---\n\n# 2. Metodologi & Arsitektur Sistem\n\n- **Penyimpanan**: Cloudflare D1 + Kompresi Media WebP / AVIF / JPEG XL\n- **Interoperabilitas**: Konversi otomatis berkas MS Office & LibreOffice\n- **Standar Sitasi**: APA 7th, IEEE, Harvard, Chicago\n\n---\n\n# 3. Hasil Eksperimen & Evaluasi\n\n- Penghematan kuota penyimpanan gambar R2 mencapai **65% – 78%**\n- Waktu konversi dokumen \`.docx\` & \`.odt\` di peramban **< 120 ms**\n- Skor kepuasan pengguna mobile dan desktop **4.8 / 5.0**\n\n---\n\n# 4. Kesimpulan & Publikasi Lanjutan\n\n- Sistem siap dipublikasikan ke direktori **\`view.vz.gay\`**\n- Naskah lengkap dikirimkan ke portal OJS **\`journal.vz.gay\`**\n- Terima kasih — Sesi Tanya Jawab`,
      },
    },
  },
  {
    id: 'tpl-forms-academic-survey',
    docType: 'forms',
    category: { id: 'Survei & Kuesioner Riset', en: 'Research Survey & Questionnaire' },
    name: {
      id: 'Kuesioner Penelitian Skripsi & Skala Likert',
      en: 'Academic Research Questionnaire & Likert Survey',
    },
    description: {
      id: 'Kuesioner riset mahasiswa dengan skala penilaian 1–5 dan ekspor langsung ke VZ Sheets / .ods.',
      en: 'Academic research survey with 1-5 rating questions and direct export to VZ Sheets / .ods.',
    },
    badge: 'forms.vz.gay / ODS',
    payload: {
      formData: {
        description:
          'Kuesioner penelitian akademik mengenai kemudahan penggunaan ruang kerja kolaboratif dan manajemen sitasi ilmiah.',
        submitLabel: 'Kirim Jawaban Responden',
        fields: [
          {
            id: 'f-name',
            label: 'Nama / Inisial Responden',
            type: 'text',
            required: true,
            placeholder: 'Mis. R.P.',
          },
          {
            id: 'f-affiliation',
            label: 'Status Akademik / Profesi',
            type: 'select',
            required: true,
            options: ['Mahasiswa S1', 'Mahasiswa Pascasarjana', 'Dosen / Peneliti', 'Praktisi Industri'],
          },
          {
            id: 'f-rating-ease',
            label: 'Kemudahan konversi berkas MS Office / LibreOffice (1–5)',
            type: 'rating',
            required: true,
          },
          {
            id: 'f-rating-cite',
            label: 'Manfaat integrasi Mendeley & cite.vz.gay untuk penyusunan karya ilmiah (1–5)',
            type: 'rating',
            required: true,
          },
          {
            id: 'f-feedback',
            label: 'Saran Pengembangan Fitur Berikutnya',
            type: 'textarea',
            required: false,
            placeholder: 'Tuliskan masukan Anda...',
          },
        ],
        responses: [],
      },
    },
  },
  {
    id: 'tpl-diary-lecture-onenote',
    docType: 'diary',
    category: { id: 'Catatan Kuliah (OneNote)', en: 'Lecture Notebook (OneNote)' },
    name: {
      id: 'Buku Catatan Kuliah & Ringkasan Literatur (OneNote)',
      en: 'University Lecture Notebook & Literature Digest (OneNote)',
    },
    description: {
      id: 'Buku catatan perkuliahan mingguan yang dapat diekspor ke Microsoft OneNote (.one.html / .mht) dan PDF.',
      en: 'Weekly university lecture notebook exportable to Microsoft OneNote (.one.html / .mht) and PDF.',
    },
    badge: 'OneNote / ODT / PDF',
    payload: {
      diaryData: {
        notebookName: 'Catatan Perkuliahan & Kajian Literatur Semester Ganjil',
        entries: [
          {
            id: 'dr-lec-1',
            date: '2026-11-26',
            title: 'Minggu 10: Sistem Terdistribusi & Konsistensi Data',
            mood: 'focused',
            tags: ['kuliah', 'distributed-systems', 'onenote'],
            body: 'Pokok Bahasan:\n1. Perbandingan protokol konsistensi WebSocket real-time vs REST.\n2. Penerapan monotonic version guard untuk mencegah penimpaan dokumen kolaboratif.\n\nTindak Lanjut:\n- Baca paper Pratama & Kusuma (2026) di cite.vz.gay.',
          },
          {
            id: 'dr-lec-2',
            date: '2026-11-24',
            title: 'Minggu 9: Standar Kompresi Citra WebP, AVIF, dan JPEG XL',
            mood: 'energized',
            tags: ['multimedia', 'r2-storage', 'riset'],
            body: 'Ringkasan:\n- AVIF dan JPEG XL menawarkan rasio kompresi jauh lebih tinggi dibanding JPEG klasik.\n- Sangat efektif untuk menghemat kuota penyimpanan dokumen berbasis cloud.',
          },
        ],
      },
    },
  },
  {
    id: 'tpl-press-academic-journal',
    docType: 'press',
    category: { id: 'Jurnal Ilmiah (journal.vz.gay)', en: 'Academic Journal (journal.vz.gay)' },
    name: {
      id: 'Artikel Jurnal Ilmiah 2 Kolom (Pratinjau journal.vz.gay)',
      en: '2-Column Academic Journal Article (journal.vz.gay Preview)',
    },
    description: {
      id: 'Tata letak jurnal ilmiah 2 kolom standar OJS (journal.vz.gay) lengkap dengan abstrak dan sitasi.',
      en: 'Standard 2-column OJS academic journal layout (journal.vz.gay) with abstract and citations.',
    },
    badge: 'OJS / ODT / PDF',
    payload: {
      pressData: {
        format: 'a4',
        columns: 2,
        masthead: 'VZ JOURNAL OF OPEN SCIENCE · JOURNAL.VZ.GAY',
        issueLabel: 'Vol. 14 No. 2 · ISSN 2984-VZ01 · November 2026',
        leadTitle: 'Arsitektur Pengolah Dokumen Terbuka & Manajemen Sitasi Akademik di Edge',
        leadSummary:
          'Implementasi ruang kerja web kolaboratif dengan dukungan OpenDocument (.odt, .ods, .odp), integrasi Mendeley API via cite.vz.gay, dan kompresi media hemat R2.',
        sections: [
          {
            id: 'pb-j1',
            kicker: 'ARTIKEL RISET UTAMA',
            heading: 'Interoperabilitas OpenDocument & Konversi Otomatis Office',
            body: 'Artikel ini mengkaji implementasi ruang kerja web kolaboratif yang mendukung konversi langsung berkas OpenDocument (.odt, .ods, .odp) dan Microsoft Office tanpa ketergantungan lisensi berbayar.',
          },
          {
            id: 'pb-j2',
            kicker: 'STUDI EMPIRIS R2',
            heading: 'Evaluasi Penghematan Penyimpanan Objek melalui Kompresi AVIF & JPEG XL',
            body: 'Pembatasan ukuran unggahan media yang dikombinasikan dengan transkoding otomatis ke WebP, AVIF, dan JPEG XL mampu menurunkan beban penyimpanan hingga 74% dengan kualitas visual terjaga.',
          },
        ],
      },
    },
  },
  {
    id: 'tpl-flow-org-chart',
    docType: 'flowcharts',
    category: { id: 'Alur Redaksi & Sistem', en: 'Editorial & System Flow' },
    name: {
      id: 'Struktur Organisasi & Alur Persetujuan Redaksi',
      en: 'Organizational Chart & Editorial Approval Workflow',
    },
    description: {
      id: 'Diagram struktur tim redaksi jurnal dan alur peninjauan sejawat (peer-review).',
      en: 'Editorial board organizational chart and peer-review approval workflow.',
    },
    badge: 'ODG / SVG / PNG',
    payload: {
      flowchartData: {
        nodes: [
          { id: 'fn-1', kind: 'start', label: 'Penulis Naskah', sublabel: 'docs.vz.gay', x: 50, y: 180 },
          { id: 'fn-2', kind: 'process', label: 'Verifikasi Sitasi', sublabel: 'cite.vz.gay', x: 280, y: 180 },
          { id: 'fn-3', kind: 'decision', label: 'Peer Review OJS', sublabel: 'journal.vz.gay', x: 510, y: 180 },
          { id: 'fn-4', kind: 'edge', label: 'Publikasi Terindeks', sublabel: 'view.vz.gay', x: 700, y: 100 },
          { id: 'fn-5', kind: 'storage', label: 'Arsip .anf Vault', sublabel: 'AES-256-GCM', x: 700, y: 260 },
        ],
        edges: [
          { id: 'fe-1', from: 'fn-1', to: 'fn-2', label: 'Submit' },
          { id: 'fe-2', from: 'fn-2', to: 'fn-3', label: 'Valid' },
          { id: 'fe-3', from: 'fn-3', to: 'fn-4', label: 'Accepted' },
          { id: 'fe-4', from: 'fn-3', to: 'fn-5', label: 'Archive' },
        ],
      },
    },
  },
  {
    id: 'tpl-draw-mindmap',
    docType: 'draw',
    category: { id: 'Ilustrasi & Peta Konsep', en: 'Illustration & Mindmap' },
    name: {
      id: 'Peta Konsep Riset & Infografis Vektor (Mindmap)',
      en: 'Research Concept Mindmap & Vector Infographic',
    },
    description: {
      id: 'Kanvas peta konsep vektor dengan palet warna terstruktur untuk brainstorming proyek.',
      en: 'Vector concept mindmap canvas with structured color palette for project brainstorming.',
    },
    badge: 'ODG / SVG / PNG',
    payload: {
      drawData: {
        width: 800,
        height: 480,
        background: '#FFFFFF',
        showGrid: true,
        shapes: [
          {
            id: 'mm-center',
            kind: 'rect',
            x: 290,
            y: 170,
            w: 220,
            h: 85,
            stroke: '#1D4ED8',
            fill: '#DBEAFE',
            strokeWidth: 3,
            text: 'Ekosistem Riset vz.gay',
          },
          {
            id: 'mm-left',
            kind: 'ellipse',
            x: 45,
            y: 70,
            w: 190,
            h: 80,
            stroke: '#059669',
            fill: '#D1FAE5',
            strokeWidth: 2,
            text: 'cite.vz.gay (Mendeley)',
          },
          {
            id: 'mm-right',
            kind: 'ellipse',
            x: 565,
            y: 70,
            w: 195,
            h: 80,
            stroke: '#7C3AED',
            fill: '#EDE9FE',
            strokeWidth: 2,
            text: 'journal.vz.gay (OJS)',
          },
          {
            id: 'mm-bottom',
            kind: 'diamond',
            x: 300,
            y: 310,
            w: 200,
            h: 100,
            stroke: '#D97706',
            fill: '#FEF3C7',
            strokeWidth: 2,
            text: 'view.vz.gay (Publikasi)',
          },
        ],
      },
    },
  },
  {
    id: 'tpl-craft-molecule',
    docType: 'craft',
    category: { id: 'Sains & Model 3D', en: '3D Science & Modeling' },
    name: {
      id: 'Struktur Molekul Sains 3D & Ikatan Atom',
      en: '3D Science Molecule Structure & Atomic Bonds',
    },
    description: {
      id: 'Model 3D molekul interaktif untuk bahan ajar kimia, fisika, dan presentasi sains.',
      en: 'Interactive 3D molecular model for chemistry, physics, and science presentations.',
    },
    badge: 'OBJ / STL / PLY',
    payload: {
      craftData: {
        wireframe: false,
        autoRotate: true,
        yaw: 32,
        pitch: 22,
        zoom: 1.05,
        shading: 'smooth',
        showAxes: true,
        primitives: [
          { id: 'mol-core', name: 'Atom Karbon Pusat', kind: 'sphere', x: 0, y: 0, z: 0, sx: 1.3, sy: 1.3, sz: 1.3, color: '#2563EB' },
          { id: 'mol-o1', name: 'Atom Oksigen Kiri', kind: 'sphere', x: -2.1, y: 0.6, z: 0, sx: 1.0, sy: 1.0, sz: 1.0, color: '#DC2626' },
          { id: 'mol-o2', name: 'Atom Oksigen Kanan', kind: 'sphere', x: 2.1, y: 0.6, z: 0, sx: 1.0, sy: 1.0, sz: 1.0, color: '#DC2626' },
          { id: 'mol-h1', name: 'Atom Hidrogen Atas', kind: 'sphere', x: 0, y: 2.0, z: 0.8, sx: 0.8, sy: 0.8, sz: 0.8, color: '#10B981' },
          { id: 'mol-b1', name: 'Ikatan Kovalen 1', kind: 'cylinder', x: -1.05, y: 0.3, z: 0, sx: 1.1, sy: 0.25, sz: 0.25, color: '#94A3B8' },
          { id: 'mol-b2', name: 'Ikatan Kovalen 2', kind: 'cylinder', x: 1.05, y: 0.3, z: 0, sx: 1.1, sy: 0.25, sz: 0.25, color: '#94A3B8' },
        ],
      },
    },
  },
  {
    id: 'tpl-design-certificate',
    docType: 'design',
    category: { id: 'Sertifikat & Publikasi Visual', en: 'Certificates & Visual Assets' },
    name: {
      id: 'Sertifikat Seminar & Penghargaan Akademik (16:9)',
      en: 'Academic Seminar & Appreciation Certificate (16:9)',
    },
    description: {
      id: 'Desain sertifikat seminar/lokakarya siap cetak dan unduh dalam format PNG, WebP, SVG, atau ODG.',
      en: 'Seminar/workshop certificate design ready to export in PNG, WebP, SVG, or ODG.',
    },
    badge: 'PNG / WebP / ODG',
    payload: {
      designData: {
        preset: '16:9',
        width: 800,
        height: 450,
        background: '#F8FAFC',
        layers: [
          {
            id: 'cert-border',
            kind: 'rect',
            name: 'Bingkai Sertifikat',
            x: 40,
            y: 32,
            w: 720,
            h: 386,
            fill: '#FFFFFF',
            opacity: 1,
            radius: 16,
          },
          {
            id: 'cert-badge',
            kind: 'badge',
            name: 'Header Institusi',
            text: 'SERTIFIKAT PENGHARGAAN AKADEMIK · VZ DESK',
            x: 210,
            y: 64,
            w: 380,
            h: 40,
            fill: '#1D4ED8',
            textColor: '#FFFFFF',
            fontSize: 13,
            opacity: 1,
          },
          {
            id: 'cert-title',
            kind: 'text',
            name: 'Nama Penerima',
            text: 'Dr. Raka Pratama, M.Kom.',
            x: 160,
            y: 165,
            w: 480,
            h: 64,
            fill: '#0F172A',
            textColor: '#0F172A',
            fontSize: 34,
            fontFamily: 'display',
            opacity: 1,
          },
          {
            id: 'cert-sub',
            kind: 'text',
            name: 'Keterangan',
            text: 'Atas kontribusi sebagai Pemakalah Utama Lokakarya Kolaborasi Ilmiah & Sitasi Terbuka',
            x: 110,
            y: 245,
            w: 580,
            h: 48,
            fill: '#475569',
            textColor: '#475569',
            fontSize: 15,
            fontFamily: 'sans',
            opacity: 1,
          },
        ],
      },
    },
  },
  {
    id: 'tpl-motion-lower-third',
    docType: 'motion',
    category: { id: 'Animasi Siaran & Webinar', en: 'Broadcast & Webinar Motion' },
    name: {
      id: 'Lower-Third Nama Pembicara Seminar (GIF / MP4 / 3GP)',
      en: 'Speaker Lower-Third Broadcast Banner (GIF / MP4 / 3GP)',
    },
    description: {
      id: 'Animasi banner nama pembicara untuk siaran webinar dan video presentasi.',
      en: 'Animated speaker name lower-third banner for webinars and video presentations.',
    },
    badge: 'GIF / MP4 / MPEG / 3GP',
    payload: {
      motionData: {
        durationSec: 4,
        fps: 30,
        background: '#0F172A',
        tracks: [
          {
            id: 'lt-bar',
            name: 'Banner Utama',
            shape: 'pill',
            color: '#2563EB',
            size: 56,
            easing: 'easeOut',
            startX: -120,
            startY: 280,
            endX: 260,
            endY: 280,
            startScale: 0.9,
            endScale: 1,
            startRotate: 0,
            endRotate: 0,
            startOpacity: 0,
            endOpacity: 1,
          },
          {
            id: 'lt-text',
            name: 'Judul Pembicara',
            shape: 'text',
            text: 'Dr. Raka Pratama · cite.vz.gay',
            color: '#F8FAFC',
            size: 32,
            easing: 'easeInOut',
            startX: 120,
            startY: 320,
            endX: 280,
            endY: 280,
            startScale: 0.85,
            endScale: 1,
            startRotate: 0,
            endRotate: 0,
            startOpacity: 0,
            endOpacity: 1,
          },
        ],
      },
    },
  },
  {
    id: 'tpl-metrics-quarterly',
    docType: 'metrics',
    category: { id: 'Analitik Publikasi', en: 'Publication Analytics' },
    name: {
      id: 'Laporan Trafik & Pembaca Publikasi Kuartal (view.vz.gay)',
      en: 'Quarterly Publication Readership & SEO Metrics Report',
    },
    description: {
      id: 'Dasbor metrik kunjungan publikasi UGC terindeks di view.vz.gay dan pub.vz.gay.',
      en: 'Readership analytics dashboard for indexed UGC publications on view.vz.gay and pub.vz.gay.',
    },
    badge: 'ODS / Calc',
    payload: {
      metricsData: {
        siteDomain: 'view.vz.gay',
        period: '30d',
        series: [
          { date: '21 Nov', views: 1420, visitors: 910, ugcReads: 740 },
          { date: '22 Nov', views: 1680, visitors: 1050, ugcReads: 890 },
          { date: '23 Nov', views: 1950, visitors: 1240, ugcReads: 1020 },
          { date: '24 Nov', views: 2210, visitors: 1410, ugcReads: 1190 },
          { date: '25 Nov', views: 2540, visitors: 1630, ugcReads: 1380 },
          { date: '26 Nov', views: 2890, visitors: 1840, ugcReads: 1590 },
          { date: '27 Nov', views: 3120, visitors: 2010, ugcReads: 1740 },
        ],
        topPages: [],
        referrers: [],
      },
    },
  },
  {
    id: 'tpl-chat-release-room',
    docType: 'chat',
    category: { id: 'Komunikasi Tim', en: 'Team Communication' },
    name: {
      id: 'Ruang Diskusi Tim Riset & Koordinasi Rilis',
      en: 'Research Team Discussion & Release Coordination Room',
    },
    description: {
      id: 'Kanal diskusi tim multi-topik (#koordinasi-rilis, #bimbingan-riset) dengan ekspor transkrip .odt.',
      en: 'Multi-channel team chat workspace (#release, #research-review) with .odt transcript export.',
    },
    badge: 'ODT Transcript',
    payload: {
      chatData: {
        channels: [
          {
            id: 'ch-rilis',
            name: '#koordinasi-rilis',
            topic: 'Persiapan peluncuran dokumen dan publikasi ke view.vz.gay',
            messages: [
              {
                id: 'm-1',
                senderName: 'Raka Pratama',
                senderEmail: 'raka@imy.li',
                text: 'Seluruh template dokumen dan integrasi sitasi cite.vz.gay sudah siap digunakan.',
                sentAt: '2026-11-26T09:00:00.000Z',
              },
              {
                id: 'm-2',
                senderName: 'Nadia Kusuma',
                senderEmail: 'nadia@imy.li',
                text: 'Siap, naskah jurnal 2 kolom juga sudah selaras dengan format journal.vz.gay.',
                sentAt: '2026-11-26T09:05:00.000Z',
              },
            ],
          },
          {
            id: 'ch-riset',
            name: '#bimbingan-riset',
            topic: 'Diskusi metodologi dan daftar pustaka Mendeley',
            messages: [
              {
                id: 'm-3',
                senderName: 'Raka Pratama',
                senderEmail: 'raka@imy.li',
                text: 'Gunakan fitur Impor .bib / .ris atau DOI Lookup untuk menyisipkan sitasi APA 7th.',
                sentAt: '2026-11-26T09:15:00.000Z',
              },
            ],
          },
        ],
      },
    },
  },
  {
    id: 'tpl-groups-academic-board',
    docType: 'groups',
    category: { id: 'Manajemen Hak Akses SSO', en: 'SSO Access Groups' },
    name: {
      id: 'Grup Hak Akses Tim Riset & Dewan Redaksi',
      en: 'Research Lab & Editorial Board ACL Groups',
    },
    description: {
      id: 'Grup kolaborator berbasis email SSO Auth0 untuk berbagi dokumen sekali klik.',
      en: 'Auth0 SSO email permission groups for one-click document sharing.',
    },
    badge: 'ODS / SSO ACL',
    payload: {
      groupsData: {
        groups: [
          {
            id: 'grp-editorial',
            name: 'Dewan Redaksi & Reviewer Jurnal',
            handle: 'dewan-redaksi-jurnal',
            description: 'Akses penyuntingan naskah kolaboratif untuk persiapan publikasi journal.vz.gay.',
            defaultRole: 'editor',
            members: [
              { email: 'raka@imy.li', name: 'Dr. Raka Pratama', role: 'editor' },
              { email: 'nadia@imy.li', name: 'Ir. Nadia Kusuma', role: 'editor' },
            ],
          },
          {
            id: 'grp-mahasiswa',
            name: 'Kelompok Riset Mahasiswa',
            handle: 'kelompok-riset-mahasiswa',
            description: 'Grup mahasiswa bimbingan skripsi dan kolaborasi data.',
            defaultRole: 'commenter',
            members: [
              { email: 'arif@imy.li', name: 'Arif Wijaya', role: 'commenter' },
            ],
          },
        ],
      },
    },
  },
  {
    id: 'tpl-contacts-academic-directory',
    docType: 'contacts',
    category: { id: 'Direktori & Mail Merge', en: 'Directory & Mail Merge' },
    name: {
      id: 'Direktori Kontak Dosen, Peneliti & Mitra Eksternal (.vcf)',
      en: 'Academic Faculty, Researcher & Partner Contact Directory (.vcf)',
    },
    description: {
      id: 'Buku alamat terverifikasi SSO yang otomatis terhubung ke Surat Massal (Mailings) dan modal Berbagi.',
      en: 'SSO-verified address book linked to Mail Merge (Mailings) and the Share modal.',
    },
    badge: 'VCF / ODS / CSV',
    payload: {
      contactsData: {
        contacts: [
          {
            id: 'ct-tpl-1',
            name: 'Dr. Raka Pratama, M.Kom.',
            ssoEmail: 'raka@imy.li',
            imyMail: 'raka@imy.li',
            org: 'Universitas Nusantara',
            role: 'Ketua Program Studi',
            groupTag: 'Academic Board',
          },
          {
            id: 'ct-tpl-2',
            name: 'Ir. Nadia Kusuma, M.T.',
            ssoEmail: 'nadia@imy.li',
            imyMail: 'nadia@imy.li',
            org: 'Pusat Riset Sistem Terdistribusi',
            role: 'Koordinator Riset',
            groupTag: 'Research Partner',
          },
          {
            id: 'ct-tpl-3',
            name: 'Prof. Budi Santoso, Ph.D.',
            ssoEmail: 'budi@imy.li',
            imyMail: 'budi@imy.li',
            org: 'Portal Jurnal OJS (journal.vz.gay)',
            role: 'Mitra Publikasi',
            groupTag: 'Editorial',
          },
        ],
      },
    },
  },
  // =========================================================================
  // EXPANDED TEMPLATES ACROSS ALL 17 VZ DESK APPS (>=3 templates per app)
  // =========================================================================
  {
    id: 'tpl-pres-lecture-course',
    docType: 'presentations',
    category: { id: 'Pendidikan & Kuliah', en: 'Education & Lecture' },
    name: {
      id: 'Dek Materi Kuliah & Seminar Akademik (16:9)',
      en: 'University Lecture & Academic Seminar Deck (16:9)',
    },
    description: {
      id: 'Slide perkuliahan lengkap dengan tujuan pembelajaran, studi kasus, dan catatan pembicara (Speaker Notes).',
      en: 'Structured lecture slides with learning objectives, case study, and presenter speaker notes.',
    },
    badge: 'ODP / PDF / HTML',
    payload: {
      presentationData: {
        theme: 'editorial',
        transition: 'fade',
        speakerNotes: {
          0: 'Sapa peserta dan jelaskan capaian pembelajaran pertemuan hari ini.',
          1: 'Tekankan perbedaan pendekatan konvensional vs berbasis sistem terdistribusi.',
          2: 'Buka sesi tanya jawab 10 menit dan bagikan tautan referensi cite.vz.gay.',
        },
        markdown: `# Sistem Informasi Terdistribusi\nPertemuan 04 · Fakultas Ilmu Komputer\n\n---\n\n## Capaian Pembelajaran\n- Memahami arsitektur edge computing & replikasi data\n- Mengevaluasi trade-off konsistensi vs latensi\n- Menerapkan standar format terbuka OASIS OpenDocument\n\n---\n\n## Studi Kasus & Diskusi\n1. Bagaimana menjaga integritas kolaborasi real-time?\n2. Mengapa enkripsi sisi klien penting untuk privasi data?\n\n> Referensi lengkap tersedia di **cite.vz.gay**`,
      },
    },
  },
  {
    id: 'tpl-forms-event-rsvp',
    docType: 'forms',
    category: { id: 'Acara & Registrasi', en: 'Events & Registration' },
    name: {
      id: 'Formulir Registrasi Seminar / Workshop & Sertifikat',
      en: 'Seminar / Workshop Registration & Certificate Form',
    },
    description: {
      id: 'Kumpulkan pendaftaran peserta seminar, pilihan sesi, dan nama lengkap untuk e-sertifikat otomatis.',
      en: 'Collect event registrations, track selections, and full names for automated certificates.',
    },
    badge: 'Formulir Publik',
    payload: {
      formData: {
        description: 'Silakan isi data pendaftaran seminar nasional. Nama lengkap akan tercetak pada e-sertifikat.',
        submitLabel: 'Daftar Sekarang',
        fields: [
          { id: 'f-name', label: 'Nama Lengkap & Gelar', type: 'text', required: true, placeholder: 'Dr. Raka Pratama' },
          { id: 'f-email', label: 'Email Aktif', type: 'email', required: true, placeholder: 'nama@kampus.ac.id' },
          { id: 'f-track', label: 'Pilihan Sesi Workshop', type: 'select', required: true, options: ['Penulisan Ilmiah & Sitasi', 'Analisis Ekonometrika', 'Desain Publikasi Digital'] },
          { id: 'f-q', label: 'Pertanyaan untuk Pembicara', type: 'textarea', required: false, placeholder: 'Opsional...' },
        ],
        responses: [],
      },
    },
  },
  {
    id: 'tpl-diary-research-logbook',
    docType: 'diary',
    category: { id: 'Logbook Riset & Harian', en: 'Research & Daily Logbook' },
    name: {
      id: 'Logbook Harian Skripsi, Lab & Catatan Pribadi (.diary / .anf)',
      en: 'Thesis & Lab Research Logbook (.diary / .anf)',
    },
    description: {
      id: 'Buku catatan harian riset yang bisa diekspor ke format global .diary maupun brankas terenkripsi .anf.',
      en: 'Daily research logbook ready for portable .diary export or AES-256-GCM .anf encryption.',
    },
    badge: '.diary / .anf / PDF',
    payload: {
      diaryData: {
        notebookName: 'Logbook Riset & Catatan Pribadi 2026',
        entries: [
          {
            id: 'de-log-1',
            date: '2026-11-26',
            title: 'Uji Coba Dataset & Validasi Hipotesis Awal',
            mood: 'focused',
            tags: ['skripsi', 'eksperimen', 'bab-4'],
            body: 'Hari ini berhasil membersihkan 420 baris data responden dan menjalankan uji regresi awal di VZ Ekonometrics. Nilai R-squared mencapai 0.84 dengan p-value < 0.01.',
          },
          {
            id: 'de-log-2',
            date: '2026-11-27',
            title: 'Catatan Bimbingan Dosen & Revisi Sitasi',
            mood: 'reflective',
            tags: ['bimbingan', 'referensi'],
            body: 'Perlu menambahkan 5 referensi jurnal internasional terbaru melalui cite.vz.gay serta merapikan penomoran halaman pada lampiran.',
          },
        ],
      },
    },
  },
  {
    id: 'tpl-press-campus-brochure',
    docType: 'press',
    category: { id: 'Brosur & Pamflet', en: 'Brochure & Flyer' },
    name: {
      id: 'Brosur Lipat 3 Kolom — Profil Program & Layanan',
      en: 'Tri-Fold 3-Column Program & Services Brochure',
    },
    description: {
      id: 'Tata letak brosur cetak 3 kolom siap ekspor PDF A4 atau ODT untuk promosi kampus, UMKM, dan komunitas.',
      en: 'Print-ready 3-column brochure layout for A4 PDF or ODT publishing.',
    },
    badge: 'PDF A4 / ODT',
    payload: {
      pressData: {
        format: 'brochure',
        columns: 3,
        masthead: 'BROSUR RESMI PROGRAM UNGGULAN 2026',
        issueLabel: 'Edisi Cetak A4 · 3 Kolom',
        leadTitle: 'Produktivitas Terbuka untuk Mahasiswa, Peneliti & Tim Kreatif',
        leadSummary: 'Satu ekosistem terintegrasi dengan 17 aplikasi produktivitas, manajer referensi cite.vz.gay, dan brankas enkripsi .anf.',
        sections: [
          { id: 'pr-b1', kicker: 'KOLOM 01', heading: 'Dokumen & Publikasi', body: 'Tulis skripsi, proposal, buletin, hingga presentasi interaktif dengan dukungan penuh OpenDocument dan MS Office.' },
          { id: 'pr-b2', kicker: 'KOLOM 02', heading: 'Riset & Analisis Data', body: 'Jalankan kalkulasi ilmiah di VZ Math, regresi OLS di VZ Ekonometrics, dan kelola daftar pustaka di cite.vz.gay.' },
          { id: 'pr-b3', kicker: 'KOLOM 03', heading: 'Privasi & Enkripsi', body: 'Lindungi jurnal pribadi dan dokumen rahasia dengan enkripsi sisi klien AES-256-GCM berformat .anf.' },
        ],
      },
    },
  },
  {
    id: 'tpl-flow-incident-response',
    docType: 'flowcharts',
    category: { id: 'SOP & Operasional', en: 'SOP & Operations' },
    name: {
      id: 'Diagram Alur SOP Penanganan Insiden & Eskalasi IT',
      en: 'IT Incident Response & Escalation Flowchart SOP',
    },
    description: {
      id: 'Alur keputusan triase insiden dari deteksi alert, isolasi, mitigasi, hingga post-mortem.',
      en: 'Decision workflow for incident triage, containment, remediation, and post-mortem review.',
    },
    badge: 'SVG / ODG / PNG',
    payload: {
      flowchartData: {
        nodes: [
          { id: 'fn-1', label: 'Deteksi Alert', sublabel: 'Monitoring 24/7', kind: 'start', x: 60, y: 120 },
          { id: 'fn-2', label: 'Kritis (P1)?', sublabel: 'Evaluasi Dampak', kind: 'decision', x: 260, y: 120 },
          { id: 'fn-3', label: 'Isolasi & Hotfix', sublabel: 'Tim On-Call', kind: 'process', x: 480, y: 60 },
          { id: 'fn-4', label: 'Tiket Normal', sublabel: 'Sprint Backlog', kind: 'process', x: 480, y: 200 },
          { id: 'fn-5', label: 'Laporan Post-Mortem', sublabel: 'Arsip VZ Docs', kind: 'storage', x: 700, y: 120 },
        ],
        edges: [
          { id: 'fe-1', from: 'fn-1', to: 'fn-2', label: 'Triase' },
          { id: 'fe-2', from: 'fn-2', to: 'fn-3', label: 'Ya (P1)' },
          { id: 'fe-3', from: 'fn-2', to: 'fn-4', label: 'Tidak' },
          { id: 'fe-4', from: 'fn-3', to: 'fn-5', label: 'Selesai' },
          { id: 'fe-5', from: 'fn-4', to: 'fn-5', label: 'Tutup' },
        ],
      },
    },
  },
  {
    id: 'tpl-draw-wireframe-ui',
    docType: 'draw',
    category: { id: 'UI Wireframe & Sketsa', en: 'UI Wireframe & Sketch' },
    name: {
      id: 'Wireframe Aplikasi Mobile & Web (Vektor SVG/ODG)',
      en: 'Mobile & Web App UI Wireframe (SVG/ODG Vector)',
    },
    description: {
      id: 'Kerangka wireframe antarmuka aplikasi siap sunting untuk presentasi produk dan dokumentasi teknis.',
      en: 'Editable UI wireframe vector canvas for product specs and design reviews.',
    },
    badge: 'SVG / ODG / PNG',
    payload: {
      drawData: {
        width: 960,
        height: 540,
        background: '#F8FAFC',
        showGrid: true,
        shapes: [
          { id: 'dw-1', kind: 'rect', x: 80, y: 50, w: 260, h: 440, stroke: '#1E293B', fill: '#FFFFFF', strokeWidth: 2, text: 'Mobile Frame (390px)' },
          { id: 'dw-2', kind: 'rect', x: 100, y: 80, w: 220, h: 48, stroke: '#2563EB', fill: '#EFF6FF', strokeWidth: 2, text: 'Top Navigation Bar' },
          { id: 'dw-3', kind: 'rect', x: 400, y: 50, w: 480, h: 440, stroke: '#1E293B', fill: '#FFFFFF', strokeWidth: 2, text: 'Desktop Dashboard Canvas' },
          { id: 'dw-4', kind: 'rect', x: 424, y: 90, w: 120, h: 370, stroke: '#64748B', fill: '#F1F5F9', strokeWidth: 1.5, text: 'Sidebar' },
          { id: 'dw-5', kind: 'rect', x: 564, y: 90, w: 292, h: 170, stroke: '#16A34A', fill: '#F0FDF4', strokeWidth: 1.5, text: 'KPI Overview Card' },
        ],
      },
    },
  },
  {
    id: 'tpl-design-event-certificate',
    docType: 'design',
    category: { id: 'Sertifikat & Penghargaan', en: 'Certificates & Awards' },
    name: {
      id: 'Desain Sertifikat Penghargaan & Kelulusan Workshop',
      en: 'Workshop Completion & Appreciation Certificate',
    },
    description: {
      id: 'Kanvas desain sertifikat resolusi tinggi dengan tipografi elegan siap ekspor PNG, WebP, atau SVG.',
      en: 'High-resolution award certificate design ready for PNG, WebP, or SVG export.',
    },
    badge: 'PNG / WebP / SVG',
    payload: {
      designData: {
        preset: 'a4',
        width: 1200,
        height: 850,
        background: '#FFFDF7',
        layers: [
          { id: 'dl-border', kind: 'rect', name: 'Bingkai Emas', x: 36, y: 36, w: 1128, h: 778, fill: '#FFFDF7', stroke: '#B45309', strokeWidth: 3, opacity: 1, radius: 18 },
          { id: 'dl-kicker', kind: 'text', name: 'Header', x: 420, y: 120, w: 360, h: 40, text: 'SERTIFIKAT PENGHARGAAN', fontSize: 22, textColor: '#B45309', fill: 'transparent', fontWeight: 'bold', textAlign: 'center', opacity: 1 },
          { id: 'dl-name', kind: 'text', name: 'Nama Penerima', x: 260, y: 320, w: 680, h: 72, text: 'Dr. Raka Pratama, M.Kom.', fontSize: 48, textColor: '#0F172A', fill: 'transparent', fontWeight: 'bold', textAlign: 'center', opacity: 1 },
          { id: 'dl-desc', kind: 'text', name: 'Keterangan', x: 220, y: 440, w: 760, h: 60, text: 'Atas partisipasi aktif sebagai Pemateri dalam Workshop Publikasi Ilmiah & VZ Desk 2026', fontSize: 20, textColor: '#475569', fill: 'transparent', textAlign: 'center', opacity: 1 },
        ],
      },
    },
  },
  {
    id: 'tpl-motion-social-reel',
    docType: 'motion',
    category: { id: 'Konten Media Sosial', en: 'Social Media Motion' },
    name: {
      id: 'Animasi Promo Peluncuran Produk (Keyframe 60fps)',
      en: 'Product Launch Promo Motion Clip (60fps Keyframe)',
    },
    description: {
      id: 'Timeline animasi multi-objek untuk bumper promo dan unggahan video pendek format MP4/GIF/WebM.',
      en: 'Multi-object keyframe timeline for promo bumpers and short social video exports.',
    },
    badge: 'MP4 / GIF / SVG',
    payload: {
      motionData: {
        durationSec: 4,
        fps: 30,
        background: '#0F172A',
        showMotionPath: true,
        tracks: [
          {
            id: 'mt-p1',
            name: 'Badge Peluncuran',
            shape: 'rect',
            color: '#3B82F6',
            size: 110,
            easing: 'easeOut',
            startX: 120,
            startY: 225,
            endX: 640,
            endY: 225,
            startScale: 0.6,
            endScale: 1.15,
            startRotate: -12,
            endRotate: 8,
            startOpacity: 0.2,
            endOpacity: 1,
          },
          {
            id: 'mt-p2',
            name: 'Aksen Lingkaran',
            shape: 'circle',
            color: '#10B981',
            size: 64,
            easing: 'easeInOut',
            startX: 680,
            startY: 120,
            endX: 160,
            endY: 320,
            startScale: 0.8,
            endScale: 1.3,
            startRotate: 0,
            endRotate: 360,
            startOpacity: 0.4,
            endOpacity: 0.95,
          },
        ],
      },
    },
  },
  {
    id: 'tpl-math-calculus-physics',
    docType: 'math',
    category: { id: 'Kalkulus & Fisika', en: 'Calculus & Physics' },
    name: {
      id: 'Lembar Kerja Gelombang Harmonik & Osilasi Teredam',
      en: 'Harmonic Wave & Damped Oscillation Lab Sheet',
    },
    description: {
      id: 'Plot fungsi trigonometri teredam untuk praktikum fisika dasar dan kalkulus teknik.',
      en: 'Damped trigonometric function plot for physics and engineering calculus labs.',
    },
    badge: 'MathML / ODF / SVG',
    payload: {
      mathData: {
        plotExpression: 'exp(-0.15*x) * cos(2*x)',
        xMin: 0,
        xMax: 16,
        blocks: [
          { id: 'mb-h1', label: 'Osilasi Teredam', expression: 'exp(-0.15*2) * cos(2*2)', note: 'Evaluasi amplitudo pada t = 2s' },
          { id: 'mb-h2', label: 'Fungsi Sinc', expression: 'sin(1.5) / 1.5', note: 'Respons impuls filter sinyal' },
          { id: 'mb-h3', label: 'Polinomial Kubik', expression: '3^3 - 3*3', note: 'Nilai titik uji x = 3' },
        ],
      },
    },
  },
  {
    id: 'tpl-math-compound-finance',
    docType: 'math',
    category: { id: 'Matematika Keuangan', en: 'Financial Mathematics' },
    name: {
      id: 'Kurva Pertumbuhan Bunga Majemuk & Pertumbuhan Logistik',
      en: 'Compound Interest & Logistic Growth Curve',
    },
    description: {
      id: 'Simulasi kurva pertumbuhan eksponensial dan kapasitas pasar untuk kuliah manajemen & aktuaria.',
      en: 'Exponential and logistic growth simulation for finance and actuarial studies.',
    },
    badge: 'MathML / ODF',
    payload: {
      mathData: {
        plotExpression: '100 / (1 + 9 * exp(-0.4 * x))',
        xMin: 0,
        xMax: 20,
        blocks: [
          { id: 'mb-f1', label: 'Adopsi Logistik t=5', expression: '100 / (1 + 9 * exp(-0.4 * 5))', note: 'Kapasitas pasar K = 100, laju r = 0.4' },
          { id: 'mb-f2', label: 'Bunga Majemuk 8%/thn (10 thn)', expression: '10000000 * (1.08)^10', note: 'Nilai masa depan investasi Rp 10 juta' },
        ],
      },
    },
  },
  {
    id: 'tpl-ekono-gdp-inflation',
    docType: 'ekonometrics',
    category: { id: 'Makroekonomi', en: 'Macroeconomics' },
    name: {
      id: 'Analisis Regresi OLS: Investasi Pendidikan vs Indeks Produktivitas',
      en: 'OLS Regression: Education Investment vs Productivity Index',
    },
    description: {
      id: 'Dataset makroekonomi 8 observasi lengkap untuk latihan skripsi ekonomi, R², koefisien slope, dan scatter plot.',
      en: '8-observation macro dataset ready for OLS slope, intercept, R², and scatter plot.',
    },
    badge: 'ODS / CSV / SVG',
    payload: {
      ekonometricsData: {
        xLabel: 'Anggaran Riset & Pendidikan (% PDB)',
        yLabel: 'Indeks Produktivitas Regional',
        notes: 'Estimasi OLS lintas provinsi untuk menguji elastisitas investasi modal manusia terhadap produktivitas.',
        rows: [
          { id: 'ek-g1', label: 'Prov A', x: 1.8, y: 54 },
          { id: 'ek-g2', label: 'Prov B', x: 2.1, y: 59 },
          { id: 'ek-g3', label: 'Prov C', x: 2.5, y: 63 },
          { id: 'ek-g4', label: 'Prov D', x: 2.9, y: 68 },
          { id: 'ek-g5', label: 'Prov E', x: 3.3, y: 74 },
          { id: 'ek-g6', label: 'Prov F', x: 3.8, y: 79 },
          { id: 'ek-g7', label: 'Prov G', x: 4.2, y: 86 },
          { id: 'ek-g8', label: 'Prov H', x: 4.7, y: 91 },
        ],
      },
    },
  },
  {
    id: 'tpl-ekono-marketing-roas',
    docType: 'ekonometrics',
    category: { id: 'Bisnis & Pemasaran', en: 'Business & Marketing' },
    name: {
      id: 'Model Ekonometrika Belanja Iklan Digital vs Pendapatan Bulanan',
      en: 'Digital Ad Spend vs Monthly Revenue Econometric Model',
    },
    description: {
      id: 'Ukur dampak marginal setiap Rp 1 juta belanja pemasaran terhadap omzet penjualan bulanan.',
      en: 'Measure marginal revenue lift per unit of digital marketing spend using OLS regression.',
    },
    badge: 'ODS / CSV',
    payload: {
      ekonometricsData: {
        xLabel: 'Belanja Iklan (Juta IDR)',
        yLabel: 'Pendapatan Bulanan (Juta IDR)',
        notes: 'Analisis efisiensi pemasaran Q1-Q3 untuk proyeksi anggaran kampanye kuartal berikutnya.',
        rows: [
          { id: 'ek-m1', label: 'Jan', x: 12, y: 68 },
          { id: 'ek-m2', label: 'Feb', x: 15, y: 79 },
          { id: 'ek-m3', label: 'Mar', x: 18, y: 92 },
          { id: 'ek-m4', label: 'Apr', x: 22, y: 108 },
          { id: 'ek-m5', label: 'Mei', x: 25, y: 121 },
          { id: 'ek-m6', label: 'Jun', x: 30, y: 145 },
          { id: 'ek-m7', label: 'Jul', x: 34, y: 158 },
        ],
      },
    },
  },
  {
    id: 'tpl-metrics-saas-kpi',
    docType: 'metrics',
    category: { id: 'Produk & SaaS', en: 'Product & SaaS' },
    name: {
      id: 'Dasbor KPI Produk Mingguan: Pengguna Aktif, Retensi & Konversi',
      en: 'Weekly Product KPI Dashboard: Active Users, Retention & Conversion',
    },
    description: {
      id: 'Pantau metrik pertumbuhan aplikasi, tingkat retensi mingguan, dan performa halaman utama.',
      en: 'Track active user growth, weekly retention, and key feature adoption metrics.',
    },
    badge: 'ODS / CSV / PDF',
    payload: {
      metricsData: {
        siteDomain: 'desk.vz.gay',
        period: '30d',
        series: [
          { date: '2026-11-01', views: 3420, visitors: 2110, ugcReads: 890 },
          { date: '2026-11-08', views: 4180, visitors: 2640, ugcReads: 1120 },
          { date: '2026-11-15', views: 4950, visitors: 3080, ugcReads: 1410 },
          { date: '2026-11-22', views: 5870, visitors: 3690, ugcReads: 1790 },
        ],
        topPages: [
          { slug: 'panduan-vz-desk', title: 'Panduan Kolaborasi 17 Aplikasi VZ Desk', docType: 'docs', views: 4120, avgDurationSec: 264 },
          { slug: 'template-skripsi-apa', title: 'Template Skripsi & Sitasi cite.vz.gay', docType: 'docs', views: 3290, avgDurationSec: 318 },
        ],
        referrers: [
          { source: 'vz.gay', count: 4820 },
          { source: 'cite.vz.gay', count: 2140 },
          { source: 'view.vz.gay', count: 1860 },
        ],
      },
    },
  },
  {
    id: 'tpl-metrics-ojs-journal',
    docType: 'metrics',
    category: { id: 'Jurnal & Publikasi', en: 'Journal & Publishing' },
    name: {
      id: 'Laporan Statistik Pembaca & Unduhan Artikel OJS (journal.vz.gay)',
      en: 'OJS Academic Journal Readership & Downloads Report',
    },
    description: {
      id: 'Rekap jumlah pembaca artikel ilmiah, unduhan PDF, dan rujukan sitasi per terbitan jurnal.',
      en: 'Track paper views, PDF downloads, and citation referrals per journal issue.',
    },
    badge: 'ODS / CSV',
    payload: {
      metricsData: {
        siteDomain: 'journal.vz.gay',
        period: '90d',
        series: [
          { date: '2026-08-15', views: 1920, visitors: 1280, ugcReads: 940 },
          { date: '2026-09-15', views: 2290, visitors: 1510, ugcReads: 1190 },
          { date: '2026-10-15', views: 2680, visitors: 1790, ugcReads: 1420 },
          { date: '2026-11-15', views: 2950, visitors: 2040, ugcReads: 1680 },
        ],
        topPages: [
          { slug: 'ojs-edge-publishing-2026', title: 'Open-Access Academic Publishing on Edge Networks', docType: 'docs', views: 2940, avgDurationSec: 342 },
          { slug: 'opendocument-higher-ed', title: 'Interoperability of OASIS OpenDocument 1.3', docType: 'docs', views: 2180, avgDurationSec: 285 },
        ],
        referrers: [
          { source: 'cite.vz.gay', count: 3120 },
          { source: 'crossref.org', count: 1840 },
          { source: 'scholar.google.com', count: 1490 },
        ],
      },
    },
  },
  {
    id: 'tpl-chat-sprint-standup',
    docType: 'chat',
    category: { id: 'Tim Engineering & Produk', en: 'Engineering & Product' },
    name: {
      id: 'Kanal Daily Standup & Koordinasi Rilis Mingguan',
      en: 'Daily Standup & Weekly Release Coordination Channel',
    },
    description: {
      id: 'Ruang diskusi sinkron untuk pembaruan harian tim, blocker teknis, dan checklist rilis.',
      en: 'Team discussion room for daily updates, technical blockers, and release checklists.',
    },
    badge: 'Real-Time Chat',
    payload: {
      chatData: {
        channels: [
          {
            id: 'ch-standup-rilis',
            name: '#daily-standup-rilis',
            topic: 'Pembaruan harian tim, pelacakan bug prioritas, dan kesiapan rilis produksi.',
            messages: [
              { id: 'cm-s1', senderName: 'Dr. Raka Pratama', senderEmail: 'raka@imy.li', text: 'Pagi tim! Fokus hari ini: verifikasi keamanan VZ Links per akun & peluncuran subdomain cite.vz.gay.', sentAt: '2026-11-27T08:30:00.000Z' },
              { id: 'cm-s2', senderName: 'Ir. Nadia Kusuma', senderEmail: 'nadia@imy.li', text: 'Siap! Template seluruh 17 aplikasi dan ekspor .diary / .anf juga sudah masuk pengujian akhir.', sentAt: '2026-11-27T08:34:00.000Z' },
            ],
          },
        ],
      },
    },
  },
  {
    id: 'tpl-chat-thesis-advising',
    docType: 'chat',
    category: { id: 'Akademik & Bimbingan', en: 'Academic Advising' },
    name: {
      id: 'Ruang Diskusi Bimbingan Skripsi & Kelompok Riset',
      en: 'Thesis Advising & Research Group Discussion Room',
    },
    description: {
      id: 'Kanal komunikasi terstruktur antara dosen pembimbing dan mahasiswa untuk review bab dan sitasi.',
      en: 'Structured advising room for thesis milestones, draft reviews, and citation feedback.',
    },
    badge: 'Real-Time Chat',
    payload: {
      chatData: {
        channels: [
          {
            id: 'ch-bimbingan-skripsi',
            name: '#bimbingan-skripsi-2026',
            topic: 'Diskusi kemajuan Bab 1–5, olah data statistik, dan persiapan publikasi jurnal.',
            messages: [
              { id: 'cm-t1', senderName: 'Arif Wijaya', senderEmail: 'arif@imy.li', text: 'Selamat siang Pak, draf Bab 3 dan daftar pustaka APA dari cite.vz.gay sudah saya bagikan lewat VZ Docs.', sentAt: '2026-11-27T10:15:00.000Z' },
              { id: 'cm-t2', senderName: 'Dr. Raka Pratama', senderEmail: 'raka@imy.li', text: 'Terima kasih Arif, saya akan review bagian metodologi dan regresi OLS sore ini.', sentAt: '2026-11-27T10:22:00.000Z' },
            ],
          },
        ],
      },
    },
  },
  {
    id: 'tpl-groups-company-departments',
    docType: 'groups',
    category: { id: 'Organisasi & Divisi', en: 'Organization & Teams' },
    name: {
      id: 'Struktur Grup Divisi Perusahaan (Operasional, Keuangan, Legal)',
      en: 'Company Departments Access Groups (Ops, Finance, Legal)',
    },
    description: {
      id: 'Kelola izin berbagi dokumen lintas divisi secara terpusat berdasarkan alamat email Galbay SSO.',
      en: 'Centralized department ACL groups synced directly with VZ Desk document sharing.',
    },
    badge: 'SSO ACL / ODS',
    payload: {
      groupsData: {
        groups: [
          {
            id: 'grp-ops',
            name: 'Tim Operasional & Produk',
            handle: 'tim-operasional-produk',
            description: 'Akses edit penuh untuk SOP operasional, jadwal rilis, dan dasbor metrik.',
            defaultRole: 'editor',
            members: [
              { email: 'raka@imy.li', name: 'Dr. Raka Pratama', role: 'editor' },
              { email: 'nadia@imy.li', name: 'Ir. Nadia Kusuma', role: 'editor' },
            ],
          },
          {
            id: 'grp-finance',
            name: 'Keuangan & Audit Internal',
            handle: 'keuangan-audit',
            description: 'Akses terbatas untuk spreadsheet RAB, laporan laba rugi, dan faktur.',
            defaultRole: 'viewer',
            members: [
              { email: 'budi@imy.li', name: 'Budi Santoso', role: 'viewer' },
            ],
          },
        ],
      },
    },
  },
  {
    id: 'tpl-groups-event-committee',
    docType: 'groups',
    category: { id: 'Kepanitiaan & Komunitas', en: 'Committees & Community' },
    name: {
      id: 'Grup Kepanitiaan Konferensi & Acara Kampus',
      en: 'Conference & Campus Event Committee Groups',
    },
    description: {
      id: 'Pisahkan hak akses divisi acara, publikasi, dan registrasi peserta formulir dengan rapi.',
      en: 'Organize permissions across event program, publicity, and registration teams.',
    },
    badge: 'SSO ACL',
    payload: {
      groupsData: {
        groups: [
          {
            id: 'grp-acara',
            name: 'Divisi Acara & Pembicara',
            handle: 'divisi-acara',
            description: 'Mengelola rundown presentasi, formulir pendaftaran, dan sertifikat.',
            defaultRole: 'editor',
            members: [
              { email: 'citra@imy.li', name: 'Citra Halim', role: 'editor' },
            ],
          },
          {
            id: 'grp-publikasi',
            name: 'Divisi Publikasi & Dokumentasi',
            handle: 'divisi-publikasi',
            description: 'Mengelola desain poster VZ Design, buletin VZ Press, dan tautan imy.li.',
            defaultRole: 'commenter',
            members: [
              { email: 'arif@imy.li', name: 'Arif Wijaya', role: 'commenter' },
            ],
          },
        ],
      },
    },
  },
  {
    id: 'tpl-contacts-business-crm',
    docType: 'contacts',
    category: { id: 'Bisnis & Klien', en: 'Business & Clients' },
    name: {
      id: 'Buku Kontak Klien, Vendor & Mitra Bisnis (.vcf / CSV)',
      en: 'Client, Vendor & Business Partner Address Book (.vcf / CSV)',
    },
    description: {
      id: 'Kelola kontak mitra bisnis dan ekspor ke vCard (.vcf) untuk ponsel Android/iOS maupun surat massal.',
      en: 'Manage client & vendor contacts with 1-click vCard (.vcf) and Mailings export.',
    },
    badge: 'VCF / CSV / ODS',
    payload: {
      contactsData: {
        contacts: [
          {
            id: 'ct-biz-1',
            name: 'Siti Rahmawati',
            ssoEmail: 'siti@mitranusantara.id',
            imyMail: 'siti@imy.li',
            org: 'PT Mitra Nusantara Digital',
            role: 'Account Director',
            groupTag: 'Klien Prioritas',
          },
          {
            id: 'ct-biz-2',
            name: 'Hendra Wijaya',
            ssoEmail: 'hendra@percetakanprima.id',
            imyMail: 'hendra@imy.li',
            org: 'Percetakan Prima Offset',
            role: 'Manajer Produksi',
            groupTag: 'Vendor Cetak',
          },
        ],
      },
    },
  },
  {
    id: 'tpl-contacts-emergency-team',
    docType: 'contacts',
    category: { id: 'Tim & Tanggap Darurat', en: 'Team & On-Call' },
    name: {
      id: 'Direktori Kontak Tim On-Call & Eskalasi Operasional',
      en: 'On-Call Engineering & Operations Escalation Directory',
    },
    description: {
      id: 'Daftar kontak cepat penanggung jawab layanan, keamanan, dan moderasi abuse.',
      en: 'Quick-reference directory for service owners, security responders, and operations.',
    },
    badge: 'VCF / ODS',
    payload: {
      contactsData: {
        contacts: [
          {
            id: 'ct-ops-1',
            name: 'Tim Moderasi & Abuse',
            ssoEmail: 'abuse@imy.li',
            imyMail: 'abuse@imy.li',
            org: 'PT Galeri Langkah Bahagia Yuwana',
            role: 'Trust & Safety',
            groupTag: 'On-Call Security',
          },
          {
            id: 'ct-ops-2',
            name: 'Petugas Perlindungan Data (DPO)',
            ssoEmail: 'privacy@vz.gay',
            imyMail: 'privacy@vz.gay',
            org: 'VZ Desk Compliance',
            role: 'UU PDP Officer',
            groupTag: 'Legal & Privacy',
          },
        ],
      },
    },
  },
  {
    id: 'tpl-sheets-excel-pmt-vlookup',
    docType: 'sheets',
    category: { id: 'Keuangan & Rumus 55+', en: 'Finance & 55+ Formulas' },
    name: {
      id: 'Kalkulator Kredit & Tabel Tarif (PMT, VLOOKUP, IF, SUMIF)',
      en: 'Loan & Pricing Calculator (PMT, VLOOKUP, IF, SUMIF)',
    },
    description: {
      id: 'Contoh lembar kerja berstandar Excel/Google Sheets/Calc lengkap dengan rumus finansial dan pencarian.',
      en: 'Spreadsheet showcasing Excel/Google Sheets/Calc financial, lookup, and conditional formulas.',
    },
    badge: 'XLSX / ODS',
    payload: {
      sheetData: {
        columns: 6,
        rows: 12,
        formulaDialect: 'excel',
        freezeHeader: true,
        numberFormat: 'idr',
        cells: {
          A1: 'Kategori',
          B1: 'Paket',
          C1: 'Harga',
          D1: 'Qty',
          E1: 'Subtotal',
          F1: 'Status',
          A2: 'Cloud',
          B2: 'Starter',
          C2: '150000',
          D2: '4',
          E2: '=C2*D2',
          F2: '=IF(E2>=500000,"Prioritas","Standar")',
          A3: 'Cloud',
          B3: 'Pro Team',
          C3: '350000',
          D3: '2',
          E3: '=C3*D3',
          F3: '=IF(E3>=500000,"Prioritas","Standar")',
          A4: 'Domain',
          B4: 'TLD .gay',
          C4: '420000',
          D4: '1',
          E4: '=C4*D4',
          F4: '=IF(E4>=500000,"Prioritas","Standar")',
          A6: 'Total Cloud (SUMIF)',
          E6: '=SUMIF(A2:A4,"Cloud",E2:E4)',
          A7: 'Grand Total',
          E7: '=SUM(E2:E4)',
          A8: 'Cicilan 12 Bln (8%/th)',
          E8: '=ROUND(ABS(PMT(0.08/12,12,E7)),0)',
        },
      },
    },
  },
  {
    id: 'tpl-press-semi-webpage',
    docType: 'press',
    category: { id: 'Semi Web Page & Publisher', en: 'Semi Web Page & Publisher' },
    name: {
      id: 'Halaman Profil & Buletin Rilis Produk (Drop Cap + Callout)',
      en: 'Product Release Newsletter & Semi Web Page',
    },
    description: {
      id: 'Tata letak bergaya MS Publisher dengan Drop Cap, Pull-Quote, Callout Box, siap diekspor ke HTML mandiri.',
      en: 'MS Publisher-style layout with Drop Cap, Pull-Quote, and Callout Box ready for standalone HTML export.',
    },
    badge: 'HTML / PDF',
    payload: {
      pressData: {
        format: 'webpage',
        columns: 2,
        masthead: 'VZ PRESS EDITORIAL',
        issueLabel: 'Edisi Khusus · Nov 2026',
        leadTitle: 'Membangun Ekosistem Produktivitas Terbuka di Edge',
        leadSummary:
          'Publikasi hibrida yang bisa dicetak dalam format A4 atau diekspor sebagai halaman web HTML responsif satu klik.',
        accentColor: '#2563EB',
        fontFamily: 'Plus Jakarta Sans',
        sections: [
          {
            id: 'ps-web-1',
            kicker: 'SOROTAN UTAMA',
            heading: 'Standar Terbuka untuk Mahasiswa & Tim Riset',
            body: 'Kolaborasi lintas perangkat kini tidak lagi bergantung pada lisensi perangkat lunak tertutup. Seluruh berkas dapat diekspor ke ODF, Office, PDF biner, maupun halaman web ringan.',
            dropCap: true,
            pullQuote: 'Akses terbuka mempercepat inovasi pendidikan dan publikasi ilmiah.',
          },
          {
            id: 'ps-web-2',
            kicker: 'CATATAN REDAKSI',
            heading: 'Keamanan Zero-Knowledge & Kepatuhan UU PDP',
            body: 'Setiap pengguna memegang kendali penuh atas visibilitas dokumen, matriks izin berbagi 2×3, serta enkripsi lokal .anf yang hanya bisa dibuka oleh pemilik kunci.',
            calloutBox: 'Tips: Klik "Ekspor Web (.html)" di toolbar atas untuk mengunduh halaman ini sebagai situs statis siap tayang.',
          },
        ],
      },
    },
  },
  {
    id: 'tpl-forms-regex-registration',
    docType: 'forms',
    category: { id: 'Formulir Tervalidasi Regex', en: 'Regex-Validated Forms' },
    name: {
      id: 'Pendaftaran Seminar Nasional (Validasi NIK, HP & Berkas)',
      en: 'National Conference Registration (Regex & Upload)',
    },
    description: {
      id: 'Formulir lengkap dengan validasi Regex (HP Indonesia, Email, URL), bidang Tanggal/Waktu, dan tema warna kustom.',
      en: 'Complete form with Regex presets, Date/Time pickers, file attachment, and custom visual theme.',
    },
    badge: 'REGEX / CSV',
    payload: {
      formData: {
        description: 'Silakan lengkapi data peserta dengan format valid. Data dilindungi sesuai UU PDP.',
        submitLabel: 'Kirim Pendaftaran',
        theme: {
          accentColor: '#4F46E5',
          backgroundColor: '#F8FAFC',
          cardColor: '#FFFFFF',
          textColor: '#0F172A',
          fontFamily: 'Plus Jakarta Sans',
        },
        fields: [
          { id: 'f-reg-1', label: 'Nama Lengkap & Gelar', type: 'text', required: true, placeholder: 'Dr. Raka Pratama' },
          { id: 'f-reg-2', label: 'Email SSO / Institusi', type: 'email', required: true, regexPreset: 'email', placeholder: 'nama@kampus.ac.id' },
          { id: 'f-reg-3', label: 'Nomor WhatsApp (Format Indonesia)', type: 'phone', required: true, regexPreset: 'phone_id', placeholder: '081234567890' },
          { id: 'f-reg-4', label: 'Tanggal Kedatangan', type: 'date', required: true },
          { id: 'f-reg-5', label: 'Tautan Portofolio / ORCID', type: 'url', required: false, regexPreset: 'url', placeholder: 'https://orcid.org/...' },
          { id: 'f-reg-6', label: 'Persetujuan Tata Tertib', type: 'checkbox', required: true, placeholder: 'Saya menyetujui kode etik peserta' },
        ],
        responses: [],
      },
    },
  },
  {
    id: 'tpl-flowcharts-mindmap-roadmap',
    docType: 'flowcharts',
    category: { id: 'Mindmap & Peta Jalan', en: 'Mindmap & Roadmap' },
    name: {
      id: 'Peta Jalan Rilis Produk & Arsitektur Mindmap',
      en: 'Product Launch Roadmap & Mindmap',
    },
    description: {
      id: 'Diagram tata letak Mindmap/Roadmap dengan ukuran kanvas 16:9 siap ekspor SVG/PNG/PDF.',
      en: 'Mindmap/Roadmap flowchart template with 16:9 canvas ready for SVG/PNG/PDF export.',
    },
    badge: 'MINDMAP / SVG',
    payload: {
      flowchartData: {
        layoutMode: 'mindmap',
        aspectRatio: '16:9',
        canvasUnit: 'px',
        customWidth: 960,
        customHeight: 540,
        nodes: [
          { id: 'mm-1', label: 'VZ Desk v0.7', sublabel: 'Inti Produk', kind: 'start', x: 380, y: 210 },
          { id: 'mm-2', label: 'Keamanan & SSO', sublabel: 'ACL + AES-GCM', kind: 'decision', x: 110, y: 80 },
          { id: 'mm-3', label: '55+ Rumus Sheets', sublabel: 'Excel/Calc', kind: 'process', x: 640, y: 80 },
          { id: 'mm-4', label: 'EViews & Math Lab', sublabel: 'Kalkulus/OLS', kind: 'storage', x: 110, y: 340 },
          { id: 'mm-5', label: 'cite.vz.gay', sublabel: '9 Gaya Sitasi', kind: 'edge', x: 640, y: 340 },
        ],
        edges: [
          { id: 'me-1', from: 'mm-1', to: 'mm-2', label: 'Privasi' },
          { id: 'me-2', from: 'mm-1', to: 'mm-3', label: 'Analitik' },
          { id: 'me-3', from: 'mm-1', to: 'mm-4', label: 'Sains' },
          { id: 'me-4', from: 'mm-1', to: 'mm-5', label: 'Akademik' },
        ],
      },
    },
  },
  {
    id: 'tpl-math-physics-chemistry-lab',
    docType: 'math',
    category: { id: 'Fisika, Kimia & Kalkulus', en: 'Physics, Chemistry & Calculus' },
    name: {
      id: 'Lembar Praktikum Fisika & Kimia (Konstanta + Variabel)',
      en: 'Physics & Chemistry Lab Sheet (Constants + Variables)',
    },
    description: {
      id: 'Memuat persamaan kinematika, gas ideal, pH asam, serta kurva gelombang harmonik teredam.',
      en: 'Includes kinematics, ideal gas law, acid pH calculations, and a damped harmonic wave plot.',
    },
    badge: 'MATHML / CSV',
    payload: {
      mathData: {
        angleUnit: 'rad',
        variables: { m: 5, v: 12, n: 2, temp: 300 },
        plotExpression: 'exp(-0.2*x) * cos(2*x)',
        xMin: 0,
        xMax: 12,
        blocks: [
          { id: 'ml-1', label: 'Energi Kinetik (Joule)', expression: '0.5 * m * v^2', domain: 'physics', note: 'Ek = 1/2 m v²' },
          { id: 'ml-2', label: 'Tekanan Gas Ideal V=0.05 m³ (Pa)', expression: '(n * r_gas * temp) / 0.05', domain: 'chemistry', note: 'P = nRT / V' },
          { id: 'ml-3', label: 'pH Larutan [H+] = 0.001 M', expression: '-log10(0.001)', domain: 'chemistry', note: 'pH = -log10([H+])' },
        ],
      },
    },
  },
  {
    id: 'tpl-ekonometrics-eviews-forecast',
    docType: 'ekonometrics',
    category: { id: 'Ekonometrika & EViews', en: 'Econometrics & EViews' },
    name: {
      id: 'Analisis Elastisitas & Peramalan Makroekonomi (EViews)',
      en: 'Macroeconomic Elasticity & Multi-Step Forecast (EViews)',
    },
    description: {
      id: 'Dataset deret waktu dengan diagnostik t-Stat, F-Stat, Adj-R², Durbin-Watson, dan peramalan 4 kuartal.',
      en: 'Time-series dataset featuring t-Stat, F-Stat, Adj-R², Durbin-Watson, and 4-step forecasting.',
    },
    badge: 'EVIEWS / ODS',
    payload: {
      ekonometricsData: {
        xLabel: 'Belanja Modal (Miliar Rp)',
        yLabel: 'Pendapatan (Miliar Rp)',
        notes: 'Uji signifikansi regresi OLS & autokorelasi residual Durbin-Watson.',
        modelType: 'ols',
        forecastSteps: 4,
        rows: [
          { id: 'ev-1', label: '2024 Q1', x: 10, y: 28.4 },
          { id: 'ev-2', label: '2024 Q2', x: 12.5, y: 34.1 },
          { id: 'ev-3', label: '2024 Q3', x: 15, y: 40.6 },
          { id: 'ev-4', label: '2024 Q4', x: 18, y: 47.9 },
          { id: 'ev-5', label: '2025 Q1', x: 21, y: 55.2 },
          { id: 'ev-6', label: '2025 Q2', x: 24, y: 63.0 },
        ],
      },
    },
  },
];

export function getTemplatesForDocType(docType?: DeskDocType): BuiltInTemplate[] {
  if (!docType) return BUILT_IN_TEMPLATES;
  return BUILT_IN_TEMPLATES.filter((t) => t.docType === docType);
}

