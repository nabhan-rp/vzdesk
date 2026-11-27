# DAFTAR BUG, KERENTANAN, DAN PERTANYAAN LAYANAN VZ DESK (PENGUJIAN MANDIRI)

## BUG

### VZ DESK GLOBAL:

- Box judul file sangat kecil dan terpotong / kehimpit sama tombol2 di sampingnya (terutama kalau dibuka di desktop dengan monitor kecil) seperti iwayat file, ai, shorcuts, bahasa, mode malam, akun (tombol akun di hide saja kalau udah masuk mode editor)

## VZ DOCS:
- 
- CARI BUG/INVESTIGASI 

VZ Cite:
ketika dibuka https://cite.vz.gay masih error 522

## VZ MAIL SYNC:
- ga bisa/email tidak terkirim buka referensi https://github.com/nabhan-rp/vzmail 

## SECURTY

- audit dan pastikan file ga bisa dibuka oleh bukan pemiliknya

## IMPROVEMENTS:

GLOBAL
- Add a 'Page Numbering' toggle in the document settings (Page Layout tab) that dynamically renders 'Page X of Y' overlays in the editor's print-view layout.
- Implement a 'debounced-buffered' editor update strategy using a stable Ref-based cursor position tracker that prevents the 'text jump' bug during remote document synchronizations.
- Ketika klik print pdf berikan user opsi untuk sertakan judul file (beserta nomor halaman)di footer, header, atau tidak perlu, beberapa varian style penomoran halaman (termasuk vsible ketika print, download bentuk apapun)
- Pakai sub kategori saja seperti office online/google documents biar ga banyak tombol.
- Undo , Redo
- upload media bisa sampai 10MB per file mentah yang bisa diterima oleh action upload (kan nantinya juga dikompres) 
- opsi berbagi bisa add shorcuts dan copy to file manager/berkas pribadi + opsi berbagi tambahkan allow disallow untuk download, copy, create shorcuts dengan 2*3=6 matrix yang bisa dipilih check box nya mau khusus untuk ke 3 pragma sekaligus atau salah satunya saja (banyak algoritma if then else di sisi kode backend)
- full screen mode
- offine mode
- indiktor sync (auto save, terisimpan di lokal, synyed, offline editing dsb)
- zoom (only canvas, bedain sama zoom web bawaan browser)
- pemilih warna RGB, RGBA, CYMK, HEX, Drag and drop, color picker (bisa ambil warna dari apa saja di browser kemudian merubahnya menjadi kode warna)
- mode sembunyikan daftar panel pemilih 17 aplikasi di kanan (terutama ketika editor terbuka)
- Tambah template tiap aplikasi
- audit keamanan lagi setelah semua fitur baru ditambahkan
- improve seo termasuk bikin ico, ava, deskripsi situs (setiap masing-masing sub domai layanan termasuk yg baru, cite), termasuk kalau di share link baik link ugc seo (view, pub) maupun link privat, tetap nama file dan deskripsi tuh kelihatan misal kalau dikirim via wa/tele, seperti google workspace dan office online
- fitur recycle bin 14 hari (dan pastikan di db & r2 juga terhapus, bukan cuma di UI), konfirmasi sebelum setiap hapus file, konfirmasi dengan cara mengetik ketika hendak delete permanent all di recycle bin. referensi github.com/nabhan-rp/vzmail, github.com/nabhan-rp/vzmail
- Fitur bug report dari user (config backend samakan saja dengan db untuk abuse termasuk panel ownernya bersebelahan aja lapran abuse dan bug/bantuan lain)
- semua berkas, user bisa create folder, dan tampilkan tree juga, beserta detail ukuran, tanggal, kepemilikan
- add tab shared with me
- add fitur "shared bucket/ember bersama" = konsepnya seperti google shared drive buat kolaboratif, bisa add user email manual atau dari vz group

VZ DOCS:
- Jenis font (ba)
- Warna teks, latar
- Highligts
- Ukuran font + font custom yang bisa diupload
- rumus math lengkap dengan latex box
- vz cite bisa sisipan di mana saja, dalam bentuk latex box seperti operasi math
- symbols (semua ASCII, termasuk yang ga ada )
- tombol emoji & pemilih independen seperti WA, biar ga harus pilih emoji pakai keyboard (berguna untuk di desktop tanpa klik windows+.) dan shorchut pencarian menggunakan kode simbol seperti :) = emot senyum
- tambahkan lebih banyak preset nomor halaman, ukuran halaman, baik di editor maupun di print
- custom ukuran

VZ SHETS:
- Buat guide/panduan rumus
- warna dan jenis font

VZ PRESENTATION:
- Warna latar, font, dll (sama seperti docs)
- 

