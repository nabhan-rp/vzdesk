import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  FileDown,
  Film,
  Grid,
  Hand,
  Image as ImageIcon,
  LayoutTemplate,
  MousePointer,
  Move3d,
  Pause,
  PenTool,
  Play,
  Plus,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getTemplatesForDocType } from '../../data/templatesGallery';
import type {
  CraftData,
  CraftPrimitive,
  CraftPrimitiveKind,
  DesignData,
  DesignLayer,
  DesignPhotoFilters,
  DeskDocument,
  DrawData,
  DrawShape,
  DrawShapeKind,
  Language,
  MotionData,
  MotionEasing,
  MotionTrack,
} from '../../types/desk';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import {
  applyMotionEasing,
  craftToAsciiStl,
  craftToPly,
  craftToWavefrontObj,
  downloadOdgFromSvg,
  exportMotionAsGif,
  exportMotionAsVideo,
  exportSvgElementAsRaster,
} from '../../utils/exportFormats';
import {
  compressUploadedImageFile,
  type NextGenImageTarget,
} from '../../utils/mediaCompressor';
import { isSafeDesignImageHref } from '../../utils/quantEngine';
import { formatStorageBytes } from '../../utils/storageMeter';
import type { PrintExportOptions } from '../../utils/pdfPrintEngine';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';

const COLOR_PALETTE = [
  '#2563EB',
  '#1D4ED8',
  '#059669',
  '#10B981',
  '#D97706',
  '#F59E0B',
  '#DC2626',
  '#E11D48',
  '#7C3AED',
  '#9333EA',
  '#0891B2',
  '#0F172A',
  '#475569',
  '#FFFFFF',
];

const LIGHT_FILL_PALETTE = [
  'none',
  '#EFF6FF',
  '#ECFDF5',
  '#FFFBEB',
  '#FEF2F2',
  '#F5F3FF',
  '#ECFEFF',
  '#F8FAFC',
  '#2563EB',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
  '#0F172A',
];

