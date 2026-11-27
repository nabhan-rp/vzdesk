import type { SheetData, SheetFormulaDialect } from '../types/desk';

const COL_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function colIndexToLetter(index: number): string {
  let n = index;
  let result = '';
  while (n >= 0) {
    result = COL_LETTERS[n % 26] + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

export function letterToColIndex(letters: string): number {
  let result = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    result = result * 26 + (upper.charCodeAt(i) - 64);
  }
  return result - 1;
}

export function parseCellRef(ref: string): { col: number; row: number } | null {
  const match = /^\$?([A-Z]+)\$?(\d+)$/i.exec(ref.trim());
  if (!match) return null;
  const col = letterToColIndex(match[1]);
  const row = parseInt(match[2], 10) - 1;
  if (col < 0 || row < 0) return null;
  return { col, row };
}

export function formatCellRef(col: number, row: number): string {
  return `${colIndexToLetter(col)}${row + 1}`;
}

export function expandRange(startRef: string, endRef: string): string[] {
  const start = parseCellRef(startRef);
  const end = parseCellRef(endRef);
  if (!start || !end) return [];
  const minCol = Math.min(start.col, end.col);
  const maxCol = Math.max(start.col, end.col);
  const minRow = Math.min(start.row, end.row);
  const maxRow = Math.max(start.row, end.row);
  const refs: string[] = [];
  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      refs.push(formatCellRef(c, r));
    }
  }
  return refs;
}

function expandRangeMatrix(startRef: string, endRef: string): string[][] {
  const start = parseCellRef(startRef);
  const end = parseCellRef(endRef);
  if (!start || !end) return [];
  const minCol = Math.min(start.col, end.col);
  const maxCol = Math.max(start.col, end.col);
  const minRow = Math.min(start.row, end.row);
  const maxRow = Math.max(start.row, end.row);
  const matrix: string[][] = [];
  for (let r = minRow; r <= maxRow; r++) {
    const rowRefs: string[] = [];
    for (let c = minCol; c <= maxCol; c++) {
      rowRefs.push(formatCellRef(c, r));
    }
    matrix.push(rowRefs);
  }
  return matrix;
}

export interface SheetFormulaDoc {
  name: string;
  category: 'math' | 'stats' | 'logic' | 'text' | 'date' | 'lookup' | 'finance';
  syntax: string;
  descriptionId: string;
  descriptionEn: string;
  standards: SheetFormulaDialect[];
}

export const SHEET_FORMULA_CATALOG: SheetFormulaDoc[] = [
  { name: 'SUM', category: 'math', syntax: '=SUM(A1:A10)', descriptionId: 'Menjumlahkan rentang angka', descriptionEn: 'Sums a range of numbers', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'AVERAGE', category: 'stats', syntax: '=AVERAGE(A1:A10)', descriptionId: 'Rata-rata aritmetika', descriptionEn: 'Arithmetic average', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'MEDIAN', category: 'stats', syntax: '=MEDIAN(A1:A10)', descriptionId: 'Nilai tengah (median)', descriptionEn: 'Median value', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'STDEV.S', category: 'stats', syntax: '=STDEV.S(A1:A10)', descriptionId: 'Simpangan baku sampel', descriptionEn: 'Sample standard deviation', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'VAR.S', category: 'stats', syntax: '=VAR.S(A1:A10)', descriptionId: 'Varians sampel', descriptionEn: 'Sample variance', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'MIN / MAX', category: 'stats', syntax: '=MIN(A1:A10)', descriptionId: 'Nilai terkecil / terbesar', descriptionEn: 'Minimum / maximum value', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'COUNT / COUNTA', category: 'stats', syntax: '=COUNTA(A1:A10)', descriptionId: 'Hitung sel angka / tidak kosong', descriptionEn: 'Count numeric / non-empty cells', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'SUMIF', category: 'stats', syntax: '=SUMIF(A1:A10, ">50", B1:B10)', descriptionId: 'Jumlah bersyarat (Excel/Sheets/Calc)', descriptionEn: 'Conditional sum', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'COUNTIF', category: 'stats', syntax: '=COUNTIF(A1:A10, ">50")', descriptionId: 'Hitung sel sesuai kriteria', descriptionEn: 'Conditional count', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'AVERAGEIF', category: 'stats', syntax: '=AVERAGEIF(A1:A10, ">0")', descriptionId: 'Rata-rata bersyarat', descriptionEn: 'Conditional average', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'IF', category: 'logic', syntax: '=IF(B2>=75, "Lulus", "Ulang")', descriptionId: 'Percabangan logika (dukung , atau ;)', descriptionEn: 'Conditional branch (supports , or ;)', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'IFS', category: 'logic', syntax: '=IFS(A1>=90,"A",A1>=80,"B",TRUE,"C")', descriptionId: 'Percabangan majemuk', descriptionEn: 'Multi-condition branching', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'IFERROR', category: 'logic', syntax: '=IFERROR(A1/B1, 0)', descriptionId: 'Nilai cadangan bila galat', descriptionEn: 'Fallback value on error', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'AND / OR / NOT', category: 'logic', syntax: '=AND(A1>0, B1<10)', descriptionId: 'Operator logika Boolean', descriptionEn: 'Boolean logic operators', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'VLOOKUP', category: 'lookup', syntax: '=VLOOKUP(E1, A2:C10, 3, FALSE)', descriptionId: 'Cari data vertikal di tabel', descriptionEn: 'Vertical table lookup', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'HLOOKUP', category: 'lookup', syntax: '=HLOOKUP(E1, A1:F3, 2, FALSE)', descriptionId: 'Cari data horizontal di tabel', descriptionEn: 'Horizontal table lookup', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'INDEX / MATCH', category: 'lookup', syntax: '=INDEX(B2:B10, MATCH(E1, A2:A10, 0))', descriptionId: 'Pencarian fleksibel lintas kolom', descriptionEn: 'Flexible lookup pair', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'CONCAT', category: 'text', syntax: '=CONCAT(A1, " - ", B1)', descriptionId: 'Gabung beberapa teks', descriptionEn: 'Concatenate text values', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'LEFT / RIGHT / MID', category: 'text', syntax: '=LEFT(A1, 4)', descriptionId: 'Ekstrak potongan karakter', descriptionEn: 'Extract substring', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'UPPER / LOWER / PROPER', category: 'text', syntax: '=PROPER(A1)', descriptionId: 'Ubah kapitalisasi huruf', descriptionEn: 'Change text casing', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'SUBSTITUTE / TRIM / LEN', category: 'text', syntax: '=SUBSTITUTE(A1, "-", " ")', descriptionId: 'Ganti teks, rapikan spasi, hitung panjang', descriptionEn: 'Replace text, trim spaces, length', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'ROUND / ROUNDUP / ROUNDDOWN', category: 'math', syntax: '=ROUND(A1, 2)', descriptionId: 'Pembulatan desimal presisi', descriptionEn: 'Precision decimal rounding', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'POWER / SQRT / ABS / MOD', category: 'math', syntax: '=POWER(A1, 2)', descriptionId: 'Pangkat, akar, absolut, sisa bagi', descriptionEn: 'Power, square root, abs, modulo', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'SIN / COS / TAN / LOG / LN', category: 'math', syntax: '=LOG(100, 10)', descriptionId: 'Trigonometri & logaritma ilmiah', descriptionEn: 'Trigonometry & logarithms', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'TODAY / NOW / YEAR / MONTH / DAY', category: 'date', syntax: '=TODAY()', descriptionId: 'Tanggal & waktu aktif ISO', descriptionEn: 'Current date/time functions', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'PMT / PV / FV / NPV', category: 'finance', syntax: '=PMT(0.08/12, 36, -50000000)', descriptionId: 'Perhitungan angsuran & arus kas finansial', descriptionEn: 'Loan payment & cash-flow finance', standards: ['excel', 'google', 'libreoffice'] },
];

