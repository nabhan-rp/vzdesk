import test from 'node:test';
import assert from 'node:assert/strict';
import type { DeskDocument, FormField } from '../types/desk';
import {
  markdownToSafeHtml,
  normalizeNestedInlineTags,
  parseInlineTokens,
  splitSlides,
} from './markdownEngine';
import { replaceWordPreservingMarkup, transformTextCase } from './hunspellEngine';
import {
  applyBorderPresetToRange,
  formatSelectionLabel,
  getSelectedCellRefs,
  isCellInSelection,
  selectAllCellsRange,
  selectCellRange,
  selectColRange,
  selectRowRange,
} from './sheetSelection';
import { moveFormFieldByOffset, reorderFormFieldsById } from './formFieldOrder';
import {
  buildRealWorkspaceAnalytics,
  extractSheetMetricsDataset,
  WORKSPACE_LIVE_SOURCE_ID,
} from './workspaceAnalytics';

test('splitSlides preserves trailing spaces and Enter newlines during slide editing', () => {
  const md = '# Slide Satu \nBaris pertama \n\n\n---\n\n# Slide Dua\nHalo dunia ';
  const slides = splitSlides(md);
  assert.equal(slides.length, 2);
  assert.equal(slides[0].markdown, '# Slide Satu \nBaris pertama \n');
  assert.equal(slides[1].markdown, '# Slide Dua\nHalo dunia ');
  assert.equal(slides[0].markdown.endsWith('\n'), true);
  assert.equal(slides[1].markdown.endsWith(' '), true);
});

test('sheetSelection supports Select All, Row, Column, and multi-cell ranges', () => {
  const all = selectAllCellsRange(4, 3);
  assert.equal(getSelectedCellRefs(all, 4, 3).length, 12);
  assert.equal(formatSelectionLabel(all, 4, 3, 'id'), 'Semua (4×3)');
  assert.equal(isCellInSelection(all, 3, 2, 4, 3), true);

  const rows = selectRowRange(1, 2, 3);
  assert.deepEqual(getSelectedCellRefs(rows, 4, 3), ['A2', 'B2', 'C2', 'A3', 'B3', 'C3']);
  assert.equal(formatSelectionLabel(rows, 4, 3, 'id'), 'Baris 2–3');

  const cols = selectColRange(1, 2, 2);
  assert.deepEqual(getSelectedCellRefs(cols, 2, 4), ['B1', 'C1', 'B2', 'C2']);
  assert.equal(formatSelectionLabel(cols, 2, 4, 'id'), 'Kolom B–C');

  const single = selectCellRange(0, 0);
  assert.equal(formatSelectionLabel(single, 4, 3, 'id'), 'A1');
});

test('applyBorderPresetToRange sets outer, inner, all, directional, and clears borders cleanly', () => {
  const range = { startRow: 0, startCol: 0, endRow: 1, endCol: 1, mode: 'range' as const };
  const css = '2px solid #2563eb';

  const outer = applyBorderPresetToRange({}, range, 4, 4, 'outer', css);
  assert.equal(outer['A1']?.borders?.top, css);
  assert.equal(outer['A1']?.borders?.left, css);
  assert.equal(outer['A1']?.borders?.right, undefined);
  assert.equal(outer['B2']?.borders?.bottom, css);
  assert.equal(outer['B2']?.borders?.right, css);

  const inner = applyBorderPresetToRange({}, range, 4, 4, 'inner', css);
  assert.equal(inner['A1']?.borders?.right, css);
  assert.equal(inner['A1']?.borders?.bottom, css);
  assert.equal(inner['A1']?.borders?.top, undefined);
  assert.equal(inner['B2']?.borders?.left, css);
  assert.equal(inner['B2']?.borders?.top, css);

  const all = applyBorderPresetToRange({}, range, 4, 4, 'all', css);
  assert.equal(all['A1']?.borders?.top, css);
  assert.equal(all['A1']?.borders?.right, css);
  assert.equal(all['A1']?.borders?.bottom, css);
  assert.equal(all['A1']?.borders?.left, css);

  const cleared = applyBorderPresetToRange(all, range, 4, 4, 'none', css);
  assert.equal(cleared['A1']?.borders, undefined);
  assert.equal(cleared['B2']?.borders, undefined);
});

