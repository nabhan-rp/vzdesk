import { ExternalLink, Scale } from 'lucide-react';
import { CURRENT_DEV_VERSION } from '../data/changelogData';
import { DESK_COPY } from '../data/i18n';
import { ECOSYSTEM_LINKS, LEGAL_CONTACTS, PARTNER_CREDITS } from '../data/legalContent';
import type { Language, LegalTab } from '../types/desk';

interface BrandFooterProps {
  lang: Language;
  onOpenLegal: (tab: LegalTab) => void;
  onOpenChangelog: () => void;
  compact?: boolean;
}

export function BrandFooter({
  lang,
  onOpenLegal,
  onOpenChangelog,
  compact = false,
}: BrandFooterProps) {
  const f = DESK_COPY[lang].footer;

  return (
    <footer
      aria-label="VZ Desk platform identity and legal footer"
      className={`no-print border-t border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-400 ${
        compact ? 'mt-12' : 'mt-auto'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-8">
          {/* Column 1: Brand & Operator Identity */}
          <div className="lg:col-span-4 space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-blue-600 text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                VZ
              </span>
              <div className="min-w-0">
                <div className="font-display font-bold text-sm tracking-tight text-slate-900 dark:text-white">
                  VZ Desk · desk.vz.gay
                </div>
                <div className="font-mono text-[11px] text-amber-700 dark:text-amber-400 tabular-nums">
                  {CURRENT_DEV_VERSION} · {f.devStatusLabel}
                </div>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 max-w-sm">
              {f.platformTagline}
            </p>
            <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
              {f.operatorLabel}
            </p>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              <a
                href={`mailto:${LEGAL_CONTACTS.abuse}`}
                className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
              >
                {LEGAL_CONTACTS.abuse}
              </a>
              <span aria-hidden="true">·</span>
              <a
                href={`mailto:${LEGAL_CONTACTS.legal}`}
                className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
              >
                {LEGAL_CONTACTS.legal}
              </a>
              <span aria-hidden="true">·</span>
              <a
                href={`mailto:${LEGAL_CONTACTS.privacy}`}
                className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
              >
                {LEGAL_CONTACTS.privacy}
              </a>
            </div>
          </div>

          {/* Column 2: Ecosystem Links */}
          <div className="lg:col-span-3 space-y-2.5">
            <h2 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-white">
              {f.ecosystemHeading}
            </h2>
            <ul className="space-y-1.5 text-xs">
              {ECOSYSTEM_LINKS.map((item) => (
                <li key={item.label}>
                  <a
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                  >
                    <span className="font-mono">{item.label}</span>
                    <span aria-hidden="true" className="text-slate-400">·</span>
                    <span>{lang === 'id' ? item.descId : item.descEn}</span>
                    <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Legal, Compliance & Dev Changelog */}
          <div className="lg:col-span-3 space-y-2.5">
            <h2 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-white">
              {f.legalHeading}
            </h2>
            <ul className="space-y-1.5 text-xs">
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('terms')}
                  className="text-left text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                >
                  {f.termsLink}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('privacy')}
                  className="text-left text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                >
                  {f.privacyLink}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('storage')}
                  className="text-left text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                >
                  {f.storageLink}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('abuse')}
                  className="text-left text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                >
                  {f.abuseLink}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenChangelog}
                  className="inline-flex items-center gap-1.5 text-left text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                >
                  <span>{f.changelogLink}</span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="font-mono text-[11px] text-amber-700 dark:text-amber-400">
                    {CURRENT_DEV_VERSION}
                  </span>
                </button>
              </li>
            </ul>
          </div>

          {/* Column 4: Global Sponsor & Storage Partners */}
          <div className="lg:col-span-2 space-y-2.5">
            <h2 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-white">
              {f.partnersHeading}
            </h2>
            <ul className="space-y-2 text-xs">
              {PARTNER_CREDITS.map((partner) => (
                <li key={partner.name}>
                  <a
                    href={partner.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group block"
                  >
                    <div className="inline-flex items-center gap-1 font-medium text-slate-800 dark:text-slate-200 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      <span>{partner.name}</span>
                      <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {lang === 'id' ? partner.roleId : partner.roleEn}
                    </div>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Bottom Regulatory & Copyright Row */}
        <div className="pt-6 border-t border-slate-200 dark:border-[#232732] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <Scale className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>{f.complianceLine}</span>
          </div>
          <div className="font-mono text-[11px] tabular-nums">
            {f.copyrightPrefix}
          </div>
        </div>
      </div>
    </footer>
  );
}
