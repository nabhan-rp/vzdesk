import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import QRCode from 'qrcode';
import {
  Cast,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eraser,
  ExternalLink,
  Grid,
  Highlighter,
  Maximize2,
  Minimize2,
  MonitorPlay,
  MousePointer2,
  Pause,
  PenTool,
  Play,
  Presentation,
  Radio,
  RotateCcw,
  Smartphone,
  Target,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { Language, PresentationData } from '../../types/desk';
import { splitSlides } from '../../utils/markdownEngine';
import {
  computeSlideAnimationSteps,
  getSlideTransitionMotionProps,
  resolveSlideTransition,
} from '../../utils/presentationEngine';
import {
  applyCastMessageToState,
  buildAudienceStageUrl,
  buildRemoteConsoleUrl,
  clampNormalizedCoord,
  createCastSessionCredentials,
  isPresentationApiSupported,
  PresentationCastTransport,
  registerCastSessionPin,
  startWirelessPresentationCast,
  type CastInkStroke,
  type CastPresenceSummary,
  type CastScreenOverlay,
  type PresentationCastState,
  type WirelessCastHandle,
} from '../../utils/presentationCastEngine';
import { ScaledSlideViewport, SlideStageContent } from './ScaledSlideViewport';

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
  const [strokesBySlide, setStrokesBySlide] = useState<Record<number, CastInkStroke[]>>({});
  const [laserPos, setLaserPos] = useState<{ x: number; y: number } | null>(null);
  const [screenOverlay, setScreenOverlay] = useState<CastScreenOverlay>('none');
  const [gridOverviewOpen, setGridOverviewOpen] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [timerSec, setTimerSec] = useState(0);
  const [timerRunning, setTimerRunning] = useState(true);
  const [notesFontSize, setNotesFontSize] = useState(14);
  const [stageZoom, setStageZoom] = useState(1);

  // Compact mobile auto-hide chrome for maximum horizontal/portrait fullscreen space
  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 900 || window.innerHeight < 500 : false
  );
  const [chromeVisible, setChromeVisible] = useState(true);

  // Dual-Screen Cast & Remote HP Session State
  const [castModalOpen, setCastModalOpen] = useState(false);
  const [castActive, setCastActive] = useState(false);
  const [castSession, setCastSession] = useState<{
    sessionId: string;
    pinCode: string;
    presenterToken: string;
  } | null>(null);
  const [castPresence, setCastPresence] = useState<CastPresenceSummary>({
    audienceCount: 0,
    remoteCount: 0,
    presenterCount: 1,
  });
  const [castConnStatus, setCastConnStatus] = useState<
    'connecting' | 'connected' | 'local_only' | 'disconnected'
  >('disconnected');
  const [remoteQrDataUrl, setRemoteQrDataUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'audience' | 'remote' | 'pin' | null>(null);
  const [wirelessStatus, setWirelessStatus] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const drawingStrokeRef = useRef<CastInkStroke | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const chromeHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const castTransportRef = useRef<PresentationCastTransport | null>(null);
  const wirelessHandleRef = useRef<WirelessCastHandle | null>(null);
  const lastLaserSentRef = useRef<number>(0);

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

  // Keep a ref of the latest Cast state so newly connected Screen 2 / Remote HP hydrates immediately
  const latestStateRef = useRef<PresentationCastState>({
    slideIndex: safeIdx,
    direction,
    animStep,
    screenOverlay,
    laserPos,
    strokesBySlide,
    timerSec,
    timerRunning,
    updatedAt: Date.now(),
  });
  latestStateRef.current = {
    slideIndex: safeIdx,
    direction,
    animStep,
    screenOverlay,
    laserPos,
    strokesBySlide,
    timerSec,
    timerRunning,
    updatedAt: Date.now(),
  };

  const latestDeckRef = useRef({ title, data, showSlideNumbers });
  latestDeckRef.current = { title, data, showSlideNumbers };

  useEffect(() => {
    onSlideIndexChange?.(safeIdx);
  }, [safeIdx, onSlideIndexChange]);

  useEffect(() => {
    const syncViewport = () => {
      setIsCompactViewport(window.innerWidth < 900 || window.innerHeight < 500);
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
    };
  }, []);

  // Auto-hide chrome on compact/mobile fullscreen after 3.5s idle so horizontal 16:9 gets 100% height
  const revealChrome = useCallback(() => {
    setChromeVisible(true);
    if (chromeHideTimerRef.current) clearTimeout(chromeHideTimerRef.current);
    if (!isCompactViewport || presenterView || castModalOpen || gridOverviewOpen || tool !== 'cursor') {
      return;
    }
    chromeHideTimerRef.current = setTimeout(() => {
      setChromeVisible(false);
    }, 3500);
  }, [castModalOpen, gridOverviewOpen, isCompactViewport, presenterView, tool]);

  useEffect(() => {
    revealChrome();
    return () => {
      if (chromeHideTimerRef.current) clearTimeout(chromeHideTimerRef.current);
    };
  }, [revealChrome]);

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

  // Sync live deck changes whenever deck updates while Cast is active
  useEffect(() => {
    if (!castActive || !castTransportRef.current) return;
    castTransportRef.current.send({
      type: 'deck:snapshot',
      deck: {
        title,
        data,
        showSlideNumbers,
        updatedAt: Date.now(),
      },
    });
  }, [castActive, data, showSlideNumbers, title]);

  // Connect Cast Transport whenever castActive && castSession
  useEffect(() => {
    if (!castActive || !castSession) return;

    const pushFullHydration = (transport: PresentationCastTransport) => {
      transport.send({
        type: 'deck:snapshot',
        deck: {
          title: latestDeckRef.current.title,
          data: latestDeckRef.current.data,
          showSlideNumbers: latestDeckRef.current.showSlideNumbers,
          updatedAt: Date.now(),
        },
      });
      transport.send({
        type: 'state:full',
        state: latestStateRef.current,
      });
    };

    const transport = new PresentationCastTransport({
      sessionId: castSession.sessionId,
      role: 'presenter',
      presenterToken: castSession.presenterToken,
      callbacks: {
        onConnectionChange: (st) => {
          setCastConnStatus(st);
          if (st === 'connected' || st === 'local_only') {
            pushFullHydration(transport);
          }
        },
        onPresenceChange: (presence) => {
          setCastPresence(presence);
        },
        onMessage: (msg) => {
          if (msg.type === 'cast:hello') {
            pushFullHydration(transport);
            return;
          }
          // Apply commands originating from paired Mobile Remote HP
          if (msg.type === 'slide:change') {
            setDirection(msg.direction === -1 ? -1 : 1);
            setSlideIndex(Math.max(0, Math.min(slides.length - 1, msg.slideIndex)));
            setAnimStep(Math.max(0, Math.floor(msg.animStep || 0)));
            setLaserPos(null);
            return;
          }
          if (msg.type === 'overlay:change') {
            setScreenOverlay(
              msg.screenOverlay === 'black' || msg.screenOverlay === 'white'
                ? msg.screenOverlay
                : 'none'
            );
            return;
          }
          if (msg.type === 'laser:move') {
            setLaserPos(msg.pos);
            return;
          }
          if (msg.type === 'ink:upsert' || msg.type === 'ink:clear') {
            setStrokesBySlide((prev) => {
              const reduced = applyCastMessageToState(
                { ...latestStateRef.current, strokesBySlide: prev },
                msg,
                slides.length
              );
              return reduced.strokesBySlide;
            });
            return;
          }
          if (msg.type === 'timer:sync') {
            setTimerSec(Math.max(0, Math.floor(msg.timerSec)));
            setTimerRunning(Boolean(msg.timerRunning));
          }
        },
      },
    });
    castTransportRef.current = transport;
    transport.connect();
    // Push initial snapshot via BroadcastChannel immediately
    pushFullHydration(transport);

    return () => {
      transport.destroy();
      castTransportRef.current = null;
    };
  }, [castActive, castSession, slides.length]);

  // Cleanup wireless cast handle on unmount
  useEffect(() => {
    return () => {
      wirelessHandleRef.current?.close();
      wirelessHandleRef.current = null;
    };
  }, []);

  const ensureCastSessionStarted = useCallback(async () => {
    let activeCreds = castSession;
    if (!activeCreds) {
      activeCreds = createCastSessionCredentials();
      setCastSession(activeCreds);
    }
    setCastActive(true);
    setCastModalOpen(true);

    // Register 6-digit PIN with server / Durable Object
    const reg = await registerCastSessionPin({
      sessionId: activeCreds.sessionId,
      pinCode: activeCreds.pinCode,
      presenterToken: activeCreds.presenterToken,
      title,
    });
    if (reg.ok && reg.pinCode && reg.pinCode !== activeCreds.pinCode) {
      activeCreds = { ...activeCreds, pinCode: reg.pinCode };
      setCastSession(activeCreds);
    }

    // Generate crisp QR Code for Remote HP (`/present-remote?cast=...&token=...`)
    const remoteUrl = buildRemoteConsoleUrl(activeCreds.sessionId, activeCreds.presenterToken);
    try {
      const qr = await QRCode.toDataURL(remoteUrl, {
        width: 220,
        margin: 1,
        color: { dark: '#0B0D11', light: '#FFFFFF' },
      });
      setRemoteQrDataUrl(qr);
    } catch {
      setRemoteQrDataUrl(null);
    }
  }, [castSession, title]);

  const stopCastSession = useCallback(() => {
    wirelessHandleRef.current?.close();
    wirelessHandleRef.current = null;
    setWirelessStatus(null);
    castTransportRef.current?.send({ type: 'cast:end' });
    setCastActive(false);
    setCastSession(null);
    setCastPresence({ audienceCount: 0, remoteCount: 0, presenterCount: 1 });
    setCastConnStatus('disconnected');
    setCastModalOpen(false);
  }, []);

  const audienceUrl = useMemo(
    () => (castSession ? buildAudienceStageUrl(castSession.sessionId) : ''),
    [castSession]
  );
  const remoteUrl = useMemo(
    () =>
      castSession
        ? buildRemoteConsoleUrl(castSession.sessionId, castSession.presenterToken)
        : '',
    [castSession]
  );

  const handleCopyValue = useCallback(async (key: 'audience' | 'remote' | 'pin', val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard blocked in restricted context
    }
  }, []);

  const handleStartWirelessCast = useCallback(async () => {
    if (!audienceUrl) return;
    setWirelessStatus(isId ? 'Mencari perangkat layar nirkabel...' : 'Searching for wireless displays...');
    const res = await startWirelessPresentationCast(audienceUrl);
    if (res.ok) {
      wirelessHandleRef.current = res.handle;
      setPresenterView(true);
      setWirelessStatus(
        isId
          ? 'Terhubung ke layar nirkabel! Slide tampil penuh di proyektor.'
          : 'Connected to wireless display! Slides are live.'
      );
    } else {
      setWirelessStatus(res.reason);
    }
  }, [audienceUrl, isId]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
    } else {
      const target = overlayRef.current || document.documentElement;
      void target.requestFullscreen?.().catch(() => undefined);
    }
  }, []);

  const applyOverlayChange = useCallback((next: CastScreenOverlay) => {
    setScreenOverlay(next);
    castTransportRef.current?.send({ type: 'overlay:change', screenOverlay: next });
  }, []);

  const goForward = useCallback(() => {
    if (screenOverlay !== 'none') {
      applyOverlayChange('none');
    }
    if (animStep < timeline.totalClickSteps) {
      const nextStep = animStep + 1;
      setAnimStep(nextStep);
      castTransportRef.current?.send({
        type: 'slide:change',
        slideIndex: safeIdx,
        direction: 1,
        animStep: nextStep,
      });
      return;
    }
    if (safeIdx < slides.length - 1) {
      const nextIdx = safeIdx + 1;
      setDirection(1);
      setSlideIndex(nextIdx);
      setAnimStep(0);
      setLaserPos(null);
      castTransportRef.current?.send({
        type: 'slide:change',
        slideIndex: nextIdx,
        direction: 1,
        animStep: 0,
      });
    }
  }, [animStep, applyOverlayChange, safeIdx, screenOverlay, slides.length, timeline.totalClickSteps]);

  const goBackward = useCallback(() => {
    if (screenOverlay !== 'none') {
      applyOverlayChange('none');
    }
    if (animStep > 0) {
      const prevStep = animStep - 1;
      setAnimStep(prevStep);
      castTransportRef.current?.send({
        type: 'slide:change',
        slideIndex: safeIdx,
        direction: -1,
        animStep: prevStep,
      });
      return;
    }
    if (safeIdx > 0) {
      const prevIdx = safeIdx - 1;
      const prevTimeline = computeSlideAnimationSteps(data.slideMeta?.[prevIdx]?.elements || []);
      setDirection(-1);
      setSlideIndex(prevIdx);
      setAnimStep(prevTimeline.totalClickSteps);
      setLaserPos(null);
      castTransportRef.current?.send({
        type: 'slide:change',
        slideIndex: prevIdx,
        direction: -1,
        animStep: prevTimeline.totalClickSteps,
      });
    }
  }, [animStep, applyOverlayChange, data.slideMeta, safeIdx, screenOverlay]);

  const jumpToSlide = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(slides.length - 1, idx));
      const nextDir: 1 | -1 = clamped >= safeIdx ? 1 : -1;
      setDirection(nextDir);
      setSlideIndex(clamped);
      setAnimStep(0);
      setGridOverviewOpen(false);
      setLaserPos(null);
      applyOverlayChange('none');
      castTransportRef.current?.send({
        type: 'slide:change',
        slideIndex: clamped,
        direction: nextDir,
        animStep: 0,
      });
    },
    [applyOverlayChange, safeIdx, slides.length]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (castModalOpen) {
          setCastModalOpen(false);
          return;
        }
        if (gridOverviewOpen) {
          setGridOverviewOpen(false);
          return;
        }
        if (screenOverlay !== 'none') {
          applyOverlayChange('none');
          return;
        }
        if (document.fullscreenElement) {
          void document.exitFullscreen?.().catch(() => undefined);
        }
        onExit();
        return;
      }
      if (castModalOpen) return;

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
        applyOverlayChange(screenOverlay === 'black' ? 'none' : 'black');
      } else if (e.key.toLowerCase() === 'w') {
        e.preventDefault();
        applyOverlayChange(screenOverlay === 'white' ? 'none' : 'white');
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
  }, [
    applyOverlayChange,
    castModalOpen,
    goBackward,
    goForward,
    gridOverviewOpen,
    onExit,
    screenOverlay,
    toggleFullscreen,
  ]);

  const getRelativePct = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    return {
      x: clampNormalizedCoord(((clientX - rect.left) / rect.width) * 100),
      y: clampNormalizedCoord(((clientY - rect.top) / rect.height) * 100),
    };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    revealChrome();
    if (tool === 'laser') {
      const pt = getRelativePct(e.clientX, e.clientY);
      if (pt) {
        setLaserPos(pt);
        castTransportRef.current?.send({ type: 'laser:move', pos: pt });
      }
      return;
    }
    if (tool === 'pen' || tool === 'highlighter') {
      const pt = getRelativePct(e.clientX, e.clientY);
      if (!pt) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const id = `ink_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const newStroke: CastInkStroke = {
        id,
        color: tool === 'highlighter' ? '#FACC15' : inkColor,
        width: tool === 'highlighter' ? 2.4 : 0.7,
        opacity: tool === 'highlighter' ? 0.42 : 0.95,
        points: [pt],
      };
      drawingStrokeRef.current = newStroke;
      setStrokesBySlide((prev) => ({
        ...prev,
        [safeIdx]: [...(prev[safeIdx] || []), newStroke],
      }));
      castTransportRef.current?.send({
        type: 'ink:upsert',
        slideIndex: safeIdx,
        stroke: newStroke,
      });
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = getRelativePct(e.clientX, e.clientY);
    if (!pt) return;
    if (tool === 'laser') {
      setLaserPos(pt);
      const now = performance.now();
      if (now - lastLaserSentRef.current >= 32) {
        lastLaserSentRef.current = now;
        castTransportRef.current?.send({ type: 'laser:move', pos: pt });
      }
    }
    if ((tool === 'pen' || tool === 'highlighter') && drawingStrokeRef.current) {
      const updatedStroke: CastInkStroke = {
        ...drawingStrokeRef.current,
        points: [...drawingStrokeRef.current.points, pt].slice(-400),
      };
      drawingStrokeRef.current = updatedStroke;
      setStrokesBySlide((prev) => {
        const list = prev[safeIdx] || [];
        return {
          ...prev,
          [safeIdx]: list.map((s) => (s.id === updatedStroke.id ? updatedStroke : s)),
        };
      });
      const now = performance.now();
      if (now - lastLaserSentRef.current >= 40) {
        lastLaserSentRef.current = now;
        castTransportRef.current?.send({
          type: 'ink:upsert',
          slideIndex: safeIdx,
          stroke: updatedStroke,
        });
      }
    }
  };

  const handleStagePointerUp = () => {
    if (drawingStrokeRef.current) {
      castTransportRef.current?.send({
        type: 'ink:upsert',
        slideIndex: safeIdx,
        stroke: drawingStrokeRef.current,
      });
      drawingStrokeRef.current = null;
    }
  };

  const handleClearCurrentSlideInk = () => {
    setStrokesBySlide((prev) => ({ ...prev, [safeIdx]: [] }));
    castTransportRef.current?.send({ type: 'ink:clear', slideIndex: safeIdx });
  };

  const activeStrokes = strokesBySlide[safeIdx] || [];
  const speakerNote = data.speakerNotes?.[safeIdx] || '';
  const hasConnectedAudience = castActive && castPresence.audienceCount > 0;
  const shouldHideMobileChrome =
    isCompactViewport &&
    !chromeVisible &&
    !presenterView &&
    !castModalOpen &&
    !gridOverviewOpen &&
    tool === 'cursor';

  return (
    <div
      ref={overlayRef}
      data-testid="presentation-pro-stage"
      data-chrome-visible={shouldHideMobileChrome ? 'false' : 'true'}
      onMouseMove={revealChrome}
      onTouchStart={(e) => {
        revealChrome();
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
      className="fixed inset-0 z-[100] bg-[#080A0F] text-white flex flex-col justify-between p-2 sm:p-4 select-none overflow-hidden"
    >
      {/* Top Bar — Auto-hides cleanly on mobile fullscreen so horizontal 16:9 gets full viewport */}
      <div
        className={`flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 text-xs text-slate-300 shrink-0 transition-all duration-200 ${
          shouldHideMobileChrome
            ? 'opacity-0 pointer-events-none h-0 overflow-hidden m-0 p-0'
            : 'opacity-100 pb-1.5'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 max-w-[42vw] sm:max-w-none">
          <span className="font-semibold text-white truncate">{title}</span>
          <span aria-hidden="true" className="text-slate-500 hidden sm:inline">·</span>
          <span className="font-mono tabular-nums text-slate-400 shrink-0">
            {safeIdx + 1} / {slides.length}
          </span>
          {timeline.totalClickSteps > 0 && (
            <span className="font-mono tabular-nums text-blue-300 hidden md:inline">
              · {isId ? 'Langkah' : 'Step'} {animStep}/{timeline.totalClickSteps}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {/* Timer Badge */}
          <div className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 font-mono tabular-nums text-xs">
            <span>{formatTimer(timerSec)}</span>
            <button
              type="button"
              aria-label={timerRunning ? 'Pause timer' : 'Resume timer'}
              onClick={() => {
                const next = !timerRunning;
                setTimerRunning(next);
                castTransportRef.current?.send({
                  type: 'timer:sync',
                  timerSec,
                  timerRunning: next,
                });
              }}
              className="hover:text-blue-300 cursor-pointer"
            >
              {timerRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            </button>
            <button
              type="button"
              aria-label="Reset timer"
              onClick={() => {
                setTimerSec(0);
                castTransportRef.current?.send({
                  type: 'timer:sync',
                  timerSec: 0,
                  timerRunning,
                });
              }}
              className="hover:text-blue-300 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>

          {/* Dual-Screen Cast / Projector / Mobile Remote Trigger */}
          <button
            type="button"
            data-testid="pro-cast-btn"
            onClick={() => void ensureCastSessionStarted()}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors min-h-[34px] ${
              castActive
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'bg-blue-600/20 hover:bg-blue-600/35 text-blue-200 border border-blue-400/30'
            }`}
          >
            {castActive ? <Radio className="w-3.5 h-3.5 animate-pulse" /> : <Cast className="w-3.5 h-3.5" />}
            <span>
              {castActive
                ? isId
                  ? `Cast Aktif${castPresence.audienceCount + castPresence.remoteCount > 0 ? ` (${castPresence.audienceCount + castPresence.remoteCount})` : ''}`
                  : `Casting${castPresence.audienceCount + castPresence.remoteCount > 0 ? ` (${castPresence.audienceCount + castPresence.remoteCount})` : ''}`
                : isId
                ? 'Layar 2 / Cast'
                : 'Screen 2 / Cast'}
            </span>
          </button>

          <button
            type="button"
            data-testid="pro-presenter-view-toggle"
            onClick={() => setPresenterView((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors min-h-[34px] ${
              presenterView
                ? 'bg-blue-600 text-white'
                : 'bg-white/10 hover:bg-white/20 text-slate-200'
            }`}
          >
            <Presentation className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{isId ? 'Presenter View (P)' : 'Presenter View (P)'}</span>
          </button>

          <button
            type="button"
            aria-label={isId ? 'Semua Slide' : 'All Slides'}
            onClick={() => setGridOverviewOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-medium cursor-pointer min-h-[34px]"
          >
            <Grid className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">{isId ? 'Semua Slide (G)' : 'Grid (G)'}</span>
          </button>

          {isCompactViewport && (
            <button
              type="button"
              aria-label={stageZoom > 1 ? 'Reset zoom' : 'Zoom slide'}
              onClick={() => setStageZoom((z) => (z > 1 ? 1 : 1.55))}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 text-xs cursor-pointer min-h-[34px]"
            >
              {stageZoom > 1 ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            aria-label={isNativeFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-medium cursor-pointer min-h-[34px]"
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
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer min-h-[34px]"
          >
            <X className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isId ? 'Keluar (Esc)' : 'Exit (Esc)'}</span>
          </button>
        </div>
      </div>

      {/* Screen 2 Curtain Reminder Banner (only on Presenter Screen 1 when Screen 2 is live & blanked) */}
      {hasConnectedAudience && screenOverlay !== 'none' && (
        <div
          data-testid="presenter-curtain-reminder"
          className="mb-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs flex items-center justify-between gap-2 shrink-0"
        >
          <span>
            {screenOverlay === 'black'
              ? isId
                ? 'Layar 2 (Proyektor) sedang HITAM penuh. Kontrol presenter tetap aktif di sini.'
                : 'Screen 2 (Projector) is currently solid BLACK. Controls remain visible here.'
              : isId
              ? 'Layar 2 (Proyektor) sedang PUTIH penuh. Kontrol presenter tetap aktif di sini.'
              : 'Screen 2 (Projector) is currently solid WHITE. Controls remain visible here.'}
          </span>
          <button
            type="button"
            onClick={() => applyOverlayChange('none')}
            className="px-2.5 py-1 rounded-md bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer shrink-0"
          >
            {isId ? 'Tampilkan Slide' : 'Restore Slide'}
          </button>
        </div>
      )}

      {/* Main Content Area — Canonical Proportional 960x540 Stage that NEVER clips on mobile landscape/portrait */}
      <div
        className={`flex-1 min-h-0 flex gap-3 overflow-hidden ${
          presenterView ? 'flex-col lg:flex-row py-1' : 'items-center justify-center'
        }`}
      >
        {/* Primary Active 16:9 Stage */}
        <div
          className={`${
            presenterView
              ? 'flex-1 lg:flex-[2] min-h-0 flex items-center justify-center'
              : 'w-full h-full min-h-0 flex items-center justify-center'
          }`}
        >
          <ScaledSlideViewport
            fitContainer
            zoomMultiplier={stageZoom}
            testId="pro-stage-fitted-viewport"
            className="w-full h-full"
          >
            <div
              ref={stageRef}
              data-testid="pro-stage-interactive-surface"
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerUp}
              onPointerLeave={() => {
                if (tool === 'laser') {
                  setLaserPos(null);
                  castTransportRef.current?.send({ type: 'laser:move', pos: null });
                }
              }}
              onClick={() => {
                if (tool === 'cursor') {
                  if (shouldHideMobileChrome) {
                    revealChrome();
                  } else {
                    goForward();
                  }
                }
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
              className={`relative w-full h-full rounded-xl overflow-hidden shadow-2xl border border-white/15 bg-[#0F131B] ${
                tool === 'pen' || tool === 'highlighter' || tool === 'laser' ? 'touch-none' : ''
              }`}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={`slide-stage-${safeIdx}`}
                  initial={slideMotion.initial}
                  animate={slideMotion.animate}
                  exit={slideMotion.exit}
                  transition={slideMotion.transition}
                  className="absolute inset-0 w-full h-full"
                >
                  <SlideStageContent
                    title={title}
                    markdown={currentSlide.markdown}
                    slideIndex={safeIdx}
                    totalSlides={slides.length}
                    data={data}
                    meta={currentMeta}
                    animStep={animStep}
                    showSlideNumbers={showSlideNumbers}
                    showFooter
                    overlaySlot={
                      <>
                        {/* Freehand Ink Annotation SVG Layer */}
                        {activeStrokes.length > 0 && (
                          <svg
                            viewBox="0 0 100 100"
                            preserveAspectRatio="none"
                            data-testid="pro-stage-ink-layer"
                            className="absolute inset-0 z-40 w-full h-full pointer-events-none"
                          >
                            {activeStrokes.map((s) => (
                              <polyline
                                key={s.id}
                                points={s.points
                                  .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
                                  .join(' ')}
                                fill="none"
                                stroke={s.color}
                                strokeWidth={s.width}
                                strokeOpacity={s.opacity}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            ))}
                          </svg>
                        )}

                        {/* Live Laser Pointer Dot */}
                        {laserPos && (
                          <div
                            data-testid="pro-stage-laser-dot"
                            style={{
                              left: `${laserPos.x}%`,
                              top: `${laserPos.y}%`,
                              boxShadow: '0 0 18px 6px rgba(239, 68, 68, 0.85)',
                            }}
                            className="absolute z-50 w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 ring-2 ring-white pointer-events-none"
                          />
                        )}
                      </>
                    }
                  />
                </motion.div>
              </AnimatePresence>

              {/* Single-Screen Blackout / Whiteout Overlay (when no Screen 2 is connected) */}
              {!hasConnectedAudience && screenOverlay !== 'none' && (
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    applyOverlayChange('none');
                  }}
                  className={`absolute inset-0 z-50 flex items-center justify-center text-sm font-mono ${
                    screenOverlay === 'black' ? 'bg-black text-white/40' : 'bg-white text-slate-400'
                  }`}
                >
                  {isId ? 'Klik atau tekan B/W untuk kembali' : 'Click or press B/W to resume'}
                </div>
              )}
            </div>
          </ScaledSlideViewport>
        </div>

        {/* Presenter View Right Column: Next Slide Preview + Speaker Notes */}
        {presenterView && (
          <div
            data-testid="presenter-view-panel"
            className="lg:w-96 max-h-[38vh] lg:max-h-none flex flex-col gap-3 min-h-0 bg-[#111520] border border-white/10 rounded-xl p-3 shrink-0"
          >
            {/* Next Slide Proportional 16:9 Preview */}
            <div className="space-y-1.5 shrink-0">
              <div className="flex items-center justify-between text-[11px] text-slate-400 font-medium">
                <span>{isId ? 'Slide Berikutnya' : 'Next Slide'}</span>
                <span className="font-mono tabular-nums">
                  {nextSlide
                    ? `${safeIdx + 2} / ${slides.length}`
                    : isId
                    ? 'Akhir Presentasi'
                    : 'End of Deck'}
                </span>
              </div>
              {nextSlide ? (
                <div className="rounded-lg border border-white/15 overflow-hidden">
                  <ScaledSlideViewport>
                    <SlideStageContent
                      title={title}
                      markdown={nextSlide.markdown}
                      slideIndex={safeIdx + 1}
                      totalSlides={slides.length}
                      data={data}
                      meta={nextMeta}
                      showSlideNumbers={false}
                      showFooter={false}
                    />
                  </ScaledSlideViewport>
                </div>
              ) : (
                <div className="aspect-video rounded-lg border border-white/10 bg-white/5 text-slate-500 flex items-center justify-center text-xs">
                  {isId ? 'Tidak ada slide lagi' : 'End of presentation'}
                </div>
              )}
            </div>

            {/* Speaker Notes */}
            <div className="flex-1 min-h-0 flex flex-col gap-1.5 border-t border-white/10 pt-2.5">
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
                className="flex-1 min-h-0 overflow-y-auto rounded-lg bg-black/30 border border-white/10 p-2.5 leading-relaxed text-slate-200 whitespace-pre-wrap"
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

      {/* Bottom Interactive Control Dock — Auto-hides cleanly on compact mobile fullscreen */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 shrink-0 transition-all duration-200 ${
          shouldHideMobileChrome
            ? 'opacity-0 pointer-events-none h-0 overflow-hidden m-0 p-0'
            : 'opacity-100 pt-1.5'
        }`}
      >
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
              aria-label={label}
              onClick={() => setTool(id)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors min-h-[34px] ${
                tool === id ? 'bg-blue-600 text-white' : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}

          {tool === 'pen' && (
            <div className="flex items-center gap-1 pl-1.5 ml-1 border-l border-white/15">
              {INK_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Color ${c}`}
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
              data-testid="pro-clear-ink-btn"
              onClick={handleClearCurrentSlideInk}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 text-xs cursor-pointer ml-1 min-h-[34px]"
            >
              <Eraser className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isId ? 'Hapus Coretan' : 'Clear Ink'}</span>
            </button>
          )}
        </div>

        {/* Navigation Buttons */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="pro-prev-btn"
            disabled={safeIdx === 0 && animStep === 0}
            onClick={goBackward}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white text-xs font-medium cursor-pointer min-h-[36px]"
          >
            <ChevronLeft className="w-4 h-4" />
            <span className="hidden sm:inline">{isId ? 'Sebelumnya' : 'Prev'}</span>
          </button>
          <span className="font-mono text-xs text-slate-300 tabular-nums px-1">
            {safeIdx + 1} / {slides.length}
          </span>
          <button
            type="button"
            data-testid="pro-next-btn"
            disabled={safeIdx >= slides.length - 1 && animStep >= timeline.totalClickSteps}
            onClick={goForward}
            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-35 text-white text-xs font-semibold cursor-pointer min-h-[36px]"
          >
            <span className="hidden sm:inline">{isId ? 'Berikutnya' : 'Next'}</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Blackout / Whiteout */}
        <div className="flex items-center gap-1 text-[11px]">
          <button
            type="button"
            data-testid="pro-overlay-black-btn"
            onClick={() => applyOverlayChange(screenOverlay === 'black' ? 'none' : 'black')}
            className={`px-2.5 py-1.5 rounded-md cursor-pointer min-h-[34px] ${
              screenOverlay === 'black'
                ? 'bg-blue-600 text-white font-semibold'
                : 'bg-white/10 hover:bg-white/20 text-slate-300'
            }`}
          >
            {isId ? 'Hitam (B)' : 'Black (B)'}
          </button>
          <button
            type="button"
            data-testid="pro-overlay-white-btn"
            onClick={() => applyOverlayChange(screenOverlay === 'white' ? 'none' : 'white')}
            className={`px-2.5 py-1.5 rounded-md cursor-pointer min-h-[34px] ${
              screenOverlay === 'white'
                ? 'bg-blue-600 text-white font-semibold'
                : 'bg-white/10 hover:bg-white/20 text-slate-300'
            }`}
          >
            {isId ? 'Putih (W)' : 'White (W)'}
          </button>
        </div>
      </div>

      {/* Dual-Screen Presenter & Screen Cast Hub Modal */}
      {castModalOpen && castSession && (
        <div
          data-testid="pro-cast-modal"
          onClick={() => setCastModalOpen(false)}
          className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-[#111520] border border-white/15 p-5 sm:p-6 space-y-5 shadow-2xl my-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <MonitorPlay className="w-4 h-4 text-blue-400" />
                  <span>{isId ? 'Mode Presenter 2 Layar & Screen Cast' : 'Dual-Screen Presenter & Cast'}</span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {isId
                    ? 'Tampilkan slide murni layar penuh di proyektor/TV, sementara kontrol, laser, pena, dan catatan tetap di perangkat Anda.'
                    : 'Project clean fullscreen slides on Screen 2 / TV while keeping controls, laser, pen, and notes on your device.'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal Cast"
                onClick={() => setCastModalOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Live Status Summary */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs">
              <div className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full ${
                    castConnStatus === 'connected'
                      ? 'bg-emerald-400'
                      : castConnStatus === 'local_only'
                      ? 'bg-blue-400'
                      : 'bg-amber-400 animate-pulse'
                  }`}
                />
                <span className="text-slate-200 font-medium">
                  {isId ? 'Layar Proyektor' : 'Audience Screens'}:{' '}
                  <strong className="font-mono text-white">{castPresence.audienceCount}</strong>
                  {' · '}
                  {isId ? 'Remote HP' : 'Mobile Remotes'}:{' '}
                  <strong className="font-mono text-white">{castPresence.remoteCount}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={stopCastSession}
                className="text-rose-300 hover:text-rose-200 font-medium cursor-pointer"
              >
                {isId ? 'Hentikan Cast' : 'Stop Casting'}
              </button>
            </div>

            {/* 3 Unified Mechanisms */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Mechanism 1 + 2: Second Monitor Window & Wireless Cast */}
              <div className="space-y-3 rounded-xl border border-white/10 bg-black/25 p-4">
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-blue-300">
                    {isId ? '1. Layar Proyektor / Monitor 2' : '1. Projector / Extended Screen'}
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {isId
                      ? 'Buka jendela khusus slide murni, geser ke layar proyektor (HDMI/Extended), lalu tekan Layar Penuh.'
                      : 'Open the clean audience window, drag it to your second display, and enter fullscreen.'}
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <a
                    href={audienceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="cast-open-audience-link"
                    onClick={() => {
                      setPresenterView(true);
                    }}
                    className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors min-h-[42px]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isId ? 'Buka Layar Proyektor (Layar 2)' : 'Open Audience Screen (Screen 2)'}</span>
                  </a>

                  <button
                    type="button"
                    data-testid="cast-copy-audience-url"
                    onClick={() => void handleCopyValue('audience', audienceUrl)}
                    className="inline-flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-medium cursor-pointer min-h-[38px]"
                  >
                    {copiedKey === 'audience' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedKey === 'audience'
                        ? isId
                          ? 'Tautan Layar 2 Disalin'
                          : 'Audience Link Copied'
                        : isId
                        ? 'Salin Tautan Layar 2'
                        : 'Copy Audience Link'}
                    </span>
                  </button>
                </div>

                {/* Mechanism 2: Wireless Web Presentation API */}
                <div className="pt-2.5 border-t border-white/10 space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    {isId ? '2. Cast Nirkabel (TV / Proyektor)' : '2. Wireless Cast (TV / Projector)'}
                  </h4>
                  <button
                    type="button"
                    data-testid="cast-wireless-btn"
                    onClick={() => void handleStartWirelessCast()}
                    className="inline-flex items-center justify-center gap-2 w-full py-2 px-3 rounded-xl border border-white/15 bg-white/5 hover:bg-white/15 text-white text-xs font-medium cursor-pointer min-h-[38px]"
                  >
                    <Cast className="w-3.5 h-3.5 text-blue-400" />
                    <span>
                      {isPresentationApiSupported()
                        ? isId
                          ? 'Cari Layar Nirkabel (Chromecast / Cast)'
                          : 'Cast to Wireless Display'
                        : isId
                        ? 'Gunakan PIN 6 Digit di Browser TV'
                        : 'Use 6-Digit PIN on Smart TV'}
                    </span>
                  </button>
                  {wirelessStatus && (
                    <p className="text-[11px] text-slate-400 leading-snug">{wirelessStatus}</p>
                  )}
                </div>

                {/* 6-Digit PIN Display for Smart TV / Second Device */}
                <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] text-slate-400">
                      {isId ? 'PIN Layar Proyektor (/present-stage)' : 'Projector PIN (/present-stage)'}
                    </p>
                    <p
                      data-testid="cast-pin-display"
                      className="font-mono text-xl font-bold tracking-[0.22em] text-white tabular-nums"
                    >
                      {castSession.pinCode}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyValue('pin', castSession.pinCode)}
                    className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-slate-200 cursor-pointer"
                  >
                    {copiedKey === 'pin' ? (isId ? 'Disalin' : 'Copied') : isId ? 'Salin PIN' : 'Copy PIN'}
                  </button>
                </div>
              </div>

              {/* Mechanism 3: Mobile Remote Control via QR Code */}
              <div className="space-y-3 rounded-xl border border-white/10 bg-black/25 p-4 flex flex-col justify-between">
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>{isId ? '3. Remote Kontrol HP' : '3. Mobile Remote Control'}</span>
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {isId
                      ? 'Pindai QR ini dengan kamera HP untuk mengendalikan slide, laser, coretan pena, layar hitam, dan catatan pembicara.'
                      : 'Scan this QR with your phone to control slides, laser, pen ink, blackout curtain, and read speaker notes.'}
                  </p>
                </div>

                <div className="flex flex-col items-center justify-center py-2">
                  {remoteQrDataUrl ? (
                    <div className="p-2.5 rounded-xl bg-white shadow-lg">
                      <img
                        src={remoteQrDataUrl}
                        alt={isId ? 'Kode QR Remote Presenter' : 'Presenter Remote QR Code'}
                        data-testid="cast-remote-qr-img"
                        className="w-40 h-40 block"
                      />
                    </div>
                  ) : (
                    <div className="w-40 h-40 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-xs text-slate-400">
                      {isId ? 'Membuat QR...' : 'Generating QR...'}
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <a
                    href={remoteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="cast-open-remote-link"
                    className="inline-flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-400/30 text-emerald-200 text-xs font-semibold min-h-[38px]"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>{isId ? 'Buka Remote Kontrol' : 'Open Remote Console'}</span>
                  </a>
                  <button
                    type="button"
                    data-testid="cast-copy-remote-url"
                    onClick={() => void handleCopyValue('remote', remoteUrl)}
                    className="inline-flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-medium cursor-pointer min-h-[38px]"
                  >
                    {copiedKey === 'remote' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedKey === 'remote'
                        ? isId
                          ? 'Tautan Remote Disalin'
                          : 'Remote Link Copied'
                        : isId
                        ? 'Salin Tautan Remote HP'
                        : 'Copy Mobile Remote Link'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Slide Overview Grid Modal (Proportional 16:9 Mini Previews) */}
      {gridOverviewOpen && (
        <div
          onClick={() => setGridOverviewOpen(false)}
          className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[84vh] overflow-y-auto rounded-2xl bg-[#13161C] border border-white/15 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                {isId ? 'Lompat ke Slide' : 'Jump to Slide'} ({slides.length})
              </h3>
              <button
                type="button"
                aria-label="Tutup daftar slide"
                onClick={() => setGridOverviewOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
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
                  className={`p-2 rounded-xl border text-left transition-colors cursor-pointer space-y-1.5 ${
                    idx === safeIdx
                      ? 'border-blue-500 bg-blue-500/20'
                      : 'border-white/10 bg-white/5 hover:border-white/30'
                  }`}
                >
                  <div className="rounded-md overflow-hidden border border-white/10 pointer-events-none">
                    <ScaledSlideViewport>
                      <SlideStageContent
                        title={title}
                        markdown={s.markdown}
                        slideIndex={idx}
                        totalSlides={slides.length}
                        data={data}
                        meta={data.slideMeta?.[idx]}
                        showSlideNumbers={false}
                        showFooter={false}
                      />
                    </ScaledSlideViewport>
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[11px]">
                    <span className="font-mono tabular-nums text-slate-400">#{idx + 1}</span>
                    <span className="truncate font-medium text-white">{s.title}</span>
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
