import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateSheet,
  parseCsvToSheet,
  sheetToCsv,
  sheetToExcelXml,
} from './sheetEngine';
import {
  computeDocumentStats,
  exportCleanMarkdown,
  markdownToWordHtml,
  parseInlineTokens,
  parseMarkdownBlocks,
  sanitizeHref,
  splitSlides,
} from './markdownEngine';
import {
  checkWordSpelling,
  importCustomHunspellAffDic,
  scanDocumentSpellCheck,
  suggestWordSpelling,
  SUPPORTED_SPELLCHECK_LANGUAGES,
  transformTextCase,
} from './hunspellEngine';
import { parseWordDocxXmlToMarkdown } from './officeConverter';
import { normalizePdfUnicodeText, resolveEffectiveMarginMm } from './pdfPrintEngine';
import {
  ANF_EXTENSION,
  bytesToBase64,
  decryptFromVzVault,
  decryptMnemonicWithPin,
  decryptUniversalVault,
  encryptBytesToAnf,
  encryptMnemonicWithPin,
  encryptMultipleToDoubleZipAnf,
  encryptToVzVault,
  extractAndDecryptZipArchive,
  generateMnemonic,
  inspectEncryptedBytes,
  LEGACY_CVP_POLYGLOT_MARKER,
  sanitizeRestoredFilename,
  serializeDeskDocumentForAnf,
  toAnfFilename,
} from './vaultCrypto';
import type { DeskDocument } from '../types/desk';

test('sheetEngine evaluates SUM, AVG, MIN, MAX, COUNT and arithmetic formulas accurately', () => {
  const sheet = {
    columns: 4,
    rows: 6,
    cells: {
      A1: 'Item',
      B1: 'Qty',
      C1: 'Price',
      D1: 'Total',
      A2: 'Workers',
      B2: '2',
      C2: '5',
      D2: '=B2*C2',
      A3: 'R2',
      B3: '4',
      C3: '15',
      D3: '=B3*C3',
      A4: 'Sum',
      D4: '=SUM(D2:D3)',
      A5: 'Avg',
      D5: '=AVG(D2:D3)',
      A6: 'Count',
      D6: '=COUNT(D2:D3)',
    },
  };

  const ev = evaluateSheet(sheet);
  assert.equal(ev['D2'].numeric, 10);
  assert.equal(ev['D3'].numeric, 60);
  assert.equal(ev['D4'].numeric, 70);
  assert.equal(ev['D5'].numeric, 35);
  assert.equal(ev['D6'].numeric, 2);
});

test('sheetEngine catches circular references and division by zero safely', () => {
  const sheet = {
    columns: 3,
    rows: 3,
    cells: {
      A1: '=B1+1',
      B1: '=A1+1',
      C1: '=10/0',
    },
  };
  const ev = evaluateSheet(sheet);
  assert.equal(ev['A1'].error, '#CYCLE!');
  assert.equal(ev['B1'].error, '#CYCLE!');
  assert.equal(ev['C1'].error, '#DIV/0!');
});

test('sheetEngine CSV round-trip and Excel XML export preserve values', () => {
  const csv = 'Service,Region,Cost\n"Cloudflare, D1",Global,0\nR2 Storage,APAC,15';
  const parsed = parseCsvToSheet(csv);
  assert.equal(parsed.cells['A2'], 'Cloudflare, D1');
  assert.equal(parsed.cells['C3'], '15');

  const reExported = sheetToCsv(parsed);
  assert.ok(reExported.includes('"Cloudflare, D1"'));

  const xml = sheetToExcelXml('Budget', parsed);
  assert.ok(xml.includes('<Worksheet ss:Name="Budget">'));
  assert.ok(xml.includes('<Data ss:Type="Number">15</Data>'));
});

test('markdownEngine parses headings, lists, tables, code blocks and strips unsafe URLs', () => {
  const md = [
    '# VZ Desk Spec',
    '',
    'Visit [VZ Portal](https://vz.gay) and [Bad](javascript:alert(1)).',
    '',
    '| Engine | Role |',
    '| --- | --- |',
    '| D1 | SQLite |',
    '',
    '- Fast',
    '- Edge',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'table');
  assert.equal(blocks[3].type, 'ul');

  assert.equal(sanitizeHref('https://desk.vz.gay'), 'https://desk.vz.gay/');
  assert.equal(sanitizeHref('javascript:alert(1)'), null);

  const inline = parseInlineTokens('Check [Safe](https://vz.gay) and [Unsafe](javascript:void(0))');
  const linkTokens = inline.filter((t) => t.type === 'link');
  assert.equal(linkTokens.length, 1);

  const stats = computeDocumentStats(md);
  assert.ok(stats.words > 10);

  const wordHtml = markdownToWordHtml('VZ Spec', md);
  assert.ok(wordHtml.includes('<h1>VZ Desk Spec</h1>'));
  assert.ok(!wordHtml.includes('javascript:'));
});

