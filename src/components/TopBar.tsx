import {
  ArrowLeft,
  BrainCircuit,
  ChevronRight,
  Globe,
  History,
  Keyboard,
  Lock,
  Menu,
  Moon,
  Share2,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type { RealtimeStatus } from '../hooks/useRealtimeRoom';
import type {
  AuthUser,
  CollaboratorPresence,
  DeskDocument,
  HostContext,
  Language,
  ThemeMode,
  WorkspaceView,
} from '../types/desk';
import {
  ALL_DESK_DOC_TYPES,
  APP_SUBDOMAIN_MAP,
  CITE_SUBDOMAIN_HOST,
  DESK_HUB_HOST,
  UGC_ALIAS_HOST,
  UGC_CANONICAL_HOST,
} from '../utils/hybridRouter';

interface TopBarProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  hostContext: HostContext;
  onSwitchHost: (hostname: string) => void;
  activeView: WorkspaceView;
  activeDoc: DeskDocument | null;
  onBackHome: () => void;
  onTitleChange: (title: string) => void;
  saveState: 'saved' | 'saving';
  snapshotSavedFlash: boolean;
  realtimeStatus: RealtimeStatus;
  collaborators: CollaboratorPresence[];
  user: AuthUser | null;
  isSignedIn: boolean;
  aiOpen: boolean;
  onToggleAi: () => void;
  activityOpen: boolean;
  onToggleActivity: () => void;
  activityShortcutHint?: string;
  shortcutsHint?: string;
  onOpenShortcuts: () => void;
  onOpenVault: () => void;
  onOpenShare: () => void;
  onOpenAuth: () => void;
  onOpenMobileMenu: () => void;
}

