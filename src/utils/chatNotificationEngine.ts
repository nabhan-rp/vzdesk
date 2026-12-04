import type {
  ChatChannel,
  ChatChannelNotificationRule,
  ChatData,
  ChatMessage,
  ChatNotificationTriggerMode,
  ChatUserNotificationSettings,
  Language,
} from '../types/desk';

/**
 * Default VZ Chat notification configuration.
 * CRITICAL PRIVACY & UX INVARIANT:
 * - `enabled` and `browserNotifications` MUST default to `false`.
 * - Neither `chat.vz.gay` nor `desk.vz.gay` ever calls `Notification.requestPermission()`
 *   on page load, room open, or background sync. Permission is requested ONLY when the user
 *   explicitly toggles browser notifications inside the VZ Chat Notification Settings modal.
 */
export const DEFAULT_CHAT_NOTIFICATION_SETTINGS: ChatUserNotificationSettings = {
  enabled: false,
  triggerMode: 'all',
  browserNotifications: false,
  soundEnabled: true,
  unreadBadgeEnabled: true,
  hideMessagePreview: false,
  channelRules: {},
  updatedAt: '1970-01-01T00:00:00.000Z',
};

export function getUserNotificationKey(
  user?: { name?: string; email?: string; sub?: string; id?: string } | null
): string {
  const email = (user?.email || '').trim().toLowerCase();
  if (email) return email;
  const sub = (user?.sub || user?.id || '').trim().toLowerCase();
  return sub || 'anonymous';
}

export function normalizeChatUserNotificationSettings(
  raw?: Partial<ChatUserNotificationSettings> | null
): ChatUserNotificationSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_CHAT_NOTIFICATION_SETTINGS, channelRules: {} };
  }
  const triggerMode: ChatNotificationTriggerMode =
    raw.triggerMode === 'mentions' || raw.triggerMode === 'muted' ? raw.triggerMode : 'all';

  const cleanRules: Record<string, ChatChannelNotificationRule> = {};
  if (raw.channelRules && typeof raw.channelRules === 'object') {
    for (const [chId, rule] of Object.entries(raw.channelRules)) {
      if (rule === 'all' || rule === 'mentions' || rule === 'muted' || rule === 'default') {
        cleanRules[chId] = rule;
      }
    }
  }

  return {
    enabled: Boolean(raw.enabled),
    triggerMode,
    browserNotifications: Boolean(raw.browserNotifications),
    soundEnabled: raw.soundEnabled !== undefined ? Boolean(raw.soundEnabled) : true,
    unreadBadgeEnabled:
      raw.unreadBadgeEnabled !== undefined ? Boolean(raw.unreadBadgeEnabled) : true,
    hideMessagePreview: Boolean(raw.hideMessagePreview),
    channelRules: cleanRules,
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt
        ? raw.updatedAt
        : DEFAULT_CHAT_NOTIFICATION_SETTINGS.updatedAt,
  };
}

export function getUserChatNotificationSettings(
  chatData?: ChatData | null,
  user?: { name?: string; email?: string; sub?: string; id?: string } | null
): ChatUserNotificationSettings {
  const key = getUserNotificationKey(user);
  const raw = chatData?.notificationSettingsByUser?.[key];
  return normalizeChatUserNotificationSettings(raw);
}

export function updateUserChatNotificationSettings(
  chatData: ChatData,
  user: { name?: string; email?: string; sub?: string; id?: string },
  patch: Partial<ChatUserNotificationSettings>,
  nowIso: string = new Date().toISOString()
): ChatData {
  const key = getUserNotificationKey(user);
  const current = getUserChatNotificationSettings(chatData, user);
  const merged = normalizeChatUserNotificationSettings({
    ...current,
    ...patch,
    channelRules: patch.channelRules
      ? { ...current.channelRules, ...patch.channelRules }
      : current.channelRules,
    updatedAt: nowIso,
  });
  return {
    ...chatData,
    notificationSettingsByUser: {
      ...(chatData.notificationSettingsByUser || {}),
      [key]: merged,
    },
  };
}

export function resolveEffectiveChannelTriggerMode(
  settings: ChatUserNotificationSettings,
  channelId: string
): ChatNotificationTriggerMode {
  const override = settings.channelRules?.[channelId];
  if (override && override !== 'default') {
    return override;
  }
  return settings.triggerMode;
}

/**
 * Checks whether a chat message mentions the target user via:
 * - `@email` (e.g. `@admin@vz.gay`)
 * - `@localpart` (e.g. `@admin`)
 * - `@Full Name` or `@FirstName` (case-insensitive, min 2 chars)
 * - `@all`, `@everyone`, `@semua`, `@channel`, `@here`
 */
