import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeskDocument, FormResponseRecord, WorkspaceAssetItem } from '../types/desk';
import { createDefaultSharePolicy } from './hybridRouter';
import { computeDocumentByteSize, detectEmbeddedMediaInDoc } from './storageMeter';
import { mergeServerSaveAck } from './autosaveGuard';
import {
  buildDocumentSummaryForList,
  buildIdleR2CompactionFromChunks,
  extractOversizedBase64Assets,
  mergeFormDataPreservingResponses,
  mergeFormResponseLists,
  mergeHydratedFormResponses,
  optimizeDrawDataForStorage,
  prepareDocumentForTieredStorage,
  prepareRevisionForTieredStorage,
  rehydrateDocumentFromTieredStorage,
  shouldFlushChunkedDocToR2,
  simplifyDrawPointsRDP,
  trimFormResponsesForInlineDoc,
  type StoredDocumentStubEnvelope,
} from './storageTiering';
import {
  buildVzNativePackage,
  hydrateRestoredAssetsForLocalReadOnlyPreview,
  parseVzEcosystemFile,
  resolveVzPackageAgainstWorkspace,
  rewriteAssetReferencesInDocPatch,
  uploadRestoredPackageAssetsToR2,
} from './vzFileEcosystem';

const TEST_COMM_SECRET = 'test-vz-desk-comm-aes-256-gcm-secret-key-2026';

function makeDoc(overrides: Partial<DeskDocument> = {}): DeskDocument {
  const now = '2026-11-29T01:00:00.000Z';
  return {
    id: overrides.id || 'doc-test-001',
    type: overrides.type || 'docs',
    title: overrides.title || 'Proposal Pengadaan VZ Desk',
    folder: overrides.folder || 'Workspace',
    starred: false,
    version: overrides.version ?? 1,
    ownerSub: overrides.ownerSub ?? 'auth0|alice',
    ownerName: overrides.ownerName ?? 'Alice Pratama',
    ownerEmail: overrides.ownerEmail ?? 'alice@vz.gay',
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
    sharing: overrides.sharing ?? createDefaultSharePolicy('tok_test123456'),
    docContent: overrides.docContent ?? '# Pendahuluan\nIni dokumen pengujian.',
    ...overrides,
  };
}

// 1x1 valid PNG binary for asset / Base64 extraction tests
const TINY_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

test('Tier 1 (d1_inline): small document <= 180 KB stays inline with 0 chunks and 0 R2 writes', async () => {
  const doc = makeDoc({ docContent: 'Teks normal beberapa paragraf. '.repeat(20) });
  const plan = await prepareDocumentForTieredStorage(doc, {
    commSecret: TEST_COMM_SECRET,
    hasR2: true,
  });

  assert.equal(plan.tier, 'd1_inline');
  assert.equal(plan.chunks.length, 0);
  assert.equal(plan.r2Bytes, null);
  assert.equal(plan.r2ObjectKey, null);
  assert.equal(plan.storageMeta.compressed, false);
  assert.ok(plan.storageMeta.canonicalPayloadSha256 && plan.storageMeta.canonicalPayloadSha256.length === 64);

  const restored = await rehydrateDocumentFromTieredStorage(plan.d1PayloadJson, {
    commSecret: TEST_COMM_SECRET,
    loadChunks: async () => [],
    loadR2Object: async () => null,
  });
  assert.equal(restored.docContent, doc.docContent);
  assert.equal(restored.payloadHydrated, true);
});

