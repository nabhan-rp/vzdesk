import {
  Activity,
  Atom,
  BarChart3,
  BookOpen,
  Calculator,
  CheckCircle2,
  Copy,
  Download,
  FilePlus2,
  FlaskConical,
  Globe,
  HelpCircle,
  LayoutGrid,
  LayoutTemplate,
  LineChart,
  PieChart,
  Plus,
  RefreshCw,
  Sigma,
  Sparkles,
  Table2,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  DeskDocument,
  EkonometricsData,
  EkonometricsModelType,
  EkonometricsRow,
  Language,
  MathBlock,
  MathData,
  MetricsChartConfig,
  MetricsChartType,
  MetricsColorPalette,
  MetricsConnector,
  MetricsData,
  MetricsPoint,
} from '../../types/desk';
import {
  downloadBlobFile,
  downloadTextFile,
  rasterizeSvgToPngBlob,
  slugifyFilename,
} from '../../utils/download';
import { mathToOdfXml, sheetToOdsXml } from '../../utils/exportFormats';
import type { PrintExportOptions } from '../../utils/pdfPrintEngine';
import {
  buildMetricsChartSvg,
  computeClassicalAssumptionTests,
  computeDescriptiveStatsList,
  computeMatrixOperations,
  computeMultipleOlsRegression,
  computeOlsForecast,
  computeOlsRegression,
  computeSummaryStats,
  computeTimeSeriesArimaMa,
  evaluateScientificExpr,
  findNumericalRoot,
  numericalDerivative,
  numericalIntegral,
  PHYSICS_CHEMISTRY_PRESETS,
  solveQuadraticEquation,
} from '../../utils/quantEngine';
import { mathExprToLatex, renderLatexToHtml } from '../../utils/latexEngine';
import { createDefaultDashboardWidgets } from '../../utils/metricsDashboardLayout';
import { MathLatexEditor } from '../MathLatexEditor';
import { MetricsDashboardGrid } from '../MetricsDashboardGrid';
import { EditorRibbon } from '../EditorRibbon';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import { UniversalRichTextField } from './UniversalRichTextField';

// ============================================================================
// 12. VZ MATH — Mathematics, Physics & Chemistry Symbolic/Numeric Workbook
//     + Real-Time KaTeX LaTeX Editor + Quadratic & Root Solver + Matrix + Stats
// ============================================================================
interface MathEditorProps {
  doc: DeskDocument;
  lang: Language;
  documents?: DeskDocument[];
  onChangeMath: (next: MathData) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
  onOpenAppHelp?: () => void;
  onOpenDocument?: (targetDoc: DeskDocument) => void;
  onNotify?: (msg: string) => void;
}

