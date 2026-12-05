# Arsitektur Multi-D1 (4 Database · 40 GB) & R2 CDN Terpadu (`vzrtc`)

Menyelaraskan arsitektur penyimpanan backend **VZ Talk, Room & Cast** (`github.com/nabhan-rp/vzrtc`) pada Cloudflare Workers Paid: **4 database Cloudflare D1 terpisah** dalam 1 Worker (kapasitas total awal **40 GB**, mudah ditambah shard di masa depan) serta **1 bucket R2 APAC terpadu** (`vz-rtc-media`) dengan Custom Domain CDN resmi **`rtc.vz.cdn.jajanserver.biz.id`**.

## User Review & Critical Decisions

> [!IMPORTANT]
> Cloudflare Workers Paid mendukung penuh beberapa binding D1 sekaligus dalam satu Worker (hingga puluhan ribu database D1 per akun, masing-masing maks. 10 GB). Berikut keputusan arsitektur yang siap diterapkan:

- **Confirmed Decision 1 — R2 Custom Domain & Bucket APAC**: Menggunakan bucket tunggal **`vz-rtc-media`** (Asia-Pacific / APAC) dengan Custom Domain **`https://rtc.vz.cdn.jajanserver.biz.id`** (mengikuti pola `desk.vz.cdn.jajanserver.biz.id` & `games.vz.cdn.jajanserver.biz.id`, *Public Development URL* nonaktif) untuk menyimpan media **VZ Room** dan **VZ Cast**.
- **Confirmed Decision 2 — Pemisahan 4 Database D1 dalam 1 Worker (40 GB)**:
  - **`vz_rtc_db`** (Master / Cross-Service, maks. 10 GB)
  - **`vz_talk_db`** (Khusus `talk.vz.gay`, maks. 10 GB)
  - **`vz_room_db`** (Khusus `room.vz.gay`, maks. 10 GB)
  - **`vz_cast_db`** (Khusus `cast.vz.gay`, maks. 10 GB)
- **Confirmed Decision 3 — Nama Worker `vzrtc`**: Menyelaraskan nama Worker pada konfigurasi deploy menjadi **`vzrtc`** agar seragam dengan repositori `github.com/nabhan-rp/vzrtc`, sementara masing-masing layanan tetap berjalan independen di subdomain `talk.vz.gay`, `room.vz.gay`, dan `cast.vz.gay`.

---

## 1. Overview & Core Concept

- **What It Does**: Memisahkan beban penyimpanan metadata dan pertumbuhan data tiap sub-layanan (Talk, Room, Cast) serta konfigurasi lintas layanan (Master) ke empat database Cloudflare D1 independen, sekaligus menyatukan seluruh aset audio/rekaman ke satu bucket R2 APAC ber-CDN (`rtc.vz.cdn.jajanserver.biz.id`).
- **Target Audience / Persona**: Maintainer dan operator infrastruktur ekosistem `vz.gay` yang menjalankan seluruh suite komunikasi dari satu proyek Worker `vzrtc`.
- **Key Value**:
  - Menghindari batas 10 GB per database D1 dengan kapasitas awal **40 GB** terdistribusi per layanan, dan siap ditambah database shard baru kapan saja tanpa migrasi destruktif.
  - Isolasi beban baca/tulis: lonjakan trafik direktori/statistik pemutaran **VZ Cast** tidak memengaruhi latensi signaling/validasi **VZ Talk** maupun **VZ Room**.
  - Satu Worker tetap menjalankan ketiga subdomain terpisah (`talk.vz.gay`, `room.vz.gay`, `cast.vz.gay`) sehingga pengelolaan deployment, secrets, dan routing tetap sederhana.

---

## 2. User Experience & Visual Design

- **Key User Flows**:
  - **Tanpa Perubahan Visual UI Publik**: Seluruh tampilan pengguna akhir (`Beranda`, `VZ Talk`, `VZ Room`, `VZ Cast`, `Dashboard Kelola`, `Panduan`, `Changelog`) tetap bersih tanpa teks infrastruktur internal.
  - **Dashboard Kelola Terpadu**: Saat pengguna membuka `/dashboard`, backend secara otomatis menggabungkan daftar tautan milik pengguna dari `vz_talk_db`, `vz_room_db`, dan `vz_cast_db` secara paralel, lalu menyimpan perubahan ke database layanan yang tepat.
  - **Feed RSS 2.0 Publik VZ Cast**: Seluruh tautan `<enclosure>` audio episode publik otomatis menunjuk ke `https://rtc.vz.cdn.jajanserver.biz.id/cast/episodes/...`.
  - **Panduan Deploy Khusus Repo**: Dokumentasi internal menyediakan perintah lengkap pembuatan 4 database D1 (`--location=apac`), migrasi 4 skema SQL terpisah, pembuatan bucket R2 `vz-rtc-media` (APAC), dan pemasangan Custom Domain `rtc.vz.cdn.jajanserver.biz.id`.