test('Tier 2 (d1_chunked + gzip) -> idle >= 10 min compaction -> Tier 3 (r2_offload) with SHA-256 verification', async () => {
  // Generate ~320 KB realistic text document (over 180 KB inline limit, compresses well under 1 MB)
  const bigParagraphs = Array.from(
    { length: 2200 },
    (_, i) => `Bab ${i + 1}: Analisis implementasi jaringan VZ Desk lintas subdomain dan penyimpanan efisien #${i * 17}.`
  ).join('\n');
  const bigDoc = makeDoc({
    id: 'doc-proposal-300p',
    docContent: bigParagraphs,
    updatedAt: '2026-11-29T01:00:00.000Z',
  });

  const plan = await prepareDocumentForTieredStorage(bigDoc, {
    commSecret: TEST_COMM_SECRET,
    hasR2: true,
    nowIso: '2026-11-29T01:00:00.000Z',
    chunkSliceBytes: 12 * 1024, // force multiple chunks to verify reassembly order
  });

  assert.equal(plan.tier, 'd1_chunked');
  assert.equal(plan.r2Bytes, null, 'Tier 2 active edit must use 0 R2 Class A writes');
  assert.ok(plan.chunks.length >= 2, 'Should slice compressed payload across multiple chunks');
  assert.ok(
    plan.storageMeta.storedBytes < plan.storageMeta.rawBytes * 0.5,
    'Gzip should cut text size by > 50%'
  );

  // Rehydrate from D1 chunks (out of order input to test sorting)
  const rehydratedFromChunks = await rehydrateDocumentFromTieredStorage(plan.d1PayloadJson, {
    commSecret: TEST_COMM_SECRET,
    loadChunks: async () => [...plan.chunks].reverse(),
    loadR2Object: async () => null,
  });
  assert.equal(rehydratedFromChunks.docContent, bigParagraphs);

  // Tampering with a chunk must fail SHA-256 verification
  const tamperedChunks = plan.chunks.map((c, idx) =>
    idx === 0 ? { ...c, chunk_data: 'AAAA' + c.chunk_data.slice(4) } : c
  );
  await assert.rejects(
    () =>
      rehydrateDocumentFromTieredStorage(plan.d1PayloadJson, {
        commSecret: TEST_COMM_SECRET,
        loadChunks: async () => tamperedChunks,
        loadR2Object: async () => null,
      }),
    /SHA-256/i
  );

  // Idle compaction check: not idle after 5 min, IS idle after 11 min
  const stub = JSON.parse(plan.d1PayloadJson) as StoredDocumentStubEnvelope;
  assert.equal(shouldFlushChunkedDocToR2(stub, Date.parse('2026-11-29T01:05:00.000Z')), false);
  assert.equal(shouldFlushChunkedDocToR2(stub, Date.parse('2026-11-29T01:11:00.000Z')), true);

  const compacted = await buildIdleR2CompactionFromChunks(
    stub,
    plan.chunks,
    '2026-11-29T01:11:00.000Z'
  );
  assert.equal(compacted.updatedMeta.tier, 'r2_offload');
  assert.match(compacted.r2Key, /^docs\/doc-proposal-300p\/payload-v1\.json\.gz$/);

  // Rehydrate from R2 object after compaction
  const rehydratedFromR2 = await rehydrateDocumentFromTieredStorage(compacted.updatedStubJson, {
    commSecret: TEST_COMM_SECRET,
    loadChunks: async () => [],
    loadR2Object: async (key) => (key === compacted.r2Key ? compacted.r2Bytes : null),
  });
  assert.equal(rehydratedFromR2.docContent, bigParagraphs);
  assert.equal(rehydratedFromR2.storageMeta?.tier, 'r2_offload');
});

test('Tier 3 (Hard Overflow): compressed payload exceeding threshold goes directly to R2', async () => {
  const doc = makeDoc({
    id: 'doc-massive',
    docContent: Array.from({ length: 1500 }, (_, i) => `Row-${i}-${(i * 9973).toString(36)}`).join('\n'),
  });
  const plan = await prepareDocumentForTieredStorage(doc, {
    commSecret: TEST_COMM_SECRET,
    hasR2: true,
    inlineMaxBytes: 1024,
    r2HardCompressedBytes: 2048,
  });

  assert.equal(plan.tier, 'r2_offload');
  assert.ok(plan.r2Bytes && plan.r2Bytes.byteLength > 2048);
  assert.equal(plan.chunks.length, 0);
  assert.equal(plan.shouldClearChunks, true);

  const restored = await rehydrateDocumentFromTieredStorage(plan.d1PayloadJson, {
    commSecret: TEST_COMM_SECRET,
    loadChunks: async () => [],
    loadR2Object: async (k) => (k === plan.r2ObjectKey ? plan.r2Bytes : null),
  });
  assert.equal(restored.docContent, doc.docContent);
});