export function MathEditor({
  doc,
  lang,
  documents = [],
  onChangeMath,
  onOpenPrintPreview,
  onOpenAppHelp,
  onNotify,
}: MathEditorProps) {
  const data: MathData = doc.mathData ?? {
    blocks: [
      { id: 'm1', label: 'Persamaan 1', expression: '2 * pi * 6.5', domain: 'math' },
      { id: 'm2', label: 'Persamaan 2', expression: 'sqrt(144) + 3^4', domain: 'math' },
    ],
    plotExpression: 'sin(x) * x',
    xMin: -10,
    xMax: 10,
    angleUnit: 'rad',
    variables: { x: 2, m: 5, v: 10, r: 6.5 },
  };

  const angleUnit = data.angleUnit ?? 'rad';
  const variables = data.variables ?? { x: 2 };
  const [newVarName, setNewVarName] = useState('');
  const [newVarValue, setNewVarValue] = useState('1');
  const [presetDomainFilter, setPresetDomainFilter] = useState<'all' | 'math' | 'physics' | 'chemistry'>('all');
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);

  // Numerical Calculus parameters
  const [calcDiffX, setCalcDiffX] = useState(2);
  const [calcIntA, setCalcIntA] = useState(0);
  const [calcIntB, setCalcIntB] = useState(5);

  // Primary VZ Math workspace tab: Workbook & Calculus vs dedicated KaTeX LaTeX Formula Editor
  const [mathViewTab, setMathViewTab] = useState<'workbook' | 'latex'>('workbook');

  // Advanced Math Lab Tabs: 'quadratic_root' | 'matrix' | 'stats'
  const [activeLabTab, setActiveLabTab] = useState<'quadratic_root' | 'matrix' | 'stats'>('quadratic_root');

  // Quadratic & Root Finder state
  const [quadA, setQuadA] = useState(1);
  const [quadB, setQuadB] = useState(-5);
  const [quadC, setQuadC] = useState(6);
  const [rootExpr, setRootExpr] = useState('x^3 - 2x - 5');
  const [rootGuess, setRootGuess] = useState(2);

  // Matrix Calculator state (2x2 or 3x3)
  const [matrixSize, setMatrixSize] = useState<2 | 3>(3);
  const [matrixA, setMatrixA] = useState<number[][]>([
    [2, 1, -1],
    [-3, -1, 2],
    [-2, 1, 2],
  ]);
  const [matrixB, setMatrixB] = useState<number[][]>([
    [1, 0, 2],
    [0, 3, 1],
    [2, 1, 0],
  ]);
  const [vectorB, setVectorB] = useState<number[]>([8, -11, -3]);

  // Quick Descriptive Stats state
  const [statsInput, setStatsInput] = useState('12, 15, 18, 22, 24, 24, 29, 31, 35, 42');

  const updateBlock = (id: string, patch: Partial<MathBlock>) => {
    onChangeMath({
      ...data,
      blocks: data.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    });
  };

  const addBlock = (preset?: {
    label: string;
    expression: string;
    latex?: string;
    domain: 'math' | 'physics' | 'chemistry';
    note?: string;
    vars?: Record<string, number>;
  }) => {
    const nb: MathBlock = {
      id: `m_${Date.now().toString(36)}`,
      label:
        preset?.label ??
        (lang === 'id' ? `Persamaan ${data.blocks.length + 1}` : `Equation ${data.blocks.length + 1}`),
      expression: preset?.expression ?? '2x + 10',
      latex: preset?.latex,
      domain: preset?.domain ?? 'math',
      note: preset?.note,
    };
    const mergedVars = preset?.vars ? { ...variables, ...preset.vars } : variables;
    onChangeMath({ ...data, blocks: [...data.blocks, nb], variables: mergedVars });
  };

  const removeBlock = (id: string) => {
    if (data.blocks.length <= 1) return;
    onChangeMath({ ...data, blocks: data.blocks.filter((b) => b.id !== id) });
  };

  const setVariableValue = (key: string, val: number) => {
    onChangeMath({
      ...data,
      variables: { ...variables, [key.toLowerCase()]: val },
    });
  };

  const removeVariable = (key: string) => {
    const next = { ...variables };
    delete next[key];
    onChangeMath({ ...data, variables: next });
  };

  const handleAddVariable = () => {
    const clean = newVarName.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    const num = Number(newVarValue);
    if (!clean || !Number.isFinite(num)) return;
    setVariableValue(clean, num);
    setNewVarName('');
  };

  const plotPoints = useMemo(() => {
    const pts: string[] = [];
    const steps = 100;
    const minX = data.xMin;
    const maxX = data.xMax > minX ? data.xMax : minX + 10;
    const raw: { x: number; y: number }[] = [];

    for (let i = 0; i <= steps; i++) {
      const x = minX + ((maxX - minX) * i) / steps;
      const res = evaluateScientificExpr(data.plotExpression, { ...variables, x }, angleUnit);
      if (res.ok && Number.isFinite(res.value)) {
        raw.push({ x, y: res.value });
      }
    }
    if (raw.length === 0) return '';
    const minY = Math.min(...raw.map((p) => p.y), -1);
    const maxY = Math.max(...raw.map((p) => p.y), 1);
    const spanY = maxY - minY || 1;

    for (const pt of raw) {
      const sx = 30 + ((pt.x - minX) / (maxX - minX)) * 540;
      const sy = 195 - ((pt.y - minY) / spanY) * 165;
      pts.push(`${sx.toFixed(1)},${sy.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [data.plotExpression, data.xMin, data.xMax, variables, angleUnit]);

  const diffResult = useMemo(
    () => numericalDerivative(data.plotExpression, calcDiffX, variables, angleUnit),
    [data.plotExpression, calcDiffX, variables, angleUnit]
  );

  const intResult = useMemo(
    () => numericalIntegral(data.plotExpression, calcIntA, calcIntB, variables, angleUnit, 100),
    [data.plotExpression, calcIntA, calcIntB, variables, angleUnit]
  );

  const quadraticSol = useMemo(
    () => solveQuadraticEquation(quadA, quadB, quadC),
    [quadA, quadB, quadC]
  );

  const numericalRootSol = useMemo(
    () => findNumericalRoot(rootExpr, rootGuess, variables, angleUnit),
    [rootExpr, rootGuess, variables, angleUnit]
  );

  const matrixResult = useMemo(() => {
    const slicedA = matrixA.slice(0, matrixSize).map((r) => r.slice(0, matrixSize));
    const slicedB = matrixB.slice(0, matrixSize).map((r) => r.slice(0, matrixSize));
    const slicedVec = vectorB.slice(0, matrixSize);
    return computeMatrixOperations(slicedA, slicedB, slicedVec);
  }, [matrixA, matrixB, vectorB, matrixSize]);

  const quickStatsResult = useMemo(() => {
    const nums = statsInput
      .split(/[,;\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n));
    return computeDescriptiveStatsList(nums);
  }, [statsInput]);

  const filteredPresets = useMemo(
    () =>
      presetDomainFilter === 'all'
        ? PHYSICS_CHEMISTRY_PRESETS
        : PHYSICS_CHEMISTRY_PRESETS.filter((p) => p.domain === presetDomainFilter),
    [presetDomainFilter]
  );

  const handleExportOdfFormula = () => {
    const xml = mathToOdfXml(doc.title, data);
    downloadTextFile(
      slugifyFilename(doc.title, 'odf'),
      xml,
      'application/vnd.oasis.opendocument.formula;charset=utf-8'
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Grouped Tabbed Ribbon (VZ Math) */}
      <div className="-mx-4 sm:-mx-6 -mt-6">
        <EditorRibbon
          lang={lang}
          testIdPrefix="math-ribbon"
          defaultTabId="home"
          rightSlot={
            <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
              math.vz.gay · {angleUnit.toUpperCase()}
            </span>
          }
          tabs={[
            {
              id: 'home',
              labelId: 'Beranda & Blok',
              labelEn: 'Home & Blocks',
              content: (
                <>
                  <button
                    type="button"
                    onClick={() => addBlock()}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Tambah Blok' : 'Add Block'}</span>
                  </button>
                  <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#232732] overflow-hidden text-xs font-mono">
                    <button
                      type="button"
                      onClick={() => onChangeMath({ ...data, angleUnit: 'rad' })}
                      className={`px-2.5 py-1.5 cursor-pointer ${
                        angleUnit === 'rad'
                          ? 'bg-blue-600 text-white font-semibold'
                          : 'bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      RAD
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeMath({ ...data, angleUnit: 'deg' })}
                      className={`px-2.5 py-1.5 cursor-pointer ${
                        angleUnit === 'deg'
                          ? 'bg-blue-600 text-white font-semibold'
                          : 'bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      DEG
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTemplatesModalOpen(true)}
                    className="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <LayoutTemplate className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
                  </button>
                </>
              ),
            },
            {
              id: 'mode',
              labelId: 'Mode & Bantuan',
              labelEn: 'Modes & Help',
              content: (
                <>
                  <button
                    type="button"
                    onClick={() => setMathViewTab('workbook')}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      mathViewTab === 'workbook'
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Calculator className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Workbook & Kalkulus' : 'Workbook & Calculus'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMathViewTab('latex')}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      mathViewTab === 'latex'
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Sigma className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Editor LaTeX KaTeX' : 'KaTeX LaTeX Editor'}</span>
                  </button>
                  {onOpenAppHelp && (
                    <button
                      type="button"
                      onClick={onOpenAppHelp}
                      className="px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/80 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>{lang === 'id' ? 'Panduan & Contoh Rumus' : 'Formula Guide'}</span>
                    </button>
                  )}
                </>
              ),
            },
            {
              id: 'export',
              labelId: 'Ekspor & Cetak',
              labelEn: 'Export & Print',
              content: (
                <>
                  <button
                    type="button"
                    onClick={handleExportOdfFormula}
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Ekspor Rumus .odf' : 'Export Formula .odf'}</span>
                  </button>
                  <PrintExportButtons doc={doc} lang={lang} onOpenPrintPreview={onOpenPrintPreview} />
                </>
              ),
            },
          ]}
        />
      </div>

      {/* Header Subtitle */}
      <div>
        <p className="font-mono text-xs text-blue-600 dark:text-blue-400">
          math.vz.gay · {lang === 'id' ? 'Matematika, Fisika, Kimia, Matriks & Kalkulus' : 'Mathematics, Physics, Chemistry, Matrix & Calculus'}
        </p>
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          {lang === 'id' ? 'Lembar Kerja Persamaan Ilmiah & Solver Numerik' : 'Scientific Equations & Numerical Solver Workbook'}
        </h2>
      </div>

      {/* VZ Math Mode Tabs: Workbook vs Dedicated KaTeX LaTeX Formula Editor */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-[#232732] pb-2 no-print">
        <button
          type="button"
          data-testid="math-tab-workbook"
          onClick={() => setMathViewTab('workbook')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            mathViewTab === 'workbook'
              ? 'bg-blue-600 text-white shadow-2xs'
              : 'bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B]'
          }`}
        >
          <Calculator className="w-3.5 h-3.5" />
          <span>{lang === 'id' ? 'Workbook, Grafik & Kalkulus' : 'Workbook, Plotter & Calculus'}</span>
        </button>
        <button
          type="button"
          data-testid="math-tab-latex"
          onClick={() => setMathViewTab('latex')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            mathViewTab === 'latex'
              ? 'bg-blue-600 text-white shadow-2xs'
              : 'bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B]'
          }`}
        >
          <Sigma className="w-3.5 h-3.5" />
          <span>{lang === 'id' ? 'Editor LaTeX (KaTeX)' : 'LaTeX Editor (KaTeX)'}</span>
        </button>
      </div>

      {mathViewTab === 'latex' ? (
        <MathLatexEditor
          lang={lang}
          latex={
            data.latexDraft ??
            '\\int_{0}^{\\infty} e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}'
          }
          displayMode={data.latexDisplayMode ?? 'block'}
          onChangeLatex={(latexDraft) => onChangeMath({ ...data, latexDraft })}
          onChangeDisplayMode={(latexDisplayMode) =>
            onChangeMath({ ...data, latexDisplayMode })
          }
          onAddToWorkbook={(expr, latexFormula) => {
            addBlock({
              label: lang === 'id' ? `Rumus LaTeX ${data.blocks.length + 1}` : `LaTeX Formula ${data.blocks.length + 1}`,
              expression: expr,
              latex: latexFormula,
              domain: 'math',
              note: `LaTeX: ${latexFormula}`,
            });
            setMathViewTab('workbook');
            onNotify?.(
              lang === 'id'
                ? 'Rumus LaTeX ditambahkan ke blok persamaan VZ Math.'
                : 'LaTeX formula added to VZ Math workbook blocks.'
            );
          }}
          documents={documents}
          onNotify={onNotify}
        />
      ) : (
        <>
      {/* Physics, Chemistry & Math Presets */}
      <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Atom className="w-4 h-4 text-blue-600" />
            <span>{lang === 'id' ? 'Pustaka Rumus Cepat (Mendukung Perkalian Implisit 2x, 3(x+1), sin, log, ncr, gcd)' : 'Quick Formula Library (Implicit Multiplication 2x, 3(x+1), sin, log, ncr, gcd)'}</span>
          </div>
          <div className="flex items-center gap-1 text-xs">
            {(['all', 'physics', 'chemistry', 'math'] as const).map((dom) => (
              <button
                key={dom}
                type="button"
                onClick={() => setPresetDomainFilter(dom)}
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                  presetDomainFilter === dom
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                }`}
              >
                {dom === 'all'
                  ? lang === 'id'
                    ? 'Semua'
                    : 'All'
                  : dom === 'physics'
                  ? lang === 'id'
                    ? 'Fisika'
                    : 'Physics'
                  : dom === 'chemistry'
                  ? lang === 'id'
                    ? 'Kimia'
                    : 'Chemistry'
                  : lang === 'id'
                  ? 'Matematika'
                  : 'Math'}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {filteredPresets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() =>
                addBlock({
                  label: p.label,
                  expression: p.expression,
                  domain: p.domain,
                  note: p.note,
                })
              }
              className="text-left p-2.5 rounded-lg border border-slate-200 dark:border-[#232732] hover:border-blue-500/50 bg-[#FAFAFA] dark:bg-[#0B0D11] transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {p.label}
                </span>
                <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400">
                  {p.domain}
                </span>
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">
                {p.expression}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400 truncate">{p.note}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Custom Variables Memory Table */}
      <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <FlaskConical className="w-4 h-4 text-emerald-600" />
            <span>
              {lang === 'id'
                ? 'Variabel Kustom & Konstanta Ilmiah (pi, e, phi, g=9.80665, c, r_gas, na, k_b, h_planck)'
                : 'Custom Variables & Scientific Constants (pi, e, phi, g=9.80665, c, r_gas, na, k_b, h_planck)'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 no-print">
            <input
              type="text"
              placeholder={lang === 'id' ? 'nama (mis. v0)' : 'name (e.g. v0)'}
              value={newVarName}
              onChange={(e) => setNewVarName(e.target.value)}
              className="w-28 px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono text-xs"
            />
            <input
              type="number"
              step="any"
              placeholder="0"
              value={newVarValue}
              onChange={(e) => setNewVarValue(e.target.value)}
              className="w-24 px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono text-xs"
            />
            <button
              type="button"
              onClick={handleAddVariable}
              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium cursor-pointer"
            >
              + {lang === 'id' ? 'Variabel' : 'Var'}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {Object.entries(variables).map(([k, val]) => (
            <div
              key={k}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono text-xs"
            >
              <span className="font-semibold text-blue-600 dark:text-blue-400">{k}</span>
              <span className="text-slate-400">=</span>
              <input
                type="number"
                step="any"
                aria-label={`Variable ${k}`}
                value={val}
                onChange={(e) => setVariableValue(k, Number(e.target.value))}
                className="w-20 bg-transparent text-slate-900 dark:text-white focus:outline-none tabular-nums"
              />
              <button
                type="button"
                onClick={() => removeVariable(k)}
                className="text-slate-400 hover:text-rose-500 cursor-pointer no-print"
                title="Remove variable"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Equation Blocks with Real-Time Inline KaTeX Conversion & Preview */}
      <div className="space-y-2.5">
        {data.blocks.map((block) => {
          const evaluated = evaluateScientificExpr(block.expression, variables, angleUnit);
          const autoLatex = block.latex?.trim() || mathExprToLatex(block.expression);
          const katexPreview = renderLatexToHtml(autoLatex, false);
          return (
            <div
              key={block.id}
              data-testid={`math-block-card-${block.id}`}
              className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-2"
            >
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <input
                  type="text"
                  aria-label="Equation label"
                  value={block.label}
                  onChange={(e) => updateBlock(block.id, { label: e.target.value })}
                  className="sm:w-48 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] text-xs font-semibold text-slate-800 dark:text-slate-200"
                />
                <input
                  type="text"
                  aria-label="Math expression"
                  value={block.expression}
                  onChange={(e) =>
                    updateBlock(block.id, { expression: e.target.value, latex: undefined })
                  }
                  placeholder="2x^2 - 4x + 1, sin(pi/4), ncr(10,3), gcd(48,18)..."
                  className="flex-1 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] font-mono text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
                />
                <div className="sm:w-52 px-3 py-1.5 rounded-lg bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200/70 dark:border-blue-500/20 font-mono text-sm font-bold text-blue-700 dark:text-blue-300 tabular-nums text-right truncate">
                  {evaluated.ok
                    ? `= ${Number(evaluated.value.toPrecision(10))}`
                    : `⚠ ${evaluated.error}`}
                </div>
                <button
                  type="button"
                  aria-label="Remove equation block"
                  onClick={() => removeBlock(block.id)}
                  className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer self-end sm:self-center no-print"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {/* Real-Time Inline KaTeX Preview & LaTeX Conversion Strip */}
              {autoLatex && (
                <div
                  data-testid={`math-block-katex-${block.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-50/80 dark:bg-[#0E1117] border border-slate-200/70 dark:border-[#232732]"
                >
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <span className="text-[10px] font-mono font-semibold uppercase text-indigo-600 dark:text-indigo-400 shrink-0">
                      KaTeX
                    </span>
                    <span
                      className="text-sm text-slate-900 dark:text-slate-100 overflow-x-auto"
                      dangerouslySetInnerHTML={{ __html: katexPreview.html }}
                    />
                    <span className="hidden md:inline text-[11px] font-mono text-slate-400 truncate max-w-[260px]">
                      {autoLatex}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 no-print">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(autoLatex);
                        onNotify?.(
                          lang === 'id'
                            ? 'Sintaks LaTeX berhasil disalin.'
                            : 'LaTeX syntax copied.'
                        );
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-[10px] font-medium text-slate-600 dark:text-slate-300 hover:border-blue-500 cursor-pointer"
                    >
                      <Copy className="w-2.5 h-2.5" />
                      <span>LaTeX</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onChangeMath({ ...data, latexDraft: autoLatex, latexDisplayMode: 'block' });
                        setMathViewTab('latex');
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/30 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 cursor-pointer"
                    >
                      <Sigma className="w-2.5 h-2.5" />
                      <span>{lang === 'id' ? 'Edit KaTeX' : 'Edit in KaTeX'}</span>
                    </button>
                  </div>
                </div>
              )}

              {block.note && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400 pl-1">
                  {block.note}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Function Plotter + Numerical Calculus */}
      <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sigma className="w-4 h-4 text-blue-600" />
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {lang === 'id' ? 'Pembuat Grafik Fungsi f(x) & Kalkulus Numerik' : 'Function Plotter f(x) & Numerical Calculus'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-slate-500">f(x) =</span>
            <input
              type="text"
              aria-label="Plot function f(x)"
              value={data.plotExpression}
              onChange={(e) => onChangeMath({ ...data, plotExpression: e.target.value })}
              className="w-52 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] font-mono text-xs text-slate-900 dark:text-white"
            />
            <span className="font-mono text-xs text-slate-500">x ∈</span>
            <input
              type="number"
              aria-label="xMin"
              value={data.xMin}
              onChange={(e) => onChangeMath({ ...data, xMin: Number(e.target.value) })}
              className="w-16 px-2 py-1 rounded-lg bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] font-mono text-xs"
            />
            <input
              type="number"
              aria-label="xMax"
              value={data.xMax}
              onChange={(e) => onChangeMath({ ...data, xMax: Number(e.target.value) })}
              className="w-16 px-2 py-1 rounded-lg bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] font-mono text-xs"
            />
          </div>
        </div>

        <svg viewBox="0 0 600 220" className="w-full h-56 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#1E232D]">
          <line x1="30" y1="110" x2="570" y2="110" stroke="#94A3B8" strokeDasharray="3 3" strokeWidth="1" />
          <line x1="300" y1="20" x2="300" y2="200" stroke="#94A3B8" strokeDasharray="3 3" strokeWidth="1" />
          {plotPoints && (
            <polyline
              fill="none"
              stroke="#2563EB"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={plotPoints}
            />
          )}
        </svg>

        {/* Numerical Derivative & Definite Integral */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-[#1E232D]">
          <div className="p-3 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {lang === 'id' ? "Turunan f'(x₀) pada x₀ =" : "Derivative f'(x₀) at x₀ ="}
              </span>
              <input
                type="number"
                step="any"
                aria-label="Derivative x0"
                value={calcDiffX}
                onChange={(e) => setCalcDiffX(Number(e.target.value))}
                className="w-20 px-2 py-1 rounded bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-xs"
              />
            </div>
            <div className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400 tabular-nums">
              {diffResult.ok ? `f'(${calcDiffX}) ≈ ${diffResult.value.toFixed(5)}` : 'N/A'}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {lang === 'id' ? 'Integral Tentu ∫ f(x)dx dari' : 'Definite Integral ∫ f(x)dx'}
              </span>
              <input
                type="number"
                step="any"
                aria-label="Integral lower bound a"
                value={calcIntA}
                onChange={(e) => setCalcIntA(Number(e.target.value))}
                className="w-16 px-2 py-1 rounded bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-xs"
              />
              <span>→</span>
              <input
                type="number"
                step="any"
                aria-label="Integral upper bound b"
                value={calcIntB}
                onChange={(e) => setCalcIntB(Number(e.target.value))}
                className="w-16 px-2 py-1 rounded bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-xs"
              />
            </div>
            <div className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {intResult.ok ? `≈ ${intResult.value.toFixed(5)}` : 'N/A'}
            </div>
          </div>
        </div>
      </div>

      {/* NEW: Advanced Mathematical Solvers, Matrix Lab & Quick Statistics */}
      <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-[#1E232D] pb-3">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {lang === 'id'
                ? 'Laboratorium Solver: Persamaan Kuadrat, Akar Numerik, Matriks & Statistik'
                : 'Solver Laboratory: Quadratic Equations, Numerical Roots, Matrices & Statistics'}
            </h3>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                {
                  id: 'quadratic_root',
                  label:
                    lang === 'id'
                      ? '1. Persamaan Kuadrat & Akar f(x)=0'
                      : '1. Quadratic & Root Solver',
                },
                {
                  id: 'matrix',
                  label:
                    lang === 'id'
                      ? '2. Kalkulator Matriks & SPL (Ax=b)'
                      : '2. Matrix & Linear System (Ax=b)',
                },
                {
                  id: 'stats',
                  label:
                    lang === 'id'
                      ? '3. Statistik Deskriptif Deret Data'
                      : '3. Descriptive Statistics',
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveLabTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  activeLabTab === tab.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-[#1C202B] text-slate-700 dark:text-slate-300 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* TAB 1: QUADRATIC & NUMERICAL ROOT SOLVER */}
        {activeLabTab === 'quadratic_root' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Quadratic Solver ax^2 + bx + c = 0 */}
            <div className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {lang === 'id'
                    ? 'Solver Persamaan Kuadrat (a·x² + b·x + c = 0)'
                    : 'Quadratic Equation Solver (a·x² + b·x + c = 0)'}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChangeMath({
                      ...data,
                      plotExpression: `${quadA}*x^2 + (${quadB})*x + (${quadC})`,
                    })
                  }
                  className="px-2.5 py-1 rounded-md bg-blue-600/10 text-blue-600 dark:text-blue-400 text-[11px] font-semibold hover:bg-blue-600/20 cursor-pointer"
                >
                  {lang === 'id' ? 'Plot ke Grafik f(x)' : 'Plot to f(x)'}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-mono text-slate-500 mb-1">a (x²)</label>
                  <input
                    type="number"
                    step="any"
                    aria-label="Quadratic coefficient a"
                    value={quadA}
                    onChange={(e) => setQuadA(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-slate-500 mb-1">b (x)</label>
                  <input
                    type="number"
                    step="any"
                    aria-label="Quadratic coefficient b"
                    value={quadB}
                    onChange={(e) => setQuadB(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-slate-500 mb-1">c (konstanta)</label>
                  <input
                    type="number"
                    step="any"
                    aria-label="Quadratic coefficient c"
                    value={quadC}
                    onChange={(e) => setQuadC(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-xs">
                <div className="p-2.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
                  <div className="text-[10px] text-slate-400">Diskriminan (Δ)</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                    {quadraticSol.discriminant.toFixed(3)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
                  <div className="text-[10px] text-slate-400">Akar x₁</div>
                  <div className="font-bold text-blue-600 dark:text-blue-400 mt-0.5 truncate">
                    {quadraticSol.root1}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
                  <div className="text-[10px] text-slate-400">Akar x₂</div>
                  <div className="font-bold text-indigo-600 dark:text-indigo-400 mt-0.5 truncate">
                    {quadraticSol.root2}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
                  <div className="text-[10px] text-slate-400">Titik Puncak (Vertex)</div>
                  <div className="font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 truncate">
                    ({quadraticSol.vertexX.toFixed(2)}, {quadraticSol.vertexY.toFixed(2)})
                  </div>
                </div>
              </div>
            </div>

            {/* Numerical Root Finder f(x) = 0 (Newton-Raphson) */}
            <div className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {lang === 'id'
                    ? 'Pencari Akar Numerik Newton-Raphson f(x) = 0'
                    : 'Newton-Raphson Numerical Root Finder f(x) = 0'}
                </div>
                <button
                  type="button"
                  onClick={() => onChangeMath({ ...data, plotExpression: rootExpr })}
                  className="px-2.5 py-1 rounded-md bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold hover:bg-emerald-600/20 cursor-pointer"
                >
                  {lang === 'id' ? 'Gunakan di Plot f(x)' : 'Use in Plot f(x)'}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-mono text-slate-500 mb-1">
                    {lang === 'id' ? 'Fungsi f(x) = 0' : 'Function f(x) = 0'}
                  </label>
                  <input
                    type="text"
                    aria-label="Root finder expression"
                    value={rootExpr}
                    onChange={(e) => setRootExpr(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-slate-500 mb-1">
                    {lang === 'id' ? 'Tebakan Awal x₀' : 'Initial Guess x₀'}
                  </label>
                  <input
                    type="number"
                    step="any"
                    aria-label="Root initial guess"
                    value={rootGuess}
                    onChange={(e) => setRootGuess(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-xs"
                  />
                </div>
              </div>
              <div className="p-3 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-xs flex flex-wrap items-center justify-between gap-2">
                {numericalRootSol.ok ? (
                  <>
                    <div>
                      <span className="text-slate-500">
                        {lang === 'id' ? 'Akar Konvergen:' : 'Converged Root:'}{' '}
                      </span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        x ≈ {numericalRootSol.root}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      f(x) = {numericalRootSol.fAtRoot.toExponential(2)} · {numericalRootSol.iterations}{' '}
                      {lang === 'id' ? 'iterasi' : 'iterations'}
                    </div>
                  </>
                ) : (
                  <div className="text-rose-600 dark:text-rose-400">⚠ {numericalRootSol.error}</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: MATRIX CALCULATOR (2x2 & 3x3) & LINEAR SYSTEM Ax = b */}
        {activeLabTab === 'matrix' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-xs text-slate-600 dark:text-slate-300">
                {lang === 'id'
                  ? 'Hitung Determinan det(A), Trace, Transpose, Invers A⁻¹, Perkalian A×B, dan Solusi Sistem Persamaan Linear A·x = b.'
                  : 'Compute Determinant det(A), Trace, Transpose, Inverse A⁻¹, Product A×B, and Linear System Solution A·x = b.'}
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#232732] overflow-hidden text-xs font-mono">
                <button
                  type="button"
                  onClick={() => setMatrixSize(2)}
                  className={`px-3 py-1 cursor-pointer ${
                    matrixSize === 2
                      ? 'bg-indigo-600 text-white font-bold'
                      : 'bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  2×2
                </button>
                <button
                  type="button"
                  onClick={() => setMatrixSize(3)}
                  className={`px-3 py-1 cursor-pointer ${
                    matrixSize === 3
                      ? 'bg-indigo-600 text-white font-bold'
                      : 'bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  3×3
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Matrix A */}
              <div className="p-3.5 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-2">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Matriks A ({matrixSize}×{matrixSize})
                </div>
                <div
                  className={`grid gap-1.5 ${matrixSize === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}
                >
                  {Array.from({ length: matrixSize }).map((_, r) =>
                    Array.from({ length: matrixSize }).map((__, c) => (
                      <input
                        key={`A-${r}-${c}`}
                        type="number"
                        step="any"
                        aria-label={`A[${r + 1},${c + 1}]`}
                        value={matrixA[r]?.[c] ?? 0}
                        onChange={(e) => {
                          const next = matrixA.map((row) => [...row]);
                          next[r][c] = Number(e.target.value);
                          setMatrixA(next);
                        }}
                        className="px-2 py-1.5 rounded bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-xs text-center"
                      />
                    ))
                  )}
                </div>
              </div>

              {/* Matrix B */}
              <div className="p-3.5 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-2">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Matriks B ({matrixSize}×{matrixSize})
                </div>
                <div
                  className={`grid gap-1.5 ${matrixSize === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}
                >
                  {Array.from({ length: matrixSize }).map((_, r) =>
                    Array.from({ length: matrixSize }).map((__, c) => (
                      <input
                        key={`B-${r}-${c}`}
                        type="number"
                        step="any"
                        aria-label={`B[${r + 1},${c + 1}]`}
                        value={matrixB[r]?.[c] ?? 0}
                        onChange={(e) => {
                          const next = matrixB.map((row) => [...row]);
                          next[r][c] = Number(e.target.value);
                          setMatrixB(next);
                        }}
                        className="px-2 py-1.5 rounded bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-xs text-center"
                      />
                    ))
                  )}
                </div>
              </div>

              {/* Vector b for Ax = b */}
              <div className="p-3.5 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-2">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Vektor Konstanta b (SPL A·x = b)
                </div>
                <div className="space-y-1.5">
                  {Array.from({ length: matrixSize }).map((_, r) => (
                    <div key={`vec-${r}`} className="flex items-center gap-2">
                      <span className="font-mono text-xs text-slate-400">b_{r + 1} =</span>
                      <input
                        type="number"
                        step="any"
                        aria-label={`b[${r + 1}]`}
                        value={vectorB[r] ?? 0}
                        onChange={(e) => {
                          const next = [...vectorB];
                          next[r] = Number(e.target.value);
                          setVectorB(next);
                        }}
                        className="flex-1 px-2 py-1.5 rounded bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Matrix Computation Output Cards */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 font-mono text-xs">
              <div className="p-3 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-1">
                <div className="text-[10px] text-slate-400">Determinan & Trace(A)</div>
                <div className="font-bold text-slate-900 dark:text-white">
                  det(A) = {matrixResult.determinant.toFixed(4)}
                </div>
                <div className="text-slate-500">tr(A) = {matrixResult.trace.toFixed(4)}</div>
              </div>

              <div className="p-3 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-1">
                <div className="text-[10px] text-slate-400">Solusi SPL (A·x = b)</div>
                {matrixResult.systemSolutionX ? (
                  <div className="space-y-0.5 font-bold text-emerald-600 dark:text-emerald-400">
                    {matrixResult.systemSolutionX.map((val, idx) => (
                      <div key={idx}>
                        x_{idx + 1} = {val.toFixed(4)}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-rose-500">Matriks Singular (det = 0)</div>
                )}
              </div>

              <div className="p-3 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-1">
                <div className="text-[10px] text-slate-400">Invers Matriks A⁻¹</div>
                {matrixResult.inverse ? (
                  <div className="space-y-0.5 text-[11px] text-blue-600 dark:text-blue-400">
                    {matrixResult.inverse.map((row, rIdx) => (
                      <div key={rIdx}>[{row.map((v) => v.toFixed(2)).join(', ')}]</div>
                    ))}
                  </div>
                ) : (
                  <div className="text-rose-500">Tidak memiliki invers</div>
                )}
              </div>

              <div className="p-3 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-1">
                <div className="text-[10px] text-slate-400">Perkalian A × B</div>
                {matrixResult.productAB && (
                  <div className="space-y-0.5 text-[11px] text-indigo-600 dark:text-indigo-400">
                    {matrixResult.productAB.map((row, rIdx) => (
                      <div key={rIdx}>[{row.map((v) => v.toFixed(2)).join(', ')}]</div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: QUICK DESCRIPTIVE STATISTICS */}
        {activeLabTab === 'stats' && (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {lang === 'id'
                  ? 'Masukkan Deret Angka (dipisahkan koma atau spasi):'
                  : 'Enter Number Series (comma or space separated):'}
              </label>
              <input
                type="text"
                aria-label="Statistical dataset input"
                value={statsInput}
                onChange={(e) => setStatsInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono text-xs"
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 font-mono text-xs">
              {[
                { label: 'N (Jumlah Data)', value: String(quickStatsResult.count) },
                { label: 'Sum (Σx)', value: quickStatsResult.sum.toFixed(3) },
                { label: 'Mean (x̄)', value: quickStatsResult.mean.toFixed(3) },
                { label: 'Median (Q2)', value: quickStatsResult.median.toFixed(3) },
                { label: 'StDev (s)', value: quickStatsResult.stdev.toFixed(3) },
                { label: 'Varians (s²)', value: quickStatsResult.variance.toFixed(3) },
                { label: 'Min', value: quickStatsResult.min.toFixed(3) },
                { label: 'Max', value: quickStatsResult.max.toFixed(3) },
                { label: 'Kuartil Q1', value: quickStatsResult.q1.toFixed(3) },
                { label: 'Kuartil Q3', value: quickStatsResult.q3.toFixed(3) },
                { label: 'IQR (Q3 - Q1)', value: quickStatsResult.iqr.toFixed(3) },
                { label: 'Skewness', value: quickStatsResult.skewness.toFixed(3) },
              ].map((item) => (
                <div
                  key={item.label}
                  className="p-2.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                >
                  <div className="text-[10px] text-slate-400">{item.label}</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                    {item.value}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
        </>
      )}

      {/* Rich Notes & Derivation Narrative (VZ Math) */}
      <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
        <UniversalRichTextField
          lang={lang}
          label={lang === 'id' ? 'Catatan Pembuktian & Penjelasan Rumus' : 'Derivation Notes & Explanations'}
          value={data.notes || ''}
          onChange={(nextVal) => onChangeMath({ ...data, notes: nextVal })}
          rows={4}
          showFormatBar="collapsible"
          enablePreviewToggle
          placeholder={
            lang === 'id'
              ? 'Tulis penjelasan langkah pembuktian, definisi variabel, atau catatan kuliah dengan format lengkap...'
              : 'Write derivation steps, variable definitions, or rich study notes...'
          }
        />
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
// 13. VZ EKONOMETRICS — Multi-X OLS, Log-Linear, ARIMA/MA, Classical Assumption
//     Tests (Jarque-Bera, Breusch-Pagan, VIF, Durbin-Watson) & Residual Plot
// ============================================================================
interface EkonometricsEditorProps {
  doc: DeskDocument;
  lang: Language;
  onChangeEkonometrics: (next: EkonometricsData) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
  onOpenAppHelp?: () => void;
}

const EKON_PRESETS: {
  id: string;
  title: { id: string; en: string };
  xLabel: string;
  x2Label: string;
  x3Label: string;
  yLabel: string;
  modelType: EkonometricsModelType;
  rows: EkonometricsRow[];
}[] = [
  {
    id: 'ad_revenue',
    title: { id: 'Belanja Iklan, Harga & Promosi vs Pendapatan (Multi-X)', en: 'Ad Spend, Price & Promo vs Revenue (Multi-X)' },
    xLabel: 'Iklan X₁ (Juta Rp)',
    x2Label: 'Indeks Harga X₂',
    x3Label: 'Tenaga Sales X₃',
    yLabel: 'Pendapatan Y (Juta Rp)',
    modelType: 'multiple_ols',
    rows: [
      { id: 'r1', label: '2026-Q1', x: 12, x2: 100, x3: 8, y: 48 },
      { id: 'r2', label: '2026-Q2', x: 18, x2: 98, x3: 10, y: 64 },
      { id: 'r3', label: '2026-Q3', x: 24, x2: 97, x3: 12, y: 82 },
      { id: 'r4', label: '2026-Q4', x: 31, x2: 95, x3: 15, y: 105 },
      { id: 'r5', label: '2027-Q1', x: 38, x2: 94, x3: 17, y: 128 },
      { id: 'r6', label: '2027-Q2', x: 45, x2: 92, x3: 20, y: 154 },
    ],
  },
  {
    id: 'macro_inflation',
    title: { id: 'Suku Bunga, Kurs & M2 vs Inflasi (Makro)', en: 'Interest Rate, FX & M2 vs Inflation (Macro)' },
    xLabel: 'Suku Bunga X₁ (%)',
    x2Label: 'Depresiasi Kurs X₂ (%)',
    x3Label: 'Pertumbuhan M2 X₃ (%)',
    yLabel: 'Inflasi Y (%)',
    modelType: 'multiple_ols',
    rows: [
      { id: 'm1', label: '2021', x: 3.5, x2: 1.2, x3: 11.4, y: 4.8 },
      { id: 'm2', label: '2022', x: 4.25, x2: 2.5, x3: 9.8, y: 4.1 },
      { id: 'm3', label: '2023', x: 5.75, x2: 1.8, x3: 7.2, y: 3.1 },
      { id: 'm4', label: '2024', x: 6.0, x2: 1.5, x3: 6.8, y: 2.75 },
      { id: 'm5', label: '2025', x: 5.5, x2: 1.9, x3: 8.1, y: 3.2 },
      { id: 'm6', label: '2026', x: 5.0, x2: 2.2, x3: 8.9, y: 3.5 },
    ],
  },
  {
    id: 'arima_demand',
    title: { id: 'Peramalan Permintaan Bulanan (ARIMA & Moving Average)', en: 'Monthly Demand Forecast (ARIMA & Moving Average)' },
    xLabel: 'Indeks Bulan (t)',
    x2Label: 'Indeks Musiman X₂',
    x3Label: 'Diskon X₃ (%)',
    yLabel: 'Permintaan Unit (Y)',
    modelType: 'arima_ma',
    rows: [
      { id: 'a1', label: 'Jan', x: 1, x2: 1.0, x3: 5, y: 210 },
      { id: 'a2', label: 'Feb', x: 2, x2: 1.05, x3: 5, y: 228 },
      { id: 'a3', label: 'Mar', x: 3, x2: 1.1, x3: 10, y: 254 },
      { id: 'a4', label: 'Apr', x: 4, x2: 1.08, x3: 8, y: 249 },
      { id: 'a5', label: 'Mei', x: 5, x2: 1.15, x3: 12, y: 281 },
      { id: 'a6', label: 'Jun', x: 6, x2: 1.2, x3: 15, y: 312 },
      { id: 'a7', label: 'Jul', x: 7, x2: 1.18, x3: 10, y: 326 },
    ],
  },
];

export function EkonometricsEditor({
  doc,
  lang,
  onChangeEkonometrics,
  onOpenPrintPreview,
  onOpenAppHelp,
}: EkonometricsEditorProps) {
  const data: EkonometricsData = doc.ekonometricsData ?? {
    xLabel: 'Belanja Iklan X₁ (Juta Rp)',
    x2Label: 'Indeks Harga X₂',
    x3Label: 'Tenaga Sales X₃',
    yLabel: 'Pendapatan Y (Juta Rp)',
    notes: 'Estimasi OLS, Regresi Berganda Multi-X, ARIMA/Moving Average & Uji Asumsi Klasik.',
    modelType: 'ols',
    forecastSteps: 3,
    maWindow: 3,
    rows: EKON_PRESETS[0].rows,
  };

  const modelType: EkonometricsModelType = data.modelType ?? 'ols';
  const forecastSteps = data.forecastSteps ?? 3;
  const maWindow = data.maWindow ?? 3;
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [useX2, setUseX2] = useState(true);
  const [useX3, setUseX3] = useState(false);
  const [activeVisualTab, setActiveVisualTab] = useState<'regression' | 'residuals' | 'arima'>('regression');

  const activePredictors = useMemo<('x' | 'x2' | 'x3')[]>(() => {
    if (modelType !== 'multiple_ols') return ['x'];
    const list: ('x' | 'x2' | 'x3')[] = ['x'];
    if (useX2) list.push('x2');
    if (useX3) list.push('x3');
    return list;
  }, [modelType, useX2, useX3]);

  const effectiveRows = useMemo(() => {
    if (modelType === 'log_linear') {
      return data.rows.map((r) => ({
        ...r,
        x: Math.log(Math.max(1e-6, r.x)),
        y: Math.log(Math.max(1e-6, r.y)),
      }));
    }
    return data.rows;
  }, [data.rows, modelType]);

  const xStats = useMemo(() => computeSummaryStats(effectiveRows.map((r) => r.x)), [effectiveRows]);
  const yStats = useMemo(() => computeSummaryStats(effectiveRows.map((r) => r.y)), [effectiveRows]);
  const ols = useMemo(
    () => computeOlsRegression(effectiveRows),
    [effectiveRows]
  );

  const multiOls = useMemo(
    () =>
      computeMultipleOlsRegression(effectiveRows, activePredictors, {
        x: data.xLabel,
        x2: data.x2Label || 'Variabel X₂',
        x3: data.x3Label || 'Variabel X₃',
      }),
    [effectiveRows, activePredictors, data.xLabel, data.x2Label, data.x3Label]
  );

  const classicalTests = useMemo(
    () =>
      computeClassicalAssumptionTests(
        effectiveRows,
        multiOls.residuals,
        activePredictors,
        {
          x: data.xLabel,
          x2: data.x2Label || 'Variabel X₂',
          x3: data.x3Label || 'Variabel X₃',
        }
      ),
    [effectiveRows, multiOls.residuals, activePredictors, data.xLabel, data.x2Label, data.x3Label]
  );

  const arimaMa = useMemo(
    () => computeTimeSeriesArimaMa(data.rows, maWindow, forecastSteps),
    [data.rows, maWindow, forecastSteps]
  );

  const forecasts = useMemo(
    () => computeOlsForecast(ols, forecastSteps),
    [ols, forecastSteps]
  );

  const updateRow = (id: string, patch: Partial<EkonometricsRow>) => {
    onChangeEkonometrics({
      ...data,
      rows: data.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const addRow = () => {
    const last = data.rows[data.rows.length - 1];
    const nextRow: EkonometricsRow = {
      id: `r_${Date.now().toString(36)}`,
      label: `Obs-${data.rows.length + 1}`,
      x: last ? Number((last.x + 5).toFixed(2)) : 10,
      x2: last?.x2 !== undefined ? Number((last.x2 + 1).toFixed(2)) : 100,
      x3: last?.x3 !== undefined ? Number((last.x3 + 2).toFixed(2)) : 10,
      y: last ? Number((last.y + 12).toFixed(2)) : 40,
    };
    onChangeEkonometrics({ ...data, rows: [...data.rows, nextRow] });
  };

  const removeRow = (id: string) => {
    if (data.rows.length <= 2) return;
    onChangeEkonometrics({ ...data, rows: data.rows.filter((r) => r.id !== id) });
  };

  const handleExportEkonOds = () => {
    const rows2d: string[][] = [
      [
        'Period',
        data.xLabel,
        data.x2Label || 'X2',
        data.x3Label || 'X3',
        data.yLabel,
        'Fitted Y_hat',
        'Residual u_hat',
      ],
      ...data.rows.map((r, idx) => [
        r.label,
        String(r.x),
        String(r.x2 ?? 0),
        String(r.x3 ?? 0),
        String(r.y),
        (multiOls.fittedValues[idx] ?? 0).toFixed(4),
        (multiOls.residuals[idx] ?? 0).toFixed(4),
      ]),
    ];
    const xml = sheetToOdsXml(doc.title, rows2d);
    downloadTextFile(
      slugifyFilename(`${doc.title}-ekonometrics`, 'ods'),
      xml,
      'application/vnd.oasis.opendocument.spreadsheet;charset=utf-8'
    );
  };

  const allPlotX = [...effectiveRows.map((r) => r.x), ...forecasts.map((f) => f.xProjected)];
  const allPlotY = [...effectiveRows.map((r) => r.y), ...forecasts.map((f) => f.yForecast)];
  const minX = Math.min(...allPlotX, 0);
  const maxX = Math.max(...allPlotX, 1);
  const minY = Math.min(...allPlotY, 0);
  const maxY = Math.max(...allPlotY, 1);
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const toSvgX = (x: number) => 35 + ((x - minX) / spanX) * 410;
  const toSvgY = (y: number) => 200 - ((y - minY) / spanY) * 165;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Grouped Tabbed Ribbon (VZ Ekonometrics) */}
      <div className="-mx-4 sm:-mx-6 -mt-6">
        <EditorRibbon
          lang={lang}
          testIdPrefix="ekon-ribbon"
          defaultTabId="home"
          rightSlot={
            <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
              ekon.vz.gay · {data.rows.length} obs
            </span>
          }
          tabs={[
            {
              id: 'home',
              labelId: 'Beranda & Data',
              labelEn: 'Home & Data',
              content: (
                <>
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
                    onClick={() => setTemplatesModalOpen(true)}
                    className="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <LayoutTemplate className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
                  </button>
                </>
              ),
            },
            {
              id: 'model',
              labelId: 'Model & Diagnostik',
              labelEn: 'Model & Diagnostics',
              content: (
                <>
                  <select
                    aria-label="Econometric model type"
                    value={modelType}
                    onChange={(e) =>
                      onChangeEkonometrics({
                        ...data,
                        modelType: e.target.value as EkonometricsModelType,
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-semibold"
                  >
                    <option value="ols">OLS Linear Sederhana (Y = β₀ + β₁X₁)</option>
                    <option value="multiple_ols">Regresi Berganda Multi-X (Y = β₀ + β₁X₁ + β₂X₂ + β₃X₃)</option>
                    <option value="log_linear">Log-Linear Elastisitas (ln Y = β₀ + β₁ ln X₁)</option>
                    <option value="arima_ma">Deret Waktu ARIMA(1,1,0) & Moving Average (SMA/EMA)</option>
                    <option value="timeseries_acf">Autokorelasi Deret Waktu (ACF & Durbin-Watson)</option>
                  </select>
                  {onOpenAppHelp && (
                    <button
                      type="button"
                      onClick={onOpenAppHelp}
                      className="px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/80 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>{lang === 'id' ? 'Panduan Ekonometrika' : 'Econometrics Guide'}</span>
                    </button>
                  )}
                </>
              ),
            },
            {
              id: 'export',
              labelId: 'Ekspor & Cetak',
              labelEn: 'Export & Print',
              content: (
                <>
                  <button
                    type="button"
                    onClick={handleExportEkonOds}
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Ekspor Dataset .ods' : 'Export Dataset .ods'}</span>
                  </button>
                  <PrintExportButtons doc={doc} lang={lang} onOpenPrintPreview={onOpenPrintPreview} />
                </>
              ),
            },
          ]}
        />
      </div>

      {/* Header */}
      <div>
        <p className="font-mono text-xs text-blue-600 dark:text-blue-400">
          ekon.vz.gay · {lang === 'id' ? 'Regresi Berganda Multi-X, ARIMA/MA & Uji Asumsi Klasik' : 'Multi-X OLS, ARIMA/MA & Classical Assumption Tests'}
        </p>
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          {lang === 'id' ? 'Laboratorium Ekonometrika & Diagnostik Statistik' : 'Econometric Modeling & Statistical Diagnostics Lab'}
        </h2>
      </div>

      {/* Presets & Multi-X Variable Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">
            {lang === 'id' ? 'Dataset Contoh:' : 'Sample Datasets:'}
          </span>
          {EKON_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() =>
                onChangeEkonometrics({
                  ...data,
                  xLabel: p.xLabel,
                  x2Label: p.x2Label,
                  x3Label: p.x3Label,
                  yLabel: p.yLabel,
                  modelType: p.modelType,
                  rows: p.rows,
                })
              }
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              {p.title[lang]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-xs">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={useX2}
              onChange={(e) => setUseX2(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {lang === 'id' ? 'Sertakan X₂' : 'Include X₂'}
            </span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={useX3}
              onChange={(e) => setUseX3(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {lang === 'id' ? 'Sertakan X₃' : 'Include X₃'}
            </span>
          </label>
        </div>
      </div>

      {/* Top KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            label: 'R² / Adjusted R²',
            value: `${multiOls.r2.toFixed(4)} / ${multiOls.adjR2.toFixed(4)}`,
          },
          {
            label: 'F-Statistik Simultan',
            value: multiOls.fStat.toFixed(3),
          },
          {
            label: 'Std. Error (σ̂)',
            value: multiOls.stdErr.toFixed(4),
          },
          {
            label: 'Durbin-Watson (DW)',
            value: classicalTests.durbinWatson.dwStat.toFixed(3),
          },
          {
            label: 'Jarque-Bera (Normalitas)',
            value: `${classicalTests.jarqueBera.jbStat.toFixed(2)} (${classicalTests.jarqueBera.isNormal ? 'Normal' : 'Non-Normal'})`,
          },
          {
            label: 'Breusch-Pagan (Hetero)',
            value: `${classicalTests.breuschPagan.lmStat.toFixed(2)} (${classicalTests.breuschPagan.isHomoskedastic ? 'Homoskedastis' : 'Hetero'})`,
          },
        ].map((card) => (
          <div
            key={card.label}
            className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
          >
            <div className="text-[11px] text-slate-500">{card.label}</div>
            <div className="mt-1 font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums truncate">
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Dataset Table + Visual Diagnostic Plots */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Editable Multi-X Dataset Table */}
        <div className="lg:col-span-6 p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3 overflow-x-auto">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <input
              type="text"
              aria-label="X1 variable label"
              value={data.xLabel}
              onChange={(e) => onChangeEkonometrics({ ...data, xLabel: e.target.value })}
              className="px-2 py-1 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] text-[11px] font-semibold"
              placeholder="Label X₁"
            />
            <input
              type="text"
              aria-label="X2 variable label"
              value={data.x2Label || 'Indeks Harga X₂'}
              onChange={(e) => onChangeEkonometrics({ ...data, x2Label: e.target.value })}
              className="px-2 py-1 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] text-[11px] font-semibold"
              placeholder="Label X₂"
            />
            <input
              type="text"
              aria-label="X3 variable label"
              value={data.x3Label || 'Variabel X₃'}
              onChange={(e) => onChangeEkonometrics({ ...data, x3Label: e.target.value })}
              className="px-2 py-1 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] text-[11px] font-semibold"
              placeholder="Label X₃"
            />
            <input
              type="text"
              aria-label="Y variable label"
              value={data.yLabel}
              onChange={(e) => onChangeEkonometrics({ ...data, yLabel: e.target.value })}
              className="px-2 py-1 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] text-[11px] font-semibold"
              placeholder="Label Y"
            />
          </div>

          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#232732] text-slate-500 font-mono text-[10px]">
                <th className="py-1.5 text-left">Obs</th>
                <th className="py-1.5 text-right">X₁</th>
                {useX2 && <th className="py-1.5 text-right">X₂</th>}
                {useX3 && <th className="py-1.5 text-right">X₃</th>}
                <th className="py-1.5 text-right">Y</th>
                <th className="py-1.5 text-right">Ŷ</th>
                <th className="py-1.5 text-right">û</th>
                <th className="py-1.5 w-6 no-print" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D] font-mono">
              {data.rows.map((row, idx) => (
                <tr key={row.id}>
                  <td className="py-1 pr-1">
                    <input
                      type="text"
                      aria-label="Observation period"
                      value={row.label}
                      onChange={(e) => updateRow(row.id, { label: e.target.value })}
                      className="w-20 px-1.5 py-1 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] text-[11px]"
                    />
                  </td>
                  <td className="py-1 px-1">
                    <input
                      type="number"
                      step="any"
                      aria-label="X1 observation"
                      value={row.x}
                      onChange={(e) => updateRow(row.id, { x: Number(e.target.value) })}
                      className="w-16 px-1.5 py-1 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] text-[11px] text-right"
                    />
                  </td>
                  {useX2 && (
                    <td className="py-1 px-1">
                      <input
                        type="number"
                        step="any"
                        aria-label="X2 observation"
                        value={row.x2 ?? 0}
                        onChange={(e) => updateRow(row.id, { x2: Number(e.target.value) })}
                        className="w-16 px-1.5 py-1 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] text-[11px] text-right"
                      />
                    </td>
                  )}
                  {useX3 && (
                    <td className="py-1 px-1">
                      <input
                        type="number"
                        step="any"
                        aria-label="X3 observation"
                        value={row.x3 ?? 0}
                        onChange={(e) => updateRow(row.id, { x3: Number(e.target.value) })}
                        className="w-16 px-1.5 py-1 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] text-[11px] text-right"
                      />
                    </td>
                  )}
                  <td className="py-1 px-1">
                    <input
                      type="number"
                      step="any"
                      aria-label="Y observation"
                      value={row.y}
                      onChange={(e) => updateRow(row.id, { y: Number(e.target.value) })}
                      className="w-16 px-1.5 py-1 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] text-[11px] text-right"
                    />
                  </td>
                  <td className="py-1 px-1 text-right text-[11px] text-blue-600 dark:text-blue-400 tabular-nums">
                    {(multiOls.fittedValues[idx] ?? 0).toFixed(2)}
                  </td>
                  <td className="py-1 px-1 text-right text-[11px] text-amber-600 dark:text-amber-400 tabular-nums">
                    {(multiOls.residuals[idx] ?? 0).toFixed(2)}
                  </td>
                  <td className="py-1 text-right no-print">
                    <button
                      type="button"
                      onClick={() => removeRow(row.id)}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="pt-2 border-t border-slate-100 dark:border-[#1E232D] grid grid-cols-2 gap-2 text-[11px] font-mono text-slate-500">
            <div>
              X₁: μ={xStats.mean.toFixed(2)} · σ={xStats.stdDev.toFixed(2)}
            </div>
            <div>
              Y: μ={yStats.mean.toFixed(2)} · σ={yStats.stdDev.toFixed(2)}
            </div>
          </div>
        </div>

        {/* Visual Diagnostic Plots (Regression, Residual Plot, ARIMA/MA) */}
        <div className="lg:col-span-6 p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'regression', label: lang === 'id' ? '1. Plot Regresi & Proyeksi' : '1. Regression & Forecast' },
                  { id: 'residuals', label: lang === 'id' ? '2. Plot Residual (û vs Ŷ)' : '2. Residual Plot (û vs Ŷ)' },
                  { id: 'arima', label: lang === 'id' ? '3. ARIMA & Moving Average' : '3. ARIMA & Moving Average' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveVisualTab(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    activeVisualTab === tab.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-[#1C202B] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 text-xs no-print">
              <span className="text-slate-500">{lang === 'id' ? 'Proyeksi:' : 'Forecast:'}</span>
              <input
                type="number"
                min={1}
                max={8}
                value={forecastSteps}
                onChange={(e) =>
                  onChangeEkonometrics({
                    ...data,
                    forecastSteps: Math.max(1, Math.min(8, Number(e.target.value))),
                  })
                }
                className="w-12 px-1.5 py-0.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono text-xs"
              />
            </div>
          </div>

          {activeVisualTab === 'regression' && (
            <>
              <svg viewBox="0 0 480 230" className="w-full h-56 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#1E232D]">
                <line
                  x1={toSvgX(minX)}
                  y1={toSvgY(ols.intercept + ols.slope * minX)}
                  x2={toSvgX(maxX)}
                  y2={toSvgY(ols.intercept + ols.slope * maxX)}
                  stroke="#93C5FD"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                />
                {effectiveRows.map((r) => (
                  <circle key={r.id} cx={toSvgX(r.x)} cy={toSvgY(r.y)} r="4.5" fill="#2563EB" />
                ))}
                {forecasts.map((f) => (
                  <circle
                    key={f.step}
                    cx={toSvgX(f.xProjected)}
                    cy={toSvgY(f.yForecast)}
                    r="4.5"
                    fill="#10B981"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                ))}
              </svg>
              <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                {forecasts.map((f) => (
                  <span
                    key={f.step}
                    className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20"
                  >
                    T+{f.step}: X={f.xProjected.toFixed(1)} → Ŷ={f.yForecast.toFixed(2)}
                  </span>
                ))}
              </div>
            </>
          )}

          {activeVisualTab === 'residuals' && (
            <>
              <svg viewBox="0 0 480 230" className="w-full h-56 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#1E232D]">
                {/* Zero residual reference line */}
                <line x1="35" y1="115" x2="445" y2="115" stroke="#94A3B8" strokeDasharray="4 4" strokeWidth="1.5" />
                {(() => {
                  const maxAbsU = Math.max(1e-4, ...multiOls.residuals.map((u) => Math.abs(u)));
                  const fitMin = Math.min(...multiOls.fittedValues, 0);
                  const fitMax = Math.max(...multiOls.fittedValues, 1);
                  const fitSpan = fitMax - fitMin || 1;
                  return multiOls.residuals.map((u, idx) => {
                    const cx = 40 + (((multiOls.fittedValues[idx] ?? 0) - fitMin) / fitSpan) * 395;
                    const cy = 115 - (u / maxAbsU) * 80;
                    return (
                      <g key={idx}>
                        <line x1={cx} y1={115} x2={cx} y2={cy} stroke="#F59E0B" strokeWidth="1.5" />
                        <circle cx={cx} cy={cy} r="4.5" fill="#D97706" />
                      </g>
                    );
                  });
                })()}
              </svg>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {lang === 'id'
                  ? 'Plot Residual (ûᵢ terhadap Ŷᵢ): Sebaran acak di sekitar garis nol menunjukkan asumsi homoskedastisitas terpenuhi.'
                  : 'Residual Plot (ûᵢ vs Ŷᵢ): Random scatter around the zero line indicates homoskedasticity.'}
              </div>
            </>
          )}

          {activeVisualTab === 'arima' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <div className="font-semibold text-slate-700 dark:text-slate-300">
                  ARIMA(1,1,0) (φ₁ = {arimaMa.ar1Phi.toFixed(3)}, drift = {arimaMa.drift.toFixed(2)}) & SMA/EMA (Window = {maWindow})
                </div>
                <input
                  type="number"
                  min={2}
                  max={6}
                  aria-label="Moving average window"
                  value={maWindow}
                  onChange={(e) =>
                    onChangeEkonometrics({
                      ...data,
                      maWindow: Math.max(2, Math.min(6, Number(e.target.value))),
                    })
                  }
                  className="w-14 px-2 py-0.5 rounded border border-slate-200 dark:border-[#232732] font-mono text-xs"
                />
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                <div className="p-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]">
                  <div className="text-[10px] text-slate-400">MAE</div>
                  <div className="font-bold text-slate-900 dark:text-white">{arimaMa.mae.toFixed(3)}</div>
                </div>
                <div className="p-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]">
                  <div className="text-[10px] text-slate-400">RMSE</div>
                  <div className="font-bold text-blue-600 dark:text-blue-400">{arimaMa.rmse.toFixed(3)}</div>
                </div>
                <div className="p-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]">
                  <div className="text-[10px] text-slate-400">MAPE (%)</div>
                  <div className="font-bold text-emerald-600 dark:text-emerald-400">{arimaMa.mape.toFixed(2)}%</div>
                </div>
              </div>
              <div className="space-y-1 font-mono text-xs">
                <div className="text-[10px] font-sans font-semibold text-slate-400 uppercase">
                  {lang === 'id' ? 'Tabel Peramalan Multi-Langkah (SMA vs EMA vs ARIMA)' : 'Multi-Step Forecast (SMA vs EMA vs ARIMA)'}
                </div>
                {arimaMa.forecasts.map((f) => (
                  <div
                    key={f.step}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                  >
                    <span className="font-bold text-slate-700 dark:text-slate-200">{f.label}</span>
                    <span className="text-slate-500">SMA: {f.sma.toFixed(2)}</span>
                    <span className="text-blue-600 dark:text-blue-400">EMA: {f.ema.toFixed(2)}</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      ARIMA: {f.arima.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Multi-X Coefficients & Classical Assumption Tests Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Regression Coefficients Table */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3">
          <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center justify-between">
            <span>
              {lang === 'id'
                ? 'Tabel Estimasi Koefisien Regresi (OLS / Berganda Multi-X)'
                : 'Regression Coefficients Estimation Table (OLS / Multi-X)'}
            </span>
            <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
              N = {multiOls.n} · k = {multiOls.k}
            </span>
          </div>
          <table className="w-full text-xs border-collapse font-mono">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#232732] text-slate-500 text-[10px]">
                <th className="py-1.5 text-left">Variabel</th>
                <th className="py-1.5 text-right">Koefisien (β)</th>
                <th className="py-1.5 text-right">Std. Error</th>
                <th className="py-1.5 text-right">t-Stat</th>
                <th className="py-1.5 text-right">p-Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D]">
              {multiOls.coefficients.map((c) => (
                <tr key={c.name}>
                  <td className="py-2 font-sans font-semibold text-slate-800 dark:text-slate-200">
                    {c.name}
                  </td>
                  <td className="py-2 text-right font-bold text-slate-900 dark:text-white">
                    {c.beta.toFixed(4)}
                  </td>
                  <td className="py-2 text-right text-slate-500">{c.stdErr.toFixed(4)}</td>
                  <td className="py-2 text-right text-blue-600 dark:text-blue-400">
                    {c.tStat.toFixed(3)}
                  </td>
                  <td className="py-2 text-right">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        c.pValue < 0.05
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      {c.pValue.toFixed(4)} {c.pValue < 0.05 ? '*' : ''}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Classical Assumption Tests Summary (Normality, Heteroskedasticity, VIF, Autocorrelation) */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3">
          <div className="text-xs font-bold text-slate-900 dark:text-white">
            {lang === 'id'
              ? 'Ringkasan Uji Asumsi Klasik (Normalitas, Heteroskedastisitas, VIF & Autokorelasi)'
              : 'Classical Assumption Diagnostics (Normality, Heteroskedasticity, VIF & Autocorrelation)'}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  1. Normalitas (Jarque-Bera)
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    classicalTests.jarqueBera.isNormal
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {classicalTests.jarqueBera.isNormal ? 'Lolos (Normal)' : 'Indikasi Non-Normal'}
                </span>
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                JB = {classicalTests.jarqueBera.jbStat.toFixed(3)} · p ={' '}
                {classicalTests.jarqueBera.pValue.toFixed(3)}
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                Skew = {classicalTests.jarqueBera.skewness.toFixed(2)} · Kurt ={' '}
                {classicalTests.jarqueBera.kurtosis.toFixed(2)}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  2. Heteroskedastisitas (B-P)
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    classicalTests.breuschPagan.isHomoskedastic
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {classicalTests.breuschPagan.isHomoskedastic ? 'Homoskedastis' : 'Heteroskedastis'}
                </span>
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                LM = {classicalTests.breuschPagan.lmStat.toFixed(3)} · p ={' '}
                {classicalTests.breuschPagan.pValue.toFixed(3)}
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                Aux R²(û²) = {classicalTests.breuschPagan.auxR2.toFixed(4)}
              </div>
            </div>
          </div>

          {/* VIF Multicollinearity Table */}
          <div className="p-3 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-1.5">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              3. Uji Multikolinearitas (VIF — Variance Inflation Factor)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-xs">
              {classicalTests.vifList.map((v) => (
                <div
                  key={v.variable}
                  className="p-2 rounded bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex items-center justify-between"
                >
                  <span className="truncate text-[11px] font-sans font-medium text-slate-700 dark:text-slate-300">
                    {v.variable}
                  </span>
                  <span
                    className={`font-bold ${
                      v.status === 'safe'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : v.status === 'moderate'
                        ? 'text-amber-600'
                        : 'text-rose-600'
                    }`}
                  >
                    VIF = {v.vif.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Rich Interpretation & Methodology Notes (VZ Ekonometrics) */}
      <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
        <UniversalRichTextField
          lang={lang}
          label={lang === 'id' ? 'Catatan Interpretasi Model & Uji Hipotesis' : 'Model Interpretation & Hypothesis Notes'}
          value={data.notes || ''}
          onChange={(nextVal) => onChangeEkonometrics({ ...data, notes: nextVal })}
          rows={4}
          showFormatBar="collapsible"
          enablePreviewToggle
          placeholder={
            lang === 'id'
              ? 'Tulis interpretasi koefisien regresi, hasil uji asumsi klasik, atau ringkasan riset dengan format kaya...'
              : 'Write regression coefficient interpretations, assumption test findings, or research notes...'
          }
        />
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
// 14. VZ METRICS — Full Interactive Chart & Diagram Studio (8 Chart Types)
//     + Editable Multi-Series Dataset + 1-Click Insert into Docs / Slides / Press
// ============================================================================
interface MetricsEditorProps {
  doc: DeskDocument;
  lang: Language;
  publishedDocs: DeskDocument[];
  documents?: DeskDocument[];
  onChangeMetrics: (next: MetricsData) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
  onOpenAppHelp?: () => void;
  onOpenDocument?: (targetDoc: DeskDocument) => void;
  onNotify?: (message: string) => void;
}

const DEFAULT_CONNECTORS: MetricsConnector[] = [
  { platform: 'vz_builder', siteUrl: 'https://builder.vz.gay', connected: true, lastSyncedAt: '2026-11-18T08:00:00Z' },
  { platform: 'vz_business', siteUrl: 'https://biz.vz.gay', connected: false },
  { platform: 'vz_goblog', siteUrl: 'https://blog.vz.gay', connected: true, lastSyncedAt: '2026-11-18T07:30:00Z' },
];

const CONNECTOR_LABELS: Record<MetricsConnector['platform'], string> = {
  vz_builder: 'VZ Builder (builder.vz.gay)',
  vz_business: 'VZ Business (biz.vz.gay)',
  vz_goblog: 'VZ Go-Blog (blog.vz.gay)',
};

const CHART_TYPE_OPTIONS: {
  id: MetricsChartType;
  label: { id: string; en: string };
}[] = [
  { id: 'bar', label: { id: '1. Batang Vertikal', en: '1. Vertical Bar' } },
  { id: 'horizontal_bar', label: { id: '2. Batang Horizontal', en: '2. Horizontal Bar' } },
  { id: 'line', label: { id: '3. Garis (Line)', en: '3. Line Chart' } },
  { id: 'area', label: { id: '4. Area', en: '4. Area Chart' } },
  { id: 'pie', label: { id: '5. Lingkaran / Donat', en: '5. Pie / Donut' } },
  { id: 'scatter', label: { id: '6. Sebar (Scatter)', en: '6. Scatter Plot' } },
  { id: 'stacked_bar', label: { id: '7. Batang Bertumpuk', en: '7. Stacked Bar' } },
  { id: 'radar', label: { id: '8. Radar / Jaring', en: '8. Radar Chart' } },
];

export function MetricsEditor({
  doc,
  lang,
  publishedDocs,
  documents = [],
  onChangeMetrics,
  onOpenPrintPreview,
  onOpenAppHelp,
  onOpenDocument,
  onNotify,
}: MetricsEditorProps) {
  const data: MetricsData = doc.metricsData ?? {
    siteDomain: 'view.vz.gay',
    period: '7d',
    series: [
      { date: '12 Nov', views: 820, visitors: 540, ugcReads: 410 },
      { date: '13 Nov', views: 940, visitors: 610, ugcReads: 495 },
      { date: '14 Nov', views: 1120, visitors: 730, ugcReads: 600 },
      { date: '15 Nov', views: 1340, visitors: 890, ugcReads: 720 },
      { date: '16 Nov', views: 1580, visitors: 1020, ugcReads: 860 },
    ],
    topPages: [],
    referrers: [{ source: 'desk.vz.gay', count: 420 }],
    connectors: DEFAULT_CONNECTORS,
  };

  const chartConfig: MetricsChartConfig = data.chartConfig ?? {
    chartType: 'bar',
    chartTitle: doc.title || (lang === 'id' ? 'Bagan Analitik VZ Metrics' : 'VZ Metrics Analytics Chart'),
    xAxisLabel: lang === 'id' ? 'Kategori / Periode' : 'Category / Period',
    yAxisLabel: lang === 'id' ? 'Nilai Metrik' : 'Metric Value',
    seriesLabels: {
      views: lang === 'id' ? 'Seri 1 (Tayangan)' : 'Series 1 (Views)',
      visitors: lang === 'id' ? 'Seri 2 (Pengunjung)' : 'Series 2 (Visitors)',
      ugcReads: lang === 'id' ? 'Seri 3 (Pembaca UGC)' : 'Series 3 (UGC Reads)',
    },
    palette: 'ocean',
    showValues: true,
    showLegend: true,
    showGrid: true,
    activeMetricKey: 'all',
  };

  const [metricsViewTab, setMetricsViewTab] = useState<'studio' | 'dashboard'>('studio');
  const [newLabel, setNewLabel] = useState('');
  const [newViews, setNewViews] = useState('1450');
  const [newVisitors, setNewVisitors] = useState('940');
  const [newUgcReads, setNewUgcReads] = useState('720');
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [insertTargetDocId, setInsertTargetDocId] = useState('');
  const [insertingChart, setInsertingChart] = useState(false);

  const connectors = data.connectors ?? DEFAULT_CONNECTORS;
  const sheetDocs = useMemo(() => documents.filter((d) => d.type === 'sheets'), [documents]);
  const insertableTargetDocs = useMemo(
    () =>
      documents.filter(
        (d) => !d.deletedAt && (d.type === 'docs' || d.type === 'presentations' || d.type === 'press')
      ),
    [documents]
  );

  const totalViews = data.series.reduce((s, p) => s + p.views, 0);
  const totalVisitors = data.series.reduce((s, p) => s + p.visitors, 0);
  const totalUgcReads = data.series.reduce((s, p) => s + p.ugcReads, 0);

  const updateChartConfig = (patch: Partial<MetricsChartConfig>) => {
    onChangeMetrics({
      ...data,
      chartConfig: {
        ...chartConfig,
        ...patch,
      },
    });
  };

  const updateSeriesPoint = (idx: number, patch: Partial<MetricsPoint>) => {
    onChangeMetrics({
      ...data,
      series: data.series.map((pt, i) => (i === idx ? { ...pt, ...patch } : pt)),
    });
  };

  const removeSeriesPoint = (idx: number) => {
    if (data.series.length <= 1) return;
    onChangeMetrics({
      ...data,
      series: data.series.filter((_, i) => i !== idx),
    });
  };

  const appendDataRow = () => {
    const v = Number(newViews) || 0;
    const vis = Number(newVisitors) || Math.round(v * 0.65);
    const ugc = Number(newUgcReads) || Math.round(v * 0.5);
    const label =
      newLabel.trim() ||
      new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
    onChangeMetrics({
      ...data,
      series: [
        ...data.series,
        {
          date: label,
          views: v,
          visitors: vis,
          ugcReads: ugc,
        },
      ],
    });
    setNewLabel('');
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
      if (dateVal && Number.isFinite(viewsNum)) {
        imported.push({
          date: dateVal.slice(0, 16),
          views: Math.round(viewsNum),
          visitors: Number.isFinite(visNum) ? Math.round(visNum) : Math.round(viewsNum * 0.65),
          ugcReads: Number.isFinite(ugcNum) ? Math.round(ugcNum) : Math.round(viewsNum * 0.5),
        });
      }
    }
    onChangeMetrics({
      ...data,
      linkedSheetDocId: sheetId,
      series: imported.length > 0 ? imported : data.series,
    });
  };

  const chartSvgString = useMemo(
    () => buildMetricsChartSvg(data.series, chartConfig),
    [data.series, chartConfig]
  );

  const chartSvgDataUrl = useMemo(
    () => `data:image/svg+xml;utf8,${encodeURIComponent(chartSvgString)}`,
    [chartSvgString]
  );

  const handleDownloadChartSvg = () => {
    downloadTextFile(
      slugifyFilename(`${doc.title}-${chartConfig.chartType}`, 'svg'),
      chartSvgString,
      'image/svg+xml;charset=utf-8'
    );
  };

  const handleDownloadChartPng = async () => {
    try {
      const pngBlob = await rasterizeSvgToPngBlob(chartSvgString, 1520, 840);
      downloadBlobFile(slugifyFilename(`${doc.title}-${chartConfig.chartType}`, 'png'), pngBlob);
    } catch {
      handleDownloadChartSvg();
    }
  };

  const handleInsertChartIntoTargetDoc = async () => {
    const targetDoc = insertableTargetDocs.find((d) => d.id === insertTargetDocId);
    if (!targetDoc || insertingChart) return;
    setInsertingChart(true);
    try {
      const chartTitle = chartConfig.chartTitle || doc.title;
      const mdImageBlock = `\n\n### ${chartTitle}\n![${chartTitle}](${chartSvgDataUrl})\n*Sumber Bagan: VZ Metrics (${doc.title})*\n`;

      const patchPayload: Partial<DeskDocument> = {};
      if (targetDoc.type === 'docs') {
        patchPayload.docContent = `${(targetDoc.docContent || '').trimEnd()}${mdImageBlock}`;
      } else if (targetDoc.type === 'presentations') {
        const currMd = targetDoc.presentationData?.markdown || '# Slide 1';
        patchPayload.presentationData = {
          ...(targetDoc.presentationData || { theme: 'editorial', markdown: '' }),
          markdown: `${currMd.trimEnd()}\n\n---\n\n## ${chartTitle}\n\n![${chartTitle}](${chartSvgDataUrl})\n`,
        };
      } else if (targetDoc.type === 'press' && targetDoc.pressData) {
        const nextSections = [...(targetDoc.pressData.sections || [])];
        nextSections.push({
          id: `sec_${Date.now().toString(36)}`,
          kicker: 'VZ METRICS CHART',
          heading: chartTitle,
          body: `${lang === 'id' ? 'Visualisasi data dari' : 'Data visualization from'} ${doc.title}.`,
          imageUrl: chartSvgDataUrl,
        });
        patchPayload.pressData = {
          ...targetDoc.pressData,
          sections: nextSections,
        };
      }

      const res = await fetch(`/api/documents/${encodeURIComponent(targetDoc.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patchPayload),
      });

      if (res.ok) {
        onNotify?.(
          lang === 'id'
            ? `Bagan "${chartTitle}" berhasil disisipkan ke "${targetDoc.title}"!`
            : `Chart "${chartTitle}" inserted into "${targetDoc.title}"!`
        );
      } else {
        onNotify?.(
          lang === 'id'
            ? 'Gagal menyisipkan bagan ke dokumen target.'
            : 'Failed to insert chart into target document.'
        );
      }
    } finally {
      setInsertingChart(false);
    }
  };

  const handleExportMetricsOds = () => {
    const rows2d: string[][] = [
      [
        chartConfig.xAxisLabel || 'Category',
        chartConfig.seriesLabels?.views || 'Series 1',
        chartConfig.seriesLabels?.visitors || 'Series 2',
        chartConfig.seriesLabels?.ugcReads || 'Series 3',
      ],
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
      {/* Grouped Tabbed Ribbon (VZ Metrics) */}
      <div className="-mx-4 sm:-mx-6 -mt-6">
        <EditorRibbon
          lang={lang}
          testIdPrefix="metrics-ribbon"
          defaultTabId="home"
          rightSlot={
            <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
              metrics.vz.gay · {data.series.length} {lang === 'id' ? 'titik' : 'pts'}
            </span>
          }
          tabs={[
            {
              id: 'home',
              labelId: 'Beranda & Tampilan',
              labelEn: 'Home & Views',
              content: (
                <>
                  <button
                    type="button"
                    onClick={() => setMetricsViewTab('studio')}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      metricsViewTab === 'studio'
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Studio Bagan' : 'Chart Studio'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetricsViewTab('dashboard')}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      metricsViewTab === 'dashboard'
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Dasbor Grid' : 'Grid Dashboard'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTemplatesModalOpen(true)}
                    className="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <LayoutTemplate className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
                  </button>
                  {onOpenAppHelp && (
                    <button
                      type="button"
                      onClick={onOpenAppHelp}
                      className="px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/80 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>{lang === 'id' ? 'Panduan Pembuat Bagan' : 'Chart Builder Guide'}</span>
                    </button>
                  )}
                </>
              ),
            },
            {
              id: 'export',
              labelId: 'Ekspor & Cetak',
              labelEn: 'Export & Print',
              content: (
                <>
                  <button
                    type="button"
                    onClick={handleDownloadChartSvg}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>SVG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadChartPng()}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PNG</span>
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
                </>
              ),
            },
          ]}
        />
      </div>

      {/* Header */}
      <div>
        <p className="font-mono text-xs text-blue-600 dark:text-blue-400">
          metrics.vz.gay · {lang === 'id' ? 'Studio Pembuat 8 Jenis Bagan, Analitik & Sisipkan ke Docs/Slides' : '8-Type Interactive Chart Studio, Analytics & Docs/Slides Embed'}
        </p>
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          {lang === 'id' ? 'Studio Bagan & Diagram Interaktif + Analitik Ekosistem' : 'Interactive Chart & Diagram Studio + Ecosystem Analytics'}
        </h2>
      </div>

      {/* Mode Tabs: Chart Studio vs Interactive Multi-Chart Dashboard Grid */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-[#232732] pb-2 no-print">
        <button
          type="button"
          data-testid="metrics-tab-studio"
          onClick={() => setMetricsViewTab('studio')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            metricsViewTab === 'studio'
              ? 'bg-blue-600 text-white shadow-2xs'
              : 'bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B]'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span>{lang === 'id' ? 'Studio Bagan (8 Jenis) & Data' : 'Chart Studio (8 Types) & Data'}</span>
        </button>
        <button
          type="button"
          data-testid="metrics-tab-dashboard"
          onClick={() => setMetricsViewTab('dashboard')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            metricsViewTab === 'dashboard'
              ? 'bg-blue-600 text-white shadow-2xs'
              : 'bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B]'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5" />
          <span>{lang === 'id' ? 'Dasbor Grid Multi-Bagan' : 'Multi-Chart Dashboard Grid'}</span>
        </button>
      </div>

      {metricsViewTab === 'dashboard' ? (
        <MetricsDashboardGrid
          lang={lang}
          mode="single_doc"
          doc={doc}
          widgets={
            data.dashboardWidgets && data.dashboardWidgets.length > 0
              ? data.dashboardWidgets
              : createDefaultDashboardWidgets(doc.title, doc.id)
          }
          onChangeWidgets={(dashboardWidgets) =>
            onChangeMetrics({ ...data, dashboardWidgets })
          }
          onUpdateSeries={(series) => onChangeMetrics({ ...data, series })}
        />
      ) : (
        <>
      {/* STUDIO PEMBUAT BAGAN & DIAGRAM (8 CHART TYPES) */}
      <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-[#1E232D] pb-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {lang === 'id'
                ? 'Pilih Jenis Bagan / Diagram (8 Visualisasi Interaktif)'
                : 'Select Chart / Diagram Type (8 Interactive Visualizations)'}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {CHART_TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`metrics-chart-type-${opt.id}`}
                onClick={() => updateChartConfig({ chartType: opt.id })}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  chartConfig.chartType === opt.id
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'bg-slate-100 dark:bg-[#1C202B] text-slate-700 dark:text-slate-300 hover:bg-slate-200'
                }`}
              >
                {opt.label[lang]}
              </button>
            ))}
          </div>
        </div>

        {/* Chart Styling & Axis Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs no-print">
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
              {lang === 'id' ? 'Judul Bagan' : 'Chart Title'}
            </label>
            <input
              type="text"
              aria-label="Chart title"
              value={chartConfig.chartTitle || ''}
              onChange={(e) => updateChartConfig({ chartTitle: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
              {lang === 'id' ? 'Label Sumbu X' : 'X-Axis Label'}
            </label>
            <input
              type="text"
              aria-label="X axis label"
              value={chartConfig.xAxisLabel || ''}
              onChange={(e) => updateChartConfig({ xAxisLabel: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
              {lang === 'id' ? 'Label Sumbu Y' : 'Y-Axis Label'}
            </label>
            <input
              type="text"
              aria-label="Y axis label"
              value={chartConfig.yAxisLabel || ''}
              onChange={(e) => updateChartConfig({ yAxisLabel: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
              {lang === 'id' ? 'Seri Data Aktif' : 'Active Data Series'}
            </label>
            <select
              aria-label="Active data series"
              value={chartConfig.activeMetricKey || 'all'}
              onChange={(e) =>
                updateChartConfig({
                  activeMetricKey: e.target.value as MetricsChartConfig['activeMetricKey'],
                })
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
            >
              <option value="all">{lang === 'id' ? 'Semua 3 Seri Data' : 'All 3 Data Series'}</option>
              <option value="views">{chartConfig.seriesLabels?.views || 'Seri 1'}</option>
              <option value="visitors">{chartConfig.seriesLabels?.visitors || 'Seri 2'}</option>
              <option value="ugcReads">{chartConfig.seriesLabels?.ugcReads || 'Seri 3'}</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
              {lang === 'id' ? 'Palet Warna' : 'Color Palette'}
            </label>
            <select
              aria-label="Chart color palette"
              value={chartConfig.palette || 'ocean'}
              onChange={(e) =>
                updateChartConfig({ palette: e.target.value as MetricsColorPalette })
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
            >
              <option value="ocean">Ocean Blue & Cyan</option>
              <option value="emerald">Emerald & Teal</option>
              <option value="amber">Amber & Warm Gold</option>
              <option value="sunset">Sunset Rose & Violet</option>
              <option value="monochrome">Editorial Monochrome</option>
            </select>
          </div>
        </div>

        {/* Checkboxes + Cross-App 1-Click Chart Insertion Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 no-print">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={chartConfig.showValues !== false}
                onChange={(e) => updateChartConfig({ showValues: e.target.checked })}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>{lang === 'id' ? 'Tampilkan Angka di Grafik' : 'Show Data Labels'}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={chartConfig.showLegend !== false}
                onChange={(e) => updateChartConfig({ showLegend: e.target.checked })}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>{lang === 'id' ? 'Tampilkan Legenda' : 'Show Legend'}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={chartConfig.showGrid !== false}
                onChange={(e) => updateChartConfig({ showGrid: e.target.checked })}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>{lang === 'id' ? 'Garis Bantu (Grid)' : 'Gridlines'}</span>
            </label>
          </div>

          {/* Buat & Sisipkan Bagan ke VZ Docs / Slides / Press */}
          <div className="flex flex-wrap items-center gap-2 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/60 px-3 py-1.5 rounded-xl">
            <FilePlus2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              {lang === 'id' ? 'Sisipkan Bagan ke:' : 'Insert Chart into:'}
            </span>
            <select
              aria-label="Select target document for chart insertion"
              value={insertTargetDocId}
              onChange={(e) => setInsertTargetDocId(e.target.value)}
              className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-medium max-w-52"
            >
              <option value="">
                {insertableTargetDocs.length > 0
                  ? lang === 'id'
                    ? '-- Pilih Docs / Slides / Press --'
                    : '-- Select Docs / Slides / Press --'
                  : lang === 'id'
                  ? '(Belum ada dokumen target)'
                  : '(No target documents)'}
              </option>
              {insertableTargetDocs.map((d) => (
                <option key={d.id} value={d.id}>
                  [{d.type.toUpperCase()}] {d.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!insertTargetDocId || insertingChart}
              onClick={() => void handleInsertChartIntoTargetDoc()}
              className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {insertingChart
                ? lang === 'id'
                  ? 'Menyisipkan...'
                  : 'Inserting...'
                : lang === 'id'
                ? '+ Sisipkan Bagan'
                : '+ Insert Chart'}
            </button>
            {insertTargetDocId && onOpenDocument && (
              <button
                type="button"
                onClick={() => {
                  const found = insertableTargetDocs.find((d) => d.id === insertTargetDocId);
                  if (found) onOpenDocument(found);
                }}
                className="px-2 py-1 rounded-lg border border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100/60 cursor-pointer"
              >
                {lang === 'id' ? 'Buka Dokumen →' : 'Open Doc →'}
              </button>
            )}
          </div>
        </div>

        {/* Live Rendered Vector Chart Preview */}
        <div
          data-testid="metrics-live-svg-chart"
          className="w-full overflow-x-auto rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#1E232D] p-3 flex items-center justify-center"
        >
          <img
            src={chartSvgDataUrl}
            alt={chartConfig.chartTitle || 'VZ Metrics Chart'}
            className="w-full max-w-3xl h-auto rounded-lg"
          />
        </div>
      </div>

      {/* INTERACTIVE DATA SERIES TABLE EDITOR (Editable Rows & Columns!) */}
      <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {lang === 'id'
                ? 'Tabel Editor Data Bagan & Seri Metrik (Dapat Diedit Langsung)'
                : 'Interactive Chart Data & Metric Series Table (Directly Editable)'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'id'
                ? 'Ubah nama seri, kategori/tanggal, dan angka di bawah ini untuk memperbarui bagan secara real-time.'
                : 'Edit series headers, category labels, and numbers below to update the chart in real time.'}
            </p>
          </div>

          {/* Quick Add Row Inputs */}
          <div className="flex flex-wrap items-center gap-1.5 no-print">
            <input
              type="text"
              placeholder={lang === 'id' ? 'Kategori / Tanggal' : 'Category / Date'}
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              className="w-32 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-xs"
            />
            <input
              type="number"
              aria-label="Log daily views"
              placeholder="Seri 1"
              value={newViews}
              onChange={(e) => setNewViews(e.target.value)}
              className="w-20 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-xs font-mono tabular-nums"
            />
            <input
              type="number"
              aria-label="Log daily visitors"
              placeholder="Seri 2"
              value={newVisitors}
              onChange={(e) => setNewVisitors(e.target.value)}
              className="w-20 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-xs font-mono tabular-nums"
            />
            <input
              type="number"
              aria-label="Log daily UGC reads"
              placeholder="Seri 3"
              value={newUgcReads}
              onChange={(e) => setNewUgcReads(e.target.value)}
              className="w-20 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-xs font-mono tabular-nums"
            />
            <button
              type="button"
              onClick={appendDataRow}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
            >
              + {lang === 'id' ? 'Tambah Data' : 'Add Row'}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#232732]">
                <th className="py-2 pr-2 text-left font-semibold text-slate-600 dark:text-slate-300">
                  {lang === 'id' ? 'Kategori / Tanggal (X)' : 'Category / Date (X)'}
                </th>
                <th className="py-2 px-2 text-right">
                  <input
                    type="text"
                    aria-label="Series 1 name"
                    value={chartConfig.seriesLabels?.views || 'Tayangan (Views)'}
                    onChange={(e) =>
                      updateChartConfig({
                        seriesLabels: {
                          views: e.target.value,
                          visitors: chartConfig.seriesLabels?.visitors || 'Pengunjung',
                          ugcReads: chartConfig.seriesLabels?.ugcReads || 'Pembaca UGC',
                        },
                      })
                    }
                    className="w-full px-2 py-1 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] text-right font-semibold text-blue-600 dark:text-blue-400"
                  />
                </th>
                <th className="py-2 px-2 text-right">
                  <input
                    type="text"
                    aria-label="Series 2 name"
                    value={chartConfig.seriesLabels?.visitors || 'Pengunjung (Visitors)'}
                    onChange={(e) =>
                      updateChartConfig({
                        seriesLabels: {
                          views: chartConfig.seriesLabels?.views || 'Tayangan',
                          visitors: e.target.value,
                          ugcReads: chartConfig.seriesLabels?.ugcReads || 'Pembaca UGC',
                        },
                      })
                    }
                    className="w-full px-2 py-1 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] text-right font-semibold text-cyan-600 dark:text-cyan-400"
                  />
                </th>
                <th className="py-2 px-2 text-right">
                  <input
                    type="text"
                    aria-label="Series 3 name"
                    value={chartConfig.seriesLabels?.ugcReads || 'Pembaca UGC'}
                    onChange={(e) =>
                      updateChartConfig({
                        seriesLabels: {
                          views: chartConfig.seriesLabels?.views || 'Tayangan',
                          visitors: chartConfig.seriesLabels?.visitors || 'Pengunjung',
                          ugcReads: e.target.value,
                        },
                      })
                    }
                    className="w-full px-2 py-1 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] text-right font-semibold text-indigo-600 dark:text-indigo-400"
                  />
                </th>
                <th className="py-2 w-8 no-print" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D] font-mono">
              {data.series.map((pt, idx) => (
                <tr key={idx}>
                  <td className="py-1.5 pr-2">
                    <input
                      type="text"
                      aria-label={`Category row ${idx + 1}`}
                      value={pt.date}
                      onChange={(e) => updateSeriesPoint(idx, { date: e.target.value })}
                      className="w-full px-2.5 py-1 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] text-xs"
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    <input
                      type="number"
                      step="any"
                      aria-label={`Series 1 row ${idx + 1}`}
                      value={pt.views}
                      onChange={(e) => updateSeriesPoint(idx, { views: Number(e.target.value) })}
                      className="w-full px-2.5 py-1 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] text-xs text-right tabular-nums"
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    <input
                      type="number"
                      step="any"
                      aria-label={`Series 2 row ${idx + 1}`}
                      value={pt.visitors}
                      onChange={(e) => updateSeriesPoint(idx, { visitors: Number(e.target.value) })}
                      className="w-full px-2.5 py-1 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] text-xs text-right tabular-nums"
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    <input
                      type="number"
                      step="any"
                      aria-label={`Series 3 row ${idx + 1}`}
                      value={pt.ugcReads}
                      onChange={(e) => updateSeriesPoint(idx, { ugcReads: Number(e.target.value) })}
                      className="w-full px-2.5 py-1 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-[#232732] text-xs text-right tabular-nums"
                    />
                  </td>
                  <td className="py-1.5 text-right no-print">
                    <button
                      type="button"
                      onClick={() => removeSeriesPoint(idx)}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      aria-label={`Delete row ${idx + 1}`}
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

      {/* KPI Totals */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { label: chartConfig.seriesLabels?.views || (lang === 'id' ? 'Total Tayangan' : 'Total Views'), value: totalViews.toLocaleString() },
          { label: chartConfig.seriesLabels?.visitors || (lang === 'id' ? 'Pengunjung Unik' : 'Unique Visitors'), value: totalVisitors.toLocaleString() },
          { label: chartConfig.seriesLabels?.ugcReads || (lang === 'id' ? 'Pembaca UGC view.vz.gay' : 'view.vz.gay UGC Reads'), value: totalUgcReads.toLocaleString() },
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
              ? 'Pilih lembar VZ Sheets dengan kolom A=Kategori/Tanggal, B=Seri 1, C=Seri 2, D=Seri 3 untuk memuat data langsung ke bagan.'
              : 'Select a VZ Sheets document (Col A=Category/Date, B=Series 1, C=Series 2, D=Series 3) to populate the chart.'}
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
        </>
      )}

      {/* Rich Executive Summary & Narrative Insights (VZ Metrics) */}
      <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
        <UniversalRichTextField
          lang={lang}
          label={lang === 'id' ? 'Ringkasan Eksekutif & Catatan Analitik' : 'Executive Summary & Analytics Notes'}
          value={data.notes || ''}
          onChange={(nextVal) => onChangeMetrics({ ...data, notes: nextVal })}
          rows={4}
          showFormatBar="collapsible"
          enablePreviewToggle
          placeholder={
            lang === 'id'
              ? 'Tulis narasi temuan metrik, sorotan KPI, atau rekomendasi strategis dengan format lengkap...'
              : 'Write metric insights, KPI highlights, or strategic notes with full rich formatting...'
          }
        />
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
