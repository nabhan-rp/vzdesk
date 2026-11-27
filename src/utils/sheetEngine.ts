import type { SheetData } from '../types/desk';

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
  const match = /^([A-Z]+)(\d+)$/i.exec(ref.trim());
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

// Safe recursive-descent arithmetic expression parser (no eval / Function)
function evaluateArithmetic(expr: string): number {
  const tokens: string[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ('+-*/()'.includes(ch)) {
      tokens.push(ch);
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let num = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        num += expr[i++];
      }
      tokens.push(num);
      continue;
    }
    throw new Error('#NAME?');
  }

  let pos = 0;

  function parseExpression(): number {
    let left = parseTerm();
    while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
      const op = tokens[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseFactor();
    while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/')) {
      const op = tokens[pos++];
      const right = parseFactor();
      if (op === '/') {
        if (right === 0) throw new Error('#DIV/0!');
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseFactor(): number {
    if (tokens[pos] === '+') {
      pos++;
      return parseFactor();
    }
    if (tokens[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    if (tokens[pos] === '(') {
      pos++;
      const val = parseExpression();
      if (tokens[pos] !== ')') throw new Error('#ERR!');
      pos++;
      return val;
    }
    const token = tokens[pos++];
    if (token === undefined) throw new Error('#ERR!');
    const n = Number(token);
    if (Number.isNaN(n)) throw new Error('#VALUE!');
    return n;
  }

  const value = parseExpression();
  if (pos !== tokens.length) throw new Error('#ERR!');
  return value;
}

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

  // Indonesian dot-grouped integer: 1.000.000 (at least two dot-separated 3-digit groups)
  if (/^[+-]?\d{1,3}(?:\.\d{3}){2,}$/.test(trimmed)) {
    const normalized = trimmed.replace(/\./g, '');
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
  }

  // Single comma decimal without dot: 12,5 or 0,75 (not 3-digit thousands like 1,000)
  if (/^[+-]?\d+,\d{1,2}$/.test(trimmed) || /^[+-]?\d+,\d{4,}$/.test(trimmed)) {
    const normalized = trimmed.replace(',', '.');
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
  }

  // US / standard format: 1,000.50 or 1,250,000 or 1234.56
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

  const resolveNumeric = (cellRef: string): number => {
    const ev = evaluateCellValue(cellRef, cells, nextVisiting, memo);
    if (ev.error) throw new Error(ev.error);
    return ev.numeric ?? 0;
  };

  try {
    let formula = trimmed.slice(1).trim();

    // Evaluate aggregate functions: SUM, AVG, AVERAGE, MIN, MAX, COUNT, ROUND
    const fnRegex = /\b(SUM|AVERAGE|AVG|MIN|MAX|COUNT|ROUND)\(([^()]*)\)/gi;
    let safety = 0;
    while (fnRegex.test(formula) && safety < 20) {
      safety++;
      formula = formula.replace(fnRegex, (_match, fnNameRaw: string, argsRaw: string) => {
        const fnName = fnNameRaw.toUpperCase();
        const parts = argsRaw
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);

        if (fnName === 'ROUND') {
          const valExpr = parts[0] ?? '0';
          const digits = parts[1] ? Math.max(0, Math.min(8, Math.round(Number(parts[1])))) : 0;
          const resolvedExpr = replaceCellRefs(valExpr, resolveNumeric);
          const num = evaluateArithmetic(resolvedExpr);
          const factor = Math.pow(10, digits);
          return String(Math.round(num * factor) / factor);
        }

        const values: number[] = [];
        for (const part of parts) {
          if (part.includes(':')) {
            const [s, e] = part.split(':');
            for (const r of expandRange(s, e)) {
              const ev = evaluateCellValue(r, cells, nextVisiting, memo);
              if (ev.error) throw new Error(ev.error);
              if (ev.numeric !== null) {
                values.push(ev.numeric);
              }
            }
          } else if (parseCellRef(part)) {
            const ev = evaluateCellValue(part, cells, nextVisiting, memo);
            if (ev.error) throw new Error(ev.error);
            if (ev.numeric !== null) values.push(ev.numeric);
          } else {
            const num = Number(part);
            if (!Number.isNaN(num)) values.push(num);
          }
        }

        if (fnName === 'COUNT') return String(values.length);
        if (values.length === 0) return '0';
        if (fnName === 'SUM') return String(values.reduce((a, b) => a + b, 0));
        if (fnName === 'AVG' || fnName === 'AVERAGE') {
          return String(values.reduce((a, b) => a + b, 0) / values.length);
        }
        if (fnName === 'MIN') return String(Math.min(...values));
        if (fnName === 'MAX') return String(Math.max(...values));
        return '0';
      });
    }

    const arithmeticExpr = replaceCellRefs(formula, resolveNumeric);
    const resultNum = evaluateArithmetic(arithmeticExpr);
    const formatted = Number.isInteger(resultNum)
      ? resultNum.toLocaleString('en-US')
      : Number(resultNum.toFixed(2)).toLocaleString('en-US', {
          minimumFractionDigits: 0,
          maximumFractionDigits: 2,
        });

    const evaluated: EvaluatedCell = {
      raw,
      display: formatted,
      numeric: resultNum,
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

function replaceCellRefs(expr: string, resolver: (ref: string) => number): string {
  return expr.replace(/\b([A-Z]+\d+)\b/gi, (match) => {
    const val = resolver(match.toUpperCase());
    return val < 0 ? `(0${val})` : String(val);
  });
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
