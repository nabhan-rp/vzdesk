import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_MEMORY_MAX_MESSAGES,
  AI_MEMORY_RECENT_VERBATIM,
  AI_REASONING_MODELS,
  AI_THINK_CACHE_TTL_SECONDS,
  applyAiOutputToDocument,
  buildAiReasoningSystemInstruction,
  buildAiThinkCacheKey,
  buildArisuOptimizedMemoryContext,
  buildWorkersAiRunPayload,
  buildWorkspaceAiContextBundle,
  computeFloatingQuotePosition,
  DEFAULT_AI_REASONING_MODEL,
  DEPRECATED_AI_MODEL_MIGRATIONS,
  deriveAiThreadTitle,
  extractReasoningTrace,
  extractSelectedQuoteExcerpt,
  extractWorkersAiResponseText,
  filterLinkableWorkspaceDocuments,
  getSmartApplyActionMeta,
  isAiExcludedDocument,
  isAuthorizedAiModelId,
  normalizeAiReasoningMode,
  resolveAuthorizedAiModel,
  resolveGeminiThinkingLevelForMode,
  resolveWorkersAiReasoningEffort,
  serializeDocumentForAi,
  type AiChatMessage,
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

test('model allowlist contains active 2026 Workers AI models (Llama 3.1/3.3, Llama 4 Scout, Gemma 4, DeepSeek V4.1, Qwen 3.8, GPT-OSS 20B/120B, GLM 5.3) and migrates deprecated IDs', () => {
  assert.equal(DEFAULT_AI_REASONING_MODEL, '@cf/meta/llama-3.1-8b-instruct-fast');
  assert.equal(resolveAuthorizedAiModel().id, DEFAULT_AI_REASONING_MODEL);
  assert.equal(resolveAuthorizedAiModel('gemini-4-neon').id, DEFAULT_AI_REASONING_MODEL);
  assert.equal(resolveAuthorizedAiModel('gemini-1.5-pro').id, DEFAULT_AI_REASONING_MODEL);

  // Active 2026 Workers AI & Gemini/Gemma server models
  const activeIds = [
    '@cf/meta/llama-3.1-8b-instruct-fast',
    '@cf/ibm-granite/granite-4.0-h-micro',
    '@cf/meta/llama-4-scout-17b-16e-instruct',
    '@cf/google/gemma-4-26b-a4b-it',
    '@cf/mistralai/mistral-small-3.1-24b-instruct',
    '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    '@cf/openai/gpt-oss-20b',
    '@cf/deepseek-ai/deepseek-v4.1-flash-1017',
    '@cf/qwen/qwen3.8-27b',
    '@cf/openai/gpt-oss-120b',
    '@cf/zai-org/glm-5.3',
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash-lite',
    'gemini-4-hydrogen',
    'gemma-3-12b-it',
  ];
  assert.equal(AI_REASONING_MODELS.length, 15);
  for (const id of activeIds) {
    assert.equal(isAuthorizedAiModelId(id), true, `Expected ${id} to be authorized`);
  }

  // Deprecated Cloudflare Workers AI models must NOT remain in active allowlist
  const deprecatedIds = [
    '@cf/deepseek-ai/deepseek-r1-distill-qwen-32b',
    '@cf/qwen/qwq-32b',
    '@cf/meta/llama-3.2-3b-instruct',
    '@cf/google/gemma-7b-it-lora',
    '@cf/google/gemma-3-12b-it',
    '@cf/mistral/mistral-7b-instruct-v0.2',
    '@cf/qwen/qwen1.5-7b-chat-awq',
  ];
  for (const depId of deprecatedIds) {
    assert.equal(isAuthorizedAiModelId(depId), false, `Expected deprecated ${depId} to be excluded`);
  }
  assert.equal(isAuthorizedAiModelId('gpt-5-expensive'), false);

  // Transparent migration for every deprecated model ID to an active successor
  assert.equal(
    resolveAuthorizedAiModel('@cf/deepseek-ai/deepseek-r1-distill-qwen-32b').id,
    '@cf/deepseek-ai/deepseek-v4.1-flash-1017'
  );
  assert.equal(resolveAuthorizedAiModel('@cf/qwen/qwq-32b').id, '@cf/qwen/qwen3.8-27b');
  assert.equal(resolveAuthorizedAiModel('@cf/google/gemma-3-12b-it').id, '@cf/google/gemma-4-26b-a4b-it');
  assert.equal(resolveAuthorizedAiModel('@cf/meta/llama-3.2-3b-instruct').id, '@cf/ibm-granite/granite-4.0-h-micro');
  for (const [legacyId, targetId] of Object.entries(DEPRECATED_AI_MODEL_MIGRATIONS)) {
    assert.equal(isAuthorizedAiModelId(targetId), true, `Migration target ${targetId} for ${legacyId} must be active`);
    assert.equal(resolveAuthorizedAiModel(legacyId).id, targetId);
  }
});

