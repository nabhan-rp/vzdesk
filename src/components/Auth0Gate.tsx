import { AlertCircle, ArrowRight, Loader2, Moon, ShieldCheck, Sun, UserPlus } from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type { Auth0PublicConfig, HostContext, Language, LegalTab, ThemeMode } from '../types/desk';
import { InAppBrowserBanner } from './InAppBrowserBanner';
import { InAppSsoNotice } from './InAppSsoNotice';

interface Auth0GateProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  hostContext: HostContext;
  auth0Config: Auth0PublicConfig;
  authLoading: boolean;
  auth0Error: string | null;
  onLogin: () => Promise<void>;
  onSignup: () => Promise<void>;
  onOpenLegal: (tab: LegalTab) => void;
  onOpenChangelog: () => void;
}

const CONNECTED_ECOSYSTEM_HOSTS = [
  'desk.vz.gay',
  'data.vz.gay',
  'mail.vz.gay',
  'links.vz.gay',
  'files.vz.gay',
  'view.vz.gay',
];

export function Auth0Gate({
  lang,
  onChangeLang,
  theme,
  onChangeTheme,
  hostContext,
  auth0Config,
  authLoading,
  auth0Error,
  onLogin,
  onSignup,
  onOpenLegal,
  onOpenChangelog,
}: Auth0GateProps) {
  const t = DESK_COPY[lang];
  const isDark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const toggleTheme = () => onChangeTheme(isDark ? 'light' : 'dark');

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-slate-100">
      <InAppBrowserBanner lang={lang} />

      {/* Minimal Top Bar */}
      <header className="min-h-14 pt-safe px-safe border-b border-slate-200 dark:border-[#232732] bg-white/95 dark:bg-[#13161C]/95 px-4 sm:px-8 flex items-center justify-between gap-4 sm:gap-6">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-base font-semibold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            VZ Desk
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
            /
          </span>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
            {hostContext.hostname}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onChangeLang(lang === 'id' ? 'en' : 'id')}
            aria-label="Toggle language"
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-mono font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer whitespace-nowrap"
          >
            {lang.toUpperCase()}
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? t.topBar.themeLight : t.topBar.themeDark}
            className="p-2 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </header>

      {/* Centered Single-Elevation SSO Gate */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] p-6 sm:p-8">
          <div className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300">
            <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {auth0Config.domain || 'accounts.vz.gay'}
            </span>
          </div>

          <h1
            className="mt-4 font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white leading-snug"
            style={{ textWrap: 'balance' }}
          >
            {t.auth.gateTitle}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {t.auth.gateSubtitle}
          </p>

          {auth0Error && (
            <div
              role="alert"
              className="mt-5 p-3.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200 leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="font-semibold">
                  {lang === 'id' ? 'Autentikasi Auth0 gagal' : 'Auth0 authentication error'}
                </div>
                <p className="mt-0.5 break-words">{auth0Error}</p>
              </div>
            </div>
          )}

          {authLoading ? (
            <div className="mt-6 py-8 flex flex-col items-center justify-center gap-3 border-y border-slate-100 dark:border-[#1E232D]">
              <Loader2 className="w-5 h-5 text-blue-600 dark:text-blue-400 animate-spin" />
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.auth.checkingSession}
              </span>
            </div>
          ) : (
            <div className="mt-6 space-y-2.5">
              <button
                type="button"
                disabled={!auth0Config.configured}
                onClick={() => void onLogin()}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#13161C] cursor-pointer whitespace-nowrap"
              >
                <span>{t.auth.auth0LoginCta}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                disabled={!auth0Config.configured}
                onClick={() => void onSignup()}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#1C202B] disabled:opacity-45 text-slate-800 dark:text-slate-200 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/50 cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4 shrink-0" />
                <span>{t.auth.auth0SignupCta}</span>
              </button>

              <InAppSsoNotice lang={lang} />

              {!auth0Config.configured && (
                <p className="pt-1 text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
                  {lang === 'id'
                    ? 'Konfigurasi klien Auth0 belum aktif pada server ini. Pastikan domain dan Client ID aplikasi SPA telah terpasang.'
                    : 'Auth0 client configuration is not active on this server yet. Ensure the SPA domain and Client ID are configured.'}
                </p>
              )}
            </div>
          )}

          {/* Quiet Ecosystem Context */}
          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-[#232732]">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.auth.localAccountNote}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {CONNECTED_ECOSYSTEM_HOSTS.map((host, idx) => (
                <span key={host} className="inline-flex items-center gap-2">
                  <span>{host}</span>
                  {idx < CONNECTED_ECOSYSTEM_HOSTS.length - 1 && (
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>
                  )}
                </span>
              ))}
            </div>
          </div>
        </div>
      </main>

      {/* Quiet Public Legal & Changelog Footer */}
      <footer className="py-4 pb-safe px-safe px-4 sm:px-8 border-t border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
        <span>{t.footer.copyrightPrefix}</span>
        <nav className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => onOpenLegal('terms')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            {t.footer.termsLink}
          </button>
          <button
            type="button"
            onClick={() => onOpenLegal('privacy')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            {t.footer.privacyLink}
          </button>
          <button
            type="button"
            onClick={() => onOpenLegal('abuse')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            {t.footer.abuseLink}
          </button>
          <button
            type="button"
            onClick={onOpenChangelog}
            className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            {t.footer.changelogLink}
          </button>
        </nav>
      </footer>
    </div>
  );
}
