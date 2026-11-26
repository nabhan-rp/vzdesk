# 01. Arsitektur Internal & Arsip Konfigurasi VZ Desk

Dokumen ini menampung seluruh spesifikasi teknis, matriks binding Cloudflare, perintah deploy Wrangler, dan checklist Auth0 yang **sebelumnya berada di halaman UI Deploy / tab Admin** dan kini **100% dipindahkan ke repositori private** agar tidak pernah terekspos pada lingkungan staging maupun produksi.

---

## 1. Ringkasan Topologi Worker Terpadu (`vzdesk`)

VZ Desk menggunakan arsitektur **Cloudflare Workers + Static Assets** (pola yang sama dengan `vzmail`) dalam satu deployment Worker (`name = "vzdesk"`):

```text
Browser (*.workers.dev / desk.vz.gay / 17 <app>.vz.gay / view.vz.gay / pub.vz.gay)
   │
   ▼
Cloudflare Worker: vzdesk (cloudflare/worker-desk.ts)
   ├── [assets] ./dist (SPA React + Tailwind, run_worker_first untuk /api/*, /ws, /s/*, /u/*)
   ├── DESK_DB (D1 SQLite: vz_desk_db)      -> 17 tipe dokumen, revisi, ACL email SSO, UGC slugs, form
   ├── DESK_KV (Workers KV)                 -> Cache SEO view.vz.gay, tiket abuse 90 hari, cache userinfo
   ├── DESK_R2 (R2 Bucket: vz-desk-assets)  -> Opsional: objek biner & lampiran media non-brankas (0 egress)
   ├── DESK_ROOMS (Durable Object)          -> DeskRoomDO (WebSocket Hibernation: kolaborasi & VZ Chat)
   └── Ecosystem Cross-Worker Bridges (Same Cloudflare Account):
         ├── VZMAIL_SERVICE (Service Binding -> worker `vzmail`)
         ├── LINKS_DB (D1 existing: `vzlinks-db`)
         ├── LINKS_KV (KV existing: `LINKS_KV`)
         └── FILES_DB (D1 existing: `vzfiles_db`)
```

### Koeksistensi Zone Routes (`*.vz.gay/*`) dengan `vz-wildcard-proxy`

- VZ Desk **tidak memakai `custom_domain = true`**, melainkan **20 Cloudflare Zone Routes** eksplisit (`{ pattern = "<sub >.vz.gay/*", zone_name = "vz.gay" }`) — pola yang identik dengan Worker `vzmail` dan `vzgames`.
- Di Cloudflare Workers Routing, route spesifik (`desk.vz.gay/*`, `docs.vz.gay/*`, `view.vz.gay/*`, dst.) **otomatis memiliki prioritas lebih tinggi** daripada catch-all `*.vz.gay/*` milik `vz-wildcard-proxy`, tetap memanfaatkan DNS wildcard `*` yang sudah aktif (tanpa membuat 20 DNS record baru), dan menjaga WebSocket/Durable Objects berjalan langsung tanpa hop tambahan.
- Redirect alias pada `vz-wildcard-proxy` (seperti `doc.vz.gay → docs.vz.gay` dan `form.vz.gay → forms.vz.gay`) tetap bekerja normal karena tidak bentrok dengan 20 route spesifik `vzdesk`.
- `cloudflare/worker-desk.ts` juga mendukung header `X-Original-Host` / `X-Forwarded-Host` (dibatasi ketat hanya saat `X-Proxy-Origin: vz-wildcard-proxy` dan host valid `*.vz.gay`) sehingga aman apabila suatu subdomain diteruskan melalui `vz-wildcard-proxy`.

---

## 2. Matriks Binding Cloudflare (`wrangler.toml`)

