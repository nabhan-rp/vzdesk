import type { DeskDocType, Language, VzDeskGroupId } from '../types/desk';

export interface DeskCopy {
  nav: {
    workspace: string;
    allFiles: string;
    starred: string;
    editorsGroup: string;
    ecosystemSyncGroup: string;
    ecosystemGroup: string;
    suiteHub: string;
    ugcDirectory: string;
    backToPortal: string;
    accountDashboard: string;
    newFile: string;
    syncMail: string;
    syncLinks: string;
    syncFiles: string;
    hostModeLabel: string;
    backToHub: string;
    legalCenter: string;
    changelog: string;
    anfVault: string;
    abuseInbox: string;
  };
  docTypes: Record<DeskDocType, { label: string; short: string; domain: string; ext: string }>;
  topBar: {
    searchPlaceholder: string;
    aiThink: string;
    activity: string;
    shortcuts: string;
    snapshotSaved: string;
    vault: string;
    share: string;
    authSignIn: string;
    authConnected: string;
    realtimeLive: string;
    realtimeSyncing: string;
    realtimeOffline: string;
    collaborators: string;
    saved: string;
    saving: string;
    themeLight: string;
    themeDark: string;
  };
  home: {
    title: string;
    subtitle: string;
    quickCreate: string;
    recentFiles: string;
    filterAll: string;
    colTitle: string;
    colType: string;
    colFolder: string;
    colAccess: string;
    colUpdated: string;
    colVersion: string;
    colActions: string;
    openAction: string;
    shareAction: string;
    duplicateAction: string;
    deleteAction: string;
    starAction: string;
    emptyTitle: string;
    emptySubtitle: string;
    emptyCta: string;
    importEnc: string;
    statTotalFiles: string;
    statActiveEditors: string;
    statEdgeTarget: string;
  };
  sharing: {
    title: string;
    subtitle: string;
    privateTitle: string;
    privateDesc: string;
    restrictedTitle: string;
    restrictedDesc: string;
    unlistedTitle: string;
    unlistedDesc: string;
    publishedTitle: string;
    publishedDesc: string;
    ssoEmailNote: string;
    addEmailPlaceholder: string;
    addEmailBtn: string;
    groupsHeading: string;
    contactsPickLabel: string;
    unlistedCopyLink: string;
    unlistedPreview: string;
    unlistedNoIndexNote: string;
    unlistedAllowEdit: string;
    publishSlugLabel: string;
    publishTitleLabel: string;
    publishDescLabel: string;
    publishCategoryLabel: string;
    publishPrimaryUrl: string;
    publishAliasUrl: string;
    publishPreviewBtn: string;
    shortenViaLinks: string;
    savePolicy: string;
    savedNotice: string;
    roles: { viewer: string; commenter: string; editor: string };
    badges: { private: string; restricted: string; unlisted: string; published: string };
  };
  editors: {
    docs: {
      writeMode: string;
      splitMode: string;
      previewMode: string;
      words: string;
      chars: string;
      minRead: string;
      exportMd: string;
      exportDoc: string;
      printPdf: string;
      encryptEnc: string;
    };
    sheets: {
      formulaPlaceholder: string;
      addRow: string;
      addCol: string;
      importCsv: string;
      exportCsv: string;
      exportXls: string;
      formulaHint: string;
    };
    presentations: {
      slidesLabel: string;
      addSlide: string;
      presentMode: string;
      exitPresent: string;
      prevSlide: string;
      nextSlide: string;
      exportHtml: string;
      themeEditorial: string;
      themeSlate: string;
      themeBlueprint: string;
    };
    flowcharts: {
      addStart: string;
      addProcess: string;
      addDecision: string;
      addStorage: string;
      addEdge: string;
      connectMode: string;
      connectingFrom: string;
      deleteNode: string;
      exportSvg: string;
      exportPng: string;
      inspectorTitle: string;
      labelField: string;
      sublabelField: string;
      kindField: string;
      hint: string;
    };
    forms: {
      builderTab: string;
      previewTab: string;
      responsesTab: string;
      addField: string;
      exportCsv: string;
      openInSheets: string;
      submitSuccess: string;
      noResponses: string;
      requiredLabel: string;
      respondentPlaceholder: string;
    };
  };
  suite: {
    title: string;
    subtitle: string;
    openBuiltIn: string;
    launchSubdomain: string;
    integratedLabel: string;
    subdomainLabel: string;
    groups: Record<VzDeskGroupId, { title: string; subtitle: string }>;
  };
  ai: {
    title: string;
    subtitle: string;
    placeholder: string;
    send: string;
    thinking: string;
    insertIntoDoc: string;
    copyResult: string;
    copied: string;
    quickPrompts: Record<string, { label: string; prompt: string }[]>;
  };
  vault: {
    title: string;
    subtitle: string;
    encryptTab: string;
    decryptTab: string;
    passphraseLabel: string;
    passphrasePlaceholder: string;
    encryptDownload: string;
    selectEncFile: string;
    decryptAndOpen: string;
  };
  auth: {
    title: string;
    subtitle: string;
    signOut: string;
    auth0LoginCta: string;
    auth0SignupCta: string;
    localAccountNote: string;
    gateTitle: string;
    gateSubtitle: string;
    checkingSession: string;
  };
  footer: {
    platformTagline: string;
    operatorLabel: string;
    ecosystemHeading: string;
    legalHeading: string;
    partnersHeading: string;
    termsLink: string;
    privacyLink: string;
    storageLink: string;
    abuseLink: string;
    changelogLink: string;
    devStatusLabel: string;
    complianceLine: string;
    copyrightPrefix: string;
  };
  legal: {
    pageTitle: string;
    pageSubtitle: string;
    backToWorkspace: string;
    printDoc: string;
    lastUpdatedLabel: string;
    tocTitle: string;
    copyEmail: string;
    copied: string;
    tabs: {
      terms: string;
      privacy: string;
      storage: string;
      abuse: string;
    };
    storageCols: {
      provider: string;
      role: string;
      data: string;
      retention: string;
      policy: string;
    };
    abuseForm: {
      heading: string;
      subtitle: string;
      categoryLabel: string;
      targetUrlLabel: string;
      targetUrlPlaceholder: string;
      reporterNameLabel: string;
      reporterNamePlaceholder: string;
      reporterEmailLabel: string;
      reporterEmailPlaceholder: string;
      detailsLabel: string;
      detailsPlaceholder: string;
      submitBtn: string;
      submittingBtn: string;
      directEscalationTitle: string;
      successTitle: string;
      successTicketLabel: string;
      successEscalationLabel: string;
      successEmailSentNote: string;
      successEmailQueuedNote: string;
      openOwnerInboxBtn: string;
      submitAnother: string;
    };
  };
  moderation: {
    pageTitle: string;
    pageSubtitle: string;
    ownerOnlyBadge: string;
    brevoActiveLabel: string;
    brevoQueueOnlyLabel: string;
    backToWorkspace: string;
    openAbuseForm: string;
    refreshBtn: string;
    searchPlaceholder: string;
    statTotal: string;
    filterAll: string;
    emptyTitle: string;
    emptySubtitle: string;
    deleteBtn: string;
    confirmDeleteBtn: string;
    cancelDeleteBtn: string;
    deletingBtn: string;
    reporterLabel: string;
    targetUrlLabel: string;
    escalationLabel: string;
    receivedAtLabel: string;
    emailSentLabel: string;
    emailQueuedLabel: string;
    copyBtn: string;
    copiedBtn: string;
    accessDeniedTitle: string;
    accessDeniedBody: string;
    categories: {
      gay_rights: string;
      li_phishing_spam: string;
      dmca_copyright: string;
      uu_pdp_privacy: string;
      other: string;
    };
  };
  changelog: {
    pageTitle: string;
    pageSubtitle: string;
    devNoticeTitle: string;
    devNoticeBody: string;
    currentBuildLabel: string;
    backToWorkspace: string;
    roadmapHeading: string;
    roadmapSubtitle: string;
    filters: {
      all: string;
      apps: string;
      publishing: string;
      sync: string;
      legal_infra: string;
    };
  };
  shortcuts: {
    title: string;
    subtitle: string;
    close: string;
    searchPlaceholder: string;
    resetAll: string;
    resetOne: string;
    edit: string;
    cancel: string;
    pressKeys: string;
    unassigned: string;
    editorScope: string;
    noMatches: string;
    conflictMessage: string;
    conflictSwap: string;
    conflictOverride: string;
    footerHint: string;
    actionsCount: string;
    categories: {
      document: string;
      navigation: string;
      tools: string;
    };
    actions: Record<
      | 'create_new'
      | 'save_snapshot'
      | 'open_share'
      | 'toggle_activity'
      | 'toggle_ai'
      | 'view_home'
      | 'view_suite'
      | 'view_ecosystem'
      | 'view_ugc'
      | 'view_vault'
      | 'focus_search'
      | 'open_vault_modal'
      | 'open_shortcuts',
      { label: string; desc: string }
    >;
  };
  activityLog: {
    title: string;
    close: string;
    noActiveDoc: string;
    eventsUnit: string;
    snapshotPlaceholder: string;
    saveSnapshot: string;
    searchPlaceholder: string;
    emptyTitle: string;
    emptySubtitle: string;
    filteredEmptyTitle: string;
    filteredEmptySubtitle: string;
    filters: {
      all: string;
      edited: string;
      renamed: string;
      sharing: string;
      snapshot: string;
    };
    actionLabels: {
      created: string;
      edited: string;
      renamed: string;
      sharing: string;
      snapshot: string;
    };
  };
}

