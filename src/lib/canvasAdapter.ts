import {
  Excalidraw as SketchCanvas,
  MainMenu,
  WelcomeScreen,
  CaptureUpdateAction,
  THEME,
  FONT_FAMILY,
  ROUNDNESS,
  reconcileElements,
  getNonDeletedElements,
  getTextFromElements,
  convertToExcalidrawElements as convertToCanvasElements,
  exportToBlob,
  exportToCanvas,
  exportToSvg,
  serializeAsJSON,
  loadFromBlob,
  loadLibraryFromBlob,
  serializeLibraryAsJSON,
  sceneCoordsToViewportCoords,
  viewportCoordsToSceneCoords,
  restoreElements,
  restoreAppState,
  restoreLibraryItems,
  mergeLibraryItems,
  hashElementsVersion,
  isInvisiblySmallElement,
  UserIdleState,
} from "@excalidraw/excalidraw";
import { filterDeletedOlderThan } from "./chunking";
import type {
  ExcalidrawElement as CanvasElement,
  ExcalidrawFrameLikeElement as CanvasFrameElement,
} from "@excalidraw/excalidraw/element/types";
import type {
  AppState as CanvasAppState,
  BinaryFileData as CanvasBinaryFileData,
  BinaryFiles as CanvasBinaryFiles,
  Collaborator as CanvasCollaborator,
  ExcalidrawImperativeAPI as CanvasImperativeAPI,
  LibraryItems as CanvasLibraryItems,
  SocketId as CanvasSocketId,
} from "@excalidraw/excalidraw/types";
import type { SlideItem } from "../types/studio";

import { isFrameElement, orderSlides } from "./slides";

export type {
  CanvasElement,
  CanvasFrameElement,
  CanvasAppState,
  CanvasBinaryFileData,
  CanvasBinaryFiles,
  CanvasCollaborator,
  CanvasImperativeAPI,
  CanvasLibraryItems,
  CanvasSocketId,
};

export async function parseMermaidToCanvas(
  definition: string,
  config?: { themeVariables?: Record<string, string> }
) {
  const { parseMermaidToExcalidraw } = await import("@excalidraw/mermaid-to-excalidraw");
  return parseMermaidToExcalidraw(definition, config);
}

export {
  SketchCanvas,
  MainMenu,
  WelcomeScreen,
  CaptureUpdateAction,
  THEME,
  FONT_FAMILY,
  ROUNDNESS,
  reconcileElements,
  getNonDeletedElements,
  getTextFromElements,
  convertToCanvasElements,
  exportToBlob,
  exportToCanvas,
  exportToSvg,
  serializeAsJSON,
  loadFromBlob,
  loadLibraryFromBlob,
  serializeLibraryAsJSON,
  sceneCoordsToViewportCoords,
  viewportCoordsToSceneCoords,
  restoreElements,
  restoreAppState,
  restoreLibraryItems,
  mergeLibraryItems,
  hashElementsVersion,
  isInvisiblySmallElement,
  UserIdleState,
  isFrameElement,
  orderSlides,
};

export {
  isUnnormalizedLinearElement,
  normalizeLinearElement,
  normalizeLinearElements,
} from "./linearNormalization";

/**
 * Excludes invisibly small elements and soft-deleted tombstones older than 24 hours.
 */
export function getSyncableElements(
  elements: readonly CanvasElement[]
): CanvasElement[] {
  const withoutOldDeleted = filterDeletedOlderThan(elements);
  return withoutOldDeleted.filter((el) => el.isDeleted || !isInvisiblySmallElement(el));
}

export function extractSearchText(elements: readonly CanvasElement[], title: string): string {
  const active = getNonDeletedElements(elements);
  const text = getTextFromElements(active);
  return `${title} ${text}`.trim().slice(0, 4000);
}

export async function generateThumbnailSvg(
  elements: readonly CanvasElement[],
  appState: Partial<CanvasAppState>,
  files: CanvasBinaryFiles,
  isDark: boolean
): Promise<string> {
  const active = getNonDeletedElements(elements);
  if (active.length === 0) return "";
  try {
    const svg = await exportToSvg({
      elements: active,
      appState: {
        ...appState,
        exportBackground: true,
        exportWithDarkMode: isDark,
        viewBackgroundColor: appState.viewBackgroundColor || (isDark ? "#121212" : "#ffffff"),
      },
      files,
      exportPadding: 16,
    });
    svg.setAttribute("width", "100%");
    svg.setAttribute("height", "100%");
    svg.style.maxWidth = "100%";
    svg.style.maxHeight = "100%";
    const serialized = new XMLSerializer().serializeToString(svg);
    if (serialized.length > 48_000) {
      return "";
    }
    return serialized;
  } catch {
    return "";
  }
}

export async function exportSlidesToPdf(
  slides: SlideItem[],
  elements: readonly CanvasElement[],
  appState: Partial<CanvasAppState>,
  files: CanvasBinaryFiles,
  deckTitle: string,
  isDark: boolean
): Promise<void> {
  const visibleSlides = slides.filter((s) => !s.hidden);
  if (visibleSlides.length === 0) {
    throw new Error("Add at least one visible Frame to export a PDF slide deck.");
  }

  const { jsPDF } = await import("jspdf");
  const activeElements = getNonDeletedElements(elements);
  let pdf: InstanceType<typeof jsPDF> | null = null;

  for (let i = 0; i < visibleSlides.length; i++) {
    const { frame } = visibleSlides[i];
    const frameElements = activeElements.filter(
      (el) => el.id === frame.id || el.frameId === frame.id
    );
    const canvas = await exportToCanvas({
      elements: frameElements.length > 0 ? frameElements : [frame],
      appState: {
        ...appState,
        exportBackground: true,
        exportWithDarkMode: isDark,
        viewBackgroundColor: appState.viewBackgroundColor || (isDark ? "#121212" : "#ffffff"),
        frameRendering: { enabled: true, name: false, outline: false, clip: true },
      },
      files,
      exportPadding: 12,
      maxWidthOrHeight: 1920,
    });

    const w = Math.max(canvas.width, 640);
    const h = Math.max(canvas.height, 360);
    const orientation = w >= h ? "landscape" : "portrait";

    if (!pdf) {
      pdf = new jsPDF({
        orientation,
        unit: "px",
        format: [w, h],
        hotfixes: ["px_scaling"],
      });
    } else {
      pdf.addPage([w, h], orientation);
    }

    const imgData = canvas.toDataURL("image/png");
    pdf.addImage(imgData, "PNG", 0, 0, w, h);
  }

  if (pdf) {
    const safeName = (deckTitle || "diadraw-slides").replace(/[^a-zA-Z0-9-_]+/g, "-");
    pdf.save(`${safeName}.pdf`);
  }
}
