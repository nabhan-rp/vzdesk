import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeSelectionToolbarPosition,
  computeVisualViewportBottomOffset,
  DESKTOP_SELECTION_TOOLBAR_ESTIMATED_HEIGHT,
  DESKTOP_SELECTION_TOOLBAR_GAP,
  shouldShowMobileSelectionDock,
} from './selectionToolbarPosition';

test('Mobile viewport (< 640px) always uses non-overlapping docked selection bar mode with keyboard offset', () => {
  const pos = computeSelectionToolbarPosition({
    selectionRect: { top: 220, bottom: 242, left: 48, width: 120, height: 22 },
    containerRect: { top: 200, bottom: 800, left: 16, width: 358, height: 600 },
    viewportWidth: 390,
    bottomOffsetPx: 284,
  });

  assert.ok(pos);
  assert.equal(pos.mode, 'mobile-dock');
  assert.equal(pos.placement, 'docked');
  assert.equal(pos.bottomOffsetPx, 284);
});

test('Mobile dock activates on active typing cursor (collapsed selection) as well as text selection', () => {
  // Typing cursor only (no text selected yet)
  assert.equal(
    shouldShowMobileSelectionDock({
      viewportWidth: 390,
      hasTextSelection: false,
      isEditorFocused: true,
      isDismissed: false,
    }),
    true
  );

  // Text selected
  assert.equal(
    shouldShowMobileSelectionDock({
      viewportWidth: 390,
      hasTextSelection: true,
      isEditorFocused: false,
      isDismissed: false,
    }),
    true
  );

  // Dismissed by user
  assert.equal(
    shouldShowMobileSelectionDock({
      viewportWidth: 390,
      hasTextSelection: true,
      isEditorFocused: true,
      isDismissed: true,
    }),
    false
  );

  // Desktop viewport never shows mobile dock
  assert.equal(
    shouldShowMobileSelectionDock({
      viewportWidth: 1440,
      hasTextSelection: true,
      isEditorFocused: true,
      isDismissed: false,
    }),
    false
  );
});

test('computeVisualViewportBottomOffset tracks virtual keyboard height across overlay and resize viewports', () => {
  // Overlay keyboard (e.g. iOS Safari / Chrome VisualViewport overlay): layout=844, visual=520, offsetTop=0 -> 324px keyboard offset
  assert.equal(
    computeVisualViewportBottomOffset({
      layoutViewportHeight: 844,
      visualViewportHeight: 520,
      visualViewportOffsetTop: 0,
    }),
    324
  );

  // Overlay keyboard with visualViewport scrolled down by 20px: 844 - (520 + 20) = 304px
  assert.equal(
    computeVisualViewportBottomOffset({
      layoutViewportHeight: 844,
      visualViewportHeight: 520,
      visualViewportOffsetTop: 20,
    }),
    304
  );

  // Resized layout viewport (Android browser / PWA where innerHeight shrinks with keyboard): layout=520, visual=520 -> 0px
  assert.equal(
    computeVisualViewportBottomOffset({
      layoutViewportHeight: 520,
      visualViewportHeight: 520,
      visualViewportOffsetTop: 0,
    }),
    0
  );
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
