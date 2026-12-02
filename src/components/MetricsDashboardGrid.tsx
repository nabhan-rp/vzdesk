import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  BarChart3,
  GripVertical,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type {
  DeskDocument,
  ExportHistoryEntry,
  Language,
  MetricsChartConfig,
  MetricsChartType,
  MetricsColorPalette,
  MetricsDashboardWidget,
  MetricsPoint,
  UnifiedAuditLogEvent,
} from '../types/desk';
import {
  addDashboardWidget,
  applyLiveMetricsTick,
  clampColSpan,
  clampRowSpan,
  createDefaultDashboardWidgets,
  removeDashboardWidget,
  reorderDashboardWidgets,
  resizeDashboardWidget,
  updateDashboardWidget,
} from '../utils/metricsDashboardLayout';
import { buildMetricsChartSvg } from '../utils/quantEngine';
import {
  buildRealWorkspaceAnalytics,
  WORKSPACE_LIVE_SOURCE_ID,
  type WorkspaceAnalyticsDataset,
} from '../utils/workspaceAnalytics';

const CHART_TYPE_LIST: { id: MetricsChartType; labelId: string; labelEn: string }[] = [
  { id: 'bar', labelId: 'Batang (Bar)', labelEn: 'Bar Chart' },
  { id: 'horizontal_bar', labelId: 'Batang Horizontal', labelEn: 'Horizontal Bar' },
  { id: 'line', labelId: 'Garis (Line)', labelEn: 'Line Chart' },
  { id: 'area', labelId: 'Area', labelEn: 'Area Chart' },
  { id: 'pie', labelId: 'Lingkaran / Donat', labelEn: 'Pie / Donut Chart' },
  { id: 'scatter', labelId: 'Sebar (Scatter)', labelEn: 'Scatter Plot' },
  { id: 'stacked_bar', labelId: 'Batang Bertumpuk', labelEn: 'Stacked Bar' },
  { id: 'radar', labelId: 'Radar / Jaring', labelEn: 'Radar Chart' },
];

const PALETTE_LIST: { id: MetricsColorPalette; label: string }[] = [
  { id: 'ocean', label: 'Ocean' },
  { id: 'emerald', label: 'Emerald' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'amber', label: 'Amber' },
  { id: 'monochrome', label: 'Monochrome' },
];

const COL_SPAN_CLASS: Record<4 | 6 | 8 | 12, string> = {
  4: 'md:col-span-4',
  6: 'md:col-span-6',
  8: 'md:col-span-8',
  12: 'md:col-span-12',
};

const ROW_SPAN_CLASS: Record<1 | 2 | 3, string> = {
  1: 'md:row-span-1',
  2: 'md:row-span-2',
  3: 'md:row-span-3',
};

const EMPTY_SERIES: MetricsPoint[] = [{ date: 'Hari Ini', views: 0, visitors: 0, ugcReads: 0 }];

export interface MetricsDashboardGridProps {
  lang: Language;
  /** Single-document mode (inside VZ Metrics tab) or Multi-document Workspace mode */
  mode: 'single_doc' | 'workspace';
  /** Current document (required in single_doc mode) */
  doc?: DeskDocument;
  /** All workspace metrics documents (kept for backward compatibility) */
  metricsDocuments?: DeskDocument[];
  /** All workspace documents (used in workspace mode for real telemetry + VZ Sheets chart sources) */
  allDocuments?: DeskDocument[];
  /** Unified activity logs from workspace */
  unifiedLogs?: UnifiedAuditLogEvent[];
  /** Export history entries from workspace */
  exportHistory?: ExportHistoryEntry[];
  /** Current widgets array */
  widgets: MetricsDashboardWidget[];
  /** Persist widgets array changes */
  onChangeWidgets: (next: MetricsDashboardWidget[]) => void;
  /** Live series updater in single_doc mode */
  onUpdateSeries?: (nextSeries: MetricsPoint[]) => void;
  /** Optional open document callback in workspace mode */
  onOpenDocument?: (doc: DeskDocument) => void;
}

