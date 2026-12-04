import test from 'node:test';
import assert from 'node:assert/strict';
import type { ChatChannel, DeskDocType } from '../types/desk';
import { createDefaultPayloadForType } from '../data/seedDocuments';
import {
  canUserDeleteChatMessage,
  CHAT_HISTORY_CLEARED_ID,
  CHAT_TOMBSTONE_CREATOR_ID,
  CHAT_TOMBSTONE_SENDER_ID,
  filterMessagesForLocalClear,
  getChatTombstoneText,
  purgeAllChatChannelHistory,
  scrubChatMessagesInChannel,
} from './chatModerationEngine';
import {
  countPhysicalBlobReferences,
  evaluatePermanentDeleteRefCount,
  findExistingPhysicalBlobBySha256,
  getShortcutStatusNotice,
  resolveShortcutTargetStatus,
  type RefCountedBlobRecord,
} from './r2RefCountEngine';

const sampleChannel: ChatChannel = {
  id: 'ch-1',
  name: '#diskusi-umum',
  topic: 'Koordinasi',
  messages: [
    {
      id: 'm1',
      senderName: 'Owner',
      senderEmail: 'owner@vz.gay',
      text: 'Pesan dari pembuat ruang',
      sentAt: '2026-12-01T08:00:00.000Z',
    },
    {
      id: 'm2',
      senderName: 'Nadia',
      senderEmail: 'nadia@vz.gay',
      text: 'Pesan rahasia Nadia',
      sentAt: '2026-12-01T09:00:00.000Z',
      attachments: [
        {
          id: 'att-1',
          assetId: 'asset-1',
          fileName: 'foto.webp',
          mimeType: 'image/webp',
          sizeBytes: 12000,
          sha256: 'abc123',
          url: '/api/assets/asset-1/raw',
        },
      ],
    },
    {
      id: 'm3',
      senderName: 'Raka',
      senderEmail: 'raka@vz.gay',
      text: 'Pesan dari Raka',
      sentAt: '2026-12-01T10:00:00.000Z',
    },
  ],
};

test('Creator can batch-delete any messages and scrubs payload/attachments (zero zombie data)', () => {
  const res = scrubChatMessagesInChannel({
    channel: sampleChannel,
    messageIds: ['m2', 'm3'],
    actorEmail: 'owner@vz.gay',
    isRoomCreator: true,
    nowIso: '2026-12-01T11:00:00.000Z',
  });
  assert.equal(res.deletedCount, 2);
  assert.equal(res.skippedCount, 0);

  const m2 = res.updatedChannel.messages.find((m) => m.id === 'm2')!;
  assert.equal(m2.isDeleted, true);
  assert.equal(m2.deletedByRole, 'creator');
  assert.equal(m2.text, '');
  assert.equal(m2.attachments, undefined);
  assert.equal(getChatTombstoneText(m2, 'id'), CHAT_TOMBSTONE_CREATOR_ID);
});

test('Regular participant can only delete own messages and leaves sender tombstone', () => {
  assert.equal(
    canUserDeleteChatMessage({
      message: sampleChannel.messages[0],
      actorEmail: 'nadia@vz.gay',
      isRoomCreator: false,
    }),
    false
  );
  assert.equal(
    canUserDeleteChatMessage({
      message: sampleChannel.messages[1],
      actorEmail: 'nadia@vz.gay',
      isRoomCreator: false,
    }),
    true
  );

  const res = scrubChatMessagesInChannel({
    channel: sampleChannel,
    messageIds: ['m1', 'm2'],
    actorEmail: 'nadia@vz.gay',
    isRoomCreator: false,
  });
  assert.equal(res.deletedCount, 1);
  assert.equal(res.skippedCount, 1);
  const m1 = res.updatedChannel.messages.find((m) => m.id === 'm1')!;
  const m2 = res.updatedChannel.messages.find((m) => m.id === 'm2')!;
  assert.equal(m1.text, 'Pesan dari pembuat ruang');
  assert.equal(m2.isDeleted, true);
  assert.equal(m2.deletedByRole, 'sender');
  assert.equal(m2.text, '');
  assert.equal(getChatTombstoneText(m2, 'id'), CHAT_TOMBSTONE_SENDER_ID);
});

