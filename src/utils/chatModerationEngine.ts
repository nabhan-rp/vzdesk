import type { ChatChannel, ChatMessage, ChatRoleTier, Language } from '../types/desk';

export const CHAT_TOMBSTONE_CREATOR_ID = 'Pesan ini telah dihapus oleh pembuat ruang chat';
export const CHAT_TOMBSTONE_CREATOR_EN = 'This message was deleted by the chat room creator';
export const CHAT_TOMBSTONE_ROOM_ADMIN_ID = 'Pesan ini telah dihapus oleh Admin Ruangan';
export const CHAT_TOMBSTONE_ROOM_ADMIN_EN = 'This message was deleted by a Room Admin';
export const CHAT_TOMBSTONE_CHANNEL_ADMIN_ID = 'Pesan ini telah dihapus oleh Admin Kanal';
export const CHAT_TOMBSTONE_CHANNEL_ADMIN_EN = 'This message was deleted by a Channel Admin';
export const CHAT_TOMBSTONE_SENDER_ID = 'Pesan ini telah dihapus';
export const CHAT_TOMBSTONE_SENDER_EN = 'This message was deleted';
export const CHAT_HISTORY_CLEARED_ID = 'Log/riwayat pesan telah dihapus';
export const CHAT_HISTORY_CLEARED_EN = 'Message log/history has been cleared';

export function normalizeEmailKey(email?: string | null): string {
  return String(email || '').trim().toLowerCase();
}

export function canUserDeleteChatMessage(params: {
  message: ChatMessage;
  actorEmail?: string | null;
  actorName?: string | null;
  isRoomCreator: boolean;
  actorRole?: ChatRoleTier;
}): boolean {
  const { message, actorEmail, actorName, isRoomCreator, actorRole } = params;
  if (message.isDeleted || message.isSystemNotice) return false;
  if (
    isRoomCreator ||
    actorRole === 'owner' ||
    actorRole === 'room_admin' ||
    actorRole === 'channel_admin'
  ) {
    return true;
  }
  const normalizedActor = normalizeEmailKey(actorEmail);
  const normalizedSender = normalizeEmailKey(message.senderEmail);
  if (normalizedActor && normalizedSender && normalizedActor === normalizedSender) {
    return true;
  }
  if (
    !normalizedActor &&
    actorName &&
    message.senderName &&
    actorName.trim().toLowerCase() === message.senderName.trim().toLowerCase()
  ) {
    return true;
  }
  return false;
}

export function getChatTombstoneText(message: ChatMessage, lang: Language = 'id'): string {
  if (message.deletedByRole === 'creator') {
    return lang === 'id' ? CHAT_TOMBSTONE_CREATOR_ID : CHAT_TOMBSTONE_CREATOR_EN;
  }
  if (message.deletedByRole === 'room_admin') {
    return lang === 'id' ? CHAT_TOMBSTONE_ROOM_ADMIN_ID : CHAT_TOMBSTONE_ROOM_ADMIN_EN;
  }
  if (message.deletedByRole === 'channel_admin') {
    return lang === 'id' ? CHAT_TOMBSTONE_CHANNEL_ADMIN_ID : CHAT_TOMBSTONE_CHANNEL_ADMIN_EN;
  }
  return lang === 'id' ? CHAT_TOMBSTONE_SENDER_ID : CHAT_TOMBSTONE_SENDER_EN;
}

/**
 * Scrub selected messages in a channel with zero zombie data:
 * removes original plaintext, attachedDocId, and media attachments, leaving only
 * the role-based tombstone metadata.
 */
