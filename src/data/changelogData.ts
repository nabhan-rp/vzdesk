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

export const CURRENT_DEV_VERSION = 'v0.9.5-dev';

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    version: 'v0.9.5-dev',
    date: '2026-12-05',
    stage: 'under_development',
    category: 'legal_infra',
    title: {
      id: 'Arsitektur Multi-D1 Modular (22 Database · 220 GB · Workers Paid), Auto-DDL Tanpa CLI, Isolasi Penuh UI/UX Per Subdomain & Brankas Internal anf.vz.gay',
      en: 'Modular Multi-D1 Architecture (22 Databases · 220 GB · Workers Paid), Zero-CLI Auto-DDL, Strict Per-Subdomain UI/UX Isolation & Internal anf.vz.gay Vault',
    },
    summary: {
      id: 'Upgrade infrastruktur skala besar ke Cloudflare Workers Paid (batas CPU 30.000 ms) yang memisahkan penyimpanan menjadi 22 database D1 modular (1 Master DB vz_desk_db + 17 DB aplikasi dokumen + 4 DB layanan khusus vz_cite_db, vz_pub_db, vz_anf_db, vz_data_db disamping 2 DB ekosistem vzlinks-db & vzfiles_db) dengan mekanisme Auto-DDL otomatis saat runtime tanpa migrasi CLI manual serta fallback baca transparan ke Master DB. Di sisi frontend, setiap subdomain aplikasi kini terisolasi penuh seperti ekosistem Microsoft 365 / Copilot Cloud (daftar berkas, sidebar alat khusus per aplikasi, Tempat Sampah, dan Dibagikan ke Saya tidak lagi bercampur lintas aplikasi), sementara Hub desk.vz.gay tetap utuh 100% dan brankas internal mendapat subdomain khusus anf.vz.gay.',
      en: 'Major infrastructure upgrade to Cloudflare Workers Paid (30,000 ms CPU budget) partitioning persistence across 22 modular D1 databases (1 Master DB vz_desk_db + 17 per-app document DBs + 4 dedicated service DBs vz_cite_db, vz_pub_db, vz_anf_db, vz_data_db alongside 2 ecosystem DBs vzlinks-db & vzfiles_db) with zero-CLI runtime Auto-DDL and transparent Master DB read-fallback. On the frontend, each service subdomain is strictly isolated (file lists, app-specific contextual sidebar tools, Recycle Bin, and Shared with Me never mix across apps), while the desk.vz.gay Hub remains 100% intact and internal .anf encryption gains its own anf.vz.gay subdomain.',
    },
    changes: {
      id: [
        'Arsitektur 22 Database D1 Modular (Total Kapasitas 220 GB) & Workers Paid (CPU 30.000 ms): Memisahkan beban penyimpanan dari satu database monolitik menjadi 1 Master DB (DESK_DB / vz_desk_db untuk konfigurasi global, registri shard, moderasi, dan fallback baca pra-migrasi), 17 DB khusus per aplikasi dokumen (DB_DOCS s.d. DB_CONTACTS -> vz_<app>_db), serta 4 DB layanan khusus: DB_CITE (vz_cite_db untuk pustaka referensi VZ Cite), DB_PUB (vz_pub_db untuk direktori publikasi UGC view.vz.gay & pub.vz.gay serta komentar publik), DB_ANF (vz_anf_db untuk cadangan cloud .anf, delta CoW, dan log audit terpusat), dan DB_DATA (vz_data_db untuk indeks objek R2 /assets, /fonts, dan Ember Bersama).',
        'Auto-DDL Otomatis Tanpa Migrasi CLI/GUI Manual & Auto-Fallback Baca dari Master DB: Setiap kali Worker pertama kali mengakses salah satu dari 22 binding D1 di dalam isolate, modul autoMigrator menjalankan inisialisasi skema (CREATE TABLE IF NOT EXISTS & CREATE INDEX IF NOT EXISTS) secara idempoten. Seluruh berkas baru maupun pembaruan otomatis ditulis langsung ke database per aplikasi masing-masing, sementara operasi baca memeriksa database per aplikasi terlebih dahulu lalu menggabungkan data lama dari Master DB tanpa duplikasi.',
        'Isolasi Penuh UI/UX & Sidebar Kontekstual Per Subdomain Layanan (20 Set Alat Khusus): Saat membuka subdomain khusus (misalnya sheets.vz.gay, docs.vz.gay, forms.vz.gay, cite.vz.gay, data.vz.gay, atau anf.vz.gay), daftar berkas utama hanya menampilkan berkas milik layanan tersebut dan menyembunyikan filter lintas aplikasi. Navigasi 16 aplikasi lain di sidebar disembunyikan dan digantikan oleh Alat Khusus kontekstual yang berbeda di tiap aplikasi (20 toolset berbeda) beserta tombol kembali ke Hub desk.vz.gay.',
        'Tempat Sampah & Dibagikan ke Saya Terfilter Per Jenis File dengan Disclaimer Eksplisit: Menu Tempat Sampah dan Dibagikan ke Saya tetap tersedia di sidebar setiap subdomain aplikasi, namun difilter ketat hanya untuk jenis berkas aplikasi yang sedang dibuka. Jika ada berkas aplikasi lain di Tempat Sampah atau Berbagi, berkas tersebut tidak dicampur dan halaman menampilkan banner penjelasan ("Tempat Sampah ini hanya menampilkan file VZ [Nama App] yang dihapus...") lengkap dengan tombol satu klik menuju Hub desk.vz.gay.',
        'Subdomain Khusus Brankas Internal anf.vz.gay (Terpisah dari vault.vz.gay) & Dekomposisi Kode Modular: Menambahkan rute dan mode host khusus anf.vz.gay untuk pengelolaan brankas enkripsi .anf internal ekosistem VZ Desk (Enkripsi, Dekripsi, Cadangan Cloud DB_ANF, Kunci PBKDF2 12-Kata, dan Log Audit CoW) agar terpisah tegas dari vault.vz.gay yang melayani brankas publik di luar ekosistem VZ Desk. Selain itu, kode monolitik berukuran ribuan baris telah dipecah menjadi modul-modul terfokus di sisi Worker maupun komponen React.',
      ],
      en: [
        '22-Database Modular D1 Architecture (220 GB Total Capacity) & Workers Paid (30,000 ms CPU): Partitions storage into 1 Master DB (DESK_DB / vz_desk_db for global config, shard registry, moderation, and legacy read-fallback), 17 dedicated per-app document databases (DB_DOCS through DB_CONTACTS -> vz_<app>_db), and 4 dedicated service databases: DB_CITE (vz_cite_db for VZ Cite reference libraries), DB_PUB (vz_pub_db for view.vz.gay & pub.vz.gay UGC directory and public comments), DB_ANF (vz_anf_db for .anf cloud backups, CoW revision deltas, and unified audit logs), and DB_DATA (vz_data_db for R2 /assets, /fonts object indices, and Shared Buckets).',
        'Zero-CLI Runtime Auto-DDL & Automatic Master DB Read-Fallback: On first isolate access to any of the 22 D1 bindings, the Worker runs idempotent schema initialization (CREATE TABLE IF NOT EXISTS & CREATE INDEX IF NOT EXISTS) automatically with zero manual Wrangler CLI or Dashboard SQL migration steps. New and updated files write directly to their dedicated per-app database, while reads query the dedicated shard first and seamlessly merge legacy Master DB records.',
        'Strict Per-Subdomain UI/UX Isolation & 20 Contextual Sidebar Toolsets: Visiting any dedicated service subdomain (e.g., sheets.vz.gay, docs.vz.gay, forms.vz.gay, cite.vz.gay, data.vz.gay, or anf.vz.gay) strictly scopes the file list to that service and hides cross-app filter bars. Cross-app links to the other 16 apps are replaced in the sidebar by 20 service-specific contextual toolsets plus a prominent return link to the desk.vz.gay Hub.',
        'Per-App Scoped Recycle Bin & Shared with Me with Explicit Disclaimers: Recycle Bin and Shared with Me remain accessible in every dedicated app sidebar but strictly filter items to the active app type. Files from other apps are never mixed in, and an explicit banner explains the per-app scope alongside a one-click button to view all apps in the desk.vz.gay Hub.',
        'Dedicated Internal anf.vz.gay Subdomain (Distinct from External vault.vz.gay) & Modular Code Decomposition: Adds first-class routing and host context for anf.vz.gay as the internal VZ Desk .anf encryption vault (Encrypt, Decrypt, DB_ANF Cloud Backups, 12-Word PBKDF2 Keys, and CoW Audit Logs), clearly separated from external vault.vz.gay. Decomposed monolithic Worker and frontend files into focused, maintainable TypeScript and React modules.',
      ],
    },
  },
  {
    version: 'v0.9.0-dev',
    date: '2026-11-30',
    stage: 'under_development',
    category: 'apps',
    title: {
      id: 'Ribbon Bertab 17 Aplikasi & Mobile Toggle, Riwayat Versi CoW Tak Terbatas (Arsip Gzip R2) + Pratinjau Mandiri, Presence Unik, Dasbor Metrics, Editor LaTeX KaTeX, Transfer Kepemilikan & Tag',
      en: '17-App Tabbed Ribbons & Mobile Toggle, Unlimited CoW Version History (Gzipped R2 Archive) + Standalone Preview, Unique Presence, Metrics Grid, KaTeX LaTeX Editor, Ownership Transfer & Tags',
    },
    summary: {
      id: 'Rilis fitur besar yang menghadirkan antarmuka Ribbon bertab konsisten di seluruh 17 aplikasi (termasuk perbaikan buka-tutup auto-sembunyi di layar mobile), pencatatan log terpusat server-first berbasis delta Copy-on-Write ala Btrfs tanpa batas waktu maupun batas jumlah revisi hingga v1 lengkap dengan kompresi gzip & jendela pratinjau baca-saja mandiri, perbaikan penghitung kolaborator online yang kini dapat diklik, inspektor 1×/2× klik VZ Data beserta pintasan riwayat versi di daftar aktivitas, Dasbor Grid VZ Metrics, Editor LaTeX KaTeX VZ Math, pratinjau cetak PDF interaktif, Transfer Kepemilikan lintas 17 aplikasi, serta sistem Tag kustom.',
      en: 'Major feature release delivering consistent grouped tabbed Ribbons across all 17 apps (with fixed mobile auto-hide open/close toggling), server-first unified logging powered by Btrfs-style Copy-on-Write delta versioning with unlimited retention back to v1, gzipped cold archival, and a standalone read-only Version Preview Modal, deduplicated clickable online presence, 1×/2× click VZ Data Inspector with Activity-to-Version shortcuts, VZ Metrics Grid Dashboard, VZ Math KaTeX LaTeX Editor, interactive PDF print preview templates, 17-app Document Ownership Transfer, and custom document Tags.',
    },
    changes: {
      id: [
        'Ribbon Bertab Terkelompok di Seluruh 17 Aplikasi & Perbaikan Auto-Sembunyi Mobile: Seluruh 16 aplikasi di luar VZ Docs (Sheets, Presentations, Forms, Diary, Press, Flowcharts, Draw, Craft 3D, Design, Motion, Math, Ekonometrics, Metrics, Chat, Groups, dan Contacts) kini dilengkapi Ribbon bertab yang konsisten. Di layar mobile (< 768px), Ribbon otomatis tersembunyi saat dibuka dan kini dapat ditutup kembali kapan saja baik dengan mengetuk ulang tab aktif maupun tombol Buka/Tutup yang selalu tersemat di tepi kanan.',
        'Riwayat Versi Copy-on-Write (CoW) Server-First Tanpa Batas Waktu & Jumlah + Arsip Gzip R2: Seluruh aktivitas penyuntingan dan ekspor otomatis tercatat di sisi server dengan mekanisme delta inkremental ala Btrfs untuk 16 aplikasi dokumen (dan log append-only untuk VZ Chat & respons VZ Forms). Revisi dipertahankan selamanya hingga v1 tanpa kadaluarsa maupun pemangkasan batas 100 versi: autosave rutin berdekatan (< 90 detik oleh pengguna yang sama) digabung cerdas tanpa menyentuh v1, Snapshot Bernama, ganti nama, berbagi, atau pemulihan; 50 revisi terbaru tetap panas di database sementara revisi lama otomatis dikompresi gzip ke penyimpanan dingin dan direkonstruksi transparan saat dibuka.',
        'Jendela Pratinjau Versi Mandiri & Snapshot Bernama Interaktif: Membuka riwayat versi atau mengeklik Snapshot Bernama kini menampilkan Jendela Pratinjau Versi baca-saja khas VZ Desk terlebih dahulu sebelum pengguna memilih untuk memulihkan versi tersebut—mendukung seluruh 16 aplikasi CoW dengan paginasi linimasa dan konfirmasi pemulihan aman.',
        'Perbaikan Presence Online Duplikat & Popover Kolaborator Aktif: Penghitung pengguna online pada bilah atas kini mendeduplikasi sesi berdasarkan identitas akun unik sehingga membuka-tutup dokumen berulang kali tidak lagi memunculkan angka ganda (2/3/4 orang untuk pengguna yang sama). Mengetuk lencana online kini membuka Popover Kolaborator Aktif berisi daftar nama unik, email, peran akses, jumlah tab aktif, dan lokasi suntingan.',
        'VZ Data 1×/2× Klik Inspektor Detail & Pintasan Riwayat Versi di Aktivitas: Di VZ Data (data.vz.gay), 1× klik pada baris atau kartu berkas mana pun langsung memperbarui panel Detail & Aktivitas di sisi kanan, sedangkan 2× klik ganda (atau tombol Buka) membuka berkas ke editornya. Setiap baris berkas, tombol aksi inspektor, dan setiap entri pada tab Aktivitas kini memiliki pintasan langsung menuju Jendela Pratinjau Riwayat Versi.',
        'Dasbor Analitik Grid VZ Metrics, Editor LaTeX KaTeX VZ Math & Template Cetak PDF: VZ Metrics menghadirkan Dasbor Grid multi-bagan interaktif dengan tata letak fleksibel; VZ Math kini dilengkapi Editor Rumus LaTeX KaTeX real-time beserta pratinjau langsung dan ekspor; serta peningkatan pratinjau cetak & template PDF lintas dokumen.',
        'Transfer Kepemilikan 17 Aplikasi, Berbagi VZ Cite, Tag Kustom & Indikator Sinkronisasi Offline: Pemilik dokumen kini dapat mentransfer kepemilikan berkas lintas seluruh 17 aplikasi dan koleksi VZ Cite dengan konfirmasi aman, mengorganisasi berkas memakai Tag kustom berwarna, serta memantau status antrean sinkronisasi offline secara lebih jelas.',
      ],
      en: [
        'Consistent Grouped Tabbed Ribbons Across All 17 Apps & Mobile Auto-Hide Toggle Fix: All 16 apps beyond VZ Docs (Sheets, Presentations, Forms, Diary, Press, Flowcharts, Draw, Craft 3D, Design, Motion, Math, Ekonometrics, Metrics, Chat, Groups, and Contacts) now feature a cohesive tabbed Ribbon. On mobile (< 768px), the Ribbon auto-collapses on load and can now be closed reliably either by re-tapping the active tab or tapping the always-pinned Show/Hide button on the right edge.',
        'Unlimited-Time & Unlimited-Count Server-First Copy-on-Write (CoW) Version History + Gzipped R2 Cold Archival: All document edits and exports are logged server-first with Btrfs-style incremental deltas across 16 document apps (and append-only logs for VZ Chat & VZ Forms submissions). Revisions are preserved indefinitely back to v1 with no expiration or 100-revision pruning: rapid routine autosaves (< 90s by the same author) are smartly coalesced without ever dropping v1, Named Snapshots, renames, sharing updates, or restores; the newest 50 revisions remain hot while older revisions are gzip-compressed to cold storage and inflated transparently on demand.',
        'Standalone Read-Only Version Preview Modal & Interactive Named Snapshots: Opening version history or clicking any Named Snapshot now opens a distinctive VZ Desk read-only Version Preview window so you can inspect prior revisions across all 16 CoW apps before opting to restore, complete with paginated timelines and safe inline restore confirmation.',
        'Deduplicated Online Presence & Clickable Active Collaborators Popover: The top-bar presence counter now deduplicates connections by canonical user identity so rapidly closing and reopening a document never inflates the count with phantom duplicates. Clicking the online badge opens an Active Collaborators Popover listing each unique participant, email, role, active tab count, and focus location.',
        'VZ Data 1×/2× Click Inspector Selection & Activity Version Shortcuts: In VZ Data (data.vz.gay), single-clicking any file row or card immediately updates the right-hand Details & Activity panel, while double-clicking (or clicking Open) launches the editor. Every non-chat row, Inspector quick action, and Activity timeline entry now includes a direct shortcut into the Version History Preview Modal.',
        'VZ Metrics Multi-Chart Grid Dashboard, VZ Math KaTeX LaTeX Editor & PDF Print Templates: VZ Metrics adds an interactive multi-chart Grid Dashboard; VZ Math introduces a dedicated real-time KaTeX LaTeX formula studio; and print/PDF templates deliver richer live preview fidelity.',
        '17-App Document Ownership Transfer, VZ Cite Sharing, Custom Tags & Offline Sync Indicator: Document owners can securely transfer ownership across all 17 apps and VZ Cite collections, organize workspaces with custom color-coded tags, and monitor offline sync state cleanly.',
      ],
    },
  },
  {
    version: 'v0.8.5-dev',
    date: '2026-11-29',
    stage: 'under_development',
    category: 'legal_infra',
    title: {
      id: 'Penyimpanan Hibrida 3 Tingkat (D1 Inline, D1 Chunks Gzip & R2), Eksekusi .vz* Web Worker Anti-Duplikat & Mode Baca Saja Lokal',
      en: '3-Tier Hybrid Storage Engine (D1 Inline, Gzipped D1 Chunks & R2), Anti-Duplicate Web Worker .vz* Execution & Local Read-Only Mode',
    },
    summary: {
      id: 'Optimasi menyeluruh backend penyimpanan untuk seluruh 17 aplikasi agar dokumen berukuran raksasa tetap cepat tanpa menyentuh batas baris 1 MB D1 sekaligus hemat operasi R2, disertai pemrosesan paket .vz* di latar belakang (Web Worker), deteksi anti-duplikat berbasis hash & hak akses, Mode Baca Saja Lokal tanpa unggah ke akun SSO, serta peningkatan stabilitas cache offline.',
      en: 'End-to-end backend storage optimization across all 17 apps so massive documents stay fast without hitting the 1 MB D1 row cap while minimizing R2 Class A writes, paired with background Web Worker .vz* processing, hash & permission-aware anti-duplicate opening, zero-upload Local Read-Only mode, and stronger per-account offline caching.',
    },
    changes: {
      id: [
        'Arsitektur Penyimpanan Hibrida 3 Tingkat (D1 + Gzip + R2): Dokumen kecil (<= 180 KB) tetap disimpan di D1 inline berlatensi rendah; dokumen sedang hingga besar otomatis dikompresi gzip dan dipecah ke tabel D1 Chunks saat aktif diedit (0 operasi tulis Class A R2 selama autosave); lalu dipadatkan satu kali ke Cloudflare R2 secara otomatis di latar belakang setelah idle >= 10 menit atau langsung ke R2 bila payload terkompresi melampaui 1 MB.',
        'Lazy-Loading Daftar Beranda & Optimasi Payload 17 Aplikasi: Daftar Berkas Beranda dan VZ Data kini memuat ringkasan metadata ringan (lazy-load) dengan kalkulasi meteran kuota 250 MB yang tetap akurat dan menghidrasi isi penuh hanya saat berkas dibuka. Dilengkapi proteksi anti-Base64 bengkak yang otomatis mengekstrak gambar tertanam > 24 KB ke R2 (VZ Design, Docs, Press, Forms, Presentations, Diary), penyederhanaan titik goresan vektor Ramer-Douglas-Peucker pada VZ Draw, pemisahan respons masif VZ Forms (> 50 ke tabel D1 & > 500 ke arsip R2), serta arsip bertingkat untuk riwayat revisi lama.',
        'Enkripsi AES-256-GCM Pra-Kompresi untuk Komunikasi & Tim: Seluruh dokumen VZ Chat, VZ Groups, dan VZ Contacts selalu dienkripsi AES-256-GCM terlebih dahulu sebelum dikompresi gzip, dipecah ke D1 Chunks, atau dipindahkan ke R2, dengan verifikasi integritas SHA-256 penuh saat rehidrasi.',
        'Eksekusi .vz* Berbasis Web Worker, Anti-Duplikat Cerdas & Unggah Aset R2 Otomatis: Kompresi dan dekompresi paket .vz* seluruh 17 aplikasi kini berjalan di latar belakang via Web Worker agar antarmuka tidak membeku. Saat membuka berkas .vz* milik sendiri maupun berkas Dibagikan ke Saya dengan akses Edit, sistem memverifikasi hash dan struktur isi untuk langsung membuka dokumen cloud yang sudah ada tanpa membuat duplikat; untuk akses View-Only atau berkas eksternal, tersedia dialog pilihan cerdas serta unggah otomatis folder assets/ ke R2 lengkap dengan penulisan ulang tautan media.',
        'Mode Baca Saja Lokal (Tanpa Unggah ke Akun SSO) & Stabilitas Mode Offline: Setiap berkas .vz* (baik milik sendiri maupun orang lain) kini dapat dibuka dalam Mode Baca Saja Lokal tanpa memakan kuota akun SSO dan terkunci dari perubahan tidak sengaja, dengan tombol satu klik untuk mengunggah & mengedit saat online. Dilengkapi peningkatan cache ruang kerja dan snapshot dokumen offline per akun SSO agar berkas tetap aman dibuka dan disinkronkan ulang saat koneksi kembali.',
      ],
      en: [
        '3-Tier Hybrid Storage Engine (D1 + Gzip + R2): Small documents (<= 180 KB) stay inline in D1 for instant latency; medium-to-large documents are automatically gzip-compressed and sliced into D1 Chunks during active editing (0 R2 Class A writes during autosave); then compacted once into Cloudflare R2 in the background after >= 10 minutes idle or offloaded directly when compressed payloads exceed 1 MB.',
        'Workspace Lazy-Loading & 17-App Payload Hygiene: Home and VZ Data listings now load lightweight metadata summaries while preserving exact 250 MB storage quota calculations, hydrating full payloads on demand. Includes an anti-Base64 bloat guard offloading oversized embedded images (> 24 KB) to R2 across Design, Docs, Press, Forms, Presentations, and Diary, Ramer-Douglas-Peucker vector stroke simplification in VZ Draw, tiered storage for large VZ Forms response volumes (> 50 in D1, > 500 archived in R2), and automatic R2 tiering for older or large revision snapshots.',
        'Pre-Compression AES-256-GCM Encryption for Comms & Teams: VZ Chat, VZ Groups, and VZ Contacts payloads are strictly encrypted with AES-256-GCM before gzip compression, D1 chunking, or R2 offload, paired with full SHA-256 integrity verification on rehydration.',
        'Background Web Worker .vz* Execution, Smart Anti-Duplicate & Auto R2 Asset Upload: Packing and unpacking .vz* files across all 17 apps now runs off the main thread in a Web Worker. Opening your own .vz* files or Shared-with-Me files with Edit access verifies payload hash and structure to open the existing cloud document directly without creating duplicates; View-Only shared files and external packages present a smart resolution dialog and automatically upload bundled assets/ to R2 with multi-app URL rewriting.',
        'Local Read-Only Mode (Zero-Upload) & Offline Stability: Any .vz* file (own or external) can now be opened in Local Read-Only Mode without uploading to your SSO account quota and with edit protection enabled—plus a one-click option to upload and edit when online. Strengthened per-account offline workspace and document snapshot caching for reliable offline reading and draft recovery.',
      ],
    },
  },
  {
    version: 'v0.8.0-dev',
    date: '2026-11-28',
    stage: 'under_development',
    category: 'apps',
    title: {
      id: 'Ekosistem 17 Ekstensi Berkas Asli (.vz* ZIP v2 & .vzdesk), PDF Gambar Nyata, Perbaikan VZ Docs & UX VZ Data',
      en: '17-App Native File Extension Ecosystem (.vz* ZIP v2 & .vzdesk), Real-Image PDF Export, VZ Docs Fixes & VZ Data UX',
    },
    summary: {
      id: 'Meluncurkan format berkas asli untuk seluruh 17 aplikasi VZ Desk beserta pintasan cloud universal .vzdesk ke subdomain *.vz.gay, penyematan gambar nyata di ekspor PDF langsung, perbaikan editor VZ Docs (Undo/Redo, Daftar Isi, Header/Footer), serta perbaikan kontras dropdown dark mode VZ Data dan integrasi vault.vz.gay.',
      en: 'Launches native ZIP v2 file formats across all 17 VZ Desk apps plus universal .vzdesk cloud shortcuts to dedicated *.vz.gay subdomains, embeds real images in direct binary PDF exports, fixes core VZ Docs editing workflows, and upgrades VZ Data dark-mode dropdowns with external vault.vz.gay linking.',
    },
    changes: {
      id: [
        'Ekosistem 17 Ekstensi Berkas Asli (ZIP Open Package v2): Mendukung .vzdoc, .vzsheet, .vzslide, .vzform, .vzdiary, .vzpress, .vzflow, .vzdraw, .vzcraft, .vzdesign, .vzmotion, .vzmath, .vzekon, .vzmetric, .vzchat, .vzgroup, dan .vzcontact dengan entri mimetype uncompressed, manifest.json, verifikasi integritas SHA-256, kompresi selektif (STORE untuk aset media biner, DEFLATE untuk teks/JSON), serta penolakan berkas ZIP biasa atau korup.',
        'Pintasan Cloud Universal .vzdesk & Akses Cepat Buka Berkas: Format pintasan ringan .vzdesk selalu mengarah langsung ke subdomain aplikasi masing-masing (https://<app>.vz.gay/?doc=<id>) tanpa melalui rute generik desk.vz.gay. Dilengkapi tombol buka berkas .vz* / .vzdesk di Sidebar, TopBar, Modal Buat Berkas Baru, VZ Data, Katalog 17 Aplikasi, dukungan Drag-and-Drop global, serta pendaftaran PWA File Handlers untuk klik ganda di desktop Chromium.',
        'Pembaruan Brankas .anf & Integrasi vault.vz.gay: Enkripsi dokumen ke arsip .anf kini membungkus paket asli .vz* ZIP v2 sehingga hasil unduhan memakai ekstensi asli masing-masing aplikasi sambil tetap 100% kompatibel dengan arsip lama .vzdoc.json dan .enc. Ruang Brankas juga menawarkan tautan langsung ke https://vault.vz.gay untuk mengenkripsi berkas umum di luar dokumen VZ Desk.',
        'Ekspor PDF Biner Gambar Nyata & Perbaikan VZ Docs: Fitur Unduh .pdf langsung (non-mode cetak) di VZ Docs, VZ Diary, VZ Presentations, dan VZ Press kini menyematkan gambar asli (JPEG/PNG/WebP) bukan teks tautan. Dilengkapi perbaikan penghilangan placeholder bawaan, penghitung kata/karakter/spasi/menit baca real-time di semua profil, sisip Daftar Isi Otomatis (sinkron H1–H4) & Manual ke halaman, kontrol Header & Footer, perbaikan Undo/Redo (Ctrl+Z/Ctrl+Y & tombol UI), perbaikan hilangnya gambar saat Bold dan pewarisan format keterangan gambar, penyembunyian fitur non-.md pada profil Fixed Simplified (.md), serta tombol tutup (×) pada notifikasi unggah media.',
        'Perbaikan UX VZ Data (data.vz.gay): Perbaikan kontras teks/latar dropdown native pada Dark Mode secara global (desktop & mobile) serta penggantian dropdown filter 17 Aplikasi menjadi menu kustom stabil yang merespons satu klik tanpa berkedip atau perlu klik-tahan.',
      ],
      en: [
        '17-App Native File Extension Ecosystem (ZIP Open Package v2): Introduces .vzdoc, .vzsheet, .vzslide, .vzform, .vzdiary, .vzpress, .vzflow, .vzdraw, .vzcraft, .vzdesign, .vzmotion, .vzmath, .vzekon, .vzmetric, .vzchat, .vzgroup, and .vzcontact featuring an uncompressed mimetype entry, manifest.json, SHA-256 integrity checks, selective compression (STORE for binary media assets, DEFLATE for text/JSON), and strict content-first validation rejecting plain or tampered ZIPs.',
        'Universal .vzdesk Cloud Shortcuts & Quick Open Controls: Lightweight .vzdesk shortcut files always point directly to each document’s dedicated subdomain (https://<app>.vz.gay/?doc=<id>). Added one-click Open .vz* / .vzdesk controls in the Sidebar, TopBar, New Document Modal, VZ Data, and 17-App Catalog, alongside global Drag-and-Drop import and desktop Chromium PWA File Handlers.',
        '.anf Vault Upgrade & vault.vz.gay Link: Encrypting workspace documents to .anf now packages native .vz* ZIP v2 files so decrypted downloads preserve per-app extensions while remaining 100% backward-compatible with legacy .vzdoc.json and .enc files. The Vault workspace also links directly to https://vault.vz.gay for encrypting arbitrary external files outside VZ Desk.',
        'Direct Real-Image PDF Export & VZ Docs Fixes: Direct binary .pdf downloads across VZ Docs, VZ Diary, VZ Presentations, and VZ Press now embed real images instead of link placeholders. Includes fixes for persistent placeholder text, live word/character/space/reading-time counters across all profiles, in-page Auto (H1–H4) & Manual Table of Contents insertion, Header & Footer controls, reliable Undo/Redo (Ctrl+Z/Ctrl+Y & toolbar), image preservation on Bold and clean paragraph reset after captions, hiding non-.md controls in Fixed Simplified (.md) mode, and a dismiss (×) button for media upload banners.',
        'VZ Data (data.vz.gay) Dark-Mode & Dropdown UX Fixes: Fixed global dark-mode contrast on native select menus across desktop and mobile, and replaced the 17-Apps filter dropdown with a stable custom popover menu that selects cleanly on a single click.',
      ],
    },
  },
  {
    version: 'v0.7.0-dev',
    date: '2026-11-27',
    stage: 'under_development',
    category: 'apps',
    title: {
      id: 'Rilis QA Besar v0.7.0-dev: Recycle Bin 14 Hari, Ember Bersama, Matriks Berbagi 2×3, Mode Bersih Docs, 55+ Rumus Sheets, EViews Ekonometrics & Enkripsi Komunikasi',
      en: 'Major QA Release v0.7.0-dev: 14-Day Recycle Bin, Shared Buckets, 2×3 Share Matrix, Docs Clean Mode, 55+ Sheet Formulas, EViews Econometrics & Comm Encryption',
    },
    summary: {
      id: 'Pembaruan menyeluruh hasil uji mandiri pada seluruh 17 aplikasi, shell global (Zoom, Undo/Redo, Fullscreen, Custom Fonts, Laporkan Bug), keamanan lintas akun, SEO OpenGraph dinamis, serta VZ Cite 9 gaya sitasi & Biometrik Passkey Brankas .anf.',
      en: 'Comprehensive independent-QA upgrade across all 17 apps, global shell (Zoom, Undo/Redo, Fullscreen, Custom Fonts, Bug Reporting), cross-account security hardening, dynamic OpenGraph SEO, 9-style VZ Cite, and .anf Vault Passkey unlock.',
    },
    changes: {
      id: [
        'Shell Global & File Manager: Recycle Bin 14 hari dengan pemulihan & hapus permanen konfirmasi ketik, folder kustom, tampilan Dibagikan ke Saya, Ember Bersama (Shared Buckets), matriks izin berbagi 2×3 (Unduh/Salin/Pintasan), manajemen Font Kustom (.ttf/.otf/.woff2), Undo/Redo per dokumen, Zoom Kanvas, Fullscreen, Sidebar Collapsible, antrean Offline-Sync, serta modal Laporkan Bug & Kendala.',
        'Keamanan & Infrastruktur: Isolasi grup per pemilik dokumen, proteksi contoh berkas bawaan (auto-fork saat diedit), enkripsi AES-256-GCM at-rest untuk VZ Chat/Groups/Contacts, validasi unggahan file VZ Forms di sisi server, perbaikan rute cite.vz.gay di Wrangler, perbaikan relay VZ Mail, batas unggah media mentah naik ke 10 MB (kompresi <= 450 KB), serta metadata OpenGraph/favicon dinamis di Edge.',
        'Dokumen & Publikasi: VZ Docs Mode Bersih (non-MD) + Ribbon gaya Word, 6 format nomor halaman (Angka, Hal X dari Y, X/Y, Romawi, -X-, Huruf) & kontrol posisi judul/nomor cetak (Header/Footer/Sembunyikan), VZ Sheets 55+ rumus standar Excel/Google Sheets/LibreOffice Calc (pemisah , dan ;) + Panduan Rumus + pemformatan sel, VZ Presentations kontrol warna/font/emoji, VZ Forms 13 tipe field + Regex + tema visual, VZ Press Drop Cap/Pull-Quote/Callout + Ekspor Semi Web Page (.html).',
        'Visual, 3D & Analitik: VZ Flowcharts 5 mode tata letak (Mindmap/Orgchart/Roadmap) + ukuran kertas kustom, VZ Draw kuas Pen/Pensil/Cat/Fill/Partikel Geometri-Flora-Fauna, VZ Craft pembangun titik & garis poligon bebas, VZ Design rasio 4:5/21:9/3:2/kustom + impor objek lintas aplikasi, VZ Motion animasi 3D (rotateX/Y/depthZ) + impor objek, VZ Math kalkulus turunan/integral/vektor/Fisika-Kimia, VZ Ekonometrics diagnostik gaya EViews (t-Stat, F-Stat, Adj-R², Durbin-Watson, Forecast), VZ Metrics konektor Builder/Business/Go-Blog + dataset Sheets, VZ Cite 9 gaya sitasi + \\cite{key}, serta Passkey Biometrik opt-in pada VZ Vault.',
        'Pembaruan Audit & Kuota: Kuota penyimpanan per pengguna ditingkatkan menjadi 250 MB, isolasi Recycle Bin pada seluruh rute publik & formulir, paritas enkripsi at-rest AES-256-GCM di server lokal & Edge Worker, mode Kertas Bersih VZ Docs default kosong dengan rendering aman (garis bawah, coret ganda, stabilo hex, LaTeX, sitasi) dua arah saat berpindah dari Markdown, dukungan penuh 6 posisi nomor halaman cetak/ekspor, serta impor objek lintas aplikasi menyeluruh untuk Draw, Flowcharts, Craft, Design, Motion, dan Sheets.',
        'Screening Pra-Rilis Tahap 3: Penyeragaman validasi preset/kustom Regex, batas ukuran unggahan, skema gambar HTTPS, warna latar, dan font kustom pada VZ Forms (Builder, Preview & halaman publik forms.vz.gay), sinkronisasi pemilihan dialek rumus VZ Sheets (Excel/Google/LibreOffice), verifikasi keanggotaan Ember Bersama pada seluruh endpoint dokumen/tiket/snapshot, serta sinkronisasi reaktif font kustom pada VZ Press & VZ Design.',
      ],
      en: [
        'Global Shell & File Manager: 14-day Recycle Bin with restore & typed-confirmation purge, custom folders, Shared With Me view, Shared Buckets, 2×3 sharing permissions matrix (Download/Copy/Shortcut), Custom Fonts manager (.ttf/.otf/.woff2), per-document Undo/Redo, Canvas Zoom, Fullscreen, Collapsible Sidebar, Offline-Sync queue, and dedicated Bug & Support Report modal.',
        'Security & Infrastructure: Owner-scoped group membership isolation, read-only starter seed protection (auto-fork on edit), AES-256-GCM at-rest encryption for VZ Chat/Groups/Contacts, server-side VZ Forms regex & file upload checks, cite.vz.gay Worker route, VZ Mail multi-route & Brevo relay, 10 MB raw media upload cap (compressed <= 450 KB), and dynamic Edge OpenGraph/favicon generation.',
        'Documents & Publishing: VZ Docs Clean Mode (WYSIWYG) + Word-style Ribbon, 6 page number formats & Header/Footer/None print placement, VZ Sheets 55+ Excel/Google Sheets/LibreOffice Calc formulas (, and ; separators) + Formula Guide + cell styling, VZ Presentations custom colors/fonts/emoji, VZ Forms 13 field types + Regex + theme customizer, VZ Press Drop Cap/Pull-Quote/Callout + Semi Web Page (.html) export.',
        'Visual, 3D & Quantitative: VZ Flowcharts 5 layout modes (Mindmap/Orgchart/Roadmap) + custom canvas units, VZ Draw Pen/Pencil/Paintbrush/Fill/Particle brushes, VZ Craft freeform point-and-polygon builder, VZ Design 4:5/21:9/3:2/custom dimensions + cross-app object import, VZ Motion 3D motion (rotateX/Y/depthZ) + cross-app import, VZ Math calculus/vectors/Physics-Chemistry presets, VZ Ekonometrics EViews-style diagnostics (t-Stat, F-Stat, Adj-R², Durbin-Watson, Forecast), VZ Metrics Builder/Business/Go-Blog connectors + Sheets datasets, VZ Cite 9 citation styles + \\cite{key}, and opt-in Passkey unlock for VZ Vault.',
        'Audit Hardening & Quota Upgrade: Per-user storage quota expanded to 250 MB, Recycle Bin isolation enforced on all public & form submission routes, AES-256-GCM at-rest encryption parity across Express and Worker, blank-by-default VZ Docs Clean Paper mode with safe bidirectional rich rendering (underline, double-strike, hex highlight, LaTeX, citations), full 6-position print/export page numbering, and comprehensive cross-app object importing across Draw, Flowcharts, Craft, Design, Motion, and Sheets.',
        'Stage 3 Pre-Release Screening: Unified Regex preset/custom validation, file size caps, HTTPS image scheme guard, background color, and custom font rendering across VZ Forms (Builder, Preview & public forms.vz.gay), aligned VZ Sheets formula dialect values (Excel/Google/LibreOffice), enforced Shared Bucket membership checks across all document/ticket/snapshot endpoints, and live custom font reactivity in VZ Press & VZ Design.',
      ],
    },
  },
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
    status: { id: '22 D1 Aktif · Tahap Staging', en: '22 D1 Active · Staging' },
    title: {
      id: 'Peluncuran Produksi Penuh (22 D1 Modular + 17 Subdomain + anf.vz.gay + view.vz.gay)',
      en: 'Full Production Launch (22 Modular D1 + 17 Subdomains + anf.vz.gay + view.vz.gay)',
    },
    detail: {
      id: 'Seluruh 22 database D1 modular (220 GB) telah terhubung dengan Auto-DDL di Workers Paid; aktivasi rute penuh untuk desk.vz.gay, 17 subdomain aplikasi, cite.vz.gay, data.vz.gay, anf.vz.gay, view.vz.gay, dan pub.vz.gay.',
      en: 'All 22 modular D1 databases (220 GB) are bound with Auto-DDL on Workers Paid; full custom-domain routing for desk.vz.gay, 17 app subdomains, cite.vz.gay, data.vz.gay, anf.vz.gay, view.vz.gay, and pub.vz.gay.',
    },
  },
  {
    id: 'cow-visual-diff',
    status: { id: 'Direncanakan', en: 'Planned' },
    title: {
      id: 'Perbandingan Visual (Side-by-Side Diff) Antar Versi CoW & Pemulihan Parsial',
      en: 'Visual Side-by-Side Diff Across CoW Revisions & Partial Restore',
    },
    detail: {
      id: 'Menambahkan sorotan perubahan antar dua revisi historis di Jendela Pratinjau Versi serta kemampuan menyalin blok tertentu tanpa memulihkan seluruh dokumen.',
      en: 'Adding side-by-side change highlights between two historical revisions inside the Version Preview Modal plus selective block copying without full restore.',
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
