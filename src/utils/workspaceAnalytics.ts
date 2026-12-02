import type {
  DeskDocument,
  ExportHistoryEntry,
  Language,
  MetricsPoint,
  UnifiedAuditLogEvent,
} from '../types/desk';
import { evaluateSheet, formatCellRef } from './sheetEngine';

export const WORKSPACE_LIVE_SOURCE_ID = '__workspace_live__';

export interface WorkspaceRealKpis {
  totalPublicViews: number;
  totalActiveDocs: number;
  totalPublishedDocs: number;
  totalSharedDocs: number;
  totalActivityEvents: number;
  sheetsSourceCount: number;
  metricsSourceCount: number;
}

export interface WorkspaceAnalyticsDataset {
  id: string;
  kind: 'workspace' | 'sheets' | 'metrics';
  title: string;
  series: MetricsPoint[];
  seriesLabels: {
    views: string;
    visitors: string;
    ugcReads: string;
  };
  sourceDoc?: DeskDocument;
}

export interface RealWorkspaceAnalyticsBundle {
  kpis: WorkspaceRealKpis;
  liveDataset: WorkspaceAnalyticsDataset;
  sheetDatasets: WorkspaceAnalyticsDataset[];
  metricsDatasets: WorkspaceAnalyticsDataset[];
  allDatasets: WorkspaceAnalyticsDataset[];
}

function toDayKey(iso?: string): string | null {
  if (!iso || typeof iso !== 'string') return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDayLabel(dayKey: string, lang: Language): string {
  const parts = dayKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dayKey;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', {
    day: '2-digit',
    month: 'short',
  });
}

/**
 * Extracts real numeric series from any VZ Sheets document (evaluates formulas via evaluateSheet).
 * Returns null if the sheet does not contain at least 1 numeric data row.
 */
export function extractSheetMetricsDataset(
  doc: DeskDocument,
  lang: Language
): WorkspaceAnalyticsDataset | null {
  if (doc.type !== 'sheets' || !doc.sheetData || doc.deletedAt) return null;
  const sheet = doc.sheetData;
  if (sheet.rows < 2 || sheet.columns < 2) return null;

  const evaluated = evaluateSheet(sheet);

  // Detect numeric columns across rows 1..rows-1
  const numericColCounts: Array<{ col: number; count: number }> = [];
  for (let c = 0; c < sheet.columns; c++) {
    let count = 0;
    for (let r = 1; r < sheet.rows; r++) {
      const ev = evaluated[formatCellRef(c, r)];
      if (ev && ev.numeric !== null && !ev.error && Number.isFinite(ev.numeric)) {
        count += 1;
      }
    }
    if (count > 0) {
      numericColCounts.push({ col: c, count });
    }
  }

  if (numericColCounts.length === 0) return null;

  // Choose label column: first non-numeric column (usually col 0), else col 0
  const numericColSet = new Set(numericColCounts.map((x) => x.col));
  let labelCol = 0;
  for (let c = 0; c < sheet.columns; c++) {
    if (!numericColSet.has(c)) {
      labelCol = c;
      break;
    }
  }

  const metricCols = numericColCounts
    .filter((x) => x.col !== labelCol)
    .slice(0, 3)
    .map((x) => x.col);

  const chosenMetricCols =
    metricCols.length > 0 ? metricCols : numericColCounts.slice(0, 3).map((x) => x.col);

  const getHeader = (c: number | undefined, fallback: string): string => {
    if (c === undefined) return fallback;
    const raw = (evaluated[formatCellRef(c, 0)]?.display || sheet.cells[formatCellRef(c, 0)] || '').trim();
    return raw || fallback;
  };

  const series: MetricsPoint[] = [];
  for (let r = 1; r < sheet.rows; r++) {
    const labelRaw = (
      evaluated[formatCellRef(labelCol, r)]?.display ||
      sheet.cells[formatCellRef(labelCol, r)] ||
      ''
    ).trim();

    const v0 = chosenMetricCols[0] !== undefined ? evaluated[formatCellRef(chosenMetricCols[0], r)]?.numeric : null;
    const v1 = chosenMetricCols[1] !== undefined ? evaluated[formatCellRef(chosenMetricCols[1], r)]?.numeric : null;
    const v2 = chosenMetricCols[2] !== undefined ? evaluated[formatCellRef(chosenMetricCols[2], r)]?.numeric : null;

    const hasNumeric =
      (v0 !== null && v0 !== undefined && Number.isFinite(v0)) ||
      (v1 !== null && v1 !== undefined && Number.isFinite(v1)) ||
      (v2 !== null && v2 !== undefined && Number.isFinite(v2));

    if (!hasNumeric) continue;

    series.push({
      date: labelRaw || (lang === 'id' ? `Baris ${r + 1}` : `Row ${r + 1}`),
      views: Math.round((v0 ?? 0) * 100) / 100,
      visitors: Math.round((v1 ?? 0) * 100) / 100,
      ugcReads: Math.round((v2 ?? 0) * 100) / 100,
    });
  }

  if (series.length === 0) return null;

  return {
    id: doc.id,
    kind: 'sheets',
    title: `${doc.title} (VZ Sheets)`,
    series,
    seriesLabels: {
      views: getHeader(chosenMetricCols[0], lang === 'id' ? 'Kolom 1' : 'Col 1'),
      visitors: getHeader(chosenMetricCols[1], lang === 'id' ? 'Kolom 2' : 'Col 2'),
      ugcReads: getHeader(chosenMetricCols[2], lang === 'id' ? 'Kolom 3' : 'Col 3'),
    },
    sourceDoc: doc,
  };
}

