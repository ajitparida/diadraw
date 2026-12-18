import React, { useState, useEffect } from "react";
import {
  PanelLeft,
  Sparkles,
  Shapes,
  Presentation,
  History,
  MessageSquare,
  Download,
  Share2,
  Sun,
  Moon,
  Monitor,
  HelpCircle,
  Play,
  Lock,
  MoreHorizontal,
  X,
} from "lucide-react";
import type { ActivePanel, ThemePreference } from "../types/studio";
import { PWAInstallButton } from "./PWAInstallUI";

interface TopStudioBarProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  teamName: string;
  sceneTitle: string;
  onRenameScene: (title: string) => void;
  canEdit: boolean;
  saveStatus: "saved" | "saving" | "local" | "offline" | "readonly";
  activePanel: ActivePanel;
  onTogglePanel: (panel: ActivePanel) => void;
  onStartPresentation: () => void;
  slideCount: number;
  isRoomActive: boolean;
  roomPeerCount: number;
  themePreference: ThemePreference;
  onCycleTheme: () => void;
  unresolvedCommentCount: number;
}

export const TopStudioBar: React.FC<TopStudioBarProps> = ({
  sidebarOpen,
  onToggleSidebar,
  teamName,
  sceneTitle,
  onRenameScene,
  canEdit,
  saveStatus,
  activePanel,
  onTogglePanel,
  onStartPresentation,
  slideCount,
  isRoomActive,
  roomPeerCount,
  themePreference,
  onCycleTheme,
  unresolvedCommentCount,
}) => {
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(sceneTitle);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);

  useEffect(() => {
    setDraftTitle(sceneTitle);
  }, [sceneTitle]);

  const commitTitle = () => {
    setEditingTitle(false);
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== sceneTitle) {
      onRenameScene(trimmed);
    } else {
      setDraftTitle(sceneTitle);
    }
  };

  const saveLabel =
    saveStatus === "saving"
      ? "Saving..."
      : saveStatus === "saved"
        ? "Synced"
        : saveStatus === "offline"
          ? "Offline (Queued)"
          : saveStatus === "readonly"
            ? "Read-only"
            : "Saved locally";

  const ThemeIcon =
    themePreference === "light" ? Sun : themePreference === "dark" ? Moon : Monitor;
  const themeLabel =
    themePreference === "light"
      ? "Theme: Light"
      : themePreference === "dark"
        ? "Theme: Dark"
        : "Theme: System";

  const selectMobileTool = (panel: ActivePanel) => {
    setMobileToolsOpen(false);
    onTogglePanel(activePanel === panel ? "none" : panel);
  };

  return (
    <>
      <header className="min-h-12 pt-[env(safe-area-inset-top)] w-full shrink-0 flex items-center justify-between gap-2 md:gap-4 px-2 md:px-3 border-b border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#1b1b1f] text-[#1b1b1f] dark:text-[#f3f4f6] select-none z-30">
        {/* Left zone: Sidebar toggle + Brand + Breadcrumb & Editable Title */}
        <div className="flex items-center gap-1.5 md:gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={sidebarOpen ? "Collapse workspace sidebar" : "Expand workspace sidebar"}
            className="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 md:h-8 md:w-8 inline-flex items-center justify-center rounded-lg border border-transparent hover:border-[#e5e7eb] dark:hover:border-[#2e2e36] hover:bg-white dark:hover:bg-[#232329] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[#6965db]"
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="text-[#6965db] dark:text-[#8b87ff]"
            >
              <path
                d="M4.5 16.5C4.5 11.2 8.2 5.5 14 5.5C17.8 5.5 19.5 8 19.5 11.2C19.5 15.2 15.2 18.8 10.5 18.8C7.2 18.8 4.5 17.8 4.5 16.5Z"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M9 13.5L15.5 8.5M12 15L16.5 11.5"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            </svg>
            <span className="text-sm font-semibold tracking-tight whitespace-nowrap shrink-0 hidden lg:inline">
              DiaDraw Studio
            </span>
          </div>

          <span className="text-[#9ca3af] hidden xl:inline shrink-0" aria-hidden="true">
            /
          </span>

          <span className="text-xs text-[#6b7280] dark:text-[#9ca3af] truncate max-w-[140px] hidden xl:inline shrink-0">
            {teamName}
          </span>

          <span className="text-[#9ca3af] hidden lg:inline shrink-0" aria-hidden="true">
            /
          </span>

          {editingTitle && canEdit ? (
            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitTitle();
                if (e.key === "Escape") {
                  setDraftTitle(sceneTitle);
                  setEditingTitle(false);
                }
              }}
              autoFocus
              maxLength={140}
              aria-label="Scene title"
              className="h-9 md:h-7 px-2 text-base md:text-sm font-medium rounded-md border border-[#6965db] bg-white dark:bg-[#121212] text-[#1b1b1f] dark:text-[#f3f4f6] outline-none min-w-[90px] max-w-[240px] flex-1"
            />
          ) : (
            <button
              type="button"
              onClick={() => canEdit && setEditingTitle(true)}
              title={canEdit ? `${sceneTitle} — tap to rename` : sceneTitle}
              className="min-h-[40px] md:min-h-0 md:h-7 px-1.5 md:px-2 rounded-md text-sm font-medium truncate min-w-[64px] max-w-[180px] sm:max-w-[240px] hover:bg-white dark:hover:bg-[#232329] transition-colors text-left"
            >
              {sceneTitle}
            </button>
          )}

          <span className="text-xs text-[#6b7280] dark:text-[#9ca3af] whitespace-nowrap shrink-0 hidden 2xl:inline">
            · {saveLabel}
          </span>

          {isRoomActive && (
            <span className="hidden lg:inline-flex items-center gap-1 text-xs font-medium text-[#6965db] dark:text-[#8b87ff] whitespace-nowrap shrink-0">
              <Lock className="w-3 h-3" />
              Live E2EE ({roomPeerCount})
            </span>
          )}
        </div>

        {/* Mobile Right Zone: Primary Share + More Tools sheet trigger */}
        <div className="flex md:hidden items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onTogglePanel(activePanel === "share" ? "none" : "share")}
            className="min-h-[40px] px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 bg-[#6965db] hover:bg-[#5b57d1] text-white transition-colors focus-visible:outline-2 focus-visible:outline-[#6965db]"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileToolsOpen(true)}
            aria-label="Open studio tools menu"
            className="relative min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329] hover:border-[#6965db] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[#6965db]"
          >
            <MoreHorizontal className="w-4 h-4" />
            {unresolvedCommentCount > 0 && (
              <span className="sr-only">{unresolvedCommentCount} open comments</span>
            )}
          </button>
        </div>

        {/* Desktop Right Zone: Single-line tool & studio actions */}
        <div className="hidden md:flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onTogglePanel(activePanel === "ai" ? "none" : "ai")}
            className={`h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors focus-visible:outline-2 focus-visible:outline-[#6965db] ${
              activePanel === "ai"
                ? "bg-[#6965db] text-white border-[#6965db]"
                : "bg-white dark:bg-[#232329] border-[#e5e7eb] dark:border-[#2e2e36] hover:border-[#6965db]"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">AI Studio</span>
          </button>

          <button
            type="button"
            onClick={() => onTogglePanel(activePanel === "libraries" ? "none" : "libraries")}
            aria-label="Shape Libraries"
            className={`h-8 px-2 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors focus-visible:outline-2 focus-visible:outline-[#6965db] ${
              activePanel === "libraries"
                ? "bg-[#6965db] text-white border-[#6965db]"
                : "bg-white dark:bg-[#232329] border-[#e5e7eb] dark:border-[#2e2e36] hover:border-[#6965db]"
            }`}
          >
            <Shapes className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Libraries</span>
          </button>

          <button
            type="button"
            onClick={() => onTogglePanel(activePanel === "slides" ? "none" : "slides")}
            aria-label="Slides Panel"
            className={`h-8 px-2 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors focus-visible:outline-2 focus-visible:outline-[#6965db] ${
              activePanel === "slides"
                ? "bg-[#6965db] text-white border-[#6965db]"
                : "bg-white dark:bg-[#232329] border-[#e5e7eb] dark:border-[#2e2e36] hover:border-[#6965db]"
            }`}
          >
            <Presentation className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Slides</span>
            {slideCount > 0 && (
              <span className="font-mono text-[11px] opacity-80">{slideCount}</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onTogglePanel(activePanel === "history" ? "none" : "history")}
            aria-label="Version History"
            className={`h-8 px-2 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors focus-visible:outline-2 focus-visible:outline-[#6965db] ${
              activePanel === "history"
                ? "bg-[#6965db] text-white border-[#6965db]"
                : "bg-white dark:bg-[#232329] border-[#e5e7eb] dark:border-[#2e2e36] hover:border-[#6965db]"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden 2xl:inline">History</span>
          </button>

          <button
            type="button"
            onClick={() => onTogglePanel(activePanel === "comments" ? "none" : "comments")}
            aria-label="Canvas Comments"
            className={`h-8 px-2 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors focus-visible:outline-2 focus-visible:outline-[#6965db] ${
              activePanel === "comments"
                ? "bg-[#6965db] text-white border-[#6965db]"
                : "bg-white dark:bg-[#232329] border-[#e5e7eb] dark:border-[#2e2e36] hover:border-[#6965db]"
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            {unresolvedCommentCount > 0 && (
              <span className="font-mono text-[11px]">{unresolvedCommentCount}</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onTogglePanel(activePanel === "export" ? "none" : "export")}
            aria-label="Export Scene"
            className={`h-8 px-2 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors focus-visible:outline-2 focus-visible:outline-[#6965db] ${
              activePanel === "export"
                ? "bg-[#6965db] text-white border-[#6965db]"
                : "bg-white dark:bg-[#232329] border-[#e5e7eb] dark:border-[#2e2e36] hover:border-[#6965db]"
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Export</span>
          </button>

          <button
            type="button"
            onClick={onStartPresentation}
            aria-label="Present Slides"
            className="h-8 px-2 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329] hover:border-[#6965db] transition-colors focus-visible:outline-2 focus-visible:outline-[#6965db]"
          >
            <Play className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Present</span>
          </button>

          <PWAInstallButton variant="header" />

          <button
            type="button"
            onClick={() => onTogglePanel(activePanel === "share" ? "none" : "share")}
            className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 bg-[#6965db] hover:bg-[#5b57d1] text-white transition-colors focus-visible:outline-2 focus-visible:outline-[#6965db]"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share</span>
          </button>

          <button
            type="button"
            onClick={onCycleTheme}
            title={`${themeLabel} (click to switch)`}
            aria-label={`Switch theme, current: ${themePreference}`}
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-transparent hover:border-[#e5e7eb] dark:hover:border-[#2e2e36] hover:bg-white dark:hover:bg-[#232329] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[#6965db]"
          >
            <ThemeIcon className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onTogglePanel(activePanel === "about" ? "none" : "about")}
            aria-label="About and Licenses"
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-transparent hover:border-[#e5e7eb] dark:hover:border-[#2e2e36] hover:bg-white dark:hover:bg-[#232329] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[#6965db]"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Mobile Tools Action Bottom Sheet */}
      {mobileToolsOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-black/45 backdrop-blur-[1px] flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="Studio tools"
          onClick={() => setMobileToolsOpen(false)}
        >
          <div
            className="w-full max-h-[85dvh] flex flex-col rounded-t-2xl border-t border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#1b1b1f] text-[#1b1b1f] dark:text-[#f3f4f6] shadow-2xl pb-[calc(1rem+env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pt-2.5 pb-1 flex justify-center">
              <div className="w-10 h-1 rounded-full bg-[#d1d5db] dark:bg-[#3f3f46]" />
            </div>

            <div className="px-4 py-2 border-b border-[#e5e7eb] dark:border-[#2e2e36] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">Studio Tools</div>
                <div className="text-xs text-[#6b7280] dark:text-[#9ca3af] truncate">
                  {teamName} · {saveLabel}
                  {isRoomActive ? ` · Live (${roomPeerCount})` : ""}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileToolsOpen(false)}
                aria-label="Close studio tools"
                className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-lg hover:bg-white dark:hover:bg-[#232329]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto overscroll-contain p-4 space-y-3">
              <PWAInstallButton
                variant="menu-item"
                onInstalledOrAction={() => setMobileToolsOpen(false)}
              />

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => selectMobileTool("ai")}
                  className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 text-xs font-medium whitespace-nowrap ${
                    activePanel === "ai"
                      ? "bg-[#6965db] text-white border-[#6965db]"
                      : "bg-white dark:bg-[#232329] border-[#e5e7eb] dark:border-[#2e2e36]"
                  }`}
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>AI Studio</span>
                </button>

                <button
                  type="button"
                  onClick={() => selectMobileTool("libraries")}
                  className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 text-xs font-medium whitespace-nowrap ${
                    activePanel === "libraries"
                      ? "bg-[#6965db] text-white border-[#6965db]"
                      : "bg-white dark:bg-[#232329] border-[#e5e7eb] dark:border-[#2e2e36]"
                  }`}
                >
                  <Shapes className="w-4 h-4 shrink-0" />
                  <span>Libraries</span>
                </button>

                <button
                  type="button"
                  onClick={() => selectMobileTool("slides")}
                  className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 text-xs font-medium whitespace-nowrap ${
                    activePanel === "slides"
                      ? "bg-[#6965db] text-white border-[#6965db]"
                      : "bg-white dark:bg-[#232329] border-[#e5e7eb] dark:border-[#2e2e36]"
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Presentation className="w-4 h-4 shrink-0" />
                    <span>Slides</span>
                  </span>
                  {slideCount > 0 && <span className="font-mono text-[11px]">{slideCount}</span>}
                </button>

                <button
                  type="button"
                  onClick={() => selectMobileTool("comments")}
                  className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 text-xs font-medium whitespace-nowrap ${
                    activePanel === "comments"
                      ? "bg-[#6965db] text-white border-[#6965db]"
                      : "bg-white dark:bg-[#232329] border-[#e5e7eb] dark:border-[#2e2e36]"
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <MessageSquare className="w-4 h-4 shrink-0" />
                    <span>Comments</span>
                  </span>
                  {unresolvedCommentCount > 0 && (
                    <span className="font-mono text-[11px]">{unresolvedCommentCount}</span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => selectMobileTool("history")}
                  className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 text-xs font-medium whitespace-nowrap ${
                    activePanel === "history"
                      ? "bg-[#6965db] text-white border-[#6965db]"
                      : "bg-white dark:bg-[#232329] border-[#e5e7eb] dark:border-[#2e2e36]"
                  }`}
                >
                  <History className="w-4 h-4 shrink-0" />
                  <span>History</span>
                </button>

                <button
                  type="button"
                  onClick={() => selectMobileTool("export")}
                  className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 text-xs font-medium whitespace-nowrap ${
                    activePanel === "export"
                      ? "bg-[#6965db] text-white border-[#6965db]"
                      : "bg-white dark:bg-[#232329] border-[#e5e7eb] dark:border-[#2e2e36]"
                  }`}
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Export</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMobileToolsOpen(false);
                    onStartPresentation();
                  }}
                  className="min-h-[48px] px-3 py-2.5 rounded-xl border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329] text-left flex items-center gap-2.5 text-xs font-medium whitespace-nowrap"
                >
                  <Play className="w-4 h-4 shrink-0" />
                  <span>Present</span>
                </button>

                <button
                  type="button"
                  onClick={onCycleTheme}
                  className="min-h-[48px] px-3 py-2.5 rounded-xl border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329] text-left flex items-center gap-2.5 text-xs font-medium whitespace-nowrap"
                >
                  <ThemeIcon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{themeLabel}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => selectMobileTool("about")}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329] flex items-center gap-2.5 text-xs font-medium"
              >
                <HelpCircle className="w-4 h-4 shrink-0 text-[#6b7280]" />
                <span>About, Privacy & Open-Source Licenses</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