export function doesMessageMentionUser(
  messageText: string,
  user?: { name?: string; email?: string } | null
): boolean {
  if (!messageText || typeof messageText !== 'string') return false;
  const lower = messageText.toLowerCase();
  if (!lower.includes('@')) return false;

  if (/(?:^|\s)@(?:all|everyone|semua|channel|here)\b/i.test(lower)) {
    return true;
  }

  const email = (user?.email || '').trim().toLowerCase();
  if (email) {
    if (lower.includes(`@${email}`)) return true;
    const localPart = email.split('@')[0]?.trim();
    if (localPart && localPart.length >= 2) {
      const escaped = localPart.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?:^|\\s)@${escaped}\\b`, 'i').test(lower)) {
        return true;
      }
    }
  }

  const name = (user?.name || '').trim().toLowerCase();
  if (name && name.length >= 2) {
    if (lower.includes(`@${name}`)) return true;
    const tokens = name.split(/\s+/).filter((t) => t.length >= 2);
    for (const token of tokens) {
      const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?:^|\\s)@${escaped}\\b`, 'i').test(lower)) {
        return true;
      }
    }
  }

  return false;
}

export interface ChatNotificationDecision {
  shouldAlert: boolean;
  notifyBrowser: boolean;
  playSound: boolean;
  incrementUnread: boolean;
  isMention: boolean;
  effectiveMode: ChatNotificationTriggerMode;
}

export function evaluateIncomingChatMessageNotification(params: {
  message: ChatMessage;
  channelId: string;
  activeChannelId?: string;
  settings: ChatUserNotificationSettings;
  currentUser: { name?: string; email?: string; sub?: string };
  isSenderBlocked?: boolean;
}): ChatNotificationDecision {
  const { message, channelId, activeChannelId, settings, currentUser, isSenderBlocked } = params;
  const effectiveMode = resolveEffectiveChannelTriggerMode(settings, channelId);

  // Never alert on system notices, deleted tombstones, blocked senders, or own messages
  const senderEmail = (message.senderEmail || '').trim().toLowerCase();
  const callerEmail = (currentUser.email || '').trim().toLowerCase();
  const isOwnMessage = Boolean(callerEmail && senderEmail && callerEmail === senderEmail);

  if (
    message.isSystemNotice ||
    message.isDeleted ||
    isSenderBlocked ||
    isOwnMessage
  ) {
    return {
      shouldAlert: false,
      notifyBrowser: false,
      playSound: false,
      incrementUnread: false,
      isMention: false,
      effectiveMode,
    };
  }

  const isMention = doesMessageMentionUser(message.text, currentUser);
  const isOtherChannel = Boolean(activeChannelId && activeChannelId !== channelId);

  // Unread badge increments for non-muted channels when message arrives in another channel
  const incrementUnread =
    settings.unreadBadgeEnabled && isOtherChannel && effectiveMode !== 'muted';

  if (!settings.enabled || effectiveMode === 'muted') {
    return {
      shouldAlert: false,
      notifyBrowser: false,
      playSound: false,
      incrementUnread,
      isMention,
      effectiveMode,
    };
  }

  const matchesTrigger =
    effectiveMode === 'all' || (effectiveMode === 'mentions' && isMention);

  if (!matchesTrigger) {
    return {
      shouldAlert: false,
      notifyBrowser: false,
      playSound: false,
      incrementUnread,
      isMention,
      effectiveMode,
    };
  }

  return {
    shouldAlert: true,
    notifyBrowser: settings.browserNotifications,
    playSound: settings.soundEnabled,
    incrementUnread,
    isMention,
    effectiveMode,
  };
}

export function formatChatNotificationPayload(params: {
  message: ChatMessage;
  channelName: string;
  roomTitle: string;
  settings: ChatUserNotificationSettings;
  lang: Language;
}): { title: string; body: string; tag: string } {
  const { message, channelName, roomTitle, settings, lang } = params;
  const isId = lang === 'id';
  const cleanChannel = channelName.startsWith('#') ? channelName : `#${channelName}`;

  if (settings.hideMessagePreview) {
    return {
      title: `VZ Chat · ${cleanChannel}`,
      body: isId
        ? `Pesan baru diterima di ${cleanChannel} (${roomTitle}). Isi pesan disembunyikan untuk privasi.`
        : `New message received in ${cleanChannel} (${roomTitle}). Message preview hidden for privacy.`,
      tag: `vz-chat-${cleanChannel}`,
    };
  }

  const rawText = (message.text || '').replace(/\s+/g, ' ').trim();
  const hasAttachments = (message.attachments?.length || 0) > 0;
  const preview =
    rawText.length > 110
      ? `${rawText.slice(0, 107)}...`
      : rawText ||
        (hasAttachments
          ? isId
            ? '[Lampiran Gambar/Berkas]'
            : '[Image/File Attachment]'
          : '');

  return {
    title: `${message.senderName} di ${cleanChannel} · ${roomTitle}`,
    body: preview,
    tag: `vz-chat-${cleanChannel}-${message.id}`,
  };
}

