import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BarChart3,
  Bold,
  BookMarked,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
  Download,
  Eye,
  FolderOpen,
  Grid,
  Hash,
  Image as ImageIcon,
  Italic,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  LineChart,
  Lock,
  Maximize2,
  MessageSquare,
  Minus,
  PanelRight,
  PenLine,
  PieChart,
  Play,
  Plus,
  Presentation,
  Redo2,
  RotateCw,
  Shapes,
  Sparkles,
  SpellCheck,
  Square,
  Star,
  Table2,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Wand2,
} from 'lucide-react';
import { DESK_COPY } from '../../data/i18n';
import type { BuiltInTemplate } from '../../data/templatesGallery';
import type {
  CitationItem,
  CitationStyle,
  DeskDocument,
  Language,
  PresentationData,
  SlideAnimEffect,
  SlideAnimPhase,
  SlideBackgroundConfig,
  SlideCanvasElement,
  SlideChartType,
  SlideIconName,
  SlideLayoutPreset,
  SlideMeta,
  SlideShapeKind,
  SlideTheme,
  SlideTransitionType,
  UserCustomFont,
  WorkspaceAssetItem,
} from '../../types/desk';
import {
  DEFAULT_DOC_RICH_SETTINGS,
  formatInTextCitation,
  generateBibliographyMarkdown,
} from '../../utils/citationEngine';
import {
  BUILTIN_DESK_FONTS,
  loadUserCustomFonts,
  resolveFontFamilyCss,
} from '../../utils/customFonts';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import { presentationToOdpXml } from '../../utils/exportFormats';
import { markdownToWordHtml, splitSlides } from '../../utils/markdownEngine';
import {
  checkMultilingualSpelling,
  replaceWordPreservingMarkup,
  transformTextCase,
  type SpellCheckLangCode,
  type TextCaseMode,
} from '../../utils/hunspellEngine';
import { getWorkspaceAssetUrl } from '../../utils/workspaceAssets';
import {
  compressUploadedImageFile,
  MAX_MEDIA_COMPRESSED_BYTES,
  MAX_MEDIA_RAW_UPLOAD_BYTES,
  type NextGenImageTarget,
} from '../../utils/mediaCompressor';
import type { PrintExportOptions } from '../../utils/pdfPrintEngine';
import {
  alignElementsOnSlide,
  applyLayoutPresetToSlide,
  applyThemeToPresentation,
  applyTransitionToAllSlides,
  clampElementBox,
  computeSlideAnimationSteps,
  createDefaultElement,
  deleteSlideAt,
  duplicateSlideAt,
  ELEMENT_ANIMATION_OPTIONS,
  generateElementId,
  getElementPresentationAnimState,
  getSlideTransitionMotionProps,
  insertSlideAt,
  isCanvasOnlySlideMarkdown,
  moveSlideTo,
  PRESENTATION_THEME_LIST,
  reorderElementLayer,
  resolvePresentationTheme,
  resolveSlideBackgroundStyle,
  resolveSlideTransition,
  SLIDE_GRADIENT_PRESETS,
  SLIDE_LAYOUT_OPTIONS,
  SLIDE_TRANSITION_OPTIONS,
  snapPositionWithGuides,
  type AlignmentGuide,
  type SlideAlignMode,
} from '../../utils/presentationEngine';
import { detectEmbeddedMediaInDoc, formatStorageBytes } from '../../utils/storageMeter';
import { CitationManagerModal } from '../CitationManagerModal';
import { ColorPickerPopover } from '../ColorPickerPopover';
import { EditorRibbon } from '../EditorRibbon';
import { CustomFontManagerModal } from '../CustomFontManagerModal';
import { EditorTextStatusBar } from '../EditorTextStatusBar';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import {
  HunspellSpellCheckModal,
  InlineSpellErrorBar,
  TableGridPickerPopover,
} from './DocsAdvancedDrawers';
import { MarkdownRenderer } from './MarkdownRenderer';
import {
  PresentationElementRenderer,
  SLIDE_ICON_LIST,
  SLIDE_ICON_MAP,
} from './PresentationElementRenderer';
import {
  PresentationInspectorPanel,
  type InspectorTabId,
} from './PresentationInspectorPanel';
import { PresentationProStage } from './PresentationProStage';
import {
  MobileSlideModeSwitch,
  ScaledSlideViewport,
  SlideStageContent,
} from './ScaledSlideViewport';
import {
  getSavedMobileSlideMode,
  saveMobileSlideMode,
  type MobileSlideDisplayMode,
} from '../../utils/presentationCastEngine';
import { UniversalRichTextField } from './UniversalRichTextField';

interface PresentationsEditorProps {
  doc: DeskDocument;
  lang: Language;
  onChangePresentation: (data: PresentationData) => void;
  onSlideChange: (slideIndex: number) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const SHAPE_DRAWER_ITEMS: Array<{
  kind: SlideShapeKind;
  labelId: string;
  labelEn: string;
}> = [
  { kind: 'rounded-rect', labelId: 'Kotak Bulat', labelEn: 'Rounded' },
  { kind: 'rect', labelId: 'Persegi', labelEn: 'Rectangle' },
  { kind: 'pill', labelId: 'Kapsul', labelEn: 'Pill' },
  { kind: 'circle', labelId: 'Lingkaran', labelEn: 'Circle' },
  { kind: 'triangle', labelId: 'Segitiga', labelEn: 'Triangle' },
  { kind: 'diamond', labelId: 'Belah Ketupat', labelEn: 'Diamond' },
  { kind: 'hexagon', labelId: 'Segi Enam', labelEn: 'Hexagon' },
  { kind: 'star', labelId: 'Bintang', labelEn: 'Star' },
  { kind: 'callout', labelId: 'Balon Teks', labelEn: 'Callout' },
  { kind: 'line', labelId: 'Garis', labelEn: 'Line' },
  { kind: 'dashed-line', labelId: 'Garis Putus', labelEn: 'Dashed' },
  { kind: 'arrow-right', labelId: 'Panah Kanan', labelEn: 'Arrow' },
  { kind: 'arrow-both', labelId: 'Panah 2 Arah', labelEn: 'Bi-Arrow' },
];

function parseSlideHeadingAndBody(rawMd: string): {
  headingPrefix: string;
  headingText: string;
  bodyText: string;
  images: Array<{ raw: string; alt: string; url: string }>;
} {
  const lines = rawMd.split('\n');
  let headingPrefix = '## ';
  let headingText = '';
  let bodyStartIdx = 0;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine.trim()) continue;
    const match = rawLine.trimStart().match(/^(#{1,3})\s+(.*)$/);
    if (match) {
      headingPrefix = `${match[1]} `;
      headingText = match[2];
      bodyStartIdx = i + 1;
    }
    break;
  }

  const remaining = lines.slice(bodyStartIdx).join('\n').replace(/^\n+/, '');
  const images: Array<{ raw: string; alt: string; url: string }> = [];
  const imgRegex = /!\[([^\]]*)\]\(([^)]+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = imgRegex.exec(remaining)) !== null) {
    images.push({ raw: m[0], alt: m[1], url: m[2] });
  }

  return {
    headingPrefix,
    headingText,
    bodyText: remaining,
    images,
  };
}

