# 03 · Checklist Deploy Staging (`workers.dev`) ke Produksi (`*.vz.gay`)

Dokumen ini memandu rilis VZ Desk dengan **satu environment utama** di `wrangler.toml`: uji coba penuh di subdomain `*.workers.dev` terlebih dahulu, lalu aktifkan domain produksi `*.vz.gay` tanpa duplikasi resource D1/KV/R2.

---

## Fase 1 · Verifikasi Akun Cloudflare & Provisioning Resource

Pastikan Wrangler aktif pada **Cloudflare Account ID** yang sama dengan `vzmail`, `vzlinks`, dan `vzfiles` (lihat [02-integrasi-cross-worker-cloudflare.md](./02-integrasi-cross-worker-cloudflare.md)).

### 1.1 Verifikasi Akun Aktif

```bash
npx wrangler whoami
```

Jika akun Anda memiliki beberapa workspace Cloudflare, set secara eksplisit sebelum provisioning:

```bash
export CLOUDFLARE_ACCOUNT_ID="<account_id_ekosistem_vz>"
```

### 1.2 Provision D1 Database (`vz_desk_db`) & Terapkan Skema

```bash
npx wrangler d1 create vz_desk_db
```

Salin `database_id` yang muncul, lalu tempel ke `wrangler.toml` pada blok `[[d1_databases]]` dengan `binding = "DESK_DB"`.

Terapkan skema produksi (`cloudflare/schema.sql`) ke remote D1:

```bash
npx wrangler d1 execute vz_desk_db --remote --file=cloudflare/schema.sql
```

### 1.3 Provision Workers KV (`DESK_KV`) & R2 Bucket (`vz-desk-assets`)

```bash
npx wrangler kv namespace create DESK_KV
npx wrangler r2 bucket create vz-desk-assets
```

Salin KV `id` yang dihasilkan ke `wrangler.toml` pada blok `[[kv_namespaces]]` dengan `binding = "DESK_KV"`.

### 1.4 Verifikasi Binding Existing Ekosistem `vz.gay`

Pastikan ID berikut di `wrangler.toml` cocok dengan dashboard Cloudflare Account Anda:

- `LINKS_DB` (`vzlinks-db` → `9b82b9f1-e78c-4194-a038-435892efacfe`)
- `LINKS_KV` (`9fb255e46c7b4501922aa6881c806493`)
- `FILES_DB` (`vzfiles_db` → `b7115ed0-e36a-46c8-aa27-0fb8f453ec54`)
- `VZMAIL_SERVICE` (`service = "vzmail"`)

> Jika salah satu resource belum berada di akun yang sama, komentari blok binding tersebut sementara di `wrangler.toml` — Worker `vzdesk` akan otomatis fallback tanpa error.

---

## Fase 2 · Konfigurasi Auth0 React SPA (`accounts.vz.gay`) & Secrets

VZ Desk memuat konfigurasi publik Auth0 SPA secara dinamis saat runtime dari endpoint `/api/auth/config` milik Worker `vzdesk` (dengan opsi override variabel build-time `VITE_AUTH0_*`), memakai **OIDC standar** (`openid profile email` tanpa custom `AUTH0_AUDIENCE`) dan custom domain **`accounts.vz.gay`**.

### 2.1 Variabel Publik Auth0 di `wrangler.toml`

`wrangler.toml` sudah memasang konfigurasi produksi berikut di `[vars]`:

```toml
AUTH0_DOMAIN = "accounts.vz.gay"
AUTH0_CLIENT_ID = "SD97tiMzc5D7oIrpVVWf6UN5xX0xjLBO"
AUTH0_AUDIENCE = ""
```

> Catatan: `AUTH0_CLIENT_ID` adalah identifier aplikasi **Single Page Application** (`Token Endpoint Auth Method = none`) yang memang bersifat publik secara desain OAuth2 PKCE (bukan secret).

### 2.2 Runtime Worker Secrets (Cloudflare)

