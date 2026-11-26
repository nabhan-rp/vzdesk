import { ArrowUpRight, ChevronRight } from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import { VZ_DESK_SUITE_APPS } from '../data/suiteApps';
import type { DeskDocType, Language, VzDeskGroupId } from '../types/desk';
import { ServiceIcon } from './ServiceIcon';

interface SuiteHubViewProps {
  lang: Language;
  onLaunchIntegrated: (type: DeskDocType, appTitle: string) => void;
  onSwitchSubdomain: (domain: string) => void;
}

const GROUP_ORDER: VzDeskGroupId[] = [
  'documents_publishing',
  'visual_3d',
  'analytics_math',
  'communication',
];

export function SuiteHubView({
  lang,
  onLaunchIntegrated,
  onSwitchSubdomain,
}: SuiteHubViewProps) {
  const t = DESK_COPY[lang].suite;

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-10">
      <div className="max-w-3xl">
        <p className="font-mono text-xs text-blue-600 dark:text-blue-400">
          desk.vz.gay · 17/17 Hybrid Apps · Dedicated *.vz.gay Subdomains
        </p>
        <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
          {t.title}
        </h1>
        <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
          {t.subtitle}
        </p>
      </div>

      <div className="space-y-10">
        {GROUP_ORDER.map((groupId) => {
          const apps = VZ_DESK_SUITE_APPS.filter((a) => a.group === groupId);
          const groupMeta = t.groups[groupId];

          return (
            <section key={groupId} className="space-y-4">
              <div className="border-b border-slate-200 dark:border-[#232732] pb-2.5">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  {groupMeta.title}
                </h2>
                <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  {groupMeta.subtitle}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {apps.map((app) => (
                  <div
                    key={app.id}
                    className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-[#1C202B] text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                          <ServiceIcon name={app.iconName} className="w-4 h-4" />
                        </div>
                        <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
                          {t.integratedLabel}
                        </span>
                      </div>

                      <div className="mt-3.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                          {app.name[lang]}
                        </h3>
                        <span className="font-mono text-xs text-blue-600 dark:text-blue-400">
                          {app.domain}
                        </span>
                      </div>

                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {app.reference[lang]}
                      </p>
                      <p className="mt-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {app.description[lang]}
                      </p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#1E232D] flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => onLaunchIntegrated(app.docType, app.name[lang])}
                        className="inline-flex items-center gap-1 font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>{t.openBuiltIn}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onSwitchSubdomain(app.domain)}
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>{t.launchSubdomain}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
