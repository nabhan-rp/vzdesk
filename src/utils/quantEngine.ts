import type {
  ContactEntry,
  CraftData,
  DesignData,
  DrawData,
  EkonometricsRow,
  MetricsChartConfig,
  MetricsPoint,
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

const KNOWN_MATH_FUNCTIONS = new Set([
  'sin',
  'cos',
  'tan',
  'sec',
  'csc',
  'cot',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'sqrt',
  'cbrt',
  'root',
  'abs',
  'sign',
  'log',
  'log10',
  'log2',
  'ln',
  'exp',
  'floor',
  'ceil',
  'round',
  'trunc',
  'pow',
  'fact',
  'factorial',
  'mod',
  'gcd',
  'lcm',
  'ncr',
  'npr',
  'hypot',
  'deg',
  'rad',
  'min',
  'max',
  'sum',
  'mean',
  'avg',
  'median',
  'stdev',
  'variance',
]);

function tokenizeMath(input: string): Token[] {
  const rawTokens: Token[] = [];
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
      // Support scientific notation e.g. 1.5e-4 or 6.02e23 when followed by digits
      if (
        i < input.length &&
        (input[i] === 'e' || input[i] === 'E') &&
        ((i + 1 < input.length && /[0-9]/.test(input[i + 1])) ||
          (i + 2 < input.length && (input[i + 1] === '+' || input[i + 1] === '-') && /[0-9]/.test(input[i + 2])))
      ) {
        numStr += input[i++];
        if (input[i] === '+' || input[i] === '-') {
          numStr += input[i++];
        }
        while (i < input.length && /[0-9]/.test(input[i])) {
          numStr += input[i++];
        }
      }
      rawTokens.push({ type: 'num', value: Number(numStr) });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) {
        id += input[i++];
      }
      rawTokens.push({ type: 'ident', value: id.toLowerCase() });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^' || ch === '%') {
      rawTokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '×' || ch === '⋅') {
      rawTokens.push({ type: 'op', value: '*' });
      i++;
      continue;
    }
    if (ch === '÷') {
      rawTokens.push({ type: 'op', value: '/' });
      i++;
      continue;
    }
    if (ch === '(') {
      rawTokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      rawTokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      rawTokens.push({ type: 'comma' });
      i++;
      continue;
    }
    throw new Error(`Unexpected token "${ch}"`);
  }

  // Insert implicit multiplication '*' where mathematically standard:
  // e.g. 2x -> 2*x, 2(x+1) -> 2*(x+1), (x+1)(x-1) -> (x+1)*(x-1), 3sin(x) -> 3*sin(x), x(x+1) -> x*(x+1)
  const tokens: Token[] = [];
  for (let idx = 0; idx < rawTokens.length; idx++) {
    const curr = rawTokens[idx];
    tokens.push(curr);
    const next = rawTokens[idx + 1];
    if (!next) continue;

    const isCurrNumOrRparen = curr.type === 'num' || curr.type === 'rparen';
    const isNextIdentOrLparenOrNum =
      next.type === 'ident' || next.type === 'lparen' || (curr.type === 'rparen' && next.type === 'num');

    if (isCurrNumOrRparen && isNextIdentOrLparenOrNum) {
      tokens.push({ type: 'op', value: '*' });
      continue;
    }

    // Variable/constant identifier followed by '(' or number (when identifier is NOT a known function)
    if (
      curr.type === 'ident' &&
      !KNOWN_MATH_FUNCTIONS.has(curr.value) &&
      (next.type === 'lparen' || next.type === 'num' || next.type === 'ident')
    ) {
      tokens.push({ type: 'op', value: '*' });
    }
  }
  return tokens;
}

const MATH_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
  phi: (1 + Math.sqrt(5)) / 2,
  g: 9.80665,
  c: 299792458,
  r_gas: 8.314462618,
  na: 6.02214076e23,
  k_b: 1.380649e-23,
  h_planck: 6.62607015e-34,
};

function factorialInt(nRaw: number): number {
  const n = Math.floor(nRaw);
  if (n < 0 || n > 170) throw new Error('Factorial domain 0..170');
  let res = 1;
  for (let k = 2; k <= n; k++) res *= k;
  return res;
}

