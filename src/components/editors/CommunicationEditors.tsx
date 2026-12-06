import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  AtSign,
  Bell,
  BellOff,
  BookMarked,
  Building2,
  Calendar,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  CloudDownload,
  Copy,
  Download,
  Edit3,
  Eye,
  FileArchive,
  FileText,
  Flag,
  FolderArchive,
  Forward,
  Globe,
  Hash,
  History,
  Image as ImageIcon,
  LayoutGrid,
  LayoutTemplate,
  Link2,
  List,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  Search,
  Send,
  Settings2,
  Share2,
  ShieldBan,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  ChatChannel,
  ChatData,
  ChatMediaAttachment,
  ChatMessage,
  ChatRbacPolicy,
  ChatUserNotificationSettings,
  CollaboratorPresence,
  ContactEntry,
  ContactGender,
  ContactsData,
  ContactsViewMode,
  DeskDocument,
  GroupsData,
  Language,
  ShareRole,
  TeamGroup,
  WorkspaceAssetItem,
} from '../../types/desk';
import { downloadBinaryFile, downloadTextFile, slugifyFilename } from '../../utils/download';
import { buildSanitizedCsv } from '../../utils/logExportEngine';
import { markdownToOdtXml, sanitizeCsvCell, sheetToOdsXml } from '../../utils/exportFormats';
import { isValidEmailFormat, normalizeSsoEmail } from '../../utils/hybridRouter';
import { exportContactsToVcf, parseVcfContacts } from '../../utils/quantEngine';
import {
  buildAllGroupsZipArchive,
  buildSingleGroupVzPackage,
  parseBulkGroupEmails,
  summarizeContactBook,
  summarizeGroupDirectory,
} from '../../utils/commChannelAccess';
import {
  canUserDeleteChatMessage,
  CHAT_HISTORY_CLEARED_EN,
  CHAT_HISTORY_CLEARED_ID,
  clearLocalChatClearedMarker,
  filterMessagesForLocalClear,
  getChatTombstoneText,
  getLocalClearedAt,
  markChatHistoryLocallyCleared,
  normalizeEmailKey,
  purgeAllChatChannelHistory,
  scrubChatMessagesInChannel,
} from '../../utils/chatModerationEngine';
import {
  addWorkspaceAssetFile,
  copyAssetToWorkspace,
  createAssetShortcut,
  getWorkspaceAssetUrl,
  loadWorkspaceAssets,
} from '../../utils/workspaceAssets';
import { formatStorageBytes } from '../../utils/storageMeter';
import { isEmailBlocked } from '../../utils/safetyPolicy';
import { EditorRibbon } from '../EditorRibbon';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import type { PrintExportOptions } from '../../utils/pdfPrintEngine';
import {
  applyMentionCandidateToText,
  buildChatMentionCandidates,
  canUserModerateChannel,
  canUserTriggerMassMention,
  doesMessageMentionUser,
  evaluateIncomingChatMessageNotification,
  extractActiveMentionQuery,
  filterChatMentionCandidates,
  formatChatNotificationPayload,
  getChatRbacPolicy,
  getChatRoleLabel,
  getUserChatNotificationSettings,
  playChatNotificationChime,
  resolveEffectiveChannelTriggerMode,
  resolveEffectiveMassMentionPolicy,
  resolveUserChatRole,
  shareMessageToChannelInRoom,
  updateChatRbacPolicy,
  updateUserChatNotificationSettings,
  validateChatMessageMentions,
  type ChatMentionCandidate,
} from '../../utils/chatNotificationEngine';
import {
  ChatMentionAutocompletePopover,
  ChatNotificationSettingsModal,
  ChatRbacAdminModal,
  ChatShareMessageModal,
} from './ChatModals';
import { MarkdownRenderer } from './MarkdownRenderer';
import { UniversalRichTextField } from './UniversalRichTextField';

