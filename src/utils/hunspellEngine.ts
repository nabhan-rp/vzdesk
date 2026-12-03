/**
 * Hunspell 12-Language Spell Check & Text Case Transformation Engine for VZ Docs
 * Powered by `nspell` (Hunspell .aff + .dic compatible) and modeled on:
 * - https://github.com/wooorm/dictionaries
 * - https://github.com/LibreOffice/dictionaries (including hunspell-id / id_ID.aff & id_ID.dic)
 *
 * Supports:
 * 1. 12 Built-in Languages: ID (Indonesia), EN (English), JA (日本語), ES (Español),
 *    FR (Français), DE (Deutsch), ZH (中文), KO (한국어), AR (العربية),
 *    JV (Basa Jawa), SU (Basa Sunda), HI (हिन्दी).
 * 2. Offline-first embedded .aff (PFX/SFX/REP/TRY affix morphology rules) + .dic base stems.
 * 3. Optional online dictionary enrichment from wooorm/dictionaries & LibreOffice/dictionaries CDN.
 * 4. Custom .dic + .aff or LibreOffice .oxt (ZIP extension) upload & persistent user personal dictionary.
 * 5. Text Case Transformation (Kapitalisasi): lowercase, UPPERCASE, Title Case, tOGGLE cASE, Sentence case.
 */
import nspell, { type NSpellInstance } from 'nspell';
import JSZip from 'jszip';
import type { DocSpellCheckLang } from '../types/desk';

export interface SpellCheckLanguageMeta {
  code: DocSpellCheckLang;
  label: string;
  labelId: string;
  nativeLabel: string;
  nativeName: string;
  hunspellLocale: string;
  wooormPkg?: string;
  libreOfficePath?: string;
}

const RAW_SPELLCHECK_LANGUAGES: Omit<SpellCheckLanguageMeta, 'labelId' | 'nativeName'>[] = [
  {
    code: 'id',
    label: 'Bahasa Indonesia',
    nativeLabel: 'Bahasa Indonesia (id_ID)',
    hunspellLocale: 'id_ID',
    wooormPkg: 'dictionary-id',
    libreOfficePath: 'id/id_ID',
  },
  {
    code: 'en',
    label: 'English',
    nativeLabel: 'English (en_US)',
    hunspellLocale: 'en_US',
    wooormPkg: 'dictionary-en',
    libreOfficePath: 'en/en_US',
  },
  {
    code: 'jv',
    label: 'Basa Jawa',
    nativeLabel: 'Basa Jawa (jv_ID)',
    hunspellLocale: 'jv_ID',
  },
  {
    code: 'su',
    label: 'Basa Sunda',
    nativeLabel: 'Basa Sunda (su_ID)',
    hunspellLocale: 'su_ID',
  },
  {
    code: 'ja',
    label: 'Japanese',
    nativeLabel: '日本語 (ja_JP)',
    hunspellLocale: 'ja_JP',
  },
  {
    code: 'es',
    label: 'Spanish',
    nativeLabel: 'Español (es_ES)',
    hunspellLocale: 'es_ES',
    wooormPkg: 'dictionary-es',
    libreOfficePath: 'es/es_ES',
  },
  {
    code: 'fr',
    label: 'French',
    nativeLabel: 'Français (fr_FR)',
    hunspellLocale: 'fr_FR',
    wooormPkg: 'dictionary-fr',
    libreOfficePath: 'fr_FR/fr',
  },
  {
    code: 'de',
    label: 'German',
    nativeLabel: 'Deutsch (de_DE)',
    hunspellLocale: 'de_DE',
    wooormPkg: 'dictionary-de',
    libreOfficePath: 'de/de_DE_frami',
  },
  {
    code: 'zh',
    label: 'Chinese',
    nativeLabel: '中文 (zh_CN)',
    hunspellLocale: 'zh_CN',
  },
  {
    code: 'ko',
    label: 'Korean',
    nativeLabel: '한국어 (ko_KR)',
    hunspellLocale: 'ko_KR',
    wooormPkg: 'dictionary-ko',
  },
  {
    code: 'ar',
    label: 'Arabic',
    nativeLabel: 'العربية (ar_SA)',
    hunspellLocale: 'ar_SA',
    libreOfficePath: 'ar/ar',
  },
  {
    code: 'hi',
    label: 'Hindi',
    nativeLabel: 'हिन्दी (hi_IN)',
    hunspellLocale: 'hi_IN',
    libreOfficePath: 'hi_IN/hi_IN',
  },
];

export const SPELLCHECK_LANGUAGES: SpellCheckLanguageMeta[] = RAW_SPELLCHECK_LANGUAGES.map((item) => ({
  ...item,
  labelId: item.label,
  nativeName: item.nativeLabel,
}));

export const HUNSPELL_12_LANGUAGES = SPELLCHECK_LANGUAGES;
export const SUPPORTED_SPELLCHECK_LANGUAGES = SPELLCHECK_LANGUAGES;

// ============================================================================
// Embedded Hunspell .aff + .dic Definitions (Offline Instant Engine)
// ============================================================================

const ID_AFF = `SET UTF-8
TRY aiueonrtlsmpkbgdhcyjvwfzxqAIUEONRTLSMPKBGDHCYJVWFZXQ-
REP 8
REP f p
REP p f
REP v f
REP sy s
REP kh k
REP dj j
REP tj c
REP oe u

PFX M Y 6
PFX M 0 me [^bpdtksc]
PFX M 0 mem [bfv]
PFX M p mem p
PFX M 0 men [cdjtz]
PFX M t men t
PFX M 0 meng [aeioughk]

PFX N Y 2
PFX N k meng k
PFX N s meny s

PFX B Y 2
PFX B 0 ber [^r]
PFX B 0 be r

PFX D Y 3
PFX D 0 di .
PFX D 0 ter .
PFX D 0 se .

PFX P Y 6
PFX P 0 pe [^bpdtksc]
PFX P 0 pem [bfv]
PFX P p pem p
PFX P 0 pen [cdjtz]
PFX P t pen t
PFX P 0 peng [aeioughk]

PFX K Y 1
PFX K 0 ke .

SFX A Y 8
SFX A 0 kan .
SFX A 0 an .
SFX A 0 i .
SFX A 0 nya .
SFX A 0 lah .
SFX A 0 kah .
SFX A 0 ku .
SFX A 0 mu .
`;

