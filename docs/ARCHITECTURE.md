# System Architecture — DiaDraw Studio

This document describes the runtime architecture, state boundaries, persistence engine, and real-time end-to-end encrypted (E2EE) collaboration protocol of **DiaDraw Studio**.

---

## 1. High-Level Topology

DiaDraw Studio runs as a unified Node.js service (`server.ts`) that serves the React 19 Single-Page Application, proxies authenticated Gemini AI requests (`/api/ai/*`), and relays E2EE live collaboration frames (`/ws/room`). User workspaces, scenes, RBAC memberships, and encrypted share snapshots persist directly between the browser and Cloud Firestore, while offline drafts and preferences persist locally in IndexedDB.

```mermaid
flowchart LR
  subgraph Browser["Browser (React 19 + Excalidraw 0.18.1)"]
    UI["Studio UI & Panels<br/>(Lazy Modals + Drawers)"]
    Canvas["Excalidraw Imperative API<br/>(Ref-Stable Adapter)"]
    IDB["IndexedDB<br/>(diadraw-studio-db)"]
    Crypto["Web Crypto<br/>(AES-GCM 256-bit)"]
    RoomCli["EncryptedRoomClient"]
    UI <--> Canvas
    Canvas -->|300ms debounce| IDB
    Canvas -->|Encrypt/Decrypt| Crypto
    Crypto <--> RoomCli
  end

  subgraph Server["Node.js Server (server.ts :3000)"]
    Express["Express HTTP<br/>(Static dist/ + /api/ai/*)"]
    WS["WebSocket Relay<br/>(/ws/room, Ciphertext Only)"]
    Rate["Sliding-Window Rate Limiter<br/>& Auth Token Verifier"]
    Express --> Rate
  end

  subgraph Cloud["Google Cloud & Firebase"]
    FBAuth["Firebase Auth<br/>(Google Sign-In)"]
    Firestore["Cloud Firestore<br/>(firestore.rules RBAC)"]
    Gemini["Gemini Interactions API<br/>(gemini-4-hydrogen)"]
  end

  Browser <-->|ID Token + Scene Data| FBAuth
  Browser <-->|Chunked Scenes, Files, Comments| Firestore
  Browser -->|Bearer ID Token| Express
  RoomCli <-->|WSS Encrypted Deltas & Cursors| WS
  Rate -->|Verify ID Token| FBAuth
  Express -->|HTTPS + GEMINI_API_KEY| Gemini
```

---

## 2. Frontend Architecture & Loop-Free Excalidraw Integration

Integrating `@excalidraw/excalidraw` inside React 19 requires strict separation between high-frequency canvas pointer/drawing events and React component re-renders. Unstable `onChange` / `excalidrawAPI` callbacks or unconditional `setState` inside `onChange` will trigger `Maximum update depth exceeded` errors.

### Core Stability Guarantees (`src/App.tsx`, `src/lib/excalidrawAdapter.ts`)

1. **Single-Mount Imperative API Handle**:
   - `handleExcalidrawAPI` is memoized (`useCallback(..., [])`) and guards `setExcalidrawAPI((prev) => (prev === api ? prev : api))`.
   - Event handlers read the latest API via `excalidrawAPIRef` and mutable studio state (`activeSceneId`, `sceneTitle`, `slideOrder`, `hiddenSlideIds`, `activeTeamId`, `activeTeamRole`, `isRoomActive`, `followingPeerUid`, `placingPin`, `presenting`) via synced refs so `handleCanvasChange`, `schedulePersist`, `handlePointerUpdate`, and `handleLibraryChange` retain stable identities across renders.
2. **Echo-Suppression Guard (`isRemoteUpdateRef` + `CaptureUpdateAction.NEVER`)**:
   - Remote live-room reconciliations, version restores, and scene loads set `isRemoteUpdateRef.current = true` and call `api.updateScene({ ..., captureUpdate: CaptureUpdateAction.NEVER })`.
   - `handleCanvasChange` exits immediately when `isRemoteUpdateRef.current` is `true`, preventing remote updates from re-broadcasting back to peers or overwriting undo history.
3. **Frame-Gated Snapshot Updates**:
   - `handleCanvasChange` compares `getFrameSignature(elements)` against `lastFrameSignatureRef.current` and calls `setElementsSnapshot(elements)` **only** when a Frame element is added, renamed, or removed—not on every pointer stroke.
4. **Throttled Comment Pin Projection (`requestAnimationFrame`)**:
   - `CommentsOverlay` projects canvas coordinates to viewport coordinates via `sceneCoordsToViewportCoords`. When a cloud scene has active comments and is not presenting, `handleCanvasChange` coalesces pan/zoom repaints to one `viewportTick` increment per animation frame (`viewportRafRef`).
