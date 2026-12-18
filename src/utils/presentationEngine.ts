/**
 * Pure presentation studio engine for VZ Presentations:
 * - Curated themes & gradient presets (100% backward compatible with editorial/slate/blueprint)
 * - Slide transition motion variants (fade, slide, push, zoom, flip, cube, wipe)
 * - Per-object click-step animation timeline & visibility resolver (entrance/emphasis/exit)
 * - Synchronized slide CRUD & reorder (markdown + slideMeta + speakerNotes always aligned)
 * - Snap-to-grid, smart alignment guides, 6-way align, distribute, and z-index layer operations
 * - Layout presets & pure SVG chart geometry calculators (Bar, Line, Pie, Donut)
 */
import type {
  PresentationData,
  SlideAnimEffect,
  SlideAnimPhase,
  SlideBackgroundConfig,
  SlideCanvasElement,
  SlideChartDatum,
  SlideChartType,
  SlideIconName,
  SlideLayoutPreset,
  SlideMeta,
  SlideShapeKind,
  SlideTheme,
  SlideTransitionType,
} from '../types/desk';
import { splitSlides } from './markdownEngine';

export interface PresentationThemeSpec {
  id: SlideTheme;
  labelId: string;
  labelEn: string;
  stageClass: string;
  inverted: boolean;
  footerClass: string;
  defaultBg: string;
  defaultText: string;
  defaultAccent: string;
  surfaceBg: string;
  swatchGradient?: string;
}

export const PRESENTATION_THEMES: Record<SlideTheme, PresentationThemeSpec> = {
  editorial: {
    id: 'editorial',
    labelId: 'Editorial',
    labelEn: 'Editorial',
    stageClass: 'bg-white text-slate-900 border-slate-200',
    inverted: false,
    footerClass: 'text-slate-400',
    defaultBg: '#FFFFFF',
    defaultText: '#0F172A',
    defaultAccent: '#2563EB',
    surfaceBg: '#F1F5F9',
  },
  slate: {
    id: 'slate',
    labelId: 'Slate Gelap',
    labelEn: 'Dark Slate',
    stageClass: 'bg-[#0F131B] text-white border-[#232732]',
    inverted: true,
    footerClass: 'text-slate-400',
    defaultBg: '#0F131B',
    defaultText: '#F8FAFC',
    defaultAccent: '#3B82F6',
    surfaceBg: '#1C2230',
  },
  blueprint: {
    id: 'blueprint',
    labelId: 'Blueprint',
    labelEn: 'Blueprint',
    stageClass: 'bg-[#102A63] text-white border-[#1E3F8A]',
    inverted: true,
    footerClass: 'text-blue-200/75',
    defaultBg: '#102A63',
    defaultText: '#FFFFFF',
    defaultAccent: '#38BDF8',
    surfaceBg: '#183B82',
  },
  nordic: {
    id: 'nordic',
    labelId: 'Nordic Bersih',
    labelEn: 'Nordic Clean',
    stageClass: 'bg-[#F4F6F8] text-[#111827] border-[#D8E0EA]',
    inverted: false,
    footerClass: 'text-slate-500',
    defaultBg: '#F4F6F8',
    defaultText: '#111827',
    defaultAccent: '#0F766E',
    surfaceBg: '#E5ECF2',
  },
  midnight: {
    id: 'midnight',
    labelId: 'Midnight Indigo',
    labelEn: 'Midnight Indigo',
    stageClass: 'bg-[#11162B] text-[#F1F5F9] border-[#263056]',
    inverted: true,
    footerClass: 'text-indigo-200/70',
    defaultBg: '#11162B',
    defaultText: '#F1F5F9',
    defaultAccent: '#818CF8',
    surfaceBg: '#1C2444',
  },
  'warm-sand': {
    id: 'warm-sand',
    labelId: 'Kertas Hangat',
    labelEn: 'Warm Paper',
    stageClass: 'bg-[#FAF6EF] text-[#292524] border-[#E7DFD1]',
    inverted: false,
    footerClass: 'text-stone-500',
    defaultBg: '#FAF6EF',
    defaultText: '#292524',
    defaultAccent: '#C2410C',
    surfaceBg: '#EFE7DA',
  },
  emerald: {
    id: 'emerald',
    labelId: 'Studio Zamrud',
    labelEn: 'Emerald Studio',
    stageClass: 'bg-[#0B2520] text-[#ECFDF5] border-[#19463D]',
    inverted: true,
    footerClass: 'text-emerald-200/70',
    defaultBg: '#0B2520',
    defaultText: '#ECFDF5',
    defaultAccent: '#34D399',
    surfaceBg: '#123730',
  },
  sunset: {
    id: 'sunset',
    labelId: 'Editorial Senja',
    labelEn: 'Sunset Pitch',
    stageClass: 'bg-[#1D1321] text-[#FDF2F8] border-[#3B2344]',
    inverted: true,
    footerClass: 'text-rose-200/70',
    defaultBg: '#1D1321',
    defaultText: '#FDF2F8',
    defaultAccent: '#FB7185',
    surfaceBg: '#2F1D36',
  },
};

export const PRESENTATION_THEME_LIST: PresentationThemeSpec[] = Object.values(PRESENTATION_THEMES);

export function resolvePresentationTheme(theme?: string | null): PresentationThemeSpec {
  if (theme && theme in PRESENTATION_THEMES) {
    return PRESENTATION_THEMES[theme as SlideTheme];
  }
  return PRESENTATION_THEMES.editorial;
}

export function applyThemeToPresentation(
  data: PresentationData,
  nextThemeId: SlideTheme
): PresentationData {
  const prevTheme = resolvePresentationTheme(data.theme);
  const nextTheme = resolvePresentationTheme(nextThemeId);
  const sameColor = (a?: string, b?: string) =>
    Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());

  const prevSubtleBorder = prevTheme.inverted ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)';
  const nextSubtleBorder = nextTheme.inverted ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)';

  const nextSlideMeta: Record<number, SlideMeta> | undefined = data.slideMeta
    ? Object.fromEntries(
        Object.entries(data.slideMeta).map(([k, meta]) => {
          if (!meta?.elements?.length) return [Number(k), meta];
          const updatedElements = meta.elements.map((el) => {
            const nextEl = { ...el };
            if (sameColor(el.textColor, prevTheme.defaultText)) {
              nextEl.textColor = nextTheme.defaultText;
            } else if (sameColor(el.textColor, prevTheme.defaultAccent)) {
              nextEl.textColor = nextTheme.defaultAccent;
            }
            if (sameColor(el.fillColor, prevTheme.surfaceBg)) {
              nextEl.fillColor = nextTheme.surfaceBg;
            } else if (sameColor(el.fillColor, prevTheme.defaultAccent)) {
              nextEl.fillColor = nextTheme.defaultAccent;
            }
            if (sameColor(el.strokeColor, prevTheme.defaultAccent)) {
              nextEl.strokeColor = nextTheme.defaultAccent;
            } else if (sameColor(el.strokeColor, prevSubtleBorder)) {
              nextEl.strokeColor = nextSubtleBorder;
            }
            return nextEl;
          });
          return [Number(k), { ...meta, elements: updatedElements }];
        })
      )
    : undefined;

  return {
    ...data,
    theme: nextTheme.id,
    bgColor: undefined,
    textColor: undefined,
    accentColor: sameColor(data.accentColor, prevTheme.defaultAccent) ? undefined : data.accentColor,
    slideMeta: nextSlideMeta,
  };
}

