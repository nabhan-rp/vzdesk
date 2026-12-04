import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChatData, ChatMessage } from '../types/desk';
import {
  DEFAULT_CHAT_NOTIFICATION_SETTINGS,
  doesMessageMentionUser,
  evaluateIncomingChatMessageNotification,
  formatChatNotificationPayload,
  getUserChatNotificationSettings,
  resolveEffectiveChannelTriggerMode,
  shareMessageToChannelInRoom,
  updateUserChatNotificationSettings,
} from './chatNotificationEngine';

test('VZ Chat notifications are strictly opt-in (disabled by default)', () => {
  const initialData: ChatData = { channels: [] };
  const settings = getUserChatNotificationSettings(initialData, {
    email: 'user@vz.gay',
    name: 'Siti',
  });
  assert.equal(settings.enabled, false, 'Notifications must be disabled by default');
  assert.equal(
    settings.browserNotifications,
    false,
    'Browser permission toggle must be disabled by default'
  );
  assert.equal(DEFAULT_CHAT_NOTIFICATION_SETTINGS.enabled, false);
});

test('updateUserChatNotificationSettings persists per-user settings in ChatData for DB sync', () => {
  const initialData: ChatData = { channels: [] };
  const user = { email: 'Siti@vz.gay', name: 'Siti Rahma' };

  const updated = updateUserChatNotificationSettings(
    initialData,
    user,
    {
      enabled: true,
      triggerMode: 'mentions',
      browserNotifications: true,
      hideMessagePreview: true,
      channelRules: { 'ch-1': 'all', 'ch-2': 'muted' },
    },
    '2026-04-12T10:00:00.000Z'
  );

  const fetched = getUserChatNotificationSettings(updated, { email: 'siti@vz.gay' });
  assert.equal(fetched.enabled, true);
  assert.equal(fetched.triggerMode, 'mentions');
  assert.equal(fetched.browserNotifications, true);
  assert.equal(fetched.hideMessagePreview, true);
  assert.equal(resolveEffectiveChannelTriggerMode(fetched, 'ch-1'), 'all');
  assert.equal(resolveEffectiveChannelTriggerMode(fetched, 'ch-2'), 'muted');
  assert.equal(resolveEffectiveChannelTriggerMode(fetched, 'ch-3'), 'mentions');
});

test('doesMessageMentionUser detects @email, @localpart, @name, and @all', () => {
  const user = { name: 'Budi Santoso', email: 'budi.s@vz.gay' };
  assert.equal(doesMessageMentionUser('Halo @budi.s@vz.gay mohon cek', user), true);
  assert.equal(doesMessageMentionUser('Tolong @budi.s review dokumen', user), true);
  assert.equal(doesMessageMentionUser('Hai @Budi bagaimana progresnya?', user), true);
  assert.equal(doesMessageMentionUser('Pengumuman untuk @semua tim!', user), true);
  assert.equal(doesMessageMentionUser('Pesan biasa tanpa sebutan', user), false);
});

