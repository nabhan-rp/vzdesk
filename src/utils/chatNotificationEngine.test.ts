import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChatData, ChatMessage, DeskDocument } from '../types/desk';
import {
  applyMentionCandidateToText,
  buildChatMentionCandidates,
  canUserManageChannelRbac,
  canUserManageRoomRbac,
  canUserModerateChannel,
  canUserTriggerMassMention,
  DEFAULT_CHAT_NOTIFICATION_SETTINGS,
  doesMessageMentionUser,
  evaluateIncomingChatMessageNotification,
  extractActiveMentionQuery,
  filterChatMentionCandidates,
  formatChatNotificationPayload,
  getChatRbacPolicy,
  getUserChatNotificationSettings,
  resolveEffectiveChannelTriggerMode,
  resolveEffectiveMassMentionPolicy,
  resolveUserChatRole,
  shareMessageToChannelInRoom,
  splitTextWithMentionHighlights,
  updateChatRbacPolicy,
  updateUserChatNotificationSettings,
  validateChatMessageMentions,
  validateIncomingChatPatchMentions,
} from './chatNotificationEngine';
import {
  canUserDeleteChatMessage,
  getChatTombstoneText,
  purgeAllChatChannelHistory,
  scrubChatMessagesInChannel,
} from './chatModerationEngine';
import {
  filterChatDocForCaller,
  mergeChannelScopedChatUpdate,
  resolveChatAccessForCaller,
} from './commChannelAccess';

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

test('Hierarchical RBAC resolves Owner, Room Admin, Channel Admin, and Member with mass-mention overrides', () => {
  let chatData: ChatData = {
    channels: [
      { id: 'ch-umum', name: '#umum', topic: 'Umum', messages: [] },
      { id: 'ch-pengumuman', name: '#pengumuman', topic: 'Resmi', messages: [] },
    ],
  };

  chatData = updateChatRbacPolicy(chatData, {
    roomAdminEmails: ['ketua@vz.gay'],
    channelAdminEmailsByChannel: {
      'ch-pengumuman': ['mod.ann@vz.gay'],
    },
    massMentionPolicy: 'admins_only',
    channelMassMentionPolicy: {
      'ch-umum': 'all_members',
    },
  });

  const ownerEmail = 'owner@vz.gay';
  assert.equal(
    resolveUserChatRole({ chatData, channelId: 'ch-pengumuman', userEmail: ownerEmail, ownerEmail }),
    'owner'
  );
  assert.equal(
    resolveUserChatRole({ chatData, channelId: 'ch-pengumuman', userEmail: 'ketua@vz.gay', ownerEmail }),
    'room_admin'
  );
  assert.equal(
    resolveUserChatRole({ chatData, channelId: 'ch-pengumuman', userEmail: 'mod.ann@vz.gay', ownerEmail }),
    'channel_admin'
  );
  // Channel admin in #pengumuman is a regular member in #umum
  assert.equal(
    resolveUserChatRole({ chatData, channelId: 'ch-umum', userEmail: 'mod.ann@vz.gay', ownerEmail }),
    'member'
  );

  assert.equal(canUserManageRoomRbac('room_admin'), true);
  assert.equal(canUserManageRoomRbac('channel_admin'), false);
  assert.equal(canUserManageChannelRbac('channel_admin'), true);
  assert.equal(canUserModerateChannel('channel_admin'), true);
  assert.equal(canUserModerateChannel('member'), false);

  assert.equal(resolveEffectiveMassMentionPolicy(chatData, 'ch-pengumuman'), 'admins_only');
  assert.equal(resolveEffectiveMassMentionPolicy(chatData, 'ch-umum'), 'all_members');

  // Regular member blocked from @semua in #pengumuman (admins_only)
  const memberBlocked = validateChatMessageMentions({
    text: 'Halo @semua tolong baca ini!',
    chatData,
    channelId: 'ch-pengumuman',
    userEmail: 'member@vz.gay',
    ownerEmail,
  });
  assert.equal(memberBlocked.ok, false);

  // Regular member allowed to use individual @mention in #pengumuman
  const memberIndividual = validateChatMessageMentions({
    text: 'Halo @ketua mohon dicek',
    chatData,
    channelId: 'ch-pengumuman',
    userEmail: 'member@vz.gay',
    ownerEmail,
  });
  assert.equal(memberIndividual.ok, true);

  // Channel Admin allowed @semua in #pengumuman
  const chAdminAllowed = validateChatMessageMentions({
    text: 'Pengumuman penting @semua!',
    chatData,
    channelId: 'ch-pengumuman',
    userEmail: 'mod.ann@vz.gay',
    ownerEmail,
  });
  assert.equal(chAdminAllowed.ok, true);

  // Regular member allowed @semua in #umum due to per-channel override
  const memberInUmum = validateChatMessageMentions({
    text: 'Hai @semua ayo makan siang',
    chatData,
    channelId: 'ch-umum',
    userEmail: 'member@vz.gay',
    ownerEmail,
  });
  assert.equal(memberInUmum.ok, true);

  // Server patch validator blocks newly added unauthorized @all message
  const badPatch: ChatData = {
    ...chatData,
    channels: chatData.channels.map((ch) =>
      ch.id === 'ch-pengumuman'
        ? {
            ...ch,
            messages: [
              {
                id: 'msg-bad',
                senderName: 'Member',
                senderEmail: 'member@vz.gay',
                text: 'Spam @all sekarang!',
                sentAt: '2026-04-12T10:00:00.000Z',
              },
            ],
          }
        : ch
    ),
  };
  const patchCheck = validateIncomingChatPatchMentions({
    existingChatData: chatData,
    incomingChatData: badPatch,
    userEmail: 'member@vz.gay',
    ownerEmail,
  });
  assert.equal(patchCheck.ok, false);
});

