import { useRef, useState } from 'react';
import { Download, Image as ImageIcon, LayoutTemplate, Link2, Plus, Trash2 } from 'lucide-react';
import { DESK_COPY } from '../../data/i18n';
import type {
  DeskDocument,
  FlowchartData,
  FlowNode,
  FlowNodeKind,
  Language,
} from '../../types/desk';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import { exportSvgElementAsRaster, svgToOdgXml } from '../../utils/exportFormats';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import type { PrintExportOptions } from '../../utils/pdfPrintEngine';

interface FlowchartsEditorProps {
  doc: DeskDocument;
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
  lang,
  onChangeFlowchart,
  onSelectNode,
  onOpenPrintPreview,
}: FlowchartsEditorProps) {
  const t = DESK_COPY[lang].editors.flowcharts;
  const data: FlowchartData = doc.flowchartData ?? { nodes: [], edges: [] };
  const [selectedId, setSelectedId] = useState<string | null>(data.nodes[0]?.id ?? null);
  const [connectMode, setConnectMode] = useState(false);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [dragging, setDragging] = useState<{ id: string; offsetX: number; offsetY: number } | null>(
    null
  );
  const svgRef = useRef<SVGSVGElement | null>(null);

  const selectedNode = data.nodes.find((n) => n.id === selectedId) ?? null;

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
      x: ((e.clientX - rect.left) / (rect.width || 1)) * 900,
      y: ((e.clientY - rect.top) / (rect.height || 1)) * 520,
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
    const nx = Math.max(16, Math.min(900 - NODE_W - 16, Math.round(pt.x - dragging.offsetX)));
    const ny = Math.max(16, Math.min(520 - NODE_H - 16, Math.round(pt.y - dragging.offsetY)));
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
      svgToOdgXml(doc.title, xml, 900, 520),
      'application/vnd.oasis.opendocument.graphics;charset=utf-8'
    );
  };

  const handleExportPng = () => {
    exportSvgElementAsRaster(svgRef.current, doc.title, 'png', 1800, 1040, '#FFFFFF');
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden">
      {/* Toolbar */}
      <div className="px-3 sm:px-6 py-2 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] mobile-toolbar-scroll flex md:flex-wrap items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-1.5 shrink-0">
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
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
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
                : 'border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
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
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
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
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.exportSvg}</span>
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer whitespace-nowrap"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>{t.exportPng}</span>
          </button>
          <PrintExportButtons
            doc={doc}
            lang={lang}
            onOpenPrintPreview={onOpenPrintPreview}
          />
        </div>
      </div>

      {/* Canvas + Inspector */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        <div className="flex-1 min-h-[280px] sm:min-h-[380px] bg-[#FAFAFA] dark:bg-[#0B0D11] p-3 sm:p-6 overflow-auto flex flex-col gap-3">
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
              viewBox="0 0 900 520"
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

              <rect width="900" height="520" fill="url(#vzGrid)" />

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
                    <text
                      x="14"
                      y="24"
                      fontSize="13"
                      fontWeight="600"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                      fill="#0F172A"
                    >
                      {node.label.slice(0, 22)}
                    </text>
                    <text
                      x="14"
                      y="44"
                      fontSize="11"
                      fontFamily="JetBrains Mono, monospace"
                      fill="#475569"
                    >
                      {(node.sublabel || style.badge).slice(0, 25)}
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
