import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Monitor, Smartphone } from 'lucide-react';
import type { Language, PresentationData, SlideMeta } from '../../types/desk';
import { resolveFontFamilyCss } from '../../utils/customFonts';
import {
  computeSlideAnimationSteps,
  getElementPresentationAnimState,
  isCanvasOnlySlideMarkdown,
  resolvePresentationTheme,
  resolveSlideBackgroundStyle,
} from '../../utils/presentationEngine';
import {
  computeFitted16x9Box,
  SLIDE_LOGICAL_HEIGHT,
  SLIDE_LOGICAL_WIDTH,
  type MobileSlideDisplayMode,
} from '../../utils/presentationCastEngine';
import { MarkdownRenderer } from './MarkdownRenderer';
import { PresentationElementRenderer } from './PresentationElementRenderer';

export interface ScaledSlideViewportProps {
  /**
   * When true, fills the parent flex/fullscreen box and computes the exact largest
   * centered 16:9 canvas (width & height) that fits inside without clipping either axis.
   * When false (default), uses `w-full aspect-video` and scales uniformly from width.
   */
  fitContainer?: boolean;
  /**
   * Optional zoom multiplier applied inside fitContainer (e.g. 1.6 for double-tap mobile zoom).
   */
  zoomMultiplier?: number;
  /**
   * When true (Option 3: Mode Baca in portrait), renders children in natural responsive
   * vertical card height instead of locked 960x540 transform scaling.
   */
  readingCardMode?: boolean;
  className?: string;
  innerClassName?: string;
  innerStyle?: React.CSSProperties;
  children: ReactNode;
  testId?: string;
}

/**
 * Canonical 960 x 540 proportional 16:9 viewport engine.
 * Guarantees 100% consistent typography, padding, bullet layout, and free-canvas objects
 * across 168px mini thumbnails, 390px mobile portrait, 844x390 horizontal fullscreen,
 * 1440px desktop, and 1080p/4K projectors — with zero clipping.
 */
export function ScaledSlideViewport({
  fitContainer = false,
  zoomMultiplier = 1,
  readingCardMode = false,
  className = '',
  innerClassName = '',
  innerStyle,
  children,
  testId,
}: ScaledSlideViewportProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState<{ width: number; height: number; scale: number }>(() => ({
    width: SLIDE_LOGICAL_WIDTH,
    height: SLIDE_LOGICAL_HEIGHT,
    scale: 1,
  }));

  useEffect(() => {
    if (readingCardMode) return;
    const node = outerRef.current;
    if (!node) return;

    const measure = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width <= 0) return;
      if (fitContainer) {
        const h = rect.height > 0 ? rect.height : (rect.width * 9) / 16;
        setBox(computeFitted16x9Box(rect.width, h));
      } else {
        const w = rect.width;
        const h = (w * SLIDE_LOGICAL_HEIGHT) / SLIDE_LOGICAL_WIDTH;
        setBox({
          width: w,
          height: h,
          scale: Math.max(0.05, w / SLIDE_LOGICAL_WIDTH),
        });
      }
    };

    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => measure());
      ro.observe(node);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [fitContainer, readingCardMode]);

  if (readingCardMode) {
    return (
      <div
        ref={outerRef}
        data-testid={testId}
        data-slide-mode="reading_card"
        style={innerStyle}
        className={`relative w-full overflow-visible ${innerClassName} ${className}`}
      >
        {children}
      </div>
    );
  }

  const effectiveZoom = Math.max(1, Math.min(2.5, zoomMultiplier));

  if (fitContainer) {
    return (
      <div
        ref={outerRef}
        data-testid={testId}
        data-slide-mode="fit16x9"
        className={`relative w-full h-full flex items-center justify-center ${
          effectiveZoom > 1 ? 'overflow-auto' : 'overflow-hidden'
        } ${className}`}
      >
        <div
          style={{
            width: `${box.width * effectiveZoom}px`,
            height: `${box.height * effectiveZoom}px`,
          }}
          className="relative shrink-0 overflow-hidden"
        >
          <div
            style={{
              width: `${SLIDE_LOGICAL_WIDTH}px`,
              height: `${SLIDE_LOGICAL_HEIGHT}px`,
              transform: `scale(${box.scale * effectiveZoom})`,
              transformOrigin: 'top left',
              ...innerStyle,
            }}
            className={`relative overflow-hidden ${innerClassName}`}
          >
            {children}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={outerRef}
      data-testid={testId}
      data-slide-mode="fit16x9"
      className={`relative w-full aspect-video overflow-hidden ${className}`}
    >
      <div
        style={{
          width: `${SLIDE_LOGICAL_WIDTH}px`,
          height: `${SLIDE_LOGICAL_HEIGHT}px`,
          transform: `scale(${box.scale})`,
          transformOrigin: 'top left',
          ...innerStyle,
        }}
        className={`relative overflow-hidden ${innerClassName}`}
      >
        {children}
      </div>
    </div>
  );
}

