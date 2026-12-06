import type {
  ChatChannel,
  ChatChannelMassMentionRule,
  ChatChannelNotificationRule,
  ChatData,
  ChatMassMentionPolicy,
  ChatMessage,
  ChatNotificationTriggerMode,
  ChatRbacPolicy,
  ChatRoleTier,
  ChatUserNotificationSettings,
  DeskDocument,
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

// ============================================================================
// Hierarchical RBAC (Room Admin / Channel Admin) & @semua Mass-Mention Policy
// Adopts WhatsApp Community Admin + Group Admin / Discord / MS Teams roles
// ============================================================================

export const DEFAULT_CHAT_RBAC_POLICY: ChatRbacPolicy = {
  roomAdminEmails: [],
  channelAdminEmailsByChannel: {},
  massMentionPolicy: 'all_members',
  channelMassMentionPolicy: {},
  updatedAt: '1970-01-01T00:00:00.000Z',
};

const EMAIL_NORM_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeAdminEmailList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const norm = item.trim().toLowerCase();
    if (!norm || !EMAIL_NORM_REGEX.test(norm) || seen.has(norm)) continue;
    seen.add(norm);
    out.push(norm);
  }
  return out;
}

export function normalizeChatRbacPolicy(
  raw?: Partial<ChatRbacPolicy> | null
): ChatRbacPolicy {
  if (!raw || typeof raw !== 'object') {
    return {
      roomAdminEmails: [],
      channelAdminEmailsByChannel: {},
      massMentionPolicy: 'all_members',
      channelMassMentionPolicy: {},
      updatedAt: DEFAULT_CHAT_RBAC_POLICY.updatedAt,
    };
  }

  const roomAdminEmails = normalizeAdminEmailList(raw.roomAdminEmails);
  const channelAdminEmailsByChannel: Record<string, string[]> = {};
  if (raw.channelAdminEmailsByChannel && typeof raw.channelAdminEmailsByChannel === 'object') {
    for (const [chId, list] of Object.entries(raw.channelAdminEmailsByChannel)) {
      const cleanList = normalizeAdminEmailList(list);
      if (chId && cleanList.length > 0) {
        channelAdminEmailsByChannel[chId] = cleanList;
      }
    }
  }

  const massMentionPolicy: ChatMassMentionPolicy =
    raw.massMentionPolicy === 'admins_only' ? 'admins_only' : 'all_members';

  const channelMassMentionPolicy: Record<string, ChatChannelMassMentionRule> = {};
  if (raw.channelMassMentionPolicy && typeof raw.channelMassMentionPolicy === 'object') {
    for (const [chId, rule] of Object.entries(raw.channelMassMentionPolicy)) {
      if (chId && (rule === 'default' || rule === 'all_members' || rule === 'admins_only')) {
        channelMassMentionPolicy[chId] = rule;
      }
    }
  }

  return {
    roomAdminEmails,
    channelAdminEmailsByChannel,
    massMentionPolicy,
    channelMassMentionPolicy,
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt
        ? raw.updatedAt
        : DEFAULT_CHAT_RBAC_POLICY.updatedAt,
  };
}

export function getChatRbacPolicy(chatData?: ChatData | null): ChatRbacPolicy {
  return normalizeChatRbacPolicy(chatData?.rbacPolicy);
}

export function updateChatRbacPolicy(
  chatData: ChatData,
  patch: Partial<ChatRbacPolicy>,
  nowIso: string = new Date().toISOString()
): ChatData {
  const current = getChatRbacPolicy(chatData);
  const merged = normalizeChatRbacPolicy({
    ...current,
    ...patch,
    channelAdminEmailsByChannel: patch.channelAdminEmailsByChannel
      ? { ...current.channelAdminEmailsByChannel, ...patch.channelAdminEmailsByChannel }
      : current.channelAdminEmailsByChannel,
    channelMassMentionPolicy: patch.channelMassMentionPolicy
      ? { ...current.channelMassMentionPolicy, ...patch.channelMassMentionPolicy }
      : current.channelMassMentionPolicy,
    updatedAt: nowIso,
  });
  return {
    ...chatData,
    rbacPolicy: merged,
  };
}