const ID_WORDS: string[] = [
  'ada/AD', 'adalah', 'adapun', 'administrasi/A', 'agama/A', 'agar', 'agenda/A', 'agustus',
  'ahli/A', 'air/A', 'ajar/MBDPA', 'aju/MBDPA', 'akademik/A', 'akan', 'akhir/BDA', 'akses/MBDA',
  'aksi/A', 'aktif/A', 'aktivitas/A', 'aku/MBDA', 'akun/A', 'akurat/A', 'alamat/DA', 'alam/BDA',
  'alas/BDA', 'alat/A', 'alir/MBDA', 'alokasi/DA', 'ambil/MBDPA', 'aman/BDA', 'amanat/A',
  'analisis/A', 'analisa/A', 'anak/A', 'anda', 'anggaran/A', 'anggota/BDA', 'angka/A', 'angkat/MBDPA',
  'antar/MBDA', 'antara/A', 'antusias', 'apa/A', 'apabila', 'apakah', 'aplikasi/DA', 'april',
  'arah/MBDA', 'arsip/MBDA', 'arsitektur/A', 'arti/BDA', 'artikel/A', 'asal/BDA', 'asli/A',
  'aspek/A', 'aset/A', 'asisten/A', 'asumsi/A', 'atas/BDA', 'atau', 'atur/MBDPA', 'aula',
  'awal/BDA', 'awas/MBDPA', 'ayah/A', 'ayo',
  'baca/MBDPA', 'badan/A', 'bagaimana/A', 'bagi/MBDPA', 'bagian/A', 'bagus/A', 'bahan/A',
  'bahas/MBDPA', 'bahasa/BDA', 'bahwa', 'baik/BDA', 'bakti/BDA', 'balas/MBDPA', 'balik/MBDA',
  'bandung', 'bangsa/BDA', 'bangun/MBDPA', 'bantu/MBDPA', 'bantuan/A', 'banyak/BDA', 'bapak/A',
  'barang/A', 'barat', 'baru/BDA', 'basis/BDA', 'batas/MBDPA', 'bawa/MBDPA', 'bawah/BDA',
  'bayar/MBDPA', 'bebas/MBDA', 'beberapa', 'beda/MBDA', 'begini', 'begitu', 'belajar',
  'belakang/BDA', 'beli/MBDPA', 'belum', 'benar/MBDA', 'bencana/A', 'bentuk/MBDPA', 'berada',
  'berangkat/A', 'berapa', 'berarti', 'berat/A', 'berbagai', 'berbeda', 'beri/MBDPA', 'berikut/A',
  'berita/BDA', 'berjalan', 'berkas/A', 'berkembang', 'berlangsung', 'berlaku', 'bersama/A',
  'bersih/MBDA', 'besar/BDA', 'beserta', 'besok', 'biaya/BDA', 'bicara/MBDA', 'bidang/A',
  'bijak/BDA', 'bila', 'bimbing/MBDPA', 'bina/MBDPA', 'bisa/A', 'bisnis/BDA', 'blokir/MBDA',
  'boleh/MBDA', 'buat/MBDPA', 'buka/MBDPA', 'bukan/A', 'bukti/MBDA', 'buku/A', 'bulan/A',
  'bumi/A', 'butuh/MBDA',
  'cabang/BDA', 'cetak/MBDPA', 'capai/MBDPA', 'cara/A', 'cari/MBDPA', 'catat/MBDPA', 'catatan/A',
  'cepat/BDA', 'cerita/MBDA', 'cibiru', 'cinta/MBDA', 'cipta/MBDPA', 'ciri/BDA', 'cita/BDA',
  'coba/MBDPA', 'cocok/MBDA', 'contoh/BDA', 'cukup/MBDA',
  'daerah/A', 'daftar/MBDPA', 'dalam/BDA', 'dampak/BDA', 'dan', 'dana/BDA', 'dapat/MBDPA',
  'dari', 'daripada', 'dasar/MBDA', 'data/MBDA', 'datang/MBDA', 'daya/BDA', 'dekan/A',
  'dekat/MBDA', 'delapan', 'demi', 'demikian/A', 'dengan', 'dengar/MBDPA', 'depan/BDA',
  'departemen/A', 'desa/A', 'desain/MBDA', 'desember', 'detail/A', 'dewan/A', 'dewasa/A',
  'di', 'dia', 'dialog/BDA', 'diam/MBDA', 'didik/MBDPA', 'digital/A', 'dinas/BDA', 'diri/MBDA',
  'direktur/A', 'diskusi/MBDA', 'distribusi/DA', 'divisi/A', 'djati', 'dokter/A', 'dokumen/A',
  'dokumentasi/DA', 'dorong/MBDPA', 'dosen/A', 'dua/K', 'dukung/MBDPA', 'dukungan/A', 'dulu/A',
  'dunia/A',
  'edisi/A', 'editor/A', 'efektif/A', 'efisien/A', 'ekonomi/A', 'ekonometrika/A', 'ekosistem/A',
  'ekspor/MBDA', 'elektronik/A', 'elemen/A', 'email/A', 'empat/K', 'enam/K', 'enkripsi/DA',
  'era/A', 'evaluasi/MBDA',
  'faktor/A', 'fakultas/A', 'fasilitas/DA', 'februari', 'file/A', 'fisika/A', 'fitur/A',
  'fokus/MBDA', 'font/A', 'format/MBDA', 'formulir/A', 'forum/A', 'foto/BDA', 'fungsi/BDA',
  'gabung/MBDPA', 'gagal/MBDA', 'gagas/MBDPA', 'gagasan/A', 'gaji/BDA', 'galeri/A',
  'gambar/MBDPA', 'ganti/MBDPA', 'garis/MBDA', 'gaya/BDA', 'gedung/A', 'gelar/MBDA',
  'generasi/A', 'gerak/MBDPA', 'gerakan/A', 'global/A', 'grafik/A', 'gratis', 'grup/A',
  'gugus/A', 'guna/MBDPA', 'gunung', 'guru/A',
  'habis/MBDA', 'hadir/MBDA', 'hadirin', 'hak/BDA', 'hal/A', 'halaman/A', 'hampir/A',
  'hanya', 'hapus/MBDPA', 'harap/MBDPA', 'harapan/A', 'harga/MBDA', 'hari/BDA', 'harian/A',
  'harta/A', 'hasil/MBDA', 'hati/BDA', 'header/A', 'hemat/MBDA', 'hendak/MBDA', 'henti/MBDA',
  'hidup/MBDA', 'hijau/A', 'hilang/MBDA', 'himpun/MBDPA', 'himpunan/A', 'hingga', 'hitung/MBDPA',
  'hormat/MBDA', 'hubung/MBDPA', 'hubungan/A', 'hukum/MBDA', 'huruf/A',
  'ia', 'ibu/A', 'ide/A', 'identitas/A', 'ikut/MBDA', 'ilmu/BDA', 'ilmiah/A', 'implementasi/DA',
  'impor/MBDA', 'indah/BDA', 'indeks/DA', 'individu/A', 'indonesia', 'industri/A', 'informasi/DA',
  'ingat/MBDPA', 'ingin/MBDA', 'ini/A', 'inisiatif/A', 'inovasi/A', 'instansi/A', 'institut/A',
  'instruksi/DA', 'integrasi/DA', 'interaksi/BDA', 'interaktif/A', 'internal/A', 'internet/A',
  'inti/A', 'inventaris/A', 'investasi/DA', 'isi/MBDPA', 'islam/A', 'istilah/A', 'isu/A',
  'itu/A', 'izin/MBDA',
  'jadi/MBDA', 'jadwal/MBDA', 'jaga/MBDPA', 'jalan/MBDA', 'jalur/A', 'jam/A', 'jamin/MBDPA',
  'jangan/A', 'jangka/A', 'januari', 'jarak/BDA', 'jaringan/A', 'jasa/A', 'jatuh/MBDA',
  'jauh/BDA', 'jawa', 'jawab/MBDPA', 'jawaban/A', 'jelas/MBDA', 'jembatan/A', 'jendela/A',
  'jenis/BDA', 'jika', 'jiwa/A', 'judul/BDA', 'juga', 'jujur/A', 'juli', 'jumat', 'jumlah/BDA',
  'juni', 'jurnal/A', 'jurusan/A', 'juta/A',
  'kabar/BDA', 'kabupaten/A', 'kadang', 'kader/A', 'kaidah/A', 'kaji/MBDPA', 'kajian/A',
  'kakak/A', 'kalau', 'kali/BDA', 'kalimat/A', 'kalkulasi/A', 'kami', 'kamis', 'kampus/A',
  'kamu', 'kamus/A', 'kanan/A', 'kantor/BDA', 'kanvas/A', 'kapasitas/A', 'kapan', 'karena/A',
  'karya/BDA', 'karyawan/A', 'kasih/MBDPA', 'kasus/A', 'kata/MBDA', 'kategori/DA', 'kawan/BDA',
  'kawasan/A', 'kaya/BDA', 'ke', 'keadaan/A', 'keamanan/A', 'kebutuhan/A', 'kebijakan/A',
  'kecil/BDA', 'kecuali', 'kedua/A', 'kegiatan/A', 'kehadiran/A', 'kehidupan/A', 'keputusan/A',
  'kerja/MBDPA', 'kerjasama/A', 'kertas/A', 'kesempatan/A', 'kesehatan/A', 'kesimpulan/A',
  'ketiga/A', 'ketika', 'ketua/BDA', 'keuangan/A', 'khusus/A', 'kini', 'kira/MBDA', 'kiri/A',
  'kirim/MBDPA', 'kita', 'klasifikasi/DA', 'klik/MBDA', 'klien/A', 'kode/BDA', 'kolaborasi/BDA',
  'kolaboratif/A', 'koleksi/A', 'kolom/BDA', 'komentar/BDA', 'komisi/A', 'komite/A', 'komitmen/A',
  'komponen/A', 'komprehensif/A', 'komputer/A', 'komunikasi/BDA', 'komunitas/A', 'kondisi/A',
  'konferensi/A', 'konfigurasi/DA', 'konfirmasi/DA', 'konsep/A', 'konsisten/A', 'konsultasi/DA',
  'kontak/BDA', 'konten/A', 'konteks/A', 'kontribusi/BDA', 'kontrol/MBDA', 'koordinasi/BDA',
  'kop/A', 'koperasi/A', 'koran/A', 'koreksi/MBDA', 'kosong/MBDA', 'kota/A', 'kotak/BDA',
  'kreatif/A', 'kriteria/A', 'kritis/A', 'kualitas/A', 'kuantitatif/A', 'kuat/MBDA', 'kuliah/BDA',
  'kumpul/MBDPA', 'kumpulan/A', 'kunci/MBDA', 'kunjung/MBDPA', 'kunjungan/A', 'kurang/MBDA',
  'kurikulum/A', 'kursus/A', 'kustom/A',
  'label/BDA', 'laboratorium/A', 'lagi', 'lahir/MBDA', 'lain/BDA', 'laku/MBDPA', 'lakukan',
  'lalu/MBDA', 'lama/BDA', 'lampir/MBDA', 'lampiran/A', 'lancar/MBDA', 'landas/BDA', 'langkah/BDA',
  'langsung/MBDA', 'lanjut/MBDA', 'lantai/A', 'lapang/BDA', 'lapangan/A', 'lapor/MBDPA',
  'laporan/A', 'larang/MBDPA', 'latar/BDA', 'latih/MBDPA', 'latihan/A', 'layak/BDA', 'layan/MBDPA',
  'layanan/A', 'layar/A', 'lebih/MBDA', 'lebar/MBDA', 'lembaga/A', 'lembar/A', 'lengkap/MBDA',
  'lepas/MBDA', 'letak/MBDA', 'lewat/MBDA', 'lihat/MBDPA', 'lima/K', 'lingkung/BDA', 'lingkungan/A',
  'link/A', 'lintas/MBDA', 'liput/MBDPA', 'listrik/A', 'logika/A', 'lokal/A', 'lokasi/A',
  'lowong/A', 'luar/BDA', 'luas/MBDA', 'lulus/MBDA', 'lurus/MBDA',
  'maaf/MBDA', 'macam/BDA', 'mahasiswa/A', 'main/MBDPA', 'majalah/A', 'maju/MBDA', 'maka/A',
  'makan/MBDPA', 'makalah/A', 'makna/BDA', 'maksimal/A', 'maksud/BDA', 'malam/BDA', 'mampu/A',
  'mana/A', 'manajemen/A', 'manajer/A', 'mandiri/A', 'manfaat/MBDA', 'manusia/A', 'maret',
  'margin/A', 'mari', 'masa/A', 'masalah/BDA', 'masih', 'masing', 'masjid/A', 'masuk/MBDA',
  'masukan/A', 'masyarakat/A', 'mata/A', 'matematika/A', 'materi/A', 'matriks/A', 'mau/A',
  'maupun', 'media/A', 'mei', 'mekanisme/A', 'melalui', 'melainkan', 'melakukan', 'melihat',
  'memang', 'membantu', 'memberi', 'memberikan', 'membuat', 'memiliki', 'meminta', 'memohon',
  'memungkinkan', 'menambah', 'menampilkan', 'menarik', 'mencapai', 'mencari', 'mencoba',
  'mendapat', 'mendapatkan', 'mendukung', 'menemukan', 'menerima', 'menentukan', 'mengadakan',
  'mengajar', 'mengajak', 'mengakses', 'mengalami', 'mengambil', 'mengatur', 'mengembangkan',
  'mengenai', 'mengetahui', 'menggunakan', 'menghadapi', 'menghasilkan', 'mengikuti', 'mengirim',
  'mengisi', 'mengubah', 'mengucapkan', 'mengundang', 'meningkatkan', 'menjadi', 'menjaga',
  'menjalankan', 'menjawab', 'menjelaskan', 'menulis', 'menunjukkan', 'menurut', 'menyampaikan',
  'menyediakan', 'menyelesaikan', 'menyimpan', 'menyusun', 'merah/A', 'mereka', 'merupakan',
  'mesin/A', 'meskipun', 'metode/A', 'metodologi/A', 'metrik/A', 'milik/MBDPA', 'minggu/BDA',
  'minta/MBDPA', 'minum/MBDPA', 'miring/MBDA', 'misal/A', 'misi/A', 'mitra/BDA', 'mobil/A',
  'modal/BDA', 'mode/A', 'model/BDA', 'moderasi/DA', 'modern/A', 'modul/A', 'mohon/MBDPA',
  'momen/A', 'monitoring/A', 'motivasi/DA', 'muat/MBDPA', 'muda/A', 'mudah/MBDA', 'mulai/MBDA',
  'muncul/MBDA', 'mungkin/MBDA', 'murni/A', 'musyawarah/BDA', 'mutu/BDA',
  'naik/MBDA', 'nama/BDA', 'namun', 'nanti/MBDA', 'narasumber/A', 'nasional/A', 'naskah/A',
  'nasution', 'navigasi/A', 'negara/BDA', 'negeri/A', 'nilai/MBDPA', 'nomor/BDA', 'normal/A',
  'norma/A', 'notifikasi/A', 'november', 'nyata/MBDA',
  'objek/A', 'objektif/A', 'offline', 'oktober', 'olah/MBDPA', 'olahraga/A', 'oleh', 'online',
  'operasi/BDA', 'operasional/A', 'optimal/A', 'opsi/A', 'orang/A', 'organisasi/BDA', 'orientasi/DA',
  'otomatis/A', 'otoritas/A',
  'pada/A', 'padat/MBDA', 'pagi/A', 'paham/MBDPA', 'pakai/MBDPA', 'paket/BDA', 'paling',
  'pameran/A', 'pandang/MBDPA', 'pandangan/A', 'pandu/MBDPA', 'panduan/A', 'panel/A', 'panitia/A',
  'panjang/MBDA', 'panggil/MBDPA', 'papan/A', 'para', 'paragraf/A', 'parameter/A', 'partisipasi/BDA',
  'pasal/A', 'pasang/MBDPA', 'pasar/BDA', 'pasti/MBDA', 'patuh/MBDA', 'pedoman/A', 'pegawai/A',
  'pekerja/A', 'pekerjaan/A', 'pelajaran/A', 'pelaksana/A', 'pelaksanaan/A', 'pelantikan/A',
  'pelatihan/A', 'pelayanan/A', 'peluang/A', 'pemakai/A', 'pemahaman/A', 'pembangunan/A',
  'pembelajaran/A', 'pemberian/A', 'pembentukan/A', 'pembuatan/A', 'pembuka/A', 'pemeriksa/A',
  'pemeriksaan/A', 'pemerintah/A', 'pemilik/A', 'pemilihan/A', 'pemimpin/A', 'peminjaman/A',
  'pemuda/A', 'penambahan/A', 'penanganan/A', 'penanggung/A', 'penarikan/A', 'pencarian/A',
  'pencatatan/A', 'pendaftaran/A', 'pendapatan/A', 'pendekatan/A', 'pendidikan/A', 'pendukung/A',
  'peneliti/A', 'penelitian/A', 'penempatan/A', 'penerapan/A', 'penerbit/A', 'penerbitan/A',
  'penerima/A', 'penerimaan/A', 'pengadaan/A', 'pengajar/A', 'pengajaran/A', 'pengajuan/A',
  'pengalaman/A', 'pengambilan/A', 'pengantar/A', 'pengaruh/BDA', 'pengaturan/A', 'pengawas/A',
  'pengawasan/A', 'pengembangan/A', 'pengenalan/A', 'pengertian/A', 'pengetahuan/A', 'pengguna/A',
  'penggunaan/A', 'penghargaan/A', 'pengiriman/A', 'pengisian/A', 'pengolahan/A', 'pengujian/A',
  'pengumuman/A', 'pengurus/A', 'peningkatan/A', 'penilaian/A', 'penjelasan/A', 'penuh/MBDA',
  'penulis/A', 'penulisan/A', 'penutup/A', 'penyajian/A', 'penyampaian/A', 'penyelesaian/A',
  'penyelenggara/A', 'penyelenggaraan/A', 'penyimpanan/A', 'penyusunan/A', 'penyuntingan/A',
  'per/A', 'peran/BDA', 'perangkat/A', 'peraturan/A', 'perbaikan/A', 'perbandingan/A',
  'perbedaan/A', 'percaya/MBDA', 'perencanaan/A', 'perguruan/A', 'perhatian/A', 'perhitungan/A',
  'perihal', 'periksa/MBDPA', 'perilaku/A', 'peringatan/A', 'periode/A', 'peristiwa/A',
  'perjalanan/A', 'perjanjian/A', 'perkara/A', 'perkembangan/A', 'perlu/MBDA', 'permintaan/A',
  'permohonan/A', 'pernah', 'pernyataan/A', 'peroleh/MBDA', 'pers/A', 'persamaan/A', 'persen/A',
  'persetujuan/A', 'persiapan/A', 'persoalan/A', 'pertama/A', 'pertanyaan/A', 'pertemuan/A',
  'pertimbangan/A', 'pertumbuhan/A', 'perubahan/A', 'perusahaan/A', 'pesan/MBDPA', 'peserta/A',
  'peta/MBDA', 'petugas/A', 'petunjuk/A', 'pihak/BDA', 'pikir/MBDPA', 'pikiran/A', 'pilih/MBDPA',
  'pilihan/A', 'pimpin/MBDPA', 'pimpinan/A', 'pindah/MBDA', 'pinjam/MBDPA', 'pintasan/A',
  'pintu/A', 'poin/A', 'pokok/BDA', 'pola/BDA', 'politik/A', 'portal/A', 'posisi/BDA',
  'positif/A', 'potensi/A', 'potong/MBDPA', 'praktik/BDA', 'praktis/A', 'pramuka/A', 'pratinjau/A',
  'preferensi/A', 'presentasi/BDA', 'presiden/A', 'prestasi/BDA', 'pribadi/A', 'prinsip/A',
  'prioritas/DA', 'privasi/A', 'privat/A', 'produk/A', 'produksi/A', 'produktif/A', 'produktivitas/A',
  'profesi/A', 'profesional/A', 'profil/A', 'program/BDA', 'progres/A', 'proyek/A', 'proses/MBDA',
  'prosedur/A', 'provinsi/A', 'publik/A', 'publikasi/BDA', 'pukul/MBDA', 'pula', 'pulang/MBDA',
  'pulih/MBDA', 'puluh/BDA', 'pun', 'punya/MBDA', 'pusat/BDA', 'pustaka/A', 'putih/A',
  'putus/MBDPA',
  'rabu', 'ragam/BDA', 'rahasia/BDA', 'raih/MBDPA', 'rakyat/A', 'ramah/A', 'rancang/MBDPA',
  'rancangan/A', 'rangka/BDA', 'rangkaian/A', 'rangkum/MBDPA', 'rapat/BDA', 'rapi/MBDA',
  'rasa/MBDA', 'rasio/A', 'rata/MBDA', 'ratus/BDA', 'referensi/A', 'regulasi/A', 'rekan/BDA',
  'rekam/MBDPA', 'rekomendasi/DA', 'rektor/A', 'relasi/A', 'relevan/A', 'remaja/A', 'rencana/MBDA',
  'rendah/MBDA', 'revisi/MBDA', 'ribu/BDA', 'ringkas/MBDA', 'ringkasan/A', 'riset/A', 'risiko/BDA',
  'riwayat/A', 'ruang/BDA', 'ruangan/A', 'rujuk/MBDA', 'rujukan/A', 'rumah/BDA', 'rumus/MBDA',
  'runding/MBDA', 'rupa/BDA',
  'saat/A', 'sabtu', 'sadar/MBDA', 'sah/MBDA', 'sahabat/BDA', 'sains/A', 'saintek', 'saja',
  'saji/MBDPA', 'sakit/MBDA', 'salah/MBDA', 'salam/BDA', 'saling', 'salin/MBDPA', 'salinan/A',
  'salur/MBDPA', 'sama/MBDA', 'sambil', 'sambut/MBDPA', 'sambutan/A', 'sampai/MBDA', 'samping/BDA',
  'sampul/BDA', 'sana', 'sangat', 'sanggup/MBDA', 'saran/MBDA', 'sarana/A', 'sarjana/A',
  'sasaran/A', 'satu/MBDA', 'satuan/A', 'saudara/BDA', 'saya', 'sebab/BDA', 'sebagai',
  'sebagaimana', 'sebagian', 'sebaliknya', 'sebelah/A', 'sebelum/A', 'sebenarnya', 'sebesar',
  'sebuah', 'sebut/MBDPA', 'secara', 'sedang/A', 'sedangkan', 'sederhana/MBDA', 'sedia/MBDA',
  'sedikit/A', 'segala/A', 'segera/MBDA', 'segi/A', 'sehat/MBDA', 'sehingga', 'sejak',
  'sejarah/BDA', 'sejahtera/A', 'sekali/A', 'sekaligus', 'sekarang', 'sekitar/A', 'sekolah/BDA',
  'sekretaris/A', 'sekretariat/A', 'seksi/A', 'sektor/A', 'sekunder/A', 'selain', 'selaku',
  'selalu', 'selama/A', 'selamat/MBDA', 'selasa', 'selatan', 'seleksi/MBDA', 'selesai/MBDA',
  'seluruh/A', 'semakin', 'semangat/BDA', 'semasa', 'sementara/A', 'semester/A', 'semoga',
  'sempat/MBDA', 'sempurna/MBDA', 'semua/A', 'semula', 'senang/MBDA', 'sendiri/BDA', 'seni/A',
  'senin', 'sentral/A', 'sepanjang', 'seperti/A', 'september', 'sepuluh', 'serah/MBDPA',
  'seratus', 'seret/MBDA', 'seri/A', 'sering', 'serta/MBDA', 'sertifikat/A', 'seru/MBDA',
  'sesama', 'sesuai/MBDA', 'sesuatu', 'setelah', 'setengah', 'setiap', 'setuju/MBDA', 'siap/MBDA',
  'siapa/A', 'siar/MBDPA', 'sidang/BDA', 'sifat/BDA', 'signifikan/A', 'sikap/BDA', 'silakan',
  'silahkan', 'simbol/A', 'simpan/MBDPA', 'simpul/MBDPA', 'simulasi/DA', 'singkat/MBDA',
  'sini', 'sinkron/DA', 'sinkronisasi/A', 'sipil/A', 'sisa/BDA', 'sisi/A', 'sisip/MBDPA',
  'sistem/A', 'siswa/A', 'sitasi/A', 'situ', 'situasi/A', 'situs/A', 'skala/A', 'skema/A',
  'skripsi/A', 'slide/A', 'soal/BDA', 'solusi/A', 'sore/A', 'sorot/MBDPA', 'sorotan/A',
  'sosial/A', 'spasi/BDA', 'spesifik/A', 'spesifikasi/A', 'stabil/A', 'staf/A', 'standar/A',
  'statistik/A', 'statistika/A', 'status/A', 'strategi/A', 'strategis/A', 'struktur/BDA',
  'studi/A', 'suara/BDA', 'suasana/A', 'suatu', 'subjek/A', 'sudah', 'sudut/BDA', 'suka/MBDA',
  'sukses/A', 'sulit/MBDA', 'sumbang/MBDPA', 'sumber/BDA', 'sunan', 'sunda', 'sunting/MBDPA',
  'suntingan/A', 'supaya', 'surat/BDA', 'survei/A', 'susun/MBDPA', 'susunan/A', 'swasta/A',
  'syarat/BDA', 'syukur/MBDA',
  'tabel/A', 'tabung/MBDPA', 'tahap/BDA', 'tahu/MBDPA', 'tahun/BDA', 'tahunan/A', 'tajuk/A',
  'tak', 'tambah/MBDPA', 'tambahan/A', 'tampak/MBDA', 'tampil/MBDPA', 'tampilan/A', 'tamu/BDA',
  'tanah/BDA', 'tanda/MBDA', 'tangan/MBDPA', 'tanggal/BDA', 'tanggap/MBDPA', 'tanggapan/A',
  'tanggung/MBDPA', 'tanpa', 'tantang/MBDPA', 'tantangan/A', 'tanya/MBDPA', 'tapi', 'target/BDA',
  'tarik/MBDPA', 'tata/MBDA', 'tatap/MBDA', 'tautan/A', 'tawar/MBDPA', 'tebal/MBDA', 'tegas/MBDA',
  'teknik/A', 'teknis/A', 'teknologi/A', 'teks/A', 'telah', 'telepon/BDA', 'teliti/MBDPA',
  'tema/A', 'teman/BDA', 'tempat/MBDPA', 'temu/MBDPA', 'temuan/A', 'tenaga/BDA', 'tengah/BDA',
  'tenggat/A', 'tentang/MBDA', 'tentu/MBDA', 'teori/A', 'tepat/MBDA', 'tepi/BDA', 'terapkan',
  'terakhir', 'terang/MBDA', 'terhadap', 'terima/MBDPA', 'terjadi/A', 'terkait', 'terlalu',
  'terlebih', 'termasuk', 'ternyata', 'tersebut', 'tersedia/A', 'tersinkron', 'tertentu',
  'tertulis', 'terus/MBDA', 'terutama', 'tes/A', 'tesis/A', 'tetap/MBDA', 'tetapi', 'tiap',
  'tiba/MBDA', 'tidak/A', 'tiga/K', 'tim/A', 'timbul/MBDA', 'timur', 'tindak/MBDPA', 'tindakan/A',
  'tinggal/MBDA', 'tinggi/MBDA', 'tingkat/MBDPA', 'tinjau/MBDPA', 'tinjauan/A', 'tipis/A',
  'tipografi/A', 'titik/BDA', 'tokoh/A', 'tolak/MBDPA', 'tolong/MBDPA', 'tombol/A', 'topik/A',
  'total/A', 'tradisi/A', 'transaksi/A', 'transformasi/A', 'transparan/A', 'tugas/MBDA',
  'tuhan/A', 'tuju/MBDA', 'tujuan/A', 'tujuh/K', 'tukar/MBDPA', 'tulis/MBDPA', 'tulisan/A',
  'tumbuh/MBDA', 'tunjuk/MBDPA', 'tuntut/MBDPA', 'turun/MBDPA', 'turut/MBDA', 'tutup/MBDPA',
  'uang/BDA', 'ubah/MBDPA', 'ucap/MBDPA', 'ucapan/A', 'udara/A', 'uin', 'uinsgd', 'uji/MBDPA',
  'ujian/A', 'ujung/BDA', 'ukur/MBDPA', 'ukuran/A', 'ulang/MBDA', 'ulas/MBDPA', 'ulasan/A',
  'umum/MBDA', 'umur/BDA', 'undang/MBDPA', 'undangan/A', 'unduh/MBDA', 'unggah/MBDA', 'unggul/MBDA',
  'unik/A', 'unit/A', 'universitas/A', 'unsur/A', 'untuk', 'untung/MBDA', 'upaya/MBDA',
  'urai/MBDPA', 'uraian/A', 'urus/MBDPA', 'urusan/A', 'urut/MBDA', 'urutan/A', 'usaha/MBDA',
  'usia/A', 'usul/MBDPA', 'usulan/A', 'utama/MBDA', 'utara', 'utuh/A',
  'valid/A', 'validasi/DA', 'variabel/A', 'variasi/A', 'vektor/A', 'versi/A', 'vertikal/A',
  'via', 'video/A', 'virtual/A', 'visi/A', 'visual/A', 'visualisasi/A', 'volume/A',
  'wacana/A', 'wadah/A', 'wajar/A', 'wajib/MBDA', 'wakil/MBDA', 'waktu/BDA', 'walaupun',
  'wanita/A', 'warga/A', 'warna/MBDA', 'wawancara/A', 'web/A', 'website/A', 'wenang/BDA',
  'wilayah/A', 'wisata/BDA', 'wujud/MBDA',
  'ya', 'yaitu', 'yakin/MBDA', 'yakni', 'yang', 'yayasan/A', 'yth',
  'zaman/A', 'zona/A'
];

const EN_AFF = `SET UTF-8
TRY esianrtolcdugmphbyfvkwzESIANRTOLCDUGMPHBYFVKWZ'
REP 5
REP f ph
REP ph f
REP ies y
REP y ies
REP tion sion

PFX U Y 1
PFX U 0 un .

PFX R Y 1
PFX R 0 re .

PFX I Y 1
PFX I 0 in .

SFX S Y 4
SFX S 0 s [^sxzhy]
SFX S 0 es [sxz]
SFX S y ies [^aeiou]y
SFX S 0 s [aeiou]y

SFX D Y 4
SFX D 0 ed [^ey]
SFX D e ed e
SFX D y ied [^aeiou]y
SFX D 0 d e

SFX G Y 3
SFX G 0 ing [^e]
SFX G e ing e
SFX G 0 ling l

SFX L Y 2
SFX L 0 ly [^y]
SFX L y ily y
`;

