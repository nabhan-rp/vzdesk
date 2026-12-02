import React, { useEffect, useRef, useState } from 'react';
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
  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileChipRefs = useRef<Partial<Record<DeskDocType, HTMLButtonElement | null>>>({});

  useEffect(() => {
    if (open && initialDocType) {
      setSelectedType(initialDocType);
    }
  }, [open, initialDocType]);

  // Lock background body scroll while the help modal is open on mobile & desktop
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  // Reset guide reader scroll position to top and center the active mobile chip when switching apps
  useEffect(() => {
    if (!open) return;
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
    const chipEl = mobileChipRefs.current[selectedType];
    if (chipEl && typeof chipEl.scrollIntoView === 'function') {
      try {
        chipEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      } catch {
        // Ignore older browser scrollIntoView option errors
      }
    }
  }, [open, selectedType]);

  if (!open) return null;

  const activeGuide = ALL_17_APP_GUIDES[selectedType] || ALL_17_APP_GUIDES.docs;

  return (
    <div
      data-testid="app-help-guide-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-2 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'id' ? 'Panduan & Bantuan 17 Aplikasi VZ Desk' : '17 VZ Desk Apps Help & Guide'}
    >
      <div className="flex h-[90dvh] max-h-[90dvh] sm:h-auto sm:max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-3.5 py-2.5 sm:px-5 sm:py-3.5 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600/10 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400">
              <HelpCircle className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                {lang === 'id'
                  ? 'Pusat Panduan & Bantuan 17 Aplikasi VZ Desk'
                  : 'VZ Desk 17-App Help & User Guide Center'}
              </h2>
              <p className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400">
                {lang === 'id'
                  ? 'Pilih aplikasi untuk membaca daftar panduan lengkap.'
                  : 'Select an application to browse step-by-step instructions.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {onOpenOnboardingTour && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOnboardingTour();
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden xs:inline">
                  {lang === 'id' ? 'Tur Memulai' : 'Get Started'}
                </span>
                <span className="xs:hidden">{lang === 'id' ? 'Tur' : 'Tour'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={lang === 'id' ? 'Tutup Panduan' : 'Close Guide'}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Mobile Compact Top App Selector (< 768px): Dropdown + 1-Row Horizontal Chip Strip */}
          <div
            data-testid="help-guide-mobile-selector-bar"
            className="md:hidden shrink-0 border-b border-slate-200 bg-slate-50/80 px-3 py-2 space-y-2 dark:border-slate-800 dark:bg-slate-950/50"
          >
            <div className="flex items-center gap-2">
              <label
                htmlFor="help-guide-mobile-app-select"
                className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0"
              >
                {lang === 'id' ? 'Pilih Aplikasi:' : 'Select App:'}
              </label>
              <select
                id="help-guide-mobile-app-select"
                data-testid="help-guide-mobile-select"
                aria-label={lang === 'id' ? 'Pilih aplikasi panduan' : 'Select application guide'}
                value={selectedType}
                onChange={(e) => setSelectedType(e.target.value as DeskDocType)}
                className="flex-1 min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 shadow-2xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white cursor-pointer"
              >
                {ALL_DESK_DOC_TYPES.map((type) => {
                  const entry = ALL_17_APP_GUIDES[type];
                  return (
                    <option key={type} value={type}>
                      {entry.appName} ({entry.domain})
                    </option>
                  );
                })}
              </select>
            </div>

            {/* Single-row horizontally scrollable app tabs */}
            <div
              role="tablist"
              aria-label={lang === 'id' ? 'Daftar 17 Aplikasi VZ Desk' : '17 VZ Desk Apps'}
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
            >
              {ALL_DESK_DOC_TYPES.map((type) => {
                const entry = ALL_17_APP_GUIDES[type];
                const isSelected = type === selectedType;
                return (
                  <button
                    key={type}
                    ref={(el) => {
                      mobileChipRefs.current[type] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    data-testid={`help-guide-mobile-chip-${type}`}
                    onClick={() => setSelectedType(type)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-white text-slate-700 border border-slate-200/80 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{entry.appName}</span>
                    <span
                      className={`font-mono text-[10px] ${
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

          {/* Desktop Left App Selector (>= 768px) */}
          <div className="hidden md:block md:w-56 shrink-0 overflow-y-auto border-r border-slate-200 bg-slate-50/60 p-2.5 dark:border-slate-800 dark:bg-slate-950/40">
            <div className="mb-1.5 px-2 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
              {lang === 'id' ? '17 Aplikasi VZ Desk' : '17 VZ Desk Apps'}
            </div>
            <div className="grid grid-cols-1 gap-1">
              {ALL_DESK_DOC_TYPES.map((type) => {
                const entry = ALL_17_APP_GUIDES[type];
                const isSelected = type === selectedType;
                return (
                  <button
                    key={type}
                    type="button"
                    data-testid={`help-guide-desktop-item-${type}`}
                    onClick={() => setSelectedType(type)}
                    className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium transition cursor-pointer ${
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

          {/* Guide Content Reader (Full remaining height on mobile & desktop) */}
          <div
            ref={contentScrollRef}
            data-testid="help-guide-content-reader"
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-5"
          >
            <div className="mb-3.5 sm:mb-4 rounded-xl border border-blue-200/70 bg-blue-50/50 p-3.5 sm:p-4 dark:border-blue-500/20 dark:bg-blue-950/20">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <h3
                    data-testid="help-guide-active-title"
                    className="text-sm sm:text-base font-bold text-slate-900 dark:text-white"
                  >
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

            <div className="space-y-3 sm:space-y-4">
              {activeGuide.sections.map((sec, idx) => (
                <div
                  key={idx}
                  data-testid={`help-guide-section-${idx}`}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900/80"
                >
                  <h4 className="mb-2 text-xs font-bold text-slate-900 dark:text-white">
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
        <div className="shrink-0 flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3.5 py-2.5 sm:px-5 sm:py-3 dark:border-slate-800 dark:bg-slate-950/60">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
            {lang === 'id'
              ? 'Tersedia di seluruh 17 aplikasi melalui tombol Bantuan / Panduan.'
              : 'Available across all 17 apps via the Help / Guide button.'}
          </span>
          <button
            type="button"
            data-testid="help-guide-close-btn"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {lang === 'id' ? 'Mengerti & Tutup' : 'Got It & Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