test('buildWorkersAiRunPayload supports Chat Completions, reasoning_effort, and OpenAI Responses API for GPT-OSS 20B/120B', () => {
  const llamaFast = resolveAuthorizedAiModel('@cf/meta/llama-3.1-8b-instruct-fast');
  const deepseekV41 = resolveAuthorizedAiModel('@cf/deepseek-ai/deepseek-v4.1-flash-1017');
  const gptOss20b = resolveAuthorizedAiModel('@cf/openai/gpt-oss-20b');
  const gptOss120b = resolveAuthorizedAiModel('@cf/openai/gpt-oss-120b');

  assert.equal(resolveWorkersAiReasoningEffort('fast'), 'low');
  assert.equal(resolveWorkersAiReasoningEffort('editorial'), 'low');
  assert.equal(resolveWorkersAiReasoningEffort('audit'), 'medium');
  assert.equal(resolveWorkersAiReasoningEffort('deep'), 'high');

  const chatPayload = buildWorkersAiRunPayload({
    model: llamaFast,
    reasoningMode: 'fast',
    systemInstruction: 'Sistem VZ Desk',
    historyMessages: [{ role: 'user', content: 'Halo' }],
    userPrompt: 'Ringkas dokumen ini',
  });
  assert.ok(Array.isArray(chatPayload.messages));
  assert.equal(chatPayload.max_tokens, 900);
  assert.equal(chatPayload.reasoning_effort, undefined);
  assert.equal(chatPayload.input, undefined);

  const deepseekPayload = buildWorkersAiRunPayload({
    model: deepseekV41,
    reasoningMode: 'deep',
    systemInstruction: 'Sistem VZ Desk',
    historyMessages: [],
    userPrompt: 'Audit laporan Q4',
  });
  assert.ok(Array.isArray(deepseekPayload.messages));
  assert.equal(deepseekPayload.max_tokens, 2200);
  assert.equal(deepseekPayload.reasoning_effort, 'high');

  const responses20b = buildWorkersAiRunPayload({
    model: gptOss20b,
    reasoningMode: 'audit',
    systemInstruction: 'Sistem VZ Desk',
    historyMessages: [
      { role: 'user', content: 'Data awal Q3' },
      { role: 'assistant', content: 'Pendapatan Q3 100 juta' },
    ],
    userPrompt: 'Bandingkan dengan Q4',
  });
  assert.equal(responses20b.instructions, 'Sistem VZ Desk');
  assert.ok(Array.isArray(responses20b.input));
  const inputTurns = responses20b.input as Array<{ role: string; content: string }>;
  assert.equal(inputTurns.length, 3);
  assert.equal(inputTurns[0].content, 'Data awal Q3');
  assert.equal(inputTurns[2].content, 'Bandingkan dengan Q4');
  assert.deepEqual(responses20b.reasoning, { effort: 'medium' });
  assert.equal(responses20b.max_output_tokens, 1500);
  assert.equal(responses20b.messages, undefined);

  const responses120b = buildWorkersAiRunPayload({
    model: gptOss120b,
    reasoningMode: 'deep',
    systemInstruction: 'Sistem VZ Desk',
    historyMessages: [],
    userPrompt: 'Analisis strategis',
  });
  assert.deepEqual(responses120b.reasoning, { effort: 'high' });
  assert.equal(responses120b.max_output_tokens, 2200);
});

