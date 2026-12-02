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
import { simplifyDrawPointsRDP } from '../../utils/storageTiering';
import type {
  CraftData,
  CraftFreeformPath,
  CraftPrimitive,
  CraftPrimitiveKind,
  DesignData,
  DesignLayer,
  DesignPhotoFilters,
  DeskDocument,
  DrawBrushStyle,
  DrawData,
  DrawShape,
  DrawShapeKind,
  Language,
  MotionData,
  MotionEasing,
  MotionTrack,
} from '../../types/desk';
import { loadCustomFonts, resolveFontFamilyCss } from '../../utils/customFonts';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import { transformTextCase } from '../../utils/hunspellEngine';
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
import { ColorPickerPopover } from '../ColorPickerPopover';
import { EditorRibbon } from '../EditorRibbon';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import { UniversalRichTextField, VisualTextStyleBar } from './UniversalRichTextField';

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
  documents = [],
  lang,
  onChangeDraw,
  onOpenPrintPreview,
}: {
  doc: DeskDocument;
  documents?: DeskDocument[];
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
  const [brushStyle, setBrushStyle] = useState<DrawBrushStyle>('pen');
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

  const importableDrawDocs = documents.filter(
    (d) =>
      d.id !== doc.id &&
      !d.deletedAt &&
      (d.type === 'flowcharts' || d.type === 'design' || d.type === 'sheets')
  );

  const handleImportDrawObjects = (sourceDocId: string) => {
    const src = importableDrawDocs.find((d) => d.id === sourceDocId);
    if (!src) return;
    const imported: DrawShape[] = [];
    const baseTs = Date.now().toString(36);

    if (src.type === 'flowcharts' && src.flowchartData?.nodes?.length) {
      src.flowchartData.nodes.slice(0, 12).forEach((n, idx) => {
        imported.push({
          id: `sh-fl-${baseTs}-${idx}`,
          kind:
            n.kind === 'decision'
              ? 'diamond'
              : n.kind === 'storage'
              ? 'cylinder'
              : n.kind === 'start'
              ? 'ellipse'
              : 'rect',
          x: Math.max(20, Math.min(data.width - 170, Math.round(n.x * 0.85))),
          y: Math.max(20, Math.min(data.height - 90, Math.round(n.y * 0.85))),
          w: 156,
          h: 64,
          stroke: n.kind === 'decision' ? '#D97706' : n.kind === 'storage' ? '#059669' : '#2563EB',
          fill: n.kind === 'decision' ? '#FFFBEB' : n.kind === 'storage' ? '#ECFDF5' : '#EFF6FF',
          strokeWidth: 2,
          opacity: 1,
          dash: 'solid',
          text: n.label.slice(0, 32),
          fontSize: 13,
        });
      });
    } else if (src.type === 'design' && src.designData?.layers?.length) {
      src.designData.layers.slice(0, 12).forEach((l, idx) => {
        imported.push({
          id: `sh-ds-${baseTs}-${idx}`,
          kind: l.kind === 'circle' ? 'ellipse' : l.kind === 'text' ? 'text' : 'rect',
          x: Math.max(20, Math.min(data.width - 140, Math.round(l.x * 0.85))),
          y: Math.max(20, Math.min(data.height - 80, Math.round(l.y * 0.85))),
          w: Math.max(48, Math.round(l.w * 0.8)),
          h: Math.max(32, Math.round(l.h * 0.8)),
          stroke: l.fill || '#2563EB',
          fill: l.kind === 'text' ? l.textColor || '#0F172A' : l.fill || '#EFF6FF',
          strokeWidth: 2,
          opacity: l.opacity ?? 1,
          dash: 'solid',
          text: l.text || l.name,
          fontSize: Math.min(20, l.fontSize || 14),
        });
      });
    } else if (src.type === 'sheets' && src.sheetData?.cells) {
      const rows = Math.min(src.sheetData.rows || 10, 8);
      for (let r = 1; r <= rows; r++) {
        const a = String(src.sheetData.cells[`A${r}`] ?? '').trim();
        const b = String(src.sheetData.cells[`B${r}`] ?? '').trim();
        if (!a && !b) continue;
        imported.push({
          id: `sh-sh-${baseTs}-${r}`,
          kind: 'rect',
          x: 40 + ((imported.length % 3) * 240),
          y: 48 + Math.floor(imported.length / 3) * 84,
          w: 215,
          h: 58,
          stroke: r === 1 ? '#1D4ED8' : '#059669',
          fill: r === 1 ? '#DBEAFE' : '#ECFDF5',
          strokeWidth: 2,
          opacity: 1,
          dash: 'solid',
          text: `${a}${b ? `: ${b}` : ''}`.slice(0, 34),
          fontSize: 13,
        });
        if (imported.length >= 9) break;
      }
    }

    if (imported.length > 0) {
      onChangeDraw({ ...data, shapes: [...data.shapes, ...imported] });
      setSelectedId(imported[0].id);
      setTool('select');
    }
  };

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
    if (brushStyle === 'fill') {
      onChangeDraw({ ...data, background: brushColor });
      return;
    }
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
      opacity: brushStyle === 'paintbrush' ? 0.7 : brushStyle === 'pencil' ? 0.85 : 1,
      dash: 'solid',
      brushStyle,
      points: [{ x: Math.round(pt.x), y: Math.round(pt.y) }],
    };
    onChangeDraw({ ...data, shapes: [...data.shapes, newPath] });
    setDrawingPathId(id);
    setSelectedId(id);
  };

  const handleShapePointerDown = (e: React.PointerEvent<SVGGElement>, s: DrawShape) => {
    if (tool === 'brush') {
      if (brushStyle === 'fill') {
        e.stopPropagation();
        updateShape(s.id, { fill: brushColor });
        setSelectedId(s.id);
      }
      return;
    }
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
    if (drawingPathId) {
      const finishedId = drawingPathId;
      const targetShape = data.shapes.find((s) => s.id === finishedId);
      if (targetShape && targetShape.kind === 'path' && targetShape.points && targetShape.points.length > 12) {
        const simplified = simplifyDrawPointsRDP(targetShape.points, 1.25);
        if (simplified.length < targetShape.points.length) {
          onChangeDraw({
            ...data,
            shapes: data.shapes.map((s) =>
              s.id === finishedId ? { ...s, points: simplified } : s
            ),
          });
        }
      }
    }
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
      const style = s.brushStyle ?? 'pen';
      const d = s.points
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
        .join(' ');

      if (style === 'particles_geo' || style === 'particles_flora' || style === 'particles_fauna') {
        const step = Math.max(2, Math.floor(s.points.length / 26));
        const r = Math.max(3, s.strokeWidth * 1.4);
        return (
          <g opacity={op}>
            <path
              d={d}
              fill="none"
              stroke={s.stroke}
              strokeWidth={Math.max(1, s.strokeWidth * 0.45)}
              strokeOpacity="0.35"
              strokeLinecap="round"
            />
            {s.points
              .filter((_, idx) => idx % step === 0)
              .map((p, idx) => {
                if (style === 'particles_geo') {
                  const rot = (idx * 27) % 90;
                  return (
                    <rect
                      key={idx}
                      x={p.x - r}
                      y={p.y - r}
                      width={r * 2}
                      height={r * 2}
                      fill={idx % 2 === 0 ? s.stroke : 'none'}
                      stroke={s.stroke}
                      strokeWidth="1.2"
                      transform={`rotate(${rot} ${p.x} ${p.y})`}
                    />
                  );
                }
                if (style === 'particles_flora') {
                  return (
                    <g key={idx} transform={`translate(${p.x}, ${p.y})`}>
                      {[0, 72, 144, 216, 288].map((ang) => {
                        const rad = (ang * Math.PI) / 180;
                        return (
                          <circle
                            key={ang}
                            cx={Math.cos(rad) * r * 0.75}
                            cy={Math.sin(rad) * r * 0.75}
                            r={r * 0.55}
                            fill={s.stroke}
                            fillOpacity="0.65"
                          />
                        );
                      })}
                      <circle cx={0} cy={0} r={r * 0.4} fill="#FDE047" />
                    </g>
                  );
                }
                return (
                  <g key={idx} transform={`translate(${p.x}, ${p.y})`}>
                    <ellipse cx={0} cy={r * 0.35} rx={r * 0.75} ry={r * 0.55} fill={s.stroke} />
                    <circle cx={-r * 0.7} cy={-r * 0.45} r={r * 0.35} fill={s.stroke} />
                    <circle cx={0} cy={-r * 0.75} r={r * 0.35} fill={s.stroke} />
                    <circle cx={r * 0.7} cy={-r * 0.45} r={r * 0.35} fill={s.stroke} />
                  </g>
                );
              })}
          </g>
        );
      }

      if (style === 'paintbrush') {
        return (
          <path
            d={d}
            fill="none"
            stroke={s.stroke}
            strokeWidth={Math.max(4, s.strokeWidth * 2.3)}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={Math.min(1, op * 0.65)}
          />
        );
      }

      if (style === 'pencil') {
        return (
          <path
            d={d}
            fill="none"
            stroke={s.stroke}
            strokeWidth={Math.max(1, s.strokeWidth * 0.75)}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="3 1.2"
            opacity={Math.min(1, op * 0.82)}
          />
        );
      }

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
      const fSize = s.fontSize || 18;
      const fFam = s.fontFamily ? resolveFontFamilyCss(s.fontFamily) : 'Plus Jakarta Sans, sans-serif';
      const anchor = s.align === 'center' ? 'middle' : s.align === 'right' ? 'end' : 'start';
      const tx = s.align === 'center' ? s.x + s.w / 2 : s.align === 'right' ? s.x + s.w : s.x;
      const deco = [
        s.underline ? 'underline' : '',
        s.strikethrough || s.doubleStrikethrough ? 'line-through' : '',
      ]
        .filter(Boolean)
        .join(' ');
      return (
        <g opacity={op}>
          {s.highlightColor && (
            <rect
              x={s.x - 4}
              y={s.y}
              width={Math.max(s.w, (s.text || 'VZ Vector').length * fSize * 0.62) + 8}
              height={fSize + 10}
              rx="4"
              fill={s.highlightColor}
              opacity="0.85"
            />
          )}
          <text
            x={tx}
            y={s.y + fSize}
            textAnchor={anchor}
            fill={s.textColor || (s.fill === 'none' ? s.stroke : s.fill)}
            fontSize={fSize}
            fontWeight={s.bold === false ? '400' : '700'}
            fontStyle={s.italic ? 'italic' : 'normal'}
            fontFamily={fFam}
            textDecoration={deco || undefined}
            style={s.doubleStrikethrough ? { textDecorationStyle: 'double' } : undefined}
          >
            {s.text || 'VZ Vector'}
          </text>
        </g>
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
      {/* Unified Grouped Tabbed Ribbon (VZ Draw) */}
      <EditorRibbon
        lang={lang}
        testIdPrefix="draw-ribbon"
        defaultTabId="home"
        rightSlot={
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {data.shapes.length} objek · {data.width}×{data.height}
          </span>
        }
        tabs={[
          {
            id: 'home',
            labelId: 'Beranda & Alat',
            labelEn: 'Home & Tools',
            content: (
              <>
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B] shrink-0">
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

                <button
                  type="button"
                  onClick={() => onChangeDraw({ ...data, showGrid: !(data.showGrid ?? true) })}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs cursor-pointer ${
                    data.showGrid ?? true
                      ? 'border-blue-500 text-blue-600 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-500/10'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-500'
                  }`}
                  title="Toggle Grid"
                >
                  <Grid className="w-3.5 h-3.5" />
                  <span>Grid</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTemplatesModalOpen(true)}
                  className="px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1 hover:bg-blue-100 dark:hover:bg-blue-500/20 cursor-pointer whitespace-nowrap"
                >
                  <LayoutTemplate className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
                </button>
              </>
            ),
          },
          {
            id: 'shapes',
            labelId: 'Bentuk & Impor',
            labelEn: 'Shapes & Import',
            content: (
              <>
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
                    className="px-2 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                  >
                    + {item.label}
                  </button>
                ))}

                {importableDrawDocs.length > 0 && (
                  <select
                    aria-label={lang === 'id' ? 'Impor lintas aplikasi ke Draw' : 'Cross-app import into Draw'}
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        handleImportDrawObjects(e.target.value);
                        e.target.value = '';
                      }
                    }}
                    className="px-2 py-1 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-medium cursor-pointer max-w-[180px]"
                  >
                    <option value="">
                      {lang === 'id' ? '↳ Impor Flow/Design/Sheets...' : '↳ Import Flow/Design/Sheets...'}
                    </option>
                    {importableDrawDocs.map((d) => (
                      <option key={d.id} value={d.id}>
                        [{d.type.toUpperCase()}] {d.title}
                      </option>
                    ))}
                  </select>
                )}
              </>
            ),
          },
          {
            id: 'export',
            labelId: 'Ekspor & Cetak',
            labelEn: 'Export & Print',
            content: (
              <>
                <button
                  type="button"
                  onClick={exportSvg}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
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
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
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
              </>
            ),
          },
        ]}
      />

      {/* Quick Color Palette & Brush Strip */}
      <div className="no-print px-3 sm:px-6 py-1.5 bg-[#FAFAFA] dark:bg-[#0E1117] border-b border-slate-200 dark:border-[#232732] mobile-toolbar-scroll flex md:flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1 pr-2 border-r border-slate-200 dark:border-[#232732]">
            {(
              [
                { id: 'pen', label: lang === 'id' ? 'Pena' : 'Pen' },
                { id: 'pencil', label: lang === 'id' ? 'Pensil' : 'Pencil' },
                { id: 'paintbrush', label: lang === 'id' ? 'Kuas Cat' : 'Brush' },
                { id: 'fill', label: lang === 'id' ? 'Isi Warna' : 'Fill' },
                { id: 'particles_geo', label: '◆ Geo' },
                { id: 'particles_flora', label: '✿ Flora' },
                { id: 'particles_fauna', label: '🐾 Fauna' },
              ] as { id: DrawBrushStyle; label: string }[]
            ).map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setBrushStyle(b.id);
                  setTool('brush');
                }}
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium border cursor-pointer whitespace-nowrap ${
                  tool === 'brush' && brushStyle === b.id
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300 hover:border-blue-400'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>

          <ColorPickerPopover
            value={selected?.stroke || brushColor}
            onChange={(hex) => {
              setBrushColor(hex);
              if (selected) updateShape(selected.id, { stroke: hex });
            }}
            label={lang === 'id' ? 'Warna Kuas' : 'Brush Color'}
            compact
          />

          <div className="flex items-center gap-1 shrink-0">
            {COLOR_PALETTE.slice(0, 10).map((hex) => (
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
                    <g>
                      {s.highlightColor && (
                        <rect
                          x={s.x + 8}
                          y={s.y + s.h / 2 - (s.fontSize || 14) * 0.65}
                          width={Math.max(24, s.w - 16)}
                          height={(s.fontSize || 14) + 8}
                          rx="4"
                          fill={s.highlightColor}
                          opacity="0.8"
                        />
                      )}
                      <text
                        x={
                          s.align === 'left'
                            ? s.x + 12
                            : s.align === 'right'
                            ? s.x + s.w - 12
                            : s.x + s.w / 2
                        }
                        y={s.y + s.h / 2 + 5}
                        textAnchor={
                          s.align === 'left' ? 'start' : s.align === 'right' ? 'end' : 'middle'
                        }
                        fill={s.textColor || s.stroke}
                        fontSize={s.fontSize || 14}
                        fontWeight={s.bold === false ? '400' : '700'}
                        fontStyle={s.italic ? 'italic' : 'normal'}
                        fontFamily={
                          s.fontFamily
                            ? resolveFontFamilyCss(s.fontFamily)
                            : 'Plus Jakarta Sans, sans-serif'
                        }
                        textDecoration={
                          [
                            s.underline ? 'underline' : '',
                            s.strikethrough || s.doubleStrikethrough ? 'line-through' : '',
                          ]
                            .filter(Boolean)
                            .join(' ') || undefined
                        }
                        style={s.doubleStrikethrough ? { textDecorationStyle: 'double' } : undefined}
                      >
                        {s.text}
                      </text>
                    </g>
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
                <div className="space-y-2">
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
                  {(selected.kind === 'text' || Boolean(selected.text)) && (
                    <VisualTextStyleBar
                      lang={lang}
                      label={lang === 'id' ? 'Tipografi Teks' : 'Text Typography'}
                      styleValue={{
                        fontFamily: selected.fontFamily || 'jakarta',
                        fontSize: selected.fontSize || (selected.kind === 'text' ? 18 : 14),
                        bold: selected.bold !== false,
                        italic: selected.italic,
                        underline: selected.underline,
                        strikethrough: selected.strikethrough,
                        doubleStrikethrough: selected.doubleStrikethrough,
                        textColor: selected.textColor || (selected.fill === 'none' ? selected.stroke : selected.fill),
                        highlightColor: selected.highlightColor || '',
                        align: selected.align || (selected.kind === 'text' ? 'left' : 'center'),
                      }}
                      onChangeStyle={(patch) => updateShape(selected.id, patch)}
                      onTransformCase={(mode) =>
                        updateShape(selected.id, {
                          text: transformTextCase(selected.text || '', mode),
                        })
                      }
                      onClearFormat={() =>
                        updateShape(selected.id, {
                          fontFamily: undefined,
                          fontSize: selected.kind === 'text' ? 18 : 14,
                          bold: undefined,
                          italic: false,
                          underline: false,
                          strikethrough: false,
                          doubleStrikethrough: false,
                          textColor: undefined,
                          highlightColor: undefined,
                          align: undefined,
                        })
                      }
                      showInlineBar={true}
                      showContextualPopup={selected.kind === 'text'}
                      anchorLabel={selected.text || 'Teks'}
                    />
                  )}
                </div>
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
  documents = [],
  lang,
  onChangeCraft,
  onOpenPrintPreview,
}: {
  doc: DeskDocument;
  documents?: DeskDocument[];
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
  const [navMode, setNavMode] = useState<'orbit' | 'pan' | 'freeform'>('orbit');
  const [activePathId, setActivePathId] = useState<string>(data.freeformPaths?.[0]?.id ?? '');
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
  const freeformPaths = data.freeformPaths ?? [];
  const activeFreeform =
    freeformPaths.find((fp) => fp.id === activePathId) ?? freeformPaths[0] ?? null;
  const templates = getTemplatesForDocType('craft');
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);

  const importableCraftDocs = documents.filter(
    (d) =>
      d.id !== doc.id &&
      !d.deletedAt &&
      (d.type === 'draw' || d.type === 'flowcharts' || d.type === 'design')
  );

  const handleImportCraftFromDoc = (sourceDocId: string) => {
    const src = importableCraftDocs.find((d) => d.id === sourceDocId);
    if (!src) return;
    const baseTs = Date.now().toString(36);
    const imported: CraftPrimitive[] = [];

    if (src.type === 'draw' && src.drawData?.shapes?.length) {
      src.drawData.shapes.slice(0, 10).forEach((s, idx) => {
        const kind: CraftPrimitiveKind =
          s.kind === 'ellipse'
            ? 'sphere'
            : s.kind === 'cylinder'
            ? 'cylinder'
            : s.kind === 'triangle'
            ? 'pyramid'
            : s.kind === 'diamond'
            ? 'cone'
            : 'box';
        imported.push({
          id: `pr-dr-${baseTs}-${idx}`,
          name: (s.text || `Draw ${s.kind} ${idx + 1}`).slice(0, 28),
          kind,
          x: Number((((s.x / Math.max(1, src.drawData?.width || 840)) - 0.5) * 4.5).toFixed(2)),
          y: Number((0.2 + (idx % 3) * 0.4).toFixed(2)),
          z: Number((((s.y / Math.max(1, src.drawData?.height || 480)) - 0.5) * 4.0).toFixed(2)),
          sx: Math.max(0.5, Math.min(2.2, Number((s.w / 140).toFixed(2)))),
          sy: Math.max(0.5, Math.min(2.0, Number((s.h / 110).toFixed(2)))),
          sz: 0.9,
          color: s.stroke && s.stroke.startsWith('#') ? s.stroke : '#3B82F6',
        });
      });
    } else if (src.type === 'flowcharts' && src.flowchartData?.nodes?.length) {
      src.flowchartData.nodes.slice(0, 10).forEach((n, idx) => {
        const kind: CraftPrimitiveKind =
          n.kind === 'decision'
            ? 'pyramid'
            : n.kind === 'storage'
            ? 'cylinder'
            : n.kind === 'start'
            ? 'sphere'
            : 'box';
        imported.push({
          id: `pr-fl-${baseTs}-${idx}`,
          name: n.label.slice(0, 28),
          kind,
          x: Number((((idx % 4) - 1.5) * 1.35).toFixed(2)),
          y: 0.3,
          z: Number((Math.floor(idx / 4) * 1.4 - 0.7).toFixed(2)),
          sx: 1.0,
          sy: 0.85,
          sz: 0.9,
          color: n.kind === 'decision' ? '#F59E0B' : n.kind === 'storage' ? '#10B981' : '#3B82F6',
        });
      });
    } else if (src.type === 'design' && src.designData?.layers?.length) {
      src.designData.layers.slice(0, 8).forEach((l, idx) => {
        imported.push({
          id: `pr-ds-${baseTs}-${idx}`,
          name: (l.text || l.name).slice(0, 28),
          kind: l.kind === 'circle' ? 'sphere' : l.kind === 'badge' ? 'capsule' : 'box',
          x: Number((((idx % 4) - 1.5) * 1.3).toFixed(2)),
          y: 0.35,
          z: Number((Math.floor(idx / 4) * 1.3 - 0.5).toFixed(2)),
          sx: 1.1,
          sy: 0.7,
          sz: 0.6,
          color: l.fill && l.fill.startsWith('#') ? l.fill : '#7C3AED',
        });
      });
    }

    if (imported.length > 0) {
      onChangeCraft({ ...data, primitives: [...data.primitives, ...imported] });
      setSelectedId(imported[0].id);
    }
  };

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

  const addFreeformPath = () => {
    const next: CraftFreeformPath = {
      id: `fp-${Date.now().toString(36)}`,
      name: `Poligon 3D ${freeformPaths.length + 1}`,
      color: COLOR_PALETTE[freeformPaths.length % (COLOR_PALETTE.length - 2)],
      closed: false,
      points: [],
    };
    onChangeCraft({ ...data, freeformPaths: [...freeformPaths, next] });
    setActivePathId(next.id);
    setNavMode('freeform');
  };

  const toggleActiveFreeformClosed = () => {
    if (!activeFreeform) return;
    onChangeCraft({
      ...data,
      freeformPaths: freeformPaths.map((fp) =>
        fp.id === activeFreeform.id ? { ...fp, closed: !fp.closed } : fp
      ),
    });
  };

  const deleteActiveFreeform = () => {
    if (!activeFreeform) return;
    const remaining = freeformPaths.filter((fp) => fp.id !== activeFreeform.id);
    onChangeCraft({ ...data, freeformPaths: remaining });
    setActivePathId(remaining[0]?.id ?? '');
  };

  const handleViewportPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (navMode === 'freeform' && !e.shiftKey && e.button === 0) {
      const svg = svg3dRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const sx = ((e.clientX - rect.left) / (rect.width || 1)) * 760;
      const sy = ((e.clientY - rect.top) / (rect.height || 1)) * 440;
      const scale = 60 * zoom;
      const rx = (sx - (380 + panX)) / scale;
      const ry = (230 + panY - sy) / scale;
      const sinP = Math.abs(Math.sin(pitchRad)) < 0.15 ? 0.35 : Math.sin(pitchRad);
      const rz = -ry / sinP;
      const wx = Number((rx * Math.cos(-yawRad) - rz * Math.sin(-yawRad)).toFixed(2));
      const wz = Number((rx * Math.sin(-yawRad) + rz * Math.cos(-yawRad)).toFixed(2));
      const pt = { x: Math.max(-5, Math.min(5, wx)), y: -0.4, z: Math.max(-5, Math.min(5, wz)) };

      if (!activeFreeform) {
        const created: CraftFreeformPath = {
          id: `fp-${Date.now().toString(36)}`,
          name: `Poligon 3D ${freeformPaths.length + 1}`,
          color: '#38BDF8',
          closed: false,
          points: [pt],
        };
        onChangeCraft({ ...data, freeformPaths: [...freeformPaths, created] });
        setActivePathId(created.id);
      } else {
        onChangeCraft({
          ...data,
          freeformPaths: freeformPaths.map((fp) =>
            fp.id === activeFreeform.id ? { ...fp, points: [...fp.points, pt] } : fp
          ),
        });
      }
      return;
    }

    const effectiveMode: 'orbit' | 'pan' = e.shiftKey || e.button === 2 || navMode === 'pan' ? 'pan' : 'orbit';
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
      {/* Unified Grouped Tabbed Ribbon (VZ Craft 3D) */}
      <EditorRibbon
        lang={lang}
        testIdPrefix="craft-ribbon"
        defaultTabId="home"
        rightSlot={
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {data.primitives.length} mesh 3D
          </span>
        }
        tabs={[
          {
            id: 'home',
            labelId: 'Beranda & Navigasi',
            labelEn: 'Home & Navigation',
            content: (
              <>
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B] shrink-0">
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
                  <button
                    type="button"
                    onClick={() => setNavMode('freeform')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                      navMode === 'freeform'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <PenTool className="w-3.5 h-3.5" />
                    <span>{lang === 'id' ? 'Titik/Poligon Bebas' : 'Freeform Mesh'}</span>
                  </button>
                </div>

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
              </>
            ),
          },
          {
            id: 'objects',
            labelId: 'Objek 3D & Ekstrusi',
            labelEn: '3D Objects & Extrude',
            content: (
              <>
                {(
                  ['box', 'sphere', 'cylinder', 'cone', 'pyramid', 'torus', 'capsule', 'plane'] as CraftPrimitiveKind[]
                ).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => addPrimitive(k)}
                    className="px-2 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer capitalize whitespace-nowrap"
                  >
                    + {k}
                  </button>
                ))}

                {importableCraftDocs.length > 0 && (
                  <select
                    aria-label={lang === 'id' ? 'Ekstrusi 2D lintas aplikasi ke 3D' : 'Extrude 2D cross-app into 3D'}
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        handleImportCraftFromDoc(e.target.value);
                        e.target.value = '';
                      }
                    }}
                    className="px-2 py-1 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-medium cursor-pointer max-w-[185px]"
                  >
                    <option value="">
                      {lang === 'id' ? '↳ Ekstrusi Draw/Flow/Design...' : '↳ Extrude Draw/Flow/Design...'}
                    </option>
                    {importableCraftDocs.map((d) => (
                      <option key={d.id} value={d.id}>
                        [{d.type.toUpperCase()}] {d.title}
                      </option>
                    ))}
                  </select>
                )}
              </>
            ),
          },
          {
            id: 'export',
            labelId: 'Ekspor 3D & Cetak',
            labelEn: '3D Export & Print',
            content: (
              <>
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
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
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
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>.ply</span>
                </button>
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
          {navMode === 'freeform' && (
            <div className="inline-flex items-center gap-1 pl-2 ml-1 border-l border-slate-200 dark:border-[#232732]">
              <button
                type="button"
                onClick={addFreeformPath}
                className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-medium cursor-pointer"
              >
                + {lang === 'id' ? 'Jalur Baru' : 'New Path'}
              </button>
              {activeFreeform && (
                <>
                  <button
                    type="button"
                    onClick={toggleActiveFreeformClosed}
                    className="px-2 py-0.5 rounded border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[11px] cursor-pointer"
                  >
                    {activeFreeform.closed
                      ? lang === 'id'
                        ? 'Buka Poligon'
                        : 'Open Polygon'
                      : lang === 'id'
                      ? 'Tutup Poligon'
                      : 'Close Polygon'}
                  </button>
                  <button
                    type="button"
                    onClick={deleteActiveFreeform}
                    className="px-2 py-0.5 rounded border border-rose-300 text-rose-600 text-[11px] cursor-pointer"
                  >
                    {lang === 'id' ? 'Hapus Jalur' : 'Delete Path'}
                  </button>
                </>
              )}
            </div>
          )}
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

            {/* Freeform 3D Vertex & Polygon Paths */}
            {freeformPaths.map((fp) => {
              if (fp.points.length === 0) return null;
              const projected = fp.points.map((pt) => project(pt.x, pt.y, pt.z));
              const ptsStr = projected.map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`).join(' ');
              const isAct = activeFreeform?.id === fp.id;
              return (
                <g
                  key={fp.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActivePathId(fp.id);
                  }}
                >
                  {fp.closed && projected.length >= 3 ? (
                    <polygon
                      points={ptsStr}
                      fill={data.wireframe ? 'none' : fp.color}
                      fillOpacity={data.wireframe ? 0 : 0.38}
                      stroke={isAct ? '#FACC15' : fp.color}
                      strokeWidth={isAct ? 2.4 : 1.6}
                    />
                  ) : (
                    <polyline
                      points={ptsStr}
                      fill="none"
                      stroke={isAct ? '#FACC15' : fp.color}
                      strokeWidth={isAct ? 2.4 : 1.6}
                      strokeLinejoin="round"
                    />
                  )}
                  {projected.map((v, idx) => (
                    <circle
                      key={idx}
                      cx={v.x}
                      cy={v.y}
                      r={isAct ? 4.5 : 3}
                      fill={isAct ? '#FACC15' : fp.color}
                      stroke="#0F131A"
                      strokeWidth="1"
                    />
                  ))}
                </g>
              );
            })}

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

          {/* Rich 3D Scene Notes (VZ Craft) */}
          <div className="pt-3 border-t border-slate-200 dark:border-[#232732]">
            <UniversalRichTextField
              lang={lang}
              label={lang === 'id' ? 'Catatan Adegan 3D & Spesifikasi' : '3D Scene Notes & Specs'}
              value={data.notes || ''}
              onChange={(nextVal) => onChangeCraft({ ...data, notes: nextVal })}
              rows={3}
              showFormatBar="collapsible"
              enablePreviewToggle
              compactPreview
              placeholder={
                lang === 'id'
                  ? 'Tulis spesifikasi dimensi, material, atau catatan teknis model 3D...'
                  : 'Add 3D model dimensions, material specs, or design notes...'
              }
              textareaClassName="text-xs px-2.5 py-1.5"
            />
          </div>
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
  documents = [],
  lang,
  onChangeDesign,
  onOpenPrintPreview,
}: {
  doc: DeskDocument;
  documents?: DeskDocument[];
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
  const [customFonts, setCustomFonts] = useState(() => loadCustomFonts());
  useEffect(() => {
    const syncFonts = () => setCustomFonts(loadCustomFonts());
    window.addEventListener('vz:custom-fonts-updated', syncFonts);
    return () => window.removeEventListener('vz:custom-fonts-updated', syncFonts);
  }, []);
  const importableDocs = documents.filter(
    (d) =>
      d.id !== doc.id &&
      !d.deletedAt &&
      (d.type === 'draw' || d.type === 'flowcharts' || d.type === 'sheets' || d.type === 'craft')
  );

  const unitToPx = (val: number, unit: 'px' | 'cm' | 'mm') => {
    if (unit === 'cm') return Math.max(120, Math.min(2400, Math.round(val * 37.8)));
    if (unit === 'mm') return Math.max(120, Math.min(2400, Math.round(val * 3.78)));
    return Math.max(120, Math.min(2400, Math.round(val)));
  };

  const applyPreset = (preset: DesignData['preset']) => {
    const dims: Record<DesignData['preset'], { w: number; h: number }> = {
      '16:9': { w: 800, h: 450 },
      '1:1': { w: 600, h: 600 },
      '4:5': { w: 480, h: 600 },
      '21:9': { w: 945, h: 405 },
      '3:2': { w: 750, h: 500 },
      a4: { w: 620, h: 877 },
      story: { w: 450, h: 800 },
      card: { w: 720, h: 420 },
      custom: { w: data.width || 800, h: data.height || 500 },
    };
    const d = dims[preset];
    onChangeDesign({ ...data, preset, width: d.w, height: d.h });
  };

  const handleImportObjectsFromDoc = (sourceDocId: string) => {
    const src = importableDocs.find((d) => d.id === sourceDocId);
    if (!src) return;
    const imported: DesignLayer[] = [];
    if (src.type === 'draw' && src.drawData?.shapes?.length) {
      src.drawData.shapes.slice(0, 12).forEach((s, idx) => {
        imported.push({
          id: `imp-${Date.now().toString(36)}-${idx}`,
          name: s.text || `Draw ${s.kind} ${idx + 1}`,
          kind: s.kind === 'ellipse' ? 'circle' : s.kind === 'text' ? 'text' : 'rect',
          x: Math.round(Math.min(data.width - 80, Math.max(20, s.x * 0.75))),
          y: Math.round(Math.min(data.height - 60, Math.max(20, s.y * 0.75))),
          w: Math.max(40, Math.round(s.w * 0.75)),
          h: Math.max(32, Math.round(s.h * 0.75)),
          fill: s.fill && s.fill !== 'none' ? s.fill : s.stroke || '#3B82F6',
          textColor: '#FFFFFF',
          text: s.text,
          fontSize: s.fontSize || 18,
          fontFamily: 'display',
          fontWeight: 'bold',
          radius: 12,
          opacity: s.opacity ?? 1,
        });
      });
    } else if (src.type === 'flowcharts' && src.flowchartData?.nodes?.length) {
      src.flowchartData.nodes.slice(0, 12).forEach((n, idx) => {
        imported.push({
          id: `imp-${Date.now().toString(36)}-${idx}`,
          name: n.label || `Flow Node ${idx + 1}`,
          kind: 'badge',
          x: Math.round(Math.min(data.width - 140, Math.max(24, n.x * 0.8))),
          y: Math.round(Math.min(data.height - 50, Math.max(24, n.y * 0.8))),
          w: 170,
          h: 42,
          fill: n.kind === 'decision' ? '#D97706' : n.kind === 'start' ? '#059669' : '#2563EB',
          textColor: '#FFFFFF',
          text: n.label,
          fontSize: 13,
          fontFamily: 'display',
          fontWeight: 'bold',
          radius: 12,
          opacity: 1,
        });
      });
    } else if (src.type === 'sheets' && src.sheetData?.cells) {
      const rows = Math.min(src.sheetData.rows || 10, 8);
      for (let r = 1; r <= rows; r++) {
        const a = String(src.sheetData.cells[`A${r}`] ?? '').trim();
        const b = String(src.sheetData.cells[`B${r}`] ?? '').trim();
        if (!a && !b) continue;
        imported.push({
          id: `imp-sh-${Date.now().toString(36)}-${r}`,
          name: `Sheet R${r}`,
          kind: r === 1 ? 'badge' : 'rect',
          x: 40,
          y: 36 + imported.length * 48,
          w: Math.min(data.width - 80, 320),
          h: 38,
          fill: r === 1 ? '#1D4ED8' : '#1E293B',
          textColor: '#FFFFFF',
          text: `${a}${b ? ` — ${b}` : ''}`.slice(0, 44),
          fontSize: 14,
          fontFamily: 'display',
          fontWeight: r === 1 ? 'bold' : 'normal',
          radius: 10,
          opacity: 1,
        });
        if (imported.length >= 6) break;
      }
    } else if (src.type === 'craft' && src.craftData?.primitives?.length) {
      src.craftData.primitives.slice(0, 10).forEach((p, idx) => {
        imported.push({
          id: `imp-cr-${Date.now().toString(36)}-${idx}`,
          name: p.name || `3D ${p.kind}`,
          kind: p.kind === 'sphere' ? 'circle' : 'badge',
          x: Math.round(Math.min(data.width - 140, Math.max(32, 60 + (idx % 3) * 210))),
          y: Math.round(Math.min(data.height - 60, Math.max(32, 60 + Math.floor(idx / 3) * 90))),
          w: p.kind === 'sphere' ? 92 : 165,
          h: p.kind === 'sphere' ? 92 : 42,
          fill: p.color || '#7C3AED',
          textColor: '#FFFFFF',
          text: `${p.name} (${p.kind})`.slice(0, 26),
          fontSize: 13,
          fontFamily: 'display',
          fontWeight: 'bold',
          radius: 14,
          opacity: 0.95,
        });
      });
    }
    if (imported.length > 0) {
      onChangeDesign({ ...data, layers: [...data.layers, ...imported] });
      setSelectedId(imported[0].id);
      setPhotoSavingsBadge(
        lang === 'id'
          ? `Berhasil mengimpor ${imported.length} objek dari "${src.title}"`
          : `Imported ${imported.length} objects from "${src.title}"`
      );
    }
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
      {/* Hidden Photo Upload Input (mounted across tabs) */}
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

      {/* Unified Grouped Tabbed Ribbon (VZ Design) */}
      <EditorRibbon
        lang={lang}
        testIdPrefix="design-ribbon"
        defaultTabId="home"
        rightSlot={
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {data.preset.toUpperCase()} · {data.width}×{data.height}
          </span>
        }
        tabs={[
          {
            id: 'home',
            labelId: 'Beranda & Elemen',
            labelEn: 'Home & Elements',
            content: (
              <>
                <button
                  type="button"
                  onClick={() => addLayer('text')}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  + Text
                </button>
                <button
                  type="button"
                  onClick={() => addLayer('badge')}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  + Badge
                </button>
                <button
                  type="button"
                  onClick={() => addLayer('rect')}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  + Card
                </button>
                <button
                  type="button"
                  onClick={() => addLayer('circle')}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium cursor-pointer whitespace-nowrap"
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

                <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden">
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
              </>
            ),
          },
          {
            id: 'artboard',
            labelId: 'Artboard & Impor',
            labelEn: 'Artboard & Import',
            content: (
              <>
                {(['16:9', '1:1', '4:5', '21:9', '3:2', 'story', 'a4', 'card', 'custom'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className={`px-2 py-1 rounded-md text-xs font-mono uppercase cursor-pointer whitespace-nowrap ${
                      data.preset === p
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C]'
                    }`}
                  >
                    {p}
                  </button>
                ))}

                {data.preset === 'custom' && (
                  <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/50 dark:bg-blue-500/10 text-[11px] font-mono">
                    <input
                      type="number"
                      aria-label="Custom width"
                      value={data.customWidth ?? data.width}
                      onChange={(e) => {
                        const val = Math.max(10, Number(e.target.value));
                        const u = data.unit ?? 'px';
                        onChangeDesign({ ...data, customWidth: val, width: unitToPx(val, u) });
                      }}
                      className="w-14 px-1 py-0.5 rounded bg-white dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                    />
                    <span>×</span>
                    <input
                      type="number"
                      aria-label="Custom height"
                      value={data.customHeight ?? data.height}
                      onChange={(e) => {
                        const val = Math.max(10, Number(e.target.value));
                        const u = data.unit ?? 'px';
                        onChangeDesign({ ...data, customHeight: val, height: unitToPx(val, u) });
                      }}
                      className="w-14 px-1 py-0.5 rounded bg-white dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                    />
                    <select
                      aria-label="Canvas unit"
                      value={data.unit ?? 'px'}
                      onChange={(e) => {
                        const u = e.target.value as 'px' | 'cm' | 'mm';
                        const cw = data.customWidth ?? data.width;
                        const ch = data.customHeight ?? data.height;
                        onChangeDesign({
                          ...data,
                          unit: u,
                          width: unitToPx(cw, u),
                          height: unitToPx(ch, u),
                        });
                      }}
                      className="px-1 py-0.5 rounded bg-white dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732]"
                    >
                      <option value="px">px</option>
                      <option value="cm">cm</option>
                      <option value="mm">mm</option>
                    </select>
                  </div>
                )}

                {importableDocs.length > 0 && (
                  <select
                    aria-label={lang === 'id' ? 'Impor objek dari berkas lain' : 'Import objects from other app'}
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) handleImportObjectsFromDoc(e.target.value);
                      e.target.value = '';
                    }}
                    className="px-2 py-1 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 text-xs font-medium cursor-pointer"
                  >
                    <option value="">
                      {lang === 'id' ? '+ Impor Objek (Draw/Flow)' : '+ Import (Draw/Flow)'}
                    </option>
                    {importableDocs.map((d) => (
                      <option key={d.id} value={d.id}>
                        [{d.type}] {d.title}
                      </option>
                    ))}
                  </select>
                )}
              </>
            ),
          },
          {
            id: 'export',
            labelId: 'Ekspor & Cetak',
            labelEn: 'Export & Print',
            content: (
              <>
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
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium cursor-pointer"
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
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium cursor-pointer"
                >
                  WebP
                </button>
                <button
                  type="button"
                  onClick={exportSvg}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium cursor-pointer"
                >
                  SVG
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadOdgFromSvg(doc.title, svgDesignRef.current, data.width, data.height)
                  }
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium cursor-pointer"
                >
                  .odg
                </button>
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
                l.fontFamily === 'display'
                  ? 'Plus Jakarta Sans, sans-serif'
                  : l.fontFamily
                  ? resolveFontFamilyCss(l.fontFamily)
                  : 'Plus Jakarta Sans, sans-serif';
              const deco = [
                l.underline ? 'underline' : '',
                l.strikethrough || l.doubleStrikethrough ? 'line-through' : '',
              ]
                .filter(Boolean)
                .join(' ');
              const textAnchor =
                l.textAlign === 'center' ? 'middle' : l.textAlign === 'right' ? 'end' : 'start';
              const textX =
                l.textAlign === 'center' ? l.x + l.w / 2 : l.textAlign === 'right' ? l.x + l.w : l.x;

              return (
                <g
                  key={l.id}
                  onPointerDown={(e) => handleLayerPointerDown(e, l)}
                  className="cursor-move"
                >
                  {l.kind === 'text' ? (
                    <g opacity={l.opacity}>
                      {l.highlightColor && (
                        <rect
                          x={l.x - 4}
                          y={l.y}
                          width={Math.max(l.w, (l.text || '').length * (l.fontSize || 24) * 0.58) + 8}
                          height={(l.fontSize || 24) + 10}
                          rx="6"
                          fill={l.highlightColor}
                          opacity="0.88"
                        />
                      )}
                      <text
                        x={textX}
                        y={l.y + (l.fontSize || 24)}
                        textAnchor={textAnchor}
                        fill={l.textColor || l.fill}
                        fontSize={l.fontSize || 24}
                        fontWeight={l.fontWeight === 'normal' ? '400' : '700'}
                        fontStyle={l.italic ? 'italic' : 'normal'}
                        fontFamily={fontStack}
                        textDecoration={deco || undefined}
                        style={l.doubleStrikethrough ? { textDecorationStyle: 'double' } : undefined}
                      >
                        {l.text}
                      </text>
                    </g>
                  ) : l.kind === 'badge' ? (
                    <g opacity={l.opacity}>
                      <rect
                        x={l.x}
                        y={l.y}
                        width={l.w}
                        height={l.h}
                        rx={l.radius ?? 999}
                        fill={l.highlightColor || l.fill}
                      />
                      <text
                        x={
                          l.textAlign === 'left'
                            ? l.x + 12
                            : l.textAlign === 'right'
                            ? l.x + l.w - 12
                            : l.x + l.w / 2
                        }
                        y={l.y + l.h / 2 + (l.fontSize || 13) * 0.35}
                        textAnchor={
                          l.textAlign === 'left'
                            ? 'start'
                            : l.textAlign === 'right'
                            ? 'end'
                            : 'middle'
                        }
                        fill={l.textColor || '#FFFFFF'}
                        fontSize={l.fontSize || 13}
                        fontWeight={l.fontWeight === 'normal' ? '400' : '700'}
                        fontStyle={l.italic ? 'italic' : 'normal'}
                        fontFamily={l.fontFamily ? fontStack : 'JetBrains Mono, monospace'}
                        textDecoration={deco || undefined}
                        style={l.doubleStrikethrough ? { textDecorationStyle: 'double' } : undefined}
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
              <ColorPickerPopover
                value={data.background}
                onChange={(bg) => onChangeDesign({ ...data, background: bg })}
                label="Artboard BG"
                compact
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
                  <VisualTextStyleBar
                    lang={lang}
                    label={lang === 'id' ? 'Tipografi Lapisan' : 'Layer Typography'}
                    styleValue={{
                      fontFamily: selected.fontFamily === 'display' ? 'jakarta' : (selected.fontFamily || 'jakarta'),
                      fontSize: selected.fontSize ?? (selected.kind === 'badge' ? 13 : 24),
                      bold: selected.fontWeight !== 'normal',
                      italic: selected.italic,
                      underline: selected.underline,
                      strikethrough: selected.strikethrough,
                      doubleStrikethrough: selected.doubleStrikethrough,
                      textColor: selected.textColor || selected.fill,
                      highlightColor: selected.highlightColor || '',
                      align: selected.textAlign || (selected.kind === 'badge' ? 'center' : 'left'),
                    }}
                    onChangeStyle={(patch) =>
                      updateLayer(selected.id, {
                        ...(patch.fontFamily !== undefined ? { fontFamily: patch.fontFamily } : {}),
                        ...(patch.fontSize !== undefined ? { fontSize: patch.fontSize } : {}),
                        ...(patch.bold !== undefined ? { fontWeight: patch.bold ? 'bold' : 'normal' } : {}),
                        ...(patch.italic !== undefined ? { italic: patch.italic } : {}),
                        ...(patch.underline !== undefined ? { underline: patch.underline } : {}),
                        ...(patch.strikethrough !== undefined ? { strikethrough: patch.strikethrough } : {}),
                        ...(patch.doubleStrikethrough !== undefined
                          ? { doubleStrikethrough: patch.doubleStrikethrough }
                          : {}),
                        ...(patch.textColor !== undefined ? { textColor: patch.textColor } : {}),
                        ...(patch.highlightColor !== undefined
                          ? { highlightColor: patch.highlightColor }
                          : {}),
                        ...(patch.align !== undefined ? { textAlign: patch.align } : {}),
                      })
                    }
                    onTransformCase={(mode) =>
                      updateLayer(selected.id, {
                        text: transformTextCase(selected.text ?? '', mode),
                      })
                    }
                    onClearFormat={() =>
                      updateLayer(selected.id, {
                        fontFamily: 'jakarta',
                        fontSize: selected.kind === 'badge' ? 13 : 24,
                        fontWeight: 'bold',
                        italic: false,
                        underline: false,
                        strikethrough: false,
                        doubleStrikethrough: false,
                        highlightColor: '',
                        textAlign: selected.kind === 'badge' ? 'center' : 'left',
                      })
                    }
                    showInlineBar={true}
                    showContextualPopup={true}
                    anchorLabel={selected.name}
                  />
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
  documents = [],
  lang,
  onChangeMotion,
  onOpenPrintPreview,
}: {
  doc: DeskDocument;
  documents?: DeskDocument[];
  lang: Language;
  onChangeMotion: (data: MotionData) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}) {
  const data: MotionData = doc.motionData ?? {
    durationSec: 3,
    fps: 30,
    background: '#0B0D11',
    showMotionPath: true,
    enable3D: false,
    tracks: [],
  };
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0); // 0..1
  const [selectedTrackId, setSelectedTrackId] = useState<string>(data.tracks[0]?.id ?? '');
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);

  const selectedTrack =
    data.tracks.find((tr) => tr.id === selectedTrackId) ?? data.tracks[0] ?? null;
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const importableMotionDocs = documents.filter(
    (d) =>
      d.id !== doc.id &&
      !d.deletedAt &&
      (d.type === 'draw' ||
        d.type === 'design' ||
        d.type === 'flowcharts' ||
        d.type === 'craft' ||
        d.type === 'sheets')
  );

  const handleImportMotionTracks = (sourceDocId: string) => {
    const src = importableMotionDocs.find((d) => d.id === sourceDocId);
    if (!src) return;
    const imported: MotionTrack[] = [];
    if (src.type === 'design' && src.designData?.layers?.length) {
      src.designData.layers.slice(0, 8).forEach((l, idx) => {
        imported.push({
          id: `tr-imp-${Date.now().toString(36)}-${idx}`,
          name: l.name || `Design ${idx + 1}`,
          shape: l.kind === 'circle' ? 'circle' : l.kind === 'text' ? 'text' : l.kind === 'badge' ? 'pill' : 'rect',
          text: l.text,
          color: l.fill || '#3B82F6',
          size: Math.max(26, Math.min(72, Math.round((l.w + l.h) / 5))),
          easing: 'easeInOut',
          startX: Math.min(260, Math.max(60, Math.round(l.x * 0.6))),
          startY: Math.min(300, Math.max(50, Math.round(l.y * 0.6))),
          endX: Math.min(680, Math.max(240, Math.round(l.x * 0.6 + 260))),
          endY: Math.min(300, Math.max(50, Math.round(l.y * 0.6))),
          startScale: 0.9,
          endScale: 1.15,
          startRotate: 0,
          endRotate: 0,
          startRotateY: data.enable3D ? -35 : 0,
          endRotateY: data.enable3D ? 35 : 0,
          depthZ: data.enable3D ? 40 : 0,
          startOpacity: 0.7,
          endOpacity: 1,
        });
      });
    } else if (src.type === 'draw' && src.drawData?.shapes?.length) {
      src.drawData.shapes.slice(0, 8).forEach((s, idx) => {
        imported.push({
          id: `tr-imp-${Date.now().toString(36)}-${idx}`,
          name: s.text || `Draw ${s.kind} ${idx + 1}`,
          shape: s.kind === 'ellipse' ? 'circle' : s.kind === 'star' ? 'star' : s.kind === 'text' ? 'text' : 'rect',
          text: s.text,
          color: s.fill && s.fill !== 'none' ? s.fill : s.stroke || '#10B981',
          size: 42,
          easing: 'easeOut',
          startX: Math.min(280, Math.max(60, Math.round(s.x * 0.7))),
          startY: Math.min(300, Math.max(50, Math.round(s.y * 0.7))),
          endX: Math.min(680, Math.max(260, Math.round(s.x * 0.7 + 220))),
          endY: Math.min(300, Math.max(50, Math.round(s.y * 0.7))),
          startScale: 0.85,
          endScale: 1.2,
          startRotate: 0,
          endRotate: 45,
          startOpacity: 0.85,
          endOpacity: 1,
        });
      });
    } else if (src.type === 'flowcharts' && src.flowchartData?.nodes?.length) {
      src.flowchartData.nodes.slice(0, 8).forEach((n, idx) => {
        imported.push({
          id: `tr-imp-${Date.now().toString(36)}-${idx}`,
          name: n.label || `Flow ${idx + 1}`,
          shape: 'pill',
          text: n.label,
          color: n.kind === 'decision' ? '#F59E0B' : '#2563EB',
          size: 36,
          easing: 'bounce',
          startX: 90,
          startY: 55 + idx * 38,
          endX: 540,
          endY: 55 + idx * 38,
          startScale: 0.9,
          endScale: 1.05,
          startRotate: 0,
          endRotate: 0,
          startOpacity: 0.75,
          endOpacity: 1,
        });
      });
    } else if (src.type === 'craft' && src.craftData?.primitives?.length) {
      src.craftData.primitives.slice(0, 8).forEach((p, idx) => {
        imported.push({
          id: `tr-cr-${Date.now().toString(36)}-${idx}`,
          name: p.name || `3D ${p.kind}`,
          shape: p.kind === 'sphere' ? 'circle' : p.kind === 'pyramid' ? 'star' : 'rect',
          text: p.name,
          color: p.color || '#7C3AED',
          size: 44,
          easing: 'easeInOut',
          startX: 110 + (idx % 3) * 70,
          startY: 70 + idx * 34,
          endX: 540,
          endY: 70 + idx * 34,
          startScale: 0.85,
          endScale: 1.25,
          startRotate: 0,
          endRotate: 90,
          startRotateX: -20,
          endRotateX: 20,
          startRotateY: -45,
          endRotateY: 45,
          depthZ: 55,
          startOpacity: 0.85,
          endOpacity: 1,
        });
      });
    } else if (src.type === 'sheets' && src.sheetData?.cells) {
      const rows = Math.min(src.sheetData.rows || 10, 8);
      for (let r = 1; r <= rows; r++) {
        const a = String(src.sheetData.cells[`A${r}`] ?? '').trim();
        const b = String(src.sheetData.cells[`B${r}`] ?? '').trim();
        if (!a) continue;
        imported.push({
          id: `tr-sh-${Date.now().toString(36)}-${r}`,
          name: a.slice(0, 24),
          shape: 'pill',
          text: `${a}${b ? `: ${b}` : ''}`.slice(0, 28),
          color: COLOR_PALETTE[imported.length % (COLOR_PALETTE.length - 3)],
          size: 36,
          easing: 'easeOut',
          startX: 80,
          startY: 50 + imported.length * 42,
          endX: 520,
          endY: 50 + imported.length * 42,
          startScale: 0.8,
          endScale: 1.05,
          startRotate: 0,
          endRotate: 0,
          startOpacity: 0.7,
          endOpacity: 1,
        });
        if (imported.length >= 6) break;
      }
    }
    if (imported.length > 0) {
      onChangeMotion({ ...data, tracks: [...data.tracks, ...imported] });
      setSelectedTrackId(imported[0].id);
    }
  };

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
      {/* Unified Grouped Tabbed Ribbon (VZ Motion) */}
      <EditorRibbon
        lang={lang}
        testIdPrefix="motion-ribbon"
        defaultTabId="home"
        rightSlot={
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            {playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{playing ? 'Pause' : 'Play'}</span>
          </button>
        }
        tabs={[
          {
            id: 'home',
            labelId: 'Beranda & Pemutaran',
            labelEn: 'Home & Playback',
            content: (
              <>
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{playing ? 'Pause' : 'Play'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeMotion({ ...data, enable3D: !data.enable3D })}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    data.enable3D
                      ? 'bg-purple-600 text-white border-purple-600'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Move3d className="w-3.5 h-3.5" />
                  <span>3D Motion</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTemplatesModalOpen(true)}
                  className="px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <LayoutTemplate className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
                </button>
              </>
            ),
          },
          {
            id: 'tracks',
            labelId: 'Timeline & Klip',
            labelEn: 'Timeline & Clips',
            content: (
              <>
                {(['circle', 'rect', 'pill', 'star', 'text'] as const).map((sh) => (
                  <button
                    key={sh}
                    type="button"
                    onClick={() => addTrack(sh)}
                    className="px-2 py-1 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium inline-flex items-center gap-1 cursor-pointer capitalize whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{sh}</span>
                  </button>
                ))}

                {importableMotionDocs.length > 0 && (
                  <select
                    aria-label={lang === 'id' ? 'Impor objek animasi dari berkas lain' : 'Import animation objects'}
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) handleImportMotionTracks(e.target.value);
                      e.target.value = '';
                    }}
                    className="px-2 py-1 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 text-xs font-medium cursor-pointer"
                  >
                    <option value="">
                      {lang === 'id' ? '+ Impor Objek (Draw/Design/Flow)' : '+ Import (Draw/Design/Flow)'}
                    </option>
                    {importableMotionDocs.map((d) => (
                      <option key={d.id} value={d.id}>
                        [{d.type}] {d.title}
                      </option>
                    ))}
                  </select>
                )}
              </>
            ),
          },
          {
            id: 'export',
            labelId: 'Ekspor Video & GIF',
            labelEn: 'Export Video & GIF',
            content: (
              <>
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
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-mono font-medium hover:bg-slate-100 dark:hover:bg-[#1C202B] disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                    title={`Ekspor Video .${fmt}`}
                  >
                    <Download className="w-3 h-3" />
                    <span>{exportingFormat === fmt ? `Render .${fmt}...` : `.${fmt}`}</span>
                  </button>
                ))}

                <button
                  type="button"
                  onClick={exportAnimatedSvg}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>.svg</span>
                </button>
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
              const rotX = (tr.startRotateX ?? 0) + ((tr.endRotateX ?? 0) - (tr.startRotateX ?? 0)) * eased;
              const rotY = (tr.startRotateY ?? 0) + ((tr.endRotateY ?? 0) - (tr.startRotateY ?? 0)) * eased;
              const depthScale = data.enable3D ? Math.max(0.45, 1 + ((tr.depthZ ?? 0) * eased) / 360) : 1;
              const op = tr.startOpacity + (tr.endOpacity - tr.startOpacity) * eased;

              return (
                <g
                  key={tr.id}
                  onClick={() => setSelectedTrackId(tr.id)}
                  transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(${rot.toFixed(
                    1
                  )}) scale(${(sc * depthScale).toFixed(2)})`}
                  style={
                    data.enable3D
                      ? {
                          transformBox: 'fill-box',
                          transformOrigin: 'center',
                          transform: `perspective(900px) rotateX(${rotX.toFixed(1)}deg) rotateY(${rotY.toFixed(1)}deg)`,
                        }
                      : undefined
                  }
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
                    <g>
                      {tr.highlightColor && (
                        <rect
                          x={-Math.max(50, ((tr.text || tr.name).length * (tr.fontSize || 22) * 0.62) / 2) - 8}
                          y={-(tr.fontSize || 22) * 0.8}
                          width={Math.max(100, (tr.text || tr.name).length * (tr.fontSize || 22) * 0.62) + 16}
                          height={(tr.fontSize || 22) + 12}
                          rx="6"
                          fill={tr.highlightColor}
                          opacity="0.88"
                        />
                      )}
                      <text
                        x="0"
                        y="6"
                        textAnchor={
                          tr.align === 'left' ? 'start' : tr.align === 'right' ? 'end' : 'middle'
                        }
                        fill={tr.textColor || tr.color}
                        fontSize={tr.fontSize || 22}
                        fontWeight={tr.bold === false ? '400' : '700'}
                        fontStyle={tr.italic ? 'italic' : 'normal'}
                        fontFamily={
                          tr.fontFamily
                            ? resolveFontFamilyCss(tr.fontFamily)
                            : 'Plus Jakarta Sans, sans-serif'
                        }
                        textDecoration={
                          [
                            tr.underline ? 'underline' : '',
                            tr.strikethrough || tr.doubleStrikethrough ? 'line-through' : '',
                          ]
                            .filter(Boolean)
                            .join(' ') || undefined
                        }
                        style={tr.doubleStrikethrough ? { textDecorationStyle: 'double' } : undefined}
                      >
                        {tr.text || tr.name}
                      </text>
                    </g>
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

              {selectedTrack.shape === 'text' && (
                <div className="space-y-2">
                  <input
                    type="text"
                    aria-label="Motion track text"
                    value={selectedTrack.text ?? selectedTrack.name}
                    onChange={(e) => updateTrack(selectedTrack.id, { text: e.target.value })}
                    placeholder={lang === 'id' ? 'Teks animasi...' : 'Animated text...'}
                    className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11]"
                  />
                  <VisualTextStyleBar
                    lang={lang}
                    label={lang === 'id' ? 'Tipografi Teks Gerak' : 'Motion Text Style'}
                    styleValue={{
                      fontFamily: selectedTrack.fontFamily || 'jakarta',
                      fontSize: selectedTrack.fontSize || 22,
                      bold: selectedTrack.bold !== false,
                      italic: selectedTrack.italic,
                      underline: selectedTrack.underline,
                      strikethrough: selectedTrack.strikethrough,
                      doubleStrikethrough: selectedTrack.doubleStrikethrough,
                      textColor: selectedTrack.textColor || selectedTrack.color,
                      highlightColor: selectedTrack.highlightColor || '',
                      align: selectedTrack.align || 'center',
                    }}
                    onChangeStyle={(patch) =>
                      updateTrack(selectedTrack.id, {
                        ...patch,
                        ...(patch.textColor !== undefined ? { color: patch.textColor } : {}),
                      })
                    }
                    onTransformCase={(mode) =>
                      updateTrack(selectedTrack.id, {
                        text: transformTextCase(selectedTrack.text ?? selectedTrack.name, mode),
                      })
                    }
                    onClearFormat={() =>
                      updateTrack(selectedTrack.id, {
                        fontFamily: undefined,
                        fontSize: 22,
                        bold: true,
                        italic: false,
                        underline: false,
                        strikethrough: false,
                        doubleStrikethrough: false,
                        textColor: undefined,
                        highlightColor: undefined,
                        align: 'center',
                      })
                    }
                    showInlineBar={true}
                    showContextualPopup={true}
                    anchorLabel={selectedTrack.name}
                  />
                </div>
              )}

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

              {data.enable3D && (
                <div className="p-2.5 rounded-lg bg-purple-50/70 dark:bg-purple-500/10 border border-purple-200 dark:border-purple-500/30 space-y-2">
                  <div className="text-[11px] font-semibold text-purple-700 dark:text-purple-300">
                    3D Perspective Keyframes
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['startRotateX', 'Start RotX°'],
                        ['endRotateX', 'End RotX°'],
                        ['startRotateY', 'Start RotY°'],
                        ['endRotateY', 'End RotY°'],
                        ['depthZ', 'Depth Z (px)'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="text-slate-600 dark:text-slate-300">
                        {label}
                        <input
                          type="number"
                          value={selectedTrack[key] ?? 0}
                          onChange={(e) =>
                            updateTrack(selectedTrack.id, { [key]: Number(e.target.value) })
                          }
                          className="mt-1 w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] font-mono"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}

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