| Layanan Cloudflare | Binding / Nama | Peran Arsitektur | Lokasi Konfigurasi |
| --- | --- | --- | --- |
| **Workers + Static Assets** | `ASSETS` (`vzdesk`) | Melayani SPA `dist/`, SSR meta OpenGraph + JSON-LD + `/sitemap.xml` untuk `view.vz.gay`/`pub.vz.gay`, serta seluruh REST & WebSocket API. | `wrangler.toml`, `cloudflare/worker-desk.ts` |
| **Cloudflare D1 (Utama)** | `DESK_DB` (`vz_desk_db`) | Menyimpan seluruh 17 jenis dokumen, revisi, daftar ACL email SSO Auth0, token `/s/:token`, slug publikasi `view.vz.gay`, dan respons VZ Forms. | `cloudflare/schema.sql` |
| **Cloudflare Durable Objects** | `DESK_ROOMS` (`DeskRoomDO`) | Koordinator kolaborasi real-time dan kanal VZ Chat memakai WebSocket Hibernation API (nol biaya saat idle). | `cloudflare/durable-object.ts` |
| **Cloudflare R2** | `DESK_R2` (`vz-desk-assets`) | Opsional: penyimpanan objek biner dan lampiran media ruang kerja non-brankas tanpa biaya egress. | `wrangler.toml` |
| **Cloudflare Workers KV** | `DESK_KV` | Cache baca cepat publikasi `view.vz.gay`, cache verifikasi token Auth0, dan penyimpanan tiket laporan abuse (TTL 90 hari). | `wrangler.toml` |
| **Service Binding Eksisting** | `VZMAIL_SERVICE` (`vzmail`) | Jembatan langsung Worker-to-Worker ke layanan `mail.vz.gay` & `links.vz.gay` tanpa merge kode dan tanpa keluar ke internet publik. | `wrangler.toml`, `cloudflare/worker-desk.ts` |
| **D1 & KV Eksisting** | `LINKS_DB` (`vzlinks-db`), `LINKS_KV`, `FILES_DB` (`vzfiles_db`) | Membaca shortlink & riwayat transfer berkas milik pengguna yang login SSO (dibatasi ketat berdasarkan klaim `sub` Auth0 terverifikasi). | `wrangler.toml`, `cloudflare/worker-desk.ts` |

> **Batas Zero-Knowledge Brankas `.anf` (100% Client-Side):** Seluruh proses enkripsi, dekripsi (`.anf`, `.cvp`, `.enc`), frasa pemulihan 12-kata + PIN lokal, serta passphrase kustom berjalan sepenuhnya di browser pengguna melalui Web Crypto API dan diunduh langsung ke perangkat lokal. Berkas `.anf` maupun kunci enkripsinya **tidak pernah diunggah ke `DESK_R2` atau server VZ Desk**. Data hanya masuk ke penyimpanan dokumen biasa (`DESK_DB`) apabila pengguna secara sadar memilih aksi memulihkan berkas yang telah didekripsi ke editor ruang kerja VZ Desk.

---

## 3. Daftar Variabel Environment & Secrets

### A. Non-Rahasia (`[vars]` di `wrangler.toml` atau Dashboard Variables)

| Variabel | Nilai Produksi | Catatan Staging (`workers.dev`) |
| --- | --- | --- |
| `APP_DOMAIN` | `desk.vz.gay` | Tetap aman; Worker mendeteksi `url.origin` secara dinamis |
| `APP_URL` | `https://desk.vz.gay` | Dapat diubah ke `https://vzdesk.<subdomain>.workers.dev` saat staging |
| `PORTAL_URL` | `https://vz.gay` | Tautan kembali ke portal utama |
| `UGC_CANONICAL_HOST` | `view.vz.gay` | Host kanonis konten terindeks |
| `UGC_ALIAS_HOST` | `pub.vz.gay` | Host alias addon |
| `AUTH0_DOMAIN` | `accounts.vz.gay` | Custom Domain Auth0 tenant `galbay` |
| `AUTH0_AUDIENCE` | `https://desk.vz.gay/api` | API identifier di Auth0 |
| `MAIL_ORIGIN` | `https://mail.vz.gay` | Fallback origin jika `VZMAIL_SERVICE` tidak terikat |
| `LINKS_ORIGIN` | `https://links.vz.gay` | Fallback origin shortlink |
| `FILES_ORIGIN` | `https://files.vz.gay` | Fallback HTTPS proxy (memerlukan Bearer token Auth0) |

