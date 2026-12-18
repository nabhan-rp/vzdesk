import test from 'node:test';
import assert from 'node:assert/strict';
import type { PresentationData, SlideCanvasElement } from '../types/desk';
import {
  alignElementsOnSlide,
  applyLayoutPresetToSlide,
  applyThemeToPresentation,
  applyTransitionToAllSlides,
  clampElementBox,
  computeBarChartGeometry,
  computeLineChartPoints,
  computePieChartSlices,
  computeSlideAnimationSteps,
  createDefaultElement,
  deleteSlideAt,
  duplicateSlideAt,
  getElementPresentationAnimState,
  getSlideTransitionMotionProps,
  insertSlideAt,
  isCanvasOnlySlideMarkdown,
  isHexColorDark,
  isSafeMediaUrl,
  moveSlideTo,
  PRESENTATION_THEME_LIST,
  reorderElementLayer,
  resolvePresentationTheme,
  resolveSlideBackgroundStyle,
  resolveSlideTransition,
  snapPositionWithGuides,
} from './presentationEngine';
import { splitSlides } from './markdownEngine';

function makeSampleDeck(): PresentationData {
  const theme = resolvePresentationTheme('editorial');
  const el0 = createDefaultElement('shape', theme, { id: 'el_slide0', text: 'Zero' });
  const el1 = createDefaultElement('text', theme, { id: 'el_slide1', text: 'One' });
  const el2 = createDefaultElement('chart', theme, { id: 'el_slide2', chartTitle: 'Two' });
  return {
    markdown: '# Slide 0\n\nAlpha\n\n---\n\n## Slide 1\n\nBeta\n\n---\n\n## Slide 2\n\nGamma',
    theme: 'editorial',
    transition: 'fade',
    transitionDurationMs: 450,
    speakerNotes: {
      0: 'Note 0',
      1: 'Note 1',
      2: 'Note 2',
    },
    slideMeta: {
      0: { transition: 'zoom', elements: [el0] },
      1: { transition: 'flip', elements: [el1] },
      2: { transition: 'cube', elements: [el2] },
    },
  };
}

test('resolvePresentationTheme supports all 8 themes and falls back safely', () => {
  assert.equal(PRESENTATION_THEME_LIST.length, 8);
  assert.equal(resolvePresentationTheme('midnight').inverted, true);
  assert.equal(resolvePresentationTheme('warm-sand').inverted, false);
  assert.equal(resolvePresentationTheme('unknown-theme').id, 'editorial');
  assert.equal(resolvePresentationTheme(undefined).id, 'editorial');
});

test('isSafeMediaUrl allows safe URLs and blocks javascript/data-html payloads', () => {
  assert.equal(isSafeMediaUrl('/api/assets/abc.webp'), true);
  assert.equal(isSafeMediaUrl('https://assets.vz.gay/image.png'), true);
  assert.equal(isSafeMediaUrl('data:image/webp;base64,UklGRh4='), true);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMediaUrl('data:text/html;base64,PHNjcmlwdD4='), false);
  assert.equal(isSafeMediaUrl('//evil.example/img.png'), false);
  assert.equal(isSafeMediaUrl(''), false);
});

test('resolveSlideTransition normalizes legacy slide transition and respects per-slide overrides', () => {
  const deck = makeSampleDeck();
  assert.equal(resolveSlideTransition(deck, 0).type, 'zoom');
  assert.equal(resolveSlideTransition(deck, 1).type, 'flip');

  const legacyDeck: PresentationData = {
    markdown: '# Legacy',
    theme: 'slate',
    transition: 'slide',
  };
  assert.equal(resolveSlideTransition(legacyDeck, 0).type, 'slide-left');
  assert.equal(resolveSlideTransition(legacyDeck, 0).durationMs, 450);
});

test('getSlideTransitionMotionProps honors reducedMotion and 3D/wipe effects', () => {
  const reduced = getSlideTransitionMotionProps('cube', 1, 800, true);
  assert.deepEqual(reduced.initial, { opacity: 1 });

  const wipe = getSlideTransitionMotionProps('wipe', 1, 600, false);
  assert.equal(typeof wipe.initial.clipPath, 'string');
  assert.equal(wipe.animate.clipPath, 'inset(0 0% 0 0%)');

  const flip = getSlideTransitionMotionProps('flip', -1, 500, false);
  assert.equal(flip.initial.rotateY, -75);
});

