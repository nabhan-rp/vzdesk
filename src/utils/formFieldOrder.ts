import type { FormField } from '../types/desk';

/**
 * Pure helper to move a VZ Forms question card up (-1) or down (+1).
 */
export function moveFormFieldByOffset(
  fields: FormField[],
  index: number,
  delta: -1 | 1
): FormField[] {
  const targetIndex = index + delta;
  if (
    index < 0 ||
    index >= fields.length ||
    targetIndex < 0 ||
    targetIndex >= fields.length
  ) {
    return fields;
  }
  const next = [...fields];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}

/**
 * Pure helper to reorder VZ Forms question cards via Drag and Drop.
 */
export function reorderFormFieldsById(
  fields: FormField[],
  sourceId: string,
  targetId: string
): FormField[] {
  if (!sourceId || !targetId || sourceId === targetId) return fields;
  const fromIndex = fields.findIndex((f) => f.id === sourceId);
  const toIndex = fields.findIndex((f) => f.id === targetId);
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return fields;
  const next = [...fields];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}
