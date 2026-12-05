import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  LayoutTemplate,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import { VZ_DESK_SUITE_APPS } from '../data/suiteApps';
import {
  BUILT_IN_TEMPLATES,
  type BuiltInTemplate,
} from '../data/templatesGallery';
import type { DeskDocType, DeskDocument, Language } from '../types/desk';
import {
  buildTemplatePreviewSummary,
  type TemplatePreviewVisual,
} from '../utils/templatePreviewEngine';
import { ServiceIcon } from './ServiceIcon';

export type AppliedTemplatePayload = Partial<DeskDocument> &
  BuiltInTemplate & {
    payload: Partial<DeskDocument>;
  };

interface TemplatesModalProps {
  isOpen: boolean;
  lang: Language;
  initialFilter?: 'all' | DeskDocType;
  initialDocType?: 'all' | DeskDocType;
  lockedDocType?: DeskDocType | null;
  activeDocTitle?: string;
  /**
   * When opened inside an active editor, applying a template updates the current document directly.
   */
  onApplyToCurrentDoc?: (
    applied: AppliedTemplatePayload,
    template: BuiltInTemplate
  ) => void;
  /**
   * Callback accepting the full BuiltInTemplate record (used by WorkspaceHome).
   */
  onSelectTemplate?: (template: BuiltInTemplate) => void;
  onCreateNewFromTemplate?: (template: BuiltInTemplate) => void;
  /**
   * Creates a brand new document from the chosen template.
   */
  onCreateFromTemplate?: (
    type: DeskDocType,
    title: string,
    payload: Partial<DeskDocument>
  ) => void;
  onClose: () => void;
}