test('Gemini thinkingLevel mapping respects per-model SDK constraints', () => {
  const hydrogen = resolveAuthorizedAiModel('gemini-4-hydrogen');
  const flashLite = resolveAuthorizedAiModel('gemini-3.1-flash-lite');
  const gemmaServer = resolveAuthorizedAiModel('gemma-3-12b-it');

  assert.equal(resolveGeminiThinkingLevelForMode(hydrogen, 'fast'), 'LOW');
  assert.equal(resolveGeminiThinkingLevelForMode(hydrogen, 'deep'), 'HIGH');
  assert.equal(resolveGeminiThinkingLevelForMode(flashLite, 'fast'), 'MINIMAL');
  assert.equal(resolveGeminiThinkingLevelForMode(flashLite, 'audit'), 'MEDIUM');
  assert.equal(resolveGeminiThinkingLevelForMode(gemmaServer, 'deep'), null);
});

test('cache key generation is deterministic, history-aware, and uses 10-minute TTL', () => {
  assert.equal(AI_THINK_CACHE_TTL_SECONDS, 600);
  const k1 = buildAiThinkCacheKey({
    modelId: DEFAULT_AI_REASONING_MODEL,
    reasoningMode: 'deep',
    scope: 'workspace',
    lang: 'id',
    docType: 'docs',
    prompt: '  Rangkum   laporan   keuangan  ',
    context: 'Pendapatan Q4 naik 18%',
    historyFingerprint: 'turn1',
  });
  const k2 = buildAiThinkCacheKey({
    modelId: DEFAULT_AI_REASONING_MODEL,
    reasoningMode: 'deep',
    scope: 'workspace',
    lang: 'id',
    docType: 'docs',
    prompt: 'rangkum laporan keuangan',
    context: 'Pendapatan Q4 naik 18%',
    historyFingerprint: 'turn1',
  });
  const k3 = buildAiThinkCacheKey({
    modelId: DEFAULT_AI_REASONING_MODEL,
    reasoningMode: 'deep',
    scope: 'workspace',
    lang: 'id',
    docType: 'docs',
    prompt: 'rangkum laporan keuangan',
    context: 'Pendapatan Q4 naik 18%',
    historyFingerprint: 'turn2-different-history',
  });

  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
  assert.ok(k1.startsWith('ai_think:v3:'));
});

test('extractReasoningTrace separates <think> blocks cleanly from DeepSeek / Qwen output', () => {
  const raw = `<think>Langkah 1: Cek nilai X dan Y.\nLangkah 2: Hitung rasio 20/4 = 5.</think>\n\n**Hasil Audit:** Rasio pertumbuhan adalah **5x**.`;
  const parsed = extractReasoningTrace(raw);
  assert.equal(parsed.reasoningTrace, 'Langkah 1: Cek nilai X dan Y.\nLangkah 2: Hitung rasio 20/4 = 5.');
  assert.equal(parsed.answer, '**Hasil Audit:** Rasio pertumbuhan adalah **5x**.');
});

