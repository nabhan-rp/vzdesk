import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_REASONING_MODELS,
  AI_THINK_CACHE_TTL_SECONDS,
  applyAiOutputToDocument,
  buildAiReasoningSystemInstruction,
  buildAiThinkCacheKey,
  buildWorkspaceAiContextBundle,
  DEFAULT_AI_REASONING_MODEL,
  extractReasoningTrace,
  extractWorkersAiResponseText,
  getSmartApplyActionMeta,
  isAuthorizedAiModelId,
  normalizeAiReasoningMode,
  resolveAuthorizedAiModel,
  resolveGeminiThinkingLevelForMode,
} from './aiReasoningEngine';
import { ALL_DESK_DOC_TYPES, type DeskDocType, type DeskDocument } from '../types/desk';

function makeDoc(type: DeskDocType, overrides: Partial<DeskDocument> = {}): DeskDocument {
  return {
    id: `doc_${type}_1`,
    type,
    title: `Dokumen Uji ${type}`,
    folder: 'Riset 2026',
    tags: ['riset', type],
    starred: false,
    version: 1,
    ownerName: 'Nabhan',
    ownerEmail: 'nabhan@vz.gay',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-08T00:00:00.000Z',
    sharing: {
      visibility: 'private',
      allowedEmails: [],
      allowedGroupIds: [],
      unlistedToken: 'tok_test123',
      unlistedCanEdit: false,
    },
    ...overrides,
  };
}

test('model allowlist contains default Workers AI Llama 3.1 8B Fast, CoT models, and Gemini/Gemma Lite without flagship models', () => {
  assert.equal(DEFAULT_AI_REASONING_MODEL, '@cf/meta/llama-3.1-8b-instruct-fast');
  assert.equal(resolveAuthorizedAiModel().id, DEFAULT_AI_REASONING_MODEL);
  assert.equal(resolveAuthorizedAiModel('gemini-4-neon').id, DEFAULT_AI_REASONING_MODEL);
  assert.equal(resolveAuthorizedAiModel('gemini-1.5-pro').id, DEFAULT_AI_REASONING_MODEL);
  assert.equal(isAuthorizedAiModelId('@cf/deepseek-ai/deepseek-r1-distill-qwen-32b'), true);
  assert.equal(isAuthorizedAiModelId('@cf/qwen/qwq-32b'), true);
  assert.equal(isAuthorizedAiModelId('@cf/meta/llama-3.3-70b-instruct-fp8-fast'), true);
  assert.equal(isAuthorizedAiModelId('gemini-3.1-flash-lite'), true);
  assert.equal(isAuthorizedAiModelId('gemini-4-hydrogen'), true);
  assert.equal(isAuthorizedAiModelId('gemma-3-12b-it'), true);
  assert.equal(isAuthorizedAiModelId('gpt-5-expensive'), false);
  assert.equal(AI_REASONING_MODELS.length, 13);
});

test('Gemini thinkingLevel mapping respects per-model SDK constraints', () => {
  const hydrogen = resolveAuthorizedAiModel('gemini-4-hydrogen');
  const flashLite = resolveAuthorizedAiModel('gemini-3.1-flash-lite');
  const gemmaServer = resolveAuthorizedAiModel('gemma-3-12b-it');

  // gemini-4-hydrogen must NEVER use MINIMAL
  assert.equal(resolveGeminiThinkingLevelForMode(hydrogen, 'fast'), 'LOW');
  assert.equal(resolveGeminiThinkingLevelForMode(hydrogen, 'deep'), 'HIGH');
  // gemini-3.1-flash-lite supports MINIMAL..HIGH
  assert.equal(resolveGeminiThinkingLevelForMode(flashLite, 'fast'), 'MINIMAL');
  assert.equal(resolveGeminiThinkingLevelForMode(flashLite, 'audit'), 'MEDIUM');
  // gemma-3-12b-it does not support thinkingConfig
  assert.equal(resolveGeminiThinkingLevelForMode(gemmaServer, 'deep'), null);
});

