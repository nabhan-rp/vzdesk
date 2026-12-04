import { useEffect, useState } from 'react';
import type { DocPaperSize, Language, MeasurementUnit } from '../types/desk';

export const MEASUREMENT_UNIT_STORAGE_KEY = 'vz_desk_measurement_unit_v1';
export const MEASUREMENT_UNIT_EVENT = 'vz:measurement-unit-changed';

export const MM_PER_CM = 10;
export const MM_PER_INCH = 25.4;

export function normalizeMeasurementUnit(raw?: string | null): MeasurementUnit {
  if (raw === 'mm' || raw === 'in' || raw === 'cm') return raw;
  return 'cm';
}

export function getGlobalMeasurementUnit(): MeasurementUnit {
  if (typeof window === 'undefined') return 'cm';
  try {
    return normalizeMeasurementUnit(window.localStorage.getItem(MEASUREMENT_UNIT_STORAGE_KEY));
  } catch {
    return 'cm';
  }
}

export function setGlobalMeasurementUnit(unit: MeasurementUnit): void {
  const safe = normalizeMeasurementUnit(unit);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MEASUREMENT_UNIT_STORAGE_KEY, safe);
  } catch {
    // ignore storage failures
  }
  window.dispatchEvent(new CustomEvent(MEASUREMENT_UNIT_EVENT, { detail: { unit: safe } }));
}

