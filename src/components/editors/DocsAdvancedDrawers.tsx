import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Check,
  CheckCircle2,
  DownloadCloud,
  ExternalLink,
  FilePlus,
  GitBranch,
  Grid,
  Link2,
  MessageSquarePlus,
  Move,
  Plus,
  Sliders,
  SpellCheck,
  Table,
  Trash2,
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
} from '../../types/desk';
import {
  addWordToPersonalDictionary,
  fetchUpstreamHunspellDictionary,
  getHunspellDictionaryStats,
  HUNSPELL_12_LANGUAGES,
  importCustomHunspellFiles,
  scanDocumentSpellCheck,
} from '../../utils/hunspellEngine';

/* ============================================================================
 * 1. INTERACTIVE 20x20 GOOGLE DOCS STYLE TABLE GRID PICKER
 * ============================================================================ */
interface TableGridPickerPopoverProps {
  lang: Language;
  onInsertTableHtml: (html: string) => void;
}

export function TableGridPickerPopover({ lang, onInsertTableHtml }: TableGridPickerPopoverProps) {
  const [open, setOpen] = useState(false);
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
    setOpen(false);
  };

  return (
    <div className="relative inline-block">
      <button
        type="button"
        data-testid="docs-table-grid-picker-btn"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 cursor-pointer"
      >
        <Table className="w-3.5 h-3.5 text-blue-600" />
        <span>{lang === 'id' ? 'Tabel (Grid 20×20)' : 'Table (20×20 Grid)'}</span>
      </button>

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
              onClick={() => setOpen(false)}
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
  lang: Language;
  pageLayout: DocPageLayoutConfig;
  onUpdatePageLayout: (patch: Partial<DocPageLayoutConfig>) => void;
}

