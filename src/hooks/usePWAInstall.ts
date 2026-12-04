import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIOSDevice);

    // Safely manage Service Worker: only register in production top-level contexts,
    // and silently clean up any stale dev service workers in preview iframes
    try {
      if ('serviceWorker' in window.navigator) {
        let isTopWindow = true;
        try {
          isTopWindow = window.self === window.top;
        } catch {
          isTopWindow = false;
        }
        if (import.meta.env.PROD && isTopWindow) {
          const hadController = Boolean(window.navigator.serviceWorker.controller);
          let reloadedForUpdate = false;
          window.navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (hadController && !reloadedForUpdate) {
              reloadedForUpdate = true;
              window.location.reload();
            }
          });
          window.navigator.serviceWorker
            .register('/sw.js', { scope: '/', updateViaCache: 'none' })
            .then((reg) => {
              void reg.update().catch(() => {});
            })
            .catch(() => {
              // Silently ignore SW registration restrictions in strict browser contexts
            });
        } else if (!import.meta.env.PROD) {
          window.navigator.serviceWorker
            .getRegistrations()
            .then((regs) => {
              for (const reg of regs) {
                void reg.unregister().catch(() => {});
              }
            })
            .catch(() => {});
        }
      }
    } catch {
      // Ignore SecurityError in sandboxed cross-origin preview iframes
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