function gcdPair(aRaw: number, bRaw: number): number {
  let a = Math.abs(Math.round(aRaw));
  let b = Math.abs(Math.round(bRaw));
  while (b !== 0) {
    const t = b;
    b = a % b;
    a = t;
  }
  return a;
}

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
    case 'sec':
      return 1 / Math.cos(toRad(a));
    case 'csc':
      return 1 / Math.sin(toRad(a));
    case 'cot':
      return 1 / Math.tan(toRad(a));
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
    case 'root': {
      const deg = args[1] ?? 2;
      if (deg === 0) throw new Error('Root degree cannot be zero');
      return Math.pow(a, 1 / deg);
    }
    case 'abs':
      return Math.abs(a);
    case 'sign':
      return Math.sign(a);
    case 'log':
      if (args.length >= 2 && args[1] !== undefined) {
        if (args[1] <= 0 || args[1] === 1) throw new Error('Invalid log base');
        return Math.log(a) / Math.log(args[1]);
      }
      return Math.log10(a);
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
      return args.length >= 2 ? Number(a.toFixed(Math.max(0, Math.min(12, Math.floor(args[1]))))) : Math.round(a);
    case 'trunc':
      return Math.trunc(a);
    case 'deg':
      return (a * 180) / Math.PI;
    case 'rad':
      return (a * Math.PI) / 180;
    case 'pow':
      return Math.pow(a, args[1] ?? 1);
    case 'mod': {
      const m = args[1] ?? 1;
      if (m === 0) throw new Error('Modulo by zero');
      return ((a % m) + m) % m;
    }
    case 'gcd':
      return args.reduce((acc, v) => gcdPair(acc, v), Math.abs(Math.round(a)));
    case 'lcm':
      return args.reduce((acc, v) => {
        const g = gcdPair(acc, v);
        return g === 0 ? 0 : Math.abs(Math.round(acc * v)) / g;
      }, Math.abs(Math.round(a)));
    case 'fact':
    case 'factorial':
      return factorialInt(a);
    case 'ncr': {
      const n = Math.floor(a);
      const r = Math.floor(args[1] ?? 0);
      if (r < 0 || n < 0 || r > n) return 0;
      return Math.round(factorialInt(n) / (factorialInt(r) * factorialInt(n - r)));
    }
    case 'npr': {
      const n = Math.floor(a);
      const r = Math.floor(args[1] ?? 0);
      if (r < 0 || n < 0 || r > n) return 0;
      return Math.round(factorialInt(n) / factorialInt(n - r));
    }
    case 'hypot':
      return Math.hypot(...args);
    case 'min':
      return Math.min(...args);
    case 'max':
      return Math.max(...args);
    case 'sum':
      return args.reduce((acc, v) => acc + v, 0);
    case 'mean':
    case 'avg':
      return args.length ? args.reduce((acc, v) => acc + v, 0) / args.length : 0;
    case 'median': {
      if (!args.length) return 0;
      const sorted = [...args].sort((x, y) => x - y);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    }
    case 'variance': {
      if (args.length <= 1) return 0;
      const m = args.reduce((acc, v) => acc + v, 0) / args.length;
      return args.reduce((acc, v) => acc + (v - m) ** 2, 0) / (args.length - 1);
    }
    case 'stdev': {
      if (args.length <= 1) return 0;
      const m = args.reduce((acc, v) => acc + v, 0) / args.length;
      return Math.sqrt(args.reduce((acc, v) => acc + (v - m) ** 2, 0) / (args.length - 1));
    }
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
      let left = parseUnary();
      while (
        peek()?.type === 'op' &&
        ((peek() as { value: string }).value === '*' ||
          (peek() as { value: string }).value === '/' ||
          (peek() as { value: string }).value === '%')
      ) {
        const op = (consume() as { type: 'op'; value: '*' | '/' | '%' }).value;
        const right = parseUnary();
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

    // Standard math precedence: unary minus binds looser than exponentiation (-2^2 = -4, while 2^-3 = 0.125)
    function parseUnary(): number {
      if (peek()?.type === 'op' && (peek() as { value: string }).value === '-') {
        consume();
        return -parseUnary();
      }
      if (peek()?.type === 'op' && (peek() as { value: string }).value === '+') {
        consume();
        return parseUnary();
      }
      return parsePower();
    }

    function parsePower(): number {
      const base = parsePrimary();
      if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
        consume();
        const exp = parseUnary();
        return Math.pow(base, exp);
      }
      return base;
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

// ============================================================================
// VZ MATH SOLVERS: QUADRATIC EQUATIONS, NUMERICAL ROOTS, MATRICES & STATS
// ============================================================================

export interface QuadraticSolution {
  valid: boolean;
  a: number;
  b: number;
  c: number;
  discriminant: number;
  nature: 'two_real' | 'one_real' | 'complex_conjugate' | 'linear' | 'degenerate';
  root1: string;
  root2: string;
  realRoots: number[];
  vertexX: number;
  vertexY: number;
  axisOfSymmetry: number;
}

export function solveQuadraticEquation(a: number, b: number, c: number): QuadraticSolution {
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) {
    return {
      valid: false,
      a,
      b,
      c,
      discriminant: 0,
      nature: 'degenerate',
      root1: 'N/A',
      root2: 'N/A',
      realRoots: [],
      vertexX: 0,
      vertexY: 0,
      axisOfSymmetry: 0,
    };
  }
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) < 1e-12) {
      return {
        valid: false,
        a,
        b,
        c,
        discriminant: 0,
        nature: 'degenerate',
        root1: 'N/A',
        root2: 'N/A',
        realRoots: [],
        vertexX: 0,
        vertexY: c,
        axisOfSymmetry: 0,
      };
    }
    const r = -c / b;
    return {
      valid: true,
      a,
      b,
      c,
      discriminant: b * b,
      nature: 'linear',
      root1: r.toFixed(6).replace(/\.?0+$/, ''),
      root2: '— (Linear)',
      realRoots: [r],
      vertexX: r,
      vertexY: 0,
      axisOfSymmetry: r,
    };
  }

  const disc = b * b - 4 * a * c;
  const vx = -b / (2 * a);
  const vy = a * vx * vx + b * vx + c;

  if (disc > 1e-12) {
    const sqrtD = Math.sqrt(disc);
    const r1 = (-b + sqrtD) / (2 * a);
    const r2 = (-b - sqrtD) / (2 * a);
    return {
      valid: true,
      a,
      b,
      c,
      discriminant: disc,
      nature: 'two_real',
      root1: r1.toFixed(6).replace(/\.?0+$/, ''),
      root2: r2.toFixed(6).replace(/\.?0+$/, ''),
      realRoots: [r1, r2],
      vertexX: vx,
      vertexY: vy,
      axisOfSymmetry: vx,
    };
  }
  if (Math.abs(disc) <= 1e-12) {
    const r = -b / (2 * a);
    const fmt = r.toFixed(6).replace(/\.?0+$/, '');
    return {
      valid: true,
      a,
      b,
      c,
      discriminant: 0,
      nature: 'one_real',
      root1: fmt,
      root2: fmt,
      realRoots: [r],
      vertexX: vx,
      vertexY: vy,
      axisOfSymmetry: vx,
    };
  }

  const realPart = -b / (2 * a);
  const imagPart = Math.sqrt(-disc) / Math.abs(2 * a);
  const rFmt = realPart.toFixed(4).replace(/\.?0+$/, '');
  const iFmt = imagPart.toFixed(4).replace(/\.?0+$/, '');
  return {
    valid: true,
    a,
    b,
    c,
    discriminant: disc,
    nature: 'complex_conjugate',
    root1: `${rFmt} + ${iFmt}i`,
    root2: `${rFmt} - ${iFmt}i`,
    realRoots: [],
    vertexX: vx,
    vertexY: vy,
    axisOfSymmetry: vx,
  };
}

