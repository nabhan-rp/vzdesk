import React, { useMemo, useState } from 'react';
import { Pipette, Palette, X } from 'lucide-react';
import {
  cmykToRgba,
  DEFAULT_COLOR_SWATCHES,
  parseCssColorToRgba,
  rgbaToCmyk,
  rgbaToCss,
  rgbaToHex,
} from '../utils/colorTools';

interface ColorPickerPopoverProps {
  value: string;
  onChange: (colorCss: string) => void;
  label?: string;
  compact?: boolean;
}

interface EyeDropperCtor {
  new (): { open: () => Promise<{ sRGBHex: string }> };
}

export const ColorPickerPopover: React.FC<ColorPickerPopoverProps> = ({
  value,
  onChange,
  label = 'Warna',
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'hex' | 'rgba' | 'cmyk'>('hex');
  const [swatches, setSwatches] = useState<string[]>(DEFAULT_COLOR_SWATCHES);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [eyeError, setEyeError] = useState<string | null>(null);

  const rgba = useMemo(() => parseCssColorToRgba(value || '#2563eb'), [value]);
  const hex = useMemo(() => rgbaToHex(rgba, false), [rgba]);
  const cmyk = useMemo(() => rgbaToCmyk(rgba), [rgba]);

  const updateRgba = (next: { r?: number; g?: number; b?: number; a?: number }) => {
    onChange(
      rgbaToCss({
        r: next.r ?? rgba.r,
        g: next.g ?? rgba.g,
        b: next.b ?? rgba.b,
        a: next.a ?? rgba.a,
      })
    );
  };

  const updateCmyk = (next: { c?: number; m?: number; y?: number; k?: number }) => {
    const converted = cmykToRgba(
      {
        c: next.c ?? cmyk.c,
        m: next.m ?? cmyk.m,
        y: next.y ?? cmyk.y,
        k: next.k ?? cmyk.k,
      },
      rgba.a
    );
    onChange(rgbaToCss(converted));
  };

  const handleEyeDropper = async () => {
    setEyeError(null);
    const Ctor = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper;
    if (!Ctor) {
      setEyeError('EyeDropper belum didukung di peramban ini (gunakan Chrome/Edge desktop).');
      return;
    }
    try {
      const dropper = new Ctor();
      const result = await dropper.open();
      if (result?.sRGBHex) {
        onChange(result.sRGBHex);
        if (!swatches.includes(result.sRGBHex)) {
          setSwatches((prev) => [result.sRGBHex, ...prev.slice(0, 15)]);
        }
      }
    } catch {
      // User canceled dropper
    }
  };

  const handleDropSwatch = (targetIdx: number) => {
    if (dragIdx === null || dragIdx === targetIdx) return;
    setSwatches((prev) => {
      const next = [...prev];
      const [moved] = next.splice(dragIdx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
    setDragIdx(null);
  };

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={label}
        title={`${label}: ${value}`}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors ${
          compact ? 'px-1.5 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        }`}
      >
        <span
          className="w-3.5 h-3.5 rounded border border-slate-300 dark:border-slate-600 shrink-0"
          style={{ backgroundColor: value || '#2563eb' }}
        />
        {!compact && <span className="font-medium text-slate-700 dark:text-slate-200">{label}</span>}
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-1.5 z-50 w-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
              <Palette className="w-3.5 h-3.5 text-blue-600" />
              <span>{label}</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleEyeDropper}
                title="Ambil Warna Layar (EyeDropper)"
                aria-label="Ambil warna dari layar"
                className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-slate-800"
              >
                <Pipette className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Tutup pemilih warna"
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {eyeError && <p className="text-[11px] text-amber-600 dark:text-amber-400">{eyeError}</p>}

          <div className="flex items-center gap-2">
            <input
              type="color"
              value={hex}
              onChange={(e) => onChange(e.target.value)}
              aria-label="Pilih warna spektrum"
              className="w-10 h-8 rounded border border-slate-200 dark:border-slate-700 cursor-pointer bg-transparent"
            />
            <div className="flex-1 flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800 text-[11px] font-medium">
              {(['hex', 'rgba', 'cmyk'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`flex-1 py-1 rounded uppercase ${
                    mode === m
                      ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {mode === 'hex' && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <label className="text-[11px] font-mono text-slate-500 w-10">HEX</label>
                <input
                  type="text"
                  value={hex}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    if (/^#?[0-9a-fA-F]{3,8}$/.test(v)) {
                      onChange(v.startsWith('#') ? v : `#${v}`);
                    }
                  }}
                  className="flex-1 px-2 py-1 text-xs font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div className="flex items-center gap-2">
                <label className="text-[11px] font-mono text-slate-500 w-10">Alpha</label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={rgba.a}
                  onChange={(e) => updateRgba({ a: Number(e.target.value) })}
                  className="flex-1 accent-blue-600"
                />
                <span className="text-[11px] font-mono w-9 text-right">{Math.round(rgba.a * 100)}%</span>
              </div>
            </div>
          )}

          {mode === 'rgba' && (
            <div className="grid grid-cols-4 gap-1.5">
              {(['r', 'g', 'b'] as const).map((ch) => (
                <label key={ch} className="block text-[10px] font-mono text-slate-500 uppercase">
                  {ch}
                  <input
                    type="number"
                    min={0}
                    max={255}
                    value={rgba[ch]}
                    onChange={(e) => updateRgba({ [ch]: Number(e.target.value) })}
                    className="mt-0.5 w-full px-1.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </label>
              ))}
              <label className="block text-[10px] font-mono text-slate-500 uppercase">
                A
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.1}
                  value={rgba.a}
                  onChange={(e) => updateRgba({ a: Number(e.target.value) })}
                  className="mt-0.5 w-full px-1.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </label>
            </div>
          )}

          {mode === 'cmyk' && (
            <div className="grid grid-cols-4 gap-1.5">
              {(['c', 'm', 'y', 'k'] as const).map((ch) => (
                <label key={ch} className="block text-[10px] font-mono text-slate-500 uppercase">
                  {ch}%
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={cmyk[ch]}
                    onChange={(e) => updateCmyk({ [ch]: Number(e.target.value) })}
                    className="mt-0.5 w-full px-1.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </label>
              ))}
            </div>
          )}

          <div>
            <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
              <span>Palet Swatch (seret untuk susun ulang)</span>
              <button
                type="button"
                onClick={() => {
                  const cur = rgbaToCss(rgba);
                  if (!swatches.includes(cur)) setSwatches((p) => [cur, ...p.slice(0, 15)]);
                }}
                className="text-blue-600 hover:underline font-medium"
              >
                + Simpan
              </button>
            </div>
            <div className="grid grid-cols-8 gap-1.5">
              {swatches.map((sw, idx) => (
                <button
                  key={`${sw}-${idx}`}
                  type="button"
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropSwatch(idx)}
                  onClick={() => onChange(sw)}
                  title={sw}
                  aria-label={`Pilih swatch ${sw}`}
                  className="w-6 h-6 rounded-md border border-slate-300 dark:border-slate-600 hover:scale-110 transition-transform"
                  style={{ backgroundColor: sw }}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
