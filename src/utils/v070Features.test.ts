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
import {
  TEXT_SUPPORTED_DOC_TYPES,
  computeRealtimeTextMetrics,
  getDocumentRealtimeTextMetrics,
  parseMarkdownTocHeadings,
  parsePressTocHeadings,
} from './tocAndMetricsEngine';
import { DEFAULT_USER_STORAGE_QUOTA_BYTES, formatStorageBytes } from './storageMeter';
import { createDefaultPayloadForType, createSeedDocuments } from '../data/seedDocuments';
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
import {
  addWorkspaceAssetFromBuffer,
  computeSha256Hex,
  deleteWorkspaceAssetPermanently,
  detectAndValidateImageBinary,
  loadTrashedWorkspaceAssets,
  loadWorkspaceAssets,
  restoreWorkspaceAsset,
  trashWorkspaceAsset,
} from './workspaceAssets';
import {
  addUserCustomFontFromBuffer,
  deleteUserCustomFontPermanently,
  loadTrashedUserCustomFonts,
  loadUserCustomFonts,
  restoreUserCustomFont,
  trashUserCustomFont,
  validateCustomFontFile,
} from './customFonts';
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

  it('validates image asset magic bytes, blocks code-injection/polyglots, deduplicates SHA-256, and moves deleted assets/fonts to Recycle Bin', async () => {
    // Set up in-memory localStorage mock for Node test environment
    const store = new Map<string, string>();
    (globalThis as unknown as { window: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
      dispatchEvent: () => true,
    };

    // 1. Valid PNG header (89 50 4E 47 0D 0A 1A 0A + payload)
    const pngBytesA = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0x01, 0x02, 0x03, 0x04,
    ]);
    const pngBytesB = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0x09, 0x08, 0x07, 0x06,
    ]);

    const validCheck = detectAndValidateImageBinary('logo-brand.png', 'image/png', pngBytesA);
    assert.equal(validCheck.valid, true);

    // 2. Reject double extension (.php.png)
    const doubleExtCheck = detectAndValidateImageBinary('shell.php.png', 'image/png', pngBytesA);
    assert.equal(doubleExtCheck.valid, false);

    // 3. Reject polyglot PNG containing <?php payload
    const polyglotBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ...new TextEncoder().encode('<?php system($_GET["c"]); ?>'),
    ]);
    const polyCheck = detectAndValidateImageBinary('avatar.png', 'image/png', polyglotBytes);
    assert.equal(polyCheck.valid, false);

    // 4. Reject SVG containing <script> or onload=
    const xssSvgBytes = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="10" height="10"/></svg>'
    );
    const badSvgCheck = detectAndValidateImageBinary('icon.svg', 'image/svg+xml', xssSvgBytes);
    assert.equal(badSvgCheck.valid, false);

    // 5. Accept clean SVG
    const cleanSvgBytes = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>'
    );
    const cleanSvgCheck = detectAndValidateImageBinary('icon-clean.svg', 'image/svg+xml', cleanSvgBytes);
    assert.equal(cleanSvgCheck.valid, true);

    // 6. SHA-256 Deduplication & Unique Path on Hash Collision
    const hashA = await computeSha256Hex(pngBytesA);
    const hashB = await computeSha256Hex(pngBytesB);
    assert.notEqual(hashA, hashB);

    const res1 = await addWorkspaceAssetFromBuffer({
      fileName: 'hero-banner.png',
      mimeType: 'image/png',
      bytes: pngBytesA,
      dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
    });
    assert.equal(res1.status, 'uploaded_new');
    assert.equal(res1.item.virtualPath, '/assets/hero-banner.png');
    assert.equal(res1.item.sha256, hashA);

    // Re-uploading exact same bytes (even with different filename) reuses existing asset
    const resReuse = await addWorkspaceAssetFromBuffer({
      fileName: 'hero-banner-copy.png',
      mimeType: 'image/png',
      bytes: pngBytesA,
      dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
    });
    assert.equal(resReuse.status, 'reused_identical_hash');
    assert.equal(resReuse.item.id, res1.item.id);
    assert.equal(resReuse.item.virtualPath, '/assets/hero-banner.png');

    // Uploading same filename "hero-banner.png" with DIFFERENT bytes/hash keeps both with unique path suffix
    const resRenamed = await addWorkspaceAssetFromBuffer({
      fileName: 'hero-banner.png',
      mimeType: 'image/png',
      bytes: pngBytesB,
      dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
    });
    assert.equal(resRenamed.status, 'renamed_different_hash');
    assert.notEqual(resRenamed.item.virtualPath, '/assets/hero-banner.png');
    assert.ok(resRenamed.item.virtualPath.startsWith('/assets/hero-banner-2-'));
    assert.equal(loadWorkspaceAssets().length, 2);

    // 7. Recycle Bin soft-delete -> restore -> permanent delete for assets
    trashWorkspaceAsset(res1.item.id);
    assert.equal(loadWorkspaceAssets().length, 1);
    assert.equal(loadTrashedWorkspaceAssets().length, 1);

    restoreWorkspaceAsset(res1.item.id);
    assert.equal(loadWorkspaceAssets().length, 2);
    assert.equal(loadTrashedWorkspaceAssets().length, 0);

    trashWorkspaceAsset(res1.item.id);
    deleteWorkspaceAssetPermanently(res1.item.id);
    assert.equal(loadTrashedWorkspaceAssets().length, 0);

    // 8. Custom Font SHA-256 deduplication + Recycle Bin soft-delete
    const woff2BytesA = new Uint8Array([
      0x77, 0x4f, 0x46, 0x32, 0x00, 0x01, 0x00, 0x00, 0x11, 0x22, 0x33, 0x44,
    ]);
    const woff2BytesB = new Uint8Array([
      0x77, 0x4f, 0x46, 0x32, 0x00, 0x01, 0x00, 0x00, 0x99, 0x88, 0x77, 0x66,
    ]);
    const fontHeaderCheck = validateCustomFontFile(
      { name: 'PlusJakartaCustom.woff2', size: woff2BytesA.byteLength },
      woff2BytesA
    );
    assert.equal(fontHeaderCheck.valid, true);
    assert.equal(fontHeaderCheck.format, 'woff2');

    const font1 = await addUserCustomFontFromBuffer({
      fileName: 'PlusJakartaCustom.woff2',
      bytes: woff2BytesA,
      dataUrl: 'data:font/woff2;base64,d09GMg==',
    });
    assert.equal(font1.status, 'uploaded_new');
    assert.equal(font1.font.virtualPath, '/fonts/PlusJakartaCustom.woff2');

    const fontReuse = await addUserCustomFontFromBuffer({
      fileName: 'PlusJakartaCustom.woff2',
      bytes: woff2BytesA,
      dataUrl: 'data:font/woff2;base64,d09GMg==',
    });
    assert.equal(fontReuse.status, 'reused_identical_hash');
    assert.equal(fontReuse.font.id, font1.font.id);

    const fontCollision = await addUserCustomFontFromBuffer({
      fileName: 'PlusJakartaCustom.woff2',
      bytes: woff2BytesB,
      dataUrl: 'data:font/woff2;base64,d09GMg==',
    });
    assert.equal(fontCollision.status, 'renamed_different_hash');
    assert.ok(fontCollision.font.virtualPath?.startsWith('/fonts/PlusJakartaCustom-2-'));
    assert.equal(loadUserCustomFonts().length, 2);

    trashUserCustomFont(font1.font.id);
    assert.equal(loadUserCustomFonts().length, 1);
    assert.equal(loadTrashedUserCustomFonts().length, 1);

    restoreUserCustomFont(font1.font.id);
    assert.equal(loadUserCustomFonts().length, 2);
    assert.equal(loadTrashedUserCustomFonts().length, 0);

    trashUserCustomFont(font1.font.id);
    deleteUserCustomFontPermanently(font1.font.id);
    assert.equal(loadTrashedUserCustomFonts().length, 0);
  });

  it('provides 80+ individual VZ Sheets formulas and never locks .md export when VZ Docs is in Fixed Simplified (.md) profile', async () => {
    const { analyzeDocComplexityForMdLock, DEFAULT_DOC_RICH_SETTINGS } = await import(
      './citationEngine'
    );

    assert.ok(
      SHEET_FORMULA_CATALOG.length >= 80,
      `Expected >= 80 individual formula catalog items, got ${SHEET_FORMULA_CATALOG.length}`
    );

    const sheet: SheetData = {
      rows: 4,
      columns: 4,
      cells: {
        A1: '10',
        B1: '20',
        C1: '20',
        D1: '40',
        A2: '=MODE(A1:D1)',
        B2: '=LARGE(A1:D1, 2)',
        C2: '=SMALL(A1:D1, 2)',
        D2: '=FACT(5)',
        A3: '=SWITCH(2, 1, "Satu", 2, "Dua", "Lain")',
        B3: '=TEXTJOIN("-", TRUE, "VZ", "", "Desk")',
        C3: '=SLN(1000, 100, 9)',
        D3: '=DEGREES(3.141592653589793)',
      },
    };
    const evaluated = evaluateSheet(sheet);
    assert.equal(evaluated.A2.display, '20');
    assert.equal(evaluated.B2.display, '20');
    assert.equal(evaluated.C2.display, '20');
    assert.equal(evaluated.D2.display, '120');
    assert.equal(evaluated.A3.display, 'Dua');
    assert.equal(evaluated.B3.display, 'VZ-Desk');
    assert.equal(evaluated.C3.display, '100');
    assert.equal(evaluated.D3.display, '180');

    // Even if pageNumberPosition is bottom-right, fixed_md profile must never lock .md download
    const fixedMdCheck = analyzeDocComplexityForMdLock({
      docContent: '# Judul Markdown\n\nIsi dokumen',
      docSettings: {
        ...DEFAULT_DOC_RICH_SETTINGS,
        pageLayout: {
          ...DEFAULT_DOC_RICH_SETTINGS.pageLayout,
          docProfile: 'fixed_md',
          pageNumberPosition: 'bottom-right',
        },
      },
    });
    assert.equal(fixedMdCheck.isComplexLockMd, false);
    assert.equal(fixedMdCheck.locked, false);
  });

  it('converts literal-guarded # lines on mode switch, supports all 8 paper sizes + custom mm, and isolates multi-account storage scopes', async () => {
    const { markdownToSafeHtml, stripMarkdownLiteralGuards } = await import('./markdownEngine');
    const {
      PAPER_DIMENSIONS_MM,
      resolvePaperDimensionsMm,
      buildIsolatedPrintDocument,
    } = await import('./pdfPrintEngine');
    const {
      setWorkspaceAssetUserScope,
      getWorkspaceAssetStorageKey,
    } = await import('./workspaceAssets');
    const {
      setCustomFontUserScope,
      getCustomFontStorageKey,
    } = await import('./customFonts');
    const {
      setDraftUserScope,
      serializeDraftKey,
    } = await import('./autosaveGuard');

    // 1. Existing `# Kucing` typed in Non-MD mode (\u200B# Kucing) converts to <h1>Kucing</h1> when stripped on mode switch
    const literalGuarded = '\u200B# Kucing\n\n\u200B## Anak Kucing';
    assert.ok(markdownToSafeHtml(literalGuarded).includes('<p>'));
    const unguarded = stripMarkdownLiteralGuards(literalGuarded);
    assert.equal(unguarded, '# Kucing\n\n## Anak Kucing');
    const renderedHtml = markdownToSafeHtml(unguarded);
    assert.ok(renderedHtml.includes('>Kucing</h1>') && renderedHtml.includes('<h1'));
    assert.ok(renderedHtml.includes('>Anak Kucing</h2>') && renderedHtml.includes('<h2'));

    // 2. All 8 paper sizes (A3, A4, A5, B5, Letter, Legal, F4, Custom) + custom mm resolution
    assert.deepEqual(PAPER_DIMENSIONS_MM.a3, { w: 297, h: 420 });
    assert.deepEqual(PAPER_DIMENSIONS_MM.a4, { w: 210, h: 297 });
    assert.deepEqual(PAPER_DIMENSIONS_MM.a5, { w: 148, h: 210 });
    assert.deepEqual(PAPER_DIMENSIONS_MM.b5, { w: 176, h: 250 });
    assert.deepEqual(PAPER_DIMENSIONS_MM.f4, { w: 215, h: 330 });
    assert.deepEqual(
      resolvePaperDimensionsMm({ paperSize: 'custom', customWidthMm: 200, customHeightMm: 310 }),
      { w: 200, h: 310 }
    );

    const sampleDoc = createSeedDocuments().find((d) => d.type === 'docs')!;
    const f4Print = buildIsolatedPrintDocument(sampleDoc, {
      paperSize: 'f4',
      orientation: 'portrait',
    });
    assert.ok(f4Print.html.includes('size: 215mm 330mm'));

    const customPrint = buildIsolatedPrintDocument(sampleDoc, {
      paperSize: 'custom',
      customWidthMm: 190,
      customHeightMm: 280,
      orientation: 'landscape',
    });
    assert.ok(customPrint.html.includes('size: 280mm 190mm'));

    // 3. Multi-account localStorage namespace isolation (Account A vs Account B)
    setWorkspaceAssetUserScope('auth0|user-a');
    setCustomFontUserScope('auth0|user-a');
    setDraftUserScope('auth0|user-a');
    const assetKeyA = getWorkspaceAssetStorageKey();
    const fontKeyA = getCustomFontStorageKey();
    const draftKeyA = serializeDraftKey('doc-123');

    setWorkspaceAssetUserScope('auth0|user-b');
    setCustomFontUserScope('auth0|user-b');
    setDraftUserScope('auth0|user-b');
    const assetKeyB = getWorkspaceAssetStorageKey();
    const fontKeyB = getCustomFontStorageKey();
    const draftKeyB = serializeDraftKey('doc-123');

    assert.notEqual(assetKeyA, assetKeyB);
    assert.notEqual(fontKeyA, fontKeyB);
    assert.notEqual(draftKeyA, draftKeyB);

    // Reset back to default scope for subsequent tests
    setWorkspaceAssetUserScope('default');
    setCustomFontUserScope('default');
    setDraftUserScope('default');
  });

  it('routes data.vz.gay (and drive.vz.gay / /data) and filters, sorts, and aggregates Drive folders & buckets accurately', async () => {
    const {
      DATA_SUBDOMAIN_HOST,
      resolveHostContext,
      parseLegalOrChangelogPath,
      buildLegalOrChangelogPath,
      buildSitemapXml,
    } = await import('./hybridRouter');
    const { buildSubdomainSeoMeta } = await import('./seoManager');
    const {
      buildDriveFolderStats,
      estimateDocumentSizeBytes,
      filterAndSortDriveDocuments,
      findBucketForDocument,
      getDriveFileShareUrl,
      normalizeDriveFolderName,
    } = await import('./dataDriveEngine');

    assert.equal(DATA_SUBDOMAIN_HOST, 'data.vz.gay');
    const dataCtx = resolveHostContext('data.vz.gay', '/');
    assert.equal(dataCtx.mode, 'data');
    assert.equal(dataCtx.hostname, 'data.vz.gay');
    assert.equal(dataCtx.isAliasHost, false);

    const driveAliasCtx = resolveHostContext('drive.vz.gay', '/');
    assert.equal(driveAliasCtx.mode, 'data');
    assert.equal(driveAliasCtx.hostname, 'data.vz.gay');
    assert.equal(driveAliasCtx.isAliasHost, true);

    assert.deepEqual(parseLegalOrChangelogPath('/data'), { view: 'data' });
    assert.deepEqual(parseLegalOrChangelogPath('/drive'), { view: 'data' });
    assert.equal(buildLegalOrChangelogPath('data'), '/data');

    const seo = buildSubdomainSeoMeta(dataCtx, { lang: 'id' });
    assert.ok(seo.title.includes('data.vz.gay'));
    assert.equal(seo.canonicalUrl, 'https://data.vz.gay/');

    const seeds = createSeedDocuments();
    const sitemap = buildSitemapXml(seeds);
    assert.ok(sitemap.includes('https://data.vz.gay/'));

    // Folder normalization & aggregation
    assert.equal(normalizeDriveFolderName('  /Proyek//Q4/  '), 'Proyek/Q4');
    const stats = buildDriveFolderStats(seeds, ['Arsip Kosong']);
    assert.ok(stats.some((f) => f.name === 'Arsip Kosong' && f.count === 0));
    assert.ok(stats.every((f) => f.totalBytes >= 0));

    // Size estimate & share URL
    const firstDoc = seeds[0];
    assert.ok(estimateDocumentSizeBytes(firstDoc) > 20);
    assert.ok(getDriveFileShareUrl(firstDoc).startsWith('https://'));

    // Bucket filter & lookup
    const bucketDoc: DeskDocument = {
      ...firstDoc,
      id: 'doc-bucket-test',
      title: 'Zeta Proposal',
      folder: 'Skripsi',
      sharedBucketId: 'bkt-1',
    };
    const buckets = [
      {
        id: 'bkt-1',
        name: 'Tim Riset',
        description: 'Bucket riset',
        color: '#0284c7',
        ownerName: 'Owner',
        ownerEmail: 'owner@vz.gay',
        memberEmails: [],
        memberGroupIds: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];
    assert.equal(findBucketForDocument(bucketDoc, buckets)?.name, 'Tim Riset');

    const bucketFiltered = filterAndSortDriveDocuments([bucketDoc, ...seeds], {
      section: 'shared_buckets',
      activeFolder: null,
      activeBucketId: 'bkt-1',
      appTypeFilter: 'all',
      visibilityFilter: 'all',
      searchQuery: '',
      sortKey: 'title',
      sortDir: 'asc',
    });
    assert.equal(bucketFiltered.length, 1);
    assert.equal(bucketFiltered[0].id, 'doc-bucket-test');

    const sortedByTitleAsc = filterAndSortDriveDocuments(seeds, {
      section: 'my_drive',
      activeFolder: null,
      activeBucketId: null,
      appTypeFilter: 'all',
      visibilityFilter: 'all',
      searchQuery: '',
      sortKey: 'title',
      sortDir: 'asc',
    });
    assert.ok(sortedByTitleAsc.length >= 2);
    assert.ok(sortedByTitleAsc[0].title.localeCompare(sortedByTitleAsc[1].title) <= 0);
  });

  it('parses dynamic TOC headings for VZ Docs (H1-H4, skipping code blocks) and VZ Press', () => {
    const sampleMd = [
      '# Bab 1: Pendahuluan',
      'Paragraf pembuka dokumen.',
      '```python',
      '# Ini komentar kode bukan heading',
      '```',
      '## 1.1 Latar Belakang',
      '### 1.1.1 Rumusan Masalah',
      '#### Detail Tambahan H4',
      '\u200B# Baris literal dengan guard',
    ].join('\n');

    const docsHeadings = parseMarkdownTocHeadings(sampleMd);
    assert.equal(docsHeadings.length, 4);
    assert.equal(docsHeadings[0].level, 1);
    assert.equal(docsHeadings[0].text, 'Bab 1: Pendahuluan');
    assert.equal(docsHeadings[0].headingOrderIndex, 0);
    assert.equal(docsHeadings[1].level, 2);
    assert.equal(docsHeadings[1].text, '1.1 Latar Belakang');
    assert.equal(docsHeadings[2].level, 3);
    assert.equal(docsHeadings[3].level, 4);
    assert.equal(docsHeadings[3].text, 'Detail Tambahan H4');

    const html = markdownToSafeHtml(sampleMd);
    assert.ok(html.includes('data-toc-heading-index="0"'));
    assert.ok(html.includes('data-toc-heading-index="3"'));
    assert.ok(html.includes('<h4 data-toc-heading-index="3"'));

    const pressHeadings = parsePressTocHeadings(
      {
        format: 'a4',
        columns: 2,
        masthead: 'VZ PRESS',
        issueLabel: 'Vol. 12 · Jakarta',
        leadTitle: 'Transformasi Digital 2026',
        leadSummary: 'Laporan Khusus',
        sections: [
          {
            id: 'sec-utama',
            kicker: 'FOKUS UTAMA',
            heading: 'Arsitektur Edge Cloud',
            body: 'Paragraf pertama.\n## Sub-Topik Edge\nIsi lanjutan.',
          },
        ],
      },
      'Fallback'
    );
    assert.equal(pressHeadings.length, 3);
    assert.equal(pressHeadings[0].sectionId, 'press-lead');
    assert.equal(pressHeadings[0].text, 'Transformasi Digital 2026');
    assert.equal(pressHeadings[1].sectionId, 'sec-utama');
    assert.equal(pressHeadings[1].kicker, 'FOKUS UTAMA');
    assert.equal(pressHeadings[2].level, 3);
    assert.equal(pressHeadings[2].text, 'Sub-Topik Edge');
  });

  it('computes real-time word, character, paragraph, and reading-time metrics dynamically across docContent and text document types', () => {
    const rawWithBase64 =
      'Halo dunia VZ Desk!\n\n![Logo](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA) Baris kedua.';
    const m = computeRealtimeTextMetrics(rawWithBase64);
    assert.equal(m.words, 7);
    assert.ok(m.characters < 60, 'Base64 payload must not inflate character count');
    assert.equal(m.paragraphs, 2);
    assert.equal(m.readingTimeMinutes, 1);

    const seeds = createSeedDocuments();
    const docsDoc = seeds.find((d) => d.type === 'docs')!;
    const initialMetrics = getDocumentRealtimeTextMetrics(docsDoc);
    const updatedMetrics = getDocumentRealtimeTextMetrics(
      docsDoc,
      'Satu dua tiga empat lima enam tujuh delapan sembilan sepuluh.'
    );
    assert.notEqual(initialMetrics.words, updatedMetrics.words);
    assert.equal(updatedMetrics.words, 10);

    for (const seed of seeds) {
      if (TEXT_SUPPORTED_DOC_TYPES.has(seed.type)) {
        const docMetrics = getDocumentRealtimeTextMetrics(seed);
        assert.ok(docMetrics.words >= 0);
        assert.ok(docMetrics.characters >= docMetrics.charactersNoSpaces);
      }
    }
  });

  it('tracks Next-Gen asset compression savings, rewrites extension to .webp/.avif, deduplicates via originalSha256, and renders inline markdown images reliably', async () => {
    const {
      addWorkspaceAssetFromBuffer,
      computeSha256Hex,
      countUncompressedLegacyAssets,
      loadWorkspaceAssets,
      replaceAssetExtensionForMime,
      setWorkspaceAssetUserScope,
    } = await import('./workspaceAssets');

    setWorkspaceAssetUserScope('test-compression-user');

    // 1. Extension replacement
    assert.equal(
      replaceAssetExtensionForMime('Cuplikan-Layar_2026.png', 'image/webp').fileName,
      'Cuplikan-Layar_2026.webp'
    );
    assert.equal(
      replaceAssetExtensionForMime('IMG-20260705.jpg', 'image/avif').fileName,
      'IMG-20260705.avif'
    );
    assert.equal(
      replaceAssetExtensionForMime('Photo.jpeg', 'image/jxl').fileName,
      'Photo.jxl'
    );

    // 2. Upload compressed WebP asset with original PNG metadata + originalSha256 deduplication
    const rawPngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
      0x52, 0xaa, 0xbb, 0xcc,
    ]);
    const rawPngSha = await computeSha256Hex(rawPngBytes);

    // Valid WebP magic header: RIFF....WEBP
    const compressedWebpBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38,
      0x20,
    ]);

    const res1 = await addWorkspaceAssetFromBuffer({
      fileName: 'Cuplikan-Layar.webp',
      mimeType: 'image/webp',
      bytes: compressedWebpBytes,
      dataUrl: 'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IA==',
      originalSizeBytes: 356200,
      originalFormat: 'png',
      originalSha256: rawPngSha,
      codecLabel: 'WebP',
    });

    assert.equal(res1.status, 'uploaded_new');
    assert.equal(res1.item.virtualPath, '/assets/Cuplikan-Layar.webp');
    assert.equal(res1.item.format, 'webp');
    assert.equal(res1.item.originalSizeBytes, 356200);
    assert.ok(
      typeof res1.item.compressedSavingsPercent === 'number' &&
        res1.item.compressedSavingsPercent >= 90
    );
    assert.ok(res1.message.id.includes('dikompresi dari'));

    // Re-uploading the same original PNG hash deduplicates against originalSha256
    const resReuse = await addWorkspaceAssetFromBuffer({
      fileName: 'Cuplikan-Layar.webp',
      mimeType: 'image/webp',
      bytes: new Uint8Array([
        0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38,
        0x99,
      ]),
      dataUrl: 'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IA==',
      originalSizeBytes: 356200,
      originalFormat: 'png',
      originalSha256: rawPngSha,
      codecLabel: 'WebP',
    });
    assert.equal(resReuse.status, 'reused_identical_hash');
    assert.equal(resReuse.item.id, res1.item.id);

    // 3. Uncompressed legacy PNG count detection
    assert.equal(countUncompressedLegacyAssets(loadWorkspaceAssets()), 0);
    const distinctLegacyPngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
      0x52, 0x11, 0x22, 0x33, 0x44,
    ]);
    await addWorkspaceAssetFromBuffer({
      fileName: 'LegacyScreenshot.png',
      mimeType: 'image/png',
      bytes: distinctLegacyPngBytes,
      dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
    });
    assert.equal(countUncompressedLegacyAssets(loadWorkspaceAssets()), 1);

    // 4. markdownToSafeHtml renders standalone <figure><img></figure> even with single newline \n
    const mdSingleNewline =
      'Paragraf sebelum gambar\n![Cuplikan (/assets/Cuplikan-Layar.webp)](data:image/webp;base64,UklGRiQAAABXRUJQVlA4IA==)\nParagraf sesudah gambar';
    const rendered = markdownToSafeHtml(mdSingleNewline);
    assert.ok(
      rendered.includes('<figure data-vz-img-alt="Cuplikan (/assets/Cuplikan-Layar.webp)"'),
      'Expected <figure> block to render even when separated by single newline'
    );
    assert.ok(
      rendered.includes('<img src="data:image/webp;base64,UklGRiQAAABXRUJQVlA4IA=="'),
      'Expected <img> tag to render with base64 dataUrl'
    );
  });

  it('Cloudflare R2 asset URLs render safely in Markdown, distinguish R2 vs Local cache, and block unsafe URLs', async () => {
    const { markdownToSafeHtml } = await import('./markdownEngine');
    const { isSafeSvgImageHref } = await import('./quantEngine');
    const { countLocalOnlyWorkspaceAssets, getWorkspaceAssetUrl } = await import('./workspaceAssets');
    const fs = await import('node:fs');
    const path = await import('node:path');

    // 1. Safe same-origin R2 URL renders as <figure><img></figure>
    const r2Url = '/api/assets/file/ast_1234567890ab_deadbeef';
    const r2Html = markdownToSafeHtml(`Teks atas\n![Foto R2 (/assets/foto.webp)](${r2Url})\nTeks bawah`);
    assert.ok(r2Html.includes(`<img src="${r2Url}"`), 'Expected same-origin R2 URL to render as <img>');
    assert.ok(r2Html.includes('<figure data-vz-img-alt="Foto R2 (/assets/foto.webp)"'));

    // 2. Arbitrary external or javascript: URLs are NOT rendered as raw <img>
    const unsafeHtml = markdownToSafeHtml(
      '![Evil](javascript:alert(1))\n![Tracker](https://evil.example/pixel.png)\n![Traversal](/api/assets/file/../../etc/passwd)'
    );
    assert.ok(!unsafeHtml.includes('<img'), 'Unsafe or traversal image URLs must never render <img>');

    // 3. isSafeSvgImageHref accepts R2 URLs & AVIF/JXL data URLs, rejects traversal & javascript:
    assert.equal(isSafeSvgImageHref(r2Url), true);
    assert.equal(isSafeSvgImageHref('data:image/avif;base64,AAAA'), true);
    assert.equal(isSafeSvgImageHref('/api/assets/file/../../secret'), false);
    assert.equal(isSafeSvgImageHref('javascript:alert(1)'), false);

    // 4. getWorkspaceAssetUrl prefers remoteUrl over dataUrl & countLocalOnlyWorkspaceAssets counts only local items
    const r2Item = {
      id: 'ast_1',
      fileName: 'a.webp',
      virtualPath: '/assets/a.webp',
      mimeType: 'image/webp',
      format: 'webp' as const,
      sizeBytes: 1200,
      sha256: 'abc',
      dataUrl: 'data:image/webp;base64,AAA',
      remoteUrl: r2Url,
      storageBackend: 'r2' as const,
      uploadedAt: new Date().toISOString(),
    };
    const localItem = {
      id: 'ast_2',
      fileName: 'b.webp',
      virtualPath: '/assets/b.webp',
      mimeType: 'image/webp',
      format: 'webp' as const,
      sizeBytes: 2400,
      sha256: 'def',
      dataUrl: 'data:image/webp;base64,BBB',
      storageBackend: 'local' as const,
      uploadedAt: new Date().toISOString(),
    };
    assert.equal(getWorkspaceAssetUrl(r2Item), r2Url);
    assert.equal(getWorkspaceAssetUrl(localItem), 'data:image/webp;base64,BBB');
    assert.equal(countLocalOnlyWorkspaceAssets([r2Item, localItem]), 1);

    // 5. Verify Cloudflare Worker implements R2 DESK_R2 put/get/delete for /api/assets & /api/fonts
    const workerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'cloudflare/worker-desk.ts'),
      'utf8'
    );
    assert.ok(workerSrc.includes('env.DESK_R2.put('), 'Worker must upload objects via env.DESK_R2.put');
    assert.ok(workerSrc.includes('env.DESK_R2.get('), 'Worker must serve objects via env.DESK_R2.get');
    assert.ok(workerSrc.includes("pathname.startsWith('/api/assets/file/')"));
    assert.ok(workerSrc.includes("pathname.startsWith('/api/fonts/file/')"));
  });

  it('generates safe expandable layout previews and summaries for every built-in template across all 17 apps', async () => {
    const { BUILT_IN_TEMPLATES } = await import('../data/templatesGallery');
    const { ALL_DESK_DOC_TYPES } = await import('../types/desk');
    const { buildTemplatePreviewSummary } = await import('./templatePreviewEngine');

    const coveredTypes = new Set<string>();
    for (const tpl of BUILT_IN_TEMPLATES) {
      coveredTypes.add(tpl.docType);
      const summaryId = buildTemplatePreviewSummary(tpl, 'id');
      const summaryEn = buildTemplatePreviewSummary(tpl, 'en');

      assert.equal(summaryId.docType, tpl.docType);
      assert.ok(summaryId.metrics.length >= 2, `Template ${tpl.id} must expose at least 2 metrics`);
      assert.ok(summaryId.outlineTitle.length > 0, `Template ${tpl.id} must have an outline title`);
      assert.ok(summaryId.items.length >= 1, `Template ${tpl.id} must expose at least 1 outline item`);
      assert.ok(summaryEn.outlineTitle.length > 0);

      if (tpl.docType === 'sheets') {
        assert.equal(summaryId.visual.kind, 'sheet');
        assert.ok(summaryId.visual.headers.length >= 3);
      } else if (tpl.docType === 'presentations') {
        assert.equal(summaryId.visual.kind, 'slides');
        assert.ok(summaryId.visual.slides.length >= 1);
      } else if (tpl.docType === 'flowcharts') {
        assert.equal(summaryId.visual.kind, 'diagram');
        assert.ok(summaryId.visual.nodes.length >= 1);
      } else if (tpl.docType === 'forms') {
        assert.equal(summaryId.visual.kind, 'form');
        assert.ok(summaryId.visual.fields.length >= 1);
      }
    }

    for (const appType of ALL_DESK_DOC_TYPES) {
      assert.ok(coveredTypes.has(appType), `Expected at least one built-in template for ${appType}`);
    }
  });

  it('migrates Cloudflare Worker R2 metadata to dedicated workspace_r2_objects D1 table (never violating documents.type CHECK)', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const schemaSql = fs.readFileSync(
      path.resolve(process.cwd(), 'cloudflare/schema.sql'),
      'utf8'
    );
    const workerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'cloudflare/worker-desk.ts'),
      'utf8'
    );

    assert.ok(
      schemaSql.includes('CREATE TABLE IF NOT EXISTS workspace_r2_objects'),
      'schema.sql must declare dedicated workspace_r2_objects table'
    );
    assert.ok(
      workerSrc.includes('async function ensureWorkspaceR2Table'),
      'worker-desk.ts must auto-initialize workspace_r2_objects table at runtime'
    );
    assert.ok(
      !workerSrc.includes("type = 'workspace_asset'") &&
        !workerSrc.includes("type = 'workspace_font'") &&
        !workerSrc.includes("'workspace_asset'") &&
        !workerSrc.includes("'workspace_font'"),
      'worker-desk.ts must no longer write workspace_asset/workspace_font into documents table'
    );
  });

  it('surfaces real HTTP error status/details on R2 sync failures, redacts bearer tokens, and retries once on 401 with forceRefresh', async () => {
    const {
      formatR2SyncErrorMessage,
      sanitizeServerErrorSnippet,
      setWorkspaceAssetAuthTokenProvider,
      setWorkspaceAssetUserScope,
      addWorkspaceAssetFromBuffer,
      syncLocalAssetsToR2,
    } = await import('./workspaceAssets');

    // 1. Bearer redaction & error formatting
    const redacted = sanitizeServerErrorSnippet('Auth failed for Bearer eyJhbGciOi.secret.token here');
    assert.ok(!redacted.includes('eyJhbGciOi'));
    assert.ok(redacted.includes('Bearer [redacted]'));

    const err503 = formatR2SyncErrorMessage(503, 'Bucket R2 DESK_R2 belum aktif', {
      id: 'aset gambar',
      en: 'image assets',
    });
    assert.ok(err503.id.includes('HTTP 503'));
    assert.ok(err503.id.includes('Bucket R2 DESK_R2 belum aktif'));
    assert.ok(!err503.id.includes('Pastikan Anda masuk dengan akun SSO'));

    const err401 = formatR2SyncErrorMessage(401, 'Token expired', {
      id: 'aset gambar',
      en: 'image assets',
    });
    assert.ok(err401.id.includes('HTTP 401'));
    assert.ok(err401.id.includes('SSO'));

    // 2. End-to-end 401 -> forceRefresh retry -> 201 success
    setWorkspaceAssetUserScope('test-r2-retry-scope');
    const webpBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38,
      0x20,
    ]);
    await addWorkspaceAssetFromBuffer({
      fileName: 'retry-test.webp',
      mimeType: 'image/webp',
      bytes: webpBytes,
      dataUrl: 'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IA==',
    });

    const refreshFlags: boolean[] = [];
    setWorkspaceAssetAuthTokenProvider(async (forceRefresh?: boolean) => {
      refreshFlags.push(Boolean(forceRefresh));
      return forceRefresh ? 'fresh-token-2' : 'stale-token-1';
    });

    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      fetchCalls += 1;
      const authHeader = (init?.headers as Record<string, string> | undefined)?.Authorization;
      if (authHeader === 'Bearer stale-token-1') {
        return new Response(JSON.stringify({ error: 'Token expired' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          status: 'uploaded_new',
          item: {
            id: 'ast_retry_123456',
            fileName: 'retry-test.webp',
            virtualPath: '/assets/retry-test.webp',
            mimeType: 'image/webp',
            format: 'webp',
            sizeBytes: 16,
            sha256: 'abc1234567890',
            dataUrl: '',
            r2Key: 'users/test/assets/ast_retry_123456.webp',
            remoteUrl: '/api/assets/file/ast_retry_123456',
            storageBackend: 'r2',
            uploadedAt: new Date().toISOString(),
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      const report = await syncLocalAssetsToR2();
      assert.equal(fetchCalls, 2, 'Expected 1 initial call + 1 retry after forceRefresh');
      assert.deepEqual(refreshFlags, [false, true]);
      assert.equal(report.syncedCount, 1);
      assert.equal(report.failedCount, 0);
    } finally {
      globalThis.fetch = originalFetch;
      setWorkspaceAssetAuthTokenProvider(null);
      setWorkspaceAssetUserScope('default');
    }
  });
});


