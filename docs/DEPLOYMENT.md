# Deployment & Production Operations Runbook — DiaDraw Studio

This runbook covers building, configuring, securing, and operating **DiaDraw Studio** in production.

---

## 1. Environment & Configuration

### Server Environment Variables (`.env.example`)

| Variable | Required | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | For AI routes | — | Server-side key for `@google/genai` (`/api/ai/text-to-diagram`, `/api/ai/wireframe-to-code`). Never expose with a `VITE_` prefix. |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | Gemini model passed to `ai.interactions.create` (auto-falls back to `gemini-3.5-flash-lite` on `429`/`503`). |
| `PORT` | No | `3000` | HTTP + WebSocket listening port (`0.0.0.0:PORT`). |
| `NODE_ENV` | Production | `development` | Must be `"production"` for `server.ts` to serve compiled `dist/` instead of mounting Vite dev middleware. |
| `APP_URL` | Hosted envs | — | Public HTTPS origin where the service is hosted. |

### Firebase Client & Admin Configuration (`firebase-applet-config.json`)

- **Web SDK (`src/lib/firebase.ts`)**: Reads `firebase-applet-config.json` directly (`projectId`, `apiKey`, `authDomain`, `firestoreDatabaseId`, `appId`, etc.).
- **Admin SDK (`server.ts`)**: Reads `projectId` from `firebase-applet-config.json` and calls `initializeApp({ projectId })` + `getAuth(adminApp).verifyIdToken(token)`. Public-key JWT verification does not require IAM service-account credentials on disk.
- **Firebase Console Requirements**:
  1. Enable **Google** sign-in provider in Firebase Authentication.
  2. Add your production hostname(s) under **Authentication → Settings → Authorized domains** (otherwise `signInWithPopup` will fail with `auth/unauthorized-domain`).
  3. Ensure the Firestore database matching `firestoreDatabaseId` (`ai-studio-a1ac8cab-c4a6-4436-a37e-f5f6b6b373af` in the default config) is provisioned.

---

## 2. Firestore Security Rules & Indexes

1. **Validate Rules Locally Before Deploy**:
   ```bash
   npx eslint firestore.rules
   ```
   Uses [`eslint.config.js`](../eslint.config.js) and `@firebase/eslint-plugin-security-rules`.

2. **Deploy Rules to Firebase**:
   ```bash
   firebase deploy --only firestore:rules
   ```
   *(If deploying to a non-default named database such as `ai-studio-a1ac8cab-c4a6-4436-a37e-f5f6b6b373af`, ensure `firebase.json` maps `firestore.database` to that database ID before running `firebase deploy`.)*

3. **Composite Index Check**:
   - `deleteFolder()` queries `scenes` with `where("teamId", "==", teamId)` and `where("folderId", "==", folderId)`. Firestore may prompt to create a composite index `(teamId ASC, folderId ASC)` on `scenes` the first time a folder with scenes is deleted in a fresh project—create it via the Firestore console link or `firestore.indexes.json`.

---

## 3. Production Build & Startup

Run the full verification and build pipeline before starting or building container images:

```bash
npm ci
npm run lint                  # TypeScript check (tsc --noEmit)
npm test                      # Unit tests (vitest run)
npx eslint firestore.rules    # Firestore rules lint
npm run build                 # Builds dist/ SPA + copies src/assets + splits vendor chunks
npm start                     # Runs: NODE_ENV=production tsx server.ts
```

### Build Output Verification (`vite.config.ts`)
`npm run build` produces:
- `dist/index.html` and hashed assets in `dist/assets/`
- Dedicated vendor chunks (`firebase-*.js`, `canvas-engine-*.js`) and lazy-loaded chunks for `AiStudioModal`, `ShareAndTeamModal`, `ExportModal`, `AboutModal`, `mermaid`, and `jspdf`
- Copied static assets under `dist/src/assets/` (if present) via the `copy-unbundled-src-assets` plugin

---

## 4. Production Hosting & Scaling Architecture

### Reverse Proxy / Cloud Run Requirements
- **WebSocket Upgrades**: The proxy/load balancer must forward `Upgrade: websocket` and `Connection: Upgrade` on `/ws/room` (using `wss://` over HTTPS in production).
- **Request Timeout**: Set HTTP ingress timeouts to **>= 60 seconds** so the 55-second `AbortController` timeout on `/api/ai/text-to-diagram` and `/api/ai/wireframe-to-code` completes cleanly before gateway cancellation.
- **Body Size Limit**: Express allows up to `6mb` JSON bodies for 4 MB PNG wireframes (`5_500_000` chars base64). Ensure ingress proxy limits allow `>= 6 MB`.

### Important Stateful Topology Constraint
In the current implementation (`server.ts`):
- **Live Room State (`rooms` Map)** and **AI Hourly Rate Limits (`rateBuckets` Map)** reside **in memory** inside the single `server.ts` Node process.
- **Recommended Deployment Topology Today**: Run **1 stateful instance** (e.g., Cloud Run `max-instances=1` / single Node VM with PM2 or systemd) so all peers in a `/ws/room` session connect to the same in-memory `rooms` map and rate-limit counters stay consistent.
- **Before Multi-Replica Horizontal Scaling**:
  1. Replace `rooms` broadcast propagation with a Redis/Memorystore Pub/Sub adapter (or sticky sessions + shared room registry).
  2. Move `rateBuckets` counters to Redis/Memorystore so per-UID hourly limits apply globally across replicas.

---

## 5. Quotas, Limits & Operational Guardrails

| Subsystem | Enforced Limit |
| :--- | :--- |
| **Text-to-Diagram AI** | `20` req/hr/UID · `4,000` char prompt · `55s` timeout |
| **Wireframe-to-Code AI** | `10` req/hr/UID · `5.5M` char base64 (~4 MB) · `1,000` char instruction · `55s` timeout |
| **Live WebSocket Rooms** | `500` active rooms · `40` peers/room · `5,000` elements/room · `100` files/room · `1.2 MB` ciphertext/item · `2 MiB` WS frame · `60s` empty-room TTL |
| **Cloud Firestore Scenes** | `700 KB` chunks (`chunkElements`, max `50` chunks) · `440` ops/batch · `800 KB` version snapshots/libraries · `790 KB` image dataURL · `48 KB` SVG thumbnail |

---

## 6. Production Readiness Checklist

- [ ] `npm run lint`, `npm test`, `npx eslint firestore.rules`, and `npm run build` all pass with zero errors.
- [ ] `GEMINI_API_KEY` is configured as a server-side secret (never committed to git or prefixed with `VITE_`).
- [ ] `firebase-applet-config.json` points to the target production Firebase project and database ID.
- [ ] `firestore.rules` is deployed (`firebase deploy --only firestore:rules`).
- [ ] Production domain(s) are added to Firebase Auth **Authorized domains**.
- [ ] Hosting platform supports WebSockets (`/ws/room`), `>= 60s` HTTP timeouts, `>= 6 MB` request payloads, and single-instance routing (unless Redis pub/sub is wired).
- [ ] Wireframe-to-Code preview iframe remains locked at `sandbox=""` with CSP `default-src 'none'; style-src 'unsafe-inline'; img-src data:;`.
