import { useMemo, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  Building2,
  Calendar,
  Copy,
  Download,
  Edit3,
  Eye,
  FileArchive,
  FileText,
  Flag,
  FolderArchive,
  Globe,
  Hash,
  LayoutTemplate,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  Search,
  Send,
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
} from '../../utils/commChannelAccess';
import { isEmailBlocked } from '../../utils/safetyPolicy';
import { EditorRibbon } from '../EditorRibbon';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import type { PrintExportOptions } from '../../utils/pdfPrintEngine';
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

  const activeChannel = data.channels.find((c) => c.id === activeChId) ?? data.channels[0] ?? null;

  const canPostInActiveChannel = activeChannel
    ? scoped
      ? scoped.channelRoles[activeChannel.id] === 'post'
      : true
    : false;
  const canShareChannels = scoped ? scoped.canShareChannels : true;

  const sendMessage = (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || !activeChannel || !canPostInActiveChannel) return;
    const msg = {
      id: `msg-${Date.now().toString(36)}`,
      senderName: user.name,
      senderEmail: user.email,
      text,
      sentAt: new Date().toISOString(),
    };
    onChangeChat({
      ...data,
      channels: data.channels.map((c) =>
        c.id === activeChannel.id ? { ...c, messages: [...c.messages, msg] } : c
      ),
    });
    setDraft('');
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
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                    {ch.messages.length}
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

            <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2">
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
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {activeChannel.messages.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  {isId
                    ? `Belum ada pesan di ${activeChannel.name}. Mulai percakapan tim sekarang.`
                    : `No messages in ${activeChannel.name} yet. Start the conversation.`}
                </div>
              ) : (
                activeChannel.messages.map((m) => {
                  const senderLower = (m.senderEmail || '').trim().toLowerCase();
                  const callerLower = (user.email || '').trim().toLowerCase();
                  const isOwnMsg = Boolean(callerLower) && senderLower === callerLower;
                  const isSenderBlocked =
                    !isOwnMsg && isEmailBlocked(senderLower, blockedEmailSet);
                  const isRevealed = Boolean(revealedBlockedMsgIds[m.id]);
                  const canBlockSender =
                    Boolean(onBlockUser) &&
                    !isOwnMsg &&
                    !isSenderBlocked &&
                    isValidEmailFormat(senderLower) &&
                    !senderLower.endsWith('@vz.local');

                  if (isSenderBlocked && !isRevealed) {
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
                    <div key={m.id} className="group space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {m.senderName}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {m.senderEmail}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {new Date(m.sentAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          {isSenderBlocked && (
                            <span className="font-mono text-[10px] text-rose-600 dark:text-rose-400">
                              · {isId ? 'Diblokir' : 'Blocked'}
                            </span>
                          )}
                        </div>

                        {!isOwnMsg && (onReportChatMessage || canBlockSender) && (
                          <div className="flex items-center gap-1.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity no-print">
                            {onReportChatMessage && (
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
                      <div className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                        <MarkdownRenderer markdown={m.text} compact />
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
                <div className="flex items-end gap-2">
                  <UniversalRichTextField
                    lang={lang}
                    value={draft}
                    onChange={setDraft}
                    rows={2}
                    showFormatBar="collapsible"
                    submitOnEnter
                    onSubmit={() => sendMessage()}
                    placeholder={
                      isId
                        ? `Kirim pesan ke ${activeChannel.name}... (Enter kirim, Shift+Enter baris baru)`
                        : `Message ${activeChannel.name}... (Enter to send, Shift+Enter newline)`
                    }
                    className="flex-1 min-w-0"
                    textareaClassName="px-3.5 py-2 text-sm bg-[#FAFAFA] dark:bg-[#13161C]"
                  />
                  <button
                    type="submit"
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

  const [memberEmailByGroup, setMemberEmailByGroup] = useState<Record<string, string>>({});
  const [memberTitleByGroup, setMemberTitleByGroup] = useState<Record<string, string>>({});
  const [bulkOpenGroupId, setBulkOpenGroupId] = useState<string | null>(null);
  const [bulkTextByGroup, setBulkTextByGroup] = useState<Record<string, string>>({});
  const [editingMetaGroupId, setEditingMetaGroupId] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [busyExportKey, setBusyExportKey] = useState<string | null>(null);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);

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

  const createGroup = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!groupName.trim()) return;
    const parsedMax = groupMaxMembers.trim() ? Number(groupMaxMembers.trim()) : null;
    const maxMembers =
      parsedMax && Number.isFinite(parsedMax) && parsedMax > 0 ? Math.floor(parsedMax) : null;

    const g: TeamGroup = {
      id: `grp-${Date.now().toString(36)}`,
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
      id: `grp-${Date.now().toString(36)}`,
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

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      {/* Non-Chat Guidance Banner pointing clearly to VZ Chat */}
      <div
        data-testid="groups-vzchat-guidance-banner"
        className="rounded-xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/60 dark:bg-blue-500/10 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 mt-0.5">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              {isId
                ? 'Mencari komunikasi kolaboratif beberapa pengguna secara real-time?'
                : 'Looking for real-time collaborative group messaging?'}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
              {isId
                ? 'VZ Groups dikhususkan untuk direktori tim dan izin berbagi dokumen. Untuk obrolan tim real-time, buka VZ Chat, buat Chat Room, lalu bagikan tautan ke teman dekat atau tambahkan anggota.'
                : 'VZ Groups manages team directories and document sharing ACLs. For live multi-user discussions, open VZ Chat, create a Chat Room, and invite teammates or share a channel link.'}
            </p>
          </div>
        </div>
        {onNavigateToChat && (
          <button
            type="button"
            data-testid="groups-open-vzchat-btn"
            onClick={onNavigateToChat}
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
          >
            <span>{isId ? 'Buka VZ Chat' : 'Open VZ Chat'}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Header & Top Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
            <span className="text-blue-600 dark:text-blue-400 font-semibold">groups.vz.gay</span>
            <span aria-hidden="true">·</span>
            <span>{isId ? 'Direktori Tim & Kebijakan Akses SSO' : 'Team Directory & SSO ACLs'}</span>
            <span aria-hidden="true">·</span>
            <span
              data-testid="comm-editor-encryption-badge"
              className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"
            >
              <Lock className="w-3 h-3" />
              AES-256-GCM
            </span>
          </div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-1">
            {isId ? 'Manajemen Grup Tim & Akses Dokumen' : 'Team Groups & Document Access'}
          </h2>
        </div>

      </div>

      {/* Grouped Tabbed Ribbon (VZ Groups) */}
      <div className="-mx-4 sm:-mx-6">
        <EditorRibbon
          lang={lang}
          testIdPrefix="groups-ribbon"
          defaultTabId="home"
          rightSlot={
            <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
              groups.vz.gay · {data.groups.length} {isId ? 'grup' : 'groups'}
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

      {/* Create Group Form (Spacious Grid) */}
      <form
        onSubmit={createGroup}
        className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_0.8fr_auto] gap-2.5 no-print"
      >
        <input
          type="text"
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
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{isId ? 'Buat Grup' : 'Create Group'}</span>
        </button>
      </form>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 no-print">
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
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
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

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isId ? 'Cari grup, departemen, anggota...' : 'Search groups, dept, members...'}
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs"
          />
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Groups Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filteredGroups.map((grp) => {
          const isArchived = (grp.status || 'active') === 'archived';
          const linkedDocs = workspaceDocs.filter(
            (d) => !d.deletedAt && d.sharing?.allowedGroupIds?.includes(grp.id)
          );
          const isEditingMeta = editingMetaGroupId === grp.id;
          const isBulkOpen = bulkOpenGroupId === grp.id;
          const quotaRatio = grp.maxMembers
            ? Math.min(100, Math.round((grp.members.length / grp.maxMembers) * 100))
            : null;
          const atCapacity = Boolean(grp.maxMembers && grp.members.length >= grp.maxMembers);

          return (
            <div
              key={grp.id}
              data-testid={`group-card-${grp.id}`}
              className={`p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4 ${
                isArchived ? 'opacity-80' : ''
              }`}
            >
              {/* Card Top Metadata & Controls */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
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
                    <span className="tabular-nums">
                      {grp.maxMembers
                        ? `${grp.members.length}/${grp.maxMembers} ${isId ? 'anggota' : 'members'}`
                        : `${grp.members.length} ${isId ? 'anggota' : 'members'}`}
                    </span>
                  </div>
                  <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white mt-0.5 truncate">
                    {grp.name}
                  </h3>
                  {grp.description && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      <MarkdownRenderer markdown={grp.description} compact />
                    </div>
                  )}
                  {grp.rules && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {isId ? 'Aturan: ' : 'Rules: '}
                      </span>
                      <MarkdownRenderer markdown={grp.rules} compact />
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0 no-print">
                  <button
                    type="button"
                    onClick={() => setEditingMetaGroupId(isEditingMeta ? null : grp.id)}
                    title={isId ? 'Ubah info, departemen & kuota grup' : 'Edit group settings'}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeGroups({
                        groups: data.groups.map((g) =>
                          g.id === grp.id
                            ? { ...g, status: isArchived ? 'active' : 'archived' }
                            : g
                        ),
                      })
                    }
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
                    onClick={() =>
                      onChangeGroups({ groups: data.groups.filter((g) => g.id !== grp.id) })
                    }
                    aria-label={`Delete group ${grp.name}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Capacity Progress Bar (if maxMembers configured) */}
              {quotaRatio !== null && (
                <div className="space-y-1">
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
                </div>
              )}

              {/* Inline Group Metadata Editor */}
              {isEditingMeta && (
                <div className="p-3 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-2.5 text-xs no-print">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={grp.department || ''}
                      onChange={(e) =>
                        onChangeGroups({
                          groups: data.groups.map((g) =>
                            g.id === grp.id ? { ...g, department: e.target.value } : g
                          ),
                        })
                      }
                      placeholder={isId ? 'Departemen' : 'Department'}
                      className="px-2.5 py-1.5 rounded-md bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                    />
                    <select
                      aria-label="Default ACL role"
                      value={grp.defaultRole}
                      onChange={(e) =>
                        onChangeGroups({
                          groups: data.groups.map((g) =>
                            g.id === grp.id ? { ...g, defaultRole: e.target.value as ShareRole } : g
                          ),
                        })
                      }
                      className="px-2.5 py-1.5 rounded-md bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                    >
                      <option value="viewer">Default: Viewer</option>
                      <option value="commenter">Default: Commenter</option>
                      <option value="editor">Default: Editor</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      value={grp.maxMembers ?? ''}
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        const num = val ? Number(val) : null;
                        onChangeGroups({
                          groups: data.groups.map((g) =>
                            g.id === grp.id
                              ? { ...g, maxMembers: num && num > 0 ? Math.floor(num) : null }
                              : g
                          ),
                        });
                      }}
                      placeholder={isId ? 'Maks anggota (kosong=bebas)' : 'Max members'}
                      className="px-2.5 py-1.5 rounded-md bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono tabular-nums"
                    />
                  </div>
                  <UniversalRichTextField
                    lang={lang}
                    label={isId ? 'Deskripsi Grup' : 'Group Description'}
                    rows={2}
                    value={grp.description}
                    onChange={(nextVal) =>
                      onChangeGroups({
                        groups: data.groups.map((g) =>
                          g.id === grp.id ? { ...g, description: nextVal } : g
                        ),
                      })
                    }
                    showFormatBar="collapsible"
                    placeholder={isId ? 'Deskripsi singkat grup...' : 'Short group description...'}
                    textareaClassName="text-xs px-2.5 py-1.5 bg-white dark:bg-[#13161C]"
                  />
                  <UniversalRichTextField
                    lang={lang}
                    label={isId ? 'Catatan & Aturan Grup' : 'Group Rules & Notes'}
                    rows={2}
                    value={grp.rules || ''}
                    onChange={(nextVal) =>
                      onChangeGroups({
                        groups: data.groups.map((g) =>
                          g.id === grp.id ? { ...g, rules: nextVal } : g
                        ),
                      })
                    }
                    showFormatBar="collapsible"
                    placeholder={isId ? 'Catatan & aturan akses grup...' : 'Group access rules & notes...'}
                    textareaClassName="text-xs px-2.5 py-1.5 bg-white dark:bg-[#13161C]"
                  />
                </div>
              )}

              {/* Linked Shared Documents */}
              <div className="pt-2 border-t border-slate-100 dark:border-[#1E232D] space-y-1.5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center justify-between">
                  <span>
                    {isId ? 'Dokumen Dibagikan ke Grup Ini' : 'Documents Shared with This Group'}
                  </span>
                  <span className="font-mono tabular-nums">{linkedDocs.length}</span>
                </div>
                {linkedDocs.length === 0 ? (
                  <p className="text-[11px] text-slate-400">
                    {isId
                      ? 'Belum ada dokumen yang terhubung. Pilih grup ini di menu Bagikan dokumen.'
                      : 'No documents linked yet. Select this group in any document Share modal.'}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {linkedDocs.slice(0, 6).map((ld) => (
                      <button
                        key={ld.id}
                        type="button"
                        onClick={() => onOpenDocument?.(ld)}
                        className="px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] hover:border-blue-500 text-[11px] text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 max-w-[190px] cursor-pointer"
                      >
                        <FileText className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                        <span className="truncate">{ld.title}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Members Table/List with Custom Role Title + ACL Role */}
              <div className="divide-y divide-slate-100 dark:divide-[#1E232D] text-xs border-t border-slate-100 dark:border-[#1E232D]">
                {grp.members.map((m) => (
                  <div key={m.email} className="py-2 flex flex-wrap items-center justify-between gap-2">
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
                      <div className="font-mono text-[11px] text-slate-500 truncate">{m.email}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="text"
                        aria-label={`Custom title for ${m.email}`}
                        value={m.customTitle || ''}
                        onChange={(e) =>
                          onChangeGroups({
                            groups: data.groups.map((g) =>
                              g.id === grp.id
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
                              g.id === grp.id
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
                              g.id === grp.id
                                ? { ...g, members: g.members.filter((mem) => mem.email !== m.email) }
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

              {/* Add Member Row + Bulk Import Toggle */}
              <div className="space-y-2 no-print">
                <div className="grid grid-cols-1 sm:grid-cols-[1.2fr_0.8fr_auto] gap-2">
                  <input
                    type="email"
                    disabled={atCapacity}
                    value={memberEmailByGroup[grp.id] || ''}
                    onChange={(e) =>
                      setMemberEmailByGroup((prev) => ({ ...prev, [grp.id]: e.target.value }))
                    }
                    placeholder={atCapacity ? (isId ? 'Kuota penuh' : 'Capacity full') : 'email.sso@domain.com'}
                    className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-mono disabled:opacity-50"
                  />
                  <input
                    type="text"
                    disabled={atCapacity}
                    value={memberTitleByGroup[grp.id] || ''}
                    onChange={(e) =>
                      setMemberTitleByGroup((prev) => ({ ...prev, [grp.id]: e.target.value }))
                    }
                    placeholder={isId ? 'Peran (mis. Ketua)' : 'Title (e.g. Lead)'}
                    className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs disabled:opacity-50"
                  />
                  <button
                    type="button"
                    disabled={atCapacity}
                    onClick={() => addMember(grp.id)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium hover:border-blue-500 inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{isId ? 'Tambah' : 'Add'}</span>
                  </button>
                </div>

                {/* Bulk Email Import Panel */}
                {isBulkOpen && (
                  <div className="p-3 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-2">
                    <div className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      {isId
                        ? 'Impor Massal Anggota (pisahkan baris baru, koma, atau format: email,Nama,Peran Khusus)'
                        : 'Bulk Import Members (newline, comma, or: email,Name,Custom Title)'}
                    </div>
                    <textarea
                      rows={3}
                      value={bulkTextByGroup[grp.id] || ''}
                      onChange={(e) =>
                        setBulkTextByGroup((prev) => ({ ...prev, [grp.id]: e.target.value }))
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
                        onClick={() => handleBulkImportMembers(grp.id)}
                        className="px-3 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
                      >
                        {isId ? 'Impor Anggota' : 'Import Members'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Per-Group Export & Bulk Action Footer */}
                <div className="pt-2 border-t border-slate-100 dark:border-[#1E232D] flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setBulkOpenGroupId(isBulkOpen ? null : grp.id)}
                    className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    <span>{isId ? 'Impor Massal Email' : 'Bulk Import Emails'}</span>
                  </button>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] text-slate-400">
                      {isId ? 'Unduh grup ini:' : 'Export group:'}
                    </span>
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
            </div>
          );
        })}
      </div>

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

  const switchViewMode = (nextMode: ContactsViewMode) => {
    onChangeContacts({
      ...data,
      viewMode: nextMode,
    });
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
      id: editingId || `ct-${Date.now().toString(36)}`,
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
      {/* Header & Mode Switch */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
            <span className="text-blue-600 dark:text-blue-400 font-semibold">contacts.vz.gay</span>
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
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-1">
            {viewMode === 'compact_vz'
              ? isId
                ? 'Direktori Kontak Ringkas Ekosistem VZ'
                : 'Compact VZ Ecosystem Contact Directory'
              : isId
              ? 'Buku Alamat Lengkap Standar vCard (.vcf)'
              : 'Full Standard vCard (.vcf) Address Book'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isId
              ? 'Seluruh identitas kontak, nomor telepon, alamat, tanggal lahir, dan catatan dienkripsi otomatis dengan AES-256-GCM sebelum disimpan.'
              : 'All contact records including phone numbers, addresses, birthdates, and notes are automatically encrypted with AES-256-GCM at rest.'}
          </p>
        </div>

        {/* Mode Segmented Toggle: Compact VZ vs Full vCard */}
        <div
          data-testid="contacts-mode-toggle"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] self-start lg:self-end no-print"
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

      {/* Grouped Tabbed Ribbon (VZ Contacts) */}
      <div className="-mx-4 sm:-mx-6">
        <EditorRibbon
          lang={lang}
          testIdPrefix="contacts-ribbon"
          defaultTabId="home"
          rightSlot={
            <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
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
                    <input type="file" accept=".vcf,text/vcard" onChange={handleImportVcf} className="hidden" />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        slugifyFilename(doc.title, 'vcf'),
                        exportContactsToVcf(data.contacts),
                        'text/vcard;charset=utf-8'
                      )
                    }
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-[#1C202B] whitespace-nowrap"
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
                    onClick={handleExportContactsCsv}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-mono cursor-pointer hover:bg-slate-100 dark:hover:bg-[#1C202B]"
                  >
                    .csv
                  </button>
                  <button
                    type="button"
                    onClick={handleExportContactsOds}
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-mono cursor-pointer"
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

      {/* Persistent Search Bar */}
      <div className="flex justify-end no-print">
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

      {/* Contacts Display: Compact Table OR Full vCard Rich Cards */}
      {viewMode === 'compact_vz' ? (
        <div className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#161A23] text-slate-500">
                <th className="py-2.5 px-4">{isId ? 'Nama & Peran' : 'Name & Role'}</th>
                <th className="py-2.5 px-3">{isId ? 'Email Akun (Berbagi)' : 'SSO Email'}</th>
                <th className="py-2.5 px-3">VZ Mail (@imy.li)</th>
                <th className="py-2.5 px-3">{isId ? 'Organisasi' : 'Organization'}</th>
                <th className="py-2.5 px-3 text-right">{isId ? 'Aksi' : 'Actions'}</th>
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
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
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