test('cache key generation is deterministic, normalized, and uses 10-minute TTL', () => {
  assert.equal(AI_THINK_CACHE_TTL_SECONDS, 600);
  const k1 = buildAiThinkCacheKey({
    modelId: DEFAULT_AI_REASONING_MODEL,
    reasoningMode: 'deep',
    scope: 'workspace',
    lang: 'id',
    docType: 'docs',
    prompt: '  Rangkum   laporan   keuangan  ',
    context: 'Pendapatan Q4 naik 18%',
  });
  const k2 = buildAiThinkCacheKey({
    modelId: DEFAULT_AI_REASONING_MODEL,
    reasoningMode: 'deep',
    scope: 'workspace',
    lang: 'id',
    docType: 'docs',
    prompt: 'rangkum laporan keuangan',
    context: 'Pendapatan Q4 naik 18%',
  });
  const k3 = buildAiThinkCacheKey({
    modelId: '@cf/qwen/qwq-32b',
    reasoningMode: 'deep',
    scope: 'workspace',
    lang: 'id',
    docType: 'docs',
    prompt: 'rangkum laporan keuangan',
    context: 'Pendapatan Q4 naik 18%',
  });

  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
  assert.ok(k1.startsWith('ai_think:v2:'));
});

test('extractReasoningTrace separates <think> blocks cleanly from DeepSeek R1 / QwQ output', () => {
  const raw = `<think>Langkah 1: Cek nilai X dan Y.\nLangkah 2: Hitung rasio 20/4 = 5.</think>\n\n**Hasil Audit:** Rasio pertumbuhan adalah **5x**.`;
  const parsed = extractReasoningTrace(raw);
  assert.equal(parsed.reasoningTrace, 'Langkah 1: Cek nilai X dan Y.\nLangkah 2: Hitung rasio 20/4 = 5.');
  assert.equal(parsed.answer, '**Hasil Audit:** Rasio pertumbuhan adalah **5x**.');
});

test('extractWorkersAiResponseText handles standard, REST envelope, and OpenAI choices payloads', () => {
  assert.equal(extractWorkersAiResponseText({ response: 'Halo VZ Desk' }).rawText, 'Halo VZ Desk');
  assert.equal(
    extractWorkersAiResponseText({ result: { response: 'Dari REST' } }).rawText,
    'Dari REST'
  );
  const openaiShape = extractWorkersAiResponseText({
    choices: [
      {
        message: {
          content: 'Jawaban akhir',
          reasoning_content: 'Analisis internal',
        },
      },
    ],
  });
  assert.equal(openaiShape.rawText, 'Jawaban akhir');
  assert.equal(openaiShape.separateReasoning, 'Analisis internal');
});

test('buildWorkspaceAiContextBundle ranks relevant documents across 17 apps, VZ Cite, and view.vz.gay', () => {
  const docs: DeskDocument[] = [
    makeDoc('docs', {
      id: 'd_report',
      title: 'Laporan Fiskal 2026',
      docContent: 'Total pendapatan Q4 adalah Rp 450 juta sesuai sumber BPS.',
      docSettings: {
        citations: {
          style: 'apa7',
          autoAppendBibliography: true,
          items: [
            {
              id: 'c1',
              bibtexKey: 'bps2026',
              kind: 'journal',
              authors: ['BPS Indonesia'],
              year: '2026',
              title: 'Statistik Ekonomi Digital',
              venue: 'Publikasi BPS',
            },
          ],
        },
      },
      sharing: {
        visibility: 'published',
        allowedEmails: [],
        allowedGroupIds: [],
        unlistedToken: 'tok1',
        unlistedCanEdit: false,
        publish: {
          slug: 'laporan-fiskal-2026',
          seoTitle: 'Laporan Fiskal 2026',
          seoDescription: 'Ringkasan fiskal',
          category: 'Ekonomi',
          canonicalHost: 'view.vz.gay',
          aliasHost: 'pub.vz.gay',
          publishedAt: '2026-12-01T00:00:00.000Z',
          viewCount: 120,
        },
      },
    }),
    makeDoc('sheets', {
      id: 'd_sheet',
      title: 'Anggaran Fiskal Q4',
      sheetData: {
        columns: 3,
        rows: 4,
        cells: { A1: 'Pos', B1: 'Nilai', A2: 'Pendapatan', B2: '450000000' },
      },
    }),
    makeDoc('diary', {
      id: 'd_diary',
      title: 'Catatan Liburan',
      diaryData: {
        notebookName: 'Pribadi',
        entries: [
          { id: 'e1', date: '2026-12-02', title: 'Pantai', mood: 'calm', tags: [], body: 'Cuaca cerah.' },
        ],
      },
    }),
  ];

  const bundle = buildWorkspaceAiContextBundle({
    query: 'bandingkan angka fiskal Q4 dan sitasi BPS',
    documents: docs,
    activeDoc: null,
    scope: 'workspace',
  });

  assert.equal(bundle.totalScannedDocs, 3);
  assert.equal(bundle.totalCitationsIndexed, 1);
  assert.equal(bundle.totalPublishedIndexed, 1);
  assert.equal(bundle.matchedDocs[0].id, 'd_report');
  assert.ok(bundle.serializedContext.includes('Laporan Fiskal 2026'));
  assert.ok(bundle.serializedContext.includes('BPS Indonesia'));
});

