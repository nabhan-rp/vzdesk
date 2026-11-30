import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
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
} from './metricsDashboardLayout';
import type { MetricsPoint } from '../types/desk';

describe('VZ Metrics Multi-Chart Dashboard Layout & Live Tick Engine', () => {
  it('clamps column and row spans to supported responsive grid tracks', () => {
    assert.equal(clampColSpan(1), 4);
    assert.equal(clampColSpan(5), 4);
    assert.equal(clampColSpan(6), 6);
    assert.equal(clampColSpan(7), 6);
    assert.equal(clampColSpan(8), 8);
    assert.equal(clampColSpan(10), 8);
    assert.equal(clampColSpan(11), 12);
    assert.equal(clampColSpan(24), 12);

    assert.equal(clampRowSpan(0), 1);
    assert.equal(clampRowSpan(1), 1);
    assert.equal(clampRowSpan(2), 2);
    assert.equal(clampRowSpan(5), 3);
  });

  it('creates default widgets, adds, reorders, resizes, updates, and removes widgets immutably', () => {
    const initial = createDefaultDashboardWidgets('Penjualan Q4', 'doc-metrics-1');
    assert.equal(initial.length, 4);
    assert.equal(initial[0].sourceDocId, 'doc-metrics-1');

    // Add widget
    const afterAdd = addDashboardWidget(initial, {
      title: 'Radar KPI',
      chartType: 'radar',
      palette: 'monochrome',
      colSpan: 6,
      rowSpan: 2,
    });
    assert.equal(afterAdd.length, 5);
    assert.equal(afterAdd[4].chartType, 'radar');
    assert.equal(afterAdd[4].rowSpan, 2);

    // Reorder widget (move last widget to first position)
    const addedId = afterAdd[4].id;
    const reordered = reorderDashboardWidgets(afterAdd, addedId, afterAdd[0].id);
    assert.equal(reordered[0].id, addedId);
    assert.equal(reordered.length, 5);
    // No-op when source == target or missing
    assert.equal(reorderDashboardWidgets(reordered, addedId, addedId), reordered);
    assert.equal(reorderDashboardWidgets(reordered, 'missing', addedId), reordered);

    // Resize with clamping
    const resized = resizeDashboardWidget(reordered, addedId, 11, 9);
    assert.equal(resized[0].colSpan, 12);
    assert.equal(resized[0].rowSpan, 3);

    // Update chart type & title
    const updated = updateDashboardWidget(resized, addedId, {
      title: 'Batang Horizontal Trafik',
      chartType: 'horizontal_bar',
      colSpan: 4,
    });
    assert.equal(updated[0].title, 'Batang Horizontal Trafik');
    assert.equal(updated[0].chartType, 'horizontal_bar');
    assert.equal(updated[0].colSpan, 4);

    // Remove widget
    const removed = removeDashboardWidget(updated, addedId);
    assert.equal(removed.length, 4);
    assert.equal(removed.some((w) => w.id === addedId), false);
  });

  it('applies bounded, deterministic live ticks without producing negative or NaN values', () => {
    const baseSeries: MetricsPoint[] = [
      { date: 'Sen', views: 120, visitors: 80, ugcReads: 40 },
      { date: 'Sel', views: 15, visitors: 8, ugcReads: 3 },
      { date: 'Rab', views: 340, visitors: 210, ugcReads: 110 },
    ];

    const tickedA = applyLiveMetricsTick(baseSeries, 1700000000000);
    const tickedB = applyLiveMetricsTick(baseSeries, 1700000000000);
    assert.deepEqual(tickedA, tickedB, 'Same seed should produce deterministic tick');
    assert.equal(tickedA.length, baseSeries.length);

    for (const pt of tickedA) {
      assert.ok(Number.isFinite(pt.views) && pt.views >= 10);
      assert.ok(Number.isFinite(pt.visitors) && pt.visitors >= 5);
      assert.ok(Number.isFinite(pt.ugcReads) && pt.ugcReads >= 2);
    }

    assert.deepEqual(applyLiveMetricsTick([], 12345), []);
  });
});