function TemplateLayoutMiniature({ visual }: { visual: TemplatePreviewVisual }) {
  if (visual.kind === 'document') {
    return (
      <div
        className="w-full h-36 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#13161C] p-3 flex flex-col gap-1.5 overflow-hidden"
        aria-hidden="true"
      >
        <div
          className="h-1.5 w-16 rounded-full"
          style={{ backgroundColor: visual.accentColor }}
        />
        <div
          className={`flex-1 grid gap-2 overflow-hidden ${
            visual.columns >= 2 ? 'grid-cols-2' : 'grid-cols-1'
          }`}
        >
          <div className="space-y-1.5 min-w-0">
            {visual.blocks.slice(0, 4).map((block, idx) => (
              <div key={idx} className="space-y-0.5">
                {block.kind === 'h1' && (
                  <div className="text-[10px] font-bold text-slate-800 dark:text-slate-100 truncate">
                    {block.text}
                  </div>
                )}
                {block.kind === 'h2' && (
                  <div className="text-[9px] font-semibold text-blue-700 dark:text-blue-400 truncate">
                    {block.text}
                  </div>
                )}
                {block.kind === 'p' && (
                  <div className="space-y-1">
                    <div className="h-1.5 w-full rounded bg-slate-200/80 dark:bg-slate-700/70" />
                    <div className="h-1.5 w-4/5 rounded bg-slate-200/60 dark:bg-slate-700/50" />
                  </div>
                )}
                {block.kind === 'quote' && (
                  <div className="pl-2 border-l-2 border-blue-500 text-[9px] italic text-slate-600 dark:text-slate-300 truncate">
                    {block.text}
                  </div>
                )}
                {block.kind === 'table' && (
                  <div className="grid grid-cols-3 gap-0.5 pt-0.5">
                    {[0, 1, 2, 3, 4, 5].map((cell) => (
                      <div
                        key={cell}
                        className={`h-2 rounded-[2px] ${
                          cell < 3
                            ? 'bg-blue-100 dark:bg-blue-900/50'
                            : 'bg-slate-100 dark:bg-slate-800'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
          {visual.columns >= 2 && (
            <div className="space-y-1.5 border-l border-slate-100 dark:border-slate-800 pl-2 min-w-0">
              {visual.blocks.slice(2, 6).map((block, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="text-[9px] font-medium text-slate-600 dark:text-slate-300 truncate">
                    {block.text}
                  </div>
                  <div className="h-1.5 w-5/6 rounded bg-slate-200/70 dark:bg-slate-700/60" />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (visual.kind === 'sheet') {
    const formulaLookup = new Set(visual.formulaCells.map((c) => `${c.row}:${c.col}`));
    return (
      <div
        className="w-full h-36 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#13161C] overflow-hidden flex flex-col"
        aria-hidden="true"
      >
        <div
          className="grid bg-slate-100 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 text-[9px] font-mono font-semibold text-slate-700 dark:text-slate-200"
          style={{ gridTemplateColumns: `repeat(${visual.headers.length}, minmax(0, 1fr))` }}
        >
          {visual.headers.map((h, i) => (
            <div
              key={i}
              className="px-1.5 py-1 truncate border-r last:border-r-0 border-slate-200 dark:border-slate-700"
            >
              {h}
            </div>
          ))}
        </div>
        <div className="flex-1 divide-y divide-slate-100 dark:divide-slate-800">
          {visual.rows.slice(0, 4).map((row, rIdx) => (
            <div
              key={rIdx}
              className="grid text-[9px] font-mono tabular-nums"
              style={{ gridTemplateColumns: `repeat(${visual.headers.length}, minmax(0, 1fr))` }}
            >
              {row.map((val, cIdx) => {
                const isFormula = formulaLookup.has(`${rIdx}:${cIdx}`) || val.startsWith('=');
                return (
                  <div
                    key={cIdx}
                    className={`px-1.5 py-1 truncate border-r last:border-r-0 border-slate-100 dark:border-slate-800 ${
                      isFormula
                        ? 'bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {val || '—'}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (visual.kind === 'slides') {
    const themeClass =
      visual.theme === 'slate'
        ? 'bg-slate-900 text-white border-slate-700'
        : visual.theme === 'blueprint'
        ? 'bg-blue-950 text-blue-50 border-blue-800'
        : 'bg-white dark:bg-[#13161C] text-slate-900 dark:text-white border-slate-200 dark:border-slate-700';

    return (
      <div className="w-full h-36 grid grid-cols-2 gap-1.5" aria-hidden="true">
        {visual.slides.slice(0, 4).map((slide) => (
          <div
            key={slide.index}
            className={`rounded-md border p-2 flex flex-col justify-between overflow-hidden ${themeClass}`}
          >
            <div className="flex items-center justify-between gap-1">
              <span
                className="h-1 w-6 rounded-full"
                style={{ backgroundColor: visual.accentColor || '#3B82F6' }}
              />
              <span className="font-mono text-[8px] opacity-60 tabular-nums">
                {String(slide.index).padStart(2, '0')}
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-[9px] font-bold leading-tight truncate">{slide.title}</div>
              {slide.subtitle && (
                <div className="text-[8px] opacity-70 truncate mt-0.5">{slide.subtitle}</div>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (visual.kind === 'form') {
    return (
      <div
        className="w-full h-36 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#13161C] overflow-hidden flex flex-col"
        aria-hidden="true"
      >
        <div className="h-2 w-full" style={{ backgroundColor: visual.accentColor }} />
        <div className="p-2.5 space-y-2 flex-1 overflow-hidden">
          {visual.fields.slice(0, 3).map((field, idx) => (
            <div key={idx} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[9px] font-medium text-slate-700 dark:text-slate-200">
                <span className="truncate">
                  {field.label}
                  {field.required ? ' *' : ''}
                </span>
                <span className="font-mono text-[8px] text-slate-400 shrink-0">{field.type}</span>
              </div>
              <div className="h-3 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (visual.kind === 'diagram') {
    const xs = visual.nodes.map((n) => n.x);
    const ys = visual.nodes.map((n) => n.y);
    const minX = xs.length ? Math.min(...xs) - 60 : 0;
    const maxX = xs.length ? Math.max(...xs) + 180 : 400;
    const minY = ys.length ? Math.min(...ys) - 40 : 0;
    const maxY = ys.length ? Math.max(...ys) + 90 : 240;
    const nodeMap = new Map(visual.nodes.map((n) => [n.id, n]));

    return (
      <div
        className="w-full h-36 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#13161C] p-1.5 overflow-hidden"
        aria-hidden="true"
      >
        <svg
          viewBox={`${minX} ${minY} ${Math.max(200, maxX - minX)} ${Math.max(120, maxY - minY)}`}
          className="w-full h-full"
          preserveAspectRatio="xMidYMid meet"
        >
          {visual.edges.map((edge, idx) => {
            const from = nodeMap.get(edge.from);
            const to = nodeMap.get(edge.to);
            if (!from || !to) return null;
            return (
              <line
                key={idx}
                x1={from.x + 64}
                y1={from.y + 22}
                x2={to.x + 64}
                y2={to.y + 22}
                stroke="#94A3B8"
                strokeWidth="3"
                strokeDasharray="6 4"
              />
            );
          })}
          {visual.nodes.map((node) => (
            <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
              <rect
                width="128"
                height="44"
                rx={node.kind === 'start' ? 22 : 8}
                fill={node.kind === 'decision' ? '#EFF6FF' : '#F8FAFC'}
                stroke={node.kind === 'start' ? '#2563EB' : '#64748B'}
                strokeWidth="3"
              />
              <text
                x="64"
                y="26"
                textAnchor="middle"
                fontSize="14"
                fontWeight="600"
                fill="#0F172A"
              >
                {node.label.slice(0, 14)}
              </text>
            </g>
          ))}
        </svg>
      </div>
    );
  }

  if (visual.kind === 'canvas') {
    return (
      <div
        className="w-full h-36 rounded-lg border border-slate-200 dark:border-slate-700/80 overflow-hidden"
        style={{ backgroundColor: visual.background }}
        aria-hidden="true"
      >
        <svg
          viewBox={`0 0 ${Math.max(200, visual.width)} ${Math.max(120, visual.height)}`}
          className="w-full h-full"
          preserveAspectRatio="xMidYMid meet"
        >
          {visual.shapes.map((s, idx) => {
            if (s.kind === 'ellipse' || s.kind === 'circle') {
              return (
                <ellipse
                  key={idx}
                  cx={s.x + s.w / 2}
                  cy={s.y + s.h / 2}
                  rx={Math.max(8, s.w / 2)}
                  ry={Math.max(8, s.h / 2)}
                  fill={s.fill}
                  stroke={s.stroke || 'none'}
                  strokeWidth="4"
                  opacity="0.9"
                />
              );
            }
            return (
              <rect
                key={idx}
                x={s.x}
                y={s.y}
                width={Math.max(16, s.w)}
                height={Math.max(12, s.h)}
                rx="8"
                fill={s.fill}
                stroke={s.stroke || 'none'}
                strokeWidth="4"
                opacity="0.9"
              />
            );
          })}
        </svg>
      </div>
    );
  }

  if (visual.kind === 'craft3d') {
    return (
      <div
        className="w-full h-36 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-950 p-2 overflow-hidden"
        aria-hidden="true"
      >
        <svg viewBox="0 0 240 120" className="w-full h-full">
          <line x1="20" y1="98" x2="220" y2="98" stroke="#334155" strokeWidth="1" />
          <line x1="120" y1="16" x2="120" y2="108" stroke="#334155" strokeWidth="1" />
          {visual.primitives.slice(0, 6).map((p, idx) => {
            const cx = 120 + (p.x || (idx - 2) * 1.4) * 22;
            const cy = 66 - (p.y || 0) * 16 + (p.z || 0) * 8;
            return (
              <g key={idx}>
                <polygon
                  points={`${cx},${cy - 18} ${cx + 22},${cy - 6} ${cx + 22},${cy + 16} ${cx},${cy + 26} ${cx - 22},${cy + 16} ${cx - 22},${cy - 6}`}
                  fill={visual.wireframe ? 'transparent' : p.color}
                  fillOpacity="0.72"
                  stroke={p.color}
                  strokeWidth="1.5"
                />
              </g>
            );
          })}
        </svg>
      </div>
    );
  }

  if (visual.kind === 'motion') {
    return (
      <div
        className="w-full h-36 rounded-lg border border-slate-200 dark:border-slate-700/80 p-2.5 flex flex-col justify-between overflow-hidden"
        style={{ backgroundColor: visual.background }}
        aria-hidden="true"
      >
        <div className="flex items-center justify-between text-[9px] font-mono text-slate-300 tabular-nums">
          <span>0.0s</span>
          <span>{(visual.durationSec / 2).toFixed(1)}s</span>
          <span>{visual.durationSec.toFixed(1)}s</span>
        </div>
        <div className="space-y-2 flex-1 flex flex-col justify-center">
          {visual.tracks.slice(0, 4).map((tr, idx) => (
            <div key={idx} className="space-y-0.5">
              <div className="text-[8px] font-mono text-slate-300 truncate">{tr.name}</div>
              <div className="h-2 rounded-full bg-slate-800/90 relative overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    backgroundColor: tr.color,
                    width: `${Math.min(92, 35 + idx * 16)}%`,
                    marginLeft: `${Math.min(20, idx * 6)}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (visual.kind === 'chart') {
    const pts = visual.points;
    const ys = pts.map((p) => p.y);
    const minY = ys.length ? Math.min(...ys) : 0;
    const maxY = ys.length ? Math.max(...ys) : 10;
    const spanY = Math.max(0.001, maxY - minY);
    const xs = pts.map((p) => p.x);
    const minX = xs.length ? Math.min(...xs) : 0;
    const maxX = xs.length ? Math.max(...xs) : 10;
    const spanX = Math.max(0.001, maxX - minX);

    return (
      <div
        className="w-full h-36 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#13161C] p-2.5 flex flex-col justify-between overflow-hidden"
        aria-hidden="true"
      >
        <svg viewBox="0 0 220 92" className="w-full flex-1">
          <line x1="16" y1="80" x2="208" y2="80" stroke="#CBD5E1" strokeWidth="1" />
          <line x1="16" y1="10" x2="16" y2="80" stroke="#CBD5E1" strokeWidth="1" />
          {visual.mode === 'bars' &&
            pts.map((pt, idx) => {
              const bw = Math.max(10, Math.floor(170 / Math.max(1, pts.length)) - 4);
              const bh = Math.max(6, ((pt.y - minY) / spanY) * 62);
              const bx = 22 + idx * (bw + 4);
              return (
                <rect
                  key={idx}
                  x={bx}
                  y={80 - bh}
                  width={bw}
                  height={bh}
                  rx="2"
                  fill="#2563EB"
                  opacity="0.85"
                />
              );
            })}
          {visual.mode === 'line' && pts.length > 1 && (
            <polyline
              fill="none"
              stroke="#2563EB"
              strokeWidth="2.2"
              points={pts
                .map((pt) => {
                  const px = 18 + ((pt.x - minX) / spanX) * 186;
                  const py = 76 - ((pt.y - minY) / spanY) * 60;
                  return `${px.toFixed(1)},${py.toFixed(1)}`;
                })
                .join(' ')}
            />
          )}
          {visual.mode === 'scatter' && (
            <>
              <line
                x1="22"
                y1="72"
                x2="202"
                y2="18"
                stroke="#059669"
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
              {pts.map((pt, idx) => {
                const px = 22 + ((pt.x - minX) / spanX) * 178;
                const py = 74 - ((pt.y - minY) / spanY) * 58;
                return <circle key={idx} cx={px} cy={py} r="3.5" fill="#2563EB" />;
              })}
            </>
          )}
        </svg>
        <div className="flex items-center justify-between text-[9px] font-mono text-slate-500 dark:text-slate-400 truncate">
          <span className="truncate">{visual.formulaPreview || `${visual.xLabel} vs ${visual.yLabel}`}</span>
          <span className="shrink-0 ml-2">{visual.yLabel}</span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-full h-36 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#13161C] p-2.5 space-y-2 overflow-hidden"
      aria-hidden="true"
    >
      {visual.rows.slice(0, 3).map((row, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-2 pb-1.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-slate-800 dark:text-slate-100 truncate">
              {row.title}
            </div>
            <div className="text-[9px] text-slate-500 dark:text-slate-400 truncate">
              {row.subtitle}
            </div>
          </div>
          <span className="font-mono text-[9px] text-blue-600 dark:text-blue-400 shrink-0 tabular-nums">
            {row.meta}
          </span>
        </div>
      ))}
    </div>
  );
}

export function TemplatesModal({
  isOpen,
  lang,
  initialFilter,
  initialDocType,
  lockedDocType = null,
  onApplyToCurrentDoc,
  onSelectTemplate,
  onCreateNewFromTemplate,
  onCreateFromTemplate,
  onClose,
}: TemplatesModalProps) {
  const t = DESK_COPY[lang];
  const [selectedType, setSelectedType] = useState<'all' | DeskDocType>(
    lockedDocType ?? initialDocType ?? initialFilter ?? 'all'
  );
  const [query, setQuery] = useState('');
  const [appliedFlashId, setAppliedFlashId] = useState<string | null>(null);
  const [expandedPreviewIds, setExpandedPreviewIds] = useState<string[]>([]);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');

  useEffect(() => {
    if (isOpen) {
      setSelectedType(lockedDocType ?? initialDocType ?? initialFilter ?? 'all');
    }
  }, [isOpen, lockedDocType, initialDocType, initialFilter]);

  useEffect(() => {
    if (!isOpen) {
      setExpandedPreviewIds([]);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const togglePreview = (templateId: string) => {
    setExpandedPreviewIds((prev) =>
      prev.includes(templateId)
        ? prev.filter((id) => id !== templateId)
        : [...prev, templateId]
    );
  };

  const effectiveType = lockedDocType ?? selectedType;
  const lockedAppSpec = lockedDocType
    ? VZ_DESK_SUITE_APPS.find((a) => a.docType === lockedDocType) || null
    : null;

  const filteredTemplates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return BUILT_IN_TEMPLATES.filter((tpl) => {
      if (effectiveType !== 'all' && tpl.docType !== effectiveType) return false;
      if (!q) return true;
      return (
        tpl.name[lang].toLowerCase().includes(q) ||
        tpl.description[lang].toLowerCase().includes(q) ||
        tpl.category[lang].toLowerCase().includes(q) ||
        tpl.badge.toLowerCase().includes(q) ||
        tpl.docType.toLowerCase().includes(q)
      );
    });
  }, [lang, query, effectiveType]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/60 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'id' ? 'Galeri Template VZ Desk' : 'VZ Desk Template Gallery'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl max-h-[90dvh] rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <LayoutTemplate className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                {lockedAppSpec
                  ? lang === 'id'
                    ? `Galeri Template ${lockedAppSpec.name[lang]}`
                    : `${lockedAppSpec.name[lang]} Template Gallery`
                  : lang === 'id'
                  ? 'Galeri Template Bawaan VZ Desk (17 Aplikasi)'
                  : 'VZ Desk Built-In Template Gallery (17 Apps)'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {lockedAppSpec
                  ? `${lockedAppSpec.domain} · ${lockedAppSpec.reference[lang]}`
                  : lang === 'id'
                  ? 'Standar Google Workspace, Microsoft Office, LibreOffice, Mendeley (cite.vz.gay) & OJS (journal.vz.gay)'
                  : 'Google Workspace, Microsoft Office, LibreOffice, Mendeley (cite.vz.gay) & OJS (journal.vz.gay) standards'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close template gallery"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & App Filter Tabs */}
        <div className="px-4 sm:px-6 py-3 bg-[#FAFAFA] dark:bg-[#0E1117] border-b border-slate-200 dark:border-[#232732] space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  lockedAppSpec
                    ? lang === 'id'
                      ? `Cari template ${lockedAppSpec.name[lang]}...`
                      : `Search ${lockedAppSpec.name[lang]} templates...`
                    : lang === 'id'
                    ? 'Cari template (Skripsi, Mail Merge, Invoice, OneNote, Jurnal OJS, 3D, OLS)...'
                    : 'Search templates (Thesis, Mail Merge, Invoice, OneNote, OJS Journal, 3D, OLS)...'
                }
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
              />
            </div>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
              {filteredTemplates.length} templates
            </span>
          </div>

          {!lockedDocType && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedType('all')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  selectedType === 'all'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:border-blue-500'
                }`}
              >
                {lang === 'id' ? 'Semua Aplikasi (17)' : 'All Apps (17)'}
              </button>
              {VZ_DESK_SUITE_APPS.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => setSelectedType(app.docType)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    selectedType === app.docType
                      ? 'bg-blue-600 text-white'
                      : 'bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:border-blue-500'
                  }`}
                >
                  <ServiceIcon name={app.iconName} className="w-3.5 h-3.5" />
                  <span>{app.name[lang]}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Template Grid */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {filteredTemplates.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              {lang === 'id'
                ? 'Tidak ada template yang cocok dengan pencarian Anda.'
                : 'No templates match your search.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredTemplates.map((tpl) => {
                const docMeta = t.docTypes[tpl.docType];
                const appSpec = VZ_DESK_SUITE_APPS.find((a) => a.docType === tpl.docType);
                const isFlashed = appliedFlashId === tpl.id;
                const isExpanded = expandedPreviewIds.includes(tpl.id);
                const preview = isExpanded ? buildTemplatePreviewSummary(tpl, lang) : null;

                return (
                  <div
                    key={tpl.id}
                    data-testid={`template-card-${tpl.id}`}
                    className={`p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#0E1117] border transition-colors flex flex-col justify-between gap-3 ${
                      isExpanded
                        ? 'sm:col-span-2 lg:col-span-3 border-blue-500/80 dark:border-blue-500/70 bg-white dark:bg-[#13161C]'
                        : 'border-slate-200 dark:border-[#232732] hover:border-blue-500/70'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-blue-600 dark:text-blue-400">
                          <ServiceIcon name={appSpec?.iconName || 'FileText'} className="w-3.5 h-3.5" />
                          <span>{docMeta.label}</span>
                        </span>
                        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          {tpl.badge}
                        </span>
                      </div>

                      <div className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {tpl.category[lang]}
                      </div>
                      <h3 className="mt-0.5 font-display text-sm font-semibold text-slate-900 dark:text-white">
                        {tpl.name[lang]}
                      </h3>
                      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {tpl.description[lang]}
                      </p>

                      {/* Expandable Inline Layout Miniature & Structural Summary */}
                      {isExpanded && preview && (
                        <div
                          id={`template-preview-${tpl.id}`}
                          data-testid={`template-preview-panel-${tpl.id}`}
                          className="mt-3.5 pt-3.5 border-t border-slate-200 dark:border-[#232732] space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              {lang === 'id'
                                ? 'Pratinjau Interaktif & Struktur Dokumen'
                                : 'Interactive Preview & Document Structure'}
                            </span>
                            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] p-0.5">
                              <button
                                type="button"
                                data-testid={`template-preview-viewport-desktop-${tpl.id}`}
                                onClick={() => setPreviewViewport('desktop')}
                                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer transition-colors ${
                                  previewViewport === 'desktop'
                                    ? 'bg-blue-600 text-white'
                                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                                }`}
                              >
                                Desktop (100%)
                              </button>
                              <button
                                type="button"
                                data-testid={`template-preview-viewport-mobile-${tpl.id}`}
                                onClick={() => setPreviewViewport('mobile')}
                                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer transition-colors ${
                                  previewViewport === 'mobile'
                                    ? 'bg-blue-600 text-white'
                                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                                }`}
                              >
                                Mobile (390px)
                              </button>
                            </div>
                          </div>

                          <div
                            className={
                              previewViewport === 'mobile'
                                ? 'mx-auto max-w-[390px] w-full rounded-xl border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] p-3 space-y-3 transition-all'
                                : 'grid grid-cols-1 md:grid-cols-[260px_1fr] gap-4 items-start transition-all'
                            }
                          >
                            <div className="space-y-1.5">
                              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                {lang === 'id' ? 'Miniatur Tata Letak' : 'Layout Miniature'}
                              </div>
                              <TemplateLayoutMiniature visual={preview.visual} />
                            </div>

                            <div className="min-w-0 space-y-2.5">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                                {preview.metrics.map((metric, idx) => (
                                  <span key={idx} className="inline-flex items-center gap-2">
                                    {idx > 0 && (
                                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                                        ·
                                      </span>
                                    )}
                                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                                      {metric}
                                    </span>
                                  </span>
                                ))}
                              </div>

                              <div className="space-y-1">
                                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                  {preview.outlineTitle}
                                </div>
                                <ul className="divide-y divide-slate-100 dark:divide-[#1E232D] rounded-lg border border-slate-200/80 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117]">
                                  {preview.items.map((item, idx) => (
                                    <li
                                      key={idx}
                                      className="px-3 py-1.5 flex items-baseline justify-between gap-3 text-xs"
                                    >
                                      <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                        {item.primary}
                                      </span>
                                      {item.secondary && (
                                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[48%] text-right tabular-nums">
                                          {item.secondary}
                                        </span>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="pt-2.5 border-t border-slate-200/70 dark:border-[#1E232D] flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => togglePreview(tpl.id)}
                        aria-expanded={isExpanded}
                        aria-controls={`template-preview-${tpl.id}`}
                        data-testid={`template-preview-toggle-${tpl.id}`}
                        className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                          isExpanded
                            ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-300 hover:border-blue-500'
                        }`}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>
                          {isExpanded
                            ? lang === 'id'
                              ? 'Tutup Pratinjau'
                              : 'Hide Preview'
                            : lang === 'id'
                            ? 'Pratinjau'
                            : 'Preview'}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {onApplyToCurrentDoc && (
                        <button
                          type="button"
                          onClick={() => {
                            onApplyToCurrentDoc(
                              {
                                ...tpl,
                                ...tpl.payload,
                                payload: tpl.payload,
                              },
                              tpl
                            );
                            setAppliedFlashId(tpl.id);
                            window.setTimeout(() => {
                              setAppliedFlashId(null);
                              onClose();
                            }, 350);
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
                        >
                          {isFlashed ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>{lang === 'id' ? 'Diterapkan!' : 'Applied!'}</span>
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>
                                {lang === 'id' ? 'Pakai di Berkas Ini' : 'Apply to Current File'}
                              </span>
                            </>
                          )}
                        </button>
                      )}

                      {(onCreateFromTemplate || onSelectTemplate || onCreateNewFromTemplate) && (
                        <button
                          type="button"
                          onClick={() => {
                            if (onCreateNewFromTemplate) {
                              onCreateNewFromTemplate(tpl);
                            } else if (onSelectTemplate) {
                              onSelectTemplate(tpl);
                            } else if (onCreateFromTemplate) {
                              onCreateFromTemplate(tpl.docType, tpl.name[lang], tpl.payload);
                            }
                            onClose();
                          }}
                          className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                            onApplyToCurrentDoc
                              ? 'border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:border-blue-500'
                              : 'flex-1 bg-blue-600 hover:bg-blue-700 text-white'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>
                            {lang === 'id' ? 'Buat Berkas Baru' : 'Create New File'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

