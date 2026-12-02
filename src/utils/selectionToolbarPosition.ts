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
  bottomOffsetPx?: number;
}

export const MOBILE_SELECTION_DOCK_BREAKPOINT = 640;
export const DESKTOP_SELECTION_TOOLBAR_ESTIMATED_HEIGHT = 82;
export const DESKTOP_SELECTION_TOOLBAR_ESTIMATED_WIDTH = 440;
export const DESKTOP_SELECTION_TOOLBAR_GAP = 12;

/**
 * Computes the fixed bottom offset (in CSS pixels) required to anchor a mobile bar
 * directly on top of the active virtual keyboard across mobile browsers (Chrome Android,
 * Yandex, iOS Safari) and standalone PWAs.
 *
 * - In browsers where the virtual keyboard resizes the layout viewport (`innerHeight`
 *   shrinks along with `visualViewport.height`), `innerHeight - (vvHeight + vvOffsetTop)`
 *   evaluates to `0`, so `position: fixed; bottom: 0px` sits directly above the keyboard.
 * - In browsers/PWAs where the virtual keyboard overlays the layout viewport (`innerHeight`
 *   stays full-screen while `visualViewport.height` shrinks), this returns the exact
 *   occluded bottom height so `position: fixed; bottom: <offset>px` rides right on top
 *   of the keyboard.
 */
export function computeVisualViewportBottomOffset(params: {
  layoutViewportHeight: number;
  visualViewportHeight?: number;
  visualViewportOffsetTop?: number;
}): number {
  const {
    layoutViewportHeight,
    visualViewportHeight = layoutViewportHeight,
    visualViewportOffsetTop = 0,
  } = params;

  if (
    !Number.isFinite(layoutViewportHeight) ||
    layoutViewportHeight <= 0 ||
    !Number.isFinite(visualViewportHeight) ||
    visualViewportHeight <= 0
  ) {
    return 0;
  }

  const visibleBottom = visualViewportHeight + Math.max(0, visualViewportOffsetTop);
  const occludedBottom = layoutViewportHeight - visibleBottom;
  return Math.max(0, Math.round(occludedBottom));
}

/**
 * Determines whether the mobile keyboard-pinned formatting dock should be displayed.
 * On mobile (< 640px), it shows both when text is selected AND when the user is actively
 * typing (editor focused / cursor active), unless manually dismissed with the close button.
 */
export function shouldShowMobileSelectionDock(params: {
  viewportWidth: number;
  hasTextSelection: boolean;
  isEditorFocused: boolean;
  isDismissed: boolean;
}): boolean {
  const { viewportWidth, hasTextSelection, isEditorFocused, isDismissed } = params;
  if (viewportWidth >= MOBILE_SELECTION_DOCK_BREAKPOINT) {
    return false;
  }
  if (isDismissed) {
    return false;
  }
  return Boolean(hasTextSelection || isEditorFocused);
}

/**
 * Computes collision-free positioning for VZ Docs' selection formatting toolbar:
 * - On mobile viewports (< 640px), returns a docked mode (`mobile-dock`) pinned directly
 *   above the virtual keyboard (`bottomOffsetPx`) whenever text is selected OR the typing
 *   cursor is active, so the user never has to scroll to the bottom of the page.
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
  bottomOffsetPx?: number;
}): SelectionToolbarPosition | null {
  const {
    selectionRect,
    containerRect,
    viewportWidth,
    toolbarHeight = DESKTOP_SELECTION_TOOLBAR_ESTIMATED_HEIGHT,
    toolbarWidth = DESKTOP_SELECTION_TOOLBAR_ESTIMATED_WIDTH,
    gap = DESKTOP_SELECTION_TOOLBAR_GAP,
    bottomOffsetPx = 0,
  } = params;

  if (viewportWidth < MOBILE_SELECTION_DOCK_BREAKPOINT) {
    return {
      mode: 'mobile-dock',
      placement: 'docked',
      top: 0,
      left: 0,
      bottomOffsetPx: Math.max(0, Math.round(bottomOffsetPx)),
    };
  }

  if (selectionRect.width <= 0 && selectionRect.height <= 0) {
    return null;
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