export function findNumericalRoot(
  expr: string,
  initialGuess = 1,
  vars: Record<string, number> = {},
  angleUnit: 'rad' | 'deg' = 'rad'
): { ok: true; root: number; fAtRoot: number; iterations: number } | { ok: false; error: string } {
  let x = Number.isFinite(initialGuess) ? initialGuess : 1;
  const maxIter = 60;
  const tol = 1e-9;

  for (let iter = 1; iter <= maxIter; iter++) {
    const fx = evaluateScientificExpr(expr, { ...vars, x }, angleUnit);
    if (!fx.ok) return fx;
    if (Math.abs(fx.value) <= tol) {
      return { ok: true, root: Number(x.toFixed(8)), fAtRoot: fx.value, iterations: iter };
    }
    const dfx = numericalDerivative(expr, x, vars, angleUnit);
    if (!dfx.ok) return dfx;
    if (Math.abs(dfx.value) < 1e-12) {
      x += 0.37; // Perturb away from stationary point
      continue;
    }
    const nextX = x - fx.value / dfx.value;
    if (!Number.isFinite(nextX)) {
      return { ok: false, error: 'Diverged during root search' };
    }
    if (Math.abs(nextX - x) <= tol) {
      const fCheck = evaluateScientificExpr(expr, { ...vars, x: nextX }, angleUnit);
      return {
        ok: true,
        root: Number(nextX.toFixed(8)),
        fAtRoot: fCheck.ok ? fCheck.value : 0,
        iterations: iter,
      };
    }
    x = nextX;
  }
  const finalCheck = evaluateScientificExpr(expr, { ...vars, x }, angleUnit);
  if (finalCheck.ok && Math.abs(finalCheck.value) < 1e-4) {
    return { ok: true, root: Number(x.toFixed(6)), fAtRoot: finalCheck.value, iterations: maxIter };
  }
  return { ok: false, error: 'No real root converged near initial guess' };
}

/**
 * Solves a square linear system A * x = b via Gaussian elimination with partial pivoting.
 */
export function solveLinearSystemGauss(A: number[][], b: number[]): number[] | null {
  const n = A.length;
  if (n === 0 || b.length !== n) return null;
  const aug = A.map((row, i) => [...row.slice(0, n), b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r][col]) > maxVal) {
        maxVal = Math.abs(aug[r][col]);
        pivotRow = r;
      }
    }
    if (maxVal < 1e-11) return null;
    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }
    const pivot = aug[col][col];
    for (let j = col; j <= n; j++) {
      aug[col][j] /= pivot;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let j = col; j <= n; j++) {
        aug[r][j] -= factor * aug[col][j];
      }
    }
  }
  return aug.map((row) => row[n]);
}

export function invertSquareMatrix(A: number[][]): number[][] | null {
  const n = A.length;
  if (n === 0) return null;
  const cols: number[][] = [];
  for (let j = 0; j < n; j++) {
    const e = Array.from({ length: n }, (_, idx) => (idx === j ? 1 : 0));
    const colSol = solveLinearSystemGauss(A, e);
    if (!colSol) return null;
    cols.push(colSol);
  }
  return Array.from({ length: n }, (_, r) => cols.map((c) => c[r]));
}

export interface MatrixComputationResult {
  size: number;
  determinant: number;
  trace: number;
  transpose: number[][];
  inverse: number[][] | null;
  productAB: number[][] | null;
  systemSolutionX: number[] | null;
}

export function computeMatrixOperations(
  matrixA: number[][],
  matrixB?: number[][],
  vectorB?: number[]
): MatrixComputationResult {
  const n = matrixA.length;
  const trace = matrixA.reduce((acc, row, idx) => acc + (row[idx] || 0), 0);
  const transpose = Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (__, c) => matrixA[c]?.[r] ?? 0)
  );

  let determinant = 0;
  if (n === 2) {
    determinant =
      (matrixA[0]?.[0] || 0) * (matrixA[1]?.[1] || 0) -
      (matrixA[0]?.[1] || 0) * (matrixA[1]?.[0] || 0);
  } else if (n === 3) {
    const a = matrixA[0]?.[0] || 0;
    const b = matrixA[0]?.[1] || 0;
    const c = matrixA[0]?.[2] || 0;
    const d = matrixA[1]?.[0] || 0;
    const e = matrixA[1]?.[1] || 0;
    const f = matrixA[1]?.[2] || 0;
    const g = matrixA[2]?.[0] || 0;
    const h = matrixA[2]?.[1] || 0;
    const k = matrixA[2]?.[2] || 0;
    determinant = a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g);
  }

  const inverse = Math.abs(determinant) > 1e-11 ? invertSquareMatrix(matrixA) : null;
  const productAB =
    matrixB && matrixB.length === n
      ? Array.from({ length: n }, (_, r) =>
          Array.from({ length: n }, (__, c) =>
            Array.from({ length: n }, (___, m) => (matrixA[r]?.[m] || 0) * (matrixB[m]?.[c] || 0)).reduce(
              (acc, v) => acc + v,
              0
            )
          )
        )
      : null;
  const systemSolutionX =
    vectorB && vectorB.length === n ? solveLinearSystemGauss(matrixA, vectorB) : null;

  return {
    size: n,
    determinant,
    trace,
    transpose,
    inverse,
    productAB,
    systemSolutionX,
  };
}

export interface DescriptiveStatsSummary {
  count: number;
  sum: number;
  mean: number;
  median: number;
  min: number;
  max: number;
  range: number;
  variance: number;
  stdev: number;
  q1: number;
  q3: number;
  iqr: number;
  skewness: number;
  kurtosis: number;
}

export function computeDescriptiveStatsList(values: number[]): DescriptiveStatsSummary {
  const clean = values.filter((v) => Number.isFinite(v));
  const n = clean.length;
  if (n === 0) {
    return {
      count: 0,
      sum: 0,
      mean: 0,
      median: 0,
      min: 0,
      max: 0,
      range: 0,
      variance: 0,
      stdev: 0,
      q1: 0,
      q3: 0,
      iqr: 0,
      skewness: 0,
      kurtosis: 0,
    };
  }
  const sorted = [...clean].sort((a, b) => a - b);
  const sum = clean.reduce((acc, v) => acc + v, 0);
  const mean = sum / n;
  const quantile = (q: number) => {
    const pos = (sorted.length - 1) * q;
    const base = Math.floor(pos);
    const rest = pos - base;
    return sorted[base + 1] !== undefined
      ? sorted[base] + rest * (sorted[base + 1] - sorted[base])
      : sorted[base];
  };
  const median = quantile(0.5);
  const q1 = quantile(0.25);
  const q3 = quantile(0.75);
  const variance =
    n > 1 ? clean.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (n - 1) : 0;
  const stdev = Math.sqrt(variance);
  const popStd = Math.sqrt(clean.reduce((acc, v) => acc + (v - mean) ** 2, 0) / n) || 1;
  const skewness =
    n >= 3 ? clean.reduce((acc, v) => acc + ((v - mean) / popStd) ** 3, 0) / n : 0;
  const kurtosis =
    n >= 4 ? clean.reduce((acc, v) => acc + ((v - mean) / popStd) ** 4, 0) / n : 3;

  return {
    count: n,
    sum,
    mean,
    median,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    range: sorted[sorted.length - 1] - sorted[0],
    variance,
    stdev,
    q1,
    q3,
    iqr: q3 - q1,
    skewness,
    kurtosis,
  };
}

