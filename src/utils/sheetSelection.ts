import type {
  DocMarginPreset,
  DocPageLayoutConfig,
  SheetCellBorders,
  SheetCellStyle,
  SheetData,
} from '../types/desk';
import { PAPER_DIMENSIONS_MM, resolvePaperDimensionsMm } from './pdfPrintEngine';
import { colIndexToLetter, formatCellRef } from './sheetEngine';

export type SheetSelectionMode = 'cell' | 'range' | 'row' | 'col' | 'all';

export interface SheetSelectionRange {
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
  mode: SheetSelectionMode;
}

export interface NormalizedSheetRange {
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
}

export type SheetBorderPreset =
  | 'all'
  | 'outer'
  | 'inner'
  | 'horizontal'
  | 'vertical'
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'none';

export function parseCellRefToCoords(ref: string): { col: number; row: number } {
  const match = ref.trim().toUpperCase().match(/^([A-Z]+)(\d+)$/);
  if (!match) return { col: 0, row: 0 };
  const letters = match[1];
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  const row = Math.max(0, Number.parseInt(match[2], 10) - 1);
  return { col: Math.max(0, col - 1), row };
}

export function normalizeSelectionRange(
  range: SheetSelectionRange,
  maxRows: number,
  maxCols: number
): NormalizedSheetRange {
  const safeMaxRow = Math.max(0, maxRows - 1);
  const safeMaxCol = Math.max(0, maxCols - 1);
  const clampR = (r: number) => Math.max(0, Math.min(safeMaxRow, r));
  const clampC = (c: number) => Math.max(0, Math.min(safeMaxCol, c));

  const r1 = clampR(range.startRow);
  const r2 = clampR(range.endRow);
  const c1 = clampC(range.startCol);
  const c2 = clampC(range.endCol);

  return {
    minRow: Math.min(r1, r2),
    maxRow: Math.max(r1, r2),
    minCol: Math.min(c1, c2),
    maxCol: Math.max(c1, c2),
  };
}

export function selectCellRange(row: number, col: number): SheetSelectionRange {
  return { startRow: row, startCol: col, endRow: row, endCol: col, mode: 'cell' };
}

export function selectAllCellsRange(rows: number, cols: number): SheetSelectionRange {
  return {
    startRow: 0,
    startCol: 0,
    endRow: Math.max(0, rows - 1),
    endCol: Math.max(0, cols - 1),
    mode: 'all',
  };
}

export function selectRowRange(
  startRow: number,
  endRow: number,
  cols: number
): SheetSelectionRange {
  return {
    startRow,
    startCol: 0,
    endRow,
    endCol: Math.max(0, cols - 1),
    mode: 'row',
  };
}

export function selectColRange(
  startCol: number,
  endCol: number,
  rows: number
): SheetSelectionRange {
  return {
    startRow: 0,
    startCol,
    endRow: Math.max(0, rows - 1),
    endCol,
    mode: 'col',
  };
}

export function isCellInSelection(
  range: SheetSelectionRange,
  row: number,
  col: number,
  maxRows: number,
  maxCols: number
): boolean {
  const norm = normalizeSelectionRange(range, maxRows, maxCols);
  return row >= norm.minRow && row <= norm.maxRow && col >= norm.minCol && col <= norm.maxCol;
}

export function getSelectedCellRefs(
  range: SheetSelectionRange,
  maxRows: number,
  maxCols: number
): string[] {
  const norm = normalizeSelectionRange(range, maxRows, maxCols);
  const refs: string[] = [];
  for (let r = norm.minRow; r <= norm.maxRow; r++) {
    for (let c = norm.minCol; c <= norm.maxCol; c++) {
      refs.push(formatCellRef(c, r));
    }
  }
  return refs;
}

