import type {
  ContactEntry,
  CraftData,
  DesignData,
  DrawData,
  EkonometricsRow,
  MotionData,
} from '../types/desk';

// Safe zero-eval recursive-descent scientific expression evaluator
type Token =
  | { type: 'num'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '^' | '%' }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

function tokenizeMath(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dots = 0;
      while (i < input.length && /[0-9.]/.test(input[i])) {
        if (input[i] === '.') dots++;
        numStr += input[i++];
      }
      if (dots > 1 || numStr === '.') throw new Error('Invalid number');
      tokens.push({ type: 'num', value: Number(numStr) });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) {
        id += input[i++];
      }
      tokens.push({ type: 'ident', value: id.toLowerCase() });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^' || ch === '%') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    throw new Error(`Unexpected token "${ch}"`);
  }
  return tokens;
}

const MATH_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
  g: 9.80665,
  c: 299792458,
  r_gas: 8.314462618,
  na: 6.02214076e23,
  k_b: 1.380649e-23,
  h_planck: 6.62607015e-34,
};

function applyMathFn(name: string, args: number[], angleUnit: 'rad' | 'deg' = 'rad'): number {
  const a = args[0] ?? 0;
  const toRad = (v: number) => (angleUnit === 'deg' ? (v * Math.PI) / 180 : v);
  const fromRad = (v: number) => (angleUnit === 'deg' ? (v * 180) / Math.PI : v);
  switch (name) {
    case 'sin':
      return Math.sin(toRad(a));
    case 'cos':
      return Math.cos(toRad(a));
    case 'tan':
      return Math.tan(toRad(a));
    case 'asin':
      return fromRad(Math.asin(a));
    case 'acos':
      return fromRad(Math.acos(a));
    case 'atan':
      return fromRad(Math.atan(a));
    case 'sinh':
      return Math.sinh(a);
    case 'cosh':
      return Math.cosh(a);
    case 'tanh':
      return Math.tanh(a);
    case 'sqrt':
      return Math.sqrt(a);
    case 'cbrt':
      return Math.cbrt(a);
    case 'abs':
      return Math.abs(a);
    case 'log':
    case 'log10':
      return Math.log10(a);
    case 'log2':
      return Math.log2(a);
    case 'ln':
      return Math.log(a);
    case 'exp':
      return Math.exp(a);
    case 'floor':
      return Math.floor(a);
    case 'ceil':
      return Math.ceil(a);
    case 'round':
      return Math.round(a);
    case 'pow':
      return Math.pow(a, args[1] ?? 1);
    case 'fact': {
      const n = Math.floor(a);
      if (n < 0 || n > 170) throw new Error('Factorial domain 0..170');
      let res = 1;
      for (let k = 2; k <= n; k++) res *= k;
      return res;
    }
    case 'min':
      return Math.min(...args);
    case 'max':
      return Math.max(...args);
    default:
      throw new Error(`Unknown function "${name}"`);
  }
}

export function evaluateScientificExpr(
  expr: string,
  vars: Record<string, number> = {},
  angleUnit: 'rad' | 'deg' = 'rad'
): { ok: true; value: number } | { ok: false; error: string } {
  const trimmed = expr.trim();
  if (!trimmed) return { ok: false, error: 'Empty expression' };

  const normalizedVars: Record<string, number> = {};
  for (const [k, v] of Object.entries(vars)) {
    normalizedVars[k.toLowerCase()] = v;
  }

  try {
    const tokens = tokenizeMath(trimmed);
    let pos = 0;

    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    function parseAddSub(): number {
      let left = parseMulDiv();
      while (peek()?.type === 'op' && (peek() as { value: string }).value in { '+': 1, '-': 1 }) {
        const op = (consume() as { type: 'op'; value: '+' | '-' }).value;
        const right = parseMulDiv();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    }

    function parseMulDiv(): number {
      let left = parsePower();
      while (
        peek()?.type === 'op' &&
        ((peek() as { value: string }).value === '*' ||
          (peek() as { value: string }).value === '/' ||
          (peek() as { value: string }).value === '%')
      ) {
        const op = (consume() as { type: 'op'; value: '*' | '/' | '%' }).value;
        const right = parsePower();
        if (op === '/') {
          if (right === 0) throw new Error('Division by zero');
          left = left / right;
        } else if (op === '%') {
          left = left % right;
        } else {
          left = left * right;
        }
      }
      return left;
    }

    function parsePower(): number {
      const base = parseUnary();
      if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
        consume();
        const exp = parsePower();
        return Math.pow(base, exp);
      }
      return base;
    }

    function parseUnary(): number {
      if (peek()?.type === 'op' && (peek() as { value: string }).value === '-') {
        consume();
        return -parseUnary();
      }
      if (peek()?.type === 'op' && (peek() as { value: string }).value === '+') {
        consume();
        return parseUnary();
      }
      return parsePrimary();
    }

    function parsePrimary(): number {
      const tok = peek();
      if (!tok) throw new Error('Unexpected end of expression');
      if (tok.type === 'num') {
        consume();
        return tok.value;
      }
      if (tok.type === 'lparen') {
        consume();
        const val = parseAddSub();
        if (peek()?.type !== 'rparen') throw new Error('Missing closing parenthesis');
        consume();
        return val;
      }
      if (tok.type === 'ident') {
        consume();
        if (peek()?.type === 'lparen') {
          consume();
          const args: number[] = [];
          if (peek()?.type !== 'rparen') {
            args.push(parseAddSub());
            while (peek()?.type === 'comma') {
              consume();
              args.push(parseAddSub());
            }
          }
          if (peek()?.type !== 'rparen') throw new Error('Missing closing parenthesis');
          consume();
          return applyMathFn(tok.value, args, angleUnit);
        }
        if (tok.value in normalizedVars) return normalizedVars[tok.value];
        if (tok.value in MATH_CONSTANTS) return MATH_CONSTANTS[tok.value];
        throw new Error(`Unknown identifier "${tok.value}"`);
      }
      throw new Error('Invalid syntax');
    }

    const result = parseAddSub();
    if (pos < tokens.length) throw new Error('Trailing tokens');
    if (!Number.isFinite(result)) return { ok: false, error: 'Non-finite result' };
    return { ok: true, value: result };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Syntax error' };
  }
}

