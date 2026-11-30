import katex from 'katex';

export interface LatexRenderResult {
  ok: boolean;
  html: string;
  error?: string;
}

export interface LatexSymbolItem {
  label: string;
  latex: string;
  previewLatex?: string;
  descId: string;
  descEn: string;
}

export interface LatexSymbolCategory {
  id: string;
  labelId: string;
  labelEn: string;
  items: LatexSymbolItem[];
}

export const LATEX_SYMBOL_PALETTE: LatexSymbolCategory[] = [
  {
    id: 'structures',
    labelId: 'Pecahan & Akar',
    labelEn: 'Fractions & Roots',
    items: [
      { label: 'a/b', latex: '\\frac{a}{b}', descId: 'Pecahan', descEn: 'Fraction' },
      { label: '√x', latex: '\\sqrt{x}', descId: 'Akar kuadrat', descEn: 'Square root' },
      { label: 'ⁿ√x', latex: '\\sqrt[n]{x}', descId: 'Akar ke-n', descEn: 'Nth root' },
      { label: 'xⁿ', latex: 'x^{n}', descId: 'Pangkat', descEn: 'Superscript / Power' },
      { label: 'xᵢ', latex: 'x_{i}', descId: 'Indeks bawah', descEn: 'Subscript' },
      { label: '( )', latex: '\\left( \\frac{x}{y} \\right)', descId: 'Kurung adaptif', descEn: 'Adaptive parens' },
      { label: '|x|', latex: '\\left| x \\right|', descId: 'Nilai mutlak', descEn: 'Absolute value' },
      { label: 'n!', latex: '\\binom{n}{k}', descId: 'Kombinasi Binomial', descEn: 'Binomial coeff' },
    ],
  },
  {
    id: 'calculus',
    labelId: 'Kalkulus & Limit',
    labelEn: 'Calculus & Limits',
    items: [
      { label: '∫', latex: '\\int_{a}^{b} f(x)\\,dx', descId: 'Integral tentu', descEn: 'Definite integral' },
      { label: '∬', latex: '\\iint_{D} f(x,y)\\,dx\\,dy', descId: 'Integral lipat dua', descEn: 'Double integral' },
      { label: 'Σ', latex: '\\sum_{i=1}^{n} x_{i}', descId: 'Penjumlahan Sigma', descEn: 'Summation' },
      { label: 'Π', latex: '\\prod_{i=1}^{n} a_{i}', descId: 'Perkalian Pi', descEn: 'Product' },
      { label: 'lim', latex: '\\lim_{x \\to \\infty} \\frac{1}{x} = 0', descId: 'Limit', descEn: 'Limit' },
      { label: 'dy/dx', latex: '\\frac{dy}{dx}', descId: 'Turunan biasa', descEn: 'Derivative' },
      { label: '∂f/∂x', latex: '\\frac{\\partial f}{\\partial x}', descId: 'Turunan parsial', descEn: 'Partial derivative' },
      { label: '∇', latex: '\\nabla \\cdot \\vec{E}', descId: 'Operator Nabla', descEn: 'Nabla / Divergence' },
    ],
  },
  {
    id: 'matrices',
    labelId: 'Matriks & Sistem',
    labelEn: 'Matrices & Systems',
    items: [
      {
        label: '2×2',
        latex: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}',
        descId: 'Matriks 2×2',
        descEn: '2×2 Matrix',
      },
      {
        label: '3×3',
        latex: '\\begin{bmatrix} 1 & 0 & 0 \\\\ 0 & 1 & 0 \\\\ 0 & 0 & 1 \\end{bmatrix}',
        descId: 'Matriks Identitas 3×3',
        descEn: '3×3 Identity Matrix',
      },
      {
        label: 'det(A)',
        latex: '\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix} = ad - bc',
        descId: 'Determinan',
        descEn: 'Determinant',
      },
      {
        label: 'Cases',
        latex: 'f(x) = \\begin{cases} x^2 & \\text{jika } x \\ge 0 \\\\ -x & \\text{jika } x < 0 \\end{cases}',
        descId: 'Fungsi sepotong',
        descEn: 'Piecewise function',
      },
      {
        label: 'Align',
        latex: '\\begin{aligned} y &= ax^2 + bx + c \\\\ x &= \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a} \\end{aligned}',
        descId: 'Persamaan sejajar',
        descEn: 'Aligned equations',
      },
    ],
  },
  {
    id: 'greek',
    labelId: 'Yunani & Relasi',
    labelEn: 'Greek & Relations',
    items: [
      { label: 'α', latex: '\\alpha', descId: 'Alpha', descEn: 'Alpha' },
      { label: 'β', latex: '\\beta', descId: 'Beta', descEn: 'Beta' },
      { label: 'γ', latex: '\\gamma', descId: 'Gamma', descEn: 'Gamma' },
      { label: 'Δ', latex: '\\Delta', descId: 'Delta kapital', descEn: 'Capital Delta' },
      { label: 'θ', latex: '\\theta', descId: 'Theta', descEn: 'Theta' },
      { label: 'λ', latex: '\\lambda', descId: 'Lambda', descEn: 'Lambda' },
      { label: 'μ', latex: '\\mu', descId: 'Mu (rata-rata)', descEn: 'Mu' },
      { label: 'σ', latex: '\\sigma', descId: 'Sigma (deviasi)', descEn: 'Sigma' },
      { label: 'π', latex: '\\pi', descId: 'Pi', descEn: 'Pi' },
      { label: 'Ω', latex: '\\Omega', descId: 'Omega', descEn: 'Omega' },
      { label: '±', latex: '\\pm', descId: 'Plus-minus', descEn: 'Plus-minus' },
      { label: '≤', latex: '\\le', descId: 'Kurang dari sama dengan', descEn: 'Less or equal' },
      { label: '≥', latex: '\\ge', descId: 'Lebih dari sama dengan', descEn: 'Greater or equal' },
      { label: '≠', latex: '\\neq', descId: 'Tidak sama dengan', descEn: 'Not equal' },
      { label: '≈', latex: '\\approx', descId: 'Hampir sama', descEn: 'Approximately' },
      { label: '∞', latex: '\\infty', descId: 'Tak hingga', descEn: 'Infinity' },
    ],
  },
  {
    id: 'science',
    labelId: 'Fisika, Kimia & Statistik',
    labelEn: 'Physics, Chem & Stats',
    items: [
      {
        label: 'Kuadrat',
        latex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
        descId: 'Rumus ABC Kuadrat',
        descEn: 'Quadratic Formula',
      },
      {
        label: 'Normal',
        latex: 'f(x) = \\frac{1}{\\sigma\\sqrt{2\\pi}} e^{-\\frac{1}{2}\\left(\\frac{x-\\mu}{\\sigma}\\right)^2}',
        descId: 'Distribusi Normal',
        descEn: 'Normal Distribution',
      },
      {
        label: 'OLS β̂',
        latex: '\\hat{\\beta} = (X^{\\top}X)^{-1}X^{\\top}y',
        descId: 'Estimator Regresi OLS',
        descEn: 'OLS Matrix Estimator',
      },
      {
        label: 'Relativitas',
        latex: 'E = \\sqrt{(pc)^2 + (m_0 c^2)^2}',
        descId: 'Energi Relativistik',
        descEn: 'Relativistic Energy',
      },
      {
        label: 'Reaksi',
        latex: '2\\text{H}_2 + \\text{O}_2 \\xrightarrow{\\Delta} 2\\text{H}_2\\text{O}',
        descId: 'Reaksi Kimia',
        descEn: 'Chemical Reaction',
      },
      {
        label: 'Euler',
        latex: 'e^{i\\pi} + 1 = 0',
        descId: 'Identitas Euler',
        descEn: 'Euler Identity',
      },
    ],
  },
];

