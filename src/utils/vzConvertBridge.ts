/**
 * VZ Desk Dual-Mode Office Converter Bridge
 *
 * Mode 1 — Offline / Cepat (Lokal):
 *   100% in-browser full-fidelity conversion (zero upload, works offline, compresses
 *   embedded images locally into WebP).
 *
 * Mode 2 — Online (VZ Convert · convert.vz.gay):
 *   - For native XML/OpenDocument/ZIP formats (<= 10 MB): parses at full fidelity and
 *     uploads compressed embedded images to Workspace R2 storage so documents stay fast
 *     and well within cloud row limits.
 *   - For legacy binary Office (.doc/.xls/.ppt), PDF (+ optional OCR), Apple iWork
 *     (.pages/.numbers/.key), eBooks (.epub/.mobi/.azw3), TeX/RST/Org, and CAD/vector
 *     formats (.cdr/.ai/.dwg/.dxf/.vsd/.emf/.wmf/.eps), or oversized files (> 10 MB):
 *     routes through VZ Desk's server proxy to convert.vz.gay, polls job status, downloads
 *     the normalized OpenXML/SVG/text artifact, and opens it directly in VZ Desk.
 */
import {
  convertOfficeOrLibreFileToVzDesk,
  OFFICE_AUTO_CONVERT_ACCEPT,
  type ConvertedOfficeDocument,
} from './officeConverter';

export type ConversionMode = 'offline' | 'online';

export type ConversionRouteKind = 'local_native' | 'vz_convert_online' | 'needs_online_mode';

export interface OnlineConvertTarget {
  sourceExt: string;
  targetFormat: 'docx' | 'xlsx' | 'pptx' | 'svg' | 'txt';
  targetExt: 'docx' | 'xlsx' | 'pptx' | 'svg' | 'txt';
  supportsOcr: boolean;
}

export interface ConversionRouteDecision {
  route: ConversionRouteKind;
  sourceExt: string;
  onlineTarget?: OnlineConvertTarget;
  reasonId?: string;
  reasonEn?: string;
}

export interface DualModeConvertOptions {
  mode: ConversionMode;
  ocrEnabled?: boolean;
  ocrLanguage?: string;
  bearerToken?: string | null;
  onProgress?: (stage: {
    percent: number;
    messageId: string;
    messageEn: string;
  }) => void;
}

export interface DualModeConvertResult {
  ok: boolean;
  converted?: ConvertedOfficeDocument;
  engineUsed?: 'offline_local' | 'online_local_r2' | 'online_vz_convert';
  suggestOnlineMode?: boolean;
  errorId?: string;
  errorEn?: string;
}

export const CONVERSION_MODE_STORAGE_KEY = 'vzdesk_office_convert_mode';
export const ONLINE_CONVERT_LARGE_FILE_THRESHOLD = 10 * 1024 * 1024; // 10 MB
export const ONLINE_CONVERT_MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

export const OFFICE_ONLINE_CONVERT_ACCEPT = [
  OFFICE_AUTO_CONVERT_ACCEPT,
  '.pdf',
  '.dot',
  '.dotx',
  '.pages',
  '.wps',
  '.wpd',
  '.epub',
  '.mobi',
  '.azw3',
  '.fb2',
  '.tex',
  '.rst',
  '.org',
  '.djvu',
  '.xps',
  '.xlsm',
  '.xlsb',
  '.numbers',
  '.sxc',
  '.dbf',
  '.ppt',
  '.pps',
  '.ppsx',
  '.key',
  '.cdr',
  '.ai',
  '.vsd',
  '.emf',
  '.wmf',
  '.eps',
  '.dwg',
  '.dxf',
].join(',');

const NATIVE_LOCAL_EXTENSIONS = new Set([
  'docx',
  'odt',
  'fodt',
  'rtf',
  'html',
  'htm',
  'md',
  'markdown',
  'txt',
  'xlsx',
  'ods',
  'fods',
  'csv',
  'tsv',
  'pptx',
  'odp',
  'fodp',
  'odg',
  'fodg',
  'svg',
  'bib',
  'ris',
  'vcf',
  'diary',
]);