/** Central-difference numerical derivative f'(x0) */
export function numericalDerivative(
  expr: string,
  x0: number,
  vars: Record<string, number> = {},
  angleUnit: 'rad' | 'deg' = 'rad'
): { ok: true; value: number } | { ok: false; error: string } {
  const h = 1e-5;
  const fPlus = evaluateScientificExpr(expr, { ...vars, x: x0 + h }, angleUnit);
  const fMinus = evaluateScientificExpr(expr, { ...vars, x: x0 - h }, angleUnit);
  if (!fPlus.ok) return fPlus;
  if (!fMinus.ok) return fMinus;
  const slope = (fPlus.value - fMinus.value) / (2 * h);
  if (!Number.isFinite(slope)) return { ok: false, error: 'Non-finite derivative' };
  return { ok: true, value: slope };
}

/** Composite Simpson's rule numerical definite integral ∫[a..b] f(x) dx */
export function numericalIntegral(
  expr: string,
  a: number,
  b: number,
  vars: Record<string, number> = {},
  angleUnit: 'rad' | 'deg' = 'rad',
  steps = 200
): { ok: true; value: number } | { ok: false; error: string } {
  const n = steps % 2 === 0 ? steps : steps + 1;
  const h = (b - a) / n;
  let sum = 0;
  for (let i = 0; i <= n; i++) {
    const x = a + i * h;
    const ev = evaluateScientificExpr(expr, { ...vars, x }, angleUnit);
    if (!ev.ok) return ev;
    const weight = i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2;
    sum += weight * ev.value;
  }
  const value = (h / 3) * sum;
  if (!Number.isFinite(value)) return { ok: false, error: 'Non-finite integral' };
  return { ok: true, value };
}