test('VZ Forms reorder helpers support both Up/Down arrows and Drag-and-Drop', () => {
  const fields: FormField[] = [
    { id: 'f1', label: 'Nama', type: 'text', required: true },
    { id: 'f2', label: 'Email', type: 'email', required: true },
    { id: 'f3', label: 'Pesan', type: 'textarea', required: false },
  ];

  // Move f2 up -> [f2, f1, f3]
  const movedUp = moveFormFieldByOffset(fields, 1, -1);
  assert.deepEqual(
    movedUp.map((f) => f.id),
    ['f2', 'f1', 'f3']
  );

  // Move f1 down -> [f2, f3, f1]
  const movedDown = moveFormFieldByOffset(movedUp, 1, 1);
  assert.deepEqual(
    movedDown.map((f) => f.id),
    ['f2', 'f3', 'f1']
  );

  // Boundary no-op
  assert.equal(moveFormFieldByOffset(fields, 0, -1), fields);
  assert.equal(moveFormFieldByOffset(fields, 2, 1), fields);

  // Drag f3 onto f1 -> [f3, f1, f2]
  const dragged = reorderFormFieldsById(fields, 'f3', 'f1');
  assert.deepEqual(
    dragged.map((f) => f.id),
    ['f3', 'f1', 'f2']
  );
});

test('workspaceAnalytics computes real workspace KPIs (zero mock values) and extracts VZ Sheets numeric tables', () => {
  const now = new Date('2026-12-03T10:00:00.000Z');
  const docs: DeskDocument[] = [
    {
      id: 'doc-1',
      title: 'Artikel Publik',
      type: 'docs',
      folder: 'Umum',
      starred: false,
      ownerName: 'Owner',
      createdAt: '2026-12-02T08:00:00.000Z',
      updatedAt: '2026-12-03T08:00:00.000Z',
      ownerEmail: 'owner@vz.gay',
      version: 1,
      activityLog: [
        {
          id: 'r1',
          action: 'edited',
          summary: 'edit',
          actorName: 'A',
          actorColor: '#2563EB',
          version: 1,
          timestamp: '2026-12-03T08:00:00.000Z',
        },
      ],
      sharing: {
        visibility: 'published',
        unlistedToken: 'tok_pub_1',
        unlistedCanEdit: false,
        allowedEmails: [],
        allowedGroupIds: [],
        publish: {
          slug: 'artikel-publik',
          seoTitle: 'Artikel Publik',
          seoDescription: '',
          category: 'Docs',
          canonicalHost: 'view.vz.gay',
          aliasHost: 'pub.vz.gay',
          publishedAt: '2026-12-03T07:00:00.000Z',
          viewCount: 42,
        },
      },
    },
    {
      id: 'sheet-1',
      title: 'Anggaran Q4',
      type: 'sheets',
      folder: 'Keuangan',
      starred: false,
      ownerName: 'Owner',
      createdAt: '2026-12-03T09:00:00.000Z',
      updatedAt: '2026-12-03T09:00:00.000Z',
      ownerEmail: 'owner@vz.gay',
      version: 1,
      activityLog: [],
      sharing: {
        visibility: 'private',
        unlistedToken: 'tok_sheet_1',
        unlistedCanEdit: false,
        allowedEmails: [],
        allowedGroupIds: [],
      },
      sheetData: {
        columns: 4,
        rows: 4,
        cells: {
          A1: 'Item',
          B1: 'Qty',
          C1: 'Harga',
          D1: 'Subtotal',
          A2: 'Lisensi',
          B2: '2',
          C2: '150',
          D2: '=B2*C2',
          A3: 'Hosting',
          B3: '3',
          C3: '200',
          D3: '=B3*C3',
        },
      },
    },
  ];

  const bundle = buildRealWorkspaceAnalytics(docs, [], [], 'id', now);
  assert.equal(bundle.kpis.totalPublicViews, 42);
  assert.equal(bundle.kpis.totalActiveDocs, 2);
  assert.equal(bundle.kpis.totalPublishedDocs, 1);
  assert.equal(bundle.kpis.totalActivityEvents, 1);
  assert.equal(bundle.liveDataset.id, WORKSPACE_LIVE_SOURCE_ID);
  assert.equal(bundle.sheetDatasets.length, 1);

  const sheetDs = extractSheetMetricsDataset(docs[1], 'id');
  assert.ok(sheetDs);
  assert.equal(sheetDs.series.length, 2);
  assert.equal(sheetDs.series[0].date, 'Lisensi');
  assert.equal(sheetDs.series[0].views, 2);
  assert.equal(sheetDs.series[0].visitors, 150);
  assert.equal(sheetDs.series[0].ugcReads, 300);
  assert.equal(sheetDs.seriesLabels.ugcReads, 'Subtotal');
});

