import { useState, type RefObject } from 'react';
import {
  Copy,
  EyeOff,
  Globe,
  Lock,
  Plus,
  Search,
  Share2,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import { VZ_DESK_SUITE_APPS } from '../data/suiteApps';
import { BUILT_IN_TEMPLATES, type BuiltInTemplate } from '../data/templatesGallery';
import type {
  DeskDocType,
  DeskDocument,
  HostContext,
  Language,
  VzDeskGroupId,
} from '../types/desk';
import { ServiceIcon } from './ServiceIcon';

interface WorkspaceHomeProps {
  lang: Language;
  hostContext: HostContext;
  documents: DeskDocument[];
  loading: boolean;
  filter: 'all' | 'starred' | DeskDocType;
  searchQuery: string;
  activeCollaborators: Record<string, number>;
  onFilterChange: (next: 'all' | 'starred' | DeskDocType) => void;
  onSearchChange: (q: string) => void;
  onCreateDocument: (type: DeskDocType) => void;
  onCreateFromTemplate?: (type: DeskDocType, title: string, payload: Partial<DeskDocument>) => void;
  onOpenDocument: (doc: DeskDocument) => void;
  onOpenShareModal: (doc: DeskDocument) => void;
  onToggleStar: (doc: DeskDocument) => void;
  onDuplicateDocument: (doc: DeskDocument) => void;
  onDeleteDocument: (doc: DeskDocument) => void;
  onOpenVaultDecrypt: () => void;
  onSwitchHost: (hostname: string) => void;
  searchInputRef?: RefObject<HTMLInputElement | null>;
}

const APP_ICON_MAP: Record<DeskDocType, string> = Object.fromEntries(
  VZ_DESK_SUITE_APPS.map((a) => [a.docType, a.iconName])
) as Record<DeskDocType, string>;

const LAUNCH_CATEGORIES: { id: VzDeskGroupId; labelId: string; labelEn: string }[] = [
  { id: 'documents_publishing', labelId: 'Dokumen & Publikasi (6)', labelEn: 'Docs & Publishing (6)' },
  { id: 'visual_3d', labelId: 'Visual & 3D (5)', labelEn: 'Visual & 3D (5)' },
  { id: 'analytics_math', labelId: 'Analitik & Math (3)', labelEn: 'Analytics & Math (3)' },
  { id: 'communication', labelId: 'Komunikasi & Tim (3)', labelEn: 'Comms & People (3)' },
];

export function WorkspaceHome({
  lang,
  hostContext,
  documents,
  loading,
  filter,
  searchQuery,
  activeCollaborators,
  onFilterChange,
  onSearchChange,
  onCreateDocument,
  onCreateFromTemplate,
  onOpenDocument,
  onOpenShareModal,
  onToggleStar,
  onDuplicateDocument,
  onDeleteDocument,
  onOpenVaultDecrypt,
  onSwitchHost,
  searchInputRef,
}: WorkspaceHomeProps) {
  const t = DESK_COPY[lang];
  const [launchCategory, setLaunchCategory] = useState<VzDeskGroupId>('documents_publishing');

  const isDedicatedApp = hostContext.mode === 'app' && Boolean(hostContext.appType);
  const dedicatedType = hostContext.appType;
  const dedicatedMeta = dedicatedType ? t.docTypes[dedicatedType] : null;
  const dedicatedAppSpec = dedicatedType
    ? VZ_DESK_SUITE_APPS.find((a) => a.docType === dedicatedType)
    : null;

  const effectiveFilter = isDedicatedApp && filter === 'all' && dedicatedType ? dedicatedType : filter;

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleDocs = documents.filter((doc) => {
    if (effectiveFilter === 'starred' && !doc.starred) return false;
    if (effectiveFilter !== 'all' && effectiveFilter !== 'starred' && doc.type !== effectiveFilter) {
      return false;
    }
    if (!normalizedQuery) return true;
    const hay = `${doc.title} ${doc.folder} ${doc.type} ${t.docTypes[doc.type].domain} ${
      doc.sharing.publish?.slug ?? ''
    }`.toLowerCase();
    return hay.includes(normalizedQuery);
  });

  const publishedCount = documents.filter((d) => d.sharing.visibility === 'published').length;
  const launchApps = VZ_DESK_SUITE_APPS.filter((a) => a.group === launchCategory);
  const visibleTemplates: BuiltInTemplate[] = isDedicatedApp && dedicatedType
    ? BUILT_IN_TEMPLATES.filter((tpl) => tpl.docType === dedicatedType)
    : BUILT_IN_TEMPLATES.filter((tpl) =>
        effectiveFilter !== 'all' && effectiveFilter !== 'starred'
          ? tpl.docType === effectiveFilter
          : true
      ).slice(0, 6);

  const formatUpdated = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const renderAccessCell = (doc: DeskDocument) => {
    const vis = doc.sharing.visibility;
    if (vis === 'published') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
          <Globe className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate max-w-[150px]">
            view.vz.gay/{doc.sharing.publish?.slug || doc.id}
          </span>
        </span>
      );
    }
    if (vis === 'unlisted') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-mono text-amber-700 dark:text-amber-400 whitespace-nowrap">
          <EyeOff className="w-3.5 h-3.5 shrink-0" />
          <span>{t.sharing.badges.unlisted}</span>
        </span>
      );
    }
    if (vis === 'restricted') {
      const emailCount = doc.sharing.allowedEmails.length;
      const groupCount = doc.sharing.allowedGroupIds.length;
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-mono text-blue-700 dark:text-blue-400 whitespace-nowrap">
          <Users className="w-3.5 h-3.5 shrink-0" />
          <span>
            {t.sharing.badges.restricted} ({emailCount + groupCount})
          </span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
        <Lock className="w-3.5 h-3.5 shrink-0" />
        <span>{t.sharing.badges.private}</span>
      </span>
    );
  };

  return (
    <div className="w-full max-w-[1200px] mx-auto px-3.5 sm:px-6 pt-5 sm:pt-10 pb-24 lg:pb-10 space-y-6 sm:space-y-8 overflow-x-hidden">
      {/* Header & Summary Metrics */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="max-w-2xl min-w-0">
          <p className="font-mono text-[11px] sm:text-xs text-blue-600 dark:text-blue-400 truncate">
            {isDedicatedApp && dedicatedMeta
              ? `${dedicatedMeta.domain} · Dedicated Subdomain · Hybrid VZ Desk`
              : 'desk.vz.gay · 17 Hybrid Subdomains · view.vz.gay · Galbay SSO'}
          </p>
          <h1 className="mt-1.5 font-display text-xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
            {isDedicatedApp && dedicatedMeta ? dedicatedMeta.label : t.home.title}
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {isDedicatedApp && dedicatedAppSpec
              ? dedicatedAppSpec.description[lang]
              : t.home.subtitle}
          </p>
        </div>

        <div className="grid grid-cols-3 sm:flex items-center gap-3 sm:gap-6 text-xs text-slate-500 dark:text-slate-400 border-t md:border-t-0 pt-3 md:pt-0 border-slate-200 dark:border-[#232732] shrink-0">
          <div>
            <div className="truncate">{t.home.statTotalFiles}</div>
            <div className="mt-0.5 font-mono text-sm sm:text-base font-semibold text-slate-900 dark:text-white tabular-nums">
              {documents.length}
            </div>
          </div>
          <div>
            <div className="truncate">{t.home.statActiveEditors}</div>
            <div className="mt-0.5 font-mono text-sm sm:text-base font-semibold text-slate-900 dark:text-white tabular-nums">
              17 / 17
            </div>
          </div>
          <div>
            <div className="truncate">{t.home.statEdgeTarget}</div>
            <div className="mt-0.5 font-mono text-sm sm:text-base font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
              {publishedCount} view.vz.gay
            </div>
          </div>
        </div>
      </div>

      {/* Quick Create Strip */}
      {isDedicatedApp && dedicatedType && dedicatedMeta ? (
        <section className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <ServiceIcon name={APP_ICON_MAP[dedicatedType]} className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                {dedicatedMeta.label} ({dedicatedMeta.ext})
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'id'
                  ? `Berkas yang dibuat di ${dedicatedMeta.domain} otomatis sinkron dengan desk.vz.gay.`
                  : `Files created on ${dedicatedMeta.domain} stay synced with desk.vz.gay.`}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onCreateDocument(dedicatedType)}
            className="w-full sm:w-auto justify-center px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>
              {lang === 'id' ? `Buat Berkas ${dedicatedMeta.short}` : `New ${dedicatedMeta.short} File`}
            </span>
          </button>
        </section>
      ) : (
        <section aria-label={t.home.quickCreate} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#161A23] overflow-x-auto no-scrollbar max-w-full">
              {LAUNCH_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setLaunchCategory(cat.id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    launchCategory === cat.id
                      ? 'bg-white dark:bg-[#242A37] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {lang === 'id' ? cat.labelId : cat.labelEn}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onOpenVaultDecrypt}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{t.home.importEnc}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
            {launchApps.map((app) => {
              const meta = t.docTypes[app.docType];
              return (
                <div
                  key={app.id}
                  className="group p-3 sm:p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:border-blue-500 dark:hover:border-blue-500/70 transition-colors flex flex-col justify-between gap-2.5 min-w-0"
                >
                  <button
                    type="button"
                    onClick={() => onCreateDocument(app.docType)}
                    className="text-left cursor-pointer min-w-0"
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#1C202B] text-slate-700 dark:text-slate-200 group-hover:bg-blue-600 group-hover:text-white transition-colors flex items-center justify-center">
                        <ServiceIcon name={app.iconName} className="w-4 h-4" />
                      </div>
                      <Plus className="w-4 h-4 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors" />
                    </div>
                    <div className="mt-2 font-display text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {meta.label}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {meta.ext}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSwitchHost(app.domain)}
                    className="pt-2 border-t border-slate-100 dark:border-[#1E232D] text-left font-mono text-[10px] text-blue-600 dark:text-blue-400 hover:underline truncate cursor-pointer"
                    title={`Buka mode subdomain ${app.domain}`}
                  >
                    {app.domain}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Built-in Templates Gallery (Google Workspace / MS Office / LibreOffice Style) */}
      {visibleTemplates.length > 0 && onCreateFromTemplate && (
        <section aria-label="Templates Gallery" className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="min-w-0">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                {lang === 'id'
                  ? 'Galeri Template Bawaan (Workspace · Office · LibreOffice)'
                  : 'Built-In Templates Gallery (Workspace · Office · LibreOffice)'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'id'
                  ? 'Mulai dokumen instan dengan format standar industri & dukungan unduhan OpenDocument (.odt, .ods, .odp, .odg).'
                  : 'Start instantly with industry templates and OpenDocument (.odt, .ods, .odp, .odg) export support.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
            {visibleTemplates.map((tpl) => {
              const meta = t.docTypes[tpl.docType];
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() =>
                    onCreateFromTemplate(
                      tpl.docType,
                      tpl.name[lang],
                      tpl.payload
                    )
                  }
                  className="group text-left p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:border-blue-500 transition-colors flex items-start justify-between gap-3 cursor-pointer min-w-0"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold">
                        {tpl.badge}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400 truncate">{meta.domain}</span>
                    </div>
                    <div className="font-display text-xs sm:text-sm font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate">
                      {tpl.name[lang]}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                      {tpl.description[lang]}
                    </p>
                  </div>
                  <Plus className="w-4 h-4 text-slate-400 group-hover:text-blue-600 shrink-0 mt-1" />
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Filter Tabs & Live Search */}
      <section aria-label={t.home.recentFiles} className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#161A23] overflow-x-auto no-scrollbar max-w-full">
            {(
              [
                { id: 'all', label: t.home.filterAll },
                { id: 'docs', label: t.docTypes.docs.short },
                { id: 'sheets', label: t.docTypes.sheets.short },
                { id: 'presentations', label: t.docTypes.presentations.short },
                { id: 'flowcharts', label: t.docTypes.flowcharts.short },
                { id: 'draw', label: t.docTypes.draw.short },
                { id: 'ekonometrics', label: t.docTypes.ekonometrics.short },
                { id: 'forms', label: t.docTypes.forms.short },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onFilterChange(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  effectiveFilter === tab.id
                    ? 'bg-white dark:bg-[#242A37] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="search"
              aria-label={t.topBar.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t.topBar.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
            />
          </div>
        </div>

        {/* High-Density Workspace Table */}
        {loading ? (
          <div className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] divide-y divide-slate-100 dark:divide-[#1E232D]">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-12 px-4 flex items-center gap-4">
                <div className="w-6 h-6 rounded bg-slate-200/70 dark:bg-[#1C202B] animate-pulse" />
                <div className="h-3.5 w-48 sm:w-64 rounded bg-slate-200/70 dark:bg-[#1C202B] animate-pulse" />
              </div>
            ))}
          </div>
        ) : visibleDocs.length === 0 ? (
          <div className="p-8 sm:p-10 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-center">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.home.emptyTitle}
            </h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {t.home.emptySubtitle}
            </p>
            <button
              type="button"
              onClick={() => onCreateDocument(dedicatedType || 'docs')}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t.home.emptyCta}</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-hidden sm:overflow-x-auto rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
            <table className="w-full table-fixed sm:table-auto text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#232732] bg-slate-50/70 dark:bg-[#161A23] text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pl-3 sm:pl-4 pr-2 sm:pr-3">{t.home.colTitle}</th>
                  <th className="py-2.5 px-3 hidden sm:table-cell">{t.home.colType}</th>
                  <th className="py-2.5 px-3 hidden md:table-cell">{t.home.colAccess}</th>
                  <th className="py-2.5 px-3 text-right hidden lg:table-cell">{t.home.colUpdated}</th>
                  <th className="py-2.5 pl-2 pr-3 sm:pr-4 text-right w-24 sm:w-auto">{t.home.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D]">
                {visibleDocs.map((doc) => {
                  const peers = activeCollaborators[doc.id] || 0;
                  const meta = t.docTypes[doc.type];
                  return (
                    <tr
                      key={doc.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-[#181C25] transition-colors"
                    >
                      <td className="py-2.5 pl-3 sm:pl-4 pr-2 sm:pr-3 min-w-0">
                        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => onToggleStar(doc)}
                            aria-label={`${t.home.starAction} ${doc.title}`}
                            className={`p-1 rounded hover:bg-slate-200/60 dark:hover:bg-[#242A37] cursor-pointer shrink-0 ${
                              doc.starred
                                ? 'text-amber-500'
                                : 'text-slate-300 dark:text-slate-600 hover:text-amber-500'
                            }`}
                          >
                            <Star className={`w-3.5 h-3.5 ${doc.starred ? 'fill-current' : ''}`} />
                          </button>
                          <div className="w-7 h-7 rounded-md bg-slate-100 dark:bg-[#1C202B] text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                            <ServiceIcon name={APP_ICON_MAP[doc.type]} className="w-3.5 h-3.5" />
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenDocument(doc)}
                            className="text-left min-w-0 flex-1 group cursor-pointer focus-visible:outline-none focus-visible:underline"
                          >
                            <div className="font-medium text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate">
                              {doc.title}
                            </div>
                            <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                              <span className="truncate">{doc.ownerName}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums shrink-0">v{doc.version}</span>
                              {peers > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-emerald-600 dark:text-emerald-400 font-mono tabular-nums shrink-0">
                                    {peers} live
                                  </span>
                                </>
                              )}
                            </div>
                          </button>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 hidden sm:table-cell whitespace-nowrap">
                        <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                          {meta.label}
                        </div>
                        <button
                          type="button"
                          onClick={() => onSwitchHost(meta.domain)}
                          className="font-mono text-[11px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {meta.domain}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 hidden md:table-cell">
                        <button
                          type="button"
                          onClick={() => onOpenShareModal(doc)}
                          className="hover:underline cursor-pointer"
                        >
                          {renderAccessCell(doc)}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 hidden lg:table-cell text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatUpdated(doc.updatedAt)}
                      </td>
                      <td className="py-2.5 pl-1 sm:pl-3 pr-2.5 sm:pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-0.5 sm:gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenDocument(doc)}
                            className="hidden sm:inline-flex px-2.5 py-1 rounded-md text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 cursor-pointer"
                          >
                            {t.home.openAction}
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenShareModal(doc)}
                            aria-label={`${t.home.shareAction} ${doc.title}`}
                            title={t.home.shareAction}
                            className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicateDocument(doc)}
                            aria-label={`${t.home.duplicateAction} ${doc.title}`}
                            title={t.home.duplicateAction}
                            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteDocument(doc)}
                            aria-label={`${t.home.deleteAction} ${doc.title}`}
                            title={t.home.deleteAction}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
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
        )}
      </section>
    </div>
  );
}
