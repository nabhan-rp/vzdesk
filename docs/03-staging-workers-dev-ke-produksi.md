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

## Fase 2 · Konfigurasi Secrets & Variables

### 2.1 Build-Time Client Variables (Vite)

Sebelum `npm run build`, siapkan variabel publik Auth0 (bukan secret) di `.env.production.local` (file ini di-ignore oleh git):

```env
VITE_AUTH0_DOMAIN=accounts.vz.gay
VITE_AUTH0_CLIENT_ID=<auth0_spa_client_id_vzdesk>
```

> Catatan: `VITE_AUTH0_CLIENT_ID` adalah identifier aplikasi SPA Auth0 yang bersifat publik secara desain OAuth2 PKCE (tidak pernah menyimpan client secret).

### 2.2 Runtime Worker Secrets (Cloudflare)

Pasang secret server-side menggunakan Wrangler CLI (tidak pernah ditulis di `wrangler.toml` atau kode sumber):

```bash
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put AUTH0_CLIENT_ID
```

(Opsional, hanya jika memakai fallback HTTPS ke API internal atau endpoint webhook):
```bash
npx wrangler secret put ECOSYSTEM_INTERNAL_KEY
```

---

## Fase 3 · Deploy Staging ke `*.workers.dev`

`wrangler.toml` sudah mengatur `workers_dev = true`. Untuk tahap staging pertama sebelum memasang domain `*.vz.gay`:

### 3.1 (Opsional) Nonaktifkan Sementara `routes = [...]` saat Staging Awal

Jika Anda ingin menguji khusus di `https://vzdesk.<subdomain-akun>.workers.dev` dulu sebelum mengaktifkan 20 Zone Routes `*.vz.gay/*`:
1. Komentari sementara blok `routes = [ ... ]` di `wrangler.toml` (pastikan `workers_dev = true` tetap aktif).
2. Jalankan build dan audit bundle terlebih dahulu:

```bash
npm run build
```

3. Audit isi `./dist` agar tidak ada file `/docs/` atau string internal yang ikut ter-bundle:

```bash
ls -la dist/
grep -rnE "DESK_DB|DESK_R2|DESK_KV|DESK_ROOMS|VZMAIL_SERVICE|vzlinks-db|vzfiles_db|LINKS_KV|DeskRoomDO|myaccount\.vz\.gay.*404|nabhanraflipratama" dist/ || echo "CLEAN"
```

Pastikan output perintah `grep` adalah **`CLEAN`** dan tidak ada folder `docs/` di dalam `dist/`.

4. Deploy ke `workers.dev`:

```bash
npx wrangler deploy
```

Wrangler akan menampilkan URL staging seperti:
`https://vzdesk.<subdomain-akun>.workers.dev`

### 3.2 Tambahkan URL Staging ke Auth0 Dashboard (Tenant `galbay`)

Di **Auth0 Dashboard → Applications → VZ Desk SPA → Settings**, tambahkan sementara URL `workers.dev` ke:

- **Allowed Callback URLs**: `https://vzdesk.<subdomain-akun>.workers.dev/`
- **Allowed Logout URLs**: `https://vzdesk.<subdomain-akun>.workers.dev/`
- **Allowed Web Origins**: `https://vzdesk.<subdomain-akun>.workers.dev`

---

## Fase 4 · Checklist Pengujian Staging (`workers.dev`)

Lakukan pengujian end-to-end di `https://vzdesk.<subdomain-akun>.workers.dev`:

- [ ] **Beranda & 17 Aplikasi**: Muat halaman utama, buka katalog 17 aplikasi, buat dokumen baru, edit, dan simpan (verifikasi `GET/POST/PUT /api/documents` tersimpan di D1 `vz_desk_db`).
- [ ] **Auth0 SSO Login**: Klik tombol **Masuk SSO**, login via `accounts.vz.gay`, pastikan profil & email muncul di modal Akun tanpa 404.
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

## Fase 5 · Cutover ke Produksi (`*.vz.gay/*` Zone Routes)

Setelah semua checklist staging lulus:

1. **Aktifkan `routes` di `wrangler.toml`**: Pastikan seluruh 20 **Zone Routes** (`desk.vz.gay/*`, 17 `<app>.vz.gay/*`, `view.vz.gay/*`, `pub.vz.gay/*`) aktif dengan `zone_name = "vz.gay"` (**tanpa** `custom_domain = true`).
2. **Kompatibilitas DNS Wildcard & `vz-wildcard-proxy`**:
   - Tidak perlu membuat 20 DNS record baru di zona `vz.gay` selama record wildcard `*` sudah proxied (awan oranye).
   - Route spesifik seperti `desk.vz.gay/*` dan `docs.vz.gay/*` otomatis diprioritaskan Cloudflare di atas catch-all `*.vz.gay/*` milik `vz-wildcard-proxy`.
   - Alias redirect lama di `vz-wildcard-proxy` (`doc.vz.gay → docs.vz.gay`, `form.vz.gay → forms.vz.gay`) otomatis meneruskan pengunjung langsung ke `vzdesk`.
3. **Verifikasi Auth0 Production URLs**:
   - **Allowed Callback URLs**: `https://desk.vz.gay/, https://*.vz.gay/`
   - **Allowed Logout URLs**: `https://desk.vz.gay/, https://*.vz.gay/`
   - **Allowed Web Origins**: `https://desk.vz.gay, https://*.vz.gay`
   - *(Opsional)* Hapus URL `*.workers.dev` dari Auth0 dan ubah `workers_dev = false` di `wrangler.toml` setelah domain produksi stabil agar publik tidak mengakses lewat URL `workers.dev`.
4. **Deploy Produksi**:

```bash
npm run build && npx wrangler deploy
```

5. **Smoke Test Domain Produksi**:
   - `https://desk.vz.gay/` → Workspace hub
   - `https://docs.vz.gay/`, `https://sheets.vz.gay/`, `https://craft.vz.gay/` → Subdomain app-scoped mode (dan `https://doc.vz.gay/` redirect ke `docs.vz.gay` via `vz-wildcard-proxy`)
   - `https://view.vz.gay/sitemap.xml` & `https://view.vz.gay/robots.txt` → SEO sitemap & canonical
   - `https://pub.vz.gay/<slug>` → Alias host dengan canonical tag menunjuk `https://view.vz.gay/<slug>`
