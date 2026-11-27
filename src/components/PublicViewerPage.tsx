import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, EyeOff, Globe, Send, ShieldCheck } from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import type { DeskDocument, HostContext, Language, LegalTab } from '../types/desk';
import {
  APP_SUBDOMAIN_MAP,
  buildUgcSeoMeta,
  buildUnlistedShareUrl,
  UGC_ALIAS_HOST,
  UGC_CANONICAL_HOST,
  type UgcSeoMeta,
} from '../utils/hybridRouter';
import { splitSlides } from '../utils/markdownEngine';
import { computeOlsRegression, evaluateScientificExpr, isSafeDesignImageHref } from '../utils/quantEngine';
import { applyClientSeoMeta, buildSubdomainSeoMeta } from '../utils/seoManager';
import { evaluateSheet, formatCellRef } from '../utils/sheetEngine';
import { BrandFooter } from './BrandFooter';
import { MarkdownRenderer } from './editors/MarkdownRenderer';

interface PublicViewerPageProps {
  hostContext: HostContext;
  lang: Language;
  onExitToDesk: () => void;
  onSwitchUgcSlug: (slug: string, asAlias?: boolean) => void;
  onOpenLegal: (tab: LegalTab) => void;
  onOpenChangelog: () => void;
}

export function PublicViewerPage({
  hostContext,
  lang,
  onExitToDesk,
  onSwitchUgcSlug,
  onOpenLegal,
  onOpenChangelog,
}: PublicViewerPageProps) {
  const t = DESK_COPY[lang];
  const [doc, setDoc] = useState<DeskDocument | null>(null);
  const [seo, setSeo] = useState<UgcSeoMeta | null>(null);
  const [directory, setDirectory] = useState<{ document: DeskDocument; seo: UgcSeoMeta }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Interactive VZ Forms respondent state on forms.vz.gay/s/<token> or view.vz.gay/<slug>
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [formRespondent, setFormRespondent] = useState('');
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formSubmitted, setFormSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setDoc(null);
    setFormValues({});
    setFormSubmitted(false);
    setFormError(null);

    const load = async () => {
      try {
        if (hostContext.mode === 'unlisted' && hostContext.shareToken) {
          const res = await fetch(`/api/public/unlisted/${encodeURIComponent(hostContext.shareToken)}`);
          const data = (await res.json()) as { document?: DeskDocument; error?: string };
          if (!res.ok || !data.document) {
            throw new Error(data.error || 'Tautan tidak ditemukan atau sudah dicabut.');
          }
          if (active) {
            setDoc(data.document);
            setSeo(buildUgcSeoMeta(data.document));
          }
        } else if (hostContext.mode === 'ugc' && hostContext.slug) {
          const res = await fetch(`/api/public/ugc/${encodeURIComponent(hostContext.slug)}`);
          const data = (await res.json()) as { document?: DeskDocument; seo?: UgcSeoMeta; error?: string };
          if (!res.ok || !data.document) {
            throw new Error(data.error || 'Publikasi tidak ditemukan di view.vz.gay.');
          }
          if (active) {
            setDoc(data.document);
            setSeo(data.seo || buildUgcSeoMeta(data.document));
          }
        } else {
          const res = await fetch('/api/public/ugc');
          const data = (await res.json()) as { items?: { document: DeskDocument; seo: UgcSeoMeta }[] };
          if (active) {
            setDirectory(data.items || []);
          }
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load public content');
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [hostContext.mode, hostContext.shareToken, hostContext.slug]);

  // Synchronize document <head> SEO & Robots tags dynamically
  useEffect(() => {
    const computedSeo = buildSubdomainSeoMeta({
      hostContext,
      lang,
      activeDoc: doc,
    });
    applyClientSeoMeta(computedSeo);
  }, [doc, seo, hostContext, lang]);

  const handlePublicFormSubmit = async (e: React.FormEvent, item: DeskDocument) => {
    e.preventDefault();
    if (!item.formData) return;
    setFormError(null);
    for (const field of item.formData.fields) {
      if (field.required && !(formValues[field.id] || '').trim()) {
        setFormError(
          lang === 'id'
            ? `Kolom wajib "${field.label}" belum diisi.`
            : `Required field "${field.label}" is missing.`
        );
        return;
      }
    }
    setFormSubmitting(true);
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(item.id)}/responses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          respondent: formRespondent.trim() || 'Responden forms.vz.gay',
          values: formValues,
        }),
      });
      if (!res.ok) {
        throw new Error(
          lang === 'id' ? 'Gagal mengirim respons formulir.' : 'Failed to submit form response.'
        );
      }
      setFormSubmitted(true);
      setFormValues({});
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Error');
    } finally {
      setFormSubmitting(false);
    }
  };

  const renderDocumentBody = (item: DeskDocument) => {
    if (item.type === 'docs') {
      return <MarkdownRenderer markdown={item.docContent || ''} />;
    }
    if (item.type === 'sheets' && item.sheetData) {
      const sheet = item.sheetData;
      const evaluated = evaluateSheet(sheet);
      return (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-[#232732]">
          <table className="w-full text-xs border-collapse font-mono tabular-nums">
            <tbody>
              {Array.from({ length: sheet.rows }, (_, r) => {
                const hasRow = Array.from({ length: sheet.columns }, (_, c) => sheet.cells[formatCellRef(c, r)]).some(Boolean);
                if (!hasRow) return null;
                return (
                  <tr key={r} className="border-b border-slate-100 dark:border-[#1E232D]">
                    {Array.from({ length: sheet.columns }, (_, c) => {
                      const ref = formatCellRef(c, r);
                      const val = evaluated[ref]?.display ?? sheet.cells[ref] ?? '';
                      return (
                        <td
                          key={ref}
                          className={`px-3 py-2 ${r === 0 ? 'font-semibold bg-slate-50 dark:bg-[#161A23]' : ''}`}
                        >
                          {val}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }
    if (item.type === 'presentations' && item.presentationData) {
      const slides = splitSlides(item.presentationData.markdown);
      return (
        <div className="space-y-6">
          {slides.map((s, idx) => (
            <section
              key={idx}
              className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
            >
              <div className="font-mono text-xs text-slate-400 mb-3">
                Slide {idx + 1} / {slides.length}
              </div>
              <MarkdownRenderer markdown={s.markdown} />
            </section>
          ))}
        </div>
      );
    }
    if (item.type === 'flowcharts' && item.flowchartData) {
      const { nodes, edges } = item.flowchartData;
      return (
        <svg viewBox="0 0 840 440" className="w-full rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
          {edges.map((e) => {
            const from = nodes.find((n) => n.id === e.from);
            const to = nodes.find((n) => n.id === e.to);
            if (!from || !to) return null;
            return (
              <line
                key={e.id}
                x1={from.x + 95}
                y1={from.y + 30}
                x2={to.x + 95}
                y2={to.y + 30}
                stroke="#64748B"
                strokeWidth="2"
              />
            );
          })}
          {nodes.map((n) => (
            <g key={n.id} transform={`translate(${n.x}, ${n.y})`}>
              <rect width="190" height="60" rx="10" fill="#EFF6FF" stroke="#2563EB" strokeWidth="1.5" />
              <text x="12" y="26" fill="#0F172A" fontSize="13" fontWeight="700">
                {n.label}
              </text>
              {n.sublabel && (
                <text x="12" y="44" fill="#475569" fontSize="10">
                  {n.sublabel.slice(0, 26)}
                </text>
              )}
            </g>
          ))}
        </svg>
      );
    }
    if (item.type === 'ekonometrics' && item.ekonometricsData) {
      const ols = computeOlsRegression(item.ekonometricsData.rows);
      return (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono text-sm">
            Ŷ = {ols.intercept.toFixed(4)} + {ols.slope.toFixed(4)}·X · R² = {ols.rSquared.toFixed(4)} · r = {ols.r.toFixed(4)}
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-[#232732]">
            <table className="w-full text-xs text-left font-mono tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#161A23]">
                  <th className="py-2 px-3">Label</th>
                  <th className="py-2 px-3 text-right">{item.ekonometricsData.xLabel}</th>
                  <th className="py-2 px-3 text-right">{item.ekonometricsData.yLabel}</th>
                  <th className="py-2 px-3 text-right">Ŷ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D]">
                {ols.points.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 px-3">{p.label}</td>
                    <td className="py-2 px-3 text-right">{p.x}</td>
                    <td className="py-2 px-3 text-right">{p.y}</td>
                    <td className="py-2 px-3 text-right">{p.yHat.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }
    if (item.type === 'math' && item.mathData) {
      return (
        <div className="space-y-2.5">
          {item.mathData.blocks.map((b) => {
            const res = evaluateScientificExpr(b.expression);
            return (
              <div
                key={b.id}
                className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex justify-between gap-3 text-sm"
              >
                <div>
                  <div className="font-semibold">{b.label}</div>
                  <div className="font-mono text-xs text-slate-500">{b.expression}</div>
                </div>
                <div className="font-mono font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                  {res.ok ? `= ${Number(res.value.toFixed(6))}` : res.error}
                </div>
              </div>
            );
          })}
        </div>
      );
    }
    if (item.type === 'diary' && item.diaryData) {
      return (
        <div className="space-y-4">
          {item.diaryData.entries.map((e) => (
            <article key={e.id} className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-2">
              <div className="font-mono text-xs text-slate-500">{e.date} · {e.tags.join(', ')}</div>
              <h3 className="font-display text-lg font-bold">{e.title}</h3>
              <MarkdownRenderer markdown={e.body} />
            </article>
          ))}
        </div>
      );
    }
    if (item.type === 'press' && item.pressData) {
      return (
        <article className="p-8 rounded-xl bg-white text-slate-900 border border-slate-200 space-y-5">
          <div className="font-mono text-xs text-slate-500">{item.pressData.masthead} · {item.pressData.issueLabel}</div>
          <h2 className="font-display text-2xl font-bold">{item.pressData.leadTitle}</h2>
          <p className="text-sm text-slate-700">{item.pressData.leadSummary}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-3 border-t border-slate-200">
            {item.pressData.sections.map((s) => (
              <div key={s.id} className="space-y-1">
                <div className="font-mono text-xs text-blue-700">{s.kicker}</div>
                <h3 className="font-display font-bold">{s.heading}</h3>
                <p className="text-sm text-slate-700 leading-relaxed">{s.body}</p>
              </div>
            ))}
          </div>
        </article>
      );
    }
    if (item.type === 'draw' && item.drawData) {
      const renderPolygonPoints = (kind: string, x: number, y: number, w: number, h: number) => {
        const cx = x + w / 2;
        const cy = y + h / 2;
        if (kind === 'diamond') return `${cx},${y} ${x + w},${cy} ${cx},${y + h} ${x},${cy}`;
        if (kind === 'triangle') return `${cx},${y} ${x + w},${y + h} ${x},${y + h}`;
        const outerR = Math.min(Math.abs(w), Math.abs(h)) / 2;
        const innerR = outerR * 0.42;
        const pts: string[] = [];
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? outerR : innerR;
          const angle = (Math.PI / 5) * i - Math.PI / 2;
          pts.push(`${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`);
        }
        return pts.join(' ');
      };
      return (
        <svg
          viewBox={`0 0 ${item.drawData.width} ${item.drawData.height}`}
          className="w-full rounded-xl border border-slate-200 dark:border-[#232732]"
          style={{ backgroundColor: item.drawData.background }}
        >
          <defs>
            <marker
              id="pub-draw-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="context-stroke" />
            </marker>
          </defs>
          {item.drawData.shapes.map((s) => {
            const opacity = typeof s.opacity === 'number' ? s.opacity : 1;
            const dashArray =
              s.dash === 'dashed' ? '8 5' : s.dash === 'dotted' ? '2 5' : undefined;
            const transform = s.rotation
              ? `rotate(${s.rotation} ${s.x + s.w / 2} ${s.y + s.h / 2})`
              : undefined;

            if (s.kind === 'path' && Array.isArray(s.points) && s.points.length > 0) {
              const d = s.points
                .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
                .join(' ');
              return (
                <path
                  key={s.id}
                  d={d}
                  fill="none"
                  stroke={s.stroke}
                  strokeWidth={s.strokeWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={dashArray}
                  opacity={opacity}
                  transform={transform}
                />
              );
            }
            if (s.kind === 'ellipse') {
              return (
                <ellipse
                  key={s.id}
                  cx={s.x + s.w / 2}
                  cy={s.y + s.h / 2}
                  rx={Math.abs(s.w / 2)}
                  ry={Math.abs(s.h / 2)}
                  fill={s.fill}
                  stroke={s.stroke}
                  strokeWidth={s.strokeWidth}
                  strokeDasharray={dashArray}
                  opacity={opacity}
                  transform={transform}
                />
              );
            }
            if (s.kind === 'line' || s.kind === 'arrow') {
              return (
                <line
                  key={s.id}
                  x1={s.x}
                  y1={s.y}
                  x2={s.x + s.w}
                  y2={s.y + s.h}
                  stroke={s.stroke}
                  strokeWidth={s.strokeWidth}
                  strokeLinecap="round"
                  strokeDasharray={dashArray}
                  markerEnd={s.kind === 'arrow' ? 'url(#pub-draw-arrow)' : undefined}
                  opacity={opacity}
                  transform={transform}
                />
              );
            }
            if (s.kind === 'diamond' || s.kind === 'triangle' || s.kind === 'star') {
              return (
                <polygon
                  key={s.id}
                  points={renderPolygonPoints(s.kind, s.x, s.y, s.w, s.h)}
                  fill={s.fill}
                  stroke={s.stroke}
                  strokeWidth={s.strokeWidth}
                  strokeDasharray={dashArray}
                  opacity={opacity}
                  transform={transform}
                />
              );
            }
            if (s.kind === 'cylinder') {
              const rx = Math.abs(s.w / 2);
              const ry = Math.min(16, Math.abs(s.h) * 0.22);
              const cx = s.x + s.w / 2;
              return (
                <g key={s.id} opacity={opacity} transform={transform}>
                  <rect
                    x={s.x}
                    y={s.y + ry}
                    width={s.w}
                    height={Math.max(4, s.h - ry * 2)}
                    fill={s.fill}
                    stroke={s.stroke}
                    strokeWidth={s.strokeWidth}
                    strokeDasharray={dashArray}
                  />
                  <ellipse cx={cx} cy={s.y + s.h - ry} rx={rx} ry={ry} fill={s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} />
                  <ellipse cx={cx} cy={s.y + ry} rx={rx} ry={ry} fill={s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} />
                </g>
              );
            }
            if (s.kind === 'callout') {
              const bodyH = Math.max(24, s.h - 14);
              return (
                <g key={s.id} opacity={opacity} transform={transform}>
                  <rect
                    x={s.x}
                    y={s.y}
                    width={s.w}
                    height={bodyH}
                    rx="10"
                    fill={s.fill}
                    stroke={s.stroke}
                    strokeWidth={s.strokeWidth}
                    strokeDasharray={dashArray}
                  />
                  <polygon
                    points={`${s.x + 22},${s.y + bodyH} ${s.x + 38},${s.y + bodyH} ${s.x + 18},${s.y + s.h}`}
                    fill={s.fill}
                    stroke={s.stroke}
                    strokeWidth={s.strokeWidth}
                  />
                  {s.text && (
                    <text
                      x={s.x + s.w / 2}
                      y={s.y + bodyH / 2 + 5}
                      textAnchor="middle"
                      fill={s.stroke}
                      fontSize={s.fontSize || 14}
                      fontWeight="600"
                    >
                      {s.text}
                    </text>
                  )}
                </g>
              );
            }
            if (s.kind === 'text') {
              const fs = s.fontSize || 18;
              return (
                <text
                  key={s.id}
                  x={s.x}
                  y={s.y + fs}
                  fill={s.stroke || s.fill}
                  fontSize={fs}
                  fontWeight="700"
                  opacity={opacity}
                  transform={transform}
                >
                  {s.text || ''}
                </text>
              );
            }
            return (
              <g key={s.id} opacity={opacity} transform={transform}>
                <rect
                  x={s.x}
                  y={s.y}
                  width={s.w}
                  height={s.h}
                  rx="8"
                  fill={s.fill}
                  stroke={s.stroke}
                  strokeWidth={s.strokeWidth}
                  strokeDasharray={dashArray}
                />
                {s.text && (
                  <text
                    x={s.x + s.w / 2}
                    y={s.y + s.h / 2 + 5}
                    textAnchor="middle"
                    fill={s.stroke}
                    fontSize={s.fontSize || 14}
                    fontWeight="600"
                  >
                    {s.text}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      );
    }
    if (item.type === 'design' && item.designData) {
      return (
        <svg
          viewBox={`0 0 ${item.designData.width} ${item.designData.height}`}
          className="w-full rounded-xl border border-slate-200 dark:border-[#232732]"
          style={{ backgroundColor: item.designData.background }}
        >
          {item.designData.layers.map((l) => {
            const transform = l.rotation
              ? `rotate(${l.rotation} ${l.x + l.w / 2} ${l.y + l.h / 2})`
              : undefined;
            const fontStack =
              l.fontFamily === 'mono'
                ? 'JetBrains Mono, monospace'
                : l.fontFamily === 'serif'
                ? 'Georgia, serif'
                : 'Plus Jakarta Sans, sans-serif';
            const fontWeight = l.fontWeight === 'normal' ? '400' : l.fontWeight === 'semibold' ? '600' : '700';

            if (l.kind === 'text') {
              return (
                <text
                  key={l.id}
                  x={l.x}
                  y={l.y + (l.fontSize || 24)}
                  fill={l.textColor || l.fill}
                  fontSize={l.fontSize || 24}
                  fontFamily={fontStack}
                  fontWeight={fontWeight}
                  opacity={l.opacity}
                  transform={transform}
                >
                  {l.text || ''}
                </text>
              );
            }
            if (l.kind === 'badge') {
              const fs = l.fontSize || 13;
              return (
                <g key={l.id} opacity={l.opacity} transform={transform}>
                  <rect x={l.x} y={l.y} width={l.w} height={l.h} rx={l.radius ?? 999} fill={l.fill} />
                  <text
                    x={l.x + l.w / 2}
                    y={l.y + l.h / 2 + fs * 0.35}
                    textAnchor="middle"
                    fill={l.textColor || '#FFFFFF'}
                    fontSize={fs}
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {l.text || l.name}
                  </text>
                </g>
              );
            }
            if (l.kind === 'line') {
              return (
                <line
                  key={l.id}
                  x1={l.x}
                  y1={l.y}
                  x2={l.x + l.w}
                  y2={l.y + l.h}
                  stroke={l.stroke || l.fill}
                  strokeWidth={l.strokeWidth || 3}
                  strokeLinecap="round"
                  opacity={l.opacity}
                  transform={transform}
                />
              );
            }
            if (l.kind === 'image' && isSafeDesignImageHref(l.imageUrl)) {
              const f = l.filters;
              const filterStr = f
                ? `brightness(${f.brightness}%) contrast(${f.contrast}%) saturate(${f.saturate}%) grayscale(${f.grayscale}%) sepia(${f.sepia}%) blur(${f.blur}px) hue-rotate(${f.hueRotate}deg)`
                : undefined;
              return (
                <image
                  key={l.id}
                  href={l.imageUrl}
                  x={l.x}
                  y={l.y}
                  width={l.w}
                  height={l.h}
                  preserveAspectRatio="xMidYMid slice"
                  opacity={l.opacity}
                  transform={transform}
                  style={{ filter: filterStr }}
                />
              );
            }
            if (l.kind === 'circle') {
              return (
                <ellipse
                  key={l.id}
                  cx={l.x + l.w / 2}
                  cy={l.y + l.h / 2}
                  rx={Math.abs(l.w / 2)}
                  ry={Math.abs(l.h / 2)}
                  fill={l.fill}
                  opacity={l.opacity}
                  transform={transform}
                />
              );
            }
            return (
              <rect
                key={l.id}
                x={l.x}
                y={l.y}
                width={l.w}
                height={l.h}
                rx={l.radius || 0}
                fill={l.fill}
                opacity={l.opacity}
                transform={transform}
              />
            );
          })}
        </svg>
      );
    }
    if (item.type === 'forms' && item.formData) {
      return (
        <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-5">
          <div className="flex items-center justify-between gap-2 text-xs font-mono text-blue-600 dark:text-blue-400">
            <span>forms.vz.gay · {lang === 'id' ? 'Formulir Responden Aktif' : 'Live Respondent Form'}</span>
          </div>
          {item.formData.description && (
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {item.formData.description}
            </p>
          )}

          {formSubmitted ? (
            <div className="p-6 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-center space-y-3">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto" />
              <div className="font-display text-base font-bold text-emerald-900 dark:text-emerald-200">
                {lang === 'id'
                  ? 'Terima kasih! Respons Anda telah berhasil dikirim.'
                  : 'Thank you! Your response has been recorded.'}
              </div>
              <button
                type="button"
                onClick={() => setFormSubmitted(false)}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium cursor-pointer"
              >
                {lang === 'id' ? 'Kirim Respons Lain' : 'Submit Another Response'}
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => handlePublicFormSubmit(e, item)} className="space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {lang === 'id' ? 'Identitas / Email Responden (Opsional)' : 'Respondent Name / Email (Optional)'}
                </label>
                <input
                  type="text"
                  value={formRespondent}
                  onChange={(e) => setFormRespondent(e.target.value)}
                  placeholder="nama@domain.com"
                  className="w-full px-3.5 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                />
              </div>

              {item.formData.fields.map((f) => (
                <div key={f.id}>
                  <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                    <span>{f.label}</span>
                    {f.required && <span className="text-rose-500 ml-1">*</span>}
                  </label>

                  {f.type === 'textarea' ? (
                    <textarea
                      required={f.required}
                      rows={3}
                      value={formValues[f.id] ?? ''}
                      onChange={(e) =>
                        setFormValues((prev) => ({ ...prev, [f.id]: e.target.value }))
                      }
                      placeholder={f.placeholder}
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                    />
                  ) : f.type === 'select' ? (
                    <select
                      required={f.required}
                      value={formValues[f.id] ?? ''}
                      onChange={(e) =>
                        setFormValues((prev) => ({ ...prev, [f.id]: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                    >
                      <option value="">-- {lang === 'id' ? 'Pilih' : 'Select'} --</option>
                      {(f.options ?? []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : f.type === 'rating' ? (
                    <div className="flex items-center gap-2">
                      {[1, 2, 3, 4, 5].map((n) => {
                        const active = formValues[f.id] === String(n);
                        return (
                          <button
                            key={n}
                            type="button"
                            onClick={() =>
                              setFormValues((prev) => ({ ...prev, [f.id]: String(n) }))
                            }
                            className={`w-10 h-10 rounded-lg border font-mono text-sm font-semibold cursor-pointer ${
                              active
                                ? 'bg-blue-600 border-blue-600 text-white'
                                : 'bg-[#FAFAFA] dark:bg-[#0B0D11] border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {n}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <input
                      type={f.type === 'email' ? 'email' : f.type === 'number' ? 'number' : 'text'}
                      required={f.required}
                      value={formValues[f.id] ?? ''}
                      onChange={(e) =>
                        setFormValues((prev) => ({ ...prev, [f.id]: e.target.value }))
                      }
                      placeholder={f.placeholder}
                      className="w-full px-3.5 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                    />
                  )}
                </div>
              ))}

              <button
                type="submit"
                disabled={formSubmitting}
                className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{item.formData.submitLabel || (lang === 'id' ? 'Kirim Respons' : 'Submit')}</span>
              </button>
            </form>
          )}
        </div>
      );
    }
    if (item.type === 'metrics' && item.metricsData) {
      const totalViews = item.metricsData.series.reduce((sum, pt) => sum + pt.views, 0);
      const totalVisitors = item.metricsData.series.reduce((sum, pt) => sum + pt.visitors, 0);
      const totalUgcReads = item.metricsData.series.reduce((sum, pt) => sum + pt.ugcReads, 0);
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
              <div className="text-xs text-slate-500">Views ({item.metricsData.period})</div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {totalViews.toLocaleString()}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
              <div className="text-xs text-slate-500">Visitors</div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {totalVisitors.toLocaleString()}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]">
              <div className="text-xs text-slate-500">UGC Reads</div>
              <div className="mt-1 font-mono text-xl font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                {totalUgcReads.toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      );
    }
    if (item.type === 'craft' && item.craftData) {
      return (
        <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3">
          <div className="font-mono text-xs text-blue-600 dark:text-blue-400">
            craft.vz.gay · {item.craftData.primitives.length} objek 3D
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-mono">
            {item.craftData.primitives.map((p) => (
              <div key={p.id} className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] flex items-center justify-between">
                <span className="inline-flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full inline-block" style={{ backgroundColor: p.color }} />
                  <span>{p.name} ({p.kind})</span>
                </span>
                <span className="text-slate-500">[{p.x}, {p.y}, {p.z}]</span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    if (item.type === 'motion' && item.motionData) {
      return (
        <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-3">
          <div className="font-mono text-xs text-blue-600 dark:text-blue-400">
            motion.vz.gay · {item.motionData.durationSec}s · {item.motionData.fps} FPS · {item.motionData.tracks.length} layer animasi
          </div>
          <div className="space-y-2 text-xs font-mono">
            {item.motionData.tracks.map((tr) => (
              <div key={tr.id} className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] flex justify-between">
                <span>{tr.name}</span>
                <span className="text-slate-500">({tr.startX},{tr.startY}) -&gt; ({tr.endX},{tr.endY})</span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    if (item.type === 'chat' && item.chatData) {
      return (
        <div className="space-y-3">
          {item.chatData.channels.map((ch) => (
            <div key={ch.id} className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-2">
              <div className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">#{ch.name}</div>
              {ch.messages.map((m) => (
                <div key={m.id} className="text-xs text-slate-700 dark:text-slate-300">
                  <span className="font-semibold text-slate-900 dark:text-white">{m.senderName}: </span>
                  <span>{m.text}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      );
    }
    if (item.type === 'groups' && item.groupsData) {
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {item.groupsData.groups.map((g) => (
            <div key={g.id} className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-1">
              <div className="font-semibold text-sm">{g.name}</div>
              <div className="text-xs text-slate-500">{g.description}</div>
              <div className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                {g.members.length} members
              </div>
            </div>
          ))}
        </div>
      );
    }
    if (item.type === 'contacts' && item.contactsData) {
      return (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#161A23] text-slate-500">
                <th className="py-2 px-3">Nama</th>
                <th className="py-2 px-3">Organisasi</th>
                <th className="py-2 px-3">Email SSO</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D]">
              {item.contactsData.contacts.map((c) => (
                <tr key={c.id}>
                  <td className="py-2 px-3 font-medium">{c.name}</td>
                  <td className="py-2 px-3 text-slate-500">{c.org}</td>
                  <td className="py-2 px-3 font-mono">{c.ssoEmail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    return (
      <div className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-sm text-slate-700 dark:text-slate-300 space-y-2">
        <div className="font-mono text-xs text-blue-600 dark:text-blue-400">
          {t.docTypes[item.type].label} ({t.docTypes[item.type].domain})
        </div>
        <p>
          {lang === 'id'
            ? 'Publikasi terstruktur untuk berkas ini siap dilihat publik melalui view.vz.gay dan alias pub.vz.gay.'
            : 'Structured public view for this file type served cleanly on view.vz.gay and pub.vz.gay.'}
        </p>
      </div>
    );
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-900 dark:text-slate-100">
      <header className="min-h-14 pt-safe sticky top-0 z-30 bg-white/95 dark:bg-[#13161C]/95 backdrop-blur border-b border-slate-200 dark:border-[#232732] px-4 sm:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-blue-600 text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
            VZ
          </span>
          <span className="font-mono text-sm font-semibold text-slate-900 dark:text-white truncate">
            {hostContext.mode === 'unlisted'
              ? `${
                  (doc && APP_SUBDOMAIN_MAP[doc.type]) ||
                  (hostContext.appType && APP_SUBDOMAIN_MAP[hostContext.appType]) ||
                  hostContext.canonicalHost
                } / Tautan Berbagi`
              : hostContext.isAliasHost
              ? `${UGC_ALIAS_HOST} (Alias -> ${UGC_CANONICAL_HOST})`
              : UGC_CANONICAL_HOST}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-mono text-slate-500">
            {hostContext.mode === 'unlisted' ? (
              <>
                <EyeOff className="w-3.5 h-3.5 text-amber-600" />
                <span>noindex, nofollow</span>
              </>
            ) : (
              <>
                <Globe className="w-3.5 h-3.5 text-emerald-600" />
                <span>index, follow · SEO Ready</span>
              </>
            )}
          </span>
          <button
            type="button"
            onClick={onExitToDesk}
            className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>desk.vz.gay</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8">
        {loading ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] animate-pulse space-y-3">
            <div className="h-4 w-48 bg-slate-200 dark:bg-[#1C202B] rounded" />
            <div className="h-7 w-96 bg-slate-200 dark:bg-[#1C202B] rounded" />
          </div>
        ) : error ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-[#13161C] border border-rose-200 dark:border-rose-500/30 text-center space-y-3">
            <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">{error}</h1>
            <button
              type="button"
              onClick={onExitToDesk}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium cursor-pointer"
            >
              {lang === 'id' ? 'Kembali ke VZ Desk' : 'Back to VZ Desk'}
            </button>
          </div>
        ) : doc ? (
          <>
            <div className="space-y-2 border-b border-slate-200 dark:border-[#232732] pb-6">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono text-blue-600 dark:text-blue-400">
                  {t.docTypes[doc.type].label} ({APP_SUBDOMAIN_MAP[doc.type]})
                </span>
                <span aria-hidden="true">·</span>
                <span>{doc.ownerName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">v{doc.version}</span>
                {hostContext.mode === 'unlisted' && hostContext.shareToken && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{buildUnlistedShareUrl(doc.type, hostContext.shareToken)}</span>
                  </>
                )}
                {hostContext.mode === 'ugc' && seo && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{seo.canonicalUrl}</span>
                  </>
                )}
              </div>
              <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                {doc.sharing.publish?.seoTitle || doc.title}
              </h1>
              {doc.sharing.publish?.seoDescription && hostContext.mode === 'ugc' && (
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {doc.sharing.publish.seoDescription}
                </p>
              )}
              {hostContext.isAliasHost && seo && (
                <div className="pt-2 text-xs font-mono text-slate-500 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Canonical SEO: {seo.canonicalUrl} (disajikan lewat alias {UGC_ALIAS_HOST})</span>
                </div>
              )}
            </div>

            {renderDocumentBody(doc)}
          </>
        ) : (
          <div className="space-y-6">
            <div>
              <p className="font-mono text-xs text-blue-600 dark:text-blue-400">
                {UGC_CANONICAL_HOST} · Alias {UGC_ALIAS_HOST} · 17 Tipe File UGC
              </p>
              <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {lang === 'id' ? 'Publikasi Pengguna VZ Desk' : 'VZ Desk Public UGC Directory'}
              </h1>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {directory.map((entry) => (
                <button
                  key={entry.document.id}
                  type="button"
                  onClick={() => onSwitchUgcSlug(entry.document.sharing.publish!.slug, hostContext.isAliasHost)}
                  className="text-left p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] hover:border-blue-500 transition-colors cursor-pointer space-y-2"
                >
                  <div className="font-mono text-xs text-blue-600 dark:text-blue-400">
                    {t.docTypes[entry.document.type].label} · {entry.document.sharing.publish?.slug}
                  </div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    {entry.document.sharing.publish?.seoTitle || entry.document.title}
                  </h2>
                  <p className="text-xs text-slate-500 line-clamp-2">
                    {entry.document.sharing.publish?.seoDescription}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}
      </main>

      <BrandFooter
        lang={lang}
        onOpenLegal={onOpenLegal}
        onOpenChangelog={onOpenChangelog}
        compact
      />
    </div>
  );
}
