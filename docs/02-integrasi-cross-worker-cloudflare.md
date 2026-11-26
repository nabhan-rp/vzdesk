# 02. Panduan Step-by-Step Integrasi Cross-Worker Cloudflare (Ekosistem `vz.gay`)

Panduan ini menjelaskan secara tuntas cara kerja **Cloudflare Login vs Account/Workspace**, syarat keamanan integrasi lintas Worker (`vzdesk`, `vzmail`, `vzfiles`, dan layanan baru di masa depan), serta langkah teknis untuk menghubungkan seluruh layanan `vz.gay` dengan aman tanpa menggabungkan repositori.

---

## 1. Memahami Model Akun Cloudflare (Kenapa Sering Membingungkan?)

Di Cloudflare, ada **dua lapisan identitas** yang berbeda (mirip konsep **Akun Login vs Team/Workspace di Vercel**, namun Cloudflare mengizinkan satu email memiliki **banyak Account/Workspace** sekaligus):

```text
[ 1 User Profile / Email Login Cloudflare ]  <-- Email yang Anda pakai login di dash.cloudflare.com
       │
       ├──► Account / Workspace A (Account ID: <ACCOUNT_ID_VZ_GAY>)  <-- "Galbay / vz.gay Production"
       │       ├── Zone DNS: vz.gay (wildcard *), imy.li
       │       ├── Worker: vz-wildcard-proxy (catch-all *.vz.gay/* -> redirect alias & proxy Pages)
       │       ├── Worker: vzmail   (Zone Routes: mail.vz.gay/*, links.vz.gay/*)
       │       ├── Worker: vzgames  (Zone Routes: *.game.vz.gay/*, games.vz.gay/*)
       │       ├── Worker: vzdesk   (20 Zone Routes: desk.vz.gay/*, 17 <app>.vz.gay/*, view/pub.vz.gay/*)
       │       ├── Pages:  vzfiles (files.vz.gay), vzapp (app.vz.gay, play.vz.gay) via vz-wildcard-proxy
       │       ├── D1: vzlinks-db, vzfiles_db, vz_desk_db
       │       └── KV/R2: LINKS_KV, DESK_KV, vz-desk-assets (opsional non-brankas)
       │
       └──► Account / Workspace B (Account ID: 2222...bbbb)  <-- Contoh: Akun pribadi / eksperimen terpisah
               └── Worker lain (TIDAK bisa Service Binding langsung ke Account A!)
```

### Aturan Emas Cross-Worker Cloudflare

1. **Service Binding (`[[services]]`) & Shared D1/KV/R2 HANYA bekerja di dalam Cloudflare `Account ID` yang SAMA.**
   - Meskipun Account A dan Account B dimiliki oleh **email login yang sama**, Cloudflare memperlakukan keduanya sebagai *tenant* terisolasi penuh.
   - **Solusi terbaik untuk ekosistem `vz.gay`**: Pastikan seluruh Worker inti (`vzmail`, `vzfiles`, `vzdesk`, serta nanti `games` dan `myaccount`) dideploy di **SATU Cloudflare Account ID yang sama** (tempat domain `vz.gay` dan `imy.li` berada).
2. **Keamanan Service Binding di Satu Account**:
   - Panggilan `env.VZMAIL_SERVICE.fetch(...)` **tidak pernah keluar ke internet publik**; ia berjalan langsung di dalam *isolate* internal Cloudflare (latensi ~0 ms, tidak terkena Cloudflare WAF loop, dan tidak memerlukan URL publik).
   - Namun, tetap **terapkan verifikasi identitas pengguna** (`Authorization: Bearer <Auth0 access token>` yang diverifikasi via `accounts.vz.gay/userinfo`) saat meneruskan permintaan data privat milik user agar tidak terjadi kebocoran lintas pengguna.

---

## 2. Langkah Step-by-Step Verifikasi & Integrasi Cross-Worker

### Langkah 1 — Pastikan Wrangler Menunjuk ke Cloudflare Account ID yang Benar

Jalankan perintah berikut di terminal lokal Anda:

```bash
npx wrangler login
npx wrangler whoami
```

Output akan menampilkan tabel daftar **Account Name** dan **Account ID** yang terhubung ke email login Anda.
Catat **Account ID** milik workspace `vz.gay` (yang di dalamnya sudah ada `vzmail`, `vzlinks-db`, dan `vzfiles_db`).

Agar Wrangler tidak salah deploy ke Account lain (jika Anda punya lebih dari satu Account dalam 1 login), set variabel environment saat deploy atau simpan di `.env` lokal (**jangan** commit `CLOUDFLARE_ACCOUNT_ID` ke repo jika Anda tidak mau ID akun tercatat, atau simpan di GitHub Actions Secrets):

```bash
export CLOUDFLARE_ACCOUNT_ID="<ACCOUNT_ID_WORKSPACE_VZ_GAY>"
```

Verifikasi bahwa Worker & D1 lama memang terlihat di Account tersebut:

```bash
npx wrangler d1 list
npx wrangler kv namespace list
```

Pastikan `vzlinks-db`, `vzfiles_db`, dan namespace `LINKS_KV` muncul dalam daftar.

---

### Langkah 2 — Hubungkan `vzdesk` ke Worker `vzmail` via Service Binding

Di `wrangler.toml` milik `vzdesk`, tambahkan/pastikan blok berikut aktif:

```toml
[[services]]
binding = "VZMAIL_SERVICE"
service = "vzmail"
```

