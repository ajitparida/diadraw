import React, { useState } from "react";
import type { User } from "firebase/auth";
import { X, Radio, Lock, Copy, Check, Link2, Users, UserPlus, LogOut } from "lucide-react";
import type { RoomPeerInfo } from "../lib/roomClient";
import type { TeamMember, TeamRole } from "../types/studio";

interface ShareAndTeamModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  onSignIn: () => void;
  isRoomActive: boolean;
  roomLink: string | null;
  roomStatus: "connecting" | "connected" | "disconnected";
  roomPeers: RoomPeerInfo[];
  followingPeerUid: string | null;
  onToggleFollowPeer: (uid: string | null) => void;
  onStartLiveRoom: () => Promise<void>;
  onLeaveLiveRoom: () => void;
  onCreateEncryptedShare: () => Promise<string>;
  activeTeamId: string | null;
  activeTeamName: string;
  activeTeamRole: TeamRole;
  teamMembers: TeamMember[];
  onChangeMemberRole: (uid: string, role: TeamRole) => Promise<void>;
  onCreateTeamInviteLink: (role: "editor" | "viewer") => Promise<string>;
}

type ShareTab = "room" | "snapshot" | "team";

export const ShareAndTeamModal: React.FC<ShareAndTeamModalProps> = ({
  open,
  onClose,
  user,
  onSignIn,
  isRoomActive,
  roomLink,
  roomStatus,
  roomPeers,
  followingPeerUid,
  onToggleFollowPeer,
  onStartLiveRoom,
  onLeaveLiveRoom,
  onCreateEncryptedShare,
  activeTeamId,
  activeTeamName,
  activeTeamRole,
  teamMembers,
  onChangeMemberRole,
  onCreateTeamInviteLink,
}) => {
  const [tab, setTab] = useState<ShareTab>("room");
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [inviteRole, setInviteRole] = useState<"editor" | "viewer">("editor");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const copyText = async (label: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedKey(label);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleGenerateShare = async () => {
    setBusy(true);
    setError(null);
    try {
      const url = await onCreateEncryptedShare();
      setShareUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create share link.");
    } finally {
      setBusy(false);
    }
  };

  const handleStartRoom = async () => {
    setBusy(true);
    setError(null);
    try {
      await onStartLiveRoom();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start live room.");
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateInvite = async () => {
    setBusy(true);
    setError(null);
    try {
      const url = await onCreateTeamInviteLink(inviteRole);
      setInviteUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create invite link.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Share, Live Room and Team Permissions"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-xl border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#1b1b1f] text-[#1b1b1f] dark:text-[#f3f4f6] overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-[#d1d5db] dark:bg-[#3f3f46]" />
        </div>
        <div className="px-4 sm:px-5 py-3 border-b border-[#e5e7eb] dark:border-[#2e2e36] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 min-w-0">
            <h2 className="text-base font-semibold">Collaborate & Share</h2>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#f1f3f5] dark:bg-[#232329] max-w-full overflow-x-auto">
              <button
                type="button"
                onClick={() => setTab("room")}
                className={`px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                  tab === "room" ? "bg-white dark:bg-[#1b1b1f] shadow-xs" : "text-[#6b7280]"
                }`}
              >
                Live Room
              </button>
              <button
                type="button"
                onClick={() => setTab("snapshot")}
                className={`px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                  tab === "snapshot" ? "bg-white dark:bg-[#1b1b1f] shadow-xs" : "text-[#6b7280]"
                }`}
              >
                Read-Only Link
              </button>
              <button
                type="button"
                onClick={() => setTab("team")}
                className={`px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                  tab === "team" ? "bg-white dark:bg-[#1b1b1f] shadow-xs" : "text-[#6b7280]"
                }`}
              >
                Team Roles
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-1.5 inline-flex items-center justify-center rounded-lg hover:bg-[#f1f3f5] dark:hover:bg-[#232329] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto overscroll-contain">
          {error && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          {tab === "room" && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#232329] flex items-start gap-2.5 text-xs">
                <Lock className="w-4 h-4 text-[#6965db] shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">End-to-End Encrypted Room:</span> Element updates
                  and cursors are encrypted in your browser with AES-GCM. The decryption key stays
                  in the URL <code className="font-mono">#key=...</code> fragment and never reaches
                  the server.
                </div>
              </div>

              {!isRoomActive ? (
                <button
                  type="button"
                  onClick={handleStartRoom}
                  disabled={busy}
                  className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-[#6965db] hover:bg-[#5b57d1] disabled:opacity-50 text-white text-sm font-semibold transition-colors"
                >
                  <Radio className="w-4 h-4" />
                  {busy ? "Starting Live Room..." : "Start Encrypted Live Session"}
                </button>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">
                      Status: <span className="capitalize">{roomStatus}</span> · {roomPeers.length}{" "}
                      active
                    </span>
                    <button
                      type="button"
                      onClick={onLeaveLiveRoom}
                      className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-medium hover:underline"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Leave Room
                    </button>
                  </div>

                  {roomLink && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        readOnly
                        value={roomLink}
                        aria-label="Encrypted live room link"
                        className="flex-1 h-9 px-3 text-xs font-mono rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#121212] outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => copyText("room", roomLink)}
                        className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-[#6965db] text-white text-xs font-semibold shrink-0"
                      >
                        {copiedKey === "room" ? (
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
                  )}

                  {roomPeers.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-xs font-semibold text-[#6b7280] dark:text-[#9ca3af]">
                        Connected Collaborators
                      </div>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {roomPeers.map((peer) => (
                          <div
                            key={peer.uid}
                            className="px-3 py-2 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] flex items-center justify-between text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full"
                                style={{ backgroundColor: peer.color.stroke }}
                              />
                              <span className="font-medium">{peer.name}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onToggleFollowPeer(
                                  followingPeerUid === peer.uid ? null : peer.uid
                                )
                              }
                              className={`px-2 py-0.5 rounded border text-[11px] ${
                                followingPeerUid === peer.uid
                                  ? "border-[#6965db] bg-[#6965db]/12 text-[#6965db]"
                                  : "border-[#e5e7eb] dark:border-[#2e2e36]"
                              }`}
                            >
                              {followingPeerUid === peer.uid ? "Following" : "Follow"}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === "snapshot" && (
            <div className="space-y-4">
              <p className="text-xs text-[#6b7280] dark:text-[#9ca3af]">
                Create an AES-GCM encrypted read-only snapshot link. Anyone with the full URL
                (including <code className="font-mono">#key=</code>) can view and duplicate the
                diagram without editing your workspace scene.
              </p>

              {!user ? (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="w-full h-9 rounded-lg bg-[#6965db] text-white text-xs font-semibold"
                >
                  Sign in with Google to Publish Share Link
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleGenerateShare}
                    disabled={busy}
                    className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-[#6965db] hover:bg-[#5b57d1] disabled:opacity-50 text-white text-xs font-semibold"
                  >
                    <Link2 className="w-4 h-4" />
                    {busy ? "Encrypting Snapshot..." : "Create Encrypted Read-Only Link"}
                  </button>

                  {shareUrl && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        readOnly
                        value={shareUrl}
                        aria-label="Encrypted share URL"
                        className="flex-1 h-9 px-3 text-xs font-mono rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#121212]"
                      />
                      <button
                        type="button"
                        onClick={() => copyText("share", shareUrl)}
                        className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-[#1b1b1f] dark:bg-[#f3f4f6] text-white dark:text-[#1b1b1f] text-xs font-semibold"
                      >
                        {copiedKey === "share" ? "Copied" : "Copy"}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {tab === "team" && (
            <div className="space-y-4">
              {!user || !activeTeamId ? (
                <div className="space-y-3">
                  <p className="text-xs text-[#6b7280] dark:text-[#9ca3af]">
                    Sign in to manage team workspaces and invite editors or viewers.
                  </p>
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="h-9 px-4 rounded-lg bg-[#6965db] text-white text-xs font-semibold"
                  >
                    Sign in with Google
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <Users className="w-4 h-4 text-[#6965db]" />
                      <span>{activeTeamName}</span>
                    </div>
                    <span className="text-xs text-[#6b7280]">Your role · {activeTeamRole}</span>
                  </div>

                  {activeTeamRole === "owner" && (
                    <div className="p-3 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#232329] space-y-2">
                      <div className="text-xs font-medium">Invite Teammate</div>
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <select
                          value={inviteRole}
                          onChange={(e) => setInviteRole(e.target.value as "editor" | "viewer")}
                          aria-label="Invite role"
                          className="h-10 sm:h-8 px-2 text-base sm:text-xs rounded-md border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#121212]"
                        >
                          <option value="editor">Editor (draw & organize)</option>
                          <option value="viewer">Viewer (read & comment)</option>
                        </select>
                        <button
                          type="button"
                          onClick={handleGenerateInvite}
                          disabled={busy}
                          className="h-10 sm:h-8 px-3 inline-flex items-center justify-center gap-1.5 rounded-md bg-[#6965db] text-white text-xs font-medium whitespace-nowrap"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Generate Invite Link
                        </button>
                      </div>
                      {inviteUrl && (
                        <div className="flex gap-2 pt-1">
                          <input
                            type="text"
                            readOnly
                            value={inviteUrl}
                            aria-label="Team invite link"
                            className="flex-1 h-8 px-2 text-[11px] font-mono rounded border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#121212]"
                          />
                          <button
                            type="button"
                            onClick={() => copyText("invite", inviteUrl)}
                            className="h-8 px-2.5 rounded bg-[#1b1b1f] dark:bg-[#f3f4f6] text-white dark:text-[#1b1b1f] text-xs font-medium"
                          >
                            {copiedKey === "invite" ? "Copied" : "Copy"}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {teamMembers.map((member) => (
                      <div
                        key={member.uid}
                        className="px-3 py-2 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] flex items-center justify-between text-xs"
                      >
                        <span className="font-medium">{member.displayName}</span>
                        {activeTeamRole === "owner" && member.uid !== user.uid ? (
                          <select
                            value={member.role}
                            onChange={(e) =>
                              onChangeMemberRole(member.uid, e.target.value as TeamRole)
                            }
                            aria-label={`Role for ${member.displayName}`}
                            className="h-7 px-2 text-xs rounded border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#121212]"
                          >
                            <option value="owner">owner</option>
                            <option value="editor">editor</option>
                            <option value="viewer">viewer</option>
                          </select>
                        ) : (
                          <span className="text-[#6b7280] dark:text-[#9ca3af] capitalize">
                            {member.role}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
