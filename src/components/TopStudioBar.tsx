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
} from "lucide-react";
import type { ActivePanel, ThemePreference } from "../types/studio";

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

  return (
    <header className="h-12 w-full shrink-0 flex items-center justify-between gap-4 px-3 border-b border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#1b1b1f] text-[#1b1b1f] dark:text-[#f3f4f6] select-none z-30">
      {/* Left zone: Sidebar toggle + Brand + Breadcrumb & Editable Title */}
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={sidebarOpen ? "Collapse workspace sidebar" : "Expand workspace sidebar"}
          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-transparent hover:border-[#e5e7eb] dark:hover:border-[#2e2e36] hover:bg-white dark:hover:bg-[#232329] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[#6965db]"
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
            className="h-7 px-2 text-sm font-medium rounded-md border border-[#6965db] bg-white dark:bg-[#121212] text-[#1b1b1f] dark:text-[#f3f4f6] outline-none min-w-[120px] max-w-[240px] flex-1"
          />
        ) : (
          <button
            type="button"
            onClick={() => canEdit && setEditingTitle(true)}
            title={canEdit ? `${sceneTitle} — click to rename` : sceneTitle}
            className="h-7 px-2 rounded-md text-sm font-medium truncate min-w-[96px] max-w-[240px] hover:bg-white dark:hover:bg-[#232329] transition-colors text-left"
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

      {/* Right zone: Single-line tool & studio actions */}
      <div className="flex items-center gap-1 shrink-0">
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
          <span className="hidden md:inline">Present</span>
        </button>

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
          title={`Theme: ${themePreference} (click to switch)`}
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
  );
};