export interface SlideGradientPreset {
  id: string;
  labelId: string;
  labelEn: string;
  css: string;
  darkText: boolean;
}

export const SLIDE_GRADIENT_PRESETS: SlideGradientPreset[] = [
  {
    id: 'cobalt-night',
    labelId: 'Malam Kobalt',
    labelEn: 'Cobalt Night',
    css: 'linear-gradient(135deg, #0F172A 0%, #1E3A8A 55%, #0F172A 100%)',
    darkText: false,
  },
  {
    id: 'sky-mist',
    labelId: 'Kabut Langit',
    labelEn: 'Sky Mist',
    css: 'linear-gradient(135deg, #F8FAFC 0%, #E0F2FE 55%, #EFF6FF 100%)',
    darkText: true,
  },
  {
    id: 'emerald-depth',
    labelId: 'Zamrud Dalam',
    labelEn: 'Emerald Depth',
    css: 'linear-gradient(135deg, #062822 0%, #0F4C3A 55%, #0B1F2A 100%)',
    darkText: false,
  },
  {
    id: 'warm-editorial',
    labelId: 'Pasir Hangat',
    labelEn: 'Warm Linen',
    css: 'linear-gradient(135deg, #FFFBF5 0%, #FDE8D3 55%, #FAF5EE 100%)',
    darkText: true,
  },
  {
    id: 'sunset-amber',
    labelId: 'Senja Amber',
    labelEn: 'Amber Dusk',
    css: 'linear-gradient(135deg, #271225 0%, #7C2D12 60%, #1E1B4B 100%)',
    darkText: false,
  },
  {
    id: 'slate-steel',
    labelId: 'Baja Monokrom',
    labelEn: 'Monochrome Steel',
    css: 'linear-gradient(135deg, #111827 0%, #1F2937 50%, #0F172A 100%)',
    darkText: false,
  },
  {
    id: 'mint-paper',
    labelId: 'Mint Segar',
    labelEn: 'Fresh Mint',
    css: 'linear-gradient(135deg, #F0FDF4 0%, #DCFCE7 50%, #ECFEFF 100%)',
    darkText: true,
  },
  {
    id: 'ocean-teal',
    labelId: 'Samudra Teal',
    labelEn: 'Ocean Teal',
    css: 'linear-gradient(135deg, #082F49 0%, #0E7490 55%, #164E63 100%)',
    darkText: false,
  },
];

export interface SlideTransitionOption {
  id: SlideTransitionType;
  labelId: string;
  labelEn: string;
}

export const SLIDE_TRANSITION_OPTIONS: SlideTransitionOption[] = [
  { id: 'none', labelId: 'Tanpa', labelEn: 'None' },
  { id: 'fade', labelId: 'Pudar (Fade)', labelEn: 'Fade' },
  { id: 'slide-left', labelId: 'Geser Kiri', labelEn: 'Slide Left' },
  { id: 'slide-up', labelId: 'Geser Atas', labelEn: 'Slide Up' },
  { id: 'push', labelId: 'Dorong (Push)', labelEn: 'Push' },
  { id: 'zoom', labelId: 'Perbesar (Zoom)', labelEn: 'Zoom' },
  { id: 'flip', labelId: 'Balik 3D (Flip)', labelEn: '3D Flip' },
  { id: 'cube', labelId: 'Kubus (Cube)', labelEn: 'Cube' },
  { id: 'wipe', labelId: 'Sapu (Wipe)', labelEn: 'Wipe' },
];

export interface ElementAnimOption {
  effect: SlideAnimEffect;
  labelId: string;
  labelEn: string;
  phases: SlideAnimPhase[];
}

export const ELEMENT_ANIMATION_OPTIONS: ElementAnimOption[] = [
  { effect: 'appear', labelId: 'Muncul Langsung', labelEn: 'Appear', phases: ['entrance', 'exit'] },
  { effect: 'fade', labelId: 'Pudar Halus', labelEn: 'Fade', phases: ['entrance', 'exit'] },
  { effect: 'fly-left', labelId: 'Terbang Kiri', labelEn: 'Fly Left', phases: ['entrance', 'exit'] },
  { effect: 'fly-right', labelId: 'Terbang Kanan', labelEn: 'Fly Right', phases: ['entrance', 'exit'] },
  { effect: 'fly-up', labelId: 'Terbang Bawah→Atas', labelEn: 'Fly Up', phases: ['entrance', 'exit'] },
  { effect: 'fly-down', labelId: 'Terbang Atas→Bawah', labelEn: 'Fly Down', phases: ['entrance', 'exit'] },
  { effect: 'zoom', labelId: 'Zoom Skala', labelEn: 'Zoom', phases: ['entrance', 'exit'] },
  { effect: 'bounce', labelId: 'Pantul (Bounce)', labelEn: 'Bounce', phases: ['entrance', 'emphasis'] },
  { effect: 'flip', labelId: 'Putar 3D (Flip)', labelEn: 'Flip', phases: ['entrance', 'emphasis'] },
  { effect: 'pulse', labelId: 'Denyut (Pulse)', labelEn: 'Pulse', phases: ['emphasis'] },
  { effect: 'shake', labelId: 'Goyang (Shake)', labelEn: 'Shake', phases: ['emphasis'] },
  { effect: 'float', labelId: 'Melayang Halus', labelEn: 'Float', phases: ['emphasis'] },
];

export interface SlideLayoutOption {
  id: SlideLayoutPreset;
  labelId: string;
  labelEn: string;
  descId: string;
  descEn: string;
}

export const SLIDE_LAYOUT_OPTIONS: SlideLayoutOption[] = [
  { id: 'title', labelId: 'Judul Utama', labelEn: 'Title Slide', descId: 'Sampul pembuka dengan judul & subjudul', descEn: 'Opening cover with headline & subtitle' },
  { id: 'title-content', labelId: 'Judul & Isi', labelEn: 'Title & Content', descId: 'Judul atas dengan daftar poin rapi', descEn: 'Top heading with structured bullet list' },
  { id: 'two-column', labelId: 'Dua Kolom', labelEn: 'Two Columns', descId: 'Dua kartu konten sejajar kiri-kanan', descEn: 'Side-by-side two-column cards' },
  { id: 'comparison', labelId: 'Perbandingan', labelEn: 'Comparison', descId: 'Sebelum vs Sesudah atau Pro vs Kontra', descEn: 'Before vs After or Pros vs Cons' },
  { id: 'section', labelId: 'Pemisah Bab', labelEn: 'Section Header', descId: 'Judul bab besar dengan garis aksen', descEn: 'Bold chapter divider with accent bar' },
  { id: 'big-metric', labelId: 'Angka / KPI Besar', labelEn: 'Big Metric / KPI', descId: 'Sorotan 3 metrik utama & grafik', descEn: '3 hero KPI tiles with summary note' },
  { id: 'media-caption', labelId: 'Visual & Keterangan', labelEn: 'Media & Caption', descId: 'Bingkai visual kiri dan narasi kanan', descEn: 'Visual frame paired with narrative' },
  { id: 'blank', labelId: 'Kanvas Kosong', labelEn: 'Blank Canvas', descId: 'Slide bersih bebas objek & Markdown', descEn: 'Clean blank 16:9 canvas' },
];

