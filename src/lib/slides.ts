import type {
  ExcalidrawElement,
  ExcalidrawFrameLikeElement,
} from "@excalidraw/excalidraw/element/types";
import type { SlideItem } from "../types/studio";

export function isFrameElement(el: ExcalidrawElement): el is ExcalidrawFrameLikeElement {
  return !el.isDeleted && (el.type === "frame" || el.type === "magicframe");
}

/**
 * Orders frame elements into presentation slides using the user's persisted `slideOrder`,
 * falling back to spatial top-to-bottom, left-to-right order for newly added frames.
 */
export function orderSlides(
  elements: readonly ExcalidrawElement[],
  slideOrder: readonly string[],
  hiddenSlideIds: readonly string[]
): SlideItem[] {
  const frames = elements.filter(isFrameElement);
  const hiddenSet = new Set(hiddenSlideIds);
  const orderIndex = new Map<string, number>();
  slideOrder.forEach((id, idx) => orderIndex.set(id, idx));

  const sorted = [...frames].sort((a, b) => {
    const idxA = orderIndex.get(a.id);
    const idxB = orderIndex.get(b.id);
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    const rowDiff = Math.round(a.y / 120) - Math.round(b.y / 120);
    if (rowDiff !== 0) return rowDiff;
    return a.x - b.x;
  });

  return sorted.map((frame, index) => ({
    frame,
    title: frame.name?.trim() || `Slide ${index + 1}`,
    hidden: hiddenSet.has(frame.id),
    index,
  }));
}
