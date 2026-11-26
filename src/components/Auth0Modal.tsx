import { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, LogOut, ShieldCheck, X } from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type { Auth0PublicConfig, AuthUser, Language } from '../types/desk';

interface Auth0ModalProps {
  isOpen: boolean;
  lang: Language;
  user: AuthUser;
  isSignedIn: boolean;
  auth0Authenticated: boolean;
  authLoading: boolean;
  auth0Error: string | null;
  auth0Config: Auth0PublicConfig;
  onClose: () => void;
  onActivateWorkspaceSession: (name: string, email: string) => Promise<AuthUser>;
  onLoginWithAuth0: () => Promise<void>;
  onSignOut: () => void;
}

const GALBAY_SERVICES = [
  { name: 'VZ Desk (17 Apps)', host: 'desk.vz.gay + *.vz.gay' },
  { name: 'VZ View (UGC SEO)', host: 'view.vz.gay + pub.vz.gay' },
  { name: 'VZ Mail', host: 'mail.vz.gay' },
  { name: 'VZ Links', host: 'links.vz.gay (imy.li)' },
  { name: 'VZ Files', host: 'files.vz.gay' },
];

export function Auth0Modal({
  isOpen,
  lang,
  user,
  isSignedIn,
  auth0Authenticated,
  authLoading,
  auth0Error,
  auth0Config,
  onClose,
  onActivateWorkspaceSession,
  onLoginWithAuth0,
  onSignOut,
}: Auth0ModalProps) {
  const t = DESK_COPY[lang].auth;
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(user.name);
    setEmail(user.email);
  }, [user.email, user.name]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onActivateWorkspaceSession(name, email);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save session');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth0-modal-title"
        className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between shrink-0">
          <div>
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

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="p-3 rounded-lg bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20 text-xs text-blue-900 dark:text-blue-200 leading-relaxed">
            {t.localAccountNote}
          </div>

          {/* Primary Auth0 SSO (accounts.vz.gay) Sign-In / Verified Session Block */}
          <div className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  {lang === 'id'
                    ? 'Autentikasi Resmi Galbay SSO (accounts.vz.gay)'
                    : 'Official Galbay SSO Authentication (accounts.vz.gay)'}
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {auth0Authenticated
                    ? lang === 'id'
                      ? `Masuk sebagai ${user.email}`
                      : `Signed in as ${user.email}`
                    : lang === 'id'
                      ? 'Masuk dengan akun SSO Galbay untuk sinkronisasi lintas mail.vz.gay, links.vz.gay, dan files.vz.gay.'
                      : 'Sign in with your Galbay SSO account for cross-service sync across mail.vz.gay, links.vz.gay, and files.vz.gay.'}
                </p>
              </div>
              {auth0Authenticated && (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-mono text-[11px] shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>SSO</span>
                </span>
              )}
            </div>

            {auth0Error && (
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                {auth0Error}
              </div>
            )}

            {auth0Authenticated ? (
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="font-mono text-xs text-slate-600 dark:text-slate-300 truncate">
                  {user.email}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onSignOut();
                    onClose();
                  }}
                  className="py-1.5 px-3 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t.signOut}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={!auth0Config.configured || authLoading}
                onClick={() => void onLoginWithAuth0()}
                className="w-full py-2.5 px-4 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-45 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {authLoading
                    ? lang === 'id'
                      ? 'Memeriksa sesi SSO...'
                      : 'Checking SSO session...'
                    : t.auth0LoginCta}
                </span>
                <ExternalLink className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Local Collaborator Display Profile */}
          {!auth0Authenticated && (
            <form
              onSubmit={handleSave}
              className="pt-2 border-t border-slate-200 dark:border-[#232732] space-y-3.5"
            >
              <div>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {lang === 'id'
                    ? 'Profil Kolaborator Ruang Kerja'
                    : 'Workspace Collaborator Profile'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {lang === 'id'
                    ? 'Atur nama tampilan dan email Anda untuk kursor kolaborasi real-time.'
                    : 'Set your display name and email for real-time collaboration presence.'}
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="collab-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  {t.nameLabel}
                </label>
                <input
                  id="collab-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                />
              </div>

              <div>
                <label
                  htmlFor="collab-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  {t.emailLabel}
                </label>
                <input
                  id="collab-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{t.saveProfile}</span>
                </button>
                {isSignedIn && (
                  <button
                    type="button"
                    onClick={() => {
                      onSignOut();
                      onClose();
                    }}
                    className="py-2.5 px-3.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t.signOut}</span>
                  </button>
                )}
              </div>
            </form>
          )}

          {/* Connected Galbay SSO Services Matrix */}
          <div className="pt-2 border-t border-slate-200 dark:border-[#232732] space-y-2">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {lang === 'id'
                ? 'Layanan Ekosistem vz.gay (1 Akun Galbay SSO)'
                : 'Connected vz.gay Ecosystem Services (1 Galbay SSO Account)'}
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-[#232732] divide-y divide-slate-100 dark:divide-[#1E232D] text-xs">
              {GALBAY_SERVICES.map((svc) => (
                <div key={svc.name} className="px-3 py-2 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-medium text-slate-900 dark:text-white">{svc.name}</span>
                    <span className="ml-2 font-mono text-[11px] text-slate-500">{svc.host}</span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-mono text-[11px]">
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
