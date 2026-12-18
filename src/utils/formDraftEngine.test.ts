import test from 'node:test';
import assert from 'node:assert/strict';
import type { FormField } from '../types/desk';
import {
  applyUserFormPreferencesToNewForm,
  DEFAULT_FORM_PREFERENCES,
  normalizeFormPreferences,
  normalizeFormSettings,
} from './formEngine';
import {
  filterAutoSavableDraftPayload,
  hasMeaningfulFormDraft,
  isFieldAutoSavable,
  mergeFormDraftSnapshots,
  type FormDraftSnapshot,
} from './formDraftEngine';

const SAMPLE_FIELDS: FormField[] = [
  { id: 'f_name', label: 'Nama Lengkap', type: 'text', required: true },
  { id: 'f_secret', label: 'Kode OTP', type: 'text', required: false, allowAutoSave: false },
  { id: 'f_section', label: 'Bagian 2', type: 'section_text', required: false },
  { id: 'f_choice', label: 'Pilihan', type: 'radio', required: true, options: ['A', 'B'] },
];

test('3-level auto-save matrix: Default All preferences propagate into new forms', () => {
  const defaultPrefs = normalizeFormPreferences(undefined);
  assert.equal(defaultPrefs.defaultAllowSaveDraft, true);
  assert.equal(DEFAULT_FORM_PREFERENCES.defaultAllowSaveDraft, true);

  const offPrefs = normalizeFormPreferences({ defaultAllowSaveDraft: false });
  assert.equal(offPrefs.defaultAllowSaveDraft, false);

  const newForm = applyUserFormPreferencesToNewForm(
    {
      description: '',
      submitLabel: 'Kirim',
      fields: [],
      responses: [],
    },
    offPrefs
  );
  assert.equal(normalizeFormSettings(newForm).allowSaveDraft, false);
});

test('3-level auto-save matrix: per-form toggle and per-question allowAutoSave=false strictly filter drafts', () => {
  // Form ON: f_name and f_choice allowed; f_secret (allowAutoSave=false) and f_section (non-answerable) excluded
  assert.equal(isFieldAutoSavable(SAMPLE_FIELDS[0], { allowSaveDraft: true }), true);
  assert.equal(isFieldAutoSavable(SAMPLE_FIELDS[1], { allowSaveDraft: true }), false);
  assert.equal(isFieldAutoSavable(SAMPLE_FIELDS[2], { allowSaveDraft: true }), false);
  assert.equal(isFieldAutoSavable(SAMPLE_FIELDS[3], { allowSaveDraft: true }), true);

  const filteredOn = filterAutoSavableDraftPayload(
    SAMPLE_FIELDS,
    { allowSaveDraft: true, collectEmail: true },
    {
      values: {
        f_name: 'Nadia',
        f_secret: '998877',
        f_section: 'should-ignore',
        f_choice: 'A',
        unknown_field: 'hacked',
      },
      otherInputs: {
        f_secret: 'nope',
        f_choice: 'custom',
      },
      respondentEmail: 'nadia@example.com',
      pageIdx: 2,
      chatDraftText: 'sedang mengetik...',
      updatedAt: 1000,
    }
  );
  assert.deepEqual(filteredOn.values, { f_name: 'Nadia', f_choice: 'A' });
  assert.deepEqual(filteredOn.otherInputs, { f_choice: 'custom' });
  assert.equal(filteredOn.respondentEmail, 'nadia@example.com');
  assert.equal(filteredOn.pageIdx, 2);
  assert.equal(filteredOn.chatDraftText, 'sedang mengetik...');
  assert.equal(hasMeaningfulFormDraft(filteredOn), true);

  // Form OFF: strips every answer, email, and chat composer draft
  const filteredOff = filterAutoSavableDraftPayload(
    SAMPLE_FIELDS,
    { allowSaveDraft: false, collectEmail: true },
    {
      values: { f_name: 'Nadia' },
      respondentEmail: 'nadia@example.com',
      chatDraftText: 'draft',
    }
  );
  assert.deepEqual(filteredOff.values, {});
  assert.equal(filteredOff.respondentEmail, '');
  assert.equal(filteredOff.chatDraftText, '');
  assert.equal(hasMeaningfulFormDraft(filteredOff), false);
});

test('mergeFormDraftSnapshots picks newest meaningful snapshot between local and cloud', () => {
  const olderLocal: FormDraftSnapshot = {
    values: { f_name: 'Old Local' },
    otherInputs: {},
    respondentEmail: '',
    pageIdx: 0,
    updatedAt: 1000,
  };
  const newerCloud: FormDraftSnapshot = {
    values: { f_name: 'Newer Cloud' },
    otherInputs: {},
    respondentEmail: '',
    pageIdx: 1,
    updatedAt: 2000,
  };

  const mergedCloudWins = mergeFormDraftSnapshots(olderLocal, newerCloud);
  assert.equal(mergedCloudWins.source, 'cloud');
  assert.equal(mergedCloudWins.draft?.values.f_name, 'Newer Cloud');

  const newerLocal: FormDraftSnapshot = { ...olderLocal, values: { f_name: 'Newer Local' }, updatedAt: 3000 };
  const mergedLocalWins = mergeFormDraftSnapshots(newerLocal, newerCloud);
  assert.equal(mergedLocalWins.source, 'local');
  assert.equal(mergedLocalWins.draft?.values.f_name, 'Newer Local');

  const emptyDraft: FormDraftSnapshot = {
    values: {},
    otherInputs: {},
    respondentEmail: '',
    pageIdx: 0,
    updatedAt: 9999,
  };
  assert.equal(mergeFormDraftSnapshots(emptyDraft, null).source, 'none');
});
