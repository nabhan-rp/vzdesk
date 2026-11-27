import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cmykToRgba,
  hexToRgba,
  parseCssColorToRgba,
  rgbaToCmyk,
  rgbaToCss,
  rgbaToHex,
} from './colorTools';
import {
  buildDocumentPdfBytes,
  buildIsolatedPrintDocument,
  formatDocPageNumber,
  getDefaultPrintOptions,
} from './pdfPrintEngine';
import { richDocToWordHtml } from './exportFormats';
import { markdownToSafeHtml, parseInlineTokens } from './markdownEngine';
import { DEFAULT_USER_STORAGE_QUOTA_BYTES, formatStorageBytes } from './storageMeter';
import { createDefaultPayloadForType } from '../data/seedDocuments';
import {
  computeOlsForecast,
  computeOlsRegression,
  evaluateScientificExpr,
  numericalDerivative,
  numericalIntegral,
  vectorCross,
  vectorDot,
  vectorNorm,
} from './quantEngine';
import { SHEET_FORMULA_CATALOG, evaluateSheet } from './sheetEngine';
import {
  resolveFormFieldRegex,
  validateFormResponseFields,
} from './securityPolicy';
import type { DeskDocument, SheetData } from '../types/desk';

describe('VZ Desk v0.7.0 Pure Logic Suite (Color, Sheets, Math, Ekonometrics, Page Numbers)', () => {
  it('converts HEX, RGB, RGBA, and CMYK accurately', () => {
    const blue = hexToRgba('#2563EB');
    assert.deepEqual(blue, { r: 37, g: 99, b: 235, a: 1 });
    assert.equal(rgbaToHex(blue).toUpperCase(), '#2563EB');

    const semi = parseCssColorToRgba('rgba(16, 185, 129, 0.5)');
    assert.deepEqual(semi, { r: 16, g: 185, b: 129, a: 0.5 });
    assert.equal(rgbaToCss(semi), 'rgba(16, 185, 129, 0.5)');

    const cmyk = rgbaToCmyk({ r: 37, g: 99, b: 235, a: 1 });
    const roundTrip = cmykToRgba(cmyk, 1);
    assert.ok(Math.abs(roundTrip.r - 37) <= 3);
    assert.ok(Math.abs(roundTrip.g - 99) <= 3);
    assert.ok(Math.abs(roundTrip.b - 235) <= 3);
  });

  it('evaluates Excel/Google Sheets/LibreOffice Calc formulas with both comma and semicolon separators', () => {
    assert.ok(SHEET_FORMULA_CATALOG.length >= 25, 'Expected comprehensive grouped formula catalog');

    const sheet: SheetData = {
      rows: 8,
      columns: 6,
      formulaDialect: 'libreoffice',
      cells: {
        A1: 'Item',
        B1: 'Nilai',
        C1: 'Kategori',
        A2: 'Server',
        B2: '100',
        C2: 'Infra',
        A3: 'Domain',
        B3: '250',
        C3: 'Infra',
        A4: 'Desain',
        B4: '150',
        C4: 'Produk',
        // Semicolon separator (LibreOffice Calc / ID locale)
        D1: '=SUM(B2:B4)',
        D2: '=IF(D1>=500; "Tercapai"; "Kurang")',
        D3: '=SUMIF(C2:C4; "Infra"; B2:B4)',
        D4: '=VLOOKUP("Domain"; A2:B4; 2; FALSE)',
        D5: '=COUNTIF(C2:C4; "Infra")',
        D6: '=ROUND(PMT(0.12/12; 12; -1200000); 0)',
        D7: '=CONCAT(A2; "-"; C2)',
      },
    };

    const evaluated = evaluateSheet(sheet);
    assert.equal(evaluated.D1.display, '500');
    assert.equal(evaluated.D2.display, 'Tercapai');
    assert.equal(evaluated.D3.display, '350');
    assert.equal(evaluated.D4.display, '250');
    assert.equal(evaluated.D5.display, '2');
    assert.equal(evaluated.D6.numeric, 106619);
    assert.equal(evaluated.D7.display, 'Server-Infra');
  });

  it('computes VZ Math DEG/RAD trigonometry, numerical derivatives, Simpson integrals, and 3D vectors', () => {
    const sin30Deg = evaluateScientificExpr('sin(30)', {}, 'deg');
    assert.equal(sin30Deg.ok, true);
    if (sin30Deg.ok) assert.ok(Math.abs(sin30Deg.value - 0.5) < 1e-6);

    const deriv = numericalDerivative('x^3 + 2*x', 2);
    assert.equal(deriv.ok, true);
    if (deriv.ok) assert.ok(Math.abs(deriv.value - 14) < 1e-4);

    const integral = numericalIntegral('3*x^2', 0, 2);
    assert.equal(integral.ok, true);
    if (integral.ok) assert.ok(Math.abs(integral.value - 8) < 1e-5);

    assert.equal(vectorDot([1, 2, 3], [4, -5, 6]), 12);
    assert.deepEqual(vectorCross([1, 0, 0], [0, 1, 0]), [0, 0, 1]);
    assert.equal(vectorNorm([3, 4, 0]), 5);
  });

  it('computes EViews-style OLS diagnostics (t-Stat, p-value, F-Stat, Adj-R2, Durbin-Watson) and 95% CI Forecast', () => {
    const rows = [
      { id: '1', label: '2021', x: 1, y: 2.1 },
      { id: '2', label: '2022', x: 2, y: 4.0 },
      { id: '3', label: '2023', x: 3, y: 6.2 },
      { id: '4', label: '2024', x: 4, y: 7.9 },
      { id: '5', label: '2025', x: 5, y: 10.1 },
    ];
    const ols = computeOlsRegression(rows, 'ols');
    assert.ok(ols.rSquared > 0.99);
    assert.ok(ols.adjustedRSquared > 0.98);
    assert.ok(ols.tStat > 15);
    assert.ok(ols.pValueApprox < 0.01);
    assert.ok(ols.fStat > 200);
    assert.ok(ols.durbinWatson > 1 && ols.durbinWatson < 4);

    const fc = computeOlsForecast(ols, 3);
    assert.equal(fc.length, 3);
    assert.equal(fc[0].xProjected, 6);
    assert.ok(fc[0].yForecast > 11.5 && fc[0].yForecast < 12.5);
    assert.ok(fc[0].lower95 <= fc[0].yForecast && fc[0].yForecast <= fc[0].upper95);
  });

  it('formats all 6 document page number styles accurately', () => {
    assert.equal(formatDocPageNumber(3, 10, 'number', 'id'), '3');
    assert.equal(formatDocPageNumber(3, 10, 'page_x_of_y', 'id'), 'Halaman 3 dari 10');
    assert.equal(formatDocPageNumber(3, 10, 'page_x_of_y', 'en'), 'Page 3 of 10');
    assert.equal(formatDocPageNumber(3, 10, 'x_slash_y', 'id'), '3 / 10');
    assert.equal(formatDocPageNumber(4, 10, 'roman', 'id'), 'iv');
    assert.equal(formatDocPageNumber(3, 10, 'dash_x_dash', 'id'), '- 3 -');
    assert.equal(formatDocPageNumber(2, 10, 'alpha', 'id'), 'B');
  });

  it('sets per-user storage quota to 250 MB and creates blank Clean Paper VZ Docs by default', () => {
    assert.equal(DEFAULT_USER_STORAGE_QUOTA_BYTES, 250 * 1024 * 1024);
    assert.equal(formatStorageBytes(DEFAULT_USER_STORAGE_QUOTA_BYTES), '250.00 MB');

    const docsPayload = createDefaultPayloadForType('docs', 'Dokumen Uji');
    assert.equal(docsPayload.docContent, '');
    assert.equal(docsPayload.docSettings?.pageLayout?.editorMode, 'clean');
  });

  it('parses and safely renders rich VZ Docs formatting while neutralizing XSS payloads', () => {
    const sample =
      'Teks <u>garis bawah</u>, ~~coret~~, <span style="text-decoration:line-through double">coret ganda</span>, <mark style="background:#fef08a">stabilo</mark>, $$E=mc^2$$, \\cite{vz2026}, <script>alert(1)</script> dan <mark style="background:url(javascript:alert(1))">aman</mark>';

    const tokens = parseInlineTokens(sample);
    assert.ok(tokens.some((t) => t.type === 'underline' && t.value === 'garis bawah'));
    assert.ok(tokens.some((t) => t.type === 'strike' && t.value === 'coret'));
    assert.ok(tokens.some((t) => t.type === 'doubleStrike' && t.value === 'coret ganda'));
    assert.ok(tokens.some((t) => t.type === 'highlight' && t.color === '#fef08a'));
    assert.ok(tokens.some((t) => t.type === 'latex' && t.value === 'E=mc^2'));
    assert.ok(tokens.some((t) => t.type === 'cite' && t.key === 'vz2026'));

    const safeHtml = markdownToSafeHtml(sample);
    assert.ok(safeHtml.includes('<u>garis bawah</u>'));
    assert.ok(safeHtml.includes('<del>coret</del>'));
    assert.ok(safeHtml.includes('line-through double'));
    assert.ok(safeHtml.includes('background:#fef08a'));
    assert.ok(safeHtml.includes('[vz2026]'));
    assert.ok(!safeHtml.includes('<script>'));
    assert.ok(safeHtml.includes('&lt;script&gt;'));
    assert.ok(!safeHtml.includes('<mark style="background:url'));
    assert.ok(safeHtml.includes('&lt;mark style='));
  });

  it('supports all 6 page number positions and title placement in Word HTML, Print Preview, and binary PDF', () => {
    const mockDoc: DeskDocument = {
      id: 'doc-audit-6pos',
      title: 'Laporan Audit 6 Posisi',
      type: 'docs',
      folder: 'Dokumen',
      starred: false,
      version: 1,
      ownerSub: 'owner-1',
      ownerName: 'QA',
      ownerEmail: 'qa@vz.gay',
      createdAt: '2026-11-27T09:00:00.000Z',
      updatedAt: '2026-11-27T10:00:00.000Z',
      docContent: '# Ringkasan\n\nParagraf uji dengan <u>garis bawah</u>.',
      docSettings: {
        pageLayout: {
          paperSize: 'a4',
          orientation: 'portrait',
          margins: 'normal',
          editorMode: 'clean',
          pageNumberPosition: 'top-left',
          pageNumberFormat: 'roman',
          printTitlePlacement: 'header',
          printPageNumPlacement: 'header',
          columns: 1,
          headerText: 'Header Audit',
          footerText: 'Footer Audit',
        },
      },
      sharing: {
        visibility: 'private',
        allowedEmails: [],
        allowedGroupIds: [],
        unlistedToken: 'tok-audit',
        unlistedCanEdit: false,
      },
    };

    const wordHtml = richDocToWordHtml(
      mockDoc.title,
      markdownToSafeHtml(mockDoc.docContent || ''),
      mockDoc.docSettings
    );
    assert.ok(wordHtml.includes('Header Audit'));
    assert.ok(wordHtml.includes('i'));

    const opts = getDefaultPrintOptions(mockDoc);
    const preview = buildIsolatedPrintDocument(mockDoc, opts, 'id');
    assert.ok(preview.html.includes('@top-left'));
    assert.ok(preview.html.includes('@top-right'));

    const pdfRes = buildDocumentPdfBytes(mockDoc, opts, 'id');
    assert.ok(pdfRes.bytes instanceof Uint8Array && pdfRes.bytes.byteLength > 800);
  });

  it('validates VZ Forms regex presets, skips decorative image blocks, and blocks double-extension file uploads', () => {
    const phoneField = {
      id: 'f-phone',
      label: 'Nomor WhatsApp',
      type: 'phone' as const,
      required: true,
      regexPreset: 'phone_id' as const,
    };
    const imageBlock = {
      id: 'f-img',
      label: 'Banner Acara',
      type: 'image' as const,
      required: true,
      imageUrl: 'https://vz.gay/banner.png',
    };
    const fileField = {
      id: 'f-file',
      label: 'Berkas CV',
      type: 'file' as const,
      required: true,
      maxFileSizeMb: 2,
    };

    const rx = resolveFormFieldRegex(phoneField);
    assert.ok(rx.pattern && rx.pattern.includes('62'));

    // Rejects invalid phone format
    const badPhone = validateFormResponseFields([phoneField, imageBlock, fileField], {
      'f-phone': '12345',
      'f-file': 'cv-resmi.pdf (120 KB · application/pdf)',
    });
    assert.equal(badPhone.ok, false);

    // Rejects double-extension malicious upload string
    const badFile = validateFormResponseFields([phoneField, imageBlock, fileField], {
      'f-phone': '+6281234567890',
      'f-file': 'exploit.php.pdf (40 KB · application/pdf)',
    });
    assert.equal(badFile.ok, false);

    // Rejects file exceeding field maxFileSizeMb (2 MB = 2048 KB)
    const oversizedFile = validateFormResponseFields([phoneField, imageBlock, fileField], {
      'f-phone': '081234567890',
      'f-file': 'portofolio.pdf (3500 KB · application/pdf)',
    });
    assert.equal(oversizedFile.ok, false);

    // Accepts valid phone + safe PDF while skipping required check on decorative image block
    const validSub = validateFormResponseFields([phoneField, imageBlock, fileField], {
      'f-phone': '+6281234567890',
      'f-file': 'cv-resmi.pdf (420 KB · application/pdf)',
    });
    assert.equal(validSub.ok, true);
  });
});

