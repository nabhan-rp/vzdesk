import type {
  ExportCategory,
  Language,
  UnifiedLogDomain,
} from '../types/desk';
import { downloadTextFile, slugifyFilename } from './download';

/**
 * Neutralize spreadsheet CSV formula injection (Excel / LibreOffice Calc / Google Sheets).
 * Any cell beginning with =, +, -, @, tab, or CR is prefixed with a single quote before RFC-4180 quoting.
 */
export function sanitizeCsvCell(value: unknown): string {
  let raw = value === null || value === undefined ? '' : String(value);
  raw = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (/^[=+\-@\t\r]/.test(raw)) {
    raw = `'${raw}`;
  }
  const escaped = raw.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildSanitizedCsv(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map((h) => sanitizeCsvCell(h)).join(',');
  const dataLines = rows.map((row) =>
    headers.map((_, idx) => sanitizeCsvCell(row[idx] ?? '')).join(',')
  );
  // UTF-8 BOM ensures Excel/Calc open Indonesian/Unicode characters cleanly
  return `\uFEFF${[headerLine, ...dataLines].join('\n')}`;
}

export function escapeHtmlForPrint(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Automatically classify any exported filename / MIME type into a VZ Desk ExportCategory + extension.
 */
export function classifyExportFile(
  fileName: string,
  mimeType = ''
): { category: ExportCategory; format: string } {
  const lower = (fileName || '').trim().toLowerCase();
  const mime = (mimeType || '').trim().toLowerCase();

  if (lower.endsWith('.vzcite')) {
    return { category: 'citation', format: 'vzcite' };
  }
  if (lower.endsWith('.vzcite.json')) {
    return { category: 'citation', format: 'vzcite.json' };
  }
  if (lower.endsWith('.vzdesk') || /\.vz[a-z0-9]{2,8}$/.test(lower)) {
    const ext = lower.split('.').pop() || 'vz';
    return { category: 'vz_native', format: ext };
  }
  if (lower.endsWith('.anf') || lower.endsWith('.cvp') || lower.endsWith('.enc')) {
    const ext = lower.split('.').pop() || 'anf';
    return { category: 'vault_anf', format: ext };
  }
  if (lower.endsWith('.bib') || lower.endsWith('.ris') || lower.endsWith('.csl')) {
    const ext = lower.split('.').pop() || 'bib';
    return { category: 'citation', format: ext };
  }
  if (
    lower.includes('-log') ||
    lower.includes('_log') ||
    lower.includes('audit-log') ||
    lower.includes('export-history') ||
    lower.includes('riwayat-ekspor') ||
    lower.includes('activity-log')
  ) {
    const ext = lower.split('.').pop() || 'json';
    return { category: 'log_archive', format: ext };
  }
  if (lower.endsWith('.pdf') || mime === 'application/pdf') {
    return { category: 'pdf', format: 'pdf' };
  }
  if (
    /\.(docx|doc|odt|xlsx|xls|ods|pptx|ppt|odp|csv|tsv|md|markdown|html|htm|rtf|txt|odf|tex|vcf)$/.test(
      lower
    )
  ) {
    const ext = lower.split('.').pop() || 'txt';
    return { category: 'office', format: ext };
  }
  if (/\.(svg|png|jpg|jpeg|webp|gif|obj|stl|gltf|glb|mp4|webm|avif)$/.test(lower)) {
    const ext = lower.split('.').pop() || 'png';
    return { category: 'media_3d', format: ext };
  }
  if (lower.endsWith('.json') || mime.includes('json')) {
    return { category: 'log_archive', format: 'json' };
  }

  const fallbackExt = lower.includes('.') ? lower.split('.').pop() || 'bin' : 'bin';
  return { category: 'other', format: fallbackExt };
}

/**
 * Strict Zero-Knowledge allowlist sanitizer for Brankas .anf Vault audit metadata.
 * Guarantees passphrases, PINs, cryptographic keys, tokens, and raw ciphertexts NEVER enter logs or exports.
 */
const FORBIDDEN_SECRET_KEYS = /pass|pin|secret|key|cipher|salt|iv|token|auth|rawbytes|base64|body|content/i;

export function sanitizeVaultAuditMeta(
  raw: Record<string, unknown> | undefined
): Record<string, string | number | boolean> {
  if (!raw || typeof raw !== 'object') return {};
  const allowedKeys = new Set([
    'action',
    'fileName',
    'containerMode',
    'vzDocType',
    'vzDocTitle',
    'sizeBytes',
    'status',
    'backupId',
    'itemCount',
    'isDoubleArchive',
  ]);
  const clean: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (FORBIDDEN_SECRET_KEYS.test(k) || !allowedKeys.has(k)) continue;
    if (typeof v === 'string') clean[k] = v.slice(0, 180);
    else if (typeof v === 'number' && Number.isFinite(v)) clean[k] = v;
    else if (typeof v === 'boolean') clean[k] = v;
  }
  return clean;
}

export function formatBytesCompact(bytes: number | undefined): string {
  const n = Math.max(0, Number(bytes || 0));
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export interface StructuredLogExportInput {
  fileBaseName: string;
  reportTitle: string;
  sourceFeature: UnifiedLogDomain;
  headers: string[];
  rows: unknown[][];
  jsonRecords: Record<string, unknown>[];
  lang: Language;
  metaSummary?: string;
}

export function exportStructuredLogAsCsv(input: StructuredLogExportInput): string {
  const fileName = slugifyFilename(`${input.fileBaseName}-log`, 'csv');
  const csv = buildSanitizedCsv(input.headers, input.rows);
  downloadTextFile(fileName, csv, 'text/csv;charset=utf-8', {
    category: 'log_archive',
    sourceFeature: input.sourceFeature,
    docTitle: input.reportTitle,
    recordCount: input.rows.length,
    summaryNote: input.metaSummary,
  });
  return fileName;
}

export function exportStructuredLogAsJson(input: StructuredLogExportInput): string {
  const fileName = slugifyFilename(`${input.fileBaseName}-log`, 'json');
  const payload = {
    schema: 'vz-desk-log-archive/v2',
    exportedAt: new Date().toISOString(),
    sourceFeature: input.sourceFeature,
    reportTitle: input.reportTitle,
    recordCount: input.jsonRecords.length,
    summary: input.metaSummary || undefined,
    records: input.jsonRecords,
  };
  downloadTextFile(fileName, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8', {
    category: 'log_archive',
    sourceFeature: input.sourceFeature,
    docTitle: input.reportTitle,
    recordCount: input.jsonRecords.length,
    summaryNote: input.metaSummary,
  });
  return fileName;
}

/**
 * Generate a clean, self-contained printable HTML/PDF log summary report and download it
 * (avoids window.open popups in sandboxed iframe environments while remaining 100% printable to PDF).
 */
export function exportStructuredLogAsPrintableHtml(input: StructuredLogExportInput): string {
  const isId = input.lang === 'id';
  const fileName = slugifyFilename(`${input.fileBaseName}-log-report`, 'html');
  const nowStr = new Date().toLocaleString(isId ? 'id-ID' : 'en-US');

  const headCells = input.headers
    .map((h) => `<th>${escapeHtmlForPrint(h)}</th>`)
    .join('');
  const bodyRows = input.rows
    .map(
      (row) =>
        `<tr>${input.headers
          .map((_, idx) => `<td>${escapeHtmlForPrint(row[idx] ?? '')}</td>`)
          .join('')}</tr>`
    )
    .join('\n');

  const html = `<!doctype html>
<html lang="${isId ? 'id' : 'en'}">
<head>
<meta charset="utf-8" />
<title>${escapeHtmlForPrint(input.reportTitle)} — VZ Desk</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; margin: 32px; line-height: 1.45; }
  header { border-bottom: 2px solid #2563eb; padding-bottom: 12px; margin-bottom: 20px; }
  h1 { font-size: 20px; margin: 0 0 6px 0; }
  .meta { font-size: 12px; color: #475569; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; word-break: break-word; }
  th { background: #f8fafc; font-weight: 600; }
  tr:nth-child(even) td { background: #fafafa; }
  @media print { body { margin: 12mm; } }
</style>
</head>
<body>
  <header>
    <h1>${escapeHtmlForPrint(input.reportTitle)}</h1>
    <div class="meta">VZ Desk · ${escapeHtmlForPrint(input.sourceFeature)} · ${input.rows.length} ${isId ? 'catatan' : 'records'} · ${escapeHtmlForPrint(nowStr)}${input.metaSummary ? ` · ${escapeHtmlForPrint(input.metaSummary)}` : ''}</div>
  </header>
  <table>
    <thead><tr>${headCells}</tr></thead>
    <tbody>${bodyRows || `<tr><td colspan="${Math.max(1, input.headers.length)}">${isId ? 'Tidak ada catatan.' : 'No records.'}</td></tr>`}</tbody>
  </table>
</body>
</html>`;

  downloadTextFile(fileName, html, 'text/html;charset=utf-8', {
    category: 'log_archive',
    sourceFeature: input.sourceFeature,
    docTitle: input.reportTitle,
    recordCount: input.rows.length,
    summaryNote: input.metaSummary || (isId ? 'Laporan cetak HTML/PDF' : 'Printable HTML/PDF report'),
  });
  return fileName;
}
