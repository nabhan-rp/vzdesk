# 04 · Blueprint Integrasi Layanan Baru (`games.vz.gay` & `myaccount.vz.gay`)

Dokumen ini adalah cetak biru standar untuk menghubungkan layanan ekosistem `vz.gay` di masa depan yang **belum aktif saat ini** — termasuk contoh konkret **portal permainan `games.vz.gay`** dan **portal manajemen akun terpusat `myaccount.vz.gay`**.

Semua layanan baru mengikuti arsitektur seragam **Galbay SSO + Same-Account Cloudflare Workers** agar tetap aman, modular (tanpa merge repositori), dan zero-downtime.

---

## Standar Umum Onboarding Layanan Baru `*.vz.gay`

Setiap kali Anda membuat layanan baru (`<service>.vz.gay`):

1. **Cloudflare Account yang Sama**: Deploy Worker baru di bawah **Cloudflare Account ID yang sama** dengan `vzdesk`, `vzmail`, `vzlinks`, dan `vzfiles`.
2. **Auth0 Tenant `galbay` (`accounts.vz.gay`)**:
   - Buat Application baru di Auth0 (atau gunakan SPA client masing-masing layanan) dalam tenant `galbay` yang sama.
   - Karena semua layanan login ke domain Auth0 yang sama (`accounts.vz.gay`), pengguna yang sudah login di `desk.vz.gay` akan otomatis **Silent SSO** saat membuka `games.vz.gay` atau `myaccount.vz.gay` tanpa perlu mengetik ulang kata sandi.
   - Identity key lintas layanan adalah Auth0 **`sub`** (immutable) + **`email`** (terverifikasi).
3. **Zone Route (Tanpa `custom_domain`)**: Gunakan `routes = [{ pattern = "<service>.vz.gay/*", zone_name = "vz.gay" }]` di `wrangler.toml` milik repo layanan tersebut (langsung memanfaatkan DNS wildcard `*` dan otomatis mendapat prioritas lebih tinggi dibanding catch-all `*.vz.gay/*` di `vz-wildcard-proxy`).
4. **Komunikasi Internal (Service Binding)**: Ekspos endpoint internal (`/internal/*` atau `/api/*`) di Worker baru agar `vzdesk` (atau layanan lain) dapat memanggilnya via `[[services]]` tanpa latency internet publik.

---

## Contoh A · Integrasi `games.vz.gay` (Layanan Baru / Belum Aktif)

Misalkan di masa depan Anda membangun repositori terpisah `vzgames` untuk portal game interaktif / leaderboard / cloud save di `games.vz.gay`.

### Langkah 1 · Buat Worker `vzgames` di Akun Cloudflare yang Sama

Di repo baru `vzgames`, buat `wrangler.toml`:

```toml
name = "vzgames"
main = "worker/index.ts"
compatibility_date = "2025-03-01"
workers_dev = true

routes = [
  { pattern = "games.vz.gay/*", zone_name = "vz.gay" },
  { pattern = "*.game.vz.gay/*", zone_name = "vz.gay" }
]

[[d1_databases]]
binding = "GAMES_DB"
database_name = "vzgames_db"
database_id = "<id_baru_dari_wrangler_d1_create>"
```

### Langkah 2 · Konfigurasi Auth0 untuk `games.vz.gay`

Di Auth0 Dashboard (tenant `galbay`):
- Buat SPA Application `VZ Games` (atau tambahkan `https://games.vz.gay/` ke Allowed Callback/Logout/Web Origins).
- Verifikasi token di Worker `vzgames` menggunakan helper `/userinfo` ke `https://accounts.vz.gay/userinfo` (pola identik dengan `vzdesk`).

### Langkah 3 · Kontrak API Internal `vzgames` untuk VZ Desk

Ekspos endpoint JSON terotentikasi di Worker `vzgames`:

- `GET /api/profile/stats` — menerima header `Authorization: Bearer <auth0_token>`, mengembalikan statistik pemain milik `sub` tersebut (skor, pencapaian, daftar save file).
- `GET /api/saves` — mengembalikan daftar berkas save game / replay (opsional terenkripsi dengan format **`.anf`** agar bisa dibuka atau diarsipkan di Brankas `.anf` VZ Desk!).

### Langkah 4 · Sambungkan `vzdesk` ke `vzgames` (Saat `games.vz.gay` Sudah Live)

1. Di `wrangler.toml` milik **VZ Desk**, tambahkan Service Binding:

```toml
[[services]]
binding = "VZGAMES_SERVICE"
service = "vzgames"
```

2. Di `cloudflare/worker-desk.ts`:
   - Tambahkan `VZGAMES_SERVICE?: Fetcher;` pada interface `Env`.
   - Tambahkan route proxy `/api/ecosystem/games` yang meneruskan `Authorization` header ke `env.VZGAMES_SERVICE.fetch(...)`.
3. Di UI VZ Desk (`src/components/BrandFooter.tsx`, `src/components/EcosystemSyncView.tsx`, dan `src/components/Sidebar.tsx`):
   - Aktifkan tautan `games.vz.gay` dan tab sinkronisasi VZ Games.
   - **Prinsip Penting**: Jangan pernah menaruh link atau status "404 / belum aktif" di UI publik sebelum layanan benar-benar live di produksi.