test('markdownEngine splits presentation decks by --- delimiter', () => {
  const deck = '# Slide One\nIntro\n---\n# Slide Two\n- Point A\n---\n## Closing';
  const slides = splitSlides(deck);
  assert.equal(slides.length, 3);
  assert.equal(slides[0].title, 'Slide One');
  assert.equal(slides[1].title, 'Slide Two');
  assert.equal(slides[2].title, 'Closing');
});

test('vaultCrypto encrypts and decrypts AES-256-GCM .enc bundles and rejects wrong passphrase', async () => {
  const secretDoc = '# Confidential VZ Desk Draft\nCloudflare + Auth0';
  const encrypted = await encryptToVzVault(secretDoc, 'vz-secret-2026', {
    title: 'Draft',
    docType: 'docs',
  });
  assert.ok(encrypted.includes('vz-desk-enc-v1'));
  assert.ok(!encrypted.includes('Confidential VZ Desk Draft'));

  const decrypted = await decryptFromVzVault(encrypted, 'vz-secret-2026');
  assert.equal(decrypted.plaintext, secretDoc);
  assert.equal(decrypted.meta.title, 'Draft');

  await assert.rejects(
    () => decryptFromVzVault(encrypted, 'wrong-password'),
    /Incorrect passphrase/
  );
});

test('vaultCrypto toAnfFilename & sanitizeRestoredFilename enforce clean .anf extension and strip path traversal', () => {
  assert.equal(toAnfFilename('Laporan Keuangan Q4.zip'), 'laporan-keuangan-q4.anf');
  assert.equal(toAnfFilename('archive.cvp'), 'archive.anf');
  assert.equal(toAnfFilename('notes.enc'), 'notes.anf');
  assert.equal(toAnfFilename('Deck Presentasi 2026'), 'deck-presentasi-2026.anf');
  assert.ok(toAnfFilename('test.pdf').endsWith(ANF_EXTENSION));
  assert.equal(sanitizeRestoredFilename('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeRestoredFilename('folder\\sub\\secret<1>.pdf'), 'secret1.pdf');
});

test('vaultCrypto encrypts and decrypts Standard & Polyglot .anf containers and rejects wrong key', async () => {
  const payload = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0xde, 0xad, 0xbe, 0xef]);
  const pass = 'alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima';

  const std = await encryptBytesToAnf(payload, pass, {
    fileName: 'contract.pdf',
    mimeType: 'application/pdf',
    mode: 'standard',
  });
  assert.equal(std.outputFileName, 'contract.anf');
  assert.equal(inspectEncryptedBytes(std.bytes)?.kind, 'vz-anf-standard');

  const stdOut = await decryptUniversalVault(std.bytes, pass);
  assert.equal(stdOut.sourceFormat, 'vz-anf-standard');
  assert.equal(stdOut.fileName, 'contract.pdf');
  assert.deepEqual(Array.from(stdOut.bytes), Array.from(payload));

  const poly = await encryptBytesToAnf(payload, pass, {
    fileName: 'contract.pdf',
    mimeType: 'application/pdf',
    mode: 'polyglot',
  });
  assert.equal(poly.outputFileName, 'contract.anf');
  assert.equal(inspectEncryptedBytes(poly.bytes)?.kind, 'vz-anf-polyglot');
  // Polyglot PDF decoy starts with %PDF-1.7
  assert.equal(new TextDecoder().decode(poly.bytes.subarray(0, 8)), '%PDF-1.7');

  const polyOut = await decryptUniversalVault(poly.bytes, pass);
  assert.equal(polyOut.sourceFormat, 'vz-anf-polyglot');
  assert.deepEqual(Array.from(polyOut.bytes), Array.from(payload));

  await assert.rejects(() => decryptUniversalVault(poly.bytes, 'wrong-key-value'));
});