test('Communication Encryption Order: AES-256-GCM applied BEFORE gzip/chunking/R2 for chat, groups, contacts', async () => {
  const secretPhrase = 'RAHASIA-TIM-VZ-DESK-2026-TOP-SECRET';
  const bigChatMessages = Array.from({ length: 600 }, (_, i) => ({
    id: `m-${i}`,
    senderName: 'Alice',
    senderEmail: 'alice@vz.gay',
    text: `${secretPhrase} pesan ke-${i} panjang untuk melewati ambang batas inline agar masuk chunk dan R2.`,
    sentAt: '2026-11-29T01:00:00.000Z',
  }));

  const chatDoc = makeDoc({
    id: 'chat-sec-01',
    type: 'chat',
    docContent: undefined,
    chatData: {
      channels: [
        {
          id: 'ch-general',
          name: 'Umum',
          topic: 'Saluran tim',
          messages: bigChatMessages,
        },
      ],
    },
  });

  const plan = await prepareDocumentForTieredStorage(chatDoc, {
    commSecret: TEST_COMM_SECRET,
    hasR2: true,
    inlineMaxBytes: 2048,
    r2HardCompressedBytes: 512 * 1024,
  });

  assert.equal(plan.tier, 'd1_chunked');
  assert.equal(plan.d1PayloadJson.includes(secretPhrase), false, 'Stub must never leak plaintext');
  for (const ch of plan.chunks) {
    assert.equal(ch.chunk_data.includes(secretPhrase), false, 'Chunk must never contain plaintext');
  }

  // Even after decompressing chunks (without AES decryption), plaintext must NOT appear
  const compacted = await buildIdleR2CompactionFromChunks(
    JSON.parse(plan.d1PayloadJson) as StoredDocumentStubEnvelope,
    plan.chunks
  );
  const decompressedBeforeAes = await (async () => {
    const { gzipDecompressToUtf8 } = await import('./storageTiering');
    return gzipDecompressToUtf8(compacted.r2Bytes);
  })();
  assert.equal(
    decompressedBeforeAes.includes(secretPhrase),
    false,
    'Decompressed R2 payload must still be AES-256-GCM encrypted'
  );
  assert.equal(decompressedBeforeAes.includes('"commEncrypted":true'), true);

  // Full rehydration decrypts transparently
  const restored = await rehydrateDocumentFromTieredStorage(compacted.updatedStubJson, {
    commSecret: TEST_COMM_SECRET,
    loadChunks: async () => [],
    loadR2Object: async () => compacted.r2Bytes,
  });
  assert.equal(restored.chatData?.channels[0]?.messages.length, 600);
  assert.ok(restored.chatData?.channels[0]?.messages[0].text.includes(secretPhrase));
});

test('VZ Draw RDP simplification shrinks dense freehand strokes while preserving endpoints', () => {
  // 200 collinear points along y = 2x + 10 with tiny sub-pixel jitter
  const densePoints = Array.from({ length: 200 }, (_, i) => ({
    x: i * 2,
    y: i * 4 + 10 + (i % 2 === 0 ? 0.2 : -0.2),
  }));
  const simplified = simplifyDrawPointsRDP(densePoints, 1.25);
  assert.ok(simplified.length < 15, `Expected <15 points, got ${simplified.length}`);
  assert.deepEqual(simplified[0], { x: 0, y: 10 });
  assert.deepEqual(simplified[simplified.length - 1], { x: 398, y: 806 });

  const optimized = optimizeDrawDataForStorage({
    width: 1200,
    height: 800,
    background: '#ffffff',
    shapes: [
      {
        id: 'p1',
        kind: 'path',
        x: 0,
        y: 10,
        w: 400,
        h: 800,
        fill: 'none',
        stroke: '#000',
        strokeWidth: 2,
        points: densePoints,
      },
    ],
  });
  assert.ok((optimized.shapes[0].points?.length ?? 999) < 15);
});

test('Anti-Base64 Bloat Guard extracts oversized data:image/* across Design & Docs to R2 URLs', async () => {
  // Pad PNG bytes with dummy tail bytes to exceed threshold in test
  const padded = new Uint8Array(30 * 1024);
  padded.set(TINY_PNG_BYTES, 0);
  const b64 = Buffer.from(padded).toString('base64');
  const bigDataUrl = `data:image/png;base64,${b64}`;

  const designDoc = makeDoc({
    id: 'des-poster-01',
    type: 'design',
    docContent: undefined,
    designData: {
      preset: '1:1',
      width: 1080,
      height: 1080,
      background: '#0f172a',
      layers: [
        {
          id: 'l1',
          kind: 'image',
          name: 'Hero Photo',
          x: 0,
          y: 0,
          w: 1080,
          h: 1080,
          fill: 'transparent',
          opacity: 1,
          imageUrl: bigDataUrl,
        },
      ],
    },
  });

  let uploadCalls = 0;
  const res = await extractOversizedBase64Assets(designDoc, async () => {
    uploadCalls += 1;
    return '/api/assets/file/ast_r2_extracted_01';
  });

  assert.equal(uploadCalls, 1);
  assert.equal(res.extractedCount, 1);
  assert.equal(res.doc.designData?.layers[0].imageUrl, '/api/assets/file/ast_r2_extracted_01');
});