// ============================================================================
// VZ EKONOMETRICS: MULTIPLE OLS (MULTI-X), CLASSICAL ASSUMPTION TESTS & ARIMA/MA
// ============================================================================

export interface MultipleOlsCoefficient {
  name: string;
  beta: number;
  stdErr: number;
  tStat: number;
  pValue: number;
}

export interface MultipleOlsResult {
  n: number;
  k: number;
  coefficients: MultipleOlsCoefficient[];
  r2: number;
  adjR2: number;
  fStat: number;
  stdErr: number;
  fittedValues: number[];
  residuals: number[];
}

function approxTwoTailedNormalPValue(tAbs: number): number {
  const z = Math.abs(tAbs);
  // Error function approximation for normal two-tailed p-value
  const t = 1 / (1 + 0.2316419 * z);
  const d = 0.3989422804 * Math.exp((-z * z) / 2);
  const p =
    d *
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return Math.max(0, Math.min(1, 2 * p));
}

export function computeMultipleOlsRegression(
  rows: EkonometricsRow[],
  predictors: ('x' | 'x2' | 'x3')[] = ['x', 'x2'],
  labels: { x?: string; x2?: string; x3?: string } = {}
): MultipleOlsResult {
  const n = rows.length;
  const activePreds = predictors.length > 0 ? predictors : (['x'] as const);
  const k = activePreds.length;

  if (n <= k + 1) {
    return {
      n,
      k,
      coefficients: [],
      r2: 0,
      adjR2: 0,
      fStat: 0,
      stdErr: 0,
      fittedValues: rows.map((r) => r.y),
      residuals: rows.map(() => 0),
    };
  }

  // Design matrix X with intercept column 1
  const X = rows.map((r) => [
    1,
    ...activePreds.map((key) => {
      if (key === 'x') return Number(r.x) || 0;
      if (key === 'x2') return Number(r.x2 ?? 0) || 0;
      return Number(r.x3 ?? 0) || 0;
    }),
  ]);
  const Y = rows.map((r) => Number(r.y) || 0);
  const p = k + 1;

  // Compute X^T X and X^T Y
  const XtX = Array.from({ length: p }, (_, i) =>
    Array.from({ length: p }, (__, j) => {
      let s = 0;
      for (let r = 0; r < n; r++) s += X[r][i] * X[r][j];
      if (i === j && i > 0) s += 1e-10; // Tiny ridge guard against exact collinearity
      return s;
    })
  );
  const XtY = Array.from({ length: p }, (_, i) => {
    let s = 0;
    for (let r = 0; r < n; r++) s += X[r][i] * Y[r];
    return s;
  });

  const betas = solveLinearSystemGauss(XtX, XtY) || Array.from({ length: p }, () => 0);
  const XtXInv = invertSquareMatrix(XtX);

  const fittedValues = X.map((row) =>
    row.reduce((acc, xVal, idx) => acc + xVal * (betas[idx] || 0), 0)
  );
  const residuals = Y.map((yVal, idx) => yVal - fittedValues[idx]);

  const meanY = Y.reduce((acc, v) => acc + v, 0) / n;
  const ssTot = Y.reduce((acc, v) => acc + (v - meanY) ** 2, 0);
  const ssRes = residuals.reduce((acc, u) => acc + u * u, 0);
  const r2 = ssTot > 0 ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : 0;
  const dof = Math.max(1, n - p);
  const adjR2 = n > p ? 1 - ((1 - r2) * (n - 1)) / dof : r2;
  const sigma2 = ssRes / dof;
  const stdErr = Math.sqrt(sigma2);
  const fStat =
    k > 0 && 1 - r2 > 1e-12 ? (r2 / k) / ((1 - r2) / dof) : 0;

  const predNames = [
    'Intercept (β₀)',
    ...activePreds.map((key, idx) => {
      if (key === 'x') return labels.x || `X₁ (β₁)`;
      if (key === 'x2') return labels.x2 || `X₂ (β₂)`;
      return labels.x3 || `X₃ (β_${idx + 1})`;
    }),
  ];

  const coefficients: MultipleOlsCoefficient[] = betas.map((beta, idx) => {
    const varBeta = XtXInv ? Math.max(0, sigma2 * (XtXInv[idx]?.[idx] || 0)) : 0;
    const se = Math.sqrt(varBeta);
    const tStat = se > 1e-12 ? beta / se : 0;
    return {
      name: predNames[idx] || `β_${idx}`,
      beta,
      stdErr: se,
      tStat,
      pValue: approxTwoTailedNormalPValue(tStat),
    };
  });

  return {
    n,
    k,
    coefficients,
    r2,
    adjR2,
    fStat,
    stdErr,
    fittedValues,
    residuals,
  };
}

export interface VifDiagnosticItem {
  variable: string;
  r2Aux: number;
  vif: number;
  status: 'safe' | 'moderate' | 'high';
}

export interface ClassicalAssumptionDiagnostics {
  jarqueBera: {
    skewness: number;
    kurtosis: number;
    jbStat: number;
    pValue: number;
    isNormal: boolean;
  };
  breuschPagan: {
    lmStat: number;
    auxR2: number;
    pValue: number;
    isHomoskedastic: boolean;
  };
  durbinWatson: {
    dwStat: number;
    interpretation: 'positive_autocorr' | 'no_autocorr' | 'negative_autocorr';
  };
  vifList: VifDiagnosticItem[];
}

