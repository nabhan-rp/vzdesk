import { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Compass,
  Flag,
  Globe,
  Heart,
  Image as ImageIcon,
  Layers,
  Lightbulb,
  Rocket,
  Shield,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { SlideCanvasElement, SlideIconName } from '../../types/desk';
import { resolveFontFamilyCss } from '../../utils/customFonts';
import {
  computeBarChartGeometry,
  computeLineChartPoints,
  computePieChartSlices,
  isSafeMediaUrl,
} from '../../utils/presentationEngine';

export const SLIDE_ICON_MAP: Record<SlideIconName, LucideIcon> = {
  sparkles: Sparkles,
  check: CheckCircle2,
  target: Target,
  rocket: Rocket,
  lightbulb: Lightbulb,
  shield: Shield,
  trending: TrendingUp,
  users: Users,
  award: Award,
  globe: Globe,
  heart: Heart,
  zap: Zap,
  clock: Clock,
  layers: Layers,
  compass: Compass,
  flag: Flag,
};

export const SLIDE_ICON_LIST: Array<{ id: SlideIconName; labelId: string; labelEn: string }> = [
  { id: 'rocket', labelId: 'Roket', labelEn: 'Rocket' },
  { id: 'target', labelId: 'Target', labelEn: 'Target' },
  { id: 'lightbulb', labelId: 'Ide', labelEn: 'Idea' },
  { id: 'trending', labelId: 'Naik', labelEn: 'Growth' },
  { id: 'check', labelId: 'Centang', labelEn: 'Check' },
  { id: 'users', labelId: 'Tim', labelEn: 'Team' },
  { id: 'award', labelId: 'Penghargaan', labelEn: 'Award' },
  { id: 'shield', labelId: 'Keamanan', labelEn: 'Shield' },
  { id: 'globe', labelId: 'Global', labelEn: 'Globe' },
  { id: 'zap', labelId: 'Cepat', labelEn: 'Fast' },
  { id: 'clock', labelId: 'Waktu', labelEn: 'Clock' },
  { id: 'layers', labelId: 'Lapisan', labelEn: 'Layers' },
  { id: 'compass', labelId: 'Arah', labelEn: 'Compass' },
  { id: 'flag', labelId: 'Tonggak', labelEn: 'Milestone' },
  { id: 'heart', labelId: 'Favorit', labelEn: 'Heart' },
  { id: 'sparkles', labelId: 'Sorotan', labelEn: 'Highlight' },
];

interface PresentationElementRendererProps {
  element: SlideCanvasElement;
  /** Scale multiplier relative to 960px base stage width (e.g., 0.25 for thumbnail, 1 for stage) */
  scaleFactor?: number;
  isEditing?: boolean;
  onChangeText?: (nextText: string) => void;
  onFinishEdit?: () => void;
}

function shadowCss(shadow?: SlideCanvasElement['shadow']): string | undefined {
  if (shadow === 'sm') return '0 2px 8px rgba(15, 23, 42, 0.14)';
  if (shadow === 'md') return '0 8px 24px rgba(15, 23, 42, 0.20)';
  if (shadow === 'lg') return '0 16px 36px rgba(15, 23, 42, 0.28)';
  return undefined;
}

function renderShapeSvg(element: SlideCanvasElement) {
  const kind = element.shapeKind || 'rounded-rect';
  const fill = element.fillColor && element.fillColor !== 'transparent' ? element.fillColor : 'none';
  const stroke =
    element.strokeColor && element.strokeColor !== 'transparent'
      ? element.strokeColor
      : fill === 'none'
      ? '#2563EB'
      : 'none';
  const sw = Math.max(0, element.strokeWidth ?? (fill === 'none' ? 3 : 0));

  switch (kind) {
    case 'rect':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full block">
          <rect x={sw / 2} y={sw / 2} width={100 - sw} height={100 - sw} fill={fill} stroke={stroke} strokeWidth={sw} vectorEffect="non-scaling-stroke" />
        </svg>
      );
    case 'rounded-rect': {
      const rx = Math.min(28, Math.max(0, (element.borderRadius ?? 14) * 0.6));
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full block">
          <rect x={sw / 2} y={sw / 2} width={100 - sw} height={100 - sw} rx={rx} ry={rx} fill={fill} stroke={stroke} strokeWidth={sw} vectorEffect="non-scaling-stroke" />
        </svg>
      );
    }
    case 'pill':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full block">
          <rect x={sw / 2} y={sw / 2} width={100 - sw} height={100 - sw} rx="50" ry="50" fill={fill} stroke={stroke} strokeWidth={sw} vectorEffect="non-scaling-stroke" />
        </svg>
      );
    case 'circle':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full block">
          <ellipse cx="50" cy="50" rx={50 - sw / 2} ry={50 - sw / 2} fill={fill} stroke={stroke} strokeWidth={sw} vectorEffect="non-scaling-stroke" />
        </svg>
      );
    case 'triangle':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full block">
          <polygon points="50,4 96,96 4,96" fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
      );
    case 'diamond':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full block">
          <polygon points="50,4 96,50 50,96 4,50" fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
      );
    case 'hexagon':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full block">
          <polygon points="25,4 75,4 97,50 75,96 25,96 3,50" fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
      );
    case 'star':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" className="w-full h-full block">
          <polygon
            points="50,4 62,36 96,38 69,59 78,94 50,74 22,94 31,59 4,38 38,36"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      );
    case 'callout':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full block">
          <path
            d="M 10 6 H 90 Q 96 6 96 14 V 70 Q 96 78 90 78 H 36 L 16 95 L 22 78 H 10 Q 4 78 4 70 V 14 Q 4 6 10 6 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      );
    case 'line':
    case 'dashed-line':
      return (
        <svg viewBox="0 0 100 20" preserveAspectRatio="none" className="w-full h-full block overflow-visible">
          <line
            x1="2"
            y1="10"
            x2="98"
            y2="10"
            stroke={stroke !== 'none' ? stroke : '#2563EB'}
            strokeWidth={Math.max(2, sw || 4)}
            strokeLinecap="round"
            strokeDasharray={kind === 'dashed-line' ? '8 6' : undefined}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      );
    case 'arrow-right':
      return (
        <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="w-full h-full block overflow-visible">
          <line
            x1="2"
            y1="12"
            x2="90"
            y2="12"
            stroke={stroke !== 'none' ? stroke : '#2563EB'}
            strokeWidth={Math.max(2, sw || 4)}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points="82,4 96,12 82,20"
            fill="none"
            stroke={stroke !== 'none' ? stroke : '#2563EB'}
            strokeWidth={Math.max(2, sw || 4)}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      );
    case 'arrow-both':
      return (
        <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="w-full h-full block overflow-visible">
          <line
            x1="10"
            y1="12"
            x2="90"
            y2="12"
            stroke={stroke !== 'none' ? stroke : '#2563EB'}
            strokeWidth={Math.max(2, sw || 4)}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points="18,4 4,12 18,20"
            fill="none"
            stroke={stroke !== 'none' ? stroke : '#2563EB'}
            strokeWidth={Math.max(2, sw || 4)}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points="82,4 96,12 82,20"
            fill="none"
            stroke={stroke !== 'none' ? stroke : '#2563EB'}
            strokeWidth={Math.max(2, sw || 4)}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      );
    default:
      return null;
  }
}

