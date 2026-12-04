import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownZA,
  ArrowUpAZ,
  BookOpen,
  Download,
  Eraser,
  ExternalLink,
  FileSpreadsheet,
  Grid3x3,
  LayoutTemplate,
  Lock,
  Maximize2,
  Minimize2,
  Plus,
  Printer,
  RotateCcw,
  Ruler,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DESK_COPY } from '../../data/i18n';
import type { BuiltInTemplate } from '../../data/templatesGallery';
import type {
  CollaboratorPresence,
  DeskDocument,
  DocMarginPreset,
  DocPageLayoutConfig,
  DocPaperSize,
  Language,
  MeasurementUnit,
  SheetCellStyle,
  SheetData,
  SheetFormulaDialect,
} from '../../types/desk';
import { resolveFontFamilyCss } from '../../utils/customFonts';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import { sheetToOdsXml } from '../../utils/exportFormats';
import {
  transformTextCase,
  type TextCaseMode,
} from '../../utils/hunspellEngine';
import {
  formatLengthFromMm,
  formatPaperDimensions,
  formatPaperSizeOptionLabel,
  getUnitInputStep,
  getUnitShortLabel,
  mmToUnit,
  unitToMm,
  useMeasurementUnit,
} from '../../utils/measurementUnit';
import { convertOfficeOrLibreFileToVzDesk } from '../../utils/officeConverter';
import type { PrintExportOptions } from '../../utils/pdfPrintEngine';
import {
  colIndexToLetter,
  evaluateSheet,
  formatCellRef,
  parseCsvToSheet,
  SHEET_FORMULA_CATALOG,
  sheetToCsv,
  sheetToExcelXml,
} from '../../utils/sheetEngine';
import {
  applyBorderPresetToRange,
  clearRangeFromSheet,
  computeSheetPrintPageBreaks,
  deleteSelectedColsFromSheet,
  deleteSelectedRowsFromSheet,
  formatSelectionLabel,
  getSelectedCellRefs,
  isCellInSelection,
  normalizeSelectionRange,
  parseCellRefToCoords,
  resetSheetTable,
  selectAllCellsRange,
  selectCellRange,
  selectColRange,
  selectRowRange,
  type SheetBorderPreset,
  type SheetSelectionRange,
} from '../../utils/sheetSelection';
import { ColorPickerPopover } from '../ColorPickerPopover';
import { EditorRibbon } from '../EditorRibbon';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import {
  InteractivePaperRuler,
  InteractiveVerticalPaperRuler,
} from './DocsAdvancedDrawers';
import { VisualTextStyleBar } from './UniversalRichTextField';

interface SheetsEditorProps {
  doc: DeskDocument;
  lang: Language;
  collaborators: CollaboratorPresence[];
  clientId: string;
  onChangeSheet: (sheet: SheetData) => void;
  onActiveCellChange: (cellRef: string) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}

const BORDER_PRESETS: Array<{
  id: SheetBorderPreset;
  labelId: string;
  labelEn: string;
  icon: string;
}> = [
  { id: 'all', labelId: 'Semua Garis', labelEn: 'All Borders', icon: '⊞' },
  { id: 'outer', labelId: 'Garis Luar', labelEn: 'Outer Box', icon: '▢' },
  { id: 'inner', labelId: 'Garis Dalam', labelEn: 'Inner Grid', icon: '┼' },
  { id: 'horizontal', labelId: 'Horizontal', labelEn: 'Horizontal', icon: '═' },
  { id: 'vertical', labelId: 'Vertikal', labelEn: 'Vertical', icon: '║' },
  { id: 'top', labelId: 'Garis Atas', labelEn: 'Top Border', icon: '▔' },
  { id: 'bottom', labelId: 'Garis Bawah', labelEn: 'Bottom Border', icon: '▁' },
  { id: 'left', labelId: 'Garis Kiri', labelEn: 'Left Border', icon: '▏' },
  { id: 'right', labelId: 'Garis Kanan', labelEn: 'Right Border', icon: '▕' },
  { id: 'none', labelId: 'Hapus Garis', labelEn: 'Clear Borders', icon: '✕' },
];