---

## Contoh B · Integrasi `myaccount.vz.gay` (Portal Akun Terpusat)

Saat ini `myaccount.vz.gay` belum dibuat, sehingga VZ Desk menggunakan **Panel Akun SSO lokal** (modal Akun di TopBar & Sidebar) yang langsung berkomunikasi dengan Auth0 (`accounts.vz.gay`) tanpa mengarahkan pengguna ke halaman 404.

Berikut blueprint saat Anda siap membangun `myaccount.vz.gay`:

### Arsitektur Target `myaccount.vz.gay`

```text
  Pengguna (*.vz.gay)
         │
         ▼
  ┌─────────────────────────┐     Auth0 Tenant galbay
  │   myaccount.vz.gay      │ ◄── accounts.vz.gay (OIDC)
  │   Worker: vzaccount     │
  └───────────┬─────────────┘
              │ D1: vzaccount_db (profile, avatar, preferences, 2FA/passkey status, active apps)
              │
     ┌────────┴─────────┬──────────────────┐
     ▼ (Service Binding)▼ (Service Binding)▼ (Service Binding)
  vzdesk             vzmail             vzgames
```

### Langkah 1 · Buat Worker `vzaccount` (`myaccount.vz.gay`)

Di repo baru `vzaccount`, buat `wrangler.toml` di bawah **Cloudflare Account ID yang sama**:

```toml
name = "vzaccount"
main = "worker/index.ts"
compatibility_date = "2025-03-01"
workers_dev = true

routes = [
  { pattern = "myaccount.vz.gay/*", zone_name = "vz.gay" }
]

[[d1_databases]]
binding = "ACCOUNT_DB"
database_name = "vzaccount_db"
database_id = "<id_baru_dari_wrangler_d1_create>"
```

Skema minimal tabel `profiles` di `vzaccount_db`:
- `auth0_sub TEXT PRIMARY KEY`
- `email TEXT NOT NULL`
- `display_name TEXT`
- `avatar_url TEXT`
- `preferred_language TEXT DEFAULT 'id'`
- `updated_at TEXT NOT NULL`

### Langkah 2 · Endpoint yang Disediakan `myaccount.vz.gay`

1. **UI Web (`https://myaccount.vz.gay/`)**:
   - Ubah nama tampilan, foto profil, preferensi bahasa.
   - Riwayat sesi & perangkat aktif.
   - Ekspor/hapus data akun sesuai kepatuhan **UU PDP RI**.
   - Tombol kembali ke layanan asal via query parameter aman yang ter-whitelist (`?returnTo=https://desk.vz.gay/`, hanya izinkan host `*.vz.gay` untuk mencegah Open Redirect!).
2. **Internal Service API (`MYACCOUNT_SERVICE`)**:
   - `GET /api/me` (memverifikasi `Authorization: Bearer <token>` via `accounts.vz.gay/userinfo`) → mengembalikan profil terpusat `{ sub, email, displayName, avatarUrl, preferredLanguage }`.

### Langkah 3 · Aktivasi Seamless di VZ Desk (Tanpa Rewrite Besar)

Ketika `myaccount.vz.gay` sudah live:

1. Tambahkan Service Binding di `wrangler.toml` VZ Desk:
   ```toml
   [[services]]
   binding = "MYACCOUNT_SERVICE"
   service = "vzaccount"
   ```
2. Tambahkan variabel opsional `VITE_ACCOUNT_PORTAL_URL = "https://myaccount.vz.gay"` saat build.
3. Di `Auth0Modal.tsx`, tampilkan tombol **"Kelola Profil di myaccount.vz.gay"** hanya jika `VITE_ACCOUNT_PORTAL_URL` terisi, dengan parameter `?returnTo=${encodeURIComponent(window.location.origin)}`.
4. Di `cloudflare/worker-desk.ts`, perkaya `GET /api/auth/me` dengan membaca profil terpusat dari `env.MYACCOUNT_SERVICE` (fallback ke klaim Auth0 `/userinfo` jika gagal).

---

## Ringkasan Keamanan Integrasi Lintas Layanan

1. **Whitelist Redirect URL**: Setiap portal (`myaccount.vz.gay`, `games.vz.gay`, `desk.vz.gay`) wajib memvalidasi `returnTo` hanya ke origin `https://*.vz.gay` (tolak domain eksternal).
2. **Isolasi Data per `sub`**: Semua query D1 lintas layanan wajib menggunakan `WHERE sub = ?` atau `WHERE owner_email = ?` dari hasil verifikasi server-side token Auth0 — jangan pernah percaya `sub`/`email` dari query string atau request body.
3. **Prinsip Minimum Privilege**: Worker konsumen (misalnya `vzdesk` membaca `vzfiles_db` atau `vzgames_db`) sebaiknya melakukan operasi baca saja; operasi tulis tetap diproses melalui Worker pemilik database via Service Binding.
4. **Enkripsi Portabel `.anf`**: Layanan baru (`games.vz.gay`, `files.vz.gay`, dll.) dapat mengadopsi format biner `.anf` (`src/utils/vaultCrypto.ts`) untuk arsip/backup terenkripsi klien sehingga kompatibel penuh di seluruh ekosistem `vz.gay`.
