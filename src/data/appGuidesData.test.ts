import assert from 'node:assert/strict';
import test from 'node:test';
import { ALL_DESK_DOC_TYPES } from '../types/desk';
import { ALL_17_APP_GUIDES } from './appGuidesData';

test('All 17 VZ Desk applications have complete bilingual help guides with steps and domain metadata', () => {
  assert.equal(ALL_DESK_DOC_TYPES.length, 17);

  for (const type of ALL_DESK_DOC_TYPES) {
    const guide = ALL_17_APP_GUIDES[type];
    assert.ok(guide, `Missing guide entry for ${type}`);
    assert.equal(guide.docType, type);
    assert.ok(guide.appName.startsWith('VZ '), `Expected appName to start with VZ for ${type}`);
    assert.ok(guide.domain.endsWith('.vz.gay'), `Expected domain to end with .vz.gay for ${type}`);
    assert.ok(guide.tagline.id.length > 10, `Missing Indonesian tagline for ${type}`);
    assert.ok(guide.tagline.en.length > 10, `Missing English tagline for ${type}`);
    assert.ok(guide.sections.length >= 1, `Expected at least 1 guide section for ${type}`);

    for (const sec of guide.sections) {
      assert.ok(sec.title.id.length > 0);
      assert.ok(sec.title.en.length > 0);
      assert.ok(sec.steps.length >= 1);
      for (const step of sec.steps) {
        assert.ok(step.id.length > 0);
        assert.ok(step.en.length > 0);
      }
    }
  }
});
