import { useRef, useState } from 'react';
import { Download, Image as ImageIcon, LayoutGrid, LayoutTemplate, Link2, Plus, Trash2 } from 'lucide-react';
import { DESK_COPY } from '../../data/i18n';
import type {
  DeskDocument,
  FlowchartData,
  FlowchartLayoutMode,
  FlowNode,
  FlowNodeKind,
  Language,
} from '../../types/desk';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import { exportSvgElementAsRaster, svgToOdgXml } from '../../utils/exportFormats';
import { EditorRibbon } from '../EditorRibbon';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import type { PrintExportOptions } from '../../utils/pdfPrintEngine';
import { resolveFontFamilyCss } from '../../utils/customFonts';
import { transformTextCase } from '../../utils/hunspellEngine';
import { VisualTextStyleBar } from './UniversalRichTextField';

interface FlowchartsEditorProps {
  doc: DeskDocument;
  documents?: DeskDocument[];
  lang: Language;
  onChangeFlowchart: (data: FlowchartData) => void;
  onSelectNode: (nodeId: string | undefined) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}

const NODE_W = 190;
const NODE_H = 68;

const NODE_COLORS: Record<FlowNodeKind, { fill: string; stroke: string; badge: string }> = {
  start: { fill: '#EFF6FF', stroke: '#2563EB', badge: 'START / ENTRY' },
  process: { fill: '#F8FAFC', stroke: '#475569', badge: 'PROCESS' },
  decision: { fill: '#FFFBEB', stroke: '#D97706', badge: 'DECISION' },
  storage: { fill: '#ECFDF5', stroke: '#059669', badge: 'DATA / ARCHIVE' },
  edge: { fill: '#F5F3FF', stroke: '#7C3AED', badge: 'SERVICE / END' },
};

