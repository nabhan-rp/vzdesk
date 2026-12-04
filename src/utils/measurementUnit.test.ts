import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRulerTicks,
  formatLengthFromMm,
  formatPaperDimensions,
  formatPaperSizeOptionLabel,
  mmToUnit,
  unitToMm,
} from './measurementUnit';

test('mmToUnit and unitToMm accurately convert between mm, cm, and inch', () => {
  assert.equal(mmToUnit(25.4, 'in'), 1);
  assert.equal(mmToUnit(25.4, 'cm'), 2.54);
  assert.equal(mmToUnit(25.4, 'mm'), 25.4);

  assert.equal(unitToMm(1, 'in'), 25.4);
  assert.equal(unitToMm(2.5, 'cm'), 25);
  assert.equal(unitToMm(30, 'mm'), 30);
});

test('formatLengthFromMm and formatPaperDimensions reflect active unit', () => {
  assert.equal(formatLengthFromMm(25.4, 'in'), '1 in');
  assert.equal(formatLengthFromMm(20, 'cm'), '2 cm');
  assert.equal(formatLengthFromMm(20, 'mm'), '20 mm');

  assert.equal(formatPaperDimensions(210, 297, 'mm'), '210 × 297 mm');
  assert.equal(formatPaperDimensions(210, 297, 'cm'), '21 × 29.7 cm');
  assert.equal(formatPaperDimensions(210, 297, 'in'), '8.27 × 11.69 in');
  assert.match(formatPaperSizeOptionLabel('a4', 'in', 'id'), /8\.27 × 11\.69 in/);
});

test('buildRulerTicks builds cm, mm, and inch tick scales cleanly', () => {
  const cmScale = buildRulerTicks(210, 'cm');
  assert.equal(cmScale.unitLabel, 'cm');
  assert.equal(cmScale.ticks.length, 22); // 0..21

  const mmScale = buildRulerTicks(210, 'mm');
  assert.equal(mmScale.unitLabel, 'mm');
  assert.equal(mmScale.ticks[2].label, '20');
  assert.equal(mmScale.ticks[2].showLabel, true);

  const inScale = buildRulerTicks(210, 'in');
  assert.equal(inScale.unitLabel, 'in');
  assert.ok(inScale.ticks.length >= 9);
  assert.equal(inScale.ticks[1].label, '1');
});
