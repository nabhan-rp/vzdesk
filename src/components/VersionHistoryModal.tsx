import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Database,
  Eye,
  FileText,
  GitBranch,
  History,
  List,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { VZ_DESK_SUITE_APPS } from '../data/suiteApps';
import type {
  CowRevisionDeltaRecord,
  DeskDocument,
  Language,
  UnifiedLogStorageStats,
} from '../types/desk';
import {
  fetchDocumentCowRevisions,
  reconstructDocumentCowRevision,
} from '../utils/exportHistoryStore';
import { isAppendOnlyDocType } from '../utils/cowDeltaEngine';
import { formatBytesCompact } from '../utils/logExportEngine';
import { ServiceIcon } from './ServiceIcon';

export interface VersionHistoryModalProps {
  isOpen: boolean;
  lang: Language;
  doc: DeskDocument | null;
  initialRevId?: string;
  initialVersion?: number;
  canRestore?: boolean;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onRestoreRevision: (docId: string, revId: string) => Promise<void>;
  onClose: () => void;
}

type RevisionFilter = 'all' | 'snapshots' | 'archived';

const APP_MAP = new Map(VZ_DESK_SUITE_APPS.map((a) => [a.docType, a]));

function formatRevTimestamp(iso: string, lang: Language): string {
  try {
    return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function summarizeChangedKey(key: string, lang: Language): string {
  const map: Record<string, { id: string; en: string }> = {
    title: { id: 'Judul Berkas', en: 'Title' },
    folder: { id: 'Folder', en: 'Folder' },
    tags: { id: 'Tag', en: 'Tags' },
    version: { id: 'Nomor Versi', en: 'Version Number' },
    updatedAt: { id: 'Waktu Simpan', en: 'Saved Timestamp' },
    createdAt: { id: 'Waktu Dibuat', en: 'Created Timestamp' },
    isStarred: { id: 'Status Bintang', en: 'Starred Status' },
    sharePolicy: { id: 'Kebijakan Berbagi', en: 'Sharing Policy' },
    ownerEmail: { id: 'Pemilik', en: 'Owner' },
    docContent: { id: 'Isi Dokumen', en: 'Document Content' },
    docSettings: { id: 'Tata Letak & Gaya', en: 'Page Layout & Settings' },
    sheetData: { id: 'Sel & Rumus Sheet', en: 'Sheet Cells & Formulas' },
    presentationData: { id: 'Slide Presentasi', en: 'Presentation Slides' },
    formData: { id: 'Pertanyaan & Respons Form', en: 'Form Questions & Responses' },
    diaryData: { id: 'Entri Jurnal', en: 'Diary Entries' },
    pressData: { id: 'Halaman & Blok Press', en: 'Press Pages & Blocks' },
    flowchartData: { id: 'Node & Alur Diagram', en: 'Flowchart Nodes & Edges' },
    drawData: { id: 'Kanvas & Layer Vektor', en: 'Vector Shapes & Canvas' },
    craftData: { id: 'Objek 3D & Kamera', en: '3D Objects & Scene' },
    designData: { id: 'Artboard & Elemen Desain', en: 'Design Artboard Elements' },
    motionData: { id: 'Timeline & Keyframe Animasi', en: 'Motion Timeline & Clips' },
    mathData: { id: 'Persamaan & Grafik Math', en: 'Math Expressions & Plots' },
    ekonometricsData: { id: 'Dataset & Model Ekonometri', en: 'Econometrics Dataset & Model' },
    metricsData: { id: 'Grafik & Dataset Metrik', en: 'Metrics Charts & Datasets' },
    groupsData: { id: 'Anggota & Peran Grup', en: 'Group Members & Roles' },
    contactsData: { id: 'Daftar Kontak', en: 'Contacts Directory' },
  };
  return map[key]?.[lang] || key;
}

/**
 * Pure React read-only visual preview renderer for all 16 CoW document types.
 * Renders safely with escaped React text nodes (no raw HTML injection).
 */
function ReadOnlyDocumentPreview({ doc, lang }: { doc: DeskDocument; lang: Language }) {
  const isId = lang === 'id';

  if (doc.type === 'docs') {
    const content = doc.docContent || '';
    const words = content.trim() ? content.trim().split(/\s+/).length : 0;
    const lines = content.split('\n');
    const paperSize = doc.docSettings?.pageLayout?.paperSize;
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-[#232732] pb-2">
          <span>
            {words} {isId ? 'kata' : 'words'}
          </span>
          <span>·</span>
          <span>
            {content.length} {isId ? 'karakter' : 'chars'}
          </span>
          {paperSize && (
            <>
              <span>·</span>
              <span className="uppercase">{paperSize}</span>
            </>
          )}
        </div>
        <div className="max-w-3xl mx-auto bg-white dark:bg-[#11141B] border border-slate-200 dark:border-[#242936] rounded-lg p-4 sm:p-8 shadow-xs space-y-2.5 text-sm text-slate-800 dark:text-slate-200 leading-relaxed font-serif">
          {content.trim().length === 0 ? (
            <p className="italic text-slate-400">
              {isId ? '(Halaman kosong pada versi ini)' : '(Empty page in this version)'}
            </p>
          ) : (
            lines.map((line, i) => {
              if (line.trim() === '<!-- pagebreak -->') {
                return (
                  <div
                    key={i}
                    className="my-4 border-t border-dashed border-slate-300 dark:border-slate-700 pt-1 text-center font-mono text-[10px] uppercase tracking-wider text-slate-400"
                  >
                    {isId ? 'Batas Halaman' : 'Page Break'}
                  </div>
                );
              }
              if (line.startsWith('### ')) {
                return (
                  <h3
                    key={i}
                    className="text-base font-bold text-slate-900 dark:text-white pt-2 break-words [overflow-wrap:anywhere]"
                  >
                    {line.slice(4)}
                  </h3>
                );
              }
              if (line.startsWith('## ')) {
                return (
                  <h2
                    key={i}
                    className="text-lg font-bold text-slate-900 dark:text-white pt-3 break-words [overflow-wrap:anywhere]"
                  >
                    {line.slice(3)}
                  </h2>
                );
              }
              if (line.startsWith('# ')) {
                return (
                  <h1
                    key={i}
                    className="text-xl font-bold text-slate-900 dark:text-white pt-2 break-words [overflow-wrap:anywhere]"
                  >
                    {line.slice(2)}
                  </h1>
                );
              }
              if (line.trim() === '') {
                return <div key={i} className="h-2" />;
              }
              return (
                <p key={i} className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                  {line}
                </p>
              );
            })
          )}
        </div>
      </div>
    );
  }

  if (doc.type === 'sheets' && doc.sheetData) {
    const { rows, columns, cells } = doc.sheetData;
    const maxR = Math.min(rows || 12, 30);
    const maxC = Math.min(columns || 6, 12);
    const colLetters = Array.from({ length: maxC }, (_, i) => String.fromCharCode(65 + i));
    return (
      <div className="space-y-2">
        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
          {rows} × {columns} grid · {Object.keys(cells || {}).length}{' '}
          {isId ? 'sel terisi' : 'populated cells'}
        </div>
        <div className="overflow-x-auto border border-slate-200 dark:border-[#242936] rounded-lg">
          <table className="w-full text-xs border-collapse font-mono">
            <thead>
              <tr className="bg-slate-100 dark:bg-[#161A24] text-slate-500 dark:text-slate-400">
                <th className="border-b border-r border-slate-200 dark:border-[#242936] px-2 py-1.5 w-10 text-center">
                  #
                </th>
                {colLetters.map((col) => (
                  <th
                    key={col}
                    className="border-b border-r border-slate-200 dark:border-[#242936] px-2.5 py-1.5 text-left min-w-[96px]"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: maxR }, (_, rIdx) => {
                const rowNum = rIdx + 1;
                return (
                  <tr key={rowNum} className="border-b border-slate-100 dark:border-[#1E232E]">
                    <td className="border-r border-slate-200 dark:border-[#242936] bg-slate-50 dark:bg-[#11151E] px-2 py-1 text-center text-slate-400">
                      {rowNum}
                    </td>
                    {colLetters.map((col) => {
                      const ref = `${col}${rowNum}`;
                      const val = cells?.[ref] ?? '';
                      return (
                        <td
                          key={ref}
                          className="border-r border-slate-100 dark:border-[#1E232E] px-2.5 py-1 text-slate-800 dark:text-slate-200 truncate max-w-[180px]"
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
      </div>
    );
  }

  if (doc.type === 'presentations' && doc.presentationData) {
    const rawSlides = (doc.presentationData.markdown || '')
      .split(/\n---\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const slides = rawSlides.length > 0 ? rawSlides : ['(Empty slide)'];
    const bgColor =
      doc.presentationData.backgroundColor || doc.presentationData.bgColor || '#0F172A';
    const textColor = doc.presentationData.textColor || '#F8FAFC';
    return (
      <div className="space-y-3">
        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
          {slides.length} {isId ? 'slide' : 'slides'} · Theme: {doc.presentationData.theme}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {slides.map((rawSlide, idx) => {
            const slideLines = rawSlide.split('\n').filter((l) => l.trim().length > 0);
            const heading = (slideLines[0] || `Slide ${idx + 1}`).replace(/^#+\s*/, '');
            const bodyLines = slideLines.slice(1, 7);
            const note = doc.presentationData?.speakerNotes?.[idx];
            return (
              <div
                key={idx}
                className="rounded-lg border border-slate-200 dark:border-[#242936] p-5 aspect-video flex flex-col justify-between overflow-hidden"
                style={{ backgroundColor: bgColor, color: textColor }}
              >
                <div className="space-y-2">
                  <div className="text-[10px] font-mono uppercase tracking-wider opacity-70">
                    Slide {idx + 1} / {slides.length}
                  </div>
                  <h4 className="text-base font-bold leading-snug">{heading}</h4>
                  {bodyLines.length > 0 && (
                    <div className="space-y-1 text-xs opacity-90 pt-1">
                      {bodyLines.map((line, li) => (
                        <p key={li} className="truncate">
                          {line.replace(/^[-*]\s+/, '• ')}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
                {note && (
                  <p className="text-[10px] opacity-70 truncate border-t border-white/15 pt-1.5">
                    {note}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (doc.type === 'forms' && doc.formData) {
    return (
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="p-4 rounded-lg bg-white dark:bg-[#11141B] border border-slate-200 dark:border-[#242936]">
          <h4 className="text-base font-bold text-slate-900 dark:text-white">{doc.title}</h4>
          {doc.formData.description && (
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              {doc.formData.description}
            </p>
          )}
          <div className="mt-2 text-[11px] font-mono text-slate-500">
            {doc.formData.fields.length} {isId ? 'pertanyaan' : 'fields'} ·{' '}
            {doc.formData.responses.length} {isId ? 'respons' : 'responses'}
          </div>
        </div>
        <div className="space-y-2.5">
          {doc.formData.fields.map((field, idx) => (
            <div
              key={field.id || idx}
              className="p-3.5 rounded-lg bg-white dark:bg-[#11141B] border border-slate-200 dark:border-[#242936] space-y-1"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                <span>
                  {idx + 1}. {field.label} {field.required ? '*' : ''}
                </span>
                <span className="font-mono text-[10px] text-slate-400">{field.type}</span>
              </div>
              {field.options && field.options.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {field.options.map((opt, oi) => (
                    <span
                      key={oi}
                      className="px-2 py-0.5 rounded bg-slate-100 dark:bg-[#1B202C] text-[11px] text-slate-600 dark:text-slate-300"
                    >
                      {opt}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (doc.type === 'diary' && doc.diaryData) {
    return (
      <div className="max-w-2xl mx-auto space-y-3">
        {doc.diaryData.entries.map((entry) => (
          <article
            key={entry.id}
            className="p-4 rounded-lg bg-white dark:bg-[#11141B] border border-slate-200 dark:border-[#242936] space-y-2"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-white">{entry.title}</span>
              <span className="font-mono text-[11px] text-slate-500">
                {entry.date} · {entry.mood}
              </span>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
              {entry.body}
            </p>
          </article>
        ))}
      </div>
    );
  }

  if (doc.type === 'press' && doc.pressData) {
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="p-4 rounded-lg bg-white dark:bg-[#11141B] border border-slate-200 dark:border-[#242936] space-y-1.5">
          <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
            {doc.pressData.masthead} · {doc.pressData.issueLabel} · {doc.pressData.format}
          </div>
          <h4 className="text-lg font-bold text-slate-900 dark:text-white">
            {doc.pressData.leadTitle}
          </h4>
          {doc.pressData.leadSummary && (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {doc.pressData.leadSummary}
            </p>
          )}
        </div>
        {doc.pressData.sections.map((sec, sIdx) => (
          <div
            key={sec.id || sIdx}
            className="p-5 rounded-lg bg-white dark:bg-[#11141B] border border-slate-200 dark:border-[#242936] space-y-2"
          >
            {sec.kicker && (
              <div className="text-[10px] font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400">
                {sec.kicker}
              </div>
            )}
            <div className="text-sm font-bold text-slate-900 dark:text-white">{sec.heading}</div>
            <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
              {sec.body}
            </p>
            {sec.pullQuote && (
              <blockquote className="pl-3 border-l-2 border-blue-500 text-xs italic text-slate-600 dark:text-slate-400">
                “{sec.pullQuote}”
              </blockquote>
            )}
          </div>
        ))}
      </div>
    );
  }

  if (doc.type === 'flowcharts' && doc.flowchartData) {
    return (
      <div className="space-y-3">
        <div className="text-xs font-mono text-slate-500">
          {doc.flowchartData.nodes.length} nodes · {doc.flowchartData.edges.length} edges
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
          {doc.flowchartData.nodes.map((node) => (
            <div
              key={node.id}
              className="p-3 rounded-lg bg-white dark:bg-[#11141B] border border-slate-200 dark:border-[#242936] text-xs space-y-1"
            >
              <div className="font-semibold text-slate-900 dark:text-white">{node.label}</div>
              <div className="font-mono text-[10px] text-slate-400">
                {node.kind} · ({Math.round(node.x)}, {Math.round(node.y)})
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (doc.type === 'draw' && doc.drawData) {
    return (
      <div className="space-y-3">
        <div className="text-xs font-mono text-slate-500">
          Canvas {doc.drawData.width}×{doc.drawData.height} · {doc.drawData.shapes.length} shapes
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {doc.drawData.shapes.map((sh) => (
            <div
              key={sh.id}
              className="p-2.5 rounded-lg bg-white dark:bg-[#11141B] border border-slate-200 dark:border-[#242936] text-xs flex items-center gap-2"
            >
              <span
                className="w-4 h-4 rounded border border-slate-300 dark:border-slate-600 shrink-0"
                style={{ backgroundColor: sh.fill || sh.stroke || '#3B82F6' }}
              />
              <div className="min-w-0">
                <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                  {sh.text || sh.kind}
                </div>
                <div className="font-mono text-[10px] text-slate-400">
                  {Math.round(sh.w)}×{Math.round(sh.h)}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (doc.type === 'craft' && doc.craftData) {
    return (
      <div className="space-y-3">
        <div className="text-xs font-mono text-slate-500">
          {doc.craftData.primitives.length} 3D primitives · Wireframe{' '}
          {doc.craftData.wireframe ? 'ON' : 'OFF'}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {doc.craftData.primitives.map((obj) => (
            <div
              key={obj.id}
              className="p-3 rounded-lg bg-white dark:bg-[#11141B] border border-slate-200 dark:border-[#242936] text-xs flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-3.5 h-3.5 rounded shrink-0"
                  style={{ backgroundColor: obj.color }}
                />
                <span className="font-semibold text-slate-900 dark:text-white truncate">
                  {obj.name}
                </span>
              </div>
              <span className="font-mono text-[10px] text-slate-400">{obj.kind}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (doc.type === 'design' && doc.designData) {
    return (
      <div className="space-y-3">
        <div className="text-xs font-mono text-slate-500">
          Preset {doc.designData.preset} ({doc.designData.width}×{doc.designData.height}) ·{' '}
          {doc.designData.layers.length} layers
        </div>
        <div className="space-y-2">
          {doc.designData.layers.map((layer) => (
            <div
              key={layer.id}
              className="p-2.5 rounded-lg bg-white dark:bg-[#11141B] border border-slate-200 dark:border-[#242936] text-xs flex items-center justify-between"
            >
              <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                {layer.text || layer.name}
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                {layer.kind} · {layer.w}×{layer.h}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (doc.type === 'motion' && doc.motionData) {
    return (
      <div className="space-y-3">
        <div className="text-xs font-mono text-slate-500">
          {doc.motionData.fps} FPS · {doc.motionData.durationSec}s · {doc.motionData.tracks.length}{' '}
          tracks
        </div>
        <div className="space-y-2">
          {doc.motionData.tracks.map((track) => (
            <div
              key={track.id}
              className="p-2.5 rounded-lg bg-white dark:bg-[#11141B] border border-slate-200 dark:border-[#242936] text-xs flex items-center justify-between gap-2"
            >
              <span className="font-medium text-slate-900 dark:text-white truncate">
                {track.name} ({track.shape})
              </span>
              <span className="font-mono text-[11px] text-slate-500 shrink-0">
                ({track.startX},{track.startY}) → ({track.endX},{track.endY}) ·{' '}
                {track.easing || 'linear'}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (doc.type === 'math' && doc.mathData) {
    return (
      <div className="space-y-2.5">
        <div className="text-xs font-mono text-slate-500">
          {doc.mathData.blocks.length} {isId ? 'blok persamaan' : 'equation blocks'} · Plot:{' '}
          {doc.mathData.plotExpression}
        </div>
        {doc.mathData.blocks.map((block) => (
          <div
            key={block.id}
            className="p-3 rounded-lg bg-white dark:bg-[#11141B] border border-slate-200 dark:border-[#242936] space-y-1"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-white">{block.label}</span>
              <span className="font-mono text-[10px] text-slate-400">
                {block.domain || 'math'}
              </span>
            </div>
            <pre className="text-xs font-mono text-blue-700 dark:text-blue-300 whitespace-pre-wrap">
              {block.expression}
            </pre>
            {block.note && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{block.note}</p>
            )}
          </div>
        ))}
        {doc.mathData.latexDraft && (
          <div className="p-3 rounded-lg bg-white dark:bg-[#11141B] border border-slate-200 dark:border-[#242936] space-y-1">
            <div className="text-[10px] font-mono uppercase text-slate-400">LaTeX Draft</div>
            <pre className="text-xs font-mono text-indigo-700 dark:text-indigo-300 whitespace-pre-wrap">
              {doc.mathData.latexDraft}
            </pre>
          </div>
        )}
      </div>
    );
  }

  if (doc.type === 'ekonometrics' && doc.ekonometricsData) {
    return (
      <div className="space-y-3">
        <div className="text-xs font-mono text-slate-500">
          {(doc.ekonometricsData.modelType || 'ols').toUpperCase()} · {doc.ekonometricsData.xLabel}{' '}
          vs {doc.ekonometricsData.yLabel} · {doc.ekonometricsData.rows.length}{' '}
          {isId ? 'observasi' : 'observations'}
        </div>
        <div className="overflow-x-auto border border-slate-200 dark:border-[#242936] rounded-lg">
          <table className="w-full text-xs font-mono border-collapse">
            <thead>
              <tr className="bg-slate-100 dark:bg-[#161A24] text-slate-500">
                <th className="px-3 py-1.5 text-left">Label</th>
                <th className="px-3 py-1.5 text-right">{doc.ekonometricsData.xLabel}</th>
                <th className="px-3 py-1.5 text-right">{doc.ekonometricsData.yLabel}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E232E]">
              {doc.ekonometricsData.rows.slice(0, 30).map((row) => (
                <tr key={row.id}>
                  <td className="px-3 py-1 text-slate-800 dark:text-slate-200">{row.label}</td>
                  <td className="px-3 py-1 text-right text-slate-700 dark:text-slate-300">
                    {row.x}
                  </td>
                  <td className="px-3 py-1 text-right text-slate-700 dark:text-slate-300">
                    {row.y}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (doc.type === 'metrics' && doc.metricsData) {
    return (
      <div className="space-y-3">
        <div className="text-xs font-mono text-slate-500">
          {doc.metricsData.siteDomain} · {doc.metricsData.period} ·{' '}
          {(doc.metricsData.chartConfig?.chartType || 'bar').toUpperCase()} ·{' '}
          {doc.metricsData.series.length} {isId ? 'titik data' : 'data points'}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {doc.metricsData.series.slice(0, 24).map((pt, idx) => (
            <div
              key={`${pt.date}-${idx}`}
              className="p-2.5 rounded-lg bg-white dark:bg-[#11141B] border border-slate-200 dark:border-[#242936] text-xs flex items-center justify-between font-mono"
            >
              <span className="text-slate-700 dark:text-slate-300">{pt.date}</span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {pt.views} / {pt.visitors} / {pt.ugcReads}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (doc.type === 'groups' && doc.groupsData) {
    return (
      <div className="space-y-3">
        <div className="text-xs font-mono text-slate-500">
          {doc.groupsData.groups.length} {isId ? 'grup tim' : 'team groups'}
        </div>
        {doc.groupsData.groups.map((grp) => (
          <div
            key={grp.id}
            className="border border-slate-200 dark:border-[#242936] rounded-lg overflow-hidden"
          >
            <div className="px-3 py-2 bg-slate-50 dark:bg-[#161A24] flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-white">
                {grp.name} ({grp.handle})
              </span>
              <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                {grp.members.length} {isId ? 'anggota' : 'members'} · {grp.defaultRole}
              </span>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-[#242936]">
              {grp.members.map((m, mi) => (
                <div
                  key={`${m.email}-${mi}`}
                  className="px-3 py-1.5 bg-white dark:bg-[#11141B] flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-medium text-slate-900 dark:text-white">{m.name}</div>
                    <div className="font-mono text-[11px] text-slate-500">{m.email}</div>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">{m.role}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (doc.type === 'contacts' && doc.contactsData) {
    return (
      <div className="divide-y divide-slate-200 dark:divide-[#242936] border border-slate-200 dark:border-[#242936] rounded-lg overflow-hidden">
        {doc.contactsData.contacts.map((c) => (
          <div
            key={c.id}
            className="px-3 py-2 bg-white dark:bg-[#11141B] flex items-center justify-between text-xs gap-2"
          >
            <div className="min-w-0">
              <div className="font-semibold text-slate-900 dark:text-white truncate">{c.name}</div>
              <div className="font-mono text-[11px] text-slate-500 truncate">
                {c.ssoEmail} {c.org ? `· ${c.org}` : ''}
              </div>
            </div>
            {c.phone && <span className="font-mono text-[11px] text-slate-400">{c.phone}</span>}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="p-4 rounded-lg bg-white dark:bg-[#11141B] border border-slate-200 dark:border-[#242936] text-xs font-mono text-slate-600 dark:text-slate-300 space-y-2">
      <div className="font-semibold text-slate-900 dark:text-white">{doc.title}</div>
      <div>
        Type: {doc.type} · Version: v{doc.version}
      </div>
    </div>
  );
}

export function VersionHistoryModal({
  isOpen,
  lang,
  doc,
  initialRevId,
  initialVersion,
  canRestore = true,
  getAuthHeaders,
  onRestoreRevision,
  onClose,
}: VersionHistoryModalProps) {
  const isId = lang === 'id';
  const [filter, setFilter] = useState<RevisionFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [revisions, setRevisions] = useState<CowRevisionDeltaRecord[]>([]);
  const [stats, setStats] = useState<UnifiedLogStorageStats | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [selectedRevId, setSelectedRevId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<DeskDocument | null>(null);
  const [previewRev, setPreviewRev] = useState<CowRevisionDeltaRecord | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [showDiffSummary, setShowDiffSummary] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [mobilePane, setMobilePane] = useState<'list' | 'preview'>(() =>
    initialRevId || typeof initialVersion === 'number' ? 'preview' : 'list'
  );

  const [confirmRestore, setConfirmRestore] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const loadRevisionsPage = useCallback(
    async (opts?: { append?: boolean; cursor?: string }) => {
      if (!doc) return;
      if (opts?.append) setLoadingMore(true);
      else setLoadingList(true);
      try {
        const headers = await getAuthHeaders();
        const data = await fetchDocumentCowRevisions(doc.id, headers, {
          limit: 50,
          cursor: opts?.cursor,
          filter,
        });
        if (data) {
          setRevisions((prev) =>
            opts?.append
              ? [...prev, ...data.revisions.filter((r) => !prev.some((p) => p.revId === r.revId))]
              : data.revisions
          );
          setStats(data.stats);
          setTotalCount(data.totalCount ?? data.revisions.length);
          setHasMore(Boolean(data.hasMore));
          setNextCursor(data.nextCursor ?? null);
        }
      } catch {
        // Ignore network error
      } finally {
        setLoadingList(false);
        setLoadingMore(false);
      }
    },
    [doc, filter, getAuthHeaders]
  );

  // Reset mobile active tab when modal opens for a new document or specific target revision
  useEffect(() => {
    if (!isOpen || !doc) return;
    setMobilePane(
      initialRevId || typeof initialVersion === 'number' || isAppendOnlyDocType(doc.type)
        ? 'preview'
        : 'list'
    );
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setShowDiffSummary(false);
    }
  }, [isOpen, doc?.id, doc?.type, initialRevId, initialVersion]);

  // Lock background page scroll while modal is open so mobile touch gestures never scroll behind the modal
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevOverscroll = document.documentElement.style.overscrollBehavior;

    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.documentElement.style.overscrollBehavior = prevOverscroll;
    };
  }, [isOpen]);

  // Load revision list when opened or filter changes
  useEffect(() => {
    if (!isOpen || !doc) return;
    setConfirmRestore(false);
    setPreviewError(null);
    if (isAppendOnlyDocType(doc.type)) {
      setRevisions([]);
      setSelectedRevId(null);
      setPreviewDoc(doc);
      return;
    }
    void loadRevisionsPage();
  }, [isOpen, doc?.id, filter, loadRevisionsPage]);

  // Auto-select target revision once revisions load
  useEffect(() => {
    if (!isOpen || !doc || revisions.length === 0) return;
    if (initialRevId && revisions.some((r) => r.revId === initialRevId)) {
      setSelectedRevId(initialRevId);
      return;
    }
    if (typeof initialVersion === 'number') {
      const byVer = revisions.find((r) => r.version === initialVersion);
      if (byVer) {
        setSelectedRevId(byVer.revId);
        return;
      }
    }
    setSelectedRevId((cur) =>
      cur && revisions.some((r) => r.revId === cur) ? cur : revisions[0].revId
    );
  }, [isOpen, doc?.id, revisions, initialRevId, initialVersion]);

  // Reconstruct read-only preview whenever selectedRevId changes (without mutating active doc!)
  useEffect(() => {
    if (!isOpen || !doc || !selectedRevId) return;
    let cancelled = false;
    setConfirmRestore(false);
    setLoadingPreview(true);
    setPreviewError(null);

    const run = async () => {
      try {
        const headers = await getAuthHeaders();
        const reconstructed = await reconstructDocumentCowRevision(doc.id, selectedRevId, headers);
        if (!cancelled) {
          if (reconstructed) {
            setPreviewDoc(reconstructed.document);
            setPreviewRev(reconstructed.revision);
          } else {
            setPreviewError(
              isId
                ? 'Versi ini belum memiliki delta CoW yang dapat direkonstruksi.'
                : 'This version could not be reconstructed from the CoW chain.'
            );
          }
        }
      } catch {
        if (!cancelled) {
          setPreviewError(
            isId
              ? 'Gagal memuat pratinjau revisi dari server.'
              : 'Failed to load revision preview from server.'
          );
        }
      } finally {
        if (!cancelled) setLoadingPreview(false);
      }
    };
    void run();

    return () => {
      cancelled = true;
    };
  }, [isOpen, doc?.id, selectedRevId, getAuthHeaders, isId]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const filteredRevisions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return revisions;
    return revisions.filter((r) => {
      const hay = `${r.summaryLabel} ${r.snapshotNote || ''} ${r.actorName} v${r.version} ${r.changedKeys.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [revisions, searchQuery]);

  if (!isOpen || !doc) return null;

  const appSpec = APP_MAP.get(doc.type);
  const selectedRevMeta =
    revisions.find((r) => r.revId === selectedRevId) || previewRev || null;
  const isAppendOnly = isAppendOnlyDocType(doc.type);
  const selectedRevIndex = revisions.findIndex((r) => r.revId === selectedRevId);
  const hasNewerRev = selectedRevIndex > 0;
  const hasOlderRev = selectedRevIndex >= 0 && selectedRevIndex < revisions.length - 1;

  const handleStepRevision = (direction: 'newer' | 'older') => {
    if (selectedRevIndex < 0) return;
    const nextIdx = direction === 'newer' ? selectedRevIndex - 1 : selectedRevIndex + 1;
    const target = revisions[nextIdx];
    if (target) setSelectedRevId(target.revId);
  };

  const handleConfirmRestore = async () => {
    if (!selectedRevId || !canRestore || restoring) return;
    setRestoring(true);
    try {
      await onRestoreRevision(doc.id, selectedRevId);
      setConfirmRestore(false);
      onClose();
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isId ? 'Pratinjau Riwayat Versi Berkas' : 'File Version History Preview'}
      data-testid="version-history-modal"
      className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-5 overscroll-none no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-6xl h-[100dvh] sm:h-[88dvh] bg-white dark:bg-[#0E1117] border-0 sm:border border-slate-200 dark:border-[#242936] rounded-none sm:rounded-xl shadow-2xl flex flex-col overflow-hidden overscroll-contain">
        {/* Top Workbench Header */}
        <header className="px-3.5 sm:px-5 py-2.5 sm:py-3 border-b border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#13161C] flex items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-blue-600/10 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <ServiceIcon name={appSpec?.iconName || 'FileText'} className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
                  {doc.title}
                </h2>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-[#1C212D] text-[10px] font-mono text-slate-600 dark:text-slate-300 shrink-0">
                  <History className="w-3 h-3" />
                  {isId ? 'Riwayat Versi Tanpa Batas' : 'Unlimited Version History'}
                </span>
              </div>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                {appSpec?.name[lang] || doc.type} ·{' '}
                {isAppendOnly
                  ? isId
                    ? 'Aliran Real-Time Append-Only'
                    : 'Append-Only Real-Time Stream'
                  : isId
                  ? `${totalCount} revisi tersimpan sejak v1 · D1 Hot + Arsip Gzip R2`
                  : `${totalCount} revisions kept since v1 · D1 Hot + R2 Gzip Archive`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isId ? 'Tutup pratinjau versi' : 'Close version preview'}
            data-testid="version-history-close-btn"
            className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 sm:p-1.5 rounded-lg border border-slate-200 dark:border-[#242936] text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C212D] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Mobile Full-Height Pane Switcher (< 768px): Daftar Versi <-> Pratinjau */}
        {!isAppendOnly && (
          <div
            role="tablist"
            aria-label={isId ? 'Mode tampilan riwayat versi' : 'Version history view mode'}
            className="md:hidden grid grid-cols-2 gap-1.5 px-3 py-2 border-b border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0E1117] shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobilePane === 'list'}
              data-testid="version-history-mobile-tab-list"
              onClick={() => setMobilePane('list')}
              className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                mobilePane === 'list'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-[#161B26] text-slate-700 dark:text-slate-300'
              }`}
            >
              <List className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {isId ? `Daftar Versi (${totalCount || revisions.length})` : `Versions (${totalCount || revisions.length})`}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobilePane === 'preview'}
              data-testid="version-history-mobile-tab-preview"
              onClick={() => setMobilePane('preview')}
              className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                mobilePane === 'preview'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-[#161B26] text-slate-700 dark:text-slate-300'
              }`}
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {selectedRevMeta
                  ? isId
                    ? `Pratinjau (v${selectedRevMeta.version})`
                    : `Preview (v${selectedRevMeta.version})`
                  : isId
                  ? 'Pratinjau Dokumen'
                  : 'Document Preview'}
              </span>
            </button>
          </div>
        )}

        {/* Main Split Workbench: Left Rail (Timeline) + Right Stage (Read-Only Preview) */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Left Timeline Rail */}
          <aside
            className={`${
              mobilePane === 'list' ? 'flex' : 'hidden'
            } md:flex flex-1 md:flex-none min-h-0 w-full md:w-[340px] lg:w-[360px] md:border-r border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#11141B] flex-col overflow-hidden`}
          >
            {/* Efficiency Banner + Filter Tabs */}
            <div className="p-3 border-b border-slate-200 dark:border-[#232732] space-y-2.5 shrink-0">
              {!isAppendOnly && stats && stats.cowLogicalBytes > 0 && (
                <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/50 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-emerald-800 dark:text-emerald-300">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Database className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      CoW {formatBytesCompact(stats.cowStoredBytes)} /{' '}
                      {formatBytesCompact(stats.cowLogicalBytes)}
                    </span>
                  </span>
                  <span className="font-semibold shrink-0">-{stats.savedPercent}%</span>
                </div>
              )}

              {!isAppendOnly && (
                <>
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#181C26]">
                    {(
                      [
                        { id: 'all', label: isId ? 'Semua' : 'All' },
                        { id: 'snapshots', label: 'Snapshot' },
                        { id: 'archived', label: isId ? 'Arsip R2' : 'R2 Gzip' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setFilter(tab.id)}
                        className={`min-h-[36px] md:min-h-0 px-2 py-1.5 md:py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                          filter === tab.id
                            ? 'bg-white dark:bg-[#252B3B] text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={isId ? 'Cari versi, snapshot, atau aktor...' : 'Search version, snapshot, or actor...'}
                      aria-label={isId ? 'Cari versi berkas' : 'Search file versions'}
                      className="w-full pl-8 pr-3 py-2 md:py-1.5 rounded-lg bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-[#242936] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Revision List */}
            <div
              data-testid="version-history-list-scroller"
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-2.5 sm:p-2 space-y-1.5"
            >
              {isAppendOnly ? (
                <div className="p-4 text-xs text-slate-500 dark:text-slate-400 space-y-2">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    {isId ? 'VZ Chat — Mode Append-Only' : 'VZ Chat — Append-Only Mode'}
                  </p>
                  <p className="leading-relaxed">
                    {isId
                      ? 'Riwayat pesan VZ Chat direkam secara append-only tanpa Copy-on-Write diffing agar ruang penyimpanan tetap efisien untuk percakapan real-time.'
                      : 'VZ Chat records messages in an append-only stream rather than Copy-on-Write version snapshots.'}
                  </p>
                </div>
              ) : loadingList ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isId ? 'Memuat lini masa versi...' : 'Loading version timeline...'}</span>
                </div>
              ) : filteredRevisions.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-1.5">
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isId ? 'Belum ada revisi yang cocok' : 'No matching revisions found'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isId
                      ? 'Simpan perubahan atau buat Snapshot untuk mencatat titik pemulihan permanen.'
                      : 'Save an edit or create a Snapshot to capture a permanent version point.'}
                  </p>
                </div>
              ) : (
                <>
                  {filteredRevisions.map((rev, idx) => {
                    const isActive = rev.revId === selectedRevId;
                    const isLatest = idx === 0 && filter === 'all' && !searchQuery;
                    const isSnap = Boolean(
                      rev.isNamedSnapshot || rev.summaryLabel.toLowerCase().includes('snapshot')
                    );
                    const isArchived = rev.storageTier === 'r2_gzip';
                    return (
                      <button
                        key={rev.revId}
                        type="button"
                        data-testid={`version-history-item-${rev.revId}`}
                        onClick={() => {
                          setSelectedRevId(rev.revId);
                          setMobilePane('preview');
                        }}
                        className={`w-full text-left px-3 py-3 md:py-2.5 rounded-lg border transition-colors cursor-pointer space-y-1 ${
                          isActive
                            ? 'bg-blue-50/90 dark:bg-blue-500/15 border-blue-500/70 dark:border-blue-400/60'
                            : 'bg-white dark:bg-[#141821] border-slate-200/80 dark:border-[#222734] hover:border-slate-300 dark:hover:border-[#323A4D]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                              v{rev.version}
                            </span>
                            {isLatest && (
                              <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-300 font-semibold">
                                · {isId ? 'Terbaru' : 'Latest'}
                              </span>
                            )}
                            {isSnap && (
                              <BookmarkCheck
                                className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0"
                                aria-label="Snapshot"
                              />
                            )}
                            {isArchived && (
                              <Archive
                                className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0"
                                aria-label="R2 Gzip Archive"
                              />
                            )}
                          </div>
                          <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
                            {rev.strategy === 'cow_delta'
                              ? `+${formatBytesCompact(rev.compressedBytes ?? rev.deltaBytes)}`
                              : rev.strategy === 'cow_symlink'
                              ? '0 B link'
                              : 'keyframe'}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-slate-800 dark:text-slate-200 line-clamp-2 leading-snug">
                          {rev.snapshotNote ? `Snapshot: ${rev.snapshotNote}` : rev.summaryLabel}
                        </p>
                        <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          <span className="truncate">{rev.actorName}</span>
                          <time dateTime={rev.createdAt} className="shrink-0 tabular-nums">
                            {formatRevTimestamp(rev.createdAt, lang)}
                          </time>
                        </div>
                      </button>
                    );
                  })}

                  {hasMore && nextCursor && (
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={() => void loadRevisionsPage({ append: true, cursor: nextCursor })}
                      className="w-full min-h-[44px] py-2 mt-1 rounded-lg border border-dashed border-slate-300 dark:border-[#2C3344] text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#191E2A] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>
                        {isId ? 'Muat Versi Lebih Lama (hingga v1)' : 'Load Older Versions (down to v1)'}
                      </span>
                    </button>
                  )}
                </>
              )}
            </div>
          </aside>

          {/* Right Read-Only Preview Stage */}
          <section
            className={`${
              mobilePane === 'preview' || isAppendOnly ? 'flex' : 'hidden'
            } md:flex flex-1 min-w-0 min-h-0 flex-col overflow-hidden bg-[#F5F7FA] dark:bg-[#0B0D12]`}
          >
            {/* Selected Revision Action & Info Bar */}
            <div className="px-3.5 sm:px-5 py-2.5 sm:py-3 border-b border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] flex flex-col gap-2 shrink-0">
              {/* Mobile Quick Version Stepper Row */}
              {!isAppendOnly && revisions.length > 0 && (
                <div className="md:hidden flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setMobilePane('list')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white py-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{isId ? 'Daftar Versi' : 'All Versions'}</span>
                  </button>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={!hasNewerRev}
                      onClick={() => handleStepRevision('newer')}
                      aria-label={isId ? 'Versi lebih baru' : 'Newer version'}
                      className="min-w-[36px] min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-[#242936] text-slate-700 dark:text-slate-200 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="font-mono text-xs font-bold text-slate-900 dark:text-white px-2 tabular-nums">
                      {selectedRevMeta ? `v${selectedRevMeta.version}` : '—'}
                    </span>
                    <button
                      type="button"
                      disabled={!hasOlderRev}
                      onClick={() => handleStepRevision('older')}
                      aria-label={isId ? 'Versi lebih lama' : 'Older version'}
                      className="min-w-[36px] min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-[#242936] text-slate-700 dark:text-slate-200 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400">
                      <Eye className="w-3.5 h-3.5" />
                      <span>{isId ? 'Pratinjau Baca-Saja' : 'Read-Only Preview'}</span>
                    </span>
                    {selectedRevMeta && (
                      <>
                        <span className="text-slate-300 dark:text-slate-600">·</span>
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                          v{selectedRevMeta.version}
                        </span>
                        <span className="text-slate-300 dark:text-slate-600">·</span>
                        <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs text-slate-600 dark:text-slate-300">
                          <Clock className="w-3 h-3" />
                          {formatRevTimestamp(selectedRevMeta.createdAt, lang)}
                        </span>
                        {selectedRevMeta.storageTier === 'r2_gzip' && (
                          <span className="font-mono text-[10px] text-amber-700 dark:text-amber-300">
                            · {isId ? 'Arsip Gzip R2 (didekompresi otomatis)' : 'R2 Gzip Archive (auto-inflated)'}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  {selectedRevMeta && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {selectedRevMeta.actorName} — {selectedRevMeta.summaryLabel}
                    </p>
                  )}
                </div>

                {!isAppendOnly && selectedRevMeta && canRestore && (
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {selectedRevMeta.changedKeys.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowDiffSummary((v) => !v)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#242936] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C212D] cursor-pointer"
                      >
                        <GitBranch className="w-3.5 h-3.5" />
                        <span>{isId ? 'Perubahan' : 'Changes'}</span>
                        {showDiffSummary ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    )}

                    {!confirmRestore ? (
                      <button
                        type="button"
                        data-testid="version-history-restore-btn"
                        onClick={() => setConfirmRestore(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{isId ? 'Pulihkan Versi Ini' : 'Restore This Version'}</span>
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 p-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700">
                        <span className="text-[11px] font-medium text-amber-900 dark:text-amber-200 px-1.5">
                          {isId ? `Pulihkan ke v${selectedRevMeta.version}?` : `Restore v${selectedRevMeta.version}?`}
                        </span>
                        <button
                          type="button"
                          disabled={restoring}
                          data-testid="version-history-confirm-restore-btn"
                          onClick={() => void handleConfirmRestore()}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {restoring ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Check className="w-3 h-3" />
                          )}
                          <span>{isId ? 'Ya, Pulihkan' : 'Confirm'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRestore(false)}
                          className="px-2 py-1 rounded text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#1E232E] cursor-pointer"
                        >
                          {isId ? 'Batal' : 'Cancel'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Collapsible Changed Fields Summary Strip */}
            {showDiffSummary && selectedRevMeta && selectedRevMeta.changedKeys.length > 0 && (
              <div className="px-3.5 sm:px-5 py-2 border-b border-slate-200 dark:border-[#232732] bg-slate-50/90 dark:bg-[#10131A] flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
                <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="font-semibold">
                  {isId ? 'Bidang berubah pada revisi ini:' : 'Fields changed in this revision:'}
                </span>
                <span className="font-mono text-slate-700 dark:text-slate-200">
                  {selectedRevMeta.changedKeys.map((k) => summarizeChangedKey(k, lang)).join(' · ')}
                </span>
              </div>
            )}

            {/* Preview Canvas */}
            <div
              data-testid="version-history-preview-stage"
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-3.5 sm:p-6 pb-8"
            >
              {loadingPreview ? (
                <div className="h-full min-h-[240px] flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                  <span>
                    {isId
                      ? 'Merekonstruksi pratinjau baca-saja dari rantai CoW...'
                      : 'Reconstructing read-only preview from CoW chain...'}
                  </span>
                </div>
              ) : previewError ? (
                <div className="h-full min-h-[240px] flex flex-col items-center justify-center gap-2 text-center px-6">
                  <FileText className="w-7 h-7 text-slate-400" />
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {previewError}
                  </p>
                </div>
              ) : previewDoc ? (
                <ReadOnlyDocumentPreview doc={previewDoc} lang={lang} />
              ) : (
                <div className="h-full min-h-[240px] flex flex-col items-center justify-center gap-2 text-center px-6 text-xs text-slate-500 dark:text-slate-400">
                  <History className="w-7 h-7 text-slate-400" />
                  <p>
                    {isId
                      ? 'Pilih salah satu versi di daftar untuk melihat pratinjau baca-saja tanpa mengubah dokumen aktif.'
                      : 'Select any version from the list to inspect a read-only preview without modifying the active document.'}
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