export function vectorDot(a: [number, number, number], b: [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function vectorCross(
  a: [number, number, number],
  b: [number, number, number]
): [number, number, number] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function vectorNorm(a: [number, number, number]): number {
  return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
}

export interface ScientificPreset {
  id: string;
  domain: 'physics' | 'chemistry';
  label: string;
  expression: string;
  note: string;
}

export const PHYSICS_CHEMISTRY_PRESETS: ScientificPreset[] = [
  {
    id: 'phy-kinematics',
    domain: 'physics',
    label: 'Kinematika GLBB (s = v0*t + 0.5*a*t^2)',
    expression: '12 * 4 + 0.5 * g * 4^2',
    note: 'Jarak tempuh benda v0=12 m/s, a=g=9.80665 m/s², t=4 s (meter)',
  },
  {
    id: 'phy-ohm',
    domain: 'physics',
    label: 'Hukum Ohm & Daya Listrik (P = V^2 / R)',
    expression: '220^2 / 48.4',
    note: 'Daya listrik 220V pada resistansi 48.4 Ω (Watt)',
  },
  {
    id: 'phy-ke',
    domain: 'physics',
    label: 'Energi Kinetik (Ek = 0.5 * m * v^2)',
    expression: '0.5 * 65 * 18^2',
    note: 'Massa 65 kg, kecepatan 18 m/s (Joule)',
  },
  {
    id: 'chem-ideal-gas',
    domain: 'chemistry',
    label: 'Gas Ideal (P = n*R*T / V)',
    expression: '(2 * r_gas * 298.15) / 0.05',
    note: 'Tekanan gas n=2 mol, T=298.15 K, V=0.05 m³ (Pascal)',
  },
  {
    id: 'chem-ph',
    domain: 'chemistry',
    label: 'Skala pH Larutan Asam (-log10([H+]))',
    expression: '-log10(0.0025)',
    note: 'pH larutan dengan konsentrasi [H+] = 2.5×10⁻³ M',
  },
  {
    id: 'chem-halflife',
    domain: 'chemistry',
    label: 'Peluruhan Radioaktif (N = N0 * exp(-ln(2)*t/t_half))',
    expression: '100 * exp(-ln(2) * 15 / 5)',
    note: 'Sisa massa dari 100 g setelah t=15 hari (waktu paruh 5 hari)',
  },
];

export interface SummaryStats {
  count: number;
  mean: number;
  median: number;
  min: number;
  max: number;
  stdDev: number;
  skewness: number;
  kurtosis: number;
}

export function computeSummaryStats(values: number[]): SummaryStats {
  const clean = values.filter((v) => Number.isFinite(v));
  const n = clean.length;
  if (n === 0) {
    return { count: 0, mean: 0, median: 0, min: 0, max: 0, stdDev: 0, skewness: 0, kurtosis: 0 };
  }
  const sorted = [...clean].sort((a, b) => a - b);
  const sum = clean.reduce((acc, v) => acc + v, 0);
  const mean = sum / n;
  const median = n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  const variance =
    n > 1 ? clean.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (n - 1) : 0;
  const stdDev = Math.sqrt(variance);
  let skewness = 0;
  let kurtosis = 0;
  if (n > 2 && stdDev > 0) {
    const m3 = clean.reduce((acc, v) => acc + Math.pow((v - mean) / stdDev, 3), 0) / n;
    const m4 = clean.reduce((acc, v) => acc + Math.pow((v - mean) / stdDev, 4), 0) / n;
    skewness = m3;
    kurtosis = m4;
  }
  return {
    count: n,
    mean,
    median,
    min: sorted[0],
    max: sorted[n - 1],
    stdDev,
    skewness,
    kurtosis,
  };
}

export interface OlsRegressionResult {
  n: number;
  slope: number;
  intercept: number;
  r: number;
  rSquared: number;
  adjustedRSquared: number;
  standardError: number;
  slopeStdError: number;
  interceptStdError: number;
  tStat: number;
  pValueApprox: number;
  fStat: number;
  durbinWatson: number;
  acfLag1: number;
  xStats: SummaryStats;
  yStats: SummaryStats;
  points: { id: string; label: string; x: number; y: number; yHat: number; residual: number }[];
}

/** Smooth two-tailed p-value approximation for t-statistic */
function approxTwoTailedPValue(tAbs: number, df: number): number {
  if (!Number.isFinite(tAbs) || df <= 0) return 1;
  // Normal approximation adjusted for small df
  const z = tAbs * (1 - 1 / (4 * df + 1));
  const t = 1 / (1 + 0.2316419 * z);
  const poly =
    t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  const oneTail = Math.max(0, Math.min(0.5, pdf * poly));
  return Math.min(1, Math.max(0.0001, oneTail * 2));
}

export function computeOlsRegression(
  rows: EkonometricsRow[],
  modelType: 'ols' | 'log_linear' | 'timeseries_acf' = 'ols'
): OlsRegressionResult {
  const valid = rows
    .filter((r) => Number.isFinite(r.x) && Number.isFinite(r.y))
    .map((r) =>
      modelType === 'log_linear' && r.x > 0 && r.y > 0
        ? { ...r, x: Math.log(r.x), y: Math.log(r.y) }
        : r
    );
  const n = valid.length;
  const xs = valid.map((r) => r.x);
  const ys = valid.map((r) => r.y);
  const xStats = computeSummaryStats(xs);
  const yStats = computeSummaryStats(ys);

  if (n < 2) {
    return {
      n,
      slope: 0,
      intercept: yStats.mean,
      r: 0,
      rSquared: 0,
      adjustedRSquared: 0,
      standardError: 0,
      slopeStdError: 0,
      interceptStdError: 0,
      tStat: 0,
      pValueApprox: 1,
      fStat: 0,
      durbinWatson: 2,
      acfLag1: 0,
      xStats,
      yStats,
      points: valid.map((p) => ({ ...p, yHat: yStats.mean, residual: p.y - yStats.mean })),
    };
  }

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const row of valid) {
    const dx = row.x - xStats.mean;
    const dy = row.y - yStats.mean;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }

  const slope = sxx === 0 ? 0 : sxy / sxx;
  const intercept = yStats.mean - slope * xStats.mean;
  const r = sxx === 0 || syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy);
  const rSquared = r * r;
  const adjustedRSquared = n > 2 ? 1 - ((1 - rSquared) * (n - 1)) / (n - 2) : rSquared;

  let sse = 0;
  const points = valid.map((row) => {
    const yHat = intercept + slope * row.x;
    const residual = row.y - yHat;
    sse += residual * residual;
    return { ...row, yHat, residual };
  });

  const df = Math.max(1, n - 2);
  const mse = n > 2 ? sse / df : 0;
  const standardError = Math.sqrt(mse);
  const slopeStdError = sxx > 0 && n > 2 ? Math.sqrt(mse / sxx) : 0;
  const interceptStdError =
    sxx > 0 && n > 2 ? Math.sqrt(mse * (1 / n + (xStats.mean * xStats.mean) / sxx)) : 0;
  const tStat = slopeStdError > 0 ? slope / slopeStdError : 0;
  const pValueApprox = slopeStdError > 0 ? approxTwoTailedPValue(Math.abs(tStat), df) : 1;
  const ssr = Math.max(0, syy - sse);
  const fStat = mse > 0 ? ssr / mse : 0;

  // Durbin-Watson statistic for residual autocorrelation
  let diffSq = 0;
  for (let i = 1; i < points.length; i++) {
    const d = points[i].residual - points[i - 1].residual;
    diffSq += d * d;
  }
  const durbinWatson = sse > 0 ? diffSq / sse : 2;

  // Lag-1 Autocorrelation of Y series (stationarity diagnostic)
  let acfNum = 0;
  for (let i = 1; i < ys.length; i++) {
    acfNum += (ys[i] - yStats.mean) * (ys[i - 1] - yStats.mean);
  }
  const acfLag1 = syy > 0 ? acfNum / syy : 0;

  return {
    n,
    slope,
    intercept,
    r,
    rSquared,
    adjustedRSquared,
    standardError,
    slopeStdError,
    interceptStdError,
    tStat,
    pValueApprox,
    fStat,
    durbinWatson,
    acfLag1,
    xStats,
    yStats,
    points,
  };
}