export function InteractivePaperRuler({
  lang,
  pageLayout,
  onUpdatePageLayout,
}: InteractivePaperRulerProps) {
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const customMargins: DocCustomMarginsMm = pageLayout.customMarginsMm || {
    top: 25.4,
    bottom: 25.4,
    left: 25.4,
    right: 25.4,
    unit: 'mm',
  };
  const leftMarginMm =
    pageLayout.margins === 'narrow'
      ? 12.7
      : pageLayout.margins === 'wide'
      ? 31.8
      : pageLayout.margins === 'custom'
      ? customMargins.left
      : 25.4;
  const rightMarginMm =
    pageLayout.margins === 'narrow'
      ? 12.7
      : pageLayout.margins === 'wide'
      ? 31.8
      : pageLayout.margins === 'custom'
      ? customMargins.right
      : 25.4;
  const firstLineIndentMm = pageLayout.firstLineIndentMm || 0;

  const totalMm = 210; // A4 width reference
  const leftPct = Math.max(2, Math.min(40, (leftMarginMm / totalMm) * 100));
  const rightPct = Math.max(2, Math.min(40, (rightMarginMm / totalMm) * 100));
  const indentPct = Math.max(
    leftPct,
    Math.min(75, leftPct + (firstLineIndentMm / totalMm) * 100)
  );

  const handleRulerDrag = (
    kind: 'left' | 'right' | 'indent',
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    const bar = rulerRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();

    const onMove = (ev: MouseEvent) => {
      const relX = Math.max(0, Math.min(rect.width, ev.clientX - rect.left));
      const mm = Math.round((relX / rect.width) * totalMm);
      if (kind === 'left') {
        const clamped = Math.max(5, Math.min(70, mm));
        onUpdatePageLayout({
          margins: 'custom',
          customMarginsMm: { ...customMargins, left: clamped },
        });
      } else if (kind === 'right') {
        const fromRightMm = Math.max(5, Math.min(70, totalMm - mm));
        onUpdatePageLayout({
          margins: 'custom',
          customMarginsMm: { ...customMargins, right: fromRightMm },
        });
      } else {
        const indentMm = Math.max(0, Math.min(60, mm - leftMarginMm));
        onUpdatePageLayout({ firstLineIndentMm: indentMm });
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      ref={rulerRef}
      data-testid="docs-interactive-ruler"
      className="relative mx-auto mb-2 max-w-[816px] h-6 rounded-md bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] select-none overflow-hidden no-print shadow-2xs"
      title={
        lang === 'id'
          ? 'Garis Mistar (Ruler): Geser segitiga biru untuk mengatur Margin Kiri, Inden Baris Pertama, dan Margin Kanan'
          : 'Interactive Ruler: Drag blue markers to adjust Left Margin, First-Line Indent, and Right Margin'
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

      {/* Centimeter Ticks (0..21 cm) */}
      <div className="relative h-full flex items-end justify-between px-2 font-mono text-[9px] text-slate-400">
        {Array.from({ length: 22 }).map((_, cm) => (
          <div key={cm} className="flex flex-col items-center">
            {cm > 0 && cm < 21 && <span>{cm}</span>}
            <div className="w-px h-1.5 bg-slate-300 dark:bg-slate-600" />
          </div>
        ))}
      </div>

      {/* Left Margin Marker */}
      <button
        type="button"
        onMouseDown={(e) => handleRulerDrag('left', e)}
        style={{ left: `${leftPct}%` }}
        title={`Margin Kiri: ${leftMarginMm.toFixed(1)} mm`}
        className="absolute bottom-0 -translate-x-1/2 w-3 h-3 bg-blue-600 hover:bg-blue-700 text-white rounded-t-xs cursor-ew-resize"
      />

      {/* First-Line Indent Marker */}
      <button
        type="button"
        onMouseDown={(e) => handleRulerDrag('indent', e)}
        style={{ left: `${indentPct}%` }}
        title={`Inden Baris Pertama: ${firstLineIndentMm.toFixed(1)} mm`}
        className="absolute top-0 -translate-x-1/2 w-3 h-2.5 bg-indigo-500 hover:bg-indigo-600 rounded-b-xs cursor-ew-resize"
      />

      {/* Right Margin Marker */}
      <button
        type="button"
        onMouseDown={(e) => handleRulerDrag('right', e)}
        style={{ right: `${rightPct}%` }}
        title={`Margin Kanan: ${rightMarginMm.toFixed(1)} mm`}
        className="absolute bottom-0 translate-x-1/2 w-3 h-3 bg-blue-600 hover:bg-blue-700 text-white rounded-t-xs cursor-ew-resize"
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
  if (!open) return null;

  const embeddableDocs = allDocuments.filter((d) =>
    ['metrics', 'sheets', 'ekonometrics', 'flowcharts', 'draw', 'craft', 'design'].includes(d.type)
  );

  const starterEmbeds = [
    {
      id: 'starter-metrics',
      app: 'VZ Metrics (metrics.vz.gay)',
      title: 'Grafik Statistik Pertumbuhan Kuartalan (Q1–Q4)',
      html: `<div data-vz-embed="metrics" style="margin:14px 0;padding:14px;border-radius:10px;border:1px solid #bfdbfe;background:#eff6ff"><div style="font-weight:700;font-size:11pt;color:#1e3a8a;margin-bottom:8px">📊 VZ Metrics — Statistik Pertumbuhan Kuartalan (Q1–Q4)</div><table style="width:100%;border-collapse:collapse;font-size:10pt;background:#ffffff"><thead><tr><th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left">Kuartal</th><th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left">Target</th><th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left">Realisasi</th><th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left">Pertumbuhan</th></tr></thead><tbody><tr><td style="border:1px solid #cbd5e1;padding:6px 8px">Q1 2026</td><td style="border:1px solid #cbd5e1;padding:6px 8px">1.200</td><td style="border:1px solid #cbd5e1;padding:6px 8px">1.380</td><td style="border:1px solid #cbd5e1;padding:6px 8px;color:#15803d;font-weight:600">+15.0%</td></tr><tr><td style="border:1px solid #cbd5e1;padding:6px 8px">Q2 2026</td><td style="border:1px solid #cbd5e1;padding:6px 8px">1.500</td><td style="border:1px solid #cbd5e1;padding:6px 8px">1.740</td><td style="border:1px solid #cbd5e1;padding:6px 8px;color:#15803d;font-weight:600">+16.0%</td></tr></tbody></table></div><p><br></p>`,
    },
    {
      id: 'starter-ekonometrics',
      app: 'VZ Ekonometrics (ekonometrics.vz.gay)',
      title: 'Ringkasan Regresi OLS & Uji Signifikansi (R² = 0.894)',
      html: `<div data-vz-embed="ekonometrics" style="margin:14px 0;padding:14px;border-radius:10px;border:1px solid #c7d2fe;background:#eef2ff"><div style="font-weight:700;font-size:11pt;color:#312e81;margin-bottom:6px">📈 VZ Ekonometrics — Model Regresi Linier Berganda (OLS)</div><p style="font-family:monospace;font-size:10pt;margin:4px 0">Y = 14.280 + 0.742·X₁ + 0.318·X₂ (R² = 0.894, F-stat = 42.6, p-value &lt; 0.001)</p></div><p><br></p>`,
    },
    {
      id: 'starter-flowcharts',
      app: 'VZ Flowcharts (flowcharts.vz.gay)',
      title: 'Diagram Alir Prosedur Persetujuan Akademik / Riset',
      html: `<div data-vz-embed="flowcharts" style="margin:14px 0;padding:14px;border-radius:10px;border:1px solid #a7f3d0;background:#ecfdf5"><div style="font-weight:700;font-size:11pt;color:#065f46;margin-bottom:6px">🔀 VZ Flowcharts — Alur Verifikasi &amp; Persetujuan</div><p style="font-family:monospace;font-size:10pt;margin:4px 0">[Pengajuan Dokumen] ──► [Verifikasi Reviewer] ──► [Revisi / Paraf] ──► [Publikasi Resmi]</p></div><p><br></p>`,
    },
  ];

  const handleEmbedWorkspaceDoc = (d: DeskDocument) => {
    const summary =
      d.metricsData?.series?.map((k) => `${k.date}: ${k.views} views`).join(' · ') ||
      d.flowchartData?.nodes?.map((n) => n.label).join(' → ') ||
      `ID Berkas: ${d.id} · Diperbarui ${d.updatedAt}`;
    const html = `<div data-vz-embed="${d.type}" data-vz-doc-id="${d.id}" style="margin:14px 0;padding:14px;border-radius:10px;border:1px solid #cbd5e1;background:#f8fafc"><div style="font-weight:700;font-size:11pt;color:#0f172a;margin-bottom:4px">🔗 ${d.title} (${d.type}.vz.gay)</div><p style="font-size:10pt;color:#334155;margin:0">${summary}</p></div><p><br></p>`;
    onInsertEmbedHtml(html);
    onClose();
  };

  return (
    <div
      data-testid="docs-cross-app-embed-modal"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-blue-600" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">
              {lang === 'id'
                ? 'Sisipkan Diagram, Grafik & Statistik Lintas Aplikasi (VZ Suite)'
                : 'Insert Cross-App Diagrams, Charts & Statistics'}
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

        <div className="p-5 max-h-[70vh] overflow-y-auto space-y-4 text-xs">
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
                      {lang === 'id' ? 'Sematkan' : 'Embed'}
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
  content: string;
  spellCheckLang: DocSpellCheckLang;
  onChangeSpellCheckLang: (lang: DocSpellCheckLang) => void;
  onReplaceWordInDoc: (oldWord: string, newWord: string) => void;
  onClose: () => void;
}

export function HunspellSpellCheckModal({
  open,
  lang,
  content,
  spellCheckLang,
  onChangeSpellCheckLang,
  onReplaceWordInDoc,
  onClose,
}: HunspellSpellCheckModalProps) {
  const [dictTick, setDictTick] = useState(0);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [customWordInput, setCustomWordInput] = useState('');

  if (!open) return null;

  const issues = scanDocumentSpellCheck(content, spellCheckLang, 40);
  const stats = getHunspellDictionaryStats(spellCheckLang);

  const handleLoadUpstream = async () => {
    setLoadingRemote(true);
    setStatusMsg(null);
    const res = await fetchUpstreamHunspellDictionary(spellCheckLang);
    setLoadingRemote(false);
    setDictTick((n) => n + 1);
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

  const handleUploadDicAffOxt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const res = await importCustomHunspellFiles(spellCheckLang, files);
    setDictTick((n) => n + 1);
    setStatusMsg(res.summary);
    e.target.value = '';
  };

  const handleAddPersonalWord = (word: string) => {
    addWordToPersonalDictionary(word, spellCheckLang);
    setCustomWordInput('');
    setDictTick((n) => n + 1);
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
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732]">
            <div className="flex items-center gap-2">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {lang === 'id' ? 'Bahasa Kamus:' : 'Language:'}
              </label>
              <select
                data-testid="hunspell-modal-lang-select"
                value={spellCheckLang}
                onChange={(e) => onChangeSpellCheckLang(e.target.value as DocSpellCheckLang)}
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
                onClick={() => void handleLoadUpstream()}
                disabled={loadingRemote}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
              >
                <DownloadCloud className="w-3.5 h-3.5" />
                <span>
                  {loadingRemote
                    ? 'Memuat...'
                    : lang === 'id'
                    ? 'Sinkron GitHub (.dic/.aff)'
                    : 'Sync GitHub (.dic/.aff)'}
                </span>
              </button>

              <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-500/50 bg-emerald-50/80 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Impor .dic / .aff / .oxt' : 'Import .dic / .aff / .oxt'}</span>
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

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
            <span>
              Kamus Pribadi ({spellCheckLang.toUpperCase()}): {stats.personalWordCount} kata · Kamus Kustom: {stats.hasCustomDic ? 'Aktif' : 'Bawaan'}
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
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400 text-sm">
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
                      onClick={() => onReplaceWordInDoc(iss.word, sug)}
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
