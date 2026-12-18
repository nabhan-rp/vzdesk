import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Maximize2, Minimize2, MonitorPlay } from 'lucide-react';
import type { Language } from '../../types/desk';
import { splitSlides } from '../../utils/markdownEngine';
import {
  getSlideTransitionMotionProps,
  resolveSlideTransition,
} from '../../utils/presentationEngine';
import {
  applyCastMessageToState,
  createInitialCastState,
  PresentationCastTransport,
  resolveCastSessionByPin,
  sanitizeCastPin,
  sanitizeCastSessionId,
  type PresentationCastDeckSnapshot,
  type PresentationCastState,
} from '../../utils/presentationCastEngine';
import { ScaledSlideViewport, SlideStageContent } from './ScaledSlideViewport';

interface PresentationAudienceStageProps {
  initialSessionId?: string | null;
  lang: Language;
}

/**
 * Pure Fullscreen Audience / Projector Stage (Screen 2).
 * Renders ONLY the 16:9 slide, live laser pointer, live ink strokes, and pure black/white curtain.
 * Zero presenter controls, notes, clocks, or chrome clutter the projected output.
 */
export function PresentationAudienceStage({
  initialSessionId = null,
  lang,
}: PresentationAudienceStageProps) {
  const isId = lang === 'id';
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [sessionId, setSessionId] = useState<string | null>(() =>
    sanitizeCastSessionId(initialSessionId)
  );
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSubmitting, setPinSubmitting] = useState(false);

  const [deck, setDeck] = useState<PresentationCastDeckSnapshot | null>(null);
  const [castState, setCastState] = useState<PresentationCastState>(() => createInitialCastState(0));
  const [connStatus, setConnStatus] = useState<
    'connecting' | 'connected' | 'local_only' | 'disconnected'
  >('connecting');
  const [sessionEnded, setSessionEnded] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [fsHintVisible, setFsHintVisible] = useState(true);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const hideHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const slides = useMemo(
    () => (deck ? splitSlides(deck.data.markdown) : []),
    [deck]
  );

  // Track native OS fullscreen state
  useEffect(() => {
    const syncFs = () => setIsNativeFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', syncFs);
    return () => document.removeEventListener('fullscreenchange', syncFs);
  }, []);

  // Auto-hide subtle 1-click fullscreen button after 3 seconds of mouse idle
  const bumpHintVisibility = useCallback(() => {
    setFsHintVisible(true);
    if (hideHintTimerRef.current) clearTimeout(hideHintTimerRef.current);
    hideHintTimerRef.current = setTimeout(() => {
      setFsHintVisible(false);
    }, 3000);
  }, []);

  useEffect(() => {
    bumpHintVisibility();
    return () => {
      if (hideHintTimerRef.current) clearTimeout(hideHintTimerRef.current);
    };
  }, [bumpHintVisibility]);

  // Connect Cast Transport (BroadcastChannel + WebSocket) once sessionId is resolved
  useEffect(() => {
    if (!sessionId) return;
    setSessionEnded(false);

    const transport = new PresentationCastTransport({
      sessionId,
      role: 'audience',
      callbacks: {
        onConnectionChange: (st) => setConnStatus(st),
        onMessage: (msg) => {
          if (msg.type === 'deck:snapshot' && msg.deck) {
            setDeck(msg.deck);
            setSessionEnded(false);
            return;
          }
          if (msg.type === 'cast:end') {
            setSessionEnded(true);
            return;
          }
          setCastState((prev) =>
            applyCastMessageToState(prev, msg, slides.length > 0 ? slides.length : undefined)
          );
        },
      },
    });
    transport.connect();
    return () => transport.destroy();
  }, [sessionId, slides.length]);

  const toggleNativeFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else if (containerRef.current?.requestFullscreen) {
      void containerRef.current.requestFullscreen().catch(() => undefined);
    } else if (document.documentElement.requestFullscreen) {
      void document.documentElement.requestFullscreen().catch(() => undefined);
    }
  }, []);

  const handlePinSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const cleanPin = sanitizeCastPin(pinInput);
      if (!cleanPin) {
        setPinError(isId ? 'Masukkan 6 digit angka PIN presentasi.' : 'Enter a 6-digit presentation PIN.');
        return;
      }
      setPinError(null);
      setPinSubmitting(true);
      const res = await resolveCastSessionByPin(cleanPin);
      setPinSubmitting(false);
      if (res.ok) {
        setSessionId(res.sessionId);
        if (typeof window !== 'undefined') {
          const nextUrl = `/present-stage?cast=${encodeURIComponent(res.sessionId)}`;
          window.history.replaceState({}, '', nextUrl);
        }
      } else {
        setPinError(res.error);
      }
    },
    [isId, pinInput]
  );

  // PIN Entry Gate when opened directly without ?cast=<sessionId>
  if (!sessionId) {
    return (
      <main
        data-testid="audience-pin-gate"
        className="fixed inset-0 bg-[#050608] text-white flex items-center justify-center p-6"
      >
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#10131A] p-7 shadow-2xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/20 text-blue-400 flex items-center justify-center shrink-0">
              <MonitorPlay className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-white">
                {isId ? 'Layar Proyektor / Audience' : 'Projector / Audience Screen'}
              </h1>
              <p className="text-xs text-slate-400">
                {isId
                  ? 'Masukkan 6 digit PIN dari perangkat presenter untuk menayangkan slide secara penuh.'
                  : 'Enter the 6-digit PIN from the presenter device to display fullscreen slides.'}
              </p>
            </div>
          </div>

          <form onSubmit={handlePinSubmit} className="space-y-3.5">
            <div>
              <label
                htmlFor="cast-pin-input"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                {isId ? 'Kode PIN (6 digit)' : '6-Digit PIN Code'}
              </label>
              <input
                id="cast-pin-input"
                data-testid="audience-pin-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                  if (pinError) setPinError(null);
                }}
                placeholder="000000"
                className="w-full px-4 py-3 rounded-xl bg-[#090B10] border border-white/15 focus:border-blue-500 focus:outline-none text-center font-mono text-2xl tracking-[0.35em] text-white placeholder:text-slate-600"
              />
            </div>

            {pinError && (
              <p role="alert" className="text-xs text-rose-400 text-center">
                {pinError}
              </p>
            )}

            <button
              type="submit"
              data-testid="audience-pin-submit"
              disabled={pinSubmitting || pinInput.length < 6}
              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer min-h-[46px]"
            >
              {pinSubmitting
                ? isId
                  ? 'Menghubungkan...'
                  : 'Connecting...'
                : isId
                ? 'Tampilkan Layar Slide'
                : 'Connect Audience Screen'}
            </button>
          </form>
        </div>
      </main>
    );
  }

  // Waiting for initial deck snapshot from Presenter Screen 1
  if (!deck || slides.length === 0) {
    return (
      <main
        ref={containerRef}
        data-testid="audience-stage-waiting"
        className="fixed inset-0 bg-black text-white flex flex-col items-center justify-center p-6 select-none"
      >
        <div className="max-w-sm text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-white/10 flex items-center justify-center">
            <MonitorPlay className="w-6 h-6 text-blue-400" />
          </div>
          <h1 className="text-lg font-semibold tracking-tight">
            {sessionEnded
              ? isId
                ? 'Sesi presentasi telah berakhir'
                : 'Presentation session ended'
              : isId
              ? 'Menunggu slide dari layar presenter...'
              : 'Waiting for slides from presenter...'}
          </h1>
          <p className="text-xs text-slate-400">
            {connStatus === 'disconnected'
              ? isId
                ? 'Mencoba menyambungkan ulang secara otomatis.'
                : 'Attempting to reconnect automatically.'
              : isId
              ? 'Pindahkan jendela ini ke layar proyektor / TV, lalu klik Layar Penuh.'
              : 'Move this window to the projector / TV display, then click Fullscreen.'}
          </p>
          <button
            type="button"
            onClick={toggleNativeFullscreen}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs font-semibold transition-colors cursor-pointer min-h-[42px]"
          >
            <Maximize2 className="w-4 h-4" />
            <span>{isId ? 'Aktifkan Layar Penuh' : 'Enter Fullscreen'}</span>
          </button>
        </div>
      </main>
    );
  }

  const safeIdx = Math.max(0, Math.min(slides.length - 1, castState.slideIndex));
  const currentSlide = slides[safeIdx] || slides[0];
  const currentMeta = deck.data.slideMeta?.[safeIdx] || {};
  const transitionCfg = resolveSlideTransition(deck.data, safeIdx);
  const slideMotion = getSlideTransitionMotionProps(
    transitionCfg.type,
    castState.direction,
    transitionCfg.durationMs,
    prefersReducedMotion
  );
  const currentStrokes = castState.strokesBySlide[safeIdx] || [];

  return (
    <main
      ref={containerRef}
      data-testid="audience-stage-live"
      data-slide-index={safeIdx}
      data-screen-overlay={castState.screenOverlay}
      onMouseMove={bumpHintVisibility}
      onTouchStart={bumpHintVisibility}
      className="fixed inset-0 bg-black overflow-hidden select-none"
    >
      {/* Pure 16:9 Projected Slide Stage (zero toolbars, notes, or navigation clutter) */}
      <ScaledSlideViewport
        fitContainer
        testId="audience-stage-viewport"
        className="w-full h-full"
      >
        <div style={{ perspective: '1200px' }} className="relative w-full h-full">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`audience-slide-${safeIdx}`}
              initial={slideMotion.initial}
              animate={slideMotion.animate}
              exit={slideMotion.exit}
              transition={slideMotion.transition}
              className="absolute inset-0 w-full h-full"
            >
              <SlideStageContent
                title={deck.title}
                markdown={currentSlide.markdown}
                slideIndex={safeIdx}
                totalSlides={slides.length}
                data={deck.data}
                meta={currentMeta}
                animStep={castState.animStep}
                showSlideNumbers={deck.showSlideNumbers}
                showFooter
                overlaySlot={
                  <>
                    {/* Live Pen & Highlighter Ink SVG Layer */}
                    {currentStrokes.length > 0 && (
                      <svg
                        viewBox="0 0 100 100"
                        preserveAspectRatio="none"
                        data-testid="audience-ink-layer"
                        className="absolute inset-0 w-full h-full pointer-events-none z-40"
                      >
                        {currentStrokes.map((stroke) => (
                          <polyline
                            key={stroke.id}
                            fill="none"
                            stroke={stroke.color}
                            strokeWidth={stroke.width}
                            strokeOpacity={stroke.opacity}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={stroke.points.map((p) => `${p.x},${p.y}`).join(' ')}
                          />
                        ))}
                      </svg>
                    )}

                    {/* Live Laser Pointer Dot */}
                    {castState.laserPos && (
                      <div
                        data-testid="audience-laser-dot"
                        style={{
                          left: `${castState.laserPos.x}%`,
                          top: `${castState.laserPos.y}%`,
                        }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-red-500 shadow-[0_0_20px_7px_rgba(239,68,68,0.85)] ring-2 ring-white pointer-events-none z-50"
                      />
                    )}
                  </>
                }
              />
            </motion.div>
          </AnimatePresence>
        </div>
      </ScaledSlideViewport>

      {/* Pure Solid Blackout (B) / Whiteout (W) Curtain — Zero hint text on projector */}
      {castState.screenOverlay !== 'none' && (
        <div
          data-testid={`audience-curtain-${castState.screenOverlay}`}
          className={`fixed inset-0 z-[60] ${
            castState.screenOverlay === 'black' ? 'bg-black' : 'bg-white'
          }`}
        />
      )}

      {/* Subtle auto-hiding Fullscreen toggle (only visible while moving pointer and NOT in native fullscreen) */}
      {!isNativeFullscreen && castState.screenOverlay === 'none' && (
        <button
          type="button"
          onClick={toggleNativeFullscreen}
          aria-label={isId ? 'Aktifkan Layar Penuh' : 'Enter Fullscreen'}
          className={`fixed bottom-4 right-4 z-[70] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-black/70 hover:bg-black/90 text-white/90 border border-white/15 text-xs font-medium backdrop-blur-xs transition-opacity duration-300 cursor-pointer ${
            fsHintVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span>{isId ? 'Layar Penuh' : 'Fullscreen'}</span>
        </button>
      )}
      {isNativeFullscreen && fsHintVisible && castState.screenOverlay === 'none' && (
        <button
          type="button"
          onClick={toggleNativeFullscreen}
          aria-label={isId ? 'Keluar Layar Penuh' : 'Exit Fullscreen'}
          className="fixed bottom-4 right-4 z-[70] p-2 rounded-xl bg-black/50 hover:bg-black/80 text-white/75 border border-white/10 transition-opacity cursor-pointer"
        >
          <Minimize2 className="w-3.5 h-3.5" />
        </button>
      )}
    </main>
  );
}