- **Visual Identity & Theme**: Mempertahankan tema gelap/terang `vz.gay` yang sudah terverifikasi.
- **Interactive Feedback & Motion**: Tidak ada perubahan interaksi frontend; respons API dan RSS tetap cepat karena query lintas layanan berjalan paralel.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Pola Multi-D1 per Layanan + Master Global (`4 × 10 GB`)**
  - *Chosen Approach*: Memecah skema tunggal menjadi 4 skema SQL terpisah (`vz_rtc_db`, `vz_talk_db`, `vz_room_db`, `vz_cast_db`) dengan 4 binding D1 eksplisit di Worker (`DB_MASTER`, `DB_TALK`, `DB_ROOM`, `DB_CAST`).
  - *Why*: Menjaga batas 10 GB Cloudflare D1 tetap lega per layanan, mempermudah backup/maintenance per subdomain, dan menyediakan tabel `db_shards` di `vz_rtc_db` agar penambahan kapasitas >40 GB di masa depan sudah memiliki pola baku.
  - *Alternatives Considered*: Tetap memakai satu database D1 tunggal (`10 GB`) — berisiko cepat penuh ketika arsip episode Cast, log panggilan Talk, dan histori sesi Room tumbuh bersamaan.
- **Decision 2 — Agregasi Paralel di Dashboard Lintas Layanan**
  - *Chosen Approach*: Query `GET /api/links/mine` membaca `DB_TALK`, `DB_ROOM`, dan `DB_CAST` secara paralel (`Promise.all`) lalu menyatukan hasilnya berdasarkan waktu pembuatan terbaru, sedangkan operasi per-subdomain (`/api/links/resolve/:service/:slug`, `/api/cast/*`, dll.) langsung menyasar 1 database layanan terkait.
  - *Why*: Menjaga latensi endpoint subdomain tetap minimal (hanya 1 DB hop) sekaligus mempertahankan pengalaman satu Dashboard terpadu bagi pemilik akun.
- **Decision 3 — Prefix Objek Terstruktur pada R2 `vz-rtc-media`**
  - *Chosen Approach*: Menggunakan satu bucket R2 APAC (`RTC_MEDIA` → `vz-rtc-media`) dengan pemisahan prefix `cast/episodes/`, `cast/covers/`, dan `room/recordings/`, diakses publik via `https://rtc.vz.cdn.jajanserver.biz.id` (dengan fallback env `CAST_R2_PUBLIC_URL` untuk kompatibilitas balik).
  - *Why*: Konsisten dengan standar CDN akun Cloudflare Anda (`*.cdn.jajanserver.biz.id`) dan menghemat manajemen domain R2.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Multi-D1 & Unified R2 Architecture Diagram

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│           Subdomain Independen pada Zone vz.gay (1 Worker: vzrtc)            │
│      talk.vz.gay      ·      room.vz.gay      ·      cast.vz.gay             │
└───────────────────────────────────────┬──────────────────────────────────────┘
                                        │
                                        ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                   Cloudflare Worker "vzrtc" (Workers Paid)                   │
│  • Router Subdomain & API Auth0 (accounts.vz.gay)                            │
│  • 3 Durable Objects: TalkSignalingDO · ConferenceRoomDO · CastStageDO       │
│  • 4 D1 Bindings (40 GB) + 1 R2 Binding (APAC)                               │
└──┬──────────────┬──────────────┬──────────────┬──────────────────────────┬───┘
   │              │              │              │                          │
   ▼              ▼              ▼              ▼                          ▼
┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐   ┌────────────────────────┐
│ DB_MASTER  │ │  DB_TALK   │ │  DB_ROOM   │ │  DB_CAST   │   │  RTC_MEDIA (R2 APAC)   │
│ vz_rtc_db  │ │ vz_talk_db │ │ vz_room_db │ │ vz_cast_db │   │  bucket: vz-rtc-media  │
│  (10 GB)   │ │  (10 GB)   │ │  (10 GB)   │ │  (10 GB)   │   │                        │
├────────────┤ ├────────────┤ ├────────────┤ ├────────────┤   │ Custom Domain CDN:     │
│• users     │ │• talk_links│ │• room_links│ │• cast_links│   │ rtc.vz.cdn.            │
│• global_   │ │• talk_     │ │• room_     │ │• cast_     │   │   jajanserver.biz.id   │
│  config    │ │  sessions  │ │  sessions  │ │  episodes  │   │ (Public Dev URL: OFF)  │
│• db_shards │ │            │ │• room_     │ │• cast_live_│   │                        │
│• audit_logs│ │            │ │  recordings│ │  spaces    │   │ Prefixes:              │
└────────────┘ └────────────┘ └────────────┘ └────────────┘   │ • cast/episodes/*      │
                                                              │ • cast/covers/*        │
                                                              │ • room/recordings/*    │
                                                              └────────────────────────┘
```

### Pembagian Skema 4 Database D1
1. **`vz_rtc_db` (`DB_MASTER`) — Master & Cross-Service**:
   - `users`: Sinkronisasi profil akun Auth0 SSO (`auth0_sub`, `email`, `display_name`, `role`, `last_seen_at`).
   - `global_config`: Pengaturan global lintas layanan (mode perawatan, batas kualitas video default, kebijakan domain, URL CDN aktif).
   - `db_shards`: Registrasi shard database per layanan (`talk`, `room`, `cast`) untuk memudahkan ekspansi kapasitas >40 GB di masa depan.
   - `audit_logs`: Catatan aktivitas penting lintas layanan (pembuatan/penghapusan tautan, perubahan kebijakan akses).
2. **`vz_talk_db` (`DB_TALK`) — Khusus `talk.vz.gay`**:
   - `talk_links`: Tautan panggilan 1:1 (`unlisted`/`private`, allowlist email SSO, status aktif, batas kedaluwarsa, jumlah kunjungan).
   - `talk_sessions`: Riwayat sesi panggilan 1:1 (waktu mulai/selesai, durasi, status koneksi).
3. **`vz_room_db` (`DB_ROOM`) — Khusus `room.vz.gay`**:
   - `room_links`: Tautan rapat (`public`/`unlisted`/`private`, hash PIN `scrypt`, sakelar Ruang Tunggu Host, allowlist email SSO).
   - `room_sessions`: Riwayat ruang rapat & jumlah puncak peserta.
   - `room_recordings`: Metadata rekaman rapat yang menunjuk ke prefix `room/recordings/...` pada R2 `vz-rtc-media`.
4. **`vz_cast_db` (`DB_CAST`) — Khusus `cast.vz.gay`**:
   - `cast_links`: Tautan berbagi acara/siaran (`public`/`unlisted`/`private`, kontrol akses).
   - `cast_episodes`: Katalog episode podcast (`r2_object_key` berawalan `cast/episodes/...`, format OPUS/M4A/MP3, durasi, jumlah putar, visibilitas untuk filter direktori & RSS 2.0).
   - `cast_live_spaces`: Ruang siaran audio interaktif live (status live/selesai, sakelar arsip ke R2, daftar pembicara).

### Strategi Routing & Verifikasi
- **Worker Dispatch**: Endpoint `/api/links/resolve/:service/:slug` dan `/api/links/verify/:service/:slug` langsung memilih binding D1 berdasarkan `:service` (`talk` → `DB_TALK`, `room` → `DB_ROOM`, `cast` → `DB_CAST`), sedangkan `/api/links/mine` menggabungkan ketiganya secara paralel, `/api/config` membaca nilai global dari `DB_MASTER`, dan `/api/cast/*` mengakses `DB_CAST` + `RTC_MEDIA`.
- **Verifikasi Setelah Implementasi**:
  - Memastikan tidak ada lagi jejak domain `media.cast.vz.gay` atau nama bucket `vz-cast-media` yang tersisa.
  - Memastikan RSS 2.0 (`/api/cast/rss.xml`) mengarah ke `https://rtc.vz.cdn.jajanserver.biz.id/cast/episodes/...` dan tetap mengecualikan episode tidak publik.
  - Menjalankan seluruh unit test, kompilasi, dan pemeriksaan TypeScript (`tsc --noEmit`) tanpa error.