test('extractWorkersAiResponseText handles standard, REST envelope, OpenAI choices, and OpenAI Responses API output payloads', () => {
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

  const responsesShape = extractWorkersAiResponseText({
    output: [
      {
        type: 'reasoning',
        content: [{ type: 'reasoning_text', text: 'Langkah verifikasi GPT-OSS' }],
      },
      {
        type: 'message',
        role: 'assistant',
        content: [{ type: 'output_text', text: 'Hasil akhir GPT-OSS 120B' }],
      },
    ],
  });
  assert.equal(responsesShape.rawText, 'Hasil akhir GPT-OSS 120B');
  assert.equal(responsesShape.separateReasoning, 'Langkah verifikasi GPT-OSS');

  assert.equal(
    extractWorkersAiResponseText({ output_text: 'Ringkasan langsung' }).rawText,
    'Ringkasan langsung'
  );
});

test('AES-256 Komunikasi & Tim docs (chat, groups, contacts) and commEncrypted docs are NEVER read, indexed, or linkable by AI', () => {
  const secretChat = makeDoc('chat', {
    id: 'd_chat_secret',
    title: 'Obrolan Rahasia Direksi',
    commEncrypted: true,
    chatData: {
      channels: [
        {
          id: 'c1',
          name: 'rahasia',
          topic: 'Kode Rahasia',
          messages: [
            {
              id: 'm1',
              senderName: 'Admin',
              senderEmail: 'admin@vz.gay',
              text: 'TOKEN_RAHASIA_998877',
              sentAt: '2026-12-08T01:00:00.000Z',
            },
          ],
        },
      ],
    },
  });
  const secretGroups = makeDoc('groups', {
    id: 'd_groups_secret',
    title: 'Grup Keamanan Inti',
    groupsData: {
      groups: [
        {
          id: 'g1',
          name: 'Tim Inti',
          handle: 'inti',
          description: 'Rahasia grup',
          defaultRole: 'viewer',
          rules: 'PASSWORD_GRUP_123',
          members: [],
        },
      ],
    },
  });
  const secretContacts = makeDoc('contacts', {
    id: 'd_contacts_secret',
    title: 'Kontak Pribadi VIP',
    contactsData: {
      contacts: [
        {
          id: 'ct1',
          name: 'Budi VIP',
          ssoEmail: 'budi@vz.gay',
          org: 'VIP',
          role: 'CEO',
          groupTag: 'VIP',
          notes: 'PIN_RAHASIA_4455',
        },
      ],
    },
  });
  const encryptedCustomDoc = makeDoc('docs', {
    id: 'd_enc_doc',
    title: 'Catatan Terenkripsi Khusus',
    commEncrypted: true,
    docContent: 'ISI_TERENKRIPSI_JANGAN_BACA',
  });
  const normalDoc = makeDoc('docs', {
    id: 'd_public_doc',
    title: 'Laporan Fiskal 2026',
    docContent: 'Total pendapatan Q4 adalah Rp 450 juta.',
  });

  // 1. Direct exclusion checks & serializer returns empty string
  assert.equal(isAiExcludedDocument(secretChat), true);
  assert.equal(isAiExcludedDocument(secretGroups), true);
  assert.equal(isAiExcludedDocument(secretContacts), true);
  assert.equal(isAiExcludedDocument(encryptedCustomDoc), true);
  assert.equal(isAiExcludedDocument(normalDoc), false);

  assert.equal(serializeDocumentForAi(secretChat), '');
  assert.equal(serializeDocumentForAi(secretGroups), '');
  assert.equal(serializeDocumentForAi(secretContacts), '');
  assert.equal(serializeDocumentForAi(encryptedCustomDoc), '');
  assert.ok(serializeDocumentForAi(normalDoc).includes('Rp 450 juta'));

  // 2. Workspace bundle excludes all 4 encrypted docs even if explicitly passed in pinnedDocIds
  const allDocs = [secretChat, secretGroups, secretContacts, encryptedCustomDoc, normalDoc];
  const bundle = buildWorkspaceAiContextBundle({
    query: 'TOKEN_RAHASIA_998877 PASSWORD_GRUP_123 PIN_RAHASIA_4455 fiskal',
    documents: allDocs,
    activeDoc: secretChat,
    scope: 'workspace',
    pinnedDocIds: ['d_chat_secret', 'd_groups_secret', 'd_contacts_secret', 'd_public_doc'],
  });

  assert.equal(bundle.excludedEncryptedCount, 4);
  assert.equal(bundle.totalScannedDocs, 1);
  assert.equal(bundle.matchedDocs.length, 1);
  assert.equal(bundle.matchedDocs[0].id, 'd_public_doc');
  assert.equal(bundle.serializedContext.includes('TOKEN_RAHASIA_998877'), false);
  assert.equal(bundle.serializedContext.includes('PASSWORD_GRUP_123'), false);
  assert.equal(bundle.serializedContext.includes('PIN_RAHASIA_4455'), false);
  assert.equal(bundle.serializedContext.includes('ISI_TERENKRIPSI_JANGAN_BACA'), false);

  // 3. active_doc scope on encrypted VZ Chat returns empty context and marks activeDocExcluded
  const activeBundle = buildWorkspaceAiContextBundle({
    query: 'rangkum chat ini',
    documents: allDocs,
    activeDoc: secretChat,
    scope: 'active_doc',
  });
  assert.equal(activeBundle.activeDocExcluded, true);
  assert.equal(activeBundle.serializedContext, '');
  assert.equal(activeBundle.matchedDocs.length, 0);

  // 4. @ / + Berkas document linker strictly excludes Komunikasi & Tim + commEncrypted docs
  const linkable = filterLinkableWorkspaceDocuments(allDocs, '');
  assert.equal(linkable.length, 1);
  assert.equal(linkable[0].id, 'd_public_doc');
});

