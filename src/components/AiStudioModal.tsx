import React, { useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import {
  X,
  Sparkles,
  GitBranch,
  Code2,
  Wand2,
  Copy,
  Check,
  AlertCircle,
  Loader2,
  ArrowRight,
  Info,
} from "lucide-react";
import {
  type CanvasImperativeAPI,
  convertToCanvasElements,
  exportToBlob,
  getNonDeletedElements,
  normalizeLinearElements,
  parseMermaidToCanvas,
} from "../lib/canvasAdapter";

interface AiStudioModalProps {
  open: boolean;
  onClose: () => void;
  api: CanvasImperativeAPI | null;
  user: User | null;
  onSignIn: () => void;
  isDark: boolean;
}

type AiTab = "text-to-diagram" | "mermaid" | "wireframe-to-code";

const MERMAID_TEMPLATES: { label: string; editable: boolean; code: string }[] = [
  {
    label: "Flowchart",
    editable: true,
    code: `flowchart LR
  U[User Browser] --> GW[API Gateway]
  GW --> AUTH{Verified?}
  AUTH -- Yes --> APP[Studio Service]
  AUTH -- No --> ERR[401 Unauthorized]
  APP --> DB[(Cloud Firestore)]`,
  },
  {
    label: "Sequence",
    editable: true,
    code: `sequenceDiagram
  participant Client
  participant RoomServer
  participant Peer
  Client->>RoomServer: Join Room (UID)
  Client->>RoomServer: Encrypted Delta (AES-GCM)
  RoomServer-->>Peer: Broadcast Ciphertext
  Peer->>Peer: Decrypt & Merge Version`,
  },
  {
    label: "Class",
    editable: true,
    code: `classDiagram
  class Scene {
    +string id
    +string title
    +string[] slideOrder
    +save()
  }
  class Comment {
    +string elementId
    +string text
    +resolve()
  }
  Scene "1" --> "*" Comment`,
  },
  {
    label: "ER Diagram",
    editable: false,
    code: `erDiagram
  TEAM ||--o{ FOLDER : contains
  FOLDER ||--o{ SCENE : organizes
  SCENE ||--o{ VERSION : snapshots
  SCENE ||--o{ COMMENT : anchors`,
  },
  {
    label: "State",
    editable: false,
    code: `stateDiagram-v2
  [*] --> Scratchpad
  Scratchpad --> Syncing: Sign In
  Syncing --> CloudSaved: Debounce 1.5s
  CloudSaved --> OfflineQueue: Network Lost
  OfflineQueue --> CloudSaved: Reconnected`,
  },
];

let cachedMermaidPromise: Promise<(typeof import("mermaid"))["default"]> | null = null;
let lastMermaidTheme: string | null = null;

async function getMermaid(isDark: boolean) {
  if (!cachedMermaidPromise) {
    cachedMermaidPromise = import("mermaid").then((m) => m.default);
  }
  const mermaid = await cachedMermaidPromise;
  const nextTheme = isDark ? "dark" : "default";
  if (lastMermaidTheme !== nextTheme) {
    mermaid.initialize({
      startOnLoad: false,
      theme: nextTheme,
      securityLevel: "strict",
    });
    lastMermaidTheme = nextTheme;
  }
  return mermaid;
}

function buildSandboxedSrcDoc(previewHtml: string, isDark: boolean): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;" />
<style>
  *, *::before, *::after { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 20px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    background: ${isDark ? "#121212" : "#ffffff"};
    color: ${isDark ? "#f3f4f6" : "#1b1b1f"};
    line-height: 1.5;
  }
  .block { display: block; }
  .inline-block { display: inline-block; }
  .flex { display: flex; }
  .inline-flex { display: inline-flex; }
  .grid { display: grid; }
  .flex-col { flex-direction: column; }
  .flex-wrap { flex-wrap: wrap; }
  .flex-1 { flex: 1 1 0%; }
  .min-w-0 { min-width: 0; }
  .items-center { align-items: center; }
  .items-start { align-items: flex-start; }
  .justify-between { justify-content: space-between; }
  .justify-center { justify-content: center; }
  .justify-end { justify-content: flex-end; }
  .grid-cols-1 { grid-template-columns: repeat(1, minmax(0, 1fr)); }
  .grid-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .grid-cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .grid-cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .gap-1 { gap: 0.25rem; }
  .gap-2 { gap: 0.5rem; }
  .gap-3 { gap: 0.75rem; }
  .gap-4 { gap: 1rem; }
  .gap-6 { gap: 1.5rem; }
  .space-y-2 > * + * { margin-top: 0.5rem; }
  .space-y-3 > * + * { margin-top: 0.75rem; }
  .space-y-4 > * + * { margin-top: 1rem; }
  .p-2 { padding: 0.5rem; }
  .p-3 { padding: 0.75rem; }
  .p-4 { padding: 1rem; }
  .p-5 { padding: 1.25rem; }
  .p-6 { padding: 1.5rem; }
  .px-2 { padding-left: 0.5rem; padding-right: 0.5rem; }
  .px-3 { padding-left: 0.75rem; padding-right: 0.75rem; }
  .px-4 { padding-left: 1rem; padding-right: 1rem; }
  .px-6 { padding-left: 1.5rem; padding-right: 1.5rem; }
  .py-1 { padding-top: 0.25rem; padding-bottom: 0.25rem; }
  .py-2 { padding-top: 0.5rem; padding-bottom: 0.5rem; }
  .py-3 { padding-top: 0.75rem; padding-bottom: 0.75rem; }
  .mb-1 { margin-bottom: 0.25rem; }
  .mb-2 { margin-bottom: 0.5rem; }
  .mb-3 { margin-bottom: 0.75rem; }
  .mb-4 { margin-bottom: 1rem; }
  .mt-1 { margin-top: 0.25rem; }
  .mt-2 { margin-top: 0.5rem; }
  .mt-4 { margin-top: 1rem; }
  .w-full { width: 100%; }
  .max-w-md { max-width: 28rem; }
  .max-w-xl { max-width: 36rem; }
  .max-w-2xl { max-width: 42rem; }
  .max-w-4xl { max-width: 56rem; }
  .mx-auto { margin-left: auto; margin-right: auto; }
  .rounded { border-radius: 0.25rem; }
  .rounded-md { border-radius: 0.375rem; }
  .rounded-lg { border-radius: 0.5rem; }
  .rounded-xl { border-radius: 0.75rem; }
  .rounded-full { border-radius: 9999px; }
  .border { border: 1px solid ${isDark ? "#2e2e36" : "#e5e7eb"}; }
  .border-b { border-bottom: 1px solid ${isDark ? "#2e2e36" : "#e5e7eb"}; }
  .border-t { border-top: 1px solid ${isDark ? "#2e2e36" : "#e5e7eb"}; }
  .shadow-sm { box-shadow: 0 1px 2px 0 rgb(0 0 0 / 0.05); }
  .shadow { box-shadow: 0 1px 3px 0 rgb(0 0 0 / 0.1); }
  .overflow-hidden { overflow: hidden; }
  .bg-white { background-color: ${isDark ? "#1b1b1f" : "#ffffff"}; }
  .bg-gray-50, .bg-slate-50 { background-color: ${isDark ? "#1b1b1f" : "#f8f9fa"}; }
  .bg-gray-100, .bg-slate-100 { background-color: ${isDark ? "#232329" : "#f1f3f5"}; }
  .bg-gray-200, .bg-slate-200 { background-color: ${isDark ? "#2e2e36" : "#e5e7eb"}; }
  .bg-indigo-50 { background-color: ${isDark ? "rgba(105,101,219,0.14)" : "#eef2ff"}; }
  .bg-indigo-600, .bg-blue-600 { background-color: #6965db; color: #ffffff; }
  .text-white { color: #ffffff; }
  .text-indigo-600 { color: ${isDark ? "#8b87ff" : "#6965db"}; }
  .text-emerald-600 { color: #059669; }
  .text-center { text-align: center; }
  .text-left { text-align: left; }
  .text-right { text-align: right; }
  .text-sm { font-size: 0.875rem; }
  .text-xs { font-size: 0.75rem; }
  .text-base { font-size: 1rem; }
  .text-lg { font-size: 1.125rem; }
  .text-xl { font-size: 1.25rem; }
  .text-2xl { font-size: 1.5rem; }
  .font-medium { font-weight: 500; }
  .font-semibold { font-weight: 600; }
  .font-bold { font-weight: 700; }
  .text-gray-500, .text-slate-500, .text-gray-600 { color: #6b7280; }
  button { cursor: pointer; border: 1px solid ${isDark ? "#2e2e36" : "#d1d5db"}; border-radius: 0.5rem; padding: 0.5rem 1rem; font-weight: 500; }
  input, textarea, select { width: 100%; padding: 0.5rem 0.75rem; border: 1px solid ${isDark ? "#2e2e36" : "#d1d5db"}; border-radius: 0.5rem; background: transparent; color: inherit; }
</style>
</head>
<body>${previewHtml}</body>
</html>`;
}

export const AiStudioModal: React.FC<AiStudioModalProps> = ({
  open,
  onClose,
  api,
  user,
  onSignIn,
  isDark,
}) => {
  const [tab, setTab] = useState<AiTab>("text-to-diagram");
  const [prompt, setPrompt] = useState("");
  const [mermaidCode, setMermaidCode] = useState(MERMAID_TEMPLATES[0].code);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Wireframe-to-Code state
  const [codeInstruction, setCodeInstruction] = useState("");
  const [generatedTitle, setGeneratedTitle] = useState("");
  const [generatedReactCode, setGeneratedReactCode] = useState("");
  const [generatedPreviewHtml, setGeneratedPreviewHtml] = useState("");
  const [generatedSummary, setGeneratedSummary] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!open) {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      setLoading(false);
    }
  }, [open]);

  if (!open) return null;

  const handleCancelRequest = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setLoading(false);
  };

  const insertMermaidToCanvas = async (code: string) => {
    if (!api) return;
    const trimmed = code.trim();
    if (!trimmed) throw new Error("Mermaid code is empty.");

    // Real DOM-backed parse validation before conversion
    const mermaid = await getMermaid(isDark);
    await mermaid.parse(trimmed);

    const { elements, files } = await parseMermaidToCanvas(trimmed, {
      themeVariables: { fontSize: "18px" },
    });

    const converted = normalizeLinearElements(convertToCanvasElements(elements));
    const existing = api.getSceneElements();

    // Offset slightly if canvas already has shapes
    let offsetX = 0;
    let offsetY = 0;
    if (getNonDeletedElements(existing).length > 0) {
      const appState = api.getAppState();
      offsetX = -appState.scrollX + 120;
      offsetY = -appState.scrollY + 100;
    }

    const shifted = converted.map((el) => ({
      ...el,
      x: el.x + offsetX,
      y: el.y + offsetY,
    }));

    api.updateScene({
      elements: [...existing, ...shifted],
    });
    if (files) {
      api.addFiles(Object.values(files));
    }
    api.scrollToContent(shifted, { fitToViewport: true, animate: true });
  };

  const handleGenerateDiagram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onSignIn();
      return;
    }
    if (!prompt.trim()) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 60_000);

    setLoading(true);
    setError(null);
    setInfoMsg(null);

    try {
      const idToken = await user.getIdToken();
      let candidate = "";
      let parseErrMsg = "";
      let succeeded = false;

      const mermaid = await getMermaid(isDark);
      for (let round = 0; round < 2; round++) {
        const res = await fetch("/api/ai/text-to-diagram", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            prompt: prompt.trim(),
            previousMermaid: candidate || undefined,
            parseError: parseErrMsg || undefined,
          }),
          signal: controller.signal,
        });

        const data = (await res.json()) as {
          mermaid?: string;
          diagramType?: string;
          error?: string;
        };

        if (!res.ok) {
          throw new Error(data.error || "Failed to generate diagram.");
        }

        candidate = data.mermaid || "";
        try {
          await mermaid.parse(candidate);
          setMermaidCode(candidate);
          setInfoMsg(
            `Validated ${data.diagramType || "Mermaid"} diagram. Review below or insert onto canvas.`
          );
          succeeded = true;
          break;
        } catch (parseErr) {
          parseErrMsg =
            parseErr instanceof Error ? parseErr.message : "Mermaid parser syntax error.";
        }
      }

      if (!succeeded) {
        setMermaidCode(candidate);
        setError(`Mermaid syntax validation failed: ${parseErrMsg}`);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setError("Diagram generation cancelled or timed out. Please try again.");
      } else {
        setError(err instanceof Error ? err.message : "AI diagram request failed.");
      }
    } finally {
      clearTimeout(timeoutId);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setLoading(false);
    }
  };

  const handleInsertMermaid = async () => {
    setLoading(true);
    setError(null);
    try {
      await insertMermaidToCanvas(mermaidCode);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? `Mermaid error: ${err.message}`
          : "Could not convert Mermaid syntax."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleWireframeToCode = async () => {
    if (!user) {
      onSignIn();
      return;
    }
    if (!api) return;

    const active = getNonDeletedElements(api.getSceneElements());
    if (active.length === 0) {
      setError("Draw a wireframe on the canvas first (boxes, buttons, inputs, text).");
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 60_000);

    setLoading(true);
    setError(null);

    try {
      const appState = api.getAppState();
      const selected = active.filter((el) => appState.selectedElementIds[el.id]);
      const targetElements = selected.length > 0 ? selected : active;

      const blob = await exportToBlob({
        elements: targetElements,
        appState: {
          ...appState,
          exportBackground: true,
          exportWithDarkMode: false,
          viewBackgroundColor: "#ffffff",
        },
        files: api.getFiles(),
        mimeType: "image/png",
        maxWidthOrHeight: 1600,
      });

      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Failed to encode wireframe PNG."));
        reader.readAsDataURL(blob);
      });

      const idToken = await user.getIdToken();
      const res = await fetch("/api/ai/wireframe-to-code", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          imageBase64: base64,
          instruction: codeInstruction.trim() || undefined,
        }),
        signal: controller.signal,
      });

      const data = (await res.json()) as {
        title?: string;
        reactCode?: string;
        previewHtml?: string;
        summary?: string;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || "Wireframe-to-Code failed.");
      }

      setGeneratedTitle(data.title || "Generated UI");
      setGeneratedReactCode(data.reactCode || "");
      setGeneratedPreviewHtml(data.previewHtml || "");
      setGeneratedSummary(data.summary || "");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setError("Wireframe conversion cancelled or timed out. Please try again.");
      } else {
        setError(err instanceof Error ? err.message : "Failed to generate code.");
      }
    } finally {
      clearTimeout(timeoutId);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setLoading(false);
    }
  };

  const handleCopyCode = async () => {
    if (!generatedReactCode) return;
    await navigator.clipboard.writeText(generatedReactCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="DiaDraw AI and Mermaid Studio"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-4xl max-h-[92dvh] sm:max-h-[88dvh] flex flex-col rounded-t-2xl sm:rounded-xl border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#1b1b1f] text-[#1b1b1f] dark:text-[#f3f4f6] overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-[#d1d5db] dark:bg-[#3f3f46]" />
        </div>
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 border-b border-[#e5e7eb] dark:border-[#2e2e36] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-4 min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#6965db] dark:text-[#8b87ff]" />
              <h2 className="text-base font-semibold">AI & Mermaid Studio</h2>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#f1f3f5] dark:bg-[#232329] max-w-full overflow-x-auto">
              <button
                type="button"
                onClick={() => {
                  setTab("text-to-diagram");
                  setError(null);
                }}
                className={`px-3 py-1.5 sm:py-1 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  tab === "text-to-diagram"
                    ? "bg-white dark:bg-[#1b1b1f] shadow-xs"
                    : "text-[#6b7280] dark:text-[#9ca3af]"
                }`}
              >
                <Wand2 className="w-3.5 h-3.5" />
                Text-to-Diagram
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("mermaid");
                  setError(null);
                }}
                className={`px-3 py-1.5 sm:py-1 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  tab === "mermaid"
                    ? "bg-white dark:bg-[#1b1b1f] shadow-xs"
                    : "text-[#6b7280] dark:text-[#9ca3af]"
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" />
                Mermaid Import
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("wireframe-to-code");
                  setError(null);
                }}
                className={`px-3 py-1.5 sm:py-1 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  tab === "wireframe-to-code"
                    ? "bg-white dark:bg-[#1b1b1f] shadow-xs"
                    : "text-[#6b7280] dark:text-[#9ca3af]"
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                Wireframe-to-Code
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Studio"
            className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-1.5 inline-flex items-center justify-center rounded-lg hover:bg-[#f1f3f5] dark:hover:bg-[#232329] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
          {!user && tab !== "mermaid" && (
            <div className="p-3.5 rounded-lg border border-[#6965db]/30 bg-[#6965db]/8 flex items-center justify-between gap-3">
              <div className="text-xs">
                <span className="font-semibold">Sign in required for AI generation.</span> Mermaid
                import remains free and offline. Prompts and wireframes are processed via Google
                Gemini API.
              </div>
              <button
                type="button"
                onClick={onSignIn}
                className="px-3 py-1.5 rounded-lg bg-[#6965db] text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Sign in
              </button>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 flex items-start gap-2 text-xs text-red-600 dark:text-red-400">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {infoMsg && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
              {infoMsg}
            </div>
          )}

          {tab === "text-to-diagram" && (
            <div className="space-y-4">
              <form onSubmit={handleGenerateDiagram} className="space-y-3">
                <label className="block text-xs font-medium text-[#6b7280] dark:text-[#9ca3af]">
                  Describe the architecture, user flow, or sequence diagram
                </label>
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  rows={3}
                  maxLength={4000}
                  placeholder="e.g., Microservices e-commerce checkout flow with API gateway, Auth service, Stripe webhook, Kafka order queue, and Postgres database"
                  className="w-full p-3 text-base sm:text-sm rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#121212] outline-none focus:border-[#6965db]"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      "OAuth 2.0 PKCE login sequence",
                      "CI/CD build & canary deploy pipeline",
                      "SaaS multi-tenant database schema",
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setPrompt(preset)}
                        className="px-2.5 py-1 text-xs rounded-md border border-[#e5e7eb] dark:border-[#2e2e36] hover:border-[#6965db] transition-colors"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    {loading && (
                      <button
                        type="button"
                        onClick={handleCancelRequest}
                        className="h-9 px-3 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] text-xs font-medium hover:bg-[#f1f3f5] dark:hover:bg-[#232329]"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={loading || !prompt.trim()}
                      className="h-9 px-4 inline-flex items-center gap-2 rounded-lg bg-[#6965db] hover:bg-[#5b57d1] disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Synthesizing...
                        </>
                      ) : (
                        <>
                          <Wand2 className="w-3.5 h-3.5" />
                          Generate & Validate
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </form>

              <div className="space-y-2 pt-2 border-t border-[#e5e7eb] dark:border-[#2e2e36]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#6b7280] dark:text-[#9ca3af]">
                    Generated Mermaid Preview (editable before inserting)
                  </span>
                  <button
                    type="button"
                    onClick={handleInsertMermaid}
                    disabled={loading || !mermaidCode.trim()}
                    className="h-8 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-[#1b1b1f] dark:bg-[#f3f4f6] text-white dark:text-[#1b1b1f] text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                  >
                    Insert onto Canvas
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="relative">
                  <textarea
                    value={mermaidCode}
                    onChange={(e) => setMermaidCode(e.target.value)}
                    rows={8}
                    spellCheck={false}
                    readOnly={loading}
                    className={`w-full p-3 text-xs font-mono rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#121212] outline-none focus:border-[#6965db] transition-opacity ${
                      loading ? "opacity-45" : ""
                    }`}
                  />
                  {loading && (
                    <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-white/40 dark:bg-[#121212]/40 backdrop-blur-[1px]">
                      <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#1b1b1f] text-xs font-medium shadow-xs">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6965db]" />
                        <span>Synthesizing & validating Mermaid...</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === "mermaid" && (
            <div className="space-y-4">
              <div className="p-3 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#232329] flex items-start gap-2.5 text-xs text-[#6b7280] dark:text-[#9ca3af]">
                <Info className="w-4 h-4 text-[#6965db] shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-[#1b1b1f] dark:text-[#f3f4f6]">
                    Editable shapes vs. embedded image:
                  </span>{" "}
                  Flowchart, Sequence, and Class diagrams convert into native editable shapes and
                  arrows. Other Mermaid types (ER, State, Gantt) are imported as crisp embedded SVG
                  images.
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {MERMAID_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => setMermaidCode(tpl.code)}
                    className="px-2.5 py-1 text-xs rounded-md border border-[#e5e7eb] dark:border-[#2e2e36] hover:border-[#6965db] transition-colors"
                  >
                    {tpl.label} · {tpl.editable ? "Editable" : "Image"}
                  </button>
                ))}
              </div>

              <textarea
                value={mermaidCode}
                onChange={(e) => setMermaidCode(e.target.value)}
                rows={11}
                spellCheck={false}
                aria-label="Mermaid syntax editor"
                className="w-full p-3 text-xs font-mono rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#121212] outline-none focus:border-[#6965db]"
              />

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleInsertMermaid}
                  disabled={loading || !mermaidCode.trim()}
                  className="h-9 px-4 inline-flex items-center gap-2 rounded-lg bg-[#6965db] hover:bg-[#5b57d1] disabled:opacity-50 text-white text-xs font-semibold"
                >
                  {loading ? "Converting..." : "Convert & Insert onto Canvas"}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {tab === "wireframe-to-code" && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  value={codeInstruction}
                  onChange={(e) => setCodeInstruction(e.target.value)}
                  maxLength={1000}
                  placeholder="Optional refinement (e.g., Make it a SaaS pricing table with 3 tiers)"
                  className="flex-1 h-10 sm:h-9 px-3 text-base sm:text-xs rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#121212] outline-none focus:border-[#6965db]"
                />
                {loading && (
                  <button
                    type="button"
                    onClick={handleCancelRequest}
                    className="h-9 px-3 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] text-xs font-medium hover:bg-[#f1f3f5] dark:hover:bg-[#232329] shrink-0"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleWireframeToCode}
                  disabled={loading}
                  className="h-9 px-4 inline-flex items-center justify-center gap-2 rounded-lg bg-[#6965db] hover:bg-[#5b57d1] disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Generating UI...
                    </>
                  ) : (
                    <>
                      <Code2 className="w-3.5 h-3.5" />
                      Convert Selection / Canvas
                    </>
                  )}
                </button>
              </div>

              {generatedReactCode ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] overflow-hidden flex flex-col">
                    <div className="px-3 py-2 border-b border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#232329] flex items-center justify-between text-xs font-medium">
                      <span>Sandboxed Preview · {generatedTitle}</span>
                    </div>
                    <iframe
                      title="Generated Wireframe Preview"
                      sandbox=""
                      srcDoc={buildSandboxedSrcDoc(generatedPreviewHtml, isDark)}
                      className="w-full h-[320px] bg-white dark:bg-[#121212] border-0"
                    />
                  </div>

                  <div className="rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] overflow-hidden flex flex-col">
                    <div className="px-3 py-2 border-b border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#232329] flex items-center justify-between text-xs font-medium">
                      <span>React + Tailwind Code</span>
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="inline-flex items-center gap-1 text-[#6965db] dark:text-[#8b87ff] hover:underline"
                      >
                        {copiedCode ? (
                          <>
                            <Check className="w-3.5 h-3.5" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" /> Copy
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="p-3 h-[320px] overflow-auto text-[11px] font-mono bg-[#f8f9fa] dark:bg-[#121212] m-0">
                      <code>{generatedReactCode}</code>
                    </pre>
                  </div>
                </div>
              ) : (
                <div className="p-8 rounded-lg border border-dashed border-[#e5e7eb] dark:border-[#2e2e36] text-center space-y-1.5">
                  <p className="text-sm font-medium">Sketch a UI wireframe on the canvas</p>
                  <p className="text-xs text-[#6b7280] dark:text-[#9ca3af]">
                    Select specific shapes (or leave unselected to capture the whole canvas) and
                    click Convert to preview live HTML/React code in an isolated sandbox.
                  </p>
                </div>
              )}
              {generatedSummary && (
                <p className="text-xs text-[#6b7280] dark:text-[#9ca3af]">{generatedSummary}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
