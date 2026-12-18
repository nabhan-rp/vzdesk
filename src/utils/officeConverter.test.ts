import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, it } from 'node:test';
import JSZip from 'jszip';
import {
  convertOfficeOrLibreFileToVzDesk,
  parseHtmlDocToMarkdown,
  parseOdgToDrawData,
  parseOdpXmlToSlidesMarkdown,
  parseOdsXmlToSheetData,
  parsePptxSlideXmlToMarkdown,
  parseRtfToMarkdown,
  parseSvgToDrawData,
  parseXlsxXmlToSheetData,
} from './officeConverter';
import {
  isBinaryOle2Header,
  resolveConversionRoute,
  resolveOnlineConvertTarget,
} from './vzConvertBridge';

// Minimal valid 1x1 PNG (67 bytes)
const TINY_PNG_BYTES = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  )
);

async function makeSyntheticDocx(): Promise<File> {
  const zip = new JSZip();
  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:style w:type="paragraph" w:styleId="Heading1">
        <w:name w:val="heading 1"/>
        <w:pPr><w:outlineLvl w:val="0"/></w:pPr>
      </w:style>
      <w:style w:type="paragraph" w:styleId="CustomSub">
        <w:name w:val="Sub Bab"/>
        <w:basedOn w:val="Heading1"/>
        <w:pPr><w:outlineLvl w:val="1"/></w:pPr>
      </w:style>
    </w:styles>`
  );
  zip.file(
    'word/numbering.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:abstractNum w:abstractNumId="1">
        <w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl>
      </w:abstractNum>
      <w:abstractNum w:abstractNumId="2">
        <w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl>
      </w:abstractNum>
      <w:num w:numId="10"><w:abstractNumId w:val="1"/></w:num>
      <w:num w:numId="20"><w:abstractNumId w:val="2"/></w:num>
    </w:numbering>`
  );
  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8"?>
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/chart.png"/>
      <Relationship Id="rIdLinkGood" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://desk.vz.gay/docs" TargetMode="External"/>
      <Relationship Id="rIdLinkBad" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="javascript:alert(1)" TargetMode="External"/>
    </Relationships>`
  );
  zip.file(
    'word/footnotes.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:footnote w:id="1"><w:p><w:r><w:t>Catatan sumber resmi VZ.</w:t></w:r></w:p></w:footnote>
    </w:footnotes>`
  );
  zip.file('word/media/chart.png', TINY_PNG_BYTES);
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
                xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
                xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
                xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">
      <w:body>
        <w:p>
          <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
          <w:r><w:rPr><w:color w:val="1f1f1f"/></w:rPr><w:t>Bab Utama Penelitian</w:t></w:r>
        </w:p>
        <w:p>
          <w:pPr><w:pStyle w:val="CustomSub"/></w:pPr>
          <w:r><w:t>Sub Bab Metodologi</w:t></w:r>
        </w:p>
        <w:p>
          <w:r><w:rPr><w:color w:val="1f1f1f"/></w:rPr><w:t xml:space="preserve">Ini teks </w:t></w:r>
          <w:r><w:rPr><w:b/><w:color w:val="1f1f1f"/></w:rPr><w:t>tebal</w:t></w:r>
          <w:r><w:rPr><w:i/></w:rPr><w:t xml:space="preserve"> miring</w:t></w:r>
          <w:r><w:rPr><w:vertAlign w:val="superscript"/><w:color w:val="444746"/></w:rPr><w:t>1</w:t></w:r>
          <w:r><w:footnoteReference w:id="1"/></w:r>
          <w:hyperlink r:id="rIdLinkGood"><w:r><w:t xml:space="preserve"> Kunjungi VZ</w:t></w:r></w:hyperlink>
          <w:hyperlink r:id="rIdLinkBad"><w:r><w:t xml:space="preserve"> Aman</w:t></w:r></w:hyperlink>
        </w:p>
        <w:p>
          <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="10"/></w:numPr></w:pPr>
          <w:r><w:t>Langkah pertama</w:t></w:r>
        </w:p>
        <w:p>
          <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="20"/></w:numPr></w:pPr>
          <w:r><w:t>Poin peluru</w:t></w:r>
        </w:p>
        <w:p>
          <w:r>
            <mc:AlternateContent>
              <mc:Choice><w:drawing><a:blip r:embed="rIdImg1"/></w:drawing></mc:Choice>
              <mc:Fallback><w:drawing><a:blip r:embed="rIdImg1"/></w:drawing></mc:Fallback>
            </mc:AlternateContent>
          </w:r>
        </w:p>
        <w:tbl>
          <w:tr>
            <w:tc><w:p><w:r><w:t>Kolom A</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>Kolom B</w:t></w:r></w:p></w:tc>
          </w:tr>
          <w:tr>
            <w:tc><w:p><w:r><w:t>Nilai 1</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>Nilai 2</w:t></w:r></w:p></w:tc>
          </w:tr>
        </w:tbl>
      </w:body>
    </w:document>`
  );
  const bytes = await zip.generateAsync({ type: 'arraybuffer' });
  return new File([bytes], 'Laporan_Audit.docx');
}

async function makeSyntheticGoogleDocsOdt(): Promise<File> {
  const zip = new JSZip();
  zip.file(
    'styles.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
      xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
      xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
      xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0">
      <office:styles>
        <style:style style:name="Heading_20_1" style:family="paragraph" style:default-outline-level="1"/>
        <style:style style:name="Heading_20_2" style:family="paragraph" style:default-outline-level="2"/>
      </office:styles>
    </office:document-styles>`
  );
  zip.file(
    'content.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
      xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
      xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
      xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
      xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"
      xmlns:xlink="http://www.w3.org/1999/xlink"
      xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0">
      <office:automatic-styles>
        <style:style style:name="P6" style:family="paragraph" style:parent-style-name="Heading_20_1"/>
        <style:style style:name="P7" style:family="paragraph" style:parent-style-name="Heading_20_2"/>
        <style:style style:name="T2" style:family="text"><style:text-properties fo:font-weight="bold" fo:color="#1f1f1f"/></style:style>
        <style:style style:name="T3" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>
        <style:style style:name="T5" style:family="text"><style:text-properties style:text-position="super 58%" fo:color="#444746"/></style:style>
        <text:list-style style:name="L1">
          <text:list-level-style-number text:level="1" style:num-format="1"/>
        </text:list-style>
      </office:automatic-styles>
      <office:body>
        <office:text>
          <text:p text:style-name="P6">Judul Utama Google Docs ODT</text:p>
          <text:p text:style-name="P7">Sub Judul Kedua</text:p>
          <text:p>Paragraf <text:span text:style-name="T2">tebal</text:span> dan <text:span text:style-name="T3">miring</text:span><text:span text:style-name="T5">2</text:span> dengan <text:a xlink:href="https://docs.vz.gay">Tautan Resmi</text:a> dan <text:a xlink:href="javascript:evil()">Tautan Diblokir</text:a>.</text:p>
          <text:p><draw:frame draw:name="Diagram Konsep"><draw:image xlink:href="Pictures/diagram.png"/></draw:frame></text:p>
          <text:list text:style-name="L1">
            <text:list-item><text:p>Item bernomor satu</text:p></text:list-item>
            <text:list-item><text:p>Item bernomor dua</text:p></text:list-item>
          </text:list>
          <table:table>
            <table:table-header-rows>
              <table:table-row>
                <table:table-cell><text:p>Indikator</text:p></table:table-cell>
                <table:table-cell><text:p>Capaian</text:p></table:table-cell>
              </table:table-row>
            </table:table-header-rows>
            <table:table-row>
              <table:table-cell><text:p>IKG</text:p></table:table-cell>
              <table:table-cell><text:p>0,402</text:p></table:table-cell>
            </table:table-row>
          </table:table>
        </office:text>
      </office:body>
    </office:document-content>`
  );
  zip.file('Pictures/diagram.png', TINY_PNG_BYTES);
  const bytes = await zip.generateAsync({ type: 'arraybuffer' });
  return new File([bytes], 'GoogleDocs_Export.odt');
}

describe('VZ Desk Full-Fidelity Office & OpenDocument Converters', () => {
  it('converts DOCX with styles.xml inheritance, numbering, hyperlinks, single-deduped image, table, footnotes, and suppresses neutral ink', async () => {
    const file = await makeSyntheticDocx();
    const res = await convertOfficeOrLibreFileToVzDesk(file, {
      mode: 'offline',
      uploadMediaToWorkspace: false,
    });
    assert.equal(res.ok, true);
    assert.equal(res.targetType, 'docs');
    const md = res.payload.docContent || '';

    assert.match(md, /^# Bab Utama Penelitian$/m);
    assert.match(md, /^## Sub Bab Metodologi$/m);
    assert.match(md, /\*\*tebal\*\*/);
    assert.match(md, /\*miring\*/);
    assert.match(md, /<sup>1<\/sup>/);
    assert.match(md, /\[Kunjungi VZ\]\(https:\/\/desk\.vz\.gay\/docs\)/);
    assert.doesNotMatch(md, /javascript:/i);
    assert.doesNotMatch(md, /#1f1f1f/i);
    assert.doesNotMatch(md, /#444746/i);
    assert.match(md, /^1\. Langkah pertama$/m);
    assert.match(md, /^- Poin peluru$/m);
    // mc:Fallback stripped -> exactly 1 image, not 2
    assert.equal((md.match(/!\[[^\]]*\]\(data:image\/png;base64,/g) || []).length, 1);
    assert.match(md, /\| Kolom A \| Kolom B \|/);
    assert.match(md, /Catatan sumber resmi VZ\./);
  });

  it('converts Google Docs ODT where headings use <text:p> inheriting Heading_20_1/2, plus Pictures/*, tables, ordered lists, links & spans', async () => {
    const file = await makeSyntheticGoogleDocsOdt();
    const res = await convertOfficeOrLibreFileToVzDesk(file, {
      mode: 'offline',
      uploadMediaToWorkspace: false,
    });
    assert.equal(res.ok, true);
    const md = res.payload.docContent || '';

    assert.match(md, /^# Judul Utama Google Docs ODT$/m);
    assert.match(md, /^## Sub Judul Kedua$/m);
    assert.match(md, /\*\*tebal\*\*/);
    assert.match(md, /\*miring\*/);
    assert.match(md, /<sup>2<\/sup>/);
    assert.match(md, /\[Tautan Resmi\]\(https:\/\/docs\.vz\.gay\/?\)/);
    assert.doesNotMatch(md, /javascript:/i);
    assert.doesNotMatch(md, /#1f1f1f/i);
    assert.match(md, /!\[Diagram Konsep\]\(data:image\/png;base64,/);
    assert.match(md, /^1\. Item bernomor satu$/m);
    assert.match(md, /\| Indikator \| Capaian \|/);
    assert.match(md, /\| IKG \| 0,402 \|/);
  });

  it('parses HTML, RTF, XLSX, ODS, PPTX, ODP, SVG, and ODG with full structure (no dummy placeholders)', () => {
    const htmlMd = parseHtmlDocToMarkdown(
      '<h1>Judul</h1><p>Halo <strong>dunia</strong> <a href="https://vz.gay">VZ</a> <a href="javascript:x()">bad</a></p><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>',
      'HTML'
    );
    assert.match(htmlMd, /^# Judul/m);
    assert.match(htmlMd, /\*\*dunia\*\*/);
    assert.match(htmlMd, /\[VZ\]\(https:\/\/vz\.gay\/?\)/);
    assert.doesNotMatch(htmlMd, /javascript:/i);
    assert.match(htmlMd, /\| A \| B \|/);

    const rtfMd = parseRtfToMarkdown(
      '{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}{\\*\\generator LibreOffice}Halo {\\b dunia} \\u233?\\par Baris kedua}',
      'RTF'
    );
    assert.match(rtfMd, /\*\*dunia\*\*/);
    assert.doesNotMatch(rtfMd, /Arial|LibreOffice/);
    assert.match(rtfMd, /Baris kedua/);

    const xlsx = parseXlsxXmlToSheetData(
      '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>Total</t></is></c></row><row r="2"><c r="A2"><v>42</v></c><c r="B2"><f>A2*2</f><v>84</v></c></row></sheetData></worksheet>',
      '<sst><si><t>Item</t></si></sst>'
    );
    assert.equal(xlsx.cells.A1, 'Item');
    assert.equal(xlsx.cells.B1, 'Total');
    assert.equal(xlsx.cells.B2, '=A2*2');

    const ods = parseOdsXmlToSheetData(
      '<table:table><table:table-row><table:table-cell office:value-type="string"><text:p>Nama</text:p></table:table-cell><table:table-cell office:value-type="float" office:value="100" table:formula="of:=SUM([.A1:.A2])"><text:p>100</text:p></table:table-cell><table:table-cell table:number-columns-repeated="50"/></table:table-row></table:table>'
    );
    assert.equal(ods.cells.A1, 'Nama');
    assert.equal(ods.cells.B1, '=SUM(A1:A2)');
    assert.equal(Object.keys(ods.cells).length, 2);

    const pptxSlide = parsePptxSlideXmlToMarkdown(
      '<p:sld><p:cSld><p:spTree><p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Slide Judul</a:t></a:r></a:p></p:txBody></p:sp><p:pic><p:blipFill><a:blip r:embed="rId2"/></p:blipFill></p:pic></p:spTree></p:cSld></p:sld>',
      1,
      { rId2: 'data:image/png;base64,AAA' }
    );
    assert.match(pptxSlide, /^# Slide Judul/m);
    assert.match(pptxSlide, /!\[\]\(data:image\/png;base64,AAA\)/);

    const odpMd = parseOdpXmlToSlidesMarkdown(
      '<office:presentation><draw:page draw:name="Halaman 1"><draw:frame presentation:class="title"><draw:text-box><text:p>Presentasi ODP</text:p></draw:text-box></draw:frame><draw:frame><draw:image xlink:href="Pictures/slide1.png"/></draw:frame></draw:page></office:presentation>',
      'Deck ODP',
      { 'Pictures/slide1.png': 'data:image/png;base64,BBB' }
    );
    assert.match(odpMd, /^# Presentasi ODP/m);
    assert.match(odpMd, /!\[\]\(data:image\/png;base64,BBB\)/);

    const svgDraw = parseSvgToDrawData(
      '<svg viewBox="0 0 200 100"><rect x="10" y="10" width="80" height="40" fill="#2563eb"/><circle cx="150" cy="50" r="20" fill="#10b981"/><text x="20" y="30">Diagram</text></svg>',
      'Vektor SVG'
    );
    assert.equal(svgDraw.shapes.length, 3);
    assert.equal(svgDraw.shapes[0].kind, 'rect');
    assert.equal(svgDraw.shapes[1].kind, 'ellipse');
    assert.equal(svgDraw.shapes[2].kind, 'text');

    const odgDraw = parseOdgToDrawData(
      '<office:drawing><draw:page><draw:rect svg:x="2cm" svg:y="3cm" svg:width="6cm" svg:height="4cm"><text:p>Kotak ODG</text:p></draw:rect><draw:ellipse svg:x="10cm" svg:y="3cm" svg:width="4cm" svg:height="4cm"/></draw:page></office:drawing>',
      'Skema'
    );
    assert.equal(odgDraw.shapes.length, 2);
    assert.equal(odgDraw.shapes[0].text, 'Kotak ODG');
    assert.equal(odgDraw.shapes[1].kind, 'ellipse');
  });

  it('routes Offline vs Online VZ Convert accurately including binary OLE2 .doc, PDF, EPUB, and oversized files', () => {
    assert.equal(isBinaryOle2Header(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])), true);
    assert.equal(isBinaryOle2Header(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0])), false);

    assert.equal(resolveConversionRoute('file.docx', 500_000, 'offline').route, 'local_native');
    assert.equal(resolveConversionRoute('file.odt', 500_000, 'online').route, 'local_native');
    assert.equal(resolveConversionRoute('huge.odt', 12 * 1024 * 1024, 'online').route, 'vz_convert_online');

    // PDF, binary .doc, .xls, .ppt, .epub require online mode when user is in offline mode
    assert.equal(resolveConversionRoute('scan.pdf', 1_000_000, 'offline').route, 'needs_online_mode');
    const pdfOnline = resolveConversionRoute('scan.pdf', 1_000_000, 'online');
    assert.equal(pdfOnline.route, 'vz_convert_online');
    assert.equal(pdfOnline.onlineTarget?.targetFormat, 'docx');
    assert.equal(pdfOnline.onlineTarget?.supportsOcr, true);

    assert.equal(resolveConversionRoute('legacy.doc', 100_000, 'offline', true).route, 'needs_online_mode');
    assert.equal(resolveConversionRoute('html_saved.doc', 100_000, 'offline', false).route, 'local_native');
    assert.equal(resolveConversionRoute('legacy.doc', 100_000, 'online', true).route, 'vz_convert_online');

    assert.equal(resolveOnlineConvertTarget('xls')?.targetFormat, 'xlsx');
    assert.equal(resolveOnlineConvertTarget('ppt')?.targetFormat, 'pptx');
    assert.equal(resolveOnlineConvertTarget('cdr')?.targetFormat, 'svg');
    assert.equal(resolveOnlineConvertTarget('epub')?.targetFormat, 'docx');
  });

  it('matches full Google Docs Materi Gender 1 DOCX and ODT fidelity when sample fixtures exist', async () => {
    const docxPath = '/tmp/gdocs_sample.docx';
    const odtPath = '/tmp/gdocs_sample.odt';
    if (!fs.existsSync(docxPath) || !fs.existsSync(odtPath)) return;

    const docxRes = await convertOfficeOrLibreFileToVzDesk(
      new File([fs.readFileSync(docxPath)], 'Materi Gender 1 SIG PMII.docx'),
      { mode: 'offline', uploadMediaToWorkspace: false }
    );
    const odtRes = await convertOfficeOrLibreFileToVzDesk(
      new File([fs.readFileSync(odtPath)], 'Materi Gender 1 SIG PMII.odt'),
      { mode: 'offline', uploadMediaToWorkspace: false }
    );

    assert.equal(docxRes.ok, true);
    assert.equal(odtRes.ok, true);
    assert.equal(docxRes.conversionStats?.headings, 22);
    assert.equal(odtRes.conversionStats?.headings, 22);
    assert.equal(docxRes.conversionStats?.tables, 7);
    assert.equal(odtRes.conversionStats?.tables, 7);
    assert.equal(docxRes.conversionStats?.images, 4);
    assert.equal(odtRes.conversionStats?.images, 4);
    assert.equal(docxRes.conversionStats?.links, 184);
    assert.equal(odtRes.conversionStats?.links, 184);
    assert.doesNotMatch(docxRes.payload.docContent || '', /#1f1f1f|#444746/i);
    assert.doesNotMatch(odtRes.payload.docContent || '', /#1f1f1f|#444746/i);
  });
});