// ============================================================================
// 1. VZ DRAW (draw.vz.gay) — Vector & Freehand Brush Studio (draw.io / CorelDRAW style)
// ============================================================================
export function DrawEditor({
  doc,
  lang,
  onChangeDraw,
  onOpenPrintPreview,
}: {
  doc: DeskDocument;
  lang: Language;
  onChangeDraw: (data: DrawData) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}) {
  const data: DrawData = doc.drawData ?? {
    width: 840,
    height: 480,
    background: '#FFFFFF',
    showGrid: true,
    snapToGrid: false,
    shapes: [],
  };
  const [selectedId, setSelectedId] = useState<string>(data.shapes[0]?.id ?? '');
  const [tool, setTool] = useState<'select' | 'brush'>('select');
  const [brushColor, setBrushColor] = useState('#2563EB');
  const [brushWidth, setBrushWidth] = useState(3);
  const [dragging, setDragging] = useState<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origPoints?: { x: number; y: number }[];
  } | null>(null);
  const [drawingPathId, setDrawingPathId] = useState<string | null>(null);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const selected = data.shapes.find((s) => s.id === selectedId) ?? data.shapes[0] ?? null;

  const snap = (v: number) => (data.snapToGrid ? Math.round(v / 20) * 20 : Math.round(v));

  const getSvgPoint = (e: React.PointerEvent<SVGSVGElement | SVGGElement>) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / (rect.width || 1)) * data.width,
      y: ((e.clientY - rect.top) / (rect.height || 1)) * data.height,
    };
  };

  const addShape = (kind: DrawShapeKind) => {
    const idx = data.shapes.length;
    const isLineLike = kind === 'line' || kind === 'arrow';
    const next: DrawShape = {
      id: `sh-${Date.now().toString(36)}`,
      kind,
      x: snap(80 + ((idx * 36) % 380)),
      y: snap(70 + ((idx * 32) % 240)),
      w: isLineLike ? 150 : kind === 'star' ? 120 : 160,
      h: isLineLike ? 0 : kind === 'text' ? 36 : 110,
      stroke: brushColor,
      fill:
        isLineLike || kind === 'text'
          ? kind === 'text'
            ? '#0F172A'
            : 'none'
          : '#EFF6FF',
      strokeWidth: 2.5,
      opacity: 1,
      dash: 'solid',
      text:
        kind === 'text'
          ? 'VZ Vector'
          : kind === 'callout'
          ? 'Catatan Diagram'
          : undefined,
      fontSize: 16,
    };
    onChangeDraw({ ...data, shapes: [...data.shapes, next] });
    setSelectedId(next.id);
    setTool('select');
  };

  const updateShape = (id: string, patch: Partial<DrawShape>) => {
    onChangeDraw({
      ...data,
      shapes: data.shapes.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const duplicateSelected = () => {
    if (!selected) return;
    const copy: DrawShape = {
      ...selected,
      id: `sh-${Date.now().toString(36)}`,
      x: selected.x + 24,
      y: selected.y + 24,
      points: selected.points?.map((pt) => ({ x: pt.x + 24, y: pt.y + 24 })),
    };
    onChangeDraw({ ...data, shapes: [...data.shapes, copy] });
    setSelectedId(copy.id);
  };

  const moveLayer = (dir: -1 | 1) => {
    if (!selected) return;
    const idx = data.shapes.findIndex((s) => s.id === selected.id);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= data.shapes.length) return;
    const copy = [...data.shapes];
    const [item] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, item);
    onChangeDraw({ ...data, shapes: copy });
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (tool !== 'brush') return;
    const pt = getSvgPoint(e);
    const id = `path-${Date.now().toString(36)}`;
    const newPath: DrawShape = {
      id,
      kind: 'path',
      x: Math.round(pt.x),
      y: Math.round(pt.y),
      w: 1,
      h: 1,
      stroke: brushColor,
      fill: 'none',
      strokeWidth: brushWidth,
      opacity: 1,
      dash: 'solid',
      points: [{ x: Math.round(pt.x), y: Math.round(pt.y) }],
    };
    onChangeDraw({ ...data, shapes: [...data.shapes, newPath] });
    setDrawingPathId(id);
    setSelectedId(id);
  };

  const handleShapePointerDown = (e: React.PointerEvent<SVGGElement>, s: DrawShape) => {
    if (tool === 'brush') return;
    e.stopPropagation();
    const pt = getSvgPoint(e);
    setSelectedId(s.id);
    setDragging({
      id: s.id,
      startX: pt.x,
      startY: pt.y,
      origX: s.x,
      origY: s.y,
      origPoints: s.points ? s.points.map((p) => ({ ...p })) : undefined,
    });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = getSvgPoint(e);
    if (drawingPathId) {
      onChangeDraw({
        ...data,
        shapes: data.shapes.map((s) => {
          if (s.id !== drawingPathId) return s;
          const nextPts = [...(s.points || []), { x: Math.round(pt.x), y: Math.round(pt.y) }];
          const xs = nextPts.map((p) => p.x);
          const ys = nextPts.map((p) => p.y);
          const minX = Math.min(...xs);
          const minY = Math.min(...ys);
          return {
            ...s,
            x: minX,
            y: minY,
            w: Math.max(10, Math.max(...xs) - minX),
            h: Math.max(10, Math.max(...ys) - minY),
            points: nextPts,
          };
        }),
      });
      return;
    }

    if (dragging) {
      const dx = pt.x - dragging.startX;
      const dy = pt.y - dragging.startY;
      onChangeDraw({
        ...data,
        shapes: data.shapes.map((s) => {
          if (s.id !== dragging.id) return s;
          if (s.kind === 'path' && dragging.origPoints) {
            return {
              ...s,
              x: snap(dragging.origX + dx),
              y: snap(dragging.origY + dy),
              points: dragging.origPoints.map((p) => ({
                x: Math.round(p.x + dx),
                y: Math.round(p.y + dy),
              })),
            };
          }
          return {
            ...s,
            x: snap(dragging.origX + dx),
            y: snap(dragging.origY + dy),
          };
        }),
      });
    }
  };

  const handleCanvasPointerUp = () => {
    setDrawingPathId(null);
    setDragging(null);
  };

  const exportSvg = () => {
    if (!svgRef.current) return;
    const xml = new XMLSerializer().serializeToString(svgRef.current);
    downloadTextFile(slugifyFilename(doc.title, 'svg'), xml, 'image/svg+xml;charset=utf-8');
  };

  const dashArrayFor = (dash?: DrawShape['dash']) => {
    if (dash === 'dashed') return '8 5';
    if (dash === 'dotted') return '2 4';
    return undefined;
  };

  const renderVectorShape = (s: DrawShape) => {
    const dashArray = dashArrayFor(s.dash);
    const op = s.opacity ?? 1;

    if (s.kind === 'path' && s.points && s.points.length > 0) {
      const d = s.points
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
        .join(' ');
      return (
        <path
          d={d}
          fill="none"
          stroke={s.stroke}
          strokeWidth={s.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={dashArray}
          opacity={op}
        />
      );
    }

    if (s.kind === 'ellipse') {
      return (
        <ellipse
          cx={s.x + s.w / 2}
          cy={s.y + s.h / 2}
          rx={Math.max(4, s.w / 2)}
          ry={Math.max(4, s.h / 2)}
          fill={s.fill}
          stroke={s.stroke}
          strokeWidth={s.strokeWidth}
          strokeDasharray={dashArray}
          opacity={op}
        />
      );
    }

    if (s.kind === 'line' || s.kind === 'arrow') {
      return (
        <line
          x1={s.x}
          y1={s.y}
          x2={s.x + s.w}
          y2={s.y + s.h}
          stroke={s.stroke}
          strokeWidth={s.strokeWidth}
          strokeDasharray={dashArray}
          strokeLinecap="round"
          markerEnd={s.kind === 'arrow' ? 'url(#vzDrawArrow)' : undefined}
          opacity={op}
        />
      );
    }

    if (s.kind === 'diamond') {
      const cx = s.x + s.w / 2;
      const cy = s.y + s.h / 2;
      const pts = `${cx},${s.y} ${s.x + s.w},${cy} ${cx},${s.y + s.h} ${s.x},${cy}`;
      return (
        <polygon
          points={pts}
          fill={s.fill}
          stroke={s.stroke}
          strokeWidth={s.strokeWidth}
          strokeDasharray={dashArray}
          opacity={op}
        />
      );
    }

    if (s.kind === 'triangle') {
      const pts = `${s.x + s.w / 2},${s.y} ${s.x + s.w},${s.y + s.h} ${s.x},${s.y + s.h}`;
      return (
        <polygon
          points={pts}
          fill={s.fill}
          stroke={s.stroke}
          strokeWidth={s.strokeWidth}
          strokeDasharray={dashArray}
          opacity={op}
        />
      );
    }

    if (s.kind === 'star') {
      const cx = s.x + s.w / 2;
      const cy = s.y + s.h / 2;
      const outerR = Math.min(s.w, s.h) / 2;
      const innerR = outerR * 0.42;
      const pts: string[] = [];
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
      }
      return (
        <polygon
          points={pts.join(' ')}
          fill={s.fill}
          stroke={s.stroke}
          strokeWidth={s.strokeWidth}
          strokeDasharray={dashArray}
          opacity={op}
        />
      );
    }

    if (s.kind === 'callout') {
      const x = s.x;
      const y = s.y;
      const w = s.w;
      const h = s.h;
      const bh = Math.max(24, h - 22);
      const d = `M ${x + 12} ${y} H ${x + w - 12} Q ${x + w} ${y} ${x + w} ${y + 12} V ${
        y + bh - 12
      } Q ${x + w} ${y + bh} ${x + w - 12} ${y + bh} H ${x + 56} L ${x + 28} ${y + h} L ${
        x + 34
      } ${y + bh} H ${x + 12} Q ${x} ${y + bh} ${x} ${y + bh - 12} V ${y + 12} Q ${x} ${y} ${
        x + 12
      } ${y} Z`;
      return (
        <path
          d={d}
          fill={s.fill}
          stroke={s.stroke}
          strokeWidth={s.strokeWidth}
          strokeDasharray={dashArray}
          opacity={op}
        />
      );
    }

    if (s.kind === 'cylinder') {
      const rx = s.w / 2;
      const ry = Math.min(20, Math.max(8, s.h * 0.16));
      const cx = s.x + rx;
      return (
        <g opacity={op}>
          <path
            d={`M ${s.x} ${s.y + ry} V ${s.y + s.h - ry} A ${rx} ${ry} 0 0 0 ${
              s.x + s.w
            } ${s.y + s.h - ry} V ${s.y + ry} Z`}
            fill={s.fill}
            stroke={s.stroke}
            strokeWidth={s.strokeWidth}
          />
          <ellipse
            cx={cx}
            cy={s.y + ry}
            rx={rx}
            ry={ry}
            fill={s.fill}
            stroke={s.stroke}
            strokeWidth={s.strokeWidth}
          />
        </g>
      );
    }

    if (s.kind === 'text') {
      return (
        <text
          x={s.x}
          y={s.y + (s.fontSize || 18)}
          fill={s.fill === 'none' ? s.stroke : s.fill}
          fontSize={s.fontSize || 18}
          fontWeight="600"
          fontFamily="Plus Jakarta Sans, sans-serif"
          opacity={op}
        >
          {s.text || 'VZ Vector'}
        </text>
      );
    }

    return (
      <rect
        x={s.x}
        y={s.y}
        width={s.w}
        height={s.h}
        rx="10"
        fill={s.fill}
        stroke={s.stroke}
        strokeWidth={s.strokeWidth}
        strokeDasharray={dashArray}
        opacity={op}
      />
    );
  };

  return (
    <div className="flex flex-col min-h-[calc(100dvh-3.5rem)] lg:h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden">
      {/* Top Vector & Brush Studio Toolbar */}
      <div className="no-print px-3 sm:px-6 py-2 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] mobile-toolbar-scroll flex md:flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Mode Switch: Select vs Freehand Brush */}
          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B] mr-1 shrink-0">
            <button
              type="button"
              onClick={() => setTool('select')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                tool === 'select'
                  ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <MousePointer className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Geser / Pilih' : 'Select'}</span>
            </button>
            <button
              type="button"
              onClick={() => setTool('brush')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                tool === 'brush'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Kuas Bebas' : 'Freehand Brush'}</span>
            </button>
          </div>

          {/* Vector Shapes Palette */}
          {(
            [
              { kind: 'rect', label: 'Kotak' },
              { kind: 'ellipse', label: 'Elips' },
              { kind: 'diamond', label: 'Belah Ketupat' },
              { kind: 'triangle', label: 'Segitiga' },
              { kind: 'star', label: 'Bintang' },
              { kind: 'callout', label: 'Callout' },
              { kind: 'cylinder', label: 'Silinder' },
              { kind: 'arrow', label: 'Panah' },
              { kind: 'line', label: 'Garis' },
              { kind: 'text', label: 'Teks' },
            ] as const
          ).map((item) => (
            <button
              key={item.kind}
              type="button"
              onClick={() => addShape(item.kind)}
              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
            >
              + {item.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => onChangeDraw({ ...data, showGrid: !(data.showGrid ?? true) })}
            className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
              data.showGrid ?? true
                ? 'border-blue-500 text-blue-600 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-500/10'
                : 'border-slate-200 dark:border-[#232732] text-slate-500'
            }`}
            title="Toggle Grid"
          >
            <Grid className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setTemplatesModalOpen(true)}
            className="px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1 hover:bg-blue-100 dark:hover:bg-blue-500/20 cursor-pointer whitespace-nowrap"
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={exportSvg}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.svg</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportSvgElementAsRaster(
                svgRef.current,
                doc.title,
                'png',
                data.width * 2,
                data.height * 2,
                data.background
              )
            }
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>.png</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadOdgFromSvg(doc.title, svgRef.current, data.width, data.height)
            }
            className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>.odg (LibreOffice)</span>
          </button>
          <PrintExportButtons
            doc={doc}
            lang={lang}
            onOpenPrintPreview={onOpenPrintPreview}
          />
        </div>
      </div>

      {/* Quick Color Palette & Brush Strip */}
      <div className="no-print px-3 sm:px-6 py-1.5 bg-[#FAFAFA] dark:bg-[#0E1117] border-b border-slate-200 dark:border-[#232732] mobile-toolbar-scroll flex md:flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono text-[11px] text-slate-500 whitespace-nowrap">
            {lang === 'id' ? 'Palet Garis / Kuas:' : 'Stroke / Brush Palette:'}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            {COLOR_PALETTE.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => {
                  setBrushColor(hex);
                  if (selected) updateShape(selected.id, { stroke: hex });
                }}
                aria-label={`Stroke color ${hex}`}
                className={`w-5 h-5 rounded-md border transition-transform cursor-pointer shrink-0 ${
                  (selected?.stroke || brushColor) === hex
                    ? 'scale-110 ring-2 ring-blue-600 border-white'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <label className="flex items-center gap-1.5 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
            <span>{lang === 'id' ? 'Tebal Kuas:' : 'Width:'}</span>
            <input
              type="range"
              min="1"
              max="16"
              value={selected?.strokeWidth ?? brushWidth}
              onChange={(e) => {
                const w = Number(e.target.value);
                setBrushWidth(w);
                if (selected) updateShape(selected.id, { strokeWidth: w });
              }}
              className="w-20"
            />
            <span>{selected?.strokeWidth ?? brushWidth}px</span>
          </label>

          <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={Boolean(data.snapToGrid)}
              onChange={(e) => onChangeDraw({ ...data, snapToGrid: e.target.checked })}
            />
            <span>Snap Grid</span>
          </label>
        </div>
      </div>

      {/* Main Canvas + Right Vector Inspector */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_290px]">
        <div className="bg-[#F4F6F9] dark:bg-[#0B0D11] p-3 sm:p-6 flex items-center justify-center overflow-auto">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${data.width} ${data.height}`}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            onPointerLeave={handleCanvasPointerUp}
            className={`w-full max-w-[840px] rounded-xl border border-slate-200 dark:border-[#232732] shadow-xs select-none touch-none ${
              tool === 'brush' ? 'cursor-crosshair' : 'cursor-default'
            }`}
            style={{ backgroundColor: data.background }}
          >
            <defs>
              <pattern id="vzDrawGrid" width="20" height="20" patternUnits="userSpaceOnUse">
                <path
                  d="M 20 0 L 0 0 0 20"
                  fill="none"
                  stroke="rgba(148,163,184,0.22)"
                  strokeWidth="1"
                />
              </pattern>
              <marker
                id="vzDrawArrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563EB" />
              </marker>
            </defs>

            {(data.showGrid ?? true) && (
              <rect width={data.width} height={data.height} fill="url(#vzDrawGrid)" />
            )}

            {data.shapes.map((s) => {
              const isSel = selected?.id === s.id;
              return (
                <g
                  key={s.id}
                  onPointerDown={(e) => handleShapePointerDown(e, s)}
                  className={tool === 'select' ? 'cursor-move' : 'cursor-crosshair'}
                >
                  {renderVectorShape(s)}
                  {s.text && s.kind !== 'text' && (
                    <text
                      x={s.x + s.w / 2}
                      y={s.y + s.h / 2 + 5}
                      textAnchor="middle"
                      fill={s.stroke}
                      fontSize={s.fontSize || 14}
                      fontWeight="600"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                    >
                      {s.text}
                    </text>
                  )}
                  {isSel && tool === 'select' && (
                    <rect
                      x={s.x - 4}
                      y={s.y - 4}
                      width={Math.max(12, s.w) + 8}
                      height={Math.max(12, s.h) + 8}
                      fill="none"
                      stroke="#2563EB"
                      strokeWidth="1.5"
                      strokeDasharray="4 3"
                      pointerEvents="none"
                    />
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Right Vector & Fill Palette Inspector */}
        <aside className="no-print border-l border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-4 space-y-4 overflow-y-auto">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              {lang === 'id' ? 'Inspektor Vektor & Palet' : 'Vector & Palette Inspector'}
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              {data.shapes.length} {lang === 'id' ? 'elemen' : 'shapes'}
            </span>
          </div>

          {selected ? (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <label className="text-slate-500">
                  X
                  <input
                    type="number"
                    value={selected.x}
                    onChange={(e) => updateShape(selected.id, { x: Number(e.target.value) })}
                    className="mt-1 w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono"
                  />
                </label>
                <label className="text-slate-500">
                  Y
                  <input
                    type="number"
                    value={selected.y}
                    onChange={(e) => updateShape(selected.id, { y: Number(e.target.value) })}
                    className="mt-1 w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono"
                  />
                </label>
                <label className="text-slate-500">
                  W
                  <input
                    type="number"
                    value={selected.w}
                    onChange={(e) => updateShape(selected.id, { w: Number(e.target.value) })}
                    className="mt-1 w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono"
                  />
                </label>
                <label className="text-slate-500">
                  H
                  <input
                    type="number"
                    value={selected.h}
                    onChange={(e) => updateShape(selected.id, { h: Number(e.target.value) })}
                    className="mt-1 w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono"
                  />
                </label>
              </div>

              {selected.kind !== 'path' && (
                <label className="block text-slate-500">
                  {lang === 'id' ? 'Label / Teks Bentuk' : 'Shape Label / Text'}
                  <input
                    type="text"
                    value={selected.text ?? ''}
                    onChange={(e) => updateShape(selected.id, { text: e.target.value })}
                    placeholder={lang === 'id' ? 'Tulis label...' : 'Type label...'}
                    className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-white"
                  />
                </label>
              )}

              <div>
                <div className="text-slate-500 mb-1.5">
                  {lang === 'id' ? 'Palet Warna Isi (Fill)' : 'Fill Color Swatches'}
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {LIGHT_FILL_PALETTE.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateShape(selected.id, { fill: hex })}
                      className={`h-6 rounded border cursor-pointer flex items-center justify-center text-[9px] font-mono ${
                        selected.fill === hex
                          ? 'ring-2 ring-blue-600 border-blue-600'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                      style={{
                        backgroundColor: hex === 'none' ? 'transparent' : hex,
                      }}
                      title={hex}
                    >
                      {hex === 'none' ? '∅' : ''}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="text-slate-500">
                  Stroke Custom
                  <input
                    type="color"
                    value={selected.stroke.startsWith('#') ? selected.stroke : '#2563EB'}
                    onChange={(e) => updateShape(selected.id, { stroke: e.target.value })}
                    className="mt-1 w-full h-8 rounded cursor-pointer"
                  />
                </label>
                <label className="text-slate-500">
                  Fill Custom
                  <input
                    type="color"
                    value={selected.fill.startsWith('#') ? selected.fill : '#EFF6FF'}
                    onChange={(e) => updateShape(selected.id, { fill: e.target.value })}
                    className="mt-1 w-full h-8 rounded cursor-pointer"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="text-slate-500">
                  {lang === 'id' ? 'Gaya Garis' : 'Stroke Style'}
                  <select
                    value={selected.dash ?? 'solid'}
                    onChange={(e) =>
                      updateShape(selected.id, { dash: e.target.value as DrawShape['dash'] })
                    }
                    className="mt-1 w-full px-2 py-1.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11]"
                  >
                    <option value="solid">Solid</option>
                    <option value="dashed">Dashed</option>
                    <option value="dotted">Dotted</option>
                  </select>
                </label>
                <label className="text-slate-500">
                  Opasitas ({Math.round((selected.opacity ?? 1) * 100)}%)
                  <input
                    type="range"
                    min="0.15"
                    max="1"
                    step="0.05"
                    value={selected.opacity ?? 1}
                    onChange={(e) =>
                      updateShape(selected.id, { opacity: Number(e.target.value) })
                    }
                    className="mt-2 w-full"
                  />
                </label>
              </div>

              <div className="flex items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => moveLayer(-1)}
                  className="flex-1 py-1.5 px-2 rounded border border-slate-200 dark:border-[#232732] inline-flex items-center justify-center gap-1 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Mundur' : 'Back'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => moveLayer(1)}
                  className="flex-1 py-1.5 px-2 rounded border border-slate-200 dark:border-[#232732] inline-flex items-center justify-center gap-1 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Maju' : 'Front'}</span>
                </button>
                <button
                  type="button"
                  onClick={duplicateSelected}
                  className="py-1.5 px-2.5 rounded border border-slate-200 dark:border-[#232732] inline-flex items-center justify-center hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                  title="Duplikat"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  onChangeDraw({
                    ...data,
                    shapes: data.shapes.filter((s) => s.id !== selected.id),
                  })
                }
                className="w-full py-2 rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Hapus Bentuk' : 'Delete Shape'}</span>
              </button>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              {lang === 'id'
                ? 'Pilih bentuk atau aktifkan Kuas Bebas untuk menggambar di kanvas.'
                : 'Select a shape or switch to Freehand Brush to draw on the canvas.'}
            </p>
          )}
        </aside>
      </div>

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="draw"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={(tpl) => {
          if (tpl.payload.drawData) {
            onChangeDraw(tpl.payload.drawData);
            setSelectedId(tpl.payload.drawData.shapes[0]?.id ?? '');
          }
        }}
      />
    </div>
  );
}