const EN_WORDS: string[] = [
  'a', 'able', 'about', 'above', 'academic/S', 'accept/SDG', 'access/SDG', 'account/SDG',
  'accurate/L', 'achieve/SDG', 'action/S', 'active/L', 'activity/S', 'actual/L', 'add/SDG',
  'addition/S', 'address/SDG', 'admin', 'advanced', 'After', 'after', 'again', 'against',
  'age/SDG', 'agency/S', 'agenda/S', 'agent/S', 'agree/SDG', 'air', 'align/SDG', 'alignment/S',
  'all', 'allow/SDG', 'almost', 'alone', 'along', 'already', 'also', 'although', 'always',
  'among', 'amount/S', 'analysis', 'analyze/SDG', 'and', 'another', 'answer/SDG', 'any',
  'anyone', 'anything', 'app/S', 'appear/SDG', 'application/S', 'apply/SDG', 'approach/SDG',
  'appropriate/L', 'approve/SDG', 'archive/SDG', 'area/S', 'argument/S', 'around', 'arrange/SDG',
  'article/S', 'artist/S', 'as', 'ask/SDG', 'aspect/S', 'asset/S', 'assign/SDG', 'assist/SDG',
  'assume/SDG', 'at', 'attach/SDG', 'attempt/SDG', 'attend/SDG', 'attention', 'audience/S',
  'audio', 'author/SDG', 'authority/S', 'auto', 'automatic/L', 'available', 'average/S', 'avoid/SDG',
  'away', 'back/SDG', 'background/S', 'balance/SDG', 'ban/SDG', 'bar/S', 'base/SDG', 'basic/L',
  'basis', 'be', 'because', 'become/SG', 'before', 'begin/SG', 'behavior/S', 'behind', 'believe/SDG',
  'below', 'benefit/SDG', 'best', 'better', 'between', 'beyond', 'bibliography', 'big', 'binary',
  'block/SDG', 'blue', 'board/S', 'body/S', 'bold', 'book/SDG', 'border/S', 'both', 'bottom',
  'box/S', 'branch/S', 'break/SG', 'brief/L', 'bring/SG', 'browser/S', 'bucket/S', 'budget/S',
  'build/SG', 'bullet/S', 'business/S', 'button/S', 'by', 'calculate/SDG', 'calendar/S',
  'call/SDG', 'camera/S', 'campus', 'can', 'cancel/SDG', 'canvas', 'capacity', 'caption/S',
  'capture/SDG', 'card/S', 'care/SDG', 'career/S', 'carry/SDG', 'case/S', 'category/S', 'cause/SDG',
  'cell/S', 'center/SDG', 'central/L', 'century/S', 'certain/L', 'chain/S', 'chair/S', 'challenge/SDG',
  'chance/S', 'change/SDG', 'channel/S', 'chapter/S', 'character/S', 'charge/SDG', 'chart/S',
  'chat/SG', 'check/SDG', 'choice/S', 'choose/SG', 'citation/S', 'cite/SDG', 'city/S', 'claim/SDG',
  'class/S', 'classic', 'clean/SDG', 'clear/SDGL', 'click/SDG', 'client/S', 'close/SDGL', 'cloud',
  'code/SDG', 'collaborate/SDG', 'collaboration/S', 'collaborative', 'collaborator/S', 'collect/SDG',
  'collection/S', 'college/S', 'color/SDG', 'column/S', 'combine/SDG', 'come/SG', 'comment/SDG',
  'common/L', 'communicate/SDG', 'communication/S', 'community/S', 'company/S', 'compare/SDG',
  'complete/SDGL', 'complex', 'component/S', 'compress/SDG', 'computer/S', 'concept/S', 'concern/SDG',
  'conclude/SDG', 'conclusion/S', 'condition/S', 'conduct/SDG', 'conference/S', 'config',
  'configuration/S', 'confirm/SDG', 'connect/SDG', 'connection/S', 'consider/SDG', 'consistent/L',
  'constant/L', 'contact/SDG', 'contain/SDG', 'content/S', 'context/S', 'continue/SDG', 'contract/S',
  'contrast', 'contribute/SDG', 'control/SDG', 'convert/SDG', 'copy/SDG', 'core', 'corner/S',
  'correct/SDGL', 'cost/SG', 'could', 'count/SDG', 'country/S', 'Javanese', 'Sundanese', 'Indonesian',
  'course/S', 'cover/SDG', 'craft/SDG', 'create/SDG', 'creative/L', 'credit/S', 'criteria',
  'critical/L', 'crop/SG', 'cross', 'culture/S', 'current/L', 'cursor/S', 'custom', 'customer/S',
  'cut/SG', 'daily', 'dark', 'dashboard/S', 'data', 'database/S', 'date/SDG', 'day/S', 'deal/SG',
  'debate/S', 'decide/SDG', 'decision/S', 'default/S', 'define/SDG', 'definition/S', 'degree/S',
  'delete/SDG', 'deliver/SDG', 'delivery', 'demand/S', 'department/S', 'depend/SDG', 'describe/SDG',
  'description/S', 'design/SDG', 'desk', 'desktop/S', 'detail/SDG', 'detect/SDG', 'determine/SDG',
  'develop/SDG', 'development/S', 'device/S', 'diagram/S', 'diary/S', 'dictionary/S', 'difference/S',
  'different/L', 'difficult/L', 'digital/L', 'dimension/S', 'direct/SDGL', 'direction/S',
  'director/S', 'directory/S', 'disable/SDG', 'discover/SDG', 'discuss/SDG', 'discussion/S',
  'display/SDG', 'distance/S', 'distribute/SDG', 'distribution/S', 'district/S', 'divide/SDG',
  'division/S', 'do', 'doc/S', 'doctor/S', 'document/SDG', 'documentation', 'domain/S', 'done',
  'door/S', 'double', 'down', 'download/SDG', 'draft/SDG', 'drag/SG', 'draw/SG', 'drive/SG',
  'drop/SG', 'due', 'during', 'each', 'early', 'east', 'easy/L', 'economic/S', 'econometrics',
  'ecosystem/S', 'edge/S', 'edit/SDG', 'edition/S', 'editor/S', 'education/S', 'effect/S',
  'effective/L', 'efficient/L', 'effort/S', 'eight', 'either', 'element/S', 'else', 'email/SDG',
  'embed/SDG', 'employee/S', 'empty', 'enable/SDG', 'encrypt/SDG', 'encryption', 'end/SDG',
  'energy', 'engine/S', 'engineer/SDG', 'enjoy/SDG', 'enough', 'ensure/SDG', 'enter/SDG',
  'entire/L', 'entry/S', 'environment/S', 'equal/L', 'equation/S', 'equipment', 'error/S',
  'especially', 'establish/SDG', 'estimate/SDG', 'evaluate/SDG', 'evaluation/S', 'even',
  'evening/S', 'event/S', 'ever', 'every', 'everyone', 'everything', 'evidence', 'exact/L',
  'example/S', 'excellent', 'except', 'exchange/SDG', 'executive/S', 'exercise/S', 'exist/SDG',
  'expand/SDG', 'expect/SDG', 'experience/SDG', 'experiment/S', 'expert/S', 'explain/SDG',
  'explanation/S', 'explore/SDG', 'export/SDG', 'express/SDG', 'expression/S', 'extend/SDG',
  'extension/S', 'external', 'extra', 'eye/S', 'face/SDG', 'facility/S', 'fact/S', 'factor/S',
  'faculty', 'fail/SDG', 'fair/L', 'fall/SG', 'false', 'family/S', 'far', 'fast', 'feature/SDG',
  'feed/SG', 'feedback', 'feel/SG', 'few', 'field/S', 'figure/SDG', 'file/SDG', 'fill/SDG',
  'filter/SDG', 'final/L', 'finance', 'financial/L', 'find/SG', 'fine', 'finish/SDG', 'first/L',
  'fit/SG', 'five', 'fix/SDG', 'flexible', 'flow/SG', 'flowchart/S', 'focus/SDG', 'folder/S',
  'follow/SDG', 'font/S', 'foot/S', 'footer/S', 'for', 'force/SDG', 'foreign', 'forget/SG',
  'form/SDG', 'formal/L', 'format/SDG', 'Formula/S', 'formula/S', 'forward', 'found', 'four',
  'frame/SDG', 'framework/S', 'free/L', 'Freedom', 'frequency', 'fresh', 'friend/S', 'from',
  'front', 'full/L', 'function/SDG', 'fund/SDG', 'future/S', 'gain/SDG', 'gallery/S', 'game/S',
  'gap/S', 'gather/SDG', 'general/L', 'generate/SDG', 'generation/S', 'get/SG', 'give/SG',
  'global/L', 'go', 'goal/S', 'good/S', 'government/S', 'grade/S', 'grammar', 'grant/SDG',
  'graph/S', 'graphic/S', 'gray', 'great/L', 'green', 'grid/S', 'group/SDG', 'grow/SG',
  'growth', 'guarantee/SDG', 'guard/SDG', 'guest/S', 'guide/SDG', 'guideline/S', 'habit/S',
  'half', 'hall/S', 'hand/SDG', 'handle/SDG', 'happen/SDG', 'happy/L', 'hard', 'have', 'he',
  'head/SDG', 'header/S', 'heading/S', 'health', 'hear/SG', 'heart/S', 'heavy/L', 'height/S',
  'help/SDG', 'here', 'hide/SG', 'high/L', 'highlight/SDG', 'history/S', 'hit/SG', 'hold/SG',
  'home/S', 'hope/SDG', 'horizontal/L', 'host/SDG', 'hot', 'hour/S', 'house/S', 'how', 'however',
  'hub/S', 'huge', 'human/S', 'hundred/S', 'hyphen/S', 'idea/S', 'identify/SDG', 'identity',
  'if', 'ignore/SDG', 'image/S', 'imagine/SDG', 'impact/SDG', 'implement/SDG', 'implementation/S',
  'import/SDG', 'important/L', 'improve/SDG', 'improvement/S', 'in', 'include/SDG', 'income',
  'increase/SDG', 'indeed', 'indent/SDG', 'indentation', 'index/SDG', 'indicate/SDG',
  'individual/S', 'industry/S', 'info', 'information', 'initial/L', 'initiative/S', 'inline',
  'input/S', 'insert/SDG', 'inside', 'install/SDG', 'instance/S', 'instead', 'institute/S',
  'institution/S', 'instruction/S', 'integrate/SDG', 'integration/S', 'intend/SDG', 'interact/SDG',
  'interaction/S', 'interactive', 'interest/SDG', 'interface/S', 'internal/L', 'international/L',
  'internet', 'interpret/SDG', 'into', 'introduce/SDG', 'introduction/S', 'invest/SDG',
  'investigate/SDG', 'invite/SDG', 'involve/SDG', 'issue/SDG', 'it', 'italic/S', 'item/S',
  'its', 'itself', 'job/S', 'join/SDG', 'journal/S', 'journey/S', 'judge/SDG', 'jump/SDG',
  'just', 'justify/SDG', 'keep/SG', 'key/S', 'keyboard/S', 'kind/S', 'know/SG', 'knowledge',
  'lab/S', 'label/SDG', 'lack/SG', 'land/SG', 'landscape', 'language/S', 'large/L', 'last/SDGL',
  'late/L', 'later', 'launch/SDG', 'law/S', 'layer/S', 'layout/S', 'lead/SG', 'leader/S',
  'leadership', 'learn/SDG', 'least', 'leave/SG', 'lecture/S', 'lecturer/S', 'left', 'legal/L',
  'length/S', 'less', 'lesson/S', 'let/SG', 'letter/S', 'level/S', 'library/S', 'license/S',
  'life', 'light/SDG', 'like/SDGL', 'likely', 'limit/SDG', 'line/S', 'link/SDG', 'list/SDG',
  'listen/SDG', 'literature', 'little', 'live/SDGL', 'load/SDG', 'local/L', 'locate/SDG',
  'location/S', 'lock/SDG', 'log/SG', 'logic', 'login', 'long', 'look/SDG', 'lose/SG', 'loss',
  'lot/S', 'love/SDG', 'low/L', 'lowercase', 'machine/S', 'magazine/S', 'mail/SDG', 'main/L',
  'maintain/SDG', 'major/S', 'majority', 'make/SG', 'manage/SDG', 'management', 'manager/S',
  'manual/L', 'many', 'map/SG', 'margin/S', 'mark/SDG', 'markdown', 'market/SDG', 'mass',
  'master/SDG', 'match/SDG', 'material/S', 'math', 'mathematics', 'matrix', 'matter/SDG',
  'max', 'maximum', 'may', 'maybe', 'mean/SG', 'meaning/S', 'measure/SDG', 'media', 'medical',
  'medium', 'meet/SG', 'meeting/S', 'member/S', 'memory/S', 'mention/SDG', 'menu/S', 'merge/SDG',
  'message/SDG', 'meta', 'method/S', 'methodology', 'metric/S', 'middle', 'might', 'million/S',
  'mind/S', 'min', 'minimal', 'minimum', 'minute/S', 'mirror/S', 'miss/SDG', 'mission/S',
  'mix/SDG', 'mobile', 'modal/S', 'mode/S', 'model/SDG', 'moderate/SDG', 'moderation', 'modern',
  'modify/SDG', 'module/S', 'moment/S', 'money', 'monitor/SDG', 'month/S', 'more', 'morning/S',
  'most/L', 'motion/S', 'move/SDG', 'movement/S', 'movie/S', 'much', 'multi', 'multiple',
  'music', 'must', 'my', 'myself', 'name/SDG', 'narrow', 'nation/S', 'national/L', 'native',
  'natural/L', 'nature', 'navigate/SDG', 'navigation', 'near/L', 'nearly', 'necessary/L',
  'need/SDG', 'negative', 'network/SDG', 'never', 'new/L', 'news', 'newspaper/S', 'next',
  'nice/L', 'night/S', 'nine', 'no', 'node/S', 'none', 'nor', 'normal/L', 'north', 'not',
  'note/SDG', 'notebook/S', 'nothing', 'notice/SDG', 'notification/S', 'notify/SDG', 'now',
  'number/SDG', 'numbering', 'object/SDG', 'objective/S', 'observe/SDG', 'obtain/SDG',
  'obvious/L', 'occur/SDG', 'of', 'off', 'offer/SDG', 'office/S', 'official/SL', 'offline',
  'often', 'oil', 'ok', 'old', 'on', 'once', 'one/S', 'online', 'only', 'onto', 'open/SDGL',
  'operate/SDG', 'operation/S', 'opinion/S', 'opportunity/S', 'option/S', 'or', 'orange',
  'order/SDG', 'organization/S', 'organize/SDG', 'orientation', 'origin/S', 'original/L',
  'other/S', 'otherwise', 'our/S', 'out', 'outcome/S', 'outline/SDG', 'output/S', 'outside',
  'over', 'overall', 'overlap/SG', 'overview', 'own/SDG', 'owner/S', 'package/SDG', 'page/SDG',
  'paint/SDG', 'pair/S', 'panel/S', 'paper/S', 'paragraph/S', 'parallelogram', 'parameter/S',
  'parent/S', 'part/S', 'participant/S', 'participate/SDG', 'particular/L', 'partner/S',
  'party/S', 'pass/SDG', 'past', 'paste/SDG', 'atch', 'path/S', 'pattern/S', 'pause/SDG',
  'pay/SG', 'payment/S', 'pdf', 'people/S', 'per', 'percent', 'percentage/S', 'perfect/L',
  'perform/SDG', 'performance/S', 'perhaps', 'period/S', 'permanent/L', 'permission/S',
  'permit/SDG', 'person/S', 'personal/L', 'perspective/S', 'phase/S', 'phone/S', 'photo/S',
  'phrase/S', 'physical/L', 'physics', 'pick/SDG', 'picker', 'picture/S', 'piece/S', 'pin/SG',
  'place/SDG', 'placement', 'plan/SG', 'plane/S', 'planet/S', 'plant/S', 'platform/S', 'play/SDG',
  'player/S', 'please', 'plot/SG', 'plus', 'point/SDG', 'policy/S', 'political/L', 'poll/S',
  'polyglot', 'pool/S', 'poor', 'popular', 'population/S', 'portal/S', 'portrait', 'position/SDG',
  'positive/L', 'possible/L', 'post/SDG', 'potential/L', 'power/S', 'powerful', 'practical/L',
  'practice/SDG', 'prefer/SDG', 'preference/S', 'prefix/S', 'prepare/SDG', 'presence',
  'present/SDGL', 'presentation/S', 'preserve/SDG', 'president/S', 'press/SDG', 'pressure',
  'pretty', 'prevent/SDG', 'preview/SDG', 'previous/L', 'price/SDG', 'primary/L', 'primitive/S',
  'principle/S', 'print/SDG', 'Prior', 'priority/S', 'privacy', 'private/L', 'probable/L',
  'problem/S', 'procedure/S', 'proceed/SDG', 'process/SDG', 'produce/SDG', 'product/S',
  'production/S', 'profession/S', 'professional/SL', 'professor/S', 'profile/S', 'profit/S',
  'program/SDG', 'progress', 'project/SDG', 'promise/SDG', 'promote/SDG', 'prompt/SDGL',
  'proof/S', 'proper/L', 'property/S', 'proposal/S', 'propose/SDG', 'protect/SDG', 'protection',
  'prove/SDG', 'provide/SDG', 'provider/S', 'public/L', 'publication/S', 'publish/SDG',
  'pull/SDG', 'pure/L', 'purpose/S', 'push/SDG', 'put/SG', 'quality/S', 'quantitative',
  'quarter/S', 'query/SDG', 'question/SDG', 'queue', 'quick/L', 'quiet/L', 'quite', 'quota',
  'quote/SDG', 'race/S', 'radio', 'raise/SDG', 'range/SDG', 'rate/SDG', 'rather', 'ratio/S',
  'raw', 'reach/SDG', 'react', 'read/SG', 'reader/S', 'reading', 'ready', 'real/L', 'reality',
  'realize/SDG', 'really', 'reason/SDG', 'reasonable/L', 'receive/SDG', 'recent/L', 'recognize/SDG',
  'recommend/SDG', 'recommendation/S', 'record/SDG', 'recover/SDG', 'recycle', 'red', 'reduce/SDG',
  'refer/SDG', 'reference/SDG', 'reflect/SDG', 'refresh/SDG', 'region/S', 'regional', 'register/SDG',
  'regular/L', 'regulation/S', 'reject/SDG', 'relate/SDG', 'relation/S', 'relationship/S',
  'relative/SL', 'release/SDG', 'relevant', 'reliable', 'rely/SDG', 'remain/SDG', 'remember/SDG',
  'remote/L', 'remove/SDG', 'rename/SDG', 'render/SDG', 'repeat/SDG', 'replace/SDG', 'reply/SDG',
  'report/SDG', 'represent/SDG', 'request/SDG', 'require/SDG', 'requirement/S', 'research/SDG',
  'researcher/S', 'reset/SG', 'resize/SDG', 'resolution/S', 'resolve/SDG', 'resource/S',
  'respect/SDG', 'respond/SDG', 'response/S', 'responsibility/S', 'responsible', 'rest/SDG',
  'restore/SDG', 'restrict/SDG', 'restricted', 'result/SDG', 'retain/SDG', 'return/SDG',
  'reveal/SDG', 'revenue', 'review/SDG', 'reviewer/S', 'revise/SDG', 'revision/S', 'ribbon/S',
  'rich', 'right/S', 'ring/SG', 'rise/SG', 'risk/S', 'road/S', 'roadmap/S', 'role/S', 'roll/SDG',
  'room/S', 'root/S', 'rotate/SDG', 'rotation', 'rough/L', 'round/SDG', 'route/SDG', 'row/S',
  'rule/SDG', 'ruler/S', 'run/SG', 'safe/L', 'safety', 'same', 'sample/S', 'save/SDG', 'say/SG',
  'scale/SDG', 'scan/SG', 'scene/S', 'schedule/SDG', 'schema/S', 'scheme/S', 'scholar/S',
  'school/S', 'science/S', 'scientific', 'scientist/S', 'scope/S', 'score/SDG', 'screen/S',
  'script/S', 'scroll/SDG', 'search/SDG', 'season/S', 'seat/S', 'second/SL', 'secret/S',
  'section/S', 'sector/S', 'secure/SDGL', 'security', 'see/SG', 'seed/S', 'seek/SG', 'seem/SDG',
  'segment/S', 'select/SDG', 'selection/S', 'self', 'sell/SG', 'send/SG', 'senior', 'sense/S',
  'sentence/S', 'separate/SDGL', 'sequence/S', 'series', 'serious/L', 'serve/SDG', 'server/S',
  'service/S', 'session/S', 'set/SG', 'setting/S', 'seven', 'several', 'shade/SDG', 'shadow/S',
  'shape/SDG', 'share/SDG', 'shared', 'sharing', 'sheet/S', 'shift/SDG', 'short/L', 'shortcut/S',
  'should', 'shoulder/S', 'show/SDG', 'side/S', 'sign/SDG', 'signal/S', 'significant/L',
  'similar/L', 'simple/L', 'simulate/SDG', 'simulation/S', 'since', 'single', 'site/S',
  'situation/S', 'six', 'size/SDG', 'skew/SDG', 'skill/S', 'skip/SG', 'slide/SDG', 'slightly',
  'slow/SDGL', 'small', 'smart', 'smooth/L', 'Georgetown', 'snapshot/S', 'so', 'social/L',
  'society/S', 'software', 'solid', 'solution/S', 'solve/SDG', 'some', 'somebody', 'someone',
  'something', 'sometimes', 'somewhat', 'somewhere', 'soon', 'sort/SDG', 'sound/SDG', 'source/S',
  'south', 'space/SDG', 'spacing', 'span/SG', 'speak/SG', 'speaker/S', 'special/L', 'specific/L',
  'specify/SDG', 'speech/S', 'speed/S', 'spell/SDG', 'spellcheck', 'spend/SG', 'sphere/S',
  'split/SG', 'spot/S', 'spread/SG', 'spreadsheet/S', 'spring/S', 'square/S', 'stable',
  'staff', 'stage/S', 'stand/SG', 'standard/S', 'star/SDG', 'start/SDG', 'state/SDG',
  'statement/S', 'static', 'station/S', 'statistic/S', 'statistical/L', 'status', 'stay/SDG',
  'step/SDG', 'still', 'stock/S', 'stop/SG', 'storage', 'store/SDG', 'story/S', 'straight',
  'strategy/S', 'stream/SDG', 'street/S', 'strength/S', 'stress/S', 'stretch/SDG', 'strict/L',
  'strike', 'string/S', 'strong/L', 'structure/SDG', 'student/S', 'studio/S', 'study/SDG',
  'stuff', 'style/SDG', 'subject/S', 'submit/SDG', 'subsequent/L', 'succeed/SDG', 'success/S',
  'successful/L', 'such', 'sudden/L', 'suffer/SDG', 'suffix/S', 'suggest/SDG', 'suggestion/S',
  'suit/SDG', 'suite/S', 'sum/SG', 'summarize/SDG', 'summary/S', 'summer', 'sun', 'support/SDG',
  'suppose/SDG', 'sure/L', 'surface/S', 'survey/S', 'survive/SDG', 'switch/SDG', 'symbol/S',
  'sync/SDG', 'syntax', 'system/S', 'tab/S', 'table/S', 'tag/SG', 'take/SG', 'talk/SDG',
  'target/SDG', 'task/S', 'tax/S', 'teach/SG', 'teacher/S', 'team/S', 'technical/L',
  'technique/S', 'technology/S', 'telephone/S', 'tell/SG', 'template/S', 'ten', 'tend/SDG',
  'term/S', 'terminal', 'test/SDG', 'text/S', 'than', 'thank/SDG', 'that', 'the', 'their/S',
  'them', 'theme/S', 'themselves', 'then', 'theory/S', 'there', 'therefore', 'thesaurus',
  'these', 'thesis', 'they', 'thick', 'thickness', 'thing/S', 'think/SG', 'third', 'this',
  'those', 'though', 'thought/S', 'thousand/S', 'thread/S', 'three', 'through', 'throughout',
  'throw/SG', 'thus', 'ticket/S', 'tie/SDG', 'tight/L', 'time/SDG', 'timeline/S', 'tiny',
  'tip/S', 'title/SDG', 'to', 'today', 'together', 'toggle/SDG', 'token/S', 'tomorrow',
  'tone/S', 'too', 'tool/S', 'toolbar/S', 'top/S', 'topic/S', 'total/L', 'touch/SDG', 'tour/S',
  'toward/S', 'town/S', 'track/SDG', 'trade/SDG', 'tradition/S', 'traditional/L', 'traffic',
  'train/SDG', 'training', 'transaction/S', 'transfer/SDG', 'transform/SDG', 'transformation/S',
  'transition/S', 'translate/SDG', 'translation/S', 'transparent', 'transport', 'trapezoid',
  'trash/SDG', 'travel/SDG', 'treat/SDG', 'treatment/S', 'tree/S', 'trend/S', 'trial/S',
  'triangle/S', 'trigger/SDG', 'trip/S', 'trouble/S', 'true/L', 'Javanese', 'trust/SDG',
  'truth', 'try/SDG', 'turn/SDG', 'tutorial/S', 'twelve', 'twenty', 'twice', 'two', 'type/SDG',
  'typical/L', 'typography', 'ultimate/L', 'unable', 'under', 'underline/SDG', 'understand/SG',
  'undo', 'unlisted', 'union/S', 'unique', 'unit/S', 'unite/SDG', 'universal', 'university/S',
  'unless', 'unlike', 'until', 'up', 'update/SDG', 'upgrade/SDG', 'upload/SDG', 'upon',
  'upper', 'uppercase', 'urban', 'url/S', 'us', 'usage', 'use/SDG', 'used', 'useful', 'user/S',
  'usual/L', 'utility/S', 'valid', 'validate/SDG', 'validation', 'value/SDG', 'variable/S',
  'variety', 'various', 'vary/SDG', 'vault/S', 'vector/S', 'verify/SDG', 'version/S', 'versus',
  'vertical/L', 'very', 'via', 'video/S', 'view/SDG', 'viewer/S', 'village/S', 'virtual/L',
  'visible', 'vision/S', 'visit/SDG', 'visitor/S', 'visual/L', 'voice/S', 'volume/S', 'vote/SDG',
  'wait/SDG', 'walk/SDG', 'wall/S', 'want/SDG', 'war/S', 'warm', 'warn/SDG', 'warning/S',
  'watch/SDG', 'water', 'watermark/S', 'wave/S', 'way/S', 'we', 'weak', 'wealth', 'wear/SG',
  'weather', 'web', 'webpage/S', 'website/S', 'week/SL', 'weight/S', 'welcome/SDG', 'well',
  'west', 'what', 'whatever', 'wheel/S', 'when', 'whenever', 'where', 'whereas', 'whether',
  'which', 'while', 'white', 'who', 'whole', 'whom', 'whose', 'why', 'wide/L', 'width/S',
  'wife', 'will/SG', 'win/SG', 'wind/S', 'window/S', 'wish/SDG', 'with', 'within', 'without',
  'woman', 'women', 'wonder/SDG', 'word/SDG', 'work/SDG', 'worker/S', 'workflow/S', 'workspace/S',
  'world/S', 'worry/SDG', 'worth', 'would', 'wrap/SG', 'write/SG', 'writer/S', 'writing',
  'wrong/L', 'yard/S', 'yeah', 'year/SL', 'yellow', 'yes', 'yesterday', 'yet', 'yield/SDG',
  'you', 'young', 'your/S', 'yourself', 'youth', 'zero', 'zip', 'zone/S', 'zoom/SDG'
];

