import { useMemo, useState } from 'react';
import { Download, LayoutTemplate, Plus, Trash2 } from 'lucide-react';
import type {
  DeskDocument,
  EkonometricsData,
  EkonometricsRow,
  Language,
  MathBlock,
  MathData,
  MetricsData,
} from '../../types/desk';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import { mathToOdfMathMl, sanitizeCsvCell, sheetToOdsXml } from '../../utils/exportFormats';
import { computeOlsRegression, evaluateScientificExpr } from '../../utils/quantEngine';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import type { PrintExportOptions } from '../../utils/pdfPrintEngine';

// ============================================================================
// 1. VZ MATH (math.vz.gay) — Scientific Equation Notebook & SVG Plotter
// ============================================================================
export function MathEditor({
  doc,
  lang,
  onChangeMath,
  onOpenPrintPreview,
}: {
  doc: DeskDocument;
  lang: Language;
  onChangeMath: (data: MathData) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}) {
  const data: MathData = doc.mathData ?? {
    plotExpression: 'sin(x) * 2',
    xMin: -6,
    xMax: 6,
    blocks: [],
  };
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);

  const addBlock = () => {
    const b: MathBlock = {
      id: `mb-${Date.now().toString(36)}`,
      label: lang === 'id' ? 'Ekspresi Baru' : 'New Expression',
      expression: 'sqrt(144) + pi',
      note: '',
    };
    onChangeMath({ ...data, blocks: [...data.blocks, b] });
  };

  const updateBlock = (id: string, patch: Partial<MathBlock>) => {
    onChangeMath({
      ...data,
      blocks: data.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    });
  };

  const handleExportOdf = () => {
    const evaluatedBlocks = data.blocks.map((b) => {
      const ev = evaluateScientificExpr(b.expression);
      return {
        label: b.label,
        expression: b.expression,
        result: ev.ok ? String(Number(ev.value.toFixed(6))) : ev.error,
      };
    });
    downloadTextFile(
      slugifyFilename(doc.title, 'odf'),
      mathToOdfMathMl(doc.title, evaluatedBlocks, data.plotExpression),
      'application/vnd.oasis.opendocument.formula;charset=utf-8'
    );
  };

  const handleExportCsv = () => {
    const header = 'Label,Expression,Result';
    const rows = data.blocks
      .map((b) => {
        const ev = evaluateScientificExpr(b.expression);
        const res = ev.ok ? String(Number(ev.value.toFixed(6))) : ev.error;
        return [b.label, b.expression, res]
          .map((c) => `"${sanitizeCsvCell(c).replace(/"/g, '""')}"`)
          .join(',');
      })
      .join('\n');
    downloadTextFile(slugifyFilename(doc.title, 'csv'), `${header}\n${rows}`, 'text/csv;charset=utf-8');
  };

  const plotPath = useMemo(() => {
    const samples = 90;
    const minX = data.xMin;
    const maxX = data.xMax <= minX ? minX + 1 : data.xMax;
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i <= samples; i++) {
      const x = minX + ((maxX - minX) * i) / samples;
      const res = evaluateScientificExpr(data.plotExpression, { x });
      if (res.ok) pts.push({ x, y: res.value });
    }
    if (pts.length < 2) return '';
    const minY = Math.min(...pts.map((p) => p.y), -1);
    const maxY = Math.max(...pts.map((p) => p.y), 1);
    const spanY = maxY - minY || 1;
    return pts
      .map((p, idx) => {
        const sx = 40 + ((p.x - minX) / (maxX - minX)) * 560;
        const sy = 210 - ((p.y - minY) / spanY) * 180;
        return `${idx === 0 ? 'M' : 'L'} ${sx.toFixed(1)} ${sy.toFixed(1)}`;
      })
      .join(' ');
  }, [data.plotExpression, data.xMax, data.xMin]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            {lang === 'id' ? 'Lembar Persamaan Ilmiah & Grafik f(x)' : 'Scientific Equation & f(x) Plotter'}
          </h2>
          <p className="text-xs text-slate-500">
            sin, cos, tan, sqrt, abs, log, ln, exp, pow, pi, e · math.vz.gay
          </p>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap no-print">
          <button
            type="button"
            onClick={() => setTemplatesModalOpen(true)}
            className="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportOdf}
            title="LibreOffice Math (.odf / MathML)"
            className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.odf (MathML)</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.csv</span>
          </button>
          <PrintExportButtons
            doc={doc}
            lang={lang}
            onOpenPrintPreview={onOpenPrintPreview}
          />
          <button
            type="button"
            onClick={addBlock}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Tambah Persamaan' : 'Add Expression'}</span>
          </button>
        </div>
      </div>

      {/* Live Equation Cards */}
      <div className="space-y-2.5">
        {data.blocks.map((block) => {
          const evaluated = evaluateScientificExpr(block.expression);
          return (
            <div
              key={block.id}
              className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] grid grid-cols-1 md:grid-cols-[1fr_1.4fr_180px_36px] gap-3 items-center"
            >
              <input
                type="text"
                aria-label="Expression label"
                value={block.label}
                onChange={(e) => updateBlock(block.id, { label: e.target.value })}
                className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm font-medium"
              />
              <input
                type="text"
                aria-label="Math expression"
                value={block.expression}
                onChange={(e) => updateBlock(block.id, { expression: e.target.value })}
                className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm font-mono"
              />
              <div
                className={`text-right font-mono text-sm font-semibold tabular-nums truncate ${
                  evaluated.ok ? 'text-blue-600 dark:text-blue-400' : 'text-rose-600'
                }`}
              >
                {evaluated.ok ? `= ${Number(evaluated.value.toFixed(6))}` : evaluated.error}
              </div>
              <button
                type="button"
                onClick={() =>
                  onChangeMath({ ...data, blocks: data.blocks.filter((b) => b.id !== block.id) })
                }
                aria-label={`Delete ${block.label}`}
                className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Live f(x) Function Plotter */}
      <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-2 flex-1 min-w-[220px]">
            <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">f(x) =</span>
            <input
              type="text"
              value={data.plotExpression}
              onChange={(e) => onChangeMath({ ...data, plotExpression: e.target.value })}
              className="flex-1 px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono"
            />
          </label>
          <label className="flex items-center gap-1.5">
            <span className="text-slate-500">xMin</span>
            <input
              type="number"
              value={data.xMin}
              onChange={(e) => onChangeMath({ ...data, xMin: Number(e.target.value) })}
              className="w-16 px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono tabular-nums"
            />
          </label>
          <label className="flex items-center gap-1.5">
            <span className="text-slate-500">xMax</span>
            <input
              type="number"
              value={data.xMax}
              onChange={(e) => onChangeMath({ ...data, xMax: Number(e.target.value) })}
              className="w-16 px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono tabular-nums"
            />
          </label>
        </div>

        <svg viewBox="0 0 640 240" className="w-full h-56 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]">
          <line x1="40" y1="120" x2="600" y2="120" stroke="#94A3B8" strokeDasharray="4 4" strokeWidth="1" />
          <line x1="320" y1="20" x2="320" y2="220" stroke="#94A3B8" strokeDasharray="4 4" strokeWidth="1" />
          {plotPath && <path d={plotPath} fill="none" stroke="#2563EB" strokeWidth="2.5" />}
        </svg>
      </div>

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="math"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={(tpl) => {
          if (tpl.payload.mathData) onChangeMath(tpl.payload.mathData);
        }}
      />
    </div>
  );
}