VZ Flowcarts:
- lebih banyak opsi bagan vertikal, horizontal, bisa bikin seperti mind map bagan organisasi kompleks, atau daftar seperti yang di desain konspirasi seperti great awakening roadmap banyak garis, kotak, lingkaran, dsb
- aspect ratio , cm/mm, bawaan dan custom
- 

VZ Forms:
- regex validation (preset & custom)
- lebih banyak jenis
- upload file form (dengan perlindungan abuse file besar dan inject kode)
- gambar di dalam form
- kustomisasi: background, warna (teks, background, highlihts, dll), tema form
- pilihan font & custom
- link isi form ga perlu pakai tulisan tautan berbagi di atas form.vz.gay

VZ Press:
- lebih banyak fitur lagi yang diadopsi dari ms. publisher
- bisa bikin semi web page

VZ Design:
- lebih banyak aspect ratio
- objek bisa impor dari draw, dsb
- ukuran piksel
- aspect ratio , cm/mm, bawaan dan custom
VZ Draw:
- jenis kuas: pena, pensil, ember, kuas lukis, partikel (seperti geografis, flora, fauna)

VZ Motion:
- bisa impor objek dari vz draw, design, craft, dsb
- 3d motion

VZ Cite:
- Lebih banyak opsi jenis sitasi

UNTUK BEBERPA APLIKASI:
- Fitur header dan footer
- 2 Opsi editor, editor MD dan clean editor seperti google docs, untuk mode pratinjau hanya akan muncul tombolnya/aktif fiturnya apabila menggunakan editor MD.
- opsi clean editor, sebagai default kertasnya kosong, tambahkan "# Berkas Baru VZ Docs
- underline , coret, double coret

Visual , diagram , desain:
- punya kemampuan cross seprti nambahin dari shets, desain, draw, dsb seluruh pragma kombinasi cross apps

VZ Design:
- Tambahkan lebih banyak template

VZ Craft:
- Bisa bikin objek bebas pakai titik dan garis yang bisa ditarik

VZ Math:
- kurang saintifik, belum ada kemampuan integral, vektor, derajat, radian, turunan, variabel, dll
- bisa hitung kimia dan fisika

VZ Ekonometrics:
- adopsi fitur dari: https://www.eviews.com/ yang lengkap + yang belum ada di sana
- ini alternatif buat mahasiswa ekonomi biar ga download software bajakan

VZ Metrika:
- Terhubung/sync dengan vz builder , vz business , vz go-blog (https://github.com/nabhan-rp/vzbuilder)
- Analisis/bikin statistik bisa pakai refernsi/impor dari vz shets

VZ Vault:
- add biometrics/passkeys (setelah user mengaktifkannya) referensi : github.com/nabhan-rp/chipervaultpro

Mulai menulis dokumen kolaboratif Anda di sini.

font custom disimpan di folder bersama pengguna dan bisa dipakai di semua layanan 17 apps vz

### TECH INFO

Update legal, sesuaikan yang terbaru yang ada di https://vz.gay/terms/* atau sc: github.com/nabhan-rp/vz.gay

## Poin Utama

- Kolaborasi real-time bersama tim dari browser
- Berbagi terbatas lewat email SSO atau publikasi terindeks di `view.vz.gay`
" ketika user pilih editor MD,(yg otomatis kalau pindah ke clean editor lagi, tulisan itu tidak terhapus, karena emang sudah terlanjur dibuat, tapi langsung dalam tampilan rendered)
- 

semua yang pakai nomor halaman, bisa pilih style

KATEGORI KOMUNIKASI & TIM
- file nya dienkripsi di server, tidak bisa dibaca oleh server/developer tanpa menggunakan passphrase seperti .anf, biarkan klo yg .anf itu buat yg enkripsi end to end

## PERTANYAAN:

VZ SHEETS

- itu untuk rumus tuh pakainya standar rumus excel, google docs, atau libre? kalau belum ada, tambahkan/masukkan SEMUA rumus dari ke 3 aplikasi itu ke ekosistem vz desk dengan user bisa pilih opsi mode pakai rumus ms.office/google/libre

GLOBAL:
- wah bagus udah ada batasan/cgrpups per user untuk max penyimpanan, tapi itu cuma 50 MB ya?

## NOTE // PROMPT
Bila ada fitur dan/atau bug di salah satu segmen aplikasi yang saya temui ternyata hadir juga di aplikasi lainnya, silahkan fix dan/atau improve juga, jangan kaku, kreasikan saja. Kemudian tanyakan/konformasi pada saya jika ada perubahan yang sifatnya krusial. Jika ditemukan bug dan vuln selain yang saya dapatkan juga beritahu + autofix ya!. Update changelog tentunya setelah perubahan ini.
