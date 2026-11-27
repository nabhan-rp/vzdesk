/**
 * Cross-browser, cross-OS, and mobile/desktop compatibility utilities
 * for Chrome, Safari (macOS & iOS), Firefox, Edge, and mobile WebViews.
 */

const memoryStorageFallback = new Map<string, string>();

export function safeStorageGet(key: string): string | null {
  if (typeof window !== 'undefined') {
    try {
      const value = window.localStorage.getItem(key);
      if (value !== null) return value;
    } catch {
      // Blocked in Safari Private / Firefox strict tracking / sandboxed iframes
    }
  }
  return memoryStorageFallback.get(key) ?? null;
}

export function safeStorageSet(key: string, value: string): boolean {
  memoryStorageFallback.set(key, value);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch {
      // QuotaExceededError or SecurityError — keep in session memory
    }
  }
  return false;
}

export function safeStorageRemove(key: string): void {
  memoryStorageFallback.delete(key);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore restricted storage environments
    }
  }
}

/**
 * Copies text across modern Clipboard API and legacy/iOS Safari/Firefox/HTTP fallback.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback (e.g. non-HTTPS, iframe permissions, Safari focus quirks)
    }
  }

  if (typeof document === 'undefined') return false;

  const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.setAttribute('aria-hidden', 'true');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  // 16px prevents iOS Safari from auto-zooming when focusing the temporary textarea
  textarea.style.fontSize = '16px';
  document.body.appendChild(textarea);

  let ok = false;
  try {
    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  } finally {
    document.body.removeChild(textarea);
    try {
      activeEl?.focus({ preventScroll: true });
    } catch {
      // Ignore focus restore error
    }
  }
  return ok;
}

/**
 * Safari 13 / older iOS WebView compatible MediaQueryList listener helper.
 */
export function addMediaQueryListener(
  mq: MediaQueryList,
  handler: (event: MediaQueryListEvent | MediaQueryList) => void
): () => void {
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }
  const legacyMq = mq as MediaQueryList & {
    addListener?: (cb: (e: MediaQueryListEvent) => void) => void;
    removeListener?: (cb: (e: MediaQueryListEvent) => void) => void;
  };
  if (typeof legacyMq.addListener === 'function') {
    legacyMq.addListener(handler);
    return () => legacyMq.removeListener?.(handler);
  }
  return () => {};
}

export interface VideoRecordingConfig {
  mimeType: string;
  outputMime: string;
  extension: 'mp4' | 'webm' | '3gp' | 'mpeg';
}

/**
 * Selects the best browser-supported MediaRecorder codec and ensures the
 * downloaded file extension & MIME always match the true recorded container
 * (preventing WebM bytes saved as corrupt .mp4 on Chrome/Firefox/Linux).
 */