export interface EvaluatedCell {
  raw: string;
  display: string;
  numeric: number | null;
  isFormula: boolean;
  error: string | null;
}

export function parseSheetNumericValue(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Indonesian / EU format: 1.000,50 or 1.250.000,75
  if (/^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/.test(trimmed)) {
    const normalized = trimmed.replace(/\./g, '').replace(',', '.');
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
  }

  // Indonesian dot-grouped integer: 1.000.000
  if (/^[+-]?\d{1,3}(?:\.\d{3}){2,}$/.test(trimmed)) {
    const normalized = trimmed.replace(/\./g, '');
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
  }

  // Single comma decimal without dot: 12,5 or 0,75
  if (/^[+-]?\d+,\d{1,2}$/.test(trimmed) || /^[+-]?\d+,\d{4,}$/.test(trimmed)) {
    const normalized = trimmed.replace(',', '.');
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
  }

  // US / standard format: 1,000.50 or 1,250,000
  if (/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(trimmed)) {
    const normalized = trimmed.replace(/,/g, '');
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
  }

  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }

  return null;
}

type FormulaVal = number | string | boolean;

function toNumber(v: FormulaVal): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const parsed = parseSheetNumericValue(String(v));
  if (parsed !== null) return parsed;
  if (String(v).trim() === '') return 0;
  throw new Error('#VALUE!');
}

function toBool(v: FormulaVal): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = String(v).trim().toUpperCase();
  if (s === 'TRUE' || s === 'BENAR') return true;
  if (s === 'FALSE' || s === 'SALAH' || s === '' || s === '0') return false;
  return true;
}

