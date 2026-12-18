import React, { useState } from "react";
import type { User } from "firebase/auth";
import { X, Shapes, Plus, Upload, Cloud, Check } from "lucide-react";
import { BUILT_IN_SHAPE_KITS } from "../data/builtInLibraries";
import {
  type CanvasImperativeAPI,
  loadLibraryFromBlob,
  normalizeLinearElements,
} from "../lib/canvasAdapter";
import type { TeamLibrary } from "../types/studio";
import { ResponsiveDrawerSheet } from "./ResponsiveDrawerSheet";

interface LibrariesDrawerProps {
  open: boolean;
  onClose: () => void;
  api: CanvasImperativeAPI | null;
  user: User | null;
  activeTeamId: string | null;
  canEdit: boolean;
  teamLibraries: TeamLibrary[];
  onSaveTeamLibrary: (name: string, itemsJson: string) => Promise<void>;
}

export const LibrariesDrawer: React.FC<LibrariesDrawerProps> = ({
  open,
  onClose,
  api,
  user,
  activeTeamId,
  canEdit,
  teamLibraries,
  onSaveTeamLibrary,
}) => {
  const [selectedKitId, setSelectedKitId] = useState(BUILT_IN_SHAPE_KITS[0].id);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [teamLibName, setTeamLibName] = useState("");

  if (!open) return null;

  const activeKit = BUILT_IN_SHAPE_KITS.find((k) => k.id === selectedKitId) || BUILT_IN_SHAPE_KITS[0];

  const insertElementsAtViewportCenter = (
    createFn: (x: number, y: number) => ReturnType<typeof activeKit.shapes[0]["createElements"]>
  ) => {
    if (!api) return;
    const appState = api.getAppState();
    const centerX = -appState.scrollX + appState.width / (2 * appState.zoom.value) - 80;
    const centerY = -appState.scrollY + appState.height / (2 * appState.zoom.value) - 50;
    const newEls = normalizeLinearElements(createFn(Math.round(centerX), Math.round(centerY)));
    const existing = api.getSceneElements();
    api.updateScene({ elements: [...existing, ...newEls] });
    setStatusMsg("Added shape to canvas.");
    setTimeout(() => setStatusMsg(null), 1600);
  };

  const handleImportLibFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !api) return;
    try {
      const items = await loadLibraryFromBlob(file);
      await api.updateLibrary({
        libraryItems: items,
        merge: true,
        openLibraryMenu: true,
      });
      setStatusMsg(`Imported ${items.length} library items.`);
    } catch {
      setStatusMsg("Invalid .diadrawlib file.");
    }
  };

  const handleLoadTeamLibrary = async (lib: TeamLibrary) => {
    if (!api) return;
    try {
      const items = JSON.parse(lib.itemsJson);
      await api.updateLibrary({
        libraryItems: items,
        merge: true,
        openLibraryMenu: true,
      });
      setStatusMsg(`Loaded "${lib.name}" into Shape Library.`);
    } catch {
      setStatusMsg("Failed to parse team library.");
    }
  };

  const handlePublishSelectionAsLibrary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!api || !user || !activeTeamId || !teamLibName.trim()) return;
    const appState = api.getAppState();
    const selected = api
      .getSceneElements()
      .filter((el) => !el.isDeleted && appState.selectedElementIds[el.id]);
    if (selected.length === 0) {
      setStatusMsg("Select shapes on the canvas first to save as a team library item.");
      return;
    }

    const item = [
      {
        id: crypto.randomUUID(),
        status: "published",
        created: Date.now(),
        name: teamLibName.trim(),
        elements: selected,
      },
    ];
    try {
      await onSaveTeamLibrary(teamLibName.trim(), JSON.stringify(item));
      setTeamLibName("");
      setStatusMsg("Saved selection to team library.");
    } catch {
      setStatusMsg(null);
    }
  };

  return (
    <ResponsiveDrawerSheet open={open} onClose={onClose} ariaLabel="Shape Libraries">
      <div className="px-4 py-3 border-b border-[#e5e7eb] dark:border-[#2e2e36] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Shapes className="w-4 h-4 text-[#6965db] dark:text-[#8b87ff]" />
          <h2 className="text-sm font-semibold">Shape Libraries</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close shape libraries"
          className="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 p-1.5 inline-flex items-center justify-center rounded-md hover:bg-white dark:hover:bg-[#232329]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain p-3.5 space-y-4">
        {statusMsg && (
          <div className="px-3 py-2 rounded-lg bg-[#6965db]/12 text-xs text-[#6965db] dark:text-[#8b87ff] flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {/* Kit Tabs */}
        <div className="flex flex-wrap gap-1.5">
          {BUILT_IN_SHAPE_KITS.map((kit) => (
            <button
              key={kit.id}
              type="button"
              onClick={() => setSelectedKitId(kit.id)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                kit.id === activeKit.id
                  ? "bg-[#6965db] text-white border-[#6965db]"
                  : "bg-white dark:bg-[#232329] border-[#e5e7eb] dark:border-[#2e2e36] hover:border-[#6965db]"
              }`}
            >
              {kit.name}
            </button>
          ))}
        </div>

        <p className="text-xs text-[#6b7280] dark:text-[#9ca3af]">{activeKit.description}</p>

        {/* Shapes Grid */}
        <div className="grid grid-cols-2 gap-2">
          {activeKit.shapes.map((shape) => (
            <button
              key={shape.id}
              type="button"
              onClick={() => insertElementsAtViewportCenter(shape.createElements)}
              className="p-3 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329] hover:border-[#6965db] text-left transition-colors space-y-1.5 group"
            >
              <div className="flex items-center justify-between">
                <Plus className="w-3.5 h-3.5 text-[#6965db] opacity-70 group-hover:opacity-100" />
              </div>
              <div className="text-xs font-medium">{shape.label}</div>
            </button>
          ))}
        </div>

        {/* .diadrawlib Import */}
        <div className="pt-3 border-t border-[#e5e7eb] dark:border-[#2e2e36] space-y-2">
          <div className="text-xs font-semibold">Import .diadrawlib</div>
          <label className="w-full h-9 inline-flex items-center justify-center gap-2 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329] hover:border-[#6965db] text-xs font-medium cursor-pointer transition-colors">
            <Upload className="w-3.5 h-3.5" />
            Load Library File
            <input
              type="file"
              accept=".diadrawlib,.json"
              onChange={handleImportLibFile}
              className="hidden"
            />
          </label>
        </div>

        {/* Team Shared Libraries */}
        {user && activeTeamId && (
          <div className="pt-3 border-t border-[#e5e7eb] dark:border-[#2e2e36] space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Cloud className="w-3.5 h-3.5 text-[#6965db]" />
              Team Shared Libraries
            </div>

            {canEdit && (
              <form onSubmit={handlePublishSelectionAsLibrary} className="flex gap-1.5">
                <input
                  type="text"
                  value={teamLibName}
                  onChange={(e) => setTeamLibName(e.target.value)}
                  placeholder="Name selected shapes..."
                  maxLength={80}
                  className="flex-1 h-8 px-2.5 text-xs rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#121212] outline-none focus:border-[#6965db]"
                />
                <button
                  type="submit"
                  className="h-8 px-3 rounded-lg bg-[#6965db] text-white text-xs font-medium"
                >
                  Save
                </button>
              </form>
            )}

            {teamLibraries.length === 0 ? (
              <p className="text-xs text-[#6b7280] dark:text-[#9ca3af]">
                Select shapes on canvas and save them here to share with your team.
              </p>
            ) : (
              <div className="space-y-1.5">
                {teamLibraries.map((lib) => (
                  <button
                    key={lib.id}
                    type="button"
                    onClick={() => handleLoadTeamLibrary(lib)}
                    className="w-full px-3 py-2 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329] hover:border-[#6965db] text-left text-xs font-medium transition-colors"
                  >
                    {lib.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </ResponsiveDrawerSheet>
  );
};