export function formatSelectionLabel(
  range: SheetSelectionRange,
  maxRows: number,
  maxCols: number,
  lang: 'id' | 'en' = 'id'
): string {
  const norm = normalizeSelectionRange(range, maxRows, maxCols);
  const isAll =
    range.mode === 'all' ||
    (norm.minRow === 0 &&
      norm.maxRow === Math.max(0, maxRows - 1) &&
      norm.minCol === 0 &&
      norm.maxCol === Math.max(0, maxCols - 1) &&
      (maxRows > 1 || maxCols > 1));

  if (isAll) {
    return lang === 'id' ? `Semua (${maxRows}×${maxCols})` : `All (${maxRows}×${maxCols})`;
  }
  if (range.mode === 'row') {
    const rLabel =
      norm.minRow === norm.maxRow
        ? `${norm.minRow + 1}`
        : `${norm.minRow + 1}–${norm.maxRow + 1}`;
    return lang === 'id' ? `Baris ${rLabel}` : `Row ${rLabel}`;
  }
  if (range.mode === 'col') {
    const cLabel =
      norm.minCol === norm.maxCol
        ? colIndexToLetter(norm.minCol)
        : `${colIndexToLetter(norm.minCol)}–${colIndexToLetter(norm.maxCol)}`;
    return lang === 'id' ? `Kolom ${cLabel}` : `Col ${cLabel}`;
  }
  const startRef = formatCellRef(norm.minCol, norm.minRow);
  const endRef = formatCellRef(norm.maxCol, norm.maxRow);
  return startRef === endRef ? startRef : `${startRef}:${endRef}`;
}

export function applyBorderPresetToRange(
  currentStyles: Record<string, SheetCellStyle> | undefined,
  range: SheetSelectionRange,
  maxRows: number,
  maxCols: number,
  preset: SheetBorderPreset,
  borderCss = '1px solid #334155'
): Record<string, SheetCellStyle> {
  const norm = normalizeSelectionRange(range, maxRows, maxCols);
  const nextStyles: Record<string, SheetCellStyle> = { ...(currentStyles || {}) };

  for (let r = norm.minRow; r <= norm.maxRow; r++) {
    for (let c = norm.minCol; c <= norm.maxCol; c++) {
      const ref = formatCellRef(c, r);
      const existing = nextStyles[ref] || {};
      const nextBorders: SheetCellBorders = { ...(existing.borders || {}) };

      const isTopEdge = r === norm.minRow;
      const isBottomEdge = r === norm.maxRow;
      const isLeftEdge = c === norm.minCol;
      const isRightEdge = c === norm.maxCol;

      switch (preset) {
        case 'none':
          delete nextBorders.top;
          delete nextBorders.right;
          delete nextBorders.bottom;
          delete nextBorders.left;
          break;
        case 'all':
          nextBorders.top = borderCss;
          nextBorders.right = borderCss;
          nextBorders.bottom = borderCss;
          nextBorders.left = borderCss;
          break;
        case 'outer':
          if (isTopEdge) nextBorders.top = borderCss;
          if (isBottomEdge) nextBorders.bottom = borderCss;
          if (isLeftEdge) nextBorders.left = borderCss;
          if (isRightEdge) nextBorders.right = borderCss;
          break;
        case 'inner':
          if (!isTopEdge) nextBorders.top = borderCss;
          if (!isBottomEdge) nextBorders.bottom = borderCss;
          if (!isLeftEdge) nextBorders.left = borderCss;
          if (!isRightEdge) nextBorders.right = borderCss;
          break;
        case 'horizontal':
          if (!isTopEdge) nextBorders.top = borderCss;
          if (!isBottomEdge) nextBorders.bottom = borderCss;
          if (norm.minRow === norm.maxRow) {
            nextBorders.top = borderCss;
            nextBorders.bottom = borderCss;
          }
          break;
        case 'vertical':
          if (!isLeftEdge) nextBorders.left = borderCss;
          if (!isRightEdge) nextBorders.right = borderCss;
          if (norm.minCol === norm.maxCol) {
            nextBorders.left = borderCss;
            nextBorders.right = borderCss;
          }
          break;
        case 'top':
          if (isTopEdge) nextBorders.top = borderCss;
          break;
        case 'bottom':
          if (isBottomEdge) nextBorders.bottom = borderCss;
          break;
        case 'left':
          if (isLeftEdge) nextBorders.left = borderCss;
          break;
        case 'right':
          if (isRightEdge) nextBorders.right = borderCss;
          break;
      }

      const hasBorders = Boolean(
        nextBorders.top || nextBorders.right || nextBorders.bottom || nextBorders.left
      );
      const updatedCellStyle: SheetCellStyle = { ...existing };
      if (hasBorders) {
        updatedCellStyle.borders = nextBorders;
      } else {
        delete updatedCellStyle.borders;
      }
      nextStyles[ref] = updatedCellStyle;
    }
  }

  return nextStyles;
}

/* ============================================================================
 * SHEET STRUCTURE MUTATIONS: DELETE ROWS, DELETE COLUMNS, CLEAR & RESET TABLE
 * ============================================================================ */