const JV_AFF = `SET UTF-8
TRY aiueonrtlsmpkbgdhcyjvwfzxqAIUEONRTLSMPKBGDHCYJVWFZXQ-
PFX N Y 4
PFX N 0 ng [aeioug]
PFX N 0 ny [cs]
PFX N 0 m [bp]
PFX N 0 n [dtj]
PFX D Y 2
PFX D 0 di .
PFX D 0 ka .
SFX A Y 4
SFX A 0 ake .
SFX A 0 an .
SFX A 0 e .
SFX A 0 ipun .
`;

const JV_WORDS: string[] = [
  'aku', 'ana/A', 'anak/A', 'anggen/A', 'apa', 'apik/A', 'arep', 'asli/A', 'asma/A', 'ati/A',
  'awak/A', 'basa/A', 'bapak', 'bareng', 'bener/A', 'bisa', 'bocor/A', 'buku/A', 'cilik',
  'coba/NDA', 'dalem', 'dadi', 'dalane', 'dina/A', 'dhewe', 'dhahar', 'dokumen', 'dulur/A',
  'eling/NDA', 'enak/A', 'enggal', 'esuk', 'gawe/NDA', 'gedhe', 'golek/NDA', 'gunung', 'guru',
  'halo', 'halaman', 'ibu', 'iki', 'iku', 'ilmu', 'ing', 'ingkang', 'isih', 'iso', 'jawa',
  'jeneng/A', 'jroning', 'kabeh', 'kanca/A', 'kang', 'kanggo', 'kantor', 'karo', 'karta',
  'kawruh', 'kahanan', 'kasebut', 'kertas', 'kerja', 'kita', 'kula', 'kurang', 'kutha',
  'lan', 'laku/NDA', 'lara', 'lawas', 'layang/A', 'liya/A', 'luwih', 'maca', 'mangan',
  'manungsa', 'mara', 'marang', 'masuk', 'matur', 'maturnuwun', 'menawa', 'menika', 'menyang', 'mlaku',
  'muga', 'mulih', 'mungguh', 'murid', 'nanging', 'negara', 'ngoko', 'nulis/A', 'nuwun',
  'oleh', 'omah/A', 'ora', 'pada', 'padha', 'panjenengan', 'para', 'papan', 'pira', 'pitakon',
  'piyambak', 'pramuka', 'punika', 'putra', 'rasa/NDA', 'rata', 'resik', 'rina', 'ruang',
  'saben', 'saged', 'saka', 'saking', 'salah', 'sama', 'sampun', 'sami', 'sapa', 'sarta',
  'sasi', 'sawiji', 'sedaya', 'sedulur', 'sehat', 'sekolah', 'sewu', 'sinau', 'sing', 'sira',
  'slamet', 'sore', 'sugeng', 'suwe', 'surat', 'tansah', 'taun', 'teka/NDA', 'teks', 'tempat',
  'tembung/A', 'tengah', 'terang/NDA', 'tetep', 'tiyang', 'tuku/NDA', 'tulis/NDA', 'tulisan/A',
  'turut', 'uga', 'ugi', 'urip/A', 'utama', 'utawa', 'waca/NDA', 'wayah', 'warta', 'wengi',
  'weteng', 'wiwit', 'wis', 'wong', 'wonten', 'wujud/A', 'yaiku', 'yen'
];

const SU_AFF = `SET UTF-8
TRY aiueonrtlsmpkbgdhcyjvwfzxqAIUEONRTLSMPKBGDHCYJVWFZXQ-
PFX N Y 4
PFX N 0 ng [aeioug]
PFX N 0 ny [cs]
PFX N 0 m [bp]
PFX N 0 n [dtj]
PFX D Y 3
PFX D 0 di .
PFX D 0 ka .
PFX D 0 pa .
SFX A Y 4
SFX A 0 keun .
SFX A 0 an .
SFX A 0 na .
SFX A 0 eun .
`;

const SU_WORDS: string[] = [
  'abdi', 'acan', 'anjeun/A', 'anu', 'arek', 'ari', 'asa', 'asup/NDA', 'atawa', 'aya/A',
  'baca/NDA', 'badag', 'bade', 'bagja', 'bahasa', 'boga', 'balik/NDA', 'bandung', 'banget',
  'bantu/NDA', 'bapa', 'barudak', 'basa', 'batur/A', 'bener/NDA', 'bisa', 'bisi', 'boa',
  'boga', 'buat/NDA', 'budak', 'buku/A', 'bumi', 'caang', 'carios/NDA', 'catetan', 'ceuk',
  'cibiru', 'cicing', 'coba/NDA', 'daek', 'dahar/NDA', 'damel/NDA', 'dina', 'diri/A', 'dokumen',
  'dua', 'dunya', 'eling/NDA', 'endah', 'enggalkeun', 'entong', 'eta', 'eusi/NDA', 'gancang',
  'gawe/NDA', 'gede', 'geura', 'geus', 'golek', 'gunung', 'guru', 'hade/A', 'halaman',
  'hampura', 'handap', 'hareup/A', 'hari', 'hartos/A', 'hatur', 'haturnuhun', 'hayang', 'hayu', 'henteu',
  'hidup', 'hiji', 'hirup/A', 'ieu', 'imah/A', 'indit', 'indung', 'inget/NDA', 'isuk', 'itu',
  'jadi/NDA', 'jaga/NDA', 'jalan/NDA', 'jalma', 'jam', 'jang', 'jauh', 'jawa', 'jelas/NDA',
  'jelema', 'jeung', 'jiga', 'judul/A', 'kabeh', 'kacida', 'kadang', 'kagungan', 'kahiji',
  'kahirupan', 'kalawan', 'kalimah', 'kampus', 'kamus', 'kana', 'kantor', 'kanyaho', 'keneh',
  'kertas', 'keur', 'kieu', 'kirang', 'kirim/NDA', 'kitu', 'kolot', 'kota', 'ku', 'kudu',
  'kulawarga', 'kumpul/NDA', 'kumaha', 'urang', 'lain', 'laku/NDA', 'lamun', 'lantaran',
  'layang', 'leuwih', 'leutik', 'lima', 'loba', 'luhur', 'lumangsung', 'maca', 'mah', 'maneh/A',
  'mangga', 'mangrupa', 'manusa', 'masarakat', 'masuk', 'matak', 'meureun', 'milu', 'mimiti/A',
  'moal', 'mugia', 'mulih', 'mun', 'murid', 'naha', 'naon', 'nagara', 'ngaran/A', 'ngartos',
  'ngawitan', 'ngirim', 'ngumpulkeun', 'nulis/A', 'nuhun', 'nyaeta', 'nyaho', 'nyarios',
  'nyieun', 'oge', 'omat', 'opat', 'pada', 'pisan', 'p체', 'pamingpin', 'panitia', 'panto',
  'para', 'parantos', 'pasti', 'patali', 'pihak', 'pikeun', 'pilih/NDA', 'pinjam/NDA',
  'poe', 'pramuka', 'pribadi', 'puguh', 'pun', 'rupa/A', 'ruang', 'sabab', 'sabaraha',
  'sabudeureun', 'sadaya/A', 'saha', 'sanes', 'sanggeus', 'sangkan', 'sapertos', 'saperti',
  'sarerea', 'sareng', 'sarua', 'sarta', 'sasih', 'satu', 'saur', 'sawah', 'sakola', 'salaku',
  'salamet', 'salawasna', 'samemeh', 'sampurasun', 'sanaos', 'sarta', 'sawala', 'sejen',
  'seueur', 'simkuring', 'simpen/NDA', 'sok', 'sore', 'suci', 'sunda', 'supados', 'surat/A',
  'tapi', 'taros/NDA', 'tiasa', 'tilu', 'tempat/A', 'teu', 'ti', 'tina', 'tingali/NDA',
  'tuluy', 'tulis/NDA', 'tulisan/A', 'tur', 'ulah', 'umum', 'unggal', 'upami', 'urang',
  'usaha/A', 'utama', 'waktu', 'warga', 'warta', 'wengi', 'wilujeng', 'wungkul', 'nya'
];

const ES_AFF = `SET UTF-8
TRY easirntoldcumpbgvyqhfzjxñáéíóúüEASIRNTOLDCUMPBGVYQHFZJXÑÁÉÍÓÚÜ
SFX S Y 2
SFX S 0 s [aeiouáéíóú]
SFX S 0 es [^aeiouáéíóú]
SFX M Y 2
SFX M 0 mente a
SFX M o amente o
`;