export function TopBar({
  lang,
  onChangeLang,
  theme,
  onChangeTheme,
  hostContext,
  onSwitchHost,
  activeView,
  activeDoc,
  onBackHome,
  onTitleChange,
  saveState,
  snapshotSavedFlash,
  realtimeStatus,
  collaborators,
  user,
  isSignedIn,
  aiOpen,
  onToggleAi,
  activityOpen,
  onToggleActivity,
  activityShortcutHint,
  shortcutsHint,
  onOpenShortcuts,
  onOpenVault,
  onOpenShare,
  onOpenAuth,
  onOpenMobileMenu,
}: TopBarProps) {
  const t = DESK_COPY[lang];
  const isDark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const toggleTheme = () => {
    onChangeTheme(isDark ? 'light' : 'dark');
  };

  const viewLabel =
    activeView === 'suite'
      ? t.nav.suiteHub
      : activeView === 'ecosystem'
      ? t.nav.ecosystemSyncGroup
      : activeView === 'ugc_directory'
      ? t.nav.ugcDirectory
      : activeView === 'legal'
      ? t.nav.legalCenter
      : activeView === 'changelog'
      ? t.nav.changelog
      : activeView === 'vault'
      ? t.nav.anfVault
      : activeView === 'cite'
      ? 'VZ Cite (cite.vz.gay)'
      : activeView === 'moderation'
      ? t.nav.abuseInbox
      : t.nav.allFiles;

  return (
    <header className="min-h-14 pt-safe px-safe w-full max-w-[100vw] overflow-x-hidden sticky top-0 z-30 bg-white/95 dark:bg-[#13161C]/95 backdrop-blur border-b border-slate-200 dark:border-[#232732] px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-3 no-print">
      {/* Zone 1: Mobile Menu / Back Button + Hybrid Host Switcher + Breadcrumb / Document Title */}
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] shrink-0 cursor-pointer"
        >
          <Menu className="w-4 h-4" />
        </button>

        {activeView === 'editor' && activeDoc && (
          <button
            type="button"
            onClick={onBackHome}
            aria-label={lang === 'id' ? 'Kembali ke daftar berkas' : 'Back to files'}
            title={lang === 'id' ? 'Kembali ke daftar berkas' : 'Back to files'}
            className="sm:hidden p-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}

        {/* Hybrid Host Switcher (desk.vz.gay <-> 17 <app>.vz.gay <-> view.vz.gay / pub.vz.gay) */}
        <div className="hidden sm:flex items-center shrink-0">
          <select
            aria-label="Switch active vz.gay subdomain"
            value={hostContext.hostname}
            onChange={(e) => onSwitchHost(e.target.value)}
            className="px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/40 cursor-pointer"
          >
            <option value={DESK_HUB_HOST}>{DESK_HUB_HOST} (Hub)</option>
            <optgroup label="Referensi Akademik & Sitasi">
              <option value={CITE_SUBDOMAIN_HOST}>
                {CITE_SUBDOMAIN_HOST} (VZ Cite · Mendeley)
              </option>
            </optgroup>
            <optgroup label="17 Subdomain Aplikasi">
              {ALL_DESK_DOC_TYPES.map((dt) => (
                <option key={dt} value={APP_SUBDOMAIN_MAP[dt]}>
                  {APP_SUBDOMAIN_MAP[dt]}
                </option>
              ))}
            </optgroup>
            <optgroup label="Publikasi UGC (SEO)">
              <option value={UGC_CANONICAL_HOST}>{UGC_CANONICAL_HOST} (Kanonis)</option>
              <option value={UGC_ALIAS_HOST}>{UGC_ALIAS_HOST} (Alias)</option>
            </optgroup>
          </select>
        </div>

        {activeView !== 'editor' && (
          <button
            type="button"
            onClick={onBackHome}
            className="sm:hidden text-xs font-mono font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            {hostContext.hostname}
          </button>
        )}

        {activeView === 'editor' && activeDoc ? (
          <>
            <ChevronRight className="hidden sm:block w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              aria-label="Document title"
              value={activeDoc.title}
              onChange={(e) => onTitleChange(e.target.value)}
              className="min-w-0 w-full flex-1 max-w-md bg-transparent text-xs sm:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40 rounded px-1.5 py-1 truncate"
            />
          </>
        ) : (
          <>
            <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 shrink-0" />
            <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
              {viewLabel}
            </span>
          </>
        )}
      </div>

      {/* Zone 2: Live Realtime Sync (Only inside active editor on large viewports) */}
      {activeView === 'editor' && activeDoc && (
        <div className="hidden 2xl:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 shrink-0">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span
              className={`w-2 h-2 rounded-full ${
                realtimeStatus === 'connected'
                  ? 'bg-emerald-500'
                  : realtimeStatus === 'connecting'
                  ? 'bg-amber-500'
                  : 'bg-slate-400'
              }`}
              aria-hidden="true"
            />
            <span>
              {realtimeStatus === 'connected'
                ? t.topBar.realtimeLive
                : realtimeStatus === 'connecting'
                ? t.topBar.realtimeSyncing
                : t.topBar.realtimeOffline}
            </span>
          </span>
          <span aria-hidden="true">·</span>
          <span
            className={`tabular-nums whitespace-nowrap ${
              snapshotSavedFlash ? 'text-emerald-600 dark:text-emerald-400 font-medium' : ''
            }`}
          >
            {saveState === 'saving'
              ? t.topBar.saving
              : snapshotSavedFlash
              ? `${t.topBar.snapshotSaved} · v${activeDoc.version}`
              : `v${activeDoc.version}`}
          </span>
          {collaborators.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums whitespace-nowrap">
                {collaborators.length} {t.topBar.collaborators}
              </span>
            </>
          )}
        </div>
      )}

      {/* Zone 3: Functional Controls & Auth0 Account (Compact & zero-overflow on mobile) */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {activeView === 'editor' && activeDoc && (
          <>
            <button
              type="button"
              onClick={onOpenShare}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              {activeDoc.sharing.visibility === 'published' ? (
                <Globe className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Share2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{t.topBar.share}</span>
            </button>

            <button
              type="button"
              onClick={onOpenVault}
              title={t.topBar.vault}
              aria-label={t.topBar.vault}
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">.anf</span>
            </button>

            <button
              type="button"
              onClick={onToggleActivity}
              aria-pressed={activityOpen}
              aria-label={t.topBar.activity}
              title={
                activityShortcutHint
                  ? `${t.topBar.activity} (${activityShortcutHint})`
                  : t.topBar.activity
              }
              className={`inline-flex items-center gap-1.5 p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activityOpen
                  ? 'bg-slate-900 dark:bg-white border-slate-900 dark:border-white text-white dark:text-slate-900'
                  : 'border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">{t.topBar.activity}</span>
            </button>

            <button
              type="button"
              onClick={onToggleAi}
              aria-pressed={aiOpen}
              aria-label={t.topBar.aiThink}
              className={`inline-flex items-center gap-1.5 p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                aiOpen
                  ? 'bg-slate-900 dark:bg-white border-slate-900 dark:border-white text-white dark:text-slate-900'
                  : 'border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <BrainCircuit className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{t.topBar.aiThink}</span>
            </button>
          </>
        )}

        {activeView !== 'editor' && activeView !== 'vault' && (
          <button
            type="button"
            onClick={onOpenVault}
            title={t.topBar.vault}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>.anf</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenShortcuts}
          aria-label={t.topBar.shortcuts}
          title={shortcutsHint ? `${t.topBar.shortcuts} (${shortcutsHint})` : t.topBar.shortcuts}
          className="hidden sm:inline-flex p-2 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer"
        >
          <Keyboard className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => onChangeLang(lang === 'id' ? 'en' : 'id')}
          aria-label="Toggle language"
          className={`${
            activeView === 'editor' ? 'hidden sm:inline-flex' : 'inline-flex'
          } px-2 sm:px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-mono font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer whitespace-nowrap`}
        >
          {lang.toUpperCase()}
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? t.topBar.themeLight : t.topBar.themeDark}
          className={`${
            activeView === 'editor' ? 'hidden sm:inline-flex' : 'inline-flex'
          } p-1.5 sm:p-2 rounded-lg border border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] transition-colors cursor-pointer`}
        >
          {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={onOpenAuth}
          aria-label={isSignedIn && user ? user.name : t.topBar.authSignIn}
          className="inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
        >
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline max-w-[140px] truncate">
            {isSignedIn && user ? user.name : t.topBar.authSignIn}
          </span>
        </button>
      </div>
    </header>
  );
}
