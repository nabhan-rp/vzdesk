import type { AbuseReportCategory, Language } from '../types/desk';

export interface LegalSectionItem {
  id: string;
  code: string;
  title: string;
  summary: string;
  paragraphs: string[];
  bullets?: string[];
  externalLinks?: { label: string; href: string }[];
}

export interface StorageProviderRow {
  id: string;
  provider: string;
  role: string;
  dataStored: string;
  retention: string;
  jurisdiction: string;
  policyLabel: string;
  policyUrl: string;
  termsUrl?: string;
}

export interface LegalRegistryCopy {
  lastUpdated: string;
  operatorName: string;
  operatorShort: string;
  contacts: {
    abuse: string;
    legal: string;
    privacy: string;
  };
  termsSections: LegalSectionItem[];
  privacySections: LegalSectionItem[];
  storageIntro: string;
  storageRows: StorageProviderRow[];
  storageNotes: string[];
  abuseCategories: {
    id: AbuseReportCategory;
    label: string;
    hint: string;
    escalationEmail: string;
  }[];
}

export const LEGAL_CONTACTS = {
  abuse: 'abuse@imy.li',
  legal: 'legal@vz.gay',
  privacy: 'privacy@vz.gay',
} as const;

export const ECOSYSTEM_LINKS = [
  { label: 'vz.gay', href: 'https://vz.gay', descId: 'Portal Utama', descEn: 'Main Portal' },
  { label: 'data.vz.gay', href: 'https://data.vz.gay', descId: 'VZ Data (Drive)', descEn: 'VZ Data (Drive)' },
  { label: 'mail.vz.gay', href: 'https://mail.vz.gay', descId: 'VZ Mail', descEn: 'VZ Mail' },
  { label: 'links.vz.gay', href: 'https://links.vz.gay', descId: 'VZ Links', descEn: 'VZ Links' },
  { label: 'files.vz.gay', href: 'https://files.vz.gay', descId: 'VZ Files', descEn: 'VZ Files' },
  { label: 'view.vz.gay', href: 'https://view.vz.gay', descId: 'Publikasi UGC', descEn: 'UGC Publishing' },
] as const;

export const PARTNER_CREDITS = [
  {
    name: 'JajanServer',
    roleId: 'Sponsor Infrastruktur Global',
    roleEn: 'Global Infrastructure Sponsor',
    href: 'https://jajanserver.com',
  },
  {
    name: 'Cloudflare',
    roleId: 'Workers, D1, R2, KV & Edge',
    roleEn: 'Workers, D1, R2, KV & Edge',
    href: 'https://www.cloudflare.com/privacypolicy/',
  },
  {
    name: 'VikingFiles',
    roleId: 'Penyimpanan Berkas VZ Files',
    roleEn: 'VZ Files Transfer Storage',
    href: 'https://vikingfiles.com',
  },
] as const;

