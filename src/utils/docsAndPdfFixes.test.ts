import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { DeskDocument } from '../types/desk';
import {
  cleanDomElementToMarkdown,
  isSafeEmbeddedImageSrc,
  markdownToSafeHtml,
} from './markdownEngine';
import {
  buildDocumentPdfBytes,
  collectDocumentImageSources,
  extractMarkdownImageTokens,
  isSafePrintImageUri,
  type ResolvedPdfImage,
} from './pdfPrintEngine';
import {
  buildAutoTocMarkdown,
  buildManualTocMarkdown,
  computeRealtimeTextMetrics,
  hasAutoTocBlock,
  upsertAutoTocInMarkdown,
} from './tocAndMetricsEngine';

// Valid 1x1 red PNG pixel base64 for jsPDF image XObject embedding verification
const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function makeBaseDoc(overrides: Partial<DeskDocument>): DeskDocument {
  const now = new Date().toISOString();
  return {
    id: 'test-doc-1',
    title: 'Dokumen Uji VZ Desk',
    type: 'docs',
    ownerName: 'Tester',
    ownerEmail: 'tester@vz.gay',
    folder: 'Umum',
    starred: false,
    version: 1,
    createdAt: now,
    updatedAt: now,
    sharing: {
      visibility: 'private',
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken: 'test-token',
      unlistedCanEdit: false,
    },
    ...overrides,
  };
}

describe('Binary PDF Image Embedding across VZ Desk Apps', () => {
  it('accepts R2 /api/assets/file/... and next-gen data:image/* URIs in isSafePrintImageUri', () => {
    assert.equal(isSafePrintImageUri('/api/assets/file/Cuplikan-Layar_2026-11-28_05-36-19.webp'), true);
    assert.equal(isSafePrintImageUri(TINY_PNG_DATA_URL), true);
    assert.equal(isSafePrintImageUri('https://desk.vz.gay/sample.png'), true);
    assert.equal(isSafePrintImageUri('javascript:alert(1)'), false);
    assert.equal(isSafePrintImageUri('/api/assets/file/../../etc/passwd'), false);
  });

  it('extracts image tokens and collects sources across Docs, Diary, Presentations, and Press', () => {
    const r2Path = '/api/assets/file/Cuplikan-Layar_2026.webp';
    assert.equal(extractMarkdownImageTokens(`Halo ![Cuplikan](${r2Path}) selesai`).length, 1);

    const docsDoc = makeBaseDoc({ type: 'docs', docContent: `![Foto](${r2Path})` });
    assert.deepEqual(collectDocumentImageSources(docsDoc), [r2Path]);

    const diaryDoc = makeBaseDoc({
      type: 'diary',
      diaryData: {
        notebookName: 'Jurnal',
        entries: [{ id: 'e1', date: '2026-11-28', title: 'Hari 1', mood: 'focused', tags: [], body: `![Lampiran](${r2Path})` }],
      },
    });
    assert.deepEqual(collectDocumentImageSources(diaryDoc), [r2Path]);

    const slidesDoc = makeBaseDoc({
      type: 'presentations',
      presentationData: { theme: 'editorial', markdown: `# Slide 1\n\n![Grafik](${r2Path})`, speakerNotes: {} },
    });
    assert.deepEqual(collectDocumentImageSources(slidesDoc), [r2Path]);

    const pressDoc = makeBaseDoc({
      type: 'press',
      pressData: {
        masthead: 'VZ PRESS',
        issueLabel: 'Vol 1',
        format: 'a4',
        columns: 2,
        leadTitle: 'Berita Utama',
        leadSummary: 'Ringkasan',
        sections: [{ id: 's1', kicker: 'TEKNOLOGI', heading: 'Judul', body: `![Ilustrasi](${r2Path})` }],
      },
    });
    assert.deepEqual(collectDocumentImageSources(pressDoc), [r2Path]);
  });

  it('embeds real image XObject (/Subtype /Image) into binary PDF instead of [Gambar: ...] text in Docs, Diary, Slides, and Press', () => {
    const r2Src = '/api/assets/file/Cuplikan-Layar_2026-11-28_05-36-19.webp';
    const resolvedImages: Record<string, ResolvedPdfImage> = {
      [r2Src]: {
        dataUrl: TINY_PNG_DATA_URL,
        format: 'PNG',
        width: 800,
        height: 450,
      },
    };

    const cases: DeskDocument[] = [
      makeBaseDoc({
        type: 'docs',
        docContent: `# Laporan\n\n![Cuplikan Layar](${r2Src})\n\nParagraf penutup.`,
      }),
      makeBaseDoc({
        type: 'diary',
        diaryData: {
          notebookName: 'Catatan',
          entries: [{ id: 'd1', date: '2026-11-28', title: 'Entri', mood: 'calm', tags: [], body: `![Foto](${r2Src})` }],
        },
      }),
      makeBaseDoc({
        type: 'presentations',
        presentationData: {
          theme: 'editorial',
          markdown: `# Slide Gambar\n\n![Slide Img](${r2Src})`,
          speakerNotes: {},
        },
      }),
      makeBaseDoc({
        type: 'press',
        pressData: {
          masthead: 'VZ PRESS',
          issueLabel: 'Edisi 1',
          format: 'a4',
          columns: 2,
          leadTitle: 'Lead',
          leadSummary: 'Summary',
          sections: [{ id: 'p1', kicker: 'NEWS', heading: 'Section', body: `![Berita](${r2Src})` }],
        },
      }),
    ];

    for (const doc of cases) {
      const pdf = buildDocumentPdfBytes(doc, { resolvedImages }, 'id');
      const rawText = new TextDecoder('latin1').decode(pdf.bytes);
      assert.equal(rawText.startsWith('%PDF-'), true, `PDF header valid for ${doc.type}`);
      assert.equal(rawText.includes('/Subtype /Image'), true, `Binary PDF contains real image XObject for ${doc.type}`);
      assert.equal(rawText.includes('[Gambar:'), false, `Binary PDF must not fallback to [Gambar:] text for ${doc.type}`);
    }
  });
});