export function FlowchartsEditor({
  doc,
  documents = [],
  lang,
  onChangeFlowchart,
  onSelectNode,
  onOpenPrintPreview,
}: FlowchartsEditorProps) {
  const t = DESK_COPY[lang].editors.flowcharts;
  const data: FlowchartData = doc.flowchartData ?? { nodes: [], edges: [] };
  const canvasW = Math.max(600, Math.min(2400, data.canvasWidth || 900));
  const canvasH = Math.max(400, Math.min(1800, data.canvasHeight || 520));
  const layoutMode: FlowchartLayoutMode = data.layoutMode || 'horizontal';
  const canvasUnit = data.canvasUnit || 'px';
  const [selectedId, setSelectedId] = useState<string | null>(data.nodes[0]?.id ?? null);
  const [connectMode, setConnectMode] = useState(false);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [dragging, setDragging] = useState<{ id: string; offsetX: number; offsetY: number } | null>(
    null
  );
  const svgRef = useRef<SVGSVGElement | null>(null);

  const selectedNode = data.nodes.find((n) => n.id === selectedId) ?? null;

  const importableDocs = documents.filter(
    (d) =>
      d.id !== doc.id &&
      !d.deletedAt &&
      (d.type === 'sheets' || d.type === 'draw' || d.type === 'docs')
  );

  const handleImportFromApp = (sourceDocId: string) => {
    const src = importableDocs.find((d) => d.id === sourceDocId);
    if (!src) return;
    const baseTs = Date.now().toString(36);
    const newNodes: FlowNode[] = [];
    const newEdges: FlowchartData['edges'] = [];

    if (src.type === 'draw' && src.drawData?.shapes?.length) {
      src.drawData.shapes.slice(0, 10).forEach((s, idx) => {
        const id = `fn-imp-${baseTs}-${idx}`;
        const kind: FlowNodeKind =
          s.kind === 'diamond'
            ? 'decision'
            : s.kind === 'cylinder'
            ? 'storage'
            : s.kind === 'ellipse'
            ? 'start'
            : 'process';
        newNodes.push({
          id,
          kind,
          label: (s.text || `${s.kind.toUpperCase()} ${idx + 1}`).slice(0, 42),
          sublabel: src.title.slice(0, 28),
          x: Math.max(24, Math.min(canvasW - NODE_W - 24, Math.round(s.x * 0.9))),
          y: Math.max(24, Math.min(canvasH - NODE_H - 24, Math.round(s.y * 0.9))),
        });
      });
    } else if (src.type === 'sheets' && src.sheetData?.cells) {
      const rows = Math.min(src.sheetData.rows || 12, 16);
      const labels: { label: string; sub: string }[] = [];
      for (let r = 1; r <= rows; r++) {
        const a = String(src.sheetData.cells[`A${r}`] ?? '').trim();
        const b = String(src.sheetData.cells[`B${r}`] ?? '').trim();
        if (a && !a.startsWith('=')) {
          labels.push({ label: a.slice(0, 38), sub: b ? b.slice(0, 28) : src.title.slice(0, 24) });
        }
        if (labels.length >= 8) break;
      }
      labels.forEach((item, idx) => {
        const id = `fn-sh-${baseTs}-${idx}`;
        newNodes.push({
          id,
          kind: idx === 0 ? 'start' : idx === labels.length - 1 ? 'edge' : 'storage',
          label: item.label,
          sublabel: item.sub,
          x: 36 + (idx % 3) * (NODE_W + 38),
          y: 52 + Math.floor(idx / 3) * (NODE_H + 54),
        });
        if (idx > 0) {
          newEdges.push({
            id: `fe-sh-${baseTs}-${idx}`,
            from: newNodes[idx - 1].id,
            to: id,
            label: `#${idx}`,
          });
        }
      });
    } else if (src.type === 'docs' && src.docContent) {
      const items = src.docContent
        .split('\n')
        .map((ln) => ln.trim())
        .filter((ln) => /^#{1,3}\s+|^[-*]\s+|^\d+\.\s+/.test(ln))
        .map((ln) => ln.replace(/^#{1,3}\s+|^[-*]\s+|^\d+\.\s+/, '').trim())
        .filter(Boolean)
        .slice(0, 8);
      items.forEach((label, idx) => {
        const id = `fn-doc-${baseTs}-${idx}`;
        newNodes.push({
          id,
          kind: idx === 0 ? 'start' : idx === items.length - 1 ? 'edge' : 'process',
          label: label.slice(0, 42),
          sublabel: src.title.slice(0, 24),
          x: 36 + (idx % 3) * (NODE_W + 38),
          y: 52 + Math.floor(idx / 3) * (NODE_H + 54),
        });
        if (idx > 0) {
          newEdges.push({
            id: `fe-doc-${baseTs}-${idx}`,
            from: newNodes[idx - 1].id,
            to: id,
            label: '→',
          });
        }
      });
    }

    if (newNodes.length > 0) {
      onChangeFlowchart({
        ...data,
        nodes: [...data.nodes, ...newNodes],
        edges: [...data.edges, ...newEdges],
      });
      setSelectedId(newNodes[0].id);
      onSelectNode(newNodes[0].id);
      setImportNotice(
        lang === 'id'
          ? `Berhasil mengimpor ${newNodes.length} node dari "${src.title}"`
          : `Imported ${newNodes.length} nodes from "${src.title}"`
      );
      window.setTimeout(() => setImportNotice(null), 4000);
    }
  };

  const applyAutoArrange = (mode: FlowchartLayoutMode) => {
    const count = data.nodes.length;
    if (count === 0) {
      onChangeFlowchart({ ...data, layoutMode: mode });
      return;
    }
    const arranged = data.nodes.map((node, i) => {
      if (mode === 'vertical') {
        return {
          ...node,
          x: Math.round((canvasW - NODE_W) / 2),
          y: 36 + i * (NODE_H + 34),
        };
      }
      if (mode === 'mindmap') {
        if (i === 0) {
          return { ...node, x: Math.round((canvasW - NODE_W) / 2), y: Math.round((canvasH - NODE_H) / 2) };
        }
        const angle = ((i - 1) / Math.max(1, count - 1)) * Math.PI * 2;
        const rx = Math.min(canvasW * 0.34, 300);
        const ry = Math.min(canvasH * 0.34, 180);
        return {
          ...node,
          x: Math.max(20, Math.min(canvasW - NODE_W - 20, Math.round(canvasW / 2 - NODE_W / 2 + Math.cos(angle) * rx))),
          y: Math.max(20, Math.min(canvasH - NODE_H - 20, Math.round(canvasH / 2 - NODE_H / 2 + Math.sin(angle) * ry))),
        };
      }
      if (mode === 'orgchart') {
        if (i === 0) {
          return { ...node, x: Math.round((canvasW - NODE_W) / 2), y: 36 };
        }
        const row = i <= 3 ? 1 : 2;
        const colIdx = row === 1 ? i - 1 : i - 4;
        const colsInRow = row === 1 ? Math.min(3, count - 1) : Math.max(1, count - 4);
        const spacing = canvasW / (colsInRow + 1);
        return {
          ...node,
          x: Math.max(20, Math.min(canvasW - NODE_W - 20, Math.round(spacing * (colIdx + 1) - NODE_W / 2))),
          y: 36 + row * (NODE_H + 64),
        };
      }
      if (mode === 'roadmap') {
        const lane = i % 2;
        return {
          ...node,
          x: Math.min(canvasW - NODE_W - 24, 40 + i * 165),
          y: lane === 0 ? Math.round(canvasH * 0.22) : Math.round(canvasH * 0.62),
        };
      }
      // horizontal default
      const cols = Math.max(1, Math.floor((canvasW - 60) / (NODE_W + 40)));
      const r = Math.floor(i / cols);
      const c = i % cols;
      return {
        ...node,
        x: 36 + c * (NODE_W + 40),
        y: 64 + r * (NODE_H + 56),
      };
    });
    const neededH = Math.max(canvasH, ...arranged.map((n) => n.y + NODE_H + 40));
    onChangeFlowchart({ ...data, layoutMode: mode, canvasHeight: Math.min(1800, neededH), nodes: arranged });
  };

  const applyAspectPreset = (preset: string) => {
    const map: Record<string, { w: number; h: number }> = {
      '16:9': { w: 960, h: 540 },
      '4:3': { w: 900, h: 675 },
      '1:1': { w: 800, h: 800 },
      'a4_p': { w: 794, h: 1123 },
      'a4_l': { w: 1123, h: 794 },
    };
    const next = map[preset];
    if (next) {
      onChangeFlowchart({
        ...data,
        canvasWidth: next.w,
        canvasHeight: next.h,
        aspectRatio: preset as FlowchartData['aspectRatio'],
      });
    }
  };

  const addNode = (kind: FlowNodeKind) => {
    const id = `n-${Date.now().toString(36).slice(-5)}`;
    const count = data.nodes.length;
    const labelMap: Record<FlowNodeKind, string> = {
      start: lang === 'id' ? 'Mulai / Masukan' : 'Start / Entry',
      process: lang === 'id' ? 'Langkah Proses' : 'Process Step',
      decision: lang === 'id' ? 'Evaluasi Keputusan' : 'Decision Check',
      storage: lang === 'id' ? 'Basis Data / Arsip' : 'Database / Archive',
      edge: lang === 'id' ? 'Layanan / Selesai' : 'Service / Output',
    };
    const nextNode: FlowNode = {
      id,
      kind,
      label: labelMap[kind],
      sublabel: 'flowcharts.vz.gay',
      x: 100 + ((count * 44) % 420),
      y: 80 + ((count * 52) % 260),
    };
    onChangeFlowchart({ ...data, nodes: [...data.nodes, nextNode] });
    setSelectedId(id);
    onSelectNode(id);
  };

  const updateSelectedNode = (patch: Partial<FlowNode>) => {
    if (!selectedId) return;
    onChangeFlowchart({
      ...data,
      nodes: data.nodes.map((n) => (n.id === selectedId ? { ...n, ...patch } : n)),
    });
  };

  const deleteSelectedNode = () => {
    if (!selectedId) return;
    onChangeFlowchart({
      nodes: data.nodes.filter((n) => n.id !== selectedId),
      edges: data.edges.filter((e) => e.from !== selectedId && e.to !== selectedId),
    });
    setSelectedId(null);
    onSelectNode(undefined);
  };

  const handleNodeClick = (node: FlowNode) => {
    if (connectMode) {
      if (!connectSourceId) {
        setConnectSourceId(node.id);
      } else if (connectSourceId !== node.id) {
        const exists = data.edges.some(
          (e) => e.from === connectSourceId && e.to === node.id
        );
        if (!exists) {
          onChangeFlowchart({
            ...data,
            edges: [
              ...data.edges,
              {
                id: `e-${Date.now().toString(36).slice(-5)}`,
                from: connectSourceId,
                to: node.id,
                label: 'Flow',
              },
            ],
          });
        }
        setConnectSourceId(null);
        setConnectMode(false);
      }
      return;
    }

    setSelectedId(node.id);
    onSelectNode(node.id);
  };

  const getSvgCoords = (e: React.PointerEvent<SVGSVGElement | SVGGElement>) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / (rect.width || 1)) * canvasW,
      y: ((e.clientY - rect.top) / (rect.height || 1)) * canvasH,
    };
  };

  const handlePointerDownNode = (e: React.PointerEvent<SVGGElement>, node: FlowNode) => {
    e.stopPropagation();
    if (connectMode) {
      handleNodeClick(node);
      return;
    }
    const pt = getSvgCoords(e);
    setSelectedId(node.id);
    onSelectNode(node.id);
    setDragging({
      id: node.id,
      offsetX: pt.x - node.x,
      offsetY: pt.y - node.y,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging) return;
    const pt = getSvgCoords(e);
    const nx = Math.max(16, Math.min(canvasW - NODE_W - 16, Math.round(pt.x - dragging.offsetX)));
    const ny = Math.max(16, Math.min(canvasH - NODE_H - 16, Math.round(pt.y - dragging.offsetY)));
    onChangeFlowchart({
      ...data,
      nodes: data.nodes.map((n) => (n.id === dragging.id ? { ...n, x: nx, y: ny } : n)),
    });
  };

  const handleExportSvg = () => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const xml = serializer.serializeToString(svgEl);
    downloadTextFile(slugifyFilename(doc.title, 'svg'), xml, 'image/svg+xml;charset=utf-8');
  };

  const handleExportOdg = () => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const xml = new XMLSerializer().serializeToString(svgEl);
    downloadTextFile(
      slugifyFilename(doc.title, 'odg'),
      svgToOdgXml(doc.title, xml, canvasW, canvasH),
      'application/vnd.oasis.opendocument.graphics;charset=utf-8'
    );
  };

  const handleExportPng = () => {
    exportSvgElementAsRaster(svgRef.current, doc.title, 'png', canvasW * 2, canvasH * 2, '#FFFFFF');
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden">
      {/* Unified Grouped Tabbed Ribbon (VZ Flowcharts) */}
      <EditorRibbon
        lang={lang}
        testIdPrefix="flowcharts-ribbon"
        defaultTabId="home"
        rightSlot={
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {data.nodes.length} node · {data.edges.length} edge
          </span>
        }
        tabs={[
          {
            id: 'home',
            labelId: 'Beranda & Node',
            labelEn: 'Home & Nodes',
            content: (
              <>
                {(
                  [
                    { kind: 'start', label: t.addStart },
                    { kind: 'edge', label: t.addEdge },
                    { kind: 'process', label: t.addProcess },
                    { kind: 'decision', label: t.addDecision },
                    { kind: 'storage', label: t.addStorage },
                  ] as const
                ).map((btn) => (
                  <button
                    key={btn.kind}
                    type="button"
                    onClick={() => addNode(btn.kind)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{btn.label.replace(/^\+\s*/, '')}</span>
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => {
                    setConnectMode((prev) => !prev);
                    setConnectSourceId(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
                    connectMode
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>{t.connectMode}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTemplatesModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-500/20 cursor-pointer whitespace-nowrap"
                >
                  <LayoutTemplate className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
                </button>
              </>
            ),
          },
          {
            id: 'layout',
            labelId: 'Tata Letak & Impor',
            labelEn: 'Layout & Import',
            content: (
              <>
                <select
                  aria-label="Mode tata letak flowchart"
                  value={layoutMode}
                  onChange={(e) => applyAutoArrange(e.target.value as FlowchartLayoutMode)}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs font-medium"
                >
                  <option value="horizontal">Alur Horizontal</option>
                  <option value="vertical">Alur Vertikal</option>
                  <option value="mindmap">Mindmap Radial</option>
                  <option value="orgchart">Struktur Organisasi</option>
                  <option value="roadmap">Roadmap Lajur</option>
                </select>

                <button
                  type="button"
                  onClick={() => applyAutoArrange(layoutMode)}
                  title={lang === 'id' ? 'Rapikan tata letak node otomatis' : 'Auto-arrange nodes'}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-blue-600" />
                  <span>{lang === 'id' ? 'Auto-Tata' : 'Auto-Layout'}</span>
                </button>

                <select
                  aria-label="Rasio kanvas"
                  value={data.aspectRatio || '16:9'}
                  onChange={(e) => applyAspectPreset(e.target.value)}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#0B0D11] text-xs font-mono"
                >
                  <option value="16:9">16:9 (960×540)</option>
                  <option value="4:3">4:3 (900×675)</option>
                  <option value="1:1">1:1 (800×800)</option>
                  <option value="a4_p">A4 Portrait</option>
                  <option value="a4_l">A4 Landscape</option>
                </select>

                {importableDocs.length > 0 && (
                  <select
                    aria-label={lang === 'id' ? 'Impor lintas aplikasi ke Flowcharts' : 'Cross-app import into Flowcharts'}
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        handleImportFromApp(e.target.value);
                        e.target.value = '';
                      }
                    }}
                    className="px-2 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-medium cursor-pointer max-w-[190px]"
                  >
                    <option value="">
                      {lang === 'id' ? '↳ Impor Sheets/Draw/Docs...' : '↳ Import Sheets/Draw/Docs...'}
                    </option>
                    {importableDocs.map((d) => (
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
                  onClick={handleExportOdg}
                  title="LibreOffice Draw (.odg)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>.odg (Draw)</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportSvg}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.exportSvg}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportPng}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{t.exportPng}</span>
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

      {/* Canvas + Inspector */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        <div className="flex-1 min-h-[280px] sm:min-h-[380px] bg-[#FAFAFA] dark:bg-[#0B0D11] p-3 sm:p-6 overflow-auto flex flex-col gap-3">
          {importNotice && (
            <div className="px-3 py-2 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/30 text-xs text-indigo-700 dark:text-indigo-300">
              {importNotice}
            </div>
          )}
          {connectMode && (
            <div className="px-3 py-2 rounded-lg bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 text-xs text-blue-700 dark:text-blue-300">
              {connectSourceId
                ? `${t.connectingFrom} ${data.nodes.find((n) => n.id === connectSourceId)?.label ?? connectSourceId}`
                : t.hint}
            </div>
          )}

          <div className="flex-1 rounded-xl border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] overflow-hidden flex items-center justify-center">
            <svg
              ref={svgRef}
              data-testid="flowchart-svg"
              viewBox={`0 0 ${canvasW} ${canvasH}`}
              className="w-full h-full max-h-[600px] select-none touch-none"
              onPointerMove={handlePointerMove}
              onPointerUp={() => setDragging(null)}
              onPointerCancel={() => setDragging(null)}
              onPointerLeave={() => setDragging(null)}
            >
              <defs>
                <pattern id="vzGrid" width="24" height="24" patternUnits="userSpaceOnUse">
                  <path
                    d="M 24 0 L 0 0 0 24"
                    fill="none"
                    stroke="rgba(148,163,184,0.18)"
                    strokeWidth="1"
                  />
                </pattern>
                <marker
                  id="vzArrow"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748B" />
                </marker>
              </defs>

              <rect width={canvasW} height={canvasH} fill="url(#vzGrid)" />

              {/* Edges */}
              {data.edges.map((edge) => {
                const fromNode = data.nodes.find((n) => n.id === edge.from);
                const toNode = data.nodes.find((n) => n.id === edge.to);
                if (!fromNode || !toNode) return null;

                const x1 = fromNode.x + NODE_W;
                const y1 = fromNode.y + NODE_H / 2;
                const x2 = toNode.x;
                const y2 = toNode.y + NODE_H / 2;
                const midX = (x1 + x2) / 2;
                const pathD = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;

                return (
                  <g key={edge.id}>
                    <path
                      d={pathD}
                      fill="none"
                      stroke="#64748B"
                      strokeWidth="2"
                      markerEnd="url(#vzArrow)"
                    />
                    {edge.label && (
                      <text
                        x={midX}
                        y={(y1 + y2) / 2 - 6}
                        textAnchor="middle"
                        fontSize="11"
                        fontFamily="JetBrains Mono, monospace"
                        fill="#64748B"
                      >
                        {edge.label}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Nodes */}
              {data.nodes.map((node) => {
                const style = NODE_COLORS[node.kind] ?? NODE_COLORS.process;
                const isSelected = node.id === selectedId || node.id === connectSourceId;
                const nodeAlign = node.align || 'left';
                const textAnchor =
                  nodeAlign === 'center' ? 'middle' : nodeAlign === 'right' ? 'end' : 'start';
                const textX =
                  nodeAlign === 'center' ? NODE_W / 2 : nodeAlign === 'right' ? NODE_W - 14 : 14;
                const nodeFontSize = node.fontSize || 13;
                const nodeFontFamily = node.fontFamily
                  ? resolveFontFamilyCss(node.fontFamily)
                  : 'Plus Jakarta Sans, sans-serif';
                const decoParts = [
                  node.underline ? 'underline' : '',
                  node.strikethrough || node.doubleStrikethrough ? 'line-through' : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    onPointerDown={(e) => handlePointerDownNode(e, node)}
                    className="cursor-grab active:cursor-grabbing"
                  >
                    <rect
                      width={NODE_W}
                      height={NODE_H}
                      rx={node.kind === 'start' ? 20 : 10}
                      fill={style.fill}
                      stroke={isSelected ? '#2563EB' : style.stroke}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    />
                    {node.highlightColor && (
                      <rect
                        x="10"
                        y="10"
                        width={NODE_W - 20}
                        height={Math.min(26, nodeFontSize + 8)}
                        rx="4"
                        fill={node.highlightColor}
                        opacity="0.8"
                      />
                    )}
                    <text
                      x={textX}
                      y="25"
                      textAnchor={textAnchor}
                      fontSize={Math.min(20, Math.max(9, nodeFontSize))}
                      fontWeight={node.bold === false ? '400' : '700'}
                      fontStyle={node.italic ? 'italic' : 'normal'}
                      fontFamily={nodeFontFamily}
                      textDecoration={decoParts || undefined}
                      style={
                        node.doubleStrikethrough
                          ? { textDecorationStyle: 'double' }
                          : undefined
                      }
                      fill={node.textColor || '#0F172A'}
                    >
                      {node.label.slice(0, 24)}
                    </text>
                    <text
                      x={textX}
                      y="45"
                      textAnchor={textAnchor}
                      fontSize="11"
                      fontFamily="JetBrains Mono, monospace"
                      fill="#475569"
                    >
                      {(node.sublabel || style.badge).slice(0, 26)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Node Inspector Panel */}
        <aside className="lg:w-72 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-4 space-y-4 shrink-0 no-print">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              {t.inspectorTitle}
            </h3>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {data.nodes.length} nodes · {data.edges.length} edges
            </span>
          </div>

          {selectedNode ? (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.labelField}
                </label>
                <input
                  type="text"
                  value={selectedNode.label}
                  onChange={(e) => updateSelectedNode({ label: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.sublabelField}
                </label>
                <input
                  type="text"
                  value={selectedNode.sublabel ?? ''}
                  onChange={(e) => updateSelectedNode({ sublabel: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] font-mono text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.kindField}
                </label>
                <select
                  value={selectedNode.kind}
                  onChange={(e) => updateSelectedNode({ kind: e.target.value as FlowNodeKind })}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                >
                  <option value="start">Start / Entry</option>
                  <option value="edge">Service / Output</option>
                  <option value="process">Process Step</option>
                  <option value="decision">Decision / Policy Check</option>
                  <option value="storage">Database / Archive</option>
                </select>
              </div>

              <VisualTextStyleBar
                lang={lang}
                label={lang === 'id' ? 'Gaya Teks Node' : 'Node Text Style'}
                styleValue={{
                  fontFamily: selectedNode.fontFamily || 'jakarta',
                  fontSize: selectedNode.fontSize || 13,
                  bold: selectedNode.bold !== false,
                  italic: selectedNode.italic,
                  underline: selectedNode.underline,
                  strikethrough: selectedNode.strikethrough,
                  doubleStrikethrough: selectedNode.doubleStrikethrough,
                  textColor: selectedNode.textColor || '#0F172A',
                  highlightColor: selectedNode.highlightColor || '',
                  align: selectedNode.align || 'left',
                }}
                onChangeStyle={(patch) => updateSelectedNode(patch)}
                onTransformCase={(mode) =>
                  updateSelectedNode({
                    label: transformTextCase(selectedNode.label, mode),
                  })
                }
                onClearFormat={() =>
                  updateSelectedNode({
                    fontFamily: undefined,
                    fontSize: undefined,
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
                showContextualPopup={true}
                anchorLabel={selectedNode.label}
              />

              <button
                type="button"
                onClick={deleteSelectedNode}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-500/30 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.deleteNode}</span>
              </button>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{t.hint}</p>
          )}
          <div className="pt-3 border-t border-slate-200 dark:border-[#232732] space-y-2">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {lang === 'id' ? 'Dimensi Kanvas Kustom' : 'Custom Canvas Size'}
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-xs">
              <input
                type="number"
                min={600}
                max={2400}
                value={canvasW}
                onChange={(e) =>
                  onChangeFlowchart({ ...data, canvasWidth: Number(e.target.value) || 900 })
                }
                className="px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono"
                title="Lebar"
              />
              <input
                type="number"
                min={400}
                max={1800}
                value={canvasH}
                onChange={(e) =>
                  onChangeFlowchart({ ...data, canvasHeight: Number(e.target.value) || 520 })
                }
                className="px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono"
                title="Tinggi"
              />
              <select
                value={canvasUnit}
                onChange={(e) =>
                  onChangeFlowchart({ ...data, canvasUnit: e.target.value as 'px' | 'cm' | 'mm' })
                }
                className="px-1.5 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono"
              >
                <option value="px">px</option>
                <option value="cm">cm</option>
                <option value="mm">mm</option>
              </select>
            </div>
          </div>
        </aside>
      </div>

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="flowcharts"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={(tpl) => {
          if (tpl.payload.flowchartData) {
            onChangeFlowchart(tpl.payload.flowchartData);
            setSelectedId(tpl.payload.flowchartData.nodes[0]?.id ?? null);
          }
        }}
      />
    </div>
  );
}
