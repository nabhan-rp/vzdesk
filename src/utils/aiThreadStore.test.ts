import test from 'node:test';
import assert from 'node:assert/strict';
import type { AiChatThread } from './aiReasoningEngine';
import {
  AI_THREAD_RETENTION_DAYS,
  emptyTrashedAiThreadsInList,
  getAiThreadPreviewSnippet,
  getAiThreadRecycleBinDaysRemaining,
  isAiThreadTrashExpired,
  mergeCloudAndLocalAiThreads,
  partitionAiThreads,
  permanentlyDeleteAiThreadInList,
  pruneExpiredTrashedAiThreads,
  restoreAiThreadInList,
  softDeleteAiThreadInList,
} from './aiThreadStore';

function makeThread(overrides: Partial<AiChatThread> = {}): AiChatThread {
  return {
    id: 'thr_sample_01',
    title: 'Analisis Laporan Tahunan',
    pinned: false,
    modelId: '@cf/meta/llama-3.1-8b-instruct-fast',
    reasoningMode: 'fast',
    scope: 'workspace',
    linkedDocIds: [],
    messages: [
      {
        id: 'm1',
        role: 'user',
        content: 'Tolong ringkas dokumen anggaran Q4',
        createdAt: '2026-12-10T08:00:00.000Z',
      },
      {
        id: 'm2',
        role: 'assistant',
        content: 'Pendapatan Q4 tumbuh 18% dibanding kuartal sebelumnya.',
        createdAt: '2026-12-10T08:01:00.000Z',
      },
    ],
    createdAt: '2026-12-10T08:00:00.000Z',
    updatedAt: '2026-12-10T08:01:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

test('soft-delete, restore, permanent delete, and empty-trash transitions work cleanly', () => {
  const t1 = makeThread({ id: 'thr_1', title: 'Utama', pinned: true });
  const t2 = makeThread({ id: 'thr_2', title: 'Kedua', pinned: false });

  const afterSoft = softDeleteAiThreadInList([t1, t2], 'thr_1', '2026-12-12T10:00:00.000Z');
  const part1 = partitionAiThreads(afterSoft, Date.parse('2026-12-12T12:00:00.000Z'));
  assert.equal(part1.active.length, 1);
  assert.equal(part1.active[0].id, 'thr_2');
  assert.equal(part1.trashed.length, 1);
  assert.equal(part1.trashed[0].id, 'thr_1');
  assert.equal(part1.trashed[0].pinned, false);
  assert.equal(part1.trashed[0].deletedAt, '2026-12-12T10:00:00.000Z');

  // Restore brings thr_1 back to active
  const afterRestore = restoreAiThreadInList(afterSoft, 'thr_1', '2026-12-12T11:00:00.000Z');
  const part2 = partitionAiThreads(afterRestore, Date.parse('2026-12-12T12:00:00.000Z'));
  assert.equal(part2.active.length, 2);
  assert.equal(part2.trashed.length, 0);

  // Soft-delete again, then empty trash only removes trashed items
  const trashedAgain = softDeleteAiThreadInList(afterRestore, 'thr_1', '2026-12-12T11:30:00.000Z');
  const afterEmpty = emptyTrashedAiThreadsInList(trashedAgain);
  assert.equal(afterEmpty.length, 1);
  assert.equal(afterEmpty[0].id, 'thr_2');

  // Permanent single delete removes target ID
  const afterPerm = permanentlyDeleteAiThreadInList(trashedAgain, 'thr_1');
  assert.equal(afterPerm.length, 1);
  assert.equal(afterPerm[0].id, 'thr_2');
});

test('14-day retention expiry, remaining-days counter, deprecated model migration, and cloud/local merge work accurately', () => {
  assert.equal(AI_THREAD_RETENTION_DAYS, 14);
  const nowMs = Date.parse('2026-12-12T12:00:00.000Z');

  const freshTrash = makeThread({
    id: 'thr_fresh',
    modelId: '@cf/deepseek-ai/deepseek-r1-distill-qwen-32b',
    deletedAt: '2026-12-10T12:00:00.000Z', // 2 days ago -> 12 days remaining
  });
  const expiredTrash = makeThread({
    id: 'thr_expired',
    deletedAt: '2026-11-28T11:59:59.000Z', // > 14 days ago
  });

  assert.equal(isAiThreadTrashExpired(freshTrash, nowMs), false);
  assert.equal(isAiThreadTrashExpired(expiredTrash, nowMs), true);
  assert.equal(getAiThreadRecycleBinDaysRemaining(freshTrash, nowMs), 12);

  const pruned = pruneExpiredTrashedAiThreads([freshTrash, expiredTrash], nowMs);
  assert.equal(pruned.length, 1);
  assert.equal(pruned[0].id, 'thr_fresh');
  assert.equal(pruned[0].modelId, '@cf/deepseek-ai/deepseek-v4.1-flash-1017');

  // Cloud newer state (soft-deleted) overrides stale local active state
  const localActive = makeThread({
    id: 'thr_sync',
    updatedAt: '2026-12-11T09:00:00.000Z',
    deletedAt: null,
  });
  const cloudTrashed = makeThread({
    id: 'thr_sync',
    updatedAt: '2026-12-12T09:00:00.000Z',
    deletedAt: '2026-12-12T09:00:00.000Z',
  });
  const merged = mergeCloudAndLocalAiThreads([cloudTrashed], [localActive], nowMs);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].deletedAt, '2026-12-12T09:00:00.000Z');

  // Preview snippet returns the last non-empty message cleanly
  assert.equal(
    getAiThreadPreviewSnippet(localActive),
    'Pendapatan Q4 tumbuh 18% dibanding kuartal sebelumnya.'
  );
});