export function useMeasurementUnit(initialOverride?: MeasurementUnit): [MeasurementUnit, (u: MeasurementUnit) => void] {
  const [unit, setUnitState] = useState<MeasurementUnit>(() =>
    initialOverride ? normalizeMeasurementUnit(initialOverride) : getGlobalMeasurementUnit()
  );

  useEffect(() => {
    const onChanged = (e: Event) => {
      const custom = e as CustomEvent<{ unit?: MeasurementUnit }>;
      const next = custom.detail?.unit
        ? normalizeMeasurementUnit(custom.detail.unit)
        : getGlobalMeasurementUnit();
      setUnitState(next);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === MEASUREMENT_UNIT_STORAGE_KEY) {
        setUnitState(normalizeMeasurementUnit(e.newValue));
      }
    };
    window.addEventListener(MEASUREMENT_UNIT_EVENT, onChanged);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(MEASUREMENT_UNIT_EVENT, onChanged);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const update = (next: MeasurementUnit) => {
    const safe = normalizeMeasurementUnit(next);
    setUnitState(safe);
    setGlobalMeasurementUnit(safe);
  };

  return [unit, update];
}

/** Convert canonical millimeters to display value in target unit. */
export function mmToUnit(mm: number, unit: MeasurementUnit): number {
  const safeMm = Number.isFinite(mm) ? mm : 0;
  if (unit === 'mm') return Math.round(safeMm * 10) / 10;
  if (unit === 'in') return Math.round((safeMm / MM_PER_INCH) * 100) / 100;
  return Math.round((safeMm / MM_PER_CM) * 100) / 100;
}

/** Convert user-entered value in target unit back into canonical millimeters. */
export function unitToMm(value: number, unit: MeasurementUnit): number {
  const safeVal = Number.isFinite(value) ? value : 0;
  if (unit === 'mm') return Math.round(safeVal * 10) / 10;
  if (unit === 'in') return Math.round(safeVal * MM_PER_INCH * 10) / 10;
  return Math.round(safeVal * MM_PER_CM * 10) / 10;
}

/** Input step size appropriate for number fields in the chosen unit. */
export function getUnitInputStep(unit: MeasurementUnit): number {
  if (unit === 'mm') return 1;
  if (unit === 'in') return 0.05;
  return 0.1;
}

export function getUnitShortLabel(unit: MeasurementUnit): string {
  if (unit === 'in') return 'in';
  return unit;
}

export function getUnitFullLabel(unit: MeasurementUnit, lang: Language = 'id'): string {
  if (unit === 'mm') return lang === 'id' ? 'Milimeter (mm)' : 'Millimeters (mm)';
  if (unit === 'in') return lang === 'id' ? 'Inci (inch)' : 'Inches (in)';
  return lang === 'id' ? 'Sentimeter (cm)' : 'Centimeters (cm)';
}

export function formatLengthFromMm(
  mm: number,
  unit: MeasurementUnit,
  options?: { includeUnit?: boolean; decimals?: number }
): string {
  const includeUnit = options?.includeUnit !== false;
  const converted = mmToUnit(mm, unit);
  const decimals =
    options?.decimals ??
    (unit === 'mm' ? (Number.isInteger(converted) ? 0 : 1) : unit === 'in' ? 2 : 1);
  const formatted = converted.toFixed(decimals).replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');
  return includeUnit ? `${formatted} ${getUnitShortLabel(unit)}` : formatted;
}

export function formatPaperDimensions(
  widthMm: number,
  heightMm: number,
  unit: MeasurementUnit
): string {
  const w = formatLengthFromMm(widthMm, unit, { includeUnit: false });
  const h = formatLengthFromMm(heightMm, unit, { includeUnit: false });
  return `${w} × ${h} ${getUnitShortLabel(unit)}`;
}

const STANDARD_PAPER_MM: Record<Exclude<DocPaperSize, 'custom'>, [number, number]> = {
  a4: [210, 297],
  letter: [216, 279],
  legal: [216, 356],
  f4: [215, 330],
  a5: [148, 210],
  b5: [176, 250],
  a3: [297, 420],
};

export function formatPaperSizeOptionLabel(
  paperSize: DocPaperSize,
  unit: MeasurementUnit,
  lang: Language = 'id'
): string {
  if (paperSize === 'custom') {
    return lang === 'id'
      ? `Kustom (${getUnitShortLabel(unit)})`
      : `Custom (${getUnitShortLabel(unit)})`;
  }
  const [w, h] = STANDARD_PAPER_MM[paperSize];
  const names: Record<Exclude<DocPaperSize, 'custom'>, string> = {
    a4: 'A4',
    letter: 'US Letter',
    legal: 'US Legal',
    f4: 'F4 / Folio',
    a5: 'A5',
    b5: 'B5',
    a3: 'A3',
  };
  return `${names[paperSize]} (${formatPaperDimensions(w, h, unit)})`;
}

export interface RulerTick {
  index: number;
  label: string;
  showLabel: boolean;
  mm: number;
  isPageBoundary?: boolean;
}

/** Generate clean major ruler ticks in cm, mm, or inches. */
export function buildRulerTicks(
  totalMm: number,
  unit: MeasurementUnit,
  singlePageMm?: number
): { unitLabel: string; ticks: RulerTick[] } {
  const safeTotalMm = Math.max(40, totalMm);
  const ticks: RulerTick[] = [];

  if (unit === 'in') {
    const totalIn = Math.max(4, Math.ceil(safeTotalMm / MM_PER_INCH));
    const singlePageIn = singlePageMm ? Math.round(singlePageMm / MM_PER_INCH) : 0;
    const step = totalIn > 24 ? 2 : 1;
    for (let i = 0; i <= totalIn; i++) {
      ticks.push({
        index: i,
        label: String(i),
        showLabel: i > 0 && i < totalIn && i % step === 0,
        mm: Math.round(i * MM_PER_INCH * 10) / 10,
        isPageBoundary: singlePageIn > 0 && i > 0 && i < totalIn && i % singlePageIn === 0,
      });
    }
    return { unitLabel: 'in', ticks };
  }

  if (unit === 'mm') {
    // 10mm major ticks, labelled every 20mm or 50mm so labels stay legible without crowding
    const totalTens = Math.max(10, Math.round(safeTotalMm / 10));
    const singlePageTens = singlePageMm ? Math.round(singlePageMm / 10) : 0;
    const labelEveryTens = totalTens > 60 ? 5 : totalTens > 28 ? 4 : 2;
    for (let i = 0; i <= totalTens; i++) {
      const mmVal = i * 10;
      ticks.push({
        index: i,
        label: String(mmVal),
        showLabel: i > 0 && i < totalTens && i % labelEveryTens === 0,
        mm: mmVal,
        isPageBoundary: singlePageTens > 0 && i > 0 && i < totalTens && i % singlePageTens === 0,
      });
    }
    return { unitLabel: 'mm', ticks };
  }

  // Default: cm
  const totalCm = Math.max(10, Math.round(safeTotalMm / 10));
  const singlePageCm = singlePageMm ? Math.round(singlePageMm / 10) : 0;
  const labelEveryCm = totalCm > 80 ? 5 : totalCm > 36 ? 2 : 1;
  for (let i = 0; i <= totalCm; i++) {
    ticks.push({
      index: i,
      label: String(i),
      showLabel: i > 0 && i < totalCm && i % labelEveryCm === 0,
      mm: i * 10,
      isPageBoundary: singlePageCm > 0 && i > 0 && i < totalCm && i % singlePageCm === 0,
    });
  }
  return { unitLabel: 'cm', ticks };
}
