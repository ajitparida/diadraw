import "dotenv/config";
import express, { type Request, type Response, type NextFunction } from "express";
import http from "http";
import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import type { GoogleGenAI } from "@google/genai";
import type { App as FirebaseAdminApp } from "firebase-admin/app";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseCliFlag(name: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === `--${name}` && i + 1 < args.length) {
      return args[i + 1];
    }
    if (arg.startsWith(`--${name}=`)) {
      return arg.slice(name.length + 3);
    }
  }
  return undefined;
}

const cliPort = Number(parseCliFlag("port"));
const PORT =
  Number.isFinite(cliPort) && cliPort > 0 ? cliPort : Number(process.env.PORT || 3000);
const HOST = parseCliFlag("host") || process.env.HOST || "0.0.0.0";
const FALLBACK_GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_MODEL = process.env.GEMINI_MODEL || FALLBACK_GEMINI_MODEL;

// Load Firebase projectId (verifyIdToken requires no IAM role)
let firebaseProjectId = "";
try {
  const cfgPath = path.resolve(__dirname, "firebase-applet-config.json");
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf8")) as { projectId?: string };
    if (parsed.projectId && parsed.projectId !== "remixed-project-id") {
      firebaseProjectId = parsed.projectId;
    }
  }
} catch {
  firebaseProjectId = "";
}

let cachedAdminApp: FirebaseAdminApp | null = null;
async function getAdminAuth() {
  if (!firebaseProjectId) return null;
  const [{ initializeApp, getApps, getApp }, { getAuth }] = await Promise.all([
    import("firebase-admin/app"),
    import("firebase-admin/auth"),
  ]);
  if (!cachedAdminApp) {
    cachedAdminApp = getApps().length ? getApp() : initializeApp({ projectId: firebaseProjectId });
  }
  return getAuth(cachedAdminApp);
}

async function getGeminiClient(): Promise<GoogleGenAI> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  const { GoogleGenAI: GenAI } = await import("@google/genai");
  return new GenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function getUpstreamErrorStatus(err: unknown): number {
  if (typeof err === "object" && err !== null) {
    const e = err as { status?: number; statusCode?: number };
    if (typeof e.status === "number") return e.status;
    if (typeof e.statusCode === "number") return e.statusCode;
  }
  return 500;
}