function splitTopLevelArgs(argsRaw: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let inQuote = false;
  let current = '';
  for (let i = 0; i < argsRaw.length; i++) {
    const ch = argsRaw[i];
    if (ch === '"') {
      if (inQuote && argsRaw[i + 1] === '"') {
        current += '""';
        i++;
      } else {
        inQuote = !inQuote;
        current += ch;
      }
      continue;
    }
    if (!inQuote) {
      if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      else if ((ch === ',' || ch === ';') && depth === 0) {
        args.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }
  if (current.trim().length > 0 || args.length > 0) {
    args.push(current.trim());
  }
  return args;
}

function matchCriteria(cellVal: FormulaVal, criteriaRaw: FormulaVal): boolean {
  const critStr = String(criteriaRaw).trim();
  const opMatch = /^(>=|<=|<>|!=|=|>|<)\s*(.+)$/.exec(critStr);
  if (opMatch) {
    const op = opMatch[1];
    const rhsRaw = opMatch[2].trim();
    const rhsNum = parseSheetNumericValue(rhsRaw);
    const lhsNum = typeof cellVal === 'number' ? cellVal : parseSheetNumericValue(String(cellVal));
    if (rhsNum !== null && lhsNum !== null) {
      if (op === '>=') return lhsNum >= rhsNum;
      if (op === '<=') return lhsNum <= rhsNum;
      if (op === '<>' || op === '!=') return lhsNum !== rhsNum;
      if (op === '=') return lhsNum === rhsNum;
      if (op === '>') return lhsNum > rhsNum;
      if (op === '<') return lhsNum < rhsNum;
    }
    const a = String(cellVal).toLowerCase();
    const b = rhsRaw.toLowerCase();
    if (op === '=' ) return a === b;
    if (op === '<>' || op === '!=') return a !== b;
    if (op === '>') return a > b;
    if (op === '<') return a < b;
    if (op === '>=') return a >= b;
    if (op === '<=') return a <= b;
  }
  const critNum = parseSheetNumericValue(critStr);
  const lhsNum = typeof cellVal === 'number' ? cellVal : parseSheetNumericValue(String(cellVal));
  if (critNum !== null && lhsNum !== null) return lhsNum === critNum;
  return String(cellVal).trim().toLowerCase() === critStr.toLowerCase();
}

function isRangeExpr(arg: string): [string, string] | null {
  const m = /^\$?([A-Z]+\d+)\s*:\s*\$?([A-Z]+\d+)$/i.exec(arg.trim());
  if (!m) return null;
  return [m[1].toUpperCase(), m[2].toUpperCase()];
}

function formatNumberDisplay(resultNum: number): string {
  if (!Number.isFinite(resultNum)) return '#NUM!';
  return Number.isInteger(resultNum)
    ? resultNum.toLocaleString('en-US')
    : Number(resultNum.toFixed(4)).toLocaleString('en-US', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 4,
      });
}

export function evaluateCellValue(
  ref: string,
  cells: Record<string, string>,
  visiting: Set<string> = new Set(),
  memo: Map<string, EvaluatedCell> = new Map()
): EvaluatedCell {
  const key = ref.toUpperCase();
  const cached = memo.get(key);
  if (cached) return cached;

  const raw = cells[key] ?? '';
  const trimmed = raw.trim();

  if (!trimmed.startsWith('=')) {
    const numeric = parseSheetNumericValue(trimmed);
    const res: EvaluatedCell = {
      raw,
      display: raw,
      numeric,
      isFormula: false,
      error: null,
    };
    memo.set(key, res);
    return res;
  }

  if (visiting.has(key)) {
    return {
      raw,
      display: '#CYCLE!',
      numeric: null,
      isFormula: true,
      error: '#CYCLE!',
    };
  }

  const nextVisiting = new Set(visiting);
  nextVisiting.add(key);

  const evalRefCell = (cellRef: string): EvaluatedCell => {
    const clean = cellRef.replace(/\$/g, '').toUpperCase();
    return evaluateCellValue(clean, cells, nextVisiting, memo);
  };

  const resolveCellVal = (cellRef: string): FormulaVal => {
    const ev = evalRefCell(cellRef);
    if (ev.error) throw new Error(ev.error);
    if (ev.numeric !== null) return ev.numeric;
    return ev.display;
  };

  const collectNumericArgs = (args: string[]): number[] => {
    const nums: number[] = [];
    for (const arg of args) {
      if (!arg) continue;
      const rng = isRangeExpr(arg);
      if (rng) {
        for (const r of expandRange(rng[0], rng[1])) {
          const ev = evalRefCell(r);
          if (ev.error) throw new Error(ev.error);
          if (ev.numeric !== null) nums.push(ev.numeric);
        }
      } else {
        const val = evalFormulaExpr(arg);
        if (typeof val === 'number') nums.push(val);
        else if (typeof val === 'boolean') nums.push(val ? 1 : 0);
        else {
          const parsed = parseSheetNumericValue(val);
          if (parsed !== null) nums.push(parsed);
        }
      }
    }
    return nums;
  };

  const collectAllValues = (args: string[]): FormulaVal[] => {
    const vals: FormulaVal[] = [];
    for (const arg of args) {
      if (!arg) continue;
      const rng = isRangeExpr(arg);
      if (rng) {
        for (const r of expandRange(rng[0], rng[1])) {
          vals.push(resolveCellVal(r));
        }
      } else {
        vals.push(evalFormulaExpr(arg));
      }
    }
    return vals;
  };

  const evaluateFunction = (fnNameRaw: string, argsRaw: string): FormulaVal => {
    const fn = fnNameRaw.toUpperCase();
    const args = argsRaw.trim() === '' ? [] : splitTopLevelArgs(argsRaw);

    if (fn === 'IFERROR') {
      try {
        return evalFormulaExpr(args[0] ?? '0');
      } catch {
        return evalFormulaExpr(args[1] ?? '""');
      }
    }

    if (fn === 'IF') {
      const cond = toBool(evalFormulaExpr(args[0] ?? 'FALSE'));
      return cond
        ? evalFormulaExpr(args[1] ?? 'TRUE')
        : evalFormulaExpr(args[2] ?? 'FALSE');
    }

    if (fn === 'IFS') {
      for (let i = 0; i + 1 < args.length; i += 2) {
        if (toBool(evalFormulaExpr(args[i]))) {
          return evalFormulaExpr(args[i + 1]);
        }
      }
      throw new Error('#N/A');
    }

    if (fn === 'AND') {
      return args.every((a) => toBool(evalFormulaExpr(a)));
    }
    if (fn === 'OR') {
      return args.some((a) => toBool(evalFormulaExpr(a)));
    }
    if (fn === 'NOT') {
      return !toBool(evalFormulaExpr(args[0] ?? 'FALSE'));
    }

    if (fn === 'SUM') {
      return collectNumericArgs(args).reduce((a, b) => a + b, 0);
    }
    if (fn === 'PRODUCT') {
      const nums = collectNumericArgs(args);
      return nums.length === 0 ? 0 : nums.reduce((a, b) => a * b, 1);
    }
    if (fn === 'AVERAGE' || fn === 'AVG') {
      const nums = collectNumericArgs(args);
      if (nums.length === 0) throw new Error('#DIV/0!');
      return nums.reduce((a, b) => a + b, 0) / nums.length;
    }
    if (fn === 'MEDIAN') {
      const nums = collectNumericArgs(args).sort((a, b) => a - b);
      if (nums.length === 0) return 0;
      const mid = Math.floor(nums.length / 2);
      return nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
    }
    if (fn === 'MIN') {
      const nums = collectNumericArgs(args);
      return nums.length === 0 ? 0 : Math.min(...nums);
    }
    if (fn === 'MAX') {
      const nums = collectNumericArgs(args);
      return nums.length === 0 ? 0 : Math.max(...nums);
    }
    if (fn === 'COUNT') {
      return collectNumericArgs(args).length;
    }
    if (fn === 'COUNTA') {
      return collectAllValues(args).filter((v) => String(v).trim() !== '').length;
    }
    if (fn === 'COUNTBLANK') {
      return collectAllValues(args).filter((v) => String(v).trim() === '').length;
    }
    if (fn === 'STDEV' || fn === 'STDEV.S' || fn === 'STDEV.P' || fn === 'VAR' || fn === 'VAR.S' || fn === 'VAR.P') {
      const nums = collectNumericArgs(args);
      const isPop = fn.endsWith('.P');
      if (nums.length < (isPop ? 1 : 2)) throw new Error('#DIV/0!');
      const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
      const variance =
        nums.reduce((a, b) => a + Math.pow(b - mean, 2), 0) /
        (isPop ? nums.length : nums.length - 1);
      return fn.startsWith('VAR') ? variance : Math.sqrt(variance);
    }

    if (fn === 'COUNTIF' || fn === 'SUMIF' || fn === 'AVERAGEIF') {
      const rng = isRangeExpr(args[0] ?? '');
      if (!rng) throw new Error('#VALUE!');
      const criteria = evalFormulaExpr(args[1] ?? '""');
      const evalRefs = expandRange(rng[0], rng[1]);
      const sumRng = args[2] ? isRangeExpr(args[2]) : null;
      const sumRefs = sumRng ? expandRange(sumRng[0], sumRng[1]) : evalRefs;
      let count = 0;
      let sum = 0;
      for (let i = 0; i < evalRefs.length; i++) {
        const val = resolveCellVal(evalRefs[i]);
        if (matchCriteria(val, criteria)) {
          count++;
          const targetRef = sumRefs[i];
          if (targetRef) {
            const ev = evalRefCell(targetRef);
            if (ev.numeric !== null) sum += ev.numeric;
          }
        }
      }
      if (fn === 'COUNTIF') return count;
      if (fn === 'SUMIF') return sum;
      if (count === 0) throw new Error('#DIV/0!');
      return sum / count;
    }

    // Math functions
    if (fn === 'ROUND' || fn === 'ROUNDUP' || fn === 'ROUNDDOWN') {
      const num = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const digits = args[1] ? Math.max(-6, Math.min(8, Math.round(toNumber(evalFormulaExpr(args[1]))))) : 0;
      const factor = Math.pow(10, digits);
      if (fn === 'ROUNDUP') return (num >= 0 ? Math.ceil(num * factor) : Math.floor(num * factor)) / factor;
      if (fn === 'ROUNDDOWN') return (num >= 0 ? Math.floor(num * factor) : Math.ceil(num * factor)) / factor;
      return Math.round(num * factor) / factor;
    }
    if (fn === 'FLOOR') {
      const n = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const sig = args[1] ? toNumber(evalFormulaExpr(args[1])) : 1;
      if (sig === 0) throw new Error('#DIV/0!');
      return Math.floor(n / sig) * sig;
    }
    if (fn === 'CEILING') {
      const n = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const sig = args[1] ? toNumber(evalFormulaExpr(args[1])) : 1;
      if (sig === 0) throw new Error('#DIV/0!');
      return Math.ceil(n / sig) * sig;
    }
    if (fn === 'ABS') return Math.abs(toNumber(evalFormulaExpr(args[0] ?? '0')));
    if (fn === 'INT') return Math.floor(toNumber(evalFormulaExpr(args[0] ?? '0')));
    if (fn === 'SQRT') {
      const n = toNumber(evalFormulaExpr(args[0] ?? '0'));
      if (n < 0) throw new Error('#NUM!');
      return Math.sqrt(n);
    }
    if (fn === 'POWER') {
      return Math.pow(toNumber(evalFormulaExpr(args[0] ?? '0')), toNumber(evalFormulaExpr(args[1] ?? '1')));
    }
    if (fn === 'MOD') {
      const a = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const b = toNumber(evalFormulaExpr(args[1] ?? '1'));
      if (b === 0) throw new Error('#DIV/0!');
      return ((a % b) + b) % b;
    }
    if (fn === 'PI') return Math.PI;
    if (fn === 'LOG') {
      const x = toNumber(evalFormulaExpr(args[0] ?? '1'));
      const base = args[1] ? toNumber(evalFormulaExpr(args[1])) : 10;
      if (x <= 0 || base <= 0 || base === 1) throw new Error('#NUM!');
      return Math.log(x) / Math.log(base);
    }
    if (fn === 'LOG10') {
      const x = toNumber(evalFormulaExpr(args[0] ?? '1'));
      if (x <= 0) throw new Error('#NUM!');
      return Math.log10(x);
    }
    if (fn === 'LN') {
      const x = toNumber(evalFormulaExpr(args[0] ?? '1'));
      if (x <= 0) throw new Error('#NUM!');
      return Math.log(x);
    }
    if (fn === 'EXP') return Math.exp(toNumber(evalFormulaExpr(args[0] ?? '0')));
    if (fn === 'SIN') return Math.sin(toNumber(evalFormulaExpr(args[0] ?? '0')));
    if (fn === 'COS') return Math.cos(toNumber(evalFormulaExpr(args[0] ?? '0')));
    if (fn === 'TAN') return Math.tan(toNumber(evalFormulaExpr(args[0] ?? '0')));

    // Text functions
    if (fn === 'CONCAT' || fn === 'CONCATENATE') {
      return collectAllValues(args).map((v) => String(v)).join('');
    }
    if (fn === 'LEFT') {
      const s = String(evalFormulaExpr(args[0] ?? '""'));
      const n = args[1] ? Math.max(0, Math.round(toNumber(evalFormulaExpr(args[1])))) : 1;
      return s.slice(0, n);
    }
    if (fn === 'RIGHT') {
      const s = String(evalFormulaExpr(args[0] ?? '""'));
      const n = args[1] ? Math.max(0, Math.round(toNumber(evalFormulaExpr(args[1])))) : 1;
      return n === 0 ? '' : s.slice(-n);
    }
    if (fn === 'MID') {
      const s = String(evalFormulaExpr(args[0] ?? '""'));
      const start = Math.max(1, Math.round(toNumber(evalFormulaExpr(args[1] ?? '1')))) - 1;
      const len = Math.max(0, Math.round(toNumber(evalFormulaExpr(args[2] ?? '0'))));
      return s.slice(start, start + len);
    }
    if (fn === 'LEN') return String(evalFormulaExpr(args[0] ?? '""')).length;
    if (fn === 'UPPER') return String(evalFormulaExpr(args[0] ?? '""')).toUpperCase();
    if (fn === 'LOWER') return String(evalFormulaExpr(args[0] ?? '""')).toLowerCase();
    if (fn === 'TRIM') return String(evalFormulaExpr(args[0] ?? '""')).trim().replace(/\s+/g, ' ');
    if (fn === 'PROPER') {
      return String(evalFormulaExpr(args[0] ?? '""')).replace(/\b\w/g, (c) => c.toUpperCase());
    }
    if (fn === 'SUBSTITUTE') {
      const src = String(evalFormulaExpr(args[0] ?? '""'));
      const oldText = String(evalFormulaExpr(args[1] ?? '""'));
      const newText = String(evalFormulaExpr(args[2] ?? '""'));
      if (!oldText) return src;
      return src.split(oldText).join(newText);
    }
    if (fn === 'FIND' || fn === 'SEARCH') {
      const needle = String(evalFormulaExpr(args[0] ?? '""'));
      const hay = String(evalFormulaExpr(args[1] ?? '""'));
      const startPos = args[2] ? Math.max(1, Math.round(toNumber(evalFormulaExpr(args[2])))) - 1 : 0;
      const idx =
        fn === 'SEARCH'
          ? hay.toLowerCase().indexOf(needle.toLowerCase(), startPos)
          : hay.indexOf(needle, startPos);
      if (idx === -1) throw new Error('#VALUE!');
      return idx + 1;
    }
    if (fn === 'TEXT') {
      const val = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const fmt = String(evalFormulaExpr(args[1] ?? '"0"'));
      if (fmt.includes('%')) return `${(val * 100).toFixed(1)}%`;
      const decMatch = /\.(0+)/.exec(fmt);
      const dec = decMatch ? decMatch[1].length : 0;
      return val.toFixed(dec);
    }

    // Date functions
    if (fn === 'TODAY') return new Date().toISOString().slice(0, 10);
    if (fn === 'NOW') return new Date().toISOString().replace('T', ' ').slice(0, 16);
    if (fn === 'YEAR' || fn === 'MONTH' || fn === 'DAY') {
      const rawDate = String(evalFormulaExpr(args[0] ?? '""'));
      const d = new Date(rawDate);
      if (Number.isNaN(d.getTime())) throw new Error('#VALUE!');
      if (fn === 'YEAR') return d.getUTCFullYear();
      if (fn === 'MONTH') return d.getUTCMonth() + 1;
      return d.getUTCDate();
    }

    // Lookup functions
    if (fn === 'VLOOKUP') {
      const lookupVal = evalFormulaExpr(args[0] ?? '""');
      const rng = isRangeExpr(args[1] ?? '');
      if (!rng) throw new Error('#REF!');
      const colIdx = Math.round(toNumber(evalFormulaExpr(args[2] ?? '1')));
      const matrix = expandRangeMatrix(rng[0], rng[1]);
      if (colIdx < 1 || (matrix[0] && colIdx > matrix[0].length)) throw new Error('#REF!');
      const needle = String(lookupVal).trim().toLowerCase();
      for (const row of matrix) {
        const firstVal = resolveCellVal(row[0]);
        if (String(firstVal).trim().toLowerCase() === needle) {
          return resolveCellVal(row[colIdx - 1]);
        }
      }
      throw new Error('#N/A');
    }

    if (fn === 'HLOOKUP') {
      const lookupVal = evalFormulaExpr(args[0] ?? '""');
      const rng = isRangeExpr(args[1] ?? '');
      if (!rng) throw new Error('#REF!');
      const rowIdx = Math.round(toNumber(evalFormulaExpr(args[2] ?? '1')));
      const matrix = expandRangeMatrix(rng[0], rng[1]);
      if (rowIdx < 1 || rowIdx > matrix.length || !matrix[0]) throw new Error('#REF!');
      const needle = String(lookupVal).trim().toLowerCase();
      for (let c = 0; c < matrix[0].length; c++) {
        const topVal = resolveCellVal(matrix[0][c]);
        if (String(topVal).trim().toLowerCase() === needle) {
          return resolveCellVal(matrix[rowIdx - 1][c]);
        }
      }
      throw new Error('#N/A');
    }

    if (fn === 'INDEX') {
      const rng = isRangeExpr(args[0] ?? '');
      if (!rng) throw new Error('#REF!');
      const matrix = expandRangeMatrix(rng[0], rng[1]);
      const rIdx = Math.round(toNumber(evalFormulaExpr(args[1] ?? '1'))) - 1;
      const cIdx = args[2] ? Math.round(toNumber(evalFormulaExpr(args[2]))) - 1 : 0;
      const refAt = matrix[rIdx]?.[cIdx];
      if (!refAt) throw new Error('#REF!');
      return resolveCellVal(refAt);
    }

    if (fn === 'MATCH') {
      const lookupVal = evalFormulaExpr(args[0] ?? '""');
      const rng = isRangeExpr(args[1] ?? '');
      if (!rng) throw new Error('#N/A');
      const refs = expandRange(rng[0], rng[1]);
      const needle = String(lookupVal).trim().toLowerCase();
      for (let i = 0; i < refs.length; i++) {
        if (String(resolveCellVal(refs[i])).trim().toLowerCase() === needle) {
          return i + 1;
        }
      }
      throw new Error('#N/A');
    }

    // Financial functions
    if (fn === 'PMT') {
      const rate = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const nper = toNumber(evalFormulaExpr(args[1] ?? '1'));
      const pv = toNumber(evalFormulaExpr(args[2] ?? '0'));
      const fv = args[3] ? toNumber(evalFormulaExpr(args[3])) : 0;
      if (nper === 0) throw new Error('#DIV/0!');
      if (rate === 0) return -(pv + fv) / nper;
      const pvif = Math.pow(1 + rate, nper);
      return (-rate * (pv * pvif + fv)) / (pvif - 1);
    }

    if (fn === 'FV') {
      const rate = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const nper = toNumber(evalFormulaExpr(args[1] ?? '0'));
      const pmt = toNumber(evalFormulaExpr(args[2] ?? '0'));
      const pv = args[3] ? toNumber(evalFormulaExpr(args[3])) : 0;
      if (rate === 0) return -(pv + pmt * nper);
      const pvif = Math.pow(1 + rate, nper);
      return -(pv * pvif + (pmt * (pvif - 1)) / rate);
    }

    if (fn === 'PV') {
      const rate = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const nper = toNumber(evalFormulaExpr(args[1] ?? '0'));
      const pmt = toNumber(evalFormulaExpr(args[2] ?? '0'));
      const fv = args[3] ? toNumber(evalFormulaExpr(args[3])) : 0;
      if (rate === 0) return -(fv + pmt * nper);
      const pvif = Math.pow(1 + rate, nper);
      return -(fv + (pmt * (pvif - 1)) / rate) / pvif;
    }

    if (fn === 'NPV') {
      const rate = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const cashflows = collectNumericArgs(args.slice(1));
      return cashflows.reduce((acc, cf, idx) => acc + cf / Math.pow(1 + rate, idx + 1), 0);
    }

    if (fn === 'IRR') {
      const cashflows = collectNumericArgs(args);
      if (cashflows.length < 2) throw new Error('#NUM!');
      let guess = 0.1;
      for (let iter = 0; iter < 50; iter++) {
        let npv = 0;
        let dNpv = 0;
        for (let t = 0; t < cashflows.length; t++) {
          const denom = Math.pow(1 + guess, t);
          npv += cashflows[t] / denom;
          if (t > 0) dNpv -= (t * cashflows[t]) / Math.pow(1 + guess, t + 1);
        }
        if (Math.abs(npv) < 1e-7) return guess;
        if (Math.abs(dNpv) < 1e-9) break;
        guess -= npv / dNpv;
      }
      return guess;
    }

    throw new Error('#NAME?');
  };

  // Safe recursive-descent formula parser (supports strings, booleans, comparisons, arithmetic, cell refs, functions)
  const evalFormulaExpr = (source: string): FormulaVal => {
    const src = source.trim();
    if (!src) return 0;

    type Tok =
      | { kind: 'num'; val: number }
      | { kind: 'str'; val: string }
      | { kind: 'bool'; val: boolean }
      | { kind: 'ref'; val: string }
      | { kind: 'fn'; name: string; rawArgs: string }
      | { kind: 'op'; val: string };

    const tokens: Tok[] = [];
    let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      // String literal
      if (ch === '"') {
        i++;
        let s = '';
        while (i < src.length) {
          if (src[i] === '"' && src[i + 1] === '"') {
            s += '"';
            i += 2;
          } else if (src[i] === '"') {
            i++;
            break;
          } else {
            s += src[i++];
          }
        }
        tokens.push({ kind: 'str', val: s });
        continue;
      }
      // Two-char comparison operators
      const two = src.slice(i, i + 2);
      if (two === '>=' || two === '<=' || two === '<>' || two === '!=') {
        tokens.push({ kind: 'op', val: two });
        i += 2;
        continue;
      }
      if ('+-*/^()=<>&'.includes(ch)) {
        tokens.push({ kind: 'op', val: ch });
        i++;
        continue;
      }
      // Number
      if (/[0-9.]/.test(ch)) {
        let numStr = '';
        while (i < src.length && /[0-9.]/.test(src[i])) numStr += src[i++];
        const n = Number(numStr);
        if (Number.isNaN(n)) throw new Error('#VALUE!');
        tokens.push({ kind: 'num', val: n });
        continue;
      }
      // Identifier (function call, cell ref, or TRUE/FALSE)
      if (/[A-Za-z_$]/.test(ch)) {
        let ident = '';
        while (i < src.length && /[A-Za-z0-9_.$]/.test(src[i])) ident += src[i++];
        // Skip optional whitespace before '('
        let look = i;
        while (look < src.length && /\s/.test(src[look])) look++;
        if (src[look] === '(') {
          let depth = 0;
          let inQ = false;
          let j = look + 1;
          while (j < src.length) {
            if (src[j] === '"') {
              if (inQ && src[j + 1] === '"') {
                j += 2;
                continue;
              }
              inQ = !inQ;
            } else if (!inQ) {
              if (src[j] === '(') depth++;
              else if (src[j] === ')') {
                if (depth === 0) break;
                depth--;
              }
            }
            j++;
          }
          if (src[j] !== ')') throw new Error('#ERR!');
          const rawArgs = src.slice(look + 1, j);
          tokens.push({ kind: 'fn', name: ident, rawArgs });
          i = j + 1;
          continue;
        }
        const upper = ident.toUpperCase();
        if (upper === 'TRUE') {
          tokens.push({ kind: 'bool', val: true });
        } else if (upper === 'FALSE') {
          tokens.push({ kind: 'bool', val: false });
        } else if (parseCellRef(ident)) {
          tokens.push({ kind: 'ref', val: ident.replace(/\$/g, '').toUpperCase() });
        } else {
          throw new Error('#NAME?');
        }
        continue;
      }
      throw new Error('#NAME?');
    }

    let pos = 0;

    const parseComparison = (): FormulaVal => {
      let left = parseConcat();
      while (
        pos < tokens.length &&
        tokens[pos].kind === 'op' &&
        ['=', '<>', '!=', '<', '>', '<=', '>='].includes((tokens[pos] as { kind: 'op'; val: string }).val)
      ) {
        const op = (tokens[pos++] as { kind: 'op'; val: string }).val;
        const right = parseConcat();
        const lNum = typeof left === 'number' ? left : parseSheetNumericValue(String(left));
        const rNum = typeof right === 'number' ? right : parseSheetNumericValue(String(right));
        if (lNum !== null && rNum !== null) {
          if (op === '=') left = lNum === rNum;
          else if (op === '<>' || op === '!=') left = lNum !== rNum;
          else if (op === '<') left = lNum < rNum;
          else if (op === '>') left = lNum > rNum;
          else if (op === '<=') left = lNum <= rNum;
          else if (op === '>=') left = lNum >= rNum;
        } else {
          const ls = String(left).toLowerCase();
          const rs = String(right).toLowerCase();
          if (op === '=') left = ls === rs;
          else if (op === '<>' || op === '!=') left = ls !== rs;
          else if (op === '<') left = ls < rs;
          else if (op === '>') left = ls > rs;
          else if (op === '<=') left = ls <= rs;
          else if (op === '>=') left = ls >= rs;
        }
      }
      return left;
    };

    const parseConcat = (): FormulaVal => {
      let left = parseAddSub();
      while (pos < tokens.length && tokens[pos].kind === 'op' && (tokens[pos] as { kind: 'op'; val: string }).val === '&') {
        pos++;
        const right = parseAddSub();
        left = `${String(left)}${String(right)}`;
      }
      return left;
    };

    const parseAddSub = (): FormulaVal => {
      let left = parseMulDiv();
      while (
        pos < tokens.length &&
        tokens[pos].kind === 'op' &&
        ((tokens[pos] as { kind: 'op'; val: string }).val === '+' ||
          (tokens[pos] as { kind: 'op'; val: string }).val === '-')
      ) {
        const op = (tokens[pos++] as { kind: 'op'; val: string }).val;
        const right = parseMulDiv();
        left = op === '+' ? toNumber(left) + toNumber(right) : toNumber(left) - toNumber(right);
      }
      return left;
    };

    const parseMulDiv = (): FormulaVal => {
      let left = parsePower();
      while (
        pos < tokens.length &&
        tokens[pos].kind === 'op' &&
        ((tokens[pos] as { kind: 'op'; val: string }).val === '*' ||
          (tokens[pos] as { kind: 'op'; val: string }).val === '/')
      ) {
        const op = (tokens[pos++] as { kind: 'op'; val: string }).val;
        const right = parsePower();
        const rNum = toNumber(right);
        if (op === '/') {
          if (rNum === 0) throw new Error('#DIV/0!');
          left = toNumber(left) / rNum;
        } else {
          left = toNumber(left) * rNum;
        }
      }
      return left;
    };

    const parsePower = (): FormulaVal => {
      let left = parseUnary();
      while (
        pos < tokens.length &&
        tokens[pos].kind === 'op' &&
        (tokens[pos] as { kind: 'op'; val: string }).val === '^'
      ) {
        pos++;
        const right = parseUnary();
        left = Math.pow(toNumber(left), toNumber(right));
      }
      return left;
    };

    const parseUnary = (): FormulaVal => {
      const tok = tokens[pos];
      if (!tok) throw new Error('#ERR!');
      if (tok.kind === 'op' && tok.val === '+') {
        pos++;
        return toNumber(parseUnary());
      }
      if (tok.kind === 'op' && tok.val === '-') {
        pos++;
        return -toNumber(parseUnary());
      }
      if (tok.kind === 'op' && tok.val === '(') {
        pos++;
        const val = parseComparison();
        const closing = tokens[pos];
        if (!closing || closing.kind !== 'op' || closing.val !== ')') throw new Error('#ERR!');
        pos++;
        return val;
      }
      pos++;
      if (tok.kind === 'num') return tok.val;
      if (tok.kind === 'str') return tok.val;
      if (tok.kind === 'bool') return tok.val;
      if (tok.kind === 'ref') return resolveCellVal(tok.val);
      if (tok.kind === 'fn') return evaluateFunction(tok.name, tok.rawArgs);
      throw new Error('#ERR!');
    };

    const out = parseComparison();
    if (pos !== tokens.length) throw new Error('#ERR!');
    return out;
  };

  try {
    const formula = trimmed.slice(1).trim();
    const val = evalFormulaExpr(formula);
    if (typeof val === 'number') {
      const evaluated: EvaluatedCell = {
        raw,
        display: formatNumberDisplay(val),
        numeric: Number.isFinite(val) ? val : null,
        isFormula: true,
        error: Number.isFinite(val) ? null : '#NUM!',
      };
      memo.set(key, evaluated);
      return evaluated;
    }
    if (typeof val === 'boolean') {
      const evaluated: EvaluatedCell = {
        raw,
        display: val ? 'TRUE' : 'FALSE',
        numeric: null,
        isFormula: true,
        error: null,
      };
      memo.set(key, evaluated);
      return evaluated;
    }
    const evaluated: EvaluatedCell = {
      raw,
      display: String(val),
      numeric: parseSheetNumericValue(String(val)),
      isFormula: true,
      error: null,
    };
    memo.set(key, evaluated);
    return evaluated;
  } catch (err) {
    const code = err instanceof Error && err.message.startsWith('#') ? err.message : '#ERR!';
    const failed: EvaluatedCell = {
      raw,
      display: code,
      numeric: null,
      isFormula: true,
      error: code,
    };
    memo.set(key, failed);
    return failed;
  }
}

