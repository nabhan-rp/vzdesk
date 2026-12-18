import { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Copy,
  Image as ImageIcon,
  Italic,
  Layers,
  Lock,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Underline,
  Unlock,
  Wand2,
  X,
} from 'lucide-react';
import type {
  Language,
  SlideAnimEffect,
  SlideAnimPhase,
  SlideAnimTrigger,
  SlideBackgroundConfig,
  SlideCanvasElement,
  SlideChartDatum,
  SlideChartType,
  SlideImageFrame,
  SlideLayoutPreset,
  SlideMeta,
  SlideTransitionType,
} from '../../types/desk';
import { BUILTIN_DESK_FONTS } from '../../utils/customFonts';
import {
  CHART_FALLBACK_COLORS,
  computeSlideAnimationSteps,
  ELEMENT_ANIMATION_OPTIONS,
  SLIDE_GRADIENT_PRESETS,
  SLIDE_LAYOUT_OPTIONS,
  SLIDE_TRANSITION_OPTIONS,
} from '../../utils/presentationEngine';

export type InspectorTabId = 'properties' | 'animation' | 'slide';

interface PresentationInspectorPanelProps {
  lang: Language;
  activeTab: InspectorTabId;
  onChangeTab: (tab: InspectorTabId) => void;
  onClose: () => void;
  selectedElement: SlideCanvasElement | null;
  slideElements: SlideCanvasElement[];
  slideMeta: SlideMeta;
  activeTransition: SlideTransitionType;
  activeTransitionDurationMs: number;
  onUpdateElement: (elementId: string, patch: Partial<SlideCanvasElement>) => void;
  onSelectElement: (elementId: string | null) => void;
  onDuplicateElement: (elementId: string) => void;
  onDeleteElement: (elementId: string) => void;
  onReorderLayer: (elementId: string, action: 'front' | 'back' | 'forward' | 'backward') => void;
  onChangeTransition: (transition: SlideTransitionType, durationMs: number) => void;
  onApplyTransitionAll: (transition: SlideTransitionType, durationMs: number) => void;
  onPreviewTransition: () => void;
  onPreviewAnimations: () => void;
  onChangeBackground: (bg: SlideBackgroundConfig) => void;
  onApplyLayout: (layout: SlideLayoutPreset) => void;
  onOpenAssetGalleryForBg: () => void;
}

const SWATCH_COLORS = [
  '#2563EB',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#7C3AED',
  '#0F172A',
  '#FFFFFF',
  'transparent',
];