test('evaluateIncomingChatMessageNotification ignores unauthorized @semua when admins_only and sets incrementMentionBadge', () => {
  const chatData = updateChatRbacPolicy(
    {
      channels: [{ id: 'ch-ann', name: '#pengumuman', topic: '', messages: [] }],
    },
    {
      roomAdminEmails: ['admin@vz.gay'],
      massMentionPolicy: 'admins_only',
    }
  );
  const currentUser = { name: 'Rina', email: 'rina@vz.gay' };
  const mentionSettings = {
    ...DEFAULT_CHAT_NOTIFICATION_SETTINGS,
    enabled: true,
    triggerMode: 'mentions' as const,
    unreadBadgeEnabled: true,
  };

  // Unauthorized regular member trying to trigger @semua must NOT alert or set mention badge
  const unauthMsg: ChatMessage = {
    id: 'm-unauth',
    senderName: 'Tamu',
    senderEmail: 'guest@chat.vz.gay',
    text: 'Halo @semua cek ini',
    sentAt: '2026-04-12T10:00:00.000Z',
  };
  const resUnauth = evaluateIncomingChatMessageNotification({
    message: unauthMsg,
    channelId: 'ch-ann',
    activeChannelId: 'ch-other',
    settings: mentionSettings,
    currentUser,
    chatData,
    ownerEmail: 'owner@vz.gay',
  });
  assert.equal(resUnauth.shouldAlert, false);
  assert.equal(resUnauth.isMention, false);
  assert.equal(resUnauth.incrementMentionBadge, false);

  // Authorized Room Admin sending @semua MUST alert and increment unread mention badge
  const authMsg: ChatMessage = {
    id: 'm-auth',
    senderName: 'Admin',
    senderEmail: 'admin@vz.gay',
    text: 'Rapat dimulai @semua',
    sentAt: '2026-04-12T10:01:00.000Z',
  };
  const resAuth = evaluateIncomingChatMessageNotification({
    message: authMsg,
    channelId: 'ch-ann',
    activeChannelId: 'ch-other',
    settings: mentionSettings,
    currentUser,
    chatData,
    ownerEmail: 'owner@vz.gay',
  });
  assert.equal(resAuth.shouldAlert, true);
  assert.equal(resAuth.isMention, true);
  assert.equal(resAuth.incrementMentionBadge, true);
});