// ============================================================================
// 2. VZ EKONOMETRICS (ekonometrics.vz.gay) — OLS Regression & Residual Studio
// ============================================================================
export function EkonometricsEditor({
  doc,
  lang,
  onChangeEkonometrics,
  onOpenPrintPreview,
}: {
  doc: DeskDocument;
  lang: Language;
  onChangeEkonometrics: (data: EkonometricsData) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}) {
  const data: EkonometricsData = doc.ekonometricsData ?? {
    xLabel: 'X',
    yLabel: 'Y',
    notes: '',
    rows: [],
  };

  const ols = useMemo(() => computeOlsRegression(data.rows), [data.rows]);

  const addRow = () => {
    const last = data.rows[data.rows.length - 1];
    const row: EkonometricsRow = {
      id: `er-${Date.now().toString(36)}`,
      label: `Obs ${data.rows.length + 1}`,
      x: last ? last.x + 2 : 1,
      y: last ? Number((last.y + 1.2).toFixed(2)) : 2,
    };
    onChangeEkonometrics({ ...data, rows: [...data.rows, row] });
  };

  const updateRow = (id: string, patch: Partial<EkonometricsRow>) => {
    onChangeEkonometrics({
      ...data,
      rows: data.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);

  const handleExportCsv = () => {
    const header = `Label,${sanitizeCsvCell(data.xLabel)},${sanitizeCsvCell(data.yLabel)},Y_Hat,Residual`;
    const body = ols.points
      .map(
        (p) =>
          `"${sanitizeCsvCell(p.label).replace(/"/g, '""')}",${p.x},${p.y},${p.yHat.toFixed(4)},${p.residual.toFixed(4)}`
      )
      .join('\n');
    downloadTextFile(slugifyFilename(`${doc.title}-ols`, 'csv'), `${header}\n${body}`, 'text/csv;charset=utf-8');
  };

  const handleExportOds = () => {
    const rows2d: string[][] = [
      ['Label', data.xLabel, data.yLabel, 'Y_Hat', 'Residual'],
      ...ols.points.map((p) => [
        p.label,
        String(p.x),
        String(p.y),
        p.yHat.toFixed(4),
        p.residual.toFixed(4),
      ]),
    ];
    downloadTextFile(
      slugifyFilename(`${doc.title}-ols`, 'ods'),
      sheetToOdsXml(doc.title, rows2d),
      'application/vnd.oasis.opendocument.spreadsheet;charset=utf-8'
    );
  };

  // Scatter & trendline coordinates
  const minX = Math.min(...data.rows.map((r) => r.x), 0);
  const maxX = Math.max(...data.rows.map((r) => r.x), 1);
  const minY = Math.min(...data.rows.map((r) => r.y), 0);
  const maxY = Math.max(...data.rows.map((r) => r.y), 1);
  const sx = (x: number) => 45 + ((x - minX) / (maxX - minX || 1)) * 460;
  const sy = (y: number) => 205 - ((y - minY) / (maxY - minY || 1)) * 170;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-xs text-blue-600 dark:text-blue-400">
            ekonometrics.vz.gay · OLS Linear Regression
          </p>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white font-mono">
            Ŷ = {ols.intercept.toFixed(3)} + {ols.slope.toFixed(3)}·X
          </h2>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap no-print">
          <button
            type="button"
            onClick={() => setTemplatesModalOpen(true)}
            className="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
          </button>
          <button
            type="button"
            onClick={addRow}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Tambah Observasi' : 'Add Observation'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportOds}
            className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.ods (Calc)</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.csv</span>
          </button>
          <PrintExportButtons
            doc={doc}
            lang={lang}
            onOpenPrintPreview={onOpenPrintPreview}
          />
        </div>
      </div>

      {/* KPI Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'R-Squared (R²)', value: ols.rSquared.toFixed(4) },
          { label: 'Pearson r', value: ols.r.toFixed(4) },
          { label: 'Slope (β₁)', value: ols.slope.toFixed(4) },
          { label: 'Std. Error', value: ols.standardError.toFixed(4) },
        ].map((stat) => (
          <div
            key={stat.label}
            className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400">{stat.label}</div>
            <div className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Scatter + OLS Line */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-2">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Scatter Plot & OLS Trendline ({data.xLabel} vs {data.yLabel})
          </div>
          <svg viewBox="0 0 540 240" className="w-full h-60 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11]">
            <line x1="45" y1="205" x2="505" y2="205" stroke="#94A3B8" strokeWidth="1" />
            <line x1="45" y1="30" x2="45" y2="205" stroke="#94A3B8" strokeWidth="1" />
            {data.rows.length >= 2 && (
              <line
                x1={sx(minX)}
                y1={sy(ols.intercept + ols.slope * minX)}
                x2={sx(maxX)}
                y2={sy(ols.intercept + ols.slope * maxX)}
                stroke="#2563EB"
                strokeWidth="2.2"
              />
            )}
            {ols.points.map((p) => (
              <circle key={p.id} cx={sx(p.x)} cy={sy(p.y)} r="5" fill="#059669" />
            ))}
          </svg>
        </div>

        {/* Editable Observation Table */}
        <div className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#161A23] text-slate-500">
                <th className="py-2 px-3">Label</th>
                <th className="py-2 px-3 text-right">X</th>
                <th className="py-2 px-3 text-right">Y</th>
                <th className="py-2 px-3 text-right">Ŷ</th>
                <th className="py-2 px-3 text-right">Residual</th>
                <th className="py-2 px-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D]">
              {ols.points.map((row) => (
                <tr key={row.id}>
                  <td className="py-1.5 px-3">
                    <input
                      type="text"
                      value={row.label}
                      onChange={(e) => updateRow(row.id, { label: e.target.value })}
                      className="w-24 bg-transparent font-medium focus:outline-none"
                    />
                  </td>
                  <td className="py-1.5 px-3 text-right">
                    <input
                      type="number"
                      step="0.1"
                      aria-label={`X value for ${row.label}`}
                      value={row.x}
                      onChange={(e) => updateRow(row.id, { x: Number(e.target.value) })}
                      className="w-16 text-right font-mono tabular-nums bg-transparent focus:outline-none"
                    />
                  </td>
                  <td className="py-1.5 px-3 text-right">
                    <input
                      type="number"
                      step="0.1"
                      aria-label={`Y value for ${row.label}`}
                      value={row.y}
                      onChange={(e) => updateRow(row.id, { y: Number(e.target.value) })}
                      className="w-16 text-right font-mono tabular-nums bg-transparent focus:outline-none"
                    />
                  </td>
                  <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-500">
                    {row.yHat.toFixed(2)}
                  </td>
                  <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-500">
                    {row.residual.toFixed(2)}
                  </td>
                  <td className="py-1.5 px-2 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeEkonometrics({
                          ...data,
                          rows: data.rows.filter((r) => r.id !== row.id),
                        })
                      }
                      aria-label={`Delete ${row.label}`}
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="ekonometrics"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={(tpl) => {
          if (tpl.payload.ekonometricsData) onChangeEkonometrics(tpl.payload.ekonometricsData);
        }}
      />
    </div>
  );
}

// ============================================================================
// 3. VZ METRICS (metrics.vz.gay) — Publication & Edge Telemetry Dashboard
// ============================================================================
export function MetricsEditor({
  doc,
  lang,
  publishedDocs,
  onChangeMetrics,
  onOpenPrintPreview,
}: {
  doc: DeskDocument;
  lang: Language;
  publishedDocs: DeskDocument[];
  onChangeMetrics: (data: MetricsData) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}) {
  const data: MetricsData = doc.metricsData ?? {
    siteDomain: 'view.vz.gay',
    period: '7d',
    series: [],
    topPages: [],
    referrers: [],
  };
  const [newViews, setNewViews] = useState('1120');
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);

  const totalViews = data.series.reduce((s, p) => s + p.views, 0);
  const totalVisitors = data.series.reduce((s, p) => s + p.visitors, 0);
  const totalUgcReads = data.series.reduce((s, p) => s + p.ugcReads, 0);
  const maxViews = Math.max(...data.series.map((p) => p.views), 1);

  const appendToday = () => {
    const v = Math.max(0, Number(newViews) || 0);
    onChangeMetrics({
      ...data,
      series: [
        ...data.series,
        {
          date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
          views: v,
          visitors: Math.round(v * 0.62),
          ugcReads: Math.round(v * 0.51),
        },
      ],
    });
  };

  const handleExportMetricsOds = () => {
    const rows2d: string[][] = [
      ['Date', 'Views', 'Unique Visitors', 'UGC Reads'],
      ...data.series.map((s) => [s.date, String(s.views), String(s.visitors), String(s.ugcReads)]),
    ];
    downloadTextFile(
      slugifyFilename(`${doc.title}-metrics`, 'ods'),
      sheetToOdsXml(doc.title, rows2d),
      'application/vnd.oasis.opendocument.spreadsheet;charset=utf-8'
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-xs text-blue-600 dark:text-blue-400">
            metrics.vz.gay · {lang === 'id' ? 'Analitik Pembaca & Trafik Publikasi' : 'Publication & Readership Analytics'}
          </p>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {lang === 'id' ? 'Analitik Publikasi view.vz.gay & pub.vz.gay' : 'view.vz.gay & pub.vz.gay Analytics'}
          </h2>
        </div>

        <div className="flex items-center gap-2 flex-wrap no-print">
          <button
            type="button"
            onClick={() => setTemplatesModalOpen(true)}
            className="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
          </button>
          <input
            type="number"
            aria-label="Log daily views"
            value={newViews}
            onChange={(e) => setNewViews(e.target.value)}
            className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-mono tabular-nums"
          />
          <button
            type="button"
            onClick={appendToday}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
          >
            + {lang === 'id' ? 'Catat Hari Ini' : 'Log Today'}
          </button>
          <button
            type="button"
            onClick={handleExportMetricsOds}
            className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.ods</span>
          </button>
          <PrintExportButtons
            doc={doc}
            lang={lang}
            onOpenPrintPreview={onOpenPrintPreview}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { label: lang === 'id' ? 'Total Tayangan' : 'Total Views', value: totalViews.toLocaleString() },
          { label: lang === 'id' ? 'Pengunjung Unik' : 'Unique Visitors', value: totalVisitors.toLocaleString() },
          { label: lang === 'id' ? 'Pembaca UGC view.vz.gay' : 'view.vz.gay UGC Reads', value: totalUgcReads.toLocaleString() },
        ].map((k) => (
          <div
            key={k.label}
            className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
          >
            <div className="text-xs text-slate-500">{k.label}</div>
            <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {k.value}
            </div>
          </div>
        ))}
      </div>

      {/* Bar Chart */}
      <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3">
        <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
          {lang === 'id' ? 'Tren Kunjungan Harian' : 'Daily Readership Trend'}
        </div>
        <div className="grid grid-cols-7 gap-2 items-end h-44 pt-4">
          {data.series.slice(-7).map((pt, idx) => (
            <div key={`${pt.date}-${idx}`} className="flex flex-col items-center gap-1.5 h-full justify-end">
              <span className="font-mono text-[11px] tabular-nums text-slate-500">{pt.views}</span>
              <div
                className="w-full rounded-t-md bg-blue-600/85"
                style={{ height: `${Math.max(10, Math.round((pt.views / maxViews) * 110))}px` }}
              />
              <span className="font-mono text-[11px] text-slate-500">{pt.date}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Live Published UGC Pages */}
      <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3">
        <div className="text-xs font-semibold text-slate-900 dark:text-white">
          {lang === 'id' ? 'Halaman Terindeks Aktif di view.vz.gay' : 'Active Indexed Pages on view.vz.gay'} ({publishedDocs.length})
        </div>
        <div className="divide-y divide-slate-100 dark:divide-[#1E232D] text-xs">
          {publishedDocs.map((p) => (
            <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-medium text-slate-900 dark:text-white truncate">{p.title}</div>
                <div className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                  view.vz.gay/{p.sharing.publish?.slug}
                </div>
              </div>
              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                {(p.sharing.publish?.viewCount ?? 1).toLocaleString()} views
              </span>
            </div>
          ))}
        </div>
      </div>

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="metrics"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={(tpl) => {
          if (tpl.payload.metricsData) onChangeMetrics(tpl.payload.metricsData);
        }}
      />
    </div>
  );
}