function ShapeMiniPreview({ kind }: { kind: SlideShapeKind }) {
  const stroke = 'currentColor';
  switch (kind) {
    case 'rect':
      return (
        <svg viewBox="0 0 28 20" className="w-7 h-5">
          <rect x="3" y="3" width="22" height="14" fill="currentColor" fillOpacity="0.16" stroke={stroke} strokeWidth="1.6" />
        </svg>
      );
    case 'rounded-rect':
      return (
        <svg viewBox="0 0 28 20" className="w-7 h-5">
          <rect x="3" y="3" width="22" height="14" rx="4" fill="currentColor" fillOpacity="0.16" stroke={stroke} strokeWidth="1.6" />
        </svg>
      );
    case 'pill':
      return (
        <svg viewBox="0 0 28 20" className="w-7 h-5">
          <rect x="3" y="4" width="22" height="12" rx="6" fill="currentColor" fillOpacity="0.16" stroke={stroke} strokeWidth="1.6" />
        </svg>
      );
    case 'circle':
      return (
        <svg viewBox="0 0 28 20" className="w-7 h-5">
          <circle cx="14" cy="10" r="7" fill="currentColor" fillOpacity="0.16" stroke={stroke} strokeWidth="1.6" />
        </svg>
      );
    case 'triangle':
      return (
        <svg viewBox="0 0 28 20" className="w-7 h-5">
          <polygon points="14,3 24,17 4,17" fill="currentColor" fillOpacity="0.16" stroke={stroke} strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      );
    case 'diamond':
      return (
        <svg viewBox="0 0 28 20" className="w-7 h-5">
          <polygon points="14,2 25,10 14,18 3,10" fill="currentColor" fillOpacity="0.16" stroke={stroke} strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      );
    case 'hexagon':
      return (
        <svg viewBox="0 0 28 20" className="w-7 h-5">
          <polygon points="8,3 20,3 25,10 20,17 8,17 3,10" fill="currentColor" fillOpacity="0.16" stroke={stroke} strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      );
    case 'star':
      return (
        <svg viewBox="0 0 28 20" className="w-7 h-5">
          <polygon points="14,2 16.5,7.5 22.5,8 18,12 19.5,18 14,14.8 8.5,18 10,12 5.5,8 11.5,7.5" fill="currentColor" fillOpacity="0.16" stroke={stroke} strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      );
    case 'callout':
      return (
        <svg viewBox="0 0 28 20" className="w-7 h-5">
          <path d="M5 3 H23 Q25 3 25 5 V13 Q25 15 23 15 H12 L7 18.5 L8.5 15 H5 Q3 15 3 13 V5 Q3 3 5 3 Z" fill="currentColor" fillOpacity="0.16" stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      );
    case 'line':
      return (
        <svg viewBox="0 0 28 20" className="w-7 h-5">
          <line x1="3" y1="10" x2="25" y2="10" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'dashed-line':
      return (
        <svg viewBox="0 0 28 20" className="w-7 h-5">
          <line x1="3" y1="10" x2="25" y2="10" stroke={stroke} strokeWidth="2" strokeDasharray="4 3" strokeLinecap="round" />
        </svg>
      );
    case 'arrow-right':
      return (
        <svg viewBox="0 0 28 20" className="w-7 h-5">
          <line x1="3" y1="10" x2="22" y2="10" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          <polyline points="18,6 24,10 18,14" fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'arrow-both':
      return (
        <svg viewBox="0 0 28 20" className="w-7 h-5">
          <line x1="6" y1="10" x2="22" y2="10" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          <polyline points="10,6 4,10 10,14" fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <polyline points="18,6 24,10 18,14" fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}

export function PresentationsEditor({
  doc,
  lang,
  onChangePresentation,
  onSlideChange,
  onOpenPrintPreview,
}: PresentationsEditorProps) {
  const isId = lang === 'id';
  const t = DESK_COPY[lang].editors.presentations;
  const prefersReducedMotion = Boolean(useReducedMotion());

  const data: PresentationData = useMemo(
    () =>
      doc.presentationData ?? {
        markdown: '# New Slide Deck\n\nStart writing...',
        theme: 'editorial',
      },
    [doc.presentationData]
  );

  const slides = useMemo(() => splitSlides(data.markdown), [data.markdown]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [slideDirection, setSlideDirection] = useState<1 | -1>(1);
  const [presenting, setPresenting] = useState(false);
  const [presentWithPresenterView, setPresentWithPresenterView] = useState(false);
  const [slideStageMode, setSlideStageMode] = useState<'canvas' | 'preview'>('canvas');
  const [mobileSlideMode, setMobileSlideMode] = useState<MobileSlideDisplayMode>(() =>
    getSavedMobileSlideMode()
  );
  const [isMobilePortrait, setIsMobilePortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 && window.innerHeight >= window.innerWidth : false
  );
  const [leftPanelTab, setLeftPanelTab] = useState<'slides' | 'elements'>('slides');
  const [inspectorOpen, setInspectorOpen] = useState(
    () => typeof window !== 'undefined' && window.innerWidth >= 1200
  );
  const [inspectorTab, setInspectorTab] = useState<InspectorTabId>('properties');
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [editingElementId, setEditingElementId] = useState<string | null>(null);
  const [snapGrid, setSnapGrid] = useState(false);
  const [showAnimBadges, setShowAnimBadges] = useState(true);
  const [activeGuides, setActiveGuides] = useState<AlignmentGuide[]>([]);
  const [transitionPreviewNonce, setTransitionPreviewNonce] = useState(0);
  const [animPreviewStep, setAnimPreviewStep] = useState<number | null>(null);
  const [sourceDrawerOpen, setSourceDrawerOpen] = useState(false);

  const [historyPast, setHistoryPast] = useState<PresentationData[]>([]);
  const [historyFuture, setHistoryFuture] = useState<PresentationData[]>([]);

  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [citationModalOpen, setCitationModalOpen] = useState(false);
  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [assetTargetMode, setAssetTargetMode] = useState<'canvas' | 'background'>('canvas');
  const [citationStyle, setCitationStyle] = useState<CitationStyle>('apa7');
  const [citationItems, setCitationItems] = useState<CitationItem[]>(
    DEFAULT_DOC_RICH_SETTINGS.citations.items
  );
  const [mediaTarget, setMediaTarget] = useState<NextGenImageTarget>('webp');
  const [mediaStatus, setMediaStatus] = useState<string | null>(null);
  const [customFonts, setCustomFonts] = useState<UserCustomFont[]>(() => loadUserCustomFonts());
  const [tableGridOpen, setTableGridOpen] = useState(false);
  const [spellCheckEnabled, setSpellCheckEnabled] = useState(true);
  const [spellCheckLang, setSpellCheckLang] = useState<SpellCheckLangCode>(lang === 'id' ? 'id' : 'en');
  const [spellModalOpen, setSpellModalOpen] = useState(false);

  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dataRef = useRef<PresentationData>(data);
  dataRef.current = data;
  const animTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const sync = () => setCustomFonts(loadUserCustomFonts());
    window.addEventListener('vz:custom-fonts-updated', sync);
    return () => window.removeEventListener('vz:custom-fonts-updated', sync);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncOrientation = () => {
      setIsMobilePortrait(window.innerWidth < 768 && window.innerHeight >= window.innerWidth);
    };
    syncOrientation();
    window.addEventListener('resize', syncOrientation);
    window.addEventListener('orientationchange', syncOrientation);
    return () => {
      window.removeEventListener('resize', syncOrientation);
      window.removeEventListener('orientationchange', syncOrientation);
    };
  }, []);

  const handleMobileSlideModeChange = useCallback((next: MobileSlideDisplayMode) => {
    setMobileSlideMode(next);
    saveMobileSlideMode(next);
  }, []);

  useEffect(() => {
    return () => {
      if (animTimerRef.current) window.clearInterval(animTimerRef.current);
    };
  }, []);

  const showSlideNumbers = data.showSlideNumbers ?? true;
  const safeIndex = Math.max(0, Math.min(activeIndex, slides.length - 1));
  const currentSlide = slides[safeIndex] || slides[0];
  const currentMeta: SlideMeta = useMemo(
    () => data.slideMeta?.[safeIndex] || {},
    [data.slideMeta, safeIndex]
  );
  const slideElements = useMemo(
    () => [...(currentMeta.elements || [])].sort((a, b) => a.zIndex - b.zIndex),
    [currentMeta.elements]
  );
  const selectedElement = useMemo(
    () => slideElements.find((el) => el.id === selectedElementId) || null,
    [slideElements, selectedElementId]
  );
  const animTimeline = useMemo(
    () => computeSlideAnimationSteps(slideElements),
    [slideElements]
  );

  const parsedSlide = useMemo(
    () => parseSlideHeadingAndBody(currentSlide.markdown),
    [currentSlide.markdown]
  );

  const themeSpec = resolvePresentationTheme(data.theme);
  const bgInfo = resolveSlideBackgroundStyle(currentMeta.background, themeSpec, data.bgColor);
  const effectiveInverted = bgInfo.hasCustomBackground ? bgInfo.isDarkSurface : themeSpec.inverted;
  const activeTransitionCfg = resolveSlideTransition(data, safeIndex);
  const stageTransitionMotion = getSlideTransitionMotionProps(
    activeTransitionCfg.type,
    slideDirection,
    activeTransitionCfg.durationMs,
    prefersReducedMotion
  );

  const hasEmbeddedMedia = detectEmbeddedMediaInDoc(doc);
  const isMdLocked = hasEmbeddedMedia || slides.length > 1 || slideElements.length > 0;

  const slideSpellIssues = useMemo(
    () => (spellCheckEnabled ? checkMultilingualSpelling(currentSlide.markdown, spellCheckLang) : []),
    [spellCheckEnabled, currentSlide.markdown, spellCheckLang]
  );

  useEffect(() => {
    onSlideChange(safeIndex);
  }, [safeIndex, onSlideChange]);

  // Clear selection/editing when switching slides
  useEffect(() => {
    setSelectedElementId(null);
    setEditingElementId(null);
    setAnimPreviewStep(null);
    if (animTimerRef.current) {
      window.clearInterval(animTimerRef.current);
      animTimerRef.current = null;
    }
  }, [safeIndex, doc.id]);

  // History-aware commit helper
  const commitPresentation = useCallback(
    (next: PresentationData, recordHistory = true) => {
      if (recordHistory) {
        setHistoryPast((prev) => [...prev.slice(-39), dataRef.current]);
        setHistoryFuture([]);
      }
      onChangePresentation(next);
    },
    [onChangePresentation]
  );

  const handleUndo = useCallback(() => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryPast((prev) => prev.slice(0, -1));
    setHistoryFuture((prev) => [dataRef.current, ...prev.slice(0, 39)]);
    onChangePresentation(previous);
  }, [historyPast, onChangePresentation]);

  const handleRedo = useCallback(() => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    setHistoryFuture((prev) => prev.slice(1));
    setHistoryPast((prev) => [...prev.slice(-39), dataRef.current]);
    onChangePresentation(next);
  }, [historyFuture, onChangePresentation]);

  const updateActiveSlideMeta = useCallback(
    (updater: (prev: SlideMeta) => SlideMeta, recordHistory = true) => {
      const current = dataRef.current;
      const prevMeta = current.slideMeta?.[safeIndex] || {};
      const nextMeta = updater(prevMeta);
      commitPresentation(
        {
          ...current,
          slideMeta: {
            ...(current.slideMeta || {}),
            [safeIndex]: nextMeta,
          },
        },
        recordHistory
      );
    },
    [commitPresentation, safeIndex]
  );

  const updateElement = useCallback(
    (elementId: string, patch: Partial<SlideCanvasElement>, recordHistory = true) => {
      updateActiveSlideMeta((meta) => {
        const list = meta.elements || [];
        return {
          ...meta,
          elements: list.map((el) => (el.id === elementId ? { ...el, ...patch } : el)),
        };
      }, recordHistory);
    },
    [updateActiveSlideMeta]
  );

  const addCanvasElement = useCallback(
    (
      kind: SlideCanvasElement['kind'],
      overrides: Partial<SlideCanvasElement> = {},
      openProps = true
    ) => {
      const currentList = dataRef.current.slideMeta?.[safeIndex]?.elements || [];
      const maxZ = currentList.reduce((m, el) => Math.max(m, el.zIndex), 1);
      const offsetShift = (currentList.length % 5) * 2.5;
      const base = createDefaultElement(kind, themeSpec, {
        zIndex: maxZ + 1,
        ...overrides,
      });
      const hasSlideMarkdown = !isCanvasOnlySlideMarkdown(splitSlides(dataRef.current.markdown)[safeIndex]?.markdown);
      const smartX =
        overrides.x !== undefined
          ? overrides.x
          : hasSlideMarkdown && kind === 'text'
          ? 8
          : hasSlideMarkdown && kind === 'shape'
          ? 10
          : base.x;
      const smartY =
        overrides.y !== undefined
          ? overrides.y
          : hasSlideMarkdown && kind === 'text'
          ? 66
          : hasSlideMarkdown && kind === 'shape'
          ? 44
          : base.y;
      const created: SlideCanvasElement = {
        ...base,
        x: overrides.x !== undefined ? overrides.x : Math.min(72, smartX + offsetShift),
        y: overrides.y !== undefined ? overrides.y : Math.min(76, smartY + offsetShift),
      };
      updateActiveSlideMeta((meta) => ({
        ...meta,
        elements: [...(meta.elements || []), created],
      }));
      setSelectedElementId(created.id);
      if (openProps) {
        setInspectorOpen(true);
        setInspectorTab('properties');
      }
      return created.id;
    },
    [safeIndex, themeSpec, updateActiveSlideMeta]
  );

  const duplicateElement = useCallback(
    (elementId: string) => {
      const target = slideElements.find((el) => el.id === elementId);
      if (!target) return;
      const maxZ = slideElements.reduce((m, el) => Math.max(m, el.zIndex), 1);
      const clone: SlideCanvasElement = {
        ...target,
        id: generateElementId(target.kind.slice(0, 3)),
        x: Math.min(82, target.x + 3),
        y: Math.min(80, target.y + 3),
        zIndex: maxZ + 1,
        locked: false,
        chartData: target.chartData ? target.chartData.map((d) => ({ ...d })) : undefined,
        animation: target.animation ? { ...target.animation } : undefined,
      };
      updateActiveSlideMeta((meta) => ({
        ...meta,
        elements: [...(meta.elements || []), clone],
      }));
      setSelectedElementId(clone.id);
    },
    [slideElements, updateActiveSlideMeta]
  );

  const deleteElement = useCallback(
    (elementId: string) => {
      updateActiveSlideMeta((meta) => ({
        ...meta,
        elements: (meta.elements || []).filter((el) => el.id !== elementId),
      }));
      if (selectedElementId === elementId) setSelectedElementId(null);
      if (editingElementId === elementId) setEditingElementId(null);
    },
    [editingElementId, selectedElementId, updateActiveSlideMeta]
  );

  const handleAlignSelected = useCallback(
    (mode: SlideAlignMode) => {
      if (!selectedElementId) return;
      updateActiveSlideMeta((meta) => ({
        ...meta,
        elements: alignElementsOnSlide(meta.elements || [], [selectedElementId], mode),
      }));
    },
    [selectedElementId, updateActiveSlideMeta]
  );

  const handleReorderLayer = useCallback(
    (elementId: string, action: 'front' | 'back' | 'forward' | 'backward') => {
      updateActiveSlideMeta((meta) => ({
        ...meta,
        elements: reorderElementLayer(meta.elements || [], elementId, action),
      }));
    },
    [updateActiveSlideMeta]
  );

  const handlePreviewTransition = useCallback(() => {
    setTransitionPreviewNonce((n) => n + 1);
  }, []);

  const handlePreviewAnimations = useCallback(() => {
    if (animTimerRef.current) {
      window.clearInterval(animTimerRef.current);
      animTimerRef.current = null;
    }
    const steps = animTimeline.totalClickSteps;
    if (steps === 0) {
      setMediaStatus(
        isId
          ? 'Belum ada objek dengan animasi di slide ini. Pilih objek lalu tambahkan animasi di panel Animasi.'
          : 'No animated objects on this slide yet. Select an object and assign an animation.'
      );
      return;
    }
    setSelectedElementId(null);
    setEditingElementId(null);
    setAnimPreviewStep(0);
    let step = 0;
    animTimerRef.current = window.setInterval(() => {
      step += 1;
      if (step <= steps) {
        setAnimPreviewStep(step);
      } else {
        if (animTimerRef.current) {
          window.clearInterval(animTimerRef.current);
          animTimerRef.current = null;
        }
        window.setTimeout(() => setAnimPreviewStep(null), 900);
      }
    }, 850);
  }, [animTimeline.totalClickSteps, isId]);

  // Global editor shortcuts (F5, Undo/Redo, Delete/Duplicate/Arrow nudge selected element)
  useEffect(() => {
    if (presenting) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if (e.key === 'F5') {
        e.preventDefault();
        setPresentWithPresenterView(false);
        setPresenting(true);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (isInputFocused) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        if (isInputFocused) return;
        e.preventDefault();
        handleRedo();
        return;
      }

      if (!selectedElement || isInputFocused || editingElementId) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteElement(selectedElement.id);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateElement(selectedElement.id);
      } else if (
        !selectedElement.locked &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
      ) {
        e.preventDefault();
        const delta = e.shiftKey ? 2.5 : 0.8;
        const dx = e.key === 'ArrowLeft' ? -delta : e.key === 'ArrowRight' ? delta : 0;
        const dy = e.key === 'ArrowUp' ? -delta : e.key === 'ArrowDown' ? delta : 0;
        const nextBox = clampElementBox({
          x: selectedElement.x + dx,
          y: selectedElement.y + dy,
          w: selectedElement.w,
          h: selectedElement.h,
        });
        updateElement(selectedElement.id, { x: nextBox.x, y: nextBox.y });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    deleteElement,
    duplicateElement,
    editingElementId,
    handleRedo,
    handleUndo,
    presenting,
    selectedElement,
    updateElement,
  ]);

  // Pointer Drag / Resize / Rotate handlers on 16:9 Stage
  const startElementDrag = (e: React.PointerEvent, el: SlideCanvasElement) => {
    if (e.button !== 0 || editingElementId === el.id) return;
    e.stopPropagation();
    setSelectedElementId(el.id);
    if (el.locked) return;

    const stageRect = stageRef.current?.getBoundingClientRect();
    if (!stageRect || stageRect.width === 0 || stageRect.height === 0) return;

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const originX = el.x;
    const originY = el.y;
    const siblingBoxes = slideElements
      .filter((other) => other.id !== el.id)
      .map((other) => ({ x: other.x, y: other.y, w: other.w, h: other.h }));

    let moved = false;
    const preSnapshot = dataRef.current;

    const onMove = (ev: PointerEvent) => {
      const dxPct = ((ev.clientX - startClientX) / stageRect.width) * 100;
      const dyPct = ((ev.clientY - startClientY) / stageRect.height) * 100;
      if (!moved && Math.abs(dxPct) < 0.25 && Math.abs(dyPct) < 0.25) return;
      moved = true;

      const snapped = snapPositionWithGuides(
        { x: originX + dxPct, y: originY + dyPct, w: el.w, h: el.h },
        siblingBoxes,
        { snapGrid }
      );
      const clamped = clampElementBox({ x: snapped.x, y: snapped.y, w: el.w, h: el.h });
      setActiveGuides(snapped.guides);
      updateElement(el.id, { x: clamped.x, y: clamped.y }, false);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setActiveGuides([]);
      if (moved) {
        setHistoryPast((prev) => [...prev.slice(-39), preSnapshot]);
        setHistoryFuture([]);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startElementResize = (
    e: React.PointerEvent,
    el: SlideCanvasElement,
    handle: ResizeHandle
  ) => {
    if (el.locked) return;
    e.stopPropagation();
    e.preventDefault();
    const stageRect = stageRef.current?.getBoundingClientRect();
    if (!stageRect || stageRect.width === 0 || stageRect.height === 0) return;

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const orig = { x: el.x, y: el.y, w: el.w, h: el.h };
    const preSnapshot = dataRef.current;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const dxPct = ((ev.clientX - startClientX) / stageRect.width) * 100;
      const dyPct = ((ev.clientY - startClientY) / stageRect.height) * 100;
      moved = true;

      let { x, y, w, h } = orig;
      if (handle.includes('e')) w = orig.w + dxPct;
      if (handle.includes('s')) h = orig.h + dyPct;
      if (handle.includes('w')) {
        const nextW = Math.max(4, orig.w - dxPct);
        x = orig.x + (orig.w - nextW);
        w = nextW;
      }
      if (handle.includes('n')) {
        const nextH = Math.max(4, orig.h - dyPct);
        y = orig.y + (orig.h - nextH);
        h = nextH;
      }
      const clamped = clampElementBox({ x, y, w, h });
      updateElement(el.id, clamped, false);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (moved) {
        setHistoryPast((prev) => [...prev.slice(-39), preSnapshot]);
        setHistoryFuture([]);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startElementRotate = (e: React.PointerEvent, el: SlideCanvasElement) => {
    if (el.locked) return;
    e.stopPropagation();
    e.preventDefault();
    const stageRect = stageRef.current?.getBoundingClientRect();
    if (!stageRect) return;

    const centerX = stageRect.left + ((el.x + el.w / 2) / 100) * stageRect.width;
    const centerY = stageRect.top + ((el.y + el.h / 2) / 100) * stageRect.height;
    const preSnapshot = dataRef.current;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      moved = true;
      const angleRad = Math.atan2(ev.clientY - centerY, ev.clientX - centerX);
      let deg = Math.round((angleRad * 180) / Math.PI + 90);
      if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
      while (deg > 180) deg -= 360;
      while (deg < -180) deg += 360;
      updateElement(el.id, { rotation: deg }, false);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (moved) {
        setHistoryPast((prev) => [...prev.slice(-39), preSnapshot]);
        setHistoryFuture([]);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Markdown & Slide CRUD Operations (synchronized with slideMeta + speakerNotes)
  const updateCurrentSlideMarkdown = (nextSlideMd: string) => {
    const nextSlides = slides.map((s, idx) => (idx === safeIndex ? nextSlideMd : s.markdown));
    commitPresentation(
      {
        ...data,
        markdown: nextSlides.join('\n\n---\n\n'),
      },
      false
    );
  };

  const handleReplaceSlideSpellWord = (wrongWord: string, suggestion: string) => {
    updateCurrentSlideMarkdown(
      replaceWordPreservingMarkup(currentSlide.markdown, wrongWord, suggestion)
    );
  };

  const handleSlideCaseTransform = (mode: TextCaseMode) => {
    updateCurrentSlideMarkdown(transformTextCase(currentSlide.markdown, mode));
  };

  const handleInsertSlideTable = (rows: number, cols: number) => {
    const header = `| ${Array.from({ length: cols }, (_, i) => `Kolom ${i + 1}`).join(' | ')} |`;
    const sep = `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`;
    const bodyRows = Array.from({ length: Math.max(1, rows - 1) }, (_, r) =>
      `| ${Array.from({ length: cols }, (__, c) => `Data ${r + 1}.${c + 1}`).join(' | ')} |`
    );
    const mdTable = `\n\n${[header, sep, ...bodyRows].join('\n')}\n`;
    updateCurrentSlideMarkdown(`${currentSlide.markdown.trim()}${mdTable}`);
  };

  const updateSlideHeadingOnCanvas = (nextHeading: string) => {
    const prefix = parsedSlide.headingPrefix || '## ';
    const rebuilt = nextHeading.trim()
      ? `${prefix}${nextHeading}${parsedSlide.bodyText ? `\n\n${parsedSlide.bodyText}` : ''}`
      : parsedSlide.bodyText;
    updateCurrentSlideMarkdown(rebuilt);
  };

  const updateSlideBodyOnCanvas = (nextBody: string) => {
    const prefix = parsedSlide.headingPrefix || '## ';
    const rebuilt = parsedSlide.headingText
      ? `${prefix}${parsedSlide.headingText}\n\n${nextBody}`
      : nextBody;
    updateCurrentSlideMarkdown(rebuilt);
  };

  const addSlide = (layoutPreset?: SlideLayoutPreset) => {
    const defaultMd = isId
      ? `## Slide ${slides.length + 1}\n\n- Poin utama pertama\n- Poin utama kedua`
      : `## Slide ${slides.length + 1}\n\n- First key takeaway\n- Second key takeaway`;
    let next = insertSlideAt(data, safeIndex + 1, defaultMd);
    if (layoutPreset) {
      next = applyLayoutPresetToSlide(next, safeIndex + 1, layoutPreset, lang);
    }
    commitPresentation(next);
    setSlideDirection(1);
    setActiveIndex(safeIndex + 1);
  };

  const duplicateSlideByIdx = (idx: number) => {
    const next = duplicateSlideAt(data, idx);
    commitPresentation(next);
    setSlideDirection(1);
    setActiveIndex(idx + 1);
  };

  const deleteSlideByIdx = (idx: number) => {
    if (slides.length <= 1) return;
    const next = deleteSlideAt(data, idx);
    commitPresentation(next);
    setActiveIndex(Math.max(0, Math.min(idx, slides.length - 2)));
  };

  const reorderSlide = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= slides.length) return;
    const next = moveSlideTo(data, fromIdx, toIdx);
    commitPresentation(next);
    setActiveIndex(toIdx);
  };

  const handleApplyLayout = (layout: SlideLayoutPreset) => {
    const next = applyLayoutPresetToSlide(data, safeIndex, layout, lang);
    commitPresentation(next);
    setSelectedElementId(null);
  };

  const handleChangeTransition = (transition: SlideTransitionType, durationMs: number) => {
    updateActiveSlideMeta((meta) => ({
      ...meta,
      transition,
      transitionDurationMs: durationMs,
    }));
  };

  const handleApplyTransitionAll = (transition: SlideTransitionType, durationMs: number) => {
    const next = applyTransitionToAllSlides(data, transition, durationMs);
    commitPresentation(next);
    setMediaStatus(
      isId
        ? `Transisi "${transition}" (${durationMs}ms) diterapkan ke seluruh ${slides.length} slide.`
        : `Transition "${transition}" (${durationMs}ms) applied to all ${slides.length} slides.`
    );
  };

  const handleChangeBackground = (background: SlideBackgroundConfig) => {
    updateActiveSlideMeta((meta) => ({
      ...meta,
      background,
    }));
  };

  const currentSpeakerNote = data.speakerNotes?.[safeIndex] ?? '';
  const updateSpeakerNote = (note: string) => {
    onChangePresentation({
      ...data,
      speakerNotes: {
        ...(data.speakerNotes || {}),
        [safeIndex]: note,
      },
    });
  };

  const handleApplyTemplate = (tpl: BuiltInTemplate) => {
    if (tpl.payload.presentationData) {
      commitPresentation(tpl.payload.presentationData);
      setActiveIndex(0);
      setSlideStageMode('canvas');
    }
  };

  const handleUploadSlideImage = async (file: File) => {
    setMediaStatus(null);
    const res = await compressUploadedImageFile(file, mediaTarget);
    if (!res.ok) {
      setMediaStatus(res.error[lang]);
      return;
    }
    addCanvasElement('image', {
      imageUrl: res.dataUrl,
      imageAlt: file.name.replace(/\.[^.]+$/, ''),
      imageFrame: 'rounded',
    });
    setMediaStatus(
      `${res.formatLabel}: ${formatStorageBytes(res.originalBytes)} → ${formatStorageBytes(
        res.compressedBytes
      )} (-${res.savedPercent}% R2)`
    );
  };

  const handleInsertAssetFromGallery = (asset: WorkspaceAssetItem) => {
    const url = getWorkspaceAssetUrl(asset);
    if (assetTargetMode === 'background') {
      handleChangeBackground({
        mode: 'image',
        imageUrl: url,
        overlayOpacity: currentMeta.background?.overlayOpacity ?? 0.35,
      });
      setMediaStatus(
        isId
          ? `Latar slide diperbarui dari Galeri Aset: ${asset.virtualPath}`
          : `Slide background updated from Asset Gallery: ${asset.virtualPath}`
      );
    } else {
      addCanvasElement('image', {
        imageUrl: url,
        imageAlt: asset.fileName,
        imageFrame: 'rounded',
      });
      setMediaStatus(
        isId
          ? `Gambar kanvas disisipkan dari Galeri Aset: ${asset.virtualPath}`
          : `Canvas image inserted from Asset Gallery: ${asset.virtualPath}`
      );
    }
    setAssetModalOpen(false);
    setAssetTargetMode('canvas');
  };

  const handleExportHtml = () => {
    const html = markdownToWordHtml(doc.title, data.markdown.replace(/\n---\n/g, '\n\n---\n\n'));
    downloadTextFile(slugifyFilename(doc.title, 'html'), html, 'text/html;charset=utf-8');
  };

  const handleExportOdp = () => {
    const odp = presentationToOdpXml(
      doc.title,
      slides.map((s) => ({ title: s.title, markdown: s.markdown }))
    );
    downloadTextFile(
      slugifyFilename(doc.title, 'odp'),
      odp,
      'application/vnd.oasis.opendocument.presentation;charset=utf-8'
    );
  };

  const applyQuickAnimToSelected = (phase: SlideAnimPhase, effect: SlideAnimEffect) => {
    if (!selectedElement) return;
    if (phase === 'none' || effect === 'none') {
      updateElement(selectedElement.id, { animation: undefined });
      return;
    }
    const maxOrder = slideElements.reduce((m, el) => Math.max(m, el.animation?.order ?? 0), 0);
    updateElement(selectedElement.id, {
      animation: {
        phase,
        effect,
        trigger: selectedElement.animation?.trigger || 'on-click',
        order: selectedElement.animation?.order || maxOrder + 1,
        durationMs: selectedElement.animation?.durationMs || 500,
        delayMs: selectedElement.animation?.delayMs || 0,
      },
    });
  };

  if (presenting) {
    return (
      <PresentationProStage
        title={doc.title}
        data={data}
        lang={lang}
        initialSlideIndex={safeIndex}
        initialPresenterView={presentWithPresenterView}
        showSlideNumbers={showSlideNumbers}
        onSlideIndexChange={setActiveIndex}
        onExit={() => {
          setPresenting(false);
          setPresentWithPresenterView(false);
        }}
      />
    );
  }

  const shouldRenderMarkdownInStage =
    !isCanvasOnlySlideMarkdown(currentSlide.markdown) ||
    (slideElements.length === 0 && !currentMeta.layout);

  return (
    <div className="flex flex-col h-[calc(100dvh-3rem)] sm:h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden">
      {/* Hidden Slide Image Upload Input */}
      <input
        ref={mediaInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif,image/jxl,image/gif"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleUploadSlideImage(file);
          e.target.value = '';
        }}
      />

      {/* Shared VZ Desk Grouped Tabbed Ribbon (Unmodified EditorRibbon component, enriched tabs) */}
      <EditorRibbon
        lang={lang}
        testIdPrefix="presentations-ribbon"
        defaultTabId="home"
        rightSlot={
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              data-testid="presentations-toggle-inspector"
              onClick={() => setInspectorOpen((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                inspectorOpen
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <PanelRight className="w-3 h-3" />
              <span className="hidden sm:inline">{isId ? 'Inspektor' : 'Inspector'}</span>
            </button>
            <button
              type="button"
              data-testid="presentations-start-present"
              onClick={() => {
                setPresentWithPresenterView(false);
                setPresenting(true);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900 dark:bg-blue-600 text-white text-[11px] font-medium hover:bg-slate-800 dark:hover:bg-blue-500 cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>{t.presentMode}</span>
            </button>
          </div>
        }
        tabs={[
          {
            id: 'home',
            labelId: 'Beranda',
            labelEn: 'Home',
            content: (
              <>
                <button
                  type="button"
                  data-testid="ribbon-add-slide-btn"
                  onClick={() => addSlide()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.addSlide.replace(/^\+\s*/, '')}</span>
                </button>

                <select
                  aria-label={isId ? 'Terapkan layout slide' : 'Apply slide layout'}
                  defaultValue=""
                  onChange={(e) => {
                    const val = e.target.value as SlideLayoutPreset;
                    if (val) handleApplyLayout(val);
                    e.target.value = '';
                  }}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs max-w-[138px]"
                >
                  <option value="" disabled>
                    {isId ? 'Layout Slide...' : 'Slide Layout...'}
                  </option>
                  {SLIDE_LAYOUT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {isId ? opt.labelId : opt.labelEn}
                    </option>
                  ))}
                </select>

                <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#232732] overflow-hidden">
                  <button
                    type="button"
                    aria-label="Undo"
                    disabled={historyPast.length === 0}
                    onClick={handleUndo}
                    title="Undo (Ctrl+Z)"
                    className="p-1.5 bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] disabled:opacity-35 cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Redo"
                    disabled={historyFuture.length === 0}
                    onClick={handleRedo}
                    title="Redo (Ctrl+Y)"
                    className="p-1.5 bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] disabled:opacity-35 border-l border-slate-200 dark:border-[#232732] cursor-pointer"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => duplicateSlideByIdx(safeIndex)}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{isId ? 'Duplikat' : 'Duplicate'}</span>
                </button>

                <button
                  type="button"
                  disabled={slides.length <= 1}
                  onClick={() => deleteSlideByIdx(safeIndex)}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 disabled:opacity-35 hover:bg-rose-50 dark:hover:bg-rose-500/10 text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isId ? 'Hapus Slide' : 'Delete'}</span>
                </button>

                <select
                  aria-label="Font slide"
                  value={data.fontFamily || 'sans'}
                  onChange={(e) => commitPresentation({ ...data, fontFamily: e.target.value })}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs max-w-[126px]"
                >
                  {BUILTIN_DESK_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                  {customFonts.map((f) => (
                    <option key={f.id} value={f.familyName}>
                      {f.familyName}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Slide text capitalization"
                  defaultValue=""
                  onChange={(e) => {
                    const mode = e.target.value as TextCaseMode;
                    if (mode) handleSlideCaseTransform(mode);
                    e.target.value = '';
                  }}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs font-semibold"
                >
                  <option value="" disabled>
                    Aa
                  </option>
                  <option value="uppercase">UPPERCASE</option>
                  <option value="lowercase">lowercase</option>
                  <option value="titlecase">Title Case</option>
                  <option value="sentencecase">Sentence case</option>
                </select>

                <button
                  type="button"
                  onClick={() => setSpellModalOpen(true)}
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <SpellCheck className="w-3.5 h-3.5" />
                  <span>Hunspell ({slideSpellIssues.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTemplatesModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-500/20 cursor-pointer whitespace-nowrap"
                >
                  <LayoutTemplate className="w-3.5 h-3.5" />
                  <span>{isId ? 'Galeri Template' : 'Templates'}</span>
                </button>
              </>
            ),
          },
          {
            id: 'insert',
            labelId: 'Sisipkan & Elemen',
            labelEn: 'Insert & Elements',
            content: (
              <>
                <button
                  type="button"
                  data-testid="ribbon-insert-textbox"
                  onClick={() => addCanvasElement('text')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <Type className="w-3.5 h-3.5" />
                  <span>{isId ? '+ Teks' : '+ Text'}</span>
                </button>

                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C]">
                  {(
                    [
                      { kind: 'rounded-rect', icon: Square, label: isId ? 'Kotak' : 'Box' },
                      { kind: 'circle', icon: Circle, label: isId ? 'Lingkaran' : 'Circle' },
                      { kind: 'arrow-right', icon: ArrowRight, label: isId ? 'Panah' : 'Arrow' },
                      { kind: 'line', icon: Minus, label: isId ? 'Garis' : 'Line' },
                      { kind: 'star', icon: Star, label: isId ? 'Bintang' : 'Star' },
                      { kind: 'callout', icon: MessageSquare, label: 'Callout' },
                    ] as Array<{ kind: SlideShapeKind; icon: typeof Square; label: string }>
                  ).map(({ kind, icon: Icon, label }) => (
                    <button
                      key={kind}
                      type="button"
                      title={label}
                      aria-label={`${isId ? 'Sisipkan' : 'Insert'} ${label}`}
                      onClick={() => addCanvasElement('shape', { shapeKind: kind })}
                      className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setLeftPanelTab('elements');
                    addCanvasElement('icon', { iconName: 'rocket' });
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                  <span>{isId ? '+ Ikon' : '+ Icon'}</span>
                </button>

                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C]">
                  {(
                    [
                      { type: 'bar', icon: BarChart3, label: isId ? 'Grafik Batang' : 'Bar Chart' },
                      { type: 'line', icon: LineChart, label: isId ? 'Grafik Garis' : 'Line Chart' },
                      { type: 'pie', icon: PieChart, label: isId ? 'Grafik Pai' : 'Pie Chart' },
                    ] as Array<{ type: SlideChartType; icon: typeof BarChart3; label: string }>
                  ).map(({ type, icon: Icon, label }) => (
                    <button
                      key={type}
                      type="button"
                      title={label}
                      aria-label={label}
                      onClick={() => addCanvasElement('chart', { chartType: type })}
                      className="px-2 py-1 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 text-xs cursor-pointer whitespace-nowrap"
                    >
                      <Icon className="w-3.5 h-3.5 text-blue-600" />
                      <span className="hidden xl:inline">{type === 'bar' ? (isId ? 'Batang' : 'Bar') : type === 'line' ? (isId ? 'Garis' : 'Line') : isId ? 'Pai' : 'Pie'}</span>
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setTableGridOpen((v) => !v)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Table2 className="w-3.5 h-3.5 text-blue-600" />
                    <span>{isId ? 'Tabel' : 'Table'}</span>
                  </button>
                  <TableGridPickerPopover
                    open={tableGridOpen}
                    lang={lang}
                    onClose={() => setTableGridOpen(false)}
                    onSelectGrid={(r, c) => handleInsertSlideTable(r, c)}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setCitationModalOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <BookMarked className="w-3.5 h-3.5" />
                  <span>{isId ? 'Sitasi' : 'Citations'}</span>
                </button>

                <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden">
                  <select
                    aria-label="Target kompresi gambar slide"
                    value={mediaTarget}
                    onChange={(e) => setMediaTarget(e.target.value as NextGenImageTarget)}
                    className="px-1.5 py-1.5 bg-[#FAFAFA] dark:bg-[#0B0D11] text-[11px] font-mono text-slate-700 dark:text-slate-200 border-r border-slate-200 dark:border-[#232732]"
                  >
                    <option value="webp">WebP</option>
                    <option value="avif">AVIF</option>
                    <option value="jxl">JXL</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => mediaInputRef.current?.click()}
                    title={`Maks ${formatStorageBytes(MAX_MEDIA_RAW_UPLOAD_BYTES)} → kompresi ≤${formatStorageBytes(
                      MAX_MEDIA_COMPRESSED_BYTES
                    )}`}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>{isId ? '+ Gambar R2' : '+ R2 Image'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  data-testid="presentations-open-asset-gallery"
                  onClick={() => {
                    setAssetTargetMode('canvas');
                    setAssetModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/80 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-500/20 cursor-pointer whitespace-nowrap"
                >
                  <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>{isId ? 'Galeri /assets' : 'Assets'}</span>
                </button>
              </>
            ),
          },
          {
            id: 'design',
            labelId: 'Desain & Tema',
            labelEn: 'Design & Theme',
            content: (
              <>
                <select
                  aria-label={isId ? 'Tema presentasi' : 'Presentation theme'}
                  value={data.theme || 'editorial'}
                  onChange={(e) =>
                    commitPresentation(
                      applyThemeToPresentation(data, e.target.value as SlideTheme)
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs font-medium"
                >
                  {PRESENTATION_THEME_LIST.map((th) => (
                    <option key={th.id} value={th.id}>
                      {isId ? th.labelId : th.labelEn}
                    </option>
                  ))}
                </select>

                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#1C202B]">
                  {PRESENTATION_THEME_LIST.map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      title={isId ? th.labelId : th.labelEn}
                      onClick={() =>
                        commitPresentation(applyThemeToPresentation(data, th.id))
                      }
                      style={{ backgroundColor: th.defaultBg }}
                      className={`w-5 h-5 rounded-md border flex items-center justify-center cursor-pointer transition-transform ${
                        data.theme === th.id
                          ? 'ring-2 ring-blue-500 scale-105 border-blue-500'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      <span
                        style={{ backgroundColor: th.defaultAccent }}
                        className="w-2 h-2 rounded-full"
                      />
                    </button>
                  ))}
                </div>

                <ColorPickerPopover
                  label={isId ? 'Latar' : 'BG'}
                  value={data.bgColor || themeSpec.defaultBg}
                  onChange={(bgColor) => commitPresentation({ ...data, bgColor })}
                  compact
                />
                <ColorPickerPopover
                  label={isId ? 'Teks' : 'Text'}
                  value={data.textColor || themeSpec.defaultText}
                  onChange={(textColor) => commitPresentation({ ...data, textColor })}
                  compact
                />
                <ColorPickerPopover
                  label={isId ? 'Aksen' : 'Accent'}
                  value={data.accentColor || themeSpec.defaultAccent}
                  onChange={(accentColor) => commitPresentation({ ...data, accentColor })}
                  compact
                />

                <div className="inline-flex items-center gap-1 pl-1 border-l border-slate-200 dark:border-[#232732]">
                  {SLIDE_GRADIENT_PRESETS.slice(0, 5).map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      title={`${isId ? 'Gradien Slide' : 'Slide Gradient'}: ${isId ? g.labelId : g.labelEn}`}
                      onClick={() => handleChangeBackground({ mode: 'gradient', gradient: g.css })}
                      style={{ backgroundImage: g.css }}
                      className="w-5 h-5 rounded-md border border-slate-300 dark:border-slate-600 cursor-pointer hover:scale-105 transition-transform"
                    />
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    commitPresentation({ ...data, showSlideNumbers: !showSlideNumbers })
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
                    showSlideNumbers
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Hash className="w-3.5 h-3.5" />
                  <span>{showSlideNumbers ? (isId ? 'Nomor Slide' : 'Slide #') : isId ? 'Tanpa Nomor' : 'No #'}</span>
                </button>
              </>
            ),
          },
          {
            id: 'transitions',
            labelId: 'Transisi',
            labelEn: 'Transitions',
            content: (
              <>
                <select
                  aria-label={isId ? 'Efek transisi slide' : 'Slide transition effect'}
                  data-testid="ribbon-transition-select"
                  value={activeTransitionCfg.type}
                  onChange={(e) =>
                    handleChangeTransition(
                      e.target.value as SlideTransitionType,
                      activeTransitionCfg.durationMs
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs font-medium"
                >
                  {SLIDE_TRANSITION_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {isId ? opt.labelId : opt.labelEn}
                    </option>
                  ))}
                </select>

                <select
                  aria-label={isId ? 'Durasi transisi' : 'Transition duration'}
                  value={activeTransitionCfg.durationMs}
                  onChange={(e) =>
                    handleChangeTransition(activeTransitionCfg.type, Number(e.target.value))
                  }
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs font-mono tabular-nums"
                >
                  <option value={250}>0.25s</option>
                  <option value={450}>0.45s</option>
                  <option value={750}>0.75s</option>
                  <option value={1200}>1.20s</option>
                </select>

                <button
                  type="button"
                  data-testid="ribbon-preview-transition-btn"
                  onClick={handlePreviewTransition}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{isId ? 'Pratinjau Transisi' : 'Preview Transition'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    handleApplyTransitionAll(
                      activeTransitionCfg.type,
                      activeTransitionCfg.durationMs
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Wand2 className="w-3.5 h-3.5 text-blue-600" />
                  <span>{isId ? 'Terapkan ke Semua Slide' : 'Apply to All'}</span>
                </button>
              </>
            ),
          },
          {
            id: 'animations',
            labelId: 'Animasi',
            labelEn: 'Animations',
            content: (
              <>
                <button
                  type="button"
                  data-testid="ribbon-preview-animations-btn"
                  onClick={handlePreviewAnimations}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{isId ? 'Putar Animasi Slide' : 'Play Slide Animations'}</span>
                </button>

                {selectedElement ? (
                  <>
                    <select
                      aria-label={isId ? 'Fase animasi objek' : 'Object animation phase'}
                      value={selectedElement.animation?.phase || 'none'}
                      onChange={(e) => {
                        const ph = e.target.value as SlideAnimPhase;
                        applyQuickAnimToSelected(
                          ph,
                          ph === 'none' ? 'none' : ph === 'emphasis' ? 'pulse' : 'fly-up'
                        );
                      }}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs"
                    >
                      <option value="none">{isId ? 'Tanpa Animasi' : 'No Animation'}</option>
                      <option value="entrance">{isId ? 'Masuk (Entrance)' : 'Entrance'}</option>
                      <option value="emphasis">{isId ? 'Penekanan (Emphasis)' : 'Emphasis'}</option>
                      <option value="exit">{isId ? 'Keluar (Exit)' : 'Exit'}</option>
                    </select>

                    {selectedElement.animation && selectedElement.animation.phase !== 'none' && (
                      <select
                        aria-label={isId ? 'Efek animasi objek' : 'Object animation effect'}
                        value={selectedElement.animation.effect}
                        onChange={(e) =>
                          applyQuickAnimToSelected(
                            selectedElement.animation!.phase,
                            e.target.value as SlideAnimEffect
                          )
                        }
                        className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs"
                      >
                        {ELEMENT_ANIMATION_OPTIONS.filter((o) =>
                          o.phases.includes(selectedElement.animation!.phase)
                        ).map((opt) => (
                          <option key={opt.effect} value={opt.effect}>
                            {isId ? opt.labelId : opt.labelEn}
                          </option>
                        ))}
                      </select>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setInspectorOpen(true);
                        setInspectorTab('animation');
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                    >
                      {isId ? 'Panel Urutan Klik' : 'Timeline Panel'}
                    </button>
                  </>
                ) : (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {isId
                      ? 'Pilih objek di kanvas untuk memberi animasi masuk/penekanan/keluar.'
                      : 'Select a canvas object to assign entrance, emphasis, or exit animations.'}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => setShowAnimBadges((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
                    showAnimBadges
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <span>{isId ? 'Nomor Urutan' : 'Step Numbers'}</span>
                </button>
              </>
            ),
          },
          {
            id: 'arrange',
            labelId: 'Susun & Layer',
            labelEn: 'Arrange & Layers',
            content: (
              <>
                <button
                  type="button"
                  data-testid="ribbon-snap-grid-toggle"
                  onClick={() => setSnapGrid((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
                    snapGrid
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Grid className="w-3.5 h-3.5" />
                  <span>{isId ? 'Grid & Snap' : 'Snap Grid'}</span>
                </button>

                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C]">
                  {(
                    [
                      { mode: 'left', icon: AlignStartVertical, title: isId ? 'Rata Kiri' : 'Align Left' },
                      { mode: 'center', icon: AlignCenterVertical, title: isId ? 'Rata Tengah (H)' : 'Align Center' },
                      { mode: 'right', icon: AlignEndVertical, title: isId ? 'Rata Kanan' : 'Align Right' },
                      { mode: 'top', icon: AlignStartHorizontal, title: isId ? 'Rata Atas' : 'Align Top' },
                      { mode: 'middle', icon: AlignCenterHorizontal, title: isId ? 'Rata Tengah (V)' : 'Align Middle' },
                      { mode: 'bottom', icon: AlignEndHorizontal, title: isId ? 'Rata Bawah' : 'Align Bottom' },
                    ] as Array<{ mode: SlideAlignMode; icon: typeof AlignStartVertical; title: string }>
                  ).map(({ mode, icon: Icon, title }) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={!selectedElement}
                      title={title}
                      aria-label={title}
                      onClick={() => handleAlignSelected(mode)}
                      className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] disabled:opacity-35 cursor-pointer"
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>

                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    disabled={!selectedElement}
                    onClick={() => selectedElement && handleReorderLayer(selectedElement.id, 'front')}
                    className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium disabled:opacity-35 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                  >
                    {isId ? 'Ke Depan' : 'To Front'}
                  </button>
                  <button
                    type="button"
                    disabled={!selectedElement}
                    onClick={() => selectedElement && handleReorderLayer(selectedElement.id, 'back')}
                    className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium disabled:opacity-35 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                  >
                    {isId ? 'Ke Belakang' : 'To Back'}
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!selectedElement}
                  onClick={() =>
                    selectedElement &&
                    updateElement(selectedElement.id, { locked: !selectedElement.locked })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium disabled:opacity-35 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  {selectedElement?.locked ? <Lock className="w-3.5 h-3.5 text-amber-500" /> : <Unlock className="w-3.5 h-3.5" />}
                  <span>{selectedElement?.locked ? (isId ? 'Terkunci' : 'Locked') : isId ? 'Kunci' : 'Lock'}</span>
                </button>
              </>
            ),
          },
          {
            id: 'export',
            labelId: 'Presentasi & Ekspor',
            labelEn: 'Present & Export',
            content: (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setPresentWithPresenterView(false);
                    setPresenting(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-blue-500 cursor-pointer whitespace-nowrap"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>{t.presentMode} (F5)</span>
                </button>

                <button
                  type="button"
                  data-testid="ribbon-start-presenter-view"
                  onClick={() => {
                    setPresentWithPresenterView(true);
                    setPresenting(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/80 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-500/20 cursor-pointer whitespace-nowrap"
                >
                  <Presentation className="w-3.5 h-3.5" />
                  <span>{isId ? 'Mode Presenter' : 'Presenter View'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportOdp}
                  title="LibreOffice Impress (.odp)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>.odp (Impress)</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportHtml}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.exportHtml}</span>
                </button>
                {isMdLocked ? (
                  <button
                    type="button"
                    disabled
                    title={
                      isId
                        ? 'Unduhan .md tunggal dikunci untuk dek multi-slide/objek visual. Gunakan .odp (Impress), .html, atau PDF.'
                        : '.md download locked for multi-slide/visual deck. Use .odp (Impress), .html, or PDF.'
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50/80 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-mono cursor-not-allowed opacity-85 whitespace-nowrap"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>.md</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        slugifyFilename(doc.title, 'md'),
                        data.markdown,
                        'text/markdown;charset=utf-8'
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.md</span>
                  </button>
                )}
                <PrintExportButtons
                  doc={doc}
                  lang={lang}
                  onOpenPrintPreview={onOpenPrintPreview}
                />
              </>
            ),
          },
        ]}
      />

      {/* Red Wavy Auto-Spell Inline Error Bar */}
      <InlineSpellErrorBar
        enabled={spellCheckEnabled}
        langCode={spellCheckLang}
        issues={slideSpellIssues}
        uiLang={lang}
        onReplaceWord={handleReplaceSlideSpellWord}
        onAddWordToDictionary={() => {}}
        onOpenSpellModal={() => setSpellModalOpen(true)}
      />

      {mediaStatus && (
        <div className="px-4 py-1.5 bg-emerald-50 dark:bg-emerald-950/30 border-b border-emerald-200 dark:border-emerald-500/30 text-xs font-mono text-emerald-800 dark:text-emerald-200 flex items-center justify-between no-print">
          <span>{mediaStatus}</span>
          <button
            type="button"
            onClick={() => setMediaStatus(null)}
            className="underline cursor-pointer"
          >
            OK
          </button>
        </div>
      )}

      {/* Main 3-Panel Studio: Left Panel (Slides / Canva Elements) + Center 16:9 Canvas + Collapsible Right Inspector */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Left Sidebar: Slides List & Canva-Style Creative Elements Drawer */}
        <aside className="lg:w-56 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] flex flex-col shrink-0 min-h-0 no-print">
          {/* 2 Compact Left Tabs */}
          <div className="p-2 border-b border-slate-200 dark:border-[#232732] flex items-center gap-1">
            <button
              type="button"
              data-testid="left-tab-slides"
              onClick={() => setLeftPanelTab('slides')}
              className={`flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                leftPanelTab === 'slides'
                  ? 'bg-white dark:bg-[#1B202C] text-slate-900 dark:text-white border border-slate-200 dark:border-[#2B3142]'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums">Slide ({slides.length})</span>
            </button>
            <button
              type="button"
              data-testid="left-tab-elements"
              onClick={() => setLeftPanelTab('elements')}
              className={`flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                leftPanelTab === 'elements'
                  ? 'bg-white dark:bg-[#1B202C] text-blue-600 dark:text-blue-400 border border-slate-200 dark:border-[#2B3142]'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Shapes className="w-3.5 h-3.5 shrink-0" />
              <span>{isId ? 'Elemen' : 'Elements'}</span>
            </button>
          </div>

          {leftPanelTab === 'slides' ? (
            <div className="flex-1 min-h-0 p-2 sm:p-2.5 flex lg:flex-col gap-2 overflow-x-auto no-scrollbar lg:overflow-y-auto">
              {slides.map((slide, idx) => {
                const sMeta = data.slideMeta?.[idx];
                const sElems = sMeta?.elements || [];
                const animCount = sElems.filter((e) => e.animation && e.animation.phase !== 'none').length;
                const hasCustomTrans = Boolean(sMeta?.transition && sMeta.transition !== 'none');

                return (
                  <div
                    key={idx}
                    className={`min-w-[168px] lg:min-w-0 rounded-lg border p-2 transition-colors shrink-0 ${
                      idx === safeIndex
                        ? 'border-blue-600 bg-white dark:bg-[#13161C]'
                        : 'border-slate-200 dark:border-[#232732] bg-white/70 dark:bg-[#13161C]/60 hover:border-slate-300 dark:hover:border-[#343B4C]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSlideDirection(idx >= safeIndex ? 1 : -1);
                        setActiveIndex(idx);
                      }}
                      className="w-full text-left cursor-pointer"
                    >
                      {/* Visual 16:9 Proportional Mini Thumbnail (zero clipping) */}
                      <div className="w-full rounded-md border border-slate-200/80 dark:border-white/10 overflow-hidden pointer-events-none">
                        <ScaledSlideViewport testId={`editor-slide-thumb-${idx}`}>
                          <SlideStageContent
                            title={doc.title}
                            markdown={slide.markdown}
                            slideIndex={idx}
                            totalSlides={slides.length}
                            data={data}
                            meta={sMeta}
                            showSlideNumbers={false}
                            showFooter={false}
                          />
                        </ScaledSlideViewport>
                      </div>

                      <div className="mt-1.5 flex items-center justify-between gap-1 text-[11px]">
                        <span className="font-mono tabular-nums text-slate-400">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="flex-1 truncate font-medium text-slate-700 dark:text-slate-200">
                          {slide.title || `Slide ${idx + 1}`}
                        </span>
                        {(animCount > 0 || hasCustomTrans) && (
                          <span className="font-mono text-[10px] text-blue-600 dark:text-blue-400 tabular-nums shrink-0">
                            {animCount > 0 ? `${animCount}A` : 'T'}
                          </span>
                        )}
                      </div>
                    </button>

                    {/* Compact Slide Reorder & Duplicate Controls */}
                    {idx === safeIndex && (
                      <div className="mt-1.5 pt-1.5 border-t border-slate-100 dark:border-[#1E222D] flex items-center justify-between gap-1">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            aria-label={isId ? 'Geser slide ke atas' : 'Move slide up'}
                            onClick={() => reorderSlide(idx, idx - 1)}
                            className="p-1 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1C202B] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx >= slides.length - 1}
                            aria-label={isId ? 'Geser slide ke bawah' : 'Move slide down'}
                            onClick={() => reorderSlide(idx, idx + 1)}
                            className="p-1 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1C202B] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            aria-label={isId ? 'Duplikat slide' : 'Duplicate slide'}
                            onClick={() => duplicateSlideByIdx(idx)}
                            className="p-1 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={slides.length <= 1}
                            aria-label={isId ? 'Hapus slide' : 'Delete slide'}
                            onClick={() => deleteSlideByIdx(idx)}
                            className="p-1 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => addSlide()}
                className="min-w-[120px] lg:min-w-0 py-2 px-3 rounded-lg border border-dashed border-slate-300 dark:border-[#2C3344] text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-blue-500 hover:text-blue-600 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isId ? 'Tambah Slide' : 'Add Slide'}</span>
              </button>
            </div>
          ) : (
            /* Canva-style Creative Elements & Assets Drawer */
            <div
              data-testid="elements-creative-drawer"
              className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4 text-xs"
            >
              {/* Text Presets */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {isId ? 'Kotak Teks Bebas' : 'Text Boxes'}
                </div>
                <div className="space-y-1">
                  <button
                    type="button"
                    data-testid="drawer-add-heading"
                    onClick={() =>
                      addCanvasElement('text', {
                        text: isId ? 'Judul Utama Slide' : 'Slide Headline',
                        fontSize: 30,
                        fontWeight: 'bold',
                        w: 62,
                        h: 14,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 text-left font-bold text-sm text-slate-900 dark:text-white cursor-pointer"
                  >
                    {isId ? '+ Tambah Judul' : '+ Add Heading'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      addCanvasElement('text', {
                        text: isId ? 'Subjudul ringkas atau keterangan' : 'Concise subtitle or caption',
                        fontSize: 18,
                        fontWeight: 'normal',
                        w: 54,
                        h: 13,
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 text-left font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {isId ? '+ Tambah Subjudul' : '+ Add Subtitle'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      addCanvasElement('text', {
                        text: isId ? 'Kartu Sorotan\nTulis poin penting di sini.' : 'Highlight Card\nAdd key message here.',
                        fontSize: 15,
                        fontWeight: 'normal',
                        fillColor: themeSpec.surfaceBg,
                        strokeColor: themeSpec.defaultAccent,
                        strokeWidth: 1.5,
                        borderRadius: 12,
                        w: 38,
                        h: 24,
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 text-left text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    {isId ? '+ Kartu Teks Berbingkai' : '+ Framed Text Card'}
                  </button>
                </div>
              </div>

              {/* Shapes & Arrows */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {isId ? 'Shapes & Panah (13)' : 'Shapes & Arrows (13)'}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {SHAPE_DRAWER_ITEMS.map((item) => (
                    <button
                      key={item.kind}
                      type="button"
                      data-testid={`drawer-shape-${item.kind}`}
                      onClick={() => addCanvasElement('shape', { shapeKind: item.kind })}
                      className="p-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 text-slate-700 dark:text-slate-200 flex flex-col items-center gap-1 cursor-pointer"
                    >
                      <ShapeMiniPreview kind={item.kind} />
                      <span className="text-[10px] truncate max-w-full">
                        {isId ? item.labelId : item.labelEn}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Charts */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {isId ? 'Grafik Data' : 'Data Charts'}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { type: 'bar', icon: BarChart3, labelId: 'Batang', labelEn: 'Bar' },
                      { type: 'line', icon: LineChart, labelId: 'Garis', labelEn: 'Line' },
                      { type: 'pie', icon: PieChart, labelId: 'Pai', labelEn: 'Pie' },
                      { type: 'donut', icon: PieChart, labelId: 'Donut', labelEn: 'Donut' },
                    ] as Array<{
                      type: SlideChartType;
                      icon: typeof BarChart3;
                      labelId: string;
                      labelEn: string;
                    }>
                  ).map(({ type, icon: Icon, labelId, labelEn }) => (
                    <button
                      key={type}
                      type="button"
                      data-testid={`drawer-chart-${type}`}
                      onClick={() => addCanvasElement('chart', { chartType: type })}
                      className="px-2 py-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 flex items-center gap-1.5 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <Icon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span>{isId ? labelId : labelEn}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Icons Grid */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {isId ? 'Ikon Vektor' : 'Vector Icons'}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {SLIDE_ICON_LIST.map((ic) => {
                    const IconComp = SLIDE_ICON_MAP[ic.id];
                    return (
                      <button
                        key={ic.id}
                        type="button"
                        title={isId ? ic.labelId : ic.labelEn}
                        aria-label={isId ? ic.labelId : ic.labelEn}
                        onClick={() =>
                          addCanvasElement('icon', { iconName: ic.id as SlideIconName })
                        }
                        className="p-2 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
                      >
                        <IconComp className="w-4 h-4" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick Slide Layouts */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {isId ? 'Layout Siap Pakai' : 'Ready Layouts'}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SLIDE_LAYOUT_OPTIONS.map((lay) => (
                    <button
                      key={lay.id}
                      type="button"
                      onClick={() => handleApplyLayout(lay.id)}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 text-left cursor-pointer"
                    >
                      <div className="font-semibold text-[11px] text-slate-800 dark:text-slate-100 truncate">
                        {isId ? lay.labelId : lay.labelEn}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </aside>

        {/* Center Stage: Contextual Sub-Toolbar + Interactive 16:9 Canvas + Collapsible Markdown & Notes */}
        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto bg-[#F4F6F9] dark:bg-[#0B0D11] p-3 sm:p-5 gap-4">
          <div className="w-full max-w-4xl mx-auto space-y-2.5 shrink-0">
            {/* Stage Mode Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs no-print">
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
                <button
                  type="button"
                  data-testid="slide-stage-edit-mode"
                  onClick={() => setSlideStageMode('canvas')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                    slideStageMode === 'canvas'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <PenLine className="w-3.5 h-3.5" />
                  <span>{isId ? 'Edit 16:9' : 'Edit 16:9'}</span>
                </button>
                <button
                  type="button"
                  data-testid="slide-stage-preview-mode"
                  onClick={() => {
                    setSelectedElementId(null);
                    setEditingElementId(null);
                    setSlideStageMode('preview');
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                    slideStageMode === 'preview'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{isId ? 'Pratinjau' : 'Preview'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {isMobilePortrait && (
                  <MobileSlideModeSwitch
                    mode={mobileSlideMode}
                    onChange={handleMobileSlideModeChange}
                    lang={lang}
                  />
                )}
                <button
                  type="button"
                  onClick={handlePreviewTransition}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] font-medium cursor-pointer whitespace-nowrap"
                >
                  <Wand2 className="w-3.5 h-3.5 text-blue-600" />
                  <span>{isId ? 'Transisi' : 'Transition'}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePreviewAnimations}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] font-medium cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="tabular-nums">
                    {isId ? 'Animasi' : 'Animate'} ({animTimeline.orderedAnimated.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAssetTargetMode('canvas');
                    setAssetModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-white dark:bg-[#13161C] text-indigo-700 dark:text-indigo-300 font-medium hover:bg-indigo-50 cursor-pointer whitespace-nowrap"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>/assets</span>
                </button>
              </div>
            </div>

            {/* Contextual Top Sub-Toolbar when an object is selected */}
            {selectedElement && (
              <div
                data-testid="canvas-contextual-toolbar"
                className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-white dark:bg-[#13161C] text-xs no-print"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-slate-700 dark:text-slate-200 capitalize pr-1 border-r border-slate-200 dark:border-[#232732]">
                    {selectedElement.kind}
                  </span>

                  {selectedElement.kind !== 'image' && (
                    <label className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] cursor-pointer">
                      <span className="text-[11px] text-slate-500">{isId ? 'Isi' : 'Fill'}</span>
                      <input
                        type="color"
                        aria-label="Warna isi objek"
                        value={
                          selectedElement.fillColor && selectedElement.fillColor.startsWith('#')
                            ? selectedElement.fillColor
                            : '#2563EB'
                        }
                        onChange={(e) =>
                          updateElement(selectedElement.id, { fillColor: e.target.value })
                        }
                        className="w-4 h-4 rounded cursor-pointer"
                      />
                    </label>
                  )}

                  {(selectedElement.kind === 'text' ||
                    selectedElement.kind === 'shape' ||
                    selectedElement.kind === 'icon') && (
                    <label className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] cursor-pointer">
                      <span className="text-[11px] text-slate-500">{isId ? 'Teks' : 'Ink'}</span>
                      <input
                        type="color"
                        aria-label="Warna teks atau ikon"
                        value={
                          selectedElement.textColor && selectedElement.textColor.startsWith('#')
                            ? selectedElement.textColor
                            : '#0F172A'
                        }
                        onChange={(e) =>
                          updateElement(selectedElement.id, { textColor: e.target.value })
                        }
                        className="w-4 h-4 rounded cursor-pointer"
                      />
                    </label>
                  )}

                  {(selectedElement.kind === 'text' || selectedElement.kind === 'shape') && (
                    <>
                      <div className="inline-flex items-center rounded border border-slate-200 dark:border-[#232732] overflow-hidden font-mono tabular-nums">
                        <button
                          type="button"
                          onClick={() =>
                            updateElement(selectedElement.id, {
                              fontSize: Math.max(10, (selectedElement.fontSize ?? 18) - 2),
                            })
                          }
                          className="px-1.5 py-0.5 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                        >
                          -
                        </button>
                        <span className="px-1.5 text-[11px]">{selectedElement.fontSize ?? 18}</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateElement(selectedElement.id, {
                              fontSize: Math.min(96, (selectedElement.fontSize ?? 18) + 2),
                            })
                          }
                          className="px-1.5 py-0.5 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                        >
                          +
                        </button>
                      </div>

                      <button
                        type="button"
                        aria-label="Bold"
                        onClick={() =>
                          updateElement(selectedElement.id, {
                            fontWeight: selectedElement.fontWeight === 'bold' ? 'normal' : 'bold',
                          })
                        }
                        className={`p-1 rounded border cursor-pointer ${
                          selectedElement.fontWeight === 'bold'
                            ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-600'
                            : 'border-slate-200 dark:border-[#232732]'
                        }`}
                      >
                        <Bold className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        aria-label="Italic"
                        onClick={() =>
                          updateElement(selectedElement.id, { italic: !selectedElement.italic })
                        }
                        className={`p-1 rounded border cursor-pointer ${
                          selectedElement.italic
                            ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-600'
                            : 'border-slate-200 dark:border-[#232732]'
                        }`}
                      >
                        <Italic className="w-3.5 h-3.5" />
                      </button>

                      <div className="inline-flex rounded border border-slate-200 dark:border-[#232732] overflow-hidden">
                        {(
                          [
                            { id: 'left', icon: AlignLeft },
                            { id: 'center', icon: AlignCenter },
                            { id: 'right', icon: AlignRight },
                          ] as const
                        ).map(({ id, icon: Icon }) => (
                          <button
                            key={id}
                            type="button"
                            aria-label={`Align ${id}`}
                            onClick={() => updateElement(selectedElement.id, { textAlign: id })}
                            className={`p-1 cursor-pointer ${
                              (selectedElement.textAlign || 'left') === id
                                ? 'bg-blue-600 text-white'
                                : 'hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                            }`}
                          >
                            <Icon className="w-3 h-3" />
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    data-testid="contextual-animate-btn"
                    onClick={() => {
                      setInspectorOpen(true);
                      setInspectorTab('animation');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-medium cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{isId ? 'Animasi' : 'Animate'}</span>
                  </button>
                  <button
                    type="button"
                    title={isId ? 'Maju 1 Layer' : 'Bring Forward'}
                    onClick={() => handleReorderLayer(selectedElement.id, 'forward')}
                    className="p-1 rounded border border-slate-200 dark:border-[#232732] hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title={isId ? 'Duplikat' : 'Duplicate'}
                    onClick={() => duplicateElement(selectedElement.id)}
                    className="p-1 rounded border border-slate-200 dark:border-[#232732] hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title={isId ? 'Hapus objek' : 'Delete object'}
                    onClick={() => deleteElement(selectedElement.id)}
                    className="p-1 rounded border border-rose-200 dark:border-rose-500/30 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Interactive 16:9 Slide Stage with Proportional 960x540 Scaling (Option 1) or Portrait Reading Card (Option 3) */}
            <ScaledSlideViewport
              readingCardMode={isMobilePortrait && mobileSlideMode === 'reading_card' && slideStageMode === 'preview'}
              testId="editor-slide-stage-viewport"
              className="rounded-xl shadow-sm border border-slate-200 dark:border-[#232732]"
            >
              <div
                style={{ perspective: '1200px' }}
                className={
                  isMobilePortrait && mobileSlideMode === 'reading_card' && slideStageMode === 'preview'
                    ? 'relative w-full'
                    : 'relative w-full h-full'
                }
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={`editor-stage-${safeIndex}-${transitionPreviewNonce}`}
                    ref={stageRef}
                    data-testid="presentation-slide-stage"
                    initial={stageTransitionMotion.initial}
                    animate={stageTransitionMotion.animate}
                    exit={stageTransitionMotion.exit}
                    transition={stageTransitionMotion.transition}
                    onPointerDown={(e) => {
                      if (e.target === e.currentTarget) {
                        setSelectedElementId(null);
                        setEditingElementId(null);
                      }
                    }}
                    style={{
                      ...bgInfo.style,
                      ...(data.textColor ? { color: data.textColor } : {}),
                      ...(data.accentColor ? { borderColor: data.accentColor } : {}),
                      ...(data.fontFamily ? { fontFamily: resolveFontFamilyCss(data.fontFamily) } : {}),
                    }}
                    className={`${
                      isMobilePortrait && mobileSlideMode === 'reading_card' && slideStageMode === 'preview'
                        ? 'relative min-h-[260px] p-5 flex flex-col gap-4'
                        : 'absolute inset-0 px-12 py-10 flex flex-col justify-between overflow-hidden'
                    } ${
                      bgInfo.hasCustomBackground
                        ? effectiveInverted
                          ? 'text-white'
                          : 'text-slate-900'
                        : themeSpec.stageClass
                    }`}
                  >
                  {/* Custom Background Image + Scrim */}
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

                  {/* Optional Snap Grid Overlay */}
                  {snapGrid && (
                    <div
                      style={{
                        backgroundImage:
                          'linear-gradient(to right, rgba(59,130,246,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(59,130,246,0.14) 1px, transparent 1px)',
                        backgroundSize: '5% 8.88%',
                      }}
                      className="absolute inset-0 pointer-events-none z-[5]"
                    />
                  )}

                  {/* Hybrid Markdown Content Layer */}
                  {shouldRenderMarkdownInStage && (
                    <div className="relative z-10 my-auto w-full">
                      {slideStageMode === 'canvas' && animPreviewStep === null ? (
                        <div className="flex flex-col gap-3 w-full">
                          <input
                            type="text"
                            data-testid="slide-canvas-title-input"
                            aria-label={isId ? 'Judul Slide' : 'Slide Title'}
                            spellCheck={spellCheckEnabled}
                            lang={spellCheckLang}
                            value={parsedSlide.headingText}
                            onFocus={() => setSelectedElementId(null)}
                            onChange={(e) => updateSlideHeadingOnCanvas(e.target.value)}
                            placeholder={
                              isId ? 'Ketik judul slide di sini...' : 'Type slide title here...'
                            }
                            className={`w-full bg-transparent font-display text-2xl sm:text-3xl font-bold tracking-tight border-b border-dashed pb-2 focus:outline-none ${
                              effectiveInverted
                                ? 'border-white/25 focus:border-blue-400 placeholder:text-white/40'
                                : 'border-slate-300 focus:border-blue-600 placeholder:text-slate-400'
                            }`}
                          />
                          <UniversalRichTextField
                            key={`slide-body-${doc.id}-${safeIndex}`}
                            lang={lang}
                            testId="slide-canvas-body-input"
                            ariaLabel={isId ? 'Isi Slide' : 'Slide Content'}
                            value={parsedSlide.bodyText}
                            onChange={updateSlideBodyOnCanvas}
                            rows={4}
                            showFormatBar="none"
                            placeholder={
                              isId
                                ? 'Ketik poin-poin slide, paragraf, atau tambahkan shape/grafik dari panel Elemen di kiri...'
                                : 'Type bullet points or add shapes, icons, and charts from the Elements panel...'
                            }
                            textareaClassName={`bg-transparent text-sm sm:text-base leading-relaxed p-2.5 border-dashed ${
                              effectiveInverted
                                ? 'vz-dark-surface !text-white border-white/25 focus:border-blue-400 placeholder:text-white/40'
                                : '!text-slate-900 border-slate-300/80 focus:border-blue-600 placeholder:text-slate-400'
                            }`}
                          />
                        </div>
                      ) : (
                        <div
                          onClick={() => setSlideStageMode('canvas')}
                          className="cursor-text"
                        >
                          <MarkdownRenderer
                            markdown={currentSlide.markdown}
                            inverted={effectiveInverted}
                            compact
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Interactive Free-Canvas Elements Layer */}
                  <div className="absolute inset-0 z-20 pointer-events-none">
                    {slideElements.map((el) => {
                      const isSelected = selectedElementId === el.id && slideStageMode === 'canvas' && animPreviewStep === null;
                      const isEditing = editingElementId === el.id;
                      const animStepNum = el.animation && el.animation.phase !== 'none'
                        ? animTimeline.elementStepMap[el.id]
                        : undefined;
                      const previewState =
                        animPreviewStep !== null
                          ? getElementPresentationAnimState(
                              el,
                              animPreviewStep,
                              animTimeline,
                              prefersReducedMotion
                            )
                          : null;

                      return (
                        <div
                          key={el.id}
                          data-testid={`canvas-el-${el.kind}`}
                          onPointerDown={(e) => {
                            if (slideStageMode !== 'canvas' || animPreviewStep !== null) return;
                            startElementDrag(e, el);
                          }}
                          onDoubleClick={(e) => {
                            if (slideStageMode !== 'canvas' || el.locked) return;
                            if (el.kind === 'text' || el.kind === 'shape') {
                              e.stopPropagation();
                              setSelectedElementId(el.id);
                              setEditingElementId(el.id);
                            }
                          }}
                          style={{
                            left: `${el.x}%`,
                            top: `${el.y}%`,
                            width: `${el.w}%`,
                            height: `${el.h}%`,
                            zIndex: isSelected ? 60 : el.zIndex,
                            transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                            opacity: animPreviewStep === null ? el.opacity ?? 1 : 1,
                          }}
                          className={`absolute pointer-events-auto select-none ${
                            slideStageMode === 'canvas' && !el.locked ? 'cursor-move' : 'cursor-default'
                          } ${
                            isSelected
                              ? 'ring-2 ring-blue-500 ring-offset-1 ring-offset-transparent'
                              : slideStageMode === 'canvas'
                              ? 'hover:ring-1 hover:ring-blue-400/70'
                              : ''
                          }`}
                        >
                          {previewState ? (
                            <motion.div
                              key={`prev-${el.id}-${(animPreviewStep ?? 0) >= (animTimeline.elementStepMap[el.id] ?? 0) ? 'on' : 'off'}`}
                              initial={previewState.initial}
                              animate={previewState.animate}
                              transition={previewState.transition}
                              className="w-full h-full"
                            >
                              <PresentationElementRenderer element={el} scaleFactor={0.92} />
                            </motion.div>
                          ) : (
                            <PresentationElementRenderer
                              element={el}
                              scaleFactor={0.92}
                              isEditing={isEditing}
                              onChangeText={(nextText) =>
                                updateElement(el.id, { text: nextText }, false)
                              }
                              onFinishEdit={() => setEditingElementId(null)}
                            />
                          )}

                          {/* Quiet Animation Step Badge */}
                          {showAnimBadges && animStepNum !== undefined && slideStageMode === 'canvas' && animPreviewStep === null && (
                            <span
                              title={`Langkah animasi klik #${animStepNum}`}
                              className="absolute -top-2.5 -left-2.5 w-5 h-5 rounded-md bg-blue-600 text-white text-[10px] font-mono font-bold tabular-nums flex items-center justify-center shadow-xs pointer-events-none"
                            >
                              {animStepNum}
                            </span>
                          )}

                          {/* 8-Point Resize Handles + Rotation Handle */}
                          {isSelected && !el.locked && !isEditing && (
                            <>
                              {(
                                [
                                  { h: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                                  { h: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                                  { h: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                                  { h: 'e', cls: 'top-1/2 -translate-y-1/2 -right-1.5 cursor-ew-resize' },
                                  { h: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                                  { h: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                                  { h: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                                  { h: 'w', cls: 'top-1/2 -translate-y-1/2 -left-1.5 cursor-ew-resize' },
                                ] as Array<{ h: ResizeHandle; cls: string }>
                              ).map(({ h, cls }) => (
                                <button
                                  key={h}
                                  type="button"
                                  aria-label={`Resize ${h}`}
                                  onPointerDown={(e) => startElementResize(e, el, h)}
                                  className={`absolute w-2.5 h-2.5 rounded-xs bg-white border-2 border-blue-600 z-30 ${cls}`}
                                />
                              ))}
                              <button
                                type="button"
                                aria-label="Rotate object"
                                onPointerDown={(e) => startElementRotate(e, el)}
                                className="absolute -top-7 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-white border border-blue-600 text-blue-600 flex items-center justify-center shadow-xs cursor-grab active:cursor-grabbing z-30"
                              >
                                <RotateCw className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Smart Alignment Guide Lines during drag */}
                  {activeGuides.map((g, idx) =>
                    g.axis === 'x' ? (
                      <div
                        key={`gx-${idx}`}
                        style={{ left: `${g.pos}%` }}
                        className="absolute top-0 bottom-0 w-px bg-rose-500 z-40 pointer-events-none"
                      />
                    ) : (
                      <div
                        key={`gy-${idx}`}
                        style={{ top: `${g.pos}%` }}
                        className="absolute left-0 right-0 h-px bg-rose-500 z-40 pointer-events-none"
                      />
                    )
                  )}

                  {/* Slide Footer */}
                  <div
                    className={`relative z-30 mt-auto pt-3 flex items-center justify-between text-xs font-mono tabular-nums pointer-events-none ${
                      effectiveInverted ? 'text-white/60' : 'text-slate-400'
                    }`}
                  >
                    <span>{doc.title}</span>
                    {showSlideNumbers && (
                      <span>
                        {safeIndex + 1} / {slides.length}
                      </span>
                    )}
                  </div>
                  </motion.div>
                </AnimatePresence>
              </div>
            </ScaledSlideViewport>
          </div>

          {/* Collapsible Hybrid Markdown Source & Presenter Speaker Notes Drawer */}
          <div className="w-full max-w-4xl mx-auto rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden shrink-0 no-print">
            <div className="px-4 py-2 border-b border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <button
                type="button"
                onClick={() => setSourceDrawerOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {sourceDrawerOpen ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5" />
                )}
                <span>
                  Slide {safeIndex + 1} · {isId ? 'Markdown & Catatan Pembicara' : 'Markdown & Speaker Notes'}
                </span>
              </button>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={safeIndex === 0}
                  onClick={() => {
                    setSlideDirection(-1);
                    setActiveIndex((i) => Math.max(0, i - 1));
                  }}
                  className="px-2 py-0.5 rounded border border-slate-200 dark:border-[#232732] disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                >
                  {t.prevSlide}
                </button>
                <button
                  type="button"
                  disabled={safeIndex >= slides.length - 1}
                  onClick={() => {
                    setSlideDirection(1);
                    setActiveIndex((i) => Math.min(slides.length - 1, i + 1));
                  }}
                  className="px-2 py-0.5 rounded border border-slate-200 dark:border-[#232732] disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                >
                  {t.nextSlide}
                </button>
              </div>
            </div>

            {sourceDrawerOpen && (
              <>
                <div className="p-3">
                  <UniversalRichTextField
                    key={`${doc.id}-slide-${safeIndex}`}
                    lang={lang}
                    ariaLabel="Active slide markdown source"
                    value={currentSlide.markdown}
                    onChange={updateCurrentSlideMarkdown}
                    rows={4}
                    showFormatBar="full"
                    textareaClassName="font-mono text-xs sm:text-sm leading-6"
                  />
                </div>
                <div className="border-t border-slate-200 dark:border-[#232732] bg-slate-50/70 dark:bg-[#0F1218] px-4 py-2.5">
                  <UniversalRichTextField
                    lang={lang}
                    label={
                      isId
                        ? `Catatan Pembicara (Speaker Notes — Slide ${safeIndex + 1})`
                        : `Speaker Notes (Slide ${safeIndex + 1})`
                    }
                    value={currentSpeakerNote}
                    onChange={updateSpeakerNote}
                    rows={2}
                    showFormatBar="collapsible"
                    enablePreviewToggle
                    compactPreview
                    placeholder={
                      isId
                        ? 'Tulis panduan bicara yang muncul di Presenter View saat presentasi...'
                        : 'Add talking points shown in Presenter View during presentation...'
                    }
                    textareaClassName="text-xs px-3 py-1.5"
                  />
                </div>
              </>
            )}
          </div>
        </div>

        {/* Collapsible Right Inspector Panel (Properties / Animation / Slide Transition & Background) */}
        {inspectorOpen && (
          <PresentationInspectorPanel
            lang={lang}
            activeTab={inspectorTab}
            onChangeTab={setInspectorTab}
            onClose={() => setInspectorOpen(false)}
            selectedElement={selectedElement}
            slideElements={slideElements}
            slideMeta={currentMeta}
            activeTransition={activeTransitionCfg.type}
            activeTransitionDurationMs={activeTransitionCfg.durationMs}
            onUpdateElement={(id, patch) => updateElement(id, patch)}
            onSelectElement={setSelectedElementId}
            onDuplicateElement={duplicateElement}
            onDeleteElement={deleteElement}
            onReorderLayer={handleReorderLayer}
            onChangeTransition={handleChangeTransition}
            onApplyTransitionAll={handleApplyTransitionAll}
            onPreviewTransition={handlePreviewTransition}
            onPreviewAnimations={handlePreviewAnimations}
            onChangeBackground={handleChangeBackground}
            onApplyLayout={handleApplyLayout}
            onOpenAssetGalleryForBg={() => {
              setAssetTargetMode('background');
              setAssetModalOpen(true);
            }}
          />
        )}
      </div>

      <EditorTextStatusBar
        doc={doc}
        lang={lang}
        contextLabel={`Slide ${safeIndex + 1} / ${slides.length} · ${slideElements.length} ${isId ? 'Objek' : 'Objects'} · ${themeSpec.labelId}`}
        spellCheckEnabled={spellCheckEnabled}
        spellCheckLang={spellCheckLang}
        spellIssueCount={slideSpellIssues.length}
        onToggleSpellCheck={() => setSpellCheckEnabled((v) => !v)}
        onChangeSpellCheckLang={setSpellCheckLang}
        onOpenManualSpellCheck={() => setSpellModalOpen(true)}
      />

      <HunspellSpellCheckModal
        open={spellModalOpen}
        lang={lang}
        spellLang={spellCheckLang}
        issues={slideSpellIssues}
        onChangeSpellLang={setSpellCheckLang}
        onReplaceWord={handleReplaceSlideSpellWord}
        onDictionaryChanged={() => {}}
        onClose={() => setSpellModalOpen(false)}
      />

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="presentations"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={handleApplyTemplate}
      />

      <CustomFontManagerModal
        open={assetModalOpen}
        onClose={() => {
          setAssetModalOpen(false);
          setAssetTargetMode('canvas');
        }}
        lang={lang}
        initialSubTab="assets"
        onSelectAsset={handleInsertAssetFromGallery}
        onSelectFont={(fontFamilyName) => {
          commitPresentation({ ...data, fontFamily: fontFamilyName });
          setAssetModalOpen(false);
        }}
      />

      <CitationManagerModal
        isOpen={citationModalOpen}
        lang={lang}
        style={citationStyle}
        autoAppendBibliography={false}
        items={citationItems}
        onClose={() => setCitationModalOpen(false)}
        onChangeStyle={setCitationStyle}
        onToggleAutoBibliography={() => {}}
        onUpdateItems={setCitationItems}
        onInsertInTextCitation={(item, idx) => {
          const cite = formatInTextCitation(item, citationStyle, idx);
          updateCurrentSlideMarkdown(`${currentSlide.markdown.trim()} ${cite}`);
        }}
        onInsertBibliographyBlock={() => {
          const bib = generateBibliographyMarkdown(citationItems, citationStyle, lang);
          if (bib) {
            const next = insertSlideAt(data, slides.length, bib);
            commitPresentation(next);
            setActiveIndex(slides.length);
          }
        }}
      />
    </div>
  );
}
