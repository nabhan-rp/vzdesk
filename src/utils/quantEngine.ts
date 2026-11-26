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
};

function applyMathFn(name: string, args: number[]): number {
  const a = args[0] ?? 0;
  switch (name) {
    case 'sin':
      return Math.sin(a);
    case 'cos':
      return Math.cos(a);
    case 'tan':
      return Math.tan(a);
    case 'sqrt':
      return Math.sqrt(a);
    case 'abs':
      return Math.abs(a);
    case 'log':
    case 'log10':
      return Math.log10(a);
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
  vars: Record<string, number> = {}
): { ok: true; value: number } | { ok: false; error: string } {
  const trimmed = expr.trim();
  if (!trimmed) return { ok: false, error: 'Empty expression' };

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
          return applyMathFn(tok.value, args);
        }
        if (tok.value in vars) return vars[tok.value];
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

export interface SummaryStats {
  count: number;
  mean: number;
  median: number;
  min: number;
  max: number;
  stdDev: number;
}

export function computeSummaryStats(values: number[]): SummaryStats {
  const clean = values.filter((v) => Number.isFinite(v));
  const n = clean.length;
  if (n === 0) {
    return { count: 0, mean: 0, median: 0, min: 0, max: 0, stdDev: 0 };
  }
  const sorted = [...clean].sort((a, b) => a - b);
  const sum = clean.reduce((acc, v) => acc + v, 0);
  const mean = sum / n;
  const median = n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  const variance =
    n > 1 ? clean.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (n - 1) : 0;
  return {
    count: n,
    mean,
    median,
    min: sorted[0],
    max: sorted[n - 1],
    stdDev: Math.sqrt(variance),
  };
}

export interface OlsRegressionResult {
  n: number;
  slope: number;
  intercept: number;
  r: number;
  rSquared: number;
  standardError: number;
  xStats: SummaryStats;
  yStats: SummaryStats;
  points: { id: string; label: string; x: number; y: number; yHat: number; residual: number }[];
}

export function computeOlsRegression(rows: EkonometricsRow[]): OlsRegressionResult {
  const valid = rows.filter((r) => Number.isFinite(r.x) && Number.isFinite(r.y));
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
      standardError: 0,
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

  let sse = 0;
  const points = valid.map((row) => {
    const yHat = intercept + slope * row.x;
    const residual = row.y - yHat;
    sse += residual * residual;
    return { ...row, yHat, residual };
  });

  const standardError = n > 2 ? Math.sqrt(sse / (n - 2)) : 0;
  return { n, slope, intercept, r, rSquared, standardError, xStats, yStats, points };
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
export function exportContactsToVcf(contacts: ContactEntry[]): string {
  return contacts
    .map((c) => {
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${c.name.replace(/[\r\n]/g, ' ')}`,
        `ORG:${c.org.replace(/[\r\n]/g, ' ')}`,
        `TITLE:${c.role.replace(/[\r\n]/g, ' ')}`,
        `EMAIL;TYPE=INTERNET,PREF:${c.ssoEmail.trim()}`,
      ];
      if (c.imyMail) {
        lines.push(`EMAIL;TYPE=INTERNET:${c.imyMail.trim()}`);
      }
      if (c.phone) {
        lines.push(`TEL;TYPE=CELL:${c.phone.trim()}`);
      }
      lines.push(`CATEGORIES:${c.groupTag.replace(/[\r\n]/g, ' ')}`);
      lines.push('END:VCARD');
      return lines.join('\r\n');
    })
    .join('\r\n');
}

export function parseVcfContacts(vcfText: string): Omit<ContactEntry, 'id'>[] {
  const cards = vcfText.split(/END:VCARD/i);
  const parsed: Omit<ContactEntry, 'id'>[] = [];
  for (const raw of cards) {
    if (!/BEGIN:VCARD/i.test(raw)) continue;
    const getField = (prefix: string) => {
      const m = raw.match(new RegExp(`^${prefix}[^:]*:(.+)$`, 'im'));
      return m ? m[1].trim() : '';
    };
    const name = getField('FN');
    const emailMatches = Array.from(raw.matchAll(/^EMAIL[^:]*:(.+)$/gim)).map((m) => m[1].trim());
    const ssoEmail = emailMatches[0] || '';
    if (!name && !ssoEmail) continue;
    parsed.push({
      name: name || ssoEmail.split('@')[0],
      ssoEmail,
      imyMail: emailMatches[1] || undefined,
      org: getField('ORG') || 'VZ Ecosystem',
      role: getField('TITLE') || 'Member',
      phone: getField('TEL') || undefined,
      groupTag: getField('CATEGORIES') || 'Imported',
    });
  }
  return parsed;
}

function escapeSvg(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportDrawToSvg(data: DrawData): string {
  const els = data.shapes
    .map((s) => {
      if (s.kind === 'rect') {
        return `  <rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="8" fill="${escapeSvg(s.fill)}" stroke="${escapeSvg(s.stroke)}" stroke-width="${s.strokeWidth}" />`;
      }
      if (s.kind === 'ellipse') {
        return `  <ellipse cx="${s.x + s.w / 2}" cy="${s.y + s.h / 2}" rx="${Math.abs(s.w / 2)}" ry="${Math.abs(s.h / 2)}" fill="${escapeSvg(s.fill)}" stroke="${escapeSvg(s.stroke)}" stroke-width="${s.strokeWidth}" />`;
      }
      if (s.kind === 'line') {
        return `  <line x1="${s.x}" y1="${s.y}" x2="${s.x + s.w}" y2="${s.y + s.h}" stroke="${escapeSvg(s.stroke)}" stroke-width="${s.strokeWidth}" stroke-linecap="round" />`;
      }
      return `  <text x="${s.x}" y="${s.y + 20}" fill="${escapeSvg(s.stroke)}" font-family="Plus Jakarta Sans, sans-serif" font-size="18" font-weight="600">${escapeSvg(s.text || 'Label')}</text>`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${data.width} ${data.height}" width="${data.width}" height="${data.height}">\n  <rect width="100%" height="100%" fill="${escapeSvg(data.background)}" />\n${els}\n</svg>`;
}

export function exportDesignToSvg(data: DesignData): string {
  const els = data.layers
    .map((l) => {
      if (l.kind === 'rect') {
        return `  <rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" rx="${l.radius ?? 0}" fill="${escapeSvg(l.fill)}" opacity="${l.opacity}" />`;
      }
      if (l.kind === 'circle') {
        const r = Math.min(l.w, l.h) / 2;
        return `  <circle cx="${l.x + l.w / 2}" cy="${l.y + l.h / 2}" r="${r}" fill="${escapeSvg(l.fill)}" opacity="${l.opacity}" />`;
      }
      return `  <text x="${l.x}" y="${l.y + (l.fontSize || 28)}" fill="${escapeSvg(l.textColor || l.fill)}" font-family="Plus Jakarta Sans, sans-serif" font-size="${l.fontSize || 28}" font-weight="700" opacity="${l.opacity}">${escapeSvg(l.text || l.name)}</text>`;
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
