import type { DeskDocType, DeskDocument } from '../types/desk';
import { createDefaultDocRichSettings } from '../utils/citationEngine';
import { createDefaultSharePolicy, sanitizeSlug } from '../utils/hybridRouter';

const NOW = '2026-11-25T10:15:00.000Z';

export function createDefaultPayloadForType(
  type: DeskDocType,
  title: string
): Partial<DeskDocument> {
  switch (type) {
    case 'docs': {
      const defaults = createDefaultDocRichSettings();
      return {
        docContent: '',
        docSettings: {
          ...defaults,
          pageLayout: {
            ...defaults.pageLayout,
            editorMode: 'clean',
          },
        },
      };
    }
    case 'sheets':
      return {
        sheetData: {
          columns: 6,
          rows: 12,
          cells: {},
        },
      };
    case 'presentations':
      return {
        presentationData: {
          theme: 'editorial',
          markdown: '',
        },
      };
    case 'flowcharts':
      return {
        flowchartData: {
          nodes: [],
          edges: [],
        },
      };
    case 'forms':
      return {
        formData: {
          description: '',
          submitLabel: 'Kirim Respons',
          fields: [],
          responses: [],
        },
      };
    case 'diary':
      return {
        diaryData: {
          notebookName: title,
          entries: [],
        },
      };
    case 'press':
      return {
        pressData: {
          format: 'newsletter',
          columns: 2,
          masthead: '',
          issueLabel: '',
          leadTitle: '',
          leadSummary: '',
          sections: [],
        },
      };
    case 'draw':
      return {
        drawData: {
          width: 760,
          height: 420,
          background: '#FFFFFF',
          shapes: [],
        },
      };
    case 'craft':
      return {
        craftData: {
          yaw: 38,
          pitch: 24,
          wireframe: false,
          primitives: [],
        },
      };
    case 'design':
      return {
        designData: {
          preset: '16:9',
          width: 800,
          height: 450,
          background: '#FFFFFF',
          layers: [],
        },
      };
    case 'motion':
      return {
        motionData: {
          durationSec: 3,
          fps: 60,
          background: '#0B0D11',
          tracks: [],
        },
      };
    case 'math':
      return {
        mathData: {
          plotExpression: '',
          xMin: -6,
          xMax: 6,
          blocks: [],
        },
      };
    case 'ekonometrics':
      return {
        ekonometricsData: {
          xLabel: '',
          yLabel: '',
          notes: '',
          rows: [],
        },
      };
    case 'metrics':
      return {
        metricsData: {
          siteDomain: '',
          period: '7d',
          series: [],
          topPages: [],
          referrers: [],
        },
      };
    case 'chat':
      return {
        chatData: {
          channels: [
            {
              id: 'ch-general',
              name: '#diskusi-umum',
              topic: 'Ruang kolaborasi real-time VZ Chat',
              messages: [
                {
                  id: 'm1',
                  senderName: 'Tim VZ Desk',
                  senderEmail: 'tim@vz.gay',
                  text: 'Selamat datang di kanal kolaborasi VZ Chat. Gunakan kanal ini untuk berdiskusi sambil menyunting dokumen bersama.',
                  sentAt: new Date().toISOString(),
                },
              ],
            },
          ],
        },
      };
    case 'groups':
      return {
        groupsData: {
          groups: [],
        },
      };
    case 'contacts':
      return {
        contactsData: {
          viewMode: 'compact_vz',
          contacts: [],
        },
      };
  }
}