export function selectBestVideoRecordingConfig(
  requestedFormat: 'mp4' | 'mpeg' | '3gp' | 'webm',
  isTypeSupportedFn?: (mime: string) => boolean
): VideoRecordingConfig | null {
  const check =
    isTypeSupportedFn ??
    ((mime: string) =>
      typeof MediaRecorder !== 'undefined' &&
      typeof MediaRecorder.isTypeSupported === 'function' &&
      MediaRecorder.isTypeSupported(mime));

  const mimeCandidates: Record<typeof requestedFormat, string[]> = {
    mp4: ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'],
    mpeg: ['video/mpeg', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'],
    '3gp': ['video/3gpp', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'],
    webm: ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4;codecs=avc1', 'video/mp4'],
  };

  const matched = mimeCandidates[requestedFormat].find((candidate) => {
    try {
      return check(candidate);
    } catch {
      return false;
    }
  });

  if (!matched) return null;

  const baseMime = matched.split(';')[0].trim().toLowerCase();
  if (baseMime === 'video/mp4') {
    return { mimeType: matched, outputMime: 'video/mp4', extension: 'mp4' };
  }
  if (baseMime === 'video/3gpp') {
    return { mimeType: matched, outputMime: 'video/3gpp', extension: '3gp' };
  }
  if (baseMime === 'video/mpeg') {
    return { mimeType: matched, outputMime: 'video/mpeg', extension: 'mpeg' };
  }
  return { mimeType: matched, outputMime: 'video/webm', extension: 'webm' };
}

/**
 * Ensures serialized SVG markup has explicit xmlns and numeric width/height attributes
 * so Firefox (NS_ERROR_NOT_AVAILABLE) and Safari render it reliably onto <canvas>.
 */
export function prepareSvgXmlForRasterization(
  rawXml: string,
  width: number,
  height: number
): string {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  return rawXml.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    let nextAttrs = attrs
      .replace(/\s+width=(?:"[^"]*"|'[^']*')/gi, '')
      .replace(/\s+height=(?:"[^"]*"|'[^']*')/gi, '');
    if (!/\bxmlns=/i.test(nextAttrs)) {
      nextAttrs = ` xmlns="http://www.w3.org/2000/svg"${nextAttrs}`;
    }
    if (!/\bxmlns:xlink=/i.test(nextAttrs)) {
      nextAttrs = `${nextAttrs} xmlns:xlink="http://www.w3.org/1999/xlink"`;
    }
    return `<svg${nextAttrs} width="${safeW}" height="${safeH}">`;
  });
}

/**
 * Detects Safari/older-browser fallback when canvas.toDataURL('image/webp')
 * silently emits image/png, ensuring extension matches the real image bytes.
 */
export function resolveActualCanvasFormat(
  requestedFormat: 'png' | 'jpg' | 'webp',
  actualDataUrlOrMime: string
): { ext: 'png' | 'jpg' | 'webp'; mime: string } {
  const lower = actualDataUrlOrMime.toLowerCase();
  if (lower.startsWith('data:image/webp') || lower === 'image/webp') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  if (lower.startsWith('data:image/jpeg') || lower === 'image/jpeg') {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (lower.startsWith('data:image/png') || lower === 'image/png') {
    return { ext: 'png', mime: 'image/png' };
  }
  if (requestedFormat === 'jpg') return { ext: 'jpg', mime: 'image/jpeg' };
  if (requestedFormat === 'webp') return { ext: 'webp', mime: 'image/webp' };
  return { ext: 'png', mime: 'image/png' };
}

export function triggerPrintDialog(): void {
  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    window.print();
  }
}

export interface InAppBrowserInfo {
  isInApp: boolean;
  appName: string;
  platform: 'ios' | 'android' | 'desktop';
  externalBrowserName: 'Safari' | 'Chrome' | 'Browser';
  hintId: string;
  hintEn: string;
}

const IN_APP_PATTERNS: Array<{ pattern: RegExp; name: string }> = [
  { pattern: /WhatsApp/i, name: 'WhatsApp' },
  { pattern: /Instagram/i, name: 'Instagram' },
  { pattern: /Barcelona|Threads/i, name: 'Threads' },
  { pattern: /BytedanceWebview|ByteLocale|TikTok|musical_ly|Trill/i, name: 'TikTok' },
  { pattern: /Discord/i, name: 'Discord' },
  { pattern: /\bLine\//i, name: 'LINE' },
  { pattern: /Telegram/i, name: 'Telegram' },
  { pattern: /Shopee/i, name: 'Shopee' },
  { pattern: /Gojek|Go-Jek/i, name: 'Gojek' },
  { pattern: /Grab\//i, name: 'Grab' },
  { pattern: /FBAN|FBAV|FB_IAB|FBIOS|FB4A|Messenger/i, name: 'Facebook / Messenger' },
  { pattern: /Snapchat/i, name: 'Snapchat' },
  { pattern: /LinkedInApp/i, name: 'LinkedIn' },
  { pattern: /Twitter|X-App/i, name: 'X / Twitter' },
  { pattern: /MicroMessenger/i, name: 'WeChat' },
];

/**
 * Detects external In-App Browsers and embedded Android/iOS WebViews where
 * Auth0 / Google OAuth SSO redirects or third-party cookies are commonly blocked.
 */
export function detectInAppBrowser(userAgent?: string): InAppBrowserInfo {
  const ua =
    typeof userAgent === 'string'
      ? userAgent
      : typeof navigator !== 'undefined'
      ? navigator.userAgent || ''
      : '';

  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const platform: InAppBrowserInfo['platform'] = isIos
    ? 'ios'
    : isAndroid
    ? 'android'
    : 'desktop';
  const externalBrowserName: InAppBrowserInfo['externalBrowserName'] = isIos
    ? 'Safari'
    : isAndroid
    ? 'Chrome'
    : 'Browser';

  const makeHint = (appLabel: string): { hintId: string; hintEn: string } => {
    if (isIos) {
      return {
        hintId: `Ketuk ikon menu (••• atau kompas) di ${appLabel}, lalu pilih "Buka di Safari" agar login Galbay SSO berjalan lancar.`,
        hintEn: `Tap the menu (••• or compass icon) in ${appLabel} and choose "Open in Safari" so Galbay SSO sign-in works reliably.`,
      };
    }
    if (isAndroid) {
      return {
        hintId: `Ketuk ikon titik tiga (⋮) di pojok kanan atas ${appLabel}, lalu pilih "Buka di Chrome" agar login Galbay SSO tidak terblokir.`,
        hintEn: `Tap the three-dot menu (⋮) in the top-right of ${appLabel} and choose "Open in Chrome" so Galbay SSO sign-in is not blocked.`,
      };
    }
    return {
      hintId: `Salin tautan ini dan buka di browser utama (Chrome/Safari/Firefox) agar login Galbay SSO tidak terblokir WebView ${appLabel}.`,
      hintEn: `Copy this link and open it in your main browser (Chrome/Safari/Firefox) so Galbay SSO is not blocked by ${appLabel}'s WebView.`,
    };
  };

  for (const entry of IN_APP_PATTERNS) {
    if (entry.pattern.test(ua)) {
      const hints = makeHint(entry.name);
      return {
        isInApp: true,
        appName: entry.name,
        platform,
        externalBrowserName,
        ...hints,
      };
    }
  }

  // Generic Android WebView (`; wv)` or `Version/X.Y Chrome/... Mobile`)
  const isAndroidWebView =
    isAndroid && (/\bwv\b/i.test(ua) || (/Version\/\d+\.\d+/i.test(ua) && /Chrome\//i.test(ua) && !/SamsungBrowser|EdgA|OPR|Firefox/i.test(ua)));
  if (isAndroidWebView) {
    const hints = makeHint('Android WebView');
    return {
      isInApp: true,
      appName: 'Android WebView',
      platform: 'android',
      externalBrowserName: 'Chrome',
      ...hints,
    };
  }

  // Generic iOS WKWebView (AppleWebKit present without Safari/, CriOS/, FxiOS/, EdgiOS/)
  const isIosWebView =
    isIos &&
    /AppleWebKit/i.test(ua) &&
    !/Safari\//i.test(ua) &&
    !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  if (isIosWebView) {
    const hints = makeHint('iOS WebView');
    return {
      isInApp: true,
      appName: 'iOS WebView',
      platform: 'ios',
      externalBrowserName: 'Safari',
      ...hints,
    };
  }

  return {
    isInApp: false,
    appName: '',
    platform,
    externalBrowserName,
    hintId: '',
    hintEn: '',
  };
}