test('computeSlideAnimationSteps groups on-click, with-previous, and after-previous accurately', () => {
  const theme = resolvePresentationTheme('editorial');
  const a = createDefaultElement('text', theme, {
    id: 'a',
    animation: { phase: 'entrance', effect: 'fade', trigger: 'on-click', order: 1, durationMs: 400, delayMs: 0 },
  });
  const b = createDefaultElement('shape', theme, {
    id: 'b',
    animation: { phase: 'entrance', effect: 'fly-up', trigger: 'with-previous', order: 2, durationMs: 400, delayMs: 100 },
  });
  const c = createDefaultElement('chart', theme, {
    id: 'c',
    animation: { phase: 'emphasis', effect: 'pulse', trigger: 'on-click', order: 3, durationMs: 500, delayMs: 0 },
  });
  const d = createDefaultElement('icon', theme, {
    id: 'd',
    animation: { phase: 'exit', effect: 'fade', trigger: 'on-click', order: 4, durationMs: 400, delayMs: 0 },
  });

  const timeline = computeSlideAnimationSteps([c, a, d, b]);
  assert.equal(timeline.totalClickSteps, 3);
  assert.equal(timeline.elementStepMap.a, 1);
  assert.equal(timeline.elementStepMap.b, 1);
  assert.equal(timeline.elementStepMap.c, 2);
  assert.equal(timeline.elementStepMap.d, 3);

  // Step 0: entrance elements hidden, exit element still visible
  assert.equal(getElementPresentationAnimState(a, 0, timeline).visible, false);
  assert.equal(getElementPresentationAnimState(b, 0, timeline).visible, false);
  assert.equal(getElementPresentationAnimState(d, 0, timeline).visible, true);

  // Step 1: a & b visible
  assert.equal(getElementPresentationAnimState(a, 1, timeline).visible, true);
  assert.equal(getElementPresentationAnimState(b, 1, timeline).visible, true);

  // Step 3: d exits (invisible)
  assert.equal(getElementPresentationAnimState(d, 3, timeline).visible, false);
});

test('synchronized slide CRUD keeps markdown, slideMeta, and speakerNotes aligned', () => {
  const deck = makeSampleDeck();

  // Insert at index 1
  const inserted = insertSlideAt(deck, 1, '## Inserted Slide', { transition: 'wipe' });
  assert.equal(inserted.slideMeta?.[0]?.transition, 'zoom');
  assert.equal(inserted.slideMeta?.[1]?.transition, 'wipe');
  assert.equal(inserted.slideMeta?.[2]?.transition, 'flip');
  assert.equal(inserted.speakerNotes?.[2], 'Note 1');
  assert.equal(inserted.speakerNotes?.[3], 'Note 2');

  // Duplicate slide 0 (clones elements with fresh unique IDs)
  const duped = duplicateSlideAt(deck, 0);
  assert.equal(duped.slideMeta?.[0]?.elements?.[0]?.id, 'el_slide0');
  assert.notEqual(duped.slideMeta?.[1]?.elements?.[0]?.id, 'el_slide0');
  assert.equal(duped.slideMeta?.[1]?.elements?.[0]?.text, 'Zero');
  assert.equal(duped.speakerNotes?.[1], 'Note 0');
  assert.equal(duped.speakerNotes?.[2], 'Note 1');

  // Move slide 2 to index 0
  const moved = moveSlideTo(deck, 2, 0);
  assert.equal(moved.slideMeta?.[0]?.transition, 'cube');
  assert.equal(moved.speakerNotes?.[0], 'Note 2');
  assert.equal(moved.slideMeta?.[1]?.transition, 'zoom');
  assert.equal(moved.speakerNotes?.[1], 'Note 0');

  // Delete slide 1
  const deleted = deleteSlideAt(deck, 1);
  assert.equal(deleted.slideMeta?.[0]?.transition, 'zoom');
  assert.equal(deleted.slideMeta?.[1]?.transition, 'cube');
  assert.equal(deleted.speakerNotes?.[1], 'Note 2');

  // Apply transition to all slides
  const allWipe = applyTransitionToAllSlides(deck, 'wipe', 650);
  assert.equal(allWipe.transition, 'wipe');
  assert.equal(allWipe.transitionDurationMs, 650);
  assert.equal(allWipe.slideMeta?.[0]?.transition, 'wipe');
  assert.equal(allWipe.slideMeta?.[1]?.transition, 'wipe');
  assert.equal(allWipe.slideMeta?.[2]?.transition, 'wipe');
});

test('snapPositionWithGuides snaps to slide center and sibling edges', () => {
  const res = snapPositionWithGuides(
    { x: 39.4, y: 39.5, w: 20, h: 20 },
    [],
    { threshold: 1.5 }
  );
  // Center of 20-wide box at x=40 is 50 (slide horizontal center)
  assert.equal(res.x, 40);
  assert.equal(res.y, 40);
  assert.equal(res.guides.some((g) => g.axis === 'x' && g.pos === 50), true);
  assert.equal(res.guides.some((g) => g.axis === 'y' && g.pos === 50), true);

  const clamped = clampElementBox({ x: 99, y: -50, w: 2, h: 150 });
  assert.equal(clamped.w, 4);
  assert.equal(clamped.h, 100);
  assert.equal(clamped.y, -10);
});

