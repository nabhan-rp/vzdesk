import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeSelectionToolbarPosition,
  DESKTOP_SELECTION_TOOLBAR_ESTIMATED_HEIGHT,
  DESKTOP_SELECTION_TOOLBAR_GAP,
} from './selectionToolbarPosition';

test('Mobile viewport (< 640px) always uses non-overlapping docked selection bar mode', () => {
  const pos = computeSelectionToolbarPosition({
    selectionRect: { top: 220, bottom: 242, left: 48, width: 120, height: 22 },
    containerRect: { top: 200, bottom: 800, left: 16, width: 358, height: 600 },
    viewportWidth: 390,
  });

  assert.ok(pos);
  assert.equal(pos.mode, 'mobile-dock');
  assert.equal(pos.placement, 'docked');
});

test('Desktop viewport places floating toolbar ABOVE selection when sufficient room exists above', () => {
  const containerRect = { top: 100, bottom: 900, left: 200, width: 800, height: 800 };
  const selectionRect = { top: 300, bottom: 324, left: 280, width: 140, height: 24 };

  const pos = computeSelectionToolbarPosition({
    selectionRect,
    containerRect,
    viewportWidth: 1440,
  });

  assert.ok(pos);
  assert.equal(pos.mode, 'desktop-floating');
  assert.equal(pos.placement, 'above');

  const relSelectionTop = selectionRect.top - containerRect.top; // 200
  const toolbarBottom = pos.top + DESKTOP_SELECTION_TOOLBAR_ESTIMATED_HEIGHT;
  assert.ok(
    toolbarBottom <= relSelectionTop - DESKTOP_SELECTION_TOOLBAR_GAP,
    `Expected toolbar bottom (${toolbarBottom}) to stay above selection top (${relSelectionTop})`
  );
  assert.equal(pos.left, 80);
});

test('Desktop viewport auto-flips floating toolbar BELOW selection when near top of paper', () => {
  const containerRect = { top: 150, bottom: 950, left: 200, width: 800, height: 800 };
  // First line of paper: only 18px from top of container
  const selectionRect = { top: 168, bottom: 192, left: 240, width: 180, height: 24 };

  const pos = computeSelectionToolbarPosition({
    selectionRect,
    containerRect,
    viewportWidth: 1440,
  });

  assert.ok(pos);
  assert.equal(pos.mode, 'desktop-floating');
  assert.equal(pos.placement, 'below');

  const relSelectionBottom = selectionRect.bottom - containerRect.top; // 42
  assert.ok(
    pos.top >= relSelectionBottom + DESKTOP_SELECTION_TOOLBAR_GAP,
    `Expected toolbar top (${pos.top}) to start below selection bottom (${relSelectionBottom})`
  );
});

test('Desktop floating toolbar clamps horizontal left coordinate inside paper bounds', () => {
  const containerRect = { top: 100, bottom: 900, left: 100, width: 700, height: 800 };
  const selectionRect = { top: 350, bottom: 374, left: 680, width: 80, height: 24 };

  const pos = computeSelectionToolbarPosition({
    selectionRect,
    containerRect,
    viewportWidth: 1280,
  });

  assert.ok(pos);
  assert.equal(pos.mode, 'desktop-floating');
  // 700 - 440 - 8 = 252
  assert.equal(pos.left, 252);
});
