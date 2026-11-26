import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ShortcutActionId } from '../types/desk';
import {
  applyBindingUpdate,
  canTriggerInEditableTarget,
  DEFAULT_SHORTCUT_BINDINGS,
  detectIsMac,
  isEditableEventTarget,
  keyboardEventToCombo,
  loadStoredShortcutBindings,
  normalizeComboString,
  saveStoredShortcutBindings,
  SHORTCUT_DEFINITIONS,
  type ShortcutBindingMap,
} from '../utils/shortcuts';

export type ShortcutHandlerMap = Partial<Record<ShortcutActionId, () => void>>;

interface UseKeyboardShortcutsOptions {
  handlers: ShortcutHandlerMap;
  onEscape?: () => void;
  disabled?: boolean;
  isEditorActive?: boolean;
}

export function useKeyboardShortcuts({
  handlers,
  onEscape,
  disabled = false,
  isEditorActive = false,
}: UseKeyboardShortcutsOptions) {
  const [bindings, setBindings] = useState<ShortcutBindingMap>(() => loadStoredShortcutBindings());
  const isMac = useMemo(() => detectIsMac(), []);

  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;

  const updateBinding = useCallback(
    (actionId: ShortcutActionId, nextCombo: string, resolution: 'swap' | 'override' = 'swap') => {
      setBindings((prev) => {
        const next = applyBindingUpdate(prev, actionId, nextCombo, resolution);
        saveStoredShortcutBindings(next);
        return next;
      });
    },
    []
  );

  const resetBinding = useCallback((actionId: ShortcutActionId) => {
    setBindings((prev) => {
      const defaultCombo = DEFAULT_SHORTCUT_BINDINGS[actionId];
      const next = applyBindingUpdate(prev, actionId, defaultCombo, 'swap');
      saveStoredShortcutBindings(next);
      return next;
    });
  }, []);

  const resetAllBindings = useCallback(() => {
    const fresh = { ...DEFAULT_SHORTCUT_BINDINGS };
    setBindings(fresh);
    saveStoredShortcutBindings(fresh);
  }, []);

  const isCustomized = useCallback(
    (actionId: ShortcutActionId) => bindings[actionId] !== DEFAULT_SHORTCUT_BINDINGS[actionId],
    [bindings]
  );

  const hasAnyCustomization = useMemo(
    () => SHORTCUT_DEFINITIONS.some((def) => bindings[def.id] !== def.defaultCombo),
    [bindings]
  );

  useEffect(() => {
    if (disabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;

      if (event.key === 'Escape' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        onEscapeRef.current?.();
        return;
      }

      const combo = keyboardEventToCombo(event, isMac);
      if (!combo) return;

      const editable = isEditableEventTarget(event.target);
      const currentBindings = bindingsRef.current;

      for (const def of SHORTCUT_DEFINITIONS) {
        const bound = normalizeComboString(currentBindings[def.id]);
        if (!bound || bound !== combo) continue;

        if (def.editorOnly && !isEditorActive) {
          continue;
        }

        if (editable && !canTriggerInEditableTarget(bound, def)) {
          return;
        }

        const handler = handlersRef.current[def.id];
        if (handler) {
          event.preventDefault();
          event.stopPropagation();
          handler();
        }
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [disabled, isEditorActive, isMac]);

  return {
    bindings,
    isMac,
    updateBinding,
    resetBinding,
    resetAllBindings,
    isCustomized,
    hasAnyCustomization,
  };
}
