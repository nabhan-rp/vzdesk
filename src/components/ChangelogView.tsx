import { useState } from 'react';
import { ArrowLeft, Compass, Wrench } from 'lucide-react';
import {
  ACTIVE_ROADMAP,
  CHANGELOG_ENTRIES,
  CURRENT_DEV_VERSION,
  type ChangelogCategory,
} from '../data/changelogData';
import { DESK_COPY } from '../data/i18n';
import type { Language } from '../types/desk';

interface ChangelogViewProps {
  lang: Language;
  onBackWorkspace: () => void;
}

const FILTER_OPTIONS: ChangelogCategory[] = ['all', 'apps', 'publishing', 'sync', 'legal_infra'];

export function ChangelogView({ lang, onBackWorkspace }: ChangelogViewProps) {
  const t = DESK_COPY[lang].changelog;
  const [filter, setFilter] = useState<ChangelogCategory>('all');

  const visibleEntries =
    filter === 'all'
      ? CHANGELOG_ENTRIES
      : CHANGELOG_ENTRIES.filter((entry) => entry.category === filter);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-[#232732] pb-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span className="text-amber-700 dark:text-amber-400 font-semibold">
              {CURRENT_DEV_VERSION} · Under Development
            </span>
            <span aria-hidden="true">·</span>
            <span>PT Galeri Langkah Bahagia Yuwana (galbay)</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t.pageTitle}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {t.pageSubtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={onBackWorkspace}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium hover:bg-slate-800 dark:hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          <span>{t.backToWorkspace}</span>
        </button>
      </div>

      {/* Honest Under Development Status Callout */}
      <div className="p-5 rounded-2xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 flex items-start gap-3.5">
        <Wrench className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-display text-sm font-bold text-amber-950 dark:text-amber-200">
            {t.devNoticeTitle}
          </div>
          <p className="text-xs text-amber-900/90 dark:text-amber-200/80 leading-relaxed max-w-[76ch]">
            {t.devNoticeBody}
          </p>
        </div>
      </div>

      {/* Category Filters */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {FILTER_OPTIONS.map((cat) => {
          const active = filter === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setFilter(cat)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'bg-white dark:bg-[#13161C] border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              {t.filters[cat]}
            </button>
          );
        })}
      </div>

      {/* Chronological Entries */}
      <div className="space-y-5">
        {visibleEntries.map((entry) => (
          <article
            key={entry.version}
            className="p-6 rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-[#232732] pb-3.5">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
                <span className="font-bold text-slate-900 dark:text-white">{entry.version}</span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="text-slate-500 dark:text-slate-400">{entry.date}</span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="text-blue-600 dark:text-blue-400">
                  {t.filters[entry.category]}
                </span>
              </div>
              <span className="font-mono text-[11px] text-amber-700 dark:text-amber-400">
                {entry.stage === 'under_development' ? 'Under Development' : 'Initial Prototype'}
              </span>
            </div>

            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {entry.title[lang]}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-[74ch]">
                {entry.summary[lang]}
              </p>
            </div>

            <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-[74ch] list-disc pl-5">
              {entry.changes[lang].map((line, idx) => (
                <li key={idx}>{line}</li>
              ))}
            </ul>
          </article>
        ))}
      </div>

      {/* Active Development Roadmap */}
      <section className="space-y-4 pt-4 border-t border-slate-200 dark:border-[#232732]">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 font-mono text-xs text-blue-600 dark:text-blue-400">
            <Compass className="w-3.5 h-3.5 shrink-0" />
            <span>ROADMAP</span>
          </div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {t.roadmapHeading}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">{t.roadmapSubtitle}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {ACTIVE_ROADMAP.map((item) => (
            <div
              key={item.id}
              className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-2"
            >
              <div className="font-mono text-[11px] text-amber-700 dark:text-amber-400">
                {item.status[lang]}
              </div>
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white leading-snug">
                {item.title[lang]}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {item.detail[lang]}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