export function computeClassicalAssumptionTests(
  rows: EkonometricsRow[],
  residuals: number[],
  predictors: ('x' | 'x2' | 'x3')[] = ['x'],
  labels: { x?: string; x2?: string; x3?: string } = {}
): ClassicalAssumptionDiagnostics {
  const n = residuals.length;
  const stats = computeDescriptiveStatsList(residuals);

  // 1. Jarque-Bera Normality Test: JB = (n/6) * (S^2 + (K - 3)^2 / 4)
  const jbStat =
    n >= 3
      ? (n / 6) * (stats.skewness ** 2 + ((stats.kurtosis - 3) ** 2) / 4)
      : 0;
  // Exact survival function for Chi-Square with df = 2 is exp(-x / 2)
  const jbPValue = Math.exp(-jbStat / 2);
  const isNormal = jbStat < 5.991; // 5% critical value for Chi-Sq(2)

  // 2. Breusch-Pagan Test: regress squared residuals u_i^2 on predictors X
  const uSqRows: EkonometricsRow[] = rows.map((r, idx) => ({
    ...r,
    y: (residuals[idx] || 0) ** 2,
  }));
  const auxOls = computeMultipleOlsRegression(uSqRows, predictors, labels);
  const lmStat = n * auxOls.r2;
  const bpPValue = Math.exp(-lmStat / 2);
  const isHomoskedastic = lmStat < 3.841 * Math.max(1, predictors.length);

  // 3. Durbin-Watson d statistic
  let dwNum = 0;
  let dwDen = 0;
  for (let i = 0; i < n; i++) {
    dwDen += residuals[i] ** 2;
    if (i > 0) {
      dwNum += (residuals[i] - residuals[i - 1]) ** 2;
    }
  }
  const dwStat = dwDen > 0 ? dwNum / dwDen : 2;
  const interpretation =
    dwStat < 1.5
      ? 'positive_autocorr'
      : dwStat > 2.5
      ? 'negative_autocorr'
      : 'no_autocorr';

  // 4. VIF (Variance Inflation Factor) across active predictors
  const getVal = (r: EkonometricsRow, key: 'x' | 'x2' | 'x3') =>
    key === 'x' ? r.x : key === 'x2' ? Number(r.x2 ?? 0) : Number(r.x3 ?? 0);
  const getLabel = (key: 'x' | 'x2' | 'x3') =>
    key === 'x' ? labels.x || 'X₁' : key === 'x2' ? labels.x2 || 'X₂' : labels.x3 || 'X₃';

  const vifList: VifDiagnosticItem[] = predictors.map((targetKey) => {
    const others = predictors.filter((k) => k !== targetKey);
    if (others.length === 0) {
      return {
        variable: getLabel(targetKey),
        r2Aux: 0,
        vif: 1,
        status: 'safe',
      };
    }
    const auxRows: EkonometricsRow[] = rows.map((r) => ({
      id: r.id,
      label: r.label,
      y: getVal(r, targetKey),
      x: getVal(r, others[0]),
      x2: others[1] ? getVal(r, others[1]) : 0,
    }));
    const auxPreds: ('x' | 'x2')[] = others.length > 1 ? ['x', 'x2'] : ['x'];
    const res = computeMultipleOlsRegression(auxRows, auxPreds);
    const r2Aux = Math.min(0.999, Math.max(0, res.r2));
    const vif = 1 / (1 - r2Aux);
    return {
      variable: getLabel(targetKey),
      r2Aux,
      vif,
      status: vif >= 10 ? 'high' : vif >= 5 ? 'moderate' : 'safe',
    };
  });

  return {
    jarqueBera: {
      skewness: stats.skewness,
      kurtosis: stats.kurtosis,
      jbStat,
      pValue: jbPValue,
      isNormal,
    },
    breuschPagan: {
      lmStat,
      auxR2: auxOls.r2,
      pValue: bpPValue,
      isHomoskedastic,
    },
    durbinWatson: {
      dwStat,
      interpretation,
    },
    vifList,
  };
}

export interface TimeSeriesArimaMaResult {
  smaSeries: number[];
  emaSeries: number[];
  arimaFitted: number[];
  forecasts: { step: number; label: string; sma: number; ema: number; arima: number }[];
  ar1Phi: number;
  drift: number;
  mae: number;
  rmse: number;
  mape: number;
}

export function computeTimeSeriesArimaMa(
  rows: EkonometricsRow[],
  windowSize = 3,
  forecastSteps = 3
): TimeSeriesArimaMaResult {
  const n = rows.length;
  const w = Math.max(2, Math.min(Math.max(2, n), Math.round(windowSize)));
  const y = rows.map((r) => Number(r.y) || 0);

  if (n === 0) {
    return {
      smaSeries: [],
      emaSeries: [],
      arimaFitted: [],
      forecasts: [],
      ar1Phi: 0,
      drift: 0,
      mae: 0,
      rmse: 0,
      mape: 0,
    };
  }

  // 1. Simple Moving Average (SMA)
  const smaSeries = y.map((_, idx) => {
    const start = Math.max(0, idx - w + 1);
    const slice = y.slice(start, idx + 1);
    return slice.reduce((a, b) => a + b, 0) / slice.length;
  });

  // 2. Exponential Moving Average (EMA)
  const alpha = 2 / (w + 1);
  const emaSeries: number[] = [];
  for (let i = 0; i < n; i++) {
    if (i === 0) emaSeries.push(y[0]);
    else emaSeries.push(alpha * y[i] + (1 - alpha) * emaSeries[i - 1]);
  }

  // 3. ARIMA(1,1,0): First-difference AR(1) -> Δy_t = c + φ Δy_{t-1}
  const diffs: number[] = [];
  for (let i = 1; i < n; i++) {
    diffs.push(y[i] - y[i - 1]);
  }
  const drift = diffs.length > 0 ? diffs.reduce((a, b) => a + b, 0) / diffs.length : 0;
  let num = 0;
  let den = 0;
  for (let i = 1; i < diffs.length; i++) {
    num += (diffs[i - 1] - drift) * (diffs[i] - drift);
    den += (diffs[i - 1] - drift) ** 2;
  }
  const ar1Phi = den > 1e-12 ? Math.max(-0.98, Math.min(0.98, num / den)) : 0;

  const arimaFitted: number[] = [y[0]];
  for (let i = 1; i < n; i++) {
    const prevDiff = i >= 2 ? y[i - 1] - y[i - 2] : drift;
    const predDiff = drift + ar1Phi * (prevDiff - drift);
    arimaFitted.push(y[i - 1] + predDiff);
  }

  // Accuracy metrics (MAE, RMSE, MAPE) on ARIMA(1,1,0)
  let absErrSum = 0;
  let sqErrSum = 0;
  let apeSum = 0;
  let apeCount = 0;
  for (let i = 1; i < n; i++) {
    const err = y[i] - arimaFitted[i];
    absErrSum += Math.abs(err);
    sqErrSum += err * err;
    if (Math.abs(y[i]) > 1e-9) {
      apeSum += Math.abs(err / y[i]) * 100;
      apeCount++;
    }
  }
  const denom = Math.max(1, n - 1);
  const mae = absErrSum / denom;
  const rmse = Math.sqrt(sqErrSum / denom);
  const mape = apeCount > 0 ? apeSum / apeCount : 0;

  // Multi-step forecasts
  const steps = Math.max(1, Math.min(12, Math.round(forecastSteps)));
  const lastSma = smaSeries[n - 1] ?? 0;
  const lastEma = emaSeries[n - 1] ?? 0;
  let prevY = y[n - 1] ?? 0;
  let prevDelta = diffs.length > 0 ? diffs[diffs.length - 1] : drift;

  const forecasts: TimeSeriesArimaMaResult['forecasts'] = [];
  for (let s = 1; s <= steps; s++) {
    const nextDelta = drift + ar1Phi * (prevDelta - drift);
    const nextArima = prevY + nextDelta;
    forecasts.push({
      step: s,
      label: `T+${s}`,
      sma: lastSma + drift * s * 0.5,
      ema: lastEma + drift * s * 0.75,
      arima: nextArima,
    });
    prevY = nextArima;
    prevDelta = nextDelta;
  }

  return {
    smaSeries,
    emaSeries,
    arimaFitted,
    forecasts,
    ar1Phi,
    drift,
    mae,
    rmse,
    mape,
  };
}

