import { useMemo, useState } from 'react';
import { Check, Compass, Copy, ExternalLink } from 'lucide-react';
import type { Language } from '../types/desk';
import { copyTextToClipboard, detectInAppBrowser } from '../utils/browserCompat';

interface InAppSsoNoticeProps {
  lang: Language;
  userAgentOverride?: string;
}

export function InAppSsoNotice({ lang, userAgentOverride }: InAppSsoNoticeProps) {
  const info = useMemo(() => detectInAppBrowser(userAgentOverride), [userAgentOverride]);
  const [copied, setCopied] = useState(false);

  if (!info.isInApp) return null;

  const isId = lang === 'id';

  const handleCopy = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : 'https://desk.vz.gay';
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <div
      role="note"
      data-testid="in-app-sso-notice"
      className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 space-y-2 text-xs text-amber-900 dark:text-amber-100"
    >
      <div className="flex items-start gap-2">
        <Compass className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="min-w-0 space-y-1">
          <div className="font-semibold">
            {isId
              ? `Masuk Akun VZ dibatasi di browser bawaan ${info.appName}`
              : `VZ Account sign-in is restricted inside ${info.appName}'s in-app browser`}
          </div>
          <p className="text-[11px] leading-relaxed text-amber-900/90 dark:text-amber-200/90">
            {isId ? info.hintId : info.hintEn}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-medium cursor-pointer transition-colors"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>
            {copied
              ? isId
                ? 'Tautan disalin'
                : 'Link copied'
              : isId
              ? `Salin Tautan untuk ${info.externalBrowserName}`
              : `Copy Link for ${info.externalBrowserName}`}
          </span>
        </button>

        {info.platform === 'android' && typeof window !== 'undefined' && (
          <a
            href={`intent://${window.location.host}${window.location.pathname}${window.location.search}#Intent;scheme=https;package=com.android.chrome;end`}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-500/20 text-[11px] font-medium transition-colors"
          >
            <ExternalLink className="w-3 h-3" />
            <span>{isId ? 'Buka di Chrome' : 'Open in Chrome'}</span>
          </a>
        )}
      </div>
    </div>
  );
}