export function deleteSelectedRowsFromSheet(
  sheet: SheetData,
  range: SheetSelectionRange
): SheetData {
  const norm = normalizeSelectionRange(range, sheet.rows, sheet.columns);
  const removeCount = norm.maxRow - norm.minRow + 1;
  // If deleting all rows, clear table contents while keeping at least 1 row
  if (removeCount >= sheet.rows) {
    return {
      ...sheet,
      rows: 1,
      cells: {},
      cellStyles: {},
    };
  }

  const nextCells: Record<string, string> = {};
  const nextStyles: Record<string, SheetCellStyle> = {};

  for (const [ref, val] of Object.entries(sheet.cells)) {
    const { row, col } = parseCellRefToCoords(ref);
    if (row >= norm.minRow && row <= norm.maxRow) continue;
    const nextRow = row > norm.maxRow ? row - removeCount : row;
    nextCells[formatCellRef(col, nextRow)] = val;
  }

  if (sheet.cellStyles) {
    for (const [ref, style] of Object.entries(sheet.cellStyles)) {
      const { row, col } = parseCellRefToCoords(ref);
      if (row >= norm.minRow && row <= norm.maxRow) continue;
      const nextRow = row > norm.maxRow ? row - removeCount : row;
      nextStyles[formatCellRef(col, nextRow)] = style;
    }
  }

  return {
    ...sheet,
    rows: Math.max(1, sheet.rows - removeCount),
    cells: nextCells,
    cellStyles: nextStyles,
  };
}

export function deleteSelectedColsFromSheet(
  sheet: SheetData,
  range: SheetSelectionRange
): SheetData {
  const norm = normalizeSelectionRange(range, sheet.rows, sheet.columns);
  const removeCount = norm.maxCol - norm.minCol + 1;
  if (removeCount >= sheet.columns) {
    return {
      ...sheet,
      columns: 1,
      cells: {},
      cellStyles: {},
    };
  }

  const nextCells: Record<string, string> = {};
  const nextStyles: Record<string, SheetCellStyle> = {};

  for (const [ref, val] of Object.entries(sheet.cells)) {
    const { row, col } = parseCellRefToCoords(ref);
    if (col >= norm.minCol && col <= norm.maxCol) continue;
    const nextCol = col > norm.maxCol ? col - removeCount : col;
    nextCells[formatCellRef(nextCol, row)] = val;
  }

  if (sheet.cellStyles) {
    for (const [ref, style] of Object.entries(sheet.cellStyles)) {
      const { row, col } = parseCellRefToCoords(ref);
      if (col >= norm.minCol && col <= norm.maxCol) continue;
      const nextCol = col > norm.maxCol ? col - removeCount : col;
      nextStyles[formatCellRef(nextCol, row)] = style;
    }
  }

  return {
    ...sheet,
    columns: Math.max(1, sheet.columns - removeCount),
    cells: nextCells,
    cellStyles: nextStyles,
  };
}

export function clearRangeFromSheet(
  sheet: SheetData,
  range: SheetSelectionRange,
  mode: 'content' | 'format' | 'both' = 'content'
): SheetData {
  const refs = getSelectedCellRefs(range, sheet.rows, sheet.columns);
  const nextCells = mode === 'format' ? sheet.cells : { ...sheet.cells };
  const nextStyles =
    mode === 'content' ? sheet.cellStyles : { ...(sheet.cellStyles || {}) };

  for (const ref of refs) {
    if (mode === 'content' || mode === 'both') {
      delete nextCells[ref];
    }
    if ((mode === 'format' || mode === 'both') && nextStyles) {
      delete nextStyles[ref];
    }
  }

  return {
    ...sheet,
    cells: nextCells,
    ...(nextStyles !== undefined ? { cellStyles: nextStyles } : {}),
  };
}

export function resetSheetTable(
  sheet: SheetData,
  defaultRows = 12,
  defaultCols = 6
): SheetData {
  return {
    ...sheet,
    rows: Math.max(1, defaultRows),
    columns: Math.max(1, defaultCols),
    cells: {},
    cellStyles: {},
  };
}

/* ============================================================================
 * SHEET PRINT PAGE BREAKS (INHERITED FROM VZ DOCS PAGE LAYOUT)
 * ============================================================================ */

export interface SheetPrintLayoutMetrics {
  paperWidthMm: number;
  paperHeightMm: number;
  printableWidthMm: number;
  printableHeightMm: number;
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  colsPerPage: number;
  rowsPerPage: number;
  horizontalPages: number;
  verticalPages: number;
  totalPages: number;
  /** 0-based column indices where a right-edge dashed print page break should be drawn */
  colBreakIndices: number[];
  /** 0-based row indices where a bottom-edge dashed print page break should be drawn */
  rowBreakIndices: number[];
}