const ES_WORDS: string[] = [
  'a', 'abierto/S', 'académico/S', 'acción/S', 'acceso/S', 'activo/S', 'actividad/S', 'actual/S',
  'acuerdo/S', 'además', 'administración', 'agua/S', 'ahora', 'al', 'algo', 'alguno/S', 'allí',
  'alto/S', 'ambiente/S', 'ambos', 'análisis', 'añadir', 'año/S', 'ante', 'anterior/S', 'antes',
  'aplicación/S', 'aplicar', 'apoyo', 'aprender', 'aquel', 'aquí', 'archivo/S', 'área/S', 'arte/S',
  'artículo/S', 'así', 'aspecto/S', 'asunto/S', 'atención', 'aun', 'aunque', 'autor/S', 'avance/S',
  'ayuda/S', 'ayudar', 'azul/S', 'bajo/S', 'base/S', 'bien/S', 'blanco/S', 'bloque/S', 'borrar',
  'botón/S', 'bueno/S', 'buscar', 'búsqueda/S', 'cabeza', 'cada', 'calidad', 'cambiar', 'cambio/S',
  'camino/S', 'campo/S', 'canal/S', 'cantidad/S', 'capacidad/S', 'capítulo/S', 'carácter/S',
  'cargar', 'cargo/S', 'carta/S', 'casa/S', 'casi', 'caso/S', 'categoría/S', 'causa/S', 'celda/S',
  'central/S', 'centro/S', 'cerca', 'cerrar', 'ciencia/S', 'cierto/SM', 'cinco', 'cita/S',
  'ciudad/S', 'claro/SM', 'clase/S', 'clave/S', 'cliente/S', 'código/S', 'colaboración/S',
  'colaborador/S', 'color/S', 'columna/S', 'comentario/S', 'comenzar', 'como', 'cómo', 'compartir',
  'compañía/S', 'completo/SM', 'comprender', 'común/S', 'comunicación/S', 'comunidad/S', 'con',
  'concepto/S', 'condición/S', 'configuración/S', 'conjunto/S', 'conocer', 'conocimiento/S',
  'consejo/S', 'considerar', 'construir', 'consulta/S', 'contacto/S', 'contener', 'contenido/S',
  'contexto/S', 'contra', 'control/S', 'convertir', 'copia/S', 'copiar', 'correcto/SM', 'correo/S',
  'cortar', 'cosa/S', 'crear', 'crecimiento', 'creer', 'criterio/S', 'cual/S', 'cualquier',
  'cuando', 'cuanto/S', 'cuatro', 'cuenta/S', 'cuerpo/S', 'cuestión/S', 'cultura/S', 'curso/S',
  'dar', 'dato/S', 'de', 'deber', 'decidir', 'decir', 'decisión/S', 'defecto/S', 'definir',
  'dejar', 'del', 'demás', 'dentro', 'departamento/S', 'derecho/S', 'desarrollo/S', 'desde',
  'después', 'detalle/S', 'día/S', 'diagrama/S', 'diario/S', 'dibujo/S', 'diccionario/S',
  'dicho/S', 'diferente/S', 'difícil/S', 'digital/S', 'dimensión/S', 'dinero', 'dirección/S',
  'directo/SM', 'director/S', 'diseño/S', 'disponible/S', 'distinto/S', 'diverso/S', 'división/S',
  'doble/S', 'documento/S', 'donde', 'dos', 'durante', 'e', 'economía', 'edición/S', 'editor/S',
  'educación', 'efecto/S', 'ejemplo/S', 'el', 'elección', 'elemento/S', 'ella/S', 'ello/S',
  'embargo', 'empezar', 'empresa/S', 'en', 'encontrar', 'energía', 'enlace/S', 'entender',
  'entonces', 'entrada/S', 'entrar', 'entre', 'enviar', 'equipo/S', 'error/S', 'es', 'esa/S',
  'escala/S', 'escribir', 'escrito/S', 'escritorio/S', 'escuela/S', 'ese/S', 'eso/S', 'espacio/S',
  'especial/SM', 'específico/S', 'esperar', 'esta/S', 'establecer', 'estado/S', 'estadística/S',
  'estar', 'este/S', 'estilo/S', 'esto/S', 'estrategia/S', 'estructura/S', 'estudiante/S',
  'estudio/S', 'etapa/S', 'evaluación/S', 'evento/S', 'evitar', 'exacto/SM', 'existe', 'éxito/S',
  'experiencia/S', 'explicar', 'exportar', 'expresión/S', 'exterior/S', 'fácil/SM', 'factor/S',
  'facultad/S', 'falta/S', 'familia/S', 'fase/S', 'favor/S', 'fecha/S', 'figura/S', 'fijar',
  'fila/S', 'fin/S', 'final/SM', 'físico/S', 'flujo/S', 'fondo/S', 'forma/S', 'formación',
  'formato/S', 'fórmula/S', 'formulario/S', 'foto/S', 'fuente/S', 'fuera', 'fuerte/S', 'función/S',
  'fundamental/S', 'futuro/S', 'general/SM', 'generar', 'gente/S', 'gestión', 'global/S',
  'gobierno/S', 'gráfico/S', 'gran', 'grande/S', 'gratis', 'grupo/S', 'guardar', 'guía/S',
  'haber', 'hacer', 'hacia', 'hallar', 'hasta', 'hay', 'hecho/S', 'herramienta/S', 'historia/S',
  'hoja/S', 'hola', 'hombre/S', 'hora/S', 'hoy', 'humano/S', 'idea/S', 'idioma/S', 'igual/S',
  'imagen/S', 'importante/S', 'importar', 'imprimir', 'incluir', 'incluso', 'indicar', 'índice/S',
  'información', 'informe/S', 'iniciar', 'inicio/S', 'insertar', 'institución/S', 'integración',
  'interés/S', 'interior/S', 'internacional/S', 'interno/S', 'internet', 'investigación/S', 'ir',
  'izquierdo/S', 'joven/S', 'junto/S', 'la/S', 'lado/S', 'largo/S', 'le/S', 'lectura/S', 'leer',
  'lengua/S', 'lenguaje/S', 'letra/S', 'ley/S', 'libertad', 'libre/S', 'libro/S', 'límite/S',
  'línea/S', 'lista/S', 'llamar', 'llegar', 'llevar', 'lo/S', 'local/S', 'lograr', 'lugar/S',
  'luz', 'madre/S', 'mal/S', 'manera/S', 'mano/S', 'mantener', 'mapa/S', 'marco/S', 'margen/S',
  'más', 'materia/S', 'material/S', 'matriz/S', 'mayor/S', 'mayoría', 'mediante', 'medida/S',
  'medio/S', 'mejor/S', 'mejorar', 'memoria/S', 'menor/S', 'menos', 'mensaje/S', 'menú/S',
  'mercado/S', 'mes/S', 'mesa/S', 'meta/S', 'método/S', 'mi/S', 'miembro/S', 'mientras', 'mil',
  'mismo/S', 'mitad', 'modelo/S', 'moderno/S', 'modificar', 'modo/S', 'momento/S', 'mostrar',
  'motivo/S', 'movimiento/S', 'mucho/S', 'mujer/S', 'mundo/S', 'muy', 'nacional/S', 'nada',
  'nadie', 'natural/SM', 'naturaleza', 'necesario/S', 'necesidad/S', 'necesitar', 'negocio/S',
  'negro/S', 'ni', 'ninguno/S', 'nivel/S', 'no', 'noche/S', 'nombre/S', 'norma/S', 'normal/SM',
  'nosotros', 'nota/S', 'noticia/S', 'nuevo/S', 'número/S', 'nunca', 'o', 'objetivo/S', 'objeto/S',
  'obra/S', 'obtener', 'ocasión/S', 'ocho', 'oficial/S', 'oficina/S', 'ofrecer', 'opción/S',
  'operación/S', 'orden/S', 'organización/S', 'origen/S', 'original/S', 'otro/S', 'padre/S',
  'pagar', 'página/S', 'país/S', 'palabra/S', 'panel/S', 'papel/S', 'para', 'parecer', 'párrafo/S',
  'parte/S', 'participación', 'particular/SM', 'partir', 'pasado/S', 'pasar', 'paso/S', 'paz',
  'pedir', 'pensar', 'pequeño/S', 'perder', 'perfil/S', 'período/S', 'permitir', 'pero',
  'persona/S', 'personal/SM', 'peso/S', 'pie/S', 'plan/S', 'planta/S', 'plataforma/S', 'plazo/S',
  'poco/S', 'poder', 'política/S', 'político/S', 'poner', 'por', 'porque', 'posible/S',
  'posición/S', 'práctica/S', 'práctico/S', 'precio/S', 'preciso/SM', 'preferencia/S', 'pregunta/S',
  'prensa', 'preparar', 'presencia', 'presentación/S', 'presentar', 'presente/S', 'presidente/S',
  'presión', 'primero/S', 'principal/SM', 'principio/S', 'privado/S', 'problema/S', 'proceso/S',
  'producción', 'producir', 'producto/S', 'profesional/S', 'profesor/S', 'programa/S', 'progreso',
  'propio/S', 'proponer', 'propuesta/S', 'protección', 'proyecto/S', 'prueba/S', 'público/S',
  'publicación/S', 'publicar', 'pueblo/S', 'puerta/S', 'pues', 'puesto/S', 'punto/S', 'que',
  'qué', 'quedar', 'querer', 'quien/S', 'quién/S', 'quizás', 'rápido/SM', 'razón/S', 'real/SM',
  'realidad/S', 'realizar', 'recibir', 'reciente/S', 'reconocer', 'recordar', 'recurso/S',
  'red/S', 'reducir', 'referencia/S', 'región/S', 'registro/S', 'regla/S', 'relación/S',
  'reporte/S', 'representar', 'requerir', 'resolver', 'respecto', 'responder', 'respuesta/S',
  'resto/S', 'resultado/S', 'resumen/S', 'reunión/S', 'revisión/S', 'revista/S', 'riesgo/S',
  'rojo/S', 'saber', 'sacar', 'sala/S', 'salida/S', 'salir', 'salud', 'se', 'sección/S',
  'sector/S', 'seguir', 'según', 'segundo/S', 'seguridad', 'seguro/SM', 'seis', 'selección/S',
  'seleccionar', 'semana/S', 'sencillo/S', 'sentido/S', 'señalar', 'señor/S', 'ser', 'serie/S',
  'servicio/S', 'servir', 'sesión/S', 'si', 'sí', 'siete', 'siglo/S', 'significar', 'siguiente/S',
  'similar/S', 'simple/SM', 'sin', 'sino', 'sistema/S', 'sitio/S', 'situación/S', 'sobre',
  'social/S', 'sociedad/S', 'software', 'solamente', 'solo/SM', 'solución/S', 'su/S', 'subir',
  'suceder', 'suelo/S', 'suficiente/S', 'superior/S', 'suponer', 'sur', 'tabla/S', 'tal/S',
  'tamaño/S', 'también', 'tampoco', 'tan', 'tanto/S', 'tarde/S', 'tarea/S', 'técnica/S',
  'técnico/S', 'tecnología/S', 'tema/S', 'tener', 'teoría/S', 'tercero/S', 'término/S', 'tesis',
  'texto/S', 'tiempo/S', 'tierra/S', 'tipo/S', 'título/S', 'todavía', 'todo/S', 'tomar',
  'total/SM', 'trabajar', 'trabajo/S', 'traer', 'tratar', 'través', 'tres', 'tu/S', 'último/S',
  'un/S', 'una/S', 'único/SM', 'unidad/S', 'unión', 'universidad/S', 'uno/S', 'usar', 'uso/S',
  'usuario/S', 'útil/S', 'utilizar', 'valor/S', 'varios', 'veces', 'ver', 'verdad/S',
  'verdadero/S', 'verde/S', 'versión/S', 'vez', 'vía/S', 'vida/S', 'viejo/S', 'vista/S',
  'vivir', 'volumen/S', 'volver', 'voz', 'web', 'y', 'ya', 'yo', 'zona/S'
];

const FR_AFF = `SET UTF-8
TRY esaitnrulodcpmévqfbghjxèêàâùûîïôœçESAITNRULODCPMÉVQFBGHJXÈÊÀÂÙÛÎÏÔŒÇ-'
SFX S Y 2
SFX S 0 s [^sxz]
SFX S 0 x [au]
`;

const FR_WORDS: string[] = [
  'à', 'académique/S', 'accès', 'action/S', 'actif/S', 'activité/S', 'actuel/S', 'adresse/S',
  'affaire/S', 'afficher', 'afin', 'âge/S', 'aide/S', 'aider', 'ainsi', 'ajouter', 'alignement/S',
  'aller', 'alors', 'analyse/S', 'an/S', 'année/S', 'aperçu/S', 'application/S', 'appliquer',
  'apporter', 'apprendre', 'après', 'arbre/S', 'architecture/S', 'archive/S', 'argent', 'article/S',
  'aspect/S', 'assez', 'aucun/S', 'au', 'aujourd', 'aussi', 'auteur/S', 'auto', 'autour', 'autre/S',
  'aux', 'avant', 'avec', 'avenir', 'avoir', 'base/S', 'bas/S', 'beau/S', 'beaucoup', 'besoin/S',
  'bibliographie/S', 'bien/S', 'bientôt', 'blanc/S', 'bleu/S', 'bloc/S', 'bloquer', 'bon/S',
  'bonjour', 'bordure/S', 'bouton/S', 'bureau/S', 'but/S', 'cadre/S', 'calcul/S', 'campagne/S',
  'capacité/S', 'car', 'caractère/S', 'carte/S', 'cas', 'catégorie/S', 'cause/S', 'ce/S',
  'cela', 'cellule/S', 'celui', 'cent/S', 'central/S', 'centre/S', 'cependant', 'certain/S',
  'ces', 'cet', 'cette', 'chacun', 'chaîne/S', 'champ/S', 'chance/S', 'changement/S', 'changer',
  'chaque', 'chapitre/S', 'charger', 'graphique/S', 'chat/S', 'chercher', 'choix', 'chose/S',
  'chiffre/S', 'cinq', 'citation/S', 'citer', 'clair/S', 'classe/S', 'clé/S', 'client/S',
  'cliquer', 'code/S', 'collaborateur/S', 'collaboration/S', 'collaboratif/S', 'collection/S',
  'colonne/S', 'combien', 'comme', 'commencer', 'comment', 'commentaire/S', 'commun/S',
  'communication/S', 'communauté/S', 'compagnie/S', 'comparer', 'complet/S', 'comprendre',
  'compte/S', 'concept/S', 'conclusion/S', 'condition/S', 'conférence/S', 'configuration/S',
  'confirmer', 'connaissance/S', 'connaître', 'connexion/S', 'conseil/S', 'considérer',
  'construire', 'contact/S', 'contenir', 'contenu/S', 'contexte/S', 'continuer', 'contre',
  'contrôle/S', 'convertir', 'copie/S', 'copier', 'corps', 'correct/S', 'corriger', 'côté/S',
  'couleur/S', 'couper', 'courant/S', 'cours', 'court/S', 'coût/S', 'couverture/S', 'création/S',
  'créer', 'critère/S', 'croire', 'culture/S', 'curseur/S', 'dans', 'date/S', 'davantage', 'de',
  'début/S', 'décider', 'décision/S', 'défaut/S', 'définir', 'définition/S', 'déjà', 'delà',
  'demande/S', 'demander', 'depuis', 'dernier/S', 'des', 'description/S', 'design', 'dessin/S',
  'dessous', 'dessus', 'détail/S', 'deux', 'devant', 'développement/S', 'développer', 'devenir',
  'devoir', 'diagramme/S', 'dictionnaire/S', 'différence/S', 'différent/S', 'difficile/S',
  'dimension/S', 'dire', 'direct/S', 'direction/S', 'directeur/S', 'discours', 'discussion/S',
  'disponible/S', 'disposition/S', 'distance/S', 'divers', 'division/S', 'dix', 'document/S',
  'documentation/S', 'domaine/S', 'donc', 'donnée/S', 'donner', 'dont', 'dossier/S', 'double/S',
  'droit/S', 'du', 'durant', 'eau/S', 'échange/S', 'échelle/S', 'école/S', 'économie/S',
  'écouter', 'écran/S', 'écrire', 'écrit/S', 'écriture/S', 'éditeur/S', 'édition/S', 'éducation',
  'effet/S', 'également', 'élément/S', 'élève/S', 'elle/S', 'email/S', 'en', 'encore', 'endroit/S',
  'énergie/S', 'enfant/S', 'enfin', 'enregistrer', 'ensemble/S', 'ensuite', 'entendre', 'entier/S',
  'entre', 'entrée/S', 'entrer', 'entreprise/S', 'environnement/S', 'envoyer', 'équipe/S',
  'erreur/S', 'espace/S', 'espèce/S', 'espérer', 'esprit/S', 'essayer', 'est', 'et', 'établir',
  'étape/S', 'état/S', 'étude/S', 'étudiant/S', 'étudier', 'évaluation/S', 'événement/S',
  'éviter', 'exact/S', 'exemple/S', 'exister', 'expérience/S', 'expliquer', 'exporter',
  'expression/S', 'extérieur/S', 'face/S', 'facile/S', 'façon/S', 'facteur/S', 'faire', 'fait/S',
  'falloir', 'famille/S', 'faute/S', 'faux', 'femme/S', 'fenêtre/S', 'fermer', 'feuille/S',
  'fichier/S', 'figure/S', 'fil/S', 'fin/S', 'final/S', 'fois', 'fonction/S', 'fond/S',
  'force/S', 'format/S', 'formation/S', 'forme/S', 'former', 'formule/S', 'formulaire/S',
  'fort/S', 'fournir', 'français/S', 'fréquence/S', 'futur/S', 'gagner', 'garder', 'gauche/S',
  'général/S', 'générer', 'genre/S', 'gens', 'gestion', 'global/S', 'gouvernement/S', 'grand/S',
  'gratuit/S', 'grille/S', 'gros', 'groupe/S', 'guide/S', 'haut/S', 'hauteur/S', 'heure/S',
  'histoire/S', 'homme/S', 'hors', 'huit', 'humain/S', 'ici', 'idée/S', 'il/S', 'image/S',
  'important/S', 'importer', 'impossible/S', 'imprimer', 'inclure', 'indiquer', 'indice/S',
  'individu/S', 'information/S', 'initial/S', 'insérer', 'instant/S', 'institut/S', 'institution/S',
  'intégration/S', 'intérêt/S', 'intérieur/S', 'international/S', 'interne/S', 'internet',
  'introduction/S', 'jamais', 'jaune/S', 'je', 'jeu/S', 'jeune/S', 'joindre', 'jour/S',
  'journal/S', 'journée/S', 'juger', 'jusque', 'juste/S', 'la', 'là', 'laisser', 'langage/S',
  'langue/S', 'large/S', 'largeur/S', 'le', 'lecture/S', 'légal/S', 'lequel', 'les', 'lettre/S',
  'leur/S', 'libre/S', 'lien/S', 'lieu/S', 'ligne/S', 'limite/S', 'lire', 'liste/S', 'livre/S',
  'local/S', 'logiciel/S', 'loi/S', 'loin', 'long/S', 'longtemps', 'lors', 'lorsque', 'lui',
  'lumière/S', 'ma', 'machine/S', 'main/S', 'maintenant', 'maintenir', 'mais', 'maison/S',
  'maître/S', 'mal', 'manière/S', 'manquer', 'manuel/S', 'marche/S', 'marché/S', 'marge/S',
  'marquer', 'matière/S', 'matin/S', 'matrice/S', 'mauvais', 'max', 'maximum', 'me', 'meilleur/S',
  'membre/S', 'même/S', 'mémoire/S', 'mener', 'menu/S', 'merci', 'mère/S', 'message/S',
  'mesure/S', 'méthode/S', 'mettre', 'mieux', 'milieu/S', 'mille', 'million/S', 'min', 'minimum',
  'minute/S', 'mise/S', 'mission/S', 'mode/S', 'modèle/S', 'modération', 'moderne/S', 'modifier',
  'module/S', 'moi', 'moins', 'mois', 'moitié/S', 'moment/S', 'mon', 'monde/S', 'monsieur',
  'montrer', 'mot/S', 'moteur/S', 'mouvement/S', 'moyen/S', 'multiple/S', 'musique/S', 'national/S',
  'nature/S', 'naturel/S', 'nécessaire/S', 'neuf', 'ni', 'niveau/S', 'noir/S', 'nom/S', 'nombre/S',
  'nombreux', 'non', 'normal/S', 'norme/S', 'nos', 'note/S', 'notre', 'nous', 'nouveau/S',
  'nuit/S', 'numéro/S', 'objectif/S', 'objet/S', 'obtenir', 'occasion/S', 'œuvre/S', 'offrir',
  'on', 'onglet/S', 'option/S', 'or', 'ordre/S', 'organisation/S', 'original/S', 'ou', 'où',
  'oublier', 'oui', 'outil/S', 'ouvert/S', 'ouvrage/S', 'ouvrir', 'page/S', 'papier/S', 'par',
  'paragraphe/S', 'paraître', 'parce', 'parcours', 'pareil/S', 'parent/S', 'parfois', 'parler',
  'parmi', 'parole/S', 'part/S', 'partage/S', 'partager', 'parti/S', 'particulier/S', 'partie/S',
  'partir', 'pas', 'passage/S', 'passé/S', 'passer', 'payer', 'pays', 'pendant', 'penser',
  'perdre', 'père/S', 'période/S', 'permettre', 'personne/S', 'personnel/S', 'petit/S', 'peu',
  'peuple/S', 'peut', 'phase/S', 'photo/S', 'phrase/S', 'physique/S', 'pièce/S', 'pied/S',
  'place/S', 'placer', 'plan/S', 'plateforme/S', 'plein/S', 'plus', 'plusieurs', 'plutôt',
  'poids', 'point/S', 'police/S', 'politique/S', 'porter', 'poser', 'position/S', 'possible/S',
  'poste/S', 'pour', 'pourquoi', 'pourtant', 'pouvoir', 'pratique/S', 'précédent/S', 'précis/S',
  'préférence/S', 'premier/S', 'prendre', 'préparer', 'près', 'présence/S', 'présent/S',
  'présentation/S', 'présenter', 'président/S', 'presse/S', 'pression/S', 'prêt/S', 'preuve/S',
  'prévoir', 'principal/S', 'principe/S', 'privé/S', 'prix', 'problème/S', 'procédure/S',
  'processus', 'prochain/S', 'produire', 'produit/S', 'professeur/S', 'professionnel/S',
  'profil/S', 'programme/S', 'progrès', 'projet/S', 'proposer', 'proposition/S', 'propre/S',
  'propriété/S', 'protection/S', 'protéger', 'prouver', 'public/S', 'publication/S', 'publier',
  'puis', 'puisque', 'puissance/S', 'qualité/S', 'quand', 'quantité/S', 'quatre', 'que',
  'quel/S', 'quelque/S', 'question/S', 'qui', 'quitter', 'quoi', 'rapport/S', 'rappeler',
  'rapide/S', 'raison/S', 'réaliser', 'réalité/S', 'recevoir', 'recherche/S', 'rechercher',
  'reconnaître', 'réduire', 'réel/S', 'référence/S', 'réfléchir', 'regarder', 'région/S',
  'règle/S', 'règlement/S', 'relation/S', 'remarquer', 'remettre', 'remplacer', 'remplir',
  'rencontre/S', 'rencontrer', 'rendre', 'rentrer', 'répondre', 'réponse/S', 'reporter',
  'représenter', 'réseau/S', 'réserver', 'résoudre', 'respect/S', 'reste/S', 'rester',
  'résultat/S', 'résumé/S', 'retenir', 'retour/S', 'retourner', 'retrouver', 'réunion/S',
  'réussir', 'revenir', 'révision/S', 'revue/S', 'rien', 'risque/S', 'rôle/S', 'rouge/S',
  'route/S', 'rue/S', 'sa', 'salle/S', 'sans', 'santé', 'sauvegarder', 'savoir', 'scène/S',
  'science/S', 'scientifique/S', 'se', 'second/S', 'seconde/S', 'secret/S', 'section/S',
  'secteur/S', 'sécurité/S', 'selon', 'semaine/S', 'sembler', 'sens', 'sentir', 'sept',
  'série/S', 'sérieux', 'service/S', 'servir', 'ses', 'seul/S', 'seulement', 'si', 'siècle/S',
  'siège/S', 'signe/S', 'signifier', 'simple/S', 'situation/S', 'six', 'social/S', 'société/S',
  'soi', 'soir/S', 'soit', 'solution/S', 'somme/S', 'son', 'sont', 'sorte/S', 'sortie/S',
  'sortir', 'souhaiter', 'source/S', 'sous', 'souvent', 'spécial/S', 'spécifique/S', 'statistique/S',
  'statut/S', 'stratégie/S', 'structure/S', 'style/S', 'suivant/S', 'suivre', 'sujet/S',
  'supérieur/S', 'support/S', 'supprimer', 'sur', 'sûr/S', 'surface/S', 'surtout', 'symbole/S',
  'système/S', 'table/S', 'tableau/S', 'tâche/S', 'taille/S', 'tandis', 'tant', 'tard',
  'taux', 'technique/S', 'technologie/S', 'tel/S', 'télécharger', 'téléphone/S', 'temps',
  'tendre', 'tenir', 'tenter', 'terme/S', 'terminer', 'terrain/S', 'terre/S', 'test/S',
  'tête/S', 'texte/S', 'thème/S', 'théorie/S', 'thèse/S', 'tirer', 'titre/S', 'toi', 'ton',
  'total/S', 'toucher', 'toujours', 'tour/S', 'tourner', 'tous', 'tout/S', 'toute/S', 'trace/S',
  'tradition/S', 'traduire', 'trait/S', 'traitement/S', 'traiter', 'transformer', 'travail',
  'travailler', 'travers', 'très', 'trois', 'trop', 'trouver', 'tu', 'type/S', 'un/S', 'une/S',
  'unique/S', 'unité/S', 'université/S', 'usage/S', 'user', 'utilisateur/S', 'utiliser',
  'utile/S', 'valeur/S', 'variable/S', 'veiller', 'venir', 'vent/S', 'vérité/S', 'vers',
  'version/S', 'vert/S', 'via', 'vide/S', 'vidéo/S', 'vie/S', 'vieux', 'ville/S', 'vingt',
  'visage/S', 'visible/S', 'vision/S', 'visite/S', 'visuel/S', 'vite', 'vitesse/S', 'vivre',
  'voici', 'voie/S', 'voilà', 'voir', 'voisin/S', 'voiture/S', 'voix', 'volume/S', 'votre',
  'vouloir', 'vous', 'voyage/S', 'vrai/S', 'vraiment', 'vu', 'vue/S', 'web', 'y', 'yeux', 'zone/S'
];

