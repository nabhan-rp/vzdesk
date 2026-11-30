import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Hash,
  Link2,
  Lock,
  MessageSquare,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  ChatChannelPermission,
  ChatChannelSharePolicy,
  ContactEntry,
  DeskDocument,
  Language,
  ShareEmailGrant,
  SharePolicy,
  ShareRole,
  ShareVisibility,
  TeamGroup,
  TransferOwnershipPayload,
} from '../types/desk';
import { copyTextToClipboard } from '../utils/browserCompat';
import {
  buildChatChannelShareUrl,
  normalizeChannelShares,
  resolveUnlistedRole,
} from '../utils/commChannelAccess';
import {
  buildUnlistedShareUrl,
  isValidEmailFormat,
  normalizeSsoEmail,
} from '../utils/hybridRouter';
import { normalizeSharePermissions } from '../utils/securityPolicy';
import { TransferOwnershipPanel } from './TransferOwnershipPanel';

interface ChatShareModalProps {
  isOpen: boolean;
  doc: DeskDocument | null;
  lang: Language;
  contacts: ContactEntry[];
  groups: TeamGroup[];
  currentUser?: AuthUser | null;
  isAdmin?: boolean;
  isOwner: boolean;
  canShareChannels: boolean;
  initialTab?: 'room' | 'channel';
  initialChannelId?: string;
  onClose: () => void;
  onSaveSharing: (docId: string, policy: SharePolicy) => Promise<DeskDocument>;
  onTransferOwnership?: (
    docId: string,
    payload: TransferOwnershipPayload
  ) => Promise<DeskDocument>;
  onPreviewUnlisted: (token: string) => void;
  onSavedNotice?: (message: string) => void;
}

function generateChannelToken(): string {
  const bytes = new Uint8Array(10);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `ch_${hex}`;
}

