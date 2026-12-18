import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  Hand,
  Highlighter,
  Pause,
  PenTool,
  Play,
  RotateCcw,
  Smartphone,
  Target,
} from 'lucide-react';
import type { Language } from '../../types/desk';
import { splitSlides } from '../../utils/markdownEngine';
import { computeSlideAnimationSteps } from '../../utils/presentationEngine';
import {
  applyCastMessageToState,
  clampNormalizedCoord,
  createInitialCastState,
  PresentationCastTransport,
  sanitizeCastSessionId,
  sanitizePresenterToken,
  type CastInkStroke,
  type PresentationCastDeckSnapshot,
  type PresentationCastState,
} from '../../utils/presentationCastEngine';
import { ScaledSlideViewport, SlideStageContent } from './ScaledSlideViewport';

interface PresentationRemoteConsoleProps {
  sessionId: string | null;
  presenterToken: string | null;
  lang: Language;
}

type RemoteTouchTool = 'swipe' | 'laser' | 'pen' | 'highlighter';

const REMOTE_INK_COLORS = ['#EF4444', '#2563EB', '#10B981', '#F59E0B', '#FFFFFF'];

function formatTimer(totalSec: number): string {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Mobile Presenter Remote Console (`/present-remote`).
 * Touch-first ergonomics with >=48px Prev/Next thumb bar, finger laser/pen/highlighter touchpad,
 * Black/White screen curtain, timer, next slide preview, and scrollable speaker notes.
 */
export function PresentationRemoteConsole({
  sessionId: rawSessionId,
  presenterToken: rawPresenterToken,
  lang,
}: PresentationRemoteConsoleProps) {
  const isId = lang === 'id';
  const sessionId = useMemo(() => sanitizeCastSessionId(rawSessionId), [rawSessionId]);
  const presenterToken = useMemo(
    () => sanitizePresenterToken(rawPresenterToken),
    [rawPresenterToken]
  );

  const [deck, setDeck] = useState<PresentationCastDeckSnapshot | null>(null);
  const [castState, setCastState] = useState<PresentationCastState>(() => createInitialCastState(0));
  const [connStatus, setConnStatus] = useState<
    'connecting' | 'connected' | 'local_only' | 'disconnected'
  >('connecting');
  const [tool, setTool] = useState<RemoteTouchTool>('swipe');
  const [inkColor, setInkColor] = useState('#EF4444');
  const [notesFontSize, setNotesFontSize] = useState(15);

  const transportRef = useRef<PresentationCastTransport | null>(null);
  const touchpadRef = useRef<HTMLDivElement | null>(null);
  const activeStrokeRef = useRef<CastInkStroke | null>(null);
  const lastLaserSentRef = useRef<number>(0);
  const swipeStartXRef = useRef<number | null>(null);

  const slides = useMemo(() => (deck ? splitSlides(deck.data.markdown) : []), [deck]);
  const safeIdx = Math.max(0, Math.min(Math.max(0, slides.length - 1), castState.slideIndex));
  const currentSlide = slides[safeIdx] || null;
  const nextSlide = slides[safeIdx + 1] || null;
  const currentMeta = deck?.data.slideMeta?.[safeIdx] || {};
  const nextMeta = deck?.data.slideMeta?.[safeIdx + 1] || {};
  const currentElements = useMemo(() => currentMeta.elements || [], [currentMeta.elements]);
  const timeline = useMemo(() => computeSlideAnimationSteps(currentElements), [currentElements]);
  const currentStrokes = castState.strokesBySlide[safeIdx] || [];

  // Connect Cast Transport as paired remote controller
  useEffect(() => {
    if (!sessionId || !presenterToken) return;
    const transport = new PresentationCastTransport({
      sessionId,
      role: 'remote',
      presenterToken,
      callbacks: {
        onConnectionChange: (st) => setConnStatus(st),
        onMessage: (msg) => {
          if (msg.type === 'deck:snapshot' && msg.deck) {
            setDeck(msg.deck);
            return;
          }
          setCastState((prev) =>
            applyCastMessageToState(prev, msg, slides.length > 0 ? slides.length : undefined)
          );
        },
      },
    });
    transportRef.current = transport;
    transport.connect();
    return () => {
      transport.destroy();
      transportRef.current = null;
    };
  }, [sessionId, presenterToken, slides.length]);

  const stepForward = useCallback(() => {
    if (slides.length === 0) return;
    if (castState.animStep < timeline.totalClickSteps) {
      const nextStep = castState.animStep + 1;
      setCastState((prev) => ({ ...prev, animStep: nextStep, direction: 1 }));
      transportRef.current?.send({
        type: 'slide:change',
        slideIndex: safeIdx,
        direction: 1,
        animStep: nextStep,
      });
      return;
    }
    if (safeIdx < slides.length - 1) {
      const nextIdx = safeIdx + 1;
      setCastState((prev) => ({
        ...prev,
        slideIndex: nextIdx,
        direction: 1,
        animStep: 0,
        laserPos: null,
      }));
      transportRef.current?.send({
        type: 'slide:change',
        slideIndex: nextIdx,
        direction: 1,
        animStep: 0,
      });
    }
  }, [castState.animStep, safeIdx, slides.length, timeline.totalClickSteps]);

  const stepBackward = useCallback(() => {
    if (slides.length === 0) return;
    if (castState.animStep > 0) {
      const prevStep = castState.animStep - 1;
      setCastState((prev) => ({ ...prev, animStep: prevStep, direction: -1 }));
      transportRef.current?.send({
        type: 'slide:change',
        slideIndex: safeIdx,
        direction: -1,
        animStep: prevStep,
      });
      return;
    }
    if (safeIdx > 0) {
      const prevIdx = safeIdx - 1;
      setCastState((prev) => ({
        ...prev,
        slideIndex: prevIdx,
        direction: -1,
        animStep: 0,
        laserPos: null,
      }));
      transportRef.current?.send({
        type: 'slide:change',
        slideIndex: prevIdx,
        direction: -1,
        animStep: 0,
      });
    }
  }, [castState.animStep, safeIdx, slides.length]);

  const toggleOverlay = useCallback((target: 'black' | 'white') => {
    setCastState((prev) => {
      const next = prev.screenOverlay === target ? 'none' : target;
      transportRef.current?.send({ type: 'overlay:change', screenOverlay: next });
      return { ...prev, screenOverlay: next };
    });
  }, []);

  const clearCurrentInk = useCallback(() => {
    setCastState((prev) => applyCastMessageToState(prev, { type: 'ink:clear', slideIndex: safeIdx }));
    transportRef.current?.send({ type: 'ink:clear', slideIndex: safeIdx });
  }, [safeIdx]);

  const toggleTimerRunning = useCallback(() => {
    setCastState((prev) => {
      const nextRunning = !prev.timerRunning;
      transportRef.current?.send({
        type: 'timer:sync',
        timerSec: prev.timerSec,
        timerRunning: nextRunning,
      });
      return { ...prev, timerRunning: nextRunning };
    });
  }, []);

  const resetTimer = useCallback(() => {
    setCastState((prev) => {
      transportRef.current?.send({ type: 'timer:sync', timerSec: 0, timerRunning: prev.timerRunning });
      return { ...prev, timerSec: 0 };
    });
  }, []);

  const getTouchpadPct = (e: React.PointerEvent<HTMLDivElement>): { x: number; y: number } | null => {
    const rect = touchpadRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: clampNormalizedCoord(((e.clientX - rect.left) / rect.width) * 100),
      y: clampNormalizedCoord(((e.clientY - rect.top) / rect.height) * 100),
    };
  };

  const handleTouchpadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool === 'swipe') {
      swipeStartXRef.current = e.clientX;
      return;
    }
    const pt = getTouchpadPct(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);

    if (tool === 'laser') {
      setCastState((prev) => ({ ...prev, laserPos: pt }));
      transportRef.current?.send({ type: 'laser:move', pos: pt });
      return;
    }

    const stroke: CastInkStroke = {
      id: `rm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      color: tool === 'highlighter' ? '#FACC15' : inkColor,
      width: tool === 'highlighter' ? 2.4 : 0.7,
      opacity: tool === 'highlighter' ? 0.42 : 0.95,
      points: [pt],
    };
    activeStrokeRef.current = stroke;
    setCastState((prev) =>
      applyCastMessageToState(prev, { type: 'ink:upsert', slideIndex: safeIdx, stroke })
    );
    transportRef.current?.send({ type: 'ink:upsert', slideIndex: safeIdx, stroke });
  };

  const handleTouchpadPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool === 'swipe') return;
    const pt = getTouchpadPct(e);
    if (!pt) return;

    if (tool === 'laser') {
      if (e.buttons === 0 && e.pointerType === 'mouse') return;
      setCastState((prev) => ({ ...prev, laserPos: pt }));
      const now = performance.now();
      if (now - lastLaserSentRef.current >= 32) {
        lastLaserSentRef.current = now;
        transportRef.current?.send({ type: 'laser:move', pos: pt });
      }
      return;
    }

    const current = activeStrokeRef.current;
    if (!current) return;
    const nextStroke: CastInkStroke = {
      ...current,
      points: [...current.points, pt].slice(-400),
    };
    activeStrokeRef.current = nextStroke;
    setCastState((prev) =>
      applyCastMessageToState(prev, { type: 'ink:upsert', slideIndex: safeIdx, stroke: nextStroke })
    );
    const now = performance.now();
    if (now - lastLaserSentRef.current >= 40) {
      lastLaserSentRef.current = now;
      transportRef.current?.send({ type: 'ink:upsert', slideIndex: safeIdx, stroke: nextStroke });
    }
  };

  const handleTouchpadPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool === 'swipe') {
      if (swipeStartXRef.current !== null) {
        const dx = e.clientX - swipeStartXRef.current;
        if (dx <= -42) stepForward();
        else if (dx >= 42) stepBackward();
      }
      swipeStartXRef.current = null;
      return;
    }
    if (tool === 'laser') {
      setCastState((prev) => ({ ...prev, laserPos: null }));
      transportRef.current?.send({ type: 'laser:move', pos: null });
      return;
    }
    if (activeStrokeRef.current) {
      transportRef.current?.send({
        type: 'ink:upsert',
        slideIndex: safeIdx,
        stroke: activeStrokeRef.current,
      });
      activeStrokeRef.current = null;
    }
  };

  if (!sessionId || !presenterToken) {
    return (
      <main
        data-testid="remote-invalid-link"
        className="min-h-[100dvh] bg-[#0B0D11] text-white flex items-center justify-center p-6"
      >
        <div className="max-w-sm text-center space-y-3 rounded-2xl border border-white/10 bg-[#13161C] p-6">
          <Smartphone className="w-8 h-8 mx-auto text-blue-400" />
          <h1 className="text-base font-semibold">
            {isId ? 'Tautan Remote Tidak Valid' : 'Invalid Remote Link'}
          </h1>
          <p className="text-xs text-slate-400">
            {isId
              ? 'Pindai ulang kode QR dari menu Layar 2 / Cast pada perangkat presenter.'
              : 'Scan the QR code again from the Screen 2 / Cast menu on the presenter device.'}
          </p>
        </div>
      </main>
    );
  }

  return (
    <main
      data-testid="remote-console-page"
      className="min-h-[100dvh] bg-[#0B0D11] text-white flex flex-col select-none"
    >
      {/* Compact Header */}
      <header className="px-3.5 py-2.5 border-b border-white/10 bg-[#11141B] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <p className="text-xs font-semibold truncate text-white">
            {deck?.title || (isId ? 'Remote Presenter' : 'Presenter Remote')}
          </p>
          <p className="text-[11px] font-mono text-slate-400 tabular-nums">
            {slides.length > 0
              ? `Slide ${safeIdx + 1} / ${slides.length}`
              : isId
              ? 'Menyinkronkan slide...'
              : 'Syncing slides...'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/8 text-xs font-mono tabular-nums">
            <span>{formatTimer(castState.timerSec)}</span>
            <button
              type="button"
              onClick={toggleTimerRunning}
              aria-label={castState.timerRunning ? 'Pause timer' : 'Resume timer'}
              className="p-1 text-slate-300 hover:text-white cursor-pointer"
            >
              {castState.timerRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={resetTimer}
              aria-label="Reset timer"
              className="p-1 text-slate-300 hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
          <span
            aria-label={connStatus}
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              connStatus === 'connected'
                ? 'bg-emerald-400'
                : connStatus === 'local_only'
                ? 'bg-blue-400'
                : 'bg-amber-400 animate-pulse'
            }`}
          />
        </div>
      </header>

      {/* Scrollable Body: Live Touchpad Preview + Tools + Next Slide + Speaker Notes */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3 pb-28">
        {/* Live Touchpad 16:9 Slide Preview */}
        <div className="space-y-2">
          <div
            ref={touchpadRef}
            data-testid="remote-slide-touchpad"
            onPointerDown={handleTouchpadPointerDown}
            onPointerMove={handleTouchpadPointerMove}
            onPointerUp={handleTouchpadPointerUp}
            onPointerCancel={handleTouchpadPointerUp}
            className={`relative rounded-xl overflow-hidden border border-white/15 bg-black ${
              tool === 'swipe' ? 'touch-pan-y' : 'touch-none cursor-crosshair'
            }`}
          >
            {deck && currentSlide ? (
              <ScaledSlideViewport>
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
                      {currentStrokes.length > 0 && (
                        <svg
                          viewBox="0 0 100 100"
                          preserveAspectRatio="none"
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
                      {castState.laserPos && (
                        <div
                          style={{
                            left: `${castState.laserPos.x}%`,
                            top: `${castState.laserPos.y}%`,
                          }}
                          className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-red-500 shadow-[0_0_16px_5px_rgba(239,68,68,0.8)] ring-2 ring-white pointer-events-none z-50"
                        />
                      )}
                    </>
                  }
                />
              </ScaledSlideViewport>
            ) : (
              <div className="aspect-video flex items-center justify-center text-xs text-slate-400">
                {isId ? 'Menunggu pratinjau slide...' : 'Waiting for slide preview...'}
              </div>
            )}

            {castState.screenOverlay !== 'none' && (
              <div className="absolute inset-x-0 bottom-0 bg-amber-500/95 text-slate-950 text-[11px] font-semibold text-center py-1 px-2 z-50">
                {castState.screenOverlay === 'black'
                  ? isId
                    ? 'Layar proyektor sedang HITAM — ketuk tombol Hitam untuk tampilkan lagi'
                    : 'Projector screen is BLACK — tap Black again to restore'
                  : isId
                  ? 'Layar proyektor sedang PUTIH — ketuk tombol Putih untuk tampilkan lagi'
                  : 'Projector screen is WHITE — tap White again to restore'}
              </div>
            )}
          </div>

          {/* Touchpad Tool Selector & Curtain Controls */}
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { id: 'swipe', label: isId ? 'Geser' : 'Swipe', icon: Hand },
                { id: 'laser', label: 'Laser', icon: Target },
                { id: 'pen', label: isId ? 'Pena' : 'Pen', icon: PenTool },
                { id: 'highlighter', label: isId ? 'Stabilo' : 'Highlight', icon: Highlighter },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                data-testid={`remote-tool-${id}`}
                onClick={() => setTool(id)}
                className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl text-[11px] font-medium border transition-colors cursor-pointer min-h-[48px] ${
                  tool === id
                    ? 'bg-blue-600 border-blue-500 text-white'
                    : 'bg-[#151923] border-white/10 text-slate-300 hover:bg-[#1C2230]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Ink Colors + Clear + Black/White Curtain Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1.5">
              {tool === 'pen' &&
                REMOTE_INK_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Ink color ${color}`}
                    onClick={() => setInkColor(color)}
                    style={{ backgroundColor: color }}
                    className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                      inkColor === color ? 'border-white scale-110' : 'border-white/25'
                    }`}
                  />
                ))}
              {currentStrokes.length > 0 && (
                <button
                  type="button"
                  data-testid="remote-clear-ink"
                  onClick={clearCurrentInk}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-medium cursor-pointer min-h-[36px]"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>{isId ? 'Hapus' : 'Clear'}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 ml-auto">
              <button
                type="button"
                data-testid="remote-overlay-black"
                onClick={() => toggleOverlay('black')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer min-h-[36px] ${
                  castState.screenOverlay === 'black'
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-[#151923] border-white/15 text-slate-200'
                }`}
              >
                {isId ? 'Hitam' : 'Black'}
              </button>
              <button
                type="button"
                data-testid="remote-overlay-white"
                onClick={() => toggleOverlay('white')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer min-h-[36px] ${
                  castState.screenOverlay === 'white'
                    ? 'bg-white text-slate-950 border-white'
                    : 'bg-[#151923] border-white/15 text-slate-200'
                }`}
              >
                {isId ? 'Putih' : 'White'}
              </button>
            </div>
          </div>
        </div>

        {/* Speaker Notes Card */}
        <section className="rounded-xl border border-white/10 bg-[#131722] p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              {isId ? 'Catatan Pembicara' : 'Speaker Notes'}
            </span>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => setNotesFontSize((s) => Math.max(12, s - 2))}
                className="px-2 py-1 rounded bg-white/10 text-xs cursor-pointer"
              >
                A-
              </button>
              <button
                type="button"
                onClick={() => setNotesFontSize((s) => Math.min(24, s + 2))}
                className="px-2 py-1 rounded bg-white/10 text-xs cursor-pointer"
              >
                A+
              </button>
            </div>
          </div>
          <p
            style={{ fontSize: `${notesFontSize}px` }}
            className="text-slate-200 leading-relaxed whitespace-pre-wrap"
          >
            {deck?.data.speakerNotes?.[safeIdx]?.trim() ||
              (isId ? 'Tidak ada catatan untuk slide ini.' : 'No speaker notes for this slide.')}
          </p>
        </section>

        {/* Next Slide Compact Preview */}
        {deck && nextSlide && (
          <section className="rounded-xl border border-white/10 bg-[#131722] p-3 space-y-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              {isId ? `Slide Berikutnya (${safeIdx + 2})` : `Next Slide (${safeIdx + 2})`}
            </span>
            <div className="rounded-lg overflow-hidden border border-white/10 max-w-[260px]">
              <ScaledSlideViewport>
                <SlideStageContent
                  title={deck.title}
                  markdown={nextSlide.markdown}
                  slideIndex={safeIdx + 1}
                  totalSlides={slides.length}
                  data={deck.data}
                  meta={nextMeta}
                  showSlideNumbers={false}
                  showFooter={false}
                />
              </ScaledSlideViewport>
            </div>
          </section>
        )}
      </div>

      {/* Fixed Bottom Ergonomic Thumb Navigation Bar (>=48px tap targets) */}
      <nav
        aria-label={isId ? 'Navigasi slide remote' : 'Remote slide navigation'}
        className="fixed inset-x-0 bottom-0 z-50 px-3.5 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-[#11141B]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-2 gap-3"
      >
        <button
          type="button"
          data-testid="remote-prev-slide"
          onClick={stepBackward}
          disabled={safeIdx === 0 && castState.animStep === 0}
          className="inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-35 text-white text-sm font-semibold cursor-pointer min-h-[52px]"
        >
          <ChevronLeft className="w-5 h-5" />
          <span>{isId ? 'Sebelumnya' : 'Previous'}</span>
        </button>
        <button
          type="button"
          data-testid="remote-next-slide"
          onClick={stepForward}
          disabled={
            slides.length === 0 ||
            (safeIdx === slides.length - 1 && castState.animStep >= timeline.totalClickSteps)
          }
          className="inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-35 text-white text-sm font-semibold cursor-pointer min-h-[52px]"
        >
          <span>{isId ? 'Berikutnya' : 'Next'}</span>
          <ChevronRight className="w-5 h-5" />
        </button>
      </nav>
    </main>
  );
}
