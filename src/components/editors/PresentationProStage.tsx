import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  Grid,
  Highlighter,
  Maximize2,
  Minimize2,
  MousePointer2,
  Pause,
  PenTool,
  Play,
  Presentation,
  RotateCcw,
  Target,
  X,
} from 'lucide-react';
import type { Language, PresentationData } from '../../types/desk';
import { resolveFontFamilyCss } from '../../utils/customFonts';
import { splitSlides } from '../../utils/markdownEngine';
import {
  computeSlideAnimationSteps,
  getElementPresentationAnimState,
  getSlideTransitionMotionProps,
  isCanvasOnlySlideMarkdown,
  resolvePresentationTheme,
  resolveSlideBackgroundStyle,
  resolveSlideTransition,
} from '../../utils/presentationEngine';
import { MarkdownRenderer } from './MarkdownRenderer';
import { PresentationElementRenderer } from './PresentationElementRenderer';

interface InkStroke {
  id: string;
  color: string;
  width: number;
  opacity: number;
  points: Array<{ x: number; y: number }>;
}

interface PresentationProStageProps {
  title: string;
  data: PresentationData;
  lang: Language;
  initialSlideIndex?: number;
  initialPresenterView?: boolean;
  showSlideNumbers?: boolean;
  onExit: () => void;
  onSlideIndexChange?: (idx: number) => void;
}

type PointerTool = 'cursor' | 'laser' | 'pen' | 'highlighter';

const INK_COLORS = ['#EF4444', '#2563EB', '#10B981', '#F59E0B', '#FFFFFF'];

