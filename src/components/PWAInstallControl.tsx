import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import type { Language } from '../types/desk';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  lang?: Language;
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  lang = 'id',
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  useEffect(() => {
    if (!showGuideModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowGuideModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuideModal]);

  if (isInstalled) {
    return null;
  }

  const handleTrigger = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuideModal(true);
  };

  const guideModalContent =
    showGuideModal && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-guide-title"
            data-testid="pwa-install-guide-modal"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowGuideModal(false);
            }}
          >
            <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div>
                    <h3
                      id="pwa-install-guide-title"
                      className="text-sm font-bold text-slate-900 dark:text-white"
                    >
                      {lang === 'id'
                        ? 'Pasang VZ Desk sebagai Aplikasi (PWA)'
                        : 'Install VZ Desk as an App (PWA)'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {lang === 'id'
                        ? 'Akses cepat 17 aplikasi dari layar utama & bekerja secara luring.'
                        : 'Quick access to 17 apps from your home screen & offline support.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  aria-label={lang === 'id' ? 'Tutup panduan pemasangan' : 'Close installation guide'}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isIOS ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3.5 text-xs text-slate-700 dark:text-slate-300 space-y-2">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {lang === 'id' ? 'Panduan untuk iPhone / iPad (Safari):' : 'iPhone / iPad (Safari) Guide:'}
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5">
                    <li>
                      {lang === 'id' ? (
                        <>
                          Ketuk tombol <strong>Bagikan (Share)</strong> di bilah navigasi Safari.
                        </>
                      ) : (
                        <>
                          Tap the <strong>Share</strong> button in the Safari toolbar.
                        </>
                      )}
                    </li>
                    <li>
                      {lang === 'id' ? (
                        <>
                          Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.
                        </>
                      ) : (
                        <>
                          Scroll down and tap <strong>Add to Home Screen</strong>.
                        </>
                      )}
                    </li>
                    <li>
                      {lang === 'id' ? (
                        <>
                          Ketuk <strong>Tambah</strong> di pojok kanan atas.
                        </>
                      ) : (
                        <>
                          Tap <strong>Add</strong> in the top-right corner.
                        </>
                      )}
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3.5 text-xs text-slate-700 dark:text-slate-300 space-y-2">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {lang === 'id'
                      ? 'Panduan Pemasangan Desktop / Android:'
                      : 'Desktop / Android Installation Guide:'}
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5">
                    <li>
                      {lang === 'id' ? (
                        <>
                          Klik ikon <strong>Pasang (Install)</strong> di sisi kanan bilah alamat browser (Chrome / Edge / Brave), atau buka menu browser <strong>(⋮)</strong>.
                        </>
                      ) : (
                        <>
                          Click the <strong>Install</strong> icon on the right side of your browser address bar, or open the browser menu <strong>(⋮)</strong>.
                        </>
                      )}
                    </li>
                    <li>
                      {lang === 'id' ? (
                        <>
                          Pilih <strong>Pasang VZ Desk (Install app / Add to Home screen)</strong>.
                        </>
                      ) : (
                        <>
                          Choose <strong>Install VZ Desk (Install app / Add to Home screen)</strong>.
                        </>
                      )}
                    </li>
                  </ol>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {lang === 'id' ? 'Mengerti' : 'Got it'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={handleTrigger}
        data-testid="pwa-install-btn"
        title={
          lang === 'id'
            ? 'Pasang Aplikasi VZ Desk (PWA) ke perangkat Anda'
            : 'Install VZ Desk App (PWA) to your device'
        }
        className={`inline-flex items-center gap-1.5 rounded-lg border border-blue-200 dark:border-blue-800/80 bg-blue-50/90 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'px-2.5 py-1.5 text-xs font-semibold' : 'px-3 py-1.5 text-xs font-semibold'
        }`}
      >
        {isIOS ? <Smartphone className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
        <span>{lang === 'id' ? 'Pasang Aplikasi' : 'Install App'}</span>
      </button>
      {guideModalContent}
    </>
  );
};

export const OfflineIndicator: React.FC<{ lang?: Language }> = ({ lang = 'id' }) => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      data-testid="pwa-offline-indicator"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {lang === 'id'
          ? 'Mode Luring (Offline) — Menggunakan cache lokal PWA.'
          : 'Offline Mode — Using local PWA cache.'}
      </span>
    </div>
  );
};