/**
 * Builds real workspace analytics from live documents, public views, revisions,
 * unified activity logs, export history, and numeric VZ Sheets tables.
 */
export function buildRealWorkspaceAnalytics(
  documents: DeskDocument[],
  unifiedLogs: UnifiedAuditLogEvent[],
  exportHistory: ExportHistoryEntry[],
  lang: Language,
  nowDate: Date = new Date()
): RealWorkspaceAnalyticsBundle {
  const activeDocs = documents.filter((d) => !d.deletedAt);

  let totalPublicViews = 0;
  let totalPublishedDocs = 0;
  let totalSharedDocs = 0;
  let totalDocActivity = 0;

  for (const d of activeDocs) {
    const vc = Number(d.sharing?.publish?.viewCount || 0);
    if (Number.isFinite(vc) && vc > 0) {
      totalPublicViews += vc;
    }
    if (Boolean(d.sharing?.publish?.publishedAt) || d.sharing?.visibility === 'published') {
      totalPublishedDocs += 1;
    }
    if (d.sharing?.visibility && d.sharing.visibility !== 'private') {
      totalSharedDocs += 1;
    }
    totalDocActivity += Array.isArray(d.activityLog) ? d.activityLog.length : 0;
  }

  const totalActivityEvents =
    unifiedLogs.length + exportHistory.length + totalDocActivity;

  // Build real 7-day rolling timeline ending at nowDate
  const dayKeys: string[] = [];
  const buckets = new Map<string, { views: number; docs: number; activity: number }>();
  for (let offset = 6; offset >= 0; offset--) {
    const dt = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate() - offset
    );
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
      dt.getDate()
    ).padStart(2, '0')}`;
    dayKeys.push(key);
    buckets.set(key, { views: 0, docs: 0, activity: 0 });
  }

  const fallbackLatestKey = dayKeys[dayKeys.length - 1];

  for (const d of activeDocs) {
    const key = toDayKey(d.updatedAt) || toDayKey(d.createdAt);
    const bucket = (key && buckets.get(key)) || buckets.get(fallbackLatestKey);
    if (bucket) {
      bucket.docs += 1;
      const vc = Number(d.sharing?.publish?.viewCount || 0);
      if (Number.isFinite(vc) && vc > 0) {
        bucket.views += vc;
      }
    }
    if (Array.isArray(d.activityLog)) {
      for (const act of d.activityLog) {
        const rk = toDayKey(act.timestamp);
        const rb = rk ? buckets.get(rk) : undefined;
        if (rb) rb.activity += 1;
      }
    }
  }

  for (const ev of unifiedLogs) {
    const ek = toDayKey(ev.createdAt);
    const eb = ek ? buckets.get(ek) : undefined;
    if (eb) eb.activity += 1;
  }

  for (const ex of exportHistory) {
    const xk = toDayKey(ex.exportedAt);
    const xb = xk ? buckets.get(xk) : undefined;
    if (xb) xb.activity += 1;
  }

  const liveSeries: MetricsPoint[] = dayKeys.map((key) => {
    const b = buckets.get(key) || { views: 0, docs: 0, activity: 0 };
    return {
      date: formatDayLabel(key, lang),
      views: b.views,
      visitors: b.docs,
      ugcReads: b.activity,
    };
  });

  const liveDataset: WorkspaceAnalyticsDataset = {
    id: WORKSPACE_LIVE_SOURCE_ID,
    kind: 'workspace',
    title:
      lang === 'id'
        ? 'Telemetri Ruang Kerja Nyata (7 Hari)'
        : 'Real Workspace Telemetry (7 Days)',
    series: liveSeries,
    seriesLabels: {
      views: lang === 'id' ? 'Tayangan Publik' : 'Public Views',
      visitors: lang === 'id' ? 'Berkas Aktif' : 'Active Files',
      ugcReads: lang === 'id' ? 'Aktivitas & Log' : 'Activity & Logs',
    },
  };

  const sheetDatasets: WorkspaceAnalyticsDataset[] = [];
  for (const d of activeDocs) {
    const ds = extractSheetMetricsDataset(d, lang);
    if (ds) sheetDatasets.push(ds);
  }

  const metricsDatasets: WorkspaceAnalyticsDataset[] = activeDocs
    .filter(
      (d) =>
        d.type === 'metrics' &&
        Array.isArray(d.metricsData?.series) &&
        d.metricsData.series.length > 0
    )
    .map((d) => ({
      id: d.id,
      kind: 'metrics' as const,
      title: `${d.title} (VZ Metrics)`,
      series: d.metricsData!.series,
      seriesLabels: d.metricsData?.chartConfig?.seriesLabels || {
        views: lang === 'id' ? 'Seri 1' : 'Series 1',
        visitors: lang === 'id' ? 'Seri 2' : 'Series 2',
        ugcReads: lang === 'id' ? 'Seri 3' : 'Series 3',
      },
      sourceDoc: d,
    }));

  const allDatasets = [liveDataset, ...sheetDatasets, ...metricsDatasets];

  return {
    kpis: {
      totalPublicViews,
      totalActiveDocs: activeDocs.length,
      totalPublishedDocs,
      totalSharedDocs,
      totalActivityEvents,
      sheetsSourceCount: sheetDatasets.length,
      metricsSourceCount: metricsDatasets.length,
    },
    liveDataset,
    sheetDatasets,
    metricsDatasets,
    allDatasets,
  };
}