export function createSeedStarterPayloadForType(
  type: DeskDocType,
  title: string
): Partial<DeskDocument> {
  switch (type) {
    case 'diary':
      return {
        diaryData: {
          notebookName: title,
          entries: [
            {
              id: 'ent-1',
              date: '2026-11-25',
              title: 'Catatan Mingguan Ruang Kerja',
              mood: 'focused',
              tags: ['produktivitas', 'tim', 'rencana'],
              body: 'Hari ini seluruh dokumen proyek, lembar kerja anggaran, dan materi presentasi tim sudah rapi di VZ Desk dan siap dibagikan ke anggota tim.',
            },
          ],
        },
      };
    case 'press':
      return {
        pressData: {
          format: 'newsletter',
          columns: 2,
          masthead: 'VZ PRESS · BULETIN PRODUK',
          issueLabel: 'Edisi #04 · November 2026',
          leadTitle: title,
          leadSummary:
            'Buletin editorial multi-kolom yang siap dicetak ke PDF presisi tinggi sekaligus dipublikasikan ke view.vz.gay.',
          sections: [
            {
              id: 'sec-1',
              kicker: 'Ruang Kerja Terpadu',
              heading: '17 Aplikasi dalam Satu Ruang Kerja',
              body: 'Pengguna dapat bekerja langsung dari desk.vz.gay atau membuka tiap aplikasi di subdomain khusus seperti docs.vz.gay, sheets.vz.gay, dan draw.vz.gay.',
            },
            {
              id: 'sec-2',
              kicker: 'Privasi & Enkripsi',
              heading: 'Brankas Universal .anf',
              body: 'Setiap berkas dapat dienkripsi langsung di peramban menjadi format arsip .anf dengan frasa pemulihan 12 kata atau passphrase pilihan Anda.',
            },
          ],
        },
      };
    case 'draw':
      return {
        drawData: {
          width: 760,
          height: 420,
          background: '#FFFFFF',
          shapes: [
            { id: 'sh-1', kind: 'rect', x: 60, y: 70, w: 200, h: 110, stroke: '#2563EB', fill: '#EFF6FF', strokeWidth: 2 },
            { id: 'sh-2', kind: 'text', x: 92, y: 118, w: 140, h: 28, stroke: '#1E3A8A', fill: 'none', strokeWidth: 1, text: 'desk.vz.gay' },
            { id: 'sh-3', kind: 'line', x: 260, y: 125, w: 120, h: 0, stroke: '#64748B', fill: 'none', strokeWidth: 2 },
            { id: 'sh-4', kind: 'ellipse', x: 380, y: 65, w: 220, h: 120, stroke: '#059669', fill: '#ECFDF5', strokeWidth: 2 },
            { id: 'sh-5', kind: 'text', x: 432, y: 118, w: 140, h: 28, stroke: '#065F46', fill: 'none', strokeWidth: 1, text: 'view.vz.gay' },
          ],
        },
      };
    case 'craft':
      return {
        craftData: {
          yaw: 38,
          pitch: 24,
          wireframe: false,
          primitives: [
            { id: 'pr-1', name: 'Base Platform', kind: 'box', x: 0, y: -1.1, z: 0, sx: 4.2, sy: 0.4, sz: 4.2, color: '#334155' },
            { id: 'pr-2', name: 'Main Pavilion', kind: 'box', x: 0, y: 0.2, z: 0, sx: 1.8, sy: 1.8, sz: 1.8, color: '#2563EB' },
            { id: 'pr-3', name: 'Side Column', kind: 'cylinder', x: -1.6, y: 0.5, z: -1.2, sx: 0.7, sy: 2.6, sz: 0.7, color: '#059669' },
            { id: 'pr-4', name: 'Roof Pyramid', kind: 'pyramid', x: 1.5, y: 0.4, z: 1.1, sx: 1.1, sy: 1.9, sz: 1.1, color: '#D97706' },
          ],
        },
      };
    case 'design':
      return {
        designData: {
          preset: '16:9',
          width: 800,
          height: 450,
          background: '#0F172A',
          layers: [
            { id: 'ly-1', name: 'Accent Frame', kind: 'rect', x: 40, y: 40, w: 720, h: 370, fill: '#1E293B', radius: 18, opacity: 0.9 },
            { id: 'ly-2', name: 'Cobalt Orb', kind: 'circle', x: 560, y: 95, w: 150, h: 150, fill: '#2563EB', opacity: 0.85 },
            { id: 'ly-3', name: 'Headline', kind: 'text', x: 80, y: 130, w: 460, h: 48, fill: '#FFFFFF', textColor: '#FFFFFF', text: title, fontSize: 34, opacity: 1 },
            { id: 'ly-4', name: 'Subtitle', kind: 'text', x: 80, y: 195, w: 460, h: 32, fill: '#94A3B8', textColor: '#94A3B8', text: 'desk.vz.gay · view.vz.gay · Ekosistem vz.gay', fontSize: 18, opacity: 0.95 },
          ],
        },
      };
    case 'motion':
      return {
        motionData: {
          durationSec: 3,
          fps: 60,
          background: '#0B0D11',
          tracks: [
            {
              id: 'tr-1',
              name: 'Elemen Lingkaran',
              shape: 'circle',
              color: '#3B82F6',
              size: 46,
              startX: 90,
              startY: 180,
              endX: 620,
              endY: 120,
              startScale: 0.8,
              endScale: 1.25,
              startRotate: 0,
              endRotate: 180,
              startOpacity: 0.9,
              endOpacity: 1,
            },
            {
              id: 'tr-2',
              name: 'Kartu Transisi',
              shape: 'pill',
              color: '#10B981',
              size: 56,
              startX: 620,
              startY: 250,
              endX: 120,
              endY: 250,
              startScale: 1,
              endScale: 0.9,
              startRotate: 0,
              endRotate: -90,
              startOpacity: 0.85,
              endOpacity: 1,
            },
          ],
        },
      };
    case 'math':
      return {
        mathData: {
          plotExpression: 'sin(x) * 2 + 0.15 * x^2',
          xMin: -6,
          xMax: 6,
          blocks: [
            { id: 'mb-1', label: 'Rata-rata Kunjungan Harian', expression: '90000 / 30', note: 'Target 90.000 kunjungan per bulan' },
            { id: 'mb-2', label: 'Luas Lingkaran Radius 12', expression: 'pi * 12^2', note: 'Konstanta pi presisi ganda' },
            { id: 'mb-3', label: 'Pertumbuhan Majemuk (12 bln)', expression: '100 * (1 + 0.08)^12', note: 'Simulasi pertumbuhan bulanan 8%' },
          ],
        },
      };
    case 'ekonometrics':
      return {
        ekonometricsData: {
          xLabel: 'Anggaran Pemasaran (Juta IDR)',
          yLabel: 'Pendapatan Bulanan (Juta IDR)',
          notes: 'Model regresi linier OLS untuk menganalisis hubungan antara belanja pemasaran dan pertumbuhan pendapatan kuartalan.',
          rows: [
            { id: 'er-1', label: 'Bulan 1', x: 10, y: 42.5 },
            { id: 'er-2', label: 'Bulan 2', x: 14, y: 54.0 },
            { id: 'er-3', label: 'Bulan 3', x: 18, y: 66.2 },
            { id: 'er-4', label: 'Bulan 4', x: 22, y: 79.8 },
            { id: 'er-5', label: 'Bulan 5', x: 28, y: 96.4 },
            { id: 'er-6', label: 'Bulan 6', x: 35, y: 118.2 },
          ],
        },
      };
    case 'metrics':
      return {
        metricsData: {
          siteDomain: 'view.vz.gay',
          period: '7d',
          series: [
            { date: '19 Nov', views: 412, visitors: 280, ugcReads: 195 },
            { date: '20 Nov', views: 538, visitors: 344, ugcReads: 260 },
            { date: '21 Nov', views: 495, visitors: 318, ugcReads: 241 },
            { date: '22 Nov', views: 672, visitors: 421, ugcReads: 330 },
            { date: '23 Nov', views: 745, visitors: 488, ugcReads: 392 },
            { date: '24 Nov', views: 890, visitors: 560, ugcReads: 468 },
            { date: '25 Nov', views: 1042, visitors: 645, ugcReads: 540 },
          ],
          topPages: [
            { slug: 'panduan-memulai-vz-desk', title: 'Panduan Memulai Ruang Kerja VZ Desk', docType: 'docs', views: 1840, avgDurationSec: 215 },
            { slug: 'analisis-regresi-pemasaran-q4', title: 'Analisis Regresi Pemasaran & Penjualan Q4', docType: 'ekonometrics', views: 924, avgDurationSec: 178 },
            { slug: 'alur-kolaborasi-tim-vz-desk', title: 'Alur Kolaborasi & Publikasi Tim VZ Desk', docType: 'flowcharts', views: 612, avgDurationSec: 132 },
          ],
          referrers: [
            { source: 'Google Search', count: 1420 },
            { source: 'vz.gay Portal', count: 980 },
            { source: 'links.vz.gay / imy.li', count: 645 },
            { source: 'Direct / Referral', count: 410 },
          ],
        },
      };
    case 'chat':
      return {
        chatData: {
          channels: [
            {
              id: 'ch-general',
              name: '#diskusi-umum',
              topic: 'Koordinasi harian proyek, ulasan draf, dan jadwal publikasi tim',
              messages: [
                {
                  id: 'm1',
                  senderName: 'Tim VZ Desk',
                  senderEmail: 'tim@vz.gay',
                  text: 'Selamat datang di kanal kolaborasi VZ Chat. Gunakan kanal ini untuk berdiskusi sambil menyunting dokumen bersama.',
                  sentAt: '2026-11-25T09:10:00.000Z',
                },
                {
                  id: 'm2',
                  senderName: 'Nadia Putri',
                  senderEmail: 'nadia@vz.gay',
                  text: 'Draf Panduan Memulai VZ Desk sudah diperbarui dan siap ditinjau di view.vz.gay.',
                  sentAt: '2026-11-25T09:24:00.000Z',
                },
              ],
            },
            {
              id: 'ch-editorial',
              name: '#publikasi-tim',
              topic: 'Review konten sebelum terbit di view.vz.gay',
              messages: [
                {
                  id: 'm3',
                  senderName: 'Raka Pratama',
                  senderEmail: 'raka@vz.gay',
                  text: 'Semua lampiran sensitif sudah dienkripsi ke format .anf sebelum dibagikan.',
                  sentAt: '2026-11-25T09:45:00.000Z',
                },
              ],
            },
          ],
        },
      };
    default:
      return createDefaultPayloadForType(type, title);
  }
}

