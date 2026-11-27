import { useMemo, useRef, useState, type RefObject } from 'react';
import {
  BookMarked,
  Copy,
  EyeOff,
  FileUp,
  Globe,
  HardDrive,
  LayoutTemplate,
  Lock,
  Plus,
  Search,
  Share2,
  Sparkles,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import { VZ_DESK_SUITE_APPS } from '../data/suiteApps';
import { BUILT_IN_TEMPLATES } from '../data/templatesGallery';
import type {
  AuthUser,
  CitationItem,
  CitationStyle,
  DeskDocType,
  DeskDocument,
  HostContext,
  Language,
  VzDeskGroupId,
} from '../types/desk';
import {
  DEFAULT_DOC_RICH_SETTINGS,
  formatInTextCitation,
  generateBibliographyMarkdown,
} from '../utils/citationEngine';
import {
  convertOfficeOrLibreFileToVzDesk,
  OFFICE_AUTO_CONVERT_ACCEPT,
} from '../utils/officeConverter';
import { computeUserStorageSummary } from '../utils/storageMeter';
import { CitationManagerModal } from './CitationManagerModal';
import { ServiceIcon } from './ServiceIcon';
import { TemplatesModal } from './TemplatesModal';

interface WorkspaceHomeProps {
  lang: Language;
  user?: AuthUser | null;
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
  user,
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
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [citationModalOpen, setCitationModalOpen] = useState(false);
  const [citationStyle, setCitationStyle] = useState<CitationStyle>('apa7');
  const [citationItems, setCitationItems] = useState<CitationItem[]>(
    DEFAULT_DOC_RICH_SETTINGS.citations.items
  );
  const [convertingOffice, setConvertingOffice] = useState(false);
  const [conversionFeedback, setConversionFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const officeFileInputRef = useRef<HTMLInputElement | null>(null);

  const isDedicatedApp = hostContext.mode === 'app' && Boolean(hostContext.appType);
  const dedicatedType = hostContext.appType;
  const dedicatedMeta = dedicatedType ? t.docTypes[dedicatedType] : null;
  const dedicatedAppSpec = dedicatedType
    ? VZ_DESK_SUITE_APPS.find((a) => a.docType === dedicatedType)
    : null;

  const effectiveFilter = isDedicatedApp && filter === 'all' && dedicatedType ? dedicatedType : filter;

  const storageSummary = useMemo(
    () => computeUserStorageSummary(documents, user),
    [documents, user]
  );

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

  const handleOpenAndConvertOfficeFile = async (file: File) => {
    setConvertingOffice(true);
    setConversionFeedback(null);
    try {
      const res = await convertOfficeOrLibreFileToVzDesk(file);
      if (!res.ok) {
        setConversionFeedback({ ok: false, message: res.conversionSummary[lang] });
        return;
      }
      setConversionFeedback({ ok: true, message: res.conversionSummary[lang] });
      if (onCreateFromTemplate) {
        onCreateFromTemplate(res.targetDocType, res.title, {
          folder: `Konversi ${res.sourceFormatLabel}`,
          ...res.payload,
        });
      }
    } finally {
      setConvertingOffice(false);
    }
  };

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
              : 'desk.vz.gay · 17 Hybrid Subdomains · cite.vz.gay · view.vz.gay'}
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
            <div className="truncate">
              {lang === 'id' ? 'Penyimpanan Anda' : 'Your Storage'}
            </div>
            <div className="mt-0.5 font-mono text-sm sm:text-base font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {storageSummary.userOwnedFormatted}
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

      {/* Dedicated Action Strip: Popup Template Tab + Auto-Convert MS Office / LibreOffice + VZ Cite (cite.vz.gay) */}
      <section
        aria-label={lang === 'id' ? 'Tab Template, Konversi Otomatis & Sitasi' : 'Templates Tab, Auto-Convert & Citations'}
        className="grid grid-cols-1 md:grid-cols-3 gap-3"
      >
        {/* 1. Dedicated Tab Template -> Opens Popup Modal */}
        <button
          type="button"
          onClick={() => setTemplatesModalOpen(true)}
          data-testid="open-templates-modal-btn"
          className="group text-left p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:border-blue-500 transition-colors flex items-start justify-between gap-3 cursor-pointer"
        >
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-blue-600 dark:text-blue-400 font-semibold">
              <LayoutTemplate className="w-3.5 h-3.5" />
              <span>
                {lang === 'id'
                  ? `Tab Galeri Template (${BUILT_IN_TEMPLATES.length} Template)`
                  : `Templates Gallery Tab (${BUILT_IN_TEMPLATES.length} Templates)`}
              </span>
            </div>
            <div className="font-display text-sm font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400">
              {lang === 'id'
                ? 'Buka Pop-Up Galeri Template (17 Aplikasi)'
                : 'Open Templates Gallery Pop-Up (17 Apps)'}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
              {lang === 'id'
                ? 'Skripsi & Sitasi Mendeley, Surat Massal, Faktur Pajak, Jurnal OJS, Mindmap, 3D & Canva.'
                : 'Academic Thesis, Mail Merge, Tax Invoice, OJS Journal, Mindmap, 3D & Canva.'}
            </p>
          </div>
          <span className="px-2 py-1 rounded-md bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-mono text-[10px] font-semibold shrink-0">
            Pop-Up
          </span>
        </button>

        {/* 2. Open & Auto-Convert MS Office / LibreOffice File */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:border-emerald-500 transition-colors flex flex-col justify-between gap-2">
          <input
            ref={officeFileInputRef}
            type="file"
            accept={OFFICE_AUTO_CONVERT_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleOpenAndConvertOfficeFile(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={convertingOffice}
            onClick={() => officeFileInputRef.current?.click()}
            data-testid="open-office-convert-btn"
            className="text-left flex items-start justify-between gap-3 cursor-pointer disabled:opacity-60"
          >
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                <FileUp className="w-3.5 h-3.5" />
                <span>
                  {lang === 'id'
                    ? 'Buka & Konversi Otomatis File Office / LibreOffice'
                    : 'Open & Auto-Convert MS Office / LibreOffice File'}
                </span>
              </div>
              <div className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {convertingOffice
                  ? lang === 'id'
                    ? 'Mengonversi ke Ekosistem VZ Desk...'
                    : 'Converting to VZ Desk Ecosystem...'
                  : lang === 'id'
                  ? 'Buka Berkas .docx, .odt, .xlsx, .ods, .pptx, .odp'
                  : 'Open .docx, .odt, .xlsx, .ods, .pptx, .odp File'}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                {lang === 'id'
                  ? 'Otomatis dikonversi ke format native VZ Desk (Docs, Sheets, Presentations, Draw, Contacts) seperti Google Workspace.'
                  : 'Automatically converted into native VZ Desk format and opened directly in the editor.'}
              </p>
            </div>
            <span className="px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono text-[10px] font-semibold shrink-0">
              Auto
            </span>
          </button>
        </div>

        {/* 3. VZ Cite (cite.vz.gay) + Mendeley API + journal.vz.gay (OJS Coming Soon) */}
        <button
          type="button"
          onClick={() => setCitationModalOpen(true)}
          data-testid="open-citation-manager-btn"
          className="group text-left p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:border-purple-500 transition-colors flex items-start justify-between gap-3 cursor-pointer"
        >
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-purple-600 dark:text-purple-400 font-semibold">
              <BookMarked className="w-3.5 h-3.5" />
              <span>cite.vz.gay · Mendeley API · Crossref DOI</span>
            </div>
            <div className="font-display text-sm font-bold text-slate-900 dark:text-white group-hover:text-purple-600 dark:group-hover:text-purple-400">
              {lang === 'id'
                ? 'Manajer Sitasi VZ Cite & Integrasi Mendeley'
                : 'VZ Cite Reference Manager & Mendeley Sync'}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
              {lang === 'id'
                ? 'Alternatif gratis & legal untuk mahasiswa tanpa Office bajakan. Terhubung dengan portal OJS journal.vz.gay (Coming Soon).'
                : 'Free legal academic reference manager synced with Mendeley & journal.vz.gay (OJS Coming Soon).'}
            </p>
          </div>
          <span className="px-2 py-1 rounded-md bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 font-mono text-[10px] font-semibold shrink-0">
            OJS
          </span>
        </button>
      </section>

      {conversionFeedback && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            conversionFeedback.ok
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-200'
          }`}
        >
          <span className="font-medium">{conversionFeedback.message}</span>
          <button
            type="button"
            onClick={() => setConversionFeedback(null)}
            className="underline font-mono cursor-pointer shrink-0"
          >
            {lang === 'id' ? 'Tutup' : 'Dismiss'}
          </button>
        </div>
      )}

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
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setTemplatesModalOpen(true)}
              className="flex-1 sm:flex-initial justify-center px-3.5 py-2 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <LayoutTemplate className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Galeri Template' : 'Templates'}</span>
            </button>
            <button
              type="button"
              onClick={() => onCreateDocument(dedicatedType)}
              className="flex-1 sm:flex-initial justify-center px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>
                {lang === 'id' ? `Buat Berkas ${dedicatedMeta.short}` : `New ${dedicatedMeta.short} File`}
              </span>
            </button>
          </div>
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

      {/* Per-User & Per-File Storage Summary Meter (Semua Berkas) */}
      <section
        aria-label={lang === 'id' ? 'Keterangan Penyimpanan Pengguna' : 'User Storage Summary'}
        data-testid="user-storage-summary-card"
        className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <HardDrive className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="font-semibold text-slate-900 dark:text-white">
              {lang === 'id'
                ? `Penyimpanan Akun Pengguna (${user?.email || 'SSO User'})`
                : `Per-User Storage Usage (${user?.email || 'SSO User'})`}
            </span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              · {storageSummary.userOwnedDocCount}{' '}
              {lang === 'id' ? 'berkas milik Anda' : 'owned files'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums">
            <span className="text-slate-900 dark:text-white font-semibold">
              {storageSummary.userOwnedFormatted} / {storageSummary.quotaFormatted} (
              {storageSummary.quotaPercent}%)
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              {lang === 'id' ? 'Total Ruang Kerja:' : 'Workspace Total:'}{' '}
              {storageSummary.allVisibleFormatted}
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px]">
              R2 Next-Gen (AVIF · WebP · JXL ≤450 KB)
            </span>
          </div>
        </div>

        <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-[#1C202B] overflow-hidden">
          <div
            className="h-full bg-blue-600 transition-all"
            style={{ width: `${Math.max(1.5, Math.min(100, storageSummary.quotaPercent))}%` }}
          />
        </div>
      </section>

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

        {/* High-Density Workspace Table with Per-File Storage Column */}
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
                  <th className="py-2.5 px-3 text-right hidden sm:table-cell">
                    {lang === 'id' ? 'Penyimpanan' : 'Storage'}
                  </th>
                  <th className="py-2.5 px-3 text-right hidden lg:table-cell">{t.home.colUpdated}</th>
                  <th className="py-2.5 pl-2 pr-3 sm:pr-4 text-right w-24 sm:w-auto">{t.home.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D]">
                {visibleDocs.map((doc) => {
                  const peers = activeCollaborators[doc.id] || 0;
                  const meta = t.docTypes[doc.type];
                  const fileStorage = storageSummary.perDocBytes[doc.id];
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
                              {fileStorage && (
                                <>
                                  <span aria-hidden="true" className="sm:hidden">
                                    ·
                                  </span>
                                  <span className="sm:hidden font-mono tabular-nums text-blue-600 dark:text-blue-400 shrink-0">
                                    {fileStorage.formattedSize}
                                  </span>
                                </>
                              )}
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
                      <td className="py-2.5 px-3 hidden sm:table-cell text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        <div>{fileStorage?.formattedSize ?? '1.0 KB'}</div>
                        {fileStorage && fileStorage.embeddedMediaCount > 0 && (
                          <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                            {fileStorage.embeddedMediaCount} media R2
                          </div>
                        )}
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

      {/* Dedicated Popup Templates Modal */}
      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType={
          effectiveFilter !== 'all' && effectiveFilter !== 'starred'
            ? effectiveFilter
            : dedicatedType || 'all'
        }
        onClose={() => setTemplatesModalOpen(false)}
        onCreateNewFromTemplate={(tpl) => {
          if (onCreateFromTemplate) {
            onCreateFromTemplate(tpl.docType, tpl.name[lang], tpl.payload);
          }
        }}
      />

      {/* Dedicated VZ Cite (cite.vz.gay) & Mendeley Reference Manager Popup Modal */}
      <CitationManagerModal
        isOpen={citationModalOpen}
        lang={lang}
        style={citationStyle}
        autoAppendBibliography
        items={citationItems}
        onClose={() => setCitationModalOpen(false)}
        onChangeStyle={setCitationStyle}
        onToggleAutoBibliography={() => {}}
        onUpdateItems={setCitationItems}
        onInsertInTextCitation={(item, idx) => {
          if (!onCreateFromTemplate) return;
          const cite = formatInTextCitation(item, citationStyle, idx);
          const bib = generateBibliographyMarkdown(citationItems, citationStyle, lang);
          onCreateFromTemplate('docs', `Naskah Akademik — ${item.title.slice(0, 38)}`, {
            folder: 'VZ Cite (cite.vz.gay)',
            docContent: `# ${item.title}\n\nKutipan pustaka terverifikasi ${cite} dari **cite.vz.gay** (sinkronisasi Mendeley & Crossref DOI).\n\n${bib}\n`,
            docSettings: {
              ...DEFAULT_DOC_RICH_SETTINGS,
              citations: {
                style: citationStyle,
                autoAppendBibliography: true,
                items: citationItems,
              },
            },
          });
          setCitationModalOpen(false);
        }}
        onInsertBibliographyBlock={() => {
          if (!onCreateFromTemplate) return;
          const bib = generateBibliographyMarkdown(citationItems, citationStyle, lang);
          onCreateFromTemplate('docs', 'Daftar Pustaka & Sitasi Mendeley (cite.vz.gay)', {
            folder: 'VZ Cite (cite.vz.gay)',
            docContent: `# Daftar Pustaka Terkurasi (cite.vz.gay)\n\n${bib}\n`,
            docSettings: {
              ...DEFAULT_DOC_RICH_SETTINGS,
              citations: {
                style: citationStyle,
                autoAppendBibliography: true,
                items: citationItems,
              },
            },
          });
          setCitationModalOpen(false);
        }}
      />
    </div>
  );
}