describe('VZ Docs Clean Paper DOM Serialization & Metrics Fixes', () => {
  it('validates both data:image/* and R2 /api/assets/file/... in isSafeEmbeddedImageSrc', () => {
    assert.equal(isSafeEmbeddedImageSrc('/api/assets/file/foto-123.webp'), true);
    assert.equal(isSafeEmbeddedImageSrc(TINY_PNG_DATA_URL), true);
    assert.equal(isSafeEmbeddedImageSrc('https://evil.example/a.png'), false);
  });

  it('renders <figure contenteditable="false"> with a trailing editable paragraph so typing never traps inside <figcaption>', () => {
    const html = markdownToSafeHtml('![Cuplikan](/api/assets/file/shot.webp)');
    assert.equal(html.includes('contenteditable="false"'), true);
    assert.equal(html.includes('data-vz-img-src="/api/assets/file/shot.webp"'), true);
    assert.equal(html.trim().endsWith('<p><br></p>'), true);
  });

  it('preserves R2 images, bold/inline font-size/color, and text in cleanDomElementToMarkdown when DOM is present', () => {
    assert.equal(typeof cleanDomElementToMarkdown, 'function');
    if (typeof document === 'undefined') return;
    const container = document.createElement('div');
    container.innerHTML =
      markdownToSafeHtml('![Cuplikan](/api/assets/file/shot.webp)') +
      '<p>Halo <strong>semuanya</strong> <span data-vz-fontsize="18" style="font-size:18pt">besar</span></p>';
    const md = cleanDomElementToMarkdown(container, { preserveLiteralParagraphPrefixes: true });
    assert.equal(md.includes('![Cuplikan](/api/assets/file/shot.webp)'), true);
    assert.equal(md.includes('Halo **semuanya** <span style="font-size:18pt">besar</span>'), true);
  });

  it('computes real-time metrics accurately without counting R2 asset paths or HTML comments', () => {
    const md = '<!-- vz-toc:auto -->\n![Foto](/api/assets/file/abc123.webp)\n\nHalo dunia dari VZ Docs';
    const m = computeRealtimeTextMetrics(md, true);
    assert.equal(m.words, 6);
    assert.equal(m.charactersNoSpaces > 0, true);
    assert.equal(m.readingTimeMinutes, 1);
  });
});

describe('VZ Docs Auto & Manual Table of Contents Page Insertion', () => {
  it('inserts and refreshes an automatic TOC block synced with H1-H4 headings', () => {
    const docMd = '# Judul Dokumen\n\n## Pendahuluan\n\nTeks awal.\n\n### Latar Belakang\n\n## Penutup';
    const withToc = upsertAutoTocInMarkdown(docMd, 'id');
    assert.equal(hasAutoTocBlock(withToc), true);
    assert.equal(withToc.includes('<!-- vz-toc:auto -->'), true);
    assert.equal(withToc.includes('## Daftar Isi'), true);
    assert.equal(withToc.includes('Pendahuluan'), true);
    assert.equal(withToc.includes('Latar Belakang'), true);
    assert.equal(withToc.includes('Penutup'), true);

    const updated = upsertAutoTocInMarkdown(`${withToc}\n\n## Lampiran`, 'id');
    assert.equal((updated.match(/<!--\s*vz-toc:auto\s*-->/g) || []).length, 1);
    assert.equal(updated.includes('Lampiran'), true);
  });

  it('builds a clean editable Manual TOC template in ID and EN', () => {
    const idToc = buildManualTocMarkdown('id');
    assert.equal(idToc.includes('<!-- vz-toc:manual -->'), true);
    assert.equal(idToc.includes('Bab I. Pendahuluan'), true);

    const enToc = buildManualTocMarkdown('en');
    assert.equal(enToc.includes('Table of Contents'), true);
    assert.equal(buildAutoTocMarkdown('', 'id').includes('Belum ada Heading H1–H4'), true);
  });
});