const GREEK_MAP: Record<string, string> = {
  pi: '\\pi',
  alpha: '\\alpha',
  beta: '\\beta',
  gamma: '\\gamma',
  delta: '\\delta',
  epsilon: '\\varepsilon',
  theta: '\\theta',
  lambda: '\\lambda',
  mu: '\\mu',
  sigma: '\\sigma',
  tau: '\\tau',
  phi: '\\phi',
  omega: '\\omega',
  infty: '\\infty',
  infinity: '\\infty',
};

const LATEX_FUNCS = new Set([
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
  'ln',
  'log',
  'exp',
  'min',
  'max',
  'gcd',
  'det',
  'lim',
]);

function findMatchingParen(str: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < str.length; i++) {
    if (str[i] === '(') depth++;
    else if (str[i] === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitTopLevelArgs(inner: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '(' || ch === '{' || ch === '[') depth++;
    else if (ch === ')' || ch === '}' || ch === ']') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      args.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) args.push(current.trim());
  return args;
}

function stripOuterParens(s: string): string {
  const trimmed = s.trim();
  if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
    const match = findMatchingParen(trimmed, 0);
    if (match === trimmed.length - 1) {
      return trimmed.slice(1, -1).trim();
    }
  }
  return trimmed;
}

/**
 * Pure algebraic expression -> LaTeX converter for VZ Math.
 * Converts expressions like "sqrt(x^2 + 1) / (2*pi)" into "\frac{\sqrt{x^{2} + 1}}{2 \cdot \pi}".
 */