test('Creator global history purge removes all messages and leaves 1 unbubbled system notice', () => {
  const denied = purgeAllChatChannelHistory({
    channel: sampleChannel,
    isRoomCreator: false,
  });
  assert.equal(denied.allowed, false);

  const purged = purgeAllChatChannelHistory({
    channel: sampleChannel,
    isRoomCreator: true,
    nowIso: '2026-12-01T12:00:00.000Z',
  });
  assert.equal(purged.allowed, true);
  assert.equal(purged.removedCount, 3);
  assert.equal(purged.updatedChannel.messages.length, 1);
  assert.equal(purged.updatedChannel.messages[0].isSystemNotice, true);
  assert.equal(purged.updatedChannel.messages[0].systemNoticeType, 'history_cleared');
  assert.equal(purged.updatedChannel.messages[0].text, CHAT_HISTORY_CLEARED_ID);
});

test('Local history clear hides older messages until restored from cloud', () => {
  const cleared = filterMessagesForLocalClear(sampleChannel.messages, '2026-12-01T09:30:00.000Z');
  assert.equal(cleared.hiddenCount, 2);
  assert.equal(cleared.visibleMessages.length, 1);
  assert.equal(cleared.visibleMessages[0].id, 'm3');

  const restored = filterMessagesForLocalClear(sampleChannel.messages, null);
  assert.equal(restored.hiddenCount, 0);
  assert.equal(restored.visibleMessages.length, 3);
});

test('R2 SHA-256 reference-counted delete prevention keeps physical blob alive until last copy is deleted', () => {
  const records: RefCountedBlobRecord[] = [
    {
      id: 'a-uploader',
      ownerKey: 'user1@vz.gay',
      fileName: 'diagram.webp',
      sha256: 'deadbeef0011',
      localFileName: 'blob-deadbeef0011.webp',
      sizeBytes: 50000,
    },
  ];
  // 8 other users click "Salin ke Ruang Kerja (/assets)" -> same physical blob
  for (let i = 2; i <= 9; i++) {
    const existing = findExistingPhysicalBlobBySha256(records, 'deadbeef0011')!;
    records.push({
      id: `a-copy-${i}`,
      ownerKey: `user${i}@vz.gay`,
      fileName: 'diagram.webp',
      sha256: existing.sha256,
      localFileName: existing.localFileName,
      sizeBytes: existing.sizeBytes,
    });
  }
  assert.equal(countPhysicalBlobReferences(records, { sha256: 'deadbeef0011' }), 9);

  // 6 users (including original uploader) permanently delete their copies -> 3 remain -> NEVER delete physical R2 blob
  for (let i = 0; i < 6; i++) {
    const rec = records.shift()!;
    const evalRes = evaluatePermanentDeleteRefCount([rec, ...records], rec);
    assert.equal(evalRes.shouldDeletePhysical, false);
    assert.equal(evalRes.remainingRefs, records.length);
  }
  assert.equal(records.length, 3);

  // Next 2 delete -> still 1 left -> keep blob
  for (let i = 0; i < 2; i++) {
    const rec = records.shift()!;
    const evalRes = evaluatePermanentDeleteRefCount([rec, ...records], rec);
    assert.equal(evalRes.shouldDeletePhysical, false);
  }

  // Final owner deletes -> remainingRefs === 0 -> NOW delete physical R2 blob!
  const lastRec = records.shift()!;
  const finalEval = evaluatePermanentDeleteRefCount([lastRec], lastRec);
  assert.equal(finalEval.shouldDeletePhysical, true);
  assert.equal(finalEval.remainingRefs, 0);
});