export function isSafeMediaUrl(url: string | undefined | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|avif|gif|jxl);base64,/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function resolveSlideTransition(
  data: PresentationData,
  slideIndex: number
): { type: SlideTransitionType; durationMs: number } {
  const meta = data.slideMeta?.[slideIndex];
  const rawType = meta?.transition || data.transition || 'fade';
  const type: SlideTransitionType = rawType === 'slide' ? 'slide-left' : rawType;
  const durationMs = Math.max(
    150,
    Math.min(2500, meta?.transitionDurationMs ?? data.transitionDurationMs ?? 450)
  );
  return { type, durationMs };
}

export function getSlideTransitionMotionProps(
  type: SlideTransitionType,
  direction: 1 | -1 = 1,
  durationMs = 450,
  reducedMotion = false
): {
  initial: Record<string, string | number>;
  animate: Record<string, string | number>;
  exit: Record<string, string | number>;
  transition: Record<string, unknown>;
} {
  if (reducedMotion || type === 'none') {
    return {
      initial: { opacity: 1 },
      animate: { opacity: 1 },
      exit: { opacity: 1 },
      transition: { duration: 0.01 },
    };
  }
  const durSec = Math.max(0.15, Math.min(2.5, durationMs / 1000));
  const ease = [0.22, 1, 0.36, 1];
  const normalized = type === 'slide' ? 'slide-left' : type;

  switch (normalized) {
    case 'fade':
      return {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
        transition: { duration: durSec, ease },
      };
    case 'slide-left':
      return {
        initial: { opacity: 0, x: direction > 0 ? 72 : -72 },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 0, x: direction > 0 ? -48 : 48 },
        transition: { duration: durSec, ease },
      };
    case 'slide-up':
      return {
        initial: { opacity: 0, y: direction > 0 ? 64 : -64 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: direction > 0 ? -48 : 48 },
        transition: { duration: durSec, ease },
      };
    case 'push':
      return {
        initial: { x: direction > 0 ? '100%' : '-100%', opacity: 0.9 },
        animate: { x: '0%', opacity: 1 },
        exit: { x: direction > 0 ? '-100%' : '100%', opacity: 0.9 },
        transition: { duration: durSec, ease },
      };
    case 'zoom':
      return {
        initial: { opacity: 0, scale: direction > 0 ? 0.86 : 1.12 },
        animate: { opacity: 1, scale: 1 },
        exit: { opacity: 0, scale: direction > 0 ? 1.08 : 0.9 },
        transition: { duration: durSec, ease },
      };
    case 'flip':
      return {
        initial: { opacity: 0, rotateY: direction > 0 ? 75 : -75, scale: 0.94 },
        animate: { opacity: 1, rotateY: 0, scale: 1 },
        exit: { opacity: 0, rotateY: direction > 0 ? -75 : 75, scale: 0.94 },
        transition: { duration: durSec, ease },
      };
    case 'cube':
      return {
        initial: { opacity: 0.25, rotateY: direction > 0 ? 88 : -88, x: direction > 0 ? '40%' : '-40%' },
        animate: { opacity: 1, rotateY: 0, x: '0%' },
        exit: { opacity: 0.25, rotateY: direction > 0 ? -88 : 88, x: direction > 0 ? '-40%' : '40%' },
        transition: { duration: durSec, ease },
      };
    case 'wipe':
      return {
        initial: {
          clipPath: direction > 0 ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)',
          opacity: 0.95,
        },
        animate: { clipPath: 'inset(0 0% 0 0%)', opacity: 1 },
        exit: {
          clipPath: direction > 0 ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)',
          opacity: 0.95,
        },
        transition: { duration: durSec, ease },
      };
    default:
      return {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
        transition: { duration: durSec, ease },
      };
  }
}

// ============================================================================
// Object Animation Click-Step Timeline Engine
// ============================================================================

export interface ComputedAnimationTimeline {
  totalClickSteps: number;
  /** Map of elementId -> click step index (1..totalClickSteps) */
  elementStepMap: Record<string, number>;
  /** Ordered animated elements sorted by animation.order */
  orderedAnimated: SlideCanvasElement[];
}

export function computeSlideAnimationSteps(elements: SlideCanvasElement[] = []): ComputedAnimationTimeline {
  const animated = elements
    .filter(
      (el) =>
        el.animation &&
        el.animation.phase !== 'none' &&
        el.animation.effect !== 'none'
    )
    .sort((a, b) => (a.animation?.order ?? 1) - (b.animation?.order ?? 1));

  const elementStepMap: Record<string, number> = {};
  let currentStep = 0;

  for (let i = 0; i < animated.length; i++) {
    const el = animated[i];
    const trigger = el.animation?.trigger || 'on-click';
    if (i === 0) {
      currentStep = trigger === 'on-click' ? 1 : 0;
    } else if (trigger === 'on-click') {
      currentStep += 1;
    }
    elementStepMap[el.id] = currentStep;
  }

  return {
    totalClickSteps: currentStep,
    elementStepMap,
    orderedAnimated: animated,
  };
}