test('parseInlineTokens & normalizeNestedInlineTags heal stacked/unclosed <span> tags without leaking HTML', () => {
  // Exact reproduction from VZ Press screenshot
  const stacked =
    '<span style="color:#dc2626"><span style="color:#0f172a">Perubahan kebijakan privasi dan keamanan enkripsi E2EE pada VZ Data.</span></span>';
  const normalized = normalizeNestedInlineTags(stacked);
  assert.equal(
    normalized,
    '<span style="color:#dc2626">Perubahan kebijakan privasi dan keamanan enkripsi E2EE pada VZ Data.</span>'
  );

  const tokens = parseInlineTokens(stacked);
  assert.equal(tokens.length, 1);
  assert.equal(tokens[0].type, 'color');
  if (tokens[0].type === 'color') {
    assert.equal(tokens[0].color, '#dc2626');
    assert.equal(tokens[0].value.includes('<span'), false);
    assert.equal(tokens[0].value.includes('</span>'), false);
    assert.equal(tokens[0].value, 'Perubahan kebijakan privasi dan keamanan enkripsi E2EE pada VZ Data.');
  }

  // Multi-property nested spans (font + size + color + highlight) must all parse with zero leaked tags
  const combo =
    '<span data-vz-font="Georgia, serif" style="font-family:Georgia, serif"><span style="font-size:18pt"><span style="color:#2563eb"><mark style="background:#fef08a">Sorotan Biru</mark></span></span></span>';
  const safeHtml = markdownToSafeHtml(combo);
  assert.equal(safeHtml.includes('&lt;span'), false);
  assert.equal(safeHtml.includes('&lt;/span'), false);
  assert.equal(safeHtml.includes('data-vz-color="#2563eb"'), true);
  assert.equal(safeHtml.includes('data-vz-fontsize="18"'), true);
  assert.equal(safeHtml.includes('data-vz-highlight="#fef08a"'), true);

  // Unclosed legacy span and stray closing span heal gracefully
  const broken = '<span style="color:#dc2626">Teks tanpa penutup</span></span> dan <span style="color:#16a34a">Hijau';
  const brokenHtml = markdownToSafeHtml(broken);
  assert.equal(brokenHtml.includes('&lt;span'), false);
  assert.equal(brokenHtml.includes('&lt;/span'), false);
  assert.equal(brokenHtml.includes('data-vz-color="#dc2626"'), true);
  assert.equal(brokenHtml.includes('data-vz-color="#16a34a"'), true);
});

test('transformTextCase, replaceWordPreservingMarkup, and splitSlides keep inline HTML markup intact and clean', () => {
  const colored = '<span style="color:#dc2626">halo dunia</span>';
  assert.equal(transformTextCase(colored, 'upper'), '<span style="color:#dc2626">HALO DUNIA</span>');
  assert.equal(transformTextCase(colored, 'title'), '<span style="color:#dc2626">Halo Dunia</span>');

  const replaced = replaceWordPreservingMarkup(
    '<span style="color:#dc2626">kata color span salah</span>',
    'color',
    'warna'
  );
  assert.equal(replaced, '<span style="color:#dc2626">kata warna span salah</span>');

  const slides = splitSlides('# **Judul Slide**\n<span style="color:#dc2626">Subjudul Merah</span>');
  assert.equal(slides[0].title, 'Judul Slide');
  assert.equal(slides[0].subtitle, 'Subjudul Merah');
});