const DE_AFF = `SET UTF-8
TRY esijanrtolcdugmphbyfvkwzäöüßESIJANRTOLCDUGMPHBYFVKWZÄÖÜ
SFX S Y 3
SFX S 0 n [e]
SFX S 0 en [^e]
SFX S 0 s .
`;

const DE_WORDS: string[] = [
  'ab', 'aber', 'Abschnitt/S', 'Adresse/S', 'ähnlich', 'akademisch/S', 'Aktion/S', 'aktiv/S',
  'Aktivität/S', 'aktuell/S', 'alle/S', 'allein', 'allerdings', 'allgemein/S', 'als', 'also',
  'alt/S', 'am', 'an', 'Analyse/S', 'andere/S', 'ändern', 'Änderung/S', 'Anfang', 'anfangen',
  'Anforderung/S', 'Angebot/S', 'Angst', 'Anhang', 'anklicken', 'Anlage/S', 'anmelden',
  'Anwendung/S', 'Anzahl', 'anzeigen', 'Arbeit/S', 'arbeiten', 'Archiv/S', 'Art/S', 'Artikel/S',
  'Aspekt/S', 'auch', 'auf', 'Aufgabe/S', 'Aufnahme/S', 'aufnehmen', 'Auge/S', 'aus', 'Ausdruck',
  'Ausgabe/S', 'Auswahl', 'auswählen', 'auto', 'automatisch/S', 'Autor/S', 'bald', 'Basis',
  'bauen', 'Baum', 'beachten', 'bearbeiten', 'Bearbeitung', 'Bedeutung/S', 'Bedingung/S',
  'beginnen', 'Begriff/S', 'bei', 'beide/S', 'Beim', 'beim', 'Beispiel/S', 'Beitrag/S',
  'bekannt', 'bekommen', 'benutzen', 'Benutzer/S', 'Bereich/S', 'bereit/S', 'bereits', 'Bericht/S',
  'Beruf/S', 'beschreiben', 'Beschreibung/S', 'besser', 'bestehen', 'bestimmt/S', 'Besuch',
  'betrachten', 'Betrieb/S', 'Bewegung/S', 'Beweis', 'Beziehung/S', 'Bibliographie', 'Bibliothek/S',
  'bieten', 'Bild/S', 'bilden', 'Bildschirm/S', 'bis', 'bisher', 'bitte', 'Blatt', 'bleiben',
  'Blick', 'Block', 'blockieren', 'blau/S', 'Boden', 'breit/S', 'Breite', 'Brief/S', 'bringen',
  'Buch/S', 'Bürger/S', 'Büro/S', 'Chance/S', 'Charakter', 'Chat', 'Code/S', 'Computer/S',
  'da', 'dabei', 'dadurch', 'dafür', 'dagegen', 'daher', 'damals', 'damit', 'danach', 'Dank',
  'dann', 'darauf', 'daraus', 'darin', 'darstellen', 'Darstellung', 'darüber', 'darum', 'das',
  'dass', 'Datei/S', 'Daten', 'Datenbank/S', 'Datum', 'Dauer', 'dauern', 'davon', 'dazu',
  'dein/S', 'dem', 'den', 'denken', 'denn', 'der', 'deren', 'des', 'deshalb', 'Design',
  'Detail/S', 'deutlich', 'deutsch/S', 'Deutschland', 'Diagramm/S', 'Dialog/S', 'dich', 'die',
  'dienen', 'Dienst/S', 'dies/S', 'diese/S', 'dieser', 'dieses', 'digital/S', 'Ding/S', 'direkt/S',
  'Dir', 'dir', 'Diskussion/S', 'doch', 'Dokument/S', 'Dokumentation/S', 'doppelt/S', 'dort',
  'drei', 'dritten', 'Druck', 'drucken', 'du', 'dunkel', 'durch', 'dürfen', 'ebenso', 'echt/S',
  'Ecke/S', 'Editor/S', 'Effekt/S', 'eigen/S', 'eigentlich', 'ein/S', 'einander', 'einfach/S',
  'einfügen', 'Einheit/S', 'einige/S', 'einmal', 'Einrichtung/S', 'Einsatz', 'Einstellung/S',
  'einzeln/S', 'Element/S', 'Eltern', 'Empfänger/S', 'Ende', 'enden', 'endlich', 'Energie/S',
  'eng', 'enthalten', 'entlang', 'entscheiden', 'Entscheidung/S', 'entsprechen', 'entstehen',
  'entwickeln', 'Entwicklung/S', 'er', 'Erfahrung/S', 'Erfolg/S', 'erfolgreich/S', 'erforderlich/S',
  'erfüllen', 'Ergebnis/S', 'erhalten', 'erhöhen', 'erinnern', 'erkennen', 'erklären', 'Erklärung/S',
  'erlauben', 'erleben', 'ermöglichen', 'erreichen', 'erscheinen', 'ersetzen', 'erst/S',
  'erstellen', 'erwarten', 'erzählen', 'es', 'etwa', 'etwas', 'euch', 'euer', 'Europa',
  'eventuell', 'existieren', 'Export', 'exportieren', 'Fach', 'Fähigkeit/S', 'fahren', 'Faktor/S',
  'Fakultät/S', 'Fall', 'fallen', 'falls', 'falsch/S', 'Familie/S', 'Farbe/S', 'fast', 'fehlen',
  'Fehler/S', 'fein', 'Feld/S', 'Fenster/S', 'fern', 'fertig', 'fest/S', 'festlegen', 'Figur/S',
  'Filter/S', 'finden', 'Firma', 'flach', 'Fläche/S', 'folgen', 'Folge/S', 'Folie/S', 'fordern',
  'Förderung', 'Form/S', 'Format/S', 'formatieren', 'Formel/S', 'Formular/S', 'Forschung/S',
  'fort', 'Foto/S', 'Frage/S', 'fragen', 'Frau/S', 'frei/S', 'Freiheit', 'fremd/S', 'Freude',
  'Freund/S', 'früh/S', 'führen', 'Führung', 'fünf', 'Funktion/S', 'für', 'Fuß', 'Fußzeile/S',
  'ganz/S', 'gar', 'Gast', 'geben', 'Gebiet/S', 'Gebrauch', 'Gedanke/S', 'Gefahr/S', 'gefallen',
  'gegen', 'Gegenteil', 'gegenüber', 'Gegenwart', 'gehen', 'gehören', 'Geist', 'gelb/S', 'Geld',
  'Gelegenheit/S', 'gelten', 'gemeinsam/S', 'Gemeinschaft/S', 'genau/S', 'genug', 'gerade',
  'Gerät/S', 'gern', 'gesamt/S', 'Geschäft/S', 'geschehen', 'Geschichte/S', 'Gesellschaft/S',
  'Gesetz/S', 'Gesicht', 'Gespräch/S', 'Gestalt', 'gestalten', 'gestern', 'gesund', 'Gesundheit',
  'gewinnen', 'gewiss/S', 'Gitter', 'glauben', 'gleich/S', 'gleichzeitig', 'global/S', 'Glück',
  'Grafik/S', 'Grenze/S', 'groß/S', 'Größe/S', 'grün/S', 'Grund', 'Grundlage/S', 'Gruppe/S',
  'gültig/S', 'gut/S', 'haben', 'halb/S', 'Hälfte', 'halten', 'Hand', 'handeln', 'Handlung/S',
  'häufig/S', 'Haupt', 'Haus', 'heben', 'heiß', 'heißen', 'helfen', 'hell', 'her', 'heraus',
  'Herr/S', 'herstellen', 'herunterladen', 'Herz', 'heute', 'hier', 'Hilfe/S', 'Himmel', 'hin',
  'hinaus', 'hinter', 'Hintergrund', 'Hinweis/S', 'hinzufügen', 'hoch', 'hoffen', 'Höhe',
  'holen', 'hören', 'ich', 'Idee/S', 'ihm', 'ihn', 'ihnen', 'ihr/S', 'im', 'immer', 'Import',
  'importieren', 'in', 'indem', 'Index', 'individuell/S', 'Information/S', 'Inhalt/S', 'innerhalb',
  'ins', 'insbesondere', 'insgesamt', 'Institut/S', 'Integration', 'Interesse/S', 'international/S',
  'Internet', 'inzwischen', 'irgendwie', 'ist', 'ja', 'Jahr/S', 'je', 'jede/S', 'jeder', 'jedes',
  'jedoch', 'jemand', 'jetzt', 'jeweils', 'Journal/S', 'Jugend', 'jung/S', 'Kampf', 'Kanal/S',
  'Kapitel/S', 'Karte/S', 'Kategorie/S', 'kaufen', 'kaum', 'kein/S', 'kennen', 'Kenntnis/S',
  'Kind/S', 'klar/S', 'Klasse/S', 'klein/S', 'klicken', 'Kunde/S', 'Kollege/S', 'Kombination/S',
  'kommen', 'Kommentar/S', 'Kommunikation', 'komplett/S', 'Konferenz/S', 'Konfiguration/S',
  'können', 'Kontakt/S', 'Kontext', 'Kontrolle/S', 'Konzept/S', 'Kopf', 'Kopfzeile/S', 'Kopie/S',
  'kopieren', 'Körper/S', 'korrekt/S', 'Korrektur/S', 'Kosten', 'Kraft', 'Kreis/S', 'Krieg',
  'Kritik', 'Kultur/S', 'Kunst', 'Kurs/S', 'kurz/S', 'lachen', 'Lage/S', 'Land', 'lang/S',
  'lange', 'Länge', 'langsam', 'lassen', 'laufen', 'laut', 'Layout/S', 'Leben/S', 'leben',
  'lediglich', 'leer/S', 'legen', 'Lehrer/S', 'leicht/S', 'leider', 'leisten', 'Leistung/S',
  'leiten', 'Leiter/S', 'Leitung', 'lernen', 'lesen', 'Leser/S', 'letzt/S', 'Leute', 'Licht',
  'Liebe', 'lieben', 'liefern', 'liegen', 'Linie/S', 'Link/S', 'links', 'Liste/S', 'Literatur',
  'lokal/S', 'löschen', 'lösen', 'Lösung/S', 'Luft', 'machen', 'Macht', 'Mädchen', 'mal',
  'man', 'manche/S', 'manchmal', 'Mangel', 'Mann', 'manuell/S', 'Marke/S', 'markieren',
  'Markt', 'Maß', 'Masse/S', 'Maßnahme/S', 'Material', 'Mathematik', 'Matrix', 'maximal',
  'Medien', 'mehr', 'mehrere', 'Meinung/S', 'meist/S', 'meisten', 'melden', 'Menge/S', 'Mensch/S',
  'Menü/S', 'merken', 'Merkmal/S', 'messen', 'Methode/S', 'mich', 'mir', 'mit', 'Mitarbeiter/S',
  'Mitglied/S', 'Mitte', 'Mittel/S', 'mittels', 'Modell/S', 'modern/S', 'Modus', 'mögen',
  'möglich/S', 'Möglichkeit/S', 'Moment/S', 'Monat/S', 'morgen', 'Motiv/S', 'Musik', 'müssen',
  'Muster/S', 'Mutter', 'nach', 'nachdem', 'Nachricht/S', 'nächst/S', 'Nacht', 'nah/S', 'Nähe',
  'Name/S', 'nämlich', 'Natur', 'natürlich/S', 'Navigation', 'neben', 'nehmen', 'nein', 'nennen',
  'Netz/S', 'Netzwerk/S', 'neu/S', 'nicht', 'nichts', 'nie', 'niedrig/S', 'niemand', 'nimmt',
  'Niveau', 'noch', 'normal/S', 'Norm/S', 'Notiz/S', 'notwendig/S', 'Nummer/S', 'nun', 'nur',
  'nutzen', 'Nutzer/S', 'Nutzung', 'ob', 'oben', 'Oberfläche/S', 'Objekt/S', 'obwohl', 'oder',
  'offen/S', 'öffentlich/S', 'öffnen', 'oft', 'ohne', 'online', 'Operation/S', 'Option/S',
  'Ordner/S', 'Ordnung/S', 'Organisation/S', 'organisieren', 'Original/S', 'Ort/S', 'Paar',
  'Papier', 'Paragraph/S', 'Parameter/S', 'Partner/S', 'passen', 'passieren', 'Person/S',
  'persönlich/S', 'Pfad/S', 'Phase/S', 'Physik', 'Plan/S', 'planen', 'Plattform/S', 'Platz',
  'plötzlich', 'Politik', 'politisch/S', 'Position/S', 'positiv/S', 'Post', 'praktisch/S',
  'Praxis', 'Preis/S', 'Presse', 'Prinzip', 'privat/S', 'pro', 'Problem/S', 'Produkt/S',
  'Produktion', 'Professor/S', 'Profil/S', 'Programm/S', 'Projekt/S', 'Prozess/S', 'prüfen',
  'Prüfung/S', 'Publikation/S', 'Publikum', 'Punkt/S', 'Qualität/S', 'Quelle/S', 'Rahmen/S',
  'Rand', 'rasch', 'Rat', 'Raum', 'reagieren', 'real/S', 'Realität', 'rechnen', 'Rechnung/S',
  'Recht/S', 'recht/S', 'rechts', 'Rede/S', 'reden', 'reduzieren', 'Referenz/S', 'Regel/S',
  'regelmäßig', 'Regierung/S', 'Region/S', 'reich', 'Reihe/S', 'rein/S', 'Reise/S', 'relativ',
  'Rest', 'Resultat/S', 'richtig/S', 'Richtung/S', 'Risiko', 'Rolle/S', 'rot/S', 'Rücken',
  'Rücksicht', 'rufen', 'Ruhe', 'rund', 'Sache/S', 'sagen', 'sammeln', 'Sammlung/S', 'Satz',
  'schaffen', 'schauen', 'scheinen', 'schicken', 'schieben', 'schlecht/S', 'schließen',
  'schließlich', 'Schluss', 'Schlüssel/S', 'schmal', 'schnell/S', 'schon', 'schön/S', 'schreiben',
  'Schreiben/S', 'Schrift/S', 'Schritt/S', 'Schule/S', 'Schüler/S', 'Schutz', 'schützen',
  'schwarz/S', 'schwer/S', 'schwierig/S', 'sechs', 'Seele', 'sehen', 'sehr', 'sein/S', 'seit',
  'seitdem', 'Seite/S', 'Sekunde/S', 'selber', 'selbst', 'selten', 'senden', 'Serie/S',
  'etzen', 'setzen', 'sich', 'sicher/S', 'Sicherheit', 'sichtbar', 'sie', 'Sie', 'sieben',
  'sieht', 'Signal/S', 'Sinn', 'Situation/S', 'Sitz/S', 'sitzen', 'Skala', 'so', 'sobald',
  'Software', 'sofort', 'sogar', 'Sohn', 'solange', 'solch/S', 'sollen', 'Sommer', 'sondern',
  'Sonne', 'sonst', 'Sorge/S', 'sorgen', 'sowie', 'sowohl', 'sozial/S', 'Spalte/S', 'spät/S',
  'später', 'speichern', 'Speicher', 'Spiel/S', 'spielen', 'Sprache/S', 'sprechen', 'Staat/S',
  'Stadt', 'stammen', 'Stand', 'Standard/S', 'ständig/S', 'stark/S', 'Start', 'starten',
  'statt', 'stattfinden', 'Statistik/S', 'Status', 'stehen', 'steigen', 'Stelle/S', 'stellen',
  'Stellung', 'steuern', 'Stimme/S', 'stimmen', 'Stock', 'Stoff/S', 'stören', 'Strategie/S',
  'Straße/S', 'streichen', 'Streit', 'streng', 'Struktur/S', 'Stück/S', 'Student/S', 'Studie/S',
  'Studium', 'Stufe/S', 'Stunde/S', 'Suche', 'suchen', 'Symbol/S', 'System/S', 'Szene/S',
  'Tabelle/S', 'Tag/S', 'täglich/S', 'Tat', 'Tätigkeit/S', 'Tatsache/S', 'tatsächlich',
  'tausend', 'Team/S', 'Technik/S', 'technisch/S', 'Technologie/S', 'Teil/S', 'teilen',
  'teilnehmen', 'teilweise', 'Telefon/S', 'Temperatur', 'Termin/S', 'Test/S', 'testen',
  'teuer', 'Text/S', 'Thema', 'Themen', 'Theorie/S', 'These/S', 'tief/S', 'Tier/S', 'Tisch/S',
  'Titel/S', 'Tochter', 'Tod', 'Ton', 'total', 'tragen', 'treffen', 'treiben', 'trennen',
  'treten', 'trotz', 'trotzdem', 'tun', 'Tür/S', 'Typ/S', 'typisch/S', 'über', 'überall',
  'überhaupt', 'überlegen', 'übernehmen', 'überprüfen', 'übersetzen', 'Übersicht/S', 'übertragen',
  'überzeugen', 'übrig', 'übrigens', 'Uhr', 'um', 'Umfang', 'umfassen', 'Umgebung', 'umsetzen',
  'Umwelt', 'unabhängig', 'und', 'Universität/S', 'unser/S', 'uns', 'unten', 'unter', 'Unternehmen/S',
  'Unterricht', 'unterscheiden', 'Unterschied/S', 'unterstützen', 'Unterstützung', 'untersuchen',
  'Untersuchung/S', 'Ursache/S', 'Ursprung', 'Urteil/S', 'Vater', 'verändern', 'Veränderung/S',
  'Veranstaltung/S', 'Verantwortung', 'verbessern', 'Verbesserung/S', 'verbinden', 'Verbindung/S',
  'verfügbar/S', 'verfügen', 'Vergangenheit', 'Vergleich/S', 'vergleichen', 'Verhalten',
  'Verhältnis/S', 'verhindern', 'verkaufen', 'Verkehr', 'Verlag/S', 'verlangen', 'verlassen',
  'Verlauf', 'verlieren', 'Verlust/S', 'vermeiden', 'vermutlich', 'veröffentlichen', 'Veröffentlichung/S',
  'verpflichten', 'verschieden/S', 'verschwinden', 'Version/S', 'versprechen', 'Verständnis',
  'verstehen', 'Versuch/S', 'versuchen', 'verteilen', 'Vertrag/S', 'Vertrauen', 'vertreten',
  'Verwaltung', 'verwenden', 'Verwendung', 'verzichten', 'viel/S', 'vielleicht', 'vier',
  'voll/S', 'völlig', 'vollständig/S', 'vom', 'von', 'vor', 'vorhanden/S', 'vorher', 'Vorlage/S',
  'vorn', 'Vorschlag/S', 'vorschlagen', 'Vorschrift/S', 'Vorsitzende/S', 'vorstellen', 'Vorstellung/S',
  'Vorteil/S', 'Vortrag/S', 'vorwärts', 'wachsen', 'Wahl', 'wählen', 'wahr/S', 'während',
  'Wahrheit', 'wahrscheinlich', 'Wald', 'Wand', 'wann', 'warm', 'warten', 'warum', 'was',
  'Wasser', 'Webseite/S', 'Wechsel', 'wechseln', 'weder', 'Weg/S', 'wegen', 'weit/S', 'weiter/S',
  'weiterhin', 'welch/S', 'Welle/S', 'Welt', 'wenden', 'wenig/S', 'wenigstens', 'wenn', 'wer',
  'werden', 'Werk/S', 'Werkzeug/S', 'Wert/S', 'wertvoll', 'wesentlich/S', 'wichtig/S', 'wider',
  'wie', 'wieder', 'wiederholen', 'will', 'Willen', 'Wind', 'Winter', 'wir', 'wirken', 'wirklich/S',
  'Wirkung/S', 'Wirtschaft', 'wirtschaftlich/S', 'wissen', 'Wissen', 'Wissenschaft/S', 'wissenschaftlich/S',
  'wo', 'Woche/S', 'wodurch', 'woher', 'wohin', 'wohl', 'wohnen', 'Wohnung/S', 'wollen', 'Wort/S',
  'Wörterbuch', 'Wunsch', 'wünschen', 'wurde/S', 'Zahl/S', 'zählen', 'zahlreich/S', 'zehn',
  'Zeichen/S', 'zeichnen', 'Zeichnung/S', 'zeigen', 'Zeile/S', 'Zeit/S', 'Zeitschrift/S',
  'Zeitung/S', 'Zelle/S', 'zentral/S', 'Zentrum', 'ziehen', 'Ziel/S', 'ziemlich', 'Zimmer/S',
  'Zitat/S', 'zitieren', 'zu', 'zudem', 'zuerst', 'Zufall', 'Zugang', 'zugleich', 'Zukunft',
  'zuletzt', 'zum', 'zunächst', 'zunehmen', 'zur', 'zurück', 'zusammen', 'Zusammenarbeit',
  'Zusammenfassung/S', 'Zusammenhang', 'zusätzlich/S', 'Zustand', 'zustimmen', 'zwar', 'Zweck/S',
  'zwei', 'Zweifel', 'zweit/S', 'zwischen'
];