### B. Rahasia (`wrangler secret put` — JANGAN pernah commit ke Git!)

```bash
npx wrangler secret put AUTH0_CLIENT_ID
npx wrangler secret put GEMINI_API_KEY
```

> Untuk frontend Vite build jika ingin menyuntikkan Client ID saat build-time (opsional, karena runtime sudah membaca `/api/auth/config`): `VITE_AUTH0_CLIENT_ID` adalah identifier SPA publik Auth0 (bukan Client Secret). **Jangan pernah** meletakkan `AUTH0_CLIENT_SECRET` atau `GEMINI_API_KEY` dengan awalan `VITE_`.

---

## 4. Konfigurasi Dedicated App Auth0 (Tenant `galbay`)

| Parameter Auth0 Dashboard | Nilai yang Dimasukkan |
| --- | --- |
| **Application Name** | `VZ Desk` |
| **Application Type** | `Single Page Application` (`@auth0/auth0-react`, `Token Endpoint Auth Method: none`) |
| **Client ID (Publik)** | `SD97tiMzc5D7oIrpVVWf6UN5xX0xjLBO` |
| **Custom Domain** | `accounts.vz.gay` |
| **Allowed Callback URLs** | Daftar eksplisit 20 subdomain VZ Desk + `https://vzdesk.nabhanrp.workers.dev` + `http://localhost:3000` (**tanpa wildcard `https://*.vz.gay`** agar tidak bentrok dengan aplikasi Auth0 lain seperti VZ Mail, VZ Builder, Wonderlace PHP, dsb.) |
| **Allowed Logout URLs** | Daftar eksplisit yang sama persis dengan Allowed Callback URLs (tanpa trailing slash) |
| **Allowed Web Origins** | Daftar eksplisit yang sama persis dengan Allowed Callback URLs (tanpa trailing slash) |

> Daftar lengkap 20 subdomain eksplisit siap salin-tempel tersedia di [03-staging-workers-dev-ke-produksi.md](./03-staging-workers-dev-ke-produksi.md#23-checklist-pengaturan-url-di-auth0-dashboard-wajib).

---

## 5. Log Audit Pembersihan UI Publik (Sebelum Staging)

Item berikut sebelumnya sempat tampak pada antarmuka publik/pratinjau dan **telah dihapus total dari UI serta respons API publik**:

1. **Halaman Cloudflare Workers Stack (`/deploy`, `/cloudflare`) & Endpoint `/api/admin/deploy-stack`**: Dihapus sepenuhnya dari UI & Worker; akses langsung ke `/deploy` atau `/cloudflare` diarahkan kembali ke Beranda tanpa menyingkap rute internal.
2. **Tab Setup Auth0 di Modal Akun**: Dihapus dari UI publik; seluruh daftar callback/origins & instruksi env var dipindahkan ke dokumen ini.
3. **Nama Binding & Database di Halaman Sinkronisasi**: Dihapus label `vzlinks-db`, `LINKS_KV`, `vzfiles_db`, `VZMAIL_SERVICE`, `Cloudflare D1 Existing Binding`, dan `Service Binding (vzmail)` dari tampilan pengguna akhir.
4. **Status Internal `myaccount.vz.gay (404)`**: Dihapus dari Modal Akun, Changelog publik, dan Pusat Legal agar tidak menginformasikan URL yang belum rilis.
5. **Dokumen Contoh Bawaan (Seed Documents) & Data Pratinjau**: Diganti seluruhnya dari dokumen RFC internal, topologi Worker, estimasi biaya Cloudflare, dan email pribadi pengembang menjadi contoh ruang kerja pengguna umum (dengan email contoh netral `@vz.gay`).
6. **Pesan Error HTTP Worker**: Pesan seperti `DESK_DB not bound` dan `DESK_ROOMS Durable Object is not bound` disanitasi menjadi pesan layanan umum (`503 Service temporarily unavailable`).
