import React, { useEffect, useState } from "react";
import {
  X,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Play,
  Plus,
  ChevronLeft,
  ChevronRight,
  Download,
  Crosshair,
} from "lucide-react";
import {
  type CanvasImperativeAPI,
  convertToCanvasElements,
  exportSlidesToPdf,
} from "../lib/canvasAdapter";
import type { SlideItem } from "../types/studio";
import { ResponsiveDrawerSheet } from "./ResponsiveDrawerSheet";

interface SlidesDrawerProps {
  open: boolean;
  onClose: () => void;
  api: CanvasImperativeAPI | null;
  slides: SlideItem[];
  onUpdateSlideOrder: (nextOrder: string[]) => void;
  onToggleSlideHidden: (frameId: string) => void;
  onStartPresentation: (startIndex?: number) => void;
  sceneTitle: string;
  isDark: boolean;
  canEdit: boolean;
  onError?: (msg: string) => void;
}

export const SlidesDrawer: React.FC<SlidesDrawerProps> = ({
  open,
  onClose,
  api,
  slides,
  onUpdateSlideOrder,
  onToggleSlideHidden,
  onStartPresentation,
  sceneTitle,
  isDark,
  canEdit,
  onError,
}) => {
  const [exportingPdf, setExportingPdf] = useState(false);

  if (!open) return null;

  const moveSlide = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= slides.length) return;
    const ordered = slides.map((s) => s.frame.id);
    const [removed] = ordered.splice(index, 1);
    ordered.splice(target, 0, removed);
    onUpdateSlideOrder(ordered);
  };

  const handleAddSlideFrame = () => {
    if (!api) return;
    const existing = api.getSceneElements();
    const lastSlide = slides[slides.length - 1]?.frame;
    const x = lastSlide ? lastSlide.x + lastSlide.width + 80 : 100;
    const y = lastSlide ? lastSlide.y : 100;
    const created = convertToCanvasElements([
      {
        type: "frame",
        x,
        y,
        width: 960,
        height: 540,
        name: `Slide ${slides.length + 1}`,
        children: [],
      },
    ]);
    api.updateScene({ elements: [...existing, ...created] });
    api.scrollToContent(created, { fitToViewport: true, animate: true });
  };

  const handleExportPdf = async () => {
    if (!api || exportingPdf) return;
    setExportingPdf(true);
    try {
      await exportSlidesToPdf(
        slides,
        api.getSceneElements(),
        api.getAppState(),
        api.getFiles(),
        sceneTitle,
        isDark
      );
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Failed to export PDF deck.");
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <ResponsiveDrawerSheet
      open={open}
      onClose={onClose}
      ariaLabel="Presentation Slides"
      desktopWidthClass="md:w-[290px]"
    >
      <div className="px-4 py-3 border-b border-[#e5e7eb] dark:border-[#2e2e36] flex items-center justify-between">
        <h2 className="text-sm font-semibold">Slides ({slides.filter((s) => !s.hidden).length})</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close slides panel"
          className="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 p-1.5 inline-flex items-center justify-center rounded-md hover:bg-white dark:hover:bg-[#232329]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3 space-y-2 border-b border-[#e5e7eb] dark:border-[#2e2e36]">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onStartPresentation(0)}
            disabled={slides.filter((s) => !s.hidden).length === 0}
            className="flex-1 h-8 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#6965db] hover:bg-[#5b57d1] disabled:opacity-50 text-white text-xs font-semibold"
          >
            <Play className="w-3.5 h-3.5" />
            Present
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={exportingPdf || slides.filter((s) => !s.hidden).length === 0}
            className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329] hover:border-[#6965db] disabled:opacity-50 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            {exportingPdf ? "Exporting..." : "PDF"}
          </button>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={handleAddSlideFrame}
            className="w-full h-8 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329] hover:border-[#6965db] text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            Add 16:9 Slide Frame
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-2">
        {slides.length === 0 ? (
          <div className="p-4 rounded-lg border border-dashed border-[#e5e7eb] dark:border-[#2e2e36] text-center space-y-1.5">
            <p className="text-xs font-medium">No frames on canvas yet</p>
            <p className="text-xs text-[#6b7280] dark:text-[#9ca3af]">
              Use the Frame tool (F) or click Add Slide Frame above to build a presentation deck.
            </p>
          </div>
        ) : (
          slides.map((slide, idx) => (
            <div
              key={slide.frame.id}
              className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 transition-colors ${
                slide.hidden
                  ? "opacity-55 border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f1f3f5] dark:bg-[#121212]"
                  : "border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329]"
              }`}
            >
              <button
                type="button"
                onClick={() =>
                  api?.scrollToContent(slide.frame, { fitToViewport: true, animate: true })
                }
                className="flex-1 min-w-0 text-left flex items-center gap-2"
              >
                <span className="font-mono text-xs text-[#6b7280] w-5 shrink-0">
                  {idx + 1}.
                </span>
                <span className="text-xs font-medium truncate">{slide.title}</span>
              </button>

              <div className="flex items-center gap-0.5 shrink-0">
                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => moveSlide(idx, -1)}
                      disabled={idx === 0}
                      aria-label={`Move ${slide.title} up`}
                      className="p-1 rounded hover:bg-[#f1f3f5] dark:hover:bg-[#1b1b1f] disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveSlide(idx, 1)}
                      disabled={idx === slides.length - 1}
                      aria-label={`Move ${slide.title} down`}
                      className="p-1 rounded hover:bg-[#f1f3f5] dark:hover:bg-[#1b1b1f] disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => onToggleSlideHidden(slide.frame.id)}
                  aria-label={slide.hidden ? "Show slide in deck" : "Hide slide from deck"}
                  className="p-1 rounded hover:bg-[#f1f3f5] dark:hover:bg-[#1b1b1f]"
                >
                  {slide.hidden ? (
                    <EyeOff className="w-3.5 h-3.5 text-[#9ca3af]" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </ResponsiveDrawerSheet>
  );
};

interface PresentationOverlayProps {
  active: boolean;
  slides: SlideItem[];
  currentIndex: number;
  onChangeIndex: (idx: number) => void;
  onExit: () => void;
  api: CanvasImperativeAPI | null;
  laserActive: boolean;
  onToggleLaser: () => void;
  sceneTitle: string;
  isDark: boolean;
  onError?: (msg: string) => void;
}

export const PresentationOverlay: React.FC<PresentationOverlayProps> = ({
  active,
  slides,
  currentIndex,
  onChangeIndex,
  onExit,
  api,
  laserActive,
  onToggleLaser,
  sceneTitle,
  isDark,
  onError,
}) => {
  const [exportingPdf, setExportingPdf] = useState(false);
  const visibleSlides = slides.filter((s) => !s.hidden);
  const safeIndex =
    visibleSlides.length > 0 ? Math.min(currentIndex, visibleSlides.length - 1) : 0;
  const activeSlide = visibleSlides[safeIndex];
  const activeSlideId = activeSlide?.frame.id;

  useEffect(() => {
    if (active && visibleSlides.length > 0 && currentIndex >= visibleSlides.length) {
      onChangeIndex(visibleSlides.length - 1);
    }
  }, [active, currentIndex, visibleSlides.length, onChangeIndex]);

  useEffect(() => {
    if (!active || !api || !activeSlide) return;
    api.scrollToContent(activeSlide.frame, { fitToViewport: true, animate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, activeSlideId, api]);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onExit();
      } else if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        onChangeIndex(Math.min(visibleSlides.length - 1, safeIndex + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        onChangeIndex(Math.max(0, safeIndex - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, safeIndex, visibleSlides.length, onChangeIndex, onExit]);

  if (!active || visibleSlides.length === 0 || !activeSlide) return null;

  return (
    <div
      className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-1.5rem)] flex flex-wrap sm:flex-nowrap items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2 rounded-xl border border-[#e5e7eb] dark:border-[#2e2e36] bg-white/95 dark:bg-[#1b1b1f]/95 backdrop-blur-sm shadow-lg text-[#1b1b1f] dark:text-[#f3f4f6]"
      role="region"
      aria-label="Presentation controls"
    >
      <button
        type="button"
        onClick={() => onChangeIndex(Math.max(0, safeIndex - 1))}
        disabled={safeIndex === 0}
        aria-label="Previous slide"
        className="h-8 w-8 inline-flex items-center justify-center rounded-lg hover:bg-[#f1f3f5] dark:hover:bg-[#232329] disabled:opacity-35"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>

      <div className="px-2 text-xs font-medium flex items-center gap-2 whitespace-nowrap">
        <span className="max-w-[160px] truncate">{activeSlide.title}</span>
        <span className="font-mono text-[#6b7280] dark:text-[#9ca3af] tabular-nums">
          {safeIndex + 1} / {visibleSlides.length}
        </span>
      </div>

      <button
        type="button"
        onClick={() => onChangeIndex(Math.min(visibleSlides.length - 1, safeIndex + 1))}
        disabled={safeIndex >= visibleSlides.length - 1}
        aria-label="Next slide"
        className="h-8 w-8 inline-flex items-center justify-center rounded-lg hover:bg-[#f1f3f5] dark:hover:bg-[#232329] disabled:opacity-35"
      >
        <ChevronRight className="w-4 h-4" />
      </button>

      <div className="h-4 w-px bg-[#e5e7eb] dark:bg-[#2e2e36]" />

      <button
        type="button"
        onClick={onToggleLaser}
        aria-label="Toggle laser pointer"
        className={`h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium transition-colors ${
          laserActive
            ? "bg-red-500 text-white"
            : "hover:bg-[#f1f3f5] dark:hover:bg-[#232329]"
        }`}
      >
        <Crosshair className="w-3.5 h-3.5" />
        Laser
      </button>

      <button
        type="button"
        disabled={exportingPdf}
        onClick={async () => {
          if (!api || exportingPdf) return;
          setExportingPdf(true);
          try {
            await exportSlidesToPdf(
              slides,
              api.getSceneElements(),
              api.getAppState(),
              api.getFiles(),
              sceneTitle,
              isDark
            );
          } catch (err) {
            onError?.(err instanceof Error ? err.message : "Failed to export PDF deck.");
          } finally {
            setExportingPdf(false);
          }
        }}
        aria-label="Export PDF Deck"
        className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium hover:bg-[#f1f3f5] dark:hover:bg-[#232329] disabled:opacity-50"
      >
        <Download className="w-3.5 h-3.5" />
        {exportingPdf ? "Exporting..." : "PDF"}
      </button>

      <button
        type="button"
        onClick={onExit}
        className="h-8 px-3 rounded-lg bg-[#6965db] text-white text-xs font-semibold hover:bg-[#5b57d1]"
      >
        Exit
      </button>
    </div>
  );
};