const DEFAULT_PROMPTS_ID = [
  {
    label: 'Ringkas & Susun Rencana Aksi',
    prompt: 'Ringkas berkas VZ Desk ini secara terstruktur dan berikan 3 langkah tindak lanjut praktis.',
  },
  {
    label: 'Optimasi Publikasi view.vz.gay',
    prompt: 'Buatkan judul SEO, deskripsi meta (120–155 karakter), dan struktur konten terbaik agar berkas ini optimal saat dipublikasikan di view.vz.gay.',
  },
];

const DEFAULT_PROMPTS_EN = [
  {
    label: 'Summarize & Action Plan',
    prompt: 'Summarize this VZ Desk file concisely and propose 3 high-impact next steps.',
  },
  {
    label: 'Optimize for view.vz.gay SEO',
    prompt: 'Draft an SEO title, 140-char meta description, and readability improvements for publishing this file on view.vz.gay.',
  },
];

export const DESK_COPY: Record<Language, DeskCopy> = {
  id: {
    nav: {
      workspace: 'Ruang Kerja',
      allFiles: 'Semua Berkas',
      starred: 'Berbintang',
      editorsGroup: '17 Aplikasi VZ Desk',
      ecosystemSyncGroup: 'Sinkronisasi Galbay SSO',
      ecosystemGroup: 'Publikasi & Layanan',
      suiteHub: 'Katalog 17 Aplikasi',
      ugcDirectory: 'Publikasi view.vz.gay',
      backToPortal: 'Portal vz.gay',
      accountDashboard: 'Panel Akun SSO',
      newFile: 'Buat Berkas Baru',
      syncMail: 'VZ Mail (mail.vz.gay)',
      syncLinks: 'VZ Links (links.vz.gay)',
      syncFiles: 'VZ Files (files.vz.gay)',
      hostModeLabel: 'Mode Subdomain',
      backToHub: 'Kembali ke desk.vz.gay',
      legalCenter: 'Pusat Legal & Privasi',
      changelog: 'Catatan Rilis',
      anfVault: 'Brankas .anf',
      abuseInbox: 'Kotak Masuk Abuse',
    },
    docTypes: {
      docs: { label: 'VZ Docs', short: 'Docs', domain: 'docs.vz.gay', ext: '.odt / .doc / .md' },
      sheets: { label: 'VZ Sheets', short: 'Sheets', domain: 'sheets.vz.gay', ext: '.ods / .xls / .csv' },
      presentations: { label: 'VZ Presentations', short: 'Slides', domain: 'presentations.vz.gay', ext: '.odp / .html / PDF' },
      forms: { label: 'VZ Forms', short: 'Forms', domain: 'forms.vz.gay', ext: '.csv / .ods' },
      diary: { label: 'VZ Diary', short: 'Diary', domain: 'diary.vz.gay', ext: 'PDF / OneNote / .odt' },
      press: { label: 'VZ Press', short: 'Press', domain: 'press.vz.gay', ext: 'A4 PDF / .odt' },
      flowcharts: { label: 'VZ Flowcharts', short: 'Flowcharts', domain: 'flowcharts.vz.gay', ext: '.svg / .png / .odg' },
      draw: { label: 'VZ Draw', short: 'Draw', domain: 'draw.vz.gay', ext: '.svg / .png / .odg' },
      craft: { label: 'VZ Craft', short: 'Craft 3D', domain: 'craft.vz.gay', ext: '.obj / .stl / .ply' },
      design: { label: 'VZ Design', short: 'Design', domain: 'design.vz.gay', ext: 'PNG / JPG / .svg' },
      motion: { label: 'VZ Motion', short: 'Motion', domain: 'motion.vz.gay', ext: '.gif / .mp4 / .3gp' },
      math: { label: 'VZ Math', short: 'Math', domain: 'math.vz.gay', ext: '.odf / f(x) / .csv' },
      ekonometrics: { label: 'VZ Ekonometrics', short: 'Ekonometrics', domain: 'ekonometrics.vz.gay', ext: 'OLS / .ods / .csv' },
      metrics: { label: 'VZ Metrics', short: 'Metrics', domain: 'metrics.vz.gay', ext: '.ods / .csv' },
      chat: { label: 'VZ Chat', short: 'Chat', domain: 'chat.vz.gay', ext: '.txt / .odt' },
      groups: { label: 'VZ Groups', short: 'Groups', domain: 'groups.vz.gay', ext: '.csv / .ods' },
      contacts: { label: 'VZ Contacts', short: 'Contacts', domain: 'contacts.vz.gay', ext: '.vcf / .csv / .ods' },
    },
    topBar: {
      searchPlaceholder: 'Cari berkas, subdomain, atau slug view.vz.gay...',
      aiThink: 'Penalaran AI',
      activity: 'Aktivitas',
      shortcuts: 'Pintasan Keyboard',
      snapshotSaved: 'Snapshot tersimpan',
      vault: 'Brankas .anf',
      share: 'Bagikan',
      authSignIn: 'Akun SSO',
      authConnected: 'SSO Aktif',
      realtimeLive: 'Kolaborasi Aktif',
      realtimeSyncing: 'Menyinkronkan...',
      realtimeOffline: 'Mode Lokal',
      collaborators: 'kolaborator',
      saved: 'Tersimpan',
      saving: 'Menyimpan...',
      themeLight: 'Terang',
      themeDark: 'Gelap',
    },
    home: {
      title: 'Ruang Kerja Hybrid VZ Desk',
      subtitle:
        '17 aplikasi kolaboratif di desk.vz.gay dan subdomain khusus masing-masing, tersinkron dengan VZ Mail, VZ Links, VZ Files, serta publikasi UGC di view.vz.gay.',
      quickCreate: 'Mulai Cepat — 17 Aplikasi VZ Desk',
      recentFiles: 'Berkas Ruang Kerja',
      filterAll: 'Semua',
      colTitle: 'Nama Berkas',
      colType: 'Aplikasi & Subdomain',
      colFolder: 'Folder',
      colAccess: 'Akses & Publikasi',
      colUpdated: 'Diperbarui',
      colVersion: 'Revisi',
      colActions: 'Aksi',
      openAction: 'Buka',
      shareAction: 'Bagikan',
      duplicateAction: 'Duplikat',
      deleteAction: 'Hapus',
      starAction: 'Bintang',
      emptyTitle: 'Belum ada berkas untuk filter ini',
      emptySubtitle:
        'Buat berkas baru pada aplikasi ini atau pilih kategori lain untuk mulai berkolaborasi secara real-time.',
      emptyCta: 'Buat Berkas Baru',
      importEnc: 'Buka Berkas .anf / .cvp / .enc',
      statTotalFiles: 'Total Berkas',
      statActiveEditors: 'Aplikasi Aktif',
      statEdgeTarget: 'Publikasi UGC',
    },
    sharing: {
      title: 'Bagikan & Publikasi Berkas',
      subtitle: 'Atur privasi, akses email SSO Auth0, tautan publik noindex, atau publikasi terindeks ke view.vz.gay.',
      privateTitle: 'Privat (Hanya Pemilik)',
      privateDesc: 'Hanya akun SSO Auth0 pemilik dokumen yang dapat melihat dan menyunting.',
      restrictedTitle: 'Terbatas ke Email SSO Tertentu',
      restrictedDesc: 'Hanya pengguna yang login memakai email SSO Auth0 terdaftar (bukan alias @imy.li).',
      unlistedTitle: 'Publik via Tautan Rahasia (No-Index)',
      unlistedDesc: 'Siapa saja dengan tautan khusus dapat membuka; diblokir dari mesin pencari (X-Robots-Tag: noindex, nofollow).',
      publishedTitle: 'Publikasi UGC Terindeks (view.vz.gay)',
      publishedDesc: 'Dipublikasikan secara terbuka untuk semua 17 tipe file di view.vz.gay dan alias pub.vz.gay dengan SEO penuh.',
      ssoEmailNote: 'Masukkan email login SSO Auth0 (mis. nama@gmail.com) yang dipakai di accounts.vz.gay — bukan alamat @imy.li kecuali memang terdaftar sebagai email SSO.',
      addEmailPlaceholder: 'email.sso@domain.com',
      addEmailBtn: 'Tambah Akses',
      groupsHeading: 'Bagikan ke Grup VZ Groups',
      contactsPickLabel: 'Pilih cepat dari VZ Contacts:',
      unlistedCopyLink: 'Salin Tautan Rahasia',
      unlistedPreview: 'Pratinjau Tautan No-Index',
      unlistedNoIndexNote: 'Header HTTP X-Robots-Tag: noindex, nofollow, noarchive aktif secara otomatis.',
      unlistedAllowEdit: 'Izinkan penyuntingan kolaboratif lewat tautan rahasia',
      publishSlugLabel: 'Slug Publikasi',
      publishTitleLabel: 'Judul SEO (Title & OpenGraph)',
      publishDescLabel: 'Deskripsi Meta SEO (120–160 karakter)',
      publishCategoryLabel: 'Kategori Konten',
      publishPrimaryUrl: 'URL Kanonis Utama',
      publishAliasUrl: 'Alias Addon',
      publishPreviewBtn: 'Buka Pratinjau view.vz.gay',
      shortenViaLinks: 'Persingkat via VZ Links',
      savePolicy: 'Simpan Pengaturan Akses',
      savedNotice: 'Kebijakan akses & publikasi diperbarui.',
      roles: { viewer: 'Pembaca', commenter: 'Komentator', editor: 'Editor' },
      badges: {
        private: 'Privat',
        restricted: 'SSO Email',
        unlisted: 'Link No-Index',
        published: 'view.vz.gay',
      },
    },
    editors: {
      docs: {
        writeMode: 'Tulis',
        splitMode: 'Belah',
        previewMode: 'Pratinjau',
        words: 'kata',
        chars: 'karakter',
        minRead: 'mnt baca',
        exportMd: 'Unduh .md',
        exportDoc: 'Ekspor .doc',
        printPdf: 'Cetak / PDF',
        encryptEnc: 'Enkripsi .anf',
      },
      sheets: {
        formulaPlaceholder: 'Ketik nilai atau formula seperti =SUM(C2:C6), =AVG(D2:D6), =B2*C2',
        addRow: '+ Baris',
        addCol: '+ Kolom',
        importCsv: 'Impor CSV',
        exportCsv: 'Ekspor CSV',
        exportXls: 'Ekspor Excel (.xls)',
        formulaHint: 'Mendukung =SUM, =AVG, =MIN, =MAX, =COUNT, =ROUND dan referensi sel',
      },
      presentations: {
        slidesLabel: 'Daftar Slide',
        addSlide: '+ Slide Baru',
        presentMode: 'Mode Presenter',
        exitPresent: 'Keluar Presentasi',
        prevSlide: 'Sebelumnya',
        nextSlide: 'Berikutnya',
        exportHtml: 'Ekspor HTML Deck',
        themeEditorial: 'Editorial Terang',
        themeSlate: 'Obsidian Gelap',
        themeBlueprint: 'Cobalt Blueprint',
      },
      flowcharts: {
        addStart: '+ Mulai/Akhir',
        addProcess: '+ Proses',
        addDecision: '+ Keputusan',
        addStorage: '+ Penyimpanan',
        addEdge: '+ Layanan Cloud',
        connectMode: 'Hubungkan Node',
        connectingFrom: 'Pilih node tujuan untuk dihubungkan dari:',
        deleteNode: 'Hapus Node',
        exportSvg: 'Ekspor .svg',
        exportPng: 'Ekspor .png',
        inspectorTitle: 'Inspektor Node',
        labelField: 'Label Utama',
        sublabelField: 'Keterangan / Subdomain',
        kindField: 'Tipe Node',
        hint: 'Seret node untuk memindahkan posisi. Klik "Hubungkan Node" lalu pilih dua node untuk membuat alur.',
      },
      forms: {
        builderTab: 'Penyusun Formulir',
        previewTab: 'Pratinjau & Isi',
        responsesTab: 'Respons',
        addField: '+ Tambah Kolom',
        exportCsv: 'Ekspor CSV',
        openInSheets: 'Buka di VZ Sheets',
        submitSuccess: 'Respons tersimpan dan disiarkan real-time ke pemilik formulir.',
        noResponses: 'Belum ada respons masuk. Coba isi formulir pada tab Pratinjau & Isi.',
        requiredLabel: 'Wajib diisi',
        respondentPlaceholder: 'Nama atau email pengisi (opsional)',
      },
    },
    suite: {
      title: '17 Aplikasi Hybrid VZ Desk',
      subtitle:
        'Setiap aplikasi dapat dijalankan langsung di dalam hub desk.vz.gay maupun melalui subdomain khusus masing-masing dalam satu ekosistem terpadu.',
      openBuiltIn: 'Buka di desk.vz.gay',
      launchSubdomain: 'Mode Subdomain',
      integratedLabel: 'Aktif · 17/17',
      subdomainLabel: 'Subdomain Khusus',
      groups: {
        documents_publishing: {
          title: '01. Dokumen & Publikasi',
          subtitle: 'Pengolah kata, lembar kerja, presentasi, formulir, jurnal, dan tata letak cetak.',
        },
        visual_3d: {
          title: '02. Visual, Diagram & 3D',
          subtitle: 'Diagram alur sistem, ilustrasi vektor SVG, desain grafis, animasi, dan objek 3D.',
        },
        analytics_math: {
          title: '03. Analitik & Kuantitatif',
          subtitle: 'Kalkulator ilmiah, analisis ekonometrika OLS, dan dasbor metrik publikasi.',
        },
        communication: {
          title: '04. Komunikasi & Tim',
          subtitle: 'Pesan instan real-time, grup ACL email SSO, dan buku alamat vCard.',
        },
      },
    },
    ai: {
      title: 'Asisten Penalaran Mendalam',
      subtitle: 'Analisis mendalam untuk seluruh 17 jenis berkas VZ Desk dan optimasi publikasi view.vz.gay.',
      placeholder: 'Tanyakan analisis, formula, regresi, draf konten, atau optimasi SEO...',
      send: 'Analisis',
      thinking: 'Sedang menalar secara mendalam...',
      insertIntoDoc: 'Sisipkan ke Berkas',
      copyResult: 'Salin Hasil',
      copied: 'Disalin',
      quickPrompts: {
        default: DEFAULT_PROMPTS_ID,
        docs: [
          {
            label: 'Ringkas & Buat Poin Aksi',
            prompt: 'Ringkas dokumen ini secara padat dan buat daftar action items berprioritas dalam format Markdown.',
          },
          {
            label: 'Siapkan SEO view.vz.gay',
            prompt: 'Buatkan judul SEO, deskripsi meta 145 karakter, dan daftar kata kunci untuk mempublikasikan artikel ini di view.vz.gay.',
          },
        ],
        sheets: [
          {
            label: 'Analisis Angka & Formula',
            prompt: 'Analisis data tabel spreadsheet ini, hitung rasio efisiensi, dan sarankan 3 formula tambahan.',
          },
          {
            label: 'Analisis Efisiensi & Tren',
            prompt: 'Berdasarkan tabel ini, soroti komponen terbesar dan berikan 3 saran penghematan atau optimasi anggaran.',
          },
        ],
        ekonometrics: [
          {
            label: 'Interpretasi Regresi OLS',
            prompt: 'Interpretasikan slope, R-squared, korelasi, dan implikasi ekonomi dari dataset ekonometrika ini.',
          },
        ],
      },
    },
    vault: {
      title: 'Brankas Enkripsi .anf (Advanced/Archival Neural File)',
      subtitle:
        'Enkripsi AES-256-GCM + PBKDF2-SHA256 langsung di browser (Standar & Polyglot). Output selalu .anf; dapat mendekripsi .anf, .cvp, dan .enc.',
      encryptTab: 'Enkripsi ke .anf',
      decryptTab: 'Dekripsi .anf / .cvp / .enc',
      passphraseLabel: 'Passphrase Kustom / Kunci',
      passphrasePlaceholder: 'Minimal 4 karakter atau 12 kata...',
      encryptDownload: 'Enkripsi & Unduh .anf',
      selectEncFile: 'Pilih berkas .anf, .cvp, atau .enc',
      decryptAndOpen: 'Dekripsi & Pulihkan Berkas',
    },
    auth: {
      title: 'Akun Galbay SSO (accounts.vz.gay)',
      subtitle:
        'Identitas SSO terpadu lintas desk.vz.gay, 17 subdomain aplikasi, mail.vz.gay, links.vz.gay, dan files.vz.gay.',
      signOut: 'Keluar Sesi',
      auth0LoginCta: 'Masuk dengan Galbay SSO',
      auth0SignupCta: 'Daftar Akun Baru',
      localAccountNote:
        'Satu akun Galbay SSO berlaku otomatis di seluruh layanan ekosistem vz.gay.',
      gateTitle: 'Masuk ke Ruang Kerja VZ Desk',
      gateSubtitle:
        'Gunakan akun Galbay SSO Anda untuk mengakses dokumen, kolaborasi real-time, dan sinkronisasi ekosistem vz.gay.',
      checkingSession: 'Memeriksa sesi Galbay SSO...',
    },
    footer: {
      platformTagline:
        'Ruang kerja kolaboratif 17 aplikasi hybrid & publikasi UGC pada ekosistem vz.gay.',
      operatorLabel: 'Dioperasikan oleh PT Galeri Langkah Bahagia Yuwana ("galbay") · Republik Indonesia',
      ecosystemHeading: 'Ekosistem vz.gay',
      legalHeading: 'Legal & Kepatuhan',
      partnersHeading: 'Sponsor & Penyimpanan',
      termsLink: 'Syarat & Ketentuan',
      privacyLink: 'Kebijakan Privasi',
      storageLink: 'Penyimpanan & Sub-Prosesor',
      abuseLink: 'Lapor Abuse & DMCA',
      changelogLink: 'Changelog',
      devStatusLabel: 'Under Development',
      complianceLine: 'Patuh TLD .gay (GoDaddy) · ccTLD .li (SWITCH) · UU PDP & UU ITE (RI)',
      copyrightPrefix: '© 2026 PT Galeri Langkah Bahagia Yuwana (galbay).',
    },
    legal: {
      pageTitle: 'Pusat Legal, Privasi & Kepatuhan VZ Desk',
      pageSubtitle:
        'Dokumentasi resmi PT Galeri Langkah Bahagia Yuwana ("galbay") mencakup hukum Republik Indonesia (UU PDP, UU ITE, PSE Komdigi), kebijakan TLD .gay & ccTLD .li, serta transparansi penyimpanan Cloudflare, VikingFiles, dan Auth0.',
      backToWorkspace: 'Kembali ke Ruang Kerja',
      printDoc: 'Cetak / PDF',
      lastUpdatedLabel: 'Diperbarui',
      tocTitle: 'Daftar Pasal',
      copyEmail: 'Salin',
      copied: 'Disalin',
      tabs: {
        terms: 'Syarat & Ketentuan',
        privacy: 'Kebijakan Privasi',
        storage: 'Penyimpanan & Sub-Prosesor',
        abuse: 'Lapor Abuse & DMCA',
      },
      storageCols: {
        provider: 'Penyedia',
        role: 'Peran Infrastruktur',
        data: 'Data yang Disimpan / Diproses',
        retention: 'Retensi & Penghapusan',
        policy: 'Kebijakan Resmi',
      },
      abuseForm: {
        heading: 'Formulir Pelaporan Abuse, DMCA & Hak Privasi',
        subtitle:
          'Laporkan pelanggaran kebijakan TLD .gay, penyalahgunaan ccTLD .li (imy.li/s/ atau @imy.li), klaim hak cipta view.vz.gay, atau permintaan hak subjek data UU PDP.',
        categoryLabel: 'Kategori Laporan',
        targetUrlLabel: 'URL / Subdomain / Handle Terkait (Opsional untuk UU PDP)',
        targetUrlPlaceholder: 'https://view.vz.gay/... atau https://imy.li/s/...',
        reporterNameLabel: 'Nama Pelapor / Organisasi (Opsional)',
        reporterNamePlaceholder: 'Nama lengkap atau instansi',
        reporterEmailLabel: 'Email Kontak Pelapor',
        reporterEmailPlaceholder: 'nama@domain.com',
        detailsLabel: 'Uraian Pelanggaran / Permintaan',
        detailsPlaceholder:
          'Jelaskan detail pelanggaran, bukti pendukung, atau permintaan penghapusan data (minimal 15 karakter)...',
        submitBtn: 'Kirim Laporan Resmi',
        submittingBtn: 'Mengirim Laporan...',
        directEscalationTitle: 'Jalur Eskalasi Email Resmi Ekosistem vz.gay',
        successTitle: 'Laporan Anda telah tercatat di sistem kepatuhan VZ Desk.',
        successTicketLabel: 'Nomor Tiket Referensi',
        successEscalationLabel: 'Jalur Eskalasi Terkait',
        successEmailSentNote:
          'Notifikasi email otomatis via Brevo (noreply@imy.li) telah dikirim ke tim moderasi dan tanda terima resmi telah dikirim ke email Anda.',
        successEmailQueuedNote:
          'Tiket Anda telah tersimpan aman di antrean moderasi edge VZ Desk untuk segera ditinjau oleh tim kepatuhan.',
        openOwnerInboxBtn: 'Buka Kotak Masuk Moderasi (/moderation)',
        submitAnother: 'Buat Laporan Lain',
      },
    },
    moderation: {
      pageTitle: 'Kotak Masuk Moderasi & Kepatuhan (Abuse Inbox)',
      pageSubtitle:
        'Panel khusus Owner Galbay SSO untuk meninjau, menindaklanjuti, dan menghapus tiket laporan pelanggaran TLD .gay, ccTLD .li, DMCA view.vz.gay, serta hak subjek data UU PDP.',
      ownerOnlyBadge: 'Akses Terverifikasi Owner SSO',
      brevoActiveLabel: 'Notifikasi Email Brevo Aktif (noreply@imy.li)',
      brevoQueueOnlyLabel: 'Antrean Edge Aktif (Siap Brevo API)',
      backToWorkspace: 'Kembali ke Ruang Kerja',
      openAbuseForm: 'Buka Formulir Lapor Abuse',
      refreshBtn: 'Muat Ulang',
      searchPlaceholder: 'Cari ID tiket, email pelapor, URL target, atau isi laporan...',
      statTotal: 'Total Tiket',
      filterAll: 'Semua Kategori',
      emptyTitle: 'Tidak ada tiket laporan pada antrean ini',
      emptySubtitle:
        'Tiket pelaporan abuse, DMCA, atau permintaan privasi UU PDP yang masuk dari Pusat Legal akan tampil secara real-time di sini.',
      deleteBtn: 'Selesai / Hapus Tiket',
      confirmDeleteBtn: 'Ya, Hapus Permanen',
      cancelDeleteBtn: 'Batal',
      deletingBtn: 'Menghapus...',
      reporterLabel: 'Pelapor',
      targetUrlLabel: 'URL Target',
      escalationLabel: 'Jalur Eskalasi',
      receivedAtLabel: 'Waktu Masuk',
      emailSentLabel: 'Email Brevo Terkirim',
      emailQueuedLabel: 'Tersimpan di Antrean',
      copyBtn: 'Salin',
      copiedBtn: 'Disalin',
      accessDeniedTitle: 'Halaman Khusus Owner Ekosistem vz.gay',
      accessDeniedBody:
        'Kotak Masuk Moderasi hanya dapat diakses oleh akun SSO Owner utama yang terverifikasi melalui accounts.vz.gay.',
      categories: {
        gay_rights: 'Kebijakan .gay',
        li_phishing_spam: 'Phishing / .li',
        dmca_copyright: 'DMCA / Hak Cipta',
        uu_pdp_privacy: 'Privasi UU PDP',
        other: 'Lainnya',
      },
    },
    changelog: {
      pageTitle: 'Changelog & Peta Jalan VZ Desk',
      pageSubtitle:
        'Catatan kronologis pembaruan pengembangan 17 aplikasi hybrid, view.vz.gay, sinkronisasi Galbay SSO, dan keamanan Brankas .anf.',
      devNoticeTitle: 'Status Proyek: Under Development',
      devNoticeBody:
        'VZ Desk sedang dalam tahap pengembangan aktif sebelum rilis produksi penuh. Fitur dan integrasi layanan ekosistem vz.gay terus disempurnakan secara berkala.',
      currentBuildLabel: 'Build Pengembangan Aktif',
      backToWorkspace: 'Kembali ke Ruang Kerja',
      roadmapHeading: 'Peta Jalan Pengembangan Aktif',
      roadmapSubtitle: 'Tonggak utama yang sedang disiapkan menuju rilis produksi penuh.',
      filters: {
        all: 'Semua',
        apps: '17 Aplikasi',
        publishing: 'Sharing & view.vz.gay',
        sync: 'Galbay Sync',
        legal_infra: 'Legal & Platform',
      },
    },
    shortcuts: {
      title: 'Pintasan Keyboard Global',
      subtitle:
        'Sesuaikan kombinasi tombol untuk aksi ruang kerja dan editor. Preferensi tersimpan otomatis di browser Anda.',
      close: 'Tutup modal pintasan',
      searchPlaceholder: 'Cari aksi atau tombol pintasan...',
      resetAll: 'Reset Semua',
      resetOne: 'Kembalikan ke bawaan',
      edit: 'Ubah',
      cancel: 'Batal',
      pressKeys: 'Tekan tombol… (Esc batal)',
      unassigned: 'Belum diatur',
      editorScope: 'Editor',
      noMatches: 'Tidak ada pintasan yang cocok dengan pencarian Anda.',
      conflictMessage: 'sudah digunakan oleh',
      conflictSwap: 'Tukar Tombol',
      conflictOverride: 'Timpa',
      footerHint: 'Pintasan tanpa modifier otomatis dijeda saat mengetik di dalam input atau editor.',
      actionsCount: 'aksi',
      categories: {
        document: 'Dokumen & Editor',
        navigation: 'Pindah Tampilan',
        tools: 'Alat Global',
      },
      actions: {
        create_new: {
          label: 'Buat Berkas Baru',
          desc: 'Membuat dokumen baru sesuai filter aplikasi aktif atau VZ Docs.',
        },
        save_snapshot: {
          label: 'Simpan & Catat Snapshot',
          desc: 'Menyimpan perubahan segera dan menandai revisi di Log Aktivitas.',
        },
        open_share: {
          label: 'Bagikan & Publikasikan',
          desc: 'Membuka pengaturan berbagi 4 tingkat dan publikasi view.vz.gay.',
        },
        toggle_activity: {
          label: 'Buka / Tutup Log Aktivitas',
          desc: 'Menampilkan riwayat suntingan dan kolaborator pada sidebar kanan editor.',
        },
        toggle_ai: {
          label: 'Buka / Tutup Penalaran AI',
          desc: 'Menampilkan panel asisten Deep Think di sidebar kanan editor.',
        },
        view_home: {
          label: 'Pindah ke Beranda / Semua Berkas',
          desc: 'Menampilkan daftar seluruh berkas ruang kerja VZ Desk.',
        },
        view_suite: {
          label: 'Pindah ke Katalog 17 Aplikasi',
          desc: 'Membuka direktori 17 aplikasi hybrid VZ Desk.',
        },
        view_ecosystem: {
          label: 'Pindah ke Sinkronisasi Galbay',
          desc: 'Membuka panel sinkronisasi VZ Mail, VZ Links, dan VZ Files.',
        },
        view_ugc: {
          label: 'Pindah ke Publikasi view.vz.gay',
          desc: 'Membuka direktori dokumen UGC yang dipublikasikan.',
        },
        view_vault: {
          label: 'Pindah ke Brankas .anf',
          desc: 'Membuka halaman enkripsi & dekripsi Brankas .anf penuh.',
        },
        focus_search: {
          label: 'Fokus Pencarian Berkas',
          desc: 'Melompat ke Beranda dan langsung memfokuskan kotak pencarian.',
        },
        open_vault_modal: {
          label: 'Buka Modal Cepat .anf',
          desc: 'Membuka dialog cepat enkripsi atau dekripsi berkas .anf.',
        },
        open_shortcuts: {
          label: 'Buka Daftar Pintasan Keyboard',
          desc: 'Menampilkan atau menyesuaikan semua kombinasi pintasan global.',
        },
      },
    },
    activityLog: {
      title: 'Log Aktivitas Dokumen',
      close: 'Tutup Log Aktivitas',
      noActiveDoc: 'Buka dokumen untuk melihat riwayat aktivitas.',
      eventsUnit: 'aktivitas',
      snapshotPlaceholder: 'Catatan snapshot (opsional)...',
      saveSnapshot: 'Simpan Snapshot',
      searchPlaceholder: 'Filter berdasarkan penulis atau ringkasan...',
      emptyTitle: 'Belum ada aktivitas tercatat',
      emptySubtitle: 'Suntingan, pergantian judul, berbagi, dan snapshot akan muncul di sini.',
      filteredEmptyTitle: 'Tidak ada aktivitas yang cocok',
      filteredEmptySubtitle: 'Coba ubah kategori filter atau kata kunci pencarian.',
      filters: {
        all: 'Semua',
        edited: 'Suntingan',
        renamed: 'Judul',
        sharing: 'Berbagi',
        snapshot: 'Snapshot',
      },
      actionLabels: {
        created: 'Dibuat',
        edited: 'Disunting',
        renamed: 'Ganti Judul',
        sharing: 'Akses',
        snapshot: 'Snapshot',
      },
    },
  },
  en: {
    nav: {
      workspace: 'Workspace',
      allFiles: 'All Files',
      starred: 'Starred',
      editorsGroup: '17 VZ Desk Apps',
      ecosystemSyncGroup: 'Galbay SSO Sync',
      ecosystemGroup: 'Publishing & Services',
      suiteHub: '17-App Hybrid Hub',
      ugcDirectory: 'view.vz.gay Publishing',
      backToPortal: 'vz.gay Portal',
      accountDashboard: 'SSO Account Panel',
      newFile: 'New File',
      syncMail: 'VZ Mail (mail.vz.gay)',
      syncLinks: 'VZ Links (links.vz.gay)',
      syncFiles: 'VZ Files (files.vz.gay)',
      hostModeLabel: 'Subdomain Mode',
      backToHub: 'Back to desk.vz.gay',
      legalCenter: 'Legal & Privacy Center',
      changelog: 'Release Notes',
      anfVault: '.anf Vault',
      abuseInbox: 'Abuse Inbox',
    },
    docTypes: {
      docs: { label: 'VZ Docs', short: 'Docs', domain: 'docs.vz.gay', ext: '.odt / .doc / .md' },
      sheets: { label: 'VZ Sheets', short: 'Sheets', domain: 'sheets.vz.gay', ext: '.ods / .xls / .csv' },
      presentations: { label: 'VZ Presentations', short: 'Slides', domain: 'presentations.vz.gay', ext: '.odp / .html / PDF' },
      forms: { label: 'VZ Forms', short: 'Forms', domain: 'forms.vz.gay', ext: '.csv / .ods' },
      diary: { label: 'VZ Diary', short: 'Diary', domain: 'diary.vz.gay', ext: 'PDF / OneNote / .odt' },
      press: { label: 'VZ Press', short: 'Press', domain: 'press.vz.gay', ext: 'A4 PDF / .odt' },
      flowcharts: { label: 'VZ Flowcharts', short: 'Flowcharts', domain: 'flowcharts.vz.gay', ext: '.svg / .png / .odg' },
      draw: { label: 'VZ Draw', short: 'Draw', domain: 'draw.vz.gay', ext: '.svg / .png / .odg' },
      craft: { label: 'VZ Craft', short: 'Craft 3D', domain: 'craft.vz.gay', ext: '.obj / .stl / .ply' },
      design: { label: 'VZ Design', short: 'Design', domain: 'design.vz.gay', ext: 'PNG / JPG / .svg' },
      motion: { label: 'VZ Motion', short: 'Motion', domain: 'motion.vz.gay', ext: '.gif / .mp4 / .3gp' },
      math: { label: 'VZ Math', short: 'Math', domain: 'math.vz.gay', ext: '.odf / f(x) / .csv' },
      ekonometrics: { label: 'VZ Ekonometrics', short: 'Ekonometrics', domain: 'ekonometrics.vz.gay', ext: 'OLS / .ods / .csv' },
      metrics: { label: 'VZ Metrics', short: 'Metrics', domain: 'metrics.vz.gay', ext: '.ods / .csv' },
      chat: { label: 'VZ Chat', short: 'Chat', domain: 'chat.vz.gay', ext: '.txt / .odt' },
      groups: { label: 'VZ Groups', short: 'Groups', domain: 'groups.vz.gay', ext: '.csv / .ods' },
      contacts: { label: 'VZ Contacts', short: 'Contacts', domain: 'contacts.vz.gay', ext: '.vcf / .csv / .ods' },
    },
    topBar: {
      searchPlaceholder: 'Search files, subdomains, or view.vz.gay slugs...',
      aiThink: 'Deep Think',
      activity: 'Activity',
      shortcuts: 'Keyboard Shortcuts',
      snapshotSaved: 'Snapshot saved',
      vault: '.anf Vault',
      share: 'Share',
      authSignIn: 'SSO Account',
      authConnected: 'SSO Active',
      realtimeLive: 'Live Sync',
      realtimeSyncing: 'Syncing...',
      realtimeOffline: 'Local Mode',
      collaborators: 'collaborators',
      saved: 'Saved',
      saving: 'Saving...',
      themeLight: 'Light',
      themeDark: 'Dark',
    },
    home: {
      title: 'VZ Desk Hybrid Workspace',
      subtitle:
        'All 17 collaborative apps inside desk.vz.gay and dedicated subdomains, synced with VZ Mail, VZ Links, VZ Files, and indexed UGC publishing on view.vz.gay.',
      quickCreate: 'Quick Launch — 17 VZ Desk Apps',
      recentFiles: 'Workspace Files',
      filterAll: 'All',
      colTitle: 'File Name',
      colType: 'App & Subdomain',
      colFolder: 'Folder',
      colAccess: 'Access & Publishing',
      colUpdated: 'Updated',
      colVersion: 'Revision',
      colActions: 'Actions',
      openAction: 'Open',
      shareAction: 'Share',
      duplicateAction: 'Duplicate',
      deleteAction: 'Delete',
      starAction: 'Star',
      emptyTitle: 'No matching files yet',
      emptySubtitle:
        'Create a new file in this application or switch filters to begin collaborating in real time.',
      emptyCta: 'Create New File',
      importEnc: 'Open .anf / .cvp / .enc',
      statTotalFiles: 'Total Files',
      statActiveEditors: 'Active Apps',
      statEdgeTarget: 'UGC Publishing',
    },
    sharing: {
      title: 'Share & Publish Document',
      subtitle: 'Configure privacy, Auth0 SSO email access, noindex secret links, or search-indexed view.vz.gay publishing.',
      privateTitle: 'Private (Owner Only)',
      privateDesc: 'Only the owning Auth0 SSO account can view and edit this file.',
      restrictedTitle: 'Restricted by SSO Email',
      restrictedDesc: 'Only specific Auth0 SSO login emails (not @imy.li aliases) or VZ Groups can access.',
      unlistedTitle: 'Public via Secret Link (No-Index)',
      unlistedDesc: 'Anyone with the token link can open it; strictly excluded from search engines (X-Robots-Tag: noindex, nofollow).',
      publishedTitle: 'Published Indexed UGC (view.vz.gay)',
      publishedDesc: 'Publicly indexed across all 17 file types at view.vz.gay with pub.vz.gay addon alias and full SEO.',
      ssoEmailNote: 'Enter the Auth0 SSO login email used on accounts.vz.gay (e.g. colleague@gmail.com), not an @imy.li mail alias.',
      addEmailPlaceholder: 'sso.email@domain.com',
      addEmailBtn: 'Grant Access',
      groupsHeading: 'Share with VZ Groups',
      contactsPickLabel: 'Quick-pick from VZ Contacts:',
      unlistedCopyLink: 'Copy Secret Link',
      unlistedPreview: 'Preview No-Index Link',
      unlistedNoIndexNote: 'HTTP header X-Robots-Tag: noindex, nofollow, noarchive is enforced automatically.',
      unlistedAllowEdit: 'Allow collaborative editing via secret link',
      publishSlugLabel: 'Public Slug',
      publishTitleLabel: 'SEO Title (Title & OpenGraph)',
      publishDescLabel: 'Meta Description (120–160 chars)',
      publishCategoryLabel: 'Category',
      publishPrimaryUrl: 'Canonical URL',
      publishAliasUrl: 'Addon Alias',
      publishPreviewBtn: 'Preview on view.vz.gay',
      shortenViaLinks: 'Shorten via VZ Links',
      savePolicy: 'Save Access Settings',
      savedNotice: 'Access & publishing settings saved.',
      roles: { viewer: 'Viewer', commenter: 'Commenter', editor: 'Editor' },
      badges: {
        private: 'Private',
        restricted: 'SSO Email',
        unlisted: 'No-Index Link',
        published: 'view.vz.gay',
      },
    },
    editors: {
      docs: {
        writeMode: 'Write',
        splitMode: 'Split',
        previewMode: 'Preview',
        words: 'words',
        chars: 'chars',
        minRead: 'min read',
        exportMd: 'Download .md',
        exportDoc: 'Export .doc',
        printPdf: 'Print / PDF',
        encryptEnc: 'Encrypt .anf',
      },
      sheets: {
        formulaPlaceholder: 'Enter value or formula like =SUM(C2:C6), =AVG(D2:D6), =B2*C2',
        addRow: '+ Row',
        addCol: '+ Column',
        importCsv: 'Import CSV',
        exportCsv: 'Export CSV',
        exportXls: 'Export Excel (.xls)',
        formulaHint: 'Supports =SUM, =AVG, =MIN, =MAX, =COUNT, =ROUND and cell references',
      },
      presentations: {
        slidesLabel: 'Slides',
        addSlide: '+ New Slide',
        presentMode: 'Presenter Mode',
        exitPresent: 'Exit Presenter',
        prevSlide: 'Previous',
        nextSlide: 'Next',
        exportHtml: 'Export HTML Deck',
        themeEditorial: 'Editorial Light',
        themeSlate: 'Obsidian Dark',
        themeBlueprint: 'Cobalt Blueprint',
      },
      flowcharts: {
        addStart: '+ Start/End',
        addProcess: '+ Process',
        addDecision: '+ Decision',
        addStorage: '+ Storage',
        addEdge: '+ Cloud Service',
        connectMode: 'Connect Nodes',
        connectingFrom: 'Select destination node to connect from:',
        deleteNode: 'Delete Node',
        exportSvg: 'Export .svg',
        exportPng: 'Export .png',
        inspectorTitle: 'Node Inspector',
        labelField: 'Primary Label',
        sublabelField: 'Caption / Subdomain',
        kindField: 'Node Type',
        hint: 'Drag nodes to reposition. Click "Connect Nodes" then select two nodes to wire an edge.',
      },
      forms: {
        builderTab: 'Form Builder',
        previewTab: 'Live Preview',
        responsesTab: 'Responses',
        addField: '+ Add Field',
        exportCsv: 'Export CSV',
        openInSheets: 'Open in VZ Sheets',
        submitSuccess: 'Response saved and broadcast live to the form owner.',
        noResponses: 'No submissions yet. Try submitting an entry from the Live Preview tab.',
        requiredLabel: 'Required',
        respondentPlaceholder: 'Respondent name or email (optional)',
      },
    },
    suite: {
      title: '17 VZ Desk Hybrid Applications',
      subtitle:
        'Every application runs seamlessly inside the desk.vz.gay hub or on its own dedicated subdomain in one unified workspace.',
      openBuiltIn: 'Open in desk.vz.gay',
      launchSubdomain: 'Subdomain Mode',
      integratedLabel: 'Active · 17/17',
      subdomainLabel: 'Dedicated Subdomain',
      groups: {
        documents_publishing: {
          title: '01. Documents & Publishing',
          subtitle: 'Word processing, spreadsheets, slide decks, forms, notebooks, and print layouts.',
        },
        visual_3d: {
          title: '02. Visual, Diagrams & 3D',
          subtitle: 'System flowcharts, vector SVG drawing, graphic design, motion, and 3D modeling.',
        },
        analytics_math: {
          title: '03. Analytics & Quantitative',
          subtitle: 'Scientific equations, OLS econometrics regression, and publication metrics.',
        },
        communication: {
          title: '04. Communication & People',
          subtitle: 'Real-time team channels, SSO email ACL groups, and open vCard contacts.',
        },
      },
    },
    ai: {
      title: 'Deep Thinking Assistant',
      subtitle: 'High-reasoning analysis across all 17 VZ Desk file types and view.vz.gay SEO publishing.',
      placeholder: 'Ask for analysis, formulas, regression interpretation, or SEO copy...',
      send: 'Analyze',
      thinking: 'Reasoning deeply...',
      insertIntoDoc: 'Insert into File',
      copyResult: 'Copy Output',
      copied: 'Copied',
      quickPrompts: {
        default: DEFAULT_PROMPTS_EN,
        docs: [
          {
            label: 'Summarize & Action Plan',
            prompt: 'Summarize this document concisely and produce a prioritized Markdown action plan.',
          },
          {
            label: 'Prepare view.vz.gay SEO',
            prompt: 'Generate an SEO title, 145-char meta description, and readability checklist for publishing on view.vz.gay.',
          },
        ],
        sheets: [
          {
            label: 'Analyze Totals & Formulas',
            prompt: 'Analyze the numbers in this spreadsheet and suggest 3 useful formulas.',
          },
        ],
        ekonometrics: [
          {
            label: 'Interpret OLS Regression',
            prompt: 'Interpret the slope, R-squared, correlation, and residual patterns of this dataset.',
          },
        ],
      },
    },
    vault: {
      title: 'Universal .anf Vault (Advanced/Archival Neural File)',
      subtitle:
        'Client-side AES-256-GCM + PBKDF2-SHA256 encryption (Standard & Polyglot). All encrypted outputs use .anf; decrypts .anf, legacy .cvp, and .enc.',
      encryptTab: 'Encrypt to .anf',
      decryptTab: 'Decrypt .anf / .cvp / .enc',
      passphraseLabel: 'Custom Passphrase / Key',
      passphrasePlaceholder: 'At least 4 characters or 12 words...',
      encryptDownload: 'Encrypt & Download .anf',
      selectEncFile: 'Choose a .anf, .cvp, or .enc file',
      decryptAndOpen: 'Decrypt & Restore File',
    },
    auth: {
      title: 'Galbay SSO Account (accounts.vz.gay)',
      subtitle:
        'Unified SSO identity across desk.vz.gay, 17 app subdomains, mail.vz.gay, links.vz.gay, and files.vz.gay.',
      signOut: 'Sign Out',
      auth0LoginCta: 'Sign In with Galbay SSO',
      auth0SignupCta: 'Create Account',
      localAccountNote:
        'One Galbay SSO account works seamlessly across all vz.gay ecosystem services.',
      gateTitle: 'Sign in to VZ Desk Workspace',
      gateSubtitle:
        'Use your Galbay SSO account to access your documents, real-time collaboration, and vz.gay ecosystem sync.',
      checkingSession: 'Checking Galbay SSO session...',
    },
    footer: {
      platformTagline:
        '17-app hybrid collaborative office suite & UGC publishing on the vz.gay ecosystem.',
      operatorLabel: 'Operated by PT Galeri Langkah Bahagia Yuwana ("galbay") · Republic of Indonesia',
      ecosystemHeading: 'vz.gay Ecosystem',
      legalHeading: 'Legal & Compliance',
      partnersHeading: 'Sponsor & Storage',
      termsLink: 'Terms of Service',
      privacyLink: 'Privacy Policy',
      storageLink: 'Storage & Sub-Processors',
      abuseLink: 'Report Abuse & DMCA',
      changelogLink: 'Changelog',
      devStatusLabel: 'Under Development',
      complianceLine: 'Compliant with .gay TLD (GoDaddy) · .li ccTLD (SWITCH) · Indonesian UU PDP & UU ITE',
      copyrightPrefix: '© 2026 PT Galeri Langkah Bahagia Yuwana (galbay).',
    },
    legal: {
      pageTitle: 'VZ Desk Legal, Privacy & Compliance Center',
      pageSubtitle:
        'Official documentation by PT Galeri Langkah Bahagia Yuwana ("galbay") covering Indonesian law (UU PDP, UU ITE, Komdigi PSE), .gay TLD & .li ccTLD policies, and Cloudflare, VikingFiles, and Auth0 storage transparency.',
      backToWorkspace: 'Back to Workspace',
      printDoc: 'Print / PDF',
      lastUpdatedLabel: 'Last updated',
      tocTitle: 'Contents',
      copyEmail: 'Copy',
      copied: 'Copied',
      tabs: {
        terms: 'Terms of Service',
        privacy: 'Privacy Policy',
        storage: 'Storage & Sub-Processors',
        abuse: 'Report Abuse & DMCA',
      },
      storageCols: {
        provider: 'Provider',
        role: 'Infrastructure Role',
        data: 'Data Stored / Processed',
        retention: 'Retention & Deletion',
        policy: 'Official Policy',
      },
      abuseForm: {
        heading: 'Abuse, DMCA & Data Privacy Report Form',
        subtitle:
          'Report .gay TLD policy violations, .li ccTLD abuse (imy.li/s/ or @imy.li), view.vz.gay copyright takedowns, or UU PDP privacy rights requests.',
        categoryLabel: 'Report Category',
        targetUrlLabel: 'Target URL / Subdomain / Handle (Optional for UU PDP)',
        targetUrlPlaceholder: 'https://view.vz.gay/... or https://imy.li/s/...',
        reporterNameLabel: 'Reporter Name / Organization (Optional)',
        reporterNamePlaceholder: 'Full name or organization',
        reporterEmailLabel: 'Reporter Contact Email',
        reporterEmailPlaceholder: 'you@domain.com',
        detailsLabel: 'Violation / Request Details',
        detailsPlaceholder:
          'Describe the violation, supporting evidence, or privacy request (at least 15 characters)...',
        submitBtn: 'Submit Official Report',
        submittingBtn: 'Submitting Report...',
        directEscalationTitle: 'Direct Official Escalation Emails (vz.gay Ecosystem)',
        successTitle: 'Your report has been logged in the VZ Desk compliance queue.',
        successTicketLabel: 'Reference Ticket ID',
        successEscalationLabel: 'Escalation Channel',
        successEmailSentNote:
          'Automated Brevo email notifications (noreply@imy.li) have been dispatched to the moderation team along with an official receipt to your email.',
        successEmailQueuedNote:
          'Your ticket is securely stored in the VZ Desk edge moderation queue for immediate compliance review.',
        openOwnerInboxBtn: 'Open Owner Abuse Inbox (/moderation)',
        submitAnother: 'Submit Another Report',
      },
    },
    moderation: {
      pageTitle: 'Moderation & Compliance Abuse Inbox',
      pageSubtitle:
        'Owner-only Galbay SSO console to review, triage, and delete .gay TLD policy reports, .li ccTLD phishing tickets, view.vz.gay DMCA notices, and UU PDP data privacy requests.',
      ownerOnlyBadge: 'Verified Owner SSO Access',
      brevoActiveLabel: 'Brevo Email Dispatch Active (noreply@imy.li)',
      brevoQueueOnlyLabel: 'Edge Queue Active (Brevo API Ready)',
      backToWorkspace: 'Back to Workspace',
      openAbuseForm: 'Open Abuse Report Form',
      refreshBtn: 'Refresh',
      searchPlaceholder: 'Search ticket ID, reporter email, target URL, or details...',
      statTotal: 'Total Tickets',
      filterAll: 'All Categories',
      emptyTitle: 'No abuse or compliance tickets in this view',
      emptySubtitle:
        'Incoming abuse reports, DMCA notices, and UU PDP privacy requests submitted from the Legal Center appear here in real time.',
      deleteBtn: 'Resolve / Delete Ticket',
      confirmDeleteBtn: 'Confirm Delete',
      cancelDeleteBtn: 'Cancel',
      deletingBtn: 'Deleting...',
      reporterLabel: 'Reporter',
      targetUrlLabel: 'Target URL',
      escalationLabel: 'Escalation',
      receivedAtLabel: 'Received',
      emailSentLabel: 'Brevo Email Dispatched',
      emailQueuedLabel: 'Stored in Edge Queue',
      copyBtn: 'Copy',
      copiedBtn: 'Copied',
      accessDeniedTitle: 'Owner-Only Moderation Console',
      accessDeniedBody:
        'The Abuse Inbox is restricted exclusively to the verified primary platform owner signed in via accounts.vz.gay.',
      categories: {
        gay_rights: '.gay Policy',
        li_phishing_spam: 'Phishing / .li',
        dmca_copyright: 'DMCA / Copyright',
        uu_pdp_privacy: 'UU PDP Privacy',
        other: 'Other',
      },
    },
    changelog: {
      pageTitle: 'VZ Desk Changelog & Roadmap',
      pageSubtitle:
        'Chronological development notes for the 17 hybrid apps, view.vz.gay publishing, Galbay SSO sync, and .anf Vault security.',
      devNoticeTitle: 'Project Status: Under Development',
      devNoticeBody:
        'VZ Desk is currently under active development ahead of full production release. Features and vz.gay ecosystem integrations continue to evolve.',
      currentBuildLabel: 'Active Development Build',
      backToWorkspace: 'Back to Workspace',
      roadmapHeading: 'Active Development Roadmap',
      roadmapSubtitle: 'Upcoming milestones toward full production release.',
      filters: {
        all: 'All',
        apps: '17 Apps',
        publishing: 'Sharing & view.vz.gay',
        sync: 'Galbay Sync',
        legal_infra: 'Legal & Platform',
      },
    },
    shortcuts: {
      title: 'Global Keyboard Shortcuts',
      subtitle:
        'Customize key combinations for workspace and editor actions. Changes persist automatically in your browser.',
      close: 'Close shortcuts modal',
      searchPlaceholder: 'Search actions or key combinations...',
      resetAll: 'Reset All',
      resetOne: 'Reset to default',
      edit: 'Edit',
      cancel: 'Cancel',
      pressKeys: 'Press keys… (Esc to cancel)',
      unassigned: 'Unassigned',
      editorScope: 'Editor',
      noMatches: 'No shortcuts match your search.',
      conflictMessage: 'is already assigned to',
      conflictSwap: 'Swap Keys',
      conflictOverride: 'Override',
      footerHint: 'Non-modifier shortcuts pause automatically while typing inside inputs or editors.',
      actionsCount: 'actions',
      categories: {
        document: 'Document & Editor',
        navigation: 'Switch View',
        tools: 'Global Tools',
      },
      actions: {
        create_new: {
          label: 'Create New Document',
          desc: 'Create a new file matching the active app filter or VZ Docs.',
        },
        save_snapshot: {
          label: 'Save & Record Snapshot',
          desc: 'Flush pending edits immediately and stamp a milestone in the Activity Log.',
        },
        open_share: {
          label: 'Share & Publish',
          desc: 'Open 4-tier sharing controls and view.vz.gay publishing.',
        },
        toggle_activity: {
          label: 'Toggle Activity Log Sidebar',
          desc: 'Show or hide the document edit history rail on the right.',
        },
        toggle_ai: {
          label: 'Toggle Deep Think AI Panel',
          desc: 'Show or hide the Deep Think assistant panel on the right.',
        },
        view_home: {
          label: 'Switch to Home / All Files',
          desc: 'Return to the VZ Desk workspace file table.',
        },
        view_suite: {
          label: 'Switch to 17-App Suite Hub',
          desc: 'Open the 17-app hybrid launcher catalog.',
        },
        view_ecosystem: {
          label: 'Switch to Galbay Sync',
          desc: 'Open VZ Mail, VZ Links, and VZ Files sync workspace.',
        },
        view_ugc: {
          label: 'Switch to view.vz.gay Directory',
          desc: 'Browse published UGC documents across the workspace.',
        },
        view_vault: {
          label: 'Switch to .anf Vault',
          desc: 'Open the full .anf cryptographic vault workspace.',
        },
        focus_search: {
          label: 'Focus Workspace Search',
          desc: 'Jump to Home and focus the file search bar.',
        },
        open_vault_modal: {
          label: 'Open Quick .anf Vault Modal',
          desc: 'Open the quick encrypt/decrypt modal for .anf files.',
        },
        open_shortcuts: {
          label: 'Open Keyboard Shortcuts',
          desc: 'View and customize all global keyboard shortcuts.',
        },
      },
    },
    activityLog: {
      title: 'Document Activity Log',
      close: 'Close Activity Log',
      noActiveDoc: 'Open a document to inspect its edit history.',
      eventsUnit: 'events',
      snapshotPlaceholder: 'Snapshot note (optional)...',
      saveSnapshot: 'Save Snapshot',
      searchPlaceholder: 'Filter by author or edit summary...',
      emptyTitle: 'No activity recorded yet',
      emptySubtitle: 'Edits, title renames, sharing updates, and snapshots will appear here.',
      filteredEmptyTitle: 'No matching activity entries',
      filteredEmptySubtitle: 'Try clearing the category filter or search query.',
      filters: {
        all: 'All',
        edited: 'Edits',
        renamed: 'Renames',
        sharing: 'Sharing',
        snapshot: 'Snapshots',
      },
      actionLabels: {
        created: 'Created',
        edited: 'Edited',
        renamed: 'Renamed',
        sharing: 'Sharing',
        snapshot: 'Snapshot',
      },
    },
  },
};