export function resolveUserChatRole(params: {
  chatData?: ChatData | null;
  channelId?: string;
  userEmail?: string | null;
  isRoomCreator?: boolean;
  ownerEmail?: string | null;
}): ChatRoleTier {
  const { chatData, channelId, userEmail, isRoomCreator, ownerEmail } = params;
  const email = (userEmail || '').trim().toLowerCase();
  const ownerNorm = (ownerEmail || '').trim().toLowerCase();
  if (isRoomCreator || (email && ownerNorm && email === ownerNorm)) {
    return 'owner';
  }
  if (!email) return 'member';
  const policy = getChatRbacPolicy(chatData);
  if (policy.roomAdminEmails.includes(email)) {
    return 'room_admin';
  }
  if (channelId && (policy.channelAdminEmailsByChannel[channelId] || []).includes(email)) {
    return 'channel_admin';
  }
  return 'member';
}

export function getChatRoleLabel(role: ChatRoleTier, lang: Language = 'id'): string {
  const isId = lang === 'id';
  if (role === 'owner') return isId ? 'Pemilik Ruang' : 'Room Owner';
  if (role === 'room_admin') return isId ? 'Admin Ruangan' : 'Room Admin';
  if (role === 'channel_admin') return isId ? 'Admin Kanal' : 'Channel Admin';
  return isId ? 'Anggota' : 'Member';
}

export function canUserManageRoomRbac(role: ChatRoleTier): boolean {
  return role === 'owner' || role === 'room_admin';
}

export function canUserManageChannelRbac(role: ChatRoleTier): boolean {
  return role === 'owner' || role === 'room_admin' || role === 'channel_admin';
}

export function canUserModerateChannel(role: ChatRoleTier): boolean {
  return role === 'owner' || role === 'room_admin' || role === 'channel_admin';
}

export function resolveEffectiveMassMentionPolicy(
  chatData?: ChatData | null,
  channelId?: string
): ChatMassMentionPolicy {
  const policy = getChatRbacPolicy(chatData);
  if (channelId) {
    const override = policy.channelMassMentionPolicy[channelId];
    if (override === 'all_members' || override === 'admins_only') {
      return override;
    }
  }
  return policy.massMentionPolicy;
}

export function canUserTriggerMassMention(params: {
  chatData?: ChatData | null;
  channelId?: string;
  userEmail?: string | null;
  isRoomCreator?: boolean;
  ownerEmail?: string | null;
}): boolean {
  const effectivePolicy = resolveEffectiveMassMentionPolicy(params.chatData, params.channelId);
  if (effectivePolicy === 'all_members') return true;
  const role = resolveUserChatRole(params);
  return role === 'owner' || role === 'room_admin' || role === 'channel_admin';
}

export const MASS_MENTION_TOKEN_REGEX =
  /(?:^|[\s(])@(?:all|everyone|semua|channel|here)(?=$|[\s.,!?;:)\]])/i;

export function hasMassMentionToken(messageText: string): boolean {
  if (!messageText || typeof messageText !== 'string') return false;
  return MASS_MENTION_TOKEN_REGEX.test(messageText);
}

export function validateChatMessageMentions(params: {
  text: string;
  chatData?: ChatData | null;
  channelId?: string;
  userEmail?: string | null;
  isRoomCreator?: boolean;
  ownerEmail?: string | null;
  lang?: Language;
}): { ok: true } | { ok: false; error: string; errorId: string; errorEn: string } {
  const { text, chatData, channelId, userEmail, isRoomCreator, ownerEmail, lang = 'id' } = params;
  if (!hasMassMentionToken(text)) return { ok: true };
  const allowed = canUserTriggerMassMention({
    chatData,
    channelId,
    userEmail,
    isRoomCreator,
    ownerEmail,
  });
  if (allowed) return { ok: true };
  const errorId =
    'Hanya Pemilik Ruang, Admin Ruangan, atau Admin Kanal yang diizinkan menggunakan sebutan massal (@semua / @all / @here) di kanal ini.';
  const errorEn =
    'Only the Room Owner, Room Admins, or Channel Admins can use mass mentions (@all / @everyone / @here) in this channel.';
  return {
    ok: false,
    error: lang === 'id' ? errorId : errorEn,
    errorId,
    errorEn,
  };
}