// Formats that convert.vz.gay processes on its LibreOffice/Pandoc/OCR/Calibre/Inkscape backend
const ONLINE_TARGET_MAP: Record<string, Omit<OnlineConvertTarget, 'sourceExt'>> = {
  // Documents & eBooks -> DOCX (unpacked at full fidelity into VZ Docs)
  doc: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  dot: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  dotx: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  wps: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  wpd: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  pages: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  pdf: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: true },
  epub: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  mobi: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  azw3: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  fb2: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  lit: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  chm: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  tex: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  rst: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  org: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  djvu: { targetFormat: 'txt', targetExt: 'txt', supportsOcr: true },
  xps: { targetFormat: 'txt', targetExt: 'txt', supportsOcr: false },
  // Spreadsheets -> XLSX (unpacked into VZ Sheets)
  xls: { targetFormat: 'xlsx', targetExt: 'xlsx', supportsOcr: false },
  xlsm: { targetFormat: 'xlsx', targetExt: 'xlsx', supportsOcr: false },
  xlsb: { targetFormat: 'xlsx', targetExt: 'xlsx', supportsOcr: false },
  numbers: { targetFormat: 'xlsx', targetExt: 'xlsx', supportsOcr: false },
  sxc: { targetFormat: 'xlsx', targetExt: 'xlsx', supportsOcr: false },
  dbf: { targetFormat: 'xlsx', targetExt: 'xlsx', supportsOcr: false },
  // Presentations -> PPTX (unpacked into VZ Presentations)
  ppt: { targetFormat: 'pptx', targetExt: 'pptx', supportsOcr: false },
  pps: { targetFormat: 'pptx', targetExt: 'pptx', supportsOcr: false },
  ppsx: { targetFormat: 'pptx', targetExt: 'pptx', supportsOcr: false },
  key: { targetFormat: 'pptx', targetExt: 'pptx', supportsOcr: false },
  // Vector / CAD -> SVG (unpacked into VZ Draw)
  cdr: { targetFormat: 'svg', targetExt: 'svg', supportsOcr: false },
  ai: { targetFormat: 'svg', targetExt: 'svg', supportsOcr: false },
  vsd: { targetFormat: 'svg', targetExt: 'svg', supportsOcr: false },
  emf: { targetFormat: 'svg', targetExt: 'svg', supportsOcr: false },
  wmf: { targetFormat: 'svg', targetExt: 'svg', supportsOcr: false },
  eps: { targetFormat: 'svg', targetExt: 'svg', supportsOcr: false },
  dwg: { targetFormat: 'svg', targetExt: 'svg', supportsOcr: false },
  dxf: { targetFormat: 'svg', targetExt: 'svg', supportsOcr: false },
};

const OVERSIZED_ONLINE_FALLBACK_MAP: Record<string, Omit<OnlineConvertTarget, 'sourceExt'>> = {
  docx: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  odt: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  fodt: { targetFormat: 'docx', targetExt: 'docx', supportsOcr: false },
  xlsx: { targetFormat: 'xlsx', targetExt: 'xlsx', supportsOcr: false },
  ods: { targetFormat: 'xlsx', targetExt: 'xlsx', supportsOcr: false },
  pptx: { targetFormat: 'pptx', targetExt: 'pptx', supportsOcr: false },
  odp: { targetFormat: 'pptx', targetExt: 'pptx', supportsOcr: false },
  odg: { targetFormat: 'svg', targetExt: 'svg', supportsOcr: false },
};

export function extractFileExtension(fileName: string): string {
  const clean = String(fileName || '').trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  if (dot <= 0 || dot === clean.length - 1) return '';
  return clean.slice(dot + 1).replace(/[^a-z0-9]/g, '');
}

export function getSavedConversionMode(): ConversionMode {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'offline';
    const raw = window.localStorage.getItem(CONVERSION_MODE_STORAGE_KEY);
    return raw === 'online' ? 'online' : 'offline';
  } catch {
    return 'offline';
  }
}

export function saveConversionMode(mode: ConversionMode): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CONVERSION_MODE_STORAGE_KEY, mode);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function resolveOnlineConvertTarget(sourceExt: string): OnlineConvertTarget | null {
  const ext = String(sourceExt || '').toLowerCase().replace(/^\./, '');
  const direct = ONLINE_TARGET_MAP[ext];
  if (direct) return { sourceExt: ext, ...direct };
  return null;
}

