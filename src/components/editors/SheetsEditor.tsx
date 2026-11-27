import { useMemo, useRef, useState } from 'react';
import {
  ArrowDownZA,
  ArrowUpAZ,
  Download,
  FileSpreadsheet,
  LayoutTemplate,
  Lock,
  Plus,
  Printer,
  Upload,
} from 'lucide-react';
import { DESK_COPY } from '../../data/i18n';
import type { BuiltInTemplate } from '../../data/templatesGallery';
import type { CollaboratorPresence, DeskDocument, Language, SheetData } from '../../types/desk';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import { sheetToOdsXml } from '../../utils/exportFormats';
import { convertOfficeOrLibreFileToVzDesk } from '../../utils/officeConverter';
import {
  colIndexToLetter,
  evaluateSheet,
  formatCellRef,
  parseCsvToSheet,
  sheetToCsv,
  sheetToExcelXml,
} from '../../utils/sheetEngine';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import type { PrintExportOptions } from '../../utils/pdfPrintEngine';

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
  const [printLandscape, setPrintLandscape] = useState(true);
  const [convertNotice, setConvertNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const evaluated = useMemo(() => evaluateSheet(sheet), [sheet]);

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
    <div className="flex flex-col h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden bg-white dark:bg-[#13161C]">
      {/* Toolbar */}
      <div className="px-3 sm:px-6 py-2 border-b border-slate-200 dark:border-[#232732] mobile-toolbar-scroll flex md:flex-wrap items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={addRow}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.addRow.replace(/^\+\s*/, '')}</span>
          </button>
          <button
            type="button"
            onClick={addColumn}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.addCol.replace(/^\+\s*/, '')}</span>
          </button>

          <button
            type="button"
            onClick={() => setTemplatesModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-500/20 cursor-pointer whitespace-nowrap"
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeSheet({ ...sheet, freezeHeader: !sheet.freezeHeader })}
            title={lang === 'id' ? 'Bekukan Baris Header (Baris 1)' : 'Freeze Header Row (Row 1)'}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
              sheet.freezeHeader
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
            }`}
          >
            <Lock className="w-3 h-3" />
            <span>{lang === 'id' ? 'Bekukan Baris 1' : 'Freeze Row 1'}</span>
          </button>

          <button
            type="button"
            onClick={() => sortActiveColumn('asc')}
            title={lang === 'id' ? `Urutkan Kolom ${colIndexToLetter(activeColIndex)} A → Z` : `Sort Column ${colIndexToLetter(activeColIndex)} A → Z`}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
          >
            <ArrowUpAZ className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => sortActiveColumn('desc')}
            title={lang === 'id' ? `Urutkan Kolom ${colIndexToLetter(activeColIndex)} Z → A` : `Sort Column ${colIndexToLetter(activeColIndex)} Z → A`}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
          >
            <ArrowDownZA className="w-3.5 h-3.5" />
          </button>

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
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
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
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Buka & konversi otomatis file MS Excel (.xlsx/.xls), LibreOffice Calc (.ods), atau CSV"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Buka Excel / Calc (.xlsx/.ods)' : 'Open Excel / Calc (.xlsx/.ods)'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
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
        </div>
      </div>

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

                  return (
                    <td
                      key={ref}
                      onClick={() => selectCell(ref)}
                      style={peer ? { boxShadow: `inset 0 0 0 2px ${peer.color}` } : undefined}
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
                          className="w-full h-9 px-2.5 bg-transparent text-xs sm:text-sm font-mono text-slate-900 dark:text-white focus:outline-none"
                        />
                      ) : (
                        <div
                          data-cell={ref}
                          className={`w-full h-9 px-2.5 flex items-center text-xs sm:text-sm truncate cursor-cell ${
                            isNumeric ? 'justify-end font-mono tabular-nums' : 'justify-start'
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
      <div className="px-3 sm:px-6 py-1.5 bg-[#FAFAFA] dark:bg-[#0B0D11] border-t border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 no-print">
        <div className="flex items-center gap-3 tabular-nums">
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
          className="hover:text-blue-600 cursor-pointer"
        >
          {lang === 'id' ? 'Tata Letak Cetak:' : 'Print Layout:'}{' '}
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
