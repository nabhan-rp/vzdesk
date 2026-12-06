import assert from 'node:assert/strict';
import test from 'node:test';
import type { FormDataModel, FormField } from '../types/desk';
import {
  applyUserFormPreferencesToNewForm,
  computeChatBubbleTypingDelayMs,
  computeFormResponseAnalytics,
  evaluateFormAcceptanceGate,
  formatChatBubbleAnswerDisplay,
  generatePersonalLinkKeys,
  gradeFormSubmission,
  normalizeFormPreferences,
  normalizeFormRichText,
  normalizeFormSettings,
  normalizeFormTheme,
  sanitizeEmbeddedFormAttachments,
  sanitizeFormDataForPublic,
  splitFieldsIntoPages,
  validateChatBubbleStepAnswer,
} from './formEngine';
import { reorderFormFieldsByInsertion } from './formFieldOrder';
import { parseInlineTokens } from './markdownEngine';
import { validateFormResponseFields } from './securityPolicy';

test('normalizeFormRichText + parseInlineTokens never leaks raw <span data-vz-font=...> or stray HTML tags', () => {
  const realBugSample =
    'Silahkan isi sesuai dengan yang sahabat-sahabati rasakan. <span data-vz-font="Plus Jakarta Sans, system-ui, sans-serif" style="font-family:Plus Jakarta Sans, system-ui, sans-serif">Untuk pengisian secara anonim, dapat mengosongkan nama /email pada kolom paling atas. </span><br><p>Terima kasih!</p><script>alert(1)</script>';

  const normalized = normalizeFormRichText(realBugSample);
  assert.ok(!normalized.includes('<script>'), 'script tag must be stripped');
  assert.ok(!normalized.includes('<p>'), 'p tag must be converted/stripped');
  assert.ok(!normalized.includes('<br>'), 'br tag must be converted to newline');

  const tokens = parseInlineTokens(normalized.split('\n')[0]);
  const fontToken = tokens.find((t) => t.type === 'fontFamily');
  assert.ok(fontToken, 'span data-vz-font must parse as a styled fontFamily inline token');

  // Ensure no raw `<span` literal text remains in parsed text tokens
  for (const tok of tokens) {
    if (tok.type === 'text') {
      assert.ok(!tok.value.includes('<span'), `Raw HTML leaked into text token: ${tok.value}`);
      assert.ok(!tok.value.includes('</span>'), `Raw closing tag leaked: ${tok.value}`);
    }
  }
});

test('reorderFormFieldsByInsertion handles upward & downward gap drops accurately', () => {
  const fields: FormField[] = [
    { id: 'q1', label: 'Q1', type: 'text', required: false },
    { id: 'q2', label: 'Q2', type: 'text', required: false },
    { id: 'q3', label: 'Q3', type: 'text', required: false },
    { id: 'q4', label: 'Q4', type: 'text', required: false },
  ];

  // Drag Q4 upward BEFORE Q1 -> [q4, q1, q2, q3]
  const upToTop = reorderFormFieldsByInsertion(fields, 'q4', 'q1', 'before');
  assert.deepEqual(
    upToTop.map((f) => f.id),
    ['q4', 'q1', 'q2', 'q3']
  );

  // Drag Q4 upward AFTER Q1 -> [q1, q4, q2, q3]
  const upMiddle = reorderFormFieldsByInsertion(fields, 'q4', 'q1', 'after');
  assert.deepEqual(
    upMiddle.map((f) => f.id),
    ['q1', 'q4', 'q2', 'q3']
  );

  // Drag Q1 downward AFTER Q3 -> [q2, q3, q1, q4]
  const downMiddle = reorderFormFieldsByInsertion(fields, 'q1', 'q3', 'after');
  assert.deepEqual(
    downMiddle.map((f) => f.id),
    ['q2', 'q3', 'q1', 'q4']
  );

  // Adjacent no-op (drop Q2 before Q3) returns same reference
  const noop = reorderFormFieldsByInsertion(fields, 'q2', 'q3', 'before');
  assert.equal(noop, fields);
});