test('Arisu Cloud-style Deep Optimized 16-message memory compresses turns 1..10, keeps last 6 verbatim, strips CoT, and deduplicates @linkedDocs', () => {
  assert.equal(AI_MEMORY_MAX_MESSAGES, 16);
  assert.equal(AI_MEMORY_RECENT_VERBATIM, 6);

  const messages: AiChatMessage[] = Array.from({ length: 20 }, (_, i) => {
    const isUser = i % 2 === 0;
    return {
      id: `m_${i + 1}`,
      role: isUser ? 'user' : 'assistant',
      content: isUser
        ? `Pertanyaan giliran ${i + 1} mengenai proyeksi fiskal dan target Q${(i % 4) + 1}`
        : `<think>Analisis internal panjang giliran ${i + 1} yang tidak perlu dikirim ulang penuh ke prompt.</think>\nJawaban giliran ${i + 1}: Proyeksi stabil naik ${(i + 1) * 2}%.`,
      createdAt: `2026-12-08T00:${String(i).padStart(2, '0')}:00.000Z`,
      linkedDocs:
        i === 6 || i === 18
          ? [{ id: 'd_report', title: 'Laporan Fiskal 2026', type: 'docs', folder: 'Riset' }]
          : i === 19
          ? [{ id: 'd_chat_secret', title: 'Chat Rahasia', type: 'chat', folder: 'Tim' }]
          : undefined,
      quotedMessage:
        i === 18
          ? {
              messageId: 'm_16',
              role: 'assistant',
              excerpt: 'Proyeksi stabil naik 32%.',
            }
          : null,
    };
  });

  const mem = buildArisuOptimizedMemoryContext({
    messages,
    currentLinkedDocIds: ['d_report', 'd_sheet'],
  });

  // Only last 16 messages (m_5 .. m_20) considered -> 10 digested + 6 verbatim
  assert.equal(mem.totalConsidered, 16);
  assert.equal(mem.digestedCount, 10);
  assert.equal(mem.verbatimCount, 6);
  assert.ok(mem.memoryDigest.includes('[Ringkasan Memori Percakapan (10 giliran terdahulu diringkas)]'));
  assert.equal(/arisu/i.test(mem.memoryDigest), false);
  // CoT <think> tags stripped from both digest and verbatim history
  assert.equal(mem.memoryDigest.includes('<think>'), false);
  for (const turn of mem.historyMessages) {
    assert.equal(turn.content.includes('<think>'), false);
  }
  // Quoted reply preserved in recent verbatim turn
  assert.ok(mem.historyMessages.some((t) => t.content.includes('Membalas kutipan AI: "Proyeksi stabil naik 32%."')));
  // Linked docs deduplicated and encrypted chat doc excluded
  assert.deepEqual(mem.deduplicatedLinkedDocIds, ['d_report', 'd_sheet']);
  assert.ok(mem.charsSaved > 0);
  assert.equal(deriveAiThreadTitle('  Analisis proyeksi Q4   untuk dewan direksi  '), 'Analisis proyeksi Q4 untuk dewan direksi');
});