const JA_AFF = `SET UTF-8\n`;
const JA_WORDS: string[] = [
  'です', 'ます', 'する', 'いる', 'ある', 'なる', 'れる', 'られる', 'こと', 'もの', 'ため', 'よう',
  'それ', 'これ', 'あれ', 'どれ', 'ここ', 'そこ', 'あそこ', 'どこ', '私', '僕', 'あなた', '彼', '彼女',
  '私たち', '文書', 'ドキュメント', '編集', '共有', '保存', '印刷', 'ダウンロード', 'ファイル', 'ページ',
  '設定', 'フォント', 'サイズ', 'カラー', 'ハイライト', 'テーブル', '表', '画像', '写真', '図', 'グラフ',
  '目次', '見出し', '段落', '文字', 'テキスト', 'リスト', '箇条書き', '番号', '余白', 'レイアウト',
  '列', '行', 'ヘッダー', 'フッター', 'コメント', 'レビュー', '履歴', 'バージョン', 'リアルタイム',
  '共同', '作業', 'オンライン', 'オフライン', '辞書', 'スペル', 'チェック', '言語', '日本語', '英語',
  'インドネシア語', '研究', '論文', '大学', '学部', '教授', '学生', '会議', '報告', 'レポート', '資料',
  'データ', '分析', '統計', '計算', '数式', '引用', '参考文献', 'テンプレート', '表紙', '透かし',
  'グリッド', 'ルーラー', 'ズーム', 'ヘルプ', 'ガイド', '設定', '完了', 'キャンセル', '追加', '削除',
  '変更', '更新', '作成', '開く', '閉じる', '検索', '置換', 'リンク', 'URL', 'メール', '連絡先', 'グループ'
];

const ZH_AFF = `SET UTF-8\n`;
const ZH_WORDS: string[] = [
  '的', '了', '在', '是', '我', '有', '和', '就', '不', '人', '都', '一', '一个', '上', '也', '很', '到',
  '说', '要', '去', '你', '会', '着', '没有', '看', '好', '自己', '这', '那', '我们', '你们', '他们',
  '文档', '编辑', '编辑器', '共享', '保存', '导出', '打印', '下载', '上传', '文件', '页面', '设置',
  '字体', '字号', '颜色', '高亮', '表格', '图片', '图像', '图表', '流程图', '标题', '段落', '文本',
  '列表', '编号', '边距', '布局', '分栏', '页眉', '页脚', '页码', '评论', '批注', '历史', '版本',
  '实时', '协作', '在线', '离线', '词典', '拼写', '检查', '语言', '中文', '英文', '印尼文', '研究',
  '论文', '大学', '学院', '教授', '学生', '会议', '报告', '数据', '分析', '统计', '公式', '引用',
  '参考文献', '模板', '封面', '水印', '网格', '标尺', '缩放', '帮助', '指南', '偏好', '确定', '取消',
  '添加', '删除', '修改', '更新', '创建', '打开', '关闭', '搜索', '替换', '链接', '邮箱', '联系人'
];

const KO_AFF = `SET UTF-8\n`;
const KO_WORDS: string[] = [
  '문서', '편집', '편집기', '공유', '저장', '내보내기', '인쇄', '다운로드', '업로드', '파일', '페이지',
  '설정', '글꼴', '폰트', '크기', '색상', '하이라이트', '강조', '표', '테이블', '이미지', '사진', '차트',
  '다이어그램', '제목', '단락', '문단', '텍스트', '목록', '번호', '여백', '레이아웃', '열', '행', '머리글',
  '바닥글', '댓글', '검토', '기록', '버전', '실시간', '협업', '온라인', '오프라인', '사전', '맞춤법',
  '검사', '언어', '한국어', '영어', '인도네시아어', '연구', '논문', '대학교', '교수', '학생', '회의',
  '보고서', '데이터', '분석', '통계', '수식', '인용', '참고문헌', '템플릿', '표지', '워터마크', '격자',
  '눈금자', '줌', '확대', '축소', '도움말', '가이드', '확인', '취소', '추가', '삭제', '수정', '업데이트',
  '생성', '열기', '닫기', '검색', '바꾸기', '링크', '이메일', '연락처', '그룹', '그리고', '하지만', '그래서',
  '있다', '없다', '하다', '되다', '이다', '우리', '작성', '내용', '정보', '시스템', '프로그램', '사용자'
];

const AR_AFF = `SET UTF-8\n`;
const AR_WORDS: string[] = [
  'في', 'من', 'على', 'إلى', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك', 'الذي', 'التي', 'كان', 'كانت',
  'يكون', 'أن', 'إن', 'لا', 'نعم', 'أو', 'ثم', 'بل', 'لكن', 'كل', 'بعض', 'غير', 'بين', 'فوق', 'تحت',
  'أمام', 'خلف', 'بعد', 'قبل', 'عند', 'منذ', 'حتى', 'أنا', 'نحن', 'أنت', 'أنتم', 'هو', 'هي', 'هم',
  'مستند', 'وثيقة', 'تحرير', 'محرر', 'مشاركة', 'حفظ', 'تصدير', 'طباعة', 'تحميل', 'تنزيل', 'ملف',
  'صفحة', 'إعدادات', 'خط', 'حجم', 'لون', 'تمييز', 'جدول', 'صورة', 'رسم', 'مخطط', 'عنوان', 'فقرة',
  'نص', 'قائمة', 'ترقيم', 'هامش', 'تخطيط', 'عمود', 'صف', 'رأس', 'تذييل', 'تعليق', 'مراجعة', 'سجل',
  'إصدار', 'تعاون', 'مباشر', 'متصل', 'قاموس', 'إملاء', 'تدقيق', 'لغة', 'العربية', 'الإنجليزية',
  'الإندونيسية', 'بحث', 'دراسة', 'جامعة', 'كلية', 'أستاذ', 'طالب', 'اجتماع', 'تقرير', 'بيانات',
  'تحليل', 'إحصاء', 'معادلة', 'اقتباس', 'مراجع', 'قالب', 'غلاف', 'علامة', 'شبكة', 'مسطرة', 'تكبير',
  'مساعدة', 'دليل', 'تفضيلات', 'موافق', 'إلغاء', 'إضافة', 'حذف', 'تعديل', 'تحديث', 'إنشاء', 'فتح',
  'إغلاق', 'استبدال', 'رابط', 'بريد', 'اتصال', 'مجموعة', 'بسم', 'الله', 'الرحمن', 'الرحيم', 'السلام',
  'عليكم', 'ورحمة', 'وبركاته'
];

const HI_AFF = `SET UTF-8\n`;
const HI_WORDS: string[] = [
  'और', 'का', 'के', 'की', 'को', 'में', 'है', 'हैं', 'से', 'पर', 'यह', 'वह', 'एक', 'नहीं', 'कि', 'भी',
  'कर', 'हो', 'था', 'थे', 'थी', 'जो', 'तो', 'ही', 'या', 'हम', 'आप', 'वे', 'मैं', 'तुम', 'इस', 'उस',
  'दस्तावेज़', 'संपादन', 'संपादक', 'साझा', 'सहेजें', 'निर्यात', 'प्रिंट', 'डाउनलोड', 'अपलोड', 'फ़ाइल',
  'पृष्ठ', 'सेटिंग्स', 'फ़ॉन्ट', 'आकार', 'रंग', 'हाइलाइट', 'तालिका', 'छवि', 'चित्र', 'चार्ट', 'शीर्षक',
  'अनुच्छेद', 'पाठ', 'सूची', 'क्रमांकन', 'हाशिया', 'लेआउट', 'स्तंभ', 'पंक्ति', 'हेडर', 'फ़ुटर', 'टिप्पणी',
  'समीक्षा', 'इतिहास', 'संस्करण', 'सहयोग', 'ऑनलाइन', 'ऑफ़लाइन', 'शब्दकोश', 'वर्तनी', 'जाँच', 'भाषा',
  'हिन्दी', 'अंग्रेज़ी', 'इंडोनेशियाई', 'अनुसंधान', 'शोध', 'विश्वविद्यालय', 'प्रोफ़ेसर', 'छात्र', 'बैठक',
  'रिपोर्ट', 'डेटा', 'विश्लेषण', 'सांख्यिकी', 'सूत्र', 'उद्धरण', 'संदर्भ', 'टेम्पलेट', 'कवर', 'ग्रिड',
  'रूलर', 'ज़ूम', 'सहायता', 'गाइड', 'प्राथमिकताएँ', 'जोड़ें', 'हटाएँ', 'बदलें', 'खोलें', 'बंद', 'खोजें', 'लिंक'
];

function buildHunspellDic(words: string[]): string {
  const unique = Array.from(new Set(words.filter(Boolean)));
  return `${unique.length}\n${unique.join('\n')}\n`;
}

const BUILTIN_HUNSPELL_DATA: Record<DocSpellCheckLang, { aff: string; dic: string }> = {
  id: { aff: ID_AFF, dic: buildHunspellDic(ID_WORDS) },
  en: { aff: EN_AFF, dic: buildHunspellDic(EN_WORDS) },
  jv: { aff: JV_AFF, dic: buildHunspellDic([...JV_WORDS, ...ID_WORDS.slice(0, 120)]) },
  su: { aff: SU_AFF, dic: buildHunspellDic([...SU_WORDS, ...ID_WORDS.slice(0, 120)]) },
  es: { aff: ES_AFF, dic: buildHunspellDic(ES_WORDS) },
  fr: { aff: FR_AFF, dic: buildHunspellDic(FR_WORDS) },
  de: { aff: DE_AFF, dic: buildHunspellDic(DE_WORDS) },
  ja: { aff: JA_AFF, dic: buildHunspellDic(JA_WORDS) },
  zh: { aff: ZH_AFF, dic: buildHunspellDic(ZH_WORDS) },
  ko: { aff: KO_AFF, dic: buildHunspellDic(KO_WORDS) },
  ar: { aff: AR_AFF, dic: buildHunspellDic(AR_WORDS) },
  hi: { aff: HI_AFF, dic: buildHunspellDic(HI_WORDS) },
};

