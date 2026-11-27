import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  FileCode2,
  FileText,
  FileUp,
  FolderPlus,
  LayoutGrid,
  Layers,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { VZ_DESK_SUITE_APPS } from '../data/suiteApps';
import type { DeskDocType, DocProfileMode, Language, VzDeskGroupId } from '../types/desk';
import { DOC_PROFILES_META } from './DocsProfilePickerModal';
import { ServiceIcon } from './ServiceIcon';

const VZ_DESK_GROUPS: { id: VzDeskGroupId; label: { id: string; en: string } }[] = [
  { id: 'documents_publishing', label: { id: 'Dokumen & Publikasi', en: 'Documents & Publishing' } },
  { id: 'visual_3d', label: { id: 'Visual, Diagram & 3D', en: 'Visual, Diagrams & 3D' } },
  { id: 'analytics_math', label: { id: 'Analitik, Riset & Matematika', en: 'Analytics, Research & Math' } },
  { id: 'communication', label: { id: 'Komunikasi & Kolaborasi Tim', en: 'Communication & Team' } },
];

interface NewDocumentModalProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
  onCreateDocType: (type: DeskDocType, docsProfile?: DocProfileMode) => void;
  onOpenTemplates: () => void;
  onOpenOfficeConverter: () => void;
}

export const NewDocumentModal: React.FC<NewDocumentModalProps> = ({
  open,
  lang,
  onClose,
  onCreateDocType,
  onOpenTemplates,
  onOpenOfficeConverter,
}) => {
  const [query, setQuery] = useState('');
  const [selectingDocsProfile, setSelectingDocsProfile] = useState(false);

  const groupedApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return VZ_DESK_GROUPS.map((group) => {
      const apps = VZ_DESK_SUITE_APPS.filter((app) => {
        if (app.group !== group.id) return false;
        if (!q) return true;
        return (
          app.name[lang].toLowerCase().includes(q) ||
          app.description[lang].toLowerCase().includes(q) ||
          app.domain.toLowerCase().includes(q) ||
          app.docType.toLowerCase().includes(q) ||
          app.reference[lang].toLowerCase().includes(q)
        );
      });
      return { group, apps };
    }).filter((entry) => entry.apps.length > 0);
  }, [query, lang]);

  if (!open) return null;

  const handleClose = () => {
    setSelectingDocsProfile(false);
    onClose();
  };

  return (
    <div
      data-testid="new-doc-picker-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-doc-picker-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            {selectingDocsProfile ? (
              <button
                type="button"
                onClick={() => setSelectingDocsProfile(false)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                <FolderPlus className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0">
              <h2
                id="new-doc-picker-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate"
              >
                {selectingDocsProfile
                  ? lang === 'id'
                    ? 'Pilih Jenis Dokumen VZ Docs (Flexi, Fixed .md, atau Fixed Complex)'
                    : 'Choose VZ Docs Profile (Flexi, Fixed .md, or Fixed Complex)'
                  : lang === 'id'
                  ? 'Buat Berkas Baru — Pilih dari 17 Aplikasi VZ Desk'
                  : 'Create New File — Choose from 17 VZ Desk Apps'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {selectingDocsProfile
                  ? lang === 'id'
                    ? 'Tentukan apakah dokumen mendukung auto-tagging Markdown (# jadi Heading) atau Kertas Kompleks Murni.'
                    : 'Choose whether the document uses Markdown auto-tagging (# to Heading) or Pure Complex Paper.'
                  : lang === 'id'
                  ? 'Pilih jenis berkas yang ingin dibuat, mulai dari dokumen, spreadsheet, presentasi, diagram, 3D, hingga analitik.'
                  : 'Pick the file type to create across docs, spreadsheets, slides, diagrams, 3D modeling, and analytics.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label={lang === 'id' ? 'Tutup panel' : 'Close panel'}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {selectingDocsProfile ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-3">
            {DOC_PROFILES_META.map((item) => {
              const Icon =
                item.id === 'flexi'
                  ? Sparkles
                  : item.id === 'fixed_md'
                  ? FileCode2
                  : Layers;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`modal-docs-profile-${item.id}`}
                  onClick={() => {
                    onCreateDocType('docs', item.id);
                    handleClose();
                  }}
                  className={`w-full text-left rounded-xl border p-4 transition-all hover:border-blue-500 dark:hover:border-blue-400 ${
                    item.id === 'flexi'
                      ? 'border-blue-300 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                          item.id === 'flexi'
                            ? 'bg-blue-600 text-white'
                            : item.id === 'fixed_md'
                            ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400'
                            : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          {item.title[lang]}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {item.subtitle[lang]}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
                      {item.badge[lang]}
                    </span>
                  </div>

                  <ul className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-300 pl-11 list-disc">
                    {item.bullets[lang].map((b, idx) => (
                      <li key={idx}>{b}</li>
                    ))}
                  </ul>
                </button>
              );
            })}
          </div>
        ) : (
          <>
            {/* Search & Quick Actions */}
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 px-5 py-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    lang === 'id'
                      ? 'Cari 17 jenis berkas (Docs, Sheets, Diary, Draw, Craft, Math...)'
                      : 'Search 17 file types (Docs, Sheets, Diary, Draw, Craft, Math...)'
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                  autoFocus
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  onOpenTemplates();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {lang === 'id' ? 'Dari Galeri Template (55+)' : 'From Templates Gallery (55+)'}
              </button>
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  onOpenOfficeConverter();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <FileUp className="h-3.5 w-3.5 text-emerald-600" />
                {lang === 'id' ? 'Buka MS Office / LibreOffice / .diary' : 'Open MS Office / LibreOffice / .diary'}
              </button>
            </div>

            {/* 17 Apps Grid Grouped by Category */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6 editor-scroll-guard">
              {groupedApps.length === 0 ? (
                <div className="py-12 text-center">
                  <LayoutGrid className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-700 mb-2" />
                  <p className="text-sm text-slate-500">
                    {lang === 'id'
                      ? `Tidak ada aplikasi yang cocok dengan "${query}".`
                      : `No applications match "${query}".`}
                  </p>
                </div>
              ) : (
                groupedApps.map(({ group, apps }) => (
                  <section key={group.id}>
                    <div className="mb-2.5 flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {group.label[lang]}
                      </h3>
                      <span className="text-[11px] font-medium text-slate-400">
                        {apps.length} {lang === 'id' ? 'aplikasi' : 'apps'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {apps.map((app) => (
                        <button
                          key={app.docType}
                          type="button"
                          data-create-doctype={app.docType}
                          onClick={() => {
                            if (app.docType === 'docs') {
                              setSelectingDocsProfile(true);
                              return;
                            }
                            onCreateDocType(app.docType);
                            handleClose();
                          }}
                          className="group flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-3 text-left transition-all hover:border-blue-500 dark:hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-blue-950/20"
                        >
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 group-hover:bg-blue-100 dark:group-hover:bg-blue-900/50 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                            <ServiceIcon name={app.iconName} className="h-5 w-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {app.name[lang]}
                              </span>
                              <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                {app.domain}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                              {app.description[lang]}
                            </p>
                            {app.docType === 'docs' && (
                              <p className="mt-1 text-[11px] font-mono text-blue-600 dark:text-blue-400 flex items-center gap-1">
                                <FileText className="w-3 h-3" />
                                <span>
                                  {lang === 'id'
                                    ? 'Pilih Profil: Flexi · Fixed .md · Fixed Complex'
                                    : 'Pick Profile: Flexi · Fixed .md · Fixed Complex'}
                                </span>
                              </p>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                ))
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
