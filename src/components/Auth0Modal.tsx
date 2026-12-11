import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  LogOut,
  Search,
  ShieldBan,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type { Auth0PublicConfig, AuthUser, Language, UserBlockRecord } from '../types/desk';
import { InAppSsoNotice } from './InAppSsoNotice';

interface Auth0ModalProps {
  isOpen: boolean;
  lang: Language;
  user: AuthUser | null;
  auth0Authenticated: boolean;
  authLoading: boolean;
  auth0Error: string | null;
  auth0Config: Auth0PublicConfig;
  blockedUsers?: UserBlockRecord[];
  blocksLoading?: boolean;
  onBlockUser?: (email: string, options?: { name?: string; reason?: string }) => Promise<unknown>;
  onUnblockUser?: (emailOrId: string) => Promise<unknown>;
  onClose: () => void;
  onLoginWithAuth0: () => Promise<void>;
  onSignupWithAuth0: () => Promise<void>;
  onSignOut: () => void;
}

const ECOSYSTEM_SERVICES = [
  { name: 'Akun Saya', host: 'myaccount.vz.gay', href: 'https://myaccount.vz.gay' },
  { name: 'VZ Desk (17 Apps)', host: 'desk.vz.gay + *.vz.gay' },
  { name: 'VZ View (UGC SEO)', host: 'view.vz.gay + pub.vz.gay' },
  { name: 'VZ Mail', host: 'mail.vz.gay' },
  { name: 'VZ Links', host: 'links.vz.gay (imy.li)' },
  { name: 'VZ Files', host: 'files.vz.gay' },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VZ';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Auth0Modal({
  isOpen,
  lang,
  user,
  auth0Authenticated,
  authLoading,
  auth0Error,
  auth0Config,
  blockedUsers = [],
  blocksLoading = false,
  onBlockUser,
  onUnblockUser,
  onClose,
  onLoginWithAuth0,
  onSignupWithAuth0,
  onSignOut,
}: Auth0ModalProps) {
  const t = DESK_COPY[lang].auth;
  const isId = lang === 'id';
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [activeTab, setActiveTab] = useState<'account' | 'blocks'>('account');
  const [blockEmailInput, setBlockEmailInput] = useState('');
  const [blockReasonInput, setBlockReasonInput] = useState('');
  const [blockSearch, setBlockSearch] = useState('');
  const [blockBusy, setBlockBusy] = useState(false);
  const [unblockingId, setUnblockingId] = useState<string | null>(null);
  const [blockFeedback, setBlockFeedback] = useState<{ kind: 'error' | 'success'; text: string } | null>(
    null
  );

  const filteredBlocks = useMemo(() => {
    const q = blockSearch.trim().toLowerCase();
    if (!q) return blockedUsers;
    return blockedUsers.filter(
      (b) =>
        b.blockedEmail.toLowerCase().includes(q) ||
        (b.blockedName || '').toLowerCase().includes(q) ||
        (b.reason || '').toLowerCase().includes(q)
    );
  }, [blockedUsers, blockSearch]);

  if (!isOpen) return null;

  const handleManualBlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onBlockUser) return;
    const email = blockEmailInput.trim().toLowerCase();
    if (!email) {
      setBlockFeedback({
        kind: 'error',
        text: isId ? 'Masukkan alamat email Akun VZ yang ingin diblokir.' : 'Enter a VZ Account email address to block.',
      });
      return;
    }
    setBlockBusy(true);
    setBlockFeedback(null);
    try {
      await onBlockUser(email, { reason: blockReasonInput.trim() || undefined });
      setBlockEmailInput('');
      setBlockReasonInput('');
      setBlockFeedback({
        kind: 'success',
        text: isId
          ? `Akun ${email} berhasil diblokir penuh.`
          : `Account ${email} has been blocked.`,
      });
    } catch (err) {
      setBlockFeedback({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : isId
            ? 'Gagal memblokir akun.'
            : 'Failed to block account.',
      });
    } finally {
      setBlockBusy(false);
    }
  };

  const handleUnblock = async (entry: UserBlockRecord) => {
    if (!onUnblockUser) return;
    setUnblockingId(entry.id);
    setBlockFeedback(null);
    try {
      await onUnblockUser(entry.blockedEmail);
      setBlockFeedback({
        kind: 'success',
        text: isId
          ? `Blokir untuk ${entry.blockedEmail} dibuka.`
          : `Unblocked ${entry.blockedEmail}.`,
      });
    } catch (err) {
      setBlockFeedback({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : isId
            ? 'Gagal membuka blokir.'
            : 'Failed to unblock account.',
      });
    } finally {
      setUnblockingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth0-modal-title"
        className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between shrink-0">
          <div className="min-w-0">
            <h2
              id="auth0-modal-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-white"
            >
              {t.title}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{t.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isId ? 'Tutup panel Akun VZ' : 'Close VZ Account panel'}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {auth0Authenticated && user && onBlockUser && (
          <div className="px-5 pt-3 border-b border-slate-200 dark:border-[#232732] flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="auth-modal-tab-account"
              onClick={() => setActiveTab('account')}
              className={`pb-2.5 px-1 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                activeTab === 'account'
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isId ? 'Akun VZ' : 'VZ Account'}
            </button>
            <button
              type="button"
              data-testid="auth-modal-tab-blocks"
              onClick={() => setActiveTab('blocks')}
              className={`pb-2.5 px-1 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'blocks'
                  ? 'border-rose-600 text-rose-600 dark:text-rose-400'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ShieldBan className="w-3.5 h-3.5" />
              <span>{isId ? 'Daftar Blokir' : 'Blocked Accounts'}</span>
              <span className="font-mono text-[11px] tabular-nums">({blockedUsers.length})</span>
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {auth0Error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300"
            >
              {auth0Error}
            </div>
          )}

          {auth0Authenticated && user && activeTab === 'blocks' ? (
            <div data-testid="blocked-users-panel" className="space-y-4">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  {isId ? 'Daftar Akun Diblokir (Blokir Penuh)' : 'Blocked Accounts (Full Block)'}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isId
                    ? 'Akun yang diblokir tidak dapat membagikan berkas baru kepada Anda, pesan VZ Chat dan berkas mereka disembunyikan dari tampilan Anda, serta tidak dapat mengomentari atau menyunting tautan Anda.'
                    : 'Blocked accounts cannot share new files with you, their VZ Chat messages and files are hidden from your view, and they cannot comment on or edit your shared links.'}
                </p>
              </div>

              <form
                onSubmit={(e) => void handleManualBlockSubmit(e)}
                className="p-3.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="email"
                    required
                    value={blockEmailInput}
                    onChange={(e) => setBlockEmailInput(e.target.value)}
                    placeholder={isId ? 'Email Akun VZ yang diblokir...' : 'VZ Account email to block...'}
                    className="px-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-600/40"
                  />
                  <input
                    type="text"
                    maxLength={240}
                    value={blockReasonInput}
                    onChange={(e) => setBlockReasonInput(e.target.value)}
                    placeholder={isId ? 'Catatan pribadi (opsional)' : 'Personal note (optional)'}
                    className="px-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-600/40"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={blockBusy || !blockEmailInput.trim()}
                    className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShieldBan className="w-3.5 h-3.5" />
                    <span>
                      {blockBusy
                        ? isId
                          ? 'Memblokir...'
                          : 'Blocking...'
                        : isId
                        ? 'Blokir Akun'
                        : 'Block Account'}
                    </span>
                  </button>
                </div>
              </form>

              {blockFeedback && (
                <div
                  role="status"
                  className={`p-2.5 rounded-lg border text-xs ${
                    blockFeedback.kind === 'error'
                      ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
                      : 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {blockFeedback.text}
                </div>
              )}

              {blockedUsers.length > 0 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={blockSearch}
                    onChange={(e) => setBlockSearch(e.target.value)}
                    placeholder={isId ? 'Cari email atau catatan blokir...' : 'Filter blocked accounts...'}
                    className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                  />
                </div>
              )}

              {blocksLoading ? (
                <div className="py-8 text-center text-xs font-mono text-slate-500">
                  {isId ? 'Memuat daftar blokir...' : 'Loading blocked accounts...'}
                </div>
              ) : filteredBlocks.length === 0 ? (
                <div className="p-6 rounded-lg border border-slate-200 dark:border-[#232732] text-center space-y-1.5">
                  <ShieldCheck className="w-6 h-6 mx-auto text-emerald-600 dark:text-emerald-400" />
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {blockedUsers.length === 0
                      ? isId
                        ? 'Belum ada akun yang diblokir'
                        : 'No blocked accounts'
                      : isId
                      ? 'Tidak ada hasil yang cocok'
                      : 'No matching blocked accounts'}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isId
                      ? 'Anda dapat memblokir email Akun VZ dari formulir di atas, daftar Dibagikan ke Saya, VZ Chat, atau VZ Contacts.'
                      : 'You can block VZ Account emails above or from Shared With Me, VZ Chat, and VZ Contacts.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-[#1E232D] border-t border-b border-slate-200 dark:border-[#232732]">
                  {filteredBlocks.map((entry) => (
                    <div
                      key={entry.id}
                      data-testid={`blocked-user-row-${entry.blockedEmail}`}
                      className="py-3 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {entry.blockedEmail}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                          {entry.blockedName && <span>{entry.blockedName}</span>}
                          {entry.blockedName && <span aria-hidden="true">·</span>}
                          <span className="font-mono tabular-nums">
                            {new Date(entry.createdAt).toLocaleDateString(
                              isId ? 'id-ID' : 'en-US',
                              { year: 'numeric', month: 'short', day: 'numeric' }
                            )}
                          </span>
                        </div>
                        {entry.reason && (
                          <div className="text-[11px] text-slate-600 dark:text-slate-300">
                            {entry.reason}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={unblockingId === entry.id}
                        onClick={() => void handleUnblock(entry)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] disabled:opacity-50 shrink-0 cursor-pointer"
                      >
                        {unblockingId === entry.id
                          ? isId
                            ? 'Membuka...'
                            : 'Unblocking...'
                          : isId
                          ? 'Buka Blokir'
                          : 'Unblock'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              {auth0Authenticated && user ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-3.5">
                    {user.picture && !avatarFailed ? (
                      <img
                        src={user.picture}
                        alt={user.name}
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarFailed(true)}
                        className="w-11 h-11 rounded-full object-cover border border-slate-200 dark:border-[#232732] shrink-0"
                      />
                    ) : (
                      <div
                        className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-semibold text-white shrink-0"
                        style={{ backgroundColor: user.color || '#2563EB' }}
                      >
                        {getInitials(user.name)}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {user.name}
                        </span>
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-mono text-[11px] shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{isId ? 'Akun VZ' : 'VZ Account'}</span>
                        </span>
                      </div>
                      <div className="font-mono text-xs text-slate-600 dark:text-slate-300 truncate">
                        {user.email}
                      </div>
                      {user.vzMail && user.vzMail.toLowerCase() !== user.email.toLowerCase() && (
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {user.vzMail}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-slate-100 dark:border-[#1E232D] text-xs">
                    <a
                      href={auth0Config.myAccountUrl || 'https://myaccount.vz.gay'}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="auth-modal-myaccount-link"
                      className="py-1.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors shrink-0 whitespace-nowrap"
                    >
                      <span>{isId ? 'Kelola Akun VZ' : 'Manage VZ Account'}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        onSignOut();
                        onClose();
                      }}
                      className="py-1.5 px-3 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{t.signOut}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {t.localAccountNote}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={!auth0Config.configured || authLoading}
                      onClick={() => void onLoginWithAuth0()}
                      className="py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <span>{authLoading ? t.checkingSession : t.auth0LoginCta}</span>
                      <ExternalLink className="w-4 h-4 shrink-0" />
                    </button>
                    <button
                      type="button"
                      disabled={!auth0Config.configured || authLoading}
                      onClick={() => void onSignupWithAuth0()}
                      className="py-2.5 px-4 rounded-lg border border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#1C202B] disabled:opacity-45 text-slate-800 dark:text-slate-200 text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <UserPlus className="w-4 h-4 shrink-0" />
                      <span>{t.auth0SignupCta}</span>
                    </button>
                  </div>
                  <InAppSsoNotice lang={lang} />
                </div>
              )}

              {/* Connected vz.gay Ecosystem Services Matrix */}
              <div className="pt-4 border-t border-slate-200 dark:border-[#232732] space-y-2.5">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {isId
                    ? 'Layanan Ekosistem vz.gay (1 Akun VZ)'
                    : 'Connected vz.gay Ecosystem Services (1 VZ Account)'}
                </div>
                <div className="divide-y divide-slate-100 dark:divide-[#1E232D] border-t border-b border-slate-200 dark:border-[#232732] text-xs">
                  {ECOSYSTEM_SERVICES.map((svc) => (
                    <div key={svc.name} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        {svc.href ? (
                          <a
                            href={svc.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            {svc.name}
                          </a>
                        ) : (
                          <span className="font-medium text-slate-900 dark:text-white">{svc.name}</span>
                        )}
                        <span className="ml-2 font-mono text-[11px] text-slate-500">{svc.host}</span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-mono text-[11px] shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isId ? 'Aktif' : 'Active'}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