export function SheetsEditor({
  doc,
  lang,
  collaborators,
  clientId,
  onChangeSheet,
  onActiveCellChange,
  onOpenPrintPreview,
}: SheetsEditorProps) {
  const t = DESK_COPY[lang].editors.sheets;
  const sheet: SheetData = doc.sheetData ?? { columns: 6, rows: 14, cells: {} };
  const [selectedRef, setSelectedRef] = useState<string>('A1');
  const [selectionRange, setSelectionRange] = useState<SheetSelectionRange>(() =>
    selectCellRange(0, 0)
  );
  const [editingCellRef, setEditingCellRef] = useState<string | null>(null);
  const [dragState, setDragState] = useState<
    | { kind: 'cell'; anchorRow: number; anchorCol: number }
    | { kind: 'row'; anchorRow: number }
    | { kind: 'col'; anchorCol: number }
    | null
  >(null);
  const [borderMenuOpen, setBorderMenuOpen] = useState(false);
  const [borderColor, setBorderColor] = useState('#334155');
  const [borderStyleSpec, setBorderStyleSpec] = useState<'1px solid' | '2px solid' | '1px dashed' | '3px double'>('1px solid');
  const [deleteMenuOpen, setDeleteMenuOpen] = useState(false);
  const [deletePopoverPos, setDeletePopoverPos] = useState<{ top: number; left: number } | null>(null);
  const [confirmResetTable, setConfirmResetTable] = useState(false);
  const [cellSelectionAnchor, setCellSelectionAnchor] = useState<{
    top: number;
    left: number;
    placement: 'above' | 'below';
  } | null>(null);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [formulaGuideOpen, setFormulaGuideOpen] = useState(false);
  const [formulaGuideDisplayMode, setFormulaGuideDisplayMode] = useState<'inline' | 'popup'>('popup');
  const [formulaCategoryFilter, setFormulaCategoryFilter] = useState<string>('all');
  const [formulaQuery, setFormulaQuery] = useState('');
  const [convertNotice, setConvertNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const borderPopoverRef = useRef<HTMLDivElement | null>(null);
  const deleteTriggerRef = useRef<HTMLButtonElement | null>(null);
  const deletePopoverRef = useRef<HTMLDivElement | null>(null);

  const [unit, setUnit] = useMeasurementUnit();
  const sheetPageLayout: DocPageLayoutConfig = useMemo(
    () => ({
      paperSize: sheet.pageLayout?.paperSize || 'a4',
      customWidthMm: sheet.pageLayout?.customWidthMm ?? 210,
      customHeightMm: sheet.pageLayout?.customHeightMm ?? 297,
      orientation: sheet.pageLayout?.orientation || 'landscape',
      margins: sheet.pageLayout?.margins || 'normal',
      customMarginsMm: sheet.pageLayout?.customMarginsMm || {
        top: 25.4,
        bottom: 25.4,
        left: 25.4,
        right: 25.4,
        unit: 'mm',
      },
      columns: 1,
      lineSpacing: '1.15',
      pageNumberPosition: sheet.pageLayout?.pageNumberPosition || 'none',
      pageNumberFormat: sheet.pageLayout?.pageNumberFormat || 'number',
      headerText: sheet.pageLayout?.headerText || '',
      footerText: sheet.pageLayout?.footerText || '',
      showRuler: sheet.pageLayout?.showRuler !== false,
      firstLineIndentMm: sheet.pageLayout?.firstLineIndentMm ?? 0,
    }),
    [sheet.pageLayout]
  );

  const showPrintPageBreaks = sheet.showPrintPageBreaks !== false;

  const updateSheetPageLayout = (patch: Partial<DocPageLayoutConfig>) => {
    onChangeSheet({
      ...sheet,
      pageLayout: {
        ...sheetPageLayout,
        ...patch,
      },
    });
  };

  const toggleShowPrintPageBreaks = () => {
    onChangeSheet({
      ...sheet,
      showPrintPageBreaks: !showPrintPageBreaks,
    });
  };

  const printMetrics = useMemo(
    () => computeSheetPrintPageBreaks(sheet.rows, sheet.columns, sheetPageLayout),
    [sheet.rows, sheet.columns, sheetPageLayout]
  );

  const colBreakSet = useMemo(
    () => new Set(printMetrics.colBreakIndices),
    [printMetrics.colBreakIndices]
  );

  const rowBreakSet = useMemo(
    () => new Set(printMetrics.rowBreakIndices),
    [printMetrics.rowBreakIndices]
  );

  const syncCellInputSelectionAnchor = (input: HTMLInputElement | null) => {
    if (!input) {
      setCellSelectionAnchor(null);
      return;
    }
    const start = input.selectionStart;
    const end = input.selectionEnd;
    if (start === null || end === null || start === end) {
      setCellSelectionAnchor(null);
      return;
    }
    const rect = input.getBoundingClientRect();
    const placement: 'above' | 'below' = rect.top > 84 ? 'above' : 'below';
    const top =
      placement === 'above'
        ? Math.max(8, rect.top - 52)
        : Math.min(window.innerHeight - 54, rect.bottom + 8);
    const halfBarWidth = Math.min(355, Math.floor((window.innerWidth - 24) / 2));
    const left = Math.max(
      halfBarWidth + 12,
      Math.min(window.innerWidth - halfBarWidth - 12, rect.left + rect.width / 2)
    );
    setCellSelectionAnchor({ top, left, placement });
  };

  useEffect(() => {
    if (!dragState) return;
    const stopDrag = () => setDragState(null);
    window.addEventListener('pointerup', stopDrag);
    return () => window.removeEventListener('pointerup', stopDrag);
  }, [dragState]);

  useEffect(() => {
    if (!borderMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (borderPopoverRef.current && !borderPopoverRef.current.contains(e.target as Node)) {
        setBorderMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [borderMenuOpen]);

  useEffect(() => {
    if (!deleteMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        deletePopoverRef.current &&
        !deletePopoverRef.current.contains(e.target as Node) &&
        deleteTriggerRef.current &&
        !deleteTriggerRef.current.contains(e.target as Node)
      ) {
        setDeleteMenuOpen(false);
        setConfirmResetTable(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [deleteMenuOpen]);

  const evaluated = useMemo(() => evaluateSheet(sheet), [sheet]);

  const selectedCellRefs = useMemo(
    () => getSelectedCellRefs(selectionRange, sheet.rows, sheet.columns),
    [selectionRange, sheet.rows, sheet.columns]
  );

  const normalizedRange = useMemo(
    () => normalizeSelectionRange(selectionRange, sheet.rows, sheet.columns),
    [selectionRange, sheet.rows, sheet.columns]
  );

  const selectionLabel = useMemo(
    () => formatSelectionLabel(selectionRange, sheet.rows, sheet.columns, lang),
    [selectionRange, sheet.rows, sheet.columns, lang]
  );

  const activeCellStyle: SheetCellStyle = sheet.cellStyles?.[selectedRef] || {};

  const updateSelectedCellsStyle = (patch: Partial<SheetCellStyle>) => {
    const nextStyles: Record<string, SheetCellStyle> = { ...(sheet.cellStyles || {}) };
    const targets = selectedCellRefs.length > 0 ? selectedCellRefs : [selectedRef];
    for (const ref of targets) {
      nextStyles[ref] = { ...(nextStyles[ref] || {}), ...patch };
    }
    onChangeSheet({
      ...sheet,
      cellStyles: nextStyles,
    });
  };

  const applySelectedCellsCaseTransform = (mode: TextCaseMode) => {
    const targets = selectedCellRefs.length > 0 ? selectedCellRefs : [selectedRef];
    const nextCells = { ...sheet.cells };
    let changed = false;
    for (const ref of targets) {
      const rawVal = nextCells[ref] ?? '';
      if (rawVal && !rawVal.trim().startsWith('=')) {
        nextCells[ref] = transformTextCase(rawVal, mode);
        changed = true;
      }
    }
    if (changed) {
      onChangeSheet({ ...sheet, cells: nextCells });
    }
  };

  const applyBorderPreset = (preset: SheetBorderPreset) => {
    const borderCss = `${borderStyleSpec} ${borderColor}`;
    const nextStyles = applyBorderPresetToRange(
      sheet.cellStyles,
      selectionRange,
      sheet.rows,
      sheet.columns,
      preset,
      borderCss
    );
    onChangeSheet({
      ...sheet,
      cellStyles: nextStyles,
    });
    setBorderMenuOpen(false);
  };

  const clearSelectedCellsContent = () => {
    onChangeSheet(clearRangeFromSheet(sheet, selectionRange, 'content'));
  };

  const handleClearSelection = (mode: 'content' | 'format' | 'both') => {
    onChangeSheet(clearRangeFromSheet(sheet, selectionRange, mode));
    setDeleteMenuOpen(false);
    setConfirmResetTable(false);
  };

  const handleDeleteSelectedRows = () => {
    const next = deleteSelectedRowsFromSheet(sheet, selectionRange);
    onChangeSheet(next);
    const clampedRow = Math.min(normalizedRange.minRow, Math.max(0, next.rows - 1));
    const clampedCol = Math.min(normalizedRange.minCol, Math.max(0, next.columns - 1));
    const nextRef = formatCellRef(clampedCol, clampedRow);
    setSelectedRef(nextRef);
    setSelectionRange(selectCellRange(clampedRow, clampedCol));
    setEditingCellRef(null);
    setCellSelectionAnchor(null);
    onActiveCellChange(nextRef);
    setDeleteMenuOpen(false);
    setConfirmResetTable(false);
  };

  const handleDeleteSelectedCols = () => {
    const next = deleteSelectedColsFromSheet(sheet, selectionRange);
    onChangeSheet(next);
    const clampedRow = Math.min(normalizedRange.minRow, Math.max(0, next.rows - 1));
    const clampedCol = Math.min(normalizedRange.minCol, Math.max(0, next.columns - 1));
    const nextRef = formatCellRef(clampedCol, clampedRow);
    setSelectedRef(nextRef);
    setSelectionRange(selectCellRange(clampedRow, clampedCol));
    setEditingCellRef(null);
    setCellSelectionAnchor(null);
    onActiveCellChange(nextRef);
    setDeleteMenuOpen(false);
    setConfirmResetTable(false);
  };

  const handleResetTable = () => {
    const next = resetSheetTable(sheet, 12, 6);
    onChangeSheet(next);
    setSelectedRef('A1');
    setSelectionRange(selectCellRange(0, 0));
    setEditingCellRef(null);
    setCellSelectionAnchor(null);
    onActiveCellChange('A1');
    setDeleteMenuOpen(false);
    setConfirmResetTable(false);
  };

  const toggleDeleteMenu = () => {
    if (deleteMenuOpen) {
      setDeleteMenuOpen(false);
      setConfirmResetTable(false);
      return;
    }
    const rect = deleteTriggerRef.current?.getBoundingClientRect();
    if (rect) {
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - 268));
      setDeletePopoverPos({ top: rect.bottom + 6, left });
    }
    setConfirmResetTable(false);
    setDeleteMenuOpen(true);
  };

  const filteredFormulaDocs = useMemo(() => {
    const q = formulaQuery.trim().toLowerCase();
    return SHEET_FORMULA_CATALOG.filter((f) => {
      if (formulaCategoryFilter !== 'all' && f.category !== formulaCategoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.syntax.toLowerCase().includes(q) ||
        f.descriptionId.toLowerCase().includes(q) ||
        f.descriptionEn.toLowerCase().includes(q)
      );
    });
  }, [formulaQuery, formulaCategoryFilter]);

  const formulaNewWindowUrl = useMemo(() => {
    if (typeof window === 'undefined' || typeof Blob === 'undefined') return '#';
    const rowsHtml = SHEET_FORMULA_CATALOG.map(
      (item) => `
      <div class="card" data-cat="${item.category}" data-search="${(
        item.name +
        ' ' +
        item.syntax +
        ' ' +
        item.descriptionId +
        ' ' +
        item.descriptionEn
      )
        .toLowerCase()
        .replace(/"/g, '&quot;')}">
        <div class="card-head">
          <span class="fn">${item.name}</span>
          <span class="cat">${item.category.toUpperCase()}</span>
        </div>
        <code class="syn">${item.syntax}</code>
        <p class="desc">${lang === 'id' ? item.descriptionId : item.descriptionEn}</p>
        <button type="button" class="copy-btn" onclick="navigator.clipboard.writeText('${item.syntax.replace(
          /'/g,
          "\\'"
        )}');this.textContent='Tersalin ✓';setTimeout(()=>this.textContent='Salin Rumus',1200)">Salin Rumus</button>
      </div>`
    ).join('');
    const html = `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Panduan ${SHEET_FORMULA_CATALOG.length} Rumus VZ Sheets — sheets.vz.gay</title>
  <style>
    *{box-sizing:border-box}
    body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#0b0d11;color:#f1f5f9;padding:24px}
    .wrap{max-width:1180px;margin:0 auto}
    .top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px;padding-bottom:14px;border-bottom:1px solid #232732}
    h1{font-size:18px;margin:0;color:#fff}
    .sub{font-size:12px;color:#94a3b8;margin-top:4px}
    .controls{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
    input,select{background:#13161c;border:1px solid #232732;color:#fff;padding:8px 12px;border-radius:8px;font-size:12px}
    .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}
    .card{background:#13161c;border:1px solid #232732;border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:6px}
    .card-head{display:flex;justify-content:space-between;align-items:center}
    .fn{font-family:monospace;font-weight:700;font-size:13px;color:#60a5fa}
    .cat{font-family:monospace;font-size:10px;color:#94a3b8;background:#1c202b;padding:2px 6px;border-radius:4px}
    .syn{font-family:monospace;font-size:11px;color:#e2e8f0;background:#0b0d11;padding:4px 6px;border-radius:6px;overflow-x:auto}
    .desc{font-size:11px;color:#94a3b8;margin:0;line-height:1.4;flex:1}
    .copy-btn{margin-top:4px;background:#1e293b;border:1px solid #334155;color:#e2e8f0;padding:5px 10px;border-radius:6px;font-size:11px;cursor:pointer;font-weight:600}
    .copy-btn:hover{background:#2563eb;border-color:#2563eb;color:#fff}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="top">
      <div>
        <h1>Panduan Lengkap ${SHEET_FORMULA_CATALOG.length} Rumus VZ Sheets (sheets.vz.gay)</h1>
        <div class="sub">Kompatibel MS Excel, Google Sheets & LibreOffice Calc — mendukung pemisah argumen koma (,) maupun titik koma (;)</div>
      </div>
      <div class="controls">
        <select id="cat" onchange="filterCards()">
          <option value="all">Semua Kategori (${SHEET_FORMULA_CATALOG.length})</option>
          <option value="math">Math & Trig</option>
          <option value="stats">Statistics</option>
          <option value="logic">Logic</option>
          <option value="lookup">Lookup & Ref</option>
          <option value="text">Text</option>
          <option value="date">Date & Time</option>
          <option value="finance">Finance</option>
        </select>
        <input id="q" type="search" placeholder="Cari rumus (VLOOKUP, XLOOKUP, PMT, MODE...)" oninput="filterCards()" />
      </div>
    </div>
    <div id="grid" class="grid">${rowsHtml}</div>
  </div>
  <script>
    function filterCards(){
      var q=(document.getElementById('q').value||'').toLowerCase().trim();
      var cat=document.getElementById('cat').value;
      var cards=document.querySelectorAll('.card');
      cards.forEach(function(c){
        var matchCat=(cat==='all'||c.getAttribute('data-cat')===cat);
        var matchQ=(!q||c.getAttribute('data-search').indexOf(q)!==-1);
        c.style.display=(matchCat&&matchQ)?'flex':'none';
      });
    }
  </script>
</body>
</html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    return URL.createObjectURL(blob);
  }, [lang]);

  useEffect(() => {
    return () => {
      if (formulaNewWindowUrl.startsWith('blob:')) {
        URL.revokeObjectURL(formulaNewWindowUrl);
      }
    };
  }, [formulaNewWindowUrl]);

  const numericStats = useMemo(() => {
    const nums: number[] = [];
    const keysToInspect =
      selectedCellRefs.length > 1 ? selectedCellRefs : Object.keys(evaluated);
    for (const key of keysToInspect) {
      const ev = evaluated[key];
      if (ev && ev.numeric !== null && !ev.error && Number.isFinite(ev.numeric)) {
        nums.push(ev.numeric);
      }
    }
    const sum = nums.reduce((acc, n) => acc + n, 0);
    const avg = nums.length > 0 ? sum / nums.length : 0;
    return {
      count: nums.length,
      sum,
      avg,
      fromSelection: selectedCellRefs.length > 1,
    };
  }, [evaluated, selectedCellRefs]);

  const peerCellMap = useMemo(() => {
    const map = new Map<string, CollaboratorPresence>();
    for (const peer of collaborators) {
      if (peer.clientId !== clientId && peer.activeCell) {
        map.set(peer.activeCell, peer);
      }
    }
    return map;
  }, [collaborators, clientId]);

  const selectCell = (ref: string, preserveRange = false) => {
    setSelectedRef(ref);
    onActiveCellChange(ref);
    if (!preserveRange) {
      const { row, col } = parseCellRefToCoords(ref);
      setSelectionRange(selectCellRange(row, col));
    }
  };

  const handleSelectAllTable = () => {
    setSelectionRange(selectAllCellsRange(sheet.rows, sheet.columns));
    setSelectedRef('A1');
    setEditingCellRef(null);
    onActiveCellChange('A1');
  };

  const handleColHeaderPointerDown = (cIdx: number, shiftKey: boolean) => {
    setEditingCellRef(null);
    if (shiftKey) {
      setSelectionRange((prev) =>
        selectColRange(prev.startCol, cIdx, sheet.rows)
      );
    } else {
      setSelectionRange(selectColRange(cIdx, cIdx, sheet.rows));
      setDragState({ kind: 'col', anchorCol: cIdx });
    }
    const topRef = formatCellRef(cIdx, 0);
    setSelectedRef(topRef);
    onActiveCellChange(topRef);
  };

  const handleRowHeaderPointerDown = (rIdx: number, shiftKey: boolean) => {
    setEditingCellRef(null);
    if (shiftKey) {
      setSelectionRange((prev) =>
        selectRowRange(prev.startRow, rIdx, sheet.columns)
      );
    } else {
      setSelectionRange(selectRowRange(rIdx, rIdx, sheet.columns));
      setDragState({ kind: 'row', anchorRow: rIdx });
    }
    const leftRef = formatCellRef(0, rIdx);
    setSelectedRef(leftRef);
    onActiveCellChange(leftRef);
  };

  const handleCellPointerDown = (
    rIdx: number,
    cIdx: number,
    shiftKey: boolean
  ) => {
    const ref = formatCellRef(cIdx, rIdx);
    if (shiftKey) {
      setEditingCellRef(null);
      setSelectionRange((prev) => ({
        startRow: prev.startRow,
        startCol: prev.startCol,
        endRow: rIdx,
        endCol: cIdx,
        mode: prev.startRow === rIdx && prev.startCol === cIdx ? 'cell' : 'range',
      }));
      setSelectedRef(ref);
      onActiveCellChange(ref);
      return;
    }
    setSelectedRef(ref);
    onActiveCellChange(ref);
    setSelectionRange(selectCellRange(rIdx, cIdx));
    setDragState({ kind: 'cell', anchorRow: rIdx, anchorCol: cIdx });
  };

  const handleCellPointerEnter = (rIdx: number, cIdx: number) => {
    if (!dragState) return;
    if (dragState.kind === 'cell') {
      const moved = rIdx !== dragState.anchorRow || cIdx !== dragState.anchorCol;
      if (moved) {
        setEditingCellRef(null);
      }
      setSelectionRange({
        startRow: dragState.anchorRow,
        startCol: dragState.anchorCol,
        endRow: rIdx,
        endCol: cIdx,
        mode: moved ? 'range' : 'cell',
      });
    } else if (dragState.kind === 'row') {
      setSelectionRange(selectRowRange(dragState.anchorRow, rIdx, sheet.columns));
    } else if (dragState.kind === 'col') {
      setSelectionRange(selectColRange(dragState.anchorCol, cIdx, sheet.rows));
    }
  };

  const [borderPopoverPos, setBorderPopoverPos] = useState<{ top: number; left: number } | null>(null);
  const borderTriggerRef = useRef<HTMLButtonElement | null>(null);

  const toggleBorderMenu = () => {
    if (borderMenuOpen) {
      setBorderMenuOpen(false);
      return;
    }
    const rect = borderTriggerRef.current?.getBoundingClientRect();
    if (rect) {
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - 296));
      setBorderPopoverPos({ top: rect.bottom + 6, left });
    }
    setBorderMenuOpen(true);
  };

  const updateCell = (ref: string, value: string) => {
    const nextCells = { ...sheet.cells };
    if (value === '') {
      delete nextCells[ref];
    } else {
      nextCells[ref] = value;
    }
    onChangeSheet({
      ...sheet,
      cells: nextCells,
    });
  };

  const addRow = () => {
    onChangeSheet({ ...sheet, rows: Math.min(80, sheet.rows + 1) });
  };

  const addColumn = () => {
    onChangeSheet({ ...sheet, columns: Math.min(26, sheet.columns + 1) });
  };

  const activeColIndex = useMemo(() => {
    const letters = selectedRef.replace(/[0-9]/g, '').toUpperCase();
    if (!letters) return 0;
    return Math.max(0, Math.min(sheet.columns - 1, letters.charCodeAt(0) - 65));
  }, [selectedRef, sheet.columns]);

  const sortActiveColumn = (direction: 'asc' | 'desc') => {
    const startRow = 1; // Preserve row 1 header
    const rowData: Array<Record<number, string>> = [];
    for (let r = startRow; r < sheet.rows; r++) {
      const rowObj: Record<number, string> = {};
      let hasAny = false;
      for (let c = 0; c < sheet.columns; c++) {
        const val = sheet.cells[formatCellRef(c, r)] ?? '';
        if (val !== '') hasAny = true;
        rowObj[c] = val;
      }
      if (hasAny) rowData.push(rowObj);
    }
    rowData.sort((a, b) => {
      const av = a[activeColIndex] ?? '';
      const bv = b[activeColIndex] ?? '';
      const an = Number(av);
      const bn = Number(bv);
      if (av !== '' && bv !== '' && Number.isFinite(an) && Number.isFinite(bn)) {
        return direction === 'asc' ? an - bn : bn - an;
      }
      return direction === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
    });
    const nextCells: Record<string, string> = {};
    for (let c = 0; c < sheet.columns; c++) {
      const headerRef = formatCellRef(c, 0);
      if (sheet.cells[headerRef] !== undefined) nextCells[headerRef] = sheet.cells[headerRef];
    }
    rowData.forEach((rowObj, idx) => {
      const targetRow = startRow + idx;
      for (let c = 0; c < sheet.columns; c++) {
        if (rowObj[c]) nextCells[formatCellRef(c, targetRow)] = rowObj[c];
      }
    });
    onChangeSheet({ ...sheet, cells: nextCells });
  };

  const formatEvaluatedCellDisplay = (ev: (typeof evaluated)[string] | undefined): string => {
    if (!ev) return '';
    if (ev.error || ev.numeric === null || !Number.isFinite(ev.numeric)) return ev.display;
    const fmt = sheet.numberFormat || 'auto';
    if (fmt === 'idr') {
      return `Rp ${Math.round(ev.numeric).toLocaleString('id-ID')}`;
    }
    if (fmt === 'usd') {
      return `$${ev.numeric.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    if (fmt === 'percent') {
      return `${(ev.numeric * 100).toFixed(1)}%`;
    }
    return ev.display;
  };

  const insertQuickFormula = (fnName: 'SUM' | 'AVERAGE' | 'MIN' | 'MAX' | 'COUNT') => {
    const colLetter = colIndexToLetter(activeColIndex);
    const lastDataRow = Math.max(2, sheet.rows - 1);
    updateCell(selectedRef, `=${fnName}(${colLetter}2:${colLetter}${lastDataRow})`);
  };

  const handleOpenAndConvertSpreadsheetFile = async (file: File) => {
    setConvertNotice(null);
    const res = await convertOfficeOrLibreFileToVzDesk(file);
    if (res.ok && res.payload.sheetData) {
      onChangeSheet(res.payload.sheetData);
      setSelectedRef('A1');
      setConvertNotice(res.conversionSummary[lang]);
      return;
    }
    // Fallback CSV text reader
    const text = await file.text();
    const parsed = parseCsvToSheet(text);
    onChangeSheet(parsed);
    setSelectedRef('A1');
    setConvertNotice(
      lang === 'id'
        ? `Berkas ${file.name} berhasil dibuka & dikonversi ke VZ Sheets.`
        : `File ${file.name} opened & converted to VZ Sheets.`
    );
  };

  const handleApplyTemplate = (tpl: BuiltInTemplate) => {
    if (tpl.payload.sheetData) {
      onChangeSheet(tpl.payload.sheetData);
      setSelectedRef('A1');
    }
  };

  const handleExportCsv = () => {
    downloadTextFile(slugifyFilename(doc.title, 'csv'), sheetToCsv(sheet, true), 'text/csv;charset=utf-8');
  };

  const handleExportXls = () => {
    downloadTextFile(
      slugifyFilename(doc.title, 'xls'),
      sheetToExcelXml(doc.title, sheet),
      'application/vnd.ms-excel;charset=utf-8'
    );
  };

  const handleExportOds = () => {
    const rows2d: string[][] = [];
    for (let r = 0; r < sheet.rows; r++) {
      const row: string[] = [];
      for (let c = 0; c < sheet.columns; c++) {
        const ref = formatCellRef(c, r);
        row.push(evaluated[ref]?.display ?? sheet.cells[ref] ?? '');
      }
      rows2d.push(row);
    }
    downloadTextFile(
      slugifyFilename(doc.title, 'ods'),
      sheetToOdsXml(doc.title, rows2d),
      'application/vnd.oasis.opendocument.spreadsheet;charset=utf-8'
    );
  };

  const activeRaw = sheet.cells[selectedRef] ?? '';
  const activeEval = evaluated[selectedRef];

  const contextActionHandlersRef = useRef<(actionId: string, payload?: string) => void>(() => {});
  contextActionHandlersRef.current = (actionId: string, payload?: string) => {
    switch (actionId) {
      case 'sheets_add_row':
        addRow();
        break;
      case 'sheets_add_col':
        addColumn();
        break;
      case 'sheets_delete_rows':
        handleDeleteSelectedRows();
        break;
      case 'sheets_delete_cols':
        handleDeleteSelectedCols();
        break;
      case 'sheets_clear_content':
        handleClearSelection('content');
        break;
      case 'sheets_clear_format':
        handleClearSelection('format');
        break;
      case 'sheets_clear_both':
        handleClearSelection('both');
        break;
      case 'sheets_reset_table':
        handleResetTable();
        break;
      case 'sheets_sort_asc':
        sortActiveColumn('asc');
        break;
      case 'sheets_sort_desc':
        sortActiveColumn('desc');
        break;
      case 'sheets_toggle_bold':
        updateSelectedCellsStyle({ bold: !activeCellStyle.bold });
        break;
      case 'sheets_toggle_italic':
        updateSelectedCellsStyle({ italic: !activeCellStyle.italic });
        break;
      case 'sheets_border_all':
        applyBorderPreset('all');
        break;
      case 'sheets_border_none':
        applyBorderPreset('none');
        break;
      case 'sheets_toggle_pagebreaks':
        toggleShowPrintPageBreaks();
        break;
      case 'sheets_toggle_ruler':
        updateSheetPageLayout({ showRuler: sheetPageLayout.showRuler === false });
        break;
      case 'sheets_select_all':
        handleSelectAllTable();
        break;
      case 'sheets_paste_text':
        if (typeof payload === 'string') {
          updateCell(selectedRef, payload);
        }
        break;
      case 'sheets_print_preview':
        onOpenPrintPreview?.(doc, {
          paperSize: sheetPageLayout.paperSize,
          customWidthMm: sheetPageLayout.customWidthMm,
          customHeightMm: sheetPageLayout.customHeightMm,
          orientation: sheetPageLayout.orientation,
          margin: sheetPageLayout.margins,
          customMarginsMm: sheetPageLayout.customMarginsMm,
        });
        break;
      default:
        break;
    }
  };

  useEffect(() => {
    const onSheetContextAction = (ev: Event) => {
      const detail = (ev as CustomEvent<{ actionId?: string; payload?: string }>).detail;
      if (detail?.actionId) {
        contextActionHandlersRef.current(detail.actionId, detail.payload);
      }
    };
    window.addEventListener('vz:sheets-context-action', onSheetContextAction);
    return () => window.removeEventListener('vz:sheets-context-action', onSheetContextAction);
  }, []);

  return (
    <div className="flex flex-col h-[calc(100dvh-3rem)] sm:h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden bg-white dark:bg-[#13161C]">
      {/* Hidden Spreadsheet File Import Input (always mounted across ribbon tabs) */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.ods,.fods,.csv,.tsv,text/csv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleOpenAndConvertSpreadsheetFile(file);
          e.target.value = '';
        }}
      />

      {/* Unified Grouped Tabbed Ribbon (VZ Sheets) */}
      <EditorRibbon
        lang={lang}
        testIdPrefix="sheets-ribbon"
        defaultTabId="home"
        rightSlot={
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
            {sheet.rows}×{sheet.columns} · {selectionLabel}
          </span>
        }
        tabs={[
          {
            id: 'home',
            labelId: 'Beranda',
            labelEn: 'Home',
            content: (
              <>
                <button
                  type="button"
                  onClick={addRow}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.addRow.replace(/^\+\s*/, '')}</span>
                </button>
                <button
                  type="button"
                  onClick={addColumn}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.addCol.replace(/^\+\s*/, '')}</span>
                </button>

                <span className="h-4 w-px bg-slate-200 dark:bg-[#232732] hidden sm:inline-block" />

                <VisualTextStyleBar
                  lang={lang}
                  styleValue={{
                    fontFamily: activeCellStyle.fontFamily || 'sans',
                    fontSize: activeCellStyle.fontSize || 12,
                    bold: activeCellStyle.bold,
                    italic: activeCellStyle.italic,
                    underline: activeCellStyle.underline,
                    strikethrough: activeCellStyle.strikethrough,
                    doubleStrikethrough: activeCellStyle.doubleStrikethrough,
                    textColor: activeCellStyle.textColor || activeCellStyle.color || '#0f172a',
                    highlightColor: activeCellStyle.bgColor || activeCellStyle.backgroundColor || '',
                    align: activeCellStyle.align || 'left',
                  }}
                  onChangeStyle={(patch) =>
                    updateSelectedCellsStyle({
                      ...(patch.fontFamily !== undefined ? { fontFamily: patch.fontFamily } : {}),
                      ...(patch.fontSize !== undefined ? { fontSize: patch.fontSize } : {}),
                      ...(patch.bold !== undefined ? { bold: patch.bold } : {}),
                      ...(patch.italic !== undefined ? { italic: patch.italic } : {}),
                      ...(patch.underline !== undefined ? { underline: patch.underline } : {}),
                      ...(patch.strikethrough !== undefined ? { strikethrough: patch.strikethrough } : {}),
                      ...(patch.doubleStrikethrough !== undefined
                        ? { doubleStrikethrough: patch.doubleStrikethrough }
                        : {}),
                      ...(patch.textColor !== undefined ? { textColor: patch.textColor, color: patch.textColor } : {}),
                      ...(patch.highlightColor !== undefined
                        ? { bgColor: patch.highlightColor, backgroundColor: patch.highlightColor }
                        : {}),
                      ...(patch.align !== undefined ? { align: patch.align } : {}),
                    })
                  }
                  onTransformCase={(mode) => applySelectedCellsCaseTransform(mode)}
                  onClearFormat={() =>
                    updateSelectedCellsStyle({
                      fontFamily: undefined,
                      fontSize: undefined,
                      bold: false,
                      italic: false,
                      underline: false,
                      strikethrough: false,
                      doubleStrikethrough: false,
                      textColor: undefined,
                      color: undefined,
                      bgColor: undefined,
                      backgroundColor: undefined,
                      align: undefined,
                      borders: undefined,
                    })
                  }
                  showInlineBar={true}
                  showContextualPopup={editingCellRef !== null}
                  mobileOnlyContextualDock={true}
                  desktopAnchorRect={cellSelectionAnchor}
                  onDismissContextual={() => setCellSelectionAnchor(null)}
                  anchorLabel={selectionLabel}
                  className="!p-1 !border-0 !bg-transparent"
                />

                <button
                  ref={borderTriggerRef}
                  type="button"
                  data-testid="sheets-border-picker-btn"
                  onClick={toggleBorderMenu}
                  title={lang === 'id' ? 'Atur Garis Tepi / Border Tabel (Luar, Dalam, Semua, Manual)' : 'Table Borders & Outlines'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
                    borderMenuOpen
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <Grid3x3 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>{lang === 'id' ? 'Garis Tepi' : 'Borders'}</span>
                </button>

                <button
                  ref={deleteTriggerRef}
                  type="button"
                  data-testid="sheets-delete-menu-btn"
                  onClick={toggleDeleteMenu}
                  title={lang === 'id' ? 'Hapus baris, kolom, isi sel, atau reset seluruh tabel' : 'Delete rows, columns, clear cells, or reset table'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
                    deleteMenuOpen
                      ? 'border-rose-500 bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      : 'border-rose-200/80 dark:border-rose-500/30 bg-white dark:bg-[#13161C] text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Hapus Tabel / Sel' : 'Delete'}</span>
                </button>

                <span className="h-4 w-px bg-slate-200 dark:bg-[#232732] hidden sm:inline-block" />

                <button
                  type="button"
                  onClick={() => sortActiveColumn('asc')}
                  title={lang === 'id' ? `Urutkan Kolom ${colIndexToLetter(activeColIndex)} A → Z` : `Sort Column ${colIndexToLetter(activeColIndex)} A → Z`}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                >
                  <ArrowUpAZ className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => sortActiveColumn('desc')}
                  title={lang === 'id' ? `Urutkan Kolom ${colIndexToLetter(activeColIndex)} Z → A` : `Sort Column ${colIndexToLetter(activeColIndex)} Z → A`}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                >
                  <ArrowDownZA className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => setTemplatesModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-500/20 cursor-pointer whitespace-nowrap"
                >
                  <LayoutTemplate className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
                </button>
              </>
            ),
          },
          {
            id: 'layout',
            labelId: 'Tata Letak',
            labelEn: 'Page Layout',
            content: (
              <>
                <select
                  aria-label={lang === 'id' ? 'Ukuran Kertas Cetak' : 'Print Paper Size'}
                  data-testid="sheets-paper-size-select"
                  value={sheetPageLayout.paperSize}
                  onChange={(e) =>
                    updateSheetPageLayout({ paperSize: e.target.value as DocPaperSize })
                  }
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer tabular-nums"
                >
                  {(['a4', 'letter', 'legal', 'f4', 'a3', 'a5', 'b5', 'custom'] as DocPaperSize[]).map(
                    (ps) => (
                      <option key={ps} value={ps}>
                        {formatPaperSizeOptionLabel(ps, unit, lang)}
                      </option>
                    )
                  )}
                </select>

                {sheetPageLayout.paperSize === 'custom' && (
                  <div className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    <input
                      type="number"
                      step={getUnitInputStep(unit)}
                      aria-label={`Custom paper width (${getUnitShortLabel(unit)})`}
                      value={mmToUnit(sheetPageLayout.customWidthMm ?? 210, unit)}
                      onChange={(e) =>
                        updateSheetPageLayout({
                          customWidthMm: Math.max(
                            60,
                            Math.min(600, unitToMm(Number(e.target.value) || 0, unit) || 210)
                          ),
                        })
                      }
                      className="w-14 px-1.5 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs"
                    />
                    <span>×</span>
                    <input
                      type="number"
                      step={getUnitInputStep(unit)}
                      aria-label={`Custom paper height (${getUnitShortLabel(unit)})`}
                      value={mmToUnit(sheetPageLayout.customHeightMm ?? 297, unit)}
                      onChange={(e) =>
                        updateSheetPageLayout({
                          customHeightMm: Math.max(
                            60,
                            Math.min(800, unitToMm(Number(e.target.value) || 0, unit) || 297)
                          ),
                        })
                      }
                      className="w-14 px-1.5 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs"
                    />
                    <span>{getUnitShortLabel(unit)}</span>
                  </div>
                )}

                <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#232732] overflow-hidden bg-white dark:bg-[#13161C]">
                  <button
                    type="button"
                    data-testid="sheets-orient-portrait"
                    onClick={() => updateSheetPageLayout({ orientation: 'portrait' })}
                    className={`px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                      sheetPageLayout.orientation === 'portrait'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                    }`}
                  >
                    {lang === 'id' ? 'Potret' : 'Portrait'}
                  </button>
                  <button
                    type="button"
                    data-testid="sheets-orient-landscape"
                    onClick={() => updateSheetPageLayout({ orientation: 'landscape' })}
                    className={`px-2.5 py-1.5 text-xs font-medium border-l border-slate-200 dark:border-[#232732] cursor-pointer transition-colors ${
                      sheetPageLayout.orientation === 'landscape'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                    }`}
                  >
                    {lang === 'id' ? 'Lanskap' : 'Landscape'}
                  </button>
                </div>

                <select
                  aria-label={lang === 'id' ? 'Margin Halaman' : 'Page Margins'}
                  data-testid="sheets-margins-select"
                  value={sheetPageLayout.margins}
                  onChange={(e) =>
                    updateSheetPageLayout({ margins: e.target.value as DocMarginPreset })
                  }
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer tabular-nums"
                >
                  <option value="normal">
                    {lang === 'id'
                      ? `Margin Normal (${formatLengthFromMm(20, unit)})`
                      : `Normal (${formatLengthFromMm(20, unit)})`}
                  </option>
                  <option value="narrow">
                    {lang === 'id'
                      ? `Margin Sempit (${formatLengthFromMm(12.7, unit)})`
                      : `Narrow (${formatLengthFromMm(12.7, unit)})`}
                  </option>
                  <option value="wide">
                    {lang === 'id'
                      ? `Margin Lebar (${formatLengthFromMm(31.8, unit)})`
                      : `Wide (${formatLengthFromMm(31.8, unit)})`}
                  </option>
                  <option value="custom">
                    {lang === 'id'
                      ? `Mistar / Kustom (${getUnitShortLabel(unit)})`
                      : `Ruler / Custom (${getUnitShortLabel(unit)})`}
                  </option>
                </select>

                {sheetPageLayout.margins === 'custom' && (
                  <div className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {(['top', 'bottom', 'left', 'right'] as const).map((side) => (
                      <label key={side} className="inline-flex items-center gap-0.5">
                        <span className="uppercase text-[10px] text-slate-400">{side[0]}:</span>
                        <input
                          type="number"
                          step={getUnitInputStep(unit)}
                          value={mmToUnit(sheetPageLayout.customMarginsMm?.[side] ?? 25.4, unit)}
                          onChange={(e) => {
                            const valMm = Math.max(
                              4,
                              Math.min(85, unitToMm(Number(e.target.value) || 0, unit) || 20)
                            );
                            updateSheetPageLayout({
                              margins: 'custom',
                              customMarginsMm: {
                                top: sheetPageLayout.customMarginsMm?.top ?? 25.4,
                                bottom: sheetPageLayout.customMarginsMm?.bottom ?? 25.4,
                                left: sheetPageLayout.customMarginsMm?.left ?? 25.4,
                                right: sheetPageLayout.customMarginsMm?.right ?? 25.4,
                                unit,
                                [side]: valMm,
                              },
                            });
                          }}
                          className="w-12 px-1 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-[11px]"
                        />
                      </label>
                    ))}
                  </div>
                )}

                <div
                  data-testid="sheets-unit-switcher"
                  title={lang === 'id' ? 'Satuan Pengukuran (cm / mm / inch)' : 'Measurement Unit (cm / mm / in)'}
                  className="inline-flex rounded-lg border border-slate-200 dark:border-[#232732] overflow-hidden bg-white dark:bg-[#13161C]"
                >
                  {(['cm', 'mm', 'in'] as MeasurementUnit[]).map((u) => (
                    <button
                      key={u}
                      type="button"
                      data-testid={`sheets-unit-${u}`}
                      onClick={() => {
                        setUnit(u);
                        updateSheetPageLayout({ measurementUnit: u });
                      }}
                      className={`px-2 py-1.5 text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                        unit === u
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>

                <span className="h-4 w-px bg-slate-200 dark:bg-[#232732] hidden sm:inline-block" />

                <button
                  type="button"
                  data-testid="sheets-toggle-ruler-btn"
                  onClick={() => updateSheetPageLayout({ showRuler: sheetPageLayout.showRuler === false })}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
                    sheetPageLayout.showRuler !== false
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <Ruler className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Mistar (Ruler)' : 'Ruler'}</span>
                </button>

                <button
                  type="button"
                  data-testid="sheets-toggle-pagebreaks-btn"
                  onClick={toggleShowPrintPageBreaks}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
                    showPrintPageBreaks
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Garis Batas Cetak' : 'Print Page Breaks'}</span>
                </button>

                <span
                  data-testid="sheets-print-metrics-badge"
                  className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums px-2 whitespace-nowrap"
                >
                  {formatPaperDimensions(printMetrics.paperWidthMm, printMetrics.paperHeightMm, unit)} · {printMetrics.colsPerPage} kol × {printMetrics.rowsPerPage} brs/hal · {printMetrics.totalPages} {lang === 'id' ? 'hal' : 'pg'}
                </span>
              </>
            ),
          },
          {
            id: 'data',
            labelId: 'Data & Rumus',
            labelEn: 'Data & Formulas',
            content: (
              <>
                <select
                  aria-label="Format angka sel"
                  value={sheet.numberFormat || 'auto'}
                  onChange={(e) =>
                    onChangeSheet({
                      ...sheet,
                      numberFormat: e.target.value as 'auto' | 'idr' | 'usd' | 'percent',
                    })
                  }
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs font-mono text-slate-700 dark:text-slate-200"
                >
                  <option value="auto">Format: Auto</option>
                  <option value="idr">Rp (IDR)</option>
                  <option value="usd">$ (USD)</option>
                  <option value="percent">% (Persen)</option>
                </select>

                <select
                  aria-label="Standar rumus spreadsheet"
                  value={sheet.formulaDialect || 'excel'}
                  onChange={(e) =>
                    onChangeSheet({
                      ...sheet,
                      formulaDialect: e.target.value as SheetFormulaDialect,
                    })
                  }
                  title="Standar sintaks rumus (Excel, Google Sheets, LibreOffice Calc — dukung koma & titik koma)"
                  className="px-2 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/60 dark:bg-indigo-500/10 text-xs font-medium text-indigo-700 dark:text-indigo-300"
                >
                  <option value="excel">Standar: MS Excel</option>
                  <option value="google">Standar: Google Sheets</option>
                  <option value="libreoffice">Standar: LibreOffice Calc</option>
                </select>

                <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden">
                  <button
                    type="button"
                    data-testid="sheets-formula-guide-btn"
                    onClick={() => setFormulaGuideOpen((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
                      formulaGuideOpen
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'id'
                        ? `Panduan ${SHEET_FORMULA_CATALOG.length} Rumus`
                        : `${SHEET_FORMULA_CATALOG.length} Formulas`}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid="sheets-formula-popup-mode-btn"
                    onClick={() => {
                      setFormulaGuideDisplayMode('popup');
                      setFormulaGuideOpen(true);
                    }}
                    title={
                      lang === 'id'
                        ? 'Buka Panduan Rumus dalam Mode Pop-up Mengambang (Editor Tidak Sempit)'
                        : 'Open Formula Guide in Floating Pop-up Modal'
                    }
                    className="px-2 py-1.5 border-l border-slate-200 dark:border-[#232732] text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
                  >
                    Pop-up
                  </button>
                  <a
                    href={formulaNewWindowUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="sheets-formula-newwindow-link"
                    title={
                      lang === 'id'
                        ? 'Buka Panduan Rumus di Jendela / Tab Baru'
                        : 'Open Formulas Guide in New Window / Tab'
                    }
                    className="inline-flex items-center gap-1 px-2 py-1.5 border-l border-slate-200 dark:border-[#232732] text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] whitespace-nowrap"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span className="hidden sm:inline">{lang === 'id' ? 'Jendela Baru' : 'New Window'}</span>
                  </a>
                </div>
              </>
            ),
          },
          {
            id: 'view',
            labelId: 'Tampilan',
            labelEn: 'View',
            content: (
              <>
                <button
                  type="button"
                  onClick={() => onChangeSheet({ ...sheet, freezeHeader: !sheet.freezeHeader })}
                  title={lang === 'id' ? 'Bekukan Baris Header (Baris 1)' : 'Freeze Header Row (Row 1)'}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
                    sheet.freezeHeader
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <Lock className="w-3 h-3" />
                  <span>{lang === 'id' ? 'Bekukan Baris 1' : 'Freeze Row 1'}</span>
                </button>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 px-2">
                  COUNT: {numericStats.count} · SUM: {numericStats.sum.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')}
                </span>
              </>
            ),
          },
          {
            id: 'export',
            labelId: 'Impor & Ekspor',
            labelEn: 'Import & Export',
            content: (
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Buka & konversi otomatis file MS Excel (.xlsx/.xls), LibreOffice Calc (.ods), atau CSV"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Buka Excel / Calc (.xlsx/.ods)' : 'Open Excel / Calc (.xlsx/.ods)'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.exportCsv}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportOds}
                  title="LibreOffice Calc (.ods)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>.ods (Calc)</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportXls}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-blue-500 cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>{t.exportXls}</span>
                </button>
                <PrintExportButtons
                  doc={doc}
                  lang={lang}
                  onOpenPrintPreview={onOpenPrintPreview}
                  defaultOverrides={{
                    paperSize: sheetPageLayout.paperSize,
                    customWidthMm: sheetPageLayout.customWidthMm,
                    customHeightMm: sheetPageLayout.customHeightMm,
                    orientation: sheetPageLayout.orientation,
                    margin: sheetPageLayout.margins,
                    customMarginsMm: sheetPageLayout.customMarginsMm,
                  }}
                />
              </>
            ),
          },
        ]}
      />

      {convertNotice && (
        <div className="px-4 py-1.5 bg-emerald-50 dark:bg-emerald-950/30 border-b border-emerald-200 dark:border-emerald-500/30 text-xs font-mono text-emerald-800 dark:text-emerald-200 flex items-center justify-between no-print">
          <span>{convertNotice}</span>
          <button
            type="button"
            onClick={() => setConvertNotice(null)}
            className="underline cursor-pointer"
          >
            OK
          </button>
        </div>
      )}

      {/* Formula Guide: Inline Mode OR Pop-up Modal Mode + Open in New Window */}
      {formulaGuideOpen && formulaGuideDisplayMode === 'inline' && (
        <div className="px-4 py-2.5 bg-indigo-50/60 dark:bg-indigo-950/30 border-b border-indigo-200 dark:border-indigo-500/30 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="text-xs font-semibold text-indigo-900 dark:text-indigo-200">
              {lang === 'id'
                ? `Panduan Lengkap ${SHEET_FORMULA_CATALOG.length} Rumus (MS Excel, Google Sheets & LibreOffice Calc)`
                : `Complete ${SHEET_FORMULA_CATALOG.length} Formulas Guide (MS Excel, Google Sheets & LibreOffice Calc)`}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                aria-label="Filter kategori rumus"
                value={formulaCategoryFilter}
                onChange={(e) => setFormulaCategoryFilter(e.target.value)}
                className="px-2 py-1 rounded-lg bg-white dark:bg-[#0B0D11] border border-indigo-200 dark:border-indigo-500/40 text-xs"
              >
                <option value="all">{lang === 'id' ? `Semua (${SHEET_FORMULA_CATALOG.length})` : `All (${SHEET_FORMULA_CATALOG.length})`}</option>
                <option value="math">Math & Trig</option>
                <option value="stats">Statistics</option>
                <option value="logic">Logic</option>
                <option value="lookup">Lookup & Ref</option>
                <option value="text">Text</option>
                <option value="date">Date & Time</option>
                <option value="finance">Finance</option>
              </select>
              <input
                type="text"
                value={formulaQuery}
                onChange={(e) => setFormulaQuery(e.target.value)}
                placeholder={lang === 'id' ? 'Cari 86 rumus (VLOOKUP, XLOOKUP, IF, PMT...)' : 'Search 86 formulas...'}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#0B0D11] border border-indigo-200 dark:border-indigo-500/40 text-xs"
              />
              <button
                type="button"
                onClick={() => setFormulaGuideDisplayMode('popup')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" />
                <span>{lang === 'id' ? 'Mode Pop-up' : 'Pop-up Mode'}</span>
              </button>
              <a
                href={formulaNewWindowUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-[#13161C] text-indigo-700 dark:text-indigo-300 text-xs font-semibold"
              >
                <ExternalLink className="w-3 h-3" />
                <span>{lang === 'id' ? 'Buka di Jendela Baru' : 'Open in New Window'}</span>
              </a>
              <button
                type="button"
                onClick={() => setFormulaGuideOpen(false)}
                className="p-1 rounded text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 max-h-40 overflow-y-auto pr-1">
            {filteredFormulaDocs.map((item) => (
              <button
                key={item.name}
                type="button"
                onClick={() => updateCell(selectedRef, item.syntax)}
                className="text-left p-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:border-blue-500 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                    {item.name}
                  </span>
                  <span className="text-[10px] uppercase font-mono text-slate-400">{item.category}</span>
                </div>
                <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate mt-0.5">
                  {item.syntax}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {lang === 'id' ? item.descriptionId : item.descriptionEn}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {formulaGuideOpen &&
        formulaGuideDisplayMode === 'popup' &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setFormulaGuideOpen(false)}
          >
            <div
              data-testid="sheets-formula-popup-modal"
              className="w-full max-w-4xl max-h-[85vh] rounded-2xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] shadow-2xl flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-[#161A23]">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-blue-600" />
                    <span>
                      {lang === 'id'
                        ? `Katalog Lengkap ${SHEET_FORMULA_CATALOG.length} Rumus VZ Sheets`
                        : `Complete ${SHEET_FORMULA_CATALOG.length} Formulas Catalog — VZ Sheets`}
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {lang === 'id'
                      ? `Klik rumus mana saja untuk menyisipkannya ke sel aktif (${selectedRef}). Mendukung sintaks MS Excel, Google Sheets & LibreOffice Calc (, maupun ;).`
                      : `Click any formula to insert it into active cell (${selectedRef}). Compatible with MS Excel, Google Sheets & LibreOffice Calc.`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFormulaGuideDisplayMode('inline')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Sematkan Inline' : 'Dock Inline'}</span>
                  </button>
                  <a
                    href={formulaNewWindowUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Buka di Jendela Baru' : 'Open in New Window'}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setFormulaGuideOpen(false)}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-[#1C202B] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="px-5 py-3 border-b border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    { id: 'all', label: lang === 'id' ? `Semua (${SHEET_FORMULA_CATALOG.length})` : `All (${SHEET_FORMULA_CATALOG.length})` },
                    { id: 'math', label: 'Math & Trig' },
                    { id: 'stats', label: 'Statistics' },
                    { id: 'logic', label: 'Logic' },
                    { id: 'lookup', label: 'Lookup & Ref' },
                    { id: 'text', label: 'Text' },
                    { id: 'date', label: 'Date & Time' },
                    { id: 'finance', label: 'Finance' },
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setFormulaCategoryFilter(cat.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        formulaCategoryFilter === cat.id
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-[#1C202B] text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={formulaQuery}
                  onChange={(e) => setFormulaQuery(e.target.value)}
                  placeholder={lang === 'id' ? 'Cari nama atau fungsi rumus...' : 'Search formula name or description...'}
                  className="w-full sm:w-64 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
                />
              </div>

              <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {filteredFormulaDocs.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => {
                      updateCell(selectedRef, item.syntax);
                      setFormulaGuideOpen(false);
                    }}
                    className="text-left p-3 rounded-xl bg-slate-50/70 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] hover:border-blue-500 hover:bg-blue-50/30 dark:hover:bg-blue-950/20 transition-all cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                        {item.name}
                      </span>
                      <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-[#1C202B] text-slate-600 dark:text-slate-400">
                        {item.category}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-800 dark:text-slate-200 truncate mt-1 bg-white dark:bg-[#13161C] px-2 py-1 rounded border border-slate-200/70 dark:border-[#232732]">
                      {item.syntax}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 leading-snug">
                      {lang === 'id' ? item.descriptionId : item.descriptionEn}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Border Picker Popover Portal (never clipped by ribbon scroll) */}
      {borderMenuOpen &&
        borderPopoverPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={borderPopoverRef}
            data-testid="sheets-border-popover"
            style={{ top: `${borderPopoverPos.top}px`, left: `${borderPopoverPos.left}px` }}
            className="fixed z-[110] w-[284px] rounded-xl border border-slate-200 dark:border-[#2A3142] bg-white dark:bg-[#13161C] shadow-2xl p-3 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                {lang === 'id' ? `Garis Tepi (${selectionLabel})` : `Borders (${selectionLabel})`}
              </span>
              <button
                type="button"
                onClick={() => setBorderMenuOpen(false)}
                className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                aria-label="Tutup panel garis tepi"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-[#232732]">
              <ColorPickerPopover
                label={lang === 'id' ? 'Warna' : 'Color'}
                value={borderColor}
                onChange={setBorderColor}
                compact
              />
              <select
                aria-label={lang === 'id' ? 'Ketebalan & gaya garis' : 'Border line style'}
                value={borderStyleSpec}
                onChange={(e) =>
                  setBorderStyleSpec(
                    e.target.value as '1px solid' | '2px solid' | '1px dashed' | '3px double'
                  )
                }
                className="px-2 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#0B0D11] text-[11px] font-mono text-slate-700 dark:text-slate-200"
              >
                <option value="1px solid">Tipis (1px)</option>
                <option value="2px solid">Tebal (2px)</option>
                <option value="1px dashed">Putus-putus</option>
                <option value="3px double">Ganda (Double)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {BORDER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`sheets-border-preset-${preset.id}`}
                  onClick={() => applyBorderPreset(preset.id)}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-medium text-left transition-colors cursor-pointer ${
                    preset.id === 'none'
                      ? 'border-rose-200 dark:border-rose-500/30 bg-rose-50/60 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-100'
                      : 'border-slate-200 dark:border-[#232732] bg-slate-50/70 dark:bg-[#0E1117] text-slate-700 dark:text-slate-200 hover:border-blue-500 hover:bg-blue-50/60 dark:hover:bg-blue-500/15'
                  }`}
                >
                  <span className="font-mono text-sm w-4 text-center shrink-0">{preset.icon}</span>
                  <span className="truncate">{lang === 'id' ? preset.labelId : preset.labelEn}</span>
                </button>
              ))}
            </div>
          </div>,
          document.body
        )}

      {/* Delete Row/Col/Clear/Reset Table Popover Portal */}
      {deleteMenuOpen &&
        deletePopoverPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={deletePopoverRef}
            data-testid="sheets-delete-popover"
            style={{ top: `${deletePopoverPos.top}px`, left: `${deletePopoverPos.left}px` }}
            className="fixed z-[110] w-[264px] rounded-xl border border-slate-200 dark:border-[#2A3142] bg-white dark:bg-[#13161C] shadow-2xl p-2 space-y-1"
          >
            <div className="flex items-center justify-between px-2 py-1 border-b border-slate-100 dark:border-[#232732]">
              <span className="text-[11px] font-bold text-slate-900 dark:text-white">
                {lang === 'id' ? `Hapus & Bersihkan (${selectionLabel})` : `Delete & Clear (${selectionLabel})`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setDeleteMenuOpen(false);
                  setConfirmResetTable(false);
                }}
                className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                aria-label="Tutup menu hapus"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              data-testid="sheets-delete-rows-btn"
              onClick={handleDeleteSelectedRows}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left text-slate-700 dark:text-slate-200 hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-500 shrink-0" />
              <span>
                {lang === 'id'
                  ? `Hapus Baris Terpilih (${normalizedRange.minRow + 1}${normalizedRange.maxRow > normalizedRange.minRow ? `–${normalizedRange.maxRow + 1}` : ''})`
                  : `Delete Selected Row(s)`}
              </span>
            </button>

            <button
              type="button"
              data-testid="sheets-delete-cols-btn"
              onClick={handleDeleteSelectedCols}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left text-slate-700 dark:text-slate-200 hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-500 shrink-0" />
              <span>
                {lang === 'id'
                  ? `Hapus Kolom Terpilih (${colIndexToLetter(normalizedRange.minCol)}${normalizedRange.maxCol > normalizedRange.minCol ? `–${colIndexToLetter(normalizedRange.maxCol)}` : ''})`
                  : `Delete Selected Column(s)`}
              </span>
            </button>

            <div className="h-px bg-slate-100 dark:bg-[#232732] my-1" />

            <button
              type="button"
              data-testid="sheets-clear-content-btn"
              onClick={() => handleClearSelection('content')}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>{lang === 'id' ? 'Kosongkan Isi Sel Terpilih' : 'Clear Selected Cell Content'}</span>
            </button>

            <button
              type="button"
              data-testid="sheets-clear-both-btn"
              onClick={() => handleClearSelection('both')}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>{lang === 'id' ? 'Bersihkan Isi & Format Sel' : 'Clear Content & Formatting'}</span>
            </button>

            <div className="h-px bg-slate-100 dark:bg-[#232732] my-1" />

            {!confirmResetTable ? (
              <button
                type="button"
                data-testid="sheets-reset-table-btn"
                onClick={() => setConfirmResetTable(true)}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold text-left text-rose-700 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'id' ? 'Hapus / Reset Seluruh Tabel' : 'Delete / Reset Entire Table'}</span>
              </button>
            ) : (
              <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/40 space-y-2">
                <p className="text-[11px] text-rose-800 dark:text-rose-200 leading-snug">
                  {lang === 'id'
                    ? 'Hapus semua isi & format lalu kembalikan ke grid kosong 12×6?'
                    : 'Clear all data & formatting and reset to a blank 12×6 grid?'}
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="sheets-confirm-reset-table-btn"
                    onClick={handleResetTable}
                    className="flex-1 px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    {lang === 'id' ? 'Ya, Reset Tabel' : 'Yes, Reset'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetTable(false)}
                    className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    {lang === 'id' ? 'Batal' : 'Cancel'}
                  </button>
                </div>
              </div>
            )}
          </div>,
          document.body
        )}

      {/* Formula Bar */}
      <div className="px-3 sm:px-6 py-2 bg-[#FAFAFA] dark:bg-[#0B0D11] border-b border-slate-200 dark:border-[#232732] flex items-center gap-2 sm:gap-3">
        <div
          data-testid="active-cell-ref"
          title={selectionLabel}
          className="min-w-[3.5rem] max-w-[9rem] truncate px-2 py-1 rounded bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-center font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 shrink-0"
        >
          {selectionLabel}
        </div>
        <span className="font-mono text-xs font-semibold text-slate-400 select-none">fx</span>
        <input
          type="text"
          aria-label="Formula bar"
          value={activeRaw}
          onChange={(e) => updateCell(selectedRef, e.target.value)}
          placeholder={t.formulaPlaceholder}
          className="flex-1 min-w-0 px-3 py-1 rounded-md bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
        />
        <div className="hidden md:flex items-center gap-1 shrink-0">
          {(['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT'] as const).map((fn) => (
            <button
              key={fn}
              type="button"
              onClick={() => insertQuickFormula(fn)}
              className="px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-[10px] font-mono font-semibold text-slate-600 dark:text-slate-300 hover:border-blue-500 hover:text-blue-600 cursor-pointer"
            >
              ={fn}
            </button>
          ))}
        </div>
        {activeEval?.isFormula && (
          <div className="hidden sm:flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
            <span>=</span>
            <span className={activeEval.error ? 'text-rose-600 font-semibold' : 'text-emerald-600 dark:text-emerald-400 font-semibold'}>
              {formatEvaluatedCellDisplay(activeEval)}
            </span>
          </div>
        )}
      </div>

      {/* Interactive Spreadsheet Grid + Inherited VZ Docs Rulers + Dashed Print Page-Break Preview */}
      <div
        tabIndex={0}
        onKeyDown={(e) => {
          const targetTag = (e.target as HTMLElement)?.tagName;
          if (targetTag === 'INPUT' || targetTag === 'TEXTAREA') return;
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
            e.preventDefault();
            handleSelectAllTable();
          } else if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            clearSelectedCellsContent();
          }
        }}
        className="flex-1 overflow-auto overscroll-contain max-w-full focus:outline-none bg-slate-50/60 dark:bg-[#0D1016]"
      >
        {/* Horizontal Inherited VZ Docs Ruler */}
        {sheetPageLayout.showRuler !== false && (
          <div className="sticky top-0 z-30 flex items-center bg-slate-100/95 dark:bg-[#11141B]/95 border-b border-slate-200 dark:border-[#232732] py-1 pr-1 no-print">
            <div className="sticky left-0 z-30 w-7 shrink-0 text-center font-mono text-[9px] text-slate-400 bg-slate-100/95 dark:bg-[#11141B]/95 select-none">
              {getUnitShortLabel(unit)}
            </div>
            <div className="w-11 shrink-0 text-center font-mono text-[9px] text-slate-400 select-none">
              #
            </div>
            <div className="flex-1 min-w-[640px]">
              <InteractivePaperRuler
                lang={lang}
                pageLayout={sheetPageLayout}
                onUpdatePageLayout={updateSheetPageLayout}
                paperWidthMm={printMetrics.paperWidthMm}
                className="w-full"
              />
            </div>
          </div>
        )}

        <div className="flex items-stretch w-full min-w-0">
          {/* Vertical Inherited VZ Docs Ruler */}
          {sheetPageLayout.showRuler !== false && (
            <div className="sticky left-0 z-25 w-7 bg-slate-100/95 dark:bg-[#11141B]/95 border-r border-slate-200 dark:border-[#232732] px-0.5 py-1 flex items-stretch justify-center shrink-0 no-print">
              <InteractiveVerticalPaperRuler
                lang={lang}
                pageLayout={sheetPageLayout}
                onUpdatePageLayout={updateSheetPageLayout}
                paperHeightMm={printMetrics.paperHeightMm}
                heightPx={Math.max(360, sheet.rows * 36 + 32)}
              />
            </div>
          )}

          <table
            style={{ minWidth: `${Math.max(680, 44 + sheet.columns * 136)}px` }}
            className="flex-1 w-full border-collapse table-fixed bg-white dark:bg-[#13161C]"
          >
            <colgroup>
              <col className="w-11" />
              {Array.from({ length: sheet.columns }).map((_, cIdx) => (
                <col key={cIdx} style={{ minWidth: '128px' }} />
              ))}
            </colgroup>
            <thead
              className={`sticky ${
                sheetPageLayout.showRuler !== false ? 'top-[33px]' : 'top-0'
              } z-20 bg-slate-50 dark:bg-[#191E28]`}
            >
              <tr>
                <th
                  className={`sticky ${
                    sheetPageLayout.showRuler !== false ? 'left-7' : 'left-0'
                  } z-20 bg-slate-50 dark:bg-[#191E28] w-11 border-b border-r border-slate-200 dark:border-[#232732] p-0`}
                >
                  <button
                    type="button"
                    data-testid="sheets-select-all-btn"
                    onClick={handleSelectAllTable}
                    title={lang === 'id' ? 'Pilih semua sel tabel (Select All)' : 'Select all cells in table'}
                    className={`w-full h-full py-1.5 text-[11px] font-mono font-bold transition-colors cursor-pointer ${
                      selectionRange.mode === 'all'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-500 dark:text-slate-400 hover:bg-blue-50 dark:hover:bg-blue-500/20 hover:text-blue-600'
                    }`}
                  >
                    #
                  </button>
                </th>
                {Array.from({ length: sheet.columns }).map((_, cIdx) => {
                  const colLetter = colIndexToLetter(cIdx);
                  const isColHighlighted =
                    cIdx >= normalizedRange.minCol && cIdx <= normalizedRange.maxCol;
                  const isFullColSelected =
                    selectionRange.mode === 'all' ||
                    (selectionRange.mode === 'col' && isColHighlighted);
                  const isColPrintBreak = showPrintPageBreaks && colBreakSet.has(cIdx);
                  return (
                    <th
                      key={cIdx}
                      data-testid={`sheets-col-header-${colLetter}`}
                      data-print-break-col={isColPrintBreak ? 'true' : undefined}
                      onPointerDown={(e) => {
                        if (e.button === 2) return;
                        e.preventDefault();
                        handleColHeaderPointerDown(cIdx, e.shiftKey);
                      }}
                      onContextMenu={() => {
                        if (!isFullColSelected) {
                          handleColHeaderPointerDown(cIdx, false);
                        }
                      }}
                      onPointerEnter={() => {
                        if (dragState?.kind === 'col') {
                          setSelectionRange(selectColRange(dragState.anchorCol, cIdx, sheet.rows));
                        }
                      }}
                      title={
                        lang === 'id'
                          ? `Pilih Kolom ${colLetter} (Shift+Klik atau seret untuk multi-kolom)`
                          : `Select Column ${colLetter} (Shift+Click or drag for multiple)`
                      }
                      className={`relative border-b border-r border-slate-200 dark:border-[#232732] text-xs font-mono py-1.5 px-2 text-center select-none cursor-pointer transition-colors ${
                        isFullColSelected
                          ? 'bg-blue-600 text-white font-bold'
                          : isColHighlighted
                          ? 'bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 font-semibold'
                          : 'text-slate-500 dark:text-slate-400 font-medium hover:bg-slate-100 dark:hover:bg-[#232A38]'
                      }`}
                    >
                      {colLetter}
                      {isColPrintBreak && (
                        <span
                          aria-hidden="true"
                          data-testid={`sheet-col-break-${cIdx}`}
                          className="pointer-events-none absolute inset-y-0 right-0 w-0 border-r-2 border-dashed border-blue-500/90 z-20"
                        />
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: sheet.rows }).map((_, rIdx) => {
                const isRowHighlighted =
                  rIdx >= normalizedRange.minRow && rIdx <= normalizedRange.maxRow;
                const isFullRowSelected =
                  selectionRange.mode === 'all' ||
                  (selectionRange.mode === 'row' && isRowHighlighted);
                const isRowPrintBreak = showPrintPageBreaks && rowBreakSet.has(rIdx);
                return (
                  <tr
                    key={rIdx}
                    className={`h-9 ${
                      rIdx === 0 && sheet.freezeHeader
                        ? `sticky ${sheetPageLayout.showRuler !== false ? 'top-[63px]' : 'top-[30px]'} z-10 shadow-xs`
                        : ''
                    }`}
                  >
                    <td
                      data-testid={`sheets-row-header-${rIdx + 1}`}
                      data-print-break-row={isRowPrintBreak ? 'true' : undefined}
                      onPointerDown={(e) => {
                        if (e.button === 2) return;
                        e.preventDefault();
                        handleRowHeaderPointerDown(rIdx, e.shiftKey);
                      }}
                      onContextMenu={() => {
                        if (!isFullRowSelected) {
                          handleRowHeaderPointerDown(rIdx, false);
                        }
                      }}
                      onPointerEnter={() => {
                        if (dragState?.kind === 'row') {
                          setSelectionRange(selectRowRange(dragState.anchorRow, rIdx, sheet.columns));
                        }
                      }}
                      title={
                        lang === 'id'
                          ? `Pilih Baris ${rIdx + 1} (Shift+Klik atau seret untuk multi-baris)`
                          : `Select Row ${rIdx + 1} (Shift+Click or drag for multiple)`
                      }
                      className={`relative sticky ${
                        sheetPageLayout.showRuler !== false ? 'left-7' : 'left-0'
                      } z-10 border-b border-r border-slate-200 dark:border-[#232732] text-center font-mono text-[11px] tabular-nums select-none cursor-pointer transition-colors ${
                        isFullRowSelected
                          ? 'bg-blue-600 text-white font-bold'
                          : isRowHighlighted
                          ? 'bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 font-semibold'
                          : 'bg-slate-50/90 dark:bg-[#161A23] text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#232A38]'
                      }`}
                    >
                      {rIdx + 1}
                      {isRowPrintBreak && (
                        <span
                          aria-hidden="true"
                          data-testid={`sheet-row-break-${rIdx}`}
                          className="pointer-events-none absolute inset-x-0 bottom-0 h-0 border-b-2 border-dashed border-blue-500/90 z-20"
                        />
                      )}
                    </td>
                    {Array.from({ length: sheet.columns }).map((__, cIdx) => {
                      const ref = formatCellRef(cIdx, rIdx);
                      const isPrimaryCell = selectedRef === ref;
                      const inRange = isCellInSelection(
                        selectionRange,
                        rIdx,
                        cIdx,
                        sheet.rows,
                        sheet.columns
                      );
                      const isMultiRange = selectedCellRefs.length > 1;
                      const isEditingThis = isPrimaryCell && !isMultiRange && editingCellRef === ref;
                      const ev = evaluated[ref];
                      const peer = peerCellMap.get(ref);
                      const isHeaderRow = rIdx === 0;
                      const isNumeric = ev?.numeric !== null && !ev?.error;
                      const cellStyle = sheet.cellStyles?.[ref];
                      const isColPrintBreak = showPrintPageBreaks && colBreakSet.has(cIdx);
                      const isPageOriginCell =
                        showPrintPageBreaks &&
                        rIdx % printMetrics.rowsPerPage === 0 &&
                        cIdx % printMetrics.colsPerPage === 0;
                      const pageNumber = isPageOriginCell
                        ? Math.floor(rIdx / printMetrics.rowsPerPage) * printMetrics.horizontalPages +
                          Math.floor(cIdx / printMetrics.colsPerPage) +
                          1
                        : null;

                      return (
                        <td
                          key={ref}
                          data-testid={`sheet-cell-${ref}`}
                          data-sheet-ref={ref}
                          data-in-selection={inRange ? 'true' : 'false'}
                          data-print-break-col={isColPrintBreak ? 'true' : undefined}
                          data-print-break-row={isRowPrintBreak ? 'true' : undefined}
                          onPointerDown={(e) => {
                            if (e.button === 2) return;
                            if ((e.target as HTMLElement).tagName === 'INPUT') return;
                            handleCellPointerDown(rIdx, cIdx, e.shiftKey);
                          }}
                          onContextMenu={() => {
                            if (!inRange) {
                              setSelectedRef(ref);
                              setSelectionRange(selectCellRange(rIdx, cIdx));
                              setEditingCellRef(null);
                              setCellSelectionAnchor(null);
                              onActiveCellChange(ref);
                            }
                          }}
                          onPointerEnter={() => handleCellPointerEnter(rIdx, cIdx)}
                          onClick={() => {
                            if (selectedCellRefs.length === 1 && selectedRef === ref) {
                              setEditingCellRef(ref);
                            }
                          }}
                          onDoubleClick={() => {
                            setSelectedRef(ref);
                            setSelectionRange(selectCellRange(rIdx, cIdx));
                            setEditingCellRef(ref);
                          }}
                          style={{
                            ...(peer ? { boxShadow: `inset 0 0 0 2px ${peer.color}` } : {}),
                            ...(cellStyle?.bgColor ? { backgroundColor: cellStyle.bgColor } : {}),
                            ...(cellStyle?.borders?.top ? { borderTop: cellStyle.borders.top } : {}),
                            ...(cellStyle?.borders?.right ? { borderRight: cellStyle.borders.right } : {}),
                            ...(cellStyle?.borders?.bottom ? { borderBottom: cellStyle.borders.bottom } : {}),
                            ...(cellStyle?.borders?.left ? { borderLeft: cellStyle.borders.left } : {}),
                          }}
                          className={`relative border-b border-r border-slate-200 dark:border-[#232732] p-0 transition-colors select-none ${
                            isPrimaryCell
                              ? 'ring-2 ring-inset ring-blue-600 bg-blue-50/40 dark:bg-blue-500/15 z-1'
                              : inRange
                              ? 'bg-blue-50/55 dark:bg-blue-500/15'
                              : isHeaderRow
                              ? 'bg-slate-50 dark:bg-[#161A23]'
                              : 'hover:bg-slate-50/60 dark:hover:bg-[#181C25]'
                          }`}
                        >
                          {pageNumber !== null && (
                            <span
                              aria-hidden="true"
                              data-testid={`sheet-page-badge-${pageNumber}`}
                              className="pointer-events-none select-none absolute top-0.5 right-1 z-10 font-mono text-[9px] font-semibold text-blue-500/80 dark:text-blue-400/80 leading-none"
                            >
                              {lang === 'id' ? `Hal ${pageNumber}` : `Pg ${pageNumber}`}
                            </span>
                          )}
                          {isColPrintBreak && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-y-0 right-0 w-0 border-r-2 border-dashed border-blue-500/85 z-20"
                            />
                          )}
                          {isRowPrintBreak && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-0 bottom-0 h-0 border-b-2 border-dashed border-blue-500/85 z-20"
                            />
                          )}

                          {isEditingThis || (isPrimaryCell && !isMultiRange) ? (
                            <input
                              type="text"
                              aria-label={`Cell ${ref}`}
                              value={sheet.cells[ref] ?? ''}
                              onFocus={() => setEditingCellRef(ref)}
                              onBlur={(e) => {
                                const nextFocus = e.relatedTarget as HTMLElement | null;
                                if (nextFocus?.closest('[data-testid="visual-desktop-floating-bar"]')) {
                                  return;
                                }
                                setCellSelectionAnchor(null);
                                setEditingCellRef((prev) => (prev === ref ? null : prev));
                              }}
                              onSelect={(e) => syncCellInputSelectionAnchor(e.currentTarget)}
                              onMouseUp={(e) => syncCellInputSelectionAnchor(e.currentTarget)}
                              onKeyUp={(e) => syncCellInputSelectionAnchor(e.currentTarget)}
                              onChange={(e) => {
                                updateCell(ref, e.target.value);
                                syncCellInputSelectionAnchor(e.currentTarget);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  setCellSelectionAnchor(null);
                                  if (rIdx + 1 < sheet.rows) {
                                    const nextRef = formatCellRef(cIdx, rIdx + 1);
                                    selectCell(nextRef);
                                    setEditingCellRef(nextRef);
                                  }
                                } else if (e.key === 'Tab') {
                                  e.preventDefault();
                                  setCellSelectionAnchor(null);
                                  if (cIdx + 1 < sheet.columns) {
                                    const nextRef = formatCellRef(cIdx + 1, rIdx);
                                    selectCell(nextRef);
                                    setEditingCellRef(nextRef);
                                  }
                                } else if (e.key === 'Escape') {
                                  setCellSelectionAnchor(null);
                                }
                              }}
                              style={{
                                ...(cellStyle?.fontFamily ? { fontFamily: resolveFontFamilyCss(cellStyle.fontFamily) } : {}),
                                ...(cellStyle?.fontSize ? { fontSize: `${cellStyle.fontSize}pt` } : {}),
                                ...(cellStyle?.textColor ? { color: cellStyle.textColor } : {}),
                                ...(cellStyle?.bold ? { fontWeight: 700 } : {}),
                                ...(cellStyle?.italic ? { fontStyle: 'italic' } : {}),
                                ...(cellStyle?.align ? { textAlign: cellStyle.align } : {}),
                                ...(cellStyle?.underline || cellStyle?.strikethrough || cellStyle?.doubleStrikethrough
                                  ? {
                                      textDecorationLine: [
                                        cellStyle.underline ? 'underline' : '',
                                        cellStyle.strikethrough || cellStyle.doubleStrikethrough ? 'line-through' : '',
                                      ]
                                        .filter(Boolean)
                                        .join(' '),
                                      ...(cellStyle.doubleStrikethrough ? { textDecorationStyle: 'double' } : {}),
                                    }
                                  : {}),
                              }}
                              className="w-full h-9 px-2.5 bg-transparent text-xs sm:text-sm font-mono text-slate-900 dark:text-white focus:outline-none select-text"
                            />
                          ) : (
                            <div
                              data-cell={ref}
                              style={{
                                ...(cellStyle?.fontFamily ? { fontFamily: resolveFontFamilyCss(cellStyle.fontFamily) } : {}),
                                ...(cellStyle?.fontSize ? { fontSize: `${cellStyle.fontSize}pt` } : {}),
                                ...(cellStyle?.textColor && !ev?.error ? { color: cellStyle.textColor } : {}),
                                ...(cellStyle?.bold ? { fontWeight: 700 } : {}),
                                ...(cellStyle?.italic ? { fontStyle: 'italic' } : {}),
                                ...(cellStyle?.underline || cellStyle?.strikethrough || cellStyle?.doubleStrikethrough
                                  ? {
                                      textDecorationLine: [
                                        cellStyle.underline ? 'underline' : '',
                                        cellStyle.strikethrough || cellStyle.doubleStrikethrough ? 'line-through' : '',
                                      ]
                                        .filter(Boolean)
                                        .join(' '),
                                      ...(cellStyle.doubleStrikethrough ? { textDecorationStyle: 'double' } : {}),
                                    }
                                  : {}),
                              }}
                              className={`w-full h-9 px-2.5 flex items-center text-xs sm:text-sm truncate cursor-cell ${
                                cellStyle?.align === 'center'
                                  ? 'justify-center'
                                  : cellStyle?.align === 'right'
                                  ? 'justify-end'
                                  : cellStyle?.align === 'left'
                                  ? 'justify-start'
                                  : isNumeric
                                  ? 'justify-end font-mono tabular-nums'
                                  : 'justify-start'
                              } ${
                                ev?.error
                                  ? 'text-rose-600 font-mono font-semibold'
                                  : isHeaderRow
                                  ? 'font-semibold text-slate-900 dark:text-white'
                                  : ev?.isFormula
                                  ? 'font-semibold text-blue-700 dark:text-blue-300'
                                  : 'text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {formatEvaluatedCellDisplay(ev)}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Live Spreadsheet Status Bar */}
      <div className="px-2.5 sm:px-6 py-1 sm:py-1.5 bg-[#FAFAFA] dark:bg-[#0B0D11] border-t border-slate-200 dark:border-[#232732] flex flex-nowrap sm:flex-wrap items-center justify-between gap-3 overflow-x-auto no-scrollbar text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0 no-print">
        <div className="flex items-center gap-2.5 sm:gap-3 tabular-nums whitespace-nowrap shrink-0">
          <span>
            Grid: {sheet.columns}×{sheet.rows}
          </span>
          {selectedCellRefs.length > 1 && (
            <span className="text-blue-600 dark:text-blue-400 font-semibold">
              {selectionLabel} ({selectedCellRefs.length} {lang === 'id' ? 'sel' : 'cells'})
            </span>
          )}
          <span>COUNT: {numericStats.count}</span>
          <span>SUM: {Number(numericStats.sum.toFixed(2)).toLocaleString()}</span>
          <span>AVG: {Number(numericStats.avg.toFixed(2)).toLocaleString()}</span>
        </div>
        <button
          type="button"
          onClick={() =>
            updateSheetPageLayout({
              orientation: sheetPageLayout.orientation === 'landscape' ? 'portrait' : 'landscape',
            })
          }
          className="hover:text-blue-600 cursor-pointer whitespace-nowrap shrink-0"
        >
          <span className="hidden sm:inline">{lang === 'id' ? 'Tata Letak Cetak: ' : 'Print Layout: '}</span>
          {sheetPageLayout.paperSize.toUpperCase()} {sheetPageLayout.orientation === 'landscape' ? 'Landscape' : 'Portrait'} · {printMetrics.totalPages} {lang === 'id' ? 'hal' : 'pg'}
        </button>
      </div>

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="sheets"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={handleApplyTemplate}
      />
    </div>
  );
}
