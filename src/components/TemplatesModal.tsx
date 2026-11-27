import { useEffect, useMemo, useState } from 'react';
import { Check, LayoutTemplate, Plus, Search, Sparkles, X } from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import { VZ_DESK_SUITE_APPS } from '../data/suiteApps';
import {
  BUILT_IN_TEMPLATES,
  type BuiltInTemplate,
} from '../data/templatesGallery';
import type { DeskDocType, DeskDocument, Language } from '../types/desk';
import { ServiceIcon } from './ServiceIcon';

export type AppliedTemplatePayload = Partial<DeskDocument> &
  BuiltInTemplate & {
    payload: Partial<DeskDocument>;
  };

interface TemplatesModalProps {
  isOpen: boolean;
  lang: Language;
  initialFilter?: 'all' | DeskDocType;
  initialDocType?: 'all' | DeskDocType;
  activeDocTitle?: string;
  /**
   * When opened inside an active editor, applying a template updates the current document directly.
   */
  onApplyToCurrentDoc?: (
    applied: AppliedTemplatePayload,
    template: BuiltInTemplate
  ) => void;
  /**
   * Callback accepting the full BuiltInTemplate record (used by WorkspaceHome).
   */
  onSelectTemplate?: (template: BuiltInTemplate) => void;
  onCreateNewFromTemplate?: (template: BuiltInTemplate) => void;
  /**
   * Creates a brand new document from the chosen template.
   */
  onCreateFromTemplate?: (
    type: DeskDocType,
    title: string,
    payload: Partial<DeskDocument>
  ) => void;
  onClose: () => void;
}

export function TemplatesModal({
  isOpen,
  lang,
  initialFilter,
  initialDocType,
  onApplyToCurrentDoc,
  onSelectTemplate,
  onCreateNewFromTemplate,
  onCreateFromTemplate,
  onClose,
}: TemplatesModalProps) {
  const t = DESK_COPY[lang];
  const [selectedType, setSelectedType] = useState<'all' | DeskDocType>(
    initialDocType ?? initialFilter ?? 'all'
  );
  const [query, setQuery] = useState('');
  const [appliedFlashId, setAppliedFlashId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const filteredTemplates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return BUILT_IN_TEMPLATES.filter((tpl) => {
      if (selectedType !== 'all' && tpl.docType !== selectedType) return false;
      if (!q) return true;
      return (
        tpl.name[lang].toLowerCase().includes(q) ||
        tpl.description[lang].toLowerCase().includes(q) ||
        tpl.category[lang].toLowerCase().includes(q) ||
        tpl.badge.toLowerCase().includes(q) ||
        tpl.docType.toLowerCase().includes(q)
      );
    });
  }, [lang, query, selectedType]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/60 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'id' ? 'Galeri Template VZ Desk' : 'VZ Desk Template Gallery'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl max-h-[90dvh] rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <LayoutTemplate className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                {lang === 'id'
                  ? 'Galeri Template Bawaan VZ Desk (17 Aplikasi)'
                  : 'VZ Desk Built-In Template Gallery (17 Apps)'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {lang === 'id'
                  ? 'Standar Google Workspace, Microsoft Office, LibreOffice, Mendeley (cite.vz.gay) & OJS (journal.vz.gay)'
                  : 'Google Workspace, Microsoft Office, LibreOffice, Mendeley (cite.vz.gay) & OJS (journal.vz.gay) standards'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close template gallery"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & App Filter Tabs */}
        <div className="px-4 sm:px-6 py-3 bg-[#FAFAFA] dark:bg-[#0E1117] border-b border-slate-200 dark:border-[#232732] space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  lang === 'id'
                    ? 'Cari template (Skripsi, Mail Merge, Invoice, OneNote, Jurnal OJS, 3D, OLS)...'
                    : 'Search templates (Thesis, Mail Merge, Invoice, OneNote, OJS Journal, 3D, OLS)...'
                }
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
              />
            </div>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
              {filteredTemplates.length} / {BUILT_IN_TEMPLATES.length} templates
            </span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedType('all')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                selectedType === 'all'
                  ? 'bg-blue-600 text-white'
                  : 'bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:border-blue-500'
              }`}
            >
              {lang === 'id' ? 'Semua Aplikasi (17)' : 'All Apps (17)'}
            </button>
            {VZ_DESK_SUITE_APPS.map((app) => (
              <button
                key={app.id}
                type="button"
                onClick={() => setSelectedType(app.docType)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  selectedType === app.docType
                    ? 'bg-blue-600 text-white'
                    : 'bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:border-blue-500'
                }`}
              >
                <ServiceIcon name={app.iconName} className="w-3.5 h-3.5" />
                <span>{app.name[lang]}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Template Grid */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {filteredTemplates.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              {lang === 'id'
                ? 'Tidak ada template yang cocok dengan pencarian Anda.'
                : 'No templates match your search.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredTemplates.map((tpl) => {
                const docMeta = t.docTypes[tpl.docType];
                const appSpec = VZ_DESK_SUITE_APPS.find((a) => a.docType === tpl.docType);
                const isFlashed = appliedFlashId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#0E1117] border border-slate-200 dark:border-[#232732] hover:border-blue-500/70 transition-colors flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-blue-600 dark:text-blue-400">
                          <ServiceIcon name={appSpec?.iconName || 'FileText'} className="w-3.5 h-3.5" />
                          <span>{docMeta.label}</span>
                        </span>
                        <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-200/70 dark:bg-[#1C202B] text-slate-700 dark:text-slate-300">
                          {tpl.badge}
                        </span>
                      </div>

                      <div className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {tpl.category[lang]}
                      </div>
                      <h3 className="mt-0.5 font-display text-sm font-semibold text-slate-900 dark:text-white">
                        {tpl.name[lang]}
                      </h3>
                      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {tpl.description[lang]}
                      </p>
                    </div>

                    <div className="pt-2.5 border-t border-slate-200/70 dark:border-[#1E232D] flex flex-wrap items-center gap-2">
                      {onApplyToCurrentDoc && (
                        <button
                          type="button"
                          onClick={() => {
                            onApplyToCurrentDoc(
                              {
                                ...tpl,
                                ...tpl.payload,
                                payload: tpl.payload,
                              },
                              tpl
                            );
                            setAppliedFlashId(tpl.id);
                            window.setTimeout(() => {
                              setAppliedFlashId(null);
                              onClose();
                            }, 350);
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
                        >
                          {isFlashed ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>{lang === 'id' ? 'Diterapkan!' : 'Applied!'}</span>
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>
                                {lang === 'id' ? 'Pakai di Berkas Ini' : 'Apply to Current File'}
                              </span>
                            </>
                          )}
                        </button>
                      )}

                      {(onCreateFromTemplate || onSelectTemplate || onCreateNewFromTemplate) && (
                        <button
                          type="button"
                          onClick={() => {
                            if (onCreateNewFromTemplate) {
                              onCreateNewFromTemplate(tpl);
                            } else if (onSelectTemplate) {
                              onSelectTemplate(tpl);
                            } else if (onCreateFromTemplate) {
                              onCreateFromTemplate(tpl.docType, tpl.name[lang], tpl.payload);
                            }
                            onClose();
                          }}
                          className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                            onApplyToCurrentDoc
                              ? 'border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:border-blue-500'
                              : 'flex-1 bg-blue-600 hover:bg-blue-700 text-white'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>
                            {lang === 'id' ? 'Buat Berkas Baru' : 'Create New File'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