/**
 * Plays a gentle two-tone chime via Web Audio API without loading external audio files.
 * Safe no-op in non-browser or restricted environments.
 */
export function playChatNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now); // D5
    osc.frequency.setValueAtTime(880, now + 0.08); // A5
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 350);
  } catch {
    // Ignore audio context autoplay restrictions
  }
}

// ============================================================================
// Intra-Room Cross-Channel Message Sharing (Bagikan Pesan Antar Kanal 1 Room)
// ============================================================================

export function shareMessageToChannelInRoom(params: {
  chatData: ChatData;
  sourceChannelId: string;
  messageId: string;
  targetChannelId: string;
  actor: { name: string; email: string };
  comment?: string;
  canPostInChannel?: (channelId: string) => boolean;
  nowIso?: string;
}):
  | {
      ok: true;
      nextChatData: ChatData;
      sharedMessage: ChatMessage;
      targetChannel: ChatChannel;
      sourceChannel: ChatChannel;
    }
  | {
      ok: false;
      errorId: string;
      errorEn: string;
    } {
  const {
    chatData,
    sourceChannelId,
    messageId,
    targetChannelId,
    actor,
    comment,
    canPostInChannel,
    nowIso = new Date().toISOString(),
  } = params;

  const sourceChannel = chatData.channels.find((c) => c.id === sourceChannelId);
  if (!sourceChannel) {
    return {
      ok: false,
      errorId: 'Kanal asal tidak ditemukan di ruang obrolan ini.',
      errorEn: 'Source channel not found in this chat room.',
    };
  }

  const targetChannel = chatData.channels.find((c) => c.id === targetChannelId);
  if (!targetChannel) {
    return {
      ok: false,
      errorId: 'Kanal tujuan tidak ditemukan. Pesan hanya dapat dibagikan ke kanal di dalam ruang obrolan yang sama.',
      errorEn: 'Target channel not found. Messages can only be shared to channels within the same chat room.',
    };
  }

  if (canPostInChannel && !canPostInChannel(targetChannel.id)) {
    return {
      ok: false,
      errorId: `Anda tidak memiliki izin mengirim pesan di kanal ${targetChannel.name}.`,
      errorEn: `You do not have permission to post in channel ${targetChannel.name}.`,
    };
  }

  const sourceMessage = sourceChannel.messages.find((m) => m.id === messageId);
  if (!sourceMessage || sourceMessage.isDeleted || sourceMessage.isSystemNotice) {
    return {
      ok: false,
      errorId: 'Pesan tidak dapat dibagikan karena telah dihapus atau merupakan catatan sistem.',
      errorEn: 'Message cannot be shared because it was deleted or is a system notice.',
    };
  }

  const legacySender = (sourceMessage as unknown as { sender?: string }).sender;
  const fallbackSenderName =
    sourceMessage.sharedFrom?.originalSenderName ||
    sourceMessage.senderName ||
    legacySender ||
    sourceMessage.senderEmail ||
    'Anggota';

  const cleanComment = (comment || '').trim();
  const sharedMessage: ChatMessage = {
    id: `msg-shr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    senderName: actor.name,
    senderEmail: actor.email,
    text: sourceMessage.text,
    sentAt: nowIso,
    attachments: sourceMessage.attachments
      ? sourceMessage.attachments.map((att) => ({ ...att }))
      : undefined,
    sharedFrom: {
      channelId: sourceChannel.id,
      channelName: sourceChannel.name,
      originalMessageId: sourceMessage.id,
      originalSenderName: fallbackSenderName,
      originalSenderEmail:
        sourceMessage.sharedFrom?.originalSenderEmail || sourceMessage.senderEmail,
      originalSentAt: sourceMessage.sharedFrom?.originalSentAt || sourceMessage.sentAt,
      sharedByName: actor.name,
      sharedByEmail: actor.email,
      comment: cleanComment || undefined,
    },
  };

  const nextChannels = chatData.channels.map((ch) =>
    ch.id === targetChannel.id ? { ...ch, messages: [...ch.messages, sharedMessage] } : ch
  );

  return {
    ok: true,
    nextChatData: {
      ...chatData,
      channels: nextChannels,
    },
    sharedMessage,
    targetChannel,
    sourceChannel,
  };
}
