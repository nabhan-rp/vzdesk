import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownZA,
  ArrowUpAZ,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileSpreadsheet,
  LayoutTemplate,
  Lock,
  Maximize2,
  Minimize2,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import { DESK_COPY } from '../../data/i18n';
import type { BuiltInTemplate } from '../../data/templatesGallery';
import type {
  CollaboratorPresence,
  DeskDocument,
  Language,
  SheetCellStyle,
  SheetData,
  SheetFormulaDialect,
  UserCustomFont,
} from '../../types/desk';
import {
  BUILTIN_DESK_FONTS,
  loadUserCustomFonts,
  resolveFontFamilyCss,
} from '../../utils/customFonts';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import { sheetToOdsXml } from '../../utils/exportFormats';
import {
  transformTextCase,
  type TextCaseMode,
} from '../../utils/hunspellEngine';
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
import { ColorPickerPopover } from '../ColorPickerPopover';
import { EditorRibbon } from '../EditorRibbon';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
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
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [formulaGuideOpen, setFormulaGuideOpen] = useState(false);
  const [formulaGuideDisplayMode, setFormulaGuideDisplayMode] = useState<'inline' | 'popup'>('popup');
  const [formulaCategoryFilter, setFormulaCategoryFilter] = useState<string>('all');
  const [formulaQuery, setFormulaQuery] = useState('');
  const [printLandscape, setPrintLandscape] = useState(true);
  const [convertNotice, setConvertNotice] = useState<string | null>(null);
  const [customFonts, setCustomFonts] = useState<UserCustomFont[]>(() => loadUserCustomFonts());
  const [ribbonCollapsed, setRibbonCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 768
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const sync = () => setCustomFonts(loadUserCustomFonts());
    window.addEventListener('vz:custom-fonts-updated', sync);
    return () => window.removeEventListener('vz:custom-fonts-updated', sync);
  }, []);

  const evaluated = useMemo(() => evaluateSheet(sheet), [sheet]);

  const activeCellStyle: SheetCellStyle = sheet.cellStyles?.[selectedRef] || {};
  const updateActiveCellStyle = (patch: Partial<SheetCellStyle>) => {
    onChangeSheet({
      ...sheet,
      cellStyles: {
        ...(sheet.cellStyles || {}),
        [selectedRef]: { ...activeCellStyle, ...patch },
      },
    });
  };

  const handleSheetCellCaseTransform = (mode: TextCaseMode) => {
    const rawVal = sheet.cells[selectedRef] ?? '';
    if (!rawVal || rawVal.startsWith('=')) return;
    onChangeSheet({
      ...sheet,
      cells: {
        ...sheet.cells,
        [selectedRef]: transformTextCase(rawVal, mode),
      },
    });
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
    for (const key of Object.keys(evaluated)) {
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
    };
  }, [evaluated]);

  const peerCellMap = useMemo(() => {
    const map = new Map<string, CollaboratorPresence>();
    for (const peer of collaborators) {
      if (peer.clientId !== clientId && peer.activeCell) {
        map.set(peer.activeCell, peer);
      }
    }
    return map;
  }, [collaborators, clientId]);

  const selectCell = (ref: string) => {
    setSelectedRef(ref);
    onActiveCellChange(ref);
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
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {sheet.rows}×{sheet.columns} · {selectedRef}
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
                    updateActiveCellStyle({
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
                  onTransformCase={(mode) => {
                    const currentVal = sheet.cells[selectedRef] ?? '';
                    if (currentVal && !currentVal.trim().startsWith('=')) {
                      updateCell(selectedRef, transformTextCase(currentVal, mode));
                    }
                  }}
                  onClearFormat={() =>
                    updateActiveCellStyle({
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
                    })
                  }
                  showInlineBar={true}
                  showContextualPopup={Boolean(selectedRef)}
                  anchorLabel={selectedRef}
                  className="!p-1 !border-0 !bg-transparent"
                />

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
                  defaultOverrides={{ orientation: printLandscape ? 'landscape' : 'portrait' }}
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

      {/* Formula Bar */}
      <div className="px-3 sm:px-6 py-2 bg-[#FAFAFA] dark:bg-[#0B0D11] border-b border-slate-200 dark:border-[#232732] flex items-center gap-2 sm:gap-3">
        <div
          data-testid="active-cell-ref"
          className="w-12 sm:w-14 px-2 py-1 rounded bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-center font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 shrink-0"
        >
          {selectedRef}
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

      {/* Interactive Spreadsheet Grid (Self-contained scroll so viewport never shifts) */}
      <div className="flex-1 overflow-auto overscroll-contain max-w-full">
        <table className="w-full border-collapse table-fixed min-w-[680px]">
          <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#191E28]">
            <tr>
              <th className="sticky left-0 z-20 bg-slate-50 dark:bg-[#191E28] w-11 border-b border-r border-slate-200 dark:border-[#232732] text-[11px] font-mono text-slate-400 py-1.5">
                #
              </th>
              {Array.from({ length: sheet.columns }).map((_, cIdx) => (
                <th
                  key={cIdx}
                  className="border-b border-r border-slate-200 dark:border-[#232732] text-xs font-mono font-medium text-slate-500 dark:text-slate-400 py-1.5 px-2 text-center"
                >
                  {colIndexToLetter(cIdx)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: sheet.rows }).map((_, rIdx) => (
              <tr
                key={rIdx}
                className={`h-9 ${
                  rIdx === 0 && sheet.freezeHeader
                    ? 'sticky top-[30px] z-10 shadow-xs'
                    : ''
                }`}
              >
                <td className="border-b border-r border-slate-200 dark:border-[#232732] bg-slate-50/90 dark:bg-[#161A23] text-center font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 select-none">
                  {rIdx + 1}
                </td>
                {Array.from({ length: sheet.columns }).map((__, cIdx) => {
                  const ref = formatCellRef(cIdx, rIdx);
                  const isSelected = selectedRef === ref;
                  const ev = evaluated[ref];
                  const peer = peerCellMap.get(ref);
                  const isHeaderRow = rIdx === 0;
                  const isNumeric = ev?.numeric !== null && !ev?.error;

                  const cellStyle = sheet.cellStyles?.[ref];
                  return (
                    <td
                      key={ref}
                      onClick={() => selectCell(ref)}
                      style={{
                        ...(peer ? { boxShadow: `inset 0 0 0 2px ${peer.color}` } : {}),
                        ...(cellStyle?.bgColor ? { backgroundColor: cellStyle.bgColor } : {}),
                      }}
                      className={`relative border-b border-r border-slate-200 dark:border-[#232732] p-0 transition-colors ${
                        isSelected
                          ? 'ring-2 ring-inset ring-blue-600 bg-blue-50/30 dark:bg-blue-500/10 z-1'
                          : isHeaderRow
                          ? 'bg-slate-50 dark:bg-[#161A23]'
                          : 'hover:bg-slate-50/60 dark:hover:bg-[#181C25]'
                      }`}
                    >
                      {isSelected ? (
                        <input
                          type="text"
                          aria-label={`Cell ${ref}`}
                          value={sheet.cells[ref] ?? ''}
                          onChange={(e) => updateCell(ref, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              if (rIdx + 1 < sheet.rows) selectCell(formatCellRef(cIdx, rIdx + 1));
                            } else if (e.key === 'Tab') {
                              e.preventDefault();
                              if (cIdx + 1 < sheet.columns) selectCell(formatCellRef(cIdx + 1, rIdx));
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
                          className="w-full h-9 px-2.5 bg-transparent text-xs sm:text-sm font-mono text-slate-900 dark:text-white focus:outline-none"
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
            ))}
          </tbody>
        </table>
      </div>

      {/* Bottom Live Spreadsheet Status Bar */}
      <div className="px-2.5 sm:px-6 py-1 sm:py-1.5 bg-[#FAFAFA] dark:bg-[#0B0D11] border-t border-slate-200 dark:border-[#232732] flex flex-nowrap sm:flex-wrap items-center justify-between gap-3 overflow-x-auto no-scrollbar text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0 no-print">
        <div className="flex items-center gap-2.5 sm:gap-3 tabular-nums whitespace-nowrap shrink-0">
          <span>
            Grid: {sheet.columns}×{sheet.rows}
          </span>
          <span>COUNT: {numericStats.count}</span>
          <span>SUM: {Number(numericStats.sum.toFixed(2)).toLocaleString()}</span>
          <span>AVG: {Number(numericStats.avg.toFixed(2)).toLocaleString()}</span>
        </div>
        <button
          type="button"
          onClick={() => setPrintLandscape((v) => !v)}
          className="hover:text-blue-600 cursor-pointer whitespace-nowrap shrink-0"
        >
          <span className="hidden sm:inline">{lang === 'id' ? 'Tata Letak Cetak: ' : 'Print Layout: '}</span>
          {printLandscape ? 'Landscape A4' : 'Portrait A4'}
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
