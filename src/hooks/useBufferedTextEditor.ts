import { useCallback, useEffect, useRef, useState } from 'react';

interface BufferedEditorOptions {
  docId: string;
  externalValue: string;
  onCommit: (nextValue: string) => void;
  debounceMs?: number;
  forceSyncVersion?: number;
}

/**
 * Debounced-Buffered Text Editor Hook with Ref-based Cursor Tracker.
 *
 * Prevents caret jumping and erratic text drops when parent state updates
 * asynchronously (auto-save, WebSocket sync, version bump) while the user
 * is actively typing in the middle of a long document.
 */
export function useBufferedTextEditor({
  docId,
  externalValue,
  onCommit,
  debounceMs = 180,
  forceSyncVersion = 0,
}: BufferedEditorOptions) {
  const [localValue, setLocalValue] = useState<string>(externalValue);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const isDirtyRef = useRef<boolean>(false);
  const lastCommittedRef = useRef<string>(externalValue);
  const lastDocIdRef = useRef<string>(docId);
  const lastForceSyncRef = useRef<number>(forceSyncVersion);
  const selectionRef = useRef<{ start: number; end: number; scrollTop: number } | null>(null);
  const timerRef = useRef<number | null>(null);
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;

  // Flush pending buffered edits immediately
  const flushNow = useCallback((valueToFlush?: string) => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const val = valueToFlush !== undefined ? valueToFlush : localValue;
    if (val !== lastCommittedRef.current) {
      lastCommittedRef.current = val;
      isDirtyRef.current = false;
      onCommitRef.current(val);
    } else {
      isDirtyRef.current = false;
    }
  }, [localValue]);

  // Reset buffer cleanly when switching to a different document
  useEffect(() => {
    if (lastDocIdRef.current !== docId) {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      lastDocIdRef.current = docId;
      lastCommittedRef.current = externalValue;
      isDirtyRef.current = false;
      selectionRef.current = null;
      setLocalValue(externalValue);
    }
  }, [docId, externalValue]);

  // Force-accept Undo/Redo restores immediately even if a debounce timer was pending
  useEffect(() => {
    if (lastForceSyncRef.current !== forceSyncVersion) {
      lastForceSyncRef.current = forceSyncVersion;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      isDirtyRef.current = false;
      lastCommittedRef.current = externalValue;
      setLocalValue(externalValue);
    }
  }, [forceSyncVersion, externalValue]);

  // Accept remote/external updates ONLY when they differ from our last commit AND user isn't mid-stroke
  useEffect(() => {
    if (lastDocIdRef.current !== docId) return;
    if (externalValue === lastCommittedRef.current) return;

    const el = textareaRef.current;
    const isFocused = typeof document !== 'undefined' && document.activeElement === el;

    if (!isDirtyRef.current) {
      if (el && isFocused) {
        selectionRef.current = {
          start: el.selectionStart,
          end: el.selectionEnd,
          scrollTop: el.scrollTop,
        };
      }
      lastCommittedRef.current = externalValue;
      setLocalValue(externalValue);

      if (el && isFocused && selectionRef.current) {
        const snap = selectionRef.current;
        requestAnimationFrame(() => {
          const target = textareaRef.current;
          if (!target) return;
          const maxLen = target.value.length;
          target.setSelectionRange(Math.min(snap.start, maxLen), Math.min(snap.end, maxLen));
          target.scrollTop = snap.scrollTop;
        });
      }
    }
  }, [docId, externalValue]);

  // Clean up debounce timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleChange = useCallback(
    (nextVal: string, explicitSelection?: { start: number; end: number }) => {
      const el = textareaRef.current;
      if (explicitSelection) {
        selectionRef.current = {
          start: explicitSelection.start,
          end: explicitSelection.end,
          scrollTop: el ? el.scrollTop : 0,
        };
      } else if (el) {
        selectionRef.current = {
          start: el.selectionStart,
          end: el.selectionEnd,
          scrollTop: el.scrollTop,
        };
      }

      setLocalValue(nextVal);
      isDirtyRef.current = true;

      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        lastCommittedRef.current = nextVal;
        isDirtyRef.current = false;
        onCommitRef.current(nextVal);
      }, debounceMs);
    },
    [debounceMs]
  );

  const applyProgrammaticEdit = useCallback(
    (nextVal: string, cursorPos?: number) => {
      const el = textareaRef.current;
      const prevScroll = el ? el.scrollTop : 0;
      setLocalValue(nextVal);
      lastCommittedRef.current = nextVal;
      isDirtyRef.current = false;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      onCommitRef.current(nextVal);

      if (el && typeof cursorPos === 'number') {
        requestAnimationFrame(() => {
          const target = textareaRef.current;
          if (!target) return;
          target.focus();
          const clamped = Math.min(cursorPos, target.value.length);
          target.setSelectionRange(clamped, clamped);
          target.scrollTop = prevScroll;
        });
      }
    },
    []
  );

  return {
    textareaRef,
    value: localValue,
    handleChange,
    applyProgrammaticEdit,
    flushNow,
  };
}