export function mathExprToLatex(rawExpr: string): string {
  const expr = String(rawExpr ?? '').trim();
  if (!expr) return '';
  // If user already wrote LaTeX commands (e.g. \frac, \int, \sum, \begin), preserve as-is
  if (/\\[a-zA-Z]+/.test(expr)) {
    return expr;
  }

  // Handle top-level equation '=' cleanly
  let depth = 0;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === '=' && depth === 0 && expr[i - 1] !== '!' && expr[i - 1] !== '<' && expr[i - 1] !== '>' && expr[i + 1] !== '=') {
      const left = expr.slice(0, i).trim();
      const right = expr.slice(i + 1).trim();
      return `${mathExprToLatex(left)} = ${mathExprToLatex(right)}`;
    }
  }

  // Handle top-level + and - splitting (keeping unary signs attached)
  const addParts: { sign: string; term: string }[] = [];
  let start = 0;
  depth = 0;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && (ch === '+' || ch === '-') && i > 0) {
      const prev = expr.slice(0, i).trimEnd();
      const lastChar = prev[prev.length - 1] || '';
      // Skip unary operators after (, ^, *, /, +, -, or scientific notation e/E
      const isSciNotation = (lastChar === 'e' || lastChar === 'E') && /[0-9]/.test(prev[prev.length - 2] || '');
      if (!/[(*^/+\-=,]/.test(lastChar) && !isSciNotation) {
        addParts.push({ sign: addParts.length === 0 ? '' : expr[start - 1] || '+', term: expr.slice(start, i).trim() });
        start = i + 1;
      }
    }
  }
  if (addParts.length > 0) {
    addParts.push({ sign: expr[start - 1] || '+', term: expr.slice(start).trim() });
    return addParts
      .map((p, idx) => (idx === 0 ? mathExprToLatex(p.term) : `${p.sign} ${mathExprToLatex(p.term)}`))
      .join(' ');
  }

  // Handle top-level division '/' as \frac{num}{den}
  depth = 0;
  let lastSlash = -1;
  for (let i = 0; i < expr.length; i++) {
    if (expr[i] === '(') depth++;
    else if (expr[i] === ')') depth = Math.max(0, depth - 1);
    else if (expr[i] === '/' && depth === 0) lastSlash = i;
  }
  if (lastSlash > 0 && lastSlash < expr.length - 1) {
    const num = stripOuterParens(expr.slice(0, lastSlash));
    const den = stripOuterParens(expr.slice(lastSlash + 1));
    return `\\frac{${mathExprToLatex(num)}}{${mathExprToLatex(den)}}`;
  }

  // Handle top-level multiplication '*'
  const mulParts: string[] = [];
  start = 0;
  depth = 0;
  for (let i = 0; i < expr.length; i++) {
    if (expr[i] === '(') depth++;
    else if (expr[i] === ')') depth = Math.max(0, depth - 1);
    else if ((expr[i] === '*' || expr[i] === '×' || expr[i] === '⋅') && depth === 0) {
      mulParts.push(expr.slice(start, i).trim());
      start = i + 1;
    }
  }
  if (mulParts.length > 0) {
    mulParts.push(expr.slice(start).trim());
    return mulParts.map((part) => mathExprToLatex(part)).join(' \\cdot ');
  }

  // Handle top-level exponent '^'
  depth = 0;
  let firstCaret = -1;
  for (let i = 0; i < expr.length; i++) {
    if (expr[i] === '(') depth++;
    else if (expr[i] === ')') depth = Math.max(0, depth - 1);
    else if (expr[i] === '^' && depth === 0) {
      firstCaret = i;
      break;
    }
  }
  if (firstCaret > 0 && firstCaret < expr.length - 1) {
    const baseRaw = expr.slice(0, firstCaret).trim();
    const expRaw = stripOuterParens(expr.slice(firstCaret + 1));
    const baseLatex = mathExprToLatex(baseRaw);
    const expLatex = mathExprToLatex(expRaw);
    return `${baseLatex}^{${expLatex}}`;
  }

  // Unary minus
  if (expr.startsWith('-')) {
    return `-${mathExprToLatex(expr.slice(1).trim())}`;
  }

  // Parenthesized expression
  if (expr.startsWith('(') && expr.endsWith(')') && findMatchingParen(expr, 0) === expr.length - 1) {
    return `\\left(${mathExprToLatex(expr.slice(1, -1))}\\right)`;
  }

  // Function call: fn(arg1, arg2, ...)
  const fnMatch = /^([a-zA-Z_][a-zA-Z0-9_]*)\((.*)\)$/.exec(expr);
  if (fnMatch && findMatchingParen(expr, fnMatch[1].length) === expr.length - 1) {
    const fnName = fnMatch[1].toLowerCase();
    const args = splitTopLevelArgs(fnMatch[2]);
    if (fnName === 'sqrt' && args.length >= 1) {
      return `\\sqrt{${mathExprToLatex(args[0])}}`;
    }
    if (fnName === 'cbrt' && args.length >= 1) {
      return `\\sqrt[3]{${mathExprToLatex(args[0])}}`;
    }
    if (fnName === 'root' && args.length >= 2) {
      return `\\sqrt[${mathExprToLatex(args[1])}]{${mathExprToLatex(args[0])}}`;
    }
    if (fnName === 'abs' && args.length >= 1) {
      return `\\left|${mathExprToLatex(args[0])}\\right|`;
    }
    if ((fnName === 'fact' || fnName === 'factorial') && args.length >= 1) {
      return `${mathExprToLatex(args[0])}!`;
    }
    if (fnName === 'ncr' && args.length >= 2) {
      return `\\binom{${mathExprToLatex(args[0])}}{${mathExprToLatex(args[1])}}`;
    }
    if (fnName === 'log10' && args.length >= 1) {
      return `\\log_{10}\\left(${mathExprToLatex(args[0])}\\right)`;
    }
    if (fnName === 'log2' && args.length >= 1) {
      return `\\log_{2}\\left(${mathExprToLatex(args[0])}\\right)`;
    }
    if (fnName === 'log' && args.length === 2) {
      return `\\log_{${mathExprToLatex(args[1])}}\\left(${mathExprToLatex(args[0])}\\right)`;
    }
    if (fnName === 'pow' && args.length === 2) {
      return `${mathExprToLatex(args[0])}^{${mathExprToLatex(args[1])}}`;
    }
    if (fnName === 'exp' && args.length >= 1) {
      return `e^{${mathExprToLatex(args[0])}}`;
    }
    if (fnName === 'sum') {
      return `\\sum\\left(${args.map(mathExprToLatex).join(', ')}\\right)`;
    }
    if (LATEX_FUNCS.has(fnName)) {
      return `\\${fnName}\\left(${args.map(mathExprToLatex).join(', ')}\\right)`;
    }
    return `\\operatorname{${fnName}}\\left(${args.map(mathExprToLatex).join(', ')}\\right)`;
  }

  // Implicit multiplication like 2x, 3(x+1), 2pi, 4sin(x), (x+1)(x-1)
  const implicitCoeffParen = /^(-?\d+(?:\.\d+)?)\((.*)\)$/.exec(expr);
  if (implicitCoeffParen && findMatchingParen(expr, implicitCoeffParen[1].length) === expr.length - 1) {
    return `${implicitCoeffParen[1]}\\left(${mathExprToLatex(implicitCoeffParen[2])}\\right)`;
  }
  const implicitNumIdent = /^(\d+(?:\.\d+)?)([a-zA-Z_][a-zA-Z0-9_]*(?:\(.*\))?)$/.exec(expr);
  if (implicitNumIdent) {
    return `${implicitNumIdent[1]}\\,${mathExprToLatex(implicitNumIdent[2])}`;
  }
  if (expr.includes(')(')) {
    return expr
      .split(')(')
      .map((chunk, idx, arr) => {
        const clean =
          idx === 0
            ? chunk.replace(/^\(/, '')
            : idx === arr.length - 1
            ? chunk.replace(/\)$/, '')
            : chunk;
        return `\\left(${mathExprToLatex(clean)}\\right)`;
      })
      .join('');
  }

  // Scientific notation 1.5e-4 -> 1.5 \times 10^{-4}
  const sciMatch = /^(\d+(?:\.\d+)?)[eE]([+-]?\d+)$/.exec(expr);
  if (sciMatch) {
    return `${sciMatch[1]} \\times 10^{${sciMatch[2]}}`;
  }

  // Greek letters & special constants
  const lower = expr.toLowerCase();
  if (GREEK_MAP[lower]) return GREEK_MAP[lower];

  // Subscripted identifiers like r_gas, k_b, v_0, x_1
  if (/^[a-zA-Z]+_[a-zA-Z0-9]+$/.test(expr)) {
    const [base, sub] = expr.split('_');
    const baseOut = GREEK_MAP[base.toLowerCase()] || base;
    return `${baseOut}_{${sub}}`;
  }

  // Relational replacements
  return expr
    .replace(/<=/g, ' \\le ')
    .replace(/>=/g, ' \\ge ')
    .replace(/!=/g, ' \\neq ');
}

/**
 * Renders LaTeX markup to safe HTML string via KaTeX with graceful error reporting.
 */
export function renderLatexToHtml(
  latex: string,
  displayMode = true
): LatexRenderResult {
  const trimmed = String(latex ?? '').trim();
  if (!trimmed) {
    return { ok: true, html: '' };
  }
  try {
    const html = katex.renderToString(trimmed, {
      displayMode,
      throwOnError: true,
      strict: 'ignore',
      trust: false,
      output: 'htmlAndMathml',
    });
    return { ok: true, html };
  } catch (err) {
    const fallbackHtml = katex.renderToString(trimmed, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      errorColor: '#ef4444',
    });
    return {
      ok: false,
      html: fallbackHtml,
      error: err instanceof Error ? err.message : 'Invalid LaTeX syntax',
    };
  }
}
