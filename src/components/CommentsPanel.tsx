import React, { useEffect, useMemo, useRef, useState } from "react";
import { X, MessageSquare, CheckCircle2, RotateCcw, Send, MapPin } from "lucide-react";
import {
  type CanvasImperativeAPI,
  sceneCoordsToViewportCoords,
} from "../lib/canvasAdapter";
import type { CanvasComment, TeamMember } from "../types/studio";
import { ResponsiveDrawerSheet } from "./ResponsiveDrawerSheet";

interface CommentsOverlayProps {
  api: CanvasImperativeAPI | null;
  comments: CanvasComment[];
  visible: boolean;
  selectedCommentId: string | null;
  onSelectComment: (id: string | null) => void;
  viewportTick: number;
}

export const CommentsOverlay: React.FC<CommentsOverlayProps> = ({
  api,
  comments,
  visible,
  selectedCommentId,
  onSelectComment,
  viewportTick,
}) => {
  void viewportTick;
  const elements = api ? api.getSceneElements() : [];
  const elementMap = useMemo(() => new Map(elements.map((el) => [el.id, el])), [elements]);

  if (!visible || !api) return null;

  const appState = api.getAppState();

  const unresolved = comments.filter((c) => !c.resolved);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
      {unresolved.map((c, idx) => {
        const anchored = c.elementId ? elementMap.get(c.elementId) : null;
        const sceneX = anchored && !anchored.isDeleted ? anchored.x + c.x : c.x;
        const sceneY = anchored && !anchored.isDeleted ? anchored.y + c.y : c.y;
        const vp = sceneCoordsToViewportCoords({ sceneX, sceneY }, appState);
        const left = vp.x - appState.offsetLeft;
        const top = vp.y - appState.offsetTop;

        if (left < -40 || top < -40 || left > appState.width + 40 || top > appState.height + 40) {
          return null;
        }

        const isSelected = selectedCommentId === c.id;

        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onSelectComment(isSelected ? null : c.id)}
            style={{ transform: `translate(${left - 14}px, ${top - 28}px)` }}
            aria-label={`Comment by ${c.authorName}: ${c.text}`}
            className={`pointer-events-auto absolute top-0 left-0 w-7 h-7 rounded-full border-2 flex items-center justify-center text-[11px] font-bold shadow-md transition-transform ${
              isSelected
                ? "bg-[#6965db] text-white border-white scale-110"
                : "bg-amber-400 text-[#1b1b1f] border-white hover:scale-105"
            }`}
          >
            {idx + 1}
          </button>
        );
      })}
    </div>
  );
};

interface CommentsDrawerProps {
  open: boolean;
  onClose: () => void;
  isCloudScene: boolean;
  comments: CanvasComment[];
  selectedCommentId: string | null;
  onSelectComment: (id: string | null) => void;
  placingPin: boolean;
  onTogglePlacingPin: () => void;
  teamMembers: TeamMember[];
  onLoadReplies?: (commentId: string) => Promise<void>;
  onAddReply: (commentId: string, text: string) => Promise<void>;
  onResolveComment: (commentId: string, resolved: boolean) => Promise<void>;
  onJumpToComment: (comment: CanvasComment) => void;
}