test('splitFieldsIntoPages handles single_page, paged (page_break), and one_by_one (Typeform)', () => {
  const fields: FormField[] = [
    { id: 'q1', label: 'Nama', type: 'text', required: true },
    { id: 'q2', label: 'Pilihan', type: 'radio', required: true, options: ['A', 'B'] },
    { id: 'pb1', label: 'Bagian 2', type: 'page_break', required: false },
    { id: 'q3', label: 'Rating', type: 'rating', required: false },
  ];

  const single = splitFieldsIntoPages(fields, 'single_page');
  assert.equal(single.length, 1);
  assert.deepEqual(
    single[0].fields.map((f) => f.id),
    ['q1', 'q2', 'q3']
  );

  const paged = splitFieldsIntoPages(fields, 'paged');
  assert.equal(paged.length, 2);
  assert.deepEqual(
    paged[0].fields.map((f) => f.id),
    ['q1', 'q2']
  );
  assert.equal(paged[1].title, 'Bagian 2');
  assert.deepEqual(
    paged[1].fields.map((f) => f.id),
    ['q3']
  );

  const oneByOne = splitFieldsIntoPages(fields, 'one_by_one');
  assert.equal(oneByOne.length, 3);
  assert.deepEqual(
    oneByOne.map((p) => p.fields[0].id),
    ['q1', 'q2', 'q3']
  );
});

test('gradeFormSubmission scores quiz answers and matches Yandex-style score segments', () => {
  const fields: FormField[] = [
    {
      id: 'q1',
      label: 'Ibu kota Indonesia?',
      type: 'radio',
      required: true,
      options: ['Jakarta', 'Bandung'],
      points: 40,
      correctAnswer: 'Jakarta',
      answerFeedback: 'Benar, Jakarta.',
    },
    {
      id: 'q2',
      label: 'Pilih angka genap',
      type: 'checkbox',
      required: true,
      options: ['2', '3', '4'],
      points: 60,
      correctAnswer: '2, 4',
    },
  ];
  const form: FormDataModel = {
    description: '',
    submitLabel: 'Kirim',
    fields,
    responses: [],
    settings: {
      quizMode: true,
      quizSegments: [
        { id: 's1', minPoints: 0, maxPoints: 50, name: 'Pemula', description: 'Belajar lagi' },
        { id: 's2', minPoints: 51, maxPoints: 100, name: 'Mahir', description: 'Sangat baik!' },
      ],
    },
  };
  const settings = normalizeFormSettings(form);

  const full = gradeFormSubmission(fields, { q1: 'Jakarta', q2: '4, 2' }, settings);
  assert.equal(full.score, 100);
  assert.equal(full.maxScore, 100);
  assert.equal(full.percentage, 100);
  assert.equal(full.segment?.name, 'Mahir');

  const partial = gradeFormSubmission(fields, { q1: 'Jakarta', q2: '2' }, settings);
  assert.equal(partial.score, 40);
  assert.equal(partial.segment?.name, 'Pemula');
});

test('evaluateFormAcceptanceGate enforces one-time Personal Links, schedules, and max responses', () => {
  const keys = generatePersonalLinkKeys(2, []);
  keys[1].usedAt = '2026-04-12T10:00:00.000Z';

  const form: FormDataModel = {
    description: '',
    submitLabel: 'Kirim',
    fields: [],
    responses: [],
    settings: {
      acceptResponses: true,
      personalKeysEnabled: true,
      personalKeys: keys,
    },
  };

  // Private form + valid unused key -> allowed!
  const okPrivate = evaluateFormAcceptanceGate(form, {
    personalKey: keys[0].key,
    isPubliclyPublished: false,
  });
  assert.equal(okPrivate.allowed, true);

  // Already used personal key -> rejected!
  const used = evaluateFormAcceptanceGate(form, {
    personalKey: keys[1].key,
    isPubliclyPublished: false,
  });
  assert.equal(used.allowed, false);
  if (!used.allowed) assert.equal(used.reasonCode, 'personal_key_used');

  // Private form without key -> rejected!
  const noKey = evaluateFormAcceptanceGate(form, { isPubliclyPublished: false });
  assert.equal(noKey.allowed, false);
  if (!noKey.allowed) assert.equal(noKey.reasonCode, 'personal_key_required');
});

