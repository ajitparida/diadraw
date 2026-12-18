import React, { useState } from "react";
import { X, Download, FileImage, FileCode2, FileJson, Presentation, Upload } from "lucide-react";
import {
  type CanvasImperativeAPI,
  exportSlidesToPdf,
  exportToBlob,
  exportToSvg,
  getNonDeletedElements,
  loadFromBlob,
  orderSlides,
  serializeAsJSON,
} from "../lib/canvasAdapter";

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  api: CanvasImperativeAPI | null;
  sceneTitle: string;
  slideOrder: string[];
  hiddenSlideIds: string[];
  isDark: boolean;
  onImportScene: (elements: readonly unknown[], appState: unknown, files: unknown) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  api,
  sceneTitle,
  slideOrder,
  hiddenSlideIds,
  isDark,
  onImportScene,
}) => {
  const [scale, setScale] = useState<1 | 2 | 3>(2);
  const [transparentBg, setTransparentBg] = useState(false);
  const [embedScene, setEmbedScene] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const safeSlug = (sceneTitle || "diadraw-scene").replace(/[^a-zA-Z0-9-_]+/g, "-");

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPng = async () => {
    if (!api) return;
    setBusy("png");
    setError(null);
    try {
      const elements = getNonDeletedElements(api.getSceneElements());
      const appState = api.getAppState();
      const blob = await exportToBlob({
        elements,
        appState: {
          ...appState,
          exportScale: scale,
          exportBackground: !transparentBg,
          exportWithDarkMode: isDark,
          exportEmbedScene: embedScene,
        },
        files: api.getFiles(),
        mimeType: "image/png",
      });
      triggerDownload(blob, `${safeSlug}-${scale}x.png`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export PNG.");
    } finally {
      setBusy(null);
    }
  };

  const handleExportSvg = async () => {
    if (!api) return;
    setBusy("svg");
    setError(null);
    try {
      const elements = getNonDeletedElements(api.getSceneElements());
      const appState = api.getAppState();
      const svg = await exportToSvg({
        elements,
        appState: {
          ...appState,
          exportBackground: !transparentBg,
          exportWithDarkMode: isDark,
          exportEmbedScene: embedScene,
        },
        files: api.getFiles(),
      });
      const serialized = new XMLSerializer().serializeToString(svg);
      triggerDownload(new Blob([serialized], { type: "image/svg+xml" }), `${safeSlug}.svg`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export SVG.");
    } finally {
      setBusy(null);
    }
  };

  const handleExportJson = () => {
    if (!api) return;
    const json = serializeAsJSON(
      getNonDeletedElements(api.getSceneElements()),
      api.getAppState(),
      api.getFiles(),
      "local"
    );
    triggerDownload(new Blob([json], { type: "application/json" }), `${safeSlug}.diadraw`);
  };

  const handleExportPdf = async () => {
    if (!api) return;
    setBusy("pdf");
    setError(null);
    try {
      const elements = api.getSceneElements();
      const slides = orderSlides(elements, slideOrder, hiddenSlideIds);
      await exportSlidesToPdf(
        slides,
        elements,
        api.getAppState(),
        api.getFiles(),
        sceneTitle,
        isDark
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export PDF deck.");
    } finally {
      setBusy(null);
    }
  };

  const handleLoadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !api) return;
    setError(null);
    try {
      const data = await loadFromBlob(file, api.getAppState(), api.getSceneElements());
      onImportScene(data.elements, data.appState, data.files);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid .diadraw file.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Export and Import Scene"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-xl border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#1b1b1f] text-[#1b1b1f] dark:text-[#f3f4f6] overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-[#d1d5db] dark:bg-[#3f3f46]" />
        </div>
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#e5e7eb] dark:border-[#2e2e36] flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-base font-semibold">Export & File Actions</h2>
            <p className="text-xs text-[#6b7280] dark:text-[#9ca3af] mt-0.5">
              High-resolution raster, vector SVG, PDF slide deck, and .diadraw JSON
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-1.5 inline-flex items-center justify-center rounded-lg hover:bg-[#f1f3f5] dark:hover:bg-[#232329]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-5 overflow-y-auto overscroll-contain">
          {/* Options */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#6b7280] dark:text-[#9ca3af]">
                PNG Scale
              </label>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#f1f3f5] dark:bg-[#232329]">
                {([1, 2, 3] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setScale(s)}
                    className={`flex-1 min-h-[36px] sm:min-h-0 py-1 text-xs font-mono rounded-md ${
                      scale === s
                        ? "bg-white dark:bg-[#1b1b1f] font-semibold shadow-xs"
                        : "text-[#6b7280]"
                    }`}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer sm:pt-5 min-h-[40px] sm:min-h-0">
              <input
                type="checkbox"
                checked={transparentBg}
                onChange={(e) => setTransparentBg(e.target.checked)}
                className="accent-[#6965db] w-4 h-4"
              />
              Transparent BG
            </label>

            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer sm:pt-5 min-h-[40px] sm:min-h-0">
              <input
                type="checkbox"
                checked={embedScene}
                onChange={(e) => setEmbedScene(e.target.checked)}
                className="accent-[#6965db] w-4 h-4"
              />
              Embed scene data
            </label>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          {/* Export Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleExportPng}
              disabled={busy !== null}
              className="flex items-center gap-3 p-3.5 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] hover:border-[#6965db] text-left transition-colors"
            >
              <FileImage className="w-5 h-5 text-[#6965db] shrink-0" />
              <div>
                <div className="text-sm font-semibold">
                  {busy === "png" ? "Rendering..." : `PNG (${scale}x)`}
                </div>
                <div className="text-xs text-[#6b7280] dark:text-[#9ca3af]">Crisp raster image</div>
              </div>
            </button>

            <button
              type="button"
              onClick={handleExportSvg}
              disabled={busy !== null}
              className="flex items-center gap-3 p-3.5 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] hover:border-[#6965db] text-left transition-colors"
            >
              <FileCode2 className="w-5 h-5 text-[#6965db] shrink-0" />
              <div>
                <div className="text-sm font-semibold">
                  {busy === "svg" ? "Rendering..." : "Vector SVG"}
                </div>
                <div className="text-xs text-[#6b7280] dark:text-[#9ca3af]">Scalable & editable</div>
              </div>
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              className="flex items-center gap-3 p-3.5 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] hover:border-[#6965db] text-left transition-colors"
            >
              <FileJson className="w-5 h-5 text-[#6965db] shrink-0" />
              <div>
                <div className="text-sm font-semibold">.diadraw</div>
                <div className="text-xs text-[#6b7280] dark:text-[#9ca3af]">Portable JSON backup</div>
              </div>
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              disabled={busy !== null}
              className="flex items-center gap-3 p-3.5 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] hover:border-[#6965db] text-left transition-colors"
            >
              <Presentation className="w-5 h-5 text-[#6965db] shrink-0" />
              <div>
                <div className="text-sm font-semibold">
                  {busy === "pdf" ? "Building PDF..." : "PDF Slide Deck"}
                </div>
                <div className="text-xs text-[#6b7280] dark:text-[#9ca3af]">From visible frames</div>
              </div>
            </button>
          </div>

          {/* Open Local File */}
          <div className="pt-2 border-t border-[#e5e7eb] dark:border-[#2e2e36] flex items-center justify-between">
            <span className="text-xs text-[#6b7280] dark:text-[#9ca3af]">
              Import an existing .diadraw or embedded PNG/SVG file
            </span>
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] hover:border-[#6965db] text-xs font-medium cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5" />
              Open File
              <input
                type="file"
                accept=".diadraw,.json,.png,.svg"
                onChange={handleLoadFile}
                className="hidden"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
