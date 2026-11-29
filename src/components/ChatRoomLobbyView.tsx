import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Download,
  FileUp,
  Hash,
  Lock,
  MessageSquare,
  Plus,
  Search,
  Share2,
  Trash2,
  Users,
} from 'lucide-react';
import type { AuthUser, DeskDocument, Language } from '../types/desk';
import { downloadDeskNativePackage } from '../utils/vzFileEcosystem';

interface ChatRoomLobbyViewProps {
  lang: Language;
  user: AuthUser | null;
  chatRooms: DeskDocument[];
  activeCollaborators: Record<string, number>;
  onCreateChatRoom: () => void;
  onOpenChatRoom: (doc: DeskDocument) => void;
  onShareChatRoom: (doc: DeskDocument) => void;
  onDeleteChatRoom: (doc: DeskDocument) => void;
  onOpenVzFilePicker?: () => void;
  onNotify?: (msg: string) => void;
}

export function ChatRoomLobbyView({
  lang,
  user,
  chatRooms,
  activeCollaborators,
  onCreateChatRoom,
  onOpenChatRoom,
  onShareChatRoom,
  onDeleteChatRoom,
  onOpenVzFilePicker,
  onNotify,
}: ChatRoomLobbyViewProps) {
  const isId = lang === 'id';
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'all' | 'owned' | 'invited'>('all');
  const [exportingId, setExportingId] = useState<string | null>(null);

  const userEmail = (user?.email || '').trim().toLowerCase();

  const isOwnedRoom = (doc: DeskDocument) => {
    if (user?.sub && doc.ownerSub) return doc.ownerSub === user.sub;
    return Boolean(userEmail && doc.ownerEmail.toLowerCase() === userEmail);
  };

  const filteredRooms = useMemo(() => {
    const q = query.trim().toLowerCase();
    return chatRooms.filter((room) => {
      if (room.deletedAt) return false;
      const owned = isOwnedRoom(room);
      if (scope === 'owned' && !owned) return false;
      if (scope === 'invited' && owned) return false;
      if (!q) return true;
      const channelNames = (room.chatData?.channels || []).map((c) => c.name.toLowerCase()).join(' ');
      return (
        room.title.toLowerCase().includes(q) ||
        room.ownerName.toLowerCase().includes(q) ||
        channelNames.includes(q)
      );
    });
  }, [chatRooms, query, scope, user?.sub, userEmail]);

  const handleQuickExport = async (room: DeskDocument) => {
    setExportingId(room.id);
    try {
      const res = await downloadDeskNativePackage(room);
      onNotify?.(
        isId
          ? `Arsip obrolan ${res.fileName} berhasil diunduh.`
          : `Chat archive ${res.fileName} downloaded.`
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : isId
          ? 'Gagal mengekspor arsip .vzchat.'
          : 'Failed to export .vzchat archive.'
      );
    } finally {
      setExportingId(null);
    }
  };

  return (
    <div
      data-testid="vz-chat-lobby-view"
      className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6"
    >
      {/* Lobby Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-[#232732] pb-5">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
            <span className="text-blue-600 dark:text-blue-400 font-semibold">chat.vz.gay</span>
            <span aria-hidden="true">·</span>
            <span>Cloudflare Durable Objects Real-Time</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
              <Lock className="w-3 h-3" />
              AES-256-GCM
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isId ? 'Lobby Ruang Obrolan VZ Chat' : 'VZ Chat Rooms Lobby'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {isId
              ? 'Buat Chat Room multi-kanal untuk diskusi tim secara real-time, bagikan tautan seluruh room atau khusus per kanal, dan ekspor arsip percakapan ke format .vzchat.'
              : 'Create multi-channel Chat Rooms for real-time team collaboration, share full rooms or isolated single channels, and archive conversations to .vzchat.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {onOpenVzFilePicker && (
            <button
              type="button"
              onClick={onOpenVzFilePicker}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:bg-slate-50 dark:hover:bg-[#1C202B] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileUp className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{isId ? 'Buka Arsip .vzchat' : 'Open .vzchat Archive'}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="lobby-create-chat-room-btn"
            onClick={onCreateChatRoom}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{isId ? 'Buat Chat Room Baru' : 'Create New Chat Room'}</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] self-start">
          {(
            [
              { id: 'all' as const, label: isId ? 'Semua Room' : 'All Rooms' },
              { id: 'owned' as const, label: isId ? 'Room Saya' : 'My Rooms' },
              { id: 'invited' as const, label: isId ? 'Diundang' : 'Invited' },
            ]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setScope(item.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                scope === item.id
                  ? 'bg-white dark:bg-[#1C202B] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isId ? 'Cari Chat Room atau #kanal...' : 'Search Chat Rooms or #channels...'}
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
          />
        </div>
      </div>

      {/* Rooms Grid */}
      {filteredRooms.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-10 text-center space-y-3">
          <MessageSquare className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {isId ? 'Belum ada Chat Room yang cocok' : 'No matching Chat Rooms yet'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {isId
                ? 'Mulai ruang obrolan tim baru, tambahkan kanal seperti #diskusi-umum atau #publikasi, lalu undang rekan melalui tautan atau email SSO.'
                : 'Start a new team room, create channels like #general or #updates, and invite teammates via link or SSO email.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateChatRoom}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isId ? 'Buat Chat Room Pertama' : 'Create First Chat Room'}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredRooms.map((room) => {
            const channels = room.chatData?.channels || [];
            const totalMessages = channels.reduce((sum, ch) => sum + ch.messages.length, 0);
            const liveCount = activeCollaborators[room.id] || 0;
            const isScoped = Boolean(room.chatData?.scopedAccess?.isChannelRestricted);
            const owned = isOwnedRoom(room);
            const participantCount =
              1 +
              (room.sharing?.allowedEmails?.length || 0) +
              Object.values(room.sharing?.channelShares || {}).reduce(
                (acc, pol) => acc + (pol.allowedEmails?.length || 0),
                0
              );

            return (
              <div
                key={room.id}
                data-testid={`chat-room-card-${room.id}`}
                className="rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-5 flex flex-col justify-between gap-4 hover:border-blue-400 dark:hover:border-blue-500/60 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenChatRoom(room)}
                        className="text-left font-display text-base font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 truncate block w-full cursor-pointer"
                      >
                        {room.title}
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{owned ? (isId ? 'Room Anda' : 'Your Room') : room.ownerName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {channels.length > 0
                            ? `${channels.length} ${isId ? 'kanal' : 'channels'}`
                            : isId
                            ? 'Siap dibuka'
                            : 'Ready'}
                        </span>
                        {totalMessages > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {totalMessages} {isId ? 'pesan' : 'msgs'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {liveCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        {liveCount} online
                      </span>
                    )}
                  </div>

                  {/* Channel list preview */}
                  {channels.length > 0 && (
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300 font-mono">
                      {channels.slice(0, 4).map((ch) => (
                        <span key={ch.id} className="inline-flex items-center gap-0.5 truncate max-w-[140px]">
                          <Hash className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">{ch.name.replace(/^#/, '')}</span>
                        </span>
                      ))}
                      {channels.length > 4 && (
                        <span className="text-slate-400">+{channels.length - 4}</span>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-[#1E232D]">
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Users className="w-3 h-3" />
                      {isScoped
                        ? isId
                          ? 'Akses Khusus Kanal'
                          : 'Channel-Only Access'
                        : `${participantCount} ${isId ? 'akses' : 'members'}`}
                    </span>
                    <span className="font-mono tabular-nums">
                      {new Date(room.updatedAt).toLocaleDateString(isId ? 'id-ID' : 'en-US', {
                        day: '2-digit',
                        month: 'short',
                      })}
                    </span>
                  </div>
                </div>

                {/* Card Actions */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenChatRoom(room)}
                    className="flex-1 px-3 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-blue-600 dark:hover:bg-blue-500 dark:hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <span>{isId ? 'Masuk Room' : 'Enter Room'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onShareChatRoom(room)}
                    title={isId ? 'Undang & Bagikan Room / Kanal' : 'Invite & Share Room / Channel'}
                    className="p-2 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={exportingId === room.id}
                    onClick={() => void handleQuickExport(room)}
                    title={isId ? 'Ekspor Arsip .vzchat' : 'Export .vzchat Archive'}
                    className="p-2 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:border-sky-500 hover:text-sky-600 dark:hover:text-sky-400 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  {owned && (
                    <button
                      type="button"
                      onClick={() => onDeleteChatRoom(room)}
                      title={isId ? 'Hapus Chat Room' : 'Delete Chat Room'}
                      className="p-2 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-400 hover:border-rose-500 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