export interface OlsForecastRow {
  step: number;
  xProjected: number;
  yForecast: number;
  lower95: number;
  upper95: number;
}

export function computeOlsForecast(
  ols: OlsRegressionResult,
  steps = 3
): OlsForecastRow[] {
  if (ols.points.length < 2 || steps <= 0) return [];
  const lastX = ols.points[ols.points.length - 1].x;
  const prevX = ols.points[ols.points.length - 2].x;
  const stepX = lastX - prevX || 1;
  const margin = 1.96 * ols.standardError;
  const out: OlsForecastRow[] = [];
  for (let s = 1; s <= Math.min(12, steps); s++) {
    const xProjected = lastX + stepX * s;
    const yForecast = ols.intercept + ols.slope * xProjected;
    out.push({
      step: s,
      xProjected,
      yForecast,
      lower95: yForecast - margin,
      upper95: yForecast + margin,
    });
  }
  return out;
}

// 3D Wavefront OBJ exporter for VZ Craft
export function exportCraftToObj(data: CraftData): string {
  const lines: string[] = ['# VZ Craft 3D Export (craft.vz.gay)', ''];
  let vertexOffset = 1;

  for (const prim of data.primitives) {
    lines.push(`o ${prim.name.replace(/\s+/g, '_')}`);
    const hx = prim.sx / 2;
    const hy = prim.sy / 2;
    const hz = prim.sz / 2;
    const verts: [number, number, number][] = [
      [prim.x - hx, prim.y - hy, prim.z - hz],
      [prim.x + hx, prim.y - hy, prim.z - hz],
      [prim.x + hx, prim.y + hy, prim.z - hz],
      [prim.x - hx, prim.y + hy, prim.z - hz],
      [prim.x - hx, prim.y - hy, prim.z + hz],
      [prim.x + hx, prim.y - hy, prim.z + hz],
      [prim.x + hx, prim.y + hy, prim.z + hz],
      [prim.x - hx, prim.y + hy, prim.z + hz],
    ];
    for (const [vx, vy, vz] of verts) {
      lines.push(`v ${vx.toFixed(4)} ${vy.toFixed(4)} ${vz.toFixed(4)}`);
    }
    const o = vertexOffset;
    const faces = [
      [o, o + 1, o + 2, o + 3],
      [o + 4, o + 5, o + 6, o + 7],
      [o, o + 1, o + 5, o + 4],
      [o + 2, o + 3, o + 7, o + 6],
      [o, o + 3, o + 7, o + 4],
      [o + 1, o + 2, o + 6, o + 5],
    ];
    for (const f of faces) {
      lines.push(`f ${f.join(' ')}`);
    }
    vertexOffset += 8;
    lines.push('');
  }

  return lines.join('\n');
}

