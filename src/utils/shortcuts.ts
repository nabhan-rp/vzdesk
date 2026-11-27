import type { ShortcutActionId, ShortcutCategory } from '../types/desk';
import { safeStorageGet, safeStorageSet } from './browserCompat';

export interface ShortcutDefinition {
  id: ShortcutActionId;
  category: ShortcutCategory;
  defaultCombo: string;
  /** If true, the shortcut can trigger even while typing inside inputs/textareas (e.g. Mod+S, Mod+K). */
  allowInInput?: boolean;
  /** If true, action is only meaningful when editing a document. */
  editorOnly?: boolean;
}

export const SHORTCUT_STORAGE_KEY = 'vz_desk_keyboard_shortcuts_v1';

export const SHORTCUT_DEFINITIONS: ShortcutDefinition[] = [
  // Document & Editor
  {
    id: 'create_new',
    category: 'document',
    defaultCombo: 'Alt+N',
  },
  {
    id: 'save_snapshot',
    category: 'document',
    defaultCombo: 'Mod+S',
    allowInInput: true,
    editorOnly: true,
  },
  {
    id: 'open_share',
    category: 'document',
    defaultCombo: 'Alt+Shift+S',
    editorOnly: true,
  },
  {
    id: 'toggle_activity',
    category: 'document',
    defaultCombo: 'Alt+H',
    editorOnly: true,
  },
  {
    id: 'toggle_ai',
    category: 'document',
    defaultCombo: 'Alt+J',
    editorOnly: true,
  },
  // Switch View (Navigation)
  {
    id: 'view_home',
    category: 'navigation',
    defaultCombo: 'Alt+1',
  },
  {
    id: 'view_suite',
    category: 'navigation',
    defaultCombo: 'Alt+2',
  },
  {
    id: 'view_ecosystem',
    category: 'navigation',
    defaultCombo: 'Alt+3',
  },
  {
    id: 'view_ugc',
    category: 'navigation',
    defaultCombo: 'Alt+4',
  },
  {
    id: 'view_vault',
    category: 'navigation',
    defaultCombo: 'Alt+5',
  },
  // Global Tools
  {
    id: 'focus_search',
    category: 'tools',
    defaultCombo: 'Mod+K',
    allowInInput: true,
  },
  {
    id: 'open_vault_modal',
    category: 'tools',
    defaultCombo: 'Alt+V',
  },
  {
    id: 'open_shortcuts',
    category: 'tools',
    defaultCombo: 'Shift+?',
  },
];

export type ShortcutBindingMap = Record<ShortcutActionId, string>;

export const DEFAULT_SHORTCUT_BINDINGS: ShortcutBindingMap = Object.fromEntries(
  SHORTCUT_DEFINITIONS.map((def) => [def.id, def.defaultCombo])
) as ShortcutBindingMap;

const MODIFIER_KEYS = new Set(['Control', 'Meta', 'Alt', 'Shift', 'AltGraph', 'OS']);

export function detectIsMac(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    userAgentData?: { platform?: string };
    maxTouchPoints?: number;
  };
  const platform = nav.userAgentData?.platform || nav.platform || nav.userAgent || '';
  if (/mac|iphone|ipad|ipod/i.test(platform)) return true;
  // iPadOS 13+ desktop Safari reports MacIntel with touch points
  if (platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1) return true;
  return false;
}

/**
 * Normalize a key string to a canonical token (e.g. "a" -> "A", " " -> "Space", "/" -> "/").
 */
export function normalizePrimaryKey(key: string, code?: string, altKey = false): string | null {
  if (!key || MODIFIER_KEYS.has(key)) return null;

  // On macOS, Alt+<letter/digit> alters e.key into accented/dead glyphs; prefer physical e.code.
  if (altKey && code) {
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Digit[0-9]$/.test(code)) return code.slice(5);
    if (code === 'Slash') return '/';
  }

  if (key === ' ' || key === 'Spacebar') return 'Space';
  if (key === 'Esc' || key === 'Escape') return 'Escape';
  if (key === 'Return') return 'Enter';
  if (key === 'Del') return 'Delete';
  if (key === 'Up') return 'ArrowUp';
  if (key === 'Down') return 'ArrowDown';
  if (key === 'Left') return 'ArrowLeft';
  if (key === 'Right') return 'ArrowRight';
  if (key.length === 1) {
    return key.length === 1 && /[a-z]/i.test(key) ? key.toUpperCase() : key;
  }
  return key;
}

/**
 * Normalize a stored or user-entered shortcut combo string into canonical modifier order:
 * Mod + Alt + Shift + PrimaryKey
 */
export function normalizeComboString(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const parts = trimmed.split('+').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;

  let mod = false;
  let alt = false;
  let shift = false;
  let primary: string | null = null;

  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower === 'mod' || lower === 'ctrl' || lower === 'control' || lower === 'cmd' || lower === 'meta' || lower === 'command') {
      mod = true;
    } else if (lower === 'alt' || lower === 'option' || lower === 'opt') {
      alt = true;
    } else if (lower === 'shift') {
      shift = true;
    } else {
      primary = normalizePrimaryKey(part);
    }
  }

  if (!primary) return null;

  const tokens: string[] = [];
  if (mod) tokens.push('Mod');
  if (alt) tokens.push('Alt');
  if (shift) tokens.push('Shift');
  tokens.push(primary);
  return tokens.join('+');
}