// ============================================================================
// 2. VZ CRAFT (craft.vz.gay) — Interactive 3D Modeling Studio (Windows 3D Objects style)
// ============================================================================
export function CraftEditor({
  doc,
  lang,
  onChangeCraft,
  onOpenPrintPreview,
}: {
  doc: DeskDocument;
  lang: Language;
  onChangeCraft: (data: CraftData) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}) {
  const data: CraftData = doc.craftData ?? {
    yaw: 38,
    pitch: 24,
    zoom: 1,
    panX: 0,
    panY: 0,
    wireframe: false,
    shading: 'smooth',
    autoRotate: false,
    showAxes: true,
    primitives: [],
  };

  const [selectedId, setSelectedId] = useState<string>(data.primitives[0]?.id ?? '');
  const [navMode, setNavMode] = useState<'orbit' | 'pan'>('orbit');
  const [dragState, setDragState] = useState<{
    mode: 'orbit' | 'pan';
    startX: number;
    startY: number;
    origYaw: number;
    origPitch: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  const svg3dRef = useRef<SVGSVGElement | null>(null);
  const selected = data.primitives.find((p) => p.id === selectedId) ?? data.primitives[0] ?? null;
  const templates = getTemplatesForDocType('craft');
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);

  // Optional 360° Auto-Turntable loop
  useEffect(() => {
    if (!data.autoRotate) return;
    const id = window.setInterval(() => {
      onChangeCraft({
        ...data,
        yaw: (data.yaw + 2) % 360,
      });
    }, 55);
    return () => window.clearInterval(id);
  }, [data, onChangeCraft]);

  const addPrimitive = (kind: CraftPrimitiveKind) => {
    const p: CraftPrimitive = {
      id: `pr-${Date.now().toString(36)}`,
      name: `${kind.toUpperCase()} ${data.primitives.length + 1}`,
      kind,
      x: Number(((data.primitives.length % 3) - 1).toFixed(1)),
      y: 0.3,
      z: 0,
      sx: kind === 'plane' ? 2.6 : 1.3,
      sy: kind === 'plane' ? 0.15 : kind === 'torus' ? 0.55 : 1.3,
      sz: kind === 'plane' ? 2.6 : 1.3,
      rx: 0,
      ry: 0,
      rz: 0,
      color: COLOR_PALETTE[data.primitives.length % (COLOR_PALETTE.length - 2)],
    };
    onChangeCraft({ ...data, primitives: [...data.primitives, p] });
    setSelectedId(p.id);
  };

  const updatePrimitive = (id: string, patch: Partial<CraftPrimitive>) => {
    onChangeCraft({
      ...data,
      primitives: data.primitives.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    });
  };

  const duplicateSelected = () => {
    if (!selected) return;
    const copy: CraftPrimitive = {
      ...selected,
      id: `pr-${Date.now().toString(36)}`,
      name: `${selected.name} Copy`,
      x: Number((selected.x + 0.8).toFixed(2)),
      z: Number((selected.z + 0.5).toFixed(2)),
    };
    onChangeCraft({ ...data, primitives: [...data.primitives, copy] });
    setSelectedId(copy.id);
  };

  const yawRad = (data.yaw * Math.PI) / 180;
  const pitchRad = ((data.pitch ?? 24) * Math.PI) / 180;
  const zoom = data.zoom ?? 1;
  const panX = data.panX ?? 0;
  const panY = data.panY ?? 0;

  const project = (x: number, y: number, z: number) => {
    const rx = x * Math.cos(yawRad) - z * Math.sin(yawRad);
    const rz = x * Math.sin(yawRad) + z * Math.cos(yawRad);
    const ry = y * Math.cos(pitchRad) - rz * Math.sin(pitchRad);
    const depth = y * Math.sin(pitchRad) + rz * Math.cos(pitchRad);
    const scale = 60 * zoom;
    return {
      x: 380 + panX + rx * scale,
      y: 230 + panY - ry * scale,
      depth,
    };
  };

  const handleViewportPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const effectiveMode = e.shiftKey || e.button === 2 ? 'pan' : navMode;
    setDragState({
      mode: effectiveMode,
      startX: e.clientX,
      startY: e.clientY,
      origYaw: data.yaw,
      origPitch: data.pitch ?? 24,
      origPanX: data.panX ?? 0,
      origPanY: data.panY ?? 0,
    });
  };

  const handleViewportPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragState) return;
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    if (dragState.mode === 'pan') {
      onChangeCraft({
        ...data,
        panX: Math.round(dragState.origPanX + dx),
        panY: Math.round(dragState.origPanY + dy),
      });
    } else {
      const nextYaw = (dragState.origYaw + Math.round(dx * 0.65) + 360) % 360;
      const nextPitch = Math.max(-75, Math.min(75, Math.round(dragState.origPitch + dy * 0.45)));
      onChangeCraft({
        ...data,
        yaw: nextYaw,
        pitch: nextPitch,
      });
    }
  };

  const handleViewportPointerUp = () => {
    setDragState(null);
  };

  const handleViewportWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const nextZoom = Number(Math.max(0.45, Math.min(2.6, zoom * factor)).toFixed(2));
    onChangeCraft({ ...data, zoom: nextZoom });
  };

  // Depth-sort primitives back-to-front (painter's algorithm)
  const sortedPrimitives = [...data.primitives].sort((a, b) => {
    const pa = project(a.x, a.y, a.z);
    const pb = project(b.x, b.y, b.z);
    return pb.depth - pa.depth;
  });

  return (
    <div className="flex flex-col min-h-[calc(100dvh-3.5rem)] lg:h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden">
      {/* 3D Primitives, Windows 3D Presets & Multi-Format Export Toolbar */}
      <div className="no-print px-3 sm:px-6 py-2 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] mobile-toolbar-scroll flex md:flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B] mr-1 shrink-0">
            <button
              type="button"
              onClick={() => setNavMode('orbit')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                navMode === 'orbit'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Move3d className="w-3.5 h-3.5" />
              <span>Orbit 3D</span>
            </button>
            <button
              type="button"
              onClick={() => setNavMode('pan')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                navMode === 'pan'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Hand className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Geser (Pan)' : 'Pan'}</span>
            </button>
          </div>

          {(
            ['box', 'sphere', 'cylinder', 'cone', 'pyramid', 'torus', 'capsule', 'plane'] as CraftPrimitiveKind[]
          ).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => addPrimitive(k)}
              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer capitalize whitespace-nowrap"
            >
              + {k}
            </button>
          ))}

          {templates.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                if (tpl.payload.craftData) {
                  onChangeCraft(tpl.payload.craftData);
                  setSelectedId(tpl.payload.craftData.primitives[0]?.id ?? '');
                }
              }}
              className="px-2 py-1 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/60 dark:bg-blue-500/10 text-xs font-medium text-blue-700 dark:text-blue-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3" />
              <span>{tpl.name[lang].split(' ')[0]} 3D</span>
            </button>
          ))}

          <button
            type="button"
            onClick={() => setTemplatesModalOpen(true)}
            className="px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                slugifyFilename(doc.title, 'obj'),
                craftToWavefrontObj(doc.title, data),
                'text/plain;charset=utf-8'
              )
            }
            className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.obj</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                slugifyFilename(doc.title, 'stl'),
                craftToAsciiStl(doc.title, data),
                'model/stl;charset=utf-8'
              )
            }
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
            title="3D Print ASCII STL"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>.stl (3D Print)</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                slugifyFilename(doc.title, 'ply'),
                craftToPly(doc.title, data),
                'text/plain;charset=utf-8'
              )
            }
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>.ply</span>
          </button>
          <PrintExportButtons
            doc={doc}
            lang={lang}
            onOpenPrintPreview={onOpenPrintPreview}
          />
        </div>
      </div>

      {/* Camera Preset & Shading Control Strip */}
      <div className="no-print px-3 sm:px-6 py-1.5 bg-[#FAFAFA] dark:bg-[#0E1117] border-b border-slate-200 dark:border-[#232732] mobile-toolbar-scroll flex md:flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="hidden sm:inline font-mono text-[11px] text-slate-500">
            {lang === 'id'
              ? 'Geser kanvas untuk Orbit/Pan · Roda mouse untuk Zoom:'
              : 'Drag viewport to Orbit/Pan · Mouse wheel to Zoom:'}
          </span>
          {(
            [
              { label: 'Isometric', yaw: 38, pitch: 24 },
              { label: 'Front', yaw: 0, pitch: 5 },
              { label: 'Top', yaw: 0, pitch: 72 },
              { label: 'Side', yaw: 90, pitch: 10 },
            ] as const
          ).map((cam) => (
            <button
              key={cam.label}
              type="button"
              onClick={() =>
                onChangeCraft({ ...data, yaw: cam.yaw, pitch: cam.pitch, panX: 0, panY: 0 })
              }
              className="px-2 py-0.5 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-[11px] font-mono hover:border-blue-500 cursor-pointer"
            >
              {cam.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeCraft({ ...data, wireframe: !data.wireframe })}
            className={`px-2 py-0.5 rounded border text-[11px] cursor-pointer ${
              data.wireframe
                ? 'bg-blue-600 text-white border-blue-600'
                : 'border-slate-200 dark:border-[#232732]'
            }`}
          >
            Wireframe
          </button>
          <button
            type="button"
            onClick={() => onChangeCraft({ ...data, autoRotate: !data.autoRotate })}
            className={`px-2 py-0.5 rounded border text-[11px] cursor-pointer ${
              data.autoRotate
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'border-slate-200 dark:border-[#232732]'
            }`}
          >
            {lang === 'id' ? 'Putar 360°' : '360° Turntable'}
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeCraft({ ...data, zoom: Number(Math.max(0.5, zoom - 0.15).toFixed(2)) })
            }
            aria-label="Zoom out 3D"
            className="p-1 rounded border border-slate-200 dark:border-[#232732] cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px] tabular-nums">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() =>
              onChangeCraft({ ...data, zoom: Number(Math.min(2.5, zoom + 0.15).toFixed(2)) })
            }
            aria-label="Zoom in 3D"
            className="p-1 rounded border border-slate-200 dark:border-[#232732] cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeCraft({ ...data, yaw: 38, pitch: 24, zoom: 1, panX: 0, panY: 0 })
            }
            aria-label="Reset 3D view"
            className="p-1 rounded border border-slate-200 dark:border-[#232732] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 3D Interactive Stage + Right Object Inspector */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_290px]">
        <div className="bg-[#0B0D11] p-4 sm:p-6 flex flex-col items-center justify-center relative">
          <svg
            ref={svg3dRef}
            viewBox="0 0 760 440"
            onPointerDown={handleViewportPointerDown}
            onPointerMove={handleViewportPointerMove}
            onPointerUp={handleViewportPointerUp}
            onPointerCancel={handleViewportPointerUp}
            onPointerLeave={handleViewportPointerUp}
            onWheel={handleViewportWheel}
            className={`w-full max-w-[780px] rounded-xl bg-[#0F131A] border border-[#232732] select-none touch-none ${
              navMode === 'pan' ? 'cursor-grab active:cursor-grabbing' : 'cursor-move'
            }`}
          >
            {/* 3D Floor Grid */}
            {[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((g) => {
              const a = project(g, -1.3, -4);
              const b = project(g, -1.3, 4);
              const c = project(-4, -1.3, g);
              const d = project(4, -1.3, g);
              return (
                <g key={g} stroke="#1E293B" strokeWidth={g === 0 ? '1.5' : '1'}>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
                  <line x1={c.x} y1={c.y} x2={d.x} y2={d.y} />
                </g>
              );
            })}

            {/* X / Y / Z World Coordinate Axes Gizmo */}
            {(data.showAxes ?? true) &&
              (() => {
                const o = project(0, -1.3, 0);
                const ax = project(1.8, -1.3, 0);
                const ay = project(0, 0.5, 0);
                const az = project(0, -1.3, 1.8);
                return (
                  <g strokeWidth="2" opacity="0.8">
                    <line x1={o.x} y1={o.y} x2={ax.x} y2={ax.y} stroke="#EF4444" />
                    <line x1={o.x} y1={o.y} x2={ay.x} y2={ay.y} stroke="#10B981" />
                    <line x1={o.x} y1={o.y} x2={az.x} y2={az.y} stroke="#3B82F6" />
                  </g>
                );
              })()}

            {/* Render Sorted 3D Objects */}
            {sortedPrimitives.map((p) => {
              const isSel = selected?.id === p.id;
              const hx = p.sx / 2;
              const hy = p.sy / 2;
              const hz = p.sz / 2;
              const center = project(p.x, p.y, p.z);

              if (p.kind === 'sphere' || p.kind === 'torus' || p.kind === 'capsule') {
                const rx = Math.max(12, p.sx * 32 * zoom);
                const ry = Math.max(12, p.sy * 32 * zoom);
                return (
                  <g
                    key={p.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedId(p.id);
                    }}
                    className="cursor-pointer"
                  >
                    <ellipse
                      cx={center.x}
                      cy={center.y}
                      rx={rx}
                      ry={p.kind === 'torus' ? ry * 0.72 : ry}
                      fill={data.wireframe ? 'none' : p.color}
                      fillOpacity={data.wireframe ? 0 : 0.72}
                      stroke={isSel ? '#FACC15' : p.color}
                      strokeWidth={isSel ? 2.5 : 1.5}
                    />
                    {/* Geodesic latitude/longitude 3D wireframe rings */}
                    <ellipse
                      cx={center.x}
                      cy={center.y}
                      rx={rx}
                      ry={ry * 0.35}
                      fill="none"
                      stroke={isSel ? '#FACC15' : '#E2E8F0'}
                      strokeOpacity="0.45"
                      strokeWidth="1.2"
                    />
                    <ellipse
                      cx={center.x}
                      cy={center.y}
                      rx={rx * 0.38}
                      ry={p.kind === 'torus' ? ry * 0.32 : ry}
                      fill={p.kind === 'torus' ? '#0F131A' : 'none'}
                      stroke={isSel ? '#FACC15' : '#E2E8F0'}
                      strokeOpacity="0.45"
                      strokeWidth="1.2"
                    />
                  </g>
                );
              }

              if (p.kind === 'pyramid' || p.kind === 'cone') {
                const b0 = project(p.x - hx, p.y - hy, p.z - hz);
                const b1 = project(p.x + hx, p.y - hy, p.z - hz);
                const b2 = project(p.x + hx, p.y - hy, p.z + hz);
                const b3 = project(p.x - hx, p.y - hy, p.z + hz);
                const apex = project(p.x, p.y + hy, p.z);
                return (
                  <g
                    key={p.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedId(p.id);
                    }}
                    className="cursor-pointer"
                  >
                    <polygon
                      points={[b0, b1, b2, b3].map((v) => `${v.x},${v.y}`).join(' ')}
                      fill={data.wireframe ? 'none' : p.color}
                      fillOpacity={data.wireframe ? 0 : 0.35}
                      stroke={isSel ? '#FACC15' : p.color}
                      strokeWidth={isSel ? 2.4 : 1.4}
                    />
                    <polygon
                      points={[b0, b1, apex].map((v) => `${v.x},${v.y}`).join(' ')}
                      fill={data.wireframe ? 'none' : p.color}
                      fillOpacity={data.wireframe ? 0 : 0.65}
                      stroke={isSel ? '#FACC15' : p.color}
                      strokeWidth={isSel ? 2.4 : 1.4}
                    />
                    <polygon
                      points={[b1, b2, apex].map((v) => `${v.x},${v.y}`).join(' ')}
                      fill={data.wireframe ? 'none' : p.color}
                      fillOpacity={data.wireframe ? 0 : 0.52}
                      stroke={isSel ? '#FACC15' : p.color}
                      strokeWidth={isSel ? 2.4 : 1.4}
                    />
                  </g>
                );
              }

              // Box / Cylinder / Plane 8-vertex 3D projection
              const corners = [
                project(p.x - hx, p.y - hy, p.z - hz),
                project(p.x + hx, p.y - hy, p.z - hz),
                project(p.x + hx, p.y + hy, p.z - hz),
                project(p.x - hx, p.y + hy, p.z - hz),
                project(p.x - hx, p.y - hy, p.z + hz),
                project(p.x + hx, p.y - hy, p.z + hz),
                project(p.x + hx, p.y + hy, p.z + hz),
                project(p.x - hx, p.y + hy, p.z + hz),
              ];
              const poly = (idxs: number[]) =>
                idxs.map((i) => `${corners[i].x.toFixed(1)},${corners[i].y.toFixed(1)}`).join(' ');

              return (
                <g
                  key={p.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedId(p.id);
                  }}
                  className="cursor-pointer"
                >
                  <polygon
                    points={poly([0, 1, 2, 3])}
                    fill={data.wireframe ? 'none' : p.color}
                    fillOpacity={data.wireframe ? 0 : 0.42}
                    stroke={isSel ? '#FACC15' : p.color}
                    strokeWidth={isSel ? 2.4 : 1.4}
                  />
                  <polygon
                    points={poly([3, 2, 6, 7])}
                    fill={data.wireframe ? 'none' : p.color}
                    fillOpacity={data.wireframe ? 0 : 0.75}
                    stroke={isSel ? '#FACC15' : p.color}
                    strokeWidth={isSel ? 2.4 : 1.4}
                  />
                  <polygon
                    points={poly([4, 5, 6, 7])}
                    fill={data.wireframe ? 'none' : p.color}
                    fillOpacity={data.wireframe ? 0 : 0.58}
                    stroke={isSel ? '#FACC15' : p.color}
                    strokeWidth={isSel ? 2.4 : 1.4}
                  />
                  {[0, 1, 2, 3].map((i) => (
                    <line
                      key={i}
                      x1={corners[i].x}
                      y1={corners[i].y}
                      x2={corners[i + 4].x}
                      y2={corners[i + 4].y}
                      stroke={isSel ? '#FACC15' : p.color}
                      strokeWidth={isSel ? 2 : 1.2}
                    />
                  ))}
                </g>
              );
            })}
          </svg>

          <div className="mt-2 flex items-center justify-between w-full max-w-[780px] text-[11px] font-mono text-slate-400">
            <span>
              Yaw: {data.yaw}° · Pitch: {data.pitch ?? 24}° · Zoom: {Math.round(zoom * 100)}%
            </span>
            <span>
              {lang === 'id'
                ? 'Tips: Klik & geser untuk memutar 3D · Tahan Shift + geser untuk menggeser panggung'
                : 'Tip: Drag to orbit 3D · Shift + drag to pan stage'}
            </span>
          </div>
        </div>

        {/* Right 3D Object Inspector */}
        <aside className="no-print border-l border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-4 space-y-4 overflow-y-auto">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              {lang === 'id' ? 'Objek 3D' : '3D Objects'} ({data.primitives.length})
            </div>
            {selected && (
              <button
                type="button"
                onClick={duplicateSelected}
                className="px-2 py-1 rounded border border-slate-200 dark:border-[#232732] text-[11px] inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>Duplikat</span>
              </button>
            )}
          </div>

          {/* Object selector list */}
          <div className="flex flex-wrap gap-1">
            {data.primitives.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedId(p.id)}
                className={`px-2 py-1 rounded-md text-[11px] font-mono border cursor-pointer ${
                  selected?.id === p.id
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-400'
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>

          {selected && (
            <div className="space-y-3 text-xs">
              <input
                type="text"
                aria-label="3D object name"
                value={selected.name}
                onChange={(e) => updatePrimitive(selected.id, { name: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-medium"
              />
              <div className="grid grid-cols-3 gap-2">
                {(['x', 'y', 'z', 'sx', 'sy', 'sz'] as const).map((field) => (
                  <label key={field} className="text-slate-500 uppercase font-mono text-[10px]">
                    {field}
                    <input
                      type="number"
                      step="0.2"
                      value={selected[field]}
                      onChange={(e) =>
                        updatePrimitive(selected.id, { [field]: Number(e.target.value) })
                      }
                      className="mt-1 w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono text-xs"
                    />
                  </label>
                ))}
              </div>

              <div>
                <div className="text-slate-500 mb-1.5">Material Color</div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {COLOR_PALETTE.slice(0, 12).map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updatePrimitive(selected.id, { color: hex })}
                      className={`w-5 h-5 rounded-md border cursor-pointer ${
                        selected.color === hex ? 'ring-2 ring-blue-600' : 'border-slate-300'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <input
                  type="color"
                  value={selected.color}
                  onChange={(e) => updatePrimitive(selected.id, { color: e.target.value })}
                  className="w-full h-8 rounded cursor-pointer"
                />
              </div>

              <button
                type="button"
                onClick={() =>
                  onChangeCraft({
                    ...data,
                    primitives: data.primitives.filter((p) => p.id !== selected.id),
                  })
                }
                className="w-full py-2 rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Hapus Objek' : 'Delete Object'}</span>
              </button>
            </div>
          )}
        </aside>
      </div>

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="craft"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={(tpl) => {
          if (tpl.payload.craftData) {
            onChangeCraft(tpl.payload.craftData);
            setSelectedId(tpl.payload.craftData.primitives[0]?.id ?? '');
          }
        }}
      />
    </div>
  );
}