const USER_CUSTOM_WORDS_KEY = 'vz_docs_hunspell_user_words_v1';
const USER_CUSTOM_DICTS_KEY = 'vz_docs_hunspell_custom_aff_dic_v1';

const spellInstancesCache = new Map<DocSpellCheckLang, NSpellInstance>();

export interface CustomImportedHunspellDict {
  lang: DocSpellCheckLang;
  name: string;
  wordCount: number;
  source: 'wooorm' | 'libreoffice' | 'user_upload';
  aff: string;
  dic: string;
  updatedAt: string;
}

export function loadUserCustomHunspellWords(lang?: DocSpellCheckLang): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(USER_CUSTOM_WORDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, string[]>;
    if (lang) {
      return Array.isArray(parsed[lang]) ? parsed[lang] : [];
    }
    return Object.values(parsed).flat();
  } catch {
    return [];
  }
}

export function addUserCustomHunspellWord(word: string, lang: DocSpellCheckLang = 'id'): string[] {
  const clean = word.trim();
  if (!clean) return loadUserCustomHunspellWords(lang);
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(USER_CUSTOM_WORDS_KEY);
      const parsed = raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
      const current = new Set(Array.isArray(parsed[lang]) ? parsed[lang] : []);
      current.add(clean);
      parsed[lang] = Array.from(current);
      window.localStorage.setItem(USER_CUSTOM_WORDS_KEY, JSON.stringify(parsed));
    } catch {
      // ignore storage errors
    }
  }
  const inst = spellInstancesCache.get(lang);
  if (inst) {
    inst.add(clean);
  }
  return loadUserCustomHunspellWords(lang);
}

export function removeUserCustomHunspellWord(word: string, lang: DocSpellCheckLang = 'id'): string[] {
  const clean = word.trim();
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(USER_CUSTOM_WORDS_KEY);
      const parsed = raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
      const current = (Array.isArray(parsed[lang]) ? parsed[lang] : []).filter((w) => w !== clean);
      parsed[lang] = current;
      window.localStorage.setItem(USER_CUSTOM_WORDS_KEY, JSON.stringify(parsed));
    } catch {
      // ignore
    }
  }
  spellInstancesCache.delete(lang);
  return loadUserCustomHunspellWords(lang);
}

export function loadImportedHunspellDicts(): Partial<Record<DocSpellCheckLang, CustomImportedHunspellDict>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(USER_CUSTOM_DICTS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<Record<DocSpellCheckLang, CustomImportedHunspellDict>>;
  } catch {
    return {};
  }
}

export function saveImportedHunspellDict(dict: CustomImportedHunspellDict): void {
  if (typeof window !== 'undefined') {
    try {
      const all = loadImportedHunspellDicts();
      all[dict.lang] = dict;
      window.localStorage.setItem(USER_CUSTOM_DICTS_KEY, JSON.stringify(all));
    } catch {
      // ignore quota error for large dictionaries; keep in memory cache
    }
  }
  const base = BUILTIN_HUNSPELL_DATA[dict.lang] || BUILTIN_HUNSPELL_DATA.id;
  const inst = nspell(dict.aff || base.aff, dict.dic || base.dic);
  if (base.dic && dict.dic !== base.dic) {
    inst.dictionary(base.dic);
  }
  for (const w of loadUserCustomHunspellWords(dict.lang)) {
    inst.add(w);
  }
  spellInstancesCache.set(dict.lang, inst);
}

/**
 * Returns or initializes the synchronous `nspell` Hunspell checker for a language.
 */
export function getHunspellChecker(lang: DocSpellCheckLang = 'id'): NSpellInstance {
  const cached = spellInstancesCache.get(lang);
  if (cached) return cached;

  const imported = loadImportedHunspellDicts()[lang];
  const builtin = BUILTIN_HUNSPELL_DATA[lang] || BUILTIN_HUNSPELL_DATA.id;
  const aff = imported?.aff || builtin.aff;
  const dic = imported?.dic || builtin.dic;

  const checker = nspell(aff, dic);
  if (imported?.dic && builtin.dic) {
    checker.dictionary(builtin.dic);
  }
  // Always include universal VZ Desk & technical terms
  const universalTerms = [
    'VZ', 'Docs', 'Desk', 'Sheets', 'Press', 'Flowcharts', 'Craft', 'Ekonometrics',
    'Metrics', 'Markdown', 'Hunspell', 'LibreOffice', 'Cloudflare', 'Auth0', 'SSO',
    'PDF', 'DOCX', 'ODT', 'LaTeX', 'BibTeX', 'Mendeley', 'ANF', 'SHA', 'AES', 'GCM',
  ];
  for (const term of universalTerms) {
    checker.add(term);
    checker.add(term.toLowerCase());
  }
  for (const customWord of loadUserCustomHunspellWords(lang)) {
    checker.add(customWord);
  }

  spellInstancesCache.set(lang, checker);
  return checker;
}

/**
 * Optionally fetches full upstream Hunspell `.aff` and `.dic` files from
 * `wooorm/dictionaries` (via jsDelivr npm CDN) or `LibreOffice/dictionaries` (raw GitHub)
 * and merges them into the active `nspell` instance.
 */
export async function fetchUpstreamHunspellDictionary(
  lang: DocSpellCheckLang,
  source: 'wooorm' | 'libreoffice' = 'wooorm'
): Promise<{ ok: boolean; loaded: boolean; source: string; wordCount: number; message: string }> {
  const meta = SPELLCHECK_LANGUAGES.find((l) => l.code === lang);
  if (!meta) {
    return { ok: false, loaded: false, source: 'unknown', wordCount: 0, message: 'Kode bahasa tidak dikenali.' };
  }

  const urlsToTry: { affUrl: string; dicUrl: string; label: string }[] = [];
  if (source === 'wooorm' && meta.wooormPkg) {
    urlsToTry.push({
      affUrl: `https://cdn.jsdelivr.net/npm/${meta.wooormPkg}/index.aff`,
      dicUrl: `https://cdn.jsdelivr.net/npm/${meta.wooormPkg}/index.dic`,
      label: `wooorm/dictionaries (${meta.wooormPkg})`,
    });
  }
  if (meta.libreOfficePath) {
    urlsToTry.push({
      affUrl: `https://raw.githubusercontent.com/LibreOffice/dictionaries/master/${meta.libreOfficePath}.aff`,
      dicUrl: `https://raw.githubusercontent.com/LibreOffice/dictionaries/master/${meta.libreOfficePath}.dic`,
      label: `LibreOffice/dictionaries (${meta.libreOfficePath})`,
    });
  }
  if (source === 'libreoffice' && meta.wooormPkg) {
    urlsToTry.push({
      affUrl: `https://cdn.jsdelivr.net/npm/${meta.wooormPkg}/index.aff`,
      dicUrl: `https://cdn.jsdelivr.net/npm/${meta.wooormPkg}/index.dic`,
      label: `wooorm/dictionaries (${meta.wooormPkg})`,
    });
  }

  for (const candidate of urlsToTry) {
    try {
      const [affRes, dicRes] = await Promise.all([
        fetch(candidate.affUrl),
        fetch(candidate.dicUrl),
      ]);
      if (affRes.ok && dicRes.ok) {
        const [affText, dicText] = await Promise.all([affRes.text(), dicRes.text()]);
        const lineCount = dicText.split(/\r?\n/).filter(Boolean).length;
        saveImportedHunspellDict({
          lang,
          name: candidate.label,
          wordCount: lineCount,
          source,
          aff: affText,
          dic: dicText,
          updatedAt: new Date().toISOString(),
        });
        return {
          ok: true,
          loaded: true,
          source: candidate.label,
          wordCount: lineCount,
          message: `Kamus Hunspell ${candidate.label} (${lineCount.toLocaleString('id-ID')} entri .dic + aturan .aff) berhasil dimuat.`,
        };
      }
    } catch {
      // try next candidate or fallback to embedded
    }
  }

  const builtinCount = (BUILTIN_HUNSPELL_DATA[lang]?.dic || '').split('\n').length;
  return {
    ok: true,
    loaded: false,
    source: meta.nativeLabel,
    wordCount: builtinCount,
    message: `Menggunakan kamus Hunspell bawaan offline (${meta.nativeLabel}, ${builtinCount} akar kata + aturan imbuhan .aff).`,
  };
}

export const addWordToPersonalDictionary = addUserCustomHunspellWord;

export function getHunspellDictionaryStats(lang: DocSpellCheckLang = 'id'): {
  personalWordCount: number;
  hasCustomDic: boolean;
} {
  return {
    personalWordCount: loadUserCustomHunspellWords(lang).length,
    hasCustomDic: Boolean(loadImportedHunspellDicts()[lang]),
  };
}

export function importCustomHunspellAffDic(
  lang: DocSpellCheckLang,
  aff: string,
  dic: string,
  name = 'custom.dic'
): void {
  const wordCount = dic.split(/\r?\n/).filter(Boolean).length;
  saveImportedHunspellDict({
    lang,
    name,
    wordCount,
    source: 'user_upload',
    aff: aff || BUILTIN_HUNSPELL_DATA[lang]?.aff || 'SET UTF-8\n',
    dic,
    updatedAt: new Date().toISOString(),
  });
}

export async function importCustomHunspellFiles(
  lang: DocSpellCheckLang,
  files: FileList | File[]
): Promise<{ ok: boolean; wordCount: number; message: string; summary: string }> {
  const res = await importHunspellFilesOrOxt(Array.from(files), lang);
  return {
    ...res,
    summary: res.message,
  };
}

/**
 * Parses uploaded Hunspell `.dic` + `.aff` files OR a LibreOffice `.oxt` (ZIP) dictionary extension.
 */
export async function importHunspellFilesOrOxt(
  files: File[],
  lang: DocSpellCheckLang
): Promise<{ ok: boolean; wordCount: number; message: string }> {
  let affContent = '';
  let dicContent = '';
  let sourceName = '';

  for (const file of files) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.oxt') || lower.endsWith('.zip')) {
      const buf = await file.arrayBuffer();
      const zip = await JSZip.loadAsync(buf);
      const entries = Object.keys(zip.files);
      const affEntry = entries.find((e) => e.toLowerCase().endsWith('.aff') && !e.toLowerCase().includes('hyph'));
      const dicEntry = entries.find((e) => e.toLowerCase().endsWith('.dic') && !e.toLowerCase().includes('hyph'));
      if (affEntry) {
        affContent = await zip.files[affEntry].async('string');
      }
      if (dicEntry) {
        dicContent = await zip.files[dicEntry].async('string');
      }
      sourceName = file.name;
    } else if (lower.endsWith('.aff')) {
      affContent = await file.text();
      sourceName = sourceName || file.name;
    } else if (lower.endsWith('.dic')) {
      dicContent = await file.text();
      sourceName = sourceName || file.name;
    }
  }

  if (!dicContent) {
    return {
      ok: false,
      wordCount: 0,
      message: 'Berkas .dic atau ekstensi LibreOffice .oxt yang valid tidak ditemukan.',
    };
  }

  const fallbackAff = BUILTIN_HUNSPELL_DATA[lang]?.aff || 'SET UTF-8\n';
  const finalAff = affContent || fallbackAff;
  const wordCount = dicContent.split(/\r?\n/).filter(Boolean).length;

  saveImportedHunspellDict({
    lang,
    name: sourceName || `Custom Hunspell (${lang.toUpperCase()})`,
    wordCount,
    source: 'user_upload',
    aff: finalAff,
    dic: dicContent,
    updatedAt: new Date().toISOString(),
  });

  return {
    ok: true,
    wordCount,
    message: `Berhasil memasang kamus Hunspell "${sourceName}" (${wordCount.toLocaleString('id-ID')} kata) untuk bahasa ${lang.toUpperCase()}.`,
  };
}

export interface SpellCheckIssue {
  word: string;
  index: number;
  line: number;
  context: string;
  suggestions: string[];
}

function stripHtmlAndMarkdownForSpellCheck(raw: string): string {
  return String(raw || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi, ' ')
    .replace(/\[cite:[^\]]+\]/gi, ' ')
    .replace(/\{\{[^}]+\}\}/g, ' ');
}

/**
 * Checks if a single word is valid according to the active Hunspell `.aff` + `.dic` instance.
 */
export function checkHunspellWord(word: string, lang: DocSpellCheckLang = 'id'): boolean {
  const clean = word.trim().replace(/^[.,;:!?"'()[\]{}«»“”‘’—–-]+|[.,;:!?"'()[\]{}«»“”‘’—–-]+$/g, '');
  if (!clean || clean.length <= 1) return true;
  if (/^\d+([.,/-]\d+)*$/.test(clean)) return true;
  if (/^[A-Z0-9_/-]{2,6}$/.test(clean)) return true; // acronyms (e.g. UIN, SSO, PDF, SGDPKW)

  const checker = getHunspellChecker(lang);
  if (checker.correct(clean) || checker.correct(clean.toLowerCase())) {
    return true;
  }

  // Indonesian / Javanese / Sundanese reduplication (kata ulang, e.g. "anak-anak", "برjalan-jalan")
  if (clean.includes('-')) {
    const parts = clean.split('-').filter(Boolean);
    if (parts.length >= 2 && parts.every((part) => checker.correct(part) || checker.correct(part.toLowerCase()))) {
      return true;
    }
  }

  return false;
}

export function suggestHunspellWord(word: string, lang: DocSpellCheckLang = 'id', limit = 5): string[] {
  const clean = word.trim();
  if (!clean) return [];
  const checker = getHunspellChecker(lang);
  try {
    return checker.suggest(clean).slice(0, limit);
  } catch {
    return [];
  }
}

export const checkWordSpelling = checkHunspellWord;
export const suggestWordSpelling = suggestHunspellWord;

/**
 * Scans a document's text or HTML content and returns all detected spelling issues
 * with Hunspell affix-aware suggestions.
 */
export function scanDocumentSpellCheck(
  rawContent: string,
  lang: DocSpellCheckLang = 'id',
  maxIssues = 60
): SpellCheckIssue[] {
  const plain = stripHtmlAndMarkdownForSpellCheck(rawContent);
  const lines = plain.split(/\r?\n/);
  const issues: SpellCheckIssue[] = [];
  const seenLower = new Set<string>();

  // Latin, Arabic, Devanagari, Hangul, CJK word regex
  const wordRegex = /[\p{L}\p{M}]+(?:-[\p{L}\p{M}]+)*/gu;

  let globalOffset = 0;
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const lineText = lines[lineIdx];
    let match: RegExpExecArray | null;
    wordRegex.lastIndex = 0;
    while ((match = wordRegex.exec(lineText)) !== null) {
      const token = match[0];
      const lower = token.toLowerCase();
      if (token.length < 2 || seenLower.has(lower)) continue;

      if (!checkHunspellWord(token, lang)) {
        seenLower.add(lower);
        const startCtx = Math.max(0, match.index - 18);
        const endCtx = Math.min(lineText.length, match.index + token.length + 18);
        const context = `${startCtx > 0 ? '…' : ''}${lineText.slice(startCtx, endCtx).trim()}${
          endCtx < lineText.length ? '…' : ''
        }`;
        issues.push({
          word: token,
          index: globalOffset + match.index,
          line: lineIdx + 1,
          context,
          suggestions: suggestHunspellWord(token, lang, 5),
        });
        if (issues.length >= maxIssues) {
          return issues;
        }
      }
    }
    globalOffset += lineText.length + 1;
  }

  return issues;
}

export type TextCaseTransformMode = 'lower' | 'upper' | 'title' | 'toggle' | 'sentence';
export type TextCaseMode = TextCaseTransformMode;
export type SpellCheckLangCode = DocSpellCheckLang;
export const checkMultilingualSpelling = scanDocumentSpellCheck;

function transformPlainCaseSegment(text: string, mode: TextCaseTransformMode): string {
  switch (mode) {
    case 'lower':
      return text.toLowerCase();
    case 'upper':
      return text.toUpperCase();
    case 'title':
      return text
        .toLowerCase()
        .replace(/(^|[\s([{"'/-])(\p{L})/gu, (_m, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
    case 'toggle':
      return Array.from(text)
        .map((ch) => {
          const upper = ch.toUpperCase();
          const lower = ch.toLowerCase();
          return ch === upper && ch !== lower ? lower : upper;
        })
        .join('');
    case 'sentence':
      return text
        .toLowerCase()
        .replace(/(^\s*\p{L}|[.!?]\s+\p{L})/gu, (segment) => segment.toUpperCase());
    default:
      return text;
  }
}

/**
 * Transforms text capitalization according to the selected mode while preserving
 * inline HTML tags (`<span style="...">`, `<mark ...>`) intact so markup is never corrupted:
 * - lower: semua huruf kecil
 * - upper: SEMUA HURUF BESAR
 * - title: Setiap Kata Huruf Besar (Title Case)
 * - toggle: sETIAP kATA kEBALIKAN (tOGGLE cASE)
 * - sentence: Huruf besar di awal kalimat (Sentence case)
 */
export function transformTextCase(input: string, mode: TextCaseTransformMode): string {
  const text = String(input || '');
  if (!text) return '';
  if (!text.includes('<')) {
    return transformPlainCaseSegment(text, mode);
  }
  // Split HTML tags and transform only visible text chunks
  return text
    .split(/(<[^>]+>)/g)
    .map((part) => (part.startsWith('<') && part.endsWith('>') ? part : transformPlainCaseSegment(part, mode)))
    .join('');
}

/**
 * Replaces a misspelled word across rich Markdown/HTML content without ever
 * mutating HTML tag names or attributes (e.g. `<span style="color:#dc2626">`).
 */
export function replaceWordPreservingMarkup(
  input: string,
  wrongWord: string,
  suggestion: string
): string {
  const text = String(input || '');
  if (!text || !wrongWord) return text;
  const escaped = wrongWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
  if (!text.includes('<')) {
    return text.replace(regex, suggestion);
  }
  return text
    .split(/(<[^>]+>)/g)
    .map((part) => (part.startsWith('<') && part.endsWith('>') ? part : part.replace(regex, suggestion)))
    .join('');
}