export function MetricsDashboardGrid({
  lang,
  mode,
  doc,
  metricsDocuments = [],
  allDocuments,
  unifiedLogs = [],
  exportHistory = [],
  widgets,
  onChangeWidgets,
  onUpdateSeries,
  onOpenDocument,
}: MetricsDashboardGridProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [liveStreaming, setLiveStreaming] = useState(false);
  const [liveTickCount, setLiveTickCount] = useState(0);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string>(() =>
    new Date().toLocaleTimeString()
  );
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [resizingInfo, setResizingInfo] = useState<{
    widgetId: string;
    colSpan: 4 | 6 | 8 | 12;
    rowSpan: 1 | 2 | 3;
  } | null>(null);
  const [newChartType, setNewChartType] = useState<MetricsChartType>('line');
  const [newChartSourceId, setNewChartSourceId] = useState<string>(
    mode === 'workspace' ? WORKSPACE_LIVE_SOURCE_ID : doc?.id || metricsDocuments[0]?.id || ''
  );

  const gridRef = useRef<HTMLDivElement | null>(null);

  const realBundle = useMemo(() => {
    const docsInput = allDocuments && allDocuments.length > 0 ? allDocuments : metricsDocuments;
    return buildRealWorkspaceAnalytics(docsInput, unifiedLogs, exportHistory, lang);
  }, [allDocuments, metricsDocuments, unifiedLogs, exportHistory, lang, liveTickCount]);

  const availableDatasets = useMemo<WorkspaceAnalyticsDataset[]>(() => {
    if (mode === 'single_doc' && doc) {
      return [
        {
          id: doc.id,
          kind: 'metrics',
          title: doc.title,
          series:
            doc.metricsData?.series && doc.metricsData.series.length > 0
              ? doc.metricsData.series
              : EMPTY_SERIES,
          seriesLabels: doc.metricsData?.chartConfig?.seriesLabels || {
            views: lang === 'id' ? 'Seri 1' : 'Series 1',
            visitors: lang === 'id' ? 'Seri 2' : 'Series 2',
            ugcReads: lang === 'id' ? 'Seri 3' : 'Series 3',
          },
          sourceDoc: doc,
        },
      ];
    }
    return realBundle.allDatasets;
  }, [mode, doc, realBundle, lang]);

  const effectiveWidgets = useMemo(() => {
    if (widgets && widgets.length > 0) return widgets;
    if (mode === 'workspace') {
      const liveTitle = realBundle.liveDataset.title;
      const base = createDefaultDashboardWidgets(liveTitle, WORKSPACE_LIVE_SOURCE_ID);
      if (realBundle.sheetDatasets[0]) {
        base[1] = {
          ...base[1],
          title: realBundle.sheetDatasets[0].title,
          sourceDocId: realBundle.sheetDatasets[0].id,
        };
      }
      return base;
    }
    const defaultDs = availableDatasets[0];
    return createDefaultDashboardWidgets(defaultDs?.title || 'VZ Metrics', defaultDs?.id);
  }, [widgets, mode, realBundle, availableDatasets]);

  const getDatasetForWidget = (widget: MetricsDashboardWidget): WorkspaceAnalyticsDataset => {
    if (mode === 'workspace') {
      const found = availableDatasets.find((ds) => ds.id === widget.sourceDocId);
      if (found) return found;
      return realBundle.liveDataset;
    }
    return availableDatasets[0] || realBundle.liveDataset;
  };

  const triggerLiveTick = () => {
    const seed = Date.now() + liveTickCount * 977;
    setLiveTickCount((c) => c + 1);
    setLastRefreshedAt(new Date().toLocaleTimeString());
    if (mode === 'single_doc' && doc && onUpdateSeries) {
      const curr =
        doc.metricsData?.series && doc.metricsData.series.length > 0
          ? doc.metricsData.series
          : EMPTY_SERIES;
      onUpdateSeries(applyLiveMetricsTick(curr, seed));
    }
  };

  useEffect(() => {
    if (!liveStreaming) return;
    const timer = window.setInterval(() => {
      triggerLiveTick();
    }, 3000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveStreaming, mode, doc?.id, liveTickCount]);

  useEffect(() => {
    if (!isFullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen]);

  // Single-doc aggregated KPIs (workspace mode uses realBundle.kpis directly!)
  const singleDocKpis = useMemo(() => {
    const ds = availableDatasets[0];
    let views = 0;
    let visitors = 0;
    let ugcReads = 0;
    for (const pt of ds?.series || []) {
      views += pt.views;
      visitors += pt.visitors;
      ugcReads += pt.ugcReads;
    }
    return { views, visitors, ugcReads };
  }, [availableDatasets]);

  const handleAddWidget = () => {
    const targetDs =
      availableDatasets.find((d) => d.id === newChartSourceId) || availableDatasets[0];
    const chartMeta = CHART_TYPE_LIST.find((c) => c.id === newChartType);
    const nextTitle = `${targetDs?.title || 'Analytics'} — ${
      lang === 'id' ? chartMeta?.labelId : chartMeta?.labelEn
    }`;
    const next = addDashboardWidget(effectiveWidgets, {
      title: nextTitle,
      chartType: newChartType,
      palette: PALETTE_LIST[effectiveWidgets.length % PALETTE_LIST.length].id,
      sourceDocId: targetDs?.id,
      colSpan: 6,
      rowSpan: 1,
    });
    onChangeWidgets(next);
  };

  const handleResetLayout = () => {
    if (mode === 'workspace') {
      const base = createDefaultDashboardWidgets(
        realBundle.liveDataset.title,
        WORKSPACE_LIVE_SOURCE_ID
      );
      if (realBundle.sheetDatasets[0]) {
        base[1] = {
          ...base[1],
          title: realBundle.sheetDatasets[0].title,
          sourceDocId: realBundle.sheetDatasets[0].id,
        };
      }
      onChangeWidgets(base);
      return;
    }
    const defaultDs = availableDatasets[0];
    onChangeWidgets(createDefaultDashboardWidgets(defaultDs?.title || 'VZ Metrics', defaultDs?.id));
  };

  const handleStartPointerResize = (
    e: React.PointerEvent<HTMLButtonElement>,
    widget: MetricsDashboardWidget
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const startCol = widget.colSpan;
    const startRow = widget.rowSpan;
    const gridWidth = gridRef.current?.getBoundingClientRect().width || 960;
    const colUnitPx = Math.max(48, gridWidth / 12);
    const rowUnitPx = 220;

    setResizingInfo({ widgetId: widget.id, colSpan: startCol, rowSpan: startRow });

    const handleMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const deltaCols = Math.round(dx / colUnitPx);
      const deltaRows = Math.round(dy / rowUnitPx);
      const nextCol = clampColSpan(startCol + deltaCols);
      const nextRow = clampRowSpan(startRow + deltaRows);
      setResizingInfo({ widgetId: widget.id, colSpan: nextCol, rowSpan: nextRow });
      onChangeWidgets(resizeDashboardWidget(effectiveWidgets, widget.id, nextCol, nextRow));
    };

    const handleUp = () => {
      setResizingInfo(null);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const moveWidgetOrder = (widgetId: string, direction: 'up' | 'down') => {
    const idx = effectiveWidgets.findIndex((w) => w.id === widgetId);
    if (idx < 0) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= effectiveWidgets.length) return;
    const targetId = effectiveWidgets[targetIdx].id;
    onChangeWidgets(reorderDashboardWidgets(effectiveWidgets, widgetId, targetId));
  };

  const containerClass = isFullscreen
    ? 'fixed inset-0 z-50 bg-[#F8FAFC] dark:bg-[#0B0D11] overflow-y-auto p-4 sm:p-6 space-y-5'
    : 'space-y-5';

  return (
    <section
      data-testid="metrics-dashboard-grid-root"
      aria-label={lang === 'id' ? 'Dasbor Multi-Bagan VZ Metrics' : 'VZ Metrics Multi-Chart Dashboard'}
      className={containerClass}
    >
      {/* Dashboard Control Header */}
      <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <LayoutGrid className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              {mode === 'workspace'
                ? lang === 'id'
                  ? 'Dasbor Analitik Ruang Kerja (Data Nyata)'
                  : 'Real Workspace Analytics Dashboard'
                : lang === 'id'
                ? 'Dasbor Grid Interaktif (Drag, Resize & Live Data)'
                : 'Interactive Grid Dashboard (Drag, Resize & Live Data)'}
            </h3>
            {mode === 'workspace' && (
              <span
                data-testid="dashboard-real-data-badge"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-mono text-[10px] font-semibold"
              >
                {lang === 'id' ? 'TELEMETRI NYATA' : 'LIVE TELEMETRY'}
              </span>
            )}
            {liveStreaming && (
              <span
                data-testid="dashboard-live-badge"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono text-[10px] font-semibold"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                LIVE
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {mode === 'workspace'
              ? lang === 'id'
                ? `Dihitung langsung dari ${realBundle.kpis.totalActiveDocs} berkas ruang kerja, tayangan publik view.vz.gay, ${realBundle.kpis.sheetsSourceCount} tabel VZ Sheets, dan log aktivitas (${lastRefreshedAt}).`
                : `Computed directly from ${realBundle.kpis.totalActiveDocs} workspace files, view.vz.gay public views, ${realBundle.kpis.sheetsSourceCount} VZ Sheets tables, and activity logs (${lastRefreshedAt}).`
              : lang === 'id'
              ? 'Seret judul kartu untuk menata ulang, tarik sudut kanan bawah untuk mengubah ukuran grid 12-kolom, dan aktifkan Live Data.'
              : 'Drag card headers to reorder, drag bottom-right corner handles to resize on the 12-column grid, and toggle Live Data.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          {mode === 'workspace' && availableDatasets.length > 0 && (
            <select
              aria-label={lang === 'id' ? 'Sumber data bagan' : 'Chart data source'}
              value={newChartSourceId}
              onChange={(e) => setNewChartSourceId(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-xs text-slate-700 dark:text-slate-200 max-w-[210px]"
            >
              {availableDatasets.map((ds) => (
                <option key={ds.id} value={ds.id}>
                  {ds.title}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label={lang === 'id' ? 'Jenis bagan baru' : 'New chart type'}
            value={newChartType}
            onChange={(e) => setNewChartType(e.target.value as MetricsChartType)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-xs text-slate-700 dark:text-slate-200"
          >
            {CHART_TYPE_LIST.map((ct) => (
              <option key={ct.id} value={ct.id}>
                {lang === 'id' ? ct.labelId : ct.labelEn}
              </option>
            ))}
          </select>

          <button
            type="button"
            data-testid="dashboard-add-widget-btn"
            onClick={handleAddWidget}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Tambah Bagan' : 'Add Chart'}</span>
          </button>

          <button
            type="button"
            data-testid="dashboard-live-stream-toggle"
            onClick={() => setLiveStreaming((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap ${
              liveStreaming
                ? 'border-emerald-500 bg-emerald-600 text-white'
                : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
            }`}
          >
            {liveStreaming ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{liveStreaming ? (lang === 'id' ? 'Jeda Pantau' : 'Pause Live') : (lang === 'id' ? 'Pantau Live' : 'Live Sync')}</span>
          </button>

          <button
            type="button"
            data-testid="dashboard-live-tick-btn"
            onClick={triggerLiveTick}
            title={
              mode === 'workspace'
                ? lang === 'id'
                  ? 'Muat ulang telemetri ruang kerja nyata sekarang'
                  : 'Refresh live workspace telemetry now'
                : lang === 'id'
                ? 'Perbarui data live sekarang (+1 tick)'
                : 'Refresh live data tick now'
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] text-xs font-medium cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {mode === 'workspace'
                ? lang === 'id'
                  ? 'Segarkan'
                  : 'Refresh'
                : lang === 'id'
                ? 'Tick Live'
                : 'Live Tick'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleResetLayout}
            title={lang === 'id' ? 'Reset tata letak bawaan 4 bagan' : 'Reset default 4-chart layout'}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            aria-label={lang === 'id' ? 'Reset tata letak dasbor' : 'Reset dashboard layout'}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            data-testid="dashboard-fullscreen-btn"
            onClick={() => setIsFullscreen((v) => !v)}
            aria-label={isFullscreen ? 'Exit fullscreen dashboard' : 'Fullscreen dashboard'}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] text-xs font-medium cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">
              {isFullscreen
                ? lang === 'id'
                  ? 'Keluar Layar Penuh'
                  : 'Exit Fullscreen'
                : lang === 'id'
                ? 'Layar Penuh'
                : 'Fullscreen'}
            </span>
          </button>
        </div>
      </div>

      {/* Live Aggregated KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {mode === 'workspace' ? (
          <>
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {lang === 'id' ? 'Tayangan Publik (view.vz.gay)' : 'Public Views (view.vz.gay)'}
              </div>
              <div
                data-testid="dashboard-kpi-views"
                className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1"
              >
                {realBundle.kpis.totalPublicViews.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {lang === 'id' ? 'Berkas Aktif & Terpublikasi' : 'Active & Published Files'}
              </div>
              <div
                data-testid="dashboard-kpi-docs"
                className="text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-1 flex items-baseline gap-2"
              >
                <span>{realBundle.kpis.totalActiveDocs.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')}</span>
                <span className="text-[11px] font-normal text-slate-500">
                  · {realBundle.kpis.totalPublishedDocs} {lang === 'id' ? 'publik' : 'public'}
                </span>
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {lang === 'id' ? 'Aktivitas, Ekspor & Revisi' : 'Activity, Exports & Revisions'}
              </div>
              <div
                data-testid="dashboard-kpi-activity"
                className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1"
              >
                {realBundle.kpis.totalActivityEvents.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {lang === 'id' ? 'Widget & Sumber Data Nyata' : 'Widgets & Real Data Sources'}
              </div>
              <div
                data-testid="dashboard-kpi-widget-count"
                className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1 flex items-center gap-2"
              >
                <span>{effectiveWidgets.length}</span>
                <span className="text-[11px] font-normal text-slate-500">
                  · {availableDatasets.length} {lang === 'id' ? 'sumber' : 'src'}
                </span>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {availableDatasets[0]?.seriesLabels.views || (lang === 'id' ? 'Seri 1' : 'Series 1')}
              </div>
              <div
                data-testid="dashboard-kpi-views"
                className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1"
              >
                {singleDocKpis.views.toLocaleString()}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {availableDatasets[0]?.seriesLabels.visitors || (lang === 'id' ? 'Seri 2' : 'Series 2')}
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-1">
                {singleDocKpis.visitors.toLocaleString()}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {availableDatasets[0]?.seriesLabels.ugcReads || (lang === 'id' ? 'Seri 3' : 'Series 3')}
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {singleDocKpis.ugcReads.toLocaleString()}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {lang === 'id' ? 'Widget Bagan Aktif' : 'Active Chart Widgets'}
              </div>
              <div
                data-testid="dashboard-kpi-widget-count"
                className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1 flex items-center gap-2"
              >
                <span>{effectiveWidgets.length}</span>
                <span className="text-[11px] font-normal text-slate-500">
                  · {availableDatasets.length} {lang === 'id' ? 'sumber' : 'src'}
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* 12-Column Responsive Draggable & Resizable Chart Grid */}
      <div
        ref={gridRef}
        data-testid="metrics-dashboard-grid-canvas"
        className="grid grid-cols-1 md:grid-cols-12 auto-rows-[minmax(285px,auto)] gap-4"
      >
        {effectiveWidgets.map((widget, idx) => {
          const dataset = getDatasetForWidget(widget);
          const series = dataset.series;
          const sourceDoc = dataset.sourceDoc;
          const colClass = COL_SPAN_CLASS[clampColSpan(widget.colSpan)];
          const rowClass = ROW_SPAN_CLASS[clampRowSpan(widget.rowSpan)];
          const chartCfg: MetricsChartConfig = {
            chartType: widget.chartType,
            chartTitle: '',
            palette: widget.palette,
            showValues: widget.showValues,
            showLegend: widget.showLegend,
            showGrid: widget.showGrid,
            seriesLabels: dataset.seriesLabels,
            activeMetricKey: 'all',
          };
          const svgMarkup = buildMetricsChartSvg(series, chartCfg);
          const svgDataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(svgMarkup)}`;
          const isBeingDragged = draggingId === widget.id;
          const isDragOver = dragOverId === widget.id && draggingId !== widget.id;
          const isResizingThis = resizingInfo?.widgetId === widget.id;

          return (
            <article
              key={widget.id}
              data-testid={`dashboard-widget-${widget.id}`}
              data-col-span={widget.colSpan}
              data-row-span={widget.rowSpan}
              draggable
              onDragStart={(e) => {
                setDraggingId(widget.id);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', widget.id);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverId !== widget.id) setDragOverId(widget.id);
              }}
              onDragLeave={() => {
                if (dragOverId === widget.id) setDragOverId(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const srcId = e.dataTransfer.getData('text/plain') || draggingId;
                if (srcId && srcId !== widget.id) {
                  onChangeWidgets(reorderDashboardWidgets(effectiveWidgets, srcId, widget.id));
                }
                setDraggingId(null);
                setDragOverId(null);
              }}
              onDragEnd={() => {
                setDraggingId(null);
                setDragOverId(null);
              }}
              className={`${colClass} ${rowClass} relative flex flex-col rounded-xl bg-white dark:bg-[#13161C] border transition-all overflow-hidden ${
                isDragOver
                  ? 'border-blue-500 ring-2 ring-blue-500/40'
                  : isResizingThis
                  ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                  : 'border-slate-200 dark:border-[#232732]'
              } ${isBeingDragged ? 'opacity-60' : ''}`}
            >
              {/* Widget Header (Drag Handle + Title + Quick Controls) */}
              <div className="px-3 py-2 border-b border-slate-100 dark:border-[#1E232D] bg-[#FAFAFA] dark:bg-[#0E1117] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <span
                    title={lang === 'id' ? 'Seret untuk memindahkan posisi bagan' : 'Drag to reorder chart'}
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-grab active:cursor-grabbing shrink-0"
                  >
                    <GripVertical className="w-3.5 h-3.5" />
                  </span>
                  <input
                    type="text"
                    aria-label={lang === 'id' ? 'Judul widget bagan' : 'Chart widget title'}
                    value={widget.title}
                    onChange={(e) =>
                      onChangeWidgets(
                        updateDashboardWidget(effectiveWidgets, widget.id, { title: e.target.value })
                      )
                    }
                    className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:bg-white dark:focus:bg-[#13161C] rounded px-1.5 py-0.5 truncate"
                  />
                </div>

                <div className="flex items-center gap-1 shrink-0 no-print">
                  <select
                    aria-label={lang === 'id' ? `Jenis bagan ${widget.title}` : `Chart type for ${widget.title}`}
                    value={widget.chartType}
                    onChange={(e) =>
                      onChangeWidgets(
                        updateDashboardWidget(effectiveWidgets, widget.id, {
                          chartType: e.target.value as MetricsChartType,
                        })
                      )
                    }
                    className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-[10px] font-medium text-slate-700 dark:text-slate-200"
                  >
                    {CHART_TYPE_LIST.map((ct) => (
                      <option key={ct.id} value={ct.id}>
                        {lang === 'id' ? ct.labelId : ct.labelEn}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label={lang === 'id' ? `Palet warna ${widget.title}` : `Palette for ${widget.title}`}
                    value={widget.palette}
                    onChange={(e) =>
                      onChangeWidgets(
                        updateDashboardWidget(effectiveWidgets, widget.id, {
                          palette: e.target.value as MetricsColorPalette,
                        })
                      )
                    }
                    className="hidden sm:inline-block px-1.5 py-0.5 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-[10px] font-medium text-slate-700 dark:text-slate-200"
                  >
                    {PALETTE_LIST.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => moveWidgetOrder(widget.id, 'up')}
                    disabled={idx === 0}
                    aria-label={lang === 'id' ? `Geser ${widget.title} naik` : `Move ${widget.title} up`}
                    className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveWidgetOrder(widget.id, 'down')}
                    disabled={idx === effectiveWidgets.length - 1}
                    aria-label={lang === 'id' ? `Geser ${widget.title} turun` : `Move ${widget.title} down`}
                    className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    data-testid={`dashboard-widget-remove-${widget.id}`}
                    onClick={() => onChangeWidgets(removeDashboardWidget(effectiveWidgets, widget.id))}
                    disabled={effectiveWidgets.length <= 1}
                    aria-label={lang === 'id' ? `Hapus bagan ${widget.title}` : `Remove ${widget.title}`}
                    className="p-1 rounded text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Multi-Source Selector Strip (Workspace mode: Real Telemetry + VZ Sheets + VZ Metrics) */}
              {mode === 'workspace' && availableDatasets.length > 0 && (
                <div className="px-3 py-1 bg-slate-50/70 dark:bg-[#10131A] border-b border-slate-100 dark:border-[#1E232D] flex items-center justify-between gap-2 text-[10px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <BarChart3 className="w-3 h-3 text-blue-500 shrink-0" />
                    <select
                      aria-label={lang === 'id' ? 'Sumber data berkas' : 'Document data source'}
                      value={dataset.id}
                      onChange={(e) =>
                        onChangeWidgets(
                          updateDashboardWidget(effectiveWidgets, widget.id, {
                            sourceDocId: e.target.value,
                          })
                        )
                      }
                      className="bg-transparent font-mono text-slate-600 dark:text-slate-300 focus:outline-none truncate max-w-[230px]"
                    >
                      {availableDatasets.map((ds) => (
                        <option key={ds.id} value={ds.id} className="bg-white dark:bg-[#13161C]">
                          {ds.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  {sourceDoc && onOpenDocument && (
                    <button
                      type="button"
                      onClick={() => onOpenDocument(sourceDoc)}
                      className="text-blue-600 dark:text-blue-400 hover:underline font-medium shrink-0 cursor-pointer"
                    >
                      {lang === 'id' ? 'Buka Data →' : 'Open Data →'}
                    </button>
                  )}
                </div>
              )}

              {/* Live SVG Chart Body */}
              <div
                className={`flex-1 min-h-0 p-2.5 flex items-center justify-center bg-white dark:bg-[#13161C] ${
                  widget.rowSpan === 3
                    ? 'h-[520px]'
                    : widget.rowSpan === 2
                    ? 'h-[380px]'
                    : 'h-[230px]'
                }`}
              >
                <img
                  src={svgDataUrl}
                  alt={widget.title}
                  className="w-full h-full max-h-full object-contain select-none pointer-events-none"
                />
              </div>

              {/* Footer: Quick Grid Span Buttons + Draggable Corner Resize Handle */}
              <div className="px-3 py-1.5 border-t border-slate-100 dark:border-[#1E232D] bg-[#FAFAFA] dark:bg-[#0E1117] flex items-center justify-between gap-2 text-[10px] font-mono text-slate-500 no-print">
                <div className="flex items-center gap-1">
                  <Activity className="w-3 h-3 text-emerald-500 shrink-0" />
                  <span>{series.length} pts</span>
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <span className="hidden sm:inline">
                    {widget.colSpan}/12 × {widget.rowSpan}H
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  {([4, 6, 8, 12] as const).map((span) => (
                    <button
                      key={span}
                      type="button"
                      data-testid={`dashboard-widget-col-${widget.id}-${span}`}
                      onClick={() =>
                        onChangeWidgets(
                          resizeDashboardWidget(effectiveWidgets, widget.id, span, widget.rowSpan)
                        )
                      }
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                        widget.colSpan === span
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-200/70 dark:bg-[#1C202B] text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-[#262C3B]'
                      }`}
                    >
                      {span === 4 ? '1/3' : span === 6 ? '1/2' : span === 8 ? '2/3' : 'Full'}
                    </button>
                  ))}
                  <button
                    type="button"
                    data-testid={`dashboard-widget-row-toggle-${widget.id}`}
                    onClick={() =>
                      onChangeWidgets(
                        resizeDashboardWidget(
                          effectiveWidgets,
                          widget.id,
                          widget.colSpan,
                          widget.rowSpan === 1 ? 2 : 1
                        )
                      )
                    }
                    className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-[#1C202B] text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-[#262C3B] font-semibold cursor-pointer"
                    title={lang === 'id' ? 'Ubah tinggi kartu (1x / 2x)' : 'Toggle card height (1x / 2x)'}
                  >
                    {widget.rowSpan}H
                  </button>

                  {/* Interactive Draggable Corner Resize Handle */}
                  <button
                    type="button"
                    data-testid={`dashboard-widget-resize-handle-${widget.id}`}
                    onPointerDown={(e) => handleStartPointerResize(e, widget)}
                    aria-label={
                      lang === 'id'
                        ? `Tarik untuk ubah ukuran ${widget.title}`
                        : `Drag to resize ${widget.title}`
                    }
                    title={
                      lang === 'id'
                        ? 'Tarik sudut ini untuk mengubah lebar & tinggi bagan'
                        : 'Drag handle to resize chart width & height'
                    }
                    className="ml-1 w-5 h-5 rounded flex items-center justify-center bg-slate-200/80 dark:bg-[#232732] hover:bg-blue-600 hover:text-white text-slate-500 cursor-nwse-resize touch-none"
                  >
                    <svg viewBox="0 0 12 12" className="w-3 h-3" aria-hidden="true">
                      <path
                        d="M3 11L11 3M7 11L11 7M10 11L11 10"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