export function getElementPresentationAnimState(
  element: SlideCanvasElement,
  currentStep: number,
  timeline: ComputedAnimationTimeline,
  reducedMotion = false
): {
  visible: boolean;
  initial: Record<string, string | number | number[]>;
  animate: Record<string, string | number | number[]>;
  transition: Record<string, unknown>;
} {
  const anim = element.animation;
  const baseOpacity = element.opacity ?? 1;
  if (!anim || anim.phase === 'none' || anim.effect === 'none') {
    return {
      visible: true,
      initial: { opacity: baseOpacity, x: 0, y: 0, scale: 1, rotateY: 0 },
      animate: { opacity: baseOpacity, x: 0, y: 0, scale: 1, rotateY: 0 },
      transition: { duration: 0.01 },
    };
  }

  const assignedStep = timeline.elementStepMap[element.id] ?? 1;
  const isTriggered = currentStep >= assignedStep;
  const durSec = reducedMotion ? 0.01 : Math.max(0.15, Math.min(2.5, (anim.durationMs || 500) / 1000));
  const delaySec = reducedMotion ? 0 : Math.max(0, Math.min(3, (anim.delayMs || 0) / 1000));
  const ease = [0.22, 1, 0.36, 1];

  const offsetForEffect = (effect: SlideAnimEffect): Record<string, number> => {
    switch (effect) {
      case 'fly-left':
        return { x: -48, y: 0, scale: 1, rotateY: 0 };
      case 'fly-right':
        return { x: 48, y: 0, scale: 1, rotateY: 0 };
      case 'fly-up':
        return { x: 0, y: 42, scale: 1, rotateY: 0 };
      case 'fly-down':
        return { x: 0, y: -42, scale: 1, rotateY: 0 };
      case 'zoom':
        return { x: 0, y: 0, scale: 0.72, rotateY: 0 };
      case 'bounce':
        return { x: 0, y: -28, scale: 0.88, rotateY: 0 };
      case 'flip':
        return { x: 0, y: 0, scale: 0.92, rotateY: 80 };
      default:
        return { x: 0, y: 0, scale: 1, rotateY: 0 };
    }
  };

  if (anim.phase === 'entrance') {
    if (!isTriggered) {
      return {
        visible: false,
        initial: { opacity: 0, ...offsetForEffect(anim.effect) },
        animate: { opacity: 0, ...offsetForEffect(anim.effect) },
        transition: { duration: 0.01 },
      };
    }
    if (anim.effect === 'appear' || reducedMotion) {
      return {
        visible: true,
        initial: { opacity: baseOpacity, x: 0, y: 0, scale: 1, rotateY: 0 },
        animate: { opacity: baseOpacity, x: 0, y: 0, scale: 1, rotateY: 0 },
        transition: { duration: 0.05, delay: delaySec },
      };
    }
    return {
      visible: true,
      initial: { opacity: 0, ...offsetForEffect(anim.effect) },
      animate: { opacity: baseOpacity, x: 0, y: 0, scale: 1, rotateY: 0 },
      transition:
        anim.effect === 'bounce'
          ? { type: 'spring', stiffness: 360, damping: 18, delay: delaySec }
          : { duration: durSec, delay: delaySec, ease },
    };
  }

  if (anim.phase === 'exit') {
    if (!isTriggered) {
      return {
        visible: true,
        initial: { opacity: baseOpacity, x: 0, y: 0, scale: 1, rotateY: 0 },
        animate: { opacity: baseOpacity, x: 0, y: 0, scale: 1, rotateY: 0 },
        transition: { duration: 0.01 },
      };
    }
    return {
      visible: false,
      initial: { opacity: baseOpacity, x: 0, y: 0, scale: 1, rotateY: 0 },
      animate: { opacity: 0, ...offsetForEffect(anim.effect) },
      transition: { duration: anim.effect === 'appear' ? 0.05 : durSec, delay: delaySec, ease },
    };
  }

  // Emphasis phase: always visible, triggers emphasis animation when step is reached
  if (anim.phase === 'emphasis' && isTriggered && !reducedMotion) {
    if (anim.effect === 'pulse') {
      return {
        visible: true,
        initial: { opacity: baseOpacity, scale: 1 },
        animate: { opacity: baseOpacity, scale: [1, 1.09, 0.97, 1.04, 1] },
        transition: { duration: durSec, delay: delaySec },
      };
    }
    if (anim.effect === 'shake') {
      return {
        visible: true,
        initial: { opacity: baseOpacity, x: 0 },
        animate: { opacity: baseOpacity, x: [0, -10, 10, -7, 7, -3, 0] },
        transition: { duration: durSec, delay: delaySec },
      };
    }
    if (anim.effect === 'bounce') {
      return {
        visible: true,
        initial: { opacity: baseOpacity, y: 0 },
        animate: { opacity: baseOpacity, y: [0, -18, 0, -10, 0] },
        transition: { duration: durSec, delay: delaySec },
      };
    }
    if (anim.effect === 'flip') {
      return {
        visible: true,
        initial: { opacity: baseOpacity, rotateY: 0 },
        animate: { opacity: baseOpacity, rotateY: [0, 360] },
        transition: { duration: durSec, delay: delaySec, ease },
      };
    }
    if (anim.effect === 'float') {
      return {
        visible: true,
        initial: { opacity: baseOpacity, y: 0 },
        animate: { opacity: baseOpacity, y: [0, -8, 0] },
        transition: { duration: Math.max(0.8, durSec), delay: delaySec, repeat: 1 },
      };
    }
  }

  return {
    visible: true,
    initial: { opacity: baseOpacity, x: 0, y: 0, scale: 1, rotateY: 0 },
    animate: { opacity: baseOpacity, x: 0, y: 0, scale: 1, rotateY: 0 },
    transition: { duration: 0.05 },
  };
}

// ============================================================================
// Slide CRUD & Reorder Synchronization (Markdown + SlideMeta + SpeakerNotes)
// ============================================================================

function cloneSlideMeta(meta?: SlideMeta): SlideMeta | undefined {
  if (!meta) return undefined;
  return {
    ...meta,
    background: meta.background ? { ...meta.background } : undefined,
    elements: meta.elements
      ? meta.elements.map((el) => ({
          ...el,
          id: `${el.kind}_${Math.random().toString(36).slice(2, 9)}`,
          chartData: el.chartData ? el.chartData.map((d) => ({ ...d })) : undefined,
          animation: el.animation ? { ...el.animation } : undefined,
        }))
      : undefined,
  };
}

function reindexRecord<T>(
  record: Record<number, T> | undefined,
  orderMap: Array<number | null>,
  newEntries?: Record<number, T | undefined>
): Record<number, T> {
  const next: Record<number, T> = {};
  orderMap.forEach((oldIdx, newIdx) => {
    if (newEntries && newIdx in newEntries) {
      const val = newEntries[newIdx];
      if (val !== undefined) next[newIdx] = val;
      return;
    }
    if (oldIdx !== null && record && record[oldIdx] !== undefined) {
      next[newIdx] = record[oldIdx];
    }
  });
  return next;
}

export function insertSlideAt(
  data: PresentationData,
  insertIndex: number,
  markdownContent: string,
  meta?: SlideMeta
): PresentationData {
  const existing = splitSlides(data.markdown).map((s) => s.markdown);
  const clamped = Math.max(0, Math.min(existing.length, insertIndex));
  const nextSlides = [...existing];
  nextSlides.splice(clamped, 0, markdownContent);

  const orderMap: Array<number | null> = existing.map((_, i) => i);
  orderMap.splice(clamped, 0, null);

  return {
    ...data,
    markdown: nextSlides.join('\n\n---\n\n'),
    slideMeta: reindexRecord(data.slideMeta, orderMap, meta ? { [clamped]: meta } : undefined),
    speakerNotes: reindexRecord(data.speakerNotes, orderMap),
  };
}

export function duplicateSlideAt(data: PresentationData, index: number): PresentationData {
  const existing = splitSlides(data.markdown).map((s) => s.markdown);
  if (index < 0 || index >= existing.length) return data;
  const targetIdx = index + 1;
  const nextSlides = [...existing];
  nextSlides.splice(targetIdx, 0, existing[index]);

  const orderMap: Array<number | null> = existing.map((_, i) => i);
  orderMap.splice(targetIdx, 0, null);

  const clonedMeta = cloneSlideMeta(data.slideMeta?.[index]);
  const clonedNote = data.speakerNotes?.[index];

  return {
    ...data,
    markdown: nextSlides.join('\n\n---\n\n'),
    slideMeta: reindexRecord(data.slideMeta, orderMap, clonedMeta ? { [targetIdx]: clonedMeta } : undefined),
    speakerNotes: reindexRecord(
      data.speakerNotes,
      orderMap,
      clonedNote !== undefined ? { [targetIdx]: clonedNote } : undefined
    ),
  };
}

export function deleteSlideAt(data: PresentationData, index: number): PresentationData {
  const existing = splitSlides(data.markdown).map((s) => s.markdown);
  if (existing.length <= 1 || index < 0 || index >= existing.length) return data;
  const nextSlides = existing.filter((_, i) => i !== index);
  const orderMap: Array<number | null> = existing
    .map((_, i) => i)
    .filter((i) => i !== index);

  return {
    ...data,
    markdown: nextSlides.join('\n\n---\n\n'),
    slideMeta: reindexRecord(data.slideMeta, orderMap),
    speakerNotes: reindexRecord(data.speakerNotes, orderMap),
  };
}