export function PresentationInspectorPanel({
  lang,
  activeTab,
  onChangeTab,
  onClose,
  selectedElement,
  slideElements,
  slideMeta,
  activeTransition,
  activeTransitionDurationMs,
  onUpdateElement,
  onSelectElement,
  onDuplicateElement,
  onDeleteElement,
  onReorderLayer,
  onChangeTransition,
  onApplyTransitionAll,
  onPreviewTransition,
  onPreviewAnimations,
  onChangeBackground,
  onApplyLayout,
  onOpenAssetGalleryForBg,
}: PresentationInspectorPanelProps) {
  const isId = lang === 'id';
  const [bgImageInput, setBgImageInput] = useState(slideMeta.background?.imageUrl || '');

  const timeline = computeSlideAnimationSteps(slideElements);
  const currentBg: SlideBackgroundConfig = slideMeta.background || { mode: 'theme' };

  const updateChartRow = (idx: number, patch: Partial<SlideChartDatum>) => {
    if (!selectedElement) return;
    const rows = [...(selectedElement.chartData || [])];
    rows[idx] = { ...rows[idx], ...patch };
    onUpdateElement(selectedElement.id, { chartData: rows });
  };

  const addChartRow = () => {
    if (!selectedElement) return;
    const rows = [...(selectedElement.chartData || [])];
    rows.push({
      label: `Item ${rows.length + 1}`,
      value: 50,
      color: CHART_FALLBACK_COLORS[rows.length % CHART_FALLBACK_COLORS.length],
    });
    onUpdateElement(selectedElement.id, { chartData: rows });
  };

  const removeChartRow = (idx: number) => {
    if (!selectedElement) return;
    const rows = (selectedElement.chartData || []).filter((_, i) => i !== idx);
    if (rows.length === 0) return;
    onUpdateElement(selectedElement.id, { chartData: rows });
  };

  const setElementAnimation = (
    phase: SlideAnimPhase,
    effect: SlideAnimEffect,
    trigger: SlideAnimTrigger = 'on-click'
  ) => {
    if (!selectedElement) return;
    if (phase === 'none' || effect === 'none') {
      onUpdateElement(selectedElement.id, { animation: undefined });
      return;
    }
    const maxOrder = slideElements.reduce(
      (max, el) => Math.max(max, el.animation?.order ?? 0),
      0
    );
    const prev = selectedElement.animation;
    onUpdateElement(selectedElement.id, {
      animation: {
        phase,
        effect,
        trigger: prev?.trigger || trigger,
        order: prev?.order || maxOrder + 1,
        durationMs: prev?.durationMs || 500,
        delayMs: prev?.delayMs || 0,
      },
    });
  };

  const shiftAnimOrder = (elementId: string, delta: -1 | 1) => {
    const ordered = [...timeline.orderedAnimated];
    const idx = ordered.findIndex((e) => e.id === elementId);
    if (idx === -1) return;
    const target = idx + delta;
    if (target < 0 || target >= ordered.length) return;
    const [moved] = ordered.splice(idx, 1);
    ordered.splice(target, 0, moved);
    ordered.forEach((el, i) => {
      if (el.animation) {
        onUpdateElement(el.id, {
          animation: { ...el.animation, order: i + 1 },
        });
      }
    });
  };

  return (
    <aside
      data-testid="presentation-inspector-panel"
      className="w-full lg:w-64 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] flex flex-col shrink-0 min-h-0 overflow-hidden no-print"
    >
      {/* Inspector Tab Header */}
      <div className="px-2.5 py-2 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between gap-1 bg-[#FAFAFA] dark:bg-[#0F1218]">
        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#1C202B] text-[11px]">
          {(
            [
              { id: 'properties', labelId: 'Properti', labelEn: 'Format' },
              { id: 'animation', labelId: 'Animasi', labelEn: 'Animate' },
              { id: 'slide', labelId: 'Transisi', labelEn: 'Slide' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-testid={`inspector-tab-${tab.id}`}
              onClick={() => onChangeTab(tab.id)}
              className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-white dark:bg-[#262C3B] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isId ? tab.labelId : tab.labelEn}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label={isId ? 'Tutup Inspektor' : 'Close Inspector'}
          onClick={onClose}
          className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Inspector Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4 text-xs">
        {/* TAB 1: OBJECT PROPERTIES */}
        {activeTab === 'properties' && (
          <>
            {!selectedElement ? (
              <div className="py-6 text-center space-y-2 text-slate-500 dark:text-slate-400">
                <Layers className="w-6 h-6 mx-auto opacity-50" />
                <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  {isId ? 'Belum ada objek dipilih' : 'No object selected'}
                </p>
                <p className="text-[11px] leading-relaxed">
                  {isId
                    ? 'Klik kotak teks, shape, ikon, gambar, atau grafik di kanvas 16:9 untuk mengubah warna, ukuran, rotasi, dan datanya.'
                    : 'Click any text box, shape, icon, image, or chart on the 16:9 canvas to style and configure it.'}
                </p>
                <button
                  type="button"
                  onClick={() => onChangeTab('slide')}
                  className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1C202B] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#262C3B] text-[11px] font-medium cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>{isId ? 'Atur Transisi & Latar Slide' : 'Edit Slide Transition & BG'}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3.5">
                {/* Quick Actions */}
                <div className="flex items-center justify-between gap-1 pb-2 border-b border-slate-100 dark:border-[#1E222D]">
                  <span className="font-semibold text-slate-900 dark:text-white capitalize">
                    {selectedElement.kind === 'shape'
                      ? `Shape (${selectedElement.shapeKind || 'rect'})`
                      : selectedElement.kind === 'chart'
                      ? `Grafik (${selectedElement.chartType || 'bar'})`
                      : selectedElement.kind}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title={selectedElement.locked ? 'Buka kunci' : 'Kunci objek'}
                      onClick={() =>
                        onUpdateElement(selectedElement.id, { locked: !selectedElement.locked })
                      }
                      className={`p-1.5 rounded-md border cursor-pointer ${
                        selectedElement.locked
                          ? 'border-amber-400 bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
                      }`}
                    >
                      {selectedElement.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      title={isId ? 'Duplikat objek' : 'Duplicate object'}
                      onClick={() => onDuplicateElement(selectedElement.id)}
                      className="p-1.5 rounded-md border border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B] cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title={isId ? 'Hapus objek' : 'Delete object'}
                      onClick={() => onDeleteElement(selectedElement.id)}
                      className="p-1.5 rounded-md border border-rose-200 dark:border-rose-500/30 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Geometry X / Y / W / H / Rotation / Opacity */}
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {isId ? 'Posisi & Ukuran (%)' : 'Position & Size (%)'}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 font-mono tabular-nums">
                    {(
                      [
                        { key: 'x', label: 'X' },
                        { key: 'y', label: 'Y' },
                        { key: 'w', label: 'W' },
                        { key: 'h', label: 'H' },
                      ] as const
                    ).map((dim) => (
                      <label
                        key={dim.key}
                        className="flex items-center justify-between gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11]"
                      >
                        <span className="text-[10px] text-slate-400">{dim.label}</span>
                        <input
                          type="number"
                          step="1"
                          value={Math.round(selectedElement[dim.key])}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (Number.isFinite(val)) {
                              onUpdateElement(selectedElement.id, {
                                [dim.key]: dim.key === 'w' || dim.key === 'h' ? Math.max(4, Math.min(100, val)) : val,
                              });
                            }
                          }}
                          className="w-12 text-right bg-transparent text-xs text-slate-900 dark:text-white focus:outline-none"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-0.5">
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 flex justify-between font-mono tabular-nums">
                        <span>{isId ? 'Rotasi' : 'Rotate'}</span>
                        <span>{Math.round(selectedElement.rotation || 0)}°</span>
                      </span>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        value={selectedElement.rotation || 0}
                        onChange={(e) =>
                          onUpdateElement(selectedElement.id, { rotation: Number(e.target.value) })
                        }
                        className="w-full accent-blue-600"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 flex justify-between font-mono tabular-nums">
                        <span>{isId ? 'Opasitas' : 'Opacity'}</span>
                        <span>{Math.round((selectedElement.opacity ?? 1) * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={Math.round((selectedElement.opacity ?? 1) * 100)}
                        onChange={(e) =>
                          onUpdateElement(selectedElement.id, { opacity: Number(e.target.value) / 100 })
                        }
                        className="w-full accent-blue-600"
                      />
                    </label>
                  </div>
                </div>

                {/* Fill, Stroke, Shadow */}
                {selectedElement.kind !== 'image' && (
                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-[#1E222D]">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {isId ? 'Warna Isi & Garis Tepi' : 'Fill & Border'}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {SWATCH_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          title={hex === 'transparent' ? 'Transparan' : hex}
                          onClick={() => onUpdateElement(selectedElement.id, { fillColor: hex })}
                          style={{
                            backgroundColor: hex === 'transparent' ? undefined : hex,
                          }}
                          className={`w-5 h-5 rounded-md border cursor-pointer ${
                            selectedElement.fillColor === hex
                              ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-[#13161C]'
                              : 'border-slate-300 dark:border-slate-600'
                          } ${hex === 'transparent' ? 'bg-[linear-gradient(45deg,#ccc_25%,transparent_25%,transparent_75%,#ccc_75%,#ccc)] bg-[length:8px_8px]' : ''}`}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="Warna isi kustom"
                        value={
                          selectedElement.fillColor && selectedElement.fillColor.startsWith('#')
                            ? selectedElement.fillColor
                            : '#2563EB'
                        }
                        onChange={(e) =>
                          onUpdateElement(selectedElement.id, { fillColor: e.target.value })
                        }
                        className="w-6 h-6 rounded border border-slate-200 dark:border-[#232732] cursor-pointer"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <label className="flex items-center justify-between gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11]">
                        <span className="text-[11px] text-slate-500">{isId ? 'Tepi' : 'Stroke'}</span>
                        <input
                          type="color"
                          value={
                            selectedElement.strokeColor && selectedElement.strokeColor.startsWith('#')
                              ? selectedElement.strokeColor
                              : '#2563EB'
                          }
                          onChange={(e) =>
                            onUpdateElement(selectedElement.id, {
                              strokeColor: e.target.value,
                              strokeWidth: Math.max(1, selectedElement.strokeWidth ?? 2),
                            })
                          }
                          className="w-5 h-5 rounded cursor-pointer"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono tabular-nums">
                        <span className="text-[11px] text-slate-500">{isId ? 'Tebal' : 'Width'}</span>
                        <input
                          type="number"
                          min={0}
                          max={14}
                          value={selectedElement.strokeWidth ?? 0}
                          onChange={(e) =>
                            onUpdateElement(selectedElement.id, { strokeWidth: Number(e.target.value) })
                          }
                          className="w-10 text-right bg-transparent text-xs focus:outline-none"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex items-center justify-between gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] font-mono tabular-nums">
                        <span className="text-[11px] text-slate-500">Radius</span>
                        <input
                          type="number"
                          min={0}
                          max={48}
                          value={selectedElement.borderRadius ?? 0}
                          onChange={(e) =>
                            onUpdateElement(selectedElement.id, { borderRadius: Number(e.target.value) })
                          }
                          className="w-10 text-right bg-transparent text-xs focus:outline-none"
                        />
                      </label>
                      <select
                        aria-label="Bayangan objek"
                        value={selectedElement.shadow || 'none'}
                        onChange={(e) =>
                          onUpdateElement(selectedElement.id, {
                            shadow: e.target.value as SlideCanvasElement['shadow'],
                          })
                        }
                        className="px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-[11px]"
                      >
                        <option value="none">{isId ? 'Bayangan: Tanpa' : 'Shadow: None'}</option>
                        <option value="sm">{isId ? 'Bayangan: Halus' : 'Shadow: Soft'}</option>
                        <option value="md">{isId ? 'Bayangan: Sedang' : 'Shadow: Medium'}</option>
                        <option value="lg">{isId ? 'Bayangan: Dalam' : 'Shadow: Deep'}</option>
                      </select>
                    </div>
                  </div>
                )}

                {/* Typography for Text / Shape / Icon color */}
                {(selectedElement.kind === 'text' ||
                  selectedElement.kind === 'shape' ||
                  selectedElement.kind === 'icon') && (
                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-[#1E222D]">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {selectedElement.kind === 'icon'
                        ? isId ? 'Warna Ikon' : 'Icon Color'
                        : isId ? 'Teks & Tipografi' : 'Typography'}
                    </div>
                    {selectedElement.kind !== 'icon' && (
                      <textarea
                        rows={2}
                        value={selectedElement.text || ''}
                        placeholder={isId ? 'Label atau teks objek...' : 'Object label or text...'}
                        onChange={(e) =>
                          onUpdateElement(selectedElement.id, { text: e.target.value })
                        }
                        className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-xs focus:outline-none focus:border-blue-500"
                      />
                    )}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11]">
                        <span className="text-[11px] text-slate-500">{isId ? 'Warna' : 'Color'}</span>
                        <input
                          type="color"
                          value={
                            selectedElement.textColor && selectedElement.textColor.startsWith('#')
                              ? selectedElement.textColor
                              : '#0F172A'
                          }
                          onChange={(e) =>
                            onUpdateElement(selectedElement.id, { textColor: e.target.value })
                          }
                          className="w-5 h-5 rounded cursor-pointer"
                        />
                      </label>
                      {selectedElement.kind !== 'icon' && (
                        <>
                          <input
                            type="number"
                            min={10}
                            max={96}
                            aria-label="Ukuran font"
                            value={selectedElement.fontSize ?? 18}
                            onChange={(e) =>
                              onUpdateElement(selectedElement.id, {
                                fontSize: Math.max(10, Math.min(96, Number(e.target.value) || 18)),
                              })
                            }
                            className="w-14 px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-xs font-mono tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateElement(selectedElement.id, {
                                fontWeight: selectedElement.fontWeight === 'bold' ? 'normal' : 'bold',
                              })
                            }
                            className={`p-1.5 rounded-md border cursor-pointer ${
                              selectedElement.fontWeight === 'bold'
                                ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-600'
                                : 'border-slate-200 dark:border-[#232732]'
                            }`}
                          >
                            <Bold className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateElement(selectedElement.id, { italic: !selectedElement.italic })
                            }
                            className={`p-1.5 rounded-md border cursor-pointer ${
                              selectedElement.italic
                                ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-600'
                                : 'border-slate-200 dark:border-[#232732]'
                            }`}
                          >
                            <Italic className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateElement(selectedElement.id, { underline: !selectedElement.underline })
                            }
                            className={`p-1.5 rounded-md border cursor-pointer ${
                              selectedElement.underline
                                ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-600'
                                : 'border-slate-200 dark:border-[#232732]'
                            }`}
                          >
                            <Underline className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                    {selectedElement.kind !== 'icon' && (
                      <div className="flex items-center gap-1.5">
                        <select
                          aria-label="Font objek"
                          value={selectedElement.fontFamily || ''}
                          onChange={(e) =>
                            onUpdateElement(selectedElement.id, {
                              fontFamily: e.target.value || undefined,
                            })
                          }
                          className="flex-1 min-w-0 px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-[11px]"
                        >
                          <option value="">{isId ? 'Font Tema Slide' : 'Slide Theme Font'}</option>
                          {BUILTIN_DESK_FONTS.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.label}
                            </option>
                          ))}
                        </select>
                        <div className="inline-flex rounded-md border border-slate-200 dark:border-[#232732] overflow-hidden">
                          {(
                            [
                              { id: 'left', icon: AlignLeft },
                              { id: 'center', icon: AlignCenter },
                              { id: 'right', icon: AlignRight },
                            ] as const
                          ).map(({ id, icon: Icon }) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => onUpdateElement(selectedElement.id, { textAlign: id })}
                              className={`p-1.5 cursor-pointer ${
                                (selectedElement.textAlign || 'left') === id
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <Icon className="w-3 h-3" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Image Frame & Fit Controls */}
                {selectedElement.kind === 'image' && (
                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-[#1E222D]">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {isId ? 'Bingkai & Potongan Gambar' : 'Image Frame & Fit'}
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'none', label: isId ? 'Polos' : 'None' },
                          { id: 'rounded', label: isId ? 'Bulat' : 'Rounded' },
                          { id: 'circle', label: isId ? 'Lingkaran' : 'Circle' },
                          { id: 'polaroid', label: 'Polaroid' },
                          { id: 'tilted', label: isId ? '3D Miring' : '3D Tilt' },
                        ] as Array<{ id: SlideImageFrame; label: string }>
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => onUpdateElement(selectedElement.id, { imageFrame: f.id })}
                          className={`px-2 py-1 rounded-md border text-[11px] cursor-pointer ${
                            (selectedElement.imageFrame || 'rounded') === f.id
                              ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold'
                              : 'border-slate-200 dark:border-[#232732] text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-1.5">
                      {(['cover', 'contain'] as const).map((fit) => (
                        <button
                          key={fit}
                          type="button"
                          onClick={() => onUpdateElement(selectedElement.id, { imageFit: fit })}
                          className={`flex-1 py-1 rounded-md border text-[11px] cursor-pointer ${
                            (selectedElement.imageFit || 'cover') === fit
                              ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold'
                              : 'border-slate-200 dark:border-[#232732]'
                          }`}
                        >
                          {fit === 'cover' ? (isId ? 'Isi Penuh' : 'Cover') : (isId ? 'Muat Utuh' : 'Contain')}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Chart Data Editor */}
                {selectedElement.kind === 'chart' && (
                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-[#1E222D]">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {isId ? 'Tipe & Data Grafik' : 'Chart Type & Data'}
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {(
                        [
                          { id: 'bar', label: isId ? 'Batang' : 'Bar' },
                          { id: 'line', label: isId ? 'Garis' : 'Line' },
                          { id: 'pie', label: isId ? 'Pai' : 'Pie' },
                          { id: 'donut', label: 'Donut' },
                        ] as Array<{ id: SlideChartType; label: string }>
                      ).map((ct) => (
                        <button
                          key={ct.id}
                          type="button"
                          onClick={() => onUpdateElement(selectedElement.id, { chartType: ct.id })}
                          className={`py-1 rounded-md border text-[11px] cursor-pointer ${
                            (selectedElement.chartType || 'bar') === ct.id
                              ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold'
                              : 'border-slate-200 dark:border-[#232732]'
                          }`}
                        >
                          {ct.label}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={selectedElement.chartTitle || ''}
                      placeholder={isId ? 'Judul grafik...' : 'Chart title...'}
                      onChange={(e) =>
                        onUpdateElement(selectedElement.id, { chartTitle: e.target.value })
                      }
                      className="w-full px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-xs"
                    />
                    <div className="space-y-1">
                      {(selectedElement.chartData || []).map((row, idx) => (
                        <div key={idx} className="flex items-center gap-1">
                          <input
                            type="color"
                            value={row.color || CHART_FALLBACK_COLORS[idx % CHART_FALLBACK_COLORS.length]}
                            onChange={(e) => updateChartRow(idx, { color: e.target.value })}
                            className="w-5 h-5 rounded shrink-0 cursor-pointer"
                          />
                          <input
                            type="text"
                            value={row.label}
                            onChange={(e) => updateChartRow(idx, { label: e.target.value })}
                            className="flex-1 min-w-0 px-1.5 py-0.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-[11px]"
                          />
                          <input
                            type="number"
                            value={row.value}
                            onChange={(e) =>
                              updateChartRow(idx, { value: Number(e.target.value) || 0 })
                            }
                            className="w-14 px-1.5 py-0.5 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-[11px] font-mono tabular-nums text-right"
                          />
                          <button
                            type="button"
                            onClick={() => removeChartRow(idx)}
                            className="p-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={addChartRow}
                        className="w-full py-1 rounded-md border border-dashed border-slate-300 dark:border-slate-600 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1C202B] inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{isId ? 'Tambah Baris Data' : 'Add Data Row'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Layer Ordering */}
                <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-[#1E222D]">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {isId ? 'Urutan Layer' : 'Layer Order'}
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => onReorderLayer(selectedElement.id, 'front')}
                      className="px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] hover:bg-slate-100 dark:hover:bg-[#1C202B] text-[11px] cursor-pointer"
                    >
                      {isId ? 'Paling Depan' : 'Bring to Front'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onReorderLayer(selectedElement.id, 'back')}
                      className="px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] hover:bg-slate-100 dark:hover:bg-[#1C202B] text-[11px] cursor-pointer"
                    >
                      {isId ? 'Paling Belakang' : 'Send to Back'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB 2: OBJECT ANIMATIONS & CLICK TIMELINE */}
        {activeTab === 'animation' && (
          <div className="space-y-3.5">
            <button
              type="button"
              data-testid="inspector-preview-animations-btn"
              onClick={onPreviewAnimations}
              className="w-full py-1.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{isId ? 'Putar Pratinjau Animasi Slide' : 'Preview Slide Animations'}</span>
            </button>

            {selectedElement ? (
              <div className="space-y-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0F1218]">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {isId ? 'Animasi Objek Terpilih' : 'Selected Object Animation'}
                  </span>
                  {selectedElement.animation && (
                    <button
                      type="button"
                      onClick={() => setElementAnimation('none', 'none')}
                      className="text-[11px] text-rose-600 hover:underline cursor-pointer"
                    >
                      {isId ? 'Hapus' : 'Clear'}
                    </button>
                  )}
                </div>

                {/* Phase Selector */}
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'entrance', labelId: 'Masuk', labelEn: 'Entrance' },
                      { id: 'emphasis', labelId: 'Penekanan', labelEn: 'Emphasis' },
                      { id: 'exit', labelId: 'Keluar', labelEn: 'Exit' },
                    ] as Array<{ id: SlideAnimPhase; labelId: string; labelEn: string }>
                  ).map((ph) => {
                    const active = selectedElement.animation?.phase === ph.id;
                    return (
                      <button
                        key={ph.id}
                        type="button"
                        onClick={() => {
                          const defaultEff: SlideAnimEffect =
                            ph.id === 'emphasis' ? 'pulse' : 'fade';
                          setElementAnimation(ph.id, defaultEff);
                        }}
                        className={`py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                          active
                            ? 'border-blue-500 bg-blue-600 text-white'
                            : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {isId ? ph.labelId : ph.labelEn}
                      </button>
                    );
                  })}
                </div>

                {/* Effect Grid */}
                {selectedElement.animation && selectedElement.animation.phase !== 'none' && (
                  <>
                    <div className="grid grid-cols-2 gap-1">
                      {ELEMENT_ANIMATION_OPTIONS.filter((opt) =>
                        opt.phases.includes(selectedElement.animation!.phase)
                      ).map((opt) => (
                        <button
                          key={opt.effect}
                          type="button"
                          onClick={() =>
                            setElementAnimation(
                              selectedElement.animation!.phase,
                              opt.effect,
                              selectedElement.animation!.trigger
                            )
                          }
                          className={`px-2 py-1 rounded-md border text-left text-[11px] truncate cursor-pointer ${
                            selectedElement.animation?.effect === opt.effect
                              ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold'
                              : 'border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {isId ? opt.labelId : opt.labelEn}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <label className="block space-y-0.5">
                        <span className="text-[11px] text-slate-500">
                          {isId ? 'Pemicu Mulai' : 'Start Trigger'}
                        </span>
                        <select
                          value={selectedElement.animation.trigger}
                          onChange={(e) =>
                            onUpdateElement(selectedElement.id, {
                              animation: {
                                ...selectedElement.animation!,
                                trigger: e.target.value as SlideAnimTrigger,
                              },
                            })
                          }
                          className="w-full px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs"
                        >
                          <option value="on-click">{isId ? 'Saat Diklik' : 'On Click'}</option>
                          <option value="with-previous">{isId ? 'Bersama Sebelumnya' : 'With Previous'}</option>
                          <option value="after-previous">{isId ? 'Setelah Sebelumnya' : 'After Previous'}</option>
                        </select>
                      </label>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-0.5">
                          <span className="text-[11px] text-slate-500 flex justify-between font-mono tabular-nums">
                            <span>{isId ? 'Durasi' : 'Duration'}</span>
                            <span>{(selectedElement.animation.durationMs / 1000).toFixed(1)}s</span>
                          </span>
                          <input
                            type="range"
                            min={200}
                            max={2000}
                            step={100}
                            value={selectedElement.animation.durationMs}
                            onChange={(e) =>
                              onUpdateElement(selectedElement.id, {
                                animation: {
                                  ...selectedElement.animation!,
                                  durationMs: Number(e.target.value),
                                },
                              })
                            }
                            className="w-full accent-blue-600"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[11px] text-slate-500 flex justify-between font-mono tabular-nums">
                            <span>{isId ? 'Jeda' : 'Delay'}</span>
                            <span>{(selectedElement.animation.delayMs / 1000).toFixed(1)}s</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={2000}
                            step={100}
                            value={selectedElement.animation.delayMs}
                            onChange={(e) =>
                              onUpdateElement(selectedElement.id, {
                                animation: {
                                  ...selectedElement.animation!,
                                  delayMs: Number(e.target.value),
                                },
                              })
                            }
                            className="w-full accent-blue-600"
                          />
                        </label>
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isId
                  ? 'Pilih objek di kanvas 16:9 untuk menambahkan animasi masuk, penekanan, atau keluar.'
                  : 'Select an object on the 16:9 canvas to assign entrance, emphasis, or exit animations.'}
              </p>
            )}

            {/* Animation Sequence List */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-[#1E222D]">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span>{isId ? 'Urutan Animasi Slide Ini' : 'Slide Animation Order'}</span>
                <span className="font-mono tabular-nums">{timeline.orderedAnimated.length}</span>
              </div>
              {timeline.orderedAnimated.length === 0 ? (
                <div className="text-[11px] text-slate-400 py-2">
                  {isId ? 'Belum ada objek beranimasi di slide ini.' : 'No animated objects on this slide yet.'}
                </div>
              ) : (
                <div className="space-y-1">
                  {timeline.orderedAnimated.map((el, idx) => {
                    const stepNum = timeline.elementStepMap[el.id] ?? idx + 1;
                    const isSel = selectedElement?.id === el.id;
                    return (
                      <div
                        key={el.id}
                        onClick={() => onSelectElement(el.id)}
                        className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md border cursor-pointer ${
                          isSel
                            ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-500/15'
                            : 'border-slate-200 dark:border-[#232732] hover:bg-slate-50 dark:hover:bg-[#191E2A]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="w-4 h-4 rounded bg-blue-600 text-white text-[10px] font-mono tabular-nums flex items-center justify-center shrink-0">
                            {stepNum}
                          </span>
                          <div className="min-w-0">
                            <div className="text-[11px] font-medium text-slate-900 dark:text-white truncate">
                              {el.text?.trim() || el.chartTitle || el.shapeKind || el.kind}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {el.animation?.phase} · {el.animation?.effect}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              shiftAnimOrder(el.id, -1);
                            }}
                            className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-[#262C3B] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx >= timeline.orderedAnimated.length - 1}
                            onClick={(e) => {
                              e.stopPropagation();
                              shiftAnimOrder(el.id, 1);
                            }}
                            className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-[#262C3B] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: SLIDE TRANSITION, LAYOUT & BACKGROUND */}
        {activeTab === 'slide' && (
          <div className="space-y-4">
            {/* Slide Transition */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {isId ? 'Transisi Antar Slide' : 'Slide Transition'}
                </span>
                <button
                  type="button"
                  data-testid="inspector-preview-transition-btn"
                  onClick={onPreviewTransition}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[11px] font-semibold hover:bg-blue-100 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>{isId ? 'Pratinjau' : 'Preview'}</span>
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {SLIDE_TRANSITION_OPTIONS.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    data-testid={`transition-opt-${tr.id}`}
                    onClick={() => onChangeTransition(tr.id, activeTransitionDurationMs)}
                    className={`px-2 py-1.5 rounded-md border text-[11px] truncate cursor-pointer ${
                      activeTransition === tr.id
                        ? 'border-blue-500 bg-blue-600 text-white font-semibold'
                        : 'border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-slate-700 dark:text-slate-300 hover:border-slate-300'
                    }`}
                  >
                    {isId ? tr.labelId : tr.labelEn}
                  </button>
                ))}
              </div>
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-500 flex justify-between font-mono tabular-nums">
                  <span>{isId ? 'Durasi Transisi' : 'Transition Duration'}</span>
                  <span>{(activeTransitionDurationMs / 1000).toFixed(2)}s</span>
                </span>
                <input
                  type="range"
                  min={200}
                  max={2000}
                  step={50}
                  value={activeTransitionDurationMs}
                  onChange={(e) => onChangeTransition(activeTransition, Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </label>
              <button
                type="button"
                onClick={() => onApplyTransitionAll(activeTransition, activeTransitionDurationMs)}
                className="w-full py-1.5 rounded-md border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] hover:bg-slate-100 dark:hover:bg-[#1C202B] text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {isId ? 'Terapkan Transisi ke Semua Slide' : 'Apply Transition to All Slides'}
              </button>
            </div>

            {/* Slide Background */}
            <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-[#1E222D]">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isId ? 'Latar Khusus Slide Ini' : 'Per-Slide Background'}
              </div>
              <div className="grid grid-cols-4 gap-1 text-[11px]">
                {(
                  [
                    { id: 'theme', label: isId ? 'Tema' : 'Theme' },
                    { id: 'solid', label: isId ? 'Solid' : 'Solid' },
                    { id: 'gradient', label: isId ? 'Gradien' : 'Gradient' },
                    { id: 'image', label: isId ? 'Gambar' : 'Image' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      onChangeBackground(
                        m.id === 'gradient'
                          ? { mode: 'gradient', gradient: currentBg.gradient || SLIDE_GRADIENT_PRESETS[0].css }
                          : m.id === 'solid'
                          ? { mode: 'solid', color: currentBg.color || '#0F172A' }
                          : m.id === 'image'
                          ? { mode: 'image', imageUrl: currentBg.imageUrl || bgImageInput, overlayOpacity: currentBg.overlayOpacity ?? 0.35 }
                          : { mode: 'theme' }
                      )
                    }
                    className={`py-1 rounded-md border cursor-pointer ${
                      currentBg.mode === m.id
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold'
                        : 'border-slate-200 dark:border-[#232732]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {currentBg.mode === 'solid' && (
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={currentBg.color || '#0F172A'}
                    onChange={(e) => onChangeBackground({ mode: 'solid', color: e.target.value })}
                    className="w-8 h-8 rounded border border-slate-200 dark:border-[#232732] cursor-pointer"
                  />
                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    {currentBg.color || '#0F172A'}
                  </span>
                </div>
              )}

              {currentBg.mode === 'gradient' && (
                <div className="grid grid-cols-4 gap-1.5">
                  {SLIDE_GRADIENT_PRESETS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      title={isId ? g.labelId : g.labelEn}
                      onClick={() => onChangeBackground({ mode: 'gradient', gradient: g.css })}
                      style={{ backgroundImage: g.css }}
                      className={`h-8 rounded-md border cursor-pointer ${
                        currentBg.gradient === g.css
                          ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-[#13161C]'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    />
                  ))}
                </div>
              )}

              {currentBg.mode === 'image' && (
                <div className="space-y-2">
                  <div className="flex gap-1">
                    <input
                      type="url"
                      value={bgImageInput}
                      onChange={(e) => setBgImageInput(e.target.value)}
                      placeholder="https://... atau /assets/..."
                      className="flex-1 min-w-0 px-2 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onChangeBackground({
                          mode: 'image',
                          imageUrl: bgImageInput.trim(),
                          overlayOpacity: currentBg.overlayOpacity ?? 0.35,
                        })
                      }
                      className="px-2 py-1 rounded-md bg-blue-600 text-white text-[11px] font-medium cursor-pointer"
                    >
                      OK
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenAssetGalleryForBg}
                    className="w-full py-1.5 rounded-md border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>{isId ? 'Pilih dari Galeri Aset (/assets)' : 'Pick from Asset Gallery'}</span>
                  </button>
                  <label className="block space-y-0.5">
                    <span className="text-[11px] text-slate-500 flex justify-between font-mono tabular-nums">
                      <span>{isId ? 'Lapisan Gelap (Scrim)' : 'Dark Scrim Overlay'}</span>
                      <span>{Math.round((currentBg.overlayOpacity ?? 0.35) * 100)}%</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={80}
                      value={Math.round((currentBg.overlayOpacity ?? 0.35) * 100)}
                      onChange={(e) =>
                        onChangeBackground({
                          mode: 'image',
                          imageUrl: currentBg.imageUrl || bgImageInput,
                          overlayOpacity: Number(e.target.value) / 100,
                        })
                      }
                      className="w-full accent-blue-600"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Slide Layout Quick Switcher */}
            <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-[#1E222D]">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isId ? 'Terapkan Layout Slide' : 'Apply Slide Layout'}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {SLIDE_LAYOUT_OPTIONS.map((lay) => (
                  <button
                    key={lay.id}
                    type="button"
                    onClick={() => onApplyLayout(lay.id)}
                    className={`p-2 rounded-md border text-left transition-colors cursor-pointer ${
                      slideMeta.layout === lay.id
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] hover:border-slate-300'
                    }`}
                  >
                    <div className="text-[11px] font-semibold text-slate-900 dark:text-white truncate">
                      {isId ? lay.labelId : lay.labelEn}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                      {isId ? lay.descId : lay.descEn}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