test('applyAiOutputToDocument supports Smart Apply cleanly across ALL 17 VZ Desk app types', () => {
  const sampleOutputs: Partial<Record<DeskDocType, string>> = {
    sheets: '| Komponen | Anggaran |\n| --- | --- |\n| Infrastruktur | 1200000 |\n| Riset | 850000 |',
    forms: '1. Bagaimana kepuasan Anda? (pilihan: Puas, Cukup, Kurang)\n2. Saran perbaikan layanan',
    flowcharts: '1. Terima Berkas\n2. Validasi Skema?\n3. Simpan ke Shard D1',
    math: 'Hitung luas lingkaran dengan $$A = \\pi r^2$$ dan keliling $C = 2\\pi r$.',
  };

  for (const docType of ALL_DESK_DOC_TYPES) {
    const doc = makeDoc(docType);
    const metaId = getSmartApplyActionMeta(docType, 'id');
    const metaEn = getSmartApplyActionMeta(docType, 'en');
    assert.ok(metaId.label.length > 4);
    assert.ok(metaEn.label.length > 4);

    const output = sampleOutputs[docType] || '## Ringkasan Penalaran\n- Poin pertama yang terstruktur\n- Poin kedua siap pakai';
    const applied = applyAiOutputToDocument(doc, output, {
      actorName: 'Nabhan',
      actorEmail: 'nabhan@vz.gay',
      nowIso: '2026-12-08T05:00:00.000Z',
    });

    assert.ok(applied, `Expected Smart Apply patch for ${docType}`);
    assert.ok(Object.keys(applied.patch).length > 0, `Expected non-empty patch for ${docType}`);

    if (docType === 'sheets') {
      assert.equal(applied.patch.sheetData?.cells['A1'], 'Komponen');
      assert.equal(applied.patch.sheetData?.cells['B2'], '1200000');
    } else if (docType === 'forms') {
      assert.equal(applied.patch.formData?.fields.length, 2);
      assert.equal(applied.patch.formData?.fields[0].type, 'radio');
      assert.deepEqual(applied.patch.formData?.fields[0].options, ['Puas', 'Cukup', 'Kurang']);
    } else if (docType === 'flowcharts') {
      assert.equal(applied.patch.flowchartData?.nodes.length, 3);
      assert.equal(applied.patch.flowchartData?.edges.length, 2);
      assert.equal(applied.patch.flowchartData?.nodes[1].kind, 'decision');
    } else if (docType === 'math') {
      assert.equal(applied.patch.mathData?.blocks.length, 2);
      assert.equal(applied.patch.mathData?.blocks[0].latex, 'A = \\pi r^2');
    }
  }
});

test('mode normalization and system prompt construction work cleanly', () => {
  assert.equal(normalizeAiReasoningMode('AUDIT'), 'audit');
  assert.equal(normalizeAiReasoningMode('unknown'), 'fast');
  const sys = buildAiReasoningSystemInstruction('audit', 'id', 'workspace', 'sheets');
  assert.ok(sys.includes('VZ Desk Penalaran AI'));
  assert.ok(sys.includes('Markdown table'));
});