test('VZ Forms response tiering caps inline responses to 50 and merges full responses on hydration', () => {
  const responses: FormResponseRecord[] = Array.from({ length: 120 }, (_, i) => ({
    id: `resp-${i}`,
    respondent: `User ${i}`,
    submittedAt: new Date(Date.parse('2026-11-01T00:00:00.000Z') + i * 60_000).toISOString(),
    values: { q1: `Answer ${i}` },
  }));
  const formDoc = makeDoc({
    id: 'form-survey-01',
    type: 'forms',
    docContent: undefined,
    formData: {
      description: 'Survei Nasional',
      submitLabel: 'Kirim Jawaban',
      fields: [{ id: 'q1', label: 'Pendapat', type: 'text', required: true }],
      responses,
    },
  });

  const trimmed = trimFormResponsesForInlineDoc(formDoc, 50);
  assert.equal(trimmed.totalResponses, 120);
  assert.equal(trimmed.doc.formData?.responses.length, 50);
  assert.equal(trimmed.overflowResponses.length, 70);

  const merged = mergeHydratedFormResponses(trimmed.doc, trimmed.overflowResponses);
  assert.equal(merged.formData?.responses.length, 120);
});

test('Lazy summary stub preserves exact storageMeter bytes & media count without hydrating payload', async () => {
  const heavyDoc = makeDoc({
    id: 'doc-lazy-01',
    docContent: 'Isi panjang ![img](/api/assets/file/ast_abc123) '.repeat(1200),
  });
  const plan = await prepareDocumentForTieredStorage(heavyDoc, {
    commSecret: TEST_COMM_SECRET,
    hasR2: true,
    inlineMaxBytes: 1024,
  });

  const stub = JSON.parse(plan.d1PayloadJson) as StoredDocumentStubEnvelope;
  const summary = buildDocumentSummaryForList(stub);
  assert.equal(summary.payloadHydrated, false);
  assert.equal(summary.docContent, undefined);
  assert.equal(computeDocumentByteSize(summary), plan.storageMeta.rawBytes);
  assert.equal(detectEmbeddedMediaInDoc(summary), true);
});

test('Revision snapshot tiering keeps 5 newest small snapshots in D1 and offloads older or >128 KB to R2', async () => {
  const smallDoc = makeDoc({ docContent: 'Revisi singkat' });
  const hotRev = await prepareRevisionForTieredStorage({
    revId: 'rev-1',
    docId: smallDoc.id,
    snapshotDoc: smallDoc,
    commSecret: TEST_COMM_SECRET,
    existingRevisionCount: 2,
    hasR2: true,
  });
  assert.equal(hotRev.encoding, 'json');
  assert.equal(hotRev.r2ObjectKey, null);

  const oldRev = await prepareRevisionForTieredStorage({
    revId: 'rev-6',
    docId: smallDoc.id,
    snapshotDoc: smallDoc,
    commSecret: TEST_COMM_SECRET,
    existingRevisionCount: 5,
    hasR2: true,
  });
  assert.equal(oldRev.encoding, 'gzip+r2');
  assert.ok(oldRev.r2ObjectKey?.includes('revisions/rev-6.json.gz'));
  assert.ok(oldRev.r2Bytes && oldRev.r2Bytes.byteLength > 0);
});