test('evaluateIncomingChatMessageNotification respects opt-in, channel rules, mentions, and privacy preview', () => {
  const currentUser = { name: 'Rina', email: 'rina@vz.gay' };
  const incomingMsg: ChatMessage = {
    id: 'm1',
    senderName: 'Andi',
    senderEmail: 'andi@vz.gay',
    text: 'Halo @rina tolong cek kanal pengumuman',
    sentAt: '2026-04-12T10:00:00.000Z',
  };

  // 1. Default disabled -> never alerts browser or sound, but increments unread for inactive channel
  const defaultSettings = getUserChatNotificationSettings({ channels: [] }, currentUser);
  const resDisabled = evaluateIncomingChatMessageNotification({
    message: incomingMsg,
    channelId: 'ch-ann',
    activeChannelId: 'ch-general',
    settings: defaultSettings,
    currentUser,
  });
  assert.equal(resDisabled.shouldAlert, false);
  assert.equal(resDisabled.notifyBrowser, false);
  assert.equal(resDisabled.incrementUnread, true);

  // 2. Enabled with mentions-only mode -> alerts on @rina mention
  const mentionSettings = {
    ...defaultSettings,
    enabled: true,
    triggerMode: 'mentions' as const,
    browserNotifications: true,
    soundEnabled: true,
    hideMessagePreview: true,
  };
  const resMention = evaluateIncomingChatMessageNotification({
    message: incomingMsg,
    channelId: 'ch-ann',
    activeChannelId: 'ch-general',
    settings: mentionSettings,
    currentUser,
  });
  assert.equal(resMention.shouldAlert, true);
  assert.equal(resMention.notifyBrowser, true);
  assert.equal(resMention.isMention, true);

  // 3. Privacy mode hides message preview in notification payload
  const payloadHidden = formatChatNotificationPayload({
    message: incomingMsg,
    channelName: '#pengumuman',
    roomTitle: 'Ruang Tim Inti',
    settings: mentionSettings,
    lang: 'id',
  });
  assert.ok(!payloadHidden.body.includes('tolong cek'), 'Private preview must not leak message body');
  assert.ok(payloadHidden.body.includes('privasi'));

  // 4. Muted channel never alerts and never increments unread badge
  const mutedSettings = {
    ...mentionSettings,
    channelRules: { 'ch-ann': 'muted' as const },
  };
  const resMuted = evaluateIncomingChatMessageNotification({
    message: incomingMsg,
    channelId: 'ch-ann',
    activeChannelId: 'ch-general',
    settings: mutedSettings,
    currentUser,
  });
  assert.equal(resMuted.shouldAlert, false);
  assert.equal(resMuted.incrementUnread, false);
});

test('shareMessageToChannelInRoom forwards message across channels inside the same chat room only', () => {
  const chatData: ChatData = {
    channels: [
      {
        id: 'ch-general',
        name: '#umum',
        topic: 'Diskusi umum',
        messages: [
          {
            id: 'msg-1',
            senderName: 'Dewi',
            senderEmail: 'dewi@vz.gay',
            text: 'Laporan kuartal sudah siap di VZ Sheets.',
            sentAt: '2026-04-12T08:00:00.000Z',
          },
        ],
      },
      {
        id: 'ch-exec',
        name: '#eksekutif',
        topic: 'Koordinasi pimpinan',
        messages: [],
      },
    ],
  };

  const shared = shareMessageToChannelInRoom({
    chatData,
    sourceChannelId: 'ch-general',
    messageId: 'msg-1',
    targetChannelId: 'ch-exec',
    actor: { name: 'Raka', email: 'raka@vz.gay' },
    comment: 'Diteruskan untuk bahan rapat sore ini.',
    canPostInChannel: (chId) => chId === 'ch-exec',
  });

  assert.equal(shared.ok, true);
  if (shared.ok) {
    const targetCh = shared.nextChatData.channels.find((c) => c.id === 'ch-exec')!;
    assert.equal(targetCh.messages.length, 1);
    const forwarded = targetCh.messages[0];
    assert.equal(forwarded.text, 'Laporan kuartal sudah siap di VZ Sheets.');
    assert.equal(forwarded.sharedFrom?.channelName, '#umum');
    assert.equal(forwarded.sharedFrom?.originalSenderName, 'Dewi');
    assert.equal(forwarded.sharedFrom?.comment, 'Diteruskan untuk bahan rapat sore ini.');
  }

  // Reject sharing to non-existent/external channel or read-only channel
  const denied = shareMessageToChannelInRoom({
    chatData,
    sourceChannelId: 'ch-general',
    messageId: 'msg-1',
    targetChannelId: 'ch-exec',
    actor: { name: 'Raka', email: 'raka@vz.gay' },
    canPostInChannel: () => false,
  });
  assert.equal(denied.ok, false);
});