test('vaultCrypto round-trips structured 17-app VZ Desk documents via .anf', async () => {
  const sampleSheetDoc: DeskDocument = {
    id: 'doc-sheet-1',
    type: 'sheets',
    title: 'Anggaran Infrastruktur 2026',
    folder: 'Keuangan',
    ownerName: 'Nabhan',
    ownerEmail: 'nabhan@example.com',
    starred: false,
    version: 3,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    sharing: {
      visibility: 'private',
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken: 'test-token',
      unlistedCanEdit: false,
    },
    sheetData: {
      columns: 3,
      rows: 3,
      cells: { A1: 'Item', B1: 'Cost', A2: 'Workers', B2: '5', B3: '=B2*12' },
    },
  };

  const serialized = serializeDeskDocumentForAnf(sampleSheetDoc);
  const encrypted = await encryptBytesToAnf(serialized.bytes, 'vz-desk-key-2026', {
    fileName: serialized.fileName,
    mimeType: serialized.mimeType,
    mode: 'polyglot',
    vzDocType: serialized.vzDocType,
    vzDocTitle: serialized.vzDocTitle,
  });

  assert.equal(encrypted.outputFileName, 'anggaran-infrastruktur-2026.anf');
  const decrypted = await decryptUniversalVault(encrypted.bytes, 'vz-desk-key-2026');
  assert.equal(decrypted.restoredDeskDoc?.type, 'sheets');
  assert.equal(decrypted.restoredDeskDoc?.title, 'Anggaran Infrastruktur 2026');
  assert.equal(decrypted.restoredDeskDoc?.patch.sheetData?.cells['B3'], '=B2*12');
});

test('vaultCrypto Double-Encrypt ZIP Archive always outputs .anf and extracts/decrypts all inner entries', async () => {
  const pass = 'vz-double-zip-master-key';
  const docBytes = new TextEncoder().encode('Halo VZ Desk Archive');
  const binBytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

  const archive = await encryptMultipleToDoubleZipAnf(
    [
      { bytes: docBytes, fileName: 'catatan.md', mimeType: 'text/markdown' },
      { bytes: binBytes, fileName: 'lampiran.zip', mimeType: 'application/zip' },
    ],
    pass,
    { archiveName: 'paket-backup.zip', mode: 'standard' }
  );

  assert.equal(archive.outputFileName, 'paket-backup.anf');
  assert.equal(archive.innerFiles.length, 2);
  assert.ok(archive.innerFiles.every((name) => name.endsWith('.anf')));

  const outer = await decryptUniversalVault(archive.bytes, pass);
  assert.equal(outer.isDoubleArchive, true);
  assert.equal(outer.innerCount, 2);

  const innerDecrypted = await extractAndDecryptZipArchive(outer.bytes, pass);
  assert.equal(innerDecrypted.length, 2);
  const byName = new Map(innerDecrypted.map((i) => [i.fileName, i]));
  assert.equal(new TextDecoder().decode(byName.get('catatan.md')?.bytes), 'Halo VZ Desk Archive');
  assert.deepEqual(Array.from(byName.get('lampiran.zip')?.bytes ?? []), Array.from(binBytes));
});

