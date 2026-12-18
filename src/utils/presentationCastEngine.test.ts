import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCastMessageToState,
  computeFitted16x9Box,
  createCastSessionCredentials,
  createInitialCastState,
  sanitizeCastPin,
  sanitizeCastSessionId,
  sanitizeInkStroke,
  sanitizePresenterToken,
  SLIDE_LOGICAL_HEIGHT,
  SLIDE_LOGICAL_WIDTH,
} from './presentationCastEngine';

test('computeFitted16x9Box scales proportionally for portrait mobile, landscape mobile, and desktop without clipping', () => {
  // Mobile portrait 390x600 -> width-limited
  const portrait = computeFitted16x9Box(360, 600);
  assert.ok(portrait.width <= 360 + 0.001);
  assert.ok(portrait.height <= 600 + 0.001);
  assert.ok(Math.abs(portrait.width / portrait.height - 16 / 9) < 0.001);
  assert.ok(Math.abs(portrait.scale - 360 / SLIDE_LOGICAL_WIDTH) < 0.001);

  // Mobile landscape 844x390 -> height-limited (classic fullscreen landscape bug check!)
  const landscape = computeFitted16x9Box(844, 390);
  assert.ok(landscape.width <= 844 + 0.001);
  assert.ok(landscape.height <= 390 + 0.001);
  assert.ok(Math.abs(landscape.height - 390) < 0.001);
  assert.ok(Math.abs(landscape.width - 390 * (16 / 9)) < 0.01);
  assert.ok(Math.abs(landscape.scale - 390 / SLIDE_LOGICAL_HEIGHT) < 0.001);

  // Invalid dimensions fall back safely
  const fallback = computeFitted16x9Box(0, -10);
  assert.equal(fallback.width, SLIDE_LOGICAL_WIDTH);
  assert.equal(fallback.height, SLIDE_LOGICAL_HEIGHT);
  assert.equal(fallback.scale, 1);
});

test('cast credentials & sanitizers reject malformed IDs, PINs, and tokens', () => {
  const creds = createCastSessionCredentials();
  assert.equal(sanitizeCastSessionId(creds.sessionId), creds.sessionId);
  assert.equal(sanitizeCastPin(creds.pinCode), creds.pinCode);
  assert.equal(sanitizePresenterToken(creds.presenterToken), creds.presenterToken);

  assert.equal(sanitizeCastSessionId('../evil'), null);
  assert.equal(sanitizeCastSessionId('short'), null);
  assert.equal(sanitizeCastPin('12-34 56'), '123456');
  assert.equal(sanitizeCastPin('12345'), null);
  assert.equal(sanitizePresenterToken('not-hex-token!'), null);
});

test('sanitizeInkStroke clamps coordinates, width, opacity, and rejects invalid color injection', () => {
  const safe = sanitizeInkStroke({
    id: 'st_1',
    color: 'javascript:alert(1)',
    width: 99,
    opacity: 5,
    points: [
      { x: -20, y: 150 },
      { x: 50.1234, y: 42.5 },
    ],
  });
  assert.ok(safe);
  assert.equal(safe.color, '#EF4444');
  assert.equal(safe.width, 6);
  assert.equal(safe.opacity, 1);
  assert.deepEqual(safe.points, [
    { x: 0, y: 100 },
    { x: 50.12, y: 42.5 },
  ]);
});

test('applyCastMessageToState handles slide advance, laser, idempotent ink upsert/clear, and black/white curtains', () => {
  let state = createInitialCastState(0);

  state = applyCastMessageToState(state, {
    type: 'slide:change',
    slideIndex: 3,
    direction: 1,
    animStep: 2,
  });
  assert.equal(state.slideIndex, 3);
  assert.equal(state.animStep, 2);
  assert.equal(state.screenOverlay, 'none');

  // Blackout & Whiteout toggle
  state = applyCastMessageToState(state, {
    type: 'overlay:change',
    screenOverlay: 'black',
  });
  assert.equal(state.screenOverlay, 'black');
  state = applyCastMessageToState(state, {
    type: 'overlay:change',
    screenOverlay: 'white',
  });
  assert.equal(state.screenOverlay, 'white');

  // Laser move clamped to [0, 100]
  state = applyCastMessageToState(state, {
    type: 'laser:move',
    pos: { x: 120, y: -5 },
  });
  assert.deepEqual(state.laserPos, { x: 100, y: 0 });

  // Ink upsert is idempotent by stroke id (prevents duplicates on BroadcastChannel + WS dual delivery)
  const strokeV1 = {
    id: 'ink_abc',
    color: '#FACC15',
    width: 2.2,
    opacity: 0.45,
    points: [{ x: 10, y: 20 }],
  };
  const strokeV2 = {
    ...strokeV1,
    points: [
      { x: 10, y: 20 },
      { x: 30, y: 40 },
    ],
  };
  state = applyCastMessageToState(state, { type: 'ink:upsert', slideIndex: 3, stroke: strokeV1 });
  state = applyCastMessageToState(state, { type: 'ink:upsert', slideIndex: 3, stroke: strokeV2 });
  assert.equal(state.strokesBySlide[3]?.length, 1);
  assert.equal(state.strokesBySlide[3]?.[0].points.length, 2);

  // Clear ink on slide 3
  state = applyCastMessageToState(state, { type: 'ink:clear', slideIndex: 3 });
  assert.equal((state.strokesBySlide[3] ?? []).length, 0);
});
