import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  BarChart3,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Maximize2,
  Minimize2,
  MonitorPlay,
  QrCode,
  Users,
  X,
} from 'lucide-react';
import type { FormDataModel } from '../../types/desk';
import {
  computeFormResponseAnalytics,
  normalizeFormTheme,
  resolveFormSurfaceStyle,
} from '../../utils/formEngine';

interface FormPresentModalProps {
  title: string;
  form: FormDataModel;
  publicUrl: string;
  lang: 'id' | 'en';
  onClose: () => void;
}

export const FormPresentModal: React.FC<FormPresentModalProps> = ({
  title,
  form,
  publicUrl,
  lang,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [qrExpanded, setQrExpanded] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);

  const theme = useMemo(() => normalizeFormTheme(form), [form]);
  const analytics = useMemo(
    () => computeFormResponseAnalytics(form.fields || [], form.responses || []),
    [form.fields, form.responses]
  );

  const bgStyle = useMemo(
    () =>
      resolveFormSurfaceStyle({
        mode: theme.headerMode === 'art' ? 'art' : 'art',
        artId: theme.headerArtId || 'art_ocean',
      }),
    [theme.headerArtId, theme.headerMode]
  );

  useEffect(() => {
    let active = true;
    const targetUrl = publicUrl || window.location.href;
    QRCode.toDataURL(targetUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [publicUrl]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && analytics.length > 0) {
        setActiveSlideIdx((i) => Math.min(analytics.length - 1, i + 1));
      }
      if (e.key === 'ArrowLeft' && analytics.length > 0) {
        setActiveSlideIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [analytics.length, onClose]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const activeStat = analytics[activeSlideIdx];

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-[80] flex flex-col bg-slate-950 text-white"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'id' ? 'Mode Presentasi VZ Forms' : 'VZ Forms Present Mode'}
    >
      {/* Top Presentation Bar */}
      <header className="h-14 px-5 flex items-center justify-between bg-slate-950/85 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <MonitorPlay className="w-5 h-5 text-sky-400 shrink-0" />
          <span className="text-sm font-bold truncate">{title}</span>
          <span className="text-xs text-slate-400 hidden sm:inline">·</span>
          <span className="text-xs font-medium text-slate-300 tabular-nums hidden sm:inline-flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-sky-400" />
            {(form.responses || []).length} {lang === 'id' ? 'Respons' : 'Responses'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            title={lang === 'id' ? 'Layar Penuh' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            title={lang === 'id' ? 'Tutup Presentasi' : 'Close Present Mode'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Split Stage (MS Forms Present Style) */}
      <div
        className="flex-1 flex items-center justify-center p-5 sm:p-10 overflow-auto"
        style={bgStyle}
      >
        <div className="w-full max-w-5xl bg-white/95 text-slate-900 rounded-2xl shadow-2xl border border-white/60 overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[460px]">
          {/* Left QR & Join Link Panel */}
          <div
            className={`${
              qrExpanded ? 'md:col-span-12' : 'md:col-span-4'
            } bg-slate-100/90 border-b md:border-b-0 md:border-r border-slate-200 p-6 sm:p-7 flex flex-col items-center justify-center text-center gap-4 relative transition-all`}
          >
            <button
              type="button"
              onClick={() => setQrExpanded((v) => !v)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70"
              title={qrExpanded ? 'Kecilkan QR' : 'Perbesar QR'}
            >
              {qrExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <QrCode className="w-3.5 h-3.5" />
                <span>VZ Forms Live</span>
              </div>
              <h2 className="text-lg font-bold text-slate-900">
                {lang === 'id'
                  ? 'Pindai QR atau buka tautan untuk mengisi'
                  : 'Scan the QR or use link to join'}
              </h2>
            </div>

            <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-sm">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR Code VZ Forms"
                  className={qrExpanded ? 'w-64 h-64' : 'w-44 h-44'}
                />
              ) : (
                <div className="w-44 h-44 flex items-center justify-center text-xs text-slate-400">
                  QR...
                </div>
              )}
            </div>

            <div className="w-full max-w-xs space-y-2">
              <div className="text-xs font-mono text-slate-600 break-all bg-white border border-slate-200 rounded-lg px-3 py-2">
                {publicUrl}
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(publicUrl);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white transition-opacity hover:opacity-95"
                style={{ backgroundColor: theme.accentColor }}
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>
                  {copied
                    ? lang === 'id'
                      ? 'Tautan Disalin'
                      : 'Link Copied'
                    : lang === 'id'
                      ? 'Salin Tautan'
                      : 'Copy link'}
                </span>
              </button>
            </div>
          </div>

          {/* Right Live Results Panel */}
          {!qrExpanded && (
            <div className="md:col-span-8 p-6 sm:p-8 flex flex-col justify-between gap-6">
              {analytics.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 py-12">
                  <BarChart3 className="w-12 h-12 text-slate-300" />
                  <h3 className="text-lg font-bold text-slate-800">
                    {lang === 'id'
                      ? 'Tambahkan pertanyaan agar hasil langsung muncul di sini.'
                      : 'Add your questions and results will be shown here.'}
                  </h3>
                  <p className="text-sm text-slate-500 max-w-md">
                    {lang === 'id'
                      ? 'Grafik ringkasan jawaban akan terbarui otomatis seiring responden mengirimkan formulir.'
                      : 'Live summary charts will update automatically as respondents submit answers.'}
                  </p>
                </div>
              ) : (
                <>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 tabular-nums">
                        {lang === 'id' ? 'Pertanyaan' : 'Question'} {activeSlideIdx + 1} /{' '}
                        {analytics.length}
                      </span>
                      <span className="text-xs font-semibold text-slate-600 tabular-nums">
                        {activeStat.answeredCount} {lang === 'id' ? 'jawaban masuk' : 'responses'}
                      </span>
                    </div>

                    <h3 className="text-xl sm:text-2xl font-bold text-slate-900 leading-snug">
                      {activeStat.label}
                    </h3>

                    {activeStat.averageNumeric !== undefined && (
                      <div className="inline-flex items-baseline gap-2 px-4 py-2.5 rounded-xl bg-slate-100 border border-slate-200">
                        <span className="text-xs font-semibold text-slate-500">
                          {lang === 'id' ? 'Nilai Rata-rata' : 'Average Score'}
                        </span>
                        <span className="text-2xl font-extrabold tabular-nums text-slate-900">
                          {activeStat.averageNumeric}
                        </span>
                      </div>
                    )}

                    {activeStat.optionCounts.length > 0 ? (
                      <div className="space-y-3 pt-2">
                        {activeStat.optionCounts.map((opt) => (
                          <div key={opt.label} className="space-y-1">
                            <div className="flex items-center justify-between text-sm">
                              <span className="font-medium text-slate-800 truncate pr-3">
                                {opt.label}
                              </span>
                              <span className="text-xs font-bold tabular-nums text-slate-600 shrink-0">
                                {opt.count} ({opt.percent}%)
                              </span>
                            </div>
                            <div className="h-3 rounded-full bg-slate-100 overflow-hidden border border-slate-200/70">
                              <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{
                                  width: `${opt.percent}%`,
                                  backgroundColor: theme.accentColor,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : activeStat.recentTexts.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                        {activeStat.recentTexts.map((txt, idx) => (
                          <div
                            key={`${idx}_${txt.slice(0, 12)}`}
                            className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800"
                          >
                            {txt}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="py-10 text-center text-sm text-slate-400">
                        {lang === 'id'
                          ? 'Menunggu jawaban responden pertama...'
                          : 'Waiting for the first response...'}
                      </div>
                    )}
                  </div>

                  {/* Slide Pager */}
                  <div className="flex items-center justify-between pt-4 border-t border-slate-200">
                    <button
                      type="button"
                      disabled={activeSlideIdx === 0}
                      onClick={() => setActiveSlideIdx((i) => Math.max(0, i - 1))}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>{lang === 'id' ? 'Sebelumnya' : 'Previous'}</span>
                    </button>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {activeSlideIdx + 1} / {analytics.length}
                    </div>
                    <button
                      type="button"
                      disabled={activeSlideIdx >= analytics.length - 1}
                      onClick={() =>
                        setActiveSlideIdx((i) => Math.min(analytics.length - 1, i + 1))
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <span>{lang === 'id' ? 'Berikutnya' : 'Next'}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