test('vaultCrypto decryptUniversalVault transparently reads legacy .enc, legacy .cvp Standard, and legacy .cvp Polyglot', async () => {
  const pass = 'legacy-compat-pass';

  // 1. Legacy VZ .enc v1
  const encStr = await encryptToVzVault('# Legacy Note', pass, {
    title: 'Catatan Lama',
    docType: 'docs',
  });
  const encResult = await decryptUniversalVault(new TextEncoder().encode(encStr), pass);
  assert.equal(encResult.sourceFormat, 'legacy-enc-v1');
  assert.equal(encResult.restoredDeskDoc?.type, 'docs');
  assert.equal(encResult.restoredDeskDoc?.patch.docContent, '# Legacy Note');

  // 2. Legacy CipherVault Pro .cvp Standard (100k PBKDF2-SHA256)
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pass),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const aesKey = await globalThis.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const rawPlain = new TextEncoder().encode('CipherVault Pro v3 secret payload');
  const cipherBuf = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, rawPlain);
  const cipherBytes = new Uint8Array(cipherBuf);

  const legacyCvpStd = JSON.stringify({
    v: 3,
    mode: 'standard',
    fileName: 'legacy-report.txt',
    fileType: 'text/plain',
    iv: bytesToBase64(iv),
    salt: bytesToBase64(salt),
    content: bytesToBase64(cipherBytes),
  });
  const cvpStdRes = await decryptUniversalVault(new TextEncoder().encode(legacyCvpStd), pass);
  assert.equal(cvpStdRes.sourceFormat, 'legacy-cvp-standard');
  assert.equal(cvpStdRes.fileName, 'legacy-report.txt');
  assert.equal(new TextDecoder().decode(cvpStdRes.bytes), 'CipherVault Pro v3 secret payload');

  // 3. Legacy CipherVault Pro .cvp Polyglot (10-byte ZIP header + ciphertext + ---CV_PRO_v3_SIG--- + JSON)
  const zipHeader = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00]);
  const marker = new TextEncoder().encode(LEGACY_CVP_POLYGLOT_MARKER);
  const trailer = new TextEncoder().encode(
    JSON.stringify({
      v: 3,
      mode: 'polyglot',
      iv: bytesToBase64(iv),
      salt: bytesToBase64(salt),
      fileName: 'stealth-legacy.bin',
      fileType: 'application/octet-stream',
    })
  );
  const polyBytes = new Uint8Array(
    zipHeader.length + cipherBytes.length + marker.length + trailer.length
  );
  polyBytes.set(zipHeader, 0);
  polyBytes.set(cipherBytes, zipHeader.length);
  polyBytes.set(marker, zipHeader.length + cipherBytes.length);
  polyBytes.set(trailer, zipHeader.length + cipherBytes.length + marker.length);

  const cvpPolyRes = await decryptUniversalVault(polyBytes, pass);
  assert.equal(cvpPolyRes.sourceFormat, 'legacy-cvp-polyglot');
  assert.equal(cvpPolyRes.fileName, 'stealth-legacy.bin');
  assert.equal(new TextDecoder().decode(cvpPolyRes.bytes), 'CipherVault Pro v3 secret payload');
});

test('vaultCrypto PIN-encrypted 12-word mnemonic vault round-trips and rejects wrong PIN', async () => {
  const words = generateMnemonic(12);
  assert.equal(words.length, 12);

  const record = await encryptMnemonicWithPin(words, '246810');
  assert.equal(record.format, 'vz-anf-pin-vault-v1');
  assert.ok(!JSON.stringify(record).includes(words[0]));

  const restored = await decryptMnemonicWithPin(record, '246810');
  assert.deepEqual(restored, words);

  await assert.rejects(() => decryptMnemonicWithPin(record, '000000'));
});

test('Hunspell 12-language engine (.aff + .dic via nspell) validates Indonesian, Javanese, Sundanese, English, and custom .dic/.aff rules', () => {
  assert.equal(SUPPORTED_SPELLCHECK_LANGUAGES.length, 12);

  // Indonesian base words & Hunspell affix rules
  assert.equal(checkWordSpelling('dokumen', 'id'), true);
  assert.equal(checkWordSpelling('peminjaman', 'id'), true);
  assert.equal(checkWordSpelling('pramuka', 'id'), true);
  assert.equal(checkWordSpelling('tytt', 'id'), false);

  const idSuggestions = suggestWordSpelling('dokumn', 'id', 5);
  assert.ok(idSuggestions.includes('dokumen'));

  // Javanese & Sundanese dictionaries
  assert.equal(checkWordSpelling('panjenengan', 'jv'), true);
  assert.equal(checkWordSpelling('sugeng', 'jv'), true);
  assert.equal(checkWordSpelling('wilujeng', 'su'), true);
  assert.equal(checkWordSpelling('haturnuhun', 'su'), true);

  // Document scanner skips URLs, emails, and numbers while flagging real typos
  const issues = scanDocumentSpellCheck(
    'Surat Peminjaman Tempat Aula Saintek www.pramuka.com pramuka@uinsgd.ac.id tytt',
    'id'
  );
  assert.ok(issues.some((i) => i.word === 'tytt'));
  assert.ok(!issues.some((i) => i.word.includes('uinsgd')));

  // Custom LibreOffice / wooorm .dic + .aff import
  importCustomHunspellAffDic(
    'id',
    'SET UTF-8\nSFX K Y 1\nSFX K 0 kan .\n',
    '2\nsaintek/K\ncibiru\n',
    'custom-uin.dic'
  );
  assert.equal(checkWordSpelling('saintekkan', 'id'), true);
  assert.equal(checkWordSpelling('cibiru', 'id'), true);
});