export function moveSlideTo(
  data: PresentationData,
  fromIndex: number,
  toIndex: number
): PresentationData {
  const existing = splitSlides(data.markdown).map((s) => s.markdown);
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    fromIndex >= existing.length ||
    toIndex < 0 ||
    toIndex >= existing.length
  ) {
    return data;
  }

  const nextSlides = [...existing];
  const [movedMd] = nextSlides.splice(fromIndex, 1);
  nextSlides.splice(toIndex, 0, movedMd);

  const orderMap: Array<number | null> = existing.map((_, i) => i);
  const [movedIdx] = orderMap.splice(fromIndex, 1);
  orderMap.splice(toIndex, 0, movedIdx);

  return {
    ...data,
    markdown: nextSlides.join('\n\n---\n\n'),
    slideMeta: reindexRecord(data.slideMeta, orderMap),
    speakerNotes: reindexRecord(data.speakerNotes, orderMap),
  };
}

export function applyTransitionToAllSlides(
  data: PresentationData,
  transition: SlideTransitionType,
  durationMs: number
): PresentationData {
  const count = splitSlides(data.markdown).length;
  const nextMeta: Record<number, SlideMeta> = { ...(data.slideMeta || {}) };
  for (let i = 0; i < count; i++) {
    nextMeta[i] = {
      ...(nextMeta[i] || {}),
      transition,
      transitionDurationMs: durationMs,
    };
  }
  return {
    ...data,
    transition,
    transitionDurationMs: durationMs,
    slideMeta: nextMeta,
  };
}

// ============================================================================
// Canvas Element Factory & Layout Presets
// ============================================================================

export function generateElementId(prefix = 'el'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createDefaultElement(
  kind: SlideCanvasElement['kind'],
  theme: PresentationThemeSpec,
  overrides: Partial<SlideCanvasElement> = {}
): SlideCanvasElement {
  const baseZ = overrides.zIndex ?? 10;
  const accent = theme.defaultAccent;
  const textCol = theme.defaultText;
  const surface = theme.surfaceBg;

  if (kind === 'text') {
    return {
      id: generateElementId('txt'),
      kind: 'text',
      x: 12,
      y: 22,
      w: 44,
      h: 16,
      rotation: 0,
      zIndex: baseZ,
      opacity: 1,
      text: 'Ketik teks di sini',
      fontSize: 22,
      fontWeight: 'semibold',
      textAlign: 'left',
      textColor: textCol,
      fillColor: 'transparent',
      strokeColor: 'transparent',
      strokeWidth: 0,
      borderRadius: 8,
      shadow: 'none',
      ...overrides,
    };
  }

  if (kind === 'shape') {
    const shapeKind: SlideShapeKind = overrides.shapeKind || 'rounded-rect';
    const isLine =
      shapeKind === 'line' ||
      shapeKind === 'dashed-line' ||
      shapeKind === 'arrow-right' ||
      shapeKind === 'arrow-both';
    return {
      id: generateElementId('shp'),
      kind: 'shape',
      x: isLine ? 22 : 34,
      y: isLine ? 48 : 28,
      w: isLine ? 38 : 26,
      h: isLine ? 8 : 24,
      rotation: 0,
      zIndex: baseZ,
      opacity: 1,
      shapeKind,
      text: isLine ? '' : '',
      fontSize: 16,
      fontWeight: 'semibold',
      textAlign: 'center',
      textColor: '#FFFFFF',
      fillColor: isLine ? 'transparent' : accent,
      strokeColor: isLine ? accent : 'transparent',
      strokeWidth: isLine ? 4 : 0,
      borderRadius: shapeKind === 'rounded-rect' ? 14 : 0,
      shadow: isLine ? 'none' : 'sm',
      ...overrides,
    };
  }

  if (kind === 'icon') {
    return {
      id: generateElementId('ico'),
      kind: 'icon',
      x: 42,
      y: 34,
      w: 14,
      h: 22,
      rotation: 0,
      zIndex: baseZ,
      opacity: 1,
      iconName: (overrides.iconName || 'rocket') as SlideIconName,
      fillColor: surface,
      strokeColor: accent,
      strokeWidth: 1.5,
      textColor: accent,
      borderRadius: 14,
      shadow: 'sm',
      ...overrides,
    };
  }

  if (kind === 'image') {
    return {
      id: generateElementId('img'),
      kind: 'image',
      x: 52,
      y: 18,
      w: 38,
      h: 54,
      rotation: 0,
      zIndex: baseZ,
      opacity: 1,
      imageUrl: overrides.imageUrl || '',
      imageAlt: overrides.imageAlt || 'Gambar Slide',
      imageFrame: 'rounded',
      imageFit: 'cover',
      borderRadius: 12,
      shadow: 'md',
      ...overrides,
    };
  }

  // Chart
  const chartType: SlideChartType = overrides.chartType || 'bar';
  const defaultData: SlideChartDatum[] = [
    { label: 'Q1', value: 42, color: '#2563EB' },
    { label: 'Q2', value: 68, color: '#0EA5E9' },
    { label: 'Q3', value: 55, color: '#10B981' },
    { label: 'Q4', value: 89, color: '#F59E0B' },
  ];
  return {
    id: generateElementId('cht'),
    kind: 'chart',
    x: 48,
    y: 18,
    w: 44,
    h: 56,
    rotation: 0,
    zIndex: baseZ,
    opacity: 1,
    chartType,
    chartTitle: 'Pertumbuhan Kinerja',
    chartData: defaultData,
    fillColor: surface,
    strokeColor: theme.inverted ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)',
    strokeWidth: 1,
    textColor: textCol,
    borderRadius: 12,
    shadow: 'sm',
    ...overrides,
  };
}

export function isCanvasOnlySlideMarkdown(md: string | undefined | null): boolean {
  if (!md) return true;
  return md.replace(/<!--[\s\S]*?-->/g, '').trim().length === 0;
}

