import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Bold,
  Check,
  CheckCircle2,
  Code,
  Copy,
  DownloadCloud,
  Eraser,
  ExternalLink,
  FilePlus,
  GitBranch,
  Grid,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  IndentDecrease,
  IndentIncrease,
  Info,
  Italic,
  Link2,
  List,
  ListOrdered,
  MessageSquarePlus,
  Move,
  Plus,
  Quote,
  Sliders,
  SpellCheck,
  Strikethrough,
  Subscript,
  Superscript,
  Table,
  Trash2,
  Underline,
  Upload,
  X,
} from 'lucide-react';
import type {
  DeskDocument,
  DocBorderStyle,
  DocCustomMarginsMm,
  DocPageLayoutConfig,
  DocReviewComment,
  DocSpellCheckLang,
  Language,
  MetricsChartType,
  UserCustomFont,
} from '../../types/desk';
import { BUILTIN_DESK_FONTS, loadUserCustomFonts } from '../../utils/customFonts';
import {
  addWordToPersonalDictionary,
  fetchUpstreamHunspellDictionary,
  getHunspellDictionaryStats,
  HUNSPELL_12_LANGUAGES,
  importCustomHunspellFiles,
  scanDocumentSpellCheck,
} from '../../utils/hunspellEngine';
import { buildMetricsChartSvg } from '../../utils/quantEngine';
import {
  buildRulerTicks,
  formatLengthFromMm,
  useMeasurementUnit,
} from '../../utils/measurementUnit';

/* ============================================================================
 * 1. INTERACTIVE 20x20 GOOGLE DOCS STYLE TABLE GRID PICKER
 * ============================================================================ */
interface TableGridPickerPopoverProps {
  lang: Language;
  onInsertTableHtml?: (html: string) => void;
  open?: boolean;
  onClose?: () => void;
  onSelectGrid?: (rows: number, cols: number) => void;
}