// ============================================================================
// 3. VZ DESIGN (design.vz.gay) — Canva & Adobe Online Style Graphic + Photo Studio
// ============================================================================
const DEFAULT_PHOTO_FILTERS: DesignPhotoFilters = {
  brightness: 100,
  contrast: 100,
  saturate: 100,
  grayscale: 0,
  sepia: 0,
  blur: 0,
  hueRotate: 0,
};

const CURATED_PHOTO_SVGS = [
  {
    label: 'Aurora Gradient',
    url:
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#2563EB"/><stop offset="50%" stop-color="#9333EA"/><stop offset="100%" stop-color="#10B981"/></linearGradient></defs><rect width="400" height="300" rx="18" fill="url(#a)"/><circle cx="310" cy="75" r="42" fill="#FDE047" opacity="0.9"/><path d="M0 220 L120 130 L230 210 L310 140 L400 210 L400 300 L0 300 Z" fill="#0F172A" opacity="0.5"/></svg>`
      ),
  },
  {
    label: 'Sunset Peaks',
    url:
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#F97316"/><stop offset="60%" stop-color="#E11D48"/><stop offset="100%" stop-color="#1E1B4B"/></linearGradient></defs><rect width="400" height="300" rx="18" fill="url(#b)"/><circle cx="200" cy="130" r="56" fill="#FEF08A" opacity="0.88"/><path d="M0 240 L100 150 L210 230 L300 140 L400 230 L400 300 L0 300 Z" fill="#090D16" opacity="0.7"/></svg>`
      ),
  },
];