export function createSeedGroupsStarterData(): NonNullable<DeskDocument['groupsData']> {
  return {
    groups: [
      {
        id: 'grp-workspace-core',
        name: 'Tim Produk & Kolaborasi',
        handle: 'tim-produk',
        department: 'Produk',
        status: 'active',
        description: 'Grup akses berbasis email SSO untuk berbagi dokumen proyek dan lembar kerja.',
        defaultRole: 'editor',
        members: [
          { email: 'tim@vz.gay', name: 'Tim VZ Desk', role: 'editor' },
          { email: 'raka@vz.gay', name: 'Raka Pratama', role: 'editor' },
          { email: 'nadia@vz.gay', name: 'Nadia Putri', role: 'commenter' },
        ],
      },
      {
        id: 'grp-editorial',
        name: 'Redaksi Publikasi view.vz.gay',
        handle: 'editorial',
        department: 'Redaksi',
        status: 'active',
        description: 'Tim peninjau konten sebelum dipublikasikan secara terbuka di view.vz.gay.',
        defaultRole: 'commenter',
        members: [
          { email: 'nadia@vz.gay', name: 'Nadia Putri', role: 'editor' },
          { email: 'dimas@vz.gay', name: 'Dimas Santoso', role: 'viewer' },
        ],
      },
    ],
  };
}

