import React, { useState } from 'react';
import { BookOpen, CheckCircle2, HelpCircle, Sparkles, X } from 'lucide-react';
import type { DeskDocType, Language } from '../types/desk';
import { ALL_DESK_DOC_TYPES } from '../types/desk';
import { ALL_17_APP_GUIDES } from '../data/appGuidesData';

interface AppHelpGuideModalProps {
  open: boolean;
  onClose: () => void;
  initialDocType?: DeskDocType;
  lang: Language;
  onOpenOnboardingTour?: () => void;
}

export const AppHelpGuideModal: React.FC<AppHelpGuideModalProps> = ({
  open,
  onClose,
  initialDocType = 'docs',
  lang,
  onOpenOnboardingTour,
}) => {
  const [selectedType, setSelectedType] = useState<DeskDocType>(initialDocType);

  React.useEffect(() => {
    if (open && initialDocType) {
      setSelectedType(initialDocType);
    }
  }, [open, initialDocType]);

  if (!open) return null;

  const activeGuide = ALL_17_APP_GUIDES[selectedType] || ALL_17_APP_GUIDES.docs;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'id' ? 'Panduan & Bantuan 17 Aplikasi VZ Desk' : '17 VZ Desk Apps Help & Guide'}
    >
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600/10 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400">
              <HelpCircle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {lang === 'id'
                  ? 'Pusat Panduan & Bantuan 17 Aplikasi VZ Desk'
                  : 'VZ Desk 17-App Help & User Guide Center'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {lang === 'id'
                  ? 'Pilih aplikasi di sebelah kiri untuk membaca daftar panduan lengkap.'
                  : 'Select an application on the left to browse step-by-step instructions.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onOpenOnboardingTour && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOnboardingTour();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {lang === 'id' ? 'Tur Memulai (Get Started)' : 'Get Started Tour'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={lang === 'id' ? 'Tutup Panduan' : 'Close Guide'}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Left App Selector */}
          <div className="w-full shrink-0 overflow-y-auto border-b border-slate-200 bg-slate-50/60 p-2.5 md:w-56 md:border-r md:border-b-0 dark:border-slate-800 dark:bg-slate-950/40">
            <div className="mb-1.5 px-2 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
              {lang === 'id' ? '17 Aplikasi VZ Desk' : '17 VZ Desk Apps'}
            </div>
            <div className="grid grid-cols-2 gap-1 md:grid-cols-1">
              {ALL_DESK_DOC_TYPES.map((type) => {
                const entry = ALL_17_APP_GUIDES[type];
                const isSelected = type === selectedType;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setSelectedType(type)}
                    className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
                      isSelected
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <span className="truncate font-semibold">{entry.appName}</span>
                    <span
                      className={`ml-1.5 font-mono text-[10px] ${
                        isSelected ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {entry.domain.replace('.vz.gay', '')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Guide Content */}
          <div className="flex-1 overflow-y-auto p-5">
            <div className="mb-4 rounded-xl border border-blue-200/70 bg-blue-50/50 p-4 dark:border-blue-500/20 dark:bg-blue-950/20">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {activeGuide.appName}
                  </h3>
                </div>
                <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-white dark:bg-slate-800 dark:text-blue-300">
                  https://{activeGuide.domain}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {activeGuide.tagline[lang]}
              </p>
            </div>

            <div className="space-y-4">
              {activeGuide.sections.map((sec, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900/80"
                >
                  <h4 className="mb-2.5 text-xs font-bold text-slate-900 dark:text-white">
                    {sec.title[lang]}
                  </h4>
                  <ul className="space-y-2">
                    {sec.steps.map((step, sIdx) => (
                      <li
                        key={sIdx}
                        className="flex items-start gap-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300"
                      >
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                        <span>{step[lang]}</span>
                      </li>
                    ))}
                  </ul>
                  {sec.shortcutTip && (
                    <div className="mt-3 rounded-lg bg-slate-100 px-3 py-1.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800/80 dark:text-slate-300">
                      <span className="font-semibold text-slate-800 dark:text-white">
                        {lang === 'id' ? 'Pintasan: ' : 'Shortcuts: '}
                      </span>
                      {sec.shortcutTip[lang]}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-950/60">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {lang === 'id'
              ? 'Tersedia di seluruh 17 aplikasi melalui tombol Bantuan / Panduan.'
              : 'Available across all 17 apps via the Help / Guide button.'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            {lang === 'id' ? 'Mengerti & Tutup' : 'Got It & Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
