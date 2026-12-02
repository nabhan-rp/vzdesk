import type { SheetCellBorders, SheetCellStyle } from '../types/desk';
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