export const CommentsDrawer: React.FC<CommentsDrawerProps> = ({
  open,
  onClose,
  isCloudScene,
  comments,
  selectedCommentId,
  onSelectComment,
  placingPin,
  onTogglePlacingPin,
  teamMembers,
  onLoadReplies,
  onAddReply,
  onResolveComment,
  onJumpToComment,
}) => {
  const [filter, setFilter] = useState<"open" | "resolved">("open");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const requestedRepliesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!open || !isCloudScene || !selectedCommentId || !onLoadReplies) return;
    const target = comments.find((c) => c.id === selectedCommentId);
    if (
      target &&
      target.replies === undefined &&
      !requestedRepliesRef.current.has(selectedCommentId)
    ) {
      requestedRepliesRef.current.add(selectedCommentId);
      onLoadReplies(selectedCommentId).catch(() => {
        requestedRepliesRef.current.delete(selectedCommentId);
      });
    }
  }, [open, isCloudScene, selectedCommentId, comments, onLoadReplies]);

  if (!open) return null;

  const visibleComments = comments.filter((c) =>
    filter === "open" ? !c.resolved : c.resolved
  );

  const handleReplySubmit = async (e: React.FormEvent, commentId: string) => {
    e.preventDefault();
    const text = (replyDrafts[commentId] || "").trim();
    if (!text) return;
    try {
      await onAddReply(commentId, text);
      setReplyDrafts((prev) => ({ ...prev, [commentId]: "" }));
    } catch {
      // Error toast handled by parent
    }
  };

  const appendMention = (commentId: string, displayName: string) => {
    const handle = `@${displayName.replace(/\s+/g, "")} `;
    setReplyDrafts((prev) => ({
      ...prev,
      [commentId]: `${prev[commentId] || ""}${handle}`,
    }));
  };

  return (
    <ResponsiveDrawerSheet open={open} onClose={onClose} ariaLabel="Comments Panel">
      <div className="px-4 py-3 border-b border-[#e5e7eb] dark:border-[#2e2e36] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#6965db] dark:text-[#8b87ff]" />
          <h2 className="text-sm font-semibold">Comments</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close comments panel"
          className="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 p-1.5 inline-flex items-center justify-center rounded-md hover:bg-white dark:hover:bg-[#232329]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3 space-y-2.5 border-b border-[#e5e7eb] dark:border-[#2e2e36]">
        {isCloudScene ? (
          <>
            <button
              type="button"
              onClick={onTogglePlacingPin}
              className={`w-full h-9 inline-flex items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors ${
                placingPin
                  ? "bg-amber-400 text-[#1b1b1f]"
                  : "bg-[#6965db] text-white hover:bg-[#5b57d1]"
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              {placingPin ? "Click Canvas or Shape to Pin..." : "Pin Comment on Canvas"}
            </button>

            <div className="flex gap-1 p-1 rounded-lg bg-[#f1f3f5] dark:bg-[#232329]">
              <button
                type="button"
                onClick={() => setFilter("open")}
                className={`flex-1 py-1 text-xs font-medium rounded-md ${
                  filter === "open" ? "bg-white dark:bg-[#1b1b1f] shadow-xs" : "text-[#6b7280]"
                }`}
              >
                Open ({comments.filter((c) => !c.resolved).length})
              </button>
              <button
                type="button"
                onClick={() => setFilter("resolved")}
                className={`flex-1 py-1 text-xs font-medium rounded-md ${
                  filter === "resolved" ? "bg-white dark:bg-[#1b1b1f] shadow-xs" : "text-[#6b7280]"
                }`}
              >
                Resolved ({comments.filter((c) => c.resolved).length})
              </button>
            </div>
          </>
        ) : (
          <p className="text-xs text-[#6b7280] dark:text-[#9ca3af]">
            Sign in and open a Cloud Scene to pin element-anchored comments and @mention teammates.
          </p>
        )}
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-2.5">
        {isCloudScene && visibleComments.length === 0 ? (
          <p className="text-xs text-[#6b7280] dark:text-[#9ca3af] text-center py-6">
            {filter === "open"
              ? "No open comments. Click 'Pin Comment on Canvas' to anchor feedback to any shape."
              : "No resolved threads."}
          </p>
        ) : (
          visibleComments.map((comment) => {
            const isSelected = selectedCommentId === comment.id;
            return (
              <div
                key={comment.id}
                onClick={() => {
                  onSelectComment(comment.id);
                  onJumpToComment(comment);
                }}
                className={`p-3 rounded-lg border space-y-2 cursor-pointer transition-colors ${
                  isSelected
                    ? "border-[#6965db] bg-white dark:bg-[#232329]"
                    : "border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#232329]/70 hover:border-[#6965db]/60"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{comment.authorName}</div>
                    <div className="text-[11px] text-[#6b7280] dark:text-[#9ca3af]">
                      {comment.elementId ? "Anchored to shape" : "Canvas pin"} ·{" "}
                      {comment.createdAtMs
                        ? new Date(comment.createdAtMs).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "Now"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onResolveComment(comment.id, !comment.resolved);
                    }}
                    title={comment.resolved ? "Reopen thread" : "Resolve thread"}
                    aria-label={comment.resolved ? "Reopen thread" : "Resolve thread"}
                    className="p-1 rounded hover:bg-[#f1f3f5] dark:hover:bg-[#1b1b1f] text-[#6b7280] hover:text-emerald-600"
                  >
                    {comment.resolved ? (
                      <RotateCcw className="w-3.5 h-3.5" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                <p className="text-xs leading-relaxed break-words">{comment.text}</p>

                {comment.replies && comment.replies.length > 0 && (
                  <div className="pl-2.5 border-l border-[#e5e7eb] dark:border-[#2e2e36] space-y-1.5 pt-1">
                    {comment.replies.map((rep) => (
                      <div key={rep.id} className="text-xs">
                        <span className="font-semibold">{rep.authorName}: </span>
                        <span className="text-[#4b5563] dark:text-[#d1d5db]">{rep.text}</span>
                      </div>
                    ))}
                  </div>
                )}

                {!comment.resolved && (
                  <form
                    onSubmit={(e) => handleReplySubmit(e, comment.id)}
                    onClick={(e) => e.stopPropagation()}
                    className="space-y-1.5 pt-1"
                  >
                    {teamMembers.length > 1 && (
                      <div className="flex flex-wrap gap-1">
                        {teamMembers.slice(0, 4).map((m) => (
                          <button
                            key={m.uid}
                            type="button"
                            onClick={() => appendMention(comment.id, m.displayName)}
                            className="text-[10px] text-[#6965db] dark:text-[#8b87ff] hover:underline"
                          >
                            @{m.displayName.split(" ")[0]}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-1">
                      <input
                        type="text"
                        value={replyDrafts[comment.id] || ""}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [comment.id]: e.target.value }))
                        }
                        placeholder="Reply..."
                        maxLength={2000}
                        className="flex-1 h-9 md:h-7 px-2 text-base md:text-xs rounded border border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#121212] outline-none focus:border-[#6965db]"
                      />
                      <button
                        type="submit"
                        aria-label="Send reply"
                        className="h-9 w-9 md:h-7 md:w-7 inline-flex items-center justify-center rounded bg-[#6965db] text-white"
                      >
                        <Send className="w-3 h-3" />
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })
        )}
      </div>
    </ResponsiveDrawerSheet>
  );
};
