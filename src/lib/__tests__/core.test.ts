import { describe, it, expect } from "vitest";
import {
  chunkElements,
  unchunkElements,
  mergeElementsByVersion,
  filterDeletedOlderThan,
  collectReferencedFileIds,
} from "../chunking";
import {
  generateEncryptionKeyString,
  importEncryptionKey,
  encryptPayload,
  decryptPayload,
} from "../crypto";
import { orderSlides } from "../slides";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";

describe("chunking & per-element merge", () => {
  it("splits elements into bounded chunks and reassembles cleanly", () => {
    const items = Array.from({ length: 50 }, (_, i) => ({
      id: `el_${i}`,
      text: "x".repeat(500),
    }));
    const chunks = chunkElements(items, 5000);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(5200);
    }
    const restored = unchunkElements<typeof items[0]>(chunks);
    expect(restored).toEqual(items);
  });

  it("reconciles concurrent edits per element by version then lower versionNonce", () => {
    const local = [
      { id: "a", version: 2, versionNonce: 500, label: "local-newer" },
      { id: "b", version: 1, versionNonce: 900, label: "local-tie-higher-nonce" },
      { id: "c", version: 1, versionNonce: 100, label: "local-tie-lower-nonce" },
    ];
    const remote = [
      { id: "a", version: 1, versionNonce: 10, label: "remote-older" },
      { id: "b", version: 1, versionNonce: 200, label: "remote-wins-tie" },
      { id: "c", version: 1, versionNonce: 300, label: "remote-loses-tie" },
      { id: "d", version: 3, versionNonce: 400, label: "remote-new" },
    ];
    const merged = mergeElementsByVersion(local, remote);
    expect(merged.map((m) => m.label)).toEqual([
      "local-newer",
      "remote-wins-tie",
      "local-tie-lower-nonce",
      "remote-new",
    ]);
  });
});

describe("AES-GCM end-to-end encryption", () => {
  it("encrypts and decrypts payloads round-trip", async () => {
    const keyStr = await generateEncryptionKeyString();
    const key = await importEncryptionKey(keyStr);
    const original = { id: "el_1", text: "Secret diagram", points: [[0, 0], [10, 20]] };
    const { iv, ciphertext } = await encryptPayload(original, key);
    expect(ciphertext).not.toContain("Secret");
    const decrypted = await decryptPayload<typeof original>(iv, ciphertext, key);
    expect(decrypted).toEqual(original);
  });
});

describe("presentation slide ordering", () => {
  it("respects custom slideOrder and hiddenSlideIds while appending new frames", () => {
    const frames = [
      { id: "f1", type: "frame", x: 0, y: 0, width: 800, height: 450, name: "Intro", isDeleted: false },
      { id: "f2", type: "frame", x: 900, y: 0, width: 800, height: 450, name: "Arch", isDeleted: false },
      { id: "f3", type: "frame", x: 1800, y: 0, width: 800, height: 450, name: "Summary", isDeleted: false },
    ] as unknown as ExcalidrawElement[];

    const ordered = orderSlides(frames, ["f2", "f1"], ["f1"]);
    expect(ordered.map((s) => s.frame.id)).toEqual(["f2", "f1", "f3"]);
    expect(ordered[1].hidden).toBe(true);
    expect(ordered[0].hidden).toBe(false);
  });
});

describe("sync pruning & file garbage collection", () => {
  it("drops soft-deleted elements older than the retention cutoff while preserving recent deletes", () => {
    const now = 1_700_000_000_000;
    const cutoff = now - 24 * 60 * 60 * 1000;
    const elements = [
      { id: "active", isDeleted: false, updated: cutoff - 5000 },
      { id: "recent-del", isDeleted: true, updated: cutoff + 1000 },
      { id: "stale-del", isDeleted: true, updated: cutoff - 1000 },
    ];
    const pruned = filterDeletedOlderThan(elements, cutoff);
    expect(pruned.map((e) => e.id)).toEqual(["active", "recent-del"]);
  });

  it("collects only fileIds referenced by non-deleted elements", () => {
    const refs = collectReferencedFileIds([
      { isDeleted: false, fileId: "img_1" },
      { isDeleted: true, fileId: "img_deleted" },
      { isDeleted: false, fileId: null },
    ]);
    expect(Array.from(refs)).toEqual(["img_1"]);
  });
});