export function scrubChatMessagesInChannel(params: {
  channel: ChatChannel;
  messageIds: string[];
  actorEmail?: string | null;
  actorName?: string | null;
  isRoomCreator: boolean;
  actorRole?: ChatRoleTier;
  nowIso?: string;
}): {
  updatedChannel: ChatChannel;
  deletedCount: number;
  skippedCount: number;
  deletedIds: string[];
} {
  const { channel, messageIds, actorEmail, actorName, isRoomCreator, actorRole } = params;
  const nowIso = params.nowIso || new Date().toISOString();
  const targetSet = new Set(messageIds);
  const deletedIds: string[] = [];
  let skippedCount = 0;

  const nextMessages = channel.messages.map((msg) => {
    if (!targetSet.has(msg.id)) return msg;
    const allowed = canUserDeleteChatMessage({
      message: msg,
      actorEmail,
      actorName,
      isRoomCreator,
      actorRole,
    });
    if (!allowed) {
      skippedCount += 1;
      return msg;
    }
    const isOwnMessage =
      normalizeEmailKey(actorEmail) !== '' &&
      normalizeEmailKey(actorEmail) === normalizeEmailKey(msg.senderEmail);
    let deletedByRole: 'creator' | 'room_admin' | 'channel_admin' | 'sender' = 'sender';
    if (isRoomCreator || actorRole === 'owner') {
      deletedByRole = 'creator';
    } else if (!isOwnMessage && actorRole === 'room_admin') {
      deletedByRole = 'room_admin';
    } else if (!isOwnMessage && actorRole === 'channel_admin') {
      deletedByRole = 'channel_admin';
    }
    deletedIds.push(msg.id);
    // Permanently scrub original payload & attachments so zero zombie data remains
    const scrubbed: ChatMessage = {
      id: msg.id,
      senderName: msg.senderName,
      senderEmail: msg.senderEmail,
      text: '',
      sentAt: msg.sentAt,
      isDeleted: true,
      deletedByRole,
      deletedAt: nowIso,
    };
    return scrubbed;
  });

  return {
    updatedChannel: {
      ...channel,
      messages: nextMessages,
    },
    deletedCount: deletedIds.length,
    skippedCount,
    deletedIds,
  };
}

/**
 * Creator / Room Admin / Channel Admin global history wipe (Telegram-style):
 * Permanently removes all message records in the channel (0 tombstones, 0 zombie data)
 * and leaves exactly 1 flat unbubbled system notice row.
 */
export function purgeAllChatChannelHistory(params: {
  channel: ChatChannel;
  isRoomCreator: boolean;
  actorRole?: ChatRoleTier;
  nowIso?: string;
}): {
  allowed: boolean;
  updatedChannel: ChatChannel;
  removedCount: number;
} {
  const canPurge =
    params.isRoomCreator ||
    params.actorRole === 'owner' ||
    params.actorRole === 'room_admin' ||
    params.actorRole === 'channel_admin';
  if (!canPurge) {
    return {
      allowed: false,
      updatedChannel: params.channel,
      removedCount: 0,
    };
  }
  const nowIso = params.nowIso || new Date().toISOString();
  const removedCount = params.channel.messages.filter((m) => !m.isSystemNotice).length;
  const notice: ChatMessage = {
    id: `sys-cleared-${Date.now()}`,
    senderName: 'System',
    senderEmail: 'system@vz.gay',
    text: CHAT_HISTORY_CLEARED_ID,
    sentAt: nowIso,
    isSystemNotice: true,
    systemNoticeType: 'history_cleared',
  };
  return {
    allowed: true,
    updatedChannel: {
      ...params.channel,
      messages: [notice],
    },
    removedCount,
  };
}

export function getLocalChatClearStorageKey(docId: string, channelId: string): string {
  return `vz_chat_local_cleared_v1:${docId}:${channelId}`;
}

export function getLocalClearedAt(docId: string, channelId: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(getLocalChatClearStorageKey(docId, channelId));
  } catch {
    return null;
  }
}

export function markChatHistoryLocallyCleared(docId: string, channelId: string, iso = new Date().toISOString()): string {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(getLocalChatClearStorageKey(docId, channelId), iso);
    } catch {
      // ignore storage errors
    }
  }
  return iso;
}

export function clearLocalChatClearedMarker(docId: string, channelId: string): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(getLocalChatClearStorageKey(docId, channelId));
    } catch {
      // ignore storage errors
    }
  }
}

/**
 * Filter messages visible on this device when user cleared local history.
 * Only messages sent AFTER localClearedAt are shown until user clicks "Unduh Pesan dari Cloud".
 */
export function filterMessagesForLocalClear(
  messages: ChatMessage[],
  localClearedAt: string | null
): { visibleMessages: ChatMessage[]; hiddenCount: number } {
  if (!localClearedAt) {
    return { visibleMessages: messages, hiddenCount: 0 };
  }
  const cutoffMs = Date.parse(localClearedAt);
  if (!Number.isFinite(cutoffMs)) {
    return { visibleMessages: messages, hiddenCount: 0 };
  }
  const visibleMessages: ChatMessage[] = [];
  let hiddenCount = 0;
  for (const msg of messages) {
    const msgMs = Date.parse(msg.sentAt);
    if (Number.isFinite(msgMs) && msgMs > cutoffMs) {
      visibleMessages.push(msg);
    } else {
      hiddenCount += 1;
    }
  }
  return { visibleMessages, hiddenCount };
}
