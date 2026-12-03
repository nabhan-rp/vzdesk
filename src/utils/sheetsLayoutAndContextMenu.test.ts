import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SheetData } from '../types/desk';
import {
  clearRangeFromSheet,
  computeSheetPrintPageBreaks,
  deleteSelectedColsFromSheet,
  deleteSelectedRowsFromSheet,
  resetSheetTable,
  selectCellRange,
  selectColRange,
  selectRowRange,
} from './sheetSelection';
import {
  ALL_17_DESK_APP_TYPES,
  buildEditorContextMenuItems,
} from './editorContextMenu';

function createSampleSheet(): SheetData {
  return {
    rows: 4,
    columns: 4,
    cells: {
      A1: 'Item',
      B1: 'Qty',
      C1: 'Price',
      D1: 'Total',
      A2: 'Alpha',
      B2: '2',
      C2: '100',
      D2: '200',
      A3: 'Beta',
      B3: '3',
      C3: '150',
      D3: '450',
      A4: 'Gamma',
      B4: '4',
      C4: '200',
      D4: '800',
    },
    cellStyles: {
      A1: { bold: true },
      B3: { italic: true, bgColor: '#fef08a' },
      C4: { underline: true },
    },
  };
}

describe('VZ Sheets structure mutations (delete rows/cols, clear, reset)', () => {
  it('deletes selected row(s) and shifts lower rows & cell styles upward', () => {
    const sheet = createSampleSheet();
    // Delete row 2 (0-based index 1: Alpha)
    const next = deleteSelectedRowsFromSheet(sheet, selectRowRange(1, 1, sheet.columns));

    assert.equal(next.rows, 3);
    assert.equal(next.cells.A1, 'Item');
    assert.equal(next.cells.A2, 'Beta');
    assert.equal(next.cells.A3, 'Gamma');
    assert.equal(next.cells.A4, undefined);
    // B3 style shifted up to B2, C4 shifted up to C3
    assert.deepEqual(next.cellStyles?.B2, { italic: true, bgColor: '#fef08a' });
    assert.deepEqual(next.cellStyles?.C3, { underline: true });
    assert.equal(next.cellStyles?.C4, undefined);
  });

  it('preserves at least 1 empty row when all rows are deleted', () => {
    const sheet = createSampleSheet();
    const next = deleteSelectedRowsFromSheet(sheet, selectRowRange(0, 3, sheet.columns));
    assert.equal(next.rows, 1);
    assert.deepEqual(next.cells, {});
    assert.deepEqual(next.cellStyles, {});
  });

  it('deletes selected column(s) and shifts right columns & styles leftward', () => {
    const sheet = createSampleSheet();
    // Delete column B (0-based index 1)
    const next = deleteSelectedColsFromSheet(sheet, selectColRange(1, 1, sheet.rows));

    assert.equal(next.columns, 3);
    assert.equal(next.cells.A1, 'Item');
    assert.equal(next.cells.B1, 'Price');
    assert.equal(next.cells.C1, 'Total');
    assert.equal(next.cells.D1, undefined);
    assert.equal(next.cellStyles?.B3, undefined);
    assert.deepEqual(next.cellStyles?.B4, { underline: true });
  });

  it('clears content, format, or both for a selected range', () => {
    const sheet = createSampleSheet();
    const range = selectCellRange(2, 1); // B3

    const contentCleared = clearRangeFromSheet(sheet, range, 'content');
    assert.equal(contentCleared.cells.B3, undefined);
    assert.deepEqual(contentCleared.cellStyles?.B3, { italic: true, bgColor: '#fef08a' });

    const formatCleared = clearRangeFromSheet(sheet, range, 'format');
    assert.equal(formatCleared.cells.B3, '3');
    assert.equal(formatCleared.cellStyles?.B3, undefined);

    const bothCleared = clearRangeFromSheet(sheet, range, 'both');
    assert.equal(bothCleared.cells.B3, undefined);
    assert.equal(bothCleared.cellStyles?.B3, undefined);
  });

  it('resets entire table cleanly to default blank grid dimensions', () => {
    const sheet = createSampleSheet();
    const reset = resetSheetTable(sheet, 12, 6);
    assert.equal(reset.rows, 12);
    assert.equal(reset.columns, 6);
    assert.deepEqual(reset.cells, {});
    assert.deepEqual(reset.cellStyles, {});
  });
});