export interface SlideStageContentProps {
  title: string;
  markdown: string;
  slideIndex: number;
  totalSlides: number;
  data: PresentationData;
  meta?: SlideMeta;
  /**
   * When provided, animates free-canvas elements based on click step (`animStep`).
   * Omit in static overviews/thumbnails so all elements remain visible.
   */
  animStep?: number;
  showSlideNumbers?: boolean;
  showFooter?: boolean;
  readingCardMode?: boolean;
  /** Optional top overlay slot (e.g., PublicViewer "Presentasikan dari sini" header) */
  topHeaderSlot?: ReactNode;
  /** Optional overlay slot (e.g., laser pointer & ink SVG layer) */
  overlaySlot?: ReactNode;
}

/**
 * Unified slide surface renderer designed for the canonical 960 x 540 logical canvas
 * (or responsive readingCardMode when Option 3 is active on mobile portrait).
 */
export function SlideStageContent({
  title,
  markdown,
  slideIndex,
  totalSlides,
  data,
  meta,
  animStep,
  showSlideNumbers = true,
  showFooter = true,
  readingCardMode = false,
  topHeaderSlot,
  overlaySlot,
}: SlideStageContentProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const theme = resolvePresentationTheme(data.theme);
  const bgInfo = resolveSlideBackgroundStyle(meta?.background, theme, data.bgColor);
  const effectiveInverted = bgInfo.hasCustomBackground ? bgInfo.isDarkSurface : theme.inverted;
  const elements = useMemo(
    () => [...(meta?.elements || [])].sort((a, b) => a.zIndex - b.zIndex),
    [meta?.elements]
  );
  const timeline = useMemo(() => computeSlideAnimationSteps(elements), [elements]);

  const surfaceClass = bgInfo.hasCustomBackground
    ? effectiveInverted
      ? 'text-white'
      : 'text-slate-900'
    : theme.stageClass;

  return (
    <div
      style={{
        ...bgInfo.style,
        ...(data.textColor ? { color: data.textColor } : {}),
        ...(data.accentColor ? { borderColor: data.accentColor } : {}),
        ...(data.fontFamily ? { fontFamily: resolveFontFamilyCss(data.fontFamily) } : {}),
      }}
      className={`relative w-full ${
        readingCardMode
          ? 'min-h-[260px] p-5 flex flex-col gap-4'
          : 'h-full px-12 py-10 flex flex-col justify-between overflow-hidden'
      } ${surfaceClass}`}
    >
      {/* Background Image + Contrast Scrim */}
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

      {topHeaderSlot && <div className="relative z-30 shrink-0">{topHeaderSlot}</div>}

      {/* Hybrid Markdown Content */}
      {!isCanvasOnlySlideMarkdown(markdown) && (
        <div
          className={`relative z-10 w-full ${
            readingCardMode ? 'text-[15px] leading-relaxed' : 'my-auto'
          }`}
        >
          <MarkdownRenderer markdown={markdown} inverted={effectiveInverted} />
        </div>
      )}

      {/* Free-Canvas Objects */}
      {elements.length > 0 && !readingCardMode && (
        <div className="absolute inset-0 z-20 pointer-events-none">
          {elements.map((el) => {
            if (typeof animStep === 'number') {
              const animState = getElementPresentationAnimState(
                el,
                animStep,
                timeline,
                prefersReducedMotion
              );
              const assignedStep = timeline.elementStepMap[el.id] ?? 0;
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
                    key={`${el.id}-${animStep >= assignedStep ? 'on' : 'off'}`}
                    initial={animState.initial}
                    animate={animState.animate}
                    transition={animState.transition}
                    className="w-full h-full"
                  >
                    <PresentationElementRenderer element={el} scaleFactor={1} />
                  </motion.div>
                </div>
              );
            }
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
                  opacity: el.opacity ?? 1,
                }}
                className="absolute"
              >
                <PresentationElementRenderer element={el} scaleFactor={1} />
              </div>
            );
          })}
        </div>
      )}

      {/* Free-Canvas Objects fallback strip in Reading Card Mode */}
      {elements.length > 0 && readingCardMode && (
        <div className="relative z-20 grid grid-cols-1 gap-2.5 pt-2">
          {elements.map((el) => (
            <div
              key={el.id}
              className={`rounded-xl p-2.5 border ${
                effectiveInverted
                  ? 'border-white/15 bg-white/5'
                  : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              <PresentationElementRenderer element={el} scaleFactor={0.85} />
            </div>
          ))}
        </div>
      )}

      {/* Slide Footer */}
      {showFooter && (
        <div
          className={`relative z-30 flex items-center justify-between text-xs font-mono shrink-0 ${
            readingCardMode ? 'pt-3 border-t border-current/10' : 'pt-3'
          } ${effectiveInverted ? 'text-white/55' : 'text-slate-500'}`}
        >
          <span className="truncate max-w-[72%]">{title}</span>
          {showSlideNumbers && (
            <span className="tabular-nums">
              {slideIndex + 1} / {totalSlides}
            </span>
          )}
        </div>
      )}

      {/* Live Laser / Ink Overlay Slot */}
      {overlaySlot}
    </div>
  );
}

/**
 * Compact mobile portrait mode switch:
 *  - Default: Option 1 (`16:9 Utuh`)
 *  - Switchable: Option 3 (`Mode Baca`)
 */
export function MobileSlideModeSwitch({
  mode,
  onChange,
  lang,
  className = '',
}: {
  mode: MobileSlideDisplayMode;
  onChange: (next: MobileSlideDisplayMode) => void;
  lang: Language;
  className?: string;
}) {
  const isId = lang === 'id';
  return (
    <div
      role="group"
      aria-label={isId ? 'Mode tampilan slide mobile' : 'Mobile slide display mode'}
      data-testid="mobile-slide-mode-switch"
      className={`inline-flex items-center p-0.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-slate-100 dark:bg-[#191E28] ${className}`}
    >
      <button
        type="button"
        data-testid="mobile-mode-fit16x9"
        aria-pressed={mode === 'fit16x9'}
        onClick={() => onChange('fit16x9')}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap min-h-[34px] ${
          mode === 'fit16x9'
            ? 'bg-white dark:bg-[#232938] text-blue-600 dark:text-blue-400 shadow-xs'
            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
        }`}
      >
        <Monitor className="w-3.5 h-3.5" />
        <span>{isId ? '16:9 Utuh' : 'Fit 16:9'}</span>
      </button>
      <button
        type="button"
        data-testid="mobile-mode-reading-card"
        aria-pressed={mode === 'reading_card'}
        onClick={() => onChange('reading_card')}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap min-h-[34px] ${
          mode === 'reading_card'
            ? 'bg-white dark:bg-[#232938] text-blue-600 dark:text-blue-400 shadow-xs'
            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
        }`}
      >
        <Smartphone className="w-3.5 h-3.5" />
        <span>{isId ? 'Mode Baca' : 'Reading Mode'}</span>
      </button>
    </div>
  );
}