export interface KeyEventLike {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/**
 * Convert a KeyboardEvent into a canonical shortcut combo string, or null if only modifiers were pressed.
 */
export function keyboardEventToCombo(event: KeyEventLike, isMac = false): string | null {
  const primary = normalizePrimaryKey(event.key, event.code, event.altKey);
  if (!primary) return null;

  const hasMod = isMac ? event.metaKey || event.ctrlKey : event.ctrlKey || event.metaKey;
  const tokens: string[] = [];
  if (hasMod) tokens.push('Mod');
  if (event.altKey) tokens.push('Alt');
  if (event.shiftKey) tokens.push('Shift');
  tokens.push(primary);
  return tokens.join('+');
}

/**
 * Check whether an event target is an editable text field where non-modifier shortcuts must not hijack typing.
 */
export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
  };
  if (el.isContentEditable) return true;
  const tag = (el.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if (typeof el.getAttribute === 'function' && el.getAttribute('role') === 'textbox') {
    return true;
  }
  return false;
}

/**
 * Decide if a matched shortcut is safe to execute when focus is inside an editable field.
 */
export function canTriggerInEditableTarget(combo: string, def: ShortcutDefinition): boolean {
  if (def.allowInInput) return true;
  // Allow explicit Mod+ or Alt+ combinations unless it's a single key or Shift+<char>
  const normalized = normalizeComboString(combo);
  if (!normalized) return false;
  return normalized.startsWith('Mod+');
}

/**
 * Find whether another action already owns `candidateCombo`.
 */
export function findShortcutConflict(
  bindings: ShortcutBindingMap,
  targetActionId: ShortcutActionId,
  candidateCombo: string
): ShortcutActionId | null {
  const canonical = normalizeComboString(candidateCombo);
  if (!canonical) return null;

  for (const def of SHORTCUT_DEFINITIONS) {
    if (def.id === targetActionId) continue;
    if (normalizeComboString(bindings[def.id]) === canonical) {
      return def.id;
    }
  }
  return null;
}

/**
 * Apply a new binding with explicit conflict resolution ('swap' or 'override').
 */
export function applyBindingUpdate(
  bindings: ShortcutBindingMap,
  actionId: ShortcutActionId,
  nextCombo: string,
  resolution: 'swap' | 'override' = 'swap'
): ShortcutBindingMap {
  const canonical = normalizeComboString(nextCombo);
  if (!canonical) return bindings;

  const conflictId = findShortcutConflict(bindings, actionId, canonical);
  const next: ShortcutBindingMap = { ...bindings };

  if (conflictId) {
    if (resolution === 'swap') {
      next[conflictId] = bindings[actionId];
    } else {
      next[conflictId] = '';
    }
  }
  next[actionId] = canonical;
  return next;
}

/**
 * Format a canonical combo into platform-appropriate keycap labels.
 */
export function formatComboTokens(combo: string, isMac = false): string[] {
  if (!combo) return [];
  return combo.split('+').map((token) => {
    if (token === 'Mod') return isMac ? '⌘' : 'Ctrl';
    if (token === 'Alt') return isMac ? '⌥' : 'Alt';
    if (token === 'Shift') return isMac ? '⇧' : 'Shift';
    if (token === 'Escape') return 'Esc';
    return token;
  });
}

export function formatComboInline(combo: string, isMac = false): string {
  const tokens = formatComboTokens(combo, isMac);
  return isMac ? tokens.join('') : tokens.join('+');
}

export function mergeShortcutBindings(
  stored: Partial<Record<string, unknown>> | null | undefined
): ShortcutBindingMap {
  const merged: ShortcutBindingMap = { ...DEFAULT_SHORTCUT_BINDINGS };
  if (!stored || typeof stored !== 'object') return merged;

  for (const def of SHORTCUT_DEFINITIONS) {
    const raw = stored[def.id];
    if (raw === '') {
      merged[def.id] = '';
    } else if (typeof raw === 'string') {
      const normalized = normalizeComboString(raw);
      if (normalized) {
        merged[def.id] = normalized;
      }
    }
  }
  return merged;
}

export function loadStoredShortcutBindings(): ShortcutBindingMap {
  if (typeof window === 'undefined') return { ...DEFAULT_SHORTCUT_BINDINGS };
  try {
    const raw = safeStorageGet(SHORTCUT_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SHORTCUT_BINDINGS };
    const parsed = JSON.parse(raw) as Partial<Record<string, unknown>>;
    return mergeShortcutBindings(parsed);
  } catch {
    return { ...DEFAULT_SHORTCUT_BINDINGS };
  }
}

export function saveStoredShortcutBindings(bindings: ShortcutBindingMap): void {
  if (typeof window === 'undefined') return;
  safeStorageSet(SHORTCUT_STORAGE_KEY, JSON.stringify(bindings));
}