test('transformTextCase handles lowercase, UPPERCASE, Title Case, tOGGLE cASE, and Sentence case', () => {
  assert.equal(transformTextCase('gerakan pramuka indonesia', 'upper'), 'GERAKAN PRAMUKA INDONESIA');
  assert.equal(transformTextCase('GERAKAN PRAMUKA INDONESIA', 'lower'), 'gerakan pramuka indonesia');
  assert.equal(transformTextCase('gerakan pramuka indonesia', 'title'), 'Gerakan Pramuka Indonesia');
  assert.equal(transformTextCase('AbC', 'toggle'), 'aBc');
  assert.equal(transformTextCase('halo dunia. ini kalimat kedua.', 'sentence'), 'Halo dunia. Ini kalimat kedua.');
});

test('parseWordDocxXmlToMarkdown preserves alignment, inline colors, highlights, bold/underline, and tables from complex .docx XML', () => {
  const sampleDocxXml = `
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:body>
        <w:p>
          <w:pPr><w:jc w:val="center"/></w:pPr>
          <w:r>
            <w:rPr><w:b/><w:color w:val="1D4ED8"/></w:rPr>
            <w:t>GERAKAN PRAMUKA INDONESIA</w:t>
          </w:r>
        </w:p>
        <w:p>
          <w:r>
            <w:rPr><w:highlight w:val="yellow"/><w:u w:val="single"/></w:rPr>
            <w:t>GUGUS DEPAN KOTA BANDUNG 23.001 – 23.002</w:t>
          </w:r>
        </w:p>
        <w:tbl>
          <w:tr>
            <w:tc><w:p><w:r><w:t>Agenda</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>Aula Saintek</w:t></w:r></w:p></w:tc>
          </w:tr>
        </w:tbl>
      </w:body>
    </w:document>
  `;
  const md = parseWordDocxXmlToMarkdown(sampleDocxXml, 'Surat Peminjaman');
  assert.ok(md.includes('text-align:center'));
  assert.ok(md.toLowerCase().includes('#1d4ed8'));
  assert.ok(md.includes('<mark'));
  assert.ok(md.includes('23.001 – 23.002'));
  assert.ok(md.includes('Aula Saintek'));
});

test('normalizePdfUnicodeText prevents en-dash garbling in PDF export and resolveEffectiveMarginMm supports custom margins', () => {
  const normalized = normalizePdfUnicodeText('GUGUS DEPAN KOTA BANDUNG 23.001 – 23.002 “Pelantikan”');
  assert.equal(normalized, 'GUGUS DEPAN KOTA BANDUNG 23.001 - 23.002 "Pelantikan"');
  assert.ok(!normalized.includes('–'));

  const mockDoc = {
    docSettings: {
      pageLayout: {
        customMarginsMm: {
          top: 25,
          bottom: 20,
          left: 30,
          right: 15,
          unit: 'mm',
        },
      },
    },
  } as unknown as DeskDocument;
  const customMm = resolveEffectiveMarginMm(mockDoc, 'custom');
  assert.equal(customMm, 22.5);
});

test('parseInlineTokens parses per-selection fontFamily & highlight and exportCleanMarkdown outputs clean portable Markdown', () => {
  const richLine =
    'Normal <span data-vz-font="Amiri" style="font-family:Amiri">Teks Amiri</span> dan <mark style="background-color:#fde047">sorotan kuning</mark>';
  const tokens = parseInlineTokens(richLine);
  const fontTok = tokens.find((t) => t.type === 'fontFamily');
  const markTok = tokens.find((t) => t.type === 'highlight');
  assert.equal(fontTok?.type === 'fontFamily' ? fontTok.font : undefined, 'Amiri');
  assert.equal(markTok?.type === 'highlight' ? markTok.color : undefined, '#fde047');

  const dirtyMd = `<p style="text-align:center">${richLine}</p>\n\n![Logo](https://docs.vz.gay/logo.png#vzimg=width%3D320%26mode%3Dskew%26link%3Dhttps%253A%252F%252Fdesk.vz.gay)`;
  const cleanMd = exportCleanMarkdown(dirtyMd);
  assert.ok(!cleanMd.includes('<span'));
  assert.ok(!cleanMd.includes('#vzimg='));
  assert.ok(cleanMd.includes('![Logo](https://docs.vz.gay/logo.png)'));
});