test('Smart .vz* deduplication: detects owned_exact, owned_modified, shared_edit_exact, shared_view_only, external_new', async () => {
  const myDoc = makeDoc({
    id: 'doc-alice-01',
    ownerSub: 'auth0|alice',
    ownerName: 'Alice Pratama',
    ownerEmail: 'alice@vz.gay',
    docContent: '# Laporan Triwulan\nData final.',
  });
  const sharedEditDoc = makeDoc({
    id: 'doc-bob-edit',
    ownerSub: 'auth0|bob',
    ownerName: 'Bob Santoso',
    ownerEmail: 'bob@vz.gay',
    docContent: '# Proyek Tim\nBisa diedit bersama.',
    sharing: {
      ...createDefaultSharePolicy('tok_bob1'),
      visibility: 'restricted',
      allowedEmails: [{ email: 'alice@vz.gay', role: 'editor', addedAt: '2026-11-29T00:00:00.000Z' }],
    },
  });
  const sharedViewDoc = makeDoc({
    id: 'doc-carol-view',
    ownerSub: 'auth0|carol',
    ownerName: 'Carol Wijaya',
    ownerEmail: 'carol@vz.gay',
    docContent: '# Panduan Resmi\nHanya baca.',
    sharing: {
      ...createDefaultSharePolicy('tok_carol1'),
      visibility: 'restricted',
      allowedEmails: [{ email: 'alice@vz.gay', role: 'viewer', addedAt: '2026-11-29T00:00:00.000Z' }],
    },
  });

  const workspace = [myDoc, sharedEditDoc, sharedViewDoc];
  const alice = { sub: 'auth0|alice', email: 'alice@vz.gay', name: 'Alice Pratama' };

  // 1. Owned exact (even if file renamed on disk)
  const myPkg = await buildVzNativePackage(myDoc, { skipAssetEmbedding: true });
  const parsedMy = await parseVzEcosystemFile(myPkg.bytes, 'renamed-copy.vzdoc');
  assert.equal(parsedMy.kind, 'package');
  const resOwnedExact = await resolveVzPackageAgainstWorkspace(parsedMy, workspace, alice);
  assert.equal(resOwnedExact.kind, 'owned_exact');
  assert.equal(resOwnedExact.matchedDoc?.id, myDoc.id);

  // 2. Owned modified
  const modifiedMyPkg = await buildVzNativePackage(
    { ...myDoc, docContent: '# Laporan Triwulan\nSudah diubah offline.' },
    { skipAssetEmbedding: true }
  );
  const parsedMod = await parseVzEcosystemFile(modifiedMyPkg.bytes);
  assert.equal(parsedMod.kind, 'package');
  const resOwnedMod = await resolveVzPackageAgainstWorkspace(parsedMod, workspace, alice);
  assert.equal(resOwnedMod.kind, 'owned_modified');

  // 3. Shared-with-Me Edit exact
  const bobPkg = await buildVzNativePackage(sharedEditDoc, { skipAssetEmbedding: true });
  const parsedBob = await parseVzEcosystemFile(bobPkg.bytes);
  assert.equal(parsedBob.kind, 'package');
  const resSharedEdit = await resolveVzPackageAgainstWorkspace(parsedBob, workspace, alice);
  assert.equal(resSharedEdit.kind, 'shared_edit_exact');

  // 4. Shared-with-Me View-Only
  const carolPkg = await buildVzNativePackage(sharedViewDoc, { skipAssetEmbedding: true });
  const parsedCarol = await parseVzEcosystemFile(carolPkg.bytes);
  assert.equal(parsedCarol.kind, 'package');
  const resSharedView = await resolveVzPackageAgainstWorkspace(parsedCarol, workspace, alice);
  assert.equal(resSharedView.kind, 'shared_view_only');
  assert.equal(resSharedView.senderName, 'Carol Wijaya');

  // 5. External brand-new file
  const externalPkg = await buildVzNativePackage(
    makeDoc({ id: 'doc-dave-ext', ownerSub: 'auth0|dave', ownerEmail: 'dave@vz.gay', docContent: 'Baru sama sekali' }),
    { skipAssetEmbedding: true }
  );
  const parsedExt = await parseVzEcosystemFile(externalPkg.bytes);
  assert.equal(parsedExt.kind, 'package');
  const resExt = await resolveVzPackageAgainstWorkspace(parsedExt, workspace, alice);
  assert.equal(resExt.kind, 'external_new');
});