Pasang secret server-side menggunakan Wrangler CLI (tidak pernah ditulis di `wrangler.toml` atau kode sumber):

```bash
npx wrangler secret put GEMINI_API_KEY
```

(Opsional, hanya jika memakai fallback HTTPS ke API internal atau endpoint webhook):
```bash
npx wrangler secret put ECOSYSTEM_INTERNAL_KEY
```

### 2.3 Checklist Pengaturan URL di Auth0 Dashboard (Wajib)

Di **Auth0 Dashboard → Applications → VZ Desk (Single Page Application / React) → Settings**, isi 3 kolom berikut **tanpa trailing slash** (`window.location.origin`):

- **Allowed Callback URLs**:
  ```text
  https://desk.vz.gay, https://*.vz.gay, https://vzdesk.nabhanrp.workers.dev, http://localhost:3000
  ```
- **Allowed Logout URLs**:
  ```text
  https://desk.vz.gay, https://*.vz.gay, https://vzdesk.nabhanrp.workers.dev, http://localhost:3000
  ```
- **Allowed Web Origins**:
  ```text
  https://desk.vz.gay, https://*.vz.gay, https://vzdesk.nabhanrp.workers.dev, http://localhost:3000
  ```

Jika Auth0 menolak pola wildcard `https://*.vz.gay` pada kolom tertentu, gunakan daftar eksplisit 20 subdomain berikut (dipisahkan koma):

```text
https://desk.vz.gay, https://view.vz.gay, https://pub.vz.gay, https://docs.vz.gay, https://sheets.vz.gay, https://presentations.vz.gay, https://forms.vz.gay, https://diary.vz.gay, https://press.vz.gay, https://flowcharts.vz.gay, https://draw.vz.gay, https://craft.vz.gay, https://design.vz.gay, https://motion.vz.gay, https://math.vz.gay, https://ekonometrics.vz.gay, https://metrics.vz.gay, https://chat.vz.gay, https://groups.vz.gay, https://contacts.vz.gay, https://vzdesk.nabhanrp.workers.dev, http://localhost:3000
```

---

## Fase 3 · Build, Audit Bundle & Deploy Produksi Langsung (`*.vz.gay/*`)

`wrangler.toml` menggunakan satu konfigurasi produksi langsung (`workers_dev = true` + 20 Zone Routes `*.vz.gay/*`).

### 3.1 Build & Audit Isi `./dist`

```bash
npm run build
ls -la dist/
grep -rnE "DESK_DB|DESK_R2|DESK_KV|DESK_ROOMS|VZMAIL_SERVICE|vzlinks-db|vzfiles_db|LINKS_KV|DeskRoomDO|myaccount\.vz\.gay.*404|nabhanraflipratama" dist/ || echo "CLEAN"
```

Pastikan output perintah `grep` adalah **`CLEAN`** dan tidak ada folder `docs/` di dalam `dist/`.

### 3.2 Deploy ke Cloudflare Workers

```bash
npx wrangler deploy
```

---

## Fase 4 · Checklist Pengujian Produksi (`desk.vz.gay` & `*.vz.gay`)

Lakukan pengujian end-to-end langsung di `https://desk.vz.gay` (dan `https://vzdesk.nabhanrp.workers.dev`):