export function applyLayoutPresetToSlide(
  data: PresentationData,
  slideIndex: number,
  layout: SlideLayoutPreset,
  lang: 'id' | 'en' = 'id'
): PresentationData {
  const theme = resolvePresentationTheme(data.theme);
  const slides = splitSlides(data.markdown).map((s) => s.markdown);
  const existingMeta = data.slideMeta?.[slideIndex] || {};
  const accent = data.accentColor || theme.defaultAccent;
  const textColor = data.textColor || theme.defaultText;
  const cardBg = theme.surfaceBg;
  const subtleStroke = theme.inverted ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)';

  let nextMd = slides[slideIndex] ?? '';
  let nextElements: SlideCanvasElement[] = [];

  if (layout === 'title') {
    nextMd = lang === 'id' ? '# Judul Presentasi Utama\n\nSubjudul singkat atau nama pembicara' : '# Main Presentation Title\n\nSubtitle or presenter name';
    nextElements = [
      createDefaultElement('shape', theme, {
        shapeKind: 'line',
        x: 8,
        y: 26,
        w: 14,
        h: 4,
        strokeColor: accent,
        strokeWidth: 5,
        zIndex: 2,
      }),
    ];
  } else if (layout === 'title-content') {
    nextMd =
      lang === 'id'
        ? '## Judul Pembahasan\n\n- Poin strategi utama pertama\n- Dukungan data dan bukti kunci\n- Langkah eksekusi berikutnya'
        : '## Discussion Title\n\n- Primary strategic point\n- Supporting data and insights\n- Recommended next actions';
    nextElements = [];
  } else if (layout === 'two-column') {
    nextMd = '<!-- vz-slide:two-column -->';
    nextElements = [
      createDefaultElement('text', theme, {
        x: 6,
        y: 8,
        w: 88,
        h: 12,
        text: lang === 'id' ? 'Ringkasan Dua Kolom' : 'Two-Column Overview',
        fontSize: 28,
        fontWeight: 'bold',
        textColor,
        zIndex: 2,
      }),
      createDefaultElement('text', theme, {
        x: 6,
        y: 24,
        w: 42,
        h: 60,
        text:
          lang === 'id'
            ? 'Kolom Pertama\n\n• Fokus utama dan konteks masalah\n• Target pencapaian kuartal ini'
            : 'First Column\n\n• Core context and key objectives\n• Quarterly milestones',
        fontSize: 16,
        fontWeight: 'normal',
        fillColor: cardBg,
        strokeColor: subtleStroke,
        strokeWidth: 1,
        borderRadius: 12,
        textColor,
        zIndex: 3,
      }),
      createDefaultElement('text', theme, {
        x: 52,
        y: 24,
        w: 42,
        h: 60,
        text:
          lang === 'id'
            ? 'Kolom Kedua\n\n• Rencana aksi terukur\n• Estimasi dampak dan hasil'
            : 'Second Column\n\n• Measurable action plan\n• Expected impact & outcomes',
        fontSize: 16,
        fontWeight: 'normal',
        fillColor: cardBg,
        strokeColor: subtleStroke,
        strokeWidth: 1,
        borderRadius: 12,
        textColor,
        zIndex: 4,
      }),
    ];
  } else if (layout === 'comparison') {
    nextMd = '<!-- vz-slide:comparison -->';
    nextElements = [
      createDefaultElement('text', theme, {
        x: 6,
        y: 7,
        w: 88,
        h: 12,
        text: lang === 'id' ? 'Perbandingan Solusi' : 'Solution Comparison',
        fontSize: 28,
        fontWeight: 'bold',
        textColor,
        zIndex: 2,
      }),
      createDefaultElement('shape', theme, {
        shapeKind: 'rounded-rect',
        x: 6,
        y: 22,
        w: 41,
        h: 11,
        fillColor: '#64748B',
        text: lang === 'id' ? 'Kondisi Sebelumnya' : 'Before',
        textColor: '#FFFFFF',
        fontSize: 16,
        zIndex: 3,
      }),
      createDefaultElement('shape', theme, {
        shapeKind: 'rounded-rect',
        x: 53,
        y: 22,
        w: 41,
        h: 11,
        fillColor: accent,
        text: lang === 'id' ? 'Pendekatan Baru' : 'After',
        textColor: '#FFFFFF',
        fontSize: 16,
        zIndex: 4,
      }),
      createDefaultElement('text', theme, {
        x: 6,
        y: 36,
        w: 41,
        h: 48,
        text:
          lang === 'id'
            ? '• Proses manual dan tersebar\n• Waktu respons lebih lambat\n• Sulit dilacak lintas tim'
            : '• Fragmented manual workflow\n• Slower turnaround time\n• Hard to track across teams',
        fontSize: 15,
        fontWeight: 'normal',
        fillColor: cardBg,
        strokeColor: subtleStroke,
        strokeWidth: 1,
        borderRadius: 12,
        textColor,
        zIndex: 5,
      }),
      createDefaultElement('text', theme, {
        x: 53,
        y: 36,
        w: 41,
        h: 48,
        text:
          lang === 'id'
            ? '• Terpusat dan kolaboratif real-time\n• Otomatisasi alur kerja cepat\n• Transparan dan terukur'
            : '• Unified real-time collaboration\n• Fast automated workflows\n• Transparent and measurable',
        fontSize: 15,
        fontWeight: 'normal',
        fillColor: cardBg,
        strokeColor: accent,
        strokeWidth: 1.5,
        borderRadius: 12,
        textColor,
        zIndex: 6,
      }),
    ];
  } else if (layout === 'section') {
    nextMd = '<!-- vz-slide:section -->';
    nextElements = [
      createDefaultElement('shape', theme, {
        shapeKind: 'rounded-rect',
        x: 8,
        y: 34,
        w: 12,
        h: 3,
        fillColor: accent,
        borderRadius: 99,
        zIndex: 2,
      }),
      createDefaultElement('text', theme, {
        x: 8,
        y: 40,
        w: 84,
        h: 18,
        text: lang === 'id' ? '01. Bagian Pembahasan Baru' : '01. New Section Chapter',
        fontSize: 36,
        fontWeight: 'bold',
        textColor,
        zIndex: 3,
      }),
      createDefaultElement('text', theme, {
        x: 8,
        y: 60,
        w: 72,
        h: 12,
        text: lang === 'id' ? 'Ringkasan singkat fokus utama untuk bab ini' : 'Brief summary of what this chapter covers',
        fontSize: 18,
        fontWeight: 'normal',
        textColor,
        opacity: 0.78,
        zIndex: 4,
      }),
    ];
  } else if (layout === 'big-metric') {
    nextMd = '<!-- vz-slide:big-metric -->';
    nextElements = [
      createDefaultElement('text', theme, {
        x: 6,
        y: 8,
        w: 88,
        h: 12,
        text: lang === 'id' ? 'Sorotan Metrik Utama' : 'Key Performance Highlights',
        fontSize: 28,
        fontWeight: 'bold',
        textColor,
        zIndex: 2,
      }),
      createDefaultElement('text', theme, {
        x: 6,
        y: 26,
        w: 27,
        h: 34,
        text: '98.4%\n\nKepuasan Pengguna',
        fontSize: 22,
        fontWeight: 'bold',
        textAlign: 'center',
        fillColor: cardBg,
        strokeColor: subtleStroke,
        strokeWidth: 1,
        borderRadius: 12,
        textColor: accent,
        zIndex: 3,
        animation: { phase: 'entrance', effect: 'fly-up', trigger: 'on-click', order: 1, durationMs: 450, delayMs: 0 },
      }),
      createDefaultElement('text', theme, {
        x: 36.5,
        y: 26,
        w: 27,
        h: 34,
        text: '3.2x\n\nKecepatan Eksekusi',
        fontSize: 22,
        fontWeight: 'bold',
        textAlign: 'center',
        fillColor: cardBg,
        strokeColor: subtleStroke,
        strokeWidth: 1,
        borderRadius: 12,
        textColor: '#10B981',
        zIndex: 4,
        animation: { phase: 'entrance', effect: 'fly-up', trigger: 'on-click', order: 2, durationMs: 450, delayMs: 0 },
      }),
      createDefaultElement('text', theme, {
        x: 67,
        y: 26,
        w: 27,
        h: 34,
        text: '24/7\n\nSinkronisasi Cloud',
        fontSize: 22,
        fontWeight: 'bold',
        textAlign: 'center',
        fillColor: cardBg,
        strokeColor: subtleStroke,
        strokeWidth: 1,
        borderRadius: 12,
        textColor: '#F59E0B',
        zIndex: 5,
        animation: { phase: 'entrance', effect: 'fly-up', trigger: 'on-click', order: 3, durationMs: 450, delayMs: 0 },
      }),
      createDefaultElement('text', theme, {
        x: 6,
        y: 66,
        w: 88,
        h: 16,
        text:
          lang === 'id'
            ? 'Klik objek di atas untuk mengubah angka, warna, atau urutan animasi klik.'
            : 'Click any metric tile above to edit values, colors, or click animation order.',
        fontSize: 14,
        fontWeight: 'normal',
        textAlign: 'center',
        textColor,
        opacity: 0.72,
        zIndex: 6,
      }),
    ];
  } else if (layout === 'media-caption') {
    nextMd = '<!-- vz-slide:media-caption -->';
    nextElements = [
      createDefaultElement('chart', theme, {
        x: 6,
        y: 16,
        w: 46,
        h: 64,
        chartType: 'bar',
        chartTitle: lang === 'id' ? 'Tren Kuartalan' : 'Quarterly Trend',
        zIndex: 2,
      }),
      createDefaultElement('text', theme, {
        x: 56,
        y: 18,
        w: 38,
        h: 16,
        text: lang === 'id' ? 'Analisis & Temuan Utama' : 'Analysis & Key Takeaways',
        fontSize: 24,
        fontWeight: 'bold',
        textColor,
        zIndex: 3,
      }),
      createDefaultElement('text', theme, {
        x: 56,
        y: 38,
        w: 38,
        h: 40,
        text:
          lang === 'id'
            ? '• Lonjakan terbesar terjadi di Q4 (+61%)\n• Efisiensi biaya meningkat stabil\n• Siap ekspansi ke tahap berikutnya'
            : '• Highest growth reached in Q4 (+61%)\n• Cost efficiency improved steadily\n• Ready for the next rollout phase',
        fontSize: 15,
        fontWeight: 'normal',
        textColor,
        zIndex: 4,
      }),
    ];
  } else if (layout === 'blank') {
    nextMd = '<!-- vz-slide:blank -->';
    nextElements = [];
  }

  slides[slideIndex] = nextMd;
  return {
    ...data,
    markdown: slides.join('\n\n---\n\n'),
    slideMeta: {
      ...(data.slideMeta || {}),
      [slideIndex]: {
        ...existingMeta,
        layout,
        elements: nextElements,
      },
    },
  };
}