test('Shortcuts (symlinks) do not increment refCount and show Recycle Bin / Deleted notices accurately', () => {
  const source: RefCountedBlobRecord = {
    id: 'src-1',
    ownerKey: 'owner@vz.gay',
    fileName: 'refs.bib',
    sha256: 'bibhash123',
    localFileName: 'blob-bibhash123.bib',
    sizeBytes: 4200,
  };
  const shortcut: RefCountedBlobRecord = {
    id: 'sc-1',
    ownerKey: 'viewer@vz.gay',
    fileName: 'refs.bib',
    sha256: 'bibhash123',
    localFileName: '',
    sizeBytes: 0,
    isShortcut: true,
    shortcutTargetId: 'src-1',
  };

  // Shortcut does NOT hold physical refCount
  assert.equal(countPhysicalBlobReferences([source, shortcut], { sha256: 'bibhash123' }), 1);
  assert.equal(resolveShortcutTargetStatus(shortcut, [source, shortcut]), 'active');

  // Owner moves source to Recycle Bin
  const trashedSource: RefCountedBlobRecord = {
    ...source,
    trashedAt: '2026-12-03T10:00:00.000Z',
  };
  const binStatus = resolveShortcutTargetStatus(shortcut, [trashedSource, shortcut]);
  assert.equal(binStatus, 'in_recycle_bin');
  const binNotice = getShortcutStatusNotice(binStatus, 'id')!;
  assert.match(binNotice.body, /Recycle Bin/i);
  assert.match(binNotice.body, /menunggu pemilik memulihkannya/i);

  // Owner permanently deletes source
  const delEval = evaluatePermanentDeleteRefCount([trashedSource, shortcut], trashedSource);
  assert.equal(delEval.shouldDeletePhysical, true);
  const deletedStatus = resolveShortcutTargetStatus(shortcut, [shortcut]);
  assert.equal(deletedStatus, 'deleted');
  const delNotice = getShortcutStatusNotice(deletedStatus, 'id')!;
  assert.match(delNotice.body, /dihapus oleh pemilik/i);
  assert.match(delNotice.body, /Hapus pintasan/i);
});

test('All 17 document types start clean/blank on Buat Berkas Baru (VZ Chat keeps 1 welcome message)', () => {
  const allTypes: DeskDocType[] = [
    'docs', 'sheets', 'presentations', 'flowcharts', 'forms', 'diary', 'press',
    'draw', 'craft', 'design', 'motion', 'math', 'ekonometrics', 'metrics',
    'chat', 'groups', 'contacts',
  ];
  assert.equal(allTypes.length, 17);

  assert.equal(createDefaultPayloadForType('docs', 'Baru').docContent, '');
  assert.deepEqual(createDefaultPayloadForType('sheets', 'Baru').sheetData?.cells, {});
  assert.equal(createDefaultPayloadForType('presentations', 'Baru').presentationData?.markdown, '');
  assert.equal(createDefaultPayloadForType('flowcharts', 'Baru').flowchartData?.nodes.length, 0);
  assert.equal(createDefaultPayloadForType('forms', 'Baru').formData?.fields.length, 0);
  assert.equal(createDefaultPayloadForType('diary', 'Baru').diaryData?.entries.length, 0);
  assert.equal(createDefaultPayloadForType('press', 'Baru').pressData?.sections.length, 0);
  assert.equal(createDefaultPayloadForType('draw', 'Baru').drawData?.shapes.length, 0);
  assert.equal(createDefaultPayloadForType('craft', 'Baru').craftData?.primitives.length, 0);
  assert.equal(createDefaultPayloadForType('design', 'Baru').designData?.layers.length, 0);
  assert.equal(createDefaultPayloadForType('motion', 'Baru').motionData?.tracks.length, 0);
  assert.equal(createDefaultPayloadForType('math', 'Baru').mathData?.blocks.length, 0);
  assert.equal(createDefaultPayloadForType('ekonometrics', 'Baru').ekonometricsData?.rows.length, 0);
  assert.equal(createDefaultPayloadForType('metrics', 'Baru').metricsData?.series.length, 0);
  assert.equal(createDefaultPayloadForType('groups', 'Baru').groupsData?.groups.length, 0);
  assert.equal(createDefaultPayloadForType('contacts', 'Baru').contactsData?.contacts.length, 0);

  const chat = createDefaultPayloadForType('chat', 'Baru').chatData!;
  assert.equal(chat.channels.length, 1);
  assert.equal(chat.channels[0].messages.length, 1);
  assert.equal(chat.channels[0].messages[0].id, 'm1');
});

