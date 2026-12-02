export interface SelectionRectBox {
  top: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
}

export interface SelectionToolbarPosition {
  mode: 'mobile-dock' | 'desktop-floating';
  placement: 'above' | 'below' | 'docked';
  top: number;
  left: number;
}

export const MOBILE_SELECTION_DOCK_BREAKPOINT = 640;
export const DESKTOP_SELECTION_TOOLBAR_ESTIMATED_HEIGHT = 82;
export const DESKTOP_SELECTION_TOOLBAR_ESTIMATED_WIDTH = 440;
export const DESKTOP_SELECTION_TOOLBAR_GAP = 12;

/**
 * Computes collision-free positioning for VZ Docs' selection formatting toolbar:
 * - On mobile viewports (< 640px), returns a docked mode (`mobile-dock`) so the toolbar
 *   anchors cleanly above the bottom status bar and never covers selected text, native
 *   OS Cut/Copy/Select-all popups, or mobile selection handles.
 * - On desktop viewports (>= 640px), returns a floating mode (`desktop-floating`) placed
 *   ABOVE the selection when there is sufficient clearance, or automatically FLIPPED BELOW
 *   the selection line when near the top of the paper container so it never overlaps the
 *   selected text line.
 */
export function computeSelectionToolbarPosition(params: {
  selectionRect: SelectionRectBox;
  containerRect: SelectionRectBox;
  viewportWidth: number;
  toolbarHeight?: number;
  toolbarWidth?: number;
  gap?: number;
}): SelectionToolbarPosition | null {
  const {
    selectionRect,
    containerRect,
    viewportWidth,
    toolbarHeight = DESKTOP_SELECTION_TOOLBAR_ESTIMATED_HEIGHT,
    toolbarWidth = DESKTOP_SELECTION_TOOLBAR_ESTIMATED_WIDTH,
    gap = DESKTOP_SELECTION_TOOLBAR_GAP,
  } = params;

  if (selectionRect.width <= 0 && selectionRect.height <= 0) {
    return null;
  }

  if (viewportWidth < MOBILE_SELECTION_DOCK_BREAKPOINT) {
    return {
      mode: 'mobile-dock',
      placement: 'docked',
      top: 0,
      left: 0,
    };
  }

  const relTop = selectionRect.top - containerRect.top;
  const relBottom = selectionRect.bottom - containerRect.top;
  const relLeft = selectionRect.left - containerRect.left;

  const candidateAboveTop = relTop - toolbarHeight - gap;
  const hasRoomAbove = candidateAboveTop >= 4;

  const placement: 'above' | 'below' = hasRoomAbove ? 'above' : 'below';
  const top = hasRoomAbove ? candidateAboveTop : Math.max(relBottom + gap, 4);

  const maxLeft = Math.max(4, containerRect.width - toolbarWidth - 8);
  const left = Math.max(4, Math.min(maxLeft, relLeft));

  return {
    mode: 'desktop-floating',
    placement,
    top: Math.round(top),
    left: Math.round(left),
  };
}