// ============================================================================
// Geometry, Snap-to-Grid, Smart Guides, Alignment & Layering
// ============================================================================

export function clampElementBox(box: { x: number; y: number; w: number; h: number }): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  const w = Math.max(4, Math.min(100, Number(box.w.toFixed(2))));
  const h = Math.max(4, Math.min(100, Number(box.h.toFixed(2))));
  const x = Math.max(-10, Math.min(100 - Math.min(w, 10), Number(box.x.toFixed(2))));
  const y = Math.max(-10, Math.min(100 - Math.min(h, 10), Number(box.y.toFixed(2))));
  return { x, y, w, h };
}

export interface AlignmentGuide {
  axis: 'x' | 'y';
  pos: number; // percentage 0..100
}

export function snapPositionWithGuides(
  movingBox: { x: number; y: number; w: number; h: number },
  otherBoxes: Array<{ x: number; y: number; w: number; h: number }>,
  options: { snapGrid?: boolean; gridStep?: number; threshold?: number } = {}
): { x: number; y: number; guides: AlignmentGuide[] } {
  const threshold = options.threshold ?? 1.25;
  const gridStep = options.gridStep ?? 2.5;
  let nextX = movingBox.x;
  let nextY = movingBox.y;
  const guides: AlignmentGuide[] = [];

  // Candidate X targets (slide edges + center + sibling edges/centers)
  const xTargets = [5, 50, 95];
  const yTargets = [5, 50, 95];
  for (const b of otherBoxes) {
    xTargets.push(b.x, b.x + b.w / 2, b.x + b.w);
    yTargets.push(b.y, b.y + b.h / 2, b.y + b.h);
  }

  let snappedX = false;
  const movingXEdges = [
    { offset: 0, val: movingBox.x },
    { offset: movingBox.w / 2, val: movingBox.x + movingBox.w / 2 },
    { offset: movingBox.w, val: movingBox.x + movingBox.w },
  ];
  for (const edge of movingXEdges) {
    for (const target of xTargets) {
      if (Math.abs(edge.val - target) <= threshold) {
        nextX = target - edge.offset;
        guides.push({ axis: 'x', pos: target });
        snappedX = true;
        break;
      }
    }
    if (snappedX) break;
  }

  let snappedY = false;
  const movingYEdges = [
    { offset: 0, val: movingBox.y },
    { offset: movingBox.h / 2, val: movingBox.y + movingBox.h / 2 },
    { offset: movingBox.h, val: movingBox.y + movingBox.h },
  ];
  for (const edge of movingYEdges) {
    for (const target of yTargets) {
      if (Math.abs(edge.val - target) <= threshold) {
        nextY = target - edge.offset;
        guides.push({ axis: 'y', pos: target });
        snappedY = true;
        break;
      }
    }
    if (snappedY) break;
  }

  if (options.snapGrid) {
    if (!snappedX) nextX = Math.round(nextX / gridStep) * gridStep;
    if (!snappedY) nextY = Math.round(nextY / gridStep) * gridStep;
  }

  return {
    x: Number(nextX.toFixed(2)),
    y: Number(nextY.toFixed(2)),
    guides,
  };
}

export type SlideAlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export function alignElementsOnSlide(
  elements: SlideCanvasElement[],
  selectedIds: string[],
  mode: SlideAlignMode
): SlideCanvasElement[] {
  if (selectedIds.length === 0) return elements;
  const selectedSet = new Set(selectedIds);
  const margin = 5;

  return elements.map((el) => {
    if (!selectedSet.has(el.id) || el.locked) return el;
    switch (mode) {
      case 'left':
        return { ...el, x: margin };
      case 'center':
        return { ...el, x: Number(((100 - el.w) / 2).toFixed(2)) };
      case 'right':
        return { ...el, x: Number((100 - margin - el.w).toFixed(2)) };
      case 'top':
        return { ...el, y: margin };
      case 'middle':
        return { ...el, y: Number(((100 - el.h) / 2).toFixed(2)) };
      case 'bottom':
        return { ...el, y: Number((100 - margin - el.h).toFixed(2)) };
      default:
        return el;
    }
  });
}

export function reorderElementLayer(
  elements: SlideCanvasElement[],
  elementId: string,
  action: 'front' | 'back' | 'forward' | 'backward'
): SlideCanvasElement[] {
  const ordered = [...elements].sort((a, b) => a.zIndex - b.zIndex);
  const idx = ordered.findIndex((e) => e.id === elementId);
  if (idx === -1) return elements;

  const [item] = ordered.splice(idx, 1);
  if (action === 'front') ordered.push(item);
  else if (action === 'back') ordered.unshift(item);
  else if (action === 'forward') ordered.splice(Math.min(ordered.length, idx + 1), 0, item);
  else if (action === 'backward') ordered.splice(Math.max(0, idx - 1), 0, item);

  const zMap = new Map<string, number>();
  ordered.forEach((el, i) => zMap.set(el.id, i + 1));

  return elements.map((el) => ({
    ...el,
    zIndex: zMap.get(el.id) ?? el.zIndex,
  }));
}

