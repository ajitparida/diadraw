# DiaDraw Studio

**DiaDraw Studio** is a collaborative, local-first hand-drawn whiteboard studio built on [`@excalidraw/excalidraw`](https://github.com/excalidraw/excalidraw), React 19, Vite, Express, WebSockets, Cloud Firestore, and the Google Gemini Interactions API.

It pairs zero-latency offline drawing in IndexedDB with team workspaces, end-to-end encrypted (AES-GCM 256-bit) live rooms and share links, frame-based presentation decks with PDF export, reusable shape libraries, anchored canvas comments, version snapshots, and AI diagram/UI synthesis.

---

## Key Capabilities

- **Hand-Drawn Whiteboard Canvas (`@excalidraw/excalidraw@0.18.1`)**: Sketching, arrows, text, frames, embedded images, hand-drawn & code fonts (Excalifont, Virgil, Cascadia), light/dark/system themes, and `.excalidraw` / PNG / SVG / PDF exports.
- **Local-First Persistence + Cloud Sync**:
  - Instant browser persistence in **IndexedDB** (`diadraw-studio-db`, 300 ms debounce + visibility/unload flush), including a guest scratchpad with one-click migration upon sign-in.
  - Debounced **Cloud Firestore** sync (1.5 s debounce with `hashElementsVersion` digest deduplication) using 700 KB chunked element storage, incremental image file deduplication, automatic 10-minute checkpoint versions, and offline dirty-queue recovery on reconnect.
- **Team Workspaces & RBAC**:
  - Personal workspaces plus multi-member teams (`owner`, `editor`, `viewer`) enforced by [`firestore.rules`](./firestore.rules), folders, starred scenes, full-text scene search, and role-scoped team invite links (`?invite=`).
- **End-to-End Encrypted Collaboration & Sharing**:
  - **Live Rooms (`?room=...#key=...`)**: Real-time WebSocket relay (`/ws/room`) transmitting AES-GCM 256-bit encrypted element deltas, binary files, cursors, laser pointers, selections, and follow-peer viewports. The decryption key stays strictly in the URL `#key=` hash fragment.
  - **Read-Only Encrypted Shares (`?share=...#key=...`)**: Snapshot ciphertexts stored in Firestore with revocation support (`revoked: true`).
- **Presentations & PDF Slide Decks**: Turn canvas Frames into ordered slides, toggle slide visibility, present full-screen with laser pointer and keyboard navigation, or export multi-page PDF decks via `jspdf`.
- **Shape Libraries & Built-In Kits**: Personal Excalidraw `.excalidrawlib` import/export, remote `#addLibrary=` HTTPS import, shared Team Libraries in Firestore, and built-in kits (*System Architecture*, *UI Wireframe Kit*, *Sticky Notes & Planning*).
- **Anchored Comments & Version History**: Pin threaded discussions directly onto canvas elements or coordinates with live viewport tracking, plus named checkpoints and 10-minute autosaves.
- **AI & Mermaid Studio**:
  - **Text-to-Diagram**: Natural language to Mermaid via server-side Gemini (`gemini-4-hydrogen`) with closed-loop server structural validation and client `mermaid.parse` error-guided repair.
  - **Mermaid Import**: 100% offline/client-side Mermaid editor converting flowcharts, sequence, and class diagrams to editable Excalidraw shapes (and ER/state/other types to crisp SVG images).
  - **Wireframe-to-Code**: Multimodal canvas PNG snapshot to React + Tailwind JSX with an isolated zero-script `<iframe sandbox="">` preview.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, `lucide-react` |
| **Canvas Engine** | `@excalidraw/excalidraw` `0.18.1`, `@excalidraw/mermaid-to-excalidraw`, `mermaid` |
| **Local Storage** | IndexedDB via `idb`, Web Crypto API (AES-GCM 256-bit) |
| **Backend & Realtime** | Node.js, Express 4, `ws` (`/ws/room`), `tsx` |
| **Auth & Database** | Firebase Auth (Google Sign-In), Cloud Firestore, `firebase-admin` |
| **AI & Export** | `@google/genai` (Interactions API), `jspdf` |
| **Testing & Linting** | Vitest (`vitest run`), TypeScript (`tsc --noEmit`), ESLint + `@firebase/eslint-plugin-security-rules` |

---

## Quick Start

### Prerequisites
- **Node.js** 20+ and **npm**
- A **Firebase project** with Authentication (Google provider enabled) and Cloud Firestore configured in [`firebase-applet-config.json`](./firebase-applet-config.json)
- A **Gemini API key** (`GEMINI_API_KEY`) for AI endpoints (optional if only using whiteboard, collaboration, and offline Mermaid features)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` (for local development) or configure secrets in your hosting environment:
```bash
cp .env.example .env
```

Variables in [`.env.example`](./.env.example):
- `GEMINI_API_KEY`: Server-side API key for `@google/genai` (never exposed to the client).
- `GEMINI_MODEL`: Defaults to `gemini-4-hydrogen`.
- `APP_URL`: Hosted application URL.
- `PORT`: Server port (defaults to `3000`).

### 3. Start Development Server
```bash
npm run dev
```
Starts Express + Vite middleware + WebSocket relay on `http://localhost:3000`.

### 4. Verify & Build for Production
```bash
npm run lint                  # TypeScript type-check (tsc --noEmit)
npm test                      # Vitest unit tests (chunking, crypto, slides, pruning)
npx eslint firestore.rules    # Security rules validation
npm run build                 # Production Vite build into dist/
npm start                     # Serve dist/ + API + /ws/room on port 3000
```

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts `tsx server.ts` in development mode with Vite middleware and `/ws/room` WebSockets on port `3000`. |
| `npm run build` | Builds the optimized React SPA into `dist/` with manual vendor chunks (`firebase`, `excalidraw`, lazy modals). |
| `npm start` | Runs `NODE_ENV=production tsx server.ts`, serving static `dist/`, AI APIs, and `/ws/room`. |
| `npm run lint` | Runs `tsc --noEmit` across the entire TypeScript codebase. |
| `npm test` | Runs Vitest unit tests in `src/lib/__tests__/core.test.ts`. |
| `npx eslint firestore.rules` | Validates [`firestore.rules`](./firestore.rules) with `@firebase/eslint-plugin-security-rules`. |
| `npm run preview` | Starts `vite preview` (static SPA preview without `/api/ai/*` or `/ws/room`). |
| `npm run clean` | Removes `dist/` and `server.js`. |

---

## URL Deep Links

DiaDraw Studio supports stateless URL-driven entry flows:
- **Encrypted Live Room**: `/?room=<roomId>#key=<base64url-256bit-key>`
- **Encrypted Read-Only Share**: `/?share=<shareId>#key=<base64url-256bit-key>`
- **Team Invite**: `/?invite=<inviteId>` (applied after Google Sign-In)
- **External Library Import**: `/#addLibrary=<https-encoded-excalidrawlib-url>` (strictly requires `https://`)

---

## Repository Structure

```text
.
├── server.ts                         # Express HTTP server, AI routes (/api/ai/*), and /ws/room WebSocket relay
├── firestore.rules                   # Default-deny Firestore RBAC & field-validation security rules
├── firebase-blueprint.json           # Canonical Firestore entity & subcollection schema
├── firebase-applet-config.json       # Firebase Web SDK project & database configuration
├── security_spec.md                  # Security invariants, adversarial test matrix, and runtime controls
├── vite.config.ts                    # Vite 8 build config, asset copy plugin, and vendor chunk splitting
├── docs/
│   ├── ARCHITECTURE.md               # System architecture, Excalidraw integration, persistence & E2EE protocols
│   ├── AGENT_ARCHITECTURE.md         # AI/agentic synthesis pipelines, error-repair loops, sandboxing & guardrails
│   └── DEPLOYMENT.md                 # Production build, Cloud Run / Node ops runbook & scaling considerations
└── src/
    ├── App.tsx                       # Studio shell, auth/workspace controller, persistence & room orchestration
    ├── main.tsx                      # React 19 root mount wrapped in ErrorBoundary
    ├── index.css                     # Tailwind CSS v4 theme tokens & dark-mode overrides
    ├── types/studio.ts               # Shared TypeScript domain interfaces
    ├── data/builtInLibraries.ts      # Built-in shape kits (System Architecture, UI Wireframes, Sticky Notes)
    ├── lib/
    │   ├── excalidrawAdapter.ts      # Central @excalidraw/excalidraw facade, SVG thumbnails & PDF deck exporter
    │   ├── localDb.ts                # IndexedDB (idb) persistence for scenes, theme & personal shape libraries
    │   ├── cloudWorkspace.ts         # Firestore CRUD, batched chunked saves, RBAC helpers & encrypted shares
    │   ├── chunking.ts               # 700 KB element chunking, LWW version merge & 24h tombstone pruning
    │   ├── crypto.ts                 # Browser Web Crypto AES-GCM 256-bit keygen/encrypt/decrypt helpers
    │   ├── roomClient.ts             # Encrypted WebSocket collaboration client & throttled cursor/idle presence
    │   ├── slides.ts                 # Frame-to-slide ordering & hidden-slide resolution
    │   ├── firebase.ts               # Firebase app, Auth, Firestore initialization & structured error wrapper
    │   └── __tests__/core.test.ts    # Core unit tests (chunking, merge, AES-GCM, slides, GC)
    └── components/
        ├── TopStudioBar.tsx          # Header bar, scene title, save status, room status & panel toggles
        ├── WorkspaceSidebar.tsx      # Team switcher, folders, filters (all/recent/starred), search & scene list
        ├── LibrariesDrawer.tsx       # Built-in kits, personal .excalidrawlib & shared team libraries
        ├── SlidesAndPresentation.tsx # Slide sorter drawer, full-screen presenter overlay, laser & PDF export
        ├── CommentsPanel.tsx         # Viewport-projected canvas comment pins & threaded reply drawer
        ├── HistoryDrawer.tsx         # Named checkpoints & 10-minute autosave timeline with restore
        ├── AiStudioModal.tsx         # Text-to-Diagram, offline Mermaid Import & Wireframe-to-Code studio
        ├── ShareAndTeamModal.tsx     # E2EE live room launcher, share snapshots, team creation & role invites
        ├── ExportModal.tsx           # PNG, SVG, .excalidraw JSON, and PDF slide deck export dialog
        ├── AboutModal.tsx            # Encryption, AI processing notice & open-source attributions
        └── ErrorBoundary.tsx         # Graceful recovery UI for uncaught rendering/Firestore errors
```

---

## Documentation Index

- **[System Architecture](./docs/ARCHITECTURE.md)** — Frontend Excalidraw integration, ref-based loop prevention, IndexedDB + Firestore chunked persistence, E2EE live-room WebSocket protocol, and schema topology.
- **[AI & Agent Architecture](./docs/AGENT_ARCHITECTURE.md)** — Gemini `gemini-4-hydrogen` Interactions API pipelines, closed-loop Mermaid validation & self-correction, multimodal Wireframe-to-Code sandboxing, rate limits, and contributor invariants.
- **[Deployment & Production Runbook](./docs/DEPLOYMENT.md)** — Production build verification, Firebase & Firestore rules deployment, environment setup, scaling topology notes for stateful rooms, and launch checklist.
- **[Security Specification](./security_spec.md)** — Firestore RBAC invariants, adversarial payload defenses, and runtime/AI/WebSocket security controls.
