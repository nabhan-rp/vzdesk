# Dokumentasi Internal VZ Desk (Private Repo Only)

> **PERINGATAN KERAHASIAAN**: Seluruh berkas di dalam folder `/docs` ditujukan **khusus untuk pengembang & operator PT Galeri Langkah Bahagia Yuwana (`galbay`)** di repositori GitHub **private**.
> Folder `/docs` **tidak pernah di-bundle ke `./dist`** oleh Vite dan **tidak pernah dideploy** oleh Cloudflare Workers Static Assets (`[assets] directory = "./dist"`).

## Daftar Panduan

| No | Dokumen | Isi Utama |
| --- | --- | --- |
| **01** | [`01-arsitektur-internal-dan-arsip-deploy.md`](./01-arsitektur-internal-dan-arsip-deploy.md) | Arsip lengkap matriks binding Cloudflare (`DESK_DB`, `DESK_KV`, `DESK_R2`, `DESK_ROOMS`, `VZMAIL_SERVICE`, `LINKS_DB`, `FILES_DB`), perintah CLI Wrangler, daftar callback Auth0, serta log hal-hal internal yang telah dibersihkan dari UI publik. |
| **02** | [`02-integrasi-cross-worker-cloudflare.md`](./02-integrasi-cross-worker-cloudflare.md) | Penjelasan model **1 Login Cloudflare → Multi-Account (Workspace)**, aturan mutlak **Same Account ID** untuk Service Binding & shared D1/KV, panduan step-by-step menghubungkan `vzdesk` ↔ `vzmail` ↔ `vzfiles`, dan pola fallback HTTPS jika berbeda Account. |
| **03** | [`03-staging-workers-dev-ke-produksi.md`](./03-staging-workers-dev-ke-produksi.md) | Checklist langkah demi langkah dari uji staging di subdomain `*.workers.dev` (satu environment utama) hingga aktivasi 20 custom domain produksi (`desk.vz.gay`, 17 subdomain aplikasi, `view.vz.gay`, `pub.vz.gay`). |
| **04** | [`04-blueprint-layanan-baru-games-dan-myaccount.md`](./04-blueprint-layanan-baru-games-dan-myaccount.md) | Blueprint siap pakai untuk mengintegrasikan layanan masa depan yang belum dibangun — dengan contoh konkret **`games.vz.gay`** dan portal akun terpusat **`myaccount.vz.gay`**. |

## Verifikasi Isolasi Build Publik

Sebelum push atau deploy, pastikan folder `/docs` tidak pernah masuk ke bundle publik:

```bash
npm run build
ls -la dist/
# Pastikan TIDAK ada folder dist/docs dan TIDAK ada string binding internal di aset publik
grep -rnE "vzlinks-db|vzfiles_db|VZMAIL_SERVICE|DeskRoomDO|myaccount\.vz\.gay.*404" dist/ || echo "CLEAN: Zero internal leaks in dist/"
```