test('alignElementsOnSlide and reorderElementLayer respect locks and z-order', () => {
  const theme = resolvePresentationTheme('editorial');
  const els: SlideCanvasElement[] = [
    createDefaultElement('shape', theme, { id: 'e1', x: 10, y: 10, w: 20, h: 20, zIndex: 1 }),
    createDefaultElement('shape', theme, { id: 'e2', x: 30, y: 30, w: 20, h: 20, zIndex: 2, locked: true }),
    createDefaultElement('shape', theme, { id: 'e3', x: 50, y: 50, w: 20, h: 20, zIndex: 3 }),
  ];

  const centered = alignElementsOnSlide(els, ['e1', 'e2'], 'center');
  assert.equal(centered.find((e) => e.id === 'e1')?.x, 40);
  // Locked element must not move
  assert.equal(centered.find((e) => e.id === 'e2')?.x, 30);

  const front = reorderElementLayer(els, 'e1', 'front');
  assert.equal(front.find((e) => e.id === 'e1')?.zIndex, 3);
  const back = reorderElementLayer(front, 'e1', 'back');
  assert.equal(back.find((e) => e.id === 'e1')?.zIndex, 1);
});

test('applyLayoutPresetToSlide populates structured elements, preserves slide count, and chart geometry calculators are valid', () => {
  const deck = makeSampleDeck();
  const metricDeck = applyLayoutPresetToSlide(deck, 1, 'big-metric', 'id');
  const parsedSlides = splitSlides(metricDeck.markdown);
  assert.equal(parsedSlides.length, 3);
  assert.equal(isCanvasOnlySlideMarkdown(parsedSlides[1].markdown), true);
  assert.equal(isCanvasOnlySlideMarkdown(parsedSlides[0].markdown), false);
  const elems = metricDeck.slideMeta?.[1]?.elements || [];
  assert.ok(elems.length >= 4);
  assert.equal(metricDeck.slideMeta?.[1]?.layout, 'big-metric');

  const blankDeck = applyLayoutPresetToSlide(deck, 2, 'blank', 'id');
  assert.equal(splitSlides(blankDeck.markdown).length, 3);

  const sampleData = [
    { label: 'Q1', value: 25, color: '#2563EB' },
    { label: 'Q2', value: 75, color: '#10B981' },
  ];
  const bars = computeBarChartGeometry(sampleData);
  assert.equal(bars.length, 2);
  assert.ok(bars[1].h > bars[0].h);

  const linePts = computeLineChartPoints(sampleData);
  assert.equal(linePts.length, 2);
  assert.ok(linePts[1].y < linePts[0].y);

  const pieSlices = computePieChartSlices(sampleData, 90, 90, 70, 0);
  assert.equal(pieSlices.length, 2);
  assert.equal(pieSlices[0].percent, 25);
  assert.equal(pieSlices[1].percent, 75);
  assert.ok(pieSlices[0].path.startsWith('M '));

  const donutSlices = computePieChartSlices(sampleData, 90, 90, 70, 35);
  assert.equal(donutSlices.length, 2);
  assert.ok(donutSlices[0].path.includes('A 35 35'));

  assert.equal(isHexColorDark('#0F172A'), true);
  assert.equal(isHexColorDark('#FFFFFF'), false);

  const bg = resolveSlideBackgroundStyle(
    { mode: 'solid', color: '#0F172A' },
    resolvePresentationTheme('editorial')
  );
  assert.equal(bg.hasCustomBackground, true);
  assert.equal(bg.isDarkSurface, true);
});

test('applyThemeToPresentation remaps theme-bound element colors and preserves custom user colors', () => {
  const deck = applyLayoutPresetToSlide(makeSampleDeck(), 1, 'big-metric', 'id');
  const midnightDeck = applyThemeToPresentation(deck, 'midnight');
  assert.equal(midnightDeck.theme, 'midnight');

  const elements = midnightDeck.slideMeta?.[1]?.elements || [];
  const heading = elements[0];
  const firstKpi = elements[1];
  const secondKpi = elements[2];
  assert.equal(heading.textColor, '#F1F5F9'); // remapped from editorial #0F172A -> midnight #F1F5F9
  assert.equal(firstKpi.fillColor, '#1C2444'); // remapped from editorial #F1F5F9 -> midnight #1C2444
  assert.equal(firstKpi.textColor, '#818CF8'); // remapped from editorial accent #2563EB -> midnight #818CF8
  assert.equal(secondKpi.textColor, '#10B981'); // custom emerald KPI color preserved
});