**Catatan penting**:
- Nilai `service = "vzmail"` harus **persis sama** dengan `name` di `wrangler.toml` repositori `vzmail`.
- Worker target (`vzmail`) **harus sudah terdeploy minimal sekali** di Account ID yang sama sebelum `vzdesk` dideploy dengan binding ini. Jika `vzmail` belum ada di Account tersebut (misal saat testing di Account baru), beri komentar `#` sementara pada blok `[[services]]` agar deploy `vzdesk` tidak gagal — kode `cloudflare/worker-desk.ts` sudah otomatis *fallback* dengan aman.

**Cara kerja pemanggilan di `cloudflare/worker-desk.ts`**:

```ts
// Memanggil worker vzmail langsung di jaringan internal Cloudflare (tanpa egress publik)
if (env.VZMAIL_SERVICE) {
  const forwardReq = new Request(`https://mail.vz.gay${targetPath}${url.search}`, {
    method: request.method,
    headers: request.headers, // Meneruskan Authorization: Bearer <Auth0 token>
    body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
  });
  return env.VZMAIL_SERVICE.fetch(forwardReq);
}
```

> **Kenapa URL di `new Request('https://mail.vz.gay/...')` tetap ditulis?**
> Pada Cloudflare Service Binding, hostname di dalam `new Request(...)` **tidak memicu DNS lookup keluar** — ia hanya dipakai agar `url.hostname` di dalam Worker penerima (`vzmail`) mengenali apakah permintaan ditujukan untuk `mail.vz.gay` atau `links.vz.gay`.

---

### Langkah 3 — Hubungkan D1 & KV Eksisting Secara Read-Safe (`vzlinks-db` & `vzfiles_db`)

Untuk membaca data lintas layanan tanpa menggabungkan repositori lama:

```toml
[[d1_databases]]
binding = "LINKS_DB"
database_name = "vzlinks-db"
database_id = "9b82b9f1-e78c-4194-a038-435892efacfe"

[[d1_databases]]
binding = "FILES_DB"
database_name = "vzfiles_db"
database_id = "b7115ed0-e36a-46c8-aa27-0fb8f453ec54"

[[kv_namespaces]]
binding = "LINKS_KV"
id = "9fb255e46c7b4501922aa6881c806493"
```

**Aturan Keamanan Akses Shared Database**:
1. **Prinsip Pemilik Skema (Single Writer)**:
   - `vzdesk` hanya menulis ke `DESK_DB`.
   - Untuk `FILES_DB` (`vzfiles_db`), `vzdesk` **hanya melakukan `SELECT` read-only** dan **wajib** menyertakan `WHERE sub = ?` menggunakan `user.sub` hasil verifikasi Auth0 Bearer token.
   - Untuk pembuatan shortlink baru (`links.vz.gay`), sebaiknya arahkan mutasi lewat `VZMAIL_SERVICE.fetch(...)` agar seluruh validasi dan cache `LINKS_KV` tetap dikelola oleh Worker pemiliknya (`vzmail`).
2. **Isolasi Staging (Jika Database Lama Belum Ada di Account Uji)**:
   - Jika Anda menguji staging di Account Cloudflare sementara yang berbeda, cukup beri komentar pada `LINKS_DB`, `FILES_DB`, `LINKS_KV`, dan `VZMAIL_SERVICE` di `wrangler.toml`. `worker-desk.ts` akan menangani ketiadaan binding secara *graceful* tanpa crash.

---

### Langkah 4 — Pola Cadangan Jika Suatu Saat Ada Layanan di Account Cloudflare Berbeda

Apabila suatu hari Anda sengaja menempatkan satu layanan (misal `games.vz.gay` atau proyek partner) di **Cloudflare Account ID berbeda**, Service Binding tidak dapat dipakai. Gunakan pola **Authenticated Cross-Account HTTPS**:

1. Buat secret bersama `INTERNAL_MESH_SECRET` (32+ byte acak) di kedua Worker lewat `npx wrangler secret put INTERNAL_MESH_SECRET`.
2. Worker pemanggil meneruskan:
   - `Authorization: Bearer <Auth0 User Token>` (identitas user asli), **dan**
   - `X-VZ-Service-Caller: vzdesk` + `X-VZ-Signature: HMAC-SHA256(timestamp + path, INTERNAL_MESH_SECRET)` + `X-VZ-Timestamp`.
3. Worker penerima memverifikasi tanda tangan HMAC (dengan jendela waktu ±60 detik untuk mencegah replay) **dan** tetap memverifikasi Auth0 token user untuk setiap data privat.

---

## 3. Matriks Pemilihan Metode Komunikasi Cross-Worker

| Skenario | Metode Direkomendasikan | Kelebihan |
| --- | --- | --- |
| Dua Worker di **Cloudflare Account ID sama** (`vzdesk` → `vzmail`) | **Service Binding (`[[services]]`)** | Latensi ~0 ms, tidak lewat internet publik, tidak kena WAF loop, gratis biaya subrequest internal. |
| Baca katalog/riwayat lintas layanan di **Account ID sama** (`vzdesk` → `vzfiles_db`) | **Shared D1 Read-Only + Filter `WHERE sub = ?`** | Sangat cepat, nol tambahan Worker hop; tetap jaga Single Writer agar skema tidak bentrok. |
| Layanan berada di **Cloudflare Account ID berbeda** atau server non-Cloudflare | **HTTPS + Auth0 Bearer + HMAC Header** | Aman melintasi batas jaringan dan batas Account Cloudflare. |
| Operasi asinkron (mis. kirim email notifikasi abuse / audit log) | **Cloudflare Queues** *(tahap lanjut)* | Memisahkan beban kerja berat dari respon HTTP utama. |