export function TableGridPickerPopover({
  lang,
  onInsertTableHtml,
  open: controlledOpen,
  onClose,
  onSelectGrid,
}: TableGridPickerPopoverProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const closePopover = () => {
    if (isControlled) {
      onClose?.();
    } else {
      setInternalOpen(false);
    }
  };
  const [hoverRows, setHoverRows] = useState(3);
  const [hoverCols, setHoverCols] = useState(3);
  const [borderWidthPx, setBorderWidthPx] = useState(1);
  const [borderStyle, setBorderStyle] = useState<DocBorderStyle>('solid');
  const [borderColor, setBorderColor] = useState('#cbd5e1');
  const [headerBg, setHeaderBg] = useState('#f1f5f9');

  const maxGrid = 20;

  const handleCreateTable = (rows: number, cols: number) => {
    const rCount = Math.max(1, Math.min(20, rows));
    const cCount = Math.max(1, Math.min(20, cols));
    if (onSelectGrid) {
      onSelectGrid(rCount, cCount);
    }
    if (onInsertTableHtml) {
      const bCss = `${borderWidthPx}px ${borderStyle} ${borderColor}`;
      let html = `<table data-vz-table="true" data-vz-border-width="${borderWidthPx}" data-vz-border-style="${borderStyle}" data-vz-border-color="${borderColor}" style="width:100%;border-collapse:collapse;margin:12px 0;border:${bCss}"><thead><tr>`;
      for (let c = 0; c < cCount; c++) {
        html += `<th style="border:${bCss};padding:8px 10px;background:${headerBg};text-align:left;font-weight:600">Kolom ${String.fromCharCode(65 + (c % 26))}</th>`;
      }
      html += `</tr></thead><tbody>`;
      for (let r = 0; r < rCount; r++) {
        html += `<tr>`;
        for (let c = 0; c < cCount; c++) {
          html += `<td style="border:${bCss};padding:8px 10px">Data ${r + 1}.${c + 1}</td>`;
        }
        html += `</tr>`;
      }
      html += `</tbody></table><p><br></p>`;
      onInsertTableHtml(html);
    }
    closePopover();
  };

  return (
    <div className={isControlled ? '' : 'relative inline-block'}>
      {!isControlled && (
        <button
          type="button"
          data-testid="docs-table-grid-picker-btn"
          onClick={() => setInternalOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 cursor-pointer"
        >
          <Table className="w-3.5 h-3.5 text-blue-600" />
          <span>{lang === 'id' ? 'Tabel (Grid 20×20)' : 'Table (20×20 Grid)'}</span>
        </button>
      )}

      {open && (
        <div
          data-testid="docs-table-grid-popover"
          className="absolute left-0 top-full mt-1.5 z-50 w-[340px] p-3 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-xl space-y-2.5"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-100">
            <span>
              {lang === 'id' ? 'Pilih Ukuran Tabel:' : 'Select Table Size:'}{' '}
              <span className="font-mono text-blue-600 dark:text-blue-400">
                {hoverCols} × {hoverRows}
              </span>
            </span>
            <button
              type="button"
              onClick={closePopover}
              className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 20 x 20 Interactive Grid */}
          <div
            className="grid gap-[2px] p-1.5 bg-slate-50 dark:bg-[#0B0D11] rounded-lg border border-slate-200 dark:border-[#232732] select-none"
            style={{ gridTemplateColumns: `repeat(${maxGrid}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: maxGrid * maxGrid }).map((_, idx) => {
              const r = Math.floor(idx / maxGrid) + 1;
              const c = (idx % maxGrid) + 1;
              const active = r <= hoverRows && c <= hoverCols;
              return (
                <button
                  key={idx}
                  type="button"
                  data-testid={r === 3 && c === 4 ? 'table-grid-cell-3x4' : undefined}
                  onMouseEnter={() => {
                    setHoverRows(r);
                    setHoverCols(c);
                  }}
                  onClick={() => handleCreateTable(r, c)}
                  aria-label={`${c} x ${r}`}
                  className={`w-3.5 h-3.5 rounded-[2px] border transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-500/30 border-blue-600 dark:bg-blue-500/40 dark:border-blue-400'
                      : 'bg-white dark:bg-[#161A24] border-slate-300 dark:border-[#2A3040]'
                  }`}
                />
              );
            })}
          </div>

          {/* Border Thickness & Style Options */}
          <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-200 dark:border-[#232732] text-[11px]">
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">
                {lang === 'id' ? 'Tebal Garis' : 'Border Width'}
              </label>
              <select
                value={borderWidthPx}
                onChange={(e) => setBorderWidthPx(Number(e.target.value))}
                className="w-full px-1.5 py-1 rounded bg-slate-50 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono"
              >
                {[1, 2, 3, 4, 6].map((px) => (
                  <option key={px} value={px}>
                    {px}px
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">
                {lang === 'id' ? 'Gaya Garis' : 'Border Style'}
              </label>
              <select
                value={borderStyle}
                onChange={(e) => setBorderStyle(e.target.value as DocBorderStyle)}
                className="w-full px-1.5 py-1 rounded bg-slate-50 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
              >
                <option value="solid">Solid (───)</option>
                <option value="dashed">Dashed (- - -)</option>
                <option value="dotted">Dotted (····)</option>
                <option value="double">Double (═══)</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-slate-500 mb-0.5">
                {lang === 'id' ? 'Warna Header' : 'Header Color'}
              </label>
              <div className="flex items-center gap-1">
                <input
                  type="color"
                  value={headerBg}
                  onChange={(e) => setHeaderBg(e.target.value)}
                  className="w-6 h-6 rounded cursor-pointer border-0"
                  title="Warna Latar Header"
                />
                <input
                  type="color"
                  value={borderColor}
                  onChange={(e) => setBorderColor(e.target.value)}
                  className="w-6 h-6 rounded cursor-pointer border-0"
                  title="Warna Garis Tabel"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 2. CONTEXTUAL TABLE SETTINGS BAR (When cursor is inside a <table>)
 * ============================================================================ */
interface ContextualTableToolbarProps {
  lang: Language;
  activeCell: HTMLTableCellElement;
  onMutateDom: () => void;
  onClose: () => void;
}

export function ContextualTableToolbar({
  lang,
  activeCell,
  onMutateDom,
  onClose,
}: ContextualTableToolbarProps) {
  const table = activeCell.closest('table') as HTMLTableElement | null;
  if (!table) return null;

  const applyCellBg = (color: string) => {
    activeCell.style.backgroundColor = color;
    onMutateDom();
  };

  const applyRowBg = (color: string) => {
    const tr = activeCell.closest('tr');
    if (!tr) return;
    Array.from(tr.cells).forEach((cell) => {
      cell.style.backgroundColor = color;
    });
    onMutateDom();
  };

  const applyColBg = (color: string) => {
    const colIdx = activeCell.cellIndex;
    Array.from(table.rows).forEach((row) => {
      if (row.cells[colIdx]) {
        row.cells[colIdx].style.backgroundColor = color;
      }
    });
    onMutateDom();
  };

  const applyTableBorder = (widthPx: number, style: DocBorderStyle, color: string) => {
    const bCss = `${widthPx}px ${style} ${color}`;
    table.style.border = bCss;
    table.setAttribute('data-vz-border-width', String(widthPx));
    table.setAttribute('data-vz-border-style', style);
    table.setAttribute('data-vz-border-color', color);
    table.querySelectorAll<HTMLElement>('th, td').forEach((cell) => {
      cell.style.border = bCss;
    });
    onMutateDom();
  };

  const addRowBelow = () => {
    const tr = activeCell.closest('tr');
    if (!tr) return;
    const newRow = tr.cloneNode(true) as HTMLTableRowElement;
    Array.from(newRow.cells).forEach((c, i) => {
      c.textContent = `Data ${ i + 1 }`;
    });
    tr.insertAdjacentElement('afterend', newRow);
    onMutateDom();
  };

  const addColRight = () => {
    const colIdx = activeCell.cellIndex;
    const bWidth = table.getAttribute('data-vz-border-width') || '1';
    const bStyle = table.getAttribute('data-vz-border-style') || 'solid';
    const bColor = table.getAttribute('data-vz-border-color') || '#cbd5e1';
    const bCss = `${bWidth}px ${bStyle} ${bColor}`;
    Array.from(table.rows).forEach((row, rIdx) => {
      const refCell = row.cells[colIdx] || row.cells[row.cells.length - 1];
      const isHeader = refCell?.tagName === 'TH' || rIdx === 0;
      const cell = document.createElement(isHeader ? 'th' : 'td');
      cell.style.border = bCss;
      cell.style.padding = '8px 10px';
      if (isHeader) {
        cell.style.background = '#f1f5f9';
        cell.style.fontWeight = '600';
        cell.textContent = `Kolom Baru`;
      } else {
        cell.textContent = `Data`;
      }
      if (refCell) {
        refCell.insertAdjacentElement('afterend', cell);
      } else {
        row.appendChild(cell);
      }
    });
    onMutateDom();
  };

  const deleteRow = () => {
    const tr = activeCell.closest('tr');
    if (!tr) return;
    if (table.rows.length <= 1) {
      table.remove();
      onClose();
    } else {
      tr.remove();
    }
    onMutateDom();
  };

  const deleteCol = () => {
    const colIdx = activeCell.cellIndex;
    const firstRow = table.rows[0];
    if (!firstRow || firstRow.cells.length <= 1) {
      table.remove();
      onClose();
    } else {
      Array.from(table.rows).forEach((row) => {
        if (row.cells[colIdx]) row.cells[colIdx].remove();
      });
    }
    onMutateDom();
  };

  const curWidth = Number(table.getAttribute('data-vz-border-width') || 1);
  const curStyle = (table.getAttribute('data-vz-border-style') || 'solid') as DocBorderStyle;
  const curColor = table.getAttribute('data-vz-border-color') || '#cbd5e1';

  return (
    <div
      data-testid="docs-contextual-table-toolbar"
      className="mx-auto mb-2 max-w-[816px] px-3 py-1.5 rounded-xl bg-blue-50/90 dark:bg-[#171C28] border border-blue-200 dark:border-blue-500/30 flex flex-wrap items-center justify-between gap-2 text-[11px] shadow-xs no-print"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-blue-800 dark:text-blue-300 flex items-center gap-1">
          <Table className="w-3.5 h-3.5" />
          <span>{lang === 'id' ? 'Pengaturan Tabel:' : 'Table Settings:'}</span>
        </span>

        <label className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300">
          <span>{lang === 'id' ? 'Sel' : 'Cell'}</span>
          <input
            type="color"
            defaultValue="#ffffff"
            onChange={(e) => applyCellBg(e.target.value)}
            className="w-5 h-5 rounded cursor-pointer border-0"
          />
        </label>

        <label className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300">
          <span>{lang === 'id' ? 'Baris' : 'Row'}</span>
          <input
            type="color"
            defaultValue="#f8fafc"
            onChange={(e) => applyRowBg(e.target.value)}
            className="w-5 h-5 rounded cursor-pointer border-0"
          />
        </label>

        <label className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300">
          <span>{lang === 'id' ? 'Kolom' : 'Col'}</span>
          <input
            type="color"
            defaultValue="#f1f5f9"
            onChange={(e) => applyColBg(e.target.value)}
            className="w-5 h-5 rounded cursor-pointer border-0"
          />
        </label>

        <div className="h-3.5 w-px bg-blue-200 dark:bg-blue-800" />

        <select
          aria-label="Tebal Garis Tabel"
          value={curWidth}
          onChange={(e) => applyTableBorder(Number(e.target.value), curStyle, curColor)}
          className="px-1.5 py-0.5 rounded bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] font-mono"
        >
          {[1, 2, 3, 4, 6].map((px) => (
            <option key={px} value={px}>
              {px}px
            </option>
          ))}
        </select>

        <select
          aria-label="Gaya Garis Tabel"
          value={curStyle}
          onChange={(e) => applyTableBorder(curWidth, e.target.value as DocBorderStyle, curColor)}
          className="px-1.5 py-0.5 rounded bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732]"
        >
          <option value="solid">Solid</option>
          <option value="dashed">Dashed</option>
          <option value="dotted">Dotted</option>
          <option value="double">Double</option>
        </select>

        <input
          type="color"
          value={curColor}
          onChange={(e) => applyTableBorder(curWidth, curStyle, e.target.value)}
          title="Warna Garis Tabel"
          className="w-5 h-5 rounded cursor-pointer border-0"
        />

        <div className="h-3.5 w-px bg-blue-200 dark:bg-blue-800" />

        <button
          type="button"
          onClick={addRowBelow}
          className="px-2 py-0.5 rounded bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] hover:border-blue-500 font-medium cursor-pointer"
        >
          + {lang === 'id' ? 'Baris' : 'Row'}
        </button>
        <button
          type="button"
          onClick={addColRight}
          className="px-2 py-0.5 rounded bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] hover:border-blue-500 font-medium cursor-pointer"
        >
          + {lang === 'id' ? 'Kolom' : 'Col'}
        </button>
        <button
          type="button"
          onClick={deleteRow}
          className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-100 cursor-pointer"
        >
          - {lang === 'id' ? 'Baris' : 'Row'}
        </button>
        <button
          type="button"
          onClick={deleteCol}
          className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-100 cursor-pointer"
        >
          - {lang === 'id' ? 'Kolom' : 'Col'}
        </button>
      </div>

      <button
        type="button"
        onClick={onClose}
        className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

/* ============================================================================
 * 3. CONTEXTUAL PICTURES / IMAGE 8-HANDLE TRANSFORM & HYPERLINK TOOLBAR
 * ============================================================================ */
export type ImageTransformMode = 'resize' | 'skew_trapezoid' | 'free_corner';

interface ContextualPictureToolbarProps {
  lang: Language;
  figureEl: HTMLElement;
  transformMode: ImageTransformMode;
  onChangeTransformMode: (m: ImageTransformMode) => void;
  onMutateDom: () => void;
  onClose: () => void;
}

export function ContextualPictureToolbar({
  lang,
  figureEl,
  transformMode,
  onChangeTransformMode,
  onMutateDom,
  onClose,
}: ContextualPictureToolbarProps) {
  const img = figureEl.querySelector('img') as HTMLImageElement | null;
  const [hrefInput, setHrefInput] = useState(
    () => figureEl.getAttribute('data-vz-img-href') || ''
  );
  const [widthPx, setWidthPx] = useState(() =>
    Number(figureEl.getAttribute('data-vz-img-w') || img?.clientWidth || 420)
  );
  const [heightPx, setHeightPx] = useState(() =>
    Number(figureEl.getAttribute('data-vz-img-h') || img?.clientHeight || 260)
  );
  const [skewX, setSkewX] = useState(() =>
    Number(figureEl.getAttribute('data-vz-img-skewx') || 0)
  );
  const [skewY, setSkewY] = useState(() =>
    Number(figureEl.getAttribute('data-vz-img-skewy') || 0)
  );
  const [borderWidth, setBorderWidth] = useState(() =>
    Number(figureEl.getAttribute('data-vz-img-bw') || 0)
  );
  const [borderStyle, setBorderStyle] = useState<DocBorderStyle>(
    () => (figureEl.getAttribute('data-vz-img-bs') as DocBorderStyle) || 'solid'
  );
  const [borderColor, setBorderColor] = useState(
    () => figureEl.getAttribute('data-vz-img-bc') || '#2563eb'
  );
  const [cornerDistort, setCornerDistort] = useState(() => {
    const raw = figureEl.getAttribute('data-vz-img-distort') || '0,0,100,0,100,100,0,100';
    const nums = raw.split(',').map((n) => Number(n));
    return nums.length === 8 ? nums : [0, 0, 100, 0, 100, 100, 0, 100];
  });

  const syncImageTransformStyles = (
    nextW = widthPx,
    nextH = heightPx,
    nextSkewX = skewX,
    nextSkewY = skewY,
    nextBw = borderWidth,
    nextBs = borderStyle,
    nextBc = borderColor,
    nextDistort = cornerDistort
  ) => {
    if (!img) return;
    figureEl.setAttribute('data-vz-img-w', String(nextW));
    figureEl.setAttribute('data-vz-img-h', String(nextH));
    figureEl.setAttribute('data-vz-img-skewx', String(nextSkewX));
    figureEl.setAttribute('data-vz-img-skewy', String(nextSkewY));
    figureEl.setAttribute('data-vz-img-bw', String(nextBw));
    figureEl.setAttribute('data-vz-img-bs', nextBs);
    figureEl.setAttribute('data-vz-img-bc', nextBc);
    const distortStr = nextDistort.join(',');
    figureEl.setAttribute('data-vz-img-distort', distortStr);

    img.style.width = `${nextW}px`;
    img.style.height = `${nextH}px`;
    img.style.objectFit = 'cover';
    img.style.transform =
      nextSkewX || nextSkewY ? `skew(${nextSkewX}deg, ${nextSkewY}deg)` : '';
    img.style.border = nextBw > 0 ? `${nextBw}px ${nextBs} ${nextBc}` : '';

    const isDefaultCorners = distortStr === '0,0,100,0,100,100,0,100';
    if (!isDefaultCorners) {
      const [x1, y1, x2, y2, x3, y3, x4, y4] = nextDistort;
      img.style.clipPath = `polygon(${x1}% ${y1}%, ${x2}% ${y2}%, ${x3}% ${y3}%, ${x4}% ${y4}%)`;
    } else {
      img.style.clipPath = '';
    }
    onMutateDom();
  };

  const handleApplyHref = () => {
    const clean = hrefInput.trim();
    if (clean) {
      figureEl.setAttribute('data-vz-img-href', clean);
    } else {
      figureEl.removeAttribute('data-vz-img-href');
    }
    onMutateDom();
  };

  const handleMoveBlock = (dir: -1 | 1) => {
    const sibling =
      dir === -1 ? figureEl.previousElementSibling : figureEl.nextElementSibling;
    if (!sibling) return;
    if (dir === -1) {
      sibling.insertAdjacentElement('beforebegin', figureEl);
    } else {
      sibling.insertAdjacentElement('afterend', figureEl);
    }
    onMutateDom();
  };

  return (
    <div
      data-testid="docs-contextual-picture-toolbar"
      className="mx-auto mb-2 max-w-[816px] p-2.5 rounded-xl bg-indigo-50/95 dark:bg-[#171B29] border border-indigo-200 dark:border-indigo-500/30 space-y-2 text-[11px] shadow-sm no-print"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-indigo-900 dark:text-indigo-200">
            {lang === 'id' ? 'Alat Gambar (8 Titik):' : 'Picture Tools (8 Handles):'}
          </span>
          {(
            [
              {
                id: 'resize',
                label: lang === 'id' ? '1. Ubah Ukuran (8 Titik)' : '1. Normal Resize',
              },
              {
                id: 'skew_trapezoid',
                label:
                  lang === 'id'
                    ? '2. Miring / Trapesium / Jajar Genjang'
                    : '2. Skew / Trapezoid',
              },
              {
                id: 'free_corner',
                label:
                  lang === 'id'
                    ? '3. Distorsi Sudut Bebas (4 Sudut)'
                    : '3. Free Corner Distortion',
              },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              data-testid={`docs-img-mode-${m.id}`}
              onClick={() => onChangeTransformMode(m.id)}
              className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer transition-colors ${
                transformMode === m.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white dark:bg-[#0E1117] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#232732]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => handleMoveBlock(-1)}
            title={lang === 'id' ? 'Geser Gambar ke Atas' : 'Move Image Up'}
            className="p-1 rounded bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] hover:border-indigo-500 cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleMoveBlock(1)}
            title={lang === 'id' ? 'Geser Gambar ke Bawah' : 'Move Image Down'}
            className="p-1 rounded bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] hover:border-indigo-500 cursor-pointer"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Mode-specific controls + Frame Border + Hyperlink */}
      <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-indigo-200/70 dark:border-indigo-900/50">
        {transformMode === 'resize' && (
          <div className="flex items-center gap-1.5 font-mono">
            <span>W:</span>
            <input
              type="number"
              min={60}
              max={760}
              value={widthPx}
              onChange={(e) => {
                const w = Number(e.target.value);
                setWidthPx(w);
                syncImageTransformStyles(w, heightPx);
              }}
              className="w-16 px-1.5 py-0.5 rounded bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732]"
            />
            <span>H:</span>
            <input
              type="number"
              min={60}
              max={760}
              value={heightPx}
              onChange={(e) => {
                const h = Number(e.target.value);
                setHeightPx(h);
                syncImageTransformStyles(widthPx, h);
              }}
              className="w-16 px-1.5 py-0.5 rounded bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732]"
            />
            <span className="text-slate-400">px</span>
          </div>
        )}

        {transformMode === 'skew_trapezoid' && (
          <div className="flex flex-wrap items-center gap-2 font-mono">
            <label className="inline-flex items-center gap-1">
              <span>Skew X: {skewX}°</span>
              <input
                type="range"
                min={-35}
                max={35}
                value={skewX}
                onChange={(e) => {
                  const sx = Number(e.target.value);
                  setSkewX(sx);
                  syncImageTransformStyles(widthPx, heightPx, sx, skewY);
                }}
                className="w-20"
              />
            </label>
            <label className="inline-flex items-center gap-1">
              <span>Skew Y: {skewY}°</span>
              <input
                type="range"
                min={-35}
                max={35}
                value={skewY}
                onChange={(e) => {
                  const sy = Number(e.target.value);
                  setSkewY(sy);
                  syncImageTransformStyles(widthPx, heightPx, skewX, sy);
                }}
                className="w-20"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                const trap = [12, 0, 88, 0, 100, 100, 0, 100];
                setCornerDistort(trap);
                syncImageTransformStyles(
                  widthPx,
                  heightPx,
                  skewX,
                  skewY,
                  borderWidth,
                  borderStyle,
                  borderColor,
                  trap
                );
              }}
              className="px-2 py-0.5 rounded bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] hover:border-indigo-500 cursor-pointer"
            >
              Trapesium
            </button>
            <button
              type="button"
              onClick={() => {
                setSkewX(0);
                setSkewY(0);
                const def = [0, 0, 100, 0, 100, 100, 0, 100];
                setCornerDistort(def);
                syncImageTransformStyles(
                  widthPx,
                  heightPx,
                  0,
                  0,
                  borderWidth,
                  borderStyle,
                  borderColor,
                  def
                );
              }}
              className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 cursor-pointer"
            >
              Reset
            </button>
          </div>
        )}

        {transformMode === 'free_corner' && (
          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
            <span className="text-indigo-700 dark:text-indigo-300">
              {lang === 'id'
                ? 'Tarik 4 titik sudut gambar atau geser:'
                : 'Drag 4 corner handles or adjust:'}
            </span>
            {(['NW-X', 'NE-X', 'SE-X', 'SW-X'] as const).map((lbl, idx) => {
              const arrIdx = idx * 2;
              return (
                <label key={lbl} className="inline-flex items-center gap-1">
                  <span>{lbl}:</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={cornerDistort[arrIdx]}
                    onChange={(e) => {
                      const next = [...cornerDistort];
                      next[arrIdx] = Math.max(0, Math.min(100, Number(e.target.value)));
                      setCornerDistort(next);
                      syncImageTransformStyles(
                        widthPx,
                        heightPx,
                        skewX,
                        skewY,
                        borderWidth,
                        borderStyle,
                        borderColor,
                        next
                      );
                    }}
                    className="w-12 px-1 py-0.5 rounded bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732]"
                  />
                </label>
              );
            })}
          </div>
        )}

        <div className="h-3.5 w-px bg-indigo-200 dark:bg-indigo-800" />

        {/* Frame Border Thickness & Style */}
        <div className="flex items-center gap-1">
          <span>{lang === 'id' ? 'Bingkai:' : 'Frame:'}</span>
          <select
            value={borderWidth}
            onChange={(e) => {
              const bw = Number(e.target.value);
              setBorderWidth(bw);
              syncImageTransformStyles(widthPx, heightPx, skewX, skewY, bw, borderStyle, borderColor);
            }}
            className="px-1.5 py-0.5 rounded bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] font-mono"
          >
            {[0, 1, 2, 3, 4, 6, 8].map((px) => (
              <option key={px} value={px}>
                {px}px
              </option>
            ))}
          </select>
          <select
            value={borderStyle}
            onChange={(e) => {
              const bs = e.target.value as DocBorderStyle;
              setBorderStyle(bs);
              syncImageTransformStyles(widthPx, heightPx, skewX, skewY, borderWidth, bs, borderColor);
            }}
            className="px-1.5 py-0.5 rounded bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732]"
          >
            <option value="solid">Solid</option>
            <option value="dashed">Dashed</option>
            <option value="dotted">Dotted</option>
            <option value="double">Double</option>
          </select>
          <input
            type="color"
            value={borderColor}
            onChange={(e) => {
              const bc = e.target.value;
              setBorderColor(bc);
              syncImageTransformStyles(widthPx, heightPx, skewX, skewY, borderWidth, borderStyle, bc);
            }}
            className="w-5 h-5 rounded cursor-pointer border-0"
          />
        </div>

        <div className="h-3.5 w-px bg-indigo-200 dark:bg-indigo-800" />

        {/* Clickable Image Hyperlink (rendered blue & clickable in Print & PDF) */}
        <div className="flex items-center gap-1 flex-1 min-w-[200px]">
          <Link2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <input
            type="url"
            data-testid="docs-picture-hyperlink-input"
            value={hrefInput}
            onChange={(e) => setHrefInput(e.target.value)}
            placeholder={
              lang === 'id'
                ? 'Tautan klik gambar (https://... aktif di PDF)'
                : 'Image click link (https://... active in PDF)'
            }
            className="flex-1 px-2 py-0.5 rounded bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] font-mono text-[11px]"
          />
          <button
            type="button"
            data-testid="docs-picture-hyperlink-save-btn"
            onClick={handleApplyHref}
            className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
          >
            {lang === 'id' ? 'Pasang Link' : 'Set Link'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. INTERACTIVE HORIZONTAL RULER (Google Docs Style, Toggleable)
 * ============================================================================ */
interface InteractivePaperRulerProps {
  lang?: Language;
  pageLayout?: DocPageLayoutConfig;
  onUpdatePageLayout?: (patch: Partial<DocPageLayoutConfig>) => void;
  paperWidthMm?: number;
  leftMarginMm?: number;
  rightMarginMm?: number;
  firstLineIndentMm?: number;
  onChangeLeftMargin?: (left: number) => void;
  onChangeRightMargin?: (right: number) => void;
  onChangeFirstLineIndent?: (indent: number) => void;
  className?: string;
}

export function InteractivePaperRuler({
  lang = 'id',
  pageLayout,
  onUpdatePageLayout,
  paperWidthMm,
  leftMarginMm: propLeftMarginMm,
  rightMarginMm: propRightMarginMm,
  firstLineIndentMm: propFirstLineIndentMm,
  onChangeLeftMargin,
  onChangeRightMargin,
  onChangeFirstLineIndent,
  className = 'mx-auto mb-2 max-w-[816px]',
}: InteractivePaperRulerProps) {
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const [unit] = useMeasurementUnit();
  const customMargins: DocCustomMarginsMm = pageLayout?.customMarginsMm || {
    top: 25.4,
    bottom: 25.4,
    left: 25.4,
    right: 25.4,
    unit: 'mm',
  };
  const leftMarginMm =
    propLeftMarginMm ??
    (pageLayout?.margins === 'narrow'
      ? 12.7
      : pageLayout?.margins === 'wide'
      ? 31.8
      : pageLayout?.margins === 'custom'
      ? customMargins.left
      : 25.4);
  const rightMarginMm =
    propRightMarginMm ??
    (pageLayout?.margins === 'narrow'
      ? 12.7
      : pageLayout?.margins === 'wide'
      ? 31.8
      : pageLayout?.margins === 'custom'
      ? customMargins.right
      : 25.4);
  const firstLineIndentMm = propFirstLineIndentMm ?? (pageLayout?.firstLineIndentMm || 0);

  const totalMm =
    paperWidthMm ||
    (pageLayout?.orientation === 'landscape'
      ? pageLayout?.paperSize === 'a3'
        ? 420
        : pageLayout?.paperSize === 'legal'
        ? 356
        : 297
      : pageLayout?.paperSize === 'a3'
      ? 297
      : 210);
  const rulerScale = buildRulerTicks(totalMm, unit);
  const leftPct = Math.max(2, Math.min(40, (leftMarginMm / totalMm) * 100));
  const rightPct = Math.max(2, Math.min(40, (rightMarginMm / totalMm) * 100));
  const indentPct = Math.max(
    leftPct,
    Math.min(75, leftPct + (firstLineIndentMm / totalMm) * 100)
  );

  const handleRulerDrag = (
    kind: 'left' | 'right' | 'indent',
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    const bar = rulerRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();

    const onMove = (ev: PointerEvent) => {
      const relX = Math.max(0, Math.min(rect.width, ev.clientX - rect.left));
      const mm = Math.round((relX / rect.width) * totalMm);
      if (kind === 'left') {
        const clamped = Math.max(5, Math.min(70, mm));
        onChangeLeftMargin?.(clamped);
        onUpdatePageLayout?.({
          margins: 'custom',
          customMarginsMm: { ...customMargins, left: clamped },
        });
      } else if (kind === 'right') {
        const fromRightMm = Math.max(5, Math.min(70, totalMm - mm));
        onChangeRightMargin?.(fromRightMm);
        onUpdatePageLayout?.({
          margins: 'custom',
          customMarginsMm: { ...customMargins, right: fromRightMm },
        });
      } else {
        const indentMm = Math.max(0, Math.min(60, mm - leftMarginMm));
        onChangeFirstLineIndent?.(indentMm);
        onUpdatePageLayout?.({ firstLineIndentMm: indentMm });
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      ref={rulerRef}
      data-testid="docs-interactive-ruler"
      data-ruler-unit={unit}
      className={`relative h-6 rounded-md bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] select-none overflow-hidden no-print shadow-2xs ${className}`}
      title={
        lang === 'id'
          ? `Garis Mistar (${rulerScale.unitLabel}): Geser segitiga biru untuk mengatur Margin Kiri (${formatLengthFromMm(leftMarginMm, unit)}), Inden (${formatLengthFromMm(firstLineIndentMm, unit)}), dan Margin Kanan (${formatLengthFromMm(rightMarginMm, unit)})`
          : `Interactive Ruler (${rulerScale.unitLabel}): Drag blue markers for Left Margin (${formatLengthFromMm(leftMarginMm, unit)}), First-Line Indent, and Right Margin (${formatLengthFromMm(rightMarginMm, unit)})`
      }
    >
      {/* Shaded Left/Right Margin Zones */}
      <div
        className="absolute inset-y-0 left-0 bg-slate-200/70 dark:bg-slate-800/70"
        style={{ width: `${leftPct}%` }}
      />
      <div
        className="absolute inset-y-0 right-0 bg-slate-200/70 dark:bg-slate-800/70"
        style={{ width: `${rightPct}%` }}
      />

      {/* Dynamic Unit Ticks (cm / mm / in) */}
      <div className="relative h-full flex items-end justify-between px-2 font-mono text-[9px] text-slate-400">
        {rulerScale.ticks.map((tick) => (
          <div key={tick.index} className="flex flex-col items-center">
            {tick.showLabel && <span>{tick.label}</span>}
            <div className="w-px h-1.5 bg-slate-300 dark:bg-slate-600" />
          </div>
        ))}
      </div>

      {/* Left Margin Marker */}
      <button
        type="button"
        onPointerDown={(e) => handleRulerDrag('left', e)}
        style={{ left: `${leftPct}%` }}
        title={`Margin Kiri: ${formatLengthFromMm(leftMarginMm, unit)}`}
        aria-label="Left Margin Marker"
        className="absolute bottom-0 -translate-x-1/2 w-3 h-3 bg-blue-600 hover:bg-blue-700 text-white rounded-t-xs cursor-ew-resize touch-none"
      />

      {/* First-Line Indent Marker */}
      <button
        type="button"
        onPointerDown={(e) => handleRulerDrag('indent', e)}
        style={{ left: `${indentPct}%` }}
        title={`Inden Baris Pertama: ${formatLengthFromMm(firstLineIndentMm, unit)}`}
        aria-label="First-Line Indent Marker"
        className="absolute top-0 -translate-x-1/2 w-3 h-2.5 bg-indigo-500 hover:bg-indigo-600 rounded-b-xs cursor-ew-resize touch-none"
      />

      {/* Right Margin Marker */}
      <button
        type="button"
        onPointerDown={(e) => handleRulerDrag('right', e)}
        style={{ right: `${rightPct}%` }}
        title={`Margin Kanan: ${formatLengthFromMm(rightMarginMm, unit)}`}
        aria-label="Right Margin Marker"
        className="absolute bottom-0 translate-x-1/2 w-3 h-3 bg-blue-600 hover:bg-blue-700 text-white rounded-t-xs cursor-ew-resize touch-none"
      />
    </div>
  );
}

/* ============================================================================
 * 4B. INTERACTIVE VERTICAL LEFT RULER (Full-Height Stretch + Mobile Portrait Fix)
 * ============================================================================ */
interface InteractiveVerticalPaperRulerProps {
  lang?: Language;
  pageLayout?: DocPageLayoutConfig;
  onUpdatePageLayout?: (patch: Partial<DocPageLayoutConfig>) => void;
  heightPx?: number;
  paperHeightMm?: number;
  topMarginMm?: number;
  bottomMarginMm?: number;
  displayHeightPx?: number;
  onChangeTopMargin?: (top: number) => void;
  onChangeBottomMargin?: (bottom: number) => void;
  className?: string;
}

export function InteractiveVerticalPaperRuler({
  lang = 'id',
  pageLayout,
  onUpdatePageLayout,
  heightPx = 720,
  paperHeightMm,
  topMarginMm: propTopMarginMm,
  bottomMarginMm: propBottomMarginMm,
  displayHeightPx,
  onChangeTopMargin,
  onChangeBottomMargin,
  className = '',
}: InteractiveVerticalPaperRulerProps) {
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const [unit] = useMeasurementUnit();
  const effectiveMinHeightPx = displayHeightPx ?? heightPx;
  const [measuredHeightPx, setMeasuredHeightPx] = useState<number>(effectiveMinHeightPx);

  useEffect(() => {
    const el = rulerRef.current;
    if (!el) return;
    const syncHeight = () => {
      const nextH = Math.round(el.getBoundingClientRect().height);
      if (nextH > 0) {
        setMeasuredHeightPx((prev) => (Math.abs(prev - nextH) > 4 ? nextH : prev));
      }
    };
    syncHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [effectiveMinHeightPx]);

  const customMargins: DocCustomMarginsMm = pageLayout?.customMarginsMm || {
    top: 25.4,
    bottom: 25.4,
    left: 25.4,
    right: 25.4,
    unit: 'mm',
  };
  const topMarginMm =
    propTopMarginMm ??
    (pageLayout?.margins === 'narrow'
      ? 12.7
      : pageLayout?.margins === 'wide'
      ? 31.8
      : pageLayout?.margins === 'custom'
      ? customMargins.top
      : 25.4);
  const bottomMarginMm =
    propBottomMarginMm ??
    (pageLayout?.margins === 'narrow'
      ? 12.7
      : pageLayout?.margins === 'wide'
      ? 31.8
      : pageLayout?.margins === 'custom'
      ? customMargins.bottom
      : 25.4);

  const baseHeightMm =
    paperHeightMm ??
    (pageLayout?.paperSize === 'letter'
      ? 279
      : pageLayout?.paperSize === 'legal'
      ? 356
      : pageLayout?.paperSize === 'f4'
      ? 330
      : pageLayout?.paperSize === 'a3'
      ? 420
      : 297);
  const singlePageMm = pageLayout?.orientation === 'landscape' ? 210 : baseHeightMm;

  // Scale ticks dynamically so the vertical ruler runs cleanly from the very top
  // to the very bottom of tall portrait papers (especially on narrow mobile viewports).
  const basePagePx = Math.max(effectiveMinHeightPx, 720);
  const actualHeightPx = Math.max(effectiveMinHeightPx, measuredHeightPx);
  const pageScaleMultiplier = Math.max(1, actualHeightPx / basePagePx);
  const scaledTotalMm = Math.min(1800, Math.max(singlePageMm, Math.round(singlePageMm * pageScaleMultiplier)));
  const verticalScale = buildRulerTicks(scaledTotalMm, unit, singlePageMm);

  // Keep margin markers anchored proportionally to single-page height (not bloated across multi-page height)
  const topMarginPx = Math.round(
    Math.max(14, Math.min(actualHeightPx * 0.32, (topMarginMm / singlePageMm) * basePagePx))
  );
  const bottomMarginPx = Math.round(
    Math.max(14, Math.min(actualHeightPx * 0.32, (bottomMarginMm / singlePageMm) * basePagePx))
  );

  const handleVerticalDrag = (
    kind: 'top' | 'bottom',
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    const bar = rulerRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();

    const onMove = (ev: PointerEvent) => {
      if (kind === 'top') {
        const relY = Math.max(0, Math.min(basePagePx, ev.clientY - rect.top));
        const mm = Math.round((relY / basePagePx) * singlePageMm);
        const clamped = Math.max(5, Math.min(80, mm));
        onChangeTopMargin?.(clamped);
        onUpdatePageLayout?.({
          margins: 'custom',
          customMarginsMm: { ...customMargins, top: clamped },
        });
      } else {
        const fromBottomPx = Math.max(0, Math.min(basePagePx, rect.bottom - ev.clientY));
        const mm = Math.round((fromBottomPx / basePagePx) * singlePageMm);
        const clamped = Math.max(5, Math.min(80, mm));
        onChangeBottomMargin?.(clamped);
        onUpdatePageLayout?.({
          margins: 'custom',
          customMarginsMm: { ...customMargins, bottom: clamped },
        });
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      ref={rulerRef}
      data-testid="docs-interactive-vertical-ruler"
      data-ruler-height-px={actualHeightPx}
      data-ruler-unit={unit}
      style={{ minHeight: `${effectiveMinHeightPx}px` }}
      className={`relative w-6 shrink-0 self-stretch rounded-md bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] select-none overflow-hidden no-print shadow-2xs ${className}`}
      title={
        lang === 'id'
          ? `Mistar Vertikal (${verticalScale.unitLabel}): Geser penanda biru untuk mengatur Margin Atas (${formatLengthFromMm(topMarginMm, unit)}) dan Margin Bawah (${formatLengthFromMm(bottomMarginMm, unit)})`
          : `Vertical Left Ruler (${verticalScale.unitLabel}): Drag blue markers for Top Margin (${formatLengthFromMm(topMarginMm, unit)}) and Bottom Margin (${formatLengthFromMm(bottomMarginMm, unit)})`
      }
    >
      {/* Shaded Top & Bottom Margin Zones */}
      <div
        className="absolute inset-x-0 top-0 bg-slate-200/70 dark:bg-slate-800/70"
        style={{ height: `${topMarginPx}px` }}
      />
      <div
        className="absolute inset-x-0 bottom-0 bg-slate-200/70 dark:bg-slate-800/70"
        style={{ height: `${bottomMarginPx}px` }}
      />

      {/* Full-Height Continuous Vertical Ticks (cm / mm / in) */}
      <div className="relative h-full w-full flex flex-col justify-between py-1.5 font-mono text-[8px] text-slate-400">
        {verticalScale.ticks.map((tick) => (
          <div key={tick.index} className="flex items-center justify-end pr-0.5 gap-0.5 leading-none">
            {tick.showLabel && (
              <span className={tick.isPageBoundary ? 'text-blue-600 dark:text-blue-400 font-bold' : ''}>
                {tick.label}
              </span>
            )}
            <div
              className={
                tick.isPageBoundary
                  ? 'h-[1.5px] w-2.5 bg-blue-500/80'
                  : 'h-px w-1.5 bg-slate-300 dark:bg-slate-600'
              }
            />
          </div>
        ))}
      </div>

      {/* Top Margin Marker */}
      <button
        type="button"
        data-testid="vertical-ruler-top-margin-handle"
        onPointerDown={(e) => handleVerticalDrag('top', e)}
        style={{ top: `${topMarginPx}px` }}
        title={`Margin Atas: ${formatLengthFromMm(topMarginMm, unit)}`}
        aria-label="Top Margin Marker"
        className="absolute right-0 -translate-y-1/2 w-3.5 h-3 bg-blue-600 hover:bg-blue-700 text-white rounded-l-xs cursor-ns-resize shadow-2xs touch-none"
      />

      {/* Bottom Margin Marker */}
      <button
        type="button"
        data-testid="vertical-ruler-bottom-margin-handle"
        onPointerDown={(e) => handleVerticalDrag('bottom', e)}
        style={{ bottom: `${bottomMarginPx}px` }}
        title={`Margin Bawah: ${formatLengthFromMm(bottomMarginMm, unit)}`}
        aria-label="Bottom Margin Marker"
        className="absolute right-0 translate-y-1/2 w-3.5 h-3 bg-blue-600 hover:bg-blue-700 text-white rounded-l-xs cursor-ns-resize shadow-2xs touch-none"
      />
    </div>
  );
}

/* ============================================================================
 * 5. CROSS-APP DIAGRAM, CHART & STATISTICS EMBED MODAL (VZ Suite 17 Apps)
 * ============================================================================ */
interface CrossAppEmbedModalProps {
  open: boolean;
  lang: Language;
  allDocuments: DeskDocument[];
  onInsertEmbedHtml: (html: string) => void;
  onClose: () => void;
}

export function CrossAppEmbedModal({
  open,
  lang,
  allDocuments,
  onInsertEmbedHtml,
  onClose,
}: CrossAppEmbedModalProps) {
  const [quickChartType, setQuickChartType] = useState<MetricsChartType>('bar');
  const [quickChartTitle, setQuickChartTitle] = useState('Pertumbuhan Kuartalan VZ Desk (Q1–Q4)');
  const [quickSeries, setQuickSeries] = useState([
    { date: 'Q1 2026', views: 1380, visitors: 920, ugcReads: 210 },
    { date: 'Q2 2026', views: 1740, visitors: 1180, ugcReads: 295 },
    { date: 'Q3 2026', views: 2150, visitors: 1490, ugcReads: 380 },
    { date: 'Q4 2026', views: 2680, visitors: 1890, ugcReads: 490 },
  ]);

  if (!open) return null;

  const embeddableDocs = allDocuments.filter((d) =>
    ['metrics', 'sheets', 'ekonometrics', 'flowcharts', 'draw', 'craft', 'design'].includes(d.type)
  );

  const quickChartSvg = buildMetricsChartSvg(quickSeries, {
    chartType: quickChartType,
    chartTitle: quickChartTitle,
    xAxisLabel: 'Periode / Kategori',
    yAxisLabel: 'Nilai',
    seriesLabels: {
      views: 'Realisasi',
      visitors: 'Target',
      ugcReads: 'Konversi',
    },
    palette: 'ocean',
    showValues: true,
    showLegend: true,
    showGrid: true,
  });

  const handleInsertQuickChart = () => {
    const svgDataUri = `data:image/svg+xml;utf8,${encodeURIComponent(quickChartSvg)}`;
    const html = `<div data-vz-embed="metrics-chart" data-chart-type="${quickChartType}" style="margin:14px 0;padding:14px;border-radius:12px;border:1px solid #bfdbfe;background:#f8fafc;text-align:center;"><div style="font-weight:700;font-size:11pt;color:#1e3a8a;margin-bottom:8px;">📊 ${quickChartTitle} (VZ Metrics — ${quickChartType.toUpperCase()})</div><img src="${svgDataUri}" alt="${quickChartTitle}" style="max-width:100%;height:auto;border-radius:8px;border:1px solid #e2e8f0;background:#ffffff;" /></div><p><br></p>`;
    onInsertEmbedHtml(html);
    onClose();
  };

  const starterEmbeds = [
    {
      id: 'starter-metrics',
      app: 'VZ Metrics (metrics.vz.gay)',
      title: 'Tabel Statistik Pertumbuhan Kuartalan (Q1–Q4)',
      html: `<div data-vz-embed="metrics" style="margin:14px 0;padding:14px;border-radius:10px;border:1px solid #bfdbfe;background:#eff6ff"><div style="font-weight:700;font-size:11pt;color:#1e3a8a;margin-bottom:8px">📊 VZ Metrics — Statistik Pertumbuhan Kuartalan (Q1–Q4)</div><table style="width:100%;border-collapse:collapse;font-size:10pt;background:#ffffff"><thead><tr><th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left">Kuartal</th><th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left">Target</th><th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left">Realisasi</th><th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left">Pertumbuhan</th></tr></thead><tbody><tr><td style="border:1px solid #cbd5e1;padding:6px 8px">Q1 2026</td><td style="border:1px solid #cbd5e1;padding:6px 8px">1.200</td><td style="border:1px solid #cbd5e1;padding:6px 8px">1.380</td><td style="border:1px solid #cbd5e1;padding:6px 8px;color:#15803d;font-weight:600">+15.0%</td></tr><tr><td style="border:1px solid #cbd5e1;padding:6px 8px">Q2 2026</td><td style="border:1px solid #cbd5e1;padding:6px 8px">1.500</td><td style="border:1px solid #cbd5e1;padding:6px 8px">1.740</td><td style="border:1px solid #cbd5e1;padding:6px 8px;color:#15803d;font-weight:600">+16.0%</td></tr></tbody></table></div><p><br></p>`,
    },
    {
      id: 'starter-ekonometrics',
      app: 'VZ Ekonometrics (ekon.vz.gay)',
      title: 'Ringkasan Regresi Berganda Multi-X & Uji Asumsi Klasik (R² = 0.894)',
      html: `<div data-vz-embed="ekonometrics" style="margin:14px 0;padding:14px;border-radius:10px;border:1px solid #c7d2fe;background:#eef2ff"><div style="font-weight:700;font-size:11pt;color:#312e81;margin-bottom:6px">📈 VZ Ekonometrics — Model Regresi Linier Berganda (Multi-X OLS)</div><p style="font-family:monospace;font-size:10pt;margin:4px 0">Y = 14.280 + 0.742·X₁ + 0.318·X₂ (R² = 0.894, Adj R² = 0.871, F-stat = 42.6, JB p = 0.64, BP p = 0.51, VIF &lt; 2.1)</p></div><p><br></p>`,
    },
    {
      id: 'starter-flowcharts',
      app: 'VZ Flowcharts (flowcharts.vz.gay)',
      title: 'Diagram Alir Prosedur Persetujuan Akademik / Riset',
      html: `<div data-vz-embed="flowcharts" style="margin:14px 0;padding:14px;border-radius:10px;border:1px solid #a7f3d0;background:#ecfdf5"><div style="font-weight:700;font-size:11pt;color:#065f46;margin-bottom:6px">🔀 VZ Flowcharts — Alur Verifikasi &amp; Persetujuan</div><p style="font-family:monospace;font-size:10pt;margin:4px 0">[Pengajuan Dokumen] ──► [Verifikasi Reviewer] ──► [Revisi / Paraf] ──► [Publikasi Resmi]</p></div><p><br></p>`,
    },
  ];

  const handleEmbedWorkspaceDoc = (d: DeskDocument) => {
    if (d.type === 'metrics' && d.metricsData?.series && d.metricsData.series.length > 0) {
      const cfg = d.metricsData.chartConfig || {
        chartType: 'bar',
        chartTitle: d.title,
        xAxisLabel: 'Kategori / Tanggal',
        yAxisLabel: 'Nilai',
        seriesLabels: {
          views: 'Tayangan (Views)',
          visitors: 'Pengunjung Unik',
          ugcReads: 'Konversi',
        },
        palette: 'ocean',
        showValues: true,
        showLegend: true,
        showGrid: true,
      };
      const svgMarkup = buildMetricsChartSvg(d.metricsData.series, cfg);
      const svgDataUri = `data:image/svg+xml;utf8,${encodeURIComponent(svgMarkup)}`;
      const html = `<div data-vz-embed="metrics" data-vz-doc-id="${d.id}" style="margin:14px 0;padding:14px;border-radius:12px;border:1px solid #cbd5e1;background:#f8fafc;text-align:center;"><div style="font-weight:700;font-size:11pt;color:#0f172a;margin-bottom:8px;">📊 ${d.title} (metrics.vz.gay — ${cfg.chartType.toUpperCase()})</div><img src="${svgDataUri}" alt="${d.title}" style="max-width:100%;height:auto;border-radius:8px;border:1px solid #e2e8f0;background:#ffffff;" /></div><p><br></p>`;
      onInsertEmbedHtml(html);
      onClose();
      return;
    }

    const summary =
      d.metricsData?.series?.map((k) => `${k.date}: ${k.views} views`).join(' · ') ||
      d.flowchartData?.nodes?.map((n) => n.label).join(' → ') ||
      `ID Berkas: ${d.id} · Diperbarui ${d.updatedAt}`;
    const html = `<div data-vz-embed="${d.type}" data-vz-doc-id="${d.id}" style="margin:14px 0;padding:14px;border-radius:10px;border:1px solid #cbd5e1;background:#f8fafc"><div style="font-weight:700;font-size:11pt;color:#0f172a;margin-bottom:4px">🔗 ${d.title} (${d.type}.vz.gay)</div><p style="font-size:10pt;color:#334155;margin:0">${summary}</p></div><p><br></p>`;
    onInsertEmbedHtml(html);
    onClose();
  };

  const chartTypeLabels: { id: MetricsChartType; label: string }[] = [
    { id: 'bar', label: 'Batang Vertikal' },
    { id: 'horizontal_bar', label: 'Batang Horizontal' },
    { id: 'line', label: 'Garis (Line)' },
    { id: 'area', label: 'Area' },
    { id: 'pie', label: 'Lingkaran / Donat' },
    { id: 'scatter', label: 'Sebar (Scatter)' },
    { id: 'stacked_bar', label: 'Batang Bertumpuk' },
    { id: 'radar', label: 'Radar' },
  ];

  return (
    <div
      data-testid="docs-cross-app-embed-modal"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-blue-600" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">
              {lang === 'id'
                ? 'Buat & Sisipkan Bagan (8 Jenis Diagram VZ Metrics) & Statistik Suite'
                : 'Build & Insert Charts (8 VZ Metrics Chart Types) & Cross-App Suite'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 max-h-[75vh] overflow-y-auto space-y-5 text-xs">
          {/* Interactive 8-Type Quick Chart Builder */}
          <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/40 dark:bg-blue-950/15 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-bold text-slate-900 dark:text-white">
                  {lang === 'id'
                    ? 'Pembuat Bagan & Diagram Instan (8 Jenis Visualisasi VZ Metrics)'
                    : 'Instant Chart & Diagram Builder (8 VZ Metrics Visualizations)'}
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {lang === 'id'
                    ? 'Pilih jenis diagram, ubah judul atau angka seri di bawah, lalu sisipkan bagan SVG resolusi tinggi ke dokumen.'
                    : 'Choose a chart type, customize title or values below, and insert the SVG chart into your document.'}
                </p>
              </div>
              <button
                type="button"
                data-testid="docs-insert-quick-chart-btn"
                onClick={handleInsertQuickChart}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
              >
                {lang === 'id' ? '+ Sisipkan Bagan Ini ke Dokumen' : '+ Insert Chart into Document'}
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {chartTypeLabels.map((ct) => (
                <button
                  key={ct.id}
                  type="button"
                  data-testid={`docs-quick-chart-type-${ct.id}`}
                  onClick={() => setQuickChartType(ct.id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold border cursor-pointer transition-colors ${
                    quickChartType === ct.id
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white dark:bg-[#0E1117] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#232732]'
                  }`}
                >
                  {ct.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
              <div className="space-y-2">
                <input
                  type="text"
                  value={quickChartTitle}
                  onChange={(e) => setQuickChartTitle(e.target.value)}
                  placeholder="Judul Bagan..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0E1117] text-slate-800 dark:text-slate-100 font-semibold"
                />
                <div className="space-y-1">
                  {quickSeries.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-4 gap-1">
                      <input
                        type="text"
                        value={row.date}
                        onChange={(e) =>
                          setQuickSeries((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, date: e.target.value } : r))
                          )
                        }
                        className="px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0E1117]"
                      />
                      <input
                        type="number"
                        value={row.views}
                        onChange={(e) =>
                          setQuickSeries((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, views: Number(e.target.value) || 0 } : r
                            )
                          )
                        }
                        className="px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0E1117] font-mono"
                      />
                      <input
                        type="number"
                        value={row.visitors}
                        onChange={(e) =>
                          setQuickSeries((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, visitors: Number(e.target.value) || 0 } : r
                            )
                          )
                        }
                        className="px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0E1117] font-mono"
                      />
                      <input
                        type="number"
                        value={row.ugcReads}
                        onChange={(e) =>
                          setQuickSeries((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, ugcReads: Number(e.target.value) || 0 } : r
                            )
                          )
                        }
                        className="px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0E1117] font-mono"
                      />
                    </div>
                  ))}
                </div>
              </div>
              <div
                className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white p-2 overflow-hidden"
                dangerouslySetInnerHTML={{ __html: quickChartSvg }}
              />
            </div>
          </div>

          <div>
            <h4 className="font-semibold text-slate-700 dark:text-slate-300 mb-2">
              {lang === 'id'
                ? 'Templat Visual Cepat (VZ Metrics, Ekonometrics, Flowcharts)'
                : 'Quick Visual Templates'}
            </h4>
            <div className="space-y-2">
              {starterEmbeds.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-[#232732] bg-slate-50/70 dark:bg-[#0E1117] flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-mono text-[10px] text-blue-600 dark:text-blue-400">
                      {item.app}
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {item.title}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid={`embed-starter-${item.id}`}
                    onClick={() => {
                      onInsertEmbedHtml(item.html);
                      onClose();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer shrink-0"
                  >
                    {lang === 'id' ? 'Sisipkan' : 'Insert'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {embeddableDocs.length > 0 && (
            <div>
              <h4 className="font-semibold text-slate-700 dark:text-slate-300 mb-2">
                {lang === 'id'
                  ? 'Berkas Ruang Kerja Anda (Sheets, Metrics, Ekonometrics, Flowcharts, Draw, Craft)'
                  : 'Your Workspace Files'}
              </h4>
              <div className="space-y-1.5">
                {embeddableDocs.map((d) => (
                  <div
                    key={d.id}
                    className="p-2.5 rounded-xl border border-slate-200 dark:border-[#232732] flex items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#1C202B] mr-2">
                        {d.type}
                      </span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {d.title}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleEmbedWorkspaceDoc(d)}
                      className="px-2.5 py-1 rounded-lg border border-blue-500 text-blue-600 dark:text-blue-400 hover:bg-blue-50 font-semibold cursor-pointer"
                    >
                      {lang === 'id' ? 'Sematkan Bagan / Data' : 'Embed Chart / Data'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 6. HUNSPELL 12-LANGUAGE SPELL CHECK & DICTIONARY (.DIC / .AFF / .OXT) DRAWER
 * ============================================================================ */
interface HunspellSpellCheckModalProps {
  open: boolean;
  lang: Language;
  content?: string;
  spellCheckLang?: DocSpellCheckLang;
  spellLang?: DocSpellCheckLang;
  issues?: Array<{ word: string; suggestions: string[]; index?: number }>;
  onChangeSpellCheckLang?: (lang: DocSpellCheckLang) => void;
  onChangeSpellLang?: (lang: DocSpellCheckLang) => void;
  onReplaceWordInDoc?: (oldWord: string, newWord: string) => void;
  onReplaceWord?: (oldWord: string, newWord: string) => void;
  onDictionaryChanged?: () => void;
  onClose: () => void;
}

export function HunspellSpellCheckModal({
  open,
  lang,
  content = '',
  spellCheckLang: propSpellCheckLang,
  spellLang,
  issues: propIssues,
  onChangeSpellCheckLang,
  onChangeSpellLang,
  onReplaceWordInDoc,
  onReplaceWord,
  onDictionaryChanged,
  onClose,
}: HunspellSpellCheckModalProps) {
  const spellCheckLang = propSpellCheckLang || spellLang || 'id';
  const handleChangeLang = (next: DocSpellCheckLang) => {
    onChangeSpellCheckLang?.(next);
    onChangeSpellLang?.(next);
  };
  const handleReplaceWord = (oldWord: string, newWord: string) => {
    onReplaceWordInDoc?.(oldWord, newWord);
    onReplaceWord?.(oldWord, newWord);
  };
  const [dictTick, setDictTick] = useState(0);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [customWordInput, setCustomWordInput] = useState('');
  const [autoFetchGitHub, setAutoFetchGitHub] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('vz_hunspell_autofetch_github') === '1';
  });

  const handleLoadUpstream = async (targetLang: DocSpellCheckLang = spellCheckLang) => {
    setLoadingRemote(true);
    setStatusMsg(null);
    const res = await fetchUpstreamHunspellDictionary(targetLang);
    setLoadingRemote(false);
    setDictTick((n) => n + 1);
    onDictionaryChanged?.();
    setStatusMsg(
      res.loaded
        ? lang === 'id'
          ? `Berhasil memuat kamus lengkap (${res.source})`
          : `Loaded full dictionary (${res.source})`
        : lang === 'id'
        ? 'Menggunakan kamus Hunspell offline bawaan (.aff + .dic)'
        : 'Using embedded offline Hunspell (.aff + .dic) dictionary'
    );
  };

  if (!open) return null;

  const issues =
    propIssues && propIssues.length > 0
      ? propIssues.map((iss, idx) => ({
          word: iss.word,
          suggestions: iss.suggestions,
          index: iss.index ?? idx,
        }))
      : scanDocumentSpellCheck(content, spellCheckLang, 40);
  const stats = getHunspellDictionaryStats(spellCheckLang);

  const handleUploadDicAffOxt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const res = await importCustomHunspellFiles(spellCheckLang, files);
    setDictTick((n) => n + 1);
    onDictionaryChanged?.();
    setStatusMsg(res.summary);
    e.target.value = '';
  };

  const handleAddPersonalWord = (word: string) => {
    addWordToPersonalDictionary(word, spellCheckLang);
    setCustomWordInput('');
    setDictTick((n) => n + 1);
    onDictionaryChanged?.();
  };

  return (
    <div
      data-testid="docs-hunspell-spellcheck-modal"
      data-dict-tick={dictTick}
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SpellCheck className="w-4 h-4 text-emerald-600" />
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                {lang === 'id'
                  ? 'Pemeriksa Ejaan Hunspell 12 Bahasa (LibreOffice / wooorm .dic + .aff)'
                  : 'Hunspell 12-Language Spell Checker (LibreOffice / wooorm .dic + .aff)'}
              </h3>
              <p className="text-[11px] text-slate-500 font-mono">
                Engine: nspell (Hunspell) · Aturan Imbuhan (.aff) + Daftar Kata (.dic)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Language & Dictionary Source Bar */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Bahasa Kamus:' : 'Language:'}
                </label>
                <select
                  data-testid="hunspell-modal-lang-select"
                  value={spellCheckLang}
                  onChange={(e) => {
                    const nextLang = e.target.value as DocSpellCheckLang;
                    handleChangeLang(nextLang);
                    if (autoFetchGitHub) {
                      void handleLoadUpstream(nextLang);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-semibold"
                >
                  {HUNSPELL_12_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.code.toUpperCase()} — {l.labelId} ({l.nativeName})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="hunspell-github-sync-btn"
                  onClick={() => void handleLoadUpstream()}
                  disabled={loadingRemote}
                  title={
                    lang === 'id'
                      ? 'Unduh otomatis file mentah .aff (imbuhan) & .dic (puluhan ribu kosakata) langsung dari repo GitHub wooorm/dictionaries & LibreOffice/dictionaries'
                      : 'Automatically fetch raw .aff & .dic files from GitHub wooorm/dictionaries & LibreOffice/dictionaries'
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                >
                  <DownloadCloud className="w-3.5 h-3.5" />
                  <span>
                    {loadingRemote
                      ? 'Memuat dari GitHub...'
                      : lang === 'id'
                      ? 'Sinkron GitHub (.dic/.aff)'
                      : 'Sync GitHub (.dic/.aff)'}
                  </span>
                </button>

                <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-500/50 bg-emerald-50/80 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'id' ? 'Impor .dic / .aff / .oxt' : 'Import .dic / .aff / .oxt'}
                  </span>
                  <input
                    type="file"
                    multiple
                    accept=".dic,.aff,.oxt,.zip"
                    onChange={(e) => void handleUploadDicAffOxt(e)}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Clear Explanation of GitHub Sync (.dic/.aff) + Auto-Fetch Toggle */}
            <div
              data-testid="hunspell-github-sync-explainer"
              className="p-2.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]"
            >
              <div className="flex items-start gap-1.5 text-slate-700 dark:text-slate-300">
                <Info className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <span>
                  {lang === 'id'
                    ? 'Sinkron GitHub otomatis mengunduh (fetch) kamus mentah .aff (aturan imbuhan) & .dic (puluhan ribu kata lengkap) dari repositori github.com/wooorm/dictionaries & LibreOffice/dictionaries lalu menyimpannya di cache lokal.'
                    : 'GitHub Sync automatically fetches full raw .aff & .dic dictionaries from github.com/wooorm/dictionaries & LibreOffice/dictionaries and caches them locally.'}
                </span>
              </div>
              <label className="inline-flex items-center gap-1.5 font-semibold text-blue-700 dark:text-blue-300 shrink-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoFetchGitHub}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setAutoFetchGitHub(next);
                    if (typeof window !== 'undefined') {
                      window.localStorage.setItem('vz_hunspell_autofetch_github', next ? '1' : '0');
                    }
                    if (next && !stats.hasCustomDic) {
                      void handleLoadUpstream();
                    }
                  }}
                  className="rounded border-blue-400"
                />
                <span>{lang === 'id' ? 'Auto-Fetch GitHub' : 'Auto-Fetch GitHub'}</span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
            <span>
              Kamus Pribadi ({spellCheckLang.toUpperCase()}): {stats.personalWordCount} kata · Status Kamus:{' '}
              <strong className="text-slate-700 dark:text-slate-200">
                {stats.hasCustomDic
                  ? lang === 'id'
                    ? 'Kamus Lengkap GitHub / Kustom (.dic+.aff Aktif)'
                    : 'Full GitHub / Custom Dictionary Active'
                  : lang === 'id'
                  ? 'Kamus Dasar Offline Bawaan'
                  : 'Built-in Offline Starter Dictionary'}
              </strong>
            </span>
            {statusMsg && (
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                ✓ {statusMsg}
              </span>
            )}
          </div>

          {/* Add word to personal dictionary */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={customWordInput}
              onChange={(e) => setCustomWordInput(e.target.value)}
              placeholder={
                lang === 'id'
                  ? 'Tambah istilah/nama khusus ke kamus Hunspell pribadi...'
                  : 'Add custom term to personal Hunspell dictionary...'
              }
              className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732]"
            />
            <button
              type="button"
              onClick={() => handleAddPersonalWord(customWordInput)}
              disabled={!customWordInput.trim()}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-semibold cursor-pointer"
            >
              + {lang === 'id' ? 'Tambah Kata' : 'Add Word'}
            </button>
          </div>

          {/* Misspelled Word Issues List */}
          <div className="space-y-2">
            <h4 className="font-semibold text-slate-800 dark:text-slate-200">
              {issues.length === 0
                ? lang === 'id'
                  ? '✓ Tidak ditemukan kata yang salah ketik pada bahasa ini.'
                  : '✓ No spelling issues detected for this language.'
                : lang === 'id'
                ? `Ditemukan ${issues.length} kata yang tidak dikenali di kamus ${spellCheckLang.toUpperCase()}:`
                : `Found ${issues.length} unrecognized words in ${spellCheckLang.toUpperCase()}:`}
            </h4>

            {issues.map((iss) => (
              <div
                key={`${iss.word}-${iss.index}`}
                className="p-3 rounded-xl border border-slate-200 dark:border-[#232732] bg-slate-50/60 dark:bg-[#0E1117] flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400 text-sm vz-spell-wavy-error">
                    {iss.word}
                  </span>
                  <span className="ml-2 text-[11px] text-slate-500">
                    {iss.suggestions.length > 0
                      ? lang === 'id'
                        ? 'Saran Hunspell:'
                        : 'Hunspell Suggestions:'
                      : lang === 'id'
                      ? 'Tidak ada saran dekat'
                      : 'No close suggestions'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {iss.suggestions.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => handleReplaceWord(iss.word, sug)}
                      className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-mono font-semibold cursor-pointer"
                    >
                      → {sug}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleAddPersonalWord(iss.word)}
                    className="px-2 py-1 rounded-lg border border-slate-300 dark:border-[#232732] hover:border-emerald-500 text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    + {lang === 'id' ? 'Simpan ke Kamus' : 'Add to Dictionary'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 6B. REAL-TIME RED WAVY SPELLCHECK UNDERLINE (CSS Custom Highlight API + Inline Bar)
 * ============================================================================ */

/**
 * Automatically paints MS Word / Google Docs style red wavy underlines (::highlight(vz-spell-error))
 * directly beneath misspelled words inside a contentEditable root without modifying DOM nodes or losing cursor position.
 */
export function useHunspellDomHighlight(
  editableRef: React.RefObject<HTMLElement | null>,
  content: string,
  spellCheckEnabled: boolean,
  spellCheckLang: DocSpellCheckLang,
  hydrateTick = 0
): void {
  useEffect(() => {
    const cssAny = typeof CSS !== 'undefined' ? (CSS as unknown as { highlights?: Map<string, unknown> }) : null;
    const HighlightCtor =
      typeof window !== 'undefined'
        ? (window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight
        : undefined;

    if (!cssAny?.highlights || !HighlightCtor) return;

    if (!spellCheckEnabled || !editableRef.current) {
      cssAny.highlights.delete('vz-spell-error');
      return;
    }

    const root = editableRef.current;
    const issues = scanDocumentSpellCheck(content, spellCheckLang, 45);
    if (issues.length === 0) {
      cssAny.highlights.delete('vz-spell-error');
      return;
    }

    const badWordSet = new Set(issues.map((i) => i.word.toLowerCase()));
    const ranges: Range[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode() as Text | null;

    while (node) {
      const text = node.nodeValue || '';
      const wordRegex = /[A-Za-zÀ-ÖØ-öø-ÿ]{3,}/g;
      let match: RegExpExecArray | null;
      while ((match = wordRegex.exec(text)) !== null) {
        const w = match[0];
        if (badWordSet.has(w.toLowerCase())) {
          try {
            const r = document.createRange();
            r.setStart(node, match.index);
            r.setEnd(node, match.index + w.length);
            ranges.push(r);
          } catch {
            // Ignore boundary errors
          }
        }
      }
      node = walker.nextNode() as Text | null;
    }

    if (ranges.length > 0) {
      cssAny.highlights.set('vz-spell-error', new HighlightCtor(...ranges));
    } else {
      cssAny.highlights.delete('vz-spell-error');
    }
  }, [editableRef, content, spellCheckEnabled, spellCheckLang, hydrateTick]);
}

interface InlineSpellErrorBarProps {
  lang?: Language;
  uiLang?: Language;
  content?: string;
  spellCheckEnabled?: boolean;
  enabled?: boolean;
  spellCheckLang?: DocSpellCheckLang;
  langCode?: DocSpellCheckLang;
  issues?: Array<{ word: string; suggestions: string[]; index?: number }>;
  onReplaceWord: (oldWord: string, newWord: string) => void;
  onAddWordToDictionary?: () => void;
  onOpenSpellModal?: () => void;
}

/**
 * Displays a compact MS Word / Google Docs style Red Wavy Underline bar whenever Auto-Spell
 * is enabled and detects misspelled words in ANY editor (contentEditable or textarea).
 */
export function InlineSpellErrorBar({
  lang: propLang,
  uiLang,
  content = '',
  spellCheckEnabled: propEnabled,
  enabled,
  spellCheckLang: propSpellLang,
  langCode,
  issues: propIssues,
  onReplaceWord,
  onAddWordToDictionary,
  onOpenSpellModal,
}: InlineSpellErrorBarProps) {
  const [dictTick, setDictTick] = useState(0);
  const lang = propLang || uiLang || 'id';
  const spellCheckEnabled = propEnabled ?? enabled ?? false;
  const spellCheckLang = propSpellLang || langCode || 'id';

  if (!spellCheckEnabled) return null;

  const issues =
    propIssues && propIssues.length > 0
      ? propIssues.map((iss, idx) => ({
          word: iss.word,
          suggestions: iss.suggestions,
          index: iss.index ?? idx,
        }))
      : content.trim()
      ? scanDocumentSpellCheck(content, spellCheckLang, 12)
      : [];
  if (issues.length === 0) return null;

  return (
    <div
      data-testid="inline-spell-wavy-error-bar"
      data-dict-tick={dictTick}
      className="px-2.5 sm:px-5 py-1 sm:py-1.5 bg-rose-50/90 dark:bg-rose-950/35 border-b border-rose-200/80 dark:border-rose-800/50 flex flex-nowrap sm:flex-wrap items-center justify-between gap-2 overflow-x-auto no-scrollbar text-[11px] shrink-0 no-print"
    >
      <div className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0">
        <span className="inline-flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-300 shrink-0">
          <SpellCheck className="w-3.5 h-3.5" />
          <span>
            {lang === 'id'
              ? `Auto-Spell (${spellCheckLang.toUpperCase()}):`
              : `Auto-Spell (${spellCheckLang.toUpperCase()}):`}
          </span>
        </span>

        {issues.slice(0, 6).map((iss) => (
          <div
            key={`${iss.word}-${iss.index}`}
            data-testid={`inline-spell-error-chip-${iss.word.toLowerCase()}`}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-[#13161C] border border-rose-200 dark:border-rose-800/70 shadow-2xs shrink-0"
          >
            <span className="font-mono font-bold text-rose-600 dark:text-rose-400 vz-spell-wavy-error">
              {iss.word}
            </span>
            {iss.suggestions.slice(0, 2).map((sug) => (
              <button
                key={sug}
                type="button"
                onClick={() => onReplaceWord(iss.word, sug)}
                title={
                  lang === 'id'
                    ? `Ganti "${iss.word}" menjadi "${sug}"`
                    : `Replace "${iss.word}" with "${sug}"`
                }
                className="px-1.5 py-0.2 rounded bg-blue-600 hover:bg-blue-700 text-white font-mono text-[10px] font-semibold cursor-pointer"
              >
                → {sug}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                addWordToPersonalDictionary(iss.word, spellCheckLang);
                setDictTick((n) => n + 1);
                onAddWordToDictionary?.();
              }}
              title={lang === 'id' ? 'Simpan kata ke kamus pribadi' : 'Add word to dictionary'}
              className="px-1 py-0.2 rounded text-[10px] text-slate-500 hover:text-emerald-600 font-mono cursor-pointer"
            >
              +Kamus
            </button>
          </div>
        ))}
      </div>

      {onOpenSpellModal && (
        <button
          type="button"
          onClick={onOpenSpellModal}
          className="font-mono text-[10px] font-semibold text-rose-700 dark:text-rose-300 hover:underline cursor-pointer shrink-0"
        >
          {lang === 'id'
            ? `Lihat Semua (${issues.length}) & Kamus GitHub →`
            : `View All (${issues.length}) & GitHub Dict →`}
        </button>
      )}
    </div>
  );
}

/* ============================================================================
 * 6C. EXPANDED RICH FLOATING TEXT SELECTION TOOLBAR (Cross-App)
 * ============================================================================ */
export interface RichTextSelectionToolbarProps {
  lang: Language;
  position: {
    top: number;
    left: number;
    mode?: 'mobile-dock' | 'desktop-floating';
    placement?: 'above' | 'below' | 'docked';
    bottomOffsetPx?: number;
  } | null;
  activeFontId?: string;
  activeFontSizePt?: number;
  customFonts?: UserCustomFont[];
  showReviewComment?: boolean;
  showBlockControls?: boolean;
  useFixedPosition?: boolean;
  onAction: (
    kind:
      | 'bold'
      | 'italic'
      | 'underline'
      | 'strike'
      | 'doubleStrike'
      | 'code'
      | 'h1'
      | 'h2'
      | 'blockquote'
      | 'ul'
      | 'ol'
      | 'align'
      | 'color'
      | 'highlight'
      | 'fontFamily'
      | 'fontSize'
      | 'case'
      | 'link'
      | 'clearFormat'
      | 'copy'
      | 'reviewComment',
    arg?: string
  ) => void;
  onExtendedAction?: (kind: 'sup' | 'sub' | 'h3' | 'indent', arg?: string) => void;
  onClose?: () => void;
}

export function RichTextSelectionToolbar({
  lang,
  position,
  activeFontId = 'sans',
  activeFontSizePt = 12,
  customFonts,
  showReviewComment = true,
  showBlockControls = true,
  useFixedPosition = false,
  onAction,
  onExtendedAction,
  onClose,
}: RichTextSelectionToolbarProps) {
  const [loadedCustomFonts, setLoadedCustomFonts] = useState<UserCustomFont[]>(() =>
    customFonts ?? loadUserCustomFonts()
  );

  useEffect(() => {
    if (customFonts) {
      setLoadedCustomFonts(customFonts);
      return;
    }
    const refresh = () => setLoadedCustomFonts(loadUserCustomFonts());
    refresh();
    window.addEventListener('vz:custom-fonts-updated', refresh);
    return () => window.removeEventListener('vz:custom-fonts-updated', refresh);
  }, [customFonts]);

  if (!position) return null;

  const resolvedCustomFonts = customFonts ?? loadedCustomFonts;
  const isMobileDock = position.mode === 'mobile-dock';
  const mobileBottomOffsetPx = Math.max(0, position.bottomOffsetPx ?? 0);

  const highlightSwatches = [
    { hex: '#fef08a', label: 'Kuning' },
    { hex: '#bbf7d0', label: 'Hijau' },
    { hex: '#bae6fd', label: 'Biru' },
    { hex: '#fbcfe8', label: 'Merah Muda' },
    { hex: '#fed7aa', label: 'Oranye' },
    { hex: '#e9d5ff', label: 'Ungu' },
  ];

  const textSwatches = [
    { hex: '#0f172a', label: 'Hitam' },
    { hex: '#2563eb', label: 'Biru' },
    { hex: '#dc2626', label: 'Merah' },
    { hex: '#16a34a', label: 'Hijau' },
    { hex: '#9333ea', label: 'Ungu' },
    { hex: '#ea580c', label: 'Oranye' },
  ];

  const handlePreserveSelectionMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    // Allow <select> interaction while preventing focus loss on buttons
    if ((e.target as HTMLElement).tagName !== 'SELECT') {
      e.preventDefault();
    }
  };

  const renderFontOptions = () => (
    <>
      {BUILTIN_DESK_FONTS.map((f) => (
        <option key={f.id} value={f.id}>
          {f.label}
        </option>
      ))}
      {resolvedCustomFonts.length > 0 && (
        <optgroup label={lang === 'id' ? 'Font Kustom (/fonts)' : 'Custom Fonts (/fonts)'}>
          {resolvedCustomFonts.map((cf) => (
            <option key={cf.id} value={cf.id}>
              {cf.familyName}
            </option>
          ))}
        </optgroup>
      )}
    </>
  );

  if (isMobileDock) {
    return (
      <div
        data-testid="docs-mobile-selection-dock"
        data-mode="mobile-dock"
        data-bottom-offset={mobileBottomOffsetPx}
        style={{
          bottom: `${mobileBottomOffsetPx}px`,
        }}
        onMouseDown={handlePreserveSelectionMouseDown}
        className="fixed left-0 right-0 z-50 w-full bg-slate-900/95 text-white border-t border-slate-700/90 px-2 py-1.5 shadow-2xl no-print backdrop-blur-xs flex items-center gap-1.5"
      >
        <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          <select
            aria-label="Floating selection font family"
            data-testid="floating-toolbar-font-select"
            value={activeFontId}
            onChange={(e) => onAction('fontFamily', e.target.value)}
            className="px-1.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-[11px] text-white max-w-[115px] shrink-0 cursor-pointer"
          >
            {renderFontOptions()}
          </select>

          <select
            aria-label="Floating selection font size"
            data-testid="floating-toolbar-fontsize-select"
            value={activeFontSizePt}
            onChange={(e) => onAction('fontSize', e.target.value)}
            className="px-1.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-[11px] font-mono tabular-nums text-white shrink-0 cursor-pointer"
          >
            {[8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48].map((pt) => (
              <option key={pt} value={pt}>
                {pt}pt
              </option>
            ))}
          </select>

          <div className="h-4 w-px bg-slate-700 shrink-0" />

          <button
            type="button"
            onClick={() => onAction('bold')}
            className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
            title="Bold (Ctrl+B)"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onAction('italic')}
            className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
            title="Italic (Ctrl+I)"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onAction('underline')}
            className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
            title="Underline (Ctrl+U)"
          >
            <Underline className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onAction('strike')}
            className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
            title="Strikethrough"
          >
            <Strikethrough className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onAction('doubleStrike')}
            className="px-1.5 py-1 rounded-md hover:bg-slate-800 font-mono text-[11px] font-bold shrink-0 cursor-pointer"
            title={lang === 'id' ? 'Coret Ganda (Double Strikethrough)' : 'Double Strikethrough'}
          >
            S=
          </button>
          {onExtendedAction && (
            <>
              <button
                type="button"
                onClick={() => onExtendedAction('sup')}
                className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
                title={lang === 'id' ? 'Pangkat Atas (Superscript)' : 'Superscript'}
              >
                <Superscript className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onExtendedAction('sub')}
                className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
                title={lang === 'id' ? 'Indeks Bawah (Subscript)' : 'Subscript'}
              >
                <Subscript className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => onAction('code')}
            className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
            title="Inline Code"
          >
            <Code className="w-3.5 h-3.5" />
          </button>

          {showBlockControls && (
            <>
              <div className="h-4 w-px bg-slate-700 shrink-0" />
              <button
                type="button"
                onClick={() => onAction('h1')}
                className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
                title="Heading 1"
              >
                <Heading1 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onAction('h2')}
                className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
                title="Heading 2"
              >
                <Heading2 className="w-3.5 h-3.5" />
              </button>
              {onExtendedAction && (
                <button
                  type="button"
                  onClick={() => onExtendedAction('h3')}
                  className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
                  title="Heading 3"
                >
                  <Heading3 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onAction('blockquote')}
                className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
                title="Blockquote"
              >
                <Quote className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onAction('ul')}
                className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
                title="Bullet List"
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onAction('ol')}
                className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
                title="Numbered List"
              >
                <ListOrdered className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <div className="h-4 w-px bg-slate-700 shrink-0" />

          <span className="inline-flex items-center text-[10px] text-slate-400 shrink-0">
            <Highlighter className="w-3.5 h-3.5 text-yellow-300" />
          </span>
          {highlightSwatches.map((sw) => (
            <button
              key={sw.hex}
              type="button"
              onClick={() => onAction('highlight', sw.hex)}
              title={`Sorot ${sw.label}`}
              style={{ backgroundColor: sw.hex }}
              className="w-4 h-4 rounded-full border border-slate-600 shrink-0 cursor-pointer"
            />
          ))}

          <div className="h-4 w-px bg-slate-700 shrink-0" />

          {textSwatches.map((sw) => (
            <button
              key={sw.hex}
              type="button"
              onClick={() => onAction('color', sw.hex)}
              title={`Warna Teks ${sw.label}`}
              style={{ backgroundColor: sw.hex }}
              className="w-4 h-4 rounded-xs border border-slate-500 shrink-0 cursor-pointer"
            />
          ))}

          <div className="h-4 w-px bg-slate-700 shrink-0" />

          <select
            aria-label="Floating selection text case"
            data-testid="floating-toolbar-case-select"
            defaultValue=""
            onChange={(e) => {
              const val = e.target.value;
              if (val) {
                onAction('case', val);
                e.target.value = '';
              }
            }}
            className="px-1.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-[11px] font-mono text-white shrink-0 cursor-pointer"
          >
            <option value="" disabled>
              Aa Case
            </option>
            <option value="upper">UPPERCASE</option>
            <option value="lower">lowercase</option>
            <option value="title">Title Case</option>
            <option value="sentence">Sentence case</option>
            <option value="toggle">tOGGLE cASE</option>
          </select>

          {showBlockControls && (
            <>
              <button
                type="button"
                onClick={() => onAction('align', 'left')}
                className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
                title="Rata Kiri"
              >
                <AlignLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onAction('align', 'center')}
                className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
                title="Rata Tengah"
              >
                <AlignCenter className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onAction('align', 'right')}
                className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
                title="Rata Kanan"
              >
                <AlignRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onAction('align', 'justify')}
                className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
                title="Rata Kiri-Kanan"
              >
                <AlignJustify className="w-3.5 h-3.5" />
              </button>
              {onExtendedAction && (
                <>
                  <button
                    type="button"
                    onClick={() => onExtendedAction('indent', '-1')}
                    className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
                    title={lang === 'id' ? 'Kurangi Indentasi' : 'Outdent'}
                  >
                    <IndentDecrease className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onExtendedAction('indent', '1')}
                    className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
                    title={lang === 'id' ? 'Tambah Indentasi' : 'Indent'}
                  >
                    <IndentIncrease className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </>
          )}

          <div className="h-4 w-px bg-slate-700 shrink-0" />

          <button
            type="button"
            onClick={() => onAction('link')}
            className="p-1.5 rounded-md hover:bg-slate-800 text-blue-300 shrink-0 cursor-pointer"
            title={lang === 'id' ? 'Sisipkan Tautan' : 'Insert Link'}
          >
            <Link2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onAction('copy')}
            className="p-1.5 rounded-md hover:bg-slate-800 shrink-0 cursor-pointer"
            title={lang === 'id' ? 'Salin Teks' : 'Copy Text'}
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onAction('clearFormat')}
            className="p-1.5 rounded-md hover:bg-slate-800 text-rose-300 shrink-0 cursor-pointer"
            title={lang === 'id' ? 'Bersihkan Format' : 'Clear Formatting'}
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
          {showReviewComment && (
            <button
              type="button"
              onClick={() => onAction('reviewComment')}
              className="px-2 py-1 rounded-md bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 font-semibold text-[11px] whitespace-nowrap shrink-0 cursor-pointer"
            >
              + {lang === 'id' ? 'Revisi' : 'Comment'}
            </button>
          )}
        </div>

        {onClose && (
          <button
            type="button"
            data-testid="docs-selection-toolbar-close"
            onClick={onClose}
            className="p-1.5 rounded-md bg-slate-800/90 hover:bg-slate-700 text-slate-300 shrink-0 cursor-pointer"
            title="Tutup"
            aria-label={lang === 'id' ? 'Tutup bilah format seleksi' : 'Close selection format bar'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="docs-floating-selection-toolbar"
      data-mode="desktop-floating"
      data-placement={position.placement || 'above'}
      style={{
        top: `${Math.max(4, position.top)}px`,
        left: `${Math.max(4, position.left)}px`,
      }}
      onMouseDown={handlePreserveSelectionMouseDown}
      className={`${useFixedPosition ? 'fixed z-50' : 'absolute z-40'} max-w-[92vw] sm:max-w-[580px] p-1.5 rounded-xl bg-slate-900/95 text-white shadow-2xl border border-slate-700 text-[11px] space-y-1 no-print backdrop-blur-xs`}
    >
      {/* Row 1: Font Family, Font Size, Inline Formatting (B, I, U, S, S=, Sup, Sub, Code), Headings & Lists */}
      <div className="flex flex-wrap items-center gap-1">
        <select
          aria-label="Floating selection font family"
          data-testid="floating-toolbar-font-select"
          value={activeFontId}
          onChange={(e) => onAction('fontFamily', e.target.value)}
          className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-white max-w-[125px] cursor-pointer"
        >
          {renderFontOptions()}
        </select>

        <select
          aria-label="Floating selection font size"
          data-testid="floating-toolbar-fontsize-select"
          value={activeFontSizePt}
          onChange={(e) => onAction('fontSize', e.target.value)}
          className="px-1 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono tabular-nums text-white cursor-pointer"
        >
          {[8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48].map((pt) => (
            <option key={pt} value={pt}>
              {pt}pt
            </option>
          ))}
        </select>

        <div className="h-3.5 w-px bg-slate-700" />

        <button
          type="button"
          onClick={() => onAction('bold')}
          className="p-1 rounded hover:bg-slate-800 cursor-pointer"
          title="Bold (Ctrl+B)"
        >
          <Bold className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onAction('italic')}
          className="p-1 rounded hover:bg-slate-800 cursor-pointer"
          title="Italic (Ctrl+I)"
        >
          <Italic className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onAction('underline')}
          className="p-1 rounded hover:bg-slate-800 cursor-pointer"
          title="Underline (Ctrl+U)"
        >
          <Underline className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onAction('strike')}
          className="p-1 rounded hover:bg-slate-800 cursor-pointer"
          title="Strikethrough"
        >
          <Strikethrough className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onAction('doubleStrike')}
          className="px-1 py-0.5 rounded hover:bg-slate-800 font-mono text-[10px] font-bold cursor-pointer"
          title={lang === 'id' ? 'Coret Ganda (Double Strikethrough)' : 'Double Strikethrough'}
        >
          S=
        </button>
        {onExtendedAction && (
          <>
            <button
              type="button"
              onClick={() => onExtendedAction('sup')}
              className="p-1 rounded hover:bg-slate-800 cursor-pointer"
              title={lang === 'id' ? 'Pangkat Atas (Superscript)' : 'Superscript'}
            >
              <Superscript className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onExtendedAction('sub')}
              className="p-1 rounded hover:bg-slate-800 cursor-pointer"
              title={lang === 'id' ? 'Indeks Bawah (Subscript)' : 'Subscript'}
            >
              <Subscript className="w-3.5 h-3.5" />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => onAction('code')}
          className="p-1 rounded hover:bg-slate-800 cursor-pointer"
          title="Inline Code"
        >
          <Code className="w-3.5 h-3.5" />
        </button>

        {showBlockControls && (
          <>
            <div className="h-3.5 w-px bg-slate-700" />
            <button
              type="button"
              onClick={() => onAction('h1')}
              className="p-1 rounded hover:bg-slate-800 cursor-pointer"
              title="Heading 1"
            >
              <Heading1 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onAction('h2')}
              className="p-1 rounded hover:bg-slate-800 cursor-pointer"
              title="Heading 2"
            >
              <Heading2 className="w-3.5 h-3.5" />
            </button>
            {onExtendedAction && (
              <button
                type="button"
                onClick={() => onExtendedAction('h3')}
                className="p-1 rounded hover:bg-slate-800 cursor-pointer"
                title="Heading 3"
              >
                <Heading3 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onAction('blockquote')}
              className="p-1 rounded hover:bg-slate-800 cursor-pointer"
              title="Blockquote"
            >
              <Quote className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onAction('ul')}
              className="p-1 rounded hover:bg-slate-800 cursor-pointer"
              title="Bullet List"
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onAction('ol')}
              className="p-1 rounded hover:bg-slate-800 cursor-pointer"
              title="Numbered List"
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>

      {/* Row 2: Highlight Swatches, Text Colors, Case Transform (Aa), Alignment, Indent, Link, Copy, Clear, + Revisi */}
      <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-slate-800">
        <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400 mr-0.5">
          <Highlighter className="w-3 h-3 text-yellow-300" />
        </span>
        {highlightSwatches.map((sw) => (
          <button
            key={sw.hex}
            type="button"
            onClick={() => onAction('highlight', sw.hex)}
            title={`Sorot ${sw.label}`}
            style={{ backgroundColor: sw.hex }}
            className="w-3.5 h-3.5 rounded-full border border-slate-600 hover:scale-110 transition-transform cursor-pointer"
          />
        ))}

        <div className="h-3.5 w-px bg-slate-700 mx-0.5" />

        {textSwatches.map((sw) => (
          <button
            key={sw.hex}
            type="button"
            onClick={() => onAction('color', sw.hex)}
            title={`Warna Teks ${sw.label}`}
            style={{ backgroundColor: sw.hex }}
            className="w-3.5 h-3.5 rounded-xs border border-slate-500 hover:scale-110 transition-transform cursor-pointer"
          />
        ))}

        <div className="h-3.5 w-px bg-slate-700 mx-0.5" />

        {/* Case transformation quick selector */}
        <select
          aria-label="Floating selection text case"
          data-testid="floating-toolbar-case-select"
          defaultValue=""
          onChange={(e) => {
            const val = e.target.value;
            if (val) {
              onAction('case', val);
              e.target.value = '';
            }
          }}
          className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-white cursor-pointer"
        >
          <option value="" disabled>
            Aa Case
          </option>
          <option value="upper">UPPERCASE</option>
          <option value="lower">lowercase</option>
          <option value="title">Title Case</option>
          <option value="sentence">Sentence case</option>
          <option value="toggle">tOGGLE cASE</option>
        </select>

        {/* Alignment & Indent */}
        {showBlockControls && (
          <>
            <button
              type="button"
              onClick={() => onAction('align', 'left')}
              className="p-1 rounded hover:bg-slate-800 cursor-pointer"
              title="Rata Kiri"
            >
              <AlignLeft className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onAction('align', 'center')}
              className="p-1 rounded hover:bg-slate-800 cursor-pointer"
              title="Rata Tengah"
            >
              <AlignCenter className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onAction('align', 'right')}
              className="p-1 rounded hover:bg-slate-800 cursor-pointer"
              title="Rata Kanan"
            >
              <AlignRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onAction('align', 'justify')}
              className="p-1 rounded hover:bg-slate-800 cursor-pointer"
              title="Rata Kiri-Kanan"
            >
              <AlignJustify className="w-3 h-3" />
            </button>
            {onExtendedAction && (
              <>
                <button
                  type="button"
                  onClick={() => onExtendedAction('indent', '-1')}
                  className="p-1 rounded hover:bg-slate-800 cursor-pointer"
                  title={lang === 'id' ? 'Kurangi Indentasi' : 'Outdent'}
                >
                  <IndentDecrease className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onExtendedAction('indent', '1')}
                  className="p-1 rounded hover:bg-slate-800 cursor-pointer"
                  title={lang === 'id' ? 'Tambah Indentasi' : 'Indent'}
                >
                  <IndentIncrease className="w-3 h-3" />
                </button>
              </>
            )}
          </>
        )}

        <div className="h-3.5 w-px bg-slate-700 mx-0.5" />

        <button
          type="button"
          onClick={() => onAction('link')}
          className="p-1 rounded hover:bg-slate-800 text-blue-300 cursor-pointer"
          title={lang === 'id' ? 'Sisipkan Tautan' : 'Insert Link'}
        >
          <Link2 className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={() => onAction('copy')}
          className="p-1 rounded hover:bg-slate-800 cursor-pointer"
          title={lang === 'id' ? 'Salin Teks' : 'Copy Text'}
        >
          <Copy className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={() => onAction('clearFormat')}
          className="p-1 rounded hover:bg-slate-800 text-rose-300 cursor-pointer"
          title={lang === 'id' ? 'Bersihkan Format' : 'Clear Formatting'}
        >
          <Eraser className="w-3 h-3" />
        </button>
        {showReviewComment && (
          <button
            type="button"
            onClick={() => onAction('reviewComment')}
            className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 font-semibold cursor-pointer"
          >
            + {lang === 'id' ? 'Revisi' : 'Comment'}
          </button>
        )}
        {onClose && (
          <button
            type="button"
            data-testid="docs-selection-toolbar-close"
            onClick={onClose}
            className="p-0.5 rounded hover:bg-slate-800 text-slate-400 cursor-pointer ml-auto"
            title="Tutup"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 7. IN-EDITOR MARGINAL REVIEW COMMENTS PANEL (Catatan Revisi Dosen / Reviewer)
 * ============================================================================ */
interface ReviewCommentsSidebarProps {
  lang: Language;
  comments: DocReviewComment[];
  selectedQuote: string;
  onAddComment: (quote: string, body: string, author: string) => void;
  onToggleResolve: (id: string) => void;
  onDeleteComment: (id: string) => void;
  onClose: () => void;
}

export function ReviewCommentsSidebar({
  lang,
  comments,
  selectedQuote,
  onAddComment,
  onToggleResolve,
  onDeleteComment,
  onClose,
}: ReviewCommentsSidebarProps) {
  const [authorName, setAuthorName] = useState('Dosen Pembimbing / Reviewer');
  const [commentBody, setCommentBody] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    onAddComment(
      selectedQuote.trim() || (lang === 'id' ? 'Catatan Halaman Umum' : 'General Page Note'),
      commentBody.trim(),
      authorName.trim() || 'Reviewer'
    );
    setCommentBody('');
  };

  return (
    <aside
      data-testid="docs-review-comments-sidebar"
      className="w-72 sm:w-80 shrink-0 border-l border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] flex flex-col h-full no-print"
    >
      <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-bold text-xs text-slate-900 dark:text-white">
          <MessageSquarePlus className="w-4 h-4 text-amber-500" />
          <span>
            {lang === 'id'
              ? `Komentar Revisi (${comments.length})`
              : `Review Comments (${comments.length})`}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-3 border-b border-slate-200 dark:border-[#232732] bg-amber-50/40 dark:bg-amber-950/15 space-y-2 text-xs"
      >
        {selectedQuote && (
          <div className="px-2 py-1 rounded bg-amber-100/80 dark:bg-amber-500/20 border-l-2 border-amber-500 font-mono text-[10px] text-amber-900 dark:text-amber-200 truncate">
            “{selectedQuote}”
          </div>
        )}
        <input
          type="text"
          value={authorName}
          onChange={(e) => setAuthorName(e.target.value)}
          placeholder={lang === 'id' ? 'Nama Pereviu / Dosen...' : 'Reviewer Name...'}
          className="w-full px-2.5 py-1 rounded-lg bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732]"
        />
        <textarea
          rows={2}
          data-testid="docs-review-comment-input"
          value={commentBody}
          onChange={(e) => setCommentBody(e.target.value)}
          placeholder={
            lang === 'id'
              ? 'Tulis catatan revisi atau masukan pada teks terpilih...'
              : 'Write revision note on selected text...'
          }
          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] resize-none"
        />
        <button
          type="submit"
          data-testid="docs-review-comment-submit-btn"
          className="w-full py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
        >
          + {lang === 'id' ? 'Tambahkan Catatan Revisi' : 'Add Review Comment'}
        </button>
      </form>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
        {comments.length === 0 ? (
          <p className="text-slate-400 text-center py-6">
            {lang === 'id'
              ? 'Belum ada komentar revisi. Sorot kalimat di kertas lalu tambahkan catatan.'
              : 'No review comments yet. Select text on paper and add a note.'}
          </p>
        ) : (
          comments.map((c) => (
            <div
              key={c.id}
              className={`p-2.5 rounded-xl border space-y-1.5 ${
                c.resolved
                  ? 'border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/10 opacity-75'
                  : 'border-amber-200 dark:border-amber-500/30 bg-white dark:bg-[#0E1117]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold text-slate-800 dark:text-slate-200 truncate">
                  {c.authorName}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onToggleResolve(c.id)}
                    title={c.resolved ? 'Buka kembali' : 'Tandai selesai'}
                    className="p-1 rounded hover:bg-emerald-100 text-emerald-600 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteComment(c.id)}
                    title="Hapus komentar"
                    className="p-1 rounded hover:bg-rose-100 text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {c.selectedQuote && (
                <div className="px-2 py-0.5 rounded bg-amber-100/70 dark:bg-amber-500/15 border-l-2 border-amber-500 font-mono text-[10px] text-amber-900 dark:text-amber-200 truncate">
                  “{c.selectedQuote}”
                </div>
              )}
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{c.body}</p>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