describe('VZ Sheets print page-break computation (inherited from VZ Docs Page Layout)', () => {
  it('computes A4 landscape vs portrait page boundaries accurately', () => {
    const landscape = computeSheetPrintPageBreaks(30, 14, {
      paperSize: 'a4',
      orientation: 'landscape',
      margins: 'normal',
    });
    const portrait = computeSheetPrintPageBreaks(30, 14, {
      paperSize: 'a4',
      orientation: 'portrait',
      margins: 'normal',
    });

    assert.equal(landscape.paperWidthMm, 297);
    assert.equal(landscape.paperHeightMm, 210);
    assert.equal(portrait.paperWidthMm, 210);
    assert.equal(portrait.paperHeightMm, 297);

    // Landscape fits more columns per page and fewer rows per page than portrait
    assert.ok(landscape.colsPerPage > portrait.colsPerPage);
    assert.ok(portrait.rowsPerPage > landscape.rowsPerPage);
    assert.ok(landscape.colBreakIndices.length >= 1);
    assert.ok(landscape.rowBreakIndices.length >= 1);
    assert.equal(
      landscape.totalPages,
      landscape.horizontalPages * landscape.verticalPages
    );
  });

  it('increases printable capacity with narrow margins vs wide margins', () => {
    const narrow = computeSheetPrintPageBreaks(24, 10, {
      paperSize: 'a4',
      orientation: 'portrait',
      margins: 'narrow',
    });
    const wide = computeSheetPrintPageBreaks(24, 10, {
      paperSize: 'a4',
      orientation: 'portrait',
      margins: 'wide',
    });

    assert.ok(narrow.printableWidthMm > wide.printableWidthMm);
    assert.ok(narrow.colsPerPage >= wide.colsPerPage);
    assert.ok(narrow.rowsPerPage >= wide.rowsPerPage);
  });
});

describe('17-app internal right-click context menu builder', () => {
  it('generates internal app-aware menu items for all 17 VZ Desk apps', () => {
    assert.equal(ALL_17_DESK_APP_TYPES.length, 17);

    for (const appType of ALL_17_DESK_APP_TYPES) {
      const items = buildEditorContextMenuItems({
        appType,
        hasSelection: true,
        selectedText: 'Sample',
        isEditableTarget: true,
        insideTable: false,
      });
      assert.ok(items.length >= 5, `Expected >=5 context items for ${appType}`);
      const ids = items.map((i) => i.actionId);
      assert.ok(ids.includes('clipboard_copy'), `${appType} must include copy`);
      assert.ok(ids.includes('clipboard_paste_plain'), `${appType} must include paste plain`);
    }
  });

  it('exposes row/col/table delete and print page breaks actions for VZ Sheets', () => {
    const items = buildEditorContextMenuItems({
      appType: 'sheets',
      hasSelection: false,
      selectedText: '',
      isEditableTarget: false,
      insideTable: true,
      sheetCellRef: 'B3',
    });
    const actionIds = items.map((i) => i.actionId);
    assert.ok(actionIds.includes('sheets_delete_rows'));
    assert.ok(actionIds.includes('sheets_delete_cols'));
    assert.ok(actionIds.includes('sheets_clear_content'));
    assert.ok(actionIds.includes('sheets_reset_table'));
    assert.ok(actionIds.includes('sheets_toggle_pagebreaks'));
    assert.ok(actionIds.includes('sheets_toggle_ruler'));
  });

  it('exposes table deletion items in VZ Docs only when clicking inside a table', () => {
    const inside = buildEditorContextMenuItems({
      appType: 'docs',
      hasSelection: false,
      selectedText: '',
      isEditableTarget: true,
      insideTable: true,
    });
    const outside = buildEditorContextMenuItems({
      appType: 'docs',
      hasSelection: false,
      selectedText: '',
      isEditableTarget: true,
      insideTable: false,
    });

    assert.ok(inside.some((i) => i.actionId === 'docs_delete_table'));
    assert.ok(inside.some((i) => i.actionId === 'docs_delete_row'));
    assert.ok(inside.some((i) => i.actionId === 'docs_delete_col'));
    assert.ok(!outside.some((i) => i.actionId === 'docs_delete_table'));
    assert.ok(outside.some((i) => i.actionId === 'docs_insert_table'));
  });
});