// vCard 3.0 exporter & parser for VZ Contacts
function cleanVcfValue(val: string | undefined): string {
  return String(val ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .trim();
}

function unescapeVcfValue(val: string): string {
  return val
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function sanitizeSafeWebsiteUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-zA-Z0-9][a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return undefined;
}

export function exportContactsToVcf(contacts: ContactEntry[]): string {
  return contacts
    .map((c) => {
      const orgParts = [cleanVcfValue(c.org), cleanVcfValue(c.department)].filter(Boolean);
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${cleanVcfValue(c.name)}`,
        `N:${cleanVcfValue(c.name)};;;;`,
      ];
      if (c.nickname) {
        lines.push(`NICKNAME:${cleanVcfValue(c.nickname)}`);
      }
      if (orgParts.length > 0) {
        lines.push(`ORG:${orgParts.join(';')}`);
      }
      if (c.role) {
        lines.push(`TITLE:${cleanVcfValue(c.role)}`);
      }
      if (c.ssoEmail) {
        lines.push(`EMAIL;TYPE=INTERNET,PREF:${c.ssoEmail.replace(/[\r\n]/g, '').trim()}`);
      }
      if (c.imyMail) {
        lines.push(`EMAIL;TYPE=INTERNET,WORK:${c.imyMail.replace(/[\r\n]/g, '').trim()}`);
      }
      if (c.personalEmail) {
        lines.push(`EMAIL;TYPE=INTERNET,HOME:${c.personalEmail.replace(/[\r\n]/g, '').trim()}`);
      }
      if (c.phone) {
        lines.push(`TEL;TYPE=CELL:${c.phone.replace(/[\r\n]/g, '').trim()}`);
      }
      if (c.workPhone) {
        lines.push(`TEL;TYPE=WORK:${c.workPhone.replace(/[\r\n]/g, '').trim()}`);
      }
      if (
        c.addressStreet ||
        c.addressCity ||
        c.addressRegion ||
        c.addressPostalCode ||
        c.addressCountry
      ) {
        // ADR: PO Box;Extended;Street;City;Region;Postal;Country
        lines.push(
          `ADR;TYPE=HOME:;;${cleanVcfValue(c.addressStreet)};${cleanVcfValue(
            c.addressCity
          )};${cleanVcfValue(c.addressRegion)};${cleanVcfValue(c.addressPostalCode)};${cleanVcfValue(
            c.addressCountry
          )}`
        );
      }
      if (c.birthday && /^\d{4}-\d{2}-\d{2}$/.test(c.birthday.trim())) {
        lines.push(`BDAY:${c.birthday.trim()}`);
      }
      if (c.gender) {
        const gCode =
          c.gender === 'male'
            ? 'M'
            : c.gender === 'female'
            ? 'F'
            : c.gender === 'non_binary'
            ? 'N'
            : c.gender === 'other'
            ? 'O'
            : 'U';
        lines.push(`GENDER:${gCode}`);
        lines.push(`X-GENDER:${c.gender}`);
      }
      const safeUrl = sanitizeSafeWebsiteUrl(c.website);
      if (safeUrl) {
        lines.push(`URL:${safeUrl}`);
      }
      if (c.notes) {
        lines.push(`NOTE:${c.notes.replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').trim()}`);
      }
      lines.push(`CATEGORIES:${cleanVcfValue(c.groupTag || 'VZ Ecosystem')}`);
      lines.push('END:VCARD');
      return lines.join('\r\n');
    })
    .join('\r\n');
}

export function parseVcfContacts(vcfText: string): Omit<ContactEntry, 'id'>[] {
  // Unfold RFC 6350/2426 folded lines (CRLF + space/tab)
  const unfolded = vcfText.replace(/\r?\n[ \t]/g, '');
  const cards = unfolded.split(/END:VCARD/i);
  const parsed: Omit<ContactEntry, 'id'>[] = [];
  for (const raw of cards) {
    if (!/BEGIN:VCARD/i.test(raw)) continue;
    const getField = (prefix: string) => {
      const m = raw.match(new RegExp(`^${prefix}(?:;[^:]*)?:(.+)$`, 'im'));
      return m ? unescapeVcfValue(m[1]) : '';
    };
    const name = getField('FN');
    const emailMatches = Array.from(raw.matchAll(/^EMAIL(?:;([^:]*))?:(.+)$/gim)).map((m) => ({
      params: (m[1] || '').toUpperCase(),
      value: m[2].trim(),
    }));
    const prefEmail =
      emailMatches.find((e) => e.params.includes('PREF'))?.value || emailMatches[0]?.value || '';
    const imyEmail =
      emailMatches.find((e) => e.value.toLowerCase().endsWith('@imy.li'))?.value ||
      emailMatches.find((e) => e.value !== prefEmail && e.params.includes('WORK'))?.value ||
      undefined;
    const personalEmail =
      emailMatches.find(
        (e) => e.value !== prefEmail && e.value !== imyEmail
      )?.value || undefined;

    const telMatches = Array.from(raw.matchAll(/^TEL(?:;([^:]*))?:(.+)$/gim)).map((m) => ({
      params: (m[1] || '').toUpperCase(),
      value: m[2].trim(),
    }));
    const cellPhone =
      telMatches.find((t) => t.params.includes('CELL') || t.params.includes('MOBILE'))?.value ||
      telMatches[0]?.value ||
      undefined;
    const workPhone =
      telMatches.find((t) => t.value !== cellPhone && t.params.includes('WORK'))?.value ||
      telMatches.find((t) => t.value !== cellPhone)?.value ||
      undefined;

    const rawOrg = raw.match(/^ORG(?:;[^:]*)?:(.+)$/im)?.[1] || '';
    const [orgMain, orgDept] = rawOrg.split(';').map((p) => unescapeVcfValue(p));

    const rawAdr = raw.match(/^ADR(?:;[^:]*)?:(.+)$/im)?.[1] || '';
    const adrParts = rawAdr ? rawAdr.split(';').map((p) => unescapeVcfValue(p)) : [];

    const rawBday = getField('BDAY').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
    const birthday = /^\d{4}-\d{2}-\d{2}$/.test(rawBday) ? rawBday : undefined;

    const rawGender = (getField('X-GENDER') || getField('GENDER')).toLowerCase().trim();
    const gender: ContactEntry['gender'] =
      rawGender === 'm' || rawGender === 'male'
        ? 'male'
        : rawGender === 'f' || rawGender === 'female'
        ? 'female'
        : rawGender === 'n' || rawGender === 'non_binary' || rawGender === 'non-binary'
        ? 'non_binary'
        : rawGender === 'o' || rawGender === 'other'
        ? 'other'
        : rawGender === 'u' || rawGender === 'prefer_not_to_say'
        ? 'prefer_not_to_say'
        : undefined;

    if (!name && !prefEmail && !cellPhone) continue;
    parsed.push({
      name: name || prefEmail.split('@')[0] || cellPhone || 'Kontak Baru',
      ssoEmail: prefEmail,
      imyMail: imyEmail,
      personalEmail,
      org: orgMain || 'VZ Ecosystem',
      department: orgDept || undefined,
      role: getField('TITLE') || 'Member',
      nickname: getField('NICKNAME') || undefined,
      phone: cellPhone,
      workPhone,
      birthday,
      gender,
      addressStreet: adrParts[2] || undefined,
      addressCity: adrParts[3] || undefined,
      addressRegion: adrParts[4] || undefined,
      addressPostalCode: adrParts[5] || undefined,
      addressCountry: adrParts[6] || undefined,
      website: sanitizeSafeWebsiteUrl(getField('URL')),
      notes: getField('NOTE') || undefined,
      groupTag: getField('CATEGORIES') || 'Imported',
    });
  }
  return parsed;
}

function escapeSvg(val?: string): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const TRUSTED_BUILTIN_DESIGN_PRESETS = new Set<string>([
  'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#2563EB"/><stop offset="50%" stop-color="#9333EA"/><stop offset="100%" stop-color="#10B981"/></linearGradient></defs><rect width="400" height="300" rx="18" fill="url(#a)"/><circle cx="310" cy="75" r="42" fill="#FDE047" opacity="0.9"/><path d="M0 220 L120 130 L230 210 L310 140 L400 210 L400 300 L0 300 Z" fill="#0F172A" opacity="0.5"/></svg>`
    ),
  'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#F97316"/><stop offset="60%" stop-color="#E11D48"/><stop offset="100%" stop-color="#1E1B4B"/></linearGradient></defs><rect width="400" height="300" rx="18" fill="url(#b)"/><circle cx="200" cy="130" r="56" fill="#FEF08A" opacity="0.88"/><path d="M0 240 L100 150 L210 230 L300 140 L400 230 L400 300 L0 300 Z" fill="#090D16" opacity="0.7"/></svg>`
    ),
  'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 520"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#2563EB"/><stop offset="50%" stop-color="#7C3AED"/><stop offset="100%" stop-color="#10B981"/></linearGradient></defs><rect width="400" height="520" rx="24" fill="url(#g)"/><circle cx="290" cy="120" r="55" fill="#FDE047" opacity="0.9"/><path d="M0 390 L130 250 L240 350 L320 270 L400 350 L400 520 L0 520 Z" fill="#0F172A" opacity="0.55"/><text x="32" y="470" fill="#FFFFFF" font-family="sans-serif" font-size="24" font-weight="bold">VZ Design Studio</text></svg>`
    ),
]);

