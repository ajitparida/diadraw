# AI & Agent Architecture — DiaDraw Studio

This document details the architecture of DiaDraw Studio's AI synthesis workflows—specifically the **closed-loop Text-to-Diagram agent**, the **multimodal Wireframe-to-Code pipeline**, their security/sandbox boundaries, and the engineering invariants that keep AI, canvas state, and persistence predictable in production.

---

## 1. AI Execution & Trust Boundary

All generative AI requests flow exclusively through authenticated Express routes in [`server.ts`](../server.ts). Client code never holds `GEMINI_API_KEY` and never calls `@google/genai` directly.

| Control | Implementation (`server.ts`) |
| :--- | :--- |
| **Authentication** | `requireFirebaseAuth` validates `Authorization: Bearer <idToken>` using `firebase-admin/auth` (`getAuth(adminApp).verifyIdToken(token)`). Returns `401` if missing/invalid, `503` if Firebase Admin is uninitialized. |
| **Model & SDK** | `@google/genai` (`ai.interactions.create`) targeting `GEMINI_MODEL \|\| "gemini-3.5-flash-lite"` (automatically falling back to `gemini-3.5-flash-lite` on `429`/`503` if overridden, and setting `thinking_level: "low"` for `gemini-4-*`), with `store: false` and `User-Agent: "aistudio-build"`. |
| **Structured Output** | Strictly uses JSON-schema `response_format` (`mime_type: "application/json"`) so downstream parsers receive predictable typed objects rather than freeform prose. |
| **Rate Limiting** | In-memory per-UID sliding window (`rateBuckets`): **20 requests/hour** on `/api/ai/text-to-diagram` and **10 requests/hour** on `/api/ai/wireframe-to-code` (`429` when exceeded). |
| **Timeouts & Body Caps** | Express JSON body limit `6mb`; `AbortController` + `Promise.race` aborts any Gemini interaction exceeding **55 seconds** (`55_000 ms`). |
| **Offline Boundary** | The **Mermaid Import** tab (`AiStudioModal.tsx`) and built-in shape kits (`src/data/builtInLibraries.ts`) run 100% locally in the browser with no authentication or network calls. |

---

## 2. Text-to-Diagram Closed-Loop Validation & Repair Pipeline

Rather than blindly inserting LLM-generated Mermaid text onto the canvas, DiaDraw Studio operates a **two-tier verification and error-guided repair loop** across the server and the browser DOM Mermaid parser.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant UI as AiStudioModal (Browser)
  participant MermaidJS as mermaid.parse (Browser DOM)
  participant Server as /api/ai/text-to-diagram
  participant Gemini as Gemini Interactions API

  User->>UI: Enter prompt (max 4,000 chars)
  loop Client Repair Round (max 2 rounds)
    UI->>Server: POST { prompt, previousMermaid?, parseError? } + Bearer ID Token
    Server->>Server: verifyIdToken + checkRateLimit(uid, "diagram", 20/hr)
    loop Server Structural Attempt (max 2 attempts)
      Server->>Gemini: ai.interactions.create (JSON schema: mermaid, diagramType, store: false)
      Gemini-->>Server: { mermaid, diagramType }
      Server->>Server: Strip ``` fences + validateMermaidStructure()
      alt Passes structural check
        Server-->>UI: 200 { mermaid, diagramType, attempts }
      else Fails header / min-lines / quotes
        Server->>Server: Feed structuralErr back into next prompt attempt
      end
    end
    UI->>MermaidJS: mermaid.parse(candidate) [securityLevel: "strict"]
    alt Valid Mermaid AST
      MermaidJS-->>UI: Validated syntax ready for preview/edit
    else Browser parser syntax error
      MermaidJS-->>UI: Parse error message
      UI->>UI: Set previousMermaid + parseError for Round 2
    end
  end
  User->>UI: Click "Insert onto Canvas"
  UI->>UI: parseMermaidToCanvas() -> convertToCanvasElements()
```

### Verification Stages

1. **Input Guard (`server.ts`)**:
   - Rejects empty prompts (`< 2` chars) or prompts over `4,000` characters (`400`).
2. **Server-Side Structural Validator (`validateMermaidStructure`)**:
   - Strips accidental markdown code fences (` ```mermaid ` / ` ``` `).
   - Verifies the first line begins with an allowed Mermaid diagram header (`flowchart`, `graph`, `sequenceDiagram`, `classDiagram`, `stateDiagram`, `erDiagram`, `journey`, `gantt`, `pie`, `mindmap`).
   - Requires at least 2 non-comment lines (header + at least one node/edge).
   - Verifies balanced double quotes per line (preventing unclosed quoted labels with slashes or parentheses).
   - If validation fails on attempt 1, the exact error string and `candidateMermaid` are injected into attempt 2's prompt. Exhausting both attempts returns HTTP `422` with the partial Mermaid string for user inspection.