export function DesignEditor({
  doc,
  lang,
  onChangeDesign,
  onOpenPrintPreview,
}: {
  doc: DeskDocument;
  lang: Language;
  onChangeDesign: (data: DesignData) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}) {
  const data: DesignData = doc.designData ?? {
    preset: '16:9',
    width: 800,
    height: 450,
    background: '#0F172A',
    layers: [],
  };
  const [selectedId, setSelectedId] = useState<string>(data.layers[0]?.id ?? '');
  const [draggingLayer, setDraggingLayer] = useState<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const svgDesignRef = useRef<SVGSVGElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const selected = data.layers.find((l) => l.id === selectedId) ?? data.layers[0] ?? null;
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [photoTargetFormat, setPhotoTargetFormat] = useState<NextGenImageTarget>('webp');
  const [photoSavingsBadge, setPhotoSavingsBadge] = useState<string | null>(null);

  const applyPreset = (preset: DesignData['preset']) => {
    const dims: Record<DesignData['preset'], { w: number; h: number }> = {
      '16:9': { w: 800, h: 450 },
      '1:1': { w: 600, h: 600 },
      a4: { w: 620, h: 877 },
      story: { w: 450, h: 800 },
      card: { w: 720, h: 420 },
    };
    const d = dims[preset];
    onChangeDesign({ ...data, preset, width: d.w, height: d.h });
  };

  const addLayer = (kind: DesignLayer['kind'], customImageUrl?: string) => {
    const l: DesignLayer = {
      id: `ly-${Date.now().toString(36)}`,
      name: `${kind.toUpperCase()} ${data.layers.length + 1}`,
      kind,
      x: 90,
      y: 90,
      w: kind === 'circle' ? 140 : kind === 'badge' ? 190 : kind === 'image' ? 260 : 320,
      h: kind === 'circle' ? 140 : kind === 'badge' ? 38 : kind === 'image' ? 200 : 110,
      fill:
        kind === 'text'
          ? '#FFFFFF'
          : kind === 'badge'
          ? '#2563EB'
          : kind === 'circle'
          ? '#10B981'
          : '#3B82F6',
      textColor: '#FFFFFF',
      text:
        kind === 'text'
          ? 'Headline Baru VZ Design'
          : kind === 'badge'
          ? 'LENCANA BARU'
          : undefined,
      fontSize: kind === 'badge' ? 13 : 28,
      fontFamily: 'display',
      fontWeight: 'bold',
      radius: kind === 'badge' ? 999 : 16,
      opacity: 1,
      imageUrl: kind === 'image' ? customImageUrl || CURATED_PHOTO_SVGS[0].url : undefined,
      filters: kind === 'image' ? { ...DEFAULT_PHOTO_FILTERS } : undefined,
    };
    onChangeDesign({ ...data, layers: [...data.layers, l] });
    setSelectedId(l.id);
  };

  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleUploadPhoto = async (file: File) => {
    setUploadError(null);
    setPhotoSavingsBadge(null);
    const res = await compressUploadedImageFile(file, photoTargetFormat);
    if (!res.ok) {
      setUploadError(res.error[lang]);
      return;
    }
    addLayer('image', res.dataUrl);
    setPhotoSavingsBadge(
      `${res.formatLabel}: ${formatStorageBytes(res.originalBytes)} → ${formatStorageBytes(
        res.compressedBytes
      )} (Hemat ${res.savedPercent}% R2/D1)`
    );
  };

  const updateLayer = (id: string, patch: Partial<DesignLayer>) => {
    onChangeDesign({
      ...data,
      layers: data.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    });
  };

  const updatePhotoFilter = (id: string, patch: Partial<DesignPhotoFilters>) => {
    const target = data.layers.find((l) => l.id === id);
    if (!target) return;
    const nextFilters = { ...(target.filters ?? DEFAULT_PHOTO_FILTERS), ...patch };
    updateLayer(id, { filters: nextFilters });
  };

  const getArtboardCoords = (e: React.PointerEvent<SVGSVGElement | SVGGElement>) => {
    const svg = svgDesignRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / (rect.width || 1)) * data.width,
      y: ((e.clientY - rect.top) / (rect.height || 1)) * data.height,
    };
  };

  const handleLayerPointerDown = (e: React.PointerEvent<SVGGElement>, layer: DesignLayer) => {
    e.stopPropagation();
    const pt = getArtboardCoords(e);
    setSelectedId(layer.id);
    setDraggingLayer({
      id: layer.id,
      startX: pt.x,
      startY: pt.y,
      origX: layer.x,
      origY: layer.y,
    });
  };

  const handleArtboardPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingLayer) return;
    const pt = getArtboardCoords(e);
    const nx = Math.round(draggingLayer.origX + (pt.x - draggingLayer.startX));
    const ny = Math.round(draggingLayer.origY + (pt.y - draggingLayer.startY));
    updateLayer(draggingLayer.id, { x: nx, y: ny });
  };

  const buildCssFilterString = (f?: DesignPhotoFilters) => {
    if (!f) return undefined;
    return `brightness(${f.brightness}%) contrast(${f.contrast}%) saturate(${f.saturate}%) grayscale(${f.grayscale}%) sepia(${f.sepia}%) blur(${f.blur}px) hue-rotate(${f.hueRotate}deg)`;
  };

  const exportSvg = () => {
    if (!svgDesignRef.current) return;
    const xml = new XMLSerializer().serializeToString(svgDesignRef.current);
    downloadTextFile(slugifyFilename(doc.title, 'svg'), xml, 'image/svg+xml;charset=utf-8');
  };

  return (
    <div className="flex flex-col min-h-[calc(100dvh-3.5rem)] lg:h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden">
      {/* Canva & Photo Studio Toolbar */}
      <div className="no-print px-3 sm:px-6 py-2 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] mobile-toolbar-scroll flex md:flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 shrink-0">
          {(['16:9', '1:1', 'story', 'a4', 'card'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => applyPreset(p)}
              className={`px-2 py-1 rounded-md text-xs font-mono uppercase cursor-pointer whitespace-nowrap ${
                data.preset === p
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-200 dark:border-[#232732]'
              }`}
            >
              {p}
            </button>
          ))}

          <button
            type="button"
            onClick={() => addLayer('text')}
            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            + Text
          </button>
          <button
            type="button"
            onClick={() => addLayer('badge')}
            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            + Badge
          </button>
          <button
            type="button"
            onClick={() => addLayer('rect')}
            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            + Card
          </button>
          <button
            type="button"
            onClick={() => addLayer('circle')}
            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            + Circle
          </button>
          <button
            type="button"
            onClick={() => addLayer('image')}
            className="px-2.5 py-1 rounded-lg border border-purple-200 dark:border-purple-500/30 bg-purple-50/70 dark:bg-purple-500/10 text-purple-800 dark:text-purple-200 text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>+ {lang === 'id' ? 'Foto & Filter' : 'Photo Layer'}</span>
          </button>

          <input
            ref={photoInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/avif,image/jxl,image/gif"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleUploadPhoto(file);
              e.target.value = '';
            }}
          />
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#232732] overflow-hidden">
            <select
              aria-label="Target kompresi gambar VZ Design"
              value={photoTargetFormat}
              onChange={(e) => setPhotoTargetFormat(e.target.value as NextGenImageTarget)}
              className="px-1.5 py-1 bg-[#FAFAFA] dark:bg-[#0B0D11] text-[11px] font-mono border-r border-slate-200 dark:border-[#232732]"
            >
              <option value="webp">WebP</option>
              <option value="avif">AVIF</option>
              <option value="jxl">JPEG XL</option>
            </select>
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="px-2.5 py-1 text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-blue-600" />
              <span>{lang === 'id' ? 'Unggah Foto (Hemat R2)' : 'Upload Photo (R2 Save)'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setTemplatesModalOpen(true)}
            className="px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
          </button>
        </div>

        {/* Multi-Format Export Buttons: PNG, JPG, WebP, SVG, ODG, PDF */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              exportSvgElementAsRaster(
                svgDesignRef.current,
                doc.title,
                'png',
                data.width * 2,
                data.height * 2,
                data.background
              )
            }
            className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>PNG</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportSvgElementAsRaster(
                svgDesignRef.current,
                doc.title,
                'jpg',
                data.width * 2,
                data.height * 2,
                data.background
              )
            }
            className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium cursor-pointer"
          >
            JPG
          </button>
          <button
            type="button"
            onClick={() =>
              exportSvgElementAsRaster(
                svgDesignRef.current,
                doc.title,
                'webp',
                data.width * 2,
                data.height * 2,
                data.background
              )
            }
            className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium cursor-pointer"
          >
            WebP
          </button>
          <button
            type="button"
            onClick={exportSvg}
            className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium cursor-pointer"
          >
            SVG
          </button>
          <button
            type="button"
            onClick={() =>
              downloadOdgFromSvg(doc.title, svgDesignRef.current, data.width, data.height)
            }
            className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium cursor-pointer"
          >
            .odg
          </button>
          <PrintExportButtons
            doc={doc}
            lang={lang}
            onOpenPrintPreview={onOpenPrintPreview}
          />
        </div>
      </div>

      {uploadError && (
        <div
          role="alert"
          className="no-print px-4 py-2 bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-3"
        >
          <span>{uploadError}</span>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-900/50 hover:bg-rose-200 dark:hover:bg-rose-800/60 font-medium cursor-pointer shrink-0"
          >
            {lang === 'id' ? 'Tutup' : 'Dismiss'}
          </button>
        </div>
      )}

      {photoSavingsBadge && (
        <div className="no-print px-4 py-1.5 bg-emerald-50 dark:bg-emerald-950/30 border-b border-emerald-200 dark:border-emerald-500/30 text-xs font-mono text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-3">
          <span>{photoSavingsBadge}</span>
          <button
            type="button"
            onClick={() => setPhotoSavingsBadge(null)}
            className="underline cursor-pointer"
          >
            OK
          </button>
        </div>
      )}

      {/* Main Artboard + Layer & Adobe-style Photo Filter Inspector */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_310px]">
        <div className="bg-[#F4F6F9] dark:bg-[#0B0D11] p-3 sm:p-8 flex items-center justify-center overflow-auto">
          <svg
            ref={svgDesignRef}
            viewBox={`0 0 ${data.width} ${data.height}`}
            onPointerMove={handleArtboardPointerMove}
            onPointerUp={() => setDraggingLayer(null)}
            onPointerCancel={() => setDraggingLayer(null)}
            onPointerLeave={() => setDraggingLayer(null)}
            className="max-w-[780px] max-h-[540px] w-full rounded-2xl shadow-lg border border-slate-200 dark:border-[#232732] select-none touch-none"
            style={{ backgroundColor: data.background }}
          >
            <rect width={data.width} height={data.height} fill={data.background} />

            {data.layers.map((l) => {
              const isSel = selected?.id === l.id;
              const fontStack =
                l.fontFamily === 'mono'
                  ? 'JetBrains Mono, monospace'
                  : l.fontFamily === 'serif'
                  ? 'Georgia, serif'
                  : 'Plus Jakarta Sans, sans-serif';

              return (
                <g
                  key={l.id}
                  onPointerDown={(e) => handleLayerPointerDown(e, l)}
                  className="cursor-move"
                >
                  {l.kind === 'text' ? (
                    <text
                      x={l.x}
                      y={l.y + (l.fontSize || 24)}
                      fill={l.textColor || l.fill}
                      fontSize={l.fontSize || 24}
                      fontWeight={l.fontWeight === 'normal' ? '400' : '700'}
                      fontFamily={fontStack}
                      opacity={l.opacity}
                    >
                      {l.text}
                    </text>
                  ) : l.kind === 'badge' ? (
                    <g opacity={l.opacity}>
                      <rect
                        x={l.x}
                        y={l.y}
                        width={l.w}
                        height={l.h}
                        rx={l.radius ?? 999}
                        fill={l.fill}
                      />
                      <text
                        x={l.x + l.w / 2}
                        y={l.y + l.h / 2 + (l.fontSize || 13) * 0.35}
                        textAnchor="middle"
                        fill={l.textColor || '#FFFFFF'}
                        fontSize={l.fontSize || 13}
                        fontWeight="700"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {l.text || l.name}
                      </text>
                    </g>
                  ) : l.kind === 'circle' ? (
                    <ellipse
                      cx={l.x + l.w / 2}
                      cy={l.y + l.h / 2}
                      rx={l.w / 2}
                      ry={l.h / 2}
                      fill={l.fill}
                      opacity={l.opacity}
                    />
                  ) : l.kind === 'image' && isSafeDesignImageHref(l.imageUrl) ? (
                    <image
                      href={l.imageUrl}
                      x={l.x}
                      y={l.y}
                      width={l.w}
                      height={l.h}
                      preserveAspectRatio="xMidYMid slice"
                      opacity={l.opacity}
                      style={{ filter: buildCssFilterString(l.filters) }}
                    />
                  ) : (
                    <rect
                      x={l.x}
                      y={l.y}
                      width={l.w}
                      height={l.h}
                      rx={l.radius || 0}
                      fill={l.fill}
                      opacity={l.opacity}
                    />
                  )}

                  {isSel && (
                    <rect
                      x={l.x - 4}
                      y={l.y - 4}
                      width={l.w + 8}
                      height={l.h + 8}
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth="1.5"
                      strokeDasharray="4 3"
                      pointerEvents="none"
                    />
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Right Layer & Photo Adjustment Inspector */}
        <aside className="no-print border-l border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-4 space-y-4 overflow-y-auto">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900 dark:text-white">Artboard BG</span>
            <div className="flex items-center gap-1.5">
              {['#0F172A', '#1E3A8A', '#064E3B', '#3B0764', '#FFFFFF', '#F8FAFC'].map((bg) => (
                <button
                  key={bg}
                  type="button"
                  onClick={() => onChangeDesign({ ...data, background: bg })}
                  className="w-5 h-5 rounded border border-slate-300 cursor-pointer"
                  style={{ backgroundColor: bg }}
                />
              ))}
              <input
                type="color"
                aria-label="Artboard background"
                value={data.background}
                onChange={(e) => onChangeDesign({ ...data, background: e.target.value })}
                className="w-7 h-6 rounded cursor-pointer"
              />
            </div>
          </div>

          <div className="space-y-1.5 max-h-36 overflow-y-auto">
            {data.layers.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setSelectedId(l.id)}
                className={`w-full text-left px-3 py-1.5 rounded-lg border text-xs flex items-center justify-between cursor-pointer ${
                  selected?.id === l.id
                    ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-500/10'
                    : 'border-slate-200 dark:border-[#232732]'
                }`}
              >
                <span className="font-medium truncate">{l.name}</span>
                <span className="font-mono text-[10px] text-slate-400 uppercase">{l.kind}</span>
              </button>
            ))}
          </div>

          {selected && (
            <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-[#232732] text-xs">
              {(selected.kind === 'text' || selected.kind === 'badge') && (
                <>
                  <input
                    type="text"
                    aria-label="Layer text"
                    value={selected.text ?? ''}
                    onChange={(e) => updateLayer(selected.id, { text: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-slate-500">
                      Font Size
                      <input
                        type="number"
                        value={selected.fontSize ?? 24}
                        onChange={(e) =>
                          updateLayer(selected.id, { fontSize: Number(e.target.value) })
                        }
                        className="mt-1 w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono"
                      />
                    </label>
                    <label className="text-slate-500">
                      Font Family
                      <select
                        value={selected.fontFamily ?? 'display'}
                        onChange={(e) =>
                          updateLayer(selected.id, {
                            fontFamily: e.target.value as DesignLayer['fontFamily'],
                          })
                        }
                        className="mt-1 w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11]"
                      >
                        <option value="display">Display</option>
                        <option value="sans">Sans</option>
                        <option value="serif">Serif</option>
                        <option value="mono">Mono</option>
                      </select>
                    </label>
                  </div>
                </>
              )}

              {/* Adobe Online Style Photo Filter Controls when an Image Layer is selected */}
              {selected.kind === 'image' && (
                <div className="p-3 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {lang === 'id' ? 'Filter & Penyesuaian Foto' : 'Photo Filters & Adjustments'}
                    </span>
                    <button
                      type="button"
                      onClick={() => updatePhotoFilter(selected.id, DEFAULT_PHOTO_FILTERS)}
                      className="text-[11px] text-blue-600 hover:underline cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>

                  {/* Quick Filter Presets */}
                  <div className="flex flex-wrap gap-1">
                    {[
                      { label: 'Vivid', patch: { brightness: 108, contrast: 115, saturate: 135, grayscale: 0, sepia: 0 } },
                      { label: 'Noir B&W', patch: { brightness: 105, contrast: 125, saturate: 0, grayscale: 100, sepia: 0 } },
                      { label: 'Vintage', patch: { brightness: 102, contrast: 95, saturate: 85, grayscale: 0, sepia: 55 } },
                      { label: 'Cinema', patch: { brightness: 98, contrast: 118, saturate: 110, hueRotate: 195 } },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          updatePhotoFilter(selected.id, {
                            ...DEFAULT_PHOTO_FILTERS,
                            ...preset.patch,
                          })
                        }
                        className="px-2 py-0.5 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-[10px] font-medium hover:border-blue-500 cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  {(
                    [
                      { key: 'brightness', label: 'Brightness', min: 50, max: 150, unit: '%' },
                      { key: 'contrast', label: 'Contrast', min: 50, max: 150, unit: '%' },
                      { key: 'saturate', label: 'Saturation', min: 0, max: 200, unit: '%' },
                      { key: 'grayscale', label: 'Grayscale', min: 0, max: 100, unit: '%' },
                      { key: 'sepia', label: 'Sepia', min: 0, max: 100, unit: '%' },
                      { key: 'blur', label: 'Blur', min: 0, max: 16, unit: 'px' },
                      { key: 'hueRotate', label: 'Hue Rotate', min: 0, max: 360, unit: '°' },
                    ] as const
                  ).map((slider) => {
                    const val = (selected.filters ?? DEFAULT_PHOTO_FILTERS)[slider.key];
                    return (
                      <label key={slider.key} className="block space-y-0.5">
                        <div className="flex justify-between text-[11px] font-mono text-slate-600 dark:text-slate-400">
                          <span>{slider.label}</span>
                          <span>
                            {val}
                            {slider.unit}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={slider.min}
                          max={slider.max}
                          value={val}
                          onChange={(e) =>
                            updatePhotoFilter(selected.id, {
                              [slider.key]: Number(e.target.value),
                            })
                          }
                          className="w-full"
                        />
                      </label>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <label className="text-slate-500">
                  X
                  <input
                    type="number"
                    value={selected.x}
                    onChange={(e) => updateLayer(selected.id, { x: Number(e.target.value) })}
                    className="mt-1 w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono"
                  />
                </label>
                <label className="text-slate-500">
                  Y
                  <input
                    type="number"
                    value={selected.y}
                    onChange={(e) => updateLayer(selected.id, { y: Number(e.target.value) })}
                    className="mt-1 w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono"
                  />
                </label>
                <label className="text-slate-500">
                  W
                  <input
                    type="number"
                    value={selected.w}
                    onChange={(e) => updateLayer(selected.id, { w: Number(e.target.value) })}
                    className="mt-1 w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono"
                  />
                </label>
                <label className="text-slate-500">
                  H
                  <input
                    type="number"
                    value={selected.h}
                    onChange={(e) => updateLayer(selected.id, { h: Number(e.target.value) })}
                    className="mt-1 w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono"
                  />
                </label>
              </div>

              {selected.kind !== 'image' && (
                <div>
                  <div className="text-slate-500 mb-1">Color Palette</div>
                  <div className="flex flex-wrap gap-1 mb-1.5">
                    {COLOR_PALETTE.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          updateLayer(selected.id, {
                            fill: hex,
                            textColor: selected.kind === 'text' ? hex : selected.textColor,
                          })
                        }
                        className="w-5 h-5 rounded border border-slate-300 cursor-pointer"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() =>
                  onChangeDesign({
                    ...data,
                    layers: data.layers.filter((l) => l.id !== selected.id),
                  })
                }
                className="w-full py-1.5 rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 text-xs font-medium cursor-pointer"
              >
                {lang === 'id' ? 'Hapus Layer' : 'Delete Layer'}
              </button>
            </div>
          )}
        </aside>
      </div>

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="design"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={(tpl) => {
          if (tpl.payload.designData) {
            onChangeDesign(tpl.payload.designData);
            setSelectedId(tpl.payload.designData.layers[0]?.id ?? '');
          }
        }}
      />
    </div>
  );
}

// ============================================================================
// 4. VZ MOTION (motion.vz.gay) — Keyframe Timeline Studio (GIF, MP4, MPEG, 3GP, WebM, SVG)
// ============================================================================
export function MotionEditor({
  doc,
  lang,
  onChangeMotion,
  onOpenPrintPreview,
}: {
  doc: DeskDocument;
  lang: Language;
  onChangeMotion: (data: MotionData) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}) {
  const data: MotionData = doc.motionData ?? {
    durationSec: 3,
    fps: 30,
    background: '#0B0D11',
    showMotionPath: true,
    tracks: [],
  };
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0); // 0..1
  const [selectedTrackId, setSelectedTrackId] = useState<string>(data.tracks[0]?.id ?? '');
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);

  const selectedTrack =
    data.tracks.find((tr) => tr.id === selectedTrackId) ?? data.tracks[0] ?? null;
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const start = performance.now() - progress * data.durationSec * 1000;
    const tick = (now: number) => {
      const elapsed = (now - start) / (data.durationSec * 1000);
      const next = elapsed % 1;
      setProgress(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, data.durationSec, progress]);

  const addTrack = (shape: MotionTrack['shape'] = 'circle') => {
    const tr: MotionTrack = {
      id: `tr-${Date.now().toString(36)}`,
      name: `${shape.toUpperCase()} ${data.tracks.length + 1}`,
      shape,
      text: shape === 'text' ? 'VZ MOTION' : undefined,
      color: COLOR_PALETTE[data.tracks.length % (COLOR_PALETTE.length - 3)],
      size: 46,
      easing: 'easeInOut',
      startX: 90,
      startY: 90 + data.tracks.length * 48,
      endX: 640,
      endY: 90 + data.tracks.length * 48,
      startScale: 0.85,
      endScale: 1.25,
      startRotate: 0,
      endRotate: 180,
      startOpacity: 0.85,
      endOpacity: 1,
    };
    onChangeMotion({ ...data, tracks: [...data.tracks, tr] });
    setSelectedTrackId(tr.id);
  };

  const updateTrack = (id: string, patch: Partial<MotionTrack>) => {
    onChangeMotion({
      ...data,
      tracks: data.tracks.map((tr) => (tr.id === id ? { ...tr, ...patch } : tr)),
    });
  };

  const exportAnimatedSvg = () => {
    const elems = data.tracks
      .map(
        (tr) => `
      <circle cx="${tr.startX}" cy="${tr.startY}" r="${tr.size / 2}" fill="${tr.color}">
        <animate attributeName="cx" from="${tr.startX}" to="${tr.endX}" dur="${data.durationSec}s" repeatCount="indefinite" />
        <animate attributeName="cy" from="${tr.startY}" to="${tr.endY}" dur="${data.durationSec}s" repeatCount="indefinite" />
      </circle>`
      )
      .join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 360"><rect width="760" height="360" fill="${data.background}"/>${elems}</svg>`;
    downloadTextFile(
      slugifyFilename(`${doc.title}-animated`, 'svg'),
      svg,
      'image/svg+xml;charset=utf-8'
    );
  };

  const handleVideoExport = async (fmt: 'mp4' | 'mpeg' | '3gp' | 'webm') => {
    setExportingFormat(fmt);
    try {
      await exportMotionAsVideo(doc.title, data, fmt);
    } finally {
      setExportingFormat(null);
    }
  };

  return (
    <div className="flex flex-col min-h-[calc(100dvh-3.5rem)] lg:h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden">
      {/* Top Playback, Shapes & Multi-Format Export Toolbar */}
      <div className="no-print px-3 sm:px-6 py-2 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] mobile-toolbar-scroll flex md:flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{playing ? 'Pause' : 'Play'}</span>
          </button>

          {(['circle', 'rect', 'pill', 'star', 'text'] as const).map((sh) => (
            <button
              key={sh}
              type="button"
              onClick={() => addTrack(sh)}
              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium inline-flex items-center gap-1 cursor-pointer capitalize whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              <span>{sh}</span>
            </button>
          ))}

          <button
            type="button"
            onClick={() => setTemplatesModalOpen(true)}
            className="px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
          </button>
        </div>

        {/* Multi-Format Export Buttons: .GIF, .MP4, .MPEG, .3GP, .WebM, .SVG */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => exportMotionAsGif(doc.title, data)}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            title="Ekspor Animasi GIF89a (.gif)"
          >
            <Film className="w-3.5 h-3.5" />
            <span>.gif</span>
          </button>

          {(['mp4', 'mpeg', '3gp', 'webm'] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              disabled={exportingFormat !== null}
              onClick={() => handleVideoExport(fmt)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-mono font-medium hover:bg-slate-100 dark:hover:bg-[#1C202B] disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
              title={`Ekspor Video .${fmt}`}
            >
              <Download className="w-3 h-3" />
              <span>{exportingFormat === fmt ? `Render .${fmt}...` : `.${fmt}`}</span>
            </button>
          ))}

          <button
            type="button"
            onClick={exportAnimatedSvg}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.svg</span>
          </button>
          <PrintExportButtons
            doc={doc}
            lang={lang}
            onOpenPrintPreview={onOpenPrintPreview}
          />
        </div>
      </div>

      {/* Stage + Timeline + Right Track Keyframe Inspector */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_290px]">
        <div className="p-4 sm:p-6 bg-[#0B0D11] flex flex-col gap-4 overflow-y-auto">
          <svg
            viewBox="0 0 760 360"
            className="w-full max-w-4xl mx-auto rounded-xl border border-[#232732]"
            style={{ backgroundColor: data.background }}
          >
            {/* Optional Motion Trajectory Guide Lines */}
            {(data.showMotionPath ?? true) &&
              data.tracks.map((tr) => (
                <g key={`path-${tr.id}`} opacity="0.4">
                  <line
                    x1={tr.startX}
                    y1={tr.startY}
                    x2={tr.endX}
                    y2={tr.endY}
                    stroke={tr.color}
                    strokeWidth="1.5"
                    strokeDasharray="4 4"
                  />
                  <circle cx={tr.startX} cy={tr.startY} r="4" fill={tr.color} />
                  <circle cx={tr.endX} cy={tr.endY} r="4" fill="none" stroke={tr.color} strokeWidth="2" />
                </g>
              ))}

            {data.tracks.map((tr) => {
              const eased = applyMotionEasing(progress, tr.easing || 'easeInOut');
              const x = tr.startX + (tr.endX - tr.startX) * eased;
              const y = tr.startY + (tr.endY - tr.startY) * eased;
              const sc = tr.startScale + (tr.endScale - tr.startScale) * eased;
              const rot = tr.startRotate + (tr.endRotate - tr.startRotate) * eased;
              const op = tr.startOpacity + (tr.endOpacity - tr.startOpacity) * eased;

              return (
                <g
                  key={tr.id}
                  onClick={() => setSelectedTrackId(tr.id)}
                  transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(${rot.toFixed(
                    1
                  )}) scale(${sc.toFixed(2)})`}
                  opacity={op}
                  className="cursor-pointer"
                >
                  {tr.shape === 'circle' ? (
                    <circle r={tr.size / 2} fill={tr.color} />
                  ) : tr.shape === 'pill' ? (
                    <rect
                      x={-tr.size}
                      y={-tr.size / 2}
                      width={tr.size * 2}
                      height={tr.size}
                      rx={tr.size / 2}
                      fill={tr.color}
                    />
                  ) : tr.shape === 'star' ? (
                    <polygon
                      points="-22,-6 -6,-6 0,-22 6,-6 22,-6 9,4 14,20 0,11 -14,20 -9,4"
                      fill={tr.color}
                    />
                  ) : tr.shape === 'text' ? (
                    <text
                      x="0"
                      y="6"
                      textAnchor="middle"
                      fill={tr.color}
                      fontSize="22"
                      fontWeight="700"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                    >
                      {tr.text || tr.name}
                    </text>
                  ) : (
                    <rect
                      x={-tr.size / 2}
                      y={-tr.size / 2}
                      width={tr.size}
                      height={tr.size}
                      rx="8"
                      fill={tr.color}
                    />
                  )}
                </g>
              );
            })}
          </svg>

          {/* Timeline Scrubber */}
          <div className="max-w-4xl w-full mx-auto p-3 sm:p-4 rounded-xl bg-[#13161C] border border-[#232732] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
              <span>
                Timeline ({(progress * data.durationSec).toFixed(2)}s / {data.durationSec}s · {data.fps} FPS)
              </span>
              <input
                type="range"
                aria-label="Timeline scrubber"
                min="0"
                max="1"
                step="0.01"
                value={progress}
                onChange={(e) => {
                  setPlaying(false);
                  setProgress(Number(e.target.value));
                }}
                className="w-full sm:w-60"
              />
            </div>

            <div className="space-y-1.5">
              {data.tracks.map((tr) => (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => setSelectedTrackId(tr.id)}
                  className={`w-full flex items-center justify-between gap-2 text-xs text-slate-300 bg-[#0B0D11] p-2 rounded-lg border cursor-pointer ${
                    selectedTrack?.id === tr.id ? 'border-blue-500' : 'border-[#232732]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 font-mono">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: tr.color }} />
                    <span>{tr.name}</span>
                  </span>
                  <span className="font-mono text-slate-500">
                    ({tr.startX},{tr.startY}) → ({tr.endX},{tr.endY}) · {tr.easing || 'easeInOut'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Track Keyframe & Easing Inspector */}
        <aside className="no-print border-l border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-4 space-y-3 overflow-y-auto text-xs">
          <div className="font-semibold text-slate-900 dark:text-white">
            {lang === 'id' ? 'Inspektor Keyframe & Easing' : 'Keyframe & Easing Inspector'}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="text-slate-500">
              {lang === 'id' ? 'Durasi (detik)' : 'Duration (sec)'}
              <input
                type="number"
                min="1"
                max="15"
                value={data.durationSec}
                onChange={(e) =>
                  onChangeMotion({ ...data, durationSec: Math.max(1, Number(e.target.value)) })
                }
                className="mt-1 w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono"
              />
            </label>
            <label className="text-slate-500">
              FPS
              <input
                type="number"
                min="12"
                max="60"
                value={data.fps}
                onChange={(e) =>
                  onChangeMotion({ ...data, fps: Math.max(12, Number(e.target.value)) })
                }
                className="mt-1 w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono"
              />
            </label>
          </div>

          {selectedTrack && (
            <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-[#232732]">
              <input
                type="text"
                value={selectedTrack.name}
                onChange={(e) => updateTrack(selectedTrack.id, { name: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-medium"
              />

              <label className="block text-slate-500">
                Easing Curve
                <select
                  value={selectedTrack.easing ?? 'easeInOut'}
                  onChange={(e) =>
                    updateTrack(selectedTrack.id, { easing: e.target.value as MotionEasing })
                  }
                  className="mt-1 w-full px-2 py-1.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11]"
                >
                  <option value="linear">Linear</option>
                  <option value="easeIn">Ease-In</option>
                  <option value="easeOut">Ease-Out</option>
                  <option value="easeInOut">Ease-In-Out</option>
                  <option value="bounce">Bounce</option>
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['startX', 'Start X'],
                    ['startY', 'Start Y'],
                    ['endX', 'End X'],
                    ['endY', 'End Y'],
                    ['startRotate', 'Start Rot°'],
                    ['endRotate', 'End Rot°'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="text-slate-500">
                    {label}
                    <input
                      type="number"
                      value={selectedTrack[key]}
                      onChange={(e) =>
                        updateTrack(selectedTrack.id, { [key]: Number(e.target.value) })
                      }
                      className="mt-1 w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono"
                    />
                  </label>
                ))}
              </div>

              <label className="block text-slate-500">
                Track Color
                <input
                  type="color"
                  value={selectedTrack.color}
                  onChange={(e) => updateTrack(selectedTrack.id, { color: e.target.value })}
                  className="mt-1 w-full h-8 rounded cursor-pointer"
                />
              </label>

              <button
                type="button"
                onClick={() =>
                  onChangeMotion({
                    ...data,
                    tracks: data.tracks.filter((t) => t.id !== selectedTrack.id),
                  })
                }
                className="w-full py-1.5 rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Hapus Track' : 'Delete Track'}</span>
              </button>
            </div>
          )}
        </aside>
      </div>

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="motion"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={(tpl) => {
          if (tpl.payload.motionData) {
            onChangeMotion(tpl.payload.motionData);
            setSelectedTrackId(tpl.payload.motionData.tracks[0]?.id ?? '');
          }
        }}
      />
    </div>
  );
}
