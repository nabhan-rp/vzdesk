import { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play, Plus, RotateCw, Trash2 } from 'lucide-react';
import type {
  CraftData,
  CraftPrimitive,
  CraftPrimitiveKind,
  DesignData,
  DesignLayer,
  DeskDocument,
  DrawData,
  DrawShape,
  DrawShapeKind,
  Language,
  MotionData,
  MotionTrack,
} from '../../types/desk';
import { downloadTextFile } from '../../utils/download';
import {
  exportCraftToObj,
  exportDesignToSvg,
  exportDrawToSvg,
  exportMotionToAnimatedSvg,
} from '../../utils/quantEngine';

// ============================================================================
// 1. VZ DRAW (draw.vz.gay) — Pure SVG Vector Canvas
// ============================================================================
export function DrawEditor({
  doc,
  lang,
  onChangeDraw,
}: {
  doc: DeskDocument;
  lang: Language;
  onChangeDraw: (data: DrawData) => void;
}) {
  const data: DrawData = doc.drawData ?? {
    width: 760,
    height: 420,
    background: '#FFFFFF',
    shapes: [],
  };
  const [selectedId, setSelectedId] = useState<string>(data.shapes[0]?.id ?? '');
  const selected = data.shapes.find((s) => s.id === selectedId) ?? null;

  const addShape = (kind: DrawShapeKind) => {
    const offset = (data.shapes.length % 5) * 28;
    const shape: DrawShape = {
      id: `sh-${Date.now().toString(36)}`,
      kind,
      x: 80 + offset,
      y: 80 + offset,
      w: kind === 'line' ? 140 : 150,
      h: kind === 'line' ? 0 : 85,
      stroke: '#2563EB',
      fill: kind === 'rect' || kind === 'ellipse' ? '#EFF6FF' : 'none',
      strokeWidth: 2,
      text: kind === 'text' ? 'VZ Vector' : undefined,
    };
    onChangeDraw({ ...data, shapes: [...data.shapes, shape] });
    setSelectedId(shape.id);
  };

  const updateShape = (id: string, patch: Partial<DrawShape>) => {
    onChangeDraw({
      ...data,
      shapes: data.shapes.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const removeShape = (id: string) => {
    const next = data.shapes.filter((s) => s.id !== id);
    onChangeDraw({ ...data, shapes: next });
    if (selectedId === id) setSelectedId(next[0]?.id ?? '');
  };

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)]">
      <div className="px-4 sm:px-6 py-2.5 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(['rect', 'ellipse', 'line', 'text'] as DrawShapeKind[]).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => addShape(kind)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 inline-flex items-center gap-1 cursor-pointer capitalize"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{kind}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => downloadTextFile(`${doc.title}.svg`, exportDrawToSvg(data), 'image/svg+xml')}
          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{lang === 'id' ? 'Ekspor .svg' : 'Export .svg'}</span>
        </button>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_280px]">
        <div className="overflow-auto p-6 bg-slate-100/80 dark:bg-[#0B0D11] flex items-center justify-center">
          <svg
            data-testid="vz-draw-canvas"
            viewBox={`0 0 ${data.width} ${data.height}`}
            className="w-full max-w-[760px] rounded-xl border border-slate-200 dark:border-[#232732] shadow-sm"
            style={{ backgroundColor: data.background }}
          >
            {data.shapes.map((s) => {
              const isSel = s.id === selectedId;
              return (
                <g key={s.id} onClick={() => setSelectedId(s.id)} className="cursor-pointer">
                  {s.kind === 'rect' && (
                    <rect
                      x={s.x}
                      y={s.y}
                      width={s.w}
                      height={s.h}
                      rx={8}
                      fill={s.fill}
                      stroke={isSel ? '#1D4ED8' : s.stroke}
                      strokeWidth={isSel ? s.strokeWidth + 1.5 : s.strokeWidth}
                    />
                  )}
                  {s.kind === 'ellipse' && (
                    <ellipse
                      cx={s.x + s.w / 2}
                      cy={s.y + s.h / 2}
                      rx={Math.abs(s.w / 2)}
                      ry={Math.abs(s.h / 2)}
                      fill={s.fill}
                      stroke={isSel ? '#1D4ED8' : s.stroke}
                      strokeWidth={isSel ? s.strokeWidth + 1.5 : s.strokeWidth}
                    />
                  )}
                  {s.kind === 'line' && (
                    <line
                      x1={s.x}
                      y1={s.y}
                      x2={s.x + s.w}
                      y2={s.y + s.h}
                      stroke={isSel ? '#1D4ED8' : s.stroke}
                      strokeWidth={isSel ? s.strokeWidth + 1.5 : s.strokeWidth}
                      strokeLinecap="round"
                    />
                  )}
                  {s.kind === 'text' && (
                    <text
                      x={s.x}
                      y={s.y + 20}
                      fill={s.stroke}
                      fontSize="18"
                      fontWeight="600"
                      className="select-none"
                    >
                      {s.text || 'Label'}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        <aside className="border-l border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-4 overflow-y-auto space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            {lang === 'id' ? 'Inspektor Vektor' : 'Vector Inspector'}
          </h3>
          {selected ? (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-slate-500">X</span>
                  <input
                    type="number"
                    value={selected.x}
                    onChange={(e) => updateShape(selected.id, { x: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Y</span>
                  <input
                    type="number"
                    value={selected.y}
                    onChange={(e) => updateShape(selected.id, { y: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">W</span>
                  <input
                    type="number"
                    value={selected.w}
                    onChange={(e) => updateShape(selected.id, { w: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">H</span>
                  <input
                    type="number"
                    value={selected.h}
                    onChange={(e) => updateShape(selected.id, { h: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono tabular-nums"
                  />
                </label>
              </div>
              {selected.kind === 'text' && (
                <label className="block space-y-1">
                  <span className="text-slate-500">Teks</span>
                  <input
                    type="text"
                    value={selected.text || ''}
                    onChange={(e) => updateShape(selected.id, { text: e.target.value })}
                    className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11]"
                  />
                </label>
              )}
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-slate-500">Stroke</span>
                  <input
                    type="color"
                    value={selected.stroke}
                    onChange={(e) => updateShape(selected.id, { stroke: e.target.value })}
                    className="w-full h-8 rounded cursor-pointer"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Fill</span>
                  <input
                    type="color"
                    value={selected.fill.startsWith('#') ? selected.fill : '#EFF6FF'}
                    onChange={(e) => updateShape(selected.id, { fill: e.target.value })}
                    className="w-full h-8 rounded cursor-pointer"
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={() => removeShape(selected.id)}
                className="w-full py-2 rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Hapus Bentuk' : 'Delete Shape'}</span>
              </button>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              {lang === 'id' ? 'Klik objek pada kanvas untuk menyunting.' : 'Click a shape on canvas to edit.'}
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}

// ============================================================================
// 2. VZ CRAFT (craft.vz.gay) — Parametric 3D Orbit & Wavefront .obj Studio
// ============================================================================
function project3D(
  x: number,
  y: number,
  z: number,
  yawDeg: number,
  pitchDeg: number
): { sx: number; sy: number; depth: number } {
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  const rx = x * Math.cos(yaw) - z * Math.sin(yaw);
  const rz = x * Math.sin(yaw) + z * Math.cos(yaw);
  const ry = y * Math.cos(pitch) - rz * Math.sin(pitch);
  const rz2 = y * Math.sin(pitch) + rz * Math.cos(pitch);
  const scale = 520 / (9.5 + rz2);
  return { sx: 360 + rx * scale, sy: 225 - ry * scale, depth: rz2 };
}

export function CraftEditor({
  doc,
  lang,
  onChangeCraft,
}: {
  doc: DeskDocument;
  lang: Language;
  onChangeCraft: (data: CraftData) => void;
}) {
  const data: CraftData = doc.craftData ?? {
    yaw: 38,
    pitch: 24,
    wireframe: false,
    primitives: [],
  };
  const [selectedId, setSelectedId] = useState<string>(data.primitives[0]?.id ?? '');
  const selected = data.primitives.find((p) => p.id === selectedId) ?? null;

  const addPrimitive = (kind: CraftPrimitiveKind) => {
    const prim: CraftPrimitive = {
      id: `pr-${Date.now().toString(36)}`,
      name: `${kind.toUpperCase()} ${data.primitives.length + 1}`,
      kind,
      x: Number(((data.primitives.length % 3) - 1) * 1.4),
      y: 0.4,
      z: 0,
      sx: 1.2,
      sy: 1.4,
      sz: 1.2,
      color: '#2563EB',
    };
    onChangeCraft({ ...data, primitives: [...data.primitives, prim] });
    setSelectedId(prim.id);
  };

  const updatePrim = (id: string, patch: Partial<CraftPrimitive>) => {
    onChangeCraft({
      ...data,
      primitives: data.primitives.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    });
  };

  const sortedPrimitives = [...data.primitives].sort(
    (a, b) =>
      project3D(b.x, b.y, b.z, data.yaw, data.pitch).depth -
      project3D(a.x, a.y, a.z, data.yaw, data.pitch).depth
  );

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)]">
      <div className="px-4 sm:px-6 py-2.5 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(['box', 'cylinder', 'pyramid', 'sphere'] as CraftPrimitiveKind[]).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => addPrimitive(kind)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 inline-flex items-center gap-1 cursor-pointer capitalize"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{kind}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => onChangeCraft({ ...data, wireframe: !data.wireframe })}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
              data.wireframe
                ? 'bg-blue-600 border-blue-600 text-white'
                : 'border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-200'
            }`}
          >
            Wireframe
          </button>
        </div>

        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <RotateCw className="w-3.5 h-3.5" />
            <input
              type="range"
              aria-label="Orbit Yaw"
              min={-180}
              max={180}
              value={data.yaw}
              onChange={(e) => onChangeCraft({ ...data, yaw: Number(e.target.value) })}
              className="w-24"
            />
          </label>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(`${doc.title}.obj`, exportCraftToObj(data), 'text/plain;charset=utf-8')
            }
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Ekspor .obj' : 'Export .obj'}</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_280px]">
        <div className="p-6 bg-[#0B0D11] flex items-center justify-center overflow-auto">
          <svg
            data-testid="vz-craft-viewport"
            viewBox="0 0 720 440"
            className="w-full max-w-[740px] rounded-xl border border-[#232732] bg-[#0F131C]"
          >
            {/* Subtle 3D ground grid */}
            {[-3, -2, -1, 0, 1, 2, 3].map((g) => {
              const a = project3D(g, -1.3, -3, data.yaw, data.pitch);
              const b = project3D(g, -1.3, 3, data.yaw, data.pitch);
              const c = project3D(-3, -1.3, g, data.yaw, data.pitch);
              const d = project3D(3, -1.3, g, data.yaw, data.pitch);
              return (
                <g key={g} stroke="#1E293B" strokeWidth="1">
                  <line x1={a.sx} y1={a.sy} x2={b.sx} y2={b.sy} />
                  <line x1={c.sx} y1={c.sy} x2={d.sx} y2={d.sy} />
                </g>
              );
            })}

            {sortedPrimitives.map((p) => {
              const hx = p.sx / 2;
              const hy = p.sy / 2;
              const hz = p.sz / 2;
              const corners = [
                [-hx, -hy, -hz],
                [hx, -hy, -hz],
                [hx, hy, -hz],
                [-hx, hy, -hz],
                [-hx, -hy, hz],
                [hx, -hy, hz],
                [hx, hy, hz],
                [-hx, hy, hz],
              ].map(([dx, dy, dz]) => project3D(p.x + dx, p.y + dy, p.z + dz, data.yaw, data.pitch));

              const faces = [
                [0, 1, 2, 3],
                [4, 5, 6, 7],
                [0, 1, 5, 4],
                [2, 3, 7, 6],
                [0, 3, 7, 4],
                [1, 2, 6, 5],
              ];
              const isSel = p.id === selectedId;
              return (
                <g key={p.id} onClick={() => setSelectedId(p.id)} className="cursor-pointer">
                  {faces.map((f, idx) => (
                    <polygon
                      key={idx}
                      points={f.map((i) => `${corners[i].sx.toFixed(1)},${corners[i].sy.toFixed(1)}`).join(' ')}
                      fill={data.wireframe ? 'none' : p.color}
                      fillOpacity={0.28 + idx * 0.08}
                      stroke={isSel ? '#FACC15' : p.color}
                      strokeWidth={isSel ? 2 : 1.2}
                    />
                  ))}
                </g>
              );
            })}
          </svg>
        </div>

        <aside className="border-l border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-4 overflow-y-auto space-y-3 text-xs">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            {lang === 'id' ? 'Objek 3D' : '3D Primitives'} ({data.primitives.length})
          </h3>
          {selected ? (
            <div className="space-y-2.5">
              <input
                type="text"
                aria-label="Object name"
                value={selected.name}
                onChange={(e) => updatePrim(selected.id, { name: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-medium"
              />
              <div className="grid grid-cols-3 gap-2">
                {(['x', 'y', 'z'] as const).map((axis) => (
                  <label key={axis} className="space-y-1">
                    <span className="font-mono uppercase text-slate-500">{axis}</span>
                    <input
                      type="number"
                      step={0.2}
                      value={selected[axis]}
                      onChange={(e) => updatePrim(selected.id, { [axis]: Number(e.target.value) })}
                      className="w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono tabular-nums"
                    />
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['sx', 'sy', 'sz'] as const).map((axis) => (
                  <label key={axis} className="space-y-1">
                    <span className="font-mono text-slate-500">{axis}</span>
                    <input
                      type="number"
                      step={0.2}
                      min={0.2}
                      value={selected[axis]}
                      onChange={(e) => updatePrim(selected.id, { [axis]: Number(e.target.value) })}
                      className="w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono tabular-nums"
                    />
                  </label>
                ))}
              </div>
              <label className="block space-y-1">
                <span className="text-slate-500">Material Color</span>
                <input
                  type="color"
                  value={selected.color}
                  onChange={(e) => updatePrim(selected.id, { color: e.target.value })}
                  className="w-full h-8 rounded cursor-pointer"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  const next = data.primitives.filter((p) => p.id !== selected.id);
                  onChangeCraft({ ...data, primitives: next });
                  setSelectedId(next[0]?.id ?? '');
                }}
                className="w-full py-2 rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Hapus Objek' : 'Delete Mesh'}</span>
              </button>
            </div>
          ) : (
            <p className="text-slate-500">
              {lang === 'id' ? 'Pilih objek 3D pada viewport.' : 'Select a 3D mesh on viewport.'}
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}

// ============================================================================
// 3. VZ DESIGN (design.vz.gay) — Layer-Based Graphic Studio
// ============================================================================
export function DesignEditor({
  doc,
  lang,
  onChangeDesign,
}: {
  doc: DeskDocument;
  lang: Language;
  onChangeDesign: (data: DesignData) => void;
}) {
  const data: DesignData = doc.designData ?? {
    preset: '16:9',
    width: 800,
    height: 450,
    background: '#0F172A',
    layers: [],
  };
  const [selectedId, setSelectedId] = useState<string>(data.layers[0]?.id ?? '');
  const selected = data.layers.find((l) => l.id === selectedId) ?? null;

  const setPreset = (preset: DesignData['preset']) => {
    const dims =
      preset === '1:1'
        ? { width: 600, height: 600 }
        : preset === 'a4'
        ? { width: 620, height: 877 }
        : { width: 800, height: 450 };
    onChangeDesign({ ...data, preset, ...dims });
  };

  const addLayer = (kind: DesignLayer['kind']) => {
    const layer: DesignLayer = {
      id: `ly-${Date.now().toString(36)}`,
      name: `${kind.toUpperCase()} ${data.layers.length + 1}`,
      kind,
      x: 90,
      y: 90,
      w: kind === 'text' ? 320 : 180,
      h: kind === 'text' ? 42 : 120,
      fill: kind === 'text' ? '#FFFFFF' : '#2563EB',
      textColor: '#FFFFFF',
      text: kind === 'text' ? 'Judul Poster VZ Design' : undefined,
      fontSize: 28,
      radius: 12,
      opacity: 1,
    };
    onChangeDesign({ ...data, layers: [...data.layers, layer] });
    setSelectedId(layer.id);
  };

  const updateLayer = (id: string, patch: Partial<DesignLayer>) => {
    onChangeDesign({
      ...data,
      layers: data.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    });
  };

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)]">
      <div className="px-4 sm:px-6 py-2.5 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          {(['16:9', '1:1', 'a4'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPreset(p)}
              className={`px-2.5 py-1 rounded-md text-xs font-mono cursor-pointer border ${
                data.preset === p
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300'
              }`}
            >
              {p.toUpperCase()}
            </button>
          ))}
          <button
            type="button"
            onClick={() => addLayer('text')}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium cursor-pointer"
          >
            + Text
          </button>
          <button
            type="button"
            onClick={() => addLayer('rect')}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium cursor-pointer"
          >
            + Card
          </button>
          <button
            type="button"
            onClick={() => addLayer('circle')}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium cursor-pointer"
          >
            + Circle
          </button>
        </div>

        <button
          type="button"
          onClick={() => downloadTextFile(`${doc.title}.svg`, exportDesignToSvg(data), 'image/svg+xml')}
          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{lang === 'id' ? 'Ekspor SVG' : 'Export SVG'}</span>
        </button>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_290px]">
        <div className="p-6 bg-slate-100/80 dark:bg-[#0B0D11] flex items-center justify-center overflow-auto">
          <svg
            viewBox={`0 0 ${data.width} ${data.height}`}
            className="w-full max-w-[780px] rounded-xl border border-slate-200 dark:border-[#232732] shadow-md"
            style={{ backgroundColor: data.background }}
          >
            {data.layers.map((l) => (
              <g key={l.id} onClick={() => setSelectedId(l.id)} className="cursor-pointer">
                {l.kind === 'rect' && (
                  <rect
                    x={l.x}
                    y={l.y}
                    width={l.w}
                    height={l.h}
                    rx={l.radius ?? 0}
                    fill={l.fill}
                    opacity={l.opacity}
                    stroke={selectedId === l.id ? '#60A5FA' : 'none'}
                    strokeWidth={2}
                  />
                )}
                {l.kind === 'circle' && (
                  <circle
                    cx={l.x + l.w / 2}
                    cy={l.y + l.h / 2}
                    r={Math.min(l.w, l.h) / 2}
                    fill={l.fill}
                    opacity={l.opacity}
                    stroke={selectedId === l.id ? '#60A5FA' : 'none'}
                    strokeWidth={2}
                  />
                )}
                {l.kind === 'text' && (
                  <text
                    x={l.x}
                    y={l.y + (l.fontSize || 28)}
                    fill={l.textColor || l.fill}
                    fontSize={l.fontSize || 28}
                    fontWeight="700"
                    opacity={l.opacity}
                  >
                    {l.text || l.name}
                  </text>
                )}
              </g>
            ))}
          </svg>
        </div>

        <aside className="border-l border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] p-4 overflow-y-auto space-y-4 text-xs">
          <label className="flex items-center justify-between">
            <span className="font-medium text-slate-700 dark:text-slate-300">Artboard BG</span>
            <input
              type="color"
              value={data.background}
              onChange={(e) => onChangeDesign({ ...data, background: e.target.value })}
              className="h-7 w-12 rounded cursor-pointer"
            />
          </label>
          <div className="space-y-1">
            {data.layers.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setSelectedId(l.id)}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between cursor-pointer ${
                  selectedId === l.id
                    ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                    : 'hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                }`}
              >
                <span className="truncate font-medium">{l.name}</span>
                <span className="font-mono text-[10px] opacity-70">{l.kind}</span>
              </button>
            ))}
          </div>

          {selected && (
            <div className="pt-3 border-t border-slate-200 dark:border-[#232732] space-y-2.5">
              {selected.kind === 'text' && (
                <input
                  type="text"
                  aria-label="Layer text"
                  value={selected.text || ''}
                  onChange={(e) => updateLayer(selected.id, { text: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11]"
                />
              )}
              <div className="grid grid-cols-2 gap-2">
                <label>
                  <span className="text-slate-500">X</span>
                  <input
                    type="number"
                    value={selected.x}
                    onChange={(e) => updateLayer(selected.id, { x: Number(e.target.value) })}
                    className="w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono"
                  />
                </label>
                <label>
                  <span className="text-slate-500">Y</span>
                  <input
                    type="number"
                    value={selected.y}
                    onChange={(e) => updateLayer(selected.id, { y: Number(e.target.value) })}
                    className="w-full px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono"
                  />
                </label>
              </div>
              <label className="flex items-center justify-between">
                <span className="text-slate-500">Color</span>
                <input
                  type="color"
                  value={selected.kind === 'text' ? selected.textColor || '#FFFFFF' : selected.fill}
                  onChange={(e) =>
                    updateLayer(
                      selected.id,
                      selected.kind === 'text' ? { textColor: e.target.value } : { fill: e.target.value }
                    )
                  }
                  className="h-7 w-12 rounded cursor-pointer"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  const next = data.layers.filter((l) => l.id !== selected.id);
                  onChangeDesign({ ...data, layers: next });
                  setSelectedId(next[0]?.id ?? '');
                }}
                className="w-full py-1.5 rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 cursor-pointer"
              >
                {lang === 'id' ? 'Hapus Layer' : 'Delete Layer'}
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

// ============================================================================
// 4. VZ MOTION (motion.vz.gay) — Keyframe Timeline Studio
// ============================================================================
export function MotionEditor({
  doc,
  lang,
  onChangeMotion,
}: {
  doc: DeskDocument;
  lang: Language;
  onChangeMotion: (data: MotionData) => void;
}) {
  const data: MotionData = doc.motionData ?? {
    durationSec: 3,
    fps: 60,
    background: '#0B0D11',
    tracks: [],
  };
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0); // 0..1
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);

  useEffect(() => {
    if (!playing) return;
    startRef.current = performance.now() - progress * data.durationSec * 1000;
    const step = (now: number) => {
      const elapsed = (now - startRef.current) / 1000;
      const p = (elapsed % data.durationSec) / data.durationSec;
      setProgress(p);
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, data.durationSec]);

  const addTrack = () => {
    const tr: MotionTrack = {
      id: `tr-${Date.now().toString(36)}`,
      name: `Actor ${data.tracks.length + 1}`,
      shape: 'circle',
      color: '#F59E0B',
      size: 42,
      startX: 110,
      startY: 100 + data.tracks.length * 40,
      endX: 590,
      endY: 160,
      startScale: 0.9,
      endScale: 1.2,
      startRotate: 0,
      endRotate: 180,
      startOpacity: 0.9,
      endOpacity: 1,
    };
    onChangeMotion({ ...data, tracks: [...data.tracks, tr] });
  };

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const pingPong = progress <= 0.5 ? progress * 2 : (1 - progress) * 2;

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)]">
      <div className="px-4 sm:px-6 py-2.5 bg-white dark:bg-[#13161C] border-b border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{playing ? 'Pause' : 'Play'}</span>
          </button>
          <input
            type="range"
            aria-label="Timeline scrubber"
            min={0}
            max={100}
            value={Math.round(progress * 100)}
            onChange={(e) => {
              setPlaying(false);
              setProgress(Number(e.target.value) / 100);
            }}
            className="w-40"
          />
          <span className="font-mono text-xs tabular-nums text-slate-500">
            {(progress * data.durationSec).toFixed(2)}s / {data.durationSec}s
          </span>
          <button
            type="button"
            onClick={addTrack}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium cursor-pointer"
          >
            + Track
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            downloadTextFile(
              `${doc.title}-animated.svg`,
              exportMotionToAnimatedSvg(data),
              'image/svg+xml'
            )
          }
          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{lang === 'id' ? 'Ekspor SVG Animasi' : 'Export Animated SVG'}</span>
        </button>
      </div>

      <div className="flex-1 min-h-0 p-6 overflow-y-auto space-y-6 bg-[#FAFAFA] dark:bg-[#0B0D11]">
        <div className="max-w-4xl mx-auto">
          <svg
            viewBox="0 0 720 320"
            className="w-full rounded-xl border border-slate-200 dark:border-[#232732]"
            style={{ backgroundColor: data.background }}
          >
            {data.tracks.map((t) => {
              const x = lerp(t.startX, t.endX, pingPong);
              const y = lerp(t.startY, t.endY, pingPong);
              const sc = lerp(t.startScale, t.endScale, pingPong);
              const rot = lerp(t.startRotate, t.endRotate, pingPong);
              const op = lerp(t.startOpacity, t.endOpacity, pingPong);
              const rx = t.shape === 'circle' ? t.size / 2 : t.shape === 'pill' ? 14 : 6;
              return (
                <g key={t.id} transform={`translate(${x}, ${y}) rotate(${rot}) scale(${sc})`} opacity={op}>
                  <rect x={-t.size / 2} y={-t.size / 2} width={t.size} height={t.size} rx={rx} fill={t.color} />
                </g>
              );
            })}
          </svg>
        </div>

        <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-3">
          {data.tracks.map((tr) => (
            <div
              key={tr.id}
              className="p-3.5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] flex items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-4 h-4 rounded shrink-0" style={{ backgroundColor: tr.color }} />
                <div className="truncate">
                  <div className="font-semibold text-slate-900 dark:text-white">{tr.name}</div>
                  <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                    ({tr.startX},{tr.startY}) → ({tr.endX},{tr.endY}) · {tr.endRotate}°
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChangeMotion({ ...data, tracks: data.tracks.filter((x) => x.id !== tr.id) })
                }
                aria-label={`Delete ${tr.name}`}
                className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