function resolvePresetMarginMm(preset: DocMarginPreset | undefined): number {
  if (preset === 'narrow') return 12.7;
  if (preset === 'wide') return 31.8;
  return 25.4;
}

export function resolveSheetEffectiveMarginsMm(
  pageLayout?: Partial<DocPageLayoutConfig>
): { top: number; bottom: number; left: number; right: number } {
  const preset = pageLayout?.margins || 'normal';
  if (preset === 'custom' && pageLayout?.customMarginsMm) {
    const cm = pageLayout.customMarginsMm;
    const unit = cm.unit || 'mm';
    const scale = unit === 'cm' ? 10 : unit === 'px' ? 25.4 / 96 : 1;
    return {
      top: Math.max(4, Math.min(80, (Number(cm.top) || 25.4) * scale)),
      bottom: Math.max(4, Math.min(80, (Number(cm.bottom) || 25.4) * scale)),
      left: Math.max(4, Math.min(80, (Number(cm.left) || 25.4) * scale)),
      right: Math.max(4, Math.min(80, (Number(cm.right) || 25.4) * scale)),
    };
  }
  const base = resolvePresetMarginMm(preset);
  return { top: base, bottom: base, left: base, right: base };
}

/**
 * Computes exact print page boundary indices for VZ Sheets directly from
 * VZ Docs' shared `DocPageLayoutConfig` (paperSize, orientation, margins).
 * Standard spreadsheet column width ≈ 32 mm (~120 px) and row height ≈ 9.5 mm (~36 px).
 */
export function computeSheetPrintPageBreaks(
  rows: number,
  columns: number,
  pageLayout?: Partial<DocPageLayoutConfig>,
  options?: { approxColWidthMm?: number; approxRowHeightMm?: number }
): SheetPrintLayoutMetrics {
  const paperSize = pageLayout?.paperSize || 'a4';
  const orientation = pageLayout?.orientation || 'landscape';
  const rawDim =
    paperSize === 'custom'
      ? resolvePaperDimensionsMm({
          paperSize: 'custom',
          customWidthMm: pageLayout?.customWidthMm,
          customHeightMm: pageLayout?.customHeightMm,
        })
      : PAPER_DIMENSIONS_MM[paperSize] || PAPER_DIMENSIONS_MM.a4;

  const paperWidthMm = orientation === 'landscape' ? Math.max(rawDim.w, rawDim.h) : Math.min(rawDim.w, rawDim.h);
  const paperHeightMm = orientation === 'landscape' ? Math.min(rawDim.w, rawDim.h) : Math.max(rawDim.w, rawDim.h);

  const margins = resolveSheetEffectiveMarginsMm(pageLayout);
  const printableWidthMm = Math.max(40, paperWidthMm - margins.left - margins.right);
  const printableHeightMm = Math.max(40, paperHeightMm - margins.top - margins.bottom);

  const approxColWidthMm = options?.approxColWidthMm ?? 32;
  const approxRowHeightMm = options?.approxRowHeightMm ?? 9.5;

  const colsPerPage = Math.max(1, Math.floor(printableWidthMm / approxColWidthMm));
  const rowsPerPage = Math.max(1, Math.floor(printableHeightMm / approxRowHeightMm));

  const safeCols = Math.max(1, columns);
  const safeRows = Math.max(1, rows);

  const colBreakIndices: number[] = [];
  for (let c = colsPerPage - 1; c < safeCols - 1; c += colsPerPage) {
    colBreakIndices.push(c);
  }

  const rowBreakIndices: number[] = [];
  for (let r = rowsPerPage - 1; r < safeRows - 1; r += rowsPerPage) {
    rowBreakIndices.push(r);
  }

  const horizontalPages = Math.max(1, Math.ceil(safeCols / colsPerPage));
  const verticalPages = Math.max(1, Math.ceil(safeRows / rowsPerPage));

  return {
    paperWidthMm,
    paperHeightMm,
    printableWidthMm,
    printableHeightMm,
    marginTopMm: margins.top,
    marginBottomMm: margins.bottom,
    marginLeftMm: margins.left,
    marginRightMm: margins.right,
    colsPerPage,
    rowsPerPage,
    horizontalPages,
    verticalPages,
    totalPages: horizontalPages * verticalPages,
    colBreakIndices,
    rowBreakIndices,
  };
}
