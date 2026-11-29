import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Compass, Sparkles, X } from 'lucide-react';
import type { Language } from '../types/desk';
import { GET_STARTED_TOUR_STEPS } from '../data/appGuidesData';

export const ONBOARDING_STORAGE_KEY = 'vz_desk_get_started_tour_seen_v1';

interface GetStartedTourModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  userName?: string;
}

export const GetStartedTourModal: React.FC<GetStartedTourModalProps> = ({
  open,
  onClose,
  lang,
  userName,
}) => {
  const [stepIndex, setStepIndex] = useState(0);

  if (!open) return null;

  const total = GET_STARTED_TOUR_STEPS.length;
  const current = GET_STARTED_TOUR_STEPS[stepIndex] || GET_STARTED_TOUR_STEPS[0];

  const handleFinish = () => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
      } catch {
        // ignore
      }
    }
    setStepIndex(0);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'id' ? 'Tur Memulai VZ Desk' : 'VZ Desk Get Started Tour'}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Top Banner */}
        <div className="relative bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 px-6 py-5 text-white">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-white/15 px-2.5 py-1 text-[11px] font-semibold backdrop-blur-xs">
              <Compass className="h-3.5 w-3.5" />
              {current.badge[lang]}
            </span>
            <button
              type="button"
              onClick={handleFinish}
              aria-label={lang === 'id' ? 'Lewati Tur' : 'Skip Tour'}
              className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <h2 className="mt-3 text-lg font-bold tracking-tight">
            {stepIndex === 0 && userName
              ? `${current.title[lang]}, ${userName}!`
              : current.title[lang]}
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-blue-100">
            {current.description[lang]}
          </p>
        </div>

        {/* Highlights */}
        <div className="p-6">
          <div className="mb-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
            {lang === 'id' ? 'Sorotan Fitur Utama' : 'Key Feature Highlights'}
          </div>
          <div className="space-y-2.5">
            {current.highlights.map((item, idx) => (
              <div
                key={idx}
                className="flex items-start gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <span className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                  {item[lang]}
                </span>
              </div>
            ))}
          </div>

          {/* Step Dots */}
          <div className="mt-5 flex items-center justify-center gap-1.5">
            {GET_STARTED_TOUR_STEPS.map((st, idx) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStepIndex(idx)}
                aria-label={`Step ${idx + 1}`}
                className={`h-2 rounded-full transition-all ${
                  idx === stepIndex
                    ? 'w-6 bg-blue-600 dark:bg-blue-400'
                    : 'w-2 bg-slate-300 hover:bg-slate-400 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Footer Controls */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5 dark:border-slate-800 dark:bg-slate-950/60">
          <button
            type="button"
            onClick={handleFinish}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          >
            {lang === 'id' ? 'Lewati Tur' : 'Skip Tour'}
          </button>
          <div className="flex items-center gap-2">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {lang === 'id' ? 'Sebelumnya' : 'Previous'}
              </button>
            )}
            {stepIndex < total - 1 ? (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.min(total - 1, i + 1))}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
              >
                {lang === 'id' ? 'Selanjutnya' : 'Next'}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {lang === 'id' ? 'Mulai Gunakan VZ Desk' : 'Start Using VZ Desk'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
