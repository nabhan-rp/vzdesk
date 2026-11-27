import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDocuments } from '../data/seedDocuments';
import type { DeskDocType, DeskDocument } from '../types/desk';
import { createDefaultDocRichSettings } from './citationEngine';
import {
  buildDocumentPdfBytes,
  buildIsolatedPrintDocument,
  escapeHtmlStrict,
  getDefaultPrintOptions,
  isSafePrintImageUri,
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
});
