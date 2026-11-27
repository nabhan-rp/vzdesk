import { useMemo, useState } from 'react';
import { Download, FlaskConical, Globe, LayoutTemplate, Plus, RefreshCw, Table2, Trash2 } from 'lucide-react';
import type {
  DeskDocument,
  EkonometricsData,
  EkonometricsRow,
  Language,
  MathBlock,
  MathData,
  MetricsConnector,
  MetricsData,
} from '../../types/desk';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import { mathToOdfMathMl, sanitizeCsvCell, sheetToOdsXml } from '../../utils/exportFormats';
import {
  computeOlsForecast,
  computeOlsRegression,
  evaluateScientificExpr,
  numericalDerivative,
  numericalIntegral,
  PHYSICS_CHEMISTRY_PRESETS,
  vectorCross,
  vectorDot,
  vectorNorm,
} from '../../utils/quantEngine';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import type { PrintExportOptions } from '../../utils/pdfPrintEngine';

// ============================================================================
// 1. VZ MATH (math.vz.gay) — Scientific, Calculus, Vector & Physics/Chemistry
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
    angleUnit: 'rad',
    variables: { a: 2, b: 5, t: 4 },
    blocks: [],
  };
  const angleUnit = data.angleUnit ?? 'rad';
  const variables = data.variables ?? {};
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [newVarName, setNewVarName] = useState('');
  const [newVarVal, setNewVarVal] = useState('1');
  const [calcExpr, setCalcExpr] = useState('x^3 - 2*x + 1');
  const [derivPoint, setDerivPoint] = useState(2);
  const [intA, setIntA] = useState(0);
  const [intB, setIntB] = useState(3);
  const [vecA, setVecA] = useState<[number, number, number]>([1, 2, 3]);
  const [vecB, setVecB] = useState<[number, number, number]>([4, -1, 2]);

  const derivRes = useMemo(
    () => numericalDerivative(calcExpr, derivPoint, variables, angleUnit),
    [calcExpr, derivPoint, variables, angleUnit]
  );
  const intRes = useMemo(
    () => numericalIntegral(calcExpr, intA, intB, variables, angleUnit),
    [calcExpr, intA, intB, variables, angleUnit]
  );
  const dotRes = useMemo(() => vectorDot(vecA, vecB), [vecA, vecB]);
  const crossRes = useMemo(() => vectorCross(vecA, vecB), [vecA, vecB]);
  const normA = useMemo(() => vectorNorm(vecA), [vecA]);
  const normB = useMemo(() => vectorNorm(vecB), [vecB]);

  const addBlock = () => {
    const b: MathBlock = {
      id: `mb-${Date.now().toString(36)}`,
      label: lang === 'id' ? 'Ekspresi Baru' : 'New Expression',
      expression: 'sqrt(144) + pi',
      note: '',
      domain: 'math',
    };
    onChangeMath({ ...data, blocks: [...data.blocks, b] });
  };

  const addPresetBlock = (preset: (typeof PHYSICS_CHEMISTRY_PRESETS)[number]) => {
    const b: MathBlock = {
      id: `mb-${Date.now().toString(36)}`,
      label: preset.label,
      expression: preset.expression,
      note: preset.note,
      domain: preset.domain,
    };
    onChangeMath({ ...data, blocks: [...data.blocks, b] });
  };

  const addVariable = () => {
    const clean = newVarName.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    const num = Number(newVarVal);
    if (!clean || !Number.isFinite(num)) return;
    onChangeMath({
      ...data,
      variables: { ...variables, [clean]: num },
    });
    setNewVarName('');
    setNewVarVal('1');
  };

  const updateBlock = (id: string, patch: Partial<MathBlock>) => {
    onChangeMath({
      ...data,
      blocks: data.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    });
  };

  const handleExportOdf = () => {
    const evaluatedBlocks = data.blocks.map((b) => {
      const ev = evaluateScientificExpr(b.expression, variables, angleUnit);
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
    const header = 'Label,Domain,Expression,Result';
    const rows = data.blocks
      .map((b) => {
        const ev = evaluateScientificExpr(b.expression, variables, angleUnit);
        const res = ev.ok ? String(Number(ev.value.toFixed(6))) : ev.error;
        return [b.label, b.domain || 'math', b.expression, res]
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
      const res = evaluateScientificExpr(data.plotExpression, { ...variables, x }, angleUnit);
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
  }, [data.plotExpression, data.xMax, data.xMin, variables, angleUnit]);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            {lang === 'id'
              ? 'Lab Matematika, Kalkulus, Vektor, Fisika & Kimia'
              : 'Scientific Math, Calculus, Vectors, Physics & Chemistry Lab'}
          </h2>
          <p className="text-xs text-slate-500">
            sin/cos/tan/asin/sinh, sqrt/cbrt, log/ln/log2, fact, konstanta g, c, r_gas, na, k_b · math.vz.gay
          </p>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap no-print">
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#1C202B] p-0.5 text-xs font-mono">
            {(['rad', 'deg'] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => onChangeMath({ ...data, angleUnit: u })}
                className={`px-2.5 py-1 rounded-md uppercase cursor-pointer ${
                  angleUnit === u
                    ? 'bg-white dark:bg-[#262C3B] text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                {u}
              </button>
            ))}
          </div>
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
          <PrintExportButtons doc={doc} lang={lang} onOpenPrintPreview={onOpenPrintPreview} />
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

      {/* Physics & Chemistry Presets */}
      <div className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-2 no-print">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <FlaskConical className="w-3.5 h-3.5 text-indigo-500" />
          <span>{lang === 'id' ? 'Preset Rumus Fisika & Kimia (Klik untuk Tambah)' : 'Physics & Chemistry Formula Presets'}</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PHYSICS_CHEMISTRY_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => addPresetBlock(p)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] hover:border-indigo-400 text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <span className="font-mono text-[10px] uppercase text-indigo-600 dark:text-indigo-400 mr-1">
                [{p.domain === 'physics' ? 'FIS' : 'KIM'}]
              </span>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Named Variables Bar */}
      <div className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex flex-wrap items-center gap-2 text-xs no-print">
        <span className="font-semibold text-slate-600 dark:text-slate-300">
          {lang === 'id' ? 'Variabel:' : 'Variables:'}
        </span>
        {Object.entries(variables).map(([k, v]) => (
          <span
            key={k}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#1C202B] font-mono text-xs"
          >
            <span>
              {k} = {v}
            </span>
            <button
              type="button"
              onClick={() => {
                const next = { ...variables };
                delete next[k];
                onChangeMath({ ...data, variables: next });
              }}
              className="text-slate-400 hover:text-rose-500 cursor-pointer"
              aria-label={`Remove variable ${k}`}
            >
              ×
            </button>
          </span>
        ))}
        <input
          type="text"
          value={newVarName}
          onChange={(e) => setNewVarName(e.target.value)}
          placeholder="var (ex: m)"
          className="w-24 px-2 py-1 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono text-xs"
        />
        <input
          type="number"
          step="any"
          value={newVarVal}
          onChange={(e) => setNewVarVal(e.target.value)}
          placeholder="val"
          className="w-20 px-2 py-1 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono text-xs"
        />
        <button
          type="button"
          onClick={addVariable}
          className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-xs font-medium cursor-pointer"
        >
          + Set
        </button>
      </div>

      {/* Live Equation Cards */}
      <div className="space-y-2.5">
        {data.blocks.map((block) => {
          const evaluated = evaluateScientificExpr(block.expression, variables, angleUnit);
          return (
            <div
              key={block.id}
              className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-1.5"
            >
              <div className="grid grid-cols-1 md:grid-cols-[1fr_1.4fr_180px_36px] gap-3 items-center">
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
              {block.note && <div className="text-[11px] text-slate-500">{block.note}</div>}
            </div>
          );
        })}
      </div>

      {/* Calculus (Derivative & Definite Integral) + 3D Vector Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">
            {lang === 'id' ? 'Kalkulus Numerik: Turunan f\'(x₀) & Integral Tentu ∫ f(x) dx' : 'Numerical Calculus: Derivative & Definite Integral'}
          </div>
          <label className="flex items-center gap-2 text-xs">
            <span className="font-mono font-semibold text-blue-600">f(x) =</span>
            <input
              type="text"
              value={calcExpr}
              onChange={(e) => setCalcExpr(e.target.value)}
              className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono text-xs"
            />
          </label>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Turunan pada x₀ =</span>
                <input
                  type="number"
                  step="any"
                  value={derivPoint}
                  onChange={(e) => setDerivPoint(Number(e.target.value))}
                  className="w-16 px-1.5 py-0.5 rounded bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-right"
                />
              </div>
              <div className="font-mono text-sm font-bold text-blue-600 dark:text-blue-400">
                {derivRes.ok ? `f'(${derivPoint}) ≈ ${derivRes.value.toFixed(5)}` : derivRes.error}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500">∫ [</span>
                <input
                  type="number"
                  step="any"
                  value={intA}
                  onChange={(e) => setIntA(Number(e.target.value))}
                  className="w-12 px-1 py-0.5 rounded bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-right"
                />
                <span>..</span>
                <input
                  type="number"
                  step="any"
                  value={intB}
                  onChange={(e) => setIntB(Number(e.target.value))}
                  className="w-12 px-1 py-0.5 rounded bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-right"
                />
                <span>]</span>
              </div>
              <div className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">
                {intRes.ok ? `≈ ${intRes.value.toFixed(5)}` : intRes.error}
              </div>
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">
            {lang === 'id' ? 'Kalkulator Vektor 3D (Dot, Cross & Magnitudo)' : '3D Vector Calculator (Dot, Cross & Norm)'}
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <div className="font-mono text-[11px] text-slate-500">Vektor A (x, y, z)</div>
              <div className="grid grid-cols-3 gap-1">
                {vecA.map((val, idx) => (
                  <input
                    key={`va-${idx}`}
                    type="number"
                    step="any"
                    value={val}
                    onChange={(e) => {
                      const next: [number, number, number] = [...vecA];
                      next[idx] = Number(e.target.value);
                      setVecA(next);
                    }}
                    className="px-1.5 py-1 rounded bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono text-center"
                  />
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <div className="font-mono text-[11px] text-slate-500">Vektor B (x, y, z)</div>
              <div className="grid grid-cols-3 gap-1">
                {vecB.map((val, idx) => (
                  <input
                    key={`vb-${idx}`}
                    type="number"
                    step="any"
                    value={val}
                    onChange={(e) => {
                      const next: [number, number, number] = [...vecB];
                      next[idx] = Number(e.target.value);
                      setVecB(next);
                    }}
                    className="px-1.5 py-1 rounded bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono text-center"
                  />
                ))}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs font-mono">
            <div className="p-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]">
              <div className="text-[10px] text-slate-500">A · B</div>
              <div className="font-bold text-blue-600 dark:text-blue-400">{dotRes.toFixed(3)}</div>
            </div>
            <div className="p-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]">
              <div className="text-[10px] text-slate-500">A × B</div>
              <div className="font-bold text-emerald-600 dark:text-emerald-400 truncate">
                ({crossRes.map((v) => v.toFixed(1)).join(', ')})
              </div>
            </div>
            <div className="p-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]">
              <div className="text-[10px] text-slate-500">|A| / |B|</div>
              <div className="font-bold text-slate-800 dark:text-slate-200">
                {normA.toFixed(2)} / {normB.toFixed(2)}
              </div>
            </div>
          </div>
        </div>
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
// 2. VZ EKONOMETRICS (ekonometrics.vz.gay) — EViews-Inspired OLS & Forecast Studio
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
    modelType: 'ols',
    forecastSteps: 3,
    rows: [],
  };

  const modelType = data.modelType ?? 'ols';
  const forecastSteps = data.forecastSteps ?? 3;
  const ols = useMemo(() => computeOlsRegression(data.rows, modelType), [data.rows, modelType]);
  const forecasts = useMemo(() => computeOlsForecast(ols, forecastSteps), [ols, forecastSteps]);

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

  const plotPts = ols.points;
  const minX = Math.min(...plotPts.map((r) => r.x), 0);
  const maxX = Math.max(...plotPts.map((r) => r.x), 1);
  const minY = Math.min(...plotPts.map((r) => r.y), 0);
  const maxY = Math.max(...plotPts.map((r) => r.y), 1);
  const sx = (x: number) => 45 + ((x - minX) / (maxX - minX || 1)) * 460;
  const sy = (y: number) => 205 - ((y - minY) / (maxY - minY || 1)) * 170;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-xs text-blue-600 dark:text-blue-400">
            ekonometrics.vz.gay · {modelType === 'log_linear' ? 'Log-Linear Elasticity (EViews)' : modelType === 'timeseries_acf' ? 'Time-Series & ACF Diagnostics' : 'OLS Linear Regression (EViews)'}
          </p>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white font-mono">
            {modelType === 'log_linear' ? 'ln(Ŷ)' : 'Ŷ'} = {ols.intercept.toFixed(4)} + {ols.slope.toFixed(4)}·
            {modelType === 'log_linear' ? 'ln(X)' : 'X'}
          </h2>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap no-print">
          <select
            aria-label="Econometric model type"
            value={modelType}
            onChange={(e) =>
              onChangeEkonometrics({
                ...data,
                modelType: e.target.value as EkonometricsData['modelType'],
              })
            }
            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-medium"
          >
            <option value="ols">OLS Linear</option>
            <option value="log_linear">Log-Linear (Elastisitas)</option>
            <option value="timeseries_acf">Time-Series / ACF</option>
          </select>
          <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs">
            <span className="text-slate-500">Forecast:</span>
            <input
              type="number"
              min={1}
              max={12}
              value={forecastSteps}
              onChange={(e) =>
                onChangeEkonometrics({ ...data, forecastSteps: Math.max(1, Math.min(12, Number(e.target.value))) })
              }
              className="w-10 text-center font-mono bg-transparent focus:outline-none"
            />
          </label>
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
          <PrintExportButtons doc={doc} lang={lang} onOpenPrintPreview={onOpenPrintPreview} />
        </div>
      </div>

      {/* EViews-Style Diagnostics KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
        {[
          { label: 'R-Squared (R²)', value: ols.rSquared.toFixed(4) },
          { label: 'Adjusted R²', value: ols.adjustedRSquared.toFixed(4) },
          { label: 't-Statistic (β₁)', value: ols.tStat.toFixed(3) },
          { label: 'Prob (p-value)', value: ols.pValueApprox < 0.001 ? '<0.001*' : ols.pValueApprox.toFixed(4) },
          { label: 'F-Statistic', value: ols.fStat.toFixed(3) },
          { label: 'Durbin-Watson', value: ols.durbinWatson.toFixed(3) },
        ].map((stat) => (
          <div
            key={stat.label}
            className="p-3 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
          >
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{stat.label}</div>
            <div className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums">
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      {/* EViews Coefficient & Descriptive Output Table */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-2 overflow-x-auto">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">
            {lang === 'id' ? 'Ringkasan Estimasi Koefisien (Output EViews)' : 'OLS Coefficient Summary (EViews Output)'}
          </div>
          <table className="w-full text-xs font-mono border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#232732] text-slate-500 text-left">
                <th className="py-1.5">Variable</th>
                <th className="py-1.5 text-right">Coeff.</th>
                <th className="py-1.5 text-right">Std. Err</th>
                <th className="py-1.5 text-right">t-Stat</th>
                <th className="py-1.5 text-right">Prob.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D]">
              <tr>
                <td className="py-1.5 font-semibold">C (Intercept)</td>
                <td className="py-1.5 text-right">{ols.intercept.toFixed(4)}</td>
                <td className="py-1.5 text-right">{ols.interceptStdError.toFixed(4)}</td>
                <td className="py-1.5 text-right">
                  {ols.interceptStdError > 0 ? (ols.intercept / ols.interceptStdError).toFixed(3) : '—'}
                </td>
                <td className="py-1.5 text-right">—</td>
              </tr>
              <tr>
                <td className="py-1.5 font-semibold">{data.xLabel} (β₁)</td>
                <td className="py-1.5 text-right text-blue-600 dark:text-blue-400">{ols.slope.toFixed(4)}</td>
                <td className="py-1.5 text-right">{ols.slopeStdError.toFixed(4)}</td>
                <td className="py-1.5 text-right">{ols.tStat.toFixed(3)}</td>
                <td className="py-1.5 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                  {ols.pValueApprox.toFixed(4)}
                </td>
              </tr>
            </tbody>
          </table>
          <div className="text-[11px] text-slate-500 pt-1 flex flex-wrap gap-3 font-mono">
            <span>S.E. of regression: {ols.standardError.toFixed(4)}</span>
            <span>ACF(1) Y: {ols.acfLag1.toFixed(3)}</span>
            <span>Skew(Y): {ols.yStats.skewness.toFixed(2)}</span>
            <span>Kurt(Y): {ols.yStats.kurtosis.toFixed(2)}</span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-2 overflow-x-auto">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">
            {lang === 'id' ? `Peramalan Multi-Periode (${forecasts.length} langkah, CI 95%)` : `Multi-Step Forecast (${forecasts.length} steps, 95% CI)`}
          </div>
          <table className="w-full text-xs font-mono border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#232732] text-slate-500 text-left">
                <th className="py-1.5">Horizon</th>
                <th className="py-1.5 text-right">X Proj.</th>
                <th className="py-1.5 text-right">Ŷ Forecast</th>
                <th className="py-1.5 text-right">Lower 95%</th>
                <th className="py-1.5 text-right">Upper 95%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D]">
              {forecasts.map((f) => (
                <tr key={f.step}>
                  <td className="py-1.5 font-semibold">t+{f.step}</td>
                  <td className="py-1.5 text-right">{f.xProjected.toFixed(2)}</td>
                  <td className="py-1.5 text-right font-bold text-blue-600 dark:text-blue-400">
                    {f.yForecast.toFixed(3)}
                  </td>
                  <td className="py-1.5 text-right text-slate-500">{f.lower95.toFixed(3)}</td>
                  <td className="py-1.5 text-right text-slate-500">{f.upper95.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
            {plotPts.length >= 2 && (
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
              {data.rows.map((rawRow, idx) => {
                const fitted = ols.points[idx];
                return (
                  <tr key={rawRow.id}>
                    <td className="py-1.5 px-3">
                      <input
                        type="text"
                        value={rawRow.label}
                        onChange={(e) => updateRow(rawRow.id, { label: e.target.value })}
                        className="w-24 bg-transparent font-medium focus:outline-none"
                      />
                    </td>
                    <td className="py-1.5 px-3 text-right">
                      <input
                        type="number"
                        step="0.1"
                        aria-label={`X value for ${rawRow.label}`}
                        value={rawRow.x}
                        onChange={(e) => updateRow(rawRow.id, { x: Number(e.target.value) })}
                        className="w-16 text-right font-mono tabular-nums bg-transparent focus:outline-none"
                      />
                    </td>
                    <td className="py-1.5 px-3 text-right">
                      <input
                        type="number"
                        step="0.1"
                        aria-label={`Y value for ${rawRow.label}`}
                        value={rawRow.y}
                        onChange={(e) => updateRow(rawRow.id, { y: Number(e.target.value) })}
                        className="w-16 text-right font-mono tabular-nums bg-transparent focus:outline-none"
                      />
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-500">
                      {fitted ? fitted.yHat.toFixed(2) : '—'}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-500">
                      {fitted ? fitted.residual.toFixed(2) : '—'}
                    </td>
                    <td className="py-1.5 px-2 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          onChangeEkonometrics({
                            ...data,
                            rows: data.rows.filter((r) => r.id !== rawRow.id),
                          })
                        }
                        aria-label={`Delete ${rawRow.label}`}
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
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
// 3. VZ METRICS (metrics.vz.gay) — Ecosystem Connectors & Sheets Dataset Sync
// ============================================================================
const DEFAULT_CONNECTORS: MetricsConnector[] = [
  { platform: 'vz_builder', siteUrl: 'https://builder.vz.gay', connected: false },
  { platform: 'vz_business', siteUrl: 'https://business.vz.gay', connected: false },
  { platform: 'vz_goblog', siteUrl: 'https://goblog.vz.gay', connected: false },
];

const CONNECTOR_LABELS: Record<MetricsConnector['platform'], string> = {
  vz_builder: 'VZ Builder (Site & Landing)',
  vz_business: 'VZ Business (Store & CRM)',
  vz_goblog: 'VZ Go-Blog (Editorial Blog)',
};

export function MetricsEditor({
  doc,
  lang,
  publishedDocs,
  documents = [],
  onChangeMetrics,
  onOpenPrintPreview,
}: {
  doc: DeskDocument;
  lang: Language;
  publishedDocs: DeskDocument[];
  documents?: DeskDocument[];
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

  const connectors: MetricsConnector[] =
    data.connectors && data.connectors.length > 0 ? data.connectors : DEFAULT_CONNECTORS;
  const sheetDocs = useMemo(
    () => documents.filter((d) => d.type === 'sheets' && !d.deletedAt),
    [documents]
  );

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

  const toggleConnector = (platform: MetricsConnector['platform']) => {
    const next = connectors.map((c) =>
      c.platform === platform
        ? { ...c, connected: !c.connected, lastSyncedAt: new Date().toISOString() }
        : c
    );
    onChangeMetrics({ ...data, connectors: next });
  };

  const updateConnectorUrl = (platform: MetricsConnector['platform'], siteUrl: string) => {
    const next = connectors.map((c) => (c.platform === platform ? { ...c, siteUrl } : c));
    onChangeMetrics({ ...data, connectors: next });
  };

  const importDatasetFromSheet = (sheetId: string) => {
    const target = sheetDocs.find((d) => d.id === sheetId);
    if (!target?.sheetData) return;
    const cells = target.sheetData.cells;
    const imported: MetricsData['series'] = [];
    for (let r = 2; r <= Math.min(target.sheetData.rows, 31); r++) {
      const dateVal = String(cells[`A${r}`] ?? '').trim();
      const viewsNum = Number(String(cells[`B${r}`] ?? '').replace(/[^0-9.-]/g, ''));
      const visNum = Number(String(cells[`C${r}`] ?? '').replace(/[^0-9.-]/g, ''));
      const ugcNum = Number(String(cells[`D${r}`] ?? '').replace(/[^0-9.-]/g, ''));
      if (dateVal && Number.isFinite(viewsNum) && viewsNum > 0) {
        imported.push({
          date: dateVal.slice(0, 12),
          views: Math.round(viewsNum),
          visitors: Number.isFinite(visNum) && visNum > 0 ? Math.round(visNum) : Math.round(viewsNum * 0.65),
          ugcReads: Number.isFinite(ugcNum) && ugcNum > 0 ? Math.round(ugcNum) : Math.round(viewsNum * 0.5),
        });
      }
    }
    onChangeMetrics({
      ...data,
      linkedSheetDocId: sheetId,
      series: imported.length > 0 ? imported : data.series,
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
            metrics.vz.gay · {lang === 'id' ? 'Analitik Pembaca, Ekosistem & Dataset Sheets' : 'Readership, Ecosystem Connectors & Sheets Dataset'}
          </p>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {lang === 'id' ? 'Analitik Publikasi & Konektor Ekosistem vz.gay' : 'Publication Analytics & vz.gay Connectors'}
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
          <PrintExportButtons doc={doc} lang={lang} onOpenPrintPreview={onOpenPrintPreview} />
        </div>
      </div>

      {/* Ecosystem Connectors + VZ Sheets Dataset Reference */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 no-print">
        <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
            <Globe className="w-4 h-4 text-blue-600" />
            <span>{lang === 'id' ? 'Konektor Sinkronisasi Ekosistem (Builder / Business / Go-Blog)' : 'Ecosystem Sync Connectors'}</span>
          </div>
          <div className="space-y-2">
            {connectors.map((c) => (
              <div
                key={c.platform}
                className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {CONNECTOR_LABELS[c.platform]}
                  </div>
                  <input
                    type="url"
                    value={c.siteUrl}
                    onChange={(e) => updateConnectorUrl(c.platform, e.target.value)}
                    className="w-full px-2 py-1 rounded bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-[11px]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => toggleConnector(c.platform)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                    c.connected
                      ? 'bg-emerald-600 text-white'
                      : 'border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:border-blue-500'
                  }`}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{c.connected ? (lang === 'id' ? 'Terhubung' : 'Connected') : lang === 'id' ? 'Hubungkan' : 'Connect'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
            <Table2 className="w-4 h-4 text-emerald-600" />
            <span>{lang === 'id' ? 'Impor & Referensi Dataset dari VZ Sheets' : 'Import Dataset from VZ Sheets'}</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'id'
              ? 'Pilih lembar VZ Sheets dengan kolom A=Tanggal, B=Tayangan, C=Pengunjung, D=Pembaca UGC untuk memuat seri data langsung ke grafik.'
              : 'Select a VZ Sheets document (Col A=Date, B=Views, C=Visitors, D=UGC Reads) to populate the live series.'}
          </p>
          <select
            aria-label="Select VZ Sheets dataset"
            value={data.linkedSheetDocId || ''}
            onChange={(e) => importDatasetFromSheet(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-medium"
          >
            <option value="">
              {sheetDocs.length > 0
                ? lang === 'id'
                  ? '-- Pilih berkas VZ Sheets --'
                  : '-- Select a VZ Sheets file --'
                : lang === 'id'
                ? '(Belum ada berkas VZ Sheets)'
                : '(No VZ Sheets files available)'}
            </option>
            {sheetDocs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
          {data.linkedSheetDocId && (
            <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
              {lang === 'id' ? 'Terhubung ke Sheet ID:' : 'Linked Sheet ID:'} {data.linkedSheetDocId}
            </div>
          )}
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

