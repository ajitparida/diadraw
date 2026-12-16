export interface VersionedElement {
  id: string;
  version: number;
  versionNonce: number;
  isDeleted?: boolean;
  [key: string]: unknown;
}

/**
 * Splits an element array into JSON string chunks under `maxBytes` (default 700 KB)
 * so every Firestore chunk document stays safely below the 1 MiB document cap.
 */
export function chunkElements<T>(elements: readonly T[], maxBytes = 700_000): string[] {
  if (elements.length === 0) {
    return ["[]"];
  }

  const chunks: string[] = [];
  let currentBatch: T[] = [];
  let currentBytes = 2; // "[]"

  for (const el of elements) {
    const serialized = JSON.stringify(el);
    const elBytes = new TextEncoder().encode(serialized).length + 1;

    if (currentBatch.length > 0 && currentBytes + elBytes > maxBytes) {
      chunks.push(JSON.stringify(currentBatch));
      currentBatch = [el];
      currentBytes = 2 + elBytes;
    } else {
      currentBatch.push(el);
      currentBytes += elBytes;
    }
  }

  if (currentBatch.length > 0) {
    chunks.push(JSON.stringify(currentBatch));
  }

  return chunks;
}

/**
 * Reassembles chunked JSON strings back into an element array.
 */
export function unchunkElements<T>(chunks: readonly string[]): T[] {
  const result: T[] = [];
  for (const chunk of chunks) {
    if (!chunk) continue;
    const parsed = JSON.parse(chunk) as T[];
    if (Array.isArray(parsed)) {
      result.push(...parsed);
    }
  }
  return result;
}

/**
 * Deterministic per-element conflict resolution matching Excalidraw's reconciliation:
 * higher `version` wins; on equal `version`, lower `versionNonce` wins.
 */
export function mergeElementsByVersion<T extends VersionedElement>(
  localElements: readonly T[],
  remoteElements: readonly T[]
): T[] {
  const merged = new Map<string, T>();
  const order: string[] = [];

  for (const el of localElements) {
    merged.set(el.id, el);
    order.push(el.id);
  }

  for (const remote of remoteElements) {
    const local = merged.get(remote.id);
    if (!local) {
      merged.set(remote.id, remote);
      order.push(remote.id);
      continue;
    }

    if (
      remote.version > local.version ||
      (remote.version === local.version && remote.versionNonce < local.versionNonce)
    ) {
      merged.set(remote.id, remote);
    }
  }

  return order.map((id) => merged.get(id)!);
}

export const DELETED_ELEMENT_TIMEOUT_MS = 24 * 60 * 60 * 1000;

/**
 * Drops soft-deleted tombstones older than `cutoffMs` (default 24h) so
 * deleted elements do not accumulate indefinitely in Firestore or live rooms.
 */
export function filterDeletedOlderThan<T extends { isDeleted?: boolean; updated?: number }>(
  elements: readonly T[],
  cutoffMs = Date.now() - DELETED_ELEMENT_TIMEOUT_MS
): T[] {
  return elements.filter((el) => {
    if (!el.isDeleted) return true;
    return typeof el.updated === "number" ? el.updated >= cutoffMs : false;
  });
}

/**
 * Returns the set of binary fileIds currently referenced by non-deleted elements.
 */
export function collectReferencedFileIds<
  T extends { isDeleted?: boolean; fileId?: string | null },
>(elements: readonly T[]): Set<string> {
  const ids = new Set<string>();
  for (const el of elements) {
    if (!el.isDeleted && typeof el.fileId === "string" && el.fileId) {
      ids.add(el.fileId);
    }
  }
  return ids;
}
