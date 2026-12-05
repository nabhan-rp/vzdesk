import type { DeskDocType } from '../types/desk';
import type { IsolatedServiceKey } from '../utils/subdomainScope';

export type AppSidebarToolAction =
  | { type: 'create_doc'; docType: DeskDocType; presetTitle?: string }
  | { type: 'open_templates'; docType: DeskDocType }
  | { type: 'import_vz' }
  | { type: 'import_office' }
  | { type: 'open_citations' }
  | { type: 'open_custom_fonts' }
  | { type: 'open_export_history' }
  | { type: 'open_help' }
  | { type: 'open_anf_tab'; tab: 'encrypt' | 'decrypt' | 'cloud' | 'keys' }
  | { type: 'navigate_host'; host: string }
  | { type: 'open_view'; view: 'home' | 'starred' | 'shared_with_me' | 'trash' | 'vault' | 'cite' | 'data' };

export interface AppSidebarToolItem {
  id: string;
  label: { id: string; en: string };
  description: { id: string; en: string };
  iconName:
    | 'sparkles'
    | 'file-up'
    | 'folder-open'
    | 'book-marked'
    | 'type'
    | 'history'
    | 'shield'
    | 'lock'
    | 'unlock'
    | 'cloud'
    | 'key'
    | 'help-circle'
    | 'table-2'
    | 'presentation'
    | 'clipboard-list'
    | 'calculator'
    | 'trending-up'
    | 'bar-chart-3'
    | 'layers'
    | 'globe'
    | 'hard-drive'
    | 'users'
    | 'message-square'
    | 'book-user';
  action: AppSidebarToolAction;
}

export interface AppSidebarToolGroup {
  sectionTitle: { id: string; en: string };
  tools: AppSidebarToolItem[];
}

/**
 * Distinct contextual sidebar tools displayed ONLY when a user visits a dedicated service subdomain
 * (replacing the Hub's cross-app 17-application navigation list).
 */