test('Autocomplete helpers extract @query, filter candidates, apply insertText, and highlight mention tokens', () => {
  const chatData = updateChatRbacPolicy(
    {
      channels: [
        {
          id: 'ch-1',
          name: '#umum',
          topic: 'Diskusi',
          messages: [
            {
              id: 'm1',
              senderName: 'Siti Rahma',
              senderEmail: 'siti.r@vz.gay',
              text: 'Halo semuanya',
              sentAt: '2026-04-12T09:00:00.000Z',
            },
          ],
        },
      ],
    },
    { massMentionPolicy: 'admins_only' }
  );

  const candidates = buildChatMentionCandidates({
    doc: {
      ownerName: 'Nabhan',
      ownerEmail: 'nabhan@vz.gay',
      sharing: {
        visibility: 'private',
        allowedEmails: [],
        allowedGroupIds: [],
        unlistedToken: '',
        unlistedRole: 'viewer',
        unlistedCanEdit: false,
      },
      chatData,
    },
    channelId: 'ch-1',
    currentUser: { name: 'Tamu', email: '' },
    lang: 'id',
  });

  const semuaCand = candidates.find((c) => c.handle === 'semua');
  assert.ok(semuaCand);
  assert.equal(semuaCand?.restricted, true, 'Guest must see @semua marked restricted');

  const query = extractActiveMentionQuery('Halo @sit');
  assert.deepEqual(query, { start: 5, end: 9, query: 'sit' });

  const filtered = filterChatMentionCandidates(candidates, query!.query);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].handle, 'siti.r');

  const applied = applyMentionCandidateToText('Halo @sit', query!, filtered[0].insertText);
  assert.equal(applied.nextText, 'Halo @siti.r ');

  const segments = splitTextWithMentionHighlights(
    'Halo @siti.r dan @nabhan serta @semua!',
    { name: 'Siti Rahma', email: 'siti.r@vz.gay' },
    { allowMassMention: true }
  );
  assert.equal(segments.some((s) => s.text === '@siti.r' && s.kind === 'mention_self'), true);
  assert.equal(segments.some((s) => s.text === '@nabhan' && s.kind === 'mention_other'), true);
  assert.equal(segments.some((s) => s.text === '@semua' && s.kind === 'mention_mass'), true);
});

