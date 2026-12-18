import React, { useState } from "react";
import type { User } from "firebase/auth";
import {
  Folder as FolderIcon,
  FolderPlus,
  Plus,
  Search,
  Star,
  Trash2,
  LogIn,
  LogOut,
  Users,
  FilePlus2,
  HardDrive,
  UploadCloud,
  X,
} from "lucide-react";
import type { Folder, SceneMeta, TeamRole } from "../types/studio";
import type { UserMembershipEntry } from "../lib/cloudWorkspace";

interface WorkspaceSidebarProps {
  open: boolean;
  onClose?: () => void;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
  memberships: UserMembershipEntry[];
  activeTeamId: string | null;
  activeTeamRole: TeamRole;
  onSelectTeam: (teamId: string) => void;
  onCreateTeam: (name: string) => Promise<void>;
  folders: Folder[];
  scenes: SceneMeta[];
  starredIds: Set<string>;
  activeSceneId: string;
  onSelectScene: (sceneId: string) => void;
  onSelectScratchpad: () => void;
  onCreateScene: (folderId: string | null) => Promise<void>;
  onDeleteScene: (sceneId: string) => Promise<void>;
  onToggleStar: (sceneId: string) => Promise<void>;
  onCreateFolder: (name: string) => Promise<void>;
  onDeleteFolder: (folderId: string) => Promise<void>;
  onMoveSceneToFolder: (sceneId: string, folderId: string | null) => Promise<void>;
  hasScratchpadToMigrate: boolean;
  onMigrateScratchpad: () => Promise<void>;
  loadingWorkspace: boolean;
}

