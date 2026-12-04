import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeskDocument } from '../types/desk';
import {
  appendActivityEntry,
  describeDocumentPatchActivity,
  describeSharingActivity,
  ensureInitialActivityLog,
  stripPrivateActivityForPublic,
} from './activityLog';
import {
  applyBindingUpdate,
  canTriggerInEditableTarget,
  DEFAULT_SHORTCUT_BINDINGS,
  findShortcutConflict,
  formatComboTokens,
  isEditableEventTarget,
  keyboardEventToCombo,
  mergeShortcutBindings,
  normalizeComboString,
  SHORTCUT_DEFINITIONS,
} from './shortcuts';

function createMockDoc(): DeskDocument {
  return {
    id: 'docs-test1234',
    type: 'docs',
    title: 'Quarterly Roadmap',
    folder: 'Product',
    starred: false,
    version: 3,
    ownerName: 'Nadia Pratama',
    ownerEmail: 'nadia@example.com',
    createdAt: '2026-11-20T08:00:00.000Z',
    updatedAt: '2026-11-25T10:00:00.000Z',
    sharing: {
      visibility: 'private',
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken: 'tok_secret_123456',
      unlistedCanEdit: false,
    },
    docContent: '# Roadmap\nInitial draft',
  };
}

test('keyboardEventToCombo normalizes Mod, macOS Alt+code fallback, and ignores bare modifiers', () => {
  assert.equal(
    keyboardEventToCombo({ key: 'Control', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }),
    null
  );
  assert.equal(
    keyboardEventToCombo({ key: 's', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }, false),
    'Mod+S'
  );
  assert.equal(
    keyboardEventToCombo({ key: 'k', ctrlKey: false, metaKey: true, altKey: false, shiftKey: false }, true),
    'Mod+K'
  );
  // macOS Option+N produces 'Dead' with code 'KeyN'
  assert.equal(
    keyboardEventToCombo(
      { key: 'Dead', code: 'KeyN', ctrlKey: false, metaKey: false, altKey: true, shiftKey: false },
      true
    ),
    'Alt+N'
  );
  assert.equal(
    keyboardEventToCombo({ key: '?', ctrlKey: false, metaKey: false, altKey: false, shiftKey: true }, false),
    'Shift+?'
  );
  assert.equal(normalizeComboString('ctrl + shift + s'), 'Mod+Shift+S');
  assert.deepEqual(formatComboTokens('Mod+Shift+S', true), ['⌘', '⇧', 'S']);
  assert.deepEqual(formatComboTokens('Mod+Shift+S', false), ['Ctrl', 'Shift', 'S']);
});

