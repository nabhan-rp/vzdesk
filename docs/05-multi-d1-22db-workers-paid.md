# Arsitektur Multi-D1 Modular (22 Database · 220 GB) & Cloudflare Workers Paid (`vzdesk`)

VZ Desk kini berjalan dengan **22 database Cloudflare D1 modular** dalam satu Worker (`vzdesk`) pada paket **Cloudflare Workers Paid** (`cpu_ms = 30000`), lengkap dengan **In-Worker Auto-DDL** sehingga Anda **tidak perlu menjalankan migrasi SQL manual** via `npx wrangler d1 execute` maupun lewat GUI Web Cloudflare Dashboard.

## 1. Daftar 22 Database D1 Modular (`22 × 10 GB = 220 GB`)

| # | Binding Worker | Nama Database D1 | Subdomain / Peran |
|---:|---|---|---|
| 1 | `DESK_DB` | `vz_desk_db` | **Master DB** (`desk.vz.gay`) — config global, `db_shards`, moderasi/ban, blokir pengguna, dan *read-fallback* data lama |
| 2 | `DB_DOCS` | `vz_docs_db` | `docs.vz.gay` (VZ Docs) |
| 3 | `DB_SHEETS` | `vz_sheets_db` | `sheets.vz.gay` (VZ Sheets) |
| 4 | `DB_PRESENTATIONS` | `vz_presentations_db` | `presentations.vz.gay` (VZ Presentations) |
| 5 | `DB_FORMS` | `vz_forms_db` | `forms.vz.gay` (VZ Forms + `form_responses` + `user_form_preferences`) |
| 6 | `DB_DIARY` | `vz_diary_db` | `diary.vz.gay` (VZ Diary) |
| 7 | `DB_PRESS` | `vz_press_db` | `press.vz.gay` (VZ Press) |
| 8 | `DB_FLOWCHARTS` | `vz_flowcharts_db` | `flowcharts.vz.gay` (VZ Flowcharts) |
| 9 | `DB_DRAW` | `vz_draw_db` | `draw.vz.gay` (VZ Draw) |
| 10 | `DB_CRAFT` | `vz_craft_db` | `craft.vz.gay` (VZ Craft 3D) |
| 11 | `DB_DESIGN` | `vz_design_db` | `design.vz.gay` (VZ Design) |
| 12 | `DB_MOTION` | `vz_motion_db` | `motion.vz.gay` (VZ Motion) |
| 13 | `DB_MATH` | `vz_math_db` | `math.vz.gay` (VZ Math) |
| 14 | `DB_EKONOMETRICS` | `vz_ekonometrics_db` | `ekonometrics.vz.gay` (VZ Ekonometrics) |
| 15 | `DB_METRICS` | `vz_metrics_db` | `metrics.vz.gay` (VZ Metrics) |
| 16 | `DB_CHAT` | `vz_chat_db` | `chat.vz.gay` (VZ Chat + `chat_message_events`) |
| 17 | `DB_GROUPS` | `vz_groups_db` | `groups.vz.gay` (VZ Groups) |
| 18 | `DB_CONTACTS` | `vz_contacts_db` | `contacts.vz.gay` (VZ Contacts) |
| 19 | `DB_CITE` | `vz_cite_db` | `cite.vz.gay` (VZ Cite — pustaka referensi & sitasi) |
| 20 | `DB_PUB` | `vz_pub_db` | `view.vz.gay` & `pub.vz.gay` (Indeks publikasi UGC SEO & komentar publik) |
| 21 | `DB_ANF` | `vz_anf_db` | `anf.vz.gay` (Brankas internal `.anf` cloud backups + CoW revision deltas + audit logs) |
| 22 | `DB_DATA` | `vz_data_db` | `data.vz.gay` (Metadata objek R2 `/assets` & `/fonts` + `shared_buckets`) |

*(Selain ke-22 DB di atas, binding ekosistem `LINKS_DB` (`vzlinks-db`) dan `FILES_DB` (`vzfiles_db`) tetap utuh.)*

## 2. Cara Kerja Zero-CLI Auto-DDL & Auto-Fallback

1. **Penulisan Otomatis ke DB Per Layanan**: Saat pengguna lama maupun baru membuat atau menyimpan berkas baru (misal VZ Sheets), Worker langsung menulis ke `DB_SHEETS` (`vz_sheets_db`).
2. **Zero-CLI Auto-DDL**: Pada akses pertama tiap isolate Worker terhadap suatu binding D1, modul `cloudflare/d1/autoMigrator.ts` otomatis menjalankan `CREATE TABLE IF NOT EXISTS` dan `CREATE INDEX IF NOT EXISTS` yang sesuai. Tidak perlu migrasi manual!
3. **Read-Fallback Transparan ke Master DB (`DESK_DB`)**: Saat membaca dokumen, Worker memeriksa DB khusus layanan terlebih dahulu lalu menggabungkan data pra-migrasi yang masih ada di `DESK_DB` tanpa duplikasi (versi di DB per-layanan selalu menang saat ada pembaruan).

## 3. Membuat 21 Database D1 Baru di Cloudflare (APAC)

Jalankan sekali saja di terminal (atau buat lewat Dashboard Cloudflare D1 lalu salin `database_id`-nya ke `wrangler.toml`):

```bash
for db in \
  vz_docs_db vz_sheets_db vz_presentations_db vz_forms_db vz_diary_db vz_press_db \
  vz_flowcharts_db vz_draw_db vz_craft_db vz_design_db vz_motion_db \
  vz_math_db vz_ekonometrics_db vz_metrics_db vz_chat_db vz_groups_db vz_contacts_db \
  vz_cite_db vz_pub_db vz_anf_db vz_data_db; do
  npx wrangler d1 create "$db" --location=apac
done
```

Setelah menerima `database_id` masing-masing, cukup buka komentar blok `[[d1_databases]]` terkait di `wrangler.toml`, tempel `database_id`, lalu jalankan `npx wrangler deploy`. Tabel di ke-21 database baru akan tercipta otomatis oleh Worker begitu endpoint pertama diakses.