// ============================================================================
// 1. VZ CHAT (chat.vz.gay) — Real-Time Multi-Channel Chat Rooms (CF DO)
// ============================================================================
export function ChatEditor({
  doc,
  lang,
  user,
  collaborators = [],
  blockedEmailSet,
  onChangeChat,
  onOpenChatShare,
  onReportChatMessage,
  onBlockUser,
  onOpenPrintPreview,
  onNotify,
}: {
  doc: DeskDocument;
  lang: Language;
  user: AuthUser;
  collaborators?: CollaboratorPresence[];
  blockedEmailSet?: Set<string>;
  onChangeChat: (data: ChatData) => void;
  onOpenChatShare?: (scope: 'room' | 'channel', channelId?: string) => void;
  onReportChatMessage?: (info: {
    doc: DeskDocument;
    channelId: string;
    channelName: string;
    messageId: string;
    senderName: string;
    senderEmail: string;
    text: string;
  }) => void;
  onBlockUser?: (target: { email: string; name?: string }) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
  onNotify?: (msg: string) => void;
}) {
  const isId = lang === 'id';
  const data: ChatData = doc.chatData ?? { channels: [] };
  const scoped = data.scopedAccess;
  const isChannelRestricted = Boolean(scoped?.isChannelRestricted);

  const [activeChId, setActiveChId] = useState(data.channels[0]?.id ?? '');
  const [draft, setDraft] = useState('');
  const [newChannelName, setNewChannelName] = useState('');
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [revealedBlockedMsgIds, setRevealedBlockedMsgIds] = useState<Record<string, boolean>>({});
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [historyMenuOpen, setHistoryMenuOpen] = useState(false);
  const [confirmModal, setConfirmModal] = useState<
    | { kind: 'single'; messageId: string }
    | { kind: 'batch'; messageIds: string[] }
    | { kind: 'purge_global' }
    | null
  >(null);
  const [pendingAttachments, setPendingAttachments] = useState<ChatMediaAttachment[]>([]);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [assetPickerOpen, setAssetPickerOpen] = useState(false);
  const [availableAssets, setAvailableAssets] = useState<WorkspaceAssetItem[]>(() =>
    loadWorkspaceAssets().filter((a) => !a.isShortcut && a.mimeType.startsWith('image/'))
  );
  const [notificationModalOpen, setNotificationModalOpen] = useState(false);
  const [rbacModalOpen, setRbacModalOpen] = useState(false);
  const [mentionsOnlyFilter, setMentionsOnlyFilter] = useState(false);
  const [mentionPopoverDismissed, setMentionPopoverDismissed] = useState(false);
  const [mentionActiveIdx, setMentionActiveIdx] = useState(0);
  const [mentionPolicyError, setMentionPolicyError] = useState<string | null>(null);
  const [shareModalTarget, setShareModalTarget] = useState<{
    channel: ChatChannel;
    message: ChatMessage;
  } | null>(null);
  const [unreadByChannel, setUnreadByChannel] = useState<Record<string, number>>({});
  const [unreadMentionsByChannel, setUnreadMentionsByChannel] = useState<Record<string, number>>({});

  const activeChannel = data.channels.find((c) => c.id === activeChId) ?? data.channels[0] ?? null;

  const userNotifSettings = useMemo(
    () => getUserChatNotificationSettings(data, user),
    [data, user]
  );

  const rbacPolicy = useMemo(() => getChatRbacPolicy(data), [data]);

  const activeChannelNotifMode = useMemo(
    () =>
      activeChannel
        ? resolveEffectiveChannelTriggerMode(userNotifSettings, activeChannel.id)
        : userNotifSettings.triggerMode,
    [activeChannel, userNotifSettings]
  );

  const [localClearedAt, setLocalClearedAt] = useState<string | null>(() =>
    activeChannel ? getLocalClearedAt(doc.id, activeChannel.id) : null
  );

  useEffect(() => {
    setSelectionMode(false);
    setSelectedMsgIds([]);
    setHistoryMenuOpen(false);
    setMentionPolicyError(null);
    setMentionPopoverDismissed(false);
    setLocalClearedAt(activeChannel ? getLocalClearedAt(doc.id, activeChannel.id) : null);
    if (activeChannel?.id) {
      setUnreadByChannel((prev) =>
        prev[activeChannel.id] ? { ...prev, [activeChannel.id]: 0 } : prev
      );
      setUnreadMentionsByChannel((prev) =>
        prev[activeChannel.id] ? { ...prev, [activeChannel.id]: 0 } : prev
      );
    }
  }, [doc.id, activeChannel?.id]);

  // Observe incoming messages across channels ( strictly opt-in: NEVER calls Notification.requestPermission() )
  const seenMessageIdsRef = useRef<Set<string> | null>(null);
  const lastRoomDocIdRef = useRef<string>(doc.id);

  useEffect(() => {
    if (lastRoomDocIdRef.current !== doc.id || !seenMessageIdsRef.current) {
      lastRoomDocIdRef.current = doc.id;
      const initialSet = new Set<string>();
      for (const ch of data.channels) {
        for (const m of ch.messages) {
          initialSet.add(`${ch.id}:${m.id}`);
        }
      }
      seenMessageIdsRef.current = initialSet;
      return;
    }

    const seen = seenMessageIdsRef.current;
    for (const ch of data.channels) {
      for (const m of ch.messages) {
        const key = `${ch.id}:${m.id}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const senderLower = normalizeEmailKey(m.senderEmail);
        const isSenderBlocked = isEmailBlocked(senderLower, blockedEmailSet);
        const decision = evaluateIncomingChatMessageNotification({
          message: m,
          channelId: ch.id,
          activeChannelId: activeChannel?.id,
          settings: userNotifSettings,
          currentUser: user,
          isSenderBlocked,
          chatData: data,
          ownerEmail: doc.ownerEmail,
        });

        if (decision.incrementUnread) {
          setUnreadByChannel((prev) => ({
            ...prev,
            [ch.id]: (prev[ch.id] || 0) + 1,
          }));
        }
        if (decision.incrementMentionBadge) {
          setUnreadMentionsByChannel((prev) => ({
            ...prev,
            [ch.id]: (prev[ch.id] || 0) + 1,
          }));
        }

        if (decision.shouldAlert) {
          if (decision.playSound) {
            playChatNotificationChime();
          }
          const payload = formatChatNotificationPayload({
            message: m,
            channelName: ch.name,
            roomTitle: doc.title,
            settings: userNotifSettings,
            lang,
          });
          if (
            decision.notifyBrowser &&
            typeof window !== 'undefined' &&
            'Notification' in window &&
            window.Notification.permission === 'granted'
          ) {
            try {
              new window.Notification(payload.title, {
                body: payload.body,
                tag: payload.tag,
              });
            } catch {
              // Ignore browser Notification constructor errors
            }
          }
          onNotify?.(`${payload.title}: ${payload.body}`);
        }
      }
    }
  }, [
    activeChannel?.id,
    blockedEmailSet,
    data,
    doc.id,
    doc.ownerEmail,
    doc.title,
    lang,
    onNotify,
    user,
    userNotifSettings,
  ]);

  useEffect(() => {
    const refreshAssets = () => {
      setAvailableAssets(
        loadWorkspaceAssets().filter((a) => !a.isShortcut && a.mimeType.startsWith('image/'))
      );
    };
    window.addEventListener('vz:workspace-assets-updated', refreshAssets);
    return () => window.removeEventListener('vz:workspace-assets-updated', refreshAssets);
  }, []);

  const callerEmailNorm = normalizeEmailKey(user.email);
  const docOwnerEmailNorm = normalizeEmailKey(doc.ownerEmail);
  const isRoomCreator = useMemo(() => {
    if (isChannelRestricted) return false;
    if (!doc.ownerSub && !docOwnerEmailNorm) return true;
    if (user.sub && doc.ownerSub && user.sub === doc.ownerSub) return true;
    if (callerEmailNorm && docOwnerEmailNorm && callerEmailNorm === docOwnerEmailNorm) return true;
    // Allow local dev workspace owner to moderate default seeded rooms
    if (
      doc.ownerSub === 'auth0|workspace-user' &&
      (!user.sub || user.sub.startsWith('local') || user.sub === 'auth0|workspace-user')
    ) {
      return true;
    }
    return false;
  }, [isChannelRestricted, doc.ownerSub, docOwnerEmailNorm, user.sub, callerEmailNorm]);

  const callerRoomRole = useMemo(
    () =>
      resolveUserChatRole({
        chatData: data,
        userEmail: user.email,
        isRoomCreator,
        ownerEmail: doc.ownerEmail,
      }),
    [data, user.email, isRoomCreator, doc.ownerEmail]
  );

  const callerActiveChannelRole = useMemo(
    () =>
      resolveUserChatRole({
        chatData: data,
        channelId: activeChannel?.id,
        userEmail: user.email,
        isRoomCreator,
        ownerEmail: doc.ownerEmail,
      }),
    [data, activeChannel?.id, user.email, isRoomCreator, doc.ownerEmail]
  );

  const canModerateActiveChannel = canUserModerateChannel(callerActiveChannelRole);
  const effectiveActiveMassPolicy = resolveEffectiveMassMentionPolicy(data, activeChannel?.id);
  const callerCanMassMention = canUserTriggerMassMention({
    chatData: data,
    channelId: activeChannel?.id,
    userEmail: user.email,
    isRoomCreator,
    ownerEmail: doc.ownerEmail,
  });

  const knownAdminEmails = useMemo(() => {
    const set = new Set<string>();
    const add = (raw?: string | null) => {
      const e = normalizeEmailKey(raw);
      if (
        e &&
        isValidEmailFormat(e) &&
        e !== 'guest@chat.vz.gay' &&
        !e.endsWith('@vz.local')
      ) {
        set.add(e);
      }
    };
    add(doc.ownerEmail);
    for (const e of rbacPolicy.roomAdminEmails) add(e);
    for (const list of Object.values(rbacPolicy.channelAdminEmailsByChannel)) {
      for (const e of list) add(e);
    }
    for (const g of doc.sharing?.allowedEmails || []) add(g.email);
    for (const chShare of Object.values(doc.sharing?.channelShares || {})) {
      for (const g of chShare.allowedEmails || []) add(g.email);
    }
    for (const peer of collaborators) add(peer.email);
    for (const ch of data.channels) {
      for (const m of ch.messages) add(m.senderEmail);
    }
    return Array.from(set);
  }, [collaborators, data.channels, doc.ownerEmail, doc.sharing, rbacPolicy]);

  const mentionCandidates = useMemo(
    () =>
      buildChatMentionCandidates({
        doc,
        chatData: data,
        channelId: activeChannel?.id,
        currentUser: user,
        isRoomCreator,
        collaborators,
        lang,
      }),
    [activeChannel?.id, collaborators, data, doc, isRoomCreator, lang, user]
  );

  const activeMentionQuery = useMemo(() => extractActiveMentionQuery(draft), [draft]);
  const filteredMentionCandidates = useMemo(
    () =>
      activeMentionQuery
        ? filterChatMentionCandidates(mentionCandidates, activeMentionQuery.query)
        : [],
    [activeMentionQuery, mentionCandidates]
  );
  const isMentionPopoverOpen = Boolean(activeMentionQuery) && !mentionPopoverDismissed;

  const canPostInChannel = (channelId: string): boolean => {
    return scoped ? scoped.channelRoles[channelId] === 'post' : true;
  };

  const canPostInActiveChannel = activeChannel ? canPostInChannel(activeChannel.id) : false;
  const canShareChannels = scoped ? scoped.canShareChannels : true;

  const handleUpdateNotificationSettings = (
    patch: Partial<ChatUserNotificationSettings>
  ) => {
    const nextData = updateUserChatNotificationSettings(data, user, patch);
    onChangeChat(nextData);
  };

  const handleUpdateRbacPolicy = (patch: Partial<ChatRbacPolicy>) => {
    const nextData = updateChatRbacPolicy(data, patch);
    onChangeChat(nextData);
  };

  const handleDraftChange = (nextVal: string) => {
    setDraft(nextVal);
    setMentionPopoverDismissed(false);
    setMentionActiveIdx(0);
    if (mentionPolicyError) setMentionPolicyError(null);
  };

  const handleSelectMentionCandidate = (cand: ChatMentionCandidate) => {
    if (cand.restricted) return;
    if (activeMentionQuery) {
      const { nextText } = applyMentionCandidateToText(draft, activeMentionQuery, cand.insertText);
      setDraft(nextText);
    } else {
      const sep = draft.length > 0 && !/\s$/.test(draft) ? ' ' : '';
      setDraft(`${draft}${sep}${cand.insertText} `);
    }
    setMentionPopoverDismissed(true);
    setMentionActiveIdx(0);
    if (mentionPolicyError) setMentionPolicyError(null);
  };

  const handleInsertMentionTrigger = () => {
    setMentionPopoverDismissed(false);
    setMentionActiveIdx(0);
    if (activeMentionQuery) return;
    const sep = draft.length > 0 && !/\s$/.test(draft) ? ' ' : '';
    setDraft(`${draft}${sep}@`);
  };

  const handleConfirmShareMessage = (targetChannelId: string, comment: string) => {
    if (!shareModalTarget) return;
    const res = shareMessageToChannelInRoom({
      chatData: data,
      sourceChannelId: shareModalTarget.channel.id,
      messageId: shareModalTarget.message.id,
      targetChannelId,
      actor: { name: user.name, email: user.email },
      comment,
      canPostInChannel,
    });
    if (!res.ok) {
      onNotify?.(isId ? res.errorId : res.errorEn);
      return;
    }
    if (seenMessageIdsRef.current) {
      seenMessageIdsRef.current.add(`${res.targetChannel.id}:${res.sharedMessage.id}`);
    }
    onChangeChat(res.nextChatData);
    if (
      userNotifSettings.unreadBadgeEnabled &&
      res.targetChannel.id !== activeChannel?.id &&
      resolveEffectiveChannelTriggerMode(userNotifSettings, res.targetChannel.id) !== 'muted'
    ) {
      setUnreadByChannel((prev) => ({
        ...prev,
        [res.targetChannel.id]: (prev[res.targetChannel.id] || 0) + 1,
      }));
    }
    setShareModalTarget(null);
    onNotify?.(
      isId
        ? `Pesan berhasil dibagikan ke kanal ${res.targetChannel.name}.`
        : `Message shared to channel ${res.targetChannel.name}.`
    );
  };

  const { visibleMessages, hiddenCount: locallyHiddenCount } = useMemo(() => {
    if (!activeChannel) return { visibleMessages: [], hiddenCount: 0 };
    return filterMessagesForLocalClear(activeChannel.messages, localClearedAt);
  }, [activeChannel, localClearedAt]);

  const { displayedMessages, channelMentionCount } = useMemo(() => {
    if (!activeChannel) return { displayedMessages: [], channelMentionCount: 0 };
    let mentionCount = 0;
    const matching: ChatMessage[] = [];
    for (const m of visibleMessages) {
      if (m.isSystemNotice || m.isDeleted) {
        if (!mentionsOnlyFilter) matching.push(m);
        continue;
      }
      const senderCanMass = canUserTriggerMassMention({
        chatData: data,
        channelId: activeChannel.id,
        userEmail: m.senderEmail === 'guest@chat.vz.gay' ? '' : m.senderEmail,
        ownerEmail: doc.ownerEmail,
      });
      const hitsMe = doesMessageMentionUser(m.text, user, { allowMassMention: senderCanMass });
      if (hitsMe) mentionCount += 1;
      if (!mentionsOnlyFilter || hitsMe) {
        matching.push(m);
      }
    }
    return { displayedMessages: matching, channelMentionCount: mentionCount };
  }, [activeChannel, data, doc.ownerEmail, mentionsOnlyFilter, user, visibleMessages]);

  const toggleSelectMsg = (msgId: string) => {
    setSelectedMsgIds((prev) =>
      prev.includes(msgId) ? prev.filter((id) => id !== msgId) : [...prev, msgId]
    );
  };

  const syncServerChatDelete = (mode: 'single' | 'batch' | 'purge_all', messageIds?: string[]) => {
    if (!activeChannel || typeof fetch === 'undefined') return;
    void fetch(
      `/api/chat/${encodeURIComponent(doc.id)}/channels/${encodeURIComponent(activeChannel.id)}/messages`,
      {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          messageIds,
          actorEmail: user.email,
          isRoomCreator,
          actorRole: callerActiveChannelRole,
        }),
      }
    ).catch(() => undefined);
  };

  const executeScrubMessages = (messageIds: string[]) => {
    if (!activeChannel || messageIds.length === 0) return;
    const res = scrubChatMessagesInChannel({
      channel: activeChannel,
      messageIds,
      actorEmail: user.email,
      actorName: user.name,
      isRoomCreator,
      actorRole: callerActiveChannelRole,
    });
    if (res.deletedCount === 0) {
      onNotify?.(
        isId
          ? 'Anda hanya dapat menghapus pesan milik Anda sendiri.'
          : 'You can only delete your own messages.'
      );
      return;
    }
    onChangeChat({
      ...data,
      channels: data.channels.map((c) =>
        c.id === activeChannel.id ? res.updatedChannel : c
      ),
    });
    syncServerChatDelete(res.deletedIds.length > 1 ? 'batch' : 'single', res.deletedIds);
    setSelectedMsgIds([]);
    setSelectionMode(false);
    setConfirmModal(null);
    onNotify?.(
      isId
        ? `${res.deletedCount} pesan dihapus permanen dari ruang obrolan.`
        : `${res.deletedCount} message(s) permanently deleted.`
    );
  };

  const executePurgeGlobalHistory = () => {
    if (!activeChannel || !canModerateActiveChannel) return;
    const res = purgeAllChatChannelHistory({
      channel: activeChannel,
      isRoomCreator,
      actorRole: callerActiveChannelRole,
    });
    if (!res.allowed) return;
    clearLocalChatClearedMarker(doc.id, activeChannel.id);
    setLocalClearedAt(null);
    onChangeChat({
      ...data,
      channels: data.channels.map((c) =>
        c.id === activeChannel.id ? res.updatedChannel : c
      ),
    });
    syncServerChatDelete('purge_all');
    setSelectedMsgIds([]);
    setSelectionMode(false);
    setHistoryMenuOpen(false);
    setConfirmModal(null);
    onNotify?.(
      isId
        ? `Seluruh log/riwayat pesan pada ${activeChannel.name} telah dihapus untuk semua peserta.`
        : `All message history in ${activeChannel.name} has been cleared for everyone.`
    );
  };

  const handleClearLocalHistory = () => {
    if (!activeChannel) return;
    const marker = markChatHistoryLocallyCleared(doc.id, activeChannel.id);
    setLocalClearedAt(marker);
    setHistoryMenuOpen(false);
    setSelectionMode(false);
    setSelectedMsgIds([]);
    onNotify?.(
      isId
        ? 'Riwayat obrolan dihapus secara lokal pada perangkat ini. Anda dapat mengunduhnya kembali dari cloud kapan saja.'
        : 'Local chat history cleared on this device. You can download messages from cloud anytime.'
    );
  };

  const handleDownloadCloudHistory = () => {
    if (!activeChannel) return;
    clearLocalChatClearedMarker(doc.id, activeChannel.id);
    setLocalClearedAt(null);
    onNotify?.(
      isId
        ? `Riwayat pesan ${activeChannel.name} berhasil dipulihkan dari cloud.`
        : `Restored ${activeChannel.name} messages from cloud.`
    );
  };

  const handleUploadChatImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAttachment(true);
    try {
      const res = await addWorkspaceAssetFile(file, { autoCompress: true });
      const att: ChatMediaAttachment = {
        id: `att-${Date.now().toString(36)}-${res.item.sha256.slice(0, 6)}`,
        assetId: res.item.id,
        fileName: res.item.fileName,
        mimeType: res.item.mimeType,
        sizeBytes: res.item.sizeBytes,
        sha256: res.item.sha256,
        remoteUrl: res.item.remoteUrl,
        dataUrl: res.item.dataUrl,
        r2Key: res.item.r2Key,
        ownerEmail: user.email,
        ownerName: user.name,
      };
      setPendingAttachments((prev) => [...prev, att]);
      onNotify?.(res.message[lang]);
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : isId
          ? 'Gagal mengunggah gambar ke /assets.'
          : 'Failed to upload image to /assets.'
      );
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleAttachExistingAsset = (asset: WorkspaceAssetItem) => {
    const att: ChatMediaAttachment = {
      id: `att-${Date.now().toString(36)}-${asset.sha256.slice(0, 6)}`,
      assetId: asset.id,
      fileName: asset.fileName,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
      sha256: asset.sha256,
      remoteUrl: asset.remoteUrl,
      dataUrl: asset.dataUrl,
      r2Key: asset.r2Key,
      ownerEmail: asset.ownerEmail || user.email,
      ownerName: asset.ownerName || user.name,
    };
    setPendingAttachments((prev) =>
      prev.some((p) => p.sha256 === att.sha256) ? prev : [...prev, att]
    );
    setAssetPickerOpen(false);
  };

  const handleCopyAttachmentToWorkspace = async (att: ChatMediaAttachment) => {
    const res = await copyAssetToWorkspace({
      assetId: att.assetId,
      fileName: att.fileName,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      sha256: att.sha256,
      remoteUrl: att.remoteUrl,
      dataUrl: att.dataUrl,
      r2Key: att.r2Key,
      ownerEmail: att.ownerEmail,
      ownerName: att.ownerName,
    });
    onNotify?.(res.message[lang]);
  };

  const handleCreateAttachmentShortcut = async (att: ChatMediaAttachment) => {
    const res = await createAssetShortcut({
      assetId: att.assetId,
      fileName: att.fileName,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      sha256: att.sha256,
      remoteUrl: att.remoteUrl,
      dataUrl: att.dataUrl,
      r2Key: att.r2Key,
      ownerEmail: att.ownerEmail,
      ownerName: att.ownerName,
    });
    onNotify?.(res.message[lang]);
  };

  const sendMessage = (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if ((!text && pendingAttachments.length === 0) || !activeChannel || !canPostInActiveChannel) return;
    const mentionCheck = validateChatMessageMentions({
      text,
      chatData: data,
      channelId: activeChannel.id,
      userEmail: user.email,
      isRoomCreator,
      ownerEmail: doc.ownerEmail,
      lang,
    });
    if (!mentionCheck.ok) {
      setMentionPolicyError(mentionCheck.error);
      onNotify?.(mentionCheck.error);
      return;
    }
    const msg = {
      id: `msg-${Date.now().toString(36)}`,
      senderName: user.name,
      senderEmail: user.email,
      text,
      sentAt: new Date().toISOString(),
      attachments: pendingAttachments.length > 0 ? pendingAttachments : undefined,
    };
    onChangeChat({
      ...data,
      channels: data.channels.map((c) =>
        c.id === activeChannel.id ? { ...c, messages: [...c.messages, msg] } : c
      ),
    });
    setDraft('');
    setPendingAttachments([]);
    setMentionPolicyError(null);
    setMentionPopoverDismissed(false);
  };

  const createChannel = () => {
    if (isChannelRestricted) return;
    const clean = newChannelName.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    if (!clean) return;
    const ch: ChatChannel = {
      id: `ch-${Date.now().toString(36)}`,
      name: `#${clean}`,
      topic: isId ? 'Kanal diskusi real-time VZ Chat' : 'Real-time VZ Chat channel',
      messages: [],
    };
    onChangeChat({ ...data, channels: [...data.channels, ch] });
    setActiveChId(ch.id);
    setNewChannelName('');
  };

  const handleExportTranscriptOdt = () => {
    const md = data.channels
      .map(
        (ch) =>
          `## ${ch.name} — ${ch.topic}\n\n` +
          ch.messages.map((m) => `- **${m.senderName}** (${m.senderEmail}): ${m.text}`).join('\n')
      )
      .join('\n\n---\n\n');
    downloadTextFile(
      slugifyFilename(`${doc.title}-chat`, 'odt'),
      markdownToOdtXml(doc.title, md),
      'application/vnd.oasis.opendocument.text;charset=utf-8'
    );
    onNotify?.(isId ? 'Transkrip obrolan (.odt) berhasil diunduh.' : 'Chat transcript (.odt) downloaded.');
  };

  const handleExportTranscriptTxt = () => {
    const txt = data.channels
      .map(
        (ch) =>
          `=== ${ch.name} (${ch.topic}) ===\n` +
          ch.messages
            .map(
              (m) =>
                `[${new Date(m.sentAt).toLocaleString()}] ${m.senderName} <${m.senderEmail}>: ${m.text}`
            )
            .join('\n')
      )
      .join('\n\n');
    downloadTextFile(
      slugifyFilename(`${doc.title}-chat`, 'txt'),
      txt,
      'text/plain;charset=utf-8',
      {
        category: 'log_archive',
        sourceFeature: 'chat',
        docId: doc.id,
        docTitle: doc.title,
        docType: 'chat',
      }
    );
    onNotify?.(isId ? 'Transkrip obrolan (.txt) berhasil diunduh.' : 'Chat transcript (.txt) downloaded.');
  };

  const handleExportChatLogCsv = () => {
    const headers = ['Channel', 'Topic', 'Sent At (ISO)', 'Sender Name', 'Sender Email', 'Message'];
    const rows: unknown[][] = [];
    for (const ch of data.channels) {
      for (const m of ch.messages) {
        rows.push([ch.name, ch.topic, m.sentAt, m.senderName, m.senderEmail, m.text]);
      }
    }
    const csv = buildSanitizedCsv(headers, rows);
    downloadTextFile(
      slugifyFilename(`${doc.title}-chat-log`, 'csv'),
      csv,
      'text/csv;charset=utf-8',
      {
        category: 'log_archive',
        sourceFeature: 'chat',
        docId: doc.id,
        docTitle: doc.title,
        docType: 'chat',
        recordCount: rows.length,
        summaryNote: `${rows.length} append-only chat messages (.csv)`,
      }
    );
    onNotify?.(isId ? 'Log pesan VZ Chat (.csv) berhasil diunduh.' : 'VZ Chat message log (.csv) downloaded.');
  };

  const handleExportChatLogJson = () => {
    const records = data.channels.flatMap((ch) =>
      ch.messages.map((m) => ({
        channelId: ch.id,
        channelName: ch.name,
        channelTopic: ch.topic,
        messageId: m.id,
        senderName: m.senderName,
        senderEmail: m.senderEmail,
        text: m.text,
        sentAt: m.sentAt,
      }))
    );
    const payload = {
      schema: 'vz-chat-append-only-log/v2',
      exportedAt: new Date().toISOString(),
      documentId: doc.id,
      workspaceTitle: doc.title,
      storageStrategy: 'append_only',
      channelCount: data.channels.length,
      messageCount: records.length,
      messages: records,
    };
    downloadTextFile(
      slugifyFilename(`${doc.title}-chat-log`, 'json'),
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8',
      {
        category: 'log_archive',
        sourceFeature: 'chat',
        docId: doc.id,
        docTitle: doc.title,
        docType: 'chat',
        recordCount: records.length,
        summaryNote: `${records.length} append-only chat messages (.json)`,
      }
    );
    onNotify?.(isId ? 'Log pesan VZ Chat (.json) berhasil diunduh.' : 'VZ Chat message log (.json) downloaded.');
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-[264px_1fr] min-h-[calc(100dvh-3.5rem)] md:h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden">
      {/* Left Channel Rail */}
      <aside className="border-b md:border-b-0 md:border-r border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] p-3 flex flex-col gap-2.5 no-print">
        <div className="flex items-center justify-between px-1.5 gap-2">
          <span className="font-mono text-xs text-blue-600 dark:text-blue-400 truncate">
            chat.vz.gay
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {!isChannelRestricted && (
              <button
                type="button"
                onClick={() => setTemplatesModalOpen(true)}
                className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
              >
                Template
              </button>
            )}
            <button
              type="button"
              onClick={handleExportTranscriptTxt}
              title={isId ? 'Unduh Transkrip (.txt)' : 'Download Transcript (.txt)'}
              className="text-[11px] font-mono text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
            >
              .txt
            </button>
            <button
              type="button"
              onClick={handleExportTranscriptOdt}
              title={isId ? 'Unduh Transkrip (.odt)' : 'Download Transcript (.odt)'}
              className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              .odt
            </button>
          </div>
        </div>

        {/* Real-time presence & Room Invite strip */}
        <div className="px-2 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-slate-900 dark:text-white truncate">
              {isChannelRestricted
                ? isId
                  ? 'Akses Khusus Kanal'
                  : 'Channel-Only Access'
                : isId
                ? 'Ruang Obrolan Real-Time'
                : 'Real-Time Chat Room'}
            </div>
            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {collaborators.length > 0
                ? `${collaborators.length} ${isId ? 'peserta aktif' : 'active now'}`
                : `${data.channels.length} ${isId ? 'kanal tersedia' : 'channels'}`}
            </div>
          </div>
          {onOpenChatShare && (!isChannelRestricted || canShareChannels) && (
            <button
              type="button"
              onClick={() =>
                onOpenChatShare(isChannelRestricted ? 'channel' : 'room', activeChannel?.id)
              }
              className="px-2 py-1 rounded-md bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-[11px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-3 h-3" />
              <span>{isId ? 'Undang' : 'Invite'}</span>
            </button>
          )}
        </div>

        {/* Channel List */}
        <div className="flex md:flex-col gap-1 overflow-x-auto no-scrollbar md:overflow-y-auto md:flex-1">
          {data.channels.map((ch) => {
            const isSelected = activeChannel?.id === ch.id;
            const chPolicy = doc.sharing?.channelShares?.[ch.id];
            const isIndividuallyShared = Boolean(
              chPolicy && (chPolicy.linkEnabled || (chPolicy.allowedEmails?.length || 0) > 0)
            );
            const chEffectiveMode = resolveEffectiveChannelTriggerMode(userNotifSettings, ch.id);
            const unreadCount = userNotifSettings.unreadBadgeEnabled
              ? unreadByChannel[ch.id] || 0
              : 0;
            const unreadMentionCount = userNotifSettings.unreadBadgeEnabled
              ? unreadMentionsByChannel[ch.id] || 0
              : 0;
            return (
              <div
                key={ch.id}
                className={`group shrink-0 md:w-full rounded-lg flex items-center justify-between gap-1 pr-1 transition-colors ${
                  isSelected
                    ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveChId(ch.id)}
                  className="flex-1 min-w-0 text-left px-2.5 py-2 text-xs md:text-sm font-medium flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Hash className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{ch.name.replace(/^#/, '')}</span>
                    {userNotifSettings.enabled && chEffectiveMode === 'muted' && (
                      <BellOff
                        className="w-3 h-3 text-slate-400 shrink-0"
                        aria-label={isId ? 'Kanal dibisukan' : 'Channel muted'}
                      />
                    )}
                    {userNotifSettings.enabled && chEffectiveMode === 'mentions' && (
                      <AtSign
                        className="w-3 h-3 text-amber-500 shrink-0"
                        aria-label={isId ? 'Hanya notifikasi @mention' : '@mention notifications only'}
                      />
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1.5 shrink-0">
                    {unreadMentionCount > 0 && (
                      <span
                        data-testid={`chat-channel-mention-badge-${ch.id}`}
                        className="px-1.5 py-0.5 rounded-md bg-amber-500 text-white font-mono text-[10px] font-bold tabular-nums"
                        title={
                          isId
                            ? `${unreadMentionCount} mention belum dibaca`
                            : `${unreadMentionCount} unread mention(s)`
                        }
                      >
                        @{unreadMentionCount}
                      </span>
                    )}
                    {unreadCount > 0 && (
                      <span
                        data-testid={`chat-channel-unread-badge-${ch.id}`}
                        className="px-1.5 py-0.5 rounded-md bg-blue-600 text-white font-mono text-[10px] font-bold tabular-nums"
                      >
                        {unreadCount}
                      </span>
                    )}
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {ch.messages.length}
                    </span>
                  </span>
                </button>
                {onOpenChatShare && canShareChannels && (
                  <button
                    type="button"
                    data-testid={`share-channel-btn-${ch.id}`}
                    onClick={() => onOpenChatShare('channel', ch.id)}
                    title={
                      isId
                        ? `Bagikan hanya kanal ${ch.name}`
                        : `Share only channel ${ch.name}`
                    }
                    className={`p-1.5 rounded-md transition-colors cursor-pointer shrink-0 ${
                      isIndividuallyShared
                        ? 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/15'
                        : 'text-slate-400 opacity-70 group-hover:opacity-100 hover:text-blue-600 dark:hover:text-blue-400'
                    }`}
                  >
                    <Share2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Add channel input (only for full room members) */}
        {!isChannelRestricted && (
          <div className="flex gap-1.5 pt-2 border-t border-slate-200 dark:border-[#232732]">
            <input
              type="text"
              value={newChannelName}
              onChange={(e) => setNewChannelName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  createChannel();
                }
              }}
              placeholder={isId ? 'kanal-baru' : 'new-channel'}
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono"
            />
            <button
              type="button"
              onClick={createChannel}
              aria-label="Create channel"
              className="p-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        )}
      </aside>

      {/* Active Channel Conversation Pane */}
      <section className="flex flex-col bg-white dark:bg-[#0B0D11] min-h-0">
        {activeChannel && (
          <>
            <EditorRibbon
              lang={lang}
              testIdPrefix="chat-ribbon"
              defaultTabId="home"
              rightSlot={
                <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  AES-256-GCM · {activeChannel.name}
                </span>
              }
              tabs={[
                {
                  id: 'home',
                  labelId: 'Beranda & Kanal',
                  labelEn: 'Home & Channel',
                  content: (
                    <>
                      {!isChannelRestricted && (
                        <button
                          type="button"
                          onClick={() => setTemplatesModalOpen(true)}
                          className="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <LayoutTemplate className="w-3.5 h-3.5" />
                          <span>{isId ? 'Galeri Template' : 'Templates'}</span>
                        </button>
                      )}
                      {onOpenChatShare && canShareChannels && (
                        <button
                          type="button"
                          data-testid="chat-header-share-channel-btn"
                          onClick={() => onOpenChatShare('channel', activeChannel.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/35 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-500/20 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>{isId ? 'Bagikan Kanal Ini' : 'Share This Channel'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="chat-ribbon-notif-settings-btn"
                        onClick={() => setNotificationModalOpen(true)}
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                          userNotifSettings.enabled
                            ? 'border-blue-300 dark:border-blue-500/40 bg-blue-50/80 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                        }`}
                      >
                        {userNotifSettings.enabled ? (
                          <Bell className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        ) : (
                          <BellOff className="w-3.5 h-3.5 text-slate-400" />
                        )}
                        <span>
                          {isId ? 'Pengaturan Notifikasi' : 'Notification Settings'}
                        </span>
                      </button>
                      <button
                        type="button"
                        data-testid="chat-ribbon-rbac-btn"
                        onClick={() => setRbacModalOpen(true)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>{isId ? 'Peran Admin & @Mention' : 'Admin Roles & @Mention'}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="chat-export-log-csv-btn"
                        onClick={handleExportChatLogCsv}
                        className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        title={isId ? 'Ekspor Log Pesan (.csv)' : 'Export Message Log (.csv)'}
                      >
                        <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Log .csv</span>
                      </button>
                      <button
                        type="button"
                        data-testid="chat-export-log-json-btn"
                        onClick={handleExportChatLogJson}
                        className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        title={isId ? 'Ekspor Log Pesan (.json)' : 'Export Message Log (.json)'}
                      >
                        <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>.json</span>
                      </button>
                    </>
                  ),
                },
                {
                  id: 'export',
                  labelId: 'Transkrip & Cetak',
                  labelEn: 'Transcript & Print',
                  content: (
                    <>
                      <button
                        type="button"
                        onClick={handleExportTranscriptTxt}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 text-xs font-mono inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isId ? 'Transkrip .txt' : 'Transcript .txt'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportTranscriptOdt}
                        className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-mono inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isId ? 'Transkrip .odt' : 'Transcript .odt'}</span>
                      </button>
                      <PrintExportButtons
                        doc={doc}
                        lang={lang}
                        onOpenPrintPreview={onOpenPrintPreview}
                        compact
                      />
                    </>
                  ),
                },
              ]}
            />

            <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2 relative">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="font-display font-semibold text-sm text-slate-900 dark:text-white">
                    {activeChannel.name}
                  </div>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    ·
                  </span>
                  <span
                    data-testid="comm-editor-encryption-badge"
                    className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-700 dark:text-emerald-400"
                  >
                    <Lock className="w-3 h-3 shrink-0" />
                    <span>AES-256-GCM</span>
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    ·
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {getChatRoleLabel(callerActiveChannelRole, lang)}
                  </span>
                  {effectiveActiveMassPolicy === 'admins_only' && (
                    <>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                        ·
                      </span>
                      <span className="font-mono text-[11px] text-amber-700 dark:text-amber-400">
                        {isId ? '@semua Khusus Admin' : '@all Admins Only'}
                      </span>
                    </>
                  )}
                  {isChannelRestricted && (
                    <>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                        ·
                      </span>
                      <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                        {canPostInActiveChannel
                          ? isId
                            ? 'Kanal Dibagikan (Baca & Kirim)'
                            : 'Shared Channel (Read & Post)'
                          : isId
                          ? 'Kanal Dibagikan (Hanya Baca)'
                          : 'Shared Channel (Read Only)'}
                      </span>
                    </>
                  )}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {activeChannel.topic}
                </div>
              </div>

              {/* Channel Moderation, Mentions, RBAC, Notification & History Controls */}
              <div className="flex flex-wrap items-center gap-1.5 shrink-0 no-print">
                <button
                  type="button"
                  data-testid="chat-filter-mentions-btn"
                  aria-pressed={mentionsOnlyFilter}
                  onClick={() => setMentionsOnlyFilter((prev) => !prev)}
                  title={
                    isId
                      ? 'Saring pesan yang menyebut Anda (@mention)'
                      : 'Filter messages mentioning you (@mention)'
                  }
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    mentionsOnlyFilter
                      ? 'border-amber-500/60 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <AtSign className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>{isId ? 'Mention Saya' : 'My Mentions'}</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-75">
                    ({channelMentionCount})
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="chat-open-rbac-modal-btn"
                  onClick={() => setRbacModalOpen(true)}
                  title={
                    isId
                      ? 'Kelola Admin Ruangan, Admin Kanal, dan izin @semua'
                      : 'Manage Room Admins, Channel Admins, and @all policy'
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>{isId ? 'Admin & RBAC' : 'Admin & RBAC'}</span>
                </button>

                <button
                  type="button"
                  data-testid="chat-header-notif-settings-btn"
                  onClick={() => setNotificationModalOpen(true)}
                  title={
                    isId
                      ? 'Pengaturan Notifikasi VZ Chat (Opt-In)'
                      : 'VZ Chat Notification Settings (Opt-In)'
                  }
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    userNotifSettings.enabled && activeChannelNotifMode !== 'muted'
                      ? 'border-blue-500/40 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  {userNotifSettings.enabled && activeChannelNotifMode !== 'muted' ? (
                    <Bell className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  ) : (
                    <BellOff className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  <span>
                    {!userNotifSettings.enabled
                      ? isId
                        ? 'Notifikasi: Nonaktif'
                        : 'Notifications: Off'
                      : activeChannelNotifMode === 'muted'
                      ? isId
                        ? 'Notifikasi: Dibisukan'
                        : 'Notifications: Muted'
                      : activeChannelNotifMode === 'mentions'
                      ? isId
                        ? 'Notifikasi: @Mention'
                        : 'Notifications: @Mentions'
                      : isId
                      ? 'Notifikasi: Semua'
                      : 'Notifications: All'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="chat-batch-select-toggle"
                  onClick={() => {
                    setSelectionMode((prev) => !prev);
                    setSelectedMsgIds([]);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    selectionMode
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>{isId ? 'Pilih Pesan' : 'Select Messages'}</span>
                </button>

                <div className="relative">
                  <button
                    type="button"
                    data-testid="chat-history-menu-btn"
                    aria-expanded={historyMenuOpen}
                    onClick={() => setHistoryMenuOpen((prev) => !prev)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>{isId ? 'Riwayat' : 'History'}</span>
                    <ChevronDown className="w-3 h-3 opacity-60" />
                  </button>

                  {historyMenuOpen && (
                    <div
                      data-testid="chat-history-menu-dropdown"
                      className="absolute right-0 mt-1.5 w-72 rounded-xl border border-slate-200 dark:border-[#2A303E] bg-white dark:bg-[#141821] shadow-lg z-30 p-1.5 space-y-1"
                    >
                      <button
                        type="button"
                        data-testid="chat-clear-local-history-btn"
                        onClick={handleClearLocalHistory}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1E2433] transition-colors cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {isId ? 'Hapus Riwayat Lokal' : 'Clear Local History'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {isId
                            ? 'Sembunyikan riwayat di perangkat ini saja. Bisa diunduh lagi dari cloud.'
                            : 'Clear history on this device only. Can be downloaded from cloud anytime.'}
                        </div>
                      </button>

                      {localClearedAt && (
                        <button
                          type="button"
                          onClick={() => {
                            handleDownloadCloudHistory();
                            setHistoryMenuOpen(false);
                          }}
                          className="w-full text-left px-3 py-2 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-500/15 transition-colors cursor-pointer"
                        >
                          <div className="text-xs font-semibold text-blue-700 dark:text-blue-300 inline-flex items-center gap-1.5">
                            <CloudDownload className="w-3.5 h-3.5" />
                            <span>{isId ? 'Unduh Pesan dari Cloud' : 'Download Messages from Cloud'}</span>
                          </div>
                        </button>
                      )}

                      {canModerateActiveChannel && (
                        <div className="pt-1 border-t border-slate-200 dark:border-[#232732]">
                          <button
                            type="button"
                            data-testid="chat-purge-global-history-btn"
                            onClick={() => {
                              setHistoryMenuOpen(false);
                              setConfirmModal({ kind: 'purge_global' });
                            }}
                            className="w-full text-left px-3 py-2 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                          >
                            <div className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                              {isId
                                ? 'Hapus Semua Log / Riwayat Pesan (Global)'
                                : 'Clear All Message History (Global)'}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {isId
                                ? 'Khusus Pemilik/Admin: hapus permanen untuk semua orang tanpa sisa gelembung.'
                                : 'Owner/Admin only: permanently clear for everyone, leaving 1 flat system notice.'}
                            </div>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Batch Selection Toolbar */}
            {selectionMode && (
              <div
                data-testid="chat-batch-toolbar"
                className="px-4 sm:px-5 py-2 border-b border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 flex flex-wrap items-center justify-between gap-2 text-xs no-print"
              >
                <div className="text-blue-800 dark:text-blue-200 font-medium tabular-nums">
                  {selectedMsgIds.length}{' '}
                  {isId ? 'pesan dipilih untuk dihapus' : 'message(s) selected'}
                  {!canModerateActiveChannel && (
                    <span className="ml-2 text-[11px] text-slate-500 dark:text-slate-400 font-normal">
                      ({isId ? 'Anda hanya dapat memilih pesan sendiri' : 'Own messages only'})
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="chat-batch-delete-btn"
                    disabled={selectedMsgIds.length === 0}
                    onClick={() =>
                      setConfirmModal({ kind: 'batch', messageIds: selectedMsgIds })
                    }
                    className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {isId
                        ? `Hapus ${selectedMsgIds.length} Pesan`
                        : `Delete ${selectedMsgIds.length}`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectionMode(false);
                      setSelectedMsgIds([]);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-[#2A303E] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 font-medium cursor-pointer"
                  >
                    {isId ? 'Batal' : 'Cancel'}
                  </button>
                </div>
              </div>
            )}

            {/* Local History Cleared Banner + Download from Cloud Action */}
            {localClearedAt && (
              <div
                data-testid="chat-local-cleared-banner"
                className="px-4 sm:px-5 py-2.5 border-b border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#121620] flex flex-wrap items-center justify-between gap-2 text-xs no-print"
              >
                <span className="text-slate-600 dark:text-slate-300">
                  {isId
                    ? `Riwayat lokal dihapus (${locallyHiddenCount} pesan disembunyikan di perangkat ini). Pesan tetap aman di cloud.`
                    : `Local history cleared (${locallyHiddenCount} message(s) hidden on this device). Messages remain safe in cloud.`}
                </span>
                <button
                  type="button"
                  data-testid="chat-download-cloud-history-btn"
                  onClick={handleDownloadCloudHistory}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <CloudDownload className="w-3.5 h-3.5" />
                  <span>{isId ? 'Unduh Pesan dari Cloud' : 'Download Messages from Cloud'}</span>
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {displayedMessages.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2.5">
                  <div>
                    {mentionsOnlyFilter
                      ? isId
                        ? `Belum ada pesan yang menyebut Anda (@mention) di ${activeChannel.name}.`
                        : `No messages mentioning you in ${activeChannel.name} yet.`
                      : localClearedAt
                      ? isId
                        ? 'Riwayat lokal kosong. Klik "Unduh Pesan dari Cloud" di atas untuk memulihkan pesan sebelumnya.'
                        : 'Local history is empty. Click "Download Messages from Cloud" above to restore previous messages.'
                      : isId
                      ? `Belum ada pesan di ${activeChannel.name}. Mulai percakapan tim sekarang.`
                      : `No messages in ${activeChannel.name} yet. Start the conversation.`}
                  </div>
                  {mentionsOnlyFilter && (
                    <button
                      type="button"
                      data-testid="chat-clear-mentions-filter-btn"
                      onClick={() => setMentionsOnlyFilter(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#2A303E] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] font-medium cursor-pointer"
                    >
                      {isId ? 'Tampilkan Semua Pesan' : 'Show All Messages'}
                    </button>
                  )}
                </div>
              ) : (
                displayedMessages.map((m) => {
                  // 1. Flat unbubbled inline system notice (no box/bubble!)
                  if (m.isSystemNotice) {
                    return (
                      <div
                        key={m.id}
                        data-testid={`chat-system-notice-${m.id}`}
                        className="py-2 text-center text-xs text-slate-400 dark:text-slate-500 select-none"
                      >
                        {m.systemNoticeType === 'history_cleared'
                          ? isId
                            ? CHAT_HISTORY_CLEARED_ID
                            : CHAT_HISTORY_CLEARED_EN
                          : m.text}
                      </div>
                    );
                  }

                  const senderLower = normalizeEmailKey(m.senderEmail);
                  const callerLower = normalizeEmailKey(user.email);
                  const isOwnMsg = Boolean(callerLower) && senderLower === callerLower;
                  const isSenderBlocked =
                    !isOwnMsg && isEmailBlocked(senderLower, blockedEmailSet);
                  const isRevealed = Boolean(revealedBlockedMsgIds[m.id]);
                  const senderRole = resolveUserChatRole({
                    chatData: data,
                    channelId: activeChannel.id,
                    userEmail: senderLower === 'guest@chat.vz.gay' ? '' : senderLower,
                    ownerEmail: doc.ownerEmail,
                  });
                  const senderCanMass = canUserTriggerMassMention({
                    chatData: data,
                    channelId: activeChannel.id,
                    userEmail: senderLower === 'guest@chat.vz.gay' ? '' : senderLower,
                    ownerEmail: doc.ownerEmail,
                  });
                  const isMentioningMe =
                    !m.isDeleted &&
                    doesMessageMentionUser(m.text, user, { allowMassMention: senderCanMass });
                  const canDeleteThis = canUserDeleteChatMessage({
                    message: m,
                    actorEmail: user.email,
                    actorName: user.name,
                    isRoomCreator,
                    actorRole: callerActiveChannelRole,
                  });
                  const isChecked = selectedMsgIds.includes(m.id);
                  const canBlockSender =
                    Boolean(onBlockUser) &&
                    !isOwnMsg &&
                    !isSenderBlocked &&
                    !m.isDeleted &&
                    isValidEmailFormat(senderLower) &&
                    !senderLower.endsWith('@vz.local');

                  if (isSenderBlocked && !isRevealed && !m.isDeleted) {
                    return (
                      <div
                        key={m.id}
                        data-testid={`chat-blocked-msg-${m.id}`}
                        className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <ShieldBan className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          <span>
                            {isId
                              ? 'Pesan dari akun terblokir disembunyikan'
                              : 'Message from a blocked account hidden'}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedBlockedMsgIds((prev) => ({ ...prev, [m.id]: true }))
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>{isId ? 'Tampilkan sementara' : 'Reveal temporarily'}</span>
                        </button>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={m.id}
                      data-testid={`chat-msg-${m.id}`}
                      data-mentioned-me={isMentioningMe ? 'true' : 'false'}
                      className={`group flex items-start gap-2.5 rounded-lg transition-colors ${
                        isChecked
                          ? 'bg-blue-50/60 dark:bg-blue-500/10 -mx-2 px-2 py-1.5'
                          : isMentioningMe
                          ? 'bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/70 dark:border-amber-500/25 -mx-2 px-2.5 py-2'
                          : ''
                      }`}
                    >
                      {selectionMode && !m.isDeleted && (
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={!canDeleteThis}
                          onChange={() => toggleSelectMsg(m.id)}
                          aria-label={
                            isId
                              ? `Pilih pesan dari ${m.senderName}`
                              : `Select message from ${m.senderName}`
                          }
                          data-testid={`chat-select-checkbox-${m.id}`}
                          className="mt-1 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed shrink-0"
                        />
                      )}

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {m.senderName}
                            </span>
                            {senderRole !== 'member' && (
                              <span className="font-mono text-[10px] text-blue-600 dark:text-blue-400">
                                · {getChatRoleLabel(senderRole, lang)}
                              </span>
                            )}
                            <span className="font-mono text-[11px] text-slate-400">
                              {m.senderEmail}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                              {new Date(m.sentAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {isMentioningMe && (
                              <span className="font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                · @Mention
                              </span>
                            )}
                            {isSenderBlocked && !m.isDeleted && (
                              <span className="font-mono text-[10px] text-rose-600 dark:text-rose-400">
                                · {isId ? 'Diblokir' : 'Blocked'}
                              </span>
                            )}
                          </div>

                          {!m.isDeleted && (
                            <div className="flex items-center gap-1.5 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity no-print">
                              <button
                                type="button"
                                data-testid={`share-chat-msg-${m.id}`}
                                onClick={() =>
                                  setShareModalTarget({ channel: activeChannel, message: m })
                                }
                                title={
                                  isId
                                    ? 'Bagikan pesan ke kanal lain di ruang chat ini'
                                    : 'Share message to another channel in this room'
                                }
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/10 cursor-pointer"
                              >
                                <Forward className="w-3 h-3" />
                                <span>{isId ? 'Bagikan' : 'Share'}</span>
                              </button>
                              {canDeleteThis && (
                                <button
                                  type="button"
                                  data-testid={`delete-chat-msg-${m.id}`}
                                  onClick={() =>
                                    setConfirmModal({ kind: 'single', messageId: m.id })
                                  }
                                  title={isId ? 'Hapus pesan ini' : 'Delete this message'}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>{isId ? 'Hapus' : 'Delete'}</span>
                                </button>
                              )}
                              {!isOwnMsg && onReportChatMessage && (
                                <button
                                  type="button"
                                  data-testid={`report-chat-msg-${m.id}`}
                                  onClick={() =>
                                    onReportChatMessage({
                                      doc,
                                      channelId: activeChannel.id,
                                      channelName: activeChannel.name,
                                      messageId: m.id,
                                      senderName: m.senderName,
                                      senderEmail: m.senderEmail,
                                      text: m.text,
                                    })
                                  }
                                  title={isId ? 'Laporkan pesan ini' : 'Report this message'}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-500/10 cursor-pointer"
                                >
                                  <Flag className="w-3 h-3" />
                                  <span>{isId ? 'Laporkan' : 'Report'}</span>
                                </button>
                              )}
                              {canBlockSender && onBlockUser && (
                                <button
                                  type="button"
                                  data-testid={`block-chat-sender-${m.id}`}
                                  onClick={() =>
                                    onBlockUser({ email: m.senderEmail, name: m.senderName })
                                  }
                                  title={isId ? 'Blokir pengirim' : 'Block sender'}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                                >
                                  <ShieldBan className="w-3 h-3" />
                                  <span>{isId ? 'Blokir' : 'Block'}</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Message Body or Deleted Tombstone */}
                        {m.isDeleted ? (
                          <div
                            data-testid={`chat-tombstone-${m.id}`}
                            className="text-xs italic text-slate-400 dark:text-slate-500 py-0.5"
                          >
                            {getChatTombstoneText(m, lang)}
                          </div>
                        ) : (
                          <>
                            {m.sharedFrom && (
                              <div
                                data-testid={`chat-shared-origin-${m.id}`}
                                className="px-2.5 py-1.5 rounded-lg border border-blue-200/80 dark:border-blue-500/30 bg-blue-50/50 dark:bg-blue-500/10 text-[11px] space-y-0.5"
                              >
                                <div className="flex flex-wrap items-center gap-1.5 text-blue-700 dark:text-blue-300 font-medium">
                                  <Forward className="w-3 h-3 shrink-0" />
                                  <span>
                                    {isId
                                      ? `Dibagikan dari ${m.sharedFrom.channelName} · Pesan asli oleh ${m.sharedFrom.originalSenderName}`
                                      : `Shared from ${m.sharedFrom.channelName} · Original by ${m.sharedFrom.originalSenderName}`}
                                  </span>
                                </div>
                                {m.sharedFrom.comment && (
                                  <div className="text-xs text-slate-700 dark:text-slate-200">
                                    {m.sharedFrom.comment}
                                  </div>
                                )}
                              </div>
                            )}
                            {m.text && (
                              <div className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                                <MarkdownRenderer
                                  markdown={m.text}
                                  compact
                                  mentionHighlight={{
                                    currentUser: user,
                                    allowMassMention: senderCanMass,
                                  }}
                                />
                              </div>
                            )}
                            {m.attachments && m.attachments.length > 0 && (
                              <div className="flex flex-wrap gap-2.5 pt-1.5">
                                {m.attachments.map((att) => {
                                  const src = att.remoteUrl || att.dataUrl || '';
                                  return (
                                    <div
                                      key={att.id}
                                      data-testid={`chat-attachment-${att.id}`}
                                      className="rounded-xl border border-slate-200 dark:border-[#232732] bg-slate-50/70 dark:bg-[#13161C] overflow-hidden max-w-xs"
                                    >
                                      {src && att.mimeType.startsWith('image/') && (
                                        <div className="bg-slate-100 dark:bg-slate-950 p-1.5 flex items-center justify-center max-h-44 overflow-hidden border-b border-slate-200/70 dark:border-[#232732]">
                                          <img
                                            src={src}
                                            alt={att.fileName}
                                            referrerPolicy="no-referrer"
                                            className="max-h-40 w-auto object-contain rounded"
                                          />
                                        </div>
                                      )}
                                      <div className="p-2.5 space-y-2">
                                        <div className="min-w-0">
                                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                                            {att.fileName}
                                          </div>
                                          <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                                            {formatStorageBytes(att.sizeBytes)} · SHA256:{att.sha256.slice(0, 8)}
                                          </div>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1.5 no-print">
                                          <button
                                            type="button"
                                            data-testid={`chat-copy-asset-${att.id}`}
                                            onClick={() => void handleCopyAttachmentToWorkspace(att)}
                                            className="px-2 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <Copy className="w-3 h-3" />
                                            <span>{isId ? 'Salin ke /assets' : 'Copy to /assets'}</span>
                                          </button>
                                          <button
                                            type="button"
                                            data-testid={`chat-shortcut-asset-${att.id}`}
                                            onClick={() => void handleCreateAttachmentShortcut(att)}
                                            className="px-2 py-1 rounded-md border border-slate-300 dark:border-[#2A303E] bg-white dark:bg-[#1A1E28] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#232836] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <Link2 className="w-3 h-3" />
                                            <span>{isId ? 'Buat Pintasan' : 'Create Shortcut'}</span>
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {canPostInActiveChannel ? (
              <form
                onSubmit={sendMessage}
                className="p-3 sm:p-4 border-t border-slate-200 dark:border-[#232732] flex flex-col gap-2 no-print"
              >
                {/* Pending attachments preview */}
                {pendingAttachments.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {pendingAttachments.map((att) => (
                      <div
                        key={att.id}
                        className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-500/35 bg-blue-50/70 dark:bg-blue-500/10 text-xs text-blue-800 dark:text-blue-200"
                      >
                        <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                        <span className="max-w-[160px] truncate font-medium">{att.fileName}</span>
                        <span className="font-mono text-[10px] opacity-75">
                          {formatStorageBytes(att.sizeBytes)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingAttachments((prev) => prev.filter((p) => p.id !== att.id))
                          }
                          aria-label={isId ? 'Hapus lampiran' : 'Remove attachment'}
                          className="p-0.5 rounded hover:bg-blue-200/60 dark:hover:bg-blue-500/20 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Inline /assets image picker */}
                {assetPickerOpen && (
                  <div
                    data-testid="chat-asset-picker"
                    className="p-2.5 rounded-xl border border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#13161C] space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {isId ? 'Pilih Gambar dari Galeri /assets Anda' : 'Pick Image from Your /assets Gallery'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAssetPickerOpen(false)}
                        className="p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {availableAssets.length === 0 ? (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 py-2">
                        {isId
                          ? 'Belum ada gambar di /assets Anda. Gunakan tombol Unggah Gambar untuk menambahkan.'
                          : 'No images in your /assets yet. Use Upload Image to add one.'}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-40 overflow-y-auto">
                        {availableAssets.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => handleAttachExistingAsset(a)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-[#2A303E] bg-white dark:bg-[#0E1117] hover:border-blue-500 text-left space-y-1 cursor-pointer"
                          >
                            <img
                              src={getWorkspaceAssetUrl(a)}
                              alt={a.fileName}
                              className="h-14 w-full object-contain rounded bg-slate-100 dark:bg-slate-900"
                            />
                            <div className="text-[10px] font-medium text-slate-700 dark:text-slate-200 truncate">
                              {a.fileName}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {mentionPolicyError && (
                  <div
                    role="alert"
                    data-testid="chat-mention-policy-error"
                    className="px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-500/35 bg-rose-50/80 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2"
                  >
                    <span>{mentionPolicyError}</span>
                    <button
                      type="button"
                      onClick={() => setMentionPolicyError(null)}
                      aria-label={isId ? 'Tutup peringatan' : 'Dismiss warning'}
                      className="p-0.5 rounded hover:bg-rose-200/50 dark:hover:bg-rose-500/20 cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {isMentionPopoverOpen && (
                  <ChatMentionAutocompletePopover
                    isOpen={isMentionPopoverOpen}
                    lang={lang}
                    query={activeMentionQuery?.query || ''}
                    candidates={filteredMentionCandidates}
                    activeIndex={Math.min(
                      mentionActiveIdx,
                      Math.max(0, filteredMentionCandidates.length - 1)
                    )}
                    onHoverIndex={setMentionActiveIdx}
                    onSelect={handleSelectMentionCandidate}
                    onClose={() => setMentionPopoverDismissed(true)}
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="chat-insert-mention-btn"
                      onClick={handleInsertMentionTrigger}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] font-medium cursor-pointer"
                    >
                      <AtSign className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                      <span>{isId ? 'Sebut @Mention' : 'Mention @'}</span>
                    </button>
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] font-medium cursor-pointer">
                      <Upload className="w-3 h-3 text-blue-600" />
                      <span>
                        {uploadingAttachment
                          ? isId
                            ? 'Mengunggah...'
                            : 'Uploading...'
                          : isId
                          ? 'Unggah Gambar'
                          : 'Upload Image'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/avif,image/gif,image/svg+xml"
                        onChange={handleUploadChatImage}
                        className="hidden"
                        data-testid="chat-upload-image-input"
                      />
                    </label>
                    <button
                      type="button"
                      data-testid="chat-pick-asset-btn"
                      onClick={() => {
                        setAvailableAssets(
                          loadWorkspaceAssets().filter(
                            (a) => !a.isShortcut && a.mimeType.startsWith('image/')
                          )
                        );
                        setAssetPickerOpen((prev) => !prev);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] font-medium cursor-pointer"
                    >
                      <ImageIcon className="w-3 h-3 text-emerald-600" />
                      <span>{isId ? 'Pilih dari /assets' : 'Pick from /assets'}</span>
                    </button>
                  </div>
                  {!callerCanMassMention && (
                    <span className="font-mono text-[10px] text-amber-700 dark:text-amber-400">
                      {isId ? '@semua khusus Admin · Ketik @nama' : '@all Admins only · Type @name'}
                    </span>
                  )}
                </div>

                <div className="flex items-end gap-2">
                  <UniversalRichTextField
                    lang={lang}
                    value={draft}
                    onChange={handleDraftChange}
                    rows={2}
                    showFormatBar="collapsible"
                    submitOnEnter
                    onSubmit={() => sendMessage()}
                    placeholder={
                      isId
                        ? `Kirim pesan ke ${activeChannel.name}... Ketik @ untuk mention (Enter kirim)`
                        : `Message ${activeChannel.name}... Type @ to mention (Enter to send)`
                    }
                    className="flex-1 min-w-0"
                    textareaClassName="px-3.5 py-2 text-sm bg-[#FAFAFA] dark:bg-[#13161C]"
                  />
                  <button
                    type="submit"
                    data-testid="chat-send-btn"
                    className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isId ? 'Kirim' : 'Send'}</span>
                  </button>
                </div>
              </form>
            ) : (
              <div className="px-4 py-3 border-t border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#13161C] text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 no-print">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isId
                    ? `Anda memiliki akses Hanya Baca pada ${activeChannel.name}.`
                    : `You have Read-Only access to ${activeChannel.name}.`}
                </span>
              </div>
            )}
          </>
        )}
      </section>

      {/* Moderation Confirmation Modal */}
      {confirmModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          data-testid="chat-confirm-modal"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#2A303E] bg-white dark:bg-[#141821] p-5 shadow-2xl space-y-4">
            <div className="space-y-1.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {confirmModal.kind === 'purge_global'
                  ? isId
                    ? 'Hapus Semua Log / Riwayat Pesan?'
                    : 'Clear All Message History?'
                  : confirmModal.kind === 'batch'
                  ? isId
                    ? `Hapus ${confirmModal.messageIds.length} Pesan Terpilih?`
                    : `Delete ${confirmModal.messageIds.length} Selected Messages?`
                  : isId
                  ? 'Hapus Pesan Ini?'
                  : 'Delete This Message?'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {confirmModal.kind === 'purge_global'
                  ? isId
                    ? 'Seluruh isi pesan dan lampiran pada kanal ini akan dihapus permanen dari database untuk semua peserta tanpa menyisakan gelembung pesan, hanya meninggalkan 1 baris notifikasi "Log/riwayat pesan telah dihapus".'
                    : 'All messages and attachments in this channel will be permanently removed from the database for everyone, leaving only a single flat system notice.'
                  : isId
                  ? isRoomCreator
                    ? 'Isi pesan dan lampiran akan dihapus permanen dari database dan diganti keterangan "Pesan ini telah dihapus oleh pembuat ruang chat".'
                    : 'Isi pesan dan lampiran Anda akan dihapus permanen dari database dan diganti keterangan "Pesan ini telah dihapus".'
                  : 'Message content and attachments will be permanently scrubbed from the database and replaced with a deleted notice.'}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                data-testid="chat-confirm-cancel-btn"
                onClick={() => setConfirmModal(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#2A303E] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2433] cursor-pointer"
              >
                {isId ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="button"
                data-testid="chat-confirm-ok-btn"
                onClick={() => {
                  if (confirmModal.kind === 'purge_global') {
                    executePurgeGlobalHistory();
                  } else if (confirmModal.kind === 'batch') {
                    executeScrubMessages(confirmModal.messageIds);
                  } else {
                    executeScrubMessages([confirmModal.messageId]);
                  }
                }}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                {isId ? 'Ya, Hapus Permanen' : 'Yes, Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ChatNotificationSettingsModal
        isOpen={notificationModalOpen}
        lang={lang}
        roomTitle={doc.title}
        channels={data.channels}
        settings={userNotifSettings}
        onUpdateSettings={handleUpdateNotificationSettings}
        onNotify={onNotify}
        onClose={() => setNotificationModalOpen(false)}
      />

      <ChatRbacAdminModal
        isOpen={rbacModalOpen}
        lang={lang}
        roomTitle={doc.title}
        ownerName={doc.ownerName}
        ownerEmail={doc.ownerEmail}
        channels={data.channels}
        activeChannelId={activeChannel?.id}
        policy={rbacPolicy}
        callerEmail={user.email}
        callerRoomRole={callerRoomRole}
        knownEmails={knownAdminEmails}
        onUpdatePolicy={handleUpdateRbacPolicy}
        onNotify={onNotify}
        onClose={() => setRbacModalOpen(false)}
      />

      <ChatShareMessageModal
        isOpen={Boolean(shareModalTarget)}
        lang={lang}
        roomTitle={doc.title}
        sourceChannel={shareModalTarget?.channel || null}
        message={shareModalTarget?.message || null}
        channels={data.channels}
        canPostInChannel={canPostInChannel}
        onConfirmShare={handleConfirmShareMessage}
        onClose={() => setShareModalTarget(null)}
      />

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="chat"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={(tpl) => {
          if (tpl.payload.chatData) {
            onChangeChat(tpl.payload.chatData);
            setActiveChId(tpl.payload.chatData.channels[0]?.id ?? '');
          }
        }}
      />
    </div>
  );
}

// ============================================================================
// 2. VZ GROUPS (groups.vz.gay) — Non-Chat Team Directory, ACL & Per-Group Export
// ============================================================================
export function GroupsEditor({
  doc,
  lang,
  workspaceDocs = [],
  onChangeGroups,
  onOpenDocument,
  onNavigateToChat,
  onOpenPrintPreview,
  onNotify,
}: {
  doc: DeskDocument;
  lang: Language;
  workspaceDocs?: DeskDocument[];
  onChangeGroups: (data: GroupsData) => void;
  onOpenDocument?: (targetDoc: DeskDocument) => void;
  onNavigateToChat?: () => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
  onNotify?: (msg: string) => void;
}) {
  const isId = lang === 'id';
  const data: GroupsData = doc.groupsData ?? { groups: [] };

  const [groupName, setGroupName] = useState('');
  const [groupDept, setGroupDept] = useState('');
  const [groupMaxMembers, setGroupMaxMembers] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'list'>('cards');

  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'members' | 'docs' | 'settings'>('members');

  const [memberEmailByGroup, setMemberEmailByGroup] = useState<Record<string, string>>({});
  const [memberTitleByGroup, setMemberTitleByGroup] = useState<Record<string, string>>({});
  const [bulkOpenGroupId, setBulkOpenGroupId] = useState<string | null>(null);
  const [bulkTextByGroup, setBulkTextByGroup] = useState<Record<string, string>>({});

  const [error, setError] = useState<string | null>(null);
  const [busyExportKey, setBusyExportKey] = useState<string | null>(null);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);

  const createGroupNameInputRef = useRef<HTMLInputElement | null>(null);

  const dirSummary = useMemo(() => summarizeGroupDirectory({ groupsData: data }, 3), [data]);

  const linkedDocsByGroupId = useMemo(() => {
    const map = new Map<string, DeskDocument[]>();
    const activeWorkspaceDocs = workspaceDocs.filter((d) => !d.deletedAt);
    for (const grp of data.groups) {
      map.set(
        grp.id,
        activeWorkspaceDocs.filter((d) => d.sharing?.allowedGroupIds?.includes(grp.id))
      );
    }
    return map;
  }, [data.groups, workspaceDocs]);

  const totalUniqueLinkedDocs = useMemo(() => {
    const docIds = new Set<string>();
    for (const list of linkedDocsByGroupId.values()) {
      for (const d of list) docIds.add(d.id);
    }
    return docIds.size;
  }, [linkedDocsByGroupId]);

  const activeGroup = useMemo(
    () => data.groups.find((g) => g.id === activeGroupId) || null,
    [data.groups, activeGroupId]
  );

  // Close drawer cleanly on Escape key
  useEffect(() => {
    if (!activeGroupId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveGroupId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeGroupId]);

  // Clear activeGroupId if deleted
  useEffect(() => {
    if (activeGroupId && !data.groups.some((g) => g.id === activeGroupId)) {
      setActiveGroupId(null);
    }
  }, [activeGroupId, data.groups]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const g of data.groups) {
      if (g.department?.trim()) set.add(g.department.trim());
    }
    return Array.from(set).sort();
  }, [data.groups]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.groups.filter((g) => {
      const status = g.status || 'active';
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (deptFilter !== 'all' && (g.department || '') !== deptFilter) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        (g.department || '').toLowerCase().includes(q) ||
        (g.description || '').toLowerCase().includes(q) ||
        g.members.some(
          (m) =>
            m.email.toLowerCase().includes(q) ||
            m.name.toLowerCase().includes(q) ||
            (m.customTitle || '').toLowerCase().includes(q)
        )
      );
    });
  }, [data.groups, statusFilter, deptFilter, searchQuery]);

  const openManageDrawer = (groupId: string, tab: 'members' | 'docs' | 'settings' = 'members') => {
    setError(null);
    setActiveGroupId(groupId);
    setDrawerTab(tab);
  };

  const createGroup = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!groupName.trim()) return;
    const parsedMax = groupMaxMembers.trim() ? Number(groupMaxMembers.trim()) : null;
    const maxMembers =
      parsedMax && Number.isFinite(parsedMax) && parsedMax > 0 ? Math.floor(parsedMax) : null;

    const g: TeamGroup = {
      id: `grp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: groupName.trim(),
      handle: groupName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      description: isId
        ? 'Grup hak akses berbagi dokumen & struktur tim berbasis email SSO Auth0.'
        : 'Auth0 SSO email-based sharing permission group & team directory.',
      department: groupDept.trim() || (isId ? 'Umum' : 'General'),
      status: 'active',
      maxMembers,
      rules: isId
        ? 'Gunakan email login SSO Auth0 resmi. Grup ini khusus untuk manajemen anggota & hak akses berbagi dokumen.'
        : 'Use verified Auth0 SSO emails. Dedicated to team structure and document sharing ACLs.',
      defaultRole: 'viewer',
      members: [],
    };
    onChangeGroups({ groups: [g, ...data.groups] });
    setGroupName('');
    setGroupDept('');
    setGroupMaxMembers('');
    onNotify?.(
      isId
        ? `Grup "${g.name}" ditambahkan ke direktori "${doc.title}".`
        : `Added group "${g.name}" to directory "${doc.title}".`
    );
  };

  const addMember = (groupId: string) => {
    setError(null);
    const target = data.groups.find((g) => g.id === groupId);
    if (!target) return;
    const raw = (memberEmailByGroup[groupId] || '').trim();
    if (!isValidEmailFormat(raw)) {
      setError(
        isId
          ? 'Masukkan email login SSO Auth0 yang valid.'
          : 'Enter a valid Auth0 SSO email address.'
      );
      return;
    }
    const email = normalizeSsoEmail(raw);
    if (target.members.some((m) => normalizeSsoEmail(m.email) === email)) {
      setMemberEmailByGroup((prev) => ({ ...prev, [groupId]: '' }));
      return;
    }
    if (target.maxMembers && target.members.length >= target.maxMembers) {
      setError(
        isId
          ? `Grup "${target.name}" sudah mencapai batas maksimum (${target.maxMembers} anggota).`
          : `Group "${target.name}" reached its maximum capacity (${target.maxMembers} members).`
      );
      return;
    }
    const customTitle = (memberTitleByGroup[groupId] || '').trim() || undefined;
    onChangeGroups({
      groups: data.groups.map((g) =>
        g.id === groupId
          ? {
              ...g,
              members: [
                ...g.members,
                {
                  email,
                  name: email.split('@')[0],
                  role: g.defaultRole,
                  customTitle,
                  addedAt: new Date().toISOString(),
                },
              ],
            }
          : g
      ),
    });
    setMemberEmailByGroup((prev) => ({ ...prev, [groupId]: '' }));
    setMemberTitleByGroup((prev) => ({ ...prev, [groupId]: '' }));
  };

  const handleBulkImportMembers = (groupId: string) => {
    setError(null);
    const target = data.groups.find((g) => g.id === groupId);
    if (!target) return;
    const raw = bulkTextByGroup[groupId] || '';
    const parsed = parseBulkGroupEmails(raw);
    if (parsed.valid.length === 0) {
      setError(
        isId
          ? 'Tidak ada email SSO valid ditemukan pada teks impor massal.'
          : 'No valid SSO emails found in bulk import input.'
      );
      return;
    }
    const existingSet = new Set(target.members.map((m) => normalizeSsoEmail(m.email)));
    const fresh = parsed.valid.filter((m) => !existingSet.has(m.email));
    const remainingSlots =
      target.maxMembers != null ? Math.max(0, target.maxMembers - target.members.length) : fresh.length;
    const toAdd = fresh.slice(0, remainingSlots);
    const skippedDueToQuota = fresh.length - toAdd.length;

    if (toAdd.length > 0) {
      const nowIso = new Date().toISOString();
      onChangeGroups({
        groups: data.groups.map((g) =>
          g.id === groupId
            ? {
                ...g,
                members: [
                  ...g.members,
                  ...toAdd.map((item) => ({
                    email: item.email,
                    name: item.name,
                    role: g.defaultRole,
                    customTitle: item.customTitle,
                    addedAt: nowIso,
                  })),
                ],
              }
            : g
        ),
      });
    }

    setBulkTextByGroup((prev) => ({ ...prev, [groupId]: '' }));
    setBulkOpenGroupId(null);
    onNotify?.(
      isId
        ? `${toAdd.length} anggota ditambahkan ke "${target.name}"${
            skippedDueToQuota > 0 ? ` · ${skippedDueToQuota} dilewati (batas kuota)` : ''
          }${parsed.invalid.length > 0 ? ` · ${parsed.invalid.length} baris tidak valid` : ''}.`
        : `Added ${toAdd.length} members to "${target.name}"${
            skippedDueToQuota > 0 ? ` · ${skippedDueToQuota} skipped (capacity limit)` : ''
          }${parsed.invalid.length > 0 ? ` · ${parsed.invalid.length} invalid entries` : ''}.`
    );
  };

  const duplicateGroup = (grp: TeamGroup) => {
    const copy: TeamGroup = {
      ...grp,
      id: `grp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${grp.name} (${isId ? 'Salinan' : 'Copy'})`,
      handle: `${grp.handle}-copy`,
      status: 'active',
      members: grp.members.map((m) => ({ ...m })),
    };
    onChangeGroups({ groups: [copy, ...data.groups] });
    onNotify?.(
      isId ? `Grup "${grp.name}" berhasil diduplikasi.` : `Duplicated group "${grp.name}".`
    );
  };

  const toggleArchiveGroup = (grp: TeamGroup) => {
    const isArchived = (grp.status || 'active') === 'archived';
    onChangeGroups({
      groups: data.groups.map((g) =>
        g.id === grp.id ? { ...g, status: isArchived ? 'active' : 'archived' } : g
      ),
    });
  };

  const deleteGroup = (grp: TeamGroup) => {
    if (activeGroupId === grp.id) setActiveGroupId(null);
    onChangeGroups({ groups: data.groups.filter((g) => g.id !== grp.id) });
  };

  const handleExportSingleGroupVz = async (grp: TeamGroup) => {
    setBusyExportKey(`vz-${grp.id}`);
    try {
      const pkg = await buildSingleGroupVzPackage(doc, grp);
      downloadBinaryFile(pkg.fileName, pkg.bytes, pkg.mimeType);
      onNotify?.(
        isId
          ? `Berkas tunggal ${pkg.fileName} berhasil diunduh (hanya grup "${grp.name}").`
          : `Downloaded single-group file ${pkg.fileName} ("${grp.name}" only).`
      );
    } finally {
      setBusyExportKey(null);
    }
  };

  const handleExportSingleGroupCsv = (grp: TeamGroup) => {
    const header = 'Group,Department,Status,Member_Name,Email,ACL_Role,Custom_Title';
    const rows = grp.members
      .map((m) =>
        [
          grp.name,
          grp.department || '',
          grp.status || 'active',
          m.name,
          m.email,
          m.role,
          m.customTitle || '',
        ]
          .map((cell) => `"${sanitizeCsvCell(cell).replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');
    downloadTextFile(
      slugifyFilename(grp.name, 'csv'),
      `${header}\n${rows}`,
      'text/csv;charset=utf-8'
    );
  };

  const handleExportSingleGroupOds = (grp: TeamGroup) => {
    const rows2d: string[][] = [
      ['Group', 'Department', 'Status', 'Member Name', 'Email', 'ACL Role', 'Custom Title'],
      ...grp.members.map((m) => [
        grp.name,
        grp.department || '',
        grp.status || 'active',
        m.name,
        m.email,
        m.role,
        m.customTitle || '',
      ]),
    ];
    downloadTextFile(
      slugifyFilename(grp.name, 'ods'),
      sheetToOdsXml(grp.name, rows2d),
      'application/vnd.oasis.opendocument.spreadsheet;charset=utf-8'
    );
  };

  const handleExportAllGroupsZip = async () => {
    if (data.groups.length === 0) return;
    setBusyExportKey('all-zip');
    try {
      const archive = await buildAllGroupsZipArchive(doc, data.groups);
      downloadBinaryFile(archive.fileName, archive.bytes, 'application/zip');
      onNotify?.(
        isId
          ? `Arsip ${archive.fileName} diunduh (${archive.groupFileNames.length} file .vzgroup terpisah, 1 file per grup).`
          : `Downloaded ${archive.fileName} (${archive.groupFileNames.length} separate .vzgroup files, 1 per group).`
      );
    } finally {
      setBusyExportKey(null);
    }
  };

  const activeGroupLinkedDocs = activeGroup ? linkedDocsByGroupId.get(activeGroup.id) || [] : [];
  const activeGroupAtCapacity = Boolean(
    activeGroup?.maxMembers && activeGroup.members.length >= activeGroup.maxMembers
  );
  const activeGroupQuotaRatio = activeGroup?.maxMembers
    ? Math.min(100, Math.round((activeGroup.members.length / activeGroup.maxMembers) * 100))
    : null;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      {/* Non-Chat Guidance Banner pointing clearly to VZ Chat */}
      <div
        data-testid="groups-vzchat-guidance-banner"
        className="rounded-xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/60 dark:bg-blue-500/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
            <MessageSquare className="w-3.5 h-3.5" />
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-200 leading-snug min-w-0">
            <span className="font-semibold text-slate-900 dark:text-white">
              {isId ? 'Butuh obrolan tim real-time?' : 'Need real-time team chat?'}
            </span>{' '}
            {isId
              ? 'VZ Groups khusus direktori & izin dokumen. Gunakan VZ Chat untuk ruang obrolan langsung.'
              : 'VZ Groups is for team directories & document ACLs. Use VZ Chat for live rooms.'}
          </p>
        </div>
        {onNavigateToChat && (
          <button
            type="button"
            data-testid="groups-open-vzchat-btn"
            onClick={onNavigateToChat}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
          >
            <span>{isId ? 'Buka VZ Chat' : 'Open VZ Chat'}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Distinct Project Directory Header (File Container vs Groups Inside) */}
      <div
        data-testid="groups-directory-header"
        className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
            <span className="text-blue-600 dark:text-blue-400 font-semibold">groups.vz.gay</span>
            <span aria-hidden="true">·</span>
            <span>{isId ? 'Berkas Direktori Proyek (.vzgroup)' : 'Project Directory File (.vzgroup)'}</span>
            <span aria-hidden="true">·</span>
            <span
              data-testid="comm-editor-encryption-badge"
              className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"
            >
              <Lock className="w-3 h-3" />
              AES-256-GCM
            </span>
          </div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white truncate">
            {doc.title}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isId
              ? '1 berkas direktori menampung banyak grup & akses tim (seperti direktori Google Workspace / Cloud).'
              : '1 directory file holds multiple team groups & ACLs (like a Google Workspace / Cloud directory).'}
          </p>
        </div>

        {/* Clean Tabular Directory Metrics (Zero-Pill) */}
        <div className="flex items-center divide-x divide-slate-200 dark:divide-[#232732] shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100 dark:border-[#1E232D]">
          <div className="pr-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {isId ? 'Grup di Direktori' : 'Groups'}
            </div>
            <div className="font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">
              {dirSummary.groupCount}
            </div>
          </div>
          <div className="px-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {isId ? 'Anggota Unik' : 'Unique Members'}
            </div>
            <div className="font-mono tabular-nums text-base font-bold text-blue-600 dark:text-blue-400">
              {dirSummary.uniqueMemberCount}
            </div>
          </div>
          <div className="pl-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {isId ? 'Dokumen Tertaut' : 'Linked Docs'}
            </div>
            <div className="font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">
              {totalUniqueLinkedDocs}
            </div>
          </div>
        </div>
      </div>

      {/* Grouped Tabbed Ribbon (VZ Groups) */}
      <div className="-mx-4 sm:-mx-6">
        <EditorRibbon
          lang={lang}
          testIdPrefix="groups-ribbon"
          defaultTabId="home"
          rightSlot={
            <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400 tabular-nums">
              {data.groups.length} {isId ? 'grup' : 'groups'} · {dirSummary.activeGroupCount}{' '}
              {isId ? 'aktif' : 'active'}
            </span>
          }
          tabs={[
            {
              id: 'home',
              labelId: 'Beranda & Tim',
              labelEn: 'Home & Teams',
              content: (
                <>
                  <button
                    type="button"
                    onClick={() => setTemplatesModalOpen(true)}
                    className="px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <LayoutTemplate className="w-3.5 h-3.5" />
                    <span>{isId ? 'Galeri Template' : 'Templates'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="groups-export-all-zip-btn"
                    disabled={data.groups.length === 0 || busyExportKey === 'all-zip'}
                    onClick={() => void handleExportAllGroupsZip()}
                    className="px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50/70 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <FolderArchive className="w-3.5 h-3.5" />
                    <span>
                      {busyExportKey === 'all-zip'
                        ? isId
                          ? 'Mengemas ZIP...'
                          : 'Packing ZIP...'
                        : isId
                        ? `Unduh Semua Grup (.zip · ${data.groups.length} file)`
                        : `Download All Groups (.zip · ${data.groups.length} files)`}
                    </span>
                  </button>
                </>
              ),
            },
            {
              id: 'export',
              labelId: 'Cetak & Arsip',
              labelEn: 'Print & Archive',
              content: (
                <PrintExportButtons
                  doc={doc}
                  lang={lang}
                  onOpenPrintPreview={onOpenPrintPreview}
                  compact
                />
              ),
            },
          ]}
        />
      </div>

      {/* Section Heading: Team Groups Inside This Directory */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            {isId ? 'Daftar Grup di Dalam Direktori Ini' : 'Team Groups in This Directory'}
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {filteredGroups.length}/{data.groups.length} {isId ? 'tampil' : 'shown'}
          </span>
        </div>

        {/* Create Group Form */}
        <form
          onSubmit={createGroup}
          className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_0.8fr_auto] gap-2.5 no-print"
        >
          <input
            ref={createGroupNameInputRef}
            type="text"
            data-testid="groups-new-name-input"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder={isId ? 'Nama grup baru (mis. Tim Redaksi)...' : 'New group name...'}
            className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
          />
          <input
            type="text"
            value={groupDept}
            onChange={(e) => setGroupDept(e.target.value)}
            placeholder={isId ? 'Departemen / Divisi (opsional)' : 'Department / Division (optional)'}
            className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
          />
          <input
            type="number"
            min={1}
            max={5000}
            value={groupMaxMembers}
            onChange={(e) => setGroupMaxMembers(e.target.value)}
            placeholder={isId ? 'Batas anggota (opsional)' : 'Max members (optional)'}
            className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-mono tabular-nums"
          />
          <button
            type="submit"
            data-testid="groups-create-submit-btn"
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isId ? 'Tambah Grup' : 'Add Group'}</span>
          </button>
        </form>

        {/* Filter, Search & View Mode Switcher Bar */}
        {data.groups.length > 0 && (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 no-print">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
                {(
                  [
                    { id: 'all' as const, label: isId ? 'Semua' : 'All' },
                    { id: 'active' as const, label: isId ? 'Aktif' : 'Active' },
                    { id: 'archived' as const, label: isId ? 'Arsip' : 'Archived' },
                  ]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatusFilter(opt.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      statusFilter === opt.id
                        ? 'bg-white dark:bg-[#1C202B] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {departments.length > 0 && (
                <select
                  aria-label="Filter by department"
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs text-slate-700 dark:text-slate-200"
                >
                  <option value="all">{isId ? 'Semua Departemen' : 'All Departments'}</option>
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 md:w-60">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isId ? 'Cari grup, departemen, anggota...' : 'Search groups, dept, members...'}
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs"
                />
              </div>

              {/* Card vs Compact List View Switcher */}
              <div
                className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shrink-0"
                role="group"
                aria-label={isId ? 'Mode tampilan grup' : 'Group view mode'}
              >
                <button
                  type="button"
                  data-testid="groups-view-cards-btn"
                  onClick={() => setViewMode('cards')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'cards'
                      ? 'bg-white dark:bg-[#1C202B] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>{isId ? 'Kartu' : 'Cards'}</span>
                </button>
                <button
                  type="button"
                  data-testid="groups-view-list-btn"
                  onClick={() => setViewMode('list')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'list'
                      ? 'bg-white dark:bg-[#1C202B] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>{isId ? 'Daftar' : 'List'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {error && !activeGroup && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Empty Directory State (0 groups) */}
        {data.groups.length === 0 ? (
          <div
            data-testid="groups-empty-directory-state"
            className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] p-8 sm:p-10 text-center space-y-3"
          >
            <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#1C202B] text-blue-600 dark:text-blue-400 mx-auto flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {isId ? 'Direktori ini masih kosong' : 'This directory is empty'}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {isId
                  ? 'Tambahkan satu atau beberapa grup tim di formulir atas untuk mulai mengatur anggota SSO dan izin berbagi dokumen.'
                  : 'Add one or more team groups using the form above to manage SSO members and document sharing permissions.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => createGroupNameInputRef.current?.focus()}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isId ? 'Buat Grup Pertama' : 'Create First Group'}</span>
              </button>
              <button
                type="button"
                onClick={() => setTemplatesModalOpen(true)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LayoutTemplate className="w-3.5 h-3.5" />
                <span>{isId ? 'Isi dari Template' : 'Use Template'}</span>
              </button>
            </div>
          </div>
        ) : filteredGroups.length === 0 ? (
          <div className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] p-6 text-center space-y-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isId
                ? 'Tidak ada grup yang cocok dengan filter atau kata kunci pencarian.'
                : 'No groups match the current filter or search query.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setDeptFilter('all');
                setSearchQuery('');
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              {isId ? 'Reset Filter' : 'Reset Filters'}
            </button>
          </div>
        ) : viewMode === 'list' ? (
          /* Compact High-Density List View */
          <div
            data-testid="groups-list-view"
            className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] overflow-x-auto"
          >
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#232732] bg-slate-50/70 dark:bg-[#161A23] text-slate-500 dark:text-slate-400 font-medium">
                  <th className="py-2.5 pl-4 pr-3">{isId ? 'Nama Grup & Departemen' : 'Group & Department'}</th>
                  <th className="py-2.5 px-3">{isId ? 'Status' : 'Status'}</th>
                  <th className="py-2.5 px-3 text-right">{isId ? 'Anggota' : 'Members'}</th>
                  <th className="py-2.5 px-3 text-right hidden sm:table-cell">{isId ? 'Dokumen' : 'Docs'}</th>
                  <th className="py-2.5 pl-3 pr-4 text-right no-print">{isId ? 'Aksi' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D]">
                {filteredGroups.map((grp) => {
                  const isArchived = (grp.status || 'active') === 'archived';
                  const linkedDocs = linkedDocsByGroupId.get(grp.id) || [];
                  const atCapacity = Boolean(grp.maxMembers && grp.members.length >= grp.maxMembers);
                  return (
                    <tr
                      key={grp.id}
                      data-testid={`group-row-${grp.id}`}
                      className={`hover:bg-slate-50/80 dark:hover:bg-[#181C25] transition-colors ${
                        isArchived ? 'opacity-75' : ''
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-3 min-w-[200px]">
                        <button
                          type="button"
                          onClick={() => openManageDrawer(grp.id, 'members')}
                          className="text-left group cursor-pointer block max-w-md"
                        >
                          <div className="font-semibold text-sm text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate">
                            {grp.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                            <span>{grp.department || (isId ? 'Umum' : 'General')}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">Default: {grp.defaultRole}</span>
                          </div>
                        </button>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={
                            isArchived
                              ? 'text-amber-600 dark:text-amber-400 font-medium'
                              : 'text-emerald-600 dark:text-emerald-400 font-medium'
                          }
                        >
                          {isArchived ? (isId ? 'Diarsipkan' : 'Archived') : isId ? 'Aktif' : 'Active'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className={atCapacity ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-700 dark:text-slate-200'}>
                          {grp.maxMembers ? `${grp.members.length}/${grp.maxMembers}` : grp.members.length}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 hidden sm:table-cell whitespace-nowrap">
                        {linkedDocs.length}
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap no-print">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            data-testid={`manage-group-btn-${grp.id}`}
                            onClick={() => openManageDrawer(grp.id, 'members')}
                            className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            {isId ? 'Kelola' : 'Manage'}
                          </button>
                          <button
                            type="button"
                            data-testid={`export-single-vzgroup-${grp.id}`}
                            disabled={busyExportKey === `vz-${grp.id}`}
                            onClick={() => void handleExportSingleGroupVz(grp)}
                            title={isId ? 'Unduh .vzgroup satuan' : 'Export single .vzgroup'}
                            className="p-1.5 rounded-md text-slate-400 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                          >
                            <FileArchive className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openManageDrawer(grp.id, 'settings')}
                            title={isId ? 'Pengaturan grup' : 'Group settings'}
                            className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                          >
                            <Settings2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleArchiveGroup(grp)}
                            title={isArchived ? (isId ? 'Aktifkan kembali' : 'Restore') : isId ? 'Arsipkan' : 'Archive'}
                            className="p-1.5 rounded-md text-slate-400 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteGroup(grp)}
                            aria-label={`Delete group ${grp.name}`}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* Compact Cards View (Single-Elevation, Clean Metadata, Focused Drawer Trigger) */
          <div data-testid="groups-cards-view" className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredGroups.map((grp) => {
              const isArchived = (grp.status || 'active') === 'archived';
              const linkedDocs = linkedDocsByGroupId.get(grp.id) || [];
              const quotaRatio = grp.maxMembers
                ? Math.min(100, Math.round((grp.members.length / grp.maxMembers) * 100))
                : null;
              const atCapacity = Boolean(grp.maxMembers && grp.members.length >= grp.maxMembers);
              const memberPreview = grp.members.slice(0, 3).map((m) => m.name || m.email);
              const extraMembers = Math.max(0, grp.members.length - memberPreview.length);

              return (
                <div
                  key={grp.id}
                  data-testid={`group-card-${grp.id}`}
                  className={`p-4 sm:p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex flex-col justify-between gap-3.5 transition-colors hover:border-slate-300 dark:hover:border-[#323847] ${
                    isArchived ? 'opacity-80' : ''
                  }`}
                >
                  <div className="space-y-2.5">
                    {/* Top Metadata & Quick Actions */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          <span>{grp.department || (isId ? 'Umum' : 'General')}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              isArchived
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }
                          >
                            {isArchived ? (isId ? 'Diarsipkan' : 'Archived') : isId ? 'Aktif' : 'Active'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={`tabular-nums ${atCapacity ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''}`}>
                            {grp.maxMembers
                              ? `${grp.members.length}/${grp.maxMembers} ${isId ? 'anggota' : 'members'}`
                              : `${grp.members.length} ${isId ? 'anggota' : 'members'}`}
                          </span>
                        </div>
                        <h4 className="font-display font-semibold text-base text-slate-900 dark:text-white mt-0.5 truncate">
                          {grp.name}
                        </h4>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0 no-print">
                        <button
                          type="button"
                          onClick={() => openManageDrawer(grp.id, 'settings')}
                          title={isId ? 'Ubah info, departemen & kuota grup' : 'Edit group settings'}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleArchiveGroup(grp)}
                          title={isArchived ? (isId ? 'Aktifkan kembali' : 'Restore active') : isId ? 'Arsipkan grup' : 'Archive group'}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateGroup(grp)}
                          title={isId ? 'Duplikat grup' : 'Duplicate group'}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteGroup(grp)}
                          aria-label={`Delete group ${grp.name}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {grp.description && (
                      <div className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        <MarkdownRenderer markdown={grp.description} compact />
                      </div>
                    )}

                    {/* Optional Capacity Bar */}
                    {quotaRatio !== null && (
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-[#1C202B] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            atCapacity
                              ? 'bg-rose-500'
                              : quotaRatio >= 80
                              ? 'bg-amber-500'
                              : 'bg-blue-600'
                          }`}
                          style={{ width: `${quotaRatio}%` }}
                        />
                      </div>
                    )}

                    {/* Compact Members & Linked Docs Summary */}
                    <div className="pt-2 border-t border-slate-100 dark:border-[#1E232D] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="text-slate-600 dark:text-slate-300 truncate min-w-0 flex-1">
                        {memberPreview.length > 0 ? (
                          <span>
                            {memberPreview.join(', ')}
                            {extraMembers > 0 && (
                              <span className="font-mono text-slate-400"> +{extraMembers}</span>
                            )}
                          </span>
                        ) : (
                          <span className="text-slate-400">
                            {isId ? 'Belum ada anggota SSO' : 'No SSO members yet'}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openManageDrawer(grp.id, 'docs')}
                        className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 shrink-0 cursor-pointer"
                      >
                        {linkedDocs.length} {isId ? 'dokumen' : 'docs'}
                      </button>
                    </div>
                  </div>

                  {/* Card Footer: Primary Manage Drawer Trigger + Single-Group Export */}
                  <div className="pt-2.5 border-t border-slate-100 dark:border-[#1E232D] flex flex-wrap items-center justify-between gap-2 no-print">
                    <button
                      type="button"
                      data-testid={`manage-group-btn-${grp.id}`}
                      onClick={() => openManageDrawer(grp.id, 'members')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>{isId ? 'Kelola Anggota & Akses' : 'Manage Members & ACL'}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid={`export-single-vzgroup-${grp.id}`}
                        disabled={busyExportKey === `vz-${grp.id}`}
                        onClick={() => void handleExportSingleGroupVz(grp)}
                        className="px-2 py-1 rounded-md border border-sky-200 dark:border-sky-500/35 bg-sky-50/70 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 font-mono text-[11px] font-medium inline-flex items-center gap-1 hover:bg-sky-100 dark:hover:bg-sky-500/20 cursor-pointer"
                      >
                        <FileArchive className="w-3 h-3" />
                        <span>.vzgroup</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportSingleGroupCsv(grp)}
                        className="px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 font-mono text-[11px] hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                      >
                        .csv
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportSingleGroupOds(grp)}
                        className="px-2 py-1 rounded-md border border-emerald-200 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-300 font-mono text-[11px] hover:bg-emerald-50 dark:hover:bg-emerald-500/15 cursor-pointer"
                      >
                        .ods
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Focused Slide-Over Management Drawer for Selected Group */}
      {activeGroup && (
        <div
          data-testid="group-manage-drawer-backdrop"
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[1px] no-print"
          onClick={() => setActiveGroupId(null)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={activeGroup.name}
            data-testid="group-manage-drawer"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl h-full bg-white dark:bg-[#13161C] border-l border-slate-200 dark:border-[#232732] shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#232732] space-y-3 shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    <span className="truncate max-w-[180px]">{doc.title}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeGroup.department || (isId ? 'Umum' : 'General')}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        (activeGroup.status || 'active') === 'archived'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }
                    >
                      {(activeGroup.status || 'active') === 'archived'
                        ? isId
                          ? 'Diarsipkan'
                          : 'Archived'
                        : isId
                        ? 'Aktif'
                        : 'Active'}
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white truncate mt-0.5">
                    {activeGroup.name}
                  </h3>
                </div>
                <button
                  type="button"
                  data-testid="group-manage-drawer-close"
                  onClick={() => setActiveGroupId(null)}
                  aria-label={isId ? 'Tutup panel kelola grup' : 'Close group drawer'}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Drawer Segmented Tabs */}
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]">
                <button
                  type="button"
                  data-testid="group-drawer-tab-members"
                  onClick={() => setDrawerTab('members')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    drawerTab === 'members'
                      ? 'bg-white dark:bg-[#1C202B] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {isId ? 'Anggota' : 'Members'}{' '}
                  <span className="font-mono tabular-nums">({activeGroup.members.length})</span>
                </button>
                <button
                  type="button"
                  data-testid="group-drawer-tab-docs"
                  onClick={() => setDrawerTab('docs')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    drawerTab === 'docs'
                      ? 'bg-white dark:bg-[#1C202B] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {isId ? 'Dokumen' : 'Docs'}{' '}
                  <span className="font-mono tabular-nums">({activeGroupLinkedDocs.length})</span>
                </button>
                <button
                  type="button"
                  data-testid="group-drawer-tab-settings"
                  onClick={() => setDrawerTab('settings')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    drawerTab === 'settings'
                      ? 'bg-white dark:bg-[#1C202B] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {isId ? 'Info & Ekspor' : 'Settings & Export'}
                </button>
              </div>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {error && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              {drawerTab === 'members' && (
                <div className="space-y-4">
                  {/* Quota Status if Configured */}
                  {activeGroupQuotaRatio !== null && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500 dark:text-slate-400">
                          {isId ? 'Kuota Anggota Grup' : 'Group Member Capacity'}
                        </span>
                        <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                          {activeGroup.members.length}/{activeGroup.maxMembers}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-[#1C202B] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            activeGroupAtCapacity
                              ? 'bg-rose-500'
                              : activeGroupQuotaRatio >= 80
                              ? 'bg-amber-500'
                              : 'bg-blue-600'
                          }`}
                          style={{ width: `${activeGroupQuotaRatio}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Add Single Member Row */}
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-[1.2fr_0.8fr_auto] gap-2">
                      <input
                        type="email"
                        data-testid="drawer-add-member-email"
                        disabled={activeGroupAtCapacity}
                        value={memberEmailByGroup[activeGroup.id] || ''}
                        onChange={(e) =>
                          setMemberEmailByGroup((prev) => ({
                            ...prev,
                            [activeGroup.id]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addMember(activeGroup.id);
                          }
                        }}
                        placeholder={
                          activeGroupAtCapacity
                            ? isId
                              ? 'Kuota penuh'
                              : 'Capacity full'
                            : 'email.sso@domain.com'
                        }
                        className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-mono disabled:opacity-50"
                      />
                      <input
                        type="text"
                        disabled={activeGroupAtCapacity}
                        value={memberTitleByGroup[activeGroup.id] || ''}
                        onChange={(e) =>
                          setMemberTitleByGroup((prev) => ({
                            ...prev,
                            [activeGroup.id]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addMember(activeGroup.id);
                          }
                        }}
                        placeholder={isId ? 'Peran (mis. Ketua)' : 'Title (e.g. Lead)'}
                        className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs disabled:opacity-50"
                      />
                      <button
                        type="button"
                        data-testid="drawer-add-member-btn"
                        disabled={activeGroupAtCapacity}
                        onClick={() => addMember(activeGroup.id)}
                        className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{isId ? 'Tambah' : 'Add'}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setBulkOpenGroupId(
                          bulkOpenGroupId === activeGroup.id ? null : activeGroup.id
                        )
                      }
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isId ? 'Impor Massal Email' : 'Bulk Import Emails'}</span>
                    </button>

                    {bulkOpenGroupId === activeGroup.id && (
                      <div className="p-3 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-2">
                        <div className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                          {isId
                            ? 'Impor Massal Anggota (pisahkan baris baru, koma, atau format: email,Nama,Peran Khusus)'
                            : 'Bulk Import Members (newline, comma, or: email,Name,Custom Title)'}
                        </div>
                        <textarea
                          rows={3}
                          value={bulkTextByGroup[activeGroup.id] || ''}
                          onChange={(e) =>
                            setBulkTextByGroup((prev) => ({
                              ...prev,
                              [activeGroup.id]: e.target.value,
                            }))
                          }
                          placeholder={'ani@vz.gay,Ani Sari,Ketua Tim\nbudi@vz.gay,Budi,Reviewer'}
                          className="w-full px-2.5 py-2 rounded-md bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setBulkOpenGroupId(null)}
                            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#232732] text-xs cursor-pointer"
                          >
                            {isId ? 'Batal' : 'Cancel'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBulkImportMembers(activeGroup.id)}
                            className="px-3 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
                          >
                            {isId ? 'Impor Anggota' : 'Import Members'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Members List */}
                  {activeGroup.members.length === 0 ? (
                    <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-[#232732] text-center text-xs text-slate-500 dark:text-slate-400">
                      {isId
                        ? 'Belum ada anggota pada grup ini. Tambahkan email login SSO di atas.'
                        : 'No members in this group yet. Add an SSO login email above.'}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-[#1E232D] border-t border-slate-100 dark:border-[#1E232D]">
                      {activeGroup.members.map((m) => (
                        <div
                          key={m.email}
                          className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-slate-900 dark:text-white truncate">
                                {m.name}
                              </span>
                              {m.customTitle && (
                                <span className="text-[11px] text-blue-600 dark:text-blue-400 truncate">
                                  · {m.customTitle}
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 truncate">
                              {m.email}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <input
                              type="text"
                              aria-label={`Custom title for ${m.email}`}
                              value={m.customTitle || ''}
                              onChange={(e) =>
                                onChangeGroups({
                                  groups: data.groups.map((g) =>
                                    g.id === activeGroup.id
                                      ? {
                                          ...g,
                                          members: g.members.map((mem) =>
                                            mem.email === m.email
                                              ? { ...mem, customTitle: e.target.value }
                                              : mem
                                          ),
                                        }
                                      : g
                                  ),
                                })
                              }
                              placeholder={isId ? 'Peran khusus' : 'Custom role'}
                              className="w-24 px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-[11px]"
                            />
                            <select
                              aria-label={`Role for ${m.email}`}
                              value={m.role}
                              onChange={(e) =>
                                onChangeGroups({
                                  groups: data.groups.map((g) =>
                                    g.id === activeGroup.id
                                      ? {
                                          ...g,
                                          members: g.members.map((mem) =>
                                            mem.email === m.email
                                              ? { ...mem, role: e.target.value as ShareRole }
                                              : mem
                                          ),
                                        }
                                      : g
                                  ),
                                })
                              }
                              className="px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-[11px]"
                            >
                              <option value="viewer">Viewer</option>
                              <option value="commenter">Commenter</option>
                              <option value="editor">Editor</option>
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                onChangeGroups({
                                  groups: data.groups.map((g) =>
                                    g.id === activeGroup.id
                                      ? {
                                          ...g,
                                          members: g.members.filter((mem) => mem.email !== m.email),
                                        }
                                      : g
                                  ),
                                })
                              }
                              aria-label={`Remove ${m.email}`}
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {drawerTab === 'docs' && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isId
                      ? 'Dokumen di ruang kerja yang dibagikan ke grup ini melalui menu Bagikan.'
                      : 'Workspace documents shared with this group via any document Share menu.'}
                  </p>
                  {activeGroupLinkedDocs.length === 0 ? (
                    <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-[#232732] text-center text-xs text-slate-500 dark:text-slate-400">
                      {isId
                        ? 'Belum ada dokumen yang terhubung. Pilih grup ini di menu Bagikan pada dokumen mana pun.'
                        : 'No documents linked yet. Select this group inside any document Share modal.'}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-[#1E232D] border border-slate-200 dark:border-[#232732] rounded-xl overflow-hidden">
                      {activeGroupLinkedDocs.map((ld) => (
                        <button
                          key={ld.id}
                          type="button"
                          onClick={() => {
                            setActiveGroupId(null);
                            onOpenDocument?.(ld);
                          }}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-[#1C202B] text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-slate-900 dark:text-white truncate">
                                {ld.title}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {ld.folder || (isId ? 'Umum' : 'General')}
                              </div>
                            </div>
                          </div>
                          <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {drawerTab === 'settings' && (
                <div className="space-y-4 text-xs">
                  <div className="space-y-1.5">
                    <label className="font-medium text-slate-700 dark:text-slate-300">
                      {isId ? 'Nama Grup' : 'Group Name'}
                    </label>
                    <input
                      type="text"
                      value={activeGroup.name}
                      onChange={(e) =>
                        onChangeGroups({
                          groups: data.groups.map((g) =>
                            g.id === activeGroup.id
                              ? {
                                  ...g,
                                  name: e.target.value,
                                  handle:
                                    e.target.value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') ||
                                    g.handle,
                                }
                              : g
                          ),
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isId ? 'Departemen' : 'Department'}
                      </label>
                      <input
                        type="text"
                        value={activeGroup.department || ''}
                        onChange={(e) =>
                          onChangeGroups({
                            groups: data.groups.map((g) =>
                              g.id === activeGroup.id ? { ...g, department: e.target.value } : g
                            ),
                          })
                        }
                        placeholder={isId ? 'Departemen' : 'Department'}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isId ? 'Peran Bawaan' : 'Default ACL Role'}
                      </label>
                      <select
                        aria-label="Default ACL role"
                        value={activeGroup.defaultRole}
                        onChange={(e) =>
                          onChangeGroups({
                            groups: data.groups.map((g) =>
                              g.id === activeGroup.id
                                ? { ...g, defaultRole: e.target.value as ShareRole }
                                : g
                            ),
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                      >
                        <option value="viewer">Viewer</option>
                        <option value="commenter">Commenter</option>
                        <option value="editor">Editor</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isId ? 'Batas Anggota' : 'Max Members'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={activeGroup.maxMembers ?? ''}
                        onChange={(e) => {
                          const val = e.target.value.trim();
                          const num = val ? Number(val) : null;
                          onChangeGroups({
                            groups: data.groups.map((g) =>
                              g.id === activeGroup.id
                                ? { ...g, maxMembers: num && num > 0 ? Math.floor(num) : null }
                                : g
                            ),
                          });
                        }}
                        placeholder={isId ? 'Kosong = bebas' : 'Empty = unlimited'}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  <UniversalRichTextField
                    lang={lang}
                    label={isId ? 'Deskripsi Grup' : 'Group Description'}
                    rows={2}
                    value={activeGroup.description}
                    onChange={(nextVal) =>
                      onChangeGroups({
                        groups: data.groups.map((g) =>
                          g.id === activeGroup.id ? { ...g, description: nextVal } : g
                        ),
                      })
                    }
                    showFormatBar="collapsible"
                    placeholder={isId ? 'Deskripsi singkat grup...' : 'Short group description...'}
                    textareaClassName="text-xs px-2.5 py-1.5 bg-[#FAFAFA] dark:bg-[#0B0D11]"
                  />

                  <UniversalRichTextField
                    lang={lang}
                    label={isId ? 'Catatan & Aturan Grup' : 'Group Rules & Notes'}
                    rows={2}
                    value={activeGroup.rules || ''}
                    onChange={(nextVal) =>
                      onChangeGroups({
                        groups: data.groups.map((g) =>
                          g.id === activeGroup.id ? { ...g, rules: nextVal } : g
                        ),
                      })
                    }
                    showFormatBar="collapsible"
                    placeholder={isId ? 'Catatan & aturan akses grup...' : 'Group access rules & notes...'}
                    textareaClassName="text-xs px-2.5 py-1.5 bg-[#FAFAFA] dark:bg-[#0B0D11]"
                  />

                  {/* Export Single Group */}
                  <div className="pt-3 border-t border-slate-200 dark:border-[#232732] space-y-2">
                    <div className="font-medium text-slate-700 dark:text-slate-300">
                      {isId ? 'Ekspor Grup Ini Saja' : 'Export This Group Only'}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busyExportKey === `vz-${activeGroup.id}`}
                        onClick={() => void handleExportSingleGroupVz(activeGroup)}
                        className="px-3 py-1.5 rounded-lg border border-sky-200 dark:border-sky-500/35 bg-sky-50/70 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 font-mono text-xs font-medium inline-flex items-center gap-1.5 hover:bg-sky-100 dark:hover:bg-sky-500/20 cursor-pointer"
                      >
                        <FileArchive className="w-3.5 h-3.5" />
                        <span>.vzgroup</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportSingleGroupCsv(activeGroup)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 font-mono text-xs hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                      >
                        .csv
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportSingleGroupOds(activeGroup)}
                        className="px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-300 font-mono text-xs hover:bg-emerald-50 dark:hover:bg-emerald-500/15 cursor-pointer"
                      >
                        .ods
                      </button>
                    </div>
                  </div>

                  {/* Lifecycle Actions */}
                  <div className="pt-3 border-t border-slate-200 dark:border-[#232732] flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleArchiveGroup(activeGroup)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>
                        {(activeGroup.status || 'active') === 'archived'
                          ? isId
                            ? 'Aktifkan Kembali'
                            : 'Restore Active'
                          : isId
                          ? 'Arsipkan Grup'
                          : 'Archive Group'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicateGroup(activeGroup)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{isId ? 'Duplikat Grup' : 'Duplicate Group'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteGroup(activeGroup)}
                      className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 inline-flex items-center gap-1.5 cursor-pointer ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{isId ? 'Hapus Grup' : 'Delete Group'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="groups"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={(tpl) => {
          if (tpl.payload.groupsData) onChangeGroups(tpl.payload.groupsData);
        }}
      />
    </div>
  );
}

// ============================================================================
// 3. VZ CONTACTS (contacts.vz.gay) — 2 Modes: Compact VZ & Full Standard vCard (.vcf)
// ============================================================================
const EMPTY_CONTACT_DRAFT: Omit<ContactEntry, 'id'> = {
  name: '',
  ssoEmail: '',
  imyMail: '',
  org: 'Galbay Ecosystem',
  role: 'Collaborator',
  groupTag: 'SSO Verified',
  nickname: '',
  phone: '',
  workPhone: '',
  personalEmail: '',
  department: '',
  birthday: '',
  gender: '',
  addressStreet: '',
  addressCity: '',
  addressRegion: '',
  addressPostalCode: '',
  addressCountry: '',
  website: '',
  notes: '',
};

function formatGenderLabel(g: ContactGender | undefined, lang: Language): string {
  const isId = lang === 'id';
  if (g === 'male') return isId ? 'Laki-laki' : 'Male';
  if (g === 'female') return isId ? 'Perempuan' : 'Female';
  if (g === 'non_binary') return 'Non-binary';
  if (g === 'other') return isId ? 'Lainnya' : 'Other';
  if (g === 'prefer_not_to_say') return isId ? 'Tidak disebutkan' : 'Prefer not to say';
  return '—';
}

export function ContactsEditor({
  doc,
  lang,
  blockedEmailSet,
  onChangeContacts,
  onBlockUser,
  onOpenPrintPreview,
  onNotify,
}: {
  doc: DeskDocument;
  lang: Language;
  blockedEmailSet?: Set<string>;
  onChangeContacts: (data: ContactsData) => void;
  onBlockUser?: (target: { email: string; name?: string }) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
  onNotify?: (msg: string) => void;
}) {
  const isId = lang === 'id';
  const data: ContactsData = doc.contactsData ?? { viewMode: 'compact_vz', contacts: [] };
  const viewMode: ContactsViewMode = data.viewMode || 'compact_vz';

  const [draft, setDraft] = useState<Omit<ContactEntry, 'id'>>({ ...EMPTY_CONTACT_DRAFT });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);

  const contactNameInputRef = useRef<HTMLInputElement | null>(null);
  const vcfImportInputRef = useRef<HTMLInputElement | null>(null);

  const bookSummary = useMemo(
    () => summarizeContactBook({ contactsData: data }, 3),
    [data]
  );

  const switchViewMode = (nextMode: ContactsViewMode) => {
    onChangeContacts({
      ...data,
      viewMode: nextMode,
    });
  };

  const handleExportSingleVcf = (c: ContactEntry) => {
    downloadTextFile(
      slugifyFilename(c.name || c.ssoEmail || 'contact', 'vcf'),
      exportContactsToVcf([c]),
      'text/vcard;charset=utf-8'
    );
    onNotify?.(
      isId
        ? `Kartu kontak "${c.name}" diunduh sebagai berkas .vcf.`
        : `Downloaded "${c.name}" as a single .vcf file.`
    );
  };

  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return data.contacts;
    return data.contacts.filter((c) =>
      [
        c.name,
        c.nickname,
        c.ssoEmail,
        c.imyMail,
        c.personalEmail,
        c.phone,
        c.workPhone,
        c.org,
        c.department,
        c.role,
        c.addressCity,
        c.addressStreet,
        c.notes,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [data.contacts, searchQuery]);

  const handleSubmitContact = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!draft.name.trim()) {
      setError(isId ? 'Nama lengkap wajib diisi.' : 'Full name is required.');
      return;
    }
    if (viewMode === 'compact_vz') {
      if (!isValidEmailFormat(draft.ssoEmail)) {
        setError(
          isId
            ? 'Pada mode Ringkas VZ, email login SSO Auth0 yang valid wajib diisi.'
            : 'In Compact VZ mode, a valid Auth0 SSO email is required.'
        );
        return;
      }
    } else {
      const hasAnyIdentifier =
        isValidEmailFormat(draft.ssoEmail) ||
        Boolean(draft.phone?.trim()) ||
        Boolean(draft.personalEmail?.trim());
      if (!hasAnyIdentifier) {
        setError(
          isId
            ? 'Isi minimal satu Email SSO, Email Pribadi, atau Nomor Telepon.'
            : 'Provide at least an SSO Email, Personal Email, or Phone number.'
        );
        return;
      }
    }

    const sanitizedEntry: ContactEntry = {
      id: editingId || `ct-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      name: draft.name.trim(),
      ssoEmail: draft.ssoEmail.trim() ? normalizeSsoEmail(draft.ssoEmail) : '',
      imyMail: draft.imyMail?.trim() || undefined,
      personalEmail: draft.personalEmail?.trim() || undefined,
      org: draft.org.trim() || 'VZ Ecosystem',
      department: draft.department?.trim() || undefined,
      role: draft.role.trim() || 'Collaborator',
      groupTag: draft.groupTag.trim() || (viewMode === 'compact_vz' ? 'SSO Verified' : 'vCard'),
      nickname: draft.nickname?.trim() || undefined,
      phone: draft.phone?.trim() || undefined,
      workPhone: draft.workPhone?.trim() || undefined,
      birthday: draft.birthday?.trim() || undefined,
      gender: draft.gender || undefined,
      addressStreet: draft.addressStreet?.trim() || undefined,
      addressCity: draft.addressCity?.trim() || undefined,
      addressRegion: draft.addressRegion?.trim() || undefined,
      addressPostalCode: draft.addressPostalCode?.trim() || undefined,
      addressCountry: draft.addressCountry?.trim() || undefined,
      website: draft.website?.trim() || undefined,
      notes: draft.notes?.trim() || undefined,
    };

    if (editingId) {
      onChangeContacts({
        ...data,
        contacts: data.contacts.map((c) => (c.id === editingId ? sanitizedEntry : c)),
      });
      setEditingId(null);
      onNotify?.(isId ? `Kontak "${sanitizedEntry.name}" diperbarui.` : `Updated "${sanitizedEntry.name}".`);
    } else {
      onChangeContacts({
        ...data,
        contacts: [sanitizedEntry, ...data.contacts],
      });
      onNotify?.(
        isId
          ? `Kontak "${sanitizedEntry.name}" ditambahkan ke buku alamat.`
          : `Added "${sanitizedEntry.name}" to this address book.`
      );
    }
    setDraft({ ...EMPTY_CONTACT_DRAFT });
  };

  const startEditContact = (c: ContactEntry) => {
    setEditingId(c.id);
    setDraft({
      ...EMPTY_CONTACT_DRAFT,
      ...c,
    });
    if (
      viewMode === 'compact_vz' &&
      (c.phone || c.addressStreet || c.birthday || c.gender || c.notes)
    ) {
      switchViewMode('full_vcard');
    }
  };

  const handleImportVcf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const imported = parseVcfContacts(text).map((c, idx) => ({
      ...c,
      id: `ct-imp-${Date.now().toString(36)}-${idx}`,
    }));
    if (imported.length > 0) {
      const hasFullFields = imported.some(
        (c) => c.phone || c.addressStreet || c.birthday || c.gender || c.notes
      );
      onChangeContacts({
        viewMode: hasFullFields ? 'full_vcard' : viewMode,
        contacts: [...imported, ...data.contacts],
      });
      onNotify?.(
        isId
          ? `${imported.length} kontak vCard (.vcf) berhasil diimpor dan dienkripsi.`
          : `Imported ${imported.length} vCard (.vcf) contacts with AES-256-GCM encryption.`
      );
    }
    e.target.value = '';
  };

  const handleExportContactsOds = () => {
    const rows2d: string[][] = [
      [
        'Name',
        'Nickname',
        'Role',
        'Organization',
        'Department',
        'SSO Email',
        'VZ Mail (@imy.li)',
        'Personal Email',
        'Mobile Phone',
        'Work Phone',
        'Birthday',
        'Gender',
        'Address',
        'Website',
        'Notes',
      ],
      ...data.contacts.map((c) => [
        c.name,
        c.nickname || '',
        c.role,
        c.org,
        c.department || '',
        c.ssoEmail,
        c.imyMail || '',
        c.personalEmail || '',
        c.phone || '',
        c.workPhone || '',
        c.birthday || '',
        c.gender || '',
        [c.addressStreet, c.addressCity, c.addressRegion, c.addressPostalCode, c.addressCountry]
          .filter(Boolean)
          .join(', '),
        c.website || '',
        c.notes || '',
      ]),
    ];
    downloadTextFile(
      slugifyFilename(`${doc.title}-contacts`, 'ods'),
      sheetToOdsXml(doc.title, rows2d),
      'application/vnd.oasis.opendocument.spreadsheet;charset=utf-8'
    );
  };

  const handleExportContactsCsv = () => {
    const header =
      'Name,Nickname,Role,Organization,Department,SSO_Email,VZ_Mail,Personal_Email,Phone,Work_Phone,Birthday,Gender,Street,City,Region,PostalCode,Country,Website,Notes';
    const rows = data.contacts
      .map((c) =>
        [
          c.name,
          c.nickname || '',
          c.role,
          c.org,
          c.department || '',
          c.ssoEmail,
          c.imyMail || '',
          c.personalEmail || '',
          c.phone || '',
          c.workPhone || '',
          c.birthday || '',
          c.gender || '',
          c.addressStreet || '',
          c.addressCity || '',
          c.addressRegion || '',
          c.addressPostalCode || '',
          c.addressCountry || '',
          c.website || '',
          c.notes || '',
        ]
          .map((cell) => `"${sanitizeCsvCell(cell).replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');
    downloadTextFile(
      slugifyFilename(`${doc.title}-contacts`, 'csv'),
      `${header}\n${rows}`,
      'text/csv;charset=utf-8'
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      {/* Address Book Header Card (File Title + Metrics + Mode Switch) */}
      <div
        data-testid="contacts-book-header"
        className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
            <span className="text-blue-600 dark:text-blue-400 font-semibold">contacts.vz.gay</span>
            <span aria-hidden="true">·</span>
            <span>{isId ? 'Buku Alamat (.vzcontact)' : 'Address Book (.vzcontact)'}</span>
            <span aria-hidden="true">·</span>
            <span>vCard 3.0 / 4.0 (.vcf)</span>
            <span aria-hidden="true">·</span>
            <span
              data-testid="comm-editor-encryption-badge"
              className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"
            >
              <Lock className="w-3 h-3" />
              AES-256-GCM
            </span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white truncate">
            {doc.title}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isId
              ? '1 berkas Buku Alamat menampung banyak kontak & entri vCard (.vcf) terenkripsi AES-256-GCM.'
              : '1 Address Book file holds multiple AES-256-GCM encrypted contacts & vCard (.vcf) entries.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-4 shrink-0 pt-2 xl:pt-0 border-t xl:border-t-0 border-slate-100 dark:border-[#1E232D]">
          {/* Clean Tabular Address Book Metrics (Zero-Pill) */}
          <div className="flex items-center divide-x divide-slate-200 dark:divide-[#232732] shrink-0">
            <div className="pr-4">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {isId ? 'Total Kontak' : 'Contacts'}
              </div>
              <div className="font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">
                {bookSummary.contactCount}
              </div>
            </div>
            <div className="px-4">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {isId ? 'Email SSO' : 'SSO Emails'}
              </div>
              <div className="font-mono tabular-nums text-base font-bold text-blue-600 dark:text-blue-400">
                {bookSummary.ssoEmailCount}
              </div>
            </div>
            <div className="pl-4">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {isId ? 'Telepon' : 'Phones'}
              </div>
              <div className="font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">
                {bookSummary.phoneCount}
              </div>
            </div>
          </div>

          {/* Mode Segmented Toggle: Compact VZ vs Full vCard */}
          <div
            data-testid="contacts-mode-toggle"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] self-start sm:self-center no-print"
          >
            <button
              type="button"
              data-testid="contacts-mode-compact"
              onClick={() => switchViewMode('compact_vz')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'compact_vz'
                  ? 'bg-white dark:bg-[#1C202B] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isId ? 'Ringkas Ekosistem VZ' : 'Compact VZ'}
            </button>
            <button
              type="button"
              data-testid="contacts-mode-full-vcard"
              onClick={() => switchViewMode('full_vcard')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'full_vcard'
                  ? 'bg-white dark:bg-[#1C202B] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isId ? 'Lengkap Standar vCard (.vcf)' : 'Full Standard vCard (.vcf)'}
            </button>
          </div>
        </div>
      </div>

      {/* Grouped Tabbed Ribbon (VZ Contacts) */}
      <div className="-mx-4 sm:-mx-6">
        <EditorRibbon
          lang={lang}
          testIdPrefix="contacts-ribbon"
          defaultTabId="home"
          rightSlot={
            <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400 tabular-nums">
              contacts.vz.gay · {data.contacts.length} {isId ? 'kontak' : 'contacts'}
            </span>
          }
          tabs={[
            {
              id: 'home',
              labelId: 'Beranda & Mode',
              labelEn: 'Home & Modes',
              content: (
                <>
                  <button
                    type="button"
                    onClick={() => setTemplatesModalOpen(true)}
                    className="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <LayoutTemplate className="w-3.5 h-3.5" />
                    <span>{isId ? 'Template' : 'Templates'}</span>
                  </button>
                  <label className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-[#1C202B] whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isId ? 'Impor .vcf' : 'Import .vcf'}</span>
                    <input
                      ref={vcfImportInputRef}
                      type="file"
                      accept=".vcf,text/vcard"
                      onChange={handleImportVcf}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={data.contacts.length === 0}
                    onClick={() =>
                      downloadTextFile(
                        slugifyFilename(doc.title, 'vcf'),
                        exportContactsToVcf(data.contacts),
                        'text/vcard;charset=utf-8'
                      )
                    }
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-[#1C202B] whitespace-nowrap disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isId ? 'Ekspor .vcf' : 'Export .vcf'}</span>
                  </button>
                </>
              ),
            },
            {
              id: 'export',
              labelId: 'Ekspor & Cetak',
              labelEn: 'Export & Print',
              content: (
                <>
                  <button
                    type="button"
                    disabled={data.contacts.length === 0}
                    onClick={handleExportContactsCsv}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-mono cursor-pointer hover:bg-slate-100 dark:hover:bg-[#1C202B] disabled:opacity-50"
                  >
                    .csv
                  </button>
                  <button
                    type="button"
                    disabled={data.contacts.length === 0}
                    onClick={handleExportContactsOds}
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-mono cursor-pointer disabled:opacity-50"
                  >
                    .ods
                  </button>
                  <PrintExportButtons
                    doc={doc}
                    lang={lang}
                    onOpenPrintPreview={onOpenPrintPreview}
                    compact
                  />
                </>
              ),
            },
          ]}
        />
      </div>

      {/* Persistent Search Bar (shown when contacts exist) */}
      {data.contacts.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 no-print">
          <div className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            {isId
              ? `Menampilkan ${filteredContacts.length} dari ${data.contacts.length} kontak`
              : `Showing ${filteredContacts.length} of ${data.contacts.length} contacts`}
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isId ? 'Cari nama, email, telepon, kota...' : 'Search name, email, phone, city...'}
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs"
            />
          </div>
        </div>
      )}

      {/* Add / Edit Contact Form (Spacious layout — zero clipped placeholders!) */}
      <form
        onSubmit={handleSubmitContact}
        data-testid="contacts-editor-form"
        className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4 no-print"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>
              {editingId
                ? isId
                  ? 'Sunting Detail Kontak'
                  : 'Edit Contact Details'
                : viewMode === 'compact_vz'
                ? isId
                  ? 'Tambah Kontak Ringkas Ekosistem VZ'
                  : 'Add Compact VZ Contact'
                : isId
                ? 'Tambah Kontak Lengkap Standar vCard (.vcf)'
                : 'Add Full Standard vCard (.vcf) Contact'}
            </span>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setDraft({ ...EMPTY_CONTACT_DRAFT });
              }}
              className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>{isId ? 'Batal Edit' : 'Cancel Edit'}</span>
            </button>
          )}
        </div>

        {viewMode === 'compact_vz' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input
              ref={contactNameInputRef}
              type="text"
              value={draft.name}
              onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
              placeholder={isId ? 'Nama lengkap' : 'Full name'}
              className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
            />
            <input
              type="email"
              value={draft.ssoEmail}
              onChange={(e) => setDraft((p) => ({ ...p, ssoEmail: e.target.value }))}
              placeholder="Email SSO (accounts.vz.gay)"
              className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-mono"
            />
            <input
              type="email"
              value={draft.imyMail || ''}
              onChange={(e) => setDraft((p) => ({ ...p, imyMail: e.target.value }))}
              placeholder="Opsional: nama@imy.li"
              className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-mono"
            />
            <input
              type="text"
              value={draft.role}
              onChange={(e) => setDraft((p) => ({ ...p, role: e.target.value }))}
              placeholder={isId ? 'Peran / Jabatan' : 'Role / Title'}
              className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
            />
            <input
              type="text"
              value={draft.org}
              onChange={(e) => setDraft((p) => ({ ...p, org: e.target.value }))}
              placeholder={isId ? 'Organisasi' : 'Organization'}
              className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {editingId
                  ? isId
                    ? 'Simpan Perubahan'
                    : 'Save Changes'
                  : isId
                  ? 'Simpan Kontak'
                  : 'Add Contact'}
              </span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Row 1: Identity & Personal */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span>{isId ? 'Nama Lengkap *' : 'Full Name *'}</span>
                <input
                  ref={contactNameInputRef}
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Nadia Putri"
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span>{isId ? 'Nama Panggilan' : 'Nickname'}</span>
                <input
                  type="text"
                  value={draft.nickname || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, nickname: e.target.value }))}
                  placeholder="Nadia"
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span>{isId ? 'Tanggal Lahir (DOB)' : 'Date of Birth (DOB)'}</span>
                <input
                  type="date"
                  value={draft.birthday || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, birthday: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-mono text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span>{isId ? 'Gender' : 'Gender'}</span>
                <select
                  value={draft.gender || ''}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, gender: e.target.value as ContactGender }))
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white"
                >
                  <option value="">{isId ? 'Pilih gender...' : 'Select gender...'}</option>
                  <option value="male">{isId ? 'Laki-laki' : 'Male'}</option>
                  <option value="female">{isId ? 'Perempuan' : 'Female'}</option>
                  <option value="non_binary">Non-binary</option>
                  <option value="other">{isId ? 'Lainnya' : 'Other'}</option>
                  <option value="prefer_not_to_say">
                    {isId ? 'Memilih tidak menyebutkan' : 'Prefer not to say'}
                  </option>
                </select>
              </label>
            </div>

            {/* Row 2: Phones & Emails */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span>{isId ? 'Nomor HP / WhatsApp' : 'Mobile Phone'}</span>
                <input
                  type="tel"
                  value={draft.phone || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="+62 812-3456-7890"
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-mono text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span>{isId ? 'Telepon Kantor' : 'Work Phone'}</span>
                <input
                  type="tel"
                  value={draft.workPhone || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, workPhone: e.target.value }))}
                  placeholder="+62 21-555-0199"
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-mono text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span>{isId ? 'Email SSO / Utama' : 'Primary / SSO Email'}</span>
                <input
                  type="email"
                  value={draft.ssoEmail}
                  onChange={(e) => setDraft((p) => ({ ...p, ssoEmail: e.target.value }))}
                  placeholder="nama@domain.com"
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-mono text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span>{isId ? 'VZ Mail / Email Pribadi' : 'VZ Mail / Secondary Email'}</span>
                <input
                  type="email"
                  value={draft.imyMail || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, imyMail: e.target.value }))}
                  placeholder="nama@imy.li"
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-mono text-slate-900 dark:text-white"
                />
              </label>
            </div>

            {/* Row 3: Organization & Web */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span>{isId ? 'Perusahaan / Organisasi' : 'Organization'}</span>
                <input
                  type="text"
                  value={draft.org}
                  onChange={(e) => setDraft((p) => ({ ...p, org: e.target.value }))}
                  placeholder="PT Galeri Langkah Bahagia"
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span>{isId ? 'Departemen' : 'Department'}</span>
                <input
                  type="text"
                  value={draft.department || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, department: e.target.value }))}
                  placeholder="Produk & Riset"
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span>{isId ? 'Jabatan / Peran' : 'Job Title / Role'}</span>
                <input
                  type="text"
                  value={draft.role}
                  onChange={(e) => setDraft((p) => ({ ...p, role: e.target.value }))}
                  placeholder="Product Manager"
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span>{isId ? 'Situs Web / Portofolio' : 'Website URL'}</span>
                <input
                  type="url"
                  value={draft.website || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, website: e.target.value }))}
                  placeholder="https://vz.gay"
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-mono text-slate-900 dark:text-white"
                />
              </label>
            </div>

            {/* Row 4: Full Structured Address */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input
                type="text"
                value={draft.addressStreet || ''}
                onChange={(e) => setDraft((p) => ({ ...p, addressStreet: e.target.value }))}
                placeholder={isId ? 'Alamat Jalan' : 'Street Address'}
                className="lg:col-span-2 px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
              />
              <input
                type="text"
                value={draft.addressCity || ''}
                onChange={(e) => setDraft((p) => ({ ...p, addressCity: e.target.value }))}
                placeholder={isId ? 'Kota' : 'City'}
                className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
              />
              <input
                type="text"
                value={draft.addressRegion || ''}
                onChange={(e) => setDraft((p) => ({ ...p, addressRegion: e.target.value }))}
                placeholder={isId ? 'Provinsi & Kode Pos' : 'Region / Postal'}
                className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
              />
              <input
                type="text"
                value={draft.addressCountry || ''}
                onChange={(e) => setDraft((p) => ({ ...p, addressCountry: e.target.value }))}
                placeholder={isId ? 'Negara' : 'Country'}
                className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
              />
            </div>

            {/* Row 5: Rich Notes & Submit */}
            <div className="flex flex-col gap-3">
              <UniversalRichTextField
                lang={lang}
                label={isId ? 'Catatan Kontak (Terenkripsi AES-256-GCM)' : 'Contact Notes (AES-256-GCM Encrypted)'}
                value={draft.notes || ''}
                onChange={(nextVal) => setDraft((p) => ({ ...p, notes: nextVal }))}
                rows={2}
                showFormatBar="collapsible"
                enablePreviewToggle
                compactPreview
                placeholder={isId ? 'Catatan tambahan (terenkripsi AES-256-GCM)...' : 'Private notes (AES-256-GCM encrypted)...'}
                textareaClassName="text-xs px-3 py-2 bg-[#FAFAFA] dark:bg-[#0B0D11]"
              />
              <div className="flex justify-end">
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {editingId
                    ? isId
                      ? 'Perbarui Kontak vCard'
                      : 'Update vCard Contact'
                    : isId
                    ? 'Simpan Kontak Lengkap'
                    : 'Save Full Contact'}
                </span>
              </button>
              </div>
            </div>
          </div>
        )}
      </form>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Contacts Display: Empty State, No-Match State, Compact Table, OR Full vCard Rich Cards */}
      {data.contacts.length === 0 ? (
        <div
          data-testid="contacts-empty-book-state"
          className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] p-8 sm:p-10 text-center space-y-3"
        >
          <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#1C202B] text-blue-600 dark:text-blue-400 mx-auto flex items-center justify-center">
            <BookMarked className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {isId ? 'Buku alamat ini masih kosong' : 'This address book is empty'}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {isId
                ? 'Tambahkan kontak melalui formulir di atas, impor berkas vCard (.vcf), atau isi contoh dari galeri template.'
                : 'Add contacts using the form above, import a vCard (.vcf) file, or populate from the template gallery.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1 no-print">
            <button
              type="button"
              onClick={() => contactNameInputRef.current?.focus()}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isId ? 'Tambah Kontak Pertama' : 'Add First Contact'}</span>
            </button>
            <button
              type="button"
              onClick={() => vcfImportInputRef.current?.click()}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isId ? 'Impor .vcf' : 'Import .vcf'}</span>
            </button>
            <button
              type="button"
              onClick={() => setTemplatesModalOpen(true)}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LayoutTemplate className="w-3.5 h-3.5" />
              <span>{isId ? 'Isi dari Template' : 'Use Template'}</span>
            </button>
          </div>
        </div>
      ) : filteredContacts.length === 0 ? (
        <div className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] p-6 text-center space-y-2">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isId
              ? 'Tidak ada kontak yang cocok dengan kata kunci pencarian.'
              : 'No contacts match your search query.'}
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C202B] cursor-pointer"
          >
            {isId ? 'Reset Pencarian' : 'Reset Search'}
          </button>
        </div>
      ) : viewMode === 'compact_vz' ? (
        <div className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#161A23] text-slate-500">
                <th className="py-2.5 px-4">{isId ? 'Nama & Peran' : 'Name & Role'}</th>
                <th className="py-2.5 px-3">{isId ? 'Email Akun (Berbagi)' : 'SSO Email'}</th>
                <th className="py-2.5 px-3">VZ Mail (@imy.li)</th>
                <th className="py-2.5 px-3">{isId ? 'Organisasi' : 'Organization'}</th>
                <th className="py-2.5 px-3 text-right no-print">{isId ? 'Aksi' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D]">
              {filteredContacts.map((c) => {
                const contactBlocked = isEmailBlocked(c.ssoEmail, blockedEmailSet);
                return (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-[#161A23]/60">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <span>{c.name}</span>
                        {contactBlocked && (
                          <span className="font-mono text-[10px] text-rose-600 dark:text-rose-400">
                            · {isId ? 'Diblokir' : 'Blocked'}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">{c.role}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-blue-600 dark:text-blue-400">
                      {c.ssoEmail || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-500">{c.imyMail || '—'}</td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{c.org}</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap no-print">
                      <button
                        type="button"
                        data-testid={`export-single-vcf-${c.id}`}
                        onClick={() => handleExportSingleVcf(c)}
                        aria-label={isId ? `Unduh .vcf ${c.name}` : `Download ${c.name} .vcf`}
                        title={isId ? 'Unduh .vcf satuan' : 'Download single .vcf'}
                        className="p-1 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer mr-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      {onBlockUser && isValidEmailFormat(c.ssoEmail) && !contactBlocked && (
                        <button
                          type="button"
                          onClick={() => onBlockUser({ email: c.ssoEmail, name: c.name })}
                          aria-label={isId ? `Blokir ${c.name}` : `Block ${c.name}`}
                          title={isId ? 'Blokir akun SSO ini' : 'Block this SSO account'}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer mr-1"
                        >
                          <ShieldBan className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startEditContact(c)}
                        aria-label={`Edit ${c.name}`}
                        className="p-1 text-slate-400 hover:text-blue-600 cursor-pointer mr-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeContacts({
                            ...data,
                            contacts: data.contacts.filter((x) => x.id !== c.id),
                          })
                        }
                        aria-label={`Delete ${c.name}`}
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredContacts.map((c) => {
            const address = [
              c.addressStreet,
              c.addressCity,
              c.addressRegion,
              c.addressPostalCode,
              c.addressCountry,
            ]
              .filter(Boolean)
              .join(', ');
            return (
              <div
                key={c.id}
                data-testid={`vcard-contact-card-${c.id}`}
                className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-display font-semibold text-base text-slate-900 dark:text-white truncate">
                      {c.name}{' '}
                      {c.nickname && (
                        <span className="text-xs font-normal text-slate-500">({c.nickname})</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5">
                      <span>{c.role}</span>
                      {c.org && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Building2 className="w-3 h-3" />
                            {c.org}
                            {c.department ? ` / ${c.department}` : ''}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 no-print">
                    <button
                      type="button"
                      data-testid={`export-single-vcf-${c.id}`}
                      onClick={() => handleExportSingleVcf(c)}
                      aria-label={isId ? `Unduh .vcf ${c.name}` : `Download ${c.name} .vcf`}
                      title={isId ? 'Unduh .vcf satuan' : 'Download single .vcf'}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    {isEmailBlocked(c.ssoEmail, blockedEmailSet) ? (
                      <span className="font-mono text-[10px] text-rose-600 dark:text-rose-400 mr-1">
                        {isId ? 'Diblokir' : 'Blocked'}
                      </span>
                    ) : (
                      onBlockUser &&
                      isValidEmailFormat(c.ssoEmail) && (
                        <button
                          type="button"
                          onClick={() => onBlockUser({ email: c.ssoEmail, name: c.name })}
                          aria-label={isId ? `Blokir ${c.name}` : `Block ${c.name}`}
                          title={isId ? 'Blokir akun SSO ini' : 'Block this SSO account'}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                        >
                          <ShieldBan className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      onClick={() => startEditContact(c)}
                      aria-label={`Edit ${c.name}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeContacts({
                          ...data,
                          contacts: data.contacts.filter((x) => x.id !== c.id),
                        })
                      }
                      aria-label={`Delete ${c.name}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-[#1E232D]">
                  {c.phone && (
                    <div className="inline-flex items-center gap-1.5 font-mono">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{c.phone}</span>
                    </div>
                  )}
                  {c.workPhone && (
                    <div className="inline-flex items-center gap-1.5 font-mono">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{c.workPhone} (Work)</span>
                    </div>
                  )}
                  {c.ssoEmail && (
                    <div className="inline-flex items-center gap-1.5 font-mono text-blue-600 dark:text-blue-400">
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{c.ssoEmail}</span>
                    </div>
                  )}
                  {c.imyMail && (
                    <div className="inline-flex items-center gap-1.5 font-mono">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{c.imyMail}</span>
                    </div>
                  )}
                  {(c.birthday || c.gender) && (
                    <div className="inline-flex items-center gap-1.5 font-mono">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>
                        {c.birthday || '—'} · {formatGenderLabel(c.gender, lang)}
                      </span>
                    </div>
                  )}
                  {c.website && (
                    <div className="inline-flex items-center gap-1.5 font-mono">
                      <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{c.website}</span>
                    </div>
                  )}
                </div>

                {address && (
                  <div className="flex items-start gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>{address}</span>
                  </div>
                )}

                {c.notes && (
                  <div className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-[#1E232D]">
                    <MarkdownRenderer markdown={c.notes} compact />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="contacts"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={(tpl) => {
          if (tpl.payload.contactsData) {
            onChangeContacts({
              viewMode,
              contacts: tpl.payload.contactsData.contacts,
            });
          }
        }}
      />
    </div>
  );
}