test('mergeChannelScopedChatUpdate blocks non-admin RBAC escalation and filterChatDocForCaller hides other channel RBAC maps', () => {
  const existing: ChatData = updateChatRbacPolicy(
    {
      channels: [
        { id: 'ch-pub', name: '#publik', topic: '', messages: [] },
        { id: 'ch-secret', name: '#rahasia', topic: '', messages: [] },
      ],
    },
    {
      roomAdminEmails: ['admin@vz.gay'],
      channelAdminEmailsByChannel: {
        'ch-pub': ['mod.pub@vz.gay'],
        'ch-secret': ['mod.secret@vz.gay'],
      },
      massMentionPolicy: 'admins_only',
    }
  );

  // Regular member attempts to promote themselves to roomAdminEmails -> must be ignored!
  const maliciousPatch: ChatData = {
    ...existing,
    rbacPolicy: {
      roomAdminEmails: ['admin@vz.gay', 'hacker@vz.gay'],
      channelAdminEmailsByChannel: { 'ch-pub': ['hacker@vz.gay'] },
      massMentionPolicy: 'all_members',
      channelMassMentionPolicy: { 'ch-pub': 'all_members' },
      updatedAt: '2026-04-12T12:00:00.000Z',
    },
  };
  const access = resolveChatAccessForCaller(
    {
      id: 'doc-1',
      type: 'chat',
      title: 'Room',
      ownerName: 'Owner',
      ownerEmail: 'owner@vz.gay',
      sharing: { visibility: 'private', allowedEmails: [], unlistedRole: 'viewer' },
      chatData: existing,
    } as unknown as DeskDocument,
    { isOwner: false, callerEmail: 'hacker@vz.gay', hasFullRoomViaGroupOrBucket: true, roomGroupRole: 'editor' }
  );
  const mergedForMember = mergeChannelScopedChatUpdate(existing, maliciousPatch, access, {
    actorEmail: 'hacker@vz.gay',
    isOwner: false,
    ownerEmail: 'owner@vz.gay',
  });
  const policyAfterMember = getChatRbacPolicy(mergedForMember);
  assert.deepEqual(policyAfterMember.roomAdminEmails, ['admin@vz.gay']);
  assert.equal(policyAfterMember.massMentionPolicy, 'admins_only');

  // Channel Admin of ch-pub can update ch-pub's mass mention policy, but NOT roomAdminEmails
  const modPatch: ChatData = {
    ...existing,
    rbacPolicy: {
      ...getChatRbacPolicy(existing),
      roomAdminEmails: ['admin@vz.gay', 'mod.pub@vz.gay'],
      channelMassMentionPolicy: { 'ch-pub': 'all_members', 'ch-secret': 'all_members' },
    },
  };
  const mergedForMod = mergeChannelScopedChatUpdate(existing, modPatch, access, {
    actorEmail: 'mod.pub@vz.gay',
    isOwner: false,
    ownerEmail: 'owner@vz.gay',
  });
  const policyAfterMod = getChatRbacPolicy(mergedForMod);
  assert.deepEqual(policyAfterMod.roomAdminEmails, ['admin@vz.gay']);
  assert.equal(policyAfterMod.channelMassMentionPolicy['ch-pub'], 'all_members');
  assert.equal(policyAfterMod.channelMassMentionPolicy['ch-secret'], undefined);

  // Scoped filter must strip ch-secret from rbacPolicy maps
  const scopedAccess = {
    hasAccess: true,
    hasRoomAccess: false,
    isFullRoomAccess: false,
    isChannelRestricted: true,
    allowedChannelIds: ['ch-pub'],
    channelRoles: { 'ch-pub': 'post' as const },
    canShareChannels: false,
    canManageRoomSharing: false,
  };
  const filteredDoc = filterChatDocForCaller(
    {
      id: 'doc-1',
      type: 'chat',
      title: 'Room',
      ownerName: 'Owner',
      ownerEmail: 'owner@vz.gay',
      sharing: { visibility: 'private', allowedEmails: [], unlistedRole: 'viewer' },
      chatData: existing,
    } as unknown as DeskDocument,
    scopedAccess
  );
  assert.equal(filteredDoc.chatData?.rbacPolicy?.channelAdminEmailsByChannel['ch-secret'], undefined);
  assert.deepEqual(filteredDoc.chatData?.rbacPolicy?.channelAdminEmailsByChannel['ch-pub'], [
    'mod.pub@vz.gay',
  ]);
});

test('Room Admin and Channel Admin can moderate/delete messages and purge channel history with distinct tombstones', () => {
  const msg: ChatMessage = {
    id: 'm-user',
    senderName: 'Peserta',
    senderEmail: 'member@vz.gay',
    text: 'Pesan sensitif',
    sentAt: '2026-04-12T10:00:00.000Z',
  };
  const channel = { id: 'ch-1', name: '#umum', topic: '', messages: [msg] };

  assert.equal(
    canUserDeleteChatMessage({
      message: msg,
      actorEmail: 'mod@vz.gay',
      isRoomCreator: false,
      actorRole: 'channel_admin',
    }),
    true
  );

  const scrubbed = scrubChatMessagesInChannel({
    channel,
    messageIds: ['m-user'],
    actorEmail: 'mod@vz.gay',
    isRoomCreator: false,
    actorRole: 'channel_admin',
  });
  assert.equal(scrubbed.deletedCount, 1);
  assert.equal(scrubbed.updatedChannel.messages[0].deletedByRole, 'channel_admin');
  assert.ok(getChatTombstoneText(scrubbed.updatedChannel.messages[0], 'id').includes('Admin Kanal'));

  const purged = purgeAllChatChannelHistory({
    channel,
    isRoomCreator: false,
    actorRole: 'room_admin',
  });
  assert.equal(purged.allowed, true);
  assert.equal(purged.removedCount, 1);
});