5. **Memoized Canvas Children & Static Options**:
   - `EXCALIDRAW_UI_OPTIONS` is hoisted at module scope and `<StudioCanvasChildren>` is wrapped in `React.memo` so `<Excalidraw>` never receives fresh object/element identities unnecessarily.
6. **Code-Splitting & Bundle Strategy (`vite.config.ts`)**:
   - Heavy secondary modals (`AiStudioModal`, `ShareAndTeamModal`, `ExportModal`, `AboutModal`) are loaded via `React.lazy` under `<Suspense fallback={null}>`.
   - `mermaid` and `jspdf` are dynamically `import()`-ed only when invoking Mermaid conversion or PDF slide export.
   - `vite.config.ts` splits `node_modules/firebase` + `@firebase` into a `firebase` chunk and `@excalidraw/excalidraw` into an `excalidraw` chunk.

---

## 3. Dual-Layer Persistence & Offline Sync

DiaDraw Studio guarantees immediate local durability without requiring authentication while seamlessly syncing team scenes to Cloud Firestore when signed in.

### Layer A: Local-First IndexedDB (`src/lib/localDb.ts`)
- **Database**: `diadraw-studio-db` (version `1`) with two object stores:
  - `scenes`: Stores `LocalSceneRecord` keyed by `id` (`guest-scratchpad` for local/guest work, or Firestore `sceneId` for cached cloud scenes). Includes `teamId`, `folderId`, `chunkCount`, `dirty` flag, and `migratedToCloudId`.
  - `preferences`: Stores `theme` (`"system" | "light" | "dark"`) and `personalLibrary` (persisted with a debounced `onLibraryChange` handler).
- **Debounce & Lifecycle Flush**: Canvas edits trigger a **300 ms** IndexedDB write. `visibilitychange` (`hidden`), `pagehide`, and `beforeunload` immediately flush both pending local and pending cloud save callbacks so tabs closed mid-edit do not lose work.

### Layer B: Chunked Cloud Firestore (`src/lib/cloudWorkspace.ts`, `src/lib/chunking.ts`)
- **Digest Deduplication (`1500 ms` debounce)**:
  - Before scheduling a cloud write, `buildCloudDigest()` hashes `title`, `viewBackgroundColor`, `gridModeEnabled`, `slideOrder`, `hiddenSlideIds`, element count, and `hashElementsVersion(elements)`. Identical digests (e.g., viewport pan/zoom only) skip Firestore writes completely.
- **Tombstone & Invisible Element Filtering (`getSyncableElements`)**:
  - Filters out invisibly small elements (`isInvisiblySmallElement`) and soft-deleted tombstones (`isDeleted: true`) older than **24 hours** (`DELETED_ELEMENT_TIMEOUT_MS`).
- **700 KB Document Chunking (`chunkElements`)**:
  - Splits elements into bounded JSON arrays under `700,000` bytes (well below Firestore's 1 MiB document cap and `firestore.rules`'s 800,000-byte limit) across `/scenes/{sceneId}/chunks/chunk_{index}`.
  - Writes are grouped into Firestore `writeBatch` batches capped at **440 operations per batch**, and shrinking scenes automatically delete stale trailing `chunk_{index}` documents.
- **Incremental Binary File Deduplication**:
  - Only image `BinaryFileData` entries referenced by non-deleted elements (`collectReferencedFileIds`) and not yet recorded in `uploadedFileIdsRef` are uploaded to `/scenes/{sceneId}/files/{fileId}` (<= 790,000 chars dataURL). Orphaned files from deleted image elements are deleted from Firestore in the same save cycle.
- **Throttled Thumbnails & 10-Minute Autosave Checkpoints**:
  - SVG thumbnails (`generateThumbnailSvg`, capped at 48 KB) regenerate at most once every **6 seconds**.
  - Cloud saves older than **10 minutes** (`600_000 ms`) since `lastAutosaveVersionRef` automatically record an autosave snapshot in `/scenes/{sceneId}/versions`.
- **Offline Queue Recovery**:
  - If `navigator.onLine` is `false` or `saveCloudScene` fails, the scene is saved in IndexedDB with `dirty: true` alongside its `teamId`, `folderId`, and `chunkCount`. Upon the browser `online` event, `listDirtyLocalScenes()` replays pending cloud commits and clears `dirty: false`.

---

## 4. End-to-End Encrypted Collaboration & Sharing

Both **Live Collaboration Rooms** and **Read-Only Share Links** follow a zero-knowledge model for scene content:

- **Browser Key Generation (`src/lib/crypto.ts`)**:
  - `generateEncryptionKeyString()` draws 32 random bytes (`crypto.getRandomValues`) and Base64URL-encodes the 256-bit AES-GCM key into the URL fragment (`#key=...`).
  - Per HTTP specification, URL `#hash` fragments are never transmitted in HTTP requests or WebSocket upgrade URLs.
  - Every encrypted packet uses a fresh 12-byte random IV (`crypto.getRandomValues(new Uint8Array(12))`).

### Live Room WebSocket Protocol (`src/lib/roomClient.ts` <-> `server.ts`)

1. **Connection & Capacity Limits**:
   - Socket endpoint: `/ws/room` (`maxPayload: 2 MiB`).
   - Server enforces `MAX_ACTIVE_ROOMS = 500`, `MAX_PEERS_PER_ROOM = 40`, `MAX_ROOM_ELEMENTS = 5000`, `MAX_ROOM_FILES = 100`, and `MAX_ENCRYPTED_FILE_BYTES = 1_200_000`.
   - Rejected joins emit `{ type: "room:error", error }` before closing (`4008`). `EncryptedRoomClient` sets `closedManually = true` on `room:error` to prevent reconnect loops, and clears canvas `collaborators` cleanly on error or exit.
2. **Server-Side Peer Isolation**:
   - Peers are keyed in `room.peers` by a server-assigned `connectionId = randomUUID()` (never by client-supplied `uid`). If a client joins with a colliding `uid`, the server suffixes `effectiveUid` instead of evicting the existing connection.
3. **Wire Frame Types**:
   - `join` -> Server responds with `room:init` (`elements`, `files`, `peers`) and broadcasts `presence:peers`.
   - `elements:delta` -> Server validates finite numeric `version` and `versionNonce`, resolves conflicts deterministically (**higher `version` wins; on tie, lower `versionNonce` wins**), stores the winning ciphertext entry, and broadcasts accepted entries to other room peers.
   - `files:delta` -> Server stores up to `MAX_ROOM_FILES` new encrypted `BinaryFileData` packets and broadcasts to peers.
   - `presence:cursor` -> Throttled client-side to **>= 65 ms** intervals and suppressed when tab is hidden or `UserIdleState.AWAY`; carries encrypted pointer coordinates, tool (`pointer` | `laser`), selection IDs, idle state (`ACTIVE` | `IDLE` | `AWAY` at 60 s inactivity), and viewport (`scrollX`, `scrollY`, `zoom`) for peer following.
   - `room:error` -> Server rejection signal.
4. **Reconnect Re-Seeding & Room GC**:
   - When the last peer disconnects, the server schedules room deletion after **60 seconds**. If a peer reconnects to an empty room (e.g., after restart or expiry), `EncryptedRoomClient` automatically re-seeds the room from local canvas state via `getReconnectState`.

### Read-Only Encrypted Shares
- `createEncryptedShare()` encrypts `{ title, elements, files }` using a fresh 256-bit key, writes ciphertext + IV to `/shares/{shareId}`, and returns `?share={shareId}#key={keyString}`.
- Anyone with the full link can read (`allow get: if isValidId(shareId) && existing().revoked == false`), while creators or team owners can list/revoke (`revoked: true`) or delete shares.

---

## 5. Firestore Data Model Summary

Full schema contracts live in [`firebase-blueprint.json`](../firebase-blueprint.json) and enforcement rules in [`firestore.rules`](../firestore.rules):

- `/users/{userId}` — User profile + `/stars/{sceneId}` + `/memberships/{teamId}`
- `/teams/{teamId}` — Workspace metadata + `/members/{memberId}` (`owner`, `editor`, `viewer`)
- `/teamInvites/{inviteId}` — Owner-issued invite tokens (`editor` | `viewer`)
- `/folders/{folderId}` — Team-scoped colored folders (deleting a folder batch-clears `folderId: null` on referencing scenes)
- `/scenes/{sceneId}` — Scene metadata, search text, SVG thumbnail, slide ordering + subcollections:
  - `/chunks/{chunkId}` (`chunk_0`..`chunk_N`)
  - `/files/{fileId}` (referenced embedded images)
  - `/versions/{versionId}` (manual checkpoints & 10-min autosaves, max 800 KB)
  - `/comments/{commentId}` + `/replies/{replyId}` (coordinate/element-pinned threads)
- `/shares/{shareId}` — AES-GCM encrypted public snapshots
- `/libraries/{libraryId}` — Shared team `.excalidrawlib` shape collections (max 800 KB)