type SmartFilter = "all" | "starred" | "recent";

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = ({
  open,
  onClose,
  user,
  onSignIn,
  onSignOut,
  memberships,
  activeTeamId,
  activeTeamRole,
  onSelectTeam,
  onCreateTeam,
  folders,
  scenes,
  starredIds,
  activeSceneId,
  onSelectScene,
  onSelectScratchpad,
  onCreateScene,
  onDeleteScene,
  onToggleStar,
  onCreateFolder,
  onDeleteFolder,
  onMoveSceneToFolder,
  hasScratchpadToMigrate,
  onMigrateScratchpad,
  loadingWorkspace,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [smartFilter, setSmartFilter] = useState<SmartFilter>("all");
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [showFolderInput, setShowFolderInput] = useState(false);
  const [showTeamInput, setShowTeamInput] = useState(false);
  const [newTeamName, setNewTeamName] = useState("");

  if (!open) return null;

  const canEdit = activeTeamRole === "owner" || activeTeamRole === "editor";

  const baseFilteredScenes = scenes.filter((scene) => {
    if (selectedFolderId && scene.folderId !== selectedFolderId) return false;
    if (smartFilter === "starred" && !starredIds.has(scene.id)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchesTitle = scene.title.toLowerCase().includes(q);
      const matchesContent = scene.searchText.toLowerCase().includes(q);
      if (!matchesTitle && !matchesContent) return false;
    }
    return true;
  });

  const filteredScenes =
    smartFilter === "recent" && !selectedFolderId
      ? [...baseFilteredScenes]
          .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0))
          .slice(0, 8)
      : baseFilteredScenes;

  const handleAddFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    try {
      await onCreateFolder(newFolderName.trim());
      setNewFolderName("");
      setShowFolderInput(false);
    } catch {
      // Error toast handled by parent
    }
  };

  const handleAddTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeamName.trim()) return;
    try {
      await onCreateTeam(newTeamName.trim());
      setNewTeamName("");
      setShowTeamInput(false);
    } catch {
      // Error toast handled by parent
    }
  };

  const formatTime = (ms?: number) => {
    if (!ms) return "Just now";
    const diffMin = Math.floor((Date.now() - ms) / 60_000);
    if (diffMin < 1) return "Just now";
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return new Date(ms).toLocaleDateString();
  };

  return (
    <>
      {onClose && (
        <div
          className="fixed inset-0 z-30 bg-black/45 backdrop-blur-[1px] md:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        aria-label="Workspace Explorer"
        className="fixed inset-y-0 left-0 z-40 w-[min(86vw,310px)] md:static md:inset-auto md:z-20 md:w-[260px] shrink-0 h-full flex flex-col border-r border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#1b1b1f] text-[#1b1b1f] dark:text-[#f3f4f6] overflow-hidden select-none shadow-2xl md:shadow-none pt-[env(safe-area-inset-top)] md:pt-0 pb-[env(safe-area-inset-bottom)] md:pb-0 pl-[env(safe-area-inset-left)] md:pl-0"
      >
        {onClose && (
          <div className="md:hidden px-3 py-2 border-b border-[#e5e7eb] dark:border-[#2e2e36] flex items-center justify-between">
            <span className="text-sm font-semibold">Workspace</span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close workspace drawer"
              className="min-h-[44px] min-w-[44px] -mr-1.5 inline-flex items-center justify-center rounded-lg hover:bg-white dark:hover:bg-[#232329]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      {/* Account & Team Switcher */}
      <div className="p-3 border-b border-[#e5e7eb] dark:border-[#2e2e36] space-y-2.5">
        {user ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || "User avatar"}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-full object-cover shrink-0 border border-[#e5e7eb] dark:border-[#2e2e36]"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-[#6965db] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                    {(user.displayName || "U")[0].toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">
                    {user.displayName || "Creator"}
                  </div>
                  <div className="text-[11px] text-[#6b7280] dark:text-[#9ca3af] truncate">
                    Role · {activeTeamRole}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                aria-label="Sign out"
                className="h-7 w-7 inline-flex items-center justify-center rounded-md hover:bg-white dark:hover:bg-[#232329] text-[#6b7280] hover:text-[#1b1b1f] dark:hover:text-[#f3f4f6] transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <select
                  value={activeTeamId || ""}
                  onChange={(e) => onSelectTeam(e.target.value)}
                  aria-label="Active team workspace"
                  className="w-full h-8 pl-2.5 pr-6 text-xs font-medium rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329] truncate outline-none focus:border-[#6965db]"
                >
                  {memberships.map((m) => (
                    <option key={m.teamId} value={m.teamId}>
                      {m.teamName} ({m.role})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setShowTeamInput((v) => !v)}
                title="Create new team"
                aria-label="Create new team"
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329] hover:border-[#6965db] transition-colors shrink-0"
              >
                <Users className="w-3.5 h-3.5" />
              </button>
            </div>

            {showTeamInput && (
              <form onSubmit={handleAddTeam} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newTeamName}
                  onChange={(e) => setNewTeamName(e.target.value)}
                  placeholder="Team name..."
                  maxLength={80}
                  className="flex-1 h-7 px-2 text-xs rounded-md border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#121212] outline-none focus:border-[#6965db]"
                />
                <button
                  type="submit"
                  className="h-7 px-2.5 text-xs font-medium rounded-md bg-[#6965db] text-white hover:bg-[#5b57d1]"
                >
                  Create
                </button>
              </form>
            )}

            {hasScratchpadToMigrate && canEdit && (
              <button
                type="button"
                onClick={onMigrateScratchpad}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 text-xs font-medium rounded-lg border border-[#6965db]/40 bg-[#6965db]/10 text-[#6965db] dark:text-[#8b87ff] hover:bg-[#6965db]/15 transition-colors"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                Save Guest Sketch to Cloud
              </button>
            )}
          </>
        ) : (
          <div className="space-y-2">
            <div className="text-xs text-[#6b7280] dark:text-[#9ca3af] leading-relaxed">
              Sketch offline with automatic browser saves. Sign in to sync cloud folders, teams, and AI tools.
            </div>
            <button
              type="button"
              onClick={onSignIn}
              className="w-full min-h-[44px] md:min-h-0 md:h-9 inline-flex items-center justify-center gap-2 rounded-lg bg-[#6965db] hover:bg-[#5b57d1] text-white text-xs font-semibold transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign in with Google
            </button>
          </div>
        )}
      </div>

      {/* Scratchpad & Cloud Views */}
      <div className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-4">
        {/* Local Scratchpad entry */}
        <div className="space-y-1">
          <button
            type="button"
            onClick={onSelectScratchpad}
            className={`w-full min-h-[44px] md:min-h-0 flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
              activeSceneId === "guest-scratchpad"
                ? "bg-[#6965db]/12 text-[#6965db] dark:text-[#8b87ff]"
                : "hover:bg-white dark:hover:bg-[#232329]"
            }`}
          >
            <span className="flex items-center gap-2 truncate">
              <HardDrive className="w-3.5 h-3.5 shrink-0" />
              Local Scratchpad
            </span>
            <span className="text-[11px] text-[#6b7280] dark:text-[#9ca3af]">Offline</span>
          </button>
        </div>

        {user && (
          <>
            {/* Search & New Scene */}
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#9ca3af] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search scenes & text..."
                  aria-label="Search scenes and diagram text"
                  className="w-full h-10 md:h-8 pl-8 pr-2.5 text-base md:text-xs rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329] outline-none focus:border-[#6965db]"
                />
              </div>

              {canEdit && (
                <button
                  type="button"
                  onClick={() => onCreateScene(selectedFolderId)}
                  className="w-full min-h-[44px] md:min-h-0 md:h-8 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329] hover:border-[#6965db] text-xs font-medium transition-colors"
                >
                  <FilePlus2 className="w-3.5 h-3.5 text-[#6965db] dark:text-[#8b87ff]" />
                  New Cloud Scene
                </button>
              )}
            </div>

            {/* Smart Filters */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#f1f3f5] dark:bg-[#232329]">
              {(["all", "starred", "recent"] as SmartFilter[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setSmartFilter(tab);
                    if (tab !== "all") setSelectedFolderId(null);
                  }}
                  className={`flex-1 py-1 text-[11px] font-medium rounded-md capitalize transition-colors ${
                    smartFilter === tab && !selectedFolderId
                      ? "bg-white dark:bg-[#1b1b1f] text-[#1b1b1f] dark:text-[#f3f4f6] shadow-xs"
                      : "text-[#6b7280] dark:text-[#9ca3af] hover:text-[#1b1b1f] dark:hover:text-[#f3f4f6]"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {/* Folders */}
            <div className="space-y-1">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-semibold text-[#6b7280] dark:text-[#9ca3af]">
                  Folders
                </span>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setShowFolderInput((v) => !v)}
                    aria-label="New folder"
                    className="p-1 rounded hover:bg-white dark:hover:bg-[#232329] text-[#6b7280]"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {showFolderInput && (
                <form onSubmit={handleAddFolder} className="flex items-center gap-1.5 py-1">
                  <input
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="Folder name..."
                    maxLength={80}
                    className="flex-1 h-7 px-2 text-xs rounded-md border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#121212] outline-none focus:border-[#6965db]"
                  />
                  <button
                    type="submit"
                    aria-label="Create folder"
                    className="h-7 px-2 rounded-md bg-[#6965db] text-white text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => setSelectedFolderId(null)}
                className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md text-xs transition-colors ${
                  selectedFolderId === null
                    ? "bg-white dark:bg-[#232329] font-medium"
                    : "text-[#6b7280] dark:text-[#9ca3af] hover:bg-white/60 dark:hover:bg-[#232329]/60"
                }`}
              >
                <span className="flex items-center gap-2">
                  <FolderIcon className="w-3.5 h-3.5" />
                  All Team Scenes
                </span>
                <span className="font-mono text-[11px]">{scenes.length}</span>
              </button>

              {folders.map((folder) => {
                const count = scenes.filter((s) => s.folderId === folder.id).length;
                return (
                  <div
                    key={folder.id}
                    className={`group flex items-center justify-between px-2 py-1.5 rounded-md text-xs transition-colors ${
                      selectedFolderId === folder.id
                        ? "bg-white dark:bg-[#232329] font-medium"
                        : "text-[#6b7280] dark:text-[#9ca3af] hover:bg-white/60 dark:hover:bg-[#232329]/60"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFolderId(folder.id);
                        setSmartFilter("all");
                      }}
                      className="flex-1 flex items-center gap-2 min-w-0 text-left"
                    >
                      <FolderIcon className="w-3.5 h-3.5 shrink-0" style={{ color: folder.color }} />
                      <span className="truncate">{folder.name}</span>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="font-mono text-[11px]">{count}</span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => onDeleteFolder(folder.id)}
                          aria-label={`Delete folder ${folder.name}`}
                          className="opacity-0 group-hover:opacity-100 p-0.5 hover:text-red-500 transition-opacity"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Scene List */}
            <div className="space-y-2">
              <div className="px-1 text-[11px] font-semibold text-[#6b7280] dark:text-[#9ca3af]">
                Scenes
              </div>

              {loadingWorkspace ? (
                <div className="space-y-2">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-20 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-white/50 dark:bg-[#232329]/50 animate-pulse"
                    />
                  ))}
                </div>
              ) : filteredScenes.length === 0 ? (
                <div className="p-4 rounded-lg border border-dashed border-[#e5e7eb] dark:border-[#2e2e36] text-center space-y-2">
                  <p className="text-xs text-[#6b7280] dark:text-[#9ca3af]">
                    {searchQuery ? "No scenes match your search." : "No cloud scenes in this view yet."}
                  </p>
                  {canEdit && !searchQuery && (
                    <button
                      type="button"
                      onClick={() => onCreateScene(selectedFolderId)}
                      className="text-xs font-medium text-[#6965db] dark:text-[#8b87ff] hover:underline"
                    >
                      Create first scene
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredScenes.map((scene) => {
                    const isActive = activeSceneId === scene.id;
                    const isStarred = starredIds.has(scene.id);
                    return (
                      <div
                        key={scene.id}
                        className={`group rounded-lg border transition-colors overflow-hidden ${
                          isActive
                            ? "border-[#6965db] bg-white dark:bg-[#232329]"
                            : "border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329]/70 hover:border-[#6965db]/60"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectScene(scene.id)}
                          className="w-full text-left block"
                        >
                          {scene.thumbnailSvg ? (
                            <div className="h-20 w-full bg-white dark:bg-[#121212] border-b border-[#e5e7eb] dark:border-[#2e2e36] p-1.5 flex items-center justify-center overflow-hidden">
                              <img
                                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(scene.thumbnailSvg)}`}
                                alt={`${scene.title} thumbnail`}
                                loading="lazy"
                                className="max-h-full max-w-full object-contain"
                              />
                            </div>
                          ) : (
                            <div className="h-14 w-full bg-[#f1f3f5] dark:bg-[#121212] border-b border-[#e5e7eb] dark:border-[#2e2e36] flex items-center justify-center text-[11px] text-[#9ca3af]">
                              Empty canvas
                            </div>
                          )}
                          <div className="p-2 pb-1">
                            <div className="text-xs font-semibold truncate">{scene.title}</div>
                            <div className="text-[11px] text-[#6b7280] dark:text-[#9ca3af] flex items-center gap-1.5 mt-0.5">
                              <span>{formatTime(scene.updatedAtMs)}</span>
                              {scene.slideOrder.length > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{scene.slideOrder.length} slides</span>
                                </>
                              )}
                            </div>
                          </div>
                        </button>

                        <div className="px-2 pb-2 pt-1 flex items-center justify-between gap-1">
                          {canEdit && folders.length > 0 ? (
                            <select
                              value={scene.folderId || ""}
                              onChange={(e) =>
                                onMoveSceneToFolder(scene.id, e.target.value || null)
                              }
                              aria-label={`Move ${scene.title} to folder`}
                              className="h-6 text-[11px] rounded border border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#1b1b1f] px-1 max-w-[130px] truncate outline-none"
                            >
                              <option value="">No folder</option>
                              {folders.map((f) => (
                                <option key={f.id} value={f.id}>
                                  {f.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span />
                          )}

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onToggleStar(scene.id)}
                              aria-label={isStarred ? "Unstar scene" : "Star scene"}
                              className={`p-1 rounded hover:bg-[#f1f3f5] dark:hover:bg-[#1b1b1f] ${
                                isStarred ? "text-amber-500" : "text-[#9ca3af]"
                              }`}
                            >
                              <Star className="w-3.5 h-3.5" fill={isStarred ? "currentColor" : "none"} />
                            </button>

                            {(activeTeamRole === "owner" ||
                              (canEdit && scene.ownerId === user.uid)) && (
                              <button
                                type="button"
                                onClick={() => onDeleteScene(scene.id)}
                                aria-label={`Delete ${scene.title}`}
                                className="p-1 rounded text-[#9ca3af] hover:text-red-500 hover:bg-[#f1f3f5] dark:hover:bg-[#1b1b1f]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
      </aside>
    </>
  );
};