async function runGeminiJsonInteraction(params: {
  ai: GoogleGenAI;
  input: Parameters<GoogleGenAI["interactions"]["create"]>[0]["input"];
  systemInstruction: string;
  schema: Record<string, unknown>;
  timeoutMs?: number;
}): Promise<string> {
  const models =
    GEMINI_MODEL === FALLBACK_GEMINI_MODEL
      ? [FALLBACK_GEMINI_MODEL]
      : [GEMINI_MODEL, FALLBACK_GEMINI_MODEL];

  let lastErr: unknown;
  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const controller = new AbortController();
    const timeoutMs = params.timeoutMs ?? 55_000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const abortPromise = new Promise<never>((_, reject) => {
        controller.signal.addEventListener(
          "abort",
          () => reject(new Error(`Gemini request timed out after ${Math.round(timeoutMs / 1000)}s.`)),
          { once: true }
        );
      });

      const needsLowThinking = model.startsWith("gemini-4-");
      const interaction = await Promise.race([
        params.ai.interactions.create({
          model,
          input: params.input,
          system_instruction: params.systemInstruction,
          ...(needsLowThinking ? { generation_config: { thinking_level: "low" } } : {}),
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: params.schema,
          },
        }),
        abortPromise,
      ]);

      return interaction.output_text?.trim() || "{}";
    } catch (err) {
      lastErr = err;
      const status = getUpstreamErrorStatus(err);
      const isTransientOrQuota = status === 429 || status === 503 || status === 500;
      if (i < models.length - 1 && isTransientOrQuota) {
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

// Per-user hourly rate limiter (in-memory sliding window)
const rateBuckets = new Map<string, number[]>();
function checkRateLimit(uid: string, bucket: "diagram" | "code", maxPerHour: number): boolean {
  const key = `${uid}:${bucket}`;
  const now = Date.now();
  const oneHourAgo = now - 3600_000;
  const recent = (rateBuckets.get(key) || []).filter((ts) => ts > oneHourAgo);
  if (recent.length >= maxPerHour) {
    rateBuckets.set(key, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  return true;
}

interface AuthenticatedRequest extends Request {
  uid?: string;
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const adminAuth = await getAdminAuth();
  if (!adminAuth) {
    res.status(503).json({ error: "Firebase authentication is not initialized on server." });
    return;
  }
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    res.status(401).json({ error: "Sign in with Google to use AI studio features." });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.uid = decoded.uid;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired authentication session." });
  }
}

function validateMermaidStructure(mermaidCode: string): string | null {
  const trimmed = mermaidCode.trim();
  if (!trimmed) return "Mermaid output was empty.";
  const validStarts = [
    "flowchart",
    "graph",
    "sequenceDiagram",
    "classDiagram",
    "stateDiagram",
    "erDiagram",
    "journey",
    "gantt",
    "pie",
    "mindmap",
  ];
  const firstLine = trimmed.split("\n")[0].trim();
  if (!validStarts.some((prefix) => firstLine.startsWith(prefix))) {
    return `Diagram must start with a valid Mermaid header (e.g. flowchart TD), got: "${firstLine.slice(0, 40)}"`;
  }
  const lines = trimmed.split("\n").filter((l) => l.trim() && !l.trim().startsWith("%%"));
  if (lines.length < 2) {
    return "Mermaid diagram needs at least a header and one node or edge.";
  }
  // Check balanced brackets/parens per non-comment line
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const quotes = (line.match(/"/g) || []).length;
    if (quotes % 2 !== 0) {
      return `Unclosed quotation mark on line ${i + 1}: ${line}`;
    }
  }
  return null;
}

// WebSocket encrypted room state
interface EncryptedElementEntry {
  id: string;
  version: number;
  versionNonce: number;
  iv: string;
  ciphertext: string;
}

interface EncryptedFileEntry {
  fileId: string;
  iv: string;
  ciphertext: string;
}

interface RoomPeer {
  connectionId: string;
  ws: WebSocket;
  uid: string;
  name: string;
  color: { background: string; stroke: string };
}

interface RoomState {
  peers: Map<string, RoomPeer>;
  elements: Map<string, EncryptedElementEntry>;
  files: Map<string, EncryptedFileEntry>;
  cleanupTimer?: ReturnType<typeof setTimeout>;
}

const MAX_ROOM_ELEMENTS = 5000;
const MAX_ROOM_FILES = 100;
const MAX_ENCRYPTED_FILE_BYTES = 1_200_000;
const MAX_PEERS_PER_ROOM = 40;
const MAX_ACTIVE_ROOMS = 500;

const rooms = new Map<string, RoomState>();

function getOrCreateRoom(roomId: string): RoomState {
  let room = rooms.get(roomId);
  if (!room) {
    room = { peers: new Map(), elements: new Map(), files: new Map() };
    rooms.set(roomId, room);
  }
  if (room.cleanupTimer) {
    clearTimeout(room.cleanupTimer);
    room.cleanupTimer = undefined;
  }
  return room;
}

function broadcastToRoom(room: RoomState, senderConnectionId: string, payload: unknown): void {
  const msg = JSON.stringify(payload);
  for (const [connId, peer] of room.peers.entries()) {
    if (connId !== senderConnectionId && peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(msg);
    }
  }
}

async function startServer() {
  const app = express();
  app.use((_req, res, next) => {
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    next();
  });
  app.use(express.json({ limit: "6mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // AI Route 1: Text-to-Diagram with validation & automatic error-guided retries
  app.post(
    "/api/ai/text-to-diagram",
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.uid!;
      if (!checkRateLimit(uid, "diagram", 20)) {
        res.status(429).json({
          error: "Hourly diagram limit reached (20/hr). Please wait a bit before generating more.",
        });
        return;
      }

      const { prompt, previousMermaid, parseError } = req.body as {
        prompt?: string;
        previousMermaid?: string;
        parseError?: string;
      };

      if (!prompt || typeof prompt !== "string" || prompt.trim().length < 2) {
        res.status(400).json({ error: "Please enter a diagram description." });
        return;
      }
      if (prompt.length > 4000) {
        res.status(400).json({ error: "Prompt exceeds 4,000 character limit." });
        return;
      }

      try {
        const ai = await getGeminiClient();
        const systemInstruction =
          "You convert user descriptions into clean, valid Mermaid diagrams for a whiteboard. " +
          "Default to `flowchart TD` or `flowchart LR` unless the user asks for `sequenceDiagram`, `classDiagram`, `stateDiagram-v2`, or `erDiagram`. " +
          "Keep node labels concise, quote labels containing parentheses/colons/slashes (`A[\"API / Auth (v2)\"]`), and avoid HTML tags or markdown code fences.";

        let attempt = 0;
        let lastError = parseError || "";
        let candidateMermaid = previousMermaid || "";
        let diagramType = "flowchart";

        while (attempt < 2) {
          attempt += 1;
          const userPrompt =
            lastError && candidateMermaid
              ? `Original request: ${prompt.trim()}\n\nPrevious Mermaid failed validation with error: ${lastError}\nPrevious Mermaid:\n${candidateMermaid}\n\nFix the syntax error and return valid Mermaid JSON.`
              : `Create a clean Mermaid diagram for: ${prompt.trim()}`;

          const rawText = await runGeminiJsonInteraction({
            ai,
            input: userPrompt,
            systemInstruction,
            schema: {
              type: "object",
              properties: {
                mermaid: {
                  type: "string",
                  description: "Raw Mermaid diagram syntax without markdown fences.",
                },
                diagramType: {
                  type: "string",
                  description: "Mermaid diagram family, e.g. flowchart, sequence, er, class, state.",
                },
              },
              required: ["mermaid", "diagramType"],
            },
          });

          const parsed = JSON.parse(rawText) as { mermaid?: string; diagramType?: string };
          candidateMermaid = (parsed.mermaid || "")
            .replace(/^```mermaid\s*/i, "")
            .replace(/^```\s*/i, "")
            .replace(/```$/i, "")
            .trim();
          diagramType = parsed.diagramType || "flowchart";

          const structuralErr = validateMermaidStructure(candidateMermaid);
          if (!structuralErr) {
            res.json({ mermaid: candidateMermaid, diagramType, attempts: attempt });
            return;
          }
          lastError = structuralErr;
        }

        res.status(422).json({
          error: `Could not produce valid Mermaid syntax after retries: ${lastError}`,
          mermaid: candidateMermaid,
        });
      } catch (err: unknown) {
        const status = getUpstreamErrorStatus(err);
        const httpStatus = status === 429 || status === 503 || status === 403 || status === 400 ? status : 500;
        const message =
          status === 429 || status === 503
            ? "AI service is busy right now. Please try again in a few seconds."
            : err instanceof Error
              ? err.message
              : "AI diagram generation failed.";
        console.error("text-to-diagram error:", message);
        res.status(httpStatus).json({ error: message });
      }
    }
  );

  // AI Route 2: Multimodal Wireframe-to-Code
  app.post(
    "/api/ai/wireframe-to-code",
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.uid!;
      if (!checkRateLimit(uid, "code", 10)) {
        res.status(429).json({
          error: "Hourly Wireframe-to-Code limit reached (10/hr). Please try again later.",
        });
        return;
      }

      const { imageBase64, instruction } = req.body as {
        imageBase64?: string;
        instruction?: string;
      };

      if (!imageBase64 || typeof imageBase64 !== "string") {
        res.status(400).json({ error: "Missing wireframe PNG snapshot." });
        return;
      }
      if (imageBase64.length > 5_500_000) {
        res.status(400).json({ error: "Wireframe image exceeds 4 MB limit." });
        return;
      }
      if (instruction && instruction.length > 1000) {
        res.status(400).json({ error: "Follow-up instruction exceeds 1,000 characters." });
        return;
      }

      const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, "");

      try {
        const ai = await getGeminiClient();
        const promptText =
          "Convert this hand-drawn UI wireframe into a clean, responsive, self-contained HTML + Tailwind CSS snippet (and matching React JSX component). " +
          "Keep exact layout hierarchy, buttons, inputs, cards, and labels visible in the sketch. " +
          (instruction ? `Additional user guidance: ${instruction.trim()}` : "");

        const rawText = await runGeminiJsonInteraction({
          ai,
          input: [
            { type: "image", mime_type: "image/png", data: cleanBase64 },
            { type: "text", text: promptText },
          ],
          systemInstruction:
            "You are a senior UI engineer. Return JSON with: `title` (short screen name), `reactCode` (a complete React + Tailwind functional component `export default function GeneratedScreen()`), `previewHtml` (self-contained HTML body fragment using Tailwind utility classes only, zero `<script>` tags and zero external network calls), and `summary` (1 sentence).",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              reactCode: { type: "string" },
              previewHtml: { type: "string" },
              summary: { type: "string" },
            },
            required: ["title", "reactCode", "previewHtml", "summary"],
          },
        });

        const parsed = JSON.parse(rawText) as {
          title?: string;
          reactCode?: string;
          previewHtml?: string;
          summary?: string;
        };

        res.json({
          title: parsed.title || "Generated Wireframe UI",
          reactCode: parsed.reactCode || "",
          previewHtml: parsed.previewHtml || "",
          summary: parsed.summary || "",
        });
      } catch (err: unknown) {
        const status = getUpstreamErrorStatus(err);
        const httpStatus = status === 429 || status === 503 || status === 403 || status === 400 ? status : 500;
        const message =
          status === 429 || status === 503
            ? "AI service is busy right now. Please try again in a few seconds."
            : err instanceof Error
              ? err.message
              : "Wireframe-to-Code failed.";
        console.error("wireframe-to-code error:", message);
        res.status(httpStatus).json({ error: message });
      }
    }
  );

  const server = http.createServer(app);

  // Vite middleware in development or static dist in production.
  // Initialize Vite asynchronously so the HTTP port binds immediately without healthcheck timeouts.
  if (process.env.NODE_ENV !== "production") {
    const vitePromise = import("vite").then(({ createServer: createViteServer }) =>
      createViteServer({
        server: {
          middlewareMode: true,
          hmr: process.env.DISABLE_HMR === "true" ? false : { server },
          ws: process.env.DISABLE_HMR === "true" ? false : { server },
        },
        appType: "spa",
      })
    );
    vitePromise.catch((err) => {
      console.error("Failed to initialize Vite dev middleware:", err);
    });
    let cachedVite: Awaited<typeof vitePromise> | null = null;
    app.use(async (req, res, next) => {
      try {
        const vite = cachedVite ?? (await vitePromise);
        cachedVite = vite;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });

  server.on("upgrade", (request, socket, head) => {
    const reqUrl = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
    if (reqUrl.pathname === "/ws/room") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    }
    // Leave other upgrade paths (e.g. Vite) untouched
  });

  wss.on("connection", (ws) => {
    const connectionId = randomUUID();
    let joinedRoomId: string | null = null;
    let joinedUid: string | null = null;

    ws.on("message", (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type: string;
          roomId?: string;
          uid?: string;
          name?: string;
          color?: { background: string; stroke: string };
          elements?: EncryptedElementEntry[];
          files?: EncryptedFileEntry[];
          iv?: string;
          ciphertext?: string;
        };

        if (msg.type === "join" && msg.roomId && msg.uid) {
          const roomId = msg.roomId.slice(0, 128);
          const requestedUid = msg.uid.slice(0, 128);

          if (!rooms.has(roomId) && rooms.size >= MAX_ACTIVE_ROOMS) {
            ws.send(JSON.stringify({ type: "room:error", error: "Room capacity reached." }));
            ws.close(4008, "Room capacity reached");
            return;
          }

          const room = getOrCreateRoom(roomId);
          if (!room.peers.has(connectionId) && room.peers.size >= MAX_PEERS_PER_ROOM) {
            ws.send(JSON.stringify({ type: "room:error", error: "Room is full (40 peers max)." }));
            ws.close(4008, "Room is full");
            return;
          }

          let effectiveUid = requestedUid;
          if (
            Array.from(room.peers.values()).some(
              (p) => p.uid === effectiveUid && p.connectionId !== connectionId
            )
          ) {
            effectiveUid = `${requestedUid.slice(0, 118)}_${connectionId.slice(0, 6)}`;
          }

          joinedRoomId = roomId;
          joinedUid = effectiveUid;

          room.peers.set(connectionId, {
            connectionId,
            ws,
            uid: effectiveUid,
            name: (msg.name || "Collaborator").slice(0, 60),
            color: msg.color || { background: "#e7e6fb", stroke: "#6965db" },
          });

          const peerList = Array.from(room.peers.values()).map((p) => ({
            uid: p.uid,
            name: p.name,
            color: p.color,
          }));

          // Send initial encrypted room elements, files, & peer list to the joining peer
          ws.send(
            JSON.stringify({
              type: "room:init",
              elements: Array.from(room.elements.values()),
              files: Array.from(room.files.values()),
              peers: peerList,
            })
          );

          broadcastToRoom(room, connectionId, {
            type: "presence:peers",
            peers: peerList,
          });
          return;
        }

        if (!joinedRoomId || !joinedUid) return;
        const room = rooms.get(joinedRoomId);
        if (!room) return;

        if (msg.type === "elements:delta" && Array.isArray(msg.elements)) {
          const accepted: EncryptedElementEntry[] = [];
          for (const el of msg.elements) {
            if (
              !el?.id ||
              typeof el.id !== "string" ||
              typeof el.version !== "number" ||
              !Number.isFinite(el.version) ||
              typeof el.versionNonce !== "number" ||
              !Number.isFinite(el.versionNonce) ||
              typeof el.ciphertext !== "string" ||
              el.ciphertext.length > MAX_ENCRYPTED_FILE_BYTES ||
              typeof el.iv !== "string"
            ) {
              continue;
            }
            const prev = room.elements.get(el.id);
            if (!prev && room.elements.size >= MAX_ROOM_ELEMENTS) continue;
            if (
              !prev ||
              el.version > prev.version ||
              (el.version === prev.version && el.versionNonce < prev.versionNonce)
            ) {
              room.elements.set(el.id, el);
              accepted.push(el);
            }
          }
          if (accepted.length > 0) {
            broadcastToRoom(room, connectionId, {
              type: "elements:delta",
              elements: accepted,
            });
          }
          return;
        }

        if (msg.type === "files:delta" && Array.isArray(msg.files)) {
          const accepted: EncryptedFileEntry[] = [];
          for (const f of msg.files) {
            if (
              !f?.fileId ||
              typeof f.fileId !== "string" ||
              typeof f.iv !== "string" ||
              typeof f.ciphertext !== "string" ||
              f.ciphertext.length > MAX_ENCRYPTED_FILE_BYTES
            ) {
              continue;
            }
            if (room.files.has(f.fileId) || room.files.size >= MAX_ROOM_FILES) continue;
            room.files.set(f.fileId, {
              fileId: f.fileId.slice(0, 128),
              iv: f.iv,
              ciphertext: f.ciphertext,
            });
            accepted.push(f);
          }
          if (accepted.length > 0) {
            broadcastToRoom(room, connectionId, {
              type: "files:delta",
              files: accepted,
            });
          }
          return;
        }

        if (msg.type === "presence:cursor" && typeof msg.iv === "string" && typeof msg.ciphertext === "string") {
          broadcastToRoom(room, connectionId, {
            type: "presence:cursor",
            uid: joinedUid,
            iv: msg.iv,
            ciphertext: msg.ciphertext,
          });
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on("close", () => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const currentPeer = room.peers.get(connectionId);
      if (currentPeer && currentPeer.ws === ws) {
        room.peers.delete(connectionId);
        const peerList = Array.from(room.peers.values()).map((p) => ({
          uid: p.uid,
          name: p.name,
          color: p.color,
        }));
        broadcastToRoom(room, connectionId, {
          type: "presence:peers",
          peers: peerList,
        });
      }
      if (room.peers.size === 0) {
        room.cleanupTimer = setTimeout(() => {
          rooms.delete(joinedRoomId!);
        }, 60_000);
      }
    });
  });

  server.on("error", (err) => {
    console.error("Server failed to listen:", err);
    process.exit(1);
  });

  server.listen(PORT, HOST, () => {
    console.log(`DiaDraw Studio server running on http://${HOST}:${PORT}`);
  });
}

startServer();
