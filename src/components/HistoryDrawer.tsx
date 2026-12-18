import React, { useState } from "react";
import { X, History, RotateCcw, Plus } from "lucide-react";
import type { SceneVersion } from "../types/studio";
import { ResponsiveDrawerSheet } from "./ResponsiveDrawerSheet";

interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  versions: SceneVersion[];
  canEdit: boolean;
  isCloudScene: boolean;
  onSaveNamedVersion: (name: string) => Promise<void>;
  onRestoreVersion: (version: SceneVersion) => Promise<void>;
}

export const HistoryDrawer: React.FC<HistoryDrawerProps> = ({
  open,
  onClose,
  versions,
  canEdit,
  isCloudScene,
  onSaveNamedVersion,
  onRestoreVersion,
}) => {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onSaveNamedVersion(name.trim());
      setName("");
    } catch {
      // Error toast handled by parent
    } finally {
      setBusy(false);
    }
  };

  return (
    <ResponsiveDrawerSheet
      open={open}
      onClose={onClose}
      ariaLabel="Version History"
      desktopWidthClass="md:w-[290px]"
    >
      <div className="px-4 py-3 border-b border-[#e5e7eb] dark:border-[#2e2e36] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-[#6965db] dark:text-[#8b87ff]" />
          <h2 className="text-sm font-semibold">Version History</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close version history"
          className="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 p-1.5 inline-flex items-center justify-center rounded-md hover:bg-white dark:hover:bg-[#232329]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain p-3.5 space-y-4">
        {!isCloudScene ? (
          <div className="p-4 rounded-lg border border-dashed border-[#e5e7eb] dark:border-[#2e2e36] text-xs text-[#6b7280] dark:text-[#9ca3af]">
            Sign in and save this drawing as a Cloud Scene to record named snapshots and periodic
            version history.
          </div>
        ) : (
          <>
            {canEdit && (
              <form onSubmit={handleSave} className="flex gap-1.5">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Snapshot name..."
                  maxLength={100}
                  className="flex-1 h-10 md:h-8 px-2.5 text-base md:text-xs rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#121212] outline-none focus:border-[#6965db]"
                />
                <button
                  type="submit"
                  disabled={busy || !name.trim()}
                  className="h-10 md:h-8 px-3 md:px-2.5 inline-flex items-center gap-1 rounded-lg bg-[#6965db] text-white text-xs font-medium disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Save
                </button>
              </form>
            )}

            {versions.length === 0 ? (
              <p className="text-xs text-[#6b7280] dark:text-[#9ca3af]">
                No snapshots recorded yet. Save a named checkpoint above or keep sketching for
                automatic 10-minute checkpoints.
              </p>
            ) : (
              <div className="space-y-2">
                {versions.map((ver) => (
                  <div
                    key={ver.id}
                    className="p-3 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329] space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{ver.name}</div>
                        <div className="text-[11px] text-[#6b7280] dark:text-[#9ca3af]">
                          {ver.authorName} ·{" "}
                          {ver.createdAtMs ? new Date(ver.createdAtMs).toLocaleString() : "Recent"}
                        </div>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => onRestoreVersion(ver)}
                          className="px-2 py-1 rounded-md border border-[#e5e7eb] dark:border-[#2e2e36] hover:border-[#6965db] text-[11px] font-medium inline-flex items-center gap-1 shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Restore
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </ResponsiveDrawerSheet>
  );
};