test('sanitizeEmbeddedFormAttachments validates anonymous file uploads & sanitizeFormDataForPublic strips secrets', () => {
  const fields: FormField[] = [
    { id: 'f1', label: 'CV PDF', type: 'file', required: true, maxFileSizeMb: 5 },
    { id: 'q1', label: 'Kuis', type: 'radio', required: true, options: ['A', 'B'], correctAnswer: 'A', points: 10 },
  ];

  const validAtt = sanitizeEmbeddedFormAttachments(
    {
      f1: {
        fileName: 'cv-anonim.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1200,
        dataUrl: 'data:application/pdf;base64,JVBERi0xLjQ=',
      },
    },
    fields
  );
  assert.equal(validAtt.ok, true);
  if (validAtt.ok) {
    assert.equal(validAtt.attachments?.f1.fileName, 'cv-anonim.pdf');
  }

  const maliciousAtt = sanitizeEmbeddedFormAttachments(
    {
      f1: {
        fileName: 'payload.php.png',
        mimeType: 'image/png',
        sizeBytes: 512,
        dataUrl: 'data:image/png;base64,AAAA',
      },
    },
    fields
  );
  assert.equal(maliciousAtt.ok, false);

  const keys = generatePersonalLinkKeys(1, []);
  const pub = sanitizeFormDataForPublic({
    description: 'Halo',
    submitLabel: 'Kirim',
    fields,
    responses: [
      {
        id: 'r1',
        submittedAt: '2026-04-12T00:00:00Z',
        respondent: 'rahasia@vz.gay',
        values: { q1: 'A' },
        editToken: 'edt_secret',
      },
    ],
    settings: {
      personalKeysEnabled: true,
      personalKeys: keys,
      showResultSummaryToRespondents: true,
    },
  });

  assert.equal(pub.fields[1].correctAnswer, undefined, 'Quiz answer key must be stripped from public payload');
  assert.equal(pub.settings?.personalKeys?.length, 0, 'Unused personal keys must be stripped');
  assert.equal(pub.responses[0].respondent, 'Anonim', 'Respondent PII must be anonymized in public summary');
  assert.equal(pub.responses[0].editToken, undefined, 'Edit token must be stripped from public summary');

  const keys2 = generatePersonalLinkKeys(2, []);
  const pubWithKey = sanitizeFormDataForPublic(
    {
      description: 'Halo',
      submitLabel: 'Kirim',
      fields,
      responses: [],
      settings: { personalKeysEnabled: true, personalKeys: keys2 },
    },
    keys2[0].key
  );
  assert.equal(pubWithKey.settings?.personalKeys?.length, 1, 'Only matched personal key should remain');
  assert.equal(pubWithKey.settings?.personalKeys?.[0].key, keys2[0].key);
});

test('DB-synced preferences normalization & response analytics summary', () => {
  const prefs = normalizeFormPreferences({
    preferences: {
      defaultCollectEmail: true,
      defaultQuestionRequired: false,
      defaultQuizPoints: 25,
      defaultVisualizationMode: 'one_by_one',
    },
  });
  assert.equal(prefs.defaultCollectEmail, true);
  assert.equal(prefs.defaultQuestionRequired, false);
  assert.equal(prefs.defaultQuizPoints, 25);
  assert.equal(prefs.defaultVisualizationMode, 'one_by_one');

  const analytics = computeFormResponseAnalytics(
    [{ id: 'r1', label: 'Rating', type: 'rating', required: true, scaleMin: 1, scaleMax: 5 }],
    [
      { id: '1', submittedAt: '', respondent: 'A', values: { r1: '4' } },
      { id: '2', submittedAt: '', respondent: 'B', values: { r1: '5' } },
    ]
  );
  assert.equal(analytics[0].averageNumeric, 4.5);

  assert.equal(normalizeFormTheme({ theme: { accentColor: '#2563eb', headerTitleAlign: 'left' } }).headerTitleAlign, 'left');
  assert.equal(normalizeFormTheme({ theme: { accentColor: '#2563eb', headerTitleAlign: 'center' } }).headerTitleAlign, 'center');
  assert.equal(normalizeFormTheme({ theme: { accentColor: '#2563eb', headerTitleAlign: 'right' } }).headerTitleAlign, 'right');
});

