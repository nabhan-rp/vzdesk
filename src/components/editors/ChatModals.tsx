import { useState } from 'react';
import {
  AtSign,
  Bell,
  BellOff,
  Check,
  Crown,
  Database,
  EyeOff,
  Forward,
  Hash,
  Lock,
  Plus,
  Shield,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type {
  ChatChannel,
  ChatChannelMassMentionRule,
  ChatChannelNotificationRule,
  ChatMassMentionPolicy,
  ChatMessage,
  ChatNotificationTriggerMode,
  ChatRbacPolicy,
  ChatRoleTier,
  ChatUserNotificationSettings,
  Language,
} from '../../types/desk';
import {
  type ChatMentionCandidate,
  canUserManageRoomRbac,
  getChatRoleLabel,
  playChatNotificationChime,
} from '../../utils/chatNotificationEngine';

export function ChatNotificationSettingsModal({
  isOpen,
  lang,
  roomTitle,
  channels,
  settings,
  onUpdateSettings,
  onNotify,
  onClose,
}: {
  isOpen: boolean;
  lang: Language;
  roomTitle: string;
  channels: ChatChannel[];
  settings: ChatUserNotificationSettings;
  onUpdateSettings: (patch: Partial<ChatUserNotificationSettings>) => void;
  onNotify?: (msg: string) => void;
  onClose: () => void;
}) {
  const isId = lang === 'id';
  const [browserPermState, setBrowserPermState] = useState<string>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return window.Notification.permission;
  });

  if (!isOpen) return null;

  const handleToggleMasterEnabled = (nextEnabled: boolean) => {
    onUpdateSettings({ enabled: nextEnabled });
    onNotify?.(
      nextEnabled
        ? isId
          ? 'Notifikasi VZ Chat diaktifkan dan disinkronkan ke database.'
          : 'VZ Chat notifications enabled and synced to database.'
        : isId
        ? 'Notifikasi VZ Chat dinonaktifkan.'
        : 'VZ Chat notifications disabled.'
    );
  };

  /**
   * CRITICAL OPT-IN GATE:
   * `Notification.requestPermission()` is ONLY invoked here inside a direct user click
   * on the Browser Notification toggle — never automatically on page load!
   */
  const handleToggleBrowserNotifications = async () => {
    const nextVal = !settings.browserNotifications;
    if (!nextVal) {
      onUpdateSettings({ browserNotifications: false });
      return;
    }

    if (typeof window === 'undefined' || !('Notification' in window)) {
      onUpdateSettings({ enabled: true, browserNotifications: true });
      onNotify?.(
        isId
          ? 'Notifikasi aplikasi diaktifkan (Browser ini tidak mendukung Web Notification API).'
          : 'In-app notifications enabled (Web Notification API not supported in this browser).'
      );
      return;
    }

    let currentPerm = window.Notification.permission;
    if (currentPerm === 'default') {
      try {
        currentPerm = await window.Notification.requestPermission();
      } catch {
        currentPerm = window.Notification.permission;
      }
    }
    setBrowserPermState(currentPerm);

    if (currentPerm === 'denied') {
      onUpdateSettings({ browserNotifications: false });
      onNotify?.(
        isId
          ? 'Izin notifikasi ditolak oleh pengaturan browser Anda. Silakan izinkan melalui ikon kunci di bilah alamat browser.'
          : 'Notification permission is blocked by your browser settings.'
      );
      return;
    }

    onUpdateSettings({ enabled: true, browserNotifications: true });
    onNotify?.(
      isId
        ? 'Notifikasi browser/OS berhasil diaktifkan untuk VZ Chat.'
        : 'Browser/OS notifications enabled for VZ Chat.'
    );
  };

  const handleSendTestNotification = () => {
    if (settings.soundEnabled) {
      playChatNotificationChime();
    }
    const previewBody = settings.hideMessagePreview
      ? isId
        ? `Pesan baru diterima di #umum (${roomTitle}). Isi pesan disembunyikan untuk privasi.`
        : `New message received in #umum (${roomTitle}). Message preview hidden for privacy.`
      : isId
      ? `Ini adalah uji coba notifikasi VZ Chat pada ruang "${roomTitle}".`
      : `This is a VZ Chat test notification for room "${roomTitle}".`;

    if (
      settings.browserNotifications &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      window.Notification.permission === 'granted'
    ) {
      try {
        new window.Notification(`VZ Chat · ${roomTitle}`, {
          body: previewBody,
          tag: 'vz-chat-test',
        });
      } catch {
        // Fallback to in-app toast
      }
    }
    onNotify?.(previewBody);
  };

  const setChannelRule = (channelId: string, rule: ChatChannelNotificationRule) => {
    onUpdateSettings({
      channelRules: {
        ...settings.channelRules,
        [channelId]: rule,
      },
    });
  };

  const triggerOptions: Array<{
    id: ChatNotificationTriggerMode;
    titleId: string;
    titleEn: string;
    descId: string;
    descEn: string;
  }> = [
    {
      id: 'all',
      titleId: 'Semua Pesan Baru',
      titleEn: 'All New Messages',
      descId: 'Beri tahu setiap ada pesan baru yang masuk di kanal aktif.',
      descEn: 'Notify on every new message posted in active channels.',
    },
    {
      id: 'mentions',
      titleId: 'Hanya Sebut @Mention',
      titleEn: 'Only @Mentions',
      descId: 'Hanya beri tahu saat @nama, @email, atau @semua disebut.',
      descEn: 'Only notify when your @name, @email, or @all is mentioned.',
    },
    {
      id: 'muted',
      titleId: 'Bisukan Semua',
      titleEn: 'Mute All',
      descId: 'Senyapkan suara dan pop-up di seluruh kanal kecuali diatur khusus.',
      descEn: 'Silence sounds and pop-ups across channels unless overridden.',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isId ? 'Pengaturan Notifikasi VZ Chat' : 'VZ Chat Notification Settings'}
      data-testid="chat-notification-settings-modal"
    >
      <div className="w-full max-w-xl max-h-[88dvh] flex flex-col rounded-2xl border border-slate-200 dark:border-[#2A303E] bg-white dark:bg-[#141821] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {isId ? 'Pengaturan Notifikasi VZ Chat' : 'VZ Chat Notification Settings'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {roomTitle} · chat.vz.gay & desk.vz.gay
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isId ? 'Tutup pengaturan notifikasi' : 'Close notification settings'}
            data-testid="chat-notif-close-btn"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2433] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* Opt-In Privacy & DB Sync Guarantee Banner */}
          <div
            data-testid="chat-notif-optin-banner"
            className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 flex items-start gap-2.5"
          >
            <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-[11px] text-emerald-900 dark:text-emerald-200 leading-relaxed">
              <div className="font-semibold">
                {isId
                  ? 'Prinsip Privasi Opt-In & Sinkronisasi Database Lintas Perangkat'
                  : 'Opt-In Privacy Principle & Cross-Device Database Sync'}
              </div>
              <div>
                {isId
                  ? 'Secara default, chat.vz.gay maupun desk.vz.gay tidak pernah meminta izin notifikasi browser saat halaman dibuka. Izin hanya diminta ketika Anda mengaktifkan opsi Notifikasi Browser di bawah. Preferensi ini disimpan di database akun Anda.'
                  : 'By default, neither chat.vz.gay nor desk.vz.gay requests browser notification permission on page load. Permission is only requested when you explicitly enable Browser Notifications below. Preferences sync via the database.'}
              </div>
            </div>
          </div>

          {/* Master Toggle */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-[#232732] bg-slate-50/70 dark:bg-[#10131B] flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="font-semibold text-slate-900 dark:text-white text-xs">
                {isId
                  ? 'Aktifkan Notifikasi untuk Ruang Chat Ini'
                  : 'Enable Notifications for This Chat Room'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {isId
                  ? 'Default: Nonaktif. Nyalakan untuk menerima peringatan pesan baru dan sebutan @mention.'
                  : 'Default: Off. Turn on to receive new message and @mention alerts.'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.enabled}
              data-testid="chat-notif-master-toggle"
              onClick={() => handleToggleMasterEnabled(!settings.enabled)}
              className={`px-3 py-1.5 rounded-lg font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
                settings.enabled
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#191E2A] text-slate-700 dark:text-slate-200 hover:bg-slate-100'
              }`}
            >
              {settings.enabled ? (
                <>
                  <Bell className="w-3.5 h-3.5" />
                  <span>{isId ? 'Aktif' : 'Enabled'}</span>
                </>
              ) : (
                <>
                  <BellOff className="w-3.5 h-3.5" />
                  <span>{isId ? 'Nonaktif (Default)' : 'Disabled (Default)'}</span>
                </>
              )}
            </button>
          </div>

          {/* Trigger Mode Selector */}
          <div className="space-y-2">
            <label className="block font-semibold text-slate-800 dark:text-slate-200">
              {isId ? 'Mode Pemicu Notifikasi Default' : 'Default Notification Trigger Mode'}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {triggerOptions.map((opt) => {
                const active = settings.triggerMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`chat-notif-trigger-${opt.id}`}
                    onClick={() => onUpdateSettings({ triggerMode: opt.id })}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/15'
                        : 'border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#191E2B]'
                    }`}
                  >
                    <div className="font-bold text-slate-900 dark:text-white text-xs">
                      {isId ? opt.titleId : opt.titleEn}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                      {isId ? opt.descId : opt.descEn}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Alert Channels & Privacy Switches */}
          <div className="space-y-2">
            <label className="block font-semibold text-slate-800 dark:text-slate-200">
              {isId ? 'Saluran Peringatan & Opsi Privasi' : 'Alert Channels & Privacy Options'}
            </label>
            <div className="rounded-xl border border-slate-200 dark:border-[#232732] divide-y divide-slate-200 dark:divide-[#232732]">
              {/* 1. Browser / OS Notification (Web Notification API) */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <span>
                      {isId
                        ? 'Notifikasi Browser / Sistem Operasi (Web Notification API)'
                        : 'Browser / OS Notifications (Web Notification API)'}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      ·{' '}
                      {browserPermState === 'granted'
                        ? isId
                          ? 'Izin: Diizinkan'
                          : 'Permission: Granted'
                        : browserPermState === 'denied'
                        ? isId
                          ? 'Izin: Diblokir'
                          : 'Permission: Blocked'
                        : isId
                        ? 'Belum meminta izin browser'
                        : 'Permission not requested yet'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isId
                      ? 'Mengeklik tombol ini akan meminta izin notifikasi kepada browser Anda.'
                      : 'Clicking this toggle requests notification permission from your browser.'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.browserNotifications}
                  onChange={() => void handleToggleBrowserNotifications()}
                  data-testid="chat-notif-browser-toggle"
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer shrink-0"
                />
              </div>

              {/* 2. Sound Effect & Unread Badge */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>
                      {isId
                        ? 'Efek Suara Pendek saat Pesan Masuk'
                        : 'Short Sound Chime on Incoming Message'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isId
                      ? 'Bunyikan nada lembut saat pesan yang memenuhi kriteria masuk.'
                      : 'Play a subtle chime when a matching message arrives.'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.soundEnabled}
                  onChange={(e) => onUpdateSettings({ soundEnabled: e.target.checked })}
                  data-testid="chat-notif-sound-toggle"
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer shrink-0"
                />
              </div>

              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {isId
                      ? 'Lencana Pesan Belum Dibaca (Unread Badge) di Daftar Kanal'
                      : 'Unread Message Badge on Channel List'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isId
                      ? 'Tampilkan penghitung angka pesan baru pada kanal yang belum dibuka.'
                      : 'Show unread message counter on inactive channels.'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.unreadBadgeEnabled}
                  onChange={(e) => onUpdateSettings({ unreadBadgeEnabled: e.target.checked })}
                  data-testid="chat-notif-unread-toggle"
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer shrink-0"
                />
              </div>

              {/* 3. Privacy Option: Hide Message Content in Lockscreen / Pop-up */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <EyeOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>
                      {isId
                        ? 'Privasi: Sembunyikan Isi Pesan di Layar Kunci / Pop-up'
                        : 'Privacy: Hide Message Content on Lockscreen / Pop-up'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isId
                      ? 'Pop-up notifikasi hanya menampilkan nama kanal tanpa membocorkan teks atau pengirim pesan.'
                      : 'Notifications only show the channel name without exposing message text or sender.'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.hideMessagePreview}
                  onChange={(e) => onUpdateSettings({ hideMessagePreview: e.target.checked })}
                  data-testid="chat-notif-privacy-toggle"
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer shrink-0"
                />
              </div>
            </div>
          </div>

          {/* Per-Channel Notification Rules */}
          <div className="space-y-2">
            <label className="block font-semibold text-slate-800 dark:text-slate-200">
              {isId
                ? `Aturan Notifikasi Per Kanal (${channels.length} Kanal)`
                : `Per-Channel Notification Rules (${channels.length} Channels)`}
            </label>
            <div className="rounded-xl border border-slate-200 dark:border-[#232732] divide-y divide-slate-200 dark:divide-[#232732]">
              {channels.map((ch) => {
                const rule = settings.channelRules?.[ch.id] || 'default';
                return (
                  <div
                    key={ch.id}
                    data-testid={`chat-notif-channel-row-${ch.id}`}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex items-center gap-1.5">
                      <Hash className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {ch.name.replace(/^#/, '')}
                      </span>
                      <span className="text-[11px] text-slate-400 truncate hidden sm:inline">
                        · {ch.topic}
                      </span>
                    </div>
                    <select
                      aria-label={
                        isId
                          ? `Aturan notifikasi untuk kanal ${ch.name}`
                          : `Notification rule for channel ${ch.name}`
                      }
                      data-testid={`chat-notif-channel-select-${ch.id}`}
                      value={rule}
                      onChange={(e) =>
                        setChannelRule(ch.id, e.target.value as ChatChannelNotificationRule)
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#2A303E] bg-white dark:bg-[#0E1117] text-xs text-slate-800 dark:text-slate-200 shrink-0"
                    >
                      <option value="default">
                        {isId ? 'Ikuti Default Ruang' : 'Follow Room Default'}
                      </option>
                      <option value="all">
                        {isId ? 'Semua Pesan Baru' : 'All New Messages'}
                      </option>
                      <option value="mentions">
                        {isId ? 'Hanya @Mention' : 'Only @Mentions'}
                      </option>
                      <option value="muted">{isId ? 'Bisukan Kanal Ini' : 'Mute Channel'}</option>
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-[#232732] bg-slate-50/70 dark:bg-[#10131B] flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            data-testid="chat-notif-test-btn"
            onClick={handleSendTestNotification}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#2A303E] bg-white dark:bg-[#191E2A] text-slate-700 dark:text-slate-200 hover:bg-slate-100 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>{isId ? 'Uji Notifikasi Sekarang' : 'Send Test Notification'}</span>
          </button>
          <button
            type="button"
            data-testid="chat-notif-done-btn"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{isId ? 'Selesai & Simpan' : 'Done & Save'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function ChatShareMessageModal({
  isOpen,
  lang,
  roomTitle,
  sourceChannel,
  message,
  channels,
  canPostInChannel,
  onConfirmShare,
  onClose,
}: {
  isOpen: boolean;
  lang: Language;
  roomTitle: string;
  sourceChannel: ChatChannel | null;
  message: ChatMessage | null;
  channels: ChatChannel[];
  canPostInChannel: (channelId: string) => boolean;
  onConfirmShare: (targetChannelId: string, comment: string) => void;
  onClose: () => void;
}) {
  const isId = lang === 'id';
  const postableChannels = channels.filter((c) => canPostInChannel(c.id));
  const defaultTargetId =
    postableChannels.find((c) => c.id !== sourceChannel?.id)?.id ||
    postableChannels[0]?.id ||
    '';

  const [targetChannelId, setTargetChannelId] = useState<string>(defaultTargetId);
  const [comment, setComment] = useState<string>('');

  if (!isOpen || !sourceChannel || !message) return null;

  const effectiveTargetId = postableChannels.some((c) => c.id === targetChannelId)
    ? targetChannelId
    : defaultTargetId;
  const selectedChannel = postableChannels.find((c) => c.id === effectiveTargetId);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={
        isId
          ? 'Bagikan Pesan ke Kanal Lain (Ruang Chat Ini)'
          : 'Share Message to Another Channel (This Room)'
      }
      data-testid="chat-share-message-modal"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#2A303E] bg-white dark:bg-[#141821] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Forward className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {isId ? 'Bagikan Pesan Antar Kanal' : 'Share Message Across Channels'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isId
                  ? `Hanya di dalam ruang chat "${roomTitle}"`
                  : `Strictly within chat room "${roomTitle}"`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isId ? 'Tutup dialog bagikan pesan' : 'Close share message dialog'}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Scope notice */}
          <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#10131B] border border-slate-200 dark:border-[#232732] flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
            <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              {isId
                ? 'Pesan terenkripsi ini hanya dapat dibagikan antar kanal di dalam 1 ruang chat yang sama.'
                : 'This encrypted message can only be shared across channels within this same chat room.'}
            </span>
          </div>

          {/* Source Message Preview */}
          <div className="p-3 rounded-xl border border-slate-200 dark:border-[#232732] bg-slate-50/60 dark:bg-[#0E1117] space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {message.senderName} · {sourceChannel.name}
              </span>
              <span className="font-mono tabular-nums">
                {new Date(message.sentAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
            <div className="text-xs text-slate-700 dark:text-slate-200 line-clamp-3">
              {message.text ||
                (isId ? '[Lampiran Gambar/Berkas]' : '[Image/File Attachment]')}
            </div>
          </div>

          {/* Target Channel Selector (Within This Room Only) */}
          <div className="space-y-1.5">
            <label className="block font-semibold text-slate-800 dark:text-slate-200">
              {isId
                ? 'Pilih Kanal Tujuan (Dalam Ruang Chat Ini)'
                : 'Select Target Channel (In This Room)'}
            </label>
            {postableChannels.length === 0 ? (
              <div className="p-3 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs">
                {isId
                  ? 'Tidak ada kanal dengan izin kirim di ruang chat ini.'
                  : 'No channels with post permission in this chat room.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-1.5 max-h-40 overflow-y-auto">
                {postableChannels.map((ch) => {
                  const isActive = ch.id === effectiveTargetId;
                  const isSame = ch.id === sourceChannel.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      data-testid={`chat-share-target-channel-${ch.id}`}
                      onClick={() => setTargetChannelId(ch.id)}
                      className={`px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isActive
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold'
                          : 'border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#191E2A]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Hash className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{ch.name.replace(/^#/, '')}</span>
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {isSame
                          ? isId
                            ? 'Kanal saat ini'
                            : 'Current channel'
                          : ch.topic}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Optional Comment */}
          <div className="space-y-1.5">
            <label className="block font-semibold text-slate-800 dark:text-slate-200">
              {isId ? 'Catatan Pengantar (Opsional)' : 'Introductory Note (Optional)'}
            </label>
            <input
              type="text"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              data-testid="chat-share-comment-input"
              placeholder={
                isId
                  ? 'Tambahkan keterangan saat membagikan ke kanal tujuan...'
                  : 'Add a note when sharing to target channel...'
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#2A303E] bg-white dark:bg-[#0E1117] text-xs text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-[#232732] bg-slate-50/70 dark:bg-[#10131B] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#2A303E] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
          >
            {isId ? 'Batal' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={!selectedChannel}
            data-testid="chat-share-confirm-btn"
            onClick={() => {
              if (!selectedChannel) return;
              onConfirmShare(selectedChannel.id, comment);
            }}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Forward className="w-3.5 h-3.5" />
            <span>
              {isId
                ? `Bagikan ke ${selectedChannel?.name || 'Kanal'}`
                : `Share to ${selectedChannel?.name || 'Channel'}`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function ChatMentionAutocompletePopover({
  isOpen,
  lang,
  query,
  candidates,
  activeIndex,
  onSelect,
  onHoverIndex,
  onClose,
}: {
  isOpen: boolean;
  lang: Language;
  query: string;
  candidates: ChatMentionCandidate[];
  activeIndex: number;
  onSelect: (candidate: ChatMentionCandidate) => void;
  onHoverIndex?: (index: number) => void;
  onClose: () => void;
}) {
  const isId = lang === 'id';
  if (!isOpen) return null;

  return (
    <div
      role="listbox"
      aria-label={isId ? 'Daftar saran @mention' : '@mention suggestions'}
      data-testid="chat-mention-popover"
      className="w-full max-w-md rounded-xl border border-slate-200 dark:border-[#2A303E] bg-white dark:bg-[#141821] shadow-xl overflow-hidden"
    >
      <div className="px-3 py-1.5 border-b border-slate-200 dark:border-[#232732] bg-slate-50/80 dark:bg-[#10131B] flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
          <AtSign className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <span>
            {query
              ? isId
                ? `Sebut "@${query}"`
                : `Mention "@${query}"`
              : isId
              ? 'Sebut Anggota atau Kanal'
              : 'Mention Member or Channel'}
          </span>
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label={isId ? 'Tutup saran mention' : 'Close mention suggestions'}
          className="p-0.5 rounded hover:bg-slate-200/70 dark:hover:bg-[#1E2433] cursor-pointer"
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      {candidates.length === 0 ? (
        <div className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
          {isId
            ? `Tidak ada peserta yang cocok dengan "@${query}". Anda tetap dapat mengetik @nama atau @email secara manual.`
            : `No participants match "@${query}". You can still type @name or @email manually.`}
        </div>
      ) : (
        <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1E232D]">
          {candidates.map((cand, idx) => {
            const isHighlighted = idx === activeIndex;
            const isRestricted = Boolean(cand.restricted);
            return (
              <button
                key={cand.id}
                type="button"
                role="option"
                aria-selected={isHighlighted}
                aria-disabled={isRestricted}
                disabled={isRestricted}
                data-testid={`chat-mention-option-${cand.handle}`}
                onMouseEnter={() => onHoverIndex?.(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  if (!isRestricted) onSelect(cand);
                }}
                className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors ${
                  isRestricted
                    ? 'opacity-55 cursor-not-allowed bg-slate-50/60 dark:bg-[#10131B]'
                    : isHighlighted
                    ? 'bg-blue-50 dark:bg-blue-500/15 cursor-pointer'
                    : 'hover:bg-slate-50 dark:hover:bg-[#191E2A] cursor-pointer'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                    {cand.kind === 'broadcast' ? (
                      <Users className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    ) : cand.role === 'owner' ? (
                      <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    ) : cand.role === 'room_admin' || cand.role === 'channel_admin' ? (
                      <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    ) : (
                      <AtSign className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                    <span className="truncate">{cand.displayName}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {cand.subtitle}
                  </div>
                </div>
                <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400 shrink-0">
                  {isRestricted
                    ? isId
                      ? 'Khusus Admin'
                      : 'Admins Only'
                    : cand.insertText}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const SIMPLE_EMAIL_CHECK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ChatRbacAdminModal({
  isOpen,
  lang,
  roomTitle,
  ownerName,
  ownerEmail,
  channels,
  activeChannelId,
  policy,
  callerEmail,
  callerRoomRole,
  knownEmails,
  onUpdatePolicy,
  onNotify,
  onClose,
}: {
  isOpen: boolean;
  lang: Language;
  roomTitle: string;
  ownerName?: string;
  ownerEmail?: string;
  channels: ChatChannel[];
  activeChannelId?: string;
  policy: ChatRbacPolicy;
  callerEmail?: string;
  callerRoomRole: ChatRoleTier;
  knownEmails: string[];
  onUpdatePolicy: (patch: Partial<ChatRbacPolicy>) => void;
  onNotify?: (msg: string) => void;
  onClose: () => void;
}) {
  const isId = lang === 'id';
  const [roomAdminInput, setRoomAdminInput] = useState('');
  const [selectedChannelId, setSelectedChannelId] = useState<string>(
    activeChannelId || channels[0]?.id || ''
  );
  const [channelAdminInput, setChannelAdminInput] = useState('');

  if (!isOpen) return null;

  const canManageRoom = canUserManageRoomRbac(callerRoomRole);
  const effectiveChannelId = channels.some((c) => c.id === selectedChannelId)
    ? selectedChannelId
    : activeChannelId || channels[0]?.id || '';
  const selectedChannel = channels.find((c) => c.id === effectiveChannelId) || null;
  const callerEmailNorm = (callerEmail || '').trim().toLowerCase();
  const isCallerChannelAdmin = (chId: string) =>
    Boolean(callerEmailNorm) &&
    (policy.channelAdminEmailsByChannel[chId] || []).includes(callerEmailNorm);

  const selectedChannelAdmins = effectiveChannelId
    ? policy.channelAdminEmailsByChannel[effectiveChannelId] || []
    : [];

  const handleAddRoomAdmin = (emailRaw: string) => {
    if (!canManageRoom) return;
    const email = emailRaw.trim().toLowerCase();
    if (!SIMPLE_EMAIL_CHECK.test(email)) {
      onNotify?.(
        isId ? 'Masukkan alamat email SSO yang valid.' : 'Please enter a valid SSO email address.'
      );
      return;
    }
    if (policy.roomAdminEmails.includes(email)) {
      setRoomAdminInput('');
      return;
    }
    onUpdatePolicy({
      roomAdminEmails: [...policy.roomAdminEmails, email],
    });
    setRoomAdminInput('');
    onNotify?.(
      isId
        ? `${email} ditetapkan sebagai Admin Ruangan.`
        : `${email} assigned as Room Admin.`
    );
  };

  const handleRemoveRoomAdmin = (email: string) => {
    if (!canManageRoom) return;
    onUpdatePolicy({
      roomAdminEmails: policy.roomAdminEmails.filter((e) => e !== email),
    });
  };

  const handleAddChannelAdmin = (emailRaw: string) => {
    if (!canManageRoom || !effectiveChannelId) return;
    const email = emailRaw.trim().toLowerCase();
    if (!SIMPLE_EMAIL_CHECK.test(email)) {
      onNotify?.(
        isId ? 'Masukkan alamat email SSO yang valid.' : 'Please enter a valid SSO email address.'
      );
      return;
    }
    if (selectedChannelAdmins.includes(email)) {
      setChannelAdminInput('');
      return;
    }
    onUpdatePolicy({
      channelAdminEmailsByChannel: {
        ...policy.channelAdminEmailsByChannel,
        [effectiveChannelId]: [...selectedChannelAdmins, email],
      },
    });
    setChannelAdminInput('');
    onNotify?.(
      isId
        ? `${email} ditetapkan sebagai Admin Kanal ${selectedChannel?.name || ''}.`
        : `${email} assigned as Channel Admin for ${selectedChannel?.name || ''}.`
    );
  };

  const handleRemoveChannelAdmin = (email: string) => {
    if (!canManageRoom || !effectiveChannelId) return;
    onUpdatePolicy({
      channelAdminEmailsByChannel: {
        ...policy.channelAdminEmailsByChannel,
        [effectiveChannelId]: selectedChannelAdmins.filter((e) => e !== email),
      },
    });
  };

  const handleSetGlobalMassPolicy = (next: ChatMassMentionPolicy) => {
    if (!canManageRoom) return;
    onUpdatePolicy({ massMentionPolicy: next });
    onNotify?.(
      next === 'admins_only'
        ? isId
          ? 'Aturan @semua/@all diubah ke Khusus Pemilik & Admin.'
          : '@all/@here policy set to Owner & Admins only.'
        : isId
        ? 'Aturan @semua/@all dibuka untuk semua anggota ruang.'
        : '@all/@here policy opened to all room members.'
    );
  };

  const handleSetChannelMassPolicy = (channelId: string, next: ChatChannelMassMentionRule) => {
    if (!canManageRoom && !isCallerChannelAdmin(channelId)) return;
    onUpdatePolicy({
      channelMassMentionPolicy: {
        ...policy.channelMassMentionPolicy,
        [channelId]: next,
      },
    });
  };

  const quickRoomCandidates = knownEmails.filter(
    (e) =>
      e !== (ownerEmail || '').trim().toLowerCase() &&
      !policy.roomAdminEmails.includes(e)
  );
  const quickChannelCandidates = knownEmails.filter(
    (e) =>
      e !== (ownerEmail || '').trim().toLowerCase() &&
      !selectedChannelAdmins.includes(e)
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isId ? 'Peran Admin RBAC & Kebijakan @Mention' : 'Admin RBAC Roles & @Mention Policy'}
      data-testid="chat-rbac-modal"
    >
      <div className="w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-2xl border border-slate-200 dark:border-[#2A303E] bg-white dark:bg-[#141821] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {isId
                  ? 'Peran Admin Ruangan, Admin Kanal & Aturan @Mention'
                  : 'Room Admin, Channel Admin & @Mention Policy'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {roomTitle} · {isId ? 'Peran Anda:' : 'Your role:'}{' '}
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {getChatRoleLabel(callerRoomRole, lang)}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isId ? 'Tutup dialog peran admin' : 'Close admin roles dialog'}
            data-testid="chat-rbac-close-btn"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2433] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* Role Hierarchy Explanation */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-[#232732] bg-slate-50/70 dark:bg-[#10131B] space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
            <div className="font-semibold text-slate-900 dark:text-white">
              {isId
                ? 'Hierarki Peran VZ Chat (Model Komunitas / Server / Teams)'
                : 'VZ Chat Role Hierarchy (Community / Server / Teams Model)'}
            </div>
            <div>
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                {isId ? 'Pemilik Ruang:' : 'Room Owner:'}
              </span>{' '}
              {ownerName || ownerEmail || (isId ? 'Pembuat ruang' : 'Room creator')} —{' '}
              {isId
                ? 'kendali penuh atas seluruh ruang, admin, dan kebijakan.'
                : 'full control over the room, admins, and policies.'}
            </div>
            <div>
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                {isId ? 'Admin Ruangan:' : 'Room Admin:'}
              </span>{' '}
              {isId
                ? 'mengelola semua kanal, menunjuk Admin Kanal, memoderasi pesan, dan mengatur izin @semua global.'
                : 'manages all channels, assigns Channel Admins, moderates messages, and sets global @all policy.'}
            </div>
            <div>
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                {isId ? 'Admin Kanal:' : 'Channel Admin:'}
              </span>{' '}
              {isId
                ? 'memoderasi pesan, mengatur aturan @semua, dan mengirim @semua khusus pada kanal yang dikelolanya.'
                : 'moderates messages, manages @all rules, and triggers @all within assigned channels.'}
            </div>
          </div>

          {/* 1. Mass Mention Policy (@semua / @all / @here) */}
          <div className="space-y-2">
            <label className="block font-semibold text-slate-900 dark:text-white">
              {isId
                ? 'Kebijakan Sebutan Massal (@semua, @all, @everyone, @here)'
                : 'Mass Mention Policy (@semua, @all, @everyone, @here)'}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={!canManageRoom}
                data-testid="chat-rbac-mass-all"
                onClick={() => handleSetGlobalMassPolicy('all_members')}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  policy.massMentionPolicy === 'all_members'
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/15'
                    : 'border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#191E2B]'
                } ${!canManageRoom ? 'opacity-65 cursor-not-allowed' : 'cursor-pointer'}`}
              >
                <div className="font-bold text-slate-900 dark:text-white text-xs">
                  {isId ? 'Semua Anggota Ruang Obrolan' : 'All Room Members'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {isId
                    ? 'Seluruh anggota (termasuk kolaborator) dapat menyebut @semua / @all / @here.'
                    : 'Every member and collaborator can use @all / @semua / @here.'}
                </div>
              </button>

              <button
                type="button"
                disabled={!canManageRoom}
                data-testid="chat-rbac-mass-admins"
                onClick={() => handleSetGlobalMassPolicy('admins_only')}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  policy.massMentionPolicy === 'admins_only'
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/15'
                    : 'border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#191E2B]'
                } ${!canManageRoom ? 'opacity-65 cursor-not-allowed' : 'cursor-pointer'}`}
              >
                <div className="font-bold text-slate-900 dark:text-white text-xs">
                  {isId
                    ? 'Hanya Pemilik Ruang, Admin Ruangan & Admin Kanal'
                    : 'Room Owner, Room Admins & Channel Admins Only'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {isId
                    ? 'Anggota biasa hanya dapat menyebut individu (@nama / @email); @semua diblokir.'
                    : 'Regular members can only mention individuals; @all / @here is blocked.'}
                </div>
              </button>
            </div>
          </div>

          {/* 2. Room Admins (Admin Ruangan) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="font-semibold text-slate-900 dark:text-white">
                {isId
                  ? `Admin Ruangan (${policy.roomAdminEmails.length})`
                  : `Room Admins (${policy.roomAdminEmails.length})`}
              </label>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {isId ? 'Berlaku di seluruh kanal ruang ini' : 'Applies across all channels'}
              </span>
            </div>

            {canManageRoom && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <input
                    type="email"
                    value={roomAdminInput}
                    onChange={(e) => setRoomAdminInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddRoomAdmin(roomAdminInput);
                      }
                    }}
                    data-testid="chat-rbac-room-admin-input"
                    placeholder={
                      isId
                        ? 'Tambah email SSO Admin Ruangan (cth. ketua@vz.gay)...'
                        : 'Add Room Admin SSO email...'
                    }
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#2A303E] bg-white dark:bg-[#0E1117] text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    data-testid="chat-rbac-room-admin-add-btn"
                    onClick={() => handleAddRoomAdmin(roomAdminInput)}
                    className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{isId ? 'Tambah' : 'Add'}</span>
                  </button>
                </div>
                {quickRoomCandidates.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    <span>{isId ? 'Pilih cepat:' : 'Quick add:'}</span>
                    {quickRoomCandidates.slice(0, 5).map((email) => (
                      <button
                        key={email}
                        type="button"
                        onClick={() => handleAddRoomAdmin(email)}
                        className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-[#2A303E] hover:border-blue-500 text-slate-700 dark:text-slate-200 font-mono text-[10px] cursor-pointer"
                      >
                        + {email}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="rounded-xl border border-slate-200 dark:border-[#232732] divide-y divide-slate-200 dark:divide-[#232732]">
              {policy.roomAdminEmails.length === 0 ? (
                <div className="px-3.5 py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {isId
                    ? 'Belum ada Admin Ruangan tambahan. Pemilik Ruang otomatis memegang hak penuh.'
                    : 'No additional Room Admins yet. The Room Owner holds full permissions.'}
                </div>
              ) : (
                policy.roomAdminEmails.map((email) => (
                  <div
                    key={email}
                    data-testid={`chat-rbac-room-admin-row-${email}`}
                    className="px-3.5 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span className="font-mono text-xs text-slate-800 dark:text-slate-100 truncate">
                        {email}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        · {isId ? 'Admin Ruangan' : 'Room Admin'}
                      </span>
                    </div>
                    {canManageRoom && (
                      <button
                        type="button"
                        onClick={() => handleRemoveRoomAdmin(email)}
                        aria-label={isId ? `Cabut Admin Ruangan ${email}` : `Remove Room Admin ${email}`}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* 3. Channel Admins (Admin Kanal) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-semibold text-slate-900 dark:text-white">
                {isId ? 'Admin Kanal (Khusus Per Kanal)' : 'Channel Admins (Per-Channel)'}
              </label>
              <select
                value={effectiveChannelId}
                onChange={(e) => setSelectedChannelId(e.target.value)}
                data-testid="chat-rbac-channel-selector"
                aria-label={isId ? 'Pilih kanal untuk mengelola Admin Kanal' : 'Select channel for Channel Admins'}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#2A303E] bg-white dark:bg-[#0E1117] text-xs font-mono text-slate-800 dark:text-slate-200"
              >
                {channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name}
                  </option>
                ))}
              </select>
            </div>

            {canManageRoom && selectedChannel && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <input
                    type="email"
                    value={channelAdminInput}
                    onChange={(e) => setChannelAdminInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddChannelAdmin(channelAdminInput);
                      }
                    }}
                    data-testid="chat-rbac-channel-admin-input"
                    placeholder={
                      isId
                        ? `Tambah email SSO Admin Kanal ${selectedChannel.name}...`
                        : `Add Channel Admin SSO email for ${selectedChannel.name}...`
                    }
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#2A303E] bg-white dark:bg-[#0E1117] text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    data-testid="chat-rbac-channel-admin-add-btn"
                    onClick={() => handleAddChannelAdmin(channelAdminInput)}
                    className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isId ? 'Tetapkan' : 'Assign'}</span>
                  </button>
                </div>
                {quickChannelCandidates.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    <span>{isId ? 'Pilih cepat:' : 'Quick assign:'}</span>
                    {quickChannelCandidates.slice(0, 5).map((email) => (
                      <button
                        key={email}
                        type="button"
                        onClick={() => handleAddChannelAdmin(email)}
                        className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-[#2A303E] hover:border-blue-500 text-slate-700 dark:text-slate-200 font-mono text-[10px] cursor-pointer"
                      >
                        + {email}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="rounded-xl border border-slate-200 dark:border-[#232732] divide-y divide-slate-200 dark:divide-[#232732]">
              {selectedChannelAdmins.length === 0 ? (
                <div className="px-3.5 py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {isId
                    ? `Belum ada Admin Kanal khusus di ${selectedChannel?.name || 'kanal ini'}.`
                    : `No dedicated Channel Admins in ${selectedChannel?.name || 'this channel'} yet.`}
                </div>
              ) : (
                selectedChannelAdmins.map((email) => (
                  <div
                    key={email}
                    data-testid={`chat-rbac-channel-admin-row-${email}`}
                    className="px-3.5 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <Hash className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-mono text-xs text-slate-800 dark:text-slate-100 truncate">
                        {email}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        · {isId ? `Admin ${selectedChannel?.name}` : `${selectedChannel?.name} Admin`}
                      </span>
                    </div>
                    {canManageRoom && (
                      <button
                        type="button"
                        onClick={() => handleRemoveChannelAdmin(email)}
                        aria-label={isId ? `Cabut Admin Kanal ${email}` : `Remove Channel Admin ${email}`}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* 4. Per-Channel @semua Policy Overrides */}
          <div className="space-y-2">
            <label className="block font-semibold text-slate-900 dark:text-white">
              {isId
                ? `Aturan @semua / @all Per Kanal (${channels.length} Kanal)`
                : `Per-Channel @all / @here Policy (${channels.length} Channels)`}
            </label>
            <div className="rounded-xl border border-slate-200 dark:border-[#232732] divide-y divide-slate-200 dark:divide-[#232732]">
              {channels.map((ch) => {
                const rule = policy.channelMassMentionPolicy?.[ch.id] || 'default';
                const canEditThisChannel = canManageRoom || isCallerChannelAdmin(ch.id);
                return (
                  <div
                    key={ch.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex items-center gap-1.5">
                      <Hash className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {ch.name.replace(/^#/, '')}
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono">
                        · {(policy.channelAdminEmailsByChannel[ch.id] || []).length}{' '}
                        {isId ? 'admin kanal' : 'channel admin'}
                      </span>
                    </div>
                    <select
                      disabled={!canEditThisChannel}
                      aria-label={
                        isId
                          ? `Kebijakan @semua untuk kanal ${ch.name}`
                          : `@all policy for channel ${ch.name}`
                      }
                      data-testid={`chat-rbac-channel-mass-select-${ch.id}`}
                      value={rule}
                      onChange={(e) =>
                        handleSetChannelMassPolicy(
                          ch.id,
                          e.target.value as ChatChannelMassMentionRule
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#2A303E] bg-white dark:bg-[#0E1117] text-xs text-slate-800 dark:text-slate-200 disabled:opacity-55 shrink-0"
                    >
                      <option value="default">
                        {isId ? 'Ikuti Default Ruang' : 'Follow Room Default'}
                      </option>
                      <option value="all_members">
                        {isId ? 'Semua Anggota' : 'All Members'}
                      </option>
                      <option value="admins_only">
                        {isId ? 'Hanya Pemilik & Admin' : 'Owner & Admins Only'}
                      </option>
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-[#232732] bg-slate-50/70 dark:bg-[#10131B] flex items-center justify-end gap-2">
          <button
            type="button"
            data-testid="chat-rbac-done-btn"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{isId ? 'Selesai & Simpan' : 'Done & Save'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