export function createSeedContactsStarterData(): NonNullable<DeskDocument['contactsData']> {
  return {
    viewMode: 'compact_vz',
    contacts: [
      {
        id: 'ct-1',
        name: 'Tim VZ Desk',
        ssoEmail: 'tim@vz.gay',
        imyMail: 'tim@imy.li',
        org: 'Ekosistem vz.gay',
        role: 'Koordinator Ruang Kerja',
        groupTag: 'Tim Produk',
      },
      {
        id: 'ct-2',
        name: 'Nadia Putri',
        ssoEmail: 'nadia@vz.gay',
        imyMail: 'nadia@imy.li',
        org: 'Redaksi Produk',
        role: 'Product Manager',
        groupTag: 'Editorial',
      },
      {
        id: 'ct-3',
        name: 'Raka Pratama',
        ssoEmail: 'raka@vz.gay',
        imyMail: 'raka@imy.li',
        org: 'Desain & Riset',
        role: 'Data Analyst',
        groupTag: 'Tim Produk',
      },
    ],
  };
}

export function createSeedDocuments(): DeskDocument[] {
  return [
    {
      id: 'doc-vz-desk-guide',
      type: 'docs',
      title: 'Panduan Memulai Ruang Kerja VZ Desk & Publikasi view.vz.gay',
      folder: 'Panduan / Umum',
      starred: true,
      version: 5,
      ownerSub: 'auth0|workspace-user',
      ownerName: 'Tim VZ Desk',
      ownerEmail: 'tim@vz.gay',
      createdAt: '2026-11-22T08:00:00.000Z',
      updatedAt: NOW,
      sharing: {
        visibility: 'published',
        allowedEmails: [
          { email: 'raka@vz.gay', role: 'editor', addedAt: '2026-11-24T08:00:00.000Z' },
        ],
        allowedGroupIds: ['grp-workspace-core'],
        unlistedToken: 'tok_guide_vzdesk_2026',
        unlistedRole: 'editor',
        unlistedCanEdit: true,
        publish: {
          slug: sanitizeSlug('panduan-memulai-vz-desk'),
          seoTitle: 'Panduan Memulai Ruang Kerja Kolaboratif VZ Desk',
          seoDescription:
            'Pelajari cara menggunakan 17 aplikasi VZ Desk, kontrol berbagi 4 tingkat, enkripsi brankas .anf, dan publikasi terbuka di view.vz.gay.',
          category: 'Panduan',
          canonicalHost: 'view.vz.gay',
          aliasHost: 'pub.vz.gay',
          publishedAt: '2026-11-25T08:00:00.000Z',
          viewCount: 1840,
        },
      },
      docContent: `# Panduan Memulai Ruang Kerja VZ Desk (desk.vz.gay)

**Ruang Kerja:** \`desk.vz.gay\` · **Publikasi Terbuka:** \`view.vz.gay\` (alias \`pub.vz.gay\`) · **SSO:** \`accounts.vz.gay\`

Selamat datang di **VZ Desk**, rangkaian **17 aplikasi produktivitas kolaboratif** dalam ekosistem [vz.gay](https://vz.gay) yang dapat digunakan langsung dari browser.

## 1. Mode Hub & Subdomain Khusus

- **Ruang Kerja Terpadu (\`desk.vz.gay\`)**: Kelola seluruh 17 jenis berkas, brankas terenkripsi \`.anf\`, serta sinkronisasi VZ Mail, VZ Links, dan VZ Files dari satu tempat.
- **Mode Subdomain Khusus**: Buka langsung aplikasi spesifik seperti \`docs.vz.gay\`, \`sheets.vz.gay\`, \`draw.vz.gay\`, \`craft.vz.gay\`, hingga \`contacts.vz.gay\`.
- **Publikasi Terbuka (\`view.vz.gay\`)**: Terbitkan dokumen, presentasi, diagram, atau dataset ekonometrika ke tautan publik yang ramah pencarian.

## 2. Empat Tingkat Kontrol Akses

| Mode Akses | Target Pengguna | Pengindeksan Mesin Pencari |
| --- | --- | --- |
| Privat | Hanya pemilik dokumen | Tidak diindeks |
| Terbatas Email SSO | Email login SSO terdaftar & grup VZ Groups | Tidak diindeks |
| Tautan Rahasia | Siapa saja yang memiliki tautan \`/s/<token>\` | Diblokir otomatis (\`noindex\`) |
| Publikasi Terbuka | Terbuka di \`view.vz.gay\` / \`pub.vz.gay\` | Terindeks penuh (SEO & OpenGraph) |

> Tips Keamanan: Gunakan fitur **Brankas .anf** untuk mengenkripsi berkas penting di sisi perangkat sebelum mengunduh atau membagikannya.
`,
    },
    {
      id: 'sheet-project-budget',
      type: 'sheets',
      title: 'Rencana Anggaran Proyek & Operasional Q4',
      folder: 'Keuangan / Perencanaan',
      starred: true,
      version: 3,
      ownerSub: 'auth0|workspace-user',
      ownerName: 'Tim VZ Desk',
      ownerEmail: 'tim@vz.gay',
      createdAt: '2026-11-23T09:30:00.000Z',
      updatedAt: '2026-11-25T09:42:00.000Z',
      sharing: {
        visibility: 'restricted',
        allowedEmails: [
          { email: 'nadia@vz.gay', role: 'editor', addedAt: '2026-11-24T11:00:00.000Z' },
          { email: 'raka@vz.gay', role: 'viewer', addedAt: '2026-11-24T11:05:00.000Z' },
        ],
        allowedGroupIds: ['grp-workspace-core'],
        unlistedToken: 'tok_sheet_budget_q4',
        unlistedCanEdit: false,
      },
      sheetData: {
        columns: 6,
        rows: 14,
        cells: {
          A1: 'Kategori Anggaran',
          B1: 'Divisi',
          C1: 'Jumlah Unit',
          D1: 'Biaya Satuan (USD)',
          E1: 'Subtotal (USD)',
          F1: 'Keterangan',
          A2: 'Riset & Pengujian Produk',
          B2: 'Produk',
          C2: '4',
          D2: '120',
          E2: '=C2*D2',
          F2: 'Sesi wawancara pengguna',
          A3: 'Aset Desain & Ilustrasi',
          B3: 'Desain',
          C3: '6',
          D3: '45',
          E3: '=C3*D3',
          F3: 'Lisensi font & ikon',
          A4: 'Kampanye Peluncuran',
          B4: 'Pemasaran',
          C4: '3',
          D4: '250',
          E4: '=C4*D4',
          F4: 'Materi promosi digital',
          A5: 'Pelatihan & Dokumentasi',
          B5: 'Operasional',
          C5: '2',
          D5: '150',
          E5: '=C5*D5',
          F5: 'Panduan & webinar tim',
          A6: 'Cadangan Operasional',
          B6: 'Umum',
          C6: '1',
          D6: '200',
          E6: '=C6*D6',
          F6: 'Buffer tak terduga',
          A8: 'Total Anggaran Q4 (USD)',
          E8: '=SUM(E2:E6)',
          F8: 'Estimasi Kuartal 4',
          A9: 'Rata-rata per Pos',
          E9: '=AVG(E2:E6)',
          A10: 'Pos Tertinggi',
          E10: '=MAX(E2:E6)',
        },
      },
    },
    {
      id: 'deck-vz-desk-overview',
      type: 'presentations',
      title: 'Presentasi Produk — 17 Aplikasi Kolaboratif VZ Desk',
      folder: 'Produk / Presentasi',
      starred: false,
      version: 2,
      ownerSub: 'auth0|workspace-user',
      ownerName: 'Tim VZ Desk',
      ownerEmail: 'tim@vz.gay',
      createdAt: '2026-11-24T04:15:00.000Z',
      updatedAt: '2026-11-25T08:20:00.000Z',
      sharing: {
        visibility: 'unlisted',
        allowedEmails: [],
        allowedGroupIds: [],
        unlistedToken: 'tok_launch_deck_noindex',
        unlistedCanEdit: false,
      },
      presentationData: {
        theme: 'editorial',
        markdown: `# VZ Desk (desk.vz.gay)

Ruang kerja kolaboratif **17 aplikasi** dalam ekosistem **vz.gay** dengan satu akun Galbay SSO.

- Jalankan terpadu di \`desk.vz.gay\` atau langsung di 17 subdomain aplikasi
- Tersinkron dengan \`mail.vz.gay\`, \`links.vz.gay\`, dan \`files.vz.gay\`
- Publikasi mudah di \`view.vz.gay\` & enkripsi arsip \`.anf\`

---

## Berbagi 4 Tingkat & Privasi

1. **Privat**: Hanya dapat diakses oleh pemilik dokumen.
2. **Terbatas Email SSO**: Akses khusus untuk email SSO dan VZ Groups pilihan.
3. **Tautan Rahasia No-Index**: Tautan khusus yang dicegah dari mesin pencari.
4. **Publikasi Terbuka**: Publikasi rapi untuk 17 jenis berkas di \`view.vz.gay\`.
`,
      },
    },
    {
      id: 'flow-team-workflow',
      type: 'flowcharts',
      title: 'Alur Kolaborasi & Publikasi Tim VZ Desk',
      folder: 'Produk / Diagram',
      starred: true,
      version: 2,
      ownerSub: 'auth0|workspace-user',
      ownerName: 'Tim VZ Desk',
      ownerEmail: 'tim@vz.gay',
      createdAt: '2026-11-24T12:00:00.000Z',
      updatedAt: '2026-11-25T07:50:00.000Z',
      sharing: {
        visibility: 'published',
        allowedEmails: [],
        allowedGroupIds: [],
        unlistedToken: 'tok_flow_team_26',
        unlistedCanEdit: false,
        publish: {
          slug: 'alur-kolaborasi-tim-vz-desk',
          seoTitle: 'Alur Kolaborasi & Publikasi Tim VZ Desk',
          seoDescription: 'Diagram alur kerja tim dari penyusunan draf, tinjauan grup SSO, enkripsi .anf, hingga publikasi di view.vz.gay.',
          category: 'Alur Kerja',
          canonicalHost: 'view.vz.gay',
          aliasHost: 'pub.vz.gay',
          publishedAt: '2026-11-25T07:50:00.000Z',
          viewCount: 612,
        },
      },
      flowchartData: {
        nodes: [
          { id: 'n-draft', label: 'Penyusunan Draf', sublabel: 'VZ Docs / Sheets / Draw', kind: 'start', x: 60, y: 170 },
          { id: 'n-sso', label: 'Masuk Galbay SSO', sublabel: 'accounts.vz.gay', kind: 'decision', x: 310, y: 45 },
          { id: 'n-review', label: 'Tinjauan Tim', sublabel: 'VZ Groups & Chat', kind: 'process', x: 310, y: 185 },
          { id: 'n-vault', label: 'Arsip Terenkripsi', sublabel: 'Brankas .anf', kind: 'storage', x: 310, y: 330 },
          { id: 'n-pub', label: 'Publikasi Terbuka', sublabel: 'view.vz.gay / pub.vz.gay', kind: 'edge', x: 590, y: 115 },
          { id: 'n-share', label: 'Berbagi Ekosistem', sublabel: 'VZ Links & VZ Mail', kind: 'storage', x: 590, y: 275 },
        ],
        edges: [
          { id: 'e1', from: 'n-draft', to: 'n-sso', label: 'Autentikasi' },
          { id: 'e2', from: 'n-draft', to: 'n-review', label: 'Kolaborasi' },
          { id: 'e3', from: 'n-review', to: 'n-vault', label: 'Enkripsi' },
          { id: 'e4', from: 'n-review', to: 'n-pub', label: 'Terbitkan' },
          { id: 'e5', from: 'n-pub', to: 'n-share', label: 'Persingkat URL' },
        ],
      },
    },
    {
      id: 'form-user-feedback',
      type: 'forms',
      title: 'Survei Pengalaman Pengguna VZ Desk',
      folder: 'Produk / Riset',
      starred: false,
      version: 2,
      ownerSub: 'auth0|workspace-user',
      ownerName: 'Tim VZ Desk',
      ownerEmail: 'tim@vz.gay',
      createdAt: '2026-11-24T15:10:00.000Z',
      updatedAt: '2026-11-25T06:40:00.000Z',
      sharing: createDefaultSharePolicy('tok_form_feedback_26'),
      formData: {
        description: 'Bantu kami menyempurnakan 17 aplikasi dan pengalaman kolaborasi di VZ Desk.',
        submitLabel: 'Kirim Masukan',
        fields: [
          {
            id: 'f-role',
            label: 'Peran Utama Anda',
            type: 'select',
            required: true,
            options: ['Product & Operations', 'Desainer / Kreator', 'Peneliti / Akademisi', 'Pengembang'],
          },
          {
            id: 'f-speed',
            label: 'Penilaian Kemudahan Penggunaan (1-5)',
            type: 'rating',
            required: true,
          },
          {
            id: 'f-note',
            label: 'Masukan Fitur',
            type: 'textarea',
            required: false,
            placeholder: 'Tulis saran Anda...',
          },
        ],
        responses: [
          {
            id: 'resp-01',
            submittedAt: '2026-11-25T05:12:00.000Z',
            respondent: 'raka@vz.gay',
            values: { 'f-role': 'Desainer / Kreator', 'f-speed': '5', 'f-note': 'Publikasi view.vz.gay dan Brankas .anf sangat membantu.' },
          },
        ],
      },
    },
    {
      id: 'ekon-marketing-ols',
      type: 'ekonometrics',
      title: 'Analisis Regresi OLS Pemasaran & Penjualan Q4',
      folder: 'Riset / Ekonometrika',
      starred: true,
      version: 2,
      ownerSub: 'auth0|workspace-user',
      ownerName: 'Tim VZ Desk',
      ownerEmail: 'tim@vz.gay',
      createdAt: '2026-11-24T16:00:00.000Z',
      updatedAt: '2026-11-25T09:10:00.000Z',
      sharing: {
        visibility: 'published',
        allowedEmails: [],
        allowedGroupIds: [],
        unlistedToken: 'tok_ekon_ols_26',
        unlistedCanEdit: false,
        publish: {
          slug: 'analisis-regresi-pemasaran-q4',
          seoTitle: 'Analisis Regresi OLS Pemasaran & Penjualan Q4 — VZ Ekonometrics',
          seoDescription: 'Dataset dan estimasi regresi linier OLS untuk menganalisis efektivitas anggaran pemasaran terhadap pendapatan bulanan.',
          category: 'Riset',
          canonicalHost: 'view.vz.gay',
          aliasHost: 'pub.vz.gay',
          publishedAt: '2026-11-25T09:10:00.000Z',
          viewCount: 924,
        },
      },
      ...createSeedStarterPayloadForType('ekonometrics', 'Analisis Regresi OLS Pemasaran & Penjualan Q4'),
    },
    {
      id: 'diary-workspace-journal',
      type: 'diary',
      title: 'Jurnal Mingguan Proyek Tim',
      folder: 'Pribadi / Jurnal',
      starred: false,
      version: 1,
      ownerSub: 'auth0|workspace-user',
      ownerName: 'Tim VZ Desk',
      ownerEmail: 'tim@vz.gay',
      createdAt: NOW,
      updatedAt: '2026-11-25T08:50:00.000Z',
      sharing: createDefaultSharePolicy('tok_diary_26'),
      ...createSeedStarterPayloadForType('diary', 'Jurnal Mingguan Proyek Tim'),
    },
    {
      id: 'press-quarterly-bulletin',
      type: 'press',
      title: 'Buletin Produk Ekosistem vz.gay Edisi Q4',
      folder: 'Editorial / Buletin',
      starred: false,
      version: 1,
      ownerSub: 'auth0|workspace-user',
      ownerName: 'Tim VZ Desk',
      ownerEmail: 'tim@vz.gay',
      createdAt: NOW,
      updatedAt: '2026-11-25T08:40:00.000Z',
      sharing: {
        ...createDefaultSharePolicy('tok_press_26'),
        visibility: 'unlisted',
        unlistedRole: 'editor',
        unlistedCanEdit: true,
      },
      ...createSeedStarterPayloadForType('press', 'Buletin Produk Ekosistem vz.gay Edisi Q4'),
    },
    {
      id: 'draw-product-diagram',
      type: 'draw',
      title: 'Ilustrasi Vektor Alur Publikasi desk.vz.gay -> view.vz.gay',
      folder: 'Desain / Vektor',
      starred: false,
      version: 1,
      ownerSub: 'auth0|workspace-user',
      ownerName: 'Tim VZ Desk',
      ownerEmail: 'tim@vz.gay',
      createdAt: NOW,
      updatedAt: '2026-11-25T08:30:00.000Z',
      sharing: createDefaultSharePolicy('tok_draw_26'),
      ...createSeedStarterPayloadForType('draw', 'Ilustrasi Vektor Alur Publikasi desk.vz.gay -> view.vz.gay'),
    },
    {
      id: 'craft-pavilion-3d',
      type: 'craft',
      title: 'Model 3D Paviliun Ruang Kerja Kreatif',
      folder: 'Desain / 3D Craft',
      starred: false,
      version: 1,
      ownerSub: 'auth0|workspace-user',
      ownerName: 'Tim VZ Desk',
      ownerEmail: 'tim@vz.gay',
      createdAt: NOW,
      updatedAt: '2026-11-25T08:15:00.000Z',
      sharing: createDefaultSharePolicy('tok_craft_26'),
      ...createSeedStarterPayloadForType('craft', 'Model 3D Paviliun Ruang Kerja Kreatif'),
    },
    {
      id: 'design-og-banner',
      type: 'design',
      title: 'Poster & Kartu OpenGraph Peluncuran VZ Desk',
      folder: 'Desain / Grafis',
      starred: false,
      version: 1,
      ownerSub: 'auth0|workspace-user',
      ownerName: 'Tim VZ Desk',
      ownerEmail: 'tim@vz.gay',
      createdAt: NOW,
      updatedAt: '2026-11-25T08:10:00.000Z',
      sharing: createDefaultSharePolicy('tok_design_26'),
      ...createSeedStarterPayloadForType('design', 'Poster & Kartu OpenGraph Peluncuran VZ Desk'),
    },
    {
      id: 'motion-product-intro',
      type: 'motion',
      title: 'Animasi Transisi Intro Presentasi Produk',
      folder: 'Desain / Motion',
      starred: false,
      version: 1,
      ownerSub: 'auth0|workspace-user',
      ownerName: 'Tim VZ Desk',
      ownerEmail: 'tim@vz.gay',
      createdAt: NOW,
      updatedAt: '2026-11-25T08:05:00.000Z',
      sharing: createDefaultSharePolicy('tok_motion_26'),
      ...createSeedStarterPayloadForType('motion', 'Animasi Transisi Intro Presentasi Produk'),
    },
    {
      id: 'math-growth-model',
      type: 'math',
      title: 'Lembar Perhitungan Pertumbuhan & Kurva Fungsi',
      folder: 'Riset / Matematika',
      starred: false,
      version: 1,
      ownerSub: 'auth0|workspace-user',
      ownerName: 'Tim VZ Desk',
      ownerEmail: 'tim@vz.gay',
      createdAt: NOW,
      updatedAt: '2026-11-25T08:00:00.000Z',
      sharing: createDefaultSharePolicy('tok_math_26'),
      ...createSeedStarterPayloadForType('math', 'Lembar Perhitungan Pertumbuhan & Kurva Fungsi'),
    },
    {
      id: 'metrics-view-ugc',
      type: 'metrics',
      title: 'Dasbor Trafik & Pembaca view.vz.gay',
      folder: 'Analitik / Metrik',
      starred: false,
      version: 1,
      ownerSub: 'auth0|workspace-user',
      ownerName: 'Tim VZ Desk',
      ownerEmail: 'tim@vz.gay',
      createdAt: NOW,
      updatedAt: '2026-11-25T07:55:00.000Z',
      sharing: createDefaultSharePolicy('tok_metrics_26'),
      ...createSeedStarterPayloadForType('metrics', 'Dasbor Trafik & Pembaca view.vz.gay'),
    },
    {
      id: 'chat-team-workspace',
      type: 'chat',
      title: 'Kanal Diskusi & Koordinasi Tim',
      folder: 'Tim / Chat',
      starred: false,
      version: 1,
      ownerSub: 'auth0|workspace-user',
      ownerName: 'Tim VZ Desk',
      ownerEmail: 'tim@vz.gay',
      createdAt: NOW,
      updatedAt: '2026-11-25T07:45:00.000Z',
      sharing: createDefaultSharePolicy('tok_chat_26'),
      ...createSeedStarterPayloadForType('chat', 'Kanal Diskusi & Koordinasi Tim'),
    },
    {
      id: 'groups-sso-acl',
      type: 'groups',
      title: 'Direktori Grup & Kebijakan Akses Email SSO',
      folder: 'Tim / Grup',
      starred: false,
      version: 1,
      ownerSub: 'auth0|workspace-user',
      ownerName: 'Tim VZ Desk',
      ownerEmail: 'tim@vz.gay',
      createdAt: NOW,
      updatedAt: '2026-11-25T07:40:00.000Z',
      sharing: createDefaultSharePolicy('tok_groups_26'),
      groupsData: createSeedGroupsStarterData(),
    },
    {
      id: 'contacts-team-directory',
      type: 'contacts',
      title: 'Buku Alamat & Kontak Tim',
      folder: 'Tim / Kontak',
      starred: false,
      version: 1,
      ownerSub: 'auth0|workspace-user',
      ownerName: 'Tim VZ Desk',
      ownerEmail: 'tim@vz.gay',
      createdAt: NOW,
      updatedAt: '2026-11-25T07:35:00.000Z',
      sharing: createDefaultSharePolicy('tok_contacts_26'),
      contactsData: createSeedContactsStarterData(),
    },
  ];
}