test('input focus guard allows Mod+S/Mod+K inside inputs but blocks Shift+?', () => {
  assert.equal(isEditableEventTarget({ tagName: 'TEXTAREA' } as unknown as EventTarget), true);
  assert.equal(isEditableEventTarget({ tagName: 'INPUT' } as unknown as EventTarget), true);
  assert.equal(isEditableEventTarget({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget), true);
  assert.equal(isEditableEventTarget({ tagName: 'BUTTON' } as unknown as EventTarget), false);

  const saveDef = SHORTCUT_DEFINITIONS.find((d) => d.id === 'save_snapshot')!;
  const helpDef = SHORTCUT_DEFINITIONS.find((d) => d.id === 'open_shortcuts')!;
  assert.equal(canTriggerInEditableTarget('Mod+S', saveDef), true);
  assert.equal(canTriggerInEditableTarget('Shift+?', helpDef), false);
});

test('conflict detection supports swap and override modes and merges stored bindings safely', () => {
  const conflict = findShortcutConflict(DEFAULT_SHORTCUT_BINDINGS, 'create_new', 'Mod+S');
  assert.equal(conflict, 'save_snapshot');

  const swapped = applyBindingUpdate(DEFAULT_SHORTCUT_BINDINGS, 'create_new', 'Mod+S', 'swap');
  assert.equal(swapped.create_new, 'Mod+S');
  assert.equal(swapped.save_snapshot, DEFAULT_SHORTCUT_BINDINGS.create_new);

  const overridden = applyBindingUpdate(DEFAULT_SHORTCUT_BINDINGS, 'create_new', 'Mod+S', 'override');
  assert.equal(overridden.create_new, 'Mod+S');
  assert.equal(overridden.save_snapshot, '');

  const merged = mergeShortcutBindings({
    create_new: 'alt+c',
    unknown_action: 'Mod+Z',
    view_home: '',
  });
  assert.equal(merged.create_new, 'Alt+C');
  assert.equal(merged.view_home, '');
  assert.equal(merged.save_snapshot, DEFAULT_SHORTCUT_BINDINGS.save_snapshot);
});

test('activity log coalesces rapid same-actor edits within 2.5 min while preserving snapshots, renames, and >150s gaps', () => {
  const t0 = '2026-11-26T09:00:00.000Z';
  const t1 = '2026-11-26T09:02:00.000Z';
  const t2 = '2026-11-26T09:05:00.000Z';
  const t3 = '2026-11-26T09:05:10.000Z';
  const t4 = '2026-11-26T09:05:20.000Z';

  let log = appendActivityEntry([], {
    id: 'act_1',
    action: 'edited',
    summary: 'Edited document content',
    detail: '10 words',
    actorName: 'Nadia',
    actorEmail: 'nadia@example.com',
    actorColor: '#2563EB',
    version: 2,
    timestamp: t0,
  });

  log = appendActivityEntry(log, {
    id: 'act_2',
    action: 'edited',
    summary: 'Edited document content',
    detail: '24 words',
    actorName: 'Nadia',
    actorEmail: 'nadia@example.com',
    actorColor: '#2563EB',
    version: 3,
    timestamp: t1,
  });
  assert.equal(log.length, 1);
  assert.equal(log[0].version, 3);
  assert.equal(log[0].detail, '24 words');

  log = appendActivityEntry(log, {
    id: 'act_2b',
    action: 'edited',
    summary: 'Edited document content',
    detail: '40 words',
    actorName: 'Nadia',
    actorEmail: 'nadia@example.com',
    actorColor: '#2563EB',
    version: 4,
    timestamp: t2,
  });
  assert.equal(log.length, 2);

  log = appendActivityEntry(log, {
    id: 'act_rename',
    action: 'renamed',
    summary: 'Renamed document to "Q4 Final"',
    actorName: 'Nadia',
    actorEmail: 'nadia@example.com',
    actorColor: '#2563EB',
    version: 5,
    timestamp: t3,
  });
  assert.equal(log.length, 3);
  assert.equal(log[0].action, 'renamed');

  log = appendActivityEntry(
    log,
    {
      id: 'act_3',
      action: 'snapshot',
      summary: 'Saved snapshot: Ready for review',
      actorName: 'Nadia',
      actorEmail: 'nadia@example.com',
      actorColor: '#2563EB',
      version: 6,
      timestamp: t4,
    },
    { coalesceEdits: false }
  );
  assert.equal(log.length, 4);
  assert.equal(log[0].action, 'snapshot');
});

test('activity descriptions, baseline hydration, and public sanitization work as expected', () => {
  const doc = createMockDoc();
  const renameDesc = describeDocumentPatchActivity(doc, { title: 'Q4 Launch Plan' });
  assert.equal(renameDesc.action, 'renamed');
  assert.match(renameDesc.summary, /Q4 Launch Plan/);
  assert.match(renameDesc.detail || '', /Quarterly Roadmap/);

  const shareDesc = describeSharingActivity(doc.sharing, {
    ...doc.sharing,
    visibility: 'published',
    publish: {
      slug: 'q4-launch-plan',
      seoTitle: 'Q4 Launch Plan',
      seoDescription: 'Launch plan',
      category: 'Product',
      canonicalHost: 'view.vz.gay',
      aliasHost: 'pub.vz.gay',
      publishedAt: '2026-11-26T09:00:00.000Z',
      viewCount: 1,
    },
  });
  assert.match(shareDesc.summary, /view\.vz\.gay\/q4-launch-plan/);

  const hydrated = ensureInitialActivityLog(doc);
  assert.ok(hydrated.length >= 2);
  assert.equal(hydrated[hydrated.length - 1].action, 'created');

  const sanitized = stripPrivateActivityForPublic({ ...doc, activityLog: hydrated });
  assert.equal(sanitized.activityLog, undefined);
  assert.equal(sanitized.ownerEmail, '');
  assert.equal(sanitized.sharing.unlistedToken, '');
});