test('buildWorkspaceAiContextBundle ranks relevant documents and prioritizes @linked pinnedDocIds', () => {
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
    pinnedDocIds: ['d_diary'],
  });

  assert.equal(bundle.totalScannedDocs, 3);
  assert.equal(bundle.totalCitationsIndexed, 1);
  assert.equal(bundle.totalPublishedIndexed, 1);
  // Explicitly @-linked document is always prioritized first
  assert.equal(bundle.matchedDocs[0].id, 'd_diary');
  assert.ok(bundle.serializedContext.includes('LINKED FILE (@): "Catatan Liburan"'));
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
  assert.ok(sys.includes('excluding AES-256 encrypted Komunikasi & Tim'));
});

test('extractSelectedQuoteExcerpt normalizes whitespace, rejects empty/1-char noise, and truncates cleanly', () => {
  assert.equal(extractSelectedQuoteExcerpt(''), null);
  assert.equal(extractSelectedQuoteExcerpt('   \n\t  '), null);
  assert.equal(extractSelectedQuoteExcerpt('a'), null);
  assert.equal(
    extractSelectedQuoteExcerpt('  Proyeksi   Q4\n\nnaik   32%  '),
    'Proyeksi Q4 naik 32%'
  );

  const longText = 'A'.repeat(420);
  const truncated = extractSelectedQuoteExcerpt(longText, 120);
  assert.ok(truncated);
  assert.equal(truncated.length, 120);
  assert.ok(truncated.endsWith('…'));
});

test('computeFloatingQuotePosition centers above selection, clamps horizontally inside panel, and flips below near top', () => {
  const containerRect = { left: 960, top: 100, width: 480, height: 700 };

  // Normal centered selection with room above -> placed above selection
  const abovePos = computeFloatingQuotePosition({
    selectionRect: { left: 1120, right: 1280, top: 260, bottom: 280, width: 160, height: 20 },
    containerRect,
    scrollTop: 50,
    popoverWidth: 138,
    popoverHeight: 34,
  });
  assert.equal(abovePos.placement, 'above');
  assert.equal(abovePos.left, 171); // center = 1120-960 + 80 = 240; 240 - 69 = 171
  assert.equal(abovePos.top, 168); // relTop = 160 + 50 = 210; 210 - 34 - 8 = 168

  // Selection near far-right edge -> clamped so popover stays inside 480px panel
  const clampedRight = computeFloatingQuotePosition({
    selectionRect: { left: 1410, right: 1435, top: 260, bottom: 280, width: 25, height: 20 },
    containerRect,
    scrollTop: 0,
    popoverWidth: 138,
    popoverHeight: 34,
  });
  assert.equal(clampedRight.left, 480 - 138 - 8);

  // Selection very close to top of visible container -> flips below selection
  const belowPos = computeFloatingQuotePosition({
    selectionRect: { left: 1000, right: 1100, top: 112, bottom: 132, width: 100, height: 20 },
    containerRect,
    scrollTop: 100,
    popoverWidth: 138,
    popoverHeight: 34,
  });
  assert.equal(belowPos.placement, 'below');
  assert.equal(belowPos.top, 140); // relBottom = (132 - 100) + 100 = 132; + 8 = 140
});