export function isBinaryOle2Header(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1
  );
}

/**
 * Decides whether a file should be parsed natively in-browser, routed to VZ Convert online,
 * or prompted to switch to Online Mode.
 */
export function resolveConversionRoute(
  fileName: string,
  sizeBytes: number,
  mode: ConversionMode,
  isLegacyBinaryDoc = false
): ConversionRouteDecision {
  const ext = extractFileExtension(fileName);

  // Special case for .doc: Word HTML/RTF/XML saved with .doc extension works locally offline;
  // true binary OLE2 .doc needs VZ Convert online (LibreOffice) for full-fidelity conversion.
  if (ext === 'doc') {
    const target = resolveOnlineConvertTarget('doc')!;
    if (mode === 'online') {
      return { route: 'vz_convert_online', sourceExt: ext, onlineTarget: target };
    }
    if (isLegacyBinaryDoc) {
      return {
        route: 'needs_online_mode',
        sourceExt: ext,
        onlineTarget: target,
        reasonId:
          'Berkas .doc biner (Word 97–2003) membutuhkan Mode Online (VZ Convert) agar pemformatan, tabel, dan gambar terkonversi lengkap.',
        reasonEn:
          'Binary .doc (Word 97–2003) files require Online Mode (VZ Convert) to preserve full formatting, tables, and embedded media.',
      };
    }
    return { route: 'local_native', sourceExt: ext };
  }

  // Native local XML / OpenDocument / Markdown / CSV / SVG formats
  if (NATIVE_LOCAL_EXTENSIONS.has(ext)) {
    if (mode === 'online' && sizeBytes > ONLINE_CONVERT_LARGE_FILE_THRESHOLD) {
      const largeTarget = OVERSIZED_ONLINE_FALLBACK_MAP[ext];
      if (largeTarget) {
        return {
          route: 'vz_convert_online',
          sourceExt: ext,
          onlineTarget: { sourceExt: ext, ...largeTarget },
        };
      }
    }
    return { route: 'local_native', sourceExt: ext };
  }

  // Server-backed formats supported by convert.vz.gay (PDF, XLS, PPT, Pages, EPUB, CDR, AI, DWG, etc.)
  const onlineTarget = resolveOnlineConvertTarget(ext);
  if (onlineTarget) {
    if (mode === 'online') {
      return {
        route: 'vz_convert_online',
        sourceExt: ext,
        onlineTarget,
      };
    }
    return {
      route: 'needs_online_mode',
      sourceExt: ext,
      onlineTarget,
      reasonId: `Format .${ext} memerlukan Mode Online (VZ Convert) untuk mengonversi isi, tata letak, dan media secara penuh.`,
      reasonEn: `Format .${ext} requires Online Mode (VZ Convert) for full-fidelity layout and media conversion.`,
    };
  }

  // Unknown extension — let the native converter produce its standard unsupported message
  return { route: 'local_native', sourceExt: ext };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function replaceFileExtension(fileName: string, nextExt: string): string {
  const base = String(fileName || 'Dokumen')
    .replace(/\.[^.]+$/, '')
    .trim();
  return `${base || 'Dokumen'}.${nextExt}`;
}

interface VzConvertJobResponse {
  ok?: boolean;
  error?: string;
  job?: {
    id: string;
    status: string;
    progress?: number;
    errorMessage?: string | null;
    targetFormat?: string;
    downloadUrl?: string | null;
  };
  id?: string;
  status?: string;
  progress?: number;
  errorMessage?: string | null;
  guestToken?: string | null;
}

async function runVzConvertOnlinePipeline(
  file: File,
  target: OnlineConvertTarget,
  options: DualModeConvertOptions
): Promise<File> {
  if (file.size > ONLINE_CONVERT_MAX_FILE_BYTES) {
    throw new Error('FILE_TOO_LARGE_ONLINE');
  }

  options.onProgress?.({
    percent: 15,
    messageId: `Mengunggah .${target.sourceExt} ke layanan VZ Convert...`,
    messageEn: `Uploading .${target.sourceExt} to VZ Convert...`,
  });

  const formData = new FormData();
  formData.append('file', file, file.name);
  formData.append('sourceApp', 'vz-desk');
  formData.append('sourceFormat', target.sourceExt);
  formData.append('targetFormat', target.targetFormat);
  if (target.supportsOcr && options.ocrEnabled) {
    formData.append('ocrEnabled', 'true');
    formData.append('ocrLanguage', options.ocrLanguage || 'ind+eng');
  }

  const headers: Record<string, string> = {};
  if (options.bearerToken) {
    headers.Authorization = `Bearer ${options.bearerToken}`;
  }

  const createRes = await fetch('/api/convert/vz-online/jobs', {
    method: 'POST',
    headers,
    body: formData,
  });

  const createJson = (await createRes.json().catch(() => ({}))) as VzConvertJobResponse;
  if (!createRes.ok) {
    throw new Error(createJson.error || `Konversi online gagal (HTTP ${createRes.status}).`);
  }

  const jobId = createJson.job?.id || createJson.id;
  if (!jobId || !/^[a-zA-Z0-9_-]{4,64}$/.test(jobId)) {
    throw new Error('Layanan konversi online tidak mengembalikan ID antrean yang valid.');
  }

  const guestCookieToken =
    createRes.headers.get('X-VZ-Convert-Guest') || createJson.guestToken || '';

  const pollHeaders: Record<string, string> = { ...headers };
  if (guestCookieToken) {
    pollHeaders['X-VZ-Convert-Guest'] = guestCookieToken;
  }

  let status = (createJson.job?.status || createJson.status || 'queued').toLowerCase();
  let progress = Number(createJson.job?.progress ?? createJson.progress ?? 20);
  const startedAt = Date.now();
  const maxWaitMs = 95_000;

  while (status !== 'completed') {
    if (status === 'failed' || status === 'cancelled' || status === 'expired') {
      const reason = createJson.job?.errorMessage || createJson.errorMessage;
      throw new Error(reason || 'Konversi online gagal diproses.');
    }
    if (Date.now() - startedAt > maxWaitMs) {
      throw new Error('Waktu tunggu konversi online habis. Silakan coba lagi.');
    }

    options.onProgress?.({
      percent: Math.min(82, Math.max(25, progress)),
      messageId:
        status === 'processing'
          ? 'Memproses struktur & media di VZ Convert...'
          : 'Menunggu giliran di VZ Convert...',
      messageEn:
        status === 'processing'
          ? 'Processing structure & media on VZ Convert...'
          : 'Waiting in VZ Convert queue...',
    });

    await sleep(1400);

    const pollRes = await fetch(`/api/convert/vz-online/jobs/${encodeURIComponent(jobId)}`, {
      method: 'GET',
      headers: pollHeaders,
    });
    const pollJson = (await pollRes.json().catch(() => ({}))) as VzConvertJobResponse;
    if (!pollRes.ok) {
      throw new Error(pollJson.error || `Gagal memeriksa status konversi (HTTP ${pollRes.status}).`);
    }
    status = String(pollJson.job?.status || pollJson.status || 'processing').toLowerCase();
    progress = Number(pollJson.job?.progress ?? pollJson.progress ?? progress + 10);
    if (status === 'failed' || status === 'cancelled' || status === 'expired') {
      throw new Error(
        pollJson.job?.errorMessage || pollJson.errorMessage || 'Konversi online gagal diproses.'
      );
    }
  }

  options.onProgress?.({
    percent: 88,
    messageId: 'Mengunduh hasil konversi & menyusun berkas VZ Desk...',
    messageEn: 'Downloading converted output & building VZ Desk file...',
  });

  const dlRes = await fetch(
    `/api/convert/vz-online/jobs/${encodeURIComponent(jobId)}/download`,
    {
      method: 'GET',
      headers: pollHeaders,
    }
  );
  if (!dlRes.ok) {
    throw new Error(`Gagal mengunduh hasil konversi (HTTP ${dlRes.status}).`);
  }

  const blob = await dlRes.blob();
  const nextName = replaceFileExtension(file.name, target.targetExt);
  return new File([blob], nextName, { type: blob.type || 'application/octet-stream' });
}

/**
 * Main entry point for converting any Office / OpenDocument / PDF / Vector file
 * using either Offline/Fast local mode or Online VZ Convert mode.
 */
export async function convertFileWithDualMode(
  file: File,
  options: DualModeConvertOptions
): Promise<DualModeConvertResult> {
  const ext = extractFileExtension(file.name);
  let isLegacyBinaryDoc = false;

  if (ext === 'doc') {
    try {
      const headSlice = await file.slice(0, 16).arrayBuffer();
      isLegacyBinaryDoc = isBinaryOle2Header(new Uint8Array(headSlice));
    } catch {
      isLegacyBinaryDoc = false;
    }
  }

  const decision = resolveConversionRoute(file.name, file.size, options.mode, isLegacyBinaryDoc);

  if (decision.route === 'needs_online_mode') {
    return {
      ok: false,
      suggestOnlineMode: true,
      errorId:
        decision.reasonId ||
        'Format ini memerlukan Mode Online (VZ Convert) untuk hasil konversi lengkap.',
      errorEn:
        decision.reasonEn ||
        'This file format requires Online Mode (VZ Convert) for full-fidelity conversion.',
    };
  }

  if (decision.route === 'vz_convert_online' && decision.onlineTarget) {
    try {
      const convertedArtifact = await runVzConvertOnlinePipeline(
        file,
        decision.onlineTarget,
        options
      );
      options.onProgress?.({
        percent: 94,
        messageId: 'Mengoptimalkan media & membuka di editor...',
        messageEn: 'Optimizing media & opening in editor...',
      });
      const unpacked = await convertOfficeOrLibreFileToVzDesk(convertedArtifact, {
        mode: 'online',
        uploadMediaToWorkspace: true,
      });
      const origExtLabel = `.${decision.sourceExt.toUpperCase()}`;
      const enriched: ConvertedOfficeDocument = {
        ...unpacked,
        sourceFormatLabel: `${origExtLabel} via VZ Convert`,
        conversionNoteId: `${unpacked.conversionNoteId} · Diproses via VZ Convert Online.`,
        conversionNoteEn: `${unpacked.conversionNoteEn} · Processed via VZ Convert Online.`,
        conversionSummary: {
          id: `${unpacked.conversionSummary.id} · VZ Convert Online`,
          en: `${unpacked.conversionSummary.en} · VZ Convert Online`,
        },
      };
      options.onProgress?.({
        percent: 100,
        messageId: 'Konversi selesai!',
        messageEn: 'Conversion complete!',
      });
      return {
        ok: true,
        converted: enriched,
        engineUsed: 'online_vz_convert',
      };
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      if (rawMsg === 'FILE_TOO_LARGE_ONLINE') {
        return {
          ok: false,
          errorId: 'Ukuran berkas melebihi batas 25 MB untuk Mode Online.',
          errorEn: 'File size exceeds the 25 MB limit for Online Mode.',
        };
      }
      return {
        ok: false,
        errorId: `Konversi Online gagal: ${rawMsg}`,
        errorEn: `Online conversion failed: ${rawMsg}`,
      };
    }
  }

  // Local native full-fidelity conversion (Offline = 100% local WebP; Online = upload media to Workspace R2)
  try {
    options.onProgress?.({
      percent: 35,
      messageId:
        options.mode === 'online'
          ? 'Membaca struktur dokumen & mengunggah media...'
          : 'Membaca struktur dokumen & mengompresi media secara lokal...',
      messageEn:
        options.mode === 'online'
          ? 'Parsing document structure & optimizing cloud media...'
          : 'Parsing document structure & compressing media locally...',
    });

    const converted = await convertOfficeOrLibreFileToVzDesk(file, {
      mode: options.mode,
      uploadMediaToWorkspace: options.mode === 'online',
    });

    options.onProgress?.({
      percent: 100,
      messageId: 'Konversi selesai!',
      messageEn: 'Conversion complete!',
    });

    return {
      ok: true,
      converted,
      engineUsed: options.mode === 'online' ? 'online_local_r2' : 'offline_local',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      errorId: msg || 'Gagal mengonversi berkas.',
      errorEn: msg || 'Failed to convert file.',
    };
  }
}