export const LEGAL_CONTENT: Record<Language, LegalRegistryCopy> = {
  id: {
    lastUpdated: '27 November 2026',
    operatorName: 'PT Galeri Langkah Bahagia Yuwana',
    operatorShort: 'galbay',
    contacts: LEGAL_CONTACTS,
    termsSections: [
      {
        id: 'operator-scope',
        code: '01',
        title: 'Identitas Operator & Ruang Lingkup Layanan VZ Desk',
        summary: 'Badan hukum pengelola ekosistem vz.gay dan cakupan layanan hybrid VZ Desk.',
        paragraphs: [
          'VZ Desk (desk.vz.gay), 17 subdomain aplikasi khusus (docs.vz.gay hingga contacts.vz.gay), manajer referensi VZ Cite (cite.vz.gay), serta kanal publikasi konten pengguna view.vz.gay dan alias pub.vz.gay dikembangkan dan dioperasikan oleh PT Galeri Langkah Bahagia Yuwana ("galbay") yang berkedudukan di Republik Indonesia.',
          'Dengan mengakses, membuat akun, menyunting berkas, membagikan tautan, atau mempublikasikan konten melalui VZ Desk maupun layanan terhubung dalam ekosistem vz.gay (VZ Mail di mail.vz.gay, VZ Links di links.vz.gay, dan VZ Files di files.vz.gay), Anda menyatakan sepakat untuk terikat pada Syarat & Ketentuan ini serta ketentuan payung ekosistem di https://vz.gay/terms.',
        ],
        bullets: [
          'Status Layanan Saat Ini: VZ Desk sedang berada pada tahap pengembangan aktif (Under Development). Fitur, layanan penyimpanan, serta integrasi ekosistem vz.gay masih terus disempurnakan.',
          'Dukungan Infrastruktur: Operasional ekosistem didukung oleh sponsor infrastruktur global JajanServer (jajanserver.com) serta jaringan edge Cloudflare.',
          'Recycle Bin 14 Hari & Ember Bersama: Berkas yang dihapus di VZ Desk dipindahkan ke Recycle Bin selama 14 hari sebelum dibersihkan otomatis. Ruang kolaborasi Ember Bersama (Shared Buckets) dan matriks izin berbagi 2×3 (Unduh/Salin/Pintasan) tunduk pada kontrol pemilik berkas.',
        ],
        externalLinks: [
          { label: 'Syarat & Ketentuan Payung Ekosistem (vz.gay/terms)', href: 'https://vz.gay/terms' },
        ],
      },
      {
        id: 'indonesia-law',
        code: '02',
        title: 'Kepatuhan Hukum Republik Indonesia, PT/Developer & Regulasi PSE',
        summary: 'Dasar hukum nasional, kepatuhan UU ITE, UU PDP, dan Penyelenggara Sistem Elektronik (Komdigi).',
        paragraphs: [
          'Syarat & Ketentuan ini tunduk pada dan ditafsirkan berdasarkan hukum Negara Kesatuan Republik Indonesia. PT Galeri Langkah Bahagia Yuwana selaku penyelenggara dan pengembang platform menjalankan operasional sistem elektronik dengan berpedoman pada peraturan perundang-undangan yang berlaku di Indonesia.',
          'Pengguna dilarang menggunakan VZ Desk, 17 aplikasi hybrid, maupun publikasi view.vz.gay untuk mendistribusikan konten yang melanggar hukum positif Republik Indonesia, termasuk namun tidak terbatas pada penipuan elektronik, perjudian daring, pornografi, malware, peretasan, pencemaran nama baik yang melanggar hukum, dan pelanggaran kekayaan intelektual.',
        ],
        bullets: [
          'UU ITE (UU No. 11 Tahun 2008 beserta perubahannya UU No. 19/2016 dan UU No. 1/2024): Kepatuhan atas informasi/dokumen elektronik, tanda tangan/otentikasi sesi, dan larangan perbuatan melawan hukum siber.',
          'UU PDP (UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi): Pengelolaan data pribadi secara sah, transparan, terbatas pada tujuan, dan menghormati hak subjek data.',
          'PP No. 71 Tahun 2019 (PSTE) & Regulasi PSE Lingkup Privat Kementerian Komunikasi dan Digital (Komdigi): Kepatuhan tata kelola sistem elektronik, kewajiban pemutusan akses atas perintah instansi berwenang yang sah, serta penyediaan kanal pelaporan penyalahgunaan.',
          'Sengketa hukum yang tidak dapat diselesaikan melalui musyawarah akan diselesaikan sesuai yurisdiksi hukum yang berlaku di Republik Indonesia.',
        ],
      },
      {
        id: 'tld-gay-policy',
        code: '03',
        title: 'Kepatuhan Kebijakan Registri TLD .gay (GoDaddy Registry)',
        summary: 'Perlindungan hak, anti-ujaran kebencian, dan kebijakan pemutusan cepat domain .gay.',
        paragraphs: [
          'Seluruh properti di bawah domain vz.gay (termasuk desk.vz.gay, 17 subdomain aplikasi, view.vz.gay, pub.vz.gay, mail.vz.gay, links.vz.gay, dan files.vz.gay) tunduk penuh pada kebijakan registri TLD .gay yang dikelola oleh GoDaddy Registry / Registry Services LLC, termasuk .gay Rights Protections Policy.',
          'Sebagai syarat wajib pemanfaatan ekstensi .gay, PT Galeri Langkah Bahagia Yuwana menerapkan kebijakan tanpa toleransi (zero-tolerance) terhadap penggunaan ruang kerja, tautan, maupun halaman publikasi untuk menyebarkan ujaran kebencian, pelecehan, intimidasi, doxxing, atau konten anti-LGBTQ+.',
        ],
        bullets: [
          'Penggunaan domain .gay untuk mendiskriminasi, menghasut kekerasan, atau merendahkan individu/kelompok berdasarkan orientasi seksual, identitas gender, ras, agama, atau kelompok terlindungi dilarang keras.',
          'Laporan pelanggaran .gay Rights Protections Policy yang valid akan ditindaklanjuti segera dengan penghapusan publikasi view.vz.gay, pencabutan tautan /s/, dan penangguhan akun SSO terkait.',
        ],
        externalLinks: [
          { label: 'Kebijakan TLD .gay (GoDaddy Registry)', href: 'https://www.registry.gay/policies' },
        ],
      },
      {
        id: 'cctld-li-policy',
        code: '04',
        title: 'Kepatuhan Kebijakan Registri ccTLD .li (SWITCH Registry — Liechtenstein)',
        summary: 'Aturan anti-phishing, anti-malware, dan integritas layanan terhubung @imy.li & imy.li/s/.',
        paragraphs: [
          'Ekosistem VZ Desk terintegrasi secara hybrid dengan layanan identitas email dan pemendek tautan pada domain imy.li (meliputi alamat @imy.li, *.imy.li pada VZ Mail, dan tautan pendek imy.li/s/ pada VZ Links). Domain .li merupakan ccTLD resmi Kepangeranan Liechtenstein yang dikelola oleh SWITCH Registry.',
          'Seluruh pengguna yang membuat shortlink imy.li/s/ dari VZ Desk atau mengirim pesan melalui integrasi VZ Mail wajib mematuhi ketentuan SWITCH Registry serta hukum yang berlaku terkait keamanan internet dan anti-penyalahgunaan DNS.',
        ],
        bullets: [
          'Dilarang keras memakai tautan imy.li/s/ atau alamat @imy.li untuk phishing, pengumpulan kredensial palsu, distribusi malware/ransomware, botnet C2, atau spam massal.',
          'SWITCH Registry dan CERT/CSIRT yang berwenang berhak meminta penangguhan/pemblokiran nama domain apabila terindikasi penyalahgunaan teknis. Kami berhak menonaktifkan tautan atau akun secara langsung tanpa pemberitahuan sebelumnya demi melindungi reputasi ccTLD .li.',
        ],
        externalLinks: [
          { label: 'Ketentuan ccTLD .li (SWITCH / nic.li)', href: 'https://www.nic.li/li/en/agb/' },
        ],
      },
      {
        id: 'ugc-sharing-rules',
        code: '05',
        title: 'Publikasi UGC (view.vz.gay / pub.vz.gay), Tautan No-Index & Handle Terproteksi',
        summary: 'Tanggung jawab konten publik 17 jenis berkas, hak cipta/DMCA, dan nama sistem tercadang.',
        paragraphs: [
          'Pengguna memegang hak kepemilikan penuh atas dokumen, lembar kerja, presentasi, diagram, model 3D, dataset ekonometrika, dan karya lain yang dibuat di VZ Desk. Saat pengguna memilih mode "Publikasi UGC Terindeks", pengguna memberikan lisensi non-eksklusif kepada PT Galeri Langkah Bahagia Yuwana untuk menyajikan konten tersebut secara publik melalui view.vz.gay dan alias pub.vz.gay beserta metadata SEO (/sitemap.xml dan JSON-LD).',
          'Untuk mode berbagi "Publik via Tautan Rahasia (/s/<token>)", sistem menyisipkan header HTTP X-Robots-Tag: noindex, nofollow, noarchive agar tidak diindeks oleh mesin pencari. Namun pengguna tetap bertanggung jawab menjaga kerahasiaan tautan yang dibagikan.',
        ],
        bullets: [
          'Pengguna menjamin bahwa seluruh konten yang dipublikasikan di view.vz.gay tidak melanggar hak cipta (DMCA / UU Hak Cipta No. 28/2014), merek dagang, atau rahasia dagang pihak ketiga.',
          'Handle & Slug Sistem Terproteksi: Nama/slug seperti admin, root, support, security, abuse, legal, privacy, api, auth, billing, galbay, dan nama layanan resmi vz.gay dicadangkan untuk sistem dan dapat ditarik kembali apabila didaftarkan tanpa izin.',
        ],
      },
      {
        id: 'ecosystem-lifecycle',
        code: '06',
        title: 'Batasan Siklus Hidup Data Ekosistem Terhubung (VZ Mail, Links, Files)',
        summary: 'Transparansi retensi data lintas layanan ekosistem vz.gay yang disinkronkan lewat Galbay SSO.',
        paragraphs: [
          'VZ Desk menampilkan data sinkronisasi dari VZ Mail, VZ Links, dan VZ Files tanpa mengubah atau menghapus penyimpanan asli masing-masing layanan. Setiap layanan terhubung tetap mengikuti kebijakan siklus hidup datanya sendiri:',
        ],
        bullets: [
          'VZ Mail (mail.vz.gay): Menggunakan arsitektur Local-First IndexedDB di perangkat pengguna dan antrean transit Pop-and-Purge maksimal 72 jam di edge Cloudflare sebelum dihapus otomatis.',
          'VZ Links (links.vz.gay): Penghapusan tautan atau halaman Bio dipindahkan ke Recycle Bin selama 14 hari; penghapusan permanen handle Bio memberlakukan masa tenang (cooldown) 3 hari untuk mencegah pembajakan ulang.',
          'VZ Files (files.vz.gay): Menghapus entri riwayat hanya memindahkannya ke Recycle Bin selama 14 hari. Berkas fisik yang disimpan di mitra penyimpanan eksternal (VikingFiles) tetap berada di server VikingFiles hingga dihapus permanen memakai User Hash tertaut atau kedaluwarsa otomatis untuk unggahan anonim.',
        ],
      },
    ],
    privacySections: [
      {
        id: 'data-controller',
        code: '01',
        title: 'Pengendali Data Pribadi & Prinsip UU PDP No. 27/2022',
        summary: 'Siapa yang bertanggung jawab atas data Anda dan prinsip pemrosesan kami.',
        paragraphs: [
          'Pengendali Data Pribadi untuk layanan VZ Desk adalah PT Galeri Langkah Bahagia Yuwana ("galbay"). Kami memproses data pribadi berdasarkan prinsip pelindungan data yang diatur dalam Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP): pengumpulan terbatas dan spesifik, transparan, akurat, aman, dan bertanggung jawab.',
          'Kami tidak menjual data pribadi, isi dokumen, daftar kontak VZ Contacts, maupun riwayat transfer berkas Anda kepada broker data atau jaringan iklan pihak ketiga.',
        ],
      },
      {
        id: 'sso-identity',
        code: '02',
        title: 'Data Akun SSO Auth0 (accounts.vz.gay) vs Alias @imy.li',
        summary: 'Pemisahan jelas antara email login SSO untuk ACL berbagi dan alamat alias VZ Mail.',
        paragraphs: [
          'Autentikasi lintas ekosistem galbay menggunakan layanan Auth0 by Okta pada domain khusus accounts.vz.gay (tenant galbay). Saat Anda masuk, kami hanya memproses pengenal unik (Auth0 sub), nama tampilan, alamat email SSO terverifikasi, dan foto profil opsional untuk menyinkronkan kepemilikan berkas dan izin akses lintas layanan.',
          'Daftar kontrol akses dokumen terbatas ("Restricted by Email") di VZ Desk secara tegas memverifikasi alamat email login SSO Auth0 pengguna, bukan alamat alias @imy.li kecuali alamat tersebut memang terdaftar sebagai email login SSO. Pengaturan sesi dan profil kolaborator dikelola secara aman melalui Panel Akun SSO pada VZ Desk.',
        ],
      },
      {
        id: 'sharing-visibility-privacy',
        code: '03',
        title: 'Privasi Berdasarkan 4 Tingkat Visibilitas Dokumen',
        summary: 'Bagaimana konten Anda dilindungi di tingkat Privat, SSO ACL, No-Index, dan Publik UGC.',
        paragraphs: [
          'Anda memegang kendali penuh atas siapa yang dapat melihat berkas Anda di VZ Desk:',
        ],
        bullets: [
          'Privat (Owner Only): Hanya pemilik berdasarkan Auth0 sub atau email SSO terverifikasi yang dapat mengakses.',
          'Terbatas Email SSO / VZ Groups: Akses diperiksa di sisi server/Worker terhadap daftar email SSO terdaftar dan keanggotaan grup; header X-Robots-Tag: noindex, nofollow, noarchive selalu dikirim.',
          'Publik via Tautan Rahasia (/s/<token>): Data sensitif pemilik (ownerEmail, ownerSub, daftar email ACL) disanitasi sebelum dikirim ke pembaca, dan header X-Robots-Tag: noindex, nofollow, noarchive + Cache-Control: private, no-store diterapkan secara otomatis.',
          'Publikasi UGC (view.vz.gay / pub.vz.gay): Konten dan metadata SEO yang Anda publikasikan bersifat terbuka bagi publik dan mesin pencari. Email pribadi pemilik tetap disembunyikan dari respons publik.',
        ],
      },
      {
        id: 'zero-knowledge-vault',
        code: '04',
        title: 'Enkripsi Zero-Knowledge (.anf) & Enkripsi Komunikasi (Chat/Groups/Contacts)',
        summary: 'Frasa 12-kata tidak pernah dikirim ke server; data komunikasi internal dilindungi enkripsi saat disimpan.',
        paragraphs: [
          'Fitur Brankas Enkripsi Universal (.anf) di VZ Desk mengenkripsi seluruh 17 jenis dokumen, arsip ZIP ganda, maupun kontainer Polyglot langsung di dalam peramban Anda menggunakan Web Crypto API (AES-256-GCM dengan PBKDF2-SHA256 200.000 iterasi) serta mendukung pembukaan cepat Passkey/Biometrik lokal opsional. Frasa 12-kata maupun passphrase kustom tidak pernah dikirimkan ke server maupun basis data kami.',
          'Data komunikasi internal VZ Chat, VZ Groups, dan VZ Contacts dilindungi dengan isolasi kepemilikan akun serta enkripsi AES-256-GCM saat disimpan di basis data (encryption at rest) apabila kunci layanan diaktifkan pada edge Worker.',
        ],
      },
      {
        id: 'pdp-rights',
        code: '05',
        title: 'Hak Subjek Data (UU PDP) & Permintaan Penghapusan',
        summary: 'Hak akses, portabilitas, koreksi, dan penghapusan data pribadi Anda.',
        paragraphs: [
          'Sesuai UU PDP No. 27 Tahun 2022, Anda berhak memperoleh kejelasan identitas dan dasar hukum pemrosesan, memperbaiki ketidakakuratan data, mengekspor salinan data Anda dalam format terbuka (.md, .csv, .svg, .obj, .vcf, .anf), mencabut persetujuan, serta meminta penghapusan akun dan data terkait.',
          'Untuk mengajukan permintaan resmi terkait privasi atau pelindungan data pribadi, hubungi kami melalui email privacy@vz.gay atau formulir pada tab Lapor Abuse dengan memilih kategori "Permintaan Privasi & UU PDP".',
        ],
      },
    ],
    storageIntro:
      'Berikut adalah daftar transparan seluruh penyedia infrastruktur, tempat penyimpanan file, dan sub-prosesor yang digunakan oleh VZ Desk serta layanan ekosistem vz.gay yang disinkronkan:',
    storageRows: [
      {
        id: 'cloudflare',
        provider: 'Cloudflare, Inc.',
        role: 'Komputasi Edge, Basis Data, Penyimpanan Objek & DNS',
        dataStored:
          'Metadata dokumen & isi ruang kerja (D1 SQLite), aset berkas/ekspor biner (R2 Object Storage), cache konfigurasi/tiket (Workers KV), sesi kolaborasi real-time (Durable Objects), serta log trafik keamanan edge.',
        retention: 'Selama berkas aktif di ruang kerja; log akses edge dibersihkan berkala sesuai kebijakan Cloudflare.',
        jurisdiction: 'Global Edge Network (AS / UE / Regional Cloudflare)',
        policyLabel: 'Cloudflare Privacy Policy',
        policyUrl: 'https://www.cloudflare.com/privacypolicy/',
        termsUrl: 'https://www.cloudflare.com/terms/',
      },
      {
        id: 'vikingfiles',
        provider: 'VikingFiles / VikingFile',
        role: 'Penyimpanan Berkas Eksternal untuk Sinkronisasi VZ Files (files.vz.gay)',
        dataStored:
          'Berkas fisik yang diunggah melalui layanan VZ Files (files.vz.gay) dan ditampilkan riwayat referensinya pada tab Sinkronisasi VZ Files di VZ Desk.',
        retention:
          'Mengikuti kebijakan retensi VikingFiles. Penghapusan di VZ Files memindahkan entri ke Recycle Bin 14 hari; berkas fisik baru terhapus dari VikingFiles bila dihapus permanen dengan User Hash tertaut atau kedaluwarsa otomatis (unggahan anonim).',
        jurisdiction: 'Infrastruktur Penyimpanan Eksternal VikingFiles',
        policyLabel: 'VikingFiles Portal & Terms',
        policyUrl: 'https://vikingfile.com/terms',
        termsUrl: 'https://vikingfiles.com',
      },
      {
        id: 'auth0',
        provider: 'Auth0 by Okta',
        role: 'Penyedia Identitas Single Sign-On (accounts.vz.gay · Tenant galbay)',
        dataStored:
          'Identitas login SSO (sub, alamat email SSO terverifikasi, nama tampilan, kredensial autentikasi terenkripsi/MFA, dan audit log login).',
        retention: 'Selama akun SSO galbay aktif atau sampai permintaan penghapusan akun diproses.',
        jurisdiction: 'Amerika Serikat / Infrastruktur Cloud Okta',
        policyLabel: 'Okta / Auth0 Privacy Policy',
        policyUrl: 'https://www.okta.com/privacy-policy/',
      },
      {
        id: 'gemini',
        provider: 'Google Gemini API (Opsional / Opt-In)',
        role: 'Asisten Penalaran Mendalam (Deep Thinking) sisi server',
        dataStored:
          'Hanya potongan teks dokumen & prompt yang Anda kirim secara sadar saat menekan tombol "Analisis" pada panel Asisten AI. Tidak ada pemindaian latar belakang otomatis.',
        retention: 'Diteruskan melalui proxy server tanpa penyimpanan riwayat permanen di VZ Desk; tunduk pada syarat API Google.',
        jurisdiction: 'Google Cloud / Amerika Serikat',
        policyLabel: 'Gemini API Additional Terms',
        policyUrl: 'https://ai.google.dev/gemini-api/terms',
      },
      {
        id: 'local-browser',
        provider: 'Perangkat Pengguna (Browser Local & Brankas .anf)',
        role: 'Enkripsi Offline AES-256-GCM (.anf) & Penyimpanan Lokal VZ Mail / Preferensi',
        dataStored:
          'Berkas terenkripsi .anf (serta pembacaan legacy .cvp/.enc), brankas 12-kata terenkripsi PIN lokal, preferensi bahasa/tema, dan penyimpanan lokal pesan VZ Mail.',
        retention: 'Sepenuhnya berada di kendali pengguna pada perangkat masing-masing.',
        jurisdiction: 'Perangkat Lokal Pengguna',
        policyLabel: 'Spesifikasi Web Crypto API (W3C)',
        policyUrl: 'https://www.w3.org/TR/WebCryptoAPI/',
      },
    ],
    storageNotes: [
      'Sponsor Infrastruktur Global: Operasional server, pengujian, dan dukungan jaringan ekosistem vz.gay disponsori oleh JajanServer (jajanserver.com). JajanServer tidak mengakses isi dokumen privat maupun berkas terenkripsi .anf milik pengguna.',
      'Pemisahan Layanan Ekosistem: VZ Desk tidak menimpa data asli milik mail.vz.gay, links.vz.gay, dan files.vz.gay. Integrasi hanya menyinkronkan data milik akun SSO Anda secara aman.',
    ],
    abuseCategories: [
      {
        id: 'gay_rights',
        label: 'Pelanggaran Kebijakan TLD .gay (Ujaran Kebencian / Pelecehan)',
        hint: 'Laporkan konten anti-LGBTQ+, pelecehan, atau ujaran kebencian di domain *.vz.gay.',
        escalationEmail: LEGAL_CONTACTS.abuse,
      },
      {
        id: 'li_phishing_spam',
        label: 'Penyalahgunaan ccTLD .li (Phishing, Malware, Spam @imy.li / imy.li/s/)',
        hint: 'Laporkan tautan pendek imy.li/s/ berbahaya atau email spam/phishing terkait ccTLD .li.',
        escalationEmail: LEGAL_CONTACTS.abuse,
      },
      {
        id: 'dmca_copyright',
        label: 'Pelanggaran Hak Cipta / DMCA pada Publikasi view.vz.gay',
        hint: 'Ajukan pemberitahuan penghapusan (takedown) untuk konten publikasi UGC yang melanggar hak cipta.',
        escalationEmail: LEGAL_CONTACTS.legal,
      },
      {
        id: 'uu_pdp_privacy',
        label: 'Permintaan Privasi, Penghapusan Data & Hak Subjek UU PDP',
        hint: 'Ajukan permintaan akses, koreksi, atau penghapusan data pribadi sesuai UU PDP No. 27/2022.',
        escalationEmail: LEGAL_CONTACTS.privacy,
      },
      {
        id: 'other',
        label: 'Pelanggaran Hukum RI / PSE Komdigi / Masalah Keamanan Lainnya',
        hint: 'Laporkan kerentanan keamanan, konten ilegal menurut hukum RI, atau permintaan instansi resmi.',
        escalationEmail: LEGAL_CONTACTS.legal,
      },
    ],
  },
  en: {
    lastUpdated: 'November 27, 2026',
    operatorName: 'PT Galeri Langkah Bahagia Yuwana',
    operatorShort: 'galbay',
    contacts: LEGAL_CONTACTS,
    termsSections: [
      {
        id: 'operator-scope',
        code: '01',
        title: 'Platform Operator Identity & VZ Desk Service Scope',
        summary: 'Legal entity operating the vz.gay ecosystem and the hybrid VZ Desk suite.',
        paragraphs: [
          'VZ Desk (desk.vz.gay), its 17 dedicated application subdomains (docs.vz.gay through contacts.vz.gay), the VZ Cite reference manager (cite.vz.gay), and the user-generated publishing hosts view.vz.gay and pub.vz.gay are developed and operated by PT Galeri Langkah Bahagia Yuwana ("galbay"), established in the Republic of Indonesia.',
          'By accessing, signing in, editing files, sharing links, or publishing content through VZ Desk or connected vz.gay ecosystem services (VZ Mail at mail.vz.gay, VZ Links at links.vz.gay, and VZ Files at files.vz.gay), you agree to be bound by these Terms of Service and the overarching ecosystem terms at https://vz.gay/terms.',
        ],
        bullets: [
          'Active Development Status: VZ Desk is currently Under Development. Features, storage services, and vz.gay ecosystem integrations continue to be refined.',
          'Infrastructure Sponsorship: Global infrastructure and network sponsorship for the ecosystem is supported by JajanServer (jajanserver.com) alongside the Cloudflare edge network.',
          '14-Day Recycle Bin & Shared Buckets: Deleted VZ Desk files remain recoverable in the Recycle Bin for 14 days before automatic purge. Shared Buckets and the 2×3 sharing permissions matrix (Download/Copy/Shortcut) follow explicit owner access controls.',
        ],
        externalLinks: [
          { label: 'Overarching Ecosystem Terms (vz.gay/terms)', href: 'https://vz.gay/terms' },
        ],
      },
      {
        id: 'indonesia-law',
        code: '02',
        title: 'Indonesian Corporate, Developer & Government Compliance (PSE)',
        summary: 'Governing law of the Republic of Indonesia, UU ITE, UU PDP, and Komdigi PSE compliance.',
        paragraphs: [
          'These Terms are governed by and construed under the laws of the Republic of Indonesia. PT Galeri Langkah Bahagia Yuwana operates VZ Desk as an electronic system operator in compliance with applicable Indonesian statutory and ministerial regulations.',
          'Users must not use VZ Desk, any of the 17 hybrid apps, or view.vz.gay publishing to store or distribute unlawful content under Indonesian law, including electronic fraud, illegal gambling, non-consensual material, malware, unauthorized access, or intellectual property infringement.',
        ],
        bullets: [
          'Electronic Information and Transactions Law (UU ITE No. 11/2008 as amended by UU No. 19/2016 and UU No. 1/2024): Compliance for electronic records, authentication integrity, and prohibited cyber acts.',
          'Personal Data Protection Law (UU PDP No. 27/2022): Lawful, transparent, purpose-limited processing of personal data and enforcement of data subject rights.',
          'Government Regulation No. 71/2019 (PSTE) & Private Electronic System Operator (PSE Lingkup Privat — Komdigi): Governance of electronic systems, lawful takedown compliance upon valid authority orders, and accessible abuse reporting.',
          'Disputes that cannot be resolved amicably are subject to the competent legal jurisdiction of the Republic of Indonesia.',
        ],
      },
      {
        id: 'tld-gay-policy',
        code: '03',
        title: '.gay TLD Registry Compliance (GoDaddy Registry)',
        summary: 'Rights protections policy, zero tolerance for hate speech, and rapid enforcement.',
        paragraphs: [
          'All properties under vz.gay (including desk.vz.gay, 17 app subdomains, view.vz.gay, pub.vz.gay, mail.vz.gay, links.vz.gay, and files.vz.gay) strictly adhere to the .gay Top-Level Domain policies administered by GoDaddy Registry / Registry Services LLC, including the .gay Rights Protections Policy.',
          'PT Galeri Langkah Bahagia Yuwana enforces a strict zero-tolerance policy against using workspaces, links, or public pages for hate speech, harassment, doxxing, intimidation, or anti-LGBTQ+ abuse.',
        ],
        bullets: [
          'Using any .gay hostname to incite violence, demean, or discriminate against individuals or protected groups based on sexual orientation, gender identity, race, or religion is strictly prohibited.',
          'Verified violations of the .gay Rights Protections Policy result in immediate removal of view.vz.gay publications, revocation of /s/ links, and suspension of the associated SSO account.',
        ],
        externalLinks: [
          { label: '.gay TLD Policies (GoDaddy Registry)', href: 'https://www.registry.gay/policies' },
        ],
      },
      {
        id: 'cctld-li-policy',
        code: '04',
        title: '.li ccTLD Registry Compliance (SWITCH Registry — Liechtenstein)',
        summary: 'Anti-phishing, anti-malware, and abuse rules for connected @imy.li & imy.li/s/ services.',
        paragraphs: [
          'VZ Desk integrates with email and URL shortening infrastructure operating on imy.li (including @imy.li and *.imy.li addresses in VZ Mail and imy.li/s/ shortlinks in VZ Links). The .li domain is the official country-code Top-Level Domain (ccTLD) for Liechtenstein administered by SWITCH Registry.',
          'All users shortening VZ Desk links via imy.li/s/ or sending mail via connected VZ Mail services must comply with SWITCH Registry Terms and anti-abuse technical standards.',
        ],
        bullets: [
          'Using imy.li/s/ shortlinks or @imy.li addresses for phishing, credential harvesting, malware/ransomware delivery, command-and-control relays, or bulk spam is strictly forbidden.',
          'In accordance with SWITCH Registry and CERT/CSIRT abuse procedures, we reserve the right to immediately disable abusive links or accounts without prior notice to protect the integrity of the .li ccTLD.',
        ],
        externalLinks: [
          { label: '.li ccTLD Terms & Conditions (SWITCH / nic.li)', href: 'https://www.nic.li/li/en/agb/' },
        ],
      },
      {
        id: 'ugc-sharing-rules',
        code: '05',
        title: 'UGC Publishing (view.vz.gay / pub.vz.gay), No-Index Links & Reserved Handles',
        summary: 'User ownership across all 17 file types, copyright/DMCA takedowns, and reserved system names.',
        paragraphs: [
          'You retain full ownership of all documents, spreadsheets, presentations, diagrams, 3D scenes, econometrics datasets, and works created in VZ Desk. When you choose "Published Indexed UGC", you grant PT Galeri Langkah Bahagia Yuwana a non-exclusive license to host and publicly serve that content on view.vz.gay and its alias pub.vz.gay along with SEO metadata (/sitemap.xml and JSON-LD).',
          'For "Public via Secret Link (/s/<token>)", our servers emit HTTP X-Robots-Tag: noindex, nofollow, noarchive headers to block search engine indexing. You remain responsible for safeguarding who receives secret link URLs.',
        ],
        bullets: [
          'You warrant that published view.vz.gay content does not infringe third-party copyrights (DMCA / Indonesian Copyright Law No. 28/2014), trademarks, or trade secrets.',
          'Reserved System Handles: Slugs and handles such as admin, root, support, security, abuse, legal, privacy, api, auth, billing, galbay, and official vz.gay service names are reserved and may be reclaimed.',
        ],
      },
      {
        id: 'ecosystem-lifecycle',
        code: '06',
        title: 'Connected Ecosystem Data Lifecycles (VZ Mail, Links, Files)',
        summary: 'Retention boundaries across connected vz.gay services synced via Galbay SSO.',
        paragraphs: [
          'VZ Desk displays synced records from VZ Mail, VZ Links, and VZ Files without overwriting their independent storage systems. Each connected service maintains its own lifecycle guarantees:',
        ],
        bullets: [
          'VZ Mail (mail.vz.gay): Local-First IndexedDB client storage paired with a maximum 72-hour Pop-and-Purge edge transit queue.',
          'VZ Links (links.vz.gay): Deleted links and Bio pages enter a 14-day Recycle Bin; permanent Bio deletion triggers a 3-day anti-squatting cooldown.',
          'VZ Files (files.vz.gay): Deleting a history item moves it to a 14-day Recycle Bin. Underlying files stored on external partner storage (VikingFiles) remain hosted on VikingFiles unless permanently deleted with a linked User Hash or expired automatically for anonymous uploads.',
        ],
      },
    ],
    privacySections: [
      {
        id: 'data-controller',
        code: '01',
        title: 'Data Controller & Indonesian Personal Data Protection (UU PDP)',
        summary: 'Entity responsible for your data and core data protection commitments.',
        paragraphs: [
          'The Data Controller for VZ Desk is PT Galeri Langkah Bahagia Yuwana ("galbay"). Personal data is processed in accordance with Law No. 27 of 2022 on Personal Data Protection (UU PDP) following principles of lawfulness, purpose limitation, transparency, accuracy, and security.',
          'We do not sell your personal data, private document content, VZ Contacts address books, or synced file histories to third-party data brokers or ad networks.',
        ],
      },
      {
        id: 'sso-identity',
        code: '02',
        title: 'Auth0 SSO Account Identity (accounts.vz.gay) vs @imy.li Aliases',
        summary: 'Strict separation between Auth0 SSO login emails for ACL sharing and @imy.li mail aliases.',
        paragraphs: [
          'Unified authentication across galbay services is powered by Auth0 by Okta at accounts.vz.gay (tenant: galbay). Upon sign-in, we process only your unique identifier (Auth0 sub), display name, verified SSO email address, and optional avatar to enforce ownership and cross-service sync.',
          'Restricted document ACLs ("Restricted by SSO Email") verify your Auth0 SSO login email rather than @imy.li mail aliases (unless that address is explicitly your Auth0 login email). Profile and session controls are managed securely inside the VZ Desk SSO Account Panel.',
        ],
      },
      {
        id: 'sharing-visibility-privacy',
        code: '03',
        title: 'Privacy Guarantees Across the 4-Tier Sharing Model',
        summary: 'How visibility controls protect Private, SSO-Restricted, Unlisted No-Index, and Published files.',
        paragraphs: [
          'You control visibility on a per-document basis across all 17 VZ Desk apps:',
        ],
        bullets: [
          'Private (Owner Only): Accessible strictly by the owning Auth0 sub / verified SSO email.',
          'Restricted by SSO Email / VZ Groups: Evaluated on the server/Worker against explicit email grants and group rosters; always served with X-Robots-Tag: noindex, nofollow, noarchive.',
          'Public via Secret Link (/s/<token>): Owner PII (ownerEmail, ownerSub, ACL lists) is stripped before rendering, with X-Robots-Tag: noindex, nofollow, noarchive and Cache-Control: private, no-store enforced automatically.',
          'Published UGC (view.vz.gay / pub.vz.gay): Publicly readable and search-indexed. Private owner emails remain redacted from public API responses.',
        ],
      },
      {
        id: 'zero-knowledge-vault',
        code: '04',
        title: 'Zero-Knowledge Encryption (.anf) & Protected Communication Storage',
        summary: 'Your 12-word phrase never leaves your device; internal chat, group, and contact records support encryption at rest.',
        paragraphs: [
          'The Universal .anf Vault encrypts all 17 VZ Desk document types, double-encrypted ZIP archives, and Polyglot containers entirely in your browser using the Web Crypto API (AES-256-GCM + 200,000-iteration PBKDF2-SHA256) with optional local Passkey/Biometric quick unlock. Recovery phrases and passphrases are never transmitted to our servers or databases.',
          'VZ Chat, VZ Groups, and VZ Contacts records are scoped per owner and protected with AES-256-GCM encryption at rest on the edge database when the service encryption key is configured.',
        ],
      },
      {
        id: 'pdp-rights',
        code: '05',
        title: 'Data Subject Rights (UU PDP) & Erasure Requests',
        summary: 'Access, portability, rectification, and deletion rights.',
        paragraphs: [
          'Under UU PDP No. 27/2022, you have the right to know how your data is processed, rectify inaccuracies, export portable copies (.md, .csv, .svg, .obj, .vcf, .anf), withdraw consent, and request account or data deletion.',
          'To submit an official privacy or data protection request, email privacy@vz.gay or use the Abuse & Compliance form under the "Privacy & UU PDP Request" category.',
        ],
      },
    ],
    storageIntro:
      'Below is the complete, transparent list of infrastructure providers, file storage hosts, and sub-processors powering VZ Desk and its connected vz.gay ecosystem services:',
    storageRows: [
      {
        id: 'cloudflare',
        provider: 'Cloudflare, Inc.',
        role: 'Edge Compute, SQL Database, Object Storage & DNS',
        dataStored:
          'Workspace documents & ACL metadata (D1 SQLite), binary file/export assets (R2 Object Storage), config & abuse ticket cache (Workers KV), real-time collaboration sessions (Durable Objects), and security edge logs.',
        retention: 'While workspace documents remain active; edge security logs rotate per Cloudflare retention schedules.',
        jurisdiction: 'Global Cloudflare Edge Network (US / EU / Regional)',
        policyLabel: 'Cloudflare Privacy Policy',
        policyUrl: 'https://www.cloudflare.com/privacypolicy/',
        termsUrl: 'https://www.cloudflare.com/terms/',
      },
      {
        id: 'vikingfiles',
        provider: 'VikingFiles / VikingFile',
        role: 'External File Storage Partner for Synced VZ Files (files.vz.gay)',
        dataStored:
          'Physical files uploaded through VZ Files (files.vz.gay) whose transfer history entries appear inside VZ Desk Ecosystem Sync.',
        retention:
          'Governed by VikingFiles storage terms. Deleting a VZ Files entry moves it to a 14-day Recycle Bin; physical removal from VikingFiles occurs only on permanent delete with a linked User Hash or automatic expiry for anonymous uploads.',
        jurisdiction: 'External VikingFiles Storage Infrastructure',
        policyLabel: 'VikingFiles Terms & Portal',
        policyUrl: 'https://vikingfile.com/terms',
        termsUrl: 'https://vikingfiles.com',
      },
      {
        id: 'auth0',
        provider: 'Auth0 by Okta',
        role: 'Unified Single Sign-On Provider (accounts.vz.gay · Tenant galbay)',
        dataStored:
          'SSO identity claims (sub, verified SSO email, display name, encrypted auth credentials/MFA, and authentication audit logs).',
        retention: 'Retained while your galbay SSO account is active or until an erasure request is completed.',
        jurisdiction: 'United States / Okta Cloud Infrastructure',
        policyLabel: 'Okta / Auth0 Privacy Policy',
        policyUrl: 'https://www.okta.com/privacy-policy/',
      },
      {
        id: 'gemini',
        provider: 'Google Gemini API (Optional / Opt-In)',
        role: 'Server-Side Deep Thinking Assistant',
        dataStored:
          'Only the document excerpt and prompt you explicitly submit when clicking "Analyze" inside the AI panel. No background scanning occurs.',
        retention: 'Proxied server-side with no permanent AI prompt log stored by VZ Desk; governed by Google Gemini API Terms.',
        jurisdiction: 'Google Cloud / United States',
        policyLabel: 'Gemini API Additional Terms',
        policyUrl: 'https://ai.google.dev/gemini-api/terms',
      },
      {
        id: 'local-browser',
        provider: 'User Device (Browser Storage & .anf Vault)',
        role: 'Client-Side AES-256-GCM Encryption (.anf) & Local Preferences',
        dataStored:
          'Encrypted .anf archives (plus legacy .cvp/.enc decryption), PIN-encrypted local 12-word vault blob, theme/language preferences, and local VZ Mail IndexedDB records.',
        retention: 'Controlled exclusively by the user on their own device.',
        jurisdiction: 'User Local Device',
        policyLabel: 'W3C Web Crypto Specification',
        policyUrl: 'https://www.w3.org/TR/WebCryptoAPI/',
      },
    ],
    storageNotes: [
      'Global Infrastructure Sponsor: Server operations, testing, and network support across the vz.gay ecosystem are sponsored by JajanServer (jajanserver.com). JajanServer does not access private user documents or encrypted .anf vaults.',
      'Ecosystem Service Isolation: VZ Desk never overwrites independent data belonging to mail.vz.gay, links.vz.gay, or files.vz.gay. Sync strictly accesses records scoped to your verified SSO identity.',
    ],
    abuseCategories: [
      {
        id: 'gay_rights',
        label: '.gay TLD Policy Violation (Hate Speech / Harassment)',
        hint: 'Report anti-LGBTQ+ abuse, harassment, or hate speech on any *.vz.gay host.',
        escalationEmail: LEGAL_CONTACTS.abuse,
      },
      {
        id: 'li_phishing_spam',
        label: '.li ccTLD Abuse (Phishing, Malware, Spam on @imy.li / imy.li/s/)',
        hint: 'Report malicious imy.li/s/ shortlinks or phishing/spam originating from .li services.',
        escalationEmail: LEGAL_CONTACTS.abuse,
      },
      {
        id: 'dmca_copyright',
        label: 'Copyright / DMCA Takedown on view.vz.gay',
        hint: 'Submit a copyright infringement takedown notice for published UGC content.',
        escalationEmail: LEGAL_CONTACTS.legal,
      },
      {
        id: 'uu_pdp_privacy',
        label: 'Privacy, Data Erasure & UU PDP Subject Request',
        hint: 'Request access, correction, or deletion of personal data under Indonesian Law No. 27/2022.',
        escalationEmail: LEGAL_CONTACTS.privacy,
      },
      {
        id: 'other',
        label: 'Indonesian Law / PSE Compliance / Security Report',
        hint: 'Report unlawful content under Indonesian law, security vulnerabilities, or authority inquiries.',
        escalationEmail: LEGAL_CONTACTS.legal,
      },
    ],
  },
};