- [ ] **Gerbang Wajib Auth0 SSO**: Saat belum masuk, membuka `https://desk.vz.gay` menampilkan gerbang **Masuk dengan Galbay SSO** & **Daftar Akun Baru** (tanpa form profil lokal).
- [ ] **Auth0 SSO Login & Logout**: Klik **Masuk dengan Galbay SSO**, login via `accounts.vz.gay`, pastikan kembali ke ruang kerja dengan profil & email terverifikasi, lalu uji **Keluar Sesi**.
- [ ] **Akses Publik Terjaga**: Buka `https://view.vz.gay/<slug>`, `/s/:token`, `/legal/terms`, dan `/changelog` tanpa login — harus tetap dapat dibaca publik.
- [ ] **Beranda & 17 Aplikasi**: Buat dokumen baru, edit, dan simpan (verifikasi tersimpan di D1 `vz_desk_db`).
- [ ] **Publikasi & 4-Tier ACL**:
  - Ubah visibilitas dokumen ke `Publik (Indeks SEO)`, verifikasi `GET /api/pub/:slug` dan rendering HTML SSR.
  - Uji tautan `Unlisted` (`/s/:token`) memiliki header `X-Robots-Tag: noindex, nofollow`.
  - Uji akses `Terbatas` (whitelist email) ditolak (`403`) untuk akun non-daftar.
- [ ] **Sinkronisasi Galbay SSO**:
  - Buka tab **VZ Links** → pastikan shortlink dari `LINKS_DB`/`LINKS_KV` muncul & bisa buat shortlink baru.
  - Buka tab **VZ Files** → pastikan berkas yang muncul **hanya milik Auth0 `sub` yang login**.
  - Buka tab **VZ Mail** → pastikan komunikasi via `VZMAIL_SERVICE` berhasil tanpa error CORS/500.
- [ ] **Brankas `.anf`**:
  - Buat kunci 12-kata + PIN lokal, enkripsi dokumen menjadi `.anf`, lalu dekripsi kembali.
  - Uji dekripsi file `.cvp` / `.enc` lama (jika ada) dan pastikan output selalu `.anf`.
- [ ] **Kolaborasi WebSocket (Durable Objects)**: Buka dokumen yang sama di 2 tab browser, pastikan kehadiran & perubahan sinkron via `/api/ws/:docId`.
- [ ] **Hardening Publik**:
  - Akses `/deploy`, `/cloudflare`, `/admin/deploy` → harus diam-diam redirect ke `/` tanpa menampilkan halaman internal.
  - Akses `/api/admin/deploy-stack` → harus tidak ada (404 / fallback).
  - Inspect Network & Source di DevTools → tidak ada nama binding internal (`DESK_DB`, `VZMAIL_SERVICE`, dsb.) di UI maupun respons API publik.

---

## Fase 5 · Verifikasi Zone Routes `*.vz.gay/*` & `vz-wildcard-proxy`

1. **Zone Routes di `wrangler.toml`**: Seluruh 20 **Zone Routes** (`desk.vz.gay/*`, 17 `<app>.vz.gay/*`, `view.vz.gay/*`, `pub.vz.gay/*`) aktif dengan `zone_name = "vz.gay"` (**tanpa** `custom_domain = true`).
2. **Kompatibilitas DNS Wildcard & `vz-wildcard-proxy`**:
   - Tidak perlu membuat 20 DNS record baru di zona `vz.gay` selama record wildcard `*` sudah proxied (awan oranye).
   - Route spesifik seperti `desk.vz.gay/*` dan `docs.vz.gay/*` otomatis diprioritaskan Cloudflare di atas catch-all `*.vz.gay/*` milik `vz-wildcard-proxy`.
   - Alias redirect lama di `vz-wildcard-proxy` (`doc.vz.gay → docs.vz.gay`, `form.vz.gay → forms.vz.gay`) otomatis meneruskan pengunjung langsung ke `vzdesk`.
3. **Smoke Test Domain Produksi**:
   - `https://desk.vz.gay/` → Workspace hub
   - `https://docs.vz.gay/`, `https://sheets.vz.gay/`, `https://craft.vz.gay/` → Subdomain app-scoped mode (dan `https://doc.vz.gay/` redirect ke `docs.vz.gay` via `vz-wildcard-proxy`)
   - `https://view.vz.gay/sitemap.xml` & `https://view.vz.gay/robots.txt` → SEO sitemap & canonical
   - `https://pub.vz.gay/<slug>` → Alias host dengan canonical tag menunjuk `https://view.vz.gay/<slug>`