export function ChatShareModal({
  isOpen,
  doc,
  lang,
  contacts,
  groups,
  currentUser = null,
  isAdmin = false,
  isOwner,
  canShareChannels,
  initialTab = 'room',
  initialChannelId,
  onClose,
  onSaveSharing,
  onTransferOwnership,
  onPreviewUnlisted,
  onSavedNotice,
}: ChatShareModalProps) {
  const isId = lang === 'id';
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const channels = doc?.chatData?.channels || [];

  const [tab, setTab] = useState<'room' | 'channel'>(initialTab);
  const [selectedChannelId, setSelectedChannelId] = useState<string>(
    initialChannelId || channels[0]?.id || ''
  );

  // Room-wide state
  const [visibility, setVisibility] = useState<ShareVisibility>('private');
  const [allowedEmails, setAllowedEmails] = useState<ShareEmailGrant[]>([]);
  const [allowedGroupIds, setAllowedGroupIds] = useState<string[]>([]);
  const [unlistedToken, setUnlistedToken] = useState('');
  const [unlistedRole, setUnlistedRole] = useState<ShareRole>('viewer');
  const [newRoomEmail, setNewRoomEmail] = useState('');
  const [newRoomRole, setNewRoomRole] = useState<ShareRole>('editor');
  const [newRoomCanShareChannel, setNewRoomCanShareChannel] = useState(true);

  // Per-channel state
  const [channelShares, setChannelShares] = useState<Record<string, ChatChannelSharePolicy>>({});
  const [newChannelEmail, setNewChannelEmail] = useState('');
  const [newChannelRole, setNewChannelRole] = useState<ChatChannelPermission>('post');
  const [newChannelCanReshare, setNewChannelCanReshare] = useState(false);

  const [saving, setSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!doc || !isOpen) return;
    setTab(isOwner ? initialTab : 'channel');
    setSelectedChannelId(
      (initialChannelId && channels.some((c) => c.id === initialChannelId)
        ? initialChannelId
        : channels[0]?.id) || ''
    );
    setVisibility(doc.sharing.visibility);
    setAllowedEmails(doc.sharing.allowedEmails || []);
    setAllowedGroupIds(doc.sharing.allowedGroupIds || []);
    setUnlistedToken(doc.sharing.unlistedToken || '');
    setUnlistedRole(resolveUnlistedRole(doc.sharing));
    setChannelShares(normalizeChannelShares(doc.sharing.channelShares));
    setError(null);
    setNotice(null);
  }, [doc, isOpen, initialTab, initialChannelId, isOwner]);

  if (!isOpen || !doc) return null;

  const activeChannel =
    channels.find((c) => c.id === selectedChannelId) || channels[0] || null;
  const activeChannelPolicy: ChatChannelSharePolicy = activeChannel
    ? channelShares[activeChannel.id] || {
        channelId: activeChannel.id,
        linkEnabled: false,
        linkRole: 'read',
        allowedEmails: [],
      }
    : { channelId: '', linkEnabled: false, linkRole: 'read', allowedEmails: [] };

  const roomUnlistedUrl = buildUnlistedShareUrl('chat', unlistedToken);
  const activeChannelShareUrl = activeChannelPolicy.shareToken
    ? buildChatChannelShareUrl(activeChannelPolicy.shareToken)
    : '';

  const copyText = (key: string, value: string) => {
    if (!value) return;
    void copyTextToClipboard(value).then((ok) => {
      if (ok) {
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey(null), 1800);
      }
    });
  };

  const updateChannelPolicy = (
    channelId: string,
    updater: (prev: ChatChannelSharePolicy) => ChatChannelSharePolicy
  ) => {
    setChannelShares((prev) => {
      const current = prev[channelId] || {
        channelId,
        linkEnabled: false,
        linkRole: 'read',
        allowedEmails: [],
      };
      return {
        ...prev,
        [channelId]: updater(current),
      };
    });
  };

  const handleAddRoomEmail = (rawInput?: string) => {
    setError(null);
    const email = normalizeSsoEmail(rawInput ?? newRoomEmail);
    if (!isValidEmailFormat(email)) {
      setError(
        isId
          ? 'Masukkan alamat email SSO Auth0 yang valid.'
          : 'Enter a valid Auth0 SSO email address.'
      );
      return;
    }
    if (allowedEmails.some((g) => normalizeSsoEmail(g.email) === email)) {
      setNewRoomEmail('');
      return;
    }
    setAllowedEmails((prev) => [
      ...prev,
      {
        email,
        role: newRoomRole,
        addedAt: new Date().toISOString(),
        canShareChannel: newRoomRole === 'editor' ? newRoomCanShareChannel : false,
      },
    ]);
    if (visibility === 'private') {
      setVisibility('restricted');
    }
    setNewRoomEmail('');
  };

  const handleAddChannelEmail = (rawInput?: string) => {
    if (!activeChannel) return;
    setError(null);
    const email = normalizeSsoEmail(rawInput ?? newChannelEmail);
    if (!isValidEmailFormat(email)) {
      setError(
        isId
          ? 'Masukkan alamat email SSO Auth0 yang valid untuk kanal ini.'
          : 'Enter a valid Auth0 SSO email address for this channel.'
      );
      return;
    }
    updateChannelPolicy(activeChannel.id, (prev) => {
      if (prev.allowedEmails.some((g) => normalizeSsoEmail(g.email) === email)) {
        return prev;
      }
      return {
        ...prev,
        allowedEmails: [
          ...prev.allowedEmails,
          {
            email,
            role: newChannelRole,
            addedAt: new Date().toISOString(),
            canShareChannel: newChannelRole === 'post' ? newChannelCanReshare : false,
          },
        ],
      };
    });
    setNewChannelEmail('');
  };

  const toggleChannelDirectLink = (enabled: boolean) => {
    if (!activeChannel) return;
    updateChannelPolicy(activeChannel.id, (prev) => ({
      ...prev,
      linkEnabled: enabled,
      shareToken: prev.shareToken || generateChannelToken(),
      linkRole: prev.linkRole || 'read',
    }));
  };

  const handleSave = async (options?: { closeAfterSave?: boolean }): Promise<DeskDocument | null> => {
    const closeAfterSave = options?.closeAfterSave ?? true;
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const nextPolicy: SharePolicy = {
        visibility: isOwner ? visibility : doc.sharing.visibility,
        allowedEmails: isOwner ? allowedEmails : doc.sharing.allowedEmails,
        allowedGroupIds: isOwner ? allowedGroupIds : doc.sharing.allowedGroupIds,
        unlistedToken: doc.sharing.unlistedToken || unlistedToken,
        unlistedRole: isOwner ? unlistedRole : resolveUnlistedRole(doc.sharing),
        unlistedCanEdit: isOwner ? unlistedRole === 'editor' : doc.sharing.unlistedCanEdit,
        channelShares,
        permissions: normalizeSharePermissions(doc.sharing.permissions),
        publish: doc.sharing.publish,
      };
      const savedDoc = await onSaveSharing(doc.id, nextPolicy);
      const summary = isId
        ? 'Pengaturan akses Chat Room & kanal berhasil disimpan ke database.'
        : 'Chat Room & per-channel sharing rules saved to the database.';
      onSavedNotice?.(summary);
      if (closeAfterSave) {
        onClose();
      } else {
        setNotice(summary);
      }
      return savedDoc;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isId
          ? 'Gagal menyimpan pengaturan berbagi VZ Chat.'
          : 'Failed to save VZ Chat sharing settings.'
      );
      scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return null;
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print">
      <div
        role="dialog"
        aria-modal="true"
        data-testid="chat-share-modal"
        aria-labelledby="chat-share-modal-title"
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-mono text-blue-600 dark:text-blue-400">
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span>chat.vz.gay · Real-Time Cloudflare Durable Objects</span>
            </div>
            <h2
              id="chat-share-modal-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-white truncate mt-0.5"
            >
              {isId ? `Undang & Bagikan Chat Room — ${doc.title}` : `Invite & Share Chat Room — ${doc.title}`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat share dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Dedicated 2-Scope Tabs: Whole Room vs Single Channel */}
        <div className="px-5 pt-3 pb-2 border-b border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] shrink-0">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#161B24] w-full sm:w-auto">
            {isOwner && (
              <button
                type="button"
                data-testid="chat-share-tab-room"
                onClick={() => setTab('room')}
                className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  tab === 'room'
                    ? 'bg-white dark:bg-[#13161C] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>
                  {isId
                    ? `Seluruh Chat Room (${channels.length} kanal)`
                    : `Entire Chat Room (${channels.length} channels)`}
                </span>
              </button>
            )}
            <button
              type="button"
              data-testid="chat-share-tab-channel"
              onClick={() => setTab('channel')}
              className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'channel'
                  ? 'bg-white dark:bg-[#13161C] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Hash className="w-3.5 h-3.5" />
              <span>{isId ? 'Per Kanal Spesifik Saja' : 'Specific Channel Only'}</span>
            </button>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
            {tab === 'room'
              ? isId
                ? 'Anggota yang diundang pada tab ini dapat melihat seluruh kanal di dalam Chat Room ini secara real-time.'
                : 'Members invited here can access all channels inside this Chat Room in real time.'
              : isId
              ? 'Penerima hanya melihat kanal yang dibagikan. Kanal lain di Chat Room ini disembunyikan secara ketat di sisi server.'
              : 'Recipients only see the shared channel. All other channels in this Chat Room remain strictly hidden on the server.'}
          </p>
        </div>

        {/* Body */}
        <div ref={scrollBodyRef} className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
              {notice}
            </div>
          )}

          {/* TAB 1: ENTIRE CHAT ROOM */}
          {tab === 'room' && isOwner && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      id: 'private' as ShareVisibility,
                      icon: Lock,
                      title: isId ? 'Privat (Hanya Anda)' : 'Private (Owner Only)',
                      desc: isId
                        ? 'Hanya Anda yang bisa membuka seluruh room (kecuali kanal yang dibagikan khusus).'
                        : 'Only you can open the full room (unless specific channels are shared).',
                    },
                    {
                      id: 'restricted' as ShareVisibility,
                      icon: Users,
                      title: isId ? 'Grup Obrolan SSO' : 'SSO Group Room',
                      desc: isId
                        ? 'Undang teman/tim via Email SSO atau VZ Groups untuk chat real-time bersama.'
                        : 'Invite teammates via SSO Email or VZ Groups for live collaborative chat.',
                    },
                    {
                      id: 'unlisted' as ShareVisibility,
                      icon: EyeOff,
                      title: isId ? 'Tautan Rahasia Room' : 'Secret Room Link',
                      desc: isId
                        ? 'Siapa saja dengan tautan no-index bisa masuk sesuai peran (Viewer/Commenter/Editor).'
                        : 'Anyone with the no-index link can open with chosen role.',
                    },
                  ]
                ).map(({ id, icon: Icon, title, desc }) => {
                  const active = visibility === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setVisibility(id)}
                      className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-50/70 dark:bg-blue-500/10 border-blue-600'
                          : 'bg-[#FAFAFA] dark:bg-[#0B0D11] border-slate-200 dark:border-[#232732] hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500'
                          }`}
                        />
                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                          {title}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                        {desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Room SSO Collaborator Invite */}
              {(visibility === 'restricted' || visibility === 'unlisted') && (
                <div className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                    <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span>
                      {isId
                        ? 'Tambahkan Peserta ke Seluruh Chat Room (Email SSO)'
                        : 'Add Participants to Entire Chat Room (SSO Email)'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2">
                    <input
                      type="email"
                      value={newRoomEmail}
                      onChange={(e) => setNewRoomEmail(e.target.value)}
                      placeholder="teman@domain.com"
                      className="px-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono"
                    />
                    <select
                      aria-label="Room member role"
                      value={newRoomRole}
                      onChange={(e) => setNewRoomRole(e.target.value as ShareRole)}
                      className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs"
                    >
                      <option value="editor">
                        {isId ? 'Peserta (Baca & Kirim)' : 'Participant (Read & Post)'}
                      </option>
                      <option value="viewer">
                        {isId ? 'Pengamat (Hanya Baca)' : 'Viewer (Read Only)'}
                      </option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleAddRoomEmail()}
                      className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isId ? 'Undang' : 'Invite'}</span>
                    </button>
                  </div>

                  {newRoomRole === 'editor' && (
                    <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newRoomCanShareChannel}
                        onChange={(e) => setNewRoomCanShareChannel(e.target.checked)}
                      />
                      <span>
                        {isId
                          ? 'Izinkan peserta ini membagikan tautan/akses per kanal secara mandiri'
                          : 'Allow this participant to share individual channels'}
                      </span>
                    </label>
                  )}

                  {contacts.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {contacts
                        .filter((ct) => isValidEmailFormat(ct.ssoEmail))
                        .slice(0, 6)
                        .map((ct) => (
                          <button
                            key={ct.id}
                            type="button"
                            onClick={() => handleAddRoomEmail(ct.ssoEmail)}
                            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 text-[11px] font-mono text-slate-700 dark:text-slate-300 cursor-pointer"
                          >
                            + {ct.name} ({ct.ssoEmail})
                          </button>
                        ))}
                    </div>
                  )}

                  {allowedEmails.length > 0 && (
                    <div className="divide-y divide-slate-200/70 dark:divide-[#1E232D] border-t border-slate-200 dark:border-[#232732] pt-2">
                      {allowedEmails.map((g) => (
                        <div
                          key={g.email}
                          className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-mono text-slate-900 dark:text-white truncate">
                              {g.email}
                            </div>
                            <label className="inline-flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(g.canShareChannel)}
                                onChange={(e) =>
                                  setAllowedEmails((prev) =>
                                    prev.map((x) =>
                                      x.email === g.email
                                        ? { ...x, canShareChannel: e.target.checked }
                                        : x
                                    )
                                  )
                                }
                              />
                              <span>
                                {isId ? 'Boleh bagikan kanal' : 'Can share channels'}
                              </span>
                            </label>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <select
                              value={g.role}
                              onChange={(e) =>
                                setAllowedEmails((prev) =>
                                  prev.map((x) =>
                                    x.email === g.email
                                      ? { ...x, role: e.target.value as ShareRole }
                                      : x
                                  )
                                )
                              }
                              className="px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-[11px]"
                            >
                              <option value="editor">{isId ? 'Peserta' : 'Participant'}</option>
                              <option value="viewer">{isId ? 'Hanya Baca' : 'Read Only'}</option>
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                setAllowedEmails((prev) => prev.filter((x) => x.email !== g.email))
                              }
                              aria-label={`Remove ${g.email}`}
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {groups.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 dark:border-[#232732] space-y-2">
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {isId
                          ? 'Atau Undang Sekaligus dari VZ Groups'
                          : 'Or Invite via VZ Groups'}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {groups.map((grp) => (
                          <label
                            key={grp.id}
                            className="flex items-center gap-2 p-2.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={allowedGroupIds.includes(grp.id)}
                              onChange={() =>
                                setAllowedGroupIds((prev) =>
                                  prev.includes(grp.id)
                                    ? prev.filter((x) => x !== grp.id)
                                    : [...prev, grp.id]
                                )
                              }
                            />
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 dark:text-white truncate">
                                {grp.name}
                              </div>
                              <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                                {grp.members.length} anggota SSO
                              </div>
                            </div>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Room Unlisted Link Panel with 3 Roles */}
              {visibility === 'unlisted' && (
                <div className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-slate-800 dark:text-slate-200 truncate">
                      {roomUnlistedUrl}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText('room-link', roomUnlistedUrl)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {copiedKey === 'room-link' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{isId ? 'Salin Tautan Room' : 'Copy Room Link'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'viewer' as ShareRole, label: isId ? 'Viewer (Hanya Baca)' : 'Viewer' },
                        {
                          id: 'commenter' as ShareRole,
                          label: isId ? 'Commenter (Komentar)' : 'Commenter',
                        },
                        {
                          id: 'editor' as ShareRole,
                          label: isId ? 'Editor (Kirim Pesan)' : 'Editor (Post)',
                        },
                      ]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setUnlistedRole(opt.id)}
                        className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                          unlistedRole === opt.id
                            ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-600 text-blue-700 dark:text-blue-300'
                            : 'bg-white dark:bg-[#13161C] border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      const savedDoc = await handleSave({ closeAfterSave: true });
                      if (savedDoc) {
                        onPreviewUnlisted(savedDoc.sharing.unlistedToken || unlistedToken);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{isId ? 'Pratinjau Tautan Room' : 'Preview Room Link'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: SPECIFIC CHANNEL ONLY */}
          {tab === 'channel' && (
            <div className="space-y-4">
              {channels.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  {isId ? 'Belum ada kanal di dalam Chat Room ini.' : 'No channels in this Chat Room yet.'}
                </div>
              ) : (
                <>
                  {/* Channel selector strip */}
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {isId ? 'Pilih Kanal yang Ingin Dibagikan' : 'Select Channel to Share'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {channels.map((ch) => {
                        const pol = channelShares[ch.id];
                        const sharedCount =
                          (pol?.allowedEmails?.length || 0) + (pol?.linkEnabled ? 1 : 0);
                        const active = activeChannel?.id === ch.id;
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            data-testid={`chat-share-select-${ch.id}`}
                            onClick={() => setSelectedChannelId(ch.id)}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                              active
                                ? 'bg-blue-600 border-blue-600 text-white'
                                : 'bg-[#FAFAFA] dark:bg-[#0B0D11] border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-300 hover:border-blue-400'
                            }`}
                          >
                            <Hash className="w-3.5 h-3.5" />
                            <span>{ch.name.replace(/^#/, '')}</span>
                            {sharedCount > 0 && (
                              <span
                                className={`font-mono text-[10px] tabular-nums ${
                                  active ? 'text-blue-100' : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                · {sharedCount}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {activeChannel && (
                    <>
                      {/* 1. Direct Channel Link (No-Index, Channel Isolated) */}
                      <div className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                              <Link2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                              <span>
                                {isId
                                  ? `Tautan Langsung Khusus Kanal ${activeChannel.name}`
                                  : `Direct Link for ${activeChannel.name} Only`}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {isId
                                ? 'Buka langsung kanal ini saja tanpa menampilkan kanal lain di Chat Room.'
                                : 'Opens directly into this channel only without exposing other channels.'}
                            </p>
                          </div>
                          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer">
                            <input
                              type="checkbox"
                              data-testid="chat-channel-link-toggle"
                              disabled={!canShareChannels}
                              checked={Boolean(activeChannelPolicy.linkEnabled)}
                              onChange={(e) => toggleChannelDirectLink(e.target.checked)}
                            />
                            <span>{isId ? 'Aktifkan' : 'Enable'}</span>
                          </label>
                        </div>

                        {activeChannelPolicy.linkEnabled && activeChannelShareUrl && (
                          <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-[#232732]">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-mono text-slate-800 dark:text-slate-200 truncate">
                                {activeChannelShareUrl}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyText(`ch-link-${activeChannel.id}`, activeChannelShareUrl)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                              >
                                {copiedKey === `ch-link-${activeChannel.id}` ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                                <span>{isId ? 'Salin Tautan Kanal' : 'Copy Channel Link'}</span>
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] text-slate-500">
                                {isId ? 'Izin Tautan Kanal:' : 'Channel Link Permission:'}
                              </span>
                              <button
                                type="button"
                                disabled={!canShareChannels}
                                onClick={() =>
                                  updateChannelPolicy(activeChannel.id, (prev) => ({
                                    ...prev,
                                    linkRole: 'read',
                                  }))
                                }
                                className={`px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer ${
                                  activeChannelPolicy.linkRole !== 'post'
                                    ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-600 text-blue-700 dark:text-blue-300'
                                    : 'bg-white dark:bg-[#13161C] border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {isId ? 'Hanya Baca' : 'Read Only'}
                              </button>
                              <button
                                type="button"
                                disabled={!canShareChannels}
                                onClick={() =>
                                  updateChannelPolicy(activeChannel.id, (prev) => ({
                                    ...prev,
                                    linkRole: 'post',
                                  }))
                                }
                                className={`px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer ${
                                  activeChannelPolicy.linkRole === 'post'
                                    ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-600 text-blue-700 dark:text-blue-300'
                                    : 'bg-white dark:bg-[#13161C] border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {isId ? 'Baca & Kirim Pesan' : 'Read & Post'}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  const savedDoc = await handleSave({ closeAfterSave: true });
                                  if (savedDoc && activeChannelPolicy.shareToken) {
                                    onPreviewUnlisted(activeChannelPolicy.shareToken);
                                  }
                                }}
                                className="ml-auto px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>{isId ? 'Pratinjau Kanal' : 'Preview Channel'}</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* 2. Per-Channel SSO Email Grants */}
                      <div className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-3">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          {isId
                            ? `Akses Email SSO Khusus Kanal ${activeChannel.name}`
                            : `SSO Email Access for ${activeChannel.name} Only`}
                        </div>

                        {canShareChannels && (
                          <>
                            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2">
                              <input
                                type="email"
                                value={newChannelEmail}
                                onChange={(e) => setNewChannelEmail(e.target.value)}
                                placeholder="kolaborator@domain.com"
                                className="px-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono"
                              />
                              <select
                                aria-label="Channel email permission"
                                value={newChannelRole}
                                onChange={(e) =>
                                  setNewChannelRole(e.target.value as ChatChannelPermission)
                                }
                                className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs"
                              >
                                <option value="post">
                                  {isId ? 'Baca & Kirim Pesan' : 'Read & Post'}
                                </option>
                                <option value="read">{isId ? 'Hanya Baca' : 'Read Only'}</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => handleAddChannelEmail()}
                                className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>{isId ? 'Tambah' : 'Add'}</span>
                              </button>
                            </div>

                            {newChannelRole === 'post' && (
                              <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={newChannelCanReshare}
                                  onChange={(e) => setNewChannelCanReshare(e.target.checked)}
                                />
                                <span>
                                  {isId
                                    ? 'Izinkan penerima ini ikut membagikan tautan/akses kanal ini'
                                    : 'Allow this recipient to also share this channel'}
                                </span>
                              </label>
                            )}
                          </>
                        )}

                        {activeChannelPolicy.allowedEmails.length === 0 ? (
                          <p className="text-[11px] text-slate-500">
                            {isId
                              ? 'Belum ada email SSO yang dibagikan khusus untuk kanal ini.'
                              : 'No channel-specific SSO emails added yet.'}
                          </p>
                        ) : (
                          <div className="divide-y divide-slate-200/70 dark:divide-[#1E232D] border-t border-slate-200 dark:border-[#232732] pt-2">
                            {activeChannelPolicy.allowedEmails.map((grant) => (
                              <div
                                key={grant.email}
                                className="py-2 flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="font-mono text-slate-900 dark:text-white truncate">
                                  {grant.email}
                                </span>
                                <div className="flex items-center gap-2 shrink-0">
                                  <select
                                    disabled={!canShareChannels}
                                    value={grant.role}
                                    onChange={(e) =>
                                      updateChannelPolicy(activeChannel.id, (prev) => ({
                                        ...prev,
                                        allowedEmails: prev.allowedEmails.map((item) =>
                                          item.email === grant.email
                                            ? {
                                                ...item,
                                                role: e.target.value as ChatChannelPermission,
                                              }
                                            : item
                                        ),
                                      }))
                                    }
                                    className="px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-[11px]"
                                  >
                                    <option value="post">
                                      {isId ? 'Baca & Kirim' : 'Read & Post'}
                                    </option>
                                    <option value="read">{isId ? 'Hanya Baca' : 'Read Only'}</option>
                                  </select>
                                  {canShareChannels && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateChannelPolicy(activeChannel.id, (prev) => ({
                                          ...prev,
                                          allowedEmails: prev.allowedEmails.filter(
                                            (item) => item.email !== grant.email
                                          ),
                                        }))
                                      }
                                      aria-label={`Remove ${grant.email}`}
                                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          )}

          {onTransferOwnership && (
            <div className="pt-2">
              <TransferOwnershipPanel
                doc={doc}
                lang={lang}
                currentUser={currentUser}
                isAdmin={isAdmin}
                contacts={contacts}
                onTransferOwnership={onTransferOwnership}
                onTransferred={(updated) => {
                  onSavedNotice?.(
                    isId
                      ? `Kepemilikan Chat Room "${updated.title}" ditransfer ke ${updated.ownerEmail}.`
                      : `Ownership of Chat Room "${updated.title}" transferred to ${updated.ownerEmail}.`
                  );
                }}
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {isId
              ? 'Semua pesan kanal tetap terenkripsi AES-256-GCM.'
              : 'All channel messages remain encrypted with AES-256-GCM.'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
            >
              {isId ? 'Tutup' : 'Close'}
            </button>
            {(isOwner || canShareChannels) && (
              <button
                type="button"
                data-testid="chat-share-save-btn"
                disabled={saving}
                onClick={() => void handleSave()}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {saving
                  ? isId
                    ? 'Menyimpan...'
                    : 'Saving...'
                  : isId
                  ? 'Simpan Pengaturan Chat'
                  : 'Save Chat Access'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
