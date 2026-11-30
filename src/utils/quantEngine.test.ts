import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { EkonometricsRow, MetricsChartType, MetricsPoint } from '../types/desk';
import {
  buildMetricsChartSvg,
  computeClassicalAssumptionTests,
  computeDescriptiveStatsList,
  computeMatrixOperations,
  computeMultipleOlsRegression,
  computeTimeSeriesArimaMa,
  evaluateScientificExpr,
  findNumericalRoot,
  solveQuadraticEquation,
} from './quantEngine';

function evalVal(expr: string, vars: Record<string, number> = {}): number {
  const res = evaluateScientificExpr(expr, vars);
  assert.equal(res.ok, true, `Expected "${expr}" to evaluate OK, got: ${JSON.stringify(res)}`);
  return res.ok ? Number(res.value.toFixed(8)) : NaN;
}

describe('VZ Math: Formula Engine Audit & Advanced Mathematical Solvers', () => {
  it('supports implicit multiplication, unary minus vs power precedence, scientific notation, and expanded functions', () => {
    // Implicit multiplication
    assert.equal(evalVal('2x + 3', { x: 4 }), 11);
    assert.equal(evalVal('3(x + 1)', { x: 2 }), 9);
    assert.equal(evalVal('(x + 1)(x - 1)', { x: 5 }), 24);
    assert.equal(evalVal('2x^2 - 4x + 1', { x: 3 }), 7);
    assert.equal(evalVal('4sin(0) + 5cos(0)', {}), 5);

    // Unary minus vs exponentiation precedence: -2^2 = -4, (-2)^2 = 4, 2^-3 = 0.125
    assert.equal(evalVal('-2^2', {}), -4);
    assert.equal(evalVal('(-2)^2', {}), 4);
    assert.equal(evalVal('-x^2', { x: 3 }), -9);
    assert.equal(evalVal('2^-3', {}), 0.125);

    // Scientific notation
    assert.equal(evalVal('1.5e2 + 50', {}), 200);

    // Expanded scientific & combinatorics functions
    assert.equal(evalVal('root(27, 3)', {}), 3);
    assert.equal(evalVal('log(8, 2)', {}), 3);
    assert.equal(evalVal('gcd(12, 18)', {}), 6);
    assert.equal(evalVal('lcm(4, 6)', {}), 12);
    assert.equal(evalVal('ncr(5, 2)', {}), 10);
    assert.equal(evalVal('npr(5, 2)', {}), 20);
    assert.equal(evalVal('mean(10, 20, 30)', {}), 20);
    assert.equal(evalVal('median(10, 50, 20)', {}), 20);
    assert.equal(evalVal('sec(0) + cot(pi/4)', {}), 2);
  });

  it('solves quadratic equations (real and complex roots) and finds numerical roots via Newton-Raphson', () => {
    const realQuad = solveQuadraticEquation(1, -5, 6);
    assert.equal(realQuad.discriminant, 1);
    assert.equal(realQuad.nature, 'two_real');
    assert.equal(realQuad.root1, '3');
    assert.equal(realQuad.root2, '2');
    assert.equal(realQuad.vertexX, 2.5);

    const complexQuad = solveQuadraticEquation(1, 0, 4);
    assert.equal(complexQuad.nature, 'complex_conjugate');
    assert.equal(complexQuad.root1.includes('2i'), true);

    const nr = findNumericalRoot('x^3 - x - 2', 1.5, {});
    assert.equal(nr.ok, true);
    if (nr.ok) {
      assert.equal(Math.abs(nr.root - 1.5213797) < 1e-4, true);
    }
  });

  it('computes 2x2 and 3x3 matrix operations (det, trace, inverse, product, and Ax=b)', () => {
    const mat = computeMatrixOperations(
      [
        [4, 7],
        [2, 6],
      ],
      [
        [1, 0],
        [0, 1],
      ],
      [11, 8]
    );
    assert.equal(Math.round(mat.determinant), 10);
    assert.equal(mat.trace, 10);
    assert.notEqual(mat.inverse, null);
    assert.notEqual(mat.systemSolutionX, null);
    // 4(1) + 7(1) = 11, 2(1) + 6(1) = 8 -> x = [1, 1]
    assert.equal(Math.abs((mat.systemSolutionX?.[0] ?? 0) - 1) < 1e-6, true);
    assert.equal(Math.abs((mat.systemSolutionX?.[1] ?? 0) - 1) < 1e-6, true);
  });

  it('computes descriptive statistics for a numeric series', () => {
    const stats = computeDescriptiveStatsList([10, 12, 15, 18, 20, 22, 25]);
    assert.equal(stats.count, 7);
    assert.equal(stats.min, 10);
    assert.equal(stats.max, 25);
    assert.equal(stats.median, 18);
    assert.equal(stats.q1, 13.5);
    assert.equal(stats.q3, 21);
    assert.equal(stats.iqr, 7.5);
  });
});

