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
import type {
  ContactsViewMode,
  DeskDocType,
  DocProfileMode,
  Language,
  VzDeskGroupId,
} from '../types/desk';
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
  onCreateDocType: (
    type: DeskDocType,
    docsProfile?: DocProfileMode,
    contactsMode?: ContactsViewMode
  ) => void;
  onOpenTemplates: () => void;
  onOpenOfficeConverter: () => void;
  onOpenVzFilePicker?: () => void;
}

export const NewDocumentModal: React.FC<NewDocumentModalProps> = ({
  open,
  lang,
  onClose,
  onCreateDocType,
  onOpenTemplates,
  onOpenOfficeConverter,
  onOpenVzFilePicker,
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
              {onOpenVzFilePicker && (
                <button
                  type="button"
                  data-testid="new-doc-modal-open-vz-btn"
                  onClick={() => {
                    handleClose();
                    onOpenVzFilePicker();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 dark:border-blue-500/40 bg-blue-50/70 dark:bg-blue-500/10 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-500/20 cursor-pointer"
                >
                  <FileUp className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <span>
                    {lang === 'id' ? 'Buka Berkas ' : 'Open '}
                    <span className="font-mono">.vz*</span> /{' '}
                    <span className="font-mono">.vzdesk</span>
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  onOpenOfficeConverter();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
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
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          {group.label[lang]}
                        </h3>
                        {group.id === 'communication' && (
                          <span
                            data-testid="new-doc-comm-encryption-badge"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                          >
                            <span>🔒</span>
                            <span>
                              {lang === 'id'
                                ? 'Terenkripsi Tambahan (AES-256-GCM At-Rest)'
                                : 'Additional Encryption (AES-256-GCM At-Rest)'}
                            </span>
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-medium text-slate-400">
                        {apps.length} {lang === 'id' ? 'aplikasi' : 'apps'}
                      </span>
                    </div>
                    {group.id === 'communication' && (
                      <p className="mb-2.5 px-3 py-2 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-800/40 text-[11px] text-emerald-800 dark:text-emerald-300">
                        {lang === 'id'
                          ? 'Seluruh kanal pesan VZ Chat, daftar anggota VZ Groups, dan buku alamat VZ Contacts dilindungi lapisan enkripsi tambahan AES-256-GCM saat disimpan di server/Cloudflare D1.'
                          : 'All VZ Chat channels, VZ Groups member lists, and VZ Contacts address books are protected by an additional AES-256-GCM at-rest encryption layer in server/Cloudflare D1 storage.'}
                      </p>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {apps.map((app) => {
                        if (app.docType === 'docs') {
                          return (
                            <div
                              key={app.docType}
                              data-create-doctype="docs"
                              className="group flex flex-col gap-2.5 rounded-xl border border-blue-200 dark:border-blue-500/40 bg-blue-50/30 dark:bg-blue-950/20 p-3 text-left transition-all hover:border-blue-500"
                            >
                              <div
                                role="button"
                                tabIndex={0}
                                onClick={() => setSelectingDocsProfile(true)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setSelectingDocsProfile(true);
                                  }
                                }}
                                className="flex items-start gap-3 cursor-pointer"
                              >
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400">
                                  <ServiceIcon name={app.iconName} className="h-5 w-5" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                      {app.name[lang]}
                                    </span>
                                    <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400 shrink-0">
                                      {app.domain}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                                    {app.description[lang]}
                                  </p>
                                </div>
                              </div>

                              <div className="pt-2 border-t border-blue-200/70 dark:border-blue-500/25">
                                <div className="flex items-center justify-between mb-1.5">
                                  <span className="text-[10px] font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300 flex items-center gap-1">
                                    <FileText className="w-3 h-3" />
                                    {lang === 'id' ? '3 Opsi Profil VZ Docs:' : '3 VZ Docs Profiles:'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setSelectingDocsProfile(true)}
                                    className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                                  >
                                    {lang === 'id' ? 'Detail 3 Mode →' : '3 Modes Detail →'}
                                  </button>
                                </div>
                                <div className="grid grid-cols-3 gap-1.5">
                                  <button
                                    type="button"
                                    data-testid="new-doc-docs-quick-flexi"
                                    onClick={() => {
                                      onCreateDocType('docs', 'flexi');
                                      handleClose();
                                    }}
                                    title={
                                      lang === 'id'
                                        ? 'VZDocs Flexi — Kertas Pintar Auto-.md + Kertas Murni + Kode .md'
                                        : 'VZDocs Flexi — Smart Auto-.md Paper + Pure Paper + Raw .md'
                                    }
                                    className="px-2 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-semibold text-center transition-colors cursor-pointer"
                                  >
                                    Flexi (3 Mode)
                                  </button>
                                  <button
                                    type="button"
                                    data-testid="new-doc-docs-quick-fixed-md"
                                    onClick={() => {
                                      onCreateDocType('docs', 'fixed_md');
                                      handleClose();
                                    }}
                                    title={
                                      lang === 'id'
                                        ? 'Fixed Simplified (.md) — Fokus Auto-Tagging Markdown & Simpan .md'
                                        : 'Fixed Simplified (.md) — Markdown Auto-Tagging & Save as .md'
                                    }
                                    className="px-2 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-200 text-[10px] font-semibold text-center transition-colors cursor-pointer"
                                  >
                                    Fixed .md
                                  </button>
                                  <button
                                    type="button"
                                    data-testid="new-doc-docs-quick-fixed-complex"
                                    onClick={() => {
                                      onCreateDocType('docs', 'fixed_complex');
                                      handleClose();
                                    }}
                                    title={
                                      lang === 'id'
                                        ? 'Fixed Complex (Non-.md) — Kertas Bersih Murni Tanpa Auto-Tagging Markdown'
                                        : 'Fixed Complex (Non-.md) — Pure Clean Paper without Markdown Auto-Tagging'
                                    }
                                    className="px-2 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 text-indigo-800 dark:text-indigo-200 text-[10px] font-semibold text-center transition-colors cursor-pointer"
                                  >
                                    Fixed Complex
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        }

                        if (app.docType === 'contacts') {
                          return (
                            <div
                              key={app.docType}
                              data-create-doctype="contacts"
                              className="group flex flex-col gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-500/35 bg-emerald-50/25 dark:bg-emerald-950/15 p-3 text-left transition-all hover:border-emerald-500"
                            >
                              <div className="flex items-start gap-3">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
                                  <ServiceIcon name={app.iconName} className="h-5 w-5" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                      {app.name[lang]}
                                    </span>
                                    <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 shrink-0">
                                      {app.domain}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                                    {lang === 'id'
                                      ? 'Pilih direktori ringkas ekosistem vz.gay atau buku kontak standar vCard lengkap (AES-256-GCM).'
                                      : 'Choose compact vz.gay directory or full standard vCard (.vcf) address book (AES-256-GCM).'}
                                  </p>
                                </div>
                              </div>
                              <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-emerald-200/70 dark:border-emerald-500/20">
                                <button
                                  type="button"
                                  data-testid="new-doc-contacts-compact"
                                  onClick={() => {
                                    onCreateDocType('contacts', undefined, 'compact_vz');
                                    handleClose();
                                  }}
                                  className="px-2 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-blue-600 dark:hover:bg-blue-500 dark:hover:text-white text-[10px] font-semibold text-center transition-colors cursor-pointer"
                                >
                                  {lang === 'id' ? 'Ringkas VZ' : 'Compact VZ'}
                                </button>
                                <button
                                  type="button"
                                  data-testid="new-doc-contacts-full-vcard"
                                  onClick={() => {
                                    onCreateDocType('contacts', undefined, 'full_vcard');
                                    handleClose();
                                  }}
                                  className="px-2 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-200 text-[10px] font-semibold text-center transition-colors cursor-pointer"
                                >
                                  {lang === 'id' ? 'Lengkap vCard (.vcf)' : 'Full vCard (.vcf)'}
                                </button>
                              </div>
                            </div>
                          );
                        }

                        return (
                          <button
                            key={app.docType}
                            type="button"
                            data-create-doctype={app.docType}
                            onClick={() => {
                              onCreateDocType(app.docType);
                              handleClose();
                            }}
                            className="group flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-3 text-left transition-all hover:border-blue-500 dark:hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-blue-950/20 cursor-pointer"
                          >
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 group-hover:bg-blue-100 dark:group-hover:bg-blue-900/50 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                              <ServiceIcon name={app.iconName} className="h-5 w-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {app.docType === 'chat'
                                    ? lang === 'id'
                                      ? 'VZ Chat — Buat Chat Room'
                                      : 'VZ Chat — New Chat Room'
                                    : app.name[lang]}
                                </span>
                                <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                  {app.domain}
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                                {app.description[lang]}
                              </p>
                            </div>
                          </button>
                        );
                      })}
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