/**
 * Validates any newly added or edited chat messages inside a `chatData` patch
 * against the existing document's RBAC mass-mention policy.
 */
export function validateIncomingChatPatchMentions(params: {
  existingChatData?: ChatData | null;
  incomingChatData?: ChatData | null;
  userEmail?: string | null;
  isRoomCreator?: boolean;
  ownerEmail?: string | null;
  lang?: Language;
}): { ok: true } | { ok: false; error: string; errorId: string; errorEn: string } {
  const { existingChatData, incomingChatData, userEmail, isRoomCreator, ownerEmail, lang = 'id' } =
    params;
  if (!incomingChatData || !Array.isArray(incomingChatData.channels)) {
    return { ok: true };
  }
  const existingChannelMap = new Map<string, Map<string, string>>();
  for (const ch of existingChatData?.channels || []) {
    const msgMap = new Map<string, string>();
    for (const m of ch.messages || []) {
      msgMap.set(m.id, m.text || '');
    }
    existingChannelMap.set(ch.id, msgMap);
  }
  for (const ch of incomingChatData.channels) {
    const prevMsgs = existingChannelMap.get(ch.id);
    for (const m of ch.messages || []) {
      if (m.isSystemNotice || m.isDeleted) continue;
      const prevText = prevMsgs?.get(m.id);
      if (prevText === (m.text || '')) continue;
      const check = validateChatMessageMentions({
        text: m.text || '',
        chatData: existingChatData,
        channelId: ch.id,
        userEmail,
        isRoomCreator,
        ownerEmail,
        lang,
      });
      if (!check.ok) return check;
    }
  }
  return { ok: true };
}


/**
 * Checks whether a chat message mentions the target user via:
 * - `@email` (e.g. `@admin@vz.gay`)
 * - `@localpart` (e.g. `@admin`)
 * - `@Full Name` or `@FirstName` or `@slug_name` (case-insensitive, min 2 chars)
 * - `@all`, `@everyone`, `@semua`, `@channel`, `@here` (when `allowMassMention !== false`)
 */