export function resolveSlideBackgroundStyle(
  bg: SlideBackgroundConfig | undefined,
  theme: PresentationThemeSpec,
  deckBgColor?: string
): {
  style: React.CSSProperties;
  hasCustomBackground: boolean;
  isDarkSurface: boolean;
  overlayOpacity: number;
  safeImageUrl: string | null;
} {
  if (!bg || bg.mode === 'theme') {
    return {
      style: deckBgColor ? { backgroundColor: deckBgColor } : {},
      hasCustomBackground: Boolean(deckBgColor),
      isDarkSurface: theme.inverted,
      overlayOpacity: 0,
      safeImageUrl: null,
    };
  }
  if (bg.mode === 'solid' && bg.color) {
    return {
      style: { backgroundColor: bg.color },
      hasCustomBackground: true,
      isDarkSurface: isHexColorDark(bg.color),
      overlayOpacity: 0,
      safeImageUrl: null,
    };
  }
  if (bg.mode === 'gradient' && bg.gradient) {
    const matchedPreset = SLIDE_GRADIENT_PRESETS.find((p) => p.css === bg.gradient);
    return {
      style: { backgroundImage: bg.gradient },
      hasCustomBackground: true,
      isDarkSurface: matchedPreset ? !matchedPreset.darkText : theme.inverted,
      overlayOpacity: 0,
      safeImageUrl: null,
    };
  }
  if (bg.mode === 'image' && isSafeMediaUrl(bg.imageUrl)) {
    return {
      style: {
        backgroundColor: '#0F172A',
      },
      hasCustomBackground: true,
      isDarkSurface: true,
      overlayOpacity: Math.max(0, Math.min(0.85, bg.overlayOpacity ?? 0.35)),
      safeImageUrl: bg.imageUrl!.trim(),
    };
  }
  return {
    style: deckBgColor ? { backgroundColor: deckBgColor } : {},
    hasCustomBackground: Boolean(deckBgColor),
    isDarkSurface: theme.inverted,
    overlayOpacity: 0,
    safeImageUrl: null,
  };
}

export function isHexColorDark(hex: string): boolean {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.52;
}

// ============================================================================
// Pure SVG Chart Geometry Calculators (Bar, Line, Pie / Donut)
// ============================================================================

export const CHART_FALLBACK_COLORS = [
  '#2563EB',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
  '#14B8A6',
  '#EC4899',
];

export interface PieSliceGeometry {
  label: string;
  value: number;
  percent: number;
  color: string;
  path: string;
}

export function computePieChartSlices(
  data: SlideChartDatum[],
  cx = 100,
  cy = 100,
  outerR = 78,
  innerR = 0
): PieSliceGeometry[] {
  const valid = data.filter((d) => Number.isFinite(d.value) && d.value > 0);
  const total = valid.reduce((sum, d) => sum + d.value, 0);
  if (total <= 0) return [];

  let startAngle = -Math.PI / 2;
  return valid.map((d, i) => {
    const frac = d.value / total;
    const sweep = Math.min(Math.PI * 1.999, frac * Math.PI * 2);
    const endAngle = startAngle + sweep;
    const largeArc = sweep > Math.PI ? 1 : 0;

    const x1 = cx + outerR * Math.cos(startAngle);
    const y1 = cy + outerR * Math.sin(startAngle);
    const x2 = cx + outerR * Math.cos(endAngle);
    const y2 = cy + outerR * Math.sin(endAngle);

    let path: string;
    if (innerR > 0) {
      const ix1 = cx + innerR * Math.cos(endAngle);
      const iy1 = cy + innerR * Math.sin(endAngle);
      const ix2 = cx + innerR * Math.cos(startAngle);
      const iy2 = cy + innerR * Math.sin(startAngle);
      path = [
        `M ${x1.toFixed(2)} ${y1.toFixed(2)}`,
        `A ${outerR} ${outerR} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
        `L ${ix1.toFixed(2)} ${iy1.toFixed(2)}`,
        `A ${innerR} ${innerR} 0 ${largeArc} 0 ${ix2.toFixed(2)} ${iy2.toFixed(2)}`,
        'Z',
      ].join(' ');
    } else {
      path = [
        `M ${cx} ${cy}`,
        `L ${x1.toFixed(2)} ${y1.toFixed(2)}`,
        `A ${outerR} ${outerR} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
        'Z',
      ].join(' ');
    }

    startAngle = endAngle;
    return {
      label: d.label,
      value: d.value,
      percent: Math.round(frac * 100),
      color: d.color || CHART_FALLBACK_COLORS[i % CHART_FALLBACK_COLORS.length],
      path,
    };
  });
}

export function computeBarChartGeometry(
  data: SlideChartDatum[],
  width = 320,
  height = 180
): Array<{
  label: string;
  value: number;
  color: string;
  x: number;
  y: number;
  w: number;
  h: number;
}> {
  if (data.length === 0) return [];
  const maxVal = Math.max(1, ...data.map((d) => Math.max(0, d.value)));
  const padL = 24;
  const padR = 16;
  const padT = 22;
  const padB = 30;
  const plotW = Math.max(40, width - padL - padR);
  const plotH = Math.max(40, height - padT - padB);
  const slotW = plotW / data.length;
  const barW = Math.max(10, Math.min(46, slotW * 0.62));

  return data.map((d, i) => {
    const clamped = Math.max(0, d.value);
    const barH = Math.max(2, (clamped / maxVal) * plotH);
    const x = padL + i * slotW + (slotW - barW) / 2;
    const y = padT + (plotH - barH);
    return {
      label: d.label,
      value: clamped,
      color: d.color || CHART_FALLBACK_COLORS[i % CHART_FALLBACK_COLORS.length],
      x: Number(x.toFixed(1)),
      y: Number(y.toFixed(1)),
      w: Number(barW.toFixed(1)),
      h: Number(barH.toFixed(1)),
    };
  });
}

export function computeLineChartPoints(
  data: SlideChartDatum[],
  width = 320,
  height = 180
): Array<{ label: string; value: number; x: number; y: number; color: string }> {
  if (data.length === 0) return [];
  const maxVal = Math.max(1, ...data.map((d) => Math.max(0, d.value)));
  const padL = 26;
  const padR = 20;
  const padT = 22;
  const padB = 30;
  const plotW = Math.max(40, width - padL - padR);
  const plotH = Math.max(40, height - padT - padB);

  return data.map((d, i) => {
    const clamped = Math.max(0, d.value);
    const x =
      data.length === 1
        ? padL + plotW / 2
        : padL + (i / (data.length - 1)) * plotW;
    const y = padT + (1 - clamped / maxVal) * plotH;
    return {
      label: d.label,
      value: clamped,
      x: Number(x.toFixed(1)),
      y: Number(y.toFixed(1)),
      color: d.color || CHART_FALLBACK_COLORS[i % CHART_FALLBACK_COLORS.length],
    };
  });
}