function formatTimer(totalSec: number): string {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function PresentationProStage({
  title,
  data,
  lang,
  initialSlideIndex = 0,
  initialPresenterView = false,
  showSlideNumbers = true,
  onExit,
  onSlideIndexChange,
}: PresentationProStageProps) {
  const isId = lang === 'id';
  const prefersReducedMotion = Boolean(useReducedMotion());
  const slides = useMemo(() => splitSlides(data.markdown), [data.markdown]);
  const [slideIndex, setSlideIndex] = useState(() =>
    Math.max(0, Math.min(slides.length - 1, initialSlideIndex))
  );
  const [direction, setDirection] = useState<1 | -1>(1);
  const [animStep, setAnimStep] = useState(0);
  const [presenterView, setPresenterView] = useState(initialPresenterView);
  const [tool, setTool] = useState<PointerTool>('cursor');
  const [inkColor, setInkColor] = useState('#EF4444');
  const [strokesBySlide, setStrokesBySlide] = useState<Record<number, InkStroke[]>>({});
  const [laserPos, setLaserPos] = useState<{ x: number; y: number } | null>(null);
  const [screenOverlay, setScreenOverlay] = useState<'none' | 'black' | 'white'>('none');
  const [gridOverviewOpen, setGridOverviewOpen] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [timerSec, setTimerSec] = useState(0);
  const [timerRunning, setTimerRunning] = useState(true);
  const [notesFontSize, setNotesFontSize] = useState(14);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const drawingStrokeIdRef = useRef<string | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const safeIdx = Math.max(0, Math.min(slides.length - 1, slideIndex));
  const currentSlide = slides[safeIdx] || slides[0];
  const nextSlide = slides[safeIdx + 1] || null;
  const currentMeta = data.slideMeta?.[safeIdx] || {};
  const nextMeta = data.slideMeta?.[safeIdx + 1] || {};
  const elements = useMemo(
    () => [...(currentMeta.elements || [])].sort((a, b) => a.zIndex - b.zIndex),
    [currentMeta.elements]
  );
  const timeline = useMemo(() => computeSlideAnimationSteps(elements), [elements]);
  const transitionCfg = resolveSlideTransition(data, safeIdx);
  const slideMotion = getSlideTransitionMotionProps(
    transitionCfg.type,
    direction,
    transitionCfg.durationMs,
    prefersReducedMotion
  );

  const theme = resolvePresentationTheme(data.theme);
  const bgInfo = resolveSlideBackgroundStyle(currentMeta.background, theme, data.bgColor);
  const nextBgInfo = resolveSlideBackgroundStyle(nextMeta.background, theme, data.bgColor);
  const effectiveInverted = bgInfo.hasCustomBackground ? bgInfo.isDarkSurface : theme.inverted;

  useEffect(() => {
    onSlideIndexChange?.(safeIdx);
  }, [safeIdx, onSlideIndexChange]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => setTimerSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    const onFsChange = () => setIsNativeFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
    } else {
      const target = overlayRef.current || document.documentElement;
      void target.requestFullscreen?.().catch(() => undefined);
    }
  }, []);

  const goForward = useCallback(() => {
    setScreenOverlay('none');
    if (animStep < timeline.totalClickSteps) {
      setAnimStep((prev) => prev + 1);
      return;
    }
    if (safeIdx < slides.length - 1) {
      setDirection(1);
      setSlideIndex(safeIdx + 1);
      setAnimStep(0);
    }
  }, [animStep, timeline.totalClickSteps, safeIdx, slides.length]);

  const goBackward = useCallback(() => {
    setScreenOverlay('none');
    if (animStep > 0) {
      setAnimStep((prev) => prev - 1);
      return;
    }
    if (safeIdx > 0) {
      const prevIdx = safeIdx - 1;
      const prevTimeline = computeSlideAnimationSteps(data.slideMeta?.[prevIdx]?.elements || []);
      setDirection(-1);
      setSlideIndex(prevIdx);
      setAnimStep(prevTimeline.totalClickSteps);
    }
  }, [animStep, safeIdx, data.slideMeta]);

  const jumpToSlide = useCallback((idx: number) => {
    setDirection(idx >= safeIdx ? 1 : -1);
    setSlideIndex(Math.max(0, Math.min(slides.length - 1, idx)));
    setAnimStep(0);
    setGridOverviewOpen(false);
    setScreenOverlay('none');
  }, [safeIdx, slides.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (gridOverviewOpen) {
          setGridOverviewOpen(false);
          return;
        }
        if (screenOverlay !== 'none') {
          setScreenOverlay('none');
          return;
        }
        if (document.fullscreenElement) {
          void document.exitFullscreen?.().catch(() => undefined);
        }
        onExit();
        return;
      }
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown' || e.key === 'Enter') {
        e.preventDefault();
        goForward();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || e.key === 'Backspace') {
        e.preventDefault();
        goBackward();
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setPresenterView((v) => !v);
      } else if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setTool((t) => (t === 'laser' ? 'cursor' : 'laser'));
      } else if (e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setTool((t) => (t === 'pen' ? 'cursor' : 'pen'));
      } else if (e.key.toLowerCase() === 'h') {
        e.preventDefault();
        setTool((t) => (t === 'highlighter' ? 'cursor' : 'highlighter'));
      } else if (e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setScreenOverlay((s) => (s === 'black' ? 'none' : 'black'));
      } else if (e.key.toLowerCase() === 'w') {
        e.preventDefault();
        setScreenOverlay((s) => (s === 'white' ? 'none' : 'white'));
      } else if (e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setGridOverviewOpen((v) => !v);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goForward, goBackward, gridOverviewOpen, onExit, screenOverlay, toggleFullscreen]);

  const getRelativePct = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    return {
      x: Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100)),
    };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool === 'pen' || tool === 'highlighter') {
      const pt = getRelativePct(e.clientX, e.clientY);
      if (!pt) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const id = `ink_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      drawingStrokeIdRef.current = id;
      const newStroke: InkStroke = {
        id,
        color: inkColor,
        width: tool === 'highlighter' ? 14 : 3.5,
        opacity: tool === 'highlighter' ? 0.38 : 0.95,
        points: [pt],
      };
      setStrokesBySlide((prev) => ({
        ...prev,
        [safeIdx]: [...(prev[safeIdx] || []), newStroke],
      }));
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = getRelativePct(e.clientX, e.clientY);
    if (!pt) return;
    if (tool === 'laser') {
      setLaserPos(pt);
    }
    if ((tool === 'pen' || tool === 'highlighter') && drawingStrokeIdRef.current) {
      const activeId = drawingStrokeIdRef.current;
      setStrokesBySlide((prev) => {
        const list = prev[safeIdx] || [];
        const updated = list.map((s) =>
          s.id === activeId ? { ...s, points: [...s.points, pt] } : s
        );
        return { ...prev, [safeIdx]: updated };
      });
    }
  };

  const handleStagePointerUp = () => {
    drawingStrokeIdRef.current = null;
  };

  const activeStrokes = strokesBySlide[safeIdx] || [];
  const speakerNote = data.speakerNotes?.[safeIdx] || '';

  return (
    <div
      ref={overlayRef}
      data-testid="presentation-pro-stage"
      onTouchStart={(e) => {
        if (tool !== 'cursor') return;
        touchStartXRef.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (tool !== 'cursor') return;
        const startX = touchStartXRef.current;
        const endX = e.changedTouches[0]?.clientX ?? null;
        touchStartXRef.current = null;
        if (startX === null || endX === null) return;
        const dx = endX - startX;
        if (Math.abs(dx) > 48) {
          if (dx < 0) goForward();
          else goBackward();
        }
      }}
      className="fixed inset-0 z-[100] bg-[#080A0F] text-white flex flex-col justify-between p-3 sm:p-5 select-none"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-semibold text-white truncate">{title}</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="font-mono tabular-nums text-slate-400">
            Slide {safeIdx + 1} / {slides.length}
          </span>
          {timeline.totalClickSteps > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="font-mono tabular-nums text-blue-300">
                {isId ? 'Langkah' : 'Step'} {animStep}/{timeline.totalClickSteps}
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {/* Timer Badge */}
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 font-mono tabular-nums text-xs">
            <span>{formatTimer(timerSec)}</span>
            <button
              type="button"
              aria-label={timerRunning ? 'Pause timer' : 'Resume timer'}
              onClick={() => setTimerRunning((r) => !r)}
              className="hover:text-blue-300 cursor-pointer"
            >
              {timerRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            </button>
            <button
              type="button"
              aria-label="Reset timer"
              onClick={() => setTimerSec(0)}
              className="hover:text-blue-300 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            data-testid="pro-presenter-view-toggle"
            onClick={() => setPresenterView((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              presenterView
                ? 'bg-blue-600 text-white'
                : 'bg-white/10 hover:bg-white/20 text-slate-200'
            }`}
          >
            <Presentation className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isId ? 'Presenter View (P)' : 'Presenter View (P)'}</span>
          </button>

          <button
            type="button"
            onClick={() => setGridOverviewOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-medium cursor-pointer"
          >
            <Grid className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{isId ? 'Semua Slide (G)' : 'Grid (G)'}</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-medium cursor-pointer"
          >
            {isNativeFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            data-testid="pro-stage-exit-btn"
            onClick={() => {
              if (document.fullscreenElement) {
                void document.exitFullscreen?.().catch(() => undefined);
              }
              onExit();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>{isId ? 'Keluar (Esc)' : 'Exit (Esc)'}</span>
          </button>
        </div>
      </div>

      {/* Main Content Area (Single Stage OR Presenter Split View) */}
      <div className={`flex-1 min-h-0 flex gap-4 py-3 ${presenterView ? 'flex-col lg:flex-row' : 'items-center justify-center'}`}>
        {/* Primary Active 16:9 Stage */}
        <div className={`${presenterView ? 'lg:flex-[2] flex items-center justify-center min-h-0' : 'w-full h-full flex items-center justify-center'}`}>
          <div
            ref={stageRef}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            onPointerLeave={() => setLaserPos(null)}
            onClick={() => {
              if (tool === 'cursor') goForward();
            }}
            style={{
              perspective: '1200px',
              cursor:
                tool === 'laser'
                  ? 'none'
                  : tool === 'pen' || tool === 'highlighter'
                  ? 'crosshair'
                  : 'pointer',
            }}
            className="relative w-full max-w-6xl max-h-full aspect-video rounded-2xl overflow-hidden shadow-2xl border border-white/15 bg-[#0F131B]"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`slide-stage-${safeIdx}`}
                initial={slideMotion.initial}
                animate={slideMotion.animate}
                exit={slideMotion.exit}
                transition={slideMotion.transition}
                style={{
                  ...bgInfo.style,
                  ...(data.textColor ? { color: data.textColor } : {}),
                  ...(data.fontFamily ? { fontFamily: resolveFontFamilyCss(data.fontFamily) } : {}),
                }}
                className={`absolute inset-0 flex flex-col justify-between p-8 sm:p-14 overflow-hidden ${
                  bgInfo.hasCustomBackground ? (effectiveInverted ? 'text-white' : 'text-slate-900') : theme.stageClass
                }`}
              >
                {/* Background Image + Scrim */}
                {bgInfo.safeImageUrl && (
                  <>
                    <img
                      src={bgInfo.safeImageUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                    />
                    <div
                      style={{ opacity: bgInfo.overlayOpacity }}
                      className="absolute inset-0 bg-black pointer-events-none"
                    />
                  </>
                )}

                {/* Markdown Content Layer */}
                {!isCanvasOnlySlideMarkdown(currentSlide.markdown) && (
                  <div className="relative z-10 my-auto">
                    <MarkdownRenderer markdown={currentSlide.markdown} inverted={effectiveInverted} />
                  </div>
                )}

                {/* Free-Canvas Elements Layer with Click-Step Animations */}
                <div className="absolute inset-0 z-20 pointer-events-none">
                  {elements.map((el) => {
                    const animState = getElementPresentationAnimState(
                      el,
                      animStep,
                      timeline,
                      prefersReducedMotion
                    );
                    return (
                      <div
                        key={el.id}
                        style={{
                          left: `${el.x}%`,
                          top: `${el.y}%`,
                          width: `${el.w}%`,
                          height: `${el.h}%`,
                          zIndex: el.zIndex,
                          transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                        }}
                        className="absolute"
                      >
                        <motion.div
                          key={`${safeIdx}-${el.id}-${animStep >= (timeline.elementStepMap[el.id] ?? 0) ? 'on' : 'off'}`}
                          initial={animState.initial}
                          animate={animState.animate}
                          transition={animState.transition}
                          className="w-full h-full"
                        >
                          <PresentationElementRenderer element={el} scaleFactor={1.15} />
                        </motion.div>
                      </div>
                    );
                  })}
                </div>

                {/* Slide Footer */}
                <div
                  className={`relative z-30 mt-auto pt-3 flex items-center justify-between text-xs font-mono tabular-nums ${
                    effectiveInverted ? 'text-white/60' : 'text-slate-400'
                  }`}
                >
                  <span>{title}</span>
                  {showSlideNumbers && (
                    <span>
                      {safeIdx + 1} / {slides.length}
                    </span>
                  )}
                </div>
              </motion.div>
            </AnimatePresence>

            {/* Freehand Ink Annotation SVG Layer */}
            {activeStrokes.length > 0 && (
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 z-40 w-full h-full pointer-events-none"
              >
                {activeStrokes.map((s) => (
                  <polyline
                    key={s.id}
                    points={s.points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={s.width * 0.14}
                    strokeOpacity={s.opacity}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
              </svg>
            )}

            {/* Laser Pointer Dot */}
            {tool === 'laser' && laserPos && (
              <div
                style={{
                  left: `${laserPos.x}%`,
                  top: `${laserPos.y}%`,
                  boxShadow: '0 0 16px 5px rgba(239, 68, 68, 0.85)',
                }}
                className="absolute z-50 w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 ring-2 ring-white pointer-events-none"
              />
            )}

            {/* Blackout / Whiteout Overlay */}
            {screenOverlay !== 'none' && (
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  setScreenOverlay('none');
                }}
                className={`absolute inset-0 z-50 flex items-center justify-center text-xs font-mono ${
                  screenOverlay === 'black' ? 'bg-black text-white/40' : 'bg-white text-slate-400'
                }`}
              >
                {isId ? 'Klik atau tekan B/W untuk kembali' : 'Click or press B/W to resume'}
              </div>
            )}
          </div>
        </div>

        {/* Presenter View Right Column: Next Slide Preview + Speaker Notes */}
        {presenterView && (
          <div
            data-testid="presenter-view-panel"
            className="lg:w-96 flex flex-col gap-3 min-h-0 bg-[#111520] border border-white/10 rounded-xl p-3.5 shrink-0"
          >
            {/* Next Slide Mini Preview */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400 font-medium">
                <span>{isId ? 'Slide Berikutnya' : 'Next Slide'}</span>
                <span className="font-mono tabular-nums">
                  {nextSlide ? `${safeIdx + 2} / ${slides.length}` : isId ? 'Akhir Presentasi' : 'End of Deck'}
                </span>
              </div>
              <div
                style={nextSlide ? nextBgInfo.style : undefined}
                className={`relative aspect-video rounded-lg border border-white/15 overflow-hidden p-3 flex flex-col justify-center ${
                  nextSlide
                    ? nextBgInfo.hasCustomBackground
                      ? nextBgInfo.isDarkSurface
                        ? 'text-white'
                        : 'text-slate-900'
                      : theme.stageClass
                    : 'bg-white/5 text-slate-500 items-center'
                }`}
              >
                {nextSlide ? (
                  <>
                    {!isCanvasOnlySlideMarkdown(nextSlide.markdown) && (
                      <div className="text-[11px] font-semibold line-clamp-2 relative z-10">
                        {nextSlide.title}
                      </div>
                    )}
                    <div className="absolute inset-0 pointer-events-none">
                      {(nextMeta.elements || []).slice(0, 6).map((el) => (
                        <div
                          key={el.id}
                          style={{
                            left: `${el.x}%`,
                            top: `${el.y}%`,
                            width: `${el.w}%`,
                            height: `${el.h}%`,
                          }}
                          className="absolute"
                        >
                          <PresentationElementRenderer element={el} scaleFactor={0.32} />
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <span className="text-xs">{isId ? 'Tidak ada slide lagi' : 'End of presentation'}</span>
                )}
              </div>
            </div>

            {/* Speaker Notes */}
            <div className="flex-1 min-h-0 flex flex-col gap-1.5 border-t border-white/10 pt-3">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="font-semibold text-slate-200">
                  {isId ? 'Catatan Pembicara' : 'Speaker Notes'}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setNotesFontSize((s) => Math.max(11, s - 2))}
                    className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                  >
                    A-
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotesFontSize((s) => Math.min(24, s + 2))}
                    className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                  >
                    A+
                  </button>
                </div>
              </div>
              <div
                style={{ fontSize: `${notesFontSize}px` }}
                className="flex-1 min-h-0 overflow-y-auto rounded-lg bg-black/30 border border-white/10 p-3 leading-relaxed text-slate-200 whitespace-pre-wrap"
              >
                {speakerNote.trim()
                  ? speakerNote
                  : isId
                  ? 'Belum ada catatan pembicara untuk slide ini.'
                  : 'No speaker notes for this slide.'}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Interactive Control Dock */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 shrink-0">
        {/* Pointer / Laser / Pen / Highlighter Tools */}
        <div className="flex flex-wrap items-center gap-1 bg-white/10 p-1 rounded-xl">
          {(
            [
              { id: 'cursor', icon: MousePointer2, label: isId ? 'Klik' : 'Click' },
              { id: 'laser', icon: Target, label: 'Laser (L)' },
              { id: 'pen', icon: PenTool, label: isId ? 'Pena (D)' : 'Pen (D)' },
              { id: 'highlighter', icon: Highlighter, label: isId ? 'Stabilo (H)' : 'Highlight (H)' },
            ] as const
          ).map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              data-testid={`pro-tool-${id}`}
              onClick={() => setTool(id)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                tool === id ? 'bg-blue-600 text-white' : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}

          {(tool === 'pen' || tool === 'highlighter') && (
            <div className="flex items-center gap-1 pl-1.5 ml-1 border-l border-white/15">
              {INK_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setInkColor(c)}
                  style={{ backgroundColor: c }}
                  className={`w-4 h-4 rounded-full border cursor-pointer ${
                    inkColor === c ? 'ring-2 ring-white scale-110' : 'border-white/40'
                  }`}
                />
              ))}
            </div>
          )}

          {activeStrokes.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setStrokesBySlide((prev) => ({ ...prev, [safeIdx]: [] }))
              }
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 text-xs cursor-pointer ml-1"
            >
              <Eraser className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isId ? 'Hapus Coretan' : 'Clear Ink'}</span>
            </button>
          )}
        </div>

        {/* Navigation Buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="pro-prev-btn"
            disabled={safeIdx === 0 && animStep === 0}
            onClick={goBackward}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white text-xs font-medium cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>{isId ? 'Sebelumnya' : 'Prev'}</span>
          </button>
          <span className="font-mono text-xs text-slate-300 tabular-nums px-1">
            {safeIdx + 1} / {slides.length}
          </span>
          <button
            type="button"
            data-testid="pro-next-btn"
            disabled={safeIdx >= slides.length - 1 && animStep >= timeline.totalClickSteps}
            onClick={goForward}
            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-35 text-white text-xs font-semibold cursor-pointer"
          >
            <span>{isId ? 'Berikutnya' : 'Next'}</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Blackout / Whiteout */}
        <div className="hidden md:flex items-center gap-1 text-[11px]">
          <button
            type="button"
            onClick={() => setScreenOverlay((s) => (s === 'black' ? 'none' : 'black'))}
            className={`px-2 py-1 rounded-md cursor-pointer ${
              screenOverlay === 'black' ? 'bg-blue-600 text-white' : 'bg-white/10 hover:bg-white/20 text-slate-300'
            }`}
          >
            {isId ? 'Hitam (B)' : 'Black (B)'}
          </button>
          <button
            type="button"
            onClick={() => setScreenOverlay((s) => (s === 'white' ? 'none' : 'white'))}
            className={`px-2 py-1 rounded-md cursor-pointer ${
              screenOverlay === 'white' ? 'bg-blue-600 text-white' : 'bg-white/10 hover:bg-white/20 text-slate-300'
            }`}
          >
            {isId ? 'Putih (W)' : 'White (W)'}
          </button>
        </div>
      </div>

      {/* Slide Overview Grid Modal */}
      {gridOverviewOpen && (
        <div
          onClick={() => setGridOverviewOpen(false)}
          className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-xs flex items-center justify-center p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[82vh] overflow-y-auto rounded-2xl bg-[#13161C] border border-white/15 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                {isId ? 'Lompat ke Slide' : 'Jump to Slide'} ({slides.length})
              </h3>
              <button
                type="button"
                onClick={() => setGridOverviewOpen(false)}
                className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {slides.map((s, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => jumpToSlide(idx)}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    idx === safeIdx
                      ? 'border-blue-500 bg-blue-500/20'
                      : 'border-white/10 bg-white/5 hover:border-white/30'
                  }`}
                >
                  <div className="text-[11px] font-mono tabular-nums text-slate-400">
                    Slide {idx + 1}
                  </div>
                  <div className="mt-1 text-xs font-semibold text-white line-clamp-2">
                    {s.title}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