export function PresentationElementRenderer({
  element,
  scaleFactor = 1,
  isEditing = false,
  onChangeText,
  onFinishEdit,
}: PresentationElementRendererProps) {
  const [imgBroken, setImgBroken] = useState(false);
  const scaledFontPx = Math.max(6, Math.round((element.fontSize ?? 18) * scaleFactor));
  const scaledRadius = Math.round((element.borderRadius ?? 0) * scaleFactor);
  const fontFamilyCss = element.fontFamily ? resolveFontFamilyCss(element.fontFamily) : undefined;
  const textStyle: React.CSSProperties = {
    fontSize: `${scaledFontPx}px`,
    lineHeight: 1.35,
    fontWeight:
      element.fontWeight === 'bold' ? 700 : element.fontWeight === 'semibold' ? 600 : 400,
    fontStyle: element.italic ? 'italic' : 'normal',
    textDecoration: element.underline ? 'underline' : 'none',
    textAlign: element.textAlign || 'left',
    color: element.textColor || 'inherit',
    fontFamily: fontFamilyCss,
  };

  if (element.kind === 'text') {
    const hasBoxBg = Boolean(element.fillColor && element.fillColor !== 'transparent');
    const hasBorder = Boolean(
      element.strokeColor && element.strokeColor !== 'transparent' && (element.strokeWidth ?? 0) > 0
    );
    return (
      <div
        style={{
          backgroundColor: hasBoxBg ? element.fillColor : 'transparent',
          border: hasBorder
            ? `${Math.max(1, (element.strokeWidth ?? 1) * scaleFactor)}px solid ${element.strokeColor}`
            : undefined,
          borderRadius: `${scaledRadius}px`,
          boxShadow: shadowCss(element.shadow),
          padding: `${Math.max(2, Math.round((hasBoxBg || hasBorder ? 12 : 4) * scaleFactor))}px`,
        }}
        className="w-full h-full overflow-hidden flex flex-col justify-center"
      >
        {isEditing ? (
          <textarea
            autoFocus
            value={element.text || ''}
            onChange={(e) => onChangeText?.(e.target.value)}
            onBlur={() => onFinishEdit?.()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                onFinishEdit?.();
              }
            }}
            onPointerDown={(e) => e.stopPropagation()}
            style={textStyle}
            className="w-full h-full resize-none bg-transparent focus:outline-none"
          />
        ) : (
          <div style={textStyle} className="w-full whitespace-pre-wrap break-words">
            {element.text || ''}
          </div>
        )}
      </div>
    );
  }

  if (element.kind === 'shape') {
    const isLine =
      element.shapeKind === 'line' ||
      element.shapeKind === 'dashed-line' ||
      element.shapeKind === 'arrow-right' ||
      element.shapeKind === 'arrow-both';

    return (
      <div
        style={{
          filter:
            element.shadow && element.shadow !== 'none' && !isLine
              ? 'drop-shadow(0 4px 10px rgba(15,23,42,0.18))'
              : undefined,
        }}
        className="relative w-full h-full"
      >
        {renderShapeSvg(element)}
        {!isLine && (isEditing || (element.text && element.text.trim().length > 0)) && (
          <div
            className="absolute inset-0 flex items-center justify-center p-2 overflow-hidden"
            style={{
              paddingBottom: element.shapeKind === 'callout' ? `${Math.round(18 * scaleFactor)}px` : undefined,
            }}
          >
            {isEditing ? (
              <textarea
                autoFocus
                value={element.text || ''}
                onChange={(e) => onChangeText?.(e.target.value)}
                onBlur={() => onFinishEdit?.()}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    onFinishEdit?.();
                  }
                }}
                onPointerDown={(e) => e.stopPropagation()}
                style={{ ...textStyle, textAlign: element.textAlign || 'center' }}
                className="w-full h-full resize-none bg-transparent focus:outline-none"
              />
            ) : (
              <div
                style={{ ...textStyle, textAlign: element.textAlign || 'center' }}
                className="w-full whitespace-pre-wrap break-words"
              >
                {element.text}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  if (element.kind === 'icon') {
    const IconComp = SLIDE_ICON_MAP[element.iconName || 'rocket'] || Rocket;
    const hasTileBg = Boolean(element.fillColor && element.fillColor !== 'transparent');
    const hasBorder = Boolean(
      element.strokeColor && element.strokeColor !== 'transparent' && (element.strokeWidth ?? 0) > 0
    );
    return (
      <div
        style={{
          backgroundColor: hasTileBg ? element.fillColor : 'transparent',
          border: hasBorder
            ? `${Math.max(1, (element.strokeWidth ?? 1.5) * scaleFactor)}px solid ${element.strokeColor}`
            : undefined,
          borderRadius: `${scaledRadius}px`,
          boxShadow: shadowCss(element.shadow),
          color: element.textColor || '#2563EB',
        }}
        className="w-full h-full flex items-center justify-center p-[18%]"
      >
        <IconComp className="w-full h-full" strokeWidth={1.8} />
      </div>
    );
  }

  if (element.kind === 'image') {
    const safeUrl = isSafeMediaUrl(element.imageUrl) ? element.imageUrl!.trim() : '';
    const frame = element.imageFrame || 'rounded';
    const frameClass =
      frame === 'circle'
        ? 'rounded-full'
        : frame === 'rounded'
        ? 'rounded-xl'
        : frame === 'polaroid'
        ? 'rounded-md bg-white p-2 pb-5 shadow-md'
        : frame === 'tilted'
        ? 'rounded-xl'
        : '';

    return (
      <div
        style={{
          boxShadow: frame === 'polaroid' ? '0 10px 26px rgba(15,23,42,0.22)' : shadowCss(element.shadow),
          transform: frame === 'tilted' ? 'perspective(620px) rotateY(-8deg) rotateX(3deg)' : undefined,
        }}
        className={`w-full h-full overflow-hidden flex items-center justify-center ${frameClass}`}
      >
        {safeUrl && !imgBroken ? (
          <img
            src={safeUrl}
            alt={element.imageAlt || 'Slide media'}
            referrerPolicy="no-referrer"
            onError={() => setImgBroken(true)}
            className={`w-full h-full ${element.imageFit === 'contain' ? 'object-contain' : 'object-cover'} ${
              frame === 'circle' ? 'rounded-full' : frame === 'polaroid' ? 'rounded-xs' : ''
            } pointer-events-none select-none`}
          />
        ) : (
          <div className="w-full h-full bg-slate-100 dark:bg-slate-800/80 border border-dashed border-slate-300 dark:border-slate-600 flex flex-col items-center justify-center gap-1 text-slate-400 p-2 text-center">
            <ImageIcon className="w-6 h-6 opacity-70" />
            <span style={{ fontSize: `${Math.max(8, Math.round(11 * scaleFactor))}px` }} className="truncate max-w-full">
              {element.imageAlt || 'Gambar Slide'}
            </span>
          </div>
        )}
      </div>
    );
  }

  // Chart element (Bar, Line, Pie, Donut)
  const chartData = element.chartData && element.chartData.length > 0
    ? element.chartData
    : [
        { label: 'Q1', value: 40, color: '#2563EB' },
        { label: 'Q2', value: 65, color: '#0EA5E9' },
        { label: 'Q3', value: 52, color: '#10B981' },
        { label: 'Q4', value: 88, color: '#F59E0B' },
      ];
  const chartType = element.chartType || 'bar';
  const chartTextColor = element.textColor || '#0F172A';
  const titleFontPx = Math.max(7, Math.round(14 * scaleFactor));

  return (
    <div
      style={{
        backgroundColor: element.fillColor || 'rgba(255,255,255,0.92)',
        border:
          element.strokeColor && element.strokeColor !== 'transparent'
            ? `${Math.max(1, (element.strokeWidth ?? 1) * scaleFactor)}px solid ${element.strokeColor}`
            : undefined,
        borderRadius: `${scaledRadius}px`,
        boxShadow: shadowCss(element.shadow),
        color: chartTextColor,
        padding: `${Math.max(4, Math.round(12 * scaleFactor))}px`,
      }}
      className="w-full h-full flex flex-col justify-between overflow-hidden"
    >
      {element.chartTitle && (
        <div
          style={{ fontSize: `${titleFontPx}px`, color: chartTextColor }}
          className="font-semibold truncate mb-1"
        >
          {element.chartTitle}
        </div>
      )}

      <div className="flex-1 min-h-0 w-full flex items-center justify-center">
        {chartType === 'bar' && (() => {
          const bars = computeBarChartGeometry(chartData, 320, 180);
          return (
            <svg viewBox="0 0 320 180" className="w-full h-full block">
              <line x1="20" y1="150" x2="306" y2="150" stroke={chartTextColor} strokeOpacity="0.22" strokeWidth="1" />
              <line x1="20" y1="86" x2="306" y2="86" stroke={chartTextColor} strokeOpacity="0.1" strokeDasharray="3 3" strokeWidth="1" />
              <line x1="20" y1="22" x2="306" y2="22" stroke={chartTextColor} strokeOpacity="0.1" strokeDasharray="3 3" strokeWidth="1" />
              {bars.map((b, i) => (
                <g key={`${b.label}-${i}`}>
                  <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="4" fill={b.color} />
                  <text
                    x={b.x + b.w / 2}
                    y={Math.max(12, b.y - 5)}
                    textAnchor="middle"
                    fill={chartTextColor}
                    fontSize="10"
                    fontWeight="600"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {b.value}
                  </text>
                  <text
                    x={b.x + b.w / 2}
                    y="166"
                    textAnchor="middle"
                    fill={chartTextColor}
                    fillOpacity="0.78"
                    fontSize="10"
                  >
                    {b.label.slice(0, 8)}
                  </text>
                </g>
              ))}
            </svg>
          );
        })()}

        {chartType === 'line' && (() => {
          const pts = computeLineChartPoints(chartData, 320, 180);
          const polyPoints = pts.map((p) => `${p.x},${p.y}`).join(' ');
          const accent = pts[0]?.color || '#2563EB';
          return (
            <svg viewBox="0 0 320 180" className="w-full h-full block">
              <line x1="20" y1="150" x2="306" y2="150" stroke={chartTextColor} strokeOpacity="0.22" strokeWidth="1" />
              <line x1="20" y1="86" x2="306" y2="86" stroke={chartTextColor} strokeOpacity="0.1" strokeDasharray="3 3" strokeWidth="1" />
              {pts.length > 1 && (
                <polyline
                  points={polyPoints}
                  fill="none"
                  stroke={accent}
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {pts.map((p, i) => (
                <g key={`${p.label}-${i}`}>
                  <circle cx={p.x} cy={p.y} r="5" fill={p.color} stroke="#FFFFFF" strokeWidth="1.5" />
                  <text
                    x={p.x}
                    y={Math.max(12, p.y - 9)}
                    textAnchor="middle"
                    fill={chartTextColor}
                    fontSize="10"
                    fontWeight="600"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {p.value}
                  </text>
                  <text
                    x={p.x}
                    y="166"
                    textAnchor="middle"
                    fill={chartTextColor}
                    fillOpacity="0.78"
                    fontSize="10"
                  >
                    {p.label.slice(0, 8)}
                  </text>
                </g>
              ))}
            </svg>
          );
        })()}

        {(chartType === 'pie' || chartType === 'donut') && (() => {
          const slices = computePieChartSlices(chartData, 92, 90, 74, chartType === 'donut' ? 40 : 0);
          return (
            <svg viewBox="0 0 320 180" className="w-full h-full block">
              {slices.map((s, i) => (
                <path key={`${s.label}-${i}`} d={s.path} fill={s.color} stroke="rgba(255,255,255,0.65)" strokeWidth="1.5" />
              ))}
              {slices.slice(0, 6).map((s, i) => (
                <g key={`leg-${s.label}-${i}`} transform={`translate(182, ${24 + i * 24})`}>
                  <rect x="0" y="0" width="10" height="10" rx="2.5" fill={s.color} />
                  <text
                    x="16"
                    y="9"
                    fill={chartTextColor}
                    fontSize="10.5"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {s.label.slice(0, 11)} ({s.percent}%)
                  </text>
                </g>
              ))}
            </svg>
          );
        })()}
      </div>
    </div>
  );
}