test('.vz* R2 asset upload + multi-app URL rewriting & Local Read-Only zero-upload preview hydration', async () => {
  const sampleAsset: WorkspaceAssetItem = {
    id: 'ast_orig_1',
    fileName: 'banner.png',
    virtualPath: '/assets/banner.png',
    mimeType: 'image/png',
    format: 'png',
    sizeBytes: TINY_PNG_BYTES.byteLength,
    sha256: 'deadbeef',
    dataUrl: `data:image/png;base64,${Buffer.from(TINY_PNG_BYTES).toString('base64')}`,
    remoteUrl: '/api/assets/file/ast_orig_1',
    storageBackend: 'r2',
    uploadedAt: '2026-11-29T00:00:00.000Z',
  };

  const designDoc = makeDoc({
    id: 'des-shared-01',
    type: 'design',
    docContent: undefined,
    designData: {
      preset: 'custom',
      width: 800,
      height: 600,
      background: '#ffffff',
      layers: [
        {
          id: 'img-1',
          kind: 'image',
          name: 'Banner',
          x: 10,
          y: 10,
          w: 400,
          h: 200,
          fill: 'transparent',
          opacity: 1,
          imageUrl: '/api/assets/file/ast_orig_1',
        },
      ],
    },
  });

  const pkg = await buildVzNativePackage(designDoc, { extraAssets: [sampleAsset] });
  const parsed = await parseVzEcosystemFile(pkg.bytes);
  assert.equal(parsed.kind, 'package');
  assert.equal(parsed.restoredAssets.length, 1);

  // A. Local Read-Only Preview: 0 network calls, rewrites to ephemeral in-memory data URL
  const preview = hydrateRestoredAssetsForLocalReadOnlyPreview(
    parsed.restoredAssets,
    parsed.restoredDoc.patch
  );
  assert.equal(preview.previewAssetCount, 1);
  assert.ok(preview.patch.designData?.layers[0].imageUrl?.startsWith('data:image/png;base64,'));

  // B. Account Upload Mode: uploads assets/* to /api/assets (R2) and rewrites layer imageUrl
  let fetchCalled = 0;
  const uploadRes = await uploadRestoredPackageAssetsToR2(parsed.restoredAssets, {
    bearerToken: 'test-token',
    fetchImpl: (async (_url, init) => {
      fetchCalled += 1;
      assert.equal(init?.method, 'POST');
      return new Response(
        JSON.stringify({
          status: 'uploaded_new',
          r2Stored: true,
          item: {
            ...sampleAsset,
            id: 'ast_r2_new_99',
            remoteUrl: '/api/assets/file/ast_r2_new_99',
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch,
  });

  assert.equal(fetchCalled, 1);
  assert.equal(uploadRes.uploadedCount, 1);
  const rewritten = rewriteAssetReferencesInDocPatch(parsed.restoredDoc.patch, uploadRes.refMap);
  assert.equal(rewritten.designData?.layers[0].imageUrl, '/api/assets/file/ast_r2_new_99');
});

test('mergeFormDataPreservingResponses prevents stale editor autosave from wiping concurrent respondent submissions', () => {
  const serverResp: FormResponseRecord = {
    id: 'resp-pub-01',
    respondent: 'Siti Rahma',
    respondentEmail: 'siti@example.org',
    submittedAt: '2026-12-04T15:40:00.000Z',
    values: { q1: 'Ya, sangat membantu' },
    quizScore: 10,
    quizMaxScore: 10,
    editToken: 'edt_secret123',
  };

  const serverFormData = {
    description: 'Survey Pemateri',
    submitLabel: 'Kirim',
    fields: [{ id: 'q1', label: 'Pendapat', type: 'text' as const, required: true }],
    settings: {
      personalKeysEnabled: true,
      personalKeys: [
        {
          id: 'pk-1',
          key: 'KEY-001',
          createdAt: '2026-12-04T10:00:00.000Z',
          usedAt: '2026-12-04T15:40:00.000Z',
          usedByResponseId: 'resp-pub-01',
        },
      ],
    },
    responses: [serverResp],
  };

  // Stale editor tab autosaves after changing description while holding responses: []
  const staleEditorPatch = {
    description: 'Survey Pemateri (Revisi Judul)',
    submitLabel: 'Kirim',
    fields: [{ id: 'q1', label: 'Pendapat Anda', type: 'text' as const, required: true }],
    settings: {
      personalKeysEnabled: true,
      personalKeys: [
        {
          id: 'pk-1',
          key: 'KEY-001',
          createdAt: '2026-12-04T10:00:00.000Z',
        },
      ],
    },
    responses: [],
  };

  const merged = mergeFormDataPreservingResponses(serverFormData, staleEditorPatch);
  assert.ok(merged);
  assert.equal(merged.description, 'Survey Pemateri (Revisi Judul)');
  assert.equal(merged.fields[0].label, 'Pendapat Anda');
  assert.equal(merged.responses.length, 1);
  assert.equal(merged.responses[0].id, 'resp-pub-01');
  assert.equal(merged.responses[0].values.q1, 'Ya, sangat membantu');
  assert.equal(merged.settings?.personalKeys?.[0].usedAt, '2026-12-04T15:40:00.000Z');
});

test('mergeHydratedFormResponses recovers stranded D1 rows and preserves richer inline metadata', () => {
  const wipedDoc = makeDoc({
    id: 'form-d1-recover',
    type: 'forms',
    docContent: undefined,
    storageMeta: {
      tier: 'd1_inline',
      rawBytes: 1024,
      storedBytes: 1024,
      compressed: false,
      totalFormResponses: 0,
    },
    formData: {
      description: 'Survey',
      submitLabel: 'Kirim',
      fields: [{ id: 'q1', label: 'Nama', type: 'text', required: true }],
      responses: [
        {
          id: 'resp-rich',
          respondent: 'Budi',
          respondentEmail: 'budi@example.org',
          submittedAt: '2026-12-04T12:00:00.000Z',
          values: { q1: 'Budi Santoso' },
          quizScore: 20,
          quizMaxScore: 20,
          editToken: 'edt_keepme',
        },
      ],
    },
  });

  // Minimal rows from D1 `form_responses` table (includes a stranded response + minimal copy of resp-rich)
  const d1TableRows: FormResponseRecord[] = [
    {
      id: 'resp-stranded',
      respondent: 'Anonim',
      submittedAt: '2026-12-04T15:41:00.000Z',
      values: { q1: 'Responden Publik' },
    },
    {
      id: 'resp-rich',
      respondent: 'Budi',
      submittedAt: '2026-12-04T12:00:00.000Z',
      values: { q1: 'Budi Santoso' },
    },
  ];

  const hydrated = mergeHydratedFormResponses(wipedDoc, d1TableRows);
  assert.equal(hydrated.formData?.responses.length, 2);
  assert.equal(hydrated.storageMeta?.totalFormResponses, 2);
  assert.equal(hydrated.formData?.responses[0].id, 'resp-stranded');
  assert.equal(hydrated.formData?.responses[1].id, 'resp-rich');
  assert.equal(hydrated.formData?.responses[1].quizScore, 20);
  assert.equal(hydrated.formData?.responses[1].editToken, 'edt_keepme');
  assert.equal(hydrated.formData?.responses[1].respondentEmail, 'budi@example.org');

  // Verify newer updatedAt edit wins while preserving editToken
  const edited = mergeFormResponseLists(hydrated.formData?.responses, [
    {
      id: 'resp-rich',
      respondent: 'Budi',
      submittedAt: '2026-12-04T12:00:00.000Z',
      updatedAt: '2026-12-04T16:00:00.000Z',
      values: { q1: 'Budi Santoso (Edited)' },
    },
  ]);
  const updatedRich = edited.find((r) => r.id === 'resp-rich');
  assert.equal(updatedRich?.values.q1, 'Budi Santoso (Edited)');
  assert.equal(updatedRich?.editToken, 'edt_keepme');
});

test('mergeServerSaveAck adopts new server form responses without clobbering active local form edits', () => {
  const localForm = makeDoc({
    id: 'form-ack-01',
    type: 'forms',
    version: 3,
    docContent: undefined,
    formData: {
      description: 'Sedang mengetik deskripsi baru...',
      submitLabel: 'Kirim',
      fields: [{ id: 'q1', label: 'Pertanyaan 1', type: 'text', required: true }],
      responses: [],
    },
  });

  const serverAck: DeskDocument = {
    ...localForm,
    version: 5,
    updatedAt: '2026-12-04T15:45:00.000Z',
    formData: {
      ...localForm.formData!,
      description: 'Deskripsi lama sebelum ketikan terakhir',
      responses: [
        {
          id: 'resp-new-1',
          respondent: 'Anonim',
          submittedAt: '2026-12-04T15:44:00.000Z',
          values: { q1: 'Jawaban responden baru' },
        },
      ],
    },
  };

  const merged = mergeServerSaveAck(localForm, serverAck, 1, 2);
  assert.equal(merged.formData?.description, 'Sedang mengetik deskripsi baru...');
  assert.equal(merged.formData?.responses.length, 1);
  assert.equal(merged.formData?.responses[0].id, 'resp-new-1');
});

