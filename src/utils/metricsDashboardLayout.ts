import type {
  MetricsChartType,
  MetricsColorPalette,
  MetricsDashboardWidget,
  MetricsPoint,
} from '../types/desk';

export const ALLOWED_COL_SPANS: readonly (4 | 6 | 8 | 12)[] = [4, 6, 8, 12];
export const ALLOWED_ROW_SPANS: readonly (1 | 2 | 3)[] = [1, 2, 3];

export function clampColSpan(raw: number): 4 | 6 | 8 | 12 {
  if (raw <= 5) return 4;
  if (raw <= 7) return 6;
  if (raw <= 10) return 8;
  return 12;
}

export function clampRowSpan(raw: number): 1 | 2 | 3 {
  if (raw <= 1) return 1;
  if (raw === 2) return 2;
  return 3;
}

export function createDefaultDashboardWidgets(
  baseTitle = 'Analitik',
  sourceDocId?: string
): MetricsDashboardWidget[] {
  return [
    {
      id: 'w_bar_main',
      title: `${baseTitle} — Perbandingan Utama`,
      sourceDocId,
      chartType: 'bar',
      palette: 'ocean',
      colSpan: 6,
      rowSpan: 1,
      showValues: true,
      showLegend: true,
      showGrid: true,
    },
    {
      id: 'w_line_trend',
      title: `${baseTitle} — Tren Pertumbuhan`,
      sourceDocId,
      chartType: 'area',
      palette: 'emerald',
      colSpan: 6,
      rowSpan: 1,
      showValues: false,
      showLegend: true,
      showGrid: true,
    },
    {
      id: 'w_pie_share',
      title: `${baseTitle} — Distribusi Proporsi`,
      sourceDocId,
      chartType: 'pie',
      palette: 'amber',
      colSpan: 4,
      rowSpan: 1,
      showValues: true,
      showLegend: true,
      showGrid: false,
    },
    {
      id: 'w_stacked_mix',
      title: `${baseTitle} — Komposisi Bertumpuk`,
      sourceDocId,
      chartType: 'stacked_bar',
      palette: 'sunset',
      colSpan: 8,
      rowSpan: 1,
      showValues: false,
      showLegend: true,
      showGrid: true,
    },
  ];
}

export function addDashboardWidget(
  widgets: MetricsDashboardWidget[],
  options: {
    title: string;
    chartType: MetricsChartType;
    palette?: MetricsColorPalette;
    sourceDocId?: string;
    colSpan?: 4 | 6 | 8 | 12;
    rowSpan?: 1 | 2 | 3;
  }
): MetricsDashboardWidget[] {
  const newWidget: MetricsDashboardWidget = {
    id: `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: options.title.trim() || 'Bagan Baru',
    sourceDocId: options.sourceDocId,
    chartType: options.chartType,
    palette: options.palette ?? 'ocean',
    colSpan: clampColSpan(options.colSpan ?? 6),
    rowSpan: clampRowSpan(options.rowSpan ?? 1),
    showValues: true,
    showLegend: true,
    showGrid: true,
  };
  return [...widgets, newWidget];
}

export function reorderDashboardWidgets(
  widgets: MetricsDashboardWidget[],
  sourceId: string,
  targetId: string
): MetricsDashboardWidget[] {
  if (sourceId === targetId) return widgets;
  const fromIdx = widgets.findIndex((w) => w.id === sourceId);
  const toIdx = widgets.findIndex((w) => w.id === targetId);
  if (fromIdx < 0 || toIdx < 0) return widgets;
  const next = [...widgets];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function resizeDashboardWidget(
  widgets: MetricsDashboardWidget[],
  widgetId: string,
  nextColSpan: number,
  nextRowSpan: number
): MetricsDashboardWidget[] {
  const colSpan = clampColSpan(nextColSpan);
  const rowSpan = clampRowSpan(nextRowSpan);
  return widgets.map((w) =>
    w.id === widgetId ? { ...w, colSpan, rowSpan } : w
  );
}

export function updateDashboardWidget(
  widgets: MetricsDashboardWidget[],
  widgetId: string,
  patch: Partial<MetricsDashboardWidget>
): MetricsDashboardWidget[] {
  return widgets.map((w) =>
    w.id === widgetId
      ? {
          ...w,
          ...patch,
          colSpan: patch.colSpan !== undefined ? clampColSpan(patch.colSpan) : w.colSpan,
          rowSpan: patch.rowSpan !== undefined ? clampRowSpan(patch.rowSpan) : w.rowSpan,
        }
      : w
  );
}

export function removeDashboardWidget(
  widgets: MetricsDashboardWidget[],
  widgetId: string
): MetricsDashboardWidget[] {
  return widgets.filter((w) => w.id !== widgetId);
}

/**
 * Deterministic-friendly live data tick for VZ Metrics Dashboard live stream mode.
 * Applies a realistic bounded delta to the latest series points so all dashboard charts update synchronously.
 */
export function applyLiveMetricsTick(
  series: MetricsPoint[],
  seed = Date.now()
): MetricsPoint[] {
  if (series.length === 0) return series;
  return series.map((pt, idx) => {
    const wave = Math.sin((seed / 1000 + idx * 1.7) * 0.9);
    const deltaViews = Math.round(Math.max(4, pt.views * 0.04) * wave + 6);
    const deltaVisitors = Math.round(Math.max(2, pt.visitors * 0.035) * wave + 4);
    const deltaUgc = Math.round(Math.max(1, pt.ugcReads * 0.05) * wave + 2);
    return {
      ...pt,
      views: Math.max(10, pt.views + deltaViews),
      visitors: Math.max(5, pt.visitors + deltaVisitors),
      ugcReads: Math.max(2, pt.ugcReads + deltaUgc),
    };
  });
}