test('applyUserFormPreferencesToNewForm applies future-form defaults cleanly including chat_bubble', () => {
  const base: FormDataModel = {
    description: '',
    submitLabel: 'Kirim Respons',
    fields: [],
    responses: [],
  };
  const created = applyUserFormPreferencesToNewForm(base, {
    defaultCollectEmail: true,
    defaultQuestionRequired: false,
    defaultQuizPoints: 20,
    defaultShowQuestionDescription: true,
    defaultVisualizationMode: 'chat_bubble',
    defaultChatTypingDelayMode: 'custom',
    defaultChatTypingDelayMs: 1800,
  });

  const normSettings = normalizeFormSettings(created);
  const normPrefs = normalizeFormPreferences(created);
  assert.equal(normSettings.collectEmail, true);
  assert.equal(normSettings.visualizationMode, 'chat_bubble');
  assert.equal(normSettings.chatTypingDelayMode, 'custom');
  assert.equal(normSettings.chatTypingDelayMs, 1800);
  assert.equal(normPrefs.defaultQuestionRequired, false);
  assert.equal(normPrefs.defaultQuizPoints, 20);
  assert.equal(normPrefs.defaultShowQuestionDescription, true);
});

test('chat_bubble typing delay scaling, dedicated Skip button, strict preset/custom Regex validation, and answer formatting', () => {
  const shortQ: FormField = { id: 'q1', label: 'Nama?', type: 'text', required: true };
  const longQ: FormField = {
    id: 'q2',
    label: 'Ceritakan pengalaman lengkap Anda selama mengikuti kegiatan pelatihan Gender 1 tahun ini beserta saran perbaikan untuk sesi berikutnya.',
    type: 'textarea',
    required: false,
  };

  const autoShort = computeChatBubbleTypingDelayMs(shortQ, {
    chatTypingDelayMode: 'auto',
    chatTypingDelayMs: 1200,
  });
  const autoLong = computeChatBubbleTypingDelayMs(longQ, {
    chatTypingDelayMode: 'auto',
    chatTypingDelayMs: 1200,
  });
  assert.ok(autoLong > autoShort, 'Auto typing delay should increase for longer questions');
  assert.equal(
    computeChatBubbleTypingDelayMs(shortQ, { chatTypingDelayMode: 'short', chatTypingDelayMs: 1200 }),
    800
  );
  assert.equal(
    computeChatBubbleTypingDelayMs(shortQ, { chatTypingDelayMode: 'normal', chatTypingDelayMs: 1200 }),
    1500
  );
  assert.equal(
    computeChatBubbleTypingDelayMs(shortQ, { chatTypingDelayMode: 'custom', chatTypingDelayMs: 2400 }),
    2400
  );

  // Empty typed reply without clicking Skip is rejected; explicit { skip: true } skips optional cleanly
  const emptyOpt = validateChatBubbleStepAnswer(longQ, '', undefined, 'id');
  assert.equal(emptyOpt.ok, false, 'Empty typed reply must prompt user to type or press Lewati');

  const skippedOpt = validateChatBubbleStepAnswer(longQ, '', undefined, 'id', { skip: true });
  assert.equal(skippedOpt.ok, true);
  if (skippedOpt.ok) {
    assert.equal(skippedOpt.value, '');
    assert.equal(skippedOpt.skipped, true);
  }

  // Required question CANNOT be skipped via { skip: true }
  const skippedReq = validateChatBubbleStepAnswer(shortQ, '', undefined, 'id', { skip: true });
  assert.equal(skippedReq.ok, false);

  // REGRESSION: Custom Regex on optional field (exact bug report: Nama + ^[A-Za-z]+(?: [A-Za-z]+)*$)
  const customRegexNama: FormField = {
    id: 'q_nama',
    label: 'Nama',
    type: 'text',
    required: false,
    regexPattern: '^[A-Za-z]+(?: [A-Za-z]+)*$',
    regexPreset: 'custom',
    regexErrorMessage: 'Masukkan dengan benar',
  };
  const digitsRejected = validateChatBubbleStepAnswer(customRegexNama, '12345678', undefined, 'id');
  assert.equal(digitsRejected.ok, false, 'Digits must fail alpha custom regex in chat_bubble mode');
  if (!digitsRejected.ok) {
    assert.equal(digitsRejected.error, 'Masukkan dengan benar');
  }

  const dashRejected = validateChatBubbleStepAnswer(customRegexNama, '-', undefined, 'id');
  assert.equal(dashRejected.ok, false, '"-" must NOT bypass custom regex anymore');
  if (!dashRejected.ok) {
    assert.equal(dashRejected.error, 'Masukkan dengan benar');
  }

  const dotRejected = validateChatBubbleStepAnswer(customRegexNama, '.', undefined, 'id');
  assert.equal(dotRejected.ok, false, '"." must NOT bypass custom regex anymore');

  const validNama = validateChatBubbleStepAnswer(customRegexNama, 'Nabhan Rafli Pratama', undefined, 'id');
  assert.equal(validNama.ok, true);
  if (validNama.ok) assert.equal(validNama.value, 'Nabhan Rafli Pratama');

  const skipNama = validateChatBubbleStepAnswer(customRegexNama, '', undefined, 'id', { skip: true });
  assert.equal(skipNama.ok, true);
  if (skipNama.ok) {
    assert.equal(skipNama.value, '');
    assert.equal(skipNama.skipped, true);
  }

  // Preset regex enforcement in chat_bubble mode
  const presetNumeric: FormField = {
    id: 'q_num',
    label: 'Kode Angka',
    type: 'text',
    required: false,
    regexPreset: 'numeric',
  };
  assert.equal(validateChatBubbleStepAnswer(presetNumeric, 'abc', undefined, 'id').ok, false);
  assert.equal(validateChatBubbleStepAnswer(presetNumeric, '12345', undefined, 'id').ok, true);

  const presetPhone: FormField = {
    id: 'q_phone',
    label: 'Nomor HP',
    type: 'text',
    required: false,
    regexPreset: 'phone_id',
  };
  assert.equal(validateChatBubbleStepAnswer(presetPhone, '123', undefined, 'id').ok, false);
  assert.equal(validateChatBubbleStepAnswer(presetPhone, '081234567890', undefined, 'id').ok, true);

  // Optional email rejects "-" and invalid email, allows explicit { skip: true }
  const optEmail: FormField = { id: 'q3', label: 'Email Opsional', type: 'email', required: false };
  assert.equal(validateChatBubbleStepAnswer(optEmail, '-', undefined, 'id').ok, false);
  assert.equal(validateChatBubbleStepAnswer(optEmail, 'invalid-email', undefined, 'id').ok, false);
  assert.equal(validateChatBubbleStepAnswer(optEmail, '', undefined, 'id', { skip: true }).ok, true);
  assert.equal(validateChatBubbleStepAnswer(optEmail, 'user@vz.gay', undefined, 'id').ok, true);

  // Shared validateFormResponseFields parity: allows empty skipped optional, rejects "-" and "12345678"
  assert.equal(validateFormResponseFields([customRegexNama], { q_nama: '' }).ok, true);
  const submitBadDigits = validateFormResponseFields([customRegexNama], { q_nama: '12345678' });
  assert.equal(submitBadDigits.ok, false);
  if (!submitBadDigits.ok) assert.equal(submitBadDigits.error, 'Masukkan dengan benar');
  const submitBadDash = validateFormResponseFields([customRegexNama], { q_nama: '-' });
  assert.equal(submitBadDash.ok, false);

  const starField: FormField = { id: 'q4', label: 'Rating', type: 'rating', required: true, scaleMax: 5 };
  assert.equal(formatChatBubbleAnswerDisplay(starField, '4', undefined, 'id'), '★★★★ (4/5)');
  assert.equal(formatChatBubbleAnswerDisplay(longQ, '', undefined, 'id'), 'Dilewati');
  assert.equal(formatChatBubbleAnswerDisplay(longQ, '', undefined, 'en'), 'Skipped');
});

