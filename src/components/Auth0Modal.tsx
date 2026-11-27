import { useState } from 'react';
import { CheckCircle2, ExternalLink, LogOut, UserPlus, X } from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type { Auth0PublicConfig, AuthUser, Language } from '../types/desk';
import { InAppSsoNotice } from './InAppSsoNotice';

interface Auth0ModalProps {
  isOpen: boolean;
  lang: Language;
  user: AuthUser | null;
  auth0Authenticated: boolean;
  authLoading: boolean;
  auth0Error: string | null;
  auth0Config: Auth0PublicConfig;
  onClose: () => void;
  onLoginWithAuth0: () => Promise<void>;
  onSignupWithAuth0: () => Promise<void>;
  onSignOut: () => void;
}

const GALBAY_SERVICES = [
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
  onClose,
  onLoginWithAuth0,
  onSignupWithAuth0,
  onSignOut,
}: Auth0ModalProps) {
  const t = DESK_COPY[lang].auth;
  const [avatarFailed, setAvatarFailed] = useState(false);

  if (!isOpen) return null;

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
            aria-label="Close SSO Account panel"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {auth0Error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300"
            >
              {auth0Error}
            </div>
          )}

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
                    style={{ backgroundColor: user.color }}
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
                      <span>SSO</span>
                    </span>
                  </div>
                  <div className="font-mono text-xs text-slate-600 dark:text-slate-300 truncate">
                    {user.email}
                  </div>
                  {user.sub && (
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {user.sub}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-[#1E232D] text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono truncate">{auth0Config.domain}</span>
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

          {/* Connected Galbay SSO Services Matrix */}
          <div className="pt-4 border-t border-slate-200 dark:border-[#232732] space-y-2.5">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {lang === 'id'
                ? 'Layanan Ekosistem vz.gay (1 Akun Galbay SSO)'
                : 'Connected vz.gay Ecosystem Services (1 Galbay SSO Account)'}
            </div>
            <div className="divide-y divide-slate-100 dark:divide-[#1E232D] border-t border-b border-slate-200 dark:border-[#232732] text-xs">
              {GALBAY_SERVICES.map((svc) => (
                <div key={svc.name} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-medium text-slate-900 dark:text-white">{svc.name}</span>
                    <span className="ml-2 font-mono text-[11px] text-slate-500">{svc.host}</span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-mono text-[11px] shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>SSO</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