export function doesMessageMentionUser(
  messageText: string,
  user?: { name?: string; email?: string } | null,
  options?: { allowMassMention?: boolean }
): boolean {
  if (!messageText || typeof messageText !== 'string') return false;
  const lower = messageText.toLowerCase();
  if (!lower.includes('@')) return false;

  const allowMassMention = options?.allowMassMention !== false;
  if (allowMassMention && MASS_MENTION_TOKEN_REGEX.test(lower)) {
    return true;
  }

  const email = (user?.email || '').trim().toLowerCase();
  const isGenericGuestEmail = email === 'guest@chat.vz.gay' || email === 'guest@vz.local';
  if (email && !isGenericGuestEmail) {
    if (lower.includes(`@${email}`)) return true;
    const localPart = email.split('@')[0]?.trim();
    if (localPart && localPart.length >= 2) {
      const escaped = localPart.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?:^|[\\s(])@${escaped}(?=$|[\\s.,!?;:)\\]])`, 'i').test(lower)) {
        return true;
      }
    }
  }

  const name = (user?.name || '').trim().toLowerCase();
  if (name && name.length >= 2) {
    if (lower.includes(`@${name}`)) return true;
    const compactUnderscore = name.replace(/\s+/g, '_');
    const compactDot = name.replace(/\s+/g, '.');
    for (const alias of [compactUnderscore, compactDot]) {
      if (alias.length >= 2) {
        const escapedAlias = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`(?:^|[\\s(])@${escapedAlias}(?=$|[\\s.,!?;:)\\]])`, 'i').test(lower)) {
          return true;
        }
      }
    }
    const tokens = name.split(/\s+/).filter((t) => t.length >= 2);
    for (const token of tokens) {
      const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?:^|[\\s(])@${escaped}(?=$|[\\s.,!?;:)\\]])`, 'i').test(lower)) {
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
  incrementMentionBadge: boolean;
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
  chatData?: ChatData | null;
  ownerEmail?: string | null;
}): ChatNotificationDecision {
  const {
    message,
    channelId,
    activeChannelId,
    settings,
    currentUser,
    isSenderBlocked,
    chatData,
    ownerEmail,
  } = params;
  const effectiveMode = resolveEffectiveChannelTriggerMode(settings, channelId);

  // Never alert on system notices, deleted tombstones, blocked senders, or own messages
  const senderEmail = (message.senderEmail || '').trim().toLowerCase();
  const callerEmail = (currentUser.email || '').trim().toLowerCase();
  const isGenericGuest = senderEmail === 'guest@chat.vz.gay' && callerEmail === 'guest@chat.vz.gay';
  const isOwnMessage = isGenericGuest
    ? Boolean(
        currentUser.name &&
          message.senderName &&
          currentUser.name.trim().toLowerCase() === message.senderName.trim().toLowerCase()
      )
    : Boolean(callerEmail && senderEmail && callerEmail === senderEmail);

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
      incrementMentionBadge: false,
      isMention: false,
      effectiveMode,
    };
  }

  // Respect RBAC mass-mention policy: if channel is admins_only and sender is not an admin,
  // ignore @semua/@all/@here triggers so unauthorized clients cannot spam everyone.
  const senderCanMassMention = chatData
    ? canUserTriggerMassMention({
        chatData,
        channelId,
        userEmail: senderEmail === 'guest@chat.vz.gay' ? '' : senderEmail,
        ownerEmail,
      })
    : true;

  const isMention = doesMessageMentionUser(message.text, currentUser, {
    allowMassMention: senderCanMassMention,
  });
  const isOtherChannel = Boolean(activeChannelId && activeChannelId !== channelId);

  // Unread badge increments for non-muted channels when message arrives in another channel
  const incrementUnread =
    settings.unreadBadgeEnabled && isOtherChannel && effectiveMode !== 'muted';
  const incrementMentionBadge =
    settings.unreadBadgeEnabled && isOtherChannel && isMention && effectiveMode !== 'muted';

  if (!settings.enabled || effectiveMode === 'muted') {
    return {
      shouldAlert: false,
      notifyBrowser: false,
      playSound: false,
      incrementUnread,
      incrementMentionBadge,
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
      incrementMentionBadge,
      isMention,
      effectiveMode,
    };
  }

  return {
    shouldAlert: true,
    notifyBrowser: settings.browserNotifications,
    playSound: settings.soundEnabled,
    incrementUnread,
    incrementMentionBadge,
    isMention,
    effectiveMode,
  };
}

// ============================================================================
// Interactive @Mention Autocomplete & Visual Token Highlighter
// ============================================================================

export interface ChatMentionCandidate {
  id: string;
  handle: string; // without leading '@', e.g. 'semua' or 'nabhan.rp'
  insertText: string; // with leading '@', e.g. '@semua' or '@nabhan.rp'
  displayName: string;
  subtitle: string;
  email?: string;
  kind: 'broadcast' | 'member';
  role?: ChatRoleTier;
  restricted?: boolean;
}