export function evaluateSheet(sheet: SheetData): Record<string, EvaluatedCell> {
  const memo = new Map<string, EvaluatedCell>();
  const output: Record<string, EvaluatedCell> = {};
  for (let r = 0; r < sheet.rows; r++) {
    for (let c = 0; c < sheet.columns; c++) {
      const ref = formatCellRef(c, r);
      if (sheet.cells[ref] !== undefined) {
        output[ref] = evaluateCellValue(ref, sheet.cells, new Set(), memo);
      }
    }
  }
  return output;
}

export function sheetToCsv(sheet: SheetData, useEvaluated = true): string {
  const evaluated = useEvaluated ? evaluateSheet(sheet) : null;
  const lines: string[] = [];
  for (let r = 0; r < sheet.rows; r++) {
    const rowValues: string[] = [];
    let hasValue = false;
    for (let c = 0; c < sheet.columns; c++) {
      const ref = formatCellRef(c, r);
      const raw = sheet.cells[ref] ?? '';
      const val =
        useEvaluated && evaluated?.[ref]
          ? evaluated[ref].numeric !== null && evaluated[ref].isFormula
            ? String(evaluated[ref].numeric)
            : evaluated[ref].display
          : raw;
      if (val !== '') hasValue = true;
      const escaped = /[",\n]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val;
      rowValues.push(escaped);
    }
    if (hasValue || r < 5) {
      lines.push(rowValues.join(','));
    }
  }
  return lines.join('\n');
}

export function parseCsvToSheet(csvText: string): SheetData {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentField);
        currentField = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  const maxCols = Math.max(6, ...rows.map((r) => r.length));
  const totalRows = Math.max(12, rows.length + 2);
  const cells: Record<string, string> = {};

  rows.forEach((row, rIdx) => {
    row.forEach((val, cIdx) => {
      if (val !== '') {
        cells[formatCellRef(cIdx, rIdx)] = val;
      }
    });
  });

  return {
    columns: Math.min(26, maxCols),
    rows: Math.min(100, totalRows),
    cells,
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function sheetToExcelXml(title: string, sheet: SheetData): string {
  const evaluated = evaluateSheet(sheet);
  const rowsXml: string[] = [];

  for (let r = 0; r < sheet.rows; r++) {
    const cellsXml: string[] = [];
    for (let c = 0; c < sheet.columns; c++) {
      const ref = formatCellRef(c, r);
      const ev = evaluated[ref];
      if (!ev || ev.raw === '') {
        cellsXml.push('<Cell><Data ss:Type="String"></Data></Cell>');
      } else if (ev.numeric !== null && !ev.error) {
        cellsXml.push(`<Cell><Data ss:Type="Number">${ev.numeric}</Data></Cell>`);
      } else {
        cellsXml.push(`<Cell><Data ss:Type="String">${escapeXml(ev.display)}</Data></Cell>`);
      }
    }
    rowsXml.push(`<Row>${cellsXml.join('')}</Row>`);
  }

  const safeSheetName = escapeXml(title.slice(0, 31) || 'VZ Sheet');
  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="${safeSheetName}">
    <Table>
      ${rowsXml.join('\n      ')}
    </Table>
  </Worksheet>
</Workbook>`;
}