export function isSafeSvgImageHref(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  return (
    /^data:image\/(png|jpeg|jpg|webp|avif|jxl|gif);base64,/i.test(trimmed) ||
    /^\/api\/assets\/file\/[A-Za-z0-9._-]+$/.test(trimmed) ||
    /^https:\/\//i.test(trimmed)
  );
}

export function isSafeDesignImageHref(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  return isSafeSvgImageHref(trimmed) || TRUSTED_BUILTIN_DESIGN_PRESETS.has(trimmed);
}

function buildDrawPolygonPoints(kind: string, x: number, y: number, w: number, h: number): string {
  const cx = x + w / 2;
  const cy = y + h / 2;
  if (kind === 'diamond') {
    return `${cx},${y} ${x + w},${cy} ${cx},${y + h} ${x},${cy}`;
  }
  if (kind === 'triangle') {
    return `${cx},${y} ${x + w},${y + h} ${x},${y + h}`;
  }
  if (kind === 'star') {
    const outerR = Math.min(Math.abs(w), Math.abs(h)) / 2;
    const innerR = outerR * 0.42;
    const pts: string[] = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const angle = (Math.PI / 5) * i - Math.PI / 2;
      pts.push(`${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`);
    }
    return pts.join(' ');
  }
  return '';
}

export function exportDrawToSvg(data: DrawData): string {
  const els = data.shapes
    .map((s) => {
      const opacity = typeof s.opacity === 'number' ? s.opacity : 1;
      const dashAttr =
        s.dash === 'dashed'
          ? ' stroke-dasharray="8 5"'
          : s.dash === 'dotted'
          ? ' stroke-dasharray="2 5"'
          : '';
      const rot = s.rotation
        ? ` transform="rotate(${s.rotation} ${(s.x + s.w / 2).toFixed(1)} ${(s.y + s.h / 2).toFixed(1)})"`
        : '';

      if (s.kind === 'path' && Array.isArray(s.points) && s.points.length > 0) {
        const d = s.points
          .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
          .join(' ');
        return `  <path d="${d}" fill="none" stroke="${escapeSvg(s.stroke)}" stroke-width="${s.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}"${dashAttr}${rot} />`;
      }
      if (s.kind === 'ellipse') {
        return `  <ellipse cx="${s.x + s.w / 2}" cy="${s.y + s.h / 2}" rx="${Math.abs(s.w / 2)}" ry="${Math.abs(s.h / 2)}" fill="${escapeSvg(s.fill)}" stroke="${escapeSvg(s.stroke)}" stroke-width="${s.strokeWidth}" opacity="${opacity}"${dashAttr}${rot} />`;
      }
      if (s.kind === 'line' || s.kind === 'arrow') {
        const marker = s.kind === 'arrow' ? ' marker-end="url(#vz-draw-arrow)"' : '';
        return `  <line x1="${s.x}" y1="${s.y}" x2="${s.x + s.w}" y2="${s.y + s.h}" stroke="${escapeSvg(s.stroke)}" stroke-width="${s.strokeWidth}" stroke-linecap="round" opacity="${opacity}"${dashAttr}${marker}${rot} />`;
      }
      if (s.kind === 'diamond' || s.kind === 'triangle' || s.kind === 'star') {
        const pts = buildDrawPolygonPoints(s.kind, s.x, s.y, s.w, s.h);
        return `  <polygon points="${pts}" fill="${escapeSvg(s.fill)}" stroke="${escapeSvg(s.stroke)}" stroke-width="${s.strokeWidth}" opacity="${opacity}"${dashAttr}${rot} />`;
      }
      if (s.kind === 'cylinder') {
        const rx = Math.abs(s.w / 2);
        const ry = Math.min(16, Math.abs(s.h) * 0.22);
        const cx = s.x + s.w / 2;
        return `  <g opacity="${opacity}"${rot}><rect x="${s.x}" y="${s.y + ry}" width="${s.w}" height="${Math.max(4, s.h - ry * 2)}" fill="${escapeSvg(s.fill)}" stroke="${escapeSvg(s.stroke)}" stroke-width="${s.strokeWidth}"${dashAttr} /><ellipse cx="${cx}" cy="${s.y + s.h - ry}" rx="${rx}" ry="${ry}" fill="${escapeSvg(s.fill)}" stroke="${escapeSvg(s.stroke)}" stroke-width="${s.strokeWidth}" /><ellipse cx="${cx}" cy="${s.y + ry}" rx="${rx}" ry="${ry}" fill="${escapeSvg(s.fill)}" stroke="${escapeSvg(s.stroke)}" stroke-width="${s.strokeWidth}" /></g>`;
      }
      if (s.kind === 'callout') {
        const bodyH = Math.max(24, s.h - 14);
        return `  <g opacity="${opacity}"${rot}><rect x="${s.x}" y="${s.y}" width="${s.w}" height="${bodyH}" rx="10" fill="${escapeSvg(s.fill)}" stroke="${escapeSvg(s.stroke)}" stroke-width="${s.strokeWidth}"${dashAttr} /><polygon points="${s.x + 22},${s.y + bodyH} ${s.x + 38},${s.y + bodyH} ${s.x + 18},${s.y + s.h}" fill="${escapeSvg(s.fill)}" stroke="${escapeSvg(s.stroke)}" stroke-width="${s.strokeWidth}" />${s.text ? `<text x="${s.x + s.w / 2}" y="${s.y + bodyH / 2 + 5}" text-anchor="middle" fill="${escapeSvg(s.stroke)}" font-family="Plus Jakarta Sans, sans-serif" font-size="${s.fontSize || 14}" font-weight="600">${escapeSvg(s.text)}</text>` : ''}</g>`;
      }
      if (s.kind === 'text') {
        const fs = s.fontSize || 18;
        return `  <text x="${s.x}" y="${s.y + fs}" fill="${escapeSvg(s.stroke)}" font-family="Plus Jakarta Sans, sans-serif" font-size="${fs}" font-weight="600" opacity="${opacity}"${rot}>${escapeSvg(s.text || 'Label')}</text>`;
      }
      return `  <g opacity="${opacity}"${rot}><rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="8" fill="${escapeSvg(s.fill)}" stroke="${escapeSvg(s.stroke)}" stroke-width="${s.strokeWidth}"${dashAttr} />${s.text ? `<text x="${s.x + s.w / 2}" y="${s.y + s.h / 2 + 5}" text-anchor="middle" fill="${escapeSvg(s.stroke)}" font-family="Plus Jakarta Sans, sans-serif" font-size="${s.fontSize || 14}" font-weight="600">${escapeSvg(s.text)}</text>` : ''}</g>`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${data.width} ${data.height}" width="${data.width}" height="${data.height}">\n  <defs><marker id="vz-draw-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="context-stroke" /></marker></defs>\n  <rect width="100%" height="100%" fill="${escapeSvg(data.background || '#FFFFFF')}" />\n${els}\n</svg>`;
}

export function exportDesignToSvg(data: DesignData): string {
  const els = data.layers
    .map((l) => {
      const rot = l.rotation
        ? ` transform="rotate(${l.rotation} ${(l.x + l.w / 2).toFixed(1)} ${(l.y + l.h / 2).toFixed(1)})"`
        : '';
      const fontStack =
        l.fontFamily === 'mono'
          ? 'JetBrains Mono, monospace'
          : l.fontFamily === 'serif'
          ? 'Georgia, serif'
          : 'Plus Jakarta Sans, sans-serif';
      const weight = l.fontWeight === 'normal' ? '400' : l.fontWeight === 'semibold' ? '600' : '700';

      if (l.kind === 'rect') {
        return `  <rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" rx="${l.radius ?? 0}" fill="${escapeSvg(l.fill)}" opacity="${l.opacity}"${rot} />`;
      }
      if (l.kind === 'circle') {
        return `  <ellipse cx="${l.x + l.w / 2}" cy="${l.y + l.h / 2}" rx="${Math.abs(l.w / 2)}" ry="${Math.abs(l.h / 2)}" fill="${escapeSvg(l.fill)}" opacity="${l.opacity}"${rot} />`;
      }
      if (l.kind === 'badge') {
        const fs = l.fontSize || 13;
        return `  <g opacity="${l.opacity}"${rot}><rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" rx="${l.radius ?? 999}" fill="${escapeSvg(l.fill)}" /><text x="${l.x + l.w / 2}" y="${l.y + l.h / 2 + fs * 0.35}" text-anchor="middle" fill="${escapeSvg(l.textColor || '#FFFFFF')}" font-family="JetBrains Mono, monospace" font-size="${fs}" font-weight="700">${escapeSvg(l.text || l.name)}</text></g>`;
      }
      if (l.kind === 'line') {
        return `  <line x1="${l.x}" y1="${l.y}" x2="${l.x + l.w}" y2="${l.y + l.h}" stroke="${escapeSvg(l.stroke || l.fill)}" stroke-width="${l.strokeWidth || 3}" stroke-linecap="round" opacity="${l.opacity}"${rot} />`;
      }
      if (l.kind === 'image' && isSafeSvgImageHref(l.imageUrl)) {
        const f = l.filters;
        const filterStyle = f
          ? ` style="filter: brightness(${f.brightness}%) contrast(${f.contrast}%) saturate(${f.saturate}%) grayscale(${f.grayscale}%) sepia(${f.sepia}%) blur(${f.blur}px) hue-rotate(${f.hueRotate}deg)"`
          : '';
        return `  <image href="${escapeSvg(l.imageUrl!)}" x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" preserveAspectRatio="xMidYMid slice" opacity="${l.opacity}"${filterStyle}${rot} />`;
      }
      return `  <text x="${l.x}" y="${l.y + (l.fontSize || 28)}" fill="${escapeSvg(l.textColor || l.fill)}" font-family="${fontStack}" font-size="${l.fontSize || 28}" font-weight="${weight}" opacity="${l.opacity}"${rot}>${escapeSvg(l.text || l.name)}</text>`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${data.width} ${data.height}" width="${data.width}" height="${data.height}">\n  <rect width="100%" height="100%" fill="${escapeSvg(data.background)}" />\n${els}\n</svg>`;
}

export function exportMotionToAnimatedSvg(data: MotionData): string {
  const dur = `${Math.max(0.5, data.durationSec)}s`;
  const els = data.tracks
    .map((t) => {
      const rx = t.shape === 'circle' ? t.size / 2 : t.shape === 'pill' ? 16 : 6;
      return `  <g>
    <rect x="${-t.size / 2}" y="${-t.size / 2}" width="${t.size}" height="${t.size}" rx="${rx}" fill="${escapeSvg(t.color)}">
      <animate attributeName="opacity" values="${t.startOpacity};${t.endOpacity};${t.startOpacity}" dur="${dur}" repeatCount="indefinite" />
    </rect>
    <animateTransform attributeName="transform" type="translate" values="${t.startX} ${t.startY};${t.endX} ${t.endY};${t.startX} ${t.startY}" dur="${dur}" repeatCount="indefinite" />
  </g>`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 360" width="720" height="360">\n  <rect width="100%" height="100%" fill="${escapeSvg(data.background)}" />\n${els}\n</svg>`;
}
