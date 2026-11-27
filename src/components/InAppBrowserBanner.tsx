import { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, ShieldAlert, X } from 'lucide-react';
import type { Language } from '../types/desk';
import { copyTextToClipboard, detectInAppBrowser } from '../utils/browserCompat';

interface InAppBrowserBannerProps {
  lang: Language;
  userAgentOverride?: string;
}

export function InAppBrowserBanner({ lang, userAgentOverride }: InAppBrowserBannerProps) {
  const info = useMemo(() => detectInAppBrowser(userAgentOverride), [userAgentOverride]);
  const [dismissed, setDismissed] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!info.isInApp || dismissed) return null;

  const isId = lang === 'id';

  const handleCopyLink = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : 'https://desk.vz.gay';
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <div
      role="status"
      data-testid="in-app-browser-banner"
      className="w-full pt-safe px-safe bg-amber-50 dark:bg-[#1E170B] border-b border-amber-200 dark:border-amber-500/30 text-amber-950 dark:text-amber-100 no-print"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
          <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
          <div className="min-w-0 leading-snug">
            <span className="font-semibold">
              {isId
                ? `Browser bawaan ${info.appName} terdeteksi.`
                : `${info.appName} in-app browser detected.`}
            </span>{' '}
            <span className="text-amber-900/90 dark:text-amber-200/90">
              {isId ? info.hintId : info.hintEn}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-medium text-[11px] transition-colors cursor-pointer whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>
              {copied
                ? isId
                  ? 'Tautan Disalin'
                  : 'Link Copied'
                : isId
                ? `Salin untuk ${info.externalBrowserName}`
                : `Copy for ${info.externalBrowserName}`}
            </span>
          </button>

          {info.platform === 'android' && typeof window !== 'undefined' && (
            <a
              href={`intent://${window.location.host}${window.location.pathname}${window.location.search}#Intent;scheme=https;package=com.android.chrome;end`}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-white/80 dark:bg-amber-500/10 text-amber-900 dark:text-amber-200 font-medium text-[11px] hover:bg-white dark:hover:bg-amber-500/20 transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3 h-3" />
              <span>{isId ? 'Buka Chrome' : 'Open Chrome'}</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label={isId ? 'Tutup peringatan browser bawaan' : 'Dismiss in-app browser notice'}
            className="p-1.5 rounded-lg text-amber-700 dark:text-amber-300 hover:bg-amber-200/60 dark:hover:bg-amber-500/20 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