describe('VZ Ekonometrics: Multi-X Regression, Classical Assumption Tests & ARIMA/MA', () => {
  const sampleRows: EkonometricsRow[] = [
    { id: '1', label: '2026-Q1', y: 120, x: 10, x2: 5, x3: 2 },
    { id: '2', label: '2026-Q2', y: 145, x: 14, x2: 6, x3: 3 },
    { id: '3', label: '2026-Q3', y: 162, x: 17, x2: 8, x3: 3.5 },
    { id: '4', label: '2026-Q4', y: 188, x: 21, x2: 9, x3: 4.2 },
    { id: '5', label: '2027-Q1', y: 210, x: 25, x2: 11, x3: 5.0 },
    { id: '6', label: '2027-Q2', y: 235, x: 29, x2: 12, x3: 5.8 },
    { id: '7', label: '2027-Q3', y: 260, x: 33, x2: 14, x3: 6.4 },
    { id: '8', label: '2027-Q4', y: 292, x: 38, x2: 15, x3: 7.1 },
  ];

  it('computes Multiple Linear Regression (Multi-X OLS) and Classical Assumption Diagnostics', () => {
    const multiOls = computeMultipleOlsRegression(sampleRows, ['x', 'x2'], {
      x: 'Investasi',
      x2: 'Tenaga Kerja',
    });
    assert.equal(multiOls.coefficients.length, 3); // Intercept, X1, X2
    assert.equal(multiOls.r2 > 0.95, true);
    assert.equal(multiOls.fittedValues.length, sampleRows.length);

    const diag = computeClassicalAssumptionTests(
      sampleRows,
      multiOls.residuals,
      ['x', 'x2'],
      {
        x: 'Investasi',
        x2: 'Tenaga Kerja',
      }
    );
    assert.equal(Number.isFinite(diag.jarqueBera.jbStat), true);
    assert.equal(Number.isFinite(diag.breuschPagan.lmStat), true);
    assert.equal(diag.vifList.length, 2);
    assert.equal(diag.durbinWatson.dwStat > 0, true);
  });

  it('computes Time-Series ARIMA(1,1,0) & Moving Average (SMA/EMA) forecasting', () => {
    const arima = computeTimeSeriesArimaMa(sampleRows, 3, 4);
    assert.equal(arima.forecasts.length, 4);
    assert.equal(arima.smaSeries.length, sampleRows.length);
    assert.equal(arima.emaSeries.length, sampleRows.length);
    assert.equal(Number.isFinite(arima.mape), true);
  });
});

describe('VZ Metrics: 8-Type Interactive Chart SVG Generator', () => {
  it('renders valid SVG charts for all 8 visualization types', () => {
    const series: MetricsPoint[] = [
      { date: 'Q1', views: 1200, visitors: 850, ugcReads: 140 },
      { date: 'Q2', views: 1650, visitors: 1120, ugcReads: 210 },
      { date: 'Q3', views: 2100, visitors: 1450, ugcReads: 310 },
    ];
    const chartTypes: MetricsChartType[] = [
      'bar',
      'horizontal_bar',
      'line',
      'area',
      'pie',
      'scatter',
      'stacked_bar',
      'radar',
    ];

    for (const chartType of chartTypes) {
      const svg = buildMetricsChartSvg(series, {
        chartType,
        chartTitle: `Uji Bagan ${chartType}`,
        xAxisLabel: 'Kuartal',
        yAxisLabel: 'Nilai',
        seriesLabels: {
          views: 'Views',
          visitors: 'Visitors',
          ugcReads: 'Conversions',
        },
        palette: 'ocean',
        showValues: true,
        showLegend: true,
        showGrid: true,
      });
      assert.equal(svg.startsWith('<svg'), true, `Failed SVG start for ${chartType}`);
      assert.equal(svg.includes(`Uji Bagan ${chartType}`), true);
    }
  });
});