export const APP_SIDEBAR_TOOLS: Record<IsolatedServiceKey, AppSidebarToolGroup> = {
  docs: {
    sectionTitle: { id: 'Alat Khusus VZ Docs', en: 'VZ Docs Tools' },
    tools: [
      {
        id: 'docs-templates',
        label: { id: 'Template Dokumen & Surat', en: 'Document & Letter Templates' },
        description: { id: 'Proposal, skripsi, notulen, SOP', en: 'Proposals, thesis, minutes, SOP' },
        iconName: 'sparkles',
        action: { type: 'open_templates', docType: 'docs' },
      },
      {
        id: 'docs-citations',
        label: { id: 'Sitasi & Bibliografi', en: 'Citations & Bibliography' },
        description: { id: 'APA, IEEE, Harvard, DOI/BibTeX', en: 'APA, IEEE, Harvard, DOI/BibTeX' },
        iconName: 'book-marked',
        action: { type: 'open_citations' },
      },
      {
        id: 'docs-fonts',
        label: { id: 'Font Kustom (.woff2/.ttf)', en: 'Custom Fonts (.woff2/.ttf)' },
        description: { id: 'Tipografi cetak & ekspor PDF', en: 'Print typography & PDF export' },
        iconName: 'type',
        action: { type: 'open_custom_fonts' },
      },
      {
        id: 'docs-import-office',
        label: { id: 'Impor DOCX / ODT / MD', en: 'Import DOCX / ODT / MD' },
        description: { id: 'Konversi otomatis ke VZ Docs', en: 'Auto-convert into VZ Docs' },
        iconName: 'file-up',
        action: { type: 'import_office' },
      },
      {
        id: 'docs-history',
        label: { id: 'Riwayat Ekspor & Revisi', en: 'Export & Revision History' },
        description: { id: 'Log ekspor PDF/ODT/DOCX', en: 'PDF/ODT/DOCX export log' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },

  sheets: {
    sectionTitle: { id: 'Alat Khusus VZ Sheets', en: 'VZ Sheets Tools' },
    tools: [
      {
        id: 'sheets-templates',
        label: { id: 'Template Anggaran & Data', en: 'Budget & Ledger Templates' },
        description: { id: 'Kas, inventaris, kalkulasi formula', en: 'Cashflow, inventory, formula sheets' },
        iconName: 'table-2',
        action: { type: 'open_templates', docType: 'sheets' },
      },
      {
        id: 'sheets-import',
        label: { id: 'Impor XLSX / ODS / CSV', en: 'Import XLSX / ODS / CSV' },
        description: { id: 'Konversi otomatis ke lembar kerja', en: 'Auto-convert into spreadsheet' },
        iconName: 'file-up',
        action: { type: 'import_office' },
      },
      {
        id: 'sheets-open-vz',
        label: { id: 'Buka Arsip .vzsheet', en: 'Open .vzsheet Archive' },
        description: { id: 'Muat lembar kerja lokal', en: 'Load local spreadsheet package' },
        iconName: 'folder-open',
        action: { type: 'import_vz' },
      },
      {
        id: 'sheets-history',
        label: { id: 'Log Ekspor CSV & ODS', en: 'CSV & ODS Export Log' },
        description: { id: 'Riwayat snapshot & ekspor tabel', en: 'Table snapshot & export audit' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
      {
        id: 'sheets-guide',
        label: { id: 'Panduan Formula & Fungsi', en: 'Formula & Function Guide' },
        description: { id: '=SUM, =AVG, =MIN, =MAX, =COUNT', en: '=SUM, =AVG, =MIN, =MAX, =COUNT' },
        iconName: 'help-circle',
        action: { type: 'open_help' },
      },
    ],
  },

  presentations: {
    sectionTitle: { id: 'Alat Khusus VZ Presentations', en: 'VZ Presentations Tools' },
    tools: [
      {
        id: 'slides-templates',
        label: { id: 'Template Dek & Pitch', en: 'Pitch & Lecture Templates' },
        description: { id: 'Tema editorial & presentasi bisnis', en: 'Editorial & business deck presets' },
        iconName: 'presentation',
        action: { type: 'open_templates', docType: 'presentations' },
      },
      {
        id: 'slides-import',
        label: { id: 'Impor PPTX / ODP', en: 'Import PPTX / ODP' },
        description: { id: 'Konversi slide eksternal ke dek', en: 'Convert external decks to slides' },
        iconName: 'file-up',
        action: { type: 'import_office' },
      },
      {
        id: 'slides-fonts',
        label: { id: 'Tipografi Slide Kustom', en: 'Custom Slide Typography' },
        description: { id: 'Pasang font judul & isi slide', en: 'Load display & body slide fonts' },
        iconName: 'type',
        action: { type: 'open_custom_fonts' },
      },
      {
        id: 'slides-history',
        label: { id: 'Riwayat Ekspor ODP / PDF', en: 'ODP / PDF Export History' },
        description: { id: 'Catatan ekspor dek presentasi', en: 'Presentation export history' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },

  forms: {
    sectionTitle: { id: 'Alat Khusus VZ Forms', en: 'VZ Forms Tools' },
    tools: [
      {
        id: 'forms-templates',
        label: { id: 'Template Survei & Kuis', en: 'Survey & Quiz Templates' },
        description: { id: 'Pendaftaran, kuesioner, evaluasi', en: 'Registration, feedback, assessments' },
        iconName: 'clipboard-list',
        action: { type: 'open_templates', docType: 'forms' },
      },
      {
        id: 'forms-open-vz',
        label: { id: 'Impor Paket .vzform', en: 'Import .vzform Package' },
        description: { id: 'Buka struktur formulir tersimpan', en: 'Load saved form definition' },
        iconName: 'folder-open',
        action: { type: 'import_vz' },
      },
      {
        id: 'forms-history',
        label: { id: 'Log Ekspor Tanggapan', en: 'Response Export Log' },
        description: { id: 'Riwayat unduhan CSV & rekap', en: 'CSV export & response audit' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
      {
        id: 'forms-guide',
        label: { id: 'Panduan Tautan Responden', en: 'Respondent Link Guide' },
        description: { id: 'Aturan tautan forms.vz.gay/s/...', en: 'Sharing forms.vz.gay/s/... links' },
        iconName: 'help-circle',
        action: { type: 'open_help' },
      },
    ],
  },

  diary: {
    sectionTitle: { id: 'Alat Khusus VZ Diary', en: 'VZ Diary Tools' },
    tools: [
      {
        id: 'diary-templates',
        label: { id: 'Template Jurnal & Refleksi', en: 'Journal & Reflection Templates' },
        description: { id: 'Catatan harian, target mingguan', en: 'Daily entries, weekly reviews' },
        iconName: 'sparkles',
        action: { type: 'open_templates', docType: 'diary' },
      },
      {
        id: 'diary-anf',
        label: { id: 'Amankan di Brankas .anf', en: 'Protect in .anf Vault' },
        description: { id: 'Enkripsi catatan pribadi AES-256', en: 'Encrypt private journals AES-256' },
        iconName: 'shield',
        action: { type: 'navigate_host', host: 'anf.vz.gay' },
      },
      {
        id: 'diary-fonts',
        label: { id: 'Font Gaya Tulisan', en: 'Journal Typography' },
        description: { id: 'Serif & tulisan nyaman dibaca', en: 'Reading-friendly serif fonts' },
        iconName: 'type',
        action: { type: 'open_custom_fonts' },
      },
      {
        id: 'diary-history',
        label: { id: 'Riwayat Ekspor OneNote / PDF', en: 'OneNote / PDF Export History' },
        description: { id: 'Arsip ekspor jurnal digital', en: 'Digital journal export log' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },

  press: {
    sectionTitle: { id: 'Alat Khusus VZ Press', en: 'VZ Press Tools' },
    tools: [
      {
        id: 'press-templates',
        label: { id: 'Template Buletin & Brosur A4', en: 'A4 Newsletter & Brochure Presets' },
        description: { id: 'Grid multi-kolom siap cetak', en: 'Print-ready multi-column grids' },
        iconName: 'sparkles',
        action: { type: 'open_templates', docType: 'press' },
      },
      {
        id: 'press-fonts',
        label: { id: 'Pustaka Font Editorial', en: 'Editorial Font Library' },
        description: { id: 'Tipografi headline & kolom cetak', en: 'Headline & print column fonts' },
        iconName: 'type',
        action: { type: 'open_custom_fonts' },
      },
      {
        id: 'press-pub',
        label: { id: 'Direktori Publikasi View', en: 'VZ View Publications' },
        description: { id: 'Lihat edisi publik di view.vz.gay', en: 'Browse published editions' },
        iconName: 'globe',
        action: { type: 'navigate_host', host: 'view.vz.gay' },
      },
      {
        id: 'press-history',
        label: { id: 'Riwayat Cetak & Ekspor PDF', en: 'Print & PDF Export History' },
        description: { id: 'Log ekspor tata letak buletin', en: 'Newsletter print export log' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },

  flowcharts: {
    sectionTitle: { id: 'Alat Khusus VZ Flowcharts', en: 'VZ Flowcharts Tools' },
    tools: [
      {
        id: 'flow-templates',
        label: { id: 'Template Diagram & Alur', en: 'Flowchart & BPMN Templates' },
        description: { id: 'Arsitektur sistem, SOP, mindmap', en: 'System architecture, SOP, flows' },
        iconName: 'layers',
        action: { type: 'open_templates', docType: 'flowcharts' },
      },
      {
        id: 'flow-open-vz',
        label: { id: 'Buka Diagram .vzflow', en: 'Open .vzflow Diagram' },
        description: { id: 'Impor paket diagram lokal', en: 'Import local flowchart package' },
        iconName: 'folder-open',
        action: { type: 'import_vz' },
      },
      {
        id: 'flow-history',
        label: { id: 'Riwayat Ekspor SVG / PNG / ODG', en: 'SVG / PNG / ODG Export Log' },
        description: { id: 'Catatan ekspor vektor diagram', en: 'Vector diagram export history' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },

  draw: {
    sectionTitle: { id: 'Alat Khusus VZ Draw', en: 'VZ Draw Tools' },
    tools: [
      {
        id: 'draw-templates',
        label: { id: 'Template Kanvas Vektor', en: 'Vector Canvas Templates' },
        description: { id: 'Ikon, sketsa teknis, ilustrasi', en: 'Icons, technical sketches, art' },
        iconName: 'layers',
        action: { type: 'open_templates', docType: 'draw' },
      },
      {
        id: 'draw-open-vz',
        label: { id: 'Buka Berkas .vzdraw', en: 'Open .vzdraw File' },
        description: { id: 'Muat proyek gambar lokal', en: 'Load local vector drawing' },
        iconName: 'folder-open',
        action: { type: 'import_vz' },
      },
      {
        id: 'draw-history',
        label: { id: 'Riwayat Ekspor SVG / ODG', en: 'SVG / ODG Export History' },
        description: { id: 'Log ekspor ilustrasi vektor', en: 'Vector artwork export history' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },

  craft: {
    sectionTitle: { id: 'Alat Khusus VZ Craft 3D', en: 'VZ Craft 3D Tools' },
    tools: [
      {
        id: 'craft-templates',
        label: { id: 'Template Adegan & Mesh 3D', en: '3D Scene & Mesh Templates' },
        description: { id: 'Primitif parametrik & maket 3D', en: 'Parametric primitives & scenes' },
        iconName: 'layers',
        action: { type: 'open_templates', docType: 'craft' },
      },
      {
        id: 'craft-open-vz',
        label: { id: 'Buka Proyek .vzcraft', en: 'Open .vzcraft Project' },
        description: { id: 'Muat model 3D tersimpan', en: 'Load saved 3D project' },
        iconName: 'folder-open',
        action: { type: 'import_vz' },
      },
      {
        id: 'craft-history',
        label: { id: 'Log Ekspor OBJ / STL / PLY', en: 'OBJ / STL / PLY Export Log' },
        description: { id: 'Riwayat ekspor cetak 3D', en: '3D print mesh export log' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },

  design: {
    sectionTitle: { id: 'Alat Khusus VZ Design', en: 'VZ Design Tools' },
    tools: [
      {
        id: 'design-templates',
        label: { id: 'Template Poster & Sosmed', en: 'Poster & Social Templates' },
        description: { id: 'Banner, kartu OG, feed 1:1 & 16:9', en: 'Banners, OG cards, 1:1 & 16:9' },
        iconName: 'sparkles',
        action: { type: 'open_templates', docType: 'design' },
      },
      {
        id: 'design-fonts',
        label: { id: 'Font Display & Branding', en: 'Display & Brand Fonts' },
        description: { id: 'Pasang tipografi desain grafis', en: 'Load custom brand typefaces' },
        iconName: 'type',
        action: { type: 'open_custom_fonts' },
      },
      {
        id: 'design-assets',
        label: { id: 'Galeri Aset R2 (VZ Data)', en: 'R2 Asset Gallery (VZ Data)' },
        description: { id: 'Kelola gambar & media di data.vz.gay', en: 'Manage media on data.vz.gay' },
        iconName: 'hard-drive',
        action: { type: 'navigate_host', host: 'data.vz.gay' },
      },
      {
        id: 'design-history',
        label: { id: 'Riwayat Ekspor PNG / WebP / SVG', en: 'PNG / WebP / SVG Export Log' },
        description: { id: 'Catatan ekspor aset grafis', en: 'Graphic asset export history' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },

  motion: {
    sectionTitle: { id: 'Alat Khusus VZ Motion', en: 'VZ Motion Tools' },
    tools: [
      {
        id: 'motion-templates',
        label: { id: 'Template Keyframe & Intro', en: 'Keyframe & Intro Templates' },
        description: { id: 'Animasi teks, transisi, stinger', en: 'Kinetic text, transitions, intros' },
        iconName: 'sparkles',
        action: { type: 'open_templates', docType: 'motion' },
      },
      {
        id: 'motion-open-vz',
        label: { id: 'Buka Proyek .vzmotion', en: 'Open .vzmotion Project' },
        description: { id: 'Muat timeline animasi lokal', en: 'Load local motion timeline' },
        iconName: 'folder-open',
        action: { type: 'import_vz' },
      },
      {
        id: 'motion-history',
        label: { id: 'Log Render GIF / MP4 / SVG', en: 'GIF / MP4 / SVG Render Log' },
        description: { id: 'Riwayat ekspor animasi', en: 'Animation render log' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },

  math: {
    sectionTitle: { id: 'Alat Khusus VZ Math', en: 'VZ Math Tools' },
    tools: [
      {
        id: 'math-templates',
        label: { id: 'Template Persamaan & Grafik', en: 'Equation & Graph Templates' },
        description: { id: 'Kalkulus, matriks, fungsi 2D', en: 'Calculus, matrices, 2D plots' },
        iconName: 'calculator',
        action: { type: 'open_templates', docType: 'math' },
      },
      {
        id: 'math-citations',
        label: { id: 'Referensi Riset (VZ Cite)', en: 'Research Citations (VZ Cite)' },
        description: { id: 'Kelola sitasi makalah ilmiah', en: 'Manage scientific paper citations' },
        iconName: 'book-marked',
        action: { type: 'open_citations' },
      },
      {
        id: 'math-history',
        label: { id: 'Log Ekspor MathML / ODF', en: 'MathML / ODF Export Log' },
        description: { id: 'Riwayat ekspor formula', en: 'Formula export history' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },

  ekonometrics: {
    sectionTitle: { id: 'Alat Khusus VZ Ekonometrics', en: 'VZ Ekonometrics Tools' },
    tools: [
      {
        id: 'eko-templates',
        label: { id: 'Template Regresi OLS & Panel', en: 'OLS & Panel Templates' },
        description: { id: 'Dataset riset, R², uji t & F', en: 'Research datasets, R², t & F tests' },
        iconName: 'trending-up',
        action: { type: 'open_templates', docType: 'ekonometrics' },
      },
      {
        id: 'eko-import',
        label: { id: 'Impor Dataset CSV / XLSX', en: 'Import CSV / XLSX Dataset' },
        description: { id: 'Muat data observasi mentah', en: 'Load raw observation tables' },
        iconName: 'file-up',
        action: { type: 'import_office' },
      },
      {
        id: 'eko-citations',
        label: { id: 'Sitasi Jurnal & DOI', en: 'Journal & DOI Citations' },
        description: { id: 'Referensi riset ekonomi', en: 'Economics research citations' },
        iconName: 'book-marked',
        action: { type: 'open_citations' },
      },
      {
        id: 'eko-history',
        label: { id: 'Riwayat Ekspor Laporan OLS', en: 'OLS Report Export Log' },
        description: { id: 'Log hasil regresi & grafik', en: 'Regression output export history' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },

  metrics: {
    sectionTitle: { id: 'Alat Khusus VZ Metrics', en: 'VZ Metrics Tools' },
    tools: [
      {
        id: 'metrics-templates',
        label: { id: 'Template Dasbor KPI & Trafik', en: 'KPI & Traffic Templates' },
        description: { id: 'Laporan pembaca & konversi', en: 'Reader & conversion dashboards' },
        iconName: 'bar-chart-3',
        action: { type: 'open_templates', docType: 'metrics' },
      },
      {
        id: 'metrics-pub',
        label: { id: 'Pantau Publikasi view.vz.gay', en: 'View Published Catalog' },
        description: { id: 'Buka katalog publikasi UGC', en: 'Open UGC publication directory' },
        iconName: 'globe',
        action: { type: 'navigate_host', host: 'view.vz.gay' },
      },
      {
        id: 'metrics-history',
        label: { id: 'Riwayat Ekspor Laporan', en: 'Report Export History' },
        description: { id: 'Catatan ekspor CSV & ringkasan', en: 'CSV & summary export log' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },

  chat: {
    sectionTitle: { id: 'Alat Khusus VZ Chat', en: 'VZ Chat Tools' },
    tools: [
      {
        id: 'chat-templates',
        label: { id: 'Template Ruang Diskusi', en: 'Workspace Channel Templates' },
        description: { id: 'Ruang proyek, insiden, standup', en: 'Project, incident, standup rooms' },
        iconName: 'message-square',
        action: { type: 'open_templates', docType: 'chat' },
      },
      {
        id: 'chat-open-vz',
        label: { id: 'Impor Arsip .vzchat', en: 'Import .vzchat Archive' },
        description: { id: 'Buka transkrip kanal lokal', en: 'Load local channel transcript' },
        iconName: 'folder-open',
        action: { type: 'import_vz' },
      },
      {
        id: 'chat-history',
        label: { id: 'Audit Log Pesan (Append-Only)', en: 'Message Audit Log' },
        description: { id: 'Riwayat event & ekspor obrolan', en: 'Chat event & export audit' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },

  groups: {
    sectionTitle: { id: 'Alat Khusus VZ Groups', en: 'VZ Groups Tools' },
    tools: [
      {
        id: 'groups-templates',
        label: { id: 'Template Struktur Tim SSO', en: 'SSO Team Group Templates' },
        description: { id: 'Divisi, panitia, kelas riset', en: 'Divisions, committees, cohorts' },
        iconName: 'users',
        action: { type: 'open_templates', docType: 'groups' },
      },
      {
        id: 'groups-data',
        label: { id: 'Ember Bersama (VZ Data)', en: 'Shared Buckets (VZ Data)' },
        description: { id: 'Kelola izin berkas lintas grup', en: 'Manage group bucket permissions' },
        iconName: 'hard-drive',
        action: { type: 'navigate_host', host: 'data.vz.gay' },
      },
      {
        id: 'groups-history',
        label: { id: 'Riwayat Audit Anggota', en: 'Membership Audit Log' },
        description: { id: 'Log perubahan anggota grup', en: 'Group membership change log' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },

  contacts: {
    sectionTitle: { id: 'Alat Khusus VZ Contacts', en: 'VZ Contacts Tools' },
    tools: [
      {
        id: 'contacts-templates',
        label: { id: 'Template Direktori & vCard', en: 'Directory & vCard Templates' },
        description: { id: 'Mitra, klien, daftar staf', en: 'Partners, clients, staff list' },
        iconName: 'book-user',
        action: { type: 'open_templates', docType: 'contacts' },
      },
      {
        id: 'contacts-open-vz',
        label: { id: 'Impor Buku Alamat .vzcontact', en: 'Import .vzcontact Book' },
        description: { id: 'Muat direktori kontak lokal', en: 'Load local contact directory' },
        iconName: 'folder-open',
        action: { type: 'import_vz' },
      },
      {
        id: 'contacts-history',
        label: { id: 'Riwayat Ekspor VCF / CSV', en: 'VCF / CSV Export Log' },
        description: { id: 'Log ekspor kartu kontak', en: 'Contact export audit log' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },

  cite: {
    sectionTitle: { id: 'Alat Khusus VZ Cite', en: 'VZ Cite Tools' },
    tools: [
      {
        id: 'cite-modal',
        label: { id: 'Impor DOI / BibTeX / RIS', en: 'Import DOI / BibTeX / RIS' },
        description: { id: 'Crossref, Mendeley & CSL JSON', en: 'Crossref, Mendeley & CSL JSON' },
        iconName: 'book-marked',
        action: { type: 'open_citations' },
      },
      {
        id: 'cite-docs',
        label: { id: 'Tulis Naskah di VZ Docs', en: 'Draft Paper in VZ Docs' },
        description: { id: 'Buka docs.vz.gay untuk sitasi', en: 'Open docs.vz.gay to cite' },
        iconName: 'sparkles',
        action: { type: 'navigate_host', host: 'docs.vz.gay' },
      },
      {
        id: 'cite-history',
        label: { id: 'Riwayat Ekspor Bibliografi', en: 'Bibliography Export Log' },
        description: { id: 'Log impor & ekspor pustaka', en: 'Reference library audit log' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },

  data: {
    sectionTitle: { id: 'Alat Khusus VZ Data', en: 'VZ Data Tools' },
    tools: [
      {
        id: 'data-fonts',
        label: { id: 'Koleksi Font (/fonts R2)', en: 'Font Library (/fonts R2)' },
        description: { id: 'Kelola berkas font ruang kerja', en: 'Manage workspace font assets' },
        iconName: 'type',
        action: { type: 'open_custom_fonts' },
      },
      {
        id: 'data-import-vz',
        label: { id: 'Impor Paket .vz* Lokal', en: 'Import Local .vz* Package' },
        description: { id: 'Unggah berkas native ke drive', en: 'Upload native file into drive' },
        iconName: 'folder-open',
        action: { type: 'import_vz' },
      },
      {
        id: 'data-anf',
        label: { id: 'Brankas .anf Internal', en: 'Internal .anf Vault' },
        description: { id: 'Enkripsi berkas di anf.vz.gay', en: 'Encrypt files at anf.vz.gay' },
        iconName: 'shield',
        action: { type: 'navigate_host', host: 'anf.vz.gay' },
      },
      {
        id: 'data-history',
        label: { id: 'Log Audit & Penyimpanan CoW', en: 'CoW Storage & Audit Log' },
        description: { id: 'Pantau penghematan delta CoW', en: 'Inspect CoW delta efficiency' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },

  anf: {
    sectionTitle: { id: 'Alat Brankas Internal .anf', en: 'Internal .anf Vault Tools' },
    tools: [
      {
        id: 'anf-encrypt',
        label: { id: 'Enkripsi Berkas (.anf)', en: 'Encrypt File (.anf)' },
        description: { id: 'AES-256-GCM lokal & Polyglot', en: 'Local AES-256-GCM & Polyglot' },
        iconName: 'lock',
        action: { type: 'open_anf_tab', tab: 'encrypt' },
      },
      {
        id: 'anf-decrypt',
        label: { id: 'Dekripsi & Pulihkan', en: 'Decrypt & Recover' },
        description: { id: 'Buka paket .anf dengan kunci', en: 'Unlock .anf container with key' },
        iconName: 'unlock',
        action: { type: 'open_anf_tab', tab: 'decrypt' },
      },
      {
        id: 'anf-cloud',
        label: { id: 'Cadangan Cloud .anf', en: '.anf Cloud Backups' },
        description: { id: 'Arsip .anf tersinkron di cloud VZ Desk', en: 'Synced .anf backups in VZ Desk cloud' },
        iconName: 'cloud',
        action: { type: 'open_anf_tab', tab: 'cloud' },
      },
      {
        id: 'anf-keys',
        label: { id: 'Kunci PBKDF2 & Passkeys', en: 'PBKDF2 Keys & Passkeys' },
        description: { id: 'Frasa 12 kata & biometrik', en: '12-word recovery & biometrics' },
        iconName: 'key',
        action: { type: 'open_anf_tab', tab: 'keys' },
      },
      {
        id: 'anf-audit',
        label: { id: 'Log Audit & Delta CoW', en: 'Audit & CoW Delta Log' },
        description: { id: 'Riwayat enkripsi & revisi brankas .anf', en: '.anf vault encryption & delta log' },
        iconName: 'history',
        action: { type: 'open_export_history' },
      },
    ],
  },
};

export function getAppSidebarToolsForService(serviceKey: IsolatedServiceKey): AppSidebarToolGroup {
  return APP_SIDEBAR_TOOLS[serviceKey];
}