3. **Browser-Side AST Parse (`mermaid@12.4.1`)**:
   - Even structurally valid Mermaid text can fail diagram-specific grammar rules (e.g., invalid edge tokens). `AiStudioModal` lazily loads `mermaid`, configures `securityLevel: "strict"`, and runs `await mermaid.parse(candidate)`.
   - On failure, the client automatically runs a second `/api/ai/text-to-diagram` pass carrying `{ previousMermaid, parseError }`, allowing up to **4 total repair iterations** (2 client rounds × 2 server attempts) before surfacing the editable Mermaid source and parser diagnostic.
4. **Canvas Insertion (`parseMermaidToCanvas`)**:
   - Uses `parseMermaidToCanvas` + `convertToCanvasElements` via `canvasAdapter.ts`:
     - **Editable native shapes & arrows**: `flowchart` / `graph`, `sequenceDiagram`, `classDiagram`.
     - **Embedded SVG image elements**: `erDiagram`, `stateDiagram-v2`, `gantt`, and other Mermaid families.
   - Non-empty canvases automatically offset inserted elements relative to the current viewport (`-scrollX + 120`, `-scrollY + 100`) and smoothly scroll to fit (`api.scrollToContent(..., { fitToViewport: true, animate: true })`).

---

## 3. Multimodal Wireframe-to-Code Pipeline & Sandbox

```mermaid
flowchart LR
  Sel["Selected Canvas Elements<br/>(or Full Scene)"] -->|exportToBlob PNG max 1600px| Enc["Base64 Data URL<br/>(<= 5.5M chars / 4 MB)"]
  Enc -->|POST + Optional Instruction| API["/api/ai/wireframe-to-code<br/>(Auth + 10/hr Limit + 55s Timeout)"]
  API -->|image + text prompt| LLM["Gemini Interactions API<br/>(JSON: title, reactCode, previewHtml, summary)"]
  LLM --> Preview["Isolated Preview<br/><iframe sandbox='' srcDoc /> + CSP"]
  LLM --> Code["Copyable React + Tailwind JSX"]
```

### Key Safeguards
- **Input Bounds**:
  - Snapshots export on a `#ffffff` light background (`maxWidthOrHeight: 1600`) for optimal visual legibility regardless of studio dark mode.
  - Rejects payloads missing `imageBase64`, exceeding `5,500,000` characters (~4 MB), or with follow-up `instruction` over `1,000` characters.
- **Zero-Privilege Preview Isolation (`buildSandboxedSrcDoc` in `src/components/AiStudioModal.tsx`)**:
  - Renders `previewHtml` in `<iframe sandbox="" srcDoc={...} />`—an empty `sandbox=""` attribute revokes scripts, same-origin access, forms, popups, and top-level navigation.
  - Reinforced by `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;" />` and a curated local utility-CSS stylesheet inside `srcDoc`, guaranteeing zero external network fetches and zero script execution even if LLM output contains unexpected markup.

---

## 4. Engineering & Maintainer Architecture Rules

Contributors and automated coding agents working on this repository should preserve the following architectural invariants:

1. **Canvas Boundary (`src/lib/canvasAdapter.ts`)**:
   - Import canvas engine APIs and heavy converters (`SketchCanvas`, `parseMermaidToCanvas`, `jspdf`) through `canvasAdapter.ts` rather than scattering direct imports across components.
2. **React Loop Prevention (`src/App.tsx`)**:
   - Never pass un-memoized inline `onChange` / canvas API / `UIOptions` objects or call React `setState` unconditionally inside `handleCanvasChange`. Read volatile state through synced refs and guard programmatic scene updates with `isRemoteUpdateRef` + `CaptureUpdateAction.NEVER`.
3. **Persistence Integrity (`src/lib/cloudWorkspace.ts`, `src/lib/localDb.ts`)**:
   - Never truncate scene JSON or version snapshots silently—chunk scene elements cleanly via `chunkElements(..., 700_000)` and reject snapshots exceeding Firestore's 800 KB per-document cap after pruning deleted elements.
   - Always update `LocalSceneRecord` (`teamId`, `folderId`, `chunkCount`, `dirty`) when a cloud write fails offline so `online` recovery writes back to the exact scene and deletes stale trailing chunks.
4. **Error Propagation in Forms**:
   - Async mutation handlers passed from `App.tsx` to drawers/modals must rethrow after displaying a toast so form components (`CommentsPanel`, `HistoryDrawer`, `LibrariesDrawer`, `WorkspaceSidebar`, `ShareAndTeamModal`) preserve user input and do not show false success states on network or permission errors.
5. **Security & Verification Gate**:
   - Every change must pass:
     - `npm run lint` (`tsc --noEmit`)
     - `npm test` (`vitest run`)
     - `npx eslint firestore.rules` (when modifying [`firestore.rules`](../firestore.rules))
     - `npm run build` (`vite build`)