// ============================================================================
// VZ METRICS 8-TYPE INTERACTIVE SVG CHART & DIAGRAM GENERATOR
// ============================================================================

const METRICS_PALETTES: Record<
  NonNullable<MetricsChartConfig['palette']>,
  [string, string, string, string, string, string]
> = {
  ocean: ['#2563EB', '#06B6D4', '#6366F1', '#0EA5E9', '#3B82F6', '#1D4ED8'],
  emerald: ['#059669', '#10B981', '#14B8A6', '#84CC16', '#047857', '#34D399'],
  amber: ['#D97706', '#F59E0B', '#EA580C', '#EAB308', '#B45309', '#F97316'],
  sunset: ['#E11D48', '#8B5CF6', '#EC4899', '#F43F5E', '#6366F1', '#D946EF'],
  monochrome: ['#1E293B', '#475569', '#64748B', '#94A3B8', '#334155', '#0F172A'],
};

export function buildMetricsChartSvg(
  series: MetricsPoint[],
  config?: Partial<MetricsChartConfig>
): string {
  const chartType = config?.chartType || 'bar';
  const title = config?.chartTitle || 'VZ Metrics Chart';
  const xAxisLabel = config?.xAxisLabel || '';
  const yAxisLabel = config?.yAxisLabel || '';
  const palette = METRICS_PALETTES[config?.palette || 'ocean'] || METRICS_PALETTES.ocean;
  const showValues = config?.showValues !== false;
  const showLegend = config?.showLegend !== false;
  const showGrid = config?.showGrid !== false;
  const activeKey = config?.activeMetricKey || 'all';
  const labels = {
    views: config?.seriesLabels?.views || 'Tayangan (Views)',
    visitors: config?.seriesLabels?.visitors || 'Pengunjung (Visitors)',
    ugcReads: config?.seriesLabels?.ugcReads || 'Pembaca UGC',
  };

  const pts = series.length > 0 ? series.slice(-14) : [{ date: 'Day 1', views: 100, visitors: 65, ugcReads: 40 }];
  const W = 760;
  const H = 420;
  const padL = 68;
  const padR = 36;
  const padT = 62;
  const padB = 68;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const activeSeriesKeys: ('views' | 'visitors' | 'ugcReads')[] =
    activeKey === 'all' ? ['views', 'visitors', 'ugcReads'] : [activeKey];

  const maxSingle = Math.max(
    1,
    ...pts.flatMap((p) => activeSeriesKeys.map((k) => Number(p[k]) || 0))
  );
  const maxStacked = Math.max(
    1,
    ...pts.map((p) => activeSeriesKeys.reduce((acc, k) => acc + (Number(p[k]) || 0), 0))
  );

  const elements: string[] = [];

  // Title & Background
  elements.push(
    `  <rect width="${W}" height="${H}" rx="14" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.5" />`
  );
  elements.push(
    `  <text x="${padL}" y="34" fill="#0F172A" font-family="Plus Jakarta Sans, sans-serif" font-size="16" font-weight="700">${escapeSvg(title)}</text>`
  );

  // Legend
  if (showLegend) {
    const legendItems =
      chartType === 'pie'
        ? pts.slice(0, 6).map((p, i) => ({ label: p.date, color: palette[i % palette.length] }))
        : activeSeriesKeys.map((k, i) => ({ label: labels[k], color: palette[i % palette.length] }));
    let lx = W - padR;
    for (let i = legendItems.length - 1; i >= 0; i--) {
      const item = legendItems[i];
      const textWidth = item.label.length * 6.5 + 22;
      lx -= textWidth;
      elements.push(
        `  <g transform="translate(${Math.max(260, lx)}, 22)"><rect x="0" y="0" width="11" height="11" rx="3" fill="${item.color}" /><text x="16" y="10" fill="#475569" font-family="Plus Jakarta Sans, sans-serif" font-size="11" font-weight="600">${escapeSvg(item.label)}</text></g>`
      );
    }
  }

  // Axis Titles
  if (xAxisLabel && chartType !== 'pie' && chartType !== 'radar') {
    elements.push(
      `  <text x="${padL + plotW / 2}" y="${H - 14}" text-anchor="middle" fill="#64748B" font-family="Plus Jakarta Sans, sans-serif" font-size="11" font-weight="600">${escapeSvg(xAxisLabel)}</text>`
    );
  }
  if (yAxisLabel && chartType !== 'pie' && chartType !== 'radar') {
    elements.push(
      `  <text x="18" y="${padT + plotH / 2}" text-anchor="middle" transform="rotate(-90 18 ${padT + plotH / 2})" fill="#64748B" font-family="Plus Jakarta Sans, sans-serif" font-size="11" font-weight="600">${escapeSvg(yAxisLabel)}</text>`
    );
  }

  // 1. PIE / DONUT CHART
  if (chartType === 'pie') {
    const primaryKey = activeKey === 'all' ? 'views' : activeKey;
    const total = Math.max(
      1,
      pts.reduce((acc, p) => acc + Math.max(0, Number(p[primaryKey]) || 0), 0)
    );
    const cx = W / 2 - 40;
    const cy = padT + plotH / 2 + 10;
    const rOuter = Math.min(plotW, plotH) * 0.44;
    const rInner = rOuter * 0.48;
    let startAngle = -Math.PI / 2;

    pts.forEach((pt, idx) => {
      const val = Math.max(0, Number(pt[primaryKey]) || 0);
      const frac = val / total;
      const angle = Math.max(0.01, frac * Math.PI * 2);
      const endAngle = startAngle + angle;
      const largeArc = angle > Math.PI ? 1 : 0;
      const x1 = cx + rOuter * Math.cos(startAngle);
      const y1 = cy + rOuter * Math.sin(startAngle);
      const x2 = cx + rOuter * Math.cos(endAngle);
      const y2 = cy + rOuter * Math.sin(endAngle);
      const ix1 = cx + rInner * Math.cos(endAngle);
      const iy1 = cy + rInner * Math.sin(endAngle);
      const ix2 = cx + rInner * Math.cos(startAngle);
      const iy2 = cy + rInner * Math.sin(startAngle);
      const color = palette[idx % palette.length];

      const pathData =
        pts.length === 1
          ? `M ${cx - rOuter} ${cy} A ${rOuter} ${rOuter} 0 1 0 ${cx + rOuter} ${cy} A ${rOuter} ${rOuter} 0 1 0 ${cx - rOuter} ${cy} Z`
          : `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${rOuter.toFixed(1)} ${rOuter.toFixed(1)} 0 ${largeArc} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} L ${ix1.toFixed(1)} ${iy1.toFixed(1)} A ${rInner.toFixed(1)} ${rInner.toFixed(1)} 0 ${largeArc} 0 ${ix2.toFixed(1)} ${iy2.toFixed(1)} Z`;
      elements.push(`  <path d="${pathData}" fill="${color}" stroke="#FFFFFF" stroke-width="2" />`);

      if (showValues && frac >= 0.04) {
        const midAngle = startAngle + angle / 2;
        const lx = cx + (rOuter + 22) * Math.cos(midAngle);
        const ly = cy + (rOuter + 22) * Math.sin(midAngle);
        elements.push(
          `  <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" fill="#334155" font-family="JetBrains Mono, monospace" font-size="10.5" font-weight="700">${escapeSvg(pt.date)} (${(frac * 100).toFixed(1)}%)</text>`
        );
      }
      startAngle = endAngle;
    });

    elements.push(
      `  <text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="#64748B" font-family="Plus Jakarta Sans, sans-serif" font-size="11" font-weight="600">Total</text>`,
      `  <text x="${cx}" y="${cy + 16}" text-anchor="middle" fill="#0F172A" font-family="JetBrains Mono, monospace" font-size="15" font-weight="700">${total.toLocaleString()}</text>`
    );
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n${elements.join('\n')}\n</svg>`;
  }

  // 2. RADAR CHART
  if (chartType === 'radar') {
    const cx = W / 2;
    const cy = padT + plotH / 2 + 8;
    const radius = Math.min(plotW, plotH) * 0.42;
    const count = Math.max(3, pts.length);

    for (let ring = 1; ring <= 4; ring++) {
      const rRing = (radius * ring) / 4;
      const ringPts = pts
        .map((_, idx) => {
          const ang = (Math.PI * 2 * idx) / count - Math.PI / 2;
          return `${(cx + rRing * Math.cos(ang)).toFixed(1)},${(cy + rRing * Math.sin(ang)).toFixed(1)}`;
        })
        .join(' ');
      elements.push(
        `  <polygon points="${ringPts}" fill="none" stroke="#E2E8F0" stroke-width="1" />`
      );
    }

    pts.forEach((pt, idx) => {
      const ang = (Math.PI * 2 * idx) / count - Math.PI / 2;
      const xEnd = cx + radius * Math.cos(ang);
      const yEnd = cy + radius * Math.sin(ang);
      elements.push(
        `  <line x1="${cx}" y1="${cy}" x2="${xEnd.toFixed(1)}" y2="${yEnd.toFixed(1)}" stroke="#CBD5E1" stroke-width="1" />`,
        `  <text x="${(cx + (radius + 22) * Math.cos(ang)).toFixed(1)}" y="${(cy + (radius + 22) * Math.sin(ang) + 4).toFixed(1)}" text-anchor="middle" fill="#334155" font-family="JetBrains Mono, monospace" font-size="10.5" font-weight="600">${escapeSvg(pt.date)}</text>`
      );
    });

    activeSeriesKeys.forEach((k, sIdx) => {
      const color = palette[sIdx % palette.length];
      const polyPts = pts
        .map((pt, idx) => {
          const val = Math.max(0, Number(pt[k]) || 0);
          const rVal = (val / maxSingle) * radius;
          const ang = (Math.PI * 2 * idx) / count - Math.PI / 2;
          return `${(cx + rVal * Math.cos(ang)).toFixed(1)},${(cy + rVal * Math.sin(ang)).toFixed(1)}`;
        })
        .join(' ');
      elements.push(
        `  <polygon points="${polyPts}" fill="${color}" fill-opacity="0.2" stroke="${color}" stroke-width="2.2" />`
      );
    });

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n${elements.join('\n')}\n</svg>`;
  }

  // 3. HORIZONTAL BAR CHART
  if (chartType === 'horizontal_bar') {
    const primaryKey = activeKey === 'all' ? 'views' : activeKey;
    const rowH = plotH / Math.max(1, pts.length);
    const barH = Math.max(10, Math.min(28, rowH * 0.62));

    for (let g = 0; g <= 4; g++) {
      const gx = padL + (plotW * g) / 4;
      const gVal = Math.round((maxSingle * g) / 4);
      if (showGrid) {
        elements.push(
          `  <line x1="${gx.toFixed(1)}" y1="${padT}" x2="${gx.toFixed(1)}" y2="${padT + plotH}" stroke="#F1F5F9" stroke-width="1" />`
        );
      }
      elements.push(
        `  <text x="${gx.toFixed(1)}" y="${padT + plotH + 18}" text-anchor="middle" fill="#64748B" font-family="JetBrains Mono, monospace" font-size="10">${gVal}</text>`
      );
    }

    pts.forEach((pt, idx) => {
      const val = Math.max(0, Number(pt[primaryKey]) || 0);
      const wBar = Math.max(4, (val / maxSingle) * plotW);
      const yBar = padT + idx * rowH + (rowH - barH) / 2;
      const color = palette[idx % palette.length];
      elements.push(
        `  <text x="${padL - 8}" y="${(yBar + barH / 2 + 4).toFixed(1)}" text-anchor="end" fill="#334155" font-family="JetBrains Mono, monospace" font-size="10.5">${escapeSvg(pt.date.slice(0, 10))}</text>`,
        `  <rect x="${padL}" y="${yBar.toFixed(1)}" width="${wBar.toFixed(1)}" height="${barH.toFixed(1)}" rx="5" fill="${color}" />`
      );
      if (showValues) {
        elements.push(
          `  <text x="${(padL + wBar + 6).toFixed(1)}" y="${(yBar + barH / 2 + 4).toFixed(1)}" fill="#0F172A" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700">${val.toLocaleString()}</text>`
        );
      }
    });

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n${elements.join('\n')}\n</svg>`;
  }

  // Standard Cartesian Grid for Bar, Stacked Bar, Line, Area, and Scatter
  const yMax = chartType === 'stacked_bar' ? maxStacked : maxSingle;
  for (let g = 0; g <= 4; g++) {
    const gy = padT + plotH - (plotH * g) / 4;
    const gVal = Math.round((yMax * g) / 4);
    if (showGrid) {
      elements.push(
        `  <line x1="${padL}" y1="${gy.toFixed(1)}" x2="${padL + plotW}" y2="${gy.toFixed(1)}" stroke="#F1F5F9" stroke-width="1" />`
      );
    }
    elements.push(
      `  <text x="${padL - 10}" y="${(gy + 4).toFixed(1)}" text-anchor="end" fill="#64748B" font-family="JetBrains Mono, monospace" font-size="10">${gVal.toLocaleString()}</text>`
    );
  }

  const colW = plotW / Math.max(1, pts.length);

  // X-axis date/category labels
  pts.forEach((pt, idx) => {
    const cx = padL + idx * colW + colW / 2;
    elements.push(
      `  <text x="${cx.toFixed(1)}" y="${padT + plotH + 20}" text-anchor="middle" fill="#475569" font-family="JetBrains Mono, monospace" font-size="10.5">${escapeSvg(pt.date.slice(0, 10))}</text>`
    );
  });

  // 4. STACKED BAR CHART
  if (chartType === 'stacked_bar') {
    const barW = Math.max(14, Math.min(48, colW * 0.58));
    pts.forEach((pt, idx) => {
      const xBar = padL + idx * colW + (colW - barW) / 2;
      let accY = padT + plotH;
      let totalVal = 0;
      activeSeriesKeys.forEach((k, sIdx) => {
        const val = Math.max(0, Number(pt[k]) || 0);
        totalVal += val;
        const hBar = (val / yMax) * plotH;
        accY -= hBar;
        elements.push(
          `  <rect x="${xBar.toFixed(1)}" y="${accY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, hBar).toFixed(1)}" rx="3" fill="${palette[sIdx % palette.length]}" />`
        );
      });
      if (showValues) {
        elements.push(
          `  <text x="${(xBar + barW / 2).toFixed(1)}" y="${Math.max(padT + 10, accY - 6).toFixed(1)}" text-anchor="middle" fill="#0F172A" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700">${totalVal.toLocaleString()}</text>`
        );
      }
    });
  }

  // 5. VERTICAL GROUPED BAR CHART
  if (chartType === 'bar') {
    const groupW = Math.max(16, Math.min(58, colW * 0.68));
    const singleBarW = groupW / Math.max(1, activeSeriesKeys.length);
    pts.forEach((pt, idx) => {
      const startX = padL + idx * colW + (colW - groupW) / 2;
      activeSeriesKeys.forEach((k, sIdx) => {
        const val = Math.max(0, Number(pt[k]) || 0);
        const hBar = Math.max(3, (val / yMax) * plotH);
        const xBar = startX + sIdx * singleBarW;
        const yBar = padT + plotH - hBar;
        elements.push(
          `  <rect x="${xBar.toFixed(1)}" y="${yBar.toFixed(1)}" width="${Math.max(4, singleBarW - 2).toFixed(1)}" height="${hBar.toFixed(1)}" rx="4" fill="${palette[sIdx % palette.length]}" />`
        );
        if (showValues && (activeSeriesKeys.length === 1 || sIdx === 0)) {
          elements.push(
            `  <text x="${(xBar + singleBarW / 2).toFixed(1)}" y="${Math.max(padT + 10, yBar - 5).toFixed(1)}" text-anchor="middle" fill="#334155" font-family="JetBrains Mono, monospace" font-size="9.5" font-weight="700">${val.toLocaleString()}</text>`
          );
        }
      });
    });
  }

  // 6 & 7 & 8. LINE, AREA, AND SCATTER CHARTS
  if (chartType === 'line' || chartType === 'area' || chartType === 'scatter') {
    activeSeriesKeys.forEach((k, sIdx) => {
      const color = palette[sIdx % palette.length];
      const coords = pts.map((pt, idx) => {
        const val = Math.max(0, Number(pt[k]) || 0);
        const cx = padL + idx * colW + colW / 2;
        const cy = padT + plotH - (val / yMax) * plotH;
        return { cx, cy, val };
      });

      if (chartType === 'area' && coords.length > 0) {
        const areaPath = [
          `M ${coords[0].cx.toFixed(1)} ${(padT + plotH).toFixed(1)}`,
          ...coords.map((c) => `L ${c.cx.toFixed(1)} ${c.cy.toFixed(1)}`),
          `L ${coords[coords.length - 1].cx.toFixed(1)} ${(padT + plotH).toFixed(1)}`,
          'Z',
        ].join(' ');
        elements.push(`  <path d="${areaPath}" fill="${color}" fill-opacity="0.18" />`);
      }

      if ((chartType === 'line' || chartType === 'area') && coords.length > 1) {
        const linePath = coords
          .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.cx.toFixed(1)} ${c.cy.toFixed(1)}`)
          .join(' ');
        elements.push(
          `  <path d="${linePath}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />`
        );
      }

      coords.forEach((c) => {
        elements.push(
          `  <circle cx="${c.cx.toFixed(1)}" cy="${c.cy.toFixed(1)}" r="${chartType === 'scatter' ? '5.5' : '4'}" fill="${color}" stroke="#FFFFFF" stroke-width="1.5" />`
        );
        if (showValues && (activeSeriesKeys.length === 1 || sIdx === 0)) {
          elements.push(
            `  <text x="${c.cx.toFixed(1)}" y="${Math.max(padT + 10, c.cy - 8).toFixed(1)}" text-anchor="middle" fill="#1E293B" font-family="JetBrains Mono, monospace" font-size="9.5" font-weight="700">${c.val.toLocaleString()}</text>`
          );
        }
      });
    });
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n${elements.join('\n')}\n</svg>`;
}

