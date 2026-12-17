const LINEAR_POINT_EPSILON = 1e-6;

export interface LinearLikeElement {
  type?: string;
  x?: number;
  y?: number;
  points?: readonly (readonly [number, number])[];
}

function hasLinearPoints(
  element: LinearLikeElement | null | undefined
): element is LinearLikeElement & {
  x: number;
  y: number;
  points: readonly (readonly [number, number])[];
} {
  return Boolean(
    element &&
      (element.type === "arrow" || element.type === "line" || element.type === "freedraw") &&
      typeof element.x === "number" &&
      typeof element.y === "number" &&
      Array.isArray(element.points) &&
      element.points.length > 0
  );
}

/**
 * Returns true if a linear/freedraw element has a non-zero first point offset.
 */
export function isUnnormalizedLinearElement(
  element: LinearLikeElement | null | undefined
): boolean {
  if (!hasLinearPoints(element)) return false;
  const first = element.points[0];
  if (!Array.isArray(first) || first.length < 2) return false;
  const [ox, oy] = first;
  if (!Number.isFinite(ox) || !Number.isFinite(oy)) return false;
  return Math.abs(ox) > LINEAR_POINT_EPSILON || Math.abs(oy) > LINEAR_POINT_EPSILON;
}

/**
 * Normalizes a single linear/freedraw element by shifting its points so points[0] === [0, 0]
 * and compensating x/y coordinates to preserve absolute canvas position.
 */
export function normalizeLinearElement<T extends LinearLikeElement>(element: T): T {
  if (!isUnnormalizedLinearElement(element) || !hasLinearPoints(element)) {
    return element;
  }
  const [offsetX, offsetY] = element.points[0];
  const normalizedPoints = element.points.map((pt, idx) =>
    idx === 0 ? ([0, 0] as const) : ([pt[0] - offsetX, pt[1] - offsetY] as const)
  );
  return {
    ...element,
    x: element.x + offsetX,
    y: element.y + offsetY,
    points: normalizedPoints,
  } as T;
}

/**
 * Normalizes all unnormalized linear/freedraw elements in a collection while preserving
 * referential identity when no elements require adjustment.
 */
export function normalizeLinearElements<T extends LinearLikeElement>(
  elements: readonly T[]
): T[] {
  let changed = false;
  const next = elements.map((el) => {
    const normalized = normalizeLinearElement(el);
    if (normalized !== el) changed = true;
    return normalized;
  });
  return changed ? next : (elements as T[]);
}
