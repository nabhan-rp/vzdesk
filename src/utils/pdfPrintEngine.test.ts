import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDocuments } from '../data/seedDocuments';
import type { DeskDocType, DeskDocument } from '../types/desk';
import { createDefaultDocRichSettings } from './citationEngine';
import {
  buildDocumentPdfBytes,
  buildIsolatedPrintDocument,
  buildPreviewSheetChromeLabels,
  escapeHtmlStrict,
  estimateMarkdownPageCount,
  getDefaultPrintOptions,
  isSafePrintImageUri,
  resolveEffectiveMarginBoxMm,
  resolvePdfTemplateConfig,
  sanitizePdfHexColor,
} from './pdfPrintEngine';

const ALL_17_TYPES: DeskDocType[] = [
  'docs',
  'sheets',
  'presentations',
  'flowcharts',
  'forms',
  'diary',
  'press',
  'draw',
  'craft',
  'design',
  'motion',
  'math',
  'ekonometrics',
  'metrics',
  'chat',
  'groups',
  'contacts',
];

function decodePdfHeader(bytes: Uint8Array): string {
  return new TextDecoder('ascii').decode(bytes.slice(0, 8));
}

describe('VZ Desk PDF & Isolated Print Engine', () => {
  const seedDocs = createSeedDocuments();

  it('generates valid binary %PDF output and isolated print HTML for ALL 17 VZ Desk apps', () => {
    const covered = new Set<DeskDocType>();

    for (const type of ALL_17_TYPES) {
      const sample = seedDocs.find((d) => d.type === type);
      assert.ok(sample, `Missing seed document for type=${type}`);

      const pdfRes = buildDocumentPdfBytes(sample, undefined, 'id');
      assert.ok(pdfRes.bytes.length > 500, `PDF bytes too small for ${type}`);
      assert.ok(
        decodePdfHeader(pdfRes.bytes).startsWith('%PDF-'),
        `Missing %PDF- magic header for ${type}`
      );
      assert.ok(pdfRes.pageCount >= 1, `Expected >=1 PDF page for ${type}`);
      assert.ok(pdfRes.fileName.endsWith('.pdf'), `Expected .pdf filename for ${type}`);

      const printDoc = buildIsolatedPrintDocument(sample, undefined, 'id');
      assert.ok(
        printDoc.html.toLowerCase().includes('<!doctype html>'),
        `Expected HTML doc for ${type}`
      );
      assert.ok(printDoc.estimatedPages >= 1, `Expected >=1 print page for ${type}`);
      // Zero app chrome leakage (no topbar/sidebar/hamburger classes)
      assert.equal(printDoc.html.includes('mobile-toolbar-scroll'), false);
      assert.equal(printDoc.html.includes('data-testid="sidebar"'), false);

      covered.add(type);
    }

    assert.equal(covered.size, 17);
  });

  it('paginates long VZ Docs into multiple pages and inserts a dedicated Cover Page when enabled', () => {
    const baseDoc = seedDocs.find((d) => d.type === 'docs')!;
    const longParagraph =
      'Laporan komprehensif ekosistem VZ Desk mencakup arsitektur kolaborasi real-time, keamanan enkripsi sisi klien, dan dukungan ekspor lintas format untuk seluruh 17 aplikasi kerja. '.repeat(
        18
      );
    const longContent = [
      '# Bab 1: Pendahuluan',
      longParagraph,
      '## 1.1 Metodologi Penelitian',
      longParagraph,
      '# Bab 2: Analisis Hasil',
      longParagraph,
      '## 2.1 Tabel Ringkasan',
      '| Aplikasi | Format | Status |',
      '| --- | --- | --- |',
      '| VZ Docs | .pdf, .docx, .odt | Aktif |',
      '| VZ Presentations | .pdf, .pptx, .odp | Aktif |',
      longParagraph,
      '# Bab 3: Kesimpulan & Rekomendasi',
      longParagraph,
    ].join('\n\n');

    const baseSettings = createDefaultDocRichSettings();
    const coverConfig = {
      ...baseSettings.coverPage,
      enabled: false,
      title: 'Sampul Laporan Tahunan',
      subtitle: 'Evaluasi Sistem 2026',
      author: 'Tim Riset VZ Desk',
      institution: 'VZ.GAY',
      date: '2026-11-27',
      accentColor: '#2563EB',
      style: 'academic' as const,
    };

    const docWithoutCover: DeskDocument = {
      ...baseDoc,
      docContent: longContent,
      docSettings: {
        ...baseSettings,
        pageLayout: {
          ...baseSettings.pageLayout,
          headerText: 'VZ Docs Header',
          footerText: 'VZ Docs Footer',
        },
        coverPage: coverConfig,
      },
    };

    const resNoCover = buildDocumentPdfBytes(docWithoutCover, undefined, 'id');
    assert.ok(
      resNoCover.pageCount >= 2,
      `Expected >=2 pages for long VZ Docs, got ${resNoCover.pageCount}`
    );

    const docWithCover: DeskDocument = {
      ...docWithoutCover,
      docSettings: {
        ...docWithoutCover.docSettings!,
        coverPage: {
          ...coverConfig,
          enabled: true,
        },
      },
    };

    const resWithCover = buildDocumentPdfBytes(docWithCover, undefined, 'id');
    assert.equal(
      resWithCover.pageCount,
      resNoCover.pageCount + 1,
      'Enabling cover page should add exactly 1 page'
    );

    const printWithCover = buildIsolatedPrintDocument(docWithCover, undefined, 'id');
    assert.ok(printWithCover.html.includes('cover-page'));
    assert.ok(printWithCover.html.includes('Sampul Laporan Tahunan'));
  });

  it('exports ALL slides of VZ Presentations as 1 landscape 16:9 slide per page with Speaker Notes toggle', () => {
    const basePpt = seedDocs.find((d) => d.type === 'presentations')!;
    const fourSlideDoc: DeskDocument = {
      ...basePpt,
      presentationData: {
        theme: 'blueprint',
        markdown: [
          '# Slide 1: Pembukaan\n- Visi VZ Desk\n- Target 2026',
          '# Slide 2: Arsitektur\n- Hybrid Subdomain\n- Zero-Knowledge Vault',
          '# Slide 3: Capaian\n- 17 Aplikasi Aktif\n- Ekspor Multi-Format',
          '# Slide 4: Penutup\n- Tanya Jawab\n- Langkah Selanjutnya',
        ].join('\n---\n'),
        speakerNotes: {
          0: 'Catatan khusus pembicara untuk slide pertama.',
          1: 'Jelaskan diagram arsitektur secara ringkas.',
          2: 'Tekankan peningkatan efisiensi mahasiswa.',
          3: 'Buka sesi diskusi bersama audiens.',
        },
      },
    };

    const defaults = getDefaultPrintOptions(fourSlideDoc);
    assert.equal(defaults.orientation, 'landscape');
    assert.equal(defaults.includeSpeakerNotes, true);

    const pdfWithNotes = buildDocumentPdfBytes(
      fourSlideDoc,
      { includeSpeakerNotes: true },
      'id'
    );
    assert.equal(pdfWithNotes.pageCount, 4);
    assert.ok(decodePdfHeader(pdfWithNotes.bytes).startsWith('%PDF-'));

    const pdfWithoutNotes = buildDocumentPdfBytes(
      fourSlideDoc,
      { includeSpeakerNotes: false },
      'id'
    );
    assert.equal(pdfWithoutNotes.pageCount, 4);

    const htmlWithNotes = buildIsolatedPrintDocument(
      fourSlideDoc,
      { includeSpeakerNotes: true },
      'id'
    );
    const slidePageMatches = htmlWithNotes.html.match(/class="slide-page\b/g) ?? [];
    assert.equal(slidePageMatches.length, 4, 'All 4 slides must be present in print HTML');
    assert.ok(htmlWithNotes.html.includes('Catatan khusus pembicara untuk slide pertama.'));
    assert.ok(htmlWithNotes.html.includes('Buka sesi diskusi bersama audiens.'));

    const htmlWithoutNotes = buildIsolatedPrintDocument(
      fourSlideDoc,
      { includeSpeakerNotes: false },
      'id'
    );
    const slidePageMatchesNoNotes = htmlWithoutNotes.html.match(/class="slide-page\b/g) ?? [];
    assert.equal(slidePageMatchesNoNotes.length, 4);
    assert.equal(
      htmlWithoutNotes.html.includes('Catatan khusus pembicara untuk slide pertama.'),
      false,
      'Speaker notes must be omitted when includeSpeakerNotes=false'
    );
  });

  it('strictly escapes XSS payloads and blocks unsafe image URIs in isolated print HTML', () => {
    const baseDoc = seedDocs.find((d) => d.type === 'docs')!;
    const xssDoc: DeskDocument = {
      ...baseDoc,
      title: '<script>alert("xss-title")</script> Laporan',
      docContent:
        '# Judul <img src=x onerror=alert(1)>\n\n<script>window.pwned=true</script>\n\nParagraf aman.',
    };

    const printDoc = buildIsolatedPrintDocument(
      xssDoc,
      { visualSnapshotDataUrl: 'javascript:alert(1)' },
      'id'
    );

    assert.equal(printDoc.html.includes('<script>alert("xss-title")</script>'), false);
    assert.equal(printDoc.html.includes('<script>window.pwned=true</script>'), false);
    assert.equal(printDoc.html.includes('<img src=x onerror=alert(1)>'), false);
    assert.equal(printDoc.html.includes('javascript:alert(1)'), false);
    assert.ok(printDoc.html.includes('&lt;script&gt;alert(&quot;xss-title&quot;)&lt;/script&gt;'));
    assert.ok(printDoc.html.includes('&lt;img src=x onerror=alert(1)&gt;'));

    assert.equal(isSafePrintImageUri('javascript:alert(1)'), false);
    assert.equal(isSafePrintImageUri('data:text/html;base64,PHNjcmlwdD4='), false);
    assert.equal(isSafePrintImageUri('data:image/png;base64,iVBORw0KGgo='), true);
    assert.equal(isSafePrintImageUri('https://desk.vz.gay/banner.png'), true);
    assert.equal(escapeHtmlStrict('<b>"a\'&'), '&lt;b&gt;&quot;a&#39;&amp;');
  });

  it('renders Academic Paper (with 2-column), Business Report, and Formal Letter PDF templates with custom accent & watermark', () => {
    const baseDoc = seedDocs.find((d) => d.type === 'docs')!;

    assert.equal(sanitizePdfHexColor('#0f766e'), '#0f766e');
    assert.equal(sanitizePdfHexColor('#abc'), '#aabbcc');
    assert.equal(sanitizePdfHexColor('javascript:alert(1)', '#1e40af'), '#1e40af');

    // 1. Academic Paper with 2-column & watermark
    const academicTpl = resolvePdfTemplateConfig(
      baseDoc,
      {
        templateId: 'academic_paper',
        institution: 'Universitas Riset Nusantara',
        author: 'Dr. Budi Santoso',
        academicTwoColumn: true,
        accentColor: '#4338ca',
        watermarkText: 'PRATINJAU PEER REVIEW',
        watermarkOpacity: 0.14,
      },
      'id'
    );
    assert.equal(academicTpl.templateId, 'academic_paper');
    assert.equal(academicTpl.academicTwoColumn, true);

    const academicHtml = buildIsolatedPrintDocument(
      baseDoc,
      { pdfTemplate: academicTpl },
      'id'
    );
    assert.ok(academicHtml.html.includes('tpl-academic_paper'));
    assert.ok(academicHtml.html.includes('tpl-academic-2col'));
    assert.ok(academicHtml.html.includes('Universitas Riset Nusantara'));
    assert.ok(academicHtml.html.includes('Dr. Budi Santoso'));
    assert.ok(academicHtml.html.includes('PRATINJAU PEER REVIEW'));
    assert.ok(academicHtml.html.includes('--vz-pdf-accent: #4338ca'));

    const academicPdf = buildDocumentPdfBytes(baseDoc, { pdfTemplate: academicTpl }, 'id');
    assert.ok(decodePdfHeader(academicPdf.bytes).startsWith('%PDF-'));
    assert.ok(academicPdf.pageCount >= 1);

    // 2. Business Report
    const businessTpl = resolvePdfTemplateConfig(
      baseDoc,
      {
        templateId: 'business_report',
        institution: 'PT VZ Teknologi Nusantara',
        author: 'Divisi Keuangan',
        accentColor: '#0f766e',
        watermarkText: 'RAHASIA INTERNAL',
      },
      'id'
    );
    const businessHtml = buildIsolatedPrintDocument(
      baseDoc,
      { pdfTemplate: businessTpl },
      'id'
    );
    assert.ok(businessHtml.html.includes('tpl-business_report'));
    assert.ok(businessHtml.html.includes('PT VZ Teknologi Nusantara'));
    assert.ok(businessHtml.html.includes('RAHASIA INTERNAL'));
    const businessPdf = buildDocumentPdfBytes(baseDoc, { pdfTemplate: businessTpl }, 'id');
    assert.ok(decodePdfHeader(businessPdf.bytes).startsWith('%PDF-'));

    // 3. Formal Letter with Kop, Letter Number, Recipient, Signatory
    const letterTpl = resolvePdfTemplateConfig(
      baseDoc,
      {
        templateId: 'formal_letter',
        institution: 'DIREKTORAT OPERASIONAL VZ DESK',
        letterNumber: '042/VZ-OPS/XI/2026',
        recipient: 'Yth. Kepala Bagian Pengadaan',
        author: 'Direktur Utama',
        accentColor: '#9f1239',
      },
      'id'
    );
    const letterHtml = buildIsolatedPrintDocument(
      baseDoc,
      { pdfTemplate: letterTpl },
      'id'
    );
    assert.ok(letterHtml.html.includes('tpl-formal_letter'));
    assert.ok(letterHtml.html.includes('DIREKTORAT OPERASIONAL VZ DESK'));
    assert.ok(letterHtml.html.includes('042/VZ-OPS/XI/2026'));
    assert.ok(letterHtml.html.includes('Yth. Kepala Bagian Pengadaan'));
    assert.ok(letterHtml.html.includes('Direktur Utama'));
    const letterPdf = buildDocumentPdfBytes(baseDoc, { pdfTemplate: letterTpl }, 'id');
    assert.ok(decodePdfHeader(letterPdf.bytes).startsWith('%PDF-'));
  });

  it('syncs independent 4-side ruler margins and proportional Portrait vs Landscape geometry for Docs and Sheets', () => {
    const baseSheet = seedDocs.find((d) => d.type === 'sheets')!;
    const sheetWithRuler: DeskDocument = {
      ...baseSheet,
      sheetData: {
        ...baseSheet.sheetData!,
        pageLayout: {
          paperSize: 'a4',
          orientation: 'portrait',
          margins: 'custom',
          customMarginsMm: { top: 40, right: 12, bottom: 28, left: 45, unit: 'mm' },
          columns: 1,
          pageNumberPosition: 'bottom-right',
          pageNumberFormat: 'page_x_of_y',
          headerText: '',
          footerText: '',
        },
      },
    };

    const defaults = getDefaultPrintOptions(sheetWithRuler);
    assert.equal(defaults.orientation, 'portrait');
    assert.equal(defaults.margin, 'custom');
    assert.deepEqual(resolveEffectiveMarginBoxMm(sheetWithRuler, defaults.margin, defaults.customMarginsMm), {
      top: 40,
      right: 12,
      bottom: 28,
      left: 45,
    });

    const portraitHtml = buildIsolatedPrintDocument(sheetWithRuler, { orientation: 'portrait' }, 'id');
    const landscapeHtml = buildIsolatedPrintDocument(sheetWithRuler, { orientation: 'landscape' }, 'id');

    // Exact 4-side @page margin matching ruler handles
    assert.ok(portraitHtml.html.includes('margin: 40mm 12mm 28mm 45mm;'));
    // Distinct proportional paper aspect ratio & screen width for Portrait vs Landscape
    assert.ok(portraitHtml.html.includes('aspect-ratio: 210 / 297;'));
    assert.ok(portraitHtml.html.includes('480px'));
    assert.ok(landscapeHtml.html.includes('aspect-ratio: 297 / 210;'));
    assert.ok(landscapeHtml.html.includes('720px'));

    const pdfBytes = buildDocumentPdfBytes(sheetWithRuler, undefined, 'id');
    assert.ok(decodePdfHeader(pdfBytes.bytes).startsWith('%PDF-'));
  });

  it('estimates >=2 pages for media-heavy documents and never clips overflow in Print Preview HTML', () => {
    const baseDoc = seedDocs.find((d) => d.type === 'docs')!;
    const mediaDoc: DeskDocument = {
      ...baseDoc,
      title: 'Dokumen Baru Dengan Media',
      docContent: [
        '![IMG-20260705-WA0465](/api/assets/file/IMG-20260705-WA0465.jpg)',
        '',
        '![Cuplikan Layar_2026-11-27_15-31-20](/api/assets/file/Cuplikan-Layar_2026-11-27.webp)',
      ].join('\n'),
    };

    assert.ok(
      estimateMarkdownPageCount(mediaDoc.docContent || '') >= 2,
      'Two embedded images should estimate at least 2 pages'
    );
    assert.ok(
      estimateMarkdownPageCount('Halaman satu\n\n<!-- pagebreak -->\n\nHalaman dua\n\n<!-- pagebreak -->\n\nHalaman tiga') >= 3,
      'Explicit page breaks should increment estimated pages'
    );

    const preview = buildIsolatedPrintDocument(mediaDoc, { showPageNumbers: true }, 'id');
    assert.ok(preview.estimatedPages >= 2, `Expected >=2 estimated pages, got ${preview.estimatedPages}`);
    assert.ok(preview.html.includes('id="vz-print-pages-root"'));
    assert.ok(preview.html.includes('id="vz-preview-page-1"'));
    assert.ok(preview.html.includes('overflow: visible;'));
    assert.equal(
      preview.html.includes('.print-sheet-wrapper { position: relative; overflow: hidden; }'),
      false,
      'Sheet wrapper must never clip multi-page overflow with overflow: hidden'
    );
    assert.equal(preview.previewMeta.isPresentation, false);
    assert.equal(preview.previewMeta.pageWmm, 210);
    assert.equal(preview.previewMeta.pageHmm, 297);

    // Per-page header/footer labels update dynamically per sheet
    const page1Chrome = buildPreviewSheetChromeLabels(1, 3, preview.previewMeta);
    const page2Chrome = buildPreviewSheetChromeLabels(2, 3, preview.previewMeta);
    const page3Chrome = buildPreviewSheetChromeLabels(3, 3, preview.previewMeta);
    assert.equal(page1Chrome.footer?.[2], 'Halaman 1 dari 3');
    assert.equal(page2Chrome.footer?.[2], 'Halaman 2 dari 3');
    assert.equal(page3Chrome.footer?.[2], 'Halaman 3 dari 3');
  });

  it('wires multi-sheet auto-pagination and page jump navigation controls in PrintPreviewModal without enabling iframe scripts', () => {
    const modalSrc = readFileSync(new URL('../components/PrintPreviewModal.tsx', import.meta.url), 'utf8');
    assert.equal(modalSrc.includes('paginatePrintPreviewIframe'), true);
    assert.equal(modalSrc.includes('scrollToPrintPreviewPage'), true);
    assert.equal(modalSrc.includes('detectVisiblePrintPreviewPage'), true);
    assert.equal(modalSrc.includes('data-testid="print-preview-page-nav"'), true);
    assert.equal(modalSrc.includes('data-testid="print-preview-prev-page"'), true);
    assert.equal(modalSrc.includes('data-testid="print-preview-page-select"'), true);
    assert.equal(modalSrc.includes('data-testid="print-preview-next-page"'), true);
    // Security invariant: iframe remains strictly sandbox="allow-same-origin" without allow-scripts
    assert.equal(modalSrc.includes('sandbox="allow-same-origin"'), true);
    assert.equal(modalSrc.includes('allow-scripts'), false);
  });

  it('renders 1:1 single-response PDF and Print Preview HTML when singleFormResponseId is specified', () => {
    const baseFormDoc = seedDocs.find((d) => d.type === 'forms')!;
    const formDoc: DeskDocument = {
      ...baseFormDoc,
      title: 'Survei Kepuasan Layanan',
      formData: {
        description: 'Evaluasi layanan akademik semester ganjil.',
        submitLabel: 'Kirim',
        settings: {
          quizMode: true,
        },
        fields: [
          {
            id: 'q_role',
            label: 'Peran Anda di Kampus',
            type: 'radio',
            required: true,
            options: ['Mahasiswa', 'Dosen', 'Staf'],
            points: 10,
            correctAnswer: 'Mahasiswa',
            answerFeedback: 'Tepat sekali!',
          },
          {
            id: 'q_scale',
            label: 'Tingkat Kepuasan',
            type: 'linear_scale',
            required: true,
            scaleMin: 1,
            scaleMax: 5,
            scaleMinLabel: 'Buruk',
            scaleMaxLabel: 'Sangat Baik',
          },
          {
            id: 'q_note',
            label: 'Saran Perbaikan',
            type: 'textarea',
            required: false,
          },
        ],
        responses: [
          {
            id: 'resp_001',
            respondent: 'Nadia Putri',
            respondentEmail: 'nadia@kampus.ac.id',
            submittedAt: '2026-12-01T08:30:00.000Z',
            quizScore: 10,
            quizMaxScore: 10,
            resultSegmentName: 'Sangat Memuaskan',
            values: {
              q_role: 'Mahasiswa',
              q_scale: '5',
              q_note: 'Pelayanan cepat dan ramah.',
            },
          },
          {
            id: 'resp_002',
            respondent: 'Budi Santoso',
            respondentEmail: 'budi@kampus.ac.id',
            submittedAt: '2026-12-02T09:15:00.000Z',
            quizScore: 0,
            quizMaxScore: 10,
            values: {
              q_role: 'Dosen',
              q_scale: '4',
              q_note: 'Perlu tambahan loket layanan.',
            },
          },
        ],
      },
    };

    const singlePdf = buildDocumentPdfBytes(
      formDoc,
      { singleFormResponseId: 'resp_002' },
      'id'
    );
    assert.ok(decodePdfHeader(singlePdf.bytes).startsWith('%PDF-'));
    assert.ok(singlePdf.bytes.byteLength > 500);
    assert.ok(singlePdf.pageCount >= 1);
    assert.ok(
      singlePdf.fileName.includes('respons-2') && singlePdf.fileName.includes('budi'),
      `Expected single-response filename to include respons-2 and budi, got ${singlePdf.fileName}`
    );

    const singleHtml = buildIsolatedPrintDocument(
      formDoc,
      { singleFormResponseId: 'resp_001' },
      'id'
    );
    assert.ok(singleHtml.html.includes('JAWABAN TIDAK DAPAT DIEDIT'));
    assert.ok(singleHtml.html.includes('nadia@kampus.ac.id'));
    assert.ok(singleHtml.html.includes('Pelayanan cepat dan ramah.'));
    assert.ok(singleHtml.html.includes('Sangat Memuaskan'));
    assert.equal(
      singleHtml.html.includes('Perlu tambahan loket layanan.'),
      false,
      'Single-response Print Preview HTML must only show the selected respondent'
    );
  });

  it('wires VZ Forms 1:1 Individual response tab, pager, print button, delete confirmation modal, clickable table rows, and permanent D1 delete route', () => {
    const individualSrc = readFileSync(
      new URL('../components/editors/FormIndividualResponseView.tsx', import.meta.url),
      'utf8'
    );
    assert.equal(individualSrc.includes('data-testid="forms-individual-response-view"'), true);
    assert.equal(individualSrc.includes('data-testid="forms-individual-respondent-select"'), true);
    assert.equal(individualSrc.includes('data-testid="forms-individual-prev-btn"'), true);
    assert.equal(individualSrc.includes('data-testid="forms-individual-next-btn"'), true);
    assert.equal(individualSrc.includes('data-testid="forms-individual-print-btn"'), true);
    assert.equal(individualSrc.includes('data-testid="forms-individual-delete-btn"'), true);
    assert.equal(individualSrc.includes('data-testid="forms-individual-delete-confirm-modal"'), true);
    assert.equal(individualSrc.includes('Jawaban tidak dapat diedit'), true);

    const formsEditorSrc = readFileSync(
      new URL('../components/editors/FormsEditor.tsx', import.meta.url),
      'utf8'
    );
    assert.equal(formsEditorSrc.includes('data-testid="forms-responses-mode-individual"'), true);
    assert.equal(formsEditorSrc.includes('FormIndividualResponseView'), true);
    assert.equal(formsEditorSrc.includes('forms-response-table-row-'), true);
    assert.equal(formsEditorSrc.includes('singleFormResponseId: resp.id'), true);

    const serverSrc = readFileSync(new URL('../../server.ts', import.meta.url), 'utf8');
    assert.equal(
      serverSrc.includes("app.delete('/api/documents/:id/responses/:responseId'"),
      true
    );

    const workerSrc = readFileSync(
      new URL('../../cloudflare/worker-desk.ts', import.meta.url),
      'utf8'
    );
    assert.equal(
      workerSrc.includes('DELETE FROM form_responses WHERE document_id = ? AND id = ?'),
      true
    );
  });
});