function deriveSafeHandle(name: string, email?: string): string {
  const normEmail = (email || '').trim().toLowerCase();
  if (
    normEmail &&
    EMAIL_NORM_REGEX.test(normEmail) &&
    normEmail !== 'guest@chat.vz.gay' &&
    normEmail !== 'guest@vz.local'
  ) {
    const local = normEmail.split('@')[0] || '';
    if (local.length >= 2) return local;
  }
  const cleanName = (name || '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9._-]/g, '');
  return cleanName.length >= 2 ? cleanName : 'peserta';
}

export function buildChatMentionCandidates(params: {
  doc?: Pick<DeskDocument, 'ownerName' | 'ownerEmail' | 'sharing' | 'chatData'> | null;
  chatData?: ChatData | null;
  channelId?: string;
  currentUser?: { name?: string; email?: string } | null;
  isRoomCreator?: boolean;
  collaborators?: Array<{ name?: string; email?: string }>;
  lang?: Language;
}): ChatMentionCandidate[] {
  const {
    doc,
    chatData: directChatData,
    channelId,
    currentUser,
    isRoomCreator,
    collaborators = [],
    lang = 'id',
  } = params;
  const isId = lang === 'id';
  const chatData = directChatData || doc?.chatData || null;
  const ownerEmail = (doc?.ownerEmail || '').trim().toLowerCase();
  const policy = getChatRbacPolicy(chatData);
  const canMass = canUserTriggerMassMention({
    chatData,
    channelId,
    userEmail: currentUser?.email,
    isRoomCreator,
    ownerEmail,
  });

  const candidates: ChatMentionCandidate[] = [];
  const seenKeys = new Set<string>();

  // 1. Broadcast mentions (@semua / @all / @here)
  const broadcastSpecs: Array<{
    handle: string;
    displayName: string;
    descId: string;
    descEn: string;
  }> = [
    {
      handle: isId ? 'semua' : 'all',
      displayName: isId ? '@semua (Semua Peserta)' : '@all (Everyone)',
      descId: 'Beri tahu seluruh anggota di kanal ini',
      descEn: 'Notify everyone in this channel',
    },
    {
      handle: isId ? 'all' : 'semua',
      displayName: isId ? '@all (Broadcast Global)' : '@semua (Broadcast All)',
      descId: 'Alias sebutan massal seluruh anggota',
      descEn: 'Mass mention alias for all members',
    },
    {
      handle: 'here',
      displayName: isId ? '@here (Peserta Aktif)' : '@here (Active Now)',
      descId: 'Beri tahu peserta yang sedang aktif',
      descEn: 'Notify active members in this channel',
    },
  ];

  for (const b of broadcastSpecs) {
    candidates.push({
      id: `broadcast:${b.handle}`,
      handle: b.handle,
      insertText: `@${b.handle}`,
      displayName: b.displayName,
      subtitle: canMass
        ? isId
          ? b.descId
          : b.descEn
        : isId
        ? 'Dibatasi: Hanya Pemilik Ruang, Admin Ruangan, atau Admin Kanal'
        : 'Restricted: Room Owner, Room Admin, or Channel Admin only',
      kind: 'broadcast',
      restricted: !canMass,
    });
  }

  const pushMember = (rawName: string, rawEmail?: string) => {
    const email = (rawEmail || '').trim().toLowerCase();
    const isGuestEmail = email === 'guest@chat.vz.gay' || email === 'guest@vz.local';
    const name = (rawName || '').trim() || (email && !isGuestEmail ? email.split('@')[0] : '');
    if (!name && (!email || isGuestEmail)) return;

    const dedupeKey = email && !isGuestEmail ? `email:${email}` : `name:${name.toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);

    const handle = deriveSafeHandle(name, isGuestEmail ? '' : email);
    const role = resolveUserChatRole({
      chatData,
      channelId,
      userEmail: isGuestEmail ? '' : email,
      ownerEmail,
    });
    const roleSuffix =
      role !== 'member' ? ` · ${getChatRoleLabel(role, lang)}` : '';
    const subtitle =
      email && !isGuestEmail
        ? `${email}${roleSuffix}`
        : `${isId ? 'Peserta Tamu' : 'Guest Participant'}${roleSuffix}`;

    candidates.push({
      id: dedupeKey,
      handle,
      insertText: `@${handle}`,
      displayName: name || handle,
      subtitle,
      email: isGuestEmail ? undefined : email || undefined,
      kind: 'member',
      role,
    });
  };

  // 2. Room owner
  if (doc?.ownerName || ownerEmail) {
    pushMember(doc?.ownerName || ownerEmail.split('@')[0] || 'Owner', ownerEmail);
  }

  // 3. Room admins & active channel admins
  for (const adminEmail of policy.roomAdminEmails) {
    pushMember(adminEmail.split('@')[0] || adminEmail, adminEmail);
  }
  if (channelId) {
    for (const chAdminEmail of policy.channelAdminEmailsByChannel[channelId] || []) {
      pushMember(chAdminEmail.split('@')[0] || chAdminEmail, chAdminEmail);
    }
  }

  // 4. Document & channel SSO grants
  for (const grant of doc?.sharing?.allowedEmails || []) {
    pushMember(grant.email.split('@')[0] || grant.email, grant.email);
  }
  if (channelId && doc?.sharing?.channelShares?.[channelId]) {
    for (const grant of doc.sharing.channelShares[channelId].allowedEmails || []) {
      pushMember(grant.email.split('@')[0] || grant.email, grant.email);
    }
  }

  // 5. Real-time online collaborators
  for (const peer of collaborators) {
    pushMember(peer.name || '', peer.email);
  }

  // 6. Recent message senders (prioritizing active channel, then other channels)
  const channels = chatData?.channels || [];
  const activeChannel = channels.find((c) => c.id === channelId);
  const orderedChannels = activeChannel
    ? [activeChannel, ...channels.filter((c) => c.id !== channelId)]
    : channels;
  for (const ch of orderedChannels) {
    for (let i = ch.messages.length - 1; i >= 0; i -= 1) {
      const msg = ch.messages[i];
      if (msg.isSystemNotice || msg.isDeleted) continue;
      pushMember(msg.senderName, msg.senderEmail);
    }
  }

  return candidates;
}

export function extractActiveMentionQuery(
  text: string,
  cursorIndex?: number
): { start: number; end: number; query: string } | null {
  if (typeof text !== 'string') return null;
  const end =
    typeof cursorIndex === 'number' && cursorIndex >= 0 && cursorIndex <= text.length
      ? cursorIndex
      : text.length;
  const prefix = text.slice(0, end);
  // Match '@' preceded by start of string, whitespace, or '(' and followed by non-whitespace token chars
  const match = prefix.match(/(?:^|[\s(])@([a-zA-Z0-9._-]{0,40})$/);
  if (!match) return null;
  const query = match[1] || '';
  const start = end - query.length - 1; // points directly at '@'
  if (start < 0 || text[start] !== '@') return null;
  return { start, end, query };
}

export function filterChatMentionCandidates(
  candidates: ChatMentionCandidate[],
  query: string
): ChatMentionCandidate[] {
  const q = (query || '').trim().toLowerCase();
  if (!q) return candidates;
  return candidates.filter((c) => {
    return (
      c.handle.toLowerCase().includes(q) ||
      c.displayName.toLowerCase().includes(q) ||
      (c.email && c.email.toLowerCase().includes(q))
    );
  });
}

export function applyMentionCandidateToText(
  text: string,
  queryRange: { start: number; end: number },
  insertText: string
): { nextText: string; nextCursor: number } {
  const before = text.slice(0, queryRange.start);
  const after = text.slice(queryRange.end);
  const trailingSpace = after.startsWith(' ') ? '' : ' ';
  const inserted = `${insertText}${trailingSpace}`;
  return {
    nextText: `${before}${inserted}${after}`,
    nextCursor: before.length + inserted.length,
  };
}

export interface MentionTextSegment {
  text: string;
  kind: 'text' | 'mention_self' | 'mention_mass' | 'mention_other';
}

const INLINE_MENTION_SPLIT_REGEX =
  /(^|[\s(])(@(?:[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}|[a-zA-Z0-9._-]{2,40}))(?=$|[\s.,!?;:)\]])/g;

export function splitTextWithMentionHighlights(
  text: string,
  currentUser?: { name?: string; email?: string } | null,
  options?: { allowMassMention?: boolean }
): MentionTextSegment[] {
  if (!text || !text.includes('@')) {
    return [{ text: text || '', kind: 'text' }];
  }
  const allowMassMention = options?.allowMassMention !== false;
  const segments: MentionTextSegment[] = [];
  let lastIndex = 0;

  INLINE_MENTION_SPLIT_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = INLINE_MENTION_SPLIT_REGEX.exec(text)) !== null) {
    const leading = match[1] || '';
    const mentionToken = match[2] || '';
    const tokenStart = match.index + leading.length;
    if (tokenStart > lastIndex) {
      segments.push({ text: text.slice(lastIndex, tokenStart), kind: 'text' });
    }
    const isMass = MASS_MENTION_TOKEN_REGEX.test(mentionToken);
    let kind: MentionTextSegment['kind'] = 'mention_other';
    if (isMass) {
      kind = allowMassMention ? 'mention_mass' : 'text';
    } else if (currentUser && doesMessageMentionUser(mentionToken, currentUser, { allowMassMention: false })) {
      kind = 'mention_self';
    }
    segments.push({ text: mentionToken, kind });
    lastIndex = tokenStart + mentionToken.length;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), kind: 'text' });
  }
  return segments.length > 0 ? segments : [{ text, kind: 'text' }];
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
